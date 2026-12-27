import { lazy } from 'react';

const loaders = {
  settings: () => import('./preferences.jsx').then(m => ({ default: m.Preferences })),
  library: () => import('./idea-library.jsx').then(m => ({ default: m.IdeaLibrary })),
  papers: () => import('./paper-library.jsx').then(m => ({ default: m.PaperLibrary })),
  notes: () => import('./notes-library.jsx').then(m => ({ default: m.NotesLibrary })),
  tasks: () => import('./research-dashboard.jsx').then(m => ({ default: m.ResearchDashboard })),
  studio: () => import('./studio.jsx').then(m => ({ default: m.Studio })),
  agent: () => import('./agent-workbench.jsx').then(m => ({ default: m.AgentWorkbench })),
  guide: () => import('./user-guide.jsx').then(m => ({ default: m.UserGuide })),
  command: () => import('./command-palette.jsx').then(m => ({ default: m.CommandPalette })),
  stars: () => import('./space-background.jsx').then(m => ({ default: m.SpaceBackground })),
  evidence: () => import('./evidence.jsx').then(m => ({ default: m.EvidencePanel })),
  notebook: () => import('./notebook.jsx').then(m => ({ default: m.Notebook })),
};

const prefetched = new Set();

export function prefetchRoute(key) {
  const loader = loaders[key];
  if (!loader || prefetched.has(key)) return;
  prefetched.add(key);
  void loader().catch(() => { prefetched.delete(key); });
}

let primaryPrefetchScheduled = false;

/** Silently warm lazy route chunks during browser idle time so tab switches (esp. on touch) never stall. */
export function prefetchPrimaryRoutes() {
  if (primaryPrefetchScheduled || typeof window === 'undefined') return;
  primaryPrefetchScheduled = true;
  const runBatch = keys => keys.forEach(key => prefetchRoute(key));
  const scheduleIdle = typeof window.requestIdleCallback === 'function'
    ? (cb, timeout) => window.requestIdleCallback(cb, { timeout })
    : (cb, timeout) => setTimeout(cb, Math.min(timeout, 350));
  scheduleIdle(() => {
    runBatch(['library', 'papers', 'notes', 'agent', 'settings']);
    scheduleIdle(() => {
      runBatch(['tasks', 'studio', 'guide', 'command']);
    }, 2400);
  }, 1200);
}

export const LazyPreferences = lazy(loaders.settings);
export const LazyIdeaLibrary = lazy(loaders.library);
export const LazyPaperLibrary = lazy(loaders.papers);
export const LazyNotesLibrary = lazy(loaders.notes);
export const LazyResearchDashboard = lazy(loaders.tasks);
export const LazyStudio = lazy(loaders.studio);
export const LazyAgentWorkbench = lazy(loaders.agent);
export const LazyUserGuide = lazy(loaders.guide);
export const LazyCommandPalette = lazy(loaders.command);
export const LazySpaceBackground = lazy(loaders.stars);
export const LazyEvidencePanel = lazy(loaders.evidence);
export const LazyNotebook = lazy(loaders.notebook);

let serifLoaded = false;
let sansLoaded = false;

export function ensureTypefaceLoaded(typeface) {
  if (typeface === 'serif' && !serifLoaded) {
    serifLoaded = true;
    void import('@fontsource-variable/noto-serif-sc').catch(() => { serifLoaded = false; });
  } else if (typeface === 'studio' && !sansLoaded) {
    sansLoaded = true;
    const schedule = typeof requestIdleCallback === 'function'
      ? cb => requestIdleCallback(cb, { timeout: 1200 })
      : cb => setTimeout(cb, 120);
    schedule(() => {
      void import('@fontsource-variable/noto-sans-sc').catch(() => { sansLoaded = false; });
    });
  }
}
