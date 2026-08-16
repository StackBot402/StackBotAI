'use strict';
/*
 * Weekly revenue update — Sun Aug 16 2026 run (Sunday cadence).
 * Target week: Sun Aug 9 – Sat Aug 15 2026 (W16)
 * Prior  week: Sun Aug 2 – Sat Aug 8 2026 (W15 refresh)
 *
 * Data pulled via user-hibid-mcp warehouse run_query tool.
 * OSP (ca.id=331) folded into Advertising weekly bucket per standing policy.
 *
 * JGM 1st-of-month check: N/A this run (neither week contains the 1st).
 */
const path = require('path');
const fs = require('fs');
const ExcelJS = require('exceljs');

const DAILY = path.join(__dirname, '..', 'spreadsheets', 'daily-revenue-detail.xlsx');
const WEEKLY = path.join(__dirname, '..', 'spreadsheets', 'weekly-comparisons.xlsx');

// === Daily warehouse data (Aug 2 – Aug 15, 2026) ===
// Schema: [dt, afl, afcloud, cloud_storage, hb_gmv, hb_cc_auth, hb_bidder, hb_setup,
//          insertion, premium, listing_only, hb_browser, hb_featured, fb_social,
//          cat_banners, home_page, custom_email, cat_email, cust_spotlight,
//          email_banners, hardware, af360, osp]
const DAILY_DATA = [
  [20260802, 11230.00,  440.00,  513.45,  78532.82,  4197.80, 26188.91, 2197.50, 1400.00,  700.00,  975.00,    0.00,      0.00,    0.00,    0.00, 0.00,    0.00,    0.00,    0.00, 0.00,  0.00,  8285.00,    0.00],
  [20260803, 11806.29,  470.00,  651.67,  90924.34,  4736.30, 22567.65,  975.00,  900.00,  100.00,  195.00, 1380.00,  77615.00, 1980.00, 1190.00, 0.00, 6000.00,    0.00,    0.00, 0.00,  0.00,  8050.00, 1000.00],
  [20260804, 13656.29,  160.00, 1180.70,  82156.06,  7078.00, 28813.50,  400.00,  700.00,  400.00,  585.00, 3360.00,     40.00,  990.00, 2380.00, 0.00,    0.00,  750.00,    0.00, 0.00,  0.00,  7765.00, 5000.00],
  [20260805, 14105.00,  360.00,  460.06,  92205.56,  5043.00, 31189.72, 1650.00,  800.00,  700.00,  390.00, 1185.00,      0.00, 1980.00, 1190.00, 0.00, 8000.00, 3750.00,    0.00, 0.00,  0.00,  6035.00, 1500.00],
  [20260806, 15404.52,  220.00,  324.04,  99083.97,  4488.00, 26490.75, 1575.00,  600.00,  700.00,  780.00,  195.00,    100.00,    0.00, 1190.00, 0.00, 7500.00,  750.00,    0.00, 0.00,  0.00,  7717.09, 1500.00],
  [20260807, 17065.00,  475.00,  610.10,  96830.51,  6890.00, 33276.42, 2250.00, 1600.00, 1200.00,  780.00,  195.00,      0.00,  990.00, 1785.00, 0.00, 1000.00,    0.00, 5000.00, 0.00,  0.00,  7040.00, 3500.00],
  [20260808, 12470.00,    0.00,  513.83,  79856.79,  4593.00, 24831.75, 2825.00,  500.00,  100.00,    0.00,  195.00,      0.00,    0.00,    0.00, 0.00,    0.00,    0.00,    0.00, 0.00,  0.00,  6975.00,    0.00],
  [20260809, 12710.00,  440.00, 1507.99, 100932.86,  5888.00, 29641.00, 1575.00, 1200.00,  600.00,    0.00,    0.00,      0.00,    0.00,    0.00, 0.00,    0.00,    0.00,    0.00, 0.00,  0.00,  6350.00,    0.00],
  [20260810, 13207.90,    0.00,  237.15,  58975.09,  4366.00, 21501.00, 1200.00, 1900.00, 1400.00,  390.00, 1770.00,  62110.00,    0.00, 2975.00, 0.00, 1500.00,  750.00,    0.00, 0.00,  0.00,  5830.00,    0.00],
  [20260811,  8905.00,  240.00,  258.74,  51765.11,  3956.00, 22707.50, 1950.00, 1000.00,  400.00,    0.00, 1380.00,    110.00,  990.00,  595.00, 0.00, 9000.00, 1500.00,    0.00, 0.00,  0.00,  7130.00, 1500.00],
  [20260812, 15060.00,  120.00,  425.52,  40314.23,  4199.00, 23608.75,  450.00,  900.00,    0.00,  585.00,  390.00,      0.00,  990.00, 1190.00, 0.00, 8000.00, 2250.00, 5000.00, 0.00,  0.00,  9673.06, 1000.00],
  [20260813, 10145.97,  390.00,  247.08,  67401.35,  3621.60, 21612.82, 1192.50, 1000.00,  500.00,    0.00, 1380.00,      0.00,    0.00,  595.00, 0.00, 5000.00,    0.00,    0.00, 0.00,  0.00,  8710.00,  500.00],
  [20260814, 10400.00,   40.00,  173.39,  55613.53,  3268.00, 18071.25, 1275.00,  700.00,  100.00,  780.00, 1185.00,      0.00,  990.00,  595.00, 0.00, 3500.00,  750.00,    0.00, 0.00,  0.00,  7980.65,  500.00],
  [20260815, 12460.00,  375.00,  821.72, 122333.96,  6730.00, 31373.27, 1875.00, 1600.00,  600.00, 1170.00,  195.00,      0.00,    0.00,    0.00, 0.00,    0.00,    0.00,    0.00, 0.00,  0.00,  7380.00,    0.00],
];

