import { useEffect, useRef, useState } from 'react';
import { Icon } from './icons.jsx';
import { ResearchProfileSettings } from './research-profile.jsx';
import { ResearchTools } from './research-tools.jsx';
import { SkillSettings } from './skill-settings.jsx';
import { AutomationSettings } from './automation-settings.jsx';
import { defaultOpenings, defaultTypeface, fontSizes, typefaces } from '../desktop/appearance.mjs';
import { PrivacyLockSettings } from './ui/privacy-lock.jsx';
import { ProviderSettingsWorkbench } from './ui/provider-settings.jsx';
import { notify } from './ui/toast.jsx';
import { filterMobileAgentEntries, isMobileRuntime } from './platform.mjs';

const api = window.recorder;
const errorText = error => String(error?.message || error || '').replace(/^Error invoking remote method '[^']+': Error: /, '');
const themes = [
  ['system', '跟随系统'],
  ['light', '清透浅色'],
  ['paper', '温润纸张'],
  ['graphite', '深空石墨'],
  ['black', '极夜纯黑'],
];
const accents = [
  ['iris', '星雾靛'],
  ['blue', '学术蓝'],
  ['jade', '松石绿'],
  ['amber', '暖琥珀'],
];
const fontLabels = {
  studio: 'Geist / Noto Sans SC',
  system: 'Windows 系统无衬线',
  serif: 'Noto Serif SC 学术衬线',
};

const navGroups = [
  {
    label: '视觉与体验',
    items: [
      ['appearance', '外观与排版', 'appearance'],
      ['general', '全局与存储', 'keyboard'],
    ],
  },
  {
    label: '模型与自治',
    items: [
      ['agents', 'Agent 接入', 'agent'],
      ['automation', '自动化规则', 'bolt'],
    ],
  },
  {
    label: '记忆与扩展',
    items: [
      ['research', '研究记忆', 'memory'],
      ['tools', '外部检索源', 'search'],
      ['skills', '科研技能', 'skill'],
      ['studio-skills', '制图技能', 'layers'],
    ],
  },
];

