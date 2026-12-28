// Dual-transport MCP Hub supporting BOTH:
//   1. Local Stdio MCP (npx / node / python / custom command)
//   2. Remote StreamableHTTP MCP (HTTPS or localhost HTTP + optional Bearer token)
//
// Adopts the token-efficient lazy proxy pattern from nicobailon/pi-mcp-adapter (MIT)
// and health-check diagnostics inspired by ZCode diagnosing-mcp.

import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { StdioClientTransport } from '@modelcontextprotocol/sdk/client/stdio.js';
import { StreamableHTTPClientTransport } from '@modelcontextprotocol/sdk/client/streamableHttp.js';

export function validateMcpServerInput(input) {
  const name = typeof input?.name === 'string' ? input.name.trim().slice(0, 60) : '';
  if (!name) throw new Error('请填写 MCP 服务名称。');
  const transport = input?.transport === 'http' ? 'http' : 'stdio';
  if (transport === 'http') {
    let url;
    try { url = new URL(String(input?.url || '').trim()); } catch { throw new Error('请填写完整的 MCP HTTP 地址。'); }
    const local = ['localhost', '127.0.0.1', '[::1]'].includes(url.hostname);
    if ((url.protocol !== 'https:' && !(local && url.protocol === 'http:')) || url.username || url.password) {
      throw new Error('远程 MCP 请使用 HTTPS 地址（本机服务可使用 HTTP）。');
    }
    return {
      name,
      transport: 'http',
      url: url.href,
      command: '',
      args: [],
      env: {},
      enabled: input?.enabled !== false,
      token: typeof input?.token === 'string' ? input.token : undefined,
      clearToken: Boolean(input?.clearToken),
    };
  }
  const command = typeof input?.command === 'string' ? input.command.trim() : '';
  if (!command || /[\r\n\0]/.test(command)) {
    throw new Error('请填写本地 MCP 启动命令（例如 npx、node 或 python）。');
  }
  const args = Array.isArray(input?.args)
    ? input.args.map(a => String(a)).filter(Boolean).slice(0, 40)
    : typeof input?.args === 'string'
      ? input.args.split(/\s+/).map(a => a.trim()).filter(Boolean).slice(0, 40)
      : [];
  const env = {};
  if (input?.env && typeof input.env === 'object' && !Array.isArray(input.env)) {
    for (const [k, v] of Object.entries(input.env)) {
      if (/^[A-Za-z_][A-Za-z0-9_]{0,63}$/.test(k) && typeof v === 'string') {
        env[k] = v;
      }
    }
  }
  return {
    name,
    transport: 'stdio',
    url: '',
    command,
    args,
    env,
    enabled: input?.enabled !== false,
    token: undefined,
    clearToken: false,
  };
}

