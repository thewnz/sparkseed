const storeKey = 'sparkseed.drawio.diagrams';

export const drawioEmbedOrigin = 'https://embed.diagrams.net';

export function drawioEditorUrl({ dark = false } = {}) {
  const params = new URLSearchParams({
    embed: '1',
    proto: 'json',
    spin: '1',
    libraries: '1',
    saveAndExit: '0',
    noSaveBtn: '0',
    noExitBtn: '1',
    lang: 'zh',
    ...(dark ? { dark: '1' } : {}),
  });
  return `${drawioEmbedOrigin}/?${params}`;
}

export function blankDiagramXml(title = '未命名图稿') {
  const safe = escapeXml(title);
  return `<mxfile host="sparkseed" modified="${new Date().toISOString()}" agent="Sparkseed" version="1.0">
  <diagram id="page-1" name="${safe}">
    <mxGraphModel dx="1200" dy="800" grid="1" gridSize="10" guides="1" tooltips="1" connect="1" arrows="1" fold="1" page="1" pageScale="1" pageWidth="1169" pageHeight="827" math="0" shadow="0">
      <root>
        <mxCell id="0"/>
        <mxCell id="1" parent="0"/>
      </root>
    </mxGraphModel>
  </diagram>
</mxfile>`;
}

export function flowchartTemplateXml() {
  return `<mxfile host="sparkseed" agent="Sparkseed" version="1.0">
  <diagram id="page-1" name="研究流程">
    <mxGraphModel dx="1200" dy="800" grid="1" gridSize="10" guides="1" tooltips="1" connect="1" arrows="1" fold="1" page="1" pageScale="1" pageWidth="1169" pageHeight="827">
      <root>
        <mxCell id="0"/>
        <mxCell id="1" parent="0"/>
        <mxCell id="n1" value="提出问题" style="rounded=1;whiteSpace=wrap;html=1;fillColor=#eef3f8;strokeColor=#3d5a73;" vertex="1" parent="1">
          <mxGeometry x="80" y="80" width="140" height="56" as="geometry"/>
        </mxCell>
        <mxCell id="n2" value="检索文献" style="rounded=1;whiteSpace=wrap;html=1;fillColor=#eef3f8;strokeColor=#3d5a73;" vertex="1" parent="1">
          <mxGeometry x="300" y="80" width="140" height="56" as="geometry"/>
        </mxCell>
        <mxCell id="n3" value="核对原文" style="rounded=1;whiteSpace=wrap;html=1;fillColor=#eef3f8;strokeColor=#3d5a73;" vertex="1" parent="1">
          <mxGeometry x="520" y="80" width="140" height="56" as="geometry"/>
        </mxCell>
        <mxCell id="e1" style="edgeStyle=orthogonalEdgeStyle;rounded=0;orthogonalLoop=1;jettySize=auto;html=1;endArrow=block;endFill=1;" edge="1" parent="1" source="n1" target="n2">
          <mxGeometry relative="1" as="geometry"/>
        </mxCell>
        <mxCell id="e2" style="edgeStyle=orthogonalEdgeStyle;rounded=0;orthogonalLoop=1;jettySize=auto;html=1;endArrow=block;endFill=1;" edge="1" parent="1" source="n2" target="n3">
          <mxGeometry relative="1" as="geometry"/>
        </mxCell>
      </root>
    </mxGraphModel>
  </diagram>
</mxfile>`;
}

export function readDiagrams(storage = globalThis.localStorage) {
  try {
    const rows = JSON.parse(storage?.getItem(storeKey) || '[]');
    return Array.isArray(rows) ? rows.filter(item => item && typeof item.id === 'string' && typeof item.xml === 'string') : [];
  } catch {
    return [];
  }
}

export function writeDiagrams(rows, storage = globalThis.localStorage) {
  storage?.setItem(storeKey, JSON.stringify(rows));
  return rows;
}

export function upsertDiagram(diagram, storage = globalThis.localStorage) {
  const rows = readDiagrams(storage);
  const next = { ...diagram, updated: new Date().toISOString() };
  const index = rows.findIndex(item => item.id === next.id);
  if (index >= 0) rows[index] = next;
  else rows.unshift(next);
  writeDiagrams(rows, storage);
  return next;
}

export function removeDiagram(id, storage = globalThis.localStorage) {
  const rows = readDiagrams(storage).filter(item => item.id !== id);
  writeDiagrams(rows, storage);
  return rows;
}

