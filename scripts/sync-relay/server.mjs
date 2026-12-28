// Sparkseed account service and cloud relay. Runs behind nginx on localhost.
// Only account records and usage counters are persisted. Research content is
// forwarded between devices of the same account in memory and is never written to disk.
import { createCipheriv, createDecipheriv, createHash, createHmac, randomBytes, randomInt, timingSafeEqual } from 'node:crypto';
import { appendFileSync, existsSync, mkdirSync, readdirSync, readFileSync, renameSync, rmSync, writeFileSync } from 'node:fs';
import http from 'node:http';
import { join, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { createEmailProvider } from './providers.mjs';
import { createStatsStore } from './stats.mjs';

export const POLICY_VERSION = '2026-12-28.3';
export const FEATURES = ['ideas', 'notes', 'papers', 'translations', 'agent'];
const ID = /^[a-f0-9]{32}$/;
const PUB = /^[A-Za-z0-9+/]{86,90}={0,2}$/;
export const EMAIL = /^[a-z0-9._%+-]{1,64}@[a-z0-9-]+(?:\.[a-z0-9-]+)*\.[a-z]{2,24}$/;
const KINDS = new Set(['desktop', 'mobile']);
const DAY = 24 * 60 * 60_000;

const sha = value => createHash('sha256').update(String(value)).digest('hex');
const same = (a, b) => {
  if (typeof a !== 'string' || typeof b !== 'string' || !a || a.length !== b.length) return false;
  const x = Buffer.from(a);
  const y = Buffer.from(b);
  return x.length === y.length && timingSafeEqual(x, y);
};
const clean = (value, max = 40) => String(value ?? '').replace(/[\u0000-\u001f\u007f<>]/g, '').trim().slice(0, max);
const hex = n => randomBytes(n).toString('hex');
// Usage days follow China Standard Time.
const dayOf = ms => new Date(ms + 8 * 3600_000).toISOString().slice(0, 10);

class RelayError extends Error {
  constructor(status, code, message) { super(message); this.status = status; this.code = code; }
}
const fail = (status, code, message) => { throw new RelayError(status, code, message); };

function limiter(limit, windowMs, now) {
  const hits = new Map();
  return key => {
    const t = now();
    if (hits.size > 8192) {
      for (const [k, v] of hits) if (t - v.start > windowMs) hits.delete(k);
      if (hits.size > 8192) hits.clear();
    }
    const entry = hits.get(key);
    if (!entry || t - entry.start > windowMs) { hits.set(key, { start: t, count: 1 }); return true; }
    entry.count += 1;
    return entry.count <= limit;
  };
}

function readBody(req, limit) {
  return new Promise((ok, no) => {
    const declared = Number(req.headers['content-length'] || 0);
    if (declared > limit) { req.resume(); no(new RelayError(413, 'too-large', '要传输的内容太多，请减少同步内容后再试。')); return; }
    const chunks = [];
    let size = 0;
    req.on('data', chunk => {
      size += chunk.length;
      if (size > limit) { chunks.length = 0; no(new RelayError(413, 'too-large', '要传输的内容太多，请减少同步内容后再试。')); req.resume(); return; }
      chunks.push(chunk);
    });
    req.on('end', () => { if (size <= limit) ok(Buffer.concat(chunks)); });
    req.on('aborted', () => no(new RelayError(400, 'aborted', '传输中断，请重试。')));
    req.on('error', no);
  });
}

async function readJson(req, limit = 8192) {
  const raw = await readBody(req, limit);
  try {
    const body = JSON.parse(raw.toString('utf8') || '{}');
    if (!body || typeof body !== 'object' || Array.isArray(body)) throw new Error('shape');
    return body;
  } catch { fail(400, 'bad-request', '请求无法识别，请重试。'); }
}

function deviceFrom(body) {
  return { name: clean(body?.name) || '未命名设备', kind: KINDS.has(body?.kind) ? body.kind : 'mobile' };
}

export function leadingZeroBits(buffer) {
  let bits = 0;
  for (const byte of buffer) {
    if (byte === 0) { bits += 8; continue; }
    return bits + Math.clz32(byte) - 24;
  }
  return bits;
}

export function createSyncRelay({
  stateDir,
  mode = 'open',
  config = {},
  email = createEmailProvider(config.email),
  now = () => Date.now(),
  maxBlobBytes = 20 * 1024 * 1024,
  maxInflightBytes = 120 * 1024 * 1024,
  maxTransfers = 6,
  maxAccounts = 20_000,
  maxSessions = 8,
  sessionTtlMs = 60 * DAY,
  otpResendMs = 60_000,
  otpPerEmailDay = 10,
  // Campus networks often share one address, so the per-IP allowance is generous.
  otpPerIpHour = 40,
  emailDailyCap = Number(config.emailDailyCap) || 200,
  emailTtlMs = 10 * 60_000,
  statsNewPerIpDay = 30,
  powBits = 12,
  inboxWaitMs = 25_000,
  exchangeTimeoutMs = 90_000,
  presenceGraceMs = 20_000,
  monthlyBytes = Number(config.monthlyBytes) || 2 * 1024 * 1024 * 1024,
  usageDays = 90,
  logDays = 183,
  flushMs = 2_000,
} = {}) {
  mkdirSync(stateDir, { recursive: true });
  const dbFile = join(stateDir, 'accounts.json');
  const keyFile = join(stateDir, 'secret.key');
  const logDir = join(stateDir, 'security-log');
  mkdirSync(logDir, { recursive: true });
  if (!existsSync(keyFile)) writeFileSync(keyFile, hex(32), { mode: 0o600, flag: 'wx' });
  const master = Buffer.from(readFileSync(keyFile, 'utf8').trim(), 'hex');
  const derive = label => createHmac('sha256', master).update(label).digest();
  const lookupKey = derive('lookup');
  const sealKey = derive('seal');
  const lookup = (kind, value) => createHmac('sha256', lookupKey).update(`${kind}|${value}`).digest('hex');
  const sealText = text => {
    const iv = randomBytes(12);
    const c = createCipheriv('aes-256-gcm', sealKey, iv);
    const body = Buffer.concat([c.update(text, 'utf8'), c.final()]);
    return Buffer.concat([iv, c.getAuthTag(), body]).toString('base64');
  };
  const openText = sealed => {
    const raw = Buffer.from(sealed, 'base64');
    const d = createDecipheriv('aes-256-gcm', sealKey, raw.subarray(0, 12));
    d.setAuthTag(raw.subarray(12, 28));
    return Buffer.concat([d.update(raw.subarray(28)), d.final()]).toString('utf8');
  };

  const operator = { name: clean(config.operator?.name, 60), contact: clean(config.operator?.contact, 80) };
  // Sign-up stays off until the operator identity required by the privacy notice is configured.
  const ready = Boolean(operator.name && operator.contact);
  const emailOn = ready && Boolean(email);

  const accounts = new Map();
  const byEmail = new Map();
  const sessions = new Map();
  const index = account => {
    accounts.set(account.id, account);
    if (account.email) byEmail.set(account.email.id, account);
    for (const s of account.sessions) sessions.set(s.id, { account, session: s });
  };
  if (existsSync(dbFile)) for (const account of JSON.parse(readFileSync(dbFile, 'utf8')).accounts) index(account);

  const stats = createStatsStore({ stateDir, now, hash: id => lookup('install', id).slice(0, 32) });
  const controlFile = join(stateDir, 'control.json');
  const control = existsSync(controlFile) ? JSON.parse(readFileSync(controlFile, 'utf8')) : {};
  if (['open', 'closed', 'off'].includes(control.mode)) mode = control.mode;
  if (Number(control.monthlyBytes) > 0) monthlyBytes = Number(control.monthlyBytes);
  let statsOn = control.stats !== false;

  let dirty = false;
  let flushTimer = null;
  const flush = () => {
    clearTimeout(flushTimer);
    flushTimer = null;
    stats.flush();
    if (!dirty) return;
    dirty = false;
    const tmp = `${dbFile}.tmp`;
    writeFileSync(tmp, JSON.stringify({ version: 2, accounts: [...accounts.values()] }), { mode: 0o600 });
    renameSync(tmp, dbFile);
  };
  const save = (soon = false) => {
    dirty = true;
    if (soon || flushMs <= 0) { flush(); return; }
    if (!flushTimer) { flushTimer = setTimeout(() => { try { flush(); } catch { dirty = true; } }, flushMs); flushTimer.unref(); }
  };

  const audit = (event, accountId, ip) => {
    const t = now();
    try { appendFileSync(join(logDir, `${dayOf(t).slice(0, 7)}.jsonl`), `${JSON.stringify({ at: new Date(t).toISOString(), event, account: accountId || '', ip })}\n`, { mode: 0o600 }); }
    catch { /* logging must not break requests */ }
  };

  const usageToday = account => {
    const day = dayOf(now());
    account.usage ||= {};
    account.usage[day] ||= { logins: 0, syncs: 0, bytes: 0, features: {} };
    return account.usage[day];
  };
  const limitOf = account => Number(account.quota) || monthlyBytes;
  const monthBytes = account => {
    const month = dayOf(now()).slice(0, 7);
    return Object.entries(account.usage || {}).reduce((sum, [day, u]) => sum + (day.startsWith(month) ? u.bytes || 0 : 0), 0);
  };

  // In-memory relay state.
  const live = new Map();
  const exchanges = new Map();
  let inflight = 0;
  const otps = new Map();
  const challenges = new Map();

  const liveOf = id => {
    let entry = live.get(id);
    if (!entry) { entry = { waiter: null, queue: [], seen: 0 }; live.set(id, entry); }
    return entry;
  };
  const online = id => {
    const entry = live.get(id);
    if (!entry) return false;
    if (entry.waiter || now() - entry.seen < presenceGraceMs) return true;
    for (const ex of exchanges.values()) if (ex.to === id) return true;
    return false;
  };
  const wake = (id, event) => {
    const entry = liveOf(id);
    if (entry.waiter) { const w = entry.waiter; entry.waiter = null; w(event); return; }
    if (event.type === 'presence' && entry.queue.some(e => e.type === 'presence')) return;
    entry.queue.push(event);
  };
  const presence = account => {
    for (const s of account.sessions) if (s.pub && online(s.id)) wake(s.id, { type: 'presence' });
  };
  const finishExchange = (ex, err, reply) => {
    if (!exchanges.delete(ex.id)) return;
    clearTimeout(ex.timer);
    inflight -= ex.size;
    const entry = live.get(ex.to);
    if (entry) entry.queue = entry.queue.filter(e => e.id !== ex.id);
    if (err) ex.no(err); else ex.ok(reply);
  };
  const dropLive = id => {
    const entry = live.get(id);
    if (entry?.waiter) entry.waiter({ type: 'closed' });
    live.delete(id);
    for (const ex of [...exchanges.values()]) if (ex.to === id || ex.from === id) finishExchange(ex, new RelayError(410, 'offline', '另一台设备已离线。'));
  };
  const removeSession = (account, session) => {
    account.sessions = account.sessions.filter(s => s !== session);
    sessions.delete(session.id);
    dropLive(session.id);
    presence(account);
  };

  const sweep = () => {
    const t = now();
    for (const [k, v] of otps) if (t > v.expiresAt) otps.delete(k);
    for (const [k, v] of challenges) if (t > v) challenges.delete(k);
    const cutoff = dayOf(t - usageDays * DAY);
    for (const account of accounts.values()) {
      for (const s of [...account.sessions]) if (t - s.lastSeenAt > sessionTtlMs) { removeSession(account, s); save(); }
      for (const day of Object.keys(account.usage || {})) if (day < cutoff) { delete account.usage[day]; save(); }
    }
    stats.sweep();
    const logCutoff = dayOf(t - logDays * DAY).slice(0, 7);
    for (const name of readdirSync(logDir)) if (/^\d{4}-\d{2}\.jsonl$/.test(name) && name.slice(0, 7) < logCutoff) rmSync(join(logDir, name), { force: true });
  };
  sweep();
  const sweeper = setInterval(sweep, 60_000);
  sweeper.unref();

  const ipLimit = limiter(120, 60_000, now);
  const authFail = limiter(30, 60_000, now);
  const sessionLimit = limiter(300, 60_000, now);
  const otpIp = limiter(otpPerIpHour, 3600_000, now);
  const otpEmail = limiter(otpPerEmailDay, DAY, now);
  const verifyIp = limiter(60, 60_000, now);
  const featureLimit = limiter(6, 3600_000, now);
  const statsIp = limiter(120, 3600_000, now);
  const statsNew = limiter(statsNewPerIpDay, DAY, now);
  const statsId = limiter(12, 3600_000, now);

  const cors = {
    'Access-Control-Allow-Origin': '*',
    'Access-Control-Allow-Methods': 'GET, POST, PUT, DELETE, OPTIONS',
    'Access-Control-Allow-Headers': 'Accept, Content-Type, Authorization, X-Sparkseed-Exchange',
    'Access-Control-Expose-Headers': 'X-Sparkseed-Exchange',
    'Access-Control-Max-Age': '86400',
    'Cache-Control': 'no-store',
    'X-Content-Type-Options': 'nosniff',
  };
  const send = (res, status, body, extra = {}) => {
    const text = JSON.stringify(body);
    res.writeHead(status, { ...cors, 'Content-Type': 'application/json; charset=utf-8', 'Content-Length': Buffer.byteLength(text), ...extra });
    res.end(text);
  };
  const sessionView = (s, self) => ({
    id: s.id, name: s.name, kind: s.kind, createdAt: new Date(s.createdAt).toISOString(), lastSeenAt: new Date(s.lastSeenAt).toISOString(),
    self: s.id === self, online: s.id === self || online(s.id), syncing: Boolean(s.pub),
  });
  const accountView = (account, self) => ({
    id: account.id,
    nickname: account.nickname,
    email: account.email ? account.email.mask : '',
    createdAt: new Date(account.createdAt).toISOString(),
    policyVersion: account.consent?.version || '',
    featureStats: account.featureStats === true,
    sessions: account.sessions.map(s => sessionView(s, self)),
  });
  const usageView = account => {
    const days = [];
    const total = { logins: 0, syncs: 0, bytes: 0, activeDays: 0, features: {} };
    for (let i = 29; i >= 0; i--) {
      const day = dayOf(now() - i * DAY);
      const u = account.usage?.[day];
      days.push({ day, syncs: u?.syncs || 0, bytes: u?.bytes || 0, active: Boolean(u) });
      if (!u) continue;
      total.activeDays += 1;
      total.logins += u.logins || 0;
      total.syncs += u.syncs || 0;
      total.bytes += u.bytes || 0;
      for (const [k, v] of Object.entries(u.features || {})) total.features[k] = (total.features[k] || 0) + v;
    }
    return { days, total, month: { bytes: monthBytes(account), limit: limitOf(account) } };
  };

  function authenticate(req, ip) {
    const [id, token] = String(req.headers.authorization || '').replace(/^Bearer\s+/i, '').split('.');
    const found = ID.test(id || '') ? sessions.get(id) : null;
    if (!found || !token || !same(found.session.tokenHash, sha(token)) || now() - found.session.lastSeenAt > sessionTtlMs) {
      if (!authFail(ip)) fail(429, 'rate-limited', '操作太频繁，请等一分钟再试。');
      fail(401, 'signed-out', '登录已失效，请重新登录。');
    }
    if (!sessionLimit(id)) fail(429, 'rate-limited', '操作太频繁，请等一分钟再试。');
    if (found.account.disabled) fail(403, 'disabled', '这个账户已被暂停使用，如有疑问请联系运营者。');
    const t = now();
    if (t - found.session.lastSeenAt > 60_000 || !found.account.usage?.[dayOf(t)]) {
      found.session.lastSeenAt = t;
      usageToday(found.account);
      save();
    }
    return found;
  }

  function requireConsent(body) {
    if (body.consent !== POLICY_VERSION) fail(400, 'consent', '请先阅读并同意用户协议和隐私政策。');
    if (body.adult !== true) fail(400, 'age', '请确认你已年满 14 周岁。');
  }

  function createAccount(fields) {
    if (mode !== 'open') fail(403, 'closed', '暂时不开放新用户注册。');
    if (accounts.size >= maxAccounts) fail(503, 'full', '注册名额暂时已满，请稍后再试。');
    const account = { id: hex(16), nickname: '研究者', createdAt: now(), email: null, consent: null, featureStats: false, sessions: [], usage: {}, ...fields };
    index(account);
    return account;
  }

  function signIn(account, device, ip, created) {
    if (account.disabled) fail(403, 'disabled', '这个账户已被暂停使用，如有疑问请联系运营者。');
    account.consent = { version: POLICY_VERSION, at: now() };
    while (account.sessions.length >= maxSessions) {
      const oldest = [...account.sessions].sort((a, b) => a.lastSeenAt - b.lastSeenAt)[0];
      removeSession(account, oldest);
    }
    const token = hex(32);
    const session = { id: hex(16), tokenHash: sha(token), ...device, createdAt: now(), lastSeenAt: now(), pub: '' };
    account.sessions.push(session);
    sessions.set(session.id, { account, session });
    usageToday(account).logins += 1;
    save(true);
    audit(created ? 'register' : 'login', account.id, ip);
    return { ok: true, created, token: `${session.id}.${token}`, sessionId: session.id, account: accountView(account, session.id) };
  }

  const sent = { day: '', count: 0 };
  const normalizeEmail = value => {
    const address = String(value || '').trim().toLowerCase();
    if (address.length > 120 || !EMAIL.test(address)) fail(400, 'bad-email', '请输入正确的邮箱地址。');
    return address;
  };
  const maskEmail = address => {
    const [name, domain] = address.split('@');
    return `${name.slice(0, name.length > 2 ? 2 : 1)}***@${domain}`;
  };
  const emailId = address => lookup('email', address);
  const recordOf = address => ({ id: emailId(address), sealed: sealText(address), mask: maskEmail(address) });
  const otpKey = (address, purpose, owner) => `${purpose}|${owner}|${emailId(address)}`;
  const currentEmail = account => {
    if (!account.email) fail(400, 'no-email', '这个账户没有可以接收验证码的邮箱。');
    return openText(account.email.sealed);
  };

  function checkPow(pow) {
    if (powBits <= 0) return;
    const challenge = String(pow?.challenge || '');
    const nonce = String(pow?.nonce || '');
    const expires = challenges.get(challenge);
    if (!expires || now() > expires || !/^\d{1,12}$/.test(nonce)) fail(400, 'challenge', '安全校验已过期，请重试。');
    challenges.delete(challenge);
    if (leadingZeroBits(createHash('sha256').update(`${challenge}:${nonce}`).digest()) < powBits) fail(400, 'challenge', '安全校验没有通过，请重试。');
  }

  async function sendOtp(address, purpose, ip, owner = '') {
    if (!emailOn) fail(503, 'unavailable', '邮箱登录暂未开放。');
    const key = otpKey(address, purpose, owner);
    const previous = otps.get(key);
    if (previous && now() - previous.sentAt < otpResendMs) fail(429, 'rate-limited', '验证码刚刚发过，请一分钟后再试。');
    const day = dayOf(now());
    if (sent.day !== day) { sent.day = day; sent.count = 0; }
    if (sent.count >= emailDailyCap) fail(503, 'busy', '今天的邮件发送量已达上限，请明天再试。');
    if (!otpIp(ip)) fail(429, 'rate-limited', '发送验证码太频繁，请一小时后再试。');
    if (!otpEmail(emailId(address))) fail(429, 'rate-limited', '这个邮箱今天获取验证码的次数太多，请明天再试。');
    const code = String(randomInt(0, 1_000_000)).padStart(6, '0');
    const entry = { hash: sha(`${key}|${code}`), sentAt: now(), expiresAt: now() + emailTtlMs, tries: 0 };
    otps.set(key, entry);
    sent.count += 1;
    try { await email.send(address, code, purpose); }
    catch (err) {
      if (otps.get(key) === entry) {
        if (previous && now() <= previous.expiresAt) otps.set(key, previous); else otps.delete(key);
      }
      if (sent.day === day) sent.count -= 1;
      console.error('email error', err?.stage || '', err?.providerCode || err?.name || 'unknown');
      if (err?.stage === 'recipient' && /^5/.test(err.providerCode || '')) fail(400, 'bad-email', '这个邮箱无法接收邮件，请检查地址是否正确。');
      fail(502, 'email-failed', '验证码没有发出去，请稍后再试。');
    }
    return { ok: true, resendAfter: Math.round(otpResendMs / 1000) };
  }

  function checkOtp(address, purpose, code, ip, owner = '', label = '验证码') {
    if (!verifyIp(ip)) fail(429, 'rate-limited', '尝试次数太多，请等一分钟再试。');
    const key = otpKey(address, purpose, owner);
    const entry = otps.get(key);
    if (!entry || now() > entry.expiresAt) { otps.delete(key); fail(400, 'bad-code', `${label}已过期或还没有获取，请重新获取。`); }
    if (!same(entry.hash, sha(`${key}|${String(code || '').trim()}`))) {
      entry.tries += 1;
      if (entry.tries >= 5) { otps.delete(key); fail(400, 'bad-code', `${label}错误次数太多，请重新获取。`); }
      fail(400, 'bad-code', `${label}不正确。`);
    }
    return key;
  }

  function verifyOtp(address, purpose, code, ip, owner = '') {
    otps.delete(checkOtp(address, purpose, code, ip, owner));
  }

  function dropAccount(account) {
    for (const s of [...account.sessions]) removeSession(account, s);
    if (account.email) byEmail.delete(account.email.id);
    accounts.delete(account.id);
    save(true);
  }

  const peersView = (account, self) => ({
    ok: true,
    self,
    peers: account.sessions.filter(s => s.pub).map(s => ({ ...sessionView(s, self), pub: s.pub })),
    month: { bytes: monthBytes(account), limit: limitOf(account) },
  });

  async function readPayload(req) {
    const body = await readBody(req, maxBlobBytes);
    const text = body.toString('latin1');
    if (text.length < 40 || !/^[A-Za-z0-9+/=]+$/.test(text.slice(0, 64))) fail(400, 'bad-request', '同步内容无效，请重试。');
    return text;
  }

  async function relayRoute(req, res, parts, account, session) {
    const method = req.method;
    const [, , section, sub] = parts;
    if (section === 'key' && method === 'PUT') {
      const body = await readJson(req);
      if (!PUB.test(String(body.pub || ''))) fail(400, 'bad-request', '设备信息无效，请重试。');
      if (session.pub && session.pub !== body.pub) fail(409, 'key-locked', '这台设备的同步身份已变化，请重新登录。');
      session.pub = body.pub;
      save(true);
      send(res, 200, peersView(account, session.id));
      return;
    }
    if (section === 'key' && method === 'DELETE') {
      session.pub = '';
      dropLive(session.id);
      presence(account);
      save(true);
      send(res, 200, { ok: true });
      return;
    }
    if (!session.pub) fail(409, 'relay-off', '请先在这台设备上开启云端互联。');
    if (section === 'peers' && method === 'GET') { send(res, 200, peersView(account, session.id)); return; }

    if (section === 'inbox' && method === 'GET') {
      const wasOnline = online(session.id);
      const entry = liveOf(session.id);
      entry.seen = now();
      if (!wasOnline) for (const s of account.sessions) if (s !== session && s.pub && online(s.id)) wake(s.id, { type: 'presence' });
      if (entry.waiter) entry.waiter({ type: 'replaced' });
      const next = entry.queue.shift();
      if (next) { send(res, 200, { ok: true, event: next }); return; }
      const event = await new Promise(done => {
        const timer = setTimeout(() => finish({ type: 'idle' }), inboxWaitMs);
        const finish = value => { clearTimeout(timer); if (entry.waiter === finish) entry.waiter = null; done(value); };
        entry.waiter = finish;
        res.once('close', () => { if (entry.waiter === finish) { entry.seen = now(); finish(null); } });
      });
      entry.seen = now();
      if (event && !res.writableEnded && !res.destroyed) send(res, 200, { ok: true, event });
      else if (event?.type === 'exchange' && exchanges.has(event.id)) entry.queue.unshift(event);
      return;
    }

    if (section === 'exchange' && sub && method === 'POST') {
      const peer = account.sessions.find(s => s.id === sub && s !== session && s.pub);
      if (!peer) fail(404, 'not-found', '这台设备已不在账户中。');
      if (!online(peer.id)) fail(409, 'offline', '另一台设备当前不在线。');
      const exchangeId = String(req.headers['x-sparkseed-exchange'] || '');
      if (!ID.test(exchangeId) || exchanges.has(exchangeId)) fail(400, 'bad-request', '请求无法识别，请重试。');
      if (monthBytes(account) >= limitOf(account)) fail(429, 'quota', '本月的云端互联流量已用完，下个月会自动恢复。');
      if (exchanges.size >= maxTransfers || inflight >= maxInflightBytes) fail(503, 'busy', '云端互联正忙，请稍后再试。');
      const payload = await readPayload(req);
      if (exchanges.size >= maxTransfers || inflight + payload.length > maxInflightBytes) fail(503, 'busy', '云端互联正忙，请稍后再试。');
      if (!sessions.has(session.id) || !sessions.has(peer.id)) fail(410, 'offline', '另一台设备已离线。');
      const reply = await new Promise((ok, no) => {
        const ex = { id: exchangeId, from: session.id, to: peer.id, accountId: account.id, size: payload.length, ok, no };
        ex.timer = setTimeout(() => finishExchange(ex, new RelayError(504, 'timeout', '另一台设备没有及时回应，请稍后再试。')), exchangeTimeoutMs);
        exchanges.set(ex.id, ex);
        inflight += ex.size;
        res.once('close', () => finishExchange(ex, new RelayError(400, 'aborted', '传输中断，请重试。')));
        wake(peer.id, { type: 'exchange', id: ex.id, from: session.id, pub: session.pub, payload });
      });
      const u = usageToday(account);
      u.syncs += 1;
      u.bytes += payload.length + reply.length;
      save();
      res.writeHead(200, { ...cors, 'Content-Type': 'text/plain; charset=us-ascii', 'Content-Length': reply.length, 'X-Sparkseed-Exchange': exchangeId });
      res.end(reply);
      return;
    }

    if (section === 'reply' && sub && (method === 'POST' || method === 'DELETE')) {
      const ex = exchanges.get(sub);
      if (!ex || ex.to !== session.id) fail(404, 'not-found', '这次同步已经结束。');
      if (method === 'DELETE') { finishExchange(ex, new RelayError(502, 'peer-failed', '另一台设备没有完成同步，请稍后再试。')); send(res, 200, { ok: true }); return; }
      const reply = await readPayload(req);
      liveOf(session.id).seen = now();
      finishExchange(ex, null, reply);
      send(res, 200, { ok: true });
      return;
    }
    fail(404, 'not-found', '未知的请求。');
  }

  async function accountRoute(req, res, parts, account, session, ip) {
    const method = req.method;
    const [, , section, sub] = parts;
    const view = () => send(res, 200, { ok: true, account: accountView(account, session.id) });
    if (!section && method === 'GET') { view(); return; }
    if (!section && method === 'PUT') {
      const body = await readJson(req);
      if (body.nickname !== undefined) {
        const nickname = clean(body.nickname, 24);
        if (!nickname) fail(400, 'bad-request', '昵称不能为空。');
        account.nickname = nickname;
      }
      if (typeof body.featureStats === 'boolean') {
        account.featureStats = body.featureStats;
        if (!body.featureStats) for (const u of Object.values(account.usage || {})) u.features = {};
        audit(body.featureStats ? 'stats-on' : 'stats-off', account.id, ip);
      }
      save(true);
      view();
      return;
    }
    if (section === 'usage' && method === 'GET') { send(res, 200, { ok: true, usage: usageView(account) }); return; }
    if (section === 'usage' && method === 'POST') {
      if (!account.featureStats) fail(403, 'stats-off', '没有开启功能使用统计。');
      if (!featureLimit(session.id)) fail(429, 'rate-limited', '上报太频繁。');
      const body = await readJson(req, 1024);
      const u = usageToday(account);
      for (const key of FEATURES) {
        const n = Math.floor(Number(body.features?.[key]) || 0);
        if (n > 0) u.features[key] = Math.min(100_000, (u.features[key] || 0) + Math.min(n, 1000));
      }
      save();
      send(res, 200, { ok: true });
      return;
    }
    if (section === 'export' && method === 'GET') {
      audit('export', account.id, ip);
      send(res, 200, {
        ok: true,
        data: {
          accountId: account.id, nickname: account.nickname,
          email: account.email ? openText(account.email.sealed) : '',
          createdAt: new Date(account.createdAt).toISOString(),
          consent: account.consent ? { version: account.consent.version, at: new Date(account.consent.at).toISOString() } : null,
          featureStats: account.featureStats === true,
          sessions: account.sessions.map(s => sessionView(s, session.id)),
          usage: account.usage || {},
        },
      });
      return;
    }
    if (section === 'logout' && method === 'POST') {
      removeSession(account, session);
      save(true);
      audit('logout', account.id, ip);
      send(res, 200, { ok: true });
      return;
    }
    if (section === 'sessions' && method === 'DELETE') {
      if (sub === 'others') for (const s of [...account.sessions]) { if (s !== session) removeSession(account, s); }
      else {
        const target = account.sessions.find(s => s.id === sub);
        if (!target) fail(404, 'not-found', '这台设备已经退出登录。');
        removeSession(account, target);
      }
      save(true);
      audit('revoke-session', account.id, ip);
      view();
      return;
    }
    if (section === 'verify' && method === 'POST') {
      const body = await readJson(req);
      const address = currentEmail(account);
      checkPow(body.pow);
      send(res, 200, await sendOtp(address, 'verify', ip, session.id));
      return;
    }
    if (section === 'email' && sub === 'code' && method === 'POST') {
      const body = await readJson(req);
      const address = normalizeEmail(body.email);
      if (account.email?.id === emailId(address)) fail(400, 'same-email', '新邮箱和当前邮箱相同。');
      checkPow(body.pow);
      send(res, 200, await sendOtp(address, 'bind', ip, session.id));
      return;
    }
    if (section === 'email' && !sub && method === 'PUT') {
      const body = await readJson(req);
      const address = normalizeEmail(body.email);
      const current = currentEmail(account);
      if (address === current) fail(400, 'same-email', '新邮箱和当前邮箱相同。');
      // Both codes are checked before either is used up, so a typo in one keeps the other.
      const currentKey = checkOtp(current, 'verify', body.currentCode, ip, session.id, '当前邮箱的验证码');
      const nextKey = checkOtp(address, 'bind', body.code, ip, session.id, '新邮箱的验证码');
      otps.delete(currentKey);
      otps.delete(nextKey);
      const record = recordOf(address);
      const owner = byEmail.get(record.id);
      if (owner && owner !== account) fail(409, 'taken', '这个邮箱已经注册了另一个账户。');
      byEmail.delete(account.email.id);
      account.email = record;
      byEmail.set(record.id, account);
      save(true);
      audit('bind-email', account.id, ip);
      view();
      return;
    }
    if (section === 'delete' && method === 'POST') {
      const body = await readJson(req);
      if (body.confirm !== true) fail(400, 'bad-request', '请确认注销账户。');
      if (emailOn && account.email) verifyOtp(currentEmail(account), 'verify', body.code, ip, session.id);
      else if (now() - session.createdAt > 15 * 60_000) fail(403, 'reauth', '邮箱验证暂时不可用，请稍后再注销，或联系运营者处理。');
      dropAccount(account);
      audit('delete', account.id, ip);
      send(res, 200, { ok: true });
      return;
    }
    fail(404, 'not-found', '未知的请求。');
  }

  async function route(req, res) {
    const url = new URL(String(req.url || '/'), 'http://relay');
    const path = url.pathname;
    const ip = String(req.headers['x-real-ip'] || req.socket.remoteAddress || '');
    const method = req.method;
    if (method === 'OPTIONS') { res.writeHead(204, cors); res.end(); return; }
    if (path === '/health' && method === 'GET') { send(res, 200, { ok: true, status: 'ok', mode, protocol: 2 }); return; }
    const forget = (path === '/v2/stats' && method === 'DELETE') || (path === '/v2/stats/forget' && method === 'POST');
    if (forget || (path === '/v2/stats' && method === 'POST')) {
      if (!statsIp(ip)) fail(429, 'rate-limited', '上报太频繁。');
      const body = await readJson(req, 2048);
      if (forget) {
        if (!stats.forget(body.id)) fail(400, 'bad-request', '请求无法识别。');
      } else if (statsOn) {
        if (!statsId(String(body.id || '').slice(0, 32))) fail(429, 'rate-limited', '上报太频繁。');
        if (!stats.known(body.id) && !statsNew(ip)) fail(429, 'rate-limited', '上报太频繁。');
        if (!stats.record(body)) fail(400, 'bad-request', '请求无法识别。');
      }
      save();
      send(res, 200, { ok: true, accepted: statsOn });
      return;
    }
    if (mode === 'off') fail(503, 'closed', '账户与云端互联服务暂时关闭，请稍后再试。');
    const parts = path.split('/').filter(Boolean);
    if (parts[0] === 'v1') fail(410, 'retired', '配对码连接已停用，请登录账户使用云端互联。');
    if (parts[0] !== 'v2') fail(404, 'not-found', '未知的请求。');

    if (parts[1] === 'meta' && method === 'GET') {
      send(res, 200, {
        ok: true, policyVersion: POLICY_VERSION, operator: ready ? operator : null,
        methods: { email: emailOn },
        emailProvider: emailOn ? email.name || '' : '',
        registration: mode === 'open', powBits,
      });
      return;
    }
    if (parts[1] === 'auth') {
      if (!ipLimit(ip)) fail(429, 'rate-limited', '操作太频繁，请等一分钟再试。');
      const [, , kind, step] = parts;
      if (kind === 'challenge' && method === 'GET') {
        if (challenges.size > 10_000) fail(503, 'busy', '登录服务正忙，请稍后再试。');
        const challenge = hex(16);
        challenges.set(challenge, now() + 2 * 60_000);
        send(res, 200, { ok: true, challenge, bits: powBits });
        return;
      }
      if (kind === 'email' && step === 'code' && method === 'POST') {
        const body = await readJson(req);
        requireConsent(body);
        const address = normalizeEmail(body.email);
        if (!emailOn) fail(503, 'unavailable', '邮箱登录暂未开放。');
        checkPow(body.pow);
        if (mode !== 'open' && !byEmail.has(emailId(address))) fail(403, 'closed', '暂时不开放新用户注册。');
        send(res, 200, await sendOtp(address, 'login', ip));
        return;
      }
      if (kind === 'email' && step === 'login' && method === 'POST') {
        const body = await readJson(req);
        requireConsent(body);
        const address = normalizeEmail(body.email);
        verifyOtp(address, 'login', body.code, ip);
        const record = recordOf(address);
        const existing = byEmail.get(record.id);
        const account = existing || createAccount({ email: record });
        send(res, 200, signIn(account, deviceFrom(body.device), ip, !existing));
        return;
      }
      fail(404, 'not-found', '未知的请求。');
    }
    if (parts[1] === 'account' || parts[1] === 'relay') {
      const { account, session } = authenticate(req, ip);
      if (parts[1] === 'account') await accountRoute(req, res, parts, account, session, ip);
      else await relayRoute(req, res, parts, account, session);
      return;
    }
    fail(404, 'not-found', '未知的请求。');
  }

  const server = http.createServer((req, res) => {
    route(req, res).catch(err => {
      if (res.headersSent) { res.destroy(); return; }
      const known = err instanceof RelayError;
      if (!known) console.error('relay error', err?.code || err?.name || 'unknown');
      send(res, known ? err.status : 500, { ok: false, code: known ? err.code : 'internal', error: known ? err.message : '服务暂时不可用，请稍后再试。' });
      req.resume();
    });
  });
  server.headersTimeout = 10_000;
  server.requestTimeout = 120_000;

  /** In-process controls for an operator console. Never routed from the public server. */
  const ops = {
    accounts: () => [...accounts.values()],
    account: id => accounts.get(id) || null,
    findEmail: address => byEmail.get(emailId(String(address || '').trim().toLowerCase())) || null,
    online,
    limitOf,
    monthBytes,
    stats: range => stats.report(range),
    status: () => ({
      mode, stats: statsOn, monthlyBytes, operator: ready ? operator : null,
      methods: { email: emailOn },
      providers: { email: email?.name || '' },
      codes: { email: { sent: sent.day === dayOf(now()) ? sent.count : 0, cap: emailDailyCap } },
      relay: { transfers: exchanges.size, inflight, online: [...sessions.keys()].filter(online).length },
      limits: { maxAccounts, maxSessions, maxBlobBytes },
    }),
    configure(patch = {}) {
      if (['open', 'closed', 'off'].includes(patch.mode)) mode = patch.mode;
      if (typeof patch.stats === 'boolean') statsOn = patch.stats;
      const bytes = Number(patch.monthlyBytes);
      if (Number.isSafeInteger(bytes) && bytes > 0) monthlyBytes = bytes;
      const tmp = `${controlFile}.tmp`;
      writeFileSync(tmp, JSON.stringify({ mode, stats: statsOn, monthlyBytes }), { mode: 0o600 });
      renameSync(tmp, controlFile);
      if (mode === 'off') for (const id of [...live.keys()]) dropLive(id);
      audit('admin-configure', '', 'admin');
      return ops.status();
    },
    updateAccount(id, patch = {}) {
      const account = accounts.get(id);
      if (!account) return null;
      if (typeof patch.disabled === 'boolean') {
        account.disabled = patch.disabled;
        if (patch.disabled) for (const s of [...account.sessions]) removeSession(account, s);
        audit(patch.disabled ? 'admin-disable' : 'admin-enable', id, 'admin');
      }
      if (patch.quota !== undefined) {
        const quota = Number(patch.quota);
        if (Number.isSafeInteger(quota) && quota > 0) account.quota = quota; else delete account.quota;
        audit('admin-quota', id, 'admin');
      }
      if (patch.signOut === true) {
        for (const s of [...account.sessions]) removeSession(account, s);
        audit('admin-signout', id, 'admin');
      }
      save(true);
      return account;
    },
    deleteAccount(id) {
      const account = accounts.get(id);
      if (!account) return false;
      dropAccount(account);
      audit('admin-delete', id, 'admin');
      return true;
    },
    logs(limit = 200) {
      const rows = [];
      for (const name of readdirSync(logDir).filter(n => /^\d{4}-\d{2}\.jsonl$/.test(n)).sort().reverse()) {
        const lines = readFileSync(join(logDir, name), 'utf8').trim().split('\n').reverse();
        for (const line of lines) {
          if (!line) continue;
          try { rows.push(JSON.parse(line)); } catch { /* skip a torn line */ }
          if (rows.length >= limit) return rows;
        }
      }
      return rows;
    },
  };

  return {
    server,
    ops,
    flush,
    async listen({ port = 3040, host = '127.0.0.1' } = {}) {
      await new Promise((ok, no) => { server.once('error', no); server.listen(port, host, ok); });
      return server.address().port;
    },
    async close() {
      clearInterval(sweeper);
      for (const ex of [...exchanges.values()]) finishExchange(ex, new RelayError(503, 'closed', '服务正在重启，请稍后再试。'));
      for (const id of [...live.keys()]) dropLive(id);
      flush();
      server.closeAllConnections();
      await new Promise(ok => server.close(() => ok()));
    },
  };
}

/** Aggregate usage for the operator; contains no personal identifiers. */
export function usageReport(stateDir, now = Date.now()) {
  const file = join(stateDir, 'accounts.json');
  const accounts = existsSync(file) ? JSON.parse(readFileSync(file, 'utf8')).accounts : [];
  const days = {};
  for (let i = 29; i >= 0; i--) days[dayOf(now - i * DAY)] = { active: 0, registered: 0, logins: 0, syncs: 0, bytes: 0, features: {} };
  for (const a of accounts) {
    const created = days[dayOf(a.createdAt)];
    if (created) created.registered += 1;
    for (const [day, u] of Object.entries(a.usage || {})) {
      const d = days[day];
      if (!d) continue;
      d.active += 1; d.logins += u.logins || 0; d.syncs += u.syncs || 0; d.bytes += u.bytes || 0;
      for (const [k, v] of Object.entries(u.features || {})) d.features[k] = (d.features[k] || 0) + v;
    }
  }
  return {
    accounts: accounts.length,
    email: accounts.filter(a => a.email).length,
    sessions: accounts.reduce((n, a) => n + a.sessions.length, 0),
    days,
  };
}

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  const stateDir = process.env.STATE_DIRECTORY || '/var/lib/sparkseed-sync';
  if (process.argv[2] === 'stats') {
    console.log(JSON.stringify(usageReport(stateDir), null, 2));
  } else {
    const configFile = process.env.SPARKSEED_ACCOUNT_CONFIG || '/etc/sparkseed-sync/config.json';
    const config = existsSync(configFile) ? JSON.parse(readFileSync(configFile, 'utf8')) : {};
    const relay = createSyncRelay({ stateDir, config, mode: process.env.SPARKSEED_SYNC_MODE || 'open' });
    const port = await relay.listen({ port: Number(process.env.PORT || 3040) });
    console.log(`sparkseed account relay listening on 127.0.0.1:${port}`);
    const stop = () => { void relay.close().then(() => process.exit(0)); };
    process.on('SIGTERM', stop);
    process.on('SIGINT', stop);
  }
}
