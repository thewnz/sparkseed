import { errorText } from './ui-utils.mjs';
import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { warmPageCache } from './page-cache.mjs';
import { PageSkeleton } from './ui/page-skeleton.jsx';
import { Icon } from './icons.jsx';
import { ResearchProfileSettings, warmResearchProfile } from './research-profile.jsx';
import { ResearchTools } from './research-tools.jsx';
import { SkillSettings } from './skill-settings.jsx';
import { AutomationSettings } from './automation-settings.jsx';
import { defaultOpenings, defaultTypeface, fontSizes, typefaces } from './mobile/appearance.mjs';
import { ProviderSettingsWorkbench } from './ui/provider-settings.jsx';
import { ConfirmButton, SettingsGroup, SettingsIntro, SettingsRow, SettingsToggle, useNavIndicator } from './ui/settings-kit.jsx';
import { MobileLanSyncSection } from './ui/lan-sync-section.jsx';
import { ReleaseSettings } from './ui/release-settings.jsx';
import { AccountSettings } from './ui/account-settings.jsx';
import { UsageStatsSettings } from './ui/usage-stats.jsx';
import { MotionSwitch } from './ui/motion-switch.jsx';
import { notify } from './ui/toast.jsx';
import { filterMobileAgentEntries, isMobileRuntime } from './platform.mjs';
import './preferences.css';

const api = window.recorder;
const FALLBACK_VERSION = '0.10.0';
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
  studio: ['现代无衬线', 'Geist · Noto Sans SC'],
  system: ['系统字体', '跟随操作系统'],
  serif: ['学术衬线', 'Noto Serif SC'],
};

