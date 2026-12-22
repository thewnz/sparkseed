import assert from 'node:assert/strict';
import { test } from 'node:test';
import { readFileSync } from 'node:fs';
import { openStore } from '../desktop/store.mjs';

test('Idea 生命周期：创建、回答、评分、置顶、删除', () => {
  const store = openStore(':memory:');
  try {
    const idea = store.create({ body: '比较采样方式', excerpt: '原文', paper: '示例', page: '3' }, 'codex');
    assert.equal(idea.status, 'queued');
    assert.equal(store.list().length, 1);
    store.update(idea.id, 'ready', 'codex', null, [{ question: '比较什么？', options: ['样本', '类别'], answer: { options: [0], note: '', skipped: false } }]);
    assert.equal(store.get(idea.id).discussion[0].answer.options[0], 0);
    store.rateIdea(idea.id, 'importance', 5);
    store.rateIdea(idea.id, 'researchValue', 4);
    store.rateIdea(idea.id, 'usability', 3);
    const rated = store.get(idea.id);
    assert.equal(rated.importance, 5);
    assert.equal(rated.research_value, 4);
    assert.equal(rated.usability, 3);
    store.pinIdea(idea.id, true);
    assert.equal(store.list()[0].pinned_at !== null, true);
    assert.throws(() => store.update('missing', 'ready', 'codex'), /不存在/);
    store.removeIdea(idea.id);
    assert.equal(store.list().length, 0);
  } finally { store.close(); }
});

test('研读台数据：速读、白话、术语去重与自测间隔', () => {
  const store = openStore(':memory:');
  try {
    store.papers.createLinked({ id: 'p1', title: 'A' });
    const triage = store.papers.triage.save('p1', { type: '实证', context: '背景', correctness: '合理',
      contributions: '贡献', clarity: '清楚', decision: 'continue', seconds: 120 });
    assert.equal(triage.decision, 'continue');
    assert.equal(store.papers.triage.get('p1').seconds, 120);

    const insight = store.papers.insights.save({ paperId: 'p1', page: 1, kind: 'plain', text: '白话',
      citations: [{ page: 1, quote: 'small sample' }], supported: true });
    assert.equal(insight.text, '白话');
    assert.equal(insight.citations.length, 1);
    assert.equal(store.papers.insights.get('p1', 1, 'plain').supported, true);

    const first = store.papers.glossary.save({ paperId: 'p1', term: '估计量', definition: '统计量', page: 1 });
    const second = store.papers.glossary.save({ paperId: 'p1', term: '估计量', definition: '更新释义', page: 2 });
    assert.equal(first.id, second.id);
    assert.equal(store.papers.glossary.list('p1').length, 1);
    assert.equal(store.papers.glossary.list('p1')[0].definition, '更新释义');

    const card = store.papers.review.save({ paperId: 'p1', question: '核心问题？', answer: '答案',
      sourcePage: 1, sourceQuote: 'small sample' });
    const good = store.papers.review.review(card.id, 'good');
    assert.equal(good.reviews, 1);
    assert.ok(Date.parse(good.due) > Date.now() + 86400000);
    const again = store.papers.review.review(card.id, 'again');
    assert.equal(again.reviews, 2);
    assert.ok(Date.parse(again.due) < Date.now() + 20 * 60000);
    assert.equal(store.papers.review.list('p1').length, 1);
  } finally { store.close(); }
});

