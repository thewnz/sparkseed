import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildAcademicBatchPrompt,
  buildAcademicTranslationPrompt,
  buildContextTail,
  BUILTIN_ACADEMIC_GLOSSARY,
  createSerialQueue,
  extractAutoTerminology,
  lookupBuiltinTranslation,
  parseTranslationBatch,
  polishTranslation,
  prepareSourceForTranslation,
  protectAcademicTokens,
  restoreAcademicTokens,
  runAcademicTranslation,
  runBlockBatches,
  runConcurrentPool,
  sanitizeTranslationOutput,
  selectMatchingTerms,
  shouldSkipAcademicTranslation,
  validateTranslationQuality,
} from '../desktop/scientific-translator.mjs';
import { attachCroppedFigures, extractPageBlocks } from '../src/pdf-layout.mjs';
import { openStore } from '../desktop/store.mjs';
import { createSyncSnapshot } from '../desktop/sync-snapshot.mjs';
import { createMobileBridge } from '../mobile-src/mobile/bridge.mjs';
import { createMobileStorage } from '../mobile-src/mobile/store-idb.mjs';
import {
  protectInlineTokens,
  restoreInlineTokens,
  sanitizeTranslationOutput as mobileSanitize,
} from '../mobile-src/mobile/translation-optimizer.mjs';

test('scientific translator normalizes PDF ligatures and extracts paper acronyms automatically', () => {
  const cleaned = prepareSourceForTranslation('Ef\ufb01cient \ufb02ow opti-\nmization for Large Language Model (LLM) and Retrieval-Augmented Generation (RAG).');
  assert.equal(cleaned, 'Efficient flow optimization for Large Language Model (LLM) and Retrieval-Augmented Generation (RAG).');

  const terms = extractAutoTerminology(cleaned);
  assert.equal(terms.length, 2);
  assert.equal(terms[0].source, 'LLM');
  assert.equal(terms[1].source, 'RAG');

  const matched = selectMatchingTerms(terms, 'We evaluate RAG on biomedical benchmarks.');
  assert.equal(matched.length, 1);
  assert.equal(matched[0].source, 'RAG');
});

test('scientific translator protects LaTeX, PDF bare math, stats, chemical formulas, code and citations with self-healing restore', () => {
  const src = 'We minimize $L(\\theta) = -\\log p(y|x)$ with complexity O(n log n), achieving p < 0.001 and R² = 0.94 on H₂O catalysis [1, 2] using `AdamW`.';
  const { text: masked, tokens } = protectAcademicTokens(src);
  assert.ok(tokens.length >= 6, `expected >= 6 protected tokens, got ${tokens.length}`);
  assert.ok(!masked.includes('O(n log n)'));
  assert.ok(!masked.includes('p < 0.001'));
  assert.ok(!masked.includes('H₂O'));
  assert.ok(!masked.includes('`AdamW`'));
  assert.ok(!masked.includes('[1, 2]'));

  // Simulate LLM introducing spacing/bracket drift on placeholders (BabelDOC-style self-healing)
  const drifted = masked
    .replace('⟦F0⟧', '⟦ F0 ⟧')
    .replace('⟦F1⟧', '[F1]');
  const restored = restoreAcademicTokens(drifted, tokens);
  assert.equal(restored.ok, true);
  assert.ok(restored.repaired >= 1);
  assert.ok(restored.text.includes('$L(\\theta) = -\\log p(y|x)$'));
  assert.ok(restored.text.includes('O(n log n)'));
  assert.ok(restored.text.includes('p < 0.001'));
  assert.ok(restored.text.includes('H₂O'));
  assert.ok(restored.text.includes('[1, 2]'));
  assert.ok(restored.text.includes('`AdamW`'));

  // Missing placeholder detection triggers quality gate failure
  const broken = masked.replace(tokens[0].placeholder, '');
  const quality = validateTranslationQuality(src, broken, tokens);
  assert.equal(quality.ok, false);
  assert.ok(quality.reasons.some(r => r.startsWith('missing_tokens:')));
});

