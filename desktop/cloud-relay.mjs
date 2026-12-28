/**
 * Sparkseed cloud relay client.
 * Devices signed in to the same account find each other through the relay server.
 * Content is compressed and sealed end to end between the two devices; the relay
 * only forwards ciphertext while both devices are online and stores none of it.
 */
import { annotationKey, filterSnapshot, normalizeScopes, randomNonce, sha256Hex, syncIdeaKey, syncNote, syncPaperKey, syncTotal } from './sync-core.mjs';
import { ACCOUNT_SERVICE_URL, serviceError as failure } from './account-client.mjs';

export const CLOUD_RELAY_URL = ACCOUNT_SERVICE_URL;
const MAX_BLOB_CHARS = 20 * 1024 * 1024;
const MAX_PLAIN_BYTES = 96 * 1024 * 1024;
const MAX_HISTORY = 10;
const PAPER_MAPS = ['paperTranslations', 'paperBlockTranslations', 'paperQaChunks', 'paperAnnotations', 'paperNotes'];
const enc = new TextEncoder();
const dec = new TextDecoder();

const subtle = () => {
  const api = globalThis.crypto?.subtle;
  if (!api) throw failure('当前环境无法安全加密，请在 Sparkseed 应用中使用云端同步。', 'no-crypto');
  return api;
};

export function toBase64(bytes) {
  const view = bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes);
  let out = '';
  for (let i = 0; i < view.length; i += 0x8000) out += String.fromCharCode.apply(null, view.subarray(i, i + 0x8000));
  return btoa(out);
}

export function fromBase64(text) {
  const bin = atob(String(text || ''));
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
}

const randomBytes = n => globalThis.crypto.getRandomValues(new Uint8Array(n));

async function pipeBytes(bytes, transform, limit = Infinity) {
  const stream = new Blob([bytes]).stream().pipeThrough(transform);
  const reader = stream.getReader();
  const chunks = [];
  let size = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    size += value.length;
    if (size > limit) { await reader.cancel().catch(() => {}); throw failure('同步内容过大，无法读取。', 'too-large'); }
    chunks.push(value);
  }
  const out = new Uint8Array(size);
  let off = 0;
  for (const c of chunks) { out.set(c, off); off += c.length; }
  return out;
}

const aesKey = raw => subtle().importKey('raw', raw, 'AES-GCM', false, ['encrypt', 'decrypt']);

async function seal(key, plain, aad, flag = 0) {
  const iv = randomBytes(12);
  const header = new Uint8Array([1, flag]);
  const cipher = new Uint8Array(await subtle().encrypt({ name: 'AES-GCM', iv, additionalData: enc.encode(`${aad}|${flag}`) }, key, plain));
  const out = new Uint8Array(2 + 12 + cipher.length);
  out.set(header);
  out.set(iv, 2);
  out.set(cipher, 14);
  return toBase64(out);
}

async function open(key, text, aad) {
  try {
    const bytes = fromBase64(text);
    if (bytes.length < 30 || bytes[0] !== 1) throw new Error('format');
    const flag = bytes[1];
    const plain = await subtle().decrypt({ name: 'AES-GCM', iv: bytes.subarray(2, 14), additionalData: enc.encode(`${aad}|${flag}`) }, key, bytes.subarray(14));
    return { plain: new Uint8Array(plain), flag };
  } catch {
    throw failure('无法读取另一台设备发来的内容。', 'decrypt');
  }
}

export async function encryptSnapshot(rawKey, accountId, context, snapshot) {
  const key = typeof rawKey === 'string' ? await aesKey(fromBase64(rawKey)) : rawKey;
  let bytes = enc.encode(JSON.stringify(snapshot));
  let flag = 0;
  if (typeof CompressionStream === 'function') {
    bytes = await pipeBytes(bytes, new CompressionStream('gzip'));
    flag = 1;
  }
  return seal(key, bytes, `sparkseed-cloud-v2|${accountId}|${context}`, flag);
}

