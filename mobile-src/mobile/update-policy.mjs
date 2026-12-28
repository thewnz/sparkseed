export const UPDATE_CHECK_INTERVAL_MS = 30 * 60_000;
export const UPDATE_RESUME_GAP_MS = 10 * 60_000;
export const POSTPONE_MS = 24 * 60 * 60_000;
export const REQUIRED_POSTPONE_MS = 60 * 60_000;
export const PUSH_LEVELS = Object.freeze(['pushed', 'required']);

const VERSION = /^\d{1,8}\.\d{1,8}\.\d{1,8}$/;

function compare(a, b) {
  const pa = a.split('.').map(Number);
  const pb = b.split('.').map(Number);
  for (let i = 0; i < 3; i++) if (pa[i] !== pb[i]) return pa[i] > pb[i] ? 1 : -1;
  return 0;
}

const cleanText = (value, max) => (typeof value === 'string' ? value.replace(/[\u0000-\u0008\u000b-\u001f]/g, '').trim().slice(0, max) : '');

/**
 * Reads the optional `push` block of updates.json:
 * { level: 'pushed' | 'required', message, id, minVersion, platforms: ['desktop', 'mobile'] }
 */
export function parseUpdatePush(raw, { current = '', latest = '', platform = 'desktop' } = {}) {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null;
  if (!PUSH_LEVELS.includes(raw.level)) return null;
  if (Array.isArray(raw.platforms) && raw.platforms.length && !raw.platforms.includes(platform)) return null;
  let level = raw.level;
  if (level === 'required' && typeof raw.minVersion === 'string' && VERSION.test(raw.minVersion) && VERSION.test(current)
    && compare(current, raw.minVersion) >= 0) {
    level = 'pushed';
  }
  const id = cleanText(raw.id, 64).replace(/[^\w.:-]/g, '') || `${latest}:${raw.level}`;
  return { level, message: cleanText(raw.message, 400), id };
}

/** Fallback channel: `<!-- sparkseed-push: required | message -->` inside GitHub release notes. */
export function parseReleaseBodyPush(body) {
  const text = typeof body === 'string' ? body : '';
  const match = text.match(/<!--\s*sparkseed-push:\s*(pushed|required)\s*(?:\|([\s\S]*?))?-->/i);
  if (!match) return { push: null, notes: text };
  return {
    push: { level: match[1].toLowerCase(), message: cleanText(match[2] || '', 400) },
    notes: text.replace(match[0], '').trim(),
  };
}

export const updateKey = release => (release?.latest ? `${release.latest}@${release.push?.id || 'release'}` : '');
export const isRequiredUpdate = release => release?.push?.level === 'required';

export function normalizeUpdatePrefs(raw) {
  const value = raw && typeof raw === 'object' ? raw : {};
  return {
    skipped: typeof value.skipped === 'string' ? value.skipped.slice(0, 120) : '',
    postponedKey: typeof value.postponedKey === 'string' ? value.postponedKey.slice(0, 120) : '',
    postponedUntil: Number.isFinite(value.postponedUntil) ? value.postponedUntil : 0,
    notified: typeof value.notified === 'string' ? value.notified.slice(0, 120) : '',
  };
}

export function shouldPromptUpdate(release, prefs, now = Date.now()) {
  if (!release?.available || !release.latest) return false;
  const p = normalizeUpdatePrefs(prefs);
  const key = updateKey(release);
  if (!isRequiredUpdate(release) && p.skipped === key) return false;
  if (p.postponedKey === key && now < p.postponedUntil) return false;
  return true;
}

export function applyUpdateDecision(prefs, release, action, now = Date.now()) {
  const p = normalizeUpdatePrefs(prefs);
  const key = updateKey(release);
  if (action === 'reset') return { ...p, skipped: '', postponedKey: '', postponedUntil: 0 };
  if (!key) return p;
  if (action === 'postpone') {
    return { ...p, postponedKey: key, postponedUntil: now + (isRequiredUpdate(release) ? REQUIRED_POSTPONE_MS : POSTPONE_MS) };
  }
  if (action === 'skip') {
    if (isRequiredUpdate(release)) throw new Error('这是必须安装的更新，不能跳过。可以稍后再提醒。');
    return { ...p, skipped: key, postponedKey: '', postponedUntil: 0 };
  }
  throw new Error('不支持的更新操作。');
}

export function updatePromptTitle(release) {
  if (isRequiredUpdate(release)) return `请更新到 Sparkseed v${release.latest}`;
  if (release?.push) return `Sparkseed v${release.latest} 更新提醒`;
  return `Sparkseed v${release?.latest || ''} 可以更新了`;
}

export function createUpdateScheduler({ check, intervalMs = UPDATE_CHECK_INTERVAL_MS, initialDelayMs = 8_000, resumeGapMs = UPDATE_RESUME_GAP_MS, now = Date.now }) {
  let timer = null;
  let running = false;
  let stopped = true;
  let lastRun = 0;
  let pending = false;

  const schedule = delay => {
    clearTimeout(timer);
    if (stopped) return;
    timer = setTimeout(() => { void run(); }, delay);
    timer.unref?.();
  };

  async function run() {
    if (stopped || running) return;
    running = true;
    lastRun = now();
    try { await check(); } catch { /* retry on the next tick */ } finally {
      running = false;
      const again = pending;
      pending = false;
      schedule(again ? 0 : intervalMs);
    }
  }

  return {
    start() { stopped = false; schedule(initialDelayMs); },
    stop() { stopped = true; pending = false; clearTimeout(timer); timer = null; },
    notify() {
      if (stopped) return;
      if (running) { pending = true; return; }
      clearTimeout(timer);
      void run();
    },
    resume() { if (!stopped && !running && now() - lastRun >= resumeGapMs) void run(); },
    runNow: run,
  };
}
