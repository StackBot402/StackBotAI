// Quarter / week math. Mirrors .cursor/rules/sales-weekly-snapshot.mdc:
//   Week 1 of any year = the Sun–Sat week containing Jan 1.
//   Quarters are 13 consecutive Sun–Sat weeks each (Q1 = weeks 1–13, etc.).

export function weekOneStart(year) {
  const jan1 = new Date(Date.UTC(year, 0, 1));
  const dayOfWeek = jan1.getUTCDay(); // Sun=0..Sat=6
  return new Date(jan1.getTime() - dayOfWeek * 86400000);
}

export function weekNumberFor(date) {
  // The week that contains `date`. Week boundary is Sunday 00:00 UTC.
  const d = new Date(Date.UTC(date.getUTCFullYear(), date.getUTCMonth(), date.getUTCDate()));
  // Adjust to the Sunday on or before d
  const sunday = new Date(d.getTime() - d.getUTCDay() * 86400000);
  // Anchor year = year of the Saturday at the end of this week (so the Sun–Sat week
  // that contains Jan 1 always belongs to the new year — matches the spec).
  const saturday = new Date(sunday.getTime() + 6 * 86400000);
  const anchorYear = saturday.getUTCFullYear();
  const w1 = weekOneStart(anchorYear);
  return Math.floor((sunday.getTime() - w1.getTime()) / (7 * 86400000)) + 1;
}

export function quarterFromWeek(weekNum) {
  return Math.ceil(weekNum / 13);
}

export function weekOfQuarter(weekNum) {
  return ((weekNum - 1) % 13) + 1;
}

export function quarterBounds(date) {
  // Returns { quarter, year, weekNum, weekOfQuarter, startDate, endDate,
  //          daysElapsed, totalDays, elapsedPct } for the quarter containing `date`.
  const wn = weekNumberFor(date);
  const q = quarterFromWeek(wn);
  const woq = weekOfQuarter(wn);
  // Saturday-end year of this week
  const d = new Date(Date.UTC(date.getUTCFullYear(), date.getUTCMonth(), date.getUTCDate()));
  const sunday = new Date(d.getTime() - d.getUTCDay() * 86400000);
  const saturday = new Date(sunday.getTime() + 6 * 86400000);
  const anchorYear = saturday.getUTCFullYear();
  const w1 = weekOneStart(anchorYear);
  // Quarter starts on the Sunday of week (q-1)*13 + 1, ends on Sat 13 weeks later.
  const qStart = new Date(w1.getTime() + (q - 1) * 13 * 7 * 86400000);
  const qEnd = new Date(qStart.getTime() + 13 * 7 * 86400000 - 1); // Sat 23:59:59.999
  const totalDays = 13 * 7;
  const todayMidnight = new Date(Date.UTC(date.getUTCFullYear(), date.getUTCMonth(), date.getUTCDate()));
  const daysElapsed = Math.min(totalDays, Math.floor((todayMidnight.getTime() - qStart.getTime()) / 86400000) + 1);
  return {
    quarter: q,
    year: anchorYear,
    weekNum: wn,
    weekOfQuarter: woq,
    startDate: qStart,
    endDate: qEnd,
    daysElapsed,
    totalDays,
    elapsedPct: daysElapsed / totalDays,
  };
}

export function isoDate(d) {
  return d.toISOString().slice(0, 10);
}
