import { execFile } from 'node:child_process';
import { createInterface } from 'node:readline';

function waitForExit(child, escalateMs = 1500, giveUpMs = 3000) {
  if (child.exitCode !== null || child.signalCode !== null) return Promise.resolve();
  return new Promise(resolve => {
    let settled = false;
    const finish = () => {
      if (settled) return;
      settled = true;
      clearTimeout(escalateTimer);
      clearTimeout(giveUpTimer);
      child.off('close', finish);
      child.off('exit', finish);
      child.off('error', finish);
      resolve();
    };
    const escalateTimer = setTimeout(() => {
      if (settled) return;
      try {
        if (process.platform === 'win32' && child.pid) {
          execFile('taskkill', ['/T', '/F', '/PID', String(child.pid)], { windowsHide: true }, () => {});
        } else {
          child.kill('SIGKILL');
        }
      } catch {}
    }, escalateMs);
    const giveUpTimer = setTimeout(finish, giveUpMs);
    child.once('close', finish);
    child.once('exit', finish);
    child.once('error', finish);
  });
}

// CLI protocols use one JSON object per line. Server-initiated requests never
// inherit the desktop's filesystem, terminal or approval capabilities.
export async function withCliRpc(child, signal, { envelope = {}, failure, permission }, work) {
  let nextId = 0;
  let stderr = '';
  let onEvent = () => {};
  let abortMessage;
  let abortTimer;
  let terminal;
  let closing = false;
  let exited = false;
  const pending = new Map();
  const lines = createInterface({ input: child.stdout });
  const markExited = () => { exited = true; };
  child.once('close', markExited);
  child.once('exit', markExited);
  child.once('error', markExited);
  function terminate() {
    try { child.kill(); } catch {}
    try { child.stdin?.destroy(); } catch {}
    try { child.stdout?.destroy(); } catch {}
    try { child.stderr?.destroy(); } catch {}
  }
  const send = message => {
    try {
      if (child.stdin && !child.stdin.destroyed && !child.stdin.writableEnded) {
        child.stdin.write(JSON.stringify({ ...envelope, ...message }) + '\n');
      }
    } catch {}
  };
  function fail(error) {
    terminal ??= error;
    for (const call of pending.values()) call.reject(terminal);
    pending.clear();
  }
  function abort() {
    if (abortMessage) {
      send(abortMessage);
      abortTimer = setTimeout(terminate, 400);
    } else terminate();
    fail(signal.reason);
  }
  signal.addEventListener('abort', abort, { once: true });
  child.stdout?.on('error', () => {});
  child.stderr?.on('error', () => {});
  lines.on('error', () => {});
  child.stderr?.setEncoding('utf8').on('data', chunk => { stderr = (stderr + chunk).slice(-8000); });
  child.stdin?.on('error', error => { if (!closing) fail(signal.aborted ? signal.reason : failure(error.message)); });
  child.once('error', error => fail(failure(error.message)));
  child.once('close', () => { if (!closing) fail(signal.aborted ? signal.reason : failure(stderr)); });
  lines.on('line', line => {
    if (signal.aborted || terminal) return;
    let message;
    try { message = JSON.parse(line); } catch { return; }
    if (message?.method && message.id != null) {
      send({ id: message.id, ...(permission?.(message) ||
        { error: { code: -32601, message: 'Operation unavailable' } }) });
    } else if (message?.method) {
      try { onEvent(message); } catch (error) { fail(error); }
    } else if (pending.has(message?.id)) {
      const call = pending.get(message.id);
      pending.delete(message.id);
      if (message.error) call.reject(failure(message.error.message));
      else call.resolve(message.result);
    }
  });
  const reject = () => {
    signal.throwIfAborted();
    if (terminal) throw terminal;
  };
  const rpc = {
    async call(method, params) {
      reject();
      const id = ++nextId;
      return new Promise((resolve, reject) => {
        pending.set(id, { resolve, reject });
        send({ id, method, params });
      });
    },
    notify(method, params) { reject(); send({ method, params }); },
    events(callback) { onEvent = callback; },
    cancelWith(method, params) { abortMessage = { method, params }; },
    async wait(completion) {
      reject();
      const id = Symbol();
      const ended = new Promise((_, reject) => pending.set(id, { reject }));
      try { return await Promise.race([completion, ended]); }
      finally { pending.delete(id); }
    },
  };
  try {
    reject();
    return await work(rpc);
  } finally {
    closing = true;
    signal.removeEventListener('abort', abort);
    try { lines.close(); } catch {}
    if (!abortTimer) terminate();
    if (!exited) await waitForExit(child);
    clearTimeout(abortTimer);
  }
}
