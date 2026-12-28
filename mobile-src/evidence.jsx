import { errorText } from './ui-utils.mjs';
import { hasPageCache, readPageCache, writePageCache } from './page-cache.mjs';
import { PageSkeleton } from './ui/page-skeleton.jsx';
import { useEffect, useMemo, useRef, useState } from 'react';
import { Icon } from './icons.jsx';
import './evidence.css';

const api = window.recorder;
const relations = { pending: '待核实', support: '支持', counter: '反例' };
function LinkForm({ link, busy, submit, cancel }) {
  return <form className="evidence-form evidence-subform" onSubmit={event => {
    event.preventDefault();
    const data = new FormData(event.currentTarget);
    submit({ relation: data.get('relation'), note: data.get('note') });
  }}>
    <label>证据关系
      <select name="relation" defaultValue={link?.relation || 'pending'}>
        {Object.entries(relations).map(([id, label]) => <option key={id} value={id}>{label}</option>)}
      </select>
    </label>
    <label>适用条件与备注（选填）
      <textarea name="note" rows={2} maxLength={2000} placeholder="备注" defaultValue={link?.note || ''} />
    </label>
    <div className="inline-actions">
      <button type="button" className="quiet" disabled={busy} onClick={cancel}>取消</button>
      <button className="primary" disabled={busy}>{busy ? '正在保存…' : '保存证据'}</button>
    </div>
  </form>;
}

export function EvidenceConfirmation({ claim, paper, selection, cancel, save }) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  return <section className="evidence-confirmation" aria-label="确认绑定证据">
    <div className="evidence-confirm-head">
      <span className="evidence-badge" data-relation="support"><Icon name="shield" />绑定原文证据</span>
      <strong>结论：{claim.text}</strong>
    </div>
    <p className="muted">{paper.title} · PDF 第 {selection.page} 页</p>
    <blockquote>{selection.quote}</blockquote>
    {error && <p className="error" role="alert">{error}</p>}
    <LinkForm busy={busy} cancel={cancel} submit={async fields => {
      setBusy(true);
      setError('');
      try { await save({ ...selection, ...fields, paperId: paper.id }); }
      catch (failure) { setError(errorText(failure)); setBusy(false); }
    }} />
  </section>;
}

