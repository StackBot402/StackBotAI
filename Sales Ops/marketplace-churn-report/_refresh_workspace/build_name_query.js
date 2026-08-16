const fs = require('fs');
const dir = __dirname;
const billing = JSON.parse(fs.readFileSync(`${dir}/billing.json`, 'utf8'));
const auction = JSON.parse(fs.readFileSync(`${dir}/auction.json`, 'utf8'));
const mrr     = JSON.parse(fs.readFileSync(`${dir}/mrr.json`, 'utf8'));
const churned = JSON.parse(fs.readFileSync(`${dir}/churned.json`, 'utf8'));
const payfail = JSON.parse(fs.readFileSync(`${dir}/payfail.json`, 'utf8'));

const ids = new Set();
billing.forEach(r => ids.add(r[0]));
auction.forEach(r => ids.add(r[0]));
mrr.forEach(r => ids.add(r[0]));
churned.forEach(r => ids.add(r[0]));
payfail.forEach(r => ids.add(r[0]));

const list = Array.from(ids).sort();
const inClause = list.map(id => `'${id}'`).join(',');
fs.writeFileSync(`${dir}/all_customer_ids.txt`, inClause);
console.log(`${list.length} unique ids; clause length ${inClause.length}`);
