import { existsSync } from 'node:fs';
import { readdir, rm } from 'node:fs/promises';
import { join } from 'node:path';

const keepPrefix = {
  win32: 'canvas-win32-',
  darwin: 'canvas-darwin-',
  linux: 'canvas-linux-',
};

const archNameByEnum = {
  1: 'x64',
  3: 'arm64',
};

export function resolveResourcesDir(context) {
  if (context.electronPlatformName === 'darwin') {
    const productFilename = context.packager?.appInfo?.productFilename || 'Sparkseed';
    return join(context.appOutDir, `${productFilename}.app`, 'Contents', 'Resources');
  }
  return join(context.appOutDir, 'resources');
}

export default async function afterPack(context) {
  const platform = context.electronPlatformName;
  const directory = join(resolveResourcesDir(context), 'node_modules', '@napi-rs');
  let entries = [];
  try { entries = await readdir(directory); }
  catch { entries = []; }

  const prefix = keepPrefix[platform];
  const archName = archNameByEnum[context.arch] || '';
  const exactDarwinPkg = platform === 'darwin' && archName ? `canvas-darwin-${archName}` : '';

  if (prefix) {
    for (const name of entries) {
      if (!name.startsWith('canvas-')) continue;
      if (!name.startsWith(prefix) || (exactDarwinPkg && name !== exactDarwinPkg)) {
        await rm(join(directory, name), { recursive: true, force: true });
      }
    }
  }

  if (platform === 'win32') {
    const binding = join(directory, 'canvas-win32-x64-msvc', 'skia.win32-x64-msvc.node');
    if (!existsSync(binding)) {
      throw new Error('Windows 安装包缺少 @napi-rs/canvas-win32-x64-msvc。');
    }
  }

  if (platform === 'darwin' && archName) {
    const binding = join(directory, `canvas-darwin-${archName}`, `skia.darwin-${archName}.node`);
    if (!existsSync(binding)) {
      throw new Error(`macOS (${archName}) 安装包缺少 @napi-rs/canvas-darwin-${archName}。`);
    }
  }
}
