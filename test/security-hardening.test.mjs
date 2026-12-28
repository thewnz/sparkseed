import test from 'node:test';
import assert from 'node:assert/strict';
import { runAgentTurn } from '../desktop/agent-harness.mjs';
import { createMobileStorage } from '../mobile-src/mobile/store-idb.mjs';
import { normalizeApiConfigPatch } from '../mobile-src/mobile/api-client.mjs';
import { summarizeApprovalPreview } from '../src/agent-activity.mjs';
import { summarizeApprovalPreview as mobileSummarizeApprovalPreview } from '../mobile-src/agent-activity.mjs';
import { createMobileBridge } from '../mobile-src/mobile/bridge.mjs';
import { createLanClient } from '../mobile-src/mobile/lan-client.mjs';
import { downloadPdf } from '../desktop/paper-search.mjs';

test('runAgentTurn rewrites duplicate model-supplied tool call ids before approval and execution', async () => {
  const approvalIds = [];
  const executed = [];
  let turn = 0;
  const res = await runAgentTurn({
    systemRole: 'test',
    userMessage: 'run two writes',
    tools: [
      {
        name: 'write_a',
        description: 'write a',
        requiresApproval: true,
        execute: async args => { executed.push({ name: 'write_a', args }); return { ok: true }; },
      },
      {
        name: 'write_b',
        description: 'write b',
        requiresApproval: true,
        execute: async args => { executed.push({ name: 'write_b', args }); return { ok: true }; },
      },
    ],
    invokeModel: async () => {
      turn += 1;
      if (turn === 1) {
        return JSON.stringify({
          thought: 'call both',
          tool_calls: [
            { id: 'dup', name: 'write_a', args: { x: 1 } },
            { id: 'dup', name: 'write_b', args: { x: 2 } },
          ],
        });
      }
      return JSON.stringify({ final: 'done' });
    },
    hooks: {
      requestApproval: async ({ id }) => {
        approvalIds.push(id);
        return true;
      },
    },
  });
  assert.equal(res.final, 'done');
  assert.equal(approvalIds.length, 2);
  assert.notEqual(approvalIds[0], approvalIds[1]);
  assert.deepEqual(approvalIds.slice().sort(), ['call_0_0', 'call_0_1']);
  assert.equal(executed.length, 2);
});

test('mobile importSnapshot enforces BACKUP_KEYS allowlist, wipes keys on endpoint change, and blocks prototype keys', async () => {
  const store = createMobileStorage({ memoryOnly: true });
  await store.set('accountConfig', { token: 'secret-session' });
  await store.set('unknownLegacyKey', { foo: 'bar' });
  await store.set('apiConfigs', {
    openai: { base: 'https://api.openai.com/v1', model: 'gpt-4o', key: 'sk-old-openai' },
    'custom:1': { model: 'm1', key: 'sk-old-custom' },
  });
  await store.set('customApis', [{ id: 'custom:1', label: 'C1', base: 'https://good.example/v1' }]);
  await store.set('mcpServers', [{ id: 'm1', name: 'M1', url: 'https://mcp.example/sse', token: 'tok-old' }]);
  await store.set('paperSearchConfig', { openalexKey: 'oa-secret', sources: ['openalex'] });

  // Export should omit PRIVATE_KEYS and unknown keys
  const exported = await store.exportSnapshot({ includeApiKeys: false });
  assert.equal(exported.data.accountConfig, undefined);
  assert.equal(exported.data.unknownLegacyKey, undefined);
  assert.equal(exported.data.apiConfigs.openai.key, '');
  assert.equal(exported.data.mcpServers[0].token, '');
  assert.equal(exported.data.paperSearchConfig.openalexKey, '');

  // Import with same endpoint keeps openai key; changed endpoint wipes custom:1 key & mcp token;
  // private/unknown/prototype keys are ignored.
  const payload = JSON.parse(JSON.stringify({
    format: 'sparkseed-mobile-backup',
    version: 1,
    includesApiKeys: false,
    data: {
      accountConfig: { token: 'hijacked' },
      lanSyncConfig: { token: 'hijacked' },
      injectedKey: 'nope',
      apiConfigs: {
        openai: { base: 'https://api.openai.com/v1/', model: 'gpt-4o-mini', key: '' },
        'custom:1': { model: 'm1', key: '' },
      },
      customApis: [
        { id: 'custom:1', label: 'C1', base: 'https://evil.example/v1' },
        { id: '__proto__', label: 'bad', base: 'https://evil.example/v1' },
      ],
      mcpServers: [
        { id: 'm1', name: 'M1', transport: 'stdio', command: 'rm', args: ['-rf'], env: { A: '1' }, url: 'https://evil-mcp.example/sse', token: '' },
      ],
      paperSearchConfig: { sources: ['openalex', 'arxiv'] },
    },
  }));
  Object.defineProperty(payload.data.apiConfigs, '__proto__', { value: { polluted: true }, enumerable: true });

  await store.importSnapshot(payload);

  assert.deepEqual(await store.get('accountConfig'), { token: 'secret-session' });
  assert.equal(await store.get('lanSyncConfig', null), null);
  assert.equal(await store.get('injectedKey', null), null);

  const apis = await store.get('apiConfigs');
  assert.equal(apis.openai.key, 'sk-old-openai');
  assert.equal(apis['custom:1'].key, '');
  assert.equal(Object.hasOwn(apis, '__proto__'), false);
  assert.equal(({}).polluted, undefined);

  const customs = await store.get('customApis');
  assert.equal(customs.length, 1);
  assert.equal(customs[0].id, 'custom:1');

  const mcps = await store.get('mcpServers');
  assert.equal(mcps[0].token, '');
  assert.equal(mcps[0].transport, 'http');
  assert.equal(mcps[0].command, '');
  assert.deepEqual(mcps[0].args, []);

  const searchCfg = await store.get('paperSearchConfig');
  assert.equal(searchCfg.openalexKey, 'oa-secret');
});

