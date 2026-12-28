import { errorText } from './ui-utils.mjs';
import { hasPageCache, useCachedState, warmPageCache, writePageCache } from './page-cache.mjs';
import { useEffect, useId, useLayoutEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { researchLimits } from '../desktop/research-limits.mjs';
import { memoryKindLabels } from '../desktop/memory-summary.mjs';
import { Icon } from './icons.jsx';
import { SettingsIntro } from './ui/settings-kit.jsx';
import { safeSessionGet, safeSessionSet } from './safe-storage.mjs';

const api = window.recorder;
const modules = {
  soul: {
    title: '准则', label: '协作方式', icon: 'soul',
    description: '约定 Agent 的交流风格、提问方式与证据标准。',
    guidance: '准则',
    placeholder: '例如：先给结论，再列出可核对的原文依据。',
  },
  memory: {
    title: '记忆', label: '研究背景', icon: 'memory',
    description: '记录研究方向、常用方法与长期约束。',
    guidance: '写下研究问题、常用数据与方法和长期约束。',
    placeholder: '例如：研究小样本时间序列预测，关注可解释性。',
  },
};
const dateTime = new Intl.DateTimeFormat('zh-CN', { dateStyle: 'medium', timeStyle: 'short' });
const formatDate = date => date && Number.isFinite(Date.parse(date)) ? dateTime.format(new Date(date)) : '初始内容';
const directionQuestions = [
  ['目前的研究重点', ['模型与算法', '数据与采样', '评估与可靠性', '系统与效率']],
  ['当前最需要弄清楚的事', ['最相近的工作', '方法的适用条件', '已有反例与局限', '可复用的方法']],
  ['长期约束', ['优先使用公开材料', '优先能核对的原文', '区分摘要证据和正文证据', '聚焦当前研究方向']],
];

function DirectionBuilder({ apply, close }) {
  const inputPrefix = useId();
  const [answers, setAnswers] = useState({});
  const [custom, setCustom] = useState({});
  const [note, setNote] = useState('');
  const groups = directionQuestions.map(([label]) => {
    const values = [...(answers[label] || []), custom[label]?.enabled && custom[label].text.trim()].filter(Boolean);
    return values.length ? label + '\n' + values.join('、') : '';
  });
  const hasAnswer = groups.some(Boolean) || note.trim();
  return <section className="work-job direction-builder">
    <header><h3>研究方向</h3><button type="button" className="quiet" onClick={close}>收起</button></header>
    {directionQuestions.map(([label, options], index) => <fieldset key={label}>
      <legend>{label}</legend>
      {options.map(option => <label className="choice" key={option}>
        <input type="checkbox" checked={Boolean(answers[label]?.includes(option))} onChange={event => {
          const group = answers[label] || [];
          setAnswers({ ...answers, [label]: event.target.checked ? [...group, option] : group.filter(value => value !== option) });
        }} />{option}
      </label>)}
      <label className="choice"><input type="checkbox" checked={Boolean(custom[label]?.enabled)} onChange={event => {
        const enabled = event.target.checked;
        setCustom(previous => ({ ...previous, [label]: { text: '', ...previous[label], enabled } }));
        if (enabled) requestAnimationFrame(() => document.getElementById(inputPrefix + index)?.focus());
      }} />自己补充</label>
      {custom[label]?.enabled && <label className="custom-choice-answer">补充「{label}」
        <textarea id={inputPrefix + index} rows={2} maxLength={250} value={custom[label].text}
          onChange={event => {
            const text = event.target.value;
            setCustom(previous => ({ ...previous, [label]: { ...previous[label], text } }));
          }} />
      </label>}
    </fieldset>)}
    <label>补充具体题目或领域<textarea rows={2} maxLength={500} value={note} onChange={event => setNote(event.target.value)} /></label>
    <button type="button" disabled={!hasAnswer} onClick={() => apply([
      ...groups,
      note.trim() ? '具体研究方向\n' + note.trim() : '',
    ].filter(Boolean).join('\n\n'))}>写入记忆</button>
  </section>;
}

function EditWarning({ module, cancel, proceed }) {
  const dialog = useRef(null);
  useLayoutEffect(() => {
    const element = dialog.current;
    if (element && !element.open) element.showModal();
    return () => { if (element?.open) element.close(); };
  }, []);
  function close(next) {
    if (dialog.current?.open) dialog.current.close();
    next();
  }
  return createPortal(
    <dialog ref={dialog} className="research-warning" aria-labelledby="edit-warning-title" aria-describedby="edit-warning-copy"
      onCancel={event => { event.preventDefault(); close(cancel); }}
      onClick={event => {
        if (event.target === event.currentTarget) {
          const { left, right, top, bottom } = event.currentTarget.getBoundingClientRect();
          if (event.clientX < left || event.clientX > right || event.clientY < top || event.clientY > bottom) close(cancel);
        }
      }}>
      <span className="research-symbol"><Icon name="notice" /></span>
      <h2 id="edit-warning-title">确认编辑</h2>
      <p id="edit-warning-copy">内容会发送给当前 Agent。请勿填写密钥。</p>
      <div className="actions">
        <button type="button" onClick={() => close(cancel)}>取消</button>
        <button type="button" className="primary" onClick={() => close(proceed)}>继续编辑</button>
      </div>
    </dialog>,
    document.body
  );
}

function MemoryEntries({ openIdea }) {
  const [editing, setEditing] = useState(null);
  const [entries, setEntries] = useCachedState('memory-entries', () => []);
  const [statusFilter, setStatusFilter] = useState('active');
  const [text, setText] = useState('');
  const [busy, setBusy] = useState(false);
  const [preview, setPreview] = useState(null);
  const [notice, setNotice] = useState('');
  const [error, setError] = useState('');
  useEffect(() => {
    let live = true;
    let seq = 0;
    const reload = () => {
      const current = ++seq;
      return api.listMemoryEntries().then(rows => { if (live && current === seq) setEntries(rows); },
        error => { if (live && current === seq) setError(errorText(error)); });
    };
    void reload();
    const stop = api.onResearchWorkChanged(reload);
    const stopMemory = api.onMemoryChanged(reload);
    return () => { live = false; stop(); stopMemory(); };
  }, []);
  async function change(id, action, value = text) {
    if (busy) return;
    setBusy(true);
    setError('');
    setNotice('');
    try {
      setEntries(await api.changeMemoryEntry(id, action, value));
      if (action === 'add') { setText(''); setNotice('已添加新记忆条目。'); }
      if (action === 'edit') { setEditing(null); setNotice('已更新记忆条目。'); }
      if (action === 'withdrawn') { setEditing(null); setNotice('已撤回该条记忆，可在「已撤回」中恢复。'); }
      if (action === 'active') { setNotice('已恢复使用该条记忆。'); }
    } catch (error) { setError(errorText(error)); }
    finally { setBusy(false); }
  }
  async function consolidatePreview() {
    if (busy) return;
    setBusy(true);
    setError('');
    setNotice('');
    try { setPreview(await api.previewMemoryConsolidation()); }
    catch (error) { setError(errorText(error)); }
    finally { setBusy(false); }
  }
  async function applyConsolidation() {
    if (busy || !preview) return;
    setBusy(true);
    setError('');
    try {
      setEntries(await api.applyMemoryConsolidation(preview.groups));
      setPreview(null);
      setNotice('已合并记忆并更新研究记忆。可继续编辑或撤回。');
    } catch (error) { setError(errorText(error)); }
    finally { setBusy(false); }
  }
  async function pin(entry) {
    if (busy) return;
    setBusy(true);
    setError('');
    try { setEntries(await api.pinMemory(entry.id, !entry.pinned)); }
    catch (error) { setError(errorText(error)); }
    finally { setBusy(false); }
  }
  return <section className="work-job memory-entries">
    <div className="preference-title"><h3>记忆条目</h3>
      <div className="inline-actions">
        <div className="chip-filter-bar" role="group" aria-label="记忆状态筛选">
          {[
            ['active', `生效中 ${entries.filter(e => e.status === 'active').length}`],
            ['withdrawn', `已撤回 ${entries.filter(e => e.status === 'withdrawn').length}`],
            ['all', `全部 ${entries.length}`],
          ].map(([id, label]) => <button key={id} type="button" className="filter-pill"
            aria-pressed={statusFilter === id} onClick={() => { setEditing(null); setStatusFilter(id); }}>{label}</button>)}
        </div>
        <button className="quiet" disabled={busy || entries.filter(entry => entry.status === 'active').length < 3}
          onClick={() => void consolidatePreview()}>{busy ? '处理中…' : '整理记忆'}</button>
      </div>
    </div>
    {preview && <section className="memory-consolidation" aria-label="记忆整理预览">
      <h4>{preview.before} 条 → {preview.after} 条</h4>
      {preview.groups?.length ? preview.groups.map((group, index) => <div key={index} className="memory-consolidation-row">
        <p>{group.text}</p><span className="muted">合并 {group.ids.length} 条</span></div>)
        : <p className="muted">无重复记忆</p>}
      <div className="inline-actions">
        {preview.groups?.length > 0 && <button type="button" className="primary" disabled={busy} onClick={() => void applyConsolidation()}>应用整理</button>}
        <button type="button" className="quiet" disabled={busy} onClick={() => setPreview(null)}>{preview.groups?.length ? '取消' : '关闭'}</button>
      </div>
    </section>}
    {notice && <p className="success" role="status">{notice}</p>}
    {!entries.some(entry => statusFilter === 'all' || entry.status === statusFilter) && (
      <p className="muted">暂无记忆</p>
    )}
    {entries.filter(entry => statusFilter === 'all' || entry.status === statusFilter).map(entry => <article key={entry.id} className="memory-entry">
      {editing?.id === entry.id ? <form onSubmit={event => { event.preventDefault(); void change(entry.id, 'edit', editing.text); }}>
        <label>修改记忆<textarea autoFocus rows={3} maxLength={1000} value={editing.text} onChange={event => setEditing({ ...editing, text: event.target.value })} /></label>
        <div className="inline-actions"><button disabled={busy || !editing.text.trim()}>保存修改</button>
          <button className="quiet" type="button" disabled={busy} onClick={() => setEditing(null)}>取消</button></div>
      </form> : <p>{entry.text}</p>}
      <div className="memory-strength-line">
        <span className="memory-strength" aria-label={'记忆强度 ' + Number(entry.strength || 1).toFixed(1)}>
          <i style={{ width: Math.min(100, (entry.strength || 1) / 2.5 * 100) + '%' }} /></span>
        <span className="muted">强度 {Number(entry.strength || 1).toFixed(1)} · 命中 {entry.hits || 1}{entry.pinned ? ' · 已置顶' : ''}</span>
      </div>
      <p className="muted">{entry.reason} · {formatDate(entry.created)}{entry.status === 'withdrawn' ? ' · 已撤回' : ''}</p>
      <div className="inline-actions">
        <button className="quiet" disabled={busy || Boolean(editing)} onClick={() => setEditing({ id: entry.id, text: entry.text })}>编辑</button>
        <button className="quiet" disabled={busy} aria-pressed={Boolean(entry.pinned)} onClick={() => void pin(entry)}>
          {entry.pinned ? '取消置顶' : '置顶'}</button>
        {entry.idea_id && <button className="quiet" onClick={() => openIdea(entry.idea_id)}>查看来源讨论</button>}
        <button className="quiet" disabled={busy} onClick={() => void change(entry.id, entry.status === 'active' ? 'withdrawn' : 'active')}>
          {entry.status === 'active' ? '撤回' : '恢复使用'}
        </button>
      </div>
    </article>)}
    <form onSubmit={event => { event.preventDefault(); void change('', 'add'); }}>
      <label>手动添加记忆<textarea rows={2} maxLength={1000} value={text} onChange={event => setText(event.target.value)} /></label>
      <button disabled={busy || !text.trim()}>确认添加</button>
    </form>
    {error && <p className="error" role="alert">{error}</p>}
  </section>;
}

function AgentSummaries({ openIdea }) {
  const [rows, setRows] = useCachedState('memory-summaries', () => []);
  const [auto, setAuto] = useCachedState('memory-auto', true);
  const [busy, setBusy] = useState('');
  const [error, setError] = useState('');
  useEffect(() => {
    let live = true;
    let seq = 0;
    const load = () => {
      const current = ++seq;
      void api.listMemorySummaries().then(items => { if (live && current === seq) setRows(items); },
        error => { if (live && current === seq) setError(errorText(error)); });
      void api.getMemoryAuto().then(value => { if (live && current === seq) setAuto(value); }, () => {});
    };
    load();
    const stop = api.onMemoryChanged(load);
    return () => { live = false; stop(); };
  }, []);
  async function decide(id, action) {
    if (busy) return;
    setBusy(id);
    setError('');
    try { await api.decideMemorySuggestion(id, action); }
    catch (error) { setError(errorText(error)); }
    finally { setBusy(''); }
  }
  async function toggle(value) {
    setAuto(value);
    setError('');
    try { await api.setMemoryAuto(value); }
    catch (error) { setError(errorText(error)); setAuto(!value); }
  }
  return <section className="work-job memory-entries">
    <div className="preference-title"><h3>Agent 总结</h3>
      <label className="choice"><input type="checkbox" checked={auto} onChange={event => void toggle(event.target.checked)} />
        自动生成记忆建议</label>
    </div>
    {!rows.length && <p className="muted">暂无总结</p>}
    {rows.map(item => <article className="memory-entry" key={item.id}>
      <span className="memory-suggestion-kind">{memoryKindLabels[item.kind] || item.kind}</span>
      <p>{item.text}</p>
      {item.status === 'pending' ? <div className="inline-actions">
        <button className="primary" disabled={Boolean(busy)} onClick={() => void decide(item.id, 'accept')}>
          {busy === item.id ? '正在处理…' : '采纳'}</button>
        <button className="quiet" disabled={Boolean(busy)} onClick={() => void decide(item.id, 'ignore')}>忽略</button>
        {item.idea_id && <button className="quiet" onClick={() => openIdea(item.idea_id)}>查看来源讨论</button>}
      </div> : <p className="muted inline-actions">
        {item.status === 'accepted' ? '已采纳到研究记忆' : '已忽略'}
        {item.idea_id && <button className="quiet" onClick={() => openIdea(item.idea_id)}>查看来源讨论</button>}
      </p>}
      {item.evidence && <details><summary>查看依据</summary><blockquote>{item.evidence}</blockquote></details>}
    </article>)}
    {error && <p className="error" role="alert">{error}</p>}
  </section>;
}

function LearnedProfile({ openIdea }) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [rows, setRows] = useCachedState('learned-research', () => []);
  useEffect(() => {
    let live = true;
    let seq = 0;
    const load = () => {
      const current = ++seq;
      void api.listLearnedResearch().then(items => { if (live && current === seq) setRows(items); },
        err => { if (live && current === seq) setError(errorText(err)); });
    };
    const stop = api.onResearchWorkChanged(load);
    load();
    return () => { live = false; stop(); };
  }, []);
  return <section className="work-job memory-entries">
    <h3>研究画像建议</h3>
    {error && <p className="error" role="alert">{error}</p>}
    {!rows.length && <p className="muted">暂无建议</p>}
    {rows.map(item => <article className="memory-entry" key={item.ideaId + item.kind + item.text}>
      <strong>{{ style: '研究习惯', familiar: '已熟悉的方法', learning: '正在探索的方法' }[item.kind]}</strong>
      <p>{item.text}</p>
      <div className="inline-actions">
        <button className="quiet" disabled={busy || item.approved} onClick={async () => {
          setBusy(true); setError('');
          try { await api.approveObservation(item.ideaId, item.text); }
          catch (error) { setError(errorText(error)); }
          finally { setBusy(false); }
        }}>{item.approved ? '已确认并启用' : '确认加入研究记忆'}</button>
      </div>
      <details><summary>查看依据</summary><blockquote>{item.evidence}</blockquote>
        <button className="quiet" onClick={() => openIdea(item.ideaId)}>查看来源讨论</button>
      </details>
    </article>)}
  </section>;
}

