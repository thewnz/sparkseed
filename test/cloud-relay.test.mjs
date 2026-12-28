import test from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { mkdtempSync, readdirSync, readFileSync, rmSync, statSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createSyncRelay, leadingZeroBits, POLICY_VERSION, usageReport } from '../scripts/sync-relay/server.mjs';
import { createEmailProvider, smtpSend } from '../scripts/sync-relay/providers.mjs';
import { METRICS } from '../scripts/sync-relay/stats.mjs';
import { createUsageStats, USAGE_METRICS } from '../desktop/usage-stats.mjs';
import { connect as netConnect, createServer } from 'node:net';
import { ACCOUNT_POLICY_VERSION, createAccountClient, normalizeEmail, solveChallenge } from '../desktop/account-client.mjs';
import { CLOUD_RELAY_URL, createCloudRelay, decryptSnapshot, encryptSnapshot, toBase64, unionSnapshots } from '../desktop/cloud-relay.mjs';
import { createMobileBridge } from '../mobile-src/mobile/bridge.mjs';
import { createMobileStorage } from '../mobile-src/mobile/store-idb.mjs';
import { getCloudSyncState, registerCloudSyncProvider, runCloudSync } from '../src/cloud-sync.mjs';
import { accountPolicies } from '../src/account-policy.mjs';
import { openStore } from '../desktop/store.mjs';
import { createSyncSnapshot } from '../desktop/sync-snapshot.mjs';

const read = file => readFileSync(new URL(`../${file}`, import.meta.url), 'utf8').replace(/\r\n/g, '\n');
const MAIL = 'reader@example.com';
const AGREE = { consent: true, adult: true };
const OPERATOR = { operator: { name: '测试运营方', contact: 'help@example.com' } };

async function until(check, label = 'condition') {
  const end = Date.now() + 5000;
  for (;;) {
    const value = await check();
    if (value) return value;
    if (Date.now() > end) throw new Error(`timed out waiting for ${label}`);
    await new Promise(r => setTimeout(r, 10));
  }
}

function files(dir) {
  return readdirSync(dir).flatMap(name => {
    const path = join(dir, name);
    return statSync(path).isDirectory() ? files(path) : [path];
  });
}

async function withRelay(fn, options = {}) {
  const stateDir = mkdtempSync(join(tmpdir(), 'sparkseed-relay-'));
  const codes = new Map();
  const email = { name: '测试邮箱', send: async (to, code, purpose) => { codes.set(`${purpose}:${to}`, code); } };
  const relay = createSyncRelay({
    stateDir, config: OPERATOR, email, powBits: 4, otpResendMs: 0, otpPerIpHour: 100, otpPerEmailDay: 100,
    inboxWaitMs: 200, exchangeTimeoutMs: 3000, flushMs: 0, ...options,
  });
  const port = await relay.listen({ port: 0 });
  const clients = [];
  const ctx = { baseUrl: `http://127.0.0.1:${port}`, stateDir, clients, relay, code: (purpose, to = MAIL) => codes.get(`${purpose}:${to}`) };
  try { await fn(ctx); }
  finally {
    for (const c of clients) c.dispose?.();
    await relay.close();
    rmSync(stateDir, { recursive: true, force: true });
  }
}

async function login(ctx, call, email = MAIL) {
  await call('sendCode', { ...AGREE, email });
  return call('loginEmail', { ...AGREE, email, code: ctx.code('login', email) });
}

function desktopClient(ctx, data = { ideas: [] }, extra = {}) {
  const saved = { value: {} };
  const accountState = { value: {} };
  const device = { data };
  const account = createAccountClient({
    baseUrl: ctx.baseUrl, deviceName: 'Lab-PC', fetchImpl: extra.fetchImpl,
    loadState: () => accountState.value, saveState: v => { accountState.value = v; },
  });
  const client = createCloudRelay({
    account, retryMs: 20,
    loadState: () => saved.value,
    saveState: v => { saved.value = v; },
    exportSnapshot: () => structuredClone(device.data),
    importSnapshot: incoming => {
      const { snapshot, added } = unionSnapshots(device.data, incoming);
      device.data = snapshot;
      return added;
    },
    ...extra,
  });
  ctx.clients.push(client, account);
  const call = (a, p) => account.call(a, p);
  return { client, account, call, device, saved, accountState, signIn: email => login(ctx, call, email) };
}

