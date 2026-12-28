import { createReadStream, createWriteStream } from 'node:fs';
import { mkdir, rename, rm } from 'node:fs/promises';
import { createHash } from 'node:crypto';
import { basename, join, relative, resolve } from 'node:path';
import { parseReleaseBodyPush, parseUpdatePush } from './update-policy.mjs';
import { MAX_SIGNED_MANIFEST_BYTES, UPDATE_ORIGIN_MANIFEST, isUpdateOrigin, verifySignedManifest } from './update-channel.mjs';

export const DEFAULT_UPDATE_SOURCE = UPDATE_ORIGIN_MANIFEST;
export const GITHUB_UPDATE_SOURCE = 'https://raw.githubusercontent.com/thewnz/sparkseed/main/updates.json';
export const FALLBACK_RELEASE_API = 'https://api.github.com/repos/thewnz/sparkseed/releases/latest';
const MAX_MANIFEST_BYTES = 64 * 1024;
const MAX_INSTALLER_BYTES = 600 * 1024 * 1024;
const MAX_REDIRECTS = 5;
const ALLOWED_INSTALLER_EXT = /\.(?:exe|msi|dmg|zip|AppImage)$/i;

export function platformAssetKey(platform = process.platform, arch = process.arch) {
  return `${platform}-${arch}`;
}

function versionParts(value) {
  if (typeof value !== 'string' || !/^(0|[1-9]\d{0,7})\.(0|[1-9]\d{0,7})\.(0|[1-9]\d{0,7})$/.test(value)) {
    throw new Error('更新源版本必须使用数字格式，例如 0.1.3。');
  }
  return value.split('.').map(Number);
}

export function isPrivateOrLocalHost(hostname) {
  const host = String(hostname || '').replace(/^\[|\]$/g, '').toLowerCase();
  if (!host) return true;
  if (['localhost', 'localhost.', '127.0.0.1', '::1', '::', '0.0.0.0'].includes(host)) return true;
  if (host.endsWith('.local') || host.endsWith('.localhost') || host.endsWith('.localhost.') || host.endsWith('.internal')) return true;
  if (/^::ffff:/i.test(host)) {
    const mapped = host.slice(7);
    return isPrivateOrLocalHost(mapped);
  }
  if (/^(?:fc|fd)[0-9a-f]{2}:/i.test(host) || /^fe[89ab][0-9a-f]:/i.test(host) || /^64:ff9b:/i.test(host)) return true;
  const parts = host.split('.').map(Number);
  if (parts.length === 4 && parts.every(n => Number.isInteger(n) && n >= 0 && n <= 255)) {
    return parts[0] === 0
      || parts[0] === 10
      || parts[0] === 127
      || (parts[0] === 100 && parts[1] >= 64 && parts[1] <= 127)
      || (parts[0] === 169 && parts[1] === 254)
      || (parts[0] === 172 && parts[1] >= 16 && parts[1] <= 31)
      || (parts[0] === 192 && parts[1] === 168);
  }
  return false;
}

export function updateUrl(value) {
  if (typeof value !== 'string' || value.length > 2048) throw new Error('请输入有效的 HTTPS 更新地址。');
  let url;
  try { url = new URL(value.trim()); }
  catch { throw new Error('请输入有效的 HTTPS 更新地址。'); }
  if (url.protocol !== 'https:' || url.username || url.password || url.hash) {
    throw new Error('更新地址需要使用 HTTPS，且不能包含账户信息或片段。');
  }
  return url.href;
}

function assertPublicHttpsUrl(value, allowPrivate = false) {
  const href = updateUrl(value);
  if (!allowPrivate) {
    const { hostname } = new URL(href);
    if (isPrivateOrLocalHost(hostname)) {
      throw new Error('更新安装包地址不允许指向本机或内网主机。');
    }
  }
  return href;
}

function sanitizeInstallerName(rawName, urlHref) {
  const fromUrl = (() => {
    try { return decodeURIComponent(basename(new URL(urlHref).pathname)); } catch { return ''; }
  })();
  const candidate = basename(String(rawName || fromUrl || '').trim()).replace(/[^\w.-]+/g, '_');
  if (!candidate || candidate.length > 180 || !ALLOWED_INSTALLER_EXT.test(candidate)) {
    throw new Error('更新清单中的安装包文件名不受支持。');
  }
  return candidate;
}

