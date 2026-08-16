const fs = require('fs');
const path = require('path');

const dir = __dirname;

function writeRaw(name, data) {
  fs.writeFileSync(path.join(dir, name), JSON.stringify(data));
  console.log(`Wrote ${name}: ${data.rows.length} rows`);
}

// Billing from MCP run_query 20260523
writeRaw('raw_billing.json', require('./_mcp_billing.cjs'));

const mrr1 = require('./_mcp_mrr_1.cjs');
const mrr2 = require('./_mcp_mrr_2.cjs');
writeRaw('raw_mrr.json', {
  columns: mrr1.columns,
  rows: mrr1.rows.concat(mrr2.rows).sort((a, b) => a[0].localeCompare(b[0])),
});

const auc1 = require('./_mcp_auc_1.cjs');
const auc2 = require('./_mcp_auc_2.cjs');
writeRaw('raw_auction.json', {
  columns: auc1.columns,
  rows: auc1.rows.concat(auc2.rows),
});

writeRaw('raw_churned.json', require('./_mcp_churned.cjs'));
