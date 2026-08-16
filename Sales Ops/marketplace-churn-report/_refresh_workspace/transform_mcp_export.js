/**
 * Convert MCP run_query JSON files in this folder to churn refresh inputs.
 * Usage:
 *   node transform_mcp_export.js billing
 *   node transform_mcp_export.js mrr
 *   node transform_mcp_export.js auction
 *   node transform_mcp_export.js churned
 *   node transform_mcp_export.js company_names
 *   node transform_mcp_export.js all
 */
const fs = require('fs');
const path = require('path');

const dir = __dirname;

const transforms = {
  billing(raw) {
    return raw.rows.map((r) => [r[0], r[1], r[2], Number(r[3])]);
  },
  mrr(raw) {
    return raw.rows.map((r) => [r[0], Number(r[1]), Number(r[2])]);
  },
  auction(raw) {
    return raw.rows.map((r) => [
      r[0], Number(r[1]), Number(r[2]), Number(r[3]), Number(r[4]), Number(r[5]), Number(r[6]), Number(r[7]),
    ]);
  },
  churned(raw) {
    return raw.rows.map((r) => [r[0], r[1], r[2], Number(r[3]), Number(r[4]), Number(r[5])]);
  },
  company_names(raw) {
    return raw.rows.map((r) => [r[0], r[1]]);
  },
};

function runOne(name) {
  const map = {
    billing: ['raw_billing.json', 'billing.json'],
    mrr: ['raw_mrr.json', 'mrr.json'],
    auction: ['raw_auction.json', 'auction.json'],
    churned: ['raw_churned.json', 'churned.json'],
    company_names: ['raw_company_names.json', 'company_names.json'],
  };
  const [inp, out] = map[name];
  const raw = JSON.parse(fs.readFileSync(path.join(dir, inp), 'utf8'));
  const data = transforms[name](raw);
  fs.writeFileSync(path.join(dir, out), JSON.stringify(data));
  console.log(`Wrote ${out}: ${data.length} rows`);
}

const arg = process.argv[2] || 'all';
if (arg === 'all') {
  for (const k of Object.keys(transforms)) runOne(k);
} else if (transforms[arg]) {
  runOne(arg);
} else {
  console.error('Unknown:', arg);
  process.exit(1);
}
