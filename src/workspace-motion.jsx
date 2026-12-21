import { useEffect } from 'react';

const cardSelector = '.bento-idea-card, .starter-bento-card, .studio-start-option, .work-job, .connection-card, .research-module-rich, .library-kpi-tile';

export function useWorkspaceMotion() {
  useEffect(() => {
    const reduced = window.matchMedia('(prefers-reduced-motion: reduce)');
    const fine = window.matchMedia('(hover: hover) and (pointer: fine)');
    let frame = 0;
    let current = null;
    let pending = null;

    function clear() {
      cancelAnimationFrame(frame);
      frame = 0;
      pending = null;
      current?.removeAttribute('data-pointer-lit');
      current = null;
    }

    function paint() {
      frame = 0;
      const { target, clientX, clientY } = pending;
      pending = null;
      const card = target.closest(cardSelector);
      if (current !== card) current?.removeAttribute('data-pointer-lit');
      current = card;
      if (!card?.isConnected) return;

      const rect = card.getBoundingClientRect();
      card.style.setProperty('--pointer-x', `${clientX - rect.left}px`);
      card.style.setProperty('--pointer-y', `${clientY - rect.top}px`);
      if (!card.hasAttribute('data-pointer-lit')) card.dataset.pointerLit = 'true';
    }

    function move(event) {
      if (event.pointerType === 'touch') return;
      pending = event;
      if (!frame) frame = requestAnimationFrame(paint);
    }

    function detach() {
      document.removeEventListener('pointermove', move);
      document.removeEventListener('pointerleave', clear);
      window.removeEventListener('blur', clear);
      clear();
    }

    function sync() {
      detach();
      if (reduced.matches || !fine.matches) return;
      document.addEventListener('pointermove', move, { passive: true });
      document.addEventListener('pointerleave', clear);
      window.addEventListener('blur', clear);
    }

    sync();
    reduced.addEventListener('change', sync);
    fine.addEventListener('change', sync);
    return () => {
      detach();
      reduced.removeEventListener('change', sync);
      fine.removeEventListener('change', sync);
    };
  }, []);
}
