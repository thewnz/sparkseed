import assert from 'node:assert/strict';
import { test } from 'node:test';
import { findTexEngine } from '../desktop/latex-engine.mjs';

test('没有 TeX 引擎时返回空路径，避免误编译', () => {
  assert.equal(findTexEngine({ PATH: '' }, 'linux'), '');
});
