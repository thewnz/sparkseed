import { errorText, zhCompare } from './ui-utils.mjs';
import { MotionSwitch } from './ui/motion-switch.jsx';
import { paperMatcher } from './paper-query.mjs';
import { memo, Suspense, useCallback, useDeferredValue, useEffect, useMemo, useRef, useState } from 'react';
import { Icon } from './icons.jsx';
import { PaperSidebar } from './paper-sidebar.jsx';
import { PaperDetailPanel } from './paper-detail-panel.jsx';
import { PaperRating } from './paper-rating.jsx';
import { safeGet, safeSet } from './safe-storage.mjs';
import { notify } from './ui/toast.jsx';
import { Tooltip } from './ui/floating.jsx';
import { SparkDropzone, useSparkDropzone } from './ui/dropzone.jsx';
import { MetricNumber } from './ui/metric-number.jsx';
import { DateRangeFilter } from './ui/date-filter.jsx';
import { PaperDataTable } from './ui/paper-data-table.jsx';
import { PaperDndContext, DraggablePaperItem } from './ui/sortable-dnd.jsx';
import { isMobileRuntime } from './platform.mjs';
import { createNavigator, hasPageCache, preloadable, useCachedState, warmPageCache, writePageCache } from './page-cache.mjs';
import { PageSkeleton } from './ui/page-skeleton.jsx';
import './paper-library.css';

const PaperDetails = preloadable(() => import('./paper-details.jsx'));
const PaperSearch = preloadable(() => import('./paper-search.jsx').then(m => ({ default: m.PaperSearch })));
const PaperCompare = preloadable(() => import('./paper-compare.jsx').then(m => ({ default: m.PaperCompare })));
const LatexWriting = preloadable(() => import('./latex-writing.jsx').then(m => ({ default: m.LatexWriting })));
const tabViews = { search: PaperSearch, compare: PaperCompare, write: LatexWriting };
const api = window.recorder;

export function warmPage() {
  return Promise.all([
    warmPageCache('papers', () => api.listPapers()),
    warmPageCache('paper-categories', () => api.listPaperCategories()),
    warmPageCache('paper-rating-config', () => api.getPaperRatingConfig()),
    warmPageCache('paper-search-config', () => api.getPaperSearchConfig?.()),
  ]);
}

const prepareView = view => (view && !view.isReady() ? view.preload() : null);
const warmView = view => () => { void view.preload().catch(() => {}); };
const warmProps = view => {
  const warm = warmView(view);
  return { onPointerEnter: warm, onFocus: warm, onTouchStart: warm };
};
const labels = { queued: '待解析', running: '提取中', ready: '已解析', empty: '无文字层', failed: '解析失败', linked: '仅题录' };
const readLabels = { unread: '未读', reading: '在读', done: '已读' };
const nextReadState = { unread: 'reading', reading: 'done', done: 'unread' };
function escapeBibtex(value) {
  return String(value ?? '')
    .replaceAll('\\', '\\\\')
    .replaceAll('{', '\\{')
    .replaceAll('}', '\\}')
    .replaceAll('%', '\\%')
    .replaceAll('&', '\\&');
}

function inDateRange(paper, range) {
  if (!range?.from && !range?.to) return true;
  const raw = paper.imported ?? paper.created;
  if (!raw) return false;
  const ms = typeof raw === 'number' ? raw : Date.parse(raw);
  if (!Number.isFinite(ms)) return false;
  if (range.from) {
    const start = new Date(range.from);
    start.setHours(0, 0, 0, 0);
    if (ms < start.getTime()) return false;
  }
  const endBound = range.to || range.from;
  if (endBound) {
    const end = new Date(endBound);
    end.setHours(23, 59, 59, 999);
    if (ms > end.getTime()) return false;
  }
  return true;
}

function TabLoadingFallback({ label }) {
  return <PageSkeleton variant="page" label={label} />;
}

function sorted(rows, sort) {
  const direction = sort.dir === 'asc' ? 1 : -1;
  return [...rows].sort((first, second) => {
    const a = first[sort.key];
    const b = second[sort.key];
    if (a === b) return 0;
    if (a === null || a === undefined || a === '') return 1;
    if (b === null || b === undefined || b === '') return -1;
    if (typeof a === 'number' && typeof b === 'number') return (a - b) * direction;
    return zhCompare(String(a), String(b)) * direction;
  });
}

function descendantIds(categories, rootId) {
  const ids = new Set([rootId]);
  let grew = true;
  while (grew) {
    grew = false;
    for (const category of categories) {
      if (category.parentId && ids.has(category.parentId) && !ids.has(category.id)) {
        ids.add(category.id);
        grew = true;
      }
    }
  }
  return ids;
}

