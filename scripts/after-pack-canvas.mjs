import { existsSync } from 'node:fs';
import { readdir, rm } from 'node:fs/promises';
import { join } from 'node:path';

const keepPrefix = {
  win32: 'canvas-win32-',
  darwin: 'canvas-darwin-',
  linux: 'canvas-linux-',
};

export default async function afterPack(context) {
  const platform = context.electronPlatformName;
  const directory = join(context.appOutDir, 'resources', 'node_modules', '@napi-rs');
  let entries = [];
  try { entries = await readdir(directory); }
  catch { entries = []; }

  const prefix = keepPrefix[platform];
  if (prefix) {
    for (const name of entries) {
      if (name.startsWith('canvas-') && !name.startsWith(prefix)) {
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
}
