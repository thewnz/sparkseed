// Sparkseed update origin. Runs behind nginx on localhost.
// Public side is read-only. Publishing goes through a private Unix socket.
import { createHash, createPublicKey, verify } from 'node:crypto';
import { chmodSync, createReadStream, createWriteStream, existsSync, mkdirSync, readdirSync, readFileSync, renameSync, rmSync, statfsSync, statSync, writeFileSync } from 'node:fs';
import http from 'node:http';
import { join, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';

export const FORMAT = 'sparkseed-signed-manifest-v1';
export const ALGORITHM = 'ECDSA-P256-SHA256';
export const CHANNEL = 'sparkseed-stable';
const MAX_ENVELOPE = 96 * 1024;
const VERSION = /^(0|[1-9]\d{0,7})\.(0|[1-9]\d{0,7})\.(0|[1-9]\d{0,7})$/;

export const RELEASES_DIR = '/var/www/sparkseed-releases';
const ASSET_NAME = /^[A-Za-z0-9][\w.-]{0,150}\.(?:exe|msi|dmg|zip|apk|ipa|AppImage)$/;
const MAX_ASSET = 600 * 1024 * 1024;
const PLATFORM_LABELS = {
  'win32-x64': 'Windows', 'darwin-arm64': 'macOS（Apple 芯片）', 'darwin-x64': 'macOS（Intel 芯片）',
  'android-apk': 'Android', 'mobile-pwa': '网页版', ios: 'iPhone / iPad',
};

export function assetPath(releasesDir, version, name) {
  if (!VERSION.test(String(version)) || !ASSET_NAME.test(String(name))) throw new Error('invalid asset name');
  return join(releasesDir, version, name);
}

/** Maps a manifest asset URL onto the local release directory. */
export function localAsset(releasesDir, manifest, asset) {
  const url = new URL(asset.url);
  const match = url.pathname.match(/\/releases\/([0-9.]+)\/([^/]+)$/);
  if (!match || match[1] !== manifest.version) throw new Error(`asset ${asset.name || ''} is not hosted on this server`);
  return assetPath(releasesDir, match[1], decodeURIComponent(match[2]));
}

async function fileSha(path) {
  const hash = createHash('sha256');
  for await (const chunk of createReadStream(path)) hash.update(chunk);
  return hash.digest('hex');
}

export async function storeAsset(releasesDir, version, name, sha256, input) {
  const target = assetPath(releasesDir, version, name);
  if (!/^[a-f0-9]{64}$/.test(String(sha256))) throw new Error('invalid sha256');
  mkdirSync(join(releasesDir, version), { recursive: true, mode: 0o755 });
  chmodSync(join(releasesDir, version), 0o755);
  const fs = statfsSync(releasesDir);
  if (fs.bavail * fs.bsize < 2 * 1024 * 1024 * 1024) throw new Error('not enough disk space on the update server');
  const tmp = join(releasesDir, version, `.upload-${process.pid}`);
  const out = createWriteStream(tmp, { mode: 0o644 });
  const hash = createHash('sha256');
  let size = 0;
  try {
    for await (const chunk of input) {
      size += chunk.length;
      if (size > MAX_ASSET) throw new Error('asset too large');
      hash.update(chunk);
      if (!out.write(chunk)) await new Promise((ok, no) => { out.once('drain', ok); out.once('error', no); });
    }
    await new Promise((ok, no) => { out.once('error', no); out.end(ok); });
    if (hash.digest('hex') !== sha256) throw new Error('uploaded asset does not match sha256');
    chmodSync(tmp, 0o644);
    renameSync(tmp, target);
  } catch (error) {
    out.destroy();
    rmSync(tmp, { force: true });
    throw error;
  }
  return { ok: true, name, size, sha256 };
}

export async function listAssets(releasesDir, version) {
  if (!VERSION.test(String(version))) throw new Error('invalid version');
  const dir = join(releasesDir, version);
  const assets = {};
  if (existsSync(dir)) {
    for (const name of readdirSync(dir)) {
      if (ASSET_NAME.test(name)) assets[name] = { sha256: await fileSha(join(dir, name)), size: statSync(join(dir, name)).size };
    }
  }
  return { ok: true, version, assets };
}

/** Keeps the published version and the newest previous one; older installers are removed. */
export function pruneAssets(releasesDir, keepVersion, keep = 2) {
  if (!existsSync(releasesDir)) return { ok: true, removed: [] };
  const cmp = (a, b) => { const x = a.split('.').map(Number); const y = b.split('.').map(Number); return x[0] - y[0] || x[1] - y[1] || x[2] - y[2]; };
  const versions = readdirSync(releasesDir).filter(v => VERSION.test(v) && v !== keepVersion).sort(cmp).reverse();
  const removed = versions.slice(Math.max(0, keep - 1));
  for (const v of removed) rmSync(join(releasesDir, v), { recursive: true, force: true });
  return { ok: true, removed };
}

const escapeHtml = value => String(value ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);

export function downloadPage(manifest) {
  const rows = Object.entries(manifest?.assets || {}).filter(([, asset]) => {
    try { localAsset('', manifest, asset); return true; } catch { return false; }
  }).map(([key, asset]) => {
    const size = Number(asset.size) > 0 ? `${(Number(asset.size) / 1048576).toFixed(1)} MB` : '';
    return `<li><a href="${escapeHtml(asset.url)}" download><b>${escapeHtml(PLATFORM_LABELS[key] || key)}</b><span>${escapeHtml(asset.name || '')}</span><em>${size}</em></a></li>`;
  }).join('');
  const body = manifest
    ? `<h1>Sparkseed v${escapeHtml(manifest.version)}</h1><p>${escapeHtml(manifest.notes || '')}</p>${rows ? `<ul>${rows}</ul>` : '<p>这个版本暂时没有可下载的安装包。</p>'}`
    : '<h1>Sparkseed</h1><p>暂时没有可下载的版本。</p>';
  return `<!doctype html><html lang="zh-CN"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>下载 Sparkseed</title><style>
:root{color-scheme:light dark;--bg:#f5f5f2;--card:#fff;--ink:#1d1e22;--muted:#6b6d75;--line:#e2e2dc}
@media (prefers-color-scheme:dark){:root{--bg:#191a1e;--card:#222328;--ink:#ececef;--muted:#a0a2ab;--line:#33343b}}
body{margin:0;background:var(--bg);color:var(--ink);font:15px/1.6 system-ui,-apple-system,"PingFang SC","Microsoft YaHei",sans-serif}
main{max-width:560px;margin:0 auto;padding:48px 20px}h1{font-size:24px;margin:0 0 8px}p{color:var(--muted);white-space:pre-wrap;margin:0 0 24px}
ul{list-style:none;margin:0;padding:0;display:grid;gap:8px}a{display:grid;grid-template-columns:1fr auto;gap:2px 12px;padding:14px 16px;border:1px solid var(--line);border-radius:10px;background:var(--card);color:inherit;text-decoration:none}
a:hover,a:focus-visible{border-color:var(--ink)}span{grid-row:2;color:var(--muted);font-size:12px;overflow-wrap:anywhere}em{grid-row:1/3;grid-column:2;align-self:center;font-style:normal;color:var(--muted);font-size:13px}
</style></head><body><main>${body}</main></body></html>`;
}

const isHttps = value => {
  try { const u = new URL(value); return u.protocol === 'https:' && !u.username && !u.password; } catch { return false; }
};

export function validateManifest(manifest) {
  if (!manifest || typeof manifest !== 'object' || Array.isArray(manifest)) throw new Error('manifest must be an object');
  if (typeof manifest.version !== 'string' || !VERSION.test(manifest.version)) throw new Error('invalid manifest version');
  if (!isHttps(manifest.downloadUrl)) throw new Error('downloadUrl must be HTTPS');
  if (manifest.assets !== undefined) {
    if (!manifest.assets || typeof manifest.assets !== 'object' || Array.isArray(manifest.assets)) throw new Error('invalid assets');
    for (const [key, asset] of Object.entries(manifest.assets)) {
      if (!asset || !isHttps(asset.url)) throw new Error(`asset ${key} needs an HTTPS url`);
      if (!/^[a-f0-9]{64}$/i.test(String(asset.sha256 || ''))) throw new Error(`asset ${key} needs a sha256`);
    }
  }
  return manifest;
}

export function openEnvelope(envelope, publicKey) {
  if (envelope?.format !== FORMAT || envelope?.algorithm !== ALGORITHM) throw new Error('unsigned manifest');
  const payload = Buffer.from(String(envelope.payload || ''), 'base64');
  const signature = Buffer.from(String(envelope.signature || ''), 'base64');
  const key = typeof publicKey === 'string' ? createPublicKey({ key: Buffer.from(publicKey, 'base64'), format: 'der', type: 'spki' }) : publicKey;
  if (signature.length !== 64 || !verify('sha256', payload, { key, dsaEncoding: 'ieee-p1363' }, signature)) throw new Error('bad signature');
  const body = JSON.parse(payload.toString('utf8'));
  if (body?.channel !== CHANNEL || !Number.isSafeInteger(body.sequence) || body.sequence <= 0) throw new Error('invalid payload');
  validateManifest(body.manifest);
  return body;
}

function readBody(req, limit) {
  return new Promise((ok, fail) => {
    const chunks = [];
    let size = 0;
    req.on('data', chunk => {
      size += chunk.length;
      if (size > limit) { fail(new Error('body too large')); req.destroy(); return; }
      chunks.push(chunk);
    });
    req.on('end', () => ok(Buffer.concat(chunks).toString('utf8')));
    req.on('error', fail);
  });
}

export function createUpdateOrigin({
  stateDir, publicKey, releasesDir = '', heartbeatMs = 45_000, maxClients = 250, maxPerIp = 12, maxStreamMs = 6 * 60 * 60_000,
}) {
  mkdirSync(stateDir, { recursive: true });
  const file = join(stateDir, 'updates.json');
  const key = createPublicKey({ key: Buffer.from(publicKey, 'base64'), format: 'der', type: 'spki' });
  const clients = new Set();
  let current = null;

  const load = envelope => {
    const body = openEnvelope(envelope, key);
    const clean = { format: FORMAT, algorithm: ALGORITHM, payload: envelope.payload, signature: envelope.signature };
    const text = JSON.stringify(clean) + '\n';
    return { text, body, revision: createHash('sha256').update(text).digest('hex').slice(0, 24) };
  };

  if (existsSync(file)) current = load(JSON.parse(readFileSync(file, 'utf8')));

  const summary = () => ({ revision: current?.revision || 'none', version: current?.body.manifest.version || '', sequence: current?.body.sequence || 0 });
  const frame = (event, data) => `event: ${event}\ndata: ${JSON.stringify(data)}\n\n`;
  const broadcast = (event, data) => {
    const message = frame(event, data);
    for (const client of clients) {
      if (client.res.writableLength > 64 * 1024) client.res.destroy();
      else client.res.write(message);
    }
    return clients.size;
  };

  const heartbeat = setInterval(() => {
    const now = Date.now();
    for (const client of clients) {
      if (now - client.since > maxStreamMs || client.res.writableLength > 64 * 1024) client.res.end();
      else client.res.write(': ping\n\n');
    }
  }, heartbeatMs);
  heartbeat.unref();

  const cors = {
    'Access-Control-Allow-Origin': '*',
    'Access-Control-Allow-Methods': 'GET, HEAD, OPTIONS',
    'Access-Control-Allow-Headers': 'Accept, Cache-Control, Pragma, Last-Event-ID',
    'Access-Control-Max-Age': '86400',
    'Cache-Control': 'no-store',
    'X-Content-Type-Options': 'nosniff',
  };
  const send = (req, res, status, body, extra = {}) => {
    const text = typeof body === 'string' ? body : JSON.stringify(body);
    res.writeHead(status, { ...cors, 'Content-Type': 'application/json; charset=utf-8', 'Content-Length': Buffer.byteLength(text), ...extra });
    res.end(req.method === 'HEAD' ? undefined : text);
  };

  const publicServer = http.createServer((req, res) => {
    const path = String(req.url || '').split('?')[0];
    if (req.method === 'OPTIONS') { res.writeHead(204, cors); res.end(); return; }
    if (req.method !== 'GET' && req.method !== 'HEAD') { send(req, res, 405, { error: 'read only' }, { Allow: 'GET, HEAD, OPTIONS' }); return; }
    if (path === '/health') { send(req, res, 200, { status: 'ok', version: summary().version }); return; }
    if (path === '/updates.json') {
      if (!current) { send(req, res, 503, { error: 'no manifest' }); return; }
      send(req, res, 200, current.text);
      return;
    }
    if (path === '/download') {
      send(req, res, 200, downloadPage(current?.body.manifest), {
        'Content-Type': 'text/html; charset=utf-8',
        'Content-Security-Policy': "default-src 'none'; style-src 'unsafe-inline'; base-uri 'none'; form-action 'none'; frame-ancestors 'none'",
      });
      return;
    }
    if (path === '/events' && req.method === 'GET') {
      const ip = String(req.headers['x-real-ip'] || req.socket.remoteAddress || '');
      let same = 0;
      for (const client of clients) if (client.ip === ip) same++;
      if (clients.size >= maxClients || same >= maxPerIp) { send(req, res, 503, { error: 'busy' }, { 'Retry-After': '300' }); return; }
      res.writeHead(200, { ...cors, 'Content-Type': 'text/event-stream; charset=utf-8', 'X-Accel-Buffering': 'no' });
      req.socket.setNoDelay(true);
      const client = { res, ip, since: Date.now() };
      clients.add(client);
      res.on('close', () => clients.delete(client));
      res.on('error', () => clients.delete(client));
      res.write(`retry: 15000\n\n${frame('hello', summary())}`);
      return;
    }
    send(req, res, 404, { error: 'not found' });
  });
  publicServer.headersTimeout = 10_000;
  publicServer.requestTimeout = 15_000;

  const adminServer = http.createServer(async (req, res) => {
    const reply = (status, body) => { res.writeHead(status, { 'Content-Type': 'application/json' }); res.end(JSON.stringify(body)); };
    try {
      if (req.method === 'GET' && req.url === '/status') { reply(200, { ok: true, ...summary(), clients: clients.size }); return; }
      if (req.method === 'POST' && req.url === '/publish') {
        const next = load(JSON.parse(await readBody(req, MAX_ENVELOPE)));
        if (current && next.body.sequence <= current.body.sequence) throw new Error('sequence must increase');
        if (releasesDir) {
          const manifest = next.body.manifest;
          for (const [key, asset] of Object.entries(manifest.assets || {})) {
            const path = localAsset(releasesDir, manifest, asset);
            if (!existsSync(path)) throw new Error(`asset ${key} has not been uploaded`);
            if (asset.size && statSync(path).size !== Number(asset.size)) throw new Error(`asset ${key} size mismatch`);
          }
        }
        const tmp = `${file}.${process.pid}.tmp`;
        writeFileSync(tmp, next.text, { mode: 0o600 });
        renameSync(tmp, file);
        current = next;
        const delivered = broadcast('update', summary());
        reply(200, { ok: true, ...summary(), delivered });
        return;
      }
      if (req.method === 'POST' && req.url === '/test') {
        const raw = await readBody(req, 1024);
        const nonce = String(JSON.parse(raw || '{}').nonce || '').replace(/[^\w-]/g, '').slice(0, 64);
        reply(200, { ok: true, nonce, delivered: broadcast('test', { nonce }) });
        return;
      }
      reply(404, { ok: false, error: 'not found' });
    } catch (error) {
      if (!res.headersSent) reply(400, { ok: false, error: error.message });
    }
  });

  return {
    publicServer,
    adminServer,
    async listen({ port = 3030, host = '127.0.0.1', socketPath }) {
      await new Promise((ok, fail) => { publicServer.once('error', fail); publicServer.listen(port, host, ok); });
      if (process.platform !== 'win32') rmSync(socketPath, { force: true });
      await new Promise((ok, fail) => { adminServer.once('error', fail); adminServer.listen(socketPath, ok); });
      if (process.platform !== 'win32') chmodSync(socketPath, 0o600);
      return publicServer.address().port;
    },
    async close() {
      clearInterval(heartbeat);
      for (const client of clients) client.res.destroy();
      publicServer.closeAllConnections();
      adminServer.closeAllConnections();
      await Promise.all([publicServer, adminServer].map(server => new Promise(ok => server.close(() => ok()))));
    },
  };
}

export function adminRequest(socketPath, method, path, body = '') {
  return new Promise((ok, fail) => {
    const req = http.request({ socketPath, method, path, headers: { 'Content-Type': 'application/json', 'Content-Length': Buffer.byteLength(body) } }, res => {
      const chunks = [];
      res.on('data', c => chunks.push(c));
      res.on('end', () => {
        try { ok({ status: res.statusCode, body: JSON.parse(Buffer.concat(chunks).toString('utf8')) }); } catch (error) { fail(error); }
      });
    });
    req.on('error', fail);
    req.setTimeout(10_000, () => req.destroy(new Error('admin socket timeout')));
    req.end(body);
  });
}

async function main([command, arg, ...rest]) {
  const socketPath = process.env.SPARKSEED_UPDATE_SOCKET || '/run/sparkseed-update/admin.sock';
  const releasesDir = process.env.SPARKSEED_RELEASES_DIR || RELEASES_DIR;
  if (command === 'serve') {
    const origin = createUpdateOrigin({
      stateDir: process.env.STATE_DIRECTORY || '/var/lib/sparkseed-update',
      publicKey: process.env.SPARKSEED_UPDATE_PUBLIC_KEY,
      releasesDir: existsSync(releasesDir) ? releasesDir : '',
    });
    const port = await origin.listen({ port: Number(process.env.PORT || 3030), socketPath });
    console.log(`sparkseed update origin listening on 127.0.0.1:${port}`);
    const stop = () => { void origin.close().then(() => process.exit(0)); };
    process.on('SIGTERM', stop);
    process.on('SIGINT', stop);
    return;
  }
  if (command === 'upload' || command === 'assets' || command === 'prune') {
    let body;
    if (command === 'upload') body = await storeAsset(releasesDir, arg, rest[0], rest[1], process.stdin);
    else if (command === 'assets') body = await listAssets(releasesDir, arg);
    else {
      const status = await adminRequest(socketPath, 'GET', '/status');
      if (!status.body.version) throw new Error('no published version');
      body = pruneAssets(releasesDir, status.body.version);
    }
    console.log(JSON.stringify(body));
    return;
  }
  let result;
  if (command === 'status') result = await adminRequest(socketPath, 'GET', '/status');
  else if (command === 'test') result = await adminRequest(socketPath, 'POST', '/test', JSON.stringify({ nonce: arg || String(Date.now()) }));
  else if (command === 'publish') {
    const chunks = [];
    for await (const chunk of process.stdin) chunks.push(chunk);
    result = await adminRequest(socketPath, 'POST', '/publish', Buffer.concat(chunks).toString('utf8'));
  } else throw new Error('usage: server.mjs serve|status|publish|test [nonce]|assets <version>|upload <version> <name> <sha256>|prune');
  console.log(JSON.stringify(result.body));
  if (result.status !== 200) process.exitCode = 1;
}

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  main(process.argv.slice(2)).catch(error => { console.error(error.message); process.exit(1); });
}