function mobileClient(ctx) {
  const storage = createMobileStorage({ memoryOnly: true });
  const bridge = createMobileBridge({ storage, fetchImpl: fetch, cloudRelayUrl: ctx.baseUrl, cloudRelayPollMs: 10 });
  ctx.clients.push({ dispose: () => { void bridge.cloudSyncCall('disable').catch(() => {}); } });
  const account = (a, p) => bridge.accountCall(a, p);
  return { storage, bridge, account, call: (a, p) => bridge.cloudSyncCall(a, p), signIn: email => login(ctx, account, email) };
}

async function connect(a, b) {
  await a.signIn();
  await b.signIn();
  await a.client.call('enable');
  const status = await b.client.call('enable');
  assert.equal(status.error, '');
  return status;
}

test('account and relay modules are shared verbatim and point at the deployed service', () => {
  for (const [a, b] of [
    ['desktop/cloud-relay.mjs', 'mobile-src/mobile/cloud-relay.mjs'],
    ['desktop/account-client.mjs', 'mobile-src/mobile/account-client.mjs'],
    ['desktop/usage-stats.mjs', 'mobile-src/mobile/usage-stats.mjs'],
    ['desktop/research-overview.mjs', 'mobile-src/mobile/research-overview.mjs'],
    ['src/ui/usage-stats.jsx', 'mobile-src/ui/usage-stats.jsx'],
    ['src/cloud-sync.mjs', 'mobile-src/cloud-sync.mjs'],
    ['src/account-policy.mjs', 'mobile-src/account-policy.mjs'],
    ['src/ui/account-settings.jsx', 'mobile-src/ui/account-settings.jsx'],
    ['src/ui/account-settings.css', 'mobile-src/ui/account-settings.css'],
  ]) assert.equal(read(b), read(a), b);
  assert.equal(CLOUD_RELAY_URL, 'https://47.111.94.122/sparkseed-sync');
  assert.equal(ACCOUNT_POLICY_VERSION, POLICY_VERSION);
  assert.equal(normalizeEmail(' Me@Example.COM '), 'me@example.com');
  assert.throws(() => normalizeEmail('a@b'), /邮箱/);
  assert.throws(() => normalizeEmail('a@b.com\r\nRCPT TO:<x@y.com>'), /邮箱/);
});

test('snapshots are encrypted and bound to their account and exchange', async () => {
  const key = toBase64(crypto.getRandomValues(new Uint8Array(32)));
  const sealed = await encryptSnapshot(key, 'acct', 'x|ask', { ideas: [{ body: 'secret idea' }] });
  assert.equal(Buffer.from(sealed, 'base64').toString('latin1').includes('secret idea'), false);
  assert.equal((await decryptSnapshot(key, 'acct', 'x|ask', sealed)).ideas[0].body, 'secret idea');
  await assert.rejects(decryptSnapshot(key, 'acct', 'x|answer', sealed), /无法读取/);
  await assert.rejects(decryptSnapshot(key, 'other', 'x|ask', sealed), /无法读取/);
});

test('union keeps both sides and follows papers by title', () => {
  const base = { ideas: [{ id: 'a', body: 'one' }], papers: [{ id: 'p1', title: 'Paper' }], paperTranslations: { p1: { 1: '一' } } };
  const extra = {
    ideas: [{ id: 'b', body: 'one' }, { id: 'c', body: 'two' }],
    papers: [{ id: 'x9', title: 'paper' }, { id: 'p1', title: 'Other' }],
    paperTranslations: { x9: { 1: '旧', 2: '二' }, p1: { 1: '另一篇' } },
  };
  const { snapshot, added } = unionSnapshots(base, extra);
  assert.deepEqual(snapshot.paperTranslations.p1, { 1: '一', 2: '二' });
  const other = snapshot.papers.find(p => p.title === 'Other');
  assert.notEqual(other.id, 'p1');
  assert.equal(snapshot.paperTranslations[other.id][1], '另一篇');
  assert.equal(added.ideas, 1);
  assert.deepEqual(unionSnapshots(snapshot, extra).snapshot, snapshot);
});

