/**
 * Sparkseed Lightweight LAN Sync Server (Desktop <-> Mobile/Pad)
 * Inspired by LocalSend REST protocol & PairDrop PIN pairing:
 * - Zero external dependencies (Node built-in http + os + crypto)
 * - Off by default; starts on-demand with a random 6-digit pairing PIN
 * - Constant-time PIN verification + brute-force PIN rotation
 * - Bidirectional non-destructive merge of Ideas, Notes, and Paper metadata/translations
 */
import http from 'node:http';
import os from 'node:os';
import { randomInt, timingSafeEqual } from 'node:crypto';
import QRCode from 'qrcode';

const DEFAULT_LAN_PORT = 43210;
const MAX_BODY_BYTES = 24 * 1024 * 1024;
const MAX_FAILED_PIN_ATTEMPTS = 12;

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
  // Prefer 192.168.x.x / 10.x.x.x / 172.16-31.x.x LAN interfaces first
  out.sort((a, b) => {
    const score = ip => (/^192\.168\./.test(ip) ? 0 : /^10\./.test(ip) ? 1 : /^172\.(?:1[6-9]|2\d|3[01])\./.test(ip) ? 2 : 3);
    return score(a.address) - score(b.address);
  });
  return out;
}

export function generatePairingPin() {
  return String(randomInt(100000, 1000000));
}

function safePinEqual(a, b) {
  const ba = Buffer.from(String(a || ''), 'utf8');
  const bb = Buffer.from(String(b || ''), 'utf8');
  if (ba.length !== bb.length || ba.length === 0) return false;
  return timingSafeEqual(ba, bb);
}

function readJsonBody(req, maxBytes = MAX_BODY_BYTES) {
  return new Promise((resolve, reject) => {
    const chunks = [];
    let total = 0;
    req.on('data', chunk => {
      total += chunk.length;
      if (total > maxBytes) {
        reject(new Error('同步数据包超过 24 MB 上限。'));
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
        reject(new Error('无效的 JSON 同步数据。'));
      }
    });
    req.on('error', reject);
  });
}

function sendJson(res, status, payload) {
  const body = JSON.stringify(payload);
  res.writeHead(status, {
    'Content-Type': 'application/json; charset=utf-8',
    'Access-Control-Allow-Origin': '*',
    'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
    'Access-Control-Allow-Headers': 'Content-Type, X-Sparkseed-Pin',
    'Cache-Control': 'no-store',
  });
  res.end(body);
}

/**
 * Parses a pairing code or URL such as:
 * - "sparkseed://192.168.1.10:43210/482916"
 * - "http://192.168.1.10:43210?pin=482916"
 * - "192.168.1.10:43210 482916"
 */
