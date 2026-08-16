// Verify the live daily-revenue-detail.xlsx and weekly-comparisons.xlsx after build-everything.js
const ExcelJS = require('exceljs');
const path = require('path');
const ROOT = path.resolve(__dirname, '..');

(async () => {
  // Daily
  console.log('=== daily-revenue-detail.xlsx ===');
  const wb1 = new ExcelJS.Workbook();
  await wb1.xlsx.readFile(path.join(ROOT, 'revenue/spreadsheets/daily-revenue-detail.xlsx'));
  console.log('Sheets:', wb1.worksheets.map((w) => w.name));
  for (const year of ['2025', '2026']) {
    const ws = wb1.getWorksheet(year);
    if (!ws) continue;
    const credCol = year === '2025' ? 'X' : 'Z';
    const netCol  = year === '2025' ? 'Y' : 'AA';
    console.log(`\n  [${year}] cols=${ws.columnCount}  ${credCol}1="${ws.getCell(`${credCol}1`).value}"  ${netCol}1="${ws.getCell(`${netCol}1`).value}"`);
    // Sample 3 rows
    for (const r of [2, 50, 100]) {
      const date = ws.getCell(`A${r}`).value;
      const cred = ws.getCell(`${credCol}${r}`).value;
      const net = ws.getCell(`${netCol}${r}`).value;
      const netStr = (typeof net === 'object' && net?.formula) ? `=${net.formula}` : String(net);
      console.log(`    r${r}  date=${date instanceof Date ? date.toISOString().slice(0,10) : date}  ${credCol}=${cred}  ${netCol}=${netStr.slice(0, 90)}`);
    }
  }

  // Exec Summary spot check — sales pipeline live link formula
  const xs = wb1.getWorksheet('Executive Summary');
  console.log('\n  Executive Summary, sales pipeline live links (rows ~58-65):');
  for (let r = 55; r <= 75; r++) {
    const b = xs.getCell(`B${r}`).value;
    const c = xs.getCell(`C${r}`).value;
    if (b || c) {
      const cStr = (typeof c === 'object' && c?.formula) ? `=${c.formula}` : String(c);
      console.log(`    r${r}  B="${b}"  C=${cStr.slice(0, 120)}`);
    }
  }

  // Weekly
  console.log('\n=== weekly-comparisons.xlsx ===');
  const wb2 = new ExcelJS.Workbook();
  await wb2.xlsx.readFile(path.join(ROOT, 'revenue/spreadsheets/weekly-comparisons.xlsx'));
  const w = wb2.getWorksheet('Sheet1');
  console.log(`  Rows 87-90 of 2026 block:`);
  for (const r of [87, 88, 89, 90]) {
    const a = w.getCell(`A${r}`).value;
    const samples = [];
    for (const colL of ['B', 'O', 'Q']) {  // weeks 1, 14 (Q2 start), 16 (just-ended)
      const v = w.getCell(`${colL}${r}`).value;
      const s = (typeof v === 'object' && v?.formula) ? `=${v.formula} → ${v.result}` : String(v);
      samples.push(`${colL}${r}=${String(s).slice(0, 40)}`);
    }
    console.log(`    r${r}  A="${a}"  ${samples.join(' | ')}`);
  }

  // Spot-check: confirm column Q in row 89 corresponds to week 16 (Sun 4/12 - Sat 4/18)
  const wkStart = w.getCell('Q69').value;
  console.log(`\n  Sanity: Q69 (week-start date for col Q) = ${wkStart instanceof Date ? wkStart.toISOString().slice(0,10) : wkStart}`);
})().catch((e) => { console.error(e); process.exit(1); });
