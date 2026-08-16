#!/usr/bin/env node
/**
 * Dump non-empty cells from a single tab in the live quarterly pipeline workbook.
 * Output groups cells by row and shows value + formula side-by-side.
 *
 * Usage:
 *   node dump-tab.mjs "1a. Payments Pipeline"
 *   node dump-tab.mjs "1a. Payments Pipeline" --workbook "2026Q2_Weekly Pipeline.xlsx"
 */
import path from 'path';
import fs from 'fs';
import { fileURLToPath, pathToFileURL } from 'url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const PIPELINE_ROOT = path.resolve(__dirname, '..');
const REVENUE_EXCELJS = path.resolve(
  __dirname,
  '..', '..', 'revenue', 'scripts', 'node_modules', 'exceljs', 'excel.js',
);
const ExcelJS = (await import(pathToFileURL(REVENUE_EXCELJS).href)).default;

const args = process.argv.slice(2);
if (args.length === 0) {
  console.error('Usage: node dump-tab.mjs "<sheet name>" [--workbook <file>]');
  process.exit(1);
}
const sheetName = args[0];
let workbookName = '2026Q2_Weekly Pipeline.xlsx';
const wbIdx = args.indexOf('--workbook');
if (wbIdx !== -1 && args[wbIdx + 1]) workbookName = args[wbIdx + 1];

const file = path.join(PIPELINE_ROOT, workbookName);
if (!fs.existsSync(file)) {
  console.error(`Not found: ${file}`);
  process.exit(1);
}

const wb = new ExcelJS.Workbook();
await wb.xlsx.readFile(file);
const ws = wb.getWorksheet(sheetName);
if (!ws) {
  console.error(`Sheet not found: "${sheetName}"`);
  console.error('Available sheets:');
  wb.worksheets.forEach((s) => console.error(`  - ${s.name}`));
  process.exit(1);
}

const merges = new Set();
if (ws.model && ws.model.merges) {
  for (const m of ws.model.merges) merges.add(m);
}

function colLetter(col) {
  let s = '';
  let n = col;
  while (n > 0) {
    const r = (n - 1) % 26;
    s = String.fromCharCode(65 + r) + s;
    n = Math.floor((n - 1) / 26);
  }
  return s;
}

function fmtValue(v) {
  if (v === null || v === undefined) return '';
  if (typeof v === 'object') {
    if (v.richText) return v.richText.map((r) => r.text).join('');
    if (v.text !== undefined) return String(v.text);
    if (v.formula !== undefined) return `=${v.formula}` + (v.result !== undefined ? ` → ${v.result}` : '');
    if (v.result !== undefined) return String(v.result);
    if (v instanceof Date) return v.toISOString().slice(0, 10);
    return JSON.stringify(v);
  }
  return String(v);
}

console.log(`Sheet: ${ws.name}  (dims rows=${ws.rowCount}, cols=${ws.columnCount}, state=${ws.state})`);
if (merges.size) {
  console.log(`Merged ranges: ${[...merges].join(', ')}`);
}
console.log('');

for (let r = 1; r <= ws.rowCount; r++) {
  const row = ws.getRow(r);
  const cells = [];
  for (let c = 1; c <= ws.columnCount; c++) {
    const cell = row.getCell(c);
    if (cell.value === null || cell.value === undefined || cell.value === '') continue;
    const addr = `${colLetter(c)}${r}`;
    let display;
    if (cell.formula) {
      const result = cell.result !== undefined ? cell.result : '';
      display = `=${cell.formula}  → ${fmtValue(result)}`;
    } else {
      display = fmtValue(cell.value);
    }
    cells.push({ addr, display });
  }
  if (cells.length === 0) continue;
  console.log(`Row ${r}:`);
  for (const { addr, display } of cells) {
    console.log(`  ${addr.padEnd(5)} ${display}`);
  }
}