function AppearanceSettings({ appearance }) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [newOpening, setNewOpening] = useState('');

  async function change(patch, successMessage = '') {
    setError('');
    setBusy(true);
    try {
      await api.saveAppearance({ ...appearance, ...patch });
      if (successMessage) notify.success(successMessage);
      return true;
    } catch (err) {
      const msg = errorText(err);
      setError(msg);
      notify.error(msg);
      return false;
    } finally { setBusy(false); }
  }

  if (!appearance) return <p role="status">正在读取外观设置…</p>;

  const openings = Array.isArray(appearance.openings) ? appearance.openings : defaultOpenings;
  const isDefaultOpenings = openings.length === defaultOpenings.length && openings.every((item, idx) => item === defaultOpenings[idx]);

  async function addOpening() {
    const text = newOpening.trim().slice(0, 90);
    if (!text) return;
    if (openings.length >= 20 && !openings.includes(text)) {
      notify.error('最多可保存 20 条开场语录');
      return;
    }
    const next = [text, ...openings.filter(item => item !== text)].slice(0, 20);
    if (await change({ openings: next }, '已添加开场语录')) setNewOpening('');
  }

  return <>
    <div className="preference-section-intro">
      <h2>外观与排版</h2>
    </div>

    <fieldset disabled={busy} className="preference-group">
      <legend>视觉主题</legend>
      <div className="theme-grid">
        {themes.map(([id, name]) => <label key={id} className="theme-choice" data-active={appearance.mode === id || undefined}>
          <input className="visually-hidden" type="radio" name="theme" checked={appearance.mode === id}
            onChange={() => void change({ mode: id })} />
          <span className="theme-sample" data-sample={id} aria-hidden="true"><i /><b /><em /></span>
          <span className="theme-choice-label">{name}{appearance.mode === id && <Icon name="check" />}</span>
        </label>)}
      </div>
    </fieldset>

    {appearance.mode === 'system' && <section className="preference-group system-options" aria-label="系统配色">
      <label><Icon name="sun" />系统处于浅色模式时使用
        <select value={appearance.light} disabled={busy} onChange={event => void change({ light: event.target.value })}>
          <option value="light">清透浅色</option>
          <option value="paper">温润纸张</option>
        </select>
      </label>
      <label><Icon name="moon" />系统处于深色模式时使用
        <select value={appearance.dark} disabled={busy} onChange={event => void change({ dark: event.target.value })}>
          <option value="graphite">深空石墨</option>
          <option value="black">极夜纯黑</option>
        </select>
      </label>
    </section>}

    <fieldset disabled={busy} className="preference-group">
      <legend>品牌强调色</legend>
      <div className="accent-grid">
        {accents.map(([id, name]) => <label key={id} className="accent-choice" data-swatch={id}
          data-active={appearance.accent === id || undefined}>
          <input className="visually-hidden" type="radio" name="accent" checked={appearance.accent === id}
            onChange={() => void change({ accent: id })} />
          <span className="swatch" aria-hidden="true">{appearance.accent === id && <Icon name="check" />}</span>
          <span>{name}</span>
        </label>)}
      </div>
    </fieldset>

    <fieldset disabled={busy} className="preference-group">
      <legend>界面材质</legend>
      <label className="weight-control glass-material-toggle">
        <div>
          <strong>玻璃材质</strong>
        </div>
        <input type="checkbox" role="switch" checked={appearance.glass !== false}
          onChange={event => void change({ glass: event.target.checked })} />
      </label>
    </fieldset>

    <fieldset disabled={busy} className="preference-group typography-settings">
      <legend>字体与阅读尺度</legend>
      <div className="typography-controls">
        <label>界面与正文字体
          <select value={appearance.typeface} onChange={event => void change({ typeface: event.target.value })}>
            {typefaces.map(id => <option key={id} value={id}>{fontLabels[id]}{id === defaultTypeface ? '（默认）' : ''}</option>)}
          </select>
        </label>
        <label>基准字号
          <select value={appearance.fontSize} onChange={event => void change({ fontSize: Number(event.target.value) })}>
            {fontSizes.map(size => <option key={size} value={size}>{size} px{size === 14 ? '（默认）' : ''}</option>)}
          </select>
        </label>
        <label className="weight-control">
          <span>正文增强字重</span>
          <input type="checkbox" role="switch" checked={appearance.bold} onChange={event => void change({ bold: event.target.checked })} />
        </label>
      </div>
      <div className="typography-preview" aria-label="字体预览">
        <strong>Sparkseed 火种</strong>
        <span>ABC abc 0123456789</span>
      </div>
      {(appearance.typeface !== defaultTypeface || appearance.fontSize !== 14 || appearance.bold) &&
        <button type="button" className="quiet" onClick={() => void change({ typeface: defaultTypeface, fontSize: 14, bold: false })}>
          恢复默认字体与字号
        </button>}
    </fieldset>

    <fieldset disabled={busy} className="preference-group openings-settings">
      <legend>开场语录</legend>
      <p className="muted">新建思辨页顶部显示的自定义语录（最多 20 条，每条不超过 90 字；全部清空后显示“新建思辨”）。</p>
      <div className="openings-add-row">
        <input
          type="text"
          maxLength={90}
          value={newOpening}
          disabled={busy || openings.length >= 20}
          placeholder="输入新的开场语录…"
          aria-label="新增开场语录"
          onChange={event => setNewOpening(event.target.value)}
          onKeyDown={event => {
            if (event.key === 'Enter' && !event.nativeEvent?.isComposing && event.keyCode !== 229) {
              event.preventDefault();
              void addOpening();
            }
          }}
        />
        <button type="button" className="primary" disabled={busy || !newOpening.trim() || openings.length >= 20}
          onClick={() => void addOpening()}>
          添加语录
        </button>
      </div>
      {openings.length > 0 ? <ul className="openings-list">
        {openings.map((quote, idx) => (
          <li key={quote} className="openings-row">
            <span>{quote}</span>
            <button
              type="button"
              className="quiet icon-only-btn"
              aria-label={`删除语录：${quote}`}
              onClick={() => void change({ openings: openings.filter((_, i) => i !== idx) }, '已删除开场语录')}
            >
              <Icon name="trash" />
            </button>
          </li>
        ))}
      </ul> : <p className="muted">当前未配置开场语录，新建思辨页将显示“新建思辨”。</p>}
      <div className="inline-actions">
        <span className="muted">{openings.length} / 20 条</span>
        <button type="button" className="quiet" disabled={busy || isDefaultOpenings}
          onClick={() => void change({ openings: defaultOpenings }, '已恢复默认语录')}>
          恢复默认语录
        </button>
        {openings.length > 0 && <button type="button" className="quiet" disabled={busy}
          onClick={() => void change({ openings: [] }, '已清空开场语录')}>
          清空全部
        </button>}
      </div>
    </fieldset>

    {error && <p className="error" role="alert">{error}</p>}
  </>;
}

