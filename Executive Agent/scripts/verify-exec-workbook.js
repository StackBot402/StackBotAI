// Verify executive-summary.xlsx
const ExcelJS = require('exceljs');
const path = require('path');

(async () => {
  const file = path.resolve(__dirname, '../revenue/spreadsheets/executive-summary.xlsx');
  const wb = new ExcelJS.Workbook();
  await wb.xlsx.readFile(file);

  console.log('Sheets (order, state):');
  for (const w of wb.worksheets) {
    console.log(`  ${w.name.padEnd(35)}  state=${w.state || 'visible'}  rows=${w.rowCount}  cols=${w.columnCount}`);
  }

  // Spot-check Latest tab
  console.log('\n--- Latest tab, key cells ---');
  const latest = wb.getWorksheet('Latest');
  for (const a of ['B1', 'B2', 'C5', 'D5', 'E5', 'C8', 'C9', 'C14', 'C15', 'C16', 'C17']) {
    const v = latest.getCell(a).value;
    let s = (typeof v === 'object' && v?.formula) ? `=${v.formula}` : (v instanceof Date ? v.toISOString().slice(0,10) : String(v));
    console.log(`  ${a}: ${s.slice(0, 140)}`);
  }

  // Spot-check Snapshot tab
  console.log('\n--- 20260418_Week 16 tab, key cells ---');
  const snap = wb.getWorksheet('20260418_Week 16');
  for (const a of ['B1', 'B2', 'C5', 'D5', 'C8', 'C9', 'C14', 'C16']) {
    const v = snap.getCell(a).value;
    let s = (typeof v === 'object' && v?.formula) ? `=${v.formula}` : (v instanceof Date ? v.toISOString().slice(0,10) : String(v));
    console.log(`  ${a}: ${s.slice(0, 140)}`);
  }
  // Check pipeline section is values not formulas in snapshot
  console.log('\n  Snapshot pipeline section (rows ~78-90):');
  for (let r = 75; r <= 95; r++) {
    const b = snap.getCell(`B${r}`).value;
    const c = snap.getCell(`C${r}`).value;
    if (b || c) {
      const cs = (typeof c === 'object' && c?.formula) ? `=${c.formula}` : String(c);
      console.log(`    r${r}  B="${b}"  C=${cs.toString().slice(0, 100)}`);
    }
  }

  // Trends tab
  console.log('\n--- Trends tab ---');
  const trends = wb.getWorksheet('Trends');
  for (let r = 1; r <= trends.rowCount; r++) {
    for (let c = 1; c <= trends.columnCount; c++) {
      const v = trends.getRow(r).getCell(c).value;
      if (v === null || v === undefined || v === '') continue;
      let s = (typeof v === 'object' && v?.formula) ? `=${v.formula}` : (v instanceof Date ? v.toISOString().slice(0,10) : String(v));
      console.log(`  ${String.fromCharCode(64+c)}${r}: ${s.toString().slice(0, 100)}`);
    }
  }

  // Verify hidden data sheets have actual data
  console.log('\n--- _data_2026 spot-check ---');
  const d26 = wb.getWorksheet('_data_2026');
  for (const a of ['A2', 'F2', 'F100', 'Z100', 'AA100']) {
    const v = d26.getCell(a).value;
    console.log(`  ${a}: ${v instanceof Date ? v.toISOString().slice(0,10) : (typeof v === 'object' ? JSON.stringify(v) : v)}`);
  }
})().catch((e) => { console.error(e); process.exit(1); });
