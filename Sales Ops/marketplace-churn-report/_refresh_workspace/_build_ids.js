const fs = require('fs');
const ids = new Set();
for (const f of ['billing.json.new', 'auction.json', 'mrr.json', 'payfail.json', 'churned.json']) {
  const d = JSON.parse(fs.readFileSync(__dirname + '/' + f, 'utf8'));
  d.forEach(r => ids.add(r[0]));
}
const list = Array.from(ids).sort();
fs.writeFileSync(__dirname + '/all_customer_ids.txt', list.map(x => `'${x}'`).join(','));
console.log('total ids:', list.length);