export async function decryptSnapshot(rawKey, accountId, context, text) {
  const key = typeof rawKey === 'string' ? await aesKey(fromBase64(rawKey)) : rawKey;
  const { plain, flag } = await open(key, text, `sparkseed-cloud-v2|${accountId}|${context}`);
  if (flag === 1 && typeof DecompressionStream !== 'function') throw failure('这台设备的系统版本较旧，无法读取同步内容。请更新系统后重试。', 'unsupported');
  let data;
  try {
    const bytes = flag === 1 ? await pipeBytes(plain, new DecompressionStream('gzip'), MAX_PLAIN_BYTES) : plain;
    data = JSON.parse(dec.decode(bytes));
  } catch (err) {
    if (err.code === 'too-large') throw err;
    throw failure('同步内容无法识别。', 'decrypt');
  }
  if (!data || typeof data !== 'object' || Array.isArray(data)) throw failure('同步内容无法识别。', 'decrypt');
  return data;
}

const isObj = v => Boolean(v) && typeof v === 'object' && !Array.isArray(v);
const list = v => (Array.isArray(v) ? v : []);
const map = v => (isObj(v) ? v : {});
const safeKey = k => k !== '__proto__' && k !== 'constructor' && k !== 'prototype';
const entries = v => Object.entries(map(v)).filter(([k]) => safeKey(k));

const ideaKey = syncIdeaKey;
const noteKey = n => syncNote(n)?.key || '';
const paperKey = syncPaperKey;

function unionList(base, extra, keyOf, counter) {
  const out = [];
  const seen = new Set();
  const ids = new Set();
  for (const item of list(base)) {
    const key = keyOf(item);
    if (!key || seen.has(key)) continue;
    seen.add(key);
    if (item.id) ids.add(item.id);
    out.push(item);
  }
  for (const item of list(extra)) {
    const key = keyOf(item);
    if (!key || seen.has(key) || (item.id && ids.has(item.id))) continue;
    seen.add(key);
    if (item.id) ids.add(item.id);
    out.push(item);
    counter.n += 1;
  }
  return out;
}

/** Non-destructive union of two sync snapshots. Paper-linked data follows paper titles. */
export function unionSnapshots(base, extra) {
  const a = map(base);
  const b = map(extra);
  const c = { ideas: { n: 0 }, notes: { n: 0 }, papers: { n: 0 }, translations: { n: 0 }, annotations: { n: 0 } };
  const ideas = unionList(a.ideas, b.ideas, ideaKey, c.ideas);
  const notes = unionList(a.notes, b.notes, noteKey, c.notes);

  const papers = [];
  const byTitle = new Map();
  const usedIds = new Set();
  for (const p of list(a.papers)) {
    const key = paperKey(p);
    if (!key || byTitle.has(key) || !p.id || !safeKey(String(p.id))) continue;
    byTitle.set(key, String(p.id));
    usedIds.add(String(p.id));
    papers.push(p);
  }
  const remap = new Map();
  for (const p of list(b.papers)) {
    const key = paperKey(p);
    if (!key || !p.id || !safeKey(String(p.id))) continue;
    const localId = String(p.id);
    let id = byTitle.get(key);
    if (!id) {
      id = usedIds.has(localId) ? `cloud-${sha256Hex(key).slice(0, 20)}` : localId;
      byTitle.set(key, id);
      usedIds.add(id);
      papers.push(id === localId ? p : { ...p, id });
      c.papers.n += 1;
    }
    remap.set(localId, id);
  }

  const out = { ideas, notes, papers };
  for (const name of PAPER_MAPS) {
    const target = {};
    for (const [id, value] of entries(a[name])) if (usedIds.has(id)) target[id] = value;
    for (const [localId, value] of entries(b[name])) {
      const id = remap.get(localId);
      if (!id) continue;
      const current = target[id];
      if (name === 'paperAnnotations') {
        const merged = [...list(current)];
        const seen = new Set(merged.map(annotationKey));
        for (const item of list(value)) {
          const key = annotationKey(item);
          if (!item || seen.has(key)) continue;
          seen.add(key);
          merged.push(item);
          c.annotations.n += 1;
        }
        if (merged.length) target[id] = merged;
      } else if (name === 'paperNotes') {
        if (!(current?.text || current?.html) && (value?.text || value?.html)) { target[id] = value; c.annotations.n += 1; }
      } else if (name === 'paperBlockTranslations') {
        const pages = { ...map(current) };
        for (const [page, blocks] of entries(value)) {
          const next = { ...map(pages[page]) };
          for (const [blockId, rec] of entries(blocks)) {
            if (!rec?.text || next[blockId]?.text) continue;
            next[blockId] = rec;
            c.translations.n += 1;
          }
          if (Object.keys(next).length) pages[page] = next;
        }
        if (Object.keys(pages).length) target[id] = pages;
      } else {
        const pages = { ...map(current) };
        for (const [page, rec] of entries(value)) {
          if (!rec) continue;
          if (name === 'paperQaChunks') {
            if (pages[page]?.translatedText || (pages[page] && !rec.translatedText)) continue;
          } else {
            if (pages[page]) continue;
            c.translations.n += 1;
          }
          pages[page] = rec;
        }
        if (Object.keys(pages).length) target[id] = pages;
      }
    }
    out[name] = target;
  }
  const added = Object.fromEntries(Object.entries(c).map(([k, v]) => [k, v.n]));
  return { snapshot: out, added };
}

