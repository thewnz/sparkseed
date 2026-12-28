/**
 * Sparkseed LAN Sync Server (Desktop <-> Mobile/Pad)
 * Design patterns borrowed from LocalSend (UDP discovery + HTTP fallback), KDE Connect
 * (approve a pairing request by comparing a short code) and Syncthing (stable device ids
 * and remembered trusted devices). No code is copied from those projects.
 * - Zero external dependencies (Node built-in http + dgram + os + crypto)
 * - Off by default; discovery exposes only the device name and id
 * - Paired devices receive a revocable token so later syncs need no code
 * - Legacy 6-digit PIN / QR pairing remains available
 * - Bidirectional non-destructive merge of Ideas, Notes, and Paper metadata/translations
 */
import dgram from 'node:dgram';
import http from 'node:http';
import os from 'node:os';
import { createHash, randomBytes, randomInt, randomUUID, timingSafeEqual } from 'node:crypto';
import QRCode from 'qrcode';
import {
  DEFAULT_LAN_PORT, LAN_DISCOVERY_GROUP, LAN_DISCOVERY_PORT, LAN_DISCOVERY_PROBE, LAN_PROTOCOL, SYNC_SCOPES,
  filterSnapshot, isNonce, isPrivateLanHost, normalizeScopes, pairingCode, pairingCommitment, serverProof,
} from './sync-core.mjs';

export { parsePairingInput } from './sync-core.mjs';

const MAX_BODY_BYTES = 24 * 1024 * 1024;
const MAX_FAILED_PIN_ATTEMPTS = 12;
const MAX_DEVICES = 12;
const MAX_HISTORY = 12;
const MAX_PENDING_REQUESTS = 3;
const IDLE_CHOICES = [0, 10, 30, 60];

const VIRTUAL_IFACE = /vethernet|virtualbox|vmware|wsl|docker|hyper-v|vbox|loopback|tailscale|zerotier|clash|tun|tap/i;

export function listLanIpv4Addresses() {
  const ifaces = os.networkInterfaces();
  const out = [];
  for (const [name, entries] of Object.entries(ifaces || {})) {
    for (const entry of entries || []) {
      if (entry.family !== 'IPv4' || entry.internal) continue;
      if (/^169\.254\./.test(entry.address)) continue; // skip link-local
      out.push({ name, address: entry.address });
    }
  }
  // Prefer physical 192.168.x.x / 10.x.x.x / 172.16-31.x.x LAN interfaces first
  const score = ({ name, address: ip }) => (VIRTUAL_IFACE.test(name) ? 10 : 0)
    + (/^192\.168\./.test(ip) ? 0 : /^10\./.test(ip) ? 1 : /^172\.(?:1[6-9]|2\d|3[01])\./.test(ip) ? 2 : 3);
  out.sort((a, b) => score(a) - score(b));
  return out;
}

export function generatePairingPin() {
  return String(randomInt(100000, 1000000));
}

function safeEqual(a, b) {
  const ba = Buffer.from(String(a || ''), 'utf8');
  const bb = Buffer.from(String(b || ''), 'utf8');
  if (ba.length !== bb.length || ba.length === 0) return false;
  return timingSafeEqual(ba, bb);
}

const hashToken = token => createHash('sha256').update(String(token)).digest('hex');
const cleanName = value => String(value || '').replace(/[\u0000-\u001f]/g, '').trim().slice(0, 40);

function readJsonBody(req, maxBytes = MAX_BODY_BYTES) {
  return new Promise((resolve, reject) => {
    const chunks = [];
    let total = 0;
    req.on('data', chunk => {
      total += chunk.length;
      if (total > maxBytes) {
        reject(new Error('这次要同步的内容太多（超过 24 MB），请减少同步内容后再试。'));
        req.destroy();
        return;
      }
      chunks.push(chunk);
    });
    req.on('end', () => {
      try {
        const raw = Buffer.concat(chunks).toString('utf8').trim();
        resolve(raw ? JSON.parse(raw) : {});
      } catch {
        reject(new Error('收到的同步内容无法识别，请重试。'));
      }
    });
    req.on('error', reject);
  });
}