function parseInstallerAsset(assets, platformKey, allowPrivate = false) {
  if (!assets || typeof assets !== 'object' || Array.isArray(assets)) return null;
  const fallbackKey = platformKey.split('-')[0];
  const raw = assets[platformKey] || assets[fallbackKey];
  if (!raw || typeof raw !== 'object') return null;
  const url = assertPublicHttpsUrl(raw.url, allowPrivate);
  const name = sanitizeInstallerName(raw.name, url);
  const sha256Raw = typeof raw.sha256 === 'string' ? raw.sha256.trim().toLowerCase() : '';
  if (!/^[a-f0-9]{64}$/.test(sha256Raw)) {
    throw new Error('更新清单中的安装包缺少有效的 SHA-256 校验值。');
  }
  const size = Number.isFinite(Number(raw.size)) && Number(raw.size) > 0 ? Math.floor(Number(raw.size)) : 0;
  return { name, url, sha256: sha256Raw, size, platform: platformKey };
}

export async function checkRelease(source, current, request = fetch, options = {}) {
  const url = updateUrl(source);
  const signed = isUpdateOrigin(url);
  const limit = signed ? MAX_SIGNED_MANIFEST_BYTES : MAX_MANIFEST_BYTES;
  const signal = AbortSignal.timeout(options.timeoutMs || 10_000);
  const timeout = () => new Error('检查更新超时，请稍后重试。');
  const response = await request(url, {
    headers: { Accept: 'application/json', 'Cache-Control': 'no-cache' }, redirect: 'error', signal,
  }).catch(() => { throw signal.aborted ? timeout() : new Error('无法连接更新源，请检查地址和网络。'); });
  if (!response.ok || !response.body) {
    await response.body?.cancel?.().catch(() => {});
    throw new Error('更新源暂不可用（HTTP ' + response.status + '）。');
  }
  const reader = response.body.getReader();
  const chunks = [];
  let size = 0;
  try {
    while (true) {
      const { value, done } = await reader.read().catch(() => {
        throw signal.aborted ? timeout() : new Error('更新清单下载中断，请重试。');
      });
      if (done) break;
      size += value.byteLength;
      if (size > limit) throw new Error('更新清单过大。');
      chunks.push(Buffer.from(value));
    }
  } finally {
    await reader.cancel().catch(() => {});
  }
  let manifest;
  try { manifest = JSON.parse(Buffer.concat(chunks).toString('utf8')); }
  catch { throw new Error('更新源未返回有效 JSON。'); }
  if (signed) {
    const verified = await verifySignedManifest(manifest, {
      ...(options.publicKey ? { publicKey: options.publicKey } : {}),
      minSequence: Number(options.minSequence) || 0,
    });
    manifest = verified.manifest;
    options.onSequence?.(verified.sequence);
  }
  const next = versionParts(manifest?.version);
  const installed = versionParts(current);
  const firstDifference = next.findIndex((part, index) => part !== installed[index]);
  const status = firstDifference < 0 ? 'current' : next[firstDifference] > installed[firstDifference] ? 'available' : 'older';
  const available = status === 'available';
  const platformKey = options.platformKey || platformAssetKey();
  const installer = available ? parseInstallerAsset(manifest?.assets, platformKey, options.allowPrivate === true) : null;
  const push = available ? parseUpdatePush(manifest.push, { current, latest: manifest.version, platform: 'desktop' }) : null;
  return {
    current, latest: manifest.version, status, available,
    ...(available ? {
      downloadUrl: updateUrl(manifest.downloadUrl),
      notes: typeof manifest.notes === 'string' ? manifest.notes.trim().slice(0, 1000) : '',
      ...(installer ? { installer } : {}),
      ...(push ? { push } : {}),
    } : {}),
  };
}

