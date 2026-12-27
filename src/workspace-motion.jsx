import { useLayoutEffect } from 'react';
import { animate, stagger } from 'animejs';

// Wait for lazy routes, then animate only the first few visible elements once.
const targets = [
  '.recent-spark-card',
  '.socratic-card .choice', '.bento-idea-card', '.note-list-item',
  '.superagent-worker-card', '.studio-stage-empty', '.preference-group',
  '.awb-starter-btn', '.awb-session-item', '.reading-shelf',
].join(',');

export function useWorkspaceMotion(mode) {
  useLayoutEffect(() => {
    // Skip MutationObserver + animejs double-animation on narrow phones to eliminate tab-switch stutter.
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
      animation = animate(nodes, {
        opacity: [0.55, 1], translateY: [5, 0],
        duration: 190, delay: stagger(16), ease: 'outCubic',
        onComplete: self => self.revert(),
      });
    }
    function stop() {
      if (rafId) { cancelAnimationFrame(rafId); rafId = 0; }
      observer.disconnect();
      animation?.revert();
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
