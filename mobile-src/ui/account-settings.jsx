import { useEffect, useRef, useState } from 'react';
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
const digits = (value, max) => String(value || '').replace(/\D/g, '').slice(0, max);
const validEmail = value => value.trim().length <= 120 && /^[a-z0-9._%+-]{1,64}@[a-z0-9-]+(?:\.[a-z0-9-]+)*\.[a-z]{2,24}$/i.test(value.trim());
const SENT = '验证码已发送，请查看邮箱';

function friendly(err) {
  const text = errorText(err);
  return /[\u4e00-\u9fff]/.test(text) ? text : '操作没有完成，请稍后重试。';
}

function CodeField({ label = '验证码', value, onChange, onSend, canSend, sending, disabled, target = '' }) {
  const [until, setUntil] = useState({ target: '', at: 0 });
  const [now, setNow] = useState(() => Date.now());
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
  return (
    <label className="settings-field">{label}
      <span className="account-code-row">
        <input ref={input} type="text" inputMode="numeric" autoComplete="one-time-code" value={value} placeholder="6 位数字"
          disabled={disabled} onChange={e => onChange(digits(e.target.value, 6))} />
        <button type="button" className="quiet" disabled={disabled || !canSend || sending || left > 0} onClick={() => void send()}>
          {sending ? '发送中…' : left > 0 ? `${left} 秒后重发` : '获取验证码'}
        </button>
      </span>
    </label>
  );
}

