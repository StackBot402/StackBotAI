/**
 * Sun–Sat week windows in America/Chicago (same convention as query rules).
 */
export const TZ = 'America/Chicago';

const WEEKDAY_SHORT = { Sun: 0, Mon: 1, Tue: 2, Wed: 3, Thu: 4, Fri: 5, Sat: 6 };

export function zonedParts(date, timeZone = TZ) {
  const parts = new Intl.DateTimeFormat('en-US', {
    timeZone,
    weekday: 'short',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
    hourCycle: 'h23',
  }).formatToParts(date);
  const g = (t) => parts.find((p) => p.type === t)?.value;
  return {
    year: Number(g('year')),
    month: Number(g('month')),
    day: Number(g('day')),
    hour: Number(g('hour')),
    minute: Number(g('minute')),
    second: Number(g('second')),
    weekday: WEEKDAY_SHORT[g('weekday')],
    isoDate: `${g('year')}-${g('month')}-${g('day')}`,
  };
}

export function addDaysYmd(ymd, days) {
  const [y, m, d] = ymd.split('-').map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d + days, 12));
  return zonedParts(dt, TZ).isoDate;
}

/** Inclusive Chicago midnight unix for YYYY-MM-DD. */
export function chicagoMidnightUnix(ymd) {
  const [y, m, d] = ymd.split('-').map(Number);
  for (const offsetHours of [5, 6, 4]) {
    const guess = Date.UTC(y, m - 1, d, offsetHours, 0, 0);
    const p = zonedParts(new Date(guess), TZ);
    if (p.isoDate === ymd && p.hour === 0 && p.minute === 0 && p.second === 0) {
      return Math.floor(guess / 1000);
    }
  }
  throw new Error(`Could not resolve Chicago midnight for ${ymd}`);
}

/**
 * Last completed Sunday–Saturday as of `now`.
 * Saturday itself is still in-progress until Sunday 00:00 Chicago.
 */
export function lastCompleteWeek(now = new Date(), timeZone = TZ) {
  const local = zonedParts(now, timeZone);
  const daysSinceSaturday = local.weekday === 6 ? 7 : (local.weekday + 1) % 7;
  const end = addDaysYmd(local.isoDate, -daysSinceSaturday);
  const start = addDaysYmd(end, -6);
  const startUnix = chicagoMidnightUnix(start);
  const endExclusiveUnix = chicagoMidnightUnix(addDaysYmd(end, 1));
  return {
    start,
    end,
    startUnix,
    endExclusiveUnix,
    reportSunday: addDaysYmd(end, 1),
  };
}

export function toUnix(value) {
  if (value == null || value === '') return null;
  if (typeof value === 'number' && Number.isFinite(value)) {
    return value > 1e12 ? Math.floor(value / 1000) : Math.floor(value);
  }
  const n = Number(value);
  if (Number.isFinite(n) && String(value).trim() !== '' && !String(value).includes('T')) {
    return n > 1e12 ? Math.floor(n / 1000) : Math.floor(n);
  }
  const t = Date.parse(value);
  return Number.isNaN(t) ? null : Math.floor(t / 1000);
}

export function inWindow(unix, startUnix, endExclusiveUnix) {
  return unix != null && unix >= startUnix && unix < endExclusiveUnix;
}
