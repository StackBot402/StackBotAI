'use strict';
/*
 * Historical correction: account 298 (HiBid Customer Spotlight / "Seller
 * Spotlight") was rolled into the HiBid weekly bucket instead of Advertising
 * for all prior 2026 weeks, because dim.charge_account tagged it
 * category = 'Marketplace' while the Fixed Advertising weekly rule filters
 * on category = 'Advertising'.
 *
 * Per the new override in 00-account-overrides.mdc + revenue-categories.mdc,
 * account 298 belongs in Advertising. This script shifts the per-week totals
 * in weekly-comparisons.xlsx (column T already corrected by
 * fix-w2-advertising-spotlight.js for 5/3 week).
 *
 * Source-of-truth amounts pulled directly from the warehouse and hard-coded
 * here for auditability.
 */
const path = require('path');
const ExcelJS = require('exceljs');

const WEEKLY = path.join(__dirname, '..', 'spreadsheets', 'weekly-comparisons.xlsx');

// Weeks to correct. Amount = $ to move from HiBid (row 83) → Advertising (row 86).
// (Week of 5/3 already fixed by fix-w2-advertising-spotlight.js.)
const CORRECTIONS = [
  { startYmd: 20260222, amount: 5000.00, charges: '2/23 ($5k)' },
  { startYmd: 20260301, amount: 5000.00, charges: '3/2 ($5k)' },
  { startYmd: 20260308, amount: 10000.00, charges: '3/9 ($5k) + 3/13 ($5k)' },
  { startYmd: 20260315, amount: 5000.00, charges: '3/19 ($5k)' },
  { startYmd: 20260329, amount: 5000.00, charges: '4/1 ($5k)' },
];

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

function ymdFromDate(dt) {
  return dt.getUTCFullYear() * 10000 + (dt.getUTCMonth() + 1) * 100 + dt.getUTCDate();
}

(async () => {
  const wb = new ExcelJS.Workbook();
  await wb.xlsx.readFile(WEEKLY);
  const ws = wb.getWorksheet('Sheet1');
  if (!ws) throw new Error('Sheet1 missing');

  // Build a map of week-start ymd → column index from row 69
  const r69 = ws.getRow(69);
  const colByYmd = {};
  for (let c = 2; c <= 60; c++) {
    const v = r69.getCell(c).value;
    let dt = null;
    if (v instanceof Date) dt = v;
    else if (typeof v === 'object' && v && v.result instanceof Date) dt = v.result;
    else if (typeof v === 'number') {
      dt = new Date(Date.UTC(1899, 11, 30) + v * 86400000);
    }
    if (!dt) continue;
    colByYmd[ymdFromDate(dt)] = c;
  }

  const results = [];

  for (const corr of CORRECTIONS) {
    const col = colByYmd[corr.startYmd];
    if (!col) {
      results.push({ week: corr.startYmd, status: 'NOT_FOUND', note: 'week column not found in row 69' });
      continue;
    }
    const colLetter = letterOf(col);
    const hibidCell = ws.getRow(83).getCell(col);
    const advCell   = ws.getRow(86).getCell(col);

    if (isFormula(hibidCell.value) || isFormula(advCell.value)) {
      results.push({ week: corr.startYmd, status: 'SKIPPED_FORMULA', note: 'one of HiBid/Adv is a formula' });
      continue;
    }
    const oldHibid = getNumeric(hibidCell.value);
    const oldAdv   = getNumeric(advCell.value);
    if (oldHibid == null || oldAdv == null) {
      results.push({ week: corr.startYmd, status: 'SKIPPED_NONNUMERIC', oldHibid, oldAdv });
      continue;
    }
    const newHibid = oldHibid - corr.amount;
    const newAdv   = oldAdv   + corr.amount;
    setValueWithFmt(hibidCell, newHibid, REV_FMT);
    setValueWithFmt(advCell,   newAdv,   REV_FMT);
    results.push({
      week: corr.startYmd,
      col: colLetter,
      shift: corr.amount,
      hibid: { old: oldHibid, new: newHibid },
      adv:   { old: oldAdv,   new: newAdv   },
      charges: corr.charges,
    });
  }

  await wb.xlsx.writeFile(WEEKLY);

  console.log('=== Historical Customer Spotlight Reclassification (2026) ===\n');
  for (const r of results) {
    if (r.status) {
      console.log(`  ${r.week}  ${r.status}  ${r.note || ''}`);
    } else {
      console.log(
        `  week ${r.week} (col ${r.col}): charges = ${r.charges}; shift $${r.shift.toFixed(2)} HiBid→Adv`
      );
      console.log(`    HiBid       ${r.col}83: ${r.hibid.old.toFixed(2)} → ${r.hibid.new.toFixed(2)}`);
      console.log(`    Advertising ${r.col}86: ${r.adv.old.toFixed(2)} → ${r.adv.new.toFixed(2)}`);
    }
  }
  const totalShift = results.reduce((s, r) => s + (r.shift || 0), 0);
  console.log(`\n  Total shifted: $${totalShift.toFixed(2)} across ${results.filter((r) => r.shift).length} weeks`);
  console.log(`  Saved → ${WEEKLY}`);
})().catch((e) => { console.error(e); process.exit(1); });
