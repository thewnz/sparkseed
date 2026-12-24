import assert from 'node:assert/strict';
import { test } from 'node:test';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { packagedPaths } from '../desktop/runtime-paths.mjs';

test('安装包从 resources 读取 PDF worker、字体资源与品牌图', () => {
  const resourcesPath = join('C:', 'Program Files', 'Sparkseed', 'resources');
  const paths = packagedPaths({
    packaged: true,
    resourcesPath,
    root: join(resourcesPath, 'app.asar'),
  });
  assert.equal(paths.worker, join(resourcesPath, 'desktop', 'pdf-worker.mjs'));
  assert.equal(paths.pdfjs, join(resourcesPath, 'node_modules', 'pdfjs-dist'));
  assert.equal(paths.brand, join(resourcesPath, 'brand-mark.png'));
  assert.equal(paths.commands.worker, paths.worker);
  assert.equal(paths.commands.pdfjs, paths.pdfjs);
});

test('开发环境继续读取项目目录，不依赖安装资源', () => {
  const root = join('C:', 'work', 'sparkseed');
  const paths = packagedPaths({
    packaged: false,
    resourcesPath: join('C:', 'ignored'),
    root,
  });
  assert.equal(paths.worker, '');
  assert.equal(paths.pdfjs, join(root, 'node_modules', 'pdfjs-dist'));
  assert.equal(paths.brand, join(root, 'dist', 'brand-mark.png'));
  assert.deepEqual(paths.commands, {});
});

test('安装包包含桌面进程导入的共享源码', () => {
  const { build } = JSON.parse(readFileSync(new URL('../package.json', import.meta.url), 'utf8'));
  for (const file of ['idea-map.mjs', 'work-labels.mjs', 'research-question.mjs']) {
    assert.ok(build.files.includes('src/' + file), file);
  }
});

test('跨平台打包会带上目标系统的画布原生组件', async () => {
  const { build, scripts } = JSON.parse(readFileSync(new URL('../package.json', import.meta.url), 'utf8'));
  const canvas = build.extraResources.find(item => item.to === 'node_modules/@napi-rs');
  assert.ok(canvas.filter.includes('canvas-win32-${arch}*/**/*'));
  assert.ok(canvas.filter.includes('canvas-darwin-${arch}*/**/*'));
  assert.equal(build.afterPack, 'scripts/after-pack-canvas.mjs');
  assert.match(scripts['dist:win'], /ensure-win-canvas\.mjs/);
  assert.match(scripts['pack:win'], /ensure-win-canvas\.mjs/);
  assert.match(scripts['dist:mac'], /ensure-mac-canvas\.mjs/);

  const { resolveResourcesDir } = await import('../scripts/after-pack-canvas.mjs');
  assert.equal(
    resolveResourcesDir({
      electronPlatformName: 'darwin',
      appOutDir: '/tmp/mac-arm64',
      packager: { appInfo: { productFilename: 'Sparkseed' } },
    }),
    join('/tmp/mac-arm64', 'Sparkseed.app', 'Contents', 'Resources'),
  );
});
