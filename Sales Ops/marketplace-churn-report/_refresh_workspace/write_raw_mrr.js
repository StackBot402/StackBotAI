const fs = require('fs');
const path = require('path');

const dir = __dirname;
const cols = ['customer_id', 'mrr_t90_cents', 'mrr_prior90_cents'];
const rows = require('./mrrPart1.cjs')
  .concat(require('./mrrPart2.cjs'))
  .concat(require('./mrrExtra.cjs'))
  .sort((a, b) => a[0].localeCompare(b[0]));
if (rows.length !== 324) throw new Error(`expected 324 mrr rows, got ${rows.length}`);
fs.writeFileSync(path.join(dir, 'raw_mrr.json'), JSON.stringify({ columns: cols, rows }));
console.log('raw_mrr.json rows:', rows.length);
