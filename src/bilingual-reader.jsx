import { useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { Icon } from './icons.jsx';
import { alignLegacyTranslationToBlocks, extractReferenceMap } from './pdf-layout.mjs';
import { safeSet } from './safe-storage.mjs';
import { SelectionFloatingBar } from './ui/floating.jsx';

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

  function renderCitations(chunk, keyPrefix) {
    if (!Object.keys(refMap).length || !/\[\d{1,3}\]/.test(chunk)) return chunk;
    const parts = chunk.split(/(\[\d{1,3}\])/g);
    return parts.map((part, idx) => {
      const m = part.match(/^\[(\d{1,3})\]$/);
      if (m && refMap[m[1]]) {
        return <button key={`${keyPrefix}-c-${idx}`} type="button" className="reader-cite-chip"
          title={refMap[m[1]]}
          onClick={e => { e.stopPropagation(); onCiteClick(m[1], refMap[m[1]], e.currentTarget); }}>
          {part}
        </button>;
      }
      return part;
    });
  }

  if (!spans.length) return renderCitations(text, 'plain');
  const out = [];
  let cursor = 0;
  for (const span of spans) {
    if (span.start > cursor) out.push(renderCitations(text.slice(cursor, span.start), `pre-${cursor}`));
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
        {text.slice(span.start, span.end)}
        {span.mark.note && <span className="reader-mark-note-dot" aria-hidden="true" />}
      </mark>
    );
    cursor = span.end;
  }
  if (cursor < text.length) out.push(renderCitations(text.slice(cursor), `tail-${cursor}`));
  return out;
}

