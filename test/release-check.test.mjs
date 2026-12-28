import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import {
  checkRelease,
  DEFAULT_UPDATE_SOURCE,
  downloadReleaseInstaller,
  isPrivateOrLocalHost,
  verifyLocalInstallerPath,
} from '../desktop/release-check.mjs';
import { buildUpdatesManifest } from '../scripts/generate-updates-manifest.mjs';

const source = 'https://updates.example.com/sparkseed.json';
const release = { version: '0.1.10', downloadUrl: 'https://updates.example.com/releases', notes: '修复流程图预览' };
const response = (manifest = release) => async (url, options) => {
  assert.equal(url, source);
  assert.equal(options.redirect, 'error');
  assert.equal(options.headers.Accept, 'application/json');
  assert.ok(options.signal instanceof AbortSignal);
  return Response.json(manifest);
};

test('更新检查区分新版、同版本和较旧的更新源', async () => {
  const newer = await checkRelease(source, '0.1.5', response());
  assert.deepEqual(newer, { current: '0.1.5', latest: '0.1.10', status: 'available',
    available: true, downloadUrl: release.downloadUrl, notes: release.notes });
  assert.equal((await checkRelease(source, '0.1.10', response())).status, 'current');
  const older = await checkRelease(source, '0.2.0', response());
  assert.equal(older.status, 'older');
  assert.equal(older.downloadUrl, undefined);
});

test('更新检查拒绝非 HTTPS、错误清单与超大响应', async () => {
  await assert.rejects(checkRelease('http://updates.example.com/sparkseed.json', '0.1.5', response()), /HTTPS/);
  await assert.rejects(checkRelease(source, '0.1.5', response({ ...release, downloadUrl: 'file:///installer' })), /HTTPS/);
  await assert.rejects(checkRelease(source, '0.1.5', response({ version: 'beta' })), /版本/);
  await assert.rejects(checkRelease(source, '0.1.5', response({ ...release, notes: 'x'.repeat(66_000) })), /过大/);
  await assert.rejects(checkRelease(source, '0.1.5', async () => new Response('missing', { status: 404 })), /404/);
});

test('默认官方更新源与多平台安装包清单解析及安全校验', async () => {
  assert.equal(DEFAULT_UPDATE_SOURCE, 'https://47.111.94.122/sparkseed/updates.json');
  assert.equal(isPrivateOrLocalHost('127.0.0.1'), true);
  assert.equal(isPrivateOrLocalHost('192.168.1.10'), true);
  assert.equal(isPrivateOrLocalHost('::ffff:10.0.0.1'), true);
  assert.equal(isPrivateOrLocalHost('github.com'), false);

  const sha = 'a'.repeat(64);
  const manifestWithAssets = {
    ...release,
    assets: {
      'win32-x64': {
        name: 'Sparkseed-0.1.10.exe',
        url: 'https://github.com/thewnz/sparkseed/releases/download/v0.1.10/Sparkseed-0.1.10.exe',
        sha256: sha,
        size: 123456,
      },
    },
  };
  const checked = await checkRelease(source, '0.1.5', response(manifestWithAssets), { platformKey: 'win32-x64' });
  assert.equal(checked.installer?.name, 'Sparkseed-0.1.10.exe');
  assert.equal(checked.installer?.sha256, sha);
  assert.equal(checked.installer?.size, 123456);

  const badSha = {
    ...release,
    assets: { 'win32-x64': { name: 'Sparkseed-0.1.10.exe', url: 'https://github.com/a/b/Sparkseed-0.1.10.exe', sha256: 'not-hex' } },
  };
  await assert.rejects(checkRelease(source, '0.1.5', response(badSha), { platformKey: 'win32-x64' }), /SHA-256/);

  const privateHost = {
    ...release,
    assets: { 'win32-x64': { name: 'Sparkseed-0.1.10.exe', url: 'https://127.0.0.1/Sparkseed-0.1.10.exe' } },
  };
  await assert.rejects(checkRelease(source, '0.1.5', response(privateHost), { platformKey: 'win32-x64' }), /内网|本机/);
});

