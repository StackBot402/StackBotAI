/**
 * In-place refresh of ../generate_churn_report.js for the 2026-06-21 pull.
 * Replaces the embedded data arrays + AS_OF constants, preserving all report logic
 * (software MRR/AF signals, snapshot diffing, "New This Week"). Does NOT use the
 * older build_report_js.js template (which lacks those features).
 */
const fs = require('fs');
const path = require('path');

const dir = __dirname;
const GEN = path.resolve(dir, '..', 'generate_churn_report.js');

const billing = JSON.parse(fs.readFileSync(path.join(dir, 'fresh_billing.json'), 'utf8'));
const auction = JSON.parse(fs.readFileSync(path.join(dir, 'fresh_auction.json'), 'utf8'));
const mrr = JSON.parse(fs.readFileSync(path.join(dir, 'fresh_mrr.json'), 'utf8'));
const payfail = JSON.parse(fs.readFileSync(path.join(dir, 'fresh_payfail.json'), 'utf8'));
const churned = JSON.parse(fs.readFileSync(path.join(dir, 'fresh_churned.json'), 'utf8'));
const companyNames = JSON.parse(fs.readFileSync(path.join(dir, 'fresh_company_names.json'), 'utf8'));

const OLD_AS_OF_ISO = '2026-06-14';
const OLD_AS_OF_INT = 20260614;
const NEW_AS_OF_ISO = '2026-06-21';
const NEW_AS_OF_INT = 20260621;

function ymdToIso(n) {
  if (!n) return null;
  const s = String(n);
  return `${s.slice(0, 4)}-${s.slice(4, 6)}-${s.slice(6, 8)}`;
}
function s(v) { return JSON.stringify(v); }

const fmtBilling = (rows) => rows.map(r => `[${s(r[0])},${s(r[1])},${r[2] === null ? 'null' : s(r[2])},${r[3]}]`).join(',\n');
const fmtAuction = (rows) => rows.map(r => `[${s(r[0])},${r[1]},${r[2]},${r[3]},${r[4]},${r[5]},${r[6]},${r[7]}]`).join(',\n');
const fmtMrr = (rows) => rows.map(r => `[${s(r[0])},${r[1]},${r[2]}]`).join(',\n');
const fmtPayFail = (rows) => rows.map(r => `[${s(r[0])},${r[1]}]`).join(',\n');
const fmtChurned = (rows) => rows.map(r => `[${s(r[0])},${s(r[1])},${r[2] === null ? 'null' : s(r[2])},"${ymdToIso(r[3])}","${ymdToIso(r[4])}",${r[5]}]`).join(',\n');
const fmtCompany = (pairs) => pairs.slice().sort((a, b) => a[0].localeCompare(b[0])).map(([id, name]) => `${s(id)}:${s(name)}`).join(',\n');

let text = fs.readFileSync(GEN, 'utf8');

function replaceArrayBlock(label, openMarker, closeMarker, inner) {
  const start = text.indexOf(openMarker);
  if (start < 0) throw new Error(`open marker not found: ${openMarker}`);
  const closeAt = text.indexOf(closeMarker, start + openMarker.length);
  if (closeAt < 0) throw new Error(`close marker not found for ${label}`);
  const end = closeAt + closeMarker.length;
  const block = `${openMarker}\n${inner}\n${closeMarker.trim()}`;
  text = text.slice(0, start) + block + text.slice(end);
  console.log(`  spliced ${label}: ${inner.split('\n').length} rows`);
}

// 1) AS_OF constants
const beforeDate = text;
text = text.replace(`new Date('${OLD_AS_OF_ISO}')`, `new Date('${NEW_AS_OF_ISO}')`);
text = text.replace(`const AS_OF_YYYYMMDD = ${OLD_AS_OF_INT};`, `const AS_OF_YYYYMMDD = ${NEW_AS_OF_INT};`);
if (text === beforeDate) throw new Error('AS_OF constants not updated — markers not found');

// 2) Data blocks
replaceArrayBlock('BILLING', 'const BILLING = [', '\n];', fmtBilling(billing));
replaceArrayBlock('AUCTION_RAW', 'const AUCTION_RAW = [', '\n];', fmtAuction(auction));
replaceArrayBlock('MRR_RAW', 'const MRR_RAW = [', '\n];', fmtMrr(mrr));
replaceArrayBlock('PAY_FAIL_RAW', 'const PAY_FAIL_RAW = [', '\n];', fmtPayFail(payfail));
replaceArrayBlock('CHURNED_RAW', 'const CHURNED_RAW = [', '\n];', fmtChurned(churned));
replaceArrayBlock('COMPANY_NAMES', 'const COMPANY_NAMES = {', '\n};', fmtCompany(companyNames));

fs.writeFileSync(GEN, text);
console.log(`\nRewrote ${GEN}`);
console.log(`  AS_OF -> ${NEW_AS_OF_ISO} (${NEW_AS_OF_INT})`);
console.log(`  billing=${billing.length} auction=${auction.length} mrr=${mrr.length} payfail=${payfail.length} churned=${churned.length} companyNames=${companyNames.length}`);
