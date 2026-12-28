import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { test } from 'node:test';

import {
  CLI_PROVIDER_IDS,
  filterMobileAgentEntries,
  getFormFactor,
  isCliProviderId,
} from '../mobile-src/platform.mjs';
import {
  assertMobileApiProvider,
  buildApiRequest,
  buildMobileProviderEntries,
  diagnoseMobileApi,
  extractApiText,
  listMobileApiModels,
  normalizeApiConfigPatch,
  parseJsonObject,
  parseQuestion,
  requestMobileApi,
  stripReasoning,
  validateMobileApiUrl,
} from '../mobile-src/mobile/api-client.mjs';
import { originAsset, originDownload, signedUpdate, testUpdateKey } from './helpers/signed-update.mjs';
import { createMobileBridge } from '../mobile-src/mobile/bridge.mjs';
import { createMobileStorage } from '../mobile-src/mobile/store-idb.mjs';
import { runMobilePaperSearch } from '../mobile-src/mobile/paper-search.mjs';
import {
  buildBatchTranslationPrompt,
  buildFailureRecord,
  isReferenceHeavyPage,
  packTranslationBatches,
  parseBatchTranslationArray,
  prepareSourceForTranslation,
  protectInlineTokens,
  restoreInlineTokens,
  retryWithBackoff,
  selectMatchingTerms,
  shouldSkipTranslation,
  splitTranslationChunks,
  translationCacheKey,
} from '../mobile-src/mobile/translation-optimizer.mjs';

const ROOT = fileURLToPath(new URL('..', import.meta.url));

test('mobile platform strictly excludes all CLI providers', () => {
  for (const id of ['codex', 'claude', 'kimi', 'agy']) {
    assert.equal(isCliProviderId(id), true, `${id} should be recognized as CLI`);
    assert.throws(() => assertMobileApiProvider(id), /不支持本机 CLI/);
  }
  const mixed = [
    { id: 'codex', api: false, installed: true },
    { id: 'claude', api: false, installed: true },
    { id: 'kimi', api: false, installed: true },
    { id: 'agy', api: false, installed: true },
    { id: 'openai', api: true, ready: true },
    { id: 'deepseek', api: true, ready: false },
  ];
  const filtered = filterMobileAgentEntries(mixed);
  assert.deepEqual(filtered.map(e => e.id), ['openai', 'deepseek']);

  const mobileEntries = buildMobileProviderEntries({}, []);
  assert.ok(mobileEntries.length >= 9);
  for (const entry of mobileEntries) {
    assert.equal(entry.api, true);
    assert.equal(entry.installed, false);
    assert.equal(CLI_PROVIDER_IDS.includes(entry.id), false);
  }
});

test('validateMobileApiUrl enforces HTTPS on public hosts, allows campus/LAN HTTP, and blocks metadata/non-http schemes', () => {
  assert.equal(validateMobileApiUrl('https://api.openai.com/v1/'), 'https://api.openai.com/v1');
  assert.equal(validateMobileApiUrl('http://192.168.1.20:11434/v1'), 'http://192.168.1.20:11434/v1');
  assert.equal(validateMobileApiUrl('http://tokenshark.ahau.edu.cn/v1'), 'http://tokenshark.ahau.edu.cn/v1');
  assert.equal(validateMobileApiUrl('http://127.0.0.1:8000/v1'), 'http://127.0.0.1:8000/v1');

  assert.throws(() => validateMobileApiUrl('http://api.openai.com/v1'), /HTTPS/);
  assert.throws(() => validateMobileApiUrl('javascript:alert(1)'), /仅支持/);
  assert.throws(() => validateMobileApiUrl('file:///etc/passwd'), /仅支持/);
  assert.throws(() => validateMobileApiUrl('http://169.254.169.254/latest/meta-data'), /安全限制/);
  assert.throws(() => validateMobileApiUrl('https://[::ffff:169.254.169.254]/v1'), /安全限制/);
  assert.throws(() => validateMobileApiUrl('https://user:pass@api.openai.com/v1'), /用户名或密码/);
});

test('buildApiRequest and extractApiText support OpenAI & Anthropic protocols with browser CORS header', () => {
  const oa = buildApiRequest({
    id: 'openai',
    config: { base: 'https://api.openai.com/v1', model: 'gpt-5', key: 'sk-test-oa', protocol: 'openai' },
    system: 'Be concise',
    messages: [{ role: 'user', content: 'Hi' }],
    maxTokens: 512,
  });
  assert.equal(oa.url, 'https://api.openai.com/v1/chat/completions');
  assert.equal(oa.headers.Authorization, 'Bearer sk-test-oa');
  assert.equal(oa.body.messages[0].role, 'system');
  assert.equal(extractApiText('openai', oa, { choices: [{ message: { content: 'Hello!' } }] }), 'Hello!');

  const ant = buildApiRequest({
    id: 'anthropic',
    config: { base: 'https://api.anthropic.com', model: 'claude-sonnet-4-6', key: 'sk-ant-test', protocol: 'anthropic' },
    system: 'Be rigorous',
    messages: [{ role: 'user', content: 'Hello' }],
    maxTokens: 256,
  });
  assert.equal(ant.url, 'https://api.anthropic.com/v1/messages');
  assert.equal(ant.headers['x-api-key'], 'sk-ant-test');
  assert.equal(ant.headers['anthropic-version'], '2023-06-01');
  assert.equal(ant.headers['anthropic-dangerous-direct-browser-access'], 'true');
  assert.equal(ant.body.system, 'Be rigorous');
  assert.equal(
    extractApiText('anthropic', { protocol: 'anthropic' }, { content: [{ type: 'text', text: 'Part 1 ' }, { type: 'text', text: 'Part 2' }] }),
    'Part 1 Part 2',
  );
  assert.throws(
    () => extractApiText('openai', { protocol: 'openai' }, { choices: [{ finish_reason: 'length', message: { content: '...' } }] }),
    /长度上限/,
  );
});