function sendJson(res, status, payload) {
  const body = status === 204 ? '' : JSON.stringify(payload);
  res.writeHead(status, {
    'Content-Type': 'application/json; charset=utf-8',
    ...(status === 204 ? {} : { 'Content-Length': Buffer.byteLength(body) }),
    'Access-Control-Allow-Origin': '*',
    'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
    'Access-Control-Allow-Headers': 'Content-Type, X-Sparkseed-Pin, X-Sparkseed-Token',
    'Cache-Control': 'no-store',
  });
  res.end(body);
}

function renderMobilePairHtml({ deviceName, pairCode, pin, counts }) {
  const esc = s => String(s ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
  return `<!doctype html>
<html lang="zh-CN">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width,initial-scale=1,viewport-fit=cover" />
  <meta name="referrer" content="no-referrer" />
  <title>Sparkseed 局域网一键配对</title>
  <style>
    body{margin:0;font-family:-apple-system,BlinkMacSystemFont,"Segoe UI",Roboto,sans-serif;background:#f6f5f1;color:#1b1a17;padding:20px 16px 36px;}
    .card{max-width:440px;margin:0 auto;background:#fff;border:1px solid #e5e1d8;border-radius:14px;padding:20px;}
    h1{font-size:19px;margin:0 0 6px;}
    p{font-size:14px;color:#625e56;line-height:1.55;margin:0 0 14px;}
    .meta{display:flex;gap:8px;flex-wrap:wrap;margin-bottom:14px;font-size:13px;color:#4f4b43;}
    .pill{padding:4px 10px;border-radius:999px;background:#f3efe6;border:1px solid #e5e1d8;}
    .code{font-family:ui-monospace,SFMono-Regular,Menlo,monospace;font-size:13px;word-break:break-all;background:#f8f6f2;border:1px solid #e5e1d8;border-radius:10px;padding:10px 12px;margin-bottom:14px;user-select:all;}
    .btn{display:block;width:100%;box-sizing:border-box;min-height:44px;border-radius:10px;border:1px solid #d7d1c5;background:#fff;color:#1b1a17;font-size:15px;font-weight:600;margin-bottom:10px;cursor:pointer;text-align:center;line-height:42px;text-decoration:none;}
    .btn.primary{background:#b45309;border-color:#b45309;color:#fff;}
    details{margin-top:8px;border-top:1px solid #e5e1d8;padding-top:12px;}
    summary{font-size:14px;color:#625e56;cursor:pointer;margin-bottom:10px;}
    .status{font-size:13px;color:#15803d;min-height:20px;margin:4px 0 8px;}
  </style>
</head>
<body>
  <div class="card">
    <h1>Sparkseed 跨端一键配对</h1>
    <p>已连接到电脑 <strong>${esc(deviceName)}</strong>。打开 App 确认后即可同步，之后无需再次扫码。</p>
    <div class="meta">
      <span class="pill">灵感 ${Number(counts?.ideas) || 0}</span>
      <span class="pill">笔记 ${Number(counts?.notes) || 0}</span>
      <span class="pill">文献 ${Number(counts?.papers) || 0}</span>
    </div>
    <a class="btn primary" id="openBtn" href="${esc(pairCode)}">在 Sparkseed App 中打开</a>
    <div class="code" id="pairCode">${esc(pairCode)}</div>
    <button class="btn" id="copyBtn">复制配对码</button>
    <div class="status" id="st" role="status"></div>
    <details>
      <summary>使用同步包文件</summary>
      <button class="btn" id="dlBtn">下载电脑同步包</button>
      <button class="btn" id="upBtn">上传手机同步包到电脑</button>
      <input type="file" id="upFile" accept=".json,application/json" hidden />
    </details>
  </div>
  <script>
    const PIN = ${JSON.stringify(pin).replace(/</g, '\\u003c')};
    const PAIR = ${JSON.stringify(pairCode).replace(/</g, '\\u003c')};
    const st = document.getElementById('st');
    function legacyCopy() {
      const area = document.createElement('textarea');
      area.value = PAIR;
      area.setAttribute('readonly', '');
      area.style.position = 'fixed';
      area.style.opacity = '0';
      document.body.appendChild(area);
      area.select();
      area.setSelectionRange(0, PAIR.length);
      let ok = false;
      try { ok = document.execCommand('copy'); } catch {}
      area.remove();
      return ok;
    }
    document.getElementById('copyBtn').onclick = async () => {
      let ok = false;
      try { await navigator.clipboard.writeText(PAIR); ok = true; } catch { ok = legacyCopy(); }
      st.textContent = ok ? '已复制配对链接。回到 Sparkseed 的局域网同步，在「其他连接方式」里粘贴。' : '请长按上方配对码复制。';
    };
    document.getElementById('dlBtn').onclick = async () => {
      st.textContent = '正在打包电脑端数据…';
      try {
        const res = await fetch('/api/lan-sync/export', { headers: { 'X-Sparkseed-Pin': PIN } });
        const json = await res.json();
        if (!res.ok || !json.ok) throw new Error(json.error || '下载失败');
        const blob = new Blob([JSON.stringify({ format: 'sparkseed-sync-v1', exportedAt: json.exportedAt, data: json.data })], { type: 'application/json' });
        const url = URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = url;
        a.download = 'sparkseed-desktop-' + new Date().toISOString().slice(0,10) + '.sparkseed-sync.json';
        a.click();
        setTimeout(() => URL.revokeObjectURL(url), 1500);
        st.textContent = '已下载同步包，在手机或平板端导入即可合并。';
      } catch (e) { st.textContent = '下载失败：' + (e.message || e); }
    };
    const upFile = document.getElementById('upFile');
    document.getElementById('upBtn').onclick = () => upFile.click();
    upFile.onchange = async () => {
      const f = upFile.files && upFile.files[0];
      if (!f) return;
      st.textContent = '正在上传并合并到电脑端…';
      try {
        const parsed = JSON.parse(await f.text());
        const res = await fetch('/api/lan-sync/import', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', 'X-Sparkseed-Pin': PIN },
          body: JSON.stringify(parsed),
        });
        const json = await res.json();
        if (!res.ok || !json.ok) throw new Error(json.error || '上传失败');
        const m = json.merged || {};
        st.textContent = '已同步至电脑：灵感+' + (m.ideas||0) + ' 笔记+' + (m.notes||0) + ' 文献+' + (m.papers||0) + ' 译文+' + (m.translations||0);
      } catch (e) { st.textContent = '上传失败：' + (e.message || e); }
    };
  </script>
</body>
</html>`;
}

function normalizeState(raw) {
  const state = raw && typeof raw === 'object' ? raw : {};
  return {
    serverId: typeof state.serverId === 'string' && state.serverId ? state.serverId : randomUUID(),
    address: typeof state.address === 'string' ? state.address : '',
    scopes: normalizeScopes(state.scopes || SYNC_SCOPES),
    autoStart: state.autoStart === true,
    idleMinutes: IDLE_CHOICES.includes(state.idleMinutes) ? state.idleMinutes : 30,
    devices: (Array.isArray(state.devices) ? state.devices : [])
      .filter(d => d && typeof d.id === 'string' && typeof d.tokenHash === 'string')
      .slice(0, MAX_DEVICES),
    history: (Array.isArray(state.history) ? state.history : []).slice(0, MAX_HISTORY),
  };
}

function createLimiter(limit, windowMs) {
  const hits = new Map();
  return {
    allow(key, now = Date.now()) {
      if (hits.size > 512) {
        for (const [k, v] of hits) if (now - v.start > windowMs) hits.delete(k);
        if (hits.size > 512) hits.clear();
      }
      const entry = hits.get(key);
      if (!entry || now - entry.start > windowMs) {
        hits.set(key, { start: now, count: 1 });
        return true;
      }
      entry.count += 1;
      return entry.count <= limit;
    },
    blocked(key, now = Date.now()) {
      const entry = hits.get(key);
      return Boolean(entry && now - entry.start <= windowMs && entry.count >= limit);
    },
    reset(key) { hits.delete(key); },
  };
}

const PUBLIC_ROUTES = new Set(['/api/lan-sync/hello', '/api/lan-sync/request', '/api/lan-sync/reveal', '/api/lan-sync/await', '/api/lan-sync/cancel']);

export function createLanSyncServer({
  getExportSnapshot,
  applyImportSnapshot,
  deviceName = os.hostname(),
  appVersion = '0.10.0',
  loadState,
  saveState,
  onChange,
  discoveryPort = LAN_DISCOVERY_PORT,
  requestTtlMs = 90_000,
} = {}) {
  let server = null;
  let discovery = null;
  let discoveryBoundPort = 0;
  let port = 0;
  let pin = generatePairingPin();
  let qrSvg = '';
  let failedAttempts = 0;
  let idleTimer = null;
  let stoppedReason = '';
  let activeTransfers = 0;
  let transfer = null;
  const requests = new Map();
  const authFailures = createLimiter(20, 60_000);
  const pairAttempts = createLimiter(6, 60_000);
  const publicHits = createLimiter(240, 60_000);
  const probeHits = createLimiter(12, 10_000);
  const state = normalizeState(loadState?.());

  const persist = () => { try { saveState?.(state); } catch { /* keep running in memory */ } };
  const changed = () => { try { onChange?.(status()); } catch { /* listeners must not break sync */ } };

  function pickAddress(addresses) {
    return addresses.find(a => a.address === state.address)?.address || addresses[0]?.address || '127.0.0.1';
  }

  function identity() {
    return { app: 'sparkseed', protocol: LAN_PROTOCOL, serverId: state.serverId, deviceName, appVersion, port };
  }

  async function refreshQr() {
    if (!server || !server.listening) { qrSvg = ''; return; }
    const pairWebUrl = `http://${pickAddress(listLanIpv4Addresses())}:${port}/pair?pin=${pin}`;
    try {
      qrSvg = await QRCode.toString(pairWebUrl, { type: 'svg', margin: 1, width: 168 });
    } catch {
      qrSvg = '';
    }
  }

  function armIdle() {
    clearTimeout(idleTimer);
    idleTimer = null;
    if (!server || !state.idleMinutes) return;
    idleTimer = setTimeout(() => {
      if (activeTransfers > 0) { armIdle(); return; }
      stoppedReason = 'idle';
      void stop();
    }, state.idleMinutes * 60_000);
    idleTimer.unref?.();
  }

  function dropRequest(id) {
    const item = requests.get(id);
    if (!item) return;
    clearTimeout(item.timer);
    requests.delete(id);
  }

  function settleRequest(item, next) {
    item.state = next;
    clearTimeout(item.timer);
    item.timer = setTimeout(() => dropRequest(item.id), 30_000);
    item.timer.unref?.();
  }

  function status() {
    const addresses = listLanIpv4Addresses();
    const primaryIp = pickAddress(addresses);
    const running = Boolean(server && server.listening);
    const last = state.history[0];
    return {
      running,
      port,
      pin: running ? pin : '',
      deviceName,
      serverId: state.serverId,
      appVersion,
      addresses,
      address: primaryIp,
      url: running ? `http://${primaryIp}:${port}` : '',
      pairWebUrl: running ? `http://${primaryIp}:${port}/pair?pin=${pin}` : '',
      pairCode: running ? `sparkseed://${primaryIp}:${port}/${pin}` : '',
      qrSvg: running ? qrSvg : '',
      discoverable: running && discoveryBoundPort > 0,
      discoveryPort: running ? discoveryBoundPort : 0,
      pending: [...requests.values()]
        .filter(item => item.state === 'pending')
        .map(({ id, name, code, expiresAt }) => ({ id, name, code, expiresAt })),
      lastSyncAt: last?.at || null,
      lastPeer: last?.peer || '',
      syncing: activeTransfers > 0,
      transfer: transfer ? { ...transfer } : null,
      stoppedReason: running ? '' : stoppedReason,
      scopes: [...state.scopes],
      autoStart: state.autoStart,
      idleMinutes: state.idleMinutes,
      devices: state.devices.map(({ id, name, pairedAt, lastSeenAt }) => ({ id, name, pairedAt, lastSeenAt })),
      history: state.history.map(item => ({ ...item })),
    };
  }

  function authenticate(req, reqUrl) {
    const token = String(req.headers['x-sparkseed-token'] || '').trim();
    if (token) {
      const digest = hashToken(token);
      const device = state.devices.find(d => safeEqual(d.tokenHash, digest));
      return device ? { device } : null;
    }
    const suppliedPin = String(req.headers['x-sparkseed-pin'] || reqUrl.searchParams.get('pin') || '').trim();
    if (safeEqual(suppliedPin, pin)) {
      failedAttempts = 0;
      return { device: null };
    }
    if (suppliedPin) {
      failedAttempts += 1;
      if (failedAttempts >= MAX_FAILED_PIN_ATTEMPTS) {
        pin = generatePairingPin();
        failedAttempts = 0;
        void refreshQr().then(changed);
      }
    }
    return null;
  }

  function issueDevice(clientId, name) {
    const token = randomBytes(32).toString('base64url');
    const now = new Date().toISOString();
    const device = { id: randomUUID(), clientId, name, tokenHash: hashToken(token), pairedAt: now, lastSeenAt: now };
    state.devices = [device, ...state.devices.filter(d => !clientId || d.clientId !== clientId)].slice(0, MAX_DEVICES);
    persist();
    return { token, device };
  }

  function record(peer, merged) {
    state.history = [{ at: new Date().toISOString(), peer, merged }, ...state.history].slice(0, MAX_HISTORY);
    persist();
  }

  function scopesFor(reqUrl) {
    const requested = reqUrl.searchParams.get('scope');
    if (!requested) return state.scopes;
    const both = normalizeScopes(requested).filter(scope => state.scopes.includes(scope));
    if (!both.length) throw new Error('两边选择的同步内容没有相同的部分，请调整同步内容后再试。');
    return both;
  }

  async function withTransfer(peer, stage, task) {
    activeTransfers += 1;
    transfer = { peer, stage };
    changed();
    try { return await task(); } finally {
      activeTransfers -= 1;
      if (!activeTransfers) transfer = null;
      changed();
    }
  }

  async function handlePublic(req, res, reqUrl, remote) {
    if (!publicHits.allow(remote)) {
      sendJson(res, 429, { ok: false, code: 'rate-limited', error: '操作太频繁，请等一分钟再试。' });
      return;
    }
    if (reqUrl.pathname === '/api/lan-sync/hello') {
      if (req.method !== 'GET') { sendJson(res, 405, { ok: false, error: '不支持的请求。' }); return; }
      const deviceId = reqUrl.searchParams.get('device');
      const nonce = reqUrl.searchParams.get('nonce');
      const device = deviceId && isNonce(nonce) ? state.devices.find(d => d.id === deviceId) : null;
      sendJson(res, 200, { ok: true, ...identity(), ...(device ? { proof: serverProof(device.tokenHash, nonce) } : {}) });
      return;
    }
    if (req.method !== 'POST') { sendJson(res, 405, { ok: false, error: '不支持的请求。' }); return; }
    const body = await readJsonBody(req, 4096);

    if (reqUrl.pathname === '/api/lan-sync/request') {
      const commitment = String(body?.commitment || '');
      if (!/^[a-f0-9]{64}$/.test(commitment)) { sendJson(res, 400, { ok: false, error: '连接请求无效，请重试。' }); return; }
      if (!pairAttempts.allow(remote)) {
        sendJson(res, 429, { ok: false, code: 'rate-limited', error: '连接请求太频繁，请等一分钟再试。' });
        return;
      }
      for (const item of [...requests.values()]) if (item.remote === remote) dropRequest(item.id);
      if (requests.size >= MAX_PENDING_REQUESTS) {
        sendJson(res, 429, { ok: false, code: 'busy', error: '电脑正在处理其他连接请求，请稍后再试。' });
        return;
      }
      const item = {
        id: randomUUID(),
        secret: randomBytes(24).toString('base64url'),
        serverNonce: randomBytes(16).toString('hex'),
        commitment,
        remote,
        clientId: cleanName(body?.clientId),
        name: cleanName(body?.name) || '移动设备',
        state: 'committed',
        code: '',
        expiresAt: Date.now() + requestTtlMs,
      };
      item.timer = setTimeout(() => {
        const visible = item.state === 'pending';
        settleRequest(item, 'expired');
        if (visible) changed();
      }, requestTtlMs);
      item.timer.unref?.();
      requests.set(item.id, item);
      sendJson(res, 200, { ok: true, requestId: item.id, secret: item.secret, serverNonce: item.serverNonce, serverId: state.serverId, expiresAt: item.expiresAt });
      return;
    }

    const item = requests.get(String(body?.requestId || ''));
    if (!item || item.remote !== remote || !safeEqual(body?.secret, item.secret)) {
      sendJson(res, 404, { ok: false, code: 'request-expired', error: '连接请求已过期，请重新选择电脑。' });
      return;
    }
    if (reqUrl.pathname === '/api/lan-sync/reveal') {
      if (item.state !== 'committed' || !isNonce(body?.clientNonce) || !safeEqual(pairingCommitment(body.clientNonce), item.commitment)) {
        dropRequest(item.id);
        sendJson(res, 400, { ok: false, error: '连接请求无效，请重试。' });
        return;
      }
      item.code = pairingCode({ clientNonce: body.clientNonce, serverNonce: item.serverNonce, serverId: state.serverId, requestId: item.id });
      item.state = 'pending';
      armIdle();
      changed();
      sendJson(res, 200, { ok: true, state: 'pending' });
      return;
    }
    if (reqUrl.pathname === '/api/lan-sync/cancel') {
      dropRequest(item.id);
      changed();
      sendJson(res, 200, { ok: true });
      return;
    }
    if (item.state === 'approved') {
      dropRequest(item.id);
      sendJson(res, 200, { ok: true, state: 'approved', token: item.token, deviceId: item.deviceId, serverId: state.serverId, deviceName });
      return;
    }
    if (item.state === 'rejected' || item.state === 'expired') dropRequest(item.id);
    sendJson(res, 200, { ok: true, state: item.state });
  }

  function startDiscovery() {
    return new Promise(resolve => {
      const socket = dgram.createSocket({ type: 'udp4', reuseAddr: true });
      socket.on('error', () => {
        try { socket.close(); } catch { /* already closed */ }
        if (discovery === socket) { discovery = null; discoveryBoundPort = 0; }
        resolve();
      });
      socket.on('message', (msg, rinfo) => {
        if (msg.length > 64 || msg.toString('utf8').trim() !== LAN_DISCOVERY_PROBE) return;
        if (!isPrivateLanHost(rinfo.address) || !probeHits.allow(rinfo.address)) return;
        const reply = Buffer.from(JSON.stringify(identity()));
        socket.send(reply, rinfo.port, rinfo.address, () => {});
      });
      socket.bind(discoveryPort, '0.0.0.0', () => {
        for (const { address } of listLanIpv4Addresses()) {
          try { socket.addMembership(LAN_DISCOVERY_GROUP, address); } catch { /* interface without multicast */ }
        }
        discovery = socket;
        discoveryBoundPort = socket.address().port;
        socket.unref();
        resolve();
      });
    });
  }

  async function start(preferredPort = DEFAULT_LAN_PORT) {
    if (server && server.listening) return status();
    pin = generatePairingPin();
    failedAttempts = 0;
    stoppedReason = '';

    server = http.createServer(async (req, res) => {
      const remote = String(req.socket?.remoteAddress || '').replace(/^::ffff:/, '');
      if (!isPrivateLanHost(remote)) {
        sendJson(res, 403, { ok: false, error: '只接受同一网络里的设备。' });
        return;
      }
      if (req.method === 'OPTIONS') {
        sendJson(res, 204, {});
        return;
      }
      let reqUrl;
      try { reqUrl = new URL(req.url || '/', 'http://127.0.0.1'); } catch {
        sendJson(res, 400, { ok: false, error: '无效的请求地址。' });
        return;
      }
      if (reqUrl.pathname === '/favicon.ico') {
        sendJson(res, 204, {});
        return;
      }
      if (PUBLIC_ROUTES.has(reqUrl.pathname)) {
        try { await handlePublic(req, res, reqUrl, remote); } catch {
          if (!res.headersSent) sendJson(res, 400, { ok: false, error: '连接请求无效，请重试。' });
        }
        return;
      }
      if (authFailures.blocked(remote)) {
        sendJson(res, 429, { ok: false, code: 'rate-limited', error: '尝试次数太多，请等一分钟再试。' });
        return;
      }
      const auth = authenticate(req, reqUrl);
      if (!auth) {
        authFailures.allow(remote);
        const revoked = Boolean(req.headers['x-sparkseed-token']);
        sendJson(res, 401, revoked
          ? { ok: false, code: 'device-revoked', error: '电脑已取消对这台设备的信任，请重新连接。' }
          : { ok: false, code: 'bad-pin', error: '配对码不正确，请核对电脑上显示的 6 位数字。' });
        return;
      }
      armIdle();
      const peer = auth.device?.name || remote;
      if (auth.device) auth.device.lastSeenAt = new Date().toISOString();

      try {
        if (req.method === 'GET' && (reqUrl.pathname === '/' || reqUrl.pathname === '/pair')) {
          if (auth.device) { sendJson(res, 404, { ok: false, error: '未知的局域网同步接口。' }); return; }
          const snap = await getExportSnapshot?.({ summaryOnly: true });
          const host = String(req.headers.host || '');
          const pairCode = /^[\w.-]+:\d+$/.test(host) ? `sparkseed://${host}/${pin}` : status().pairCode;
          const html = renderMobilePairHtml({ deviceName, pairCode, pin, counts: snap?.counts });
          res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8', 'Content-Length': Buffer.byteLength(html), 'Cache-Control': 'no-store' });
          res.end(html);
          return;
        }
        if (req.method === 'GET' && reqUrl.pathname === '/api/lan-sync/ping') {
          const snap = await getExportSnapshot?.({ summaryOnly: true });
          sendJson(res, 200, {
            ok: true,
            deviceName,
            serverId: state.serverId,
            deviceId: auth.device?.id || '',
            protocol: LAN_PROTOCOL,
            appVersion,
            scopes: state.scopes,
            counts: snap?.counts || { ideas: 0, notes: 0, papers: 0 },
          });
          return;
        }
        if (req.method === 'POST' && reqUrl.pathname === '/api/lan-sync/pair') {
          if (auth.device) { sendJson(res, 403, { ok: false, error: '需要使用配对码完成配对。' }); return; }
          const body = await readJsonBody(req, 4096);
          const { token, device } = issueDevice(cleanName(body?.clientId), cleanName(body?.name) || remote || '移动设备');
          changed();
          sendJson(res, 200, { ok: true, token, deviceId: device.id, serverId: state.serverId });
          return;
        }
        if (req.method === 'POST' && reqUrl.pathname === '/api/lan-sync/unpair') {
          if (auth.device) {
            state.devices = state.devices.filter(d => d.id !== auth.device.id);
            persist();
            changed();
          }
          sendJson(res, 200, { ok: true });
          return;
        }
        if (req.method === 'GET' && reqUrl.pathname === '/api/lan-sync/export') {
          const scopes = scopesFor(reqUrl);
          await withTransfer(peer, 'sending', async () => {
            const snap = await getExportSnapshot?.({ summaryOnly: false, scopes });
            sendJson(res, 200, { ok: true, deviceName, appVersion, exportedAt: new Date().toISOString(), data: filterSnapshot(snap, scopes) });
          });
          return;
        }
        if (req.method === 'POST' && reqUrl.pathname === '/api/lan-sync/import') {
          const scopes = scopesFor(reqUrl);
          await withTransfer(peer, 'receiving', async () => {
            const body = await readJsonBody(req);
            const merged = (await applyImportSnapshot?.(filterSnapshot(body?.data || body || {}, scopes))) || { ideas: 0, notes: 0, papers: 0 };
            record(peer, merged);
            sendJson(res, 200, { ok: true, merged, syncedAt: state.history[0].at });
          });
          return;
        }
        sendJson(res, 404, { ok: false, error: '未知的局域网同步接口。' });
      } catch (err) {
        if (!res.headersSent) sendJson(res, 400, { ok: false, error: err?.message || '同步没有完成，请重试。' });
      }
    });

    server.requestTimeout = 60_000;
    server.headersTimeout = 10_000;
    const bindPort = targetPort => new Promise((resolve, reject) => {
      const onErr = err => { server?.removeListener('listening', onListen); reject(err); };
      const onListen = () => { server?.removeListener('error', onErr); port = server.address()?.port || targetPort; resolve(); };
      server.once('error', onErr);
      server.once('listening', onListen);
      server.listen(targetPort, '0.0.0.0');
    });
    try {
      await bindPort(preferredPort);
    } catch (err) {
      if (preferredPort !== 0 && err?.code === 'EADDRINUSE') {
        await bindPort(0);
      } else {
        server = null;
        throw err;
      }
    }
    await startDiscovery();
    await refreshQr();
    armIdle();
    persist();
    changed();
    return status();
  }

  async function stop() {
    clearTimeout(idleTimer);
    idleTimer = null;
    for (const id of [...requests.keys()]) dropRequest(id);
    if (discovery) {
      const socket = discovery;
      discovery = null;
      discoveryBoundPort = 0;
      await new Promise(resolve => { try { socket.close(() => resolve()); } catch { resolve(); } });
    }
    if (!server) return status();
    const s = server;
    server = null;
    port = 0;
    qrSvg = '';
    await new Promise(resolve => {
      s.close(() => resolve());
      s.closeIdleConnections?.();
    });
    changed();
    return status();
  }

  async function rotatePin() {
    pin = generatePairingPin();
    failedAttempts = 0;
    await refreshQr();
    armIdle();
    changed();
    return status();
  }

  function respond(id, approve) {
    const item = requests.get(String(id || ''));
    if (!item || item.state !== 'pending') throw new Error('这个连接请求已经失效，请在手机上重新发起。');
    if (approve === true) {
      const { token, device } = issueDevice(item.clientId, item.name);
      item.token = token;
      item.deviceId = device.id;
      settleRequest(item, 'approved');
      armIdle();
    } else {
      settleRequest(item, 'rejected');
    }
    changed();
    return status();
  }

  async function configure(patch = {}) {
    if (typeof patch.address === 'string') {
      state.address = patch.address;
      await refreshQr();
    }
    if (patch.scopes !== undefined) state.scopes = normalizeScopes(patch.scopes);
    if (typeof patch.autoStart === 'boolean') state.autoStart = patch.autoStart;
    if (IDLE_CHOICES.includes(patch.idleMinutes)) {
      state.idleMinutes = patch.idleMinutes;
      armIdle();
    }
    if (typeof patch.revokeDevice === 'string') {
      state.devices = state.devices.filter(d => d.id !== patch.revokeDevice);
      for (const item of [...requests.values()]) if (item.deviceId === patch.revokeDevice) dropRequest(item.id);
    }
    persist();
    changed();
    return status();
  }

  return { start, stop, status, rotatePin, configure, respond };
}
