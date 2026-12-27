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

const customTemplates = {
  custom: [
    { label: 'Ollama 本地', base: 'http://127.0.0.1:11434/v1', model: 'qwen2.5:14b', protocol: 'openai' },
    { label: 'LM Studio', base: 'http://127.0.0.1:1234/v1', model: 'local-model', protocol: 'openai' },
    { label: 'vLLM 本地', base: 'http://127.0.0.1:8000/v1', model: 'Qwen/Qwen2.5-7B-Instruct', protocol: 'openai' },
    { label: 'SiliconFlow', base: 'https://api.siliconflow.cn/v1', model: 'deepseek-ai/DeepSeek-V3', protocol: 'openai' },
    { label: 'OpenRouter', base: 'https://openrouter.ai/api/v1', model: 'openai/gpt-4o', protocol: 'openai' },
    { label: 'Kimi / Moonshot', base: 'https://api.moonshot.cn/v1', model: 'moonshot-v1-8k', protocol: 'openai' },
    { label: 'OneAPI / 聚合网关', base: 'https://api.example.com/v1', model: 'gpt-4o', protocol: 'openai' },
  ],
  'custom-anthropic': [
    { label: 'DeepSeek Anthropic', base: 'https://api.deepseek.com/anthropic', model: 'deepseek-chat', protocol: 'anthropic' },
    { label: '智谱 GLM Anthropic', base: 'https://open.bigmodel.cn/api/anthropic', model: 'glm-4-plus', protocol: 'anthropic' },
    { label: 'MiniMax Anthropic', base: 'https://api.minimaxi.com/anthropic', model: 'MiniMax-Text-01', protocol: 'anthropic' },
  ],
};

function ApiKeyField({ value, disabled, placeholder, autoFocus, onChange }) {
  const [revealed, setRevealed] = useState(false);

  async function handlePaste() {
    try {
      const text = (await api.readClipboard?.()) || '';
      const trimmed = String(text).trim();
      if (!trimmed) {
        notify.info('剪贴板为空，请先复制 API Key 或直接长按粘贴');
        return;
      }
      onChange(trimmed);
      notify.success('已从剪贴板粘贴 API Key');
    } catch {
      notify.info('请直接长按输入框粘贴 API Key');
    }
  }

  return <label>API Key
    <div className="api-key-input-row">
      <input
        type={revealed ? 'text' : 'password'}
        autoComplete="off"
        autoCapitalize="none"
        autoCorrect="off"
        spellCheck={false}
        inputMode="text"
        disabled={disabled}
        autoFocus={autoFocus}
        placeholder={placeholder}
        value={value}
        onChange={event => onChange(event.target.value)}
      />
      <button type="button" className="quiet api-key-aux-btn" disabled={disabled}
        onClick={() => setRevealed(v => !v)} aria-pressed={revealed}>
        {revealed ? '隐藏' : '显示'}
      </button>
      <button type="button" className="quiet api-key-aux-btn" disabled={disabled}
        onClick={() => void handlePaste()}>
        粘贴
      </button>
    </div>
  </label>;
}