test('scientific translator sanitizes reasoning tags/preambles, builds context-aware academic prompts, and matches mobile optimizer', () => {
  const raw = '<think>internal reasoning</think>\n以下是简体中文翻译：\n**核心发现**：模型在 `ImageNet` 上提升显著。';
  const clean = sanitizeTranslationOutput(raw);
  assert.equal(clean, '**核心发现**：模型在 `ImageNet` 上提升显著。');
  assert.equal(mobileSanitize(raw), clean);

  const tail = buildContextTail('本文提出了一种基于注意力机制的轻量级多模态架构。该方法在多项基准上取得了最优性能。');
  assert.ok(tail.includes('最优性能'));

  const prompt = buildAcademicTranslationPrompt('We propose ⟦F0⟧.', {
    terms: [{ source: 'LLM', target: '大语言模型（LLM）' }],
    contextTail: tail,
    kind: 'heading',
    missingPlaceholders: ['⟦F0⟧'],
  });
  assert.match(prompt, /信达雅/);
  assert.match(prompt, /术语：/);
  assert.match(prompt, /上文/);
  assert.match(prompt, /修正/);

  const batchPrompt = buildAcademicBatchPrompt([{ text: 'Item 1 ⟦F0⟧' }], { contextTail: tail });
  assert.match(batchPrompt, /JSON\s*字符串数组/);
  assert.match(batchPrompt, /上文/);

  // Verify mobile protectInlineTokens also protects bare PDF math & self-heals drift
  const mob = protectInlineTokens('We observe α = 0.05 and CO₂ flux [3].');
  assert.ok(mob.tokens.length >= 2);
  const mobDrifted = mob.text.replace(mob.tokens[0].placeholder, `[${mob.tokens[0].id}]`);
  const mobRestored = restoreInlineTokens(mobDrifted, mob.tokens);
  assert.equal(mobRestored.ok, true);
  assert.ok(mobRestored.text.includes('α = 0.05'));
  assert.ok(mobRestored.text.includes('CO₂'));
});

test('scientific translator restores double-bracket [[F0]] cleanly, catches short untranslated English, and retries missing placeholders after bisection', async () => {
  const { text: masked, tokens } = protectAcademicTokens('Loss $L(x) = x^2$ is small [1].');
  const doubleBracket = masked.replace('⟦F0⟧', '[[F0]]').replace('⟦C1⟧', '[[C1]]');
  const restored = restoreAcademicTokens(doubleBracket, tokens);
  assert.equal(restored.ok, true);
  assert.ok(!restored.text.includes(']]'));
  assert.ok(!restored.text.includes('] ]'));
  assert.ok(restored.text.includes('$L(x) = x^2$'));
  assert.ok(restored.text.includes('[1]'));

  const shortEcho = validateTranslationQuality(
    'This method significantly improves accuracy across benchmarks.',
    'This method significantly improves accuracy across benchmarks.',
    [],
  );
  assert.equal(shortEcho.ok, false);
  assert.ok(shortEcho.reasons.includes('untranslated_prose'));

  // Simulate length-limit bisection (depth=1) followed by a dropped placeholder on first sub-chunk attempt
  const longSrc = `${'First half discusses $E = mc^2$ in detail. '.repeat(6)}${'Second half evaluates [2] carefully. '.repeat(6)}`;
  let calls = 0;
  let sawRetryAfterBisect = false;
  const out = await runAcademicTranslation(longSrc, {
    maxChars: 1200,
    buildPrompt: (text, { missingPlaceholders }) => {
      if (missingPlaceholders?.length) sawRetryAfterBisect = true;
      return `${missingPlaceholders?.length ? 'FIX:' : ''}${text}`;
    },
    request: async prompt => {
      calls += 1;
      if (calls === 1) throw new Error('触发输出长度上限');
      if (calls === 2) return '第一部分讨论了能量关系。'; // drops ⟦F0⟧ at depth=1
      return `译文：${prompt.replace(/^FIX:/, '')}`;
    },
  });
  assert.equal(sawRetryAfterBisect, true);
  assert.ok(out.includes('$E = mc^2$'));
  assert.ok(out.includes('[2]'));
});

