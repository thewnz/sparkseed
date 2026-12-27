// Adapted from badlogic/pi-mono (pi-coding-agent minimal toolset, MIT).
// Confines all file operations strictly inside the user-selected workspace root.

import { mkdir, readdir, readFile, realpath, stat, writeFile } from 'node:fs/promises';
import { exec, execFile } from 'node:child_process';
import { dirname, isAbsolute, relative, resolve, sep } from 'node:path';

const MAX_READ_BYTES = 200_000;
const MAX_CMD_OUTPUT = 24_000;
const SKIP_DIRS = new Set(['node_modules', '.git', 'dist', 'build', '.next', '__pycache__', '.venv']);

async function walkFiles(dir, rootDir, out = [], maxFiles = 500) {
  if (out.length >= maxFiles) return out;
  let entries = [];
  try { entries = await readdir(dir, { withFileTypes: true }); } catch { return out; }
  for (const entry of entries) {
    if (out.length >= maxFiles) break;
    if (SKIP_DIRS.has(entry.name)) continue;
    if (entry.isSymbolicLink()) continue;
    const full = resolve(dir, entry.name);
    if (entry.isDirectory()) {
      await walkFiles(full, rootDir, out, maxFiles);
    } else if (entry.isFile()) {
      out.push({ full, rel: relative(rootDir, full).replaceAll('\\', '/') });
    }
  }
  return out;
}

export function resolveSafePath(rootDir, target) {
  if (!rootDir || typeof rootDir !== 'string') {
    throw new Error('请先在左侧选择一个工作目录。');
  }
  const base = resolve(rootDir);
  const raw = typeof target === 'string' && target.trim() ? target.trim() : '.';
  if (raw.includes('\0')) {
    throw new Error('安全限制：路径包含非法字符。');
  }
  const full = isAbsolute(raw) ? resolve(raw) : resolve(base, raw);
  const rel = relative(base, full);
  if (rel === '..' || rel.startsWith('..' + sep) || rel.startsWith('../') || isAbsolute(rel)) {
    throw new Error(`安全限制：禁止访问工作目录以外的路径（${raw}）。`);
  }
  return full;
}

/** Resolve symlinks on existing paths (or nearest existing ancestor) to stop symlink escapes. */
export async function resolveRealSafePath(rootDir, target) {
  const full = resolveSafePath(rootDir, target);
  const realBase = await realpath(resolve(rootDir));
  let probe = full;
  const suffix = [];
  while (true) {
    try {
      const realProbe = await realpath(probe);
      const rel = relative(realBase, realProbe);
      if (rel === '..' || rel.startsWith('..' + sep) || rel.startsWith('../') || isAbsolute(rel)) {
        throw new Error(`安全限制：检测到符号链接越界访问（${target}）。`);
      }
      return resolve(realProbe, ...suffix);
    } catch (error) {
      if (error?.message?.includes('符号链接越界')) throw error;
      const parent = dirname(probe);
      if (parent === probe) throw error;
      suffix.unshift(relative(parent, probe));
      probe = parent;
    }
  }
}

