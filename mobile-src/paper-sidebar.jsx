import { SparkCarousel } from './ui/carousel.jsx';
import { MetricNumber } from './ui/metric-number.jsx';
import { Tooltip } from './ui/floating.jsx';
import { useEffect, useMemo, useState } from 'react';
import { Icon } from './icons.jsx';
import { DroppableCategoryTarget } from './ui/sortable-dnd.jsx';

function buildTree(categories) {
  const map = new Map(categories.map(category => [category.id, { ...category, children: [] }]));
  const roots = [];
  for (const category of map.values()) {
    if (category.parentId && map.has(category.parentId)) map.get(category.parentId).children.push(category);
    else roots.push(category);
  }
  return roots;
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

const presetColors = ['#4a558c', '#2f5f91', '#236954', '#8c5623', '#a64b4b', '#6c568c'];

function ReadingShelf({ papers, onOpen, done }) {
  const [index, setIndex] = useState(0);
  const queue = useMemo(() => papers.filter(p => p.read_status === 'reading' && p.status === 'ready').slice(0, 8), [papers]);
  if (!papers.length) return null;
  const percent = Math.round(done * 100 / papers.length);
  const active = Math.min(index, queue.length - 1);
  return <section className="reading-shelf" aria-label="阅读概况">
    <div className="reading-shelf-heading">
      <span>已读进度</span>
      <Tooltip content={'已读 ' + done + ' / ' + papers.length + ' 篇'} placement="right">
        <span tabIndex={0}><MetricNumber value={percent} suffix="%" /></span>
      </Tooltip>
    </div>
    <progress max={papers.length} value={done} aria-label="已读文献" />
    {queue.length > 0 && <SparkCarousel items={queue} activeIndex={active}
      onIndexChange={setIndex} showDots={false} className="reading-slider"
      renderSlide={(paper, i) => <button type="button" className="reading-slide"
        tabIndex={i === active ? 0 : -1} title={paper.title} onClick={() => onOpen(paper.id)}>
        <span><Icon name="book" />在读文献 {queue.length > 1 && (i + 1) + '/' + queue.length}</span>
        <strong>{paper.title || paper.filename}</strong>
        <small>{[paper.venue, paper.year].filter(Boolean).join(' · ') || paper.author}</small>
      </button>} />}
  </section>;
}

export function PaperSidebar({
  onOpen,
  papers,
  categories,
  filter,
  setFilter,
  onSaveCategory,
  onRemoveCategory,
  onAssign,
  ratingConfig,
  onRatingConfig,
}) {
  const [expanded, setExpanded] = useState(() => new Set(categories.filter(category => !category.parentId).map(category => category.id)));
  const [editing, setEditing] = useState(null);
  const [dragOverId, setDragOverId] = useState('');
  const [error, setError] = useState('');
  const [secret, setSecret] = useState('');
  const [keyNotice, setKeyNotice] = useState('');

  const tree = useMemo(() => buildTree(categories), [categories]);
  const counts = useMemo(() => {
    const map = new Map();
    for (const category of categories) {
      const ids = descendantIds(categories, category.id);
      map.set(category.id, papers.filter(paper => paper.categoryIds?.some(id => ids.has(id))).length);
    }
    return map;
  }, [categories, papers]);

  const done = papers.filter(paper => paper.read_status === 'done').length;
  const smart = [
    ['all', '全部', 'library', papers.length],
    ['unread', '未读', 'document', papers.filter(paper => paper.read_status === 'unread' || !paper.read_status).length],
    ['reading', '在读', 'book', papers.filter(paper => paper.read_status === 'reading').length],
    ['done', '已读', 'check', done],
    ['starred', '星标', 'star', papers.filter(paper => paper.favorite).length],
    ['uncat', '未分类', 'tag', papers.filter(paper => !paper.categoryIds?.length).length],
  ];

  useEffect(() => {
    setExpanded(previous => {
      if (categories.every(category => category.parentId || previous.has(category.id))) return previous;
      const next = new Set(previous);
      for (const category of categories) if (!category.parentId) next.add(category.id);
      return next;
    });
  }, [categories.length]);

  async function save(event) {
    event.preventDefault();
    if (!editing?.name?.trim()) return;
    setError('');
    try {
      await onSaveCategory({
        id: editing.id,
        name: editing.name.trim(),
        parentId: editing.parentId || null,
        color: editing.color || '',
      });
      setEditing(null);
    } catch (err) { setError(err.message); }
  }

  const [confirmCatId, setConfirmCatId] = useState('');
  const [removingCatId, setRemovingCatId] = useState('');
  const [confirmClearKey, setConfirmClearKey] = useState(false);

  useEffect(() => {
    if (!confirmCatId && !confirmClearKey) return undefined;
    function cancel(event) {
      if (event.key !== 'Escape') return;
      setConfirmCatId('');
      setConfirmClearKey(false);
    }
    window.addEventListener('keydown', cancel);
    return () => window.removeEventListener('keydown', cancel);
  }, [confirmCatId, confirmClearKey]);

  const invalidParentIds = useMemo(
    () => (editing?.id ? descendantIds(categories, editing.id) : new Set()),
    [categories, editing?.id]
  );

  async function remove(category) {
    if (removingCatId) return;
    if (confirmCatId !== category.id) {
      setConfirmCatId(category.id);
      return;
    }
    setConfirmCatId('');
    setRemovingCatId(category.id);
    setError('');
    try {
      const removedIds = descendantIds(categories, category.id);
      await onRemoveCategory(category.id);
      if (editing && (removedIds.has(editing.id) || removedIds.has(editing.parentId))) setEditing(null);
    }
    catch (err) { setError(String(err?.message || err || '').replace(/^Error invoking remote method '[^']+': Error: /, '')); }
    finally { setRemovingCatId(''); }
  }

  async function saveKey(event) {
    event.preventDefault();
    setKeyNotice('');
    try {
      await onRatingConfig({ secret });
      setSecret('');
      setKeyNotice('已保存密钥。');
    } catch (err) { setKeyNotice(err.message); }
  }

  function renderNodes(nodes, depth = 0) {
    return nodes.map(category => {
      const open = expanded.has(category.id);
      const hasChildren = category.children.length > 0;
      const active = filter === 'cat:' + category.id;
      return <div className="category-node" key={category.id}>
        <DroppableCategoryTarget categoryId={category.id}>
          {({ setNodeRef, isOver }) => (
            <div ref={setNodeRef}
              className={isOver ? 'category-row ss-dnd-drop-active' : 'category-row'}
              data-active={active || undefined}
              data-confirm={confirmCatId === category.id || undefined}
              data-dragover={isOver || dragOverId === category.id || undefined}
              style={{ '--depth': depth }}
              onDragOver={event => {
                event.preventDefault();
                if (dragOverId !== category.id) setDragOverId(category.id);
              }}
              onDragLeave={() => { if (dragOverId === category.id) setDragOverId(''); }}
              onDrop={event => {
                const paperId = event.dataTransfer.getData('text/paper-id');
                event.preventDefault();
                setDragOverId('');
                if (paperId) void onAssign(paperId, category.id, true).catch(err => setError(err.message));
              }}>
              <button className="category-twisty" type="button" aria-label={open ? '收起子分类' : '展开子分类'}
                disabled={!hasChildren} onClick={() => setExpanded(previous => {
                  const next = new Set(previous);
                  if (next.has(category.id)) next.delete(category.id);
                  else next.add(category.id);
                  return next;
                })}>
                {hasChildren ? <Icon name={open ? 'chevronDown' : 'chevronRight'} /> : <span className="twisty-placeholder" />}
              </button>
              <button className="category-main" type="button" title={category.name} onClick={() => setFilter('cat:' + category.id)}>
                <span className="color-dot" style={{ background: category.color || 'var(--accent)' }} />
                <span className="category-name">{category.name}</span>
                <span className="category-count">{counts.get(category.id) || 0}</span>
              </button>
              <span className="category-actions">
                <button type="button" title="新建子分类" onClick={() => { setError(''); setEditing({ name: '', parentId: category.id, color: presetColors[0] }); }}>
                  <Icon name="plus" />
                </button>
                <button type="button" title="编辑分类" onClick={() => { setError(''); setEditing({
                  id: category.id,
                  name: category.name,
                  parentId: category.parentId || '',
                  color: category.color || presetColors[0],
                }); }}>
                  <Icon name="compose" />
                </button>
                <button type="button" disabled={Boolean(removingCatId)}
                  data-confirm={confirmCatId === category.id || undefined}
                  title={confirmCatId === category.id ? '再次点击确认删除（不删论文），Esc 取消' : '删除分类'}
                  aria-label={confirmCatId === category.id ? '确认删除 ' + category.name : '删除 ' + category.name}
                  aria-pressed={confirmCatId === category.id}
                  onClick={() => void remove(category)}>
                  <Icon name="trash" />
                </button>
              </span>
            </div>
          )}
        </DroppableCategoryTarget>
        {hasChildren && open && renderNodes(category.children, depth + 1)}
      </div>;
    });
  }

  return <aside className="paper-library-side" aria-label="论文库导航">
    <ReadingShelf papers={papers} done={done} onOpen={onOpen} />
    <nav className="paper-nav" aria-label="论文筛选">
      <div className="paper-side-section-label">筛选</div>
      {smart.map(([id, label, icon, count]) => <button key={id} type="button" className="paper-nav-item"
        aria-current={filter === id ? 'page' : undefined} onClick={() => setFilter(id)}>
        <Icon name={icon} />
        <span>{label}</span>
        <span className="paper-nav-count">{count}</span>
      </button>)}
    </nav>

    <section className="paper-categories" aria-label="分类">
      <header className="paper-categories-head">
        <span className="paper-side-section-label">分类</span>
        <button type="button" className="quiet icon-label" title="新建顶级分类"
          onClick={() => { setError(''); setEditing({ name: '', parentId: '', color: presetColors[0] }); }}>
          <Icon name="plus" />新建
        </button>
      </header>

      {editing && <form className="category-form" onSubmit={event => void save(event)}>
        <label>分类名称
          <input autoFocus maxLength={60} value={editing.name}
            onChange={event => setEditing({ ...editing, name: event.target.value })} placeholder="分类名称" />
        </label>
        <label>上级目录
          <select value={editing.parentId || ''}
            onChange={event => setEditing({ ...editing, parentId: event.target.value })}>
            <option value="">无（顶级分类）</option>
            {categories.filter(category => !invalidParentIds.has(category.id)).map(category =>
              <option key={category.id} value={category.id}>{category.name}</option>)}
          </select>
        </label>
        <div className="category-color-row">
          <div className="color-preset-dots" role="group" aria-label="快捷颜色">
            {presetColors.map(hex => <button key={hex} type="button" className="preset-color-btn"
              style={{ background: hex }} aria-pressed={(editing.color || presetColors[0]) === hex}
              onClick={() => setEditing({ ...editing, color: hex })} />)}
          </div>
          <input type="color" aria-label="自定义分类颜色" value={editing.color || presetColors[0]}
            onChange={event => setEditing({ ...editing, color: event.target.value })} />
        </div>
        <div className="inline-actions">
          <button type="submit" className="primary" disabled={!editing.name.trim()}>保存</button>
          <button type="button" className="quiet" onClick={() => { setEditing(null); setError(''); }}>取消</button>
        </div>
      </form>}

      {tree.length
        ? <div className="category-tree-list">{renderNodes(tree)}</div>
        : <p className="sidebar-empty">暂无分类</p>}
      {confirmCatId && <p className="category-delete-confirm" role="status">
        再点一次删除「{categories.find(category => category.id === confirmCatId)?.name || '该分类'}」。子分类也会删除，论文会保留。Esc 取消。
      </p>}
      {error && <p className="error" role="alert">{error}</p>}
    </section>

    <details className="library-category-settings">
      <summary><Icon name="sliders" />期刊分区密钥</summary>
      <p className="muted">
        {ratingConfig?.hasEasyScholar ? 'easyScholar 密钥已配置' : 'easyScholar 密钥（选填）'}
      </p>
      <form className="easyscholar-form" onSubmit={event => void saveKey(event)}>
        <label className="visually-hidden" htmlFor="easyscholar-secret">easyScholar 密钥</label>
        <input id="easyscholar-secret" type="password" autoComplete="off" maxLength={200} value={secret}
          placeholder={ratingConfig?.hasEasyScholar ? '已保存' : 'easyScholar Secret'}
          onChange={event => setSecret(event.target.value)} />
        <div className="inline-actions">
          <button className="quiet" disabled={!secret}>保存</button>
          {ratingConfig?.hasEasyScholar && <button type="button" className={confirmClearKey ? 'quiet error' : 'quiet'}
            onClick={() => {
              if (!confirmClearKey) {
                setConfirmClearKey(true);
                return;
              }
              setConfirmClearKey(false);
              void onRatingConfig({ clear: true })
                .then(() => setKeyNotice('已移除密钥。'))
                .catch(err => setKeyNotice(err.message));
            }}>{confirmClearKey ? '确认移除' : '移除密钥'}</button>}
        </div>
      </form>
      {keyNotice && <p className="success" role="status">{keyNotice}</p>}
    </details>
  </aside>;
}
