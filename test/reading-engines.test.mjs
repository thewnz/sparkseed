import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import {
  desktopBlockHash, extractAutoTerminology, parseTranslationBatch, polishTranslation, protectAcademicTokens,
  reflowSourceLines, runAcademicTranslation, runBlockBatches, selectMatchingTerms, shouldSkipAcademicTranslation,
  translationCacheKey, validateTranslationQuality,
} from '../desktop/scientific-translator.mjs';
import { extractPageBlocks } from '../src/pdf-layout.mjs';
import { needsReconcile, reconcileBlockTranslations } from '../src/translation-sync.mjs';
import { errorText } from '../src/ui-utils.mjs';

const viewport = (scale = 1) => ({
  width: 600 * scale, height: 800 * scale, scale,
  convertToViewportPoint: (x, y) => [x * scale, (800 - y) * scale],
});
const line = (str, x, y, w, h = 10) => ({ str, width: w, transform: [h, 0, 0, h, x, 800 - y] });

test('分段结果不随缩放变化，并保持双栏阅读顺序', () => {
  const items = [line('Layout Aware Reading of Scientific Papers', 80, 80, 440, 16)];
  for (let i = 0; i < 12; i++) {
    items.push(line(`Left column sentence number ${i} continues here`, 50, 140 + i * 13, 230));
    items.push(line(`Right column sentence number ${i} continues here`, 320, 140 + i * 13, 230));
  }
  const base = extractPageBlocks({ items }, viewport(1), 1);
  const zoomed = extractPageBlocks({ items }, viewport(2), 1);
  assert.deepEqual(zoomed.map(b => b.text), base.map(b => b.text));
  const joined = base.map(b => b.text).join('\n');
  assert.ok(joined.indexOf('Left column sentence number 11') < joined.indexOf('Right column sentence number 0'));
  assert.ok(base.every(b => !(b.text.includes('Left column') && b.text.includes('Right column'))));
});

test('参考文献按条目拆分并标记', () => {
  const items = [line('References', 60, 100, 80, 12)];
  for (let i = 0; i < 4; i++) {
    items.push(line(`[${i + 1}] A. Author and B. Writer. Deep learning for documents.`, 60, 130 + i * 30, 420));
    items.push(line(`NeurIPS, ${2020 + i}. Proceedings of the conference, pp. 10-20.`, 78, 143 + i * 30, 380));
  }
  const refs = extractPageBlocks({ items }, viewport(), 3).filter(b => b.role === 'reference');
  assert.equal(refs.length, 4);
  assert.ok(refs.every((b, i) => b.text.startsWith(`[${i + 1}]`)));
  assert.equal(shouldSkipAcademicTranslation(refs[0].text, { skipReferences: true, role: 'reference' }).skip, true);
});

test('翻译预处理合并硬换行并保留标题和列表', () => {
  const out = reflowSourceLines('1 Introduction\nWe study a model that reads\nscientific documents carefully.\n- first item\n- second item');
  assert.equal(out, '1 Introduction\nWe study a model that reads scientific documents carefully.\n- first item\n- second item');
});

test('术语匹配按词边界，缩写定义去掉前导词', () => {
  const [term] = extractAutoTerminology('Using a Large Language Model (LLM) for reading.');
  assert.equal(term.expansion, 'Large Language Model');
  const glossary = [{ source: 'GAN', target: '生成对抗网络' }];
  assert.equal(selectMatchingTerms(glossary, 'This organization works.').length, 0);
  assert.equal(selectMatchingTerms(glossary, 'Two GANs were trained.').length, 1);
});

test('占位符保护排除尾随标点，批量偏移互不冲突', () => {
  const a = protectAcademicTokens('See https://example.com/paper.');
  assert.equal(a.tokens[0].value, 'https://example.com/paper');
  const b = protectAcademicTokens('As shown in [3].', 5);
  assert.equal(b.tokens[0].placeholder, '⟦C5⟧');
  assert.equal(polishTranslation('方法, 结果 。⟦F9⟧'), '方法，结果。');
});

test('批量解析容忍包装对象和尾逗号，质量检查识别未翻译文本', () => {
  assert.deepEqual(parseTranslationBatch('{"items":["甲","乙",]}', 2), ['甲', '乙']);
  const src = 'This sentence is long enough to be checked and it was returned without any translation at all.';
  assert.equal(validateTranslationQuality(src, src).ok, false);
});

test('单段翻译修复丢失的占位符', async () => {
  let calls = 0;
  const out = await runAcademicTranslation('The result follows [4] closely.', {
    buildPrompt: text => text,
    request: async () => (++calls === 1 ? '结果紧随其后。' : '结果紧随 ⟦C0⟧。'),
  });
  assert.equal(calls, 2);
  assert.match(out, /\[4\]/);
});

test('批量翻译在格式错误时拆半，并对无效条目单独重试', async () => {
  const items = Array.from({ length: 4 }, (_, i) => ({ id: `b${i}`, text: `Paragraph ${i} about sampling.` }));
  const sizes = [];
  const done = [];
  await runBlockBatches(items, {
    buildPrompt: batch => batch,
    request: async batch => {
      sizes.push(batch.length);
      if (batch.length > 2) return 'not json';
      return JSON.stringify(batch.map(b => (b.id === 'b3' ? '' : `译文${b.id}`)));
    },
    translateOne: async item => `单译${item.id}`,
    onBatch: ({ done: rows }) => done.push(...rows.map(r => r.text)),
  });
  assert.deepEqual(sizes, [4, 2, 2]);
  assert.deepEqual(done, ['译文b0', '译文b1', '译文b2', '单译b3']);
});

test('已保存译文按内容哈希对齐到新的分段编号', async () => {
  const blocks = [{ id: 'p1-b0', text: 'Alpha paragraph.' }, { id: 'p1-b1', text: 'Beta paragraph.' }];
  const beta = { text: '乙', sourceHash: await desktopBlockHash('Beta paragraph.') };
  const alpha = { text: '甲', sourceHash: translationCacheKey('Alpha paragraph.') };
  const stale = { text: '旧', sourceHash: translationCacheKey('Removed text.') };
  const saved = { 'p1-b0': beta, 'p1-b7': alpha, 'p1-b9': stale };
  assert.equal(needsReconcile(saved), true);
  const next = await reconcileBlockTranslations(blocks, saved);
  assert.deepEqual(next, { 'p1-b0': alpha, 'p1-b1': beta });
  assert.equal(await reconcileBlockTranslations(blocks, next), null);
});

test('错误文本去掉 IPC 前缀，共享模块在两端保持一致', () => {
  assert.equal(errorText(new Error("Error invoking remote method 'x:y': Error: 失败")), '失败');
  for (const file of ['pdf-layout.mjs', 'translation-sync.mjs', 'bilingual-reader.jsx', 'preferences.css',
    'ui/settings-kit.jsx', 'user-guide.jsx', 'user-guide.css', 'guide-demo.jsx', 'guide-demo.css', 'desk.css']) {
    const read = dir => readFileSync(new URL(`../${dir}/${file}`, import.meta.url), 'utf8');
    assert.equal(read('mobile-src'), read('src'), file);
  }
});
