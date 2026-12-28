import { safeGet, safeSet } from './safe-storage.mjs';

const storageKey = 'sparkseed.star.preferences';
export const starQualities = { performance: '流畅', balanced: '精细', cinematic: '电影' };
const defaults = { quality: 'cinematic', brightness: 1, motion: true, links: true };

export const initialStarCamera = { x: 0, y: 0, scale: 1 };
export const initialStarView = { camera: initialStarCamera, selectedId: '' };

export function loadStarPreferences() {
  try {
    const saved = JSON.parse(safeGet(storageKey) || 'null');
    return {
      quality: Object.hasOwn(starQualities, saved?.quality) ? saved.quality : defaults.quality,
      brightness: Number.isFinite(saved?.brightness) ? Math.max(.3, Math.min(1.5, saved.brightness)) : 1,
      motion: saved?.motion !== false,
      links: saved?.links !== false,
    };
  } catch { return { ...defaults }; }
}

export function saveStarPreferences(value) {
  safeSet(storageKey, JSON.stringify(value));
}