test('应用内安装包直连下载支持安全重定向、进度回报、SHA-256 校验与路径防护', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'sparkseed-upd-'));
  try {
    const payload = Buffer.from('MZ-fake-nsis-installer-payload-0.7.5');
    const digest = createHash('sha256').update(payload).digest('hex');
    const progressEvents = [];
    let hops = 0;

    const fakeFetch = async url => {
      hops += 1;
      if (hops === 1) {
        return new Response(null, {
          status: 302,
          headers: { location: 'https://objects.githubusercontent.com/release/Sparkseed-0.7.5.exe' },
        });
      }
      assert.equal(url, 'https://objects.githubusercontent.com/release/Sparkseed-0.7.5.exe');
      return new Response(payload, {
        status: 200,
        headers: { 'content-length': String(payload.byteLength) },
      });
    };

    const downloaded = await downloadReleaseInstaller(
      {
        name: 'Sparkseed-0.7.5.exe',
        url: 'https://github.com/thewnz/sparkseed/releases/download/v0.7.5/Sparkseed-0.7.5.exe',
        sha256: digest,
        size: payload.byteLength,
      },
      dir,
      { request: fakeFetch, onProgress: p => progressEvents.push(p) },
    );
    assert.equal(downloaded.verified, true);
    assert.equal(downloaded.sha256, digest);
    assert.equal(downloaded.bytes, payload.byteLength);
    assert.ok(progressEvents.some(p => p.percent === 100));
    assert.deepEqual(await readFile(downloaded.filePath), payload);
    assert.equal(verifyLocalInstallerPath(downloaded.filePath, dir, 'win32'), downloaded.filePath);

    // 校验不匹配必须拒绝
    hops = 1;
    await assert.rejects(
      downloadReleaseInstaller(
        {
          name: 'Sparkseed-0.7.5.exe',
          url: 'https://objects.githubusercontent.com/release/Sparkseed-0.7.5.exe',
          sha256: '0'.repeat(64),
        },
        dir,
        { request: fakeFetch },
      ),
      /SHA-256/,
    );

    // 拦截私网 SSRF 重定向
    await assert.rejects(
      downloadReleaseInstaller(
        { name: 'Sparkseed-0.7.5.exe', url: 'https://github.com/thewnz/sparkseed/releases/download/v0.7.5/Sparkseed-0.7.5.exe', sha256: digest },
        dir,
        { request: async () => new Response(null, { status: 302, headers: { location: 'https://169.254.169.254/latest' } }) },
      ),
      /内网|本机/,
    );

    // 路径越界与非法扩展名拦截
    assert.throws(() => verifyLocalInstallerPath(join(dir, '..', 'evil.exe'), dir, 'win32'), /安全更新目录/);
    assert.throws(() => verifyLocalInstallerPath(join(dir, 'script.bat'), dir, 'win32'), /不支持/);

    // 清单生成脚本验证
    const artifactDir = join(dir, 'artifacts');
    await writeFile(join(dir, 'Sparkseed-0.7.5.exe'), payload);
    const manifest = buildUpdatesManifest({
      version: '0.7.5',
      notes: '支持直连推送更新',
      artifactDirs: [dir, artifactDir],
    });
    assert.equal(manifest.version, '0.7.5');
    assert.equal(manifest.assets['win32-x64'].sha256, digest);
    assert.equal(manifest.assets['win32-x64'].size, payload.byteLength);
    assert.equal(manifest.assets['win32-x64'].url, 'https://47.111.94.122/sparkseed/releases/0.7.5/Sparkseed-0.7.5.exe');
    assert.equal(manifest.downloadUrl, 'https://47.111.94.122/sparkseed/download');
  } finally {
    await rm(dir, { recursive: true, force: true }).catch(() => {});
  }
});