function formatBytes(bytes) {
  const n = Number(bytes) || 0;
  if (n >= 1024 * 1024) return (n / (1024 * 1024)).toFixed(1) + ' MB';
  if (n >= 1024) return Math.round(n / 1024) + ' KB';
  return n + ' B';
}

function ReleaseSettings({ data }) {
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
    void api.getUpdateStatus?.().then(status => {
      if (!active || !status) return;
      setProgress(status);
      if (status.release) setResult(status.release);
    }).catch(() => {});
    const off = api.onUpdateProgress?.(next => {
      if (!active || !next) return;
      setProgress(next);
      if (next.release) setResult(next.release);
      if (next.error) setError(next.error);
    });
    return () => { active = false; off?.(); };
  }, []);

  const isCustomSource = Boolean(officialSource && source.trim() && source.trim() !== officialSource);
  const downloading = progress?.state === 'downloading';
  const downloaded = progress?.state === 'downloaded' && progress?.version === result?.latest;
  const hasDirectInstaller = Boolean(result?.available && result?.installer?.url);

  async function startDownload() {
    setError('');
    try {
      const next = await api.downloadReleaseUpdate?.();
      if (next?.state === 'downloaded') notify.success(`Sparkseed v${next.version} 安装包已就绪`);
    } catch (failure) {
      const msg = errorText(failure);
      setError(msg);
      notify.error(msg);
    }
  }

  async function triggerInstall() {
    setInstalling(true);
    setError('');
    try {
      await api.installReleaseUpdate?.();
      notify.info('正在启动安装程序…');
    } catch (failure) {
      const msg = errorText(failure);
      setError(msg);
      notify.error(msg);
    } finally {
      setInstalling(false);
    }
  }

  return <form className="preference-group" onSubmit={async event => {
    event.preventDefault();
    setChecking(true);
    setError('');
    try {
      const next = await api.checkRelease(source);
      setResult(next);
      if (next?.source) setSource(next.source);
      if (next?.available) notify.info(`发现新版本 v${next.latest}`);
      else if (next?.status === 'current') notify.success('当前已是最新版本');
    } catch (failure) { setError(errorText(failure)); }
    finally { setChecking(false); }
  }}>
    <h3>版本检查与直连推送</h3>
    <p className="muted">当前客户端版本：v{data.appVersion || '0.8.0'} · 支持启动自动检测与一键获取新版本安装包</p>
    <label className="general-row">启动时自动检查新版本
      <input type="checkbox" checked={autoCheck} disabled={checking || downloading} onChange={async event => {
        const checked = event.target.checked;
        setAutoCheck(checked);
        try {
          await api.setAutoCheckUpdates?.(checked);
          notify.success(checked ? '已开启启动自动检查更新' : '已关闭启动自动检查更新');
        } catch (failure) {
          setAutoCheck(!checked);
          setError(errorText(failure));
        }
      }} />
    </label>
    <label>更新清单地址 (updates.json)
      <input type="url" maxLength={2048} required disabled={checking || downloading} value={source}
        placeholder={officialSource || 'https://…/updates.json'}
        onChange={event => { setSource(event.target.value); setResult(null); setError(''); }} />
    </label>
    <div className="inline-actions">
      <button className="quiet" type="submit" disabled={checking || downloading || !source.trim()}>
        <Icon name="refresh" />{checking ? '正在检查…' : '检查更新'}
      </button>
      {isCustomSource && <button className="quiet" type="button" disabled={checking || downloading} onClick={async () => {
        setChecking(true);
        setError('');
        try {
          const restored = await api.clearReleaseSource();
          setSource(restored || officialSource);
          setResult(null);
          notify.success('已恢复官方更新源');
        } catch (failure) { setError(errorText(failure)); }
        finally { setChecking(false); }
      }}>恢复官方源</button>}
      {hasDirectInstaller && !downloading && !downloaded && (
        <button type="button" className="primary icon-label" onClick={() => void startDownload()}>
          <Icon name="import" />
          直接下载 v{result.latest}{result.installer.size ? `（${formatBytes(result.installer.size)}）` : ''}
        </button>
      )}
      {downloading && (
        <button type="button" className="quiet" onClick={() => void api.cancelReleaseDownload?.()}>取消下载</button>
      )}
      {downloaded && (
        <button type="button" className="primary icon-label" disabled={installing} onClick={() => void triggerInstall()}>
          <Icon name="bolt" />{installing ? '正在启动安装程序…' : '立即安装并重启'}
        </button>
      )}
      {result?.available && result?.downloadUrl && (
        <button type="button" className={hasDirectInstaller ? 'quiet icon-label' : 'primary icon-label'}
          onClick={() => void api.openSourceLink(result.downloadUrl).catch(failure => setError(errorText(failure)))}>
          <Icon name="external" />打开发布页
        </button>
      )}
    </div>
    {downloading && (
      <div className="release-progress-wrap" role="status" aria-live="polite">
        <div className="release-progress-head">
          <span>正在下载 {progress.fileName || `v${progress.version}`}</span>
          <span>{formatBytes(progress.receivedBytes)}{progress.totalBytes ? ` / ${formatBytes(progress.totalBytes)} · ${progress.percent}%` : ''}</span>
        </div>
        <div className="release-progress-bar" aria-hidden="true">
          <div className="release-progress-fill" style={{ width: `${Math.max(4, progress.percent || 0)}%` }} />
        </div>
      </div>
    )}
    {downloaded && (
      <p className="release-verified-note" role="status">
        <Icon name="shield" />安装包 {progress.fileName} 已下载就绪{progress.verified ? '，并通过 SHA-256 完整性校验' : ''}。
      </p>
    )}
    {result && !downloading && !downloaded && <p role="status">{result.available
      ? `发现新版本 v${result.latest}${hasDirectInstaller ? '，可直接一键下载安装' : ''}`
      : result.status === 'older'
        ? `更新源版本 v${result.latest} 低于当前版本。`
        : '当前已是更新源中的最新版本。'}</p>}
    {result?.notes && <p className="muted">{result.notes}</p>}
    {error && <p className="error" role="alert">{error}</p>}
  </form>;
}

