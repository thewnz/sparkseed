import test from 'node:test';
import assert from 'node:assert/strict';
import { matchingCommands, selectedSession } from '../src/ui/agent-commands.mjs';

test('slash menu filters by command and Chinese labels without intercepting paths or prose', () => {
  assert.equal(matchingCommands('/').length, 6);
  assert.equal(matchingCommands('/TOO')[0][3], 'tools');
  assert.equal(matchingCommands('/轨迹')[0][3], 'trace');
  for (const input of ['/tmp/file', '/plan a', '请查看 /tools', '/unknown']) {
    assert.deepEqual(matchingCommands(input), []);
  }
});

test('returning to a mode restores only a session present in that mode', () => {
  const sessions = [{ id: 'latest' }, { id: 'earlier' }];
  assert.equal(selectedSession(sessions, 'earlier'), 'earlier');
  assert.equal(selectedSession(sessions, 'another-mode'), 'latest');
  assert.equal(selectedSession([], 'deleted'), '');
});