function fingerprint(snapshot) {
  const s = map(snapshot);
  const parts = [
    ...list(s.ideas).map(ideaKey).sort(),
    '\u0001', ...list(s.notes).map(noteKey).sort(),
    '\u0001', ...list(s.papers).map(paperKey).sort(),
  ];
  for (const name of PAPER_MAPS) parts.push('\u0001', name, JSON.stringify(map(s[name])));
  return sha256Hex(parts.join('\u0002'));
}

async function newDeviceKey() {
  const pair = await subtle().generateKey({ name: 'ECDH', namedCurve: 'P-256' }, true, ['deriveBits']);
  return {
    pub: toBase64(await subtle().exportKey('raw', pair.publicKey)),
    priv: toBase64(await subtle().exportKey('pkcs8', pair.privateKey)),
  };
}

async function sharedKey(priv, peerPub, accountId, a, b) {
  try {
    const own = await subtle().importKey('pkcs8', fromBase64(priv), { name: 'ECDH', namedCurve: 'P-256' }, false, ['deriveBits']);
    const peer = await subtle().importKey('raw', fromBase64(peerPub), { name: 'ECDH', namedCurve: 'P-256' }, false, []);
    const bits = await subtle().deriveBits({ name: 'ECDH', public: peer }, own, 256);
    const base = await subtle().importKey('raw', bits, 'HKDF', false, ['deriveKey']);
    const info = ['sparkseed-cloud-v2', accountId, ...[a, b].sort()].join('|');
    return await subtle().deriveKey({ name: 'HKDF', hash: 'SHA-256', salt: enc.encode('sparkseed-cloud-v2'), info: enc.encode(info) },
      base, { name: 'AES-GCM', length: 256 }, false, ['encrypt', 'decrypt']);
  } catch {
    throw failure('无法和另一台设备建立安全连接。', 'bad-key');
  }
}

const emptyCounts = () => ({ ideas: 0, notes: 0, papers: 0, translations: 0, annotations: 0 });
const addCounts = (into, from) => { for (const k of Object.keys(into)) into[k] += Number(from?.[k]) || 0; return into; };