export function EvidencePanel({ ideaId, visible, selectedText, onClose, onBind, onOpen }) {
  const seedText = typeof selectedText === 'string' ? selectedText : selectedText?.text || '';
  const seedSeq = typeof selectedText === 'string' ? selectedText : selectedText?.seq || 0;
  const [rows, setRows] = useState(() => readPageCache('evidence:' + ideaId, []));
  const [text, setText] = useState(seedText);
  const [claimQuery, setClaimQuery] = useState('');
  const [editing, setEditing] = useState('');
  const [composing, setComposing] = useState(Boolean(seedText));
  const [editLink, setEditLink] = useState('');
  const [remove, setRemove] = useState('');
  const [confirmUnlink, setConfirmUnlink] = useState('');
  const [relationFilter, setRelationFilter] = useState('all');
  const [copiedTable, setCopiedTable] = useState(false);
  const copiedTimer = useRef(null);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [loading, setLoading] = useState(() => !hasPageCache('evidence:' + ideaId));
  const ideaIdRef = useRef(ideaId);
  ideaIdRef.current = ideaId;

  useEffect(() => () => clearTimeout(copiedTimer.current), []);

  useEffect(() => {
    if (!remove && !confirmUnlink && !editLink) return undefined;
    function cancel(event) {
      if (event.key !== 'Escape' || busy) return;
      event.stopPropagation();
      if (editLink) setEditLink('');
      else if (confirmUnlink) setConfirmUnlink('');
      else if (remove) setRemove('');
    }
    window.addEventListener('keydown', cancel);
    return () => window.removeEventListener('keydown', cancel);
  }, [remove, confirmUnlink, editLink, busy]);


  const formOpen = composing || Boolean(editing) || (!loading && !rows.length);

  function closeComposer() {
    setComposing(false);
    setEditing('');
    setText('');
  }

  useEffect(() => {
    if (seedText) {
      setComposing(true);
      setText(seedText);
      setEditing('');
    }
  }, [seedText, seedSeq]);

  useEffect(() => {
    setEditing('');
    setEditLink('');
    setRemove('');
    setConfirmUnlink('');
    setComposing(Boolean(seedText));
    setText(seedText);
    setClaimQuery('');
    setRelationFilter('all');
  }, [ideaId]);

  useEffect(() => {
    if (!visible) return;
    let active = true;
    const cached = readPageCache('evidence:' + ideaId);
    if (cached) setRows(cached);
    setLoading(!cached);
    setError('');
    (async () => {
      try {
        const result = await api.listEvidence(ideaId);
        const list = Array.isArray(result) ? result : Array.isArray(result?.claims) ? result.claims : [];
        writePageCache('evidence:' + ideaId, list);
        if (active) setRows(list);
      } catch (failure) { if (active) setError(errorText(failure)); }
      finally { if (active) setLoading(false); }
    })();
    return () => { active = false; };
  }, [ideaId, visible]);

  async function change(input, done) {
    const reqIdeaId = ideaId;
    setBusy(true);
    setError('');
    try {
      await api.changeEvidence(reqIdeaId, input);
      if (ideaIdRef.current !== reqIdeaId) return;
      done?.();
      const updated = await api.listEvidence(reqIdeaId);
      if (ideaIdRef.current !== reqIdeaId) return;
      const list = Array.isArray(updated) ? updated : Array.isArray(updated?.claims) ? updated.claims : [];
      writePageCache('evidence:' + reqIdeaId, list);
      setRows(list);
    } catch (failure) { if (ideaIdRef.current === reqIdeaId) setError(errorText(failure)); }
    finally { if (ideaIdRef.current === reqIdeaId) setBusy(false); }
  }

  const stats = useMemo(() => {
    const counts = { total: 0, support: 0, counter: 0, pending: 0, unlinked: 0 };
    for (const claim of rows) {
      const links = claim.links || [];
      if (!links.length) counts.unlinked += 1;
      for (const link of links) {
        counts.total += 1;
        if (counts[link.relation] !== undefined) counts[link.relation] += 1;
      }
    }
    return counts;
  }, [rows]);

  const filteredClaims = useMemo(() => {
    const term = claimQuery.trim().toLowerCase();
    return rows.filter(claim => {
      if (relationFilter === 'unlinked' && (claim.links || []).length > 0) return false;
      if (!['all', 'unlinked'].includes(relationFilter) && !(claim.links || []).some(link => link.relation === relationFilter)) return false;
      if (!term) return true;
      return claim.text.toLowerCase().includes(term)
        || (claim.links || []).some(link => (link.title + ' ' + link.quote + ' ' + (link.note || '')).toLowerCase().includes(term));
    });
  }, [rows, relationFilter, claimQuery]);

  async function copyEvidenceMarkdown() {
    if (!rows.length) return;
    const lines = ['| 结论 | 关系 | 来源文献 | 页码 | 原文摘录 | 备注 |', '| --- | --- | --- | --- | --- | --- |'];
    const esc = s => String(s || '—').replace(/\|/g, '\\|').replace(/\r?\n/g, ' ');
    for (const claim of rows) {
      if (!claim.links?.length) {
        lines.push(`| ${esc(claim.text)} | 未绑定 | — | — | — | — |`);
      } else {
        for (const link of claim.links) {
          lines.push(`| ${esc(claim.text)} | ${relations[link.relation] || link.relation} | ${esc(link.title)} | P.${link.page} | ${esc(link.quote)} | ${esc(link.note)} |`);
        }
      }
    }
    try {
      await navigator.clipboard.writeText(lines.join('\n'));
      setCopiedTable(true);
      clearTimeout(copiedTimer.current);
      copiedTimer.current = setTimeout(() => setCopiedTable(false), 1600);
    } catch { /* ignore */ }
  }

  const coveragePct = rows.length ? Math.round(((rows.length - stats.unlinked) / rows.length) * 100) : 0;

  return <aside className="evidence-panel" aria-label="证据台" onKeyDown={event => {
    if (event.key !== 'Escape' || busy) return;
    if (editLink) { event.stopPropagation(); setEditLink(''); return; }
    if (confirmUnlink) { event.stopPropagation(); setConfirmUnlink(''); return; }
    if (remove) { event.stopPropagation(); setRemove(''); return; }
    if (editing || (composing && rows.length)) { event.stopPropagation(); closeComposer(); return; }
    onClose();
  }}>
    <header className="workbench-pane-header">
      <div className="workbench-pane-title">
        <span className="workbench-pane-icon"><Icon name="shield" /></span>
        <div className="workbench-pane-copy">
          <div className="workbench-pane-title-row">
            <h2>证据台</h2>
            <span className="pill-counter">{rows.length}</span>
          </div>
          {rows.length > 0 && <p>{stats.total} 处绑定</p>}
        </div>
      </div>
      <div className="inline-actions workbench-pane-actions">
        {rows.length > 0 && <button type="button" className="quiet icon-only-btn"
          aria-label={copiedTable ? '已复制' : '复制'}
          title={copiedTable ? '已复制' : '复制'}
          onClick={() => void copyEvidenceMarkdown()}>
          <Icon name={copiedTable ? 'check' : 'copy'} />
        </button>}
        <button type="button" className="quiet icon-only-btn" aria-label="关闭证据台" title="关闭证据台" onClick={onClose}>
          <Icon name="close" />
        </button>
      </div>
    </header>

    <div className="evidence-panel-body">
      {!formOpen && rows.length > 0 && <button type="button" className="quiet icon-label evidence-add-claim"
        onClick={() => setComposing(true)}><Icon name="plus" />新建结论</button>}
      {formOpen && <div className="evidence-composer-card">
        <form className="evidence-form" onSubmit={event => {
          event.preventDefault();
          void change({ action: editing ? 'rename' : 'create', claimId: editing, text }, closeComposer);
        }}>
          <label>
            <span>{editing ? '编辑结论' : '新建结论'}</span>
            <textarea key={editing} autoFocus={Boolean(editing || composing)} rows={2} maxLength={2000} value={text}
              onChange={event => setText(event.target.value)}
              placeholder="结论" />
          </label>
          <div className="inline-actions">
            {rows.length > 0 && <button type="button" className="quiet" disabled={busy} onClick={closeComposer}>{editing ? "取消编辑" : "取消"}</button>}
            <button className="dock-accent-btn icon-label" disabled={busy || !text.trim()}>
              <Icon name="plus" />{editing ? '更新结论' : '保存结论'}
            </button>
          </div>
        </form>
      </div>}

      {rows.length > 0 && <div className="evidence-filter-stack">
        <label className="search-input-box">
          <Icon name="search" />
          <input type="search" value={claimQuery} maxLength={100} placeholder="筛选结论"
            aria-label="筛选结论" onChange={e => setClaimQuery(e.target.value)} />
        </label>
        <div className="chip-filter-bar" role="group" aria-label="按证据关系筛选">
          {[
            ['all', '全部', rows.length],
            ['support', '支持', stats.support],
            ['counter', '反例', stats.counter],
            ['pending', '待核实', stats.pending],
            ['unlinked', '未绑定', stats.unlinked],
          ].map(([id, label, count]) => <button key={id} type="button" className="filter-pill"
            aria-pressed={relationFilter === id} onClick={() => setRelationFilter(id)}>
            <span>{label}</span><small>{count}</small>
          </button>)}
        </div>
      </div>}

      {error && <p className="error evidence-error-banner" role="alert">{error}</p>}

      <div className="evidence-claims-scroll">
        {loading ? <PageSkeleton variant="panel" label="正在准备证据链" rows={2} /> :
          !rows.length ? <div className="workbench-empty-card">
            <Icon name="shield" />
            <strong>证据台</strong>
          </div> : !filteredClaims.length ? <p className="muted evidence-status-note">没有匹配的结论</p> : null}

        {filteredClaims.map(claim => <section className="evidence-claim" key={claim.id}>
          <div className="evidence-claim-head">
            <h3>{claim.text}</h3>
            <span className="pill-counter">{(claim.links || []).length} 证</span>
          </div>
          <div className="inline-actions evidence-claim-tools">
            <button type="button" className="quiet icon-label evidence-bind-trigger" onClick={event => onBind(claim, event.currentTarget)}>
              <Icon name="plus" />添加论文证据
            </button>
            <button type="button" className="quiet" disabled={busy} onClick={() => { setRemove(''); setEditLink(''); setConfirmUnlink(''); setEditing(claim.id); setText(claim.text); }}>编辑结论</button>
            <button type="button" className="quiet evidence-remove-trigger" disabled={busy} onClick={() => { setEditing(''); setEditLink(''); setConfirmUnlink(''); setRemove(claim.id); }}>删除</button>
          </div>

          {remove === claim.id && <div className="evidence-delete-confirm">
            <span>确认删除此结论及其 {(claim.links || []).length} 条绑定？</span>
            <div className="inline-actions">
              <button type="button" className="quiet" onClick={() => setRemove('')}>取消</button>
              <button type="button" className="delete-confirm" disabled={busy} onClick={() => void change({ action: 'delete', claimId: claim.id }, () => {
                setRemove('');
                if (editing === claim.id) closeComposer();
              })}>确认删除</button>
            </div>
          </div>}

          {claim.links.length > 0 && <div className="evidence-links-stack">
            {claim.links
              .filter(link => ['all', 'unlinked'].includes(relationFilter) || link.relation === relationFilter)
              .map(link => <article className="evidence-link" key={link.id} data-relation={link.relation}>
                <div className="evidence-source">
                  <span className="evidence-badge" data-relation={link.relation}>{relations[link.relation]}</span>
                  <small title={`${link.title} · 第 ${link.page} 页`}>{link.title} · 第 {link.page} 页</small>
                </div>
                <blockquote>{link.quote}</blockquote>
                {link.note && <p className="evidence-link-note">{link.note}</p>}
                {!link.available && <p className="muted evidence-missing-tag">原 PDF 已移出本地库，已保留引文快照</p>}
                {editLink === link.id ? <LinkForm link={link} busy={busy} cancel={() => setEditLink('')}
                  submit={fields => void change({ action: 'edit', claimId: claim.id, linkId: link.id, ...fields }, () => setEditLink(''))} />
                  : <div className="inline-actions evidence-link-actions">
                    <button type="button" className="quiet icon-label" disabled={!link.available}
                      onClick={() => onOpen(link.paper_id, link.page, link)}>
                      <Icon name="eye" />查看原文
                    </button>
                    <button type="button" className="quiet" disabled={busy} onClick={() => { setConfirmUnlink(''); setEditLink(link.id); }}>编辑摘录</button>
                    {confirmUnlink === link.id ? <span className="evidence-unlink-confirm">
                      <button type="button" className="quiet" disabled={busy} onClick={() => setConfirmUnlink('')}>取消</button>
                      <button type="button" className="delete-confirm" disabled={busy}
                        onClick={() => void change({ action: 'unlink', claimId: claim.id, linkId: link.id }, () => setConfirmUnlink(''))}>确认解绑</button>
                    </span> : <button type="button" className="quiet evidence-remove-trigger" disabled={busy}
                      onClick={() => { setEditLink(''); setConfirmUnlink(link.id); }}>解绑</button>}
                  </div>}
              </article>)}
          </div>}
        </section>)}
      </div>
    </div>
  </aside>;
}
