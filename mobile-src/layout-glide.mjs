import { useLayoutEffect, useRef, useState } from 'react';

const EASE = 'cubic-bezier(0.22, 1, 0.36, 1)';
const reducedMotion = () => typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches;

function centerOf(node) {
  if (!node) return null;
  const box = node.getBoundingClientRect();
  return box.width ? box.left + box.width / 2 : null;
}

/**
 * Eases content into its new horizontal position when a side panel opens or closes.
 * Each group is [anchorSelector, targetSelector]. A null layoutKey disables tracking.
 */
export function useLayoutGlide(rootRef, layoutKey, groups, panels = []) {
  const state = useRef({ key: null, centers: [], running: [], shown: [] });

  useLayoutEffect(() => {
    const root = rootRef.current;
    const current = state.current;
    for (const animation of current.running) animation.cancel();
    current.running = [];
    if (!root || layoutKey == null) {
      current.key = null;
      current.centers = [];
      return undefined;
    }
    const measure = () => groups.map(([anchor]) => centerOf(root.querySelector(anchor)));
    const next = measure();
    const shown = panels.map(([selector]) => root.querySelector(selector));
    if (current.key != null && current.key !== layoutKey && !reducedMotion()) {
      shown.forEach((panel, index) => {
        if (!panel || current.shown[index] || typeof panel.animate !== 'function') return;
        current.running.push(panel.animate(
          [{ opacity: 0, translate: `${panels[index][1]}px 0` }, { opacity: 1, translate: '0 0' }],
          { duration: 220, easing: EASE },
        ));
      });
      groups.forEach(([, targets], index) => {
        const before = current.centers[index];
        const after = next[index];
        if (before == null || after == null) return;
        const delta = before - after;
        if (Math.abs(delta) < 8) return;
        for (const node of root.querySelectorAll(targets)) {
          if (typeof node.animate !== 'function') continue;
          current.running.push(node.animate(
            [{ translate: `${delta}px 0` }, { translate: '0 0' }],
            { duration: 220, easing: EASE },
          ));
        }
      });
    }
    current.shown = shown;
    current.key = layoutKey;
    current.centers = next;
    if (typeof ResizeObserver !== 'function') return undefined;
    let first = true;
    const observer = new ResizeObserver(() => {
      if (first) { first = false; return; }
      for (const animation of current.running) animation.cancel();
      current.running = [];
      current.centers = measure();
    });
    observer.observe(root);
    return () => observer.disconnect();
  }, [layoutKey]);

  useLayoutEffect(() => () => {
    for (const animation of state.current.running) animation.cancel();
  }, []);
}

/** Keeps a closed panel mounted briefly so it can fade out. */
export function useClosingPanel(value, panelRef) {
  const [shown, setShown] = useState(value);
  const width = useRef(0);
  if (value && shown !== value) setShown(value);
  const closing = !value && shown && !reducedMotion() ? shown : '';
  useLayoutEffect(() => {
    if (value) {
      const panel = panelRef.current;
      if (!panel) return undefined;
      width.current = panel.offsetWidth;
      if (typeof ResizeObserver !== 'function') return undefined;
      const observer = new ResizeObserver(() => { if (!panel.hasAttribute('data-closing')) width.current = panel.offsetWidth; });
      observer.observe(panel);
      return () => observer.disconnect();
    }
    if (!closing) {
      if (shown) setShown('');
      return undefined;
    }
    const timer = setTimeout(() => setShown(''), 140);
    return () => clearTimeout(timer);
  }, [value, closing, shown]);
  return closing ? { value: closing, width: width.current } : null;
}

/** True while the workspace is too narrow to show a docked panel beside the content. */
export function useNarrowWorkspace(rootRef, active) {
  const [narrow, setNarrow] = useState(false);
  useLayoutEffect(() => {
    const host = rootRef.current?.closest('.workspace-content');
    if (!host || !active) return undefined;
    const measure = () => setNarrow(host.clientWidth <= 720);
    measure();
    if (typeof ResizeObserver !== 'function') return undefined;
    const observer = new ResizeObserver(measure);
    observer.observe(host);
    return () => observer.disconnect();
  }, [active]);
  return Boolean(active && narrow);
}

/** Softens a layout change that cannot be interpolated. */
export function softenStage(node) {
  if (!node || typeof node.animate !== 'function' || reducedMotion()) return;
  node.animate([{ opacity: 0.72 }, { opacity: 1 }], { duration: 180, easing: EASE });
}
