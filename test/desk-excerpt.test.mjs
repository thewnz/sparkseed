import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
  formatExcerptText,
  insertExcerptIntoNote,
  normalizeExcerpt,
  pairReadingExcerpt,
  readExcerptIndex,
} from '../src/desk-excerpt.mjs';

const blocks = [
  { id: 'b1', kind: 'para', text: 'We compare stratified and simple random sampling.' },
  { id: 'b2', kind: 'para', text: 'Koopman operators provide a linear representation.' },
];
const translations = {
  b1: { text: '我们对比了分层抽样与简单随机抽样。' },
};

test('原文选区会配上所在段译文，译文选区会找回原文', () => {
  const fromSource = pairReadingExcerpt({
    quote: 'stratified and simple random sampling',
    page: 1,
    blocks,
    translations,
  });
  assert.equal(fromSource.source, 'stratified and simple random sampling');
  assert.equal(fromSource.translation, '我们对比了分层抽样与简单随机抽样。');
  assert.equal(fromSource.partial, true);
  assert.equal(fromSource.blockId, 'b1');

  const fromTranslation = pairReadingExcerpt({
    quote: '我们对比了分层抽样与简单随机抽样。',
    page: 1,
    fromTranslation: true,
    blocks,
    translations,
  });
  assert.equal(fromTranslation.source, 'We compare stratified and simple random sampling.');
  assert.equal(fromTranslation.translation, '我们对比了分层抽样与简单随机抽样。');
});

test('选区译文优先于整段译文', () => {
  const paired = pairReadingExcerpt({
    quote: 'simple random sampling',
    page: 2,
    blocks,
    translations,
    selectionTranslation: '简单随机抽样',
  });
  assert.equal(paired.page, 2);
  assert.equal(paired.translation, '简单随机抽样');
  assert.equal(paired.translationScope, 'selection');
});

test('对照摘录写入对应笔记小节，并拒绝空记录', () => {
  assert.equal(normalizeExcerpt({ page: 1, source: '', translation: '' }), null);
  const excerpt = normalizeExcerpt({
    id: 'ex-1',
    page: 1,
    role: 'result',
    source: 'We compare stratified and simple random sampling.',
    translation: '我们对比了分层抽样与简单随机抽样。',
    judgment: '还要核对样本量。',
    partial: true,
    translationScope: 'block',
  });
  assert.match(formatExcerptText({ ...excerpt, partial: true }), /所在段译文/);
  const first = insertExcerptIntoNote('', '', { ...excerpt, partial: true });
  assert.match(first.text, /【实验结论】/);
  assert.match(first.text, /判断：还要核对样本量。/);
  assert.match(first.html, /<strong>【实验结论】<\/strong>/);
  assert.match(first.html, /<strong>结果 · 第 1 页<\/strong>/);
  const second = insertExcerptIntoNote(`${first.text}\n\n【局限与启发】\n旧记录`, first.html, {
    ...excerpt, role: 'result', judgment: '第二次核对', source: 'The estimator is consistent.',
  });
  const resultAt = second.text.indexOf('【实验结论】');
  const limitAt = second.text.indexOf('【局限与启发】');
  assert.ok(resultAt >= 0 && limitAt > resultAt);
  assert.ok(second.text.indexOf('第二次核对') < limitAt);
  assert.equal(readExcerptIndex('{"bad":true}').length, 0);
  assert.equal(readExcerptIndex(JSON.stringify([excerpt, { page: 0 }])).length, 1);
});
