import test from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { openStore } from '../desktop/store.mjs';
import { SYNCED_TRANSLATION, createSyncSnapshot } from '../desktop/sync-snapshot.mjs';
import { createLanSyncServer } from '../desktop/lan-sync.mjs';
import { createMobileBridge } from '../mobile-src/mobile/bridge.mjs';
import { createMobileStorage } from '../mobile-src/mobile/store-idb.mjs';

const none = { ideas: 0, notes: 0, papers: 0, translations: 0, annotations: 0 };

function desktop() {
  const store = openStore(':memory:');
  const events = [];
  return { store, events, ...createSyncSnapshot(() => store, (channel, value) => events.push([channel, value])) };
}

function phone() {
  const storage = createMobileStorage({ memoryOnly: true });
  return { storage, bridge: createMobileBridge({ storage, fetchImpl: globalThis.fetch }) };
}

test('desktop and mobile exchange real ideas, notes, papers and translations', async () => {
  const desk = desktop();
  const mobile = phone();
  try {
    const idea = desk.store.create({ body: '电脑上的想法', excerpt: '摘录', paper: 'Paper A', page: '3' });
    desk.store.rateIdea(idea.id, 'researchValue', 4);
    desk.store.notes.save({ title: '电脑笔记', html: '<p>方法推导</p>', text: '方法推导', tags: ['方法'] });
    desk.store.notes.save({ title: '讨论记录', html: '<p>讨论内容</p>', text: '讨论内容', sourceType: 'idea', sourceId: idea.id });
    desk.store.papers.create({ id: 'desk-paper', hash: 'h1', filename: 'a.pdf', title: 'Paper A' });
    desk.store.papers.finish('desk-paper', 'ready');
    desk.store.papers.saveTranslation('desk-paper', 1, 'k', '第一页译文');
    desk.store.papers.blockTranslations.save('desk-paper', 2, 'b1', 'hash', '段落译文');
    desk.store.papers.annotations.save({ paperId: 'desk-paper', kind: 'highlight', page: 1, quote: 'quote' });
    desk.store.papers.notes.save('desk-paper', { html: '<p>阅读笔记</p>', text: '阅读笔记' });

    const pulled = await mobile.bridge.importPeerSyncBundle(desk.getExportSnapshot());
    assert.deepEqual(pulled, { ideas: 1, notes: 2, papers: 1, translations: 2, annotations: 2 });
    const [mIdea] = await mobile.bridge.list();
    assert.equal(mIdea.body, '电脑上的想法');
    assert.equal(mIdea.research_value, 4);
    const mNotes = await mobile.bridge.listNotes();
    const mNote = mNotes.find(n => n.title === '电脑笔记');
    assert.equal(mNote.text, '方法推导');
    assert.equal(mNote.html, '<p>方法推导</p>');
    assert.deepEqual(mNote.tags, ['方法']);
    assert.equal(mNotes.find(n => n.title === '讨论记录').sourceId, mIdea.id);
    const [mPaper] = await mobile.bridge.listPapers();
    assert.equal(mPaper.status, 'linked');
    const mTr = await mobile.bridge.listPaperTranslations(mPaper.id);
    assert.equal(mTr.translations[1], '第一页译文');
    assert.equal(mTr.blocks[2].b1.source_hash, 'hash');
    assert.equal((await mobile.bridge.listAnnotations(mPaper.id))[0].paperId, mPaper.id);
    assert.equal((await mobile.bridge.getPaperNote(mPaper.id)).text, '阅读笔记');

    assert.deepEqual(await mobile.bridge.importPeerSyncBundle(desk.getExportSnapshot()), none);
    assert.deepEqual(desk.applyImportSnapshot((await mobile.bridge.exportPeerSyncBundle()).data), none);

    const pIdea = await mobile.bridge.create({ body: '手机上的想法' });
    await mobile.bridge.rateIdea(pIdea.id, 'importance', 5);
    await mobile.bridge.saveNote({ title: '手机笔记', html: '<p>随手记录</p>', text: '随手记录' });
    const { paperId } = await mobile.bridge.importSearchResult({ result: { title: 'Paper B', year: 2024, doi: '10.1000/xyz' } });
    const tr = await mobile.storage.get('translationsV2', {});
    tr[paperId] = { pages: { 1: { text: '手机译文', source_hash: 'm', updated: '2026-12-28T00:00:00Z' } }, blocks: {} };
    await mobile.storage.set('translationsV2', tr);
    await mobile.bridge.saveAnnotation({ paperId, kind: 'note', page: 1, quote: 'q2', note: '疑问' });

    desk.events.length = 0;
    const pushed = desk.applyImportSnapshot((await mobile.bridge.exportPeerSyncBundle()).data);
    assert.deepEqual(pushed, { ideas: 1, notes: 1, papers: 1, translations: 1, annotations: 1 });
    assert.equal(desk.store.list().find(i => i.body === '手机上的想法').importance, 5);
    assert.equal(desk.store.notes.list().find(n => n.title === '手机笔记').text, '随手记录');
    const dPaper = desk.store.papers.list().find(p => p.title === 'Paper B');
    assert.equal(dPaper.status, 'linked');
    assert.equal(dPaper.year, 2024);
    assert.equal(desk.store.papers.translation(dPaper.id, 1, SYNCED_TRANSLATION), '手机译文');
    assert.equal(desk.store.papers.annotations.list(dPaper.id)[0].note, '疑问');
    for (const channel of ['ideas:changed', 'notes:changed', 'papers:changed', 'annotations:changed']) {
      assert.ok(desk.events.some(([c]) => c === channel), channel);
    }
    assert.deepEqual(desk.applyImportSnapshot((await mobile.bridge.exportPeerSyncBundle()).data), none);
    assert.deepEqual(await mobile.bridge.importPeerSyncBundle(desk.getExportSnapshot()), none);
  } finally {
    desk.store.close();
  }
});

