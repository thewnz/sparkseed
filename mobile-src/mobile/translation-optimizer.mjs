/**
 * Layout-aware, token-efficient academic paper translation core.
 * - Normalizes PDF line-break hyphens & whitespace before hashing and sending.
 * - Masks inline/display LaTeX formulas & URLs/DOIs with compact placeholders
 *   so math is never corrupted and formula syntax consumes minimal tokens.
 * - Skips non-translatable units (numbers, pure formulas, DOIs, URLs, pure
 *   citations, already-Chinese prose, bare figure/table labels, references).
 * - Matches only glossary terms that actually appear in the active batch.
 * - Packs uncached blocks into compact JSON arrays with automatic transient retry
 *   and privacy-safe failure diagnostics (no raw model output or secrets).
 */

const LIGATURE_MAP = {
  '\ufb00': 'ff',
  '\ufb01': 'fi',
  '\ufb02': 'fl',
  '\ufb03': 'ffi',
  '\ufb04': 'ffl',
  '\ufb05': 'st',
  '\ufb06': 'st',
};
const LIGATURE_RE = /[\ufb00-\ufb06]/g;
const TRIVIAL_NON_PROSE = /^[\s\d.,;:!?()[\]{}<>=+\-*/^_~%$#&@|\\'"`·•—–°±×÷≤≥≠≈∞∑∏∫√∂∇α-ωΑ-Ω]+$/;
const CITATION_ONLY = /^(?:\[\s*\d+(?:\s*[,;–-]\s*\d+)*\s*\]|\(\s*[A-Z][A-Za-zÀ-ÿ\s.,&'-]{1,40}\d{4}[a-z]?\s*\)\.?)$/;
const IDENTIFIER_ONLY = /^(?:(?:https?:\/\/|www\.|doi:\s*|arxiv:\s*)\S+|10\.\d{4,9}\/\S+|[\w.+-]+@[\w.-]+\.[a-z]{2,})$/i;
const BARE_LABEL_ONLY = /^(?:fig(?:ure)?|table|tab\.|eq(?:uation)?|alg(?:orithm)?|appendix|section|sec\.)\s*[A-Z0-9.\-()]+$/i;
const REFERENCE_HEADING = /^(?:\d+\.?\s*)?(?:references|bibliography|acknowledg?ments?\s*$|参考文献)\s*$/i;
const REFERENCE_ENTRY = /^(?:\[\d{1,3}\]|\d{1,3}\.)\s+[A-Z][^\n]{8,320}\b(?:19|20)\d{2}[a-z]?(?=[).,;:\s]|$)/;
const MATH_RHS = '[\\dA-Za-z_.\\-+*/^()²³¹⁰-⁹₀-₉%α-ωΑ-Ωℝℕℤℚ𝔼]+(?:\\s*[+\\-*/^=<>±×÷≈≠≤≥∈→]\\s*[\\dA-Za-z_.\\-+*/^()²³¹⁰-⁹₀-₉%α-ωΑ-Ωℝℕℤℚ𝔼]+)*';
const INLINE_PROTECT_RE = new RegExp([
  '\\$\\$[\\s\\S]+?\\$\\$',
  '\\\\\\[[\\s\\S]+?\\\\\\]',
  '\\\\\\([\\s\\S]+?\\\\\\)',
  '\\$(?![\\s\\d.,]+(?:\\s|$))[^$\\n]{1,220}?(?<!\\s)\\$',
  '`[^`\\n]{1,120}`',
  'https?:\\/\\/[^\\s)>"\']+',
  '\\b10\\.\\d{4,9}\\/[^\\s)>"\']+',
  '\\[\\s*\\d{1,3}(?:\\s*[,;\\-–—]\\s*\\d{1,3})*\\s*\\]',
  '\\b[OΘΩ]\\([^)\\n]{1,48}\\)',
  `(?:\\b[A-Za-z][A-Za-z0-9_²³¹⁰-⁹₀-₉]{0,6}|[α-ωΑ-ΩΔ∇∂∑∏∫√])\\s*(?:[=≈≠≤≥<>∈∉⊂⊃⊆⊇→⇒⇔±×÷]|\\+=|-=)\\s*${MATH_RHS}`,
  '(?:[A-Z][a-z]?[₀-₉]+(?:[A-Z][a-z]?[₀-₉]*)*)',
  '(?:[α-ωΑ-Ω∀∃∈∉⊂⊃∪∩∑∏∫∂∇∞≈≠≤≥±×÷→⇒⇔ℝℕℤℚ𝔼][A-Za-z0-9_^(){}\\[\\]₀-₉⁰-⁹²³¹+\\-*/=<>.,]*)',
].join('|'), 'g');
const PREAMBLE_RE = /^(?:(?:以下|下面)(?:是|为)?(?:该段|本段|论文|内容)?(?:的)?(?:简体中文)?(?:翻译|译文)(?:结果)?[：:]\s*|(?:译文|翻译|中文译文|Translation)\s*[：:]\s*)+/i;
const CJK_RE = /[\u4e00-\u9fff]/g;
const LATIN_WORD_RE = /[A-Za-z]{2,}/g;

export const MAX_FAILURE_RECORDS_PER_DOC = 40;

export function estimateTokensRough(text) {
  const s = String(text || '');
  if (!s) return 0;
  const cjk = (s.match(CJK_RE) || []).length;
  const rest = s.length - cjk;
  return Math.ceil(cjk * 0.72 + rest / 3.8);
}

/**
 * Cleans soft hyphens, line-break hyphenated English words, control chars,
 * and excessive whitespace extracted from PDFs.
 */
export function prepareSourceForTranslation(text) {
  return String(text ?? '')
    .replace(LIGATURE_RE, ch => LIGATURE_MAP[ch] || ch)
    .replace(/\u00ad/g, '')
    .replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/g, '')
    .replace(/([A-Za-z])-\s*\r?\n\s*([a-z])/g, '$1$2')
    .replace(/\r\n?/g, '\n')
    .replace(/[ \t]+\n/g, '\n')
    .replace(/\n{3,}/g, '\n\n')
    .replace(/[ \t]{2,}/g, ' ')
    .trim();
}

export function extractAutoTerminology(text, limit = 12) {
  const cleaned = prepareSourceForTranslation(text);
  if (!cleaned) return [];
  const hits = [];
  const seen = new Set();
  const re = /\b([A-Z][A-Za-z0-9-]*(?:\s+[A-Za-z][A-Za-z0-9-]*){1,5})\s*\(([A-Z][A-Z0-9-]{1,10})\)/g;
  let m;
  while ((m = re.exec(cleaned)) !== null) {
    const full = m[1].trim();
    const abbr = m[2].trim();
    if (full.length < 4 || full.length > 56) continue;
    const key = abbr.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    hits.push({ source: abbr, target: `${abbr}（${full}）` });
    if (hits.length >= limit) break;
  }
  return hits;
}

export function sanitizeTranslationOutput(rawText) {
  let out = String(rawText ?? '')
    .replace(/<think(?:ing)?>[\s\S]*?<\/think(?:ing)?>/gi, '')
    .replace(/^[\s\S]*<\/think(?:ing)?>/i, '')
    .trim();
  if (/^```(?:markdown|md|text)?\s*\n[\s\S]*\n```$/i.test(out)) {
    out = out.replace(/^```(?:markdown|md|text)?\s*\n/i, '').replace(/\n```$/, '').trim();
  }
  out = out.replace(PREAMBLE_RE, '').trim();
  return out;
}

export function buildContextTail(previousTranslated, maxChars = 140) {
  const s = String(previousTranslated || '').replace(/\s+/g, ' ').trim();
  if (!s) return '';
  if (s.length <= maxChars) return s;
  const slice = s.slice(-maxChars);
  const br = Math.max(slice.indexOf('。'), slice.indexOf('；'), slice.indexOf('. '));
  return br > 12 && br < slice.length - 16 ? slice.slice(br + 1).trim() : slice.trim();
}

/**
 * Masks LaTeX equations, PDF-extracted bare math/statistical/chemical tokens,
 * inline code, URLs, DOIs, and numeric citations with immutable placeholders
 * (⟦F0⟧, ⟦C1⟧, ⟦U2⟧) so translation models never garble math or drop citations.
 */
export function protectInlineTokens(text) {
  const tokens = [];
  const masked = String(text || '').replace(INLINE_PROTECT_RE, match => {
    if (/^[A-Za-z\s]+$/.test(match)) return match;
    let prefix = 'F';
    if (/^(?:https?:\/\/|10\.)/i.test(match)) prefix = 'U';
    else if (/^(?:\[|`)/.test(match)) prefix = 'C';
    const id = `${prefix}${tokens.length}`;
    const placeholder = `⟦${id}⟧`;
    tokens.push({ id, placeholder, value: match });
    return placeholder;
  });
  return { text: masked, tokens };
}

/**
 * Restores masked placeholders with BabelDOC-style tolerant self-healing.
 */
export function restoreInlineTokens(translated, tokens) {
  if (!Array.isArray(tokens) || !tokens.length) {
    return { text: String(translated ?? ''), ok: true, missing: [], repaired: 0 };
  }
  let out = String(translated ?? '');
  const missing = [];
  let repaired = 0;
  for (const token of tokens) {
    const { placeholder, value } = token;
    const id = token.id || placeholder.replace(/[⟦⟧]/g, '');
    if (out.includes(placeholder)) {
      out = out.split(placeholder).join(value);
      continue;
    }
    const tolerantRe = new RegExp(`(?:⟦|【|\\[|\\()\\s*${id}\\s*(?:⟧|】|\\]|\\))`, 'g');
    if (tolerantRe.test(out)) {
      out = out.replace(tolerantRe, () => value);
      repaired += 1;
      continue;
    }
    missing.push(placeholder);
  }
  return { text: out, ok: missing.length === 0, missing, repaired };
}

/**
 * Stable normalized dual-lane FNV-1a hex digest (browser + Node safe, sync).
 */
export function translationCacheKey(text, scope = 'zh-CN') {
  const normalized = prepareSourceForTranslation(text).replace(/\s+/g, ' ').trim();
  let h1 = 0x811c9dc5;
  let h2 = 0x9e3779b9;
  const input = `${scope}\0${normalized}`;
  for (let i = 0; i < input.length; i++) {
    const c = input.charCodeAt(i);
    h1 ^= c;
    h1 = Math.imul(h1, 0x01000193);
    h2 ^= c + i;
    h2 = Math.imul(h2, 0x85ebca6b);
  }
  return `${(h1 >>> 0).toString(16).padStart(8, '0')}${(h2 >>> 0).toString(16).padStart(8, '0')}-${normalized.length}`;
}

export function isLikelyReferenceEntry(text) {
  const cleaned = prepareSourceForTranslation(text);
  if (!cleaned) return false;
  if (REFERENCE_ENTRY.test(cleaned)) {
    return /\b(?:doi|pp\.|vol\.|no\.|isbn|issn|arxiv|proceedings|conference|journal|trans\.|ieee|acm|nature|science|springer|elsevier|et al\.)\b|\d+\s*:\s*\d+|\d+\s*\(\d+\)/i.test(cleaned);
  }
  return false;
}

export function isLikelyReferenceHeading(text) {
  return REFERENCE_HEADING.test(prepareSourceForTranslation(text));
}

export function isMostlyChinese(text) {
  const s = prepareSourceForTranslation(text);
  const cjk = (s.match(CJK_RE) || []).length;
  if (cjk < 4) return false;
  const meaningful = s.replace(/[\s\d.,;:!?()[\]{}<>=+\-*/^_~%$#&@|\\'"`·•—–]/g, '');
  return meaningful.length > 0 && (cjk / meaningful.length) >= 0.62;
}

/**
 * Determines whether a block can bypass the LLM entirely (0 tokens consumed).
 */
export function shouldSkipTranslation(text, options = {}) {
  if (options.kind === 'formula' && options.force !== true) {
    return { skip: true, reason: 'formula_block' };
  }
  const cleaned = prepareSourceForTranslation(text);
  if (!cleaned) return { skip: true, reason: 'empty' };
  if (TRIVIAL_NON_PROSE.test(cleaned)) return { skip: true, reason: 'symbols_or_numbers' };
  if (CITATION_ONLY.test(cleaned)) return { skip: true, reason: 'citation' };
  if (IDENTIFIER_ONLY.test(cleaned)) return { skip: true, reason: 'identifier' };
  if (BARE_LABEL_ONLY.test(cleaned) && options.force !== true) return { skip: true, reason: 'bare_label' };
  if (isMostlyChinese(cleaned)) return { skip: true, reason: 'already_zh' };
  const words = cleaned.match(LATIN_WORD_RE) || [];
  if (words.length === 0 && !/[\u0400-\u04ff\u3040-\u30ff\uac00-\ud7af]/.test(cleaned)) {
    return { skip: true, reason: 'no_words' };
  }
  if (options.skipReferences !== false && options.force !== true && isLikelyReferenceEntry(cleaned)) {
    return { skip: true, reason: 'reference_entry' };
  }
  return { skip: false, reason: '' };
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
export function selectMatchingTerms(glossary, batchText, limit = 8) {
  if (!Array.isArray(glossary) || !glossary.length || !batchText) return [];
  const haystack = String(batchText).toLowerCase();
  const seen = new Set();
  const hits = [];
  for (const item of glossary) {
    const source = String(item?.term || item?.source || '').trim();
    const rawTarget = String(item?.translation || item?.target || '').trim()
      || (String(item?.definition || '').split(/[，,；;。]/)[0] || '').trim();
    const target = rawTarget.slice(0, 36);
    if (!source || !target || source.length < 2 || source.length > 48 || target.length > 36) continue;
    const lower = source.toLowerCase();
    if (seen.has(lower) || !haystack.includes(lower)) continue;
    seen.add(lower);
    hits.push({ source, target });
    if (hits.length >= limit) break;
  }
  return hits;
}

function formatGlossaryHint(terms) {
  if (!Array.isArray(terms) || !terms.length) return '';
  return `术语:${terms.map(t => `${t.source}=${t.target}`).join(';')}\n`;
}

/**
 * Safe generous max_tokens ceiling for Anthropic / reasoning models.
 * APIs only bill for tokens actually generated, so setting a tiny ceiling
 * causes false truncation on thinking models (DeepSeek, Gemini, Qwen3, GLM, GPT-5).
 */
export function estimateTranslationMaxTokens(sourceText, extraBuffer = 1536) {
  const inputTokens = estimateTokensRough(sourceText);
  return Math.max(4096, Math.min(8192, Math.ceil(inputTokens * 3.0) + extraBuffer));
}

export function splitTranslationChunks(source, maxChars = 2600) {
  const cleaned = prepareSourceForTranslation(source);
  if (!cleaned) return [];
  if (cleaned.length <= maxChars) return [cleaned];

  const paragraphs = cleaned.split(/\n{2,}/).filter(Boolean);
  const chunks = [];
  let buf = '';
  for (const para of paragraphs) {
    if (para.length > maxChars) {
      if (buf) { chunks.push(buf); buf = ''; }
      let rest = para;
      while (rest.length > maxChars) {
        let cut = rest.lastIndexOf('. ', maxChars);
        if (cut < maxChars * 0.5) cut = rest.lastIndexOf('。', maxChars);
        if (cut < maxChars * 0.5) cut = rest.lastIndexOf(' ', maxChars);
        if (cut < maxChars * 0.4) cut = maxChars;
        chunks.push(rest.slice(0, cut + 1).trim());
        rest = rest.slice(cut + 1).trim();
      }
      if (rest) buf = rest;
      continue;
    }
    const candidate = buf ? `${buf}\n\n${para}` : para;
    if (candidate.length > maxChars) {
      chunks.push(buf);
      buf = para;
    } else {
      buf = candidate;
    }
  }
  if (buf) chunks.push(buf);
  return chunks.filter(Boolean);
}

export function packTranslationBatches(items, { maxBatchChars = 2200, maxItems = 10 } = {}) {
  const batches = [];
  let current = [];
  let chars = 0;
  for (const item of items || []) {
    const cleaned = prepareSourceForTranslation(item?.text || '');
    if (!cleaned) continue;
    const nextLen = cleaned.length;
    if (current.length && (current.length >= maxItems || chars + nextLen > maxBatchChars)) {
      batches.push(current);
      current = [];
      chars = 0;
    }
    current.push({ ...item, text: cleaned });
    chars += nextLen;
  }
  if (current.length) batches.push(current);
  return batches;
}

export function buildSingleTranslationPrompt(text, matchingTerms = [], options = {}) {
  const hint = formatGlossaryHint(matchingTerms);
  const ctx = options?.contextTail ? `上文:${options.contextTail}\n` : '';
  const fix = options?.missingPlaceholders?.length
    ? `补全占位符:${options.missingPlaceholders.join(',')}\n`
    : '';
  return `学术信达雅译为简体中文，留⟦F*⟧/⟦C*⟧/⟦U*⟧与格式，仅输出译文：\n${hint}${ctx}${fix}${prepareSourceForTranslation(text)}`;
}

export function buildBatchTranslationPrompt(batch, matchingTerms = [], options = {}) {
  const hint = formatGlossaryHint(matchingTerms);
  const ctx = options?.contextTail ? `上文:${options.contextTail}\n` : '';
  const payload = batch.map(item => item.text);
  return `逐项学术信达雅译为简体中文，留⟦F*⟧/⟦C*⟧/⟦U*⟧与格式。仅返回等长 JSON 字符串数组：\n${hint}${ctx}${JSON.stringify(payload)}`;
}

export function parseBatchTranslationArray(rawText, expectedLength) {
  const cleaned = String(rawText ?? '')
    .replace(/<think(?:ing)?>[\s\S]*?<\/think(?:ing)?>/gi, '')
    .replace(/^[\s\S]*<\/think(?:ing)?>/i, '')
    .trim()
    .replace(/^```(?:json)?\s*/i, '')
    .replace(/\s*```$/, '')
    .trim();

  const tryParse = candidate => {
    try {
      const value = JSON.parse(candidate);
      if (Array.isArray(value) && value.length === expectedLength && value.every(v => typeof v === 'string')) {
        return value.map(v => v.trim());
      }
      return null;
    } catch {
      return null;
    }
  };

  const direct = tryParse(cleaned);
  if (direct) return direct;
  const start = cleaned.indexOf('[');
  const end = cleaned.lastIndexOf(']');
  return start >= 0 && end > start ? tryParse(cleaned.slice(start, end + 1)) : null;
}

/**
 * Classifies whether a translation failure is transient (safe to auto-retry)
 * vs terminal (auth 401, invalid URL, user cancel).
 */
export function isRetryableTranslationError(error, signal) {
  if (signal?.aborted) return false;
  if (error?.name === 'AbortError') return false;
  const msg = String(error?.message || error || '');
  if (/认证失败|401|拒绝访问|403|接口地址不存在|404|未配置|不支持本机 CLI|长度上限/.test(msg)) return false;
  return /超时|TimeoutError|连接失败|429|额度|50[0234]|529|network|fetch|JSON/i.test(msg);
}

export async function retryWithBackoff(fn, { retries = 2, baseDelayMs = 450, signal, shouldRetry = isRetryableTranslationError } = {}) {
  let attempt = 0;
  while (true) {
    try {
      return await fn(attempt);
    } catch (err) {
      attempt += 1;
      if (attempt > retries || !shouldRetry(err, signal)) throw err;
      const delay = baseDelayMs * Math.pow(2, attempt - 1);
      await new Promise((resolve, reject) => {
        const onAbort = () => {
          clearTimeout(timer);
          reject(signal?.reason || new DOMException('已取消', 'AbortError'));
        };
        const timer = setTimeout(() => {
          signal?.removeEventListener('abort', onAbort);
          resolve();
        }, delay);
        signal?.addEventListener('abort', onAbort, { once: true });
      });
    }
  }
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
