const fs = require('fs');
const path = require('path');

const dir = __dirname;
const cols = ['chargebee_id', 'name'];
const r1 = JSON.parse(fs.readFileSync(path.join(dir, 'mcp_co_1.json'), 'utf8')).rows;
const r2 = JSON.parse(fs.readFileSync(path.join(dir, 'mcp_co_2.json'), 'utf8')).rows;
const rows = r1.concat(r2);
fs.writeFileSync(path.join(dir, 'raw_company_names.json'), JSON.stringify({ columns: cols, rows }));
console.log('raw_company_names.json rows:', rows.length);
