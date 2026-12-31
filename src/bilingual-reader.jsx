import { memo, useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { Icon } from './icons.jsx';
import { alignLegacyTranslationToBlocks, extractReferenceMap, LEGACY_COVERED } from './pdf-layout.mjs';
import { safeSet } from './safe-storage.mjs';
import { errorText } from './ui-utils.mjs';
import { SelectionFloatingBar } from './ui/floating.jsx';
import { renderFormulaBlock, renderRichAcademicChunk } from './ui/rich-translation.jsx';

const swatches = [
  { color: '#e6b93d', label: '明黄高亮' },
  { color: '#4ea87b', label: '青绿高亮' },
  { color: '#5a96d6', label: '天蓝高亮' },
  { color: '#cf78a4', label: '柔粉高亮' },
];

function renderHighlightedProse(text, pageMarks, activeAnnotation, refMap, onMarkClick, onCiteClick) {
  if (!text) return null;
  const spans = [];
  for (const mark of pageMarks) {
    if (!mark.quote) continue;
    let start = text.indexOf(mark.quote);
    if (start < 0) continue;
    if (mark.prefix) {
      let best = start;
      let idx = start;
      while (idx >= 0) {
        if (text.slice(Math.max(0, idx - 48), idx).includes(mark.prefix.slice(-12))) { best = idx; break; }
        idx = text.indexOf(mark.quote, idx + 1);
      }
      start = best;
    }
    const end = start + mark.quote.length;
    if (!spans.some(s => !(end <= s.start || start >= s.end))) {
      spans.push({ start, end, mark });
    }
  }
  spans.sort((a, b) => a.start - b.start);

  if (!spans.length) return renderRichAcademicChunk(text, 'plain', refMap, onCiteClick);
  const out = [];
  let cursor = 0;
  for (const span of spans) {
    if (span.start > cursor) out.push(renderRichAcademicChunk(text.slice(cursor, span.start), `pre-${cursor}`, refMap, onCiteClick));
    out.push(
      <mark
        key={span.mark.id}
        className="trans-annotation-mark"
        data-id={span.mark.id}
        data-kind={span.mark.kind}
        data-active={span.mark.id === activeAnnotation || undefined}
        style={span.mark.color ? { '--annotation-color': span.mark.color } : undefined}
        title={span.mark.note ? `批注：${span.mark.note}` : '点击编辑批注或更换高亮颜色'}
        onClick={event => {
          event.stopPropagation();
          onMarkClick(span.mark, event.currentTarget);
        }}>
        {renderRichAcademicChunk(text.slice(span.start, span.end), `mark-${span.mark.id}`, refMap, onCiteClick)}
        {span.mark.note && <span className="reader-mark-note-dot" aria-hidden="true" />}
      </mark>
    );
    cursor = span.end;
  }
  if (cursor < text.length) out.push(renderRichAcademicChunk(text.slice(cursor), `tail-${cursor}`, refMap, onCiteClick));
  return out;
}

const EMPTY_LIST = [];
const EMPTY_MAP = {};
const BLOCK_TAGS = {
  title: ['h1', 'reader-paper-title'],
  author: ['p', 'reader-paper-meta'],
  heading: ['h3', 'reader-sec-heading'],
  caption: ['p', 'reader-caption-text'],
  list: ['p', 'reader-list-item'],
};
const DEFAULT_TAG = ['p', 'reader-prose-para'];

const ReaderPage = memo(function ReaderPage({
  pNum, current, blocks, savedBlockMap, legacyText, legacyAligned, pageMarks, activeAnnotation,
  refMap, isReflow, query, activeId, toolsId, busyId, copied, locked, hideTools, api,
}) {
  const textBlocks = blocks.filter(b => b.kind !== 'figure');
  const translatedCount = textBlocks.reduce((n, b) => n + (savedBlockMap[b.id]?.text || legacyAligned[b.id] ? 1 : 0), 0);
  const hasAnyTrans = translatedCount > 0 || Boolean(legacyText);
  const complete = textBlocks.length ? translatedCount === textBlocks.length : Boolean(legacyText);
  const prose = text => renderHighlightedProse(text, pageMarks, activeAnnotation, refMap, api.openMark, api.openCite);

  let rows = null;
  if (blocks.length > 0) {
    rows = [];
    for (const block of blocks) {
      const synced = activeId === block.id || undefined;
      if (block.kind === 'figure') {
        if (query) continue;
        const figCaption = (block.captionBlockId && (savedBlockMap[block.captionBlockId]?.text || (legacyAligned[block.captionBlockId] !== LEGACY_COVERED ? legacyAligned[block.captionBlockId] : ''))) || block.caption;
        rows.push(
          <figure key={block.id} className="reader-block reader-figure-block" data-block-id={block.id}
            data-synced={synced}
            onMouseEnter={() => api.hover(block)}
            onMouseLeave={() => api.hover(null)}>
            <img src={block.imageUrl} alt={figCaption || (block.isTable ? '论文表格' : '论文插图')} loading="lazy" decoding="async"
              onClick={() => api.zoom({ ...block, caption: figCaption })} />
            {block.caption && !block.captionBlockId && <figcaption>{block.caption}</figcaption>}
          </figure>
        );
        continue;
      }
      const savedText = savedBlockMap[block.id]?.text || '';
      const rawLegacy = legacyAligned[block.id] || '';
      const isCoveredByLegacy = !savedText && rawLegacy === LEGACY_COVERED;
      if (isCoveredByLegacy) {
        // Content already displayed intact in its primary aligned block; never emit broken fragments or raw duplicates.
        if (!isReflow) continue;
        if (query && !String(block.text || '').toLowerCase().includes(query)) continue;
        rows.push(
          <div key={block.id} className="reader-block reader-para-row" data-block-id={block.id} data-kind={block.kind} data-state="done" data-synced={synced}
            onMouseEnter={() => api.hover(block)} onMouseLeave={() => api.hover(null)}>
            <p className="reader-reflow-source" lang="en">{block.text}</p>
          </div>
        );
        continue;
      }
      const trText = savedText || rawLegacy;
      if (query && !`${trText} ${block.text || ''}`.toLowerCase().includes(query)) continue;
      const busy = busyId === block.id;
      const isFormula = block.kind === 'formula';
      const same = trText && trText.trim() === String(block.text || '').trim();
      const [Tag, cls] = BLOCK_TAGS[block.kind] || DEFAULT_TAG;
      const copyKey = trText ? `cp-${block.id}` : `cp-src-${block.id}`;
      rows.push(
        <div key={block.id} className="reader-block reader-para-row"
          data-block-id={block.id}
          data-kind={block.kind}
          data-role={block.role}
          data-state={busy ? 'busy' : trText ? 'done' : 'pending'}
          data-tools={toolsId === block.id || undefined}
          data-synced={synced}
          onMouseEnter={() => api.hover(block)}
          onMouseLeave={() => api.hover(null)}
          onClick={event => api.tap(block, event)}>
          {isFormula ? (
            <div className="reader-formula-block desk-translation-text">{renderFormulaBlock(trText || block.text)}</div>
          ) : (
            <>
              {(isReflow ? !same : !trText) && (
                <p className={isReflow && trText ? 'reader-reflow-source' : 'reader-source-preview'} lang="en">{block.text}</p>
              )}
              {trText && <Tag className={`${cls} desk-translation-text`}>{prose(trText)}</Tag>}
              {busy && <p className="reader-block-busy" role="status">{trText ? '正在重译…' : '正在翻译…'}</p>}
            </>
          )}
          <div className="reader-para-hover-tools" hidden={hideTools}>
            {!isFormula && (
              <button type="button" className="quiet" title={trText ? '重新翻译此段' : '只翻译这一段'} disabled={busy || locked}
                onClick={() => api.translateBlock(pNum, block, Boolean(trText))}>
                {trText ? '重译' : '译此段'}
              </button>
            )}
            <button type="button" className="quiet" title={trText ? '复制译文' : '复制原文'}
              onClick={() => api.copy(trText || block.text, copyKey)}>
              {copied === copyKey ? '已复制' : '复制'}
            </button>
            <button type="button" className="quiet" title="把原文、译文和判断记入笔记"
              onClick={() => api.excerpt({ page: pNum, quote: trText || block.text, fromTranslation: Boolean(trText), block })}>
              记入对照
            </button>
          </div>
        </div>
      );
    }
    if (query && !rows.length) return null;
  } else if (query) {
    if (!legacyText.toLowerCase().includes(query)) return null;
  }

  return (
    <section className="reader-page-block" data-page={pNum} data-current={current || undefined}>
      <div className="reader-page-divider">
        <span>第 {pNum} 页{textBlocks.length > 0 ? (translatedCount > 0 ? ` · 已译 ${translatedCount}/${textBlocks.length} 段` : ` · ${textBlocks.length} 段`) : ''}</span>
        <div className="reader-page-actions">
          <button type="button" className="quiet" disabled={locked}
            onClick={() => api.translatePage(pNum, complete)}>
            {complete ? '重译本页' : hasAnyTrans ? '补译本页' : '翻译本页'}
          </button>
        </div>
      </div>
      {rows ? (
        <div className="reader-page-prose">{rows}</div>
      ) : legacyText ? (
        <div className="reader-page-prose">
          {legacyText.split(/\n{2,}/).filter(para => para && (!query || para.toLowerCase().includes(query))).map((para, idx) => (
            <p key={idx} className="reader-prose-para desk-translation-text">{prose(para)}</p>
          ))}
        </div>
      ) : (
        <button type="button" className="reader-untranslated-strip" onClick={() => api.jump(pNum)}>
          <span className="muted">滚动到此页时自动解析段落</span>
          <span>前往</span>
        </button>
      )}
    </section>
  );
});

export const BilingualReader = memo(function BilingualReader({
  paneRef,
  page,
  total,
  readingView,
  translationLayout,
  setTranslationLayout,
  translationFirst,
  setTranslationFirst,
  translationFont,
  changeTranslationFont,
  syncScroll,
  setSyncScroll,
  blocksByPage,
  blockTranslations,
  translationsMap,
  pickedTranslation,
  clearPickedTranslation,
  progress,
  busyBlockId,
  activeBlock,
  onHoverBlock,
  onTranslatePageBlocks,
  onRetranslateBlock,
  onTranslatePaper,
  onTranslateFullIndex,
  onAskPaper,
  onJumpPage,
  onVisiblePage,
  jumpSeq = 0,
  qaStatus = null,
  onRetryFailed,
  onExportDiagnostics,
  failedCount = 0,
  translationStats = null,
  translationPrefs = null,
  onUpdateTranslationPrefs,
  onStop,
  annotations,
  activeAnnotation,
  onCreateAnnotation,
  onSaveAnnotation,
  onRemoveAnnotation,
  onOpenAnnotation,
  onDefineTerm,
  onCopyParagraph,
  copiedPara,
  onAppendToNote,
  onExcerpt,
  onAttach,
  canTranslate,
}) {
  const [selectionBubble, setSelectionBubble] = useState(null);
  const [inlinePopover, setInlinePopover] = useState(null);
  const [citePopover, setCitePopover] = useState(null);
  const [zoomFigure, setZoomFigure] = useState(null);
  const [savingPopover, setSavingPopover] = useState(false);
  const [deletingPopover, setDeletingPopover] = useState(false);
  const [confirmPopoverDel, setConfirmPopoverDel] = useState(false);
  const [popoverError, setPopoverError] = useState('');
  const [transQuery, setTransQuery] = useState('');
  const [showTransSearch, setShowTransSearch] = useState(false);
  const [rangeMenuOpen, setRangeMenuOpen] = useState(false);
  const [qaOpen, setQaOpen] = useState(false);
  const [qaInput, setQaInput] = useState('');
  const [qaBusy, setQaBusy] = useState(false);
  const [qaError, setQaError] = useState('');
  const [qaTurns, setQaTurns] = useState([]);
  const [toolsId, setToolsId] = useState('');
  const optionsMenuRef = useRef(null);
  const rangeMenuRef = useRef(null);

  async function submitPaperQuestion(promptText) {
    const question = String(promptText ?? qaInput).trim();
    if (!question || qaBusy || !onAskPaper) return;
    setQaOpen(true);
    setQaBusy(true);
    setQaError('');
    setQaInput('');
    const historySnapshot = qaTurns.slice(-6).map(t => ({ role: t.role, content: t.content }));
    setQaTurns(prev => [...prev, { id: `u-${Date.now()}`, role: 'user', content: question, citations: [] }]);
    try {
      const res = await onAskPaper(question, historySnapshot);
      setQaTurns(prev => [
        ...prev,
        {
          id: `a-${Date.now()}`,
          role: 'assistant',
          content: res?.answer || '未生成有效回答。',
          citations: Array.isArray(res?.citations) ? res.citations : [],
        },
      ]);
    } catch (err) {
      setQaError(errorText(err) || '论文问答失败');
    } finally {
      setQaBusy(false);
    }
  }
  const alignTimer = useRef(null);

  useEffect(() => () => {
    clearTimeout(alignTimer.current);
  }, []);

  useEffect(() => {
    if (!confirmPopoverDel) return undefined;
    function cancel(event) {
      if (event.key === 'Escape') setConfirmPopoverDel(false);
    }
    window.addEventListener('keydown', cancel);
    return () => window.removeEventListener('keydown', cancel);
  }, [confirmPopoverDel]);

  const isReflow = readingView === 'reflow';
  const pageNumbers = useMemo(() => Array.from({ length: Math.max(1, total || 1) }, (_, idx) => idx + 1), [total]);
  const refCache = useRef({ key: '', value: EMPTY_MAP });
  const refMap = useMemo(() => {
    const next = extractReferenceMap(blocksByPage);
    const key = Object.keys(next).join(',');
    if (key !== refCache.current.key) refCache.current = { key, value: next };
    return refCache.current.value;
  }, [blocksByPage]);

  const marksByPage = useMemo(() => {
    const map = new Map();
    for (const a of annotations) {
      if (a.target !== 'translation') continue;
      if (!map.has(a.page)) map.set(a.page, []);
      map.get(a.page).push(a);
    }
    return map;
  }, [annotations]);

  const legacyCache = useRef(new Map());
  const legacyAlignedByPage = useMemo(() => {
    const map = new Map();
    for (const pNum of pageNumbers) {
      const legacyText = translationsMap?.[pNum] || '';
      if (!legacyText) continue;
      const blocks = blocksByPage?.[pNum] || [];
      if (!blocks.length) continue;
      let hit = legacyCache.current.get(pNum);
      if (!hit || hit.text !== legacyText || hit.blocks !== blocks) {
        hit = { text: legacyText, blocks, value: alignLegacyTranslationToBlocks(legacyText, blocks) };
        legacyCache.current.set(pNum, hit);
      }
      map.set(pNum, hit.value);
    }
    return map;
  }, [pageNumbers, translationsMap, blocksByPage]);

  const translatedPageCount = useMemo(() => {
    let count = 0;
    for (const p of pageNumbers) {
      const hasBlock = blockTranslations?.[p] && Object.keys(blockTranslations[p]).length > 0;
      const hasLegacy = Boolean(translationsMap?.[p]);
      if (hasBlock || hasLegacy) count++;
    }
    return count;
  }, [pageNumbers, blockTranslations, translationsMap]);

  const standalone = readingView !== 'parallel';
  const scrollFrame = useRef(0);
  const trackedPage = useRef(page);

  // Steady alignment: wait ~180ms after scrolling settles, then glide to active block or page
  useEffect(() => {
    if (standalone || !syncScroll || pickedTranslation || !paneRef.current) return;
    clearTimeout(alignTimer.current);
    alignTimer.current = setTimeout(() => {
      if (!paneRef.current) return;
      const target = activeBlock?.id
        ? paneRef.current.querySelector(`.reader-block[data-block-id="${CSS.escape(activeBlock.id)}"]`)
        : paneRef.current.querySelector(`.reader-page-block[data-page="${page}"]`);
      if (target) target.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
    }, 180);
    return () => clearTimeout(alignTimer.current);
  }, [page, activeBlock?.id, syncScroll, pickedTranslation, standalone]);

  // Standalone reading follows the reader; only explicit jumps move the viewport.
  useEffect(() => {
    if (!standalone || pickedTranslation || !paneRef.current) return;
    const pane = paneRef.current;
    const target = pane.querySelector(`.reader-page-block[data-page="${page}"]`);
    if (!target) return;
    trackedPage.current = page;
    pane.scrollTop = Math.max(0, target.offsetTop - 56);
  }, [standalone, jumpSeq]);

  useEffect(() => () => cancelAnimationFrame(scrollFrame.current), []);

  function handleScroll() {
    setSelectionBubble(null);
    setCitePopover(null);
    if (!standalone || !onVisiblePage || scrollFrame.current) return;
    scrollFrame.current = requestAnimationFrame(() => {
      scrollFrame.current = 0;
      const pane = paneRef.current;
      const pages = pane?.querySelector('.reader-article-stream')?.children;
      if (!pages?.length) return;
      const probe = pane.scrollTop + Math.min(160, pane.clientHeight * 0.3);
      let lo = 0;
      let hi = pages.length - 1;
      while (lo < hi) {
        const mid = (lo + hi + 1) >> 1;
        if (pages[mid].offsetTop <= probe) lo = mid; else hi = mid - 1;
      }
      const visible = Number(pages[lo].dataset.page);
      if (visible && visible !== trackedPage.current) {
        trackedPage.current = visible;
        onVisiblePage(visible);
      }
    });
  }

  function handleSelectionUp() {
    const sel = window.getSelection();
    const pane = paneRef.current;
    if (!sel?.rangeCount || !pane) { setSelectionBubble(null); return; }
    const anchorEl = sel.anchorNode?.nodeType === 1 ? sel.anchorNode : sel.anchorNode?.parentElement;
    const focusEl = sel.focusNode?.nodeType === 1 ? sel.focusNode : sel.focusNode?.parentElement;
    const paraEl = anchorEl?.closest?.('.desk-translation-text');
    if (!paraEl || !pane.contains(paraEl) || focusEl?.closest?.('.desk-translation-text') !== paraEl) {
      setSelectionBubble(null);
      return;
    }
    const quote = sel.toString().trim();
    if (!quote) { setSelectionBubble(null); return; }
    const pageBlock = paraEl.closest('.reader-page-block');
    const blockEl = paraEl.closest('.reader-block');
    const targetPage = Number(pageBlock?.dataset.page) || page;
    const blockId = blockEl?.dataset.blockId || '';
    const matchedBlock = (blocksByPage?.[targetPage] || []).find(b => b.id === blockId);
    const range = sel.getRangeAt(0);
    const domRect = range.getBoundingClientRect();
    const rect = {
      top: domRect.top,
      left: domRect.left,
      right: domRect.right,
      bottom: domRect.bottom,
      width: domRect.width,
      height: domRect.height,
      x: domRect.x,
      y: domRect.y,
    };
    const before = document.createRange();
    before.selectNodeContents(paraEl);
    before.setEnd(range.startContainer, range.startOffset);
    const after = document.createRange();
    after.selectNodeContents(paraEl);
    after.setStart(range.endContainer, range.endOffset);
    setInlinePopover(null);
    setCitePopover(null);
    setSelectionBubble({
      page: targetPage,
      quote,
      target: 'translation',
      rects: matchedBlock?.bbox ? [matchedBlock.bbox] : [],
      prefix: before.toString().slice(-40).trim(),
      suffix: after.toString().slice(0, 40).trim(),
      rect,
    });
  }

  useEffect(() => {
    function onDocPointerDown(event) {
      if (optionsMenuRef.current?.open && !optionsMenuRef.current.contains(event.target)) {
        optionsMenuRef.current.open = false;
      }
      if (rangeMenuRef.current && !rangeMenuRef.current.contains(event.target)) {
        setRangeMenuOpen(false);
      }
    }
    window.addEventListener('pointerdown', onDocPointerDown);
    return () => window.removeEventListener('pointerdown', onDocPointerDown);
  }, []);

  useEffect(() => {
    if (!zoomFigure && !inlinePopover && !citePopover) return;
    function onKeyDown(event) {
      if (event.key === 'Escape') {
        if (zoomFigure) { event.stopPropagation(); setZoomFigure(null); }
        else if (inlinePopover && !savingPopover && !deletingPopover) { event.stopPropagation(); setInlinePopover(null); }
        else if (citePopover) { event.stopPropagation(); setCitePopover(null); }
      }
    }
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [zoomFigure, inlinePopover, citePopover, savingPopover, deletingPopover]);

  function openMarkPopover(mark, element) {
    const pane = paneRef.current;
    if (!pane || !element) { onOpenAnnotation?.(mark); return; }
    const paneRect = pane.getBoundingClientRect();
    const elRect = element.getBoundingClientRect();
    const top = Math.max(pane.scrollTop + 12, elRect.bottom - paneRect.top + pane.scrollTop + 8);
    const left = Math.max(12, Math.min(elRect.left - paneRect.left, Math.max(12, paneRect.width - 320)));
    setSelectionBubble(null);
    setCitePopover(null);
    setConfirmPopoverDel(false);
    setPopoverError('');
    setInlinePopover({ mark, top, left, note: mark.note || '', color: mark.color || '#e6b93d' });
  }

  function openCitePopover(num, text, element) {
    const pane = paneRef.current;
    if (!pane || !element) return;
    const paneRect = pane.getBoundingClientRect();
    const elRect = element.getBoundingClientRect();
    setCitePopover({
      num, text,
      top: Math.max(pane.scrollTop + 12, elRect.bottom - paneRect.top + pane.scrollTop + 6),
      left: Math.max(12, Math.min(elRect.left - paneRect.left, Math.max(12, paneRect.width - 340))),
    });
  }

  async function saveInlineEdit() {
    if (!inlinePopover || savingPopover) return;
    setSavingPopover(true);
    setPopoverError('');
    try {
      await onSaveAnnotation({ ...inlinePopover.mark, note: inlinePopover.note, color: inlinePopover.color, target: 'translation' });
      setInlinePopover(null);
    } catch (err) {
      setPopoverError(errorText(err) || '保存批注失败，请重试。');
    } finally {
      setSavingPopover(false);
    }
  }

  const latest = useRef(null);
  latest.current = { onHoverBlock, onTranslatePageBlocks, onRetranslateBlock, onCopyParagraph, onExcerpt, onJumpPage, openMarkPopover, openCitePopover, standalone };
  const pageApi = useMemo(() => ({
    hover: block => { if (!latest.current.standalone) latest.current.onHoverBlock?.(block); },
    translatePage: (p, force) => latest.current.onTranslatePageBlocks(p, force),
    translateBlock: (p, block, force) => latest.current.onRetranslateBlock(p, block, force),
    copy: (text, key) => latest.current.onCopyParagraph(text, key),
    excerpt: payload => latest.current.onExcerpt?.(payload),
    jump: p => latest.current.onJumpPage?.(p),
    openMark: (mark, el) => latest.current.openMarkPopover(mark, el),
    openCite: (num, text, el) => latest.current.openCitePopover(num, text, el),
    zoom: block => setZoomFigure(block),
    tap: (block, event) => {
      if (event.target.closest?.('button, a, mark') || window.getSelection()?.toString()) return;
      setToolsId(prev => prev === block.id ? '' : block.id);
    },
  }), []);

  const normTransQ = transQuery.trim().toLowerCase();
  const locked = Boolean(progress) || !canTranslate;
  const indexedPages = qaStatus?.indexedPages || 0;
  const indexTotal = total || qaStatus?.pageCount || 0;
  const closeOptions = () => { if (optionsMenuRef.current) optionsMenuRef.current.open = false; };

  return (
    <section
      ref={paneRef}
      className="desk-translated-page reader-bilingual-pane"
      data-reflow={isReflow || undefined}
      aria-label={isReflow ? '逐段重排双语视图' : '双语精排译文'}
      onScroll={handleScroll}
      onPointerUp={handleSelectionUp}
      onKeyUp={handleSelectionUp}
      onClick={event => {
        if (!event.target?.closest?.('.reader-inline-popover') && !event.target?.closest?.('.trans-annotation-mark')) {
          setInlinePopover(null);
        }
        if (!event.target?.closest?.('.reader-cite-popover') && !event.target?.closest?.('.reader-cite-chip')) {
          setCitePopover(null);
        }
      }}>
      <header className="translated-pane-head reader-trans-head">
        <div className="reader-trans-title">
          {pickedTranslation
            ? <button type="button" className="quiet" onClick={clearPickedTranslation}>返回连续译文</button>
            : <><h2>双语译文</h2><span>{translatedPageCount}/{total || '–'} 页</span></>}
        </div>
        <div className="reader-trans-tools">
          {progress ? (
            <button type="button" className="quiet reader-stop-btn" disabled={progress.stopping} onClick={onStop}>
              <Icon name="stop" /><span>停止</span>
            </button>
          ) : (
            <div className="reader-range-wrap" ref={rangeMenuRef}>
              <button type="button" className="reader-translate-cta" title="逐段合并翻译当前页" disabled={!canTranslate}
                onClick={() => { clearPickedTranslation(); onTranslatePageBlocks(page); }}>译本页</button>
              <button type="button" className="reader-translate-cta reader-range-toggle" aria-label="更多翻译范围"
                aria-haspopup="menu" aria-expanded={rangeMenuOpen} title="选择翻译范围" disabled={!total || !canTranslate}
                onClick={() => { closeOptions(); setRangeMenuOpen(v => !v); }}>
                <Icon name="chevronDown" />
              </button>
              {rangeMenuOpen && (
                <div className="reader-range-popover" role="menu" aria-label="选择翻译范围"
                  onKeyDown={event => { if (event.key === 'Escape') { event.stopPropagation(); setRangeMenuOpen(false); } }}>
                  <span className="reader-range-title">翻译范围</span>
                  <div className="reader-range-grid">
                    {[3, 5, 10, 0].map(limit => {
                      if (limit > 0 && total > 0 && limit >= total) return null;
                      return (
                        <button key={limit} type="button" role="menuitem" className="quiet"
                          aria-pressed={translationPrefs?.pageLimit === limit}
                          onClick={() => {
                            onUpdateTranslationPrefs?.({ pageLimit: limit });
                            setRangeMenuOpen(false);
                            clearPickedTranslation();
                            onTranslatePaper(limit);
                          }}>
                          {limit === 0 ? `全部 ${total || ''} 页` : `前 ${limit} 页`}
                        </button>
                      );
                    })}
                  </div>
                  {onTranslateFullIndex && (
                    <button type="button" role="menuitem" className="quiet reader-full-index-btn"
                      title="一键翻译整篇论文并写入本地数据库，后续可直接用于 AI 问答"
                      onClick={() => { setRangeMenuOpen(false); clearPickedTranslation(); onTranslateFullIndex(0); }}>
                      {indexedPages > 0 && indexedPages >= indexTotal
                        ? `已入库 ${indexedPages}/${indexTotal}`
                        : indexedPages > 0 ? `续译入库 ${indexedPages}/${indexTotal}` : '译全文入库'}
                      <small>供 AI 问答检索</small>
                    </button>
                  )}
                  {translationPrefs && (
                    <>
                      <label className="reader-range-check">
                        <input type="checkbox" checked={translationPrefs.skipReferences !== false}
                          onChange={e => onUpdateTranslationPrefs?.({ skipReferences: e.target.checked })} />
                        <span>自动跳过参考文献</span>
                      </label>
                      <label className="reader-range-check">
                        <input type="checkbox" checked={translationPrefs.autoRetry !== false}
                          onChange={e => onUpdateTranslationPrefs?.({ autoRetry: e.target.checked })} />
                        <span>弱网自动重试</span>
                      </label>
                    </>
                  )}
                </div>
              )}
            </div>
          )}
          {failedCount > 0 && !progress && onRetryFailed && (
            <button type="button" className="quiet reader-retry-failed-btn" title="仅重试上次未完成的段落（不重复扣费）"
              disabled={!canTranslate} onClick={() => onRetryFailed()}>
              重试 {failedCount}
            </button>
          )}
          <span className="reader-tools-spacer" aria-hidden="true" />
          <button type="button" className="quiet reader-tool-icon" aria-pressed={showTransSearch} aria-label="搜索译文" title="搜索已译中文内容"
            onClick={() => setShowTransSearch(v => { if (v) setTransQuery(''); return !v; })}>
            <Icon name="search" />
          </button>
          {onAskPaper && (
            <button type="button" className="quiet reader-qa-trigger" aria-pressed={qaOpen} aria-label="论文问答"
              title="基于数据库中已解析翻译的论文内容进行 AI 问答"
              onClick={() => setQaOpen(v => !v)}>
              <Icon name="discussion" />
              <span>问答</span>
            </button>
          )}
          <details ref={optionsMenuRef} className="reader-trans-options"
            onKeyDown={event => {
              if (event.key === 'Escape' && event.currentTarget.open) {
                event.stopPropagation();
                event.currentTarget.open = false;
                event.currentTarget.querySelector('summary')?.focus();
              }
            }}>
            <summary className="quiet" aria-label="排版设置" title="排版设置"><Icon name="sliders" /><span>排版</span></summary>
            <div className="reader-trans-popover">
              <span className="reader-range-title">第 {page} / {total || '–'} 页 · 已译 {translatedPageCount} 页</span>
              <div className="reader-option-row">
                <span>字号</span>
                <div className="desk-font-stepper" role="group" aria-label="译文字号">
                  <button type="button" className="quiet" aria-label="减小字号" onClick={() => changeTranslationFont(-1)} disabled={translationFont <= 12}>A-</button>
                  <output>{translationFont}</output>
                  <button type="button" className="quiet" aria-label="增大字号" onClick={() => changeTranslationFont(1)} disabled={translationFont >= 22}>A+</button>
                </div>
              </div>
              {readingView === 'parallel' && (
                <>
                  <div className="reader-option-row">
                    <span>同步滚动</span>
                    <button type="button" className="quiet" aria-pressed={syncScroll}
                      title={syncScroll ? '稳态对齐已开启：滚动停稳后自动对齐同段' : '自由独立滑动：点击开启稳态对齐'}
                      onClick={() => setSyncScroll(!syncScroll)}>
                      {syncScroll ? '已开启' : '已关闭'}
                    </button>
                  </div>
                  <div className="reader-option-row reader-option-layout">
                    <span>分栏</span>
                    <div className="desk-font-stepper">
                      <button type="button" className="quiet" title={translationLayout === 'side' ? '切换为上下分栏' : '切换为左右分栏'} onClick={() => {
                        const value = translationLayout === 'side' ? 'stacked' : 'side';
                        setTranslationLayout(value);
                        safeSet('sparkseed:paper-translation-layout', value);
                      }}>{translationLayout === 'side' ? '左右' : '上下'}</button>
                      <button type="button" className="quiet" title="交换原文与译文栏位" onClick={() => {
                        setTranslationFirst(!translationFirst);
                        safeSet('sparkseed:paper-translation-first', String(!translationFirst));
                      }}>换序</button>
                    </div>
                  </div>
                </>
              )}
              {translationStats && (
                <div className="reader-trans-stats" role="status">
                  <span>请求 {translationStats.calls || 0} · 缓存 {translationStats.cacheHits || 0} · 跳过 {translationStats.skippedItems || 0}</span>
                  <span>公式保护 {translationStats.formulasProtected || 0} · 术语匹配 {translationStats.glossaryMatches || 0}</span>
                  <span>累计省约 {translationStats.estSavedTokens || 0} tokens</span>
                  {onExportDiagnostics && (
                    <button type="button" className="quiet" onClick={() => onExportDiagnostics()}>
                      导出诊断
                    </button>
                  )}
                </div>
              )}
            </div>
          </details>
        </div>
      </header>

      {showTransSearch && (
        <div className="reader-trans-search-bar">
          <Icon name="search" />
          <input autoFocus value={transQuery} maxLength={80}
            placeholder="检索译文或原文" aria-label="检索译文"
            onChange={e => setTransQuery(e.target.value)} />
          {transQuery && <button type="button" className="quiet" onClick={() => setTransQuery('')}>清空</button>}
        </div>
      )}

      {progress && (
        <p role="status" className="active-thinking-bar reader-progress-bar" aria-live="polite"
          style={{ '--reader-progress': `${progress.total ? Math.round((progress.done / progress.total) * 100) : 0}%` }}>
          {progress.stopping
            ? '正在停止翻译…'
            : progress.scope === 'full-index'
              ? `${progress.message || '正在翻译全文并入库'}（${progress.done} / ${progress.total}）`
              : `正在逐段精排翻译 · ${progress.done} / ${progress.total}`}
        </p>
      )}

      {qaOpen && onAskPaper && (
        <section className="reader-qa-drawer" aria-label="论文 AI 问答">
          <header className="reader-qa-head">
            <div>
              <strong>论文 AI 问答</strong>
              <span className="reader-qa-badge">
                {qaStatus?.indexedPages > 0
                  ? `已索引 ${qaStatus.indexedPages}/${total || qaStatus.pageCount || qaStatus.indexedPages} 页双语`
                  : '当前使用已解析原文（建议先点「译全文入库」）'}
              </span>
            </div>
            <div className="reader-qa-head-actions">
              {qaTurns.length > 0 && (
                <button type="button" className="quiet" onClick={() => { setQaTurns([]); setQaError(''); }}>清空</button>
              )}
              <button type="button" className="quiet icon-only-btn" aria-label="收起论文问答" onClick={() => setQaOpen(false)}>
                <Icon name="close" />
              </button>
            </div>
          </header>

          {!qaTurns.length && (
            <div className="reader-qa-starters">
              {['总结本文核心方法与创新点', '列出主要实验结果与对比结论', '本文有哪些局限性或可改进之处'].map(q => (
                <button key={q} type="button" className="filter-pill" disabled={qaBusy}
                  onClick={() => void submitPaperQuestion(q)}>{q}</button>
              ))}
            </div>
          )}

          {qaTurns.length > 0 && (
            <div className="reader-qa-stream">
              {qaTurns.map(turn => (
                <article key={turn.id} className="reader-qa-msg" data-role={turn.role}>
                  <p>{turn.content}</p>
                  {turn.citations?.length > 0 && (
                    <div className="reader-qa-cites">
                      {turn.citations.map(c => (
                        <button key={`${turn.id}-${c.page}`} type="button" className="reader-cite-pill"
                          title={c.excerpt}
                          onClick={() => onJumpPage?.(c.page)}>
                          p.{c.page}
                        </button>
                      ))}
                    </div>
                  )}
                </article>
              ))}
              {qaBusy && <p className="reader-qa-thinking" role="status">正在检索已入库双语内容并生成回答…</p>}
            </div>
          )}

          {qaError && <p className="error reader-qa-error" role="alert">{qaError}</p>}

          <form className="reader-qa-form" onSubmit={e => { e.preventDefault(); void submitPaperQuestion(); }}>
            <input
              type="text"
              value={qaInput}
              disabled={qaBusy}
              placeholder="针对整篇论文提问，回答会自动引用页码…"
              onChange={e => setQaInput(e.target.value)}
            />
            <button type="submit" className="primary" disabled={qaBusy || !qaInput.trim()}>
              {qaBusy ? '思考中' : '提问'}
            </button>
          </form>
        </section>
      )}

      {pickedTranslation ? (
        <div className="reader-article-stream">
          <div className="reader-page-block" data-page={pickedTranslation.page}>
            {pickedTranslation.source && <blockquote className="reader-picked-source">{pickedTranslation.source}</blockquote>}
            <p className="reader-prose-para desk-translation-text">
              {renderHighlightedProse(
                pickedTranslation.text,
                annotations.filter(a => a.page === pickedTranslation.page && a.target === 'translation'),
                activeAnnotation,
                refMap,
                openMarkPopover,
                openCitePopover
              )}
            </p>
          </div>
        </div>
      ) : (
        <div className="reader-article-stream">
          {pageNumbers.map(pNum => {
            const blocks = blocksByPage?.[pNum] || EMPTY_LIST;
            const prefix = `p${pNum}-`;
            const owns = id => Boolean(id) && id.startsWith(prefix);
            const copyId = copiedPara ? copiedPara.replace(/^cp-(?:src-)?/, '') : '';
            return (
              <ReaderPage key={pNum} pNum={pNum} current={pNum === page} blocks={blocks}
                savedBlockMap={blockTranslations?.[pNum] || EMPTY_MAP}
                legacyText={translationsMap?.[pNum] || ''}
                legacyAligned={legacyAlignedByPage.get(pNum) || EMPTY_MAP}
                pageMarks={marksByPage.get(pNum) || EMPTY_LIST}
                activeAnnotation={marksByPage.has(pNum) ? activeAnnotation : ''}
                refMap={refMap} isReflow={isReflow} query={normTransQ}
                activeId={!standalone && owns(activeBlock?.id) ? activeBlock.id : ''}
                toolsId={owns(toolsId) ? toolsId : ''}
                busyId={owns(busyBlockId) ? busyBlockId : ''}
                copied={owns(copyId) ? copiedPara : ''}
                locked={locked} hideTools={Boolean(selectionBubble)} api={pageApi} />
            );
          })}
        </div>
      )}

      {/* Floating Selection Annotation Bubble (Floating UI portal with flip + shift) */}
      <SelectionFloatingBar
        label="译文选区工具"
        rect={selectionBubble?.rect}
        open={Boolean(selectionBubble)}
        onClose={() => setSelectionBubble(null)}
        className="pdf-selection-tools translation-selection-tools reader-float-bubble"
      >
        {selectionBubble && (
          <>
            <span className="pdf-color-swatches" role="group" aria-label="译文高亮颜色">
              {swatches.map(swatch => (
                <button key={swatch.color} type="button" className="pdf-swatch-btn" title={swatch.label} aria-label={swatch.label}
                  style={{ background: swatch.color }}
                  onPointerDown={e => e.preventDefault()}
                  onClick={() => {
                    const payload = { ...selectionBubble, color: swatch.color };
                    setSelectionBubble(null);
                    window.getSelection()?.removeAllRanges();
                    void onCreateAnnotation('highlight', payload);
                  }} />
              ))}
            </span>
            <button type="button" onPointerDown={e => e.preventDefault()} onClick={() => {
              const payload = selectionBubble;
              setSelectionBubble(null);
              window.getSelection()?.removeAllRanges();
              void onCreateAnnotation('underline', payload);
            }}>下划线</button>
            <button type="button" onPointerDown={e => e.preventDefault()} onClick={() => {
              const payload = selectionBubble;
              setSelectionBubble(null);
              window.getSelection()?.removeAllRanges();
              void onCreateAnnotation('note', payload);
            }}>批注</button>
            <button type="button" onPointerDown={e => e.preventDefault()} onClick={() => {
              const payload = selectionBubble;
              setSelectionBubble(null);
              window.getSelection()?.removeAllRanges();
              void onCreateAnnotation('question', payload);
            }}>问题</button>
            <button type="button" onPointerDown={e => e.preventDefault()} onClick={() => {
              const { quote: text, page: p } = selectionBubble;
              setSelectionBubble(null);
              window.getSelection()?.removeAllRanges();
              void onDefineTerm(text, p);
            }}>术语</button>
            <button className="selection-excerpt" type="button" onPointerDown={e => e.preventDefault()} onClick={() => {
              const { quote, page: p } = selectionBubble;
              setSelectionBubble(null);
              window.getSelection()?.removeAllRanges();
              if (onExcerpt) onExcerpt({ page: p, quote, fromTranslation: true });
              else void onAppendToNote(quote, 'trans-sel-' + Date.now(), p);
            }}>记入对照</button>
            {onAttach && (
              <button type="button" onPointerDown={e => e.preventDefault()} onClick={() => {
                const { quote, page: p } = selectionBubble;
                setSelectionBubble(null);
                window.getSelection()?.removeAllRanges();
                onAttach(quote, p);
              }}>引用</button>
            )}
          </>
        )}
      </SelectionFloatingBar>

      {/* Inline Click-to-Edit Highlight Popover */}
      {inlinePopover && (
        <div className="reader-inline-popover" style={{ left: inlinePopover.left, top: inlinePopover.top }}
          role="dialog" aria-label="编辑译文批注">
          <div className="reader-popover-head">
            <span className="pdf-color-swatches">
              {swatches.map(swatch => (
                <button key={swatch.color} type="button" className="pdf-swatch-btn"
                  data-selected={inlinePopover.color === swatch.color || undefined}
                  style={{ background: swatch.color }}
                  onClick={() => setInlinePopover(prev => prev && { ...prev, color: swatch.color })} />
              ))}
            </span>
            <div className="inline-actions">
              <button type="button" className="quiet" disabled={savingPopover || deletingPopover} onClick={() => { onOpenAnnotation?.(inlinePopover.mark); setInlinePopover(null); }}>侧栏查看</button>
              <button type="button" className={confirmPopoverDel ? 'quiet error' : 'quiet'} disabled={savingPopover || deletingPopover} onClick={async () => {
                if (!confirmPopoverDel) {
                  setConfirmPopoverDel(true);
                  return;
                }
                setDeletingPopover(true);
                setPopoverError('');
                try {
                  await onRemoveAnnotation(inlinePopover.mark.id);
                  setConfirmPopoverDel(false);
                  setInlinePopover(null);
                } catch (err) {
                  setPopoverError(errorText(err) || '删除失败，请重试。');
                } finally {
                  setDeletingPopover(false);
                }
              }}>{deletingPopover ? '删除中…' : confirmPopoverDel ? '确认删除' : '删除'}</button>
            </div>
          </div>
          <blockquote className="reader-popover-quote">{(inlinePopover.mark.quote || '').slice(0, 120)}</blockquote>
          <textarea
            rows={3}
            value={inlinePopover.note}
            placeholder="批注"
            onChange={e => setInlinePopover(prev => prev && { ...prev, note: e.target.value })}
            onKeyDown={e => {
              if ((e.ctrlKey || e.metaKey) && e.key === 'Enter') {
                e.preventDefault();
                void saveInlineEdit();
              }
            }}
          />
          {popoverError && <p className="error" role="alert">{popoverError}</p>}
          <div className="reader-popover-actions">
            <button type="button" className="quiet" disabled={savingPopover || deletingPopover} onClick={() => setInlinePopover(null)}>取消</button>
            <button type="button" className="primary" disabled={savingPopover || deletingPopover} onClick={() => void saveInlineEdit()}>
              {savingPopover ? '保存中…' : '保存批注'}
            </button>
          </div>
        </div>
      )}

      {/* Inline Citation Hover/Click Preview Popover */}
      {citePopover && (
        <div className="reader-cite-popover" style={{ left: citePopover.left, top: citePopover.top }} role="note">
          <div className="reader-cite-head">
            <strong>参考文献 [{citePopover.num}]</strong>
            <button type="button" className="quiet" onClick={() => setCitePopover(null)}>关闭</button>
          </div>
          <p>{citePopover.text}</p>
        </div>
      )}

      {/* Figure Zoom Lightbox (portaled to body so backdrop-filter ancestors cannot clip fixed overlay) */}
      {zoomFigure && createPortal(
        <div className="reader-figure-lightbox" role="dialog" aria-modal="true" aria-label="论文图表放大预览" onClick={() => setZoomFigure(null)}>
          <div className="reader-figure-lightbox-inner" onClick={e => e.stopPropagation()}>
            <img src={zoomFigure.imageUrl} alt={zoomFigure.caption || '图表预览'} />
            {zoomFigure.caption && <p>{zoomFigure.caption}</p>}
            <button type="button" className="quiet" onClick={() => setZoomFigure(null)}>关闭预览</button>
          </div>
        </div>,
        document.body
      )}
    </section>
  );
});