test('pairing codes are retired and cloud relay requires a signed-in account', async () => {
  await withRelay(async ctx => {
    assert.equal((await fetch(`${ctx.baseUrl}/v1/spaces`, { method: 'POST' })).status, 410);
    assert.equal((await fetch(`${ctx.baseUrl}/v2/relay/peers`)).status, 401);
    assert.equal((await fetch(`${ctx.baseUrl}/v2/relay/key`, { method: 'PUT', body: '{}' })).status, 401);
    const a = desktopClient(ctx);
    await assert.rejects(a.client.call('enable'), /登录/);
    await assert.rejects(a.client.call('sync'), /登录/);
    assert.throws(() => a.client.call('invite'), /不支持/);
    assert.throws(() => a.client.call('join', 'ABCDEFGH'), /不支持/);
    assert.throws(() => a.call('session'), /不支持/);
  });
});

test('sign-up stays closed until an operator and a provider are configured', async () => {
  await withRelay(async ctx => {
    const meta = await (await fetch(`${ctx.baseUrl}/v2/meta`)).json();
    assert.deepEqual(meta.methods, { email: false });
    const a = desktopClient(ctx);
    await assert.rejects(a.call('sendCode', { ...AGREE, email: MAIL }), /暂未开放/);
  }, { config: {} });
  await withRelay(async ctx => {
    const a = desktopClient(ctx);
    await assert.rejects(a.signIn(), /不开放/);
    assert.equal(ctx.code('login'), undefined);
  }, { mode: 'closed' });
});

test('only email sign-in is offered', async () => {
  await withRelay(async ctx => {
    const meta = await (await fetch(`${ctx.baseUrl}/v2/meta`)).json();
    assert.deepEqual(meta.methods, { email: true });
    for (const path of ['/v2/auth/phone/code', '/v2/auth/phone/login', '/v2/auth/qq/start']) {
      assert.equal((await fetch(`${ctx.baseUrl}${path}`, { method: 'POST', body: '{}' })).status, 404, path);
    }
    const a = desktopClient(ctx);
    for (const action of ['loginPhone', 'loginQq', 'bindPhone', 'bindQq', 'unbind']) assert.throws(() => a.call(action, {}), /不支持/);
  });
});

test('email registration needs consent and a valid one-time code', async () => {
  await withRelay(async ctx => {
    const a = desktopClient(ctx);
    await assert.rejects(a.call('sendCode', { email: MAIL, adult: true }), /同意/);
    await assert.rejects(a.call('sendCode', { email: MAIL, consent: true }), /14/);
    const raw = await fetch(`${ctx.baseUrl}/v2/auth/email/code`, { method: 'POST', body: JSON.stringify({ email: MAIL }) });
    assert.equal(raw.status, 400);
    const noPow = await fetch(`${ctx.baseUrl}/v2/auth/email/code`, { method: 'POST', body: JSON.stringify({ email: MAIL, consent: POLICY_VERSION, adult: true }) });
    assert.equal((await noPow.json()).code, 'challenge');

    await a.call('sendCode', { ...AGREE, email: 'Reader@Example.com' });
    const code = ctx.code('login');
    const wrong = code === '000000' ? '111111' : '000000';
    await assert.rejects(a.call('loginEmail', { ...AGREE, email: MAIL, code: wrong }), /不正确/);
    const res = await a.call('loginEmail', { ...AGREE, email: MAIL, code });
    assert.equal(res.created, true);
    assert.equal(res.account.email, 're***@example.com');
    const b = desktopClient(ctx);
    await assert.rejects(b.call('loginEmail', { ...AGREE, email: MAIL, code }), /过期/);
    const again = await b.signIn();
    assert.equal(again.created, false);
    assert.equal(again.account.id, res.account.id);

    const token = a.accountState.value.token.split('.')[1];
    for (const file of files(ctx.stateDir)) {
      const text = readFileSync(file, 'utf8');
      assert.equal(text.includes(MAIL), false, file);
      assert.equal(text.includes(token), false, file);
    }
    assert.equal(JSON.stringify(await a.call('status')).includes(token), false);
  });
});

