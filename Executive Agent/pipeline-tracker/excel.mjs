/**
 * Excel export styled like the original Q2 weekly pipeline workbook.
 * HTML in build.mjs keeps the newer white/navy look; this file is Aptos Narrow + navy #002060.
 */
import ExcelJS from 'exceljs';
import { injectCharts } from './inject-charts.mjs';

const FONT = 'Aptos Narrow';
const NAVY = 'FF002060';
const YELLOW = 'FFF7F8CA';
const STATUS = {
  'On Track': { fill: 'FFC6EFCE', font: 'FF006100' },
  Watch: { fill: 'FFFFEB9C', font: 'FF9C5700' },
  Behind: { fill: 'FFFFC7CE', font: 'FF9C0006' },
};

const FMT_USD = '_("$"* #,##0_);_("$"* (#,##0);_("$"* "-"??_);_(@_)';
const FMT_USDK = '_("$"* #,##0.0_);_("$"* (#,##0.0);_("$"* "-"??_);_(@_)';
const FMT_BUDGET = '"$"#,##0_);[Red]("$"#,##0)';
const FMT_SUMMARY_K = '"$"#,##0';
const FMT_PCT = '0%';
const FMT_COUNT = '0';
const FMT_COV = '0.00';

function xlFont(extra = {}) {
  return { name: FONT, size: 11, color: { theme: 1 }, ...extra };
}

function navyFill() {
  return { type: 'pattern', pattern: 'solid', fgColor: { argb: NAVY } };
}

function excelDate(ymd) {
  const [y, m, d] = ymd.split('-').map(Number);
  return new Date(y, m - 1, d);
}

function hideGrid(ws) {
  ws.views = [{ state: 'normal', showGridLines: false, zoomScale: 85, zoomScaleNormal: 85 }];
}

function navyHeaderCell(cell, value) {
  cell.value = value;
  cell.font = xlFont({ bold: true, color: { theme: 0 } });
  cell.fill = navyFill();
  cell.alignment = { horizontal: 'center', vertical: 'middle' };
}

function writeTitle(ws, title, subtitle) {
  ws.getCell('B2').value = title;
  ws.getCell('B2').font = xlFont({ bold: true });
  if (subtitle) {
    ws.getCell('B3').value = subtitle;
    ws.getCell('B3').font = xlFont({ italic: true });
  }
}

function writeBudget(ws, label, value, fmt, row = 5) {
  const lab = ws.getCell(row, 2);
  lab.value = label;
  lab.font = xlFont({ bold: true });
  const val = ws.getCell(row, 4);
  val.value = value;
  val.numFmt = fmt;
  val.font = xlFont();
}

function writeWeekBand(ws, snap, headerRow, dateRow) {
  snap.weeks.forEach((w, i) => {
    const col = 4 + i;
    navyHeaderCell(ws.getRow(headerRow).getCell(col), `Week ${w.week}`);
    const d = ws.getRow(dateRow).getCell(col);
    d.value = excelDate(w.start);
    d.numFmt = 'd-mmm';
    d.font = xlFont();
    d.alignment = { horizontal: 'center' };
  });
}

function writeMonthBand(ws, months, headerRow = 5) {
  months.forEach((m, i) => {
    const cell = ws.getRow(headerRow).getCell(4 + i);
    navyHeaderCell(cell, new Date(2026, i, 1));
    cell.numFmt = '[$-409]mmm-yy;@';
  });
}

function setWeekWidths(ws, { gutter = 6.3, label = 22.6, week = 9.7 } = {}) {
  ws.getColumn(2).width = gutter;
  ws.getColumn(3).width = label;
  for (let c = 4; c <= 16; c++) ws.getColumn(c).width = week;
}

function setYtdWidths(ws, label = 26.6, month = 10) {
  ws.getColumn(2).width = 6;
  ws.getColumn(3).width = label;
  for (let c = 4; c <= 15; c++) ws.getColumn(c).width = month;
}

function sectionB(ws, row, text) {
  const cell = ws.getCell(row, 2);
  cell.value = text;
  cell.font = xlFont({ bold: true });
}

function labelC(ws, row, text, extra = {}) {
  const cell = ws.getCell(row, 3);
  cell.value = text;
  cell.font = xlFont(extra);
}

function weekVals(ws, row, values, { fmt, italic, gray, bold, center = true } = {}) {
  const fontExtra = {
    italic: Boolean(italic),
    bold: Boolean(bold),
    color: gray ? { argb: 'FF808080' } : { theme: 1 },
  };
  values.forEach((v, i) => {
    if (v == null) return;
    const cell = ws.getCell(row, 4 + i);
    cell.value = v;
    if (fmt) cell.numFmt = fmt;
    cell.font = xlFont(fontExtra);
    if (center) cell.alignment = { horizontal: 'center' };
  });
}

function pickWeeks(snap, key) {
  return snap.weeks.map((w) => w[key]);
}

