import { Progress } from '@base-ui/react/progress';
import { useEffect, useRef, useState } from 'react';
import { Icon } from './icons.jsx';

const api = window.recorder;
const errorText = error => String(error?.message || error || '').replace(/^Error invoking remote method '[^']+': Error: /, '');
const fields = [
  ['type', 'C1 · 论文体裁', '论文体裁'],
  ['context', 'C2 · 理论脉络', '理论脉络'],
  ['correctness', 'C3 · 论证严密性', '论证严密性'],
  ['contributions', 'C4 · 核心增量', '核心增量'],
  ['clarity', 'C5 · 表述质量', '表述质量'],
];

export function DeskTriage({ paperId, onDecision }) {
  const [value, setValue] = useState({ type: '', context: '', correctness: '', contributions: '', clarity: '', decision: '' });
  const [seconds, setSeconds] = useState(0);
  const [running, setRunning] = useState(false);
  const [loaded, setLoaded] = useState(false);
  const [syncingNote, setSyncingNote] = useState(false);
  const [syncedNote, setSyncedNote] = useState(false);
  const [error, setError] = useState('');
  const timer = useRef(null);
  const saver = useRef(null);
  const syncedTimer = useRef(null);
  const latest = useRef({ value, seconds });
  latest.current = { value, seconds };
  const loadedRef = useRef(loaded);
  loadedRef.current = loaded;
  const loadedPaperRef = useRef('');
  const paperIdRef = useRef(paperId);
  paperIdRef.current = paperId;

  useEffect(() => {
    let live = true;
    setLoaded(false);
    loadedPaperRef.current = '';
    setRunning(false);
    void api.getTriage(paperId).then(row => {
      if (!live) return;
      const data = row || {};
      setValue({
        type: data.type || '', context: data.context || '', correctness: data.correctness || '',
        contributions: data.contributions || '', clarity: data.clarity || '', decision: data.decision || '',
      });
      setSeconds(Number(data.seconds) || 0);
      loadedPaperRef.current = paperId;
      setLoaded(true);
    }, err => { if (live) setError(errorText(err)); });
    return () => { live = false; clearInterval(timer.current); clearTimeout(saver.current); clearTimeout(syncedTimer.current); };
  }, [paperId]);

  useEffect(() => {
    if (!running) return;
    timer.current = setInterval(() => setSeconds(previous => (previous + 1 >= 300 ? 300 : previous + 1)), 1000);
    return () => clearInterval(timer.current);
  }, [running]);

  useEffect(() => {
    if (running && seconds >= 300) setRunning(false);
  }, [running, seconds]);

  useEffect(() => {
    if (!loaded) return;
    clearTimeout(saver.current);
    saver.current = setTimeout(() => {
      const reqPaperId = paperId;
      void api.saveTriage(reqPaperId, { ...latest.current.value, seconds: latest.current.seconds })
        .catch(err => { if (paperIdRef.current === reqPaperId) setError(errorText(err)); });
    }, 450);
    return () => clearTimeout(saver.current);
  }, [value, loaded, paperId]);

  useEffect(() => {
    if (!running || !loaded) return;
    const id = setInterval(() => {
      const reqPaperId = paperId;
      void api.saveTriage(reqPaperId, { ...latest.current.value, seconds: latest.current.seconds })
        .catch(err => { if (paperIdRef.current === reqPaperId) setError(errorText(err)); });
    }, 15000);
    return () => clearInterval(id);
  }, [running, loaded, paperId]);

  useEffect(() => () => {
    if (!loadedRef.current || loadedPaperRef.current !== paperId) return;
    void api.saveTriage(paperId, { ...latest.current.value, seconds: latest.current.seconds }).catch(() => {});
  }, [paperId]);

  const remaining = Math.max(0, 300 - seconds);
  const progressPct = Math.min(100, Math.round((seconds / 300) * 100));
  const clock = String(Math.floor(remaining / 60)).padStart(2, '0') + ':' + String(remaining % 60).padStart(2, '0');
  const filledCount = fields.filter(([key]) => (value[key] || '').trim()).length;

  async function syncToPaperNote() {
    if (syncingNote || !filledCount || !api.getPaperNote || !api.savePaperNote) return;
    const reqPaperId = paperId;
    setSyncingNote(true);
    setError('');
    try {
      const existing = await api.getPaperNote(reqPaperId);
      const esc = s => String(s || '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
      const lines = fields.filter(([k]) => (value[k] || '').trim())
        .map(([k, label]) => `${label}：${value[k].trim()}`);
      const blockHtml = '<p><strong>速读记录</strong></p><ul>'
        + fields.filter(([k]) => (value[k] || '').trim())
          .map(([k, label]) => `<li><strong>${esc(label)}</strong>：${esc(value[k].trim())}</li>`).join('')
        + '</ul>';
      const nextHtml = (existing?.html || '') + blockHtml;
      const nextText = [existing?.text, '速读记录\n' + lines.join('\n')].filter(Boolean).join('\n\n');
      await api.savePaperNote(reqPaperId, { html: nextHtml, text: nextText });
      if (paperIdRef.current !== reqPaperId) return;
      setSyncedNote(true);
      clearTimeout(syncedTimer.current);
      syncedTimer.current = setTimeout(() => { if (paperIdRef.current === reqPaperId) setSyncedNote(false); }, 1800);
    } catch (err) { if (paperIdRef.current === reqPaperId) setError(errorText(err)); }
    finally { if (paperIdRef.current === reqPaperId) setSyncingNote(false); }
  }

  return <section className="desk-triage" aria-label="速读">
    <div className="desk-triage-head">
      <div>
        <div className="triage-title-line">
          <h3>速读</h3>
          <Progress.Root className="triage-completion" value={filledCount} max={fields.length} aria-label="速读记录完成度">
            <Progress.Track className="completion-track"><Progress.Indicator className="completion-fill" /></Progress.Track>
            <span>{filledCount} / {fields.length}</span>
          </Progress.Root>
        </div>
      </div>
      <div className="desk-timer">
        <strong>{seconds >= 300 ? '00:00' : clock}</strong>
        {seconds >= 300 ? <span className="mini-tag accent">5 分钟已到</span>
          : <button type="button" className={running ? 'quiet' : 'primary'} onClick={() => {
            if (running) {
              setRunning(false);
              const reqPaperId = paperId;
              void api.saveTriage(reqPaperId, { ...latest.current.value, seconds: latest.current.seconds })
                .catch(err => { if (paperIdRef.current === reqPaperId) setError(errorText(err)); });
            } else setRunning(true);
          }}>
            <Icon name={running ? 'pause' : 'play'} />{running ? '暂停' : '计时'}
          </button>}
        {seconds > 0 && <button type="button" className="quiet" title="重置 5 分钟计时器"
          onClick={() => {
            const reqPaperId = paperId;
            clearTimeout(saver.current);
            setRunning(false);
            setSeconds(0);
            latest.current = { ...latest.current, seconds: 0 };
            void api.saveTriage(reqPaperId, { ...latest.current.value, seconds: 0 })
              .catch(err => { if (paperIdRef.current === reqPaperId) setError(errorText(err)); });
          }}>重置</button>}
      </div>
    </div>

    <div className="triage-timer-track" aria-hidden="true">
      <span style={{ width: `${progressPct}%` }} />
    </div>

    <div className="desk-triage-grid">
      {fields.map(([key, label, hint], index) => <label key={key} className="triage-field-card">
        <span><b aria-hidden="true" data-filled={Boolean(value[key]?.trim())}>{String(index + 1).padStart(2, '0')}</b>{label}</span>
        <textarea rows={2} value={value[key]} placeholder={hint}
          onChange={event => setValue({ ...value, [key]: event.target.value })} />
      </label>)}
    </div>

    <div className="desk-decision" role="group" aria-label="阅读决定">
      <span>结论</span>
      {[['continue', '进入研读'], ['pause', '待读'], ['skip', '跳过']].map(([id, label]) =>
        <button key={id} type="button" aria-pressed={value.decision === id}
          onClick={() => {
            const reqPaperId = paperId;
            const next = { ...value, decision: id };
            latest.current = { ...latest.current, value: next };
            clearTimeout(saver.current);
            setValue(next);
            void api.saveTriage(reqPaperId, { ...next, seconds: latest.current.seconds })
              .catch(err => { if (paperIdRef.current === reqPaperId) setError(errorText(err)); });
            onDecision?.(next);
          }}>{label}</button>)}
      <button type="button" className="quiet icon-label" disabled={!filledCount || syncingNote}
        title="写入读书笔记" onClick={() => void syncToPaperNote()}>
        <Icon name={syncedNote ? 'check' : 'document'} />{syncedNote ? '已写入笔记' : '写入笔记'}
      </button>
    </div>

    {error && <p className="error" role="alert">{error}</p>}
  </section>;
}
