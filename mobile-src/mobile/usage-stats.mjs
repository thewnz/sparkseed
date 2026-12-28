/**
 * Anonymous usage counters. Only counts, the platform and the app version leave the device.
 * desktop/usage-stats.mjs and mobile-src/mobile/usage-stats.mjs are identical copies.
 */
import { ACCOUNT_SERVICE_URL, createServiceClient } from './account-client.mjs';
import { sha256Hex } from './sync-core.mjs';

export const USAGE_METRICS = [
  'launches', 'ideas', 'notes', 'papers', 'translatedPapers', 'translations',
  'searches', 'questions', 'agent', 'studio', 'latex', 'lanSyncs',
];
const ACCOUNT_FEATURES = { ideas: 'ideas', notes: 'notes', papers: 'papers', translations: 'translations', agent: 'agent' };
const MAX_SEEN = 4000;
const obj = v => (v && typeof v === 'object' && !Array.isArray(v) ? v : {});
const randomId = () => [...crypto.getRandomValues(new Uint8Array(16))].map(b => b.toString(16).padStart(2, '0')).join('');
const counts = raw => Object.fromEntries(USAGE_METRICS.filter(k => Number(obj(raw)[k]) > 0).map(k => [k, Math.floor(Number(raw[k]))]));

export function createUsageStats({
  baseUrl = ACCOUNT_SERVICE_URL,
  fetchImpl,
  loadState,
  saveState,
  platform = 'web',
  version = '',
  account,
  intervalMs = 30 * 60_000,
  saveDelayMs = 2_000,
  live = true,
  now = () => Date.now(),
} = {}) {
  const request = createServiceClient({ baseUrl, ...(fetchImpl ? { fetchImpl } : {}) });
  let state = null;
  let loading = null;
  let seen = new Set();
  let saveTimer = null;
  let timer = null;
  let sending = null;
  const listeners = new Set();

  function ensure() {
    if (state) return Promise.resolve(state);
    loading ||= (async () => {
      const raw = obj(await loadState?.());
      state = {
        enabled: raw.enabled !== false,
        noticed: raw.noticed === true,
        shown: raw.shown === true || raw.noticed === true,
        id: /^[a-f0-9]{32}$/.test(raw.id || '') ? raw.id : '',
        seq: Number.isSafeInteger(raw.seq) ? raw.seq : 0,
        pending: counts(raw.pending),
        inflight: raw.inflight?.seq ? { seq: raw.inflight.seq, metrics: counts(raw.inflight.metrics) } : null,
        forget: Array.isArray(raw.forget) ? raw.forget.filter(id => /^[a-f0-9]{32}$/.test(id)).slice(-5) : [],
        sentAt: Number(raw.sentAt) || 0,
      };
      seen = new Set(Array.isArray(raw.seen) ? raw.seen.slice(-MAX_SEEN) : []);
      return state;
    })().finally(() => { loading = null; });
    return loading;
  }

  async function persist() {
    clearTimeout(saveTimer);
    saveTimer = null;
    if (state) await saveState?.({ ...state, seen: [...seen] });
  }
  function persistSoon() {
    if (saveTimer) return;
    saveTimer = setTimeout(() => { void persist().catch(() => {}); }, saveDelayMs);
    saveTimer.unref?.();
  }

  const view = () => ({ enabled: state.enabled, noticed: state.noticed || !live });
  function changed() {
    const next = view();
    for (const cb of listeners) { try { cb(next); } catch { /* ignore */ } }
    return next;
  }

  function add(metric, n = 1) {
    if (!state.enabled || !USAGE_METRICS.includes(metric) || !(n > 0)) return;
    state.pending[metric] = Math.min(500, (state.pending[metric] || 0) + Math.floor(n));
    persistSoon();
  }

  async function send() {
    await ensure();
    if (!live) return false;
    while (state.forget.length) {
      await request('/v2/stats/forget', { method: 'POST', body: { id: state.forget[0] }, timeout: 10_000 });
      state.forget.shift();
      await persist();
    }
    if (!state.enabled || !state.shown) return false;
    if (!state.id) state.id = randomId();
    const id = state.id;
    // A retried batch goes first; counts gathered meanwhile follow in a second batch.
    for (let round = 0; round < 2; round++) {
      if (state.id !== id || (round && !Object.keys(state.pending).length)) break;
      if (!state.inflight) {
        state.seq += 1;
        state.inflight = { seq: state.seq, metrics: state.pending };
        state.pending = {};
        await persist();
        if (state.id !== id) break;
      }
      const batch = state.inflight;
      await request('/v2/stats', { method: 'POST', body: { id, seq: batch.seq, platform, version, metrics: batch.metrics }, timeout: 10_000 });
      if (state.id === id && state.inflight === batch) {
        state.inflight = null;
        state.sentAt = now();
        await persist();
      }
    }
    return true;
  }

  const flush = () => {
    sending ||= send().catch(() => false).finally(() => { sending = null; });
    return sending;
  };

  const actions = {
    status: async () => { await ensure(); return view(); },
    shown: async () => {
      await ensure();
      if (!state.shown) {
        state.shown = true;
        await persist();
        const later = setTimeout(() => { if (timer) void flush(); }, 60_000);
        later.unref?.();
      }
      return view();
    },
    acknowledge: async () => {
      await ensure();
      state.noticed = state.shown = true;
      await persist();
      void flush();
      return changed();
    },
    setEnabled: async enabled => {
      await ensure();
      const next = enabled === true;
      state.noticed = state.shown = true;
      if (!next) {
        if (state.id) state.forget.push(state.id);
        Object.assign(state, { enabled: false, id: '', seq: 0, pending: {}, inflight: null, sentAt: 0 });
        seen.clear();
      } else state.enabled = true;
      await persist();
      void (sending || Promise.resolve()).then(flush);
      return changed();
    },
  };

  return {
    call(action, payload) {
      if (!Object.hasOwn(actions, action)) throw new Error('不支持的操作。');
      return actions[action](payload);
    },
    subscribe(cb) { listeners.add(cb); return () => listeners.delete(cb); },
    track(metric, n = 1) {
      if (!(n > 0)) return;
      if (ACCOUNT_FEATURES[metric]) account?.track?.(ACCOUNT_FEATURES[metric], n);
      void ensure().then(() => add(metric, n)).catch(() => {});
    },
    /** Counts each paper once per install. The paper id never leaves the device. */
    translated(paperId) {
      if (!paperId) return;
      account?.track?.('translations');
      void ensure().then(() => {
        if (!state.enabled) return;
        add('translations');
        const key = sha256Hex(`paper|${paperId}`).slice(0, 16);
        if (seen.has(key)) return;
        seen.add(key);
        if (seen.size > MAX_SEEN) seen.delete(seen.values().next().value);
        add('translatedPapers');
      }).catch(() => {});
    },
    flush,
    /** Sends early when the app goes to the background, at most every few minutes. */
    flushIfDue() {
      if (state && now() - state.sentAt < 10 * 60_000) return Promise.resolve(false);
      return flush();
    },
    start(delayMs = 8_000) {
      if (timer || !live) return;
      const tick = () => {
        void flush();
        timer = setTimeout(tick, intervalMs);
        timer.unref?.();
      };
      timer = setTimeout(tick, delayMs);
      timer.unref?.();
    },
    stop() { clearTimeout(timer); timer = null; },
    async dispose() {
      clearTimeout(timer);
      timer = null;
      listeners.clear();
      if (saveTimer) await persist().catch(() => {});
    },
  };
}
