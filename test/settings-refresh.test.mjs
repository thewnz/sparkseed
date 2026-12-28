import test from 'node:test';
import assert from 'node:assert/strict';
import dgram from 'node:dgram';
import { createHash } from 'node:crypto';
import { existsSync, readFileSync } from 'node:fs';
import { createLanSyncServer } from '../desktop/lan-sync.mjs';
import {
  LAN_DISCOVERY_PORT, LAN_DISCOVERY_PROBE, normalizeDiscovered, pairingCode, pairingCommitment, parseLanAddress, randomNonce, sha256Hex,
} from '../desktop/sync-core.mjs';
import { createLanClient } from '../mobile-src/mobile/lan-client.mjs';
import { createMobileBridge } from '../mobile-src/mobile/bridge.mjs';
import { createMobileStorage } from '../mobile-src/mobile/store-idb.mjs';
import { createMobileAutomation } from '../mobile-src/mobile/automation.mjs';
import {
  POSTPONE_MS, REQUIRED_POSTPONE_MS, applyUpdateDecision, createUpdateScheduler, parseReleaseBodyPush, parseUpdatePush, shouldPromptUpdate,
} from '../desktop/update-policy.mjs';
import { DEFAULT_UPDATE_SOURCE, FALLBACK_RELEASE_API, GITHUB_UPDATE_SOURCE, checkRelease, checkReleaseWithFallback } from '../desktop/release-check.mjs';
import { applyPushToManifest, buildPushBlock, buildUpdatesManifest } from '../scripts/generate-updates-manifest.mjs';
import { automationSummary, groupJobs, jobDetail, jobError, jobNotice, jobStatusLabel } from '../src/automation-view.mjs';

const root = new URL('../', import.meta.url);
const read = file => readFileSync(new URL(file, root), 'utf8').replace(/\r\n/g, '\n');
const tick = (ms = 20) => new Promise(resolve => setTimeout(resolve, ms));

test('duplicated desktop and mobile modules stay identical', () => {
  const pairs = [
    ['desktop/sync-core.mjs', 'mobile-src/mobile/sync-core.mjs'],
    ['desktop/update-policy.mjs', 'mobile-src/mobile/update-policy.mjs'],
    ['desktop/update-channel.mjs', 'mobile-src/mobile/update-channel.mjs'],
    ['desktop/appearance.mjs', 'mobile-src/mobile/appearance.mjs'],
    ...['ui/sync-kit.jsx', 'ui/sync-kit.css', 'ui/update-push-banner.jsx', 'ui/release-settings.jsx',
      'automation-settings.jsx', 'automation-view.mjs', 'preferences.css', 'icons.jsx'].map(f => [`src/${f}`, `mobile-src/${f}`]),
  ];
  for (const [desk, mobile] of pairs) assert.equal(read(mobile), read(desk), `${mobile} must match ${desk}`);
});

