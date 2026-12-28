import test from 'node:test';
import assert from 'node:assert/strict';
import { createLanSyncServer, parsePairingInput } from '../desktop/lan-sync.mjs';
import { createMobileBridge } from '../mobile-src/mobile/bridge.mjs';
import { createMobileStorage } from '../mobile-src/mobile/store-idb.mjs';
import { extractPageBlocks } from '../src/pdf-layout.mjs';

test('parsePairingInput supports sparkseed://, http://?pin=, and host:port + pin', () => {
  assert.deepEqual(parsePairingInput('sparkseed://192.168.1.25:43210/123456'), {
    baseUrl: 'http://192.168.1.25:43210',
    pin: '123456',
  });
  assert.deepEqual(parsePairingInput('http://10.0.0.8:4000?pin=654321'), {
    baseUrl: 'http://10.0.0.8:4000',
    pin: '654321',
  });
  assert.deepEqual(parsePairingInput('192.168.1.9:5555', '998877'), {
    baseUrl: 'http://192.168.1.9:5555',
    pin: '998877',
  });
  assert.deepEqual(parsePairingInput('192.168.1.9', '998877'), {
    baseUrl: 'http://192.168.1.9:43210',
    pin: '998877',
  });
  assert.throws(() => parsePairingInput('192.168.1.9:5555', '123'), /6 位/);
});