export function PaperLibrary({ use, close, target, evidenceClaim, saveEvidence, initialPaperId = '' }) {
  const [papers, setPapers] = useCachedState('papers', () => []);
  const [categories, setCategories] = useCachedState('paper-categories', () => []);
  const [ratingConfig, setRatingConfig] = useCachedState('paper-rating-config', () => ({ hasEasyScholar: false }));
  const [loading, setLoading] = useState(() => !hasPageCache('papers'));
  const [tab, commitTab] = useState('mine');
  const [setTab] = useState(() => createNavigator(next => prepareView(tabViews[next]), commitTab));
  const [view, setView] = useState('list'); // 'list' | 'shelf' | 'table'
  const [filter, setFilter] = useState('all');
  const [quickKind, setQuickKind] = useState('all'); // 'all' | 'pdf' | 'linked' | 'high'
  const [sidebarCollapsed, setSidebarCollapsed] = useState(() => safeGet('sparkseed:paper-side-collapsed') === 'true');
  const [detailCollapsed, setDetailCollapsed] = useState(() => safeGet('sparkseed:paper-detail-collapsed') === 'true');
  const [filtersOpen, setFiltersOpen] = useState(false);

  function toggleLibrarySidebar() {
    setSidebarCollapsed(prev => {
      const next = !prev;
      safeSet('sparkseed:paper-side-collapsed', String(next));
      return next;
    });
  }

  function toggleDetailPanel() {
    setDetailCollapsed(prev => {
      const next = !prev;
      safeSet('sparkseed:paper-detail-collapsed', String(next));
      return next;
    });
  }
  const [query, setQuery] = useState('');
  const deferredQuery = useDeferredValue(query);
  const [dateRange, setDateRange] = useState(undefined);
  const [sort, setSort] = useState({ key: 'imported', dir: 'desc' });
  const [selectedId, setSelectedId] = useState(target?.id || initialPaperId || '');
  const [reading, commitReading] = useState(target ? { id: target.id, page: target.page || 1 } : null);
  const [setReading] = useState(() => createNavigator(next => (next && typeof next === 'object' ? prepareView(PaperDetails) : null), commitReading));
  const [compareIds, setCompareIds] = useState([]);
  const [importing, setImporting] = useState(false);
  const [writingDrop, setWritingDrop] = useState(null);
  const compareIdsRef = useRef(compareIds);
  compareIdsRef.current = compareIds;
  const [notice, setNotice] = useState('');
  const [error, setError] = useState('');

  useEffect(() => {
    const idle = window.requestIdleCallback ? cb => window.requestIdleCallback(cb, { timeout: 2000 }) : cb => setTimeout(cb, 300);
    const cancel = window.cancelIdleCallback ? id => window.cancelIdleCallback(id) : clearTimeout;
    const queue = [PaperDetails, PaperSearch, PaperCompare].filter(view => !view.isReady());
    let handle;
    let timer;
    let live = true;
    const next = () => {
      const view = queue.shift();
      if (!view || !live) return;
      timer = setTimeout(() => {
        handle = idle(() => { void view.preload().catch(() => {}).then(next); });
      }, 600);
    };
    next();
    return () => { live = false; clearTimeout(timer); cancel(handle); };
  }, []);

  useEffect(() => {
    if (initialPaperId) {
      setTab('mine');
      setReading(null);
      setSelectedId(initialPaperId);
    }
  }, [initialPaperId]);

  useEffect(() => {
    if (target?.id) {
      setSelectedId(target.id);
      setReading({ id: target.id, page: target.page || 1 });
    } else if (target === null) {
      setReading(null);
    }
  }, [target?.id, target?.page, target?.link?.id]);

  const toggleCompare = useCallback(id => {
    const prev = compareIdsRef.current;
    if (prev.includes(id)) {
      setCompareIds(current => current.filter(item => item !== id));
      notify.info('已移出跨篇对比');
      return;
    }
    if (prev.length >= 4) {
      setNotice('跨篇对比最多 4 篇。');
      notify.info('跨篇对比最多 4 篇');
      return;
    }
    const nextCount = prev.length + 1;
    setCompareIds(current => (current.includes(id) || current.length >= 4 ? current : [...current, id]));
    setNotice(`已加入跨篇对比（${nextCount}/4）。`);
    notify.info(`已加入跨篇对比（${nextCount}/4）`);
  }, []);

  useEffect(() => {
    let active = true;
    let version = 0;
    async function reload() {
      const request = ++version;
      try {
        const [rows, list] = await Promise.all([api.listPapers(), api.listPaperCategories()]);
        writePageCache('papers', rows);
        writePageCache('paper-categories', list);
        if (active && request === version) { setPapers(rows); setCategories(list); }
      } catch (err) {
        if (active && request === version) setError(errorText(err));
      } finally {
        if (active && request === version) setLoading(false);
      }
    }
    const off = api.onPapersChanged(() => void reload());
    void reload();
    void api.getPaperRatingConfig().then(value => { if (active) setRatingConfig(value); }, () => {});
    return () => { active = false; off(); };
  }, []);

  const paper = papers.find(row => row.id === selectedId);
  const showDetail = Boolean(paper && !detailCollapsed);
  const readingPaper = papers.find(row => row.id === reading?.id);

  useEffect(() => {
    if (!notice) return undefined;
    const timer = setTimeout(() => setNotice(''), 4500);
    return () => clearTimeout(timer);
  }, [notice]);

  useEffect(() => {
    if (reading || tab !== 'mine') return;
    function onKeyDown(event) {
      const tag = event.target?.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || event.target?.isContentEditable) return;
      if (!event.ctrlKey && !event.metaKey && !event.altKey) {
        if (event.key === '[') { event.preventDefault(); toggleLibrarySidebar(); }
        else if (event.key === ']' && paper) { event.preventDefault(); toggleDetailPanel(); }
        else if (event.key === 'Escape' && selectedId) {
          if (document.querySelector('.paper-detail-actions button[aria-pressed="true"], .category-row[data-confirm], .library-category-settings .quiet.error')) return;
          setSelectedId('');
        }
      }
    }
    window.addEventListener('keydown', onKeyDown, true);
    return () => window.removeEventListener('keydown', onKeyDown, true);
  }, [reading, tab, paper, selectedId]);

  const progressStats = useMemo(() => {
    const stats = { done: 0, reading: 0, pdf: 0 };
    for (const row of papers) {
      if (row.read_status === 'done') stats.done++;
      else if (row.read_status === 'reading') stats.reading++;
      if (row.status !== 'linked') stats.pdf++;
    }
    return stats;
  }, [papers]);

  const visible = useMemo(() => {
    const matches = paperMatcher(deferredQuery);
    let rows = papers.filter(row => matches(row) && inDateRange(row, dateRange));
    if (filter === 'unread') rows = rows.filter(row => row.read_status === 'unread' || !row.read_status);
    else if (filter === 'reading') rows = rows.filter(row => row.read_status === 'reading');
    else if (filter === 'done') rows = rows.filter(row => row.read_status === 'done');
    else if (filter === 'starred') rows = rows.filter(row => row.favorite);
    else if (filter === 'uncat') rows = rows.filter(row => !row.categoryIds?.length);
    else if (filter.startsWith('cat:')) {
      const ids = descendantIds(categories, filter.slice(4));
      rows = rows.filter(row => row.categoryIds?.some(id => ids.has(id)));
    }
    if (quickKind === 'pdf') rows = rows.filter(row => row.status !== 'linked');
    else if (quickKind === 'linked') rows = rows.filter(row => row.status === 'linked');
    else if (quickKind === 'high') rows = rows.filter(row => (row.rating || 0) >= 4);
    return sorted(rows, sort);
  }, [papers, categories, filter, quickKind, deferredQuery, dateRange, sort]);

  const hasFilters = Boolean(query.trim() || dateRange?.from || dateRange?.to || filter !== 'all' || quickKind !== 'all');
  function resetFilters() {
    setQuery('');
    setQuickKind('all');
    setDateRange(undefined);
    chooseFilter('all');
  }

  function changeSort(key) {
    setSort(previous => previous.key === key
      ? { key, dir: previous.dir === 'asc' ? 'desc' : 'asc' }
      : { key, dir: ['title', 'venue'].includes(key) ? 'asc' : 'desc' });
  }

  function chooseFilter(next) {
    setFilter(next);
    setSelectedId('');
    setFiltersOpen(false);
  }

  const selectPaper = useCallback(id => {
    setSelectedId(current => (current === id ? '' : id));
  }, []);

  const openReading = useCallback(id => {
    setReading({ id, page: 1 });
  }, []);

  const rate = useCallback((id, value) => {
    let prev = null;
    setPapers(previous => previous.map(row => {
      if (row.id !== id) return row;
      prev = row.rating ?? null;
      return { ...row, rating: value };
    }));
    void api.setPaperRating(id, value).catch(err => {
      setPapers(previous => previous.map(row => row.id === id ? { ...row, rating: prev } : row));
      setError(errorText(err));
    });
  }, []);

  const favorite = useCallback((id, value) => {
    let prev = 0;
    setPapers(previous => previous.map(row => {
      if (row.id !== id) return row;
      prev = row.favorite ?? 0;
      return { ...row, favorite: value ? 1 : 0 };
    }));
    void api.setPaperFavorite(id, value).catch(err => {
      setPapers(previous => previous.map(row => row.id === id ? { ...row, favorite: prev } : row));
      setError(errorText(err));
    });
  }, []);

  const readStatus = useCallback((id, value) => {
    let prev = 'unread';
    setPapers(previous => previous.map(row => {
      if (row.id !== id) return row;
      prev = row.read_status || 'unread';
      return { ...row, read_status: value };
    }));
    void api.setPaperReadStatus(id, value).catch(err => {
      setPapers(previous => previous.map(row => row.id === id ? { ...row, read_status: prev } : row));
      setError(errorText(err));
    });
  }, []);

  async function removePaper(id) {
    setError('');
    try {
      await api.removePaper(id);
      setPapers(previous => previous.filter(row => row.id !== id));
      setCompareIds(previous => previous.filter(item => item !== id));
      setSelectedId(previous => previous === id ? '' : previous);
      setReading(previous => previous?.id === id ? null : previous);
      setNotice('已移除文献。');
      notify.success('已移除文献');
    } catch (err) {
      const msg = errorText(err);
      setError(msg);
      notify.error(msg || '移除文献失败');
      throw err;
    }
  }

  async function assign(paperId, categoryId, value) {
    try {
      await api.assignPaperCategory(paperId, categoryId, value);
      setPapers(previous => previous.map(row => {
        if (row.id !== paperId) return row;
        const ids = new Set(row.categoryIds || []);
        if (value) ids.add(categoryId); else ids.delete(categoryId);
        return { ...row, categoryIds: [...ids] };
      }));
    } catch (err) {
      const msg = errorText(err);
      setError(msg);
      notify.error(msg || '分类归属更新失败');
    }
  }

  async function handleDropPaperToCategory(paperId, categoryId) {
    const category = categories.find(item => item.id === categoryId);
    await assign(paperId, categoryId, true);
    if (category) notify.success(`已归入「${category.name}」`);
  }

  async function saveCategory(input) {
    const list = await api.savePaperCategory(input);
    setCategories(list);
    return list;
  }

  async function removeCategory(id) {
    const removedIds = descendantIds(categories, id);
    const list = await api.removePaperCategory(id);
    setCategories(list);
    setFilter(previous => previous.startsWith('cat:') && removedIds.has(previous.slice(4)) ? 'all' : previous);
    setPapers(previous => previous.map(row => ({
      ...row,
      categoryIds: (row.categoryIds || []).filter(item => !removedIds.has(item)),
    })));
  }

  async function applySuggestions(paperId, names) {
    let list = categories;
    try {
      for (const name of names) {
        const cleanName = String(name || '').trim();
        if (!cleanName) continue;
        if (!list.some(row => row.name.toLowerCase() === cleanName.toLowerCase())) {
          list = await api.savePaperCategory({ name: cleanName });
        }
      }
      for (const name of names) {
        const cleanName = String(name || '').trim();
        const category = list.find(row => row.name.toLowerCase() === cleanName.toLowerCase());
        if (category) await api.assignPaperCategory(paperId, category.id, true);
      }
    } finally {
      try {
        const [freshCats, freshPapers] = await Promise.all([api.listPaperCategories(), api.listPapers()]);
        setCategories(freshCats);
        setPapers(freshPapers);
      } catch {}
    }
  }

  async function journal(id, refresh) {
    const value = await api.getJournalRating(id, refresh);
    setPapers(previous => previous.map(row => row.id === id ? {
      ...row,
      journal_rating: JSON.stringify(value),
      journal_rating_at: value.fetchedAt,
    } : row));
    return value;
  }

  async function saveRatingConfig(input) {
    await api.savePaperRatingConfig(input);
    setRatingConfig(await api.getPaperRatingConfig());
  }

  const mobilePdfInputRef = useRef(null);

  async function importFiles(pathsOrFiles) {
    setImporting(true);
    setNotice('');
    setError('');
    try {
      const mobile = isMobileRuntime();
      if (mobile && !pathsOrFiles) {
        setImporting(false);
        mobilePdfInputRef.current?.click();
        return;
      }
      const report = mobile && api.importPaperFiles
        ? await api.importPaperFiles(pathsOrFiles)
        : await api.importPapers(pathsOrFiles);
      if (report.added || report.duplicates) {
        const msg = [
          report.added > 0 && '已导入 ' + report.added + ' 份 PDF',
          report.duplicates > 0 && '跳过 ' + report.duplicates + ' 份重复文件',
        ].filter(Boolean).join('，');
        setNotice(msg);
        if (report.added > 0) notify.success(msg);
        else notify.info(msg);
      }
      if (report.errors.length) {
        setError(report.errors.join('\n'));
        notify.error(report.errors[0]);
      }
    } catch (err) {
      const msg = errorText(err);
      setError(msg);
      notify.error(msg || '导入 PDF 失败');
    }
    finally { setImporting(false); }
  }

  const dropAccept = useMemo(() => (
    tab === 'write'
      ? { 'application/pdf': ['.pdf'], 'text/plain': ['.bib', '.tex'] }
      : { 'application/pdf': ['.pdf'] }
  ), [tab]);

  function handleDropFiles(files, paths) {
    if (!files?.length) return;
    if (tab === 'write' && files.some(file => /\.(bib|tex)$/i.test(file.name))) {
      const writingFiles = files.filter(file => /\.(bib|tex)$/i.test(file.name));
      setWritingDrop(writingFiles);
      notify.info(`已载入 ${writingFiles.length} 个写作文件`);
      return;
    }
    const pdfFiles = files.filter(file => /\.pdf$/i.test(file.name));
    if (isMobileRuntime()) {
      if (!pdfFiles.length) {
        const msg = tab === 'write' ? '请选择 .bib、.tex 或 PDF 文件。' : '请选择 PDF 文件。';
        setError(msg);
        notify.error(msg);
        return;
      }
      setTab('mine');
      void importFiles(pdfFiles);
      return;
    }
    const extracted = pdfFiles
      .map(file => api.getFilePath?.(file) || file.path || '')
      .filter(Boolean);
    const pdfPaths = extracted.length
      ? extracted
      : (paths || []).filter(p => /\.pdf$/i.test(p));
    if (!pdfPaths.length) {
      const msg = tab === 'write' ? '请拖入 .bib、.tex 或 PDF 文件。' : '请拖入 PDF 文件。';
      setError(msg);
      notify.error(msg);
      return;
    }
    setTab('mine');
    void importFiles(pdfPaths);
  }

  function handleDropReject() {
    const msg = tab === 'write' ? '仅支持拖入 .bib、.tex 或 PDF 文件。' : '请拖入 PDF 文件。';
    setError(msg);
    notify.error(msg);
  }

  const { getRootProps, getInputProps, isDragActive } = useSparkDropzone({
    accept: dropAccept,
    noClick: true,
    onFiles: handleDropFiles,
    onReject: handleDropReject,
  });

  function exportBibtexRows(targetRows) {
    if (!targetRows?.length) return;
    const entries = targetRows.map((row, idx) => {
      const firstAuthor = (row.author || 'ref').split(/[,，、;；]/)[0].trim().replace(/\s+/g, '') || 'ref';
      const key = `${firstAuthor}${row.year || ''}_${idx + 1}`.replace(/[^a-zA-Z0-9\u4e00-\u9fa5_]/g, '');
      const fields = [
        row.title && `  title={${escapeBibtex(row.title)}}`,
        row.author && `  author={${escapeBibtex(row.author)}}`,
        row.year && `  year={${row.year}}`,
        row.venue && `  journal={${escapeBibtex(row.venue)}}`,
        row.doi && `  doi={${escapeBibtex(row.doi)}}`,
        row.arxiv_id && `  eprint={${escapeBibtex(row.arxiv_id)}}`,
        row.source_url && `  url={${escapeBibtex(row.source_url)}}`,
      ].filter(Boolean);
      return `@article{${key || 'paper_' + (idx + 1)},\n${fields.join(',\n')}\n}`;
    });
    const content = entries.join('\n\n') + '\n';
    try {
      const blob = new Blob([content], { type: 'application/x-bibtex;charset=utf-8' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `sparkseed-papers-${targetRows.length}.bib`;
      a.click();
      setTimeout(() => URL.revokeObjectURL(url), 1000);
      setNotice(`已导出 ${targetRows.length} 篇文献的 BibTeX 引文文件。`);
      notify.success(`已导出 ${targetRows.length} 篇 BibTeX`);
    } catch {
      void navigator.clipboard?.writeText(content).then(() => {
        setNotice(`已复制 ${targetRows.length} 篇 BibTeX 到剪贴板。`);
        notify.copied(`已复制 ${targetRows.length} 篇 BibTeX`);
      }, () => {
        notify.error('导出 BibTeX 失败');
      });
    }
  }

  function exportVisibleBibtex() {
    exportBibtexRows(visible);
  }

  function bulkExportBibtex(ids) {
    const idSet = new Set(ids || []);
    const targetRows = visible.filter(row => idSet.has(row.id));
    exportBibtexRows(targetRows.length ? targetRows : papers.filter(row => idSet.has(row.id)));
  }

  async function bulkMarkRead(ids, status = 'done') {
    const list = (ids || []).filter(Boolean);
    if (!list.length) return;
    const idSet = new Set(list);
    setPapers(previous => previous.map(row => (idSet.has(row.id) ? { ...row, read_status: status } : row)));
    const results = await Promise.allSettled(list.map(id => api.setPaperReadStatus(id, status)));
    const failed = results.filter(item => item.status === 'rejected').length;
    if (failed > 0) {
      try { setPapers(await api.listPapers()); } catch {}
      notify.error(`${failed} 篇文献状态更新失败`);
    } else {
      notify.success(`已将 ${list.length} 篇文献标记为「${readLabels[status] || status}」`);
    }
  }

  function bulkCompare(ids) {
    const list = (ids || []).filter(Boolean);
    if (!list.length) return;
    const picked = list.slice(0, 4);
    setCompareIds(picked);
    setTab('compare');
    if (list.length > 4) {
      notify.info('跨篇对比最多 4 篇，已选取前 4 篇进入对比');
    } else if (picked.length < 2) {
      notify.info('已加入跨篇对比，请再选择至少 1 篇开始对比');
    } else {
      notify.info(`已载入 ${picked.length} 篇文献进入跨篇对比`);
    }
  }

  function openFromSearch(id, downloaded) {
    setTab('mine');
    setSelectedId(id);
    if (downloaded) setReading({ id, page: 1 });
  }

  if (reading) {
    if (readingPaper) return <Suspense fallback={<PageSkeleton variant="editor" label="正在准备研读" />}>
      <PaperDetails key={readingPaper.id} paper={readingPaper} initialPage={reading.page}
        back={() => { setReading(null); if (target && close) close(); }}
        backLabel={target && close ? target.link ? '返回证据台' : '返回文献研究' : '文献库'} use={use}
        onRemove={removePaper}
        evidenceClaim={evidenceClaim} saveEvidence={saveEvidence} evidenceLink={target?.link} />
    </Suspense>;
    if (target && close) return <section className="paper-page">
      <button className="quiet icon-label" onClick={close}><Icon name="back" />返回文献研究</button>
      {loading ? <PageSkeleton variant="panel" label="正在定位论文原文" />
        : <p className="error" role="alert">{error || '这篇论文已不在本地论文库中。'}</p>}
    </section>;
  }

  return <section {...getRootProps({ className: 'paper-library-shell' })}>
    <input {...getInputProps()} />
    {isDragActive && <div className="paper-drop-overlay ss-dropzone-overlay" aria-live="polite">
      <div className="paper-drop-card">
        <span className="workbench-pane-icon"><Icon name="import" /></span>
        <strong>{tab === 'write' ? '拖入 .bib / .tex 或 PDF' : '导入 PDF'}</strong>
      </div>
    </div>}
    <header className="paper-command-bar">
      <div className="paper-command-leading">
        {close && <button type="button" className="quiet icon-label paper-picker-back" onClick={close}>
          <Icon name="back" /><span>返回</span>
        </button>}
        {tab === 'mine' && <>
          <button type="button" className="quiet icon-only-btn desktop-side-toggle"
            aria-pressed={!sidebarCollapsed}
            title={sidebarCollapsed ? '展开分类栏 ([)' : '收起分类栏 ([)'}
            aria-label={sidebarCollapsed ? '展开分类栏' : '收起分类栏'}
            onClick={toggleLibrarySidebar}>
            <Icon name="sidebar" />
          </button>
          <button type="button" className="quiet icon-only-btn compact-paper-filter"
            aria-expanded={filtersOpen}
            title={filtersOpen ? '收起分类栏' : '展开分类栏'}
            aria-label={filtersOpen ? '收起分类栏' : '展开分类栏'}
            onClick={() => setFiltersOpen(value => !value)}>
            <Icon name="filter" />
          </button>
        </>}
        <h1>文献库</h1>
        <span className="paper-count-pill"><MetricNumber value={papers.length} suffix=" 篇" /></span>
        {papers.length > 0 && <span className="paper-progress-meta">
          已读 <MetricNumber value={progressStats.done} /> · 在读 <MetricNumber value={progressStats.reading} /> · PDF <MetricNumber value={progressStats.pdf} />
        </span>}
      </div>

      <MotionSwitch className="library-tabs segmented-pills" role="tablist" aria-label="文献库视图">
        <button type="button" role="tab" aria-selected={tab === 'mine'} onClick={() => setTab('mine')}>
          <Icon name="library" /><span>本地文献</span>
        </button>
        <button type="button" role="tab" aria-selected={tab === 'search'} {...warmProps(PaperSearch)} onClick={() => setTab('search')}>
          <Icon name="search" /><span>在线检索</span>
        </button>
        <button type="button" role="tab" aria-selected={tab === 'compare'} {...warmProps(PaperCompare)} onClick={() => setTab('compare')}>
          <Icon name="split" /><span>跨篇对比</span>{compareIds.length > 0 && <em className="mini-badge">{compareIds.length}</em>}
        </button>
        <button type="button" role="tab" aria-selected={tab === 'write'} {...warmProps(LatexWriting)} onClick={() => setTab('write')}>
          <Icon name="bibtex" /><span>LaTeX 写作</span>
        </button>
      </MotionSwitch>

      <div className="inline-actions paper-command-actions">
        {tab === 'mine' && <>
          <div className="view-switch" role="group" aria-label="论文视图">
            <Tooltip content="列表视图" placement="bottom">
              <button type="button" className="quiet" aria-pressed={view === 'list'} aria-label="列表视图"
                onClick={() => setView('list')}><Icon name="list" /></button>
            </Tooltip>
            <Tooltip content="书架视图" placement="bottom">
              <button type="button" className="quiet" aria-pressed={view === 'shelf'} aria-label="书架视图"
                onClick={() => setView('shelf')}><Icon name="grid" /></button>
            </Tooltip>
            <Tooltip content="表格视图" placement="bottom">
              <button type="button" className="quiet" aria-pressed={view === 'table'} aria-label="表格视图"
                onClick={() => setView('table')}><Icon name="table" /></button>
            </Tooltip>
          </div>
          {visible.length > 0 && <button type="button" className="quiet icon-label paper-bibtex-btn" title="导出当前列表为 BibTeX (.bib)"
            onClick={exportVisibleBibtex}>
            <Icon name="bibtex" /><span>导出 BibTeX</span>
          </button>}
          <button type="button" className="primary icon-label" disabled={importing} aria-label={importing ? '导入中…' : '导入 PDF'} title="导入 PDF" onClick={() => void importFiles()}>
            <Icon name="import" /><span>{importing ? '导入中…' : '导入 PDF'}</span>
          </button>
          <input ref={mobilePdfInputRef} type="file" accept="application/pdf,.pdf" multiple hidden
            onChange={event => {
              const picked = [...(event.target.files || [])];
              event.target.value = '';
              if (picked.length) void importFiles(picked);
            }} />
        </>}
      </div>
    </header>

    {evidenceClaim && <div className="paper-evidence-banner" role="status">
      <Icon name="shield" />
      <span className="paper-evidence-label">待证结论</span>
      <p className="paper-evidence-claim">{evidenceClaim.text}</p>
      <span className="paper-evidence-hint">绑定证据</span>
    </div>}

    {tab === 'search' && <div className="paper-search-page">
      <Suspense fallback={<TabLoadingFallback label="正在准备在线检索" />}>
        <PaperSearch openPaper={openFromSearch} existingPapers={papers} />
      </Suspense>
    </div>}
    {tab === 'compare' && <div className="paper-search-page">
      <Suspense fallback={<TabLoadingFallback label="正在准备跨篇对比" />}>
        <PaperCompare papers={papers} onOpen={openReading} selectedIds={compareIds} onSelectedChange={setCompareIds}
          onSearch={() => setTab('search')} onImport={() => void importFiles()} />
      </Suspense>
    </div>}
    {tab === 'write' && <div className="paper-write-page">
      <Suspense fallback={<TabLoadingFallback label="正在准备 LaTeX 写作" />}>
        <LatexWriting papers={papers} droppedFiles={writingDrop} onDropConsumed={() => setWritingDrop(null)} />
      </Suspense>
    </div>}
    {tab === 'mine' && <PaperDndContext papers={papers} onDropPaperToCategory={(paperId, categoryId) => void handleDropPaperToCategory(paperId, categoryId)}>
      <div className="paper-library-body" data-detail={showDetail} data-filters={filtersOpen} data-side-collapsed={sidebarCollapsed || undefined}>
          {!sidebarCollapsed && <PaperSidebar onOpen={openReading} papers={papers} categories={categories} filter={filter} setFilter={chooseFilter}
            onSaveCategory={saveCategory} onRemoveCategory={removeCategory} onAssign={assign}
            ratingConfig={ratingConfig} onRatingConfig={saveRatingConfig} />}

          <section className="paper-library-center">
            <div className="paper-library-toolbar">
              <label className="paper-filter search-input-box">
                <span className="visually-hidden">筛选文献</span><Icon name="search" />
                <input value={query} onChange={event => setQuery(event.target.value)}
                  placeholder="搜索题名、作者、年份或 DOI"
                  onKeyDown={event => {
                    if (event.key === 'Escape' && query && !event.nativeEvent.isComposing) {
                      event.stopPropagation();
                      setQuery('');
                    }
                  }} />
                {query && <button type="button" className="quiet search-clear-btn" aria-label="清除搜索"
                  onClick={() => setQuery('')}><Icon name="close" /></button>}
              </label>

              <div className="chip-filter-bar paper-quick-chips" role="group" aria-label="文献类型">
                {[
                  ['all', '全部'],
                  ['pdf', '含 PDF'],
                  ['linked', '仅题录'],
                  ['high', '≥4 星'],
                ].map(([id, label]) => <button key={id} type="button" className="filter-pill"
                  aria-pressed={quickKind === id} onClick={() => setQuickKind(id)}>{label}</button>)}
              </div>

              <DateRangeFilter range={dateRange} onChange={setDateRange} label="导入日期" />

              <div className="paper-sort-group">
                <label className="paper-sort-select">
                  <span className="visually-hidden">排序</span>
                  <select value={sort.key} onChange={event => changeSort(event.target.value)}>
                    <option value="imported">最近导入</option>
                    <option value="year">发表年份</option>
                    <option value="rating">个人评分</option>
                    <option value="title">题名字母</option>
                  </select>
                </label>
                <button type="button" className="quiet icon-only-btn paper-sort-dir"
                  title={sort.dir === 'asc' ? '当前升序，点击切换降序' : '当前降序，点击切换升序'}
                  aria-label={sort.dir === 'asc' ? '切换为降序' : '切换为升序'}
                  onClick={() => setSort(prev => ({ ...prev, dir: prev.dir === 'asc' ? 'desc' : 'asc' }))}>
                  {sort.dir === 'asc' ? '↑' : '↓'}
                </button>
              </div>

              <div className="paper-result-count">
                <span role="status" aria-atomic="true">
                  {visible.length}{hasFilters && ' / ' + papers.length} 篇
                </span>
                {hasFilters && <button type="button" className="quiet" onClick={resetFilters}>重置筛选</button>}
              </div>

              {paper && detailCollapsed && <button type="button" className="quiet icon-label paper-detail-toggle"
                aria-expanded="false" title="展开右侧文献详情 (])"
                onClick={toggleDetailPanel}>
                <Icon name="split" /><span>展开详情</span>
              </button>}
            </div>

            {visible.length ? <>
              {view === 'table'
                ? <PaperDataTable rows={visible} categories={categories} active={selectedId} compareIds={compareIds}
                    onSelect={setSelectedId} onOpen={openReading}
                    onRate={rate} onFavorite={favorite} onReadStatus={readStatus}
                    onToggleCompare={toggleCompare}
                    onBulkExportBibtex={bulkExportBibtex}
                    onBulkMarkRead={(ids, status = 'done') => void bulkMarkRead(ids, status)}
                    onBulkCompare={bulkCompare} />
                : <div className={view === 'shelf' ? 'paper-rows paper-shelf-grid' : 'paper-rows'}>
                    {visible.map(item => <PaperRow key={item.id} paper={item} categories={categories} shelf={view === 'shelf'}
                      active={item.id === selectedId} inCompare={compareIds.includes(item.id)}
                      onSelect={selectPaper} onOpen={openReading} onToggleCompare={toggleCompare}
                      onRate={rate} onFavorite={favorite} onReadStatus={readStatus} onRemove={removePaper} />)}
                  </div>}
              {visible.length <= 4 && !hasFilters && <div onDrop={event => event.stopPropagation()}>
                <SparkDropzone
                  accept={{ 'application/pdf': ['.pdf'] }}
                  onFiles={handleDropFiles}
                  onReject={handleDropReject}
                  className="paper-drop-hint-strip"
                >
                  <Icon name="import" />
                  <span>拖入 PDF 到此处，或点击选择导入</span>
                  <button type="button" className="quiet" onClick={event => { event.stopPropagation(); setTab('search'); }}>在线检索</button>
                </SparkDropzone>
              </div>}
            </>
              : loading ? <PageSkeleton label="正在准备文献" />
              : <div className="page-empty-state" role="status">
                  <Icon name="book" />
                  <h2>{papers.length ? '没有匹配的文献' : '文献库'}</h2>
                  {!loading && (!papers.length
                    ? <>
                        <div onDrop={event => event.stopPropagation()} style={{ width: 'min(420px, 100%)' }}>
                          <SparkDropzone
                            accept={{ 'application/pdf': ['.pdf'] }}
                            onFiles={handleDropFiles}
                            onReject={handleDropReject}
                            label="拖入 PDF 文献或点击选择"
                            hint="支持批量导入与自动题录解析"
                          />
                        </div>
                        <div className="inline-actions">
                          <button type="button" className="primary icon-label" onClick={() => void importFiles()}><Icon name="import" />导入 PDF</button>
                          <button type="button" className="quiet icon-label" onClick={() => setTab('search')}><Icon name="search" />在线检索</button>
                        </div>
                      </>
                    : <button type="button" className="quiet" onClick={resetFilters}>清除筛选</button>)}
                </div>}
          </section>

          {showDetail && <PaperDetailPanel paper={paper} categories={categories} use={use}
            hasEasyScholar={ratingConfig.hasEasyScholar} inCompare={compareIds.includes(paper.id)}
            onToggleCompare={() => toggleCompare(paper.id)} onClose={toggleDetailPanel}
            onRead={openReading} onRate={rate} onFavorite={favorite} onReadStatus={readStatus}
            onAssign={assign} onApplySuggestions={applySuggestions} onJournal={journal}
            onRemove={removePaper}
            onReload={async () => setPapers(await api.listPapers())} />}
      </div>
    </PaperDndContext>}

    {(notice || error) && <div className="paper-library-notices">
      <div className="paper-notice-copy">
        {notice && <p className="success" role="status">{notice}</p>}
        {error && <p className="error" role="alert">{error}</p>}
      </div>
      <button type="button" className="quiet icon-only-btn paper-notice-close"
        aria-label="关闭提示" onClick={() => { setNotice(''); setError(''); }}>
        <Icon name="close" />
      </button>
    </div>}
  </section>;
}

function CategoryChips({ paper, categories }) {
  const rows = (paper.categoryIds || []).map(id => categories.find(category => category.id === id)).filter(Boolean);
  if (!rows.length) return null;
  return <span className="row-tags">{rows.map(category => <span className="category-chip" key={category.id}>
    <span className="color-dot" style={{ background: category.color || 'var(--edge)' }} />{category.name}
  </span>)}</span>;
}

const PaperRow = memo(function PaperRow({ paper, categories, shelf = false, active, inCompare = false, onSelect, onOpen, onToggleCompare, onRate, onFavorite, onReadStatus, onRemove }) {
  const [confirming, setConfirming] = useState(false);
  const [removing, setRemoving] = useState(false);
  useEffect(() => {
    if (!confirming) return;
    const timer = setTimeout(() => setConfirming(false), 4000);
    return () => clearTimeout(timer);
  }, [confirming]);
  const readKey = paper.read_status || 'unread';
  const hasPdf = paper.status !== 'linked' && Boolean(paper.pdfPath || (paper.hasPdf ?? paper.status));
  const favoriteBtn = <button type="button" className="row-favorite" aria-pressed={Boolean(paper.favorite)}
    aria-label={paper.favorite ? '取消星标' : '加星标'}
    onClick={event => { event.stopPropagation(); onFavorite(paper.id, !paper.favorite); }}>
    <Icon name="star" />
  </button>;
  const statusCluster = <div className="row-status-cluster">
    <button type="button" className="read-cycle-pill" data-read={readKey}
      title="点击切换阅读状态（未读 → 在读 → 已读）"
      onClick={event => { event.stopPropagation(); onReadStatus(paper.id, nextReadState[readKey] || 'reading'); }}>
      {readLabels[readKey] || '未读'}
    </button>
    <span className="row-status" data-status={paper.status}>{labels[paper.status] || '已收录'}</span>
  </div>;
  const actionsCluster = <div className="row-actions-cluster">
    <PaperRating compact value={paper.rating || 0} onChange={value => onRate(paper.id, value)} />
    <button type="button" className="quiet row-compare-cta" aria-pressed={inCompare}
      title={inCompare ? '移出跨篇对比' : '加入跨篇对比'}
      onClick={event => { event.stopPropagation(); onToggleCompare?.(paper.id); }}>
      {inCompare ? '已入对比' : '对比'}
    </button>
    <button type="button" className="quiet row-read-cta icon-label" title={hasPdf ? '研读' : '详情'} {...warmProps(PaperDetails)}
      onClick={event => { event.stopPropagation(); onOpen(paper.id); }}>
      <Icon name="book" />{hasPdf ? '研读' : '详情'}
    </button>
    {onRemove && <button type="button" className={confirming ? 'quiet error row-delete-cta icon-label' : 'quiet row-delete-cta icon-only-btn'}
      disabled={removing}
      aria-label={confirming ? '确认删除文献' : '删除文献'}
      title={confirming ? '再次点击确认删除文献及关联批注/笔记' : '删除这篇文献'}
      onClick={event => {
        event.stopPropagation();
        if (!confirming) { setConfirming(true); return; }
        setRemoving(true);
        void Promise.resolve(onRemove(paper.id)).catch(() => { setRemoving(false); setConfirming(false); });
      }}>
      <Icon name="trash" />{confirming && <span>{removing ? '删除中…' : '确认删除'}</span>}
    </button>}
  </div>;

  return <DraggablePaperItem paperId={paper.id} paperTitle={paper.title}>
    {({ setNodeRef, attributes, listeners, isDragging }) => {
      const dragStyle = isDragging ? { opacity: 0.45 } : undefined;
      if (shelf) {
        return <article ref={setNodeRef} {...attributes} {...listeners}
          className="paper-row paper-folio-card"
          data-active={active || undefined}
          data-dragging={isDragging || undefined}
          style={dragStyle}
          onClick={() => onSelect(paper.id)} onDoubleClick={() => onOpen(paper.id)}>
          <div className="paper-folio-top">
            {favoriteBtn}
            {statusCluster}
          </div>
          <div className="row-main">
            <div className="row-title-line">
              <button type="button" className="row-title" onClick={event => { event.stopPropagation(); onSelect(paper.id); }}>
                {paper.title}
              </button>
            </div>
            <p className="row-byline">{[paper.author, paper.year, paper.venue].filter(Boolean).join(' · ') || paper.filename || '未填写作者与出处'}</p>
            {paper.abstract && <p className="row-abstract-snippet">{paper.abstract}</p>}
            <div className="row-badges-line">
              <CategoryChips paper={paper} categories={categories} />
              {paper.page_count > 0 && <span className="mini-tag">{paper.page_count} 页</span>}
              {paper.arxiv_id && <span className="mini-tag">arXiv</span>}
            </div>
          </div>
          <div className="row-right">{actionsCluster}</div>
        </article>;
      }

      return <div ref={setNodeRef} {...attributes} {...listeners}
        className="paper-row"
        data-active={active || undefined}
        data-dragging={isDragging || undefined}
        style={dragStyle}
        onClick={() => onSelect(paper.id)} onDoubleClick={() => onOpen(paper.id)}>
        {favoriteBtn}

        <div className="row-main">
          <div className="row-title-line">
            <button type="button" className="row-title" onClick={event => { event.stopPropagation(); onSelect(paper.id); }}>
              {paper.title}
            </button>
          </div>
          <p className="row-byline">{[paper.author, paper.year, paper.venue].filter(Boolean).join(' · ') || paper.filename || '未填写作者与出处'}</p>
          <div className="row-badges-line">
            <CategoryChips paper={paper} categories={categories} />
            {paper.page_count > 0 && <span className="mini-tag">{paper.page_count} 页</span>}
            {paper.arxiv_id && <span className="mini-tag">arXiv</span>}
          </div>
        </div>

        <div className="row-right">
          {statusCluster}
          {actionsCluster}
        </div>
      </div>;
    }}
  </DraggablePaperItem>;
});
