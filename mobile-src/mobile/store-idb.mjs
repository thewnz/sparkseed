const DB_NAME = 'sparkseed-mobile-db';
const DB_VERSION = 1;
const STORE_KV = 'kv';
const STORE_PDFS = 'pdfs';

// Device identity, sessions and update trust never travel inside a backup.
const PRIVATE_KEYS = new Set([
  'lanSyncConfig', 'cloudSyncConfig', 'accountConfig', 'usageStatsConfig',
  'updateSource', 'updateSequence', 'updatePrefs', 'autoCheckUpdates',
]);
const BACKUP_KEYS = new Set([
  'agentSessions', 'annotations', 'apiConfigs', 'appearance', 'automaticResearch', 'automation', 'customApis',
  'defaultProvider', 'evidence', 'glossary', 'ideaNotes', 'ideaRelations', 'ideas', 'insights', 'libraryView',
  'mcpServers', 'memoryAuto', 'memoryEntries', 'memorySuggestions', 'notebook', 'notes', 'paperCategories',
  'paperComparisons', 'paperNotes', 'paperPages', 'paperQaChunks', 'paperRatingConfig', 'papers', 'paperSearchConfig',
  'plains', 'quizzes', 'readerLayout', 'researchNotifications', 'researchProfile', 'researchWork', 'sidebarWidth',
  'skills', 'studioArtifacts', 'studioProjects', 'studioSettings', 'translationCache', 'translationFailures',
  'translationsV2', 'triage',
]);
const isObject = v => Boolean(v) && typeof v === 'object' && !Array.isArray(v);
const safeId = id => id !== '__proto__' && id !== 'constructor' && id !== 'prototype';
const endpoint = v => String(v || '').trim().replace(/#$/, '').trim().replace(/\/+$/, '');
const MAX_IMPORT_BYTES = 50 * 1024 * 1024;

function clone(value) {
  if (typeof structuredClone === 'function') {
    try { return structuredClone(value); } catch { /* fallback to JSON */ }
  }
  return value === undefined ? undefined : JSON.parse(JSON.stringify(value));
}

function openIndexedDb(onReset) {
  return new Promise((resolve, reject) => {
    if (typeof indexedDB === 'undefined' || !indexedDB) {
      reject(new Error('IndexedDB unavailable'));
      return;
    }
    const req = indexedDB.open(DB_NAME, DB_VERSION);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(STORE_KV)) db.createObjectStore(STORE_KV);
      if (!db.objectStoreNames.contains(STORE_PDFS)) db.createObjectStore(STORE_PDFS);
    };
    req.onsuccess = () => {
      const db = req.result;
      db.onversionchange = () => {
        try { db.close(); } catch {}
        if (onReset) onReset();
      };
      resolve(db);
    };
    req.onblocked = () => reject(new Error('IndexedDB 被其他标签页占用，请关闭多余标签后重试'));
    req.onerror = () => reject(req.error || new Error('Failed to open IndexedDB'));
  });
}

function idbRun(db, storeName, mode, operation) {
  return new Promise((resolve, reject) => {
    const tx = db.transaction(storeName, mode);
    const store = tx.objectStore(storeName);
    let result;
    const req = operation(store);
    req.onsuccess = () => { result = req.result; };
    req.onerror = () => reject(req.error || new Error('IndexedDB operation failed'));
    tx.oncomplete = () => resolve(result);
    tx.onerror = () => reject(tx.error || new Error('IndexedDB transaction failed'));
    tx.onabort = () => reject(tx.error || new Error('IndexedDB transaction aborted'));
  });
}

/**
 * Persistent KV + binary PDF store backed by IndexedDB, with an automatic
 * in-memory fallback for restricted browsers or Node unit tests.
 */
