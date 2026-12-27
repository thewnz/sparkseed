import { normalizeAppearance, resolveAppearance } from '../../desktop/appearance.mjs';
import { normalizeSidebarWidth } from '../../desktop/window-layout.mjs';
import { confirmResearchQuestion } from '../research-question.mjs';
import { isCliProviderId } from '../platform.mjs';
import {
  assertMobileApiProvider,
  buildMobileProviderEntries,
  createCustomApiId,
  diagnoseMobileApi,
  generateMobileQuestion,
  isCustomApiId,
  listMobileApiModels,
  listMobileImageModels,
  normalizeApiConfigPatch,
  requestMobileApi,
  requestMobileJson,
  validateMobileApiUrl,
} from './api-client.mjs';
import { MOBILE_SEARCH_SOURCES, runMobilePaperSearch } from './paper-search.mjs';
import { createMobileStorage } from './store-idb.mjs';
import {
  buildPaperQaPrompt,
  extractCitedPages,
  formatPaperQaContext,
  isLikelyReferencePageText,
  retrievePaperQaSnippets,
  stitchPageBlockTranslations,
} from '../../desktop/paper-qa.mjs';
import {
  buildBatchTranslationPrompt,
  buildContextTail,
  buildFailureRecord,
  buildSingleTranslationPrompt,
  createTranslationStats,
  estimateTokensRough,
  extractAutoTerminology,
  isReferenceHeavyPage,
  isRetryableTranslationError,
  MAX_FAILURE_RECORDS_PER_DOC,
  packTranslationBatches,
  parseBatchTranslationArray,
  prepareSourceForTranslation,
  protectInlineTokens,
  restoreInlineTokens,
  retryWithBackoff,
  sanitizeTranslationOutput,
  selectMatchingTerms,
  shouldSkipTranslation,
  splitTranslationChunks,
  translationCacheKey,
} from './translation-optimizer.mjs';

const APP_VERSION = '0.8.1';
const DEFAULT_MOBILE_UPDATE_SOURCE = 'https://raw.githubusercontent.com/thewnz/sparkseed/main/updates.json';
const FALLBACK_GITHUB_RELEASE_API = 'https://api.github.com/repos/thewnz/sparkseed/releases/latest';
const LEGACY_SINGLE_PROMPT_OVERHEAD = 120;
const GLOBAL_CACHE_MAX_ENTRIES = 600;

function parseSemverParts(raw) {
  const cleaned = String(raw || '').trim().replace(/^v/i, '').split('-')[0];
  const m = cleaned.match(/^(\d+)\.(\d+)\.(\d+)$/);
  return m ? [Number(m[1]), Number(m[2]), Number(m[3])] : null;
}

function compareSemver(a, b) {
  const pa = parseSemverParts(a);
  const pb = parseSemverParts(b);
  if (!pa || !pb) return 0;
  for (let i = 0; i < 3; i++) {
    if (pa[i] !== pb[i]) return pa[i] > pb[i] ? 1 : -1;
  }
  return 0;
}

function normalizeHttpsUrl(raw) {
  const trimmed = String(raw || '').trim();
  if (!trimmed || trimmed.length > 2048) throw new Error('请输入有效的 HTTPS 更新地址。');
  let u;
  try { u = new URL(trimmed); } catch { throw new Error('请输入有效的 HTTPS 更新地址。'); }
  if (u.protocol !== 'https:' || u.username || u.password || u.hash) {
    throw new Error('更新地址必须使用 HTTPS，且不能包含账户信息或片段。');
  }
  return u.href;
}

function pickMobileInstaller(manifest) {
  const assets = manifest?.assets;
  if (!assets || typeof assets !== 'object') return null;
  const ua = typeof navigator !== 'undefined' ? String(navigator.userAgent || '') : '';
  const isAndroid = /Android/i.test(ua) || Boolean(typeof window !== 'undefined' && window.Capacitor?.getPlatform?.() === 'android');
  const candidate = isAndroid
    ? (assets['android-apk'] || assets.android || assets['mobile-pwa'])
    : (assets['mobile-pwa'] || assets.pwa || assets['android-apk']);
  if (!candidate || typeof candidate !== 'object' || !candidate.url) return null;
  try {
    const url = normalizeHttpsUrl(candidate.url);
    return {
      name: String(candidate.name || (isAndroid ? 'Sparkseed-Mobile.apk' : 'Sparkseed-Mobile-PWA.zip')),
      url,
      sha256: typeof candidate.sha256 === 'string' ? candidate.sha256.trim().toLowerCase() : '',
      size: Number.isFinite(Number(candidate.size)) && Number(candidate.size) > 0 ? Math.floor(Number(candidate.size)) : 0,
      platform: isAndroid ? 'android-apk' : 'mobile-pwa',
    };
  } catch {
    return null;
  }
}

function uid(prefix = 'id') {
  const rand = typeof crypto !== 'undefined' && crypto.randomUUID
    ? crypto.randomUUID().slice(0, 12)
    : `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`;
  return `${prefix}-${rand}`;
}

function nowIso() {
  return new Date().toISOString();
}

function clone(value) {
  if (typeof structuredClone === 'function') {
    try { return structuredClone(value); } catch { /* fallback */ }
  }
  return value === undefined ? undefined : JSON.parse(JSON.stringify(value));
}

