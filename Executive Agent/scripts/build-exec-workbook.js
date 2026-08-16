/**
 * Build / refresh revenue/spreadsheets/executive-summary.xlsx (within **Executive Agent**)
 *
 * Tabs (left → right):
 *   - Latest                  — live view of most recent Saturday (formula-driven)
 *   - Trends                  — one row per archived week, with sparkline column
 *   - <YYYYMMDD>_Week <N>     — frozen snapshot per week (pipeline + movers as values; revenue as live formulas)
 *   - _data_2026 (hidden)     — mirror of daily-revenue-detail.xlsx 2026 sheet
 *   - _data_2025 (hidden)     — mirror of 2025 sheet
 *   - _data_2024 (hidden)     — mirror of 2024 sheet (for TTM YoY category sums crossing into 2024)
 *   - _data_pipe_* (hidden) — mirrors of 2026Q2-sales-pipeline.xlsx Summary, Payments / Software / Customer pipeline sheets
 *   - _movers_<YYYYMMDD> (hidden) — top movers data per week
 *
 * Data flow:
 *   - Hidden _data_* sheets are refreshed every run from the live source workbooks.
 *   - Each weekly snapshot tab uses LIVE SUMIFS for revenue (auto-corrects late invoices for last 2 wks
 *     per workflow rule; older weeks are de-facto frozen since their source data doesn't change).
 *   - Each weekly snapshot tab uses PASTED VALUES for pipeline + top movers (true point-in-time).
 *   - Latest tab uses a formula-derived "reporting end" cell, so it always reflects most recent Saturday.
 */

const ExcelJS = require('exceljs');
const fs = require('fs');
const path = require('path');

const ROOT = path.resolve(__dirname, '..');
const STACKAI_ROOT = path.resolve(__dirname, '..', '..');
const OUT_FILE = path.join(ROOT, 'revenue/spreadsheets/executive-summary.xlsx');
const DAILY_FILE = path.join(ROOT, 'revenue/spreadsheets/daily-revenue-detail.xlsx');
const SALES_TEMPLATE = path.join(STACKAI_ROOT, 'Sales Ops', 'pipeline-weekly', '2026Q2-sales-pipeline.xlsx');

const MOVERS = JSON.parse(fs.readFileSync(path.join(__dirname, 'data/top-movers.json'), 'utf-8'));

function moverTtmNet(m) {
  return m.ttm_net ?? m.now_net;
}
function moverPriorTtmNet(m) {
  return m.prior_ttm_net ?? m.prev_net;
}

/** @param {number|string} ymd e.g. 20260418 */
function utcDateFromYmd(ymd) {
  const s = String(ymd);
  if (s.length !== 8) return null;
  const y = parseInt(s.slice(0, 4), 10);
  const mo = parseInt(s.slice(4, 6), 10);
  const d = parseInt(s.slice(6, 8), 10);
  return new Date(Date.UTC(y, mo - 1, d));
}

// Per-year column layouts (must mirror daily-revenue-detail.xlsx exactly)
const YEAR_LAYOUT = {
  '2024': {
    // daily-revenue-detail 2024: A–L (no Credits column on that year sheet)
    rev: ['C', 'D', 'E', 'F', 'G', 'H', 'I', 'J', 'K', 'L'],
    HiBid: ['E'],
    AuctionFlex: ['C', 'D', 'L'],
    Featured: ['G'],
    OtherAdvertising: ['F', 'H', 'I', 'J'],
    Hardware: ['K'],
    cols: 12,
  },
  '2025': {
    // F (HB $ Billed) is a shared formula =SUM(G:M); use G–M directly so we don't depend on Excel recalc cache.
    rev: ['C','D','E','G','H','I','J','K','L','M','O','P','Q','R','S','T','U','V','W'],
    creditsCol: 'X',
    netCol: 'Y',
    HiBid: ['G','H','I','J','K','L','M'],
    AuctionFlex: ['C','D','E','W'],
    Featured: ['P'],
    OtherAdvertising: ['O','Q','R','S','T','U'],
    Hardware: ['V'],
    cols: 25,
  },
  '2026': {
    // F (HB $ Billed) is a shared formula =SUM(G:M); use G–M directly so we don't depend on Excel recalc cache.
    rev: ['C','D','E','G','H','I','J','K','L','M','O','P','Q','R','S','T','U','V','W','X','Y'],
    creditsCol: 'Z',
    netCol: 'AA',
    HiBid: ['G','H','I','J','K','L','M'],
    AuctionFlex: ['C','D','E','Y'],
    Featured: ['P'],
    OtherAdvertising: ['O','Q','R','S','T','U','V','W'],
    Hardware: ['X'],
    cols: 27,
  },
};

const C = {
  bandBg: 'FFE8F1F8', bandText: 'FF1F4E79',
  titleBg: 'FF1F4E79', titleText: 'FFFFFFFF',
  altBg: 'FFF7FAFC', rule: 'FFD0D7DE',
  green: 'FF1A7F37', red: 'FFCF222E',
  textMuted: 'FF656D76', highlightBg: 'FFFFF8C5', highlightBorder: 'FFE3B341',
  snapshotBg: 'FFFFF4E6', snapshotBorder: 'FFE8A33D',
};

// ---------- helpers ----------
const colLetter = (n) => { let s=''; while(n>0){const m=(n-1)%26; s=String.fromCharCode(65+m)+s; n=Math.floor((n-1)/26);} return s; };
const colIndex  = (l) => { let n=0; for(const c of l) n = n*26 + (c.charCodeAt(0)-64); return n; };
const fmtYMD = (d) => `${d.getUTCFullYear()}${String(d.getUTCMonth()+1).padStart(2,'0')}${String(d.getUTCDate()).padStart(2,'0')}`;
const sheetSafeYMD = (d) => fmtYMD(d);

function priorSaturday(date) {
  // Returns the most recent Saturday on or before `date` (UTC math, time stripped)
  const d = new Date(Date.UTC(date.getUTCFullYear(), date.getUTCMonth(), date.getUTCDate()));
  const dow = d.getUTCDay(); // Sun=0, Mon=1, ..., Sat=6
  const offset = (dow + 1) % 7; // distance back to Saturday: Sun→1, Mon→2,..., Sat→0
  d.setUTCDate(d.getUTCDate() - offset);
  return d;
}
function addDays(d, n) { return new Date(d.getTime() + n * 86400000); }

function weekNumberOf(date) {
  // Per sales-weekly-snapshot.mdc: Week 1 starts on the Sunday on or before Jan 1 of the year
  // For a Saturday (week-end), the year is the year of the Saturday
  const year = date.getUTCFullYear();
  const jan1 = new Date(Date.UTC(year, 0, 1));
  const w1Start = new Date(jan1);
  w1Start.setUTCDate(jan1.getUTCDate() - jan1.getUTCDay()); // Sun on/before Jan 1
  const weekStart = addDays(date, -6);
  return Math.floor((weekStart - w1Start) / (7 * 86400000)) + 1;
}

function quarterNumberOf(weekNum) { return Math.ceil(weekNum / 13); }
function quarterStart(weekNum, year) {
  const jan1 = new Date(Date.UTC(year, 0, 1));
  const w1Start = new Date(jan1);
  w1Start.setUTCDate(jan1.getUTCDate() - jan1.getUTCDay());
  const q = quarterNumberOf(weekNum);
  return addDays(w1Start, (q - 1) * 13 * 7);
}

