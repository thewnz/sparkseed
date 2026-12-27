// Layout-aware PDF page segmentation (1-col & 2-col reading order, watermark/header filtering,
// semantic block typing, normalized bounding boxes, figure cropping, and citation parsing).

const headingPattern = /^(?:abstract|introduction|related\s+work|background|preliminaries|method(?:s|ology)?|approach|architecture|experiments?|evaluation|results?|discussion|limitations?|conclusion(?:s)?|acknowledg(?:e)?ments?|references|bibliography|appendix|摘要|引言|绪论|相关工作|方法|实验|结果|讨论|结论|参考文献|附录|(?:\d+(?:\.\d+){0,2}|[IVX]+\.)\s+[A-Z\u4e00-\u9fa5].{1,72})$/i;
const captionPattern = /^(?:Figure|Fig\.|Table|Algorithm|Listing|图|表)\s*\d+[a-z]?[\s:：.\-—]/i;
const formulaHintPattern = /(?:=|∑|∫|∏|≈|≤|≥|∈|∀|∃|→|⇒|∂|∇|α|β|γ|Δ|θ|λ|σ|ω|ℝ|𝔼|softmax|argmin|argmax|\(\d+\)\s*$)/;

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

    // Convert PDF bottom-left coordinates into viewport top-left normalized [0..1]
    const [vx, vy] = viewport.convertToViewportPoint
      ? viewport.convertToViewportPoint(t[4], t[5])
      : [t[4], height - t[5]];
    const fontSize = Math.max(4, Math.hypot(t[2], t[3]) * (viewport.scale || 1));
    const itemWidth = Math.max(2, (item.width || 0) * (viewport.scale || 1));
    const x = Math.max(0, Math.min(1, vx / width));
    const y = Math.max(0, Math.min(1, (vy - fontSize * 0.85) / height));
    const w = Math.max(0.002, Math.min(1 - x, itemWidth / width));
    const h = Math.max(0.005, Math.min(1 - y, (fontSize * 1.15) / height));

    // Filter tiny running headers / page numbers in extreme margins
    if ((y < 0.032 || y > 0.958) && str.trim().length <= 48 && w < 0.55) continue;

    glyphs.push({ str, x, y, w, h, fontSize, fontName: item.fontName || '' });
  }

  if (!glyphs.length) return [];

  // Median body font size for heading/title heuristics
  const sizes = glyphs.map(g => g.fontSize).sort((a, b) => a - b);
  const bodyFont = sizes[Math.floor(sizes.length * 0.5)] || 10;

  // Detect 2-column layout: count items strictly left vs strictly right vs crossing center [0.46..0.54]
  let leftOnly = 0;
  let rightOnly = 0;
  let crossing = 0;
  for (const g of glyphs) {
    if (g.y < 0.22 && pageNumber === 1) continue; // skip title/author banner on page 1
    const r = g.x + g.w;
    if (r < 0.49) leftOnly++;
    else if (g.x > 0.51) rightOnly++;
    else if (g.x < 0.46 && r > 0.54) crossing++;
  }
  const isTwoColumn = leftOnly >= 12 && rightOnly >= 12 && crossing < Math.min(leftOnly, rightOnly) * 0.35;

  // Assign each glyph to band/column: full-width (0), left col (1), right col (2)
  function buildLines(subset) {
    if (!subset.length) return [];
    const sorted = [...subset].sort((a, b) => Math.abs(a.y - b.y) < Math.min(a.h, b.h) * 0.55 ? a.x - b.x : a.y - b.y);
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
      for (let i = 0; i < line.items.length; i++) {
        const cur = line.items[i];
        const prev = line.items[i - 1];
        if (prev) {
          const gap = cur.x - (prev.x + prev.w);
          const needsSpace = gap > 0.003 && !text.endsWith(' ') && !cur.str.startsWith(' ');
          if (needsSpace) text += ' ';
        }
        text += cur.str;
      }
      return {
        text: text.replace(/\s+/g, ' ').trim(),
        x: line.x,
        y: line.y,
        w: Math.max(0.01, line.right - line.x),
        h: Math.max(0.008, line.h),
        bottom: line.bottom,
        maxFont: line.maxFont,
      };
    }).filter(l => l.text);
  }

  let orderedLines = [];
  if (!isTwoColumn) {
    orderedLines = buildLines(glyphs);
  } else {
    // Partition into top full-width banner, left col, right col, bottom full-width
    const fullLines = buildLines(glyphs);
    let bannerBottom = 0;
    const banner = [];
    const rest = [];
    for (const l of fullLines) {
      if (l.x < 0.44 && l.x + l.w > 0.56 && l.y < 0.42 && !rest.length) {
        banner.push(l);
        bannerBottom = Math.max(bannerBottom, l.bottom);
      } else {
        rest.push(l);
      }
    }
    const leftGlyphs = [];
    const rightGlyphs = [];
    const bottomFullGlyphs = [];
    for (const g of glyphs) {
      if (g.y < bannerBottom - 0.004) continue;
      if (g.x < 0.44 && g.x + g.w > 0.58) bottomFullGlyphs.push(g);
      else if (g.x + g.w * 0.5 < 0.5) leftGlyphs.push(g);
      else rightGlyphs.push(g);
    }
    orderedLines = [
      ...banner,
      ...buildLines(leftGlyphs),
      ...buildLines(rightGlyphs),
      ...buildLines(bottomFullGlyphs),
    ];
  }

  // Group adjacent lines into semantic paragraphs / headings / captions / formulas
  const blocks = [];
  let current = null;

  function flush() {
    if (!current) return;
    const text = current.lines.join(' ')
      .replace(/([a-zA-Z])-\s+([a-zA-Z])/g, '$1$2') // de-hyphenate wrapped English words
      .replace(/\s+/g, ' ')
      .trim();
    if (text) {
      let kind = 'paragraph';
      if (pageNumber === 1 && blocks.length === 0 && current.maxFont >= bodyFont * 1.25 && text.length <= 180) {
        kind = 'title';
      } else if (captionPattern.test(text)) {
        kind = 'caption';
      } else if ((current.maxFont >= bodyFont * 1.12 && text.length <= 95) || (text.length <= 72 && headingPattern.test(text))) {
        kind = 'heading';
      } else if (pageNumber === 1 && blocks.length <= 2 && blocks[0]?.kind === 'title' && current.y < 0.34 && text.length <= 260) {
        kind = 'author';
      } else if (current.lines.length <= 2 && text.length <= 120 && formulaHintPattern.test(text) && (text.match(/[a-zA-Z]{4,}/g) || []).length <= 4) {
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
    if (!current) {
      current = { lines: [line.text], x: line.x, right: line.x + line.w, y: line.y, bottom: line.bottom, lastH: line.h, maxFont: line.maxFont };
      continue;
    }
    const vGap = line.y - current.bottom;
    const colSwitch = Math.abs(line.x - current.x) > 0.28 || vGap < -0.04;
    const largeGap = vGap > Math.max(current.lastH, line.h) * 0.95;
    const fontJump = Math.abs(line.maxFont - current.maxFont) > bodyFont * 0.22;
    const startsHeading = line.text.length <= 68 && headingPattern.test(line.text);
    const startsCaption = captionPattern.test(line.text);
    const prevWasHeading = current.lines.length === 1 && current.lines[0].length <= 68 && headingPattern.test(current.lines[0]);

    if (colSwitch || largeGap || fontJump || startsHeading || startsCaption || prevWasHeading) {
      flush();
      current = { lines: [line.text], x: line.x, right: line.x + line.w, y: line.y, bottom: line.bottom, lastH: line.h, maxFont: line.maxFont };
    } else {
      current.lines.push(line.text);
      current.x = Math.min(current.x, line.x);
      current.right = Math.max(current.right, line.x + line.w);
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
      // Find vertical whitespace gap immediately above this caption (typical for figures)
      // or immediately below this caption (typical for tables)
      const isTable = /^(?:Table|表)\b/i.test(block.text);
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
  // Proportional distribution by character length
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
