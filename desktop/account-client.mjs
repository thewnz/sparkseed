/**
 * Sparkseed account client. Sign-in uses an email verification code.
 * desktop/account-client.mjs and mobile-src/mobile/account-client.mjs are identical copies.
 */
import { sha256Hex } from './sync-core.mjs';

export const ACCOUNT_SERVICE_URL = 'https://47.111.94.122/sparkseed-sync';
export const ACCOUNT_POLICY_VERSION = '2026-12-28.3';

export function serviceError(message, code = '', status = 0) {
  const err = new Error(message);
  err.code = code;
  err.status = status;
  return err;
}

export function normalizeEmail(raw) {
  const email = String(raw || '').trim().toLowerCase();
  if (email.length > 120 || !/^[a-z0-9._%+-]{1,64}@[a-z0-9-]+(?:\.[a-z0-9-]+)*\.[a-z]{2,24}$/.test(email)) throw serviceError('请输入正确的邮箱地址。', 'bad-email');
  return email;
}

const zeroBits = hexText => {
  let bits = 0;
  for (const ch of hexText) {
    const n = parseInt(ch, 16);
    if (n === 0) { bits += 4; continue; }
    return bits + Math.clz32(n) - 28;
  }
  return bits;
};

/** Small proof of work that slows down automated verification requests. */
export async function solveChallenge(challenge, bits) {
  if (!bits) return { challenge, nonce: '0' };
  if (bits > 22) throw serviceError('安全校验暂时不可用，请稍后重试。', 'challenge');
  for (let nonce = 0; ; nonce++) {
    if (zeroBits(sha256Hex(`${challenge}:${nonce}`)) >= bits) return { challenge, nonce: String(nonce) };
    if (nonce % 2000 === 1999) await new Promise(r => setTimeout(r, 0));
  }
}

export function createServiceClient({ baseUrl = ACCOUNT_SERVICE_URL, fetchImpl = (...args) => globalThis.fetch(...args) } = {}) {
  const root = String(baseUrl).replace(/\/+$/, '');
  return async function request(path, { method = 'GET', body, text, headers = {}, timeout = 20_000, token = '', raw = false, signal } = {}) {
    const all = { Accept: raw ? 'text/plain' : 'application/json', ...headers };
    if (token) all.Authorization = `Bearer ${token}`;
    let payload;
    if (text !== undefined) { all['Content-Type'] = 'text/plain'; payload = text; }
    else if (body !== undefined) { all['Content-Type'] = 'application/json'; payload = JSON.stringify(body); }
    const ctrl = new AbortController();
    const abort = () => ctrl.abort();
    signal?.addEventListener('abort', abort, { once: true });
    if (signal?.aborted) ctrl.abort();
    const timer = setTimeout(abort, timeout);
    let res;
    let content;
    try {
      res = await fetchImpl(`${root}${path}`, { method, headers: all, body: payload, signal: ctrl.signal, cache: 'no-store', credentials: 'omit', redirect: 'error' });
      content = await res.text();
    } catch (err) {
      if (signal?.aborted) throw serviceError('已取消。', 'aborted');
      throw serviceError(err?.name === 'AbortError' ? '服务器响应超时，请检查网络后重试。' : '连不上服务器，请检查网络后重试。', 'unreachable');
    } finally {
      clearTimeout(timer);
      signal?.removeEventListener('abort', abort);
    }
    if (raw && res.ok) return { text: content, headers: res.headers };
    let json = {};
    try { json = JSON.parse(content || '{}'); } catch { json = {}; }
    if (!res.ok || !json?.ok) {
      const message = typeof json?.error === 'string' && /[\u4e00-\u9fff]/.test(json.error) ? json.error
        : res.status === 413 ? '要传输的内容太多，请减少同步内容后再试。' : '服务暂时不可用，请稍后重试。';
      throw serviceError(message, json?.code || (res.status === 413 ? 'too-large' : ''), res.status);
    }
    return json;
  };
}

const obj = v => (v && typeof v === 'object' && !Array.isArray(v) ? v : {});

