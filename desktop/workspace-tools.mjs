// Adapted from badlogic/pi-mono (pi-coding-agent minimal toolset, MIT).
// Confines all file operations strictly inside the user-selected workspace root.

import { exec } from 'node:child_process';
import { mkdir, readdir, readFile, stat, writeFile } from 'node:fs/promises';
import { isAbsolute, relative, resolve } from 'node:path';

const MAX_READ_BYTES = 200_000;
const MAX_CMD_OUTPUT = 24_000;

export function resolveSafePath(rootDir, target) {
  if (!rootDir || typeof rootDir !== 'string') {
    throw new Error('请先在左侧选择一个工作目录。');
  }
  const base = resolve(rootDir);
  const raw = typeof target === 'string' && target.trim() ? target.trim() : '.';
  const full = isAbsolute(raw) ? resolve(raw) : resolve(base, raw);
  const rel = relative(base, full);
  if (rel.startsWith('..') || isAbsolute(rel)) {
    throw new Error(`安全限制：禁止访问工作目录以外的路径（${raw}）。`);
  }
  return full;
}

export function createWorkspaceTools(getCwd) {
  return [
    {
      name: 'list_dir',
      description: '列出工作目录（或子目录）下的文件与文件夹。',
      requiresApproval: false,
      parameters: {
        type: 'object',
        properties: { path: { type: 'string', description: '相对路径，默认为 .' } },
      },
      async execute(args) {
        const dir = resolveSafePath(getCwd(), args?.path || '.');
        const entries = await readdir(dir, { withFileTypes: true });
        return entries
          .filter(entry => entry.name !== 'node_modules' && entry.name !== '.git')
          .slice(0, 120)
          .map(entry => ({ name: entry.name, type: entry.isDirectory() ? 'dir' : 'file' }));
      },
    },
    {
      name: 'read_file',
      description: '读取工作目录内的文本文件内容。',
      requiresApproval: false,
      parameters: {
        type: 'object',
        properties: { path: { type: 'string', description: '相对文件路径' } },
        required: ['path'],
      },
      async execute(args) {
        const full = resolveSafePath(getCwd(), args?.path);
        const info = await stat(full);
        if (info.isDirectory()) throw new Error('目标是目录，请使用 list_dir。');
        const text = await readFile(full, 'utf8');
        return text.length > MAX_READ_BYTES
          ? text.slice(0, MAX_READ_BYTES) + `\n...（已截断，原长 ${text.length} 字符）`
          : text;
      },
    },
    {
      name: 'write_file',
      description: '创建或覆盖写入工作目录内的文件（执行前需用户确认）。',
      requiresApproval: true,
      parameters: {
        type: 'object',
        properties: {
          path: { type: 'string', description: '相对文件路径' },
          content: { type: 'string', description: '完整文件内容' },
        },
        required: ['path', 'content'],
      },
      async preview(args) {
        const full = resolveSafePath(getCwd(), args?.path);
        let before = null;
        try { before = (await readFile(full, 'utf8')).slice(0, 600); } catch { before = '（新文件）'; }
        return {
          summary: `写入文件：${args?.path}`,
          before,
          after: String(args?.content ?? '').slice(0, 1200),
        };
      },
      async execute(args) {
        const full = resolveSafePath(getCwd(), args?.path);
        await mkdir(resolve(full, '..'), { recursive: true });
        await writeFile(full, String(args?.content ?? ''), 'utf8');
        return `已写入 ${args?.path}（${String(args?.content ?? '').length} 字符）`;
      },
    },
    {
      name: 'edit_file',
      description: '精确替换工作目录内文件的指定文本片段（执行前需用户确认）。',
      requiresApproval: true,
      parameters: {
        type: 'object',
        properties: {
          path: { type: 'string', description: '相对文件路径' },
          target: { type: 'string', description: '需要替换的原文本' },
          replacement: { type: 'string', description: '替换后的新文本' },
        },
        required: ['path', 'target', 'replacement'],
      },
      async preview(args) {
        return {
          summary: `编辑文件：${args?.path}`,
          before: String(args?.target ?? '').slice(0, 800),
          after: String(args?.replacement ?? '').slice(0, 800),
        };
      },
      async execute(args) {
        const full = resolveSafePath(getCwd(), args?.path);
        const content = await readFile(full, 'utf8');
        const target = String(args?.target ?? '');
        if (!target || !content.includes(target)) {
          throw new Error('文件中未找到完全匹配的 target 片段。');
        }
        const next = content.replace(target, String(args?.replacement ?? ''));
        await writeFile(full, next, 'utf8');
        return `已更新 ${args?.path}`;
      },
    },
    {
      name: 'run_command',
      description: '在工作目录下运行 shell 命令（执行前需用户确认）。',
      requiresApproval: true,
      parameters: {
        type: 'object',
        properties: { command: { type: 'string', description: '要执行的命令' } },
        required: ['command'],
      },
      async preview(args) {
        return {
          summary: `执行命令`,
          before: getCwd(),
          after: String(args?.command ?? ''),
        };
      },
      async execute(args, { signal } = {}) {
        const cwd = getCwd();
        if (!cwd) throw new Error('请先选择工作目录。');
        const command = String(args?.command ?? '').trim();
        if (!command) throw new Error('命令不能为空。');
        return await new Promise((resolvePromise, rejectPromise) => {
          const child = exec(command, {
            cwd,
            timeout: 45_000,
            maxBuffer: 2 * 1024 * 1024,
            windowsHide: true,
          }, (error, stdout, stderr) => {
            const combined = [stdout, stderr].filter(Boolean).join('\n').slice(0, MAX_CMD_OUTPUT);
            if (error && !signal?.aborted) {
              resolvePromise(`退出码 ${error.code ?? 'err'}\n${combined || error.message}`);
            } else if (signal?.aborted) {
              rejectPromise(new Error('命令已中断。'));
            } else {
              resolvePromise(combined || '（命令执行完成，无输出）');
            }
          });
          if (signal) {
            const onAbort = () => { try { child.kill(); } catch {} };
            signal.addEventListener('abort', onAbort, { once: true });
          }
        });
      },
    },
  ];
}
