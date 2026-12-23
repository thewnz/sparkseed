import { lazy, Suspense, useEffect, useMemo, useRef, useState } from 'react';
import { Icon } from './icons.jsx';
import { PaperSearch } from './paper-search.jsx';
import { PaperSidebar } from './paper-sidebar.jsx';
import { PaperDetailPanel } from './paper-detail-panel.jsx';
import { PaperRating } from './paper-rating.jsx';
import { PaperCompare } from './paper-compare.jsx';
import { LatexWriting } from './latex-writing.jsx';
import { safeGet, safeSet } from './safe-storage.mjs';
import './paper-library.css';

const PaperDetails = lazy(() => import('./paper-details.jsx'));
const api = window.recorder;
const labels = { queued: '待解析', running: '提取中', ready: '已解析', empty: '无文字层', failed: '解析失败', linked: '仅题录' };
const readLabels = { unread: '未读', reading: '在读', done: '已读' };
const nextReadState = { unread: 'reading', reading: 'done', done: 'unread' };
const errorText = error => String(error?.message || error || '').replace(/^Error invoking remote method '[^']+': Error: /, '');

function escapeBibtex(value) {
  return String(value ?? '')
    .replaceAll('\\', '\\\\')
    .replaceAll('{', '\\{')
    .replaceAll('}', '\\}')
    .replaceAll('%', '\\%')
    .replaceAll('&', '\\&');
}

