import { Meter } from '@base-ui/react/meter';
import { MotionSwitch } from './ui/motion-switch.jsx';
import { useDeferredValue, useEffect, useMemo, useRef, useState } from 'react';
import { ideaDates, ideaTitle } from './idea-text.mjs';
import { workKinds, workStages, workStates } from './research-work.jsx';
import { workStageGroup, workStageLabel } from '../desktop/work-stage.mjs';
import { mandateLabel, policyNoticeText } from './work-labels.mjs';
import { Icon as SharedIcon } from './icons.jsx';
import { ResearchTaskDelete } from './research-task-delete.jsx';
import { MetricNumber } from './ui/metric-number.jsx';
import { DateRangeFilter } from './ui/date-filter.jsx';
import { notify } from './ui/toast.jsx';

function Icon({ name }) {
  const glyph = name === 'tasks' ? 'queue' : name === 'papers' ? 'document' : name;
  return <SharedIcon name={glyph} />;
}

const groups = [
  { id: 'attention', label: '待处理', empty: '暂无待处理任务' },
  { id: 'active', label: '运行中', empty: '暂无运行中任务' },
  { id: 'ready', label: '已完成', empty: '暂无已完成任务' },
  { id: 'all', label: '全部任务', empty: '暂无任务' },
];

const stageOrder = ['plan', 'search', 'read', 'review'];
const pipelineLabels = { plan: '范围', search: '检索', read: '正文', review: '证据' };
const groupOf = row => workStageGroup(row.workStage);
const stageText = row => workStageLabel(row.workStage) || workStates[row.status] || row.status;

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

function JobPipelineTrack({ job, detailed = false }) {
  if (job.kind === 'synthesis') {
    const done = job.status === 'ready';
    return <div className="job-pipeline-mini" data-detailed={detailed || undefined} aria-label="任务阶段管线">
      <span className="pipeline-step" data-state={done ? 'done' : 'active'}>整理</span>
      <span className="pipeline-step" data-state={done ? 'done' : ''}>关联</span>
      <span className="pipeline-step" data-state={done ? 'done' : ''}>记忆</span>
    </div>;
  }
  const currentIdx = stageOrder.indexOf(job.stage);
  const doneAll = job.status === 'ready';
  return <div className="job-pipeline-mini" data-detailed={detailed || undefined} aria-label="任务阶段管线">
    {stageOrder.map((key, idx) => {
      const state = doneAll || (currentIdx > idx) ? 'done' : currentIdx === idx ? 'active' : '';
      return <span key={key} className="pipeline-step" data-state={state} title={workStages[key]}>
        <span aria-hidden="true">{pipelineLabels[key]}</span>
        <span className="visually-hidden">{workStages[key]}</span>
      </span>;
    })}
  </div>;
}