test('Desktop LAN Sync server <-> Mobile Bridge bidirectional sync merges ideas, notes, and papers with PIN guard and idempotency', async () => {
  const desktopIdeas = [{ id: 'd-idea-1', body: 'Desktop idea about sparse attention', created: '2026-12-27T10:00:00Z' }];
  const desktopNotes = [{ id: 'd-note-1', title: 'Desktop Note', content: 'Method derivation', format: 'md' }];
  const desktopPapers = [{ id: 'd-paper-1', title: 'Attention Is All You Need', year: 2017, venue: 'NeurIPS', page_count: 2 }];
  const desktopTranslations = {
    'd-paper-1': { 1: '**核心发现**：我们提出复杂度为 $O(n \\log n)$ 的稀疏注意力机制 [1]。' },
  };
  const desktopBlockTranslations = {
    'd-paper-1': { 1: { 'p1-b0': { text: '注意力机制即一切', source_hash: 'h1' } } },
  };
  const desktopAnnotations = {
    'd-paper-1': [{ id: 'ann-1', page: 1, kind: 'highlight', target: 'translation', quote: '稀疏注意力机制', note: '关键创新' }],
  };

  const server = createLanSyncServer({
    deviceName: 'Test-Desktop',
    appVersion: '0.8.0',
    getExportSnapshot: ({ summaryOnly } = {}) => (summaryOnly
      ? { counts: { ideas: desktopIdeas.length, notes: desktopNotes.length, papers: desktopPapers.length } }
      : {
        counts: { ideas: desktopIdeas.length, notes: desktopNotes.length, papers: desktopPapers.length },
        ideas: desktopIdeas,
        notes: desktopNotes,
        papers: desktopPapers,
        paperTranslations: desktopTranslations,
        paperBlockTranslations: desktopBlockTranslations,
        paperAnnotations: desktopAnnotations,
      }),
    applyImportSnapshot: incoming => {
      let ideas = 0;
      let notes = 0;
      let papers = 0;
      let translations = 0;
      for (const i of incoming.ideas || []) {
        if (!desktopIdeas.some(d => d.body === i.body)) { desktopIdeas.push(i); ideas++; }
      }
      for (const n of incoming.notes || []) {
        if (!desktopNotes.some(d => d.title === n.title)) { desktopNotes.push(n); notes++; }
      }
      for (const p of incoming.papers || []) {
        if (!desktopPapers.some(d => d.title === p.title)) { desktopPapers.push(p); papers++; }
      }
      for (const [pid, pageMap] of Object.entries(incoming.paperTranslations || {})) {
        if (!desktopTranslations[pid]) desktopTranslations[pid] = {};
        for (const [pg, txt] of Object.entries(pageMap || {})) {
          if (!desktopTranslations[pid][pg]) { desktopTranslations[pid][pg] = txt; translations++; }
        }
      }
      return { ideas, notes, papers, translations };
    },
  });

  const st = await server.start(0);
  try {
    assert.match(st.qrSvg || '', /<svg/i, 'Desktop LAN Sync must generate a scannable SVG QR code');
    const pairPageRes = await fetch(`http://127.0.0.1:${st.port}/pair?pin=${st.pin}`);
    assert.equal(pairPageRes.status, 200);
    const pairHtml = await pairPageRes.text();
    assert.match(pairHtml, /Sparkseed 跨端一键配对/);
    const localPair = `sparkseed://127.0.0.1:${st.port}/${st.pin}`;
    const phone = createMobileBridge({ storage: createMobileStorage({ memoryOnly: true }), fetchImpl: globalThis.fetch });
    const pad = createMobileBridge({ storage: createMobileStorage({ memoryOnly: true }), fetchImpl: globalThis.fetch });

    // Seed phone-only data
    await phone.create({ body: 'Mobile quick capture on train' });
    await phone.saveNote({ title: 'Mobile Reading Note', content: 'Key takeaway', format: 'md' });

    // Wrong PIN must be rejected with 401
    await assert.rejects(
      () => phone.pingLanSync(`http://127.0.0.1:${st.port}`, '000000'),
      /配对码|401/
    );

    // 1. Desktop <-> Phone bidirectional LAN sync (includes translated paper, blocks & annotations!)
    const res1 = await phone.runLanSync(localPair);
    assert.equal(res1.ok, true);
    assert.equal(res1.deviceName, 'Test-Desktop');
    assert.equal(res1.pulled.ideas, 1);
    assert.equal(res1.pulled.notes, 1);
    assert.equal(res1.pulled.papers, 1);
    assert.ok(res1.pulled.translations >= 2, 'Phone must receive Desktop page + block translations without re-translating');
    assert.equal(res1.pushed.ideas, 1);
    assert.equal(res1.pushed.notes, 1);

    // Verify Phone has Desktop's translated paper, QA index, and annotation immediately
    const phoneTr = await phone.listPaperTranslations('d-paper-1');
    assert.match(phoneTr.translations[1] || '', /稀疏注意力机制/);
    assert.equal(phoneTr.blocks[1]?.['p1-b0']?.text, '注意力机制即一切');
    const phoneAnn = await phone.listAnnotations('d-paper-1');
    assert.equal(phoneAnn.length, 1);

    // 2. Phone <-> Pad direct sync package (NO PC required!)
    const peerBundle = await phone.exportPeerSyncBundle();
    assert.equal(peerBundle.format, 'sparkseed-sync-v1');
    const padMerged = await pad.importPeerSyncBundle(peerBundle);
    assert.equal(padMerged.ideas, 2);
    assert.equal(padMerged.notes, 2);
    assert.equal(padMerged.papers, 1);
    assert.ok(padMerged.translations >= 2, 'Pad must receive translated paper from Phone without re-translating');

    const padTr = await pad.listPaperTranslations('d-paper-1');
    assert.match(padTr.translations[1] || '', /O\(n \\log n\)/);
    assert.equal(padTr.blocks[1]?.['p1-b0']?.text, '注意力机制即一切');

    // Second Phone -> Pad import is idempotent (0 duplicates)
    const padMerged2 = await pad.importPeerSyncBundle(peerBundle);
    assert.equal(padMerged2.ideas, 0);
    assert.equal(padMerged2.notes, 0);
    assert.equal(padMerged2.papers, 0);
    assert.equal(padMerged2.translations, 0);

    // Second Desktop <-> Phone LAN sync is idempotent (0 duplicates)
    const res2 = await phone.runLanSync(localPair);
    assert.equal(res2.pulled.ideas, 0);
    assert.equal(res2.pulled.notes, 0);
    assert.equal(res2.pulled.papers, 0);
    assert.equal(res2.pulled.translations, 0);
    assert.equal(res2.pushed.ideas, 0);
    assert.equal(res2.pushed.notes, 0);
    const faviconRes = await fetch(`http://127.0.0.1:${st.port}/favicon.ico?pin=${st.pin}`);
    assert.equal(faviconRes.status, 204);

    const paired = await fetch(`http://127.0.0.1:${st.port}/api/lan-sync/pair`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'X-Sparkseed-Pin': st.pin },
      body: JSON.stringify({ clientId: 'phone-a', name: '测试手机' }),
    }).then(r => r.json());
    assert.equal(paired.ok, true);
    assert.match(paired.token || '', /.+/) ;

    const scoped = createLanSyncServer({
      deviceName: 'Scope-Desktop',
      appVersion: '0.8.0',
      loadState: () => ({ scopes: ['ideas', 'notes'], devices: [], history: [] }),
      saveState: () => {},
      getExportSnapshot: ({ scopes } = {}) => ({
        ideas: [{ id: 'x', body: 'idea' }],
        notes: [],
        papers: [{ id: 'p', title: 'Paper' }],
        counts: { ideas: 1, notes: 0, papers: 1 },
        scopes,
      }),
      applyImportSnapshot: () => ({ ideas: 0, notes: 0, papers: 0 }),
    });
    const scopedSt = await scoped.start(0);
  try {
    const exportRes = await fetch(`http://127.0.0.1:${scopedSt.port}/api/lan-sync/export?scope=ideas&pin=${scopedSt.pin}`, {
      headers: { 'X-Sparkseed-Pin': scopedSt.pin },
    }).then(r => r.json());
    assert.equal(exportRes.ok, true);
    assert.equal(exportRes.data.papers.length, 0);
  } finally {
    await scoped.stop();
  }

    const tokenRes = await fetch(`http://127.0.0.1:${st.port}/api/lan-sync/ping`, {
      headers: { 'X-Sparkseed-Token': paired.token },
    }).then(r => r.json());
    assert.equal(tokenRes.ok, true);
  } finally {
    await server.stop();
  }
});

