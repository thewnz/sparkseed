const ROLES = [
  { id: 'claim', label: '主张', heading: '核心问题' },
  { id: 'method', label: '方法', heading: '方法亮点' },
  { id: 'result', label: '结果', heading: '实验结论' },
  { id: 'limit', label: '局限', heading: '局限与启发' },
  { id: 'question', label: '疑问', heading: '核心问题' },
];

export const EXCERPT_ROLES = ROLES;

export function excerptRole(id) {
  return ROLES.find(role => role.id === id) || ROLES[0];
}

function compact(value) {
  return String(value || '').replace(/\s+/g, ' ').trim();
}

function clip(value, limit) {
  return compact(value).slice(0, limit);
}

function containsText(haystack, needle) {
  const hay = compact(haystack);
  const bit = compact(needle);
  if (!hay || !bit) return false;
  return hay.includes(bit) || bit.includes(hay);
}

export function normalizeExcerpt(input) {
  const page = Number(input?.page);
  const source = clip(input?.source, 4000);
  const translation = clip(input?.translation, 4000);
  const judgment = clip(input?.judgment, 800);
  if ((!source && !translation) || !Number.isInteger(page) || page < 1) return null;
  const role = excerptRole(input?.role).id;
  return {
    id: String(input?.id || ''),
    page,
    source,
    translation,
    judgment,
    role,
    blockId: String(input?.blockId || ''),
    translationScope: input?.translationScope === 'selection' ? 'selection' : (translation ? 'block' : ''),
    partial: Boolean(input?.partial),
    createdAt: String(input?.createdAt || ''),
  };
}

export function excerptIdentity(excerpt) {
  const page = Number(excerpt?.page) || 0;
  const source = compact(excerpt?.source);
  const translation = compact(excerpt?.translation);
  return `${page}\n${source || translation}`;
}

export function findMatchingExcerpt(rows, excerpt) {
  const key = excerptIdentity(excerpt);
  if (!key.trim() || key.endsWith('\n')) return null;
  return (rows || []).find(row => excerptIdentity(row) === key) || null;
}

export function readExcerptIndex(raw) {
  try {
    const rows = JSON.parse(raw || '[]');
    if (!Array.isArray(rows)) return [];
    return rows.map(normalizeExcerpt).filter(row => row && row.id).slice(-40);
  } catch {
    return [];
  }
}

export function pairReadingExcerpt({
  quote = '',
  page,
  fromTranslation = false,
  blocks = [],
  translations = {},
  activeBlock = null,
  selectionTranslation = '',
} = {}) {
  const textOf = block => translations?.[block.id]?.text || '';
  const usable = (blocks || []).filter(block => block && block.kind !== 'figure');
  let block = null;
  if (activeBlock && usable.some(item => item.id === activeBlock.id)) {
    const translated = textOf(activeBlock);
    if (!quote || containsText(activeBlock.text, quote) || containsText(translated, quote)) block = activeBlock;
  }
  if (!block && quote) {
    block = usable.find(item => fromTranslation ? containsText(textOf(item), quote) : containsText(item.text, quote)) || null;
  }
  const selected = clip(quote, 4000);
  const source = fromTranslation ? clip(block?.text, 4000) : (selected || clip(block?.text, 4000));
  const blockTranslation = clip(textOf(block), 4000);
  const direct = clip(selectionTranslation, 4000);
  let translation = '';
  let translationScope = '';
  if (fromTranslation) {
    translation = selected || blockTranslation;
    translationScope = selected && selected !== blockTranslation ? 'selection' : (translation ? 'block' : '');
  } else if (direct) {
    translation = direct;
    translationScope = 'selection';
  } else if (blockTranslation) {
    translation = blockTranslation;
    translationScope = selected && block?.text && compact(selected) !== compact(block.text) ? 'block' : 'block';
  }
  return {
    page: Number.isInteger(page) && page > 0 ? page : 1,
    source,
    translation,
    translationScope,
    blockId: block?.id || '',
    partial: Boolean(source && block?.text && compact(source) !== compact(block.text)),
  };
}

