import {
  DEFAULT_LAN_PORT, filterSnapshot, isNonce, isPrivateLanHost,
  normalizeDiscovered, normalizeScopes, pairingCode, pairingCommitment, parseLanAddress, parsePairingInput, randomNonce,
  serverProof, sha256Hex,
} from './sync-core.mjs';

const KEY = 'lanSyncConfig';
const MAX_COMPUTERS = 6;
const UNREACHABLE = '连不上电脑。请确认电脑上的 Sparkseed 已打开，并且两台设备连着同一个 Wi-Fi。';

export function nativeLanPlugin() {
  return globalThis.Capacitor?.Plugins?.LanSync || null;
}

export function deviceLabel() {
  const ua = typeof navigator !== 'undefined' ? String(navigator.userAgent || '') : '';
  const model = ua.match(/Android [\d.]+; ([^;)]+?)(?: Build\/[^;)]*)?[;)]/)?.[1]?.trim();
  if (model && model !== 'K' && model !== 'wv') return model.slice(0, 40);
  if (/iPad/i.test(ua)) return 'iPad';
  if (/iPhone/i.test(ua)) return 'iPhone';
  if (/Android/i.test(ua)) return /Mobile/i.test(ua) ? 'Android 手机' : 'Android 平板';
  return 'Sparkseed 移动端';
}

const computerId = c => c.serverId || c.url;

function computersOf(cfg) {
  if (Array.isArray(cfg.computers)) return cfg.computers.filter(c => c?.token && c?.url);
  if (cfg.token && cfg.url) {
    return [{ serverId: cfg.serverId || '', url: cfg.url, token: cfg.token, deviceId: cfg.deviceId || '', name: cfg.lastDevice || '电脑', lastSyncAt: cfg.lastSyncAt || null }];
  }
  return [];
}

function withComputers(cfg, computers) {
  const list = computers.slice(0, MAX_COMPUTERS);
  const first = list[0];
  return {
    ...cfg,
    computers: list,
    url: first?.url || '',
    token: first?.token || '',
    serverId: first?.serverId || '',
    deviceId: first?.deviceId || '',
    lastDevice: first?.name || cfg.lastDevice || '',
  };
}

function remember(cfg, computer) {
  const rest = computersOf(cfg).filter(c => computerId(c) !== computerId(computer) && c.url !== computer.url);
  return withComputers(cfg, [computer, ...rest]);
}

function publicConfig(cfg) {
  const { token, clientId, deviceId, computers, ...rest } = cfg;
  const list = computersOf(cfg).map(c => ({ id: computerId(c), serverId: c.serverId || '', name: c.name || '电脑', url: c.url, lastSyncAt: c.lastSyncAt || null }));
  return { ...rest, computers: list, paired: list.length > 0, scopes: normalizeScopes(cfg.scopes) };
}

function failure(message, code = '', status = 0) {
  const err = new Error(message);
  err.code = code;
  err.status = status;
  return err;
}

const sleep = ms => new Promise(resolve => setTimeout(resolve, ms));

