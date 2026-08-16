/**
 * Quarter-week utilities — bridges between year-week (1–52), quarter-week (1–13),
 * and the Excel column on the Xa weekly tabs (D = quarter week 1, P = quarter week 13).
 */
import { computeSnapshotWeek, weekSundayOnOrBefore } from './week-number.mjs';

/** Convert quarter-week (1..13) to Excel column letter on Xa tabs. D=1, E=2, ..., P=13. */
export function quarterWeekToCol(qWeek) {
  if (qWeek < 1 || qWeek > 13) throw new Error(`Quarter-week out of range: ${qWeek}`);
  // D is column 4 (1-indexed); week 1 = D = 'D'.charCodeAt(0) = 68.
  return String.fromCharCode(67 + qWeek);
}

/** Convert year-week (1..52) to quarter + quarter-week. */
export function yearWeekToQuarter(yearWeek) {
  return {
    quarter: Math.ceil(yearWeek / 13),
    quarterWeek: ((yearWeek - 1) % 13) + 1,
  };
}

/**
 * Resolve full week context for a given run date.
 * @param {Date} [runDate=new Date()]
 * @returns {{
 *   runSunday: Date,
 *   priorWeekStart: Date,        // Sunday of just-ended week
 *   priorWeekEnd: Date,          // Saturday of just-ended week
 *   weekNum: number,             // Year week 1..52 of just-ended week
 *   yearForWeek: number,
 *   quarter: number,             // 1..4
 *   quarterWeek: number,         // 1..13 of just-ended week
 *   col: string,                 // Excel column letter on Xa tab (D..P)
 *   quarterStartSunday: Date,    // Sunday of quarter-week 1
 *   quarterEndSaturday: Date     // Saturday of quarter-week 13
 * }}
 */
export function resolveWeekContext(runDate = new Date()) {
  const base = computeSnapshotWeek(runDate);
  const { quarter, quarterWeek } = yearWeekToQuarter(base.weekNum);
  const col = quarterWeekToCol(quarterWeek);

  // Quarter start = Sunday of year-week (quarter-1)*13 + 1
  const qStartWeekNum = (quarter - 1) * 13 + 1;
  const yearStartJan1 = new Date(base.yearForWeek, 0, 1);
  const week1Sunday = weekSundayOnOrBefore(yearStartJan1);
  const quarterStartSunday = new Date(week1Sunday);
  quarterStartSunday.setDate(quarterStartSunday.getDate() + (qStartWeekNum - 1) * 7);
  const quarterEndSaturday = new Date(quarterStartSunday);
  quarterEndSaturday.setDate(quarterEndSaturday.getDate() + 13 * 7 - 1);

  return {
    ...base,
    quarter,
    quarterWeek,
    col,
    quarterStartSunday,
    quarterEndSaturday,
  };
}

/**
 * Get the Sun-Sat bounds of a specific quarter week.
 * @param {Date} quarterStartSunday
 * @param {number} qWeek 1..13
 */
export function quarterWeekBounds(quarterStartSunday, qWeek) {
  const start = new Date(quarterStartSunday);
  start.setDate(start.getDate() + (qWeek - 1) * 7);
  const end = new Date(start);
  end.setDate(end.getDate() + 6);
  return { start, end };
}
