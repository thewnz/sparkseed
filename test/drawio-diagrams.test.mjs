import assert from 'node:assert/strict';
import { test } from 'node:test';
import { blankDiagramXml, diagramEdges, diagramShapes, diagramSvg, flowchartTemplateXml, readDiagrams, renameShape, uniqueTitle, upsertDiagram } from '../src/drawio-diagrams.mjs';

test('空白图稿和流程模板都是 draw.io 可读取的 XML', () => {
  assert.match(blankDiagramXml('流程图'), /<mxfile[\s\S]*<mxGraphModel/);
  const shapes = diagramShapes(flowchartTemplateXml());
  assert.deepEqual(shapes.map(item => item.value), ['提出问题', '检索文献', '核对原文']);
});

test('流程模板能导出带连线的 SVG，重名图稿会自动编号', () => {
  const xml = flowchartTemplateXml();
  assert.equal(diagramEdges(xml).length, 2);
  assert.match(diagramSvg(xml, '研究流程'), /提出问题[\s\S]*检索文献/);
  assert.equal(uniqueTitle('研究流程', ['研究流程', '研究流程 2']), '研究流程 3');
});

test('本机画板可以改节点文字并保存图稿', () => {
  const xml = renameShape(flowchartTemplateXml(), 'n2', '核对样本');
  assert.equal(diagramShapes(xml)[1].value, '核对样本');
  const memory = new Map();
  const storage = {
    getItem: key => memory.get(key) || null,
    setItem: (key, value) => memory.set(key, value),
  };
  upsertDiagram({ id: 'd1', title: '流程', xml }, storage);
  assert.equal(readDiagrams(storage)[0].title, '流程');
});
