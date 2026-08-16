/**
 * Build / refresh the "Executive Summary" tab in daily-revenue-detail.xlsx.
 *
 * Output: writes to ../revenue/spreadsheets/daily-revenue-detail-with-exec-summary.xlsx
 * (so it doesn't conflict with the live file possibly being open in Excel).
 *
 * Approach:
 *  - Single editable "reporting end" cell drives every period boundary via formulas.
 *  - All revenue numbers use live SUMIFS against the 2026 (and 2025 for YoY) sheets.
 *  - Sales pipeline/bookings are a hardcoded snapshot from the latest weekly sales report.
 *  - 13-week trend uses in-cell data-bar conditional formatting (no real chart object needed).
 */

const ExcelJS = require('exceljs');
const path = require('path');

// ---------- Config ----------
const ROOT = path.resolve(__dirname, '..');
const INPUT = path.join(ROOT, 'revenue/spreadsheets/daily-revenue-detail.xlsx');
const OUTPUT = path.join(ROOT, 'revenue/spreadsheets/daily-revenue-detail-with-exec-summary.xlsx');
const SHEET_NAME = 'Executive Summary';
const CUR_YEAR = '2026';
const PRIOR_YEAR = '2025';

// Category column letters in each year sheet (revenue columns only,
// excluding the HB GMV/CC Auth/Bidder/Setup/Insertion/Premium/ListingOnly
// sub-rows, since those already roll up into HB $ Billed col F).
const CATEGORIES = {
  '2026': {
    HiBid:            ['F'],
    AuctionFlex:      ['C', 'D', 'E', 'Y'],          // AFL + AFCloud + Cloud Storage + AF360
    Featured:         ['P'],                          // HB Featured
    OtherAdvertising: ['O', 'Q', 'R', 'S', 'T', 'U', 'V', 'W'],
    // O HB Browser, Q FB Social, R Cat Banners, S Home Page Banner,
    // T Custom Email, U Cat Email, V Cust Spotlight, W Email Banners
    Hardware:         ['X'],
  },
  '2025': {
    HiBid:            ['F'],
    AuctionFlex:      ['C', 'D', 'E', 'W'],          // AFL + AFCloud + Cloud Storage + AF360
    Featured:         ['P'],
    OtherAdvertising: ['O', 'Q', 'R', 'S', 'T', 'U'],
    // O HB Browser, Q FB Social, R Cat Banners, S Home Page Banner,
    // T Custom Email, U Email Banners
    Hardware:         ['V'],
  },
};

// Sales pipeline snapshot from Sales Ops/pipeline-weekly/snapshots/20260419_Weekly Sales Report_16.xlsx
// (Summary sheet, Q2 columns G/H + Forecast cols W). Values in $k unless noted.
const SALES_SNAPSHOT = {
  asOfDate: '2026-04-19',
  weekNum: 16,
  rows: [
    // [label, q2Booked, q2Plan, q2Forecast, units]
    ['Payments ARR',           206,  337,  897,  '$k'],
    ['New Software MRR',        11,   41,   47,  '$k'],
    ['Net New Customers',      105,  315,  455,  'count'],
    ['Featured Auctions',      263, 1183, 1164,  '$k'],
    ['Fixed Ad Sales',         122,  541,  501,  '$k'],
    ['Total Advertising',      385, 1724, 1668,  '$k'],
    ['Monthly GMV Potential', 2960,10000,12827,  '$k/mo'],
  ],
};

// Color palette ("clean & light")
const C = {
  bandBg:    'FFE8F1F8',  // light blue
  bandText:  'FF1F4E79',  // dark blue
  titleBg:   'FF1F4E79',
  titleText: 'FFFFFFFF',
  altBg:     'FFF7FAFC',  // very light gray
  rule:      'FFD0D7DE',
  green:     'FF1A7F37',
  red:       'FFCF222E',
  textMuted: 'FF656D76',
};

