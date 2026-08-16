/**
 * One-shot build:
 *   1. daily-revenue-detail.xlsx
 *      - Add "Credits & Reversals" + "Net Billed Revenue" columns to 2025 and 2026 sheets
 *      - Backfill Credits from data/credits-daily.json
 *      - Net Billed = sum(revenue cols) - Credits  (formula)
 *      - Rebuild "Executive Summary" tab (leftmost)
 *   2. weekly-comparisons.xlsx
 *      - Add Credits + Net rows to the 2026 block (rows 89, 90)
 *      - Compute weekly credit sums from data/credits-daily.json
 *
 * Targets the LIVE files. User should close them in Excel before running.
 */

const ExcelJS = require('exceljs');
const path = require('path');
const fs = require('fs');

const ROOT = path.resolve(__dirname, '..');
const STACKAI_ROOT = path.resolve(__dirname, '..', '..');
const DAILY_FILE  = path.join(ROOT, 'revenue/spreadsheets/daily-revenue-detail.xlsx');
const WEEKLY_FILE = path.join(ROOT, 'revenue/spreadsheets/weekly-comparisons.xlsx');
const SALES_TEMPLATE_PATH = path.join(STACKAI_ROOT, 'Sales Ops', 'pipeline-weekly', '2026Q2-sales-pipeline.xlsx');

const CREDITS = JSON.parse(fs.readFileSync(path.join(__dirname, 'data/credits-daily.json'), 'utf-8'));
const MOVERS  = JSON.parse(fs.readFileSync(path.join(__dirname, 'data/top-movers.json'), 'utf-8'));
function moverTtmNet(m) { return m.ttm_net ?? m.now_net; }
function moverPriorTtmNet(m) { return m.prior_ttm_net ?? m.prev_net; }

const EXEC_SHEET = 'Executive Summary';
const CUR_YEAR = '2026';
const PRIOR_YEAR = '2025';

// Per-year column layouts. These match daily-revenue-detail.xlsx exactly.
// "rev" = revenue columns that contribute to the gross daily total.
// "creditsCol" / "netCol" = NEW columns appended to the right.
const YEAR_LAYOUT = {
  '2025': {
    rev: ['C','D','E','F','O','P','Q','R','S','T','U','V','W'],   // AFL,AFCloud,Cloud,HB$,HB Browser,Featured,FB Social,CatBanners,HomePage,CustomEmail,EmailBanners,Hardware,AF360
    creditsCol: 'X',
    netCol: 'Y',
    HiBid: ['F'],
    AuctionFlex: ['C','D','E','W'],
    Featured: ['P'],
    OtherAdvertising: ['O','Q','R','S','T','U'],
    Hardware: ['V'],
  },
  '2026': {
    rev: ['C','D','E','F','O','P','Q','R','S','T','U','V','W','X','Y'],
    creditsCol: 'Z',
    netCol: 'AA',
    HiBid: ['F'],
    AuctionFlex: ['C','D','E','Y'],
    Featured: ['P'],
    OtherAdvertising: ['O','Q','R','S','T','U','V','W'],
    Hardware: ['X'],
  },
};

// Color palette
const C = {
  bandBg: 'FFE8F1F8', bandText: 'FF1F4E79',
  titleBg: 'FF1F4E79', titleText: 'FFFFFFFF',
  altBg: 'FFF7FAFC', rule: 'FFD0D7DE',
  green: 'FF1A7F37', red: 'FFCF222E',
  textMuted: 'FF656D76', highlightBg: 'FFFFF8C5', highlightBorder: 'FFE3B341',
};

// ---------- Utilities ----------
const colLetter = (n) => { let s=''; while(n>0){const m=(n-1)%26; s=String.fromCharCode(65+m)+s; n=Math.floor((n-1)/26);} return s; };
const colIndex  = (l) => { let n=0; for(const c of l) n = n*26 + (c.charCodeAt(0)-64); return n; };
const yyyymmddOf = (date) => date.getUTCFullYear()*10000 + (date.getUTCMonth()+1)*100 + date.getUTCDate();
const dateOfRow = (rowIdx /* 1-based */) => { /* row 2 = Jan 1 of year, so row N -> day N-1 of year */ };

function ymdFromExcelDate(v) {
  if (!(v instanceof Date)) return null;
  return v.getUTCFullYear()*10000 + (v.getUTCMonth()+1)*100 + v.getUTCDate();
}

// SUMIFS expression that sums multiple columns of `year` sheet across a date range
function sumIfsBetween(year, cols, startRef, endRef) {
  return cols.map((c) =>
    `SUMIFS('${year}'!${c}:${c},'${year}'!$A:$A,">="&${startRef},'${year}'!$A:$A,"<="&${endRef})`
  ).join('+');
}

