import test from 'node:test';
import assert from 'node:assert/strict';
import { tokenize } from './code-tokens.mjs';

test('Agent syntax highlighting preserves indentation and literal markup', async () => {
  const code = 'x = 1\n  "<script>"\n';
  for (const lang of ['py', 'JS', 'ts', 'json', 'sh']) {
    const lines = await tokenize(code, lang);
    assert.equal(lines.map(line => line.map(t => t.content).join('')).join('\n'), code);
    assert.ok(lines.flat().some(token => token.color));
  }
});

test('Unsupported and oversized Agent excerpts remain plain text', async () => {
  assert.equal(await tokenize('x', 'constructor'), null);
  assert.equal(await tokenize('x'.repeat(24001), 'python'), null);
});
