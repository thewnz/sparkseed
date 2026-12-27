// Pure browser + Node module shared across Desktop (SQLite), Pad, and Phone (IndexedDB).
// Handles full-paper bilingual indexing, reference-page detection, chunk stitching,
// and cited retrieval for AI Q&A without extra token overhead.

export function normalizeSourceForIndex(text) {
  return String(text || '')
    .replace(/\u00ad/g, '')
    .replace(/\r\n?/g, '\n')
    .replace(/([A-Za-z])-\s*\n\s*([a-z])/g, '$1$2')
    .replace(/[ \t]{2,}/g, ' ')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}

export function isLikelyReferencePageText(text) {
  const raw = String(text || '').trim();
  if (!raw) return false;
  const lines = raw.split(/\n+/).map(l => l.trim()).filter(Boolean);
  if (lines.length < 3) return false;
  const firstHeading = /^(?:references|bibliography|works cited|参考文献)\b/i.test(lines[0]);
  const refLineCount = lines.filter(line => (
    /^(?:\[\d{1,3}\]|\d{1,3}\.)\s+/.test(line)
    || /\b(?:doi|arxiv|isbn|pp\.|vol\.|proceedings|journal|transactions|ieee|acm|springer|elsevier|nature|science)\b/i.test(line)
    || /\(\s*(?:19|20)\d{2}[a-z]?\s*\)/.test(line)
  )).length;
  return (firstHeading && refLineCount >= 2) || (refLineCount >= Math.max(4, Math.ceil(lines.length * 0.5)));
}

export function stitchPageBlockTranslations(pageBlocks) {
  if (!pageBlocks || typeof pageBlocks !== 'object') return '';
  const keys = Object.keys(pageBlocks).sort((a, b) => {
    const na = Number(String(a).match(/(\d+)/)?.[1]);
    const nb = Number(String(b).match(/(\d+)/)?.[1]);
    if (Number.isFinite(na) && Number.isFinite(nb) && na !== nb) return na - nb;
    return a.localeCompare(b);
  });
  return keys
    .map(key => String(pageBlocks[key]?.text ?? pageBlocks[key] ?? '').trim())
    .filter(Boolean)
    .join('\n\n');
}

export function extractQueryTerms(query) {
  const raw = String(query || '').toLowerCase().trim();
  if (!raw) return [];
  const terms = new Set();
  const ascii = raw.match(/[a-z0-9][a-z0-9_-]{1,}/g) || [];
  for (const w of ascii) terms.add(w);
  const cjkRuns = raw.match(/[\u4e00-\u9fff]{2,}/g) || [];
  for (const run of cjkRuns) {
    if (run.length <= 4) terms.add(run);
    for (let i = 0; i <= run.length - 2; i++) {
      terms.add(run.slice(i, i + 2));
    }
  }
  return [...terms].slice(0, 32);
}

function scoreChunk(text, terms) {
  if (!text) return 0;
  if (!terms.length) return 1;
  const hay = text.toLowerCase();
  let score = 0;
  for (const term of terms) {
    if (!hay.includes(term)) continue;
    score += term.length >= 4 ? 3 : 2;
    const first = hay.indexOf(term);
    if (first >= 0 && hay.indexOf(term, first + term.length) >= 0) score += 1;
  }
  return score;
}

/**
 * Ranks stored parsed & translated paper pages across one active paper or the whole DB.
 * Prefers chunks that already contain translated Chinese text so AI Q&A answers directly
 * from the stored bilingual database without re-translating or re-parsing.
 */
