import katex from 'katex';
import 'katex/dist/katex.min.css';

// Matches display math ($$...$$, \[...\]), inline math (\(...\), $...$),
// inline code (`...`), bold (**...**), italic (*...*), and numeric citations ([12]).
const RICH_TOKEN_RE = /(\$\$[\s\S]+?\$\$|\\\[[\s\S]+?\\\]|\\\([\s\S]+?\\\)|\$(?![\s\d.,]+(?:\s|$))[^$\n]{1,220}?(?<!\s)\$|`[^`\n]{1,120}`|\*\*[^*\n]{1,180}\*\*|(?<![\w*])\*(?![\s*])[^*\n]{1,120}?(?<!\s)\*(?![\w*])|\[\d{1,3}(?:\s*[,，、]\s*\d{1,3})*\])/g;

const KATEX_CACHE = new Map();
const KATEX_CACHE_LIMIT = 512;

function renderKatexHtml(rawExpr, displayMode) {
  const expr = rawExpr.trim();
  if (!expr) return '';
  const cacheKey = `${displayMode ? 'D' : 'I'}:${expr}`;
  const cached = KATEX_CACHE.get(cacheKey);
  if (cached !== undefined) {
    KATEX_CACHE.delete(cacheKey);
    KATEX_CACHE.set(cacheKey, cached);
    return cached;
  }
  try {
    const html = katex.renderToString(expr, {
      displayMode,
      throwOnError: true,
      strict: 'ignore',
      trust: false,
      maxSize: 20,
      maxExpand: 300,
      output: 'htmlAndMathml',
    });
    if (KATEX_CACHE.size >= KATEX_CACHE_LIMIT) {
      KATEX_CACHE.delete(KATEX_CACHE.keys().next().value);
    }
    KATEX_CACHE.set(cacheKey, html);
    return html;
  } catch {
    return '';
  }
}

/**
 * Renders a prose segment with KaTeX math formulas, bold/italic/code formatting,
 * and interactive [n] citation chips. Safe for use inside highlighted translation blocks.
 */
export function renderRichAcademicChunk(rawChunk, keyPrefix, refMap, onCiteClick) {
  if (!rawChunk) return null;
  let chunk = String(rawChunk)
    .replace(/^#{1,6}\s+(?=\S)/gm, '')
    .replace(/(^|\n)\*\*\s*(?=\n|$)/g, '$1');
  // Strip any unbalanced stray ** per line so raw asterisks never leak into translated prose.
  if (chunk.includes('**')) {
    chunk = chunk.split('\n').map(line => {
      const count = (line.match(/\*\*/g) || []).length;
      if (count % 2 === 1) return line.replace(/\*\*/g, '');
      return line;
    }).join('\n');
  }
  if (!/[$\\`*\[]/.test(chunk)) return chunk;

  const out = [];
  let cursor = 0;
  let idx = 0;

  RICH_TOKEN_RE.lastIndex = 0;
  let match;
  while ((match = RICH_TOKEN_RE.exec(chunk)) !== null) {
    if (match.index > cursor) {
      out.push(chunk.slice(cursor, match.index));
    }
    const token = match[0];
    const key = `${keyPrefix}-${idx++}`;

    if (token.startsWith('$$') && token.endsWith('$$')) {
      const html = renderKatexHtml(token.slice(2, -2), true);
      out.push(html
        ? <span key={key} className="reader-katex-display" dangerouslySetInnerHTML={{ __html: html }} />
        : <code key={key} className="reader-inline-code">{token}</code>);
    } else if (token.startsWith('\\[') && token.endsWith('\\]')) {
      const html = renderKatexHtml(token.slice(2, -2), true);
      out.push(html
        ? <span key={key} className="reader-katex-display" dangerouslySetInnerHTML={{ __html: html }} />
        : <code key={key} className="reader-inline-code">{token}</code>);
    } else if (token.startsWith('\\(') && token.endsWith('\\)')) {
      const html = renderKatexHtml(token.slice(2, -2), false);
      out.push(html
        ? <span key={key} className="reader-katex-inline" dangerouslySetInnerHTML={{ __html: html }} />
        : token);
    } else if (token.startsWith('$') && token.endsWith('$') && token.length > 2) {
      const html = renderKatexHtml(token.slice(1, -1), false);
      out.push(html
        ? <span key={key} className="reader-katex-inline" dangerouslySetInnerHTML={{ __html: html }} />
        : token);
    } else if (token.startsWith('`') && token.endsWith('`') && token.length > 2) {
      out.push(<code key={key} className="reader-inline-code">{token.slice(1, -1)}</code>);
    } else if (token.startsWith('**') && token.endsWith('**') && token.length > 4) {
      out.push(<strong key={key} className="reader-inline-strong">{token.slice(2, -2)}</strong>);
    } else if (token.startsWith('*') && token.endsWith('*') && token.length > 2) {
      out.push(<em key={key} className="reader-inline-em">{token.slice(1, -1)}</em>);
    } else if (refMap && token.startsWith('[')) {
      const parts = token.split(/(\d+)/);
      const nums = parts.filter((_, i) => i % 2 === 1);
      const chip = (num, label, k) => (
        <button
          key={k}
          type="button"
          className="reader-cite-chip"
          title={refMap[num]}
          onClick={e => { e.stopPropagation(); onCiteClick?.(num, refMap[num], e.currentTarget); }}
        >
          {label}
        </button>
      );
      if (nums.length === 1 && refMap[nums[0]]) {
        out.push(chip(nums[0], token, key));
      } else if (nums.length > 1 && nums.some(n => refMap[n])) {
        out.push(
          <span key={key} className="reader-cite-group">
            {parts.map((part, i) => (i % 2 === 1 && refMap[part] ? chip(part, part, i) : part))}
          </span>
        );
      } else {
        out.push(token);
      }
    } else {
      out.push(token);
    }

    cursor = match.index + token.length;
  }

  if (cursor < chunk.length) {
    out.push(chunk.slice(cursor));
  }
  return out.length ? out : chunk;
}

/**
 * Renders a standalone formula block: uses KaTeX display mode when the block
 * contains LaTeX delimiters or commands, falling back to clean math typography.
 */
export function renderFormulaBlock(text) {
  const s = String(text || '').trim();
  if (!s) return null;
  let expr = '';
  if ((s.startsWith('$$') && s.endsWith('$$')) || (s.startsWith('\\[') && s.endsWith('\\]'))) {
    expr = s.slice(2, -2);
  } else if (s.startsWith('$') && s.endsWith('$') && s.length > 2) {
    expr = s.slice(1, -1);
  } else if (/\\[a-zA-Z]{2,}|[_^]\{/.test(s)) {
    expr = s;
  }
  if (expr) {
    const html = renderKatexHtml(expr, true);
    if (html) return <span className="reader-katex-display" dangerouslySetInnerHTML={{ __html: html }} />;
  }
  return s;
}