function sumIfsBetween(yearSheet, cols, startRef, endRef) {
  return cols.map((c) =>
    `SUMIFS('${yearSheet}'!${c}:${c},'${yearSheet}'!$A:$A,">="&${startRef},'${yearSheet}'!$A:$A,"<="&${endRef})`
  ).join('+');
}

/** Rolling gross by category across _data_2024 / _data_2025 / _data_2026 (calendar bounds per sheet). */
function sumCategoryGrossTTM(colsByYear, startRef, endRef) {
  const years = [2024, 2025, 2026];
  const chunks = [];
  for (const y of years) {
    const cols = colsByYear[y];
    if (!cols?.length) continue;
    const sh = `_data_${y}`;
    const parts = cols.map((c) =>
      `SUMIFS('${sh}'!${c}:${c},'${sh}'!$A:$A,">="&MAX(${startRef},DATE(${y},1,1)),'${sh}'!$A:$A,"<="&MIN(${endRef},DATE(${y},12,31)))`
    );
    chunks.push(parts.length === 1 ? parts[0] : `(${parts.join('+')})`);
  }
  return chunks.length ? chunks.join('+') : '0';
}

// Style helpers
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

// ---------- Mirror data sheets from source workbooks ----------
async function mirrorYearSheet(targetWb, sourceFile, sourceSheetName, targetSheetName, cols) {
  const src = new ExcelJS.Workbook();
  await src.xlsx.readFile(sourceFile);
  const srcWs = src.getWorksheet(sourceSheetName);
  if (!srcWs) throw new Error(`Source sheet ${sourceSheetName} not found in ${sourceFile}`);

  // Drop existing target if present
  const existing = targetWb.getWorksheet(targetSheetName);
  if (existing) targetWb.removeWorksheet(existing.id);

  const ws = targetWb.addWorksheet(targetSheetName, {
    state: 'hidden',
    properties: { tabColor: { argb: 'FFAAAAAA' } },
  });
  for (let r = 1; r <= srcWs.rowCount; r++) {
    const srcRow = srcWs.getRow(r);
    for (let c = 1; c <= cols; c++) {
      const srcCell = srcRow.getCell(c);
      const tgt = ws.getRow(r).getCell(c);
      tgt.value = unwrapToValue(srcCell.value);
      if (srcCell.numFmt) tgt.numFmt = srcCell.numFmt;
    }
  }
  return ws;
}

// Convert any exceljs cell value (formula obj, sharedFormula obj, richText, etc.)
// into a plain primitive (or null) safe to assign as cell.value.
function unwrapToValue(v) {
  if (v === null || v === undefined) return null;
  if (typeof v !== 'object') return v;
  if (v instanceof Date) return v;
  if (v.result !== undefined && v.result !== null) return v.result;
  if (v.text !== undefined && v.text !== null && typeof v.text !== 'object') return v.text;
  if (v.richText) return v.richText.map((p) => p.text).join('');
  if (v.error) return v.error;
  // sharedFormula or formula with no cached result → no value yet
  return null;
}

async function mirrorPipelineSheets(targetWb) {
  const src = new ExcelJS.Workbook();
  await src.xlsx.readFile(SALES_TEMPLATE);
  // Sheets to mirror (we only need values, not formulas, since the source already has cached results)
  const wanted = ['Summary', '1a. Payments Pipeline', '2a. Software Pipeline', '3a. Customer Pipeline'];
  for (const name of wanted) {
    const srcWs = src.getWorksheet(name);
    if (!srcWs) { console.warn(`[pipeline] missing sheet "${name}"`); continue; }
    // Sanitize sheet name for hidden mirror: "_data_pipeline_<short>"
    const shortName = name.replace(/^[0-9a-z]+\.\s*/i, '').replace(/\s+/g, '_').toLowerCase();
    const targetName = `_data_pipe_${shortName}`.slice(0, 31);
    const existing = targetWb.getWorksheet(targetName);
    if (existing) targetWb.removeWorksheet(existing.id);
    const ws = targetWb.addWorksheet(targetName, {
      state: 'hidden',
      properties: { tabColor: { argb: 'FFAAAAAA' } },
    });
    const colCount = srcWs.columnCount || 25;
    for (let r = 1; r <= srcWs.rowCount; r++) {
      const srcRow = srcWs.getRow(r);
      for (let c = 1; c <= colCount; c++) {
        const srcCell = srcRow.getCell(c);
        ws.getRow(r).getCell(c).value = unwrapToValue(srcCell.value);
      }
    }
    // Track for later lookups
    if (name === 'Summary') ws.name; // placeholder
  }
}

// ---------- Build a weekly snapshot tab (or Latest) ----------
/**
 * Build a single exec-summary view tab.
 * @param wb
 * @param tabName               sheet name
 * @param mode                  'live' | 'snapshot'
 * @param weekEndDate           Date object (Saturday); ignored when mode='live'
 * @param weekNum
 * @param moversForWeek         { now_week, prev_week, movers: [...] } or null
 * @param pipelineSnapshot      { tracks: [{label, booked, plan, forecast, pipeline}, ...] } or null
 */
