import { spawn } from 'node:child_process';
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { createRequire } from 'node:module';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { BrowserWindow, session as electronSession } from 'electron';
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

const PRINT_PARTITION = 'latex-print';
const MAX_TEX_LOG_CHARS = 128 * 1024;
const activePrintUrls = new Set();
let printGuardInstalled = false;

function ensurePrintSessionGuard() {
  if (printGuardInstalled) return;
  printGuardInstalled = true;
  const sess = electronSession.fromPartition(PRINT_PARTITION);
  sess.webRequest.onBeforeRequest({ urls: ['<all_urls>'] }, (details, callback) => {
    callback({ cancel: !activePrintUrls.has(details.url) && !details.url.startsWith('data:') });
  });
}

export async function printHtmlToPdf(bodyHtml) {
  const dir = await mkdtemp(join(tmpdir(), 'sparkseed-latex-'));
  const file = join(dir, 'manuscript.html');
  const allowed = pathToFileURL(file).href;
  ensurePrintSessionGuard();
  activePrintUrls.add(allowed);
  const window = new BrowserWindow({
    show: false,
    width: 900,
    height: 1200,
    webPreferences: {
      sandbox: true,
      contextIsolation: true,
      nodeIntegration: false,
      javascript: false,
      webSecurity: true,
      partition: PRINT_PARTITION,
    },
  });
  try {
    await writeFile(file, wrapPrintHtml(bodyHtml), 'utf8');
    window.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));
    window.webContents.on('will-navigate', event => event.preventDefault());
    await window.loadFile(file);
    await new Promise(resolve => setTimeout(resolve, 180));
    const pdf = await window.webContents.printToPDF({
      printBackground: true,
      pageSize: 'A4',
      margins: { marginType: 'none' },
    });
    return pdf;
  } finally {
    activePrintUrls.delete(allowed);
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

/* Authentic template-specific PDF layouts */
.latex-layout-ieee {
  column-count: 2;
  column-gap: 20px;
  font-family: "Times New Roman", "Noto Serif SC", "Songti SC", serif;
  font-size: 10.5px;
  line-height: 1.5;
  text-align: justify;
}
.latex-layout-ieee h1 {
  column-span: all;
  font-size: 21px;
  font-weight: 700;
  margin: 0 0 6px;
}
.latex-layout-ieee .latex-author {
  column-span: all;
  font-size: 11px;
  margin: 0 0 14px;
  padding-bottom: 10px;
  border-bottom: 1px solid #d8dee6;
}
.latex-layout-ieee .latex-abstract {
  font-style: italic;
  font-size: 10px;
  margin: 0 0 10px;
  padding: 0;
}
.latex-layout-ieee h2 {
  font-size: 11px;
  text-align: center;
  text-transform: uppercase;
  letter-spacing: 0.06em;
  margin: 12px 0 6px;
}
.latex-layout-ieee h3 { font-size: 10.5px; font-style: italic; margin: 8px 0 4px; }

.latex-layout-ml {
  font-family: "Times New Roman", "Noto Serif SC", Georgia, serif;
  font-size: 11.5px;
  line-height: 1.62;
}
.latex-layout-ml h1 {
  font-size: 19px;
  font-weight: 700;
  padding: 12px 0;
  border-top: 3px solid #181a1f;
  border-bottom: 1px solid #181a1f;
  margin-bottom: 10px;
}
.latex-layout-ml .latex-abstract {
  margin: 14px 24px 18px;
  padding: 10px 14px;
  background: #f7f8fa;
  border-left: 2px solid #181a1f;
  font-size: 11px;
}
.latex-layout-ml h2 { font-size: 14px; font-weight: 700; margin: 16px 0 6px; }

.latex-layout-thesis {
  font-family: "Noto Serif SC", "Songti SC", "SimSun", serif;
  font-size: 13px;
  line-height: 1.9;
}
.latex-layout-thesis h1 {
  font-size: 24px;
  letter-spacing: 0.08em;
  padding-bottom: 10px;
  border-bottom: 1.5px solid #222;
}
.latex-layout-thesis h2 {
  font-size: 16.5px;
  text-align: center;
  margin: 22px 0 10px;
  letter-spacing: 0.06em;
}
.latex-layout-thesis p:not(.latex-author) {
  text-indent: 2em;
}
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
    const texEnv = { ...process.env, openout_any: 'p', openin_any: 'p', shell_escape: 'f' };
    for (const key of ['TEXINPUTS', 'BIBINPUTS', 'LUAINPUTS', 'MFINPUTS', 'TEXMFHOME']) delete texEnv[key];
    const child = spawn(command, args, {
      cwd,
      windowsHide: true,
      env: texEnv,
    });
    let log = '';
    const appendLog = chunk => {
      log += String(chunk);
      if (log.length > MAX_TEX_LOG_CHARS) {
        log = log.slice(-MAX_TEX_LOG_CHARS);
      }
    };
    const timer = setTimeout(() => {
      try {
        if (process.platform === 'win32' && child.pid) {
          const killer = spawn('taskkill', ['/pid', String(child.pid), '/T', '/F'], { windowsHide: true, stdio: 'ignore' });
          killer.on('error', () => {});
        } else {
          child.kill('SIGKILL');
        }
      } catch {
        try { child.kill(); } catch {}
      }
      reject(new Error('编译超时。'));
    }, timeout);
    child.stdout?.on('data', appendLog);
    child.stderr?.on('data', appendLog);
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
