import { spawn } from 'node:child_process';
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { createRequire } from 'node:module';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { BrowserWindow } from 'electron';
import { pathToFileURL } from 'node:url';
import { findTexEngine } from './latex-engine.mjs';
import { blockedTexReason, sanitizePrintHtml } from './latex-guard.mjs';

const require = createRequire(import.meta.url);

export { findTexEngine };

export async function compileTex(source, engine = findTexEngine()) {
  if (!engine || !String(source || '').trim()) return null;
  const blocked = blockedTexReason(source);
  if (blocked) return { engine: '', pdf: null, log: blocked };
  const dir = await mkdtemp(join(tmpdir(), 'sparkseed-tex-'));
  const tex = join(dir, 'manuscript.tex');
  try {
    await writeFile(tex, source, 'utf8');
    const tectonic = /tectonic/i.test(engine);
    const args = tectonic
      ? ['--untrusted', '--outdir', dir, tex]
      : ['-interaction=nonstopmode', '-halt-on-error', '-no-shell-escape', '-output-directory', dir, tex];
    await run(engine, args, dir, 25000);
    if (!tectonic) await run(engine, args, dir, 25000);
    const pdf = await readFile(join(dir, 'manuscript.pdf'));
    return { engine: tectonic ? 'tectonic' : 'xelatex', pdf };
  } catch (error) {
    return { engine: '', pdf: null, log: String(error?.message || error).slice(0, 400) };
  } finally {
    await rm(dir, { recursive: true, force: true }).catch(() => {});
  }
}

export async function printHtmlToPdf(bodyHtml) {
  const dir = await mkdtemp(join(tmpdir(), 'sparkseed-latex-'));
  const file = join(dir, 'manuscript.html');
  const window = new BrowserWindow({
    show: false,
    width: 900,
    height: 1200,
    webPreferences: {
      sandbox: true,
      contextIsolation: true,
      javascript: false,
      webSecurity: true,
      partition: `latex-print-${Date.now()}`,
    },
  });
  try {
    await writeFile(file, wrapPrintHtml(bodyHtml), 'utf8');
    const allowed = pathToFileURL(file).href;
    window.webContents.session.webRequest.onBeforeRequest({ urls: ['<all_urls>'] }, (details, callback) => {
      callback({ cancel: details.url !== allowed && !details.url.startsWith('data:') });
    });
    window.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));
    await window.loadFile(file);
    await new Promise(resolve => setTimeout(resolve, 180));
    const pdf = await window.webContents.printToPDF({
      printBackground: true,
      pageSize: 'A4',
      margins: { marginType: 'none' },
    });
    return pdf;
  } finally {
    if (!window.isDestroyed()) window.destroy();
    await rm(dir, { recursive: true, force: true }).catch(() => {});
  }
}

function wrapPrintHtml(bodyHtml) {
  return `<!doctype html>
<html lang="zh-CN">
<head>
<meta charset="utf-8">
<style>
${katexCss()}
@page { size: A4; margin: 18mm 17mm; }
html, body { margin: 0; background: #fff; color: #1c2430; }
body { font-family: "Noto Serif SC", "Source Han Serif SC", "Songti SC", "SimSun", serif; font-size: 12.5px; line-height: 1.75; }
article { max-width: 42em; margin: 0 auto; }
h1 { font-size: 22px; text-align: center; margin: 0 0 8px; }
h2 { font-size: 16px; margin: 1.2em 0 0.4em; }
h3 { font-size: 14px; margin: 1em 0 0.35em; }
p { margin: 0.45em 0; }
.latex-author { text-align: center; color: #445; }
.latex-abstract { margin: 12px 0 16px; padding: 8px 0; }
.latex-cite { color: #1d4f7a; }
.latex-figure { margin: 12px 0; padding: 18px; border: 1px solid #d5dde6; text-align: center; color: #5c6b7a; }
.latex-bibliography { margin-top: 18px; }
.katex-display { margin: 0.8em 0; }
</style>
</head>
<body><article>${sanitizePrintHtml(bodyHtml)}</article></body>
</html>`;
}

let cachedCss = '';
function katexCss() {
  if (cachedCss) return cachedCss;
  const root = join(require.resolve('katex/package.json'), '..', 'dist');
  let css = require('node:fs').readFileSync(join(root, 'katex.min.css'), 'utf8');
  css = css.replace(/url\((['"]?)fonts\/([^)'"]+)\1\)/g, (_, _quote, file) => {
    const bytes = require('node:fs').readFileSync(join(root, 'fonts', file));
    const mime = file.endsWith('.woff2') ? 'font/woff2' : file.endsWith('.woff') ? 'font/woff' : 'font/ttf';
    return `url(data:${mime};base64,${bytes.toString('base64')})`;
  });
  cachedCss = css;
  return cachedCss;
}

function run(command, args, cwd, timeout) {
  return new Promise((resolve, reject) => {
    const child = spawn(command, args, {
      cwd,
      windowsHide: true,
      env: { ...process.env, openout_any: 'p', shell_escape: 'f' },
    });
    let log = '';
    const timer = setTimeout(() => {
      child.kill();
      reject(new Error('编译超时。'));
    }, timeout);
    child.stdout?.on('data', chunk => { log += chunk; });
    child.stderr?.on('data', chunk => { log += chunk; });
    child.on('error', error => {
      clearTimeout(timer);
      reject(error);
    });
    child.on('close', code => {
      clearTimeout(timer);
      if (code === 0) resolve(log);
      else reject(new Error(log.slice(-400) || `编译失败（${code}）。`));
    });
  });
}