test('sync import tolerates malformed input and legacy shapes', async () => {
  const desk = desktop();
  const mobile = phone();
  try {
    const messy = {
      ideas: [null, 3, { body: '' }, { body: 'x'.repeat(9000) }],
      notes: [{ content: '旧格式笔记\n第二行' }, { title: { bad: true } }],
      papers: [{ id: 'p', title: 'P', year: 'abc', source_url: 'javascript:alert(1)' }],
      paperTranslations: { p: { 0: 'bad', 1: { text: '对象译文' }, 2: {} } },
      paperBlockTranslations: { p: { 1: { b: { text: '块' } } } },
      paperAnnotations: { p: [{ kind: 'weird', page: 1, quote: 'x' }] },
    };
    const d = desk.applyImportSnapshot(messy);
    const m = await mobile.bridge.importPeerSyncBundle(messy);
    assert.deepEqual(d, { ideas: 1, notes: 1, papers: 1, translations: 2, annotations: 0 });
    assert.deepEqual(m, d);
    assert.equal(desk.store.papers.list()[0].source_url, '');
    assert.equal(desk.store.notes.list()[0].title, '旧格式笔记');
    assert.deepEqual(desk.applyImportSnapshot(messy), none);
    assert.deepEqual(await mobile.bridge.importPeerSyncBundle(messy), none);
  } finally {
    desk.store.close();
  }
});

test('a new full-page translation replaces the synced one', () => {
  const store = openStore(':memory:');
  try {
    store.papers.create({ id: 'p', hash: 'h', filename: 'p.pdf', title: 'P' });
    store.papers.addPage('p', 1, 'source text');
    store.papers.saveTranslation('p', 1, SYNCED_TRANSLATION, '同步来的很长的旧译文');
    const key = createHash('sha256').update('zh-CN\0').update('source text').digest('hex');
    store.papers.saveTranslation('p', 1, key, '新译文');
    assert.equal(store.papers.translationsAll('p').translations[1], '新译文');
  } finally {
    store.close();
  }
});

test('LAN sync between the real desktop store and the mobile bridge', async () => {
  const desk = desktop();
  const mobile = phone();
  desk.store.create({ body: 'desktop', excerpt: '', paper: '', page: '' });
  await mobile.bridge.create({ body: 'mobile' });
  const server = createLanSyncServer({ deviceName: 'PC', discoveryPort: 0, getExportSnapshot: desk.getExportSnapshot, applyImportSnapshot: desk.applyImportSnapshot });
  const st = await server.start(0);
  try {
    const res = await mobile.bridge.runLanSync(`sparkseed://127.0.0.1:${st.port}/${st.pin}`);
    assert.equal(res.pulled.ideas, 1);
    assert.equal(res.pushed.ideas, 1);
    assert.equal(desk.store.list().length, 2);
  } finally {
    await server.stop();
    desk.store.close();
  }
});
