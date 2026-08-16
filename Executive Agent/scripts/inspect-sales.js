// Dump every non-empty cell of the key sales summary sheets
const ExcelJS = require('exceljs');
const path = require('path');

(async () => {
  const file = path.resolve(__dirname, '..', '..', 'Sales Ops', 'pipeline-weekly', 'snapshots', '20260419_Weekly Sales Report_16.xlsx');
  const wb = new ExcelJS.Workbook();
  await wb.xlsx.readFile(file);
  const targets = ['Summary', '1b. Payments YTD', '1a. Payments Pipeline', '2b. Software YTD', '2a. Software Pipeline', '3b. Customers - YTD', '3a. Customer Pipeline', '4b. Ads YTD Results'];
  for (const name of targets) {
    const ws = wb.getWorksheet(name);
    if (!ws) { console.log(`MISSING: ${name}`); continue; }
    console.log(`\n========== ${name} (rows=${ws.rowCount}, cols=${ws.columnCount}) ==========`);
    for (let r = 1; r <= ws.rowCount; r++) {
      const row = ws.getRow(r);
      const cells = [];
      for (let c = 1; c <= ws.columnCount; c++) {
        const v = row.getCell(c).value;
        if (v === null || v === undefined || v === '') continue;
        let display = v;
        if (typeof v === 'object') {
          if (v.result !== undefined) display = `[=${v.formula || v.sharedFormula || '?'} → ${v.result}]`;
          else if (v.formula) display = `[=${v.formula}]`;
          else if (v.text) display = v.text;
          else display = JSON.stringify(v).slice(0, 50);
        } else if (v instanceof Date) display = v.toISOString().slice(0, 10);
        cells.push(`${String.fromCharCode(64 + c)}${r}=${String(display).slice(0, 60)}`);
      }
      if (cells.length) console.log(' ', cells.join(' | '));
    }
  }
})().catch(e => { console.error(e); process.exit(1); });