function note(ws, row, text, lastCol = 16) {
  ws.mergeCells(row, 2, row, lastCol);
  const cell = ws.getCell(row, 2);
  cell.value = text;
  cell.font = xlFont({ italic: true, color: { argb: 'FF808080' } });
}

const FAINT_BORDER = { style: 'thin', color: { argb: 'FFD0D0D0' } };
const LIGHT_GRAY = 'FFF2F2F2';

function faintBorder(cell) {
  const existing = cell.border || {};
  cell.border = {
    top: existing.top || FAINT_BORDER,
    left: existing.left || FAINT_BORDER,
    bottom: existing.bottom || FAINT_BORDER,
    right: existing.right || FAINT_BORDER,
  };
}

function borderTextCells(ws) {
  ws.eachRow((row) => {
    row.eachCell({ includeEmpty: false }, (cell) => faintBorder(cell));
  });
}

function fillHeaderRow(ws, rowNum, fromCol, toCol) {
  for (let c = fromCol; c <= toCol; c++) {
    const cell = ws.getCell(rowNum, c);
    cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: LIGHT_GRAY } };
    faintBorder(cell);
  }
}

function underlineRange(ws, row, fromCol, toCol) {
  for (let c = fromCol; c <= toCol; c++) {
    const cell = ws.getCell(row, c);
    cell.border = {
      ...(cell.border || {}),
      bottom: { style: 'thin', color: { argb: 'FF000000' } },
    };
  }
}

function grayItalicRow(ws, rowNum, fromCol, toCol) {
  for (let c = fromCol; c <= toCol; c++) {
    const cell = ws.getCell(rowNum, c);
    cell.font = xlFont({
      italic: true,
      bold: Boolean(cell.font?.bold),
      color: { argb: 'FF808080' },
    });
  }
}

function writeSummarySheet(wb, snap) {
  const ws = wb.addWorksheet('Summary');
  hideGrid(ws);
  ws.getColumn(2).width = 9.14;
  ws.getColumn(3).width = 3.14;
  ws.getColumn(4).width = 20.71;
  for (let c = 5; c <= 10; c++) ws.getColumn(c).width = 14.14;

  const meta = [
    ['C2', "Today's Date"],
    ['C3', 'Week'],
    ['C4', '% of Qtr Complete'],
  ];
  meta.forEach(([addr, label]) => {
    ws.getCell(addr).value = label;
    ws.getCell(addr).font = xlFont();
  });

  const dateCell = ws.getCell('E2');
  dateCell.value = { formula: 'TODAY()' };
  dateCell.numFmt = 'mm-dd-yy';
  dateCell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: YELLOW } };
  dateCell.font = xlFont();
  dateCell.alignment = { horizontal: 'center' };

  const weekCell = ws.getCell('E3');
  weekCell.value = snap.summary?.weekNum ?? snap.currentWeekIndex + 1;
  weekCell.numFmt = FMT_COUNT;
  weekCell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: YELLOW } };
  weekCell.font = xlFont();
  weekCell.alignment = { horizontal: 'center' };

  const pctCell = ws.getCell('E4');
  pctCell.value = snap.summary?.pctOfQuarter ?? 0;
  pctCell.numFmt = FMT_PCT;
  pctCell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: YELLOW } };
  pctCell.font = xlFont();
  pctCell.alignment = { horizontal: 'center' };

  ws.mergeCells('C7:J7');
  navyHeaderCell(ws.getCell('C7'), 'Q3 2026');
  ws.getCell('C7').alignment = { horizontal: 'left', vertical: 'middle' };
  ws.getRow(7).height = 24.75;

  const headers = [
    [3, 'Metric'],
    [5, 'QTD'],
    [6, 'Q3 Target'],
    [7, '% of Target'],
    [8, 'Q3 Forecast'],
    [9, 'Forecast %'],
    [10, 'Status'],
  ];
  const headerRow = ws.getRow(8);
  headerRow.height = 24.75;
  headers.forEach(([col, text]) => {
    const cell = headerRow.getCell(col);
    cell.value = text;
    cell.font = xlFont();
    cell.alignment = {
      horizontal: col === 3 ? 'left' : 'center',
      vertical: 'middle',
    };
  });

  const nested = { featured: true, fixed: true };
  (snap.summary?.rows || []).forEach((r, i) => {
    const rowNum = 9 + i;
    const row = ws.getRow(rowNum);
    row.height = 24.75;
    const isNested = Boolean(nested[r.id]);
    const labelCell = row.getCell(isNested ? 4 : 3);
    labelCell.value = r.label;
    labelCell.font = xlFont({ italic: isNested });
    labelCell.alignment = { vertical: 'middle' };

    const numFmt = r.unit === 'count' ? FMT_COUNT : FMT_SUMMARY_K;
    row.getCell(5).value = r.qtd;
    row.getCell(5).numFmt = numFmt;
    row.getCell(6).value = r.target;
    row.getCell(6).numFmt = numFmt;
    row.getCell(7).value = { formula: `E${rowNum}/F${rowNum}` };
    row.getCell(7).numFmt = FMT_PCT;
    row.getCell(8).value = { formula: `E${rowNum}/$E$3*13` };
    row.getCell(8).numFmt = numFmt;
    row.getCell(9).value = { formula: `H${rowNum}/F${rowNum}` };
    row.getCell(9).numFmt = FMT_PCT;

    [5, 6, 7, 8, 9].forEach((c) => {
      row.getCell(c).font = xlFont({ italic: isNested });
      row.getCell(c).alignment = { horizontal: 'center', vertical: 'middle' };
    });

    if (r.status) {
      const st = STATUS[r.status] || STATUS.Watch;
      const cell = row.getCell(10);
      cell.value = r.status;
      cell.font = xlFont({ color: { argb: st.font } });
      cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: st.fill } };
      cell.alignment = { horizontal: 'center', vertical: 'middle' };
    }
  });

  borderTextCells(ws);
  fillHeaderRow(ws, 8, 3, 10);
}

