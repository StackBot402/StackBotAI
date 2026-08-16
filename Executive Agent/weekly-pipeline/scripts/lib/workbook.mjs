/**
 * Workbook read/write helpers with formula preservation + change tracking.
 * Reuses exceljs from Executive Agent/revenue/scripts/node_modules.
 */
import path from 'path';
import { fileURLToPath, pathToFileURL } from 'url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const EXCELJS_PATH = path.resolve(__dirname, '..', '..', '..', 'revenue', 'scripts', 'node_modules', 'exceljs', 'excel.js');
export const ExcelJS = (await import(pathToFileURL(EXCELJS_PATH).href)).default;

/** Load a workbook from disk. */
export async function loadWorkbook(filePath) {
  const wb = new ExcelJS.Workbook();
  await wb.xlsx.readFile(filePath);
  return wb;
}

export async function saveWorkbook(wb, filePath) {
  await wb.xlsx.writeFile(filePath);
}

/** True if a cell currently holds a formula. */
export function isFormulaCell(cell) {
  const v = cell.value;
  return v != null && typeof v === 'object' && 'formula' in v;
}

/** Get the resolved value of a cell (formula result or plain value). */
export function readValue(cell) {
  const v = cell.value;
  if (v == null) return null;
  if (typeof v === 'object') {
    if ('result' in v) return v.result;
    if ('richText' in v) return v.richText.map((r) => r.text).join('');
    if ('text' in v) return v.text;
    return null;
  }
  return v;
}

/**
 * Write a numeric value to a cell. Skip if the cell holds a formula (preserve).
 * Track the change in `changes` array.
 *
 * @param {object} ws - exceljs worksheet
 * @param {string} addr - cell address like 'D10'
 * @param {number|null} newVal - new value; null leaves the cell unchanged
 * @param {object[]} changes - mutable list of { sheet, addr, oldVal, newVal, action }
 * @param {object} [opts]
 * @param {boolean} [opts.dryRun] - if true, only record the change, don't write
 */
export function writeNumber(ws, addr, newVal, changes, opts = {}) {
  const cell = ws.getCell(addr);
  if (isFormulaCell(cell)) {
    changes.push({ sheet: ws.name, addr, oldVal: readValue(cell), newVal, action: 'preserved-formula' });
    return;
  }
  if (newVal == null) return;
  const oldVal = readValue(cell);
  if (oldVal != null && Math.abs(Number(oldVal) - Number(newVal)) < 0.005) {
    changes.push({ sheet: ws.name, addr, oldVal, newVal, action: 'unchanged' });
    return;
  }
  if (!opts.dryRun) {
    const prevFmt = cell.numFmt;
    cell.value = newVal;
    if (prevFmt) cell.numFmt = prevFmt;
  }
  changes.push({ sheet: ws.name, addr, oldVal, newVal, action: opts.dryRun ? 'would-write' : 'written' });
}

/** Convert a 1-based column index to its A1 letter (1→A, 27→AA). */
export function colLetter(n) {
  let s = '';
  while (n > 0) {
    const m = (n - 1) % 26;
    s = String.fromCharCode(65 + m) + s;
    n = Math.floor((n - 1) / 26);
  }
  return s;
}

/** Build a list of 13 column letters starting from `startCol` (default 'D' → D..P for Xa tabs). */
export function quarterWeekColumns(startCol = 'D') {
  const startIdx = startCol.charCodeAt(0) - 64;
  return Array.from({ length: 13 }, (_, i) => colLetter(startIdx + i));
}

/** Build a list of 12 column letters for monthly tabs (default D..O for Xb). */
export function monthColumns(startCol = 'D') {
  const startIdx = startCol.charCodeAt(0) - 64;
  return Array.from({ length: 12 }, (_, i) => colLetter(startIdx + i));
}

/**
 * Format a change-tracking list for console display.
 * Groups by sheet, shows action symbols.
 */
export function formatChanges(changes) {
  const bySheet = new Map();
  for (const c of changes) {
    if (!bySheet.has(c.sheet)) bySheet.set(c.sheet, []);
    bySheet.get(c.sheet).push(c);
  }
  const lines = [];
  const sym = { 'written': '✓', 'would-write': '→', 'preserved-formula': 'ƒ', 'unchanged': '·' };
  for (const [sheet, list] of bySheet) {
    const counts = list.reduce((m, c) => ({ ...m, [c.action]: (m[c.action] || 0) + 1 }), {});
    lines.push(`\n[${sheet}]  ${Object.entries(counts).map(([k, v]) => `${sym[k] || '?'}${k}: ${v}`).join('  ')}`);
    for (const c of list) {
      if (c.action === 'unchanged') continue;
      const s = sym[c.action] || '?';
      const oldDisp = c.oldVal == null ? '∅' : (typeof c.oldVal === 'number' ? c.oldVal.toFixed(2) : String(c.oldVal));
      const newDisp = c.newVal == null ? '∅' : (typeof c.newVal === 'number' ? c.newVal.toFixed(2) : String(c.newVal));
      lines.push(`  ${s} ${c.addr.padEnd(5)} ${oldDisp.padStart(12)} → ${newDisp.padStart(12)}`);
    }
  }
  return lines.join('\n');
}
