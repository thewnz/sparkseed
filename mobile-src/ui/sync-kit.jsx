import { useEffect, useRef, useState } from 'react';
import { Icon } from '../icons.jsx';
import { notify } from './toast.jsx';
import { errorText } from '../ui-utils.mjs';
import { useCachedState } from '../page-cache.mjs';
import { CLOUD_SYNC_INQUIRY_URL, getCloudSyncState, runCloudSync, startCloudSyncCheckout } from '../cloud-sync.mjs';
import { ConfirmButton, SettingsGroup, SettingsRow, SettingsToggle } from './settings-kit.jsx';
import './sync-kit.css';

const SCOPES = [['ideas', '灵感', 'spark'], ['notes', '笔记', 'notes'], ['papers', '文献与译文', 'papers']];
const LABELS = [['ideas', '灵感'], ['notes', '笔记'], ['papers', '文献'], ['translations', '译文'], ['annotations', '批注']];

const countAll = c => LABELS.reduce((sum, [key]) => sum + (Number(c?.[key]) || 0), 0);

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

const CLOUD_STAGES = { connecting: '正在寻找同一账户的设备…', pushing: '正在发送这台设备的内容…', pulling: '正在接收其他设备的内容…', merging: '正在合并到这台设备…' };

function cloudError(err) {
  const text = errorText(err);
  return /[\u4e00-\u9fff]/.test(text) ? text : '云端互联没有完成，请稍后重试。';
}

export function formatBytes(bytes) {
  const n = Number(bytes) || 0;
  if (n < 1024) return `${n} B`;
  if (n < 1024 ** 2) return `${(n / 1024).toFixed(1)} KB`;
  if (n < 1024 ** 3) return `${(n / 1024 ** 2).toFixed(1)} MB`;
  return `${(n / 1024 ** 3).toFixed(2)} GB`;
}