export function BilingualReader({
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
  const optionsMenuRef = useRef(null);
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
  const refMap = useMemo(() => extractReferenceMap(blocksByPage), [blocksByPage]);

  const translatedPageCount = useMemo(() => {
    let count = 0;
    for (const p of pageNumbers) {
      const hasBlock = blockTranslations?.[p] && Object.keys(blockTranslations[p]).length > 0;
      const hasLegacy = Boolean(translationsMap?.[p]);
      if (hasBlock || hasLegacy) count++;
    }
    return count;
  }, [pageNumbers, blockTranslations, translationsMap]);

  // Steady alignment: wait ~180ms after scrolling settles, then glide to active block or page
  useEffect(() => {
    if (!syncScroll || pickedTranslation || !paneRef.current) return;
    clearTimeout(alignTimer.current);
    alignTimer.current = setTimeout(() => {
      if (!paneRef.current) return;
      const target = activeBlock?.id
        ? paneRef.current.querySelector(`.reader-block[data-block-id="${CSS.escape(activeBlock.id)}"]`)
        : paneRef.current.querySelector(`.reader-page-block[data-page="${page}"]`);
      if (target) target.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
    }, 180);
    return () => clearTimeout(alignTimer.current);
  }, [page, activeBlock?.id, syncScroll, pickedTranslation]);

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
      setPopoverError(err?.message?.replace(/^Error invoking remote method '[^']+': Error: /, '') || '保存批注失败，请重试。');
    } finally {
      setSavingPopover(false);
    }
  }

  return (
    <section
      ref={paneRef}
      className="desk-translated-page reader-bilingual-pane"
      data-reflow={isReflow || undefined}
      aria-label={isReflow ? '逐段重排双语视图' : '双语精排译文'}
      onScroll={() => { setSelectionBubble(null); setCitePopover(null); }}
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
            : <h2>双语译文</h2>}
        </div>
        <div className="reader-trans-tools">
          <button type="button" className="quiet" aria-pressed={showTransSearch} title="搜索已译中文内容"
            onClick={() => setShowTransSearch(v => { if (v) setTransQuery(''); return !v; })}>
            <Icon name="search" />
          </button>
          <button type="button" className="reader-translate-cta" title="逐段翻译当前页" disabled={Boolean(progress) || !canTranslate}
            onClick={() => { clearPickedTranslation(); onTranslatePageBlocks(page); }}>译本页</button>
          {progress
            ? <button type="button" className="quiet" disabled={progress.stopping} onClick={onStop}>停止</button>
            : <button type="button" className="quiet" title="逐页翻译整篇论文" disabled={!total || !canTranslate}
                onClick={() => { clearPickedTranslation(); onTranslatePaper(); }}>译全文</button>}
          <details ref={optionsMenuRef} className="reader-trans-options"
            onKeyDown={event => {
              if (event.key === 'Escape' && event.currentTarget.open) {
                event.stopPropagation();
                event.currentTarget.open = false;
                event.currentTarget.querySelector('summary')?.focus();
              }
            }}>
            <summary className="quiet">排版</summary>
            <div className="reader-trans-popover">
              <span>第 {page} / {total || '–'} 页 · 已译 {translatedPageCount} 页</span>
              {readingView === 'parallel' && (
                <button type="button" className="quiet" aria-pressed={syncScroll}
                  title={syncScroll ? '稳态对齐已开启：滚动停稳后自动对齐同段' : '自由独立滑动：点击开启稳态对齐'}
                  onClick={() => setSyncScroll(!syncScroll)}>
                  {syncScroll ? '对齐' : '自由'}
                </button>
              )}
              {readingView === 'parallel' && (
                <>
                  <button type="button" className="quiet" title={translationLayout === 'side' ? '切换为上下分栏' : '切换为左右分栏'} onClick={() => {
                    const value = translationLayout === 'side' ? 'stacked' : 'side';
                    setTranslationLayout(value);
                    safeSet('sparkseed:paper-translation-layout', value);
                  }}>{translationLayout === 'side' ? '上下' : '左右'}</button>
                  <button type="button" className="quiet" title="交换原文与译文栏位" onClick={() => {
                    setTranslationFirst(!translationFirst);
                    safeSet('sparkseed:paper-translation-first', String(!translationFirst));
                  }}>换序</button>
                </>
              )}
              <div className="desk-font-stepper" role="group" aria-label="译文字号">
                <button type="button" className="quiet" onClick={() => changeTranslationFont(-1)} disabled={translationFont <= 12}>A-</button>
                <button type="button" className="quiet" onClick={() => changeTranslationFont(1)} disabled={translationFont >= 22}>A+</button>
              </div>
            </div>
          </details>
        </div>
      </header>

      {showTransSearch && (
        <div className="reader-trans-search-bar">
          <Icon name="search" />
          <input autoFocus value={transQuery} maxLength={80}
            placeholder="检索词"
            onChange={e => setTransQuery(e.target.value)} />
          {transQuery && <button type="button" className="quiet" onClick={() => setTransQuery('')}>清空</button>}
        </div>
      )}

      {progress && (
        <p role="status" className="active-thinking-bar reader-progress-bar" aria-live="polite">
          {progress.stopping ? '正在停止翻译…' : `正在逐段精排翻译 · ${progress.done} / ${progress.total}`}
        </p>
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
            const blocks = blocksByPage?.[pNum] || [];
            const savedBlockMap = blockTranslations?.[pNum] || {};
            const legacyText = translationsMap?.[pNum] || '';
            const legacyAligned = alignLegacyTranslationToBlocks(legacyText, blocks);
            const pageMarks = annotations.filter(a => a.page === pNum && a.target === 'translation');
            const hasAnyTrans = Object.keys(savedBlockMap).length > 0 || Boolean(legacyText);
            const normTransQ = transQuery.trim().toLowerCase();

            return (
              <section key={pNum} className="reader-page-block" data-page={pNum} data-current={pNum === page || undefined}>
                <div className="reader-page-divider">
                  <span>第 {pNum} 页{blocks.length > 0 ? ` · ${blocks.filter(b => b.kind !== 'figure').length} 段` : ''}</span>
                  <div className="reader-page-actions">
                    <button type="button" className="quiet" disabled={Boolean(progress) || !canTranslate}
                      onClick={() => onTranslatePageBlocks(pNum)}>
                      {hasAnyTrans ? '重译本页' : '翻译本页'}
                    </button>
                  </div>
                </div>

                {blocks.length > 0 ? (
                  <div className="reader-page-prose">
                    {blocks.map(block => {
                      if (block.kind === 'figure') {
                        return (
                          <figure key={block.id} className="reader-block reader-figure-block" data-block-id={block.id}
                            data-synced={activeBlock?.id === block.id || undefined}
                            onMouseEnter={() => onHoverBlock?.(block)}
                            onMouseLeave={() => onHoverBlock?.(null)}>
                            <img src={block.imageUrl} alt={block.caption || '论文插图'} loading="lazy"
                              onClick={() => setZoomFigure(block)} />
                            {block.caption && <figcaption>{block.caption}</figcaption>}
                          </figure>
                        );
                      }

                      const trText = savedBlockMap[block.id]?.text || legacyAligned[block.id] || '';
                      const isTranslatingThis = busyBlockId === block.id;
                      const displayText = trText;
                      if (normTransQ && !`${displayText} ${block.text || ''}`.toLowerCase().includes(normTransQ)) return null;

                      return (
                        <div key={block.id} className="reader-block reader-para-row"
                          data-block-id={block.id}
                          data-kind={block.kind}
                          data-synced={activeBlock?.id === block.id || undefined}
                          onMouseEnter={() => onHoverBlock?.(block)}
                          onMouseLeave={() => onHoverBlock?.(null)}>

                          {/* Reflow mode: show clean English source right above Chinese translation */}
                          {isReflow && (
                            <p className="reader-reflow-source">{block.text}</p>
                          )}

                          {displayText ? (
                            block.kind === 'title' ? (
                              <h1 className="reader-paper-title desk-translation-text">
                                {renderHighlightedProse(displayText, pageMarks, activeAnnotation, refMap, openMarkPopover, openCitePopover)}
                              </h1>
                            ) : block.kind === 'author' ? (
                              <p className="reader-paper-meta desk-translation-text">
                                {renderHighlightedProse(displayText, pageMarks, activeAnnotation, refMap, openMarkPopover, openCitePopover)}
                              </p>
                            ) : block.kind === 'heading' ? (
                              <h3 className="reader-sec-heading desk-translation-text">
                                {renderHighlightedProse(displayText, pageMarks, activeAnnotation, refMap, openMarkPopover, openCitePopover)}
                              </h3>
                            ) : block.kind === 'formula' ? (
                              <div className="reader-formula-block desk-translation-text">
                                {renderHighlightedProse(displayText, pageMarks, activeAnnotation, refMap, openMarkPopover, openCitePopover)}
                              </div>
                            ) : (
                              <p className="reader-prose-para desk-translation-text">
                                {renderHighlightedProse(displayText, pageMarks, activeAnnotation, refMap, openMarkPopover, openCitePopover)}
                              </p>
                            )
                          ) : (
                            <div className="reader-untranslated-block">
                              {!isReflow && <p className="reader-source-preview">{block.text}</p>}
                              <button type="button" className="quiet reader-inline-tr-btn" disabled={isTranslatingThis || Boolean(progress) || !canTranslate}
                                onClick={() => onRetranslateBlock(pNum, block, false)}>
                                {isTranslatingThis ? '翻译中…' : '译此段'}
                              </button>
                            </div>
                          )}

                          {/* Paragraph Hover Micro-Toolbar (Retranslate single paragraph / Copy / Save Note) */}
                          <div className="reader-para-hover-tools" hidden={Boolean(selectionBubble)}>
                            <button type="button" className="quiet" title="重新翻译此段" disabled={isTranslatingThis || Boolean(progress) || !canTranslate}
                              onClick={() => onRetranslateBlock(pNum, block, true)}>
                              {isTranslatingThis ? '重译中…' : '重译'}
                            </button>
                            {displayText && (
                              <>
                                <button type="button" className="quiet" title="复制译文"
                                  onClick={() => onCopyParagraph(displayText, `cp-${block.id}`)}>
                                  {copiedPara === `cp-${block.id}` ? '已复制' : '复制'}
                                </button>
                                <button type="button" className="quiet" title="把原文、译文和判断记入笔记"
                                  onClick={() => onExcerpt?.({ page: pNum, quote: displayText, fromTranslation: true, block })}>
                                  记入对照
                                </button>
                              </>
                            )}
                            {!displayText && block.text && (
                              <>
                                <button type="button" className="quiet" title="复制原文"
                                  onClick={() => onCopyParagraph(block.text, `cp-src-${block.id}`)}>
                                  {copiedPara === `cp-src-${block.id}` ? '已复制' : '复制原文'}
                                </button>
                                <button type="button" className="quiet" title="把原文和判断记入笔记"
                                  onClick={() => onExcerpt?.({ page: pNum, quote: block.text, fromTranslation: false, block })}>
                                  记入对照
                                </button>
                              </>
                            )}
                          </div>
                        </div>
                      );
                    })}
                  </div>
                ) : legacyText ? (
                  <div className="reader-page-prose">
                    {legacyText.split(/\n{2,}/).filter(Boolean).map((para, idx) => (
                      <p key={idx} className="reader-prose-para desk-translation-text">
                        {renderHighlightedProse(para, pageMarks, activeAnnotation, refMap, openMarkPopover, openCitePopover)}
                      </p>
                    ))}
                  </div>
                ) : (
                  <div className="reader-untranslated-strip">
                    <span className="muted">第 {pNum} 页</span>
                    <button type="button" className="quiet" disabled={Boolean(progress) || !canTranslate}
                      onClick={() => onTranslatePageBlocks(pNum)}>
                      翻译第 {pNum} 页
                    </button>
                  </div>
                )}
              </section>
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
                  setPopoverError(err?.message?.replace(/^Error invoking remote method '[^']+': Error: /, '') || '删除失败，请重试。');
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
}
