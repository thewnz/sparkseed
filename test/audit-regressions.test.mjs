import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';

import { blockedTexReason, sanitizePrintHtml } from '../desktop/latex-guard.mjs';
import { openStore } from '../desktop/store.mjs';
import { latexToTypst } from '../src/formula-history.mjs';
import { nearestIdeas } from '../src/idea-map.mjs';
import { createMobileBridge } from '../src/mobile/bridge.mjs';
import { createMobileStorage } from '../src/mobile/store-idb.mjs';
import { retryWithBackoff } from '../src/mobile/translation-optimizer.mjs';

test('latex-guard blocks quoted external paths and strips style / slash-delimited handlers', () => {
  assert.match(blockedTexReason('\\input "/etc/passwd"'), /目录以外/);
  assert.match(blockedTexReason('\\include{"C:\\\\secret\\\\doc.tex"}'), /目录以外/);
  assert.match(blockedTexReason('\\input{"../parent.tex"}'), /目录以外/);
  assert.equal(blockedTexReason('\\input "sections/intro.tex"'), '');

  const sanitized = sanitizePrintHtml(
    '<style>body{display:none}</style><img/onerror="alert(1)" src="data:image/png;base64,ok"><p>安全正文</p>',
  );
  assert.doesNotMatch(sanitized, /<style|display:none|onerror|alert/i);
  assert.match(sanitized, /data:image\/png;base64,ok/);
  assert.match(sanitized, /安全正文/);
});

test('qaIndex.searchCandidates prefilters relevant pages and handles empty or limit bounds', () => {
  const store = openStore(':memory:');
  try {
    store.papers.createLinked({ id: 'p1', title: 'Attention Mechanisms' });
    store.papers.createLinked({ id: 'p2', title: 'Organic Catalysis' });
    store.papers.qaIndex.upsertPage('p1', 1, 'Sparse transformer routing lowers memory cost', '稀疏路由降低显存开销');
    store.papers.qaIndex.upsertPage('p2', 1, 'Palladium catalyst selectivity in ethanol', '钯催化剂乙醇选择性');

    assert.deepEqual(store.papers.qaIndex.searchCandidates(''), []);
    assert.deepEqual(store.papers.qaIndex.searchCandidates('a'), []);

    const hitsEn = store.papers.qaIndex.searchCandidates('transformer memory', 10);
    assert.equal(hitsEn.length, 1);
    assert.equal(hitsEn[0].paperId, 'p1');

    const hitsZh = store.papers.qaIndex.searchCandidates('催化剂', 10);
    assert.equal(hitsZh.length, 1);
    assert.equal(hitsZh[0].paperId, 'p2');
  } finally {
    store.close();
  }
});

test('latexToTypst converts integral, subseteq, and top without leaving raw backslashes', () => {
  const expr = latexToTypst('\\int_0^1 x^\\top \\, dx \\subseteq \\frac{a}{b}');
  assert.match(expr, /(?:^|\s)integral(?:_|\s|$)/);
  assert.match(expr, /\bsubset\.eq\b/);
  assert.match(expr, /\btop\b/);
  assert.match(expr, /\(a\) \/ \(b\)/);
  assert.doesNotMatch(expr, /\\(?:int|subseteq|top|frac)\b/);
});

test('nearestIdeas ranks cosine-similar ideas and excludes self or unrelated entries', () => {
  const make = (id, body, paper = '') => ({ id, body, paper, excerpt: '', discussion: [] });
  const target = make('a', 'graph neural network molecular property prediction', 'GNN chemistry');
  const close = make('b', 'molecular property prediction with graph neural networks', 'Molecular GNN');
  const partial = make('c', 'neural network pruning for mobile inference', '');
  const unrelated = make('d', 'historical pottery excavation along yellow river', '');

  const ranked = nearestIdeas(target, [target, unrelated, partial, close], 2);
  assert.equal(ranked[0].id, 'b');
  assert.ok(!ranked.some(item => item.id === 'a'));
  assert.ok(!ranked.some(item => item.id === 'd'));
  assert.deepEqual(nearestIdeas(target, [target]), []);
});