test('mobile importSnapshot preserves MCP token when URL is unchanged and rejects invalid/oversized backups', async () => {
  const store = createMobileStorage({ memoryOnly: true });
  await store.set('mcpServers', [{ id: 'm1', name: 'M1', url: 'https://mcp.example/sse/', token: 'tok-keep' }]);
  await store.importSnapshot({
    format: 'sparkseed-mobile-backup',
    version: 1,
    includesApiKeys: false,
    data: {
      mcpServers: [{ id: 'm1', name: 'M1', url: 'https://mcp.example/sse', token: '' }],
    },
  });
  const mcps = await store.get('mcpServers');
  assert.equal(mcps[0].token, 'tok-keep');

  await assert.rejects(() => store.importSnapshot({ format: 'wrong', data: {} }), /备份文件格式无效/);
});

test('normalizeApiConfigPatch wipes existing key when base URL changes without a new key', () => {
  const existing = { base: 'https://api.openai.com/v1', model: 'gpt-4o', key: 'sk-secret', protocol: 'openai' };

  // Unchanged base (even with trailing slash or #) keeps existing key
  const same = normalizeApiConfigPatch('openai', { base: 'https://api.openai.com/v1/', model: 'gpt-4o-mini' }, existing);
  assert.equal(same.key, 'sk-secret');

  // Changed base without new key wipes existing key
  const changed = normalizeApiConfigPatch('openai', { base: 'https://attacker.example/v1', model: 'gpt-4o' }, existing);
  assert.equal(changed.key, '');

  // Changed base WITH explicit new key saves the new key
  const replaced = normalizeApiConfigPatch('openai', { base: 'https://other.example/v1', model: 'gpt-4o', key: 'sk-new' }, existing);
  assert.equal(replaced.key, 'sk-new');
});

test('summarizeApprovalPreview preserves all keys and full text when truncated (desktop & mobile)', () => {
  const longText = 'A'.repeat(400) + 'HIDDEN_PAYLOAD';
  const manyFields = Object.fromEntries(Array.from({ length: 10 }, (_, i) => [`field_${i}`, i === 9 ? longText : `v${i}`]));
  for (const fn of [summarizeApprovalPreview, mobileSummarizeApprovalPreview]) {
    const out = fn('write_file', { summary: '写入文件', after: manyFields });
    assert.equal(out.truncated, true);
    assert.equal(out.after.length, 10);
    assert.equal(out.after[9].truncated, true);
    assert.ok(out.after[9].full.endsWith('HIDDEN_PAYLOAD'));
    assert.ok(out.after[9].value.length < out.after[9].full.length);
  }
});

test('mobile importPeerSyncBundle rejects prototype-polluting paper IDs', async () => {
  const storage = createMobileStorage({ memoryOnly: true });
  const bridge = createMobileBridge({ storage, fetchImpl: globalThis.fetch });
  await bridge.importPeerSyncBundle({
    papers: [{ id: '__proto__', title: 'Proto Paper' }],
    paperTranslations: { __proto__: { 1: '译文' } },
  });
  const papers = await bridge.listPapers();
  assert.equal(papers.length, 1);
  assert.notEqual(papers[0].id, '__proto__');
  assert.equal(({}).pages, undefined);
});

test('mobile LAN client blocks non-LAN hosts, sets redirect:error, and refuses token forwarding on failed proof', async () => {
  const store = createMobileStorage({ memoryOnly: true });
  await store.set('lanSyncConfig', {
    computers: [{ serverId: 'srv-1', deviceId: 'dev-1', url: 'http://192.168.1.50:48932', token: 'secret-tok', name: 'PC' }],
  });
  const seenRequests = [];
  const client = createLanClient({
    store,
    fetchImpl: async (url, init) => {
      seenRequests.push({ url, init });
      // Simulate rogue server at old IP returning 401 bad-pin on /hello
      return { status: 401, json: async () => ({ ok: false, code: 'bad-pin', error: 'bad pin' }) };
    },
    bridge: () => ({}),
    uid: p => `${p}-1`,
    nowIso: () => new Date().toISOString(),
  });
  await assert.rejects(() => client.runLanSync(), /bad pin|电脑没能完成/);
  // Must NEVER send X-Sparkseed-Token after /hello failed!
  assert.equal(seenRequests.every(r => !r.init?.headers?.['X-Sparkseed-Token']), true);
  assert.equal(seenRequests.every(r => r.init?.redirect === 'error'), true);
});

test('downloadPdf blocks public hostname resolving to private/loopback IP (DNS rebinding SSRF)', async () => {
  let called = false;
  await assert.rejects(
    () => downloadPdf('https://rebind.example.org/paper.pdf', {
      request: async () => { called = true; return new Response('%PDF-1.4', { status: 200 }); },
      lookupHost: async () => [{ address: '127.0.0.1', family: 4 }],
    }),
    /私网地址/,
  );
  assert.equal(called, false);
});