function MobileLanSyncSection({ reload }) {
  const [pairInput, setPairInput] = useState('');
  const [pinInput, setPinInput] = useState('');
  const [busy, setBusy] = useState(false);
  const [statusMsg, setStatusMsg] = useState('');
  const [error, setError] = useState('');
  const peerFileRef = useRef(null);

  useEffect(() => {
    let live = true;
    void api.getLanSyncConfig?.().then(cfg => {
      if (live && cfg?.url) {
        setPairInput(cfg.url);
        if (cfg.lastSyncAt) {
          setStatusMsg(`上次同步：${new Date(cfg.lastSyncAt).toLocaleString()}（${cfg.lastDevice || '电脑端'}）`);
        }
      }
    }).catch(() => {});
    return () => { live = false; };
  }, []);

  async function handlePing() {
    setBusy(true);
    setError('');
    try {
      const res = await api.pingLanSync?.(pairInput, pinInput);
      const c = res?.counts || {};
      const msg = `已连接 ${res?.deviceName || '电脑端'}（灵感 ${c.ideas || 0} · 笔记 ${c.notes || 0} · 文献 ${c.papers || 0}）`;
      setStatusMsg(msg);
      notify.success('局域网配对连接正常');
    } catch (err) {
      const msg = errorText(err);
      setError(msg);
      notify.error(msg);
    } finally {
      setBusy(false);
    }
  }

  async function handleSync(event) {
    event.preventDefault();
    setBusy(true);
    setError('');
    try {
      const res = await api.runLanSync?.(pairInput, pinInput);
      const p = res?.pulled || {};
      const u = res?.pushed || {};
      const msg = `同步完成（${res?.deviceName || '电脑端'}）：拉取 灵感+${p.ideas || 0} 笔记+${p.notes || 0} 文献+${p.papers || 0} 译文+${p.translations || 0}；推送 灵感+${u.ideas || 0} 笔记+${u.notes || 0} 文献+${u.papers || 0} 译文+${u.translations || 0}`;
      setStatusMsg(msg);
      notify.success('局域网双向同步完成（已译文献免重译）');
      await reload?.();
    } catch (err) {
      const msg = errorText(err);
      setError(msg);
      notify.error(msg);
    } finally {
      setBusy(false);
    }
  }

  async function handleSharePeerBundle() {
    if (!api.exportPeerSyncBundle) return;
    setBusy(true);
    setError('');
    try {
      const bundle = await api.exportPeerSyncBundle();
      const jsonText = JSON.stringify(bundle);
      const fileName = `sparkseed-sync-${new Date().toISOString().slice(0, 10)}.sparkseed-sync.json`;
      const file = new File([jsonText], fileName, { type: 'application/json' });
      if (typeof navigator !== 'undefined' && navigator.canShare?.({ files: [file] }) && navigator.share) {
        await navigator.share({ title: 'Sparkseed 跨端同步包', text: '包含已翻译文献、译文、批注与笔记（免重译）', files: [file] });
        setStatusMsg('已调用系统分享发送至手机 / 平板');
        notify.success('已调起系统分享（隔空投送 / 附近分享）');
      } else {
        const blob = new Blob([jsonText], { type: 'application/json;charset=utf-8' });
        const url = URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = url;
        a.download = fileName;
        a.click();
        setTimeout(() => URL.revokeObjectURL(url), 1000);
        setStatusMsg(`已生成跨端同步包：${fileName}`);
        notify.success('已导出跨端同步包，发送至平板或手机导入即可合并');
      }
    } catch (err) {
      if (err?.name !== 'AbortError') {
        const msg = errorText(err);
        setError(msg);
        notify.error(msg);
      }
    } finally {
      setBusy(false);
    }
  }

  async function handleImportPeerBundle(event) {
    const file = event.target.files?.[0];
    event.target.value = '';
    if (!file || !api.importPeerSyncBundle) return;
    setBusy(true);
    setError('');
    try {
      const parsed = JSON.parse(await file.text());
      const m = await api.importPeerSyncBundle(parsed);
      const msg = `手机/平板直传合并完成：灵感+${m.ideas || 0} 笔记+${m.notes || 0} 文献+${m.papers || 0} 译文+${m.translations || 0}（已译文献免重译）`;
      setStatusMsg(msg);
      notify.success('跨端同步包合并成功');
      await reload?.();
    } catch (err) {
      const msg = errorText(err) || '无法解析同步包文件';
      setError(msg);
      notify.error(msg);
    } finally {
      setBusy(false);
    }
  }

  async function handleClipboardOneTapSync() {
    setBusy(true);
    setError('');
    try {
      const clip = (await navigator.clipboard?.readText?.())?.trim() || '';
      if (!clip) {
        notify.info('剪贴板为空，请先用相机扫描电脑端二维码并点「复制配对码」');
        return;
      }
      setPairInput(clip);
      const res = await api.runLanSync?.(clip, pinInput);
      const p = res?.pulled || {};
      const u = res?.pushed || {};
      const msg = `同步完成（${res?.deviceName || '电脑端'}）：拉取 灵感+${p.ideas || 0} 笔记+${p.notes || 0} 文献+${p.papers || 0} 译文+${p.translations || 0}；推送 灵感+${u.ideas || 0} 笔记+${u.notes || 0} 文献+${u.papers || 0} 译文+${u.translations || 0}`;
      setStatusMsg(msg);
      notify.success('已自动读取剪贴板配对码并完成双向同步');
      await reload?.();
    } catch (err) {
      const msg = errorText(err);
      setError(msg);
      notify.error(msg);
    } finally {
      setBusy(false);
    }
  }

  return <form className="preference-group" onSubmit={e => void handleSync(e)}>
    <h3>跨端互通（电脑 ↔ 手机 ↔ 平板）</h3>
    <p className="muted">最简用法：① 电脑端开启局域网同步显示二维码 → ② 手机/平板相机扫码复制配对码 → ③ 点下方「粘贴配对码一键同步」即可互传已译文献与笔记（免重译）。</p>
    <div className="inline-actions">
      <button type="button" className="primary icon-label" disabled={busy} onClick={() => void handleClipboardOneTapSync()}>
        <Icon name="bolt" />{busy ? '同步中…' : '粘贴配对码一键同步'}
      </button>
      <button type="button" className="quiet icon-label" disabled={busy} onClick={() => void handleSharePeerBundle()}>
        <Icon name="external" />手机↔平板直传
      </button>
      <button type="button" className="quiet icon-label" disabled={busy} onClick={() => peerFileRef.current?.click()}>
        <Icon name="import" />导入同步包
      </button>
      <input ref={peerFileRef} type="file" accept=".json,application/json" hidden onChange={e => void handleImportPeerBundle(e)} />
    </div>
    <label>或手动填写电脑局域网 IP / 配对串（端口默认 43210 可省略）
      <input type="text" value={pairInput} disabled={busy}
        placeholder="192.168.1.10 或 sparkseed://192.168.1.10:43210/482916"
        onChange={e => setPairInput(e.target.value)} />
    </label>
    <label>6 位配对码 PIN（使用配对串时留空）
      <input type="text" inputMode="numeric" maxLength={6} value={pinInput} disabled={busy}
        placeholder="例如 482916"
        onChange={e => setPinInput(e.target.value.replace(/\D+/g, '').slice(0, 6))} />
    </label>
    <div className="inline-actions">
      <button type="button" className="quiet" disabled={busy || !pairInput.trim()} onClick={() => void handlePing()}>
        测试连接
      </button>
      <button type="submit" className="quiet icon-label" disabled={busy || !pairInput.trim()}>
        <Icon name="refresh" />{busy ? '同步中…' : 'Wi-Fi 双向同步'}
      </button>
    </div>
    {statusMsg && <p role="status" className="muted">{statusMsg}</p>}
    {error && <p className="error" role="alert">{error}</p>}
  </form>;
}

