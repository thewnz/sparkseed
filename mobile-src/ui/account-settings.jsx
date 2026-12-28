import { useEffect, useId, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { Icon } from '../icons.jsx';
import { errorText } from '../ui-utils.mjs';
import { useCachedState } from '../page-cache.mjs';
import { accountPolicies } from '../account-policy.mjs';
import { PageSkeleton } from './page-skeleton.jsx';
import { ConfirmButton, SettingsGroup, SettingsIntro, SettingsRow, SettingsToggle } from './settings-kit.jsx';
import { SyncDevice, SyncError, formatBytes, formatSyncTime } from './sync-kit.jsx';
import { notify } from './toast.jsx';
import './account-settings.css';

const FEATURE_LABELS = [['ideas', '新建灵感'], ['notes', '新建笔记'], ['papers', '导入文献'], ['translations', '翻译'], ['agent', '智能助手对话']];
const BENEFITS = [
  ['connection', '跨设备互联', '电脑、手机和平板登录同一账户，就能互相合并内容。'],
  ['chart', '研究统计', '查看文献翻译量、阅读进度和近期的研究节奏。'],
  ['shield', '资料留在本机', '互联内容端到端加密，服务器只转发，不保存研究资料。'],
];
const digits = (value, max) => String(value || '').replace(/\D/g, '').slice(0, max);
const validEmail = value => value.trim().length <= 120 && /^[a-z0-9._%+-]{1,64}@[a-z0-9-]+(?:\.[a-z0-9-]+)*\.[a-z]{2,24}$/i.test(value.trim());
const SENT = '验证码已发送，请查看邮箱';
const num = n => (Number(n) || 0).toLocaleString('zh-CN');
const chars = n => (n >= 10000 ? { value: (n / 10000).toFixed(n >= 100000 ? 0 : 1), unit: '万字' } : { value: num(n), unit: '字' });
const shortDay = day => { const [, m, d] = String(day).split('-'); return `${Number(m)}月${Number(d)}日`; };

function friendly(err) {
  const text = errorText(err);
  return /[\u4e00-\u9fff]/.test(text) ? text : '操作没有完成，请稍后重试。';
}

function CodeField({ label = '验证码', value, onChange, onSend, canSend, sending, disabled, target = '', segmented = false }) {
  const id = useId();
  const [until, setUntil] = useState({ target: '', at: 0 });
  const [now, setNow] = useState(() => Date.now());
  const [focused, setFocused] = useState(false);
  const input = useRef(null);
  const key = target.trim().toLowerCase();
  const left = until.target === key ? Math.max(0, Math.ceil((until.at - now) / 1000)) : 0;
  useEffect(() => {
    if (left <= 0) return undefined;
    const timer = setTimeout(() => setNow(Date.now()), 500);
    return () => clearTimeout(timer);
  }, [left, now]);
  async function send() {
    const res = await onSend();
    if (!res) return;
    const t = Date.now();
    setNow(t);
    setUntil({ target: key, at: t + (res.resendAfter || 60) * 1000 });
    input.current?.focus();
  }
  const sendButton = (
    <button type="button" className={segmented ? 'account-send' : 'quiet'} disabled={disabled || !canSend || sending || left > 0} onClick={() => void send()}>
      {sending ? '发送中…' : left > 0 ? `${left} 秒后重发` : until.target === key && until.at ? '重新发送' : '获取验证码'}
    </button>
  );
  const props = {
    ref: input, id, type: 'text', inputMode: 'numeric', autoComplete: 'one-time-code', value, disabled,
    onChange: e => onChange(digits(e.target.value, 6)),
  };
  if (segmented) {
    return (
      <div className="settings-field">
        <span className="account-field-head"><label htmlFor={id}>{label}</label>{sendButton}</span>
        <span className="account-otp" data-disabled={disabled || undefined}>
          <input {...props} maxLength={12} onFocus={() => setFocused(true)} onBlur={() => setFocused(false)}
            onClick={e => { const el = e.currentTarget; el.setSelectionRange(el.value.length, el.value.length); }} />
          {Array.from({ length: 6 }, (_, i) => (
            <i key={i} aria-hidden="true" data-filled={value[i] ? true : undefined}
              data-active={focused && i === Math.min(value.length, 5) ? true : undefined}>{value[i] || ''}</i>
          ))}
        </span>
      </div>
    );
  }
  return (
    <div className="settings-field">
      <label htmlFor={id}>{label}</label>
      <span className="account-code-row">
        <input {...props} placeholder="6 位数字" />
        {sendButton}
      </span>
    </div>
  );
}

function EmailField({ label = '邮箱', value, onChange, disabled, autoComplete = 'email' }) {
  const [touched, setTouched] = useState(false);
  const invalid = touched && value.trim() && !validEmail(value);
  return (
    <label className="settings-field">{label}
      <span className="account-input">
        <Icon name="account" />
        <input type="email" inputMode="email" autoComplete={autoComplete} autoCapitalize="none" spellCheck="false" value={value} maxLength={120}
          placeholder="name@example.com" disabled={disabled} aria-invalid={invalid || undefined}
          onBlur={() => setTouched(true)} onChange={e => onChange(e.target.value.replace(/\s/g, ''))} />
        {validEmail(value) && <span className="account-input-ok" aria-hidden="true"><Icon name="check" /></span>}
      </span>
      {invalid && <small className="account-field-error">请输入完整的邮箱地址，例如 name@example.com</small>}
    </label>
  );
}

function PolicyDialog({ policy, onClose }) {
  const ref = useRef(null);
  useEffect(() => {
    const dialog = ref.current;
    if (policy && dialog && !dialog.open) dialog.showModal();
    if (!policy && dialog?.open) dialog.close();
  }, [policy]);
  return createPortal(
    <dialog ref={ref} className="account-policy" aria-labelledby="account-policy-title" onClose={onClose}
      onClick={e => { if (e.target === ref.current) onClose(); }}>
      {policy && <>
        <header>
          <h3 id="account-policy-title">{policy.title}</h3>
          <button type="button" className="settings-ghost-icon" aria-label="关闭" onClick={onClose}><Icon name="close" /></button>
        </header>
        <div className="account-policy-body" tabIndex={0}>
          {policy.sections.map(([title, text]) => <section key={title}><h4>{title}</h4><p>{text}</p></section>)}
        </div>
      </>}
    </dialog>,
    document.body,
  );
}

function SignIn({ st, act, busy, openPolicy, error, onRetry }) {
  const [email, setEmail] = useState('');
  const [code, setCode] = useState('');
  const [consent, setConsent] = useState(false);
  const [adult, setAdult] = useState(false);
  const [hint, setHint] = useState('');
  const [sentTo, setSentTo] = useState('');
  const meta = st.meta;
  const agreed = consent && adult;
  const guard = task => async (...args) => {
    if (!agreed) { setHint(!consent ? '请先阅读并同意用户协议和隐私政策。' : '请确认你已年满 14 周岁。'); return null; }
    setHint('');
    return task(...args);
  };
  const valid = validEmail(email);
  const loggingIn = busy === 'loginEmail';
  const open = Boolean(meta && !meta.outdated && meta.methods?.email);
  const sent = sentTo && sentTo === email.trim().toLowerCase();

  return (
    <section className="account-auth" aria-label="登录或注册">
      <aside className="account-auth-intro">
        <span className="account-emblem" aria-hidden="true"><Icon name="account" /></span>
        <h3>把研究带到每一台设备</h3>
        <p>一个账户，连接你的电脑、手机和平板。</p>
        <ul>
          {BENEFITS.map(([icon, title, text]) => (
            <li key={title}>
              <span aria-hidden="true"><Icon name={icon} /></span>
              <div><strong>{title}</strong><small>{text}</small></div>
            </li>
          ))}
        </ul>
        <p className="account-auth-foot">不登录也可以继续使用本机功能和局域网同步。</p>
      </aside>

      <div className="account-auth-main">
        {!meta && !error && <p className="settings-note">正在连接账户服务…</p>}
        {meta?.outdated && <p className="settings-note">账户服务的协议已更新，请先把 Sparkseed 更新到最新版本。</p>}
        {meta && !meta.outdated && !meta.methods?.email && (
          <div className="account-empty"><Icon name="account" /><strong>账户服务暂未开放</strong><p>开放后可以在这里登录。现在仍可正常使用本机功能和局域网同步。</p></div>
        )}
        {open && (
          <form className="account-signin account-form" noValidate
            onSubmit={e => { e.preventDefault(); if (valid && code.length === 6 && !busy) void guard(() => act('loginEmail', { email, code, consent, adult }, r => (r.created ? '注册成功，已登录' : '已登录')))(); }}>
            <header className="account-form-head">
              <h3>{meta.registration ? '登录或注册' : '登录'}</h3>
              <p>{meta.registration ? '用邮箱验证码登录，未注册的邮箱会自动创建账户。' : '目前暂停新用户注册，已注册的邮箱仍可登录。'}</p>
            </header>
            <EmailField value={email} onChange={setEmail} disabled={loggingIn} />
            <CodeField segmented value={code} onChange={setCode} target={email} canSend={valid && !busy} sending={busy === 'sendCode'} disabled={loggingIn}
              onSend={guard(async () => {
                const res = await act('sendCode', { email, consent, adult }, SENT);
                if (res) setSentTo(email.trim().toLowerCase());
                return res;
              })} />
            {sent && <p className="account-sent" role="status"><Icon name="check" />验证码已发到 {email}，没收到时请看看垃圾邮件。</p>}
            <div className="account-consent" data-warn={hint ? true : undefined}>
              <label>
                <input type="checkbox" checked={consent} onChange={e => { setConsent(e.target.checked); setHint(''); }} />
                <span>我已阅读并同意
                  <button type="button" className="account-inline" onClick={() => openPolicy('terms')}>《用户协议》</button>和
                  <button type="button" className="account-inline" onClick={() => openPolicy('privacy')}>《隐私政策》</button>
                </span>
              </label>
              <label>
                <input type="checkbox" checked={adult} onChange={e => { setAdult(e.target.checked); setHint(''); }} />
                <span>我已年满 14 周岁</span>
              </label>
              {hint && <p className="error" role="alert">{hint}</p>}
            </div>
            <SyncError message={error} />
            <button type="submit" className="primary" disabled={Boolean(busy) || !valid || code.length !== 6}>
              {loggingIn ? '正在登录…' : meta.registration ? '登录 / 注册' : '登录'}
            </button>
          </form>
        )}
        {!open && <SyncError message={error} onRetry={onRetry} />}
      </div>
    </section>
  );
}

function Metric({ icon, label, value, unit }) {
  return (
    <div className="account-metric">
      <dt>{icon && <Icon name={icon} />}{label}</dt>
      <dd>{value}{unit && <small>{unit}</small>}</dd>
    </div>
  );
}

function ActivityChart({ days }) {
  const [mode, setMode] = useState('pages');
  const [hover, setHover] = useState(-1);
  const values = days.map(d => d[mode] || 0);
  const peak = Math.max(1, ...values);
  const sum = values.reduce((a, b) => a + b, 0);
  const unit = mode === 'pages' ? '页' : '项';
  const current = hover >= 0 ? days[hover] : null;
  return (
    <div className="account-card account-activity">
      <header className="account-card-head">
        <div>
          <h4>近 30 天</h4>
          <p>{current ? `${shortDay(current.day)} · ${num(current[mode])} ${unit}` : `共 ${num(sum)} ${unit}`}</p>
        </div>
        <div className="account-tabs" role="group" aria-label="图表内容">
          {[['pages', '翻译页数'], ['added', '新增内容']].map(([key, label]) => (
            <button key={key} type="button" aria-pressed={mode === key} onClick={() => setMode(key)}>{label}</button>
          ))}
        </div>
      </header>
      <div className="account-bars" role="img" aria-label={`近 30 天${mode === 'pages' ? '翻译' : '新增'} ${sum} ${unit}`} onMouseLeave={() => setHover(-1)}>
        {days.map((d, i) => (
          <span key={d.day} data-hover={hover === i || undefined} onMouseEnter={() => setHover(i)} onClick={() => setHover(hover === i ? -1 : i)}>
            <i style={{ height: values[i] ? `${Math.max(6, (values[i] / peak) * 100)}%` : '2px' }} data-empty={values[i] ? undefined : true} />
          </span>
        ))}
      </div>
      <div className="account-axis" aria-hidden="true">
        <span>{days[0] && shortDay(days[0].day)}</span>
        <span>{days[14] && shortDay(days[14].day)}</span>
        <span>今天</span>
      </div>
      <p className="account-caption">{mode === 'pages' ? '按每页最近一次翻译的日期统计。' : '每天新增的灵感、笔记和文献。'}</p>
    </div>
  );
}

function Overview({ data, failed, onRetry }) {
  if (!data) return failed ? <SyncError message="暂时读不到本机的研究统计。" onRetry={onRetry} /> : <p className="settings-note">正在整理研究统计…</p>;
  const share = data.papers ? Math.round((data.translatedPapers / data.papers) * 100) : 0;
  const reading = [['done', '已读'], ['reading', '在读'], ['unread', '未读']];
  return (
    <section className="account-overview" aria-labelledby="account-overview-title">
      <header className="account-section-head">
        <h3 id="account-overview-title">研究统计</h3>
        <span><Icon name="lock" />只在这台设备上统计，不会上传</span>
      </header>

      <div className="account-card account-translate">
        <div className="account-translate-main">
          <span className="account-kicker">已翻译文献</span>
          <strong>{num(data.translatedPapers)}<small>篇</small></strong>
          <div className="account-meter" role="progressbar" aria-label="已翻译文献占比" aria-valuemin={0} aria-valuemax={100} aria-valuenow={share}>
            <i style={{ width: `${share}%` }} />
          </div>
          <p>{data.papers ? `占文献库 ${num(data.papers)} 篇中的 ${share}%` : '导入文献并翻译后，这里会显示统计'}</p>
        </div>
        <dl className="account-translate-side">
          <Metric label="翻译页数" value={num(data.translatedPages)} unit="页" />
          <Metric label="译文字数" {...chars(data.translatedChars)} />
          <Metric label="文献批注" value={num(data.annotations)} unit="条" />
        </dl>
      </div>

      <dl className="account-metrics">
        <Metric icon="papers" label="文献" value={num(data.papers)} unit="篇" />
        <Metric icon="spark" label="灵感" value={num(data.ideas)} unit="条" />
        <Metric icon="notes" label="笔记" value={num(data.notes)} unit="篇" />
      </dl>

      <ActivityChart days={data.days || []} />

      <div className="account-split">
        <div className="account-card">
          <header className="account-card-head"><h4>阅读进度</h4></header>
          <div className="account-stack" aria-hidden="true">
            {reading.map(([key]) => data.reading?.[key] > 0 && <i key={key} data-kind={key} style={{ flexGrow: data.reading[key] }} />)}
          </div>
          <ul className="account-legend">
            {reading.map(([key, label]) => (
              <li key={key}><i data-kind={key} aria-hidden="true" /><span>{label}</span><b>{num(data.reading?.[key])}</b></li>
            ))}
          </ul>
        </div>
        <div className="account-card">
          <header className="account-card-head"><h4>最近翻译</h4></header>
          {data.recent?.length ? (
            <ul className="account-recent">
              {data.recent.map(p => (
                <li key={p.id}>
                  <span title={p.title}>{p.title}</span>
                  <small>{num(p.pages)} / {num(p.pageCount)} 页</small>
                  <div className="account-meter" aria-hidden="true"><i style={{ width: `${Math.min(100, (p.pages / Math.max(1, p.pageCount)) * 100)}%` }} /></div>
                </li>
              ))}
            </ul>
          ) : <p className="account-caption">还没有翻译过的文献。</p>}
        </div>
      </div>
    </section>
  );
}

function Usage({ usage, account, act, busy, failed }) {
  if (!usage) return failed ? <SyncError message="暂时读不到使用量。" onRetry={() => void act('refresh')} /> : <p className="settings-note">正在读取使用量…</p>;
  const { total, month, days } = usage;
  const peak = Math.max(1, ...days.map(d => d.bytes));
  const share = month.limit ? Math.min(100, (month.bytes / month.limit) * 100) : 0;
  return <>
    <dl className="account-metrics" data-flat>
      <Metric label="活跃天数" value={num(total.activeDays)} unit="天" />
      <Metric label="同步次数" value={num(total.syncs)} unit="次" />
      <Metric label="传输流量" value={formatBytes(total.bytes)} />
    </dl>
    <div className="account-quota">
      <div><span>本月云端互联流量</span><span>{formatBytes(month.bytes)} / {formatBytes(month.limit)}</span></div>
      <div className="account-meter" role="progressbar" aria-label="本月流量使用比例" aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.round(share)}>
        <i style={{ width: `${share}%` }} />
      </div>
    </div>
    <div className="account-heat" role="img" aria-label={`近 30 天有 ${total.activeDays} 天在使用，同步 ${total.syncs} 次`}>
      {days.map(d => (
        <span key={d.day} title={`${shortDay(d.day)}：${d.active ? `同步 ${d.syncs} 次，${formatBytes(d.bytes)}` : '未使用'}`}
          data-level={d.bytes ? Math.max(2, Math.ceil((d.bytes / peak) * 3) + 1) : d.active ? 1 : 0} />
      ))}
    </div>
    <div className="account-axis"><span>近 30 天的使用情况</span><span>颜色越深，同步流量越多</span></div>
    <SettingsToggle title="记录功能使用次数" description="只记录次数，不记录内容。关闭后会删除已记录的次数。"
      checked={account.featureStats} disabled={Boolean(busy)} onChange={checked => void act('update', { featureStats: checked })} />
    {account.featureStats && (
      <ul className="account-features">
        {FEATURE_LABELS.map(([key, label]) => <li key={key}><span>{label}</span><b>{num(total.features?.[key])}</b></li>)}
      </ul>
    )}
  </>;
}