function writeWeeklySheet(wb, snap) {
  const ws = wb.addWorksheet('2a. Software Pipeline');
  hideGrid(ws);
  setWeekWidths(ws);
  writeTitle(ws, 'SOFTWARE:  Pipeline and Bookings Tracker', '($MRR)');
  writeBudget(ws, 'Budget for quarter', snap.softwareBudget, FMT_BUDGET, 5);
  writeWeekBand(ws, snap, 7, 8);

  const gray = { italic: true, gray: true };
  sectionB(ws, 9, 'Bookings');
  labelC(ws, 10, 'Net New Closed Won');
  weekVals(ws, 10, pickWeeks(snap, 'netNewClosedWon'), { fmt: FMT_USD });
  labelC(ws, 11, 'Restarts Closed Won', { italic: true, color: { argb: 'FF808080' } });
  weekVals(ws, 11, pickWeeks(snap, 'restartsClosedWon'), { fmt: FMT_USD, ...gray });
  labelC(ws, 12, 'Total Closed Won', { italic: true, color: { argb: 'FF808080' } });
  weekVals(ws, 12, pickWeeks(snap, 'totalClosedWon'), { fmt: FMT_USD, ...gray });

  sectionB(ws, 14, 'Pipeline by Stage');
  labelC(ws, 15, 'Discovery');
  weekVals(ws, 15, pickWeeks(snap, 'discovery'), { fmt: FMT_USD, center: false });
  labelC(ws, 16, 'Free Trial');
  weekVals(ws, 16, pickWeeks(snap, 'freeTrial'), { fmt: FMT_USD, center: false });
  labelC(ws, 17, 'Proposal');
  weekVals(ws, 17, pickWeeks(snap, 'proposal'), { fmt: FMT_USD, center: false });
  labelC(ws, 18, 'Onboarding');
  weekVals(ws, 18, pickWeeks(snap, 'onboarding'), { fmt: FMT_USD, center: false });
  labelC(ws, 19, 'Total Pipeline');
  weekVals(ws, 19, pickWeeks(snap, 'totalPipeline'), { fmt: FMT_USD, bold: true, center: false });

  sectionB(ws, 21, 'Forecast');
  labelC(ws, 22, 'Implied Forecast');
  weekVals(ws, 22, pickWeeks(snap, 'impliedForecast'), { fmt: FMT_USD, center: false });
  labelC(ws, 23, 'Forecast as % of Budget');
  weekVals(ws, 23, pickWeeks(snap, 'forecastPctOfBudget'), { fmt: FMT_PCT, center: false });

  sectionB(ws, 26, 'To-Go Bookings');
  labelC(ws, 27, 'Q3 Plan');
  weekVals(ws, 27, pickWeeks(snap, 'q3Plan'), { fmt: FMT_USD, center: false });
  labelC(ws, 28, 'Booked');
  weekVals(ws, 28, pickWeeks(snap, 'booked'), { fmt: FMT_USD, center: false });
  labelC(ws, 29, 'To-Go vs. Plan');
  weekVals(ws, 29, pickWeeks(snap, 'toGoVsPlan'), { fmt: FMT_USD, center: false });

  sectionB(ws, 32, 'To-Go Coverage');
  labelC(ws, 33, 'Total Q3 Pipeline');
  weekVals(ws, 33, pickWeeks(snap, 'totalPipeline'), { fmt: FMT_USD, center: false });
  labelC(ws, 34, 'To-Go vs. Plan');
  weekVals(ws, 34, pickWeeks(snap, 'toGoVsPlan'), { fmt: FMT_USD, center: false });
  labelC(ws, 35, 'To-Go Coverage');
  weekVals(ws, 35, pickWeeks(snap, 'toGoCoverage'), { fmt: FMT_COV, center: false });

  note(
    ws,
    37,
    'Implied forecast = Net New cumulative / week# × 13 (Restarts excluded). Stage $ for W1–W6 are frozen; the in-progress week is live HubSpot.',
  );

  underlineRange(ws, 8, 4, 16);
  underlineRange(ws, 18, 3, 16);
  underlineRange(ws, 28, 3, 16);
  underlineRange(ws, 34, 3, 16);
}

