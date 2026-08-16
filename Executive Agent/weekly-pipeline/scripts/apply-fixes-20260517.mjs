#!/usr/bin/env node
/**
 * Apply 3 post-review fixes to the live 2026Q2 workbook:
 *
 * 1) 4a Fixed Ad Sales D11: 45.66 -> 40.66
 *    (weekly-comparisons col O Adv row 86 was $5k stale vs warehouse;
 *     pulled directly from warehouse: Q2W1 3/29 advertising bucket = $40,660)
 *
 * 2) 1a Pipeline-by-stage J13..J16: convert raw MPV to $ARR (x 12 x 0.0085 = x 0.102)
 *      J13 Engagement   1,092,874  ->   111,473.15
 *      J14 Statements     108,736  ->    11,091.07
 *      J15 Rate Analysis  818,921  ->    83,529.94
 *      J16 Onboarding   1,083,360  ->   110,502.72
 *
 * 3) 1a J21: write formula =J20/$D$5 (it was empty; D21..I21 already had it)
 *
 * (Summary E12/L12 GMV Potential intentionally NOT touched — pending user's
 *  HubSpot dashboard URL to match the $5,484,500 definition.)
 */
import path from 'path';
import { fileURLToPath, pathToFileURL } from 'url';
const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ExcelJS = (await import(pathToFileURL(path.resolve(__dirname, '..', '..', 'revenue', 'scripts', 'node_modules', 'exceljs', 'excel.js')).href)).default;

const WB = path.resolve(__dirname, '..', '2026Q2_Weekly Pipeline.xlsx');

const wb = new ExcelJS.Workbook();
await wb.xlsx.readFile(WB);

const changes = [];

function setNumber(ws, addr, newVal, note) {
  const cell = ws.getCell(addr);
  const old = cell.value;
  cell.value = newVal;
  changes.push({ sheet: ws.name, addr, old: old, new: newVal, note });
}

function setFormula(ws, addr, formula, note) {
  const cell = ws.getCell(addr);
  const old = cell.value;
  cell.value = { formula };
  changes.push({ sheet: ws.name, addr, old: old, new: `=${formula}`, note });
}

const ws1a = wb.getWorksheet('1a. Payments Pipeline');
const ws4a = wb.getWorksheet('4a. Ads Results');

// 1) 4a D11 -- warehouse-accurate W1 Fixed Ad Sales ($k)
setNumber(ws4a, 'D11', 40.66, 'warehouse Q2W1 Advertising bucket = $40,660 / 1000');

// 2) 1a J13..J16 ARR conversion (MPV x 12 x 0.0085)
const ARR_K = 12 * 0.0085; // 0.102
setNumber(ws1a, 'J13',  Math.round(1092874 * ARR_K * 100) / 100, 'Engagement: MPV 1,092,874 x 0.102');
setNumber(ws1a, 'J14',  Math.round( 108736 * ARR_K * 100) / 100, 'Statements: MPV 108,736 x 0.102');
setNumber(ws1a, 'J15',  Math.round( 818921 * ARR_K * 100) / 100, 'Rate Analysis: MPV 818,921 x 0.102');
setNumber(ws1a, 'J16',  Math.round(1083360 * ARR_K * 100) / 100, 'Onboarding (incl Installation): MPV 1,083,360 x 0.102');

// 3) 1a J21 formula
setFormula(ws1a, 'J21', 'J20/$D$5', 'percent-to-target (mirrors D21..I21)');

await wb.xlsx.writeFile(WB);

console.log('=== Fixes applied ===');
for (const c of changes) {
  const oldDisp = c.old == null ? '(empty)'
    : (typeof c.old === 'object' && c.old.formula ? `=${c.old.formula}`
    : (typeof c.old === 'number' ? c.old.toFixed(2) : String(c.old)));
  console.log(`  [${c.sheet}] ${c.addr.padEnd(4)} ${String(oldDisp).padStart(14)} -> ${String(c.new).padStart(14)}   (${c.note})`);
}
console.log(`\nSaved: ${path.basename(WB)}`);