function NewCustomApiForm({ save, close, autoDefault = false }) {
  const mobile = isMobileRuntime();
  const formRef = useRef(null);
  const [form, setForm] = useState({ label: '', protocol: 'openai', base: '', model: '', key: '' });
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  useEffect(() => {
    if (mobile) formRef.current?.scrollIntoView({ behavior: 'smooth', block: 'center' });
  }, [mobile]);
  const field = key => ({ value: form[key], onChange: event => setForm(prev => ({ ...prev, [key]: event.target.value })) });
  return <form ref={formRef} className="api-form" onSubmit={async event => {
    event.preventDefault();
    setBusy(true);
    setError('');
    try {
      const nextSettings = await api.addCustomApi(form);
      if (autoDefault && nextSettings?.entries?.length) {
        const added = nextSettings.entries.find(item => item.custom && item.label === form.label.trim() && item.ready)
          || nextSettings.entries.find(item => item.custom && item.ready);
        if (added) await api.setDefaultAgent(added.id);
      }
      notify.success(`已添加 ${form.label.trim() || '自定义服务'}`);
      await save();
    } catch (err) {
      const msg = errorText(err);
      setError(msg);
      notify.error(msg || '添加失败');
    } finally { setBusy(false); }
  }}>
    <h3>添加自定义模型服务</h3>
    <p className="muted">兼容服务</p>
    <div className="api-chips" aria-label="快捷服务模板">
      {customTemplates.custom.map(item => <button key={item.label} type="button" className="api-chip"
        onClick={() => setForm(prev => ({ ...prev, label: prev.label || item.label, base: item.base, model: item.model, protocol: item.protocol }))}>
        {item.label}
      </button>)}
    </div>
    <label>服务名称<input required maxLength={60} autoFocus={!mobile} placeholder="服务名称" {...field('label')} /></label>
    <label>接口协议
      <select {...field('protocol')}>
        <option value="openai">OpenAI 兼容（/chat/completions）</option>
        <option value="anthropic">Anthropic 兼容（/messages）</option>
      </select>
    </label>
    <label>API Base URL<input type="url" required autoCapitalize="none" autoCorrect="off" spellCheck={false}
      placeholder="https://api.example.com/v1" {...field('base')} /></label>
    <label>默认模型 ID<input required autoCapitalize="none" autoCorrect="off" spellCheck={false}
      placeholder="模型 ID" {...field('model')} /></label>
    <ApiKeyField
      value={form.key}
      disabled={busy}
      placeholder="输入或粘贴 API Key"
      onChange={val => setForm(prev => ({ ...prev, key: val }))}
    />
    {error && <p className="error" role="alert">{error}</p>}
    <div className="actions">
      <button type="button" className="quiet" disabled={busy} onClick={close}>取消</button>
      <button type="submit" className="primary" disabled={busy}>{busy ? '正在添加…' : '添加并保存'}</button>
    </div>
  </form>;
}

