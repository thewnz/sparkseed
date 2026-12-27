import { useEffect, useMemo, useRef, useState } from 'react';
import { Icon } from '../icons.jsx';
import { FloatingPopover } from './floating.jsx';
import { notify } from './toast.jsx';
import { safeGet, safeSet } from '../safe-storage.mjs';
import { isMobileRuntime } from '../platform.mjs';

const api = window.recorder;
export const CLI_PROVIDER_IDS = new Set(['codex', 'claude', 'kimi', 'agy']);

const CLI_DEFAULT_MODEL_NAMES = {
  codex: 'CLI 默认',
  claude: 'CLI 默认',
  kimi: 'CLI 默认',
  agy: 'CLI 默认',
};

export function resolveDisplayModel(entry, provider) {
  if (!entry && !provider) return '选择模型';
  const explicit = String(entry?.model || '').trim();
  if (explicit) return explicit;
  const id = entry?.id || provider || '';
  if (CLI_DEFAULT_MODEL_NAMES[id]) return CLI_DEFAULT_MODEL_NAMES[id];
  if (entry?.defaultModel) return entry.defaultModel;
  return entry?.label || id || '选择模型';
}

export function estimateTokens(text) {
  const s = String(text || '');
  if (!s) return 0;
  let cjk = 0;
  for (let i = 0; i < s.length; i++) {
    const code = s.charCodeAt(i);
    if (code >= 0x3000 && code <= 0x9fff) cjk++;
  }
  const rest = s.length - cjk;
  return Math.ceil(cjk * 0.68 + rest / 3.8);
}

export function contextLimitFor(provider, model) {
  const probe = `${provider || ''} ${model || ''}`.toLowerCase();
  if (/gemini/.test(probe)) return 1_000_000;
  if (/gpt-[6-9]|gpt-5|codex|claude|sonnet|opus|haiku|o3|o4/.test(probe)) return 200_000;
  if (/k3|glm-[5-9]|deepseek-v[4-9]|qwen3\.[5-9]|qwen[4-9]/.test(probe)) return 200_000;
  if (/gpt-4|deepseek|kimi|qwen|glm|minimax/.test(probe)) return 128_000;
  return 128_000;
}

export function formatCompactTokens(n) {
  const num = Number(n) || 0;
  if (num >= 1_000_000) return (num / 1_000_000).toFixed(num % 1_000_000 === 0 ? 0 : 1) + 'M';
  if (num >= 1_000) return (num / 1_000).toFixed(num >= 10_000 ? 0 : 1) + 'K';
  return String(num);
}

const EFFORT_OPTIONS = [
  ['low', '低'],
  ['medium', '中'],
  ['high', '高'],
  ['xhigh', '极高'],
];

export function useThinkingEffort() {
  const [effort, setEffort] = useState(() => safeGet('sparkseed.agent.effort') || 'medium');
  function updateEffort(next) {
    setEffort(next);
    safeSet('sparkseed.agent.effort', next);
    window.dispatchEvent(new CustomEvent('sparkseed:effort-changed', { detail: next }));
  }
  useEffect(() => {
    const onSync = event => {
      if (event?.detail) setEffort(event.detail);
    };
    window.addEventListener('sparkseed:effort-changed', onSync);
    return () => window.removeEventListener('sparkseed:effort-changed', onSync);
  }, []);
  const label = EFFORT_OPTIONS.find(([id]) => id === effort)?.[1] || '中';
  return { effort, label, setEffort: updateEffort };
}

export function ReasoningEffortPill({ disabled = false }) {
  const { effort, label, setEffort } = useThinkingEffort();
  const idx = Math.max(0, EFFORT_OPTIONS.findIndex(([id]) => id === effort));

  function cycle() {
    const next = EFFORT_OPTIONS[(idx + 1) % EFFORT_OPTIONS.length][0];
    setEffort(next);
  }

  return (
    <button
      type="button"
      className="quiet cc-effort-pill"
      data-effort={effort}
      disabled={disabled}
      title="点击切换思考强度（低 / 中 / 高 / 极高）"
      onClick={cycle}
    >
      <Icon name="spark" />
      <span>思考：{label}</span>
    </button>
  );
}

