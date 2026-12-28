import { useEffect, useRef, useState } from 'react';
import { Icon } from '../icons.jsx';
import { errorText } from '../ui-utils.mjs';
import { notify } from './toast.jsx';
import { resolveApiEndpoint } from '../../desktop/api-presets.mjs';
import {
  TOKENSHARK_BASE,
  TOKENSHARK_ID,
  TOKENSHARK_KEYS,
  TOKENSHARK_MODEL_IDS,
  TOKENSHARK_MODEL_STORE,
  TOKENSHARK_OFFLINE_HINT,
  TOKENSHARK_OFFLINE_TITLE,
  TOKENSHARK_QUOTA,
  classifyTokenSharkError,
  connectTokenShark,
  inspectTokenSharkKey,
  isTokenSharkMediaModel,
  normalizeTokenSharkOptions,
  tokenSharkModelInfo,
  validateTokenSharkOptions,
} from '../../desktop/tokenshark.mjs';

const api = window.recorder;

const formOptions = options => ({
  maxTokens: options?.maxTokens ? String(options.maxTokens) : '',
  temperature: options?.temperature === undefined || options?.temperature === null ? '' : String(options.temperature),
});

async function openPage(url) {
  try {
    if (api.openSourceLink) await api.openSourceLink(url);
    else window.open(url, '_blank', 'noopener,noreferrer');
  } catch (err) {
    notify.error(errorText(err) || '无法打开平台页面');
  }
}

function NetworkStatus({ network, onRetry }) {
  const state = network.state;
  const copy = {
    checking: ['正在检查校园网…', 'Token鲨需要在校园网内使用。'],
    online: ['已连上校园网', '可以正常使用 Token鲨。'],
    offline: [TOKENSHARK_OFFLINE_TITLE, TOKENSHARK_OFFLINE_HINT],
    unknown: ['暂时无法确认网络', '如果接下来连接失败，请连接校园 Wi-Fi 或登录学校 VPN 客户端。'],
  }[state] || ['正在检查校园网…', ''];
  return (
    <section className="ts-network" data-state={state} role="status" aria-live="polite">
      <span className="ts-network-icon" aria-hidden="true"><Icon name={state === 'online' ? 'check' : 'wifi'} /></span>
      <div className="ts-network-copy">
        <strong>{copy[0]}</strong>
        <p>{copy[1]}</p>
      </div>
      <button type="button" className="ps-btn" disabled={state === 'checking'} onClick={onRetry}>
        <Icon name="refresh" className={state === 'checking' ? 'ps-spin' : undefined} />
        {state === 'offline' ? '重试' : '重新检查'}
      </button>
    </section>
  );
}

function ModelPicker({ models, current, disabled, onPick, note }) {
  const [query, setQuery] = useState('');
  const [all, setAll] = useState(false);
  const term = query.trim();
  const matched = models.filter(id => !term || id.toLowerCase().includes(term.toLowerCase()));
  const shown = all || term ? matched.slice(0, 40) : matched.slice(0, 6);
  const custom = term && !models.includes(term);
  const pickCustom = () => {
    if (!term) return;
    if (isTokenSharkMediaModel(term)) {
      notify.error(`${term} 是视频生成模型，不能用于对话。`);
      return;
    }
    onPick(term);
  };
  return (
    <div className="ts-picker">
      {note && <p className="ps-endpoint-hint">{note}</p>}
      <div className="ts-models" role="group" aria-label="选择模型">
        {shown.map(id => {
          const tag = tokenSharkModelInfo(id)?.tags[0];
          return (
            <button key={id} type="button" className="ts-model" aria-pressed={id === current} disabled={disabled} title={id} onClick={() => onPick(id)}>
              <code>{id}</code>
              {tag && <small>{tag}</small>}
            </button>
          );
        })}
      </div>
      {!all && !term && models.length > 6 && (
        <button type="button" className="ps-text-btn" onClick={() => setAll(true)}>查看全部 {models.length} 个模型</button>
      )}
      <div className="ps-input-group">
        <Icon name="search" className="ps-input-icon" />
        <input
          className="ps-mono"
          aria-label="搜索或输入模型名称"
          autoCapitalize="none"
          autoCorrect="off"
          spellCheck={false}
          maxLength={240}
          value={query}
          disabled={disabled}
          placeholder="搜索，或粘贴其他模型名称"
          onChange={e => setQuery(e.target.value)}
          onKeyDown={e => {
            if (e.key === 'Enter' && !e.nativeEvent?.isComposing) {
              e.preventDefault();
              if (models.includes(term)) onPick(term);
              else pickCustom();
            }
          }}
        />
        {custom && <button type="button" className="ps-inline-btn ps-inline-primary" disabled={disabled} onClick={pickCustom}>使用</button>}
      </div>
    </div>
  );
}

