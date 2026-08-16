/**
 * Read Featured + Fixed Ad weekly revenue from
 * Executive Agent/revenue/spreadsheets/weekly-comparisons.xlsx (2026 block).
 *
 * Per .cursor/rules/revenue-spreadsheet-structure.mdc, the 2026 block lives in
 * rows 69–90. Row 69 = week-start dates (Sundays); row 84 or similar = Featured;
 * Row 85 or similar = Advertising. We resolve the row by header label rather
 * than hardcoding to survive structural drift.
 */
import path from 'path';
import { ExcelJS } from './workbook.mjs';

const WC_FILE = path.resolve(
  path.dirname(new URL(import.meta.url).pathname.replace(/^\//, '')),
  '..', '..', '..', 'revenue', 'spreadsheets', 'weekly-comparisons.xlsx',
);

/**
 * Read Featured + Advertising weekly $k values for a list of week-start Sundays.
 * Returns { featured: number[], advertising: number[] } aligned to the input weeks.
 * Values come straight from weekly-comparisons.xlsx as $k (no division needed).
 *
 * @param {Date[]} weekSundays - 13 quarter-week Sundays
 * @returns {Promise<{ featured: (number|null)[], advertising: (number|null)[] }>}
 */
export async function readAdsWeekly(weekSundays) {
  const wb = new ExcelJS.Workbook();
  await wb.xlsx.readFile(WC_FILE);
  const ws = wb.getWorksheet('weekly-comparisons') || wb.worksheets[0];

  // Find the 2026 block: scan column B for the year label "2026" or use row 69.
  // Per revenue-weekly-workflow.mdc, 2026 block = rows 69–90; row 69 = week-start dates.
  const DATE_ROW = 69;
  const FEATURED_LABEL = /featured/i;
  const ADVERTISING_LABEL = /advertising|ads/i;

  // Build a date→column map from row 69
  const dateToCol = new Map();
  for (let c = 2; c <= ws.columnCount; c++) {
    const cell = ws.getCell(DATE_ROW, c);
    const v = cell.value;
    if (v instanceof Date) {
      dateToCol.set(localKey(v), c);
    } else if (typeof v === 'object' && v?.result instanceof Date) {
      dateToCol.set(localKey(v.result), c);
    }
  }

  // Find Featured + Advertising rows by scanning column B labels in the 2026 block
  let featuredRow = null;
  let advertisingRow = null;
  for (let r = DATE_ROW; r <= DATE_ROW + 30; r++) {
    const label = String(ws.getCell(r, 2).value ?? '');
    if (!featuredRow && FEATURED_LABEL.test(label)) featuredRow = r;
    if (!advertisingRow && ADVERTISING_LABEL.test(label)) advertisingRow = r;
  }
  if (!featuredRow || !advertisingRow) {
    throw new Error(
      `weekly-comparisons.xlsx: could not locate Featured (${featuredRow}) / Advertising (${advertisingRow}) row in 2026 block`,
    );
  }

  const readRow = (r) => weekSundays.map((d) => {
    const c = dateToCol.get(localKey(d));
    if (!c) return null;
    const cell = ws.getCell(r, c);
    const v = cell.value;
    if (v == null) return null;
    if (typeof v === 'object' && 'result' in v) return Number(v.result) || null;
    const n = Number(v);
    return Number.isFinite(n) ? n : null;
  });

  return {
    featured: readRow(featuredRow),
    advertising: readRow(advertisingRow),
    _meta: { featuredRow, advertisingRow, sourceFile: WC_FILE },
  };
}

function localKey(d) {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}