test('modules touched by this refresh do not cross the desktop/mobile boundary', () => {
  const mobileFiles = ['mobile-src/mobile/lan-client.mjs', 'mobile-src/mobile/sync-core.mjs', 'mobile-src/mobile/update-policy.mjs',
    'mobile-src/mobile/appearance.mjs', 'mobile-src/mobile/automation.mjs', 'mobile-src/ui/lan-sync-section.jsx', 'mobile-src/ui/sync-kit.jsx',
    'mobile-src/ui/update-push-banner.jsx', 'mobile-src/ui/release-settings.jsx', 'mobile-src/automation-settings.jsx',
    'mobile-src/automation-view.mjs', 'mobile-src/preferences.jsx'];
  for (const file of mobileFiles) assert.doesNotMatch(read(file), /from\s+['"](?:\.\.\/)+(?:desktop|src)\//, file);
  for (const file of ['src/ui/lan-sync-section.jsx', 'src/ui/lan-pair-prompt.jsx', 'desktop/lan-sync.mjs', 'desktop/update-policy.mjs']) {
    assert.doesNotMatch(read(file), /mobile-src\//, file);
  }
});

test('workspace privacy lock is gone on both platforms', () => {
  for (const dir of ['src', 'mobile-src']) {
    assert.equal(existsSync(new URL(`${dir}/ui/privacy-lock.jsx`, root)), false);
    for (const file of ['main.jsx', 'preferences.jsx', 'command-palette.jsx', 'user-guide.jsx', 'design-system.css', 'preferences.css']) {
      assert.doesNotMatch(read(`${dir}/${file}`), /PrivacyLock|privacy-pin|topbar-lock-btn|onLockWorkspace|隐私锁|ss-otp/, `${dir}/${file}`);
    }
  }
  assert.doesNotMatch(read('mobile-src/mobile/mobile.css'), /privacy|topbar-lock/);
});

test('pairing helpers produce stable codes and reject foreign devices', () => {
  for (const text of ['', 'abc', '火花'.repeat(40), 'x'.repeat(1000)]) {
    assert.equal(sha256Hex(text), createHash('sha256').update(text).digest('hex'));
  }
  const input = { clientNonce: randomNonce(), serverNonce: randomNonce(), serverId: 's1', requestId: 'r1' };
  assert.match(pairingCode(input), /^\d{6}$/);
  assert.equal(pairingCode(input), pairingCode({ ...input }));
  assert.equal(parseLanAddress('192.168.1.5'), 'http://192.168.1.5:43210');
  assert.throws(() => parseLanAddress('8.8.8.8'));
  assert.equal(normalizeDiscovered({ app: 'other', serverId: 'x', port: 43210 }, '192.168.1.5'), null);
  assert.equal(normalizeDiscovered({ app: 'sparkseed', serverId: 'x', port: 43210 }, '8.8.8.8'), null);
  assert.equal(normalizeDiscovered({ app: 'sparkseed', serverId: 'x', port: 43210, deviceName: 'PC' }, '192.168.1.5').url, 'http://192.168.1.5:43210');
});

function makeServer(extra = {}) {
  return createLanSyncServer({
    deviceName: 'Lab-PC',
    discoveryPort: 0,
    getExportSnapshot: () => ({
      counts: { ideas: 1, notes: 0, papers: 1 },
      ideas: [{ id: 'i1', body: 'idea', created: '2026-12-27T10:00:00Z' }],
      notes: [],
      papers: [{ id: 'p1', title: 'Paper', page_count: 1 }],
      paperTranslations: { p1: { 1: '已有译文' } },
    }),
    applyImportSnapshot: () => ({ ideas: 0, notes: 0, papers: 0 }),
    ...extra,
  });
}

function makeClient(fetchImpl = fetch) {
  const store = createMobileStorage({ memoryOnly: true });
  const bridge = createMobileBridge({ storage: store, fetchImpl });
  let n = 0;
  const client = createLanClient({ store, fetchImpl, bridge: () => bridge, uid: p => `${p}-${++n}`, nowIso: () => new Date().toISOString(), pollMs: 5 });
  return { store, bridge, client };
}

test('LAN discovery answers probes and pairing by code enables trusted resync until revoked', async () => {
  const seen = [];
  const server = makeServer({ onChange: s => seen.push(s) });
  const st = await server.start(0);
  const base = `http://127.0.0.1:${st.port}`;
  try {
    assert.ok(st.discoverable);
    const probe = dgram.createSocket('udp4');
    const reply = await new Promise((resolve, reject) => {
      const timer = setTimeout(() => reject(new Error('no discovery reply')), 3000);
      probe.on('message', msg => { clearTimeout(timer); resolve(JSON.parse(msg.toString())); });
      probe.send(LAN_DISCOVERY_PROBE, st.discoveryPort, '127.0.0.1');
    }).finally(() => probe.close());
    assert.equal(reply.serverId, st.serverId);
    assert.equal(reply.port, st.port);
    assert.equal(reply.pin, undefined);

    assert.equal((await fetch(`${base}/api/lan-sync/export`)).status, 401);

    const { client, bridge, store } = makeClient();
    const found = await client.findLanComputer(base);
    assert.equal(found.deviceName, 'Lab-PC');

    const rejected = await client.requestLanPairing(found);
    server.respond(rejected.requestId, false);
    await assert.rejects(client.waitLanPairing(rejected.requestId), /拒绝/);

    const req = await client.requestLanPairing(found);
    const pending = server.status().pending[0];
    assert.equal(pending.code, req.code);
    assert.equal(server.status().devices.length, 0);
    server.respond(pending.id, true);
    const paired = await client.waitLanPairing(req.requestId);
    assert.equal(paired.state, 'approved');
    assert.equal(paired.config.computers.length, 1);
    assert.equal(JSON.stringify(paired.config).includes('token'), false);

    const stages = [];
    client.onLanSyncProgress(p => stages.push(p.stage));
    const res = await client.runLanSync('', '', paired.id);
    assert.equal(res.ok, true);
    assert.deepEqual(stages, ['connecting', 'pulling', 'merging', 'pushing', 'done']);
    assert.equal((await bridge.listPaperTranslations('p1')).translations[1], '已有译文');
    assert.ok(seen.some(s => s.transfer?.stage === 'sending'));
    assert.equal((await client.discoverLanComputers()).devices[0].trusted, true);

    const token = (await store.get('lanSyncConfig', {})).computers[0].token;
    await server.configure({ revokeDevice: server.status().devices[0].id });
    await assert.rejects(client.runLanSync('', '', paired.id), /取消/);
    assert.equal((await client.getLanSyncConfig()).computers.length, 0);
    assert.equal((await fetch(`${base}/api/lan-sync/export`, { headers: { 'X-Sparkseed-Token': token } })).status, 401);
  } finally {
    await server.stop();
  }
});

test('LAN pairing rejects forged commitments, limits attempts and never leaks tokens to impostors', async () => {
  const server = makeServer();
  const st = await server.start(0);
  const base = `http://127.0.0.1:${st.port}`;
  const post = (path, body) => fetch(`${base}/api/lan-sync/${path}`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
  try {
    const started = await post('request', { clientId: 'a', name: 'A', commitment: pairingCommitment(randomNonce()) }).then(r => r.json());
    const forged = await post('reveal', { requestId: started.requestId, secret: started.secret, clientNonce: randomNonce() });
    assert.equal(forged.status, 400);
    let last;
    for (let i = 0; i < 6; i++) last = await post('request', { clientId: 'a', name: 'A', commitment: pairingCommitment(randomNonce()) });
    assert.equal(last.status, 429);
    for (let i = 0; i < 20; i++) await fetch(`${base}/api/lan-sync/ping`, { headers: { 'X-Sparkseed-Token': 'nope' } });
    assert.equal((await fetch(`${base}/api/lan-sync/ping`)).status, 429);
  } finally {
    await server.stop();
  }

  const sent = [];
  const impostor = async (url, init) => {
    sent.push(init?.headers || {});
    return Response.json({ ok: true, app: 'sparkseed', protocol: 2, serverId: 'srv', deviceName: 'PC', port: 43210, proof: 'f'.repeat(64) });
  };
  const { client, store } = makeClient(impostor);
  await store.set('lanSyncConfig', { computers: [{ serverId: 'srv', url: 'http://192.168.1.9:43210', token: 'secret', deviceId: 'd1', name: 'PC' }] });
  await assert.rejects(client.runLanSync());
  assert.equal(sent.some(h => h['X-Sparkseed-Token']), false);
});

test('legacy single-computer LAN config migrates and Android discovery stays scoped', async () => {
  const { client, store } = makeClient();
  await store.set('lanSyncConfig', { url: 'http://192.168.1.2:43210', token: 'old', lastDevice: 'Old PC' });
  const cfg = await client.getLanSyncConfig();
  assert.equal(cfg.computers[0].name, 'Old PC');
  assert.equal(cfg.token, undefined);
  const plugin = read('mobile/android/app/src/main/java/com/sparkseed/mobile/LanSyncPlugin.java');
  assert.match(plugin, new RegExp(`DISCOVERY_PORT\\s*=\\s*${LAN_DISCOVERY_PORT}`));
  assert.ok(plugin.includes(LAN_DISCOVERY_PROBE));
  assert.doesNotMatch(read('mobile/android/app/src/main/res/xml/network_security_config.xml'), /<base-config[^>]*cleartextTrafficPermitted="true"/);
});

test('update push policy handles levels, postponing, skipping and required updates', async () => {
  const ctx = { current: '0.8.0', latest: '0.9.0', platform: 'desktop' };
  assert.equal(parseUpdatePush({ level: 'bogus' }, ctx), null);
  assert.equal(parseUpdatePush({ level: 'pushed', platforms: ['mobile'] }, ctx), null);
  assert.equal(parseUpdatePush({ level: 'required', minVersion: '0.7.0' }, ctx).level, 'pushed');
  assert.equal(parseUpdatePush({ level: 'required', minVersion: '0.8.5' }, ctx).level, 'required');
  assert.deepEqual(parseReleaseBodyPush('notes\n<!-- sparkseed-push: required | 修复问题 -->'), { push: { level: 'required', message: '修复问题' }, notes: 'notes' });

  const rel = { available: true, latest: '0.9.0', push: { level: 'pushed', id: 'a' } };
  const now = 1_000_000;
  assert.equal(shouldPromptUpdate(rel, {}, now), true);
  const later = applyUpdateDecision({}, rel, 'postpone', now);
  assert.equal(shouldPromptUpdate(rel, later, now + 1000), false);
  assert.equal(shouldPromptUpdate(rel, later, now + POSTPONE_MS), true);
  const skipped = applyUpdateDecision({}, rel, 'skip', now);
  assert.equal(shouldPromptUpdate(rel, skipped, now), false);
  assert.equal(shouldPromptUpdate({ ...rel, push: { level: 'pushed', id: 'b' } }, skipped, now), true);
  const required = { ...rel, push: { level: 'required', id: 'a' } };
  assert.equal(shouldPromptUpdate(required, skipped, now), true);
  assert.throws(() => applyUpdateDecision({}, required, 'skip', now), /不能跳过/);
  assert.equal(applyUpdateDecision({}, required, 'postpone', now).postponedUntil, now + REQUIRED_POSTPONE_MS);

  let runs = 0;
  const scheduler = createUpdateScheduler({ check: async () => { runs++; }, initialDelayMs: 1, intervalMs: 10 });
  scheduler.start();
  await tick(80);
  scheduler.stop();
  const after = runs;
  await tick(30);
  assert.ok(runs >= 2);
  assert.equal(runs, after);
});

test('desktop update check reads push blocks and falls back to GitHub Releases', async () => {
  const manifest = buildUpdatesManifest({ version: '0.9.0', push: buildPushBlock({ level: 'required', message: '请更新', id: 'p1' }) });
  const res = await checkRelease(GITHUB_UPDATE_SOURCE, '0.8.1', async () => Response.json(manifest));
  assert.deepEqual(res.push, { level: 'required', message: '请更新', id: 'p1' });
  assert.equal(applyPushToManifest(manifest, null).push, undefined);

  const calls = [];
  const fallback = await checkReleaseWithFallback(DEFAULT_UPDATE_SOURCE, '0.8.1', async url => {
    calls.push(url);
    if (url === FALLBACK_RELEASE_API) return Response.json({ tag_name: 'v0.9.1', html_url: 'https://github.com/thewnz/sparkseed/releases/tag/v0.9.1', body: '<!-- sparkseed-push: pushed | 新功能 -->\n说明' });
    return new Response('', { status: 503 });
  });
  assert.deepEqual(calls, [DEFAULT_UPDATE_SOURCE, GITHUB_UPDATE_SOURCE, FALLBACK_RELEASE_API]);
  assert.equal(fallback.latest, '0.9.1');
  assert.equal(fallback.push.level, 'pushed');
  assert.equal(fallback.notes, '说明');
  await assert.rejects(checkReleaseWithFallback('https://example.com/u.json', '0.8.1', async () => new Response('', { status: 503 })));
});

test('mobile update push can be skipped and restored', async () => {
  const manifest = buildUpdatesManifest({ version: '9.9.9', push: buildPushBlock({ level: 'pushed', message: '手机端修复', id: 'm1', platforms: ['mobile'] }) });
  const mobile = createMobileBridge({ storage: createMobileStorage({ memoryOnly: true }), fetchImpl: async () => Response.json(manifest) });
  const rel = await mobile.checkRelease();
  assert.equal(rel.push.message, '手机端修复');
  assert.equal((await mobile.getUpdateStatus()).prompt, true);
  const skipped = await mobile.decideUpdate('skip');
  assert.equal(skipped.prompt, false);
  assert.equal(skipped.skipped, true);
  assert.equal((await mobile.decideUpdate('reset')).prompt, true);
  for (const dir of ['src', 'mobile-src']) {
    assert.match(read(`${dir}/ui/update-push-banner.jsx`), /update-push-banner/);
    assert.match(read(`${dir}/main.jsx`), /<UpdatePushBanner/);
  }
  assert.match(read('docs/update-push.md'), /--push/);
});

test('automation view groups jobs and speaks plainly', () => {
  const groups = groupJobs([{ status: 'waiting' }, { status: 'failed' }, { status: 'running' }, { status: 'ended' }]);
  assert.equal(groups.attention.length, 2);
  assert.equal(groups.active.length, 1);
  assert.equal(groups.done.length, 1);
  assert.equal(jobStatusLabel({ status: 'ended', result: { ok: true } }), '已完成');
  assert.equal(jobDetail({ kind: 'paper-quiz', attempts: 2, stage: '失败' }), '复习自测 · 第 2 次尝试');
  assert.match(jobNotice({ rules: [{ id: 'paper-plain', enabled: false }] }), /论文摘要/);
  assert.match(jobError('ECONNRESET'), /重试/);
  assert.match(automationSummary({ mode: 'act', autoPlain: true }), /自动准备论文摘要/);
  const ui = read('src/automation-settings.jsx');
  for (const api of ['getAutomation', 'onAutomationChanged', 'saveAutomation', 'approveAutomation', 'retryAutomation', 'dismissAutomation', 'scanAutomation']) {
    assert.ok(ui.includes(api), api);
  }
});

test('mobile automation runs independently through the mobile bridge', async () => {
  const store = createMobileStorage({ memoryOnly: true });
  const done = [];
  let fail = true;
  const bridge = {
    listPapers: async () => [{ id: 'p1', title: 'Paper', status: 'ready' }],
    generatePlain: async id => { done.push(id); },
    generateQuiz: async () => { if (fail) throw new Error('网络中断'); },
  };
  let n = 0;
  const auto = createMobileAutomation({ store, bridge: () => bridge, uid: p => `${p}${++n}`, nowIso: () => 'now', emit: () => {}, hasModel: async () => true }).methods;
  await auto.saveAutomation({ mode: 'record', autoPlain: true, autoQuiz: true });
  await auto.scanAutomation();
  await tick();
  let state = await auto.getAutomation();
  assert.equal(state.attention, 2);
  const plain = state.jobs.find(j => j.kind === 'paper-plain');
  const quiz = state.jobs.find(j => j.kind === 'paper-quiz');
  await auto.approveAutomation(plain.id);
  await auto.approveAutomation(quiz.id);
  await tick();
  state = await auto.getAutomation();
  assert.deepEqual(done, ['p1']);
  assert.equal(state.jobs.find(j => j.id === quiz.id).status, 'failed');
  fail = false;
  await auto.retryAutomation(quiz.id);
  await tick();
  state = await auto.getAutomation();
  assert.ok(state.jobs.every(j => j.status === 'ended'));
  assert.equal((await auto.scanAutomation()).jobs.length, 2);
});
