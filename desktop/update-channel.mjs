// Signed update origin and its real-time push channel.
// desktop/update-channel.mjs and mobile-src/mobile/update-channel.mjs are identical copies.

export const UPDATE_ORIGIN = 'https://47.111.94.122/sparkseed/';
export const UPDATE_ORIGIN_MANIFEST = `${UPDATE_ORIGIN}updates.json`;
export const UPDATE_ORIGIN_EVENTS = `${UPDATE_ORIGIN}events`;
export const UPDATE_ORIGIN_DOWNLOAD = `${UPDATE_ORIGIN}download`;
export const UPDATE_ORIGIN_RELEASES = `${UPDATE_ORIGIN}releases/`;
export const UPDATE_SIGNING_PUBLIC_KEY = 'MFkwEwYHKoZIzj0CAQYIKoZIzj0DAQcDQgAE6XkCxE+zvdZDD2F551FJ7cz/xWFl6d2zqokD7mqz7cdewMH8jTDL7QoZaqZMWE2Jh4LDhuUmk+YPtj7DhdFqAw==';
export const SIGNED_MANIFEST_FORMAT = 'sparkseed-signed-manifest-v1';
export const SIGNED_MANIFEST_ALGORITHM = 'ECDSA-P256-SHA256';
export const SIGNED_MANIFEST_CHANNEL = 'sparkseed-stable';
export const MAX_SIGNED_MANIFEST_BYTES = 96 * 1024;

const ECDSA_KEY = { name: 'ECDSA', namedCurve: 'P-256' };
const ECDSA_SIG = { name: 'ECDSA', hash: 'SHA-256' };

export function isUpdateOrigin(value) {
  try {
    const url = new URL(value);
    const origin = new URL(UPDATE_ORIGIN);
    return url.host === origin.host && url.pathname.startsWith(origin.pathname);
  } catch {
    return false;
  }
}

export const releaseAssetUrl = (version, name) => `${UPDATE_ORIGIN_RELEASES}${version}/${encodeURIComponent(name)}`;

/** Installers announced by the official channel must be hosted on the update server itself. */
export function isOriginAsset(value) {
  try {
    const url = new URL(value);
    return url.href.startsWith(UPDATE_ORIGIN_RELEASES) && !url.username && !url.password && !url.search && !url.hash
      && /^[0-9.]+\/[\w.-]+$/.test(url.href.slice(UPDATE_ORIGIN_RELEASES.length));
  } catch {
    return false;
  }
}

/** Earlier builds stored the GitHub manifest as a custom source; treat it as the default channel. */
export function isLegacyUpdateSource(value) {
  try {
    const url = new URL(String(value || '').trim());
    return (url.hostname === 'raw.githubusercontent.com' && url.pathname.startsWith('/thewnz/sparkseed/'))
      || (url.hostname === 'api.github.com' && url.pathname.startsWith('/repos/thewnz/sparkseed/'))
      || (url.hostname === 'github.com' && url.pathname.startsWith('/thewnz/sparkseed/'));
  } catch {
    return false;
  }
}

export function customUpdateSource(value) {
  const text = typeof value === 'string' ? value.trim() : '';
  return text && text !== UPDATE_ORIGIN_MANIFEST && !isLegacyUpdateSource(text) ? text : '';
}

function fromBase64(value) {
  if (typeof value !== 'string' || !value || !/^[A-Za-z0-9+/]+={0,2}$/.test(value)) throw new Error('bad base64');
  const binary = atob(value);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i);
  return bytes;
}

const keyCache = new Map();
function importKey(publicKey) {
  if (!keyCache.has(publicKey)) {
    const pending = globalThis.crypto.subtle.importKey('spki', fromBase64(publicKey), ECDSA_KEY, false, ['verify']);
    pending.catch(() => keyCache.delete(publicKey));
    keyCache.set(publicKey, pending);
  }
  return keyCache.get(publicKey);
}

/** Returns { manifest, sequence, issuedAt } only when the envelope carries a valid signature. */
export async function verifySignedManifest(envelope, { publicKey = UPDATE_SIGNING_PUBLIC_KEY, minSequence = 0 } = {}) {
  const reject = () => new Error('更新清单的签名无效，已拒绝使用。');
  if (!envelope || typeof envelope !== 'object' || envelope.format !== SIGNED_MANIFEST_FORMAT
    || envelope.algorithm !== SIGNED_MANIFEST_ALGORITHM) throw reject();
  let payload;
  try {
    const bytes = fromBase64(envelope.payload);
    const signature = fromBase64(envelope.signature);
    if (bytes.byteLength > MAX_SIGNED_MANIFEST_BYTES || signature.byteLength !== 64) throw reject();
    const key = await importKey(publicKey);
    if (!await globalThis.crypto.subtle.verify(ECDSA_SIG, key, signature, bytes)) throw reject();
    payload = JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(bytes));
  } catch {
    throw reject();
  }
  if (payload?.channel !== SIGNED_MANIFEST_CHANNEL || !Number.isSafeInteger(payload.sequence) || payload.sequence <= 0
    || !payload.manifest || typeof payload.manifest !== 'object' || Array.isArray(payload.manifest)) throw reject();
  if (payload.sequence < minSequence) throw new Error('更新清单比之前收到的更旧，已拒绝使用。');
  return { manifest: payload.manifest, sequence: payload.sequence, issuedAt: String(payload.issuedAt || '') };
}