test('stripReasoning, parseJsonObject, and parseQuestion handle reasoning models cleanly', () => {
  const raw = '<think>internal reasoning about {"bad":1}</think>\n```json\n{"question":"验证哪个假设？","options":["前提A","对照B","边界C"]}\n```';
  assert.equal(stripReasoning('<think>hidden</think>final'), 'final');
  const obj = parseJsonObject(raw);
  assert.equal(obj.question, '验证哪个假设？');
  const q = parseQuestion(raw);
  assert.deepEqual(q.options, ['前提A', '对照B', '边界C']);
  assert.throws(() => parseQuestion('{"question":"只有一个选项？","options":["A"]}'), /不完整/);
  assert.throws(() => parseQuestion('{"question":"重复选项？","options":["A","A"]}'), /重复/);
});

test('listMobileApiModels ranks models and diagnoseMobileApi verifies all 4 stages', async () => {
  const mockFetch = async url => {
    if (String(url).endsWith('/models')) {
      return new Response(JSON.stringify({
        data: [{ id: 'deepseek-chat' }, { id: 'deepseek-reasoner' }, { id: 'text-embedding-3' }],
      }), { status: 200, headers: { 'Content-Type': 'application/json' } });
    }
    return new Response(JSON.stringify({
      choices: [{ message: { content: '{"question":"Check?","options":["A","B"]}' } }],
    }), { status: 200, headers: { 'Content-Type': 'application/json' } });
  };
  const cfg = { base: 'https://api.deepseek.com/v1', model: 'deepseek-chat', key: 'sk-ds' };
  const models = await listMobileApiModels('deepseek', cfg, mockFetch);
  assert.ok(models.models.includes('deepseek-reasoner'));
  assert.ok(!models.models.includes('text-embedding-3'));

  const stages = {};
  const ok = await diagnoseMobileApi('deepseek', cfg, undefined, (stage, status, message) => {
    stages[stage] = { status, message };
  }, mockFetch);
  assert.equal(ok, true);
  assert.equal(stages.availability.status, 'passed');
  assert.equal(stages.auth.status, 'passed');
  assert.equal(stages.generation.status, 'passed');
  assert.equal(stages.cancel.status, 'passed');
});

test('requestMobileApi handles API errors clearly without leaking keys', async () => {
  const fakeKey = 'sk-super-secret-value-12345';
  const mockFetch = async () => new Response('invalid api key', { status: 401 });
  await assert.rejects(
    () => requestMobileApi('openai', { base: 'https://api.openai.com/v1', model: 'gpt-5', key: fakeKey }, 'hi', { fetchImpl: mockFetch }),
    err => {
      assert.match(err.message, /认证失败/);
      assert.ok(!err.message.includes(fakeKey), 'error message must never leak API key');
      return true;
    },
  );
});

test('normalizeApiConfigPatch preserves existing key when blank and clears when clearKey is true', () => {
  const saved = normalizeApiConfigPatch('openai', { base: 'https://api.openai.com/v1', model: 'gpt-5', key: 'sk-orig' }, {});
  assert.equal(saved.key, 'sk-orig');
  const updated = normalizeApiConfigPatch('openai', { base: 'https://api.openai.com/v1', model: 'gpt-4o', key: '' }, saved);
  assert.equal(updated.key, 'sk-orig');
  assert.equal(updated.model, 'gpt-4o');
  const cleared = normalizeApiConfigPatch('openai', { base: 'https://api.openai.com/v1', model: 'gpt-4o', clearKey: true }, updated);
  assert.equal(cleared.key, '');
});

test('mobile bridge covers all preload IPC methods, enforces API-Key-only, and persists CRUD + backup', async () => {
  const preload = readFileSync(join(ROOT, 'desktop', 'preload.cjs'), 'utf8');
  const requiredMethods = [...preload.matchAll(/^\s+([a-zA-Z0-9_]+):/gm)].map(m => m[1]);
  assert.ok(requiredMethods.length >= 200);

  const mockFetch = async () => new Response(JSON.stringify({
    choices: [{ message: { content: '这是来自 API Key 的真实回复。' } }],
  }), { status: 200, headers: { 'Content-Type': 'application/json' } });

  const storage = createMobileStorage({ memoryOnly: true });
  const bridge = createMobileBridge({ storage, fetchImpl: mockFetch });

  const missing = requiredMethods.filter(name => typeof bridge[name] !== 'function');
  assert.deepEqual(missing, [], `mobile bridge missing methods: ${missing.join(', ')}`);

  // Enforce API-key-only on default provider & CLI methods
  await assert.rejects(() => bridge.setDefaultAgent('codex'), /不支持本机 CLI/);
  await assert.rejects(() => bridge.configureCliModel('claude', 'sonnet'), /不支持本机 CLI/);
  assert.deepEqual(await bridge.listCliModels('agy'), []);

  // Configure custom API and verify persistence
  await bridge.configureApi('deepseek', { base: 'https://api.deepseek.com/v1', model: 'deepseek-chat', key: 'sk-test-123' });
  await bridge.setDefaultAgent('deepseek');
  const settings = await bridge.getSettings();
  assert.equal(settings.platform, 'mobile');
  assert.equal(settings.apiKeyOnly, true);
  assert.equal(settings.provider, 'deepseek');
  assert.ok(settings.entries.every(e => e.api && !isCliProviderId(e.id)));

  // Reject stdio MCP on mobile
  await assert.rejects(() => bridge.saveMcpServer({ name: 'fs', transport: 'stdio', command: 'npx' }), /HTTP MCP/);
  const mcp = await bridge.saveMcpServer({ name: 'remote', transport: 'http', url: 'https://mcp.example.com/mcp' });
  assert.equal(mcp.transport, 'http');

  // Agent session send, branch, rewind
  const session = await bridge.createAgentSession({ mode: 'chat', title: '测试会话' });
  const sent = await bridge.sendAgentMessage({ sessionId: session.id, message: '你好' });
  assert.equal(sent.session.messages.length, 2);
  assert.match(sent.session.messages[1].content, /API Key/);

  const branched = await bridge.branchAgentSession(session.id, sent.session.messages[0].id);
  assert.equal(branched.messages.length, 1);
  assert.equal(branched.parentId, session.id);

  const rewound = await bridge.rewindAgentSession(session.id, sent.session.messages[0].id, { inclusive: false });
  assert.equal(rewound.session.messages.length, 1);
  assert.equal(rewound.removedCount, 1);

  // Backup omits API keys by default and restores cleanly
  const backup = await bridge.exportBackup({ includeApiKeys: false });
  assert.equal(backup.format, 'sparkseed-mobile-backup');
  assert.equal(backup.data.apiConfigs.deepseek.key, '');

  const fresh = createMobileStorage({ memoryOnly: true });
  await fresh.importSnapshot(backup);
  const restored = await fresh.get('agentSessions', []);
  assert.ok(restored.length >= 2);

  // Note & Idea CRUD
  const idea = await bridge.create({ body: '测试移动思辨想法' }, false);
  assert.equal((await bridge.list()).length, 1);
  const note = await bridge.saveNote({ title: '移动笔记', html: '<p>内容</p>', tags: ['实验'] });
  assert.equal((await bridge.getNote(note.id)).text, '内容');
  await bridge.removeIdea(idea.id);
  assert.equal((await bridge.list()).length, 0);
});

