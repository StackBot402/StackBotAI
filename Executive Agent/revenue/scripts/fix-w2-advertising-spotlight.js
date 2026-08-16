'use strict';
/*
 * One-off correction: move $5,000 HiBid Customer Spotlight (Bright Star Antiques,
 * invoice 245402, 5/7/2026) from HiBid → Advertising for the week of 5/3–5/9/2026
 * in weekly-comparisons.xlsx.
 *
 * Rule update (see 00-account-overrides.mdc + revenue-categories.mdc) classifies
 * ca.id = 298 as Advertising business-side, even though the dim says Marketplace.
 *
 * Daily detail (daily-revenue-detail.xlsx) already has it in col V (Customer
 * Spotlight) on row 128 — no daily change needed.
 */
const path = require('path');
const ExcelJS = require('exceljs');

const WEEKLY = path.join(__dirname, '..', 'spreadsheets', 'weekly-comparisons.xlsx');

const W2_START_YMD = 20260503; // Sun 5/3/2026
const SHIFT = 5000.00;
const REV_FMT = '"$"#,##0.00;[Red]-"$"#,##0.00;""';

function letterOf(idx) {
  let s = '';
  let n = idx;
  while (n > 0) {
    const r = (n - 1) % 26;
    s = String.fromCharCode(65 + r) + s;
    n = Math.floor((n - 1) / 26);
  }
  return s;
}

function getNumeric(v) {
  if (v === null || v === undefined) return null;
  if (typeof v === 'number') return v;
  if (typeof v === 'object' && v.result !== undefined) {
    return typeof v.result === 'number' ? v.result : null;
  }
  return null;
}

function isFormula(v) {
  return typeof v === 'object' && v !== null && v.formula !== undefined;
}

function setValueWithFmt(cell, value, numFmt) {
  const baseStyle = cell.style ? JSON.parse(JSON.stringify(cell.style)) : {};
  cell.value = value;
  cell.style = { ...baseStyle, numFmt };
}

(async () => {
  const wb = new ExcelJS.Workbook();
  await wb.xlsx.readFile(WEEKLY);
  const ws = wb.getWorksheet('Sheet1');
  if (!ws) throw new Error('Sheet1 missing');

  // Locate W2 column on row 69 (week-start dates)
  const r69 = ws.getRow(69);
  let w2Col = null;
  for (let c = 2; c <= 60; c++) {
    const v = r69.getCell(c).value;
    let dt = null;
    if (v instanceof Date) dt = v;
    else if (typeof v === 'object' && v && v.result instanceof Date) dt = v.result;
    else if (typeof v === 'number') {
      dt = new Date(Date.UTC(1899, 11, 30) + v * 86400000);
    }
    if (!dt) continue;
    const ymd = dt.getUTCFullYear() * 10000 + (dt.getUTCMonth() + 1) * 100 + dt.getUTCDate();
    if (ymd === W2_START_YMD) { w2Col = c; break; }
  }
  if (!w2Col) throw new Error(`Could not find week-start ${W2_START_YMD} in row 69`);
  const colLetter = letterOf(w2Col);
  console.log(`W2 column: ${colLetter} (index ${w2Col})`);

  // Row 83 = HiBid, Row 86 = Advertising
  const hibidCell = ws.getRow(83).getCell(w2Col);
  const advCell   = ws.getRow(86).getCell(w2Col);

  if (isFormula(hibidCell.value)) throw new Error(`Row 83 (HiBid) is a formula — aborting`);
  if (isFormula(advCell.value))   throw new Error(`Row 86 (Advertising) is a formula — aborting`);

  const oldHibid = getNumeric(hibidCell.value);
  const oldAdv   = getNumeric(advCell.value);
  if (oldHibid == null) throw new Error('HiBid value not numeric');
  if (oldAdv   == null) throw new Error('Advertising value not numeric');

  const newHibid = oldHibid - SHIFT;
  const newAdv   = oldAdv   + SHIFT;

  console.log(`HiBid       ${colLetter}83: ${oldHibid.toFixed(2)} → ${newHibid.toFixed(2)}`);
  console.log(`Advertising ${colLetter}86: ${oldAdv.toFixed(2)} → ${newAdv.toFixed(2)}`);

  setValueWithFmt(hibidCell, newHibid, REV_FMT);
  setValueWithFmt(advCell,   newAdv,   REV_FMT);

  // Row 88 (Total) and Row 90 (Net Revenue) are formulas — they'll recompute on open.
  // Verify they're still formulas.
  const totalCell = ws.getRow(88).getCell(w2Col);
  const netCell   = ws.getRow(90).getCell(w2Col);
  console.log(`Total       ${colLetter}88: formula=${isFormula(totalCell.value) ? totalCell.value.formula : '(not formula!)'}`);
  console.log(`Net Revenue ${colLetter}90: formula=${isFormula(netCell.value)   ? netCell.value.formula   : '(not formula!)'}`);

  await wb.xlsx.writeFile(WEEKLY);
  console.log(`\nSaved → ${WEEKLY}`);
})().catch((e) => { console.error(e); process.exit(1); });
