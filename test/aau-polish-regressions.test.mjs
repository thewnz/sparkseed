import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { test } from 'node:test';
import { openStore } from '../desktop/store.mjs';
import { assemblyInstructionsTextOnly, renderAssembly } from '../desktop/flow-assembly.mjs';
import { planFigure } from '../desktop/scientific-figure.mjs';
import { metadataRows } from '../desktop/paper-compare.mjs';
import { apiPresetDefaults, apiPresetMeta, isApiProvider, isCampusOrLanHost, isCustomApiId } from '../desktop/api-presets.mjs';
import { seedDefaultResearchSkills, skillGuidanceFor } from '../desktop/skills.mjs';
import { providers } from '../desktop/agents.mjs';
import { computeBacklinks, extractHeadings, extractInlineTags, extractWikiLinks, parseBlocks, toggleCheckboxAtLine } from '../src/note-markdown.mjs';
import { alignLegacyTranslationToBlocks, extractPageBlocks, extractReferenceMap } from '../src/pdf-layout.mjs';
import { normalizeAppearance } from '../desktop/appearance.mjs';
import { WorkEffects } from '../desktop/work-effects.mjs';
import { rankCoCitations } from '../desktop/citation-graph.mjs';
import { downloadPdf } from '../desktop/paper-search.mjs';

test('assemblyInstructionsTextOnly 生成按行组织的多行指令而非逐字符展开', () => {
  assert.equal(typeof assemblyInstructionsTextOnly, 'string');
  const lines = assemblyInstructionsTextOnly.split('\n');
  assert.ok(lines.length >= 6 && lines.length < 30, '行数应在合理范围内，不应被拆成单字符行');
  assert.ok(lines.every(line => line.trim().length > 2), '不应包含被错误展开的单字符行');
});

test('scientific-figure 长标签时绘图区宽度保持正值且可正常输出 SVG', () => {
  const longData = [
    '类别,实验组,对照组',
    '超长中文实验分类名称测试用于验证边距钳制不会导致负宽度_A,12.5,9.2',
    '超长中文实验分类名称测试用于验证边距钳制不会导致负宽度_B,18.3,11.4',
  ].join('\n');
  for (const kind of ['line', 'bar', 'heatmap']) {
    const result = planFigure({ kind, data: longData, width: 720, theme: 'color' });
    assert.match(result.svg, /^<svg\b/);
    assert.ok(!result.svg.includes('width="-'), kind + ' 不应出现负宽度');
  }
});

test('citation.coCited 正确统计 direction=references 的共同参考文献', () => {
  const store = openStore(':memory:');
  try {
    store.papers.createLinked({ id: 'p1', title: 'Paper One', arxivId: '2401.00001' });
    store.papers.createLinked({ id: 'p2', title: 'Paper Two', arxivId: '2401.00002' });
    const sharedRef = { key: 'doi:10.1000/shared', title: 'Shared Classic Paper', year: 2020, citationCount: 500 };
    store.papers.citation.save('p1', { references: [sharedRef], citations: [] });
    store.papers.citation.save('p2', { references: [sharedRef], citations: [] });
    const co = store.papers.citation.coCited();
    assert.equal(co.length, 1);
    assert.equal(co[0].key, 'doi:10.1000/shared');
    assert.equal(co[0].sharedBy, 2);
    assert.equal(store.papers.byArxiv('2401.00001')?.id, 'p1');
  } finally { store.close(); }
});

test('paper-compare metadataRows 兼容数据库字段 citation_count 与驼峰 citationCount', () => {
  const rows = metadataRows([
    { year: 2024, venue: 'NeurIPS', author: 'A', rating: 5, read_status: 'done', citation_count: 128 },
    { year: 2023, venue: 'ICML', author: 'B', rating: 4, read_status: 'reading', citationCount: 64 },
    { year: 2022, venue: 'ICLR', author: 'C', rating: null, read_status: 'unread', citation_count: null },
  ]);
  const citeRow = rows.find(row => row.label === '被引次数');
  assert.deepEqual(citeRow?.values, ['128', '64', '—']);
});

test('安农 Token鲨（校园网）预设使用平台地址、模型留空且仅在校园/内网允许 HTTP', () => {
  const shark = apiPresetMeta('ahau-tokenshark');
  assert.ok(shark);
  assert.equal(shark.campus, true);
  assert.equal(shark.base, 'https://llmv1.ahau.edu.cn/v1');
  assert.equal(shark.model, '');
  assert.equal(shark.protocol, 'openai');
  assert.ok(shark.hint.includes('校园网'));
  assert.equal(isCampusOrLanHost('192.168.10.5'), true);
  assert.equal(isCampusOrLanHost('172.16.4.2'), true);
  assert.equal(isCampusOrLanHost('10.20.30.40'), true);
  assert.equal(isCampusOrLanHost('ai.ahau.edu.cn'), true);
  assert.equal(isCampusOrLanHost('api.deepseek.com'), false);
});

