import { useDeferredValue, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { Command, useCommandState } from 'cmdk';
import { MetricNumber } from './ui/metric-number.jsx';
import { Icon } from './icons.jsx';
import { ideaDates, ideaDisplayStatus, ideaLead, ideaPreview, ideaTitle } from './idea-text.mjs';
import { hasPrivacyPin } from './ui/privacy-lock.jsx';
import { isMobileRuntime } from './platform.mjs';

const api = window.recorder;
const scopes = [
  ['all', '全部'],
  ['ideas', '灵感库'],
  ['papers', '文献库'],
  ['notes', '笔记库'],
  ['actions', '操作'],
];

const themeChoices = [
  { id: 'theme:system', mode: 'system', title: '跟随系统', subtitle: '按系统浅色/深色自动切换', icon: 'system' },
  { id: 'theme:light', mode: 'light', title: '清透浅色', subtitle: '明亮清透的日间研究工作台', icon: 'sun' },
  { id: 'theme:paper', mode: 'paper', title: '温润纸张', subtitle: '柔和低眩光的温润纸面质感', icon: 'book' },
  { id: 'theme:graphite', mode: 'graphite', title: '深空石墨', subtitle: '沉静克制的深灰夜间主题', icon: 'moon' },
  { id: 'theme:black', mode: 'black', title: '极夜纯黑', subtitle: '高对比度的极夜纯黑界面', icon: 'stars' },
];

// Module-level cache so repeated Cmd+K opens never re-fetch papers/notes unnecessarily.
const vaultCache = {
  papers: null,
  notes: null,
  papersPending: null,
  notesPending: null,
  papersSeq: 0,
  notesSeq: 0,
};

async function fetchPapersCached(force = false) {
  if (!force && Array.isArray(vaultCache.papers)) return vaultCache.papers;
  if (!force && vaultCache.papersPending) return vaultCache.papersPending;
  const seq = ++vaultCache.papersSeq;
  const req = Promise.resolve(api.listPapers?.()).then(rows => {
    if (seq === vaultCache.papersSeq) {
      vaultCache.papersPending = null;
      if (Array.isArray(rows)) vaultCache.papers = rows;
    }
    return vaultCache.papers || [];
  }, () => {
    if (seq === vaultCache.papersSeq) vaultCache.papersPending = null;
    return vaultCache.papers || [];
  });
  vaultCache.papersPending = req;
  return req;
}

async function fetchNotesCached(force = false) {
  if (!force && Array.isArray(vaultCache.notes)) return vaultCache.notes;
  if (!force && vaultCache.notesPending) return vaultCache.notesPending;
  const seq = ++vaultCache.notesSeq;
  const req = Promise.resolve(api.listNotes?.()).then(rows => {
    if (seq === vaultCache.notesSeq) {
      vaultCache.notesPending = null;
      if (Array.isArray(rows)) vaultCache.notes = rows;
    }
    return vaultCache.notes || [];
  }, () => {
    if (seq === vaultCache.notesSeq) vaultCache.notesPending = null;
    return vaultCache.notes || [];
  });
  vaultCache.notesPending = req;
  return req;
}

export function CommandPalette(props) {
  if (!props.open) return null;
  return <CommandPaletteContent {...props} />;
}

function CommandPaletteContent({
  open,
  onClose,
  ideas = [],
  shortcut = 'Ctrl+Shift+Space',
  onOpenIdea,
  onOpenLibraryIdea,
  onNavigate,
  onOpenPapersTable,
  onQuickCapture,
  onVoiceCapture,
  onCycleTheme,
  onSelectTheme,
  onToggleGlass,
  glassEnabled = true,
  onOpenSettings,
  onLockWorkspace,
  currentThemeMode = 'system',
}) {
  const dialog = useRef(null);
  const input = useRef(null);
  const [query, setQuery] = useState('');
  const deferredQuery = useDeferredValue(query);
  const [scope, setScope] = useState('all');
  const [pages, setPages] = useState([]);
  const [activeValue, setActiveValue] = useState('');
  const [papers, setPapers] = useState(() => vaultCache.papers || []);
  const [notes, setNotes] = useState(() => vaultCache.notes || []);
  const [recentQueries, setRecentQueries] = useState([]);
  const page = pages.at(-1) || '';

  useLayoutEffect(() => {
    if (!open) return;
    const element = dialog.current;
    if (element && !element.open) element.showModal();
    setQuery('');
    setScope('all');
    setPages([]);
    setActiveValue('');
    const raf = requestAnimationFrame(() => input.current?.focus());
    return () => {
      cancelAnimationFrame(raf);
      if (element?.open) element.close();
    };
  }, [open]);

  // Initial lazy hydrate + live subscription to IPC change events (no per-open re-fetch)
  useEffect(() => {
    let live = true;
    void fetchPapersCached(false).then(rows => { if (live) setPapers(rows); });
    void fetchNotesCached(false).then(rows => { if (live) setNotes(rows); });
    const offPapers = api.onPapersChanged?.(() => {
      void fetchPapersCached(true).then(rows => { if (live) setPapers(rows); });
    });
    const offNotes = api.onNotesChanged?.(() => {
      void fetchNotesCached(true).then(rows => { if (live) setNotes(rows); });
    });
    return () => {
      live = false;
      offPapers?.();
      offNotes?.();
    };
  }, []);

  const pinReady = open && Boolean(onLockWorkspace) && hasPrivacyPin();

  const { groups, itemMap, firstValue } = useMemo(() => {
    if (page === 'theme') {
      const themeItems = themeChoices.map(choice => ({
        id: choice.id,
        group: '视觉主题',
        icon: choice.icon,
        title: choice.title,
        subtitle: choice.subtitle,
        badge: currentThemeMode === choice.mode ? '当前' : undefined,
        keywords: [choice.title, choice.subtitle, choice.mode, '主题', '外观'],
        previewTitle: choice.title,
        previewMeta: ['外观主题', currentThemeMode === choice.mode ? '当前使用' : '点击切换'],
        previewBody: choice.subtitle,
        run: () => {
          if (onSelectTheme) onSelectTheme(choice.mode);
          else onCycleTheme?.();
        },
      }));
      const map = new Map(themeItems.map(item => [item.id, item]));
      return {
        groups: [{ group: '视觉主题', items: themeItems }],
        itemMap: map,
        firstValue: themeItems[0]?.id || '',
      };
    }

    const actions = [
      {
        id: 'act:new', scope: 'actions', group: '快捷操作', icon: 'compose',
        title: '新建思辨', kbd: 'Ctrl+N',
        keywords: ['新建思辨', 'new', 'spark', '记录'],
        previewTitle: '新建思辨',
        previewMeta: ['快捷键 Ctrl+N', '核心工作流'],
        previewBody: '开启一条全新的研究思辨与结构化追问，自动记录研究灵感并支持多轮深度推演。',
        previewBullets: [
          '支持输入研究问题、假设或论文摘录，自动生成追问方向',
          '可随时关联本地文献库论文、触发后台查证任务',
          '支持一键归档至笔记库或提炼为科研制图素材',
        ],
        run: () => onNavigate('new'),
      },
      {
        id: 'act:capture', scope: 'actions', group: '快捷操作', icon: 'bolt',
        title: '快速记录', kbd: shortcut || 'Ctrl+Shift+Space',
        keywords: ['快速记录', 'capture', '闪念'],
        previewTitle: '快速记录',
        previewMeta: [`全局热键 ${shortcut || 'Ctrl+Shift+Space'}`, '跨应用浮窗'],
        previewBody: '在任何窗口下唤起轻量级悬浮输入框，零打断捕获研究灵感、文献摘录或待验证想法。',
        previewBullets: [
          '无需切换回主窗口，写完即存并自动归入灵感库',
          '支持自动读取剪贴板引文与链接，保留上下文来源',
          '后续可在灵感库中继续展开多轮 AI 思辨讨论',
        ],
        run: () => onQuickCapture(false),
      },
      {
        id: 'act:voice', scope: 'actions', group: '快捷操作', icon: 'microphone',
        title: '语音记录',
        keywords: ['语音记录', 'voice', '听写'],
        previewTitle: '语音记录',
        previewMeta: ['本机听写', '免打字录入'],
        previewBody: '直接口述研究思路、实验观察或会议要点，实时转写为结构化文字并存入工作区。',
        previewBullets: [
          '适合阅读文献、头脑风暴或复盘实验时快速记录',
          '自动整理口语内容并支持转入思辨讨论与笔记',
          '全程本地优先保存，保护未发表研究创意隐私',
        ],
        run: () => onVoiceCapture(),
      },
      ...(pinReady ? [{
        id: 'act:lock', scope: 'actions', group: '快捷操作', icon: 'lock',
        title: '锁定工作区', kbd: 'Ctrl+Shift+L',
        keywords: ['锁定工作区', 'lock', '隐私锁', 'pin'],
        previewTitle: '锁定工作区',
        previewMeta: ['快捷键 Ctrl+Shift+L', '本地 SHA-256 PIN'],
        previewBody: '立即启用 6 位数字隐私 PIN 锁屏，在离开工位或共享屏幕时保护未发表的论文、笔记与实验数据。',
        previewBullets: [
          '即时遮蔽全部研究内容，输入 6 位 PIN 即可无缝解锁',
          'PIN 哈希仅存储在本地设备，不上传任何服务器',
        ],
        run: () => onLockWorkspace(),
      }] : []),
      {
        id: 'nav:agent', scope: 'actions', group: '工作区', icon: 'agent',
        title: 'Agent',
        keywords: ['Agent', '工作台', '智能体'],
        previewTitle: 'Agent 协同工作台',
        previewMeta: ['智能体', 'MCP & 技能扩展'],
        previewBody: '与已接入的本地或云端 AI Agent 直接对话，协同完成文献调研、代码推导、实验设计与方案评审。',
        previewBullets: [
          '支持接入多种兼容模型、Claude/Codex CLI 及自定义 MCP 服务',
          '结合研究记忆（Soul / Memory）保持长期一致的学术风格',
          '支持挂载技能包（Skills）扩展专业科研任务能力',
        ],
        run: () => onNavigate('agent'),
      },
      {
        id: 'nav:library', scope: 'actions', group: '工作区', icon: 'constellation',
        title: '灵感库', badge: `${ideas.length} 条`,
        keywords: ['灵感库', 'library', '星图', 'ideas'],
        previewTitle: '灵感库',
        previewMeta: [`当前收录 ${ideas.length} 条`, '知识星图 & 时间线'],
        previewBody: '集中管理所有研究想法、思辨记录与追问历程，帮助你在零散闪念中发现跨课题的深层关联。',
        previewBullets: [
          '支持按状态筛选、置顶关键灵感、按日期区间回溯',
          '每条灵感保留完整多轮讨论记录与关联文献',
          '支持一键将成熟灵感沉淀为结构化研究笔记',
        ],
        run: () => onNavigate('library'),
      },
      {
        id: 'nav:papers', scope: 'actions', group: '工作区', icon: 'book',
        title: '文献库', badge: `${papers.length} 篇`,
        keywords: ['文献库', 'papers', 'pdf', '论文'],
        previewTitle: '文献库',
        previewMeta: [`本地馆藏 ${papers.length} 篇`, '18 源检索 · 双语精读 · LaTeX'],
        previewBody: '一站式学术文献阅读与写作中心，涵盖本地 PDF 精读、18 源在线学术检索、跨篇对比与 LaTeX 论文写作。',
        previewBullets: [
          '本地 PDF 双语对照阅读、页内检索、摘录与知识问答',
          '在线检索覆盖 OpenAlex/Crossref/arXiv/OpenReview/PubMed/CORE 等 18 个学术源',
          '内置简单/对照/专业三模式 LaTeX 编辑器与 MathLive 可视化公式库',
        ],
        run: () => onNavigate('papers'),
      },
      {
        id: 'nav:papers-table', scope: 'actions', group: '工作区', icon: 'table',
        title: '打开文献表格视图', badge: '表格',
        keywords: ['打开文献表格视图', '文献表格', '表格视图', 'table', 'papers', '排序', '批量', 'tanstack'],
        previewTitle: '文献数据表格视图',
        previewMeta: ['TanStack Table', '多列排序 · 批量操作 · 三档密度'],
        previewBody: '以高信息密度的交互式数据表格浏览全部本地文献，适合批量整理、筛选对比与文献综述前期梳理。',
        previewBullets: [
          '支持按标题、作者、年份、期刊、阅读状态多列排序与列宽拖拽',
          '支持紧凑 / 舒适 / 宽松三档行密度切换',
          '支持勾选多篇文献进行批量操作或直接发起跨篇对比',
        ],
        run: () => (onOpenPapersTable ? onOpenPapersTable() : onNavigate('papers')),
      },
      {
        id: 'nav:notes', scope: 'actions', group: '工作区', icon: 'document',
        title: '笔记库', badge: `${notes.length} 篇`,
        keywords: ['笔记库', 'notes', 'markdown'],
        previewTitle: '笔记库',
        previewMeta: [`当前收录 ${notes.length} 篇`, 'Markdown & LaTeX 归档'],
        previewBody: '沉淀文献精读笔记、实验记录、讨论归档与 LaTeX 文稿草稿，构建可长期复用的个人科研知识库。',
        previewBullets: [
          '支持标签分类、全文快速检索与来源追溯',
          '自动汇总思辨讨论归档与论文摘录笔记',
          '支持直接编辑、导出与跨模块引用',
        ],
        run: () => onNavigate('notes'),
      },
      {
        id: 'nav:tasks', scope: 'actions', group: '工作区', icon: 'queue',
        title: '后台任务',
        keywords: ['后台任务', 'tasks', 'dashboard', '查证'],
        previewTitle: '后台任务仪表盘',
        previewMeta: ['文献初查 · 深查 · 研究整理', '列表与表格双视图'],
        previewBody: '实时监控与管理所有异步科研任务，包括新想法触发的文献初查、深度查证以及自动研究整理。',
        previewBullets: [
          '清晰展示待处理、运行中、已完成任务状态与阶段进度',
          '需要人工确认研究范围或补充问题时主动提醒',
          '支持按创建时间筛选、关键词搜索与详情抽屉核验结果',
        ],
        run: () => onNavigate('tasks'),
      },
      {
        id: 'nav:studio', scope: 'actions', group: '工作区', icon: 'layers',
        title: '科研制图',
        keywords: ['科研制图', 'studio', '图表', 'figure'],
        previewTitle: '科研制图工作台',
        previewMeta: ['AI 制图 & Draw.io', '数据图 · 流程图 · 概念图 · 幻灯片'],
        previewBody: '面向论文发表与学术汇报的综合制图工作室，支持数据可视化、分块流程图、科研概念图与 Draw.io 矢量绘图。',
        previewBullets: [
          '支持直接拖入 CSV / TSV / JSON 数据生成高精度科研图表',
          '流程图支持分块审稿、画风复用与多版本历史回溯',
          '内置离线 Draw.io 矢量画布，满足精细架构图与示意图需求',
        ],
        run: () => onNavigate('studio'),
      },
      {
        id: 'act:theme-page', scope: 'actions', group: '设置', icon: 'appearance',
        title: '切换主题 ›',
        badge: '子菜单',
        keywords: ['切换主题', 'theme', '外观', '深色', '浅色', '纸张', '石墨', '纯黑'],
        previewTitle: '切换视觉主题',
        previewMeta: ['子页面', '5 套高对比度主题'],
        previewBody: '进入视觉主题列表，一键切换清透浅色、温润纸张、深空石墨、极夜纯黑或跟随系统外观。',
        previewBullets: [
          '全套主题通过 WCAG AA 对比度校准，长时间阅读更护眼',
          '进入子菜单后可随时按 Backspace 返回主命令面板',
        ],
        keepOpen: true,
        run: () => {
          setPages(prev => [...prev, 'theme']);
          setQuery('');
          setActiveValue('');
          requestAnimationFrame(() => input.current?.focus());
        },
      },
      ...(onToggleGlass ? [{
        id: 'act:glass', scope: 'actions', group: '设置', icon: 'stars',
        title: glassEnabled ? '关闭玻璃材质' : '开启玻璃材质',
        keywords: ['玻璃材质', 'glass', '透明'],
        previewTitle: glassEnabled ? '关闭玻璃材质' : '开启玻璃材质',
        previewMeta: ['界面渲染', glassEnabled ? '当前已开启' : '当前已关闭'],
        previewBody: glassEnabled
          ? '切换为纯实色静谧表面，进一步降低 GPU 合成开销并提升文字对比度。'
          : '开启轻微半透明层级质感，让顶部栏与浮层呈现更柔和的层次过渡。',
        previewBullets: [
          '更改立即生效并自动保存至本机偏好设置',
          '低功耗或高刷屏环境下关闭玻璃材质可获得更稳帧率',
        ],
        run: () => onToggleGlass(),
      }] : []),
      {
        id: 'set:privacy-lock', scope: 'actions', group: '设置', icon: 'lock',
        title: '打开隐私锁设置',
        keywords: ['打开隐私锁设置', '隐私锁', 'pin', '锁屏', '密码', 'privacy', 'lock'],
        previewTitle: '工作区隐私锁设置',
        previewMeta: ['偏好设置', '全局与存储'],
        previewBody: '配置、修改或关闭 6 位数字工作区隐私 PIN 锁屏，防止他人误触或窥视本地科研数据。',
        previewBullets: [
          '设置后可通过 Ctrl+Shift+L 或命令面板随时一键锁屏',
          '采用本地 SHA-256 校验，断网环境下亦可安全解锁',
        ],
        run: () => onOpenSettings('general'),
      },
      {
        id: 'set:agents', scope: 'actions', group: '设置', icon: 'agent',
        title: 'Agent 接入',
        keywords: ['Agent 接入', 'api', '模型', 'settings'],
        previewTitle: 'Agent 与模型接入设置',
        previewMeta: ['偏好设置', '模型 · CLI · API Key'],
        previewBody: isMobileRuntime()
          ? '配置大语言模型 API Key、自定义 OpenAI/Anthropic 兼容接口与 HTTP MCP 服务，统一驱动移动端智能能力。'
          : '配置大语言模型 API、图像生成引擎、本地 CLI 工具与 MCP 服务连接，统一驱动全工作台智能能力。',
        previewBullets: isMobileRuntime()
          ? [
              '手机与平板端仅保留 API Key 接入（不支持本机 CLI）',
              '支持 OpenAI / Anthropic 兼容协议、DeepSeek、Qwen、智谱与校园网接口',
            ]
          : [
              '支持 OpenAI 兼容接口、DeepSeek、MiniMax、Claude/Codex CLI 等',
              '所有 API 密钥均通过系统安全存储加密保存在本机',
            ],
        run: () => onOpenSettings('agents'),
      },
      {
        id: 'set:memory', scope: 'actions', group: '设置', icon: 'memory',
        title: '研究记忆',
        keywords: ['研究记忆', 'memory', 'profile'],
        previewTitle: '研究记忆与画像设置',
        previewMeta: ['偏好设置', 'Soul · Memory · 研究画像'],
        previewBody: '查看与维护你的长期研究方向、学科偏好、写作语体与核心记忆条目，让 AI 协作更贴合你的课题语境。',
        previewBullets: [
          '所有记忆条目透明可编辑、可撤回，绝不静默篡改',
          '支持自定义启动开场语与自动化查证规则策略',
        ],
        run: () => onOpenSettings('research'),
      },
      {
        id: 'nav:guide', scope: 'actions', group: '设置', icon: 'guide',
        title: '使用指南',
        keywords: ['使用指南', 'guide', '帮助'],
        previewTitle: 'Sparkseed 使用指南',
        previewMeta: ['帮助文档', '快捷键与工作流'],
        previewBody: '浏览 Sparkseed 完整功能手册、快捷键速查表以及从灵感捕获到论文写作的最佳科研工作流说明。',
        previewBullets: [
          '覆盖思辨追问、18 源文献检索、LaTeX 模板写作与科研制图',
          '汇总全部键盘快捷键与常见配置排查方法',
        ],
        run: () => onNavigate('guide'),
      },
    ];

    const ideaItems = ideas.map(item => {
      const state = ideaDisplayStatus(item);
      const t = ideaTitle(item);
      const sub = ideaLead(item) || item.paper || '';
      const meta = [
        item.created && !Number.isNaN(Date.parse(item.created)) ? ideaDates.format(new Date(item.created)) : '',
        item.paper,
        `${item.discussion?.length || 0} 轮`,
      ].filter(Boolean);
      return {
        id: 'idea:' + item.id,
        scope: 'ideas',
        group: '灵感库',
        icon: item.pinned_at ? 'pin' : 'discussion',
        title: t,
        subtitle: sub,
        badge: state.label,
        keywords: [t, sub, '灵感库', ...meta].filter(Boolean),
        previewTitle: t,
        previewMeta: meta,
        previewBody: item.analysis?.abstract || item.body || ideaPreview(item) || '暂无详细正文',
        run: () => onOpenIdea(item.id),
        secondary: () => onOpenLibraryIdea(item.id),
      };
    });

    const paperItems = papers.map(paper => {
      const sub = [paper.author, paper.year, paper.venue].filter(Boolean).join(' · ') || '';
      const meta = [paper.author, paper.year, paper.venue, paper.doi].filter(Boolean);
      return {
        id: 'paper:' + paper.id,
        scope: 'papers',
        group: '文献库',
        icon: 'book',
        title: paper.title,
        subtitle: sub,
        badge: paper.status === 'linked' ? '题录' : 'PDF',
        keywords: [paper.title, sub, (paper.abstract || '').slice(0, 240), '文献库', ...meta].filter(Boolean),
        previewTitle: paper.title,
        previewMeta: meta,
        previewBody: paper.abstract || '暂无摘要',
        run: () => onNavigate('papers', paper.id),
      };
    });

    const noteItems = notes.map(note => {
      const t = note.title || '未命名笔记';
      const sub = (note.text || '').slice(0, 72) || '空白笔记';
      const searchText = (note.text || '').slice(0, 480);
      const meta = (note.tags || []).map(tag => `#${tag}`);
      return {
        id: 'note:' + note.id,
        scope: 'notes',
        group: '笔记库',
        icon: 'document',
        title: t,
        subtitle: sub,
        badge: note.sourceType === 'idea' ? '讨论归档' : '笔记',
        keywords: [t, searchText, '笔记库', ...meta].filter(Boolean),
        previewTitle: t,
        previewMeta: meta,
        previewBody: (note.text || '').slice(0, 420) || '空白笔记',
        run: () => onNavigate('notes', note.id),
      };
    });

    const hasQuery = Boolean(deferredQuery.trim());
    const scopedPool = scope === 'ideas' ? ideaItems
      : scope === 'papers' ? paperItems
        : scope === 'notes' ? noteItems
          : scope === 'actions' ? actions
            : hasQuery ? [...ideaItems, ...paperItems, ...noteItems, ...actions]
              : [...actions, ...ideaItems.slice(0, 4), ...paperItems.slice(0, 3), ...noteItems.slice(0, 3)];

    const grouped = [];
    const map = new Map();
    for (const item of scopedPool) {
      map.set(item.id, item);
      const last = grouped.at(-1);
      if (!last || last.group !== item.group) grouped.push({ group: item.group, items: [item] });
      else last.items.push(item);
    }

    return {
      groups: grouped,
      itemMap: map,
      firstValue: scopedPool[0]?.id || '',
    };
  }, [
    page, scope, deferredQuery, ideas, papers, notes, shortcut, glassEnabled, pinReady,
    currentThemeMode, onToggleGlass, onNavigate, onOpenPapersTable, onQuickCapture, onVoiceCapture,
    onCycleTheme, onSelectTheme, onOpenSettings, onOpenIdea, onOpenLibraryIdea, onLockWorkspace,
  ]);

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

  const activeItem = (activeValue && itemMap.get(activeValue)) || (firstValue && itemMap.get(firstValue)) || null;

  function execute(item) {
    if (!item) return;
    if (item.keepOpen) {
      item.run();
      return;
    }
    const term = query.trim();
    if (term && !page) setRecentQueries(previous => [term, ...previous.filter(value => value !== term)].slice(0, 5));
    onClose();
    item.run();
  }

  function cycleScope() {
    if (page) return;
    const idx = scopes.findIndex(([id]) => id === scope);
    setScope(scopes[(idx + 1) % scopes.length][0]);
  }

  function popPage() {
    setPages(prev => prev.slice(0, -1));
    setQuery('');
    setActiveValue('');
    requestAnimationFrame(() => input.current?.focus());
  }

  return createPortal(<dialog ref={dialog} className="command-palette-dialog" aria-label="全局检索与命令面板"
    onCancel={event => { event.preventDefault(); onClose(); }}
    onClick={event => {
      if (event.target === event.currentTarget) onClose();
    }}>
    <Command
      className="command-palette-shell"
      label="全局检索与命令面板"
      loop
      vimBindings={false}
      value={activeValue}
      onValueChange={setActiveValue}
      onKeyDown={event => {
        if (event.nativeEvent?.isComposing || event.keyCode === 229) return;
        if (event.key === 'Escape') { event.preventDefault(); onClose(); return; }
        if (event.key === 'Backspace' && !query && pages.length > 0) {
          event.preventDefault();
          popPage();
          return;
        }
        if (event.key === 'Tab' && !page) {
          event.preventDefault();
          cycleScope();
        }
      }}
    >
      <header className="command-palette-search">
        <Icon name="search" />
        {page === 'theme' && <button type="button" className="filter-pill" onClick={popPage} aria-label="返回主命令列表">
          ‹ 切换主题
        </button>}
        <Command.Input
          ref={input}
          value={query}
          maxLength={160}
          placeholder={page === 'theme' ? '选择视觉主题…' : '搜索灵感、文献、笔记或命令…'}
          aria-label="搜索"
          onValueChange={setQuery}
        />
        <kbd>ESC</kbd>
      </header>

      {!page && <div className="command-palette-scopes" role="tablist" aria-label="检索范围">
        {scopes.map(([id, label]) => <button key={id} type="button" role="tab"
          aria-selected={scope === id} className="filter-pill"
          onClick={() => { setScope(id); setActiveValue(''); input.current?.focus(); }}>{label}</button>)}
      </div>}

      <div className="command-palette-body">
        <Command.List className="command-palette-list" label="检索与命令结果">
          {!page && !query.trim() && recentQueries.length > 0 && <div className="command-palette-recent" aria-label="最近搜索">
            <span>最近搜索</span>
            {recentQueries.map(term => <button key={term} type="button" className="quiet" onClick={() => { setQuery(term); input.current?.focus(); }}>{term}</button>)}
          </div>}

          <Command.Empty className="command-palette-empty">
            <Icon name="search" />
            <p>无匹配结果</p>
          </Command.Empty>

          {groups.map((section, sectionIndex) => (
            <Command.Group
              key={page + ':' + section.group + ':' + sectionIndex}
              heading={section.group}
              className="command-palette-group"
            >
              {section.items.map(item => (
                <Command.Item
                  key={item.id}
                  value={item.id}
                  keywords={item.keywords?.filter(value => value != null).map(String)}
                  className="command-palette-item"
                  onSelect={() => execute(item)}
                >
                  <span className="command-item-icon"><Icon name={item.icon} /></span>
                  <span className="command-item-body">
                    <strong>{item.title}</strong>
                    {item.subtitle && <small>{item.subtitle}</small>}
                  </span>
                  {item.badge && <span className="command-item-badge">{item.badge}</span>}
                  {item.kbd && <kbd>{item.kbd}</kbd>}
                </Command.Item>
              ))}
            </Command.Group>
          ))}
        </Command.List>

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
            {activeItem.previewBullets?.length > 0 && <ul className="command-preview-bullets">
              {activeItem.previewBullets.map((line, index) => <li key={index}>{line}</li>)}
            </ul>}
            <div className="command-preview-hint">
              <kbd>Enter</kbd>
              {page ? <kbd>Backspace 返回</kbd> : <kbd>Tab 切换范围</kbd>}
            </div>
            <div className="command-preview-actions">
              <button type="button" className="primary icon-label" onClick={() => execute(activeItem)}>
                {activeItem.keepOpen ? '进入' : '打开'} <Icon name="forward" />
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
        <CommandCount />
        <span><kbd>↑</kbd><kbd>↓</kbd><em>选择</em></span>
        <span>{page ? <><kbd>Backspace</kbd><em>返回</em></> : <><kbd>Tab</kbd><em>切换范围</em></>}</span>
        <span><kbd>Enter</kbd><em>打开</em></span>
        <span><kbd>Ctrl+K</kbd><em>关闭</em></span>
      </footer>
    </Command>
  </dialog>, document.body);
}

function CommandCount() {
  const count = useCommandState(state => state.filtered.count);
  return <span className="command-count"><MetricNumber value={count} suffix=" 项" /></span>;
}
