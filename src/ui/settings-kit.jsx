import { useEffect, useId, useLayoutEffect, useRef, useState } from 'react';

export function SettingsIntro({ title, description, children }) {
  return <div className="preference-title">
    <div className="preference-section-intro">
      <h2>{title}</h2>
      {description && <p className="preference-intro-copy">{description}</p>}
    </div>
    {children}
  </div>;
}

export function SettingsGroup({ title, description, action, children, className = '', disabled, as: Tag = 'section', ...rest }) {
  const id = useId();
  return <Tag className={`preference-group ${className}`.trim()} aria-labelledby={id} data-busy={disabled || undefined} {...rest}>
    <header className="settings-group-head">
      <div>
        <h3 id={id}>{title}</h3>
        {description && <p>{description}</p>}
      </div>
      {action}
    </header>
    {children}
  </Tag>;
}

export function SettingsRow({ title, description, children, as: Tag = 'div', className = '' }) {
  const Control = Tag === 'label' ? 'span' : 'div';
  return <Tag className={`settings-row ${className}`.trim()}>
    <span className="settings-row-copy">
      <span className="settings-row-title">{title}</span>
      {description && <span className="settings-row-desc">{description}</span>}
    </span>
    {children && <Control className="settings-row-control">{children}</Control>}
  </Tag>;
}

export function SettingsToggle({ title, description, checked, disabled, onChange }) {
  return <SettingsRow as="label" className="settings-toggle-row" title={title} description={description}>
    <input type="checkbox" role="switch" className="settings-switch" checked={Boolean(checked)} disabled={disabled}
      onChange={event => onChange(event.target.checked)} />
  </SettingsRow>;
}

export function ConfirmButton({ children, confirmLabel = '确认', disabled, onConfirm, className = 'quiet' }) {
  const [armed, setArmed] = useState(false);
  useEffect(() => {
    if (!armed) return undefined;
    const timer = setTimeout(() => setArmed(false), 4000);
    return () => clearTimeout(timer);
  }, [armed]);
  return <button type="button" className={armed ? `${className} error` : className} disabled={disabled}
    onBlur={() => setArmed(false)}
    onKeyDown={event => { if (event.key === 'Escape' && armed) { event.preventDefault(); setArmed(false); } }}
    onClick={() => {
      if (!armed) { setArmed(true); return; }
      setArmed(false);
      onConfirm();
    }}>
    {armed ? confirmLabel : children}
  </button>;
}

export function useNavIndicator(key) {
  const navRef = useRef(null);
  const indicatorRef = useRef(null);
  useLayoutEffect(() => {
    const nav = navRef.current;
    const indicator = indicatorRef.current;
    if (!nav || !indicator) return undefined;
    const place = () => {
      const active = nav.querySelector('button[aria-current]');
      indicator.hidden = !active;
      if (!active) return;
      let x = 0;
      let y = 0;
      for (let node = active; node && node !== nav; node = node.offsetParent) {
        x += node.offsetLeft;
        y += node.offsetTop;
      }
      indicator.style.width = `${active.offsetWidth}px`;
      indicator.style.height = `${active.offsetHeight}px`;
      indicator.style.transform = `translate(${x}px, ${y}px)`;
      if (nav.scrollWidth > nav.clientWidth) {
        const smooth = indicator.dataset.ready && !matchMedia('(prefers-reduced-motion: reduce)').matches;
        nav.scrollTo({ left: x - (nav.clientWidth - active.offsetWidth) / 2, behavior: smooth ? 'smooth' : 'auto' });
      }
    };
    place();
    const frame = requestAnimationFrame(() => { indicator.dataset.ready = 'true'; });
    const observer = typeof ResizeObserver === 'function' ? new ResizeObserver(place) : null;
    observer?.observe(nav);
    for (const child of nav.children) if (child !== indicator) observer?.observe(child);
    document.fonts?.ready.then(() => { if (indicator.isConnected) place(); }).catch(() => {});
    return () => { cancelAnimationFrame(frame); observer?.disconnect(); };
  }, [key]);
  return [navRef, indicatorRef];
}
