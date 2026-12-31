import test from 'node:test';
import assert from 'node:assert/strict';
import { alignLegacyTranslationToBlocks, extractPageBlocks, LEGACY_COVERED } from '../src/pdf-layout.mjs';
import { polishTranslation } from '../desktop/scientific-translator.mjs';

test('alignLegacyTranslationToBlocks never slices mid-word, mid-email, or mid-bold-tag on fragmented page 1 blocks', () => {
  const legacyText = [
    'SMLDR：用于时间序列预测的具有双检索的谱记忆学习器',
    'Zhenxin Li，Longquan Liao，Wenchang Zhang，Jiaying Zhang，Kaiwen Wei，Jiang Zhong 和 Linjiang Zheng',
    '重庆大学 li.zhenxin@outlook.com, jefflongquan@foxmail.com, a592006923@gmail.com, zjy@cqu.edu.cn, weikaiwen@cqu.edu.cn, zhongjiang@cqu.edu.cn',
    '摘要\n时间序列预测旨在利用历史观测预测未来值，这对于许多具有复杂时间动态的实际应用至关重要。本文提出一种具有双检索的谱记忆学习器（SMLDR）。',
    '**1 引言\n\n**',
  ].join('\n\n');

  // Simulate fragmented PDF blocks (12 blocks for 5 clean translated paragraphs)
  const blocks = [
    { id: 'p1-b0', kind: 'title', text: 'SMLDR: Spectral Memory Learner with Dual-Retrieval for Time Series Forecasting' },
    { id: 'p1-b1', kind: 'author', text: 'Zhenxin Li, Longquan Liao' },
    { id: 'p1-b2', kind: 'author', text: 'Wenchang Zhang, Jiaying Zhang' },
    { id: 'p1-b3', kind: 'author', text: 'Kaiwen Wei, Jiang Zhong' },
    { id: 'p1-b4', kind: 'author', text: 'and Linjiang Zheng' },
    { id: 'p1-b5', kind: 'author', text: 'Chongqing University' },
    { id: 'p1-b6', kind: 'author', text: 'li.zhenxin@outlook.com, jefflongquan@foxmail.com' },
    { id: 'p1-b7', kind: 'author', text: 'zjy@cqu.edu.cn, weikaiwen@cqu.edu.cn' },
    { id: 'p1-b8', kind: 'heading', text: 'Abstract' },
    { id: 'p1-b9', kind: 'paragraph', text: 'Time series forecasting aims to predict future values from historical observations across complex real-world temporal dynamics.' },
    { id: 'p1-b10', kind: 'heading', text: '1 Introduction' },
  ];

  const aligned = alignLegacyTranslationToBlocks(legacyText, blocks);
  const visibleValues = Object.values(aligned).filter(v => v && v !== LEGACY_COVERED);
  const joined = visibleValues.join('\n');

  // None of the names, emails, university name, or heading should be shredded mid-token!
  assert.ok(visibleValues.some(v => v.includes('Longquan Liao')), 'Longquan Liao must remain intact');
  assert.ok(visibleValues.some(v => v.includes('Jiaying Zhang')), 'Jiaying Zhang must remain intact');
  assert.ok(visibleValues.some(v => v.includes('Linjiang Zheng')), 'Linjiang Zheng must remain intact');
  assert.ok(visibleValues.some(v => v.includes('重庆大学')), '重庆大学 must remain intact');
  assert.ok(visibleValues.some(v => v.includes('zjy@cqu.edu.cn')), 'email must remain intact');
  assert.ok(!joined.includes('**'), 'orphan ** heading wrapper must be stripped on heading block');
  assert.ok(Object.values(aligned).includes(LEGACY_COVERED), 'absorbed sibling fragments should be marked LEGACY_COVERED');
});

test('extractPageBlocks keeps page 1 authors and emails grouped as author instead of heading shards', () => {
  const mkItem = (str, x, y, fontSize = 10, w = 180) => ({
    str,
    width: w,
    transform: [fontSize, 0, 0, fontSize, x, 800 - y],
  });
  const viewport = { width: 600, height: 800, scale: 1 };
  const textContent = {
    items: [
      mkItem('SMLDR: Spectral Memory Learner for Forecasting', 80, 90, 15, 420),
      mkItem('Zhenxin Li, Longquan Liao, Jiaying Zhang', 120, 130, 11.5, 340),
      mkItem('Chongqing University', 220, 148, 10.5, 160),
      mkItem('li.zhenxin@outlook.com, zjy@cqu.edu.cn', 150, 164, 9.5, 280),
      mkItem('Abstract', 260, 210, 11.5, 70),
      mkItem('Time series forecasting aims to predict future values from historical observations across complex dynamics.', 70, 232, 10, 460),
      mkItem('In practice, spectral non-identifiability causes periodic components and residuals to overlap significantly.', 70, 246, 10, 460),
      mkItem('1 Introduction', 70, 290, 12, 120),
    ],
  };
  const blocks = extractPageBlocks(textContent, viewport, 1);
  assert.equal(blocks[0].kind, 'title');
  const frontMatterBlocks = blocks.filter(b => b.kind === 'author');
  assert.ok(frontMatterBlocks.length >= 1 && frontMatterBlocks.length <= 2, `expected 1-2 grouped author blocks, got ${frontMatterBlocks.length}`);
  assert.ok(!blocks.some(b => b.kind === 'heading' && (b.text.includes('Zhenxin') || b.text.includes('@'))), 'authors/emails must never be classified as heading');
  assert.ok(blocks.some(b => b.kind === 'heading' && b.text === 'Abstract'));
  assert.ok(blocks.some(b => b.kind === 'heading' && b.text === '1 Introduction'));
});

test('polishTranslation repairs orphan bold markers split across blank lines', () => {
  const out = polishTranslation('**1 引言\n\n**\n正文内容。');
  assert.equal(out, '**1 引言**\n正文内容。');
});