function ApiForm({ entry, save, close, onRemoveCustom, autoDefault = false }) {
  const mobile = isMobileRuntime();
  const formRef = useRef(null);
  const [form, setForm] = useState({
    label: entry.label,
    protocol: entry.protocol || 'openai',
    base: entry.base,
    model: entry.model,
    key: '',
    clearKey: false,
  });
  const [busy, setBusy] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [error, setError] = useState('');
  useEffect(() => {
    if (mobile) formRef.current?.scrollIntoView({ behavior: 'smooth', block: 'center' });
  }, [mobile, entry.id]);
  useEffect(() => {
    if (!confirmDelete) return undefined;
    function cancel(event) {
      if (event.key === 'Escape') setConfirmDelete(false);
    }
    window.addEventListener('keydown', cancel);
    return () => window.removeEventListener('keydown', cancel);
  }, [confirmDelete]);
  const templates = customTemplates[entry.id] || (entry.custom ? customTemplates.custom : []);
  function field(key) {
    return { value: form[key], onChange: event => setForm(previous => ({ ...previous, [key]: event.target.value })) };
  }
  return <form ref={formRef} className="api-form" onSubmit={async event => {
    event.preventDefault();
    setBusy(true);
    setError('');
    try {
      const nextSettings = await api.configureApi(entry.id, form);
      const savedEntry = nextSettings?.entries?.find(item => item.id === entry.id);
      if (autoDefault && savedEntry?.ready) {
        await api.setDefaultAgent(entry.id);
        notify.success(`已保存并设为默认：${entry.label}`);
      } else {
        notify.success(`已保存 ${entry.label} 连接`);
      }
      await save();
    } catch (err) {
      const msg = errorText(err);
      setError(msg);
      notify.error(msg || '保存失败');
    } finally { setBusy(false); }
  }}>
    <h3>配置 {entry.label}</h3>
    {entry.campus
      ? <div className="campus-network-hint" role="note">
          <Icon name="shield" />
          <p>{entry.hint || '需连接校园网或校园 VPN。'}</p>
        </div>
      : entry.preset
        ? <p className="muted">预置接口</p>
        : <p className="muted">{(entry.protocol === 'anthropic' || entry.id === 'custom-anthropic') ? 'Anthropic' : 'OpenAI'} 兼容地址</p>}
    {entry.custom && <>
      <label>服务名称<input required maxLength={60} {...field('label')} /></label>
      <label>接口协议
        <select {...field('protocol')}>
          <option value="openai">OpenAI 兼容（/chat/completions）</option>
          <option value="anthropic">Anthropic 兼容（/messages）</option>
        </select>
      </label>
    </>}
    {templates.length > 0 && <div className="api-chips" aria-label="常用地址模板">
      {templates.map(item => <button key={item.label} type="button" className="api-chip"
        onClick={() => setForm(previous => ({ ...previous, base: item.base, model: item.model }))}>
        {item.label}
      </button>)}
    </div>}
    <label>API Base URL<input type="url" autoFocus={!mobile && !entry.base} required
      autoCapitalize="none" autoCorrect="off" spellCheck={false}
      placeholder={entry.placeholderBase || 'https://api.example.com/v1'} {...field('base')} /></label>
    <label>默认模型 ID<input required autoCapitalize="none" autoCorrect="off" spellCheck={false}
      placeholder={entry.placeholderModel || '模型 ID'} {...field('model')} /></label>
    <ApiKeyField
      value={form.key}
      disabled={form.clearKey || busy}
      autoFocus={!mobile && Boolean(entry.base) && !entry.hasKey}
      placeholder={entry.hasKey ? '已保存（留空保留原密钥）' : '输入或粘贴 API Key'}
      onChange={val => setForm(previous => ({ ...previous, key: val }))}
    />
    {entry.hasKey && <label className="choice"><input type="checkbox" checked={form.clearKey}
      onChange={event => setForm({ ...form, clearKey: event.target.checked, key: '' })} />移除已保存的 API Key</label>}
    {error && <p className="error" role="alert">{error}</p>}
    <div className="actions">
      {entry.custom && onRemoveCustom && (
        <button type="button" className={confirmDelete ? 'quiet error' : 'quiet'} disabled={busy}
          onClick={async () => {
            if (!confirmDelete) { setConfirmDelete(true); return; }
            setBusy(true);
            setError('');
            try { await onRemoveCustom(entry.id); }
            catch (err) { setError(errorText(err)); setConfirmDelete(false); setBusy(false); }
          }}>
          {confirmDelete ? '确认删除该服务' : '删除服务'}
        </button>
      )}
      <button type="button" className="quiet" disabled={busy} onClick={close}>取消</button>
      <button className="primary" type="submit" disabled={busy}>{busy ? '正在保存…' : '保存连接'}</button>
    </div>
  </form>;
}

const modelPresets = [
  'gpt-4o', 'gpt-4o-mini', 'gpt-4.1', 'gpt-4.1-mini',
  'claude-sonnet-4-5', 'claude-opus-4-1', 'claude-haiku-4-5',
  'gemini-2.0-flash', 'gemini-2.5-pro', 'grok-3-mini', 'mistral-large-latest',
  'deepseek-chat', 'deepseek-reasoner', 'qwen-plus', 'qwen-max',
  'glm-4-plus', 'moonshot-v1-8k', 'doubao-pro-32k', 'MiniMax-Text-01',
];