function writeYtdRows(ws, months, rows) {
  rows.forEach(({ row, label, pick, fmt, italic, gray, bold }) => {
    labelC(ws, row, label, {
      italic: Boolean(italic),
      bold: Boolean(bold),
      color: gray ? { argb: 'FF808080' } : { theme: 1 },
    });
    const values = months.map((m) => pick(m));
    weekVals(ws, row, values, { fmt, italic, gray, bold, center: false });
  });
}

function writeYtdSheet(wb, snap) {
  const ws = wb.addWorksheet('2b. Software YTD');
  hideGrid(ws);
  setYtdWidths(ws);
  writeTitle(ws, 'SOFTWARE - YTD Bookings Results vs. Budget', '($k MRR)');
  writeMonthBand(ws, snap.ytd.months);

  sectionB(ws, 6, 'YTD Bookings Results vs. Plan');
  writeYtdRows(ws, snap.ytd.months, [
    { row: 7, label: '2026 Bookings Budget', pick: (m) => m.budgetK, fmt: FMT_USDK },
    { row: 8, label: '2026 Bookings - New Seller', pick: (m) => m.netNewK, fmt: FMT_USDK, italic: true, gray: true },
    { row: 9, label: '2026 Bookings - Restarts', pick: (m) => m.restartsK, fmt: FMT_USDK, italic: true, gray: true },
    { row: 10, label: '2026 Bookings - Net New Total', pick: (m) => m.netNewK, fmt: FMT_USDK },
    { row: 11, label: '% of Plan', pick: (m) => m.pctOfBudget, fmt: FMT_PCT, italic: true },
  ]);

  sectionB(ws, 13, 'YoY Bookings Growth');
  writeYtdRows(ws, snap.ytd.months, [
    { row: 14, label: '2026 Bookings', pick: (m) => m.netNewK, fmt: FMT_USDK },
    { row: 15, label: "2025 Bookings", pick: (m) => m.priorYearK, fmt: FMT_USDK },
    { row: 16, label: "YoY Growth vs. '25", pick: (m) => m.yoyVs2025, fmt: FMT_PCT, italic: true },
  ]);

  sectionB(ws, 18, 'YTD Cumulative Results vs. Plan');
  let cumBudget = 0;
  let cumNN = 0;
  const cumBudgetVals = [];
  const cumNNVals = [];
  const cumPctVals = [];
  snap.ytd.months.forEach((m) => {
    cumBudget += m.budgetK || 0;
    cumBudgetVals.push(cumBudget);
    if (m.netNewK == null) {
      cumNNVals.push(null);
      cumPctVals.push(null);
      return;
    }
    cumNN += m.netNewK;
    cumNNVals.push(Number(cumNN.toFixed(1)));
    cumPctVals.push(cumBudget ? cumNN / cumBudget : null);
  });
  labelC(ws, 19, '2026 Bookings Budget');
  weekVals(ws, 19, cumBudgetVals, { fmt: FMT_USDK, center: false });
  labelC(ws, 20, '2026 Bookings');
  weekVals(ws, 20, cumNNVals, { fmt: FMT_USDK, center: false });
  labelC(ws, 21, '% of Plan', { italic: true });
  weekVals(ws, 21, cumPctVals, { fmt: FMT_PCT, italic: true, center: false });

  underlineRange(ws, 10, 3, 15);
  underlineRange(ws, 15, 3, 15);
  underlineRange(ws, 20, 3, 15);
}