test('verification codes are rate limited', async () => {
  await withRelay(async ctx => {
    const a = desktopClient(ctx);
    await a.call('sendCode', { ...AGREE, email: MAIL });
    await assert.rejects(a.call('sendCode', { ...AGREE, email: MAIL }), /一分钟/);
    const code = ctx.code('login');
    const wrong = code === '000000' ? '111111' : '000000';
    for (let i = 0; i < 5; i++) await assert.rejects(a.call('loginEmail', { ...AGREE, email: MAIL, code: wrong }));
    await assert.rejects(a.call('loginEmail', { ...AGREE, email: MAIL, code }), /过期/);
  }, { otpResendMs: 60_000 });
});

test('a failed delivery keeps the previous code and does not use the daily allowance', async () => {
  let down = false;
  let last = '';
  const email = {
    name: '测试邮箱',
    send: async (to, code) => {
      if (to.startsWith('nobody')) throw Object.assign(new Error('x'), { stage: 'recipient', providerCode: '550' });
      if (down) throw Object.assign(new Error('x'), { stage: 'connect', providerCode: 'timeout' });
      last = code;
    },
  };
  await withRelay(async ctx => {
    const a = desktopClient(ctx);
    await assert.rejects(a.call('sendCode', { ...AGREE, email: 'nobody@example.com' }), /无法接收/);
    await a.call('sendCode', { ...AGREE, email: MAIL });
    down = true;
    await assert.rejects(a.call('sendCode', { ...AGREE, email: MAIL }), /没有发出去/);
    assert.equal(ctx.relay.ops.status().codes.email.sent, 1);
    assert.equal((await a.call('loginEmail', { ...AGREE, email: MAIL, code: last })).signedIn, true);
  }, { email });
});

test('account management covers profile, email change, sessions, export and deletion', async () => {
  await withRelay(async ctx => {
    const a = desktopClient(ctx);
    const b = desktopClient(ctx);
    await a.signIn();
    await b.signIn();
    assert.equal((await a.call('update', { nickname: '研究员' })).account.nickname, '研究员');
    await assert.rejects(a.call('update', { nickname: '  ' }), /昵称/);

    const next = 'next@example.org';
    await assert.rejects(a.call('sendBindCode', { email: MAIL }), /相同/);
    await a.call('sendBindCode', { email: next });
    await assert.rejects(a.call('bindEmail', { email: next, code: ctx.code('bind', next), currentCode: '123456' }), /当前邮箱/);
    await a.call('sendVerifyCode');
    const code = ctx.code('bind', next);
    const wrong = code === '000000' ? '111111' : '000000';
    await assert.rejects(a.call('bindEmail', { email: next, code: wrong, currentCode: ctx.code('verify') }), /新邮箱/);
    const changed = await a.call('bindEmail', { email: next, code, currentCode: ctx.code('verify') });
    assert.equal(changed.account.email, 'ne***@example.org');

    const other = desktopClient(ctx);
    await other.signIn('taken@example.com');
    await a.call('sendVerifyCode');
    await a.call('sendBindCode', { email: 'taken@example.com' });
    await assert.rejects(a.call('bindEmail', { email: 'taken@example.com', code: ctx.code('bind', 'taken@example.com'), currentCode: ctx.code('verify', next) }), /另一个账户/);

    const { data } = await a.call('exportData');
    assert.equal(data.email, next);
    assert.equal(data.consent.version, POLICY_VERSION);

    await a.call('revoke', 'others');
    await assert.rejects(b.call('refresh'), /重新登录/);
    assert.equal((await b.call('status')).signedIn, false);

    await assert.rejects(a.call('deleteAccount', {}), /验证码/);
    await a.call('sendVerifyCode');
    await a.call('deleteAccount', { code: ctx.code('verify', next) });
    assert.equal((await a.call('status')).signedIn, false);
    assert.equal(usageReport(ctx.stateDir).accounts, 1);
  });
});

