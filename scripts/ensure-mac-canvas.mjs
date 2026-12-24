import { existsSync, mkdirSync, readFileSync, rmSync } from 'node:fs';
import { mkdtemp } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { spawnSync } from 'node:child_process';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const canvasVersion = JSON.parse(readFileSync(join(root, 'node_modules/@napi-rs/canvas/package.json'), 'utf8')).version;

const targets = [
  { pkg: 'canvas-darwin-arm64', binary: 'skia.darwin-arm64.node' },
  { pkg: 'canvas-darwin-x64', binary: 'skia.darwin-x64.node' },
];

for (const { pkg, binary } of targets) {
  const destination = join(root, 'node_modules/@napi-rs', pkg);
  const marker = join(destination, binary);
  if (existsSync(marker)) continue;

  const staging = await mkdtemp(join(tmpdir(), `sparkseed-${pkg}-`));
  try {
    const packed = spawnSync('npm', ['pack', `@napi-rs/${pkg}@${canvasVersion}`, '--pack-destination', staging], {
      cwd: root,
      encoding: 'utf8',
      shell: process.platform === 'win32',
    });
    if (packed.status !== 0) {
      throw new Error(packed.stderr || packed.stdout || `无法下载 macOS 画布组件 @napi-rs/${pkg}。`);
    }
    const tarball = packed.stdout.trim().split(/\r?\n/).at(-1);
    const extracted = spawnSync('tar', ['-xzf', join(staging, tarball), '-C', staging], { encoding: 'utf8' });
    if (extracted.status !== 0) {
      throw new Error(extracted.stderr || `无法解开 macOS 画布组件 @napi-rs/${pkg}。`);
    }
    mkdirSync(destination, { recursive: true });
    const copied = spawnSync(
      process.platform === 'win32' ? 'xcopy' : 'cp',
      process.platform === 'win32'
        ? ['/E', '/I', '/Y', join(staging, 'package'), destination]
        : ['-a', join(staging, 'package') + '/.', destination],
      { encoding: 'utf8' },
    );
    if (copied.status !== 0 || !existsSync(marker)) {
      throw new Error(copied.stderr || `无法放入 macOS 画布组件 @napi-rs/${pkg}。`);
    }
  } finally {
    rmSync(staging, { recursive: true, force: true });
  }
}
