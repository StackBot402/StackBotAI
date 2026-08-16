/**
 * Replace embedded BILLING / AUCTION / MRR / PAY_FAIL / CHURNED / COMPANY_NAMES
 * blocks in generate_churn_report.js from _refresh_workspace/*.json
 */
const fs = require('fs');
const path = require('path');

const root = __dirname;
const ws = path.join(root, '_refresh_workspace');

const billing = JSON.parse(fs.readFileSync(path.join(ws, 'billing.json'), 'utf8'));
const auctionRaw = JSON.parse(fs.readFileSync(path.join(ws, 'auction.json'), 'utf8'));
const mrrRaw = JSON.parse(fs.readFileSync(path.join(ws, 'mrr.json'), 'utf8'));
const payfailRaw = JSON.parse(fs.readFileSync(path.join(ws, 'payfail.json'), 'utf8'));
const churnedRaw = JSON.parse(fs.readFileSync(path.join(ws, 'churned.json'), 'utf8'));
const companyPairs = JSON.parse(fs.readFileSync(path.join(ws, 'company_names.json'), 'utf8'));

const AS_OF_ISO = '2026-08-01';
const AS_OF_YYYYMMDD = 20260801;

function ymdIntToIsoDate(n) {
  if (!n) return null;
  const s = String(n);
  return `${s.slice(0, 4)}-${s.slice(4, 6)}-${s.slice(6, 8)}`;
}

function fmtBillingArray(rows) {
  return rows
    .map(
      (r) =>
        `[${JSON.stringify(r[0])},${JSON.stringify(r[1])},${r[2] === null ? 'null' : JSON.stringify(r[2])},${r[3]}]`,
    )
    .join(',\n');
}

function fmtAuctionArray(rows) {
  return rows.map((r) => `[${JSON.stringify(r[0])},${r[1]},${r[2]},${r[3]},${r[4]},${r[5]},${r[6]},${r[7]}]`).join(',\n');
}

function fmtMrrArray(rows) {
  return rows.map((r) => `[${JSON.stringify(r[0])},${r[1]},${r[2]}]`).join(',\n');
}

function fmtPayFailArray(rows) {
  return rows.map((r) => `[${JSON.stringify(r[0])},${r[1]}]`).join(',\n');
}

function fmtChurnedArray(rows) {
  return rows
    .map((r) => {
      const lastIso = ymdIntToIsoDate(r[3]);
      const firstIso = ymdIntToIsoDate(r[4]);
      const name = r[2] === null ? 'null' : JSON.stringify(r[2]);
      return `[${JSON.stringify(r[0])},${JSON.stringify(r[1])},${name},"${lastIso}","${firstIso}",${r[5]}]`;
    })
    .join(',\n');
}

function fmtCompanyNames(pairs) {
  return pairs
    .sort((a, b) => a[0].localeCompare(b[0]))
    .map(([id, name]) => `${JSON.stringify(id)}:${JSON.stringify(name)}`)
    .join(',\n');
}

let src = fs.readFileSync(path.join(root, 'generate_churn_report.js'), 'utf8');
src = src.replace(/\r\n/g, '\n');

src = src.replace(/Data sourced live from HiBid warehouse \+ Chargebee on \d{4}-\d{2}-\d{2}\./, `Data sourced live from HiBid warehouse + Chargebee on ${AS_OF_ISO}.`);
src = src.replace(/const AS_OF = new Date\('[^']+'\);/, `const AS_OF = new Date('${AS_OF_ISO}');`);
src = src.replace(/const AS_OF_YYYYMMDD = \d+;/, `const AS_OF_YYYYMMDD = ${AS_OF_YYYYMMDD};`);

function replaceArraySection(src, startNeedle, nextSectionNeedle, body) {
  const i = src.indexOf(startNeedle);
  if (i === -1) throw new Error('start not found: ' + startNeedle);
  const j = src.indexOf(nextSectionNeedle, i + startNeedle.length);
  if (j === -1) throw new Error('end not found after: ' + startNeedle);
  return src.slice(0, i + startNeedle.length) + '\n' + body + '\n];' + src.slice(j);
}

function replaceObjectSection(src, startNeedle, nextSectionNeedle, body) {
  const i = src.indexOf(startNeedle);
  if (i === -1) throw new Error('start not found: ' + startNeedle);
  const j = src.indexOf(nextSectionNeedle, i + startNeedle.length);
  if (j === -1) throw new Error('end not found after: ' + startNeedle);
  return src.slice(0, i + startNeedle.length) + '\n' + body + '\n};' + src.slice(j);
}

const billingNext =
  '\n\n// (b) Auction data [chargebee_id, source_id, last_close_dt_yyyymmdd, t12m, t90d, prior90d, gmv_t90, gmv_prior90]';
src = replaceArraySection(src, 'const BILLING = [', billingNext, fmtBillingArray(billing));

const auctionNext =
  '\n\n// (c) Marketplace MRR (trailing 90d vs prior 90d) [customer_id, mrr_t90_cents, mrr_prior90_cents]';
src = replaceArraySection(src, 'const AUCTION_RAW = [', auctionNext, fmtAuctionArray(auctionRaw));

const mrrNext = '\n\n// (d) Payment failures in last 60 days [customer_id, count]';
src = replaceArraySection(src, 'const MRR_RAW = [', mrrNext, fmtMrrArray(mrrRaw));

const payFailNext = '\n\n// (e) Churned sellers';
src = replaceArraySection(src, 'const PAY_FAIL_RAW = [', payFailNext, fmtPayFailArray(payfailRaw));

const churnedNext =
  '\n\n// ---------------------------------------------------------------------------\n// (f) Company names from dim.company — keyed by Chargebee customer ID';
src = replaceArraySection(src, 'const CHURNED_RAW = [', churnedNext, fmtChurnedArray(churnedRaw));

const companyNext = '\n\n// ---------------------------------------------------------------------------\n// 2.  BUILD LOOKUP MAPS';
src = replaceObjectSection(src, 'const COMPANY_NAMES = {', companyNext, fmtCompanyNames(companyPairs));

fs.writeFileSync(path.join(root, 'generate_churn_report.js'), src);
console.log('Patched generate_churn_report.js embedded data + AS_OF', AS_OF_ISO);
