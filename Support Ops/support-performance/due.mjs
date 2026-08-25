/**
 * Catch-up scheduler for Sunday 07:00 America/Chicago support performance.
 *
 *   node due.mjs           # JSON status; exit 10 if due
 *   node due.mjs stamp     # mark this period as pulled
 *   node due.mjs --hook    # Cursor sessionStart hook JSON
 */
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import { TZ, addDaysYmd, zonedParts } from './lib/week.mjs';

const ROOT = path.dirname(fileURLToPath(import.meta.url));
const SCHEDULE_PATH = path.join(ROOT, 'data', 'schedule.json');
const LAST_RUN_PATH = path.join(ROOT, 'data', 'output', 'last_run.json');

const WEEKDAY_NAME_TO_JS = {
  sunday: 0,
  monday: 1,
  tuesday: 2,
  wednesday: 3,
  thursday: 4,
  friday: 5,
  saturday: 6,
};

const JS_TO_SHORT = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];

function loadSchedule() {
  if (!fs.existsSync(SCHEDULE_PATH)) {
    return {
      enabled: true,
      weekday: 'Sunday',
      time: '07:00',
      timezone: TZ,
      catch_up: true,
    };
  }
  return JSON.parse(fs.readFileSync(SCHEDULE_PATH, 'utf8'));
}

function loadLastRun() {
  if (!fs.existsSync(LAST_RUN_PATH)) return null;
  try {
    return JSON.parse(fs.readFileSync(LAST_RUN_PATH, 'utf8').replace(/^\uFEFF/, ''));
  } catch {
    return null;
  }
}

function parseHhmm(value) {
  const parts = String(value || '07:00').trim().split(':');
  return { hour: Number(parts[0]), minute: Number(parts[1] || 0) };
}

function tuple(p, hour, minute) {
  return p.year * 1e8 + p.month * 1e6 + p.day * 1e4 + hour * 100 + minute;
}

function currentPeriodInstant(now, weekday, at, tz) {
  const local = zonedParts(now, tz);
  for (let i = 0; i < 8; i++) {
    const ymd = addDaysYmd(local.isoDate, -i);
    const [y, m, d] = ymd.split('-').map(Number);
    const noon = new Date(Date.UTC(y, m - 1, d, 18));
    const p = zonedParts(noon, tz);
    if (p.weekday !== weekday) continue;
    if (tuple(p, at.hour, at.minute) <= tuple(local, local.hour, local.minute)) {
      return { ...p, hour: at.hour, minute: at.minute };
    }
  }
  return null;
}

export function status(now = new Date()) {
  const sched = loadSchedule();
  const tz = String(sched.timezone || TZ);
  const enabled = sched.enabled !== false;
  const catchUp = sched.catch_up !== false;
  const weekdayName = String(sched.weekday || 'Sunday');
  const weekday = WEEKDAY_NAME_TO_JS[weekdayName.trim().toLowerCase()] ?? 0;
  const at = parseHhmm(sched.time);
  const instant = currentPeriodInstant(now, weekday, at, tz);
  const last = loadLastRun();
  const period = instant?.isoDate ?? null;
  const lastPeriod = last?.period;
  const due = Boolean(enabled && catchUp && period && lastPeriod !== period);
  const hhmm = `${String(at.hour).padStart(2, '0')}:${String(at.minute).padStart(2, '0')}`;
  let nextPeriodAt = null;
  if (instant) {
    const nextYmd = addDaysYmd(instant.isoDate, 7);
    nextPeriodAt = `${nextYmd}T${hhmm}:00`;
  }
  const localNow = zonedParts(now, tz);
  return {
    due,
    enabled,
    catch_up: catchUp,
    period,
    scheduled_weekday: weekdayName,
    scheduled_time: hhmm,
    timezone: tz,
    now: now.toISOString(),
    now_local: `${localNow.isoDate} ${String(localNow.hour).padStart(2, '0')}:${String(localNow.minute).padStart(2, '0')} ${JS_TO_SHORT[localNow.weekday]}`,
    current_period_at: instant ? `${instant.isoDate}T${hhmm}:00` : null,
    next_period_at: nextPeriodAt,
    last_run: last,
  };
}

export function stamp(now = new Date(), extra = {}) {
  const st = status(now);
  fs.mkdirSync(path.dirname(LAST_RUN_PATH), { recursive: true });
  const payload = {
    period: st.period,
    ran_at: now.toISOString(),
    ...extra,
  };
  fs.writeFileSync(LAST_RUN_PATH, `${JSON.stringify(payload, null, 2)}\n`, 'utf8');
  return { ...st, last_run: payload, due: false, stamped: true };
}

export function sessionStartPayload() {
  const st = status();
  if (!st.due) return {};
  return {
    additional_context:
      `SUPPORT PERFORMANCE IS DUE (Sunday ${st.scheduled_time} ${st.timezone}, period ${st.period}). ` +
      `Pull Intercom inbound answer rate and CSAT into pipeline-tracker data/elt-overrides.json ` +
      `BEFORE building the weekly sales pack so Support Answer % and Customer Sentiment are not em dashes. ` +
      `cd "Support Ops/support-performance" && node pull.mjs && node due.mjs stamp. ` +
      `Do not stamp if the Intercom pull failed.`,
  };
}

const isMain = process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);
if (isMain) {
  const args = process.argv.slice(2);
  if (args[0] === '-h' || args[0] === '--help') {
    console.log('due.mjs | due.mjs stamp | due.mjs --hook');
    process.exit(0);
  }
  if (args[0] === '--hook') {
    process.stdout.write(`${JSON.stringify(sessionStartPayload())}\n`);
    process.exit(0);
  }
  if (args[0] === 'stamp') {
    console.log(JSON.stringify(stamp(), null, 2));
    process.exit(0);
  }
  const st = status();
  console.log(JSON.stringify(st, null, 2));
  process.exit(st.due ? 10 : 0);
}