// ---------- Step 1: add Credits + Net columns to daily-revenue-detail.xlsx ----------
function addCreditsAndNet(wb) {
  for (const year of ['2025', '2026']) {
    const ws = wb.getWorksheet(year);
    if (!ws) { console.warn(`[skip] No ${year} sheet`); continue; }
    const layout = YEAR_LAYOUT[year];
    const credCol = layout.creditsCol;
    const netCol  = layout.netCol;
    const credIdx = colIndex(credCol);
    const netIdx  = colIndex(netCol);

    // Headers in row 1
    const credHeader = ws.getCell(`${credCol}1`);
    credHeader.value = 'Credits & Reversals';
    credHeader.font = { bold: true };
    credHeader.alignment = { horizontal: 'center', vertical: 'middle' };

    const netHeader = ws.getCell(`${netCol}1`);
    netHeader.value = 'Net Billed Revenue';
    netHeader.font = { bold: true };
    netHeader.alignment = { horizontal: 'center', vertical: 'middle' };

    // Set widths
    ws.getColumn(credIdx).width = 16;
    ws.getColumn(netIdx).width  = 18;

    // Iterate every data row, look up date in col A, set credits + net formula
    let credCount = 0, netCount = 0;
    for (let r = 2; r <= ws.rowCount; r++) {
      const dateVal = ws.getCell(`A${r}`).value;
      const ymd = ymdFromExcelDate(dateVal);
      if (!ymd) continue;
      const credits = CREDITS[year]?.[String(ymd)] ?? 0;

      const credCell = ws.getCell(`${credCol}${r}`);
      // Only write if changed (avoid formula clobber - this column is brand new so safe)
      credCell.value = credits;
      credCell.numFmt = '"$"#,##0.00;[Red]-"$"#,##0.00;""';
      credCount++;

      // Net = sum(rev cols) - credits
      const sumExpr = layout.rev.join('+') + r + '-' + credCol + r;
      // Build it properly: e.g., =C2+D2+E2+F2+O2+P2+...+Y2-Z2
      const netFormula = layout.rev.map((c) => `${c}${r}`).join('+') + `-${credCol}${r}`;
      const netCell = ws.getCell(`${netCol}${r}`);
      netCell.value = { formula: netFormula };
      netCell.numFmt = '"$"#,##0.00;[Red]-"$"#,##0.00;""';
      netCount++;
    }
    console.log(`  [${year}] wrote ${credCount} credit values, ${netCount} net formulas (cols ${credCol}/${netCol})`);
  }
}

// ---------- Step 2: weekly credits aggregation (for weekly-comparisons.xlsx) ----------
function weeklyCreditSum(year, weekStartYmd, weekEndYmd) {
  let s = 0;
  for (let d = parseDate(weekStartYmd); d <= parseDate(weekEndYmd); d = addDays(d, 1)) {
    const k = String(yyyymmddOf(d));
    s += CREDITS[year]?.[k] ?? 0;
  }
  return s;
}
function parseDate(ymd) {
  const y = Math.floor(ymd / 10000);
  const m = Math.floor((ymd % 10000) / 100);
  const d = ymd % 100;
  return new Date(Date.UTC(y, m - 1, d));
}
function addDays(d, n) { return new Date(d.getTime() + n * 86400000); }

function updateWeeklyComparisons(wb) {
  const ws = wb.getWorksheet('Sheet1');
  if (!ws) { console.warn('[skip] No Sheet1 in weekly-comparisons'); return; }

  // Hardcoded by structure rule:
  //   2026 block rows 69-90; row 69 col B onwards = week-start dates (Sundays)
  //   row 88 = Total formula (do not touch)
  //   rows 89, 90 = currently blank → use for Credits & Net
  const labelCell89 = ws.getCell('A89');
  labelCell89.value = 'Credits & Reversals';
  labelCell89.font = { bold: true };

  const labelCell90 = ws.getCell('A90');
  labelCell90.value = 'Net Revenue';
  labelCell90.font = { bold: true };

  // For each week column B..BA (52 weeks), look up the week-start date in row 69
  // and write the weekly credit sum + net formula
  let wkWritten = 0;
  for (let col = 2; col <= 53; col++) {
    const colL = colLetter(col);
    const startVal = ws.getCell(`${colL}69`).value;
    let startDate;
    if (startVal instanceof Date) {
      startDate = startVal;
    } else if (startVal && typeof startVal === 'object' && startVal.result instanceof Date) {
      startDate = startVal.result;
    } else if (startVal === null || startVal === undefined || startVal === '') {
      continue;
    } else {
      continue;
    }
    // Week is Sun (start) → Sat (start+6)
    const startYmd = yyyymmddOf(startDate);
    const endDate = new Date(startDate.getTime() + 6 * 86400000);
    const endYmd = yyyymmddOf(endDate);
    const sum = weeklyCreditSum('2026', startYmd, endYmd);
    if (sum >= 0) {  // include zero weeks too, so the row is fully populated
      const credCell = ws.getCell(`${colL}89`);
      credCell.value = Math.round(sum * 100) / 100;
      credCell.numFmt = '"$"#,##0.00;[Red]-"$"#,##0.00;""';
      const netCell = ws.getCell(`${colL}90`);
      netCell.value = { formula: `${colL}88-${colL}89` };
      netCell.numFmt = '"$"#,##0.00;[Red]-"$"#,##0.00;""';
      wkWritten++;
    }
  }
  console.log(`  [weekly-comparisons 2026] populated ${wkWritten} weekly credit/net cells`);
}