test('mobile paper search deduplicates cross-source hits and isolates per-source failures', async () => {
  const mockFetch = async url => {
    const s = String(url);
    if (s.includes('api.openalex.org')) {
      return new Response(JSON.stringify({
        results: [{
          id: 'https://openalex.org/W1',
          doi: 'https://doi.org/10.1000/abc',
          title: 'Plant Stress Phenotyping',
          publication_year: 2025,
          cited_by_count: 15,
          authorships: [{ author: { display_name: 'Alice' } }],
          primary_location: { source: { display_name: 'Nature Plants' } },
          open_access: { is_oa: true, oa_url: 'https://example.org/paper.pdf' },
          abstract_inverted_index: { Plant: [0], stress: [1] },
        }],
      }), { status: 200 });
    }
    if (s.includes('api.crossref.org')) {
      return new Response(JSON.stringify({
        message: {
          items: [{
            DOI: '10.1000/abc',
            title: ['Plant Stress Phenotyping'],
            'container-title': ['Nature Plants'],
            published: { 'date-parts': [[2025]] },
            'is-referenced-by-count': 20,
            author: [{ given: 'Alice', family: 'Li' }],
          }],
        },
      }), { status: 200 });
    }
    throw new Error('CORS blocked');
  };

  const res = await runMobilePaperSearch({ query: 'plant stress', sources: ['openalex', 'crossref', 'europepmc'] }, { fetchImpl: mockFetch });
  assert.equal(res.results.length, 1);
  assert.deepEqual(res.results[0].sources.sort(), ['crossref', 'openalex']);
  assert.equal(res.results[0].citationCount, 20);
  assert.equal(res.results[0].abstract, 'Plant stress');
  assert.equal(res.sources.europepmc.ok, false);
  assert.equal(res.warnings.length, 1);
});

test('getFormFactor classifies phone, pad portrait, pad landscape, and desktop cleanly', () => {
  assert.equal(getFormFactor(390), 'phone');
  assert.equal(getFormFactor(719), 'phone');
  assert.equal(getFormFactor(768), 'pad-portrait');
  assert.equal(getFormFactor(1023), 'pad-portrait');
  assert.equal(getFormFactor(1440), 'desktop');
});

test('mobile PWA artifacts, CSS invariants, and Capacitor config are valid', () => {
  for (const rel of [
    'mobile.html',
    'vite.mobile.config.mjs',
    'public/manifest.webmanifest',
    'public/sw.js',
    'mobile/capacitor.config.json',
    'mobile/package.json',
    'mobile/README.md',
    'mobile-src/mobile/mobile.css',
    'mobile-src/mobile/entry.js',
  ]) {
    assert.ok(existsSync(join(ROOT, rel)), `${rel} should exist`);
  }

  const html = readFileSync(join(ROOT, 'mobile.html'), 'utf8');
  assert.match(html, /viewport-fit=cover/);
  assert.match(html, /data-platform="mobile"/);
  assert.match(html, /manifest\.webmanifest/);
  assert.match(html, /src="\/mobile-src\/mobile\/entry\.js"/);

  const mobileCss = readFileSync(join(ROOT, 'mobile-src/mobile/mobile.css'), 'utf8');
  assert.ok(!/(^|[^a-zA-Z-])backdrop-filter\s*:/m.test(mobileCss), 'mobile.css must add 0 backdrop-filter declarations');
  assert.match(mobileCss, /safe-area-inset-bottom/);
  assert.match(mobileCss, /100dvh/);
  assert.match(mobileCss, /font-size:\s*16px/);
  assert.match(mobileCss, /max-width:\s*719px/);
  assert.match(mobileCss, /@media\s*\(min-width:\s*720px\)/);
  // Pad (>=720px) inherits desktop layout: must NOT override preferences-layout or awb-inspector into narrow/overlay mode
  const padBlock = mobileCss.slice(mobileCss.indexOf('@media (min-width: 720px)'), mobileCss.indexOf('@media (max-width: 719px)'));
  assert.ok(!padBlock.includes('.preferences-layout'), 'Pad must inherit desktop preferences layout');
  assert.ok(!padBlock.includes('.awb-inspector'), 'Pad must inherit desktop Agent Workbench inspector layout');

  const providerCss = readFileSync(join(ROOT, 'mobile-src/ui/provider-settings.css'), 'utf8');
  assert.ok(!/(^|[^a-zA-Z-])backdrop-filter\s*:/m.test(providerCss), 'provider-settings.css must add 0 backdrop-filter declarations');

  const manifest = JSON.parse(readFileSync(join(ROOT, 'public/manifest.webmanifest'), 'utf8'));
  assert.equal(manifest.display, 'standalone');
  assert.equal(manifest.start_url, './index.html');

  const sw = readFileSync(join(ROOT, 'public/sw.js'), 'utf8');
  assert.match(sw, /req\.method\s*!==\s*'GET'/);
  assert.match(sw, /url\.origin\s*!==\s*self\.location\.origin/);

  const cap = JSON.parse(readFileSync(join(ROOT, 'mobile/capacitor.config.json'), 'utf8'));
  assert.equal(cap.webDir, '../dist-mobile');
  assert.equal(cap.plugins.CapacitorHttp.enabled, true);
});

