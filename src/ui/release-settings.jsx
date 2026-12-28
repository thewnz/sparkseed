import { useEffect, useState } from 'react';
import { Icon } from '../icons.jsx';
import { errorText } from '../ui-utils.mjs';
import { SettingsGroup, SettingsRow, SettingsToggle } from './settings-kit.jsx';
import { notify } from './toast.jsx';

const api = window.recorder;
const FALLBACK_VERSION = '0.10.0';

function formatBytes(bytes) {
  const n = Number(bytes) || 0;
  if (n >= 1024 * 1024) return (n / (1024 * 1024)).toFixed(1) + ' MB';
  if (n >= 1024) return Math.round(n / 1024) + ' KB';
  return n + ' B';
}

function friendly(failure) {
  const text = errorText(failure);
  if (/HTTP \d+/.test(text)) return '更新服务暂时无法访问，请稍后重试。';
  if (/SHA-256/.test(text)) return '安装包没有通过安全检查，已停止更新。请稍后重试。';
  if (/JSON|更新源/.test(text)) return '暂时获取不到更新信息，请检查网络后重试。';
  return /[\u4e00-\u9fff]/.test(text) ? text : '暂时获取不到更新信息，请检查网络后重试。';
}

export function ReleaseSettings({ data }) {
  const mobile = data.platform === 'mobile';
  const officialSource = data.defaultUpdateSource || '';
  const [source, setSource] = useState(data.updateSource || officialSource);
  const [autoCheck, setAutoCheck] = useState(data.autoCheckUpdates !== false);
  const [checking, setChecking] = useState(false);
  const [installing, setInstalling] = useState(false);
  const [result, setResult] = useState(() => data.updateState?.release || null);
  const [progress, setProgress] = useState(() => data.updateState || { state: 'idle' });
  const [error, setError] = useState('');

  useEffect(() => {
    let active = true;
    const apply = next => {
      if (!active || !next) return;
      setProgress(prev => ({ ...next, skipped: next.skipped ?? prev?.skipped }));
      if (next.release) setResult(next.release);
      if (next.error) setError(friendly(next.error));
    };
    void api.getUpdateStatus?.().then(apply).catch(() => {});
    const off = api.onUpdateProgress?.(apply);
    return () => { active = false; off?.(); };
  }, []);

  const isCustomSource = Boolean(officialSource && source.trim() && source.trim() !== officialSource);
  const downloading = progress?.state === 'downloading';
  const downloaded = progress?.state === 'downloaded' && progress?.version === result?.latest;
  const hasDirectInstaller = Boolean(result?.available && result?.installer?.url);
  const level = result?.push?.level;

  async function run(task) {
    setError('');
    try { await task(); } catch (failure) {
      const msg = friendly(failure);
      setError(msg);
      notify.error(msg);
    }
  }

  async function check() {
    setChecking(true);
    setError('');
    try {
      const next = await api.checkRelease(source);
      setResult(next);
      if (next?.source) setSource(next.source);
      if (next?.available) notify.info(`发现新版本 v${next.latest}`);
      else if (next?.status === 'current') notify.success('当前已是最新版本');
    } catch (failure) { setError(friendly(failure)); }
    finally { setChecking(false); }
  }

  const startDownload = () => run(async () => {
    const next = await api.downloadReleaseUpdate?.();
    if (next?.state === 'downloaded') {
      notify.success(mobile ? '新版本已下载完成，正在拉起安装…' : '新版本已下载好，可以安装了');
      if (mobile) void triggerInstall();
    } else if (mobile && next?.state === 'available') {
      notify.info('已打开下载页面，下载完成后安装即可');
    }
  });

  async function triggerInstall() {
    setInstalling(true);
    await run(async () => {
      await api.installReleaseUpdate?.();
      notify.info('正在启动安装程序…');
    });
    setInstalling(false);
  }

  const decide = action => run(async () => {
    const next = await api.decideUpdate?.(action);
    if (next) setProgress(next);
    notify.success(action === 'skip' ? '已跳过这个版本' : '已恢复这个版本的提醒');
  });

  return <SettingsGroup as="form" title="版本与更新" description="有新版本时会在应用里提醒你，由你决定什么时候安装。"
    onSubmit={event => { event.preventDefault(); void check(); }}>
    <SettingsRow title="当前版本" description={result?.available ? `可以更新到 v${result.latest}` : result?.status === 'current' ? '已是最新版本' : 'Sparkseed'} className="settings-row-wrap">
      <span className="settings-value">v{data.appVersion || FALLBACK_VERSION}</span>
      <button className="quiet icon-label" type="submit" disabled={checking || downloading || !source.trim()}>
        <span className={checking ? 'settings-spin' : 'settings-icon'}><Icon name="refresh" /></span>{checking ? '正在检查…' : '检查更新'}
      </button>
    </SettingsRow>

    {result?.available && <div className="release-card" data-level={level || 'normal'}>
      <header>
        <Icon name={level === 'required' ? 'alert' : level === 'pushed' ? 'bell' : 'import'} />
        <strong>{level === 'required' ? '需要更新到' : '新版本'} v{result.latest}</strong>
        {progress?.skipped && <span className="release-tag">已跳过</span>}
      </header>
      {result.push?.message && <p className="release-message">{result.push.message}</p>}
      {result.notes && result.notes !== result.push?.message && <p className="release-notes">{result.notes}</p>}
      {downloading && (
        <div className="release-progress-wrap" role="status" aria-live="polite">
          <div className="release-progress-head">
            <span>正在下载新版本…</span>
            <span>{formatBytes(progress.receivedBytes)}{progress.totalBytes ? ` / ${formatBytes(progress.totalBytes)} · ${progress.percent}%` : ''}</span>
          </div>
          <div className="release-progress-bar" aria-hidden="true">
            <div className="release-progress-fill" style={{ width: `${Math.max(4, progress.percent || 0)}%` }} />
          </div>
        </div>
      )}
      {downloaded && <p className="release-verified-note" role="status">
        <Icon name="shield" />新版本已下载好{progress.verified ? '，并通过了安全检查' : ''}。
      </p>}
      <div className="inline-actions">
        {hasDirectInstaller && !downloading && !downloaded && (
          <button type="button" className="primary icon-label" onClick={() => void startDownload()}>
            <Icon name="import" />下载新版本{result.installer.size ? `（${formatBytes(result.installer.size)}）` : ''}
          </button>
        )}
        {downloading && <button type="button" className="quiet" onClick={() => void api.cancelReleaseDownload?.()}>取消下载</button>}
        {downloaded && (
          <button type="button" className="primary icon-label" disabled={installing} onClick={() => void triggerInstall()}>
            <Icon name="import" />{installing ? '正在启动安装程序…' : '安装并重启'}
          </button>
        )}
        {result.downloadUrl && !downloading && (
          <button type="button" className={hasDirectInstaller ? 'quiet icon-label' : 'primary icon-label'}
            onClick={() => void api.openSourceLink(result.downloadUrl).catch(failure => setError(friendly(failure)))}>
            <Icon name="external" />{hasDirectInstaller ? '查看更新说明' : '前往下载'}
          </button>
        )}
        {!downloading && !downloaded && level !== 'required' && api.decideUpdate && (
          progress?.skipped
            ? <button type="button" className="quiet" onClick={() => void decide('reset')}>恢复提醒</button>
            : <button type="button" className="quiet" onClick={() => void decide('skip')}>跳过此版本</button>
        )}
      </div>
    </div>}

    {result && !result.available && <p className="settings-note" role="status">{result.status === 'older'
      ? `你使用的版本比已发布的 v${result.latest} 更新。`
      : '当前已是最新版本。'}</p>}

    <SettingsToggle title="自动接收更新提醒" description="使用期间及时接收新版本提醒，并大约每 30 分钟再检查一次" checked={autoCheck} disabled={checking || downloading}
      onChange={async checked => {
        setAutoCheck(checked);
        try {
          await api.setAutoCheckUpdates?.(checked);
          notify.success(checked ? '已开启更新提醒' : '已关闭更新提醒');
        } catch (failure) {
          setAutoCheck(!checked);
          setError(friendly(failure));
        }
      }} />

    <details className="settings-disclosure" open={isCustomSource || !source.trim() || undefined}>
      <summary><Icon name="chevronRight" />高级选项{isCustomSource ? '（正在使用自定义来源）' : ''}</summary>
      <div className="settings-reveal">
        <label className="settings-field">更新来源地址
          <input type="url" maxLength={2048} required disabled={checking || downloading} value={source}
            placeholder={officialSource || 'https://…'}
            onChange={event => { setSource(event.target.value); setResult(null); setError(''); }} />
        </label>
        {isCustomSource && <div className="inline-actions">
          <button className="quiet" type="button" disabled={checking || downloading} onClick={async () => {
            setChecking(true);
            setError('');
            try {
              const restored = await api.clearReleaseSource();
              setSource(restored || officialSource);
              setResult(null);
              notify.success('已恢复官方更新来源');
            } catch (failure) { setError(friendly(failure)); }
            finally { setChecking(false); }
          }}>恢复官方来源</button>
        </div>}
      </div>
    </details>
    {error && <p className="error" role="alert">{error}</p>}
  </SettingsGroup>;
}
