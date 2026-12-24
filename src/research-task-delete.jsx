import { useEffect, useId, useLayoutEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { Icon } from './icons.jsx';

function DeleteTaskDialog({ title, active, busy, error, onCancel, onConfirm }) {
  const labelId = useId();
  const dialog = useRef(null);

  useLayoutEffect(() => {
    const element = dialog.current;
    if (element && !element.open) element.showModal();
    return () => {
      if (element?.open) element.close();
    };
  }, []);

  function handleBackdropClick(event) {
    if (busy || event.target !== event.currentTarget) return;
    const { left, right, top, bottom } = event.currentTarget.getBoundingClientRect();
    if (event.clientX < left || event.clientX > right || event.clientY < top || event.clientY > bottom) {
      onCancel();
    }
  }

  return createPortal(
    <dialog ref={dialog} className="research-warning idea-delete" aria-labelledby={labelId}
      onCancel={event => {
        event.preventDefault();
        event.stopPropagation();
        if (!busy) onCancel();
      }}
      onKeyDown={event => { if (event.key === 'Escape') event.stopPropagation(); }}
      onClick={handleBackdropClick}>
      <div className="dialog-head-row">
        <span className="research-symbol danger"><Icon name="trash" /></span>
        <h2 id={labelId}>删除这项研究任务？</h2>
      </div>
      <p className="delete-idea-title">{title}</p>
      <p>{active && '删除后，此任务将停止或移出队列。'}此任务及其结果将被永久删除。原记录、已收录论文和已确认的记忆会保留。</p>
      {error && <p className="error" role="alert">{error}</p>}
      <div className="actions">
        <button type="button" autoFocus disabled={busy} onClick={onCancel}>取消</button>
        <button type="button" className="delete-confirm" disabled={busy} onClick={onConfirm}>
          {busy ? '正在删除…' : '确认删除'}
        </button>
      </div>
    </dialog>,
    document.body
  );
}

export function ResearchTaskDelete({ job, title, disabled = false, onDeleted }) {
  const mounted = useRef(true);
  const triggerRef = useRef(null);
  const [confirmOpen, setConfirmOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const active = job.status === 'running' || job.status === 'queued';

  useEffect(() => {
    mounted.current = true;
    return () => { mounted.current = false; };
  }, []);

  async function remove() {
    if (busy) return;
    setBusy(true);
    setError('');
    try {
      await window.recorder.removeResearchWork(job.id);
      if (mounted.current) setConfirmOpen(false);
      onDeleted?.();
    } catch (failure) {
      if (mounted.current) setError(String(failure?.message || failure || '').replace(/^Error invoking remote method '[^']+': Error: /, ''));
    } finally {
      if (mounted.current) setBusy(false);
    }
  }

  return <>
    <button ref={triggerRef} type="button" className="quiet icon-label record-remove" disabled={disabled || busy}
      aria-label={'删除任务：' + title} onClick={() => { setError(''); setConfirmOpen(true); }}>
      <Icon name="trash" />删除
    </button>
    {confirmOpen && <DeleteTaskDialog
      title={title}
      active={active}
      busy={busy}
      error={error}
      onCancel={() => {
        if (busy) return;
        setConfirmOpen(false);
        requestAnimationFrame(() => { if (triggerRef.current?.isConnected) triggerRef.current.focus({ preventScroll: true }); });
      }}
      onConfirm={() => void remove()}
    />}
  </>;
}
