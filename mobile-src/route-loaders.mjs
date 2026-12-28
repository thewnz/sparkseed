import { preloadable, within } from './page-cache.mjs';

const loaders = {
  settings: () => import('./preferences.jsx').then(m => ({ default: m.Preferences, warm: m.warmPage })),
  library: () => import('./idea-library.jsx').then(m => ({ default: m.IdeaLibrary })),
  papers: () => import('./paper-library.jsx').then(m => ({ default: m.PaperLibrary, warm: m.warmPage })),
  notes: () => import('./notes-library.jsx').then(m => ({ default: m.NotesLibrary, warm: m.warmPage })),
  tasks: () => import('./research-dashboard.jsx').then(m => ({ default: m.ResearchDashboard, warm: m.warmPage })),
  studio: () => import('./studio.jsx').then(m => ({ default: m.Studio, warm: m.warmPage })),
  agent: () => import('./agent-workbench.jsx').then(m => ({ default: m.AgentWorkbench, warm: m.warmPage })),
  guide: () => import('./user-guide.jsx').then(m => ({ default: m.UserGuide })),
  command: () => import('./command-palette.jsx').then(m => ({ default: m.CommandPalette })),
  stars: () => import('./space-background.jsx').then(m => ({ default: m.SpaceBackground })),
  evidence: () => import('./evidence.jsx').then(m => ({ default: m.EvidencePanel })),
  notebook: () => import('./notebook.jsx').then(m => ({ default: m.Notebook })),
};

const warmed = new Set();
const warming = new Map();
const routes = Object.fromEntries(Object.entries(loaders).map(([key, loader]) => [key, preloadable(() => loader().then(mod => {
  if (!mod.warm) warmed.add(key);
  return mod;
}))]));

function warmRoute(key) {
  const route = routes[key];
  if (!route) return Promise.resolve();
  if (warming.has(key)) return warming.get(key);
  const task = route.preload().then(mod => {
    if (!mod.warm || warmed.has(key)) return undefined;
    return Promise.resolve().then(mod.warm).catch(() => {}).then(() => { warmed.add(key); });
  }).finally(() => warming.delete(key));
  warming.set(key, task);
  return task;
}

export function prefetchRoute(key) {
  if (!routes[key]) return;
  void warmRoute(key).catch(() => {});
}

/** Props that warm a route as soon as the pointer, focus or finger reaches its entry. */
export function prefetchProps(key) {
  const warm = () => prefetchRoute(key);
  return { onPointerEnter: warm, onFocus: warm, onTouchStart: warm, onPointerDown: warm };
}

export function isRouteReady(key) {
  return !routes[key] || routes[key].isReady();
}

/** Resolves once the route module and, within a short budget, its first data are available. */
export function prepareRoute(key) {
  const route = routes[key];
  if (!route) return null;
  if (route.isReady() && warmed.has(key)) return null;
  return route.preload().then(() => (warmed.has(key) ? undefined : within(warmRoute(key), 400)));
}

let primaryPrefetchScheduled = false;

/** Silently warm lazy route chunks one at a time during browser idle time so tab switches never stall. */
export function prefetchPrimaryRoutes() {
  if (primaryPrefetchScheduled || typeof window === 'undefined') return;
  primaryPrefetchScheduled = true;
  const scheduleIdle = typeof window.requestIdleCallback === 'function'
    ? (cb, timeout) => window.requestIdleCallback(cb, { timeout })
    : (cb, timeout) => setTimeout(cb, Math.min(timeout, 200));
  const queue = ['agent', 'library', 'papers', 'notes', 'settings', 'tasks', 'studio', 'guide', 'command', 'notebook', 'evidence'];
  const next = () => {
    const key = queue.shift();
    if (!key) return;
    scheduleIdle(() => {
      void warmRoute(key).catch(() => {}).then(() => setTimeout(next, 60));
    }, 800);
  };
  next();
}

export const LazyPreferences = routes.settings;
export const LazyIdeaLibrary = routes.library;
export const LazyPaperLibrary = routes.papers;
export const LazyNotesLibrary = routes.notes;
export const LazyResearchDashboard = routes.tasks;
export const LazyStudio = routes.studio;
export const LazyAgentWorkbench = routes.agent;
export const LazyUserGuide = routes.guide;
export const LazyCommandPalette = routes.command;
export const LazySpaceBackground = routes.stars;
export const LazyEvidencePanel = routes.evidence;
export const LazyNotebook = routes.notebook;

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
