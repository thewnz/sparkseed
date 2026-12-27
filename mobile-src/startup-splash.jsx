import { useEffect, useState } from 'react';
import './startup-splash.css';

export function StartupSplash({ finish }) {
  const [exiting, setExiting] = useState(false);

  useEffect(() => {
    if (matchMedia('(prefers-reduced-motion: reduce)').matches) {
      finish();
      return undefined;
    }
    const frame = requestAnimationFrame(() => setExiting(true));
    const timer = setTimeout(finish, 220);
    return () => {
      cancelAnimationFrame(frame);
      clearTimeout(timer);
    };
  }, [finish]);

  return (
    <div
      className="startup-splash"
      data-phase={exiting ? 'exit' : 'enter'}
      aria-hidden="true"
    />
  );
}