test('feature usage is only counted after opt-in', async () => {
  await withRelay(async ctx => {
    const a = desktopClient(ctx);
    await a.signIn();
    a.account.track('ideas');
    await a.account.flushUsage();
    assert.deepEqual((await a.call('refresh')).usage.total.features, {});
    await a.call('update', { featureStats: true });
    a.account.track('ideas', 2);
    await a.account.flushUsage();
    assert.equal((await a.call('refresh')).usage.total.features.ideas, 2);
    assert.equal(Object.values(usageReport(ctx.stateDir).days).at(-1).features.ideas, 2);
    await a.call('update', { featureStats: false });
    assert.deepEqual((await a.call('refresh')).usage.total.features, {});
  });
});

test('desktop and mobile on the same account sync without storing content on the server', async () => {
  await withRelay(async ctx => {
    const desk = desktopClient(ctx, {
      ideas: [{ id: 'd1', body: 'Desktop private idea' }], notes: [],
      papers: [{ id: 'p1', title: 'Relay Paper', page_count: 1 }], paperTranslations: { p1: { 1: '译文' } },
    });
    const phone = mobileClient(ctx);
    await phone.bridge.create({ body: 'Phone idea' });
    await desk.signIn();
    await phone.signIn();

    const first = await desk.client.call('enable');
    assert.equal(first.joined, true);
    await assert.rejects(desk.client.call('sync'), /另一台设备/);
    const joined = await phone.call('enable');
    assert.equal(joined.error, '');
    assert.equal(joined.devices.length, 2);
    assert.equal((await phone.bridge.listPaperTranslations('p1')).translations[1], '译文');
    assert.ok(desk.device.data.ideas.some(i => i.body === 'Phone idea'));

    desk.device.data.ideas.push({ id: 'd2', body: 'Later desktop idea' });
    const res = await desk.client.call('sync');
    assert.equal(res.result.pushed.ideas, 1);
    const again = await desk.client.call('sync');
    assert.equal(again.result.pushed.ideas, 0);
    assert.ok(again.month.bytes > 0);
    assert.equal((await desk.call('refresh')).usage.total.syncs, 3);

    for (const file of files(ctx.stateDir)) {
      const text = readFileSync(file, 'utf8');
      for (const secret of ['Desktop private idea', 'Phone idea', 'Relay Paper', desk.saved.value.priv]) assert.equal(text.includes(secret), false, file);
    }
    assert.equal(JSON.stringify(await desk.client.call('status')).includes(desk.saved.value.priv), false);
    const backup = await phone.storage.exportSnapshot({ includeApiKeys: true });
    assert.equal('cloudSyncConfig' in backup.data, false);
    assert.equal('accountConfig' in backup.data, false);

    const phoneId = (await phone.call('status')).deviceId;
    await desk.call('revoke', phoneId);
    await until(async () => !(await phone.call('status')).signedIn, 'phone signed out');
    assert.equal((await phone.call('status')).joined, false);

    await desk.call('logout');
    await until(async () => !(await desk.client.call('status')).joined, 'desktop relay off');
  });
});

test('different accounts never see each other', async () => {
  await withRelay(async ctx => {
    const a = desktopClient(ctx, { ideas: [{ id: '1', body: 'A' }] });
    const b = desktopClient(ctx, { ideas: [{ id: '2', body: 'B' }] });
    await a.signIn();
    await b.signIn('other@example.com');
    await a.client.call('enable');
    const s = await b.client.call('enable');
    assert.equal(s.devices.length, 1);
    const res = await fetch(`${ctx.baseUrl}/v2/relay/exchange/${a.saved.value.sessionId}`, {
      method: 'POST', body: 'A'.repeat(80),
      headers: { Authorization: `Bearer ${b.accountState.value.token}`, 'X-Sparkseed-Exchange': 'a'.repeat(32) },
    });
    assert.equal(res.status, 404);
    assert.equal(b.device.data.ideas.length, 1);
  });
});

test('limited scopes only move the chosen content', async () => {
  await withRelay(async ctx => {
    const a = desktopClient(ctx, { ideas: [{ id: '1', body: 'idea' }], notes: [{ id: 'n', title: 'Note', content: 'body' }] });
    const b = desktopClient(ctx, { ideas: [{ id: '2', body: 'from b' }], notes: [{ id: 'm', title: 'B note', content: 'x' }] });
    await b.client.call('configure', { scopes: ['ideas'] });
    await connect(a, b);
    assert.equal(b.device.data.notes.length, 1);
    await a.client.call('sync');
    assert.deepEqual(a.device.data.ideas.map(i => i.body).sort(), ['from b', 'idea']);
    assert.equal(a.device.data.notes.length, 1);
  });
});

