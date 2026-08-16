#!/usr/bin/env node
/**
 * One-shot cleanup pass on the live quarterly workbook.
 * Applies cell-level edits agreed during the 2026-05-14 walkthrough,
 * and adds an empty `4c. Ads Pipeline Created` scaffold.
 *
 * Skips: 1c/2c/3c full restructure (deferred — those tabs aren't on the
 * critical path for the sync build).
 *
 * Backup before running. After running, dump affected tabs and inspect.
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

const TARGET = path.join(PIPELINE_ROOT, '2026Q2_Weekly Pipeline.xlsx');
if (!fs.existsSync(TARGET)) {
  console.error(`Not found: ${TARGET}`);
  process.exit(1);
}

const wb = new ExcelJS.Workbook();
await wb.xlsx.readFile(TARGET);

const changes = [];

/** Write a formula to a cell, preserving number format. */
function setFormula(ws, addr, formula) {
  const cell = ws.getCell(addr);
  const prevFmt = cell.numFmt;
  cell.value = { formula, result: cell.value && typeof cell.value === 'object' && 'result' in cell.value ? cell.value.result : null };
  if (prevFmt) cell.numFmt = prevFmt;
  changes.push(`  ${ws.name}!${addr} → =${formula}`);
}

/** Set a plain value, preserving number format. */
function setValue(ws, addr, value) {
  const cell = ws.getCell(addr);
  const prevFmt = cell.numFmt;
  cell.value = value;
  if (prevFmt && value != null) cell.numFmt = prevFmt;
  changes.push(`  ${ws.name}!${addr} → ${JSON.stringify(value)}`);
}

function clearCell(ws, addr) {
  const cell = ws.getCell(addr);
  cell.value = null;
  changes.push(`  ${ws.name}!${addr} → (cleared)`);
}

// ---------- 1a. Payments Pipeline ----------
{
  const ws = wb.getWorksheet('1a. Payments Pipeline');
  if (!ws) throw new Error('Missing tab: 1a. Payments Pipeline');
  // D25:P25 → =$D$5 (Q2 Plan single source of truth)
  const cols = ['D','E','F','G','H','I','J','K','L','M','N','O','P'];
  cols.forEach((c) => setFormula(ws, `${c}25`, '$D$5'));
  // D20:P20 → =X10/<weekNum>*13 (Implied Forecast as native formula)
  cols.forEach((c, i) => setFormula(ws, `${c}20`, `${c}10/${i + 1}*13`));
}

// ---------- 1b. Payments YTD ----------
{
  const ws = wb.getWorksheet('1b. Payments YTD');
  if (!ws) throw new Error('Missing tab: 1b. Payments YTD');
  // B3 subtitle: GMV → MPV
  setValue(ws, 'B3', '($k Estimated ARR at 85 bps on projected MPV)');
  // E7:O7 → =$D$7
  ['E','F','G','H','I','J','K','L','M','N','O'].forEach((c) => setFormula(ws, `${c}7`, '$D$7'));
  // C14 label: "YoY Growth vs. '24" → "YoY Growth vs. '25"
  setValue(ws, 'C14', "YoY Growth vs. '25");
}

// ---------- 2a. Software Pipeline ----------
{
  const ws = wb.getWorksheet('2a. Software Pipeline');
  if (!ws) throw new Error('Missing tab: 2a. Software Pipeline');
  const cols = ['D','E','F','G','H','I','J','K','L','M','N','O','P'];
  // D22:P22 → =X10/<weekNum>*13 (Implied Forecast — Net New only)
  cols.forEach((c, i) => setFormula(ws, `${c}22`, `${c}10/${i + 1}*13`));
  // C15 typo: "Discov ery" → "Discovery"
  setValue(ws, 'C15', 'Discovery');
  // C38 label: "Q1 Pipeline" → "CQ Pipeline"
  setValue(ws, 'C38', 'CQ Pipeline');
}

// ---------- 2b. Software YTD ----------
{
  const ws = wb.getWorksheet('2b. Software YTD');
  if (!ws) throw new Error('Missing tab: 2b. Software YTD');
  // C10 label: clarify it's Net New only
  setValue(ws, 'C10', '2026 Bookings - Net New Total');
}

// ---------- 3a. Customer Pipeline ----------
{
  const ws = wb.getWorksheet('3a. Customer Pipeline');
  if (!ws) throw new Error('Missing tab: 3a. Customer Pipeline');
  const cols = ['D','E','F','G','H','I','J','K','L','M','N','O','P'];
  // D23:P23 → =X11/<weekNum>*13 (Implied Forecast — Net New count only)
  cols.forEach((c, i) => setFormula(ws, `${c}23`, `${c}11/${i + 1}*13`));
  // D28:P28 → =$D$4 (Q2 Plan = Budget)
  cols.forEach((c) => setFormula(ws, `${c}28`, '$D$4'));
  // B8 → clear stale "AF FT + HB Seller Leads" header
  clearCell(ws, 'B8');
  // C39 label: "Q1 Pipeline" → "CQ Pipeline"
  setValue(ws, 'C39', 'CQ Pipeline');
}

