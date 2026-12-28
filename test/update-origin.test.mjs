import assert from 'node:assert/strict';
import { createHash, generateKeyPairSync, randomBytes } from 'node:crypto';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { DEFAULT_UPDATE_SOURCE, FALLBACK_RELEASE_API, GITHUB_UPDATE_SOURCE, checkRelease, checkReleaseWithFallback, verifyInstallerHash } from '../desktop/release-check.mjs';
import { UPDATE_ORIGIN_EVENTS, UPDATE_SIGNING_PUBLIC_KEY, createSseParser, createUpdateChannel, isUpdateOrigin, reconnectDelay, verifySignedManifest } from '../desktop/update-channel.mjs';
import { createUpdateScheduler } from '../desktop/update-policy.mjs';
import { createMobileBridge } from '../mobile-src/mobile/bridge.mjs';
import { createMobileStorage } from '../mobile-src/mobile/store-idb.mjs';
import { loadPublishConfig, publicKeyOf, publishManifest, signManifest, sshArgs } from '../scripts/publish-update.mjs';
import { adminRequest, createUpdateOrigin } from '../scripts/update-origin/server.mjs';

const { privateKey } = generateKeyPairSync('ec', { namedCurve: 'prime256v1' });
const publicKey = publicKeyOf(privateKey);
const manifest = (version = '9.0.0', extra = {}) => ({
  version,
  downloadUrl: `https://github.com/thewnz/sparkseed/releases/tag/v${version}`,
  notes: '说明',
  assets: { 'win32-x64': { name: `Sparkseed-${version}.exe`, url: `https://github.com/thewnz/sparkseed/releases/download/v${version}/Sparkseed-${version}.exe`, sha256: 'a'.repeat(64), size: 10 } },
  ...extra,
});
const tick = ms => new Promise(r => setTimeout(r, ms));
async function until(check, ms = 3000) {
  const end = Date.now() + ms;
  while (!check()) {
    if (Date.now() > end) throw new Error('timed out');
    await tick(10);
  }
}
const read = file => readFileSync(new URL(`../${file}`, import.meta.url), 'utf8');

test('signed manifests verify and tampering, missing signatures and replays are rejected', async () => {
  const envelope = signManifest(manifest(), privateKey, 100);
  assert.equal((await verifySignedManifest(envelope, { publicKey })).manifest.version, '9.0.0');
  await assert.rejects(verifySignedManifest(manifest(), { publicKey }), /签名/);
  await assert.rejects(verifySignedManifest(envelope), /签名/);
  const forged = JSON.parse(Buffer.from(envelope.payload, 'base64').toString());
  forged.manifest.version = '9.9.9';
  await assert.rejects(verifySignedManifest({ ...envelope, payload: Buffer.from(JSON.stringify(forged)).toString('base64') }, { publicKey }), /签名/);
  await assert.rejects(verifySignedManifest(envelope, { publicKey, minSequence: 101 }), /更旧/);
  assert.equal(isUpdateOrigin(`${DEFAULT_UPDATE_SOURCE}?x=1`), true);
  assert.equal(isUpdateOrigin(GITHUB_UPDATE_SOURCE), false);
});

