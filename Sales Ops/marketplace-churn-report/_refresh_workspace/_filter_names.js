const fs = require('fs');
const dir = __dirname;
const ids = new Set();
for (const f of ['billing.json.new', 'auction.json', 'mrr.json', 'payfail.json', 'churned.json']) {
  const d = JSON.parse(fs.readFileSync(`${dir}/${f}`, 'utf8'));
  d.forEach(r => ids.add(r[0]));
}
const all = JSON.parse(fs.readFileSync(`${dir}/company_names.json`, 'utf8'));
const filtered = all.filter(([id]) => ids.has(id));
fs.writeFileSync(`${dir}/company_names.json`, JSON.stringify(filtered));
console.log('Filtered rows:', filtered.length, 'of', all.length);