// ---------- Helpers ----------
const colLetter = (n) => {
  let s = '';
  while (n > 0) { const m = (n - 1) % 26; s = String.fromCharCode(65 + m) + s; n = Math.floor((n - 1) / 26); }
  return s;
};

// Build a SUMIFS expression that sums multiple columns of `year` sheet
// where the date column A is between startCellRef and endCellRef.
function sumIfsBetween(year, cols, startRef, endRef) {
  return cols
    .map((c) => `SUMIFS('${year}'!${c}:${c},'${year}'!$A:$A,">="&${startRef},'${year}'!$A:$A,"<="&${endRef})`)
    .join('+');
}

// YoY % delta: (cur - prior) / prior, with #DIV/0 guard
function yoyPct(curRef, priorRef) {
  return `IFERROR(IF(${priorRef}=0,"",${curRef}/${priorRef}-1),"")`;
}

// Apply title-band styling
function styleTitle(ws, cell) {
  cell.font = { name: 'Calibri', size: 20, bold: true, color: { argb: C.titleText } };
  cell.alignment = { vertical: 'middle', horizontal: 'left', indent: 1 };
  cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: C.titleBg } };
}

function styleSubtitle(cell) {
  cell.font = { name: 'Calibri', size: 11, italic: true, color: { argb: C.textMuted } };
  cell.alignment = { vertical: 'middle', horizontal: 'left', indent: 1 };
}

function styleBand(ws, range, label) {
  ws.mergeCells(range);
  const cell = ws.getCell(range.split(':')[0]);
  cell.value = label;
  cell.font = { name: 'Calibri', size: 11, bold: true, color: { argb: C.bandText } };
  cell.alignment = { vertical: 'middle', horizontal: 'left', indent: 1 };
  cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: C.bandBg } };
  cell.border = {
    top: { style: 'thin', color: { argb: C.bandText } },
    bottom: { style: 'thin', color: { argb: C.bandText } },
  };
}

function styleColHeader(cell) {
  cell.font = { name: 'Calibri', size: 10, bold: true, color: { argb: C.textMuted } };
  cell.alignment = { vertical: 'middle', horizontal: 'right' };
  cell.border = { bottom: { style: 'thin', color: { argb: C.rule } } };
}

function styleLabel(cell, { indent = 1, bold = false } = {}) {
  cell.font = { name: 'Calibri', size: 11, bold };
  cell.alignment = { vertical: 'middle', horizontal: 'left', indent };
}

function styleNumber(cell, fmt) {
  cell.numFmt = fmt;
  cell.font = { name: 'Calibri', size: 11 };
  cell.alignment = { vertical: 'middle', horizontal: 'right' };
}

function styleYoY(cell) {
  cell.numFmt = '+0.0%;-0.0%;0.0%;@';
  cell.font = { name: 'Calibri', size: 10, italic: true, color: { argb: C.textMuted } };
  cell.alignment = { vertical: 'middle', horizontal: 'right' };
}