export function createMobileStorage(options = {}) {
  const memoryKv = new Map();
  const memoryPdfs = new Map();
  const kvCache = new Map();
  const KV_CACHE_LIMIT = 24;
  const cachePut = (key, val) => {
    kvCache.delete(key);
    if (kvCache.size >= KV_CACHE_LIMIT) kvCache.delete(kvCache.keys().next().value);
    kvCache.set(key, val);
  };
  const useMemoryOnly = options.memoryOnly === true || typeof indexedDB === 'undefined';
  let dbPromise = null;

  async function db() {
    if (useMemoryOnly) return null;
    if (!dbPromise) {
      dbPromise = openIndexedDb(() => { dbPromise = null; kvCache.clear(); }).catch(() => {
        dbPromise = null;
        return null;
      });
    }
    return dbPromise;
  }

  async function get(key, fallback = null) {
    if (kvCache.has(key)) {
      const hit = kvCache.get(key);
      kvCache.delete(key);
      kvCache.set(key, hit);
      return clone(hit);
    }
    const handle = await db();
    if (!handle) {
      return memoryKv.has(key) ? clone(memoryKv.get(key)) : clone(fallback);
    }
    try {
      const value = await idbRun(handle, STORE_KV, 'readonly', store => store.get(key));
      if (value === undefined) return clone(fallback);
      cachePut(key, clone(value));
      return value;
    } catch {
      return memoryKv.has(key) ? clone(memoryKv.get(key)) : clone(fallback);
    }
  }

  async function set(key, value) {
    const handle = await db();
    if (!handle) {
      const snapshot = clone(value);
      memoryKv.set(key, snapshot);
      return snapshot;
    }
    try {
      await idbRun(handle, STORE_KV, 'readwrite', store => store.put(value, key));
      memoryKv.delete(key);
      cachePut(key, clone(value));
      return value;
    } catch (err) {
      if (err?.name === 'QuotaExceededError') throw err;
      const snapshot = clone(value);
      memoryKv.set(key, snapshot);
      cachePut(key, snapshot);
      return snapshot;
    }
  }

  async function remove(key) {
    memoryKv.delete(key);
    kvCache.delete(key);
    const handle = await db();
    if (!handle) return;
    try {
      await idbRun(handle, STORE_KV, 'readwrite', store => store.delete(key));
    } catch { /* ignore */ }
  }

  async function getAllKeys() {
    const handle = await db();
    if (!handle) return [...memoryKv.keys()];
    try {
      const keys = await idbRun(handle, STORE_KV, 'readonly', store => store.getAllKeys());
      return Array.isArray(keys) ? keys.map(String) : [];
    } catch {
      return [...memoryKv.keys()];
    }
  }

  async function putPdf(paperId, bytes) {
    const arr = bytes instanceof Uint8Array
      ? bytes
      : bytes instanceof ArrayBuffer
        ? new Uint8Array(bytes)
        : new Uint8Array(bytes || 0);
    const handle = await db();
    if (!handle) {
      memoryPdfs.set(paperId, arr.slice());
      return arr.byteLength;
    }
    try {
      await idbRun(handle, STORE_PDFS, 'readwrite', store => store.put(arr, paperId));
      memoryPdfs.delete(paperId);
    } catch (err) {
      if (err?.name === 'QuotaExceededError') throw err;
      memoryPdfs.set(paperId, arr.slice());
    }
    return arr.byteLength;
  }

  async function getPdf(paperId) {
    const handle = await db();
    if (!handle) {
      const bytes = memoryPdfs.get(paperId);
      return bytes ? bytes.slice() : null;
    }
    try {
      const raw = await idbRun(handle, STORE_PDFS, 'readonly', store => store.get(paperId));
      if (raw instanceof Uint8Array) return raw;
      if (raw instanceof ArrayBuffer) return new Uint8Array(raw);
      const fallback = memoryPdfs.get(paperId);
      return fallback ? fallback.slice() : null;
    } catch {
      const fallback = memoryPdfs.get(paperId);
      return fallback ? fallback.slice() : null;
    }
  }

  async function removePdf(paperId) {
    memoryPdfs.delete(paperId);
    const handle = await db();
    if (!handle) return;
    try {
      await idbRun(handle, STORE_PDFS, 'readwrite', store => store.delete(paperId));
    } catch { /* ignore */ }
  }

  async function exportSnapshot(options = {}) {
    const includeKeys = options.includeApiKeys === true;
    const keys = await getAllKeys();
    const data = {};
    for (const key of keys) {
      if (PRIVATE_KEYS.has(key) || !BACKUP_KEYS.has(key)) continue;
      if (!includeKeys && key === 'apiConfigs') {
        const raw = await get(key, {});
        data[key] = Object.fromEntries(
          Object.entries(raw || {}).map(([id, cfg]) => [id, { ...cfg, key: '' }]),
        );
      } else if (!includeKeys && key === 'mcpServers') {
        const raw = await get(key, []);
        data[key] = (Array.isArray(raw) ? raw : []).map(s => ({ ...s, token: '' }));
      } else if (!includeKeys && key === 'paperSearchConfig') {
        const raw = await get(key, {});
        const cleaned = { ...(raw || {}) };
        for (const k of Object.keys(cleaned)) {
          if (/key$/i.test(k)) cleaned[k] = '';
        }
        data[key] = cleaned;
      } else {
        data[key] = await get(key, null);
      }
    }
    return {
      format: 'sparkseed-mobile-backup',
      version: 1,
      exportedAt: new Date().toISOString(),
      includesApiKeys: includeKeys,
      data,
    };
  }

  async function importSnapshot(snapshot) {
    if (!snapshot || snapshot.format !== 'sparkseed-mobile-backup' || !snapshot.data || typeof snapshot.data !== 'object' || Array.isArray(snapshot.data)) {
      throw new Error('备份文件格式无效，请选择 Sparkseed 手机版导出的 JSON 备份。');
    }
    const serializedLen = JSON.stringify(snapshot.data).length;
    if (serializedLen > MAX_IMPORT_BYTES) {
      throw new Error('备份文件体积过大（超过 50 MB 上限），已拒绝导入。');
    }
    let count = 0;
    const oldCustoms = await get('customApis', []);
    const newCustoms = Array.isArray(snapshot.data.customApis) ? snapshot.data.customApis : oldCustoms;
    const customBase = (list, id) => (Array.isArray(list) ? list.find(c => c?.id === id)?.base : '') || '';
    const apiBase = (cfg, list, id) => endpoint(cfg?.base || customBase(list, id));
    for (const [key, value] of Object.entries(snapshot.data)) {
      if (!BACKUP_KEYS.has(key)) continue;
      if (key === 'apiConfigs') {
        const existing = isObject(await get('apiConfigs', {})) ? await get('apiConfigs', {}) : {};
        const merged = snapshot.includesApiKeys ? {} : { ...existing };
        for (const [id, cfg] of Object.entries(isObject(value) ? value : {})) {
          if (!safeId(id) || !isObject(cfg)) continue;
          const prev = Object.hasOwn(existing, id) && isObject(existing[id]) ? existing[id] : {};
          const next = snapshot.includesApiKeys ? { ...cfg } : { ...prev, ...cfg };
          // A saved key only stays with the endpoint it was entered for.
          const same = apiBase(prev, oldCustoms, id) === apiBase(next, newCustoms, id);
          const incoming = typeof cfg.key === 'string' ? cfg.key : '';
          next.key = snapshot.includesApiKeys ? incoming : (same && prev.key) || incoming;
          merged[id] = next;
        }
        await set(key, merged);
      } else if (key === 'customApis') {
        const list = (Array.isArray(value) ? value : []).filter(c => isObject(c) && typeof c.id === 'string' && safeId(c.id));
        if (!Object.hasOwn(snapshot.data, 'apiConfigs')) {
          const existing = await get('apiConfigs', {});
          let changed = false;
          for (const [id, cfg] of Object.entries(isObject(existing) ? existing : {})) {
            if (cfg?.key && apiBase(cfg, oldCustoms, id) !== apiBase(cfg, list, id)) { cfg.key = ''; changed = true; }
          }
          if (changed) await set('apiConfigs', existing);
        }
        await set(key, list);
      } else if (key === 'mcpServers') {
        const existing = await get('mcpServers', []);
        const byId = new Map((Array.isArray(existing) ? existing : []).map(s => [s.id, s]));
        const next = (Array.isArray(value) ? value : []).filter(isObject).map(s => {
          const prev = byId.get(s.id);
          const kept = !snapshot.includesApiKeys && prev && endpoint(prev.url) === endpoint(s.url) ? prev.token : '';
          const token = (typeof s.token === 'string' && s.token) || kept || '';
          return { ...s, transport: 'http', command: '', args: [], env: {}, token, hasToken: Boolean(token) };
        });
        await set(key, next);
      } else if (key === 'paperSearchConfig') {
        const existing = isObject(await get('paperSearchConfig', {})) ? await get('paperSearchConfig', {}) : {};
        const incoming = Object.fromEntries(Object.entries(isObject(value) ? value : {}).filter(([k]) => safeId(k)));
        const merged = snapshot.includesApiKeys ? incoming : { ...existing, ...incoming };
        if (!snapshot.includesApiKeys) {
          for (const k of Object.keys(existing)) {
            if (/key$/i.test(k) && !merged[k]) merged[k] = existing[k];
          }
        }
        await set(key, merged);
      } else {
        await set(key, value);
      }
      count++;
    }
    return { importedKeys: count };
  }

  return {
    persistent: !useMemoryOnly,
    get,
    set,
    remove,
    putPdf,
    getPdf,
    removePdf,
    exportSnapshot,
    importSnapshot,
  };
}