export function createCloudRelay({
  account,
  loadState,
  saveState,
  exportSnapshot,
  importSnapshot,
  onChange,
  autoMs = 60_000,
  retryMs = 3_000,
  now = () => Date.now(),
} = {}) {
  let state = null;
  let loading = null;
  let remote = null;
  let stage = '';
  let syncing = null;
  let error = '';
  let autoTimer = null;
  let autoOn = false;
  let failures = 0;
  let lastNudge = 0;
  let inbox = null;
  let transfer = null;
  let mergeChain = Promise.resolve();
  const keys = new Map();
  const synced = new Map();
  const listeners = new Set();

  const iso = () => new Date(now()).toISOString();

  async function ensure() {
    if (!state) {
      loading ||= (async () => {
        const raw = map(await loadState?.());
        state = {
          sessionId: String(raw.sessionId || ''),
          pub: String(raw.pub || ''),
          priv: String(raw.priv || ''),
          enabled: raw.enabled === true,
          scopes: normalizeScopes(raw.scopes),
          auto: raw.auto !== false,
          lastSyncAt: raw.lastSyncAt || null,
          history: list(raw.history).slice(0, MAX_HISTORY),
          pins: map(raw.pins),
        };
        return state;
      })().finally(() => { loading = null; });
      await loading;
    }
    const session = await account.session();
    if ((session?.sessionId || '') !== state.sessionId) {
      stopInbox();
      transfer?.abort();
      keys.clear();
      synced.clear();
      remote = null;
      error = '';
      state = { ...state, sessionId: session?.sessionId || '', pub: '', priv: '', enabled: false, lastSyncAt: null, history: [], pins: {} };
      await persist();
    }
    state.accountId = session?.accountId || '';
    return state;
  }

  const persist = async () => { const { accountId: _a, ...rest } = state; await saveState?.({ ...rest }); };
  const joined = () => Boolean(state?.sessionId && state.enabled && state.priv);

  function status() {
    const s = state || {};
    return {
      signedIn: Boolean(s.sessionId),
      joined: joined(),
      deviceId: s.sessionId || '',
      scopes: normalizeScopes(s.scopes),
      auto: s.auto !== false,
      lastSyncAt: s.lastSyncAt || null,
      syncing: Boolean(syncing && stage),
      stage,
      error,
      month: remote?.month || null,
      devices: list(remote?.peers).map(({ pub: _p, ...d }) => ({ ...d, self: d.id === s.sessionId })),
      history: list(s.history).map(h => ({ ...h })),
    };
  }

  function changed() {
    const next = status();
    try { onChange?.(next); } catch { /* listeners must not break sync */ }
    for (const cb of listeners) { try { cb(next); } catch { /* ignore */ } }
    return next;
  }

  const setStage = next => { stage = next; changed(); };
  const localSnapshot = async () => filterSnapshot(await exportSnapshot(state.scopes), state.scopes);
  const serial = task => {
    const run = mergeChain.then(task, task);
    mergeChain = run.catch(() => {});
    return run;
  };

  async function keyFor(peerId, pub) {
    if (!safeKey(peerId) || typeof peerId !== 'string' || !peerId) throw failure('无法和另一台设备建立安全连接。', 'bad-key');
    const pinned = Object.hasOwn(state.pins, peerId) ? state.pins[peerId] : '';
    if (pinned && pinned !== pub) throw failure('另一台设备的身份发生了变化，已停止同步。请在账户页退出那台设备后重新登录。', 'bad-key');
    if (!pinned) { state.pins = Object.fromEntries([...Object.entries(state.pins).filter(([k]) => safeKey(k)).slice(-31), [peerId, pub]]); await persist(); }
    const cacheKey = `${peerId}|${pub}`;
    if (keys.size >= 32 && !keys.has(cacheKey)) keys.clear();
    if (!keys.has(cacheKey)) keys.set(cacheKey, await sharedKey(state.priv, pub, state.accountId, state.sessionId, peerId));
    return keys.get(cacheKey);
  }

  async function sealFor(peerId, pub, context, snapshot) {
    const sealed = await encryptSnapshot(await keyFor(peerId, pub), state.accountId, context, snapshot);
    if (sealed.length > MAX_BLOB_CHARS) throw failure('要同步的内容太多，请减少同步内容后再试。', 'too-large');
    return sealed;
  }

  async function openFrom(peerId, pub, context, text) {
    if (typeof text !== 'string' || text.length > MAX_BLOB_CHARS) throw failure('同步内容过大，无法读取。', 'too-large');
    return decryptSnapshot(await keyFor(peerId, pub), state.accountId, context, text);
  }

  async function record(pulled, pushed, quiet) {
    state.lastSyncAt = iso();
    if (!quiet || syncTotal(pulled) || syncTotal(pushed)) {
      state.history = [{ at: state.lastSyncAt, pulled, pushed }, ...state.history].slice(0, MAX_HISTORY);
    }
    await persist();
  }

  async function loadPeers() {
    const sessionId = state.sessionId;
    let next;
    try { next = await account.authed('/v2/relay/peers'); }
    catch (err) {
      if (err.code !== 'relay-off' || state.sessionId !== sessionId || !joined()) throw err;
      next = await account.authed('/v2/relay/key', { method: 'PUT', body: { pub: state.pub } });
    }
    if (state.sessionId === sessionId && joined()) remote = next;
    return next;
  }

  async function refresh() {
    await ensure();
    if (!joined()) return changed();
    await loadPeers();
    if (autoOn) startInbox();
    return changed();
  }

  async function respond(event) {
    const sessionId = state.sessionId;
    try {
      const incoming = await openFrom(event.from, event.pub, `${event.id}|ask`, event.payload);
      const reply = await serial(async () => {
        if (state.sessionId !== sessionId || !joined()) throw failure('云端互联已关闭。', 'cancelled');
        const pulled = addCounts(emptyCounts(), map(await importSnapshot(filterSnapshot(incoming, state.scopes))));
        const local = await localSnapshot();
        const { added } = unionSnapshots(incoming, local);
        await record(pulled, added, true);
        synced.set(event.from, fingerprint(local));
        return { snapshot: local, received: pulled };
      });
      const sealed = await sealFor(event.from, event.pub, `${event.id}|answer`, reply);
      await account.authed(`/v2/relay/reply/${event.id}`, { method: 'POST', text: sealed, timeout: 90_000 });
      changed();
    } catch (err) {
      await account.authed(`/v2/relay/reply/${event.id}`, { method: 'DELETE', timeout: 8_000 }).catch(() => {});
      if (err.code === 'bad-key' || err.code === 'unsupported') { error = err.message; changed(); }
    }
  }

  function startInbox() {
    if (inbox || !joined()) return;
    const ctrl = new AbortController();
    inbox = ctrl;
    void (async () => {
      let misses = 0;
      while (inbox === ctrl) {
        try {
          const { event } = await account.authed('/v2/relay/inbox', { timeout: 60_000, signal: ctrl.signal });
          if (inbox !== ctrl) break;
          misses = 0;
          if (event?.type === 'exchange') await respond(event);
          else if (event?.type === 'presence') {
            const before = new Set(list(remote?.peers).filter(p => p.online).map(p => p.id));
            await refresh().catch(() => {});
            for (const p of list(remote?.peers)) if (p.online && !before.has(p.id)) synced.delete(p.id);
            if (autoOn && state.auto) schedule(Math.min(1_500, autoMs));
          } else if (event?.type === 'closed') {
            // The session may have been revoked from another device.
            await account.authed('/v2/account', { timeout: 8_000 }).catch(() => {});
            await ensure();
            changed();
            if (inbox === ctrl && joined()) { misses += 1; await new Promise(r => { const t = setTimeout(r, retryMs); t.unref?.(); }); continue; }
            break;
          } else if (event?.type === 'replaced') break;
        } catch (err) {
          if (inbox !== ctrl) break;
          if (err.code === 'signed-out' || err.code === 'disabled') { await ensure(); changed(); break; }
          if (err.code === 'relay-off') {
            try { remote = await account.authed('/v2/relay/key', { method: 'PUT', body: { pub: state.pub } }); } catch { /* retry below */ }
          }
          misses += 1;
          await new Promise(r => { const t = setTimeout(r, Math.min(retryMs * 2 ** Math.min(misses, 5), 60_000)); t.unref?.(); });
        }
      }
      if (inbox === ctrl) inbox = null;
    })();
  }

  function stopInbox() {
    const ctrl = inbox;
    inbox = null;
    ctrl?.abort();
  }

  async function runSync(background) {
    const sessionId = state.sessionId;
    const alive = () => { if (state.sessionId !== sessionId || !joined()) throw failure('云端互联已关闭。', 'cancelled'); };
    const view = await loadPeers();
    alive();
    if (autoOn) startInbox();
    const others = list(view.peers).filter(p => p.id !== sessionId);
    const peers = others.filter(p => p.online);
    if (!peers.length) {
      if (background) return null;
      throw failure(others.length ? '其他设备当前不在线。请在那台设备上打开 Sparkseed 后再同步。' : '请在另一台设备上登录同一个账户，并开启云端互联。', 'offline');
    }
    const pulled = emptyCounts();
    const pushed = emptyCounts();
    let done = 0;
    let lastError = null;
    for (const peer of peers) {
      try {
        const local = await serial(localSnapshot);
        if (background && synced.get(peer.id) === fingerprint(local)) continue;
        setStage('pushing');
        const id = randomNonce(16);
        const sealed = await sealFor(peer.id, peer.pub, `${id}|ask`, local);
        alive();
        const res = await account.authed(`/v2/relay/exchange/${peer.id}`, {
          method: 'POST', text: sealed, raw: true, timeout: 110_000, headers: { 'X-Sparkseed-Exchange': id }, signal: transfer?.signal,
        });
        alive();
        setStage('pulling');
        const answer = await openFrom(peer.id, peer.pub, `${id}|answer`, res.text);
        const theirs = map(answer.snapshot);
        setStage('merging');
        await serial(async () => {
          alive();
          addCounts(pulled, map(await importSnapshot(filterSnapshot(theirs, state.scopes))));
          addCounts(pushed, map(answer.received));
          synced.set(peer.id, fingerprint(await localSnapshot()));
        });
        done += 1;
      } catch (err) {
        if (['signed-out', 'disabled', 'cancelled', 'quota'].includes(err.code)) throw err;
        lastError = err;
      }
    }
    if (!done) {
      if (lastError) throw lastError;
      return null;
    }
    alive();
    await record(pulled, pushed, background);
    await loadPeers().catch(() => {});
    return { pulled, pushed, devices: done, syncedAt: state.lastSyncAt };
  }

  async function sync({ background = false } = {}) {
    await ensure();
    if (!state.sessionId) throw failure('请先登录账户。', 'signed-out');
    if (!joined()) throw failure('请先开启云端互联。', 'not-joined');
    if (syncing) {
      await syncing.catch(() => {});
      if (background || syncing) return status();
    }
    if (!background) error = '';
    stage = background ? '' : 'connecting';
    transfer = new AbortController();
    syncing = runSync(background);
    if (!background) changed();
    try {
      const result = await syncing;
      failures = 0;
      if (result) error = '';
      syncing = null;
      transfer = null;
      stage = '';
      return { ...changed(), result };
    } catch (err) {
      syncing = null;
      transfer = null;
      stage = '';
      if (err.code !== 'offline') failures += 1;
      if (!/[\u4e00-\u9fff]/.test(err?.message || '')) err = failure('云端互联没有完成，请稍后重试。', err?.code || '');
      if (joined() && (!background || !['offline', 'timeout', 'peer-failed', 'busy', 'unreachable', 'aborted', 'cancelled', 'rate-limited', 'not-found'].includes(err.code))) error = err.message;
      if (err.code === 'signed-out' || err.code === 'disabled') await ensure();
      changed();
      throw err;
    }
  }

  function schedule(delay) {
    clearTimeout(autoTimer);
    autoTimer = null;
    if (!autoOn) return;
    autoTimer = setTimeout(async () => {
      autoTimer = null;
      try {
        await ensure();
        if (autoOn && joined()) {
          startInbox();
          if (state.auto && !syncing) await sync({ background: true });
        }
        await account.flushUsage?.();
      } catch { /* shown in status; retry later */ }
      schedule(Math.min(autoMs * 2 ** Math.min(failures, 4), 15 * 60_000));
    }, delay);
    autoTimer.unref?.();
  }

  let busy = false;
  async function exclusive(task) {
    if (busy) throw failure('正在处理，请稍候。', 'busy');
    busy = true;
    try { await ensure(); return await task(); } finally { busy = false; }
  }

  const actions = {
    status: async () => { await ensure(); return status(); },
    refresh: () => refresh(),
    enable: () => exclusive(async () => {
      if (!state.sessionId) throw failure('请先登录账户。', 'signed-out');
      if (!state.priv) {
        const key = await newDeviceKey();
        state = { ...state, ...key };
        await persist();
      }
      remote = await account.authed('/v2/relay/key', { method: 'PUT', body: { pub: state.pub } });
      state.enabled = true;
      error = '';
      await persist();
      startInbox();
      changed();
      if (list(remote.peers).some(p => p.id !== state.sessionId && p.online)) await sync({ background: true }).catch(() => {});
      return status();
    }),
    sync: () => sync(),
    disable: () => exclusive(async () => {
      if (!joined()) return status();
      // Keep the device key so peers that already trust this device accept it again.
      state = { ...state, enabled: false };
      stopInbox();
      transfer?.abort();
      if (syncing) await syncing.catch(() => {});
      await mergeChain;
      // Turning off must work offline too; the server stops seeing this device once it is quiet.
      await account.authed('/v2/relay/key', { method: 'DELETE', timeout: 8_000 }).catch(() => {});
      keys.clear();
      synced.clear();
      remote = null;
      error = '';
      await persist();
      return changed();
    }),
    configure: async patch => {
      await ensure();
      const p = map(patch);
      if (p.scopes !== undefined) { state.scopes = normalizeScopes(p.scopes); synced.clear(); }
      if (typeof p.auto === 'boolean') state.auto = p.auto;
      await persist();
      return changed();
    },
  };

  const offAccount = account.subscribe?.(next => {
    if (!state) return;
    const nextId = next.signedIn ? next.account?.sessions?.find(s => s.self)?.id || state.sessionId : '';
    if (nextId !== state.sessionId) void ensure().then(changed).catch(() => {});
  });

  return {
    ...actions,
    call(action, payload) {
      if (!Object.hasOwn(actions, action)) throw failure('不支持的操作。');
      return actions[action](payload);
    },
    subscribe(cb) { listeners.add(cb); return () => listeners.delete(cb); },
    startAuto() {
      autoOn = true;
      void ensure().then(() => { if (autoOn) startInbox(); }).catch(() => {});
      schedule(Math.min(8_000, autoMs));
    },
    stopAuto() { autoOn = false; clearTimeout(autoTimer); autoTimer = null; stopInbox(); },
    nudge() {
      if (!autoOn || syncing || now() - lastNudge < 20_000) return;
      lastNudge = now();
      schedule(1_000);
    },
    dispose() {
      autoOn = false;
      clearTimeout(autoTimer);
      stopInbox();
      transfer?.abort();
      offAccount?.();
      listeners.clear();
    },
  };
}
