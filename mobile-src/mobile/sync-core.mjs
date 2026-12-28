export const DEFAULT_LAN_PORT = 43210;
export const SYNC_SCOPES = Object.freeze(['ideas', 'notes', 'papers']);

const PAPER_KEYS = ['papers', 'paperTranslations', 'paperBlockTranslations', 'paperQaChunks', 'paperAnnotations', 'paperNotes'];

export function normalizeScopes(scopes) {
  const list = Array.isArray(scopes) ? scopes : typeof scopes === 'string' ? scopes.split(',') : [];
  const picked = SYNC_SCOPES.filter(scope => list.includes(scope));
  return picked.length ? picked : [...SYNC_SCOPES];
}

export function filterSnapshot(snapshot, scopes) {
  const source = snapshot && typeof snapshot === 'object' ? snapshot : {};
  const allowed = normalizeScopes(scopes);
  if (allowed.length === SYNC_SCOPES.length) return source;
  const next = { ...source };
  if (!allowed.includes('ideas')) next.ideas = [];
  if (!allowed.includes('notes')) next.notes = [];
  if (!allowed.includes('papers')) {
    for (const key of PAPER_KEYS) next[key] = key === 'papers' ? [] : {};
  }
  return next;
}

export function isPrivateLanHost(host) {
  const value = String(host || '').toLowerCase();
  if (value === 'localhost' || value.endsWith('.local')) return true;
  const parts = value.split('.');
  if (parts.length !== 4 || parts.some(p => !/^\d{1,3}$/.test(p) || Number(p) > 255)) return false;
  const [a, b] = parts.map(Number);
  return a === 10 || a === 127
    || (a === 172 && b >= 16 && b <= 31)
    || (a === 192 && b === 168)
    || (a === 169 && b === 254)
    || (a === 100 && b >= 64 && b <= 127);
}

/**
 * Parses a pairing code or URL such as:
 * - "sparkseed://192.168.1.10:43210/482916"
 * - "http://192.168.1.10:43210?pin=482916"
 * - "192.168.1.10:43210 482916"
 */
