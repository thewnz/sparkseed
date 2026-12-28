import { createHash } from 'node:crypto';
import { existsSync, readdirSync, readFileSync, statSync, writeFileSync } from 'node:fs';
import { basename, join, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { PUSH_LEVELS } from '../desktop/update-policy.mjs';
import { UPDATE_ORIGIN_DOWNLOAD, isOriginAsset, releaseAssetUrl } from '../desktop/update-channel.mjs';

export function sha256File(filePath) {
  const hash = createHash('sha256');
  hash.update(readFileSync(filePath));
  return hash.digest('hex');
}

export function defaultArtifactDirs(root, version) {
  return [join(root, '安装包', `Sparkseed-${version}`), join(root, '安装包', `Sparkseed-Mobile-${version}`)];
}

export function collectFiles(dir, acc = []) {
  if (!dir || !existsSync(dir)) return acc;
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    const full = join(dir, entry.name);
    if (entry.isDirectory()) { if (!/-PWA$/i.test(entry.name) && !/\.(app|unpacked)$/i.test(entry.name)) collectFiles(full, acc); }
    else acc.push(full);
  }
  return acc;
}

export function buildPushBlock({ level, message = '', minVersion = '', platforms = [], id = '' }) {
  if (!PUSH_LEVELS.includes(level)) throw new Error('推送级别必须是 pushed 或 required，当前值：' + level);
  if (minVersion && !/^\d+\.\d+\.\d+$/.test(minVersion)) throw new Error('最低版本号必须为 x.y.z 格式，当前值：' + minVersion);
  const targets = platforms.filter(Boolean);
  if (targets.some(p => !['desktop', 'mobile'].includes(p))) throw new Error('推送平台只能是 desktop 或 mobile。');
  return {
    level,
    message: String(message || '').trim().slice(0, 400),
    id: id || new Date().toISOString().replace(/[-:.TZ]/g, '').slice(0, 14),
    ...(minVersion ? { minVersion } : {}),
    ...(targets.length ? { platforms: targets } : {}),
  };
}

export function applyPushToManifest(manifest, push) {
  const { push: _previous, ...rest } = manifest;
  return push ? { ...rest, push } : rest;
}

export function buildUpdatesManifest({
  version,
  notes = '',
  artifactDirs = [],
  existingAssets = {},
  push = null,
}) {
  if (!version || !/^\d+\.\d+\.\d+$/.test(version)) {
    throw new Error('版本号必须为 x.y.z 格式，当前值：' + version);
  }
  const files = artifactDirs.flatMap(dir => collectFiles(dir));
  const byName = new Map(files.map(file => [basename(file), file]));

  const matchers = [
    ['win32-x64', name => name === `Sparkseed-${version}.exe` || /^Sparkseed-.*\.exe$/i.test(name)],
    ['darwin-arm64', name => name === `Sparkseed-${version}-mac-arm64.dmg` || /mac-arm64\.dmg$/i.test(name)],
    ['darwin-x64', name => name === `Sparkseed-${version}-mac-x64.dmg` || /mac-x64\.dmg$/i.test(name)],
    ['android-apk', name => /^Sparkseed-Mobile-.*\.apk$/i.test(name)],
    ['mobile-pwa', name => /^Sparkseed-Mobile-.*PWA\.zip$/i.test(name)],
  ];

  const assets = {};
  for (const [platformKey, predicate] of matchers) {
    const matchedName = [...byName.keys()].find(predicate);
    if (matchedName) {
      const fullPath = byName.get(matchedName);
      assets[platformKey] = {
        name: matchedName,
        url: releaseAssetUrl(version, matchedName),
        sha256: sha256File(fullPath),
        size: statSync(fullPath).size,
      };
    } else if (isOriginAsset(existingAssets?.[platformKey]?.url)) {
      assets[platformKey] = existingAssets[platformKey];
    }
  }

  return {
    version,
    publishedAt: new Date().toISOString(),
    downloadUrl: UPDATE_ORIGIN_DOWNLOAD,
    notes: String(notes || '').trim(),
    ...(Object.keys(assets).length ? { assets } : {}),
    ...(push ? { push } : {}),
  };
}

function parseCliArgs(argv) {
  const args = { artifactDirs: [] };
  for (let i = 0; i < argv.length; i++) {
    const token = argv[i];
    if (token === '--version') args.version = argv[++i];
    else if (token === '--notes') args.notes = argv[++i];
    else if (token === '--output') args.output = argv[++i];
    else if (token === '--artifacts-dir') args.artifactDirs.push(argv[++i]);
    else if (token === '--push') args.push = argv[++i];
    else if (token === '--push-message') args.pushMessage = argv[++i];
    else if (token === '--min-version') args.minVersion = argv[++i];
    else if (token === '--platforms') args.platforms = String(argv[++i] || '').split(',').map(s => s.trim());
    else if (token === '--push-only') args.pushOnly = true;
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
  const push = cli.push && cli.push !== 'none'
    ? buildPushBlock({ level: cli.push, message: cli.pushMessage, minVersion: cli.minVersion, platforms: cli.platforms })
    : null;
  if (cli.pushOnly) {
    if (!previous.version) throw new Error('找不到已有的更新清单：' + outputPath);
    if (!cli.push) throw new Error('请用 --push 指定 pushed、required 或 none。');
    writeFileSync(outputPath, JSON.stringify(applyPushToManifest(previous, push), null, 2) + '\n', 'utf8');
    console.log(`Updated push settings in ${outputPath} for v${previous.version}: ${push ? push.level : 'none'}`);
    process.exit(0);
  }
  const version = cli.version || pkg.version;
  const artifactDirs = cli.artifactDirs.length ? cli.artifactDirs.map(d => resolve(root, d)) : defaultArtifactDirs(root, version);
  const manifest = buildUpdatesManifest({
    version,
    notes: cli.notes ?? previous.notes ?? `Sparkseed v${version} 正式发布。`,
    artifactDirs,
    existingAssets: previous.version === version ? previous.assets : {},
    push: cli.push ? push : (previous.version === version ? previous.push || null : null),
  });
  writeFileSync(outputPath, JSON.stringify(manifest, null, 2) + '\n', 'utf8');
  console.log(`Generated ${outputPath} for v${version} (${Object.keys(manifest.assets || {}).join(', ') || 'no direct assets'})`);
}