/** Incremental Server-Sent Events parser. */
export function createSseParser(onEvent, maxBuffer = 16 * 1024) {
  let buffer = '';
  let event = '';
  let data = [];
  let size = 0;
  return chunk => {
    buffer += chunk;
    let index;
    while ((index = buffer.search(/\r\n|\n|\r(?!$)/)) >= 0) {
      const line = buffer.slice(0, index);
      buffer = buffer.slice(index + (buffer[index] === '\r' && buffer[index + 1] === '\n' ? 2 : 1));
      if (!line) {
        if (data.length) onEvent({ event: event || 'message', data: data.join('\n') });
        event = ''; data = []; size = 0;
        continue;
      }
      if (line.startsWith(':')) continue;
      const colon = line.indexOf(':');
      const field = colon < 0 ? line : line.slice(0, colon);
      const value = colon < 0 ? '' : line.slice(colon + 1).replace(/^ /, '');
      if (field === 'event') event = value;
      else if (field === 'data') {
        size += value.length;
        if (size > maxBuffer) throw new Error('推送消息过大。');
        data.push(value);
      }
    }
    if (buffer.length > maxBuffer) throw new Error('推送消息过大。');
  };
}

export function reconnectDelay(attempt, { baseMs = 2_000, maxMs = 5 * 60_000, random = Math.random } = {}) {
  const ceiling = Math.min(maxMs, baseMs * 2 ** Math.min(attempt, 16));
  return Math.round(ceiling * (0.5 + random() * 0.5));
}

/**
 * Keeps one SSE connection open. Events only say that something changed;
 * callers must fetch and verify the manifest themselves.
 */
export function createUpdateChannel({
  onChange,
  onEvent,
  url = UPDATE_ORIGIN_EVENTS,
  request = (...args) => globalThis.fetch(...args),
  idleMs = 120_000,
  stableMs = 30_000,
  baseMs,
  maxMs,
  random,
  now = Date.now,
} = {}) {
  let active = false;
  let controller = null;
  let retryTimer = null;
  let attempt = 0;
  let revision = '';
  let generation = 0;

  const schedule = () => {
    clearTimeout(retryTimer);
    if (!active) return;
    retryTimer = setTimeout(() => { retryTimer = null; void connect(); }, reconnectDelay(attempt++, { baseMs, maxMs, random }));
    retryTimer.unref?.();
  };

  const handle = ({ event, data }) => {
    let body;
    try { body = JSON.parse(data); } catch { return; }
    if (!body || typeof body !== 'object') return;
    try { onEvent?.({ ...body, event }); } catch { /* observer errors stay local */ }
    const next = typeof body.revision === 'string' ? body.revision.slice(0, 128) : '';
    if (!next || (event !== 'hello' && event !== 'update')) return;
    const previous = revision;
    revision = next;
    if (previous === next || (event === 'hello' && !previous)) return;
    try { onChange?.(body); } catch { /* periodic checks remain as backup */ }
  };

  async function connect() {
    if (!active || controller) return;
    const mine = ++generation;
    const ctrl = new AbortController();
    controller = ctrl;
    let idle = null;
    const touch = () => {
      clearTimeout(idle);
      idle = setTimeout(() => ctrl.abort(), idleMs);
      idle.unref?.();
    };
    let openedAt = 0;
    try {
      touch();
      const res = await request(url, {
        method: 'GET', headers: { Accept: 'text/event-stream' }, cache: 'no-store',
        credentials: 'omit', redirect: 'error', signal: ctrl.signal,
      });
      const type = res?.headers?.get?.('content-type') || '';
      if (!res?.ok || !res.body || !type.includes('text/event-stream')) {
        await res?.body?.cancel?.().catch(() => {});
        throw new Error('push channel unavailable');
      }
      openedAt = now();
      const reader = res.body.getReader();
      const decoder = new TextDecoder();
      const feed = createSseParser(handle);
      try {
        while (mine === generation) {
          const { value, done } = await reader.read();
          if (done || mine !== generation) break;
          touch();
          feed(decoder.decode(value, { stream: true }));
        }
      } finally {
        reader.cancel().catch(() => {});
      }
    } catch { /* reconnect below */ } finally {
      clearTimeout(idle);
      if (mine === generation) {
        controller = null;
        if (openedAt && now() - openedAt >= stableMs) attempt = 0;
        schedule();
      }
    }
  }

  const drop = () => {
    generation++;
    clearTimeout(retryTimer);
    retryTimer = null;
    controller?.abort();
    controller = null;
  };

  return {
    start() {
      if (active) return;
      active = true;
      attempt = 0;
      void connect();
    },
    stop() { active = false; drop(); },
    restart() {
      if (!active) return;
      drop();
      attempt = 0;
      void connect();
    },
    get active() { return active; },
  };
}