test('translation optimizer skips non-prose/Chinese/refs, de-hyphenates, batches, and parses arrays', () => {
  assert.equal(prepareSourceForTranslation('optimi-\nzation   method\r\n\r\n\r\nnext'), 'optimization method\n\nnext');
  assert.equal(
    translationCacheKey('optimi-\nzation  method'),
    translationCacheKey('optimization method'),
  );

  assert.equal(shouldSkipTranslation('123.45 + 67.8 = 191.25').skip, true);
  assert.equal(shouldSkipTranslation('[1, 2, 5–8]').skip, true);
  assert.equal(shouldSkipTranslation('https://arxiv.org/abs/2401.00001').skip, true);
  assert.equal(shouldSkipTranslation('10.1000/xyz123').skip, true);
  assert.equal(shouldSkipTranslation('这是一段已经是简体中文的学术论文内容。').skip, true);
  assert.equal(shouldSkipTranslation('[1] Smith J., Doe A. Deep Learning for Time Series. IEEE Trans. Pattern Anal., 2024, 46(2): 100-112.').skip, true);
  assert.equal(shouldSkipTranslation('We propose a lightweight attention mechanism for edge devices.').skip, false);

  const refPage = [
    { text: '[1] Smith J., Lee K. Neural Models. Nature, 2023, 610: 10-20.' },
    { text: '[2] Wang Y., Chen Z. Graph Networks. IEEE Trans., 2024, 12(1): 1-14.' },
    { text: '[3] Patel R. Fast Inference. ACM Proceedings, 2022, pp. 45-55.' },
    { text: '[4] Gomez L. Vision Survey. Journal of AI, 2021, vol. 3, pp. 100-120.' },
  ];
  assert.equal(isReferenceHeavyPage(refPage), true);

  const chunks = splitTranslationChunks('A'.repeat(1500) + '\n\n' + 'B'.repeat(1500), 2200);
  assert.equal(chunks.length, 2);

  const batches = packTranslationBatches([
    { id: 'b1', text: 'First paragraph.' },
    { id: 'b2', text: 'Second paragraph.' },
    { id: 'b3', text: 'Third paragraph.' },
  ], { maxBatchChars: 2200, maxItems: 2 });
  assert.equal(batches.length, 2);
  assert.match(buildBatchTranslationPrompt(batches[0]), /JSON/);

  assert.deepEqual(parseBatchTranslationArray('<think>ok</think>```json\n["第一段","第二段"]\n```', 2), ['第一段', '第二段']);
  assert.equal(parseBatchTranslationArray('["数量不对"]', 2), null);
});

test('mobile bridge contracts align with React callers and batch translation cuts API calls', async () => {
  let apiCalls = 0;
  const mockFetch = async (_url, init) => {
    apiCalls += 1;
    const body = JSON.parse(init.body);
    const prompt = String(body.messages?.[0]?.content || '');
    if (prompt.includes('JSON 字符串数组')) {
      const jsonStart = prompt.indexOf('\n[') + 1;
      const arr = JSON.parse(prompt.slice(jsonStart));
      return new Response(JSON.stringify({
        choices: [{ message: { content: JSON.stringify(arr.map((_, i) => `中文译文${i + 1}`)) } }],
      }), { status: 200, headers: { 'Content-Type': 'application/json' } });
    }
    return new Response(JSON.stringify({
      choices: [{ message: { content: '中文单段译文' } }],
    }), { status: 200, headers: { 'Content-Type': 'application/json' } });
  };

  const storage = createMobileStorage({ memoryOnly: true });
  const bridge = createMobileBridge({ storage, fetchImpl: mockFetch });
  await bridge.configureApi('deepseek', { base: 'https://api.deepseek.com/v1', model: 'deepseek-chat', key: 'sk-test-opt' });
  await bridge.setDefaultAgent('deepseek');

  // searchPapers returns sources array, getPaperSearchConfig returns string IDs
  const searchCfg = await bridge.getPaperSearchConfig();
  assert.ok(Array.isArray(searchCfg.sources));
  assert.equal(typeof searchCfg.sources[0], 'string');

  // importSearchResult unwraps { result } and returns { paperId, downloaded, reason }
  const imported1 = await bridge.importSearchResult({
    result: { title: 'Adaptive Attention', doi: '10.1000/att', year: 2025, authors: ['Alice'], venue: 'ICML', abstract: 'Abstract text.' },
  });
  assert.ok(imported1.paperId);
  assert.equal(imported1.downloaded, false);
  const imported2 = await bridge.importSearchResult({
    result: { title: 'Paper Two', doi: '10.1000/two', year: 2024, authors: ['Bob'], venue: 'NeurIPS', abstract: 'Other text.' },
  });

  // savePaperCategory / removePaperCategory return full array
  const catsAfterAdd = await bridge.savePaperCategory({ name: '深度学习' });
  assert.ok(Array.isArray(catsAfterAdd) && catsAfterAdd.length === 1);
  const catsAfterRemove = await bridge.removePaperCategory(catsAfterAdd[0].id);
  assert.ok(Array.isArray(catsAfterRemove) && catsAfterRemove.length === 0);

  // comparePapers without { generate: true } makes ZERO API calls
  const cmpLoad = await bridge.comparePapers([imported1.paperId, imported2.paperId]);
  assert.equal(apiCalls, 0);
  assert.equal(cmpLoad.papers.length, 2);

  // Seed paper pages for getPaperPage / searchPaper / lookup / batch translation
  await storage.set('paperPages', {
    [imported1.paperId]: [{ page: 1, text: 'We introduce adaptive attention for efficient inference.' }],
  });
  const pageRow = await bridge.getPaperPage(imported1.paperId, 1);
  assert.equal(pageRow.page, 1);
  assert.match(pageRow.text, /adaptive attention/);

  const hits = await bridge.searchPaper(imported1.paperId, 'adaptive');
  assert.equal(hits.length, 1);
  assert.ok(hits[0].preview);

  // lookup: true makes ZERO API calls
  const lookupMiss = await bridge.translatePaper({ id: imported1.paperId, page: 1, lookup: true });
  assert.equal(lookupMiss, null);
  assert.equal(apiCalls, 0);

  // Batch translation packs 3 translatable blocks into 1 API call while skipping numbers/URLs/Chinese/dups
  const batchRes = await bridge.translatePaperBlocksBatch({
    id: imported1.paperId,
    page: 1,
    blocks: [
      { id: 'b1', text: 'First unique English paragraph about neural pruning.' },
      { id: 'b2', text: '123456' },
      { id: 'b3', text: 'https://example.org/data' },
      { id: 'b4', text: '这是已经翻译好的中文段落。' },
      { id: 'b5', text: 'Second unique English paragraph about quantization.' },
      { id: 'b6', text: 'First unique English paragraph about neural pruning.' }, // duplicate!
      { id: 'b7', text: 'Third unique English paragraph about distillation.' },
    ],
  });
  assert.equal(apiCalls, 1, 'all 3 unique prose blocks should translate in ONE single batched request');
  assert.equal(batchRes.calls, 1);
  assert.equal(batchRes.skipped, 3);
  assert.equal(batchRes.cached, 1);
  assert.equal(batchRes.translated.b1, batchRes.translated.b6);
  assert.equal(batchRes.translated.b2, '123456');
  assert.ok(batchRes.stats.estSavedTokens > 400);

  // Re-running batch on the same page hits cache -> ZERO additional API calls!
  const cachedRes = await bridge.translatePaperBlocksBatch({
    id: imported1.paperId,
    page: 1,
    blocks: [
      { id: 'b1', text: 'First unique English paragraph about neural pruning.' },
      { id: 'b5', text: 'Second unique English paragraph about quantization.' },
    ],
  });
  assert.equal(apiCalls, 1, 'cached page should trigger zero additional API calls');
  assert.equal(cachedRes.calls, 0);
  assert.equal(cachedRes.cached, 2);

  // listPaperTranslations matches desktop { pageCount, translations, blocks } shape
  const listed = await bridge.listPaperTranslations(imported1.paperId);
  assert.ok(listed.translations && typeof listed.translations === 'object');
  assert.ok(listed.blocks?.[1]?.b1?.text);

  // stopPaperTranslation cancels by specific request ID
  assert.equal(await bridge.stopPaperTranslation('nonexistent-id'), false);
});