test('desktop uses the signed origin first and falls back through GitHub', async () => {
  const envelope = signManifest(manifest('9.0.0', { push: { level: 'pushed', message: '更新', id: 'p' } }), privateKey, 5);
  const calls = [];
  let seen = 0;
  const options = { publicKey, platformKey: 'win32-x64', onSequence: s => { seen = s; } };
  const primary = await checkReleaseWithFallback(DEFAULT_UPDATE_SOURCE, '0.8.1', async url => { calls.push(url); return Response.json(envelope); }, options);
  assert.deepEqual(calls, [DEFAULT_UPDATE_SOURCE]);
  assert.equal(primary.latest, '9.0.0');
  assert.equal(primary.push.id, 'p');
  assert.equal(seen, 5);

  await assert.rejects(checkRelease(DEFAULT_UPDATE_SOURCE, '0.8.1', async () => Response.json(manifest()), options), /签名/);
  await assert.rejects(checkRelease(`${DEFAULT_UPDATE_SOURCE}?v=2`, '0.8.1', async () => Response.json(manifest()), options), /签名/);

  const unsigned = await checkReleaseWithFallback(DEFAULT_UPDATE_SOURCE, '0.8.1', async url => Response.json(url === DEFAULT_UPDATE_SOURCE ? manifest('9.9.9') : manifest('9.1.0')), options);
  assert.equal(unsigned.latest, '9.1.0');

  const order = [];
  const api = await checkReleaseWithFallback(DEFAULT_UPDATE_SOURCE, '0.8.1', async url => {
    order.push(url);
    if (url === FALLBACK_RELEASE_API) return Response.json({ tag_name: 'v9.2.0', body: '' });
    throw new TypeError('unreachable');
  }, options);
  assert.deepEqual(order, [DEFAULT_UPDATE_SOURCE, GITHUB_UPDATE_SOURCE, FALLBACK_RELEASE_API]);
  assert.equal(api.latest, '9.2.0');

  const current = signManifest(manifest('0.8.1'), privateKey, 6);
  const lagging = await checkReleaseWithFallback(DEFAULT_UPDATE_SOURCE, '0.8.1', async url => Response.json(url === DEFAULT_UPDATE_SOURCE ? current : manifest('0.9.0')), options);
  assert.equal(lagging.latest, '0.9.0');
  const kept = await checkReleaseWithFallback(DEFAULT_UPDATE_SOURCE, '0.8.1', async url => {
    if (url === DEFAULT_UPDATE_SOURCE) return Response.json(current);
    throw new TypeError('offline');
  }, options);
  assert.equal(kept.status, 'current');
});

test('mobile verifies the signed origin, rejects replays and falls back', async () => {
  const storage = createMobileStorage({ memoryOnly: true });
  let served = signManifest(manifest('9.0.0'), privateKey, 20);
  const calls = [];
  const bridge = createMobileBridge({
    storage, updatePublicKey: publicKey,
    fetchImpl: async url => { calls.push(url); return Response.json(url === DEFAULT_UPDATE_SOURCE ? served : manifest('9.5.0')); },
  });
  assert.equal((await bridge.getSettings()).defaultUpdateSource, DEFAULT_UPDATE_SOURCE);
  assert.equal((await bridge.checkRelease()).latest, '9.0.0');
  assert.deepEqual(calls, [DEFAULT_UPDATE_SOURCE]);
  assert.equal(await storage.get('updateSequence', 0), 20);

  served = signManifest(manifest('9.1.0'), privateKey, 10);
  assert.equal((await bridge.checkRelease()).latest, '9.5.0');
  served = manifest('9.9.9');
  assert.equal((await bridge.checkRelease()).latest, '9.5.0');

  const order = [];
  const offline = createMobileBridge({
    storage: createMobileStorage({ memoryOnly: true }),
    fetchImpl: async url => {
      order.push(url);
      if (url === FALLBACK_RELEASE_API) return Response.json({ tag_name: 'v9.3.0', body: '', assets: [{ name: 'Sparkseed-Mobile-9.3.0.apk', browser_download_url: 'https://github.com/a/b/Sparkseed-Mobile-9.3.0.apk', digest: `sha256:${'c'.repeat(64)}` }] });
      throw new TypeError('unreachable');
    },
  });
  const rel = await offline.checkRelease();
  assert.deepEqual(order, [DEFAULT_UPDATE_SOURCE, GITHUB_UPDATE_SOURCE, FALLBACK_RELEASE_API]);
  assert.equal(rel.installer.sha256, 'c'.repeat(64));
});

test('SSE parser handles split chunks, CRLF and comments', () => {
  const events = [];
  const feed = createSseParser(e => events.push(e));
  for (const part of [': ping\r', '\n\r\nevent: upd', 'ate\r\ndata: {"a"', ':1}\r\n\r', '\ndata: x\ndata: y\n\n']) feed(part);
  assert.deepEqual(events, [{ event: 'update', data: '{"a":1}' }, { event: 'message', data: 'x\ny' }]);
  assert.throws(() => createSseParser(() => {}, 8)('x'.repeat(20)));
});

