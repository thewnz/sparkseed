import { accessSync } from 'node:fs';
import { delimiter, join } from 'node:path';

let cachedEngine = '';
let cachedAt = 0;

export function findTexEngine(env = process.env, platform = process.platform) {
  const isDefaultEnv = env === process.env && platform === process.platform;
  const now = Date.now();
  if (isDefaultEnv && cachedAt && now - cachedAt < (cachedEngine ? 30_000 : 10_000)) {
    return cachedEngine;
  }
  const names = platform === 'win32' ? ['xelatex.exe', 'tectonic.exe', 'xelatex', 'tectonic'] : ['xelatex', 'tectonic'];
  const paths = String(env.PATH || '').split(delimiter).filter(Boolean);
  for (const name of names) {
    for (const dir of paths) {
      const candidate = join(dir, name);
      try {
        accessSync(candidate);
        if (isDefaultEnv) { cachedEngine = candidate; cachedAt = now; }
        return candidate;
      } catch {}
    }
  }
  if (isDefaultEnv) { cachedEngine = ''; cachedAt = now; }
  return '';
}