function killProcessTree(child) {
  if (!child || !child.pid) return;
  if (process.platform === 'win32') {
    try {
      execFile('taskkill', ['/pid', String(child.pid), '/T', '/F'], { windowsHide: true }, () => {});
      return;
    } catch {}
  }
  try { child.kill(); } catch {}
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
        const dir = await resolveRealSafePath(getCwd(), args?.path || '.');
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
        const full = await resolveRealSafePath(getCwd(), args?.path);
        const info = await stat(full);
        if (info.isDirectory()) throw new Error('目标是目录，请使用 list_dir。');
        if (info.size > 2 * 1024 * 1024) {
          throw new Error(`文件过大（${(info.size / 1024 / 1024).toFixed(1)} MB），为避免占用过多内存已跳过读取。`);
        }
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
        const full = await resolveRealSafePath(getCwd(), args?.path);
        let before = null;
        try { before = (await readFile(full, 'utf8')).slice(0, 600); } catch { before = '（新文件）'; }
        return {
          summary: `写入文件：${args?.path}`,
          before,
          after: String(args?.content ?? '').slice(0, 1200),
        };
      },
      async execute(args) {
        const full = await resolveRealSafePath(getCwd(), args?.path);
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
        const full = await resolveRealSafePath(getCwd(), args?.path);
        const content = await readFile(full, 'utf8');
        const target = String(args?.target ?? '');
        if (!target || !content.includes(target)) {
          throw new Error('文件中未找到完全匹配的 target 片段。');
        }
        return {
          summary: `编辑文件：${args?.path}`,
          before: target.slice(0, 800),
          after: String(args?.replacement ?? '').slice(0, 800),
        };
      },
      async execute(args) {
        const full = await resolveRealSafePath(getCwd(), args?.path);
        const content = await readFile(full, 'utf8');
        const target = String(args?.target ?? '');
        if (!target || !content.includes(target)) {
          throw new Error('文件中未找到完全匹配的 target 片段。');
        }
        const replacement = String(args?.replacement ?? '');
        const next = content.replace(target, () => replacement);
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
        const cwd = await resolveRealSafePath(getCwd(), '.');
        if (!cwd) throw new Error('请先选择工作目录。');
        const command = String(args?.command ?? '').trim();
        if (!command) throw new Error('命令不能为空。');
        return await new Promise((resolvePromise, rejectPromise) => {
          const onAbort = () => killProcessTree(child);
          const child = exec(command, {
            cwd,
            timeout: 45_000,
            maxBuffer: 2 * 1024 * 1024,
            windowsHide: true,
          }, (error, stdout, stderr) => {
            if (signal) signal.removeEventListener('abort', onAbort);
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
            signal.addEventListener('abort', onAbort, { once: true });
          }
        });
      },
    },
    {
      name: 'glob_files',
      description: '在工作目录内按文件名关键词或后缀快速查找文件（忽略 node_modules / .git，只读）。',
      requiresApproval: false,
      parameters: {
        type: 'object',
        properties: { query: { type: 'string', description: '文件名关键词或扩展名，例如 .py、README、config' } },
        required: ['query'],
      },
      async execute(args) {
        const rootDir = await resolveRealSafePath(getCwd(), '.');
        const term = String(args?.query ?? '').trim().toLowerCase();
        const files = await walkFiles(rootDir, rootDir, [], 600);
        return files
          .filter(item => !term || item.rel.toLowerCase().includes(term))
          .slice(0, 80)
          .map(item => item.rel);
      },
    },
    {
      name: 'grep_text',
      description: '在工作目录文本文件中搜索关键词，返回匹配文件、行号与摘要（只读）。',
      requiresApproval: false,
      parameters: {
        type: 'object',
        properties: {
          query: { type: 'string', description: '要查找的文本关键词（区分大小写可选）' },
          caseSensitive: { type: 'boolean', description: '默认 false' },
        },
        required: ['query'],
      },
      async execute(args) {
        const rootDir = await resolveRealSafePath(getCwd(), '.');
        const query = String(args?.query ?? '').trim();
        if (!query) throw new Error('搜索关键词不能为空。');
        const cs = args?.caseSensitive === true;
        const needle = cs ? query : query.toLowerCase();
        const files = await walkFiles(rootDir, rootDir, [], 250);
        const hits = [];
        for (const item of files) {
          if (hits.length >= 60) break;
          if (/\.(png|jpe?g|gif|webp|pdf|zip|sqlite|db|exe|dll|woff2?|mp4|mp3)$/i.test(item.rel)) continue;
          try {
            const info = await stat(item.full);
            if (info.size > 400_000) continue;
            const text = await readFile(item.full, 'utf8');
            const lines = text.split(/\r?\n/);
            for (let i = 0; i < lines.length; i++) {
              const hay = cs ? lines[i] : lines[i].toLowerCase();
              if (hay.includes(needle)) {
                hits.push({ file: item.rel, line: i + 1, text: lines[i].trim().slice(0, 180) });
                if (hits.length >= 60) break;
              }
            }
          } catch {}
        }
        return hits;
      },
    },
    {
      name: 'plan_tasks',
      description: '更新右侧检查器中的结构化执行计划 / 任务清单（只读状态更新）。',
      requiresApproval: false,
      parameters: {
        type: 'object',
        properties: {
          tasks: {
            type: 'array',
            items: {
              type: 'object',
              properties: {
                title: { type: 'string' },
                status: { type: 'string', enum: ['pending', 'in_progress', 'done'] },
              },
              required: ['title', 'status'],
            },
          },
        },
        required: ['tasks'],
      },
      async execute(args) {
        const tasks = (Array.isArray(args?.tasks) ? args.tasks : [])
          .filter(t => t && typeof t.title === 'string' && t.title.trim())
          .slice(0, 16)
          .map(t => ({
            title: t.title.trim().slice(0, 80),
            status: ['pending', 'in_progress', 'done'].includes(t.status) ? t.status : 'pending',
          }));
        return { __plan: tasks, summary: `已更新任务计划（${tasks.filter(t => t.status === 'done').length}/${tasks.length} 完成）` };
      },
    },
  ];
}
