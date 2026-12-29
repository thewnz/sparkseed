import { MotionSwitch } from './ui/motion-switch.jsx';
import { useDeferredValue, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { ideaDates, ideaTitle } from './idea-text.mjs';
import { workKinds, workStages, workStates } from './research-work.jsx';
import { workStageGroup, workStageLabel } from '../desktop/work-stage.mjs';
import { mandateLabel, policyNoticeText } from './work-labels.mjs';
import { Icon } from './icons.jsx';
import { ResearchTaskDelete } from './research-task-delete.jsx';
import { MetricNumber } from './ui/metric-number.jsx';
import { DateRangeFilter } from './ui/date-filter.jsx';
import { notify } from './ui/toast.jsx';
import { errorText } from './ui-utils.mjs';
import { hasPageCache, readPageCache, useCachedState, warmPageCache } from './page-cache.mjs';
import { PageSkeleton } from './ui/page-skeleton.jsx';
import './task-board.css';

export function warmPage() {
  return Promise.all([
    warmPageCache('tasks', () => window.recorder.researchDashboard()),
    warmPageCache('task-health', () => window.recorder.workHealth?.()),
  ]);
}

function openingFilter(rows, ideas) {
  if (!rows || !ideas.length) return '';
  const ids = new Set(ideas.map(idea => idea.id));
  const seen = new Set(rows.filter(row => ids.has(row.idea_id)).map(groupOf));
  if (seen.has('attention')) return 'attention';
  if (seen.has('active')) return 'active';
  if (seen.has('ready')) return 'ready';
  return 'attention';
}

const groups = [
  { id: 'attention', label: '待处理', empty: '暂无待处理任务' },
  { id: 'active', label: '运行中', empty: '暂无运行中任务' },
  { id: 'ready', label: '已完成', empty: '暂无已完成任务' },
  { id: 'all', label: '全部任务', empty: '暂无任务' },
];

const kinds = [
  { id: 'initial', icon: 'search' },
  { id: 'deep', icon: 'document' },
  { id: 'synthesis', icon: 'stars' },
];
const kindIcon = Object.fromEntries(kinds.map(k => [k.id, k.icon]));

const stageOrder = ['plan', 'search', 'read', 'review'];
const groupOf = row => workStageGroup(row.workStage);
const stageText = row => workStageLabel(row.workStage) || workStates[row.status] || row.status;
const toneOf = row => (row.status === 'failed' ? 'error'
  : row.status === 'waiting' || row.status === 'paused' ? 'warn'
    : groupOf(row) === 'ready' ? 'ok' : 'info');

function openActionLabel(row) {
  if (row.status === 'waiting') return '确认问题';
  if (row.status === 'ready' && row.kind === 'initial' && !(row.findings?.length) && String(row.summary || '').startsWith('已选定查证问题')) {
    return '打开思辨';
  }
  return row.status === 'ready' ? '查看报告' : '打开思辨';
}

function inDateRange(value, range) {
  if (!range?.from) return true;
  const ts = Date.parse(value);
  if (!Number.isFinite(ts)) return false;
  const fromStart = new Date(range.from.getFullYear(), range.from.getMonth(), range.from.getDate(), 0, 0, 0, 0).getTime();
  if (ts < fromStart) return false;
  if (!range.to) return true;
  const toEnd = new Date(range.to.getFullYear(), range.to.getMonth(), range.to.getDate(), 23, 59, 59, 999).getTime();
  return ts <= toEnd;
}

const formatDate = value => value && Number.isFinite(Date.parse(value)) ? ideaDates.format(new Date(value)) : '';
const findingText = item => (typeof item === 'string' ? item : item?.claim || item?.summary || item?.title || '');

function summaryLine(row) {
  if (groupOf(row) === 'attention' && row.attention?.question) return row.attention.question;
  if (row.status === 'running' && workStages[row.stage]) return `正在处理：${workStages[row.stage]}`;
  return row.summary || row.question || '';
}

function JobProgress({ job }) {
  const done = job.status === 'ready';
  const steps = job.kind === 'synthesis' ? ['整理', '关联', '记忆'] : stageOrder.map(key => workStages[key]);
  const current = job.kind === 'synthesis' ? 0 : stageOrder.indexOf(job.stage);
  return <ol className="tb-progress" aria-label="任务进度">
    {steps.map((label, idx) => {
      const state = done || current > idx ? 'done' : current === idx ? 'active' : 'todo';
      return <li key={label} data-state={state} aria-current={state === 'active' ? 'step' : undefined}>
        <i aria-hidden="true" />{label}
      </li>;
    })}
  </ol>;
}

function Status({ row }) {
  return <span className="tb-status" data-tone={toneOf(row)}><i aria-hidden="true" />{stageText(row)}</span>;
}

export function ResearchDashboard({ ideas, entries, openJob }) {
  const [rows, setRows] = useCachedState('tasks', null);
  const [error, setError] = useState('');
  const [initialFilter] = useState(() => (hasPageCache('tasks') ? openingFilter(readPageCache('tasks'), ideas) : ''));
  const [filter, setFilter] = useState(initialFilter || 'attention');
  const [kindFilter, setKindFilter] = useState('all');
  const [query, setQuery] = useState('');
  const deferredQuery = useDeferredValue(query);
  const [dateRange, setDateRange] = useState(undefined);
  const [expandedId, setExpandedId] = useState('');
  const [viewMode, setViewMode] = useState('list');
  const [health, setHealth] = useCachedState('task-health', null);
  const [activeTranslations, setActiveTranslations] = useState([]);
  const filters = useRef(null);

  const problems = health?.effects?.filter(row => row.state === 'error') || [];

  useEffect(() => {
    let live = true;
    let version = 0;
    async function reload() {
      const request = ++version;
      try {
        const [jobs, nextHealth] = await Promise.all([
          window.recorder.researchDashboard(),
          window.recorder.workHealth?.().catch(() => null),
        ]);
        if (live && version === request) {
          setRows(jobs);
          if (nextHealth) setHealth(nextHealth);
          setError('');
        }
      } catch (err) {
        if (live && version === request) setError(errorText(err));
      }
    }
    const unsubscribe = window.recorder.onResearchWorkChanged(() => void reload());
    void reload();
    return () => { live = false; unsubscribe(); };
  }, []);

  useEffect(() => {
    let live = true;
    void window.recorder.getActiveTranslations?.().then(list => {
      if (live && Array.isArray(list)) setActiveTranslations(list.filter(item => item?.status === 'running'));
    }, () => {});
    const off = window.recorder.onFullTranslationProgress?.(ev => {
      if (!live || !ev?.paperId) return;
      setActiveTranslations(prev => {
        const rest = prev.filter(item => item.paperId !== ev.paperId);
        return ev.status === 'running' ? [ev, ...rest] : rest;
      });
    });
    return () => { live = false; off?.(); };
  }, []);

  const byId = useMemo(() => new Map(ideas.map(idea => [idea.id, idea])), [ideas]);
  const available = useMemo(() => rows?.filter(row => byId.has(row.idea_id)) || null, [rows, byId]);

  const counts = useMemo(() => {
    const next = { attention: 0, active: 0, ready: 0, all: available?.length || 0, initial: 0, deep: 0, synthesis: 0 };
    for (const row of available || []) {
      next[groupOf(row)] += 1;
      if (row.kind in next) next[row.kind] += 1;
    }
    return next;
  }, [available]);

  // Auto-switch from 'attention' to 'active' or 'ready' on initial load if attention is empty
  const autoSwitched = useRef(Boolean(initialFilter));
  useLayoutEffect(() => {
    if (!autoSwitched.current && available && ideas.length > 0) {
      autoSwitched.current = true;
      if (counts.attention === 0 && counts.active > 0) setFilter('active');
      else if (counts.attention === 0 && counts.ready > 0) setFilter('ready');
    }
  }, [available, ideas.length, counts]);

  const group = groups.find(item => item.id === filter) || groups[0];
  const visible = useMemo(() => {
    if (!available) return null;
    const term = deferredQuery.trim().toLowerCase();
    return available.filter(row => {
      if (filter !== 'all' && groupOf(row) !== filter) return false;
      if (kindFilter !== 'all' && row.kind !== kindFilter) return false;
      if (!inDateRange(row.created, dateRange)) return false;
      if (!term) return true;
      const ideaText = ideaTitle(byId.get(row.idea_id));
      return (ideaText + ' ' + (row.question || '') + ' ' + (workKinds[row.kind] || '')).toLowerCase().includes(term);
    });
  }, [available, filter, kindFilter, dateRange, deferredQuery, byId]);

  const refined = kindFilter !== 'all' || Boolean(query.trim()) || Boolean(dateRange?.from);
  const providerLabelOf = row => entries.find(item => item.id === row.provider)?.label || row.provider || '未指定模型';
  const titleOf = row => ideaTitle(byId.get(row.idea_id));
  const open = row => openJob({ ideaId: row.idea_id, jobId: row.id });

  function clearRefinements() {
    setKindFilter('all');
    setQuery('');
    setDateRange(undefined);
  }

  function handleDeleted() {
    notify.success('研究任务已删除');
    filters.current?.querySelector('[aria-pressed="true"]')?.focus({ preventScroll: true });
  }

  const removeButton = row => <ResearchTaskDelete
    job={row}
    title={(workKinds[row.kind] || row.kind) + ' · ' + (row.question || titleOf(row))}
    onDeleted={handleDeleted}
  />;

  return <section className="research-dashboard mission-control-page task-board">
    <header className="dashboard-command-bar">
      <div className="dashboard-brand">
        <span className="dashboard-brand-icon"><Icon name="queue" /></span>
        <h1>后台任务</h1>
        {problems.length > 0 && <span className="dashboard-health-pill" data-state="error">
          <i className="health-dot" aria-hidden="true" />
          队列异常 ({problems.length})
        </span>}
      </div>
      <MotionSwitch className="library-views segmented-pills" role="group" aria-label="研究任务状态" ref={filters}>
        {groups.map(item => <button type="button" className="quiet" key={item.id} aria-pressed={filter === item.id}
          onClick={() => setFilter(item.id)}>
          {item.label}
          {available && <span className="task-count"><MetricNumber value={counts[item.id]} /></span>}
        </button>)}
      </MotionSwitch>
    </header>

    <div className="dashboard-body tb-body">
      <div className="dashboard-findbar tb-toolbar">
        <div className="search-input-box dashboard-search">
          <Icon name="search" />
          <input type="search" value={query} maxLength={120} placeholder="搜索任务"
            aria-label="搜索任务" onChange={event => setQuery(event.target.value)} />
          {query && <button type="button" className="quiet" aria-label="清空任务搜索"
            onClick={event => { event.currentTarget.previousElementSibling.focus(); setQuery(''); }}><Icon name="close" /></button>}
        </div>
        <select className="tb-kind" aria-label="按任务类型筛选" value={kindFilter} onChange={event => setKindFilter(event.target.value)}>
          <option value="all">全部类型</option>
          {kinds.map(kind => <option key={kind.id} value={kind.id}>{workKinds[kind.id]}（{counts[kind.id]}）</option>)}
        </select>
        <DateRangeFilter range={dateRange} onChange={setDateRange} label="创建日期" />
        {refined && <button type="button" className="tb-clear" onClick={clearRefinements}>清除筛选</button>}
        <span className="tb-count" role="status">{visible ? `${visible.length} 项` : ''}</span>
        <button type="button" className="tb-view" aria-pressed={viewMode === 'table'}
          aria-label="表格视图" title={viewMode === 'table' ? '切换为清单' : '切换为表格'}
          onClick={() => setViewMode(mode => (mode === 'table' ? 'list' : 'table'))}>
          <Icon name="table" />
        </button>
      </div>

      {error && <p className="error" role="alert">{error}</p>}
      {problems.length > 0 && <p className="error" role="alert">
        后台队列异常：{problems.map(row => row.kind + '（' + (row.error || '等待重试') + '）').join('；')}
      </p>}
      {rows === null && !error && <PageSkeleton label="正在准备任务" />}

      {activeTranslations.length > 0 && (
        <ul className="tb-list" aria-label="进行中的后台翻译">
          {activeTranslations.map(item => (
            <li key={item.paperId} className="tb-item">
              <div className="tb-row">
                <div className="tb-main">
                  <span className="tb-icon" data-tone="info" aria-hidden="true"><Icon name="papers" /></span>
                  <span className="tb-copy">
                    <strong>{item.title ? `后台全文翻译 · ${item.title}` : '后台全文翻译'}</strong>
                    <span className="tb-line" data-tone="info">{item.message || `正在后台翻译 ${item.done || 0}/${item.total || 0} 页`}</span>
                    <span className="tb-meta">后台全文翻译 · 已完成 {item.done || 0}/{item.total || 0} 页</span>
                  </span>
                  <span className="tb-status" data-tone="info"><i aria-hidden="true" />翻译中</span>
                </div>
                <button type="button" className="quiet tb-open" onClick={() => {
                  if (item.request) void window.recorder.stopPaperTranslation?.(item.request).catch(() => {});
                  notify.info('已请求停止后台翻译');
                }}>停止</button>
              </div>
            </li>
          ))}
        </ul>
      )}

      {visible?.length === 0 && activeTranslations.length === 0 && <div className="page-empty-state">
        <Icon name="radar" />
        <h2>{refined ? '没有匹配的任务' : group.empty}</h2>
        <p className="muted">{refined ? '换个关键词，或清除筛选条件。' : '需要你确认或查看的研究任务会显示在这里。'}</p>
        {counts.all > 0 && <button type="button" className="quiet" onClick={() => { clearRefinements(); setFilter('all'); }}>查看全部 {counts.all} 项任务</button>}
      </div>}

      {visible?.length > 0 && viewMode === 'list' && (
        <ul className="tb-list" aria-label="任务队列">
          {visible.map(row => {
            const expanded = expandedId === row.id;
            const line = summaryLine(row);
            const findings = (row.findings || []).map(findingText).filter(Boolean).slice(0, 5);
            const detailId = `tb-detail-${row.id}`;
            return <li key={row.id} className="tb-item" data-expanded={expanded || undefined}>
              <div className="tb-row">
                <button type="button" className="tb-main" aria-expanded={expanded} aria-controls={expanded ? detailId : undefined}
                  onClick={() => setExpandedId(expanded ? '' : row.id)}>
                  <span className="tb-icon" data-tone={toneOf(row)} aria-hidden="true"><Icon name={kindIcon[row.kind] || 'queue'} /></span>
                  <span className="tb-copy">
                    <strong>{titleOf(row)}</strong>
                    {line && !(expanded && (line === row.summary || line === row.question)) && <span className="tb-line" data-tone={groupOf(row) === 'attention' ? toneOf(row) : undefined}>{line}</span>}
                    <span className="tb-meta">{[workKinds[row.kind], formatDate(row.created)].filter(Boolean).join(' · ')}</span>
                  </span>
                  <Status row={row} />
                  <Icon name="chevronDown" className="tb-chevron" />
                </button>
                <button type="button" className={row.status === 'waiting' ? 'primary tb-open' : 'quiet tb-open'} onClick={() => open(row)}>
                  {openActionLabel(row)}
                </button>
              </div>

              {expanded && <div className="tb-detail" id={detailId}>
                <JobProgress job={row} />
                {row.question && <div className="tb-block"><h3>查证问题</h3><p>{row.question}</p></div>}
                {(row.summary || findings.length > 0) && <div className="tb-block">
                  <h3>结果摘要</h3>
                  {row.summary && <p>{row.summary}</p>}
                  {findings.length > 0 && <ul>{findings.map((text, idx) => <li key={idx}>{text}</li>)}</ul>}
                </div>}
                {row.error && <p className="error" role="alert">{row.error}</p>}
                {row.policyNotice && <p className="tb-note" role="status">{policyNoticeText(row.policyNotice)}</p>}
                <footer className="tb-foot">
                  <span>{[
                    `模型 ${providerLabelOf(row)}`,
                    row.paper_count != null ? `${row.paper_count} 篇文献` : '',
                    row.mandate && !row.policyNotice ? mandateLabel(row.mandate) : '',
                  ].filter(Boolean).join(' · ')}</span>
                  {removeButton(row)}
                </footer>
              </div>}
            </li>;
          })}
        </ul>
      )}

      {visible?.length > 0 && viewMode === 'table' && (
        <div className="tb-table-wrap">
          <table className="tb-table">
            <thead>
              <tr><th>主题</th><th>类型</th><th>状态</th><th>创建时间</th><th><span className="visually-hidden">操作</span></th></tr>
            </thead>
            <tbody>
              {visible.map(row => (
                <tr key={row.id}>
                  <td className="tb-table-title">{titleOf(row)}</td>
                  <td>{workKinds[row.kind]}</td>
                  <td><Status row={row} /></td>
                  <td className="tb-muted">{formatDate(row.created) || '—'}</td>
                  <td>
                    <div className="tb-table-actions">
                      <button type="button" className={row.status === 'waiting' ? 'primary' : 'quiet'} onClick={() => open(row)}>{openActionLabel(row)}</button>
                      {removeButton(row)}
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  </section>;
}