function ChangeEmail({ account, act, busy, error, onDone }) {
  const [email, setEmail] = useState('');
  const [code, setCode] = useState('');
  const [current, setCurrent] = useState('');
  const valid = validEmail(email);
  const saving = busy === 'bindEmail';
  return (
    <form className="account-form account-panel" noValidate onSubmit={async e => {
      e.preventDefault();
      if (await act('bindEmail', { email, code, currentCode: current }, '邮箱已更换')) onDone();
    }}>
      <CodeField label={`当前邮箱 ${account.email} 的验证码`} value={current} onChange={setCurrent} canSend={!busy} sending={busy === 'sendVerifyCode'} disabled={saving}
        onSend={() => act('sendVerifyCode', {}, SENT)} />
      <EmailField label="新邮箱" value={email} onChange={setEmail} disabled={saving} autoComplete="off" />
      <CodeField label="新邮箱的验证码" value={code} onChange={setCode} target={email} canSend={valid && !busy} sending={busy === 'sendBindCode'} disabled={saving}
        onSend={() => act('sendBindCode', { email }, SENT)} />
      <SyncError message={error} />
      <div className="inline-actions settings-foot">
        <button type="button" className="quiet" onClick={onDone}>取消</button>
        <button type="submit" className="primary" disabled={Boolean(busy) || !valid || code.length !== 6 || current.length !== 6}>
          {saving ? '正在保存…' : '确认更换'}
        </button>
      </div>
    </form>
  );
}