test('concurrent syncs from two devices both survive', async () => {
  await withRelay(async ctx => {
    const a = desktopClient(ctx);
    const b = desktopClient(ctx);
    await connect(a, b);
    a.device.data.ideas.push({ id: 'a', body: 'A' });
    b.device.data.ideas.push({ id: 'b', body: 'B' });
    await Promise.all([a.client.call('sync'), b.client.call('sync')]);
    await a.client.call('sync');
    assert.equal(a.device.data.ideas.length, 2);
    assert.equal(b.device.data.ideas.length, 2);
  });
});

test('a changed device key is refused, while turning relay off and on keeps trust', async () => {
  await withRelay(async ctx => {
    const pair = await crypto.subtle.generateKey({ name: 'ECDH', namedCurve: 'P-256' }, true, ['deriveBits']);
    const fakePub = toBase64(await crypto.subtle.exportKey('raw', pair.publicKey));
    let tamper = false;
    const a = desktopClient(ctx, { ideas: [] }, {
      fetchImpl: async (url, init) => {
        const res = await fetch(url, init);
        if (!tamper || !url.endsWith('/v2/relay/peers')) return res;
        const json = await res.json();
        for (const p of json.peers) if (!p.self) p.pub = fakePub;
        return Response.json(json, { status: res.status });
      },
    });
    const b = desktopClient(ctx);
    await connect(a, b);
    await b.client.call('disable');
    assert.equal((await b.client.call('enable')).error, '');
    await a.client.call('sync');
    tamper = true;
    await assert.rejects(a.client.call('sync'), /身份发生了变化/);
  });
});

test('relay enforces size and traffic limits and accounts survive a restart', async () => {
  await withRelay(async ctx => {
    const a = desktopClient(ctx);
    const b = desktopClient(ctx);
    await connect(a, b);
    const auth = { Authorization: `Bearer ${a.accountState.value.token}` };
    const url = `${ctx.baseUrl}/v2/relay/exchange/${b.saved.value.sessionId}`;
    assert.equal((await fetch(url, { method: 'POST', headers: { ...auth, 'X-Sparkseed-Exchange': 'b'.repeat(32) }, body: 'x'.repeat(5000) })).status, 413);
    const reopened = createSyncRelay({ stateDir: ctx.stateDir });
    const port = await reopened.listen({ port: 0 });
    try {
      const res = await fetch(`http://127.0.0.1:${port}/v2/account`, { headers: auth });
      assert.equal((await res.json()).account.email, 're***@example.com');
    } finally { await reopened.close(); }
  }, { maxBlobBytes: 4096 });
  await withRelay(async ctx => {
    const a = desktopClient(ctx);
    const b = desktopClient(ctx);
    await connect(a, b);
    await assert.rejects(a.client.call('sync'), /流量/);
  }, { monthlyBytes: 1 });
});

test('automatic sync picks up changes from the other device', async () => {
  await withRelay(async ctx => {
    const a = desktopClient(ctx, { ideas: [] }, { autoMs: 30 });
    const b = desktopClient(ctx);
    await connect(a, b);
    a.client.startAuto();
    a.device.data.ideas.push({ id: 'z', body: 'auto' });
    await until(() => b.device.data.ideas.length === 1, 'auto sync');
    a.client.stopAuto();
  });
});

test('proof of work satisfies the server check', async () => {
  const pow = await solveChallenge('abc', 8);
  assert.ok(leadingZeroBits(createHash('sha256').update(`abc:${pow.nonce}`).digest()) >= 8);
});

