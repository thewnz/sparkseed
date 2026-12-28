import test from 'node:test';
import assert from 'node:assert/strict';
import {
  formatActivityDuration,
  getActivityMeta,
  summarizeActivityArgs,
  summarizeActivityResult,
  summarizeApprovalPreview,
} from '../src/agent-activity.mjs';

test('getActivityMeta maps built-in tools to Chinese labels', () => {
  assert.equal(getActivityMeta('mcp_list_servers').label, '查看扩展服务');
  assert.equal(getActivityMeta('desktop_screenshot').icon, 'eye');
});

test('summarizeActivityResult hides technical MCP listing details', () => {
  const out = summarizeActivityResult('mcp_list_servers', [
    { name: 'filesystem', transport: 'stdio', target: 'npx -y @modelcontextprotocol/server-filesystem' },
    { name: 'semantic-scholar', transport: 'http', target: 'https://example.com/mcp' },
  ]);
  assert.match(out.headline, /2 个扩展服务/);
  assert.deepEqual(out.sections[0].items, ['filesystem', 'semantic-scholar']);
});

test('summarizeActivityArgs skips empty objects and humanizes paths', () => {
  assert.deepEqual(summarizeActivityArgs('read_file', {}), []);
  assert.equal(summarizeActivityArgs('read_file', { path: 'lab/notes/draft.md' })[0].value, 'draft.md');
});

test('formatActivityDuration uses seconds for researchers', () => {
  assert.equal(formatActivityDuration(420), '不到 1 秒');
  assert.equal(formatActivityDuration(1500), '1.5 秒');
});

test('summarizeApprovalPreview prefers preview summary text', () => {
  const out = summarizeApprovalPreview('write_file', {
    summary: '写入实验记录',
    before: '（新文件）',
    after: '第 3 次重复结果…',
  });
  assert.equal(out.title, '写入实验记录');
  assert.ok(out.after.some(row => row.label === '内容'));
});