function writeCustomerWeeklySheet(wb, snap) {
  const ws = wb.addWorksheet('3a. Customer Pipeline');
  hideGrid(ws);
  setWeekWidths(ws);
  writeTitle(ws, 'NEW CUSTOMERS:  Pipeline and Bookings Tracker');
  writeBudget(ws, 'Budget for quarter', snap.customerBudget, FMT_COUNT, 4);
  writeWeekBand(ws, snap, 6, 7);

  const gray = { italic: true, gray: true };
  sectionB(ws, 8, 'Bookings');
  labelC(ws, 9, 'Net New Customers');
  weekVals(ws, 9, pickWeeks(snap, 'netNewCount'), { fmt: FMT_COUNT });
  labelC(ws, 10, 'Restarts', { italic: true, color: { argb: 'FF808080' } });
  weekVals(ws, 10, pickWeeks(snap, 'restartsCount'), { fmt: FMT_COUNT, ...gray });
  labelC(ws, 11, 'Total Closed Won', { italic: true, color: { argb: 'FF808080' } });
  weekVals(ws, 11, pickWeeks(snap, 'totalClosedWonCount'), { fmt: FMT_COUNT, ...gray });

  sectionB(ws, 13, 'Pipeline by Stage');
  labelC(ws, 14, 'Discovery');
  weekVals(ws, 14, pickWeeks(snap, 'discoveryCount'), { fmt: FMT_COUNT });
  labelC(ws, 15, 'Free Trial');
  weekVals(ws, 15, pickWeeks(snap, 'freeTrialCount'), { fmt: FMT_COUNT });
  labelC(ws, 16, 'Proposal');
  weekVals(ws, 16, pickWeeks(snap, 'proposalCount'), { fmt: FMT_COUNT });
  labelC(ws, 17, 'Onboarding');
  weekVals(ws, 17, pickWeeks(snap, 'onboardingCount'), { fmt: FMT_COUNT });
  labelC(ws, 18, 'Total Pipeline');
  weekVals(ws, 18, pickWeeks(snap, 'totalPipelineCount'), { fmt: FMT_COUNT, bold: true });

  sectionB(ws, 20, 'Forecast');
  labelC(ws, 21, 'Implied Forecast');
  weekVals(ws, 21, pickWeeks(snap, 'impliedForecastCount'), { fmt: FMT_COUNT });
  labelC(ws, 22, 'Forecast as % of Budget');
  weekVals(ws, 22, pickWeeks(snap, 'forecastPctOfCustomerBudget'), { fmt: FMT_PCT });

  sectionB(ws, 25, 'To-Go Bookings');
  labelC(ws, 26, 'Q3 Plan');
  weekVals(ws, 26, pickWeeks(snap, 'customerPlan'), { fmt: FMT_COUNT });
  labelC(ws, 27, 'Booked');
  weekVals(ws, 27, pickWeeks(snap, 'bookedCount'), { fmt: FMT_COUNT });
  labelC(ws, 28, 'To-Go vs. Plan');
  weekVals(ws, 28, pickWeeks(snap, 'toGoVsCustomerPlan'), { fmt: FMT_COUNT });

  sectionB(ws, 31, 'To-Go Coverage');
  labelC(ws, 32, 'Total Q3 Pipeline');
  weekVals(ws, 32, pickWeeks(snap, 'totalPipelineCount'), { fmt: FMT_COUNT });
  labelC(ws, 33, 'To-Go vs. Plan');
  weekVals(ws, 33, pickWeeks(snap, 'toGoVsCustomerPlan'), { fmt: FMT_COUNT });
  labelC(ws, 34, 'To-Go Coverage');
  weekVals(ws, 34, pickWeeks(snap, 'customerCoverage'), { fmt: FMT_COV });

  underlineRange(ws, 7, 4, 16);
  underlineRange(ws, 17, 3, 16);
  underlineRange(ws, 27, 3, 16);
  underlineRange(ws, 33, 3, 16);
}

function writeCustomerYtdSheet(wb, snap) {
  const ytd = snap.customersYtd;
  const ws = wb.addWorksheet('3b. Customers - YTD');
  hideGrid(ws);
  setYtdWidths(ws);
  writeTitle(ws, 'NEW CUSTOMERS - YTD Bookings Results vs. Budget');
  writeMonthBand(ws, ytd.months);

  sectionB(ws, 6, 'YTD Bookings Results vs. Plan');
  writeYtdRows(ws, ytd.months, [
    { row: 7, label: '2026 Bookings Budget', pick: (m) => m.budget, fmt: FMT_COUNT },
    { row: 8, label: '2026 Bookings - New Seller', pick: (m) => m.netNew, fmt: FMT_COUNT, italic: true, gray: true },
    { row: 9, label: '2026 Bookings - Restarts', pick: (m) => m.restarts, fmt: FMT_COUNT, italic: true, gray: true },
    { row: 10, label: '2026 Bookings - Net New Total', pick: (m) => m.netNew, fmt: FMT_COUNT },
    { row: 11, label: '% of Plan', pick: (m) => m.pctOfBudget, fmt: FMT_PCT, italic: true },
  ]);

  sectionB(ws, 13, 'YoY Bookings Growth');
  writeYtdRows(ws, ytd.months, [
    { row: 14, label: '2026 Bookings', pick: (m) => m.netNew, fmt: FMT_COUNT },
    { row: 15, label: '2025 Bookings', pick: (m) => m.priorYear, fmt: FMT_COUNT },
    { row: 16, label: "YoY Growth vs. '25", pick: (m) => m.yoyVs2025, fmt: FMT_PCT, italic: true },
  ]);

  sectionB(ws, 18, 'YTD Cumulative Results vs. Plan');
  let cumBudget = 0;
  let cumNN = 0;
  const cumBudgetVals = [];
  const cumNNVals = [];
  const cumPctVals = [];
  ytd.months.forEach((m) => {
    cumBudget += m.budget || 0;
    cumBudgetVals.push(cumBudget);
    if (m.netNew == null) {
      cumNNVals.push(null);
      cumPctVals.push(null);
      return;
    }
    cumNN += m.netNew;
    cumNNVals.push(cumNN);
    cumPctVals.push(cumBudget ? cumNN / cumBudget : null);
  });
  labelC(ws, 19, '2026 Bookings Budget');
  weekVals(ws, 19, cumBudgetVals, { fmt: FMT_COUNT, center: false });
  labelC(ws, 20, '2026 Bookings');
  weekVals(ws, 20, cumNNVals, { fmt: FMT_COUNT, center: false });
  labelC(ws, 21, '% of Plan', { italic: true });
  weekVals(ws, 21, cumPctVals, { fmt: FMT_PCT, italic: true, center: false });

  underlineRange(ws, 10, 3, 15);
  underlineRange(ws, 15, 3, 15);
  underlineRange(ws, 20, 3, 15);
}

