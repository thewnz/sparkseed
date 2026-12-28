import { errorText } from '../ui-utils.mjs';
import { useEffect, useMemo, useRef, useState } from 'react';
import { Icon } from '../icons.jsx';
import { notify } from './toast.jsx';
import { filterMobileAgentEntries, isMobileRuntime } from '../platform.mjs';
import { classifyApiError, isCampusOrLanHost, resolveApiEndpoint } from '../mobile/api-presets.mjs';
import { TokenSharkSetup } from './tokenshark-setup.jsx';
import { isTokenShark } from '../mobile/tokenshark.mjs';
import './provider-settings.css';

const api = window.recorder;
const CUSTOM_TEMPLATES = [
  { label: 'SiliconFlow', base: 'https://api.siliconflow.cn/v1', model: 'deepseek-ai/DeepSeek-V3', protocol: 'openai' },
  { label: 'OpenRouter', base: 'https://openrouter.ai/api/v1', model: 'openai/gpt-4o', protocol: 'openai' },
  { label: 'Kimi / Moonshot', base: 'https://api.moonshot.cn/v1', model: 'moonshot-v1-8k', protocol: 'openai' },
  { label: 'OneAPI 网关', base: 'https://api.example.com/v1', model: 'gpt-4o', protocol: 'openai' },
  { label: 'Ollama 局域网', base: 'http://127.0.0.1:11434/v1', model: 'qwen2.5:14b', protocol: 'openai' },
  { label: 'LM Studio', base: 'http://127.0.0.1:1234/v1', model: 'local-model', protocol: 'openai' },
  { label: 'DeepSeek Anthropic', base: 'https://api.deepseek.com/anthropic', model: 'deepseek-chat', protocol: 'anthropic' },
  { label: '智谱 Anthropic', base: 'https://open.bigmodel.cn/api/anthropic', model: 'glm-4-plus', protocol: 'anthropic' },
];

const MODEL_FALLBACKS = [
  'deepseek-chat', 'deepseek-reasoner',
  'gpt-5', 'gpt-4o', 'gpt-4o-mini',
  'claude-sonnet-4-6', 'claude-opus-4-1', 'claude-haiku-4-5',
  'gemini-2.5-flash', 'gemini-2.5-pro',
  'qwen-plus', 'qwen-max', 'glm-4.6', 'moonshot-v1-8k',
];

const PROVIDER_MONOGRAMS = {
  codex: 'CX',
  claude: 'CL',
  kimi: 'KM',
  agy: 'AG',
  'ahau-tokenshark': '安农',
  openai: 'OA',
  anthropic: 'AN',
  gemini: 'GM',
  deepseek: 'DS',
  qwen: 'QW',
  zhipu: 'ZP',
  custom: '自',
  'custom-anthropic': 'CA',
};

const PROVIDER_LOGOS = {
  codex: 'codex.svg',
  claude: 'claudecode.svg',
  kimi: 'kimi.svg',
  agy: 'antigravity.svg',
  'ahau-tokenshark': 'ahau.png',
  openai: 'openai.svg',
  anthropic: 'claude.svg',
  gemini: 'gemini.svg',
  deepseek: 'deepseek.svg',
  qwen: 'qwen.svg',
  zhipu: 'zhipu.svg',
  custom: 'openai.svg',
  'custom-anthropic': 'claude.svg',
};

const HOST_LOGOS = [
  [/(^|\.)openai\.com$/, 'openai.svg'],
  [/(^|\.)anthropic\.com$/, 'claude.svg'],
  [/^generativelanguage\.googleapis\.com$/, 'gemini.svg'],
  [/(^|\.)deepseek\.com$/, 'deepseek.svg'],
  [/^dashscope(-intl)?\.aliyuncs\.com$/, 'qwen.svg'],
  [/(^|\.)(bigmodel\.cn|z\.ai)$/, 'zhipu.svg'],
  [/(^|\.)(moonshot\.(cn|ai)|kimi\.com)$/, 'kimi.svg'],
  [/(^|\.)x\.ai$/, 'grok.svg'],
  [/(^|\.)mistral\.ai$/, 'mistral.svg'],
  [/(^|\.)groq\.com$/, 'groq.svg'],
  [/(^|\.)together\.(xyz|ai)$/, 'together.svg'],
  [/(^|\.)perplexity\.ai$/, 'perplexity.svg'],
  [/(^|\.)openrouter\.ai$/, 'openrouter.svg'],
  [/(^|\.)volces\.com$/, 'doubao.svg'],
  [/(^|\.)(minimax\.chat|minimaxi\.com|minimax\.io)$/, 'minimax.svg'],
  [/(^|\.)siliconflow\.(cn|com)$/, 'siliconflow.svg'],
  [/(^|\.)stepfun\.(com|ai)$/, 'stepfun.svg'],
  [/(^|\.)lingyiwanwu\.com$/, 'yi.svg'],
  [/^qianfan\.baidubce\.com$/, 'wenxin.svg'],
  [/(^|\.)xf-yun\.com$/, 'spark.svg'],
];

