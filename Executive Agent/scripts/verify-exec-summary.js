// Verify the Executive Summary tab was built correctly.
const ExcelJS = require('exceljs');
const path = require('path');

(async () => {
  const file = path.resolve(__dirname, '../revenue/spreadsheets/daily-revenue-detail-with-exec-summary.xlsx');
  const wb = new ExcelJS.Workbook();
  await wb.xlsx.readFile(file);
  console.log('Sheet order:', wb.worksheets.map((w) => w.name));
  const ws = wb.getWorksheet('Executive Summary');
  if (!ws) { console.log('MISSING Executive Summary'); return; }
  console.log(`\nDims: ${ws.rowCount} rows x ${ws.columnCount} cols`);
  console.log(`Tab color: ${JSON.stringify(ws.properties.tabColor)}`);
  console.log(`Show grid: ${ws.views?.[0]?.showGridLines}`);

  console.log('\n--- All non-empty cells ---');
  for (let r = 1; r <= ws.rowCount; r++) {
    const row = ws.getRow(r);
    for (let c = 1; c <= ws.columnCount; c++) {
      const v = row.getCell(c).value;
      if (v === null || v === undefined || v === '') continue;
      let display = v;
      if (typeof v === 'object') {
        if (v.formula) display = `=${v.formula.length > 100 ? v.formula.slice(0, 100) + '…' : v.formula}`;
        else if (v.text) display = v.text;
        else display = JSON.stringify(v).slice(0, 100);
      } else if (v instanceof Date) display = v.toISOString().slice(0, 10);
      const addr = `${String.fromCharCode(64 + c)}${r}`;
      const fmt = row.getCell(c).numFmt || '';
      console.log(`  ${addr.padEnd(5)} ${String(display).slice(0, 110)}  [fmt:${fmt}]`);
    }
  }

  console.log('\n--- Conditional formatting rules ---');
  const cfs = ws.conditionalFormattings || [];
  cfs.forEach((cf) => console.log(`  ref=${cf.ref}  rules=${cf.rules.map((r) => r.type).join(',')}`));

  console.log('\n--- Merged cell ranges ---');
  const merges = ws.model.merges || [];
  merges.slice(0, 30).forEach((m) => console.log(`  ${m}`));
  if (merges.length > 30) console.log(`  …and ${merges.length - 30} more`);
})().catch((e) => { console.error(e); process.exit(1); });
