import { memo, useDeferredValue, useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { Icon } from './icons.jsx';
import { IdeaRecordActions } from './idea-record-actions.jsx';
import { ideaDates, ideaDisplayStatus, ideaLead, ideaPreview, ideaTitle } from './idea-text.mjs';
import { ideaUsability } from './idea-map.mjs';
import { normalizeSidebarWidth, sidebarSize } from '../desktop/window-layout.mjs';
import { prefetchRoute } from './route-loaders.mjs';
import { isMobileRuntime } from './platform.mjs';
import { Tooltip } from './ui/floating.jsx';

const narrowDrawerMedia = '(max-width: 960px)';

export function WorkspaceBrand({ compact = false }) {
  return <div className="brand-lockup" data-compact={compact || undefined}>
    <span className="brand-mark"><img src={import.meta.env.BASE_URL + 'brand-mark.png'} alt="" /></span>
    <span className="brand-name">
      <strong>Sparkseed</strong>
      <span>火种</span>
    </span>
  </div>;
}

export function SidebarResizer({ saved, onSave }) {
  const [width, setWidth] = useState(() => normalizeSidebarWidth(saved));
  const handle = useRef(null);
  const drag = useRef(null);

  useEffect(() => {
    if (Number.isFinite(saved)) setWidth(normalizeSidebarWidth(saved));
  }, [saved]);

  useEffect(() => {
    const host = handle.current?.closest('.workspace') || handle.current?.parentElement;
    host?.style.setProperty('--session-rail-width', width + 'px');
  }, [width]);

  function finish(event, commit) {
    if (drag.current?.id !== event.pointerId) return;
    const { initial, current } = drag.current;
    drag.current = null;
    const host = handle.current?.closest('.workspace') || handle.current?.parentElement;
    host?.removeAttribute('data-sidebar-resizing');
    if (commit) onSave(current);
    else setWidth(initial);
  }

  return <button ref={handle} type="button" className="sidebar-resizer" role="separator" aria-label="调整会话栏宽度"
    aria-orientation="vertical" aria-valuemin={sidebarSize.min} aria-valuemax={sidebarSize.max} aria-valuenow={width}
    onPointerDown={event => {
      if (event.button !== 0) return;
      drag.current = { id: event.pointerId, x: event.clientX, initial: width, current: width };
      const host = event.currentTarget.closest('.workspace') || event.currentTarget.parentElement;
      if (host) host.dataset.sidebarResizing = '';
      event.currentTarget.setPointerCapture(event.pointerId);
    }}
    onPointerMove={event => {
      const current = drag.current;
      if (current?.id !== event.pointerId) return;
      current.current = normalizeSidebarWidth(current.initial + event.clientX - current.x);
      setWidth(current.current);
    }}
    onPointerUp={event => finish(event, true)}
    onLostPointerCapture={event => finish(event, false)}
    onPointerCancel={event => finish(event, false)}
    onDoubleClick={() => { setWidth(sidebarSize.initial); onSave(sidebarSize.initial); }}
    onKeyDown={event => {
      const choices = { ArrowLeft: width - 12, ArrowRight: width + 12, Home: sidebarSize.min, End: sidebarSize.max };
      if (!Object.hasOwn(choices, event.key)) return;
      event.preventDefault();
      const next = normalizeSidebarWidth(choices[event.key]);
      setWidth(next);
      onSave(next);
    }} />;
}

export const SessionRail = memo(function SessionRail({
  ideas = [],
  active,
  mode,
  open,
  onToggle,
  openNew,
  openDiscussion,
  savedWidth,
  onSaveWidth,
}) {
  const [query, setQuery] = useState('');
  const deferredQuery = useDeferredValue(query);
  const [filter, setFilter] = useState('all');
  const [sortBy, setSortBy] = useState('recent');
  const [narrow, setNarrow] = useState(() => matchMedia(narrowDrawerMedia).matches);

  useEffect(() => {
    const media = matchMedia(narrowDrawerMedia);
    const sync = () => setNarrow(media.matches);
    media.addEventListener('change', sync);
    return () => media.removeEventListener('change', sync);
  }, []);

  useEffect(() => {
    if (!narrow || !open) return undefined;
    function onKey(event) {
      if (event.key === 'Escape') onToggle(false);
    }
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [narrow, open, onToggle]);

  const filtered = useMemo(() => {
    const term = deferredQuery.trim().toLowerCase();
    const list = ideas.filter(item => {
      const state = ideaDisplayStatus(item);
      if (filter === 'pinned' && !item.pinned_at) return false;
      if (filter === 'waiting' && state.key !== 'waiting') return false;
      if (filter === 'running' && !['queued', 'running'].includes(state.key)) return false;
      if (!term) return true;
      return [ideaTitle(item), ideaPreview(item), item.body, item.paper].filter(Boolean).join(' ').toLowerCase().includes(term);
    });
    if (sortBy === 'score') {
      return [...list].sort((a, b) => (ideaUsability(b) || 0) - (ideaUsability(a) || 0));
    }
    if (sortBy === 'waiting') {
      const rank = row => (ideaDisplayStatus(row).key === 'waiting' ? 0 : 1);
      return [...list].sort((a, b) => rank(a) - rank(b));
    }
    return list;
  }, [ideas, deferredQuery, filter, sortBy]);

  const pinned = filtered.filter(item => item.pinned_at);
  const regular = filtered.filter(item => !item.pinned_at);

  function selectIdea(id) {
    openDiscussion(id);
    if (narrow) onToggle(false);
  }

  function renderSession(row) {
    const selected = mode === 'inbox' && active === row.id;
    const state = ideaDisplayStatus(row);
    const preview = ideaLead(row);
    const snippet = preview && preview !== ideaTitle(row) ? preview : '';

    return <div className="session-card-wrap" key={row.id} data-selected={selected || undefined}>
      <button type="button" className="session-card inbox-item" title={ideaTitle(row)}
        aria-current={selected ? 'page' : undefined}
        onClick={() => selectIdea(row.id)}>
        <span className="session-card-top">
          <span className="session-status-dot" data-status={state.key} aria-hidden="true" />
          <strong className="session-card-title">{ideaTitle(row)}</strong>
        </span>
        {snippet && <span className="session-card-snippet">{snippet}</span>}
        <span className="session-card-meta">
          {row.created && Number.isFinite(Date.parse(row.created)) && (
            <time dateTime={row.created}>{ideaDates.format(new Date(row.created))}</time>
          )}
          <span className="history-status" data-status={state.key}>{state.label}</span>
        </span>
      </button>
      <IdeaRecordActions idea={row} />
    </div>;
  }

  if (!open) return null;

  return <>
    {narrow && <button type="button" className="session-rail-backdrop" tabIndex={-1} aria-label="收起会话列表"
      onClick={() => onToggle(false)} />}
    <aside className="session-rail" id="discussion-history" data-narrow={narrow || undefined} aria-label="思辨记录">
      <header className="session-rail-head">
        <div className="session-rail-title">
          <strong>思辨记录</strong>
          <span className="pill-counter">{ideas.length}</span>
        </div>
        <div className="inline-actions">
          <Tooltip content="新建思辨" shortcut="Ctrl+N" placement="bottom">
            <button type="button" className="quiet session-new-btn icon-label" onClick={() => {
              openNew();
              if (narrow) onToggle(false);
            }}>
              <Icon name="plus" />新建
            </button>
          </Tooltip>
          <Tooltip content="收起侧栏" shortcut="Ctrl+/" placement="bottom">
            <button type="button" className="quiet icon-only-btn" aria-label="收起侧栏"
              onClick={() => onToggle(false)}>
              <Icon name="sidebar" />
            </button>
          </Tooltip>
        </div>
      </header>

      <div className="session-rail-controls">
        <label className="search-input-box">
          <Icon name="search" />
          <input type="search" value={query} maxLength={120} placeholder="筛选思辨"
            aria-label="筛选思辨" onChange={event => setQuery(event.target.value)} />
        </label>
        <div className="session-filter-row">
          <div className="chip-filter-bar" role="group" aria-label="状态筛选">
            {[
              ['all', '全部'],
              ['pinned', '置顶'],
              ['waiting', '待答'],
              ['running', '进行中'],
            ].map(([id, label]) => <button key={id} type="button" className="filter-pill"
              aria-pressed={filter === id} onClick={() => setFilter(id)}>{label}</button>)}
          </div>
          <select className="session-sort-select" aria-label="排序方式" value={sortBy} onChange={e => setSortBy(e.target.value)}>
            <option value="recent">最新</option>
            <option value="score">高分</option>
            <option value="waiting">待答优先</option>
          </select>
        </div>
      </div>

      <nav className="session-stream inbox" id="discussion-list" aria-label="讨论列表">
        {pinned.length > 0 && <div className="session-group">
          <div className="session-group-heading"><Icon name="pin" />置顶 · {pinned.length}</div>
          {pinned.map(renderSession)}
        </div>}
        {regular.length > 0 && <div className="session-group">
          {pinned.length > 0 && <div className="session-group-heading">全部 · {regular.length}</div>}
          {regular.map(renderSession)}
        </div>}
        {!filtered.length && <div className="session-empty">
          <Icon name="discussion" />
          <p>{ideas.length ? '没有匹配的思辨' : '暂无思辨'}</p>
          {ideas.length > 0 && (query || filter !== 'all') && <button type="button" className="quiet"
            onClick={() => { setQuery(''); setFilter('all'); }}>重置筛选</button>}
        </div>}
      </nav>
      {!narrow && <SidebarResizer saved={savedWidth} onSave={onSaveWidth} />}
    </aside>
  </>;
});

export const Sidebar = memo(function Sidebar({
  ideas = [],
  mode,
  counts = {},
  openLibrary,
  openPapers,
  openNew,
  openSettings,
  quickCapture,
  openTasks,
  openStudio,
  openConversation,
  openNotes,
  openGuide,
}) {
  const [moreOpen, setMoreOpen] = useState(false);
  const [updateAvail, setUpdateAvail] = useState(null);
  const [checkingUpdate, setCheckingUpdate] = useState(false);
  const mobileRuntime = isMobileRuntime();

  useEffect(() => {
    if (!mobileRuntime) return undefined;
    const api = window.recorder;
    let live = true;
    void api?.getUpdateStatus?.().then(st => {
      if (live && st?.release?.available) setUpdateAvail(st.release);
    }).catch(() => {});
    const off = api?.onUpdateAvailable?.(rel => {
      if (live && rel?.available) setUpdateAvail(rel);
    });
    return () => { live = false; off?.(); };
  }, [mobileRuntime]);

  useEffect(() => {
    if (!moreOpen) return undefined;
    const onKey = event => {
      if (event.key === 'Escape') setMoreOpen(false);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [moreOpen]);

  const waitingCount = useMemo(() => ideas.filter(row => {
    const last = row.discussion?.at(-1);
    return ['queued', 'running'].includes(row.status) || Boolean(last?.question && !last.answer);
  }).length, [ideas]);

  const primaryItems = [
    {
      id: 'dialogue',
      prefetch: 'evidence',
      active: ['inbox', 'new', 'agent'].includes(mode),
      icon: 'socratic',
      label: '对话',
      title: '对话 · 思辨、聊天与工作',
      dot: waitingCount > 0,
      onClick: openConversation,
    },
    {
      id: 'library',
      prefetch: 'library',
      active: mode === 'library',
      icon: 'constellation',
      label: '灵感库',
      title: '灵感库',
      onClick: openLibrary,
    },
    {
      id: 'papers',
      prefetch: 'papers',
      active: mode === 'papers',
      icon: 'book',
      label: '文献',
      title: '文献库',
      onClick: openPapers,
    },
    {
      id: 'notes',
      prefetch: 'notes',
      active: mode === 'notes',
      icon: 'document',
      label: '笔记',
      title: '笔记库',
      onClick: openNotes,
    },
    {
      id: 'tasks',
      prefetch: 'tasks',
      active: mode === 'tasks',
      icon: 'queue',
      label: '任务',
      title: '后台任务',
      dot: counts.attention > 0,
      onClick: openTasks,
    },
    {
      id: 'studio',
      prefetch: 'studio',
      active: mode === 'studio',
      icon: 'layers',
      label: '制图',
      title: '科研制图',
      onClick: openStudio,
    },
  ];

  return <aside className="app-dock sidebar" aria-label="主导航">
    <Tooltip content="新建思辨" shortcut="Ctrl+N" placement="right">
      <button type="button" className="dock-compose-cta new" aria-label="新建思辨"
        aria-current={mode === 'new' ? 'page' : undefined}
        onPointerEnter={() => prefetchRoute('command')}
        onFocus={() => prefetchRoute('command')}
        onClick={openNew}>
        <Icon name="compose" />
        <span>新建</span>
      </button>
    </Tooltip>

    <nav className="dock-primary-nav sidebar-nav" aria-label="工作区模块">
      {primaryItems.map(item => <Tooltip key={item.id} content={item.title} shortcut={item.shortcut} placement="right">
        <button type="button"
          className={`dock-item nav-entry ${item.id}-link`}
          aria-label={item.title}
          aria-current={item.active ? 'page' : undefined}
          onPointerEnter={() => { if (item.prefetch) prefetchRoute(item.prefetch); }}
          onFocus={() => { if (item.prefetch) prefetchRoute(item.prefetch); }}
          onClick={item.onClick}>
          <span className="dock-icon-frame">
            <Icon name={item.icon} />
            {item.dot && <em className="dock-status-dot" aria-hidden="true" />}
          </span>
          <span className="dock-label sidebar-label">{item.label}</span>
        </button>
      </Tooltip>)}
    </nav>

    <footer className="dock-utility-nav sidebar-footer" aria-label="工具与设置">
      <Tooltip content="快速记录" shortcut="Ctrl+Shift+Space" placement="right">
        <button type="button" className="dock-item nav-entry capture-link" aria-label="快速记录"
          aria-current={mode === 'capture' ? 'page' : undefined}
          onPointerEnter={() => prefetchRoute('command')}
          onFocus={() => prefetchRoute('command')}
          onClick={() => quickCapture(false)}>
          <span className="dock-icon-frame"><Icon name="bolt" /></span>
          <span className="dock-label sidebar-label">快速记录</span>
        </button>
      </Tooltip>
      <Tooltip content="使用指南" placement="right">
        <button type="button" className="dock-item nav-entry" aria-label="使用指南"
          aria-current={mode === 'guide' ? 'page' : undefined}
          onPointerEnter={() => prefetchRoute('guide')}
          onFocus={() => prefetchRoute('guide')}
          onClick={openGuide}>
          <span className="dock-icon-frame"><Icon name="guide" /></span>
          <span className="dock-label sidebar-label">指南</span>
        </button>
      </Tooltip>
      <Tooltip content="偏好设置" placement="right">
        <button type="button" className="dock-item nav-entry" aria-label="偏好设置"
          aria-current={mode === 'settings' ? 'page' : undefined}
          onPointerEnter={() => prefetchRoute('settings')}
          onFocus={() => prefetchRoute('settings')}
          onClick={openSettings}>
          <span className="dock-icon-frame"><Icon name="preferences" /></span>
          <span className="dock-label sidebar-label">设置</span>
        </button>
      </Tooltip>
    </footer>

    {mobileRuntime && <button
      type="button"
      className="dock-item mobile-more-trigger"
      aria-label="更多模块与设置"
      aria-expanded={moreOpen}
      aria-current={['tasks', 'studio', 'guide', 'settings', 'capture'].includes(mode) ? 'page' : undefined}
      onClick={() => setMoreOpen(v => !v)}
    >
      <span className="dock-icon-frame">
        <Icon name="more" />
        {(counts.attention > 0 || updateAvail?.available) && <em className="dock-status-dot" aria-hidden="true" />}
      </span>
      <span className="dock-label sidebar-label">更多</span>
    </button>}

    {mobileRuntime && moreOpen && typeof document !== 'undefined' && createPortal(
      <div className="mobile-more-portal">
        <button
          type="button"
          className="mobile-more-backdrop"
          tabIndex={-1}
          aria-label="关闭菜单"
          onClick={() => setMoreOpen(false)}
        />
        <div className="mobile-more-sheet" role="dialog" aria-modal="true" aria-label="更多功能">
          <div className="mobile-more-handle" aria-hidden="true" />
          <header className="mobile-more-head">
            <strong>全部工具</strong>
            <button type="button" className="quiet icon-only-btn" aria-label="关闭" onClick={() => setMoreOpen(false)}>
              <Icon name="close" />
            </button>
          </header>
          <button type="button" className="primary mobile-more-cta" onClick={() => { setMoreOpen(false); openNew(); }}>
            <Icon name="compose" />
            <span>新建思辨</span>
          </button>
          <div className="mobile-more-grid">
            <button type="button" className="mobile-more-tile" onClick={() => { setMoreOpen(false); quickCapture(false); }}>
              <Icon name="bolt" />
              <span>快速记录</span>
            </button>
            <button type="button" className="mobile-more-tile" data-active={mode === 'tasks' || undefined}
              onClick={() => { setMoreOpen(false); openTasks(); }}>
              <Icon name="queue" />
              <span>后台任务{counts.attention > 0 ? ` (${counts.attention})` : ''}</span>
            </button>
            <button type="button" className="mobile-more-tile" data-active={mode === 'studio' || undefined}
              onClick={() => { setMoreOpen(false); openStudio(); }}>
              <Icon name="layers" />
              <span>科研制图</span>
            </button>
            <button type="button" className="mobile-more-tile" data-active={mode === 'guide' || undefined}
              onClick={() => { setMoreOpen(false); openGuide(); }}>
              <Icon name="guide" />
              <span>使用指南</span>
            </button>
            <button type="button" className="mobile-more-tile" data-active={Boolean(updateAvail?.available) || undefined}
              disabled={checkingUpdate}
              onClick={async () => {
                if (updateAvail?.available) {
                  setMoreOpen(false);
                  void window.recorder?.downloadReleaseUpdate?.().catch(() => openSettings());
                  return;
                }
                setCheckingUpdate(true);
                try {
                  const res = await window.recorder?.checkRelease?.();
                  if (res?.available) setUpdateAvail(res);
                  else { setMoreOpen(false); openSettings(); }
                } catch {
                  setMoreOpen(false);
                  openSettings();
                } finally {
                  setCheckingUpdate(false);
                }
              }}>
              <Icon name="refresh" />
              <span>{updateAvail?.available ? `更新 v${updateAvail.latest}` : checkingUpdate ? '检查中…' : '检查更新'}</span>
            </button>
            <button type="button" className="mobile-more-tile" data-active={mode === 'settings' || undefined}
              onClick={() => { setMoreOpen(false); openSettings(); }}>
              <Icon name="preferences" />
              <span>偏好设置</span>
            </button>
          </div>
        </div>
      </div>,
      document.body,
    )}
  </aside>;
});
