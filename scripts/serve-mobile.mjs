import { createServer } from 'node:http';
import { createReadStream, existsSync, statSync } from 'node:fs';
import { extname, join, normalize, resolve } from 'node:path';
import { networkInterfaces } from 'node:os';
import { fileURLToPath } from 'node:url';

const SCRIPT_DIR = fileURLToPath(new URL('.', import.meta.url));
const CANDIDATE_DIRS = [
  resolve(SCRIPT_DIR, 'www'),
  resolve(SCRIPT_DIR, '..', 'dist-mobile'),
];
const ROOT = process.env.SPARKSEED_MOBILE_DIR
  ? resolve(process.env.SPARKSEED_MOBILE_DIR)
  : (CANDIDATE_DIRS.find(dir => existsSync(join(dir, 'index.html'))) || CANDIDATE_DIRS[1]);
const PORT = Math.max(1, Math.min(65535, Number(process.env.PORT) || 4178));
const HOST = process.env.HOST || '0.0.0.0';

const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.mjs': 'application/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.webmanifest': 'application/manifest+json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.webp': 'image/webp',
  '.ico': 'image/x-icon',
  '.woff': 'font/woff',
  '.woff2': 'font/woff2',
  '.ttf': 'font/ttf',
  '.otf': 'font/otf',
  '.wasm': 'application/wasm',
  '.pdf': 'application/pdf',
};

function resolveSafeFile(urlPathname) {
  let decoded = '/';
  try { decoded = decodeURIComponent(urlPathname || '/'); } catch { return null; }
  const cleanRel = normalize(decoded).replace(/^([/\\]|\.\.[/\\])+/, '');
  const target = resolve(ROOT, cleanRel === '.' || cleanRel === '' ? 'index.html' : cleanRel);
  if (target !== ROOT && !target.startsWith(ROOT + '\\') && !target.startsWith(ROOT + '/')) {
    return null;
  }
  if (existsSync(target) && statSync(target).isFile()) return target;
  if (!extname(cleanRel)) {
    const fallback = join(ROOT, 'index.html');
    if (existsSync(fallback)) return fallback;
  }
  return null;
}

function lanUrls(port) {
  const urls = [];
  const nets = networkInterfaces();
  for (const [name, list] of Object.entries(nets)) {
    if (/loopback|vethernet|wsl|vmware|virtualbox|tun\d+/i.test(name)) continue;
    for (const info of list || []) {
      if (info.family === 'IPv4' && !info.internal) {
        urls.push({ name, url: `http://${info.address}:${port}/` });
      }
    }
  }
  return urls;
}

if (!existsSync(join(ROOT, 'index.html'))) {
  console.error(`[Sparkseed Mobile] 未找到构建产物：${ROOT}\\index.html`);
  console.error('请先运行 npm run build:mobile');
  process.exit(1);
}

const server = createServer((req, res) => {
  if (req.method !== 'GET' && req.method !== 'HEAD') {
    res.writeHead(405, { 'Content-Type': 'text/plain; charset=utf-8' });
    res.end('Method Not Allowed');
    return;
  }
  const reqUrl = new URL(req.url || '/', `http://127.0.0.1:${PORT}`);
  const filePath = resolveSafeFile(reqUrl.pathname);
  if (!filePath) {
    res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' });
    res.end('Not Found');
    return;
  }
  const ext = extname(filePath).toLowerCase();
  const isEntry = filePath.endsWith('index.html') || filePath.endsWith('mobile.html') || filePath.endsWith('sw.js');
  res.writeHead(200, {
    'Content-Type': MIME[ext] || 'application/octet-stream',
    'Cache-Control': isEntry ? 'no-store' : 'public, max-age=3600',
    'X-Content-Type-Options': 'nosniff',
  });
  if (req.method === 'HEAD') { res.end(); return; }
  const stream = createReadStream(filePath);
  stream.on('error', () => { if (!res.headersSent) res.writeHead(500); res.end(); });
  res.on('close', () => stream.destroy());
  stream.pipe(res);
});

server.on('error', err => {
  console.error('[Sparkseed Mobile] 服务错误:', err?.message || err);
  process.exitCode = 1;
});

server.listen(PORT, HOST, () => {
  console.log('\n========================================');
  console.log(' Sparkseed 手机与平板测试服务已启动');
  console.log('========================================');
  console.log(` 本机访问:   http://127.0.0.1:${PORT}/`);
  const lans = lanUrls(PORT);
  for (const item of lans) {
    console.log(` 局域网访问 (${item.name}): ${item.url}`);
  }
  if (!lans.length) {
    console.log(' 提示: 未检测到局域网 IPv4，请确认电脑已连接 Wi-Fi。');
  }
  console.log('\n 手机/iPad 与电脑连接同一 Wi-Fi 后，用浏览器打开上方局域网地址即可测试。');
  console.log(' 按 Ctrl+C 停止服务。\n');
});