export function manifestFromGithubRelease(gh) {
  const version = String(gh?.tag_name || '').trim().replace(/^v/i, '');
  versionParts(version);
  const { push, notes } = parseReleaseBodyPush(gh?.body);
  const assets = {};
  for (const asset of Array.isArray(gh?.assets) ? gh.assets : []) {
    const name = String(asset?.name || '');
    const digest = String(asset?.digest || '').replace(/^sha256:/i, '').toLowerCase();
    if (!/^[a-f0-9]{64}$/.test(digest) || !asset?.browser_download_url) continue;
    const key = /^Sparkseed-.*\.exe$/i.test(name) ? 'win32-x64'
      : /mac-arm64\.dmg$/i.test(name) ? 'darwin-arm64'
        : /mac-x64\.dmg$/i.test(name) ? 'darwin-x64' : '';
    if (key && !assets[key]) assets[key] = { name, url: asset.browser_download_url, sha256: digest, size: Number(asset.size) || 0 };
  }
  return {
    version,
    downloadUrl: gh?.html_url || `https://github.com/thewnz/sparkseed/releases/tag/v${version}`,
    notes: notes.slice(0, 800),
    ...(Object.keys(assets).length ? { assets } : {}),
    ...(push ? { push } : {}),
  };
}

/** Official channel: signed update origin, then GitHub updates.json, then the GitHub Releases API. */
export async function checkReleaseWithFallback(source, current, request = fetch, options = {}) {
  const url = updateUrl(source);
  if (url === DEFAULT_UPDATE_SOURCE) {
    let primary;
    try {
      primary = await checkRelease(url, current, request, { timeoutMs: 6_000, ...options });
    } catch (error) {
      try { return await checkReleaseWithFallback(GITHUB_UPDATE_SOURCE, current, request, options); }
      catch { throw error; }
    }
    if (primary.available) return primary;
    // Releases published only to GitHub still reach clients when the origin lags behind.
    try {
      const github = await checkRelease(GITHUB_UPDATE_SOURCE, current, request, { ...options, timeoutMs: 5_000 });
      if (github.available) return github;
    } catch { /* keep the signed result */ }
    return primary;
  }
  try {
    return await checkRelease(source, current, request, options);
  } catch (primary) {
    if (url !== GITHUB_UPDATE_SOURCE) throw primary;
    try {
      const res = await request(FALLBACK_RELEASE_API, {
        headers: { Accept: 'application/vnd.github+json' }, redirect: 'error', signal: AbortSignal.timeout(10_000),
      });
      if (!res.ok) throw new Error(String(res.status));
      const text = await res.text();
      if (text.length > 512 * 1024) throw new Error('too large');
      const manifest = manifestFromGithubRelease(JSON.parse(text));
      return await checkRelease(GITHUB_UPDATE_SOURCE, current, async () => Response.json(manifest), options);
    } catch {
      throw primary;
    }
  }
}

