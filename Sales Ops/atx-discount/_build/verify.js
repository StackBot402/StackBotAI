const XLSX = require('../../marketplace-churn-report/node_modules/xlsx');
const path = require('path');
const wb = XLSX.readFile(path.join(__dirname, '..', 'atx-discount-tracking.xlsx'), { cellFormula: true });
console.log('SHEETS:', wb.SheetNames);

for (const name of wb.SheetNames) {
  const ws = wb.Sheets[name];
  console.log(`\n===== ${name} =====`);
  console.log(`Range: ${ws['!ref']}`);
  const range = XLSX.utils.decode_range(ws['!ref']);
  console.log(`Rows: ${range.e.r - range.s.r + 1}, Cols: ${range.e.c - range.s.c + 1}`);
  const sample = XLSX.utils.sheet_to_json(ws, { header: 1, defval: '', raw: true });
  for (let i = 0; i < Math.min(sample.length, 8); i++) {
    const r = sample[i].slice(0, 12).map(c => {
      if (c === null || c === undefined || c === '') return '';
      const s = String(c);
      return s.length > 30 ? s.slice(0, 27) + '...' : s;
    });
    console.log(`  R${(i + 1).toString().padStart(3)} | ${r.join(' | ')}`);
  }
}

// Sample a few formula cells to confirm they were written
console.log('\n--- Spot-check formulas ---');
const md = wb.Sheets['MonthlyData'];
['C2', 'E2', 'F2', 'G2', 'H2', 'I2'].forEach(addr => {
  const c = md[addr];
  if (c) console.log(`  MonthlyData!${addr}: f=${c.f || '(none)'} v=${c.v}`);
  else console.log(`  MonthlyData!${addr}: <missing>`);
});

const wv = wb.Sheets['WideView'];
console.log('\n--- WideView spot-check ---');
['A1', 'A2', 'A4', 'A5', 'D5', 'E5'].forEach(addr => {
  const c = wv[addr];
  if (c) console.log(`  WideView!${addr}: ${JSON.stringify({ v: c.v, f: c.f })}`);
});

// Find the ACH credit summary row
const wvRows = XLSX.utils.sheet_to_json(wv, { header: 1, defval: '', raw: true });
console.log('\n--- WideView Section 4 search ---');
for (let i = 0; i < wvRows.length; i++) {
  if (typeof wvRows[i][0] === 'string' && (wvRows[i][0].includes('ACH credit') || wvRows[i][0].includes('Total Net') || wvRows[i][0].includes('Section 4') || wvRows[i][0].includes('Final billed'))) {
    console.log(`  R${i + 1}: ${wvRows[i].slice(0, 6).join(' | ')}`);
  }
}
