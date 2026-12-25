import assert from 'node:assert/strict';
import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { test } from 'node:test';

const ROOT = fileURLToPath(new URL('..', import.meta.url));
const SRC_DIR = join(ROOT, 'src');
const DIST_ASSETS_DIR = join(ROOT, 'dist', 'assets');

function walkFiles(dir, predicate) {
  const results = [];
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    const full = join(dir, entry.name);
    if (entry.isDirectory()) {
      results.push(...walkFiles(full, predicate));
    } else if (predicate(entry.name, full)) {
      results.push(full);
    }
  }
  return results;
}

test('design-system.css 定义 4px 间距、7 级 z-index、24 栅格与 Carbon 密度令牌', () => {
  const cssPath = join(SRC_DIR, 'design-system.css');
  assert.ok(existsSync(cssPath), 'src/design-system.css 应存在');
  const css = readFileSync(cssPath, 'utf8');

  assert.match(css, /--space-100:\s*4px\b/, '应定义 Fluent 2 4px 基准令牌 --space-100: 4px');
  assert.match(css, /--z-base:\s*0\b/, '应定义 --z-base');
  assert.match(css, /--z-toast:\s*60\b/, '应定义 7 级 z-index 顶层令牌 --z-toast: 60');
  assert.match(css, /\.ant-grid-24\b/, '应定义 Ant Design 24 列栅格 .ant-grid-24');
  assert.match(css, /\[data-density="compact"\]/, '应定义 IBM Carbon 紧凑密度 [data-density="compact"]');
  assert.match(css, /\[data-density="short"\]/, '应定义 IBM Carbon 标准密度 [data-density="short"]');
  assert.match(css, /\[data-density="medium"\]/, '应定义 IBM Carbon 宽松密度 [data-density="medium"]');
  assert.match(css, /container-type:\s*inline-size/, '应定义容器查询上下文');
});

test('workspace-motion.jsx 不含 getBoundingClientRect 或 pointermove 强制回流循环', () => {
  const motionPath = join(SRC_DIR, 'workspace-motion.jsx');
  const code = readFileSync(motionPath, 'utf8');
  assert.ok(!code.includes('getBoundingClientRect'), 'workspace-motion.jsx 不应调用 getBoundingClientRect');
  assert.ok(!code.includes('pointermove'), 'workspace-motion.jsx 不应监听全局 pointermove');
  assert.match(code, /export\s+function\s+useWorkspaceMotion\b/, '应保留 useWorkspaceMotion 导出兼容接口');
});

test('src/*.css 中 backdrop-filter 声明总数收敛至 <= 12', () => {
  const cssFiles = walkFiles(SRC_DIR, name => name.endsWith('.css'));
  let count = 0;
  for (const file of cssFiles) {
    const content = readFileSync(file, 'utf8');
    const matches = content.match(/(^|[^a-zA-Z-])backdrop-filter\s*:/g) || [];
    count += matches.length;
  }
  assert.ok(count <= 12, `backdrop-filter 出现次数应 <= 12，实际为 ${count}`);
});