export function createMcpHub({ listServers, unsealToken }) {
  const active = new Map(); // id -> { client, transport, tools, updatedAt }
  const connecting = new Map(); // id -> Promise<entry> (prevents duplicate concurrent spawns)

  async function disconnect(id) {
    connecting.delete(id);
    const entry = active.get(id);
    active.delete(id);
    if (!entry) return;
    try { await entry.client.close(); } catch {}
    try { await entry.transport.close(); } catch {}
  }

  async function connect(server) {
    if (active.has(server.id)) return active.get(server.id);
    if (connecting.has(server.id)) return connecting.get(server.id);
    const pending = (async () => {
      let transport;
      let stderrTail = '';
      if (server.transport === 'http') {
        const token = server.secret ? unsealToken(server.secret) : '';
        const noRedirectFetch = (url, init) => fetch(url, { ...(init || {}), redirect: 'error' });
        const opts = {
          fetch: noRedirectFetch,
          ...(token ? { requestInit: { headers: { Authorization: 'Bearer ' + token } } } : {}),
        };
        transport = new StreamableHTTPClientTransport(new URL(server.url), opts);
      } else {
        transport = new StdioClientTransport({
          command: server.command,
          args: Array.isArray(server.args) ? server.args : [],
          env: { ...process.env, ...(server.env || {}) },
          stderr: 'pipe',
        });
        try {
          transport.stderr?.on?.('data', chunk => {
            stderrTail = (stderrTail + String(chunk ?? '')).slice(-360);
          });
        } catch {}
      }
      const client = new Client({ name: 'sparkseed-work', version: '0.10.0' }, { capabilities: {} });
      let timer;
      const connectAndList = (async () => {
        await client.connect(transport);
        const listed = await client.listTools();
        return (listed?.tools || []).map(t => ({
          name: t.name,
          description: t.description || '',
          inputSchema: t.inputSchema || { type: 'object', properties: {} },
        }));
      })();
      connectAndList.catch(() => {});
      const timeout = new Promise((_, reject) => {
        timer = setTimeout(() => reject(new Error('连接 MCP 超时（15s）')), 15_000);
      });
      try {
        const tools = await Promise.race([connectAndList, timeout]);
        const entry = { client, transport, tools, updatedAt: new Date().toISOString() };
        if (connecting.get(server.id) !== pending) {
          try { await client.close(); } catch {}
          try { await transport.close(); } catch {}
          throw new Error('MCP 连接已取消。');
        }
        active.set(server.id, entry);
        return entry;
      } catch (error) {
        try { await client.close(); } catch {}
        try { await transport.close(); } catch {}
        const detail = stderrTail.trim();
        if (detail) {
          throw new Error(`${error?.message || String(error)} | stderr: ${detail.slice(-240)}`);
        }
        throw error;
      } finally {
        clearTimeout(timer);
        if (connecting.get(server.id) === pending) connecting.delete(server.id);
      }
    })();
    connecting.set(server.id, pending);
    return pending;
  }

  async function diagnose(id) {
    const servers = listServers();
    const server = servers.find(s => s.id === id);
    if (!server) throw new Error('找不到该 MCP 服务。');
    const startedAt = Date.now();
    try {
      await disconnect(id);
      const entry = await connect(server);
      return {
        id,
        name: server.name,
        transport: server.transport,
        ok: true,
        latencyMs: Date.now() - startedAt,
        toolCount: entry.tools.length,
        tools: entry.tools.map(t => ({ name: t.name, description: t.description })),
        error: '',
      };
    } catch (error) {
      return {
        id,
        name: server.name,
        transport: server.transport,
        ok: false,
        latencyMs: Date.now() - startedAt,
        toolCount: 0,
        tools: [],
        error: error?.message || String(error),
      };
    }
  }

  async function listServerTools(id) {
    const servers = listServers();
    const server = servers.find(s => s.id === id) || servers.find(s => s.name === id);
    if (!server) throw new Error('未找到 MCP 服务：' + id);
    if (!server.enabled) throw new Error('该 MCP 服务当前已停用。');
    const entry = await connect(server);
    return { server: server.name, id: server.id, transport: server.transport, tools: entry.tools };
  }

  async function callServerTool(id, toolName, args = {}) {
    const servers = listServers();
    const server = servers.find(s => s.id === id) || servers.find(s => s.name === id);
    if (!server) throw new Error('未找到 MCP 服务：' + id);
    if (!server.enabled) throw new Error('该 MCP 服务当前已停用。');
    const entry = await connect(server);
    let timer;
    const callPromise = entry.client.callTool({ name: toolName, arguments: args || {} });
    callPromise.catch(() => {});
    const timeout = new Promise((_, reject) => {
      timer = setTimeout(() => reject(new Error('调用 MCP 工具超时（60s）')), 60_000);
    });
    let result;
    try {
      result = await Promise.race([callPromise, timeout]);
    } finally {
      clearTimeout(timer);
    }
    const text = (result?.content || [])
      .map(part => part.type === 'text' ? part.text : `[${part.type}]`)
      .join('\n');
    const body = text || JSON.stringify(result?.structuredContent ?? result ?? '');
    return result?.isError ? `[工具返回错误] ${body}` : body;
  }

  async function closeAll() {
    const ids = new Set([...active.keys(), ...connecting.keys()]);
    await Promise.all([...ids].map(id => disconnect(id)));
  }

  /** Token-efficient lazy proxy tools for Work Mode harness (pi-mcp-adapter pattern). */
  function createProxyTools() {
    return [
      {
        name: 'mcp_list_servers',
        description: '列出当前工作模式中已启用的本地 Stdio 与远程 HTTP MCP 服务。',
        requiresApproval: false,
        parameters: { type: 'object', properties: {} },
        async execute() {
          return listServers()
            .filter(s => s.enabled)
            .map(s => ({ id: s.id, name: s.name, transport: s.transport, target: s.transport === 'http' ? s.url : `${s.command} ${(s.args || []).join(' ')}` }));
        },
      },
      {
        name: 'mcp_list_tools',
        description: '按需拉取指定 MCP 服务的工具清单与参数说明（节省上下文 Token）。',
        requiresApproval: false,
        parameters: {
          type: 'object',
          properties: { server: { type: 'string', description: 'MCP 服务 ID 或名称' } },
          required: ['server'],
        },
        async execute(args) {
          return await listServerTools(args?.server);
        },
      },
      {
        name: 'mcp_call_tool',
        description: '调用指定 MCP 服务的工具（执行前需用户确认）。',
        requiresApproval: true,
        parameters: {
          type: 'object',
          properties: {
            server: { type: 'string', description: 'MCP 服务 ID 或名称' },
            tool: { type: 'string', description: '工具名称' },
            arguments: { type: 'object', description: '工具参数 JSON 对象' },
          },
          required: ['server', 'tool'],
        },
        async preview(args) {
          return {
            summary: `调用 MCP 工具：${args?.server} / ${args?.tool}`,
            before: null,
            after: args?.arguments || {},
          };
        },
        async execute(args) {
          return await callServerTool(args?.server, args?.tool, args?.arguments || {});
        },
      },
    ];
  }

  return {
    connect,
    disconnect,
    diagnose,
    listServerTools,
    callServerTool,
    closeAll,
    createProxyTools,
    statusOf: id => active.has(id) ? { connected: true, toolCount: active.get(id).tools.length, updatedAt: active.get(id).updatedAt } : { connected: false, toolCount: 0, updatedAt: '' },
  };
}
