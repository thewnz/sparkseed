import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { Icon } from './icons.jsx';
import { ideaDates, ideaDisplayStatus, ideaLead, ideaPreview, ideaTitle } from './idea-text.mjs';

const api = window.recorder;
const scopes = [
  ['all', '全部'],
  ['ideas', '灵感库'],
  ['papers', '文献库'],
  ['notes', '笔记库'],
  ['actions', '操作'],
];

export function CommandPalette({
  open,
  onClose,
  ideas = [],
  shortcut = 'Ctrl+Shift+Space',
  onOpenIdea,
  onOpenLibraryIdea,
  onNavigate,
  onQuickCapture,
  onVoiceCapture,
  onCycleTheme,
  onToggleGlass,
  glassEnabled = true,
  onOpenSettings,
}) {
  const dialog = useRef(null);
  const input = useRef(null);
  const listRef = useRef(null);
  const [query, setQuery] = useState('');
  const [scope, setScope] = useState('all');
  const [activeIndex, setActiveIndex] = useState(0);
  const [papers, setPapers] = useState([]);
  const [notes, setNotes] = useState([]);
  const [recentQueries, setRecentQueries] = useState([]);

  useLayoutEffect(() => {
    if (!open) return;
    const element = dialog.current;
    if (element && !element.open) element.showModal();
    setQuery('');
    setScope('all');
    setActiveIndex(0);
    requestAnimationFrame(() => input.current?.focus());
    return () => { if (element?.open) element.close(); };
  }, [open]);

  useEffect(() => {
    if (!open) return;
    let live = true;
    void api.listPapers?.().then(rows => { if (live && Array.isArray(rows)) setPapers(rows); }, () => {});
    void api.listNotes?.().then(rows => { if (live && Array.isArray(rows)) setNotes(rows); }, () => {});
    return () => { live = false; };
  }, [open]);

  const commands = useMemo(() => {
    const term = query.trim().toLowerCase();
    const actions = [
      {
        id: 'act:new', scope: 'actions', group: '快捷操作', icon: 'compose',
        title: '新建思辨', kbd: 'Ctrl+N',
        previewTitle: '新建思辨',
        run: () => onNavigate('new'),
      },
      {
        id: 'act:capture', scope: 'actions', group: '快捷操作', icon: 'bolt',
        title: '快速记录', kbd: shortcut || 'Ctrl+Shift+Space',
        previewTitle: '快速记录',
        run: () => onQuickCapture(false),
      },
      {
        id: 'act:voice', scope: 'actions', group: '快捷操作', icon: 'microphone',
        title: '语音记录',
        previewTitle: '语音记录',
        run: () => onVoiceCapture(),
      },
      {
        id: 'nav:agent', scope: 'actions', group: '工作区', icon: 'agent',
        title: 'Agent',
        previewTitle: 'Agent',
        run: () => onNavigate('agent'),
      },
      {
        id: 'nav:library', scope: 'actions', group: '工作区', icon: 'constellation',
        title: '灵感库', badge: `${ideas.length} 条`,
        previewTitle: '灵感库',
        previewBody: `${ideas.length} 条`,
        run: () => onNavigate('library'),
      },
      {
        id: 'nav:papers', scope: 'actions', group: '工作区', icon: 'book',
        title: '文献库', badge: `${papers.length} 篇`,
        previewTitle: '文献库',
        previewBody: `${papers.length} 篇`,
        run: () => onNavigate('papers'),
      },
      {
        id: 'nav:notes', scope: 'actions', group: '工作区', icon: 'document',
        title: '笔记库', badge: `${notes.length} 篇`,
        previewTitle: '笔记库',
        previewBody: `${notes.length} 篇`,
        run: () => onNavigate('notes'),
      },
      {
        id: 'nav:tasks', scope: 'actions', group: '工作区', icon: 'queue',
        title: '后台任务',
        previewTitle: '后台任务',
        run: () => onNavigate('tasks'),
      },
      {
        id: 'nav:studio', scope: 'actions', group: '工作区', icon: 'layers',
        title: '科研制图',
        previewTitle: '科研制图',
        run: () => onNavigate('studio'),
      },
      {
        id: 'act:theme', scope: 'actions', group: '设置', icon: 'appearance',
        title: '切换主题',
        previewTitle: '切换主题',
        run: () => onCycleTheme(),
      },
      ...(onToggleGlass ? [{
        id: 'act:glass', scope: 'actions', group: '设置', icon: 'stars',
        title: glassEnabled ? '关闭玻璃材质' : '开启玻璃材质',
        previewTitle: glassEnabled ? '关闭玻璃材质' : '开启玻璃材质',
        run: () => onToggleGlass(),
      }] : []),
      {
        id: 'set:agents', scope: 'actions', group: '设置', icon: 'agent',
        title: 'Agent 接入',
        previewTitle: 'Agent 接入',
        run: () => onOpenSettings('agents'),
      },
      {
        id: 'set:memory', scope: 'actions', group: '设置', icon: 'memory',
        title: '研究记忆',
        previewTitle: '研究记忆',
        run: () => onOpenSettings('research'),
      },
      {
        id: 'nav:guide', scope: 'actions', group: '设置', icon: 'guide',
        title: '使用指南',
        previewTitle: '使用指南',
        run: () => onNavigate('guide'),
      },
    ];

    const ideaItems = ideas.map(item => {
      const state = ideaDisplayStatus(item);
      return {
        id: 'idea:' + item.id,
        scope: 'ideas',
        group: '灵感库',
        icon: item.pinned_at ? 'pin' : 'discussion',
        title: ideaTitle(item),
        subtitle: ideaLead(item) || item.paper || '',
        badge: state.label,
        previewTitle: ideaTitle(item),
        previewMeta: [item.created && !Number.isNaN(Date.parse(item.created)) ? ideaDates.format(new Date(item.created)) : '', item.paper, `${item.discussion?.length || 0} 轮`].filter(Boolean),
        previewBody: item.analysis?.abstract || item.body || ideaPreview(item) || '暂无详细正文',
        run: () => onOpenIdea(item.id),
        secondary: () => onOpenLibraryIdea(item.id),
      };
    });

    const paperItems = papers.map(paper => ({
      id: 'paper:' + paper.id,
      scope: 'papers',
      group: '文献库',
      icon: 'book',
      title: paper.title,
      subtitle: [paper.author, paper.year, paper.venue].filter(Boolean).join(' · ') || '',
      badge: paper.status === 'linked' ? '题录' : 'PDF',
      previewTitle: paper.title,
      previewMeta: [paper.author, paper.year, paper.venue, paper.doi].filter(Boolean),
      previewBody: paper.abstract || '暂无摘要',
      run: () => onNavigate('papers', paper.id),
    }));

    const noteItems = notes.map(note => ({
      id: 'note:' + note.id,
      scope: 'notes',
      group: '笔记库',
      icon: 'document',
      title: note.title || '未命名笔记',
      subtitle: (note.text || '').slice(0, 72) || '空白笔记',
      badge: note.sourceType === 'idea' ? '讨论归档' : '笔记',
      previewTitle: note.title || '未命名笔记',
      previewMeta: (note.tags || []).map(t => `#${t}`),
      previewBody: (note.text || '').slice(0, 420) || '空白笔记',
      run: () => onNavigate('notes', note.id),
    }));

    const scopedPool = scope === 'ideas' ? ideaItems
      : scope === 'papers' ? paperItems
        : scope === 'notes' ? noteItems
          : scope === 'actions' ? actions
            : term ? [...ideaItems, ...paperItems, ...noteItems, ...actions]
              : [...actions, ...ideaItems.slice(0, 4), ...paperItems.slice(0, 3), ...noteItems.slice(0, 3)];

    if (!term) return scopedPool.slice(0, 32);
    return scopedPool.filter(item =>
      (item.title + ' ' + (item.subtitle || '') + ' ' + item.group + ' ' + (item.previewMeta?.join(' · ') || '')).toLowerCase().includes(term)
    ).slice(0, 32);
  }, [query, scope, ideas, papers, notes, shortcut, glassEnabled, onToggleGlass, onNavigate, onQuickCapture, onVoiceCapture, onCycleTheme, onOpenSettings, onOpenIdea, onOpenLibraryIdea]);

  useEffect(() => {
    setActiveIndex(0);
  }, [query, scope]);

  useEffect(() => {
    if (!open) return;
    listRef.current?.querySelector('.command-palette-item[data-selected="true"]')?.scrollIntoView({ block: 'nearest' });
  }, [activeIndex, open]);

  useEffect(() => {
    if (!open) return;
    function onWindowKeyDown(event) {
      if (event.isComposing || event.keyCode === 229) return;
      if (event.key === 'Escape') {
        event.preventDefault();
        onClose();
      }
    }
    window.addEventListener('keydown', onWindowKeyDown);
    return () => window.removeEventListener('keydown', onWindowKeyDown);
  }, [open, onClose]);

  if (!open) return null;

  const grouped = [];
  for (const item of commands) {
    const last = grouped.at(-1);
    if (!last || last.group !== item.group) grouped.push({ group: item.group, items: [item] });
    else last.items.push(item);
  }

  const activeItem = commands[activeIndex] || commands[0];

  function execute(item) {
    if (!item) return;
    const term = query.trim();
    if (term) setRecentQueries(previous => [term, ...previous.filter(value => value !== term)].slice(0, 5));
    onClose();
    item.run();
  }

  function cycleScope() {
    const idx = scopes.findIndex(([id]) => id === scope);
    setScope(scopes[(idx + 1) % scopes.length][0]);
  }

  let flatCursor = -1;

  return createPortal(<dialog ref={dialog} className="command-palette-dialog" aria-label="全局检索与命令面板"
    onCancel={event => { event.preventDefault(); onClose(); }}
    onClick={event => {
      if (event.target === event.currentTarget) onClose();
    }}>
    <div className="command-palette-shell" onKeyDown={event => {
      if (event.nativeEvent?.isComposing || event.keyCode === 229) return;
      if (event.key === 'Escape') { event.preventDefault(); onClose(); return; }
      if (event.key === 'Tab') { event.preventDefault(); cycleScope(); return; }
      if (event.key === 'ArrowDown') {
        event.preventDefault();
        setActiveIndex(current => commands.length ? (current + 1) % commands.length : 0);
      } else if (event.key === 'ArrowUp') {
        event.preventDefault();
        setActiveIndex(current => commands.length ? (current - 1 + commands.length) % commands.length : 0);
      } else if (event.key === 'Enter' && activeItem && !event.target?.closest?.('button:not(.command-palette-item)')) {
        event.preventDefault();
        execute(activeItem);
      }
    }}>
      <header className="command-palette-search">
        <Icon name="search" />
        <input ref={input} type="search" value={query} maxLength={160}
          placeholder="搜索"
          aria-label="搜索"
          onChange={event => setQuery(event.target.value)} />
        <kbd>ESC</kbd>
      </header>

      <div className="command-palette-scopes" role="tablist" aria-label="检索范围">
        {scopes.map(([id, label]) => <button key={id} type="button" role="tab"
          aria-selected={scope === id} className="filter-pill"
          onClick={() => { setScope(id); input.current?.focus(); }}>{label}</button>)}
      </div>

      <div className="command-palette-body">
        <div className="command-palette-list" ref={listRef} role="listbox" aria-label="检索与命令结果">
          {!query.trim() && recentQueries.length > 0 && <div className="command-palette-recent" aria-label="最近搜索">
            <span>最近搜索</span>
            {recentQueries.map(term => <button key={term} type="button" className="quiet" onClick={() => { setQuery(term); input.current?.focus(); }}>{term}</button>)}
          </div>}
          {grouped.length ? grouped.map((section, sectionIndex) => <div className="command-palette-group" key={section.group + ':' + sectionIndex}>
            <div className="command-palette-group-label">{section.group}</div>
            {section.items.map(item => {
              flatCursor += 1;
              const index = flatCursor;
              const selected = index === activeIndex;
              return <button key={item.id} type="button" role="option" aria-selected={selected}
                className="command-palette-item" data-selected={selected}
                onPointerEnter={() => setActiveIndex(index)}
                onClick={() => execute(item)}>
                <span className="command-item-icon"><Icon name={item.icon} /></span>
                <span className="command-item-body">
                  <strong>{item.title}</strong>
                  {item.subtitle && <small>{item.subtitle}</small>}
                </span>
                {item.badge && <span className="command-item-badge">{item.badge}</span>}
                {item.kbd && <kbd>{item.kbd}</kbd>}
              </button>;
            })}
          </div>) : <div className="command-palette-empty">
            <Icon name="search" />
            <p>无匹配结果</p>
          </div>}
        </div>

        <aside className="command-palette-preview" aria-label="条目预览">
          {activeItem ? <>
            <div className="command-preview-head">
              <span className="command-preview-group command-item-badge">{activeItem.group}</span>
              {activeItem.badge && <span className="command-item-badge">{activeItem.badge}</span>}
            </div>
            <h3>{activeItem.previewTitle || activeItem.title}</h3>
            {activeItem.previewMeta?.length > 0 && <div className="command-preview-meta">
              {activeItem.previewMeta.map((value, index) => <span className="command-item-badge" key={index}>{value}</span>)}
            </div>}
            {(activeItem.previewBody || activeItem.subtitle) && <p className="command-preview-body">{activeItem.previewBody || activeItem.subtitle}</p>}
            <div className="command-preview-hint"><kbd>Enter</kbd><kbd>Tab</kbd></div>
            <div className="command-preview-actions">
              <button type="button" className="primary icon-label" onClick={() => execute(activeItem)}>
                打开 <Icon name="forward" />
              </button>
              {activeItem.secondary && <button type="button" className="quiet icon-label" onClick={() => {
                onClose();
                activeItem.secondary();
              }}>
                <Icon name="constellation" />在灵感库查看
              </button>}
            </div>
          </> : <p className="muted">未选择条目</p>}
        </aside>
      </div>

      <footer className="command-palette-footer">
        <span><kbd>↑</kbd><kbd>↓</kbd></span>
        <span><kbd>Tab</kbd></span>
        <span><kbd>Enter</kbd></span>
        <span><kbd>Ctrl+K</kbd></span>
      </footer>
    </div>
  </dialog>, document.body);
}