const navGroups = [
  {
    label: '个人',
    items: [
      ['account', '账户', 'account', '登录 注册 邮箱 验证码 注销 使用量 流量 隐私 退出'],
    ],
  },
  {
    label: '界面与系统',
    items: [
      ['appearance', '外观与排版', 'appearance', '主题 配色 颜色 强调色 字体 字号 字重 玻璃 材质 语录 开场'],
      ['general', '通用与数据', 'system', '热键 快捷键 通知 初查 同步 局域网 云端互联 更新 版本 存储 目录 备份 统计 隐私'],
    ],
  },
  {
    label: '模型与自动化',
    items: [
      ['agents', '模型选择', 'agent', '模型选择 agent 接入 api key cli 服务 密钥'],
      ['automation', '自动化规则', 'bolt', '自动 摘要 自测 任务'],
    ],
  },
  {
    label: '研究扩展',
    items: [
      ['research', '研究记忆', 'memory', '准则 背景 记忆 画像'],
      ['tools', '外部检索源', 'search', 'github scholar 网页 mcp 搜索'],
      ['skills', '科研技能', 'skill', 'skill 技能'],
      ['studio-skills', '制图技能', 'layers', '绘图 图表 技能'],
    ],
  },
];
const navItems = navGroups.flatMap(group => group.items);
const matchesNav = (item, term) => !term || `${item[1]} ${item[3]}`.toLowerCase().includes(term);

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

  if (!appearance) return <PageSkeleton variant="settings" label="正在准备外观设置" rows={3} />;

  const openings = Array.isArray(appearance.openings) ? appearance.openings : defaultOpenings;
  const isDefaultOpenings = openings.length === defaultOpenings.length && openings.every((item, idx) => item === defaultOpenings[idx]);
  const customType = appearance.typeface !== defaultTypeface || appearance.fontSize !== 14 || appearance.bold;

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
    <SettingsIntro title="外观与排版" description="调整界面主题、强调色与阅读字体，修改即时生效。" />

    <SettingsGroup title="主题与配色" disabled={busy}>
      <div className="theme-grid" role="radiogroup" aria-label="视觉主题">
        {themes.map(([id, name]) => <label key={id} className="theme-choice" data-active={appearance.mode === id || undefined}>
          <input className="visually-hidden" type="radio" name="theme" checked={appearance.mode === id}
            onChange={() => void change({ mode: id })} />
          <span className="theme-sample" data-sample={id} aria-hidden="true"><i /><b /><em /></span>
          <span className="theme-choice-label">{name}<span className="settings-check" aria-hidden="true"><Icon name="check" /></span></span>
        </label>)}
      </div>

      {appearance.mode === 'system' && <div className="settings-reveal">
        <SettingsRow as="label" title="浅色模式时使用">
          <select value={appearance.light} onChange={event => void change({ light: event.target.value })}>
            <option value="light">清透浅色</option>
            <option value="paper">温润纸张</option>
          </select>
        </SettingsRow>
        <SettingsRow as="label" title="深色模式时使用">
          <select value={appearance.dark} onChange={event => void change({ dark: event.target.value })}>
            <option value="graphite">深空石墨</option>
            <option value="black">极夜纯黑</option>
          </select>
        </SettingsRow>
      </div>}

      <SettingsRow title="强调色" description={accents.find(([id]) => id === appearance.accent)?.[1]} className="settings-row-wrap">
        <span className="accent-grid" role="radiogroup" aria-label="强调色">
          {accents.map(([id, name]) => <label key={id} className="accent-choice" data-swatch={id} title={name}
            data-active={appearance.accent === id || undefined}>
            <input className="visually-hidden" type="radio" name="accent" aria-label={name} checked={appearance.accent === id}
              onChange={() => void change({ accent: id })} />
            <span className="swatch" aria-hidden="true"><Icon name="check" /></span>
          </label>)}
        </span>
      </SettingsRow>

      <SettingsToggle title="玻璃材质" description="浮层与侧栏使用半透明模糊效果" checked={appearance.glass !== false}
        onChange={glass => void change({ glass })} />
    </SettingsGroup>

    <SettingsGroup title="字体与字号" disabled={busy} action={customType &&
      <button type="button" className="quiet icon-label" onClick={() => void change({ typeface: defaultTypeface, fontSize: 14, bold: false })}>
        <Icon name="rewind" />恢复默认
      </button>}>
      <div className="typeface-grid" role="radiogroup" aria-label="正文字体">
        {typefaces.map(id => <label key={id} className="typeface-choice" data-face={id} data-active={appearance.typeface === id || undefined}>
          <input className="visually-hidden" type="radio" name="typeface" checked={appearance.typeface === id}
            onChange={() => void change({ typeface: id })} />
          <span className="typeface-sample" aria-hidden="true">研 Aa</span>
          <strong>{fontLabels[id][0]}</strong>
          <small>{fontLabels[id][1]}{id === defaultTypeface ? ' · 默认' : ''}</small>
        </label>)}
      </div>
      <SettingsRow title="基准字号" description="界面与正文的整体大小" className="settings-row-wrap">
        <MotionSwitch className="segmented-pills settings-size-switch" role="group" aria-label="基准字号">
          {fontSizes.map(size => <button key={size} type="button" aria-pressed={appearance.fontSize === size}
            onClick={() => void change({ fontSize: size })}>{size}</button>)}
        </MotionSwitch>
      </SettingsRow>
      <SettingsToggle title="增强正文字重" description="让正文笔画更清晰" checked={appearance.bold}
        onChange={bold => void change({ bold })} />
      <div className="typography-preview" aria-label="字体预览">
        <strong>从一个问题开始</strong>
        <p>记录灵感、阅读文献并整理证据。Observation 0123 · Hypothesis</p>
      </div>
    </SettingsGroup>

    <SettingsGroup title="开场语录" description="显示在新建思辨页顶部，最多 20 条。清空后显示“新建思辨”。" disabled={busy}
      action={<span className="settings-value">{openings.length} / 20</span>}>
      <div className="openings-add-row">
        <input
          type="text"
          maxLength={90}
          value={newOpening}
          disabled={busy || openings.length >= 20}
          placeholder={openings.length >= 20 ? '已达到 20 条上限' : '输入新的开场语录'}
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
          添加
        </button>
      </div>
      {openings.length > 0 ? <ul className="openings-list">
        {openings.map((quote, idx) => (
          <li key={quote} className="openings-row">
            <span>{quote}</span>
            <button
              type="button"
              className="settings-ghost-icon"
              aria-label={`删除语录：${quote}`}
              title="删除"
              disabled={busy}
              onClick={() => void change({ openings: openings.filter((_, i) => i !== idx) }, '已删除开场语录')}
            >
              <Icon name="trash" />
            </button>
          </li>
        ))}
      </ul> : <p className="settings-empty">暂无开场语录</p>}
      <div className="inline-actions settings-foot">
        <button type="button" className="quiet" disabled={busy || isDefaultOpenings}
          onClick={() => void change({ openings: defaultOpenings }, '已恢复默认语录')}>
          恢复默认
        </button>
        {openings.length > 0 && <ConfirmButton disabled={busy} confirmLabel="确认清空"
          onConfirm={() => void change({ openings: [] }, '已清空开场语录')}>
          清空全部
        </ConfirmButton>}
      </div>
    </SettingsGroup>

    {error && <p className="error" role="alert">{error}</p>}
  </>;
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

  return <SettingsGroup title="本地备份" description="数据保存在本机应用存储中，可导出为 JSON 文件迁移。">
    <SettingsToggle title="导出时包含 API Key" description="包含密钥的备份请妥善保管" checked={includeKeys} disabled={busy} onChange={setIncludeKeys} />
    <div className="inline-actions settings-foot">
      <button type="button" className="quiet icon-label" disabled={busy} onClick={() => void handleExport()}>
        <Icon name="export" />导出备份
      </button>
      <button type="button" className="quiet icon-label" disabled={busy} onClick={() => fileRef.current?.click()}>
        <Icon name="import" />导入备份
      </button>
      <input ref={fileRef} type="file" accept="application/json,.json" hidden onChange={e => void handleImport(e)} />
    </div>
  </SettingsGroup>;
}

