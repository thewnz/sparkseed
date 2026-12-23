import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { Icon } from './icons.jsx';
import { ideaDates, ideaDisplayStatus, ideaLead, ideaPreview, ideaTitle } from './idea-text.mjs';

const api = window.recorder;
const scopes = [
  ['all', '全部'],
  ['ideas', '想法'],
  ['papers', '文献'],
  ['notes', '笔记'],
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
        title: '新建对话', subtitle: '从一句想法、引文或问题开始追问', kbd: 'Ctrl+N',
        previewTitle: '新建研究对话',
        previewBody: '支持文字、语音听写、剪贴板引文与论文页码定位，随时发起新一轮追问或记录。',
        run: () => onNavigate('new'),
      },
      {
        id: 'act:capture', scope: 'actions', group: '快捷操作', icon: 'bolt',
        title: '快速记录（不离开当前页）', subtitle: '弹出轻量记录窗，保存后自动回到原位置', kbd: shortcut || 'Ctrl+Shift+Space',
        previewTitle: '全局快速记录',
        previewBody: '适合阅读或思考过程中快速记录片段灵感、粘贴引文或语音速记。',
        run: () => onQuickCapture(false),
      },
      {
        id: 'act:voice', scope: 'actions', group: '快捷操作', icon: 'microphone',
        title: '语音快记（说完即存）', subtitle: '调用本机语音听写并自动保存为新想法',
        previewTitle: '语音速记',
        previewBody: '通过 Windows 本机语音识别转写并直接保存，不打断当前工作流。',
        run: () => onVoiceCapture(),
      },
      {
        id: 'nav:agent', scope: 'actions', group: '切换工作区', icon: 'agent',
        title: '打开 Agent 工作台', subtitle: '对话模式与本地工作模式（MCP / 技能 / 电脑操控）',
        previewTitle: 'Agent 工作台',
        previewBody: '在纯对话与具备 MCP 工具、技能及可选桌面操控的工作模式之间无缝切换。',
        run: () => onNavigate('agent'),
      },
      {
        id: 'nav:library', scope: 'actions', group: '切换工作区', icon: 'constellation',
        title: '打开灵感库', subtitle: `卡片画廊、清单与关联星图 · 共 ${ideas.length} 条`,
        previewTitle: '灵感库',
        previewBody: '按可用度、重要性和研究价值评估想法，支持画廊、列表和关系星图三种视图。',
        run: () => onNavigate('library'),
      },
      {
        id: 'nav:papers', scope: 'actions', group: '切换工作区', icon: 'book',
        title: '打开文献库', subtitle: `本地 PDF、在线检索、跨篇对比与 LaTeX 写作 · 共 ${papers.length} 篇`,
        previewTitle: '文献库',
        previewBody: '管理本地 PDF 与题录，支持原译对照精读、划词批注、引文追踪和跨篇矩阵对比。',
        run: () => onNavigate('papers'),
      },
      {
        id: 'nav:notes', scope: 'actions', group: '切换工作区', icon: 'document',
        title: '打开笔记库', subtitle: `结构化研究笔记与讨论归档 · 共 ${notes.length} 篇`,
        previewTitle: '笔记库',
        previewBody: '汇总讨论中的随手记与独立撰写的研究手稿，支持专注写作模式与学术模板。',
        run: () => onNavigate('notes'),
      },
      {
        id: 'nav:tasks', scope: 'actions', group: '切换工作区', icon: 'queue',
        title: '打开任务队列', subtitle: '查看文献初查、深查与整理进度',
        previewTitle: '研究任务队列',
        previewBody: '追踪后台文献查证、跨轮整理任务及待确认的查证问题。',
        run: () => onNavigate('tasks'),
      },
      {
        id: 'nav:studio', scope: 'actions', group: '切换工作区', icon: 'layers',
        title: '打开科研制图', subtitle: 'AI 出图与 Draw.io 画板',
        previewTitle: '科研制图工作台',
        previewBody: 'AI 制图负责数据图、流程图、概念图和演示文稿；Draw.io 画板单独分页，用来手绘和导出图稿。',
        run: () => onNavigate('studio'),
      },
      {
        id: 'act:theme', scope: 'actions', group: '外观与设置', icon: 'appearance',
        title: '切换界面主题', subtitle: '在浅色、纸张、石墨、纯黑之间切换',
        previewTitle: '外观主题切换',
        previewBody: '即时切换 4 套低疲劳主题配色，保持内容与草稿状态不变。',
        run: () => onCycleTheme(),
      },
      ...(onToggleGlass ? [{
        id: 'act:glass', scope: 'actions', group: '外观与设置', icon: 'stars',
        title: glassEnabled ? '切换为经典实面材质' : '开启通透纸面玻璃材质',
        subtitle: glassEnabled ? '关闭毛玻璃通透层次，回归经典纯纸实面' : '为顶栏、浮窗与悬浮胶囊开启柔和磨砂玻璃质感',
        previewTitle: '界面材质切换',
        previewBody: '在「通透纸面玻璃」与「经典纯纸实面」之间一键切换，阅读正文与画布始终保持锐利清晰。',
        run: () => onToggleGlass(),
      }] : []),
      {
        id: 'set:agents', scope: 'actions', group: '外观与设置', icon: 'agent',
        title: 'Agent 与模型设置', subtitle: '管理本机 CLI 与兼容 API 连接',
        previewTitle: 'Agent 接入管理',
        previewBody: '配置 Codex、Claude Code、DeepSeek、OpenAI 等兼容接口。',
        run: () => onOpenSettings('agents'),
      },
      {
        id: 'set:memory', scope: 'actions', group: '外观与设置', icon: 'memory',
        title: '管理研究记忆', subtitle: '长期研究背景与行为准则',
        previewTitle: '研究记忆与准则',
        previewBody: '集中管理长期研究方向卡片与 Agent 协作规则，支持溯源与撤回。',
        run: () => onOpenSettings('research'),
      },
      {
        id: 'nav:guide', scope: 'actions', group: '外观与设置', icon: 'guide',
        title: '查看使用指南', subtitle: '分步功能演示与工作流说明',
        previewTitle: '使用指南',
        previewBody: '包含所有核心模块的交互式演示与操作说明。',
        run: () => onNavigate('guide'),
      },
    ];

    const ideaItems = ideas.map(item => {
      const state = ideaDisplayStatus(item);
      return {
        id: 'idea:' + item.id,
        scope: 'ideas',
        group: '想法与对话',
        icon: item.pinned_at ? 'pin' : 'discussion',
        title: ideaTitle(item),
        subtitle: ideaLead(item) || item.paper || '点击进入对话',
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
      subtitle: [paper.author, paper.year, paper.venue].filter(Boolean).join(' · ') || '打开文献详情',
      badge: paper.status === 'linked' ? '题录' : 'PDF',
      previewTitle: paper.title,
      previewMeta: [paper.author, paper.year, paper.venue, paper.doi].filter(Boolean),
      previewBody: paper.abstract || '该文献暂未收录摘要，点击即可进入文献详情或研读台。',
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
      (item.title + ' ' + item.subtitle + ' ' + item.group + ' ' + (item.previewMeta?.join(' · ') || '')).toLowerCase().includes(term)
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
          placeholder="搜索想法、论文、笔记，或输入命令…"
          aria-label="搜索想法、论文、笔记或命令"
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
            <p>没有匹配的条目或命令</p>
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
            <p className="command-preview-body">{activeItem.previewBody || activeItem.subtitle}</p>
            <div className="command-preview-hint"><kbd>Enter</kbd> 打开 · <kbd>Tab</kbd> 切分类</div>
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
          </> : <p className="muted">选择左侧条目可在此预览详情。</p>}
        </aside>
      </div>

      <footer className="command-palette-footer">
        <span><kbd>↑</kbd><kbd>↓</kbd> 选择</span>
        <span><kbd>Tab</kbd> 切换范围</span>
        <span><kbd>Enter</kbd> 执行</span>
        <span><kbd>Ctrl+K</kbd> 随时唤起</span>
      </footer>
    </div>
  </dialog>, document.body);
}