const DAILY_COLS_2026 = [
  'C', 'D', 'E',
  'G', 'H', 'I', 'J',
  'K', 'L', 'M',
  'O', 'P', 'Q',
  'R', 'S', 'T', 'U', 'V',
  'W', 'X',
  'Y',
  'Z',
];
const DAILY_LABELS = [
  'AFL', 'AFCloud', 'CloudData',
  'HB GMV', 'HB CCAuth', 'HB Bidder', 'HB Setup',
  'Insertion', 'Premium', 'ListingOnly',
  'HB Browser', 'HB Featured', 'FB Social',
  'CatBanner', 'HomePage', 'CustEmail', 'CatEmail', 'CustSpot',
  'EmailBan', 'Hardware',
  'AF360',
  'OSP',
];

const DAILY_CREDITS_COL = 'AA';
const NET_FORMULA = (r) =>
  `C${r}+D${r}+E${r}+F${r}+O${r}+P${r}+Q${r}+R${r}+S${r}+T${r}+U${r}+V${r}+W${r}+X${r}+Y${r}+Z${r}-AA${r}`;

const DAILY_CREDITS = {
  20260802: 3.73,     20260803: 2527.12,  20260804: 2415.97,  20260805: 3580.17,
  20260806: 5269.99,  20260807: 1429.94,  20260808: 2.91,     20260809: 1.50,
  20260810: 10282.39, 20260811: 4483.12,  20260812: 4864.22,  20260813: 4536.48,
  20260814: 4674.78,  20260815: 4.78,
};

// No new manual overrides this run — JGM 8/1 caught up in warehouse.
const DAILY_OVERRIDES = {};

// === Weekly key metrics & revenue buckets ===
// W15 refresh (8/2-8/8) — billing unchanged; auction key metrics caught up.
// W16 target (8/9-8/15)
const WEEKLY_W15 = {
  startYmd: 20260802,
  gmv: 47667211.91,
  thv: 98245571.22,
  gmvExclRe: 46409083.98,
  thvExclRe: 72813123.79,
  lotsSold: 615338,
  totalLots: 1131257,
  hibid: 875952.35,
  af: 102115.95,
  af360: 51867.09,
  advertising: 65435.00,
  featured: 77755.00,
  credits: 15229.83,
};
const WEEKLY_W16 = {
  startYmd: 20260809,
  gmv: 48386478.41,
  thv: 96248801.84,
  gmvExclRe: 47694781.36,
  thvExclRe: 76995509.80,
  lotsSold: 626936,
  totalLots: 1072449,
  hibid: 722222.82,
  af: 88165.46,
  af360: 53053.71,
  advertising: 55970.00, // includes OSP $3,500
  featured: 62220.00,
  credits: 28847.27,
};