test('email provider submits a verification mail over SMTP', async () => {
  const lines = [];
  const server = createServer(socket => {
    let data = false;
    let buffer = '';
    socket.on('error', () => {});
    socket.write('220 ready\r\n');
    socket.on('data', chunk => {
      buffer += chunk;
      let end;
      while ((end = buffer.indexOf('\r\n')) >= 0) {
        const line = buffer.slice(0, end);
        buffer = buffer.slice(end + 2);
        lines.push(line);
        if (data) { if (line === '.') { data = false; socket.write('250 queued\r\n'); } continue; }
        if (line.startsWith('EHLO')) socket.write('250-hello\r\n250 AUTH LOGIN\r\n');
        else if (line === 'AUTH LOGIN') socket.write('334 VXNlcm5hbWU6\r\n');
        else if (lines.at(-2) === 'AUTH LOGIN') socket.write('334 UGFzc3dvcmQ6\r\n');
        else if (lines.at(-3) === 'AUTH LOGIN') socket.write('235 ok\r\n');
        else if (line === 'DATA') { data = true; socket.write('354 go\r\n'); }
        else if (line === 'QUIT') socket.end('221 bye\r\n');
        else socket.write('250 ok\r\n');
      }
    });
  });
  await new Promise(ok => server.listen(0, '127.0.0.1', ok));
  try {
    assert.equal(createEmailProvider({ user: 'me@unknown.example', password: 'x' }), null);
    const provider = createEmailProvider({ user: 'sender@qq.com', password: 'secret' }, opts => smtpSend({
      ...opts, connect: o => { assert.equal(o.host, 'smtp.qq.com'); assert.equal(o.port, 465); return netConnect(server.address().port, '127.0.0.1'); },
    }));
    assert.equal(provider.name, 'QQ 邮箱');
    assert.equal(createEmailProvider({ user: 'me@lab.example', password: 'x', host: 'smtp.lab.example:587' }).port, 587);
    await provider.verify();
    assert.equal(lines.some(l => l.startsWith('MAIL FROM')), false);
    await provider.send('reader@example.com', '482913', 'login');
    assert.ok(lines.includes('RCPT TO:<reader@example.com>'));
    const start = lines.indexOf('', lines.indexOf('DATA'));
    const body = Buffer.from(lines.slice(start + 1, lines.indexOf('.', start)).join(''), 'base64').toString('utf8');
    assert.ok(body.includes('482913'));
  } finally { server.close(); }
});

test('anonymous usage counts are deduplicated, retried once and can be turned off', async () => {
  assert.deepEqual(USAGE_METRICS, METRICS);
  await withRelay(async ctx => {
    const saved = { value: {} };
    let drop = false;
    const stats = createUsageStats({
      baseUrl: ctx.baseUrl, platform: 'windows', version: '0.9.1',
      loadState: () => saved.value, saveState: v => { saved.value = structuredClone(v); },
      fetchImpl: async (url, init) => {
        const res = await fetch(url, init);
        if (drop) { drop = false; throw new Error('lost'); }
        return res;
      },
    });
    ctx.clients.push(stats);
    stats.track('launches');
    stats.track('ideas', 2);
    stats.translated('paper-secret');
    stats.translated('paper-secret');
    stats.translated('paper-2');
    assert.equal(await stats.flush(), false);
    assert.equal(ctx.relay.ops.stats().installs, 0);

    await stats.call('shown');
    drop = true;
    assert.equal(await stats.flush(), false);
    assert.equal(await stats.flush(), true);
    const report = ctx.relay.ops.stats();
    assert.equal(report.installs, 1);
    assert.equal(report.active.day, 1);
    assert.equal(report.totals.ideas, 2);
    assert.equal(report.totals.translatedPapers, 2);
    assert.equal(report.totals.translations, 3);
    assert.deepEqual(report.platforms, { windows: 1 });
    assert.deepEqual(report.versions, { '0.9.1': 1 });
    for (const file of files(ctx.stateDir)) {
      const text = readFileSync(file, 'utf8');
      assert.equal(text.includes('paper-secret'), false);
      assert.equal(text.includes(saved.value.id), false);
    }

    await stats.call('setEnabled', false);
    await until(() => ctx.relay.ops.stats().active.day === 0, 'forget install');
    stats.track('ideas');
    assert.equal(await stats.flush(), false);
    assert.equal(ctx.relay.ops.stats().totals.ideas, 2);
  });
});