function stripHtml(html) {
  return String(html || '')
    .replace(/<[^>]+>/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function pickSessionSummary(session) {
  if (!session) return null;
  return {
    id: session.id,
    mode: session.mode,
    title: session.title,
    cwd: session.cwd || '',
    created: session.created,
    updated: session.updated,
    parentId: session.parentId || '',
    messageCount: Array.isArray(session.messages) ? session.messages.length : 0,
  };
}

function normalizeUrlForOpen(rawUrl) {
  const str = String(rawUrl || '').trim();
  const parsed = new URL(str);
  if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') {
    throw new Error('仅允许打开 http/https 链接。');
  }
  return parsed.toString();
}

function defaultResearchProfile() {
  return {
    soul: { text: '', revision: 0, savedAt: null, history: [] },
    memory: { text: '', revision: 0, savedAt: null, history: [] },
  };
}

function defaultAutomation() {
  return {
    mode: 'record',
    autoPlain: false,
    autoQuiz: false,
    rules: {},
    jobs: [],
  };
}

function detectSystemDark() {
  try {
    return typeof globalThis.matchMedia === 'function'
      && globalThis.matchMedia('(prefers-color-scheme: dark)').matches;
  } catch {
    return false;
  }
}

export function createMobileBridge(options = {}) {
  const store = options.storage || createMobileStorage({ memoryOnly: options.memoryOnly });
  const fetchImpl = options.fetchImpl || ((...args) => globalThis.fetch(...args));
  const openExternal = options.openExternal || (url => {
    if (typeof window !== 'undefined') window.open(url, '_blank', 'noopener,noreferrer');
  });

  const bus = new Map();
  function on(channel, cb) {
    if (typeof cb !== 'function') return () => {};
    if (!bus.has(channel)) bus.set(channel, new Set());
    bus.get(channel).add(cb);
    return () => bus.get(channel)?.delete(cb);
  }
  function emit(channel, payload) {
    const set = bus.get(channel);
    if (!set) return;
    for (const cb of set) {
      try { cb(payload); } catch { /* listener error isolated */ }
    }
  }

  const activeAskControllers = new Map();
  const activeDiagControllers = new Map();
  const activeSearchControllers = new Map();
  const activeTranslationControllers = new Map();
  const inFlightTranslations = new Map();
  const activeAgentControllers = new Map();
  const pendingApprovals = new Map();
  const activeDictations = new Map();
  const diagStates = {};
  const translationStats = createTranslationStats();
  let mobileUpdateState = { state: 'idle', version: APP_VERSION };

  async function readTranslationCache() {
    const raw = await store.get('translationCache', {});
    return raw && typeof raw === 'object' ? raw : {};
  }

  async function putTranslationCache(entries) {
    const cache = await readTranslationCache();
    const now = Date.now();
    for (const [key, value] of entries) {
      if (key && typeof value === 'string' && value.trim()) {
        cache[key] = { text: value, at: now };
      }
    }
    const keys = Object.keys(cache);
    if (keys.length > GLOBAL_CACHE_MAX_ENTRIES) {
      keys.sort((a, b) => (cache[a]?.at || 0) - (cache[b]?.at || 0));
      for (const oldKey of keys.slice(0, keys.length - GLOBAL_CACHE_MAX_ENTRIES)) {
        delete cache[oldKey];
      }
    }
    await store.set('translationCache', cache);
  }

  async function saveBlockTranslationsBatch(paperId, page, entries) {
    if (!entries?.length) return;
    const all = await readStructuredTranslations();
    if (!all[paperId]) all[paperId] = { pages: {}, blocks: {} };
    if (!all[paperId].blocks) all[paperId].blocks = {};
    if (!all[paperId].blocks[page]) all[paperId].blocks[page] = {};
    const now = nowIso();
    for (const { blockId, hash, text } of entries) {
      all[paperId].blocks[page][blockId] = { text, source_hash: hash, updated: now };
    }
    await store.set('translationsV2', all);
    const stitched = stitchPageBlockTranslations(all[paperId].blocks[page]);
    if (stitched) {
      const pageMap = await store.get('paperPages', {});
      const src = (pageMap[paperId] || []).find(p => p.page === Number(page))?.text || '';
      await upsertQaChunk(paperId, page, src, stitched);
    }
  }

  async function upsertQaChunksBatch(paperId, rows) {
    if (!paperId || !rows?.length) return;
    const map = await readQaChunksMap();
    if (!map[paperId]) map[paperId] = {};
    const now = nowIso();
    let changed = false;
    for (const { page, sourceText, translatedText } of rows) {
      const pageNum = Number(page);
      if (!Number.isInteger(pageNum) || pageNum < 1) continue;
      const prev = map[paperId][pageNum] || {};
      const nextSource = typeof sourceText === 'string' && sourceText.trim()
        ? sourceText.trim()
        : (prev.sourceText || '');
      const nextTranslated = typeof translatedText === 'string' && translatedText.trim()
        ? translatedText.trim()
        : (prev.translatedText || '');
      if (!nextSource && !nextTranslated) continue;
      map[paperId][pageNum] = { sourceText: nextSource, translatedText: nextTranslated, updated: now };
      changed = true;
    }
    if (changed) await store.set('paperQaChunks', map);
  }

  async function readStructuredTranslations() {
    const raw = await store.get('translationsV2', {});
    return raw && typeof raw === 'object' ? raw : {};
  }

  async function saveBlockTranslationRecord(paperId, page, blockId, sourceHash, text) {
    const all = await readStructuredTranslations();
    if (!all[paperId]) all[paperId] = { pages: {}, blocks: {} };
    if (!all[paperId].blocks) all[paperId].blocks = {};
    if (!all[paperId].blocks[page]) all[paperId].blocks[page] = {};
    all[paperId].blocks[page][blockId] = { text, source_hash: sourceHash, updated: nowIso() };
    await store.set('translationsV2', all);
    const stitched = stitchPageBlockTranslations(all[paperId].blocks[page]);
    if (stitched) {
      const pageMap = await store.get('paperPages', {});
      const src = (pageMap[paperId] || []).find(p => p.page === Number(page))?.text || '';
      await upsertQaChunk(paperId, page, src, stitched);
    }
  }

  async function savePageTranslationRecord(paperId, page, sourceHash, text, sourceText = '') {
    const all = await readStructuredTranslations();
    if (!all[paperId]) all[paperId] = { pages: {}, blocks: {} };
    if (!all[paperId].pages) all[paperId].pages = {};
    all[paperId].pages[page] = { text, source_hash: sourceHash, updated: nowIso() };
    await store.set('translationsV2', all);
    let src = sourceText;
    if (!src) {
      const pageMap = await store.get('paperPages', {});
      src = (pageMap[paperId] || []).find(p => p.page === Number(page))?.text || '';
    }
    await upsertQaChunk(paperId, page, src, text);
  }

  async function readQaChunksMap() {
    const raw = await store.get('paperQaChunks', {});
    return raw && typeof raw === 'object' ? raw : {};
  }

  async function upsertQaChunk(paperId, page, sourceText, translatedText) {
    const pageNum = Number(page);
    if (!paperId || !Number.isInteger(pageNum) || pageNum < 1) return;
    const map = await readQaChunksMap();
    if (!map[paperId]) map[paperId] = {};
    const prev = map[paperId][pageNum] || {};
    const nextSource = typeof sourceText === 'string' && sourceText.trim()
      ? sourceText.trim()
      : (prev.sourceText || '');
    const nextTranslated = typeof translatedText === 'string' && translatedText.trim()
      ? translatedText.trim()
      : (prev.translatedText || '');
    if (!nextSource && !nextTranslated) return;
    map[paperId][pageNum] = { sourceText: nextSource, translatedText: nextTranslated, updated: nowIso() };
    await store.set('paperQaChunks', map);
  }

  async function buildQaChunkList(paperId = '') {
    const [papers, map] = await Promise.all([listPapersRaw(), readQaChunksMap()]);
    const titles = new Map(papers.map(p => [p.id, p.title || '未命名论文']));
    const targetIds = paperId ? [paperId] : Object.keys(map);
    const list = [];
    for (const pid of targetIds) {
      const pages = map[pid];
      if (!pages || typeof pages !== 'object') continue;
      for (const [pg, row] of Object.entries(pages)) {
        list.push({
          paperId: pid,
          title: titles.get(pid) || '未命名论文',
          page: Number(pg) || 1,
          sourceText: row?.sourceText || '',
          translatedText: row?.translatedText || '',
          updated: row?.updated || null,
        });
      }
    }
    return list;
  }

  async function getPaperQaStatusInternal(paperId) {
    const [papers, pageMap, trAll, qaMap] = await Promise.all([
      listPapersRaw(),
      store.get('paperPages', {}),
      readStructuredTranslations(),
      readQaChunksMap(),
    ]);
    const paper = papers.find(p => p.id === paperId);
    const parsedPages = Array.isArray(pageMap[paperId]) ? pageMap[paperId].length : 0;
    const totalPages = Number(paper?.page_count) || parsedPages;
    const trPages = Object.keys(trAll[paperId]?.pages || {}).length;
    const indexedEntries = Object.values(qaMap[paperId] || {}).filter(item => item?.translatedText);
    const indexedPages = indexedEntries.length;
    const updated = indexedEntries.reduce((max, item) => (!max || (item.updated && item.updated > max) ? item.updated : max), null);
    return {
      paperId,
      pageCount: totalPages,
      parsedPages,
      translatedPages: Math.max(trPages, indexedPages),
      indexedPages,
      readyForQa: indexedPages > 0 || parsedPages > 0,
      updated,
    };
  }

  async function readTranslationFailuresMap() {
    const raw = await store.get('translationFailures', {});
    return raw && typeof raw === 'object' ? raw : {};
  }

  async function recordTranslationFailure(record) {
    if (!record?.paperId || !record?.blockId) return;
    const map = await readTranslationFailuresMap();
    const list = Array.isArray(map[record.paperId]) ? map[record.paperId] : [];
    const filtered = list.filter(item => !(item.page === record.page && item.blockId === record.blockId));
    filtered.unshift(buildFailureRecord(record));
    map[record.paperId] = filtered.slice(0, MAX_FAILURE_RECORDS_PER_DOC);
    await store.set('translationFailures', map);
  }

  async function clearTranslationFailureItem(paperId, page, blockId) {
    const map = await readTranslationFailuresMap();
    const list = Array.isArray(map[paperId]) ? map[paperId] : [];
    const next = list.filter(item => !(item.page === page && item.blockId === blockId));
    if (next.length !== list.length) {
      map[paperId] = next;
      await store.set('translationFailures', map);
    }
  }

  async function readGlossaryTermsForPaper(paperId) {
    if (!paperId) return [];
    const map = await store.get('glossary', {});
    const rows = Array.isArray(map?.[paperId]) ? map[paperId] : [];
    return rows.map(item => ({
      term: String(item.term || '').trim(),
      translation: String(item.definition || item.translation || '').split(/[，,；;。]/)[0]?.trim().slice(0, 24) || '',
    })).filter(t => t.term && t.translation && t.translation.length <= 20);
  }

  async function translateSingleOptimized(text, { signal, force = false, skipReferences = true, kind = '', paperId = '', autoRetry = true } = {}) {
    const cleaned = prepareSourceForTranslation(text);
    const skipCheck = shouldSkipTranslation(cleaned, { force, skipReferences, kind });
    if (skipCheck.skip) {
      translationStats.skippedItems += 1;
      translationStats.estSavedTokens += estimateTokensRough(cleaned) + LEGACY_SINGLE_PROMPT_OVERHEAD;
      return cleaned;
    }

    const hash = translationCacheKey(cleaned, 'zh-CN');
    if (!force) {
      const cache = await readTranslationCache();
      const hit = cache[hash];
      if (hit?.text) {
        translationStats.cacheHits += 1;
        translationStats.estSavedTokens += estimateTokensRough(cleaned) + LEGACY_SINGLE_PROMPT_OVERHEAD;
        return hit.text;
      }
      if (inFlightTranslations.has(hash)) {
        translationStats.cacheHits += 1;
        translationStats.estSavedTokens += estimateTokensRough(cleaned) + LEGACY_SINGLE_PROMPT_OVERHEAD;
        return inFlightTranslations.get(hash);
      }
    }

    const [{ id: pid, config }, savedGlossary, papersForSeed] = await Promise.all([
      resolveActiveApi(),
      readGlossaryTermsForPaper(paperId),
      paperId ? listPapersRaw() : Promise.resolve([]),
    ]);
    const activePaperRow = paperId ? papersForSeed.find(p => p.id === paperId) : null;
    const autoTerms = extractAutoTerminology(`${activePaperRow?.title || ''}\n${activePaperRow?.abstract || ''}\n${cleaned.slice(0, 1800)}`, 10);
    const glossaryTerms = [...savedGlossary, ...autoTerms];

    const run = (async () => {
      const callChunk = async (piece, depth = 0, contextTail = '', missingPlaceholders = []) => {
        const protectedChunk = protectInlineTokens(piece);
        if (protectedChunk.tokens.length) {
          translationStats.formulasProtected += protectedChunk.tokens.length;
        }
        const matchingTerms = selectMatchingTerms(glossaryTerms, piece);
        if (matchingTerms.length) translationStats.glossaryMatches += matchingTerms.length;

        const prompt = buildSingleTranslationPrompt(protectedChunk.text, matchingTerms, { contextTail, missingPlaceholders });
        // Omit max_tokens on OpenAI-compatible endpoints (so reasoning tokens never truncate);
        // Anthropic endpoints receive a generous 4096-8192 ceiling via buildApiRequest.
        const callOnce = async attempt => {
          if (attempt > 0) translationStats.retries += 1;
          translationStats.calls += 1;
          translationStats.estInputTokens += estimateTokensRough(prompt);
          const raw = sanitizeTranslationOutput(await requestMobileApi(pid, config, prompt, { signal, maxTokens: null, fetchImpl }));
          if (!raw) throw new Error('API 返回了空译文，可以重试。');
          translationStats.estOutputTokens += estimateTokensRough(raw);
          return raw;
        };

        let rawOut;
        try {
          rawOut = autoRetry
            ? await retryWithBackoff(callOnce, { retries: 2, baseDelayMs: 350, signal })
            : await callOnce(0);
        } catch (err) {
          // If output STILL hits length ceiling, automatically bisect and translate both halves
          if (/长度上限/.test(err?.message || '') && piece.length > 180 && depth < 3) {
            let cut = piece.lastIndexOf('\n', Math.floor(piece.length / 2));
            if (cut < piece.length * 0.25) cut = piece.lastIndexOf('. ', Math.floor(piece.length / 2));
            if (cut < piece.length * 0.25) cut = piece.lastIndexOf(' ', Math.floor(piece.length / 2));
            if (cut < 40) cut = Math.floor(piece.length / 2);
            const left = await callChunk(piece.slice(0, cut + 1).trim(), depth + 1, contextTail);
            const right = await callChunk(piece.slice(cut + 1).trim(), depth + 1, buildContextTail(left));
            return `${left}\n${right}`.trim();
          }
          throw err;
        }

        const restored = restoreInlineTokens(rawOut, protectedChunk.tokens);
        if (!restored.ok && protectedChunk.tokens.length && missingPlaceholders.length === 0 && depth === 0) {
          try {
            return await callChunk(piece, depth, contextTail, restored.missing);
          } catch {
            return restored.text;
          }
        }
        return restored.text;
      };

      const chunks = splitTranslationChunks(cleaned, 1800);
      const outputs = [];
      let rollingTail = '';
      for (const chunk of chunks) {
        const out = await callChunk(chunk, 0, rollingTail);
        outputs.push(out);
        rollingTail = buildContextTail(out);
      }
      const joined = outputs.join('\n\n');
      await putTranslationCache([[hash, joined]]);
      return joined;
    })();

    if (!force) inFlightTranslations.set(hash, run);
    try {
      return await run;
    } finally {
      if (inFlightTranslations.get(hash) === run) inFlightTranslations.delete(hash);
    }
  }

  async function readApiState() {
    const [configs, customApis, provider] = await Promise.all([
      store.get('apiConfigs', {}),
      store.get('customApis', []),
      store.get('defaultProvider', ''),
    ]);
    const safeProvider = provider && !isCliProviderId(provider) ? provider : '';
    return {
      configs: configs && typeof configs === 'object' ? configs : {},
      customApis: Array.isArray(customApis) ? customApis : [],
      provider: safeProvider,
    };
  }

  async function resolveActiveApi(preferredId) {
    const { configs, customApis, provider } = await readApiState();
    const target = preferredId && !isCliProviderId(preferredId) ? preferredId : provider;
    const entries = buildMobileProviderEntries(configs, customApis, diagStates);
    const entry = target
      ? entries.find(e => e.id === target)
      : entries.find(e => e.ready && e.enabled !== false);
    if (entry && entry.enabled === false) {
      throw new Error(`${entry.label} 当前已停用，请在「偏好设置 → Agent 接入」中重新启用。`);
    }
    if (!entry || !entry.ready) {
      throw new Error('请先在「偏好设置 → Agent 接入」中配置可用的 API Key 服务（手机端仅支持 API Key 接入）。');
    }
    const cfg = configs[entry.id] || {};
    return {
      id: entry.id,
      entry,
      config: {
        base: cfg.base || entry.base,
        model: cfg.model || entry.model,
        protocol: cfg.protocol || entry.protocol,
        key: cfg.key || '',
        label: entry.label,
      },
    };
  }

  async function getSettingsPayload() {
    const [
      { configs, customApis, provider },
      libraryView,
      sidebarWidth,
      automaticResearch,
      researchNotifications,
      autoCheckUpdates,
      savedUpdateSource,
    ] = await Promise.all([
      readApiState(),
      store.get('libraryView', 'cards'),
      store.get('sidebarWidth', 242),
      store.get('automaticResearch', false),
      store.get('researchNotifications', true),
      store.get('autoCheckUpdates', true),
      store.get('updateSource', ''),
    ]);
    const entries = buildMobileProviderEntries(configs, customApis, diagStates);
    const resolvedProvider = provider && entries.some(e => e.id === provider) ? provider : '';
    const effectiveUpdateSource = typeof savedUpdateSource === 'string' && savedUpdateSource.trim()
      ? savedUpdateSource.trim()
      : DEFAULT_MOBILE_UPDATE_SOURCE;
    return {
      platform: 'mobile',
      apiKeyOnly: true,
      appVersion: APP_VERSION,
      provider: resolvedProvider,
      entries,
      libraryView: libraryView === 'stars' ? 'stars' : 'cards',
      sidebarWidth: normalizeSidebarWidth(sidebarWidth),
      automaticResearch: Boolean(automaticResearch),
      researchNotifications: researchNotifications !== false,
      autoCheckUpdates: autoCheckUpdates !== false,
      shortcut: '',
      shortcutChoice: '',
      shortcuts: {},
      voiceShortcut: '',
      dataFolder: '',
      updateSource: effectiveUpdateSource,
      defaultUpdateSource: DEFAULT_MOBILE_UPDATE_SOURCE,
      updateState: clone(mobileUpdateState),
    };
  }

  async function listIdeasRaw() {
    const rows = await store.get('ideas', []);
    return Array.isArray(rows) ? rows : [];
  }

  async function saveIdeasRaw(rows) {
    await store.set('ideas', rows);
    emit('ideas:changed');
    return rows;
  }

  async function listPapersRaw() {
    const rows = await store.get('papers', []);
    return Array.isArray(rows) ? rows : [];
  }

  async function savePapersRaw(rows) {
    await store.set('papers', rows);
    emit('papers:changed');
    return rows;
  }

  async function listNotesRaw() {
    const rows = await store.get('notes', []);
    return Array.isArray(rows) ? rows : [];
  }

  async function saveNotesRaw(rows) {
    await store.set('notes', rows);
    emit('notes:changed');
    return rows;
  }

  async function listSessionsRaw() {
    const rows = await store.get('agentSessions', []);
    return Array.isArray(rows) ? rows : [];
  }

  async function saveSessionsRaw(rows) {
    await store.set('agentSessions', rows);
    return rows;
  }

  async function importPdfArrayBuffer(name, bytes) {
    const { parseMobilePdfBytes, sha256Hex } = await import('./pdf-parser.mjs');
    const arr = bytes instanceof Uint8Array
      ? bytes
      : bytes instanceof ArrayBuffer
        ? new Uint8Array(bytes)
        : new Uint8Array(bytes || 0);
    if (!arr.byteLength) throw new Error(`${name} 文件为空。`);
    const hash = await sha256Hex(arr);
    const papers = await listPapersRaw();
    if (papers.some(p => p.sha256 === hash)) {
      return { duplicate: true };
    }
    const parsed = await parseMobilePdfBytes(arr, name);
    const id = uid('paper');
    await store.putPdf(id, arr);
    const pageMap = await store.get('paperPages', {});
    pageMap[id] = parsed.pages;
    await store.set('paperPages', pageMap);
    const record = {
      id,
      filename: name,
      title: parsed.title,
      author: parsed.author,
      page_count: parsed.pageCount,
      status: parsed.status,
      error: null,
      imported: nowIso(),
      doi: '',
      arxiv_id: '',
      year: null,
      venue: '',
      abstract: (parsed.pages[0]?.text || '').slice(0, 400),
      source_url: '',
      pdf_url: '',
      favorite: 0,
      rating: null,
      read_status: 'unread',
      categoryIds: [],
      sha256: hash,
    };
    papers.unshift(record);
    await savePapersRaw(papers);
    return { duplicate: false, paper: record };
  }

  const bridge = {
    platform: 'mobile',
    apiKeyOnly: true,
    capabilities: {
      cli: false,
      apiKey: true,
      stdioMcp: false,
      httpMcp: true,
      computerControl: false,
      globalShortcut: false,
      nativeUpdater: false,
      localDataFolder: false,
      pdfImportByFile: true,
      backupJson: true,
    },

    /* ---------------- Backup Export / Import ---------------- */
    exportBackup: async (opts = {}) => store.exportSnapshot(opts),
    importBackup: async snapshot => {
      const result = await store.importSnapshot(snapshot);
      emit('ideas:changed');
      emit('papers:changed');
      emit('notes:changed');
      emit('memory:changed');
      emit('studio:changed');
      emit('automation:changed');
      emit('appearance:changed', resolveAppearance(await store.get('appearance', {}), detectSystemDark()));
      return result;
    },

    /* ---------------- Appearance & Window ---------------- */
    getBrandIcon: async () => './brand-mark.png',
    getAppearance: async () => resolveAppearance(await store.get('appearance', {}), detectSystemDark()),
    saveAppearance: async patch => {
      const current = await store.get('appearance', {});
      const normalized = normalizeAppearance({ ...(current || {}), ...(patch || {}) });
      await store.set('appearance', normalized);
      const resolved = resolveAppearance(normalized, detectSystemDark());
      emit('appearance:changed', resolved);
      return resolved;
    },
    onAppearance: cb => on('appearance:changed', cb),
    setLibraryView: async view => { await store.set('libraryView', view === 'stars' ? 'stars' : 'cards'); },
    setSidebarWidth: async width => { await store.set('sidebarWidth', normalizeSidebarWidth(width)); },
    setStarSurface: async () => {},
    getWindowVisibility: async () => true,
    onWindowVisibility: cb => on('window:visibility', cb),
    onAppNavigate: cb => on('app:navigate', cb),
    onCaptureRequest: cb => on('capture:open', cb),
    takeCaptureRequest: async () => null,

    /* ---------------- Settings (API Key Only!) ---------------- */
    getSettings: getSettingsPayload,
    setDefaultAgent: async providerId => {
      if (!providerId) {
        await store.set('defaultProvider', '');
        return getSettingsPayload();
      }
      assertMobileApiProvider(providerId);
      await store.set('defaultProvider', providerId);
      return getSettingsPayload();
    },
    configureApi: async (providerId, input) => {
      assertMobileApiProvider(providerId);
      const configs = await store.get('apiConfigs', {});
      const next = normalizeApiConfigPatch(providerId, input, configs[providerId] || {});
      configs[providerId] = next;
      await store.set('apiConfigs', configs);
      if (isCustomApiId(providerId)) {
        const customs = await store.get('customApis', []);
        const idx = customs.findIndex(c => c.id === providerId);
        if (idx >= 0) {
          customs[idx] = { ...customs[idx], label: next.label, protocol: next.protocol, base: next.base, model: next.model };
          await store.set('customApis', customs);
        }
      }
      delete diagStates[providerId];
      emit('agents:diagnostic', { id: providerId, status: 'idle' });
      return getSettingsPayload();
    },
    addCustomApi: async input => {
      const id = createCustomApiId();
      const cfg = normalizeApiConfigPatch(id, input, {});
      const configs = await store.get('apiConfigs', {});
      configs[id] = cfg;
      await store.set('apiConfigs', configs);
      const customs = await store.get('customApis', []);
      customs.push({ id, label: cfg.label, protocol: cfg.protocol, base: cfg.base, model: cfg.model });
      await store.set('customApis', customs);
      return getSettingsPayload();
    },
    removeCustomApi: async id => {
      if (!isCustomApiId(id)) throw new Error('只能删除自定义 API 服务。');
      const configs = await store.get('apiConfigs', {});
      delete configs[id];
      await store.set('apiConfigs', configs);
      const customs = await store.get('customApis', []);
      await store.set('customApis', customs.filter(c => c.id !== id));
      const cur = await store.get('defaultProvider', '');
      if (cur === id) await store.set('defaultProvider', '');
      delete diagStates[id];
      return getSettingsPayload();
    },
    configureCliModel: async () => {
      throw new Error('手机端与平板端不支持本机 CLI，请配置 API Key 服务。');
    },
    listCliModels: async () => [],
    listApiModels: async (id, draft) => {
      assertMobileApiProvider(id);
      const configs = await store.get('apiConfigs', {});
      const entries = buildMobileProviderEntries(configs, await store.get('customApis', []), diagStates);
      const entry = entries.find(e => e.id === id);
      const saved = { ...(entry || {}), ...(configs[id] || {}) };
      const effective = draft && typeof draft === 'object'
        ? {
            ...saved,
            base: String(draft.base || saved.base || '').trim(),
            key: typeof draft.key === 'string' && draft.key.trim() ? draft.key.trim() : (draft.clearKey ? '' : saved.key || ''),
            protocol: draft.protocol === 'anthropic' || draft.protocol === 'openai' ? draft.protocol : saved.protocol,
          }
        : saved;
      return listMobileApiModels(id, effective, fetchImpl);
    },
    listImageModels: async () => {
      try {
        const { id, config } = await resolveActiveApi();
        return listMobileImageModels(id, config, fetchImpl);
      } catch {
        return listMobileImageModels('openai', {}, fetchImpl);
      }
    },
    testConnection: async id => {
      assertMobileApiProvider(id);
      activeDiagControllers.get(id)?.abort();
      const ctrl = new AbortController();
      activeDiagControllers.set(id, ctrl);
      const configs = await store.get('apiConfigs', {});
      const entries = buildMobileProviderEntries(configs, await store.get('customApis', []), diagStates);
      const entry = entries.find(e => e.id === id);
      const cfg = { ...(entry || {}), ...(configs[id] || {}) };
      const state = {
        status: 'running',
        message: '',
        latencyMs: null,
        stages: {
          availability: { status: 'running', message: '' },
          auth: { status: 'idle', message: '' },
          generation: { status: 'idle', message: '' },
          cancel: { status: 'idle', message: '' },
        },
      };
      diagStates[id] = state;
      const update = (stage, status, message = '', meta = null) => {
        state.stages[stage] = { status, message };
        if (meta?.latencyMs && stage === 'generation') state.latencyMs = meta.latencyMs;
        emit('agents:diagnostic', { id, test: clone(state) });
      };
      emit('agents:diagnostic', { id, test: clone(state) });
      try {
        const ok = await diagnoseMobileApi(id, cfg, ctrl.signal, update, fetchImpl);
        state.status = ok ? 'ready' : 'failed';
        state.message = ok
          ? `连接与解析测试通过${state.latencyMs ? ` · ${state.latencyMs} ms` : ''}`
          : (state.stages.generation?.message || '部分检测未通过，请核对地址、模型或跨域权限');
      } catch (err) {
        if (ctrl.signal.aborted) {
          state.status = 'cancelled';
          state.message = '已停止诊断测试';
        } else {
          state.status = 'failed';
          state.message = err?.message || '连接诊断失败';
        }
      } finally {
        if (activeDiagControllers.get(id) === ctrl) activeDiagControllers.delete(id);
        emit('agents:diagnostic', { id, test: clone(state) });
      }
      return clone(state);
    },
    stopConnectionTest: async id => {
      const ctrl = activeDiagControllers.get(id);
      if (ctrl) ctrl.abort();
      return Boolean(ctrl);
    },
    onAgentDiagnostic: cb => on('agents:diagnostic', cb),
    setShortcut: async () => '',
    testNotification: async () => {
      if (typeof Notification !== 'undefined' && Notification.permission === 'granted') {
        new Notification('Sparkseed 手机版', { body: '本地通知已就绪。' });
      }
    },
    setResearchNotifications: async enabled => { await store.set('researchNotifications', Boolean(enabled)); },
    checkRelease: async sourceArg => {
      const saved = await store.get('updateSource', '');
      const rawUrl = (typeof sourceArg === 'string' && sourceArg.trim())
        ? sourceArg.trim()
        : (typeof saved === 'string' && saved.trim() ? saved.trim() : DEFAULT_MOBILE_UPDATE_SOURCE);
      const url = normalizeHttpsUrl(rawUrl);
      if (typeof sourceArg === 'string' && sourceArg.trim()) {
        await store.set('updateSource', url === DEFAULT_MOBILE_UPDATE_SOURCE ? '' : url);
      }
      const ctrl = typeof AbortController !== 'undefined' ? new AbortController() : null;
      const timer = ctrl ? setTimeout(() => ctrl.abort(), 10_000) : null;
      let manifest = null;
      let lastErr = '';
      const fetchJson = async targetUrl => {
        const res = await fetchImpl(targetUrl, {
          method: 'GET',
          headers: { Accept: 'application/json', 'Cache-Control': 'no-cache' },
          signal: ctrl?.signal,
        });
        if (!res?.ok) throw new Error(`HTTP ${res?.status || 0}`);
        return await res.json();
      };
      try {
        try {
          manifest = await fetchJson(url);
        } catch (primaryErr) {
          lastErr = primaryErr?.name === 'AbortError' ? '检查更新超时，请稍后重试。' : (primaryErr?.message || '无法连接主更新源');
          if (url === DEFAULT_MOBILE_UPDATE_SOURCE && primaryErr?.name !== 'AbortError') {
            try {
              const gh = await fetchJson(FALLBACK_GITHUB_RELEASE_API);
              const tag = String(gh?.tag_name || '').trim().replace(/^v/i, '');
              if (parseSemverParts(tag)) {
                const ghAssets = Array.isArray(gh?.assets) ? gh.assets : [];
                const apk = ghAssets.find(a => /\.apk$/i.test(a?.name || ''));
                const pwa = ghAssets.find(a => /PWA\.zip$/i.test(a?.name || ''));
                manifest = {
                  version: tag,
                  downloadUrl: gh?.html_url || `https://github.com/thewnz/sparkseed/releases/tag/v${tag}`,
                  notes: typeof gh?.body === 'string' ? gh.body.slice(0, 800) : '',
                  assets: {
                    ...(apk?.browser_download_url ? { 'android-apk': { name: apk.name, url: apk.browser_download_url, size: Number(apk.size) || 0 } } : {}),
                    ...(pwa?.browser_download_url ? { 'mobile-pwa': { name: pwa.name, url: pwa.browser_download_url, size: Number(pwa.size) || 0 } } : {}),
                  },
                };
              }
            } catch { /* fallback failed too */ }
          }
        }
      } finally {
        if (timer) clearTimeout(timer);
      }
      if (!manifest) {
        const msg = lastErr.startsWith('HTTP ') ? `更新源暂不可用（${lastErr}）。` : (lastErr || '无法连接更新源，请检查网络或更新地址。');
        mobileUpdateState = { state: 'error', version: APP_VERSION, error: msg };
        emit('updates:progress', clone(mobileUpdateState));
        throw new Error(msg);
      }
      const latest = String(manifest?.version || '').trim().replace(/^v/i, '');
      if (!parseSemverParts(latest)) throw new Error('更新清单缺少有效的版本号。');
      const cmp = compareSemver(latest, APP_VERSION);
      const status = cmp > 0 ? 'available' : cmp < 0 ? 'older' : 'current';
      const available = status === 'available';
      const installer = available ? pickMobileInstaller(manifest) : null;
      let downloadUrl = '';
      if (available) {
        try { downloadUrl = normalizeHttpsUrl(manifest?.downloadUrl || 'https://github.com/thewnz/sparkseed/releases/latest'); }
        catch { downloadUrl = 'https://github.com/thewnz/sparkseed/releases/latest'; }
      }
      const release = {
        current: APP_VERSION,
        latest,
        status,
        available,
        source: url,
        ...(available ? {
          downloadUrl,
          notes: typeof manifest?.notes === 'string' ? manifest.notes.trim().slice(0, 1000) : '',
          ...(installer ? { installer } : {}),
        } : {}),
      };
      mobileUpdateState = available
        ? { state: 'available', version: latest, release }
        : { state: 'idle', version: APP_VERSION, release };
      emit('updates:progress', clone(mobileUpdateState));
      if (available) emit('updates:available', clone(release));
      return clone(release);
    },
    clearReleaseSource: async () => {
      await store.set('updateSource', '');
      return DEFAULT_MOBILE_UPDATE_SOURCE;
    },
    setAutoCheckUpdates: async enabled => { await store.set('autoCheckUpdates', Boolean(enabled)); },
    getUpdateStatus: async () => clone(mobileUpdateState),
    downloadReleaseUpdate: async () => {
      const release = mobileUpdateState?.release;
      const targetUrl = release?.installer?.url || release?.downloadUrl;
      if (!targetUrl) throw new Error('当前暂无可下载的新版本，请先点击「检查更新」。');
      openExternal(targetUrl);
      const next = { ...mobileUpdateState, state: 'available' };
      mobileUpdateState = next;
      emit('updates:progress', clone(next));
      return clone(next);
    },
    cancelReleaseDownload: async () => false,
    installReleaseUpdate: async () => {
      const targetUrl = mobileUpdateState?.release?.installer?.url || mobileUpdateState?.release?.downloadUrl;
      if (!targetUrl) throw new Error('请先下载新版本安装包。');
      openExternal(targetUrl);
      return true;
    },
    onUpdateProgress: cb => on('updates:progress', cb),
    onUpdateAvailable: cb => on('updates:available', cb),
    getLanSyncStatus: async () => ({ running: false, port: 0, pin: '', url: '', pairCode: '', addresses: [] }),
    startLanSync: async () => { throw new Error('请在电脑端开启局域网同步服务，手机端直接连接配对码即可。'); },
    stopLanSync: async () => ({ running: false, port: 0, pin: '', url: '', pairCode: '', addresses: [] }),
    rotateLanSyncPin: async () => ({ running: false, port: 0, pin: '', url: '', pairCode: '', addresses: [] }),
    getLanSyncConfig: async () => clone(await store.get('lanSyncConfig', { url: '', lastSyncAt: null, lastDevice: '' })),
    pingLanSync: async (pairInput, pinInput = '') => {
      const parsed = (() => {
        const text = String(pairInput || '').trim();
        let hostPort = '';
        let pin = String(pinInput || '').trim();
        const m = text.match(/^sparkseed:\/\/([^/\s]+)\/(\d{6})$/i);
        if (m) { hostPort = m[1]; pin = m[2]; }
        else if (/^https?:\/\//i.test(text)) {
          const u = new URL(text);
          hostPort = u.host;
          if (u.searchParams.get('pin')) pin = u.searchParams.get('pin').trim();
        } else {
          const parts = text.split(/\s+/);
          hostPort = parts[0] || '';
          if (parts[1] && /^\d{6}$/.test(parts[1])) pin = parts[1];
        }
        const normalizedHost = hostPort.replace(/^https?:\/\//i, '').replace(/\/+$/, '');
        const withPort = /:\d+$/.test(normalizedHost) ? normalizedHost : `${normalizedHost}:43210`;
        const origin = new URL(`http://${withPort}`).origin;
        if (!/^\d{6}$/.test(pin)) throw new Error('请输入 6 位数字配对码（PIN）。');
        return { origin, pin };
      })();
      const ctrl = typeof AbortController !== 'undefined' ? new AbortController() : null;
      const timer = ctrl ? setTimeout(() => ctrl.abort(), 6_000) : null;
      let res;
      try {
        res = await fetchImpl(`${parsed.origin}/api/lan-sync/ping`, {
          method: 'GET',
          headers: { 'X-Sparkseed-Pin': parsed.pin, Accept: 'application/json' },
          signal: ctrl?.signal,
        });
      } catch (err) {
        if (err?.name === 'AbortError') throw new Error('连接桌面端超时，请确认手机与电脑在同一 Wi-Fi 下且电脑端已开启局域网同步。');
        throw new Error('无法连接桌面端，请核对局域网地址或检查防火墙设置。');
      } finally {
        if (timer) clearTimeout(timer);
      }
      const json = await res.json().catch(() => ({}));
      if (!res.ok || !json.ok) throw new Error(json.error || `连接桌面端失败（HTTP ${res.status}）`);
      return { ...json, url: parsed.origin, pin: parsed.pin };
    },
    exportPeerSyncBundle: async () => {
      const [ideas, notes, papers, trAll, qaAll, annAll, pNotesAll] = await Promise.all([
        listIdeasRaw(),
        store.get('notes', []),
        listPapersRaw(),
        readStructuredTranslations(),
        readQaChunksMap(),
        store.get('annotations', {}),
        store.get('paperNotes', {}),
      ]);
      const paperTranslations = {};
      const paperBlockTranslations = {};
      for (const [pid, rec] of Object.entries(trAll || {})) {
        if (rec?.pages && Object.keys(rec.pages).length) paperTranslations[pid] = rec.pages;
        if (rec?.blocks && Object.keys(rec.blocks).length) paperBlockTranslations[pid] = rec.blocks;
      }
      return clone({
        format: 'sparkseed-sync-v1',
        exportedAt: nowIso(),
        appVersion: APP_VERSION,
        data: {
          ideas: ideas.slice(0, 300),
          notes: (Array.isArray(notes) ? notes : []).slice(0, 300),
          papers: papers.slice(0, 200),
          paperTranslations,
          paperBlockTranslations,
          paperQaChunks: qaAll || {},
          paperAnnotations: annAll || {},
          paperNotes: pNotesAll || {},
        },
      });
    },
    importPeerSyncBundle: async rawBundle => {
      const incoming = rawBundle?.data && typeof rawBundle.data === 'object' ? rawBundle.data : (rawBundle || {});
      const merged = { ideas: 0, notes: 0, papers: 0, translations: 0 };

      const curIdeas = await listIdeasRaw();
      const ideaIds = new Set(curIdeas.map(i => i.id));
      const ideaBodies = new Set(curIdeas.map(i => String(i.body || '').trim()));
      for (const row of Array.isArray(incoming.ideas) ? incoming.ideas : []) {
        const body = String(row?.body || '').trim();
        if (!body || ideaIds.has(row?.id) || ideaBodies.has(body)) continue;
        curIdeas.unshift({
          id: row.id || uid('idea'),
          body,
          excerpt: String(row.excerpt || ''),
          paper: String(row.paper || ''),
          page: String(row.page || ''),
          created: row.created || nowIso(),
          updated: row.updated || nowIso(),
          status: row.status || 'recorded',
          pinned_at: row.pinned_at || null,
          discussion: Array.isArray(row.discussion) ? row.discussion : [],
          analysis: row.analysis || null,
          ratings: row.ratings || {},
        });
        ideaBodies.add(body);
        merged.ideas += 1;
      }
      if (merged.ideas > 0) await saveIdeasRaw(curIdeas);

      const curNotes = await store.get('notes', []);
      const safeNotes = Array.isArray(curNotes) ? curNotes : [];
      const noteKeys = new Set(safeNotes.map(n => `${String(n.title || '').trim()}\0${String(n.content || '').slice(0, 120)}`));
      for (const n of Array.isArray(incoming.notes) ? incoming.notes : []) {
        const title = String(n?.title || '').trim();
        const content = String(n?.content || '');
        const key = `${title}\0${content.slice(0, 120)}`;
        if ((!title && !content.trim()) || noteKeys.has(key)) continue;
        safeNotes.unshift({
          id: n.id || uid('note'),
          title: title || '跨端同步笔记',
          content,
          format: n.format || 'md',
          created: n.created || nowIso(),
          updated: n.updated || nowIso(),
        });
        noteKeys.add(key);
        merged.notes += 1;
      }
      if (merged.notes > 0) {
        await store.set('notes', safeNotes);
        emit('notes:changed');
      }

      const curPapers = await listPapersRaw();
      const paperByTitle = new Map(curPapers.map(p => [String(p.title || '').trim().toLowerCase(), p.id]));
      const paperIdMap = new Map();
      for (const p of Array.isArray(incoming.papers) ? incoming.papers : []) {
        const title = String(p?.title || '').trim();
        if (!title) continue;
        const key = title.toLowerCase();
        if (paperByTitle.has(key)) {
          if (p.id) paperIdMap.set(p.id, paperByTitle.get(key));
          continue;
        }
        const localId = p.id || uid('paper');
        curPapers.unshift({
          id: localId,
          filename: p.filename || `${title}.pdf`,
          title,
          author: String(p.author || ''),
          page_count: Number(p.page_count) || 0,
          status: p.status === 'ready' ? 'ready' : 'linked',
          imported: p.imported || nowIso(),
          doi: String(p.doi || ''),
          arxiv_id: String(p.arxiv_id || ''),
          year: p.year || null,
          venue: String(p.venue || ''),
          abstract: String(p.abstract || ''),
          source_url: String(p.source_url || ''),
          pdf_url: String(p.pdf_url || ''),
          favorite: p.favorite ? 1 : 0,
          read_status: p.read_status || 'unread',
          categoryIds: [],
        });
        paperByTitle.set(key, localId);
        if (p.id) paperIdMap.set(p.id, localId);
        merged.papers += 1;
      }
      if (merged.papers > 0) await savePapersRaw(curPapers);

      // Merge page translations, block translations, and QA chunks so papers never need re-translation
      const trAll = await readStructuredTranslations();
      const qaAll = await readQaChunksMap();
      let trDirty = false;
      let qaDirty = false;
      const resolvePid = remotePid => paperIdMap.get(remotePid) || (curPapers.some(p => p.id === remotePid) ? remotePid : '');

      const incomingPages = incoming.paperTranslations && typeof incoming.paperTranslations === 'object' ? incoming.paperTranslations : {};
      for (const [remotePid, pageMap] of Object.entries(incomingPages)) {
        const localPid = resolvePid(remotePid);
        if (!localPid || !pageMap || typeof pageMap !== 'object') continue;
        if (!trAll[localPid]) trAll[localPid] = { pages: {}, blocks: {} };
        if (!qaAll[localPid]) qaAll[localPid] = {};
        for (const [pageStr, trText] of Object.entries(pageMap)) {
          const text = String(trText || '').trim();
          if (!text || trAll[localPid].pages[pageStr]) continue;
          trAll[localPid].pages[pageStr] = text;
          trDirty = true;
          merged.translations += 1;
          if (!qaAll[localPid][pageStr]?.translatedText) {
            qaAll[localPid][pageStr] = {
              sourceText: qaAll[localPid][pageStr]?.sourceText || '',
              translatedText: text,
              updated: nowIso(),
            };
            qaDirty = true;
          }
        }
      }

      const incomingBlocks = incoming.paperBlockTranslations && typeof incoming.paperBlockTranslations === 'object' ? incoming.paperBlockTranslations : {};
      for (const [remotePid, pagesObj] of Object.entries(incomingBlocks)) {
        const localPid = resolvePid(remotePid);
        if (!localPid || !pagesObj || typeof pagesObj !== 'object') continue;
        if (!trAll[localPid]) trAll[localPid] = { pages: {}, blocks: {} };
        for (const [pageStr, blkMap] of Object.entries(pagesObj)) {
          if (!blkMap || typeof blkMap !== 'object') continue;
          if (!trAll[localPid].blocks[pageStr]) trAll[localPid].blocks[pageStr] = {};
          for (const [blockId, rec] of Object.entries(blkMap)) {
            const text = String(rec?.text || '').trim();
            if (!text || trAll[localPid].blocks[pageStr][blockId]?.text) continue;
            trAll[localPid].blocks[pageStr][blockId] = {
              text,
              source_hash: rec?.source_hash || 'synced',
              updated: rec?.updated || nowIso(),
            };
            trDirty = true;
            merged.translations += 1;
          }
        }
      }

      const incomingQa = incoming.paperQaChunks && typeof incoming.paperQaChunks === 'object' ? incoming.paperQaChunks : {};
      for (const [remotePid, pagesObj] of Object.entries(incomingQa)) {
        const localPid = resolvePid(remotePid);
        if (!localPid || !pagesObj || typeof pagesObj !== 'object') continue;
        if (!qaAll[localPid]) qaAll[localPid] = {};
        for (const [pageStr, chunk] of Object.entries(pagesObj)) {
          if (!chunk || qaAll[localPid][pageStr]?.translatedText) continue;
          if (chunk.sourceText || chunk.translatedText) {
            qaAll[localPid][pageStr] = {
              sourceText: String(chunk.sourceText || ''),
              translatedText: String(chunk.translatedText || ''),
              updated: chunk.updated || nowIso(),
            };
            qaDirty = true;
          }
        }
      }

      if (trDirty) await store.set('translationsV2', trAll);
      if (qaDirty) await store.set('paperQaChunks', qaAll);

      // Merge annotations & paper reading notes
      const incomingAnn = incoming.paperAnnotations && typeof incoming.paperAnnotations === 'object' ? incoming.paperAnnotations : {};
      if (Object.keys(incomingAnn).length) {
        const annAll = await store.get('annotations', {});
        let annDirty = false;
        for (const [remotePid, list] of Object.entries(incomingAnn)) {
          const localPid = resolvePid(remotePid);
          if (!localPid || !Array.isArray(list)) continue;
          const existing = Array.isArray(annAll[localPid]) ? annAll[localPid] : [];
          const seenIds = new Set(existing.map(a => a.id));
          for (const a of list) {
            if (!a || (a.id && seenIds.has(a.id))) continue;
            existing.push({ ...a, id: a.id || uid('ann') });
            if (a.id) seenIds.add(a.id);
            annDirty = true;
          }
          annAll[localPid] = existing;
        }
        if (annDirty) await store.set('annotations', annAll);
      }

      const incomingPNotes = incoming.paperNotes && typeof incoming.paperNotes === 'object' ? incoming.paperNotes : {};
      if (Object.keys(incomingPNotes).length) {
        const pNotesAll = await store.get('paperNotes', {});
        let pnDirty = false;
        for (const [remotePid, pn] of Object.entries(incomingPNotes)) {
          const localPid = resolvePid(remotePid);
          if (!localPid || !pn || pNotesAll[localPid]?.text) continue;
          if (pn.text || pn.html) {
            pNotesAll[localPid] = pn;
            pnDirty = true;
          }
        }
        if (pnDirty) await store.set('paperNotes', pNotesAll);
      }

      if (trDirty || qaDirty) emit('papers:changed');
      return merged;
    },
    runLanSync: async (pairInput, pinInput = '') => {
      const ping = await bridge.pingLanSync(pairInput, pinInput);
      const headers = { 'X-Sparkseed-Pin': ping.pin, 'Content-Type': 'application/json', Accept: 'application/json' };
      const fetchWithTimeout = async (url, init, ms = 25_000) => {
        const ctrl = typeof AbortController !== 'undefined' ? new AbortController() : null;
        const timer = ctrl ? setTimeout(() => ctrl.abort(), ms) : null;
        try {
          return await fetchImpl(url, { ...init, signal: ctrl?.signal });
        } catch (err) {
          if (err?.name === 'AbortError') throw new Error('局域网同步传输超时，请确认 Wi-Fi 连接稳定后重试。');
          throw err;
        } finally {
          if (timer) clearTimeout(timer);
        }
      };
      // 1. Pull desktop snapshot (ideas, notes, papers, translations, block translations, annotations) into Mobile IDB
      const pullRes = await fetchWithTimeout(`${ping.url}/api/lan-sync/export`, { method: 'GET', headers });
      const pullJson = await pullRes.json().catch(() => ({}));
      if (!pullRes.ok || !pullJson.ok) throw new Error(pullJson.error || '拉取电脑端数据失败。');
      const pulled = await bridge.importPeerSyncBundle(pullJson.data || {});

      // 2. Push mobile snapshot (including mobile-translated papers & notes) back to Desktop SQLite
      const bundle = await bridge.exportPeerSyncBundle();
      const pushRes = await fetchWithTimeout(`${ping.url}/api/lan-sync/import`, {
        method: 'POST',
        headers,
        body: JSON.stringify({ data: bundle.data }),
      });
      const pushJson = await pushRes.json().catch(() => ({}));
      if (!pushRes.ok || !pushJson.ok) throw new Error(pushJson.error || '推送移动端数据到电脑失败。');

      const syncedAt = nowIso();
      await store.set('lanSyncConfig', { url: ping.url, lastSyncAt: syncedAt, lastDevice: ping.deviceName || 'Sparkseed 桌面端' });
      return {
        ok: true,
        deviceName: ping.deviceName || 'Sparkseed 桌面端',
        pulled,
        pushed: pushJson.merged || { ideas: 0, notes: 0, papers: 0, translations: 0 },
        syncedAt,
      };
    },
    openDataFolder: async () => { throw new Error('手机端请使用「偏好设置 → 全局与存储」中的 JSON 备份导出。'); },

    /* ---------------- Ideas & Socratic Discussion ---------------- */
    onChanged: cb => on('ideas:changed', cb),
    list: async () => clone(await listIdeasRaw()),
    create: async (input = {}, openDiscussion = false) => {
      const body = String(input.body || '').trim();
      if (!body) throw new Error('请先输入想法内容。');
      const now = nowIso();
      const idea = {
        id: uid('idea'),
        body,
        excerpt: String(input.excerpt || '').trim(),
        paper: String(input.paper || '').trim(),
        page: input.page ? String(input.page).trim() : '',
        paper_id: input.paper_id || input.paperId || '',
        created: now,
        updated: now,
        status: openDiscussion ? 'queued' : 'recorded',
        pinned_at: null,
        discussion: [],
        analysis: null,
        ratings: {},
      };
      const rows = await listIdeasRaw();
      rows.unshift(idea);
      await saveIdeasRaw(rows);
      if (openDiscussion) {
        void bridge.ask(idea.id, null).catch(() => {});
      }
      return clone(idea);
    },
    ask: async (id, response = null, preferredProvider = '') => {
      const rows = await listIdeasRaw();
      const idx = rows.findIndex(item => item.id === id);
      if (idx < 0) throw new Error('未找到对应的思辨记录。');
      const idea = rows[idx];

      if (response && idea.discussion?.length) {
        const last = idea.discussion.at(-1);
        if (last && !last.answer) {
          last.answer = response;
          last.answeredAt = nowIso();
        }
      }

      if (response?.stop) {
        idea.status = 'recorded';
        idea.updated = nowIso();
        await saveIdeasRaw(rows);
        return clone(idea);
      }

      let apiTarget;
      try {
        apiTarget = await resolveActiveApi(preferredProvider);
      } catch (err) {
        idea.status = 'paused';
        idea.error = err.message;
        idea.updated = nowIso();
        await saveIdeasRaw(rows);
        throw err;
      }

      activeAskControllers.get(id)?.abort();
      const ctrl = new AbortController();
      activeAskControllers.set(id, ctrl);
      idea.status = 'running';
      idea.error = null;
      idea.updated = nowIso();
      await saveIdeasRaw(rows);

      try {
        const profile = await store.get('researchProfile', defaultResearchProfile());
        const skills = (await store.get('skills', [])).filter(s => s.enabled);
        const question = await generateMobileQuestion(
          apiTarget.id,
          apiTarget.config,
          idea,
          ctrl.signal,
          { soul: profile?.soul?.text || '', memory: profile?.memory?.text || '' },
          skills,
          fetchImpl,
        );
        const latestRows = await listIdeasRaw();
        const cur = latestRows.find(item => item.id === id);
        if (!cur) return null;
        cur.discussion = [...(cur.discussion || []), { ...question, answer: null, created: nowIso() }];
        cur.status = 'waiting';
        cur.error = null;
        cur.updated = nowIso();
        await saveIdeasRaw(latestRows);
        return clone(cur);
      } catch (err) {
        const latestRows = await listIdeasRaw();
        const cur = latestRows.find(item => item.id === id);
        if (cur) {
          cur.status = ctrl.signal.aborted ? 'recorded' : 'failed';
          cur.error = ctrl.signal.aborted ? null : (err?.message || '追问生成失败');
          cur.updated = nowIso();
          await saveIdeasRaw(latestRows);
        }
        if (ctrl.signal.aborted) return clone(cur);
        throw err;
      } finally {
        if (activeAskControllers.get(id) === ctrl) activeAskControllers.delete(id);
      }
    },
    cancel: async id => {
      const ctrl = activeAskControllers.get(id);
      if (ctrl) ctrl.abort();
      const rows = await listIdeasRaw();
      const cur = rows.find(item => item.id === id);
      if (cur && ['queued', 'running'].includes(cur.status)) {
        cur.status = 'recorded';
        cur.updated = nowIso();
        await saveIdeasRaw(rows);
      }
      return Boolean(ctrl);
    },
    organizeIdea: async id => {
      const rows = await listIdeasRaw();
      const idea = rows.find(item => item.id === id);
      if (!idea) throw new Error('未找到思辨记录。');
      const { id: pid, config } = await resolveActiveApi();
      const result = await requestMobileJson(
        pid,
        config,
        '整理以下研究想法与讨论，返回 JSON：{"title":"简短标题","abstract":"一句话概述","hypothesis":"核心假设","open":["待验证问题"],"next":"下一步建议"}。',
        { body: idea.body, discussion: (idea.discussion || []).slice(-8) },
        undefined,
        null,
        fetchImpl,
      );
      idea.analysis = {
        title: String(result.title || '').slice(0, 80),
        abstract: String(result.abstract || '').slice(0, 400),
        hypothesis: String(result.hypothesis || '').slice(0, 400),
        open: Array.isArray(result.open) ? result.open.map(String).slice(0, 6) : [],
        next: String(result.next || '').slice(0, 400),
      };
      idea.updated = nowIso();
      await saveIdeasRaw(rows);
      return clone(idea);
    },
    rateIdea: async (id, field, rating) => {
      const rows = await listIdeasRaw();
      const idea = rows.find(item => item.id === id);
      if (!idea) return null;
      idea.ratings = { ...(idea.ratings || {}), [field]: rating };
      idea.updated = nowIso();
      await saveIdeasRaw(rows);
      return clone(idea);
    },
    pinIdea: async (id, pinned) => {
      const rows = await listIdeasRaw();
      const idea = rows.find(item => item.id === id);
      if (!idea) return null;
      idea.pinned_at = pinned ? nowIso() : null;
      await saveIdeasRaw(rows);
      return clone(idea);
    },
    removeIdea: async id => {
      const rows = await listIdeasRaw();
      await saveIdeasRaw(rows.filter(item => item.id !== id));
      return true;
    },
    listIdeaRelations: async () => clone(await store.get('ideaRelations', [])),
    decideIdeaRelation: async () => {},
    exportMemo: async id => {
      const rows = await listIdeasRaw();
      const idea = rows.find(item => item.id === id);
      if (!idea || typeof document === 'undefined') return false;
      const lines = [`# ${idea.analysis?.title || idea.body.slice(0, 36)}`, '', idea.body];
      for (const turn of idea.discussion || []) {
        lines.push('', `## ${turn.question}`);
        if (turn.answer) lines.push(String(turn.answer.selected?.join('；') || turn.answer.custom || JSON.stringify(turn.answer)));
      }
      const blob = new Blob([lines.join('\n')], { type: 'text/markdown;charset=utf-8' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `sparkseed-${id}.md`;
      a.click();
      setTimeout(() => URL.revokeObjectURL(url), 1000);
      return true;
    },

    /* ---------------- Evidence ---------------- */
    listEvidence: async ideaId => {
      const all = await store.get('evidence', {});
      return clone(all[ideaId] || []);
    },
    changeEvidence: async (ideaId, input = {}) => {
      const all = await store.get('evidence', {});
      const list = Array.isArray(all[ideaId]) ? all[ideaId] : [];
      const act = input.action;
      if (act === 'create' || act === 'add-claim') {
        const text = String(input.text || '').trim();
        if (text) list.unshift({ id: uid('claim'), text, links: [] });
      } else if (act === 'rename') {
        const claim = list.find(c => c.id === input.claimId);
        const text = String(input.text || '').trim();
        if (claim && text) claim.text = text;
      } else if (act === 'delete' || act === 'remove-claim') {
        const idx = list.findIndex(c => c.id === input.claimId);
        if (idx >= 0) list.splice(idx, 1);
      } else if (act === 'add-link') {
        const claim = list.find(c => c.id === input.claimId);
        if (claim) {
          claim.links = [...(claim.links || []), { id: uid('link'), ...(input.link || {}), available: true }];
        }
      } else if (act === 'edit') {
        const claim = list.find(c => c.id === input.claimId);
        const link = claim?.links?.find(l => l.id === input.linkId);
        if (link) {
          if (input.relation !== undefined) link.relation = input.relation;
          if (input.note !== undefined) link.note = String(input.note || '');
        }
      } else if (act === 'unlink' || act === 'remove-link') {
        const claim = list.find(c => c.id === input.claimId);
        if (claim) claim.links = (claim.links || []).filter(l => l.id !== input.linkId);
      }
      all[ideaId] = list;
      await store.set('evidence', all);
      return clone(list);
    },

    /* ---------------- Notebook & Notes ---------------- */
    getNotebook: async () => clone(await store.get('notebook', { html: '', text: '', updated: null })),
    saveNotebook: async value => {
      const saved = { html: String(value?.html || ''), text: String(value?.text || stripHtml(value?.html)), updated: nowIso() };
      await store.set('notebook', saved);
      return clone(saved);
    },
    listNotes: async (filter = {}) => {
      let rows = await listNotesRaw();
      if (filter?.sourceType) {
        rows = rows.filter(n => n.sourceType === filter.sourceType);
      }
      if (filter?.tag) {
        const targetTag = String(filter.tag).toLowerCase();
        rows = rows.filter(n => Array.isArray(n.tags) && n.tags.some(t => String(t).toLowerCase() === targetTag));
      }
      if (filter?.query) {
        const q = String(filter.query).toLowerCase();
        rows = rows.filter(n => `${n.title} ${n.text} ${(n.tags || []).join(' ')}`.toLowerCase().includes(q));
      }
      return clone(rows);
    },
    getNote: async id => clone((await listNotesRaw()).find(n => n.id === id) || null),
    saveNote: async input => {
      const rows = await listNotesRaw();
      const now = nowIso();
      const html = String(input?.html || '');
      const text = String(input?.text ?? stripHtml(html));
      const idx = rows.findIndex(n => n.id === input?.id);
      const record = {
        id: idx >= 0 ? rows[idx].id : (input?.id || uid('note')),
        title: String(input?.title || '未命名笔记').trim() || '未命名笔记',
        html,
        text,
        sourceType: input?.sourceType || (idx >= 0 ? rows[idx].sourceType : 'manual'),
        sourceId: input?.sourceId || (idx >= 0 ? rows[idx].sourceId : ''),
        tags: Array.isArray(input?.tags) ? input.tags.slice(0, 20) : [],
        pinned: idx >= 0 ? rows[idx].pinned : 0,
        created: idx >= 0 ? rows[idx].created : now,
        updated: now,
      };
      if (idx >= 0) rows[idx] = record;
      else rows.unshift(record);
      await saveNotesRaw(rows);
      return clone(record);
    },
    removeNote: async id => {
      const rows = await listNotesRaw();
      await saveNotesRaw(rows.filter(n => n.id !== id));
      return true;
    },
    pinNote: async (id, pinned) => {
      const rows = await listNotesRaw();
      const note = rows.find(n => n.id === id);
      if (!note) return null;
      note.pinned = pinned ? 1 : 0;
      note.updated = nowIso();
      await saveNotesRaw(rows);
      return clone(note);
    },
    getIdeaNote: async ideaId => {
      const map = await store.get('ideaNotes', {});
      return clone(map[ideaId] || { html: '', text: '', updated: null });
    },
    saveIdeaNote: async (ideaId, value) => {
      const map = await store.get('ideaNotes', {});
      map[ideaId] = { html: String(value?.html || ''), text: String(value?.text || stripHtml(value?.html)), updated: nowIso() };
      await store.set('ideaNotes', map);
      return clone(map[ideaId]);
    },
    onNotesChanged: cb => on('notes:changed', cb),

    /* ---------------- Papers & PDF Reader ---------------- */
    listPapers: async () => clone(await listPapersRaw()),
    importPaperFiles: async files => {
      const report = { added: 0, duplicates: 0, errors: [] };
      for (const file of files || []) {
        try {
          const buf = await file.arrayBuffer();
          const res = await importPdfArrayBuffer(file.name || 'document.pdf', new Uint8Array(buf));
          if (res.duplicate) report.duplicates++;
          else report.added++;
        } catch (err) {
          report.errors.push(`${file?.name || 'PDF'}：${err?.message || '解析失败'}`);
        }
      }
      return report;
    },
    importPapers: async () => {
      throw new Error('手机端不支持本地路径导入，请点击选择 PDF 文件导入。');
    },
    getFilePath: () => '',
    readPaperPdf: async id => {
      const bytes = await store.getPdf(id);
      if (!bytes) throw new Error('未在手机本地找到该 PDF 文件，请重新导入。');
      return bytes;
    },
    readPdfAsset: async () => new Uint8Array(0),
    getPaperPage: async (id, page) => {
      const pageNum = Number(page);
      if (!Number.isInteger(pageNum) || pageNum < 1) return null;
      const pageMap = await store.get('paperPages', {});
      const list = pageMap[id] || [];
      const row = list.find(p => p.page === pageNum);
      if (!row) return null;
      return { page: pageNum, text: String(row.text || '') };
    },
    searchPaper: async (id, query) => {
      const q = String(query || '').trim().toLowerCase();
      if (!q) return [];
      const pageMap = await store.get('paperPages', {});
      const list = pageMap[id] || [];
      const hits = [];
      for (const p of list) {
        const text = String(p.text || '');
        const lower = text.toLowerCase();
        const at = lower.indexOf(q);
        if (at >= 0) {
          const preview = text.slice(Math.max(0, at - 40), Math.min(text.length, at + q.length + 60));
          hits.push({ page: p.page, preview, snippet: preview });
        }
      }
      return hits.slice(0, 60);
    },
    retryPaper: async id => {
      const bytes = await store.getPdf(id);
      if (!bytes) throw new Error('本地无 PDF 原文数据。');
      const { parseMobilePdfBytes } = await import('./pdf-parser.mjs');
      const papers = await listPapersRaw();
      const paper = papers.find(p => p.id === id);
      if (!paper) throw new Error('未找到论文记录。');
      const parsed = await parseMobilePdfBytes(bytes, paper.filename);
      const pageMap = await store.get('paperPages', {});
      pageMap[id] = parsed.pages;
      await store.set('paperPages', pageMap);
      paper.page_count = parsed.pageCount;
      paper.status = parsed.status;
      paper.error = null;
      await savePapersRaw(papers);
      return clone(paper);
    },
    openPaper: async id => {
      const papers = await listPapersRaw();
      const paper = papers.find(p => p.id === id);
      if (paper?.source_url) openExternal(normalizeUrlForOpen(paper.source_url));
    },
    removePaper: async id => {
      await store.removePdf(id);
      const dropByPaperKey = async (kvKey, prefixMatch = false) => {
        const map = await store.get(kvKey, {});
        if (!map || typeof map !== 'object') return;
        let dirty = false;
        if (prefixMatch) {
          for (const k of Object.keys(map)) {
            if (k.startsWith(`${id}:`)) { delete map[k]; dirty = true; }
          }
        } else if (Object.hasOwn(map, id)) {
          delete map[id];
          dirty = true;
        }
        if (dirty) await store.set(kvKey, map);
      };
      await Promise.all([
        dropByPaperKey('paperPages'),
        dropByPaperKey('paperQaChunks'),
        dropByPaperKey('translationsV2'),
        dropByPaperKey('translationFailures'),
        dropByPaperKey('annotations'),
        dropByPaperKey('paperNotes'),
        dropByPaperKey('triage'),
        dropByPaperKey('glossary'),
        dropByPaperKey('quizzes'),
        dropByPaperKey('plains', true),
        dropByPaperKey('insights', true),
      ]);
      const comps = await store.get('paperComparisons', {});
      if (comps && typeof comps === 'object') {
        let dirty = false;
        for (const k of Object.keys(comps)) {
          if (k.split('|').includes(id)) { delete comps[k]; dirty = true; }
        }
        if (dirty) await store.set('paperComparisons', comps);
      }
      const papers = await listPapersRaw();
      await savePapersRaw(papers.filter(p => p.id !== id));
      return true;
    },
    saveArxivPaper: async () => { throw new Error('手机端请直接点击论文链接打开或导入 PDF 文件。'); },
    onPapersChanged: cb => on('papers:changed', cb),
    setPaperFavorite: async (id, value) => {
      const papers = await listPapersRaw();
      const p = papers.find(row => row.id === id);
      if (p) p.favorite = value ? 1 : 0;
      await savePapersRaw(papers);
    },
    setPaperRating: async (id, value) => {
      const papers = await listPapersRaw();
      const p = papers.find(row => row.id === id);
      if (p) p.rating = value;
      await savePapersRaw(papers);
    },
    setPaperReadStatus: async (id, value) => {
      const papers = await listPapersRaw();
      const p = papers.find(row => row.id === id);
      if (p) p.read_status = value;
      await savePapersRaw(papers);
    },
    listPaperCategories: async () => clone(await store.get('paperCategories', [])),
    savePaperCategory: async input => {
      const list = await store.get('paperCategories', []);
      const name = String(input?.name || '').trim().slice(0, 60);
      if (!name) return clone(list);
      const idx = list.findIndex(c => c.id === input?.id);
      const cat = {
        id: idx >= 0 ? input.id : uid('cat'),
        name,
        parentId: input?.parentId || null,
        color: input?.color || '#4a558c',
        count: idx >= 0 ? (list[idx].count || 0) : 0,
      };
      if (idx >= 0) list[idx] = cat;
      else list.push(cat);
      await store.set('paperCategories', list);
      emit('papers:changed');
      return clone(list);
    },
    removePaperCategory: async id => {
      const list = await store.get('paperCategories', []);
      const removed = new Set([id]);
      let grew = true;
      while (grew) {
        grew = false;
        for (const item of list) {
          if (item.parentId && removed.has(item.parentId) && !removed.has(item.id)) {
            removed.add(item.id);
            grew = true;
          }
        }
      }
      const next = list.filter(c => !removed.has(c.id));
      await store.set('paperCategories', next);
      const papers = await listPapersRaw();
      let dirty = false;
      for (const p of papers) {
        if ((p.categoryIds || []).some(cid => removed.has(cid))) {
          p.categoryIds = (p.categoryIds || []).filter(cid => !removed.has(cid));
          dirty = true;
        }
      }
      if (dirty) await store.set('papers', papers);
      emit('papers:changed');
      return clone(next);
    },
    assignPaperCategory: async (paperId, categoryId, assigned) => {
      const papers = await listPapersRaw();
      const p = papers.find(row => row.id === paperId);
      if (!p) return;
      const set = new Set(p.categoryIds || []);
      if (assigned) set.add(categoryId);
      else set.delete(categoryId);
      p.categoryIds = [...set];
      await savePapersRaw(papers);
    },
    getPaperRatingConfig: async () => clone(await store.get('paperRatingConfig', { custom: [] })),
    savePaperRatingConfig: async input => { await store.set('paperRatingConfig', clone(input || {})); },
    getJournalRating: async () => null,
    classifyPaper: async () => ({ categories: [] }),
    getPaperCitations: async () => ({ references: [], citations: [] }),
    comparePapers: async (ids = [], options = {}) => {
      const paperIds = [...new Set((Array.isArray(ids) ? ids : []).filter(Boolean))];
      const allPapers = await listPapersRaw();
      const byId = new Map(allPapers.map(p => [p.id, p]));
      const papers = paperIds.map(id => byId.get(id)).filter(Boolean);
      if (papers.length < 2) throw new Error('请选择至少 2 篇论文进行对比。');
      const cacheKey = paperIds.join('|');
      const cache = await store.get('paperComparisons', {});
      const metadata = [
        { label: '年份', values: papers.map(p => p.year ? String(p.year) : '—') },
        { label: '期刊/会议', values: papers.map(p => p.venue || '—') },
        { label: '阅读状态', values: papers.map(p => ({ unread: '未读', reading: '在读', done: '已读' }[p.read_status] || '未读')) },
      ];
      if (!options?.generate) {
        if (cache[cacheKey]) return clone(cache[cacheKey]);
        return { papers, metadata, rows: [], summary: '' };
      }
      const { id: pid, config } = await resolveActiveApi();
      const generated = await requestMobileJson(
        pid,
        config,
        '对比以下论文，返回 JSON：{"rows":[{"label":"研究问题","values":["..."],"difference":true}],"summary":"..."}。',
        { papers: papers.map(p => ({ title: p.title, author: p.author, year: p.year, venue: p.venue, abstract: String(p.abstract || '').slice(0, 400) })) },
        undefined,
        1536,
        fetchImpl,
      );
      const result = {
        papers,
        metadata,
        rows: Array.isArray(generated?.rows) ? generated.rows : [],
        summary: String(generated?.summary || ''),
      };
      cache[cacheKey] = result;
      await store.set('paperComparisons', cache);
      return clone(result);
    },

    /* ---------------- Online Search ---------------- */
    searchPapers: async (input = {}) => {
      const requestId = input.requestId || uid('search');
      const ctrl = new AbortController();
      activeSearchControllers.set(requestId, ctrl);
      try {
        const savedKeys = await store.get('paperSearchConfig', {});
        const res = await runMobilePaperSearch(input, { fetchImpl, signal: ctrl.signal, keys: savedKeys || {} });
        const sourceArray = Object.entries(res.sources || {}).map(([id, info]) => ({
          id,
          label: MOBILE_SEARCH_SOURCES.find(s => s.id === id)?.label || id,
          status: info?.ok ? 'ok' : 'error',
          count: info?.count || 0,
          error: info?.error || '',
        }));
        return {
          requestId,
          results: res.results || [],
          sources: sourceArray,
          warnings: res.warnings || [],
          rawCount: (res.results || []).length,
          flagshipCount: (res.results || []).filter(r => r.venueTier === 'top-journal' || r.venueTier === 'top-conf').length,
        };
      } finally {
        if (activeSearchControllers.get(requestId) === ctrl) activeSearchControllers.delete(requestId);
      }
    },
    cancelPaperSearch: async requestId => {
      const ctrl = activeSearchControllers.get(requestId);
      if (ctrl) ctrl.abort();
      return Boolean(ctrl);
    },
    analyzePaperDomain: async input => {
      const { id: pid, config } = await resolveActiveApi();
      return requestMobileJson(
        pid,
        config,
        '分析用户检索课题并推荐检索词，返回 JSON：{"preset":"all","keywords":["..."],"note":"..."}。',
        input,
        undefined,
        null,
        fetchImpl,
      );
    },
    enrichPaperMetrics: async () => ({}),
    aiRankPapers: async (input = {}) => {
      const { id: pid, config } = await resolveActiveApi();
      const papers = Array.isArray(input.papers) ? input.papers.slice(0, 20) : [];
      const res = await requestMobileJson(
        pid,
        config,
        '按查询相关性与标准给论文打分排序，返回 JSON：{"summary":"...","rankings":[{"id":"...","score":90,"reason":"..."}]}。',
        { query: input.query, criterion: input.criterion || '', papers: papers.map(p => ({ id: p.id, title: p.title, abstract: String(p.abstract || '').slice(0, 240) })) },
        undefined,
        1024,
        fetchImpl,
      );
      return {
        summary: String(res?.summary || '已完成排序。'),
        rankings: Array.isArray(res?.rankings) ? res.rankings : [],
        aiUsed: true,
        notice: '',
      };
    },
    synthesizeSearch: async (input = {}) => {
      const { id: pid, config } = await resolveActiveApi();
      const papers = Array.isArray(input.papers) ? input.papers.slice(0, 14) : [];
      const res = await requestMobileJson(
        pid,
        config,
        '基于论文列表生成简洁领域综述，返回 JSON：{"overview":"...","keyThemes":[{"label":"...","detail":"...","citations":[1]}]}。',
        { query: input.query, papers: papers.map((p, idx) => ({ idx: idx + 1, title: p.title, year: p.year, venue: p.venue, abstract: String(p.abstract || '').slice(0, 240) })) },
        undefined,
        1280,
        fetchImpl,
      );
      return {
        overview: String(res?.overview || res?.summary || ''),
        keyThemes: Array.isArray(res?.keyThemes) ? res.keyThemes : [],
        indexedIds: papers.map(p => p.id),
      };
    },
    importSearchResult: async (input = {}) => {
      const meta = input?.result && typeof input.result === 'object' ? input.result : input;
      const papers = await listPapersRaw();
      const existingById = input?.paperId ? papers.find(p => p.id === input.paperId) : null;
      const doi = String(meta?.doi || '').trim().toLowerCase();
      const arxiv = String(meta?.arxiv || meta?.arxiv_id || '').trim().toLowerCase();
      const existing = existingById
        || (doi ? papers.find(p => (p.doi || '').toLowerCase() === doi) : null)
        || (arxiv ? papers.find(p => (p.arxiv_id || '').toLowerCase() === arxiv) : null);
      if (existing) {
        return {
          paperId: existing.id,
          downloaded: existing.status !== 'linked',
          reason: existing.status === 'linked' ? '这篇论文已在库中，目前仅保存了题录信息。' : '',
        };
      }
      const record = {
        id: uid('paper'),
        filename: '',
        title: String(meta?.title || '未命名论文').trim(),
        author: Array.isArray(meta?.authors) ? meta.authors.join(', ') : String(meta?.author || ''),
        page_count: 0,
        status: 'linked',
        error: null,
        imported: nowIso(),
        doi: meta?.doi || '',
        arxiv_id: meta?.arxiv || meta?.arxiv_id || '',
        year: meta?.year || null,
        venue: meta?.venue || '',
        abstract: meta?.abstract || '',
        source_url: meta?.url || meta?.source_url || '',
        pdf_url: meta?.pdfUrl || meta?.pdf_url || '',
        favorite: 0,
        rating: null,
        read_status: 'unread',
        categoryIds: [],
      };
      papers.unshift(record);
      await savePapersRaw(papers);
      return {
        paperId: record.id,
        downloaded: false,
        reason: '已保存题录与官方链接；如需离线精读请从官方渠道下载后点击「导入 PDF」。',
      };
    },
    getPaperSearchConfig: async () => {
      const saved = await store.get('paperSearchConfig', null);
      const validIds = MOBILE_SEARCH_SOURCES.map(s => s.id);
      const rawSources = Array.isArray(saved?.sources) ? saved.sources : [];
      const sources = rawSources.map(s => typeof s === 'string' ? s : s?.id).filter(id => validIds.includes(id));
      return {
        sources: sources.length ? sources : MOBILE_SEARCH_SOURCES.filter(s => s.enabled).map(s => s.id),
        hasSemanticKey: Boolean(saved?.semanticKey),
        hasOpenAlexKey: Boolean(saved?.openalexKey),
        hasPubMedKey: Boolean(saved?.pubmedKey),
        hasCoreKey: Boolean(saved?.coreKey),
        hasTavilyKey: Boolean(saved?.tavilyKey),
        hasBraveKey: Boolean(saved?.braveKey),
      };
    },
    savePaperSearchConfig: async input => {
      const prev = await store.get('paperSearchConfig', {});
      await store.set('paperSearchConfig', { ...(prev || {}), ...(input || {}) });
    },
    getAcademicBrowserState: async () => ({ open: false, supported: false }),
    openAcademicBrowser: async ({ url } = {}) => { if (url) openExternal(normalizeUrlForOpen(url)); return { open: false }; },
    navigateAcademicBrowser: async () => ({ open: false }),
    captureAcademicBrowser: async () => { throw new Error('手机端不支持内置学术浏览器抓取。'); },
    closeAcademicBrowser: async () => ({ open: false }),
    onAcademicBrowserChanged: cb => on('academic-browser:changed', cb),

    /* ---------------- Annotations, Notes, Desk & Translation ---------------- */
    listAnnotations: async paperId => {
      const map = await store.get('annotations', {});
      return clone(map[paperId] || []);
    },
    saveAnnotation: async input => {
      const map = await store.get('annotations', {});
      const list = map[input.paperId] || [];
      const now = nowIso();
      const idx = list.findIndex(a => a.id === input.id);
      const item = { ...input, id: idx >= 0 ? input.id : (input.id || uid('ann')), created: idx >= 0 ? list[idx].created : now, updated: now };
      if (idx >= 0) list[idx] = item;
      else list.push(item);
      map[input.paperId] = list;
      await store.set('annotations', map);
      emit('annotations:changed', input.paperId);
      return clone(item);
    },
    removeAnnotation: async id => {
      const map = await store.get('annotations', {});
      for (const [paperId, list] of Object.entries(map)) {
        const next = list.filter(a => a.id !== id);
        if (next.length !== list.length) {
          map[paperId] = next;
          await store.set('annotations', map);
          emit('annotations:changed', paperId);
          return true;
        }
      }
      return false;
    },
    onAnnotationsChanged: cb => on('annotations:changed', cb),
    getPaperNote: async paperId => {
      const map = await store.get('paperNotes', {});
      return clone(map[paperId] || { html: '', text: '', updated: null });
    },
    savePaperNote: async (paperId, value) => {
      const map = await store.get('paperNotes', {});
      map[paperId] = { html: String(value?.html || ''), text: String(value?.text || stripHtml(value?.html)), updated: nowIso() };
      await store.set('paperNotes', map);
      emit('paper-notes:changed', paperId);
      return clone(map[paperId]);
    },
    onPaperNotesChanged: cb => on('paper-notes:changed', cb),
    getReaderLayout: async () => clone(await store.get('readerLayout', { left: 215, right: 300, leftOpen: false, rightOpen: false })),
    saveReaderLayout: async value => { await store.set('readerLayout', clone(value || {})); },
    getTriage: async paperId => {
      const saved = (await store.get('triage', {}))[paperId];
      return clone(saved || { type: '', context: '', correctness: '', contributions: '', clarity: '', decision: '', seconds: 0, updated: null });
    },
    saveTriage: async (paperId, value) => {
      const map = await store.get('triage', {});
      map[paperId] = { ...value, updated: nowIso() };
      await store.set('triage', map);
      return clone(map[paperId]);
    },
    getPlain: async (paperId, page) => {
      const map = await store.get('plains', {});
      return clone(map[`${paperId}:${page}`] || null);
    },
    generatePlain: async (paperId, page, refresh = false) => {
      const pageRow = await bridge.getPaperPage(paperId, page);
      const pageText = pageRow?.text || '';
      if (!pageText) throw new Error('该页暂无可解析文字。');
      const map = await store.get('plains', {});
      const key = `${paperId}:${page}`;
      if (!refresh && map[key]?.text) return clone(map[key]);
      const { id: pid, config } = await resolveActiveApi();
      const cleaned = prepareSourceForTranslation(pageText).slice(0, 4800);
      const text = await requestMobileApi(
        pid,
        config,
        `用通俗准确的简体中文概括第 ${page} 页的核心内容与论据（勿编造数字）：\n${cleaned}`,
        { maxTokens: null, fetchImpl },
      );
      const record = { paper_id: paperId, page, kind: 'plain', supported: 1, text: text.trim(), citations: [], created: nowIso() };
      map[key] = record;
      await store.set('plains', map);
      return clone(record);
    },
    getInsight: async (paperId, page, kind) => {
      const map = await store.get('insights', {});
      return clone(map[`${paperId}:${page}:${kind}`] || null);
    },
    saveInsight: async input => {
      const map = await store.get('insights', {});
      const key = `${input.paperId || input.paper_id}:${input.page}:${input.kind}`;
      map[key] = { ...input, updated: nowIso() };
      await store.set('insights', map);
      return clone(map[key]);
    },
    listGlossary: async paperId => clone((await store.get('glossary', {}))[paperId] || []),
    defineGlossary: async input => {
      const { id: pid, config } = await resolveActiveApi();
      const def = await requestMobileApi(
        pid,
        config,
        `请简洁准确解释论文术语「${input.term}」，如有上下文请结合解释：\n${String(input.quote || '').slice(0, 600)}`,
        { maxTokens: null, fetchImpl },
      );
      const map = await store.get('glossary', {});
      const list = map[input.paperId] || [];
      const item = { id: uid('gloss'), paper_id: input.paperId, term: input.term, definition: def.trim(), page: input.page || 1, quote: input.quote || '', created: nowIso() };
      list.unshift(item);
      map[input.paperId] = list;
      await store.set('glossary', map);
      return clone(item);
    },
    removeGlossary: async id => {
      const map = await store.get('glossary', {});
      for (const key of Object.keys(map)) {
        map[key] = (map[key] || []).filter(g => g.id !== id);
      }
      await store.set('glossary', map);
    },
    listQuiz: async paperId => clone((await store.get('quizzes', {}))[paperId] || []),
    generateQuiz: async paperId => {
      const pageMap = await store.get('paperPages', {});
      const text = (pageMap[paperId] || []).slice(0, 4).map(p => `[P${p.page}] ${p.text}`).join('\n').slice(0, 6000);
      if (!text) throw new Error('该论文暂无可用正文，无法生成自测题。');
      const { id: pid, config } = await resolveActiveApi();
      const res = await requestMobileJson(
        pid,
        config,
        '基于论文内容生成 3 道理解自测题，返回 JSON：{"cards":[{"question":"...","answer":"...","source_page":1,"source_quote":"..."}]}。',
        { text },
        undefined,
        1536,
        fetchImpl,
      );
      const map = await store.get('quizzes', {});
      const now = nowIso();
      const added = (res.cards || []).slice(0, 5).map(c => ({
        id: uid('quiz'),
        paper_id: paperId,
        question: String(c.question || ''),
        answer: String(c.answer || ''),
        source_page: Number(c.source_page) || 1,
        source_quote: String(c.source_quote || ''),
        due: now,
        interval: 0,
        ease: 2.5,
        reviews: 0,
      })).filter(c => c.question && c.answer);
      map[paperId] = [...added, ...(map[paperId] || [])];
      await store.set('quizzes', map);
      return clone(map[paperId]);
    },
    reviewQuiz: async (id, rating) => {
      const map = await store.get('quizzes', {});
      for (const list of Object.values(map)) {
        const card = list.find(c => c.id === id);
        if (card) {
          card.reviews = (card.reviews || 0) + 1;
          const prevInterval = Number(card.interval) || 0;
          const prevEase = Number(card.ease) || 2.5;
          if (rating === 'again' || rating === 1 || rating === 2) {
            card.interval = 0;
            card.ease = Math.max(1.3, prevEase - 0.2);
          } else if (rating === 'hard') {
            card.interval = Math.max(1, Math.round(Math.max(1, prevInterval) * 1.2));
            card.ease = Math.max(1.3, prevEase - 0.15);
          } else if (rating === 'easy' || rating === 4) {
            card.interval = prevInterval ? Math.max(4, Math.round(prevInterval * prevEase * 1.3)) : 4;
            card.ease = Math.min(3.2, prevEase + 0.15);
          } else if (rating === 'good' || (typeof rating === 'number' && rating >= 3)) {
            card.interval = prevInterval ? Math.max(2, Math.round(prevInterval * prevEase)) : 1;
          } else {
            card.interval = 0;
          }
          card.due = new Date(Date.now() + card.interval * 86400_000).toISOString();
          await store.set('quizzes', map);
          return clone(card);
        }
      }
      return null;
    },
    removeQuiz: async id => {
      const map = await store.get('quizzes', {});
      for (const key of Object.keys(map)) map[key] = (map[key] || []).filter(c => c.id !== id);
      await store.set('quizzes', map);
    },
    getTranslationStats: async () => ({ ...translationStats }),
    onTranslationStats: cb => on('translation:stats', cb),
    onTranslationBatch: cb => on('translation:batch', cb),
    getTranslationFailures: async paperId => {
      const map = await readTranslationFailuresMap();
      return clone(paperId ? (map[paperId] || []) : map);
    },
    clearTranslationFailures: async paperId => {
      const map = await readTranslationFailuresMap();
      if (paperId) delete map[paperId];
      else {
        for (const k of Object.keys(map)) delete map[k];
      }
      await store.set('translationFailures', map);
      return true;
    },
    exportTranslationDiagnostics: async paperId => {
      const failures = await bridge.getTranslationFailures(paperId);
      return {
        platform: 'mobile',
        exportedAt: nowIso(),
        stats: { ...translationStats },
        failureCount: Array.isArray(failures) ? failures.length : 0,
        failures,
      };
    },
    listPaperTranslations: async paperId => {
      const papers = await listPapersRaw();
      const paper = papers.find(p => p.id === paperId);
      const all = await readStructuredTranslations();
      const entry = all[paperId] || { pages: {}, blocks: {} };
      const translations = {};
      for (const [p, val] of Object.entries(entry.pages || {})) {
        if (val?.text) translations[p] = val.text;
        else if (typeof val === 'string') translations[p] = val;
      }
      return {
        pageCount: paper?.page_count || Object.keys(translations).length,
        translations,
        blocks: clone(entry.blocks || {}),
      };
    },
    translatePaperBlock: async (input = {}) => {
      const paperId = String(input.id || input.paperId || '').trim();
      const blockId = String(input.blockId || '').trim();
      const page = Number(input.page) || 1;
      const source = String(input.source ?? input.text ?? '').trim().slice(0, 8000);
      const kind = String(input.kind || '').trim();
      const force = input.force === true;
      const autoRetry = input.autoRetry !== false;
      const reqId = String(input.request || '').trim() || uid('trblk');
      if (!paperId || !blockId || !source) return null;

      const sourceHash = translationCacheKey(source, 'zh-CN');
      if (!force) {
        const all = await readStructuredTranslations();
        const saved = all[paperId]?.blocks?.[page]?.[blockId];
        if (saved?.text && saved.source_hash === sourceHash) {
          translationStats.cacheHits += 1;
          translationStats.estSavedTokens += estimateTokensRough(source) + LEGACY_SINGLE_PROMPT_OVERHEAD;
          return saved.text;
        }
      }

      const ctrl = new AbortController();
      activeTranslationControllers.get(reqId)?.abort();
      activeTranslationControllers.set(reqId, ctrl);
      try {
        const translated = await translateSingleOptimized(source, {
          signal: ctrl.signal,
          force,
          skipReferences: !force,
          kind,
          paperId,
          autoRetry,
        });
        if (ctrl.signal.aborted) return null;
        await saveBlockTranslationRecord(paperId, page, blockId, sourceHash, translated);
        await clearTranslationFailureItem(paperId, page, blockId);
        return translated;
      } catch (err) {
        if (ctrl.signal.aborted) return null;
        translationStats.failedItems += 1;
        await recordTranslationFailure({ paperId, page, blockId, reason: err?.message || '翻译失败', attempts: autoRetry ? 3 : 1 });
        throw err;
      } finally {
        if (activeTranslationControllers.get(reqId) === ctrl) activeTranslationControllers.delete(reqId);
      }
    },
    /**
     * Progressive batched page translation:
     * - Skips formulas/numbers/DOIs/URLs/Chinese/reference entries at 0 tokens.
     * - Masks inline LaTeX & URLs into compact placeholders to prevent corruption.
     * - Injects ONLY glossary terms that actually occur in the active batch.
     * - Streams each finished batch immediately via `translation:batch` and persists
     *   incrementally so partial network drops never lose already-translated text.
     * - Automatically retries transient failures and isolates persistent failed blocks.
     */
    translatePaperBlocksBatch: async (input = {}) => {
      const paperId = String(input.id || input.paperId || '').trim();
      const page = Number(input.page) || 1;
      const blocks = Array.isArray(input.blocks) ? input.blocks : [];
      const force = input.force === true;
      const skipReferences = input.skipReferences !== false;
      const autoRetry = input.autoRetry !== false;
      const reqId = String(input.request || '').trim() || uid('trbatch');
      if (!paperId || !blocks.length) {
        return { translated: {}, skipped: 0, cached: 0, failed: [], calls: 0, stats: { ...translationStats } };
      }

      const ctrl = new AbortController();
      activeTranslationControllers.get(reqId)?.abort();
      activeTranslationControllers.set(reqId, ctrl);

      try {
        const [all, globalCache, glossaryTerms] = await Promise.all([
          readStructuredTranslations(),
          readTranslationCache(),
          readGlossaryTermsForPaper(paperId),
        ]);
        const savedPageBlocks = all[paperId]?.blocks?.[page] || {};
        const results = {};
        const failed = [];
        const pending = [];
        const seenInBatch = new Map();
        let skipped = 0;
        let cached = 0;
        let calls = 0;

        const preSaveEntries = [];
        for (const blk of blocks) {
          const blockId = String(blk?.id || '').trim();
          const rawText = String(blk?.text ?? blk?.source ?? '').trim().slice(0, 8000);
          const kind = String(blk?.kind || '').trim();
          if (!blockId || !rawText) continue;
          const cleaned = prepareSourceForTranslation(rawText);
          const hash = translationCacheKey(cleaned, 'zh-CN');

          if (!force && savedPageBlocks[blockId]?.text && savedPageBlocks[blockId].source_hash === hash) {
            results[blockId] = savedPageBlocks[blockId].text;
            cached += 1;
            translationStats.cacheHits += 1;
            translationStats.estSavedTokens += estimateTokensRough(cleaned) + LEGACY_SINGLE_PROMPT_OVERHEAD;
            continue;
          }

          const skipCheck = shouldSkipTranslation(cleaned, { force, skipReferences, kind });
          if (skipCheck.skip) {
            results[blockId] = cleaned;
            skipped += 1;
            translationStats.skippedItems += 1;
            translationStats.estSavedTokens += estimateTokensRough(cleaned) + LEGACY_SINGLE_PROMPT_OVERHEAD;
            preSaveEntries.push({ blockId, hash, text: cleaned });
            await clearTranslationFailureItem(paperId, page, blockId);
            continue;
          }

          if (!force && globalCache[hash]?.text) {
            const text = globalCache[hash].text;
            results[blockId] = text;
            cached += 1;
            translationStats.cacheHits += 1;
            translationStats.estSavedTokens += estimateTokensRough(cleaned) + LEGACY_SINGLE_PROMPT_OVERHEAD;
            preSaveEntries.push({ blockId, hash, text });
            await clearTranslationFailureItem(paperId, page, blockId);
            continue;
          }

          if (seenInBatch.has(hash)) {
            seenInBatch.get(hash).push({ blockId, hash });
            cached += 1;
            translationStats.cacheHits += 1;
            translationStats.estSavedTokens += estimateTokensRough(cleaned) + LEGACY_SINGLE_PROMPT_OVERHEAD;
            continue;
          }

          seenInBatch.set(hash, [{ blockId, hash }]);
          pending.push({ id: blockId, hash, kind, text: cleaned });
        }
        if (preSaveEntries.length) {
          await saveBlockTranslationsBatch(paperId, page, preSaveEntries);
        }

        if (Object.keys(results).length) {
          emit('translation:batch', { paperId, page, request: reqId, blocks: clone(results) });
        }

        if (pending.length) {
          const { id: pid, config } = await resolveActiveApi();
          const batches = packTranslationBatches(pending, { maxBatchChars: 2200, maxItems: 10 });

          for (const batch of batches) {
            if (ctrl.signal.aborted) break;
            const batchUpdates = {};
            const batchSaveEntries = [];
            const batchCacheEntries = [];

            if (batch.length === 1) {
              const item = batch[0];
              try {
                const text = await translateSingleOptimized(item.text, {
                  signal: ctrl.signal, force: true, skipReferences, kind: item.kind, paperId, autoRetry,
                });
                calls += 1;
                batchCacheEntries.push([item.hash, text]);
                for (const dup of seenInBatch.get(item.hash) || []) {
                  results[dup.blockId] = text;
                  batchUpdates[dup.blockId] = text;
                  batchSaveEntries.push({ blockId: dup.blockId, hash: dup.hash, text });
                  await clearTranslationFailureItem(paperId, page, dup.blockId);
                }
              } catch (err) {
                if (ctrl.signal.aborted) break;
                failed.push({ blockId: item.id, page, reason: err?.message || '翻译失败' });
                translationStats.failedItems += 1;
                await recordTranslationFailure({ paperId, page, blockId: item.id, reason: err?.message || '翻译失败', attempts: autoRetry ? 3 : 1 });
              }
            } else {
              // Mask formulas & URLs/DOIs before sending the batch
              const protectedItems = batch.map(item => {
                const p = protectInlineTokens(item.text);
                if (p.tokens.length) translationStats.formulasProtected += p.tokens.length;
                return { ...item, maskedText: p.text, tokens: p.tokens };
              });
              const joinedOriginal = batch.map(b => b.text).join('\n');
              const matchingTerms = selectMatchingTerms(glossaryTerms, joinedOriginal);
              if (matchingTerms.length) translationStats.glossaryMatches += matchingTerms.length;

              const prompt = buildBatchTranslationPrompt(
                protectedItems.map(p => ({ id: p.id, text: p.maskedText })),
                matchingTerms,
              );
              translationStats.estSavedTokens += Math.max(0, (batch.length - 1) * LEGACY_SINGLE_PROMPT_OVERHEAD);

              let parsed = null;
              let terminalError = null;
              try {
                const callBatch = async attempt => {
                  if (attempt > 0) translationStats.retries += 1;
                  translationStats.calls += 1;
                  calls += 1;
                  translationStats.estInputTokens += estimateTokensRough(prompt);
                  const rawReply = await requestMobileApi(pid, config, prompt, { signal: ctrl.signal, maxTokens: null, fetchImpl });
                  translationStats.estOutputTokens += estimateTokensRough(rawReply);
                  return rawReply;
                };
                const rawReply = autoRetry
                  ? await retryWithBackoff(callBatch, { retries: 2, baseDelayMs: 350, signal: ctrl.signal })
                  : await callBatch(0);
                parsed = parseBatchTranslationArray(rawReply, batch.length);
              } catch (err) {
                if (ctrl.signal.aborted) break;
                if (!isRetryableTranslationError(err, ctrl.signal)) {
                  terminalError = err;
                }
                parsed = null;
              }

              if (terminalError) {
                for (const item of batch) {
                  failed.push({ blockId: item.id, page, reason: terminalError?.message || '翻译失败' });
                  translationStats.failedItems += 1;
                  await recordTranslationFailure({ paperId, page, blockId: item.id, reason: terminalError?.message || '翻译失败', attempts: 1 });
                }
                throw terminalError;
              } else if (parsed) {
                translationStats.batchedItems += batch.length;
                for (let i = 0; i < protectedItems.length; i++) {
                  const item = protectedItems[i];
                  const candidate = typeof parsed[i] === 'string' ? parsed[i].trim() : '';
                  if (!candidate) {
                    failed.push({ blockId: item.id, page, reason: '模型返回空译文' });
                    translationStats.failedItems += 1;
                    await recordTranslationFailure({ paperId, page, blockId: item.id, reason: '模型返回空译文', attempts: 1 });
                    continue;
                  }
                  const restored = restoreInlineTokens(candidate, item.tokens);
                  let trText = restored.text;
                  let validRestore = restored.ok;
                  if (!restored.ok && item.tokens.length) {
                    try {
                      trText = await translateSingleOptimized(item.text, {
                        signal: ctrl.signal, force: true, skipReferences, kind: item.kind, paperId, autoRetry,
                      });
                      calls += 1;
                      validRestore = true;
                    } catch {
                      validRestore = false;
                    }
                  }
                  if (!validRestore) {
                    failed.push({ blockId: item.id, page, reason: '公式占位符未完整恢复' });
                    translationStats.failedItems += 1;
                    await recordTranslationFailure({ paperId, page, blockId: item.id, reason: '公式占位符未完整恢复', attempts: 1 });
                    continue;
                  }
                  batchCacheEntries.push([item.hash, trText]);
                  for (const dup of seenInBatch.get(item.hash) || []) {
                    results[dup.blockId] = trText;
                    batchUpdates[dup.blockId] = trText;
                    batchSaveEntries.push({ blockId: dup.blockId, hash: dup.hash, text: trText });
                    await clearTranslationFailureItem(paperId, page, dup.blockId);
                  }
                }
              } else {
                // Fallback only on failed/malformed batch: isolate per-block errors so good blocks still succeed
                for (const item of batch) {
                  if (ctrl.signal.aborted) break;
                  try {
                    const trText = await translateSingleOptimized(item.text, {
                      signal: ctrl.signal, force: true, skipReferences, kind: item.kind, paperId, autoRetry,
                    });
                    calls += 1;
                    batchCacheEntries.push([item.hash, trText]);
                    for (const dup of seenInBatch.get(item.hash) || []) {
                      results[dup.blockId] = trText;
                      batchUpdates[dup.blockId] = trText;
                      batchSaveEntries.push({ blockId: dup.blockId, hash: dup.hash, text: trText });
                      await clearTranslationFailureItem(paperId, page, dup.blockId);
                    }
                  } catch (err) {
                    if (ctrl.signal.aborted) break;
                    failed.push({ blockId: item.id, page, reason: err?.message || '翻译失败' });
                    translationStats.failedItems += 1;
                    await recordTranslationFailure({ paperId, page, blockId: item.id, reason: err?.message || '翻译失败', attempts: autoRetry ? 3 : 1 });
                  }
                }
              }
            }

            if (batchSaveEntries.length) await saveBlockTranslationsBatch(paperId, page, batchSaveEntries);
            if (batchCacheEntries.length) await putTranslationCache(batchCacheEntries);
            if (Object.keys(batchUpdates).length) {
              emit('translation:batch', { paperId, page, request: reqId, blocks: clone(batchUpdates) });
            }
            emit('translation:stats', { ...translationStats });
          }
        }

        emit('translation:stats', { ...translationStats });
        return {
          translated: results,
          skipped,
          cached,
          failed,
          calls,
          stats: { ...translationStats },
        };
      } finally {
        if (activeTranslationControllers.get(reqId) === ctrl) activeTranslationControllers.delete(reqId);
      }
    },
    translatePaper: async (input = {}) => {
      const paperId = String(input.id || input.paperId || '').trim();
      const page = Number(input.page) || 1;
      const lookup = input.lookup === true;
      const isSelection = typeof input.selection === 'string' && input.selection.trim().length > 0;
      const reqId = String(input.request || '').trim() || uid('trpage');
      if (!paperId || !Number.isSafeInteger(page) || page < 1) return null;

      let source = '';
      if (isSelection) {
        source = input.selection.trim();
      } else {
        const pageRow = await bridge.getPaperPage(paperId, page);
        source = pageRow?.text || '';
      }
      if (!source) return null;
      if (source.length > 24000) throw new Error('选区过长，请缩小选择范围。');

      const hash = translationCacheKey(source, 'zh-CN');
      const all = await readStructuredTranslations();
      const savedPage = !isSelection ? all[paperId]?.pages?.[page] : null;
      if (savedPage?.text && savedPage.source_hash === hash) {
        return savedPage.text;
      }
      if (lookup) {
        const cache = await readTranslationCache();
        return cache[hash]?.text || null;
      }

      // Skip full reference pages automatically during full-page/paper translation to save thousands of tokens
      if (!isSelection && input.force !== true && isReferenceHeavyPage(source)) {
        translationStats.skippedItems += 1;
        translationStats.estSavedTokens += estimateTokensRough(source) + LEGACY_SINGLE_PROMPT_OVERHEAD;
        const msg = '（已跳过参考文献页以节省 Token；如需翻译请划选具体条目。）';
        return msg;
      }

      const ctrl = new AbortController();
      activeTranslationControllers.get(reqId)?.abort();
      activeTranslationControllers.set(reqId, ctrl);
      try {
        const text = await translateSingleOptimized(source, {
          signal: ctrl.signal,
          force: input.force === true,
          skipReferences: !isSelection,
        });
        if (ctrl.signal.aborted) return null;
        if (!isSelection) {
          await savePageTranslationRecord(paperId, page, hash, text, source);
        }
        return text;
      } catch (err) {
        if (ctrl.signal.aborted) return null;
        throw err;
      } finally {
        if (activeTranslationControllers.get(reqId) === ctrl) activeTranslationControllers.delete(reqId);
      }
    },
    onFullTranslationProgress: cb => on('papers:full-translation-progress', cb),
    getPaperQaStatus: async paperId => getPaperQaStatusInternal(String(paperId || '').trim()),
    translatePaperFull: async (input = {}) => {
      const paperId = String(input.id || input.paperId || '').trim();
      const reqId = String(input.request || '').trim() || uid('trfull');
      const skipReferences = input.skipReferences !== false;
      const force = input.force === true;
      const maxPages = Number.isInteger(input.pageLimit) && input.pageLimit > 0 ? input.pageLimit : 0;
      const papers = await listPapersRaw();
      const paper = papers.find(p => p.id === paperId);
      if (!paper) throw new Error('论文不存在。');
      await resolveActiveApi();

      const ctrl = new AbortController();
      activeTranslationControllers.get(reqId)?.abort();
      activeTranslationControllers.set(reqId, ctrl);
      const pageMap = await store.get('paperPages', {});
      const pages = Array.isArray(pageMap[paperId]) ? pageMap[paperId] : [];
      const totalPages = Number(paper.page_count) || pages.length;
      const targetTotal = maxPages > 0 ? Math.min(totalPages, maxPages) : totalPages;
      let done = 0;
      let cached = 0;
      let skipped = 0;
      const failedPages = [];
      const emitProgress = (page, status, message = '') => {
        emit('papers:full-translation-progress', {
          paperId, request: reqId, done, total: targetTotal, page, cached, skipped,
          failed: failedPages.length, status, message,
        });
      };

      try {
        emitProgress(0, 'running', `准备解析并翻译全文（共 ${targetTotal} 页）`);
        for (let page = 1; page <= targetTotal; page++) {
          if (ctrl.signal.aborted) break;
          const source = String(pages.find(p => p.page === page)?.text || '').trim();
          if (!source) {
            skipped += 1;
            done += 1;
            emitProgress(page, 'running', `第 ${page} 页无可用文本，已跳过`);
            continue;
          }
          if (skipReferences && (isLikelyReferencePageText(source) || isReferenceHeavyPage(source))) {
            skipped += 1;
            done += 1;
            await upsertQaChunk(paperId, page, source, '');
            emitProgress(page, 'running', `第 ${page} 页为参考文献页，已跳过翻译并保留原文索引`);
            continue;
          }
          const hash = translationCacheKey(source, 'zh-CN');
          const all = await readStructuredTranslations();
          const saved = !force ? all[paperId]?.pages?.[page] : null;
          if (saved?.text && saved.source_hash === hash) {
            await upsertQaChunk(paperId, page, source, saved.text);
            cached += 1;
            done += 1;
            emitProgress(page, 'running', `第 ${page} 页命中本地数据库缓存`);
            continue;
          }
          try {
            const text = await translateSingleOptimized(source.slice(0, 24000), {
              signal: ctrl.signal, force, skipReferences, paperId, autoRetry: input.autoRetry !== false,
            });
            if (ctrl.signal.aborted) break;
            await savePageTranslationRecord(paperId, page, hash, text, source);
            done += 1;
            emitProgress(page, 'running', `第 ${page} 页已翻译并写入本地数据库`);
          } catch (err) {
            if (ctrl.signal.aborted) break;
            await upsertQaChunk(paperId, page, source, '');
            failedPages.push({ page, error: err?.message || '翻译失败' });
            done += 1;
            emitProgress(page, 'running', `第 ${page} 页翻译失败，已保留原文并继续`);
          }
        }
        const status = await getPaperQaStatusInternal(paperId);
        const stopped = ctrl.signal.aborted;
        emitProgress(done, stopped ? 'cancelled' : 'done', stopped ? '已停止全文入库' : `全文入库完成（已索引 ${status.indexedPages}/${status.pageCount} 页）`);
        emit('translation:stats', { ...translationStats });
        return { ...status, request: reqId, done, total: targetTotal, cached, skipped, failedPages, stopped };
      } finally {
        if (activeTranslationControllers.get(reqId) === ctrl) activeTranslationControllers.delete(reqId);
      }
    },
    askPaperQuestion: async (input = {}) => {
      const paperId = String(input.id || input.paperId || '').trim();
      const question = String(input.question || '').trim().slice(0, 2000);
      if (!question) throw new Error('请输入要提问的问题。');
      const { id: pid, config } = await resolveActiveApi();
      const papers = await listPapersRaw();
      const paper = papers.find(p => p.id === paperId) || null;
      let chunks = await buildQaChunkList(paperId);
      if (paperId && !chunks.length && paper) {
        const [pageMap, trAll] = await Promise.all([store.get('paperPages', {}), readStructuredTranslations()]);
        const list = Array.isArray(pageMap[paperId]) ? pageMap[paperId] : [];
        const trPages = trAll[paperId]?.pages || {};
        const trBlocks = trAll[paperId]?.blocks || {};
        const rowsToUpsert = [];
        for (const row of list) {
          const zh = trPages[row.page]?.text || stitchPageBlockTranslations(trBlocks[row.page] || {});
          if (row.text || zh) rowsToUpsert.push({ page: row.page, sourceText: row.text || '', translatedText: zh });
        }
        await upsertQaChunksBatch(paperId, rowsToUpsert);
        chunks = await buildQaChunkList(paperId);
      }
      const snippets = retrievePaperQaSnippets({ chunks, query: question, activePaperId: paperId, maxChunks: 6, maxChars: 5400 });
      const prompt = buildPaperQaPrompt({
        title: paper?.title || '',
        question,
        snippets,
        history: Array.isArray(input.history) ? input.history : [],
      });
      const answer = await requestMobileApi(pid, config, prompt, { maxTokens: null, fetchImpl });
      const citedPages = extractCitedPages(answer, snippets.map(s => s.page));
      return {
        answer: String(answer || '').trim(),
        citations: snippets.filter(s => !citedPages.length || citedPages.includes(s.page)).map(s => ({
          paperId: s.paperId,
          title: s.title,
          page: s.page,
          excerpt: (s.translatedText || s.sourceText || '').slice(0, 160),
        })),
      };
    },
    stopPaperTranslation: async requestId => {
      if (requestId) {
        const ctrl = activeTranslationControllers.get(String(requestId).trim());
        if (ctrl) {
          ctrl.abort();
          activeTranslationControllers.delete(String(requestId).trim());
          return true;
        }
        return false;
      }
      for (const ctrl of activeTranslationControllers.values()) ctrl.abort();
      activeTranslationControllers.clear();
      return true;
    },

    /* ---------------- LaTeX Writing ---------------- */
    renderLatexPdf: async () => {
      throw new Error('手机端请使用内置实时分页预览或导出 .tex / 打印为 PDF。');
    },
    assistLatex: async input => {
      const { id: pid, config } = await resolveActiveApi();
      return requestMobileApi(
        pid,
        config,
        `你是学术 LaTeX 写作助手。根据指令修改或建议 LaTeX 内容，直接输出改进后的结果：\n指令：${input?.instruction || '润色表达'}\n内容：\n${String(input?.text || '').slice(0, 8000)}`,
        { maxTokens: 2048, fetchImpl },
      );
    },

    /* ---------------- Studio ---------------- */
    getStudioSettings: async () => clone(await store.get('studioSettings', { mode: 'api', preset: 'nature' })),
    configureStudio: async input => { await store.set('studioSettings', clone(input || {})); return clone(input || {}); },
    listStudioProjects: async () => ({ projects: clone(await store.get('studioProjects', [])), generating: null }),
    getStudioProject: async id => clone((await store.get('studioProjects', [])).find(p => p.id === id) || null),
    getStudioArtifact: async id => clone((await store.get('studioArtifacts', {}))[id] || null),
    createStudioProject: async input => {
      const list = await store.get('studioProjects', []);
      const now = nowIso();
      const proj = { id: uid('sp'), title: input?.title || '未命名图稿', draft: input?.draft || {}, versions: [], archived: false, created: now, updated: now };
      list.unshift(proj);
      await store.set('studioProjects', list);
      emit('studio:changed');
      return proj.id;
    },
    renameStudioProject: async (id, title) => {
      const list = await store.get('studioProjects', []);
      const p = list.find(row => row.id === id);
      if (p) { p.title = title; p.updated = nowIso(); await store.set('studioProjects', list); emit('studio:changed'); }
      return clone(p);
    },
    saveStudioDraft: async (id, draft) => {
      const list = await store.get('studioProjects', []);
      const p = list.find(row => row.id === id);
      if (p) { p.draft = draft; p.updated = nowIso(); await store.set('studioProjects', list); }
      return clone(p);
    },
    archiveStudioProject: async (id, archived) => {
      const list = await store.get('studioProjects', []);
      const p = list.find(row => row.id === id);
      if (p) { p.archived = Boolean(archived); p.updated = nowIso(); await store.set('studioProjects', list); emit('studio:changed'); }
    },
    removeStudioProject: async id => {
      const list = await store.get('studioProjects', []);
      const next = list.filter(p => p.id !== id);
      await store.set('studioProjects', next);
      emit('studio:changed');
      return { projects: clone(next), generating: null };
    },
    onStudioChanged: cb => on('studio:changed', cb),
    onFlowProgress: cb => on('studio:flow-progress', cb),
    generateStudio: async () => { throw new Error('请在「科研制图」中使用数据图/Draw.io 画板，或在桌面端运行多角色矢量渲染管线。'); },
    reviewStudioFigure: async input => {
      const { id: pid, config } = await resolveActiveApi();
      return requestMobileJson(pid, config, '审校科研图表规范，返回 JSON：{"score":80,"issues":["..."],"suggestions":["..."]}。', input, undefined, 1024, fetchImpl);
    },
    splitStudioFlow: async description => {
      const { id: pid, config } = await resolveActiveApi();
      return requestMobileJson(pid, config, '把科研流程描述拆成步骤，返回 JSON：{"steps":[{"title":"...","detail":"..."}]}。', { description }, undefined, 1024, fetchImpl);
    },
    flowAssembly: async () => ({ steps: [] }),
    cancelStudio: async () => false,
    exportStudio: async () => false,

    /* ---------------- Research Profile, Memory, Automation & Skills ---------------- */
    getResearchProfile: async () => clone(await store.get('researchProfile', defaultResearchProfile())),
    saveResearchSection: async change => {
      const profile = await store.get('researchProfile', defaultResearchProfile());
      const section = change?.section === 'memory' ? 'memory' : 'soul';
      const cur = profile[section] || { text: '', revision: 0, savedAt: null, history: [] };
      const history = [{ text: cur.text, revision: cur.revision, savedAt: cur.savedAt }, ...(cur.history || [])].slice(0, 12);
      profile[section] = { text: String(change?.text || ''), revision: (cur.revision || 0) + 1, savedAt: nowIso(), history };
      await store.set('researchProfile', profile);
      emit('memory:changed');
      return clone(profile);
    },
    listMemoryEntries: async () => clone(await store.get('memoryEntries', [])),
    approveObservation: async (ideaId, text) => {
      const entries = await store.get('memoryEntries', []);
      entries.unshift({ id: uid('mem'), text: String(text || ''), reason: '讨论', idea_id: ideaId, status: 'active', created: nowIso(), kind: 'fact', strength: 1, hits: 1, pinned: 0 });
      await store.set('memoryEntries', entries);
      emit('memory:changed');
    },
    listLearnedResearch: async () => [],
    changeMemoryEntry: async (id, action, text) => {
      let entries = await store.get('memoryEntries', []);
      if (action === 'add') {
        const value = String(text || '').trim();
        if (value) entries.unshift({ id: uid('mem'), text: value, reason: '手动添加', idea_id: '', status: 'active', created: nowIso(), kind: 'fact', strength: 1, hits: 1, pinned: 0 });
      } else if (action === 'remove') {
        entries = entries.filter(e => e.id !== id);
      } else if (action === 'withdrawn' || action === 'active') {
        const row = entries.find(e => e.id === id);
        if (row) row.status = action;
      } else if (action === 'edit') {
        const row = entries.find(e => e.id === id);
        if (row && text !== undefined) row.text = String(text);
      } else {
        const row = entries.find(e => e.id === id);
        if (row && text !== undefined) row.text = String(text);
      }
      await store.set('memoryEntries', entries);
      emit('memory:changed');
      return clone(entries);
    },
    listMemorySummaries: async () => clone(await store.get('memorySuggestions', [])),
    summarizeMemory: async ideaId => {
      const idea = (await listIdeasRaw()).find(i => i.id === ideaId);
      if (!idea) throw new Error('未找到讨论记录。');
      const { id: pid, config } = await resolveActiveApi();
      const res = await requestMobileJson(
        pid,
        config,
        '从讨论中提炼最多 2 条可复用研究记忆建议，返回 JSON：{"suggestions":[{"text":"...","kind":"habit|method|direction","evidence":"..."}]}。',
        { body: idea.body, discussion: (idea.discussion || []).slice(-6) },
        undefined,
        768,
        fetchImpl,
      );
      const list = await store.get('memorySuggestions', []);
      const added = (res.suggestions || []).slice(0, 2).map(s => ({
        id: uid('ms'), text: String(s.text || ''), kind: s.kind || 'method', evidence: String(s.evidence || ''),
        idea_id: ideaId, confidence: 0.8, status: 'pending', created: nowIso(), updated: nowIso(),
      })).filter(s => s.text);
      await store.set('memorySuggestions', [...added, ...list]);
      emit('memory:changed');
      return clone(added);
    },
    decideMemorySuggestion: async (id, action) => {
      const list = await store.get('memorySuggestions', []);
      const row = list.find(s => s.id === id);
      if (row) {
        row.status = action === 'accept' ? 'accepted' : 'ignored';
        row.updated = nowIso();
        await store.set('memorySuggestions', list);
        if (action === 'accept') await bridge.approveObservation(row.idea_id, row.text);
        else emit('memory:changed');
      }
    },
    getMemoryAuto: async () => Boolean(await store.get('memoryAuto', false)),
    setMemoryAuto: async value => { await store.set('memoryAuto', Boolean(value)); },
    pinMemory: async (id, pinned) => {
      const entries = await store.get('memoryEntries', []);
      const row = entries.find(e => e.id === id);
      if (row) { row.pinned = pinned ? 1 : 0; await store.set('memoryEntries', entries); emit('memory:changed'); }
      return clone(entries);
    },
    previewMemoryConsolidation: async () => {
      const count = (await store.get('memoryEntries', [])).length;
      return { groups: [], before: count, after: count };
    },
    applyMemoryConsolidation: async () => clone(await store.get('memoryEntries', [])),
    onMemoryChanged: cb => on('memory:changed', cb),

    getAutomation: async () => clone(await store.get('automation', defaultAutomation())),
    saveAutomation: async input => {
      const current = await store.get('automation', defaultAutomation());
      const next = { ...defaultAutomation(), ...(current || {}), ...(input || {}) };
      await store.set('automation', next);
      emit('automation:changed', next);
      return clone(next);
    },
    scanAutomation: async () => bridge.getAutomation(),
    approveAutomation: async () => bridge.getAutomation(),
    retryAutomation: async () => bridge.getAutomation(),
    dismissAutomation: async () => bridge.getAutomation(),
    onAutomationChanged: cb => on('automation:changed', cb),

    listSkills: async () => clone(await store.get('skills', [])),
    findSkills: async () => [],
    downloadSkill: async () => { throw new Error('手机端暂不支持从远程 URL 下载技能文件，请直接粘贴或新建。'); },
    saveSkill: async change => {
      const list = await store.get('skills', []);
      const idx = list.findIndex(s => s.id === change?.id);
      const skill = {
        id: idx >= 0 ? change.id : uid('sk'),
        name: String(change?.name || '未命名技能').trim().slice(0, 80),
        description: String(change?.description || '').slice(0, 280),
        text: String(change?.text || '').slice(0, 12000),
        scope: change?.scope === 'studio' ? 'studio' : 'research',
        enabled: change?.enabled !== false,
        origin: change?.origin || '本地创建',
      };
      if (idx >= 0) list[idx] = skill;
      else list.unshift(skill);
      await store.set('skills', list);
      return clone(skill);
    },
    removeSkill: async id => {
      const list = await store.get('skills', []);
      await store.set('skills', list.filter(s => s.id !== id));
    },
    importSkill: async () => { throw new Error('手机端请直接点击「新建技能」粘贴 SKILL.md 内容。'); },
    draftSkill: async ideaId => {
      const idea = (await listIdeasRaw()).find(i => i.id === ideaId);
      if (!idea) throw new Error('未找到讨论记录。');
      const { id: pid, config } = await resolveActiveApi();
      return requestMobileJson(
        pid,
        config,
        '把讨论提炼为可复用研究技能，返回 JSON：{"name":"简短名称","description":"适用情境","text":"Markdown 技能正文"}。',
        { body: idea.body, discussion: (idea.discussion || []).slice(-10) },
        undefined,
        1536,
        fetchImpl,
      );
    },

    listSources: async () => clone(MOBILE_SEARCH_SOURCES),
    saveSource: async () => {},
    runSource: async (id, query, options = {}) => {
      const mode = typeof options === 'string' ? options : options?.mode;
      if (mode === 'mcp') {
        throw new Error('手机端请在「Agent 工作台 → MCP 服务」中配置远程 HTTP MCP。');
      }
      const res = await runMobilePaperSearch({ query, sources: id && MOBILE_SEARCH_SOURCES.some(s => s.id === id) ? [id] : undefined }, { fetchImpl });
      return {
        source: id || 'openalex',
        entries: (res.results || []).map(r => ({
          title: r.title || '未命名论文',
          url: r.url || r.pdfUrl || '',
          description: [r.venue, r.year, r.abstract].filter(Boolean).join(' · ').slice(0, 320),
        })),
        text: '',
        tool: 'HTTP API',
      };
    },
    openSourceSearch: async (_id, query) => { openExternal(`https://scholar.google.com/scholar?q=${encodeURIComponent(query || '')}`); },
    openScholar: async query => { openExternal(`https://scholar.google.com/scholar?q=${encodeURIComponent(query || '')}`); },
    openSourceLink: async url => { openExternal(normalizeUrlForOpen(url)); },

    /* ---------------- Research Work Queue ---------------- */
    listResearchWork: async id => {
      const rows = await store.get('researchWork', []);
      return clone(id ? rows.filter(r => r.idea_id === id) : rows);
    },
    researchDashboard: async () => clone(await store.get('researchWork', [])),
    workHealth: async () => ({ effects: [], receipts: [] }),
    removeResearchWork: async id => {
      const rows = await store.get('researchWork', []);
      await store.set('researchWork', rows.filter(r => r.id !== id));
      emit('work:changed');
    },
    startResearchWork: async (ideaId, kind, question) => {
      const rows = await store.get('researchWork', []);
      const job = {
        id: uid('work'),
        idea_id: ideaId,
        kind: kind || 'initial',
        status: 'ready',
        error: null,
        created: nowIso(),
        stage: 'organize',
        question: typeof question === 'string' ? question.trim() : '',
        progress: { stage: 'organize', result: { assessment: '手机端已记录研究任务；如需在线检索文献，请前往「文献库 → 在线检索」。', cards: [], papers: [] } },
      };
      rows.unshift(job);
      await store.set('researchWork', rows);
      emit('work:changed');
      return clone(job);
    },
    setResearchWorkState: async () => {},
    combineResearchIdeas: async () => null,
    draftCombination: async () => null,
    decideResearchMemory: async () => {},
    setAutomaticResearch: async enabled => { await store.set('automaticResearch', Boolean(enabled)); },
    onResearchWorkChanged: cb => on('work:changed', cb),
    onOpenResearchWork: cb => on('work:open', cb),

    /* ---------------- Dictation & Clipboard ---------------- */
    readClipboard: async () => {
      try {
        if (typeof navigator !== 'undefined' && navigator.clipboard?.readText) {
          return await navigator.clipboard.readText();
        }
      } catch { /* permission denied or unavailable */ }
      return '';
    },
    dictate: async id => {
      const Recognition = typeof globalThis !== 'undefined'
        ? (globalThis.SpeechRecognition || globalThis.webkitSpeechRecognition)
        : null;
      if (!Recognition) {
        throw new Error('当前手机浏览器不支持实时语音听写，请使用系统输入法语音按键。');
      }
      return new Promise((resolve, reject) => {
        const rec = new Recognition();
        rec.lang = 'zh-CN';
        rec.interimResults = false;
        rec.maxAlternatives = 1;
        let settled = false;
        activeDictations.set(id, () => {
          if (!settled) { settled = true; try { rec.stop(); } catch {} resolve(''); }
        });
        rec.onresult = event => {
          const text = event?.results?.[0]?.[0]?.transcript || '';
          if (!settled) { settled = true; activeDictations.delete(id); resolve(text); }
        };
        rec.onerror = event => {
          if (!settled) { settled = true; activeDictations.delete(id); reject(new Error(event?.error || '语音识别失败')); }
        };
        rec.onend = () => {
          if (!settled) { settled = true; activeDictations.delete(id); resolve(''); }
        };
        try { rec.start(); } catch (err) { activeDictations.delete(id); reject(err); }
      });
    },
    stopDictation: async id => {
      const stop = activeDictations.get(id);
      if (stop) { activeDictations.delete(id); stop(); }
    },

    /* ---------------- Agent Workbench (API Key Only!) ---------------- */
    listAgentSessions: async mode => {
      const rows = await listSessionsRaw();
      return rows.filter(s => !mode || s.mode === mode).map(pickSessionSummary);
    },
    getAgentSession: async id => clone((await listSessionsRaw()).find(s => s.id === id) || null),
    createAgentSession: async ({ mode = 'chat', title = '', cwd = '' } = {}) => {
      const rows = await listSessionsRaw();
      const now = nowIso();
      const s = {
        id: uid('as'),
        mode: mode === 'work' ? 'work' : 'chat',
        title: title || (mode === 'work' ? '新工作会话' : '新对话'),
        cwd: '',
        created: now,
        updated: now,
        messages: [],
      };
      rows.unshift(s);
      await saveSessionsRaw(rows);
      return clone(s);
    },
    updateAgentSession: async (id, patch = {}) => {
      const rows = await listSessionsRaw();
      const s = rows.find(item => item.id === id);
      if (!s) return null;
      if (typeof patch.title === 'string') s.title = patch.title.slice(0, 120);
      if (patch.mode === 'chat' || patch.mode === 'work') s.mode = patch.mode;
      s.updated = nowIso();
      await saveSessionsRaw(rows);
      return pickSessionSummary(s);
    },
    removeAgentSession: async id => {
      const rows = await listSessionsRaw();
      await saveSessionsRaw(rows.filter(s => s.id !== id));
      return true;
    },
    branchAgentSession: async (sessionId, messageId) => {
      const rows = await listSessionsRaw();
      const src = rows.find(s => s.id === sessionId);
      if (!src) throw new Error('未找到原会话。');
      const idx = src.messages.findIndex(m => m.id === messageId);
      if (idx < 0) throw new Error('未找到分支节点消息。');
      const now = nowIso();
      const branched = {
        id: uid('as'),
        mode: src.mode,
        title: `${src.title}（分支）`.slice(0, 120),
        cwd: '',
        parentId: src.id,
        created: now,
        updated: now,
        messages: clone(src.messages.slice(0, idx + 1)),
      };
      rows.unshift(branched);
      await saveSessionsRaw(rows);
      return clone(branched);
    },
    rewindAgentSession: async (sessionId, messageId, opts = {}) => {
      const rows = await listSessionsRaw();
      const src = rows.find(s => s.id === sessionId);
      if (!src) throw new Error('未找到会话。');
      const idx = src.messages.findIndex(m => m.id === messageId);
      if (idx < 0) throw new Error('未找到回退节点。');
      const keepCount = opts.inclusive ? idx : idx + 1;
      const removedCount = Math.max(0, src.messages.length - keepCount);
      src.messages = src.messages.slice(0, keepCount);
      src.updated = nowIso();
      await saveSessionsRaw(rows);
      return { session: clone(src), removedCount };
    },
    pickAgentCwd: async () => {
      throw new Error('手机端不支持绑定本地磁盘工作目录，对话可直接读写 Sparkseed 内的笔记、灵感与文献。');
    },
    getComputerControl: async () => ({ enabled: false, platform: 'mobile', supported: false }),
    setComputerControl: async () => ({ enabled: false, platform: 'mobile', supported: false }),
    captureComputerScreen: async () => { throw new Error('手机端不支持桌面截屏操控。'); },
    approveAgentAction: async (approvalId, approved) => {
      const resolve = pendingApprovals.get(approvalId);
      if (!resolve) return false;
      pendingApprovals.delete(approvalId);
      resolve(Boolean(approved));
      return true;
    },
    stopAgentRun: async runId => {
      const ctrl = activeAgentControllers.get(runId);
      if (ctrl) ctrl.abort();
      for (const [key, resolve] of pendingApprovals.entries()) {
        if (key.startsWith(`${runId}:`)) {
          pendingApprovals.delete(key);
          resolve(null);
        }
      }
      return Boolean(ctrl);
    },
    onAgentEvent: cb => on('agent:event', cb),
    sendAgentMessage: async ({ sessionId, runId = uid('run'), mode = 'chat', message = '', provider = '' }) => {
      const text = String(message || '').trim();
      if (!text) throw new Error('消息不能为空。');
      const rows = await listSessionsRaw();
      let s = rows.find(item => item.id === sessionId);
      if (!s) {
        const now = nowIso();
        s = { id: uid('as'), mode: mode === 'work' ? 'work' : 'chat', title: text.slice(0, 28), cwd: '', created: now, updated: now, messages: [] };
        rows.unshift(s);
      } else if (!s.messages.length && s.title.startsWith('新')) {
        s.title = text.slice(0, 28);
      }

      const userMsg = { id: uid('u'), sessionId: s.id, role: 'user', content: text, steps: [], status: 'done', created: nowIso() };
      s.messages.push(userMsg);
      s.updated = userMsg.created;
      await saveSessionsRaw(rows);

      emit('agent:event', { type: 'run_start', runId, sessionId: s.id, mode: s.mode, userMessage: clone(userMsg) });
      const ctrl = new AbortController();
      activeAgentControllers.set(runId, ctrl);

      try {
        emit('agent:event', { type: 'stage', runId, sessionId: s.id, stage: '正在通过 API Key 请求模型…' });
        const { id: pid, config } = await resolveActiveApi(provider);
        const [ideas, papers, notes, profile, qaChunks] = await Promise.all([
          listIdeasRaw(),
          listPapersRaw(),
          listNotesRaw(),
          store.get('researchProfile', defaultResearchProfile()),
          buildQaChunkList(''),
        ]);
        const qaSnippets = qaChunks.length
          ? retrievePaperQaSnippets({ chunks: qaChunks, query: text, maxChunks: 4, maxChars: 2800 })
          : [];
        const contextNote = [
          '你是 Sparkseed 移动科研助手（API Key 直连模式，无本机终端与 CLI）。',
          `当前本地数据概况：灵感 ${ideas.length} 条、文献 ${papers.length} 篇、笔记 ${notes.length} 篇、已入库双语论文页 ${qaChunks.filter(c => c.translatedText).length} 页。`,
          profile?.soul?.text ? `交流偏好：${profile.soul.text.slice(0, 600)}` : '',
          profile?.memory?.text ? `研究记忆：${profile.memory.text.slice(0, 800)}` : '',
          qaSnippets.length ? `【数据库中已解析并翻译的相关论文片段（引用时请标注页码）】\n${formatPaperQaContext(qaSnippets)}` : '',
          '请用清晰、克制、严谨的中文回答。',
        ].filter(Boolean).join('\n');

        const history = s.messages.slice(-12).map(m => ({
          role: m.role === 'assistant' ? 'assistant' : 'user',
          content: String(m.content || ''),
        }));
        const answer = await requestMobileApi(pid, config, '', {
          system: contextNote,
          messages: history,
          maxTokens: 2048,
          signal: ctrl.signal,
          fetchImpl,
        });

        const latestRows = await listSessionsRaw();
        const target = latestRows.find(item => item.id === s.id);
        const assistantMsg = {
          id: uid('a'),
          sessionId: s.id,
          role: 'assistant',
          content: answer,
          steps: [],
          status: 'done',
          created: nowIso(),
        };
        if (target) {
          target.messages.push(assistantMsg);
          target.updated = assistantMsg.created;
          await saveSessionsRaw(latestRows);
        }
        emit('agent:event', { type: 'run_end', runId, sessionId: s.id, assistantMessage: clone(assistantMsg), stopped: false, stepCount: 0 });
        return { runId, session: clone(target || s), stopped: false };
      } catch (err) {
        if (ctrl.signal.aborted) {
          emit('agent:event', { type: 'run_end', runId, sessionId: s.id, stopped: true });
          return { runId, session: clone(s), stopped: true };
        }
        emit('agent:event', { type: 'run_end', runId, sessionId: s.id, error: err?.message || 'API 请求失败', stopped: false });
        throw err;
      } finally {
        if (activeAgentControllers.get(runId) === ctrl) activeAgentControllers.delete(runId);
      }
    },

    /* ---------------- MCP (HTTP Only on Mobile) ---------------- */
    listMcpServers: async () => clone((await store.get('mcpServers', [])).map(s => ({ ...s, token: undefined }))),
    saveMcpServer: async input => {
      if (input?.transport !== 'http') {
        throw new Error('手机端与平板端仅支持远程 HTTP MCP 服务，不支持本地 Stdio 子进程。');
      }
      const url = validateMobileApiUrl(input.url);
      const list = await store.get('mcpServers', []);
      const idx = list.findIndex(s => s.id === input.id);
      const now = nowIso();
      const next = {
        id: idx >= 0 ? input.id : uid('mcp'),
        name: String(input.name || 'http-mcp').trim().slice(0, 60),
        transport: 'http',
        command: '',
        args: [],
        env: {},
        url,
        token: input.clearToken ? '' : (input.token || (idx >= 0 ? list[idx].token : '')),
        hasToken: Boolean(input.clearToken ? false : (input.token || (idx >= 0 && list[idx].hasToken))),
        enabled: input.enabled !== false,
        created: idx >= 0 ? list[idx].created : now,
        updated: now,
        status: idx >= 0 ? list[idx].status : { connected: false, toolCount: 0, updatedAt: '' },
      };
      if (idx >= 0) list[idx] = next;
      else list.unshift(next);
      await store.set('mcpServers', list);
      return clone({ ...next, token: undefined });
    },
    toggleMcpServer: async (id, enabled) => {
      const list = await store.get('mcpServers', []);
      const s = list.find(item => item.id === id);
      if (s) { s.enabled = Boolean(enabled); s.updated = nowIso(); await store.set('mcpServers', list); }
      return s ? clone({ ...s, token: undefined }) : null;
    },
    removeMcpServer: async id => {
      const list = await store.get('mcpServers', []);
      await store.set('mcpServers', list.filter(s => s.id !== id));
      return true;
    },
    diagnoseMcpServer: async id => {
      const list = await store.get('mcpServers', []);
      const s = list.find(item => item.id === id);
      if (!s) throw new Error('未找到 MCP 服务。');
      const start = Date.now();
      const ctrl = new AbortController();
      const timer = setTimeout(() => ctrl.abort(new DOMException('连接超时', 'TimeoutError')), 10_000);
      try {
        const safeUrl = validateMobileApiUrl(s.url);
        const headers = { 'Content-Type': 'application/json', Accept: 'application/json, text/event-stream' };
        if (s.token) headers.Authorization = `Bearer ${s.token}`;
        const res = await fetchImpl(safeUrl, {
          method: 'POST',
          headers,
          redirect: 'error',
          body: JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'tools/list', params: {} }),
          signal: ctrl.signal,
        });
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
        const data = await res.json();
        const tools = Array.isArray(data?.result?.tools) ? data.result.tools : [];
        s.status = { connected: true, toolCount: tools.length, updatedAt: nowIso() };
        await store.set('mcpServers', list);
        return { id, name: s.name, transport: 'http', ok: true, latencyMs: Date.now() - start, toolCount: tools.length, tools, error: '' };
      } catch (err) {
        s.status = { connected: false, toolCount: 0, updatedAt: nowIso() };
        await store.set('mcpServers', list);
        return { id, name: s.name, transport: 'http', ok: false, latencyMs: Date.now() - start, toolCount: 0, tools: [], error: err?.message || '连接失败' };
      } finally {
        clearTimeout(timer);
      }
    },
    listMcpServerTools: async id => bridge.diagnoseMcpServer(id),
  };

  return bridge;
}

export function installMobileBridge(options = {}) {
  globalThis.__SPARKSEED_MOBILE__ = true;
  if (typeof document !== 'undefined') {
    document.documentElement.dataset.platform = 'mobile';
  }
  const bridge = createMobileBridge(options);
  globalThis.recorder = bridge;
  if (typeof window !== 'undefined') {
    window.recorder = bridge;
    if (options.disableAutoUpdateCheck !== true) {
      setTimeout(() => {
        void bridge.getSettings()
          .then(s => { if (s?.autoCheckUpdates !== false) return bridge.checkRelease(); return null; })
          .catch(() => {});
      }, 3500);
    }
  }
  return bridge;
}