test('pdf-layout preserves narrow-gutter 2-column order, centered 2-line titles, and CJK column continuations', () => {
  const viewport = { width: 600, height: 800, scale: 1 };
  const item = (str, x, y, w, fs = 10) => ({
    str,
    width: w,
    transform: [fs, 0, 0, fs, x, 800 - y],
  });
  // Centered 2-line title + narrow-gutter (9pt / 600 = 0.015) two-column body
  const items = [
    item('Attention Mechanisms for Long-Context Scientific', 72, 90, 456, 16),
    item('Document Modeling', 228, 112, 144, 16),
    // 6 rows of 2-column text with narrow gutter (left ends at 296, right starts at 305 -> gap 9/600 = 0.015)
    ...[0, 1, 2, 3, 4, 5].flatMap(i => [
      item(`Left column sentence line ${i} continues here without`, 48, 180 + i * 16, 248, 10),
      item(`Right column paragraph line ${i} stays separate.`, 305, 180 + i * 16, 248, 10),
    ]),
  ];
  const blocks = extractPageBlocks({ items }, viewport, 1);
  assert.equal(blocks[0].kind, 'title');
  assert.ok(blocks[0].text.includes('Document Modeling'), 'centered 2-line title should not split');
  const bodyBlocks = blocks.filter(b => b.kind === 'paragraph');
  assert.ok(bodyBlocks.length >= 2);
  // Left column text must NOT be merged horizontally with right column text on the same line
  assert.ok(!bodyBlocks[0].text.includes('Right column'), 'left column must not merge right column lines');
  assert.ok(bodyBlocks.some(b => b.text.includes('Right column')));
});

test('built-in academic dictionary, deduplication, concurrent worker pool, and math-safe polish work together', async () => {
  assert.equal(lookupBuiltinTranslation('Abstract'), '摘要');
  assert.equal(lookupBuiltinTranslation('3.2 Ablation Study'), '3.2 消融实验');
  assert.equal(lookupBuiltinTranslation('A. Implementation Details:'), 'A. 实现细节');

  // Built-in glossary automatically matches academic terminology
  const autoTerms = selectMatchingTerms(BUILTIN_ACADEMIC_GLOSSARY, 'We run an ablation study on fine-tuning robustness.');
  assert.ok(autoTerms.some(t => t.source === 'ablation study' && t.target === '消融实验'));
  assert.ok(autoTerms.some(t => t.source === 'fine-tuning' && t.target === '微调'));

  // Math-safe polish preserves inline LaTeX commas/colons and fixes unbalanced ** & duplicate punctuation
  const polished = polishTranslation('**核心结果：模型在 $f(x, y): a, b$ 上表现优异, 效果显著 （见图 1） 。.');
  assert.ok(polished.includes('$f(x, y): a, b$'));
  assert.ok(polished.includes('优异，效果显著'));
  assert.ok(polished.includes('（见图 1）'));
  assert.ok(!polished.includes('。.'));
  assert.equal((polished.match(/\*\*/g) || []).length % 2, 0);

  // Concurrent worker pool + 0-token heading bypass + duplicate dedup
  const items = [
    { id: 'b0', text: '1. Introduction' },
    { id: 'b1', text: 'Repeated sentence for cost-saving deduplication check.' },
    { id: 'b2', text: 'Repeated sentence for cost-saving deduplication check.' },
    { id: 'b3', text: 'First unique paragraph discussing attention mechanism in transformers.' },
    { id: 'b4', text: 'Second unique paragraph evaluating generalization on benchmarks.' },
  ];
  let inFlight = 0;
  let peakInFlight = 0;
  const results = new Map();
  const calls = await runBlockBatches(items, {
    maxBatchChars: 80,
    maxItems: 2,
    concurrency: 3,
    buildPrompt: batch => JSON.stringify(batch.map(b => b.text)),
    request: async prompt => {
      inFlight += 1;
      peakInFlight = Math.max(peakInFlight, inFlight);
      await new Promise(r => setTimeout(r, 15));
      inFlight -= 1;
      const arr = JSON.parse(prompt);
      return JSON.stringify(arr.map(t => `译文：${t}`));
    },
    translateOne: async item => {
      inFlight += 1;
      peakInFlight = Math.max(peakInFlight, inFlight);
      await new Promise(r => setTimeout(r, 15));
      inFlight -= 1;
      return `译文：${item.text}`;
    },
    onBatch: ({ done }) => {
      for (const { item, text } of done) results.set(item.id, text);
    },
  });
  assert.equal(results.get('b0'), '1. 引言');
  assert.equal(results.get('b1'), results.get('b2'));
  assert.equal(results.size, 5);
  assert.ok(peakInFlight >= 2, `expected concurrent execution, got peak=${peakInFlight}`);
  assert.ok(calls <= 3, `expected dedup + dict bypass to keep calls <= 3, got ${calls}`);
});

