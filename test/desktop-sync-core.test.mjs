import test from 'node:test';
import assert from 'node:assert/strict';
import { annotationKey, filterSnapshot, normalizeScopes, syncTotal } from '../desktop/sync-core.mjs';

test('normalizeScopes defaults to full dataset scopes', () => {
  assert.deepEqual(normalizeScopes([]), ['ideas', 'notes', 'papers']);
  assert.deepEqual(normalizeScopes(['notes']), ['notes']);
});

test('filterSnapshot removes paper payload when papers scope disabled', () => {
  const snap = filterSnapshot({ ideas: [1], notes: [2], papers: [3], paperTranslations: { a: 1 } }, ['ideas', 'notes']);
  assert.deepEqual(snap.ideas, [1]);
  assert.deepEqual(snap.papers, []);
  assert.deepEqual(snap.paperTranslations, {});
});

test('annotationKey dedupes bookmarks consistently', () => {
  const a = annotationKey({ page: 2, kind: 'bookmark', target: 'source', quote: '' });
  const b = annotationKey({ page: 2, kind: 'bookmark', target: 'source' });
  assert.equal(a, b);
  assert.ok(syncTotal({ ideas: 1, papers: 0, translations: 2 }) >= 3);
});