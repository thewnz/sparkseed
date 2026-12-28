/**
 * Layout-aware, token-efficient academic paper translation core.
 * Shares tokenization, terminology and batching with the desktop engine and
 * keeps compact mobile prompts plus privacy-safe failure diagnostics.
 */
import {
  buildContextTail as sharedContextTail,
  formatTerm,
  isLikelyReferenceEntry,
  prepareSourceForTranslation,
  selectMatchingTerms as sharedSelectTerms,
  shouldSkipAcademicTranslation,
  splitSourceChunks,
} from '../../desktop/scientific-translator.mjs';

export {
  createSerialQueue,
  desktopBlockHash,
  extractAutoTerminology,
  isDesktopBlockHash,
  isLikelyReferenceEntry,
  isRetryableTranslationError,
  lookupBuiltinTranslation,
  packTranslationBatches,
  parseTranslationBatch as parseBatchTranslationArray,
  prepareSourceForTranslation,
  protectAcademicTokens as protectInlineTokens,
  reflowSourceLines,
  restoreAcademicTokens as restoreInlineTokens,
  retryWithBackoff,
  runAcademicTranslation,
  runBlockBatches,
  runConcurrentPool,
  sanitizeTranslationOutput,
  translationCacheKey,
} from '../../desktop/scientific-translator.mjs';

const CJK_RE = /[\u4e00-\u9fff]/g;

export const MAX_FAILURE_RECORDS_PER_DOC = 40;

export function estimateTokensRough(text) {
  const s = String(text || '');
  if (!s) return 0;
  const cjk = (s.match(CJK_RE) || []).length;
  const rest = s.length - cjk;
  return Math.ceil(cjk * 0.72 + rest / 3.8);
}

export const buildContextTail = (previousTranslated, maxChars = 140) => sharedContextTail(previousTranslated, maxChars);

/**
 * Determines whether a block can bypass the LLM entirely (0 tokens consumed).
 */
export function shouldSkipTranslation(text, options = {}) {
  return shouldSkipAcademicTranslation(text, { ...options, skipReferences: options.skipReferences !== false });
}

/**
 * Detects whether a full page is predominantly bibliographic references.
 */
export function isReferenceHeavyPage(blocksOrText) {
  if (typeof blocksOrText === 'string') {
    const lines = blocksOrText.split(/\n+/).map(l => l.trim()).filter(Boolean);
    if (lines.length < 4) return false;
    const refCount = lines.filter(isLikelyReferenceEntry).length;
    return refCount >= 3 && refCount / lines.length >= 0.45;
  }
  const items = (Array.isArray(blocksOrText) ? blocksOrText : []).filter(b => b && b.kind !== 'figure' && b.text?.trim());
  if (items.length < 4) return false;
  const refCount = items.filter(b => isLikelyReferenceEntry(b.text)).length;
  return refCount >= 3 && refCount / items.length >= 0.45;
}

/**
 * Filters paper glossary terms down to ONLY the entries that actually appear
 * inside the active batch text, keeping terminology consistent at near-zero token cost.
 */
export const selectMatchingTerms = (glossary, batchText, limit = 8) => sharedSelectTerms(glossary, batchText, limit, 36);

function formatGlossaryHint(terms) {
  if (!Array.isArray(terms) || !terms.length) return '';
  return `术语:${terms.map(formatTerm).join(';')}\n`;
}

export const splitTranslationChunks = (source, maxChars = 3200) => splitSourceChunks(source, maxChars);

const KIND_HINTS = { title: '标题', heading: '小节标题', caption: '图表题注', author: '作者单位' };

export function buildSingleTranslationPrompt(text, matchingTerms = [], options = {}) {
  const hint = formatGlossaryHint(matchingTerms);
  const ctx = options?.contextTail && !options.depth ? `上文:${options.contextTail}\n` : '';
  const kind = KIND_HINTS[options?.kind] && !options.depth ? `类型:${KIND_HINTS[options.kind]}\n` : '';
  const fix = options?.missingPlaceholders?.length
    ? `补全占位符:${options.missingPlaceholders.join(',')}\n`
    : '';
  return `学术信达雅译为简体中文，留⟦F*⟧/⟦C*⟧/⟦U*⟧与格式，仅输出译文：\n${kind}${hint}${ctx}${fix}${prepareSourceForTranslation(text)}`;
}

export function buildBatchTranslationPrompt(batch, matchingTerms = [], options = {}) {
  const hint = formatGlossaryHint(matchingTerms);
  const topic = options?.paperTitle ? `主题:${String(options.paperTitle).slice(0, 80)}\n` : '';
  const ctx = options?.contextTail ? `上文:${options.contextTail}\n` : '';
  const payload = batch.map(item => item.text);
  return `逐项学术信达雅译为简体中文，留⟦F*⟧/⟦C*⟧/⟦U*⟧与格式。仅返回等长 JSON 字符串数组：\n${topic}${hint}${ctx}${JSON.stringify(payload)}`;
}

/**
 * Privacy-safe failure diagnostic record (intentionally omits raw model output & API keys).
 */
export function buildFailureRecord({ paperId, page, blockId, reason, attempts = 1 }) {
  return {
    paperId: String(paperId || ''),
    page: Number(page) || 1,
    blockId: String(blockId || ''),
    reason: String(reason || '翻译未完成').slice(0, 180),
    attempts: Math.max(1, Number(attempts) || 1),
    updatedAt: new Date().toISOString(),
  };
}

export function createTranslationStats() {
  return {
    calls: 0,
    cacheHits: 0,
    skippedItems: 0,
    batchedItems: 0,
    retries: 0,
    failedItems: 0,
    formulasProtected: 0,
    glossaryMatches: 0,
    estInputTokens: 0,
    estOutputTokens: 0,
    estSavedTokens: 0,
  };
}
