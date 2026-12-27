import { useEffect, useRef, useState } from 'react';
import { Icon } from './icons.jsx';
import { workStageLabel } from '../desktop/work-stage.mjs';
import { mandateLabel, policyNoticeText } from './work-labels.mjs';

const api = window.recorder;
const errorText = error => String(error?.message || error || '').replace(/^Error invoking remote method '[^']+': Error: /, '');
const modes = [
  ['off', '关闭'],
  ['record', '只记录'],
  ['act', '自动执行'],
];
const statusLabels = { queued: '排队中', running: '进行中', waiting: '待确认', failed: '失败', ended: '已结束' };
const dateFormat = new Intl.DateTimeFormat('zh-CN', { month: 'numeric', day: 'numeric', hour: '2-digit', minute: '2-digit' });

export function AutomationSettings() {
  const [data, setData] = useState(null);
  const [busy, setBusy] = useState('');
  const [notice, setNotice] = useState('');
  const [error, setError] = useState('');
  const reqSeq = useRef(0);
  useEffect(() => {
    let live = true;
    const load = () => {
      const seq = ++reqSeq.current;
      void api.getAutomation().then(value => { if (live && seq === reqSeq.current) setData(value); },
        error => { if (live && seq === reqSeq.current) setError(errorText(error)); });
    };
    load();
    const stop = api.onAutomationChanged(load);
    return () => { live = false; stop(); };
  }, []);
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
    setNotice('');
    try {
      if (action === 'approve') { await api.approveAutomation(id); setNotice('已批准该任务，等待执行。'); }
      else if (action === 'retry') { await api.retryAutomation(id); setNotice('已重新加入执行队列。'); }
      else { await api.dismissAutomation(id); setNotice('已忽略该任务。'); }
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
      const seq = ++reqSeq.current;
      const next = await api.scanAutomation();
      if (seq === reqSeq.current) setData(next);
    }
    catch (error) { setError(errorText(error)); }
    finally { setBusy(''); }
  }
  if (!data) return error
    ? <p className="error" role="alert">无法读取自动化设置：{error}</p>
    : <p role="status">正在读取自动化设置…</p>;
  return <section className="automation-settings">
    <div className="preference-title">
      <div className="preference-section-intro">
        <h2>自动化规则</h2>
      </div>
      <button className="quiet icon-label" disabled={Boolean(busy)} onClick={() => void scan()}>
        <Icon name="refresh" />{busy === 'scan' ? '正在扫描…' : '扫描论文'}</button>
    </div>
    {data.attention > 0 && <p className="automation-attention" role="status">
      {data.attention} 项待确认</p>}
    <fieldset className="preference-group automation-modes">
      <legend>运行方式</legend>
      {modes.map(([id, label]) => <label key={id} className="automation-mode" data-active={data.mode === id}>
        <input className="visually-hidden" type="radio" name="automation-mode" checked={data.mode === id}
          disabled={Boolean(busy)} onChange={() => void save({ mode: id })} />
        <strong>{label}</strong>
        {data.mode === id && <Icon name="check" />}
      </label>)}
    </fieldset>
    <fieldset className="preference-group">
      <legend>规则</legend>
      <label className="general-row">新论文摘要
        <input type="checkbox" checked={data.autoPlain} disabled={Boolean(busy)}
          onChange={event => void save({ autoPlain: event.target.checked })} /></label>
      <label className="general-row">新论文自测
        <input type="checkbox" checked={data.autoQuiz} disabled={Boolean(busy)}
          onChange={event => void save({ autoQuiz: event.target.checked })} /></label>
    </fieldset>
    <section className="preference-group automation-jobs">
      <div className="preference-title"><h3>自动任务</h3><span className="muted">共 {data.jobs.length} 项</span></div>
      {!data.jobs.length && <p className="muted">暂无自动任务</p>}
      {data.jobs.map(job => <article className="automation-job" key={job.id} data-status={job.status}>
        <header>
          <div><strong>{job.title}</strong><span className="muted">{job.stage} · 尝试 {job.attempts} 次{job.mandate ? ' · ' + mandateLabel(job.mandate) : ''}</span></div>
          <span className="automation-status" data-status={job.status}>{workStageLabel(job.workStage, 'automation') || statusLabels[job.status] || job.status}</span>
        </header>
        {job.policyNotice && <p className="muted work-policy-notice" role="status">{policyNoticeText(job.policyNotice)}</p>}
        {job.error && <p className="error">{job.error}</p>}
        {job.result?.ok && <p className="muted">已完成</p>}
        <footer>
          <span className="muted">{job.created && Number.isFinite(Date.parse(job.created)) ? dateFormat.format(new Date(job.created)) : ''}</span>
          {(job.status === 'waiting' || job.status === 'failed') && <div className="inline-actions">
            <button type="button" className="primary" disabled={Boolean(busy)} onClick={() => void act(job.status === 'waiting' ? 'approve' : 'retry', job.id)}>
              {job.status === 'waiting' ? '批准执行' : '重试'}</button>
            <button type="button" className="quiet" disabled={Boolean(busy)} onClick={() => void act('dismiss', job.id)}>忽略</button>
          </div>}
        </footer>
      </article>)}
    </section>
    {notice && <p className="success" role="status">{notice}</p>}
    {error && <p className="error" role="alert">{error}</p>}
  </section>;
}