test('cloud sync transfers block translations, paper notes, annotations, and exposes them via listPaperTranslations', async () => {
  const store = openStore(':memory:');
  try {
    store.papers.create({ id: 'p1', hash: 'h1', filename: 'paper.pdf', title: 'Synced Paper Title' });
    store.papers.finish('p1', 'ready');
    store.papers.blockTranslations.save('p1', 1, 'p1-b0', 'hash0', '第一段译文内容');
    store.papers.blockTranslations.save('p1', 1, 'p1-b1', 'hash1', '第二段译文内容');
    store.papers.notes.save('p1', { html: '<p>核心读书笔记</p>', text: '核心读书笔记' });
    store.papers.annotations.save({ paperId: 'p1', kind: 'highlight', page: 1, quote: 'important quote', note: '关键批注' });

    const snap = createSyncSnapshot(() => store).getExportSnapshot();
    assert.ok(snap.paperBlockTranslations.p1?.[1]?.['p1-b0']?.text?.includes('第一段译文内容'));
    assert.ok(snap.paperNotes.p1?.text?.includes('核心读书笔记'));

    const bridge = createMobileBridge({ storage: createMobileStorage({ memoryOnly: true }), fetchImpl: globalThis.fetch });
    await bridge.importPeerSyncBundle(snap);
    const papers = await bridge.listPapers();
    assert.equal(papers.length, 1);
    const tr = await bridge.listPaperTranslations(papers[0].id);
    assert.ok(tr.translations[1].includes('第一段译文内容'));
    assert.ok(tr.translations[1].includes('第二段译文内容'));
    const note = await bridge.getPaperNote(papers[0].id);
    assert.equal(note.text, '核心读书笔记');
    const anns = await bridge.listAnnotations(papers[0].id);
    assert.equal(anns.length, 1);
    assert.equal(anns[0].note, '关键批注');
  } finally {
    store.close();
  }
});