// ---------- 3b. Customers - YTD ----------
{
  const ws = wb.getWorksheet('3b. Customers - YTD');
  if (!ws) throw new Error('Missing tab: 3b. Customers - YTD');
  // C10 label: clarify Net New only
  setValue(ws, 'C10', '2026 Bookings - Net New Total');
  // C16 label: vs. '24 → vs. '25
  setValue(ws, 'C16', "YoY Growth vs. '25");
}

// ---------- 4a. Ads Results ----------
{
  const ws = wb.getWorksheet('4a. Ads Results');
  if (!ws) throw new Error('Missing tab: 4a. Ads Results');
  // D5 orphan → clear
  clearCell(ws, 'D5');
}

// ---------- 4b. Ads YTD Results ----------
{
  const ws = wb.getWorksheet('4b. Ads YTD Results');
  if (!ws) throw new Error('Missing tab: 4b. Ads YTD Results');
  // Row 66 → clear (2024 historical you don't want)
  clearCell(ws, 'C66');
  ['D','E','F','G','H','I','J','K','L','M','N','O'].forEach((c) => clearCell(ws, `${c}66`));
}

// ---------- Summary ----------
{
  const ws = wb.getWorksheet('Summary');
  if (!ws) throw new Error('Missing tab: Summary');
  // E3 → auto-derive Q2 quarter-week from TODAY()
  setFormula(ws, 'E3', 'MOD(WEEKNUM(TODAY(),1)-1, 13) + 1');
  // C12 typo: Potnetial → Potential
  setValue(ws, 'C12', 'Monthly GMV Potential ($k)');
}

// ---------- Add 4c. Ads Pipeline Created (empty scaffold) ----------
{
  const existing = wb.getWorksheet('4c. Ads Pipeline Created');
  if (existing) {
    console.warn('4c. Ads Pipeline Created already exists — skipping creation.');
  } else {
    const ws = wb.addWorksheet('4c. Ads Pipeline Created', { state: 'hidden' });
    ws.getCell('B2').value = 'ADS - YTD Pipeline Creation';
    ws.getCell('B3').value = '(scaffold — not yet tracked; populate when ready)';
    // Date headers Jan-2024 → Dec-2025 to match 1c/2c shape (sibling restructure deferred)
    const months2024 = ['D','E','F','G','H','I','J','K','L','M','N','O'];
    const months2025 = ['P','Q','R','S','T','U','V','W','X','Y','Z','AA'];
    months2024.forEach((c, i) => {
      const cell = ws.getCell(`${c}5`);
      cell.value = new Date(2024, i, 1);
      cell.numFmt = '[$-409]mmm-yy;@';
    });
    months2025.forEach((c, i) => {
      const cell = ws.getCell(`${c}5`);
      cell.value = new Date(2025, i, 1);
      cell.numFmt = '[$-409]mmm-yy;@';
    });
    ws.getCell('B6').value = 'YTD Pipeline Creation';
    ws.getCell('C7').value = '2025 Pipeline Created';
    ws.getCell('C8').value = 'TTM Pipeline Creation';
    // TTM trailing-12 formulas across P-AA (12-month rolling: target col + 11 cols left)
    const allCols = [...months2024, ...months2025];
    months2025.forEach((c, i) => {
      const prevStart = allCols[(i + months2024.length) - 11]; // P→E, Q→F, ..., AA→P
      ws.getCell(`${c}8`).value = { formula: `IF(${c}7="","",SUM(${prevStart}7:${c}7))` };
    });
    ws.getCell('B10').value = 'YTD Pipeline Creation Trend';
    ws.getCell('C11').value = '2025 Pipeline Created';
    ws.getCell('C12').value = '2024 Pipeline Created';
    ws.getCell('C13').value = "YoY Growth vs. '24";
    // Mirrors for 2025 row (P-AA) = =P7..=AA7
    months2025.forEach((c) => {
      ws.getCell(`${c}11`).value = { formula: `IF(${c}7="","",${c}7)` };
    });
    // Mirrors for 2024 row in same columns (P-AA mirror D-O 2024 data)
    months2025.forEach((c, i) => {
      const sourceCol = months2024[i];
      ws.getCell(`${c}12`).value = { formula: `${sourceCol}7` };
    });
    // YoY row P-AA
    months2025.forEach((c) => {
      ws.getCell(`${c}13`).value = { formula: `IF(${c}11="","",(${c}11-${c}12)/${c}12)` };
    });
    changes.push(`  Added new worksheet: 4c. Ads Pipeline Created (hidden, empty scaffold)`);
  }
}

// ---------- Save ----------
await wb.xlsx.writeFile(TARGET);

console.log(`Cleanup applied to: ${path.basename(TARGET)}`);
console.log(`Changes (${changes.length}):`);
changes.forEach((c) => console.log(c));