export function parsePairingInput(raw, fallbackPin = '') {
  const text = String(raw || '').trim();
  if (!text) throw new Error('请输入电脑端局域网地址或配对码。');
  let hostPort = '';
  let pin = String(fallbackPin || '').trim();

  const schemeMatch = text.match(/^sparkseed:\/\/([^/\s]+)\/(\d{6})$/i);
  if (schemeMatch) {
    hostPort = schemeMatch[1];
    pin = schemeMatch[2];
  } else if (/^https?:\/\//i.test(text)) {
    const u = new URL(text);
    hostPort = u.host;
    if (u.searchParams.get('pin')) pin = u.searchParams.get('pin').trim();
  } else {
    const parts = text.split(/\s+/);
    hostPort = parts[0];
    if (parts[1] && /^\d{6}$/.test(parts[1])) pin = parts[1];
  }

  const normalizedHost = hostPort.replace(/^https?:\/\//i, '').replace(/\/+$/, '');
  const withDefaultPort = /:\d+$/.test(normalizedHost) ? normalizedHost : `${normalizedHost}:${DEFAULT_LAN_PORT}`;
  const baseUrl = `http://${withDefaultPort}`;
  let parsed;
  try { parsed = new URL(baseUrl); } catch { throw new Error('局域网地址格式无效，例如 192.168.1.10 或 192.168.1.10:43210。'); }
  if (!/^\d{6}$/.test(pin)) throw new Error('请输入 6 位数字配对码（PIN）。');
  return { baseUrl: parsed.origin, pin };
}

function renderMobilePairHtml({ deviceName, pairCode, pin, counts }) {
  const esc = s => String(s ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
  return `<!doctype html>
<html lang="zh-CN">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width,initial-scale=1,viewport-fit=cover" />
  <title>Sparkseed 局域网一键配对</title>
  <style>
    body{margin:0;font-family:-apple-system,BlinkMacSystemFont,"Segoe UI",Roboto,sans-serif;background:#f6f5f1;color:#1b1a17;padding:20px 16px 36px;}
    .card{max-width:440px;margin:0 auto;background:#fff;border:1px solid #e5e1d8;border-radius:18px;padding:20px;box-shadow:0 10px 30px -18px rgba(0,0,0,.18);}
    h1{font-size:19px;margin:0 0 6px;}
    p{font-size:13.5px;color:#625e56;line-height:1.55;margin:0 0 14px;}
    .meta{display:flex;gap:8px;flex-wrap:wrap;margin-bottom:14px;font-size:12.5px;color:#4f4b43;}
    .pill{padding:4px 10px;border-radius:999px;background:#f3efe6;border:1px solid #e5e1d8;}
    .code{font-family:ui-monospace,SFMono-Regular,Menlo,monospace;font-size:13px;word-break:break-all;background:#f8f6f2;border:1px solid #e5e1d8;border-radius:10px;padding:10px 12px;margin-bottom:14px;}
    .btn{display:block;width:100%;box-sizing:border-box;min-height:44px;border-radius:12px;border:1px solid #d7d1c5;background:#fff;color:#1b1a17;font-size:14.5px;font-weight:600;margin-bottom:10px;cursor:pointer;text-align:center;line-height:42px;text-decoration:none;}
    .btn.primary{background:#b45309;border-color:#b45309;color:#fff;}
    .status{font-size:13px;color:#15803d;min-height:20px;margin-top:4px;}
  </style>
</head>
<body>
  <div class="card">
    <h1>Sparkseed 跨端一键配对</h1>
    <p>已连接到电脑端 <strong>${esc(deviceName)}</strong>，无需输入 IP，直接一键复制配对码或互传已译文献与笔记。</p>
    <div class="meta">
      <span class="pill">灵感 ${Number(counts?.ideas) || 0}</span>
      <span class="pill">笔记 ${Number(counts?.notes) || 0}</span>
      <span class="pill">文献 ${Number(counts?.papers) || 0}</span>
    </div>
    <div class="code" id="pairCode">${esc(pairCode)}</div>
    <button class="btn primary" id="copyBtn">1. 复制配对码（打开 App 一键同步）</button>
    <button class="btn" id="dlBtn">2. 直接下载电脑同步包（含已译文献免重译）</button>
    <button class="btn" id="upBtn">3. 上传手机/平板同步包到电脑</button>
    <input type="file" id="upFile" accept=".json,application/json" hidden />
    <div class="status" id="st"></div>
  </div>
  <script>
    const PIN = ${JSON.stringify(pin).replace(/</g, '\\u003c')};
    const PAIR = ${JSON.stringify(pairCode).replace(/</g, '\\u003c')};
    const st = document.getElementById('st');
    document.getElementById('copyBtn').onclick = async () => {
      try { await navigator.clipboard.writeText(PAIR); st.textContent = '已复制配对码！切回 Sparkseed 点击「粘贴并一键同步」即可。'; }
      catch { st.textContent = '请长按上方配对码复制。'; }
    };
    document.getElementById('dlBtn').onclick = async () => {
      st.textContent = '正在打包电脑端已译文献与笔记…';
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
        st.textContent = '已下载同步包，在手机/平板端导入即可免重译合并！';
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

export function createLanSyncServer({ getExportSnapshot, applyImportSnapshot, deviceName = os.hostname(), appVersion = '0.8.0' } = {}) {
  let server = null;
  let port = 0;
  let pin = generatePairingPin();
  let qrSvg = '';
  let failedAttempts = 0;
  let lastSyncAt = null;
  let lastPeer = '';

  async function refreshQr() {
    if (!server || !server.listening) { qrSvg = ''; return; }
    const primaryIp = listLanIpv4Addresses()[0]?.address || '127.0.0.1';
    const pairWebUrl = `http://${primaryIp}:${port}/pair?pin=${pin}`;
    try {
      qrSvg = await QRCode.toString(pairWebUrl, { type: 'svg', margin: 1, width: 168 });
    } catch {
      qrSvg = '';
    }
  }

  function status() {
    const addresses = listLanIpv4Addresses();
    const primaryIp = addresses[0]?.address || '127.0.0.1';
    const running = Boolean(server && server.listening);
    return {
      running,
      port,
      pin: running ? pin : '',
      deviceName,
      appVersion,
      addresses,
      url: running ? `http://${primaryIp}:${port}` : '',
      pairWebUrl: running ? `http://${primaryIp}:${port}/pair?pin=${pin}` : '',
      pairCode: running ? `sparkseed://${primaryIp}:${port}/${pin}` : '',
      qrSvg: running ? qrSvg : '',
      lastSyncAt,
      lastPeer,
    };
  }

  async function start(preferredPort = DEFAULT_LAN_PORT) {
    if (server && server.listening) return status();
    pin = generatePairingPin();
    failedAttempts = 0;

    server = http.createServer(async (req, res) => {
      if (req.method === 'OPTIONS') {
        sendJson(res, 204, {});
        return;
      }
      const reqUrl = new URL(req.url || '/', 'http://127.0.0.1');
      const suppliedPin = String(req.headers['x-sparkseed-pin'] || reqUrl.searchParams.get('pin') || '').trim();
      if (!safePinEqual(suppliedPin, pin)) {
        failedAttempts += 1;
        if (failedAttempts >= MAX_FAILED_PIN_ATTEMPTS) {
          pin = generatePairingPin();
          failedAttempts = 0;
          void refreshQr();
        }
        sendJson(res, 401, { ok: false, error: '配对码（PIN）不正确，请核对电脑端显示的 6 位数字。' });
        return;
      }
      failedAttempts = 0;

      try {
        if (req.method === 'GET' && (reqUrl.pathname === '/' || reqUrl.pathname === '/pair')) {
          const snap = await getExportSnapshot?.({ summaryOnly: true });
          const st = status();
          res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store' });
          res.end(renderMobilePairHtml({ deviceName, pairCode: st.pairCode, pin, counts: snap?.counts }));
          return;
        }
        if (req.method === 'GET' && reqUrl.pathname === '/api/lan-sync/ping') {
          const snap = await getExportSnapshot?.({ summaryOnly: true });
          sendJson(res, 200, {
            ok: true,
            deviceName,
            appVersion,
            counts: snap?.counts || { ideas: 0, notes: 0, papers: 0 },
          });
          return;
        }
        if (req.method === 'GET' && reqUrl.pathname === '/api/lan-sync/export') {
          const snap = await getExportSnapshot?.({ summaryOnly: false });
          lastSyncAt = new Date().toISOString();
          lastPeer = String(req.socket?.remoteAddress || '').replace(/^::ffff:/, '');
          sendJson(res, 200, { ok: true, deviceName, appVersion, exportedAt: lastSyncAt, data: snap || {} });
          return;
        }
        if (req.method === 'POST' && reqUrl.pathname === '/api/lan-sync/import') {
          const body = await readJsonBody(req);
          const merged = await applyImportSnapshot?.(body?.data || body || {});
          lastSyncAt = new Date().toISOString();
          lastPeer = String(req.socket?.remoteAddress || '').replace(/^::ffff:/, '');
          sendJson(res, 200, { ok: true, merged: merged || { ideas: 0, notes: 0, papers: 0 }, syncedAt: lastSyncAt });
          return;
        }
        sendJson(res, 404, { ok: false, error: '未知的局域网同步接口。' });
      } catch (err) {
        sendJson(res, 400, { ok: false, error: err?.message || '局域网同步处理失败。' });
      }
    });

    server.requestTimeout = 30_000;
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
        throw err;
      }
    }
    await refreshQr();
    return status();
  }

  async function stop() {
    if (!server) return status();
    const s = server;
    server = null;
    port = 0;
    qrSvg = '';
    await new Promise(resolve => s.close(() => resolve()));
    return status();
  }

  async function rotatePin() {
    pin = generatePairingPin();
    failedAttempts = 0;
    await refreshQr();
    return status();
  }

  return { start, stop, status, rotatePin };
}
