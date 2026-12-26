import test from 'node:test';
import assert from 'node:assert/strict';
import { paperMatcher } from '../src/paper-query.mjs';

const paper = { title: 'Koopman Theory', year: 2024, author: '张三', doi: '10.1/ABC', abstract: 'linear model' };
test('library search combines title, author, year and DOI regardless of order', () => {
  assert.ok(paperMatcher(' 张三  2024  KOOPMAN 10.1/abc ')(paper));
  assert.equal(paperMatcher('Koopman 2023')(paper), false);
});
test('library search handles empty metadata, whitespace and literal punctuation', () => {
  assert.ok(paperMatcher('  ')({}));
  assert.equal(paperMatcher('undefined')({}), false);
  assert.ok(paperMatcher('[A]')({ filename: '[a].pdf' }));
  assert.ok(paperMatcher('model theory')(paper));
});
