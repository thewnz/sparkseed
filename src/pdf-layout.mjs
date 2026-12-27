// Layout-aware PDF page segmentation (band-aware XY-Cut 1-col & 2-col reading order,
// running header/footer/watermark filtering, first-line indent & short-line paragraph breaks,
// list/caption/heading/formula isolation, normalized bboxes, figure cropping, and citation parsing).

const headingPattern = /^(?:abstract|introduction|related\s+work|background|preliminaries|method(?:s|ology)?|approach|architecture|experiments?|evaluation|results?|discussion|limitations?|conclusion(?:s)?|acknowledg(?:e)?ments?|references|bibliography|appendix|broader\s+impact|ethics\s+statement|摘要|引言|绪论|相关工作|方法|实验|结果|讨论|结论|参考文献|附录|(?:\d+(?:\.\d+){0,2}\.?|[IVX]+\.)\s+[A-Z\u4e00-\u9fa5].{1,78})$/i;
const captionPattern = /^(?:Figure|Fig\.|Table|Tab\.|Algorithm|Listing|图|表|算法)\s*\d+[a-z]?[\s:：.\-—]/i;
const listItemPattern = /^(?:[•◦▪▫▸►–—-]\s+|\(\s*(?:\d{1,2}|[a-z]|[ivx]{1,4})\s*\)\s+|\d{1,2}[.)]\s+(?=[A-Z\u4e00-\u9fa5]))/i;
const runningBoilerplatePattern = /^(?:\d{1,4}|(?:preprint|under\s+review|published\s+as\s+a\s+conference\s+paper|proceedings\s+of|accepted\s+at|copyright|©|arxiv:\d{4}\.\d+).*)$/i;
const formulaHintPattern = /(?:=|∑|∫|∏|≈|≤|≥|∈|∀|∃|→|⇒|⇔|∂|∇|α|β|γ|Δ|θ|λ|σ|ω|ℝ|ℕ|ℤ|𝔼|softmax|argmin|argmax|log\s*p|\(\d+(?:\.\d+)?\)\s*$)/;
const equationNumberEndPattern = /\(\d+(?:\.\d+)?\)\s*$/;
const sentenceEndPattern = /[.!?。！？:：；;]\s*(?:["”’)\]]|\[\d+(?:[,;\s–-]+\d+)*\])*\s*$/;

function isFormulaLine(line, colLeft, colRight) {
  const text = line.text;
  if (!text || text.length > 160) return false;
  if (captionPattern.test(text) || headingPattern.test(text)) return false;
  const hasEqNum = equationNumberEndPattern.test(text);
  const hasMath = formulaHintPattern.test(text);
  if (!hasEqNum && !hasMath) return false;
  const words = text.match(/[A-Za-z]{4,}/g) || [];
  const mathChars = (text.match(/[=≈≠≤≥<>∈∉⊂⊃∑∏∫∂∇±×÷→⇒⇔^_{}()[\]|α-ωΑ-ΩΔℝℕℤℚ𝔼]/g) || []).length;
  const mathRatio = mathChars / Math.max(1, text.length);
  const colW = Math.max(0.15, colRight - colLeft);
  const centered = line.x > colLeft + colW * 0.08 && (line.x + line.w) < colRight - colW * 0.08;
  if (hasEqNum && (hasMath || mathRatio >= 0.08) && words.length <= 6) return true;
  if (centered && hasMath && words.length <= 4 && mathRatio >= 0.1) return true;
  if (mathRatio >= 0.22 && words.length <= 3) return true;
  return false;
}

/**
 * Extracts structured, reading-order semantic blocks with normalized [0..1] bboxes
 * from pdfjs-dist `textContent` and `viewport`.
 */
export function extractPageBlocks(textContent, viewport, pageNumber = 1) {
  const width = viewport?.width || 1;
  const height = viewport?.height || 1;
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
    const fontSize = Math.max(4, Math.hypot(t[2], t[3]) * (viewport.scale || 1));
    const itemWidth = Math.max(2, (item.width || 0) * (viewport.scale || 1));
    const x = Math.max(0, Math.min(1, vx / width));
    const y = Math.max(0, Math.min(1, (vy - fontSize * 0.85) / height));
    const w = Math.max(0.002, Math.min(1 - x, itemWidth / width));
    const h = Math.max(0.005, Math.min(1 - y, (fontSize * 1.15) / height));

    const trimmed = str.trim();
    // Filter running headers, page numbers, conference footers in extreme top/bottom margins
    if ((y < 0.036 || y > 0.952) && trimmed.length <= 72) continue;
    if ((y < 0.056 || y > 0.932) && trimmed.length <= 96 && runningBoilerplatePattern.test(trimmed)) continue;

    glyphs.push({ str, x, y, w, h, fontSize, fontName: item.fontName || '' });
  }

  if (!glyphs.length) return [];

  // Median body font size for heading/title heuristics
  const sizes = glyphs.map(g => g.fontSize).sort((a, b) => a - b);
  const bodyFont = sizes[Math.floor(sizes.length * 0.5)] || 10;

  // Build visual lines from a glyph subset
  function buildLines(subset, colId = 0) {
    if (!subset.length) return [];
    const sorted = [...subset].sort((a, b) =>
      Math.abs(a.y - b.y) < Math.min(a.h, b.h) * 0.55 ? a.x - b.x : a.y - b.y
    );
    const lines = [];
    for (const g of sorted) {
      const prev = lines.at(-1);
      if (prev && Math.abs(g.y - prev.y) < Math.max(prev.h, g.h) * 0.62) {
        prev.items.push(g);
        prev.x = Math.min(prev.x, g.x);
        prev.right = Math.max(prev.right, g.x + g.w);
        prev.y = Math.min(prev.y, g.y);
        prev.bottom = Math.max(prev.bottom, g.y + g.h);
        prev.h = prev.bottom - prev.y;
        prev.maxFont = Math.max(prev.maxFont, g.fontSize);
      } else {
        lines.push({
          items: [g],
          x: g.x,
          right: g.x + g.w,
          y: g.y,
          bottom: g.y + g.h,
          h: g.h,
          maxFont: g.fontSize,
        });
      }
    }
    return lines.map(line => {
      line.items.sort((a, b) => a.x - b.x);
      let text = '';
      // Dominant font size weighted by character count (resists tall math glyphs causing false fontJump)
      const fontBuckets = [];
      for (let i = 0; i < line.items.length; i++) {
        const cur = line.items[i];
        const prev = line.items[i - 1];
        if (prev) {
          const gap = cur.x - (prev.x + prev.w);
          const needsSpace = gap > 0.003 && !text.endsWith(' ') && !cur.str.startsWith(' ');
          if (needsSpace) text += ' ';
        }
        text += cur.str;
        fontBuckets.push({ size: cur.fontSize, weight: Math.max(1, cur.str.trim().length) });
      }
      fontBuckets.sort((a, b) => a.size - b.size);
      const totalWeight = fontBuckets.reduce((s, b) => s + b.weight, 0);
      let acc = 0;
      let domFont = line.maxFont;
      for (const b of fontBuckets) {
        acc += b.weight;
        if (acc >= totalWeight * 0.5) { domFont = b.size; break; }
      }
      const hasCenterGutter = line.items.some((cur, idx) => {
        if (idx === 0) return false;
        const prev = line.items[idx - 1];
        const prevR = prev.x + prev.w;
        const gap = cur.x - prevR;
        return gap > 0.045 && prevR <= 0.53 && cur.x >= 0.47;
      });
      return {
        text: text.replace(/\s+/g, ' ').trim(),
        x: line.x,
        right: line.right,
        y: line.y,
        w: Math.max(0.01, line.right - line.x),
        h: Math.max(0.008, line.h),
        bottom: line.bottom,
        maxFont: line.maxFont,
        domFont,
        colId,
        hasCenterGutter,
      };
    }).filter(l => l.text);
  }

  // Detect 2-column layout and find optimal center gutter
  let leftOnly = 0;
  let rightOnly = 0;
  let crossing = 0;
  for (const g of glyphs) {
    if (g.y < 0.22 && pageNumber === 1) continue;
    const r = g.x + g.w;
    if (r < 0.495) leftOnly++;
    else if (g.x > 0.505) rightOnly++;
    else if (g.x < 0.45 && r > 0.55) crossing++;
  }
  const isTwoColumn = leftOnly >= 6 && rightOnly >= 6 && crossing < Math.min(leftOnly, rightOnly) * 0.35;

  // Band-aware XY-Cut ordering: preserves reading order even with mid-page full-width figures/tables/equations
  let orderedLines = [];
  if (!isTwoColumn) {
    orderedLines = buildLines(glyphs, 0);
  } else {
    const rawFullLines = buildLines(glyphs, 0);
    const fullSpanBands = [];
    for (const l of rawFullLines) {
      if (!l.hasCenterGutter && l.x < 0.43 && l.right > 0.57 && l.w > 0.50) {
        const lastBand = fullSpanBands.at(-1);
        if (lastBand && l.y - lastBand.bottom < Math.max(l.h, 0.025) * 1.8) {
          lastBand.bottom = Math.max(lastBand.bottom, l.bottom);
          lastBand.lines.push(l);
        } else {
          fullSpanBands.push({ y: l.y, bottom: l.bottom, lines: [l] });
        }
      }
    }

    let cursorY = -0.01;
    const processColumnRegion = (minY, maxY, bandIdx) => {
      const regionGlyphs = glyphs.filter(g => g.y >= minY && g.y < maxY);
      if (!regionGlyphs.length) return;
      const leftG = [];
      const rightG = [];
      for (const g of regionGlyphs) {
        if (g.x + g.w * 0.5 < 0.5) leftG.push(g);
        else rightG.push(g);
      }
      orderedLines.push(...buildLines(leftG, bandIdx * 2 + 1));
      orderedLines.push(...buildLines(rightG, bandIdx * 2 + 2));
    };

    fullSpanBands.forEach((band, idx) => {
      processColumnRegion(cursorY, band.y - 0.002, idx);
      orderedLines.push(...band.lines.map(l => ({ ...l, colId: 100 + idx })));
      cursorY = band.bottom + 0.002;
    });
    processColumnRegion(cursorY, 1.05, fullSpanBands.length);
  }

  // Compute per-column left/right margins and typical line spacing for accurate indent & short-line detection
  const colBounds = new Map();
  for (const l of orderedLines) {
    const cur = colBounds.get(l.colId) || { lefts: [], rights: [], gaps: [], prevBottom: null };
    cur.lefts.push(l.x);
    cur.rights.push(l.right);
    if (cur.prevBottom !== null) {
      const g = l.y - cur.prevBottom;
      if (g > -0.002 && g < 0.03) cur.gaps.push(g);
    }
    cur.prevBottom = l.bottom;
    colBounds.set(l.colId, cur);
  }
  const colStats = new Map();
  for (const [cid, data] of colBounds.entries()) {
    const sortedL = [...data.lefts].sort((a, b) => a - b);
    const sortedR = [...data.rights].sort((a, b) => a - b);
    const sortedG = [...data.gaps].sort((a, b) => a - b);
    const colLeft = sortedL[Math.floor(sortedL.length * 0.15)] ?? 0.05;
    const colRight = sortedR[Math.floor(sortedR.length * 0.85)] ?? 0.95;
    const medianGap = sortedG[Math.floor(sortedG.length * 0.5)] ?? 0.004;
    colStats.set(cid, { colLeft, colRight, colW: Math.max(0.15, colRight - colLeft), medianGap });
  }

  // Group adjacent lines into semantic paragraphs / headings / captions / lists / formulas
  const blocks = [];
  let current = null;

  function flush() {
    if (!current) return;
    const text = current.lines.join(' ')
      .replace(/([a-zA-Z])-\s+([a-zA-Z])/g, '$1$2')
      .replace(/\s+/g, ' ')
      .trim();
    if (text) {
      let kind = 'paragraph';
      if (current.isFormula) {
        kind = 'formula';
      } else if (pageNumber === 1 && blocks.length === 0 && current.domFont >= bodyFont * 1.22 && text.length <= 200) {
        kind = 'title';
      } else if (captionPattern.test(text)) {
        kind = 'caption';
      } else if ((current.domFont >= bodyFont * 1.12 && text.length <= 105 && !sentenceEndPattern.test(text)) || (text.length <= 78 && headingPattern.test(text))) {
        kind = 'heading';
      } else if (pageNumber === 1 && blocks.length <= 2 && blocks[0]?.kind === 'title' && !blocks.some(b => b.kind === 'heading') && current.y < 0.36 && text.length <= 320) {
        kind = 'author';
      } else if (listItemPattern.test(text)) {
        kind = 'list';
      } else if (current.lines.length <= 3 && text.length <= 150 && formulaHintPattern.test(text) && (text.match(/[a-zA-Z]{4,}/g) || []).length <= 4) {
        kind = 'formula';
      }
      const bx = Math.max(0, current.x - 0.006);
      const by = Math.max(0, current.y - 0.004);
      blocks.push({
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
      });
    }
    current = null;
  }

  for (const line of orderedLines) {
    const stats = colStats.get(line.colId) || { colLeft: 0.05, colRight: 0.95, colW: 0.9, medianGap: 0.004 };
    const lineFormula = isFormulaLine(line, stats.colLeft, stats.colRight);

    if (!current) {
      current = {
        lines: [line.text],
        x: line.x,
        right: line.right,
        lastRight: line.right,
        y: line.y,
        bottom: line.bottom,
        lastH: line.h,
        maxFont: line.maxFont,
        domFont: line.domFont,
        colId: line.colId,
        isFormula: lineFormula,
      };
      continue;
    }

    const vGap = line.y - current.bottom;
    const colSwitch = line.colId !== current.colId || Math.abs(line.x - current.x) > 0.28 || vGap < -0.04;
    const gapThreshold = Math.max(Math.max(current.lastH, line.h) * 0.72, stats.medianGap * 2.1 + 0.004);
    const largeGap = vGap > gapThreshold;
    const fontJump = Math.abs(line.domFont - current.domFont) > bodyFont * 0.2;
    const startsHeading = line.text.length <= 78 && headingPattern.test(line.text);
    const startsCaption = captionPattern.test(line.text);
    const startsList = listItemPattern.test(line.text);
    const prevText = current.lines.at(-1) || '';
    const prevWasHeading = current.lines.length <= 2 && current.lines.join(' ').length <= 78 && headingPattern.test(current.lines.join(' '));
    const formulaBoundary = lineFormula !== current.isFormula;

    // Academic paragraph boundary detection: first-line indent OR short sentence-ending line
    const indentedStart = (line.x - stats.colLeft) > Math.max(0.014, stats.colW * 0.032) && sentenceEndPattern.test(prevText);
    const shortEndedPrev = (stats.colRight - current.lastRight) > Math.max(0.06, stats.colW * 0.16) && sentenceEndPattern.test(prevText);

    if (
      colSwitch
      || largeGap
      || fontJump
      || startsHeading
      || startsCaption
      || startsList
      || prevWasHeading
      || formulaBoundary
      || indentedStart
      || shortEndedPrev
    ) {
      flush();
      current = {
        lines: [line.text],
        x: line.x,
        right: line.right,
        lastRight: line.right,
        y: line.y,
        bottom: line.bottom,
        lastH: line.h,
        maxFont: line.maxFont,
        domFont: line.domFont,
        colId: line.colId,
        isFormula: lineFormula,
      };
    } else {
      current.lines.push(line.text);
      current.x = Math.min(current.x, line.x);
      current.right = Math.max(current.right, line.right);
      current.lastRight = line.right;
      current.bottom = Math.max(current.bottom, line.bottom);
      current.lastH = line.h;
      current.maxFont = Math.max(current.maxFont, line.maxFont);
    }
  }
  flush();

  return blocks;
}

/**
 * Detects visual figure/table regions directly above or below caption blocks on a rendered PDF canvas
 * and crops them cleanly as JPEG data URLs so Translation & Reflow views preserve figures in-place.
 */
export function attachCroppedFigures(blocks, canvas) {
  if (!canvas || !canvas.width || !canvas.height || !blocks?.length) return blocks;
  const result = [];
  for (let i = 0; i < blocks.length; i++) {
    const block = blocks[i];
    if (block.kind === 'caption') {
      const isTable = /^(?:Table|Tab\.|表)\b/i.test(block.text);
      const prev = blocks[i - 1];
      const next = blocks[i + 1];
      let cropY = null;
      let cropH = null;
      if (!isTable) {
        const topLimit = prev && prev.bbox.y + prev.bbox.h < block.bbox.y - 0.05 ? prev.bbox.y + prev.bbox.h + 0.008 : Math.max(0.04, block.bbox.y - 0.34);
        const gap = block.bbox.y - topLimit;
        if (gap >= 0.08 && gap <= 0.55) {
          cropY = topLimit;
          cropH = gap - 0.006;
        }
      } else {
        const bottomLimit = next && next.bbox.y > block.bbox.y + block.bbox.h + 0.05 ? next.bbox.y - 0.008 : Math.min(0.95, block.bbox.y + block.bbox.h + 0.32);
        const gap = bottomLimit - (block.bbox.y + block.bbox.h);
        if (gap >= 0.07 && gap <= 0.52) {
          cropY = block.bbox.y + block.bbox.h + 0.006;
          cropH = gap;
        }
      }
      if (cropY !== null && cropH !== null && cropH > 0.05) {
        try {
          const padX = 0.04;
          const sx = Math.max(0, Math.min(canvas.width - 1, Math.floor(padX * canvas.width)));
          const sy = Math.max(0, Math.min(canvas.height - 1, Math.floor(cropY * canvas.height)));
          const sw = Math.max(1, Math.min(canvas.width - sx, Math.floor((1 - padX * 2) * canvas.width)));
          const sh = Math.max(1, Math.min(canvas.height - sy, Math.floor(cropH * canvas.height)));
          const off = document.createElement('canvas');
          const scale = Math.min(1, 960 / sw);
          off.width = Math.max(1, Math.round(sw * scale));
          off.height = Math.max(1, Math.round(sh * scale));
          const ctx = off.getContext('2d');
          if (!ctx) {
            result.push(block);
            continue;
          }
          ctx.fillStyle = '#ffffff';
          ctx.fillRect(0, 0, off.width, off.height);
          ctx.drawImage(canvas, sx, sy, sw, sh, 0, 0, off.width, off.height);
          const imageUrl = off.toDataURL('image/jpeg', 0.86);
          if (!isTable) {
            result.push({
              id: `${block.id}-fig`,
              page: block.page,
              kind: 'figure',
              imageUrl,
              caption: block.text,
              bbox: { x: padX, y: cropY, w: 1 - padX * 2, h: cropH },
            });
          }
          result.push(block);
          if (isTable) {
            result.push({
              id: `${block.id}-tbl`,
              page: block.page,
              kind: 'figure',
              imageUrl,
              caption: block.text,
              bbox: { x: padX, y: cropY, w: 1 - padX * 2, h: cropH },
            });
          }
          continue;
        } catch { /* ignore crop errors */ }
      }
    }
    result.push(block);
  }
  return result;
}

/**
 * Aligns a legacy whole-page translation string onto structured page blocks so previously
 * translated pages immediately benefit from bbox hover sync and structured bilingual typesetting.
 */
export function alignLegacyTranslationToBlocks(legacyText = '', blocks = []) {
  const paras = String(legacyText || '').split(/\n{2,}/).map(s => s.trim()).filter(Boolean);
  const textBlocks = blocks.filter(b => b.kind !== 'figure');
  if (!paras.length || !textBlocks.length) return {};
  const map = {};
  if (paras.length === textBlocks.length) {
    textBlocks.forEach((b, i) => { map[b.id] = paras[i]; });
    return map;
  }
  const totalSrc = textBlocks.reduce((s, b) => s + Math.max(10, b.text.length), 0);
  const fullTr = paras.join('\n\n');
  let cursor = 0;
  for (let i = 0; i < textBlocks.length; i++) {
    const b = textBlocks[i];
    if (i === textBlocks.length - 1) {
      map[b.id] = fullTr.slice(cursor).trim();
    } else {
      const share = Math.round((Math.max(10, b.text.length) / totalSrc) * fullTr.length);
      let cut = Math.min(fullTr.length, cursor + share);
      const nextBreak = fullTr.indexOf('\n\n', cut);
      const prevBreak = fullTr.lastIndexOf('\n\n', cut);
      if (nextBreak > cursor && nextBreak - cut < 140) cut = nextBreak + 2;
      else if (prevBreak > cursor && cut - prevBreak < 140) cut = prevBreak + 2;
      else {
        const sentEnd = fullTr.indexOf('。', cut);
        if (sentEnd > cursor && sentEnd - cut < 90) cut = sentEnd + 1;
      }
      map[b.id] = fullTr.slice(cursor, cut).trim();
      cursor = cut;
    }
  }
  return map;
}

/** Extracts numbered [1] ... references from page blocks for inline citation hover previews. */
export function extractReferenceMap(blocksByPage = {}) {
  const refs = {};
  let inRefs = false;
  const pages = Object.keys(blocksByPage).map(Number).sort((a, b) => a - b);
  for (const p of pages) {
    for (const block of blocksByPage[p] || []) {
      if (block.kind === 'heading' && /^(?:references|bibliography|参考文献)/i.test(block.text)) {
        inRefs = true;
        continue;
      }
      if (!inRefs || block.kind === 'figure') continue;
      const m = block.text.match(/^\[(\d{1,3})\]\s*(.+)$/);
      if (m) refs[m[1]] = m[2].slice(0, 320);
    }
  }
  return refs;
}
