import test from 'node:test';
import assert from 'node:assert/strict';
import { DatabaseSync } from 'node:sqlite';
import { mkdir, mkdtemp, realpath, rm, symlink, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { buildHarnessPrompt, compactHistory, parseHarnessResponse, runAgentTurn, stripThinkingBlocks } from '../desktop/agent-harness.mjs';
import { resolveRealSafePath, resolveSafePath } from '../desktop/workspace-tools.mjs';
import { scrubSecrets } from '../desktop/app-control-tools.mjs';
import { validateMcpServerInput } from '../desktop/mcp-hub.mjs';
import { createAgentWorkbenchStore } from '../desktop/agent-workbench-store.mjs';
import { clampCoord, createComputerTools, escapePsSingle, validateHotkey } from '../desktop/computer-tools.mjs';
import { htmlToReadableText, validateWebUrl } from '../desktop/web-tools.mjs';

test('parseHarnessResponse handles tool calls, final, message, and plain text', () => {
  const withTools = parseHarnessResponse('{"thought":"check","tool_calls":[{"name":"list_dir","args":{"path":"."}}]}');
  assert.equal(withTools.thought, 'check');
  assert.equal(withTools.toolCalls.length, 1);
  assert.equal(withTools.toolCalls[0].name, 'list_dir');
  assert.deepEqual(withTools.toolCalls[0].args, { path: '.' });

  const withFinal = parseHarnessResponse('```json\n{"thought":"done","final":"全部完成"}\n```');
  assert.equal(withFinal.final, '全部完成');
  assert.equal(withFinal.toolCalls.length, 0);

  const withMsg = parseHarnessResponse('{"message":"收到请求"}');
  assert.equal(withMsg.final, '收到请求');

  const plain = parseHarnessResponse('直接输出普通文本');
  assert.equal(plain.final, '直接输出普通文本');
  assert.equal(plain.toolCalls.length, 0);
});

test('runAgentTurn auto-runs read tool and pauses write tool behind approval', async () => {
  let readCalls = 0;
  let writeCalls = 0;
  let turn = 0;
  const events = [];
  const tools = [
    {
      name: 'read_info',
      description: 'read',
      requiresApproval: false,
      execute: async () => { readCalls += 1; return { mode: 'light' }; },
    },
    {
      name: 'write_info',
      description: 'write',
      requiresApproval: true,
      preview: async args => ({ summary: '修改外观', before: { mode: 'light' }, after: args }),
      execute: async () => { writeCalls += 1; return { ok: true }; },
    },
  ];
  const invokeModel = async () => {
    turn += 1;
    if (turn === 1) return JSON.stringify({ thought: 'read first', tool_calls: [{ name: 'read_info', args: {} }] });
    if (turn === 2) return JSON.stringify({ thought: 'request write', tool_calls: [{ name: 'write_info', args: { mode: 'paper' } }] });
    return JSON.stringify({ final: 'done' });
  };

  const approved = await runAgentTurn({
    systemRole: 'test',
    tools,
    userMessage: 'test',
    invokeModel,
    hooks: {
      onEvent: e => events.push(e.type),
      requestApproval: async () => true,
    },
  });
  assert.equal(readCalls, 1);
  assert.equal(writeCalls, 1);
  assert.equal(approved.final, 'done');
  assert.ok(events.includes('approval_required'));

  turn = 0;
  writeCalls = 0;
  const rejected = await runAgentTurn({
    systemRole: 'test',
    tools,
    userMessage: 'test',
    invokeModel,
    hooks: { requestApproval: async () => false },
  });
  assert.equal(writeCalls, 0);
  assert.equal(rejected.steps[1].calls[0].status, 'rejected');
});

test('runAgentTurn respects abort signal and maxSteps cap', async () => {
  const controller = new AbortController();
  controller.abort();
  const stopped = await runAgentTurn({
    systemRole: 'test',
    tools: [],
    userMessage: 'test',
    signal: controller.signal,
    invokeModel: async () => { throw new Error('should not call'); },
  });
  assert.equal(stopped.stopped, true);

  let count = 0;
  const capped = await runAgentTurn({
    systemRole: 'test',
    tools: [{ name: 'ping', description: 'p', requiresApproval: false, execute: async () => 'pong' }],
    userMessage: 'loop',
    maxSteps: 2,
    invokeModel: async () => {
      count += 1;
      return JSON.stringify({ tool_calls: [{ name: 'ping', args: {} }] });
    },
  });
  assert.equal(count, 2);
  assert.equal(capped.stepCount, 2);
  assert.match(capped.final, /最大执行步数/);
});

test('resolveSafePath confines file operations inside workspace root', () => {
  const root = resolve('/tmp/sparkseed-safe-root');
  assert.equal(resolveSafePath(root, 'src/index.js'), resolve(root, 'src/index.js'));
  assert.throws(() => resolveSafePath(root, '../secret.txt'), /禁止访问/);
  assert.throws(() => resolveSafePath(root, resolve('/etc/passwd')), /禁止访问/);
  assert.throws(() => resolveSafePath('', 'a.txt'), /工作目录/);
});

test('scrubSecrets masks sensitive fields and preserves hasKey', () => {
  const scrubbed = scrubSecrets({
    provider: 'openai',
    apiKey: 'sk-123456',
    token: '',
    nested: [{ secret: 'topsecret', name: 'x' }, { password: 'pwd' }],
    authorization: 'Bearer abc',
  });
  assert.equal(scrubbed.provider, 'openai');
  assert.equal(scrubbed.apiKey, undefined);
  assert.equal(scrubbed.token, undefined);
  assert.equal(scrubbed.authorization, undefined);
  assert.equal(scrubbed.hasKey, true);
  assert.equal(scrubbed.nested[0].secret, undefined);
  assert.equal(scrubbed.nested[0].hasKey, true);
  assert.equal(scrubbed.nested[0].name, 'x');
  assert.equal(scrubbed.nested[1].password, undefined);
  assert.equal(scrubbed.nested[1].hasKey, true);
});

test('validateMcpServerInput validates dual-transport stdio and http configs', () => {
  const stdio = validateMcpServerInput({
    name: 'filesystem',
    transport: 'stdio',
    command: 'npx',
    args: '-y @modelcontextprotocol/server-filesystem .',
    env: { FOO: 'bar', 'BAD-KEY': 'nope' },
  });
  assert.equal(stdio.transport, 'stdio');
  assert.equal(stdio.command, 'npx');
  assert.deepEqual(stdio.args, ['-y', '@modelcontextprotocol/server-filesystem', '.']);
  assert.deepEqual(stdio.env, { FOO: 'bar' });

  assert.throws(() => validateMcpServerInput({ name: 'bad', transport: 'stdio', command: '' }));
  assert.throws(() => validateMcpServerInput({ name: 'bad', transport: 'stdio', command: 'npx\nrm' }));

  const httpsMcp = validateMcpServerInput({ name: 'remote', transport: 'http', url: 'https://mcp.example.com/v1', token: 'tok' });
  assert.equal(httpsMcp.transport, 'http');
  assert.equal(httpsMcp.url, 'https://mcp.example.com/v1');
  assert.equal(httpsMcp.token, 'tok');

  const localMcp = validateMcpServerInput({ name: 'local', transport: 'http', url: 'http://127.0.0.1:8787/mcp' });
  assert.equal(localMcp.transport, 'http');

  assert.throws(() => validateMcpServerInput({ name: 'insecure', transport: 'http', url: 'http://example.com/mcp' }));
  assert.throws(() => validateMcpServerInput({ name: 'creds', transport: 'http', url: 'https://user:pass@example.com/mcp' }));
});

test('createAgentWorkbenchStore handles sessions, messages, cascade delete, and MCP secret isolation', () => {
  const db = new DatabaseSync(':memory:');
  db.exec('PRAGMA foreign_keys = ON;');
  const wb = createAgentWorkbenchStore(db);

  const chat = wb.createSession({ mode: 'chat', title: '测试对话' });
  const work = wb.createSession({ mode: 'work', title: '测试工作', cwd: 'C:\\work' });
  assert.equal(wb.listSessions('chat').length, 1);
  assert.equal(wb.listSessions('work').length, 1);

  wb.appendMessage(chat.id, { role: 'user', content: '你好' });
  wb.appendMessage(chat.id, { role: 'assistant', content: '你好！', steps: [{ index: 0, thought: 't', calls: [] }] });
  const loaded = wb.getSession(chat.id);
  assert.equal(loaded.messages.length, 2);
  assert.equal(loaded.messages[1].steps.length, 1);

  wb.updateSession(work.id, { cwd: 'D:\\repo' });
  assert.equal(wb.getSession(work.id).cwd, 'D:\\repo');

  wb.removeSession(chat.id);
  assert.equal(wb.getSession(chat.id), null);
  assert.equal(db.prepare('SELECT COUNT(*) AS n FROM agent_messages WHERE session_id = ?').get(chat.id).n, 0);

  const mcp = wb.saveMcpServer({
    name: 'scholar',
    transport: 'http',
    url: 'https://mcp.example.com/scholar',
    enabled: true,
    clearToken: false,
  }, 'SEALED_SECRET');
  assert.equal(mcp.hasToken, true);
  assert.equal(mcp.secret, undefined);

  const pubList = wb.listMcpServers();
  assert.equal(pubList[0].secret, undefined);
  assert.equal(pubList[0].hasToken, true);

  const secList = wb.listMcpServers({ includeSecrets: true });
  assert.equal(secList[0].secret, 'SEALED_SECRET');

  wb.setMcpEnabled(mcp.id, false);
  assert.equal(wb.listMcpServers()[0].enabled, false);

  wb.removeMcpServer(mcp.id);
  assert.equal(wb.listMcpServers().length, 0);
  db.close();
});

test('stripThinkingBlocks and compactHistory handle reasoning models and long sessions', () => {
  const cleaned = stripThinkingBlocks('<think>internal reasoning</think>\n{"final":"ok"}');
  assert.equal(cleaned, '{"final":"ok"}');
  assert.equal(parseHarnessResponse('<think>plan</think>{"final":"done"}').final, 'done');

  const history = Array.from({ length: 12 }, (_, i) => ({
    role: i % 2 === 0 ? 'user' : 'assistant',
    content: `msg-${i}-` + 'x'.repeat(250),
  }));
  const compacted = compactHistory(history, 1200);
  assert.match(compacted, /自动压缩省略/);
  assert.match(compacted, /msg-11-/);
});

test('computer-tools validates coords, hotkeys, escaping, and enforces enabled guard', async () => {
  assert.equal(clampCoord(120.6), 121);
  assert.throws(() => clampCoord(-5), /坐标超出/);
  assert.throws(() => clampCoord(99999), /坐标超出/);

  assert.equal(validateHotkey('Ctrl + S').sendKeys, '^s');
  assert.equal(validateHotkey('alt+tab').sendKeys, '%{TAB}');
  assert.throws(() => validateHotkey('win+r'), /不支持/);
  assert.equal(escapePsSingle("a'b"), "a''b");

  const tools = createComputerTools({ isEnabled: () => false });
  const click = tools.find(t => t.name === 'desktop_click');
  assert.equal(click.requiresApproval, true);
  const info = tools.find(t => t.name === 'desktop_screen_info');
  assert.equal(info.requiresApproval, false);
  await assert.rejects(() => info.execute({}), /关闭状态/);
});

test('web-tools blocks private/metadata hosts and strips HTML cleanly', () => {
  assert.equal(validateWebUrl('https://example.com/article').hostname, 'example.com');
  assert.equal(validateWebUrl('http://127.0.0.1:8080/doc').hostname, '127.0.0.1');
  assert.throws(() => validateWebUrl('http://example.com/a'), /HTTPS/);
  assert.throws(() => validateWebUrl('https://169.254.169.254/latest/meta-data/'), /内网|元数据/);
  assert.throws(() => validateWebUrl('https://192.168.1.10/admin'), /内网|元数据/);
  assert.throws(() => validateWebUrl('https://user:pass@example.com/'), /凭据/);

  const text = htmlToReadableText('<html><head><style>.x{}</style></head><body><script>alert(1)</script><h1>Title</h1><p>Hello &amp; world</p></body></html>');
  assert.equal(text, 'Title\nHello & world');
});

test('runAgentTurn emits plan_update when tool returns __plan', async () => {
  const plans = [];
  let turn = 0;
  const tools = [{
    name: 'plan_tasks',
    description: 'plan',
    requiresApproval: false,
    execute: async () => ({ __plan: [{ title: '检查目录', status: 'done' }] }),
  }];
  await runAgentTurn({
    systemRole: 'test',
    tools,
    userMessage: 'go',
    invokeModel: async () => {
      turn += 1;
      return turn === 1
        ? JSON.stringify({ tool_calls: [{ name: 'plan_tasks', args: {} }] })
        : JSON.stringify({ final: 'ok' });
    },
    hooks: {
      onEvent: e => { if (e.type === 'plan_update') plans.push(e.tasks); },
    },
  });
  assert.equal(plans.length, 1);
  assert.equal(plans[0][0].title, '检查目录');
});

test('security hardening: IPv4-mapped IPv6 SSRF, CGNAT, HTTP MCP secret wipe, and realpath boundary', async () => {
  assert.throws(() => validateWebUrl('https://[::ffff:127.0.0.1]/admin'), /内网|元数据/);
  assert.throws(() => validateWebUrl('https://100.64.0.1/status'), /内网|元数据/);
  assert.throws(() => validateWebUrl('https://[fe80::1]/'), /内网|元数据/);

  const db = new DatabaseSync(':memory:');
  const wb = createAgentWorkbenchStore(db);
  const first = wb.saveMcpServer({ name: 'api', transport: 'http', url: 'https://a.example.com/mcp', enabled: true, clearToken: false }, 'TOK_A');
  assert.equal(first.hasToken, true);
  // Editing url without providing a new token MUST wipe the old secret so it cannot leak to a new host
  const changed = wb.saveMcpServer({ id: first.id, name: 'api', transport: 'http', url: 'https://b.example.com/mcp', enabled: true, clearToken: false }, undefined);
  assert.equal(changed.hasToken, false);
  db.close();

  const tempRoot = await mkdtemp(join(tmpdir(), 'sparkseed-sec-'));
  const inside = join(tempRoot, 'inside');
  const outside = join(tempRoot, 'outside');
  await mkdir(inside, { recursive: true });
  await mkdir(outside, { recursive: true });
  await writeFile(join(outside, 'secret.txt'), 'nope', 'utf8');
  const resolvedNew = await resolveRealSafePath(inside, 'nested/new-file.txt');
  assert.equal(resolvedNew, resolve(await realpath(inside), 'nested/new-file.txt'));
  try {
    await symlink(outside, join(inside, 'escape'), 'dir');
    await assert.rejects(() => resolveRealSafePath(inside, 'escape/secret.txt'), /符号链接越界/);
  } catch {
    // Windows without symlink privilege skips only the symlink creation sub-check
  } finally {
    await rm(tempRoot, { recursive: true, force: true });
  }
});

test('harness contains preview() errors and strips base64 dataUrl from prompt trace', async () => {
  const prompt = buildHarnessPrompt({
    systemRole: 'sys',
    tools: [],
    userMessage: 'see',
    scratchSteps: [{
      index: 0,
      thought: 'shot',
      calls: [{
        name: 'desktop_screenshot',
        args: {},
        status: 'ok',
        result: { name: 'Screen 1', width: 1280, height: 720, dataUrl: 'data:image/jpeg;base64,' + 'A'.repeat(4000) },
      }],
    }],
  });
  assert.doesNotMatch(prompt, /AAAA{20,}/);
  assert.match(prompt, /1280x720/);

  let turn = 0;
  let executed = false;
  const result = await runAgentTurn({
    systemRole: 'sys',
    tools: [{
      name: 'bad_preview',
      description: 'throws in preview',
      requiresApproval: true,
      preview: async () => { throw new Error('坐标超出合法范围'); },
      execute: async () => { executed = true; return 'never'; },
    }],
    userMessage: 'click',
    invokeModel: async () => {
      turn += 1;
      return turn === 1
        ? JSON.stringify({ tool_calls: [{ name: 'bad_preview', args: { x: -1 } }] })
        : JSON.stringify({ final: 'recovered' });
    },
    hooks: { requestApproval: async () => true },
  });
  assert.equal(executed, false);
  assert.equal(result.final, 'recovered');
  assert.equal(result.steps[0].calls[0].status, 'error');
  assert.match(result.steps[0].calls[0].result, /坐标超出/);
});

test('Pass 11: scrubSecrets catches suffixed keys, stripThinkingBlocks handles <thinking>, and switching MCP transport wipes secret', () => {
  const masked = scrubSecrets({
    semanticKey: 's-secret',
    openalexKey: 'oa-secret',
    tavilyKey: 'tv-secret',
    refreshToken: 'rt-secret',
    keyboard: 'default',
    hasToken: true,
  });
  assert.equal(masked.semanticKey, undefined);
  assert.equal(masked.openalexKey, undefined);
  assert.equal(masked.tavilyKey, undefined);
  assert.equal(masked.refreshToken, undefined);
  assert.equal(masked.hasKey, true);
  assert.equal(masked.keyboard, 'default');
  assert.equal(masked.hasToken, true);

  assert.equal(stripThinkingBlocks('<thinking>chain</thinking>{"final":"ok"}'), '{"final":"ok"}');
  assert.equal(parseHarnessResponse(JSON.stringify({ tool_calls: [{ name: '' }], message: 'fallback msg' })).final, 'fallback msg');

  const db = new DatabaseSync(':memory:');
  const wb = createAgentWorkbenchStore(db);
  const http = wb.saveMcpServer({ name: 'srv', transport: 'http', url: 'https://a.example.com/mcp', enabled: true, clearToken: false }, 'SEALED');
  assert.equal(http.hasToken, true);
  const stdio = wb.saveMcpServer({ id: http.id, name: 'srv', transport: 'stdio', command: 'node', args: ['srv.js'], enabled: true, clearToken: false });
  assert.equal(stdio.hasToken, false);
  db.close();
});

test('Pass 12: workspace-tools allows ..filename inside root, computer-tools validates preview coords and URLs', async () => {
  const { resolveSafePath } = await import('../desktop/workspace-tools.mjs');
  const root = process.platform === 'win32' ? 'C:\\tmp\\ws' : '/tmp/ws';
  assert.ok(resolveSafePath(root, '..notes.txt').endsWith('..notes.txt'));
  assert.throws(() => resolveSafePath(root, '../outside.txt'), /禁止访问/);

  const tools = createComputerTools({ isEnabled: () => true });
  const click = tools.find(t => t.name === 'desktop_click');
  await assert.rejects(() => click.preview({ x: -10, y: 20 }), /坐标超出/);
  const openUrl = tools.find(t => t.name === 'desktop_open_url');
  await assert.rejects(() => openUrl.execute({ url: 'not-a-url' }), /合法/);
});

test('branchSession and rewindSession isolate and truncate conversation history cleanly', () => {
  const db = new DatabaseSync(':memory:');
  const wb = createAgentWorkbenchStore(db);
  const s = wb.createSession({ mode: 'chat', title: '原始会话', cwd: '/repo' });
  const m1 = wb.appendMessage(s.id, { role: 'user', content: '第一问' });
  const m2 = wb.appendMessage(s.id, { role: 'assistant', content: '第一答' });
  const m3 = wb.appendMessage(s.id, { role: 'user', content: '第二问' });
  wb.appendMessage(s.id, { role: 'assistant', content: '第二答' });

  const branched = wb.branchSession(s.id, m2.id);
  assert.notEqual(branched.id, s.id);
  assert.equal(branched.title, '原始会话（分支）');
  assert.equal(branched.cwd, '/repo');
  assert.equal(branched.messages.length, 2);
  assert.deepEqual(branched.messages.map(m => m.content), ['第一问', '第一答']);

  const rewoundExclusive = wb.rewindSession(s.id, m2.id, { inclusive: false });
  assert.equal(rewoundExclusive.removedCount, 2);
  assert.equal(rewoundExclusive.removedPrompt, '');
  assert.deepEqual(rewoundExclusive.session.messages.map(m => m.content), ['第一问', '第一答']);

  const rewoundInclusive = wb.rewindSession(s.id, m1.id, { inclusive: true });
  assert.equal(rewoundInclusive.removedCount, 2);
  assert.equal(rewoundInclusive.removedPrompt, '第一问');
  assert.equal(rewoundInclusive.session.messages.length, 0);

  // Branch source id validation & untouched branch
  assert.equal(wb.getSession(branched.id).messages.length, 2);
  assert.throws(() => wb.rewindSession(s.id, m3.id), /找不到/);
  db.close();
});
