// Desktop / Computer Use tools for Sparkseed Work Mode.
// Inspired by DeepSeek Harness & ZCode computer-use workflows.
// Every mutating input action is strictly gated behind requiresApproval: true
// AND the user-controlled "电脑操控" master toggle.

import { execFile } from 'node:child_process';

const ALLOWED_HOTKEYS = {
  'ctrl+c': '^c',
  'ctrl+v': '^v',
  'ctrl+x': '^x',
  'ctrl+a': '^a',
  'ctrl+z': '^z',
  'ctrl+y': '^y',
  'ctrl+s': '^s',
  'ctrl+f': '^f',
  'ctrl+w': '^w',
  'ctrl+t': '^t',
  'alt+tab': '%{TAB}',
  'alt+f4': '%{F4}',
  'enter': '{ENTER}',
  'esc': '{ESC}',
  'escape': '{ESC}',
  'tab': '{TAB}',
  'backspace': '{BACKSPACE}',
  'delete': '{DELETE}',
  'home': '{HOME}',
  'end': '{END}',
  'pageup': '{PGUP}',
  'pagedown': '{PGDN}',
  'up': '{UP}',
  'down': '{DOWN}',
  'left': '{LEFT}',
  'right': '{RIGHT}',
  'space': ' ',
};

export function clampCoord(value, max = 10000) {
  const num = Number(value);
  if (!Number.isFinite(num) || num < 0 || num > max) {
    throw new Error(`坐标超出合法范围（0–${max}）：${value}`);
  }
  return Math.round(num);
}

export function validateHotkey(combo) {
  const key = String(combo ?? '').trim().toLowerCase().replace(/\s+/g, '');
  if (!Object.hasOwn(ALLOWED_HOTKEYS, key)) {
    throw new Error(`不支持的快捷键：${combo}。支持：${Object.keys(ALLOWED_HOTKEYS).slice(0, 14).join(', ')} 等。`);
  }
  return { key, sendKeys: ALLOWED_HOTKEYS[key] };
}

export function escapePsSingle(text) {
  return String(text ?? '').replaceAll("'", "''");
}

function psUtf8Literal(text) {
  const b64 = Buffer.from(String(text ?? ''), 'utf8').toString('base64');
  return `([Text.Encoding]::UTF8.GetString([Convert]::FromBase64String('${b64}')))`;
}

function runPowerShell(script, signal) {
  if (process.platform !== 'win32') {
    return Promise.reject(new Error('当前电脑操控适配器仅支持 Windows 桌面。'));
  }
  const utf8Script = `[Console]::OutputEncoding = [System.Text.Encoding]::UTF8; $OutputEncoding = [System.Text.Encoding]::UTF8; ${script}`;
  return new Promise((resolvePromise, rejectPromise) => {
    const onAbort = () => { try { child.kill(); } catch {} };
    const child = execFile(
      'powershell.exe',
      ['-NoProfile', '-NonInteractive', '-STA', '-Command', utf8Script],
      { timeout: 15_000, maxBuffer: 2 * 1024 * 1024, windowsHide: true },
      (error, stdout, stderr) => {
        if (signal) signal.removeEventListener('abort', onAbort);
        if (signal?.aborted) return rejectPromise(new Error('桌面操控已中断。'));
        if (error) return rejectPromise(new Error((stderr || error?.message || '执行失败').trim().slice(0, 400)));
        resolvePromise(String(stdout ?? '').trim());
      }
    );
    if (signal) {
      signal.addEventListener('abort', onAbort, { once: true });
    }
  });
}

function assertEnabled(isEnabled) {
  if (typeof isEnabled === 'function' && !isEnabled()) {
    throw new Error('「电脑操控」开关当前处于关闭状态，请先在左侧工作栏开启后再试。');
  }
}