export function CloudSyncCard({ reload, onAccount }) {
  const api = window.recorder;
  const [access, setAccess] = useCachedState('cloud-sync-access', () => ({ status: 'active', builtIn: true }));
  const [st, setSt] = useCachedState('cloud-sync', null);
  const [busy, setBusy] = useState('');
  const [error, setError] = useState('');
  const [loadError, setLoadError] = useState('');
  const [result, setResult] = useState(null);
  const lastSync = useRef(null);
  const reloadRef = useRef(reload);
  reloadRef.current = reload;

  useEffect(() => {
    let live = true;
    void getCloudSyncState().then(next => { if (live) setAccess(next); });
    if (!api?.cloudSyncCall) return () => { live = false; };
    const apply = next => {
      if (!live || !next) return;
      setSt(next);
      if (next.devices?.length || !next.joined) setLoadError('');
      if (next.lastSyncAt && lastSync.current !== null && next.lastSyncAt !== lastSync.current) void reloadRef.current?.();
      lastSync.current = next.lastSyncAt || '';
    };
    void api.cloudSyncCall('status').then(next => {
      apply(next);
      if (live && next?.joined) void api.cloudSyncCall('refresh').then(apply).catch(err => { if (live) setLoadError(cloudError(err)); });
    }).catch(err => {
      if (!live) return;
      setSt(prev => prev || { signedIn: false, joined: false });
      setError(cloudError(err));
    });
    const off = api.onCloudSyncChanged?.(apply);
    const offAccount = api.onAccountChanged?.(() => { void api.cloudSyncCall('status').then(apply).catch(() => {}); });
    return () => { live = false; off?.(); offAccount?.(); };
  }, []);

  async function act(action, payload, done) {
    setBusy(action);
    setError('');
    setLoadError('');
    setResult(null);
    try {
      const next = action === 'sync' ? await runCloudSync() : await api.cloudSyncCall(action, payload);
      if (next && typeof next.joined === 'boolean') setSt(next);
      if (next?.result) setResult(next.result);
      if (done) notify.success(done);
      return next;
    } catch (err) {
      setError(cloudError(err));
      return null;
    } finally {
      setBusy('');
    }
  }

  async function checkout() {
    setBusy('checkout');
    try { await startCloudSyncCheckout(); } catch (err) { notify.error(errorText(err)); }
    finally { setAccess(await getCloudSyncState()); setBusy(''); }
  }

  const allowed = access.status === 'active';
  const joined = Boolean(st?.joined);
  const signedIn = Boolean(st?.signedIn);
  const working = Boolean(busy) || Boolean(st?.syncing);
  const devices = st?.devices || [];
  const others = devices.filter(d => !d.self);
  const onlineCount = others.filter(d => d.online).length;
  const message = error || (st?.error ? cloudError(st.error) : '') || (joined ? loadError : '');
  const listed = devices.length > 0;

  return (
    <SettingsGroup title="云端互联" description="不在同一个网络也能同步。在几台设备上登录同一个账户，灵感、笔记和文献会自动合并。"
      action={allowed ? <span className="settings-status" data-on={joined || undefined}>{joined ? '已开启' : signedIn ? '未开启' : '需要登录'}</span> : <em className="sync-pro">Pro</em>}>
      {!allowed ? (
        <div className="sync-cloud" data-status={access.status}>
          <div className="sync-cloud-head">
            <span className="sync-cloud-icon" aria-hidden="true"><Icon name="web" /></span>
            <div><strong>跨网络同步</strong><p>开通后，不在同一网络也能在设备间同步。</p></div>
          </div>
          <footer className="sync-cloud-foot">
            <span className="sync-cloud-status">{access.status === 'error' ? access.error : '尚未开通'}</span>
            {access.canCheckout
              ? <button type="button" className="primary" disabled={Boolean(busy)} onClick={() => void checkout()}>开通云端同步</button>
              : <button type="button" className="sync-link" onClick={() => void api?.openSourceLink?.(CLOUD_SYNC_INQUIRY_URL)?.catch?.(err => notify.error(errorText(err)))}>了解商业授权<Icon name="external" /></button>}
          </footer>
        </div>
      ) : !joined ? (
        <>
          <div className="sync-hero">
            <span className="sync-hero-icon" aria-hidden="true"><Icon name={signedIn ? 'web' : 'account'} /></span>
            <div className="sync-hero-copy">
              <strong>{signedIn ? '在这台设备上开启云端互联' : '登录后使用云端互联'}</strong>
              <p>{signedIn ? '开启后，这台设备会自动连接同一账户下的其他设备。' : '云端互联面向注册用户。登录同一个账户的设备会自动连接。'}</p>
            </div>
            {signedIn
              ? <button type="button" className="primary" disabled={working} onClick={() => void act('enable', undefined, '云端互联已开启')}>{busy === 'enable' ? '正在开启…' : '开启云端互联'}</button>
              : <button type="button" className="primary" disabled={!st} onClick={() => onAccount?.()}>登录或注册</button>}
          </div>
          <SyncError message={message} />
          <ul className="sync-cloud-list">
            <li><Icon name="check" />跨网络同步</li>
            <li><Icon name="check" />内容加密传输</li>
            <li><Icon name="check" />服务器只转发，不保存你的资料</li>
          </ul>
        </>
      ) : (
        <>
          <div className="sync-hero" data-on>
            <span className="sync-hero-icon" aria-hidden="true"><Icon name="web" /></span>
            <div className="sync-hero-copy">
              <strong>{onlineCount ? `${onlineCount} 台设备在线` : '云端互联已开启'}</strong>
              <p role="status">{st.syncing ? (CLOUD_STAGES[st.stage] || '正在同步…')
                : st.lastSyncAt ? `上次同步：${formatSyncTime(st.lastSyncAt)}${st.auto ? ' · 自动同步中' : ''}` : '尚未同步'}</p>
            </div>
            <button type="button" className="primary icon-label" disabled={working} onClick={() => void act('sync')}>
              <span className={st.syncing || busy === 'sync' ? 'settings-spin' : 'settings-icon'} aria-hidden="true"><Icon name="refresh" /></span>
              {st.syncing || busy === 'sync' ? '同步中…' : '立即同步'}
            </button>
          </div>
          {st.syncing && <div className="sync-progress-bar" data-indeterminate aria-hidden="true"><i /></div>}
          <SyncError message={message} onRetry={working ? null : () => void act('sync')} />
          {result && !st.syncing && (
            <div className="sync-result" role="status">
              <header>
                <Icon name="done" />
                <strong>{countAll(result.pulled) || countAll(result.pushed) ? '同步完成' : '内容已经是最新的'}</strong>
                <button type="button" className="settings-ghost-icon" aria-label="关闭同步结果" onClick={() => setResult(null)}><Icon name="close" /></button>
              </header>
              {(countAll(result.pulled) > 0 || countAll(result.pushed) > 0) && (
                <dl>
                  <div><dt>这台设备新增</dt><dd>{describeCounts(result.pulled)}</dd></div>
                  <div><dt>其他设备新增</dt><dd>{describeCounts(result.pushed)}</dd></div>
                </dl>
              )}
            </div>
          )}

          <div className="sync-block">
            <div className="sync-block-head">
              <span className="sync-label">同一账户下的设备</span>
              {onAccount && <button type="button" className="sync-link" onClick={onAccount}><Icon name="account" />管理账户</button>}
            </div>
            {devices.map(device => (
              <SyncDevice key={device.id} icon={device.kind === 'desktop' ? 'laptop' : 'phone'} name={device.self ? `${device.name}（本机）` : device.name}
                online={device.self || device.online}
                detail={device.self ? '正在使用' : device.online ? '在线' : device.lastSeenAt ? `离线 · 最近在线 ${formatSyncTime(device.lastSeenAt)}` : '离线'} />
            ))}
            <p className="sync-empty">{!listed ? (message ? '暂时读不到设备列表。' : '正在读取设备列表…')
              : others.length
              ? '两台设备同时打开 Sparkseed 时才会同步。文献只同步题录、译文和批注，PDF 原文件留在原设备上。'
              : '在另一台设备上登录同一个账户并开启云端互联，它就会出现在这里。'}</p>
          </div>

          <SyncScopes value={st.scopes} disabled={working} onChange={scopes => void act('configure', { scopes })} />
          <SyncHistory items={st.history} render={item => [
            countAll(item.pulled) ? `收到 ${describeCounts(item.pulled)}` : '',
            countAll(item.pushed) ? `发出 ${describeCounts(item.pushed)}` : '',
          ].filter(Boolean).join('；') || '内容已经是最新的'} />

          <details className="settings-disclosure">
            <summary><Icon name="chevronRight" />更多选项</summary>
            <div className="settings-reveal">
              <SettingsToggle title="自动同步" description="同一账户的设备在线时自动合并新内容"
                checked={st.auto} disabled={Boolean(busy)} onChange={checked => void act('configure', { auto: checked })} />
              {st.month && <SettingsRow title="本月已用流量" description={`${formatBytes(st.month.bytes)} / ${formatBytes(st.month.limit)}`} />}
              <SettingsRow title="关闭这台设备的云端互联" description="这台设备上的内容会保留，账户仍保持登录" className="settings-row-wrap">
                <ConfirmButton disabled={Boolean(busy)} confirmLabel="确认关闭" onConfirm={() => void act('disable', undefined, '已关闭云端互联')}>关闭</ConfirmButton>
              </SettingsRow>
            </div>
          </details>
        </>
      )}
    </SettingsGroup>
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
