import { accessSync } from 'node:fs';
import { delimiter, join } from 'node:path';

export function findTexEngine(env = process.env, platform = process.platform) {
  const names = platform === 'win32' ? ['xelatex.exe', 'tectonic.exe', 'xelatex', 'tectonic'] : ['xelatex', 'tectonic'];
  const paths = String(env.PATH || '').split(delimiter).filter(Boolean);
  for (const name of names) {
    for (const dir of paths) {
      const candidate = join(dir, name);
      try {
        accessSync(candidate);
        return candidate;
      } catch {}
    }
  }
  return '';
}
