// Layout-aware PDF page segmentation (band-aware XY-Cut 1-col & 2-col reading order,
// running header/footer/watermark filtering, first-line indent & short-line paragraph breaks,
// list/caption/heading/formula isolation, normalized bboxes, figure cropping, and citation parsing).

const headingPattern = /^(?:abstract|introduction|related\s+work|background|preliminaries|method(?:s|ology)?|approach|architecture|experiments?|evaluation|results?|discussion|limitations?|conclusion(?:s)?|acknowledg(?:e)?ments?|references|bibliography|appendix|broader\s+impact|ethics\s+statement|摘要|引言|绪论|相关工作|方法|实验|结果|讨论|结论|参考文献|附录|(?:\d+(?:\.\d+){0,2}\.?|[IVX]+\.)\s+[A-Z\u4e00-\u9fa5].{1,78})$/i;
const captionPattern = /^(?:Figure|Fig\.|Table|Tab\.|Algorithm|Listing|图|表|算法)\s*\d+[a-z]?[\s:：.\-—]/i;
const captionReferencePattern = /^(?:Figure|Fig\.|Table|Tab\.|Algorithm)\s*\d+[a-z]?\s+(?:shows?|illustrates?|presents?|reports?|summari[sz]es?|compares?|demonstrates?|depicts?|lists?|is|are|and|in|of|we)\b/i;
const listItemPattern = /^(?:[•◦▪▫▸►–—-]\s+|\(\s*(?:\d{1,2}|[a-z]|[ivx]{1,4})\s*\)\s+|\d{1,2}[.)]\s+(?=[A-Z\u4e00-\u9fa5]))/i;
const abstractLeadPattern = /^(?:abstract|keywords|index\s+terms|摘要|关键词)(?:\s*[:：—–.-]|\s+$|$)/i;
const emailOrAffilPattern = /@[\w.-]+\.[a-z]{2,}|\b(?:university|institute|college|school|department|laboratory|lab|academy|center|centre|corp\.?|inc\.?|research\s+center|faculty\s+of)\b|大学|学院|研究所|实验室/i;
const authorNameLinePattern = /^(?:[A-Z][a-zA-Z.'\-]+(?:\s+[A-Z][a-zA-Z.'\-]+){1,3}\s*[*†‡§\d,，]*(?:\s*(?:,|，|and|&|和)\s*)?){2,}$/;
const footnoteStartPattern = /^(?:\d{1,2}|[*†‡§])\s+\S/;
const referenceStartPattern = /^\[\d{1,3}\]\s*\S/;
const runningBoilerplatePattern = /^(?:\d{1,4}|(?:preprint|under\s+review|published\s+as\s+a\s+conference\s+paper|proceedings\s+of|accepted\s+at|copyright|©|arxiv:\d{4}\.\d+).*)$/i;
const formulaHintPattern = /(?:=|∑|∫|∏|≈|≤|≥|∈|∀|∃|→|⇒|⇔|∂|∇|α|β|γ|Δ|θ|λ|σ|ω|ℝ|ℕ|ℤ|𝔼|softmax|argmin|argmax|log\s*p|\(\d+(?:\.\d+)?\)\s*$)/;
const equationNumberEndPattern = /\(\d+(?:\.\d+)?\)\s*$/;
const sentenceEndPattern = /[.!?。！？:：；;]\s*(?:["”’)\]]|\[\d+(?:[,;\s–-]+\d+)*\])*\s*$/;
const abbreviationEndPattern = /(?:\b(?:e\.g|i\.e|et al|Fig|Figs|Eq|Eqs|Sec|Tab|vs|cf|approx|No|Dr|Prof|Mr|Ms|resp|Ref|Refs)|\b[A-Z])\.$/;
const cjkChar = /[\u3000-\u303f\u3400-\u9fff\uff00-\uffef]/;
const compoundPrefix = /(?:^|[\s(])(?:self|cross|well|high|low|long|short|large|small|real|end|fine|open|closed|one|two|three|zero|few|data|model|task|time|user|human|domain|language|learning|knowledge|graph|image|text|code|attention|transformer|neural|deep|machine|so|all|full|half|single|double|state)-$/i;
const compoundSuffix = /^(?:based|aware|level|scale|term|wise|free|like|driven|specific|oriented|related|dependent|independent|agnostic|efficient|friendly|shot|step|layer|order|dimensional|modal|task|agent|domain|lingual|grained|to|of|the|in|on|off|up|out|by|for|art|end|time|world|class|type|style|only|first|last|known|defined|supervised|trained|training|tuning|tuned|learning|attention|state|space|valued|weighted|aligned|constrained|guided|enhanced|augmented|induced|invariant|equivariant|robust|optimal|convex|parametric|stationary|negative|positive|zero|trivial|uniform|smooth)\b/i;

const isCaption = text => captionPattern.test(text) && !captionReferencePattern.test(text);
const endsSentence = text => sentenceEndPattern.test(text) && !abbreviationEndPattern.test(text);

function joinLines(lines) {
  let out = '';
  for (const line of lines) {
    if (!out) { out = line; continue; }
    const prevEnd = out.at(-1);
    const nextStart = line[0];
    if (prevEnd === '-' && /[A-Za-z]-$/.test(out) && /^[a-z]/.test(line)) {
      const tail = out.slice(-24);
      const keepHyphen = compoundPrefix.test(tail) || compoundSuffix.test(line) || /[A-Za-z]+-[A-Za-z]+-$/.test(tail);
      out = keepHyphen ? out + line : out.slice(0, -1) + line;
    } else if (prevEnd === '-' && /[A-Za-z0-9]-$/.test(out) && /^[A-Za-z0-9]/.test(line)) {
      out += line;
    } else if (cjkChar.test(prevEnd) && cjkChar.test(nextStart)) {
      out += line;
    } else {
      out += ' ' + line;
    }
  }
  return out.replace(/\s+/g, ' ').trim();
}

function isFormulaLine(line, colLeft, colRight) {
  const text = line.text;
  if (!text || text.length > 160) return false;
  const hasEqNum = equationNumberEndPattern.test(text);
  const hasMath = formulaHintPattern.test(text);
  if (!hasEqNum && !hasMath) return false;
  if (captionPattern.test(text) || headingPattern.test(text)) return false;
  const words = text.match(/[A-Za-z]{4,}/g) || [];
  const mathChars = (text.match(/[=≈≠≤≥<>∈∉⊂⊃∑∏∫∂∇±×÷→⇒⇔^_{}()[\]|α-ωΑ-ΩΔℝℕℤℚ𝔼]/g) || []).length;
  const mathRatio = mathChars / Math.max(1, text.length);
  const colW = Math.max(0.15, colRight - colLeft);
  const centered = line.x > colLeft + colW * 0.08 && (line.x + line.w) < colRight - colW * 0.08;
  if (hasEqNum && mathRatio >= 0.08 && words.length <= 6) return true;
  if (centered && hasMath && words.length <= 4 && mathRatio >= 0.1) return true;
  if (mathRatio >= 0.22 && words.length <= 3) return true;
  return false;
}

function isTableLine(line) {
  if (!line?.items || line.items.length < 3) return false;
  let wideGaps = 0;
  for (let i = 1; i < line.items.length; i++) {
    const gap = line.items[i].x - (line.items[i - 1].x + line.items[i - 1].w);
    if (gap > 0.024) wideGaps += 1;
  }
  if (wideGaps < 2) return false;
  const nums = (line.text.match(/\b\d+(?:\.\d+)?%?\b/g) || []).length;
  return wideGaps >= 3 || nums >= 3;
}

const percentile = (values, p) => {
  const sorted = values.slice().sort((a, b) => a - b);
  return sorted[Math.floor(sorted.length * p)];
};

/**
 * Extracts structured, reading-order semantic blocks with normalized [0..1] bboxes
 * from pdfjs-dist `textContent` and `viewport`.
 */
export function extractPageBlocks(textContent, viewport, pageNumber = 1) {
  const width = viewport?.width || 1;
  const height = viewport?.height || 1;
  const scale = viewport?.scale || 1;
  const rawItems = Array.isArray(textContent?.items) ? textContent.items : [];

  const glyphs = [];
  for (const item of rawItems) {
    const str = typeof item?.str === 'string' ? item.str : '';
    if (!str.trim()) continue;
    const t = item.transform;
    if (!Array.isArray(t) || t.length < 6) continue;
    // Skip vertically rotated margin watermarks (e.g., arXiv stamp along left edge)
    const horiz = Math.hypot(t[0], t[1]);
    if (Math.abs(t[1]) > Math.abs(t[0]) * 0.7 && horiz > 0) continue;

    const [vx, vy] = viewport.convertToViewportPoint
      ? viewport.convertToViewportPoint(t[4], t[5])
      : [t[4], height - t[5]];
    // Measure in PDF units so segmentation is independent of the zoom level.
    const fontSize = Math.max(4, Math.hypot(t[2], t[3]));
    const unitW = width / scale;
    const unitH = height / scale;
    const itemWidth = Math.max(2, item.width || 0);
    const x = Math.max(0, Math.min(1, vx / width));
    const baseline = vy / height;
    const y = Math.max(0, Math.min(1, baseline - (fontSize * 0.85) / unitH));
    const w = Math.max(0.002, Math.min(1 - x, itemWidth / unitW));
    const h = Math.max(0.005, Math.min(1 - y, (fontSize * 1.15) / unitH));

    const trimmed = str.trim();
    // Filter running headers, page numbers, conference footers in extreme top/bottom margins
    if ((y < 0.036 || y > 0.952) && trimmed.length <= 72) continue;
    if ((y < 0.056 || y > 0.932) && trimmed.length <= 96 && runningBoilerplatePattern.test(trimmed)) continue;
    // Filter review manuscript margin line numbers (ICLR/NeurIPS/CVPR 001..999 in outer margins)
    if ((x < 0.068 || x > 0.932) && w < 0.042 && /^\d{1,3}$/.test(trimmed)) continue;

    glyphs.push({ str, x, y, w, h, baseline, fontSize, em: fontSize / unitW });
  }

  if (!glyphs.length) return [];

  // Body font size weighted by character count for heading/title heuristics
  const fontWeights = new Map();
  let totalChars = 0;
  for (const g of glyphs) {
    const key = Math.round(g.fontSize * 4) / 4;
    const n = g.str.length;
    fontWeights.set(key, (fontWeights.get(key) || 0) + n);
    totalChars += n;
  }
  let bodyFont = 10;
  let accChars = 0;
  for (const [size, n] of [...fontWeights].sort((a, b) => a[0] - b[0])) {
    accChars += n;
    if (accChars >= totalChars * 0.5) { bodyFont = size; break; }
  }

  // Build visual lines from a glyph subset
  function buildLines(subset, colId = 0) {
    if (!subset.length) return [];
    const sorted = subset.slice().sort((a, b) => a.baseline - b.baseline || a.x - b.x);
    const lines = [];
    for (const g of sorted) {
      let target = null;
      for (let i = lines.length - 1; i >= 0 && i >= lines.length - 3; i--) {
        const line = lines[i];
        const tol = Math.max(line.glyphH, g.h) * 0.5;
        if (Math.abs(g.baseline - line.baseline) < tol) { target = line; break; }
      }
      if (target) {
        target.items.push(g);
        target.x = Math.min(target.x, g.x);
        target.right = Math.max(target.right, g.x + g.w);
        target.y = Math.min(target.y, g.y);
        target.bottom = Math.max(target.bottom, g.y + g.h);
        if (g.fontSize > target.maxFont) {
          target.maxFont = g.fontSize;
          target.glyphH = g.h;
          target.baseline = g.baseline;
        }
      } else {
        lines.push({ items: [g], x: g.x, right: g.x + g.w, y: g.y, bottom: g.y + g.h, baseline: g.baseline, glyphH: g.h, maxFont: g.fontSize });
      }
    }
    lines.sort((a, b) => a.baseline - b.baseline);
    return lines.map(line => {
      line.items.sort((a, b) => a.x - b.x);
      let text = '';
      const buckets = new Map();
      let weightSum = 0;
      let gutterAt = -1;
      let gutterDist = Infinity;
      for (let i = 0; i < line.items.length; i++) {
        const cur = line.items[i];
        const prev = line.items[i - 1];
        if (prev) {
          const prevR = prev.x + prev.w;
          const gap = cur.x - prevR;
          const spaceGap = Math.min(0.003, Math.max(0.0012, cur.em * 0.16));
          if (gap > spaceGap && !text.endsWith(' ') && !cur.str.startsWith(' ')
            && !(cjkChar.test(text.at(-1)) && cjkChar.test(cur.str[0]))) text += ' ';
          if (gap > 0.012 && prevR >= 0.36 && prevR <= 0.56 && cur.x >= 0.44 && cur.x <= 0.64) {
            const mid = (prevR + cur.x) / 2;
            const dist = Math.abs(mid - 0.5);
            if (dist < gutterDist) { gutterDist = dist; gutterAt = mid; }
          }
        }
        text += cur.str;
        const key = Math.round(cur.fontSize * 4) / 4;
        const weight = Math.max(1, cur.str.trim().length);
        buckets.set(key, (buckets.get(key) || 0) + weight);
        weightSum += weight;
      }
      let domFont = line.maxFont;
      if (buckets.size > 1) {
        let acc = 0;
        for (const [size, weight] of [...buckets].sort((a, b) => a[0] - b[0])) {
          acc += weight;
          if (acc >= weightSum * 0.5) { domFont = size; break; }
        }
      } else {
        domFont = line.items[0].fontSize;
      }
      return {
        text: text.replace(/\s+/g, ' ').trim(),
        items: line.items,
        x: line.x,
        right: line.right,
        y: line.y,
        w: Math.max(0.01, line.right - line.x),
        h: Math.max(0.008, line.bottom - line.y),
        bottom: line.bottom,
        maxFont: line.maxFont,
        domFont,
        colId,
        gutterAt,
      };
    }).filter(l => l.text);
  }

  // Detect 2-column layout from line-level gutters, robust to word-level PDF items.
  const fullLines = buildLines(glyphs, 0);
  const gutterXs = [];
  let leftLines = 0;
  let rightLines = 0;
  let spanLines = 0;
  for (const l of fullLines) {
    if (l.y < 0.22 && pageNumber === 1 && l.x < 0.4 && l.right > 0.6 && l.gutterAt < 0) continue;
    if (l.gutterAt >= 0) gutterXs.push(l.gutterAt);
    else if (l.right < 0.52) leftLines++;
    else if (l.x > 0.48) rightLines++;
    else if (l.x < 0.45 && l.right > 0.55) spanLines++;
  }
  const columnEvidence = gutterXs.length + Math.min(leftLines, rightLines);
  const isTwoColumn = columnEvidence >= 5 && spanLines < columnEvidence * 0.6 + (pageNumber === 1 ? 6 : 0)
    && (gutterXs.length >= 3 || (leftLines >= 5 && rightLines >= 5));

  // Band-aware XY-Cut ordering: preserves reading order even with mid-page full-width figures/tables/equations
  let orderedLines = [];
  if (!isTwoColumn) {
    orderedLines = fullLines;
  } else {
    let gutter = 0.5;
    if (gutterXs.length) gutter = percentile(gutterXs, 0.5);
    else if (leftLines && rightLines) {
      const lr = percentile(fullLines.filter(l => l.right < 0.52).map(l => l.right), 0.9);
      const rl = percentile(fullLines.filter(l => l.x > 0.48).map(l => l.x), 0.1);
      if (lr < rl) gutter = (lr + rl) / 2;
    }
    const hasGutterGap = l => {
      if (l.gutterAt >= 0) return true;
      let leftMax = -1;
      let rightMin = 2;
      for (const g of l.items) {
        const gr = g.x + g.w;
        if (g.x < gutter && gr > gutter) return false;
        if (gr <= gutter + 0.015) leftMax = Math.max(leftMax, gr);
        if (g.x >= gutter - 0.015) rightMin = Math.min(rightMin, g.x);
      }
      return leftMax >= 0 && rightMin <= 1 && (rightMin - leftMax) > 0.01;
    };
    const crossesGutter = l => !hasGutterGap(l) && l.x < gutter - 0.02 && l.right > gutter + 0.02;
    const spans = fullLines.map(l => crossesGutter(l) && (l.w > 0.5 || l.items.some(g => g.x < gutter && g.x + g.w > gutter)));

    // Extend full-width bands over their trailing short line and caption-led regions.
    for (let i = 0; i < fullLines.length; i++) {
      if (!spans[i]) continue;
      const l = fullLines[i];
      const next = fullLines[i + 1];
      if (next && !spans[i + 1] && next.gutterAt < 0 && Math.abs(next.x - l.x) < 0.02
        && next.y - l.bottom < l.h * 0.8 && Math.abs(next.domFont - l.domFont) < bodyFont * 0.15
        && !endsSentence(l.text) && !headingPattern.test(next.text)) spans[i + 1] = true;
    }

    let bandIdx = 0;
    let pending = [];
    const flushColumns = () => {
      if (!pending.length) return;
      const leftG = [];
      const rightG = [];
      for (const l of pending) for (const g of l.items) (g.x + g.w * 0.5 < gutter ? leftG : rightG).push(g);
      orderedLines.push(...buildLines(leftG, bandIdx * 2 + 1), ...buildLines(rightG, bandIdx * 2 + 2));
      pending = [];
      bandIdx++;
    };
    let spanId = 100;
    fullLines.forEach((l, i) => {
      if (spans[i]) {
        if (pending.length) { flushColumns(); spanId++; }
        orderedLines.push({ ...l, colId: spanId });
      } else {
        pending.push(l);
      }
    });
    flushColumns();
  }

  // Compute per-column left/right margins and typical line spacing for accurate indent & short-line detection
  const colBounds = new Map();
  for (const l of orderedLines) {
    let cur = colBounds.get(l.colId);
    if (!cur) colBounds.set(l.colId, cur = { lefts: [], rights: [], gaps: [], prevBottom: null });
    cur.lefts.push(l.x);
    cur.rights.push(l.right);
    if (cur.prevBottom !== null) {
      const g = l.y - cur.prevBottom;
      if (g > -0.002 && g < 0.03) cur.gaps.push(g);
    }
    cur.prevBottom = l.y + l.h;
  }
  const colStats = new Map();
  for (const [cid, data] of colBounds) {
    const colLeft = percentile(data.lefts, 0.15) ?? 0.05;
    const colRight = percentile(data.rights, 0.85) ?? 0.95;
    const medianGap = percentile(data.gaps, 0.5) ?? 0.004;
    colStats.set(cid, { colLeft, colRight, colW: Math.max(0.15, colRight - colLeft), medianGap });
  }

  // Group adjacent lines into semantic paragraphs / headings / captions / lists / formulas
  const blocks = [];
  let current = null;

  function flush() {
    if (!current) return;
    const text = joinLines(current.lines);
    if (text) {
      let kind = 'paragraph';
      const inFrontMatter = pageNumber === 1
        && blocks.length >= 1
        && blocks[0]?.kind === 'title'
        && !blocks.some(b => b.kind === 'heading')
        && current.y < 0.44;
      const looksLikeEmailOrAffil = emailOrAffilPattern.test(text) && !endsSentence(text) && text.length <= 380;
      const looksLikeAuthorNames = authorNameLinePattern.test(text) && text.length <= 360;
      if (current.isFormula) {
        kind = 'formula';
      } else if (current.isTable) {
        kind = 'table';
      } else if (current.isFootnote) {
        kind = 'footnote';
      } else if (pageNumber === 1 && blocks.length === 0 && current.domFont >= bodyFont * 1.22 && text.length <= 200) {
        kind = 'title';
      } else if (isCaption(text)) {
        kind = 'caption';
      } else if (text.length <= 78 && headingPattern.test(text)) {
        kind = 'heading';
      } else if (inFrontMatter && !(isTwoColumn && current.colId < 100 && text.length > 160) && text.length <= 420) {
        kind = 'author';
      } else if (pageNumber === 1 && current.y < 0.48 && (looksLikeEmailOrAffil || looksLikeAuthorNames)) {
        kind = 'author';
      } else if (current.domFont >= bodyFont * 1.12 && text.length <= 92 && !sentenceEndPattern.test(text) && !looksLikeEmailOrAffil && !looksLikeAuthorNames && !/[,，]\s*$/.test(text)) {
        kind = 'heading';
      } else if (listItemPattern.test(text)) {
        kind = 'list';
      } else if (current.lines.length <= 3 && text.length <= 150 && formulaHintPattern.test(text) && (text.match(/[a-zA-Z]{4,}/g) || []).length <= 4 && !cjkChar.test(text)) {
        kind = 'formula';
      }
      const bx = Math.max(0, current.x - 0.006);
      const by = Math.max(0, current.y - 0.004);
      const block = {
        id: `p${pageNumber}-b${blocks.length}`,
        page: pageNumber,
        kind,
        text,
        bbox: {
          x: bx,
          y: by,
          w: Math.max(0, Math.min(1 - bx, current.right - current.x + 0.012)),
          h: Math.max(0, Math.min(1 - by, current.bottom - current.y + 0.008)),
        },
      };
      if (kind === 'paragraph' && current.isReference) block.role = 'reference';
      if (isTwoColumn && current.colId < 100) {
        const stats = colStats.get(current.colId);
        if (stats) block.column = { x: stats.colLeft, w: stats.colW };
      }
      blocks.push(block);
    }
    current = null;
  }

  const startBlock = (line, isFormula, isTable = false, isFootnote = false) => ({
    lines: [line.text],
    x: line.x,
    right: line.right,
    lastRight: line.right,
    y: line.y,
    bottom: line.bottom,
    lastH: line.h,
    domFont: line.domFont,
    colId: line.colId,
    isFormula,
    isTable,
    isFootnote,
    isReference: referenceStartPattern.test(line.text),
    isList: listItemPattern.test(line.text),
    isCaption: isCaption(line.text),
  });

  for (const line of orderedLines) {
    const stats = colStats.get(line.colId);
    const lineFormula = isFormulaLine(line, stats.colLeft, stats.colRight);
    const lineTable = !lineFormula && isTableLine(line);
    const lineFootnote = !lineFormula && !lineTable && line.y > 0.78 && line.domFont <= bodyFont * 0.86 && footnoteStartPattern.test(line.text);

    if (!current) {
      current = startBlock(line, lineFormula, lineTable, lineFootnote);
      continue;
    }

    const vGap = line.y - current.bottom;
    const lineCenter = (line.x + line.right) / 2;
    const curCenter = (current.x + current.right) / 2;
    const horizJump = Math.abs(line.x - current.x) > 0.28 && Math.abs(lineCenter - curCenter) > 0.12;
    const colSwitch = line.colId !== current.colId || horizJump || vGap < -0.04;
    const gapThreshold = Math.max(Math.max(current.lastH, line.h) * 0.72, stats.medianGap * 2.1 + 0.004);
    const largeGap = vGap > gapThreshold;
    const fontJump = Math.abs(line.domFont - current.domFont) > bodyFont * 0.2;
    const startsHeading = line.text.length <= 78 && headingPattern.test(line.text);
    const startsAbstract = abstractLeadPattern.test(line.text);
    const startsCaption = isCaption(line.text);
    const startsList = listItemPattern.test(line.text);
    const prevText = current.lines.at(-1);
    const startsReference = referenceStartPattern.test(line.text) && (current.isReference || endsSentence(prevText));
    const head = current.lines.length <= 2 ? current.lines.join(' ') : '';
    const prevWasHeading = head !== '' && head.length <= 78 && headingPattern.test(head);
    const formulaBoundary = lineFormula !== current.isFormula;
    const tableBoundary = lineTable !== current.isTable;
    const footnoteBoundary = lineFootnote || (current.isFootnote && line.domFont > bodyFont * 0.9);

    const prevEnded = endsSentence(prevText);
    const hanging = current.isReference || current.isList;
    const indentMin = Math.max(0.014, stats.colW * 0.032);
    // Academic paragraph boundary detection: first-line indent OR short sentence-ending line
    const indentedStart = !hanging && !current.isCaption && (line.x - stats.colLeft) > indentMin && prevEnded;
    const shortEndedPrev = !hanging && (stats.colRight - current.lastRight) > Math.max(0.06, stats.colW * 0.16) && prevEnded;
    const listEnded = current.isList && line.x < current.x - 0.004 && prevEnded;
    const captionEnded = current.isCaption && prevEnded && vGap > Math.max(0.006, stats.medianGap * 1.6);

    const inPage1Header = pageNumber === 1
      && blocks.length >= 1
      && blocks[0]?.kind === 'title'
      && !blocks.some(b => b.kind === 'heading')
      && line.y < 0.42
      && !startsHeading
      && !startsAbstract
      && !startsCaption
      && !lineFormula
      && !lineTable
      && !lineFootnote;
    const sameFrontMatterGroup = inPage1Header
      && !prevWasHeading
      && !(isTwoColumn && line.colId < 100)
      && !startsList
      && !startsReference
      && line.colId === current.colId
      && vGap >= -0.02
      && vGap <= Math.max(current.lastH, line.h) * 1.15
      && Math.abs(line.domFont - current.domFont) <= bodyFont * 0.35
      && current.lines.length < 6;

    if (
      !sameFrontMatterGroup && (
        colSwitch
        || largeGap
        || fontJump
        || startsHeading
        || startsAbstract
        || startsCaption
        || startsList
        || startsReference
        || prevWasHeading
        || formulaBoundary
        || tableBoundary
        || footnoteBoundary
        || indentedStart
        || shortEndedPrev
        || listEnded
        || captionEnded
      )
    ) {
      flush();
      current = startBlock(line, lineFormula, lineTable, lineFootnote);
    } else {
      current.lines.push(line.text);
      current.x = Math.min(current.x, line.x);
      current.right = Math.max(current.right, line.right);
      current.lastRight = line.right;
      current.bottom = Math.max(current.bottom, line.bottom);
      current.lastH = line.h;
    }
  }
  flush();

  return mergeColumnContinuations(blocks);
}

// Rejoin a paragraph that flows from the bottom of one column into the top of the next.
function mergeColumnContinuations(blocks) {
  const out = [];
  for (const block of blocks) {
    const prev = out.at(-1);
    if (prev && prev.kind === 'paragraph' && block.kind === 'paragraph' && prev.column && block.column
      && !prev.role && !block.role && block.column.x > prev.column.x + 0.2
      && block.bbox.y < prev.bbox.y && prev.text.length > 60 && !endsSentence(prev.text)
      && (/^[a-z(,\u4e00-\u9fff]/.test(block.text) || (/[,\-—(]$/.test(prev.text) && !headingPattern.test(block.text) && !isCaption(block.text)))) {
      prev.text = joinLines([prev.text, block.text]);
      prev.continued = block.bbox;
      continue;
    }
    out.push(block);
  }
  if (out.length !== blocks.length) out.forEach((b, i) => { b.id = `p${b.page}-b${i}`; });
  return out;
}

function isProseBoundaryBlock(other, colW = 0.85) {
  if (!other || !other.bbox) return false;
  if (other.kind === 'heading' || other.kind === 'title' || other.kind === 'author'
    || other.kind === 'caption' || other.kind === 'footnote' || other.kind === 'formula') {
    return true;
  }
  if (other.kind === 'table' || other.kind === 'figure') return false;
  const text = String(other.text || '').trim();
  if (!text) return false;
  if (text.length >= 90) return true;
  // Short full-column prose sentence ending with terminal punctuation is a real paragraph boundary.
  if (text.length >= 45 && other.bbox.w >= colW * 0.58 && /[.!?。！？]["”’)\]]*$/.test(text)) return true;
  return false;
}

function blockOverlapsRegion(block, rx, ry, rw, rh) {
  if (!block?.bbox) return false;
  const bx = block.bbox.x;
  const by = block.bbox.y;
  const bw = block.bbox.w;
  const bh = block.bbox.h;
  const cx = bx + bw / 2;
  const cy = by + bh / 2;
  if (cx >= rx - 0.01 && cx <= rx + rw + 0.01 && cy >= ry - 0.01 && cy <= ry + rh + 0.01) return true;
  const ix = Math.max(0, Math.min(bx + bw, rx + rw) - Math.max(bx, rx));
  const iy = Math.max(0, Math.min(by + bh, ry + rh) - Math.max(by, ry));
  const area = Math.max(1e-6, bw * bh);
  return (ix * iy) / area >= 0.45;
}

function cropCanvasRegion(canvas, cropX, cropY, cropW, cropH) {
  const sx = Math.max(0, Math.min(canvas.width - 1, Math.floor(cropX * canvas.width)));
  const sy = Math.max(0, Math.min(canvas.height - 1, Math.floor(cropY * canvas.height)));
  const sw = Math.max(1, Math.min(canvas.width - sx, Math.floor(cropW * canvas.width)));
  const sh = Math.max(1, Math.min(canvas.height - sy, Math.floor(cropH * canvas.height)));
  const off = document.createElement('canvas');
  const scale = Math.min(1, 1120 / sw);
  off.width = Math.max(1, Math.round(sw * scale));
  off.height = Math.max(1, Math.round(sh * scale));
  const ctx = off.getContext('2d');
  if (!ctx) return null;
  ctx.fillStyle = '#ffffff';
  ctx.fillRect(0, 0, off.width, off.height);
  ctx.drawImage(canvas, sx, sy, sw, sh, 0, 0, off.width, off.height);

  // Trim excess empty white margins when pixel readback is available (real browser canvas).
  let finalCanvas = off;
  try {
    if (typeof ctx.getImageData === 'function' && off.width >= 16 && off.height >= 16) {
      const { data, width, height } = ctx.getImageData(0, 0, off.width, off.height);
      let minX = width, minY = height, maxX = -1, maxY = -1, ink = 0;
      const step = width * height > 120000 ? 3 : 2;
      for (let y = 0; y < height; y += step) {
        for (let x = 0; x < width; x += step) {
          const idx = (y * width + x) * 4;
          if (data[idx] < 245 || data[idx + 1] < 245 || data[idx + 2] < 245) {
            ink += 1;
            if (x < minX) minX = x;
            if (x > maxX) maxX = x;
            if (y < minY) minY = y;
            if (y > maxY) maxY = y;
          }
        }
      }
      const sampled = Math.max(1, Math.ceil(width / step) * Math.ceil(height / step));
      if (ink / sampled < 0.0012 || maxX <= minX || maxY <= minY) {
        off.width = 0;
        off.height = 0;
        return null;
      }
      const pad = 8;
      const tx = Math.max(0, minX - pad);
      const ty = Math.max(0, minY - pad);
      const tw = Math.min(width - tx, (maxX - minX + 1) + pad * 2);
      const th = Math.min(height - ty, (maxY - minY + 1) + pad * 2);
      if (tw >= 16 && th >= 16 && (tw < width * 0.94 || th < height * 0.94)) {
        const trimmed = document.createElement('canvas');
        trimmed.width = tw;
        trimmed.height = th;
        const tctx = trimmed.getContext('2d');
        if (tctx) {
          tctx.fillStyle = '#ffffff';
          tctx.fillRect(0, 0, tw, th);
          tctx.drawImage(off, tx, ty, tw, th, 0, 0, tw, th);
          off.width = 0;
          off.height = 0;
          finalCanvas = trimmed;
        }
      }
    }
  } catch { /* fallback to untrimmed canvas on tainted/mock contexts */ }

  const imageUrl = finalCanvas.toDataURL('image/jpeg', 0.88);
  finalCanvas.width = 0;
  finalCanvas.height = 0;
  return imageUrl;
}

/**
 * Detects visual figure/chart/table regions directly above or below caption blocks
 * (and standalone uncaptioned tables) on a rendered PDF canvas, crops them cleanly
 * as JPEG data URLs, and absorbs embedded diagram labels / table cells inside the
 * cropped region so they are displayed as crisp images and never sent to translation.
 */
export function attachCroppedFigures(blocks, canvas) {
  if (!canvas || !canvas.width || !canvas.height || !blocks?.length) return blocks;
  const absorbedIds = new Set();
  const figureByCaption = new Map();

  for (let i = 0; i < blocks.length; i++) {
    const block = blocks[i];
    if (block.kind !== 'caption') continue;
    const isTable = /^(?:Table|Tab\.|表)/i.test(block.text);
    const col = block.column;
    const centeredWide = Math.abs((block.bbox.x + block.bbox.w / 2) - 0.5) < 0.08 && block.bbox.w > 0.42;
    let cropX = (!centeredWide && col) ? Math.max(0.02, col.x - 0.015) : 0.04;
    let cropW = (!centeredWide && col) ? Math.min(1 - cropX, col.w + 0.03) : 0.92;
    const colW = col ? col.w : 0.85;
    const overlapsX = other => other?.bbox && other.bbox.x < cropX + cropW && other.bbox.x + other.bbox.w > cropX;

    let cropY = null;
    let cropH = null;
    const findAbove = () => {
      let above = null;
      for (const other of blocks) {
        if (other === block || !overlapsX(other) || !isProseBoundaryBlock(other, colW)) continue;
        const bottom = other.bbox.y + other.bbox.h;
        if (bottom <= block.bbox.y + 0.004 && (above === null || bottom > above)) above = bottom;
      }
      const topLimit = above !== null ? above + 0.008 : Math.max(0.04, block.bbox.y - 0.38);
      const gap = block.bbox.y - topLimit;
      if (gap >= 0.06 && gap <= 0.68) return { y: topLimit, h: gap - 0.006 };
      return null;
    };
    const findBelow = () => {
      let below = null;
      for (const other of blocks) {
        if (other === block || !overlapsX(other) || !isProseBoundaryBlock(other, colW)) continue;
        if (other.bbox.y >= block.bbox.y + block.bbox.h - 0.004 && (below === null || other.bbox.y < below)) below = other.bbox.y;
      }
      const bottomLimit = below !== null ? below - 0.008 : Math.min(0.95, block.bbox.y + block.bbox.h + 0.38);
      const gap = bottomLimit - (block.bbox.y + block.bbox.h);
      if (gap >= 0.05 && gap <= 0.62) return { y: block.bbox.y + block.bbox.h + 0.006, h: gap };
      return null;
    };

    let placeAfter = isTable;
    const primary = isTable ? findBelow() : findAbove();
    if (primary) {
      cropY = primary.y;
      cropH = primary.h;
    } else if (isTable) {
      // Fallback for journals that place Table captions beneath the table.
      const fallback = findAbove();
      if (fallback) {
        cropY = fallback.y;
        cropH = fallback.h;
        placeAfter = false;
      }
    }

    if (cropY !== null && cropH !== null && cropH > 0.045) {
      // Expand horizontal bounds to cover any embedded chart/table labels inside the vertical span.
      let minX = cropX;
      let maxX = cropX + cropW;
      const interior = [];
      for (const other of blocks) {
        if (other === block || isProseBoundaryBlock(other, colW)) continue;
        if (blockOverlapsRegion(other, cropX, cropY, cropW, cropH)) {
          interior.push(other);
          minX = Math.min(minX, Math.max(0.02, other.bbox.x - 0.015));
          maxX = Math.max(maxX, Math.min(0.98, other.bbox.x + other.bbox.w + 0.015));
        }
      }
      cropX = minX;
      cropW = Math.min(1 - cropX, maxX - minX);
      try {
        const imageUrl = cropCanvasRegion(canvas, cropX, cropY, cropW, cropH);
        if (imageUrl) {
          for (const other of interior) absorbedIds.add(other.id);
          figureByCaption.set(block.id, {
            placeAfter,
            figure: {
              id: `${block.id}-${isTable ? 'tbl' : 'fig'}`,
              page: block.page,
              kind: 'figure',
              isTable,
              captionBlockId: block.id,
              imageUrl,
              caption: block.text,
              bbox: { x: cropX, y: cropY, w: cropW, h: cropH },
            },
          });
        }
      } catch { /* ignore crop errors */ }
    }
  }

  const result = [];
  for (let i = 0; i < blocks.length; i++) {
    const block = blocks[i];
    if (absorbedIds.has(block.id)) continue;
    const attached = figureByCaption.get(block.id);
    if (attached) {
      if (attached.placeAfter) result.push(block, attached.figure);
      else result.push(attached.figure, block);
      continue;
    }
    // Crop standalone uncaptioned tables directly as images so tabular data is never mangled by text translation.
    if (block.kind === 'table' && block.bbox && block.bbox.h >= 0.04 && block.bbox.w >= 0.2) {
      try {
        const tx = Math.max(0.02, block.bbox.x - 0.015);
        const ty = Math.max(0.02, block.bbox.y - 0.008);
        const tw = Math.min(1 - tx, block.bbox.w + 0.03);
        const th = Math.min(1 - ty, block.bbox.h + 0.016);
        const imageUrl = cropCanvasRegion(canvas, tx, ty, tw, th);
        if (imageUrl) {
          result.push({
            id: `${block.id}-tbl`,
            page: block.page,
            kind: 'figure',
            isTable: true,
            imageUrl,
            caption: '',
            bbox: { x: tx, y: ty, w: tw, h: th },
          });
          continue;
        }
      } catch { /* fallback to original block */ }
    }
    result.push(block);
  }
  return result;
}

/** Sentinel marking a PDF block whose content was already included intact in an adjacent aligned paragraph. */
export const LEGACY_COVERED = '\u2060';

function splitLegacyParagraphs(legacyText) {
  const repaired = String(legacyText || '')
    .replace(/\r\n/g, '\n')
    // Repair orphan bold markers split across blank lines: "**1 引言\n\n**" -> "**1 引言**"
    .replace(/(^|\n)\*\*([^\n*]{1,72})\n{1,3}\*\*(?=\n|$)/g, '$1**$2**')
    .replace(/(^|\n)\*\*\s*(?=\n|$)/g, '$1');

  const rawParas = repaired.split(/\n{2,}/).map(s => s.trim()).filter(Boolean);
  const out = [];
  const headingLineRe = /^(?:#{1,6}\s+\S+|\*\*[^*\n]{1,48}\*\*|(?:摘要|引言|绪论|相关工作|研究背景|方法|实验|实验结果|结果与讨论|消融实验|讨论|局限性|结论|致谢|参考文献|附录)|(?:\d+(?:\.\d+){0,2}\.?|[IVX]+\.)\s+[\u4e00-\u9fffA-Za-z].{0,42})$/;
  for (const para of rawParas) {
    const lines = para.split('\n').map(l => l.trim()).filter(Boolean);
    if (lines.length >= 2 && headingLineRe.test(lines[0]) && lines[0].length <= 48) {
      out.push(lines[0]);
      out.push(lines.slice(1).join('\n'));
    } else {
      out.push(para);
    }
  }
  return out;
}

function cleanBlockAlignedText(text, kind) {
  let s = String(text || '').trim();
  if (!s) return '';
  if (kind === 'heading' || kind === 'title') {
    s = s.replace(/^#{1,6}\s+/, '').trim();
    if (/^\*\*[^*\n]+\*\*$/.test(s)) s = s.slice(2, -2).trim();
  }
  return s;
}

/** Finds safe sentence break indices outside inline code, LaTeX math, and **bold** spans. */
function safeSentenceBreaks(text) {
  const blocked = [];
  const spanRe = /\$\$[\s\S]+?\$\$|\\\[[\s\S]+?\\\]|\\\([\s\S]+?\\\)|\$[^$\n]{1,220}?\$|`[^`\n]{1,120}`|\*\*[^*\n]{1,180}\*\*/g;
  for (const m of text.matchAll(spanRe)) blocked.push([m.index, m.index + m[0].length]);
  const inBlocked = pos => blocked.some(([a, b]) => pos > a && pos < b);
  const cuts = [];
  for (const m of text.matchAll(/[。！？；!?][”’」』）)]*|\.\s+(?=[A-Z\u4e00-\u9fff])/g)) {
    const pos = m.index + m[0].length;
    if (pos >= 36 && text.length - pos >= 36 && !inBlocked(pos)) cuts.push(pos);
  }
  return cuts;
}

/**
 * Aligns a legacy whole-page translation string onto structured page blocks WITHOUT
 * ever slicing mid-word, mid-email, mid-Chinese-phrase, mid-LaTeX, or mid-Markdown.
 * Redundant fragmented blocks absorbed by an intact paragraph receive LEGACY_COVERED.
 */
export function alignLegacyTranslationToBlocks(legacyText = '', blocks = []) {
  const paras = splitLegacyParagraphs(legacyText);
  const textBlocks = blocks.filter(b => b.kind !== 'figure');
  if (!paras.length || !textBlocks.length) return {};

  const map = {};
  if (paras.length === textBlocks.length) {
    textBlocks.forEach((b, i) => { map[b.id] = cleanBlockAlignedText(paras[i], b.kind); });
    return map;
  }

  // Expand only genuinely long multi-sentence prose paragraphs when there are more textBlocks than paras,
  // strictly at safe sentence boundaries (never arbitrary character offsets!).
  let units = paras.slice();
  while (units.length < textBlocks.length) {
    let bestIdx = -1;
    let bestCut = -1;
    let bestLen = 0;
    for (let i = 0; i < units.length; i++) {
      if (units[i].length < 180 || units[i].length <= bestLen) continue;
      const cuts = safeSentenceBreaks(units[i]);
      if (!cuts.length) continue;
      const mid = units[i].length / 2;
      let nearest = cuts[0];
      for (const c of cuts) if (Math.abs(c - mid) < Math.abs(nearest - mid)) nearest = c;
      bestIdx = i;
      bestCut = nearest;
      bestLen = units[i].length;
    }
    if (bestIdx < 0) break;
    const left = units[bestIdx].slice(0, bestCut).trim();
    const right = units[bestIdx].slice(bestCut).trim();
    if (!left || !right) break;
    units.splice(bestIdx, 1, left, right);
  }

  if (units.length === textBlocks.length) {
    textBlocks.forEach((b, i) => { map[b.id] = cleanBlockAlignedText(units[i], b.kind); });
    return map;
  }

  if (units.length < textBlocks.length) {
    // Fewer intact translation paragraphs than fragmented PDF blocks:
    // place each intact paragraph on its proportional primary block and mark covered siblings LEGACY_COVERED.
    const totalSrc = textBlocks.reduce((s, b) => s + Math.max(10, b.text.length), 0);
    const totalTr = units.reduce((s, u) => s + Math.max(10, u.length), 0);
    const srcCum = [];
    let accS = 0;
    for (const b of textBlocks) { srcCum.push(accS / totalSrc); accS += Math.max(10, b.text.length); }

    let minSlot = 0;
    let accT = 0;
    for (let i = 0; i < units.length; i++) {
      const remaining = units.length - 1 - i;
      const maxSlot = textBlocks.length - 1 - remaining;
      const ratio = accT / totalTr;
      accT += Math.max(10, units[i].length);
      let slot = minSlot;
      if (i === 0) slot = 0;
      else if (i === units.length - 1) {
        // Place last paragraph on the block closest to its proportional start within [minSlot..maxSlot]
        let best = minSlot;
        let bestDist = Infinity;
        for (let k = minSlot; k <= maxSlot; k++) {
          const d = Math.abs(srcCum[k] - ratio);
          if (d < bestDist) { bestDist = d; best = k; }
        }
        slot = best;
      } else {
        let best = minSlot;
        let bestDist = Infinity;
        for (let k = minSlot; k <= maxSlot; k++) {
          const d = Math.abs(srcCum[k] - ratio);
          if (d < bestDist) { bestDist = d; best = k; }
        }
        slot = best;
      }
      map[textBlocks[slot].id] = cleanBlockAlignedText(units[i], textBlocks[slot].kind);
      minSlot = slot + 1;
    }
    for (const b of textBlocks) {
      if (!(b.id in map)) map[b.id] = LEGACY_COVERED;
    }
    return map;
  }

  // More translated paragraphs than PDF blocks: group consecutive intact paragraphs proportionally.
  const totalSrc = textBlocks.reduce((s, b) => s + Math.max(10, b.text.length), 0);
  const totalTr = units.reduce((s, u) => s + Math.max(10, u.length), 0);
  let uIdx = 0;
  let accS = 0;
  let accT = 0;
  for (let i = 0; i < textBlocks.length; i++) {
    const b = textBlocks[i];
    if (i === textBlocks.length - 1) {
      map[b.id] = cleanBlockAlignedText(units.slice(uIdx).join('\n\n'), b.kind);
      break;
    }
    accS += Math.max(10, b.text.length);
    const targetTr = (accS / totalSrc) * totalTr;
    const minTake = 1;
    const maxEnd = units.length - (textBlocks.length - 1 - i);
    const group = [];
    while (uIdx < maxEnd) {
      group.push(units[uIdx]);
      accT += Math.max(10, units[uIdx].length);
      uIdx += 1;
      if (group.length >= minTake && accT >= targetTr) break;
    }
    map[b.id] = cleanBlockAlignedText(group.join('\n\n'), b.kind);
  }
  return map;
}

/** Extracts numbered [1] ... references from page blocks for inline citation hover previews. */
export function extractReferenceMap(blocksByPage = {}) {
  const refs = {};
  let inRefs = false;
  let lastRef = '';
  const pages = Object.keys(blocksByPage).map(Number).sort((a, b) => a - b);
  for (const p of pages) {
    for (const block of blocksByPage[p] || []) {
      if (block.kind === 'figure' || !block.text) continue;
      if (block.kind === 'heading') {
        if (/^(?:\d+\.?\s*)?(?:references|bibliography|参考文献)/i.test(block.text)) { inRefs = true; lastRef = ''; continue; }
        if (inRefs && /^(?:[A-Z\d.]*\s*)?(?:appendix|supplementary|附录)/i.test(block.text)) { inRefs = false; continue; }
      }
      if (!inRefs) continue;
      const entries = [...block.text.matchAll(/(?:^|\s)\[(\d{1,3})\]\s*/g)];
      if (!entries.length) {
        if (lastRef && refs[lastRef].length < 320) refs[lastRef] = `${refs[lastRef]} ${block.text}`.slice(0, 320);
        continue;
      }
      entries.forEach((m, idx) => {
        const end = idx + 1 < entries.length ? entries[idx + 1].index : block.text.length;
        const body = block.text.slice(m.index + m[0].length, end).trim();
        if (body) { refs[m[1]] = body.slice(0, 320); lastRef = m[1]; }
      });
    }
  }
  return refs;
}
