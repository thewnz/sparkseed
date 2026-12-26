import { createHash } from 'node:crypto';
import { existsSync, readdirSync, readFileSync, statSync, writeFileSync } from 'node:fs';
import { basename, join, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';

function sha256File(filePath) {
  const hash = createHash('sha256');
  hash.update(readFileSync(filePath));
  return hash.digest('hex');
}

function collectFiles(dir, acc = []) {
  if (!dir || !existsSync(dir)) return acc;
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    const full = join(dir, entry.name);
    if (entry.isDirectory()) collectFiles(full, acc);
    else acc.push(full);
  }
  return acc;
}

export function buildUpdatesManifest({
  version,
  repo = 'thewnz/sparkseed',
  notes = '',
  artifactDirs = [],
  existingAssets = {},
}) {
  if (!version || !/^\d+\.\d+\.\d+$/.test(version)) {
    throw new Error('版本号必须为 x.y.z 格式，当前值：' + version);
  }
  const tag = 'v' + version;
  const baseDownload = `https://github.com/${repo}/releases/download/${tag}`;
  const files = artifactDirs.flatMap(dir => collectFiles(dir));
  const byName = new Map(files.map(file => [basename(file), file]));

  const matchers = [
    ['win32-x64', name => name === `Sparkseed-${version}.exe` || /^Sparkseed-.*\.exe$/i.test(name)],
    ['darwin-arm64', name => name === `Sparkseed-${version}-mac-arm64.dmg` || /mac-arm64\.dmg$/i.test(name)],
    ['darwin-x64', name => name === `Sparkseed-${version}-mac-x64.dmg` || /mac-x64\.dmg$/i.test(name)],
  ];

  const assets = {};
  for (const [platformKey, predicate] of matchers) {
    const matchedName = [...byName.keys()].find(predicate);
    if (matchedName) {
      const fullPath = byName.get(matchedName);
      assets[platformKey] = {
        name: matchedName,
        url: `${baseDownload}/${encodeURIComponent(matchedName)}`,
        sha256: sha256File(fullPath),
        size: statSync(fullPath).size,
      };
    } else if (existingAssets?.[platformKey]?.url) {
      assets[platformKey] = existingAssets[platformKey];
    }
  }

  return {
    version,
    publishedAt: new Date().toISOString(),
    downloadUrl: `https://github.com/${repo}/releases/tag/${tag}`,
    notes: String(notes || '').trim(),
    ...(Object.keys(assets).length ? { assets } : {}),
  };
}

function parseCliArgs(argv) {
  const args = { artifactDirs: [] };
  for (let i = 0; i < argv.length; i++) {
    const token = argv[i];
    if (token === '--version') args.version = argv[++i];
    else if (token === '--repo') args.repo = argv[++i];
    else if (token === '--notes') args.notes = argv[++i];
    else if (token === '--output') args.output = argv[++i];
    else if (token === '--artifacts-dir') args.artifactDirs.push(argv[++i]);
  }
  return args;
}

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  const cli = parseCliArgs(process.argv.slice(2));
  const root = process.cwd();
  const pkg = JSON.parse(readFileSync(join(root, 'package.json'), 'utf8'));
  const outputPath = resolve(root, cli.output || 'updates.json');
  let previous = {};
  if (existsSync(outputPath)) {
    try { previous = JSON.parse(readFileSync(outputPath, 'utf8')); } catch {}
  }
  const version = cli.version || pkg.version;
  const defaultDir = join(root, '安装包', `Sparkseed-${version}`);
  const artifactDirs = cli.artifactDirs.length ? cli.artifactDirs.map(d => resolve(root, d)) : [defaultDir];
  const manifest = buildUpdatesManifest({
    version,
    repo: cli.repo || 'thewnz/sparkseed',
    notes: cli.notes ?? previous.notes ?? `Sparkseed v${version} 正式发布。`,
    artifactDirs,
    existingAssets: previous.version === version ? previous.assets : {},
  });
  writeFileSync(outputPath, JSON.stringify(manifest, null, 2) + '\n', 'utf8');
  console.log(`Generated ${outputPath} for v${version} (${Object.keys(manifest.assets || {}).join(', ') || 'no direct assets'})`);
}
