import { Fragment, cloneElement, isValidElement, useEffect, useState } from 'react';
import {
  FloatingPortal,
  autoUpdate,
  flip,
  offset,
  shift,
  useClick,
  useDismiss,
  useFloating,
  useFocus,
  useHover,
  useInteractions,
  useMergeRefs,
  useRole,
} from '@floating-ui/react';

function normalizeRect(rect) {
  if (!rect) return null;
  const top = Number(rect.top ?? rect.y ?? 0);
  const left = Number(rect.left ?? rect.x ?? 0);
  const width = Number(rect.width ?? Math.max(0, (rect.right ?? left) - left));
  const height = Number(rect.height ?? Math.max(0, (rect.bottom ?? top) - top));
  const right = Number(rect.right ?? left + width);
  const bottom = Number(rect.bottom ?? top + height);
  return { top, left, right, bottom, width, height, x: left, y: top };
}

export function Tooltip({ content, shortcut, placement = 'top', children, ...restProps }) {
  const [open, setOpen] = useState(false);
  const [phoneViewport, setPhoneViewport] = useState(() => (
    typeof window !== 'undefined' && Boolean(window.matchMedia?.('(max-width: 719px)').matches)
  ));

  useEffect(() => {
    if (typeof window === 'undefined' || !window.matchMedia) return undefined;
    const mq = window.matchMedia('(max-width: 719px)');
    const sync = () => {
      setPhoneViewport(mq.matches);
      if (mq.matches) setOpen(false);
    };
    sync();
    mq.addEventListener?.('change', sync);
    return () => mq.removeEventListener?.('change', sync);
  }, []);

  const { refs, floatingStyles, context } = useFloating({
    open: phoneViewport ? false : open,
    onOpenChange: next => { if (!phoneViewport) setOpen(next); },
    placement,
    whileElementsMounted: autoUpdate,
    middleware: [
      offset(6),
      flip({ padding: 8 }),
      shift({ padding: 8 }),
    ],
  });

  const hover = useHover(context, {
    move: false,
    delay: { open: 220, close: 0 },
  });
  const focus = useFocus(context);
  const dismiss = useDismiss(context);
  const role = useRole(context, { role: 'tooltip' });

  const { getReferenceProps, getFloatingProps } = useInteractions([
    hover,
    focus,
    dismiss,
    role,
  ]);

  const canClone = isValidElement(children) && children.type !== Fragment;
  const childRef = canClone ? children.props?.ref : null;
  const mergedRef = useMergeRefs([refs.setReference, childRef, restProps.ref]);

  if (!content && !shortcut) {
    return children;
  }

  const { ref: _ignoredRef, ...forwardedProps } = restProps;
  const mergedChildProps = canClone ? { ...forwardedProps, ...children.props } : forwardedProps;
  if (canClone && forwardedProps.onClick && children.props?.onClick) {
    mergedChildProps.onClick = event => {
      forwardedProps.onClick(event);
      children.props.onClick(event);
    };
  }
  if (canClone && forwardedProps.onPointerDown && children.props?.onPointerDown) {
    mergedChildProps.onPointerDown = event => {
      forwardedProps.onPointerDown(event);
      children.props.onPointerDown(event);
    };
  }

  const triggerNode = canClone
    ? cloneElement(children, getReferenceProps({
        ...mergedChildProps,
        ref: mergedRef,
      }))
    : (
      <span ref={mergedRef} {...getReferenceProps(forwardedProps)}>
        {children}
      </span>
    );

  return (
    <>
      {triggerNode}
      {!phoneViewport && open && (
        <FloatingPortal>
          <div
            ref={refs.setFloating}
            style={floatingStyles}
            className="ss-tooltip"
            {...getFloatingProps()}
          >
            {content && <span>{content}</span>}
            {shortcut && <kbd>{shortcut}</kbd>}
          </div>
        </FloatingPortal>
      )}
    </>
  );
}

export function FloatingPopover({
  open: controlledOpen,
  onOpenChange,
  trigger,
  children,
  placement = 'bottom-start',
  className = '',
}) {
  const [uncontrolledOpen, setUncontrolledOpen] = useState(false);
  const isControlled = controlledOpen !== undefined;
  const open = isControlled ? Boolean(controlledOpen) : uncontrolledOpen;

  const setOpen = next => {
    if (!isControlled) setUncontrolledOpen(next);
    onOpenChange?.(next);
  };

  const { refs, floatingStyles, context } = useFloating({
    open,
    onOpenChange: setOpen,
    placement,
    whileElementsMounted: autoUpdate,
    middleware: [
      offset(6),
      flip({ padding: 10 }),
      shift({ padding: 10 }),
    ],
  });

  const click = useClick(context);
  const dismiss = useDismiss(context, {
    escapeKey: true,
    outsidePressEvent: 'mousedown',
  });
  const role = useRole(context, { role: 'dialog' });

  const { getReferenceProps, getFloatingProps } = useInteractions([
    click,
    dismiss,
    role,
  ]);

  const canCloneTrigger = isValidElement(trigger) && trigger.type !== Fragment;
  const triggerRef = canCloneTrigger ? trigger.props?.ref : null;
  const mergedTriggerRef = useMergeRefs([refs.setReference, triggerRef]);

  let triggerNode;
  if (typeof trigger === 'function') {
    triggerNode = trigger({
      open,
      setOpen,
      ref: refs.setReference,
      getReferenceProps,
    });
  } else if (canCloneTrigger) {
    triggerNode = cloneElement(
      trigger,
      getReferenceProps({
        ...trigger.props,
        ref: mergedTriggerRef,
        'aria-expanded': open,
      }),
    );
  } else {
    triggerNode = (
      <span ref={refs.setReference} {...getReferenceProps()}>
        {trigger}
      </span>
    );
  }

  return (
    <>
      {triggerNode}
      {open && (
        <FloatingPortal>
          <div
            ref={refs.setFloating}
            style={floatingStyles}
            className={['ss-popover', className].filter(Boolean).join(' ')}
            {...getFloatingProps({
              onKeyDown: event => {
                if (event.key === 'Escape') event.stopPropagation();
              },
            })}
          >
            {typeof children === 'function'
              ? children({ close: () => setOpen(false) })
              : children}
          </div>
        </FloatingPortal>
      )}
    </>
  );
}

export function SelectionFloatingBar({
  label = '选区工具',
  rect,
  open,
  onClose,
  className = '',
  children,
}) {
  const isOpen = Boolean(open && rect);

  const { refs, floatingStyles, context, update } = useFloating({
    open: isOpen,
    onOpenChange: next => {
      if (!next) onClose?.();
    },
    placement: 'top',
    whileElementsMounted: autoUpdate,
    middleware: [
      offset(8),
      flip({ padding: 12 }),
      shift({ padding: 12 }),
    ],
  });

  const dismiss = useDismiss(context, {
    escapeKey: true,
    outsidePressEvent: 'pointerdown',
  });
  const { getFloatingProps } = useInteractions([dismiss]);

  useEffect(() => {
    const normalized = normalizeRect(rect);
    if (!normalized) return;
    refs.setPositionReference({
      getBoundingClientRect: () => normalized,
    });
    update?.();
  }, [rect, refs, update]);

  if (!isOpen) return null;

  return (
    <FloatingPortal>
      <div
        ref={refs.setFloating}
        style={floatingStyles}
        className={['ss-selection-bar', className].filter(Boolean).join(' ')}
        role="toolbar" aria-label={label}
        {...getFloatingProps()}
      >
        {children}
      </div>
    </FloatingPortal>
  );
}
