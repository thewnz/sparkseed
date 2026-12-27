import { execFileSync } from 'node:child_process';
import { cpSync, existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = resolve(fileURLToPath(new URL('..', import.meta.url)));
const pkg = JSON.parse(readFileSync(join(ROOT, 'package.json'), 'utf8'));
const VERSION = pkg.version || '0.7.5';
const DIST_MOBILE = join(ROOT, 'dist-mobile');
const OUT_ROOT = join(ROOT, '安装包', `Sparkseed-Mobile-${VERSION}`);
const BUNDLE_NAME = `Sparkseed-Mobile-${VERSION}-PWA`;
const BUNDLE_DIR = join(OUT_ROOT, BUNDLE_NAME);
const ZIP_PATH = join(OUT_ROOT, `${BUNDLE_NAME}.zip`);

console.log(`[pack:mobile] Building mobile bundle v${VERSION}...`);
execFileSync(process.platform === 'win32' ? 'npm.cmd' : 'npm', ['run', 'build:mobile'], {
  cwd: ROOT,
  stdio: 'inherit',
  shell: process.platform === 'win32',
});

if (!existsSync(join(DIST_MOBILE, 'index.html'))) {
  throw new Error('dist-mobile/index.html not found after build:mobile');
}

rmSync(OUT_ROOT, { recursive: true, force: true });
mkdirSync(join(BUNDLE_DIR, 'www'), { recursive: true });
cpSync(DIST_MOBILE, join(BUNDLE_DIR, 'www'), { recursive: true });
cpSync(join(ROOT, 'scripts', 'serve-mobile.mjs'), join(BUNDLE_DIR, 'serve-mobile.mjs'));

const cmdLauncher = `@echo off
chcp 65001 >nul
cd /d "%~dp0"
where node >nul 2>nul
if errorlevel 1 (
  echo [错误] 未检测到 Node.js，请先安装 Node.js 20+。
  pause
  exit /b 1
)
node serve-mobile.mjs
pause
`;
writeFileSync(join(BUNDLE_DIR, '启动手机端测试.cmd'), cmdLauncher.replace(/\n/g, '\r\n'), 'utf8');

const guideText = `Sparkseed 手机端与平板端（Pad）测试包 v${VERSION}
================================================

一、快速开始（无需安装 Android SDK / Xcode）
1. 保持手机/iPad 与本电脑连接同一个 Wi-Fi。
2. 双击运行本目录下的「启动手机端测试.cmd」。
3. 用手机浏览器（iOS Safari / Android Chrome / iPadOS Safari）打开窗口中显示的局域网地址（例如 http://192.168.1.x:4178/）。
4. 可添加到主屏幕，作为独立全屏 App 运行：
   - iOS / iPadOS Safari：点击底部分享图标 → 添加到主屏幕
   - Android Chrome：点击右上角菜单 → 安装应用 / 添加到主屏幕

二、重要说明
- 手机与平板端仅保留 API Key 接入与解析方式（不包含本机 CLI）。
- 请在「设置 → Agent 接入」中填写 OpenAI / Anthropic / DeepSeek / 通义千问 / 智谱 GLM / 校园网或自定义 API Key。
- 文献翻译已支持：公式占位保护、零 Token 跳过非正文/公式/参考文献、批量合并翻译、按批术语注入、弱网自动重试与页数上限管控。
- 若部分 API 服务商限制纯浏览器 CORS 跨域请求，请使用仓库内 .github/workflows/build-mobile-apk.yml 构建原生 Android APK（内置原生网络栈，无 CORS 限制）。
`;
writeFileSync(join(BUNDLE_DIR, '手机端测试说明.txt'), guideText.replace(/\n/g, '\r\n'), 'utf8');

console.log('[pack:mobile] Creating zip archive...');
if (process.platform === 'win32') {
  const escapedSrc = join(BUNDLE_DIR, '*').replace(/'/g, "''");
  const escapedDst = ZIP_PATH.replace(/'/g, "''");
  execFileSync('powershell.exe', [
    '-NoProfile',
    '-Command',
    `Compress-Archive -Path '${escapedSrc}' -DestinationPath '${escapedDst}' -Force`,
  ], { stdio: 'inherit' });
} else {
  execFileSync('zip', ['-r', '-q', ZIP_PATH, '.'], { cwd: BUNDLE_DIR, stdio: 'inherit' });
}

console.log(`[pack:mobile] Done!`);
console.log(`  Folder: ${BUNDLE_DIR}`);
console.log(`  Zip:    ${ZIP_PATH}`);
