/**
 * One-off: write raw refresh JSON from mcp_*.json parts in this folder.
 */
const fs = require('fs');
const path = require('path');
const dir = __dirname;

function load(name) {
  return JSON.parse(fs.readFileSync(path.join(dir, name), 'utf8'));
}

function writeRaw(name, data) {
  fs.writeFileSync(path.join(dir, name), JSON.stringify(data));
  console.log(`Wrote ${name}: ${data.rows.length} rows`);
}

writeRaw('raw_billing.json', load('mcp_billing.json'));

const m1 = load('mcp_mrr_1.json');
const m2 = load('mcp_mrr_2.json');
writeRaw('raw_mrr.json', {
  columns: m1.columns,
  rows: m1.rows.concat(m2.rows).sort((a, b) => a[0].localeCompare(b[0])),
});

const a1 = load('mcp_auc_1.json');
const a2 = load('mcp_auc_2.json');
writeRaw('raw_auction.json', {
  columns: a1.columns,
  rows: a1.rows.concat(a2.rows),
});

writeRaw('raw_churned.json', load('mcp_churned.json'));

const c1 = load('mcp_co_1.json');
const c2 = load('mcp_co_2.json');
writeRaw('raw_company_names.json', {
  columns: c1.columns,
  rows: c1.rows.concat(c2.rows).sort((a, b) => a[0].localeCompare(b[0])),
});