function buildExecTab(wb, { tabName, mode, weekEndDate, weekNum, moversForWeek, pipelineSnapshot }) {
  const existing = wb.getWorksheet(tabName);
  if (existing) wb.removeWorksheet(existing.id);
  const tabColor = mode === 'live' ? C.titleBg : 'FFD08020'; // orange for snapshots
  const ws = wb.addWorksheet(tabName, {
    properties: { tabColor: { argb: tabColor } },
    views: [{ showGridLines: false, zoomScale: 100, state:'frozen', xSplit:0, ySplit:2 }],
    pageSetup: { orientation: 'landscape', fitToPage: true, fitToWidth: 1, fitToHeight: 0 },
  });

  // Column widths
  ws.getColumn(1).width = 2; ws.getColumn(2).width = 38;
  ws.getColumn(3).width = 16; ws.getColumn(4).width = 16; ws.getColumn(5).width = 16; ws.getColumn(6).width = 16;
  ws.getColumn(7).width = 2; ws.getColumn(8).width = 14; ws.getColumn(9).width = 14;

  // ---------- Title ----------
  ws.getRow(1).height = 36;
  ws.mergeCells('B1:I1');
  ws.getCell('B1').value = mode === 'live' ? 'EXECUTIVE REVENUE SUMMARY — LATEST' : `EXECUTIVE REVENUE SUMMARY — WEEK ${weekNum} SNAPSHOT`;
  styleTitle(ws.getCell('B1'));

  ws.getRow(2).height = 22;
  ws.mergeCells('B2:I2');
  if (mode === 'live') {
    ws.getCell('B2').value = { formula: `"Reporting period ending Saturday "&TEXT(C5,"mmmm d, yyyy")&"  ·  Week "&D5&"  ·  Q"&E5&" "&YEAR(C5)` };
  } else {
    const weStr = weekEndDate.toLocaleDateString('en-US', { weekday:'long', year:'numeric', month:'long', day:'numeric', timeZone:'UTC' });
    const q = quarterNumberOf(weekNum);
    ws.getCell('B2').value = `Snapshot — period ending ${weStr}  ·  Week ${weekNum}  ·  Q${q} ${weekEndDate.getUTCFullYear()}  ·  Frozen on ${new Date().toISOString().slice(0,10)}`;
  }
  styleSubtitle(ws.getCell('B2'));

  // ---------- Reporting Periods ----------
  styleBand(ws, 'B4:I4', mode === 'live' ? 'REPORTING PERIODS (editable)' : 'REPORTING PERIODS');
  ws.getRow(4).height = 22;

  ws.getCell('B5').value = 'Reporting end (Saturday)';
  styleLabel(ws.getCell('B5'), { bold:true });
  if (mode === 'live') {
    ws.getCell('C5').value = { formula: `TODAY()-WEEKDAY(TODAY(),1)` };
    ws.getCell('C5').fill = { type:'pattern', pattern:'solid', fgColor:{argb:C.highlightBg} };
    ws.getCell('C5').border = { outline: { style:'thin', color:{argb:C.highlightBorder} } };
  } else {
    ws.getCell('C5').value = weekEndDate;
  }
  ws.getCell('C5').numFmt = 'm/d/yyyy';
  ws.getCell('C5').font = { bold:true };
  ws.getCell('C5').alignment = { horizontal:'center' };

  if (mode === 'live') {
    ws.getCell('D5').value = { formula: `INT((C5-(DATE(YEAR(C5),1,1)-(WEEKDAY(DATE(YEAR(C5),1,1),1)-1)))/7)+1` };
    ws.getCell('E5').value = { formula: `CEILING(D5/13,1)` };
  } else {
    ws.getCell('D5').value = weekNum;
    ws.getCell('E5').value = quarterNumberOf(weekNum);
  }
  ws.getCell('D5').numFmt = '0';
  ws.getCell('D5').alignment = { horizontal:'center' };
  ws.getCell('E5').numFmt = '0';
  ws.getCell('E5').alignment = { horizontal:'center' };

  ws.getCell('C7').value = 'LAST WEEK'; ws.getCell('D7').value = 'MONTH-TO-DATE';
  ws.getCell('E7').value = 'QUARTER-TO-DATE'; ws.getCell('F7').value = 'YEAR-TO-DATE';
  ['C7','D7','E7','F7'].forEach((r) => styleColHeader(ws.getCell(r)));

  // Row 8 = period START dates
  ws.getCell('B8').value = 'Period start';
  styleLabel(ws.getCell('B8'));
  if (mode === 'live') {
    ws.getCell('C8').value = { formula: `C5-6` };
    ws.getCell('D8').value = { formula: `DATE(YEAR(C5),MONTH(C5),1)` };
    ws.getCell('E8').value = { formula: `(DATE(YEAR(C5),1,1)-(WEEKDAY(DATE(YEAR(C5),1,1),1)-1))+((E5-1)*13)*7` };
    ws.getCell('F8').value = { formula: `DATE(YEAR(C5),1,1)` };
  } else {
    ws.getCell('C8').value = addDays(weekEndDate, -6);
    ws.getCell('D8').value = new Date(Date.UTC(weekEndDate.getUTCFullYear(), weekEndDate.getUTCMonth(), 1));
    ws.getCell('E8').value = quarterStart(weekNum, weekEndDate.getUTCFullYear());
    ws.getCell('F8').value = new Date(Date.UTC(weekEndDate.getUTCFullYear(), 0, 1));
  }
  // Row 9 = period END dates (all = C5)
  ws.getCell('B9').value = 'Period end';
  styleLabel(ws.getCell('B9'));
  if (mode === 'live') {
    ['C9','D9','E9','F9'].forEach((r) => { ws.getCell(r).value = { formula:`C5` }; });
  } else {
    ['C9','D9','E9','F9'].forEach((r) => { ws.getCell(r).value = weekEndDate; });
  }
  ['C8','D8','E8','F8','C9','D9','E9','F9'].forEach((r) => {
    const cell = ws.getCell(r);
    cell.numFmt = 'm/d/yyyy';
    cell.alignment = { horizontal:'right' };
    cell.font = { name:'Calibri', size:11, color:{argb:C.textMuted} };
  });

  // ---------- REVENUE (Gross / Credits / Net) ----------
  styleBand(ws, 'B11:I11', 'REVENUE');
  ws.getRow(11).height = 22;
  ws.getCell('C13').value = 'LAST WEEK'; ws.getCell('D13').value = 'MONTH-TO-DATE';
  ws.getCell('E13').value = 'QUARTER-TO-DATE'; ws.getCell('F13').value = 'YEAR-TO-DATE';
  ['C13','D13','E13','F13'].forEach((r) => styleColHeader(ws.getCell(r)));

  const periodCols = ['C','D','E','F'];
  const lay26 = YEAR_LAYOUT['2026']; const lay25 = YEAR_LAYOUT['2025']; const lay24 = YEAR_LAYOUT['2024'];
  // Hidden data sheets are named '_data_2026' / '_data_2025'
  const cur = '_data_2026', prior = '_data_2025';

  // Row 14: Gross Billed
  ws.getCell('B14').value = 'Gross Billed Revenue';
  styleLabel(ws.getCell('B14'), { indent:1 });
  periodCols.forEach((pc) => {
    const f = sumIfsBetween(cur, lay26.rev, `${pc}8`, `${pc}9`);
    ws.getCell(`${pc}14`).value = { formula: f };
    styleNumber(ws.getCell(`${pc}14`), '"$"#,##0;[Red]-"$"#,##0;"–"');
  });
  // Row 15: (–) Credits
  ws.getCell('B15').value = '(–) Credits & Reversals';
  styleLabel(ws.getCell('B15'), { indent:1 });
  periodCols.forEach((pc) => {
    const f = sumIfsBetween(cur, [lay26.creditsCol], `${pc}8`, `${pc}9`);
    ws.getCell(`${pc}15`).value = { formula: `-(${f})` };
    styleNumber(ws.getCell(`${pc}15`), '"$"#,##0;[Red]-"$"#,##0;"–"');
    ws.getCell(`${pc}15`).font = { name:'Calibri', size:11, color:{argb:C.red} };
  });
  // Row 16: = Net Revenue
  ws.getCell('B16').value = '= Net Revenue';
  styleLabel(ws.getCell('B16'), { indent:1, bold:true });
  periodCols.forEach((pc) => {
    ws.getCell(`${pc}16`).value = { formula: `${pc}14+${pc}15` };
    styleNumber(ws.getCell(`${pc}16`), '"$"#,##0;[Red]-"$"#,##0;"–"');
    ws.getCell(`${pc}16`).font = { name:'Calibri', size:11, bold:true };
    ws.getCell(`${pc}16`).border = { top:{style:'thin',color:{argb:C.rule}} };
  });
  // Row 17: YoY (Net vs Net)
  ws.getCell('B17').value = 'vs. same period last year (Net)';
  ws.getCell('B17').font = { name:'Calibri', size:10, italic:true, color:{argb:C.textMuted} };
  ws.getCell('B17').alignment = { vertical:'middle', horizontal:'left', indent:2 };
  periodCols.forEach((pc) => {
    const fGrossPrior = sumIfsBetween(prior, lay25.rev, `EDATE(${pc}8,-12)`, `EDATE(${pc}9,-12)`);
    const fCredPrior  = sumIfsBetween(prior, [lay25.creditsCol], `EDATE(${pc}8,-12)`, `EDATE(${pc}9,-12)`);
    const priorNet = `(${fGrossPrior})-(${fCredPrior})`;
    ws.getCell(`${pc}17`).value = { formula: `IFERROR(IF((${priorNet})=0,"",${pc}16/(${priorNet})-1),"")` };
    styleYoY(ws.getCell(`${pc}17`));
  });

  // By category (gross)
  ws.getCell('B19').value = 'By category (gross)';
  ws.getCell('B19').font = { name:'Calibri', size:10, bold:true, color:{argb:C.textMuted} };
  ws.getCell('B19').alignment = { vertical:'middle', horizontal:'left', indent:1 };
  let r = 20;
  const catRows = [
    ['HiBid (Marketplace fees)',                 lay26.HiBid,            lay25.HiBid],
    ['Auction Flex (AFL + Cloud + AF360)',       lay26.AuctionFlex,      lay25.AuctionFlex],
    ['Featured Auctions',                        lay26.Featured,         lay25.Featured],
    ['Other Advertising (Banners + Email + FB)', lay26.OtherAdvertising, lay25.OtherAdvertising],
    ['Hardware',                                 lay26.Hardware,         lay25.Hardware],
  ];
  for (const [label, cc, pc_] of catRows) {
    ws.getCell(`B${r}`).value = label;
    styleLabel(ws.getCell(`B${r}`), { indent:2 });
    periodCols.forEach((pc) => {
      const f = sumIfsBetween(cur, cc, `${pc}8`, `${pc}9`);
      ws.getCell(`${pc}${r}`).value = { formula: f };
      styleNumber(ws.getCell(`${pc}${r}`), '"$"#,##0;[Red]-"$"#,##0;"–"');
    });
    const yRow = r + 1;
    ws.getCell(`B${yRow}`).value = 'vs. same period last year';
    ws.getCell(`B${yRow}`).font = { name:'Calibri', size:10, italic:true, color:{argb:C.textMuted} };
    ws.getCell(`B${yRow}`).alignment = { vertical:'middle', horizontal:'left', indent:3 };
    periodCols.forEach((pc) => {
      const fPrior = sumIfsBetween(prior, pc_, `EDATE(${pc}8,-12)`, `EDATE(${pc}9,-12)`);
      ws.getCell(`${pc}${yRow}`).value = { formula: `IFERROR(IF((${fPrior})=0,"",${pc}${r}/(${fPrior})-1),"")` };
      styleYoY(ws.getCell(`${pc}${yRow}`));
    });
    r = yRow + 2;
  }

  // 13-WEEK NET TREND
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
  const endAnchor = mode === 'live' ? 'C5' : `DATE(${weekEndDate.getUTCFullYear()},${weekEndDate.getUTCMonth()+1},${weekEndDate.getUTCDate()})`;
  for (let w = 12; w >= 0; w--) {
    const weekEndRef = `${endAnchor}-${w*7}`;
    const weekStartRef = `${endAnchor}-${w*7+6}`;
    ws.getCell(`B${r}`).value = { formula: weekEndRef };
    ws.getCell(`B${r}`).numFmt = 'm/d';
    ws.getCell(`B${r}`).alignment = { horizontal:'left' };
    const catColsList = [lay26.HiBid, lay26.AuctionFlex, lay26.Featured, lay26.OtherAdvertising, lay26.Hardware];
    catColsList.forEach((cols, ci) => {
      const colL = colLetter(3 + ci);
      ws.getCell(`${colL}${r}`).value = { formula: sumIfsBetween(cur, cols, weekStartRef, weekEndRef) };
      styleNumber(ws.getCell(`${colL}${r}`), '"$"#,##0;[Red]-"$"#,##0;"–"');
    });
    const credF = sumIfsBetween(cur, [lay26.creditsCol], weekStartRef, weekEndRef);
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

  // TOP MOVERS — category + customers: TTM YoY (category gross, customers net from warehouse snapshot)
  r = trendEnd + 2;
  styleBand(ws, `B${r}:I${r}`, 'TOP MOVERS — CATEGORY (TTM YoY GROSS) · ESTABLISHED CUSTOMERS (TTM YoY NET) · NEW SELLERS (90-DAY WINDOW)');
  ws.getRow(r).height = 22;
  r += 2;
  // By Category — rolling 365-day gross vs prior 365 days (cross-year SUMIFS on _data_2024/25/26)
  ws.getCell(`B${r}`).value = 'By Category (TTM YoY — gross billed)';
  ws.getCell(`B${r}`).font = { name:'Calibri', size:10, bold:true, color:{argb:C.textMuted} };
  ws.getCell(`B${r}`).alignment = { vertical:'middle', horizontal:'left', indent:1 };
  r += 1;
  ws.getCell(`B${r}`).value = 'Category'; ws.getCell(`C${r}`).value = 'This TTM';
  ws.getCell(`D${r}`).value = 'Prior TTM'; ws.getCell(`E${r}`).value = 'Δ $'; ws.getCell(`F${r}`).value = 'Δ %';
  ['B','C','D','E','F'].forEach((c) => styleColHeader(ws.getCell(`${c}${r}`)));
  ws.getCell(`B${r}`).alignment = { horizontal:'left' };
  r += 1;
  const ttmStart = `${endAnchor}-364`;
  const ttmEnd = endAnchor;
  const ptmStart = `${endAnchor}-729`;
  const ptmEnd = `${endAnchor}-365`;
  const catsTTM = [
    ['HiBid', { 2024: lay24.HiBid, 2025: lay25.HiBid, 2026: lay26.HiBid }],
    ['Auction Flex', { 2024: lay24.AuctionFlex, 2025: lay25.AuctionFlex, 2026: lay26.AuctionFlex }],
    ['Featured', { 2024: lay24.Featured, 2025: lay25.Featured, 2026: lay26.Featured }],
    ['Other Ads', { 2024: lay24.OtherAdvertising, 2025: lay25.OtherAdvertising, 2026: lay26.OtherAdvertising }],
    ['Hardware', { 2024: lay24.Hardware, 2025: lay25.Hardware, 2026: lay26.Hardware }],
  ];
  for (const [label, colsByYear] of catsTTM) {
    ws.getCell(`B${r}`).value = label;
    styleLabel(ws.getCell(`B${r}`), { indent:2 });
    const fNow = sumCategoryGrossTTM(colsByYear, ttmStart, ttmEnd);
    const fPrev = sumCategoryGrossTTM(colsByYear, ptmStart, ptmEnd);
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
  // By Customer — pasted snapshot: TTM net vs prior TTM (established customers; see top-movers.json)
  const movers = moversForWeek || MOVERS;
  const custSub =
    movers._customer_subtitle
    || (movers._ttm_start_ymd && movers._snapshot_week_label
      ? `snapshot — ${movers._snapshot_week_label}; TTM ${movers._ttm_start_ymd}–${movers._ttm_end_ymd} vs ${movers._prior_ttm_start_ymd}–${movers._prior_ttm_end_ymd} (net)`
      : movers._now_week
        ? `${movers._now_week} vs. ${movers._prev_week || 'prior'}`
        : 'TTM YoY (net)');
  ws.getCell(`B${r}`).value = `Established customers — ${custSub}`;
  ws.getCell(`B${r}`).font = { name:'Calibri', size:10, bold:true, color:{argb:C.textMuted} };
  ws.getCell(`B${r}`).alignment = { vertical:'middle', horizontal:'left', indent:1 };
  r += 1;
  ws.getCell(`B${r}`).value = 'Customer'; ws.getCell(`C${r}`).value = 'This TTM (Net)';
  ws.getCell(`D${r}`).value = 'Prior TTM (Net)'; ws.getCell(`E${r}`).value = 'Δ $'; ws.getCell(`F${r}`).value = 'Direction';
  ['B','C','D','E','F'].forEach((c) => styleColHeader(ws.getCell(`${c}${r}`)));
  ws.getCell(`B${r}`).alignment = { horizontal:'left' };
  r += 1;
  const gainers = [...movers.movers].filter((m) => m.delta > 0).sort((a,b) => b.delta - a.delta).slice(0, 5);
  const decliners = [...movers.movers].filter((m) => m.delta < 0).sort((a,b) => a.delta - b.delta).slice(0, 5);
  ws.getCell(`B${r}`).value = 'Top Gainers';
  ws.getCell(`B${r}`).font = { name:'Calibri', size:10, italic:true, color:{argb:C.green} };
  ws.getCell(`B${r}`).alignment = { vertical:'middle', horizontal:'left', indent:1 };
  r += 1;
  for (const m of gainers) {
    ws.getCell(`B${r}`).value = m.name;
    styleLabel(ws.getCell(`B${r}`), { indent:2 });
    ws.getCell(`C${r}`).value = moverTtmNet(m); ws.getCell(`D${r}`).value = moverPriorTtmNet(m);
    ws.getCell(`E${r}`).value = m.delta; ws.getCell(`F${r}`).value = '▲';
    styleNumber(ws.getCell(`C${r}`), '"$"#,##0;[Red]-"$"#,##0;"–"');
    styleNumber(ws.getCell(`D${r}`), '"$"#,##0;[Red]-"$"#,##0;"–"');
    styleNumber(ws.getCell(`E${r}`), '"$"#,##0;[Red]-"$"#,##0;"–"');
    ws.getCell(`F${r}`).font = { color:{argb:C.green}, bold:true };
    ws.getCell(`F${r}`).alignment = { horizontal:'center' };
    r += 1;
  }
  ws.getCell(`B${r}`).value = 'Top Decliners';
  ws.getCell(`B${r}`).font = { name:'Calibri', size:10, italic:true, color:{argb:C.red} };
  ws.getCell(`B${r}`).alignment = { vertical:'middle', horizontal:'left', indent:1 };
  r += 1;
  for (const m of decliners) {
    ws.getCell(`B${r}`).value = m.name;
    styleLabel(ws.getCell(`B${r}`), { indent:2 });
    ws.getCell(`C${r}`).value = moverTtmNet(m); ws.getCell(`D${r}`).value = moverPriorTtmNet(m);
    ws.getCell(`E${r}`).value = m.delta; ws.getCell(`F${r}`).value = '▼';
    styleNumber(ws.getCell(`C${r}`), '"$"#,##0;[Red]-"$"#,##0;"–"');
    styleNumber(ws.getCell(`D${r}`), '"$"#,##0;[Red]-"$"#,##0;"–"');
    styleNumber(ws.getCell(`E${r}`), '"$"#,##0;[Red]-"$"#,##0;"–"');
    ws.getCell(`F${r}`).font = { color:{argb:C.red}, bold:true };
    ws.getCell(`F${r}`).alignment = { horizontal:'center' };
    r += 1;
  }

  // New sellers — first activity in this TTM; net in same window (warehouse snapshot)
  const newSellers = Array.isArray(movers.new_sellers) ? movers.new_sellers : [];
  if (newSellers.length) {
    r += 1;
    const nsDays = movers._new_sellers_window_days || 90;
    const nsRange =
      movers._new_sellers_start_ymd && movers._new_sellers_end_ymd
        ? `${movers._new_sellers_start_ymd}–${movers._new_sellers_end_ymd}`
        : '';
    ws.getCell(`B${r}`).value = `New sellers (trailing ${nsDays}d${nsRange ? ` ${nsRange}` : ''} — first activity and net in the same window; warehouse snapshot)`;
    ws.getCell(`B${r}`).font = { name:'Calibri', size:10, bold:true, color:{argb:C.textMuted} };
    ws.getCell(`B${r}`).alignment = { vertical:'middle', horizontal:'left', indent:1 };
    r += 1;
    ws.getCell(`B${r}`).value = 'Customer';
    ws.getCell(`C${r}`).value = 'First activity';
    ws.getCell(`D${r}`).value = 'Net (90d)';
    ['B', 'C', 'D'].forEach((c) => styleColHeader(ws.getCell(`${c}${r}`)));
    ws.getCell(`B${r}`).alignment = { horizontal:'left' };
    ws.getCell(`C${r}`).alignment = { horizontal:'right' };
    r += 1;
    for (const s of newSellers.slice(0, 8)) {
      ws.getCell(`B${r}`).value = s.name || s.customer_id;
      styleLabel(ws.getCell(`B${r}`), { indent:2 });
      const fd = utcDateFromYmd(s.first_activity_ymd);
      ws.getCell(`C${r}`).value = fd || s.first_activity_ymd;
      if (fd) ws.getCell(`C${r}`).numFmt = 'm/d/yyyy';
      ws.getCell(`C${r}`).alignment = { horizontal:'right' };
      ws.getCell(`D${r}`).value = s.net_90 ?? s.ttm_net;
      styleNumber(ws.getCell(`D${r}`), '"$"#,##0;[Red]-"$"#,##0;"–"');
      r += 1;
    }
  }

  // SALES PIPELINE & BOOKINGS
  r += 1;
  const pipeBandLabel = mode === 'live'
    ? 'SALES PIPELINE & BOOKINGS — Q2 2026 (auto-refreshes from embedded mirror)'
    : `SALES PIPELINE & BOOKINGS — Q2 2026 (snapshot at ${new Date().toISOString().slice(0,10)})`;
  styleBand(ws, `B${r}:I${r}`, pipeBandLabel);
  ws.getRow(r).height = 22;
  r += 2;
  ['Track','Q2 Booked','Q2 Plan','% to Plan','Q2 Forecast','To-Go','Pipeline','Coverage'].forEach((h, i) => {
    const cell = ws.getCell(`${colLetter(2+i)}${r}`);
    cell.value = h;
    styleColHeader(cell);
    cell.alignment = { vertical:'middle', horizontal: i===0 ? 'left' : 'right' };
  });
  r += 1;

  // Build pipeline rows. For 'live' mode, use formulas pointing at hidden _data_pipe_summary.
  // For 'snapshot' mode, use the values from pipelineSnapshot (already pulled).
  // Note: Booked/Plan/Forecast for $-tracks are stored in $k on the Summary sheet.
  // Pipeline $: Payments F17 & Software F19 RAW dollars (÷1000 → $k); Customers F20 = counts.
  // To-Go Coverage: use the same values as 2026Q2 pipeline (week column F moves forward with the file):
  //   1a → row 33, 2a → row 35, 3a → row 36 (3a row 35 is To-Go vs Plan, not coverage).
  const pipeMap = [
    { label:'Payments ARR ($k)',         booked:'G10', plan:'H10', forecast:'W10', pipeSheet:'_data_pipe_payments_pipeline', pipeCell:'F17', pipelineDivisor: 1000, coveragePipeCell:'F33' },
    { label:'New Software MRR ($k)',     booked:'G17', plan:'H17', forecast:'W17', pipeSheet:'_data_pipe_software_pipeline', pipeCell:'F19', pipelineDivisor: 1000, coveragePipeCell:'F35' },
    { label:'Net New Customers',         booked:'G16', plan:'H16', forecast:'W16', pipeSheet:'_data_pipe_customer_pipeline', pipeCell:'F20', pipelineDivisor: 1, coveragePipeCell:'F36' },
    { label:'Featured Auctions ($k)',    booked:'G12', plan:'H12', forecast:'W12', pipeSheet:null, pipeCell:null, pipelineDivisor: 1 },
    { label:'Fixed Ad Sales ($k)',       booked:'G13', plan:'H13', forecast:'W13', pipeSheet:null, pipeCell:null, pipelineDivisor: 1 },
    { label:'Total Advertising ($k)',    booked:'G14', plan:'H14', forecast:'W14', pipeSheet:null, pipeCell:null, pipelineDivisor: 1 },
    { label:'Monthly GMV Potential ($k/mo)', booked:'G19', plan:'H19', forecast:'W19', pipeSheet:null, pipeCell:null, pipelineDivisor: 1 },
  ];
  const ref = (cell) => `'_data_pipe_summary'!${cell}`;

  for (let i = 0; i < pipeMap.length; i++) {
    const t = pipeMap[i];
    ws.getCell(`B${r}`).value = t.label;
    styleLabel(ws.getCell(`B${r}`), { indent:1 });
    if (mode === 'live') {
      ws.getCell(`C${r}`).value = { formula: ref(t.booked) };
      ws.getCell(`D${r}`).value = { formula: ref(t.plan) };
      ws.getCell(`F${r}`).value = { formula: ref(t.forecast) };
      if (t.pipeSheet) {
        const pipeFormula = t.pipelineDivisor > 1
          ? `'${t.pipeSheet}'!${t.pipeCell}/${t.pipelineDivisor}`
          : `'${t.pipeSheet}'!${t.pipeCell}`;
        ws.getCell(`H${r}`).value = { formula: pipeFormula };
      }
    } else {
      const snap = pipelineSnapshot && pipelineSnapshot[i];
      if (snap) {
        ws.getCell(`C${r}`).value = snap.booked ?? '';
        ws.getCell(`D${r}`).value = snap.plan ?? '';
        ws.getCell(`F${r}`).value = snap.forecast ?? '';
        if (snap.pipeline != null) {
          ws.getCell(`H${r}`).value = t.pipelineDivisor > 1 ? snap.pipeline / t.pipelineDivisor : snap.pipeline;
        }
      }
    }
    ws.getCell(`E${r}`).value = { formula: `IFERROR(C${r}/D${r},"")` };
    ws.getCell(`G${r}`).value = { formula: `D${r}-C${r}` };
    if (t.coveragePipeCell && t.pipeSheet) {
      if (mode === 'live') {
        ws.getCell(`I${r}`).value = { formula: `'${t.pipeSheet}'!${t.coveragePipeCell}` };
      } else {
        const snap = pipelineSnapshot && pipelineSnapshot[i];
        if (snap && snap.coverage != null && snap.coverage !== '') {
          ws.getCell(`I${r}`).value = snap.coverage;
        }
      }
    } else if (ws.getCell(`H${r}`).value !== null && ws.getCell(`H${r}`).value !== '') {
      ws.getCell(`I${r}`).value = { formula: `IFERROR(H${r}/G${r},"")` };
    }
    styleNumber(ws.getCell(`C${r}`), '#,##0');
    styleNumber(ws.getCell(`D${r}`), '#,##0');
    styleNumber(ws.getCell(`E${r}`), '0.0%');
    styleNumber(ws.getCell(`F${r}`), '#,##0');
    styleNumber(ws.getCell(`G${r}`), '#,##0');
    styleNumber(ws.getCell(`H${r}`), '#,##0');
    // Coverage: source values are multiples of to-go (e.g. 2.4 = 240%); show as 2.4x not 240%
    styleNumber(ws.getCell(`I${r}`), '0.0"x"');
    r += 1;
  }

  // Commentary
  r += 1;
  styleBand(ws, `B${r}:I${r}`, 'WHAT CHANGED — COMMENTARY');
  ws.getRow(r).height = 22;
  r += 1;
  const cStart = r, cEnd = r + 5;
  ws.mergeCells(`B${cStart}:I${cEnd}`);
  const cc = ws.getCell(`B${cStart}`);
  cc.value = mode === 'live'
    ? '(Type your weekly commentary here — what moved, why, and what to watch.)'
    : '(Snapshot. Add commentary here when reviewing this week.)';
  cc.font = { name:'Calibri', size:11, italic:true, color:{argb:C.textMuted} };
  cc.alignment = { vertical:'top', horizontal:'left', wrapText:true, indent:1 };
  cc.fill = { type:'pattern', pattern:'solid', fgColor:{argb:C.altBg} };
  cc.border = { top:{style:'thin',color:{argb:C.rule}}, bottom:{style:'thin',color:{argb:C.rule}}, left:{style:'thin',color:{argb:C.rule}}, right:{style:'thin',color:{argb:C.rule}} };
  for (let rr = cStart; rr <= cEnd; rr++) ws.getRow(rr).height = 22;
  r = cEnd + 2;

  // Notes
  styleBand(ws, `B${r}:I${r}`, 'DATA SOURCES & NOTES');
  ws.getRow(r).height = 22;
  r += 1;
  const notes = mode === 'live'
    ? [
        '• Revenue: live SUMIFS against hidden _data_2026 / _data_2025 mirrors. Mirrors refresh on every weekly script run.',
        '• Pipeline: live formulas against hidden _data_pipe_* mirrors of 2026Q2-sales-pipeline.xlsx (re-mirrored every weekly run).',
        '• Top Movers — By category: TTM YoY gross (SUMIFS on _data_2024/25/26). Established customers: TTM net vs prior TTM. New sellers: trailing 90 days ending Reporting end — first activity and net both in that window — from scripts/data/top-movers.json (rebuild via data/_build-ttm-top-movers.js).',
        '• To-Go Coverage (Payments / Software / Customers): pulled from the Q2 pipeline mirrors — same week column F as pipeline $ — 1a row 33, 2a row 35, 3a row 36. Shown as multiples (e.g. 2.4x), not percent. Other tracks: coverage = Pipeline / (Plan − Booked) when H is set, else blank.',
        '• Quarter periods are 13-week-aligned (Q2 2026 = Sun 3/29 → Sat 6/27).',
        '• To repoint the live view: change cell C5 (Reporting end). Defaults to the most recent Saturday.',
      ]
    : [
        `• This is a frozen snapshot for week ${weekNum} (ending ${weekEndDate.toISOString().slice(0,10)}).`,
        '• Revenue figures use live SUMIFS against the hidden data mirrors — values may auto-correct for late invoices in the most recent two weeks per the weekly-workflow rule. Older snapshots are de-facto frozen.',
        '• By category: TTM YoY gross on hidden mirrors. Customer tables from snapshot (established = TTM YoY; new sellers = 90-day onboarding window).',
        '• Pipeline + Top Movers values are pasted from the snapshot taken when this tab was created.',
        '• To compare to another week, open the corresponding tab.',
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

  // YoY conditional color
  ws.addConditionalFormatting({
    ref: 'C14:F45',
    rules: [
      { type:'cellIs', operator:'greaterThan', formulae:['0'], style:{ font:{ color:{argb:C.green} } }, priority:10 },
      { type:'cellIs', operator:'lessThan',    formulae:['0'], style:{ font:{ color:{argb:C.red}   } }, priority:11 },
    ],
  });
  return ws;
}

// ---------- Trends tab ----------
function buildTrendsTab(wb, weekRows) {
  const existing = wb.getWorksheet('Trends');
  if (existing) wb.removeWorksheet(existing.id);
  const ws = wb.addWorksheet('Trends', {
    properties: { tabColor: { argb: C.titleBg } },
    views: [{ showGridLines: false, state:'frozen', xSplit:0, ySplit:6 }],
  });

  ws.getColumn(1).width = 2;  ws.getColumn(2).width = 16;
  ws.getColumn(3).width = 16; ws.getColumn(4).width = 14; ws.getColumn(5).width = 14;
  ws.getColumn(6).width = 14; ws.getColumn(7).width = 14; ws.getColumn(8).width = 14;
  ws.getColumn(9).width = 14; ws.getColumn(10).width = 14; ws.getColumn(11).width = 18;

  ws.getRow(1).height = 36;
  ws.mergeCells('B1:K1');
  ws.getCell('B1').value = 'EXECUTIVE TRENDS — week-over-week';
  styleTitle(ws.getCell('B1'));

  ws.getRow(2).height = 22;
  ws.mergeCells('B2:K2');
  ws.getCell('B2').value = 'One row per archived weekly snapshot. Net Revenue is live (auto-corrects last 2 weeks); other columns are pasted at snapshot time.';
  styleSubtitle(ws.getCell('B2'));

  // Headers row 4
  const headers = ['Week #','Week ending','Net Revenue','Gross','Credits','YoY % (Net)','Pipeline (Pmts)','Pipeline (Cust.)','To-Go Cov. (Pmts)','Trend'];
  headers.forEach((h, i) => {
    const cell = ws.getCell(`${colLetter(2+i)}4`);
    cell.value = h;
    styleColHeader(cell);
    cell.alignment = { vertical:'middle', horizontal: i<=1 ? 'left' : 'right' };
  });
  ws.getRow(4).height = 24;

  // Sort weekRows by week-end ascending
  weekRows.sort((a,b) => a.weekEndDate.getTime() - b.weekEndDate.getTime());

  let r = 5;
  for (const wk of weekRows) {
    ws.getCell(`B${r}`).value = wk.weekNum;
    ws.getCell(`B${r}`).numFmt = '0';
    ws.getCell(`B${r}`).alignment = { horizontal:'left' };
    ws.getCell(`C${r}`).value = wk.weekEndDate;
    ws.getCell(`C${r}`).numFmt = 'm/d/yyyy';
    ws.getCell(`C${r}`).alignment = { horizontal:'left' };
    // Live computed columns referencing the hidden _data_2026 sheet
    const cur = '_data_2026', prior = '_data_2025';
    const lay26 = YEAR_LAYOUT['2026']; const lay25 = YEAR_LAYOUT['2025'];
    const endRef = `C${r}`;
    const startRef = `C${r}-6`;
    const grossF = sumIfsBetween(cur, lay26.rev, startRef, endRef);
    const credF  = sumIfsBetween(cur, [lay26.creditsCol], startRef, endRef);
    const grossPriorF = sumIfsBetween(prior, lay25.rev, `EDATE(${startRef},-12)`, `EDATE(${endRef},-12)`);
    const credPriorF  = sumIfsBetween(prior, [lay25.creditsCol], `EDATE(${startRef},-12)`, `EDATE(${endRef},-12)`);
    ws.getCell(`E${r}`).value = { formula: grossF };
    ws.getCell(`F${r}`).value = { formula: credF };
    ws.getCell(`D${r}`).value = { formula: `E${r}-F${r}` };
    ws.getCell(`G${r}`).value = { formula: `IFERROR(IF(((${grossPriorF})-(${credPriorF}))=0,"",D${r}/((${grossPriorF})-(${credPriorF}))-1),"")` };
    // Pipeline + coverage pasted from snapshot
    ws.getCell(`H${r}`).value = wk.pipelinePayments ?? '';
    ws.getCell(`I${r}`).value = wk.pipelineCustomers ?? '';
    ws.getCell(`J${r}`).value = wk.toGoCoveragePayments ?? '';
    // Sparkline = Net Revenue
    ws.getCell(`K${r}`).value = { formula: `D${r}` };
    ws.getCell(`K${r}`).numFmt = ';;;';

    styleNumber(ws.getCell(`D${r}`), '"$"#,##0;[Red]-"$"#,##0;"–"');
    ws.getCell(`D${r}`).font = { name:'Calibri', size:11, bold:true };
    styleNumber(ws.getCell(`E${r}`), '"$"#,##0;[Red]-"$"#,##0;"–"');
    styleNumber(ws.getCell(`F${r}`), '"$"#,##0;[Red]-"$"#,##0;"–"');
    styleYoY(ws.getCell(`G${r}`));
    styleNumber(ws.getCell(`H${r}`), '#,##0');
    styleNumber(ws.getCell(`I${r}`), '#,##0');
    styleNumber(ws.getCell(`J${r}`), '0.0"x"');
    r += 1;
  }
  const sparkEnd = r - 1;
  if (sparkEnd >= 5) {
    ws.addConditionalFormatting({
      ref: `K5:K${sparkEnd}`,
      rules: [{ type:'dataBar', cfvo:[{type:'min'},{type:'max'}], color:{argb:C.bandText}, gradient:false, showValue:false, priority:1 }],
    });
    ws.addConditionalFormatting({
      ref: `G5:G${sparkEnd}`,
      rules: [
        { type:'cellIs', operator:'greaterThan', formulae:['0'], style:{ font:{ color:{argb:C.green} } }, priority:10 },
        { type:'cellIs', operator:'lessThan',    formulae:['0'], style:{ font:{ color:{argb:C.red}   } }, priority:11 },
      ],
    });
  }
}

// ---------- Pipeline snapshot extractor ----------
function extractPipelineSnapshot(wb) {
  const summary = wb.getWorksheet('_data_pipe_summary');
  const pmts = wb.getWorksheet('_data_pipe_payments_pipeline');
  const soft = wb.getWorksheet('_data_pipe_software_pipeline');
  const cust = wb.getWorksheet('_data_pipe_customer_pipeline');
  const v = (ws, addr) => {
    if (!ws) return null;
    const cell = ws.getCell(addr).value;
    if (cell === null || cell === undefined || cell === '') return null;
    if (typeof cell === 'object') return cell.result ?? null;
    return cell;
  };
  return [
    { booked: v(summary,'G10'), plan: v(summary,'H10'), forecast: v(summary,'W10'), pipeline: v(pmts,'F17'), coverage: v(pmts,'F33') },
    { booked: v(summary,'G17'), plan: v(summary,'H17'), forecast: v(summary,'W17'), pipeline: v(soft,'F19'), coverage: v(soft,'F35') },
    { booked: v(summary,'G16'), plan: v(summary,'H16'), forecast: v(summary,'W16'), pipeline: v(cust,'F20'), coverage: v(cust,'F36') },
    { booked: v(summary,'G12'), plan: v(summary,'H12'), forecast: v(summary,'W12'), pipeline: null },
    { booked: v(summary,'G13'), plan: v(summary,'H13'), forecast: v(summary,'W13'), pipeline: null },
    { booked: v(summary,'G14'), plan: v(summary,'H14'), forecast: v(summary,'W14'), pipeline: null },
    { booked: v(summary,'G19'), plan: v(summary,'H19'), forecast: v(summary,'W19'), pipeline: null },
  ];
}

// ---------- Reorder helper ----------
function reorderTabs(wb) {
  // Desired order:
  //   1. Latest
  //   2. Trends
  //   3. snapshot weekly tabs (oldest → newest by week-end embedded in name)
  //   4. hidden _data_* sheets (any order)
  const all = wb.worksheets.slice();
  const byName = (n) => all.find((w) => w.name === n);
  const latest = byName('Latest');
  const trends = byName('Trends');
  const snaps = all.filter((w) => /^\d{8}_Week\s+\d+/.test(w.name)).sort((a,b) => a.name.localeCompare(b.name));
  const dataSheets = all.filter((w) => w.name.startsWith('_data_'));
  const ordered = [latest, trends, ...snaps, ...dataSheets].filter(Boolean);

  // Re-build _worksheets array
  wb._worksheets = [undefined];
  for (const w of ordered) wb._worksheets.push(w);
  let i = 0;
  for (let k = 1; k < wb._worksheets.length; k++) {
    if (wb._worksheets[k]) wb._worksheets[k].orderNo = i++;
  }
}

// ---------- main ----------
async function main() {
  // Determine target week (just-ended Saturday, based on today)
  const today = new Date();
  const weekEnd = priorSaturday(today); // most recent Saturday <= today
  const weekNum = weekNumberOf(weekEnd);
  const tabName = `${sheetSafeYMD(weekEnd)}_Week ${weekNum}`;
  console.log(`Target week: ${tabName}  (week-end ${weekEnd.toISOString().slice(0,10)})`);

  // Load existing workbook or create new
  const wb = new ExcelJS.Workbook();
  if (fs.existsSync(OUT_FILE)) {
    console.log(`Loading existing ${OUT_FILE}...`);
    await wb.xlsx.readFile(OUT_FILE);
  } else {
    console.log(`Creating new ${OUT_FILE}...`);
  }

  // Step 1: refresh hidden mirror sheets
  console.log('Step 1: mirroring _data_2026, _data_2025, _data_2024 from daily-revenue-detail.xlsx...');
  await mirrorYearSheet(wb, DAILY_FILE, '2026', '_data_2026', YEAR_LAYOUT['2026'].cols);
  await mirrorYearSheet(wb, DAILY_FILE, '2025', '_data_2025', YEAR_LAYOUT['2025'].cols);
  await mirrorYearSheet(wb, DAILY_FILE, '2024', '_data_2024', YEAR_LAYOUT['2024'].cols);
  console.log('Step 2: mirroring _data_pipe_* from 2026Q2-sales-pipeline.xlsx...');
  await mirrorPipelineSheets(wb);

  // Extract pipeline snapshot from the just-mirrored data
  const pipelineSnapshot = extractPipelineSnapshot(wb);

  // Step 3: build / refresh "Latest" tab (live mode)
  console.log('Step 3: building Latest tab...');
  buildExecTab(wb, { tabName: 'Latest', mode: 'live', weekEndDate: weekEnd, weekNum });

  // Step 4: build / refresh weekly snapshot tab
  console.log(`Step 4: building snapshot tab "${tabName}"...`);
  buildExecTab(wb, {
    tabName, mode: 'snapshot', weekEndDate: weekEnd, weekNum,
    moversForWeek: MOVERS, pipelineSnapshot,
  });

  // Step 5: build Trends tab from all weekly snapshot tabs
  console.log('Step 5: building Trends tab...');
  // Collect week metadata from existing snapshot tabs
  const weekRows = [];
  for (const ws of wb.worksheets) {
    const m = /^(\d{8})_Week\s+(\d+)/.exec(ws.name);
    if (!m) continue;
    const ymd = m[1];
    const wkN = parseInt(m[2], 10);
    const dt = new Date(Date.UTC(parseInt(ymd.slice(0,4),10), parseInt(ymd.slice(4,6),10)-1, parseInt(ymd.slice(6,8),10)));
    // Snapshot pipeline + coverage values for this row
    let pipePmts = null, pipeCust = null, toGoCovPmts = null;
    if (ws.name === tabName) {
      // Payments pipeline F17 is RAW $; Plan/Booked are $k. Convert pipeline to $k for consistency.
      pipePmts = pipelineSnapshot[0]?.pipeline != null ? pipelineSnapshot[0].pipeline / 1000 : null;
      pipeCust = pipelineSnapshot[2]?.pipeline ?? null;  // Customers are counts (no unit conversion)
      if (pipelineSnapshot[0]?.coverage != null) {
        toGoCovPmts = pipelineSnapshot[0].coverage;
      } else {
        const planP = pipelineSnapshot[0]?.plan, bookedP = pipelineSnapshot[0]?.booked;
        if (planP != null && bookedP != null && pipePmts != null && (planP - bookedP) !== 0) {
          toGoCovPmts = pipePmts / (planP - bookedP);
        }
      }
    } else {
      // Read previously-snapshotted values from this tab's pipeline section if available.
      // For older tabs, we leave null (they were populated when first created).
      // Future enhancement: parse the existing tab's pipeline rows.
    }
    weekRows.push({ weekNum: wkN, weekEndDate: dt, pipelinePayments: pipePmts, pipelineCustomers: pipeCust, toGoCoveragePayments: toGoCovPmts });
  }
  buildTrendsTab(wb, weekRows);

  // Reorder tabs
  reorderTabs(wb);

  // Save
  console.log(`Saving ${OUT_FILE}...`);
  await wb.xlsx.writeFile(OUT_FILE);

  // Post-process: ExcelJS writes data bars in two places (legacy + x14 extension), but omits the
  // color in the x14 extension. Excel reads the x14 version preferentially and renders the bar
  // with its default 2-tone styling (positive/negative split → green/black on some displays).
  // Inject the missing fillColor into every x14 dataBar so Excel uses the intended navy fill.
  console.log('Step 6: post-processing data bar colors...');
  await fixDataBarColors(OUT_FILE, C.bandText);

  console.log('\nDone.');
  console.log('Sheet order:', wb.worksheets.map((w) => w.name + (w.state === 'hidden' ? ' (hidden)' : '')).join(', '));
}

// Fix ExcelJS-written x14 data bars by adding a fillColor (and matching negative/border/axis colors).
// Without this, Excel falls back to its default 2-color rendering.
async function fixDataBarColors(xlsxPath, argbHex) {
  const JSZip = require('jszip');
  const buf = fs.readFileSync(xlsxPath);
  const zip = await JSZip.loadAsync(buf);
  let modified = 0;
  for (const name of Object.keys(zip.files)) {
    if (!name.startsWith('xl/worksheets/') || !name.endsWith('.xml')) continue;
    const file = zip.file(name);
    if (!file) continue;
    let xml = await file.async('string');
    if (xml.indexOf('x14:dataBar') === -1) continue;
    const colorTag = `<x14:fillColor rgb="${argbHex}"/><x14:borderColor rgb="${argbHex}"/><x14:negativeFillColor rgb="${argbHex}"/><x14:negativeBorderColor rgb="${argbHex}"/><x14:axisColor rgb="FF000000"/>`;
    // Insert color tags right after the closing </x14:cfvo> of the max cfvo, but before </x14:dataBar>.
    // Skip if colors are already present.
    const newXml = xml.replace(/(<x14:dataBar\b[^>]*>)([\s\S]*?)(<\/x14:dataBar>)/g, (m, open, inner, close) => {
      if (inner.indexOf('x14:fillColor') !== -1) return m;
      return `${open}${inner}${colorTag}${close}`;
    });
    if (newXml !== xml) {
      zip.file(name, newXml);
      modified += 1;
    }
  }
  if (modified > 0) {
    const out = await zip.generateAsync({ type: 'nodebuffer', compression: 'DEFLATE' });
    fs.writeFileSync(xlsxPath, out);
    console.log(`  patched x14 data bar colors in ${modified} sheet(s).`);
  } else {
    console.log('  no x14 data bars needed patching.');
  }
}

main().catch((e) => { console.error(e); process.exit(1); });