export function createLanClient({ store, fetchImpl, bridge, uid, nowIso, pollMs = 1000 }) {
  let pendingLink = '';
  let pairing = null;
  let syncing = false;
  const listeners = new Set();
  const progress = (stage, detail = {}) => { for (const cb of listeners) { try { cb({ stage, ...detail }); } catch { /* ignore */ } } };

  const load = async () => ({ url: '', lastSyncAt: null, lastDevice: '', ...(await store.get(KEY, {})) });
  const save = async cfg => { await store.set(KEY, cfg); return publicConfig(cfg); };

  async function request(url, { method = 'GET', headers = {}, body, timeout = 25_000 } = {}) {
    let parsedUrl;
    try { parsedUrl = new URL(url); } catch { throw failure('连接地址无效。', 'invalid-url'); }
    if (parsedUrl.protocol !== 'http:' && parsedUrl.protocol !== 'https:') {
      throw failure('只能连接同一网络里的电脑。', 'invalid-url');
    }
    if (!isPrivateLanHost(parsedUrl.hostname)) {
      throw failure('只能连接同一网络里的电脑，已拒绝向公网地址发送请求。', 'invalid-host');
    }
    const allHeaders = { Accept: 'application/json', ...(body ? { 'Content-Type': 'application/json' } : {}), ...headers };
    const payload = body ? JSON.stringify(body) : undefined;
    const native = nativeLanPlugin();
    let status;
    let json;
    try {
      if (native) {
        const res = await native.request({ url, method, headers: allHeaders, body: payload || '', timeout });
        status = res.status;
        try { json = JSON.parse(res.body || '{}'); } catch { json = {}; }
      } else {
        const ctrl = typeof AbortController !== 'undefined' ? new AbortController() : null;
        const timer = ctrl ? setTimeout(() => ctrl.abort(), timeout) : null;
        try {
          const res = await fetchImpl(url, { method, headers: allHeaders, body: payload, signal: ctrl?.signal, redirect: 'error' });
          status = res.status;
          json = await res.json().catch(() => ({}));
        } finally {
          if (timer) clearTimeout(timer);
        }
      }
    } catch (err) {
      const timedOut = err?.name === 'AbortError' || /timed? ?out/i.test(String(err?.message || ''));
      throw failure(timedOut ? '电脑没有及时回应。请确认两台设备连着同一个 Wi-Fi，然后重试。' : UNREACHABLE, 'unreachable');
    }
    if (status < 200 || status >= 300 || !json?.ok) {
      const message = typeof json?.error === 'string' && /[\u4e00-\u9fff]/.test(json.error)
        ? json.error
        : '电脑没能完成这次操作，请稍后重试。';
      throw failure(message, json?.code || '', status);
    }
    return json;
  }

  async function hello(url, query = '', timeout = 2_500) {
    const info = await request(`${url}/api/lan-sync/hello${query}`, { timeout });
    const found = normalizeDiscovered({ ...info, port: Number(new URL(url).port) || DEFAULT_LAN_PORT }, new URL(url).hostname);
    if (!found) throw failure('这个地址上没有找到 Sparkseed。', 'not-sparkseed');
    return { ...found, proof: info.proof || '' };
  }

  async function discover({ scan = true } = {}) {
    const cfg = await load();
    const found = new Map();
    const add = item => { if (item && !found.has(item.serverId)) found.set(item.serverId, item); };
    const native = nativeLanPlugin();
    const probes = new Set(computersOf(cfg).map(c => c.url));
    const host = globalThis.location?.hostname || '';
    if (!native && host && isPrivateLanHost(host)) probes.add(`http://${host}:${DEFAULT_LAN_PORT}`);

    const tasks = [...probes].map(url => hello(url).then(({ proof, ...item }) => add(item), () => {}));
    if (native?.discover) {
      tasks.push(native.discover({ scan, timeout: 1800 }).then(res => {
        for (const row of res?.devices || []) {
          try { add(normalizeDiscovered(JSON.parse(row.body || '{}'), String(row.host || ''))); } catch { /* skip malformed */ }
        }
      }, () => {}));
    }
    await Promise.all(tasks);
    const trusted = new Map(computersOf(cfg).map(c => [c.serverId, c]));
    const devices = [...found.values()].map(item => ({ ...item, trusted: trusted.has(item.serverId) }));
    return { devices, automatic: Boolean(native?.discover) };
  }

  async function verifyComputer(computer, url) {
    if (!computer.deviceId) return url === computer.url;
    const nonce = randomNonce();
    const info = await hello(url, `?device=${encodeURIComponent(computer.deviceId)}&nonce=${nonce}`);
    if (computer.serverId && info.serverId !== computer.serverId) return false;
    if (!info.proof) throw failure('电脑已取消对这台设备的信任，请重新连接。', 'device-revoked', 401);
    return info.proof === serverProof(sha256Hex(computer.token), nonce);
  }

  async function connectTrusted(cfg, computer) {
    const headers = { 'X-Sparkseed-Token': computer.token };
    const attempt = async url => {
      if (computer.deviceId) {
        const ok = await verifyComputer(computer, url);
        if (!ok) throw failure('没有认出这台电脑，请重新连接。', 'unreachable');
      }
      const info = await request(`${url}/api/lan-sync/ping`, { headers, timeout: 6_000 });
      return { cfg, url, headers, info, pin: '', computer: { ...computer, url, deviceId: info.deviceId || computer.deviceId || '' } };
    };
    try {
      try {
        return await attempt(computer.url);
      } catch (err) {
        if (err.code !== 'unreachable' || !computer.serverId) throw err;
        progress('searching', { deviceName: computer.name });
        const { devices } = await discover();
        const moved = devices.find(d => d.serverId === computer.serverId && d.url !== computer.url);
        if (!moved || !computer.deviceId) throw err;
        return await attempt(moved.url);
      }
    } catch (err) {
      if (err.code === 'device-revoked') {
        await save(withComputers(cfg, computersOf(cfg).filter(c => computerId(c) !== computerId(computer))));
      }
      throw err;
    }
  }

  async function connect(pairInput, pinInput, targetId) {
    const cfg = await load();
    const computers = computersOf(cfg);
    if (!String(pairInput || '').trim() && computers.length) {
      const computer = targetId ? computers.find(c => computerId(c) === targetId) : computers[0];
      if (!computer) throw failure('这台电脑已不在已连接列表里，请重新连接。', 'device-revoked');
      return connectTrusted(cfg, computer);
    }
    if (!String(pairInput || '').trim()) throw failure('请先选择一台电脑进行连接。', 'not-paired');
    const { baseUrl, pin } = parsePairingInput(pairInput, pinInput);
    if (!isPrivateLanHost(new URL(baseUrl).hostname)) throw new Error('只能连接同一网络里的电脑，请使用电脑上显示的地址。');
    const headers = { 'X-Sparkseed-Pin': pin };
    const info = await request(`${baseUrl}/api/lan-sync/ping`, { headers, timeout: 6_000 });
    return { cfg, url: baseUrl, headers, info, pin };
  }

  async function cancelPairing() {
    const current = pairing;
    pairing = null;
    if (!current) return;
    current.cancelled = true;
    await request(`${current.url}/api/lan-sync/cancel`, { method: 'POST', body: current.auth, timeout: 2_000 }).catch(() => {});
  }

  async function ensureClientId() {
    const cfg = await load();
    if (cfg.clientId) return cfg.clientId;
    const clientId = uid('device');
    await save({ ...cfg, clientId });
    return clientId;
  }

  return {
    getLanSyncConfig: async () => publicConfig(await load()),
    setLanSyncScopes: async scopes => save({ ...(await load()), scopes: normalizeScopes(scopes) }),
    onLanPairLink: cb => {
      const native = nativeLanPlugin();
      if (!native?.addListener) return () => {};
      const handle = native.addListener('pairLink', () => cb());
      return () => { void Promise.resolve(handle).then(h => h?.remove?.()).catch(() => {}); };
    },
    takeLanPairLink: async () => {
      const native = nativeLanPlugin();
      if (native) {
        try { pendingLink = (await native.consumeLink())?.link || pendingLink; } catch { /* ignore */ }
      }
      const link = pendingLink;
      pendingLink = '';
      return link;
    },
    onLanSyncProgress: cb => {
      listeners.add(cb);
      return () => listeners.delete(cb);
    },
    discoverLanComputers: options => discover(options || {}),
    findLanComputer: async address => {
      const url = parseLanAddress(address);
      try {
        const { proof, ...item } = await hello(url, '', 5_000);
        return item;
      } catch (err) {
        if (err.code === 'bad-pin') throw failure('这台电脑上的 Sparkseed 版本较旧。请更新电脑端，或使用电脑上的配对链接。', 'legacy', err.status);
        throw err;
      }
    },
    requestLanPairing: async target => {
      await cancelPairing();
      const url = parseLanAddress(target?.url || target);
      const clientId = await ensureClientId();
      const clientNonce = randomNonce();
      let started;
      try {
        started = await request(`${url}/api/lan-sync/request`, {
          method: 'POST', body: { clientId, name: deviceLabel(), commitment: pairingCommitment(clientNonce) }, timeout: 6_000,
        });
      } catch (err) {
        if (err.code === 'bad-pin') throw failure('这台电脑上的 Sparkseed 版本较旧。请更新电脑端，或使用电脑上的配对链接。', 'legacy', err.status);
        throw err;
      }
      if (!isNonce(started.serverNonce) || !started.requestId || !started.secret) throw failure('电脑的回应无法识别，请重试。');
      const auth = { requestId: started.requestId, secret: started.secret };
      const code = pairingCode({ clientNonce, serverNonce: started.serverNonce, serverId: started.serverId, requestId: started.requestId });
      await request(`${url}/api/lan-sync/reveal`, { method: 'POST', body: { ...auth, clientNonce }, timeout: 6_000 });
      pairing = { url, auth, serverId: started.serverId, name: target?.deviceName || '电脑', expiresAt: Date.now() + 95_000, cancelled: false };
      return { requestId: started.requestId, code, deviceName: pairing.name, url };
    },
    waitLanPairing: async requestId => {
      const current = pairing;
      if (!current || current.auth.requestId !== requestId) return { state: 'cancelled' };
      let misses = 0;
      while (!current.cancelled) {
        if (Date.now() > current.expiresAt) {
          await cancelPairing();
          throw failure('等待电脑确认超时，请重新选择电脑。', 'request-expired');
        }
        await sleep(pollMs);
        if (current.cancelled) break;
        let res;
        try {
          res = await request(`${current.url}/api/lan-sync/await`, { method: 'POST', body: current.auth, timeout: 5_000 });
          misses = 0;
        } catch (err) {
          if (current.cancelled) break;
          if (err.code === 'unreachable' && ++misses < 4) continue;
          if (pairing === current) pairing = null;
          throw err;
        }
        if (res.state === 'pending') continue;
        if (pairing === current) pairing = null;
        if (res.state === 'rejected') throw failure('电脑上拒绝了这次连接。', 'rejected');
        if (res.state !== 'approved' || !res.token) throw failure('等待电脑确认超时，请重新选择电脑。', 'request-expired');
        const computer = {
          serverId: res.serverId || current.serverId, url: current.url, token: res.token, deviceId: res.deviceId || '',
          name: res.deviceName || current.name, lastSyncAt: null,
        };
        const config = await save(remember(await load(), computer));
        return { state: 'approved', id: computerId(computer), config };
      }
      return { state: 'cancelled' };
    },
    cancelLanPairing: cancelPairing,
    pingLanSync: async (pairInput, pinInput = '') => {
      const { url, info, pin } = await connect(pairInput, pinInput);
      return { ...info, url, pin };
    },
    forgetLanSync: async targetId => {
      const cfg = await load();
      const computers = computersOf(cfg);
      const target = targetId ? computers.find(c => computerId(c) === targetId) : computers[0];
      if (!target) return publicConfig(cfg);
      await request(`${target.url}/api/lan-sync/unpair`, { method: 'POST', headers: { 'X-Sparkseed-Token': target.token }, timeout: 3_000 }).catch(() => {});
      return save(withComputers(cfg, computers.filter(c => c !== target)));
    },
    runLanSync: async (pairInput = '', pinInput = '', targetId = '') => {
      if (syncing) throw failure('正在同步，请稍候。', 'busy');
      syncing = true;
      try {
        progress('connecting');
        const conn = await connect(pairInput, pinInput, targetId);
        const { cfg, url, info } = conn;
        const scopes = normalizeScopes(cfg.scopes);
        const query = `?scope=${scopes.join(',')}`;
        const clientId = cfg.clientId || uid('device');
        const deviceName = info.deviceName || '电脑';
        let headers = conn.headers;
        let computer = conn.computer ? { ...conn.computer, name: deviceName, serverId: info.serverId || conn.computer.serverId } : null;
        if (conn.pin) {
          try {
            const paired = await request(`${url}/api/lan-sync/pair`, {
              method: 'POST', headers, body: { clientId, name: deviceLabel() }, timeout: 6_000,
            });
            if (paired.token) {
              headers = { 'X-Sparkseed-Token': paired.token };
              computer = { serverId: paired.serverId || info.serverId || '', url, token: paired.token, deviceId: paired.deviceId || '', name: deviceName, lastSyncAt: null };
            }
          } catch (err) {
            if (err.status !== 404) throw err;
          }
        }
        const base = { ...cfg, clientId, scopes };
        const next = computer ? remember(base, computer) : { ...base, url, lastDevice: deviceName };
        await save(next);

        progress('pulling', { deviceName });
        const pulledJson = await request(`${url}/api/lan-sync/export${query}`, { headers, timeout: 60_000 });
        progress('merging', { deviceName });
        const pulled = await bridge().importPeerSyncBundle(filterSnapshot(pulledJson.data, scopes));
        progress('pushing', { deviceName });
        const bundle = await bridge().exportPeerSyncBundle();
        const pushedJson = await request(`${url}/api/lan-sync/import${query}`, {
          method: 'POST', headers, body: { data: filterSnapshot(bundle.data, scopes) }, timeout: 60_000,
        });
        const pushed = pushedJson.merged || { ideas: 0, notes: 0, papers: 0, translations: 0 };
        const syncedAt = nowIso();
        const history = [{ at: syncedAt, peer: deviceName, pulled, pushed }, ...(cfg.history || [])].slice(0, 8);
        const latest = await load();
        const kept = computer && computersOf(latest).some(c => c.token === computer.token);
        const done = kept ? remember(latest, { ...computer, lastSyncAt: syncedAt }) : latest;
        await save({ ...done, lastSyncAt: syncedAt, history });
        progress('done', { deviceName });
        return { ok: true, deviceName, pulled, pushed, syncedAt };
      } finally {
        syncing = false;
      }
    },
  };
}