function escapeHtml(value) {
  return String(value || '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
}

export function formatExcerptText(excerpt) {
  const role = excerptRole(excerpt.role);
  const lines = [`${role.label} · 第 ${excerpt.page} 页`];
  if (excerpt.source) lines.push(`原文：${excerpt.source}`);
  if (excerpt.translation) {
    lines.push(`${excerpt.translationScope === 'block' && excerpt.partial ? '所在段译文' : '译文'}：${excerpt.translation}`);
  }
  if (excerpt.judgment) lines.push(`判断：${excerpt.judgment}`);
  return lines.join('\n');
}

export function formatExcerptHtml(excerpt) {
  const role = excerptRole(excerpt.role);
  const rows = [`<p><strong>${escapeHtml(role.label)} · 第 ${excerpt.page} 页</strong></p>`];
  if (excerpt.source) rows.push(`<p>原文：${escapeHtml(excerpt.source)}</p>`);
  if (excerpt.translation) {
    const label = excerpt.translationScope === 'block' && excerpt.partial ? '所在段译文' : '译文';
    rows.push(`<p>${label}：${escapeHtml(excerpt.translation)}</p>`);
  }
  if (excerpt.judgment) rows.push(`<p>判断：${escapeHtml(excerpt.judgment)}</p>`);
  return rows.join('');
}

export function insertExcerptIntoNote(text, html, excerpt) {
  const role = excerptRole(excerpt.role);
  const marker = `【${role.heading}】`;
  const block = formatExcerptText(excerpt);
  const current = String(text || '').trim();
  const hadHeading = current.includes(marker);
  let nextText;
  if (!current) nextText = `${marker}\n${block}`;
  else if (!hadHeading) nextText = `${current}\n\n${marker}\n${block}`;
  else {
    const start = current.indexOf(marker) + marker.length;
    const nextHeading = current.indexOf('\n【', start);
    const at = nextHeading === -1 ? current.length : nextHeading;
    const before = current.slice(0, at).replace(/\s*$/, '');
    const after = current.slice(at);
    nextText = `${before}\n${block}${after ? `\n${after.replace(/^\n/, '')}` : ''}`;
  }
  const headingHtml = hadHeading ? '' : `<p><strong>${marker}</strong></p>`;
  return { text: nextText, html: `${html || ''}${headingHtml}${formatExcerptHtml(excerpt)}` };
}

export function removeExcerptFromNote(text, html, excerpt) {
  const block = formatExcerptText(excerpt);
  const htmlBlock = formatExcerptHtml(excerpt);
  let nextText = String(text || '');
  let nextHtml = String(html || '');
  if (block && nextText.includes(block)) nextText = nextText.replace(block, '');
  if (htmlBlock && nextHtml.includes(htmlBlock)) nextHtml = nextHtml.replace(htmlBlock, '');
  let cleaned = nextText.replace(/\n{3,}/g, '\n\n').trim();
  cleaned = cleaned.replace(/(^|\n\n)【[^】]+】(?=\n\n【|$)/g, '$1').replace(/\n{3,}/g, '\n\n').trim();
  let cleanedHtml = nextHtml;
  for (const heading of ['核心问题', '方法亮点', '实验结论', '局限与启发']) {
    const marker = `<p><strong>【${heading}】</strong></p>`;
    if (!cleaned.includes(`【${heading}】`)) cleanedHtml = cleanedHtml.replace(marker, '');
  }
  return { text: cleaned, html: cleanedHtml };
}

export function replaceExcerptInNote(text, html, previous, next) {
  if (previous && excerptRole(previous.role).id !== excerptRole(next.role).id) {
    const removed = removeExcerptFromNote(text, html, previous);
    return insertExcerptIntoNote(removed.text, removed.html, next);
  }
  const oldText = previous ? formatExcerptText(previous) : '';
  const oldHtml = previous ? formatExcerptHtml(previous) : '';
  const currentText = String(text || '');
  const currentHtml = String(html || '');
  const textHit = Boolean(oldText && currentText.includes(oldText));
  const htmlHit = Boolean(oldHtml && currentHtml.includes(oldHtml));
  if (!textHit && !htmlHit) return insertExcerptIntoNote(text, html, next);
  return {
    text: textHit ? currentText.replace(oldText, formatExcerptText(next)) : currentText,
    html: htmlHit ? currentHtml.replace(oldHtml, formatExcerptHtml(next)) : `${currentHtml}${formatExcerptHtml(next)}`,
  };
}

export function formatExcerptCitation(excerpt, paper = {}) {
  const body = formatExcerptText(excerpt);
  if (!body) return '';
  const title = String(paper?.title || '').trim();
  const cite = [title, excerpt?.page ? `第 ${excerpt.page} 页` : ''].filter(Boolean).join(' · ');
  return cite ? `${cite}\n${body}` : body;
}

export function formatExcerptLog(excerpts, paper) {
  return (excerpts || []).map(item => formatExcerptCitation(item, paper)).filter(Boolean).join('\n\n');
}
