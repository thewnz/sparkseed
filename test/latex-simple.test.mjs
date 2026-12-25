import assert from 'node:assert/strict';
import { test } from 'node:test';
import { latexTemplates } from '../src/latex-preview.mjs';
import {
  applyTemplateToSource,
  detectTemplateDivergence,
  extractTemplatePreamble,
  parseSimpleDoc,
  serializeSimpleDoc,
  simpleDocSupport,
} from '../src/latex-simple.mjs';

test('论文草稿可以拆成简单模式的题目、摘要和章节', () => {
  const doc = parseSimpleDoc(latexTemplates()[0].text, [{ key: 'example2024', title: '示例文献' }]);
  assert.equal(doc.title, '论文题目');
  assert.match(doc.abstract, /问题、方法和主要结论/);
  assert.deepEqual(doc.sections.map(section => section.title), ['引言', '方法', '结果', '讨论']);
  assert.match(doc.sections[0].blocks[0].text, /［示例文献］/);
  assert.equal(doc.sections[1].blocks.some(block => block.type === 'equation'), true);
  assert.equal(doc.support.advanced, false);
});

test('简单模式写回后仍保留章节、公式和引用', () => {
  const references = [{ key: 'example2024', title: '示例文献' }];
  const doc = parseSimpleDoc(latexTemplates()[0].text, references);
  doc.sections[0].blocks[0].text = '先提出问题。［示例文献］';
  const tex = serializeSimpleDoc(doc, references);
  assert.match(tex, /\\section\{引言\}/);
  assert.match(tex, /先提出问题。\\cite\{example2024\}/);
  assert.match(tex, /\\begin\{equation\}/);
  assert.match(tex, /\\bibitem\{example2024\}/);
  const again = parseSimpleDoc(tex, references);
  assert.equal(again.sections[0].blocks[0].text, '先提出问题。［示例文献］');
});

test('没有馆藏题名时，简单模式用文献题名显示引用', () => {
  const doc = parseSimpleDoc(latexTemplates()[0].text);
  assert.match(doc.sections[0].blocks[0].text, /［文献题名］/);
});

test('含有未支持环境的文稿会标成需要专业模式', () => {
  const support = simpleDocSupport('\\begin{document}\n\\begin{align}a&=b\\end{align}\n\\end{document}');
  assert.equal(support.advanced, true);
  assert.deepEqual(support.unknown, ['align']);
});

test('专业模式写下的注释不会被简单模式改掉', () => {
  for (const template of latexTemplates()) assert.equal(simpleDocSupport(template.text).advanced, false);
  const support = simpleDocSupport(`${latexTemplates()[0].text}\n% 专业注释\n`);
  assert.equal(support.advanced, true);
});

test('自主切换模板保留正文并精确检测专业模式导言区与正文偏离', () => {
  const ieeeTpl = `\\documentclass[conference]{IEEEtran}\n\\usepackage{amsmath,amssymb}\n\\title{T}\n\\begin{document}\n\\section{Intro}\nHello.\n\\end{document}\n`;
  const pre = extractTemplatePreamble(ieeeTpl);
  assert.match(pre, /IEEEtran/);
  assert.match(pre, /amsmath/);

  const switched = applyTemplateToSource(latexTemplates()[0].text, ieeeTpl);
  assert.match(switched, /\\documentclass\[conference\]\{IEEEtran\}/);
  assert.match(switched, /\\section\{引言\}/);
  assert.equal(detectTemplateDivergence(switched, pre).diverged, false);

  // Modifying preamble triggers divergence
  const alteredPre = switched.replace('\\usepackage{amsmath,amssymb}', '\\usepackage{amsmath,tikz}');
  const preDiv = detectTemplateDivergence(alteredPre, pre);
  assert.equal(preDiv.diverged, true);
  assert.ok(preDiv.details.includes('模板导言区变更'));

  // Adding unsupported environment in body triggers divergence
  const alteredBody = switched.replace('\\section{讨论}', '\\begin{align}x &= 1\\end{align}\n\\section{讨论}');
  const bodyDiv = detectTemplateDivergence(alteredBody, pre);
  assert.equal(bodyDiv.diverged, true);
  assert.ok(bodyDiv.details.includes('align'));
});
