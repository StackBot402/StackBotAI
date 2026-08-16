const fs = require('fs');
const path = require('path');
const dir = __dirname;
const a = JSON.parse(fs.readFileSync(path.join(dir, 'mcp_mrr_p1.json'), 'utf8'));
const b = JSON.parse(fs.readFileSync(path.join(dir, 'mcp_mrr_p2.json'), 'utf8'));
const rows = a.rows.concat(b.rows);
fs.writeFileSync(path.join(dir, 'raw_mrr.json'), JSON.stringify({ columns: a.columns, rows }));
console.log('raw_mrr.json rows:', rows.length);