test('push channel reconnects with backoff and reports only real changes', async () => {
  assert.equal(reconnectDelay(0, { random: () => 1 }), 2000);
  assert.equal(reconnectDelay(3, { random: () => 0 }), 8000);
  assert.equal(reconnectDelay(40, { random: () => 1 }), 300_000);

  const encoder = new TextEncoder();
  const streams = [
    null,
    'event: hello\ndata: {"revision":"a"}\n\nevent: test\ndata: {"nonce":"n"}\n\nevent: update\ndata: {"revision":"b"}\n\nevent: update\ndata: {"revision":"b"}\n\n',
    'event: hello\ndata: {"revision":"c"}\n\n',
  ];
  let attempts = 0;
  const changes = [];
  const seen = [];
  const channel = createUpdateChannel({
    baseMs: 5, maxMs: 10,
    onChange: body => changes.push(body.revision),
    onEvent: e => seen.push(e.event),
    request: async (url, init) => {
      assert.equal(url, UPDATE_ORIGIN_EVENTS);
      const body = streams[attempts++];
      if (body === null) throw new TypeError('down');
      if (body === undefined) {
        return new Response(new ReadableStream({ start(c) { init.signal.addEventListener('abort', () => c.error(new Error('aborted'))); } }), { headers: { 'content-type': 'text/event-stream' } });
      }
      return new Response(new ReadableStream({ start(c) { c.enqueue(encoder.encode(body)); c.close(); } }), { headers: { 'content-type': 'text/event-stream' } });
    },
  });
  channel.start();
  await until(() => attempts >= 4);
  channel.stop();
  const after = attempts;
  await tick(40);
  assert.equal(attempts, after);
  assert.deepEqual(changes, ['b', 'c']);
  assert.ok(seen.includes('test'));
});

test('scheduler notify reruns a check that was already in flight', async () => {
  let runs = 0;
  let release;
  const scheduler = createUpdateScheduler({ initialDelayMs: 60_000, intervalMs: 60_000, check: () => { runs++; return new Promise(r => { release = r; }); } });
  scheduler.start();
  scheduler.notify();
  scheduler.notify();
  assert.equal(runs, 1);
  release();
  await until(() => runs === 2);
  release();
  scheduler.stop();
});

test('update origin serves signed manifests, pushes events and keeps writes private', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'sparkseed-origin-'));
  const socketPath = process.platform === 'win32' ? `\\\\.\\pipe\\sparkseed-${randomBytes(6).toString('hex')}` : join(dir, 'admin.sock');
  const origin = createUpdateOrigin({ stateDir: dir, publicKey, heartbeatMs: 20 });
  const port = await origin.listen({ port: 0, socketPath });
  const base = `http://127.0.0.1:${port}`;
  const remote = async (command, input) => {
    const res = command === 'status' ? await adminRequest(socketPath, 'GET', '/status') : await adminRequest(socketPath, 'POST', `/${command}`, input);
    if (!res.body.ok) throw new Error(res.body.error);
    return res.body;
  };
  const events = [];
  const changes = [];
  const channel = createUpdateChannel({ url: `${base}/events`, onEvent: e => events.push(e), onChange: b => changes.push(b.version) });
  try {
    assert.equal((await fetch(`${base}/updates.json`)).status, 503);
    assert.equal((await fetch(`${base}/publish`, { method: 'POST', body: '{}' })).status, 405);
    assert.equal((await fetch(`${base}/publish`)).status, 404);
    assert.equal((await fetch(`${base}/updates.json`, { method: 'OPTIONS' })).headers.get('access-control-allow-origin'), '*');

    await assert.rejects(remote('publish', JSON.stringify(manifest())), /unsigned/);
    await publishManifest(manifest('9.0.0'), { privateKey, publicKey, remote, now: () => 1000 });
    channel.start();
    await until(() => events.some(e => e.event === 'hello'));
    const result = await publishManifest(manifest('9.1.0'), { privateKey, publicKey, remote, now: () => 1000 });
    assert.equal(result.sequence, 1001);
    assert.equal(result.delivered, 1);
    await until(() => changes.length === 1);
    assert.deepEqual(changes, ['9.1.0']);
    await remote('test', JSON.stringify({ nonce: 'probe' }));
    await until(() => events.some(e => e.event === 'test' && e.nonce === 'probe'));
    assert.equal(changes.length, 1);

    const live = await verifySignedManifest(await (await fetch(`${base}/updates.json`)).json(), { publicKey });
    assert.equal(live.manifest.version, '9.1.0');
    await assert.rejects(publishManifest(manifest('9.0.0'), { privateKey, publicKey, remote }), /拒绝/);
    await assert.rejects(publishManifest(manifest('9.2.0'), { privateKey, remote }), /不匹配/);
    await assert.rejects(remote('publish', JSON.stringify(signManifest(manifest('9.2.0'), privateKey, 5))), /sequence/);
  } finally {
    channel.stop();
    await origin.close();
  }
  const reloaded = createUpdateOrigin({ stateDir: dir, publicKey });
  await reloaded.close();
  rmSync(dir, { recursive: true, force: true });
});

