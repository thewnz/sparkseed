import { useCallback, useEffect, useRef, useState } from 'react';
import { Icon } from '../icons.jsx';
import { errorText } from '../ui-utils.mjs';
import { useCachedState } from '../page-cache.mjs';
import { ConfirmButton, SettingsGroup, SettingsRow } from './settings-kit.jsx';
import {
  CloudSyncCard, SyncCode, SyncDevice, SyncError, SyncHistory, SyncProgress, SyncResult, SyncScopes, describeCounts, formatSyncTime,
} from './sync-kit.jsx';
import { notify } from './toast.jsx';

const api = window.recorder;

function friendly(err) {
  const text = errorText(err);
  return /[\u4e00-\u9fff]/.test(text) ? text : '这次同步没有完成，请稍后重试。';
}

export function MobileLanSyncSection({ reload, onAccount }) {
  const [cfg, setCfg] = useCachedState('lan-sync', null);
  const [nearby, setNearby] = useState([]);
  const [searching, setSearching] = useState(true);
  const [automatic, setAutomatic] = useState(true);
  const [pairing, setPairing] = useState(null);
  const [progress, setProgress] = useState(null);
  const [result, setResult] = useState(null);
  const [error, setError] = useState(null);
  const [busy, setBusy] = useState(false);
  const [manual, setManual] = useState('');
  const [pendingLink, setPendingLink] = useState('');
  const [note, setNote] = useState('');
  const [manualOpen, setManualOpen] = useState(false);
  const peerFileRef = useRef(null);
  const live = useRef(true);
  const searchSeq = useRef(0);
  const scanning = useRef(false);

  const refreshConfig = useCallback(async () => {
    const next = await api.getLanSyncConfig?.();
    if (live.current && next) setCfg(next);
    return next;
  }, []);

  const search = useCallback(async (scan = true) => {
    if (!scan && scanning.current) return;
    const seq = ++searchSeq.current;
    if (scan) { scanning.current = true; setSearching(true); }
    try {
      const res = await api.discoverLanComputers?.({ scan });
      if (!live.current || seq !== searchSeq.current || !res) return;
      setAutomatic(res.automatic);
      if (scan && !res.automatic && !res.devices.length) setManualOpen(true);
      setNearby(prev => {
        if (scan) return res.devices;
        const merged = new Map(prev.map(d => [d.serverId, d]));
        for (const d of res.devices) merged.set(d.serverId, d);
        return [...merged.values()];
      });
    } catch { /* keep the previous list */ } finally {
      if (scan && seq === searchSeq.current) {
        scanning.current = false;
        if (live.current) setSearching(false);
      }
    }
  }, []);

  useEffect(() => {
    live.current = true;
    const readPendingLink = async () => {
      const link = await api.takeLanPairLink?.();
      if (live.current && link) setPendingLink(link);
    };
    void refreshConfig().catch(() => {});
    void search();
    void readPendingLink();
    const offLink = api.onLanPairLink?.(() => { void readPendingLink(); });
    const offProgress = api.onLanSyncProgress?.(event => {
      if (live.current && event.stage !== 'done') setProgress(prev => ({ ...prev, ...event }));
    });
    const onCustom = () => { void readPendingLink(); };
    window.addEventListener('sparkseed:lan-pair', onCustom);
    return () => {
      live.current = false;
      offLink?.();
      offProgress?.();
      window.removeEventListener('sparkseed:lan-pair', onCustom);
      void api.cancelLanPairing?.();
    };
  }, [refreshConfig, search]);

  const idle = !busy && !pairing && !progress;
  useEffect(() => {
    if (!idle) return undefined;
    const timer = setInterval(() => { if (!document.hidden) void search(false); }, 12_000);
    return () => clearInterval(timer);
  }, [idle, search]);

  async function sync({ id = '', link = '', name = '' } = {}) {
    setBusy(true);
    setError(null);
    setResult(null);
    setNote('');
    setProgress({ stage: 'connecting', deviceName: name });
    try {
      const res = await api.runLanSync?.(link, '', id);
      if (!live.current) return;
      setResult(res);
      setPendingLink('');
      setManual('');
      await reload?.();
    } catch (err) {
      if (live.current) setError({ message: friendly(err), retry: err?.code === 'device-revoked' ? null : () => void sync({ id, link, name }) });
    } finally {
      await refreshConfig().catch(() => {});
      if (live.current) { setProgress(null); setBusy(false); }
    }
  }

  async function connect(target) {
    setBusy(true);
    setError(null);
    setResult(null);
    setNote('');
    let request;
    try {
      request = await api.requestLanPairing?.(target);
    } catch (err) {
      if (live.current) { setError({ message: friendly(err), retry: () => void connect(target) }); setBusy(false); }
      return;
    }
    if (!live.current) { void api.cancelLanPairing?.(); return; }
    setBusy(false);
    setPairing(request);
    try {
      const outcome = await api.waitLanPairing?.(request.requestId);
      if (!live.current) return;
      setPairing(null);
      if (outcome?.state === 'approved') {
        setCfg(outcome.config);
        setManual('');
        await sync({ id: outcome.id, name: request.deviceName });
      }
    } catch (err) {
      if (!live.current) return;
      setPairing(null);
      setError({ message: friendly(err), retry: () => void connect(target) });
    }
  }

  async function cancelPairing() {
    setPairing(null);
    await api.cancelLanPairing?.();
  }

  async function connectManually(event) {
    event.preventDefault();
    const text = manual.trim();
    if (!text) return;
    if (/^sparkseed:\/\//i.test(text) || /[?&]pin=/.test(text) || /\s\d{6}$/.test(text)) {
      await sync({ link: text });
      return;
    }
    setBusy(true);
    setError(null);
    try {
      const target = await api.findLanComputer?.(text);
      setBusy(false);
      const known = cfg?.computers?.find(c => c.serverId === target.serverId);
      if (known) await sync({ id: known.id, name: known.name });
      else await connect(target);
    } catch (err) {
      if (live.current) { setError({ message: friendly(err) }); setBusy(false); }
    }
  }

  async function forget(computer) {
    setBusy(true);
    try {
      const next = await api.forgetLanSync?.(computer.id);
      if (next) setCfg(next);
      notify.info(`已移除 ${computer.name}`);
    } catch (err) {
      setError({ message: friendly(err) });
    } finally { setBusy(false); }
  }

  async function shareBundle() {
    if (!api.exportPeerSyncBundle) return;
    setBusy(true);
    setError(null);
    try {
      const bundle = await api.exportPeerSyncBundle();
      const jsonText = JSON.stringify(bundle);
      const fileName = `sparkseed-sync-${new Date().toISOString().slice(0, 10)}.sparkseed-sync.json`;
      const file = new File([jsonText], fileName, { type: 'application/json' });
      if (navigator.canShare?.({ files: [file] }) && navigator.share) {
        await navigator.share({ title: 'Sparkseed 同步文件', text: '包含灵感、笔记与已翻译的文献', files: [file] });
      } else {
        const url = URL.createObjectURL(new Blob([jsonText], { type: 'application/json;charset=utf-8' }));
        const a = document.createElement('a');
        a.href = url;
        a.download = fileName;
        a.click();
        setTimeout(() => URL.revokeObjectURL(url), 1000);
        setNote('同步文件已保存，可以发送到另一台设备导入。');
      }
    } catch (err) {
      if (err?.name !== 'AbortError') setError({ message: friendly(err) });
    } finally { setBusy(false); }
  }

  async function importBundle(event) {
    const file = event.target.files?.[0];
    event.target.value = '';
    if (!file || !api.importPeerSyncBundle) return;
    setBusy(true);
    setError(null);
    try {
      let parsed;
      try { parsed = JSON.parse(await file.text()); } catch { throw new Error('这个文件不是 Sparkseed 的同步文件。'); }
      const merged = await api.importPeerSyncBundle(parsed);
      setNote(`导入完成：${describeCounts(merged)}`);
      await reload?.();
    } catch (err) {
      setError({ message: friendly(err) });
    } finally { setBusy(false); }
  }

  const computers = cfg?.computers || [];
  const online = new Set(nearby.map(d => d.serverId));
  const fresh = nearby.filter(d => !computers.some(c => c.serverId === d.serverId));
  const locked = !idle;

  return <>
    <CloudSyncCard reload={reload} onAccount={onAccount} />
    <SettingsGroup title="局域网同步" description="和电脑连在同一个 Wi-Fi 下，就能直接互相合并灵感、笔记和文献。已经翻译过的文献不用重新翻译。">
      {pendingLink && !locked && (() => {
        let targetHost = '';
        try {
          const raw = String(pendingLink).trim();
          const m = raw.match(/^sparkseed:\/\/([^/\s]+)/i);
          targetHost = m ? m[1] : new URL(raw).host;
        } catch { targetHost = ''; }
        return (
          <div className="sync-confirm" role="region" aria-label="确认连接">
            <p>
              收到一个来自局域网电脑的连接请求
              {targetHost ? <>（目标地址：<strong>{targetHost}</strong>）</> : null}
              。请核对目标地址为你自己的电脑后再确认同步。
            </p>
            <div className="inline-actions">
              <button type="button" className="primary" onClick={() => void sync({ link: pendingLink })}>确认并同步</button>
              <button type="button" className="quiet" onClick={() => setPendingLink('')}>暂不</button>
            </div>
          </div>
        );
      })()}

      {pairing && (
        <div className="sync-pairing" role="status" aria-live="polite">
          <strong>请在 {pairing.deviceName} 上确认</strong>
          <p>电脑上会显示同样的数字，核对一致后点「一致，允许连接」。</p>
          <SyncCode code={pairing.code} />
          <span className="sync-waiting"><span className="settings-spin" aria-hidden="true"><Icon name="refresh" /></span>等待电脑确认…</span>
          <button type="button" className="quiet" onClick={() => void cancelPairing()}>取消</button>
        </div>
      )}

      {progress && <SyncProgress stage={progress.stage} deviceName={progress.deviceName} />}
      {result && !progress && <SyncResult result={result} onClose={() => setResult(null)} />}
      {error && <SyncError message={error.message} onRetry={locked ? null : error.retry} />}

      {computers.length > 0 && (
        <div className="sync-block">
          <div className="sync-block-head"><span className="sync-label">我的电脑</span></div>
          {computers.map(computer => {
            const isOnline = online.has(computer.serverId);
            return (
              <SyncDevice key={computer.id} name={computer.name} online={isOnline}
                detail={`${isOnline ? '在线' : searching ? '正在查找' : '暂未找到'} · ${computer.lastSyncAt ? `上次同步 ${formatSyncTime(computer.lastSyncAt)}` : '尚未同步'}`}>
                <button type="button" className="primary icon-label" disabled={locked}
                  onClick={() => void sync({ id: computer.id, name: computer.name })}>
                  <Icon name="refresh" />同步
                </button>
                <ConfirmButton disabled={locked} confirmLabel="确认移除" onConfirm={() => void forget(computer)}>移除</ConfirmButton>
              </SyncDevice>
            );
          })}
        </div>
      )}

      <div className="sync-block">
        <div className="sync-block-head">
          <span className="sync-label">{computers.length ? '连接其他电脑' : '附近的电脑'}</span>
          <button type="button" className="sync-link" disabled={searching || locked} onClick={() => void search()}>
            <span className={searching ? 'settings-spin' : 'settings-icon'} aria-hidden="true"><Icon name="refresh" /></span>
            {searching ? '正在查找…' : '重新查找'}
          </button>
        </div>
        {fresh.map(device => (
          <SyncDevice key={device.serverId} name={device.deviceName} detail="可以连接" online>
            <button type="button" className={computers.length ? 'quiet' : 'primary'} disabled={locked}
              onClick={() => void connect(device)}>连接</button>
          </SyncDevice>
        ))}
        {!fresh.length && (computers.length
          ? <p className="sync-empty">{searching ? '正在查找同一网络里的电脑…' : '没有发现其他电脑。'}</p>
          : (
            <div className="sync-guide">
              <span className="sync-hero-icon" aria-hidden="true"><Icon name="wifi" /></span>
              <div>
                <strong>{searching ? '正在查找附近的电脑…' : '还没有找到电脑'}</strong>
                <ol>
                  <li>让电脑和这台设备连上同一个 Wi-Fi</li>
                  <li>在电脑上打开「偏好设置 → 通用与数据 → 局域网同步」并开启</li>
                  <li>{automatic ? '电脑出现在这里后，点「连接」' : '在下方「其他连接方式」里填写电脑地址'}</li>
                </ol>
              </div>
            </div>
          ))}
      </div>

      {computers.length > 0 && (
        <SyncScopes value={cfg.scopes} disabled={locked}
          onChange={scopes => void api.setLanSyncScopes?.(scopes).then(next => next && setCfg(next)).catch(err => setError({ message: friendly(err) }))} />
      )}

      <SyncHistory items={cfg?.history} render={item => `${item.peer || '电脑'} · 收到 ${describeCounts(item.pulled)}；发出 ${describeCounts(item.pushed)}`} />

      <details className="settings-disclosure" open={manualOpen} onToggle={e => setManualOpen(e.currentTarget.open)}>
        <summary><Icon name="chevronRight" />其他连接方式</summary>
        <form className="sync-manual" onSubmit={event => void connectManually(event)}>
          <label className="settings-field">电脑地址或配对链接
            <input type="text" value={manual} disabled={locked} placeholder="例如 192.168.1.10" autoCapitalize="off" autoCorrect="off" spellCheck={false}
              onChange={e => setManual(e.target.value)} />
          </label>
          <p className="sync-help">在电脑的局域网同步里展开「手机找不到这台电脑？」即可看到地址。</p>
          <button type="submit" className="quiet" disabled={locked || !manual.trim()}>连接</button>
        </form>
      </details>

      <details className="settings-disclosure">
        <summary><Icon name="chevronRight" />用文件在手机和平板之间同步</summary>
        <SettingsRow title="同步文件" description="没有电脑时，可以把内容存成文件，再在另一台设备上导入" className="settings-row-wrap">
          <button type="button" className="quiet icon-label" disabled={locked} onClick={() => void shareBundle()}>
            <Icon name="export" />分享
          </button>
          <button type="button" className="quiet icon-label" disabled={locked} onClick={() => peerFileRef.current?.click()}>
            <Icon name="import" />导入
          </button>
          <input ref={peerFileRef} type="file" accept=".json,application/json" hidden onChange={e => void importBundle(e)} />
        </SettingsRow>
      </details>
      {note && <p role="status" className="settings-note">{note}</p>}
    </SettingsGroup>
  </>;
}