const summarize = (rows, suggestions) => ({
  active: rows.filter(item => item.status === 'active').length,
  total: rows.length,
  pending: suggestions.filter(item => item.status === 'pending').length,
});

export function warmResearchProfile() {
  return Promise.all([
    warmPageCache('research-profile', () => api.getResearchProfile()),
    warmPageCache('memory-entries', () => api.listMemoryEntries?.()),
    warmPageCache('memory-summaries', () => api.listMemorySummaries?.()),
  ]).then(([, rows, suggestions]) => {
    if (rows && suggestions && !hasPageCache('memory-summary')) writePageCache('memory-summary', summarize(rows, suggestions));
  });
}

export function ResearchProfileSettings({ drafts, setDrafts, openIdea }) {
  const [section, setSection] = useState('');
  const [pendingSection, setPendingSection] = useState('');
  const [profile, setProfile] = useCachedState('research-profile', null);
  const [loading, setLoading] = useState(() => !hasPageCache('research-profile'));
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [direction, setDirection] = useState(false);
  const cards = useRef({});
  const returnFocus = useRef('');
  const meta = modules[section];
  const document = profile?.[section];
  const draft = drafts[section];
  const limit = researchLimits[section];

  const [memoryTab, setMemoryTab] = useState('doc');
  const [memorySummary, setMemorySummary] = useCachedState('memory-summary', () => ({ active: 0, total: 0, pending: 0 }));
  useEffect(() => {
    let live = true;
    let version = 0;
    async function reload() {
      const request = ++version;
      try {
        const [value, rows, suggestions] = await Promise.all([
          api.getResearchProfile(),
          api.listMemoryEntries?.().catch(() => []) ?? [],
          api.listMemorySummaries?.().catch(() => []) ?? [],
        ]);
        if (!live || request !== version) return;
        setProfile(value);
        setMemorySummary(summarize(rows, suggestions));
      } catch (error) {
        if (live && request === version) setError(errorText(error));
      } finally {
        if (live && request === version) setLoading(false);
      }
    }
    const stopMemory = api.onMemoryChanged?.(reload);
    const stopWork = api.onResearchWorkChanged?.(reload);
    void reload();
    return () => { live = false; stopMemory?.(); stopWork?.(); };
  }, []);

  useEffect(() => {
    if (!section && returnFocus.current) {
      cards.current[returnFocus.current]?.focus();
      returnFocus.current = '';
    }
  }, [section]);

  function edit(text = document.text) {
    setDrafts(previous => ({ ...previous, [section]: { text, revision: document.revision } }));
    setError('');
    setNotice('');
  }

  function discard() {
    setDrafts(previous => ({ ...previous, [section]: undefined }));
    setError('');
  }

  async function save(event) {
    event.preventDefault();
    if (!draft || saving) return;
    setSaving(true);
    setError('');
    try {
      setProfile(await api.saveResearchSection({ section, ...draft }));
      setDrafts(previous => ({ ...previous, [section]: undefined }));
      setNotice(section === 'memory' ? '已保存。后续讨论会按任务选用相关记忆。' : '已保存。后续讨论会采用这版准则。');
    } catch (error) { setError(errorText(error)); }
    finally { setSaving(false); }
  }

  function openModule(id) {
    setMemoryTab('doc');
    setSection(id);
    setError('');
    setNotice('');
    setDirection(false);
  }

  function requestEdit(text = document.text) {
    if (safeSessionGet('sparkseed:research-edit-ack') === 'true') {
      edit(text);
    } else {
      setPendingSection({ section, text });
    }
  }

  if (!section) return <section className="research-settings research-overview" aria-label="研究记忆" key="overview">
    <SettingsIntro title="研究记忆" description="让 Agent 记住你的研究背景与协作偏好。" />
    <div className="research-profile-pulse">
      <span>生效记忆 <strong>{memorySummary.active}</strong> / {memorySummary.total} 条</span>
      <span data-pending={memorySummary.pending > 0}>待审建议 <strong>{memorySummary.pending}</strong> 条</span>
      <span>准则版本 <strong>{profile?.soul?.history?.length ? `v${profile.soul.history.length + 1}` : '默认准则'}</strong></span>
    </div>
    <nav className="research-modules" aria-label="研究记忆模块">
      {Object.entries(modules).map(([id, item]) => {
        const doc = profile?.[id];
        const preview = (doc?.text || '').trim().replace(/\s+/g, ' ').slice(0, 76);
        const badge = id === 'memory'
          ? (memorySummary.active > 0 ? `生效记忆 ${memorySummary.active} 条` : doc?.text ? '研究背景' : '未填写')
          : (doc?.history?.length ? `已修订 ${doc.history.length} 版` : '默认准则');
        return <button key={id} className="research-module research-module-rich" data-module={id}
          ref={element => { cards.current[id] = element; }} type="button" disabled={loading || !profile} onClick={() => openModule(id)}>
          <span className="research-module-top">
            <span className="research-symbol"><Icon name={item.icon} /></span>
            <span className="research-module-title"><strong>{item.title}</strong><span>{item.label}</span></span>
            <span className="research-module-badge">{badge}</span>
          </span>
          <span className="research-module-desc">{preview ? (preview + ((doc?.text || '').trim().length > 76 ? '…' : '')) : item.description}</span>
          <span className="research-module-foot">
            <span>{formatDate(doc?.savedAt)}</span>
            <span className="research-module-open">查看<Icon name="chevronRight" /></span>
          </span>
        </button>;
      })}
    </nav>
    {error && <p className="error" role="alert">{error}</p>}
  </section>;

  return <section className="research-settings research-editor-screen" aria-label={meta.title + ' 编辑页'} key={section}>
    <header className="research-editor-title" data-module={section}>
      <span className="research-symbol"><Icon name={meta.icon} /></span>
      <div><h2>{meta.title}</h2><span className="muted">{meta.label}</span></div>
      <button className="quiet icon-label" disabled={saving} onClick={() => {
        returnFocus.current = section;
        setSection('');
        setError('');
      }}><Icon name="back" />返回研究记忆</button>
    </header>
    {section === 'memory' && <div className="segmented-pills memory-subtabs" role="group" aria-label="研究记忆内容">
      <button type="button" aria-pressed={memoryTab === 'doc'} onClick={() => setMemoryTab('doc')}>研究背景</button>
      <button type="button" aria-pressed={memoryTab === 'entries'} onClick={() => setMemoryTab('entries')}>
        记忆条目<span className="task-count">{memorySummary.active}</span>
      </button>
      <button type="button" aria-pressed={memoryTab === 'suggestions'} onClick={() => setMemoryTab('suggestions')}>
        Agent 建议{memorySummary.pending > 0 && <span className="task-count">{memorySummary.pending}</span>}
      </button>
    </div>}
    {section === 'memory' && memoryTab === 'entries' && <MemoryEntries openIdea={openIdea} />}
    {section === 'memory' && memoryTab === 'suggestions' && <>
      <AgentSummaries openIdea={openIdea} />
      <LearnedProfile openIdea={openIdea} />
    </>}
    {section === 'memory' && memoryTab === 'doc' && (direction
      ? <DirectionBuilder close={() => setDirection(false)} apply={text => {
        edit([draft?.text.trim() || document?.text.trim(), text].filter(Boolean).join('\n\n').slice(0, limit));
        setDirection(false);
      }} />
      : <button className="quiet icon-label" type="button" onClick={() => setDirection(true)}><Icon name="compose" />用问卷补充研究方向</button>)}
    {memoryTab === 'doc' && document && <form className="research-document" onSubmit={save}>
      <header className="research-document-header">
        <div><h3>{meta.label}</h3><p>{meta.description}</p></div>
        {!draft && <button className="icon-label" type="button" onClick={() => requestEdit()}><Icon name="compose" />编辑</button>}
      </header>
      {draft ? <div className={'research-editor-layout ' + section}>
        <div className="research-edit-guide" id="research-guidance">
          {section === 'soul' ? <>
            <strong>长期准则</strong>
            <ul><li>语言与交流风格</li><li>提问与选项偏好</li><li>证据标准与工作范围</li></ul>
          </> : <>
            <p>{meta.guidance}</p>
            {!draft.text && <button type="button" className="quiet" onClick={() => edit('研究问题\n\n常用数据与方法\n\n长期约束\n')}>插入研究提纲</button>}
          </>}
        </div>
        <textarea className="research-editor" aria-label={meta.label} aria-describedby="research-guidance" autoFocus
          value={draft.text} disabled={saving} maxLength={limit} rows={section === 'soul' ? 7 : 10}
          placeholder={meta.placeholder} onChange={event => {
            const text = event.target.value;
            setDrafts(previous => ({ ...previous, [section]: { ...previous[section], text } }));
          }} />
      </div> : document.text ? <div className="research-preview">{document.text}</div>
        : <div className="research-preview muted">暂无内容</div>}
      <footer className="research-document-footer">
        <span className="muted">{draft ? draft.text.length + ' / ' + limit + ' 字符' : formatDate(document.savedAt)}
          {!draft && document.origin && ' · 来自已确认的讨论建议'}</span>
        {!draft && document.origin && <button className="quiet" type="button" onClick={() => openIdea(document.origin.ideaId)}>查看来源讨论</button>}
        {draft && <div className="actions">
          <button className="quiet" type="button" disabled={saving} onClick={discard}>取消编辑</button>
          <button className="primary" disabled={saving || draft.text === document.text}>{saving ? '正在保存…' : '保存更改'}</button>
        </div>}
      </footer>
    </form>}
    {pendingSection && <EditWarning module={modules[pendingSection.section]} cancel={() => setPendingSection('')} proceed={() => {
      safeSessionSet('sparkseed:research-edit-ack', 'true');
      const nextText = pendingSection.text;
      setPendingSection('');
      edit(nextText);
    }} />}
    {memoryTab === 'doc' && document?.history?.length > 0 && <details className="research-history">
      <summary><Icon name="history" />版本历史 <span>{document.history.length}</span></summary>
      {document.history.map(version => <div className="research-version" key={version.revision}>
        <div><span>{formatDate(version.savedAt)}{version.origin && ' · 来自已确认的讨论建议'}</span><p>{version.text || '空白内容'}</p>
          {version.origin && <button className="quiet" type="button" onClick={() => openIdea(version.origin.ideaId)}>查看来源讨论</button>}
        </div>
        <button className="quiet" type="button" disabled={saving || Boolean(draft)} onClick={() => edit(version.text)}>恢复到编辑器</button>
      </div>)}
    </details>}
    {notice && <p className="success" role="status">{notice}</p>}
    {error && <p className="error" role="alert">{error}</p>}
  </section>;
}
