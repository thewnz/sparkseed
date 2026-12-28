import { useEffect, useState } from 'react';
import { Icon } from '../icons.jsx';
import { notify } from './toast.jsx';
import { errorText } from '../ui-utils.mjs';
import { useCachedState } from '../page-cache.mjs';
import { CLOUD_SYNC_INQUIRY_URL, getCloudSyncState, runCloudSync, startCloudSyncCheckout } from '../cloud-sync.mjs';
import './sync-kit.css';

const SCOPES = [['ideas', '灵感', 'spark'], ['notes', '笔记', 'notes'], ['papers', '文献与译文', 'papers']];
const LABELS = [['ideas', '灵感'], ['notes', '笔记'], ['papers', '文献'], ['translations', '译文'], ['annotations', '批注']];

export function describeCounts(counts) {
  const parts = LABELS.filter(([key]) => counts?.[key] > 0).map(([key, label]) => `${label} ${counts[key]}`);
  return parts.length ? parts.join('、') : '没有新内容';
}

export function formatSyncTime(value) {
  const date = new Date(value || NaN);
  if (!Number.isFinite(date.getTime())) return '尚未同步';
  const minutes = Math.round((Date.now() - date.getTime()) / 60000);
  if (minutes < 1) return '刚刚';
  if (minutes < 60) return `${minutes} 分钟前`;
  return date.toLocaleString('zh-CN', { month: 'numeric', day: 'numeric', hour: '2-digit', minute: '2-digit' });
}

export function SyncScopes({ value, disabled, onChange }) {
  const current = value?.length ? value : SCOPES.map(s => s[0]);
  return (
    <div className="sync-scopes" role="group" aria-label="同步内容">
      <span className="sync-label">同步内容</span>
      <div className="sync-scope-list">
        {SCOPES.map(([id, label, icon]) => {
          const on = current.includes(id);
          return (
            <button key={id} type="button" className="sync-scope" aria-pressed={on}
              disabled={disabled || (on && current.length === 1)}
              onClick={() => onChange(on ? current.filter(s => s !== id) : [...current, id])}>
              <Icon name={on ? 'check' : icon} />{label}
            </button>
          );
        })}
      </div>
    </div>
  );
}

export function SyncHistory({ items, render }) {
  if (!items?.length) return null;
  return (
    <details className="sync-history">
      <summary><Icon name="chevronRight" />同步记录<span>{items.length}</span></summary>
      <ol>
        {items.slice(0, 6).map(item => (
          <li key={`${item.at}-${items.indexOf(item)}`}>
            <time dateTime={item.at}>{formatSyncTime(item.at)}</time>
            <span>{render(item)}</span>
          </li>
        ))}
      </ol>
    </details>
  );
}

export function CloudSyncCard() {
  const [state, setState] = useCachedState('cloud-sync', () => ({ status: 'unavailable' }));
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    let live = true;
    void getCloudSyncState().then(next => { if (live) setState(next); });
    return () => { live = false; };
  }, []);

  async function act(task, done) {
    setBusy(true);
    try {
      await task();
      if (done) notify.success(done);
    } catch (err) {
      notify.error(errorText(err));
    } finally {
      setState(await getCloudSyncState());
      setBusy(false);
    }
  }

  const active = state.status === 'active';
  return (
    <section className="sync-cloud" data-status={state.status} aria-label="云端同步">
      <header className="sync-cloud-head">
        <span className="sync-cloud-icon" aria-hidden="true"><Icon name="web" /></span>
        <div>
          <strong>云端同步 <em className="sync-pro">Pro</em></strong>
          <p>{active ? `已开通${state.plan ? ` · ${state.plan}` : ''}` : '付费开通后，不在同一网络也能在设备间同步。'}</p>
        </div>
      </header>
      <ul className="sync-cloud-list">
        <li><Icon name="check" />跨网络自动同步</li>
        <li><Icon name="check" />端到端加密存储</li>
        <li><Icon name="check" />多台设备同时在线</li>
      </ul>
      <footer className="sync-cloud-foot">
        <span className="sync-cloud-status">
          {active ? (state.expiresAt ? `有效期至 ${new Date(state.expiresAt).toLocaleDateString('zh-CN')}` : '服务可用')
            : state.status === 'error' ? state.error
              : state.status === 'locked' ? '尚未开通'
                : '服务筹备中，暂未开放购买'}
        </span>
        {active && <button type="button" className="primary" disabled={busy} onClick={() => void act(runCloudSync, '云端同步完成')}>{busy ? '同步中…' : '立即同步'}</button>}
        {state.status === 'locked' && state.canCheckout && <button type="button" className="primary" disabled={busy} onClick={() => void act(startCloudSyncCheckout)}>开通云端同步</button>}
        {(state.status === 'unavailable' || (state.status === 'locked' && !state.canCheckout)) && (
          <button type="button" className="sync-link" onClick={() => void window.recorder?.openSourceLink?.(CLOUD_SYNC_INQUIRY_URL)?.catch?.(err => notify.error(errorText(err)))}>
            了解商业授权<Icon name="external" />
          </button>
        )}
      </footer>
    </section>
  );
}