// ---------- Step 3: build the Executive Summary tab ----------
function styleTitle(cell)    { cell.font = { name:'Calibri', size:20, bold:true, color:{argb:C.titleText} }; cell.alignment = { vertical:'middle', horizontal:'left', indent:1 }; cell.fill = { type:'pattern', pattern:'solid', fgColor:{argb:C.titleBg} }; }
function styleSubtitle(cell) { cell.font = { name:'Calibri', size:11, italic:true, color:{argb:C.textMuted} }; cell.alignment = { vertical:'middle', horizontal:'left', indent:1 }; }
function styleBand(ws, range, label) {
  ws.mergeCells(range);
  const cell = ws.getCell(range.split(':')[0]);
  cell.value = label;
  cell.font = { name:'Calibri', size:11, bold:true, color:{argb:C.bandText} };
  cell.alignment = { vertical:'middle', horizontal:'left', indent:1 };
  cell.fill = { type:'pattern', pattern:'solid', fgColor:{argb:C.bandBg} };
  cell.border = { top:{style:'thin',color:{argb:C.bandText}}, bottom:{style:'thin',color:{argb:C.bandText}} };
}
function styleColHeader(cell) { cell.font = { name:'Calibri', size:10, bold:true, color:{argb:C.textMuted} }; cell.alignment = { vertical:'middle', horizontal:'right' }; cell.border = { bottom:{style:'thin',color:{argb:C.rule}} }; }
function styleLabel(cell, { indent=1, bold=false } = {}) { cell.font = { name:'Calibri', size:11, bold }; cell.alignment = { vertical:'middle', horizontal:'left', indent }; }
function styleNumber(cell, fmt) { cell.numFmt = fmt; cell.font = { name:'Calibri', size:11 }; cell.alignment = { vertical:'middle', horizontal:'right' }; }
function styleYoY(cell)         { cell.numFmt = '+0.0%;-0.0%;0.0%;@'; cell.font = { name:'Calibri', size:10, italic:true, color:{argb:C.textMuted} }; cell.alignment = { vertical:'middle', horizontal:'right' }; }

