import { useEffect, useState } from 'react';
import { Icon } from '../icons.jsx';
import { errorText } from '../ui-utils.mjs';
import { useCachedState } from '../page-cache.mjs';
import { ConfirmButton, SettingsGroup, SettingsRow, SettingsToggle } from './settings-kit.jsx';
import { CloudSyncCard, SyncCode, SyncDevice, SyncError, SyncHistory, SyncScopes, describeCounts, formatSyncTime } from './sync-kit.jsx';
import { notify } from './toast.jsx';

const api = window.recorder;
const IDLE_OPTIONS = [[0, '一直保持开启'], [10, '10 分钟没有同步后关闭'], [30, '30 分钟没有同步后关闭'], [60, '1 小时没有同步后关闭']];

function friendly(err) {
  const text = errorText(err);
  return /[\u4e00-\u9fff]/.test(text) ? text : '局域网同步暂时无法开启，请稍后重试。';
}

export function DesktopLanSyncSection({ reload, onAccount }) {
  const [st, setSt] = useCachedState('lan-sync', null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    let live = true;
    const apply = res => { if (live && res) setSt(res); };
    void api.getLanSyncStatus?.().then(apply).catch(() => {});
    const off = api.onLanSyncChanged?.(apply);
    return () => { live = false; off?.(); };
  }, []);

  async function run(task, done) {
    setBusy(true);
    setError('');
    try {
      const next = await task();
      if (next) setSt(next);
      if (done) notify.success(typeof done === 'function' ? done(next) : done);
    } catch (err) {
      setError(friendly(err));
    } finally {
      setBusy(false);
    }
  }

  const configure = (patch, done) => run(() => api.configureLanSync?.(patch), done);

  async function copyPairCode() {
    if (!st?.pairCode) return;
    try {
      await navigator.clipboard.writeText(st.pairCode);
      notify.success('已复制配对链接');
    } catch {
      notify.error('复制失败，请改用手机扫码');
    }
  }

  const running = Boolean(st?.running);
  const devices = st?.devices || [];
  const address = st?.url ? st.url.replace(/^https?:\/\//, '') : '';

  return <>
    <CloudSyncCard reload={reload} onAccount={onAccount} />
    <SettingsGroup title="局域网同步" description="在同一个 Wi-Fi 下，让电脑和手机、平板直接互传灵感、笔记和文献。已经翻译过的文献会直接带过去，不用重新翻译。"
      action={<span className="settings-status" data-on={running || undefined}>{running ? '已开启' : '未开启'}</span>}>
      <div className="sync-hero" data-on={running || undefined}>
        <span className="sync-hero-icon" aria-hidden="true"><Icon name="laptop" /></span>
        <div className="sync-hero-copy">
          <strong>{st?.deviceName || '这台电脑'}</strong>
          <p role="status">{st?.transfer
            ? `正在与 ${st.transfer.peer} 同步，${st.transfer.stage === 'receiving' ? '接收内容中…' : '发送内容中…'}`
            : running ? '在手机或平板上打开「偏好设置 → 通用与数据 → 局域网同步」，选择这台电脑即可连接。'
              : st?.stoppedReason === 'idle' ? '一段时间没有同步，已自动关闭。需要时再开启即可。'
                : '开启后，同一网络里的手机或平板就能找到这台电脑。'}</p>
        </div>
        <button type="button" className={running ? 'quiet' : 'primary'} disabled={busy}
          onClick={() => void run(() => (running ? api.stopLanSync?.() : api.startLanSync?.()), next => (next?.running ? '局域网同步已开启' : '局域网同步已关闭'))}>
          {busy ? '请稍候…' : running ? '关闭' : '开启同步'}
        </button>
      </div>

      {st?.transfer && <div className="sync-progress-bar" data-indeterminate aria-hidden="true"><i /></div>}

      <SyncError message={error} />

      <div className="sync-block">
        <div className="sync-block-head"><span className="sync-label">已连接的设备</span></div>
        {devices.length ? devices.map(device => (
          <SyncDevice key={device.id} icon="phone" name={device.name}
            detail={`最近连接：${formatSyncTime(device.lastSeenAt)}`}>
            <ConfirmButton disabled={busy} confirmLabel="确认移除"
              onConfirm={() => void configure({ revokeDevice: device.id }, `已移除 ${device.name}`)}>移除</ConfirmButton>
          </SyncDevice>
        )) : <p className="sync-empty">还没有连接过的设备。连接一次后，以后在手机上点一下就能同步。</p>}
      </div>

      {st && <SyncScopes value={st.scopes} disabled={busy} onChange={scopes => void configure({ scopes })} />}

      <SyncHistory items={st?.history} render={item => `来自 ${item.peer}：${describeCounts(item.merged)}`} />

      {running && (
        <details className="settings-disclosure">
          <summary><Icon name="chevronRight" />手机找不到这台电脑？</summary>
          <div className="sync-panel">
            <p className="sync-help">先确认两台设备连着同一个 Wi-Fi。如果系统询问是否允许 Sparkseed 访问网络，请选择允许。也可以在手机的「其他连接方式」里填写下面的地址。</p>
            <div className="sync-panel-grid">
              {st.qrSvg && <div className="sync-qr" role="img" aria-label="用手机扫码连接" dangerouslySetInnerHTML={{ __html: st.qrSvg }} />}
              <div className="sync-meta">
                <div>电脑地址：<b>{address}</b></div>
                <div>用手机相机扫描二维码，或使用配对码</div>
                <SyncCode code={st.pin} />
                <div className="inline-actions">
                  <button type="button" className="quiet icon-label" disabled={busy} onClick={() => void copyPairCode()}>
                    <Icon name="copy" />复制配对链接
                  </button>
                  <button type="button" className="quiet icon-label" disabled={busy}
                    onClick={() => void run(() => api.rotateLanSyncPin?.(), '已更换配对码')}>
                    <Icon name="refresh" />换一个配对码
                  </button>
                </div>
              </div>
            </div>
            {st.addresses?.length > 1 && (
              <SettingsRow as="label" title="使用的网络" description="电脑同时连着多个网络时，选择和手机相同的那个" className="settings-row-wrap">
                <select value={st.address || ''} disabled={busy} onChange={e => void configure({ address: e.target.value })}>
                  {st.addresses.map(row => <option key={row.address} value={row.address}>{row.name} · {row.address}</option>)}
                </select>
              </SettingsRow>
            )}
          </div>
        </details>
      )}

      {st && (
        <details className="settings-disclosure">
          <summary><Icon name="chevronRight" />更多选项</summary>
          <div className="settings-reveal">
            <SettingsToggle title="打开 Sparkseed 时自动开启" description="适合经常在手机上同步的情况"
              checked={st.autoStart} disabled={busy} onChange={checked => void configure({ autoStart: checked })} />
            <SettingsRow as="label" title="不用时自动关闭" description="长时间没有同步就关闭，减少被打扰" className="settings-row-wrap">
              <select value={String(st.idleMinutes ?? 30)} disabled={busy}
                onChange={e => void configure({ idleMinutes: Number(e.target.value) })}>
                {IDLE_OPTIONS.map(([value, label]) => <option key={value} value={value}>{label}</option>)}
              </select>
            </SettingsRow>
          </div>
        </details>
      )}
    </SettingsGroup>
  </>;
}
