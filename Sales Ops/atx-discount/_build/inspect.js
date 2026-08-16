const XLSX = require('../../marketplace-churn-report/node_modules/xlsx');
const path = require('path');
const wb = XLSX.readFile(path.join(__dirname, '..', 'atx-discount-tracking.xlsx'), { cellFormula: true, cellNF: true });
console.log('SHEETS:', wb.SheetNames);
for (const name of wb.SheetNames) {
  const ws = wb.Sheets[name];
  const ref = ws['!ref'] || 'A1';
  const range = XLSX.utils.decode_range(ref);
  console.log(`\n===== Sheet: ${name} (${ref}) =====`);
  const rows = XLSX.utils.sheet_to_json(ws, { header: 1, defval: '', raw: true });
  for (let i = 0; i < rows.length; i++) {
    const r = rows[i].map(c => {
      if (c === null || c === undefined) return '';
      const s = String(c);
      return s.length > 35 ? s.slice(0, 32) + '...' : s;
    });
    if (r.every(x => x === '')) continue;
    console.log(`  R${(i + 1).toString().padStart(3)} | ${r.join(' | ')}`);
  }
}