function buildExecSummary(wb) {
  // Drop existing
  const existing = wb.getWorksheet(EXEC_SHEET);
  if (existing) wb.removeWorksheet(existing.id);

  const ws = wb.addWorksheet(EXEC_SHEET, {
    properties: { tabColor: { argb: C.titleBg } },
    views: [{ showGridLines: false, zoomScale: 100, state:'frozen', xSplit:0, ySplit:2 }],
    pageSetup: { orientation: 'landscape', fitToPage: true, fitToWidth: 1, fitToHeight: 0 },
  });

  // Reorder to leftmost
  const newIdx = wb._worksheets.findIndex((w) => w && w.name === EXEC_SHEET);
  if (newIdx > -1) {
    const tab = wb._worksheets.splice(newIdx, 1)[0];
    let firstReal = 1;
    while (firstReal < wb._worksheets.length && !wb._worksheets[firstReal]) firstReal++;
    wb._worksheets.splice(firstReal, 0, tab);
    let order = 0;
    for (let i = 0; i < wb._worksheets.length; i++) {
      if (wb._worksheets[i]) wb._worksheets[i].orderNo = order++;
    }
  }

  // Column widths
  ws.getColumn(1).width = 2;     // A
  ws.getColumn(2).width = 38;    // B
  ws.getColumn(3).width = 16;    // C Last Week
  ws.getColumn(4).width = 16;    // D MTD
  ws.getColumn(5).width = 16;    // E QTD
  ws.getColumn(6).width = 16;    // F YTD
  ws.getColumn(7).width = 2;     // G spacer
  ws.getColumn(8).width = 14;    // H
  ws.getColumn(9).width = 14;    // I

  // ---------- Title ----------
  ws.getRow(1).height = 36;
  ws.mergeCells('B1:I1');
  ws.getCell('B1').value = 'EXECUTIVE REVENUE SUMMARY';
  styleTitle(ws.getCell('B1'));

  ws.getRow(2).height = 22;
  ws.mergeCells('B2:I2');
  ws.getCell('B2').value = { formula: `"Reporting period ending Saturday "&TEXT(C5,"mmmm d, yyyy")&"  ·  Week "&D5&"  ·  Q"&E5&" "&YEAR(C5)` };
  styleSubtitle(ws.getCell('B2'));

  // ---------- Reporting Periods ----------
  styleBand(ws, 'B4:I4', 'REPORTING PERIODS');
  ws.getRow(4).height = 22;

  ws.getCell('B5').value = 'Reporting end (Saturday)';
  styleLabel(ws.getCell('B5'), { bold:true });
  ws.getCell('C5').value = { formula: `TODAY()-WEEKDAY(TODAY(),1)` };
  ws.getCell('C5').numFmt = 'm/d/yyyy';
  ws.getCell('C5').font = { bold:true };
  ws.getCell('C5').alignment = { horizontal:'center' };
  ws.getCell('C5').fill = { type:'pattern', pattern:'solid', fgColor:{argb:C.highlightBg} };
  ws.getCell('C5').border = { outline: { style:'thin', color:{argb:C.highlightBorder} } };

  ws.getCell('D5').value = { formula: `INT((C5-(DATE(YEAR(C5),1,1)-(WEEKDAY(DATE(YEAR(C5),1,1),1)-1)))/7)+1` };
  ws.getCell('D5').numFmt = '0';
  ws.getCell('D5').alignment = { horizontal:'center' };
  ws.getCell('E5').value = { formula: `CEILING(D5/13,1)` };
  ws.getCell('E5').numFmt = '0';
  ws.getCell('E5').alignment = { horizontal:'center' };

  ws.getCell('C7').value = 'LAST WEEK';
  ws.getCell('D7').value = 'MONTH-TO-DATE';
  ws.getCell('E7').value = 'QUARTER-TO-DATE';
  ws.getCell('F7').value = 'YEAR-TO-DATE';
  ['C7','D7','E7','F7'].forEach((r) => styleColHeader(ws.getCell(r)));

  ws.getCell('B8').value = 'Period start';
  styleLabel(ws.getCell('B8'));
  ws.getCell('C8').value = { formula: `C5-6` };
  ws.getCell('D8').value = { formula: `DATE(YEAR(C5),MONTH(C5),1)` };
  ws.getCell('E8').value = { formula: `(DATE(YEAR(C5),1,1)-(WEEKDAY(DATE(YEAR(C5),1,1),1)-1))+((E5-1)*13)*7` };
  ws.getCell('F8').value = { formula: `DATE(YEAR(C5),1,1)` };
  ['C8','D8','E8','F8'].forEach((r) => {
    const cell = ws.getCell(r);
    cell.numFmt = 'm/d/yyyy';
    cell.alignment = { horizontal:'right' };
    cell.font = { name:'Calibri', size:11, color:{argb:C.textMuted} };
  });

  ws.getCell('B9').value = 'Period end';
  styleLabel(ws.getCell('B9'));
  ['C9','D9','E9','F9'].forEach((r) => {
    ws.getCell(r).value = { formula: `C5` };
    ws.getCell(r).numFmt = 'm/d/yyyy';
    ws.getCell(r).alignment = { horizontal:'right' };
    ws.getCell(r).font = { name:'Calibri', size:11, color:{argb:C.textMuted} };
  });

  // ---------- Revenue (Gross / Credits / Net) ----------
  styleBand(ws, 'B11:I11', 'REVENUE');
  ws.getRow(11).height = 22;

  ws.getCell('C13').value = 'LAST WEEK';
  ws.getCell('D13').value = 'MONTH-TO-DATE';
  ws.getCell('E13').value = 'QUARTER-TO-DATE';
  ws.getCell('F13').value = 'YEAR-TO-DATE';
  ['C13','D13','E13','F13'].forEach((r) => styleColHeader(ws.getCell(r)));

  const periodCols = ['C','D','E','F'];
  const allCurRev   = YEAR_LAYOUT[CUR_YEAR].rev;
  const allPriorRev = YEAR_LAYOUT[PRIOR_YEAR].rev;
  const curCredCol   = YEAR_LAYOUT[CUR_YEAR].creditsCol;
  const priorCredCol = YEAR_LAYOUT[PRIOR_YEAR].creditsCol;

  const sumGross = (year, cols, sRef, eRef) => sumIfsBetween(year, cols, sRef, eRef);
  const sumCredits = (year, credCol, sRef, eRef) => sumIfsBetween(year, [credCol], sRef, eRef);

  // Row 14: Gross Billed
  ws.getCell('B14').value = 'Gross Billed Revenue';
  styleLabel(ws.getCell('B14'), { indent:1 });
  periodCols.forEach((pc) => {
    const f = sumGross(CUR_YEAR, allCurRev, `${pc}8`, `${pc}9`);
    ws.getCell(`${pc}14`).value = { formula: f };
    styleNumber(ws.getCell(`${pc}14`), '"$"#,##0;[Red]-"$"#,##0;"–"');
  });

  // Row 15: (–) Credits & Reversals
  ws.getCell('B15').value = '(–) Credits & Reversals';
  styleLabel(ws.getCell('B15'), { indent:1 });
  periodCols.forEach((pc) => {
    const f = sumCredits(CUR_YEAR, curCredCol, `${pc}8`, `${pc}9`);
    ws.getCell(`${pc}15`).value = { formula: `-(${f})` };
    styleNumber(ws.getCell(`${pc}15`), '"$"#,##0;[Red]-"$"#,##0;"–"');
    ws.getCell(`${pc}15`).font = { name:'Calibri', size:11, color:{argb:C.red} };
  });

  // Row 16: = Net Revenue (BOLD)
  ws.getCell('B16').value = '= Net Revenue';
  styleLabel(ws.getCell('B16'), { indent:1, bold:true });
  periodCols.forEach((pc) => {
    ws.getCell(`${pc}16`).value = { formula: `${pc}14+${pc}15` };
    styleNumber(ws.getCell(`${pc}16`), '"$"#,##0;[Red]-"$"#,##0;"–"');
    ws.getCell(`${pc}16`).font = { name:'Calibri', size:11, bold:true };
    ws.getCell(`${pc}16`).border = { top:{style:'thin',color:{argb:C.rule}} };
  });

  // Row 17: vs same period last year (NET vs NET)
  ws.getCell('B17').value = 'vs. same period last year (Net)';
  ws.getCell('B17').font = { name:'Calibri', size:10, italic:true, color:{argb:C.textMuted} };
  ws.getCell('B17').alignment = { vertical:'middle', horizontal:'left', indent:2 };
  periodCols.forEach((pc) => {
    const fGrossPrior   = sumGross(PRIOR_YEAR, allPriorRev, `EDATE(${pc}8,-12)`, `EDATE(${pc}9,-12)`);
    const fCreditsPrior = sumCredits(PRIOR_YEAR, priorCredCol, `EDATE(${pc}8,-12)`, `EDATE(${pc}9,-12)`);
    const priorNet = `(${fGrossPrior})-(${fCreditsPrior})`;
    const formula = `IFERROR(IF((${priorNet})=0,"",${pc}16/(${priorNet})-1),"")`;
    ws.getCell(`${pc}17`).value = { formula };
    styleYoY(ws.getCell(`${pc}17`));
  });

  // ---------- By category (gross) ----------
  ws.getCell('B19').value = 'By category (gross)';
  ws.getCell('B19').font = { name:'Calibri', size:10, bold:true, color:{argb:C.textMuted} };
  ws.getCell('B19').alignment = { vertical:'middle', horizontal:'left', indent:1 };

  let r = 20;
  const catRows = [
    ['HiBid (Marketplace fees)',                 YEAR_LAYOUT[CUR_YEAR].HiBid,            YEAR_LAYOUT[PRIOR_YEAR].HiBid],
    ['Auction Flex (AFL + Cloud + AF360)',       YEAR_LAYOUT[CUR_YEAR].AuctionFlex,      YEAR_LAYOUT[PRIOR_YEAR].AuctionFlex],
    ['Featured Auctions',                        YEAR_LAYOUT[CUR_YEAR].Featured,         YEAR_LAYOUT[PRIOR_YEAR].Featured],
    ['Other Advertising (Banners + Email + FB)', YEAR_LAYOUT[CUR_YEAR].OtherAdvertising, YEAR_LAYOUT[PRIOR_YEAR].OtherAdvertising],
    ['Hardware',                                 YEAR_LAYOUT[CUR_YEAR].Hardware,         YEAR_LAYOUT[PRIOR_YEAR].Hardware],
  ];
  for (const [label, cur, prior] of catRows) {
    ws.getCell(`B${r}`).value = label;
    styleLabel(ws.getCell(`B${r}`), { indent:2 });
    periodCols.forEach((pc) => {
      const f = sumGross(CUR_YEAR, cur, `${pc}8`, `${pc}9`);
      ws.getCell(`${pc}${r}`).value = { formula: f };
      styleNumber(ws.getCell(`${pc}${r}`), '"$"#,##0;[Red]-"$"#,##0;"–"');
    });
    // YoY underneath
    const yRow = r + 1;
    ws.getCell(`B${yRow}`).value = 'vs. same period last year';
    ws.getCell(`B${yRow}`).font = { name:'Calibri', size:10, italic:true, color:{argb:C.textMuted} };
    ws.getCell(`B${yRow}`).alignment = { vertical:'middle', horizontal:'left', indent:3 };
    periodCols.forEach((pc) => {
      const fPrior = sumGross(PRIOR_YEAR, prior, `EDATE(${pc}8,-12)`, `EDATE(${pc}9,-12)`);
      const formula = `IFERROR(IF((${fPrior})=0,"",${pc}${r}/(${fPrior})-1),"")`;
      ws.getCell(`${pc}${yRow}`).value = { formula };
      styleYoY(ws.getCell(`${pc}${yRow}`));
    });
    r = yRow + 2;
  }

  // ---------- 13-Week Trend (NET) ----------
  r += 1;
  styleBand(ws, `B${r}:I${r}`, '13-WEEK NET REVENUE TREND');
  ws.getRow(r).height = 22;
  r += 2;

  const trendHeaders = ['Week ending','HiBid','Auction Flex','Featured','Other Ads','Hardware','NET','Trend'];
  trendHeaders.forEach((h, i) => {
    const cell = ws.getCell(`${colLetter(2+i)}${r}`);
    cell.value = h;
    styleColHeader(cell);
    cell.alignment = { vertical:'middle', horizontal: i===0 ? 'left' : 'right' };
  });
  r += 1;
  const trendStart = r;
  for (let w = 12; w >= 0; w--) {
    const weekEndRef = `C5-${w*7}`;
    const weekStartRef = `C5-${w*7+6}`;
    ws.getCell(`B${r}`).value = { formula: weekEndRef };
    ws.getCell(`B${r}`).numFmt = 'm/d';
    ws.getCell(`B${r}`).alignment = { horizontal:'left' };
    const catColsList = [
      YEAR_LAYOUT[CUR_YEAR].HiBid,
      YEAR_LAYOUT[CUR_YEAR].AuctionFlex,
      YEAR_LAYOUT[CUR_YEAR].Featured,
      YEAR_LAYOUT[CUR_YEAR].OtherAdvertising,
      YEAR_LAYOUT[CUR_YEAR].Hardware,
    ];
    catColsList.forEach((cols, ci) => {
      const colL = colLetter(3 + ci);
      ws.getCell(`${colL}${r}`).value = { formula: sumGross(CUR_YEAR, cols, weekStartRef, weekEndRef) };
      styleNumber(ws.getCell(`${colL}${r}`), '"$"#,##0;[Red]-"$"#,##0;"–"');
    });
    // NET = SUM(C..G) - credits for that week
    const credF = sumCredits(CUR_YEAR, curCredCol, weekStartRef, weekEndRef);
    ws.getCell(`H${r}`).value = { formula: `SUM(C${r}:G${r})-(${credF})` };
    styleNumber(ws.getCell(`H${r}`), '"$"#,##0;[Red]-"$"#,##0;"–"');
    ws.getCell(`H${r}`).font = { ...ws.getCell(`H${r}`).font, bold:true };
    ws.getCell(`I${r}`).value = { formula: `H${r}` };
    ws.getCell(`I${r}`).numFmt = ';;;';
    r += 1;
  }
  const trendEnd = r - 1;
  ws.addConditionalFormatting({
    ref: `I${trendStart}:I${trendEnd}`,
    rules: [{ type:'dataBar', cfvo:[{type:'min'},{type:'max'}], color:{argb:C.bandText}, gradient:false, showValue:false, priority:1 }],
  });
  for (let rr = trendStart; rr <= trendEnd; rr++) {
    if ((rr - trendStart) % 2 === 1) {
      for (let cc = 2; cc <= 9; cc++) {
        ws.getCell(`${colLetter(cc)}${rr}`).fill = { type:'pattern', pattern:'solid', fgColor:{argb:C.altBg} };
      }
    }
  }

  // ---------- Top Movers ----------
  r = trendEnd + 2;
  styleBand(ws, `B${r}:I${r}`, 'TOP MOVERS — BY CATEGORY (WoW GROSS) · BY CUSTOMER (TTM YoY NET, SNAPSHOT)');
  ws.getRow(r).height = 22;
  r += 2;

  // Sub-section A: by category (formula-based, recomputed live)
  ws.getCell(`B${r}`).value = 'By Category';
  ws.getCell(`B${r}`).font = { name:'Calibri', size:10, bold:true, color:{argb:C.textMuted} };
  ws.getCell(`B${r}`).alignment = { vertical:'middle', horizontal:'left', indent:1 };
  r += 1;
  ws.getCell(`B${r}`).value = 'Category';
  ws.getCell(`C${r}`).value = 'This Week';
  ws.getCell(`D${r}`).value = 'Prior Week';
  ws.getCell(`E${r}`).value = 'Δ $';
  ws.getCell(`F${r}`).value = 'Δ %';
  ['B','C','D','E','F'].forEach((c) => styleColHeader(ws.getCell(`${c}${r}`)));
  ws.getCell(`B${r}`).alignment = { horizontal:'left' };
  r += 1;
  // Reuse hidden helper: this week start = C5-6, this week end = C5; prior week = C5-13..C5-7
  const cats = [
    ['HiBid',          YEAR_LAYOUT[CUR_YEAR].HiBid],
    ['Auction Flex',   YEAR_LAYOUT[CUR_YEAR].AuctionFlex],
    ['Featured',       YEAR_LAYOUT[CUR_YEAR].Featured],
    ['Other Ads',      YEAR_LAYOUT[CUR_YEAR].OtherAdvertising],
    ['Hardware',       YEAR_LAYOUT[CUR_YEAR].Hardware],
  ];
  for (const [label, cols] of cats) {
    ws.getCell(`B${r}`).value = label;
    styleLabel(ws.getCell(`B${r}`), { indent:2 });
    const fNow  = sumGross(CUR_YEAR, cols, 'C5-6', 'C5');
    const fPrev = sumGross(CUR_YEAR, cols, 'C5-13', 'C5-7');
    ws.getCell(`C${r}`).value = { formula: fNow };
    ws.getCell(`D${r}`).value = { formula: fPrev };
    ws.getCell(`E${r}`).value = { formula: `C${r}-D${r}` };
    ws.getCell(`F${r}`).value = { formula: `IFERROR(IF(D${r}=0,"",E${r}/D${r}),"")` };
    styleNumber(ws.getCell(`C${r}`), '"$"#,##0;[Red]-"$"#,##0;"–"');
    styleNumber(ws.getCell(`D${r}`), '"$"#,##0;[Red]-"$"#,##0;"–"');
    styleNumber(ws.getCell(`E${r}`), '"$"#,##0;[Red]-"$"#,##0;"–"');
    styleNumber(ws.getCell(`F${r}`), '+0.0%;-0.0%;0.0%;@');
    r += 1;
  }
  r += 1;

  // Sub-section B: by customer (snapshot)
  const custSub = MOVERS._snapshot_week_label && MOVERS._ttm_start_ymd
    ? `${MOVERS._snapshot_week_label}; TTM ${MOVERS._ttm_start_ymd}–${MOVERS._ttm_end_ymd} vs ${MOVERS._prior_ttm_start_ymd}–${MOVERS._prior_ttm_end_ymd} (net)`
    : (MOVERS._now_week || 'TTM YoY');
  ws.getCell(`B${r}`).value = `By Customer (snapshot — ${custSub})`;
  ws.getCell(`B${r}`).font = { name:'Calibri', size:10, bold:true, color:{argb:C.textMuted} };
  ws.getCell(`B${r}`).alignment = { vertical:'middle', horizontal:'left', indent:1 };
  r += 1;
  ws.getCell(`B${r}`).value = 'Customer';
  ws.getCell(`C${r}`).value = 'This TTM (Net)';
  ws.getCell(`D${r}`).value = 'Prior TTM (Net)';
  ws.getCell(`E${r}`).value = 'Δ $';
  ws.getCell(`F${r}`).value = 'Direction';
  ['B','C','D','E','F'].forEach((c) => styleColHeader(ws.getCell(`${c}${r}`)));
  ws.getCell(`B${r}`).alignment = { horizontal:'left' };
  r += 1;

  // Top 5 gainers
  const gainers = [...MOVERS.movers].filter((m) => m.delta > 0).sort((a,b) => b.delta - a.delta).slice(0, 5);
  const decliners = [...MOVERS.movers].filter((m) => m.delta < 0).sort((a,b) => a.delta - b.delta).slice(0, 5);

  // Gainers header
  ws.getCell(`B${r}`).value = 'Top Gainers';
  ws.getCell(`B${r}`).font = { name:'Calibri', size:10, italic:true, color:{argb:C.green} };
  ws.getCell(`B${r}`).alignment = { vertical:'middle', horizontal:'left', indent:1 };
  r += 1;
  for (const m of gainers) {
    ws.getCell(`B${r}`).value = m.name;
    styleLabel(ws.getCell(`B${r}`), { indent:2 });
    ws.getCell(`C${r}`).value = moverTtmNet(m);
    ws.getCell(`D${r}`).value = moverPriorTtmNet(m);
    ws.getCell(`E${r}`).value = m.delta;
    ws.getCell(`F${r}`).value = '▲';
    styleNumber(ws.getCell(`C${r}`), '"$"#,##0;[Red]-"$"#,##0;"–"');
    styleNumber(ws.getCell(`D${r}`), '"$"#,##0;[Red]-"$"#,##0;"–"');
    styleNumber(ws.getCell(`E${r}`), '"$"#,##0;[Red]-"$"#,##0;"–"');
    ws.getCell(`F${r}`).font = { color:{argb:C.green}, bold:true };
    ws.getCell(`F${r}`).alignment = { horizontal:'center' };
    r += 1;
  }

  // Decliners header
  ws.getCell(`B${r}`).value = 'Top Decliners';
  ws.getCell(`B${r}`).font = { name:'Calibri', size:10, italic:true, color:{argb:C.red} };
  ws.getCell(`B${r}`).alignment = { vertical:'middle', horizontal:'left', indent:1 };
  r += 1;
  for (const m of decliners) {
    ws.getCell(`B${r}`).value = m.name;
    styleLabel(ws.getCell(`B${r}`), { indent:2 });
    ws.getCell(`C${r}`).value = moverTtmNet(m);
    ws.getCell(`D${r}`).value = moverPriorTtmNet(m);
    ws.getCell(`E${r}`).value = m.delta;
    ws.getCell(`F${r}`).value = '▼';
    styleNumber(ws.getCell(`C${r}`), '"$"#,##0;[Red]-"$"#,##0;"–"');
    styleNumber(ws.getCell(`D${r}`), '"$"#,##0;[Red]-"$"#,##0;"–"');
    styleNumber(ws.getCell(`E${r}`), '"$"#,##0;[Red]-"$"#,##0;"–"');
    ws.getCell(`F${r}`).font = { color:{argb:C.red}, bold:true };
    ws.getCell(`F${r}`).alignment = { horizontal:'center' };
    r += 1;
  }

  // ---------- Sales Pipeline & Bookings (LIVE cross-workbook formulas) ----------
  r += 1;
  styleBand(ws, `B${r}:I${r}`, 'SALES PIPELINE & BOOKINGS — Q2 2026 (live link to 2026Q2-sales-pipeline.xlsx)');
  ws.getRow(r).height = 22;
  r += 2;
  ws.getCell(`B${r}`).value = 'Track';
  ws.getCell(`C${r}`).value = 'Q2 Booked';
  ws.getCell(`D${r}`).value = 'Q2 Plan';
  ws.getCell(`E${r}`).value = '% to Plan';
  ws.getCell(`F${r}`).value = 'Q2 Forecast';
  ws.getCell(`G${r}`).value = 'To-Go';
  ws.getCell(`H${r}`).value = 'Pipeline';
  ws.getCell(`I${r}`).value = 'Coverage';
  ['B','C','D','E','F','G','H','I'].forEach((c) => styleColHeader(ws.getCell(`${c}${r}`)));
  ws.getCell(`B${r}`).alignment = { horizontal:'left' };
  r += 1;

  // External workbook reference using full path
  // Excel path syntax: 'C:\full\path\[file.xlsx]Sheet'!Cell
  const salesDir  = path.dirname(SALES_TEMPLATE_PATH).replace(/\\/g, '\\');
  const salesFile = path.basename(SALES_TEMPLATE_PATH);
  const xref = (sheet, cell) => `'${salesDir}\\[${salesFile}]${sheet}'!${cell}`;

  // Map (label, units, sourceCells: bookedCell, planCell, forecastCell, pipelineCell?)
  // From Summary sheet (G6=Q2, H8=Target, W6=Q2 Forecast):
  //   row 10: Payments ARR — G10 booked, H10 plan, W10 forecast; pipeline from 1a Payments Pipeline sheet most-recent col, F17 (week 3)
  //   row 12: Featured     — G12 booked, H12 plan, W12 forecast
  //   row 13: Fixed Ad     — G13/H13/W13
  //   row 14: Total Adv    — G14/H14/W14
  //   row 16: Net New Cust — G16/H16/W16
  //   row 17: Software MRR — G17/H17/W17
  //   row 19: Monthly GMV  — G19/H19 (no Q2 forecast in same place, use W19)
  //
  // For pipeline coverage we use the live total pipeline values from the per-track Pipeline sheets.
  // To keep it simple/durable, we'll only show pipeline + coverage where the Pipeline sheet has a stable cell:
  //   Payments     -> '1a. Payments Pipeline'!P17 (Week 13 = end-of-quarter total pipeline)
  //   Software MRR -> '2a. Software Pipeline'!P? (TBD - skip for v1, leave blank)
  //   Customers    -> '3a. Customer Pipeline'!P20
  //
  // For the most-recent week, since we don't know which week is current, point at the last-populated col.
  // Simplest: point at Week 3 (col F) since that's the most recent populated week per the snapshot, with a NOTE
  // that this needs to advance each week.

  const tracks = [
    { label:'Payments ARR ($k)',         booked:xref('Summary','G10'),  plan:xref('Summary','H10'),  forecast:xref('Summary','W10'),  pipeline:xref('1a. Payments Pipeline', 'F17') },
    { label:'New Software MRR ($k)',     booked:xref('Summary','G17'),  plan:xref('Summary','H17'),  forecast:xref('Summary','W17'),  pipeline:null },
    { label:'Net New Customers',         booked:xref('Summary','G16'),  plan:xref('Summary','H16'),  forecast:xref('Summary','W16'),  pipeline:xref('3a. Customer Pipeline', 'F20') },
    { label:'Featured Auctions ($k)',    booked:xref('Summary','G12'),  plan:xref('Summary','H12'),  forecast:xref('Summary','W12'),  pipeline:null },
    { label:'Fixed Ad Sales ($k)',       booked:xref('Summary','G13'),  plan:xref('Summary','H13'),  forecast:xref('Summary','W13'),  pipeline:null },
    { label:'Total Advertising ($k)',    booked:xref('Summary','G14'),  plan:xref('Summary','H14'),  forecast:xref('Summary','W14'),  pipeline:null },
    { label:'Monthly GMV Potential ($k/mo)', booked:xref('Summary','G19'), plan:xref('Summary','H19'), forecast:xref('Summary','W19'), pipeline:null },
  ];
  for (const t of tracks) {
    ws.getCell(`B${r}`).value = t.label;
    styleLabel(ws.getCell(`B${r}`), { indent:1 });
    ws.getCell(`C${r}`).value = { formula: t.booked };
    ws.getCell(`D${r}`).value = { formula: t.plan };
    ws.getCell(`E${r}`).value = { formula: `IFERROR(C${r}/D${r},"")` };
    ws.getCell(`F${r}`).value = { formula: t.forecast };
    ws.getCell(`G${r}`).value = { formula: `D${r}-C${r}` };       // To-Go = Plan - Booked
    if (t.pipeline) {
      ws.getCell(`H${r}`).value = { formula: t.pipeline };
      ws.getCell(`I${r}`).value = { formula: `IFERROR(H${r}/G${r},"")` }; // Coverage = Pipeline / To-Go
    } else {
      ws.getCell(`H${r}`).value = '';
      ws.getCell(`I${r}`).value = '';
    }
    styleNumber(ws.getCell(`C${r}`), '#,##0');
    styleNumber(ws.getCell(`D${r}`), '#,##0');
    styleNumber(ws.getCell(`E${r}`), '0.0%');
    styleNumber(ws.getCell(`F${r}`), '#,##0');
    styleNumber(ws.getCell(`G${r}`), '#,##0');
    styleNumber(ws.getCell(`H${r}`), '#,##0');
    styleNumber(ws.getCell(`I${r}`), '0.0%');
    r += 1;
  }

  // ---------- Commentary ----------
  r += 1;
  styleBand(ws, `B${r}:I${r}`, 'WHAT CHANGED — COMMENTARY');
  ws.getRow(r).height = 22;
  r += 1;
  const cStart = r, cEnd = r + 5;
  ws.mergeCells(`B${cStart}:I${cEnd}`);
  const cc = ws.getCell(`B${cStart}`);
  cc.value = '(Type your weekly commentary here — what moved, why, and what to watch.)';
  cc.font = { name:'Calibri', size:11, italic:true, color:{argb:C.textMuted} };
  cc.alignment = { vertical:'top', horizontal:'left', wrapText:true, indent:1 };
  cc.fill = { type:'pattern', pattern:'solid', fgColor:{argb:C.altBg} };
  cc.border = { top:{style:'thin',color:{argb:C.rule}}, bottom:{style:'thin',color:{argb:C.rule}}, left:{style:'thin',color:{argb:C.rule}}, right:{style:'thin',color:{argb:C.rule}} };
  for (let rr = cStart; rr <= cEnd; rr++) ws.getRow(rr).height = 22;
  r = cEnd + 2;

  // ---------- Notes ----------
  styleBand(ws, `B${r}:I${r}`, 'DATA SOURCES & NOTES');
  ws.getRow(r).height = 22;
  r += 1;
  const notes = [
    '• Revenue: live SUMIFS on the 2026 sheet (current) and 2025 sheet (YoY). Net Revenue uses col Z (Credits) and AA (Net Billed) on 2026 and X/Y on 2025.',
    '• Top Movers — by category: live formulas. By customer: TTM net snapshot (top-movers.json). Re-run scripts/data/_build-ttm-top-movers.js after warehouse refresh, then build-everything.js.',
    '• Pipeline & bookings: LIVE links to ' + salesFile + '. If the file is closed, Excel uses cached values; click "Update Links" to refresh. Update path at Q3 rollover.',
    '• To-Go Coverage = Pipeline / (Plan − Booked). Higher is better; <100% means at-risk.',
    '• Quarter periods are 13-week-aligned (Q2 2026 = Sun 3/29 → Sat 6/27).',
    '• To repoint everything: change cell C5 (Reporting end). Defaults to the most recent Saturday.',
  ];
  for (const n of notes) {
    ws.mergeCells(`B${r}:I${r}`);
    const cell = ws.getCell(`B${r}`);
    cell.value = n;
    cell.font = { name:'Calibri', size:10, color:{argb:C.textMuted} };
    cell.alignment = { vertical:'middle', horizontal:'left', indent:1, wrapText:true };
    ws.getRow(r).height = 18;
    r += 1;
  }

  // YoY color conditional formatting for any % cells that are >0 / <0 in the upper region
  ws.addConditionalFormatting({
    ref: 'C14:F45',
    rules: [
      { type:'cellIs', operator:'greaterThan', formulae:['0'], style:{ font:{ color:{argb:C.green} } }, priority:10 },
      { type:'cellIs', operator:'lessThan',    formulae:['0'], style:{ font:{ color:{argb:C.red}   } }, priority:11 },
    ],
  });
}