test('attachCroppedFigures crops vector figures/tables and absorbs embedded chart labels & table cells so they are never translated', () => {
  const prevDoc = globalThis.document;
  globalThis.document = {
    createElement: () => ({
      width: 0,
      height: 0,
      getContext: () => ({ fillStyle: '', fillRect() {}, drawImage() {} }),
      toDataURL: () => 'data:image/jpeg;base64,MOCK_CROP',
    }),
  };
  try {
    const blocks = [
      {
        id: 'p1-b0', page: 1, kind: 'body',
        text: 'This introductory paragraph provides full prose context above the figure so cropping stops cleanly below it.',
        bbox: { x: 0.08, y: 0.06, w: 0.84, h: 0.05 },
      },
      // Embedded vector chart labels inside Figure 1 (should be absorbed into cropped image!)
      { id: 'p1-b1', page: 1, kind: 'body', text: 'Encoder', bbox: { x: 0.22, y: 0.16, w: 0.12, h: 0.02 } },
      { id: 'p1-b2', page: 1, kind: 'body', text: 'Accuracy (%)', bbox: { x: 0.12, y: 0.24, w: 0.14, h: 0.02 } },
      {
        id: 'p1-b3', page: 1, kind: 'caption',
        text: 'Figure 1: Overall architecture and accuracy comparison.',
        bbox: { x: 0.10, y: 0.34, w: 0.80, h: 0.03 },
      },
      // Table caption + table rows below it
      {
        id: 'p1-b4', page: 1, kind: 'caption',
        text: 'Table 1: Quantitative results across benchmarks.',
        bbox: { x: 0.10, y: 0.44, w: 0.80, h: 0.03 },
      },
      {
        id: 'p1-b5', page: 1, kind: 'table',
        text: 'Model | BLEU | Latency\nOurs | 42.3 | 12ms',
        bbox: { x: 0.12, y: 0.49, w: 0.76, h: 0.12 },
      },
      // Standalone uncaptioned table
      {
        id: 'p1-b6', page: 1, kind: 'body',
        text: 'This middle body paragraph separates the first table from an uncaptioned continuation table further down the page.',
        bbox: { x: 0.08, y: 0.66, w: 0.84, h: 0.05 },
      },
      {
        id: 'p1-b7', page: 1, kind: 'table',
        text: 'Split | Precision | Recall\nTest | 91.2% | 89.8%',
        bbox: { x: 0.12, y: 0.76, w: 0.76, h: 0.10 },
      },
    ];

    const out = attachCroppedFigures(blocks, { width: 1200, height: 1600 });
    const ids = out.map(b => b.id);
    // Embedded chart labels & captioned table cells are absorbed (never sent to LLM)
    assert.ok(!ids.includes('p1-b1'), 'chart label Encoder should be absorbed');
    assert.ok(!ids.includes('p1-b2'), 'chart axis label should be absorbed');
    assert.ok(!ids.includes('p1-b5'), 'captioned table text block should be absorbed');
    assert.ok(!ids.includes('p1-b7'), 'standalone table text block should be replaced by cropped image');
    // Cropped images are inserted in-place, while captions & prose stay translatable
    assert.ok(out.some(b => b.id === 'p1-b3-fig' && b.kind === 'figure' && b.imageUrl.startsWith('data:image/jpeg')));
    assert.ok(out.some(b => b.id === 'p1-b4-tbl' && b.kind === 'figure' && b.isTable === true));
    assert.ok(out.some(b => b.id === 'p1-b7-tbl' && b.kind === 'figure' && b.isTable === true));
    assert.ok(ids.includes('p1-b3'), 'Figure caption should remain for translation');
    assert.ok(ids.includes('p1-b4'), 'Table caption should remain for translation');
    assert.ok(ids.includes('p1-b0') && ids.includes('p1-b6'), 'Body paragraphs must remain untouched');
  } finally {
    globalThis.document = prevDoc;
  }

  // Zero-token pre-filter also skips figure/table kinds unless force=true
  assert.equal(shouldSkipAcademicTranslation('Model | 91.2%', { kind: 'table' }).skip, true);
  assert.equal(shouldSkipAcademicTranslation('Figure label', { kind: 'figure' }).skip, true);
  assert.equal(shouldSkipAcademicTranslation('Model comparison table', { kind: 'table', force: true }).skip, false);
});