export function ResearchDashboard({ ideas, entries, openJob }) {
  const [rows, setRows] = useState(null);
  const [error, setError] = useState('');
  const [filter, setFilter] = useState('attention');
  const [kindFilter, setKindFilter] = useState('all');
  const [query, setQuery] = useState('');
  const deferredQuery = useDeferredValue(query);
  const [dateRange, setDateRange] = useState(undefined);
  const [selectedId, setSelectedId] = useState('');
  const [viewMode, setViewMode] = useState('split');
  const [health, setHealth] = useState(null);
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
        if (live && version === request) setError(String(err?.message || err || '').replace(/^Error invoking remote method '[^']+': Error: /, ''));
      }
    }
    const unsubscribe = window.recorder.onResearchWorkChanged(() => void reload());
    void reload();
    return () => { live = false; unsubscribe(); };
  }, []);

  const byId = useMemo(() => new Map(ideas.map(idea => [idea.id, idea])), [ideas]);
  const available = useMemo(() => rows?.filter(row => byId.has(row.idea_id)) || null, [rows, byId]);

  const counts = useMemo(() => ({
    attention: available?.filter(row => groupOf(row) === 'attention').length || 0,
    active: available?.filter(row => groupOf(row) === 'active').length || 0,
    ready: available?.filter(row => groupOf(row) === 'ready').length || 0,
    all: available?.length || 0,
  }), [available]);

  // Auto-switch from 'attention' to 'active' or 'ready' on initial load if attention is empty
  const autoSwitched = useRef(false);
  useEffect(() => {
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

  const selectedJob = useMemo(() => {
    if (!visible?.length) return null;
    return visible.find(row => row.id === selectedId) || visible[0];
  }, [visible, selectedId]);

  useEffect(() => {
    if (!visible?.length) {
      if (selectedId) setSelectedId('');
      return;
    }
    if (!visible.some(row => row.id === selectedId)) {
      setSelectedId(visible[0].id);
    }
  }, [visible, selectedId]);

  const initialCount = available?.filter(row => row.kind === 'initial').length || 0;
  const deepCount = available?.filter(row => row.kind === 'deep').length || 0;
  const synthesisCount = available?.filter(row => row.kind === 'synthesis').length || 0;
  const isActive = kind => available?.some(row => row.kind === kind && groupOf(row) === 'active');
  const initialActive = isActive('initial');
  const deepActive = isActive('deep');
  const finishedByKind = useMemo(() => {
    const totals = new Map();
    for (const row of available || []) {
      if (groupOf(row) === 'ready') totals.set(row.kind, (totals.get(row.kind) || 0) + 1);
    }
    return totals;
  }, [available]);
  const workers = [
    { id: 'router', icon: 'radar', title: '任务总览', count: counts.all,
      meta: counts.attention ? `${counts.attention} 项待确认` : '待命', active: counts.active > 0 || counts.attention > 0 },
    { id: 'initial', icon: 'search', title: '文献初查', count: initialCount,
      meta: initialActive ? '检索中' : '待命', active: initialActive },
    { id: 'deep', icon: 'papers', title: '文献深查', count: deepCount,
      meta: deepActive ? '核验中' : '待命', active: deepActive },
    { id: 'synthesis', icon: 'stars', title: '研究整理', count: synthesisCount,
      meta: problems.length ? `异常 ${problems.length}` : '待命', active: isActive('synthesis') },
  ];

  const providerLabelOf = row => entries.find(item => item.id === row.provider)?.label || row.provider || '未指定模型';
  const formatDate = value => value && Number.isFinite(Date.parse(value)) ? ideaDates.format(new Date(value)) : '—';

  function resetFilters() {
    setFilter('all');
    setKindFilter('all');
    setQuery('');
    setDateRange(undefined);
  }

  function handleDeleted() {
    notify.success('研究任务已删除');
    filters.current?.querySelector('[aria-pressed="true"]')?.focus({ preventScroll: true });
  }

  return <section className="research-dashboard mission-control-page">
    <header className="dashboard-command-bar">
      <div className="dashboard-brand">
        <span className="dashboard-brand-icon"><Icon name="tasks" /></span>
        <h1>后台任务</h1>
        <span className="dashboard-health-pill" data-state={problems.length ? 'error' : 'ok'}>
          <i className="health-dot" aria-hidden="true" />
          {problems.length ? `队列异常 (${problems.length})` : '运行正常'}
        </span>
      </div>
      <MotionSwitch className="library-views segmented-pills" role="group" aria-label="研究任务状态" ref={filters}>
        {groups.map(item => <button type="button" className="quiet" key={item.id} aria-pressed={filter === item.id}
          onClick={() => setFilter(item.id)}>
          {item.label}
          {available && <span className="task-count"><MetricNumber value={counts[item.id]} /></span>}
        </button>)}
      </MotionSwitch>
    </header>

    <div className="dashboard-body">
      <div className="superagent-workers-strip ant-grid-24" role="group" aria-label="按任务类型筛选">
        {workers.map(worker => <button key={worker.id} type="button" className="superagent-worker-card col-span-6"
          data-active={worker.active || undefined}
          aria-pressed={worker.id === 'router' ? kindFilter === 'all' : kindFilter === worker.id}
          onClick={() => setKindFilter(worker.id === 'router' || kindFilter === worker.id ? 'all' : worker.id)}>
          <span className="worker-card-head">
            <span className="worker-icon-well"><Icon name={worker.icon} /></span>
            <strong>{worker.title}</strong>
            <i className="worker-dot" aria-hidden="true" />
          </span>
          <span className="worker-card-stats">
            <strong><MetricNumber value={worker.count} /></strong>
            <small>{worker.meta}</small>
          </span>
          <TaskMeter done={worker.id === 'router' ? counts.ready : finishedByKind.get(worker.id) || 0} total={worker.count} />
        </button>)}
      </div>

      <div className="dashboard-findbar">
        <div className="search-input-box dashboard-search">
          <Icon name="search" />
          <input type="search" value={query} maxLength={120} placeholder="搜索任务"
            aria-label="搜索任务" onChange={event => setQuery(event.target.value)} />
          {query && <button type="button" className="quiet" aria-label="清空任务搜索"
            onClick={event => { event.currentTarget.previousElementSibling.focus(); setQuery(''); }}><SharedIcon name="close" /></button>}
        </div>
        <DateRangeFilter range={dateRange} onChange={setDateRange} label="创建日期" />
        <MotionSwitch className="segmented-pills dashboard-view-switch" role="group" aria-label="任务视图">
          <button type="button" className="quiet icon-label" aria-pressed={viewMode === 'split'} onClick={() => setViewMode('split')}>
            <Icon name="list" />清单
          </button>
          <button type="button" className="quiet icon-label" aria-pressed={viewMode === 'table'} onClick={() => setViewMode('table')}>
            <Icon name="table" />表格
          </button>
        </MotionSwitch>
        <span className="library-result-count" role="status">
          显示 <MetricNumber value={visible?.length ?? 0} /> / <MetricNumber value={counts.all} /> 项
        </span>
        {(filter !== 'all' || kindFilter !== 'all' || query.trim() || Boolean(dateRange?.from)) &&
          <button type="button" className="quiet" onClick={resetFilters}>重置筛选</button>}
      </div>

      {error && <p className="error" role="alert">{error}</p>}
      {problems.length > 0 && <p className="error" role="alert">
        后台队列异常：{problems.map(row => row.kind + '（' + (row.error || '等待重试') + '）').join('；')}
      </p>}
      {rows === null && !error && <p role="status" className="muted">正在读取任务…</p>}

      {visible?.length === 0 && <div className="page-empty-state">
        <Icon name="radar" />
        <h2>{kindFilter !== 'all' || query.trim() || Boolean(dateRange?.from) ? '没有匹配的任务' : '后台任务'}</h2>
        <p className="muted">{group.empty}</p>
        {counts.all > 0 && <button type="button" className="quiet" onClick={resetFilters}>查看全部 {counts.all} 项任务</button>}
      </div>}

      {visible && visible.length > 0 && viewMode === 'split' && (
        <div className="dashboard-split ant-grid-24">
          <div className="dashboard-queue-panel col-span-14" role="list" aria-label="任务队列">
            {visible.map(row => {
              const isSelected = selectedJob?.id === row.id;
              return <button
                key={row.id}
                type="button"
                role="listitem"
                className="dashboard-queue-row"
                data-selected={isSelected || undefined}
                data-stage-group={groupOf(row)}
                aria-current={isSelected ? 'true' : undefined}
                onClick={() => setSelectedId(row.id)}
              >
                <span className="queue-row-top">
                  <span className="queue-status-dot" data-status={row.status} aria-hidden="true" />
                  <span className="mini-tag">{workKinds[row.kind]}</span>
                  <strong className="queue-row-title">{ideaTitle(byId.get(row.idea_id))}</strong>
                  <span className="status-pill" data-status={row.status}>{stageText(row)}</span>
                </span>
                <span className="queue-row-bottom">
                  <JobPipelineTrack job={row} />
                  <span className="queue-row-meta muted">
                    {providerLabelOf(row)} · {formatDate(row.created)}
                  </span>
                </span>
                {row.attention?.question && row.status === 'waiting' && (
                  <span className="queue-row-cue">
                    <Icon name="notice" />
                    <span>待确认 · {row.attention.question}</span>
                  </span>
                )}
              </button>;
            })}
          </div>

          {selectedJob && (
            <aside className="dashboard-inspector-panel col-span-10" aria-label="任务详情">
              <header className="inspector-header">
                <div className="inspector-badges">
                  <span className="mini-tag accent">{workKinds[selectedJob.kind]}</span>
                  {selectedJob.mandate && <span className="mini-tag">{mandateLabel(selectedJob.mandate)}</span>}
                  <span className="status-pill" data-status={selectedJob.status}>{stageText(selectedJob)}</span>
                </div>
                <h2 className="inspector-title">{ideaTitle(byId.get(selectedJob.idea_id))}</h2>
              </header>

              <JobPipelineTrack job={selectedJob} detailed />

              {selectedJob.attention?.question && selectedJob.status === 'waiting' && (
                <div className="job-attention-callout">
                  <Icon name="notice" />
                  <span><strong>待确认</strong>{selectedJob.attention.question}</span>
                </div>
              )}

              {selectedJob.policyNotice && (
                <p className="muted work-policy-notice" role="status">{policyNoticeText(selectedJob.policyNotice)}</p>
              )}

              {selectedJob.question && (
                <div className="inspector-section">
                  <span className="inspector-section-label">查证问题</span>
                  <p className="inspector-question">{selectedJob.question}</p>
                </div>
              )}

              {(selectedJob.summary || selectedJob.findings?.length > 0) && (
                <div className="inspector-summary-block">
                  <span className="inspector-section-label">结果摘要</span>
                  {selectedJob.summary && <p className="inspector-summary-copy">{selectedJob.summary}</p>}
                  {selectedJob.findings?.length > 0 && (
                    <ul className="inspector-findings-list">
                      {selectedJob.findings.slice(0, 5).map((item, idx) => (
                        <li key={idx}>{typeof item === 'string' ? item : item?.claim || item?.summary || item?.title || ''}</li>
                      ))}
                    </ul>
                  )}
                </div>
              )}

              <dl className="inspector-meta-list">
                <div>
                  <dt>执行引擎</dt>
                  <dd>{providerLabelOf(selectedJob)}</dd>
                </div>
                <div>
                  <dt>文献数</dt>
                  <dd>{selectedJob.paper_count !== null && selectedJob.paper_count !== undefined ? `${selectedJob.paper_count} 篇` : '—'}</dd>
                </div>
                <div>
                  <dt>创建时间</dt>
                  <dd>
                    {selectedJob.created && Number.isFinite(Date.parse(selectedJob.created))
                      ? <time dateTime={selectedJob.created}>{ideaDates.format(new Date(selectedJob.created))}</time>
                      : '—'}
                  </dd>
                </div>
              </dl>

              {selectedJob.error && <p className="error" role="alert">{selectedJob.error}</p>}

              <footer className="inspector-actions-footer">
                <button
                  type="button"
                  className={selectedJob.status === 'waiting' ? 'primary icon-label' : 'quiet icon-label'}
                  onClick={() => openJob({ ideaId: selectedJob.idea_id, jobId: selectedJob.id })}
                >
                  {openActionLabel(selectedJob)}
                  <Icon name="forward" />
                </button>
                <ResearchTaskDelete
                  job={selectedJob}
                  title={(workKinds[selectedJob.kind] || selectedJob.kind) + ' · ' + (selectedJob.question || ideaTitle(byId.get(selectedJob.idea_id)))}
                  onDeleted={handleDeleted}
                />
              </footer>
            </aside>
          )}
        </div>
      )}

      {visible && visible.length > 0 && viewMode === 'table' && (
        <div className="dashboard-table-wrap">
          <table className="dashboard-table">
            <thead>
              <tr>
                <th>类型</th>
                <th>主题</th>
                <th>阶段</th>
                <th>状态</th>
                <th>引擎与时间</th>
                <th>操作</th>
              </tr>
            </thead>
            <tbody>
              {visible.map(row => (
                <tr key={row.id} data-selected={selectedJob?.id === row.id || undefined} onClick={() => setSelectedId(row.id)}>
                  <td><span className="mini-tag">{workKinds[row.kind]}</span></td>
                  <td className="dashboard-table-title">
                    <strong>{ideaTitle(byId.get(row.idea_id))}</strong>
                    {row.attention?.question && row.status === 'waiting' && (
                      <span className="muted dashboard-table-sub">待确认 · {row.attention.question}</span>
                    )}
                  </td>
                  <td><JobPipelineTrack job={row} /></td>
                  <td><span className="status-pill" data-status={row.status}>{stageText(row)}</span></td>
                  <td className="muted dashboard-table-meta">
                    <span>{providerLabelOf(row)}</span>
                    <span> · </span>
                    <span>{formatDate(row.created)}</span>
                  </td>
                  <td className="dashboard-table-actions" onClick={event => event.stopPropagation()}>
                    <div className="inline-actions">
                      <button
                        type="button"
                        className={row.status === 'waiting' ? 'primary icon-label' : 'quiet icon-label'}
                        onClick={() => openJob({ ideaId: row.idea_id, jobId: row.id })}
                      >
                        {openActionLabel(row)}
                        <Icon name="forward" />
                      </button>
                      <ResearchTaskDelete
                        job={row}
                        title={(workKinds[row.kind] || row.kind) + ' · ' + (row.question || ideaTitle(byId.get(row.idea_id)))}
                        onDeleted={handleDeleted}
                      />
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

function TaskMeter({ done, total }) {
  return <Meter.Root render={<span />} className="task-meter" value={done} max={total || 1} aria-label="已完成任务">
    <Meter.Track render={<span />} className="task-meter-track">
      <Meter.Indicator render={<span />} className="task-meter-fill" />
    </Meter.Track>
    <span>{total ? '已完成 ' + done + '/' + total : '暂无任务'}</span>
  </Meter.Root>;
}