test('work.dashboard 透传已完成研究任务的 summary 与 findings', () => {
  const store = openStore(':memory:');
  try {
    const idea = store.create({ body: '测试分层采样方差', excerpt: '', paper: '', page: '' });
    const job = store.work.enqueue({ ideaId: idea.id, kind: 'deep', revision: 'r1', provider: 'codex', input: { question: '边界条件？' } });
    store.work.update(job.id, 'ready', {
      stage: 'review',
      result: {
        assessment: '在小样本不平衡条件下分层抽样方差更低。',
        cards: [{ kind: '支持', claim: '方差下降 32%' }],
      },
    });
    const list = store.work.dashboard();
    assert.equal(list.length, 1);
    assert.equal(list[0].summary, '在小样本不平衡条件下分层抽样方差更低。');
    assert.equal(list[0].findings.length, 1);
    assert.equal(list[0].findings[0].claim, '方差下降 32%');
  } finally { store.close(); }
});

test('normalizeAppearance 默认开启纸面玻璃材质并支持显式关闭', () => {
  assert.equal(normalizeAppearance(undefined).glass, true);
  assert.equal(normalizeAppearance({ mode: 'paper' }).glass, true);
  assert.equal(normalizeAppearance({ mode: 'graphite', glass: false }).glass, false);
});

test('scientific-figure 支持网格线开关与数值标注开关', () => {
  const sample = ['类别,基线,本方法', 'A,72.5,84.2', 'B,76.0,88.9'].join('\n');
  const withGrid = planFigure({ kind: 'bar', data: sample, showGrid: true, showValues: false });
  const noGridWithVal = planFigure({ kind: 'bar', data: sample, showGrid: false, showValues: true });
  assert.ok(withGrid.svg.includes('stroke="#dce2e9"'), '默认开启网格线');
  assert.ok(!noGridWithVal.svg.includes('stroke="#dce2e9"'), '关闭网格线后不应渲染网格线');
  assert.ok(noGridWithVal.svg.includes('>84.2</text>') && noGridWithVal.svg.includes('>88.9</text>'), '开启数值标注后应输出数据点数值');
  const lineWithVal = planFigure({ kind: 'line', data: sample, showValues: true });
  assert.ok(lineWithVal.svg.includes('>72.5</text>') && lineWithVal.svg.includes('>88.9</text>'), '折线图开启数值标注应正常输出');
});

test('WorkEffects 在 limit > 1 时不会对同一行重复并发执行', async () => {
  const store = openStore(':memory:');
  try {
    store.work.effects.enqueue('deliver', 'job-1', { jobId: 'job-1' });
    let runs = 0;
    let release;
    const gate = new Promise(resolve => { release = resolve; });
    const effects = new WorkEffects(store.work, { interval: 50 });
    effects.handle('deliver', async () => {
      runs += 1;
      await gate;
    }, { limit: () => 2 });
    effects.start();
    effects.dispatch();
    effects.dispatch();
    await new Promise(r => setTimeout(r, 40));
    assert.equal(runs, 1, '同一行在途期间不应被第二次 dispatch');
    release();
    await effects.idle('deliver');
    effects.stop();
    assert.equal(runs, 1);
  } finally { store.close(); }
});

test('automation.next 在 off 模式下跳过 record 队列并执行用户已批准的 act 任务', () => {
  const store = openStore(':memory:');
  try {
    const rec = store.automation.enqueue({ kind: 'paper-plain', subjectType: 'paper', subjectId: 'p-rec', title: '记录任务', mode: 'record' });
    const act = store.automation.enqueue({ kind: 'paper-quiz', subjectType: 'paper', subjectId: 'p-act', title: '批准任务', mode: 'record' });
    store.automation.update(act.id, { status: 'waiting' });
    store.automation.approve(act.id);
    const nextOff = store.automation.next('off');
    assert.equal(nextOff?.id, act.id, 'off 模式下不应被旧 record 任务饿死');
    assert.notEqual(nextOff?.id, rec.id);
  } finally { store.close(); }
});

