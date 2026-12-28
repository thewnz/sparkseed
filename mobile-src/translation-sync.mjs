import { desktopBlockHash, isDesktopBlockHash, isMobileBlockHash, translationCacheKey } from '../desktop/scientific-translator.mjs';

const hashOf = rec => rec?.sourceHash || rec?.source_hash || '';

export function needsReconcile(saved) {
  if (!saved) return false;
  for (const key in saved) {
    const hash = hashOf(saved[key]);
    if (isDesktopBlockHash(hash) || isMobileBlockHash(hash)) return true;
  }
  return false;
}

/**
 * Re-keys saved block translations onto the current segmentation.
 * Records whose source no longer exists on the page are dropped.
 * Returns null when nothing changed.
 */
export async function reconcileBlockTranslations(blocks, saved) {
  if (!Array.isArray(blocks) || !blocks.length || !needsReconcile(saved)) return null;
  const byHash = new Map();
  let wantsDesktop = false;
  let wantsMobile = false;
  for (const rec of Object.values(saved)) {
    const hash = hashOf(rec);
    if (isDesktopBlockHash(hash)) wantsDesktop = true;
    else if (isMobileBlockHash(hash)) wantsMobile = true;
    else continue;
    byHash.set(hash, rec);
  }
  if (wantsDesktop && !globalThis.crypto?.subtle) return null;
  const next = {};
  for (const block of blocks) {
    if (block.kind === 'figure' || !block.text?.trim()) continue;
    const own = saved[block.id];
    const ownHash = hashOf(own);
    if (own && !isDesktopBlockHash(ownHash) && !isMobileBlockHash(ownHash)) {
      next[block.id] = own;
      continue;
    }
    const source = block.text.trim().slice(0, 8000);
    let hit = wantsMobile ? byHash.get(translationCacheKey(source)) : undefined;
    if (!hit && wantsDesktop) hit = byHash.get(await desktopBlockHash(source));
    if (hit) next[block.id] = hit;
  }
  const before = Object.keys(saved);
  const after = Object.keys(next);
  if (before.length === after.length && after.every(id => saved[id] === next[id])) return null;
  return next;
}