test('layout-aware translation protects formulas, matches glossary, streams batches, retries transients, and isolates failures privately', async () => {
  // Formula & URL placeholder protection
  const masked = protectInlineTokens('Given $E = mc^2$ and $$\\alpha + \\beta$$ at https://example.org/a');
  assert.equal(masked.tokens.length, 3);
  assert.ok(!masked.text.includes('mc^2'));
  assert.ok(!masked.text.includes('https://example.org/a'));
  const restored = restoreInlineTokens(`给定 ${masked.tokens[0].placeholder} 与 ${masked.tokens[1].placeholder}，见 ${masked.tokens[2].placeholder}`, masked.tokens);
  assert.equal(restored.ok, true);
  assert.ok(restored.text.includes('$E = mc^2$'));
  assert.ok(restored.text.includes('$$\\alpha + \\beta$$'));
  assert.ok(restored.text.includes('https://example.org/a'));
  assert.equal(restoreInlineTokens('模型丢失了占位符', masked.tokens).ok, false);

  // Skip formula block kind & bare labels at 0 tokens
  assert.equal(shouldSkipTranslation('x = y + z', { kind: 'formula' }).skip, true);
  assert.equal(shouldSkipTranslation('Figure 2').skip, true);
  assert.equal(shouldSkipTranslation('Table 3').skip, true);

  // Selective glossary matching (only terms appearing in active batch)
  const terms = selectMatchingTerms([
    { term: 'Koopman operator', definition: '库普曼算子。一种线性算子表示。' },
    { term: 'unrelated concept', definition: '无关概念' },
  ], 'We analyze the Koopman operator spectrum.');
  assert.equal(terms.length, 1);
  assert.equal(terms[0].source, 'Koopman operator');

  // Auto-retry retries transient failures and stops on 401 auth errors
  let transientAttempts = 0;
  const recovered = await retryWithBackoff(async () => {
    transientAttempts += 1;
    if (transientAttempts < 2) throw new Error('503 服务暂时不可用');
    return 'ok';
  }, { retries: 2, baseDelayMs: 5 });
  assert.equal(recovered, 'ok');
  assert.equal(transientAttempts, 2);

  let authAttempts = 0;
  await assert.rejects(() => retryWithBackoff(async () => {
    authAttempts += 1;
    throw new Error('API Key 认证失败 (401)');
  }, { retries: 2, baseDelayMs: 5 }), /认证失败/);
  assert.equal(authAttempts, 1);

  // Failure diagnostics omit raw model output and secrets
  const failRec = buildFailureRecord({ paperId: 'p1', page: 2, blockId: 'b9', reason: '连接失败', attempts: 3 });
  assert.equal('rawOutput' in failRec, false);
  assert.equal('key' in failRec, false);

  // End-to-end streaming batch event + formula protection + glossary + isolated failure record
  const streamedBatches = [];
  let attemptCount = 0;
  const secretKey = 'sk-never-log-this-key';
  const mockFetch = async (_url, init) => {
    attemptCount += 1;
    const body = JSON.parse(init.body);
    const prompt = String(body.messages?.[0]?.content || '');
    if (prompt.includes('FAIL_ME_NOW')) {
      return new Response('auth denied', { status: 401 });
    }
    if (prompt.includes('JSON 字符串数组')) {
      assert.ok(prompt.includes('术语:Koopman operator=库普曼算子'), 'batch prompt should carry only matching glossary term');
      assert.ok(prompt.includes('⟦F0⟧'), 'formula should be masked as placeholder');
      const arr = JSON.parse(prompt.slice(prompt.indexOf('\n[') + 1));
      return new Response(JSON.stringify({
        choices: [{ message: { content: JSON.stringify(arr.map(t => `译:${t}`)) } }],
      }), { status: 200, headers: { 'Content-Type': 'application/json' } });
    }
    return new Response(JSON.stringify({ choices: [{ message: { content: '单段译文' } }] }), { status: 200 });
  };

  const storage = createMobileStorage({ memoryOnly: true });
  const bridge = createMobileBridge({ storage, fetchImpl: mockFetch });
  await bridge.configureApi('deepseek', { base: 'https://api.deepseek.com/v1', model: 'deepseek-chat', key: secretKey });
  await bridge.setDefaultAgent('deepseek');
  await storage.set('glossary', {
    p1: [
      { term: 'Koopman operator', definition: '库普曼算子，线性算子。' },
      { term: 'unused term', definition: '不会出现' },
    ],
  });
  bridge.onTranslationBatch(evt => streamedBatches.push(evt));

  const res = await bridge.translatePaperBlocksBatch({
    id: 'p1',
    page: 1,
    blocks: [
      { id: 'b1', kind: 'body', text: 'The Koopman operator satisfies $x_{t+1}=Kx_t$ in latent space.' },
      { id: 'b2', kind: 'body', text: 'We evaluate prediction error across three horizons.' },
      { id: 'b3', kind: 'formula', text: 'L = \\|x - \\hat{x}\\|^2' },
    ],
  });
  assert.ok(streamedBatches.length >= 1, 'should emit progressive batch updates');
  assert.ok(res.translated.b1.includes('$x_{t+1}=Kx_t$'), 'formula must be restored verbatim');
  assert.equal(res.translated.b3, 'L = \\|x - \\hat{x}\\|^2', 'formula block skipped verbatim');
  assert.equal(res.skipped, 1);
  assert.equal(res.stats.formulasProtected, 1);
  assert.equal(res.stats.glossaryMatches, 1);

  // Trigger isolated failure and verify privacy-safe diagnostics
  await assert.rejects(() => bridge.translatePaperBlock({
    id: 'p1', page: 2, blockId: 'bfail', source: 'FAIL_ME_NOW english text here', autoRetry: false,
  }), /认证失败/);
  const diag = await bridge.exportTranslationDiagnostics('p1');
  assert.equal(diag.failureCount, 1);
  assert.ok(!JSON.stringify(diag).includes(secretKey), 'diagnostics must never leak API key');
  await bridge.clearTranslationFailures('p1');
  assert.equal((await bridge.getTranslationFailures('p1')).length, 0);

  // Ensure UI copy keeps zero internal competitor brand mentions
  for (const rel of ['mobile-src/bilingual-reader.jsx', 'mobile-src/paper-details.jsx', 'mobile-src/mobile/mobile.css']) {
    const content = readFileSync(join(ROOT, rel), 'utf8');
    assert.ok(!/neoread/i.test(content), `${rel} must not mention NeoRead in UI copy or styles`);
  }

  // OpenAI omits tight max_tokens by default; Anthropic gets generous >= 4096 floor
  const oaNoCap = buildApiRequest({
    id: 'deepseek',
    config: { base: 'https://api.deepseek.com/v1', model: 'deepseek-chat', key: 'sk-x', protocol: 'openai' },
    messages: [{ role: 'user', content: 'hi' }],
    maxTokens: null,
  });
  assert.equal('max_tokens' in oaNoCap.body, false, 'OpenAI-compatible request should omit max_tokens when null');

  const antFloor = buildApiRequest({
    id: 'anthropic',
    config: { base: 'https://api.anthropic.com', model: 'claude-sonnet-4-6', key: 'sk-y', protocol: 'anthropic' },
    messages: [{ role: 'user', content: 'hi' }],
    maxTokens: null,
  });
  assert.ok(antFloor.body.max_tokens >= 4096, 'Anthropic request must keep generous max_tokens floor');

  // Auto-bisect when provider returns finish_reason: length
  const seenLengths = [];
  const bisectFetch = async (_url, init) => {
    const body = JSON.parse(init.body);
    const prompt = String(body.messages?.[0]?.content || '');
    seenLengths.push(prompt.length);
    if (prompt.length > 220) {
      return new Response(JSON.stringify({
        choices: [{ finish_reason: 'length', message: { content: 'truncated...' } }],
      }), { status: 200, headers: { 'Content-Type': 'application/json' } });
    }
    return new Response(JSON.stringify({
      choices: [{ finish_reason: 'stop', message: { content: '分块译文' } }],
    }), { status: 200, headers: { 'Content-Type': 'application/json' } });
  };
  const bStorage = createMobileStorage({ memoryOnly: true });
  const bBridge = createMobileBridge({ storage: bStorage, fetchImpl: bisectFetch });
  await bBridge.configureApi('deepseek', { base: 'https://api.deepseek.com/v1', model: 'deepseek-chat', key: 'sk-bisect' });
  await bBridge.setDefaultAgent('deepseek');
  const longPara = 'We evaluate adaptive sparse attention across long genomic sequences. '.repeat(5).trim();
  const bisectedOut = await bBridge.translatePaperBlock({
    id: 'p2', page: 1, blockId: 'blong', source: longPara, autoRetry: false,
  });
  assert.ok(seenLengths.length >= 3, 'should bisect and retry both halves on finish_reason=length');
  assert.match(bisectedOut, /分块译文/);
});

