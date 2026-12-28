import { Children, cloneElement, useCallback, useLayoutEffect, useRef } from 'react';
import './motion-switch.css';

const activeButton = root => root.querySelector(':scope > button:is([aria-selected="true"], [aria-pressed="true"])');

// Controlled variant of the Motion Primitives animated background pattern.
// Preserve native button semantics, refs, handlers and the parent's selection.
// Layout is read from a ResizeObserver callback, after the browser has laid out the
// new view, so switching tabs never forces a synchronous layout during commit.
export function MotionSwitch({ children, className, ref, ...props }) {
  const rootRef = useRef(null);
  const previous = useRef(null);
  const attach = useCallback(node => {
    rootRef.current = node;
    if (typeof ref === 'function') return ref(node);
    if (ref) ref.current = node;
    return undefined;
  }, [ref]);

  let selectedKey = null;
  const items = Children.map(children, (child, index) => {
    if (child?.type !== 'button') return child;
    const selected = child.props['aria-selected'] ?? child.props['aria-pressed'];
    const active = selected === true || selected === 'true';
    if (active && selectedKey === null) selectedKey = child.key ?? index;
    return cloneElement(child, {}, <>
      {active && <span aria-hidden="true" className="switch-surface" />}
      {child.props.children}
    </>);
  });

  useLayoutEffect(() => {
    const root = rootRef.current;
    if (!root) return;
    const before = previous.current;
    const after = activeButton(root);
    previous.current = after;
    if (!before || !after || before === after || before.parentNode !== root) return;
    const surface = after.querySelector(':scope > .switch-surface');
    if (!surface?.animate || typeof ResizeObserver !== 'function'
      || window.matchMedia?.('(prefers-reduced-motion: reduce)').matches) return undefined;
    const observer = new ResizeObserver(() => {
      observer.disconnect();
      const width = after.offsetWidth;
      const height = after.offsetHeight;
      if (!width || !height) return;
      const dx = before.offsetLeft - after.offsetLeft;
      const dy = before.offsetTop - after.offsetTop;
      surface.animate([
        { transformOrigin: '0 0', transform: `translate(${dx}px, ${dy}px) scale(${before.offsetWidth / width}, ${before.offsetHeight / height})` },
        { transformOrigin: '0 0', transform: 'translate(0, 0) scale(1, 1)' },
      ], { duration: 220, easing: 'cubic-bezier(0.22, 1, 0.36, 1)' });
    });
    observer.observe(surface);
    return () => observer.disconnect();
  }, [selectedKey]);

  return <div {...props} ref={attach} className={className + ' motion-switch'}>
    {items}
  </div>;
}