// ---------- Build ----------
async function main() {
  const wb = new ExcelJS.Workbook();
  await wb.xlsx.readFile(INPUT);

  // Drop existing summary tab if present
  const existing = wb.getWorksheet(SHEET_NAME);
  if (existing) wb.removeWorksheet(existing.id);

  const ws = wb.addWorksheet(SHEET_NAME, {
    properties: { tabColor: { argb: C.titleBg } },
    views: [{ showGridLines: false, zoomScale: 100 }],
    pageSetup: { orientation: 'landscape', fitToPage: true, fitToWidth: 1, fitToHeight: 0 },
  });

  // Move the new tab to position 1 (leftmost). exceljs orders by id; we
  // reorder via the internal _worksheets array.
  const newIdx = wb._worksheets.findIndex((w) => w && w.name === SHEET_NAME);
  if (newIdx > -1) {
    const tab = wb._worksheets.splice(newIdx, 1)[0];
    // _worksheets is sparse — index 0 is unused by exceljs convention.
    // Find the first non-null index after 0 and insert before it.
    let firstReal = 1;
    while (firstReal < wb._worksheets.length && !wb._worksheets[firstReal]) firstReal++;
    wb._worksheets.splice(firstReal, 0, tab);
    // Re-index orderNo so Excel respects the new order
    let order = 0;
    for (let i = 0; i < wb._worksheets.length; i++) {
      if (wb._worksheets[i]) wb._worksheets[i].orderNo = order++;
    }
  }

  // ---------- Column widths ----------
  // A spacer | B label (wide) | C-F period values | G spacer | H I extra
  ws.getColumn(1).width = 2;     // A
  ws.getColumn(2).width = 38;    // B
  ws.getColumn(3).width = 18;    // C Last Week
  ws.getColumn(4).width = 18;    // D MTD
  ws.getColumn(5).width = 18;    // E QTD
  ws.getColumn(6).width = 18;    // F YTD
  ws.getColumn(7).width = 2;     // G spacer
  ws.getColumn(8).width = 14;    // H
  ws.getColumn(9).width = 14;    // I

  // ---------- Title band ----------
  ws.getRow(1).height = 36;
  ws.mergeCells('B1:I1');
  ws.getCell('B1').value = 'EXECUTIVE REVENUE SUMMARY';
  styleTitle(ws, ws.getCell('B1'));

  ws.getRow(2).height = 22;
  ws.mergeCells('B2:I2');
  ws.getCell('B2').value = {
    formula: `"Reporting period ending Saturday "&TEXT(C5,"mmmm d, yyyy")&"  ·  Week "&D5&"  ·  Q"&E5&" "&YEAR(C5)`,
  };
  styleSubtitle(ws.getCell('B2'));

  // ---------- Hidden helper cells for date math ----------
  // We park boundary formulas in an obvious-but-quiet block at C5:F7.
  // Exec sees the friendly date labels in row 6.

  // Row 4: section band
  styleBand(ws, 'B4:I4', 'REPORTING PERIODS');
  ws.getRow(4).height = 22;

  // C5: Editable "Reporting end (Saturday)" — defaults to most recent Sat
  ws.getCell('B5').value = 'Reporting end (Saturday)';
  styleLabel(ws.getCell('B5'), { bold: true });
  ws.getCell('C5').value = { formula: `TODAY()-WEEKDAY(TODAY(),1)` };
  ws.getCell('C5').numFmt = 'm/d/yyyy';
  ws.getCell('C5').font = { bold: true };
  ws.getCell('C5').alignment = { horizontal: 'center' };
  ws.getCell('C5').fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFFFF8C5' } };
  ws.getCell('C5').border = { outline: { style: 'thin', color: { argb: 'FFE3B341' } } };

  // D5..F5: helper outputs (week #, quarter #, label)
  ws.getCell('D5').value = {
    formula: `INT((C5-(DATE(YEAR(C5),1,1)-(WEEKDAY(DATE(YEAR(C5),1,1),1)-1)))/7)+1`,
  };
  ws.getCell('D5').numFmt = '0';
  ws.getCell('D5').alignment = { horizontal: 'center' };
  ws.getCell('E5').value = { formula: `CEILING(D5/13,1)` };
  ws.getCell('E5').numFmt = '0';
  ws.getCell('E5').alignment = { horizontal: 'center' };

  // Period column header row (row 7)
  ws.getCell('B7').value = '';
  ws.getCell('C7').value = 'LAST WEEK';
  ws.getCell('D7').value = 'MONTH-TO-DATE';
  ws.getCell('E7').value = 'QUARTER-TO-DATE';
  ws.getCell('F7').value = 'YEAR-TO-DATE';
  ['C7', 'D7', 'E7', 'F7'].forEach((r) => styleColHeader(ws.getCell(r)));

  // Row 8 = period start dates
  ws.getCell('B8').value = 'Period start';
  styleLabel(ws.getCell('B8'));
  // LW start = end - 6
  ws.getCell('C8').value = { formula: `C5-6` };
  // MTD start = first of month of end
  ws.getCell('D8').value = { formula: `DATE(YEAR(C5),MONTH(C5),1)` };
  // QTD start = 13-week-aligned: week-1 anchor + (quarter-1)*13*7
  // week1Start = DATE(YEAR(C5),1,1) - (WEEKDAY(DATE(YEAR(C5),1,1),1)-1)
  // weekNum = D5 ; quarter = E5 ; qStartWeek = (E5-1)*13+1
  ws.getCell('E8').value = {
    formula: `(DATE(YEAR(C5),1,1)-(WEEKDAY(DATE(YEAR(C5),1,1),1)-1))+((E5-1)*13)*7`,
  };
  // YTD start = Jan 1
  ws.getCell('F8').value = { formula: `DATE(YEAR(C5),1,1)` };
  ['C8', 'D8', 'E8', 'F8'].forEach((r) => {
    const cell = ws.getCell(r);
    cell.numFmt = 'm/d/yyyy';
    cell.alignment = { horizontal: 'right' };
    cell.font = { name: 'Calibri', size: 11, color: { argb: C.textMuted } };
  });

  // Row 9 = period end dates (all = C5)
  ws.getCell('B9').value = 'Period end';
  styleLabel(ws.getCell('B9'));
  ['C9', 'D9', 'E9', 'F9'].forEach((r) => {
    ws.getCell(r).value = { formula: `C5` };
    ws.getCell(r).numFmt = 'm/d/yyyy';
    ws.getCell(r).alignment = { horizontal: 'right' };
    ws.getCell(r).font = { name: 'Calibri', size: 11, color: { argb: C.textMuted } };
  });

  // ---------- Billed Revenue section ----------
  styleBand(ws, 'B11:I11', 'BILLED REVENUE');
  ws.getRow(11).height = 22;

  // Column headers repeat in row 13 for clarity
  ws.getCell('C13').value = 'LAST WEEK';
  ws.getCell('D13').value = 'MONTH-TO-DATE';
  ws.getCell('E13').value = 'QUARTER-TO-DATE';
  ws.getCell('F13').value = 'YEAR-TO-DATE';
  ['C13', 'D13', 'E13', 'F13'].forEach((r) => styleColHeader(ws.getCell(r)));

  const periodCols = ['C', 'D', 'E', 'F'];
  const allCurCols = Object.values(CATEGORIES[CUR_YEAR]).flat();
  const allPriorCols = Object.values(CATEGORIES[PRIOR_YEAR]).flat();

  // Helper: write a value+YoY pair starting at given row for a category set
  function writeKpiRow(row, label, curCols, priorCols, indent = 1, bold = false) {
    ws.getCell(`B${row}`).value = label;
    styleLabel(ws.getCell(`B${row}`), { indent, bold });
    periodCols.forEach((pc) => {
      const startRef = `${pc}8`;
      const endRef = `${pc}9`;
      const f = sumIfsBetween(CUR_YEAR, curCols, startRef, endRef);
      ws.getCell(`${pc}${row}`).value = { formula: f };
      styleNumber(ws.getCell(`${pc}${row}`), '"$"#,##0;[Red]-"$"#,##0;"–"');
      if (bold) ws.getCell(`${pc}${row}`).font = { ...ws.getCell(`${pc}${row}`).font, bold: true };
    });
    // YoY row directly underneath
    const yRow = row + 1;
    ws.getCell(`B${yRow}`).value = 'vs. same period last year';
    ws.getCell(`B${yRow}`).font = { name: 'Calibri', size: 10, italic: true, color: { argb: C.textMuted } };
    ws.getCell(`B${yRow}`).alignment = { vertical: 'middle', horizontal: 'left', indent: indent + 1 };
    periodCols.forEach((pc) => {
      const startRef = `${pc}8`;
      const endRef = `${pc}9`;
      // Prior-year same calendar period: shift dates by -1 year
      const priorStartRef = `EDATE(${startRef},-12)`;
      const priorEndRef = `EDATE(${endRef},-12)`;
      const fPrior = sumIfsBetween(PRIOR_YEAR, priorCols, priorStartRef, priorEndRef);
      const curRef = `${pc}${row}`;
      const formula = `IFERROR(IF((${fPrior})=0,"",${curRef}/(${fPrior})-1),"")`;
      ws.getCell(`${pc}${yRow}`).value = { formula };
      styleYoY(ws.getCell(`${pc}${yRow}`));
    });
    return yRow;
  }

  // Total billed revenue (rows 14-15)
  let r = 14;
  r = writeKpiRow(r, 'Total Billed Revenue', allCurCols, allPriorCols, 1, true) + 2;

  // Sub-band: by category
  ws.getCell(`B${r}`).value = 'By category';
  ws.getCell(`B${r}`).font = { name: 'Calibri', size: 10, bold: true, color: { argb: C.textMuted } };
  ws.getCell(`B${r}`).alignment = { vertical: 'middle', horizontal: 'left', indent: 1 };
  r += 1;

  const catRows = [
    ['HiBid (Marketplace fees)',                 CATEGORIES[CUR_YEAR].HiBid,            CATEGORIES[PRIOR_YEAR].HiBid],
    ['Auction Flex (AFL + Cloud + AF360)',       CATEGORIES[CUR_YEAR].AuctionFlex,      CATEGORIES[PRIOR_YEAR].AuctionFlex],
    ['Featured Auctions',                        CATEGORIES[CUR_YEAR].Featured,         CATEGORIES[PRIOR_YEAR].Featured],
    ['Other Advertising (Banners + Email + FB)', CATEGORIES[CUR_YEAR].OtherAdvertising, CATEGORIES[PRIOR_YEAR].OtherAdvertising],
    ['Hardware',                                 CATEGORIES[CUR_YEAR].Hardware,         CATEGORIES[PRIOR_YEAR].Hardware],
  ];
  for (const [label, cur, prior] of catRows) {
    r = writeKpiRow(r, label, cur, prior, 2, false) + 2;
  }

  // ---------- 13-Week Trend ----------
  r += 1;
  styleBand(ws, `B${r}:I${r}`, '13-WEEK REVENUE TREND');
  ws.getRow(r).height = 22;
  r += 2;

  // Header row
  const trendHeaders = ['Week ending', 'HiBid', 'Auction Flex', 'Featured', 'Other Ads', 'Hardware', 'TOTAL', 'Trend'];
  trendHeaders.forEach((h, i) => {
    const cell = ws.getCell(`${colLetter(2 + i)}${r}`); // B..I
    cell.value = h;
    styleColHeader(cell);
    cell.alignment = { vertical: 'middle', horizontal: i === 0 ? 'left' : 'right' };
  });
  const trendHeaderRow = r;
  r += 1;
  const trendStartRow = r;

  // 13 weeks: weekN = current Sat, weekN-1, ... back 12 weeks. Order oldest→newest.
  for (let w = 12; w >= 0; w--) {
    const weekEndRef = `C5-${w * 7}`;       // Sat date
    const weekStartRef = `C5-${w * 7 + 6}`; // Sun date
    ws.getCell(`B${r}`).value = { formula: `${weekEndRef}` };
    ws.getCell(`B${r}`).numFmt = 'm/d';
    ws.getCell(`B${r}`).alignment = { horizontal: 'left' };
    // Categories
    const catCols = [
      CATEGORIES[CUR_YEAR].HiBid,
      CATEGORIES[CUR_YEAR].AuctionFlex,
      CATEGORIES[CUR_YEAR].Featured,
      CATEGORIES[CUR_YEAR].OtherAdvertising,
      CATEGORIES[CUR_YEAR].Hardware,
    ];
    catCols.forEach((cols, ci) => {
      const colLetterX = colLetter(3 + ci); // C..G
      ws.getCell(`${colLetterX}${r}`).value = {
        formula: sumIfsBetween(CUR_YEAR, cols, weekStartRef, weekEndRef),
      };
      styleNumber(ws.getCell(`${colLetterX}${r}`), '"$"#,##0;[Red]-"$"#,##0;"–"');
    });
    // TOTAL (col H)
    ws.getCell(`H${r}`).value = { formula: `SUM(C${r}:G${r})` };
    styleNumber(ws.getCell(`H${r}`), '"$"#,##0;[Red]-"$"#,##0;"–"');
    ws.getCell(`H${r}`).font = { ...ws.getCell(`H${r}`).font, bold: true };
    // Trend bar (col I) — duplicate of TOTAL with data-bar conditional formatting
    ws.getCell(`I${r}`).value = { formula: `H${r}` };
    ws.getCell(`I${r}`).numFmt = ';;;';      // hide the number, show only the bar
    r += 1;
  }
  const trendEndRow = r - 1;

  // Conditional formatting data bar on col I trend
  ws.addConditionalFormatting({
    ref: `I${trendStartRow}:I${trendEndRow}`,
    rules: [{
      type: 'dataBar',
      cfvo: [{ type: 'min' }, { type: 'max' }],
      color: { argb: 'FF1F4E79' },
      gradient: false,
      showValue: false,
      priority: 1,
    }],
  });
  // Subtle alternating row backgrounds in trend table
  for (let rr = trendStartRow; rr <= trendEndRow; rr++) {
    if ((rr - trendStartRow) % 2 === 1) {
      for (let cc = 2; cc <= 9; cc++) {
        const cell = ws.getCell(`${colLetter(cc)}${rr}`);
        cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: C.altBg } };
      }
    }
  }

  // ---------- Sales Pipeline & Bookings (Q2 snapshot) ----------
  r = trendEndRow + 2;
  styleBand(ws, `B${r}:I${r}`, `SALES PIPELINE & BOOKINGS — Q2 2026 SNAPSHOT (Week ${SALES_SNAPSHOT.weekNum}, as of ${SALES_SNAPSHOT.asOfDate})`);
  ws.getRow(r).height = 22;
  r += 2;
  // Header
  const salesHeaders = ['Track', 'Q2 Booked', 'Q2 Plan', '% to Plan', 'Q2 Forecast', 'Units'];
  salesHeaders.forEach((h, i) => {
    const cell = ws.getCell(`${colLetter(2 + i)}${r}`); // B..G
    cell.value = h;
    styleColHeader(cell);
    cell.alignment = { vertical: 'middle', horizontal: i === 0 ? 'left' : 'right' };
  });
  r += 1;
  // Rows
  for (const [label, booked, plan, forecast, units] of SALES_SNAPSHOT.rows) {
    ws.getCell(`B${r}`).value = label;
    styleLabel(ws.getCell(`B${r}`), { indent: 1 });
    ws.getCell(`C${r}`).value = booked;
    ws.getCell(`D${r}`).value = plan;
    ws.getCell(`E${r}`).value = { formula: `IFERROR(C${r}/D${r},"")` };
    ws.getCell(`F${r}`).value = forecast;
    ws.getCell(`G${r}`).value = units;
    const isCount = units === 'count';
    const numFmt = isCount ? '#,##0' : '#,##0';
    styleNumber(ws.getCell(`C${r}`), numFmt);
    styleNumber(ws.getCell(`D${r}`), numFmt);
    styleNumber(ws.getCell(`E${r}`), '0.0%');
    styleNumber(ws.getCell(`F${r}`), numFmt);
    ws.getCell(`G${r}`).font = { name: 'Calibri', size: 10, color: { argb: C.textMuted } };
    ws.getCell(`G${r}`).alignment = { horizontal: 'right' };
    r += 1;
  }

  // ---------- Commentary ----------
  r += 1;
  styleBand(ws, `B${r}:I${r}`, 'WHAT CHANGED — COMMENTARY');
  ws.getRow(r).height = 22;
  r += 1;
  const commentStart = r;
  const commentEnd = r + 5;
  ws.mergeCells(`B${commentStart}:I${commentEnd}`);
  const commentCell = ws.getCell(`B${commentStart}`);
  commentCell.value = '(Type your weekly commentary here — what moved, why, and what to watch.)';
  commentCell.font = { name: 'Calibri', size: 11, italic: true, color: { argb: C.textMuted } };
  commentCell.alignment = { vertical: 'top', horizontal: 'left', wrapText: true, indent: 1 };
  commentCell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: C.altBg } };
  commentCell.border = {
    top: { style: 'thin', color: { argb: C.rule } },
    bottom: { style: 'thin', color: { argb: C.rule } },
    left: { style: 'thin', color: { argb: C.rule } },
    right: { style: 'thin', color: { argb: C.rule } },
  };
  for (let rr = commentStart; rr <= commentEnd; rr++) ws.getRow(rr).height = 22;
  r = commentEnd + 2;

  // ---------- Data sources / notes ----------
  styleBand(ws, `B${r}:I${r}`, 'DATA SOURCES & NOTES');
  ws.getRow(r).height = 22;
  r += 1;
  const notes = [
    '• Revenue figures: live SUMIFS against the 2026 sheet (current year) and 2025 sheet (YoY comparison).',
    '• Pipeline & bookings: hardcoded snapshot from Sales Ops/pipeline-weekly/snapshots/' + `20260419_Weekly Sales Report_${SALES_SNAPSHOT.weekNum}.xlsx`,
    '• Quarter periods are 13-week-aligned (per company convention). Q2 2026 = Sun 3/29/2026 → Sat 6/27/2026.',
    '• To repoint every period: change cell C5 (Reporting end). Defaults to the most recent Saturday.',
    '• The 13-week trend uses in-cell data bars; it auto-refreshes from the 2026 sheet on every open / weekly update.',
  ];
  for (const n of notes) {
    ws.mergeCells(`B${r}:I${r}`);
    const cell = ws.getCell(`B${r}`);
    cell.value = n;
    cell.font = { name: 'Calibri', size: 10, color: { argb: C.textMuted } };
    cell.alignment = { vertical: 'middle', horizontal: 'left', indent: 1, wrapText: true };
    ws.getRow(r).height = 18;
    r += 1;
  }

  // ---------- Conditional formatting on YoY rows for color ----------
  // Find all YoY rows we wrote and color positive/negative.
  // (Simple: apply on a wide range; the format only triggers on numeric cells.)
  ws.addConditionalFormatting({
    ref: 'C14:F40',
    rules: [
      {
        type: 'cellIs',
        operator: 'greaterThan',
        formulae: ['0'],
        style: { font: { color: { argb: C.green } } },
        priority: 10,
      },
      {
        type: 'cellIs',
        operator: 'lessThan',
        formulae: ['0'],
        style: { font: { color: { argb: C.red } } },
        priority: 11,
      },
    ],
  });

  // Freeze under the title rows
  ws.views = [{ state: 'frozen', xSplit: 0, ySplit: 2, showGridLines: false }];

  await wb.xlsx.writeFile(OUTPUT);
  console.log(`\nWrote: ${OUTPUT}`);
  console.log(`Sheet "${SHEET_NAME}" added (leftmost tab).`);
}

main().catch((e) => { console.error(e); process.exit(1); });