test('endpoint preview, error classification, provider enabled/models, latency, and full-paper translate+DB+QA work end-to-end', async () => {
  const { classifyApiError, resolveApiEndpoint } = await import('../desktop/api-presets.mjs');
  const { extractCitedPages, retrievePaperQaSnippets } = await import('../desktop/paper-qa.mjs');

  // Endpoint preview normalization + raw `#` override + warnings
  const oaPrev = resolveApiEndpoint('deepseek', 'https://api.deepseek.com/v1/', 'openai');
  assert.equal(oaPrev.endpoint, 'https://api.deepseek.com/v1/chat/completions');
  assert.equal(oaPrev.warnings.length, 0);

  const antPrev = resolveApiEndpoint('anthropic', 'https://api.anthropic.com', 'anthropic');
  assert.equal(antPrev.endpoint, 'https://api.anthropic.com/v1/messages');

  const rawPrev = resolveApiEndpoint('custom', 'https://my-proxy.example.com/gw/run#', 'openai');
  assert.equal(rawPrev.rawOverride, true);
  assert.equal(rawPrev.endpoint, 'https://my-proxy.example.com/gw/run');

  const dupV1 = resolveApiEndpoint('custom', 'https://api.example.com/v1/v1', 'openai');
  assert.ok(dupV1.warnings.some(w => w.includes('/v1/v1')));

  // Error classifier produces actionable Chinese guidance
  assert.equal(classifyApiError('401 unauthorized').code, 'auth');
  assert.equal(classifyApiError('HTTP 404').code, 'not_found');
  assert.equal(classifyApiError('429 rate limit').code, 'quota');
  assert.equal(classifyApiError('输出达到长度上限').code, 'length');

  // Provider enabled toggle + pinned models + latencyMs diagnostics
  const storage = createMobileStorage({ memoryOnly: true });
  let qaCalls = 0;
  const mockFetch = async (_url, init) => {
    const body = JSON.parse(init?.body || '{}');
    const sys = String(body.messages?.find(m => m.role === 'system')?.content || '');
    const prompt = String(body.messages?.at(-1)?.content || '');
    if (prompt.includes('Return only this valid JSON object')) {
      return new Response(JSON.stringify({
        choices: [{ message: { content: '{"question":"Check?","options":["A","B"]}' } }],
      }), { status: 200 });
    }
    if (prompt.includes('【已入库双语片段】')) {
      qaCalls += 1;
      assert.match(prompt, /p\.1/);
      assert.match(prompt, /自适应稀疏注意力/);
      return new Response(JSON.stringify({
        choices: [{ message: { content: '本文提出了自适应稀疏注意力机制，显著降低了计算复杂度 [p.1]。' } }],
      }), { status: 200 });
    }
    if (sys.includes('已入库双语论文页')) {
      assert.match(sys, /自适应稀疏注意力/);
      return new Response(JSON.stringify({
        choices: [{ message: { content: '根据已入库论文，核心方法是自适应稀疏注意力 [p.1]。' } }],
      }), { status: 200 });
    }
    if (prompt.includes('译为简体中文')) {
      if (prompt.includes('Page 2')) {
        return new Response(JSON.stringify({
          choices: [{ message: { content: '实验表明该方法在三个基准上提升显著。' } }],
        }), { status: 200 });
      }
      return new Response(JSON.stringify({
        choices: [{ message: { content: '我们提出自适应稀疏注意力机制用于高效长序列建模。' } }],
      }), { status: 200 });
    }
    return new Response(JSON.stringify({ choices: [{ message: { content: 'OK' } }] }), { status: 200 });
  };

  const bridge = createMobileBridge({ storage, fetchImpl: mockFetch });
  await bridge.configureApi('deepseek', {
    base: 'https://api.deepseek.com/v1',
    model: 'deepseek-chat',
    models: ['deepseek-chat', 'deepseek-reasoner'],
    key: 'sk-full-qa',
    enabled: true,
  });
  await bridge.setDefaultAgent('deepseek');

  const diag = await bridge.testConnection('deepseek');
  assert.equal(diag.status, 'ready');
  assert.ok(diag.latencyMs >= 1);

  const settingsAfterCfg = await bridge.getSettings();
  const ds = settingsAfterCfg.entries.find(e => e.id === 'deepseek');
  assert.deepEqual(ds.models, ['deepseek-chat', 'deepseek-reasoner']);

  // Disable provider -> must reject active usage while remaining in settings
  await bridge.configureApi('deepseek', {
    base: 'https://api.deepseek.com/v1',
    model: 'deepseek-chat',
    key: '',
    enabled: false,
  });
  await assert.rejects(() => bridge.askPaperQuestion({ question: 'test' }), /已停用/);
  await bridge.configureApi('deepseek', {
    base: 'https://api.deepseek.com/v1',
    model: 'deepseek-chat',
    key: '',
    enabled: true,
  });

  // One-click full-paper translation -> persisted to DB -> powers Q&A and Agent chat
  await storage.set('papers', [{
    id: 'p-full', title: 'Adaptive Sparse Attention', author: 'Alice', page_count: 3, status: 'ready',
  }]);
  await storage.set('paperPages', {
    'p-full': [
      { page: 1, text: 'We propose adaptive sparse attention for efficient long-sequence modeling.' },
      { page: 2, text: 'Page 2 experiments show significant improvements across three benchmarks.' },
      { page: 3, text: 'References\n[1] Smith J. (2022) Deep Models. IEEE Transactions.\n[2] Doe A. (2023) Fast Attention. ACM Proceedings.\n[3] Lee K. (2024) Sparse Nets. Nature.' },
    ],
  });

  const progressEvents = [];
  bridge.onFullTranslationProgress(e => progressEvents.push(e));
  const fullRes = await bridge.translatePaperFull({ id: 'p-full', skipReferences: true });
  assert.equal(fullRes.indexedPages, 2, 'pages 1 & 2 translated and indexed into DB');
  assert.equal(fullRes.skipped, 1, 'reference page 3 skipped');
  assert.ok(progressEvents.some(e => e.status === 'done'));

  // Re-running hits DB cache without extra calls
  const resumeRes = await bridge.translatePaperFull({ id: 'p-full', skipReferences: true });
  assert.equal(resumeRes.cached, 2);

  // Paper Q&A retrieves stored Chinese translation and cites [p.1]
  const qaRes = await bridge.askPaperQuestion({ id: 'p-full', question: '这篇文章提出了什么方法？' });
  assert.equal(qaCalls, 1);
  assert.match(qaRes.answer, /自适应稀疏注意力/);
  assert.deepEqual(extractCitedPages(qaRes.answer, [1, 2]), [1]);
  assert.ok(qaRes.citations.some(c => c.page === 1));

  // Normal Agent chat also injects indexed paper excerpts from DB
  const session = await bridge.createAgentSession({ mode: 'chat', title: '论文对话' });
  const chatRes = await bridge.sendAgentMessage({ sessionId: session.id, message: '自适应稀疏注意力的核心是什么？' });
  assert.match(chatRes.session.messages[1].content, /自适应稀疏注意力/);

  // Desktop SQLite store + IPC parity check
  const paperStoreSrc = readFileSync(join(ROOT, 'desktop/paper-store.mjs'), 'utf8');
  assert.match(paperStoreSrc, /paper_qa_chunks/);
  const mainSrc = readFileSync(join(ROOT, 'desktop/main.mjs'), 'utf8');
  assert.match(mainSrc, /papers:translate-full/);
  assert.match(mainSrc, /papers:ask-qa/);
  const preloadSrc = readFileSync(join(ROOT, 'desktop/preload.cjs'), 'utf8');
  assert.match(preloadSrc, /translatePaperFull/);
  assert.match(preloadSrc, /askPaperQuestion/);

  // Ensure shared snippet retrieval prefers translated bilingual chunks
  const ranked = retrievePaperQaSnippets({
    chunks: [
      { paperId: 'p1', title: 'A', page: 1, sourceText: 'attention method', translatedText: '' },
      { paperId: 'p1', title: 'A', page: 2, sourceText: 'attention method', translatedText: '注意力机制方法' },
    ],
    query: '注意力',
    activePaperId: 'p1',
  });
  assert.equal(ranked[0].page, 2);

  // Keep UI copy clean of external competitor names
  for (const rel of ['mobile-src/ui/provider-settings.jsx', 'mobile-src/bilingual-reader.jsx', 'mobile-src/mobile/mobile.css']) {
    const content = readFileSync(join(ROOT, rel), 'utf8');
    assert.ok(!/cherry studio|lobechat|chatbox|neoread|obsidian/i.test(content), `${rel} should not mention competitor brands in copy`);
  }
});

