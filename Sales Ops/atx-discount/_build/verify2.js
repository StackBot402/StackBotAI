const XLSX = require('../../marketplace-churn-report/node_modules/xlsx');
const path = require('path');
const wb = XLSX.readFile(path.join(__dirname, '..', 'atx-discount-tracking.xlsx'), { cellFormula: true });

const md = wb.Sheets['MonthlyData'];
const rows = XLSX.utils.sheet_to_json(md, { header: 1, defval: '', raw: true });

// Find Orlando rows (customer_id 001PP00000fEGRvYAO)
console.log('=== ORLANDO ROWS in MonthlyData (ACH recipient) ===');
let totalOrlandoAch = 0;
for (let i = 1; i < rows.length; i++) {
  const r = rows[i];
  if (r[1] === '001PP00000fEGRvYAO') {
    console.log(`  ${r[0]} | gross=${r[3]} | disc=${Number(r[5]).toFixed(2)} | net=${Number(r[6]).toFixed(2)} | ach=${Number(r[7]).toFixed(2)} | final=${Number(r[8]).toFixed(2)}`);
    totalOrlandoAch += Number(r[7]);
  }
}
console.log(`Total ACH credit landing on Orlando across all months: $${totalOrlandoAch.toFixed(2)}`);

// Verify: total ACH applied to Orlando == total net across ALL rows × 1.5%
let totalNet = 0;
for (let i = 1; i < rows.length; i++) {
  totalNet += Number(rows[i][6]) || 0;
}
console.log(`\nReconciliation check:`);
console.log(`  Sum of all locations' net (all months):  $${totalNet.toFixed(2)}`);
console.log(`  × 1.5% =                                  $${(totalNet * 0.015).toFixed(2)}`);
console.log(`  Total Orlando ACH credit (above):         $${totalOrlandoAch.toFixed(2)}`);
console.log(`  Match? ${Math.abs(totalNet * 0.015 - totalOrlandoAch) < 0.01 ? 'YES ✓' : 'NO ✗'}`);

// Pick a single month and reconcile
console.log(`\nPer-month spot-check (2026-01):`);
let m_net = 0, m_orlandoAch = 0, m_grossSum = 0;
for (let i = 1; i < rows.length; i++) {
  const r = rows[i];
  if (r[0] === '2026-01') {
    m_net += Number(r[6]) || 0;
    m_grossSum += Number(r[3]) || 0;
    if (r[1] === '001PP00000fEGRvYAO') m_orlandoAch = Number(r[7]) || 0;
  }
}
console.log(`  Total gross 2026-01:    $${m_grossSum.toFixed(2)}`);
console.log(`  Total net 2026-01:      $${m_net.toFixed(2)}`);
console.log(`  Expected ACH (1.5%):    $${(m_net * 0.015).toFixed(2)}`);
console.log(`  Orlando got:            $${m_orlandoAch.toFixed(2)}`);
console.log(`  vs old sheet's Jan ACH total row 40: $946.48`);

// Sample a non-Orlando row to confirm ACH = 0
console.log(`\nNon-Orlando row spot-check:`);
for (let i = 1; i < rows.length; i++) {
  const r = rows[i];
  if (r[0] === '2026-01' && r[1] !== '001PP00000fEGRvYAO') {
    console.log(`  ${r[2]} (${r[1]}) ACH=${Number(r[7])} (should be 0) ${Number(r[7]) === 0 ? '✓' : '✗'}`);
    break;
  }
}
