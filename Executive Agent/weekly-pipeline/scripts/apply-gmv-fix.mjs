#!/usr/bin/env node
/**
 * Summary E12/L12 GMV Potential fix.
 *
 * User-supplied authoritative value from HubSpot dashboard
 * "2026Q2 Monthly HiBid GMV Potential Won" = $5,484,500.
 *
 * GMV ≠ MPV. In HiBid's HubSpot data, the `expected_revenue` property
 * (labeled "Monthly GMV Potential") is populated by sales reps with the
 * MPV value — so summing it across closed-won deals gives an MPV-equivalent
 * (~$3.29M-$3.84M), not the true GMV. The dashboard converts to true GMV
 * via the merchant's credit-card share (~70% of total sales = MPV).
 *
 * For 2026Q2 closed-won: ~$3.84M MPV / 0.70 ≈ $5.49M true GMV — matches the
 * dashboard's $5,484,500 within rounding. Recommend in future runs either:
 *   (a) read the dashboard value directly each week, or
 *   (b) compute as warehouse-cached MPV / 0.70 if cc-share is stable.
 */
import path from 'path';
import { fileURLToPath, pathToFileURL } from 'url';
const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ExcelJS = (await import(pathToFileURL(path.resolve(__dirname, '..', '..', 'revenue', 'scripts', 'node_modules', 'exceljs', 'excel.js')).href)).default;

const WB = path.resolve(__dirname, '..', '2026Q2_Weekly Pipeline.xlsx');
const wb = new ExcelJS.Workbook();
await wb.xlsx.readFile(WB);

const ws = wb.getWorksheet('Summary');

const GMV_K = 5484.5; // $5,484,500 in $k

const changes = [];
for (const addr of ['E12', 'L12']) {
  const cell = ws.getCell(addr);
  const old = cell.value;
  cell.value = GMV_K;
  changes.push({ addr, old, new: GMV_K });
}

await wb.xlsx.writeFile(WB);

console.log('=== Summary GMV Potential applied ===');
for (const c of changes) {
  const oldDisp = c.old == null ? '(empty)' : (typeof c.old === 'number' ? c.old.toFixed(2) : String(c.old));
  console.log(`  Summary ${c.addr}: ${oldDisp} -> ${c.new}`);
}
console.log(`\nSaved: ${path.basename(WB)}`);