export function createAccountClient({
  baseUrl = ACCOUNT_SERVICE_URL,
  fetchImpl,
  loadState,
  saveState,
  deviceName = 'Sparkseed',
  kind = 'desktop',
  onChange,
  now = () => Date.now(),
} = {}) {
  const request = createServiceClient({ baseUrl, ...(fetchImpl ? { fetchImpl } : {}) });
  let state = null;
  let loading = null;
  let meta = null;
  let usage = null;
  let error = '';
  const listeners = new Set();
  const pending = {};
  let lastFlush = 0;

  const device = () => ({ name: String(typeof deviceName === 'function' ? deviceName() : deviceName).slice(0, 40), kind });

  async function ensure() {
    if (state) return state;
    loading ||= (async () => {
      const raw = obj(await loadState?.());
      const ok = Boolean(raw.token && raw.sessionId && raw.account?.id);
      state = ok ? { token: raw.token, sessionId: raw.sessionId, account: raw.account } : { token: '', sessionId: '', account: null };
      return state;
    })().finally(() => { loading = null; });
    return loading;
  }
  const persist = async () => { await saveState?.({ ...state }); };

  function status() {
    const s = state || {};
    return {
      signedIn: Boolean(s.token),
      account: s.account || null,
      meta,
      usage,
      error,
    };
  }
  function changed() {
    const next = status();
    try { onChange?.(next); } catch { /* listeners must not break the client */ }
    for (const cb of listeners) { try { cb(next); } catch { /* ignore */ } }
    return next;
  }

  async function clear(message = '') {
    state = { token: '', sessionId: '', account: null };
    usage = null;
    for (const k of Object.keys(pending)) delete pending[k];
    error = message;
    await persist();
    return changed();
  }

  async function authed(path, options = {}) {
    await ensure();
    if (!state.token) throw serviceError('请先登录账户。', 'signed-out', 401);
    const token = state.token;
    try { return await request(path, { ...options, token }); }
    catch (err) {
      if ((err.code === 'signed-out' || err.code === 'disabled') && state.token === token) await clear(err.message);
      throw err;
    }
  }

  async function loadMeta() {
    const res = await request('/v2/meta', { timeout: 10_000 });
    meta = {
      policyVersion: res.policyVersion, operator: res.operator || null,
      methods: { email: res.methods?.email === true },
      emailProvider: res.emailProvider || '', registration: res.registration !== false,
      outdated: res.policyVersion !== ACCOUNT_POLICY_VERSION,
    };
    return meta;
  }

  function consent(payload) {
    const p = obj(payload);
    if (p.consent !== true) throw serviceError('请先阅读并同意用户协议和隐私政策。', 'consent');
    if (p.adult !== true) throw serviceError('请确认你已年满 14 周岁。', 'age');
    return { consent: ACCOUNT_POLICY_VERSION, adult: true };
  }

  async function pow() {
    const { challenge, bits } = await request('/v2/auth/challenge', { timeout: 10_000 });
    return solveChallenge(challenge, Number(bits) || 0);
  }

  async function adopt(res) {
    if (!res.token || !res.sessionId || !res.account?.id) throw serviceError('登录没有完成，请重试。');
    state = { token: res.token, sessionId: res.sessionId, account: res.account };
    error = '';
    usage = null;
    await persist();
    return { ...changed(), created: res.created === true };
  }

  async function setAccount(account) {
    if (account && state.token) { state = { ...state, account }; await persist(); }
    return changed();
  }

  let busy = false;
  const exclusive = task => async payload => {
    if (busy) throw serviceError('正在处理，请稍候。', 'busy');
    busy = true;
    try { await ensure(); return await task(obj(payload), payload); } finally { busy = false; }
  };

  const codeOf = (value, label = '验证码') => {
    const code = String(value || '').trim();
    if (!/^\d{6}$/.test(code)) throw serviceError(`请输入 6 位${label}。`, 'bad-code');
    return code;
  };
  const sentCode = res => ({ ...status(), resendAfter: res.resendAfter || 60 });

  const actions = {
    status: async () => { await ensure(); return status(); },
    refresh: async () => {
      await ensure();
      const token = state.token;
      if (!token) {
        await loadMeta();
        return changed();
      }
      const metaLoad = loadMeta().catch(() => {});
      const usageLoad = authed('/v2/account/usage').then(r => r.usage, () => null);
      const res = await authed('/v2/account');
      const [, next] = await Promise.all([metaLoad, usageLoad]);
      if (state.token === token) {
        state = { ...state, account: res.account };
        await persist();
        if (state.token === token) usage = next || usage;
      }
      return changed();
    },
    sendCode: exclusive(async p => {
      const agreed = consent(p);
      const email = normalizeEmail(p.email);
      return sentCode(await request('/v2/auth/email/code', { method: 'POST', body: { ...agreed, email, pow: await pow() }, timeout: 40_000 }));
    }),
    loginEmail: exclusive(async p => {
      const agreed = consent(p);
      const email = normalizeEmail(p.email);
      const code = codeOf(p.code);
      return adopt(await request('/v2/auth/email/login', { method: 'POST', body: { ...agreed, email, code, device: device() } }));
    }),
    sendVerifyCode: exclusive(async () => sentCode(await authed('/v2/account/verify', { method: 'POST', body: { pow: await pow() }, timeout: 40_000 }))),
    sendBindCode: exclusive(async p => {
      const email = normalizeEmail(p.email);
      return sentCode(await authed('/v2/account/email/code', { method: 'POST', body: { email, pow: await pow() }, timeout: 40_000 }));
    }),
    bindEmail: exclusive(async p => {
      const body = { email: normalizeEmail(p.email), code: codeOf(p.code, '新邮箱验证码'), currentCode: codeOf(p.currentCode, '当前邮箱验证码') };
      return setAccount((await authed('/v2/account/email', { method: 'PUT', body })).account);
    }),
    update: exclusive(async p => {
      const body = {};
      if (p.nickname !== undefined) body.nickname = String(p.nickname).trim();
      if (typeof p.featureStats === 'boolean') body.featureStats = p.featureStats;
      const res = await authed('/v2/account', { method: 'PUT', body });
      if (body.featureStats === false) { for (const k of Object.keys(pending)) delete pending[k]; usage = (await authed('/v2/account/usage').catch(() => null))?.usage || usage; }
      return setAccount(res.account);
    }),
    revoke: exclusive(async (_, id) => {
      const target = id === 'others' ? 'others' : String(id || '');
      if (target !== 'others' && !/^[a-f0-9]{32}$/.test(target)) throw serviceError('无法退出这台设备。');
      return setAccount((await authed(`/v2/account/sessions/${target}`, { method: 'DELETE' })).account);
    }),
    exportData: exclusive(async () => ({ ...status(), data: (await authed('/v2/account/export')).data })),
    logout: exclusive(async () => {
      if (state.token) await request('/v2/account/logout', { method: 'POST', body: {}, token: state.token, timeout: 8_000 }).catch(() => {});
      return clear();
    }),
    deleteAccount: exclusive(async p => {
      await authed('/v2/account/delete', { method: 'POST', body: { confirm: true, code: String(p.code || '').trim() } });
      return clear();
    }),
    dismissError: async () => { error = ''; return changed(); },
  };

  return {
    ...actions,
    call(action, payload) {
      if (!Object.hasOwn(actions, action)) throw serviceError('不支持的操作。');
      return actions[action](payload);
    },
    subscribe(cb) { listeners.add(cb); return () => listeners.delete(cb); },
    /** Used by the cloud relay; never exposed to the renderer. */
    async session() {
      await ensure();
      return state.token ? { accountId: state.account.id, sessionId: state.sessionId } : null;
    },
    authed,
    track(feature, count = 1) {
      if (!state?.account?.featureStats) return;
      pending[feature] = (pending[feature] || 0) + count;
    },
    async flushUsage() {
      await ensure();
      const features = { ...pending };
      if (!state.account?.featureStats || !Object.keys(features).length || now() - lastFlush < 15 * 60_000) return;
      lastFlush = now();
      for (const k of Object.keys(features)) delete pending[k];
      const token = state.token;
      await authed('/v2/account/usage', { method: 'POST', body: { features } }).catch(() => {
        if (state.token !== token || !state.account?.featureStats) return;
        for (const [k, v] of Object.entries(features)) pending[k] = (pending[k] || 0) + v;
      });
    },
    dispose() { listeners.clear(); },
  };
}
