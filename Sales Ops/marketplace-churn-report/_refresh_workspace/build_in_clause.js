const fs = require('fs');
const billing = JSON.parse(fs.readFileSync(__dirname + '/billing.json', 'utf8'));
const ids = billing.map(r => `'${r[0]}'`);
const inClause = ids.join(',');
fs.writeFileSync(__dirname + '/customer_ids.txt', inClause);
console.log(`${ids.length} ids, total chars: ${inClause.length}`);
