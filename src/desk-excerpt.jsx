import { useState } from 'react';
import { Icon } from './icons.jsx';
import { EXCERPT_ROLES, excerptRole, formatExcerptLog } from './desk-excerpt.mjs';

export function DeskPinBar({ pin, onJump, onClear }) {
  if (!pin) return null;
  const role = excerptRole(pin.role);
  return <div className="desk-pin-bar" role="status">
    <span className="desk-pin-kicker"><Icon name="pin" />钉住 · {role.label} · 第 {pin.page} 页</span>
    <div className="desk-pin-copy">
      {pin.source && <p><span>原文</span>{pin.source}</p>}
      {pin.translation && <p><span>译文</span>{pin.translation}</p>}
      {pin.judgment && <p><span>判断</span>{pin.judgment}</p>}
    </div>
    <div className="desk-pin-actions">
      <button type="button" className="quiet" onClick={onJump}>回到此页</button>
      <button type="button" className="quiet" onClick={onClear}>取消钉住</button>
    </div>
  </div>;
}

export function DeskSegmentBar({ block, page, current, translation, recorded, onRecord, onPin }) {
  if (!block?.text) return null;
  return <div className="desk-segment-bar">
    <p>
      <strong>{current ? '当前段' : '本页首段'} · 第 {page} 页{recorded ? ' · 已记入' : ''}</strong>
      <span className="desk-segment-copy">
        <span>{block.text}</span>
        {translation && <span className="desk-segment-translation">{translation}</span>}
      </span>
    </p>
    <div className="desk-pin-actions">
      <button type="button" onClick={onRecord} title="记入对照 (E)">{recorded ? '更新对照' : '记入对照'}</button>
      <button type="button" className="quiet" onClick={onPin}>钉住</button>
    </div>
  </div>;
}

export function DeskExcerptCard({ draft, busy, error, onChange, onTranslate, onPin, onSave, onClose }) {
  if (!draft) return null;
  const role = excerptRole(draft.role);
  const paragraphOnly = Boolean(draft.translation && draft.partial && draft.translationScope !== 'selection');
  return <div className="desk-excerpt-card" role="dialog" aria-modal="false" aria-label="对照摘录">
    <div className="desk-excerpt-head">
      <div>
        <strong>对照摘录</strong>
        <span>第 {draft.page} 页 · 原文、译文和判断一起留下</span>
      </div>
      <button type="button" className="quiet icon-only-btn" aria-label="关闭对照摘录" onClick={onClose}>
        <Icon name="close" />
      </button>
    </div>
    <div className="desk-excerpt-roles" role="group" aria-label="摘录角色">
      {EXCERPT_ROLES.map(item => <button key={item.id} type="button" className="filter-pill"
        aria-pressed={draft.role === item.id} onClick={() => onChange({ role: item.id })}>
        {item.label}
      </button>)}
    </div>
    <p className="desk-excerpt-role-hint">
      {draft.editingId ? '这条已经记过，保存会更新角色和判断。' : `将写入笔记中的「${role.heading}」。`}
    </p>
    {draft.source && <blockquote className="desk-excerpt-quote"><span>原文</span>{draft.source}</blockquote>}
    {draft.translation
      ? <blockquote className="desk-excerpt-quote" data-kind="translation">
        <span>{paragraphOnly ? '所在段译文' : '译文'}</span>
        {draft.translation}
      </blockquote>
      : <p className="desk-excerpt-missing">这段还没有可对照的译文。可以先译这一句，或只保存原文和判断。</p>}
    {paragraphOnly && <p className="desk-excerpt-missing">上面是整段译文，只作对照参考。要核对这一句，请先译这一句。</p>}
    {draft.source && (!draft.translation || paragraphOnly) && <button type="button" className="quiet" disabled={busy} onClick={onTranslate}>
      {busy ? '正在翻译…' : '译这一句'}
    </button>}
    <label className="desk-excerpt-judgment">
      <span>我的判断</span>
      <textarea value={draft.judgment || ''} maxLength={800} rows={3}
        placeholder="写下支持、质疑，或还要核对的实验与数字。"
        onChange={event => onChange({ judgment: event.target.value })} />
    </label>
    {error && <p className="desk-excerpt-error" role="alert">{error}</p>}
    <div className="desk-excerpt-actions">
      <button type="button" className="quiet" onClick={onClose}>取消</button>
      <button type="button" onClick={onPin}>钉住对照</button>
      <button type="button" className="primary" disabled={busy} onClick={onSave}>{draft.editingId ? '更新笔记' : '记入笔记'}</button>
    </div>
  </div>;
}

