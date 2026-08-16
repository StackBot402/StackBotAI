/**
 * Sync `4a. Ads Results`:
 *   - Row 10 D:P — weekly Featured Ad Sales ($k), from weekly-comparisons.xlsx
 *   - Row 11 D:P — weekly Fixed Ad Sales ($k), from weekly-comparisons.xlsx
 *
 * Source workbook: Executive Agent/revenue/spreadsheets/weekly-comparisons.xlsx
 * That workbook stores 2026 metrics in rows 69–90 (per revenue-weekly-workflow.mdc),
 * with the week-start date in row 69 of each column.
 *
 * NOTE: This module currently uses placeholder row indices for Featured / Advertising
 * within the weekly-comparisons block. When wiring up against the actual workbook for
 * the first time, log the row labels (column B) so we can lock them in.
 */
import path from 'path';
import { loadWorkbook, readValue, writeNumber, quarterWeekColumns } from './workbook.mjs';

const SHEET = '4a. Ads Results';
const COMPARISONS_PATH = path.resolve(
  path.dirname(new URL(import.meta.url).pathname.replace(/^\//, '')),
  '..', '..', '..', 'revenue', 'spreadsheets', 'weekly-comparisons.xlsx',
);

/**
 * Build a lookup: weekStartDate (yyyy-mm-dd local) → { featured, fixed } in $k.
 * Reads from `weekly-comparisons.xlsx` 2026 block (rows 69..90).
 *
 * The 2026 block row layout (per revenue-spreadsheet-structure.mdc):
 *   Row 69 = week-start date (Sunday)
 *   Rows 83-87 = revenue literals by category
 * We scan column B in rows 70..90 to find rows labeled "Featured" and "Fixed Ad Sales" (or similar),
 * then read across the columns matching our quarter week-start dates.
 */
async function readWeeklyComparisons(weeks) {
  const wb = await loadWorkbook(COMPARISONS_PATH);
  const ws = wb.getWorksheet('Sheet1') || wb.worksheets[0];
  // Find header row containing week-start dates: row 69 per the rule.
  const dateRow = 69;
  // Build map: yyyy-mm-dd → column index
  const colByDate = new Map();
  for (let c = 2; c <= ws.columnCount; c++) {
    const v = readValue(ws.getCell(dateRow, c));
    if (v instanceof Date) {
      const key = `${v.getFullYear()}-${String(v.getMonth() + 1).padStart(2, '0')}-${String(v.getDate()).padStart(2, '0')}`;
      colByDate.set(key, c);
    }
  }

  // Find rows labeled "Featured" and "Fixed Ad Sales" in column B, within rows 70..95
  let featuredRow = null;
  let fixedRow = null;
  for (let r = 70; r <= 95; r++) {
    const label = String(readValue(ws.getCell(r, 2)) || '').trim().toLowerCase();
    if (!label) continue;
    if (label.includes('featured')) featuredRow = r;
    if (label.includes('fixed') && label.includes('ad')) fixedRow = r;
    if (label === 'advertising' && !fixedRow) fixedRow = r;
  }

  const result = {};
  for (const wk of weeks) {
    const sd = wk.weekSunday;
    const key = `${sd.getFullYear()}-${String(sd.getMonth() + 1).padStart(2, '0')}-${String(sd.getDate()).padStart(2, '0')}`;
    const col = colByDate.get(key);
    if (col == null) continue;
    const featured = featuredRow ? Number(readValue(ws.getCell(featuredRow, col)) || 0) : null;
    const fixed    = fixedRow    ? Number(readValue(ws.getCell(fixedRow,    col)) || 0) : null;
    // Convert raw $ to $k if values look like raw dollars (>1000)
    result[wk.weekIndex] = {
      featured: featured == null ? null : (featured > 1000 ? featured / 1000 : featured),
      fixed:    fixed    == null ? null : (fixed    > 1000 ? fixed    / 1000 : fixed),
    };
  }
  return { result, featuredRow, fixedRow };
}

export async function syncAds(wb, ctx, changes) {
  const { weeks, currentWeekIndex, dryRun } = ctx;
  const ws = wb.getWorksheet(SHEET);
  if (!ws) throw new Error(`Missing sheet: ${SHEET}`);

  const slice = weeks.slice(0, currentWeekIndex + 1);
  const { result, featuredRow, fixedRow } = await readWeeklyComparisons(slice);

  const cols = quarterWeekColumns('D');
  for (let w = 0; w <= currentWeekIndex; w++) {
    const v = result[w];
    if (!v) continue;
    if (v.featured != null) writeNumber(ws, `${cols[w]}10`, Number(v.featured.toFixed(3)), changes, { dryRun });
    if (v.fixed    != null) writeNumber(ws, `${cols[w]}11`, Number(v.fixed.toFixed(3)),    changes, { dryRun });
  }

  return {
    section: 'Ads',
    featuredSourceRow: featuredRow,
    fixedSourceRow: fixedRow,
    weeksFilled: Object.keys(result).length,
  };
}