test('first-launch GitHub Star prompt and 18:9 phone CSS invariants are valid', async () => {
  const starJsx = readFileSync(join(ROOT, 'src/ui/star-prompt.jsx'), 'utf8');
  assert.match(starJsx, /github\.com\/thewnz\/sparkseed/);
  assert.match(starJsx, /已点星，跳过/);
  assert.match(starJsx, /未点星，去点星/);
  assert.match(starJsx, /sparkseed\.githubStarPrompt\.v1/);
  assert.match(starJsx, /createPortal/);

  const starCss = readFileSync(join(ROOT, 'src/ui/star-prompt.css'), 'utf8');
  assert.ok(!/(^|[^a-zA-Z-])backdrop-filter\s*:/m.test(starCss), 'star-prompt.css must add 0 backdrop-filter declarations');

  const mainJsx = readFileSync(join(ROOT, 'src/main.jsx'), 'utf8');
  assert.match(mainJsx, /FirstLaunchStarPrompt/);

  const mobileCss = readFileSync(join(ROOT, 'mobile-src/mobile/mobile.css'), 'utf8');
  assert.match(mobileCss, /\.library-command-bar/);
  assert.match(mobileCss, /\.paper-library-toolbar \.paper-filter/);
  assert.match(mobileCss, /\[role="tooltip"\][\s\S]{0,60}display:\s*none\s*!important/);

  const providerCss = readFileSync(join(ROOT, 'mobile-src/ui/provider-settings.css'), 'utf8');
  assert.match(providerCss, /\.ps-shell \.ps-sticky-footer > button\.quiet/);
  assert.match(providerCss, /height:\s*44px/);

  // Ensure no nested <main> elements inside Agent Workbench or Provider Settings
  assert.ok(!/<main\b/.test(readFileSync(join(ROOT, 'src/agent-workbench.jsx'), 'utf8')));
  assert.ok(!/<main\b/.test(readFileSync(join(ROOT, 'mobile-src/ui/provider-settings.jsx'), 'utf8')));

  // Ensure listStudioProjects matches desktop { projects, generating } contract (prevents .find crash)
  const mem = createMobileStorage({ memoryOnly: true });
  const testBridge = createMobileBridge({ storage: mem });
  const shelf = await testBridge.listStudioProjects();
  assert.ok(Array.isArray(shelf.projects));
  assert.equal(shelf.generating, null);
  const removedShelf = await testBridge.removeStudioProject('missing');
  assert.ok(Array.isArray(removedShelf.projects));
});

