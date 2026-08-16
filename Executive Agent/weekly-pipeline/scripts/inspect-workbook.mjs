#!/usr/bin/env node
/**
 * List sheets + basic dimensions for the live quarterly pipeline workbook.
 * Reuses exceljs from Executive Agent/revenue/scripts/node_modules.
 *
 * Usage:
 *   node inspect-workbook.mjs                     # default: 2026Q2_Weekly Pipeline.xlsx
 *   node inspect-workbook.mjs "<filename>"        # override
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

const target = process.argv[2] || '2026Q2_Weekly Pipeline.xlsx';
const file = path.join(PIPELINE_ROOT, target);
if (!fs.existsSync(file)) {
  console.error(`Not found: ${file}`);
  process.exit(1);
}

const wb = new ExcelJS.Workbook();
await wb.xlsx.readFile(file);

console.log(`Workbook: ${target}`);
console.log(`Sheets (${wb.worksheets.length}):\n`);
for (const ws of wb.worksheets) {
  const dims = ws.dimensions
    ? `${ws.dimensions.top}:${ws.dimensions.left} → ${ws.dimensions.bottom}:${ws.dimensions.right}`
    : '(empty)';
  console.log(`  [${ws.id.toString().padStart(2)}] ${ws.name}`);
  console.log(`        rows=${ws.rowCount}  cols=${ws.columnCount}  dims=${dims}  state=${ws.state}`);
}