function ApiModelForm({ entry, save, close }) {
  const [model, setModel] = useState(entry.model);
  const [models, setModels] = useState([]);
  const [recommended, setRecommended] = useState('');
  const [busy, setBusy] = useState(false);
  const [loading, setLoading] = useState(() => !entry.campus);
  const [error, setError] = useState('');
  const [reloadKey, setReloadKey] = useState(0);

  useEffect(() => {
    if (entry.campus && reloadKey === 0) return;
    let active = true;
    setLoading(true);
    setError('');
    void api.listApiModels(entry.id).then(result => {
      if (!active) return;
      const list = Array.isArray(result) ? result : result?.models || [];
      const top = Array.isArray(result) ? '' : result?.recommended || '';
      setModels([...new Set(list)]);
      setRecommended(top);
      setModel(current => current && current.trim() ? current : top);
    }, () => { if (active) setError(entry.campus ? '校园网未连通或接口未返回列表，请直接输入模型 ID。' : '无法在线拉取模型列表，可直接输入模型 ID。'); })
      .finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, [entry.id, entry.campus, reloadKey]);

  const choices = models.length ? models : modelPresets;

  return <form className="api-form cli-model-form" onSubmit={async event => {
    event.preventDefault();
    setBusy(true);
    setError('');
    try {
      await api.configureApi(entry.id, { base: entry.base, model, key: '', clearKey: false });
      await save();
    } catch (err) { setError(errorText(err)); }
    finally { setBusy(false); }
  }}>
    <h3>切换 {entry.label} 模型</h3>
    <div className="actions">
      <button type="button" className="quiet" disabled={busy || loading}
        onClick={() => setReloadKey(value => value + 1)}>
        <Icon name="refresh" />{loading ? '正在拉取模型列表…' : entry.campus ? '在校园网中拉取模型列表' : '刷新官方模型列表'}
      </button>
    </div>
    {recommended && <p className="muted">官方主推：{recommended}</p>}
    <label>可用模型
      <select value={choices.includes(model) ? model : ''} onChange={event => setModel(event.target.value)}>
        <option value="">{loading ? '正在读取模型…' : '从列表中选择'}</option>
        {choices.map(id => <option key={id} value={id}>{id === recommended ? id + '（官方主推）' : id}</option>)}
      </select>
    </label>
    <label>模型 ID
      <input autoFocus maxLength={240} value={model} onChange={event => setModel(event.target.value)}
        placeholder="模型 ID" />
    </label>
    {error && <p className="error" role="alert">{error}</p>}
    <div className="actions">
      <button type="button" className="quiet" disabled={busy} onClick={close}>取消</button>
      <button className="primary" disabled={busy || !model.trim()}>{busy ? '正在保存…' : '保存模型'}</button>
    </div>
  </form>;
}

function CliModelForm({ entry, save, close }) {
  const [model, setModel] = useState(entry.model || '');
  const [models, setModels] = useState([]);
  const [loading, setLoading] = useState(false);
  const [reloadKey, setReloadKey] = useState(0);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [hint, setHint] = useState('');

  useEffect(() => {
    let active = true;
    setLoading(true);
    setError('');
    setHint('');
    void api.listCliModels(entry.id, reloadKey > 0 ? { forceRefresh: true } : undefined).then(result => {
      if (!active) return;
      const list = [...new Set(Array.isArray(result) ? result : [])];
      setModels(list);
      setHint(list.length ? `已读取 ${list.length} 个可用模型` : '未检测到模型列表，可手动输入模型名');
    }, err => {
      if (active) setError(errorText(err) || '无法读取 CLI 模型列表，可手动输入模型名。');
    }).finally(() => {
      if (active) setLoading(false);
    });
    return () => { active = false; };
  }, [entry.id, reloadKey]);

  return <form className="api-form cli-model-form" onSubmit={async event => {
    event.preventDefault();
    setBusy(true);
    setError('');
    try { await api.configureCliModel(entry.id, model); await save(); }
    catch (err) { setError(errorText(err)); }
    finally { setBusy(false); }
  }}>
    <div className="cli-model-form-head">
      <h3>{entry.label} 模型配置</h3>
      <button type="button" className="quiet icon-label" disabled={loading || busy}
        onClick={() => setReloadKey(k => k + 1)}>
        <Icon name="refresh" />{loading ? '正在读取模型…' : '读取模型'}
      </button>
    </div>
    {hint && <p className="muted" role="status">{hint}</p>}
    {models.length > 0 && <>
      <label>已读取的可用模型
        <select value={models.includes(model) ? model : ''} onChange={event => setModel(event.target.value)}>
          <option value="">使用 CLI 默认模型</option>
          {models.map(id => <option key={id} value={id}>{id}</option>)}
        </select>
      </label>
      <div className="chip-filter-bar" role="group" aria-label="快速选择模型">
        {models.slice(0, 10).map(id => (
          <button key={id} type="button" className="filter-pill" aria-pressed={model === id}
            onClick={() => setModel(id)}>
            {id}
          </button>
        ))}
      </div>
    </>}
    <label>模型名或别名
      <input autoFocus maxLength={200} value={model} onChange={event => setModel(event.target.value)}
        placeholder="留空则使用 CLI 默认模型，或从上方选择" />
    </label>
    {error && <p className="error" role="alert">{error}</p>}
    <div className="actions">
      <button type="button" className="quiet" disabled={busy} onClick={close}>取消</button>
      <button className="primary" disabled={busy}>保存模型</button>
    </div>
  </form>;
}

function ConnectionCard({ entry, primary, local, pending, onTest, onStop, onDefault, onEdit, onModel }) {
  const available = local ? entry.installed : Boolean(entry.ready);
  const testing = pending || entry.test?.status === 'running';
  const status = testing ? '连接诊断中…' : !available ? local ? '未安装' : '未配置' :
    entry.test?.status === 'ready' ? '连接就绪' : entry.test?.status === 'failed' ? '部分检测未通过' :
      entry.test?.status === 'cancelled' ? '诊断已中止' : local ? '已安装 · 待诊断' : '已配置 · 待诊断';

  return <article className="connection-card" data-primary={primary || undefined}>
    <header>
      <span className="connection-icon"><Icon name={local ? 'agent' : 'connection'} /></span>
      {primary && <span className="default-tag">默认主引擎</span>}
    </header>
    <h3>{entry.label}</h3>
    <p className="connection-status" aria-live="polite" data-status={available ? entry.test?.status : undefined}>
      <span aria-hidden="true" />{status}
    </p>
    {entry.model && <p className="connection-model" title={entry.model}>{entry.model}</p>}
    {entry.test?.stages && <dl className="agent-diagnostic">
      {Object.entries({ availability: local ? '安装' : '配置', auth: local ? '登录' : '鉴权', generation: '实际生成', cancel: '中断响应' }).map(([key, label]) => {
        const stage = entry.test.stages[key];
        return <div key={key}>
          <dt>{label}</dt>
          <dd data-status={stage?.status}>{stage?.message ||
            ({ running: '检测中', passed: '通过', failed: '失败', cancelled: '已停止' }[stage?.status] || '待检')}</dd>
        </div>;
      })}
    </dl>}
    {entry.test?.message && !testing && <p role="status" className="connection-message">{entry.test.message}</p>}
    <footer>
      {local && !entry.installed && <span className="connection-message">未安装</span>}
      {!local && <button className="quiet" disabled={testing} onClick={onEdit}>{available ? '编辑' : '配置'}</button>}
      {!local && available && <button className="quiet" disabled={testing} onClick={onModel}>模型</button>}
      {local && available && <button className="quiet" disabled={testing} onClick={onEdit}>模型</button>}
      {available && (testing ? <button className="quiet" onClick={onStop}>停止</button> : <button className="quiet" onClick={onTest}>诊断测试</button>)}
      {available && !primary && <button className="primary" disabled={testing} onClick={onDefault}>设为默认</button>}
    </footer>
  </article>;
}

function AgentSettings({ data, reload }) {
  const [editing, setEditing] = useState('');
  const [addingCustom, setAddingCustom] = useState(false);
  const [modelEditing, setModelEditing] = useState('');
  const [pending, setPending] = useState({});
  const [error, setError] = useState('');
  const [refreshing, setRefreshing] = useState(false);
  const [switching, setSwitching] = useState(false);
  const [confirmRemoveId, setConfirmRemoveId] = useState('');
  const [removingId, setRemovingId] = useState('');
  useEffect(() => {
    if (!confirmRemoveId) return undefined;
    function cancel(event) {
      if (event.key === 'Escape') setConfirmRemoveId('');
    }
    window.addEventListener('keydown', cancel);
    return () => window.removeEventListener('keydown', cancel);
  }, [confirmRemoveId]);
  const mobile = isMobileRuntime();
  const visibleEntries = mobile ? filterMobileAgentEntries(data.entries) : data.entries;
  const entry = visibleEntries.find(item => item.id === editing);
  const modelEntry = visibleEntries.find(item => item.id === modelEditing);
  const isLocal = item => !item.api;
  const userCustomIds = visibleEntries.filter(item => item.custom).map(item => item.id);

  const apiGroups = [
    { label: '校园网接入', ids: ['ahau-tokenshark'] },
    { label: '主流大模型', ids: ['openai', 'anthropic', 'gemini', 'deepseek', 'qwen', 'zhipu'] },
    { label: '自定义与本地服务', ids: ['custom', 'custom-anthropic', ...userCustomIds] },
  ];

  const configuredApi = visibleEntries.filter(item => item.api && Boolean(item.ready));
  const statusText = item => pending[item.id] || item.test?.status === 'running' ? '测试中…'
    : item.test?.status === 'ready' ? '连接可用' : item.test?.status === 'failed' ? '部分未通过'
    : item.test?.status === 'cancelled' ? '测试已停止' : '已配置 · 待测试';

  useEffect(() => api.onAgentDiagnostic(() => { void reload().catch(err => setError(errorText(err))); }), [reload]);

  async function test(id) {
    setPending(previous => ({ ...previous, [id]: true }));
    setError('');
    try {
      const result = await api.testConnection(id);
      await reload();
      if (result?.status === 'ready') notify.success('API 连接与解析测试通过');
      else if (result?.status === 'failed') notify.error(result.message || '连接诊断未通过');
    } catch (err) {
      const msg = errorText(err);
      setError(msg);
      notify.error(msg || '诊断测试失败');
    } finally { setPending(previous => ({ ...previous, [id]: false })); }
  }

  async function choose(id) {
    if (switching) return;
    setSwitching(true);
    setError('');
    try {
      await api.setDefaultAgent(id);
      await reload();
      const targetLabel = data.entries.find(item => item.id === id)?.label || '本地记录';
      notify.success(`默认引擎已切换为 ${targetLabel}`);
    } catch (err) {
      const msg = errorText(err);
      setError(msg);
      notify.error(msg);
    } finally { setSwitching(false); }
  }

  return <>
    <div className="preference-title">
      <div>
        <h2>Agent 接入</h2>
        {mobile && <p className="muted mobile-api-only-note">手机端与平板端不支持本机 CLI，仅保留 API Key 接入与解析。</p>}
      </div>
      {!mobile && <button className="quiet icon-label" disabled={refreshing} onClick={async () => {
        setRefreshing(true);
        setError('');
        try { await reload(); } catch (err) { setError(errorText(err)); }
        finally { setRefreshing(false); }
      }}><Icon name="refresh" />{refreshing ? '正在扫描…' : '扫描本机 CLI'}</button>}
    </div>

    <div className="default-row">
      <div>
        <span>默认引擎</span>
        <strong>{visibleEntries.find(item => item.id === data.provider)?.label || '本地记录'}</strong>
      </div>
      {data.provider && <button className="quiet" disabled={switching} onClick={() => void choose('')}>本地记录</button>}
    </div>

    {!mobile && <section className="preference-group connection-group">
      <h3>本机 CLI</h3>
      <div className="connection-grid">
        {visibleEntries.filter(isLocal).map(item => <ConnectionCard key={item.id} entry={item}
          primary={data.provider === item.id} local pending={pending[item.id]}
          onTest={() => void test(item.id)} onStop={() => void api.stopConnectionTest(item.id).catch(() => {})}
          onDefault={() => void choose(item.id)} onEdit={() => setEditing(item.id)}
          onModel={() => setModelEditing(item.id)} />)}
      </div>
      {entry && isLocal(entry) && <CliModelForm key={entry.id} entry={entry} close={() => setEditing('')}
        save={async () => { await reload(); setEditing(''); }} />}
    </section>}

    <section className="preference-group connection-group">
      <h3>{mobile ? 'API Key 服务接入' : 'API 预设'}</h3>
      <div className="api-picker">
        {apiGroups.map(group => (
          <div className="api-picker-group" key={group.label}>
            <span className="api-picker-label">{group.label}</span>
            <div className="api-chips">
              {group.ids.map(id => visibleEntries.find(item => item.id === id)).filter(Boolean).map(item => (
                <button key={item.id} type="button" className={item.campus ? 'api-chip campus-chip' : 'api-chip'}
                  data-active={editing === item.id || undefined}
                  data-configured={Boolean(item.ready) || undefined}
                  title={item.hint || undefined}
                  onClick={() => { setAddingCustom(false); setModelEditing(''); setConfirmRemoveId(''); setEditing(editing === item.id ? '' : item.id); }}>
                  {item.label}{item.campus && !item.ready && <em className="campus-slot-badge">未配置</em>}{Boolean(item.ready) && <i aria-hidden="true" />}
                </button>
              ))}
              {group.label === '自定义与本地服务' && (
                <button type="button" className="api-chip" data-active={addingCustom || undefined}
                  onClick={() => { setEditing(''); setAddingCustom(v => !v); }}>
                  添加服务
                </button>
              )}
            </div>
          </div>
        ))}
      </div>

      {addingCustom && <NewCustomApiForm autoDefault={mobile && !data.provider} close={() => setAddingCustom(false)}
        save={async () => { await reload(); setAddingCustom(false); }} />}

      {entry && !isLocal(entry) && <ApiForm key={entry.id} entry={entry} autoDefault={mobile && !data.provider} close={() => setEditing('')}
        onRemoveCustom={async id => {
          await api.removeCustomApi(id);
          if (editing === id) setEditing('');
          if (modelEditing === id) setModelEditing('');
          await reload();
        }}
        save={async () => { await reload(); setEditing(''); }} />}

      {configuredApi.length > 0 && <div className="api-configured">
        <h4>已接入的 API 服务</h4>
        {configuredApi.map(item => (
          <div className="api-configured-row" key={item.id} data-primary={data.provider === item.id || undefined}>
            <span className="api-configured-name">{item.label}{data.provider === item.id && <em>默认</em>}</span>
            <span className="api-configured-model" title={item.model}>{item.model}</span>
            <span className="api-configured-status" data-status={item.test?.status}>{statusText(item)}</span>
            {item.test?.message && !pending[item.id] && item.test?.status !== 'running' && (
              <p className="api-configured-diag" role="status">{item.test.message}</p>
            )}
            <span className="api-configured-actions">
              {pending[item.id] || item.test?.status === 'running'
                ? <button className="quiet" onClick={() => void api.stopConnectionTest(item.id).catch(() => {})}>停止</button>
                : <button className="quiet" onClick={() => void test(item.id)}>测试</button>}
              {data.provider !== item.id && <button className="quiet" disabled={switching} onClick={() => void choose(item.id)}>设为默认</button>}
              <button type="button" className="quiet" onClick={() => { setAddingCustom(false); setEditing(''); setModelEditing(item.id); }}>模型</button>
              <button type="button" className="quiet" onClick={() => { setAddingCustom(false); setModelEditing(''); setEditing(item.id); }}>编辑</button>
              {item.custom && <button type="button" className={confirmRemoveId === item.id ? 'quiet error' : 'quiet'}
                disabled={Boolean(removingId) || Boolean(pending[item.id]) || item.test?.status === 'running'}
                title={confirmRemoveId === item.id ? '再次点击确认删除该自定义服务' : '删除自定义服务'}
                onClick={async () => {
                  if (confirmRemoveId !== item.id) {
                    setConfirmRemoveId(item.id);
                    return;
                  }
                  setConfirmRemoveId('');
                  setRemovingId(item.id);
                  setError('');
                  try { await api.removeCustomApi(item.id); if (editing === item.id) setEditing(''); if (modelEditing === item.id) setModelEditing(''); await reload(); }
                  catch (err) { setError(errorText(err)); }
                  finally { setRemovingId(''); }
                }}>{removingId === item.id ? '删除中…' : confirmRemoveId === item.id ? '确认删除' : '删除'}</button>}
            </span>
          </div>
        ))}
      </div>}

      {modelEntry && !isLocal(modelEntry) && <ApiModelForm key={'model-' + modelEntry.id} entry={modelEntry}
        close={() => setModelEditing('')} save={async () => { await reload(); setModelEditing(''); }} />}
    </section>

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

    {mobile ? <MobileBackupSection reload={reload} /> : <ReleaseSettings data={data} />}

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
      if (event.target?.closest?.('dialog[open], .api-form, [role="dialog"]')) return;
      if (document.querySelector('.preferences button.error')) return;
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