export function parsePairingInput(raw, fallbackPin = '') {
  const text = String(raw || '').trim();
  if (!text) throw new Error('请粘贴电脑上的配对链接。');
  let hostPort = '';
  let pin = String(fallbackPin || '').trim();

  const schemeMatch = text.match(/^sparkseed:\/\/([^/\s]+)\/(\d{6})$/i);
  if (schemeMatch) {
    hostPort = schemeMatch[1];
    pin = schemeMatch[2];
  } else if (/^https?:\/\//i.test(text)) {
    let u;
    try { u = new URL(text); } catch { throw new Error('电脑地址格式不对，请照着电脑上显示的地址填写，例如 192.168.1.10。'); }
    hostPort = u.host;
    if (u.searchParams.get('pin')) pin = u.searchParams.get('pin').trim();
  } else {
    const parts = text.split(/\s+/);
    hostPort = parts[0];
    if (parts[1] && /^\d{6}$/.test(parts[1])) pin = parts[1];
  }

  const normalizedHost = hostPort.replace(/^https?:\/\//i, '').replace(/\/+$/, '');
  const withDefaultPort = /:\d+$/.test(normalizedHost) ? normalizedHost : `${normalizedHost}:${DEFAULT_LAN_PORT}`;
  let parsed;
  try { parsed = new URL(`http://${withDefaultPort}`); } catch { parsed = null; }
  if (!parsed || parsed.username || parsed.password || parsed.pathname !== '/' || parsed.search || parsed.hash) {
    throw new Error('电脑地址格式不对，请照着电脑上显示的地址填写，例如 192.168.1.10。');
  }
  if (!/^\d{6}$/.test(pin)) throw new Error('请输入电脑上显示的 6 位数字配对码。');
  return { baseUrl: parsed.origin, pin };
}

export function annotationKey(a) {
  const quote = String(a?.quote || '').trim() || (a?.kind === 'bookmark' ? `第 ${a?.page} 页` : '');
  return [a?.page, a?.kind, a?.target === 'translation' ? 'translation' : 'source', quote].join('\0');
}

export function syncTotal(counts) {
  return ['ideas', 'notes', 'papers', 'translations', 'annotations'].reduce((sum, key) => sum + (Number(counts?.[key]) || 0), 0);
}

export const LAN_DISCOVERY_PORT = 43211;
export const LAN_DISCOVERY_GROUP = '224.0.0.168';
export const LAN_DISCOVERY_PROBE = 'sparkseed-discover-v1';
export const LAN_PROTOCOL = 2;

const K = (() => {
  const out = new Uint32Array(64);
  const primes = [];
  for (let n = 2; primes.length < 64; n++) {
    if (primes.some(p => n % p === 0)) continue;
    out[primes.length] = Math.floor((Math.cbrt(n) % 1) * 2 ** 32);
    primes.push(n);
  }
  return out;
})();

const rotr = (x, n) => (x >>> n) | (x << (32 - n));

/** SHA-256 that also works on insecure browser origins without crypto.subtle. */
export function sha256Hex(text) {
  const bytes = new TextEncoder().encode(String(text));
  const total = Math.ceil((bytes.length + 9) / 64) * 64;
  const buf = new Uint8Array(total);
  buf.set(bytes);
  buf[bytes.length] = 0x80;
  const view = new DataView(buf.buffer);
  view.setUint32(total - 8, Math.floor(bytes.length / 0x20000000));
  view.setUint32(total - 4, (bytes.length * 8) >>> 0);
  const h = new Uint32Array([0x6a09e667, 0xbb67ae85, 0x3c6ef372, 0xa54ff53a, 0x510e527f, 0x9b05688c, 0x1f83d9ab, 0x5be0cd19]);
  const w = new Uint32Array(64);
  for (let off = 0; off < total; off += 64) {
    for (let i = 0; i < 16; i++) w[i] = view.getUint32(off + i * 4);
    for (let i = 16; i < 64; i++) {
      const a = w[i - 15];
      const b = w[i - 2];
      w[i] = (w[i - 16] + (rotr(a, 7) ^ rotr(a, 18) ^ (a >>> 3)) + w[i - 7] + (rotr(b, 17) ^ rotr(b, 19) ^ (b >>> 10))) >>> 0;
    }
    let [a, b, c, d, e, f, g, hh] = h;
    for (let i = 0; i < 64; i++) {
      const t1 = (hh + (rotr(e, 6) ^ rotr(e, 11) ^ rotr(e, 25)) + ((e & f) ^ (~e & g)) + K[i] + w[i]) >>> 0;
      const t2 = ((rotr(a, 2) ^ rotr(a, 13) ^ rotr(a, 22)) + ((a & b) ^ (a & c) ^ (b & c))) >>> 0;
      hh = g; g = f; f = e; e = (d + t1) >>> 0; d = c; c = b; b = a; a = (t1 + t2) >>> 0;
    }
    [a, b, c, d, e, f, g, hh].forEach((v, i) => { h[i] = (h[i] + v) >>> 0; });
  }
  return [...h].map(v => v.toString(16).padStart(8, '0')).join('');
}

export function randomNonce(bytes = 16) {
  const out = new Uint8Array(bytes);
  globalThis.crypto.getRandomValues(out);
  return [...out].map(v => v.toString(16).padStart(2, '0')).join('');
}

export const isNonce = value => typeof value === 'string' && /^[a-f0-9]{32,64}$/.test(value);

export const pairingCommitment = clientNonce => sha256Hex(`sparkseed-commit|${clientNonce}`);

/** Short code both screens show; derived from values neither side could choose alone. */
export function pairingCode({ clientNonce, serverNonce, serverId, requestId }) {
  const digest = sha256Hex(`sparkseed-code|${serverId}|${requestId}|${clientNonce}|${serverNonce}`);
  return String(parseInt(digest.slice(0, 12), 16) % 1_000_000).padStart(6, '0');
}

/** Lets a remembered computer prove it holds the pairing secret before the token is sent. */
export const serverProof = (tokenHash, nonce) => sha256Hex(`sparkseed-proof|${tokenHash}|${nonce}`);

export function parseLanAddress(raw) {
  const text = String(raw || '').trim().replace(/^https?:\/\//i, '').replace(/\/+$/, '');
  const withPort = /:\d+$/.test(text) ? text : `${text}:${DEFAULT_LAN_PORT}`;
  let parsed = null;
  try { parsed = new URL(`http://${withPort}`); } catch { /* handled below */ }
  if (!text || !parsed || parsed.username || parsed.password || parsed.pathname !== '/' || parsed.search || parsed.hash) {
    throw new Error('电脑地址格式不对，请照着电脑上显示的地址填写，例如 192.168.1.10。');
  }
  if (!isPrivateLanHost(parsed.hostname)) throw new Error('只能连接同一网络里的电脑，请使用电脑上显示的地址。');
  return parsed.origin;
}

export function normalizeDiscovered(raw, host) {
  if (!raw || raw.app !== 'sparkseed' || typeof raw.serverId !== 'string' || !raw.serverId) return null;
  const port = Number(raw.port);
  if (!Number.isInteger(port) || port < 1 || port > 65535 || !isPrivateLanHost(host)) return null;
  const clean = (v, n) => String(v || '').replace(/[\u0000-\u001f]/g, '').trim().slice(0, n);
  return {
    serverId: clean(raw.serverId, 64),
    deviceName: clean(raw.deviceName, 40) || '电脑',
    appVersion: clean(raw.appVersion, 20),
    protocol: Number(raw.protocol) || 1,
    url: `http://${host}:${port}`,
  };
}
