/**
 * Sync the Xb (monthly YTD) tabs by deriving them from Xa weekly data.
 *
 *   1b Row 8  — Payments monthly $k ARR (Net New only); from 1a Row 10 cumulative (Q-bound; need YTD)
 *   2b Row 8  — Software monthly $k MRR Net New;        from 2a Row 10 cumulative
 *   2b Row 9  — Software monthly $k MRR Restarts;       from 2a Row 11 cumulative
 *   3b Row 8  — Customers monthly Net New count;        from 3a Row 11 cumulative
 *   3b Row 9  — Customers monthly Restarts count;       from 3a Row 12 cumulative
 *   4b Row 8  — Ads monthly $k;                         from 4a Row 12 weekly
 *
 * NOTE: This derives the *current quarter's* portion. Prior quarters' monthly cells were
 * filled in earlier and should be preserved (we don't overwrite them since this module only
 * touches columns for months within the current quarter).
 */
import { cumulativeToDeltas, bucketWeeklyToMonth } from './month-bucketing.mjs';
import { readValue, writeNumber, monthColumns } from './workbook.mjs';

const MONTH_COL_LETTERS = monthColumns('D'); // D..O = Jan..Dec

function colForMonth(monthIndex) {
  return MONTH_COL_LETTERS[monthIndex];
}

function readCumulativeRow(ws, row, cols) {
  const out = [];
  for (const c of cols) {
    const v = readValue(ws.getCell(`${c}${row}`));
    out.push(v == null || v === '' ? null : Number(v));
  }
  return out;
}

/** Buckets a cumulative row from an Xa tab and writes monthly deltas (in $k) to the Xb row. */
function bucketAndWrite(wb, ctx, changes, { fromSheet, fromRow, toSheet, toRow, divideBy1000 = false }) {
  const { weeks, currentWeekIndex, dryRun } = ctx;
  const wsFrom = wb.getWorksheet(fromSheet);
  const wsTo = wb.getWorksheet(toSheet);
  if (!wsFrom) throw new Error(`Missing sheet: ${fromSheet}`);
  if (!wsTo) throw new Error(`Missing sheet: ${toSheet}`);

  const xaCols = ['D','E','F','G','H','I','J','K','L','M','N','O','P'];
  const cum = readCumulativeRow(wsFrom, fromRow, xaCols).slice(0, currentWeekIndex + 1);
  const deltas = cumulativeToDeltas(cum);
  const monthMap = bucketWeeklyToMonth(deltas, weeks[0].weekSunday);

  for (const [key, val] of monthMap) {
    const [yearStr, monthStr] = key.split('-');
    const monthIndex = parseInt(monthStr, 10) - 1;
    const col = colForMonth(monthIndex);
    if (!col) continue; // Out of Jan-Dec range
    const out = divideBy1000 ? val / 1000 : val;
    writeNumber(wsTo, `${col}${toRow}`, Number(out.toFixed(3)), changes, { dryRun });
  }
}

/** For 4b — read weekly (not cumulative) row from 4a and sum into months. */
function readWeeklyRow(ws, row, cols) {
  const out = [];
  for (const c of cols) {
    const v = readValue(ws.getCell(`${c}${row}`));
    out.push(v == null || v === '' ? null : Number(v));
  }
  return out;
}

function bucketWeeklyAndWrite(wb, ctx, changes, { fromSheet, fromRow, toSheet, toRow }) {
  const { weeks, currentWeekIndex, dryRun } = ctx;
  const wsFrom = wb.getWorksheet(fromSheet);
  const wsTo = wb.getWorksheet(toSheet);
  if (!wsFrom) throw new Error(`Missing sheet: ${fromSheet}`);
  if (!wsTo) throw new Error(`Missing sheet: ${toSheet}`);

  const xaCols = ['D','E','F','G','H','I','J','K','L','M','N','O','P'];
  const weekly = readWeeklyRow(wsFrom, fromRow, xaCols).slice(0, currentWeekIndex + 1);
  const monthMap = bucketWeeklyToMonth(weekly, weeks[0].weekSunday);

  for (const [key, val] of monthMap) {
    const monthIndex = parseInt(key.split('-')[1], 10) - 1;
    const col = colForMonth(monthIndex);
    if (!col) continue;
    writeNumber(wsTo, `${col}${toRow}`, Number(val.toFixed(3)), changes, { dryRun });
  }
}

export async function syncMonthly(wb, ctx, changes) {
  // Payments: 1a R10 (raw $) → 1b R8 ($k)
  bucketAndWrite(wb, ctx, changes, { fromSheet: '1a. Payments Pipeline',  fromRow: 10, toSheet: '1b. Payments YTD',  toRow: 8, divideBy1000: true });
  // Software: 2a R10/R11 (raw $) → 2b R8/R9 ($k)
  bucketAndWrite(wb, ctx, changes, { fromSheet: '2a. Software Pipeline',  fromRow: 10, toSheet: '2b. Software YTD',  toRow: 8, divideBy1000: true });
  bucketAndWrite(wb, ctx, changes, { fromSheet: '2a. Software Pipeline',  fromRow: 11, toSheet: '2b. Software YTD',  toRow: 9, divideBy1000: true });
  // Customers: 3a R11/R12 (count) → 3b R8/R9 (count)
  bucketAndWrite(wb, ctx, changes, { fromSheet: '3a. Customer Pipeline',  fromRow: 11, toSheet: '3b. Customers - YTD', toRow: 8, divideBy1000: false });
  bucketAndWrite(wb, ctx, changes, { fromSheet: '3a. Customer Pipeline',  fromRow: 12, toSheet: '3b. Customers - YTD', toRow: 9, divideBy1000: false });
  // Ads: 4a R12 ($k weekly, not cumulative) → 4b R8 ($k monthly)
  bucketWeeklyAndWrite(wb, ctx, changes, { fromSheet: '4a. Ads Results', fromRow: 12, toSheet: '4b. Ads YTD Results', toRow: 8 });
  return { section: 'Monthly' };
}
