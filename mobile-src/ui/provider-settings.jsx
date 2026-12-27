import { useEffect, useMemo, useRef, useState } from 'react';
import { Icon } from '../icons.jsx';
import { notify } from './toast.jsx';
import { filterMobileAgentEntries, isMobileRuntime } from '../platform.mjs';
import { classifyApiError, isCampusOrLanHost, resolveApiEndpoint } from '../../desktop/api-presets.mjs';
import './provider-settings.css';

const api = window.recorder;
const errorText = error => String(error?.message || error || '').replace(/^Error invoking remote method '[^']+': Error: /, '');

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

  return (
    <div className="ps-field">
      <div className="ps-field-head">
        <label htmlFor="ps-api-key">API Key</label>
        <span className="ps-key-badge" data-saved={hasSavedKey && !clearKey ? 'true' : undefined}>
          {clearKey ? '保存后清除' : hasSavedKey ? '已安全保存' : '未填写'}
        </span>
      </div>
      <div className="ps-key-row">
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
          className="quiet ps-aux-btn"
          disabled={disabled || clearKey}
          aria-pressed={revealed}
          aria-label={revealed ? '隐藏 API Key' : '显示 API Key'}
          onClick={() => setRevealed(v => !v)}
        >
          <Icon name="eye" />
          <span>{revealed ? '隐藏' : '显示'}</span>
        </button>
        <button
          type="button"
          className="quiet ps-aux-btn"
          disabled={disabled}
          onClick={() => void handlePaste()}
        >
          <Icon name="copy" />
          <span>粘贴</span>
        </button>
      </div>
      {hasSavedKey && (
        <label className="ps-check-inline">
          <input
            type="checkbox"
            checked={clearKey}
            disabled={disabled}
            onChange={e => {
              onToggleClear(e.target.checked);
              if (e.target.checked) onChange('');
            }}
          />
          <span>移除已保存的 API Key</span>
        </label>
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

function CliDetailPanel({ entry, isDefault, testing, onTest, onStop, onSetDefault, onSaved }) {
  const [model, setModel] = useState(entry.model || '');
  const [models, setModels] = useState([]);
  const [loading, setLoading] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const cliModelSeq = useRef(0);
  const meta = statusMeta(entry, testing);

  useEffect(() => {
    cliModelSeq.current += 1;
    setModel(entry.model || '');
    setError('');
    setModels([]);
  }, [entry.id, entry.model]);

  async function fetchCliModels(forceRefresh = false) {
    const seq = ++cliModelSeq.current;
    setLoading(true);
    setError('');
    try {
      const res = await api.listCliModels?.(entry.id, forceRefresh ? { forceRefresh: true } : undefined);
      if (seq !== cliModelSeq.current) return;
      setModels([...new Set(Array.isArray(res) ? res : [])]);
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
      await api.configureCliModel(entry.id, model);
      notify.success(`已更新 ${entry.label} 默认模型`);
      await onSaved();
    } catch (err) {
      setError(errorText(err));
    } finally {
      setBusy(false);
    }
  }

  return (
    <form className="ps-detail-body" onSubmit={saveModel}>
      <header className="ps-detail-head">
        <div className="ps-detail-title-group">
          <span className="ps-avatar" data-cli="true">{providerMonogram(entry)}</span>
          <div>
            <div className="ps-title-line">
              <h3>{entry.label}</h3>
              <span className="ps-proto-badge">本机 CLI</span>
              {isDefault && <span className="ps-default-badge">默认</span>}
            </div>
            <p className="ps-status-line" data-tone={meta.tone}>
              <i aria-hidden="true" />
              <span>{meta.text}</span>
            </p>
          </div>
        </div>
        <div className="ps-head-actions">
          {entry.installed && !isDefault && (
            <button type="button" className="quiet" disabled={testing || busy} onClick={onSetDefault}>
              设为默认
            </button>
          )}
          {entry.installed && (
            testing
              ? <button type="button" className="quiet" onClick={onStop}>停止检测</button>
              : <button type="button" className="quiet" disabled={busy} onClick={onTest}>检测连接</button>
          )}
        </div>
      </header>

      <section className="ps-card">
        <div className="ps-card-head">
          <h4>CLI 默认模型</h4>
          <button type="button" className="quiet icon-label" disabled={loading || !entry.installed} onClick={() => void fetchCliModels(true)}>
            <Icon name="refresh" />{loading ? '读取中…' : '读取模型'}
          </button>
        </div>
        <div className="ps-field">
          <label htmlFor="ps-cli-model">模型名或别名（留空使用 CLI 默认）</label>
          <input
            id="ps-cli-model"
            maxLength={200}
            value={model}
            disabled={!entry.installed || busy}
            placeholder="例如 sonnet / o3 / gemini-2.5-pro"
            onChange={e => setModel(e.target.value)}
          />
        </div>
        {models.length > 0 && (
          <div className="ps-model-chips">
            {models.slice(0, 16).map(id => (
              <button
                key={id}
                type="button"
                className="ps-chip"
                data-active={model === id || undefined}
                onClick={() => setModel(id)}
              >
                {id}
              </button>
            ))}
          </div>
        )}
        {error && <p className="ps-inline-error" role="alert">{error}</p>}
        <div className="ps-card-foot">
          <button type="submit" className="primary" disabled={!entry.installed || busy}>
            {busy ? '正在保存…' : '保存模型'}
          </button>
        </div>
      </section>

      {entry.test?.stages && <DiagnosticChecklist test={entry.test} local />}
    </form>
  );
}

function DiagnosticChecklist({ test, local = false }) {
  const [expanded, setExpanded] = useState(test?.status === 'failed');
  useEffect(() => {
    if (test?.status === 'failed') setExpanded(true);
  }, [test?.status]);
  if (!test?.stages && !test?.message) return null;

  const diag = test?.status === 'failed' ? classifyApiError(test?.message || test?.stages?.generation?.message || '') : null;
  const stageLabels = {
    availability: local ? '安装' : '配置',
    auth: local ? '登录' : '鉴权',
    generation: '生成响应',
    cancel: '中断能力',
  };

  return (
    <div className="ps-diag-box" data-status={test.status}>
      <button type="button" className="ps-diag-summary" onClick={() => setExpanded(v => !v)} aria-expanded={expanded}>
        <span className="ps-diag-dot" aria-hidden="true" />
        <strong>
          {test.status === 'ready'
            ? (test.latencyMs ? `连接就绪 · 延迟 ${test.latencyMs} ms` : '连接与解析测试通过')
            : test.status === 'running'
              ? '正在进行连接与中断探测…'
              : test.status === 'cancelled'
                ? '已停止连接检测'
                : (diag?.summary || test.message || '部分检测未通过')}
        </strong>
        <Icon name={expanded ? 'chevronDown' : 'chevronRight'} />
      </button>
      {diag?.hint && <p className="ps-diag-hint">{diag.hint}</p>}
      {expanded && test.stages && (
        <dl className="ps-diag-grid">
          {Object.entries(stageLabels).map(([key, label]) => {
            const st = test.stages[key];
            return (
              <div key={key} data-status={st?.status}>
                <dt>{label}</dt>
                <dd>{st?.message || ({ running: '检测中', passed: '通过', failed: '失败', cancelled: '已停止' }[st?.status] || '待检')}</dd>
              </div>
            );
          })}
        </dl>
      )}
    </div>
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

  return (
    <div className="ps-detail-shell" ref={detailTopRef}>
      <header className="ps-detail-head">
        <div className="ps-detail-title-group">
          {phone && (
            <button type="button" className="quiet icon-only-btn ps-back-btn" aria-label="返回服务列表" onClick={onBack}>
              <Icon name="back" />
            </button>
          )}
          <span className="ps-avatar" data-enabled={form.enabled ? 'true' : 'false'}>
            {isNewCustom ? '+' : providerMonogram(entry)}
          </span>
          <div className="ps-title-stack">
            <div className="ps-title-line">
              <h3>{isNewCustom ? '添加自定义服务' : entry.label}</h3>
              <span className="ps-proto-badge">{form.protocol === 'anthropic' ? 'Anthropic' : 'OpenAI'}</span>
              {!isNewCustom && isDefault && <span className="ps-default-badge">默认</span>}
            </div>
            <p className="ps-status-line" data-tone={meta.tone}>
              <i aria-hidden="true" />
              <span>{meta.text}</span>
            </p>
          </div>
        </div>
        <div className="ps-head-actions">
          {!isNewCustom && entry.custom && onRemoveCustom && (
            <button
              type="button"
              className={confirmDelete ? 'quiet ps-danger-btn' : 'quiet icon-only-btn'}
              disabled={busy || testing}
              aria-label={confirmDelete ? '确认删除服务' : '删除自定义服务'}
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
          {!isNewCustom && (
            <label className="ps-switch-wrap" title={form.enabled ? '停用后将从聊天模型切换器中隐藏' : '启用后可用于对话与翻译'}>
              <input
                type="checkbox"
                role="switch"
                checked={form.enabled}
                disabled={busy}
                onChange={e => void toggleEnabled(e.target.checked)}
              />
              <span className="ps-switch-label">{form.enabled ? '已启用' : '已停用'}</span>
            </label>
          )}
        </div>
      </header>

      <div className="ps-detail-body">
        {entry?.campus && (
          <div className="ps-info-banner" role="note">
            <Icon name="shield" />
            <p>{entry.hint || '需连接校园网或校园 VPN。'}</p>
          </div>
        )}

        {showTemplates && (
          <div className="ps-template-strip" aria-label="快捷兼容服务模板">
            {CUSTOM_TEMPLATES.map(tpl => (
              <button
                key={tpl.label}
                type="button"
                className="ps-chip"
                onClick={() => setForm(prev => ({
                  ...prev,
                  label: isNewCustom ? (prev.label || tpl.label) : prev.label,
                  base: tpl.base,
                  protocol: tpl.protocol,
                  model: tpl.model,
                  models: prev.models.includes(tpl.model) ? prev.models : [tpl.model, ...prev.models],
                }))}
              >
                {tpl.label}
              </button>
            ))}
          </div>
        )}

        <section className="ps-card">
          <div className="ps-card-head">
            <h4>连接凭据</h4>
            {!isNewCustom && entry.ready && !isDefault && form.enabled && (
              <button type="button" className="quiet" disabled={busy || testing} onClick={onSetDefault}>
                设为默认引擎
              </button>
            )}
          </div>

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
                <label htmlFor="ps-protocol">接口协议</label>
                <select
                  id="ps-protocol"
                  value={form.protocol}
                  disabled={busy}
                  onChange={e => setForm(prev => ({ ...prev, protocol: e.target.value }))}
                >
                  <option value="openai">OpenAI 兼容（/chat/completions）</option>
                  <option value="anthropic">Anthropic 兼容（/messages）</option>
                </select>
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
            <input
              id="ps-base-url"
              type="url"
              autoCapitalize="none"
              autoCorrect="off"
              spellCheck={false}
              disabled={busy}
              value={form.base}
              placeholder={entry?.placeholderBase || 'https://api.example.com/v1'}
              onChange={e => setForm(prev => ({ ...prev, base: e.target.value }))}
            />
            <EndpointPreview
              id={isNewCustom ? 'custom' : entry.id}
              base={form.base}
              protocol={form.protocol}
            />
          </div>

          {!isNewCustom && <DiagnosticChecklist test={entry.test} />}
        </section>

        <section className="ps-card">
          <div className="ps-card-head">
            <div>
              <h4>模型管理</h4>
              <span className="ps-sub-count">已添加 {pinnedModels.length} 个</span>
            </div>
            <div className="ps-card-head-actions">
              <button type="button" className="quiet icon-label" disabled={fetchingModels || busy} onClick={() => void fetchModels()}>
                <Icon name="refresh" />{fetchingModels ? '获取中…' : '获取模型列表'}
              </button>
              <button type="button" className="quiet" onClick={() => setPickerOpen(v => !v)}>
                {pickerOpen ? '收起列表' : '浏览'}
              </button>
            </div>
          </div>

          <div className="ps-manual-model-row">
            <input
              type="text"
              autoCapitalize="none"
              autoCorrect="off"
              spellCheck={false}
              maxLength={240}
              value={manualModel}
              placeholder="手动输入模型 ID 添加，如 deepseek-reasoner"
              onChange={e => setManualModel(e.target.value)}
              onKeyDown={e => {
                if (e.key === 'Enter' && !e.nativeEvent?.isComposing) {
                  e.preventDefault();
                  addManualModel();
                }
              }}
            />
            <button type="button" className="quiet" disabled={!manualModel.trim()} onClick={addManualModel}>
              <Icon name="plus" />添加
            </button>
          </div>

          {fetchError && <p className="ps-inline-warn" role="status">{fetchError}</p>}

          {pinnedModels.length > 0 && (
            <ul className="ps-pinned-list" aria-label="已添加的模型">
              {pinnedModels.map(id => {
                const isPrimary = form.model === id;
                return (
                  <li key={id} className="ps-pinned-item" data-primary={isPrimary || undefined}>
                    <button
                      type="button"
                      className="ps-pinned-select"
                      onClick={() => setForm(prev => ({ ...prev, model: id }))}
                      title="设为该服务的默认模型"
                    >
                      <Icon name={isPrimary ? 'check' : 'star'} />
                      <code>{id}</code>
                      {isPrimary && <span className="ps-mini-badge">默认</span>}
                    </button>
                    {pinnedModels.length > 1 && (
                      <button
                        type="button"
                        className="quiet icon-only-btn ps-remove-model"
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
          )}

          {pickerOpen && (
            <div className="ps-model-picker">
              <label className="ps-picker-search">
                <Icon name="search" />
                <input
                  type="search"
                  value={pickerQuery}
                  placeholder={discovered.length ? `在 ${discovered.length} 个模型中搜索…` : '搜索常用模型预设…'}
                  onChange={e => setPickerQuery(e.target.value)}
                />
              </label>
              <div className="ps-picker-list">
                {filteredDiscovered.slice(0, 80).map(id => {
                  const added = pinnedModels.includes(id);
                  return (
                    <button
                      key={id}
                      type="button"
                      className="ps-picker-row"
                      data-added={added || undefined}
                      onClick={() => togglePinnedModel(id)}
                    >
                      <code>{id}</code>
                      <span className="ps-picker-meta">
                        {id === recommended && <em>推荐</em>}
                        <span>{added ? '已添加' : '+ 添加'}</span>
                      </span>
                    </button>
                  );
                })}
                {!filteredDiscovered.length && <p className="muted ps-picker-empty">没有匹配的模型，可直接在上方输入框手动添加。</p>}
              </div>
            </div>
          )}
        </section>

        {saveError && <p className="ps-inline-error" role="alert">{saveError}</p>}
      </div>

      <footer className="ps-sticky-footer">
        {!isNewCustom && (
          testing
            ? <button type="button" className="quiet" onClick={() => onStop?.()}>停止检测</button>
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

  const term = query.trim().toLowerCase();
  const groups = useMemo(() => {
    const cli = !mobile ? visibleEntries.filter(e => !e.api) : [];
    const campus = visibleEntries.filter(e => e.api && e.campus);
    const presets = visibleEntries.filter(e => e.api && !e.campus && e.preset);
    const customs = visibleEntries.filter(e => e.api && !e.campus && !e.preset);
    const filterRows = rows => rows.filter(item => (
      !term || `${item.label} ${item.id} ${item.model || ''}`.toLowerCase().includes(term)
    ));
    return [
      { key: 'cli', label: '本机 CLI', rows: filterRows(cli) },
      { key: 'campus', label: '校园网接入', rows: filterRows(campus) },
      { key: 'preset', label: '主流大模型', rows: filterRows(presets) },
      { key: 'custom', label: '自定义与本地服务', rows: filterRows(customs) },
    ].filter(g => g.rows.length > 0);
  }, [visibleEntries, mobile, term]);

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

  return (
    <div className="ps-shell" data-phone-view={phone ? (showDetailOnPhone ? 'detail' : 'list') : 'split'}>
      <header className="ps-top-banner">
        <div>
          <h2>Agent 接入</h2>
          <p className="ps-banner-sub">
            {mobile
              ? '手机与平板端采用 API Key 直连模式，支持端点实时预览与模型拉取。'
              : '管理本机 CLI 与 API 服务；停用的服务不会出现在对话模型切换器中。'}
          </p>
        </div>
        <div className="ps-banner-right">
          <div className="ps-default-summary">
            <span>默认引擎</span>
            <strong>{activeDefault ? activeDefault.label : '未选择'}</strong>
            {activeDefault && (
              <button type="button" className="quiet ps-clear-default" disabled={switching} onClick={() => void setDefault('')}>
                切换本地
              </button>
            )}
          </div>
          {!mobile && (
            <button
              type="button"
              className="quiet icon-label"
              disabled={refreshing}
              onClick={async () => {
                setRefreshing(true);
                try { await reload(); } catch (err) { setGlobalError(errorText(err)); }
                finally { setRefreshing(false); }
              }}
            >
              <Icon name="refresh" />{refreshing ? '扫描中…' : '扫描 CLI'}
            </button>
          )}
        </div>
      </header>

      <div className="ps-workbench">
        <aside className="ps-directory" aria-label="模型服务列表">
          <div className="ps-dir-search-wrap">
            <label className="ps-dir-search">
              <Icon name="search" />
              <input
                type="search"
                value={query}
                placeholder="搜索服务商或模型…"
                onChange={e => setQuery(e.target.value)}
              />
            </label>
          </div>

          <div className="ps-dir-scroll">
            {groups.map(group => (
              <div key={group.key} className="ps-dir-group">
                <div className="ps-dir-group-title">{group.label}</div>
                {group.rows.map(item => {
                  const active = !addingCustom && selectedId === item.id;
                  const meta = statusMeta(item, pending[item.id]);
                  return (
                    <button
                      key={item.id}
                      type="button"
                      className="ps-dir-row"
                      data-active={active || undefined}
                      data-disabled={item.api && item.enabled === false ? 'true' : undefined}
                      onClick={() => {
                        setAddingCustom(false);
                        setSelectedId(item.id);
                      }}
                    >
                      <span className="ps-row-avatar" data-cli={!item.api || undefined}>{providerMonogram(item)}</span>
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
            {!groups.length && <p className="muted ps-dir-empty">未找到匹配服务</p>}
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
            selectedEntry.api ? (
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
                onTest={() => void runTest(selectedEntry.id)}
                onStop={() => void api.stopConnectionTest(selectedEntry.id).catch(() => {})}
                onSetDefault={() => void setDefault(selectedEntry.id)}
                onSaved={reload}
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