test('note-store 更新讨论笔记时省略来源字段不会丢失绑定，删除 Idea 级联清理关联数据', () => {
  const store = openStore(':memory:');
  try {
    const idea = store.create({ body: '测试级联删除', excerpt: '', paper: '', page: '' });
    const note = store.notes.ensureIdea(idea.id, '讨论记录本');
    const updated = store.notes.save({ id: note.id, title: '改名后', html: '<p>内容</p>', text: '内容' });
    assert.equal(updated.sourceType, 'idea');
    assert.equal(updated.sourceId, idea.id);
    store.set('memorySummary:' + idea.id, new Date().toISOString());
    store.work.effects.enqueue('launch', idea.id, { ideaId: idea.id });
    store.removeIdea(idea.id);
    assert.equal(store.notes.forIdea(idea.id), undefined);
    assert.equal(store.setting('memorySummary:' + idea.id), undefined);
  } finally { store.close(); }
});

test('paper-store 跨篇对比保留论文列顺序，期刊分区超长 JSON 不截断损坏', () => {
  const store = openStore(':memory:');
  try {
    store.papers.createLinked({ id: 'p2', title: 'Paper Two' });
    store.papers.createLinked({ id: 'p1', title: 'Paper One' });
    store.papers.comparison.save('p1|p2', ['p2', 'p1'], [{ label: '方法', values: ['方法2', '方法1'] }], { generated: true, model: 'deepseek' });
    const loaded = store.papers.comparison.get('p1|p2');
    assert.deepEqual(loaded.paperIds, ['p2', 'p1']);
    assert.deepEqual(loaded.rows[0].values, ['方法2', '方法1']);
    store.papers.saveJournalRating('p1', { venue: 'Nature', rank: 'Q1', extra: 'x'.repeat(20000) });
    const paper = store.papers.get('p1');
    assert.doesNotThrow(() => JSON.parse(paper.journal_rating));
  } finally { store.close(); }
});

test('Anthropic 预设含 /v1、校园网支持 CGNAT/ULA、共引保留 null 且 downloadPdf 拦截私网重定向', async () => {
  assert.equal(apiPresetDefaults('anthropic').base, 'https://api.anthropic.com/v1');
  assert.equal(apiPresetDefaults('custom-anthropic').base, 'https://api.anthropic.com/v1');
  assert.equal(isCampusOrLanHost('100.64.12.8'), true);
  assert.equal(isCampusOrLanHost('fd12:3456::1'), true);
  const co = rankCoCitations([
    { paperId: 'a', references: [{ key: 'k1', title: 'Ref', citationCount: null }] },
    { paperId: 'b', references: [{ key: 'k1', title: 'Ref', citationCount: null }] },
  ]);
  assert.equal(co[0].citationCount, null, '缺失被引数不应被变成 -1');
  await assert.rejects(
    downloadPdf('https://example.org/paper.pdf', {
      request: async () => new Response('', { status: 302, headers: { location: 'http://127.0.0.1:8080/secret' } }),
    }),
    /本机或私网/,
  );
  const svg = renderAssembly(
    { blocks: [{ label: '阶段一' }, { label: '阶段二' }], edges: [{ from: 0, to: 1 }], materials: [null, null] },
    { title: '测试', kind: 'diagram' },
    { composition: 'overviewDetail', direction: 'LR', rankGap: 60, nodeGap: 30, sizes: [{ width: 320, height: 240 }, { width: 320, height: 240 }] },
  );
  assert.ok(svg.startsWith('data:image/svg+xml;base64,'));
});

test('所有调用 showModal() 的前端弹窗均通过 createPortal 挂载到 document.body 且卸载时安全 close', () => {
  const srcDir = join(process.cwd(), 'src');
  const modalFiles = readdirSync(srcDir).filter(name => name.endsWith('.jsx')).filter(name => {
    const content = readFileSync(join(srcDir, name), 'utf8');
    return content.includes('.showModal(');
  });
  assert.ok(modalFiles.includes('idea-record-actions.jsx'), '应包含对话删除弹窗组件');
  assert.ok(modalFiles.includes('research-task-delete.jsx'), '应包含研究任务删除弹窗组件');
  for (const name of modalFiles) {
    const content = readFileSync(join(srcDir, name), 'utf8');
    assert.ok(content.includes('createPortal(') && content.includes('document.body'),
      `${name} 必须将 modal <dialog> 通过 createPortal 挂载到 document.body，防止被悬停隐藏父容器(display:none)锁死界面`);
    assert.ok(content.includes('.close()'),
      `${name} 必须在卸载/关闭时调用 dialog.close() 释放顶层模态锁`);
  }
});