function writePaymentsWeeklySheet(wb, snap) {
  const ws = wb.addWorksheet('1a. Payments Pipeline');
  hideGrid(ws);
  setWeekWidths(ws, { gutter: 4.4, label: 22.3, week: 11.6 });
  writeTitle(ws, 'PAYMENTS:  Pipeline and bookings tracker', '($ARR at 85 bps on projected MPV Potential)');
  writeBudget(ws, 'Budget for quarter ($k)', snap.paymentsBudget, FMT_BUDGET, 5);
  writeWeekBand(ws, snap, 7, 8);

  sectionB(ws, 9, 'Bookings');
  labelC(ws, 10, 'Closed Won');
  weekVals(ws, 10, pickWeeks(snap, 'paymentsClosedWon'), { fmt: FMT_USD });

  sectionB(ws, 12, 'Pipeline by Stage');
  labelC(ws, 13, 'Engagement');
  weekVals(ws, 13, pickWeeks(snap, 'paymentsEngagement'), { fmt: FMT_USD, center: false });
  labelC(ws, 14, 'Statements');
  weekVals(ws, 14, pickWeeks(snap, 'paymentsStatements'), { fmt: FMT_USD, center: false });
  labelC(ws, 15, 'Rate Analysis');
  weekVals(ws, 15, pickWeeks(snap, 'paymentsRateAnalysis'), { fmt: FMT_USD, center: false });
  labelC(ws, 16, 'Onboarding');
  weekVals(ws, 16, pickWeeks(snap, 'paymentsOnboarding'), { fmt: FMT_USD, center: false });
  labelC(ws, 17, 'Total Pipeline');
  weekVals(ws, 17, pickWeeks(snap, 'paymentsTotalPipeline'), { fmt: FMT_USD, bold: true, center: false });

  sectionB(ws, 19, 'Forecast');
  labelC(ws, 20, 'Implied Forecast');
  weekVals(ws, 20, pickWeeks(snap, 'paymentsImpliedForecast'), { fmt: FMT_USD, center: false });
  labelC(ws, 21, 'Forecast as % of Budget');
  weekVals(ws, 21, pickWeeks(snap, 'paymentsForecastPctOfBudget'), { fmt: FMT_PCT, center: false });

  sectionB(ws, 24, 'To-Go Bookings');
  labelC(ws, 25, 'Q3 Plan');
  weekVals(ws, 25, pickWeeks(snap, 'paymentsPlan'), { fmt: FMT_USD, center: false });
  labelC(ws, 26, 'Booked');
  weekVals(ws, 26, pickWeeks(snap, 'paymentsBooked'), { fmt: FMT_USD, center: false });
  labelC(ws, 27, 'To-Go vs. Plan');
  weekVals(ws, 27, pickWeeks(snap, 'paymentsToGoVsPlan'), { fmt: FMT_USD, center: false });

  sectionB(ws, 30, 'To-Go Coverage');
  labelC(ws, 31, 'Total Q3 Pipeline');
  weekVals(ws, 31, pickWeeks(snap, 'paymentsTotalPipeline'), { fmt: FMT_USD, center: false });
  labelC(ws, 32, 'To-Go vs. Plan');
  weekVals(ws, 32, pickWeeks(snap, 'paymentsToGoVsPlan'), { fmt: FMT_USD, center: false });
  labelC(ws, 33, 'To-Go Coverage');
  weekVals(ws, 33, pickWeeks(snap, 'paymentsCoverage'), { fmt: FMT_COV, center: false });

  underlineRange(ws, 8, 4, 16);
  underlineRange(ws, 16, 3, 16);
  underlineRange(ws, 26, 3, 16);
  underlineRange(ws, 32, 3, 16);
}

