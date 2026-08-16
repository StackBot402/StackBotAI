// One-shot: remove the "Executive Summary" tab from daily-revenue-detail.xlsx
// (the standalone executive-summary.xlsx now owns that view).
const ExcelJS = require('exceljs');
const path = require('path');

(async () => {
  const file = path.resolve(__dirname, '../revenue/spreadsheets/daily-revenue-detail.xlsx');
  const wb = new ExcelJS.Workbook();
  await wb.xlsx.readFile(file);
  const ws = wb.getWorksheet('Executive Summary');
  if (!ws) { console.log('No Executive Summary tab found — nothing to do.'); return; }
  wb.removeWorksheet(ws.id);
  await wb.xlsx.writeFile(file);
  console.log('Removed Executive Summary tab. Remaining sheets:', wb.worksheets.map((w) => w.name).join(', '));
})().catch((e) => { console.error(e); process.exit(1); });
