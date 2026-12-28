import test from 'node:test';
import assert from 'node:assert/strict';
import { openStore } from '../desktop/store.mjs';
import { buildResearchOverview, storeOverview } from '../desktop/research-overview.mjs';
import { createSyncSnapshot } from '../desktop/sync-snapshot.mjs';
import { createMobileBridge } from '../mobile-src/mobile/bridge.mjs';
import { createMobileStorage } from '../mobile-src/mobile/store-idb.mjs';

test('research overview counts each translated page once on desktop and mobile', async () => {
  const store = openStore(':memory:');
  try {
    store.create({ body: '一个想法', excerpt: '', paper: '', page: '' });
    store.notes.save({ title: '笔记', html: '<p>内容</p>', text: '内容' });
    store.papers.create({ id: 'p1', hash: 'h1', filename: 'a.pdf', title: 'Paper A' });
    store.papers.finish('p1', 'ready');
    store.papers.createLinked({ id: 'p2', title: 'Paper B' });
    store.papers.setReadStatus('p1', 'done');
    store.papers.saveTranslation('p1', 1, 'k', '第一页译文');
    store.papers.qaIndex.upsertPage('p1', 1, 'source', '第一页译文');
    store.papers.blockTranslations.save('p1', 2, 'b1', 'hash', '段落');
    store.papers.blockTranslations.save('p1', 2, 'b2', 'hash', '译文');
    store.papers.annotations.save({ paperId: 'p1', kind: 'highlight', page: 1, quote: 'quote' });

    const desk = storeOverview(store);
    assert.equal(desk.papers, 2);
    assert.equal(desk.ideas, 1);
    assert.equal(desk.notes, 1);
    assert.equal(desk.translatedPapers, 1);
    assert.equal(desk.translatedPages, 2);
    assert.equal(desk.translatedChars, 9);
    assert.equal(desk.annotations, 1);
    assert.deepEqual(desk.reading, { unread: 1, reading: 0, done: 1 });
    assert.equal(desk.days.length, 30);
    assert.equal(desk.days.at(-1).pages, 2);
    assert.equal(desk.days.at(-1).added, 4);
    assert.equal(desk.recent[0].title, 'Paper A');

    const bridge = createMobileBridge({ storage: createMobileStorage({ memoryOnly: true }), fetchImpl: globalThis.fetch });
    await bridge.importPeerSyncBundle(createSyncSnapshot(() => store).getExportSnapshot());
    const mobile = await bridge.accountCall('overview');
    for (const key of ['papers', 'ideas', 'notes', 'translatedPapers', 'translatedPages', 'translatedChars', 'annotations']) {
      assert.equal(mobile[key], desk[key], key);
    }
  } finally {
    store.close();
  }
});

test('research overview ignores translations of removed papers', () => {
  const view = buildResearchOverview({ papers: [], translations: [{ paperId: 'gone', page: 1, chars: 10, at: Date.now() }] });
  assert.equal(view.translatedPapers, 0);
  assert.equal(view.translatedPages, 0);
  assert.deepEqual(view.recent, []);
});

test('research overview counts whole-page translations without qaIndex in 30-day activity', () => {
  const store = openStore(':memory:');
  try {
    store.papers.create({ id: 'p1', hash: 'h1', filename: 'a.pdf', title: 'Paper A' });
    store.papers.saveTranslation('p1', 1, 'k1', '整页译文测试');
    const desk = storeOverview(store);
    assert.equal(desk.translatedPages, 1);
    assert.equal(desk.days.at(-1).pages, 1);
    assert.ok(desk.recent[0].at);
  } finally {
    store.close();
  }
});
