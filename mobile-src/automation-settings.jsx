import { errorText } from './ui-utils.mjs';
import { useCachedState } from './page-cache.mjs';
import { PageSkeleton } from './ui/page-skeleton.jsx';
import { useEffect, useRef, useState } from 'react';
import { Icon } from './icons.jsx';
import { SettingsGroup, SettingsIntro } from './ui/settings-kit.jsx';
import { notify } from './ui/toast.jsx';
import {
  AUTOMATION_MODES, AUTOMATION_RULES, automationSummary, groupJobs, jobDetail, jobError, jobKind, jobNotice, jobStatusLabel,
} from './automation-view.mjs';

const api = window.recorder;
const dateFormat = new Intl.DateTimeFormat('zh-CN', { month: 'numeric', day: 'numeric', hour: '2-digit', minute: '2-digit' });
const DONE_PREVIEW = 4;

function JobRow({ job, busy, onAct, data }) {
  const kind = jobKind(job);
  const actionable = job.status === 'waiting' || job.status === 'failed';
  const time = job.created && Number.isFinite(Date.parse(job.created)) ? dateFormat.format(new Date(job.created)) : '';
  const working = busy === job.id;
  const notice = job.status === 'ended' ? '' : jobNotice(job.policyNotice, data);
  return <li className="auto-job" data-status={job.status}>
    <span className="auto-job-icon" aria-hidden="true"><Icon name={kind.icon} /></span>
    <div className="auto-job-body">
      <div className="auto-job-head">
        <strong>{job.title}</strong>
        <span className="auto-status" data-status={job.status === 'ended' && !job.result?.ok ? 'muted' : job.status}>{jobStatusLabel(job)}</span>
      </div>
      <p className="auto-job-meta">{jobDetail(job)}{time && <> · <time dateTime={job.created}>{time}</time></>}</p>
      {notice && <p className="auto-job-note" role="status">{notice}</p>}
      {job.error && <p className="auto-job-error">{jobError(job.error)}</p>}
      {actionable && <div className="auto-job-actions">
        <button type="button" className="primary" disabled={Boolean(busy)} onClick={() => onAct(job.status === 'waiting' ? 'approve' : 'retry', job.id)}>
          {working ? '处理中…' : job.status === 'waiting' ? '开始' : '重试'}</button>
        <button type="button" className="quiet" disabled={Boolean(busy)} onClick={() => onAct('dismiss', job.id)}>不需要</button>
      </div>}
    </div>
  </li>;
}