function EmailField({ label = '邮箱', value, onChange, disabled, autoComplete = 'email' }) {
  const [touched, setTouched] = useState(false);
  const invalid = touched && value.trim() && !validEmail(value);
  return (
    <label className="settings-field">{label}
      <input type="email" inputMode="email" autoComplete={autoComplete} autoCapitalize="none" spellCheck="false" value={value} maxLength={120}
        placeholder="name@example.com" disabled={disabled} aria-invalid={invalid || undefined}
        onBlur={() => setTouched(true)} onChange={e => onChange(e.target.value.replace(/\s/g, ''))} />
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
  return (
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
    </dialog>
  );
}

function SignIn({ st, act, busy, openPolicy }) {
  const [email, setEmail] = useState('');
  const [code, setCode] = useState('');
  const [consent, setConsent] = useState(false);
  const [adult, setAdult] = useState(false);
  const [hint, setHint] = useState('');
  const meta = st.meta;
  const agreed = consent && adult;
  const guard = task => async (...args) => {
    if (!agreed) { setHint(!consent ? '请先阅读并同意用户协议和隐私政策。' : '请确认你已年满 14 周岁。'); return null; }
    setHint('');
    return task(...args);
  };

  if (!meta) return <p className="settings-note">正在连接账户服务…</p>;
  if (meta.outdated) return <p className="settings-note">账户服务的协议已更新，请先把 Sparkseed 更新到最新版本。</p>;
  if (!meta.methods?.email) {
    return <div className="account-empty"><Icon name="account" /><strong>账户服务暂未开放</strong><p>开放后可以在这里登录。现在仍可正常使用本机功能和局域网同步。</p></div>;
  }
  const valid = validEmail(email);
  const loggingIn = busy === 'loginEmail';

  return (
    <form className="account-signin account-form" noValidate
      onSubmit={e => { e.preventDefault(); if (valid && code.length === 6 && !busy) void guard(() => act('loginEmail', { email, code, consent, adult }, r => (r.created ? '注册成功，已登录' : '已登录')))(); }}>
      <EmailField value={email} onChange={setEmail} disabled={loggingIn} />
      <CodeField value={code} onChange={setCode} target={email} canSend={valid && !busy} sending={busy === 'sendCode'} disabled={loggingIn}
        onSend={guard(() => act('sendCode', { email, consent, adult }, SENT))} />
      <div className="account-consent">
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
      <button type="submit" className="primary" disabled={Boolean(busy) || !valid || code.length !== 6}>
        {loggingIn ? '正在登录…' : meta.registration ? '登录 / 注册' : '登录'}
      </button>
      <p className="sync-help">
        {meta.registration ? '未注册的邮箱验证后会自动创建账户。' : '目前暂停新用户注册，已注册的邮箱仍可登录。'}
        没收到邮件时，请看看垃圾邮件文件夹。
      </p>
    </form>
  );
}

function Usage({ usage, account, act, busy, failed }) {
  if (!usage) return failed ? <SyncError message="暂时读不到使用量。" onRetry={() => void act('refresh')} /> : <p className="settings-note">正在读取使用量…</p>;
  const { total, month, days } = usage;
  const recent = days.slice(-14);
  const peak = Math.max(1, ...recent.map(d => d.bytes));
  const share = month.limit ? Math.min(100, (month.bytes / month.limit) * 100) : 0;
  return <>
    <dl className="account-stats">
      <div><dt>活跃天数</dt><dd>{total.activeDays}<small>天</small></dd></div>
      <div><dt>同步次数</dt><dd>{total.syncs}<small>次</small></dd></div>
      <div><dt>传输流量</dt><dd>{formatBytes(total.bytes)}</dd></div>
    </dl>
    <div className="account-quota">
      <div><span>本月云端互联流量</span><span>{formatBytes(month.bytes)} / {formatBytes(month.limit)}</span></div>
      <div className="sync-progress-bar" role="progressbar" aria-label="本月流量使用比例" aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.round(share)}>
        <i style={{ width: `${share}%` }} />
      </div>
    </div>
    <div className="account-chart" role="img" aria-label={`近 14 天同步 ${recent.reduce((n, d) => n + d.syncs, 0)} 次`}>
      {recent.map(d => (
        <span key={d.day} title={`${d.day}：同步 ${d.syncs} 次，${formatBytes(d.bytes)}`} data-active={d.active || undefined}>
          <i style={{ height: `${d.bytes ? Math.max(8, (d.bytes / peak) * 100) : 0}%` }} />
        </span>
      ))}
    </div>
    <p className="sync-help">近 14 天每天的传输流量</p>
    <SettingsToggle title="记录功能使用次数" description="只记录次数，不记录内容。关闭后会删除已记录的次数。"
      checked={account.featureStats} disabled={Boolean(busy)} onChange={checked => void act('update', { featureStats: checked })} />
    {account.featureStats && (
      <ul className="account-features">
        {FEATURE_LABELS.map(([key, label]) => <li key={key}><span>{label}</span><b>{total.features?.[key] || 0}</b></li>)}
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

  return <>
    <SettingsIntro title="账户" description="登录后可以在多台设备之间使用云端互联，并查看自己的使用量。" />
    <PolicyDialog policy={policy ? policies[policy] : null} onClose={() => setPolicy('')} />
    {!st ? <PageSkeleton variant="settings" label="正在读取账户" rows={3} /> : !signedIn ? (
      <SettingsGroup title="登录或注册" description="不登录也可以继续使用本机功能和局域网同步。">
        {(st.meta || !message) && <SignIn st={st} act={act} busy={busy} openPolicy={setPolicy} />}
        <SyncError message={message} onRetry={!st.meta && !busy ? () => void act('refresh') : null} />
      </SettingsGroup>
    ) : <>
      {!panel && <SyncError message={message} onRetry={!st.meta && !busy ? () => void act('refresh') : null} />}
      <SettingsGroup title="个人资料">
        <div className="account-profile">
          <span className="account-avatar" aria-hidden="true">{[...(account.nickname || '研')][0]}</span>
          <div className="account-profile-copy">
            {nickname === null ? <>
              <strong>{account.nickname}</strong>
              <span>{account.email} · {new Date(account.createdAt).toLocaleDateString('zh-CN')} 注册</span>
            </> : (
              <form className="account-rename" onSubmit={async e => { e.preventDefault(); if (await act('update', { nickname }, '昵称已更新')) setNickname(null); }}>
                <input type="text" aria-label="昵称" value={nickname} maxLength={24} autoFocus onChange={e => setNickname(e.target.value)}
                  onKeyDown={e => { if (e.key === 'Escape') { e.stopPropagation(); setNickname(null); } }} />
                <button type="submit" className="primary" disabled={Boolean(busy) || !nickname.trim()}>保存</button>
                <button type="button" className="quiet" onClick={() => setNickname(null)}>取消</button>
              </form>
            )}
          </div>
          {nickname === null && <button type="button" className="quiet" onClick={() => setNickname(account.nickname)}>修改昵称</button>}
        </div>
        <SettingsRow title="云端互联" description="在其他设备上登录这个账户，就能互相合并内容">
          <button type="button" className="quiet" onClick={onSync}>前往设置</button>
        </SettingsRow>
      </SettingsGroup>

      <SettingsGroup title="使用量" description="最近 30 天的使用情况。">
        <Usage usage={st.usage} account={account} act={act} busy={busy} failed={loaded && !busy} />
      </SettingsGroup>

      <SettingsGroup title="登录邮箱" description="用这个邮箱接收验证码登录。">
        <div className="account-method">
          <SettingsRow title="邮箱" description={account.email} className="settings-row-wrap">
            {methods.email && <button type="button" className="quiet" disabled={Boolean(busy)} onClick={() => togglePanel('email')}>更换</button>}
          </SettingsRow>
          {panel === 'email' && <ChangeEmail account={account} act={act} busy={busy} error={message} onDone={closePanel} />}
        </div>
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
          <button type="button" className="quiet" disabled={Boolean(busy)} onClick={() => togglePanel('delete')}>注销</button>
        </SettingsRow>
        {panel === 'delete' && <DeleteAccount account={account} verify={!st.meta || methods.email === true} act={act} busy={busy} error={message} onCancel={closePanel} />}
      </SettingsGroup>
    </>}
  </>;
}