function writePaymentsYtdSheet(wb, snap) {
  const ytd = snap.paymentsYtd;
  const ws = wb.addWorksheet('1b. Payments YTD');
  hideGrid(ws);
  setYtdWidths(ws, 26.6, 10.7);
  writeTitle(ws, 'PAYMENTS - YTD Bookings Results vs. Budget', '($k Estimated ARR at 85 bps on projected MPV)');
  writeMonthBand(ws, ytd.months);

  sectionB(ws, 6, 'YTD Bookings Results vs. Plan');
  writeYtdRows(ws, ytd.months, [
    { row: 7, label: '2026 Bookings Budget', pick: (m) => m.budgetK, fmt: FMT_USDK },
    { row: 8, label: '2026 Bookings', pick: (m) => m.bookedK, fmt: FMT_USDK },
    { row: 9, label: '% of Plan', pick: (m) => m.pctOfBudget, fmt: FMT_PCT, italic: true },
  ]);

  sectionB(ws, 11, 'YoY Bookings Growth');
  writeYtdRows(ws, ytd.months, [
    { row: 12, label: '2026 Bookings', pick: (m) => m.bookedK, fmt: FMT_USDK },
    { row: 13, label: '2025 Bookings', pick: (m) => m.priorYearK, fmt: FMT_USDK },
    { row: 14, label: "YoY Growth vs. '25", pick: (m) => m.yoyVs2025, fmt: FMT_PCT, italic: true },
  ]);

  sectionB(ws, 16, 'YTD Cumulative Results vs. Plan');
  let cumBudget = 0;
  let cumBooked = 0;
  const cumBudgetVals = [];
  const cumBookedVals = [];
  const cumPctVals = [];
  ytd.months.forEach((m) => {
    cumBudget += m.budgetK || 0;
    cumBudgetVals.push(Number(cumBudget.toFixed(1)));
    if (m.bookedK == null) {
      cumBookedVals.push(null);
      cumPctVals.push(null);
      return;
    }
    cumBooked += m.bookedK;
    cumBookedVals.push(Number(cumBooked.toFixed(1)));
    cumPctVals.push(cumBudget ? cumBooked / cumBudget : null);
  });
  labelC(ws, 17, '2026 Bookings Budget');
  weekVals(ws, 17, cumBudgetVals, { fmt: FMT_USDK, center: false });
  labelC(ws, 18, '2026 Bookings');
  weekVals(ws, 18, cumBookedVals, { fmt: FMT_USDK, center: false });
  labelC(ws, 19, '% of Plan', { italic: true });
  weekVals(ws, 19, cumPctVals, { fmt: FMT_PCT, italic: true, center: false });

  underlineRange(ws, 8, 3, 15);
  underlineRange(ws, 13, 3, 15);
  underlineRange(ws, 18, 3, 15);
}

function writeAdsWeeklySheet(wb, snap) {
  const ws = wb.addWorksheet('4a. Ads Results');
  hideGrid(ws);
  setWeekWidths(ws, { gutter: 6.3, label: 26.4, week: 9.9 });
  writeTitle(ws, 'ADS - YTD Bookings Results vs. Budget', '(All $ Figures in $K)');
  writeWeekBand(ws, snap, 6, 7);

  const gray = { italic: true, gray: true };
  sectionB(ws, 8, 'WoW Bookings Results vs. Plan');
  labelC(ws, 9, 'Weekly Bookings Budget');
  weekVals(ws, 9, pickWeeks(snap, 'adsBudget'), { fmt: FMT_USDK, center: false });
  labelC(ws, 10, 'Featured Auctions', { italic: true, color: { argb: 'FF808080' } });
  weekVals(ws, 10, pickWeeks(snap, 'adsFeatured'), { fmt: FMT_USDK, ...gray, center: false });
  labelC(ws, 11, 'Fixed Ad Sales', { italic: true, color: { argb: 'FF808080' } });
  weekVals(ws, 11, pickWeeks(snap, 'adsFixed'), { fmt: FMT_USDK, ...gray, center: false });
  labelC(ws, 12, 'Weekly Bookings');
  weekVals(ws, 12, pickWeeks(snap, 'adsTotal'), { fmt: FMT_USDK, center: false });
  labelC(ws, 13, '% of Plan', { italic: true });
  weekVals(ws, 13, pickWeeks(snap, 'adsPctOfWeeklyBudget'), { fmt: FMT_PCT, italic: true, center: false });

  sectionB(ws, 15, 'WoW Bookings Growth');
  labelC(ws, 16, "Q3'26 Bookings");
  weekVals(ws, 16, pickWeeks(snap, 'adsTotal'), { fmt: FMT_USDK, center: false });
  labelC(ws, 17, "Q3'25 Bookings");
  weekVals(ws, 17, pickWeeks(snap, 'adsPriorYear'), { fmt: FMT_USDK, center: false });
  labelC(ws, 18, 'YoY Growth', { italic: true });
  weekVals(ws, 18, pickWeeks(snap, 'adsYoy'), { fmt: FMT_PCT, italic: true, center: false });

  sectionB(ws, 20, 'Q3 Bookings Results vs. Plan');
  labelC(ws, 21, "Q3'26 Bookings Budget");
  weekVals(ws, 21, snap.weeks.map(() => snap.adsBudget), { fmt: FMT_USDK, center: false });
  labelC(ws, 22, "Q3'26 Cumulative Featured Auctions");
  weekVals(ws, 22, pickWeeks(snap, 'adsFeaturedCum'), { fmt: FMT_USDK, center: false });
  labelC(ws, 23, "Q3'26 Cumulative Fixed Ad Sales");
  weekVals(ws, 23, pickWeeks(snap, 'adsFixedCum'), { fmt: FMT_USDK, center: false });
  labelC(ws, 24, "Q3'26 Cumulative Bookings");
  weekVals(ws, 24, pickWeeks(snap, 'adsTotalCum'), { fmt: FMT_USDK, center: false });
  labelC(ws, 25, "Q3'25 Cumulative Bookings");
  const priorCum = [];
  let runningPrior = 0;
  snap.weeks.forEach((w) => {
    if (w.adsPriorYear == null) {
      priorCum.push(null);
      return;
    }
    runningPrior += w.adsPriorYear;
    priorCum.push(Number(runningPrior.toFixed(1)));
  });
  weekVals(ws, 25, priorCum, { fmt: FMT_USDK, center: false });
  labelC(ws, 26, 'Cumulative % of Plan', { italic: true });
  weekVals(ws, 26, pickWeeks(snap, 'adsCumPctOfPlan'), { fmt: FMT_PCT, italic: true, center: false });

  underlineRange(ws, 8, 4, 16);
  underlineRange(ws, 12, 3, 16);
  underlineRange(ws, 17, 3, 16);
  underlineRange(ws, 25, 3, 16);
  [10, 11, 22, 23, 25].forEach((r) => grayItalicRow(ws, r, 3, 16));
}

