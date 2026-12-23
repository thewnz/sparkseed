import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
  findMatchingExcerpt,
  formatExcerptCitation,
  formatExcerptLog,
  formatExcerptText,
  insertExcerptIntoNote,
  normalizeExcerpt,
  pairReadingExcerpt,
  readExcerptIndex,
  replaceExcerptInNote,
  removeExcerptFromNote,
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

test('同一句再次保存会更新判断，移除时收回笔记里的原块', () => {
  const first = normalizeExcerpt({
    id: 'ex-1', page: 1, role: 'result',
    source: 'We compare stratified and simple random sampling.',
    translation: '我们对比了分层抽样与简单随机抽样。',
    judgment: '还要核对样本量。',
  });
  const note = insertExcerptIntoNote('', '', first);
  const updated = { ...first, judgment: '样本量已经核对。', role: 'result' };
  assert.equal(findMatchingExcerpt([first], updated)?.id, 'ex-1');
  const replaced = replaceExcerptInNote(note.text, note.html, first, updated);
  assert.equal(replaced.text.includes('还要核对样本量。'), false);
  assert.match(replaced.text, /样本量已经核对。/);
  assert.equal((replaced.text.match(/我们对比了分层抽样/g) || []).length, 1);
  const moved = replaceExcerptInNote(replaced.text, replaced.html, updated, { ...updated, role: 'limit', judgment: '外推要谨慎。' });
  assert.match(moved.text, /【局限与启发】/);
  assert.ok(moved.text.indexOf('外推要谨慎。') > moved.text.indexOf('【局限与启发】'));
  const removed = removeExcerptFromNote(moved.text, moved.html, { ...updated, role: 'limit', judgment: '外推要谨慎。' });
  assert.equal(removed.text.includes('外推要谨慎。'), false);
  assert.equal(removed.text.includes('【局限与启发】'), false);
  assert.match(formatExcerptLog([updated]), /判断：样本量已经核对。/);
  assert.match(formatExcerptCitation(updated, { title: 'Koopman Operator Theory for Control' }), /Koopman Operator Theory for Control · 第 1 页/);
});