const REV_FMT = '"$"#,##0.00;[Red]-"$"#,##0.00;""';
const REV_FMT_DAILY = '"$"#,##0.00';
const CREDITS_FMT = '"$"#,##0.00;[Red]-"$"#,##0.00;""';
const GMV_FMT = '"$"#,##0_);[Red]("$"#,##0)';
const COUNT_FMT = '#,##0';
const ASP_FMT = '"$"#,##0.00;[Red]-"$"#,##0.00;""';
const PCT_FMT = '0.00%';

const REVENUE_NEG_DELTA_THRESHOLD = 5.0;
const KEY_METRIC_PCT_THRESHOLD = 0.02;

const changes = [];
const reconciliations = [];

function getNumeric(cellValue) {
  if (cellValue === null || cellValue === undefined) return 0;
  if (typeof cellValue === 'number') return cellValue;
  if (typeof cellValue === 'object' && cellValue.formula) {
    return typeof cellValue.result === 'number' ? cellValue.result : NaN;
  }
  if (typeof cellValue === 'object' && cellValue.result !== undefined) {
    return typeof cellValue.result === 'number' ? cellValue.result : NaN;
  }
  return NaN;
}

function isFormula(cellValue) {
  return typeof cellValue === 'object' && cellValue !== null && cellValue.formula !== undefined;
}

function setCellValueWithFmt(cell, value, numFmt) {
  const baseStyle = cell.style ? JSON.parse(JSON.stringify(cell.style)) : {};
  cell.value = value;
  cell.style = { ...baseStyle, numFmt };
}

function ymdToRow2026(ymd) {
  const y = Math.floor(ymd / 10000);
  const m = Math.floor((ymd % 10000) / 100);
  const d = ymd % 100;
  if (y !== 2026) throw new Error(`Year ${y} not handled`);
  const dt = new Date(Date.UTC(2026, m - 1, d));
  const start = new Date(Date.UTC(2026, 0, 1));
  const dayOfYear = Math.round((dt - start) / 86400000) + 1;
  return dayOfYear + 1;
}

function applyRevenueCellPolicy(file, sheet, cell, label, newVal, fmt = REV_FMT_DAILY, force = false) {
  const cellAddr = cell.address;
  const oldVal = cell.value;
  if (isFormula(oldVal)) {
    const computed = getNumeric(oldVal);
    const approxMatch = Number.isFinite(computed) && Math.abs(computed - newVal) < 0.005;
    changes.push({
      file,
      sheet,
      cell: cellAddr,
      label,
      oldVal: `=${oldVal.formula}`,
      newVal,
      delta: null,
      action: 'PRESERVED_FORMULA',
      reason: approxMatch
        ? 'formula ≈ warehouse (redundant override — left for audit trail)'
        : 'cell contains formula',
    });
    if (approxMatch) {
      reconciliations.push({
        cell: cellAddr,
        formula: oldVal.formula,
        warehouse: newVal,
        status: 'REDUNDANT_OVERRIDE',
        note: 'Warehouse caught up to manual addition; formula left in place',
      });
    }
    return;
  }
  const oldNum = getNumeric(oldVal);
  const delta = newVal - (oldNum || 0);
  const adelta = Math.abs(delta);

  if (adelta < 0.005) return;
  if ((oldVal === null || oldVal === undefined || oldNum === 0) && newVal === 0) return;
  if ((oldVal === null || oldVal === undefined || oldNum === 0) && newVal !== 0) {
    setCellValueWithFmt(cell, newVal, fmt);
    changes.push({ file, sheet, cell: cellAddr, label, oldVal: '(empty)', newVal, delta, action: 'WRITE_NEW', reason: 'empty cell, warehouse has data' });
    return;
  }
  if (delta > 0) {
    setCellValueWithFmt(cell, newVal, fmt);
    changes.push({ file, sheet, cell: cellAddr, label, oldVal: oldNum, newVal, delta, action: 'WRITE_POSITIVE_DELTA', reason: 'data caught up' });
    return;
  }
  if (adelta <= REVENUE_NEG_DELTA_THRESHOLD || force) {
    setCellValueWithFmt(cell, newVal, fmt);
    changes.push({ file, sheet, cell: cellAddr, label, oldVal: oldNum, newVal, delta, action: force ? 'WRITE_RECLASSIFY' : 'WRITE_SMALL_NEG', reason: force ? 'user-directed bucket reclassification' : `neg delta within $${REVENUE_NEG_DELTA_THRESHOLD}` });
    return;
  }
  changes.push({ file, sheet, cell: cellAddr, label, oldVal: oldNum, newVal, delta, action: 'FLAG_LARGE_NEG', reason: `negative delta $${adelta.toFixed(2)} > threshold; not auto-applied` });
}

