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
  sanitizeTranslationOutput,
  selectMatchingTerms,
  validateTranslationQuality,
} from '../desktop/scientific-translator.mjs';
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
