import { Icon } from './icons.jsx';
import { EXCERPT_ROLES, excerptRole } from './desk-excerpt.mjs';

export function DeskPinBar({ pin, onJump, onClear }) {
  if (!pin) return null;
  const role = excerptRole(pin.role);
  return <div className="desk-pin-bar" role="status">
    <span className="desk-pin-kicker"><Icon name="pin" />钉住 · {role.label} · 第 {pin.page} 页</span>
    <div className="desk-pin-copy">
      {pin.source && <p><span>原文</span>{pin.source}</p>}
      {pin.translation && <p><span>译文</span>{pin.translation}</p>}
    </div>
    <div className="desk-pin-actions">
      <button type="button" className="quiet" onClick={onJump}>回到此页</button>
      <button type="button" className="quiet" onClick={onClear}>取消钉住</button>
    </div>
  </div>;
}

export function DeskSegmentBar({ block, page, onRecord, onPin }) {
  if (!block?.text) return null;
  return <div className="desk-segment-bar">
    <p><strong>当前段 · 第 {page} 页</strong><span>{block.text}</span></p>
    <div className="desk-pin-actions">
      <button type="button" onClick={onRecord}>记入对照</button>
      <button type="button" className="quiet" onClick={onPin}>钉住</button>
    </div>
  </div>;
}

export function DeskExcerptCard({ draft, busy, error, onChange, onTranslate, onPin, onSave, onClose }) {
  if (!draft) return null;
  const role = excerptRole(draft.role);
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
    <p className="desk-excerpt-role-hint">将写入笔记中的「{role.heading}」。</p>
    {draft.source && <blockquote className="desk-excerpt-quote"><span>原文</span>{draft.source}</blockquote>}
    {draft.translation
      ? <blockquote className="desk-excerpt-quote" data-kind="translation">
        <span>{draft.translationScope === 'block' && draft.partial ? '所在段译文' : '译文'}</span>
        {draft.translation}
      </blockquote>
      : <p className="desk-excerpt-missing">这段还没有可对照的译文。可以先译这一句，或只保存原文和判断。</p>}
    {!draft.translation && draft.source && <button type="button" className="quiet" disabled={busy} onClick={onTranslate}>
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
      <button type="button" className="primary" disabled={busy} onClick={onSave}>记入笔记</button>
    </div>
  </div>;
}

export function DeskExcerptIndex({ excerpts, onGo }) {
  if (!excerpts.length) {
    return <p className="desk-excerpt-empty">还没有对照摘录。划选原文，或在当前段选择「记入对照」，原文、译文和判断会一起留在笔记里。</p>;
  }
  return <div className="desk-excerpt-index" aria-label="对照摘录">
    <p className="desk-excerpt-index-count">{excerpts.length} 条对照摘录</p>
    {excerpts.slice().reverse().map(item => {
      const role = excerptRole(item.role);
      return <button key={item.id} type="button" className="desk-excerpt-item" onClick={() => onGo(item.page)}>
        <span className="desk-excerpt-item-meta">
          <strong>{role.label}</strong>
          <small>第 {item.page} 页</small>
        </span>
        <span>{item.judgment || item.source || item.translation}</span>
      </button>;
    })}
  </div>;
}