export function SyncDevice({ icon = 'laptop', name, detail, online, children }) {
  return (
    <div className="sync-device">
      <span className="sync-device-icon" aria-hidden="true"><Icon name={icon} /></span>
      <span className="sync-device-copy">
        <strong title={name}>{name}</strong>
        <small data-online={online || undefined}>{detail}</small>
      </span>
      {children && <span className="sync-device-actions">{children}</span>}
    </div>
  );
}

export function SyncCode({ code }) {
  const digits = String(code || '');
  return (
    <span className="sync-code" aria-label={`确认码 ${digits.split('').join(' ')}`}>
      <span>{digits.slice(0, 3)}</span><span>{digits.slice(3)}</span>
    </span>
  );
}

const STEPS = [['connecting', '连接电脑'], ['pulling', '接收电脑上的内容'], ['merging', '合并到这台设备'], ['pushing', '发送到电脑']];

export function SyncProgress({ stage, deviceName }) {
  const current = stage === 'searching' ? 0 : Math.max(0, STEPS.findIndex(([id]) => id === stage));
  return (
    <div className="sync-progress" role="status" aria-live="polite">
      <strong>{stage === 'searching' ? `正在重新寻找 ${deviceName || '电脑'}…` : `正在与 ${deviceName || '电脑'} 同步`}</strong>
      <div className="sync-progress-bar" aria-hidden="true"><i style={{ width: `${((current + 0.5) / STEPS.length) * 100}%` }} /></div>
      <ol>
        {STEPS.map(([id, label], index) => (
          <li key={id} data-state={index < current ? 'done' : index === current ? 'active' : 'todo'}>
            <span className={index === current ? 'settings-spin' : 'settings-icon'} aria-hidden="true">
              <Icon name={index < current ? 'done' : index === current ? 'refresh' : 'clock'} />
            </span>{label}
          </li>
        ))}
      </ol>
    </div>
  );
}

export function SyncResult({ result, onClose }) {
  const count = c => LABELS.reduce((sum, [key]) => sum + (Number(c?.[key]) || 0), 0);
  const pulled = count(result.pulled);
  const pushed = count(result.pushed);
  return (
    <div className="sync-result" role="status">
      <header>
        <Icon name="done" />
        <strong>{pulled || pushed ? `已与 ${result.deviceName || '电脑'} 同步完成` : '两边内容已经一致'}</strong>
        <button type="button" className="settings-ghost-icon" aria-label="关闭同步结果" onClick={onClose}><Icon name="close" /></button>
      </header>
      {(pulled > 0 || pushed > 0) && (
        <dl>
          <div><dt>这台设备新增</dt><dd>{describeCounts(result.pulled)}</dd></div>
          <div><dt>电脑新增</dt><dd>{describeCounts(result.pushed)}</dd></div>
        </dl>
      )}
    </div>
  );
}

export function SyncError({ message, onRetry }) {
  if (!message) return null;
  return (
    <div className="sync-error" role="alert">
      <Icon name="alert" />
      <p>{message}</p>
      {onRetry && <button type="button" className="quiet" onClick={onRetry}>重试</button>}
    </div>
  );
}
