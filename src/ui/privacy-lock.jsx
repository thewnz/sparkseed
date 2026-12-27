import { useCallback, useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { OTPInput, REGEXP_ONLY_DIGITS } from 'input-otp';
import { Icon } from '../icons.jsx';
import { safeGet, safeRemove, safeSet } from '../safe-storage.mjs';

const PIN_HASH_KEY = 'sparkseed:privacy-pin-hash';
const PIN_LENGTH = 6;

function fallbackHash(text) {
  let h1 = 0xdeadbeef ^ text.length;
  let h2 = 0x41c6ce57 ^ text.length;
  for (let i = 0; i < text.length; i += 1) {
    const ch = text.charCodeAt(i);
    h1 = Math.imul(h1 ^ ch, 2654435761);
    h2 = Math.imul(h2 ^ ch, 1597334677);
  }
  h1 =
    Math.imul(h1 ^ (h1 >>> 16), 2246822507) ^
    Math.imul(h2 ^ (h2 >>> 13), 3266489909);
  h2 =
    Math.imul(h2 ^ (h2 >>> 16), 2246822507) ^
    Math.imul(h1 ^ (h1 >>> 13), 3266489909);
  return (
    'fnv:' +
    (h2 >>> 0).toString(16).padStart(8, '0') +
    (h1 >>> 0).toString(16).padStart(8, '0')
  );
}

async function hashPin(pin) {
  const salted = 'sparkseed:privacy-pin:v1:' + String(pin);
  try {
    if (globalThis.crypto?.subtle?.digest) {
      const bytes = new TextEncoder().encode(salted);
      const digest = await globalThis.crypto.subtle.digest('SHA-256', bytes);
      const hex = Array.from(new Uint8Array(digest))
        .map(b => b.toString(16).padStart(2, '0'))
        .join('');
      return 'sha256:' + hex;
    }
  } catch {
    // Fall back to deterministic hash when subtle crypto is unavailable
  }
  return fallbackHash(salted);
}

export function hasPrivacyPin() {
  return Boolean(safeGet(PIN_HASH_KEY, ''));
}

function PinSlots({ value, onChange, autoFocus = false, disabled = false, masked = true, ariaLabel = '6 位数字隐私密码' }) {
  return (
    <OTPInput
      maxLength={PIN_LENGTH}
      pattern={REGEXP_ONLY_DIGITS}
      value={value}
      onChange={onChange}
      autoFocus={autoFocus}
      disabled={disabled}
      inputMode="numeric"
      aria-label={ariaLabel}
      containerClassName="ss-otp-container"
      render={({ slots }) => (
        <div className="ss-otp-slots">
          {slots.map((slot, idx) => (
            <div
              key={idx}
              className={[
                'ss-otp-slot',
                slot.isActive && 'is-active',
                slot.char && 'is-filled',
              ]
                .filter(Boolean)
                .join(' ')}
              data-active={slot.isActive || undefined}
            >
              <span>{slot.char ? (masked ? '•' : slot.char) : ''}</span>
              {slot.hasFakeCaret && <span className="ss-otp-caret" />}
            </div>
          ))}
        </div>
      )}
    />
  );
}

export function PrivacyLockGate({ locked, onUnlock }) {
  const [pin, setPin] = useState('');
  const [error, setError] = useState('');
  const [checking, setChecking] = useState(false);
  const dialogRef = useRef(null);

  useEffect(() => {
    if (!locked) {
      setPin('');
      setError('');
      setChecking(false);
      if (dialogRef.current?.open) dialogRef.current.close();
      return;
    }
    const el = dialogRef.current;
    if (el && typeof el.showModal === 'function' && !el.open) {
      el.showModal();
    }
  }, [locked]);

  const handleChange = useCallback(
    async next => {
      setPin(next);
      if (error) setError('');
      if (next.length !== PIN_LENGTH) return;

      const stored = safeGet(PIN_HASH_KEY, '');
      if (!stored) {
        onUnlock?.();
        return;
      }

      setChecking(true);
      try {
        const computed = await hashPin(next);
        if (computed === stored) {
          setPin('');
          setError('');
          onUnlock?.();
        } else {
          setError('密码不匹配，请重新输入');
          setPin('');
        }
      } finally {
        setChecking(false);
      }
    },
    [error, onUnlock],
  );

  if (!locked || typeof document === 'undefined') return null;

  return createPortal(
    <dialog
      ref={dialogRef}
      className="ss-otp-overlay ss-otp-dialog"
      aria-label="工作区隐私锁"
      onCancel={event => event.preventDefault()}
      onKeyDown={event => {
        if (event.key === 'Escape') {
          event.preventDefault();
          event.stopPropagation();
        }
      }}
    >
      <div className="ss-otp-card">
        <div className="ss-otp-badge" aria-hidden="true">
          <Icon name="lock" />
        </div>
        <h2>工作区已锁定</h2>
        <p className="muted">请输入 6 位数字隐私密码以继续研读</p>
        <PinSlots
          value={pin}
          onChange={value => void handleChange(value)}
          autoFocus
          disabled={checking}
          masked
          ariaLabel="输入 6 位数字隐私密码解锁"
        />
        {error && (
          <p className="ss-otp-error error" role="alert">
            {error}
          </p>
        )}
      </div>
    </dialog>,
    document.body,
  );
}

export function PrivacyLockSettings({ onLockNow }) {
  const [enabled, setEnabled] = useState(() => hasPrivacyPin());
  const [mode, setMode] = useState('idle'); // 'idle' | 'setup' | 'confirm' | 'disable'
  const [firstPin, setFirstPin] = useState('');
  const [pin, setPin] = useState('');
  const [error, setError] = useState('');
  const [message, setMessage] = useState('');
  const [checking, setChecking] = useState(false);

  function resetFlow() {
    setMode('idle');
    setFirstPin('');
    setPin('');
    setError('');
  }

  async function handleStepInput(next) {
    setPin(next);
    setError('');
    setMessage('');
    if (next.length !== PIN_LENGTH) return;

    if (mode === 'setup') {
      setFirstPin(next);
      setPin('');
      setMode('confirm');
      return;
    }

    if (mode === 'confirm') {
      if (next !== firstPin) {
        setError('两次输入的密码不一致，请重新输入');
        setPin('');
        return;
      }
      const hashed = await hashPin(next);
      safeSet(PIN_HASH_KEY, hashed);
      setEnabled(true);
      resetFlow();
      setMessage('已启用工作区隐私锁。');
      return;
    }

    if (mode === 'disable') {
      if (checking) return;
      setChecking(true);
      try {
        const stored = safeGet(PIN_HASH_KEY, '');
        const computed = await hashPin(next);
        if (stored && computed !== stored) {
          setError('当前密码不正确');
          setPin('');
          return;
        }
        safeRemove(PIN_HASH_KEY);
        setEnabled(false);
        resetFlow();
        setMessage('已关闭工作区隐私锁。');
      } finally {
        setChecking(false);
      }
    }
  }

  return (
    <div className="ss-privacy-lock-card">
      <div className="ss-privacy-lock-head">
        <div className="ss-privacy-lock-title">
          <Icon name={enabled ? 'lock' : 'unlock'} />
          <div>
            <strong>工作区隐私锁</strong>
            <p className="muted">
              使用 6 位数字 PIN 一键锁定工作区，本地仅保存 SHA-256 哈希。
            </p>
          </div>
        </div>
        <span className="ss-privacy-status" data-enabled={enabled || undefined}>
          {enabled ? '已启用' : '未启用'}
        </span>
      </div>

      {mode === 'idle' && (
        <div className="inline-actions ss-privacy-actions">
          {!enabled ? (
            <button
              type="button"
              className="primary"
              onClick={() => {
                setMessage('');
                setError('');
                setPin('');
                setMode('setup');
              }}
            >
              设置 6 位隐私密码
            </button>
          ) : (
            <>
              <button
                type="button"
                className="primary icon-label"
                onClick={() => onLockNow?.()}
              >
                <Icon name="lock" />
                <span>立即锁定工作区</span>
              </button>
              <button
                type="button"
                className="quiet"
                onClick={() => {
                  setMessage('');
                  setError('');
                  setPin('');
                  setMode('disable');
                }}
              >
                关闭隐私锁
              </button>
            </>
          )}
        </div>
      )}

      {mode !== 'idle' && (
        <div className="ss-privacy-flow">
          <p className="ss-privacy-step-label">
            {mode === 'setup' && '步骤 1/2：请输入新的 6 位数字密码'}
            {mode === 'confirm' && '步骤 2/2：请再次输入以确认密码'}
            {mode === 'disable' && '请输入当前 6 位数字密码以关闭隐私锁'}
          </p>
          <PinSlots
            value={pin}
            onChange={value => void handleStepInput(value)}
            autoFocus
            disabled={checking}
            masked
            ariaLabel="隐私密码输入"
          />
          <div className="inline-actions">
            <button type="button" className="quiet" onClick={resetFlow}>
              取消
            </button>
          </div>
        </div>
      )}

      {error && (
        <p className="error" role="alert">
          {error}
        </p>
      )}
      {message && (
        <p className="success" role="status">
          {message}
        </p>
      )}
    </div>
  );
}