test('内置高星科研技能覆盖全部 AI 场景并仅种子一次', () => {
  const store = openStore(':memory:');
  try {
    const first = seedDefaultResearchSkills(store);
    assert.ok(first.length >= 6, '应内置覆盖追问、查证、5C精读翻译、实验、写作与制图的 6 项高星技能');
    const second = seedDefaultResearchSkills(store);
    assert.equal(second.length, 0, '重复调用不应重复写入');
    const guide = skillGuidanceFor(store, 'reading', 1600);
    assert.ok(guide.includes('5C') && guide.length <= 1650, '应按任务类别优先注入且受长度控制');
  } finally { store.close(); }
});

test('译文标注 target=translation 持久化且兼容旧原文标注，笔记双链、大纲和待办解析正确', () => {
  const store = openStore(':memory:');
  try {
    store.papers.createLinked({ id: 'p-reader', title: 'Reader annotation sample' });
    const srcMark = store.papers.annotations.save({ paperId: 'p-reader', kind: 'highlight', page: 1, quote: 'Source quote', color: '#facc15' });
    const transMark = store.papers.annotations.save({ paperId: 'p-reader', kind: 'note', page: 1, quote: '译文核心句子', color: '#60a5fa', target: 'translation', note: '关键结论' });
    assert.equal(srcMark.target, 'source');
    assert.equal(transMark.target, 'translation');
    const all = store.papers.annotations.list('p-reader');
    assert.equal(all.filter(a => a.target === 'translation').length, 1);
    store.papers.saveTranslation('p-reader', 1, 'k1', '第一页完整精排译文');
    store.papers.saveTranslation('p-reader', 2, 'k2', '第二页完整精排译文');
    const multi = store.papers.translationsAll('p-reader');
    assert.equal(multi.translations[1], '第一页完整精排译文');
    assert.equal(multi.translations[2], '第二页完整精排译文');
    store.papers.blockTranslations.save('p-reader', 1, 'p1-b0', 'h0', 'Mamba：选择性状态空间模型');
    assert.equal(store.papers.blockTranslations.list('p-reader')[1]['p1-b0'].text, 'Mamba：选择性状态空间模型');
  } finally { store.close(); }

  const viewport = { width: 600, height: 800, scale: 1 };
  const fakeText = {
    items: [
      { str: 'arXiv:2312.00752', transform: [0, 12, -12, 0, 18, 400], width: 120 }, // vertical watermark -> filtered!
      { str: 'Mamba: Selective State Spaces', transform: [18, 0, 0, 18, 80, 720], width: 420 },
      { str: '1 Introduction', transform: [13, 0, 0, 13, 60, 620], width: 150 },
      { str: 'Foundation models power modern AI.', transform: [10, 0, 0, 10, 60, 580], width: 220 },
    ],
  };
  const pdfBlocks = extractPageBlocks(fakeText, viewport, 1);
  assert.ok(!pdfBlocks.some(b => b.text.includes('arXiv:2312')), '应过滤侧边竖排 arXiv 水印');
  assert.equal(pdfBlocks[0].kind, 'title');
  assert.ok(pdfBlocks.some(b => b.kind === 'heading' && b.text.includes('Introduction')));
  const aligned = alignLegacyTranslationToBlocks('Mamba 标题\n\n1 引言\n\n基础模型驱动现代 AI。', pdfBlocks);
  assert.equal(Object.keys(aligned).length, pdfBlocks.length);
  const refs = extractReferenceMap({
    2: [
      { id: 'p2-b0', kind: 'heading', text: 'References' },
      { id: 'p2-b1', kind: 'paragraph', text: '[1] Vaswani et al., Attention Is All You Need, NeurIPS 2017.' },
    ],
  });
  assert.ok(refs['1']?.includes('Vaswani'));

  const md = `# 课题总览\n\n> [!note] 提示\n> 参考 [[Mamba精读]] 与 #强化学习\n\n## 实验清单\n- [ ] 跑通基线\n- [x] 数据清洗`;
  const headings = extractHeadings(md);
  assert.equal(headings.length, 2);
  assert.deepEqual(extractWikiLinks(md).map(l => l.target), ['Mamba精读']);
  assert.deepEqual(extractInlineTags(md), ['强化学习']);
  const backlinks = computeBacklinks({ id: 'n2', title: 'Mamba精读' }, [{ id: 'n1', title: '课题总览', text: md, updated: '' }]);
  assert.equal(backlinks.length, 1);
  assert.equal(backlinks[0].title, '课题总览');
  const toggled = toggleCheckboxAtLine(md, 6);
  assert.ok(toggled.includes('- [x] 跑通基线'));
  const blocks = parseBlocks(md);
  assert.ok(blocks.some(b => b.type === 'callout' && b.kind === 'note'));
  assert.equal(providers.agy, 'Antigravity CLI');
  assert.equal(isCustomApiId('custom:lab01'), true);
  assert.equal(isApiProvider('custom:lab01'), true);
});