function providerLogo(entry) {
  if (!entry) return '';
  const fixed = Object.hasOwn(PROVIDER_LOGOS, entry.id) ? PROVIDER_LOGOS[entry.id] : '';
  if (fixed && entry.id !== 'custom' && entry.id !== 'custom-anthropic') return fixed;
  let host = '';
  try { host = new URL(String(entry.base || '').replace(/#$/, '')).hostname.toLowerCase(); } catch { /* no address yet */ }
  return (host && HOST_LOGOS.find(([pattern]) => pattern.test(host))?.[1]) || fixed;
}

function ProviderMark({ entry, fallback }) {
  const logo = providerLogo(entry);
  const [broken, setBroken] = useState('');
  if (!logo || broken === logo) return fallback ?? providerMonogram(entry);
  return <img className="ps-logo" data-logo={logo.split('.')[0]} src={`${import.meta.env.BASE_URL}provider-logos/${logo}`} alt="" draggable="false" onError={() => setBroken(logo)} />;
}

function providerMonogram(entry) {
  if (!entry) return 'AI';
  if (PROVIDER_MONOGRAMS[entry.id]) return PROVIDER_MONOGRAMS[entry.id];
  const label = String(entry.label || 'AI').trim();
  if (/^[\u4e00-\u9fff]/.test(label)) return label.slice(0, 1);
  return label.slice(0, 2).toUpperCase();
}

function useIsPhoneViewport() {
  const [phone, setPhone] = useState(() => (typeof window !== 'undefined' ? window.innerWidth <= 719 : false));
  useEffect(() => {
    const mq = window.matchMedia?.('(max-width: 719px)');
    if (!mq) return undefined;
    const sync = () => setPhone(mq.matches);
    sync();
    mq.addEventListener?.('change', sync);
    return () => mq.removeEventListener?.('change', sync);
  }, []);
  return phone;
}

function statusMeta(entry, testing) {
  if (testing || entry?.test?.status === 'running') return { tone: 'running', text: '检测中…' };
  if (entry?.api && entry.enabled === false) return { tone: 'disabled', text: '已停用' };
  const available = entry?.api ? Boolean(entry?.ready || (entry?.base && entry?.model && entry?.hasKey)) : Boolean(entry?.installed);
  if (!available && entry?.api) return { tone: 'idle', text: '未配置' };
  if (!available) return { tone: 'idle', text: '未安装' };
  if (entry?.test?.status === 'ready') {
    return {
      tone: 'ready',
      text: entry.test.latencyMs ? `已连通 · ${entry.test.latencyMs} ms` : '已连通',
    };
  }
  if (entry?.test?.status === 'failed') return { tone: 'failed', text: '检测未通过' };
  if (entry?.test?.status === 'cancelled') return { tone: 'idle', text: '已停止检测' };
  return { tone: 'configured', text: entry?.api ? '已配置' : '已安装' };
}

const CLI_SUGGESTIONS = {
  codex: ['gpt-5.4', 'o3', 'o4-mini'],
  claude: ['sonnet', 'opus', 'haiku', 'claude-sonnet-4-6'],
  kimi: ['kimi-code/kimi-for-coding', 'kimi-k2.5'],
  agy: ['gemini-2.5-pro'],
};

const PRESET_MODEL_PREFIX = {
  openai: /^(gpt|o\d)/,
  anthropic: /^claude/,
  gemini: /^gemini/,
  deepseek: /^deepseek/,
  qwen: /^qwen/,
  zhipu: /^glm/,
};

function hostOf(base) {
  try { return new URL(String(base || '').replace(/#$/, '')).host; } catch { return ''; }
}

function isConnected(entry) {
  if (!entry) return false;
  return entry.api ? Boolean(entry.ready || (entry.base && entry.model && entry.hasKey)) : Boolean(entry.installed);
}

function PanelCard({ icon, title, description, action, children, className = '' }) {
  return (
    <section className={`ps-card ${className}`.trim()}>
      <div className="ps-card-head">
        <span className="ps-card-icon" aria-hidden="true"><Icon name={icon} /></span>
        <div className="ps-card-title">
          <h4>{title}</h4>
          {description && <p>{description}</p>}
        </div>
        {action && <div className="ps-card-head-actions">{action}</div>}
      </div>
      <div className="ps-card-body">{children}</div>
    </section>
  );
}

function DetailHero({ entry, avatar, title, badge, isDefault, meta, facts, actions, onBack }) {
  return (
    <header className="ps-detail-head">
      <div className="ps-hero-top">
        <div className="ps-detail-title-group">
          {onBack && (
            <button type="button" className="ps-icon-btn ps-back-btn" aria-label="返回服务列表" onClick={onBack}>
              <Icon name="back" />
            </button>
          )}
          <span className="ps-avatar" data-cli={entry && !entry.api ? 'true' : undefined} data-logo={providerLogo(entry) ? 'true' : undefined} aria-hidden="true">
            {providerLogo(entry) ? <ProviderMark entry={entry} fallback={avatar} /> : avatar}
          </span>
          <div className="ps-title-stack">
            <div className="ps-title-line">
              <h3>{title}</h3>
              {isDefault && <span className="ps-default-badge"><Icon name="star" />默认引擎</span>}
            </div>
            <div className="ps-hero-meta">
              <span className="ps-status-line" data-tone={meta.tone}><i aria-hidden="true" />{meta.text}</span>
              <span className="ps-proto-badge">{badge}</span>
            </div>
          </div>
        </div>
        {actions && <div className="ps-head-actions">{actions}</div>}
      </div>
      <dl className="ps-facts">
        {facts.map(([label, value, mono]) => (
          <div key={label}>
            <dt>{label}</dt>
            <dd data-mono={mono || undefined} title={value}>{value}</dd>
          </div>
        ))}
      </dl>
    </header>
  );
}

function DiagnosticCard({ test, local = false, testing, action }) {
  const status = testing ? 'running' : (test?.status || (test?.ok ? 'ready' : 'idle'));
  const diag = status === 'failed' ? classifyApiError(test?.message || test?.stages?.generation?.message || '') : null;
  const stages = [
    ['availability', local ? '安装' : '配置', local ? '找到本机 CLI' : '地址与模型齐全'],
    ['auth', local ? '登录' : '鉴权', local ? 'CLI 账号已登录' : '服务接受密钥'],
    ['generation', '生成响应', '返回有效内容'],
    ['cancel', '中断能力', '可以随时停止'],
  ];
  const summary = {
    idle: '尚未检测',
    running: '正在检测连接…',
    ready: test?.latencyMs ? `连接就绪 · ${test.latencyMs} ms` : '连接检测通过',
    cancelled: '已停止检测',
    failed: diag?.summary || test?.message || '部分检测未通过',
  }[status] || '尚未检测';
  const labels = { running: '检测中', passed: '通过', failed: '失败', cancelled: '已停止', unknown: '待确认' };

  return (
    <PanelCard icon="radar" title="连接诊断" description={summary} action={action} className="ps-diag-card">
      <ol className="ps-diag-steps" data-status={status}>
        {stages.map(([key, label, hint], index) => {
          const stage = test?.stages?.[key];
          const state = stage?.status || (status === 'ready' && !test?.stages ? 'passed' : 'idle');
          return (
            <li key={key} data-status={state}>
              <span className="ps-diag-mark" aria-hidden="true">
                {state === 'passed' ? <Icon name="check" /> : state === 'failed' ? <Icon name="close" /> : index + 1}
              </span>
              <span className="ps-diag-copy">
                <strong>{label}</strong>
                <small>{stage?.message || labels[state] || hint}</small>
              </span>
            </li>
          );
        })}
      </ol>
      {diag?.hint && <p className="ps-diag-hint"><Icon name="warning" /><span>{diag.hint}</span></p>}
    </PanelCard>
  );
}

function ApiKeyRow({ value, hasSavedKey, clearKey, disabled, onChange, onToggleClear }) {
  const [revealed, setRevealed] = useState(false);

  async function handlePaste() {
    try {
      const fromBridge = await api.readClipboard?.();
      let text = String(fromBridge || '').trim();
      if (!text && navigator.clipboard?.readText) {
        text = String((await navigator.clipboard.readText()) || '').trim();
      }
      if (!text) {
        notify.info('剪贴板为空，请先复制密钥或长按输入框粘贴');
        return;
      }
      if (clearKey) onToggleClear(false);
      onChange(text);
      notify.success('已粘贴 API Key');
    } catch {
      notify.info('请直接长按输入框粘贴 API Key');
    }
  }

  const saved = hasSavedKey && !clearKey;
  return (
    <div className="ps-field">
      <div className="ps-field-head">
        <label htmlFor="ps-api-key">API Key</label>
        <span className="ps-key-badge" data-saved={saved ? 'true' : undefined} data-clear={clearKey || undefined}>
          {saved && <Icon name="lock" />}
          {clearKey ? '保存后清除' : hasSavedKey ? '已安全保存' : value ? '待保存' : '未填写'}
        </span>
      </div>
      <div className="ps-input-group" data-disabled={disabled || clearKey || undefined}>
        <Icon name="lock" className="ps-input-icon" />
        <input
          id="ps-api-key"
          type={revealed ? 'text' : 'password'}
          autoComplete="off"
          autoCapitalize="none"
          autoCorrect="off"
          spellCheck={false}
          inputMode="text"
          disabled={disabled || clearKey}
          value={value}
          placeholder={hasSavedKey ? '已保存，留空保留原密钥' : 'sk-...'}
          onChange={e => onChange(e.target.value)}
        />
        <button
          type="button"
          className="ps-inline-btn"
          disabled={disabled || clearKey}
          aria-pressed={revealed}
          aria-label={revealed ? '隐藏 API Key' : '显示 API Key'}
          title={revealed ? '隐藏' : '显示'}
          onClick={() => setRevealed(v => !v)}
        >
          <Icon name="eye" />
        </button>
        <button type="button" className="ps-inline-btn" disabled={disabled} aria-label="粘贴 API Key" onClick={() => void handlePaste()}>
          <Icon name="copy" />
          <span>粘贴</span>
        </button>
      </div>
      {hasSavedKey && (
        <button
          type="button"
          className="ps-text-btn"
          data-danger={!clearKey || undefined}
          disabled={disabled}
          onClick={() => {
            onToggleClear(!clearKey);
            if (!clearKey) onChange('');
          }}
        >
          {clearKey ? '撤销移除' : '移除已保存的密钥'}
        </button>
      )}
    </div>
  );
}

function EndpointPreview({ id, base, protocol }) {
  const info = useMemo(() => resolveApiEndpoint(id, base, protocol), [id, base, protocol]);
  if (!base.trim()) {
    return (
      <p className="ps-endpoint-hint">
        填写服务商提供的 Base URL；末尾加 <code>#</code> 可原样使用完整请求路径。
      </p>
    );
  }
  return (
    <div className="ps-endpoint-preview" data-valid={info.valid ? 'true' : 'false'}>
      {info.endpoint && (
        <div className="ps-endpoint-line">
          <span className="ps-method">POST</span>
          <code>{info.endpoint}</code>
        </div>
      )}
      {info.rawOverride && <span className="ps-endpoint-note">已启用原始路径模式（不自动追加 /v1 或接口后缀）</span>}
      {info.warnings.map(msg => (
        <p key={msg} className="ps-endpoint-warn" role="alert">
          <Icon name="warning" />
          <span>{msg}</span>
        </p>
      ))}
    </div>
  );
}

function CliDetailPanel({ entry, isDefault, testing, phone, onBack, onTest, onStop, onSetDefault, onSaved, onRescan }) {
  const [model, setModel] = useState(entry.model || '');
  const [models, setModels] = useState([]);
  const [loaded, setLoaded] = useState(false);
  const [loading, setLoading] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [filter, setFilter] = useState('');
  const cliModelSeq = useRef(0);
  const meta = statusMeta(entry, testing);
  const saved = entry.model || '';
  const dirty = model.trim() !== saved;

  useEffect(() => {
    cliModelSeq.current += 1;
    setModel(entry.model || '');
    setError('');
    setLoading(false);
  }, [entry.id, entry.model]);

  async function fetchCliModels(forceRefresh = false) {
    const seq = ++cliModelSeq.current;
    setLoading(true);
    setError('');
    try {
      const res = await api.listCliModels?.(entry.id, forceRefresh ? { forceRefresh: true } : undefined);
      if (seq !== cliModelSeq.current) return;
      setModels([...new Set(Array.isArray(res) ? res : [])]);
      setLoaded(true);
    } catch (err) {
      if (seq !== cliModelSeq.current) return;
      setError(errorText(err) || '无法读取 CLI 模型列表，可手动输入模型名。');
    } finally {
      if (seq === cliModelSeq.current) setLoading(false);
    }
  }

  async function saveModel(event) {
    event?.preventDefault();
    setBusy(true);
    setError('');
    try {
      await api.configureCliModel(entry.id, model.trim());
      notify.success(`已更新 ${entry.label} 默认模型`);
      await onSaved();
    } catch (err) {
      setError(errorText(err));
    } finally {
      setBusy(false);
    }
  }

  const choices = models.length ? models : (CLI_SUGGESTIONS[entry.id] || []);
  const q = filter.trim().toLowerCase();
  const shown = choices.filter(id => !q || id.toLowerCase().includes(q)).slice(0, 40);

  return (
    <form className="ps-detail-shell" onSubmit={saveModel}>
      <DetailHero
        entry={entry}
        avatar={providerMonogram(entry)}
        title={entry.label}
        badge="本机 CLI"
        isDefault={isDefault}
        meta={meta}
        onBack={phone ? onBack : undefined}
        facts={[
          ['当前模型', saved || 'CLI 默认', Boolean(saved)],
          ['运行位置', '本机终端'],
          ['响应延迟', entry.test?.latencyMs ? `${entry.test.latencyMs} ms` : '—'],
        ]}
        actions={entry.installed && !isDefault && (
          <button type="button" className="ps-btn" disabled={testing || busy} onClick={onSetDefault}>
            <Icon name="star" />设为默认
          </button>
        )}
      />

      <div className="ps-detail-body">
        {!entry.installed ? (
          <section className="ps-card ps-missing">
            <span className="ps-missing-icon" aria-hidden="true"><Icon name="terminal" /></span>
            <h4>没有找到 {entry.label}</h4>
            <p>先在本机安装并登录该 CLI，再重新扫描。安装后 Sparkseed 会直接复用它的登录状态。</p>
            <button type="button" className="ps-btn" onClick={onRescan}><Icon name="refresh" />重新扫描</button>
          </section>
        ) : (
          <>
            <PanelCard
              icon="agent"
              title="默认模型"
              description="对话、翻译和后台任务调用该 CLI 时使用的模型。"
              action={(
                <button type="button" className="ps-btn" disabled={loading} onClick={() => void fetchCliModels(true)}>
                  <Icon name="refresh" className={loading ? 'ps-spin' : undefined} />{loading ? '读取中…' : '读取模型'}
                </button>
              )}
            >
              <div className="ps-field">
                <label htmlFor="ps-cli-model">模型名或别名</label>
                <div className="ps-input-group" data-disabled={busy || undefined}>
                  <Icon name="terminal" className="ps-input-icon" />
                  <input
                    id="ps-cli-model"
                    className="ps-mono"
                    maxLength={200}
                    spellCheck={false}
                    autoCapitalize="none"
                    value={model}
                    disabled={busy}
                    placeholder="留空则使用 CLI 自身的默认模型"
                    onChange={e => setModel(e.target.value)}
                  />
                  {model && (
                    <button type="button" className="ps-inline-btn" aria-label="清空模型名" disabled={busy} onClick={() => setModel('')}>
                      <Icon name="close" />
                    </button>
                  )}
                </div>
              </div>

              <div className="ps-choice-block">
                <div className="ps-choice-head">
                  <span>{models.length ? `可用模型 · ${models.length}` : '常用模型'}</span>
                  {choices.length > 8 && (
                    <input type="search" className="ps-choice-filter" value={filter} placeholder="筛选" aria-label="筛选模型"
                      onChange={e => setFilter(e.target.value)} onKeyDown={e => { if (e.key === 'Enter') e.preventDefault(); }} />
                  )}
                </div>
                <div className="ps-choice-grid" role="radiogroup" aria-label="选择模型">
                  {!q && (
                    <button type="button" role="radio" aria-checked={!model} className="ps-choice" disabled={busy} onClick={() => setModel('')}>
                      <i aria-hidden="true" />
                      <span>CLI 默认</span>
                    </button>
                  )}
                  {shown.map(id => (
                    <button key={id} type="button" role="radio" aria-checked={model === id} className="ps-choice" disabled={busy}
                      title={id} onClick={() => setModel(id)}>
                      <i aria-hidden="true" />
                      <code>{id}</code>
                    </button>
                  ))}
                </div>
                {loaded && !models.length && <p className="ps-endpoint-hint">CLI 没有返回模型列表，可以直接输入模型名。</p>}
              </div>
              {error && <p className="ps-inline-error" role="alert">{error}</p>}
            </PanelCard>

            <DiagnosticCard
              test={entry.test}
              local
              testing={testing}
              action={testing
                ? <button type="button" className="ps-btn" onClick={onStop}><Icon name="stop" />停止检测</button>
                : <button type="button" className="ps-btn" disabled={busy} onClick={onTest}><Icon name="play" />检测连接</button>}
            />
          </>
        )}
      </div>

      {entry.installed && (
        <footer className="ps-sticky-footer">
          <span className="ps-foot-note" data-dirty={dirty || undefined}>{dirty ? '有未保存的修改' : '已是最新配置'}</span>
          {dirty && <button type="button" className="quiet" disabled={busy} onClick={() => setModel(saved)}>还原</button>}
          <button type="submit" className="primary" disabled={busy || !dirty}>{busy ? '正在保存…' : '保存模型'}</button>
        </footer>
      )}
    </form>
  );
}

function ApiDetailPanel({
  entry,
  isNewCustom = false,
  isDefault,
  autoDefault,
  testing,
  phone,
  onBack,
  onSaved,
  onTest,
  onStop,
  onSetDefault,
  onRemoveCustom,
}) {
  const [form, setForm] = useState({
    label: entry?.label || '',
    protocol: entry?.protocol || 'openai',
    base: entry?.base || '',
    model: entry?.model || '',
    key: '',
    clearKey: false,
    enabled: entry?.enabled !== false,
    models: Array.isArray(entry?.models) ? entry.models : [],
  });
  const [manualModel, setManualModel] = useState('');
  const [discovered, setDiscovered] = useState([]);
  const [recommended, setRecommended] = useState('');
  const [pickerOpen, setPickerOpen] = useState(false);
  const [pickerQuery, setPickerQuery] = useState('');
  const [fetchingModels, setFetchingModels] = useState(false);
  const [fetchError, setFetchError] = useState('');
  const [busy, setBusy] = useState(false);
  const [saveError, setSaveError] = useState('');
  const [confirmDelete, setConfirmDelete] = useState(false);
  const detailTopRef = useRef(null);

  useEffect(() => {
    setForm({
      label: isNewCustom ? '' : (entry?.label || ''),
      protocol: isNewCustom ? 'openai' : (entry?.protocol || 'openai'),
      base: isNewCustom ? '' : (entry?.base || ''),
      model: isNewCustom ? '' : (entry?.model || ''),
      key: '',
      clearKey: false,
      enabled: isNewCustom ? true : (entry?.enabled !== false),
      models: isNewCustom ? [] : (Array.isArray(entry?.models) ? entry.models : []),
    });
    setDiscovered([]);
    setRecommended('');
    setPickerOpen(false);
    setPickerQuery('');
    setFetchError('');
    setSaveError('');
    setConfirmDelete(false);
    detailTopRef.current?.closest?.('.preferences-scroll')?.scrollTo?.({ top: 0 });
    detailTopRef.current?.scrollTo?.({ top: 0 });
  }, [entry?.id, isNewCustom]);

  const pinnedModels = useMemo(() => {
    const list = [...(form.models || [])];
    if (form.model && !list.includes(form.model)) list.unshift(form.model);
    return list;
  }, [form.models, form.model]);

  const filteredDiscovered = useMemo(() => {
    const source = discovered.length ? discovered : MODEL_FALLBACKS;
    const q = pickerQuery.trim().toLowerCase();
    return source.filter(id => !q || id.toLowerCase().includes(q));
  }, [discovered, pickerQuery]);

  const meta = isNewCustom ? { tone: 'idle', text: '新建自定义服务' } : statusMeta({ ...entry, enabled: form.enabled }, testing);
  const showTemplates = isNewCustom || entry?.custom || entry?.id === 'custom' || entry?.id === 'custom-anthropic';

  function togglePinnedModel(modelId) {
    setForm(prev => {
      const current = new Set(pinnedModels);
      if (current.has(modelId)) {
        if (current.size === 1 && prev.model === modelId) return prev;
        current.delete(modelId);
        const arr = [...current];
        return { ...prev, models: arr, model: prev.model === modelId ? (arr[0] || '') : prev.model };
      }
      current.add(modelId);
      const arr = [...current];
      return { ...prev, models: arr, model: prev.model || modelId };
    });
  }

  function addManualModel() {
    const id = manualModel.trim();
    if (!id) return;
    setForm(prev => {
      const nextModels = prev.models.includes(id) ? prev.models : [id, ...prev.models].slice(0, 60);
      return { ...prev, models: nextModels, model: prev.model || id };
    });
    setManualModel('');
  }

  const apiReqSeq = useRef(0);
  async function fetchModels() {
    if (!form.base.trim()) {
      setFetchError('请先填写 API Base URL 后再获取模型列表。');
      return;
    }
    const seq = ++apiReqSeq.current;
    setFetchingModels(true);
    setFetchError('');
    setPickerOpen(true);
    try {
      const targetId = isNewCustom ? (form.protocol === 'anthropic' ? 'custom-anthropic' : 'custom') : entry.id;
      const result = await api.listApiModels(targetId, {
        base: form.base.trim(),
        key: form.key.trim(),
        clearKey: form.clearKey,
        protocol: form.protocol,
      });
      if (seq !== apiReqSeq.current) return;
      const list = Array.isArray(result) ? result : (Array.isArray(result?.models) ? result.models : []);
      const top = Array.isArray(result) ? '' : (result?.recommended || '');
      const unique = [...new Set(list)].filter(Boolean);
      setDiscovered(unique);
      setRecommended(top);
      if (unique.length) {
        notify.success(`已获取 ${unique.length} 个可用模型`);
        if (!form.model && (top || unique[0])) {
          const picked = top || unique[0];
          setForm(prev => ({
            ...prev,
            model: picked,
            models: prev.models.includes(picked) ? prev.models : [picked, ...prev.models],
          }));
        }
      } else {
        setFetchError('接口未返回模型列表，可直接手动输入模型 ID 添加。');
      }
    } catch (err) {
      if (seq !== apiReqSeq.current) return;
      const info = classifyApiError(errorText(err));
      setFetchError(`${info.summary}${info.hint ? `（${info.hint}）` : ''}`);
    } finally {
      if (seq === apiReqSeq.current) setFetchingModels(false);
    }
  }

  async function persist(runTestAfter = false) {
    setSaveError('');
    const modelId = form.model.trim() || pinnedModels[0] || manualModel.trim();
    if (isNewCustom && !form.label.trim()) {
      setSaveError('请填写自定义服务名称。');
      return;
    }
    if (!form.base.trim()) {
      setSaveError('请填写 API Base URL。');
      return;
    }
    if (!modelId) {
      setSaveError('请添加或填写至少一个默认模型 ID。');
      return;
    }
    const nextModels = [...new Set([modelId, ...(form.models || [])])].slice(0, 60);
    const payload = {
      label: form.label.trim(),
      protocol: form.protocol,
      base: form.base.trim(),
      model: modelId,
      models: nextModels,
      enabled: form.enabled,
      key: form.key.trim(),
      clearKey: form.clearKey,
    };
    setBusy(true);
    try {
      let targetId = entry?.id;
      if (isNewCustom) {
        const res = await api.addCustomApi(payload);
        // Desktop returns created id string; mobile returns updated settings snapshot
        if (typeof res === 'string') targetId = res;
        else if (res?.entries?.length) {
          const match = res.entries.find(e => e.custom && e.label === payload.label && e.base === payload.base)
            || res.entries.filter(e => e.custom).at(-1);
          if (match) targetId = match.id;
        }
        const canAutoDefault = Boolean(form.key.trim()) || (() => {
          try {
            const h = new URL(payload.base.replace(/#$/, '')).hostname;
            return isCampusOrLanHost(h);
          } catch { return false; }
        })();
        if (autoDefault && targetId && form.enabled && canAutoDefault) {
          await api.setDefaultAgent(targetId);
        }
        notify.success(`已添加 ${payload.label}`);
      } else {
        await api.configureApi(entry.id, payload);
        if (autoDefault && form.enabled && (form.key.trim() || entry.hasKey || entry.campus)) {
          await api.setDefaultAgent(entry.id);
        }
        notify.success(`已保存 ${entry.label} 配置`);
      }
      setForm(prev => ({ ...prev, key: '', clearKey: false, model: modelId, models: nextModels }));
      await onSaved(targetId);
      if (runTestAfter && targetId && form.enabled) {
        await onTest(targetId);
      }
    } catch (err) {
      const msg = errorText(err);
      setSaveError(msg);
      notify.error(msg || '保存失败');
    } finally {
      setBusy(false);
    }
  }

  async function toggleEnabled(checked) {
    setForm(prev => ({ ...prev, enabled: checked }));
    const nextBase = form.base.trim() || entry?.base || '';
    const nextModel = form.model.trim() || pinnedModels[0] || entry?.model || '';
    if (isNewCustom || !nextBase || !nextModel) return;
    try {
      await api.configureApi(entry.id, {
        label: form.label.trim() || entry.label,
        protocol: form.protocol || entry.protocol || 'openai',
        base: nextBase,
        model: nextModel,
        models: pinnedModels.length ? pinnedModels : (Array.isArray(entry.models) ? entry.models : []),
        enabled: checked,
        key: form.key.trim(),
        clearKey: form.clearKey,
      });
      await onSaved(entry.id);
      notify.info(checked ? `已启用 ${entry.label}` : `已停用 ${entry.label}`);
    } catch (err) {
      setForm(prev => ({ ...prev, enabled: !checked }));
      notify.error(errorText(err));
    }
  }

  const presetPrefix = !isNewCustom && PRESET_MODEL_PREFIX[entry?.id];
  const pickerRows = !discovered.length && presetPrefix && !pickerQuery.trim()
    ? [...filteredDiscovered.filter(id => presetPrefix.test(id)), ...filteredDiscovered.filter(id => !presetPrefix.test(id))]
    : filteredDiscovered;
  const hasKey = Boolean(form.key.trim()) || (!isNewCustom && Boolean(entry?.hasKey) && !form.clearKey);
  const host = hostOf(form.base);
  const hostname = host.replace(/:\d+$/, '');
  const lanHost = Boolean(hostname) && !hostname.endsWith('.edu.cn') && isCampusOrLanHost(hostname);
  const steps = [
    ['密钥', hasKey || lanHost],
    ['地址', Boolean(form.base.trim())],
    ['模型', Boolean(form.model || pinnedModels.length)],
  ];
  const dirty = isNewCustom || Boolean(form.key || form.clearKey)
    || form.base !== (entry?.base || '')
    || form.model !== (entry?.model || '')
    || form.label !== (entry?.label || '')
    || form.protocol !== (entry?.protocol || 'openai')
    || JSON.stringify(form.models || []) !== JSON.stringify(Array.isArray(entry?.models) ? entry.models : []);

  return (
    <div className="ps-detail-shell" ref={detailTopRef}>
      <DetailHero
        entry={isNewCustom ? { id: '', api: true, base: form.base.trim() } : { ...entry, base: form.base.trim() || entry.base }}
        avatar={isNewCustom ? <Icon name="plus" /> : providerMonogram(entry)}
        title={isNewCustom ? '添加自定义服务' : entry.label}
        badge={form.protocol === 'anthropic' ? 'Anthropic 协议' : 'OpenAI 协议'}
        isDefault={!isNewCustom && isDefault}
        meta={meta}
        onBack={phone ? onBack : undefined}
        facts={[
          ['默认模型', form.model || '未选择', Boolean(form.model)],
          ['服务地址', host || '未填写', Boolean(host)],
          ['密钥', hasKey ? '已提供' : lanHost ? '局域网可留空' : '未填写'],
        ]}
        actions={!isNewCustom && (
          <>
            {entry.custom && onRemoveCustom && (
              <button
                type="button"
                className={confirmDelete ? 'ps-btn ps-danger-btn' : 'ps-icon-btn'}
                disabled={busy || testing}
                aria-label={confirmDelete ? '确认删除服务' : '删除自定义服务'}
                title="删除自定义服务"
                onBlur={() => setConfirmDelete(false)}
                onClick={async () => {
                  if (!confirmDelete) { setConfirmDelete(true); return; }
                  setBusy(true);
                  try { await onRemoveCustom(entry.id); }
                  catch (err) { setSaveError(errorText(err)); setConfirmDelete(false); }
                  finally { setBusy(false); }
                }}
              >
                {confirmDelete ? '确认删除' : <Icon name="trash" />}
              </button>
            )}
            {entry.ready && !isDefault && form.enabled && (
              <button type="button" className="ps-btn" disabled={busy || testing} onClick={onSetDefault}>
                <Icon name="star" />设为默认
              </button>
            )}
            <label className="ps-switch-wrap" title={form.enabled ? '停用后将从聊天模型切换器中隐藏' : '启用后可用于对话与翻译'}>
              <span className="ps-switch-label">{form.enabled ? '已启用' : '已停用'}</span>
              <input
                type="checkbox"
                role="switch"
                className="settings-switch"
                checked={form.enabled}
                disabled={busy}
                onChange={e => void toggleEnabled(e.target.checked)}
              />
            </label>
          </>
        )}
      />

      <div className="ps-detail-body">
        {entry?.campus && (
          <div className="ps-info-banner" role="note">
            <Icon name="shield" />
            <p>{entry.hint || '需连接校园网或校园 VPN。'}</p>
          </div>
        )}

        {(isNewCustom || !isConnected(entry)) && (
          <ol className="ps-setup-steps" aria-label="接入进度">
            {steps.map(([label, done], index) => (
              <li key={label} data-done={done || undefined}>
                <span aria-hidden="true">{done ? <Icon name="check" /> : index + 1}</span>
                {label}
              </li>
            ))}
          </ol>
        )}

        {showTemplates && (
          <PanelCard icon="template" title="快速模板" description="选择一个模板，自动填入地址、协议和示例模型。">
            <div className="ps-template-grid" aria-label="快捷兼容服务模板">
              {CUSTOM_TEMPLATES.map(tpl => (
                <button
                  key={tpl.label}
                  type="button"
                  className="ps-template"
                  aria-pressed={form.base === tpl.base}
                  disabled={busy}
                  onClick={() => setForm(prev => ({
                    ...prev,
                    label: isNewCustom ? (prev.label || tpl.label) : prev.label,
                    base: tpl.base,
                    protocol: tpl.protocol,
                    model: tpl.model,
                    models: prev.models.includes(tpl.model) ? prev.models : [tpl.model, ...prev.models],
                  }))}
                >
                  <strong>{tpl.label}</strong>
                  <small>{hostOf(tpl.base)}</small>
                </button>
              ))}
            </div>
          </PanelCard>
        )}

        <PanelCard icon="lock" title="连接凭据" description="密钥只保存在本机，用于向该服务发起请求。">
          {(isNewCustom || entry?.custom) && (
            <div className="ps-field-grid">
              <div className="ps-field">
                <label htmlFor="ps-custom-label">服务名称</label>
                <input
                  id="ps-custom-label"
                  maxLength={60}
                  value={form.label}
                  disabled={busy}
                  placeholder="例如 SiliconFlow / 校内网关"
                  onChange={e => setForm(prev => ({ ...prev, label: e.target.value }))}
                />
              </div>
              <div className="ps-field">
                <span className="ps-label" id="ps-protocol-label">接口协议</span>
                <div className="ps-segment" role="radiogroup" aria-labelledby="ps-protocol-label">
                  {[['openai', 'OpenAI 兼容'], ['anthropic', 'Anthropic 兼容']].map(([id, label]) => (
                    <button key={id} type="button" role="radio" aria-checked={form.protocol === id} disabled={busy}
                      onClick={() => setForm(prev => ({ ...prev, protocol: id }))}>{label}</button>
                  ))}
                </div>
              </div>
            </div>
          )}

          <ApiKeyRow
            value={form.key}
            hasSavedKey={!isNewCustom && Boolean(entry?.hasKey)}
            clearKey={form.clearKey}
            disabled={busy}
            onChange={val => setForm(prev => ({ ...prev, key: val }))}
            onToggleClear={val => setForm(prev => ({ ...prev, clearKey: val }))}
          />

          <div className="ps-field">
            <label htmlFor="ps-base-url">API Base URL</label>
            <div className="ps-input-group" data-disabled={busy || undefined}>
              <Icon name="web" className="ps-input-icon" />
              <input
                id="ps-base-url"
                className="ps-mono"
                type="url"
                autoCapitalize="none"
                autoCorrect="off"
                spellCheck={false}
                disabled={busy}
                value={form.base}
                placeholder={entry?.placeholderBase || 'https://api.example.com/v1'}
                onChange={e => setForm(prev => ({ ...prev, base: e.target.value }))}
              />
            </div>
            <EndpointPreview
              id={isNewCustom ? 'custom' : entry.id}
              base={form.base}
              protocol={form.protocol}
            />
          </div>
        </PanelCard>

        <PanelCard
          icon="layers"
          title={<>模型管理 <span className="ps-sub-count">{pinnedModels.length}</span></>}
          description="点选一个模型作为默认，其余模型可在对话中切换。"
          action={(
            <button type="button" className="ps-btn" disabled={fetchingModels || busy} onClick={() => void fetchModels()}>
              <Icon name="refresh" className={fetchingModels ? 'ps-spin' : undefined} />{fetchingModels ? '获取中…' : '获取模型列表'}
            </button>
          )}
        >
          {pinnedModels.length > 0 ? (
            <ul className="ps-pinned-list" aria-label="已添加的模型">
              {pinnedModels.map(id => {
                const isPrimary = form.model === id;
                return (
                  <li key={id} className="ps-pinned-item" data-primary={isPrimary || undefined}>
                    <button
                      type="button"
                      className="ps-pinned-select"
                      aria-pressed={isPrimary}
                      onClick={() => setForm(prev => ({ ...prev, model: id }))}
                      title="设为该服务的默认模型"
                    >
                      <i className="ps-radio" aria-hidden="true" />
                      <code>{id}</code>
                      {isPrimary && <span className="ps-mini-badge">默认</span>}
                    </button>
                    {pinnedModels.length > 1 && (
                      <button
                        type="button"
                        className="ps-icon-btn ps-remove-model"
                        aria-label={`移除模型 ${id}`}
                        onClick={() => togglePinnedModel(id)}
                      >
                        <Icon name="close" />
                      </button>
                    )}
                  </li>
                );
              })}
            </ul>
          ) : (
            <div className="ps-empty-models">
              <Icon name="layers" />
              <p>还没有模型。获取列表或在下方手动添加。</p>
            </div>
          )}

          <div className="ps-manual-model-row">
            <div className="ps-input-group">
              <Icon name="plus" className="ps-input-icon" />
              <input
                type="text"
                className="ps-mono"
                aria-label="手动添加模型 ID"
                autoCapitalize="none"
                autoCorrect="off"
                spellCheck={false}
                maxLength={240}
                value={manualModel}
                placeholder={entry?.placeholderModel || '输入模型 ID，如 deepseek-reasoner'}
                onChange={e => setManualModel(e.target.value)}
                onKeyDown={e => {
                  if (e.key === 'Enter' && !e.nativeEvent?.isComposing) {
                    e.preventDefault();
                    addManualModel();
                  }
                }}
              />
              <button type="button" className="ps-inline-btn ps-inline-primary" disabled={!manualModel.trim()} onClick={addManualModel}>
                添加
              </button>
            </div>
            <button type="button" className="ps-btn" aria-expanded={pickerOpen} onClick={() => setPickerOpen(v => !v)}>
              <Icon name="list" />{pickerOpen ? '收起' : '浏览'}
            </button>
          </div>

          {fetchError && <p className="ps-inline-warn" role="status"><Icon name="warning" /><span>{fetchError}</span></p>}

          {pickerOpen && (
            <div className="ps-model-picker">
              <label className="ps-picker-search">
                <Icon name="search" />
                <input
                  type="search"
                  value={pickerQuery}
                  aria-label="搜索模型"
                  placeholder={discovered.length ? `在 ${discovered.length} 个模型中搜索…` : '搜索常用模型预设…'}
                  onChange={e => setPickerQuery(e.target.value)}
                />
              </label>
              <div className="ps-picker-list">
                {pickerRows.slice(0, 80).map(id => {
                  const added = pinnedModels.includes(id);
                  return (
                    <button
                      key={id}
                      type="button"
                      className="ps-picker-row"
                      aria-pressed={added}
                      data-added={added || undefined}
                      onClick={() => togglePinnedModel(id)}
                    >
                      <code>{id}</code>
                      <span className="ps-picker-meta">
                        {id === recommended && <em>推荐</em>}
                        <Icon name={added ? 'check' : 'plus'} />
                      </span>
                    </button>
                  );
                })}
                {!pickerRows.length && <p className="muted ps-picker-empty">没有匹配的模型，可直接在上方输入框手动添加。</p>}
              </div>
            </div>
          )}
        </PanelCard>

        {!isNewCustom && isConnected(entry) && <DiagnosticCard test={entry.test} testing={testing} />}

        {saveError && <p className="ps-inline-error" role="alert">{saveError}</p>}
      </div>

      <footer className="ps-sticky-footer">
        <span className="ps-foot-note" data-dirty={dirty || undefined}>
          {isNewCustom ? '填写完成后添加服务' : dirty ? '有未保存的修改' : '已是最新配置'}
        </span>
        {!isNewCustom && (
          testing
            ? <button type="button" className="quiet icon-label" onClick={() => onStop?.()}><Icon name="stop" />停止检测</button>
            : (
              <button type="button" className="quiet icon-label" disabled={busy || !form.base.trim()} onClick={() => void persist(true)}>
                <Icon name="shield" />保存并检测
              </button>
            )
        )}
        <button type="button" className="primary" disabled={busy} onClick={() => void persist(false)}>
          {busy ? '正在保存…' : isNewCustom ? '添加并保存' : '保存配置'}
        </button>
      </footer>
    </div>
  );
}

export function ProviderSettingsWorkbench({ data, reload }) {
  const mobile = isMobileRuntime();
  const phone = useIsPhoneViewport();
  const visibleEntries = useMemo(
    () => (mobile ? filterMobileAgentEntries(data.entries) : data.entries),
    [mobile, data.entries],
  );
  const [query, setQuery] = useState('');
  const [selectedId, setSelectedId] = useState(() => {
    if (typeof window !== 'undefined' && window.innerWidth <= 719) return '';
    return data.provider && visibleEntries.some(e => e.id === data.provider)
      ? data.provider
      : (visibleEntries.find(e => e.api)?.id || visibleEntries[0]?.id || '');
  });
  const [addingCustom, setAddingCustom] = useState(false);
  const [pending, setPending] = useState({});
  const [refreshing, setRefreshing] = useState(false);
  const [switching, setSwitching] = useState(false);
  const [globalError, setGlobalError] = useState('');

  useEffect(() => {
    let diagTimer = null;
    const off = api.onAgentDiagnostic(() => {
      clearTimeout(diagTimer);
      diagTimer = setTimeout(() => {
        void reload().catch(err => setGlobalError(errorText(err)));
      }, 150);
    });
    return () => { clearTimeout(diagTimer); off?.(); };
  }, [reload]);

  useEffect(() => {
    if (phone || addingCustom) return;
    if (!selectedId || !visibleEntries.some(e => e.id === selectedId)) {
      const next = (data.provider && visibleEntries.some(e => e.id === data.provider) && data.provider)
        || visibleEntries.find(e => e.ready)?.id
        || visibleEntries.find(e => e.api)?.id
        || visibleEntries[0]?.id
        || '';
      setSelectedId(next);
    }
  }, [phone, addingCustom, selectedId, visibleEntries, data.provider]);

  const [scope, setScope] = useState('all');
  const term = query.trim().toLowerCase();
  const connectedCount = visibleEntries.filter(isConnected).length;
  const groups = useMemo(() => {
    const cli = !mobile ? visibleEntries.filter(e => !e.api) : [];
    const campus = visibleEntries.filter(e => e.api && e.campus);
    const presets = visibleEntries.filter(e => e.api && !e.campus && e.preset);
    const customs = visibleEntries.filter(e => e.api && !e.campus && !e.preset);
    const filterRows = rows => rows.filter(item => (
      (scope === 'all' || isConnected(item))
      && (!term || `${item.label} ${item.id} ${item.model || ''}`.toLowerCase().includes(term))
    ));
    return [
      { key: 'cli', label: '本机 CLI', rows: filterRows(cli) },
      { key: 'campus', label: '校园网接入', rows: filterRows(campus) },
      { key: 'preset', label: '主流大模型', rows: filterRows(presets) },
      { key: 'custom', label: '自定义与本地服务', rows: filterRows(customs) },
    ].filter(g => g.rows.length > 0);
  }, [visibleEntries, mobile, term, scope]);

  const selectedEntry = !addingCustom ? visibleEntries.find(e => e.id === selectedId) : null;
  const activeDefault = visibleEntries.find(e => e.id === data.provider) || null;
  const showDetailOnPhone = phone && (addingCustom || Boolean(selectedEntry));

  async function runTest(id) {
    setPending(prev => ({ ...prev, [id]: true }));
    setGlobalError('');
    try {
      const res = await api.testConnection(id);
      await reload();
      if (res?.status === 'ready') notify.success(res.message || '连接测试通过');
      else if (res?.status === 'failed') notify.error(res.message || '连接检测未通过');
    } catch (err) {
      const msg = errorText(err);
      setGlobalError(msg);
      notify.error(msg);
    } finally {
      setPending(prev => ({ ...prev, [id]: false }));
    }
  }

  async function setDefault(id) {
    if (switching) return;
    setSwitching(true);
    setGlobalError('');
    try {
      await api.setDefaultAgent(id);
      await reload();
      notify.success(`默认引擎已切换为 ${visibleEntries.find(e => e.id === id)?.label || '纯本地记录'}`);
    } catch (err) {
      const msg = errorText(err);
      setGlobalError(msg);
      notify.error(msg);
    } finally {
      setSwitching(false);
    }
  }

  async function removeCustom(id) {
    await api.removeCustomApi(id);
    if (selectedId === id) setSelectedId(phone ? '' : (visibleEntries.find(e => e.id !== id && e.api)?.id || ''));
    await reload();
    notify.success('已删除自定义服务');
  }

  async function rescan() {
    setRefreshing(true);
    try { await reload(); } catch (err) { setGlobalError(errorText(err)); }
    finally { setRefreshing(false); }
  }

  return (
    <div className="ps-shell" data-phone-view={phone ? (showDetailOnPhone ? 'detail' : 'list') : 'split'}>
      <header className="ps-top-banner">
        <div className="ps-banner-copy">
          <h2>Agent 接入</h2>
          <p className="ps-banner-sub">
            {mobile
              ? '通过 API Key 直连模型服务，可实时预览接口地址并拉取模型列表。'
              : '管理本机 CLI 与 API 服务；停用的服务不会出现在对话模型切换器中。'}
          </p>
        </div>
        {!mobile && (
          <button type="button" className="ps-btn" disabled={refreshing} onClick={() => void rescan()}>
            <Icon name="refresh" className={refreshing ? 'ps-spin' : undefined} />{refreshing ? '扫描中…' : '扫描 CLI'}
          </button>
        )}
      </header>

      <section className="ps-overview" aria-label="引擎概览">
        <button
          type="button"
          className="ps-overview-engine"
          disabled={!activeDefault}
          onClick={() => { setAddingCustom(false); setSelectedId(activeDefault.id); }}
        >
          <span className="ps-avatar ps-avatar-solid" data-logo={providerLogo(activeDefault) ? 'true' : undefined} aria-hidden="true">{activeDefault ? <ProviderMark entry={activeDefault} /> : <Icon name="system" />}</span>
          <span className="ps-overview-copy">
            <small>当前默认引擎</small>
            <strong>{activeDefault ? activeDefault.label : '纯本地模式'}</strong>
            <span>{activeDefault ? (activeDefault.model || '使用默认模型') : '选择一个服务并设为默认后即可使用 AI 功能'}</span>
          </span>
        </button>
        <div className="ps-overview-stat">
          <strong>{connectedCount}<small>/{visibleEntries.length}</small></strong>
          <span>已接入服务</span>
        </div>
        {activeDefault && (
          <button type="button" className="ps-btn ps-clear-default" disabled={switching} onClick={() => void setDefault('')}>
            切换为本地模式
          </button>
        )}
      </section>

      <div className="ps-workbench">
        <aside className="ps-directory" aria-label="模型服务列表">
          <div className="ps-dir-search-wrap">
            <label className="ps-dir-search">
              <Icon name="search" />
              <input
                type="search"
                value={query}
                aria-label="搜索服务商或模型"
                placeholder="搜索服务商或模型…"
                onChange={e => setQuery(e.target.value)}
              />
            </label>
            <div className="ps-segment ps-scope" role="group" aria-label="筛选服务">
              <button type="button" aria-pressed={scope === 'all'} onClick={() => setScope('all')}>全部 {visibleEntries.length}</button>
              <button type="button" aria-pressed={scope === 'connected'} onClick={() => setScope('connected')}>已接入 {connectedCount}</button>
            </div>
          </div>

          <div className="ps-dir-scroll">
            {groups.map(group => (
              <div key={group.key} className="ps-dir-group">
                <div className="ps-dir-group-title"><span>{group.label}</span><span>{group.rows.length}</span></div>
                {group.rows.map(item => {
                  const active = !addingCustom && selectedId === item.id;
                  const meta = statusMeta(item, pending[item.id]);
                  return (
                    <button
                      key={item.id}
                      type="button"
                      className="ps-dir-row"
                      aria-current={active || undefined}
                      data-active={active || undefined}
                      data-tone={meta.tone}
                      data-disabled={item.api && item.enabled === false ? 'true' : undefined}
                      onClick={() => {
                        setAddingCustom(false);
                        setSelectedId(item.id);
                      }}
                    >
                      <span className="ps-row-avatar" data-cli={!item.api || undefined} data-logo={providerLogo(item) ? 'true' : undefined} aria-hidden="true"><ProviderMark entry={item} /></span>
                      <span className="ps-row-copy">
                        <span className="ps-row-title">
                          <strong>{item.label}</strong>
                          {data.provider === item.id && <em className="ps-row-default">默认</em>}
                        </span>
                        <span className="ps-row-meta" data-tone={meta.tone}>
                          <i aria-hidden="true" />
                          <span>{item.model && item.ready && item.enabled !== false && (meta.tone === 'ready' || meta.tone === 'configured') ? item.model : meta.text}</span>
                        </span>
                      </span>
                      <Icon name="chevronRight" className="ps-row-chevron" />
                    </button>
                  );
                })}
              </div>
            ))}
            {!groups.length && <p className="muted ps-dir-empty">{scope === 'connected' && !term ? '还没有已接入的服务' : '未找到匹配服务'}</p>}
          </div>

          <div className="ps-dir-foot">
            <button
              type="button"
              className="ps-add-btn"
              data-active={addingCustom || undefined}
              onClick={() => {
                setSelectedId('');
                setAddingCustom(true);
              }}
            >
              <Icon name="plus" />
              <span>添加自定义服务</span>
            </button>
          </div>
        </aside>

        <div className="ps-detail-pane">
          {addingCustom ? (
            <ApiDetailPanel
              key="__new_custom__"
              isNewCustom
              autoDefault={mobile && !data.provider}
              phone={phone}
              onBack={() => setAddingCustom(false)}
              onSaved={async nextId => {
                await reload();
                setAddingCustom(false);
                if (nextId) setSelectedId(nextId);
              }}
              onTest={runTest}
              onStop={() => {}}
            />
          ) : selectedEntry ? (
            isTokenShark(selectedEntry.id) ? (
              <TokenSharkSetup
                key={selectedEntry.id}
                entry={selectedEntry}
                isDefault={data.provider === selectedEntry.id}
                hasDefault={(data.entries || []).some(item => item.ready && (data.provider ? item.id === data.provider : item.id !== selectedEntry.id && item.enabled !== false))}
                phone={phone}
                meta={statusMeta(selectedEntry, false)}
                Hero={DetailHero}
                Card={PanelCard}
                onBack={() => setSelectedId('')}
                onSaved={async () => { await reload(); }}
                onSetDefault={() => void setDefault(selectedEntry.id)}
              />
            ) : selectedEntry.api ? (
              <ApiDetailPanel
                key={selectedEntry.id}
                entry={selectedEntry}
                isDefault={data.provider === selectedEntry.id}
                autoDefault={mobile && !data.provider}
                testing={Boolean(pending[selectedEntry.id] || selectedEntry.test?.status === 'running')}
                phone={phone}
                onBack={() => setSelectedId('')}
                onSaved={async () => { await reload(); }}
                onTest={runTest}
                onStop={() => void api.stopConnectionTest(selectedEntry.id).catch(() => {})}
                onSetDefault={() => void setDefault(selectedEntry.id)}
                onRemoveCustom={removeCustom}
              />
            ) : (
              <CliDetailPanel
                key={selectedEntry.id}
                entry={selectedEntry}
                isDefault={data.provider === selectedEntry.id}
                testing={Boolean(pending[selectedEntry.id] || selectedEntry.test?.status === 'running')}
                phone={phone}
                onBack={() => setSelectedId('')}
                onTest={() => void runTest(selectedEntry.id)}
                onStop={() => void api.stopConnectionTest(selectedEntry.id).catch(() => {})}
                onSetDefault={() => void setDefault(selectedEntry.id)}
                onSaved={reload}
                onRescan={() => void rescan()}
              />
            )
          ) : (
            <div className="ps-empty-detail">
              <Icon name="connection" />
              <p>从左侧选择一个模型服务进行配置</p>
            </div>
          )}
        </div>
      </div>

      {globalError && <p className="ps-inline-error" role="alert">{globalError}</p>}
    </div>
  );
}