export function ContextTokenMeter({ historyTokens = 0, draftTokens = 0, limit = 128_000 }) {
  const total = historyTokens + draftTokens;
  const pct = Math.min(100, Math.round((total / Math.max(1, limit)) * 100));
  const level = pct >= 90 ? 'danger' : pct >= 70 ? 'warn' : 'ok';

  return (
    <span
      className="cc-token-meter"
      title={`Token 估算：历史 ${historyTokens} + 当前输入 ${draftTokens} = ${total} tokens / 上下文上限 ${formatCompactTokens(limit)}`}
    >
      <span className="cc-context-bar" aria-hidden="true">
        <span
          className="cc-context-fill"
          data-level={level}
          style={{ width: `${Math.max(total > 0 ? 4 : 0, pct)}%` }}
        />
      </span>
      <span className="cc-context-pct">{pct}%</span>
      <span className="cc-token-count">
        <strong>{formatCompactTokens(total)}</strong>/{formatCompactTokens(limit)}
      </span>
    </span>
  );
}

export function ModelPickerPill({
  entries = [],
  provider = '',
  disabled = false,
  onOpenSettings,
  onRefreshSettings,
}) {
  const [open, setOpen] = useState(false);
  const [modelList, setModelList] = useState([]);
  const [loading, setLoading] = useState(false);
  const [switching, setSwitching] = useState(false);
  const { effort, label: effortLabel, setEffort } = useThinkingEffort();

  const mobile = isMobileRuntime();
  const activeEntry = useMemo(
    () => entries.find(e => e.id === provider && (!mobile || !CLI_PROVIDER_IDS.has(e.id))) || null,
    [entries, provider, mobile],
  );
  const availableEntries = useMemo(
    () => entries.filter(e => (
      e.enabled !== false
      && (mobile ? (e.api !== false && !CLI_PROVIDER_IDS.has(e.id) && e.ready) : (e.installed || e.ready))
    )),
    [entries, mobile],
  );
  const displayModel = resolveDisplayModel(activeEntry, provider);
  const isReady = Boolean(activeEntry?.ready || (!mobile && activeEntry?.installed));

  const fetchSeqRef = useRef(0);
  async function fetchModels(targetId = provider, forceRefresh = false) {
    if (!targetId) return;
    const seq = ++fetchSeqRef.current;
    setLoading(true);
    try {
      const isCli = !mobile && CLI_PROVIDER_IDS.has(targetId);
      const res = isCli
        ? await api.listCliModels?.(targetId, forceRefresh ? { forceRefresh: true } : undefined)
        : await api.listApiModels?.(targetId);
      if (seq !== fetchSeqRef.current) return;
      const list = Array.isArray(res) ? res : (Array.isArray(res?.models) ? res.models : []);
      setModelList([...new Set(list)].filter(Boolean));
    } catch {
      if (seq === fetchSeqRef.current) setModelList([]);
    } finally {
      if (seq === fetchSeqRef.current) setLoading(false);
    }
  }

  useEffect(() => {
    if (!open || !provider) return;
    if (Array.isArray(activeEntry?.models) && activeEntry.models.length > 0) {
      setModelList([...new Set([activeEntry.model, ...activeEntry.models].filter(Boolean))]);
    } else {
      void fetchModels(provider);
    }
  }, [open, provider, activeEntry?.id, activeEntry?.model, activeEntry?.models]);

  async function handleSelectProvider(nextId) {
    if (!nextId || nextId === provider || switching) return;
    setSwitching(true);
    try {
      await api.setDefaultAgent?.(nextId);
      await onRefreshSettings?.();
      const target = entries.find(e => e.id === nextId);
      notify.success(`已切换至 ${resolveDisplayModel(target, nextId)}`);
    } catch (err) {
      notify.error(err?.message || '切换引擎失败');
    } finally {
      setSwitching(false);
    }
  }

  async function handleSelectModel(nextModel) {
    if (!provider || switching) return;
    setSwitching(true);
    try {
      if (!mobile && CLI_PROVIDER_IDS.has(provider)) {
        await api.configureCliModel?.(provider, nextModel);
      } else {
        await api.configureApi?.(provider, {
          label: activeEntry?.label,
          protocol: activeEntry?.protocol,
          base: activeEntry?.base || '',
          model: nextModel,
          models: activeEntry?.models,
          enabled: activeEntry?.enabled,
          key: '',
          clearKey: false,
        });
      }
      await onRefreshSettings?.();
      setOpen(false);
      notify.success(`已切换模型为 ${nextModel || CLI_DEFAULT_MODEL_NAMES[provider] || '默认模型'}`);
    } catch (err) {
      notify.error(err?.message || '切换模型失败');
    } finally {
      setSwitching(false);
    }
  }

  return (
    <FloatingPopover
      open={open}
      onOpenChange={setOpen}
      placement="top-start"
      className="cc-model-popover"
      trigger={
        <button
          type="button"
          className="quiet cc-model-trigger"
          disabled={disabled}
          title={activeEntry ? `当前模型：${displayModel} · 思考强度：${effortLabel}（${activeEntry.label}）` : '选择对话模型与思考强度'}
        >
          <span className={`cc-dot${isReady ? ' is-ready' : ''}`} aria-hidden="true" />
          <span className="cc-model-name">{displayModel}</span>
          <span className="cc-effort-badge" data-effort={effort}>{effortLabel}</span>
          <Icon name="chevronDown" />
        </button>
      }
    >
      <div className="cc-model-popover-body">
        <div className="cc-model-section">
          <div className="cc-model-head">
            <span>思考强度</span>
            <span className="muted">{effortLabel}</span>
          </div>
          <div className="segmented-pills cc-effort-segment" role="group" aria-label="思考强度选择">
            {EFFORT_OPTIONS.map(([id, text]) => (
              <button
                key={id}
                type="button"
                className="quiet"
                aria-pressed={effort === id}
                onClick={() => {
                  setEffort(id);
                  notify.info(`思考强度已设为「${text}」`);
                }}
              >
                {text}
              </button>
            ))}
          </div>
        </div>

        <div className="cc-model-section">
          <div className="cc-model-head">
            <span>接入来源</span>
            <button
              type="button"
              className="quiet"
              onClick={() => {
                setOpen(false);
                onOpenSettings?.('agents');
              }}
            >
              管理接入
            </button>
          </div>
          <div className="cc-model-chips">
            {availableEntries.length > 0 ? availableEntries.map(item => (
              <button
                key={item.id}
                type="button"
                className="filter-pill"
                aria-pressed={item.id === provider}
                disabled={switching}
                onClick={() => void handleSelectProvider(item.id)}
              >
                {item.label}
              </button>
            )) : <span className="muted">暂无可用引擎，请先接入</span>}
          </div>
        </div>

        {provider && (
          <div className="cc-model-section">
            <div className="cc-model-head">
              <span>选择模型型号</span>
              <button
                type="button"
                className="quiet icon-label"
                disabled={loading}
                onClick={() => void fetchModels(provider, true)}
              >
                <Icon name="refresh" />{loading ? '读取中…' : '读取模型'}
              </button>
            </div>
            <div className="cc-model-list">
              {modelList.map(m => {
                const isActive = (activeEntry?.model || CLI_DEFAULT_MODEL_NAMES[provider]) === m;
                return (
                  <button
                    key={m}
                    type="button"
                    className="quiet cc-model-item"
                    aria-pressed={isActive}
                    disabled={switching}
                    onClick={() => void handleSelectModel(m)}
                  >
                    <span>{m}</span>
                    {isActive && <Icon name="check" />}
                  </button>
                );
              })}
              {!loading && !modelList.length && (
                <p className="muted cc-model-empty">点击「读取模型」拉取可用模型型号</p>
              )}
            </div>
          </div>
        )}
      </div>
    </FloatingPopover>
  );
}
