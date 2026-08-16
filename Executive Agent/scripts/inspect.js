// Quick inspector: dumps sheet names, key dimensions, and a few sample rows
// from both the revenue daily detail and the latest sales weekly report.
const ExcelJS = require('exceljs');
const path = require('path');

async function inspect(filePath, label) {
  console.log(`\n========== ${label} ==========`);
  console.log(`File: ${filePath}`);
  const wb = new ExcelJS.Workbook();
  await wb.xlsx.readFile(filePath);
  console.log('Sheets:', wb.worksheets.map(w => w.name));
  for (const ws of wb.worksheets) {
    console.log(`\n-- Sheet "${ws.name}": rows=${ws.rowCount}, cols=${ws.columnCount}`);
    // Print header (row 1) + a couple sample rows
    const sample = [1, 2, 3, Math.min(ws.rowCount, 50), Math.min(ws.rowCount, 100), ws.rowCount];
    for (const r of [...new Set(sample)].sort((a, b) => a - b)) {
      const row = ws.getRow(r);
      const vals = [];
      for (let c = 1; c <= Math.min(ws.columnCount, 30); c++) {
        const v = row.getCell(c).value;
        vals.push(v === null || v === undefined ? '' : (typeof v === 'object' ? JSON.stringify(v).slice(0, 30) : String(v).slice(0, 30)));
      }
      console.log(`  r${r}:`, vals.join(' | '));
    }
  }
}

(async () => {
  const root = path.resolve(__dirname, '..');
  const stackAi = path.resolve(__dirname, '..', '..');
  await inspect(path.join(root, 'revenue/spreadsheets/daily-revenue-detail.xlsx'), 'DAILY REVENUE DETAIL');
  await inspect(path.join(root, 'revenue/spreadsheets/weekly-comparisons.xlsx'), 'WEEKLY COMPARISONS');
  await inspect(path.join(stackAi, 'Sales Ops', 'pipeline-weekly', 'snapshots', '20260419_Weekly Sales Report_16.xlsx'), 'SALES WEEKLY REPORT (latest)');
})().catch(e => { console.error(e); process.exit(1); });