test('mobile in-app update push checks updates.json, emits banner events, and adapts paper reader across all phone ratios', async () => {
  const openedUrls = [];
  const availableEvents = [];
  const progressEvents = [];
  const mockFetch = async url => {
    assert.match(String(url), /^https:\/\/.+updates\.json$/);
    return new Response(JSON.stringify(signedUpdate({
      version: '9.9.0',
      downloadUrl: originDownload,
      notes: '移动端新版本测试',
      assets: {
        'android-apk': {
          name: 'Sparkseed-Mobile-9.9.0-android-debug.apk',
          url: originAsset('9.9.0', 'Sparkseed-Mobile-9.9.0-android-debug.apk'),
          sha256: 'a'.repeat(64),
          size: 21_000_000,
        },
        'mobile-pwa': {
          name: 'Sparkseed-Mobile-9.9.0-PWA.zip',
          url: originAsset('9.9.0', 'Sparkseed-Mobile-9.9.0-PWA.zip'),
          sha256: 'b'.repeat(64),
          size: 16_000_000,
        },
      },
    })), { status: 200, headers: { 'Content-Type': 'application/json' } });
  };

  const storage = createMobileStorage({ memoryOnly: true });
  const bridge = createMobileBridge({
    storage,
    fetchImpl: mockFetch,
    updatePublicKey: testUpdateKey,
    openExternal: url => openedUrls.push(url),
  });
  bridge.onUpdateAvailable(ev => availableEvents.push(ev));
  bridge.onUpdateProgress(ev => progressEvents.push(ev));

  const settings = await bridge.getSettings();
  assert.equal(settings.autoCheckUpdates, true);
  assert.match(settings.defaultUpdateSource, /updates\.json$/);
  assert.equal(settings.updateSource, settings.defaultUpdateSource);

  const release = await bridge.checkRelease();
  assert.equal(release.available, true);
  assert.equal(release.status, 'available');
  assert.equal(release.latest, '9.9.0');
  assert.equal(availableEvents.length, 1);
  assert.ok(progressEvents.some(e => e.state === 'available' && e.version === '9.9.0'));
  assert.ok(release.installer?.url);

  await bridge.downloadReleaseUpdate();
  assert.equal(openedUrls.length, 1);
  assert.match(openedUrls[0], /Sparkseed-Mobile-9\.9\.0/);

  const restored = await bridge.clearReleaseSource();
  assert.equal(restored, settings.defaultUpdateSource);

  // Verify paper reader mobile CSS covers all phone aspect ratios (16:9, 18:9, 19.5:9, 20:9, 21:9, 320px)
  const mobileCss = readFileSync(join(ROOT, 'mobile-src/mobile/mobile.css'), 'utf8');
  assert.match(mobileCss, /\.desk-reading-views\.segmented-pills/);
  assert.match(mobileCss, /\.desk-deck\[data-open="true"\]/);
  assert.match(mobileCss, /\.desk-mobile-backdrop/);
  assert.match(mobileCss, /\.update-push-banner/);
  assert.match(mobileCss, /@media\s*\(max-height:\s*690px\)/);
  assert.match(mobileCss, /@media\s*\(min-height:\s*830px\)/);
});