// ---------- main ----------
async function main() {
  console.log('Loading daily-revenue-detail.xlsx...');
  const dailyWb = new ExcelJS.Workbook();
  await dailyWb.xlsx.readFile(DAILY_FILE);

  console.log('Step 1: adding Credits + Net columns to 2025 and 2026 sheets...');
  addCreditsAndNet(dailyWb);

  // Note: the Executive Summary tab is no longer maintained in daily-revenue-detail.xlsx.
  // It lives in Executive Agent/revenue/spreadsheets/executive-summary.xlsx and is built by
  // scripts/build-exec-workbook.js.

  console.log(`Saving ${DAILY_FILE}...`);
  await dailyWb.xlsx.writeFile(DAILY_FILE);

  console.log('Loading weekly-comparisons.xlsx...');
  const weeklyWb = new ExcelJS.Workbook();
  await weeklyWb.xlsx.readFile(WEEKLY_FILE);

  console.log('Step 3: adding Credits + Net rows (89, 90) to weekly-comparisons 2026 block...');
  updateWeeklyComparisons(weeklyWb);

  console.log(`Saving ${WEEKLY_FILE}...`);
  await weeklyWb.xlsx.writeFile(WEEKLY_FILE);

  console.log('\nDone. Both files updated.');
}

main().catch((e) => { console.error(e); process.exit(1); });
