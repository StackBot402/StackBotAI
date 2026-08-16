// Convert mcp_*.json (raw MCP responses with {columns, rows}) into the final flat-array JSON files
// consumed by sync_embedded_from_workspace.js.

const fs = require('fs');
const path = require('path');
const dir = __dirname;

function load(name) {
  return JSON.parse(fs.readFileSync(path.join(dir, name), 'utf8'));
}
function save(name, data) {
  fs.writeFileSync(path.join(dir, name), JSON.stringify(data));
  console.log(`Wrote ${name}: ${Array.isArray(data) ? data.length : '?'} rows`);
}

const billing = load('mcp_billing.json').rows.map(
  (r) => [r[0], r[1], r[2], Number(r[3])],
);
save('billing.json', billing);

const mrr = load('mcp_mrr.json').rows.map((r) => [r[0], Number(r[1]), Number(r[2])]);
save('mrr.json', mrr);

const auction = load('mcp_auc.json').rows.map((r) => [
  r[0],
  Number(r[1]),
  Number(r[2]),
  Number(r[3]),
  Number(r[4]),
  Number(r[5]),
  Number(r[6]),
  Number(r[7]),
]);
save('auction.json', auction);

const payfail = load('mcp_payfail.json').rows.map((r) => [r[0], Number(r[1])]);
save('payfail.json', payfail);

const churned = load('mcp_churned.json').rows.map((r) => [
  r[0],
  r[1],
  r[2],
  Number(r[3]),
  Number(r[4]),
  Number(r[5]),
]);
save('churned.json', churned);

const company = load('mcp_co.json').rows.map((r) => [r[0], r[1]]);
save('company_names.json', company);