test('mobile bridge counts successful actions for anonymous statistics', async () => {
  await withRelay(async ctx => {
    const storage = createMobileStorage({ memoryOnly: true });
    const bridge = createMobileBridge({ storage, fetchImpl: fetch, cloudRelayUrl: ctx.baseUrl, usageStatsLive: true });
    await bridge.create({ body: 'Counted idea' });
    await assert.rejects(bridge.create({ body: '' }));
    await bridge.usageStatsCall('acknowledge');
    await until(() => ctx.relay.ops.stats().totals.ideas === 1, 'mobile stats');
    const backup = await storage.exportSnapshot({ includeApiKeys: true });
    assert.equal('usageStatsConfig' in backup.data, false);
  });
});

test('operator controls pause accounts and registration', async () => {
  await withRelay(async ctx => {
    const a = desktopClient(ctx);
    const { account } = await a.signIn();
    ctx.relay.ops.updateAccount(account.id, { disabled: true });
    await assert.rejects(a.call('refresh'), /重新登录/);
    await assert.rejects(a.signIn(), /暂停/);
    ctx.relay.ops.updateAccount(account.id, { disabled: false, quota: 1024 });
    await a.signIn();
    assert.equal((await a.call('refresh')).usage.month.limit, 1024);
    ctx.relay.ops.configure({ mode: 'closed' });
    await assert.rejects(desktopClient(ctx).signIn('other@example.com'), /不开放/);
    assert.ok(ctx.relay.ops.logs().some(row => row.event === 'admin-disable'));
    assert.equal((await fetch(`${ctx.baseUrl}/v2/admin`)).status, 404);
  });
});

test('privacy notice names the operator and contact', () => {
  const text = JSON.stringify(accountPolicies({ operator: OPERATOR.operator, emailProvider: '测试邮箱', methods: { email: true } }));
  assert.ok(text.includes('测试运营方'));
  assert.ok(text.includes('help@example.com'));
  assert.ok(text.includes('测试邮箱'));
  assert.equal(/手机号|QQ/.test(text), false);
});

test('a registered commercial provider can still gate cloud sync', async () => {
  assert.equal((await getCloudSyncState()).status, 'active');
  registerCloudSyncProvider({ getEntitlement: async () => ({ active: false }), checkout: async () => {} });
  try {
    assert.deepEqual(await getCloudSyncState(), { status: 'locked', canCheckout: true });
    await assert.rejects(runCloudSync(), /开通/);
  } finally { registerCloudSyncProvider(null); }
});

test('cloud sync merges into the real desktop store and recovers from a lost registration', async () => {
  await withRelay(async ctx => {
    const store = openStore(':memory:');
    try {
      const snap = createSyncSnapshot(store);
      store.create({ body: 'desk idea', excerpt: '', paper: '', page: '' });
      store.notes.save({ title: 'desk note', text: 'desk body' });
      let offline = false;
      const desk = desktopClient(ctx, {}, {
        fetchImpl: (...args) => (offline ? Promise.reject(new TypeError('fetch failed')) : fetch(...args)),
        exportSnapshot: scopes => snap.getExportSnapshot({ scopes }),
        importSnapshot: incoming => snap.applyImportSnapshot(incoming),
      });
      const phone = mobileClient(ctx);
      await phone.bridge.create({ body: 'phone idea' });
      await phone.bridge.saveNote({ title: 'phone note', text: 'phone body' });
      await desk.signIn();
      await phone.signIn();
      await desk.client.call('enable');
      await phone.call('enable');
      assert.equal(store.list().length, 2);
      assert.equal(store.notes.list().find(n => n.title === 'phone note').text, 'phone body');
      assert.equal((await phone.bridge.listNotes()).find(n => n.title === 'desk note').text, 'desk body');

      await desk.account.authed('/v2/relay/key', { method: 'DELETE' });
      const again = await desk.client.call('sync');
      assert.equal(again.error, '');
      assert.equal(again.devices.length, 2);

      offline = true;
      const off = await desk.client.call('disable');
      assert.equal(off.joined, false);
      assert.equal(off.error, '');
      offline = false;
      assert.equal((await desk.client.call('enable')).joined, true);
    } finally {
      store.close();
    }
  });
});
