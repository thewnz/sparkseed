import { useEffect, useId, useLayoutEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { Icon } from './icons.jsx';
import { ideaTitle } from './idea-text.mjs';

const api = window.recorder;
const errorText = error => String(error?.message || error || '').replace(/^Error invoking remote method '[^']+': Error: /, '');

function DeleteIdeaDialog({ title, deleting, deleteError, onCancel, onConfirm }) {
  const id = useId();
  const dialog = useRef(null);

  useLayoutEffect(() => {
    const element = dialog.current;
    if (element && !element.open) element.showModal();
    return () => {
      if (element?.open) element.close();
    };
  }, []);

  function handleBackdropClick(event) {
    if (deleting || event.target !== event.currentTarget) return;
    const { left, right, top, bottom } = event.currentTarget.getBoundingClientRect();
    if (event.clientX < left || event.clientX > right || event.clientY < top || event.clientY > bottom) {
      onCancel();
    }
  }

  return createPortal(
    <dialog ref={dialog} className="research-warning idea-delete" aria-labelledby={id}
      onCancel={event => {
        event.preventDefault();
        event.stopPropagation();
        if (!deleting) onCancel();
      }}
      onKeyDown={event => { if (event.key === 'Escape') event.stopPropagation(); }}
      onClick={handleBackdropClick}>
      <div className="dialog-head-row">
        <span className="research-symbol danger"><Icon name="trash" /></span>
        <h2 id={id}>删除这条 Idea？</h2>
      </div>
      <p className="delete-idea-title">{title}</p>
      <p className="dialog-copy">这条 Idea 的讨论、评分和研究结果将被删除。已导入论文和已确认的 Memory 条目会保留。</p>
      {deleteError && <p className="error" role="alert">{deleteError}</p>}
      <div className="actions">
        <button type="button" autoFocus disabled={deleting} onClick={onCancel}>取消</button>
        <button type="button" className="delete-confirm" disabled={deleting} onClick={onConfirm}>
          {deleting ? '正在删除…' : '确认删除'}
        </button>
      </div>
    </dialog>,
    document.body
  );
}

export function IdeaRecordActions({ idea }) {
  const pin = useRef(null);
  const removeButton = useRef(null);
  const restorePinFocus = useRef(false);
  const mounted = useRef(true);
  const [pinning, setPinning] = useState(false);
  const [confirmOpen, setConfirmOpen] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [pinError, setPinError] = useState('');
  const [deleteError, setDeleteError] = useState('');
  const title = ideaTitle(idea);
  const pinned = Boolean(idea.pinned_at);

  useEffect(() => {
    mounted.current = true;
    return () => { mounted.current = false; };
  }, []);

  useLayoutEffect(() => {
    if (restorePinFocus.current && document.activeElement === document.body) pin.current?.focus();
    restorePinFocus.current = false;
  }, [pinned]);

  async function togglePin() {
    if (pinning) return;
    restorePinFocus.current = document.activeElement === pin.current;
    setPinError('');
    setPinning(true);
    try { await api.pinIdea(idea.id, !pinned); }
    catch (error) { restorePinFocus.current = false; if (mounted.current) setPinError(errorText(error)); }
    finally { if (mounted.current) setPinning(false); }
  }

  function closeConfirm() {
    if (deleting) return;
    setConfirmOpen(false);
    requestAnimationFrame(() => {
      if (removeButton.current?.isConnected) removeButton.current.focus({ preventScroll: true });
    });
  }

  async function remove() {
    if (deleting) return;
    setDeleting(true);
    setDeleteError('');
    try {
      await api.removeIdea(idea.id);
      if (mounted.current) setConfirmOpen(false);
    } catch (error) {
      if (mounted.current) setDeleteError(errorText(error));
    } finally {
      if (mounted.current) setDeleting(false);
    }
  }

  return <div className="record-actions" data-pinned={pinned} data-dialog-open={confirmOpen || undefined}>
    <button ref={pin} type="button" className="quiet record-pin" aria-label={'置顶 ' + title} aria-pressed={pinned}
      aria-disabled={pinning} title={pinned ? '取消置顶' : '置顶'} onClick={() => void togglePin()}><Icon name="pin" /></button>
    <button ref={removeButton} type="button" className="quiet record-remove" title="删除" aria-label={'删除 ' + title} onClick={() => {
      setDeleteError('');
      setConfirmOpen(true);
    }}><Icon name="trash" /></button>
    {pinError && <span className="error" role="alert">{pinError}</span>}
    {confirmOpen && <DeleteIdeaDialog
      title={title}
      deleting={deleting}
      deleteError={deleteError}
      onCancel={closeConfirm}
      onConfirm={() => void remove()}
    />}
  </div>;
}