export function TokenSharkSetup({ entry, isDefault, hasDefault, phone, onBack, onSaved, onSetDefault, Hero, Card, meta }) {
  const saved = Boolean(entry.model && entry.hasKey && (entry.ready || entry.enabled === false));
  const [network, setNetwork] = useState({ state: 'checking' });
  const [key, setKey] = useState('');
  const [keyProblem, setKeyProblem] = useState('');
  const [revealed, setRevealed] = useState(false);
  const [replacing, setReplacing] = useState(false);
  const [flow, setFlow] = useState({ status: 'idle' });
  const [models, setModels] = useState([]);
  const [switching, setSwitching] = useState(false);
  const [base, setBase] = useState(entry.base || TOKENSHARK_BASE);
  const [options, setOptions] = useState(formOptions(entry.options));
  const [advancedError, setAdvancedError] = useState('');
  const [saving, setSaving] = useState(false);
  const runRef = useRef(0);
  const netRef = useRef(0);
  const timerRef = useRef(0);
  const pendingKey = useRef('');
  const pendingModel = useRef('');

  const busy = flow.status === 'models' || flow.status === 'verify' || flow.status === 'saving';

  async function checkNetwork(target = base) {
    const seq = ++netRef.current;
    setNetwork({ state: 'checking' });
    let next;
    try {
      next = await api.checkTokenSharkNetwork?.(target.trim() || TOKENSHARK_BASE) || { state: 'unknown' };
    } catch {
      next = { state: 'offline' };
    }
    if (seq === netRef.current) setNetwork(next);
    return next;
  }

  useEffect(() => {
    document.documentElement.dataset.tokensharkSetup = 'open';
    void checkNetwork(entry.base || TOKENSHARK_BASE);
    return () => {
      delete document.documentElement.dataset.tokensharkSetup;
      runRef.current += 1;
      netRef.current += 1;
      clearTimeout(timerRef.current);
    };
  }, []);

  const outcomeRef = useRef(null);
  useEffect(() => {
    if (flow.status === 'failed' || flow.status === 'choose') outcomeRef.current?.scrollIntoView?.({ block: 'nearest' });
  }, [flow.status]);

  async function connect({ nextKey = key, model = '' } = {}) {
    clearTimeout(timerRef.current);
    const seq = ++runRef.current;
    const stale = () => seq !== runRef.current;
    const target = base.trim() || TOKENSHARK_BASE;
    const draft = { base: target, key: nextKey, protocol: entry.protocol || 'openai' };
    pendingKey.current = nextKey;
    pendingModel.current = model;
    setFlow({ status: model ? 'verify' : 'models', model });
    try {
      const result = await connectTokenShark({
        current: entry.model || '',
        model,
        isCancelled: stale,
        onStage: (status, candidate) => { if (!stale()) setFlow({ status, model: candidate || '' }); },
        listModels: async () => {
          try { return await api.listApiModels(TOKENSHARK_ID, draft); }
          catch (err) { throw new Error(errorText(err)); }
        },
        verify: candidate => api.verifyTokenShark({ ...draft, model: candidate, options: normalizeTokenSharkOptions(options) }),
      });
      if (stale() || result.status === 'cancelled') return;
      if (result.models?.length > 1 || (!model && result.models?.length)) setModels(result.models);
      if (result.status !== 'ready') {
        if (result.code === 'network' || result.code === 'non_json') {
          netRef.current += 1;
          setNetwork({ state: 'offline' });
        }
        setFlow(result);
        return;
      }
      setFlow({ status: 'saving', model: result.model });
      const known = model ? (models.length ? models : (entry.models || [])) : result.models;
      await api.configureApi(TOKENSHARK_ID, {
        label: entry.label,
        protocol: entry.protocol || 'openai',
        base: target,
        model: result.model,
        models: [...new Set([result.model, ...known])].slice(0, 60),
        enabled: true,
        key: nextKey,
        clearKey: false,
        options: normalizeTokenSharkOptions(options),
      });
      let becameDefault = false;
      if (!hasDefault) {
        await api.setDefaultAgent(TOKENSHARK_ID);
        becameDefault = true;
      }
      if (stale()) return;
      setKey('');
      pendingKey.current = '';
      setReplacing(false);
      setSwitching(false);
      netRef.current += 1;
      setNetwork({ state: 'online' });
      setFlow({ ...result, becameDefault });
      await onSaved(TOKENSHARK_ID);
    } catch (err) {
      if (!stale()) setFlow({ status: 'failed', ...classifyTokenSharkError(errorText(err)) });
    }
  }

  function acceptKey(raw, immediate) {
    clearTimeout(timerRef.current);
    const { key: cleaned, problem } = inspectTokenSharkKey(raw);
    setKey(immediate && cleaned ? cleaned : raw);
    setKeyProblem(problem && (immediate || cleaned.length >= 8 || !cleaned) ? problem : '');
    if (!immediate) {
      runRef.current += 1;
      setFlow({ status: 'idle' });
    }
    if (problem || !cleaned) {
      runRef.current += 1;
      setFlow({ status: 'idle' });
      return;
    }
    if (immediate) void connect({ nextKey: cleaned });
    else if (cleaned.length >= 16) {
      timerRef.current = setTimeout(() => {
        setKey(cleaned);
        void connect({ nextKey: cleaned });
      }, 900);
    }
  }

  async function pasteKey() {
    try {
      let text = String((await api.readClipboard?.()) || '').trim();
      if (!text && navigator.clipboard?.readText) text = String((await navigator.clipboard.readText()) || '').trim();
      if (!text) {
        document.getElementById('ts-key')?.focus();
        setKeyProblem('没有读到剪贴板内容。请先在平台上复制密钥，或在输入框里直接粘贴。');
        return;
      }
      acceptKey(text, true);
    } catch {
      document.getElementById('ts-key')?.focus();
      setKeyProblem('请在输入框里直接粘贴密钥。');
    }
  }

  async function retryNetwork() {
    const next = await checkNetwork();
    if (next.state !== 'offline' && flow.status === 'failed' && (flow.code === 'network' || flow.code === 'non_json')) {
      void connect({ nextKey: pendingKey.current, model: pendingModel.current });
    }
  }

  async function saveAdvanced(patch = {}) {
    setAdvancedError('');
    const invalid = validateTokenSharkOptions(options);
    if (invalid) { setAdvancedError(invalid); return; }
    const info = resolveApiEndpoint(TOKENSHARK_ID, base, entry.protocol || 'openai');
    if (!info.valid) { setAdvancedError(info.warnings[0] || '请填写完整的接口地址。'); return; }
    if (!saved) {
      void checkNetwork();
      notify.info('已应用。粘贴密钥后会一起保存。');
      return;
    }
    setSaving(true);
    try {
      await api.configureApi(TOKENSHARK_ID, {
        label: entry.label,
        protocol: entry.protocol || 'openai',
        base: base.trim(),
        model: entry.model,
        models: entry.models || [entry.model],
        enabled: entry.enabled !== false,
        key: '',
        clearKey: false,
        options: normalizeTokenSharkOptions(options),
        ...patch,
      });
      await onSaved(TOKENSHARK_ID);
      notify.success(patch.clearKey ? '已移除保存的密钥' : '已保存设置');
      void checkNetwork();
    } catch (err) {
      setAdvancedError(errorText(err));
    } finally {
      setSaving(false);
    }
  }

  const endpoint = resolveApiEndpoint(TOKENSHARK_ID, base, entry.protocol || 'openai');
  const advancedDirty = base !== (entry.base || TOKENSHARK_BASE) || JSON.stringify(options) !== JSON.stringify(formOptions(entry.options));
  const showKeyForm = !saved || replacing;
  const listed = models.length ? models : (saved && entry.models?.length > 1 ? entry.models : []);
  const pickerModels = listed.length ? listed : TOKENSHARK_MODEL_IDS;
  const pickerNote = listed.length ? '' : '下面是说明文档里出现过的模型。请选你的密钥已开通的那一个。';
  const progress = {
    models: '正在查找可用模型…',
    verify: `正在试用 ${flow.model || '模型'}…`,
    saving: '正在保存…',
  }[flow.status];

  return (
    <div className="ps-detail-shell ts-setup">
      <Hero
        entry={entry}
        avatar="安农"
        title={entry.label}
        badge="校园网"
        isDefault={isDefault}
        meta={busy ? { tone: 'running', text: '正在连接…' } : meta}
        onBack={phone ? onBack : undefined}
        facts={[
          ['当前模型', saved ? entry.model : '自动选择', saved],
          ['校园网', { checking: '检查中', online: '已连接', offline: '未连接', unknown: '待确认' }[network.state] || '检查中'],
          ['密钥', entry.hasKey ? '已保存' : '未填写'],
        ]}
      />

      <div className="ps-detail-body">
        <NetworkStatus network={network} onRetry={() => void retryNetwork()} />

        {showKeyForm ? (
          <Card icon="lock" title={replacing ? '更换密钥' : '两步完成接入'} description="粘贴密钥后，Sparkseed 会自动选好模型并检查能否使用。">
            <ol className="ts-steps">
              <li>
                <span className="ts-step-no" aria-hidden="true">1</span>
                <div className="ts-step-body">
                  <strong>到平台复制密钥</strong>
                  <p>用学校账号登录，在「密钥管理」里复制已通过审核的密钥。</p>
                  <button type="button" className="ps-btn" onClick={() => void openPage(TOKENSHARK_KEYS)}>
                    <Icon name="external" />打开密钥管理
                  </button>
                  <details className="ts-help">
                    <summary>还没有密钥？</summary>
                    <p>先在「额度管理」申请额度，再在「项目管理」新建项目，最后到「密钥管理」申请密钥。审核通过后就能复制。密钥和额度要选同一个空间。</p>
                    <button type="button" className="ps-text-btn" onClick={() => void openPage(TOKENSHARK_QUOTA)}>打开额度管理</button>
                  </details>
                </div>
              </li>
              <li>
                <span className="ts-step-no" aria-hidden="true">2</span>
                <div className="ts-step-body">
                  <label htmlFor="ts-key"><strong>粘贴密钥</strong></label>
                  <div className="ts-key-row">
                    <div className="ps-input-group">
                      <Icon name="lock" className="ps-input-icon" />
                      <input
                        id="ts-key"
                        type={revealed ? 'text' : 'password'}
                        autoComplete="off"
                        autoCapitalize="none"
                        autoCorrect="off"
                        spellCheck={false}
                        value={key}
                        disabled={flow.status === 'saving'}
                        placeholder="在这里粘贴密钥"
                        aria-invalid={Boolean(keyProblem) || undefined}
                        aria-describedby={keyProblem ? 'ts-key-problem' : undefined}
                        onPaste={e => {
                          const text = e.clipboardData?.getData('text');
                          if (!text) return;
                          e.preventDefault();
                          acceptKey(text, true);
                        }}
                        onChange={e => acceptKey(e.target.value, false)}
                        onKeyDown={e => { if (e.key === 'Enter') { e.preventDefault(); acceptKey(key, true); } }}
                      />
                      <button type="button" className="ps-inline-btn" aria-pressed={revealed} aria-label={revealed ? '隐藏密钥' : '显示密钥'} onClick={() => setRevealed(v => !v)}>
                        <Icon name="eye" />
                      </button>
                    </div>
                    <button type="button" className="primary icon-label ts-paste" disabled={busy} onClick={() => void pasteKey()}>
                      <Icon name="copy" />粘贴并连接
                    </button>
                  </div>
                  {keyProblem && <p id="ts-key-problem" className="ts-problem" role="alert">{keyProblem}</p>}
                  {key && !keyProblem && flow.status === 'idle' && (
                    <button type="button" className="ps-text-btn" onClick={() => acceptKey(key, true)}>开始连接</button>
                  )}
                  <p>密钥只保存在这台设备上。</p>
                </div>
              </li>
            </ol>
            {replacing && !busy && (
              <button type="button" className="ps-text-btn" onClick={() => { setReplacing(false); setKey(''); setKeyProblem(''); setFlow({ status: 'idle' }); }}>取消更换</button>
            )}
          </Card>
        ) : (
          <Card icon="check" title={flow.status === 'ready' ? '连接成功' : entry.enabled === false ? 'Token鲨已停用' : 'Token鲨已设置'} description={`当前模型：${entry.model}`}>
            {entry.enabled === false ? (
              <div className="ts-actions">
                <button type="button" className="primary icon-label" disabled={saving} onClick={() => void saveAdvanced({ enabled: true })}>重新启用</button>
              </div>
            ) : isDefault ? (
              <p className="ts-done"><Icon name="check" />{flow.becameDefault ? '已设为默认服务，现在可以直接对话和翻译。' : '这是当前默认服务，对话和翻译都会使用它。'}</p>
            ) : (
              <div className="ts-actions">
                <button type="button" className="primary icon-label" disabled={busy} onClick={onSetDefault}><Icon name="star" />设为默认服务</button>
                <span className="ps-endpoint-hint">设为默认后，对话和翻译都会使用 Token鲨。</span>
              </div>
            )}
            <div className="ts-actions">
              <button type="button" className="ps-btn" disabled={busy} aria-expanded={switching} onClick={() => setSwitching(v => !v)}><Icon name="layers" />更换模型</button>
              <button type="button" className="ps-btn" disabled={busy} onClick={() => void connect({ nextKey: '', model: entry.model })}><Icon name="refresh" />检查连接</button>
              <button type="button" className="ps-btn" disabled={busy} onClick={() => { setReplacing(true); setFlow({ status: 'idle' }); }}><Icon name="lock" />更换密钥</button>
            </div>
            {switching && flow.status !== 'choose' && (
              <ModelPicker models={pickerModels} current={entry.model} disabled={busy} note={pickerNote} onPick={id => void connect({ nextKey: '', model: id })} />
            )}
          </Card>
        )}

        {progress && (
          <div className="ts-progress" role="status" aria-live="polite">
            <Icon name="refresh" className="ps-spin" />
            <span>{progress}</span>
            {flow.status !== 'saving' && (
              <button type="button" className="ps-text-btn" onClick={() => { runRef.current += 1; setFlow({ status: 'idle' }); }}>取消</button>
            )}
          </div>
        )}

        {flow.status === 'failed' && (
          <div ref={outcomeRef} className="ts-result" data-tone="error" role="alert">
            <strong>{flow.summary}</strong>
            {flow.hint && <p>{flow.hint}</p>}
            <div className="ts-actions">
              {flow.code === 'auth' && <button type="button" className="ps-btn" onClick={() => void openPage(TOKENSHARK_KEYS)}><Icon name="external" />查看密钥状态</button>}
              {(flow.code === 'quota' || flow.code === 'rate') && <button type="button" className="ps-btn" onClick={() => void openPage(TOKENSHARK_QUOTA)}><Icon name="external" />查看额度</button>}
              <button type="button" className="ps-btn" onClick={() => void connect({ nextKey: pendingKey.current, model: pendingModel.current })}><Icon name="refresh" />再试一次</button>
            </div>
          </div>
        )}

        {flow.status === 'choose' && (
          <div ref={outcomeRef}>
          <Card
            icon="layers"
            title="选一个模型"
            description={flow.summary ? `${flow.summary}。请换一个模型试试。` : '没能自动读取模型列表，请手动选一个。'}
            action={<button type="button" className="ps-btn" onClick={() => void openPage(TOKENSHARK_MODEL_STORE)}><Icon name="external" />模型广场</button>}
          >
            <ModelPicker models={pickerModels} current={flow.model} note={pickerNote} onPick={id => void connect({ nextKey: pendingKey.current, model: id })} />
          </Card>
          </div>
        )}

        <details className="ps-card ts-advanced">
          <summary>
            <Icon name="sliders" />
            <span>高级设置</span>
            <small>接口地址和生成参数，一般不用改</small>
            <Icon name="chevronDown" className="ts-chevron" />
          </summary>
          <div className="ps-card-body">
            <div className="ps-field">
              <div className="ps-field-head">
                <label htmlFor="ts-base">接口地址</label>
                {base.trim().replace(/\/+$/, '') !== TOKENSHARK_BASE && (
                  <button type="button" className="ps-text-btn" onClick={() => setBase(TOKENSHARK_BASE)}>恢复默认地址</button>
                )}
              </div>
              <input id="ts-base" className="ps-mono" type="url" autoCapitalize="none" autoCorrect="off" spellCheck={false}
                value={base} disabled={busy || saving} onChange={e => setBase(e.target.value)} />
              {entry.hasKey && base.trim().replace(/\/+$/, '') !== String(entry.base || '').replace(/\/+$/, '') && (
                <p className="ps-endpoint-hint">更换地址后，可能需要重新粘贴密钥。</p>
              )}
              {endpoint.warnings.map(msg => <p key={msg} className="ps-endpoint-warn" role="alert"><Icon name="warning" /><span>{msg}</span></p>)}
            </div>
            <div className="ps-field-grid">
              <div className="ps-field">
                <label htmlFor="ps-shark-max">最大输出长度（Token）</label>
                <input id="ps-shark-max" className="ps-mono" inputMode="numeric" autoComplete="off" maxLength={7} placeholder="模型默认"
                  value={options.maxTokens} disabled={busy || saving} onChange={e => setOptions(prev => ({ ...prev, maxTokens: e.target.value.trim() }))} />
              </div>
              <div className="ps-field">
                <label htmlFor="ps-shark-temp">温度</label>
                <input id="ps-shark-temp" className="ps-mono" inputMode="decimal" autoComplete="off" maxLength={4} placeholder="模型默认"
                  value={options.temperature} disabled={busy || saving} onChange={e => setOptions(prev => ({ ...prev, temperature: e.target.value.trim() }))} />
              </div>
            </div>
            <ul className="ps-shark-notes">
              <li>留空就使用模型默认设置。思考模式由模型自行决定。</li>
              <li>图片生成、视频生成和语音模型暂不支持。</li>
              <li>请勿提交涉密资料、未脱敏的个人信息和账号密码。</li>
            </ul>
            {advancedError && <p className="ps-inline-error" role="alert">{advancedError}</p>}
            <div className="ts-actions">
              <button type="button" className="ps-btn" disabled={!advancedDirty || busy || saving} onClick={() => void saveAdvanced()}>{saving ? '正在保存…' : '保存高级设置'}</button>
              {(options.maxTokens || options.temperature) && (
                <button type="button" className="ps-btn" disabled={busy || saving} onClick={() => setOptions(formOptions(null))}>清空生成参数</button>
              )}
              {saved && (
                <button type="button" className="ps-btn" disabled={busy || saving} onClick={() => void saveAdvanced({ enabled: entry.enabled === false })}>
                  {entry.enabled === false ? '启用' : '停用'}
                </button>
              )}
              {entry.hasKey && (
                <button type="button" className="ps-text-btn" data-danger disabled={busy || saving} onClick={() => void saveAdvanced({ clearKey: true })}>移除已保存的密钥</button>
              )}
            </div>
          </div>
        </details>
      </div>
    </div>
  );
}