export function AutomationSettings() {
  const [data, setData] = useCachedState('automation', null);
  const [busy, setBusy] = useState('');
  const [error, setError] = useState('');
  const [showAllDone, setShowAllDone] = useState(false);
  const [reloadKey, setReloadKey] = useState(0);
  const reqSeq = useRef(0);
  const attentionRef = useRef(null);
  useEffect(() => {
    let live = true;
    const load = () => {
      const seq = ++reqSeq.current;
      void api.getAutomation().then(value => { if (live && seq === reqSeq.current) setData(value) },
        error => { if (live && seq === reqSeq.current) setError(errorText(error)); });
    };
    load();
    const stop = api.onAutomationChanged(load);
    return () => { live = false; stop(); };
  }, [reloadKey]);
  async function save(patch) {
    setBusy('save');
    setError('');
    try {
      const seq = ++reqSeq.current;
      const next = await api.saveAutomation(patch);
      if (seq === reqSeq.current) setData(next);
    }
    catch (error) { setError(errorText(error)); }
    finally { setBusy(''); }
  }
  async function act(action, id) {
    if (busy) return;
    setBusy(id);
    setError('');
    try {
      if (action === 'approve') { await api.approveAutomation(id); notify.success('已开始，完成后会显示在这里'); }
      else if (action === 'retry') { await api.retryAutomation(id); notify.success('已重新开始'); }
      else { await api.dismissAutomation(id); notify.info('已忽略这项任务'); }
      const seq = ++reqSeq.current;
      const next = await api.getAutomation();
      if (seq === reqSeq.current) setData(next);
    } catch (error) { setError(errorText(error)); }
    finally { setBusy(''); }
  }
  async function scan() {
    setBusy('scan');
    setError('');
    try {
      const before = new Set((data?.jobs || []).map(job => job.id));
      const seq = ++reqSeq.current;
      const next = await api.scanAutomation();
      if (seq === reqSeq.current) setData(next);
      const added = (next?.jobs || []).filter(job => !before.has(job.id)).length;
      if (added) notify.success(`找到 ${added} 项可以准备的内容`);
      else if (!AUTOMATION_RULES.some(rule => data?.[rule.key])) notify.info('请先选择要准备的内容');
      else notify.info('没有新的任务。如果还没接入 AI 模型，请先到「Agent 接入」设置');
    }
    catch (error) { setError(errorText(error)); }
    finally { setBusy(''); }
  }
  if (!data) return error
    ? <div className="auto-empty" role="alert">
      <span className="auto-empty-icon" aria-hidden="true"><Icon name="alert" /></span>
      <strong>暂时读不到自动化设置</strong>
      <p>{error}</p>
      <button type="button" className="quiet" onClick={() => { setError(''); setReloadKey(k => k + 1); }}>重新读取</button>
    </div>
    : <PageSkeleton variant="settings" label="正在准备自动化设置" rows={3} />;

  const jobs = Array.isArray(data.jobs) ? data.jobs : [];
  const groups = groupJobs(jobs);
  const off = data.mode === 'off';
  const attention = Math.max(Number(data.attention) || 0, groups.attention.length);
  const done = showAllDone ? groups.done : groups.done.slice(0, DONE_PREVIEW);
  const scanButton = <button type="button" className="quiet icon-label" disabled={Boolean(busy) || off} onClick={() => void scan()}>
    <span className={busy === 'scan' ? 'settings-spin' : 'settings-icon'}><Icon name="refresh" /></span>{busy === 'scan' ? '正在检查…' : '检查已有论文'}
  </button>;

  return <section className="automation-settings">
    <SettingsIntro title="自动化规则" description="导入新论文时，让 Sparkseed 帮你提前准备好阅读材料。" />

    {attention > 0 && <div className="auto-attention" role="status">
      <Icon name="bell" />
      <span>有 <b>{attention}</b> 项任务需要你处理</span>
      {groups.attention.length > 0 && <button type="button" className="quiet" onClick={() => attentionRef.current?.scrollIntoView({ block: 'start', behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' })}>去处理</button>}
    </div>}

    {error && <p className="error" role="alert">{error}</p>}

    <SettingsGroup title="怎么运行" description={automationSummary(data)}>
      <div className="auto-modes" role="radiogroup" aria-label="运行方式">
        {AUTOMATION_MODES.map(mode => <label key={mode.id} className="auto-mode" data-active={data.mode === mode.id}>
          <input className="visually-hidden" type="radio" name="automation-mode" checked={data.mode === mode.id}
            disabled={Boolean(busy)} onChange={() => void save({ mode: mode.id })} />
          <span className="auto-mode-icon" aria-hidden="true"><Icon name={mode.icon} /></span>
          <span className="auto-mode-copy"><strong>{mode.label}</strong><small>{mode.hint}</small></span>
          <span className="settings-check" aria-hidden="true"><Icon name="check" /></span>
        </label>)}
      </div>
      {data.mode === 'act' && <p className="auto-hint"><Icon name="notice" />自动完成会调用你接入的 AI 模型，可能产生相应费用。</p>}
    </SettingsGroup>

    <SettingsGroup title="准备哪些内容" description={off ? '开启自动化后，下面的选择才会生效。' : '选择导入新论文时要准备的内容。'}>
      <div className="auto-rules" data-muted={off || undefined}>
        {AUTOMATION_RULES.map(rule => <label key={rule.key} className="auto-rule" data-on={Boolean(data[rule.key]) || undefined}>
          <span className="auto-mode-icon" aria-hidden="true"><Icon name={rule.icon} /></span>
          <span className="auto-mode-copy"><strong>{rule.label}</strong><small>{rule.hint}</small></span>
          <input type="checkbox" role="switch" className="settings-switch" checked={Boolean(data[rule.key])} disabled={Boolean(busy)}
            onChange={event => void save({ [rule.key]: event.target.checked })} />
        </label>)}
      </div>
    </SettingsGroup>

    <SettingsGroup title="任务" description={jobs.length ? `共 ${jobs.length} 项` : undefined} className="auto-jobs" action={jobs.length ? scanButton : null}>
      {!jobs.length && <div className="auto-empty">
        <span className="auto-empty-icon" aria-hidden="true"><Icon name="papers" /></span>
        <strong>还没有自动任务</strong>
        <p>{off ? '先在上方选择「先问我」或「自动完成」，之后导入的论文会出现在这里。' : '导入新论文后，任务会出现在这里。也可以检查文献库里已有的论文。'}</p>
        {off
          ? <button type="button" className="primary" disabled={Boolean(busy)} onClick={() => void save({ mode: 'record' })}>开启自动化</button>
          : scanButton}
      </div>}
      {groups.attention.length > 0 && <div className="auto-section" ref={attentionRef}>
        <h4>需要你处理<span>{groups.attention.length}</span></h4>
        <ul>{groups.attention.map(job => <JobRow key={job.id} job={job} busy={busy} onAct={act} data={data} />)}</ul>
      </div>}
      {groups.active.length > 0 && <div className="auto-section">
        <h4>正在进行<span>{groups.active.length}</span></h4>
        <ul>{groups.active.map(job => <JobRow key={job.id} job={job} busy={busy} onAct={act} data={data} />)}</ul>
      </div>}
      {groups.done.length > 0 && <div className="auto-section">
        <h4>已结束<span>{groups.done.length}</span></h4>
        <ul>{done.map(job => <JobRow key={job.id} job={job} busy={busy} onAct={act} data={data} />)}</ul>
        {groups.done.length > DONE_PREVIEW && <button type="button" className="quiet auto-more" aria-expanded={showAllDone}
          onClick={() => setShowAllDone(v => !v)}>{showAllDone ? '收起' : `查看全部 ${groups.done.length} 项`}</button>}
      </div>}
    </SettingsGroup>
  </section>;
}
