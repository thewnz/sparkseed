import { app, dialog } from 'electron';
import { appendFileSync, mkdirSync, renameSync, statSync } from 'node:fs';
import { dirname, join } from 'node:path';

const MAX_LOG_BYTES = 2 * 1024 * 1024;

function appendLog(filename, label, error) {
  try {
    const file = join(app.getPath('userData'), filename);
    mkdirSync(dirname(file), { recursive: true });
    try {
      if (statSync(file).size > MAX_LOG_BYTES) {
        renameSync(file, file + '.old');
      }
    } catch {}
    const detail = error?.stack || (error instanceof Error ? error.message : String(error));
    appendFileSync(file, `[${new Date().toISOString()}] [${label}] ${detail}\n`);
  } catch {}
}

function logStartupFailure(error) {
  appendLog('startup-error.log', 'startup', error);
  appendLog('runtime.log', 'startup', error);
}

process.on('uncaughtException', error => {
  appendLog('runtime.log', 'uncaughtException', error);
});

process.on('unhandledRejection', reason => {
  appendLog('runtime.log', 'unhandledRejection', reason);
});

try {
  await import('./main.mjs');
} catch (error) {
  logStartupFailure(error);
  try {
    dialog.showErrorBox('Sparkseed 无法启动', '启动失败：' + (error?.message || error));
  } catch {}
  app.quit();
}