export async function downloadReleaseInstaller(installer, destDir, options = {}) {
  const { signal, onProgress, request = fetch, allowPrivate = false } = options;
  if (!installer?.url) throw new Error('当前平台暂无可直连下载的安装包。');
  let currentUrl = assertPublicHttpsUrl(installer.url, allowPrivate);
  const fileName = sanitizeInstallerName(installer.name, currentUrl);
  const expectedSha = typeof installer.sha256 === 'string' ? installer.sha256.trim().toLowerCase() : '';
  if (!/^[a-f0-9]{64}$/.test(expectedSha)) {
    throw new Error('安装包缺少有效的 SHA-256 校验值，已拒绝下载。');
  }

  let response = null;
  for (let hop = 0; hop <= MAX_REDIRECTS; hop++) {
    signal?.throwIfAborted?.();
    const res = await request(currentUrl, {
      headers: { Accept: 'application/octet-stream, */*' },
      redirect: 'manual',
      signal,
    }).catch(err => {
      if (signal?.aborted) throw err;
      throw new Error('无法连接安装包下载服务器，请检查网络。');
    });
    if ([301, 302, 303, 307, 308].includes(res.status)) {
      await res.body?.cancel?.().catch(() => {});
      const location = res.headers?.get?.('location');
      if (!location || hop === MAX_REDIRECTS) {
        throw new Error('安装包下载重定向次数过多或无效。');
      }
      currentUrl = assertPublicHttpsUrl(new URL(location, currentUrl).href, allowPrivate);
      continue;
    }
    response = res;
    break;
  }

  if (!response?.ok || !response.body) {
    await response?.body?.cancel?.().catch(() => {});
    throw new Error('安装包下载失败（HTTP ' + (response?.status || 0) + '）。');
  }

  const headerLen = Number(response.headers?.get?.('content-length') || 0);
  const totalBytes = Number.isFinite(headerLen) && headerLen > 0 ? headerLen : (Number(installer.size) || 0);
  if (totalBytes > MAX_INSTALLER_BYTES) {
    await response.body.cancel().catch(() => {});
    throw new Error('安装包体积超出安全限制。');
  }

  await mkdir(destDir, { recursive: true });
  const finalPath = join(destDir, fileName);
  const partPath = finalPath + '.part';
  await rm(partPath, { force: true }).catch(() => {});

  const writer = createWriteStream(partPath);
  const hash = createHash('sha256');
  const reader = response.body.getReader();
  let receivedBytes = 0;
  let lastEmit = 0;

  const emitProgress = force => {
    const now = Date.now();
    if (!force && now - lastEmit < 150) return;
    lastEmit = now;
    const percent = totalBytes > 0 ? Math.min(100, Math.round((receivedBytes / totalBytes) * 100)) : 0;
    onProgress?.({ receivedBytes, totalBytes, percent });
  };

  try {
    emitProgress(true);
    while (true) {
      signal?.throwIfAborted?.();
      const { value, done } = await reader.read();
      if (done) break;
      const buf = Buffer.from(value);
      receivedBytes += buf.byteLength;
      if (receivedBytes > MAX_INSTALLER_BYTES) {
        throw new Error('安装包体积超出安全限制。');
      }
      hash.update(buf);
      if (!writer.write(buf)) {
        await new Promise((resolveWrite, rejectWrite) => {
          writer.once('drain', resolveWrite);
          writer.once('error', rejectWrite);
        });
      }
      emitProgress(false);
    }
    await new Promise((resolveEnd, rejectEnd) => {
      writer.once('finish', resolveEnd);
      writer.once('error', rejectEnd);
      writer.end();
    });
    const digest = hash.digest('hex');
    if (expectedSha && digest !== expectedSha) {
      throw new Error('安装包校验失败（SHA-256 不匹配），已终止安装。');
    }
    await rm(finalPath, { force: true }).catch(() => {});
    await rename(partPath, finalPath);
    emitProgress(true);
    return {
      filePath: finalPath,
      fileName,
      bytes: receivedBytes,
      sha256: digest,
      verified: Boolean(expectedSha),
    };
  } catch (error) {
    try { writer.destroy(); } catch {}
    await reader.cancel().catch(() => {});
    await rm(partPath, { force: true }).catch(() => {});
    throw error;
  }
}

export async function verifyInstallerHash(filePath, expectedSha) {
  const expected = typeof expectedSha === 'string' ? expectedSha.trim().toLowerCase() : '';
  if (!/^[a-f0-9]{64}$/.test(expected)) throw new Error('安装包缺少有效的 SHA-256 校验值，已阻止安装。');
  const hash = createHash('sha256');
  for await (const chunk of createReadStream(filePath)) hash.update(chunk);
  if (hash.digest('hex') !== expected) throw new Error('安装包校验失败（SHA-256 不匹配），已阻止安装。');
  return true;
}

export function verifyLocalInstallerPath(filePath, updatesDir, platform = process.platform) {
  if (typeof filePath !== 'string' || !filePath.trim()) {
    throw new Error('没有找到已下载的安装包。');
  }
  const base = resolve(updatesDir);
  const resolved = resolve(filePath);
  const rel = relative(base, resolved);
  if (!rel || rel.startsWith('..') || rel.includes('/') || rel.includes('\\')) {
    throw new Error('安装包路径不在安全更新目录内。');
  }
  const allowed = platform === 'win32'
    ? /\.exe$/i
    : platform === 'darwin'
      ? /\.(?:dmg|zip)$/i
      : /\.(?:AppImage|zip)$/i;
  if (!allowed.test(resolved)) {
    throw new Error('当前系统不支持直接运行此安装包格式。');
  }
  return resolved;
}
