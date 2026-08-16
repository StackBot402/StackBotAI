#!/usr/bin/env node
/**
 * Dump non-empty cells from a single worksheet, showing value, formula, and number format.
 * Used during the mapping walkthrough so we can agree on which cells are
 * targets / data / formula / narrative — and what source feeds each data cell.
 *
 * Usage:
 *   node dump-sheet.mjs "1a. Payments Pipeline"
 *   node dump-sheet.mjs "1a. Payments Pipeline" --file "2026Q2_Weekly Pipeline.xlsx"
 */
import path from 'path';
import fs from 'fs';
import { fileURLToPath, pathToFileURL } from 'url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const PIPELINE_ROOT = path.resolve(__dirname, '..');
const REVENUE_EXCELJS = path.resolve(
  __dirname, '..', '..', 'revenue', 'scripts', 'node_modules', 'exceljs', 'excel.js',
);
const ExcelJS = (await import(pathToFileURL(REVENUE_EXCELJS).href)).default;

function parseArgs() {
  const args = process.argv.slice(2);
  let sheetName = null;
  let file = '2026Q2_Weekly Pipeline.xlsx';
  for (let i = 0; i < args.length; i++) {
    if (args[i] === '--file' && args[i + 1]) { file = args[i + 1]; i++; }
    else if (!args[i].startsWith('--')) sheetName = args[i];
  }
  return { sheetName, file };
}

const { sheetName, file } = parseArgs();
if (!sheetName) {
  console.error('Usage: dump-sheet.mjs "<sheet name>" [--file <workbook.xlsx>]');
  process.exit(1);
}

const filePath = path.join(PIPELINE_ROOT, file);
if (!fs.existsSync(filePath)) {
  console.error(`Not found: ${filePath}`);
  process.exit(1);
}

const wb = new ExcelJS.Workbook();
await wb.xlsx.readFile(filePath);
const ws = wb.getWorksheet(sheetName);
if (!ws) {
  console.error(`Sheet not found: ${sheetName}`);
  console.error(`Available: ${wb.worksheets.map((s) => s.name).join(', ')}`);
  process.exit(1);
}

console.log(`Sheet: ${ws.name}  (rows=${ws.rowCount}, cols=${ws.columnCount})\n`);

const colLetter = (n) => {
  let s = '';
  while (n > 0) { const m = (n - 1) % 26; s = String.fromCharCode(65 + m) + s; n = Math.floor((n - 1) / 26); }
  return s;
};

const fmtVal = (v) => {
  if (v == null) return '';
  if (v instanceof Date) return v.toISOString().slice(0, 10);
  if (typeof v === 'object') {
    if ('result' in v) return `${v.result} (formula)`;
    if ('richText' in v) return v.richText.map((r) => r.text).join('');
    if ('text' in v) return v.text;
    if ('hyperlink' in v) return v.text || v.hyperlink;
    return JSON.stringify(v);
  }
  return String(v);
};

for (let r = 1; r <= ws.rowCount; r++) {
  const row = ws.getRow(r);
  const cells = [];
  for (let c = 1; c <= ws.columnCount; c++) {
    const cell = row.getCell(c);
    if (cell.value == null || cell.value === '') continue;
    const addr = `${colLetter(c)}${r}`;
    if (cell.formula) {
      const result = cell.result != null ? fmtVal(cell.result) : '';
      cells.push(`${addr}: =${cell.formula}${result ? `  → ${result}` : ''}`);
    } else {
      const fmt = cell.numFmt && cell.numFmt !== 'General' ? ` [${cell.numFmt}]` : '';
      cells.push(`${addr}: ${fmtVal(cell.value)}${fmt}`);
    }
  }
  if (cells.length) {
    console.log(`row ${r.toString().padStart(3)}:  ${cells.join('  |  ')}`);
  }
}
