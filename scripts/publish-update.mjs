// Signs updates.json and publishes it to the Sparkseed update origin over SSH.
import { spawn } from 'node:child_process';
import { createPrivateKey, createPublicKey, generateKeyPairSync, randomBytes, sign } from 'node:crypto';
import { createReadStream, existsSync, mkdirSync, readFileSync, statSync, writeFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { basename, dirname, join, relative, resolve, isAbsolute } from 'node:path';
import { pathToFileURL } from 'node:url';
import {
  UPDATE_ORIGIN_DOWNLOAD, UPDATE_ORIGIN_MANIFEST, UPDATE_SIGNING_PUBLIC_KEY, isOriginAsset, releaseAssetUrl, verifySignedManifest,
} from '../desktop/update-channel.mjs';
import { applyPushToManifest, buildPushBlock, collectFiles, defaultArtifactDirs, sha256File } from './generate-updates-manifest.mjs';
import { ALGORITHM, CHANNEL, FORMAT, validateManifest } from './update-origin/server.mjs';

const REMOTE_CLI = '/opt/node22/bin/node /opt/sparkseed-update/server.mjs';

export function loadPublishConfig(env = process.env, home = homedir()) {
  const dir = join(home, '.sparkseed');
  const file = env.SPARKSEED_UPDATE_CONFIG || join(dir, 'update-publish.json');
  const saved = existsSync(file) ? JSON.parse(readFileSync(file, 'utf8')) : {};
  return {
    file,
    ssh: env.SPARKSEED_UPDATE_SSH || saved.ssh || '',
    sshKey: env.SPARKSEED_UPDATE_SSH_KEY || saved.sshKey || '',
    sshPort: Number(env.SPARKSEED_UPDATE_SSH_PORT || saved.sshPort || 22),
    signingKey: env.SPARKSEED_UPDATE_SIGNING_KEY || saved.signingKey || join(dir, 'update-signing-key.pem'),
  };
}

export function publicKeyOf(privateKey) {
  return createPublicKey(privateKey).export({ type: 'spki', format: 'der' }).toString('base64');
}

export function signManifest(manifest, privateKey, sequence = Date.now()) {
  validateManifest(manifest);
  const payload = Buffer.from(JSON.stringify({ channel: CHANNEL, sequence, issuedAt: new Date().toISOString(), manifest }), 'utf8');
  const signature = sign('sha256', payload, { key: privateKey, dsaEncoding: 'ieee-p1363' });
  return { format: FORMAT, algorithm: ALGORITHM, payload: payload.toString('base64'), signature: signature.toString('base64') };
}

export function sshArgs(config, command) {
  if (!config.ssh) throw new Error(`请设置 SPARKSEED_UPDATE_SSH，或在 ${config.file} 中填写 ssh，例如 admin@服务器地址。`);
  if (!/^(?:[\w.-]+@)?[\w.-]+$/.test(config.ssh) || config.ssh.startsWith('-')) throw new Error('SSH 目标格式无效。');
  if (!Number.isInteger(config.sshPort) || config.sshPort < 1 || config.sshPort > 65535) throw new Error('SSH 端口无效。');
  const prefix = config.ssh.startsWith('root@') ? '' : 'sudo -n ';
  return [
    '-o', 'BatchMode=yes', '-o', 'ConnectTimeout=15', '-p', String(config.sshPort),
    ...(config.sshKey ? ['-i', config.sshKey, '-o', 'IdentitiesOnly=yes'] : []),
    config.ssh, `${prefix}${REMOTE_CLI} ${command}`,
  ];
}

export function runSsh(config, command, input = '') {
  return new Promise((ok, fail) => {
    const child = spawn('ssh', sshArgs(config, command), { stdio: ['pipe', 'pipe', 'pipe'], windowsHide: true });
    let out = '';
    let err = '';
    child.stdout.on('data', d => { out += d; });
    child.stderr.on('data', d => { err += d; });
    child.on('error', fail);
    child.on('close', code => {
      let body = null;
      try { body = JSON.parse(out.trim()); } catch { /* reported below */ }
      if (code === 0 && body?.ok) ok(body);
      else fail(new Error(`更新服务器操作失败：${body?.error || err.trim() || `exit ${code}`}`));
    });
    child.stdin.on('error', () => {});
    if (input && typeof input.pipe === 'function') {
      input.on('error', fail);
      input.pipe(child.stdin);
    } else child.stdin.end(input);
  });
}

/** Points every download at the update server. */
export function hostOnOrigin(manifest) {
  const assets = {};
  for (const [key, asset] of Object.entries(manifest.assets || {})) {
    const name = basename(String(asset.name || decodeURIComponent(new URL(asset.url).pathname)));
    const url = releaseAssetUrl(manifest.version, name);
    if (!isOriginAsset(url)) throw new Error(`安装包文件名不受支持：${name}`);
    assets[key] = { ...asset, name, url };
  }
  return { ...manifest, downloadUrl: UPDATE_ORIGIN_DOWNLOAD, ...(manifest.assets ? { assets } : {}) };
}

export function findLocalAssets(manifest, artifactDirs) {
  const files = new Map(artifactDirs.flatMap(dir => collectFiles(dir)).map(file => [basename(file), file]));
  return Object.values(manifest.assets || {}).map(asset => {
    const path = files.get(asset.name);
    if (!path) return { asset, path: '' };
    if (sha256File(path) !== String(asset.sha256).toLowerCase()) throw new Error(`${path} 与清单里的校验值不一致，请先重新生成 updates.json。`);
    return { asset, path, size: statSync(path).size };
  });
}

export async function uploadAssets(manifest, { remote, artifactDirs, log = () => {} }) {
  const hosted = (await remote(`assets ${manifest.version}`)).assets || {};
  for (const { asset, path, size } of findLocalAssets(manifest, artifactDirs)) {
    const sha = String(asset.sha256).toLowerCase();
    if (hosted[asset.name]?.sha256 === sha) { log(`服务器上已有 ${asset.name}`); continue; }
    if (!path) throw new Error(`找不到安装包 ${asset.name}。请放进 安装包/Sparkseed-${manifest.version}，或用 --artifacts-dir 指定目录。`);
    log(`正在上传 ${asset.name}（${(size / 1048576).toFixed(1)} MB）…`);
    await remote(`upload ${manifest.version} ${asset.name} ${sha}`, createReadStream(path));
  }
}

function compareVersions(a, b) {
  const pa = a.split('.').map(Number);
  const pb = b.split('.').map(Number);
  for (let i = 0; i < 3; i++) if (pa[i] !== pb[i]) return pa[i] - pb[i];
  return 0;
}

export async function publishManifest(manifest, { privateKey, remote, force = false, now = Date.now, publicKey = UPDATE_SIGNING_PUBLIC_KEY }) {
  validateManifest(manifest);
  if (publicKeyOf(privateKey) !== publicKey) throw new Error('签名私钥与客户端内置的公钥不匹配。');
  const status = await remote('status');
  if (!force && status.version && compareVersions(manifest.version, status.version) < 0) {
    throw new Error(`服务器上已是 v${status.version}，拒绝发布更低的 v${manifest.version}。确需回退请加 --force。`);
  }
  const envelope = signManifest(manifest, privateKey, Math.max(now(), (Number(status.sequence) || 0) + 1));
  return remote('publish', JSON.stringify(envelope));
}

function parseArgs(argv) {
  const args = { artifactDirs: [] };
  const flags = { '--status': 'status', '--test': 'test', '--dry-run': 'dryRun', '--force': 'force', '--keygen': 'keygen', '--help': 'help' };
  const values = { '--manifest': 'manifest', '--push': 'push', '--push-message': 'message', '--min-version': 'minVersion', '--platforms': 'platforms' };
  for (let i = 0; i < argv.length; i++) {
    const token = argv[i];
    if (flags[token]) args[flags[token]] = true;
    else if (token === '--artifacts-dir' && argv[i + 1] !== undefined) args.artifactDirs.push(argv[++i]);
    else if (values[token] && argv[i + 1] !== undefined) args[values[token]] = argv[++i];
    else throw new Error(`无法识别的参数：${token}`);
  }
  return args;
}

const HELP = `用法：npm run publish:update -- [选项]
  （无选项）              上传安装包到更新服务器，再签名并发布 updates.json
  --manifest <文件>       改用其他清单文件
  --artifacts-dir <目录>  安装包所在目录，可重复；默认读取 安装包/ 下对应版本
  --push <级别>           pushed、required 或 none，只作用于本次发布
  --push-message <文字>   推送说明
  --min-version <x.y.z>   仅低于该版本的用户按必须更新处理
  --platforms <列表>      desktop、mobile 或 desktop,mobile
  --dry-run               只检查清单和签名，不连接服务器
  --status                查看服务器当前版本和在线连接数
  --test                  发送一条不会触发更新的测试信号
  --force                 允许发布更低的版本
  --keygen                生成新的签名私钥（不会覆盖已有私钥）`;

async function main() {
  const args = parseArgs(process.argv.slice(2));
  if (args.help) { console.log(HELP); return; }
  const root = resolve(import.meta.dirname, '..');
  const config = loadPublishConfig();
  const keyPath = resolve(config.signingKey);
  const inside = relative(root, keyPath);
  if (!inside.startsWith('..') && !isAbsolute(inside)) throw new Error('签名私钥必须放在仓库之外。');
  const remote = (command, input) => runSsh(config, command, input);

  if (args.keygen) {
    if (existsSync(keyPath)) throw new Error(`签名私钥已存在：${keyPath}`);
    mkdirSync(dirname(keyPath), { recursive: true });
    const { privateKey } = generateKeyPairSync('ec', { namedCurve: 'prime256v1' });
    writeFileSync(keyPath, privateKey.export({ type: 'pkcs8', format: 'pem' }), { mode: 0o600, flag: 'wx' });
    console.log(`已生成签名私钥：${keyPath}\n公钥：${publicKeyOf(privateKey)}`);
    return;
  }
  if (args.status) { console.log(JSON.stringify(await remote('status'))); return; }
  if (args.test) { console.log(JSON.stringify(await remote(`test ${randomBytes(6).toString('hex')}`))); return; }

  const manifestPath = resolve(root, args.manifest || 'updates.json');
  let manifest = hostOnOrigin(JSON.parse(readFileSync(manifestPath, 'utf8')));
  const artifactDirs = args.artifactDirs.length ? args.artifactDirs.map(d => resolve(root, d)) : defaultArtifactDirs(root, manifest.version);
  if (args.push) {
    const push = args.push === 'none' ? null : buildPushBlock({
      level: args.push, message: args.message, minVersion: args.minVersion,
      platforms: args.platforms ? args.platforms.split(',').map(s => s.trim()) : [],
    });
    manifest = applyPushToManifest(manifest, push);
  }
  if (!existsSync(keyPath)) throw new Error(`找不到签名私钥：${keyPath}`);
  const privateKey = createPrivateKey(readFileSync(keyPath));
  if (args.dryRun) {
    await verifySignedManifest(signManifest(manifest, privateKey));
    for (const { asset, path } of findLocalAssets(manifest, artifactDirs)) console.log(`${asset.name}：${path ? '本机已找到' : '本机未找到，需要服务器上已有'}`);
    console.log(`检查通过：v${manifest.version}，推送：${manifest.push?.level || '无'}`);
    return;
  }
  if (publicKeyOf(privateKey) !== UPDATE_SIGNING_PUBLIC_KEY) throw new Error('签名私钥与客户端内置的公钥不匹配。');
  const before = await remote('status');
  if (!args.force && before.version && compareVersions(manifest.version, before.version) < 0) {
    throw new Error(`服务器上已是 v${before.version}，拒绝发布更低的 v${manifest.version}。确需回退请加 --force。`);
  }
  await uploadAssets(manifest, { remote, artifactDirs, log: console.log });
  const result = await publishManifest(manifest, { privateKey, remote, force: args.force });
  console.log(`已发布 v${result.version}，即时通知了 ${result.delivered} 个在线客户端。`);
  const pruned = await remote('prune').catch(() => ({ removed: [] }));
  if (pruned.removed?.length) console.log(`已清理旧版本安装包：${pruned.removed.join('、')}`);
  const live = await verifySignedManifest(await (await fetch(UPDATE_ORIGIN_MANIFEST, { signal: AbortSignal.timeout(10_000) })).json());
  if (live.sequence !== result.sequence) throw new Error('线上清单与刚发布的内容不一致，请检查服务器。');
  console.log(`线上核验通过：${UPDATE_ORIGIN_MANIFEST}`);
}

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  main().catch(error => { console.error(error.message); process.exitCode = 1; });
}
