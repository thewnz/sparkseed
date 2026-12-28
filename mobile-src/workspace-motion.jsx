import { useLayoutEffect } from 'react';

// Wait for lazy routes, then animate only the first few visible elements once.
const targets = [
  '.recent-spark-card',
  '.socratic-card .choice', '.bento-idea-card', '.note-list-item',
  '.tb-item', '.studio-stage-empty',
  '.awb-starter-btn', '.awb-session-item', '.reading-shelf',
].join(',');

export function useWorkspaceMotion(mode) {
  useLayoutEffect(() => {
    // Skip MutationObserver + reveal animation on narrow phones to eliminate tab-switch stutter.
    if (document.documentElement.dataset.platform === 'mobile' && window.innerWidth <= 719) return;
    const stage = document.querySelector('.workspace-stage');
    const reduced = window.matchMedia('(prefers-reduced-motion: reduce)');
    if (!stage || reduced.matches) return;
    let animation;
    let rafId = 0;
    const observer = new MutationObserver(() => {
      if (rafId || animation) return;
      rafId = requestAnimationFrame(() => {
        rafId = 0;
        reveal();
      });
    });
    function reveal() {
      const nodes = Array.from(stage.querySelectorAll(targets)).slice(0, 6);
      if (!nodes.length || animation) return;
      observer.disconnect();
      // Web Animations avoid the synchronous style reads of a scripted tween.
      animation = nodes.filter(node => typeof node.animate === 'function').map((node, index) => node.animate(
        [{ opacity: 0.55, translate: '0 5px' }, { opacity: 1, translate: '0 0' }],
        { duration: 190, delay: index * 16, easing: 'cubic-bezier(0.33, 1, 0.68, 1)', fill: 'backwards' },
      ));
    }
    function stop() {
      if (rafId) { cancelAnimationFrame(rafId); rafId = 0; }
      observer.disconnect();
      animation?.forEach(item => item.cancel());
    }
    observer.observe(stage, { childList: true, subtree: true });
    reveal();
    const timeout = setTimeout(() => observer.disconnect(), 1600);
    reduced.addEventListener('change', stop);
    return () => {
      clearTimeout(timeout);
      reduced.removeEventListener('change', stop);
      stop();
    };
  }, [mode]);
}