function GeneralSettings({ data, reload, onAccount }) {
  const mobile = isMobileRuntime();
  const [busy, setBusy] = useState('');
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');

  async function run(key, task, success) {
    setBusy(key);
    setError('');
    try {
      await task();
      await reload();
      notify.success(success);
    } catch (err) {
      const msg = errorText(err);
      setError(msg);
      notify.error(msg);
    } finally { setBusy(''); }
  }

  return <>
    <SettingsIntro title="通用与数据" description="管理记录方式、通知、跨端同步与本地数据。" />

    <SettingsGroup title="记录与通知">
      {!mobile && <SettingsRow as="label" title="快速记录热键" description={data.voiceShortcut ? `语音记录：${data.voiceShortcut}` : '在任意应用中唤起快速记录'}>
        <select value={data.shortcutChoice} disabled={Boolean(busy)}
          onChange={event => { const value = event.target.value; void run('shortcut', () => api.setShortcut(value), '快速记录热键已更新'); }}>
          {Object.entries(data.shortcuts).map(([id, label]) => <option value={id} key={id}>{label}</option>)}
        </select>
      </SettingsRow>}
      {!mobile && !data.shortcut && <p className="error" role="alert">当前快捷键被其他软件占用，请切换另一组组合键。</p>}
      <SettingsToggle title="新记录后自动初查" description="保存灵感后在后台检索相关工作" checked={data.automaticResearch} disabled={Boolean(busy)}
        onChange={checked => void run('research', () => api.setAutomaticResearch(checked), checked ? '已开启新记录后自动初查' : '已关闭新记录后自动初查')} />
      <SettingsToggle title="研究通知" description="后台任务完成或需要确认时提醒你" checked={data.researchNotifications !== false} disabled={Boolean(busy)}
        onChange={checked => void run('notify', () => api.setResearchNotifications(checked), checked ? '已开启研究通知' : '已关闭研究通知')} />
      <SettingsRow title="测试通知" description={notice || '确认系统通知可以正常弹出'}>
        <button type="button" className="quiet" disabled={Boolean(busy)} onClick={async () => {
          setBusy('test');
          setError('');
          setNotice('');
          try {
            await api.testNotification();
            setNotice('测试通知已发出。若未弹出，请检查系统勿扰设置。');
            notify.success('测试通知已发出');
          } catch (err) {
            const msg = errorText(err);
            setError(msg);
            notify.error(msg);
          } finally { setBusy(''); }
        }}>{busy === 'test' ? '正在发送…' : '发送'}</button>
      </SettingsRow>
    </SettingsGroup>

    {mobile && <MobileLanSyncSection reload={reload} onAccount={onAccount} />}
    {mobile && <MobileBackupSection reload={reload} />}

    {!mobile && data.dataFolder && <SettingsGroup title="本地数据">
      <SettingsRow title="数据目录" description={<code className="settings-path">{data.dataFolder}</code>} className="settings-row-wrap">
        <button type="button" className="quiet icon-label" onClick={() => void api.openDataFolder().catch(err => {
          const msg = errorText(err);
          setError(msg);
          notify.error(msg);
        })}>
          <Icon name="external" />打开目录
        </button>
      </SettingsRow>
      <SettingsRow title="关闭窗口" description="应用会继续在系统托盘运行，可随时用热键唤起" />
    </SettingsGroup>}

    <UsageStatsSettings />
    <ReleaseSettings data={data} />
    {error && <p className="error" role="alert">{error}</p>}
  </>;
}

