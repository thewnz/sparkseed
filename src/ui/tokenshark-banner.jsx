import { useEffect, useRef, useState } from 'react';
import { Icon } from '../icons.jsx';
import { notify } from './toast.jsx';
import { TOKENSHARK_OFFLINE_HINT, TOKENSHARK_OFFLINE_TITLE } from '../../desktop/tokenshark.mjs';

const api = window.recorder;

export function TokenSharkBanner() {
  const [open, setOpen] = useState(false);
  const [checking, setChecking] = useState(false);
  const [stillOffline, setStillOffline] = useState(false);
  const dismissedAt = useRef(0);

  useEffect(() => api?.onTokenSharkOffline?.(() => {
    if (document.documentElement.dataset.tokensharkSetup === 'open') return;
    if (Date.now() - dismissedAt.current < 60_000) return;
    setStillOffline(false);
    setOpen(true);
  }), []);

  if (!open) return null;

  const close = () => {
    dismissedAt.current = Date.now();
    setOpen(false);
  };

  async function retry() {
    setChecking(true);
    try {
      const result = await api.checkTokenSharkNetwork?.();
      if (result?.state === 'online' || result?.state === 'unknown') {
        setOpen(false);
        notify.success('已连上 Token鲨，可以继续刚才的操作');
      } else {
        setStillOffline(true);
      }
    } catch {
      setStillOffline(true);
    } finally {
      setChecking(false);
    }
  }

  return (
    <aside className="update-push-banner tokenshark-banner" data-level="required" role="alert">
      <div className="update-push-head">
        <span className="update-push-title">
          <Icon name="wifi" />
          <strong>{TOKENSHARK_OFFLINE_TITLE}</strong>
        </span>
        <button type="button" className="quiet icon-only-btn" aria-label="关闭提示" onClick={close}>
          <Icon name="close" />
        </button>
      </div>
      <p className="update-push-notes">{TOKENSHARK_OFFLINE_HINT}</p>
      {stillOffline && <p className="update-push-hint">还是连不上，请确认网络已经连接好。</p>}
      <div className="inline-actions update-push-actions">
        <button type="button" className="quiet" onClick={close}>知道了</button>
        <button type="button" className="primary icon-label" disabled={checking} onClick={() => void retry()}>
          <Icon name="refresh" />{checking ? '正在检查…' : '重新检查'}
        </button>
      </div>
    </aside>
  );
}