test('mobile checkRelease falls back to GitHub Releases API when raw updates.json is unreachable', async () => {
  const storage = createMobileStorage({ memoryOnly: true });
  const mockFetch = async url => {
    const s = String(url);
    if (s.includes('raw.githubusercontent.com')) throw new Error('network blocked');
    if (s.includes('api.github.com/repos/thewnz/sparkseed/releases/latest')) {
      return new Response(JSON.stringify({
        tag_name: 'v0.9.5',
        html_url: 'https://github.com/thewnz/sparkseed/releases/tag/v0.9.5',
        body: 'Fallback channel release notes',
        assets: [
          { name: 'Sparkseed-Mobile-0.9.5-android-debug.apk', browser_download_url: 'https://github.com/thewnz/sparkseed/releases/download/v0.9.5/Sparkseed-Mobile-0.9.5-android-debug.apk', size: 21000000 },
        ],
      }), { status: 200, headers: { 'Content-Type': 'application/json' } });
    }
    return new Response('{}', { status: 404 });
  };
  const mobile = createMobileBridge({ storage, fetchImpl: mockFetch });
  const rel = await mobile.checkRelease();
  assert.equal(rel.available, true);
  assert.equal(rel.latest, '0.9.5');
  assert.match(rel.installer?.url || '', /0\.9\.5.*\.apk/);
});

test('band-aware XY-Cut extractPageBlocks preserves 2-column order, splits headings/lists/formulas, and strips footers', () => {
  const vp = { width: 600, height: 800, scale: 1 };
  const mk = (str, x, y, w, h = 10) => ({ str, width: w, transform: [1, 0, 0, h, x, 800 - y] });
  const blocks = extractPageBlocks({
    items: [
      mk('Published as a conference paper at ICLR 2025', 140, 26, 320, 8),
      mk('4', 296, 776, 10, 8),
      mk('A Unified Framework for Scientific Translation', 70, 70, 460, 16),
      mk('1. Introduction', 40, 125, 110, 12),
      mk('First paragraph sentence one.', 40, 145, 180, 10),
      mk('Second paragraph indented start.', 56, 160, 210, 10),
      mk('• Bullet item one.', 44, 178, 180, 10),
      mk('L(θ) = -∑ log p(y|x) (1)', 92, 200, 130, 10),
      mk('Left trailing line 1.', 40, 224, 210, 10),
      mk('Left trailing line 2.', 40, 238, 210, 10),
      mk('Left trailing line 3.', 40, 252, 210, 10),
      mk('Left trailing line 4.', 40, 266, 210, 10),
      mk('Left trailing line 5.', 40, 280, 210, 10),
      mk('2. Method', 320, 125, 90, 12),
      mk('Right column line 1.', 320, 145, 220, 10),
      mk('Right column line 2.', 320, 160, 220, 10),
      mk('Right column line 3.', 320, 190, 220, 10),
      mk('Right column line 4.', 320, 204, 220, 10),
      mk('Right column line 5.', 320, 218, 220, 10),
      mk('Right column line 6.', 320, 232, 220, 10),
      mk('Right column line 7.', 320, 246, 220, 10),
      mk('Right column line 8.', 320, 260, 220, 10),
      mk('Right column line 9.', 320, 274, 220, 10),
      mk('Table 1: Benchmark results across models.', 60, 320, 480, 10),
    ],
  }, vp, 1);

  assert.ok(!blocks.some(b => /ICLR 2025|^4$/.test(b.text)), 'must strip running header & page number');
  assert.equal(blocks[0].kind, 'title');
  const introIdx = blocks.findIndex(b => b.kind === 'heading' && b.text === '1. Introduction');
  const methodIdx = blocks.findIndex(b => b.kind === 'heading' && b.text === '2. Method');
  assert.ok(introIdx > 0 && methodIdx > introIdx, '1. Introduction must precede 2. Method without merging');
  assert.ok(blocks.some(b => b.kind === 'list' && b.text.includes('Bullet item one')));
  assert.ok(blocks.some(b => b.kind === 'formula' && b.text.includes('L(θ)')));
  assert.ok(blocks.some(b => b.kind === 'caption' && b.text.startsWith('Table 1:')));
});