test('src/main.jsx 不静态导入重型中文字体、pdfjs-dist 或 katex，且最后加载 design-system.css', () => {
  const mainCode = readFileSync(join(SRC_DIR, 'main.jsx'), 'utf8');
  assert.ok(
    !/import\s+['"]@fontsource-variable\/noto-serif-sc['"]/.test(mainCode),
    'main.jsx 不应静态导入 @fontsource-variable/noto-serif-sc',
  );
  assert.ok(
    !/import\s+['"]@fontsource-variable\/noto-sans-sc['"]/.test(mainCode),
    'main.jsx 不应静态导入 @fontsource-variable/noto-sans-sc',
  );
  assert.ok(
    !/from\s+['"]pdfjs-dist/.test(mainCode) && !/import\s+['"]pdfjs-dist/.test(mainCode),
    'main.jsx 不应静态导入 pdfjs-dist',
  );
  assert.ok(
    !/from\s+['"]katex/.test(mainCode) && !/import\s+['"]katex/.test(mainCode),
    'main.jsx 不应静态导入 katex',
  );

  const idxVisual = mainCode.indexOf("import './visual-refinement.css'");
  const idxMotion = mainCode.indexOf("import './workspace-motion.css'");
  const idxDesign = mainCode.indexOf("import './design-system.css'");
  assert.ok(idxVisual >= 0 && idxDesign >= 0, 'main.jsx 应同时导入 visual-refinement.css 与 design-system.css');
  assert.ok(idxDesign > idxVisual, 'design-system.css 应在 visual-refinement.css 之后导入');
  if (idxMotion >= 0) {
    assert.ok(idxDesign > idxMotion, 'design-system.css 应在 workspace-motion.css 之后导入');
  }
});

test('src/icons.jsx 使用 lucide-react 统一线宽且无 fillOpacity / Sparkles，全仓零缺失图标键', async () => {
  const iconsCode = readFileSync(join(SRC_DIR, 'icons.jsx'), 'utf8');
  assert.match(iconsCode, /from\s+['"]lucide-react['"]/, 'icons.jsx 应使用 lucide-react');
  assert.ok(!iconsCode.includes('fillOpacity'), 'icons.jsx 不应包含 fillOpacity 双色块填充');
  assert.ok(!/\bSparkles\b/.test(iconsCode), 'icons.jsx 不应引入 AI 模板感 Sparkles 图标');

  const lucide = await import('lucide-react');
  const importMatch = iconsCode.match(/import\s*\{([\s\S]*?)\}\s*from\s*['"]lucide-react['"]/);
  assert.ok(importMatch, 'icons.jsx 应具名导入 lucide-react 组件');
  const importedNames = importMatch[1]
    .split(',')
    .map(part => part.trim().split(/\s+as\s+/)[0].trim())
    .filter(Boolean);
  assert.ok(importedNames.length >= 60, `icons.jsx 应映射足够丰富的 lucide 图标，实际 ${importedNames.length}`);
  const invalidExports = importedNames.filter(name => !lucide[name]);
  assert.deepEqual(invalidExports, [], `icons.jsx 导入了不存在的 lucide-react 符号: ${invalidExports.join(', ')}`);

  const mapMatch = iconsCode.match(/export\s+const\s+ICONS\s*=\s*\{([\s\S]*?)\};/);
  assert.ok(mapMatch, 'icons.jsx 应导出 ICONS 映射表');
  const definedKeys = new Set();
  for (const m of mapMatch[1].matchAll(/^\s*['"]?([a-zA-Z0-9_-]+)['"]?\s*:/gm)) {
    definedKeys.add(m[1]);
  }

  const jsxFiles = walkFiles(SRC_DIR, name => /\.(jsx|js|mjs)$/.test(name));
  const missing = [];
  for (const file of jsxFiles) {
    const lines = readFileSync(file, 'utf8').split('\n');
    lines.forEach((line, idx) => {
      for (const m of line.matchAll(/<Icon\b[^>]*\bname=['"]([^'"]+)['"]/g)) {
        if (!definedKeys.has(m[1])) {
          missing.push(`${file}:${idx + 1} => ${m[1]}`);
        }
      }
    });
  }
  assert.deepEqual(missing, [], `存在未在 src/icons.jsx 定义的图标键: ${missing.join('; ')}`);
});

test('全部 10 项现代 UI 原语库均已在 src/ 中接入', () => {
  const jsFiles = walkFiles(SRC_DIR, name => /\.(js|jsx|mjs)$/.test(name));
  const corpus = jsFiles.map(file => readFileSync(file, 'utf8')).join('\n');

  const requiredPackages = [
    'sonner',
    'cmdk',
    'input-otp',
    '@number-flow/react',
    'embla-carousel-react',
    '@dnd-kit/core',
    '@dnd-kit/sortable',
    'react-day-picker',
    'react-dropzone',
    '@tanstack/react-table',
    '@floating-ui/react',
  ];

  for (const pkg of requiredPackages) {
    const pattern = new RegExp(`['"]${pkg.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}(?:/[^'"]*)?['"]`);
    assert.match(corpus, pattern, `src/ 中应静态或动态导入 ${pkg}`);
  }
});

test('构建产物入口 index-*.js < 260 KB 且不含 pdfjs/katex，入口 CSS 不含 Noto Serif/KaTeX @font-face', t => {
  if (!existsSync(DIST_ASSETS_DIR)) {
    t.skip('dist/assets 尚未构建，跳过产物断言');
    return;
  }

  const assets = readdirSync(DIST_ASSETS_DIR);
  const entryJsName = assets.find(name => /^index-[^.]+\.js$/.test(name));
  assert.ok(entryJsName, 'dist/assets 下应存在入口 index-*.js');
  const entryJsPath = join(DIST_ASSETS_DIR, entryJsName);
  const entryJsBytes = statSync(entryJsPath).size;
  assert.ok(
    entryJsBytes < 260 * 1024,
    `入口 ${entryJsName} 体积应 < 260 KB，实际为 ${(entryJsBytes / 1024).toFixed(1)} KB`,
  );

  const entryJs = readFileSync(entryJsPath, 'utf8');
  assert.ok(!entryJs.includes('GlobalWorkerOptions'), '入口 JS 不应包含 pdfjs GlobalWorkerOptions');
  assert.ok(!/\bkatex\b/i.test(entryJs), '入口 JS 不应包含 katex 代码');
  assert.ok(!/\bmathlive\b/i.test(entryJs), '入口 JS 不应包含 mathlive 代码（应按需懒加载）');

  const entryCssName = assets.find(name => /^index-[^.]+\.css$/.test(name));
  assert.ok(entryCssName, 'dist/assets 下应存在入口 index-*.css');
  const entryCss = readFileSync(join(DIST_ASSETS_DIR, entryCssName), 'utf8');
  const fontFaces = entryCss.match(/@font-face\{[^}]+\}/g) || [];
  for (const block of fontFaces) {
    assert.ok(!/Noto\s+Serif/i.test(block), '入口 CSS 不应包含 Noto Serif SC @font-face');
    assert.ok(!/KaTeX/i.test(block), '入口 CSS 不应包含 KaTeX @font-face');
  }
});

test('公式编辑器历史记录持久化、去重、置顶、删除及多格式转换正确', async () => {
  const {
    clearFormulaHistory,
    formatFormulaOutputs,
    latexToTypst,
    loadFormulaHistory,
    removeFormulaRecord,
    saveFormulaRecord,
    togglePinFormulaRecord,
  } = await import('../src/formula-history.mjs');

  const backing = new Map();
  globalThis.localStorage = {
    getItem: key => (backing.has(key) ? backing.get(key) : null),
    setItem: (key, val) => backing.set(key, String(val)),
    removeItem: key => backing.delete(key),
  };

  try {
    clearFormulaHistory();
    assert.deepEqual(loadFormulaHistory(), []);

    const first = saveFormulaRecord({ latex: '\\frac{1}{2} + \\sqrt{x}', label: '基础分式' });
    assert.equal(first.length, 1);
    assert.equal(first[0].label, '基础分式');

    // Duplicate latex updates existing entry instead of creating duplicates
    const deduped = saveFormulaRecord({ latex: '\\frac{1}{2} + \\sqrt{x}', label: '更新后标签' });
    assert.equal(deduped.length, 1);
    assert.equal(deduped[0].label, '更新后标签');

    const second = saveFormulaRecord({ latex: '\\sum_{i=1}^{n} x_i', label: '求和公式' });
    assert.equal(second.length, 2);

    const pinned = togglePinFormulaRecord(deduped[0].id);
    assert.equal(pinned[0].id, deduped[0].id);
    assert.equal(pinned[0].pinned, true);

    const afterDelete = removeFormulaRecord(deduped[0].id);
    assert.equal(afterDelete.length, 1);
    assert.equal(afterDelete[0].label, '求和公式');

    const typst = latexToTypst('\\frac{\\alpha + 1}{\\beta} \\le \\infty');
    assert.ok(typst.includes('(alpha + 1) / (beta)'), typst);
    assert.ok(typst.includes('<= oo'), typst);

    const formats = formatFormulaOutputs('E = mc^2', { asciiMath: 'E = mc^2', mathml: '<math/>' });
    assert.equal(formats.inlineLatex, '$E = mc^2$');
    assert.match(formats.displayLatex, /\\begin\{equation\}/);
    assert.equal(formats.markdown, '$$\nE = mc^2\n$$');
    assert.equal(formats.asciiMath, 'E = mc^2');
    assert.equal(formats.mathml, '<math/>');
    assert.match(formats.typst, /^\$ .* \$$/);

    assert.deepEqual(clearFormulaHistory(), []);
  } finally {
    delete globalThis.localStorage;
  }
});

test('LaTeX 内置模板与自定义模板导入/删除持久化正确', async () => {
  const {
    builtinLatexTemplates,
    loadCustomTemplates,
    parseImportedTemplateText,
    removeCustomTemplate,
    saveCustomTemplate,
  } = await import('../src/latex-templates.mjs');

  const backing = new Map();
  globalThis.localStorage = {
    getItem: key => (backing.has(key) ? backing.get(key) : null),
    setItem: (key, val) => backing.set(key, String(val)),
    removeItem: key => backing.delete(key),
  };

  try {
    const builtins = builtinLatexTemplates();
    assert.ok(builtins.length >= 6, '应提供至少 6 套内置学术 LaTeX 模板');
    const parsed = parseImportedTemplateText('icml2026.tex', '\\documentclass{article}\n\\title{My ICML Paper}\n\\begin{document}\\end{document}');
    assert.equal(parsed.label, 'icml2026');
    assert.match(parsed.desc, /My ICML Paper/);

    const saved = saveCustomTemplate(parsed);
    assert.equal(saved.length, 1);
    assert.equal(loadCustomTemplates().length, 1);
    const removed = removeCustomTemplate(saved[0].id);
    assert.equal(removed.length, 0);
  } finally {
    delete globalThis.localStorage;
  }
});
