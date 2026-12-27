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

  const baseUrl = `http://${hostPort.replace(/^https?:\/\//i, '').replace(/\/+$/, '')}`;
  let parsed;
  try { parsed = new URL(baseUrl); } catch { throw new Error('局域网地址格式无效，例如 192.168.1.10:43210。'); }
  if (!/^\d{6}$/.test(pin)) throw new Error('请输入 6 位数字配对码（PIN）。');
  return { baseUrl: parsed.origin, pin };
}

export function createLanSyncServer({ getExportSnapshot, applyImportSnapshot, deviceName = os.hostname(), appVersion = '0.8.0' } = {}) {
  let server = null;
  let port = 0;
  let pin = generatePairingPin();
  let failedAttempts = 0;
  let lastSyncAt = null;
  let lastPeer = '';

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
      pairCode: running ? `sparkseed://${primaryIp}:${port}/${pin}` : '',
      lastSyncAt,
      lastPeer,
    };
  }

  async function start(preferredPort = 0) {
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
        }
        sendJson(res, 401, { ok: false, error: '配对码（PIN）不正确，请核对电脑端显示的 6 位数字。' });
        return;
      }
      failedAttempts = 0;

      try {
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

    await new Promise((resolve, reject) => {
      server.once('error', reject);
      server.listen(preferredPort, '0.0.0.0', () => {
        port = server.address()?.port || preferredPort;
        resolve();
      });
    });
    return status();
  }

  async function stop() {
    if (!server) return status();
    const s = server;
    server = null;
    port = 0;
    await new Promise(resolve => s.close(() => resolve()));
    return status();
  }

  function rotatePin() {
    pin = generatePairingPin();
    failedAttempts = 0;
    return status();
  }

  return { start, stop, status, rotatePin };
}