test('publisher reads connection settings from outside the repo', () => {
  const home = mkdtempSync(join(tmpdir(), 'sparkseed-home-'));
  try {
    const file = join(home, 'cfg.json');
    writeFileSync(file, JSON.stringify({ ssh: 'admin@example.com', sshKey: 'k' }));
    const config = loadPublishConfig({ SPARKSEED_UPDATE_CONFIG: file, SPARKSEED_UPDATE_SSH_PORT: '2200' }, home);
    const args = sshArgs(config, 'status');
    assert.ok(args.includes('BatchMode=yes'));
    assert.equal(args[args.indexOf('-p') + 1], '2200');
    assert.match(args.at(-1), /^sudo -n \/opt\/node22\/bin\/node \/opt\/sparkseed-update\/server\.mjs status$/);
    assert.throws(() => sshArgs({ ...config, ssh: '-oProxyCommand=x' }, 'status'));
    assert.throws(() => sshArgs({ ...config, ssh: '' }, 'status'), /SPARKSEED_UPDATE_SSH/);
    assert.ok(loadPublishConfig({}, home).signingKey.startsWith(home));
  } finally {
    rmSync(home, { recursive: true, force: true });
  }
});

test('installer hash is checked again before installing', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'sparkseed-hash-'));
  try {
    const file = join(dir, 'a.exe');
    writeFileSync(file, 'payload');
    assert.equal(await verifyInstallerHash(file, createHash('sha256').update('payload').digest('hex')), true);
    await assert.rejects(verifyInstallerHash(file, '0'.repeat(64)), /SHA-256/);
    await assert.rejects(verifyInstallerHash(file, ''), /SHA-256/);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
  assert.match(read('desktop/main.mjs'), /await verifyInstallerHash\(installerPath/);
});

test('both clients subscribe to the push channel and the deployment stays isolated', () => {
  const main = read('desktop/main.mjs');
  const bridge = read('mobile-src/mobile/bridge.mjs');
  assert.match(main, /createUpdateChannel\(\{ onChange: \(\) => updateScheduler\?\.notify\(\) \}\)/);
  assert.match(main, /updateChannel\?\.stop\(\)/);
  assert.match(bridge, /CapacitorWebFetch/);
  assert.match(bridge, /onChange: \(\) => scheduler\.notify\(\)/);
  assert.ok(read('scripts/update-origin/sparkseed-update.service').includes(UPDATE_SIGNING_PUBLIC_KEY));
  assert.match(read('scripts/update-origin/nginx-location.conf'), /proxy_buffering off/);
  assert.doesNotMatch(read('.github/workflows/release.yml'), /publish-update|publish:update/);
  assert.match(read('mobile/android/app/src/main/res/xml/network_security_config.xml'), /<base-config cleartextTrafficPermitted="false"/);
});
