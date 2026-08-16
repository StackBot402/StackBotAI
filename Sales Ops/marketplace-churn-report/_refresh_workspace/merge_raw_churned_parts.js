const fs = require('fs');
const path = require('path');

const dir = __dirname;
const cols = [
  'customer_id',
  'soldby_rep',
  'seller_name',
  'last_charge_yyyymmdd',
  'first_charge_yyyymmdd',
  'total_cents',
];
const paths = ['mcp_churn_1.json', 'mcp_churn_2.json', 'mcp_churn_3.json'];
let rows = [];
for (const p of paths) {
  const j = JSON.parse(fs.readFileSync(path.join(dir, p), 'utf8'));
  rows = rows.concat(j.rows);
}
fs.writeFileSync(path.join(dir, 'raw_churned.json'), JSON.stringify({ columns: cols, rows }));
console.log('raw_churned.json rows:', rows.length);
