import { useCallback, useEffect, useRef, useState } from 'react';
import './startup-splash.css';

const logo = import.meta.env.BASE_URL + 'brand-mark.png';
const HOLD_MS = 1250;
const LEAVE_MS = 360;

export function StartupSplash({ finish }) {
  const [phase, setPhase] = useState('ready');
  const timers = useRef([]);
  const leaving = useRef(false);
  const mark = useRef(null);

  const later = (fn, ms) => { timers.current.push(setTimeout(fn, ms)); };
  const leave = useCallback(() => {
    if (leaving.current) return;
    leaving.current = true;
    setPhase('exit');
    later(finish, LEAVE_MS);
  }, [finish]);

  useEffect(() => {
    const motion = matchMedia('(prefers-reduced-motion: reduce)');
    if (motion.matches) { finish(); return undefined; }
    const onMotion = () => { if (motion.matches) finish(); };
    motion.addEventListener('change', onMotion);
    // Never hold the app hostage if the logo fails to load.
    later(leave, HOLD_MS + 900);
    return () => {
      motion.removeEventListener('change', onMotion);
      timers.current.forEach(clearTimeout);
      timers.current = [];
    };
  }, [finish, leave]);

  const start = () => {
    if (leaving.current) return;
    requestAnimationFrame(() => {
      if (leaving.current) return;
      setPhase(current => (current === 'ready' ? 'enter' : current));
    });
  };

  useEffect(() => {
    if (mark.current?.complete) start();
  }, []);

  useEffect(() => {
    if (phase !== 'enter') return undefined;
    const timer = setTimeout(leave, HOLD_MS);
    return () => clearTimeout(timer);
  }, [phase, leave]);

  return (
    <div className="startup-splash" data-phase={phase} onPointerDown={leave}>
      <div className="startup-lockup" role="status" aria-label="正在启动 Sparkseed">
        <span className="startup-emblem" aria-hidden="true">
          <span className="startup-halo" />
          <span className="startup-ring" />
          <img className="startup-mark" src={logo} alt="" draggable="false"
            ref={mark}
            onLoad={start}
            onError={event => { event.currentTarget.hidden = true; start(); }} />
          <i className="startup-spark" />
          <i className="startup-spark" />
          <i className="startup-spark" />
        </span>
        <span className="startup-copy" aria-hidden="true">
          <span className="startup-wordmark">Sparkseed</span>
          <span className="startup-subtitle">火种 · 记下每一个研究灵感</span>
        </span>
      </div>
      <span className="startup-progress" aria-hidden="true"><i /></span>
    </div>
  );
}
