import test from 'node:test';
import assert from 'node:assert/strict';
import { AUTOMATION_RULES, automationSummary, jobKind } from '../src/automation-view.mjs';
import { createMobileAutomation } from '../mobile-src/mobile/automation.mjs';

test('AUTOMATION_RULES includes background full-paper translation rule and summary', () => {
  const rule = AUTOMATION_RULES.find(r => r.kind === 'paper-translate');
  assert.ok(rule);
  assert.equal(rule.key, 'autoTranslate');
  assert.equal(jobKind({ kind: 'paper-translate' }).label, '后台全文翻译');
  assert.match(
    automationSummary({ mode: 'act', autoPlain: true, autoQuiz: false, autoTranslate: true }),
    /后台全文翻译/
  );
});

test('createMobileAutomation enqueues and runs paper-translate in background with live stage updates', async () => {
  const kv = new Map();
  kv.set('paperQaChunks', {});
  const store = {
    get: async (k, fb) => (kv.has(k) ? kv.get(k) : fb),
    set: async (k, v) => { kv.set(k, v); },
  };
  const stages = [];
  let translatedPaperId = '';
  const bridgeObj = {
    listPapers: async () => [{ id: 'p-1', title: 'Mamba Paper', status: 'ready', page_count: 3 }],
    translatePaperFull: async ({ id, onProgress }) => {
      translatedPaperId = id;
      onProgress?.({ paperId: id, status: 'running', done: 1, total: 3 });
      onProgress?.({ paperId: id, status: 'running', done: 3, total: 3 });
      return { indexedPages: 3, pageCount: 3, stopped: false };
    },
  };
  const auto = createMobileAutomation({
    store,
    bridge: () => bridgeObj,
    uid: p => `${p}-1`,
    nowIso: () => '2026-12-29T00:00:00.000Z',
    emit: state => {
      const j = state.jobs.find(x => x.kind === 'paper-translate');
      if (j) stages.push(`${j.status}:${j.stage}`);
    },
    hasModel: async () => true,
  });

  await auto.methods.saveAutomation({ mode: 'act', autoPlain: false, autoQuiz: false, autoTranslate: true });
  // Wait for async queue microtasks to finish
  for (let i = 0; i < 20; i++) {
    const cur = await auto.methods.getAutomation();
    if (cur.jobs.some(j => j.kind === 'paper-translate' && j.status === 'ended')) break;
    await new Promise(r => setTimeout(r, 15));
  }
  const finalState = await auto.methods.getAutomation();
  const job = finalState.jobs.find(j => j.kind === 'paper-translate');
  assert.equal(translatedPaperId, 'p-1');
  assert.ok(job);
  assert.equal(job.status, 'ended');
  assert.equal(job.stage, '已完成');
  assert.ok(stages.some(s => s.includes('正在后台翻译')));
});