export function warmPage() {
  return Promise.all([
    warmPageCache('automation', () => api.getAutomation()),
    warmPageCache('skills', () => api.listSkills()),
    warmPageCache('sources', () => api.listSources()),
    warmPageCache('lan-sync', () => api.getLanSyncConfig?.()),
    warmResearchProfile(),
  ]);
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
}) {
  const mobile = isMobileRuntime();
  const activeAgentLabel = (mobile ? filterMobileAgentEntries(data.entries) : data.entries)
    .find(e => e.id === data.provider)?.label || (mobile ? 'API Key 未配置' : '纯本地模式');
  const scrollRef = useRef(null);
  const [navQuery, setNavQuery] = useState('');
  const navTerm = navQuery.trim().toLowerCase();
  const visible = navItems.filter(item => matchesNav(item, navTerm));
  const activeId = navItems.some(item => item[0] === section) ? section : 'agents';

  useLayoutEffect(() => {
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

  const [navRef, indicatorRef] = useNavIndicator(`${activeId}:${navTerm}`);

  function moveFocus(event) {
    const keys = { ArrowDown: 1, ArrowRight: 1, ArrowUp: -1, ArrowLeft: -1 };
    const step = keys[event.key];
    if (!step || event.target.tagName !== 'BUTTON') return;
    const buttons = [...navRef.current.querySelectorAll('.preferences-nav-item')];
    const index = buttons.indexOf(event.target);
    if (index < 0) return;
    event.preventDefault();
    buttons[(index + step + buttons.length) % buttons.length].focus();
  }

  return <div className="preferences control-center-shell">
    <header className="preferences-command-bar">
      <div className="preferences-brand">
        <span className="preferences-brand-icon"><Icon name="preferences" /></span>
        <h1>偏好设置</h1>
        <button type="button" className="preferences-engine-pill" title="管理模型选择" onClick={() => onSection('agents')}>
          <i aria-hidden="true" data-on={data.provider ? 'true' : undefined} />{activeAgentLabel}
        </button>
      </div>
      <button type="button" className="quiet icon-label preferences-close" onClick={close} aria-label="返回工作区">
        <Icon name="back" /><span>返回工作区</span>
      </button>
    </header>

    <div className="preferences-scroll" ref={scrollRef}>
      <div className="preferences-layout">
        <nav ref={navRef} aria-label="设置分类" className="preferences-nav" onKeyDown={moveFocus}>
          <span ref={indicatorRef} className="preferences-nav-indicator" aria-hidden="true" />
          <label className="preferences-nav-search">
            <span className="visually-hidden">搜索设置</span>
            <Icon name="search" />
            <input type="search" value={navQuery} maxLength={40} placeholder="搜索设置"
              onChange={event => setNavQuery(event.target.value)}
              onKeyDown={event => {
                if (event.key === 'Enter' && visible[0]) { onSection(visible[0][0]); setNavQuery(''); }
                if (event.key === 'Escape') { event.preventDefault(); setNavQuery(''); event.currentTarget.blur(); }
              }} />
          </label>
          {navGroups.map(group => {
            const items = group.items.filter(item => matchesNav(item, navTerm));
            if (!items.length) return null;
            return <div className="preferences-nav-group" key={group.label}>
              <span className="preferences-nav-label">{group.label}</span>
              {items.map(([id, label, icon]) => <button key={id} type="button" className="preferences-nav-item"
                aria-current={activeId === id ? 'page' : undefined}
                onClick={() => onSection(id)}>
                <Icon name={icon} /><span>{label}</span>
              </button>)}
            </div>;
          })}
          {navTerm && !visible.length && <p className="muted preferences-nav-empty">没有找到相关设置</p>}
          <p className="preferences-nav-version">Sparkseed v{data.appVersion || FALLBACK_VERSION}</p>
        </nav>

        <div className="preferences-content" key={activeId} data-section={activeId}>
          {activeId === 'account' ? <AccountSettings onSync={() => onSection('general')} />
            : activeId === 'appearance' ? <AppearanceSettings appearance={appearance} />
            : activeId === 'general' ? <GeneralSettings data={data} reload={reload} onAccount={() => onSection('account')} />
            : activeId === 'research' ? <ResearchProfileSettings drafts={researchDrafts} setDrafts={setResearchDrafts} openIdea={openIdea} />
            : activeId === 'tools' ? <ResearchTools onUse={onUseSource} />
            : activeId === 'skills' ? <SkillSettings draft={skillDraft} setDraft={setSkillDraft} provider={data.provider}
                onScopeChange={next => onSection(next === 'studio' ? 'studio-skills' : 'skills')} />
            : activeId === 'studio-skills' ? <SkillSettings draft={skillDraft} setDraft={setSkillDraft}
                provider={data.provider} initialScope="studio"
                onScopeChange={next => onSection(next === 'studio' ? 'studio-skills' : 'skills')} />
            : activeId === 'automation' ? <AutomationSettings />
            : <ProviderSettingsWorkbench data={data} reload={reload} />}
        </div>
      </div>
    </div>
  </div>;
}
