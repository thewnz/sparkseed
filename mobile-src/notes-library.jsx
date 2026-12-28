import { errorText, zhCompare } from './ui-utils.mjs';
import { MotionSwitch } from './ui/motion-switch.jsx';
import { readPageCache, warmPageCache, writePageCache } from './page-cache.mjs';
import { PageSkeleton } from './ui/page-skeleton.jsx';
import { memo, useDeferredValue, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { Icon } from './icons.jsx';
import { ideaTitle } from './idea-text.mjs';
import { usePendingSave } from './use-pending-save.jsx';
import { safeGet, safeSet } from './safe-storage.mjs';
import { notify } from './ui/toast.jsx';
import { Tooltip } from './ui/floating.jsx';
import { MetricNumber } from './ui/metric-number.jsx';
import {
  computeBacklinks,
  extractHeadings,
  extractInlineTags,
  extractWikiLinks,
  htmlToMarkdown,
  markdownToSafeHtml,
  parseBlocks,
  toggleCheckboxAtLine,
  tokenizeInline,
} from './note-markdown.mjs';
import './notes-library.css';

const NOTE_FORMATS = [
  ['txt', 'TXT', '纯文本 (.txt)'],
  ['markdown', 'Markdown', 'Markdown (.md)'],
  ['latex', 'LaTeX', 'LaTeX (.tex)'],
];

function detectNoteFormat(tagList, text = '') {
  const list = Array.isArray(tagList) ? tagList : [];
  if (list.some(t => /^txt$/i.test(t))) return 'txt';
  if (list.some(t => /^markdown$/i.test(t))) return 'markdown';
  if (list.some(t => /^latex$/i.test(t))) return 'latex';
  if (/^\s*\\documentclass\b/.test(text || '')) return 'latex';
  return 'markdown';
}

const api = window.recorder;
const savingNotes = new Set();
const unsavedNotes = new Map();

function withUnsaved(rows) {
  if (!rows || !unsavedNotes.size) return rows;
  return rows.map(row => (unsavedNotes.has(row.id) ? { ...row, ...unsavedNotes.get(row.id) } : row));
}
let lastShellWidth = 0;
const shellBand = width => (width < 820 ? 0 : width < 1130 ? 1 : 2);
function initialShellWidth() {
  if (lastShellWidth) return lastShellWidth;
  if (typeof window === 'undefined') return 0;
  const stage = document.querySelector('.workspace-stage');
  return stage?.clientWidth || window.innerWidth;
}

export function warmPage() {
  return warmPageCache('notes', () => api.listNotes());
}

function initialNote(rows, wanted) {
  return rows.find(row => row.id === wanted) || rows[0] || null;
}
const dateFormat = new Intl.DateTimeFormat('zh-CN', { dateStyle: 'medium' });
const timeFormat = new Intl.DateTimeFormat('zh-CN', { dateStyle: 'short', timeStyle: 'short' });
const sourceLabels = { manual: '独立笔记', idea: '讨论归档' };
const parseTags = value => [...new Set(value.split(/[,，\s]+/).map(t => t.replace(/^#/, '').trim()).filter(Boolean))].slice(0, 20);

function noteExcerpt(text) {
  return (text || '')
    .replace(/^[ \t]*(?:>[ \t]*)*(?:#{1,6}|\d+\.|[-*][ \t]+\[[ xX]\])[ \t]+/gm, '')
    .replace(/\[![^\]\r\n]+\]/g, '')
    .replace(/\[\[([^\]|\r\n]+)(?:\|([^\]\r\n]+))?\]\]/g, (_, target, label) => label || target)
    .replace(/[#>*\x60\[\]]/g, '')
    .replace(/\s+/g, ' ').trim().slice(0, 88);
}

const noteTemplates = [
  {
    id: 'paper-reading',
    label: '文献精读',
    title: '文献精读笔记',
    tags: ['文献精读'],
    markdown: `## 1. 核心问题与动机
> [!note] 研究痛点
> 本文试图解决什么具体问题？现有方法在何种假设下失效？

## 2. 核心方法与假设
- 核心机制：
- 前提条件与边界：
- 关联笔记：[[未命名笔记]]

## 3. 实验结论与局限
| 维度 | 基线方法 | 本文方法 | 备注 |
| --- | --- | --- | --- |
| 数据集 | | | |
| 关键指标 | | | |

- [ ] 核查关键实验是否可复现
- [ ] 提取可迁移到自己课题的思路 #文献精读`,
  },
  {
    id: 'experiment',
    label: '实验记录',
    title: '实验记录与消融观察',
    tags: ['实验记录'],
    markdown: `## 实验目标
本轮需要验证的核心假设或对照条件：

> [!tip] 变量控制检查
> 确保数据划分、训练步数与超参预算完全对齐。

## 变量与配置
- 自变量 / 消融组件：
- 对照基线：
- 随机种子与重复次数：

## 结果观察与异常
- [ ] 记录主表均值与方差
- [ ] 分析失败样本与边界条件 #实验记录`,
  },
  {
    id: 'meeting',
    label: '组会提纲',
    title: '组会讨论提纲',
    tags: ['组会'],
    markdown: `## 一、本周核心进展
- 已完成：
- 关键实验发现：

## 二、卡点与待讨论问题
> [!warning] 需要导师或同门拍板的问题
> 1. 

## 三、下周行动清单
- [ ] 补齐关键对照实验
- [ ] 整理阶段性图表 #组会`,
  },
  {
    id: 'rebuttal',
    label: '审稿回复',
    title: '审稿意见逐条回复',
    tags: ['审稿回复'],
    markdown: `## Reviewer #1 · 核心质疑
> 原话摘录：

> [!important] 三段式回复框架
> 1. 直面核心结论
> 2. 补充实验 / 定量依据
> 3. 标明正文具体修改位置（Section / Table / Figure）

- [ ] 完成补充实验并回填数据 #审稿回复`,
  },
  {
    id: 'plain-txt',
    label: '纯文本 (TXT)',
    title: '纯文本记录',
    tags: ['TXT'],
    markdown: `日期：
主题：

记录正文：
`,
  },
  {
    id: 'latex-note',
    label: 'LaTeX 笔记',
    title: 'LaTeX 公式与推导笔记',
    tags: ['LaTeX'],
    markdown: `\\documentclass[UTF8]{ctexart}
\\title{推导笔记}
\\author{作者}
\\begin{document}
\\maketitle

\\section{问题定义}
给定观测序列 $x_1, \\dots, x_T$，目标函数定义为：

\\begin{equation}
  \\mathcal{L}(\\theta) = \\frac{1}{N} \\sum_{i=1}^{N} \\| y_i - f_\\theta(x_i) \\|_2^2
\\end{equation}

\\section{结论}
在此记录推导要点。
\\end{document}
`,
  },
];

const slashCommands = [
  { id: 'h1', label: '一级标题', hint: '# 标题', insert: '# ' },
  { id: 'h2', label: '二级标题', hint: '## 标题', insert: '## ' },
  { id: 'h3', label: '三级标题', hint: '### 标题', insert: '### ' },
  { id: 'task', label: '待办清单', hint: '- [ ] 任务', insert: '- [ ] ' },
  { id: 'callout-note', label: '笔记提示块', hint: '> [!note]', insert: '> [!note] 要点\n> ' },
  { id: 'callout-tip', label: '灵感提示块', hint: '> [!tip]', insert: '> [!tip] 提示\n> ' },
  { id: 'callout-warn', label: '风险警示块', hint: '> [!warning]', insert: '> [!warning] 注意\n> ' },
  { id: 'code', label: '代码块', hint: '```python', insert: '```python\n\n```' },
  { id: 'table', label: '对比表格', hint: '| 列1 | 列2 |', insert: '| 维度 | 方法 A | 方法 B |\n| --- | --- | --- |\n| 指标 | | |\n' },
  { id: 'quote', label: '引用块', hint: '> 引用原文', insert: '> ' },
  { id: 'wikilink', label: '双向链接', hint: '[[笔记标题]]', insert: '[[]]' },
  { id: 'hr', label: '分割线', hint: '---', insert: '---\n' },
];

const MarkdownPreview = memo(function MarkdownPreview({ markdown, notesByTitle, onWikiLink, onTagClick, onToggleTask, emptyHint }) {
  const blocks = useMemo(() => parseBlocks(markdown), [markdown]);

  function renderInline(text, keyPrefix) {
    return tokenizeInline(text).map((tok, i) => {
      const k = `${keyPrefix}-${i}`;
      if (tok.type === 'text') return tok.value;
      if (tok.type === 'strong') return <strong key={k}>{tok.value}</strong>;
      if (tok.type === 'em') return <em key={k}>{tok.value}</em>;
      if (tok.type === 'del') return <del key={k}>{tok.value}</del>;
      if (tok.type === 'code') return <code key={k} className="vault-inline-code">{tok.value}</code>;
      if (tok.type === 'tag') {
        return <button key={k} type="button" className="vault-inline-tag" onClick={() => onTagClick(tok.value)}>#{tok.value}</button>;
      }
      if (tok.type === 'wikilink') {
        const exists = notesByTitle.has(tok.target.toLowerCase());
        return <button key={k} type="button" className="vault-wikilink" data-resolved={exists ? 'true' : 'false'}
          title={exists ? `跳转到「${tok.target}」` : `创建并打开「${tok.target}」`}
          onClick={() => onWikiLink(tok.target)}>
          {tok.label}
        </button>;
      }
      if (tok.type === 'link') {
        return <a key={k} href={tok.href} target="_blank" rel="noreferrer" className="vault-ext-link"
          onClick={event => {
            if (api.openSourceLink) {
              event.preventDefault();
              void api.openSourceLink(tok.href).catch(() => {});
            }
          }}>{tok.label}</a>;
      }
      return null;
    });
  }

  if (!blocks.length) {
    return <div className="vault-preview-empty muted">{emptyHint || '预览'}</div>;
  }

  return <div className="vault-markdown-preview">
    {blocks.map((block, idx) => {
      if (block.type === 'heading') {
        const Tag = `h${Math.min(4, Math.max(1, block.level))}`;
        return <Tag key={idx} id={block.id} className="vault-md-heading">{renderInline(block.text, `h-${idx}`)}</Tag>;
      }
      if (block.type === 'hr') return <hr key={idx} className="vault-md-hr" />;
      if (block.type === 'code') {
        return <pre key={idx} className="vault-code-block" data-lang={block.lang || undefined}>
          {block.lang && <span className="vault-code-lang">{block.lang}</span>}
          <code>{block.content}</code>
        </pre>;
      }
      if (block.type === 'callout') {
        return <aside key={idx} className="vault-callout" data-kind={block.kind}>
          <div className="vault-callout-title">{block.title}</div>
          <div className="vault-callout-body">
            {block.content.split('\n').map((l, li) => <p key={li}>{renderInline(l, `co-${idx}-${li}`)}</p>)}
          </div>
        </aside>;
      }
      if (block.type === 'quote') {
        return <blockquote key={idx} className="vault-quote">
          {block.content.split('\n').map((l, li) => <p key={li}>{renderInline(l, `q-${idx}-${li}`)}</p>)}
        </blockquote>;
      }
      if (block.type === 'table') {
        return <div key={idx} className="vault-table-wrap">
          <table className="vault-table">
            <thead>
              <tr>{block.header.map((cell, ci) => <th key={ci}>{renderInline(cell, `th-${idx}-${ci}`)}</th>)}</tr>
            </thead>
            <tbody>
              {block.rows.map((row, ri) => (
                <tr key={ri}>{row.map((cell, ci) => <td key={ci}>{renderInline(cell, `td-${idx}-${ri}-${ci}`)}</td>)}</tr>
              ))}
            </tbody>
          </table>
        </div>;
      }
      if (block.type === 'ul') {
        return <ul key={idx} className="vault-list">
          {block.items.map((item, ii) => (
            <li key={ii} className={item.task ? 'vault-task-item' : undefined} data-checked={item.checked || undefined}>
              {item.task && <input type="checkbox" aria-label={item.text || "待办"} checked={item.checked} onChange={() => onToggleTask(item.line)} />}
              <span>{renderInline(item.text, `ul-${idx}-${ii}`)}</span>
            </li>
          ))}
        </ul>;
      }
      if (block.type === 'ol') {
        return <ol key={idx} className="vault-list vault-ol">
          {block.items.map((item, ii) => <li key={ii}>{renderInline(item.text, `ol-${idx}-${ii}`)}</li>)}
        </ol>;
      }
      return <p key={idx} className="vault-para">
        {block.content.split('\n').map((l, li) => (
          <span key={li}>{li > 0 && <br />}{renderInline(l, `p-${idx}-${li}`)}</span>
        ))}
      </p>;
    })}
  </div>;
});

export function NotesLibrary({ ideas, openIdea, initialNoteId = '' }) {
  const shellRef = useRef(null);
  const [shellWidth, setShellWidth] = useState(initialShellWidth);
  const compact = shellWidth < 820;
  const floatingInspector = shellWidth < 1130;
  const [panel, setPanel] = useState('');
  const [cachedNotes] = useState(() => withUnsaved(readPageCache('notes')));
  const [seedNote] = useState(() => (cachedNotes ? initialNote(cachedNotes, initialNoteId) : null));
  const [loading, setLoading] = useState(!cachedNotes);
  const [notes, setNotes] = useState(() => cachedNotes || []);
  const [selectedId, setSelectedId] = useState(seedNote?.id || initialNoteId || null);
  const [openTabs, setOpenTabs] = useState(() => (seedNote ? [seedNote.id] : initialNoteId ? [initialNoteId] : []));
  const [source, setSource] = useState('all');
  const [tag, setTag] = useState('');
  const [query, setQuery] = useState('');
  const deferredQuery = useDeferredValue(query);
  const [sortBy, setSortBy] = useState('updated');
  const [viewMode, setViewMode] = useState(() => safeGet('sparkseed:notes-view-mode') || (typeof window !== 'undefined' && window.innerWidth <= 719 ? 'edit' : 'split'));
  const templateMenuRef = useRef(null);
  const [listCollapsed, setListCollapsed] = useState(() => safeGet('sparkseed:notes-list-collapsed') === 'true');
  const [inspectorCollapsed, setInspectorCollapsed] = useState(() => safeGet('sparkseed:notes-inspector-collapsed') === 'true');
  const [inspectorTab, setInspectorTab] = useState('outline');
  const [focusMode, setFocusMode] = useState(false);

  const [title, setTitle] = useState(() => seedNote?.title || '');
  const [tags, setTags] = useState(() => (seedNote?.tags || []).join(', '));
  const [tagDraft, setTagDraft] = useState('');
  const [markdown, setMarkdown] = useState(() => (seedNote ? htmlToMarkdown(seedNote.html, seedNote.text) : ''));
  const [status, setStatus] = useState(seedNote ? '已同步' : '');
  const [error, setError] = useState('');
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [pinning, setPinning] = useState(false);
  const [creating, setCreating] = useState(false);
  const titleRef = useRef(null);
  const [copied, setCopied] = useState(false);
  const copiedTimer = useRef(null);
  useEffect(() => () => clearTimeout(copiedTimer.current), []);
  const [choice, setChoice] = useState(0);
  const [wikiSuggest, setWikiSuggest] = useState(null); // { query, start, end }
  const [slashMenu, setSlashMenu] = useState(null); // { query, start, end }

  const editorRef = useRef(null);
  const allowTabExit = useRef(false);
  const previewRef = useRef(null);
  const loadedId = useRef(seedNote?.id || '');
  const staleSeed = useRef(seedNote);
  const savingVersion = useRef(0);
  const pending = usePendingSave(260, selectedId);

  useLayoutEffect(() => {
    const measure = width => {
      lastShellWidth = Math.round(width);
      setShellWidth(previous => (shellBand(previous) === shellBand(lastShellWidth) ? previous : lastShellWidth));
    };
    const shell = shellRef.current;
    const observer = new ResizeObserver(([entry]) => measure(entry.contentRect.width));
    observer.observe(shell);
    return () => observer.disconnect();
  }, []);

  const showList = !focusMode && (compact ? panel === 'list' : !listCollapsed);
  const showInspector = !focusMode && (floatingInspector ? panel === 'inspector' : !inspectorCollapsed);

  function revealList() {
    setFocusMode(false);
    if (compact) setPanel('list');
    else if (listCollapsed) toggleListCollapsed();
  }

  function togglePanel(name) {
    setFocusMode(false);
    setPanel(current => current === name ? '' : name);
  }

  function setViewModePersisted(next) {
    setWikiSuggest(null);
    setSlashMenu(null);
    setViewMode(next);
    safeSet('sparkseed:notes-view-mode', next);
  }

  function toggleListCollapsed() {
    if (compact) return togglePanel('list');
    if (focusMode) {
      setFocusMode(false);
      setListCollapsed(false);
      safeSet('sparkseed:notes-list-collapsed', 'false');
      return;
    }
    setListCollapsed(prev => {
      const next = !prev;
      safeSet('sparkseed:notes-list-collapsed', String(next));
      return next;
    });
  }

  function toggleInspectorCollapsed() {
    if (floatingInspector) return togglePanel('inspector');
    setInspectorCollapsed(prev => {
      const next = !prev;
      safeSet('sparkseed:notes-inspector-collapsed', String(next));
      return next;
    });
  }

  useEffect(() => {
    function dismiss(event) {
      const menu = templateMenuRef.current;
      if (menu?.open && !menu.contains(event.target)) menu.open = false;
      if (floatingInspector && panel && !event.target.closest('.notes-rail, .vault-inspector, .vault-tabbar-controls, .vault-tabbar-right')) setPanel('');
    }

    function onKeyDown(event) {
      if (event.key === 'Escape' && templateMenuRef.current?.open) {
        templateMenuRef.current.open = false;
        templateMenuRef.current.querySelector('summary').focus();
        return;
      }
      if ((event.ctrlKey || event.metaKey) && event.key === '\\') {
        event.preventDefault();
        toggleListCollapsed();
      } else if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 's') {
        event.preventDefault();
        void pending.flush();
      } else if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 'e') {
        event.preventDefault();
        const order = ['edit', 'split', 'preview'];
        setViewModePersisted(order[(order.indexOf(viewMode) + 1) % order.length]);
      } else if (event.key === 'Escape') {
        if (event.defaultPrevented) return;
        if (wikiSuggest || slashMenu) {
          setWikiSuggest(null);
          setSlashMenu(null);
        } else if (confirmDelete) setConfirmDelete(false);
        else if (floatingInspector && panel) setPanel('');
        else setFocusMode(false);
      }
    }
    window.addEventListener('keydown', onKeyDown);
    document.addEventListener('pointerdown', dismiss);
    return () => {
      window.removeEventListener('keydown', onKeyDown);
      document.removeEventListener('pointerdown', dismiss);
    };
  }, [compact, floatingInspector, panel, confirmDelete, focusMode, viewMode, wikiSuggest, slashMenu]);

  function openNote(id) {
    if (!id) return;
    setPanel('');
    setSelectedId(id);
    setOpenTabs(prev => prev.includes(id) ? prev : [...prev, id].slice(-8));
    setConfirmDelete(false);
    setWikiSuggest(null);
    setSlashMenu(null);
  }

  function closeTab(id, event) {
    event?.stopPropagation();
    const next = openTabs.filter(item => item !== id);
    setOpenTabs(next);
    if (selectedId === id) {
      setSelectedId(next.at(-1) || '');
      setConfirmDelete(false);
    }
  }

  const reloadSeq = useRef(0);
  const aliveRef = useRef(true);
  useEffect(() => { aliveRef.current = true; return () => { aliveRef.current = false; }; }, []);

  async function reload(selectNext) {
    const seq = ++reloadSeq.current;
    try {
      if (staleSeed.current && savingNotes.size) await Promise.allSettled([...savingNotes]);
      const rows = await api.listNotes();
      writePageCache('notes', rows);
      if (!aliveRef.current || seq !== reloadSeq.current) return;
      const seed = staleSeed.current;
      staleSeed.current = null;
      if (seed && loadedId.current === seed.id) {
        const fresh = rows.find(row => row.id === seed.id);
        if (fresh && (fresh.title !== seed.title || fresh.html !== seed.html || fresh.text !== seed.text || String(fresh.tags || '') !== String(seed.tags || ''))) {
          setTitle(fresh.title || '');
          setTags((fresh.tags || []).join(', '));
          setMarkdown(htmlToMarkdown(fresh.html, fresh.text));
        }
      }
      setNotes(rows);
      setError('');
      setSelectedId(current => {
        const keepClosed = !selectNext && current === '';
        if (keepClosed) return '';
        const wanted = selectNext || current;
        if (wanted && rows.some(row => row.id === wanted)) return wanted;
        return rows[0]?.id || null;
      });
      setOpenTabs(prev => prev.filter(id => rows.some(row => row.id === id)));
    } catch (err) {
      if (aliveRef.current && seq === reloadSeq.current) setError(errorText(err));
    } finally {
      if (aliveRef.current && seq === reloadSeq.current) setLoading(false);
    }
  }

  useEffect(() => {
    void reload(initialNoteId || undefined);
    return api.onNotesChanged(() => { void reload(); });
  }, [initialNoteId]);

  const ideaMap = useMemo(() => new Map((ideas || []).map(item => [item.id, item])), [ideas]);
  const notesByTitle = useMemo(() => new Map(notes.map(n => [String(n.title || '').trim().toLowerCase(), n])), [notes]);

  const allTags = useMemo(() => {
    const counts = new Map();
    for (const note of notes) {
      const combined = new Set([...(note.tags || []), ...extractInlineTags(note.text || '')]);
      for (const item of combined) counts.set(item, (counts.get(item) || 0) + 1);
    }
    return [...counts.entries()].sort((a, b) => b[1] - a[1]);
  }, [notes]);

  const visible = useMemo(() => {
    const q = deferredQuery.trim().toLowerCase();
    const list = notes.filter(note => {
      if (source !== 'all' && note.sourceType !== source) return false;
      if (tag) {
        const combined = new Set([...(note.tags || []), ...extractInlineTags(note.text || '')]);
        if (!combined.has(tag)) return false;
      }
      if (!q) return true;
      if (q.startsWith('#')) return [...(note.tags || []), ...extractInlineTags(note.text || '')].some(t => t.toLowerCase().includes(q.slice(1)));
      return (note.title + '\n' + note.text + '\n' + (note.tags || []).join(' ')).toLowerCase().includes(q);
    });
    if (sortBy === 'title') {
      return [...list].sort((a, b) => (b.pinned ? 1 : 0) - (a.pinned ? 1 : 0) || zhCompare(a.title, b.title));
    }
    if (sortBy === 'length') {
      return [...list].sort((a, b) => (b.pinned ? 1 : 0) - (a.pinned ? 1 : 0) || (b.text?.length || 0) - (a.text?.length || 0));
    }
    return list.sort((a, b) => Number(Boolean(b.pinned)) - Number(Boolean(a.pinned)) || new Date(b.updated) - new Date(a.updated));
  }, [notes, source, tag, deferredQuery, sortBy]);

  const selected = notes.find(note => note.id === selectedId) || null;

  useLayoutEffect(() => {
    if (!selected) {
      loadedId.current = '';
      setTitle('');
      setTags('');
      setMarkdown('');
      setStatus('');
      return;
    }
    if (loadedId.current === selected.id) return;
    loadedId.current = selected.id;
    setOpenTabs(prev => prev.includes(selected.id) ? prev : [...prev, selected.id].slice(-8));
    editorRef.current?.scrollTo(0, 0);
    previewRef.current?.scrollTo(0, 0);
    requestAnimationFrame(() => shellRef.current?.querySelector('.vault-tab[data-active]')?.scrollIntoView({ inline: 'nearest', block: 'nearest' }));
    savingVersion.current += 1;
    setTitle(selected.title || '');
    setTags((selected.tags || []).join(', '));
    const md = htmlToMarkdown(selected.html, selected.text);
    setMarkdown(md);
    setStatus('已同步');
    setConfirmDelete(false);
    setWikiSuggest(null);
    setSlashMenu(null);
  }, [selected?.id]);

  const headings = useMemo(() => extractHeadings(markdown), [markdown]);
  const outlinks = useMemo(() => extractWikiLinks(markdown), [markdown]);
  const inlineTags = useMemo(() => extractInlineTags(markdown), [markdown]);
  const backlinks = useMemo(() => computeBacklinks(selected, notes), [selected, notes]);
  const charCount = useMemo(() => markdown.replace(/\s+/g, '').length, [markdown]);
  const lineCount = useMemo(() => markdown ? markdown.split(/\r?\n/).length : 0, [markdown]);
  const readMinutes = Math.max(1, Math.ceil(charCount / 420));

  function queueSave(nextTitle = title, nextTags = tags, nextMd = markdown) {
    if (!selected) return;
    staleSeed.current = null;
    const version = ++savingVersion.current;
    const id = selected.id;
    const mergedTags = [...new Set([...parseTags(nextTags), ...extractInlineTags(nextMd)])].slice(0, 20);
    setStatus('正在保存…');
    const draftNote = { title: nextTitle, html: markdownToSafeHtml(nextMd), text: nextMd, tags: mergedTags };
    unsavedNotes.set(id, draftNote);
    pending.queue(() => {
      const task = commit();
      savingNotes.add(task);
      void task.finally(() => {
        savingNotes.delete(task);
        if (unsavedNotes.get(id) === draftNote) {
          const cached = readPageCache('notes');
          if (cached) writePageCache('notes', withUnsaved(cached));
          unsavedNotes.delete(id);
        }
      });
      return task;
    });
    async function commit() {
      try {
        await api.saveNote({
          id,
          title: nextTitle,
          html: markdownToSafeHtml(nextMd),
          text: nextMd,
          tags: mergedTags,
          sourceType: selected.sourceType,
          sourceId: selected.sourceId,
        });
        if (version === savingVersion.current) { setStatus('已自动保存'); setError(''); }
      } catch (err) {
        if (version === savingVersion.current) {
          setError(errorText(err));
          setStatus('保存失败');
        }
      }
    }
  }

  function focusNoteTitle() {
    requestAnimationFrame(() => requestAnimationFrame(() => {
      titleRef.current?.focus();
      titleRef.current?.select();
    }));
  }

  function blankManualNote() {
    return notes.find(note => note.sourceType !== 'idea'
      && String(note.title || '').trim() === '未命名笔记'
      && !String(note.text || '').trim());
  }

  async function createNote(template = null, customTitle = '') {
    if (creating) return;
    setCreating(true);
    try {
      await pending.flush();
      if (!template && !customTitle) {
        const existing = blankManualNote();
        if (existing) {
          openNote(existing.id);
          if (viewMode === 'preview') setViewModePersisted('edit');
          focusNoteTitle();
          return;
        }
      }
      const md = template?.markdown || '';
      const created = await api.saveNote({
        title: customTitle || template?.title || '未命名笔记',
        html: markdownToSafeHtml(md),
        text: md,
        tags: template?.tags || (tag ? [tag] : []),
        sourceType: 'manual',
      });
      loadedId.current = '';
      await reload(created.id);
      openNote(created.id);
      if (viewMode === 'preview') setViewModePersisted('edit');
      focusNoteTitle();
      if (template) notify.success(`已从「${template.label}」模板创建笔记`);
      else if (customTitle) notify.success(`已新建笔记「${customTitle}」`);
      else notify.success('已新建笔记');
    } catch (err) {
      const msg = errorText(err);
      setError(msg);
      if (msg) notify.error(msg);
    }
    finally { setCreating(false); }
  }

  async function handleWikiLinkClick(targetTitle) {
    const existing = notesByTitle.get(targetTitle.trim().toLowerCase());
    if (existing) {
      try { await pending.flush(); } catch { /* allow navigation even if pending save errored */ }
      openNote(existing.id);
      return;
    }
    await createNote(null, targetTitle.trim());
  }

  async function remove() {
    if (!selected || deleting) return;
    setDeleting(true);
    try {
      const removedId = selected.id;
      const nextTab = openTabs.filter(id => id !== removedId).at(-1);
      try { await pending.flush(); } catch { /* never block deleting a note with failed save */ }
      await api.removeNote(removedId);
      setConfirmDelete(false);
      loadedId.current = '';
      setOpenTabs(prev => prev.filter(id => id !== removedId));
      await reload(nextTab);
      notify.success('笔记已删除');
    } catch (err) {
      const msg = errorText(err);
      setError(msg);
      if (msg) notify.error(msg);
    }
    finally { setDeleting(false); }
  }

  async function togglePin() {
    if (!selected || pinning) return;
    setPinning(true);
    try {
      await api.pinNote(selected.id, !selected.pinned);
      await reload(selected.id);
    } catch (err) { setError(errorText(err)); }
    finally { setPinning(false); }
  }

  function applyMarkdownChange(nextMd, cursorPos = null) {
    setMarkdown(nextMd);
    queueSave(title, tags, nextMd);
    if (cursorPos !== null) {
      requestAnimationFrame(() => {
        const el = editorRef.current;
        if (!el) return;
        el.focus();
        el.setSelectionRange(cursorPos, cursorPos);
      });
    }
  }

  function wrapSelection(prefix, suffix = prefix, placeholder = '文本') {
    const el = editorRef.current;
    if (!el) return;
    const start = el.selectionStart ?? markdown.length;
    const end = el.selectionEnd ?? markdown.length;
    const picked = markdown.slice(start, end) || placeholder;
    const next = markdown.slice(0, start) + prefix + picked + suffix + markdown.slice(end);
    applyMarkdownChange(next, start + prefix.length + picked.length);
  }

  function insertLinePrefix(prefix) {
    const el = editorRef.current;
    if (!el) return;
    const start = el.selectionStart ?? markdown.length;
    const lineStart = markdown.lastIndexOf('\n', Math.max(0, start - 1)) + 1;
    const next = markdown.slice(0, lineStart) + prefix + markdown.slice(lineStart);
    applyMarkdownChange(next, start + prefix.length);
  }

  function handleEditorInput(event) {
    const val = event.target.value;
    const caret = event.target.selectionStart ?? val.length;
    setMarkdown(val);
    queueSave(title, tags, val);

    setChoice(0);
    const beforeCaret = val.slice(0, caret);
    const wikiMatch = beforeCaret.match(/\[\[([^\]\n]{0,60})$/);
    if (wikiMatch) {
      setWikiSuggest({ query: wikiMatch[1], start: caret - wikiMatch[0].length, end: caret });
      setSlashMenu(null);
      return;
    }
    setWikiSuggest(null);

    const slashMatch = beforeCaret.match(/(?:^|\n)\/([\w\u4e00-\u9fa5-]{0,20})$/);
    if (slashMatch) {
      setSlashMenu({ query: slashMatch[1].toLowerCase(), start: caret - slashMatch[1].length - 1, end: caret });
      return;
    }
    setSlashMenu(null);
  }

  function handleEditorKeyDown(event) {
    if (event.nativeEvent.isComposing) return;
    const exit = allowTabExit.current;
    allowTabExit.current = event.key === 'Escape';
    if (event.key === 'Tab' && !exit && !event.shiftKey && !event.ctrlKey && !event.metaKey) {
      event.preventDefault();
      const { selectionStart, selectionEnd } = event.currentTarget;
      setWikiSuggest(null);
      setSlashMenu(null);
      applyMarkdownChange(markdown.slice(0, selectionStart) + '  ' + markdown.slice(selectionEnd), selectionStart + 2);
      return;
    }
    const options = shellRef.current.querySelectorAll('.vault-suggest-item');
    if (options.length && ['ArrowDown', 'ArrowUp', 'Enter'].includes(event.key)) {
      event.preventDefault();
      if (event.key === 'Enter') options[choice]?.click();
      else {
        const next = (choice + (event.key === 'ArrowDown' ? 1 : -1) + options.length) % options.length;
        setChoice(next);
        options[next].scrollIntoView({ block: 'nearest' });
      }
      return;
    }
    if (['ArrowLeft', 'ArrowRight', 'Home', 'End'].includes(event.key)) {
      setWikiSuggest(null);
      setSlashMenu(null);
    }
  }

  function insertWikiCompletion(targetTitle) {
    if (!wikiSuggest) return;
    const next = markdown.slice(0, wikiSuggest.start) + `[[${targetTitle}]]` + markdown.slice(wikiSuggest.end);
    const pos = wikiSuggest.start + targetTitle.length + 4;
    setWikiSuggest(null);
    applyMarkdownChange(next, pos);
  }

  function applySlashCommand(cmd) {
    if (!slashMenu) return;
    const next = markdown.slice(0, slashMenu.start) + cmd.insert + markdown.slice(slashMenu.end);
    const pos = cmd.id === 'wikilink' ? slashMenu.start + 2 : slashMenu.start + cmd.insert.length;
    setSlashMenu(null);
    applyMarkdownChange(next, pos);
  }

  function jumpToHeading(heading) {
    if (viewMode !== 'edit') {
      const target = heading?.id ? previewRef.current?.querySelector(`#${CSS.escape(heading.id)}`) : null;
      target?.scrollIntoView({ behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'instant' : 'smooth', block: 'start' });
    }
    if (viewMode !== 'preview' && editorRef.current) {
      const lines = markdown.split(/\r?\n/);
      let offset = 0;
      for (let i = 0; i < heading.line && i < lines.length; i++) offset += lines[i].length + 1;
      editorRef.current.focus();
      editorRef.current.setSelectionRange(offset, offset + (lines[heading.line]?.length || 0));
    }
  }

  async function copyMarkdown() {
    if (!selected) return;
    const payload = noteFormat === 'markdown' ? `# ${title}\n\n${markdown}` : markdown;
    const label = noteFormat === 'latex' ? 'LaTeX' : noteFormat === 'txt' ? '纯文本' : 'Markdown';
    try {
      await navigator.clipboard.writeText(payload);
      setCopied(true);
      notify.copied(`已复制笔记 ${label}`);
      clearTimeout(copiedTimer.current);
      copiedTimer.current = setTimeout(() => setCopied(false), 1500);
    } catch {
      setError('复制失败，请检查剪贴板权限。');
      notify.error('复制失败，请检查剪贴板权限');
    }
  }

  function exportNoteFile() {
    if (!selected) return;
    const safeName = (title || 'sparkseed-note').replace(/[\\/:*?"<>|]+/g, '_').slice(0, 60);
    const ext = noteFormat === 'latex' ? 'tex' : noteFormat === 'txt' ? 'txt' : 'md';
    const mime = noteFormat === 'latex' ? 'application/x-tex;charset=utf-8'
      : noteFormat === 'txt' ? 'text/plain;charset=utf-8' : 'text/markdown;charset=utf-8';
    const body = noteFormat === 'markdown'
      ? `# ${title}\n\n${tags ? `> 标签：${tags}\n\n` : ''}${markdown}`
      : markdown;
    const blob = new Blob([body], { type: mime });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${safeName}.${ext}`;
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
    notify.success(`已导出 ${safeName}.${ext}`);
  }

  const wikiCandidates = useMemo(() => {
    if (!wikiSuggest) return [];
    const q = wikiSuggest.query.trim().toLowerCase();
    return notes.filter(n => n.id !== selected?.id && (!q || n.title.toLowerCase().includes(q))).slice(0, 7);
  }, [wikiSuggest, notes, selected?.id]);

  const filteredSlash = useMemo(() => {
    if (!slashMenu) return [];
    const q = slashMenu.query;
    return slashCommands.filter(cmd => !q || cmd.label.includes(q) || cmd.id.includes(q) || cmd.hint.toLowerCase().includes(q));
  }, [slashMenu]);

  const linkedIdea = selected?.sourceType === 'idea' ? ideaMap.get(selected.sourceId) : null;
  const notesById = useMemo(() => new Map(notes.map(n => [n.id, n])), [notes]);
  const { manualCount, ideaCount } = useMemo(() => {
    let manual = 0;
    let idea = 0;
    for (const note of notes) {
      if (note.sourceType === 'idea') idea++;
      else manual++;
    }
    return { manualCount: manual, ideaCount: idea };
  }, [notes]);
  const noteMetaMap = useMemo(() => {
    const map = new Map();
    for (const note of notes) {
      const text = note.text || '';
      const fmt = detectNoteFormat(note.tags || [], text);
      map.set(note.id, {
        fmt,
        fmtBadge: fmt === 'latex' ? 'LaTeX' : fmt === 'txt' ? 'TXT' : 'MD',
        excerpt: noteExcerpt(text) || '空白笔记',
        wordCount: text.replace(/\s+/g, '').length,
        linkCount: extractWikiLinks(text).length,
        dateText: note.updated && !Number.isNaN(Date.parse(note.updated)) ? dateFormat.format(new Date(note.updated)) : '—',
      });
    }
    return map;
  }, [notes]);
  const parsedTagList = useMemo(() => parseTags(tags), [tags]);
  const noteFormat = useMemo(() => detectNoteFormat(parsedTagList, markdown), [parsedTagList, markdown]);
  const isLatexDraft = noteFormat === 'latex';
  const [latexRenderer, setLatexRenderer] = useState(null);

  useEffect(() => {
    if (!isLatexDraft || latexRenderer) return;
    let live = true;
    void import('./latex-preview.mjs').then(mod => {
      if (live && typeof mod.renderLatexPreview === 'function') {
        setLatexRenderer(() => mod.renderLatexPreview);
      }
    }).catch(() => {});
    return () => { live = false; };
  }, [isLatexDraft, latexRenderer]);

  const latexPreviewHtml = useMemo(
    () => (isLatexDraft && latexRenderer ? latexRenderer(markdown) : ''),
    [isLatexDraft, latexRenderer, markdown],
  );

  function switchNoteFormat(nextFormat) {
    if (!selected || nextFormat === noteFormat) return;
    const stripped = parsedTagList.filter(t => !/^(txt|latex|markdown)$/i.test(t));
    const hasDocClass = /^\s*\\documentclass\b/.test(markdown || '');
    const nextList = nextFormat === 'latex' ? [...stripped, 'LaTeX']
      : nextFormat === 'txt' ? [...stripped, 'TXT']
        : hasDocClass ? [...stripped, 'Markdown'] : stripped;
    const nextStr = nextList.join(', ');
    setTags(nextStr);
    queueSave(title, nextStr, markdown);
    const label = NOTE_FORMATS.find(([id]) => id === nextFormat)?.[1] || nextFormat;
    notify.info(`已切换笔记格式为 ${label}`);
  }

  function addNoteTag(raw) {
    const clean = String(raw || '').replace(/^#/, '').trim();
    if (!clean) return;
    const nextList = [...new Set([...parsedTagList, clean])].slice(0, 20);
    const nextStr = nextList.join(', ');
    setTags(nextStr);
    setTagDraft('');
    queueSave(title, nextStr, markdown);
  }

  function removeNoteTag(targetTag) {
    const nextStr = parsedTagList.filter(t => t !== targetTag).join(', ');
    setTags(nextStr);
    queueSave(title, nextStr, markdown);
  }

  return <section ref={shellRef} className="notes-library-shell vault-shell" data-compact={compact || undefined} aria-label="笔记库"
    data-floating-inspector={floatingInspector || undefined} data-focus={focusMode || undefined}
    data-panel={compact && !focusMode ? panel : undefined}>

    {showList && <aside className="notes-rail" aria-label="笔记索引">
      <header className="notes-rail-head">
        <div className="notes-rail-title"><h2>笔记库</h2><span className="pill-counter"><MetricNumber value={notes.length} /></span></div>
        <div className="inline-actions">
          <details ref={templateMenuRef} className="notes-template-menu">
            <summary className="notes-template-trigger" title="从学术模板新建笔记">模板</summary>
            <div className="notes-template-popover">
              {noteTemplates.map(tpl => <button key={tpl.id} type="button" onClick={() => {
                templateMenuRef.current.open = false;
                void createNote(tpl);
              }}>
                <strong>{tpl.label}</strong><small>{tpl.title}</small>
              </button>)}
            </div>
          </details>
          <button type="button" className={selected ? 'primary icon-label notes-new-btn' : 'quiet icon-label notes-new-btn'}
            disabled={creating} onClick={() => void createNote()}><Icon name="plus" />新建</button>
        </div>
      </header>
      <div className="notes-rail-controls">
        <div className="notes-list-head-row">
          <label className="search-input-box">
            <Icon name="search" />
            <input type="search" value={query} maxLength={100} placeholder="搜索笔记"
              aria-label="搜索笔记" onChange={event => setQuery(event.target.value)} />
            {query && <button type="button" className="quiet icon-only-btn notes-search-clear" aria-label="清空搜索"
              onClick={() => setQuery('')}><Icon name="close" /></button>}
          </label>
        </div>
        <div className="notes-filter-row">
          <div className="chip-filter-bar notes-source-bar" role="group" aria-label="笔记来源">
            {[['all', '全部', notes.length], ['manual', '独立', manualCount], ['idea', '归档', ideaCount]].map(([id, label, count]) =>
              <button type="button" className="filter-pill" key={id} aria-pressed={source === id}
                onClick={() => { setSource(id); setTag(''); }}>{label} <small>{count}</small></button>)}
          </div>
          <select className="session-sort-select" aria-label="笔记排序" value={sortBy} onChange={e => setSortBy(e.target.value)}>
            <option value="updated">最近更新</option>
            <option value="title">按标题</option>
            <option value="length">按篇幅</option>
          </select>
        </div>
        {allTags.length > 0 && <div className="notes-tags-bar">
          {allTags.map(([name]) => <button key={name} type="button" className="note-tag-pill"
            aria-pressed={tag === name} onClick={() => setTag(tag === name ? '' : name)}>#{name}</button>)}
          {tag && <button type="button" className="quiet" onClick={() => setTag('')}>清除</button>}
        </div>}
      </div>

      {visible.length
        ? <div className="notes-list">
            {visible.map(note => {
              const meta = noteMetaMap.get(note.id);
              return <button key={note.id} type="button" className="note-list-item"
                aria-current={note.id === selected?.id || undefined}
                data-selected={note.id === selected?.id || undefined}
                onClick={() => openNote(note.id)}>
                <div className="note-list-item-head">
                  <strong>{Boolean(note.pinned) && <Icon name="pin" />}{note.title}</strong>
                  <span className="note-format-pill" data-format={meta?.fmt || 'markdown'}>{meta?.fmtBadge || 'MD'}</span>
                </div>
                <p>{meta?.excerpt || '空白笔记'}</p>
                <span className="note-list-meta">
                  <span>{meta?.dateText || '—'}</span>
                  <span>{meta?.wordCount || 0} 字{meta?.linkCount > 0 ? ` · ${meta.linkCount} 链` : ''}</span>
                </span>
              </button>;
            })}
          </div>
        : loading ? <PageSkeleton label="正在准备笔记" rows={3} />
        : <div className="notes-empty">
            <Icon name="document" />
            <p>{notes.length ? '没有匹配的笔记' : '暂无笔记'}</p>
            {notes.length > 0 && <button type="button" onClick={() => { setSource('all'); setTag(''); setQuery(''); }}>清除筛选</button>}
          </div>}
    </aside>}

    <div className="notes-editor-pane vault-editor-pane">
      {/* Multi-Tab Strip */}
      <div className="vault-tabbar">
        <div className="vault-tabbar-controls">
          <button type="button" className="quiet icon-only-btn" aria-pressed={showList}
            title={showList ? '收起笔记栏 (Ctrl+\\)' : '展开笔记栏 (Ctrl+\\)'}
            aria-label={showList ? '收起笔记栏' : '展开笔记栏'} onClick={toggleListCollapsed}>
            <Icon name="sidebar" />
          </button>
        </div>

        <div className="vault-tabs" role="group" aria-label="已打开的笔记">
          {openTabs.map(tabId => {
            const tabNote = notesById.get(tabId);
            if (!tabNote) return null;
            return <div key={tabId}
              className="vault-tab" data-active={selected?.id === tabId || undefined}>
              <button type="button" className="quiet vault-tab-open" aria-pressed={selected?.id === tabId} title={tabNote.title} onClick={() => openNote(tabId)}>
                <Icon name="document" />
                <span className="vault-tab-title">{tabNote.title}</span>
              </button>
              <button type="button" className="vault-tab-close" aria-label={'关闭 ' + tabNote.title}
                onClick={event => closeTab(tabId, event)}><Icon name="close" /></button>
            </div>;
          })}
        </div>
        <button type="button" className="quiet icon-label vault-tab-new" title="新建笔记" aria-label="新建笔记"
          disabled={creating} onClick={() => void createNote()}><Icon name="plus" /><span>新建笔记</span></button>

        <div className="vault-tabbar-right">
          <MotionSwitch className="segmented-pills vault-view-switch" role="group" aria-label="编辑与阅读视图">
            {[['edit', '编辑'], ['split', '分屏'], ['preview', '阅读']].map(([id, label]) => (
              <button key={id} type="button" className="quiet" aria-pressed={viewMode === id} disabled={!selected}
                title="切换视图 (Ctrl+E)" onClick={() => setViewModePersisted(id)}>{label}</button>
            ))}
          </MotionSwitch>
          <button type="button" className="quiet icon-only-btn" aria-pressed={focusMode}
            title={focusMode ? '退出专注写作' : '专注写作'}
            onClick={() => setFocusMode(v => !v)}><Icon name="focus" /></button>
          {selected && !focusMode && <button type="button" className="quiet icon-only-btn" aria-pressed={showInspector}
            title={!showInspector ? '展开笔记信息' : '收起笔记信息'}
            onClick={toggleInspectorCollapsed}><Icon name="split" /></button>}
        </div>
      </div>

      {error && <div className="vault-error-banner" role="alert">
        {error}
        {!notes.length ? <button type="button" onClick={() => void reload()}>重新加载</button>
          : status === '保存失败' ? <button type="button" onClick={() => queueSave()}>重试保存</button>
          : <button type="button" onClick={() => setError('')}>关闭</button>}
      </div>}
      {loading ? <PageSkeleton variant="editor" label="正在准备笔记" /> : selected ? <>
        <header className="vault-note-header">
          <div className="vault-title-row">
            <input ref={titleRef} className="notes-title-input vault-title-input" value={title} maxLength={120} placeholder="无标题笔记"
              aria-label="笔记标题"
              onChange={event => {
                setTitle(event.target.value);
                queueSave(event.target.value, tags, markdown);
              }} />
            <div className="inline-actions">
              <MotionSwitch className="segmented-pills vault-format-switch" role="group" aria-label="笔记格式">
                {NOTE_FORMATS.map(([id, label, hint]) => (
                  <button key={id} type="button" className="quiet" aria-pressed={noteFormat === id} title={hint}
                    onClick={() => switchNoteFormat(id)}>{label}</button>
                ))}
              </MotionSwitch>
              <button type="button" className="quiet icon-only-btn" title={copied ? '已复制' : `复制 ${noteFormat.toUpperCase()}`}
                aria-label={copied ? '已复制' : '复制笔记内容'} onClick={() => void copyMarkdown()}>
                <Icon name={copied ? 'check' : 'copy'} />
              </button>
              <button type="button" className="quiet icon-only-btn"
                title={noteFormat === 'latex' ? '导出 .tex' : noteFormat === 'txt' ? '导出 .txt' : '导出 .md'}
                aria-label="导出笔记文件"
                onClick={exportNoteFile}><Icon name="export" /></button>
              <button type="button" className="quiet icon-only-btn" disabled={pinning} aria-pressed={Boolean(selected.pinned)}
                title={selected.pinned ? '取消置顶' : '置顶'} aria-label={selected.pinned ? '取消置顶' : '置顶'}
                onClick={() => void togglePin()}><Icon name="pin" /></button>
              <button type="button" className="quiet icon-only-btn vault-delete-btn" disabled={deleting} title="删除笔记" aria-label="删除笔记"
                onClick={() => setConfirmDelete(v => !v)}><Icon name="trash" /></button>
            </div>
          </div>

          <div className="vault-meta-strip">
            {linkedIdea && <button type="button" className="quiet icon-label vault-idea-chip" title={ideaTitle(linkedIdea)} onClick={() => openIdea(linkedIdea.id)}>
              <Icon name="discussion" /><span>关联对话：{ideaTitle(linkedIdea)}</span>
            </button>}
            <div className="vault-tags-editor" aria-label="笔记标签">
              <Icon name="tag" />
              {parsedTagList.map(item => (
                <span key={item} className="vault-tag-chip">
                  <span>#{item}</span>
                  <button type="button" aria-label={`移除标签 ${item}`} onClick={() => removeNoteTag(item)}>
                    <Icon name="close" />
                  </button>
                </span>
              ))}
              <input
                className="vault-tag-draft-input"
                value={tagDraft}
                maxLength={32}
                placeholder={parsedTagList.length ? '+ 添加标签' : '输入标签后回车…'}
                aria-label="添加笔记标签"
                onChange={event => setTagDraft(event.target.value)}
                onKeyDown={event => {
                  if (event.nativeEvent?.isComposing || event.keyCode === 229) return;
                  if (event.key === 'Enter' || event.key === ',' || event.key === '，') {
                    event.preventDefault();
                    addNoteTag(tagDraft);
                  } else if (event.key === 'Backspace' && !tagDraft && parsedTagList.length) {
                    removeNoteTag(parsedTagList.at(-1));
                  }
                }}
                onBlur={() => { if (tagDraft.trim()) addNoteTag(tagDraft); }}
              />
            </div>
          </div>

          {isLatexDraft && <div className="vault-latex-notice" role="status">
            <Icon name="bibtex" />
            <span>这是一篇 <strong>LaTeX 论文文稿</strong>，建议在「文献库 → LaTeX 写作」中进行可视化排版、公式编辑与 XeLaTeX PDF 编译。</span>
          </div>}

          {confirmDelete && <div className="vault-delete-confirm" role="alertdialog" aria-label="确认删除笔记">
            <p>确认删除笔记「{selected.title}」？关联的讨论记录会保留，此操作不可撤销。</p>
            <div className="inline-actions">
              <button type="button" className="quiet" disabled={deleting} onClick={() => setConfirmDelete(false)}>取消</button>
              <button type="button" className="delete-confirm" disabled={deleting} onClick={() => void remove()}>{deleting ? '删除中…' : '确认删除'}</button>
            </div>
          </div>}

          {viewMode !== 'preview' && noteFormat === 'markdown' && <div className="vault-format-bar" role="toolbar" aria-label="Markdown 格式工具栏">
            <div className="vault-format-group">
              <Tooltip content="一级标题"><button type="button" className="quiet" onClick={() => insertLinePrefix('# ')}>H1</button></Tooltip>
              <Tooltip content="二级标题"><button type="button" className="quiet" onClick={() => insertLinePrefix('## ')}>H2</button></Tooltip>
              <Tooltip content="三级标题"><button type="button" className="quiet" onClick={() => insertLinePrefix('### ')}>H3</button></Tooltip>
            </div>
            <span className="vault-format-sep" aria-hidden="true" />
            <div className="vault-format-group">
              <Tooltip content="加粗"><button type="button" className="quiet" onClick={() => wrapSelection('**', '**', '加粗文本')}><strong>B</strong></button></Tooltip>
              <Tooltip content="斜体"><button type="button" className="quiet" onClick={() => wrapSelection('*', '*', '斜体文本')}><em>I</em></button></Tooltip>
              <Tooltip content="删除线"><button type="button" className="quiet" onClick={() => wrapSelection('~~', '~~', '删除文本')}><del>S</del></button></Tooltip>
              <Tooltip content="行内代码"><button type="button" className="quiet" onClick={() => wrapSelection('`', '`', 'code')}>{'</>'}</button></Tooltip>
            </div>
            <span className="vault-format-sep" aria-hidden="true" />
            <div className="vault-format-group">
              <Tooltip content="待办清单"><button type="button" className="quiet icon-label" onClick={() => insertLinePrefix('- [ ] ')}><Icon name="check" />待办</button></Tooltip>
              <Tooltip content="引用块"><button type="button" className="quiet" onClick={() => insertLinePrefix('> ')}>引用</button></Tooltip>
              <Tooltip content="Callout 提示块"><button type="button" className="quiet" onClick={() => insertLinePrefix('> [!note] 要点\n> ')}>提示块</button></Tooltip>
              <Tooltip content="插入对比表格"><button type="button" className="quiet icon-label" onClick={() => insertLinePrefix('| 维度 | 方法 A | 方法 B |\n| --- | --- | --- |\n| 指标 | | |\n')}><Icon name="table" />表格</button></Tooltip>
              <Tooltip content="插入代码块"><button type="button" className="quiet" onClick={() => wrapSelection('```python\n', '\n```', '# code')}>代码块</button></Tooltip>
              <Tooltip content="插入双向链接"><button type="button" className="quiet" onClick={() => wrapSelection('[[', ']]', '目标笔记')}>[[双链]]</button></Tooltip>
            </div>
            <span className="vault-format-hint muted">输入 <code>/</code> 呼出块命令 · <code>[[</code> 关联笔记</span>
          </div>}

          {viewMode !== 'preview' && noteFormat === 'latex' && <div className="vault-format-bar" role="toolbar" aria-label="LaTeX 快捷片段工具栏">
            <div className="vault-format-group">
              <Tooltip content="插入一级章节"><button type="button" className="quiet" onClick={() => wrapSelection('\\section{', '}', '章节标题')}>章节</button></Tooltip>
              <Tooltip content="插入二级小节"><button type="button" className="quiet" onClick={() => wrapSelection('\\subsection{', '}', '小节标题')}>小节</button></Tooltip>
            </div>
            <span className="vault-format-sep" aria-hidden="true" />
            <div className="vault-format-group">
              <Tooltip content="加粗"><button type="button" className="quiet" onClick={() => wrapSelection('\\textbf{', '}', '加粗内容')}><strong>B</strong></button></Tooltip>
              <Tooltip content="斜体强调"><button type="button" className="quiet" onClick={() => wrapSelection('\\emph{', '}', '强调内容')}><em>I</em></button></Tooltip>
            </div>
            <span className="vault-format-sep" aria-hidden="true" />
            <div className="vault-format-group">
              <Tooltip content="行内公式"><button type="button" className="quiet" onClick={() => wrapSelection('$', '$', 'E = mc^2')}>$ 公式 $</button></Tooltip>
              <Tooltip content="独立公式环境"><button type="button" className="quiet" onClick={() => wrapSelection('\\begin{equation}\n  ', '\n\\end{equation}\n', '\\hat{y} = f(x;\\theta)')}>独立公式</button></Tooltip>
              <Tooltip content="无序列表"><button type="button" className="quiet" onClick={() => wrapSelection('\\begin{itemize}\n  \\item ', '\n\\end{itemize}\n', '要点')}>列表</button></Tooltip>
              <Tooltip content="文献引用"><button type="button" className="quiet" onClick={() => wrapSelection('\\cite{', '}', 'key')}>引用</button></Tooltip>
            </div>
            <span className="vault-format-hint muted">LaTeX · 右侧实时渲染公式与章节</span>
          </div>}
        </header>

        {/* Main Writing / Preview Workspace */}
        <div className="vault-workspace-body" data-mode={viewMode}>
          {viewMode !== 'preview' && <div className="vault-source-pane">
            {viewMode === 'split' && <div className="vault-pane-kicker">
              <span>{noteFormat === 'latex' ? 'LaTeX 源码' : noteFormat === 'txt' ? '纯文本 (TXT)' : 'Markdown 源码'}</span>
              <span className="muted">{lineCount} 行</span>
            </div>}
            <textarea
              ref={editorRef}
              className="vault-markdown-input"
              data-mono={isLatexDraft || undefined}
              value={markdown}
              placeholder={noteFormat === 'latex'
                ? '在此编写 LaTeX 源码（支持 \\section、$E=mc^2$、\\begin{equation} 等）…'
                : noteFormat === 'txt'
                  ? '在此输入纯文本内容（原样保留换行与缩进，不解析 Markdown 语法）…'
                  : '在此开始写作… 输入 / 插入标题、表格、提示块或代码块，输入 [[ 建立双向链接'}
              aria-label="笔记正文"
              onChange={handleEditorInput}
              onKeyDown={handleEditorKeyDown}
              onBlur={() => { setWikiSuggest(null); setSlashMenu(null); void pending.flush(); }}
              onClick={() => { setWikiSuggest(null); setSlashMenu(null); }}
            />
            {wikiSuggest && (
              <div className="vault-float-suggest" role="listbox" aria-label="双向链接补全">
                <div className="vault-suggest-head">{wikiCandidates.length ? '链接到已有笔记' : '输入目标笔记标题'}</div>
                {wikiCandidates.map((item, index) => (
                  <button key={item.id} type="button" role="option" aria-selected={choice === index} className="vault-suggest-item"
                    onMouseDown={e => e.preventDefault()}
                    onClick={() => insertWikiCompletion(item.title)}>
                    <Icon name="document" />
                    <span>{item.title}</span>
                  </button>
                ))}
                {wikiSuggest.query.trim() && !wikiCandidates.some(n => n.title.toLowerCase() === wikiSuggest.query.trim().toLowerCase()) && (
                  <button type="button" role="option" aria-selected={choice === wikiCandidates.length} className="vault-suggest-item vault-suggest-create"
                    onMouseDown={e => e.preventDefault()}
                    onClick={() => insertWikiCompletion(wikiSuggest.query.trim())}>
                    <Icon name="plus" />
                    <span>新建链接 [[{wikiSuggest.query.trim()}]]</span>
                  </button>
                )}
              </div>
            )}
            {slashMenu && filteredSlash.length > 0 && (
              <div className="vault-float-suggest" role="listbox" aria-label="斜杠命令">
                <div className="vault-suggest-head">插入块（斜杠命令）</div>
                {filteredSlash.map((cmd, index) => (
                  <button key={cmd.id} type="button" role="option" aria-selected={choice === index} className="vault-suggest-item"
                    onMouseDown={e => e.preventDefault()}
                    onClick={() => applySlashCommand(cmd)}>
                    <strong>{cmd.label}</strong>
                    <small className="muted">{cmd.hint}</small>
                  </button>
                ))}
              </div>
            )}
          </div>}

          {viewMode !== 'edit' && <div className="vault-preview-pane" ref={previewRef}>
            {viewMode === 'split' && <div className="vault-pane-kicker">
              <span>{noteFormat === 'latex' ? 'LaTeX 排版与公式预览' : noteFormat === 'txt' ? '纯文本阅读视图' : 'Markdown 阅读预览'}</span>
              <span className="muted">{charCount} 字</span>
            </div>}
            <div className="vault-preview-scroll">
              <div className="vault-preview-sheet">
                {noteFormat === 'latex' ? (
                  <div className="vault-latex-rendered" dangerouslySetInnerHTML={{ __html: latexPreviewHtml }} />
                ) : noteFormat === 'txt' ? (
                  markdown.trim()
                    ? <pre className="vault-txt-preview">{markdown}</pre>
                    : <div className="vault-preview-empty muted">暂无纯文本内容</div>
                ) : (
                  <MarkdownPreview
                    markdown={markdown}
                    notesByTitle={notesByTitle}
                    onWikiLink={target => void handleWikiLinkClick(target)}
                    onTagClick={t => { setSource('all'); setQuery(''); setTag(t); revealList(); }}
                    onToggleTask={lineIdx => applyMarkdownChange(toggleCheckboxAtLine(markdown, lineIdx))}
                    emptyHint={viewMode === 'split' ? '左侧开始输入 Markdown，此处实时渲染阅读视图' : '暂无正文内容'}
                  />
                )}
              </div>
            </div>
          </div>}
        </div>

        {/* Status Bar */}
        <footer className="vault-statusbar">
          <div className="vault-status-left">
            <span><MetricNumber value={charCount} suffix=" 字" /></span>
            <span><MetricNumber value={lineCount} suffix=" 行" /></span>
            <span>阅读 <MetricNumber value={readMinutes} suffix=" 分钟" /></span>
            <span><MetricNumber value={outlinks.length} suffix=" 出链" /> · <MetricNumber value={backlinks.length} suffix=" 反链" /></span>
          </div>
          <div className="vault-status-right">
            {inlineTags.length > 0 && <span>{inlineTags.length} 个正文标签</span>}
            <span className="save-dot" data-state={status === '保存失败' ? 'error' : status === '正在保存…' ? 'saving' : 'saved'} aria-hidden="true" />
            <span className="note-save-status" role="status">{status || '已同步'}</span>
          </div>
        </footer>
      </> : <div className="notes-empty-editor vault-empty-canvas">
        <Icon name="document" />
        <h3>{notes.length ? '选择笔记' : '笔记库'}</h3>
        <div className="inline-actions">
          <button type="button" className="primary icon-label" onClick={() => void createNote()}>
            <Icon name="plus" />新建
          </button>
          <button type="button" className="quiet" onClick={() => void createNote(noteTemplates[0])}>
            文献精读
          </button>
        </div>
      </div>}
    </div>

    {/* Document inspector */}
    {showInspector && selected && <aside className="vault-inspector" aria-label="大纲与双向链接面板">
      <header className="vault-inspector-head">
        <MotionSwitch className="segmented-pills vault-inspector-tabs" role="group" aria-label="笔记信息">
          {[['outline', '大纲', headings.length], ['links', '双链', backlinks.length + outlinks.length], ['info', '属性', 0]].map(([id, label, count]) =>
            <button key={id} type="button" aria-pressed={inspectorTab === id} onClick={() => setInspectorTab(id)}>
              {label}{count > 0 && <small>{count}</small>}
            </button>)}
        </MotionSwitch>
      </header>

      <div className="vault-inspector-body">
        {inspectorTab === 'outline' && (
          headings.length > 0
            ? <nav className="vault-outline-list" aria-label="文档大纲">
                {headings.map(h => (
                  <button key={h.id} type="button" className="vault-outline-item" data-level={h.level}
                    onClick={() => jumpToHeading(h)}>
                    {h.text}
                  </button>
                ))}
              </nav>
            : <p className="muted vault-empty-hint">暂无大纲</p>
        )}

        {inspectorTab === 'links' && <div className="vault-links-panel">
          <section>
            <h4>反向链接 · {backlinks.length}</h4>
            {backlinks.length > 0
              ? backlinks.map(link => (
                  <button key={link.id} type="button" className="vault-backlink-card" onClick={() => openNote(link.id)}>
                    <strong>{link.title}</strong>
                    <p>{link.snippet}</p>
                  </button>
                ))
              : <p className="muted vault-empty-hint vault-backlinks-empty">暂无反向链接</p>}
          </section>
          <section>
            <h4>出链 · {outlinks.length}</h4>
            {outlinks.length > 0
              ? outlinks.map(link => {
                  const exists = notesByTitle.has(link.target.toLowerCase());
                  return <button key={link.target} type="button" className="vault-outlink-row"
                    onClick={() => void handleWikiLinkClick(link.target)}>
                    <span className="vault-outlink-dot" data-resolved={exists ? 'true' : 'false'} />
                    <span>{link.target}</span>
                    <small className="muted">{exists ? '跳转' : '新建'}</small>
                  </button>;
                })
              : <p className="muted vault-empty-hint">暂无出链</p>}
          </section>
        </div>}

        {inspectorTab === 'info' && <dl className="vault-properties">
          <div><dt>来源类型</dt><dd>{sourceLabels[selected.sourceType] || '独立笔记'}</dd></div>
          <div><dt>创建时间</dt><dd>{selected.created ? timeFormat.format(new Date(selected.created)) : '—'}</dd></div>
          <div><dt>最近更新</dt><dd>{selected.updated ? timeFormat.format(new Date(selected.updated)) : '—'}</dd></div>
          <div><dt>置顶状态</dt><dd className="vault-pin-status">
            {selected.pinned ? '已置顶' : '未置顶'}
            <button type="button" className="quiet" onClick={() => void togglePin()}>
              {selected.pinned ? '取消置顶' : '置顶'}
            </button>
          </dd></div>
          <div><dt>字数 / 行数</dt><dd>{charCount} 字 · {lineCount} 行</dd></div>
        </dl>}
      </div>
    </aside>}
  </section>;
}
