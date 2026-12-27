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
    <p className="muted">当前客户端版本：v{data.appVersion || '0.7.7'} · 支持应用内直接下载并安装更新</p>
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

function DesktopLanSyncSection() {
  const [st, setSt] = useState(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    let live = true;
    void api.getLanSyncStatus?.().then(res => { if (live && res) setSt(res); }).catch(() => {});
    return () => { live = false; };
  }, []);

  async function toggle() {
    setBusy(true);
    setError('');
    try {
      const next = st?.running ? await api.stopLanSync?.() : await api.startLanSync?.();
      if (next) setSt(next);
      notify.success(next?.running ? '局域网互通服务已开启，可在手机端输入配对码同步' : '局域网互通服务已关闭');
    } catch (err) {
      const msg = errorText(err);
      setError(msg);
      notify.error(msg);
    } finally {
      setBusy(false);
    }
  }

  async function rotate() {
    setBusy(true);
    try {
      const next = await api.rotateLanSyncPin?.();
      if (next) setSt(next);
      notify.info('已刷新 6 位配对码');
    } catch (err) {
      setError(errorText(err));
    } finally {
      setBusy(false);
    }
  }

  async function copyPairCode() {
    if (!st?.pairCode) return;
    try {
      await navigator.clipboard.writeText(st.pairCode);
      notify.success('已复制局域网配对码，在手机端粘贴即可同步');
    } catch {
      notify.error('复制失败，请手动抄录配对码');
    }
  }

  return <section className="preference-group">
    <h3>局域网互通（电脑 ↔ 手机 / 平板）</h3>
    <p className="muted">同 Wi-Fi 下无需云端或账号，按需开启本地 HTTP 配对通道，支持灵感、笔记与文献双向增量合并。</p>
    <div className="inline-actions">
      <button type="button" className={st?.running ? 'quiet icon-label' : 'primary icon-label'} disabled={busy} onClick={() => void toggle()}>
        <Icon name={st?.running ? 'close' : 'refresh'} />
        {busy ? '处理中…' : st?.running ? '停止局域网服务' : '开启局域网同步'}
      </button>
      {st?.running && (
        <>
          <button type="button" className="quiet icon-label" disabled={busy} onClick={() => void copyPairCode()}>
            <Icon name="copy" />复制配对码
          </button>
          <button type="button" className="quiet" disabled={busy} onClick={() => void rotate()}>刷新 PIN</button>
        </>
      )}
    </div>
    {st?.running && (
      <div className="settings-data-path" role="status" style={{ display: 'flex', alignItems: 'center', gap: 16, flexWrap: 'wrap' }}>
        {st.qrSvg && (
          <div
            aria-label="手机或平板扫码配对二维码"
            style={{ width: 148, height: 148, padding: 6, background: '#fff', borderRadius: 10, border: '1px solid var(--line)', flex: '0 0 auto' }}
            dangerouslySetInnerHTML={{ __html: st.qrSvg }}
          />
        )}
        <div style={{ flex: '1 1 220px', minWidth: 0, display: 'grid', gap: 4 }}>
          <div><strong>手机 / 平板相机扫码即可一键配对与互传</strong></div>
          <div><strong>局域网地址</strong>：{st.url}</div>
          <div><strong>6 位配对码（PIN）</strong>：{st.pin}</div>
          <div><strong>一键配对串</strong>：<code>{st.pairCode}</code></div>
          {st.lastSyncAt && <div className="muted">最近同步：{new Date(st.lastSyncAt).toLocaleString()} {st.lastPeer ? `(${st.lastPeer})` : ''}</div>}
        </div>
      </div>
    )}
    {error && <p className="error" role="alert">{error}</p>}
  </section>;
}

function GeneralSettings({ data, reload, onLockWorkspace }) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');

  return <>
    <div className="preference-section-intro">
      <h2>全局与存储</h2>
    </div>

    <section className="preference-group">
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
    </section>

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

    <section className="preference-group">
      <h3>关闭窗口</h3>
      <p className="muted">系统托盘</p>
    </section>

    <ReleaseSettings data={data} />

    <DesktopLanSyncSection />

    {data.dataFolder && <section className="preference-group">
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
  const activeAgentLabel = data.entries.find(e => e.id === data.provider)?.label || '纯本地模式';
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
