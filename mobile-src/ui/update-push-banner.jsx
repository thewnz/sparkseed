import { useEffect, useRef, useState } from 'react';
import { Icon } from '../icons.jsx';
import { errorText } from '../ui-utils.mjs';
import { notify } from './toast.jsx';

const api = window.recorder;
const keyOf = release => `${release?.latest || ''}@${release?.push?.id || 'release'}`;

export function UpdatePushBanner() {
  const [update, setUpdate] = useState(null);
  const [hiddenKey, setHiddenKey] = useState('');
  const [installing, setInstalling] = useState(false);
  const startingDownloadRef = useRef(false);

  useEffect(() => {
    let active = true;
    const apply = next => {
      if (!active || !next) return;
      if (['available', 'downloading', 'downloaded', 'error'].includes(next.state) && next.release?.available) {
        setUpdate(prev => ({ ...next, prompt: next.prompt ?? prev?.prompt ?? true }));
      } else if (next.state === 'idle') {
        setUpdate(null);
      }
    };
    void api.getUpdateStatus?.().then(apply).catch(() => {});
    const offAvail = api.onUpdateAvailable?.(release => {
      if (!active || !release?.available) return;
      setHiddenKey('');
      setUpdate(prev => {
        const same = prev?.version === release.latest && (prev.state === 'downloading' || prev.state === 'downloaded');
        return { ...(same ? prev : {}), state: same ? prev.state : 'available', version: release.latest, release, prompt: true };
      });
    });
    const offProg = api.onUpdateProgress?.(apply);
    return () => { active = false; offAvail?.(); offProg?.(); };
  }, []);

  const release = update?.release;
  if (!release?.available) return null;
  const downloading = update.state === 'downloading';
  const downloaded = update.state === 'downloaded';
  const key = keyOf(release);
  if (!downloading && (hiddenKey === key || update.prompt === false)) return null;

  const level = release.push?.level || 'normal';
  const required = level === 'required';
  const hasDirect = Boolean(release.installer?.url);
  const mobile = globalThis.__SPARKSEED_MOBILE__ === true;

  async function onInstall() {
    setInstalling(true);
    try {
      await api.installReleaseUpdate?.();
    } catch (err) {
      notify.error(errorText(err));
    } finally {
      setInstalling(false);
    }
  }

  async function onUpdate() {
    if (!hasDirect) {
      void api.openSourceLink(release.downloadUrl).catch(err => notify.error(errorText(err)));
      return;
    }
    if (startingDownloadRef.current) return;
    startingDownloadRef.current = true;
    try {
      const next = await api.downloadReleaseUpdate?.();
      if (next?.state === 'downloaded') {
        notify.success(mobile ? '新版本已下载完成，正在拉起安装…' : '新版本已下载好，可以安装了');
        if (mobile) void onInstall();
      } else if (mobile && next?.state === 'available') {
        notify.info('已打开下载页面，下载完成后安装即可');
      }
    } catch (err) {
      notify.error(errorText(err));
    } finally {
      startingDownloadRef.current = false;
    }
  }

  async function decide(action) {
    setHiddenKey(key);
    try {
      await api.decideUpdate?.(action);
      if (action === 'skip') notify.info(`已跳过 v${release.latest}，仍可在偏好设置里安装`);
      else if (required) notify.info('一小时后会再次提醒');
    } catch (err) {
      setHiddenKey('');
      notify.error(errorText(err));
    }
  }

  const message = release.push?.message || release.notes;
  return (
    <aside className="update-push-banner" data-level={level} role={required ? 'alert' : 'status'} aria-live={required ? 'assertive' : 'polite'}>
      <div className="update-push-head">
        <span className="update-push-title">
          <Icon name={required ? 'alert' : level === 'pushed' ? 'bell' : 'import'} />
          <strong>{required ? '需要更新' : level === 'pushed' ? '更新提醒' : '发现新版本'} · v{update.version}</strong>
        </span>
        {!downloading && !required && (
          <button type="button" className="quiet icon-only-btn" aria-label="稍后提醒" onClick={() => void decide('postpone')}>
            <Icon name="close" />
          </button>
        )}
      </div>
      {!downloading && message && <p className="update-push-notes">{message}</p>}
      {required && !downloading && <p className="update-push-hint">这个版本包含重要修复，建议先保存手头的工作，然后尽快更新。</p>}
      {downloading && (
        <div className="release-progress-wrap">
          <div className="release-progress-head">
            <span>正在下载新版本…</span>
            <span>{update.percent || 0}%</span>
          </div>
          <div className="release-progress-bar" aria-hidden="true">
            <div className="release-progress-fill" style={{ width: `${Math.max(4, update.percent || 0)}%` }} />
          </div>
        </div>
      )}
      {update.error && <p className="error update-push-hint">下载没有完成，请检查网络后重试。</p>}
      <div className="inline-actions update-push-actions">
        {downloading ? (
          <button type="button" className="quiet" onClick={() => void api.cancelReleaseDownload?.()}>取消下载</button>
        ) : <>
          {!required && !downloaded && <button type="button" className="quiet" onClick={() => void decide('skip')}>跳过此版本</button>}
          <button type="button" className="quiet" onClick={() => void decide('postpone')}>{required ? '一小时后提醒' : '稍后'}</button>
          {downloaded ? (
            <button type="button" className="primary icon-label" disabled={installing} onClick={() => void onInstall()}>
              <Icon name="import" />{installing ? '正在启动…' : '安装并重启'}
            </button>
          ) : (hasDirect || release.downloadUrl) && (
            <button type="button" className="primary icon-label" disabled={installing} onClick={() => void onUpdate()}>
              <Icon name={hasDirect ? 'import' : 'external'} />{hasDirect ? '立即更新' : '前往下载'}
            </button>
          )}
        </>}
      </div>
    </aside>
  );
}
