const fs = require('fs');
const src = process.argv[2];
const out = process.argv[3];
const raw = fs.readFileSync(src, 'utf8');
const obj = JSON.parse(raw);
const innerJson = obj.rows[0][0];
const data = JSON.parse(innerJson);
fs.writeFileSync(out, JSON.stringify(data));
console.log('Wrote', out, 'rows:', data.length);