test('mobile bridge regression contracts: evidence, quiz SRS, triage, studio id, runSource, comparePapers', async () => {
  const mockFetch = async url => {
    if (String(url).includes('api.openalex.org')) {
      return new Response(JSON.stringify({
        results: [{
          id: 'https://openalex.org/W1',
          display_name: 'Sample OpenAlex Paper',
          publication_year: 2025,
          primary_location: { landing_page_url: 'https://example.org/paper' },
          abstract_inverted_index: { Hello: [0], world: [1] },
        }],
      }), { status: 200, headers: { 'Content-Type': 'application/json' } });
    }
    throw new Error(`unexpected fetch: ${url}`);
  };
  const storage = createMobileStorage({ memoryOnly: true });
  const bridge = createMobileBridge({ storage, fetchImpl: mockFetch });

  // getTriage default object when missing
  const emptyTriage = await bridge.getTriage('missing-paper');
  assert.equal(emptyTriage.decision, '');
  assert.equal(emptyTriage.seconds, 0);

  // changeEvidence create -> rename -> add-link -> edit -> unlink -> delete
  let claims = await bridge.changeEvidence('idea-1', { action: 'create', text: '初始论断' });
  assert.equal(claims.length, 1);
  const claimId = claims[0].id;
  claims = await bridge.changeEvidence('idea-1', { action: 'rename', claimId, text: '修订论断' });
  assert.equal(claims[0].text, '修订论断');
  claims = await bridge.changeEvidence('idea-1', { action: 'add-link', claimId, link: { refId: 'p1', relation: 'supports', note: '' } });
  const linkId = claims[0].links[0].id;
  claims = await bridge.changeEvidence('idea-1', { action: 'edit', claimId, linkId, relation: 'contradicts', note: '反例' });
  assert.equal(claims[0].links[0].relation, 'contradicts');
  assert.equal(claims[0].links[0].note, '反例');
  claims = await bridge.changeEvidence('idea-1', { action: 'unlink', claimId, linkId });
  assert.equal(claims[0].links.length, 0);
  claims = await bridge.changeEvidence('idea-1', { action: 'delete', claimId });
  assert.equal(claims.length, 0);

  // reviewQuiz string SRS ratings
  await storage.set('quizzes', {
    p1: [{ id: 'q1', paper_id: 'p1', question: 'Q', answer: 'A', interval: 2, ease: 2.5, reviews: 0, due: new Date().toISOString() }],
  });
  const again = await bridge.reviewQuiz('q1', 'again');
  assert.equal(again.interval, 0);
  const hard = await bridge.reviewQuiz('q1', 'hard');
  assert.ok(hard.interval >= 1);
  const good = await bridge.reviewQuiz('q1', 'good');
  assert.ok(good.interval >= hard.interval);
  const easy = await bridge.reviewQuiz('q1', 'easy');
  assert.ok(easy.interval > good.interval);

  // createStudioProject returns string id
  const projectId = await bridge.createStudioProject({ title: '流程图' });
  assert.equal(typeof projectId, 'string');
  assert.ok(projectId.startsWith('sp'));

  // runSource accepts string or object 3rd arg and returns { entries }
  await assert.rejects(() => bridge.runSource('openalex', 'test', 'mcp'), /HTTP MCP/);
  await assert.rejects(() => bridge.runSource('openalex', 'test', { mode: 'mcp' }), /HTTP MCP/);
  const srcRes = await bridge.runSource('openalex', 'test', 'api');
  assert.ok(Array.isArray(srcRes.entries));
  assert.equal(srcRes.entries[0].title, 'Sample OpenAlex Paper');

  // comparePapers preserves requested column order
  await storage.set('papers', [
    { id: 'p-a', title: 'Alpha Paper', year: 2024, venue: 'ICML', read_status: 'done', imported: '2025-01-01T00:00:00Z' },
    { id: 'p-b', title: 'Beta Paper', year: 2025, venue: 'NeurIPS', read_status: 'reading', imported: '2025-01-02T00:00:00Z' },
  ]);
  const cmp = await bridge.comparePapers(['p-b', 'p-a']);
  assert.deepEqual(cmp.papers.map(p => p.id), ['p-b', 'p-a']);
  assert.deepEqual(cmp.metadata[0].values, ['2025', '2024']);
});