test('preload 暴露的 IPC 通道与主进程注册一一对应', () => {
  const preload = readFileSync(new URL('../desktop/preload.cjs', import.meta.url), 'utf8');
  const main = readFileSync(new URL('../desktop/main.mjs', import.meta.url), 'utf8');
  const invoked = new Set([...preload.matchAll(/ipcRenderer\.invoke\('([^']+)'/g)].map(match => match[1]));
  const handled = new Set([...main.matchAll(/handle\('([^']+)'/g)].map(match => match[1]));
  const missing = [...invoked].filter(channel => !handled.has(channel));
  assert.deepEqual(missing, []);
  const listened = new Set([...preload.matchAll(/listen\('([^']+)'/g)].map(match => match[1]));
  const sent = new Set([...main.matchAll(/(?:webContents\.send|sendToMain)\('([^']+)'/g)].map(match => match[1]));
  const missingEvents = [...listened].filter(event => !sent.has(event));
  assert.deepEqual(missingEvents, []);
});

test('新 revision 的初查会取代旧的 waiting 初查', () => {
  const store = openStore(':memory:');
  try {
    const idea = store.create({ body: '小样本', excerpt: '', paper: '', page: '' });
    const first = store.work.enqueue({ ideaId: idea.id, kind: 'initial', revision: 'r1', provider: 'codex', input: {} });
    store.work.update(first.id, 'waiting', { plan: { queries: [] } });
    const second = store.work.enqueue({ ideaId: idea.id, kind: 'initial', revision: 'r2', provider: 'codex', input: {} });
    assert.equal(store.work.get(first.id).status, 'superseded');
    assert.equal(store.work.get(second.id).status, 'queued');
  } finally { store.close(); }
});

test('Pass 11: 存储层删除级联、事务嵌套、术语重命名与状态校验', async () => {
  const { saveSkill } = await import('../desktop/skills.mjs');
  const store = openStore(':memory:');
  try {
    const idea = store.create({ body: '级联删除测试', excerpt: '', paper: '', page: '' });
    const job = store.work.enqueue({ ideaId: idea.id, kind: 'initial', revision: 'rev-1', provider: 'codex', input: {} });
    store.work.effects.enqueue('launch', job.id, { jobId: job.id });
    const autoJob = store.automation.enqueue({ kind: 'summary', subjectType: 'idea', subjectId: idea.id, title: 'Auto' });
    store.automation.update(autoJob.id, { status: 'failed', error: '临时错误' });
    const dismissed = store.automation.dismiss(autoJob.id);
    assert.equal(dismissed.error, null);

    // 切换 API 地址暂停排队任务并清理启动副作用
    store.saveConnection('codex', { base: 'https://new.example.com' }, true);
    assert.equal(store.work.get(job.id).status, 'paused');
    assert.equal(store.work.effects.pending('launch'), 0);

    // removeIdea 级联删除 idea 关联的 automation 任务
    store.removeIdea(idea.id);
    assert.equal(store.automation.get(autoJob.id), undefined);

    // work.setMemoryStatus 校验状态与存在性
    assert.throws(() => store.work.setMemoryStatus('missing', 'active'), /不存在/);
    const memId1 = store.work.addMemory({ id: 'same-job', idea_id: '' }, { text: '第一条独立记忆', reason: 'r1' });
    const memId2 = store.work.addMemory({ id: 'same-job', idea_id: '' }, { text: '第二条完全不同的记忆内容', reason: 'r2' });
    assert.notEqual(memId1, memId2);
    assert.throws(() => store.work.setMemoryStatus(memId1, 'bogus'), /未知/);

    // evidence.change 拒绝不存在的关联 ID
    const idea2 = store.create({ body: '证据校验', excerpt: '', paper: '', page: '' });
    const { id: claimId } = store.evidence.change(idea2.id, { action: 'create', text: '结论 A' });
    assert.throws(() => store.evidence.change(idea2.id, { action: 'unlink', claimId, linkId: 'nope' }), /找不到/);
    assert.throws(() => store.evidence.change(idea2.id, { action: 'edit', claimId, linkId: 'nope', relation: 'support', note: '' }), /找不到/);

    // glossary.save 支持重命名 term 且拒绝跨论文/不存在 ID
    store.papers.create({ id: 'pg1', hash: 'hp1', filename: 'a.pdf', title: 'A' });
    store.papers.create({ id: 'pg2', hash: 'hp2', filename: 'b.pdf', title: 'B' });
    const term = store.papers.glossary.save({ paperId: 'pg1', term: 'OldTerm', definition: 'def', page: 1 });
    const renamed = store.papers.glossary.save({ id: term.id, paperId: 'pg1', term: 'NewTerm', definition: 'def2', page: 1 });
    assert.equal(renamed.term, 'NewTerm');
    assert.throws(() => store.papers.glossary.save({ id: term.id, paperId: 'pg2', term: 'X', definition: 'd', page: 1 }), /不存在/);

    // review.save 拒绝跨论文覆盖
    const card = store.papers.review.save({ paperId: 'pg1', question: 'Q1', answer: 'A1' });
    assert.throws(() => store.papers.review.save({ id: card.id, paperId: 'pg2', question: 'Q2', answer: 'A2' }), /不存在/);

    // saveSkill 编辑未传 enabled 时保留原启用状态
    const [createdSkill] = saveSkill(store, { name: 'S1', description: 'd', text: 'body', enabled: true });
    const [updatedSkill] = saveSkill(store, { id: createdSkill.id, name: 'S1', description: 'd2', text: 'body2' });
    assert.equal(updatedSkill.enabled, true);
  } finally { store.close(); }
});
