import { errorText } from './ui-utils.mjs';
import { MotionSwitch } from './ui/motion-switch.jsx';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Icon } from './icons.jsx';
import { extractPdfPageBlocks, PdfOutline, PdfPage, usePdf } from './pdf-reader.jsx';
import { alignLegacyTranslationToBlocks } from './pdf-layout.mjs';
import { needsReconcile, reconcileBlockTranslations } from './translation-sync.mjs';
import { BilingualReader } from './bilingual-reader.jsx';
import { renderRichAcademicChunk } from './ui/rich-translation.jsx';
import { PaperAnnotations } from './paper-annotations.jsx';
import { PaperNote } from './paper-note.jsx';
import { DeskTriage } from './desk-triage.jsx';
import { DeskUnderstand } from './desk-understand.jsx';
import { DeskQuiz } from './desk-quiz.jsx';
import { DeskExcerptCard, DeskExcerptIndex, DeskPinBar } from './desk-excerpt.jsx';
import { excerptIdentity, findMatchingExcerpt, insertExcerptIntoNote, normalizeExcerpt, pairReadingExcerpt, readExcerptIndex, removeExcerptFromNote, replaceExcerptInNote } from './desk-excerpt.mjs';
import { EvidenceConfirmation } from './evidence.jsx';
import { safeGet, safeRemove, safeSet } from './safe-storage.mjs';
import { notify } from './ui/toast.jsx';
import './reader.css';
import './desk.css';

const api = window.recorder;
const colors = { highlight: '#e6b93d', underline: '#5a96d6', note: '#4ea87b', question: '#a57bc9', bookmark: '#c4962c' };
const deckTabs = [
  ['triage', '速读', 'history'],
  ['understand', '理解', 'soul'],
  ['annotations', '批注', 'compose'],
  ['quiz', '自测', 'check'],
];

const readStatusMeta = {
  unread: { label: '未读', next: 'reading' },
  reading: { label: '在读', next: 'done' },
  done: { label: '已读', next: 'unread' },
};
const annotationKindLabel = { highlight: '划线', underline: '下划线', note: '批注', question: '疑问', bookmark: '书签' };

export default function PaperDetails(props) {
  return props.paper.status === 'linked'
    ? <LinkedPaper paper={props.paper} back={props.back} backLabel={props.backLabel || '文献库'} onRemove={props.onRemove} />
    : <ReadablePaper {...props} />;
}