function writeAdsYtdSheet(wb, snap) {
  const ytd = snap.adsYtd;
  const ws = wb.addWorksheet('4b. Ads YTD Results');
  hideGrid(ws);
  setYtdWidths(ws, 23.6, 9.9);
  writeTitle(ws, 'ADS - YTD Bookings Results vs. Budget', '(All $ Figures in $K)');
  writeMonthBand(ws, ytd.months);

  sectionB(ws, 6, 'YTD Bookings Results vs. Plan');
  writeYtdRows(ws, ytd.months, [
    { row: 7, label: '2026 Bookings Budget', pick: (m) => m.budgetK, fmt: FMT_USDK },
    { row: 8, label: '2026 Bookings', pick: (m) => m.bookedK, fmt: FMT_USDK },
    { row: 9, label: '% of Plan', pick: (m) => m.pctOfBudget, fmt: FMT_PCT, italic: true },
  ]);

  sectionB(ws, 11, 'YTD Bookings Growth');
  writeYtdRows(ws, ytd.months, [
    { row: 12, label: '2026 Bookings', pick: (m) => m.bookedK, fmt: FMT_USDK },
    { row: 13, label: '2025 Bookings', pick: (m) => m.priorYearK, fmt: FMT_USDK },
    { row: 14, label: 'YoY Growth', pick: (m) => m.yoyVs2025, fmt: FMT_PCT, italic: true },
  ]);

  sectionB(ws, 16, 'YTD Cumulative Results vs. Plan');
  let cumBudget = 0;
  let cumBooked = 0;
  const cumBudgetVals = [];
  const cumBookedVals = [];
  const cumPctVals = [];
  ytd.months.forEach((m) => {
    cumBudget += m.budgetK || 0;
    cumBudgetVals.push(Number(cumBudget.toFixed(1)));
    if (m.bookedK == null) {
      cumBookedVals.push(null);
      cumPctVals.push(null);
      return;
    }
    cumBooked += m.bookedK;
    cumBookedVals.push(Number(cumBooked.toFixed(1)));
    cumPctVals.push(cumBudget ? cumBooked / cumBudget : null);
  });
  labelC(ws, 17, '2026 Bookings Budget');
  weekVals(ws, 17, cumBudgetVals, { fmt: FMT_USDK, center: false });
  labelC(ws, 18, '2026 Bookings');
  weekVals(ws, 18, cumBookedVals, { fmt: FMT_USDK, center: false });
  labelC(ws, 19, '% of Plan', { italic: true });
  weekVals(ws, 19, cumPctVals, { fmt: FMT_PCT, italic: true, center: false });

  underlineRange(ws, 8, 3, 15);
  underlineRange(ws, 13, 3, 15);
  underlineRange(ws, 18, 3, 15);
}

export async function writeExcel(snap, outPath) {
  const wb = new ExcelJS.Workbook();
  wb.creator = 'pipeline-tracker';
  wb.created = new Date(snap.generatedAt);
  writeSummarySheet(wb, snap);
  writePaymentsWeeklySheet(wb, snap);
  writePaymentsYtdSheet(wb, snap);
  writeWeeklySheet(wb, snap);
  writeYtdSheet(wb, snap);
  writeCustomerWeeklySheet(wb, snap);
  writeCustomerYtdSheet(wb, snap);
  writeAdsWeeklySheet(wb, snap);
  writeAdsYtdSheet(wb, snap);
  try {
    await wb.xlsx.writeFile(outPath);
    await injectCharts(outPath);
    return outPath;
  } catch (err) {
    if (err.code === 'EBUSY' || err.errno === -4082) {
      const alt = outPath.replace(/\.xlsx$/i, '.next.xlsx');
      await wb.xlsx.writeFile(alt);
      await injectCharts(alt);
      console.error(`Excel file is open; wrote ${alt} instead. Close the workbook and rebuild to replace the main file.`);
      return alt;
    }
    throw err;
  }
}