export function DeskExcerptIndex({ excerpts, paper, onOpen, onPin, onEdit, onRemove }) {
  const [open, setOpen] = useState(true);
  const [role, setRole] = useState('all');
  const [confirmId, setConfirmId] = useState('');
  const [copied, setCopied] = useState(false);
  const visible = role === 'all' ? excerpts : excerpts.filter(item => item.role === role);

  async function copyLog() {
    const text = formatExcerptLog(visible.length ? visible : excerpts, paper);
    if (!text) return;
    try {
      await navigator.clipboard.writeText(text);
      setCopied(true);
      setTimeout(() => setCopied(false), 1400);
    } catch { /* ignore */ }
  }

  if (!excerpts.length) {
    return <p className="desk-excerpt-empty">还没有对照摘录。划选原文，或在当前段选择「记入对照」，原文、译文和判断会一起留在笔记里。</p>;
  }

  return <div className="desk-excerpt-index" aria-label="对照摘录">
    <div className="desk-excerpt-index-head">
      <button type="button" className="quiet" aria-expanded={open} onClick={() => setOpen(value => !value)}>
        {excerpts.length} 条对照摘录
      </button>
      <button type="button" className="quiet" onClick={() => void copyLog()}>{copied ? '已复制' : '复制摘录'}</button>
    </div>
    {open && <div className="desk-excerpt-roles" role="group" aria-label="按角色筛选摘录">
      <button type="button" className="filter-pill" aria-pressed={role === 'all'} onClick={() => setRole('all')}>全部</button>
      {EXCERPT_ROLES.map(item => {
        const count = excerpts.filter(row => row.role === item.id).length;
        if (!count) return null;
        return <button key={item.id} type="button" className="filter-pill" aria-pressed={role === item.id} onClick={() => setRole(item.id)}>
          {item.label} {count}
        </button>;
      })}
    </div>}
    {open && !visible.length && <p className="desk-excerpt-empty">这一角色下还没有摘录。</p>}
    {open && visible.length > 0 && <div className="desk-excerpt-index-list">
      {visible.slice().reverse().map(item => {
        const itemRole = excerptRole(item.role);
        return <article key={item.id} className="desk-excerpt-item">
          <button type="button" className="desk-excerpt-jump" onClick={() => onOpen(item)} title="定位到原文段落">
            <span className="desk-excerpt-item-meta">
              <strong>{itemRole.label}</strong>
              <small>第 {item.page} 页</small>
            </span>
            {item.source && <span>原文：{item.source}</span>}
            {item.translation && <span>译文：{item.translation}</span>}
            {item.judgment && <span>判断：{item.judgment}</span>}
          </button>
          <div className="desk-excerpt-item-actions">
            <button type="button" className="quiet" onClick={() => onPin(item)}>钉住</button>
            <button type="button" className="quiet" onClick={() => onEdit(item)}>补判断</button>
            {confirmId === item.id
              ? <>
                <button type="button" className="quiet" onClick={() => setConfirmId('')}>取消</button>
                <button type="button" className="desk-excerpt-confirm" onClick={() => { setConfirmId(''); onRemove(item); }}>确认移除</button>
              </>
              : <button type="button" className="quiet" onClick={() => setConfirmId(item.id)}>移除</button>}
          </div>
        </article>;
      })}
    </div>}
  </div>;
}