function LinkedPaper({ paper, back, backLabel = '文献库', onRemove }) {
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState('');
  const [confirmRemove, setConfirmRemove] = useState(false);
  const [removing, setRemoving] = useState(false);
  const [syncedTr, setSyncedTr] = useState({});
  const [syncedNote, setSyncedNote] = useState(null);
  const [syncedAnns, setSyncedAnns] = useState([]);
  const [activeTab, setActiveTab] = useState('translations');
  const [activePage, setActivePage] = useState('all');

  useEffect(() => {
    let live = true;
    setSyncedTr({});
    setSyncedNote(null);
    setSyncedAnns([]);
    setActivePage('all');
    Promise.all([
      api.listPaperTranslations?.(paper.id).catch(() => null),
      api.getPaperNote?.(paper.id).catch(() => null),
      api.listAnnotations?.(paper.id).catch(() => []),
    ]).then(([trRes, noteRes, annRes]) => {
      if (!live) return;
      const trMap = trRes?.translations && typeof trRes.translations === 'object' ? trRes.translations : {};
      setSyncedTr(trMap);
      setSyncedNote(noteRes && (noteRes.text || noteRes.html) ? noteRes : null);
      const anns = Array.isArray(annRes) ? annRes : [];
      setSyncedAnns(anns);
      const hasTr = Object.keys(trMap).length > 0;
      const hasNote = Boolean(noteRes?.text?.trim());
      if (hasTr) setActiveTab('translations');
      else if (hasNote) setActiveTab('note');
      else if (anns.length) setActiveTab('annotations');
    });
    return () => { live = false; };
  }, [paper.id]);

  useEffect(() => {
    if (!confirmRemove) return undefined;
    function cancel(event) {
      if (event.key === 'Escape') setConfirmRemove(false);
    }
    window.addEventListener('keydown', cancel);
    return () => window.removeEventListener('keydown', cancel);
  }, [confirmRemove]);
  const isTrustedOa = Boolean(paper.pdf_url && /^https?:\/\/(?:www\.)?(?:arxiv\.org|europepmc\.org|pmc\.ncbi\.nlm\.nih\.gov|doaj\.org|biorxiv\.org|medrxiv\.org|openreview\.net|aclanthology\.org|proceedings\.mlr\.press|openaccess\.thecvf\.com)\//i.test(paper.pdf_url));
  const trPages = Object.keys(syncedTr).map(Number).filter(n => Number.isFinite(n) && n > 0).sort((a, b) => a - b);
  const hasSyncedContent = trPages.length > 0 || Boolean(syncedNote?.text?.trim()) || syncedAnns.length > 0;
  function open(url) {
    if (url) void api.openSourceLink(url).catch(err => setNotice(errorText(err)));
  }
  async function copyUrl(url) {
    if (!url) return;
    try {
      await navigator.clipboard.writeText(url);
      setNotice('已复制官方访问地址。');
    } catch { setNotice('剪贴板写入失败，请手动选中复制。'); }
  }
  async function copySyncedText(text, label) {
    if (!text) return;
    try {
      await navigator.clipboard.writeText(text);
      setNotice(`已复制${label}。`);
    } catch { setNotice('剪贴板写入失败，请手动选中复制。'); }
  }
  async function retry() {
    if (busy || !isTrustedOa) return;
    setBusy(true);
    setNotice('');
    try {
      const value = await api.importSearchResult({
        retry: true,
        paperId: paper.id,
        result: {
          title: paper.title, doi: paper.doi, arxiv: paper.arxiv_id, year: paper.year, venue: paper.venue,
          abstract: paper.abstract, url: paper.source_url, pdfUrl: paper.pdf_url, openAccess: true,
        },
      });
      setNotice(value.downloaded ? '已下载开放 PDF，正在切换沉浸研读视图…' : value.reason || '暂时无法下载 PDF。');
    } catch (err) { setNotice(errorText(err)); }
    finally { setBusy(false); }
  }
  return <article className="paper-reader linked-paper-page">
    <header className="desk-bar">
      <button className="desk-back icon-label" onClick={back}><Icon name="back" />{backLabel}</button>
      <div className="desk-title">
        <h1 title={paper.title}>{paper.title}</h1>
        {paper.author && <p>{paper.author}</p>}
      </div>
    </header>
    <div className="paper-page linked-paper">
      <div className="dossier-card">
        <div className="dossier-card-head">
          <h2><Icon name="dossier" />{hasSyncedContent ? '已同步文献与译文' : '题录档案'}</h2>
          <span className="mini-tag">{hasSyncedContent ? `已同步 ${trPages.length} 页译文${syncedNote?.text?.trim() ? ' · 笔记' : ''}${syncedAnns.length ? ` · ${syncedAnns.length} 批注` : ''}` : isTrustedOa ? '开放获取 · 仅题录' : '仅保存题录'}</span>
        </div>
        <p className="paper-linked-note">
          <Icon name="notice" />
          {hasSyncedContent
            ? '已同步该文献的译文、笔记与批注（PDF 原文件不随跨端同步传输，可随时在下方阅读译文或手动关联本地 PDF）。'
            : isTrustedOa
              ? '开放获取 · 仅题录'
              : '仅保存题录信息（无本地 PDF 原文件）'}
        </p>
        <dl className="linked-paper-facts">
          <div><dt>作者</dt><dd>{paper.author || '未填写'}</dd></div>
          <div><dt>年份</dt><dd>{paper.year || '未填写'}</dd></div>
          <div><dt>出处</dt><dd>{paper.venue || '未填写'}</dd></div>
          <div><dt>馆藏</dt><dd>{hasSyncedContent ? '已同步译文/笔记' : isTrustedOa ? '开放获取' : '仅题录'}</dd></div>
          {paper.doi && <div><dt>DOI</dt><dd>{paper.doi}</dd></div>}
          {paper.arxiv_id && <div><dt>arXiv</dt><dd>{paper.arxiv_id}</dd></div>}
        </dl>
        <div className="linked-paper-actions">
          {paper.source_url && <button className="primary icon-label" onClick={() => open(paper.source_url)}>
            <Icon name="external" />{isTrustedOa ? '打开原文' : '打开官方地址'}
          </button>}
          {paper.source_url && <button className="quiet icon-label" onClick={() => void copyUrl(paper.source_url)}>
            <Icon name="copy" />复制官方地址
          </button>}
          {isTrustedOa && paper.pdf_url && <button className="quiet icon-label" onClick={() => open(paper.pdf_url)}>
            <Icon name="document" />查看开放 PDF
          </button>}
          {isTrustedOa && paper.pdf_url && <button className="quiet icon-label" disabled={busy || removing} onClick={() => void retry()}>
            <Icon name="refresh" />{busy ? '正在下载…' : '下载开放 PDF'}
          </button>}
          {onRemove && <button type="button" className={confirmRemove ? 'quiet error icon-label' : 'quiet icon-label'}
            disabled={busy || removing}
            aria-pressed={confirmRemove}
            title={confirmRemove ? '再次点击确认移出本地库，Esc 取消' : '从文献库删除这篇题录'}
            onClick={() => {
              if (!confirmRemove) {
                setConfirmRemove(true);
                setNotice('');
                return;
              }
              setRemoving(true);
              void Promise.resolve(onRemove(paper.id)).catch(err => {
                setConfirmRemove(false);
                setRemoving(false);
                setNotice(errorText(err));
              });
            }}>
            <Icon name="trash" />{removing ? '删除中…' : confirmRemove ? '确认删除' : '删除题录'}
          </button>}
        </div>
        {confirmRemove && <p className="linked-paper-delete-confirm" role="alertdialog" aria-label="确认删除题录">
          再次点击「确认删除」会移出这篇题录。关联的批注、读书笔记、术语和自测卡片会一起删除。已绑定的证据引文快照会保留。按 Esc 取消。
        </p>}
        {notice && <p className="success" role="status">{notice}</p>}
        {paper.abstract && <section className="linked-paper-section">
          <h2>论文摘要</h2>
          <p className="linked-paper-abstract">{paper.abstract}</p>
        </section>}
        {hasSyncedContent && (
          <section className="linked-paper-section linked-synced-body" aria-label="已同步研读内容">
            <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', justifyContent: 'space-between', gap: '8px', marginBottom: '12px' }}>
              <div className="segmented-pills" role="tablist" aria-label="已同步内容切换">
                {trPages.length > 0 && <button type="button" role="tab" aria-selected={activeTab === 'translations'} onClick={() => setActiveTab('translations')}>已同步译文（{trPages.length} 页）</button>}
                {syncedNote?.text?.trim() && <button type="button" role="tab" aria-selected={activeTab === 'note'} onClick={() => setActiveTab('note')}>读书笔记</button>}
                {syncedAnns.length > 0 && <button type="button" role="tab" aria-selected={activeTab === 'annotations'} onClick={() => setActiveTab('annotations')}>批注（{syncedAnns.length}）</button>}
              </div>
              {activeTab === 'translations' && trPages.length > 1 && (
                <select aria-label="选择译文页码" value={activePage} onChange={e => setActivePage(e.target.value)} style={{ minHeight: '30px', padding: '2px 8px', fontSize: '12px' }}>
                  <option value="all">全部 {trPages.length} 页</option>
                  {trPages.map(p => <option key={p} value={String(p)}>第 {p} 页</option>)}
                </select>
              )}
              {activeTab === 'translations' && trPages.length > 0 && (
                <button type="button" className="quiet icon-label" onClick={() => void copySyncedText(trPages.map(p => `### 第 ${p} 页\n\n${syncedTr[p]}`).join('\n\n'), '全部译文')}>
                  <Icon name="copy" />复制译文
                </button>
              )}
              {activeTab === 'note' && syncedNote?.text?.trim() && (
                <button type="button" className="quiet icon-label" onClick={() => void copySyncedText(syncedNote.text, '读书笔记')}>
                  <Icon name="copy" />复制笔记
                </button>
              )}
            </div>
            {activeTab === 'translations' && trPages.length > 0 && (
              <div style={{ display: 'grid', gap: '16px' }}>
                {(activePage === 'all' ? trPages : trPages.filter(p => String(p) === activePage)).map(p => (
                  <div key={p} style={{ padding: '14px 16px', borderRadius: '10px', border: '1px solid var(--line)', background: 'var(--surface-subtle)' }}>
                    <div style={{ fontSize: '12px', fontWeight: 600, color: 'var(--muted)', marginBottom: '8px' }}>第 {p} 页译文</div>
                    <div style={{ display: 'grid', gap: '10px', fontSize: '14px', lineHeight: 1.75, color: 'var(--ink)' }}>
                      {String(syncedTr[p] || '').split(/\n{2,}/).filter(Boolean).map((para, idx) => (
                        <p key={idx} style={{ margin: 0, whiteSpace: 'pre-wrap' }}>{renderRichAcademicChunk(para, `sync-p${p}-${idx}`)}</p>
                      ))}
                    </div>
                  </div>
                ))}
              </div>
            )}
            {activeTab === 'note' && syncedNote?.text?.trim() && (
              <div style={{ padding: '14px 16px', borderRadius: '10px', border: '1px solid var(--line)', background: 'var(--surface-subtle)', whiteSpace: 'pre-wrap', fontSize: '14px', lineHeight: 1.75, color: 'var(--ink)' }}>
                {syncedNote.text}
              </div>
            )}
            {activeTab === 'annotations' && syncedAnns.length > 0 && (
              <ul style={{ display: 'grid', gap: '10px', listStyle: 'none', padding: 0, margin: 0 }}>
                {syncedAnns.map(a => (
                  <li key={a.id} style={{ padding: '12px 14px', borderRadius: '10px', border: '1px solid var(--line)', background: 'var(--surface-subtle)', display: 'grid', gap: '6px' }}>
                    <div style={{ fontSize: '12px', color: 'var(--muted)' }}>第 {a.page} 页 · {a.target === 'translation' ? '译文批注' : '原文批注'}</div>
                    {a.quote && <blockquote style={{ margin: 0, paddingLeft: '10px', borderLeft: '2px solid var(--accent)', fontSize: '13px', color: 'var(--ink-secondary)' }}>{a.quote}</blockquote>}
                    {a.note && <p style={{ margin: 0, fontSize: '13px', color: 'var(--ink)' }}>{a.note}</p>}
                  </li>
                ))}
              </ul>
            )}
          </section>
        )}
      </div>
    </div>
  </article>;
}

const isCompactPhoneViewport = () => typeof window !== 'undefined' && window.innerWidth < 720;

function loadSavedPosition(paperId) {
  try {
    const raw = JSON.parse(safeGet('sparkseed:paper-pos:' + paperId) || 'null');
    return raw && typeof raw === 'object' ? raw : null;
  } catch { return null; }
}

function ReadablePaper({ paper, back, use, initialPage = 1, backLabel = '文献库', evidenceClaim, saveEvidence, evidenceLink }) {
  const { pdf, outline, error: loadError } = usePdf(paper.id);
  const savedPos = useRef(loadSavedPosition(paper.id));
  const [page, setPage] = useState(() => {
    const start = initialPage > 1 || evidenceLink ? initialPage : (savedPos.current?.page || initialPage);
    return Math.max(1, Math.min(start, paper.page_count || start));
  });
  const [zoom, setZoom] = useState(() => {
    const z = savedPos.current?.zoom;
    return Number.isFinite(z) && z >= 0.5 && z <= 3 ? z : 1;
  });
  const [paperTone, setPaperTone] = useState(() => {
    const tone = safeGet('sparkseed:pdf-paper-tone');
    return ['original', 'warm', 'dark'].includes(tone) ? tone : 'original';
  });
  const [content, setContent] = useState(null);
  const [selection, setSelection] = useState(null);
  const [evidenceSelection, setEvidenceSelection] = useState(null);
  const [readingView, setReadingView] = useState(() => {
    const value = safeGet('sparkseed:paper-reading-view');
    return evidenceClaim || evidenceLink || !['original', 'parallel', 'reflow', 'translated'].includes(value) ? 'original' : value;
  });
  const [translationLayout, setTranslationLayout] = useState(() =>
    safeGet('sparkseed:paper-translation-layout') === 'stacked' ? 'stacked' : 'side');
  const [translationFirst, setTranslationFirst] = useState(() =>
    safeGet('sparkseed:paper-translation-first') === 'true');
  const [dockMode, setDockMode] = useState(() => {
    const savedMode = safeGet('sparkseed:desk-dock-mode');
    return ['right', 'bottom'].includes(savedMode) ? savedMode : 'right';
  });
  const [deckWidth, setDeckWidth] = useState(() => {
    const val = Number(safeGet('sparkseed:desk-deck-width'));
    return Number.isFinite(val) && val >= 320 && val <= 560 ? val : null;
  });
  const deckDrag = useRef(null);
  const readerRef = useRef(null);
  const moreMenuRef = useRef(null);
  const forceOriginal = Boolean(evidenceClaim || evidenceLink);
  const [saved, setSaved] = useState(null);
  const [result, setResult] = useState(null);
  const [progress, setProgress] = useState(null);
  const [query, setQuery] = useState('');
  const [matches, setMatches] = useState(null);
  const [error, setError] = useState('');
  const [deckTab, setDeckTab] = useState('triage');
  const [deckOpen, setDeckOpen] = useState(() => {
    if (evidenceClaim) return false;
    if (isCompactPhoneViewport()) return false;
    const savedDeck = safeGet('sparkseed:desk-deck-open');
    return savedDeck === null ? true : savedDeck === 'true';
  });
  const [leftCollapsed, setLeftCollapsed] = useState(() =>
    isCompactPhoneViewport() ? true : safeGet('sparkseed:desk-left-collapsed') === 'true');
  const [annotationTab, setAnnotationTab] = useState('annotations');
  const [outlineOpen, setOutlineOpen] = useState(() =>
    isCompactPhoneViewport() ? false : safeGet('sparkseed:desk-outline-pinned') === 'true');
  const [outlinePinned, setOutlinePinned] = useState(() =>
    isCompactPhoneViewport() ? false : safeGet('sparkseed:desk-outline-pinned') === 'true');

  function setDeckOpenPersisted(nextOrFn) {
    setDeckOpen(prev => {
      const next = typeof nextOrFn === 'function' ? nextOrFn(prev) : nextOrFn;
      if (next && isCompactPhoneViewport()) {
        setOutlineOpen(false);
        setLeftCollapsed(true);
      }
      if (!evidenceClaim && !isCompactPhoneViewport()) safeSet('sparkseed:desk-deck-open', String(next));
      return next;
    });
  }

  function toggleLeftCollapsed() {
    if (isCompactPhoneViewport()) {
      setOutlineOpen(prev => {
        const next = !prev;
        setLeftCollapsed(!next);
        if (next) setDeckOpen(false);
        return next;
      });
      return;
    }
    setLeftCollapsed(prev => {
      const next = !prev;
      if (next) setOutlineOpen(false);
      safeSet('sparkseed:desk-left-collapsed', String(next));
      return next;
    });
  }

  function toggleImmersiveReading() {
    const immersive = leftCollapsed && !deckOpen;
    if (immersive) {
      setLeftCollapsed(false);
      setDeckOpenPersisted(true);
      safeSet('sparkseed:desk-left-collapsed', 'false');
    } else {
      setLeftCollapsed(true);
      setOutlineOpen(false);
      setDeckOpenPersisted(false);
      safeSet('sparkseed:desk-left-collapsed', 'true');
    }
  }
  const [outlineTab, setOutlineTab] = useState('outline');
  const [readStatus, setReadStatus] = useState(paper.read_status || 'unread');
  const [favorite, setFavorite] = useState(Boolean(paper.favorite));
  const [translationFont, setTranslationFont] = useState(() => {
    const savedSize = Number(safeGet('sparkseed:desk-trans-font'));
    return Number.isFinite(savedSize) && savedSize >= 12 && savedSize <= 22 ? savedSize : 14;
  });
  const [copiedPara, setCopiedPara] = useState('');
  const [annotations, setAnnotations] = useState([]);
  const [activeAnnotation, setActiveAnnotation] = useState('');
  const [editingAnnotation, setEditingAnnotation] = useState('');
  const [jumpSeq, setJumpSeq] = useState(0);
  const [jumpBackPage, setJumpBackPage] = useState(0);
  const [blocksByPage, setBlocksByPage] = useState({});
  const [blockTranslations, setBlockTranslations] = useState({});
  const [busyBlockId, setBusyBlockId] = useState('');
  const [activeBlock, setActiveBlock] = useState(null);
  const [translationsMap, setTranslationsMap] = useState({});
  const [syncScroll, setSyncScroll] = useState(() => safeGet('sparkseed:bilingual-sync-scroll') !== 'false');
  const [splitRatio, setSplitRatio] = useState(() => {
    const savedRatio = Number(safeGet('sparkseed:bilingual-split-ratio'));
    return Number.isFinite(savedRatio) && savedRatio >= 28 && savedRatio <= 72 ? savedRatio : 50;
  });
  const splitDrag = useRef(null);
  const panesRef = useRef(null);
  const blocksByPageRef = useRef({});
  const reconciled = useRef(new Map());
  const excerptTranslateSeq = useRef(0);
  const [glossaryVersion, setGlossaryVersion] = useState(0);
  const [glossaryFocus, setGlossaryFocus] = useState(0);
  const [excerpts, setExcerpts] = useState(() => readExcerptIndex(safeGet('sparkseed:paper-excerpts:' + paper.id)));
  const [pin, setPin] = useState(() => {
    try { return normalizeExcerpt(JSON.parse(safeGet('sparkseed:paper-pin:' + paper.id) || 'null')); }
    catch { return null; }
  });
  const [excerptDraft, setExcerptDraft] = useState(null);
  const [excerptBusy, setExcerptBusy] = useState(false);
  const [excerptError, setExcerptError] = useState('');
  const [translationStats, setTranslationStats] = useState(null);
  const [failedBlocks, setFailedBlocks] = useState([]);
  const [qaStatus, setQaStatus] = useState(null);
  const [trPrefs, setTrPrefs] = useState(() => {
    try {
      const saved = JSON.parse(safeGet('sparkseed:translation-prefs') || 'null');
      return {
        pageLimit: [3, 5, 10, 0].includes(saved?.pageLimit) ? saved.pageLimit : 5,
        skipReferences: saved?.skipReferences !== false,
        autoRetry: saved?.autoRetry !== false,
      };
    } catch {
      return { pageLimit: 5, skipReferences: true, autoRetry: true };
    }
  });
  const active = useRef(null);
  const mounted = useRef(true);
  const currentPageNumber = useRef(page);
  const translationPane = useRef(null);
  const ready = paper.status === 'ready' || paper.status === 'empty';
  const total = pdf?.numPages || paper.page_count || 0;
  const currentPage = content?.page === page ? content : null;

  useEffect(() => {
    safeSet('sparkseed:paper-pos:' + paper.id, JSON.stringify({ page, zoom }));
  }, [paper.id, page, zoom]);

  useEffect(() => {
    if (ready && (!paper.read_status || paper.read_status === 'unread')) {
      setReadStatus('reading');
      void api.setPaperReadStatus?.(paper.id, 'reading').catch(() => {});
    }
  }, [paper.id, ready]);

  useEffect(() => {
    let live = true;
    const load = () => void api.listAnnotations(paper.id).then(rows => { if (live) setAnnotations(rows); },
      err => { if (live) setError(errorText(err)); });
    load();
    const stop = api.onAnnotationsChanged(id => { if (id === paper.id) load(); });
    return () => { live = false; stop(); };
  }, [paper.id]);

  useEffect(() => {
    if (total > 0 && page > total) {
      currentPageNumber.current = total;
      setPage(total);
    }
  }, [page, total]);

  useEffect(() => {
    globalThis.__sparkseedActivePaperId = paper.id;
    return () => {
      if (globalThis.__sparkseedActivePaperId === paper.id) globalThis.__sparkseedActivePaperId = '';
    };
  }, [paper.id]);

  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
      if (active.current) {
        if (active.current.scope === 'full-index') {
          notify.info('全文翻译已转入后台继续运行，可自由切换去思辨或阅读其他文献');
          return;
        }
        active.current.stopped = true;
        if (active.current.request) void api.stopPaperTranslation(active.current.request).catch(() => {});
      }
    };
  }, []);

  useEffect(() => {
    if (!ready) return;
    let current = true;
    void api.listPaperTranslations?.(paper.id).then(res => {
      if (current) {
        if (res?.translations) setTranslationsMap(res.translations);
        if (res?.blocks) setBlockTranslations(res.blocks);
      }
    }, () => {});
    void api.getActiveTranslations?.().then(list => {
      if (!current || !Array.isArray(list)) return;
      const running = list.find(item => item?.paperId === paper.id && item.status === 'running');
      if (running) {
        active.current = { stopped: false, request: running.request || '', scope: 'full-index', background: true };
        setProgress({
          scope: 'full-index',
          done: running.done || 0,
          total: running.total || 0,
          message: running.message || '正在后台翻译全文…',
        });
      }
    }, () => {});
    void api.getTranslationFailures?.(paper.id).then(rows => {
      if (current && Array.isArray(rows)) setFailedBlocks(rows);
    }, () => {});
    void api.getTranslationStats?.().then(st => {
      if (current && st) setTranslationStats(st);
    }, () => {});
    void api.getPaperQaStatus?.(paper.id).then(st => {
      if (current && st) setQaStatus(st);
    }, () => {});
    const offFullProgress = api.onFullTranslationProgress?.(event => {
      if (!current || !event || event.paperId !== paper.id) return;
      if (event.status === 'running') {
        if (!active.current || active.current.scope === 'full-index') {
          active.current = { stopped: false, request: event.request || '', scope: 'full-index', background: true };
        }
        setProgress({
          scope: 'full-index',
          done: event.done || 0,
          total: event.total || 0,
          message: event.message || '',
        });
      } else if (event.status === 'done' || event.status === 'cancelled') {
        if (active.current?.scope === 'full-index') active.current = null;
        setProgress(null);
        void api.listPaperTranslations?.(paper.id).then(res => {
          if (current && res?.translations) {
            setTranslationsMap(res.translations);
            const cur = res.translations[currentPageNumber.current];
            if (cur) setSaved({ page: currentPageNumber.current, text: cur });
          }
        }, () => {});
        void refreshTranslationMeta();
      }
    });
    const offBatch = api.onTranslationBatch?.(event => {
      if (!current || !event || event.paperId !== paper.id || !event.blocks) return;
      const job = active.current;
      if (job?.scope === 'page-blocks' && job.request === event.request) {
        for (const id of Object.keys(event.blocks)) job.seen?.add(id);
        setProgress(prev => prev && job.seen ? { ...prev, done: Math.min(prev.total, job.seen.size) } : prev);
      }
      setBlockTranslations(prev => {
        const nextPage = { ...(prev[event.page] || {}) };
        for (const [blockId, text] of Object.entries(event.blocks)) {
          if (text) nextPage[blockId] = { text };
        }
        return { ...prev, [event.page]: nextPage };
      });
    });
    const offStats = api.onTranslationStats?.(st => {
      if (current && st) setTranslationStats(st);
    });
    return () => {
      current = false;
      offFullProgress?.();
      offBatch?.();
      offStats?.();
    };
  }, [paper.id, ready]);

  function updateTrPrefs(patch) {
    setTrPrefs(prev => {
      const next = { ...prev, ...patch };
      safeSet('sparkseed:translation-prefs', JSON.stringify(next));
      return next;
    });
  }

  async function refreshTranslationMeta() {
    const [failures, stats, qStatus] = await Promise.all([
      api.getTranslationFailures?.(paper.id).catch(() => null),
      api.getTranslationStats?.().catch(() => null),
      api.getPaperQaStatus?.(paper.id).catch(() => null),
    ]);
    if (!mounted.current) return;
    if (Array.isArray(failures)) setFailedBlocks(failures);
    if (stats) setTranslationStats(stats);
    if (qStatus) setQaStatus(qStatus);
  }

  async function translateFullAndIndex(maxPagesOverride = 0) {
    if (active.current) return;
    if (typeof api.translatePaperFull !== 'function') {
      await translate('paper', undefined, undefined, maxPagesOverride);
      return;
    }
    const reqId = crypto.randomUUID();
    const job = { stopped: false, request: reqId, scope: 'full-index' };
    active.current = job;
    setError('');
    setProgress({ scope: 'full-index', done: 0, total: maxPagesOverride > 0 ? Math.min(total, maxPagesOverride) : total, message: '准备解析并翻译全文入库…' });
    try {
      const res = await api.translatePaperFull({
        id: paper.id,
        request: reqId,
        pageLimit: maxPagesOverride,
        skipReferences: trPrefs.skipReferences,
        autoRetry: trPrefs.autoRetry,
      });
      const listed = await api.listPaperTranslations?.(paper.id).catch(() => null);
      if (mounted.current && listed?.translations) {
        setTranslationsMap(listed.translations);
        const cur = listed.translations[currentPageNumber.current];
        if (cur) setSaved({ page: currentPageNumber.current, text: cur });
      }
      await refreshTranslationMeta();
      if (mounted.current && res) {
        if (res.stopped) notify.info('已停止全文翻译入库，已完成的页面已保存到数据库');
        else if (res.failedPages?.length) notify.info(`已入库 ${res.indexedPages}/${res.pageCount} 页，${res.failedPages.length} 页失败已保留原文`);
        else notify.success(`全文已翻译并入库（${res.indexedPages}/${res.pageCount} 页，缓存 ${res.cached || 0} · 跳过 ${res.skipped || 0}），可直接进行 AI 问答`);
      }
    } catch (err) {
      await refreshTranslationMeta();
      if (mounted.current && !job.stopped) {
        const msg = errorText(err);
        setError(msg);
        notify.error(msg || '全文入库失败');
      }
    } finally {
      active.current = null;
      if (mounted.current) setProgress(null);
    }
  }

  async function askPaperQa(question, history) {
    if (typeof api.askPaperQuestion !== 'function') {
      throw new Error('当前版本暂不支持论文问答接口。');
    }
    return api.askPaperQuestion({ id: paper.id, question, history });
  }

  async function retryFailedBlocks() {
    if (!failedBlocks.length || active.current) return;
    const job = { stopped: false, request: '', scope: 'retry-failed' };
    active.current = job;
    setError('');
    setProgress({ scope: 'page', done: 0, total: failedBlocks.length });
    let retried = 0;
    let skipped = 0;
    try {
      for (const item of [...failedBlocks]) {
        if (job.stopped || !mounted.current) break;
        const blk = (blocksByPageRef.current[item.page] || []).find(b => b.id === item.blockId);
        if (!blk?.text) {
          skipped += 1;
          setProgress({ scope: 'page', done: retried + skipped, total: failedBlocks.length });
          continue;
        }
        setBusyBlockId(blk.id);
        job.request = crypto.randomUUID();
        const text = await api.translatePaperBlock({
          id: paper.id,
          page: item.page,
          blockId: blk.id,
          kind: blk.kind || '',
          source: blk.text,
          force: true,
          autoRetry: trPrefs.autoRetry,
          request: job.request,
        });
        if (!mounted.current || job.stopped) break;
        if (text) {
          setBlockTranslations(prev => ({
            ...prev,
            [item.page]: { ...(prev[item.page] || {}), [blk.id]: { text } },
          }));
        }
        if (!api.getTranslationFailures) setFailedBlocks(prev => prev.filter(row => row !== item));
        retried += 1;
        setProgress({ scope: 'page', done: retried + skipped, total: failedBlocks.length });
      }
      await refreshTranslationMeta();
      notify.success(skipped ? `已重试 ${retried} 个段落，跳过 ${skipped} 个未打开页段落` : `已完成 ${retried} 个失败段落重试`);
    } catch (err) {
      if (mounted.current && !job.stopped) setError(errorText(err));
      await refreshTranslationMeta();
    } finally {
      active.current = null;
      if (mounted.current) {
        setBusyBlockId('');
        setProgress(null);
      }
    }
  }

  async function exportDiagnostics() {
    if (!api.exportTranslationDiagnostics) return;
    try {
      const report = await api.exportTranslationDiagnostics(paper.id);
      const blob = new Blob([JSON.stringify(report, null, 2)], { type: 'application/json;charset=utf-8' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `translation-diagnostics-${paper.id}.json`;
      a.click();
      setTimeout(() => URL.revokeObjectURL(url), 1000);
      notify.success('已导出隐私安全的翻译诊断信息（不含原始模型输出与密钥）');
    } catch (err) {
      notify.error(errorText(err) || '导出诊断失败');
    }
  }

  useEffect(() => {
    if (!ready) return;
    let current = true;
    void Promise.all([
      api.getPaperPage(paper.id, page),
      api.translatePaper({ id: paper.id, page, lookup: true }),
    ]).then(([row, text]) => {
      if (current) {
        setContent(row);
        setSaved(prev => (text || prev?.page !== page ? { page, text } : prev));
        if (text) setTranslationsMap(prev => prev[page] === text ? prev : { ...prev, [page]: text });
      }
    }, err => { if (current) setError(errorText(err)); });
    return () => { current = false; };
  }, [paper.id, page, ready]);

  function handleScrollPageChange(nextPage) {
    if (!nextPage || nextPage === currentPageNumber.current) return;
    currentPageNumber.current = nextPage;
    setPage(nextPage);
  }

  function go(number, annotationId = '', recordReturn = false) {
    const target = Math.max(1, Math.min(total || number, number));
    if (recordReturn && Math.abs(target - currentPageNumber.current) >= 2) {
      setJumpBackPage(currentPageNumber.current);
    }
    if (active.current && !['paper', 'full-index', 'retry-failed'].includes(active.current.scope) && target !== currentPageNumber.current) {
      active.current.stopped = true;
      if (active.current.request) void api.stopPaperTranslation(active.current.request).catch(() => {});
    }
    currentPageNumber.current = target;
    setPage(target);
    setJumpSeq(seq => seq + 1);
    setSelection(null);
    setEvidenceSelection(null);
    setResult(null);
    if (annotationId) {
      setActiveAnnotation(annotationId);
      setDeckTab('annotations');
      setDeckOpen(true);
    }
  }

  function handlePageBlocks(pageNumber, blocks) {
    if (blocksByPageRef.current[pageNumber] === blocks) return;
    blocksByPageRef.current = { ...blocksByPageRef.current, [pageNumber]: blocks };
    setBlocksByPage(blocksByPageRef.current);
  }

  useEffect(() => {
    blocksByPageRef.current = blocksByPage;
  }, [blocksByPage]);

  useEffect(() => {
    let live = true;
    for (const [pageKey, blocks] of Object.entries(blocksByPage)) {
      const saved = blockTranslations[pageKey];
      if (!needsReconcile(saved) || reconciled.current.get(pageKey)?.saved === saved && reconciled.current.get(pageKey)?.blocks === blocks) continue;
      void reconcileBlockTranslations(blocks, saved).then(next => {
        if (!live) return;
        reconciled.current.set(pageKey, { saved: next || saved, blocks });
        if (next) setBlockTranslations(prev => prev[pageKey] === saved ? { ...prev, [pageKey]: next } : prev);
      });
    }
    return () => { live = false; };
  }, [blocksByPage, blockTranslations]);

  useEffect(() => {
    if (!pdf || total < 1) return;
    if (readingView !== 'reflow' && readingView !== 'translated') return;
    let live = true;
    const order = [page, page + 1, page + 2, page - 1, page + 3, page - 2].filter(n => n >= 1 && n <= total);
    void (async () => {
      for (const pageNumber of order) {
        if (!live) return;
        if (blocksByPageRef.current[pageNumber]?.length) continue;
        try {
          const blocks = await extractPdfPageBlocks(pdf, pageNumber);
          if (!live || !blocks.length || blocksByPageRef.current[pageNumber]?.length) continue;
          handlePageBlocks(pageNumber, blocks);
        } catch { /* 切回原文后，原文栏渲染仍会补上段落 */ }
      }
    })();
    return () => { live = false; };
  }, [pdf, page, total, readingView]);

  function previousBlockTranslation(pageNumber, blockId) {
    const blocks = blocksByPageRef.current[pageNumber] || [];
    const saved = blockTranslations[pageNumber] || {};
    for (let i = blocks.findIndex(b => b.id === blockId) - 1; i >= 0; i--) {
      const text = saved[blocks[i].id]?.text;
      if (text) return text.slice(-240);
    }
    return '';
  }

  async function translateBlock(pageNumber, block, force = false) {
    if (!block?.text || busyBlockId || active.current) return;
    setBusyBlockId(block.id);
    setError('');
    try {
      const text = await api.translatePaperBlock({
        id: paper.id,
        page: pageNumber,
        blockId: block.id,
        kind: block.kind || '',
        source: block.text,
        force,
        autoRetry: trPrefs.autoRetry,
        context: previousBlockTranslation(pageNumber, block.id),
      });
      if (mounted.current && text) {
        setBlockTranslations(prev => ({
          ...prev,
          [pageNumber]: { ...(prev[pageNumber] || {}), [block.id]: { text } },
        }));
      }
      await refreshTranslationMeta();
    } catch (err) {
      await refreshTranslationMeta();
      if (mounted.current) setError(errorText(err));
    } finally {
      if (mounted.current) setBusyBlockId('');
    }
  }

  async function translatePageBlocks(pageNumber, force = false) {
    let pageBlocks = blocksByPageRef.current[pageNumber] || [];
    if (!pageBlocks.length && pdf && !active.current) {
      try {
        pageBlocks = await extractPdfPageBlocks(pdf, pageNumber);
        if (!mounted.current) return;
        if (pageBlocks.length) handlePageBlocks(pageNumber, pageBlocks);
      } catch { pageBlocks = []; }
    }
    const blocks = pageBlocks.filter(b => b.kind !== 'figure' && b.text?.trim());
    if (!blocks.length) {
      await translate('page', undefined, pageNumber);
      return;
    }
    if (active.current) return;
    const job = { stopped: false, request: '', scope: 'page-blocks', seen: new Set() };
    active.current = job;
    setError('');
    setProgress({ scope: 'page', done: 0, total: blocks.length });
    try {
      if (typeof api.translatePaperBlocksBatch === 'function') {
        job.request = crypto.randomUUID();
        const batchRes = await api.translatePaperBlocksBatch({
          id: paper.id,
          page: pageNumber,
          blocks: blocks.map(blk => ({ id: blk.id, text: blk.text, kind: blk.kind || '', role: blk.role || '' })),
          force,
          skipReferences: trPrefs.skipReferences,
          autoRetry: trPrefs.autoRetry,
          request: job.request,
        });
        if (!mounted.current || job.stopped) return;
        const translated = batchRes?.translated || {};
        if (Object.keys(translated).length) {
          setBlockTranslations(prev => {
            const nextPage = { ...(prev[pageNumber] || {}) };
            for (const [blockId, text] of Object.entries(translated)) {
              if (text) nextPage[blockId] = { text };
            }
            return { ...prev, [pageNumber]: nextPage };
          });
        }
        await refreshTranslationMeta();
        if (!api.getTranslationFailures && mounted.current) {
          setFailedBlocks(prev => [...prev.filter(item => item.page !== pageNumber), ...(batchRes?.failed || [])]);
        }
        setProgress({ scope: 'page', done: blocks.length, total: blocks.length });
        const parts = [`本页翻译完成 · ${batchRes?.calls || 0} 次请求`];
        if (batchRes?.cached) parts.push(`缓存 ${batchRes.cached}`);
        if (batchRes?.skipped) parts.push(`跳过 ${batchRes.skipped}`);
        if (batchRes?.failed?.length) parts.push(`待重试 ${batchRes.failed.length}`);
        if (batchRes?.stats?.estSavedTokens > 0) parts.push(`累计省约 ${batchRes.stats.estSavedTokens} tokens`);
        if (batchRes?.failed?.length) notify.info(parts.join(' · '));
        else notify.success(parts.join(' · '));
        return;
      }

      for (let i = 0; i < blocks.length && !job.stopped; i++) {
        const blk = blocks[i];
        setBusyBlockId(blk.id);
        job.request = crypto.randomUUID();
        const text = await api.translatePaperBlock({
          id: paper.id,
          page: pageNumber,
          blockId: blk.id,
          kind: blk.kind || '',
          source: blk.text,
          force,
          request: job.request,
        });
        if (!mounted.current || job.stopped) break;
        if (text) {
          setBlockTranslations(prev => ({
            ...prev,
            [pageNumber]: { ...(prev[pageNumber] || {}), [blk.id]: { text } },
          }));
        }
        setProgress({ scope: 'page', done: i + 1, total: blocks.length });
      }
    } catch (err) {
      if (mounted.current && !job.stopped) setError(errorText(err));
    } finally {
      active.current = null;
      if (mounted.current) {
        setBusyBlockId('');
        setProgress(null);
      }
    }
  }

  function attach(source, translationText = '', targetPage = page) {
    const excerpt = (source || '').slice(0, 8000);
    const usePage = Number.isInteger(targetPage) && targetPage > 0 ? targetPage : page;
    use?.({ title: paper.title, page: usePage, excerpt, ...(translationText ? { translation: translationText.slice(0, 8000) } : {}) });
  }

  function stop() {
    const job = active.current;
    if (!job) return;
    job.stopped = true;
    if (job.request) void api.stopPaperTranslation(job.request).catch(() => {});
    setProgress(previous => previous && { ...previous, stopping: true });
  }

  async function translate(scope, source, explicitPage, maxPagesOverride) {
    if (active.current) return;
    const job = { stopped: false, request: '', scope };
    active.current = job;
    const limit = Number.isInteger(maxPagesOverride) ? maxPagesOverride : trPrefs.pageLimit;
    const range = scope === 'paper' ? (limit > 0 ? Math.min(total, limit) : total) : 1;
    const first = scope === 'paper' ? 1 : (explicitPage || page);
    setError('');
    setProgress({ scope, done: 0, total: range });
    if (scope === 'selection') setResult({ page: first, source, text: '' });
    try {
      for (let offset = 0; offset < range && !job.stopped; offset++) {
        const target = first + offset;
        job.request = crypto.randomUUID();
        const text = await api.translatePaper({
          id: paper.id,
          page: target,
          selection: source,
          request: job.request,
          skipReferences: trPrefs.skipReferences,
          autoRetry: trPrefs.autoRetry,
        });
        if (!mounted.current || job.stopped) break;
        if (scope === 'selection') {
          if (!text) throw new Error('该选区暂时无法翻译。');
          setResult(previous => previous?.page === target && previous.source === source ? { ...previous, text } : previous);
        } else if (text) {
          setTranslationsMap(prev => ({ ...prev, [target]: text }));
          if (target === currentPageNumber.current) setSaved({ page: target, text });
        }
        setProgress({ scope, done: offset + 1, total: range });
      }
      await refreshTranslationMeta();
    } catch (err) {
      await refreshTranslationMeta();
      if (mounted.current && !job.stopped) setError(errorText(err));
    } finally {
      active.current = null;
      if (mounted.current) setProgress(null);
    }
  }

  async function reloadAnnotations() {
    const rows = await api.listAnnotations(paper.id);
    setAnnotations(rows);
  }

  async function createAnnotation(kind, payload = {}) {
    const quote = payload.quote || '';
    if (!quote && kind !== 'bookmark') return;
    try {
      const row = await api.saveAnnotation({
        paperId: paper.id, kind, page: payload.page || page, quote,
        prefix: payload.prefix || '', suffix: payload.suffix || '', rects: payload.rects || [],
        color: payload.color || colors[kind] || '',
        target: payload.target === 'translation' ? 'translation' : 'source',
      });
      await reloadAnnotations();
      setActiveAnnotation(row.id);
      if (kind !== 'bookmark') {
        setDeckTab('annotations');
        setDeckOpen(true);
        if (kind === 'note' || kind === 'question') setEditingAnnotation(row.id);
      }
    } catch (err) { setError(errorText(err)); }
  }

  async function saveAnnotation(row) {
    const savedRow = await api.saveAnnotation(row);
    await reloadAnnotations();
    return savedRow;
  }

  async function removeAnnotation(id) {
    await api.removeAnnotation(id);
    await reloadAnnotations();
    if (activeAnnotation === id) setActiveAnnotation('');
  }

  const scrollMarkTimer = useRef(null);
  const copyParaTimer = useRef(null);
  useEffect(() => () => {
    clearTimeout(scrollMarkTimer.current);
    clearTimeout(copyParaTimer.current);
  }, []);

  function openAnnotation(annotation) {
    if (annotation.target === 'translation' && readingView === 'original') {
      switchReadingView('parallel');
    }
    go(annotation.page, annotation.id);
    if (annotation.target === 'translation') {
      clearTimeout(scrollMarkTimer.current);
      scrollMarkTimer.current = setTimeout(() => {
        translationPane.current?.querySelector(`.trans-annotation-mark[data-id="${CSS.escape(annotation.id)}"]`)
          ?.scrollIntoView({ behavior: 'smooth', block: 'center' });
      }, 150);
    }
  }

  async function defineTerm(text, targetPage = page) {
    if (!text?.trim()) return;
    const usePage = Number.isInteger(targetPage) && targetPage > 0 ? targetPage : page;
    setError('');
    try {
      await api.defineGlossary({ paperId: paper.id, page: usePage, term: text.trim().slice(0, 80) });
      setGlossaryVersion(previous => previous + 1);
      setGlossaryFocus(previous => previous + 1);
      setDeckTab('understand');
      setDeckOpen(true);
    } catch (err) { setError(errorText(err)); }
  }

  const translation = {
    saved, result, progress, onTranslate: translate, onStop: stop, onAttach: attach,
    currentText: currentPage?.text || '',
  };
  const pickedTranslation = result?.page === page ? result : null;
  const pageTranslation = saved?.page === page ? saved.text : '';

  function cycleDockPosition() {
    const next = dockMode === 'right' ? 'bottom' : 'right';
    setDockMode(next);
    safeSet('sparkseed:desk-dock-mode', next);
    setDeckOpen(true);
  }

  useEffect(() => {
    setReadStatus(paper.read_status || 'unread');
    setFavorite(Boolean(paper.favorite));
  }, [paper.id, paper.read_status, paper.favorite]);

  function switchReadingView(id) {
    setReadingView(id);
    if (!forceOriginal) safeSet('sparkseed:paper-reading-view', id);
    if (id === 'parallel' && dockMode === 'right' && (readerRef.current?.clientWidth || window.innerWidth) < 1680) {
      setDeckOpen(false);
    }
  }

  function toggleSyncScroll(next) {
    setSyncScroll(next);
    safeSet('sparkseed:bilingual-sync-scroll', String(next));
  }

  function changePaperTone(tone) {
    setPaperTone(tone);
    safeSet('sparkseed:pdf-paper-tone', tone);
  }

  async function togglePageBookmark() {
    const existing = annotations.find(a => a.page === page && a.kind === 'bookmark');
    if (existing) {
      try { await removeAnnotation(existing.id); }
      catch (err) { setError(errorText(err)); }
    } else {
      await createAnnotation('bookmark');
    }
  }

  useEffect(() => {
    function onPointerDown(event) {
      if (moreMenuRef.current?.open && !moreMenuRef.current.contains(event.target)) {
        moreMenuRef.current.open = false;
      }
    }
    window.addEventListener('pointerdown', onPointerDown);
    return () => window.removeEventListener('pointerdown', onPointerDown);
  }, []);

  useEffect(() => {
    function onKeyDown(event) {
      const tag = event.target?.tagName;
      const inInput = tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || event.target?.isContentEditable;
      if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 'f') {
        event.preventDefault();
        setLeftCollapsed(false);
        setOutlineTab('search');
        setOutlineOpen(true);
        return;
      }
      if ((event.ctrlKey || event.metaKey) && ['=', '+', '-', '0'].includes(event.key)) {
        event.preventDefault();
        if (event.key === '0') setZoom(1);
        else if (event.key === '-') setZoom(z => Math.max(0.5, +(z - 0.25).toFixed(2)));
        else setZoom(z => Math.min(3, +(z + 0.25).toFixed(2)));
        return;
      }
      if (event.key === 'Escape') {
        if (excerptDraft) { setExcerptDraft(null); return; }
        if (moreMenuRef.current?.open) { moreMenuRef.current.open = false; return; }
        if (outlineOpen && !outlinePinned) { setOutlineOpen(false); return; }
        if (selection) { setSelection(null); return; }
      }
      if (inInput) return;
      if ((event.key === 'ArrowLeft' || event.key === 'PageUp') && page > 1) { event.preventDefault(); go(page - 1); }
      else if ((event.key === 'ArrowRight' || event.key === 'PageDown') && page < total) { event.preventDefault(); go(page + 1); }
      else if (event.key === 'b' && !event.ctrlKey && !event.metaKey) { event.preventDefault(); void togglePageBookmark(); }
      else if (event.key === 't' && !event.ctrlKey && !event.metaKey) {
        event.preventDefault();
        const order = ['original', 'parallel', 'reflow', 'translated'];
        switchReadingView(order[(order.indexOf(readingView) + 1) % order.length]);
      } else if (event.key === '[' && !event.ctrlKey && !event.metaKey) {
        event.preventDefault();
        toggleLeftCollapsed();
      } else if (event.key === ']' && !event.ctrlKey && !event.metaKey) {
        event.preventDefault();
        setDeckOpenPersisted(v => !v);
      } else if (event.key === 'e' && !event.ctrlKey && !event.metaKey && !excerptDraft) {
        const live = window.getSelection();
        const liveQuote = live?.toString().trim() || '';
        const anchorNode = live?.anchorNode;
        const anchorEl = anchorNode?.nodeType === 1 ? anchorNode : anchorNode?.parentElement;
        const quote = selection?.quote || liveQuote;
        if (quote) {
          event.preventDefault();
          openExcerpt({
            page: selection?.page || page,
            quote,
            fromTranslation: Boolean(anchorEl?.closest?.('.desk-translation-text, .reader-article-stream')),
          });
          return;
        }
        const blocks = (blocksByPage[page] || []).filter(block => block.kind !== 'figure' && block.text?.trim());
        const target = activeBlock?.text ? activeBlock : blocks[0];
        if (!target) return;
        event.preventDefault();
        openExcerpt({ page: target.page || page, quote: target.text, block: target });
      }
    }
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [page, total, readingView, outlineOpen, outlinePinned, selection, annotations, leftCollapsed, deckOpen, excerptDraft, activeBlock, blocksByPage, excerpts]);

  async function cycleReadStatus() {
    const prev = readStatus;
    const next = (readStatusMeta[readStatus] || readStatusMeta.unread).next;
    setReadStatus(next);
    try { await api.setPaperReadStatus?.(paper.id, next); }
    catch (err) {
      setReadStatus(prev);
      setError(errorText(err));
    }
  }

  async function toggleFavorite() {
    const prev = favorite;
    const next = !favorite;
    setFavorite(next);
    try { await api.setPaperFavorite?.(paper.id, next); }
    catch (err) {
      setFavorite(prev);
      setError(errorText(err));
    }
  }

  function toggleOutlinePin() {
    const next = !outlinePinned;
    setOutlinePinned(next);
    if (next) setOutlineOpen(true);
    safeSet('sparkseed:desk-outline-pinned', String(next));
  }

  function changeTranslationFont(delta) {
    const next = Math.max(12, Math.min(22, translationFont + delta));
    setTranslationFont(next);
    safeSet('sparkseed:desk-trans-font', String(next));
  }

  async function copyParagraph(text, key) {
    if (!text) return;
    try {
      await navigator.clipboard.writeText(text);
      setCopiedPara(key);
      clearTimeout(copyParaTimer.current);
      copyParaTimer.current = setTimeout(() => setCopiedPara(''), 1400);
    } catch { /* ignore */ }
  }

  function translationsForPage(pageNumber) {
    const saved = { ...(blockTranslations[pageNumber] || {}) };
    const legacy = alignLegacyTranslationToBlocks(translationsMap[pageNumber] || '', blocksByPage[pageNumber] || []);
    for (const [id, text] of Object.entries(legacy)) {
      if (!saved[id]?.text && text) saved[id] = { text };
    }
    return saved;
  }

  function openExcerpt(payload = {}) {
    const targetPage = Number.isInteger(payload.page) && payload.page > 0 ? payload.page : page;
    const quote = payload.quote || payload.block?.text || '';
    const selectionTranslation = result?.page === targetPage && result?.source && quote && result.source === quote ? result.text : '';
    const paired = pairReadingExcerpt({
      quote,
      page: targetPage,
      fromTranslation: Boolean(payload.fromTranslation),
      blocks: blocksByPage[targetPage] || [],
      translations: translationsForPage(targetPage),
      activeBlock: payload.block || activeBlock,
      selectionTranslation,
    });
    if (!paired.source && !paired.translation) return;
    const existing = findMatchingExcerpt(excerpts, paired);
    setExcerptError('');
    setExcerptDraft({
      ...paired,
      role: payload.role || existing?.role || 'claim',
      judgment: payload.judgment ?? existing?.judgment ?? '',
      editingId: existing?.id || '',
      translation: existing?.translationScope === 'selection' ? existing.translation : paired.translation,
      translationScope: existing?.translationScope === 'selection' ? 'selection' : paired.translationScope,
      partial: existing?.translationScope === 'selection' ? false : paired.partial,
    });
    if (paired.partial && paired.source && existing?.translationScope !== 'selection') {
      void translateExcerpt(paired.source, paired.page);
    }
  }

  function pinExcerpt(source = excerptDraft) {
    const next = normalizeExcerpt({ ...source, id: source?.id || 'pin', role: source?.role || 'claim' });
    if (!next) return;
    setPin(next);
    safeSet('sparkseed:paper-pin:' + paper.id, JSON.stringify(next));
  }

  function clearPin() {
    setPin(null);
    safeRemove('sparkseed:paper-pin:' + paper.id);
  }

  async function flushPaperNote() {
    let pending;
    window.dispatchEvent(new CustomEvent('sparkseed:paper-note-flush', {
      detail: {
        paperId: paper.id,
        wait(promise) { pending = Promise.resolve(promise); },
      },
    }));
    await pending;
  }

  function reloadPaperNote() {
    window.dispatchEvent(new CustomEvent('sparkseed:paper-note-reload', { detail: { paperId: paper.id } }));
  }

  async function translateExcerpt(source = excerptDraft?.source, targetPage = excerptDraft?.page) {
    if (!source) return;
    const seq = ++excerptTranslateSeq.current;
    setExcerptBusy(true);
    setExcerptError('');
    try {
      const text = await api.translatePaper({
        id: paper.id, page: targetPage, selection: source, request: crypto.randomUUID(),
      });
      if (seq !== excerptTranslateSeq.current) return;
      if (!text) throw new Error('这一句暂时无法翻译。');
      setExcerptDraft(prev => prev && prev.source === source
        ? { ...prev, translation: text, translationScope: 'selection', partial: false }
        : prev);
    } catch (err) {
      if (seq === excerptTranslateSeq.current) setExcerptError(errorText(err));
    } finally {
      if (seq === excerptTranslateSeq.current) setExcerptBusy(false);
    }
  }

  function rememberExcerpts(rows) {
    const next = rows.slice(-40);
    setExcerpts(next);
    safeSet('sparkseed:paper-excerpts:' + paper.id, JSON.stringify(next));
  }

  async function saveExcerpt() {
    const previous = excerptDraft?.editingId
      ? excerpts.find(row => row.id === excerptDraft.editingId)
      : findMatchingExcerpt(excerpts, excerptDraft);
    const excerpt = normalizeExcerpt({
      ...excerptDraft,
      id: previous?.id || crypto.randomUUID(),
      createdAt: previous?.createdAt || new Date().toISOString(),
    });
    if (!excerpt) { setExcerptError('先选一段原文或译文。'); return; }
    const stored = { ...excerpt, partial: Boolean(excerptDraft.partial) };
    setExcerptBusy(true);
    setExcerptError('');
    try {
      await flushPaperNote();
      const existing = await api.getPaperNote(paper.id);
      const next = previous
        ? replaceExcerptInNote(existing?.text || '', existing?.html || '', previous, stored)
        : insertExcerptIntoNote(existing?.text || '', existing?.html || '', stored);
      await api.savePaperNote(paper.id, next);
      reloadPaperNote();
      rememberExcerpts(previous ? excerpts.map(row => row.id === previous.id ? stored : row) : [...excerpts, stored]);
      setExcerptDraft(null);
      setDeckTab('annotations');
      setAnnotationTab('note');
      setDeckOpenPersisted(true);
      queueMicrotask(() => document.querySelector('.desk-deck-body .paper-note-editor')?.scrollIntoView({ block: 'nearest' }));
    } catch (err) { setExcerptError(errorText(err)); }
    finally { setExcerptBusy(false); }
  }

  function openSavedExcerpt(item) {
    go(item.page);
    const blocks = blocksByPage[item.page] || [];
    const block = blocks.find(entry => entry.id === item.blockId)
      || blocks.find(entry => item.source && entry.text && (entry.text.includes(item.source) || item.source.includes(entry.text)));
    if (block) setActiveBlock(block);
  }

  function editExcerpt(item) {
    go(item.page);
    setExcerptError('');
    setExcerptDraft({ ...item, editingId: item.id });
  }

  async function removeExcerpt(item) {
    try {
      await flushPaperNote();
      const existing = await api.getPaperNote(paper.id);
      const next = removeExcerptFromNote(existing?.text || '', existing?.html || '', item);
      await api.savePaperNote(paper.id, next);
      reloadPaperNote();
      rememberExcerpts(excerpts.filter(row => row.id !== item.id));
      if (excerptDraft?.editingId === item.id) setExcerptDraft(null);
      if (pin && excerptIdentity(pin) === excerptIdentity(item)) clearPin();
    } catch (err) { setError(errorText(err)); }
  }

  async function appendToPaperNote(text, key = 'note-' + page, targetPage = page) {
    if (!text?.trim()) return;
    const excerptPage = Number.isInteger(targetPage) && targetPage > 0 ? targetPage : page;
    try {
      const existing = await api.getPaperNote(paper.id);
      const rawText = (existing?.text || '').trim();
      const snippet = text.trim();
      const block = `> 第 ${excerptPage} 页摘录\n${snippet}`;
      const nextText = rawText ? `${rawText}\n\n${block}` : block;
      const escape = value => value.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
      const htmlBlock = `<blockquote><p><strong>第 ${excerptPage} 页摘录</strong><br/>${escape(snippet).replace(/\n/g, '<br/>')}</p></blockquote>`;
      await api.savePaperNote(paper.id, { text: nextText, html: (existing?.html || '') + htmlBlock });
      setCopiedPara(key);
      clearTimeout(copyParaTimer.current);
      copyParaTimer.current = setTimeout(() => setCopiedPara(''), 1600);
    } catch (err) { setError(errorText(err)); }
  }

  const progressPct = total > 0 ? Math.round((page / total) * 100) : 0;
  const pageBookmarked = useMemo(() => annotations.some(a => a.page === page && a.kind === 'bookmark'), [annotations, page]);
  const sortedMarks = useMemo(() => [...annotations].sort((a, b) => a.page - b.page), [annotations]);
  const clearPickedTranslation = useCallback(() => setResult(null), []);
  const handleJumpPage = useCallback(targetPage => go(targetPage, '', true), [total]);

  return <article className="paper-reader reader-workspace desk-reader" ref={readerRef}
    data-dock={deckOpen ? dockMode : 'closed'}
    data-left-collapsed={leftCollapsed ? 'true' : undefined}
    data-paper-tone={paperTone}
    data-excerpt-open={excerptDraft ? 'true' : undefined}
    data-outline-pinned={!leftCollapsed && outlineOpen && outlinePinned ? 'true' : undefined}
    style={{ '--desk-deck-width': deckWidth ? deckWidth + 'px' : 'clamp(320px, 39%, 440px)', '--desk-trans-font': translationFont + 'px' }}>
    <header className="desk-bar">
      <button className="quiet desk-back icon-label" type="button" onClick={back}><Icon name="back" /><span>{backLabel}</span></button>

      <div className="desk-title">
        <h1 title={paper.title}>{paper.title}</h1>
        <p>{[paper.venue, paper.year, (readStatusMeta[readStatus] || readStatusMeta.unread).label].filter(Boolean).join(' · ') || paper.author}</p>
      </div>

      <MotionSwitch className="desk-reading-views segmented-pills" role="group" aria-label="阅读显示模式">
        {[['original', '原文'], ['parallel', '双语对照'], ['reflow', '逐段重排'], ['translated', '纯译文']].map(([id, label]) =>
          <button key={id} type="button" aria-pressed={readingView === id} onClick={() => switchReadingView(id)}>{label}</button>)}
      </MotionSwitch>

      <div className="desk-metrics-group">
        {total > 0 && <span className="desk-page-pill" title="当前页码">P.{page}/{total}</span>}
        <div className="desk-zoom" role="group" aria-label="缩放控制">
          <button type="button" className="quiet" aria-label="缩小" disabled={zoom <= .5} onClick={() => setZoom(Math.max(.5, +(zoom - .25).toFixed(2)))}><Icon name="minus" /></button>
          <button type="button" className="quiet desk-zoom-readout" title="适应宽度 (Ctrl+0)" onClick={() => setZoom(1)}>{zoom === 1 ? '适宽' : Math.round(zoom * 100) + '%'}</button>
          <button type="button" className="quiet" aria-label="放大" disabled={zoom >= 3} onClick={() => setZoom(Math.min(3, +(zoom + .25).toFixed(2)))}><Icon name="plus" /></button>
        </div>
      </div>

      <div className="desk-bar-actions">
        <button type="button" className="quiet icon-only-btn" aria-pressed={!leftCollapsed}
          title={leftCollapsed ? '展开左侧目录栏 ([)' : '收起左侧目录栏 ([)'}
          aria-label={leftCollapsed ? '展开左侧目录栏' : '收起左侧目录栏'}
          onClick={toggleLeftCollapsed}>
          <Icon name="sidebar" />
        </button>
        <button type="button" className="quiet icon-only-btn" aria-pressed={leftCollapsed && !deckOpen}
          title={leftCollapsed && !deckOpen ? '退出沉浸阅读' : '收起两侧栏进入沉浸阅读'}
          aria-label={leftCollapsed && !deckOpen ? '退出沉浸阅读' : '沉浸阅读'}
          onClick={toggleImmersiveReading}>
          <Icon name="focus" />
        </button>
        <button type="button" className="quiet icon-label desk-panel-toggle" aria-pressed={deckOpen}
          title={deckOpen ? '收起右侧研读台 (])' : '展开右侧研读台 (])'} onClick={() => setDeckOpenPersisted(v => !v)}>
          <Icon name="split" /><span>研读台</span>
        </button>
        {use && <button type="button" className="primary desk-attach icon-label" disabled={!pdf}
          onClick={() => attach(selection?.quote || currentPage?.text, readingView !== 'original' ? (pickedTranslation?.text || pageTranslation) : '')}>
          <Icon name="excerpt" /><span>带入讨论</span>
        </button>}
        <details className="desk-more-menu" ref={moreMenuRef}>
          <summary className="quiet icon-only-btn" aria-label="阅读选项与更多" title="阅读状态、收藏与护眼纸色">
            <Icon name="sliders" />
          </summary>
          <div className="desk-more-popover">
            <div className="desk-more-row">
              <span>阅读状态</span>
              <button type="button" className="quiet desk-read-status" data-status={readStatus}
                onClick={() => void cycleReadStatus()}>
                {(readStatusMeta[readStatus] || readStatusMeta.unread).label} <Icon name="refresh" />
              </button>
            </div>
            <div className="desk-more-row">
              <span>护眼纸色</span>
              <MotionSwitch className="segmented-pills" role="group" aria-label="PDF 纸色">
                {[['original', '原纸'], ['warm', '暖纸'], ['dark', '暗夜']].map(([id, label]) =>
                  <button key={id} type="button" aria-pressed={paperTone === id}
                    onClick={() => changePaperTone(id)}>{label}</button>)}
              </MotionSwitch>
            </div>
            <button type="button" className="quiet icon-label" aria-pressed={favorite}
              onClick={() => void toggleFavorite()}>
              <Icon name="star" />{favorite ? '取消星标收藏' : '加入星标收藏'}
            </button>
            <button type="button" className="quiet icon-label"
              onClick={() => { if (moreMenuRef.current) moreMenuRef.current.open = false; void api.openPaper(paper.id).catch(err => setError(errorText(err))); }}>
              <Icon name="external" />用系统阅读器打开 PDF
            </button>
          </div>
        </details>
      </div>
    </header>
    <div className="desk-progress-rail" aria-hidden="true">
      <div className="desk-progress-fill" style={{ width: `${progressPct}%` }} />
    </div>

    <DeskPinBar pin={pin} onJump={() => go(pin.page)} onClear={clearPin} />

    {(loadError || error || paper.status === 'failed') && <div className="desk-error">
      <p role="alert">{loadError || error || paper.error}</p>
      {paper.status === 'failed' && <button type="button" onClick={() => void api.retryPaper(paper.id).catch(err => setError(errorText(err)))}>重新解析</button>}
    </div>}

    <div className="desk-main-split">
      {((!leftCollapsed && outlineOpen) || deckOpen) && (
        <button
          type="button"
          className="desk-mobile-backdrop"
          aria-label="关闭侧边或底部面板"
          onClick={() => {
            setOutlineOpen(false);
            setLeftCollapsed(true);
            setDeckOpen(false);
          }}
        />
      )}
      <div className="desk-stage">
        {leftCollapsed ? (
          <button type="button" className="desk-edge-restore desk-edge-left"
            title="展开左侧目录、标注与搜索栏 ([)" aria-label="展开左侧目录栏"
            onClick={toggleLeftCollapsed}>
            <Icon name="sidebar" />
            <span>目录</span>
          </button>
        ) : <aside className="desk-ribbon" aria-label="阅读导航">
          <button type="button" aria-pressed={outlineOpen && outlineTab === 'outline'} title="文档目录"
            onClick={() => { setOutlineTab('outline'); setOutlineOpen(!(outlineOpen && outlineTab === 'outline')); }}>
            <Icon name="list" /><span>目录</span>
          </button>
          <button type="button" aria-pressed={outlineOpen && outlineTab === 'marks'} title="书签与标注索引"
            onClick={() => { setOutlineTab('marks'); setOutlineOpen(!(outlineOpen && outlineTab === 'marks')); }}>
            <Icon name="location" /><span>标注{annotations.length > 0 ? ` ${annotations.length}` : ''}</span>
          </button>
          <button type="button" aria-pressed={outlineOpen && outlineTab === 'search'} title="正文搜索 (Ctrl+F)"
            onClick={() => { setOutlineTab('search'); setOutlineOpen(!(outlineOpen && outlineTab === 'search')); }}>
            <Icon name="search" /><span>搜索</span>
          </button>
          <button type="button" className="desk-ribbon-collapse" title="收起导航" aria-label="收起导航"
            onClick={toggleLeftCollapsed}>
            <Icon name="back" />
          </button>
        </aside>}

        {!leftCollapsed && outlineOpen && <aside className="desk-outline" data-pinned={outlinePinned || undefined} aria-label="文档导航">
          <div className="desk-outline-head">
            <MotionSwitch className="desk-subtabs segmented-pills" role="group">
              <button type="button" aria-pressed={outlineTab === 'outline'} onClick={() => setOutlineTab('outline')}>目录</button>
              <button type="button" aria-pressed={outlineTab === 'marks'} onClick={() => setOutlineTab('marks')}>标注</button>
              <button type="button" aria-pressed={outlineTab === 'search'} onClick={() => setOutlineTab('search')}>搜索</button>
            </MotionSwitch>
            <div className="inline-actions">
              <button type="button" className="quiet icon-only-btn" aria-pressed={outlinePinned}
                title={outlinePinned ? '取消固定侧栏' : '固定侧栏，按 Esc 时保持展开'} aria-label="固定侧栏"
                onClick={toggleOutlinePin}>
                <Icon name="pin" />
              </button>
              <button type="button" className="quiet icon-only-btn" aria-label="关闭目录" onClick={() => { setOutlineOpen(false); setOutlinePinned(false); safeSet('sparkseed:desk-outline-pinned', 'false'); }}>
                <Icon name="close" />
              </button>
            </div>
          </div>
          {outlineTab === 'search' ? <>
            <form className="desk-search" onSubmit={async event => {
              event.preventDefault();
              try { setMatches(query.trim() ? await api.searchPaper(paper.id, query) : null); }
              catch (err) { setError(errorText(err)); }
            }}>
              <input value={query} aria-label="搜索正文" maxLength={160} placeholder="检索词"
                onChange={event => { setQuery(event.target.value); if (!event.target.value.trim()) setMatches(null); }} />
              {query && <button type="button" className="quiet" aria-label="清空搜索"
                onClick={() => { setQuery(''); setMatches(null); }}><Icon name="close" /></button>}
              <button type="submit" aria-label="查找"><Icon name="search" /></button>
            </form>
            {matches && <div className="desk-matches" aria-live="polite">
              {matches.length ? <>
                <p className="muted desk-matches-count">{matches.length} 页</p>
                {matches.map(match => <button key={match.page} type="button" onClick={() => go(match.page)}>
                  <strong>第 {match.page} 页</strong><span>{match.preview}</span>
                </button>)}
              </> : <p className="muted">无匹配</p>}
            </div>}
          </> : outlineTab === 'marks' ? (
            sortedMarks.length ? <div className="desk-marks-list">
              {sortedMarks.map(mark => <button key={mark.id} type="button" className="desk-mark-jump"
                data-active={mark.id === activeAnnotation || undefined}
                onClick={() => openAnnotation(mark)}>
                <span className="mark-jump-meta">
                  <i className="mark-dot" style={{ background: mark.color || colors[mark.kind] || 'var(--accent)' }} />
                  <strong>第 {mark.page} 页</strong>
                  <small>{annotationKindLabel[mark.kind] || mark.kind}</small>
                  {mark.target === 'translation' && <em className="mark-target-badge">译文</em>}
                </span>
                {(mark.quote || mark.note) && <span className="mark-jump-text">{mark.note || mark.quote}</span>}
              </button>)}
            </div> : <p className="muted">暂无标注</p>
          ) : (outline.length ? <PdfOutline pdf={pdf} items={outline} onPage={p => go(p, '', true)} />
            : pdf ? <p className="muted">暂无目录</p> : <p className="muted delayed-reveal">正在准备目录…</p>)}
        </aside>}

        <div ref={panesRef} className="desk-reading-panes" data-view={readingView} data-layout={translationLayout} data-translation-first={translationFirst}>
          <div className="desk-paper" hidden={readingView === 'translated' || readingView === 'reflow'}
            style={readingView === 'parallel' && translationLayout === 'side' ? { flex: `0 0 ${splitRatio}%` } : undefined}>
            {!pdf && !loadError && <p className="muted pdf-loading-inline" role="status">正在渲染 PDF 原文…</p>}
            <PdfPage pdf={pdf} page={page} jumpSeq={jumpSeq} zoom={zoom} onZoomChange={setZoom} annotations={annotations} activeAnnotation={activeAnnotation} evidenceLink={evidenceLink}
              syncBlock={activeBlock}
              onPageBlocks={handlePageBlocks}
              onBlockClick={blk => {
                setActiveBlock(blk);
                const target = translationPane.current?.querySelector(`.reader-block[data-block-id="${CSS.escape(blk.id)}"]`);
                if (target) target.scrollIntoView({ behavior: 'smooth', block: 'center' });
              }}
              onPageChange={handleScrollPageChange}
              onSelect={setSelection} onCreate={createAnnotation} onAnnotationClick={openAnnotation}
              onDefineTerm={(text, targetPage) => void defineTerm(text, targetPage)}
              onTranslate={(text, targetPage) => { if (readingView === 'original') switchReadingView('parallel'); void translate('selection', text, targetPage); }}
              onExcerpt={anchor => openExcerpt({ page: anchor.page, quote: anchor.quote })}
              onAttach={use ? (text, targetPage) => attach(text, '', targetPage) : undefined}
              onBindEvidence={evidenceClaim ? setEvidenceSelection : undefined} />
            {evidenceClaim && !evidenceSelection && <p className="evidence-reader-hint">绑定证据</p>}
            {evidenceClaim && evidenceSelection && <EvidenceConfirmation claim={evidenceClaim} paper={paper}
              selection={evidenceSelection} cancel={() => setEvidenceSelection(null)} save={saveEvidence} />}
            <div className="desk-bottom-pill" role="toolbar" aria-label="快捷翻页与书签">
              {jumpBackPage > 0 && jumpBackPage !== page && (
                <>
                  <button type="button" className="quiet reader-return-jump" onClick={() => {
                    const ret = jumpBackPage;
                    setJumpBackPage(0);
                    go(ret);
                  }}>← 返回 P.{jumpBackPage}</button>
                  <span className="pill-divider" aria-hidden="true" />
                </>
              )}
              <button type="button" className="quiet" disabled={page <= 1} onClick={() => go(page - 1)} title="上一页 (←)">
                <Icon name="back" />
              </button>
              <label className="pill-page-jump">
                <span className="visually-hidden">跳转页码</span>
                <select aria-label="PDF 页码" value={page} onChange={event => go(Number(event.target.value), '', true)}>
                  {Array.from({ length: total || 1 }, (_, index) => <option key={index} value={index + 1}>P.{index + 1}</option>)}
                </select>
                <span>/ {total || '–'} · {progressPct}%</span>
              </label>
              <button type="button" className="quiet" disabled={page >= total} onClick={() => go(page + 1)} title="下一页 (→)">
                <Icon name="forward" />
              </button>
              <span className="pill-divider" aria-hidden="true" />
              <button type="button" className="quiet icon-label" aria-pressed={pageBookmarked}
                onClick={() => void togglePageBookmark()} title={pageBookmarked ? '移除本页书签 (B)' : '为当前页添加书签 (B)'}>
                <Icon name="location" /><span>{pageBookmarked ? '已加书签' : '书签'}</span>
              </button>
            </div>
          </div>

          {readingView === 'parallel' && translationLayout === 'side' && (
            <div className="desk-bilingual-resizer" role="separator" aria-orientation="vertical" aria-label="拖动调节原文与译文比例"
              onPointerDown={e => {
                if (e.button !== 0 || !panesRef.current) return;
                splitDrag.current = { id: e.pointerId, rect: panesRef.current.getBoundingClientRect(), value: splitRatio };
                e.currentTarget.setPointerCapture(e.pointerId);
              }}
              onPointerMove={e => {
                if (splitDrag.current?.id !== e.pointerId) return;
                const { left, width } = splitDrag.current.rect;
                if (!width) return;
                const rawPct = ((e.clientX - left) / width) * 100;
                const pct = Math.max(28, Math.min(72, Math.round(translationFirst ? 100 - rawPct : rawPct)));
                if (pct === splitDrag.current.value) return;
                splitDrag.current.value = pct;
                setSplitRatio(pct);
              }}
              onPointerUp={e => {
                if (splitDrag.current?.id !== e.pointerId) return;
                const finalRatio = splitDrag.current.value;
                splitDrag.current = null;
                safeSet('sparkseed:bilingual-split-ratio', String(finalRatio));
              }}
              onPointerCancel={e => { if (splitDrag.current?.id === e.pointerId) splitDrag.current = null; }}
              onLostPointerCapture={e => { if (splitDrag.current?.id === e.pointerId) splitDrag.current = null; }} />
          )}

          {readingView !== 'original' && (
            <BilingualReader
              paneRef={translationPane}
              page={page}
              total={total}
              readingView={readingView}
              translationLayout={translationLayout}
              setTranslationLayout={setTranslationLayout}
              translationFirst={translationFirst}
              setTranslationFirst={setTranslationFirst}
              translationFont={translationFont}
              changeTranslationFont={changeTranslationFont}
              syncScroll={syncScroll}
              setSyncScroll={toggleSyncScroll}
              blocksByPage={blocksByPage}
              blockTranslations={blockTranslations}
              translationsMap={translationsMap}
              pickedTranslation={pickedTranslation}
              clearPickedTranslation={clearPickedTranslation}
              progress={progress}
              busyBlockId={busyBlockId}
              activeBlock={activeBlock}
              onHoverBlock={setActiveBlock}
              onTranslatePageBlocks={(p, force) => void translatePageBlocks(p, force === true)}
              onRetranslateBlock={(p, blk, force) => void translateBlock(p, blk, force)}
              onTranslatePaper={limit => void translate('paper', undefined, undefined, limit)}
              onTranslateFullIndex={limit => void translateFullAndIndex(limit)}
              onAskPaper={askPaperQa}
              onJumpPage={handleJumpPage}
              onVisiblePage={handleScrollPageChange}
              jumpSeq={jumpSeq}
              qaStatus={qaStatus}
              onRetryFailed={() => void retryFailedBlocks()}
              onExportDiagnostics={api.exportTranslationDiagnostics ? () => void exportDiagnostics() : undefined}
              failedCount={failedBlocks.length}
              translationStats={translationStats}
              translationPrefs={trPrefs}
              onUpdateTranslationPrefs={updateTrPrefs}
              onStop={stop}
              annotations={annotations}
              activeAnnotation={activeAnnotation}
              onCreateAnnotation={createAnnotation}
              onSaveAnnotation={saveAnnotation}
              onRemoveAnnotation={removeAnnotation}
              onOpenAnnotation={openAnnotation}
              onDefineTerm={(text, targetPage) => void defineTerm(text, targetPage)}
              onCopyParagraph={(text, key) => void copyParagraph(text, key)}
              copiedPara={copiedPara}
              onAppendToNote={(text, key, targetPage) => void appendToPaperNote(text, key, targetPage)}
              onExcerpt={openExcerpt}
              onAttach={use ? (text, p) => attach(text, text, p) : undefined}
              canTranslate={Boolean(currentPage?.text || ready)}
            />
          )}
        </div>
      </div>

      {deckOpen && dockMode === 'right' && <div className="desk-resizer" role="separator" aria-orientation="vertical"
        aria-label="调整右侧研读台宽度"
        onPointerDown={e => {
          if (e.button !== 0) return;
          const width = deckWidth ?? e.currentTarget.nextElementSibling.offsetWidth;
          deckDrag.current = { id: e.pointerId, x: e.clientX, initial: width, value: width };
          e.currentTarget.setPointerCapture(e.pointerId);
        }}
        onPointerMove={e => {
          if (deckDrag.current?.id !== e.pointerId) return;
          const next = Math.max(320, Math.min(560, deckDrag.current.initial + (deckDrag.current.x - e.clientX)));
          if (next === deckDrag.current.value) return;
          deckDrag.current.value = next;
          setDeckWidth(next);
        }}
        onPointerUp={e => {
          if (deckDrag.current?.id !== e.pointerId) return;
          const finalWidth = deckDrag.current.value;
          deckDrag.current = null;
          safeSet('sparkseed:desk-deck-width', String(finalWidth));
        }}
        onPointerCancel={e => { if (deckDrag.current?.id === e.pointerId) deckDrag.current = null; }}
        onLostPointerCapture={e => { if (deckDrag.current?.id === e.pointerId) deckDrag.current = null; }} />}

      <section className="desk-deck" data-open={deckOpen}>
        <div className="desk-deck-tabs">
          <MotionSwitch className="desk-deck-tablist" role="tablist" aria-label="研读台">
          {deckTabs.map(([id, label, icon]) => <button key={id} type="button" role="tab"
            aria-selected={deckTab === id} onClick={() => { setDeckTab(id); setDeckOpenPersisted(true); }}>
            <Icon name={icon} />
            <span>{label}</span>
            {id === 'annotations' && annotations.length > 0 && <small>{annotations.length}</small>}
          </button>)}
          </MotionSwitch>
          <div className="desk-deck-controls">
            {deckOpen && <button type="button" className="quiet desk-layout-btn" title="切换右侧分栏 / 底部分栏"
              onClick={cycleDockPosition}>
              {dockMode === 'right' ? '移至底部' : '移至右侧'}
            </button>}
            <button type="button" className="desk-deck-toggle" onClick={() => setDeckOpenPersisted(!deckOpen)}>
              {deckOpen ? '收起' : '展开研读台'}
              <Icon name={deckOpen ? 'close' : 'plus'} />
            </button>
          </div>
        </div>

        <div className="desk-deck-body" hidden={!deckOpen}>
          <div hidden={deckTab !== 'triage'}>
            <DeskTriage paperId={paper.id} onDecision={value => {
              if (value.decision === 'continue') { setDeckTab('understand'); setDeckOpen(true); }
            }} />
          </div>
          <div hidden={deckTab !== 'understand'}>
            <DeskUnderstand paper={paper} page={page} translation={translation}
              onGo={go} glossaryVersion={glossaryVersion} focusGlossary={glossaryFocus} onClear={() => setResult(null)} />
          </div>
          <div className="desk-annotations" hidden={deckTab !== 'annotations'}>
            <MotionSwitch className="desk-subtabs segmented-pills" role="group">
              <button type="button" aria-pressed={annotationTab === 'annotations'} onClick={() => setAnnotationTab('annotations')}>
                划线与批注 ({annotations.length})
              </button>
              <button type="button" aria-pressed={annotationTab === 'note'} onClick={() => setAnnotationTab('note')}>
                整篇读书笔记
              </button>
            </MotionSwitch>
            <div hidden={annotationTab !== 'annotations'}>
              <PaperAnnotations annotations={annotations} activeId={activeAnnotation}
                editingId={editingAnnotation} setEditingId={setEditingAnnotation} onSave={saveAnnotation}
                onRemove={removeAnnotation} onGo={(target, id) => go(target, id)} currentPage={page}
                onBookmark={() => void togglePageBookmark()}
                onAttach={use ? annotation => use({
                  title: paper.title,
                  page: annotation.page,
                  excerpt: [annotation.quote, annotation.note && `批注：${annotation.note}`].filter(Boolean).join('\n').slice(0, 8000),
                }) : undefined} />
            </div>
            <div hidden={annotationTab !== 'note'}>
              <DeskExcerptIndex excerpts={excerpts} paper={paper} onOpen={openSavedExcerpt} onPin={pinExcerpt} onEdit={editExcerpt} onRemove={item => void removeExcerpt(item)} />
              <PaperNote paperId={paper.id} annotations={annotations} />
            </div>

          </div>
          <div hidden={deckTab !== 'quiz'}>
            <DeskQuiz paperId={paper.id} onGo={go} />
          </div>
        </div>
      </section>
    </div>
    <DeskExcerptCard draft={excerptDraft} busy={excerptBusy} error={excerptError}
      onChange={patch => setExcerptDraft(prev => prev ? { ...prev, ...patch } : prev)}
      onTranslate={() => void translateExcerpt()}
      onPin={() => pinExcerpt()}
      onSave={() => void saveExcerpt()}
      onClose={() => setExcerptDraft(null)} />
  </article>;
}