test('aggressive token reduction: masks author-year citations, resolves theorem/proof patterns at 0 tokens, skips author/stat micro-blocks, and reuses desktop TM', () => {
  // Parenthetical author-year citations masked into compact ⟦C*⟧ placeholders (saves both input and output tokens)
  const src = 'Recent models (Vaswani et al., 2017; Devlin et al., 2019; Brown et al., 2020) scale well (e.g., Smith & Jones, 2023).';
  const { text: masked, tokens } = protectAcademicTokens(src);
  assert.equal(tokens.length, 2);
  assert.ok(masked.includes('⟦C0⟧') && masked.includes('⟦C1⟧'));
  assert.ok(!masked.includes('Vaswani'));
  const restored = restoreAcademicTokens(`近期模型 ⟦C0⟧ 扩展性良好 ⟦C1⟧。`, tokens);
  assert.equal(restored.ok, true);
  assert.ok(restored.text.includes('(Vaswani et al., 2017; Devlin et al., 2019; Brown et al., 2020)'));
  assert.ok(restored.text.includes('(e.g., Smith & Jones, 2023)'));

  // Pattern-based 0-token academic lookup
  assert.equal(lookupBuiltinTranslation('Theorem 1'), '定理 1');
  assert.equal(lookupBuiltinTranslation('Proof of Lemma 2.1'), '引理 2.1 的证明');
  assert.equal(lookupBuiltinTranslation('Section 3.2'), '第 3.2 节');
  assert.equal(lookupBuiltinTranslation('Appendix A'), '附录 A');
  assert.equal(lookupBuiltinTranslation('4.1 Quantitative Results'), '4.1 定量实验结果');

  // Zero-token skip for author/affiliation blocks & stat/subfigure micro-labels
  assert.equal(shouldSkipAcademicTranslation('Alice Zhang, Bob Li, Stanford University, alice@stanford.edu', { kind: 'author' }).skip, true);
  assert.equal(shouldSkipAcademicTranslation('p < 0.001').skip, true);
  assert.equal(shouldSkipAcademicTranslation('(a) Ours').skip, true);

  // Desktop SQLite cross-paper Translation Memory (findByHash)
  const store = openStore(':memory:');
  try {
    store.papers.create({ id: 'p1', hash: 'h1', filename: 'a.pdf', title: 'Paper A' });
    store.papers.blockTranslations.save('p1', 1, 'p1-b0', 'shared-hash-123', '复用译文缓存');
    assert.equal(store.papers.blockTranslations.findByHash('shared-hash-123'), '复用译文缓存');
    assert.equal(store.papers.blockTranslations.findByHash('missing-hash'), null);
  } finally {
    store.close();
  }
});