export function createComputerTools({ isEnabled, captureScreen, openExternal } = {}) {
  return [
    {
      name: 'desktop_screen_info',
      description: '读取主屏幕分辨率与鼠标当前坐标（只读）。',
      requiresApproval: false,
      parameters: { type: 'object', properties: {} },
      async execute(_args, { signal } = {}) {
        assertEnabled(isEnabled);
        const out = await runPowerShell(
          `Add-Type -AssemblyName System.Windows.Forms; $s=[System.Windows.Forms.Screen]::PrimaryScreen.Bounds; $p=[System.Windows.Forms.Cursor]::Position; [ordered]@{width=$s.Width;height=$s.Height;cursorX=$p.X;cursorY=$p.Y} | ConvertTo-Json -Compress`,
          signal
        );
        try { return JSON.parse(out); } catch { return out; }
      },
    },
    {
      name: 'desktop_list_windows',
      description: '列出当前桌面所有可见应用窗口标题与进程名（只读）。',
      requiresApproval: false,
      parameters: { type: 'object', properties: {} },
      async execute(_args, { signal } = {}) {
        assertEnabled(isEnabled);
        const out = await runPowerShell(
          `Get-Process | Where-Object { $_.MainWindowHandle -ne 0 -and $_.MainWindowTitle } | Select-Object -First 40 Id,ProcessName,MainWindowTitle | ConvertTo-Json -Compress`,
          signal
        );
        try {
          const parsed = JSON.parse(out || '[]');
          return Array.isArray(parsed) ? parsed : [parsed];
        } catch {
          return out || '[]';
        }
      },
    },
    {
      name: 'desktop_screenshot',
      description: '截取当前主屏幕画面，供分析桌面窗口与 UI 位置（只读）。',
      requiresApproval: false,
      parameters: { type: 'object', properties: {} },
      async execute() {
        assertEnabled(isEnabled);
        if (typeof captureScreen !== 'function') {
          throw new Error('当前环境不支持屏幕截图。');
        }
        return await captureScreen();
      },
    },
    {
      name: 'desktop_focus_window',
      description: '按标题关键词激活并前置指定桌面窗口（需用户确认）。',
      requiresApproval: true,
      parameters: {
        type: 'object',
        properties: { title: { type: 'string', description: '窗口标题关键词' } },
        required: ['title'],
      },
      async preview(args) {
        return { summary: `前置窗口：${args?.title || ''}`, before: null, after: { title: args?.title || '' } };
      },
      async execute(args, { signal } = {}) {
        assertEnabled(isEnabled);
        const kw = String(args?.title ?? '').trim().slice(0, 120);
        if (!kw) throw new Error('请提供窗口标题关键词。');
        const safeKw = psUtf8Literal(kw);
        const out = await runPowerShell(
          `$ws = New-Object -ComObject WScript.Shell; $pat = [System.Management.Automation.WildcardPattern]::Escape(${safeKw}); $p = Get-Process | Where-Object { $_.MainWindowTitle -like "*$pat*" } | Select-Object -First 1; if (-not $p) { throw '未找到匹配窗口' }; $ok = $ws.AppActivate($p.Id); if ($ok) { '已前置：' + $p.MainWindowTitle } else { '未能前置：' + $p.MainWindowTitle }`,
          signal
        );
        return out || `已尝试前置：${kw}`;
      },
    },
    {
      name: 'desktop_click',
      description: '移动鼠标到屏幕坐标 (x, y) 并执行单击、双击或右键点击（需用户确认）。',
      requiresApproval: true,
      parameters: {
        type: 'object',
        properties: {
          x: { type: 'number', description: '屏幕横坐标（像素）' },
          y: { type: 'number', description: '屏幕纵坐标（像素）' },
          button: { type: 'string', enum: ['left', 'right', 'double'], description: '默认 left' },
        },
        required: ['x', 'y'],
      },
      async preview(args) {
        const x = clampCoord(args?.x);
        const y = clampCoord(args?.y);
        const btn = ['right', 'double'].includes(args?.button) ? args.button : 'left';
        const label = btn === 'right' ? '右键点击' : btn === 'double' ? '双击' : '左键单击';
        return { summary: `鼠标${label} (${x}, ${y})`, before: null, after: { x, y, button: btn } };
      },
      async execute(args, { signal } = {}) {
        assertEnabled(isEnabled);
        const x = clampCoord(args?.x);
        const y = clampCoord(args?.y);
        const btn = ['right', 'double'].includes(args?.button) ? args.button : 'left';
        const flagDown = btn === 'right' ? 0x0008 : 0x0002;
        const flagUp = btn === 'right' ? 0x0010 : 0x0004;
        const clickCalls = btn === 'double'
          ? `[WinMouse]::mouse_event(${flagDown},0,0,0,0); [WinMouse]::mouse_event(${flagUp},0,0,0,0); Start-Sleep -Milliseconds 60; [WinMouse]::mouse_event(${flagDown},0,0,0,0); [WinMouse]::mouse_event(${flagUp},0,0,0,0)`
          : `[WinMouse]::mouse_event(${flagDown},0,0,0,0); [WinMouse]::mouse_event(${flagUp},0,0,0,0)`;
        const script = `
Add-Type -MemberDefinition '[DllImport("user32.dll")] public static extern bool SetCursorPos(int X, int Y); [DllImport("user32.dll")] public static extern void mouse_event(int dwFlags, int dx, int dy, int dwData, int dwExtraInfo);' -Name WinMouse -Namespace Win32;
[WinMouse]::SetCursorPos(${x}, ${y}) | Out-Null;
Start-Sleep -Milliseconds 40;
${clickCalls};
"已点击 (${x}, ${y}) [${btn}]"`;
        return await runPowerShell(script, signal);
      },
    },
    {
      name: 'desktop_scroll',
      description: '在当前鼠标位置滚动滚轮（正数向上，负数向下，需用户确认）。',
      requiresApproval: true,
      parameters: {
        type: 'object',
        properties: { delta: { type: 'number', description: '滚动量，如 -360 向下、360 向上' } },
        required: ['delta'],
      },
      async preview(args) {
        const d = Math.max(-2400, Math.min(2400, Math.round(Number(args?.delta) || 0)));
        return { summary: `鼠标滚轮${d >= 0 ? '向上' : '向下'}滚动 ${Math.abs(d)}`, before: null, after: { delta: d } };
      },
      async execute(args, { signal } = {}) {
        assertEnabled(isEnabled);
        const raw = Number(args?.delta);
        if (!Number.isFinite(raw)) throw new Error('滚动量必须是合法数字。');
        const d = Math.max(-2400, Math.min(2400, Math.round(raw)));
        const script = `
Add-Type -MemberDefinition '[DllImport("user32.dll")] public static extern void mouse_event(int dwFlags, int dx, int dy, int dwData, int dwExtraInfo);' -Name WinWheel -Namespace Win32;
[WinWheel]::mouse_event(0x0800, 0, 0, ${d}, 0);
"已滚动 ${d}"`;
        return await runPowerShell(script, signal);
      },
    },
    {
      name: 'desktop_type',
      description: '在当前焦点输入框中输入文本（支持中文 Unicode，通过剪贴板粘贴，需用户确认）。',
      requiresApproval: true,
      parameters: {
        type: 'object',
        properties: { text: { type: 'string', description: '要输入的文本内容' } },
        required: ['text'],
      },
      async preview(args) {
        return { summary: '键盘输入文本', before: null, after: String(args?.text ?? '').slice(0, 600) };
      },
      async execute(args, { signal } = {}) {
        assertEnabled(isEnabled);
        const text = String(args?.text ?? '');
        if (!text) throw new Error('输入内容不能为空。');
        const clipped = text.slice(0, 4000);
        const safe = psUtf8Literal(clipped);
        const script = `Add-Type -AssemblyName System.Windows.Forms; $prev = $null; try { if (Test-Path -LiteralPath Env:TEMP) { $prev = Get-Clipboard -Raw -ErrorAction SilentlyContinue } } catch {}; Set-Clipboard -Value ${safe}; Start-Sleep -Milliseconds 60; [System.Windows.Forms.SendKeys]::SendWait('^v'); Start-Sleep -Milliseconds 120; if ($null -ne $prev) { try { Set-Clipboard -Value $prev } catch {} }`;
        await runPowerShell(script, signal);
        return `已输入 ${clipped.length} 字符`;
      },
    },
    {
      name: 'desktop_hotkey',
      description: '发送允许列表内的组合快捷键（如 ctrl+c / ctrl+s / alt+tab / esc / enter，需用户确认）。',
      requiresApproval: true,
      parameters: {
        type: 'object',
        properties: { combo: { type: 'string', description: '如 ctrl+c、alt+tab、enter、esc' } },
        required: ['combo'],
      },
      async preview(args) {
        const { key } = validateHotkey(args?.combo);
        return { summary: `发送快捷键：${key}`, before: null, after: { combo: key } };
      },
      async execute(args, { signal } = {}) {
        assertEnabled(isEnabled);
        const { key, sendKeys } = validateHotkey(args?.combo);
        const safe = psUtf8Literal(sendKeys);
        const label = psUtf8Literal(`已发送 ${key}`);
        return await runPowerShell(`Add-Type -AssemblyName System.Windows.Forms; [System.Windows.Forms.SendKeys]::SendWait(${safe}); ${label}`, signal);
      },
    },
    {
      name: 'desktop_open_url',
      description: '使用系统默认浏览器打开指定的 HTTPS 网页地址（需用户确认）。',
      requiresApproval: true,
      parameters: {
        type: 'object',
        properties: { url: { type: 'string', description: '完整 https:// 或 http:// 地址' } },
        required: ['url'],
      },
      async preview(args) {
        return { summary: `在默认浏览器中打开链接`, before: null, after: String(args?.url ?? '') };
      },
      async execute(args) {
        assertEnabled(isEnabled);
        let parsed;
        try { parsed = new URL(String(args?.url ?? '').trim()); }
        catch { throw new Error('请填写合法的 HTTP/HTTPS 链接。'); }
        if (!['https:', 'http:'].includes(parsed.protocol) || parsed.username || parsed.password) {
          throw new Error('仅允许打开不含凭据的 HTTP/HTTPS 链接。');
        }
        if (typeof openExternal !== 'function') throw new Error('当前环境不支持打开外部链接。');
        await openExternal(parsed.href);
        return `已打开：${parsed.href}`;
      },
    },
  ];
}
