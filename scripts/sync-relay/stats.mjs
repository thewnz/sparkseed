// Anonymous usage counters. Stores counts per random install id; no content and no account link.
import { existsSync, readFileSync, renameSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

export const METRICS = [
  'launches', 'ideas', 'notes', 'papers', 'translatedPapers', 'translations',
  'searches', 'questions', 'agent', 'studio', 'latex', 'lanSyncs',
];
export const PLATFORMS = ['windows', 'macos', 'linux', 'android', 'ios', 'web'];
const ID = /^[a-f0-9]{32}$/;
const VERSION = /^\d{1,3}\.\d{1,3}\.\d{1,3}$/;
const DAY = 24 * 60 * 60_000;
const dayOf = ms => new Date(ms + 8 * 3600_000).toISOString().slice(0, 10);
const PER_REPORT = 500;
const PER_DAY = 5000;

export function createStatsStore({ stateDir, hash, now = () => Date.now(), maxInstalls = 200_000, keepDays = 400, idleDays = 400 }) {
  const file = join(stateDir, 'stats.json');
  const saved = existsSync(file) ? JSON.parse(readFileSync(file, 'utf8')) : {};
  const data = {
    since: saved.since || '',
    installsEver: saved.installsEver || 0,
    totals: saved.totals || {},
    days: saved.days || {},
    installs: saved.installs || {},
  };
  let count = Object.keys(data.installs).length;
  let dirty = false;

  const dayRow = day => (data.days[day] ||= { active: 0, fresh: 0, metrics: {} });

  function flush() {
    if (!dirty) return;
    dirty = false;
    const tmp = `${file}.tmp`;
    try {
      writeFileSync(tmp, JSON.stringify({ version: 1, ...data }), { mode: 0o600 });
      renameSync(tmp, file);
    } catch (err) { dirty = true; throw err; }
  }

  function sweep() {
    const t = now();
    const dayCut = dayOf(t - keepDays * DAY);
    for (const day of Object.keys(data.days)) if (day < dayCut) { delete data.days[day]; dirty = true; }
    const idleCut = dayOf(t - idleDays * DAY);
    for (const [id, row] of Object.entries(data.installs)) if (row.l < idleCut) { delete data.installs[id]; count -= 1; dirty = true; }
  }

  return {
    known: id => ID.test(String(id || '')) && Object.hasOwn(data.installs, hash(id)),
    /** Returns false when the report is malformed. */
    record(body) {
      const id = String(body?.id || '');
      const seq = Number(body?.seq);
      if (!ID.test(id) || !Number.isSafeInteger(seq) || seq < 1) return false;
      const key = hash(id);
      const day = dayOf(now());
      let row = data.installs[key];
      if (!row) {
        if (count >= maxInstalls) return false;
        row = data.installs[key] = { f: day, l: '', s: 0, n: 0 };
        count += 1;
        data.installsEver += 1;
        data.since ||= day;
        dayRow(day).fresh += 1;
      }
      row.p = PLATFORMS.includes(body.platform) ? body.platform : 'web';
      row.v = VERSION.test(String(body.version || '')) ? body.version : '';
      const today = dayRow(day);
      if (row.l !== day) { row.l = day; row.n = 0; today.active += 1; }
      dirty = true;
      // A retried report carries the same sequence and is counted once.
      if (seq <= row.s) return true;
      row.s = seq;
      const metrics = body.metrics && typeof body.metrics === 'object' ? body.metrics : {};
      for (const name of METRICS) {
        const n = Math.min(PER_REPORT, Math.floor(Number(metrics[name]) || 0), PER_DAY - row.n);
        if (!(n > 0)) continue;
        row.n += n;
        today.metrics[name] = (today.metrics[name] || 0) + n;
        data.totals[name] = (data.totals[name] || 0) + n;
      }
      return true;
    },
    forget(id) {
      if (!ID.test(String(id || ''))) return false;
      const key = hash(id);
      if (data.installs[key]) { delete data.installs[key]; count -= 1; dirty = true; }
      return true;
    },
    report(range = 30) {
      const t = now();
      const span = Math.min(Math.max(1, Math.floor(range) || 30), keepDays);
      const days = [];
      for (let i = span - 1; i >= 0; i--) {
        const day = dayOf(t - i * DAY);
        const row = data.days[day];
        days.push({ day, active: row?.active || 0, fresh: row?.fresh || 0, metrics: { ...(row?.metrics || {}) } });
      }
      const today = dayOf(t);
      const week = dayOf(t - 6 * DAY);
      const month = dayOf(t - 29 * DAY);
      const active = { day: 0, week: 0, month: 0 };
      const platforms = {};
      const versions = {};
      for (const row of Object.values(data.installs)) {
        if (row.l === today) active.day += 1;
        if (row.l >= week) active.week += 1;
        if (row.l >= month) {
          active.month += 1;
          platforms[row.p] = (platforms[row.p] || 0) + 1;
          const v = row.v || '未知';
          versions[v] = (versions[v] || 0) + 1;
        }
      }
      const totals = Object.fromEntries(METRICS.map(m => [m, data.totals[m] || 0]));
      return { since: data.since, installs: data.installsEver, active, totals, days, platforms, versions };
    },
    flush,
    sweep,
  };
}
