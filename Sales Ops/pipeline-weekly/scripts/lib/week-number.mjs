/**
 * Week numbering aligned with sales-weekly-snapshot.mdc / weekly-comparisons.xlsx.
 * Week 1 = Sun–Sat week containing Jan 1; week 1's Sunday is on or before Jan 1.
 * All math uses the machine's local timezone (matches Excel + PowerShell examples).
 */

/** @param {Date} d */
function localMidnight(d) {
  return new Date(d.getFullYear(), d.getMonth(), d.getDate());
}

/**
 * Sunday that starts the week containing local date `d`.
 * @param {Date} d
 */
export function weekSundayOnOrBefore(d) {
  const t = localMidnight(d);
  const dow = t.getDay(); // Sun = 0
  t.setDate(t.getDate() - dow);
  return t;
}

/** Whole calendar days between two local dates (DST-safe). */
function calendarDaysBetweenLocal(a, b) {
  const ua = Date.UTC(a.getFullYear(), a.getMonth(), a.getDate());
  const ub = Date.UTC(b.getFullYear(), b.getMonth(), b.getDate());
  return Math.round((ua - ub) / 86400000);
}

/**
 * @param {Date} runDate - Typically "today" when saving the snapshot (expected Sunday).
 * @returns {{ runSunday: Date, priorWeekStart: Date, priorWeekEnd: Date, weekNum: number, yearForWeek: number }}
 */
export function computeSnapshotWeek(runDate = new Date()) {
  const runSunday = weekSundayOnOrBefore(runDate);
  // Just-ended week = Sun..Sat ending yesterday (Saturday), per sales-weekly-snapshot.mdc
  const priorWeekEnd = new Date(runSunday);
  priorWeekEnd.setDate(priorWeekEnd.getDate() - 1);
  const priorWeekStart = new Date(priorWeekEnd);
  priorWeekStart.setDate(priorWeekStart.getDate() - 6);

  const yearForWeek = priorWeekEnd.getFullYear();
  const jan1 = new Date(yearForWeek, 0, 1);
  const week1Start = weekSundayOnOrBefore(jan1);
  const dayDelta = calendarDaysBetweenLocal(priorWeekStart, week1Start);
  const weekNum = Math.floor(dayDelta / 7) + 1;

  return { runSunday, priorWeekStart, priorWeekEnd, weekNum, yearForWeek };
}

/**
 * @param {Date} [runDate]
 */
export function snapshotBasename(runDate = new Date()) {
  const { runSunday, weekNum } = computeSnapshotWeek(runDate);
  const y = runSunday.getFullYear();
  const m = String(runSunday.getMonth() + 1).padStart(2, '0');
  const day = String(runSunday.getDate()).padStart(2, '0');
  const datePrefix = `${y}${m}${day}`;
  return {
    datePrefix,
    weekNum,
    filename: `${datePrefix}_Weekly Sales Report_${weekNum}.xlsx`,
  };
}
