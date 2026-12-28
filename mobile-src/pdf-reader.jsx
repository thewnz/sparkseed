import { SelectionFloatingBar } from './ui/floating.jsx';
import { memo, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { getDocument, GlobalWorkerOptions, TextLayer } from 'pdfjs-dist';
import PdfWorker from 'pdfjs-dist/build/pdf.worker.min.mjs?worker&inline';
import { attachCroppedFigures, extractPageBlocks } from './pdf-layout.mjs';
import './pdf-text-layer.css';

const api = window.recorder;
const highlightSwatches = [
  { color: '#e6b93d', label: '明黄高亮' },
  { color: '#4ea87b', label: '青绿高亮' },
  { color: '#5a96d6', label: '天蓝高亮' },
  { color: '#cf78a4', label: '柔粉高亮' },
];

class LocalPdfResources {
  fetch({ kind, filename }) { return api.readPdfAsset(kind, filename); }
}

const blockCache = new WeakMap();
function pageBlockCache(pdf) {
  let cache = blockCache.get(pdf);
  if (!cache) blockCache.set(pdf, cache = new Map());
  return cache;
}

export async function extractPdfPageBlocks(pdf, pageNumber) {
  if (!pdf || !Number.isInteger(pageNumber) || pageNumber < 1) return [];
  const cache = pageBlockCache(pdf);
  if (cache.has(pageNumber)) return cache.get(pageNumber);
  let sheet = null;
  let canvas = null;
  try {
    sheet = await pdf.getPage(pageNumber);
    const viewport = sheet.getViewport({ scale: 1.5 });
    const textContent = await sheet.getTextContent();
    const blocks = extractPageBlocks(textContent, viewport, pageNumber);
    if (!blocks.some(block => block.kind === 'caption' || block.kind === 'table')) {
      cache.set(pageNumber, blocks);
      return blocks;
    }
    try {
      canvas = document.createElement('canvas');
      canvas.width = Math.max(1, Math.ceil(viewport.width));
      canvas.height = Math.max(1, Math.ceil(viewport.height));
      await sheet.render({ canvas, viewport }).promise;
      const enriched = attachCroppedFigures(blocks, canvas);
      cache.set(pageNumber, enriched);
      return enriched;
    } catch {
      return blocks;
    }
  } finally {
    if (canvas) { canvas.width = 0; canvas.height = 0; }
    try { sheet?.cleanup?.(); } catch {}
  }
}

export function usePdf(id) {
  const [pdf, setPdf] = useState(null);
  const [outline, setOutline] = useState([]);
  const [error, setError] = useState('');
  useEffect(() => {
    let current = true;
    let task;
    let worker;
    setPdf(null);
    setOutline([]);
    setError('');
    async function load() {
      const data = await api.readPaperPdf(id);
      if (!current) return;
      worker = new PdfWorker();
      GlobalWorkerOptions.workerPort = worker;
      try {
        task = getDocument({ data, BinaryDataFactory: LocalPdfResources, useWorkerFetch: false, isEvalSupported: false });
      } finally {
        GlobalWorkerOptions.workerPort = null;
      }
      const document = await task.promise;
      if (!current) return;
      setPdf(document);
      const items = await document.getOutline().catch(() => null);
      if (current) setOutline(items || []);
    }
    void load().catch(err => {
      if (current) setError(err.name === 'PasswordException'
        ? '这份 PDF 受密码保护，可以用系统阅读器打开。'
        : '无法在阅读器中加载这份 PDF。');
    });
    return () => {
      current = false;
      if (task) void task.destroy().catch(() => {}).finally(() => worker?.terminate());
      else worker?.terminate();
    };
  }, [id]);
  return { pdf, outline, error };
}

export function PdfOutline({ pdf, items, onPage }) {
  const [error, setError] = useState('');
  async function follow(destination) {
    try {
      const dest = typeof destination === 'string' ? await pdf.getDestination(destination) : destination;
      if (!dest) return;
      const target = dest[0];
      onPage(1 + (Number.isInteger(target) ? target : await pdf.getPageIndex(target)));
      setError('');
    } catch { setError('无法跳转到这个目录位置。'); }
  }
  function entries(list) {
    return <ul>{list.map((item, index) => <li key={index}>
      {item.dest ? <button className="quiet" onClick={() => void follow(item.dest)}>{item.title}</button> : <span>{item.title}</span>}
      {(item.items?.length || 0) > 0 && entries(item.items)}
    </li>)}</ul>;
  }
  return <nav aria-label="PDF 目录" className="pdf-outline">
    {entries(items)}
    {error && <p className="error" role="alert">{error}</p>}
  </nav>;
}

const PdfSheetCanvas = memo(function PdfSheetCanvas({ pdf, pageNumber, renderWidth, zoom, annotations, activeAnnotation, evidenceLink, active, syncBlock, onPageBlocks }) {
  const hostRef = useRef(null);
  const layerRef = useRef(null);
  const syncLayerRef = useRef(null);
  const blocksRef = useRef([]);
  const [aspect, setAspect] = useState(1.38);
  const slotWidth = Math.max(220, renderWidth) * zoom;
  const slotHeight = slotWidth * aspect;
  const [ready, setReady] = useState(false);

  function syncOverlay() {
    const target = layerRef.current;
    if (!target) return;
    target.replaceChildren();
    const visible = annotations.filter(item => item.page === pageNumber && item.target !== 'translation');
    if (evidenceLink?.page === pageNumber && evidenceLink.sameSource) {
      visible.push({ ...evidenceLink, kind: 'highlight' });
    }
    for (const annotation of visible) {
      for (const rect of annotation.rects || []) {
        const mark = document.createElement('span');
        mark.className = 'pdf-annotation-mark';
        mark.dataset.kind = annotation.kind;
        mark.dataset.active = annotation.id === activeAnnotation || annotation.id === evidenceLink?.id ? 'true' : '';
        mark.style.left = rect.x * 100 + '%';
        mark.style.top = rect.y * 100 + '%';
        mark.style.width = rect.w * 100 + '%';
        mark.style.height = rect.h * 100 + '%';
        if (annotation.color) mark.style.setProperty('--annotation-color', annotation.color);
        target.append(mark);
      }
    }
  }

  useEffect(() => {
    const target = syncLayerRef.current;
    if (!target) return;
    target.replaceChildren();
    if (!syncBlock || syncBlock.page !== pageNumber || !syncBlock.bbox) return;
    const { x, y, w, h } = syncBlock.bbox;
    const frame = document.createElement('span');
    frame.className = 'pdf-sync-box';
    frame.style.left = x * 100 + '%';
    frame.style.top = y * 100 + '%';
    frame.style.width = w * 100 + '%';
    frame.style.height = h * 100 + '%';
    target.append(frame);
  }, [syncBlock, pageNumber, ready]);

  useEffect(() => {
    syncOverlay();
  }, [annotations, pageNumber, activeAnnotation, evidenceLink, ready]);

  useEffect(() => {
    if (!pdf || !renderWidth || !active) return;
    let alive = true;
    let renderTask;
    let textLayer;
    const container = hostRef.current;
    if (!container) return;

    async function draw() {
      const sheet = await pdf.getPage(pageNumber);
      if (!alive) return;
      const unit = sheet.getViewport({ scale: 1 });
      const fitWidth = Math.max(220, renderWidth);
      const scale = (fitWidth / unit.width) * zoom;
      const viewport = sheet.getViewport({ scale });
      setAspect(unit.height / unit.width);
      const ratio = Math.min(Math.max(devicePixelRatio || 1, 1.5), 2.25, 4096 / Math.max(viewport.width, viewport.height));

      const paper = document.createElement('div');
      paper.className = 'pdf-sheet';
      paper.dataset.page = String(pageNumber);
      paper.style.width = viewport.width + 'px';
      paper.style.height = viewport.height + 'px';
      paper.style.setProperty('--total-scale-factor', String(viewport.scale * viewport.userUnit));

      const canvas = document.createElement('canvas');
      canvas.width = Math.ceil(viewport.width * ratio);
      canvas.height = Math.ceil(viewport.height * ratio);
      canvas.setAttribute('aria-label', 'PDF 第 ' + pageNumber + ' 页');
      paper.append(canvas);

      const overlay = document.createElement('div');
      overlay.className = 'pdf-annotation-layer';
      paper.append(overlay);

      const syncOverlayEl = document.createElement('div');
      syncOverlayEl.className = 'pdf-sync-layer';
      paper.append(syncOverlayEl);

      renderTask = sheet.render({ canvas, viewport, transform: [ratio, 0, 0, ratio, 0, 0] });
      await renderTask.promise;
      if (!alive) return;

      container.replaceChildren(paper);
      layerRef.current = overlay;
      syncLayerRef.current = syncOverlayEl;
      setReady(true);
      syncOverlay();
      if (syncOverlayEl && syncBlock && syncBlock.page === pageNumber && syncBlock.bbox) {
        syncOverlayEl.replaceChildren();
        const frame = document.createElement('span');
        frame.className = 'pdf-sync-box';
        frame.style.left = syncBlock.bbox.x * 100 + '%';
        frame.style.top = syncBlock.bbox.y * 100 + '%';
        frame.style.width = syncBlock.bbox.w * 100 + '%';
        frame.style.height = syncBlock.bbox.h * 100 + '%';
        syncOverlayEl.append(frame);
      }

      const textContent = await sheet.getTextContent();
      if (!alive) return;
      const cache = pageBlockCache(pdf);
      let enrichedBlocks = cache.get(pageNumber);
      if (!enrichedBlocks) {
        enrichedBlocks = attachCroppedFigures(extractPageBlocks(textContent, viewport, pageNumber), canvas);
        cache.set(pageNumber, enrichedBlocks);
      }
      blocksRef.current = enrichedBlocks;
      paper._sparkBlocks = enrichedBlocks;
      onPageBlocks?.(pageNumber, enrichedBlocks);

      const text = document.createElement('div');
      text.className = 'textLayer';
      paper.append(text);
      textLayer = new TextLayer({ textContentSource: textContent, container: text, viewport });
      await textLayer.render();
    }

    void draw().catch(() => {});
    return () => {
      alive = false;
      renderTask?.cancel();
      textLayer?.cancel();
      if (container) {
        for (const c of container.querySelectorAll('canvas')) {
          c.width = 0;
          c.height = 0;
        }
        container.replaceChildren();
      }
      layerRef.current = null;
      syncLayerRef.current = null;
      setReady(false);
    };
  }, [pdf, pageNumber, renderWidth, zoom, active]);

  return (
    <div className="pdf-sheet-slot" data-page={pageNumber}
      style={!active ? { width: slotWidth + 'px', minHeight: slotHeight + 'px' } : undefined}>
      <div ref={hostRef} className="pdf-sheet-host" hidden={!ready} />
      {!ready && (
        <div className="pdf-sheet pdf-sheet-placeholder" data-page={pageNumber}
          style={{ width: slotWidth + 'px', height: slotHeight + 'px' }}>
          <span className="pdf-placeholder-badge">第 {pageNumber} 页</span>
        </div>
      )}
    </div>
  );
});

export function PdfPage({
  pdf, page, jumpSeq = 0, zoom, onZoomChange, annotations = [], activeAnnotation = '',
  syncBlock = null, onPageBlocks, onBlockClick,
  onPageChange, onSelect, onCreate, onTranslate, onExcerpt, onAttach, onAnnotationClick, onDefineTerm, onBindEvidence, evidenceLink,
}) {
  const surface = useRef(null);
  const stack = useRef(null);
  const latest = useRef({ annotations, activeAnnotation, onAnnotationClick, page, evidenceLink, onPageChange, zoom, onZoomChange, onBlockClick });
  latest.current = { annotations, activeAnnotation, onAnnotationClick, page, evidenceLink, onPageChange, zoom, onZoomChange, onBlockClick };
  const [width, setWidth] = useState(0);
  const [anchor, setAnchor] = useState(null);
  const [visiblePage, setVisiblePage] = useState(page);
  const programmaticScroll = useRef(false);
  const programmaticScrollTimer = useRef(null);
  const scrollReportTimer = useRef(null);
  const totalPages = pdf?.numPages || 0;
  const renderWidth = width > 0 ? Math.max(200, width - (width < 520 ? 12 : 48)) : 280;
  const evidenceLocated = Boolean(evidenceLink?.sameSource && evidenceLink.rects?.length);

  useEffect(() => {
    setVisiblePage(page);
  }, [page]);

  useLayoutEffect(() => {
    let timer = null;
    const observer = new ResizeObserver(([entry]) => {
      const next = Math.floor(entry.contentRect.width);
      if (next <= 0) return;
      clearTimeout(timer);
      timer = setTimeout(() => {
        setWidth(prev => (prev === 0 || Math.abs(prev - next) >= 3) ? next : prev);
      }, 40);
    });
    if (surface.current) {
      const style = getComputedStyle(surface.current);
      const initial = Math.floor(surface.current.clientWidth - parseFloat(style.paddingLeft) - parseFloat(style.paddingRight));
      if (initial > 0) setWidth(initial);
      observer.observe(surface.current);
    }
    return () => { clearTimeout(timer); observer.disconnect(); };
  }, []);

  useEffect(() => {
    const el = surface.current;
    if (!el) return;
    function onWheel(event) {
      if (!event.ctrlKey && !event.metaKey) return;
      event.preventDefault();
      const delta = event.deltaY < 0 ? 0.12 : -0.12;
      const next = Math.max(0.5, Math.min(3, +(latest.current.zoom + delta).toFixed(2)));
      if (next !== latest.current.zoom) latest.current.onZoomChange?.(next);
    }
    el.addEventListener('wheel', onWheel, { passive: false });
    return () => el.removeEventListener('wheel', onWheel);
  }, []);

  function scrollToPage(targetPage, rect = null, smooth = true) {
    const container = surface.current;
    const slot = stack.current?.querySelector(`.pdf-sheet-slot[data-page="${targetPage}"]`);
    if (!container || !slot) return;
    programmaticScroll.current = true;
    clearTimeout(programmaticScrollTimer.current);
    const containerRect = container.getBoundingClientRect();
    const slotRect = slot.getBoundingClientRect();
    let targetTop = container.scrollTop + (slotRect.top - containerRect.top) - 12;
    if (rect) {
      targetTop += rect.y * slot.clientHeight - container.clientHeight * 0.3;
    }
    container.scrollTo({ top: Math.max(0, targetTop), behavior: smooth ? 'smooth' : 'auto' });
    programmaticScrollTimer.current = setTimeout(() => { programmaticScroll.current = false; }, smooth ? 420 : 80);
  }

  useEffect(() => {
    if (!totalPages || !jumpSeq) return;
    scrollToPage(page, null, true);
  }, [jumpSeq, totalPages]);

  useEffect(() => {
    if (!totalPages || !evidenceLink || !evidenceLocated) return;
    scrollToPage(evidenceLink.page, evidenceLink.rects[0], true);
  }, [totalPages, evidenceLink, evidenceLocated]);

  useEffect(() => {
    if (!totalPages || !activeAnnotation) return;
    const hit = annotations.find(item => item.id === activeAnnotation && item.target !== 'translation');
    if (hit?.rects?.[0]) scrollToPage(hit.page, hit.rects[0], true);
  }, [totalPages, activeAnnotation]);

  function handleScroll() {
    setAnchor(null);
    if (programmaticScroll.current || !surface.current || !stack.current) return;
    clearTimeout(scrollReportTimer.current);
    scrollReportTimer.current = setTimeout(() => {
      const container = surface.current;
      const slots = stack.current?.querySelectorAll('.pdf-sheet-slot');
      if (!container || !slots?.length) return;
      const midY = container.getBoundingClientRect().top + container.clientHeight * 0.38;
      let bestPage = latest.current.page;
      let bestDist = Infinity;
      for (const slot of slots) {
        const rect = slot.getBoundingClientRect();
        const center = (rect.top + rect.bottom) / 2;
        const dist = (rect.top <= midY && rect.bottom >= midY) ? 0 : Math.abs(center - midY);
        if (dist < bestDist) {
          bestDist = dist;
          bestPage = Number(slot.dataset.page) || bestPage;
        }
      }
      setVisiblePage(bestPage);
      if (bestPage !== latest.current.page) {
        latest.current.onPageChange?.(bestPage);
      }
    }, 90);
  }

  useEffect(() => () => {
    clearTimeout(scrollReportTimer.current);
    clearTimeout(programmaticScrollTimer.current);
  }, []);

  function selectionPayload() {
    const selected = window.getSelection();
    if (!selected?.rangeCount) return null;
    const anchorEl = selected.anchorNode?.nodeType === 1 ? selected.anchorNode : selected.anchorNode?.parentElement;
    const focusEl = selected.focusNode?.nodeType === 1 ? selected.focusNode : selected.focusNode?.parentElement;
    const sheet = anchorEl?.closest?.('.pdf-sheet');
    if (!sheet || !stack.current?.contains(sheet) || focusEl?.closest?.('.pdf-sheet') !== sheet) return null;
    const text = sheet.querySelector('.textLayer');
    if (!text || !text.contains(selected.anchorNode) || !text.contains(selected.focusNode)) return null;
    const quote = selected.toString().trim();
    if (!quote) return null;
    const sheetPage = Number(sheet.dataset.page) || latest.current.page;
    const range = selected.getRangeAt(0);
    const bounds = sheet.getBoundingClientRect();
    if (!bounds.width || !bounds.height) return null;
    const rawRects = Array.from(range.getClientRects()).map(rect => ({
      x: (rect.left - bounds.left) / bounds.width, y: (rect.top - bounds.top) / bounds.height,
      w: rect.width / bounds.width, h: rect.height / bounds.height,
    })).filter(rect => rect.w > 0.001 && rect.h > 0.001);
    if (!rawRects.length) return null;
    rawRects.sort((a, b) => Math.abs(a.y - b.y) < Math.min(a.h, b.h) * 0.5 ? a.x - b.x : a.y - b.y);
    const rects = [];
    for (const r of rawRects) {
      const prev = rects.at(-1);
      if (prev && Math.abs(prev.y - r.y) < Math.max(prev.h, r.h) * 0.5 && r.x <= prev.x + prev.w + 0.012) {
        const right = Math.max(prev.x + prev.w, r.x + r.w);
        const top = Math.min(prev.y, r.y);
        const bottom = Math.max(prev.y + prev.h, r.y + r.h);
        prev.x = Math.min(prev.x, r.x);
        prev.y = top;
        prev.w = right - prev.x;
        prev.h = bottom - top;
      } else {
        rects.push({ ...r });
      }
    }
    const before = document.createRange();
    before.selectNodeContents(text);
    before.setEnd(range.startContainer, range.startOffset);
    const after = document.createRange();
    after.selectNodeContents(text);
    after.setStart(range.endContainer, range.endOffset);
    return {
      page: sheetPage, quote, rects, target: 'source',
      prefix: before.toString().slice(-40).trim(),
      suffix: after.toString().slice(0, 40).trim(),
      viewport: range.getBoundingClientRect(),
    };
  }

  function hitAnnotation(event) {
    const sheet = event?.target?.closest?.('.pdf-sheet');
    if (!sheet) return null;
    const sheetPage = Number(sheet.dataset.page);
    const bounds = sheet.getBoundingClientRect();
    if (!bounds.width || !bounds.height) return null;
    const px = (event.clientX - bounds.left) / bounds.width;
    const py = (event.clientY - bounds.top) / bounds.height;
    return latest.current.annotations.find(annotation => annotation.page === sheetPage && annotation.target !== 'translation' &&
      (annotation.rects || []).some(rect => px >= rect.x && px <= rect.x + rect.w && py >= rect.y && py <= rect.y + rect.h)) || null;
  }

  function pick(event) {
    const payload = selectionPayload();
    if (payload) {
      setAnchor(payload);
      const { page: currentPage, quote, prefix, suffix, rects } = payload;
      onSelect?.({ page: currentPage, quote, prefix, suffix, rects });
      return;
    }
    setAnchor(null);
    onSelect?.(null);
    const annotation = event ? hitAnnotation(event) : null;
    if (annotation) { onAnnotationClick?.(annotation); return; }
    // Click on a PDF paragraph -> sync highlight & scroll to matching translated block!
    const sheet = event?.target?.closest?.('.pdf-sheet');
    if (sheet && Array.isArray(sheet._sparkBlocks)) {
      const bounds = sheet.getBoundingClientRect();
      if (!bounds.width || !bounds.height) return;
      const px = (event.clientX - bounds.left) / bounds.width;
      const py = (event.clientY - bounds.top) / bounds.height;
      const hit = sheet._sparkBlocks.find(b => b.bbox && px >= b.bbox.x && px <= b.bbox.x + b.bbox.w && py >= b.bbox.y && py <= b.bbox.y + b.bbox.h);
      if (hit) latest.current.onBlockClick?.(hit);
    }
  }

  return <div className="pdf-page-surface" ref={surface} onScroll={handleScroll}>
    <div className="pdf-page-stack pdf-continuous-stack" data-fit={zoom <= 1.01 ? 'true' : undefined} ref={stack} onPointerUp={pick} onKeyUp={() => pick()}>
      {pdf && width > 0 && Array.from({ length: totalPages }, (_, index) => {
        const pageNumber = index + 1;
        const active = Math.abs(pageNumber - visiblePage) <= 2 || Math.abs(pageNumber - page) <= 1;
        return <PdfSheetCanvas
          key={pageNumber}
          pdf={pdf}
          pageNumber={pageNumber}
          renderWidth={renderWidth}
          zoom={zoom}
          annotations={annotations}
          activeAnnotation={activeAnnotation}
          evidenceLink={evidenceLink}
          syncBlock={syncBlock}
          onPageBlocks={onPageBlocks}
          active={active}
        />;
      })}
    </div>
    {anchor && <SelectionFloatingBar rect={anchor.viewport} open onClose={() => setAnchor(null)}
      className="pdf-selection-tools" label="原文选区工具">
      <span className="pdf-color-swatches" role="group" aria-label="高亮颜色">
        {highlightSwatches.map(swatch => (
          <button key={swatch.color} type="button" className="pdf-swatch-btn" title={swatch.label} aria-label={swatch.label}
            style={{ background: swatch.color }}
            onPointerDown={event => event.preventDefault()}
            onClick={() => { setAnchor(null); onCreate?.('highlight', { ...anchor, color: swatch.color }); }} />
        ))}
      </span>
      <button type="button" onPointerDown={event => event.preventDefault()} onClick={() => { setAnchor(null); onCreate?.('underline', anchor); }}>下划线</button>
      <button type="button" onPointerDown={event => event.preventDefault()} onClick={() => { setAnchor(null); onCreate?.('note', anchor); }}>批注</button>
      <button type="button" onPointerDown={event => event.preventDefault()} onClick={() => { setAnchor(null); onCreate?.('question', anchor); }}>问题</button>
      <button type="button" onPointerDown={event => event.preventDefault()} onClick={() => { setAnchor(null); onDefineTerm?.(anchor.quote, anchor.page); }}>术语</button>
      <button type="button" onPointerDown={event => event.preventDefault()} onClick={() => { setAnchor(null); onTranslate?.(anchor.quote, anchor.page); }}>翻译</button>
      {onExcerpt && <button className="selection-excerpt" type="button" onPointerDown={event => event.preventDefault()} onClick={() => { setAnchor(null); onExcerpt(anchor); }}>记入对照</button>}
      {onAttach && <button type="button" onPointerDown={event => event.preventDefault()} onClick={() => { setAnchor(null); onAttach(anchor.quote, anchor.page); }}>引用</button>}
      {onBindEvidence && <button type="button" onPointerDown={event => event.preventDefault()} onClick={() => {
        const { page: p, quote, prefix, suffix, rects } = anchor;
        setAnchor(null);
        onBindEvidence({ page: p, quote, prefix, suffix, rects });
      }}>绑定证据</button>}
    </SelectionFloatingBar>}
    {pdf && !totalPages && <p className="muted pdf-loading" role="status">正在渲染原文…</p>}
    {evidenceLink?.page === page && !evidenceLocated && <p className="evidence-reader-hint" role="status">已打开证据页，未能定位原句。</p>}
  </div>;
}
