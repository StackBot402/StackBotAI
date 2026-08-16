#!/usr/bin/env node
/**
 * One-time workbook hygiene:
 *   - rename '4a. Ads Q3 Results' → '4a. Ads Results' (drop quarter token; permanent name)
 *   - rename '2c. Software Pipline Created' → '2c. Software Pipeline Created' (typo)
 *   - delete '1d. Ent. Pipeline' (stale)
 *
 * Re-runnable: silently skips any operation whose target state already holds.
 *
 * Usage:
 *   node cleanup-tabs.mjs                          # default workbook
 *   node cleanup-tabs.mjs "<filename>"             # override
 */
import path from 'path';
import fs from 'fs';
import { fileURLToPath, pathToFileURL } from 'url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const PIPELINE_ROOT = path.resolve(__dirname, '..');
const EXCELJS_ENTRY = path.resolve(
  __dirname, '..', '..', 'revenue', 'scripts', 'node_modules', 'exceljs', 'excel.js',
);
const ExcelJS = (await import(pathToFileURL(EXCELJS_ENTRY).href)).default;

const target = process.argv[2] || '2026Q2_Weekly Pipeline.xlsx';
const file = path.join(PIPELINE_ROOT, target);
if (!fs.existsSync(file)) {
  console.error(`Not found: ${file}`);
  process.exit(1);
}

const backupName = `${target}.backup-${Date.now()}.xlsx`;
const backupPath = path.join(PIPELINE_ROOT, backupName);
fs.copyFileSync(file, backupPath);
console.log(`Backup: ${backupName}`);

const wb = new ExcelJS.Workbook();
await wb.xlsx.readFile(file);

const ops = [
  { kind: 'rename', from: '4a. Ads Q3 Results',          to: '4a. Ads Results' },
  { kind: 'rename', from: '2c. Software Pipline Created', to: '2c. Software Pipeline Created' },
  { kind: 'delete', name: '1d. Ent. Pipeline' },
];

for (const op of ops) {
  if (op.kind === 'rename') {
    const ws = wb.getWorksheet(op.from);
    if (ws) {
      ws.name = op.to;
      console.log(`  renamed: '${op.from}' → '${op.to}'`);
    } else if (wb.getWorksheet(op.to)) {
      console.log(`  skip rename: '${op.to}' already exists`);
    } else {
      console.warn(`  WARNING: source sheet not found for rename: '${op.from}'`);
    }
  } else if (op.kind === 'delete') {
    const ws = wb.getWorksheet(op.name);
    if (ws) {
      wb.removeWorksheet(ws.id);
      console.log(`  deleted: '${op.name}'`);
    } else {
      console.log(`  skip delete: '${op.name}' already absent`);
    }
  }
}

try {
  await wb.xlsx.writeFile(file);
  console.log(`Saved: ${target}`);
} catch (err) {
  console.error(`\nWrite failed — is the file open in Excel? Close it and re-run.`);
  console.error(`  ${err.message}`);
  process.exit(2);
}