function matches(paper, query) {
  const text = query.trim().toLowerCase();
  return !text || [paper.title, paper.author, paper.venue, paper.filename, paper.doi, paper.abstract]
    .some(value => String(value || '').toLowerCase().includes(text));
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
    return String(a).localeCompare(String(b), 'zh-CN') * direction;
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
  const [papers, setPapers] = useState([]);
  const [categories, setCategories] = useState([]);
  const [ratingConfig, setRatingConfig] = useState({ hasEasyScholar: false });
  const [loading, setLoading] = useState(true);
  const [tab, setTab] = useState('mine');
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
  const [sort, setSort] = useState({ key: 'imported', dir: 'desc' });
  const [selectedId, setSelectedId] = useState(target?.id || initialPaperId || '');
  const [reading, setReading] = useState(target ? { id: target.id, page: target.page || 1 } : null);
  const [compareIds, setCompareIds] = useState([]);
  const [importing, setImporting] = useState(false);
  const [draggingPdf, setDraggingPdf] = useState(false);
  const [writingDrop, setWritingDrop] = useState(null);
  const dragDepth = useRef(0);
  const [notice, setNotice] = useState('');
  const [error, setError] = useState('');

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

  function toggleCompare(id) {
    setCompareIds(prev => {
      if (prev.includes(id)) return prev.filter(item => item !== id);
      if (prev.length >= 4) {
        setNotice('跨篇对比最多同时选择 4 篇文献，可前往「跨篇对比」调整。');
        return prev;
      }
      setNotice(`已加入对比列表（${prev.length + 1}/4），切换到「跨篇对比」即可生成矩阵。`);
      return [...prev, id];
    });
  }

  useEffect(() => {
    let active = true;
    let version = 0;
    async function reload() {
      const request = ++version;
      try {
        const [rows, list] = await Promise.all([api.listPapers(), api.listPaperCategories()]);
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

  const progressStats = useMemo(() => ({
    done: papers.filter(row => row.read_status === 'done').length,
    reading: papers.filter(row => row.read_status === 'reading').length,
    pdf: papers.filter(row => row.status !== 'linked').length,
  }), [papers]);

  const visible = useMemo(() => {
    let rows = papers.filter(row => matches(row, query));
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
  }, [papers, categories, filter, quickKind, query, sort]);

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

  function openReading(id) {
    setReading({ id, page: 1 });
  }

  function rate(id, value) {
    const prev = papers.find(row => row.id === id)?.rating ?? null;
    setPapers(previous => previous.map(row => row.id === id ? { ...row, rating: value } : row));
    void api.setPaperRating(id, value).catch(err => {
      setPapers(previous => previous.map(row => row.id === id ? { ...row, rating: prev } : row));
      setError(errorText(err));
    });
  }

  function favorite(id, value) {
    const prev = papers.find(row => row.id === id)?.favorite ?? 0;
    setPapers(previous => previous.map(row => row.id === id ? { ...row, favorite: value ? 1 : 0 } : row));
    void api.setPaperFavorite(id, value).catch(err => {
      setPapers(previous => previous.map(row => row.id === id ? { ...row, favorite: prev } : row));
      setError(errorText(err));
    });
  }

  function readStatus(id, value) {
    const prev = papers.find(row => row.id === id)?.read_status || 'unread';
    setPapers(previous => previous.map(row => row.id === id ? { ...row, read_status: value } : row));
    void api.setPaperReadStatus(id, value).catch(err => {
      setPapers(previous => previous.map(row => row.id === id ? { ...row, read_status: prev } : row));
      setError(errorText(err));
    });
  }

  async function removePaper(id) {
    setError('');
    try {
      await api.removePaper(id);
      setPapers(previous => previous.filter(row => row.id !== id));
      setCompareIds(previous => previous.filter(item => item !== id));
      setSelectedId(previous => previous === id ? '' : previous);
      setReading(previous => previous?.id === id ? null : previous);
      setNotice('已从本地文献库移除该论文（若关联了已绑定证据，引文快照仍保留）。');
    } catch (err) {
      setError(errorText(err));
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
    } catch (err) { setError(errorText(err)); }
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

  async function importFiles(paths) {
    setImporting(true);
    setNotice('');
    setError('');
    try {
      const report = await api.importPapers(paths);
      if (report.added || report.duplicates) {
        setNotice([
          report.added > 0 && '已导入 ' + report.added + ' 份 PDF',
          report.duplicates > 0 && '跳过 ' + report.duplicates + ' 份重复文件',
        ].filter(Boolean).join('，'));
      }
      if (report.errors.length) setError(report.errors.join('\n'));
    } catch (err) { setError(errorText(err)); }
    finally { setImporting(false); }
  }

  function handleDragEnter(event) {
    if (!event.dataTransfer?.types?.includes('Files')) return;
    event.preventDefault();
    dragDepth.current += 1;
    setDraggingPdf(true);
  }

  function handleDragOver(event) {
    if (!event.dataTransfer?.types?.includes('Files')) return;
    event.preventDefault();
    event.dataTransfer.dropEffect = 'copy';
  }

  function handleDragLeave(event) {
    if (!event.dataTransfer?.types?.includes('Files')) return;
    dragDepth.current = Math.max(0, dragDepth.current - 1);
    if (dragDepth.current === 0) setDraggingPdf(false);
  }

  function handleDrop(event) {
    if (!event.dataTransfer?.files?.length) return;
    event.preventDefault();
    dragDepth.current = 0;
    setDraggingPdf(false);
    const files = Array.from(event.dataTransfer.files);
    if (tab === 'write' && files.some(file => /\.(bib|tex)$/i.test(file.name))) {
      setWritingDrop(files);
      return;
    }
    const paths = files
      .filter(f => /\.pdf$/i.test(f.name))
      .map(f => api.getFilePath?.(f) || f.path || '')
      .filter(Boolean);
    if (!paths.length) {
      setError(tab === 'write' ? '写作页可以拖入 .bib 或 .tex。PDF 请回到本地文献导入。' : '请拖入 PDF 格式的论文文件。');
      return;
    }
    setTab('mine');
    void importFiles(paths);
  }

  function exportVisibleBibtex() {
    if (!visible.length) return;
    const entries = visible.map((row, idx) => {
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
      a.download = `sparkseed-papers-${visible.length}.bib`;
      a.click();
      setTimeout(() => URL.revokeObjectURL(url), 1000);
      setNotice(`已导出 ${visible.length} 篇文献的 BibTeX 引文文件。`);
    } catch {
      void navigator.clipboard?.writeText(content).then(() => setNotice(`已复制 ${visible.length} 篇 BibTeX 到剪贴板。`), () => {});
    }
  }

  function openFromSearch(id, downloaded) {
    setTab('mine');
    setSelectedId(id);
    if (downloaded) setReading({ id, page: 1 });
  }

  if (reading) {
    if (readingPaper) return <Suspense fallback={<div className="desk-loading-state" role="status">
      <span className="desk-loading-spinner" aria-hidden="true" />
      <p>正在打开沉浸研读台…</p>
    </div>}>
      <PaperDetails key={readingPaper.id} paper={readingPaper} initialPage={reading.page}
        back={() => { setReading(null); if (target && close) close(); }}
        backLabel={target && close ? target.link ? '返回证据台' : '返回研究工作' : '文献库'} use={use}
        onRemove={removePaper}
        evidenceClaim={evidenceClaim} saveEvidence={saveEvidence} evidenceLink={target?.link} />
    </Suspense>;
    if (target && close) return <section className="paper-page">
      <button className="quiet icon-label" onClick={close}><Icon name="back" />返回研究工作</button>
      {loading ? <p className="muted" role="status">正在定位论文原文…</p>
        : <p className="error" role="alert">{error || '这篇论文已不在本地论文库中。'}</p>}
    </section>;
  }

  return <section className="paper-library-shell"
    onDragEnter={handleDragEnter} onDragOver={handleDragOver} onDragLeave={handleDragLeave} onDrop={handleDrop}>
    {draggingPdf && <div className="paper-drop-overlay" aria-live="polite">
      <div className="paper-drop-card">
        <span className="workbench-pane-icon"><Icon name="import" /></span>
        <strong>松开鼠标，批量导入本地 PDF 论文</strong>
        <p className="muted">自动去重归档并提取页码全文，随时进入三栏 5C 研读台</p>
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
        <span className="paper-count-pill">{papers.length} 篇</span>
        {papers.length > 0 && <span className="paper-progress-meta">
          已读 {progressStats.done} · 在读 {progressStats.reading} · PDF {progressStats.pdf}
        </span>}
      </div>

      <div className="library-tabs segmented-pills" role="tablist" aria-label="论文库视图">
        <button type="button" role="tab" aria-selected={tab === 'mine'} onClick={() => setTab('mine')}>
          <Icon name="library" /><span>本地文献</span>
        </button>
        <button type="button" role="tab" aria-selected={tab === 'search'} onClick={() => setTab('search')}>
          <Icon name="search" /><span>在线检索</span>
        </button>
        <button type="button" role="tab" aria-selected={tab === 'compare'} onClick={() => setTab('compare')}>
          <Icon name="split" /><span>跨篇对比</span>{compareIds.length > 0 && <em className="mini-badge">{compareIds.length}</em>}
        </button>
        <button type="button" role="tab" aria-selected={tab === 'write'} onClick={() => setTab('write')}>
          <Icon name="bibtex" /><span>LaTeX 写作</span>
        </button>
      </div>

      <div className="inline-actions paper-command-actions">
        {tab === 'mine' && <>
          <div className="view-switch" role="group" aria-label="论文视图">
            <button type="button" className="quiet" aria-pressed={view === 'list'} aria-label="列表视图" title="列表视图"
              onClick={() => setView('list')}><Icon name="list" /></button>
            <button type="button" className="quiet" aria-pressed={view === 'shelf'} aria-label="书架视图" title="书架视图"
              onClick={() => setView('shelf')}><Icon name="grid" /></button>
            <button type="button" className="quiet" aria-pressed={view === 'table'} aria-label="表格视图" title="表格视图"
              onClick={() => setView('table')}><Icon name="library" /></button>
          </div>
          {visible.length > 0 && <button type="button" className="quiet icon-label paper-bibtex-btn" title="导出当前列表为 BibTeX (.bib)"
            onClick={exportVisibleBibtex}>
            <Icon name="bibtex" /><span>导出 BibTeX</span>
          </button>}
          <button type="button" className="primary icon-label" disabled={importing} onClick={() => void importFiles()}>
            <Icon name="import" /><span>{importing ? '导入中…' : '导入 PDF'}</span>
          </button>
        </>}
      </div>
    </header>

    {evidenceClaim && <div className="paper-evidence-banner" role="status">
      <Icon name="shield" />
      <span className="paper-evidence-label">待证结论</span>
      <p className="paper-evidence-claim">{evidenceClaim.text}</p>
      <span className="paper-evidence-hint">打开本地 PDF 并划选原文即可绑定证据</span>
    </div>}

    <div className="paper-search-page" hidden={tab !== 'search'}>
      <PaperSearch openPaper={openFromSearch} existingPapers={papers} />
    </div>
    <div className="paper-search-page" hidden={tab !== 'compare'}>
      <PaperCompare papers={papers} onOpen={openReading} selectedIds={compareIds} onSelectedChange={setCompareIds}
        onSearch={() => setTab('search')} onImport={() => void importFiles()} />
    </div>
    {tab === 'write' && <div className="paper-write-page">
      <LatexWriting papers={papers} droppedFiles={writingDrop} onDropConsumed={() => setWritingDrop(null)} />
    </div>}
    {tab === 'mine' && <div className="paper-library-body" data-detail={showDetail} data-filters={filtersOpen} data-side-collapsed={sidebarCollapsed || undefined}>
          {!sidebarCollapsed && <PaperSidebar papers={papers} categories={categories} filter={filter} setFilter={chooseFilter}
            onSaveCategory={saveCategory} onRemoveCategory={removeCategory} onAssign={assign}
            ratingConfig={ratingConfig} onRatingConfig={saveRatingConfig} />}

          <section className="paper-library-center">
            <div className="paper-library-toolbar">
              <label className="paper-filter search-input-box">
                <span className="visually-hidden">筛选论文</span><Icon name="search" />
                <input value={query} onChange={event => setQuery(event.target.value)}
                  placeholder="按题名、作者、期刊/会议、摘要或 DOI 筛选…" />
                {query && <button type="button" className="quiet search-clear-btn" aria-label="清除搜索"
                  onClick={() => setQuery('')}><Icon name="close" /></button>}
              </label>

              <div className="chip-filter-bar paper-quick-chips" role="group" aria-label="馆藏类型快筛">
                {[
                  ['all', '全部'],
                  ['pdf', '含 PDF'],
                  ['linked', '仅题录'],
                  ['high', '≥4 星'],
                ].map(([id, label]) => <button key={id} type="button" className="filter-pill"
                  aria-pressed={quickKind === id} onClick={() => setQuickKind(id)}>{label}</button>)}
              </div>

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

              <span className="pill-counter">{visible.length} / {papers.length}</span>

              {paper && detailCollapsed && <button type="button" className="quiet icon-label paper-detail-toggle"
                aria-expanded="false" title="展开右侧文献详情 (])"
                onClick={toggleDetailPanel}>
                <Icon name="split" /><span>展开详情</span>
              </button>}
            </div>

            {visible.length ? <>
              {view === 'table'
                ? <PaperTable rows={visible} categories={categories} sort={sort} changeSort={changeSort}
                    active={selectedId} onSelect={setSelectedId} onOpen={openReading}
                    onRate={rate} onFavorite={favorite} onReadStatus={readStatus} />
                : <div className={view === 'shelf' ? 'paper-rows paper-shelf-grid' : 'paper-rows'}>
                    {visible.map(item => <PaperRow key={item.id} paper={item} categories={categories} shelf={view === 'shelf'}
                      active={item.id === selectedId} inCompare={compareIds.includes(item.id)}
                      onSelect={() => setSelectedId(current => current === item.id ? '' : item.id)}
                      onOpen={() => openReading(item.id)} onToggleCompare={() => toggleCompare(item.id)}
                      onRate={rate} onFavorite={favorite} onReadStatus={readStatus} />)}
                  </div>}
              {visible.length <= 4 && !query.trim() && <div className="paper-drop-hint-strip">
                <Icon name="import" />
                <span>支持将本地 PDF 直接拖入窗口批量入库，或前往十大开放学术库一键检索</span>
                <button type="button" className="quiet" onClick={() => setTab('search')}>去在线检索 →</button>
              </div>}
            </>
              : <div className="page-empty-state" role="status">
                  <Icon name="book" />
                  <h2>{loading ? '正在读取文献馆藏…' : papers.length ? '没有匹配的文献' : '你的学术馆藏还是空的'}</h2>
                  {!loading && <p className="muted">{papers.length
                    ? '换一个关键词、分类或清除顶部快筛。' : '导入本地 PDF，或在「在线检索」从 OpenAlex / Crossref / PubMed / DBLP 等十大学术库一键收录。'}</p>}
                  {!loading && (!papers.length
                    ? <div className="inline-actions">
                        <button type="button" className="primary icon-label" onClick={() => void importFiles()}><Icon name="import" />导入本地 PDF</button>
                        <button type="button" className="quiet icon-label" onClick={() => setTab('search')}><Icon name="search" />去在线检索</button>
                      </div>
                    : <button type="button" className="quiet" onClick={() => { setQuery(''); setFilter('all'); setQuickKind('all'); }}>清除全部筛选</button>)}
                </div>}
          </section>

          {showDetail && <PaperDetailPanel paper={paper} categories={categories} use={use}
            hasEasyScholar={ratingConfig.hasEasyScholar} inCompare={compareIds.includes(paper.id)}
            onToggleCompare={() => toggleCompare(paper.id)} onClose={toggleDetailPanel}
            onRead={openReading} onRate={rate} onFavorite={favorite} onReadStatus={readStatus}
            onAssign={assign} onApplySuggestions={applySuggestions} onJournal={journal}
            onRemove={removePaper}
            onReload={async () => setPapers(await api.listPapers())} />}
        </div>}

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

function PaperRow({ paper, categories, shelf = false, active, inCompare = false, onSelect, onOpen, onToggleCompare, onRate, onFavorite, onReadStatus }) {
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
      onClick={event => { event.stopPropagation(); onToggleCompare?.(); }}>
      {inCompare ? '已入对比' : '对比'}
    </button>
    <button type="button" className="quiet row-read-cta icon-label" title={hasPdf ? '打开沉浸研读台' : '查看题录详情'}
      onClick={event => { event.stopPropagation(); onOpen(); }}>
      <Icon name="book" />{hasPdf ? '研读' : '详情'}
    </button>
  </div>;

  if (shelf) {
    return <article className="paper-row paper-folio-card" data-active={active || undefined} draggable
      onDragStart={event => event.dataTransfer.setData('text/paper-id', paper.id)}
      onClick={onSelect} onDoubleClick={onOpen}>
      <div className="paper-folio-top">
        {favoriteBtn}
        {statusCluster}
      </div>
      <div className="row-main">
        <div className="row-title-line">
          <button type="button" className="row-title" onClick={event => { event.stopPropagation(); onSelect(); }}>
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

  return <div className="paper-row" data-active={active || undefined} draggable
    onDragStart={event => event.dataTransfer.setData('text/paper-id', paper.id)}
    onClick={onSelect} onDoubleClick={onOpen}>
    {favoriteBtn}

    <div className="row-main">
      <div className="row-title-line">
        <button type="button" className="row-title" onClick={event => { event.stopPropagation(); onSelect(); }}>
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
}

function PaperTable({ rows, categories, sort, changeSort, active, onSelect, onOpen, onRate, onFavorite, onReadStatus }) {
  const header = (key, text) => <button type="button" className="quiet" onClick={() => changeSort(key)}>
    {text}{sort.key === key && (sort.dir === 'asc' ? ' ↑' : ' ↓')}
  </button>;
  return <div className="paper-table-wrap"><table className="paper-table">
    <thead><tr>
      <th className="table-favorite"><span className="visually-hidden">收藏</span></th>
      <th>{header('title', '论文题名')}</th>
      <th className="table-year">{header('year', '年份')}</th>
      <th className="table-venue">{header('venue', '期刊 / 会议')}</th>
      <th>进度</th>
      <th>{header('rating', '评分')}</th>
      <th>状态</th>
      <th className="table-action">操作</th>
    </tr></thead>
    <tbody>{rows.map(paper => {
      const readKey = paper.read_status || 'unread';
      return <tr key={paper.id} data-active={paper.id === active || undefined}
        onClick={() => onSelect(paper.id)} onDoubleClick={() => onOpen(paper.id)}>
        <td><button type="button" className="row-favorite" aria-label={paper.favorite ? '取消星标' : '加星标'}
          aria-pressed={Boolean(paper.favorite)} onClick={event => { event.stopPropagation(); onFavorite(paper.id, !paper.favorite); }}>
          <Icon name="star" /></button></td>
        <td><span className="table-title">{paper.title}</span><CategoryChips paper={paper} categories={categories} /></td>
        <td className="table-year">{paper.year || '—'}</td>
        <td className="table-venue">{paper.venue || '—'}</td>
        <td>
          <button type="button" className="read-cycle-pill" data-read={readKey}
            onClick={event => { event.stopPropagation(); onReadStatus(paper.id, nextReadState[readKey] || 'reading'); }}>
            {readLabels[readKey]}
          </button>
        </td>
        <td><PaperRating compact value={paper.rating || 0} onChange={value => onRate(paper.id, value)} /></td>
        <td><span className="row-status" data-status={paper.status}>{labels[paper.status] || '已收录'}</span></td>
        <td><button type="button" className="row-open" title="打开研读" onClick={event => { event.stopPropagation(); onOpen(paper.id); }}>
          <Icon name="book" /></button></td>
      </tr>;
    })}</tbody>
  </table></div>;
}
