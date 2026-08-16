// Show rows 50+ of the executive summary, plus sanity-check one revenue total
// against actual data in the 2026 sheet for the just-ended week (4/12 - 4/18).
const ExcelJS = require('exceljs');
const path = require('path');

(async () => {
  const file = path.resolve(__dirname, '../revenue/spreadsheets/daily-revenue-detail-with-exec-summary.xlsx');
  const wb = new ExcelJS.Workbook();
  await wb.xlsx.readFile(file);
  const ws = wb.getWorksheet('Executive Summary');
  console.log(`Total rows: ${ws.rowCount}`);
  console.log('\n--- Rows 50+ ---');
  for (let r = 50; r <= ws.rowCount; r++) {
    const row = ws.getRow(r);
    for (let c = 1; c <= ws.columnCount; c++) {
      const v = row.getCell(c).value;
      if (v === null || v === undefined || v === '') continue;
      let display = v;
      if (typeof v === 'object') {
        if (v.formula) display = `=${v.formula}`;
        else if (v.text) display = v.text;
        else if (v.richText) display = v.richText.map((p) => p.text).join('');
        else display = JSON.stringify(v).slice(0, 200);
      } else if (v instanceof Date) display = v.toISOString().slice(0, 10);
      const addr = `${String.fromCharCode(64 + c)}${r}`;
      console.log(`  ${addr.padEnd(5)} ${String(display).slice(0, 200)}`);
    }
  }

  // Sanity-check: compute Total Billed Revenue for Sun 4/12 - Sat 4/18 manually
  // from the 2026 sheet and print, so we can compare to what Excel will show.
  console.log('\n--- Sanity check: Total Billed Revenue, Sun 4/12 - Sat 4/18 ---');
  const ws26 = wb.getWorksheet('2026');
  // Date column A — find rows whose date falls in [4/12, 4/18]
  const start = new Date('2026-04-12T00:00:00Z');
  const end = new Date('2026-04-18T23:59:59Z');
  const cols = ['F', 'C', 'D', 'E', 'Y', 'P', 'O', 'Q', 'R', 'S', 'T', 'U', 'V', 'W', 'X'];
  const colIdx = (l) => l.charCodeAt(0) - 64;
  let total = 0;
  const breakdown = {};
  for (let r = 2; r <= ws26.rowCount; r++) {
    const dv = ws26.getCell(`A${r}`).value;
    let d = dv instanceof Date ? dv : null;
    if (!d) continue;
    if (d >= start && d <= end) {
      for (const c of cols) {
        const v = ws26.getCell(`${c}${r}`).value;
        let n = 0;
        if (typeof v === 'number') n = v;
        else if (v && typeof v === 'object' && typeof v.result === 'number') n = v.result;
        total += n;
        breakdown[c] = (breakdown[c] || 0) + n;
      }
    }
  }
  console.log(`  Total: $${total.toFixed(2)}`);
  console.log('  By column:');
  for (const c of cols) {
    if (breakdown[c]) console.log(`    ${c}: $${breakdown[c].toFixed(2)}`);
  }
})().catch((e) => { console.error(e); process.exit(1); });