export function diagramShapes(xml) {
  const text = String(xml || '');
  const shapes = [];
  const pattern = /<mxCell\b([^>]*?)\/>|<mxCell\b([^>]*)>([\s\S]*?)<\/mxCell>/g;
  let match;
  while ((match = pattern.exec(text))) {
    const attrs = match[1] || match[2] || '';
    const body = match[3] || '';
    if (!/\bvertex="1"/.test(attrs)) continue;
    const id = attr(attrs, 'id');
    const value = decodeXml(attr(attrs, 'value') || '');
    const geometry = body.match(/<mxGeometry\b([^>]*)\/?>/);
    shapes.push({
      id,
      value,
      x: Number(attr(geometry?.[1] || '', 'x') || 40),
      y: Number(attr(geometry?.[1] || '', 'y') || 40),
      width: Number(attr(geometry?.[1] || '', 'width') || 120),
      height: Number(attr(geometry?.[1] || '', 'height') || 56),
    });
  }
  return shapes;
}

export function diagramEdges(xml) {
  const text = String(xml || '');
  const edges = [];
  const pattern = /<mxCell\b([^>]*?)\/>|<mxCell\b([^>]*)>([\s\S]*?)<\/mxCell>/g;
  let match;
  while ((match = pattern.exec(text))) {
    const attrs = match[1] || match[2] || '';
    if (!/\bedge="1"/.test(attrs)) continue;
    const source = attr(attrs, 'source');
    const target = attr(attrs, 'target');
    if (source && target) edges.push({ id: attr(attrs, 'id'), source, target });
  }
  return edges;
}

export function diagramSvg(xml, title = '图稿') {
  const shapes = diagramShapes(xml);
  const edges = diagramEdges(xml);
  const byId = new Map(shapes.map(shape => [shape.id, shape]));
  const width = Math.max(640, ...shapes.map(shape => shape.x + shape.width + 40), 640);
  const height = Math.max(360, ...shapes.map(shape => shape.y + shape.height + 40), 360);
  const lines = edges.map(edge => {
    const from = byId.get(edge.source);
    const to = byId.get(edge.target);
    if (!from || !to) return '';
    const x1 = from.x + from.width;
    const y1 = from.y + from.height / 2;
    const x2 = to.x;
    const y2 = to.y + to.height / 2;
    return `<line x1="${x1}" y1="${y1}" x2="${x2}" y2="${y2}" stroke="#3d5a73" stroke-width="1.6" marker-end="url(#arrow)"/>`;
  }).join('');
  const nodes = shapes.map(shape => {
    const label = escapeXml(shape.value || '未命名节点');
    return `<g><rect x="${shape.x}" y="${shape.y}" width="${shape.width}" height="${shape.height}" rx="10" fill="#eef3f8" stroke="#3d5a73"/><text x="${shape.x + shape.width / 2}" y="${shape.y + shape.height / 2 + 4}" text-anchor="middle" font-size="14" fill="#1d2b36">${label}</text></g>`;
  }).join('');
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}" role="img" aria-label="${escapeXml(title)}"><defs><marker id="arrow" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="7" markerHeight="7" orient="auto-start-reverse"><path d="M 0 0 L 10 5 L 0 10 z" fill="#3d5a73"/></marker></defs><rect width="100%" height="100%" fill="#fff"/>${lines}${nodes}</svg>`;
}

export function uniqueTitle(base, titles) {
  const root = String(base || '未命名').trim() || '未命名';
  const used = new Set((titles || []).map(title => String(title || '')));
  if (!used.has(root)) return root;
  let index = 2;
  while (used.has(`${root} ${index}`)) index++;
  return `${root} ${index}`;
}

export function renameShape(xml, id, value) {
  const safeId = String(id).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const escaped = escapeXml(value);
  const pattern = new RegExp(`(<mxCell\\b[^>]*\\bid="${safeId}"[^>]*\\bvalue=")([^"]*)(")`);
  if (pattern.test(xml)) return xml.replace(pattern, (_m, p1, _p2, p3) => `${p1}${escaped}${p3}`);
  return xml.replace(new RegExp(`(<mxCell\\b[^>]*\\bid="${safeId}")`), (_m, p1) => `${p1} value="${escaped}"`);
}

function attr(source, name) {
  const match = String(source).match(new RegExp(`\\b${name}="([^"]*)"`));
  return match ? match[1] : '';
}

function escapeXml(value) {
  return String(value ?? '')
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;');
}

function decodeXml(value) {
  return String(value ?? '')
    .replaceAll('&quot;', '"')
    .replaceAll('&gt;', '>')
    .replaceAll('&lt;', '<')
    .replaceAll('&amp;', '&');
}