function applyKeyMetricPolicy(file, sheet, cell, label, newVal, fmt) {
  const cellAddr = cell.address;
  const oldVal = cell.value;
  if (isFormula(oldVal)) {
    changes.push({ file, sheet, cell: cellAddr, label, oldVal: `=${oldVal.formula}`, newVal, delta: null, action: 'PRESERVED_FORMULA', reason: 'cell contains formula' });
    return;
  }
  const oldNum = getNumeric(oldVal);
  const delta = newVal - (oldNum || 0);

  if (Math.abs(delta) < 0.5) return;
  if (oldVal === null || oldVal === undefined || oldNum === 0) {
    setCellValueWithFmt(cell, newVal, fmt);
    changes.push({ file, sheet, cell: cellAddr, label, oldVal: '(empty)', newVal, delta, action: 'WRITE_NEW', reason: 'empty cell, warehouse has data' });
    return;
  }
  const pct = Math.abs(delta) / Math.abs(oldNum);
  if (pct < KEY_METRIC_PCT_THRESHOLD) {
    setCellValueWithFmt(cell, newVal, fmt);
    changes.push({ file, sheet, cell: cellAddr, label, oldVal: oldNum, newVal, delta, action: 'WRITE_WITHIN_TOLERANCE', reason: `delta ${(pct * 100).toFixed(2)}% within 2%` });
    return;
  }
  if (delta > 0) {
    setCellValueWithFmt(cell, newVal, fmt);
    changes.push({ file, sheet, cell: cellAddr, label, oldVal: oldNum, newVal, delta, action: 'WRITE_KEYMETRIC_CAUGHT_UP', reason: `delta ${(pct * 100).toFixed(2)}% > 2% but positive — auction data caught up` });
    return;
  }
  changes.push({ file, sheet, cell: cellAddr, label, oldVal: oldNum, newVal, delta, action: 'FLAG_LARGE_NEG_KEYMETRIC', reason: `negative delta ${(pct * 100).toFixed(2)}% — not auto-applied` });
}

