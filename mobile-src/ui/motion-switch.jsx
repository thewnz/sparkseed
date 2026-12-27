import { Children, cloneElement, useId } from 'react';
import { motion, useReducedMotion } from 'motion/react';
import './motion-switch.css';

// Controlled variant of the Motion Primitives animated background pattern.
// Preserve native button semantics, refs, handlers and the parent's selection.
export function MotionSwitch({ children, className, ...props }) {
  const id = useId();
  const reduce = useReducedMotion();
  return <div {...props} className={className + ' motion-switch'}>
    {Children.map(children, child => {
      if (child?.type !== 'button') return child;
      const selected = child.props['aria-selected'] ?? child.props['aria-pressed'];
      const active = selected === true || selected === 'true';
      return cloneElement(child, {}, <>
        {active && <motion.span aria-hidden="true" className="switch-surface"
          layoutId={reduce ? undefined : id}
          transition={{ type: 'spring', stiffness: 540, damping: 42, mass: 0.8 }} />}
        {child.props.children}
      </>);
    })}
  </div>;
}