function MobileBackupSection({ reload }) {
  const [includeKeys, setIncludeKeys] = useState(false);
  const [busy, setBusy] = useState(false);
  const fileRef = useRef(null);

  async function handleExport() {
    if (!api.exportBackup) return;
    setBusy(true);
    try {
      const snapshot = await api.exportBackup({ includeApiKeys: includeKeys });
      const blob = new Blob([JSON.stringify(snapshot, null, 2)], { type: 'application/json;charset=utf-8' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `sparkseed-mobile-backup-${new Date().toISOString().slice(0, 10)}.json`;
      a.click();
      setTimeout(() => URL.revokeObjectURL(url), 1000);
      notify.success('已导出本地 JSON 备份');
    } catch (err) {
      notify.error(errorText(err) || '导出失败');
    } finally {
      setBusy(false);
    }
  }

  async function handleImport(event) {
    const file = event.target.files?.[0];
    event.target.value = '';
    if (!file || !api.importBackup) return;
    setBusy(true);
    try {
      const parsed = JSON.parse(await file.text());
      await api.importBackup(parsed);
      await reload?.();
      notify.success('备份已恢复到本地存储');
    } catch (err) {
      notify.error(errorText(err) || '备份文件无法解析');
    } finally {
      setBusy(false);
    }
  }

  return <section className="preference-group">
    <h3>本地备份与迁移</h3>
    <p className="muted">手机与平板数据保存在本机浏览器/App 隔离存储（IndexedDB）中，不含本机 CLI 配置。</p>
    <label className="general-row">导出时包含 API Key
      <input type="checkbox" checked={includeKeys} disabled={busy} onChange={e => setIncludeKeys(e.target.checked)} />
    </label>
    <div className="inline-actions">
      <button type="button" className="quiet icon-label" disabled={busy} onClick={() => void handleExport()}>
        <Icon name="external" />导出 JSON 备份
      </button>
      <button type="button" className="quiet icon-label" disabled={busy} onClick={() => fileRef.current?.click()}>
        <Icon name="import" />导入 JSON 备份
      </button>
      <input ref={fileRef} type="file" accept="application/json,.json" hidden onChange={e => void handleImport(e)} />
    </div>
  </section>;
}

function GeneralSettings({ data, reload, onLockWorkspace }) {
  const mobile = isMobileRuntime();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');

  return <>
    <div className="preference-section-intro">
      <h2>全局与存储</h2>
    </div>

    {!mobile && <section className="preference-group">
      <h3>系统全局热键</h3>
      <label className="general-row">快速记录热键
        <select value={data.shortcutChoice} disabled={busy} onChange={async event => {
          setBusy(true);
          setError('');
          try {
            await api.setShortcut(event.target.value);
            await reload();
            notify.success('快速记录热键已更新');
          } catch (err) {
            const msg = errorText(err);
            setError(msg);
            notify.error(msg);
          } finally { setBusy(false); }
        }}>
          {Object.entries(data.shortcuts).map(([id, label]) => <option value={id} key={id}>{label}</option>)}
        </select>
      </label>
      {!data.shortcut && <p className="error" role="alert">当前快捷键被其他软件占用，请切换另一组组合键。</p>}
      <p className="muted">{data.voiceShortcut ? `语音记录：${data.voiceShortcut}` : '语音记录'}</p>
    </section>}

    <section className="preference-group">
      <h3>后台自动初查</h3>
      <label className="general-row">新记录后自动初查
        <input type="checkbox" checked={data.automaticResearch} disabled={busy} onChange={async event => {
          const checked = event.target.checked;
          setBusy(true);
          setError('');
          try {
            await api.setAutomaticResearch(checked);
            await reload();
            notify.success(checked ? '已开启新记录后自动初查' : '已关闭新记录后自动初查');
          } catch (err) {
            const msg = errorText(err);
            setError(msg);
            notify.error(msg);
          } finally { setBusy(false); }
        }} />
      </label>
    </section>

    <section className="preference-group">
      <h3>系统桌面通知</h3>
      <label className="general-row">研究通知
        <input type="checkbox" checked={data.researchNotifications !== false} disabled={busy} onChange={async event => {
          const checked = event.target.checked;
          setBusy(true);
          setError('');
          try {
            await api.setResearchNotifications(checked);
            await reload();
            notify.success(checked ? '已开启研究桌面通知' : '已关闭研究桌面通知');
          } catch (err) {
            const msg = errorText(err);
            setError(msg);
            notify.error(msg);
          } finally { setBusy(false); }
        }} />
      </label>
      <div className="inline-actions notification-actions">
        <button type="button" className="quiet" disabled={busy} onClick={async () => {
          setBusy(true);
          setError('');
          setNotice('');
          try {
            await api.testNotification();
            setNotice('测试通知已发出。若未弹出，请检查 Windows 专注助手设置。');
            notify.success('测试通知已发出');
          } catch (err) {
            const msg = errorText(err);
            setError(msg);
            notify.error(msg);
          } finally { setBusy(false); }
        }}>{busy ? '正在发送…' : '发送测试通知'}</button>
      </div>
      {notice && <p className="success" role="status">{notice}</p>}
    </section>

    <section className="preference-group">
      <h3>隐私锁屏</h3>
      <PrivacyLockSettings onLockNow={onLockWorkspace} />
    </section>

    {!mobile && <section className="preference-group">
      <h3>关闭窗口</h3>
      <p className="muted">系统托盘</p>
    </section>}

    <ReleaseSettings data={data} />

    {mobile && <MobileLanSyncSection reload={reload} />}

    {mobile && <MobileBackupSection reload={reload} />}

    {!mobile && data.dataFolder && <section className="preference-group">
      <h3>数据目录</h3>
      <p className="settings-data-path">{data.dataFolder}</p>
      <button type="button" className="quiet icon-label" onClick={() => void api.openDataFolder().catch(err => {
        const msg = errorText(err);
        setError(msg);
        notify.error(msg);
      })}>
        <Icon name="external" />在资源管理器中打开
      </button>
    </section>}
    {error && <p className="error" role="alert">{error}</p>}
  </>;
}

export function Preferences({
  section,
  onSection,
  data,
  appearance,
  reload,
  close,
  researchDrafts,
  setResearchDrafts,
  onUseSource,
  openIdea,
  skillDraft,
  setSkillDraft,
  onLockWorkspace,
}) {
  const mobile = isMobileRuntime();
  const activeAgentLabel = (mobile ? filterMobileAgentEntries(data.entries) : data.entries)
    .find(e => e.id === data.provider)?.label || (mobile ? 'API Key 未配置' : '纯本地模式');
  const scrollRef = useRef(null);
  const [navQuery, setNavQuery] = useState('');
  const navTerm = navQuery.trim().toLowerCase();
  useEffect(() => {
    scrollRef.current?.scrollTo({ top: 0 });
  }, [section]);
  useEffect(() => {
    function onKey(event) {
      if (event.key !== 'Escape' || event.defaultPrevented) return;
      if (event.target?.closest?.('dialog[open], .api-form, [role="dialog"], [aria-modal="true"]')) return;
      if (document.querySelector('dialog[open], [aria-modal="true"], .preferences button.error, .preferences .ps-danger-btn')) return;
      const tag = event.target?.tagName;
      if (['INPUT', 'TEXTAREA', 'SELECT'].includes(tag) || event.target?.isContentEditable) return;
      close();
    }
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [close]);

  const navRef = useRef(null);
  useEffect(() => {
    if (typeof window === 'undefined' || window.innerWidth > 719) return;
    const activeBtn = navRef.current?.querySelector('button[aria-current="page"]');
    activeBtn?.scrollIntoView({ behavior: 'auto', inline: 'center', block: 'nearest' });
  }, [section]);

  return <div className="preferences control-center-shell">
    <header className="preferences-command-bar">
      <div className="preferences-brand">
        <span className="preferences-brand-icon"><Icon name="appearance" /></span>
        <h1>偏好设置</h1>
        <span className="preferences-engine-pill">v{data.appVersion || '0.7.7'} · {activeAgentLabel}</span>
      </div>
      <button className="quiet icon-label" onClick={close}><Icon name="back" />返回工作区</button>
    </header>

    <div className="preferences-scroll" ref={scrollRef}>
      <div className="preferences-layout">
        <nav ref={navRef} aria-label="设置分类" className="preferences-nav">
          <label className="preferences-nav-search">
            <span className="visually-hidden">筛选设置分类</span>
            <Icon name="search" />
            <input type="search" value={navQuery} maxLength={40} placeholder="筛选设置"
              onChange={event => setNavQuery(event.target.value)} />
          </label>
          {navGroups.map(group => {
            const items = group.items.filter(([, label]) => !navTerm || label.toLowerCase().includes(navTerm));
            if (!items.length) return null;
            return <div className="preferences-nav-group" key={group.label}>
              <span className="paper-side-section-label">{group.label}</span>
              {items.map(([id, label, icon]) => <button key={id} type="button" className="quiet icon-label"
                aria-current={section === id ? 'page' : undefined}
                onClick={() => onSection(id)}>
                <Icon name={icon} />{label}
              </button>)}
            </div>;
          })}
          {navTerm && !navGroups.some(group => group.items.some(([, label]) => label.toLowerCase().includes(navTerm))) &&
            <p className="muted preferences-nav-empty">无匹配</p>}
        </nav>

        <div className="preferences-content" key={section}>
          {section === 'appearance' ? <AppearanceSettings appearance={appearance} />
            : section === 'general' ? <GeneralSettings data={data} reload={reload} onLockWorkspace={onLockWorkspace} />
            : section === 'research' ? <ResearchProfileSettings drafts={researchDrafts} setDrafts={setResearchDrafts} openIdea={openIdea} />
            : section === 'tools' ? <ResearchTools onUse={onUseSource} />
            : section === 'skills' ? <SkillSettings draft={skillDraft} setDraft={setSkillDraft} provider={data.provider}
                onScopeChange={next => onSection(next === 'studio' ? 'studio-skills' : 'skills')} />
            : section === 'studio-skills' ? <SkillSettings draft={skillDraft} setDraft={setSkillDraft}
                provider={data.provider} initialScope="studio"
                onScopeChange={next => onSection(next === 'studio' ? 'studio-skills' : 'skills')} />
            : section === 'automation' ? <AutomationSettings />
            : <ProviderSettingsWorkbench data={data} reload={reload} />}
        </div>
      </div>
    </div>
  </div>;
}