(async () => {
  console.log('=== Updating daily-revenue-detail.xlsx ===');
  const wbDaily = new ExcelJS.Workbook();
  await wbDaily.xlsx.readFile(DAILY);
  const ws2026 = wbDaily.getWorksheet('2026');
  if (!ws2026) throw new Error('2026 sheet missing');

  const zHeaderCell = ws2026.getRow(1).getCell('Z');
  const alreadyMigrated =
    typeof zHeaderCell.value === 'string' && zHeaderCell.value.toLowerCase().includes('onboarding');

  if (!alreadyMigrated) {
    console.log('  Performing structural migration: insert OSP column Z');
    const lastRow = ws2026.rowCount;
    const saved = [];
    for (let r = 1; r <= lastRow; r++) {
      const row = ws2026.getRow(r);
      const zCell = row.getCell('Z');
      const aaCell = row.getCell('AA');
      saved.push({
        r,
        zVal: zCell.value,
        zStyle: zCell.style ? JSON.parse(JSON.stringify(zCell.style)) : null,
        aaVal: aaCell.value,
        aaStyle: aaCell.style ? JSON.parse(JSON.stringify(aaCell.style)) : null,
      });
    }
    const colZ = ws2026.getColumn('Z');
    const colAA = ws2026.getColumn('AA');
    const zWidth = colZ.width;
    const aaWidth = colAA.width;

    ws2026.getRow(1).getCell('Z').value = 'Onboarding Success Pkg (CB)';
    const yHeaderStyle = ws2026.getRow(1).getCell('Y').style;
    if (yHeaderStyle) {
      ws2026.getRow(1).getCell('Z').style = JSON.parse(JSON.stringify(yHeaderStyle));
    }
    ws2026.getRow(1).getCell('AA').value = saved[0].zVal;
    if (saved[0].zStyle) ws2026.getRow(1).getCell('AA').style = saved[0].zStyle;
    ws2026.getRow(1).getCell('AB').value = saved[0].aaVal;
    if (saved[0].aaStyle) ws2026.getRow(1).getCell('AB').style = saved[0].aaStyle;

    for (const s of saved) {
      if (s.r === 1) continue;
      const row = ws2026.getRow(s.r);
      const aaCell = row.getCell('AA');
      aaCell.value = s.zVal;
      if (s.zStyle) aaCell.style = s.zStyle;
      const abCell = row.getCell('AB');
      if (s.aaVal && typeof s.aaVal === 'object' && s.aaVal.formula) {
        abCell.value = { formula: NET_FORMULA(s.r) };
      } else {
        abCell.value = s.aaVal;
      }
      if (s.aaStyle) abCell.style = s.aaStyle;
      const zCell = row.getCell('Z');
      zCell.value = null;
      const yStyle = row.getCell('Y').style;
      if (yStyle) zCell.style = JSON.parse(JSON.stringify(yStyle));
    }
    if (zWidth) ws2026.getColumn('AA').width = zWidth;
    if (aaWidth) ws2026.getColumn('AB').width = aaWidth;
    const yWidth = ws2026.getColumn('Y').width;
    if (yWidth) ws2026.getColumn('Z').width = yWidth;
    changes.push({ file: 'daily', sheet: '2026', cell: 'Z1', label: 'STRUCTURAL', oldVal: 'Credits & Reversals', newVal: 'Onboarding Success Pkg (CB)', delta: null, action: 'INSERT_COLUMN_Z_OSP', reason: 'shifted Credits Z->AA, Net Billed AA->AB' });
  } else {
    console.log('  OSP column already present at Z — skipping migration.');
  }

  for (const dayRow of DAILY_DATA) {
    const ymd = dayRow[0];
    const row = ymdToRow2026(ymd);
    const wsRow = ws2026.getRow(row);
    for (let i = 0; i < DAILY_COLS_2026.length; i++) {
      const col = DAILY_COLS_2026[i];
      const newVal = dayRow[i + 1];
      const cell = wsRow.getCell(col);
      applyRevenueCellPolicy('daily', '2026', cell, `${col} ${DAILY_LABELS[i]} ${ymd}`, newVal, REV_FMT_DAILY);
    }
    const credCell = wsRow.getCell(DAILY_CREDITS_COL);
    const credVal = DAILY_CREDITS[ymd] ?? 0;
    applyRevenueCellPolicy('daily', '2026', credCell, `${DAILY_CREDITS_COL} Credits ${ymd}`, credVal, CREDITS_FMT);

    const ov = DAILY_OVERRIDES[ymd];
    if (ov) {
      const cell = wsRow.getCell(ov.col);
      const oldVal = cell.value;
      const oldNum = getNumeric(oldVal);
      setCellValueWithFmt(cell, { formula: ov.formula }, REV_FMT_DAILY);
      changes.push({
        file: 'daily',
        sheet: '2026',
        cell: cell.address,
        label: ov.label,
        oldVal: oldNum,
        newVal: `=${ov.formula}`,
        delta: 9250,
        action: 'WRITE_MANUAL_OVERRIDE',
        reason: ov.reason,
      });
    }
  }

  await wbDaily.xlsx.writeFile(DAILY);
  console.log(`  saved -> ${DAILY}`);

  console.log('\n=== Updating weekly-comparisons.xlsx ===');
  const wbWeekly = new ExcelJS.Workbook();
  await wbWeekly.xlsx.readFile(WEEKLY);
  const ws = wbWeekly.getWorksheet('Sheet1');

  const r69 = ws.getRow(69);
  let w15Col = null;
  let w16Col = null;
  for (let c = 2; c <= 60; c++) {
    const v = r69.getCell(c).value;
    let dt = null;
    if (v instanceof Date) dt = v;
    else if (typeof v === 'object' && v && v.result instanceof Date) dt = v.result;
    else if (typeof v === 'number') dt = new Date(Date.UTC(1899, 11, 30) + v * 86400000);
    if (!dt) continue;
    const ymd = dt.getUTCFullYear() * 10000 + (dt.getUTCMonth() + 1) * 100 + dt.getUTCDate();
    if (ymd === WEEKLY_W15.startYmd) w15Col = c;
    if (ymd === WEEKLY_W16.startYmd) w16Col = c;
  }
  console.log(`  W15 col=${w15Col}, W16 col=${w16Col}`);
  if (!w15Col || !w16Col) throw new Error('Could not locate W15/W16 columns in row 69');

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

  function updateWeekCol(col, week, label) {
    const colLetter = letterOf(col);
    const items = [
      { row: 72, val: week.gmv,         fmt: GMV_FMT,     lab: `${label} GMV`,                    kind: 'metric' },
      { row: 73, val: week.thv,         fmt: GMV_FMT,     lab: `${label} THV`,                    kind: 'metric' },
      { row: 74, val: week.gmvExclRe,   fmt: GMV_FMT,     lab: `${label} GMV (excl r/e)`,         kind: 'metric' },
      { row: 75, val: week.thvExclRe,   fmt: GMV_FMT,     lab: `${label} THV (excl r/e)`,         kind: 'metric' },
      { row: 76, val: week.lotsSold,    fmt: COUNT_FMT,   lab: `${label} Lots Sold`,              kind: 'metric' },
      { row: 77, val: week.totalLots,   fmt: COUNT_FMT,   lab: `${label} Total Lots`,             kind: 'metric' },
      { row: 83, val: week.hibid,       fmt: REV_FMT,     lab: `${label} HiBid`,                  kind: 'rev' },
      { row: 84, val: week.af,          fmt: REV_FMT,     lab: `${label} Auction Flex`,           kind: 'rev' },
      { row: 85, val: week.af360,       fmt: REV_FMT,     lab: `${label} AF360`,                  kind: 'rev' },
      { row: 86, val: week.advertising, fmt: REV_FMT,     lab: `${label} Advertising (incl OSP)`, kind: 'rev' },
      { row: 87, val: week.featured,    fmt: REV_FMT,     lab: `${label} Featured`,               kind: 'rev' },
      { row: 89, val: week.credits,     fmt: CREDITS_FMT, lab: `${label} Credits`,                kind: 'rev' },
    ];
    for (const it of items) {
      const cell = ws.getRow(it.row).getCell(col);
      if (it.kind === 'metric') {
        applyKeyMetricPolicy('weekly', 'Sheet1', cell, it.lab, it.val, it.fmt);
      } else {
        const force = it.row === 85 || it.row === 86;
        applyRevenueCellPolicy('weekly', 'Sheet1', cell, it.lab, it.val, it.fmt, force);
        if (!isFormula(cell.value)) {
          const baseStyle = cell.style ? JSON.parse(JSON.stringify(cell.style)) : {};
          cell.style = { ...baseStyle, numFmt: it.fmt };
        }
      }
    }
    const formulaRows = [
      { row: 78, formula: `${colLetter}76/${colLetter}77`, fmt: PCT_FMT, lab: 'Close Rate' },
      { row: 79, formula: `${colLetter}72/${colLetter}76`, fmt: ASP_FMT, lab: 'ASP' },
      { row: 80, formula: `${colLetter}74/${colLetter}75`, fmt: PCT_FMT, lab: 'GMV/THV' },
      { row: 88, formula: `SUM(${colLetter}83:${colLetter}87)`, fmt: REV_FMT, lab: 'Total' },
      { row: 90, formula: `${colLetter}88-${colLetter}89`, fmt: REV_FMT, lab: 'Net Revenue' },
    ];
    for (const fr of formulaRows) {
      const cell = ws.getRow(fr.row).getCell(col);
      if (!isFormula(cell.value)) {
        const baseStyle = cell.style ? JSON.parse(JSON.stringify(cell.style)) : {};
        cell.value = { formula: fr.formula };
        cell.style = { ...baseStyle, numFmt: fr.fmt };
        changes.push({ file: 'weekly', sheet: 'Sheet1', cell: cell.address, label: `${label} ${fr.lab} (formula row)`, oldVal: '(empty)', newVal: `=${fr.formula}`, delta: null, action: 'WRITE_FORMULA', reason: 'formula row was missing' });
      }
    }
  }

  updateWeekCol(w15Col, WEEKLY_W15, 'W15 (8/2)');
  updateWeekCol(w16Col, WEEKLY_W16, 'W16 (8/9)');

  await wbWeekly.xlsx.writeFile(WEEKLY);
  console.log(`  saved -> ${WEEKLY}`);

  console.log('\n=== James G Murphy 1st-of-month check ===');
  console.log('  N/A this run — target week 8/9–8/15 and prior week 8/2–8/8 do not contain the 1st.');

  console.log('\n=== Change Summary ===');
  if (changes.length === 0) {
    console.log('  No changes applied.');
  } else {
    const byAction = {};
    for (const ch of changes) {
      (byAction[ch.action] ||= []).push(ch);
    }
    for (const action of Object.keys(byAction).sort()) {
      console.log(`\n  -- ${action} (${byAction[action].length}) --`);
      for (const ch of byAction[action]) {
        const oldS = ch.oldVal === '(empty)' ? '(empty)' : (typeof ch.oldVal === 'number' ? ch.oldVal.toFixed(2) : ch.oldVal);
        const newS = typeof ch.newVal === 'number' ? ch.newVal.toFixed(2) : ch.newVal;
        const delta = ch.delta == null ? '' : ` D=${ch.delta > 0 ? '+' : ''}${typeof ch.delta === 'number' ? ch.delta.toFixed(2) : ch.delta}`;
        console.log(`    [${ch.file}] ${ch.cell.padEnd(6)} ${ch.label.padEnd(40)} ${oldS} -> ${newS}${delta}  (${ch.reason})`);
      }
    }
  }

  if (reconciliations.length) {
    console.log('\n=== Reconciliation Flags ===');
    for (const r of reconciliations) {
      console.log(`  ${r.cell} =${r.formula} ↔ warehouse ${r.warehouse} [${r.status}] ${r.note}`);
    }
  }

  const w16Gross = WEEKLY_W16.hibid + WEEKLY_W16.af + WEEKLY_W16.af360 + WEEKLY_W16.advertising + WEEKLY_W16.featured;
  const w15Gross = WEEKLY_W15.hibid + WEEKLY_W15.af + WEEKLY_W15.af360 + WEEKLY_W15.advertising + WEEKLY_W15.featured;
  const w16Net = w16Gross - WEEKLY_W16.credits;
  const w15Net = w15Gross - WEEKLY_W15.credits;

  const logPath = path.join(__dirname, '..', 'last-run-log.json');
  fs.writeFileSync(logPath, JSON.stringify({
    runAt: new Date().toISOString(),
    targetWeek: '2026-08-09..2026-08-15',
    priorWeek: '2026-08-02..2026-08-08',
    murphy: {
      status: 'N/A',
      note: 'Neither refresh week contains the 1st of the month',
    },
    weeklyTotals: {
      W15: { gross: w15Gross, credits: WEEKLY_W15.credits, net: w15Net },
      W16: { gross: w16Gross, credits: WEEKLY_W16.credits, net: w16Net },
    },
    reconciliations,
    changes,
  }, null, 2));
  console.log(`\n  Audit log -> ${logPath}`);
  console.log(`\n  W16 Gross $${w16Gross.toFixed(2)} | Credits $${WEEKLY_W16.credits.toFixed(2)} | Net $${w16Net.toFixed(2)}`);
  console.log(`  W15 Gross $${w15Gross.toFixed(2)} | Credits $${WEEKLY_W15.credits.toFixed(2)} | Net $${w15Net.toFixed(2)}`);
})().catch((e) => {
  console.error(e);
  process.exit(1);
});
