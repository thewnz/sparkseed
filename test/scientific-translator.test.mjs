import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildAcademicBatchPrompt,
  buildAcademicTranslationPrompt,
  buildContextTail,
  extractAutoTerminology,
  prepareSourceForTranslation,
  protectAcademicTokens,
  restoreAcademicTokens,
  runAcademicTranslation,
  sanitizeTranslationOutput,
  selectMatchingTerms,
  validateTranslationQuality,
} from '../desktop/scientific-translator.mjs';
import { extractPageBlocks } from '../src/pdf-layout.mjs';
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
  assert.match(prompt, /术语对照/);
  assert.match(prompt, /上文译文参考/);
  assert.match(prompt, /重要修正/);

  const batchPrompt = buildAcademicBatchPrompt([{ text: 'Item 1 ⟦F0⟧' }], { contextTail: tail });
  assert.match(batchPrompt, /JSON 字符串数组/);
  assert.match(batchPrompt, /上文参考/);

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