function DeleteAccount({ account, verify, act, busy, error, onCancel }) {
  const [code, setCode] = useState('');
  return (
    <form className="account-form account-panel" data-danger onSubmit={e => { e.preventDefault(); void act('deleteAccount', { code }, '账户已注销'); }}>
      <p className="account-warning">注销后，账户资料、登录设备和使用量记录会被立即删除，无法恢复。保存在你设备上的灵感、笔记和文献不受影响。</p>
      {verify && <CodeField label={`验证邮箱 ${account.email}`} value={code} onChange={setCode} canSend={!busy} sending={busy === 'sendVerifyCode'}
        onSend={() => act('sendVerifyCode', {}, SENT)} />}
      <SyncError message={error} />
      <div className="inline-actions settings-foot">
        <button type="button" className="quiet" onClick={onCancel}>取消</button>
        <button type="submit" className="quiet error" disabled={Boolean(busy) || (verify && code.length !== 6)}>
          {busy === 'deleteAccount' ? '正在注销…' : '确认注销账户'}
        </button>
      </div>
    </form>
  );
}

export function AccountSettings({ onSync }) {
  const api = window.recorder;
  const [st, setSt] = useCachedState('account', null);
  const [overview, setOverview] = useCachedState('account-overview', null);
  const [overviewFailed, setOverviewFailed] = useState(false);
  const [busy, setBusy] = useState('');
  const [error, setError] = useState('');
  const [policy, setPolicy] = useState('');
  const [panel, setPanel] = useState('');
  const [nickname, setNickname] = useState(null);
  const [loaded, setLoaded] = useState(false);

  useEffect(() => {
    let live = true;
    if (!api?.accountCall) return undefined;
    const apply = next => { if (live && next) setSt(next); };
    void api.accountCall('status').then(apply).catch(() => {});
    void api.accountCall('refresh').then(apply).catch(err => {
      if (!live) return;
      setSt(prev => prev || { signedIn: false, account: null, meta: null });
      setError(friendly(err));
    }).finally(() => { if (live) setLoaded(true); });
    const off = api.onAccountChanged?.(apply);
    return () => { live = false; off?.(); };
  }, []);

  async function act(action, payload, done) {
    setBusy(action);
    setError('');
    try {
      const next = await api.accountCall(action, payload);
      if (next && typeof next.signedIn === 'boolean') {
        const { data: _d, ...view } = next;
        setSt(view);
      }
      if (done) notify.success(typeof done === 'function' ? done(next) : done);
      return next;
    } catch (err) {
      setError(friendly(err));
      return null;
    } finally {
      setBusy('');
    }
  }

  const signedIn = Boolean(st?.signedIn);
  useEffect(() => {
    if (signedIn && !st.usage) { setLoaded(false); void api.accountCall('refresh').then(setSt).catch(() => {}).finally(() => setLoaded(true)); }
    if (!signedIn) { setPanel(''); setNickname(null); }
  }, [signedIn]);

  async function loadOverview() {
    setOverviewFailed(false);
    try {
      const next = await api.accountCall('overview');
      if (!next || !Array.isArray(next.days)) throw new Error('overview');
      setOverview(next);
    } catch { setOverviewFailed(true); }
  }
  useEffect(() => { if (signedIn) void loadOverview(); }, [signedIn]);

  const needMeta = Boolean(st && !signedIn && !st.meta && loaded && !error && !busy);
  useEffect(() => {
    if (!needMeta) return undefined;
    let live = true;
    void api.accountCall('refresh').then(next => { if (live && next) setSt(next); }).catch(err => { if (live) setError(friendly(err)); });
    return () => { live = false; };
  }, [needMeta]);

  async function exportData() {
    const res = await act('exportData');
    if (!res?.data) return;
    const text = JSON.stringify(res.data, null, 2);
    const name = `sparkseed-account-${new Date().toISOString().slice(0, 10)}.json`;
    const file = new File([text], name, { type: 'application/json' });
    if (globalThis.__SPARKSEED_MOBILE__ && navigator.canShare?.({ files: [file] })) {
      try { await navigator.share({ files: [file], title: 'Sparkseed 账户信息' }); return; }
      catch (err) { if (err?.name === 'AbortError') return; }
    }
    if (globalThis.Capacitor?.isNativePlatform?.()) {
      try { await navigator.clipboard.writeText(text); notify.success('个人信息已复制，可以粘贴到备忘录保存'); }
      catch { setError('无法导出个人信息，请在电脑上导出。'); }
      return;
    }
    const url = URL.createObjectURL(file);
    const a = document.createElement('a');
    a.href = url;
    a.download = name;
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
    notify.success('个人信息已导出');
  }

  const policies = accountPolicies(st?.meta);
  const account = st?.account;
  const methods = st?.meta?.methods || {};
  const togglePanel = name => { setError(''); setPanel(panel === name ? '' : name); };
  const closePanel = () => { setError(''); setPanel(''); };
  const message = error || st?.error || '';
  const sessions = account?.sessions || [];
  const retry = !st?.meta && !busy ? () => void act('refresh') : null;
  const joined = account?.createdAt ? Math.max(1, Math.floor((Date.now() - Date.parse(account.createdAt)) / 86400000) + 1) : 1;

  return <>
    <SettingsIntro title="账户" description={signedIn ? '查看你的研究统计，管理登录设备和隐私设置。' : '登录后可以在多台设备之间使用云端互联，并查看自己的研究统计。'} />
    <PolicyDialog policy={policy ? policies[policy] : null} onClose={() => setPolicy('')} />
    <div className="account-page">
      {!st ? <PageSkeleton variant="settings" label="正在读取账户" rows={3} /> : !signedIn ? (
        <SignIn st={st} act={act} busy={busy} openPolicy={setPolicy} error={message} onRetry={retry} />
      ) : <>
        {!panel && <SyncError message={message} onRetry={retry} />}
        <section className="account-hero" aria-label="个人资料">
          <span className="account-avatar" aria-hidden="true">{[...(account.nickname || '研')][0]}</span>
          <div className="account-profile-copy">
            {nickname === null ? <>
              <div className="account-name">
                <strong>{account.nickname}</strong>
                <button type="button" className="account-edit" aria-label="修改昵称" title="修改昵称" onClick={() => setNickname(account.nickname)}><Icon name="compose" /></button>
              </div>
              <span>{account.email}</span>
              <div className="account-chips">
                <em><Icon name="calendar" />已加入 {num(joined)} 天</em>
                <em><Icon name="laptop" />{sessions.length} 台设备</em>
              </div>
            </> : (
              <form className="account-rename" onSubmit={async e => { e.preventDefault(); if (await act('update', { nickname }, '昵称已更新')) setNickname(null); }}>
                <input type="text" aria-label="昵称" value={nickname} maxLength={24} autoFocus onChange={e => setNickname(e.target.value)}
                  onKeyDown={e => { if (e.key === 'Escape') { e.stopPropagation(); setNickname(null); } }} />
                <button type="submit" className="primary" disabled={Boolean(busy) || !nickname.trim()}>保存</button>
                <button type="button" className="quiet" onClick={() => setNickname(null)}>取消</button>
              </form>
            )}
          </div>
          <button type="button" className="quiet icon-label account-hero-action" onClick={onSync}><Icon name="connection" />云端互联</button>
        </section>

        <Overview data={overview} failed={overviewFailed} onRetry={() => void loadOverview()} />

        <SettingsGroup title="云端互联使用量" description="这个账户最近 30 天在各台设备上的使用情况。">
          <Usage usage={st.usage} account={account} act={act} busy={busy} failed={loaded && !busy} />
        </SettingsGroup>

        <SettingsGroup title="已登录的设备" action={sessions.length > 1 && <ConfirmButton disabled={Boolean(busy)} confirmLabel="确认全部退出" onConfirm={() => void act('revoke', 'others', '其他设备已退出')}>退出其他设备</ConfirmButton>}>
          <div className="sync-block">
            {sessions.map(s => (
              <SyncDevice key={s.id} icon={s.kind === 'desktop' ? 'laptop' : 'phone'} name={s.self ? `${s.name}（本机）` : s.name}
                online={s.self || s.online} detail={s.self ? '正在使用' : s.online ? '在线' : `最近使用 ${formatSyncTime(s.lastSeenAt)}`}>
                {!s.self && <ConfirmButton disabled={Boolean(busy)} confirmLabel="确认退出" onConfirm={() => void act('revoke', s.id, `已退出 ${s.name}`)}>退出</ConfirmButton>}
              </SyncDevice>
            ))}
          </div>
        </SettingsGroup>

        <SettingsGroup title="隐私与安全">
          <div className="account-method">
            <SettingsRow title="登录邮箱" description={account.email} className="settings-row-wrap">
              {methods.email && <button type="button" className="quiet" disabled={Boolean(busy)} onClick={() => togglePanel('email')}>更换</button>}
            </SettingsRow>
            {panel === 'email' && <ChangeEmail account={account} act={act} busy={busy} error={message} onDone={closePanel} />}
          </div>
          <SettingsRow title="协议与政策">
            <button type="button" className="quiet" onClick={() => setPolicy('terms')}>用户协议</button>
            <button type="button" className="quiet" onClick={() => setPolicy('privacy')}>隐私政策</button>
          </SettingsRow>
          <SettingsRow title="导出个人信息" description="下载服务器上保存的账户信息和使用量">
            <button type="button" className="quiet icon-label" disabled={Boolean(busy)} onClick={() => void exportData()}><Icon name="export" />导出</button>
          </SettingsRow>
          <SettingsRow title="退出登录" description="这台设备上的资料会保留">
            <button type="button" className="quiet icon-label" disabled={Boolean(busy)} onClick={() => void act('logout', undefined, '已退出登录')}><Icon name="logout" />退出</button>
          </SettingsRow>
          <SettingsRow title="注销账户" description="永久删除账户和服务器上的账户信息">
            <button type="button" className="quiet account-danger" disabled={Boolean(busy)} onClick={() => togglePanel('delete')}>注销</button>
          </SettingsRow>
          {panel === 'delete' && <DeleteAccount account={account} verify={!st.meta || methods.email === true} act={act} busy={busy} error={message} onCancel={closePanel} />}
        </SettingsGroup>
      </>}
    </div>
  </>;
}
