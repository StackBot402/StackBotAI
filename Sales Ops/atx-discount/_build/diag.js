const XLSX = require('../../marketplace-churn-report/node_modules/xlsx');
const path = require('path');
const wb = XLSX.readFile(path.join(__dirname, '..', 'atx-discount-tracking.xlsx'), { cellFormula: true });
const wv = wb.Sheets['WideView'];
const rows = XLSX.utils.sheet_to_json(wv, { header: 1, defval: '', raw: true });

// Find each section's header row + first data row
console.log('--- Section markers ---');
for (let i = 0; i < rows.length; i++) {
  const a = String(rows[i][0] || '');
  if (a.startsWith('Section') || a === 'Location' || a === 'Metric' || a === 'TOTAL') {
    console.log(`Excel row ${i + 1}: A="${a.slice(0, 60)}"`);
  }
}

// Show formulas at key cells in each section
console.log('\n--- Section 1 (Gross) data cell D6 ---');
console.log('Cell D6:', JSON.stringify({ v: wv['D6']?.v, f: wv['D6']?.f }));

console.log('\n--- Section 2 (15% Credit) — find first data row ---');
// Section 2 should start after section 1 + total + blank
// 46 locations, so section 2 header should be around row 55-56
for (let i = 50; i < 60; i++) {
  if (rows[i] && rows[i][0]) {
    console.log(`Row ${i + 1}: A="${String(rows[i][0]).slice(0, 50)}" | D=${rows[i][3]} | E=${rows[i][4]}`);
  }
}

// Look at one specific cell formula in section 2
console.log('\n--- Section 2 first data cell formula ---');
for (let row = 56; row <= 60; row++) {
  const c = wv[`D${row}`];
  if (c && (c.f || c.v !== '')) {
    console.log(`D${row}: ${JSON.stringify({ v: c.v, f: c.f })}`);
  }
}

console.log('\n--- Section 3 (Net) — same probe ---');
for (let row = 105; row <= 115; row++) {
  const c = wv[`D${row}`];
  if (c && (c.f || c.v !== '')) {
    console.log(`D${row}: ${JSON.stringify({ v: c.v, f: c.f })}`);
  }
}

console.log('\n--- Section 4 ---');
for (let row = 154; row <= 158; row++) {
  for (const col of ['A', 'D', 'E', 'F']) {
    const c = wv[`${col}${row}`];
    if (c && (c.v !== '' || c.f)) {
      console.log(`${col}${row}: v=${JSON.stringify(c.v)} f=${c.f || '(none)'}`);
    }
  }
}
