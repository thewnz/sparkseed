import { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { Icon } from '../icons.jsx';
import { errorText } from '../ui-utils.mjs';
import { notify } from './toast.jsx';

const api = window.recorder;

export function LanPairPrompt() {
  const [request, setRequest] = useState(null);
  const [busy, setBusy] = useState(false);
  const dialog = useRef(null);

  useEffect(() => {
    let live = true;
    const apply = status => { if (live) setRequest(status?.pending?.[0] || null); };
    void api.getLanSyncStatus?.().then(apply).catch(() => {});
    const off = api.onLanSyncChanged?.(apply);
    return () => { live = false; off?.(); };
  }, []);

  const id = request?.id;
  useEffect(() => {
    const element = dialog.current;
    if (!id || !element) return undefined;
    if (!element.open) element.showModal();
    return () => { if (element.open) element.close(); };
  }, [id]);

  if (!request) return null;

  async function answer(approve) {
    setBusy(true);
    try {
      await api.respondLanSyncRequest?.(request.id, approve);
      if (approve) notify.success(`已允许 ${request.name} 连接`);
    } catch (err) {
      notify.error(errorText(err));
    } finally {
      setBusy(false);
      setRequest(current => (current?.id === request.id ? null : current));
    }
  }

  const code = String(request.code || '');
  return createPortal(
    <dialog ref={dialog} className="lan-pair-dialog" aria-labelledby="lan-pair-title"
      onCancel={event => { event.preventDefault(); void answer(false); }}>
      <span className="lan-pair-icon" aria-hidden="true"><Icon name="phone" /></span>
      <h2 id="lan-pair-title">{request.name} 请求连接这台电脑</h2>
      <p>请核对对方屏幕上的数字是否一致。允许后，这台设备可以与电脑同步灵感、笔记和文献。</p>
      <div className="lan-pair-code" aria-label={`确认码 ${code.split('').join(' ')}`}>
        <span>{code.slice(0, 3)}</span><span>{code.slice(3)}</span>
      </div>
      <div className="lan-pair-actions">
        <button type="button" className="quiet" disabled={busy} onClick={() => void answer(false)}>拒绝</button>
        <button type="button" className="primary" disabled={busy} onClick={() => void answer(true)}>一致，允许连接</button>
      </div>
    </dialog>,
    document.body,
  );
}
