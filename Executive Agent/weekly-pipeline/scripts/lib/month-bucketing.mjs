/**
 * Thursday-anchor week-to-month bucketing (ISO week convention).
 * A Sun-Sat week belongs to the calendar month containing its Thursday (5th day).
 * Per `.cursor/rules/investor-pipeline-mapping.mdc`.
 *
 * Examples:
 *   Sun 3/29/2026 → Sat 4/4/2026:  Thu = 4/2  → April
 *   Sun 4/26/2026 → Sat 5/2/2026:  Thu = 4/30 → April
 *   Sun 5/24/2026 → Sat 5/30/2026: Thu = 5/28 → May
 */

/**
 * @param {Date} weekSunday - Sunday that starts the week (local midnight)
 * @returns {{year: number, monthIndex: number}} 0-based month index
 */
export function thursdayMonthOfWeek(weekSunday) {
  const thu = new Date(weekSunday);
  thu.setDate(thu.getDate() + 4); // Sun + 4 = Thu (5th day)
  return { year: thu.getFullYear(), monthIndex: thu.getMonth() };
}

// Legacy alias — kept so existing imports don't break. Now returns Thu-anchor month.
export const wednesdayMonthOfWeek = thursdayMonthOfWeek;

/**
 * Build an array of {weekIndex, year, monthIndex} for each of the 13 weeks of a quarter.
 * @param {Date} q1Sunday - Sunday that starts Week 1 of the quarter
 */
export function bucketQuarterWeeksToMonths(q1Sunday) {
  const out = [];
  for (let w = 0; w < 13; w++) {
    const sun = new Date(q1Sunday);
    sun.setDate(sun.getDate() + w * 7);
    const { year, monthIndex } = wednesdayMonthOfWeek(sun);
    out.push({ weekIndex: w, weekSunday: sun, year, monthIndex });
  }
  return out;
}

/**
 * Aggregate weekly *incremental* values into monthly totals using Thu-anchor.
 * If you have cumulative values, convert to weekly first (cum[w] - cum[w-1], with cum[-1]=0).
 *
 * @param {number[]} weeklyDeltas - Array of 13 weekly deltas (length may be < 13 if quarter in progress)
 * @param {Date} q1Sunday - Sunday that starts Week 1 of the quarter
 * @returns {Map<string, number>} keyed "YYYY-MM" → monthly sum
 */
export function bucketWeeklyToMonth(weeklyDeltas, q1Sunday) {
  const months = new Map();
  const buckets = bucketQuarterWeeksToMonths(q1Sunday);
  for (let w = 0; w < weeklyDeltas.length; w++) {
    const v = weeklyDeltas[w];
    if (v == null) continue;
    const { year, monthIndex } = buckets[w];
    const key = `${year}-${String(monthIndex + 1).padStart(2, '0')}`;
    months.set(key, (months.get(key) || 0) + v);
  }
  return months;
}

/**
 * Convert a cumulative-through-week-N series into per-week deltas.
 * cum[i] - cum[i-1], with cum[-1] = 0. Empty/null entries treated as cum[i-1].
 *
 * @param {(number|null|undefined)[]} cumulative
 */
export function cumulativeToDeltas(cumulative) {
  const deltas = [];
  let prev = 0;
  for (const v of cumulative) {
    if (v == null) {
      deltas.push(null);
      continue;
    }
    deltas.push(v - prev);
    prev = v;
  }
  return deltas;
}