export function retrievePaperQaSnippets({
  chunks = [],
  query = '',
  activePaperId = '',
  maxChunks = 6,
  maxChars = 5400,
} = {}) {
  const terms = extractQueryTerms(query);
  const pool = activePaperId
    ? chunks.filter(c => c.paperId === activePaperId)
    : chunks;

  if (!pool.length) return [];

  const scored = pool.map(chunk => {
    const sourceText = String(chunk.sourceText || '').trim();
    const translatedText = String(chunk.translatedText || '').trim();
    const combined = `${chunk.title || ''}\n${translatedText}\n${sourceText}`;
    let score = scoreChunk(combined, terms);
    if (translatedText) score += 1.5; // Favor indexed bilingual pages
    if (activePaperId && chunk.page === 1 && !terms.length) score += 2;
    return {
      paperId: chunk.paperId,
      title: chunk.title || '未命名论文',
      page: Number(chunk.page) || 1,
      sourceText,
      translatedText,
      score,
    };
  });

  scored.sort((a, b) => {
    if (b.score !== a.score) return b.score - a.score;
    return a.page - b.page;
  });

  // For active-paper broad questions (e.g. "总结全文"), always guarantee page 1 + even spread
  const hasStrongMatch = terms.length > 0 && scored.some(item => item.score >= 3);
  const selected = [];
  if (activePaperId && !hasStrongMatch && pool.length > maxChunks) {
    const ordered = [...pool].sort((a, b) => (Number(a.page) || 1) - (Number(b.page) || 1));
    const step = (ordered.length - 1) / Math.max(1, maxChunks - 1);
    const pickedIdx = new Set();
    for (let i = 0; i < maxChunks; i++) {
      const idx = Math.round(i * step);
      if (!pickedIdx.has(idx) && ordered[idx]) {
        pickedIdx.add(idx);
        const c = ordered[idx];
        selected.push({
          paperId: c.paperId,
          title: c.title || '未命名论文',
          page: Number(c.page) || 1,
          sourceText: String(c.sourceText || '').trim(),
          translatedText: String(c.translatedText || '').trim(),
          score: 1,
        });
      }
    }
  } else {
    for (const item of scored) {
      if (selected.length >= maxChunks) break;
      if (terms.length > 0 && !activePaperId && item.score < 2) continue;
      selected.push(item);
    }
  }

  let budget = maxChars;
  const trimmed = [];
  for (const item of selected) {
    if (budget <= 120) break;
    const perLimit = Math.max(360, Math.min(1300, Math.floor(budget / Math.max(1, selected.length - trimmed.length))));
    const zh = item.translatedText ? item.translatedText.slice(0, perLimit) : '';
    const remain = Math.max(0, perLimit - zh.length);
    const en = !zh ? item.sourceText.slice(0, perLimit) : (remain >= 200 ? item.sourceText.slice(0, remain) : '');
    const used = zh.length + en.length;
    if (!used) continue;
    budget -= used;
    trimmed.push({
      paperId: item.paperId,
      title: item.title,
      page: item.page,
      translatedText: zh,
      sourceText: en,
      score: item.score,
    });
  }
  return trimmed;
}

export function formatPaperQaContext(snippets = []) {
  if (!Array.isArray(snippets) || !snippets.length) return '';
  return snippets.map(item => {
    const header = `[论文：《${item.title}》 p.${item.page}]`;
    const body = [
      item.translatedText ? `译文：${item.translatedText}` : '',
      item.sourceText ? `原文：${item.sourceText}` : '',
    ].filter(Boolean).join('\n');
    return `${header}\n${body}`;
  }).join('\n\n');
}

export function buildPaperQaPrompt({ title = '', question = '', snippets = [], history = [] }) {
  const context = formatPaperQaContext(snippets);
  const recentTurns = Array.isArray(history)
    ? history.slice(-6).map(t => `${t.role === 'assistant' ? '助手' : '用户'}：${String(t.content || '').slice(0, 600)}`).join('\n')
    : '';
  return [
    `你是严谨的学术论文研读助手。请优先依据下方数据库中已解析并翻译的论文片段回答用户问题。`,
    title ? `当前论文：《${title}》` : '',
    context ? `【已入库双语片段】\n${context}` : '【提示】当前未检索到已翻译片段，请基于已有元数据谨慎说明并建议先执行「译全文入库」。',
    recentTurns ? `【近期对话】\n${recentTurns}` : '',
    `【回答要求】\n1. 用清晰、准确的简体中文作答。\n2. 引用具体结论、方法或数字时在句末标注页码（例如 [p.3]）。\n3. 如果片段中没有提及，请明确说明，不要编造。`,
    `【问题】\n${String(question || '').trim()}`,
  ].filter(Boolean).join('\n\n');
}

export function extractCitedPages(answerText = '', availablePages = []) {
  const valid = new Set(availablePages.map(Number).filter(n => Number.isInteger(n) && n > 0));
  const found = new Set();
  for (const m of String(answerText || '').matchAll(/\[(?:p\.?\s*|第\s*)(\d{1,4})(?:\s*页)?\]/gi)) {
    const page = Number(m[1]);
    if (!valid.size || valid.has(page)) found.add(page);
  }
  return [...found].sort((a, b) => a - b);
}