test('mobile storage exportSnapshot strips API, MCP, and paper-search secrets unless requested', async () => {
  const storage = createMobileStorage({ memoryOnly: true });
  await storage.set('apiConfigs', { openai: { base: 'https://api.openai.com/v1', model: 'gpt-5', key: 'sk-secret' } });
  await storage.set('mcpServers', [{ id: 'm1', name: 'Remote', url: 'https://mcp.example.com', token: 'tok-secret' }]);
  await storage.set('paperSearchConfig', { openalexKey: 'oa-secret', pubmedKey: 'pm-secret', semanticKey: 'ss-secret', enabled: true });

  const safeSnap = await storage.exportSnapshot({ includeApiKeys: false });
  assert.equal(safeSnap.data.apiConfigs.openai.key, '');
  assert.equal(safeSnap.data.mcpServers[0].token, '');
  assert.equal(safeSnap.data.paperSearchConfig.openalexKey, '');
  assert.equal(safeSnap.data.paperSearchConfig.pubmedKey, '');
  assert.equal(safeSnap.data.paperSearchConfig.semanticKey, '');
  assert.equal(safeSnap.data.paperSearchConfig.enabled, true);

  const fullSnap = await storage.exportSnapshot({ includeApiKeys: true });
  assert.equal(fullSnap.data.apiConfigs.openai.key, 'sk-secret');
  assert.equal(fullSnap.data.mcpServers[0].token, 'tok-secret');
  assert.equal(fullSnap.data.paperSearchConfig.openalexKey, 'oa-secret');
});

test('retryWithBackoff cleans up abort listener after successful backoff retry', async () => {
  const listeners = new Set();
  const fakeSignal = {
    aborted: false,
    addEventListener(type, fn) { if (type === 'abort') listeners.add(fn); },
    removeEventListener(type, fn) { if (type === 'abort') listeners.delete(fn); },
  };
  let calls = 0;
  const value = await retryWithBackoff(async () => {
    calls += 1;
    if (calls < 2) throw new Error('429 额度');
    return 'ok';
  }, { retries: 2, baseDelayMs: 5, signal: fakeSignal });
  assert.equal(value, 'ok');
  assert.equal(calls, 2);
  assert.equal(listeners.size, 0);
});

test('desktop store set-based removeIdea and work.consolidateMemory work cleanly in one transaction', () => {
  const store = openStore(':memory:');
  try {
    const idea = store.create({ body: '测试想法', excerpt: '', paper: '', page: '' }, 'openai');
    const job = store.work.enqueue({ ideaId: idea.id, kind: 'initial', revision: 'r1', provider: 'openai', input: {} });
    store.work.effects.enqueue('launch', job.id, { jobId: job.id });
    store.work.effects.enqueue('notify', `notification:${idea.id}:done`, { ideaId: idea.id });
    store.removeIdea(idea.id);
    assert.equal(store.get(idea.id), undefined);
    assert.equal(store.work.list(idea.id).length, 0);

    store.work.addManualMemory('使用 AdamW 学习率预热');
    store.work.addManualMemory('训练 Transformer 时采用余弦退火');
    const mems = store.work.memories();
    const consolidated = store.work.consolidateMemory([{ ids: [mems[0].id, mems[1].id], text: '采用 AdamW + 余弦退火预热', kind: 'method' }]);
    assert.equal(consolidated.filter(m => m.status === 'active').length, 1);
    assert.equal(consolidated.filter(m => m.status === 'withdrawn').length, 2);
  } finally {
    store.close();
  }
});

test('desktop sidebar never renders mobile-more-trigger and desktop styles hide it defensively', () => {
  const sidebarSrc = readFileSync(new URL('../src/sidebar.jsx', import.meta.url), 'utf8');
  const stylesSrc = readFileSync(new URL('../src/styles.css', import.meta.url), 'utf8');
  assert.match(sidebarSrc, /isMobileRuntime\(\)/);
  assert.match(sidebarSrc, /\{mobileRuntime && <button[\s\S]*?mobile-more-trigger/);
  assert.match(stylesSrc, /\.app-dock \.mobile-more-trigger[\s\S]*?display:\s*none;/);
});