test('resilience: parseTranslationBatch repairs unescaped LaTeX backslashes & numbered lists, and runBlockBatches recovers from 429 rate limits', async () => {
  // Unescaped LaTeX commands (\alpha, \frac, \beta, \text) inside JSON string array
  const rawLatexJson = '["公式 $\\alpha + \\frac{1}{2}$ 与 \\beta 值", "使用 \\text{ReLU} 激活"]'.replace(/\\\\/g, '\\');
  const parsedLatex = parseTranslationBatch(rawLatexJson, 2);
  assert.ok(Array.isArray(parsedLatex) && parsedLatex.length === 2);
  assert.ok(parsedLatex[0].includes('\\alpha') && parsedLatex[0].includes('\\frac{1}{2}'));
  assert.ok(parsedLatex[1].includes('\\text{ReLU}'));

  // Numbered list fallback when LLM skips JSON array syntax
  const numbered = parseTranslationBatch('1. 第一段学术译文。\n2. 第二段学术译文。', 2);
  assert.deepEqual(numbered, ['第一段学术译文。', '第二段学术译文。']);

  // Numeric-keyed JSON object salvage when LLM returns {"0": "...", "1": "..."}
  const objMap = parseTranslationBatch('{"1":"第二段","0":"第一段"}', 2);
  assert.deepEqual(objMap, ['第一段', '第二段']);

  // Code/CLI & copyright boilerplate blocks skip at 0 tokens unless force=true
  assert.equal(shouldSkipAcademicTranslation('def forward(self, x):\n  return self.proj(x) + x').skip, true);
  assert.equal(shouldSkipAcademicTranslation('python train.py --lr 1e-4 --batch-size 32').skip, true);
  assert.equal(shouldSkipAcademicTranslation('© 2025 IEEE. Personal use is permitted, but republication requires IEEE permission.').skip, true);
  assert.equal(shouldSkipAcademicTranslation('def forward(self, x):\n  return x', { force: true }).skip, false);

  // Page-level cross-paper TM cache (findTranslationByKey)
  const store = openStore(':memory:');
  try {
    store.papers.create({ id: 'p1', hash: 'h1', filename: 'a.pdf', title: 'Paper A' });
    store.papers.saveTranslation('p1', 1, 'page-key-xyz', '整页复用译文');
    assert.equal(store.papers.findTranslationByKey('page-key-xyz'), '整页复用译文');
    assert.equal(store.papers.findTranslationByKey('synced'), null);
  } finally {
    store.close();
  }

  // Transient 429 rate limit must NOT abort runBlockBatches
  let hits = 0;
  const doneMap = new Map();
  await runBlockBatches(
    [
      { id: 'b1', text: 'First paragraph describing a novel transformer architecture for graphs.' },
      { id: 'b2', text: 'Second paragraph evaluating inference latency on edge hardware.' },
    ],
    {
      concurrency: 2,
      request: async () => {
        hits += 1;
        if (hits === 1) throw new Error('触发请求频率限制 (429)，请稍后重试。');
        return JSON.stringify(['图神经网络新架构第一段。', '边缘设备推理延迟第二段。']);
      },
      buildPrompt: batch => JSON.stringify(batch.map(b => b.text)),
      translateOne: async item => `单段恢复:${item.id}`,
      onBatch: ({ done }) => { for (const d of done) doneMap.set(d.item.id, d.text); },
    }
  );
  assert.equal(doneMap.size, 2);

  // Shared concurrency pool & FIFO serial queue primitives
  let active = 0;
  let maxActive = 0;
  const order = [];
  const serialize = createSerialQueue();
  await runConcurrentPool([1, 2, 3, 4, 5], 2, async n => {
    active += 1;
    maxActive = Math.max(maxActive, active);
    await new Promise(r => setTimeout(r, 4));
    await serialize(async () => {
      await new Promise(r => setTimeout(r, 2));
      order.push(n);
    });
    active -= 1;
  });
  assert.equal(maxActive, 2);
  assert.equal(order.length, 5);
});

test('mobile importPeerSyncBundle hides papers until transfer completes and purges partial caches on failure', async () => {
  const baseStorage = createMobileStorage({ memoryOnly: true });
  const failingStorage = {
    ...baseStorage,
    set: async (key, value) => {
      if (key === 'paperNotes') throw new Error('simulated transfer interruption');
      return baseStorage.set(key, value);
    },
  };
  const bridge = createMobileBridge({ storage: failingStorage, fetchImpl: globalThis.fetch });
  await assert.rejects(() => bridge.importPeerSyncBundle({
    papers: [{ id: 'p-fail', title: 'Mamba_2312.00752', status: 'linked' }],
    paperBlockTranslations: { 'p-fail': { 1: { b0: { text: '部分译文' } } } },
    paperNotes: { 'p-fail': { text: '读书笔记' } },
  }), /simulated transfer interruption/);

  assert.equal((await baseStorage.get('papers', [])).length, 0, 'failed transfer must not expose paper in library');
  const tr = await baseStorage.get('translationsV2', {});
  assert.equal(Object.hasOwn(tr, 'p-fail'), false, 'failed transfer must purge partial translation cache');
  const qa = await baseStorage.get('paperQaChunks', {});
  assert.equal(Object.hasOwn(qa, 'p-fail'), false, 'failed transfer must purge partial QA cache');
});
