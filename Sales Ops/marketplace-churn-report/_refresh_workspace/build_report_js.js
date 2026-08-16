// Generate a refreshed generate_churn_report.js by stitching together
// the original boilerplate with freshly-pulled data arrays.
//
// Inputs (in this folder, written from MCP query results):
//   billing.json          [cid, soldby_rep, name, cents_t12m]
//   auction.json          [cid, source_id, last_close_dt, t12m, t90, prior90, gmv_t90, gmv_prior90]
//   mrr.json              [cid, mrr_t90_cents, mrr_prior90_cents]
//   payfail.json          [cid, n_fails]
//   churned.json          [cid, soldby_rep, name, last_charge_yyyymmdd_int, first_charge_yyyymmdd_int, total_billed_cents]
//   company_names.json    [[chargebee_id, name], ...]
//
// Output: ../generate_churn_report.js

const fs   = require('fs');
const path = require('path');

const dir = __dirname;
const billing       = JSON.parse(fs.readFileSync(`${dir}/billing.json`,       'utf8'));
const auctionRaw    = JSON.parse(fs.readFileSync(`${dir}/auction.json`,       'utf8'));
const mrrRaw        = JSON.parse(fs.readFileSync(`${dir}/mrr.json`,           'utf8'));
const payfailRaw    = JSON.parse(fs.readFileSync(`${dir}/payfail.json`,       'utf8'));
const churnedRaw    = JSON.parse(fs.readFileSync(`${dir}/churned.json`,       'utf8'));
const companyNames  = JSON.parse(fs.readFileSync(`${dir}/company_names.json`, 'utf8'));

const AS_OF_ISO     = '2026-05-10';
const AS_OF_YYYYMMDD = 20260510;

function ymdIntToIsoDate(n) {
  if (!n) return null;
  const s = String(n);
  return `${s.slice(0,4)}-${s.slice(4,6)}-${s.slice(6,8)}`;
}

function jsonRow(arr) {
  return JSON.stringify(arr).replace(/"null"/g, 'null');
}

function fmtBillingArray(rows) {
  return rows.map(r => `[${JSON.stringify(r[0])},${JSON.stringify(r[1])},${r[2] === null ? 'null' : JSON.stringify(r[2])},${r[3]}]`).join(',\n');
}

function fmtAuctionArray(rows) {
  return rows.map(r => `[${JSON.stringify(r[0])},${r[1]},${r[2]},${r[3]},${r[4]},${r[5]},${r[6]},${r[7]}]`).join(',\n');
}

function fmtMrrArray(rows) {
  return rows.map(r => `[${JSON.stringify(r[0])},${r[1]},${r[2]}]`).join(',\n');
}

function fmtPayFailArray(rows) {
  return rows.map(r => `[${JSON.stringify(r[0])},${r[1]}]`).join(',\n');
}

function fmtChurnedArray(rows) {
  return rows.map(r => {
    const lastIso  = ymdIntToIsoDate(r[3]);
    const firstIso = ymdIntToIsoDate(r[4]);
    const name = r[2] === null ? 'null' : JSON.stringify(r[2]);
    return `[${JSON.stringify(r[0])},${JSON.stringify(r[1])},${name},"${lastIso}","${firstIso}",${r[5]}]`;
  }).join(',\n');
}

function fmtCompanyNames(pairs) {
  return pairs
    .sort((a,b) => a[0].localeCompare(b[0]))
    .map(([id, name]) => `${JSON.stringify(id)}:${JSON.stringify(name)}`)
    .join(',\n');
}

const out = `/**
 * Marketplace Churn Report — Node.js generator
 * Run: node generate_churn_report.js
 * Requires: npm install xlsx  (already installed as dev dependency)
 *
 * Data sourced live from HiBid warehouse + Chargebee on ${AS_OF_ISO}.
 */

const XLSX = require('xlsx');
const path = require('path');
const fs   = require('fs');

const AS_OF = new Date('${AS_OF_ISO}');
const AS_OF_YYYYMMDD = ${AS_OF_YYYYMMDD};

// ---------------------------------------------------------------------------
// 1.  EMBEDDED DATA
// ---------------------------------------------------------------------------

// (a) Marketplace billing last 12 months: [customer_id, soldby_rep, name, cents_t12m]
const BILLING = [
${fmtBillingArray(billing)}
];

// (b) Auction data [chargebee_id, source_id, last_close_dt_yyyymmdd, t12m, t90d, prior90d, gmv_t90, gmv_prior90]
const AUCTION_RAW = [
${fmtAuctionArray(auctionRaw)}
];

// (c) Marketplace MRR (trailing 90d vs prior 90d) [customer_id, mrr_t90_cents, mrr_prior90_cents]
const MRR_RAW = [
${fmtMrrArray(mrrRaw)}
];

// (d) Payment failures in last 60 days [customer_id, count]
const PAY_FAIL_RAW = [
${fmtPayFailArray(payfailRaw)}
];

// (e) Churned sellers — last marketplace charge > 90 days ago, ordered by total billing desc
// [customer_id, soldby_rep, customer_name, last_charge_utc, first_charge_utc, total_billed_cents]
const CHURNED_RAW = [
${fmtChurnedArray(churnedRaw)}
];

// ---------------------------------------------------------------------------
// (f) Company names from dim.company — keyed by Chargebee customer ID
// ---------------------------------------------------------------------------
const COMPANY_NAMES = {
${fmtCompanyNames(companyNames)}
};

// ---------------------------------------------------------------------------
// 2.  BUILD LOOKUP MAPS
// ---------------------------------------------------------------------------
function yyyymmddToDate(n) {
  if (!n || n === 0) return null;
  const s = String(n);
  return new Date(\`\${s.slice(0,4)}-\${s.slice(4,6)}-\${s.slice(6,8)}\`);
}

function daysSince(d) {
  if (!d) return null;
  return Math.floor((AS_OF - d) / 86400000);
}

const auctionMap  = {};
for (const [cid, , lcd, t12, t90, p90, g90, gp90] of AUCTION_RAW) {
  auctionMap[cid] = { last_close_dt: lcd, auctions_t12m: +t12, auctions_t90d: +t90, auctions_prior90d: +p90, gmv_t90: +g90, gmv_prior90: +gp90 };
}

const mrrMap = {};
for (const [cid, t90, p90] of MRR_RAW) {
  mrrMap[cid] = { mrr_t90: +t90, mrr_prior90: +p90 };
}

const payMap = {};
for (const [cid, n] of PAY_FAIL_RAW) {
  payMap[cid] = +n;
}

// ---------------------------------------------------------------------------
// 3.  TIER + SIGNAL LOGIC
// ---------------------------------------------------------------------------
function assignTier(t12m) {
  const avgCadence = t12m > 0 ? 365 / t12m : 9999;
  if (avgCadence <= 7)   return 'Weekly';
  if (avgCadence <= 30)  return 'Monthly';
  if (avgCadence <= 120) return 'Quarterly';
  return 'Sparse';
}

function primaryTriggerDays(tier) {
  return { Weekly: 14, Monthly: 60, Quarterly: 240, Sparse: 548 }[tier] ?? 60;
}

function evalSignals(row) {
  const signals = [];
  const { tier, daysSinceLastAuction, gmv_t90, gmv_prior90, mrr_t90, mrr_prior90, payFailures } = row;

  const primaryFired = daysSinceLastAuction !== null && daysSinceLastAuction >= primaryTriggerDays(tier);

  if (gmv_prior90 > 0 && (gmv_prior90 - gmv_t90) / gmv_prior90 >= 0.40) signals.push('GMV -40%+');
  if (mrr_prior90 > 0 && mrr_t90 < mrr_prior90 * 0.80) signals.push('MRR downgrade');
  if (payFailures > 0) signals.push('Payment failure');
  const secCount = signals.length;

  let severity = 'Low';
  if (primaryFired && secCount >= 1) severity = 'High';
  else if (secCount >= 3)            severity = 'High';
  else if (primaryFired)             severity = 'Medium';
  else if (secCount >= 2)            severity = 'Medium';

  return { primaryFired, signals, severity };
}

function assignStatus(row, mrr) {
  if (!mrr || (mrr.mrr_t90 === 0 && mrr.mrr_prior90 > 0)) return 'Churned';
  if (!row || row.auctions_t12m === 0) {
    if (mrr.mrr_t90 > 0) return 'Risk-High';
    return 'Active';
  }
  const { primaryFired, severity } = evalSignals(row);
  if (!primaryFired && evalSignals(row).signals.length === 0) return 'Active';
  return \`Risk-\${severity}\`;
}

// ---------------------------------------------------------------------------
// 4.  BUILD SELLER REFERENCE TABLE
// ---------------------------------------------------------------------------
const sellers = [];
for (const [cid, rep, name, billingT12] of BILLING) {
  const auc = auctionMap[cid];
  const mrr = mrrMap[cid];
  const payFail = payMap[cid] || 0;

  const lastDt   = auc ? yyyymmddToDate(auc.last_close_dt) : null;
  const dSince   = daysSince(lastDt);
  const t12m     = auc ? auc.auctions_t12m : 0;
  const tier     = assignTier(t12m);
  const gmvT90   = auc ? auc.gmv_t90   / 100 : 0;
  const gmvP90   = auc ? auc.gmv_prior90 / 100 : 0;
  const mrrT90   = mrr ? mrr.mrr_t90   / 100 : 0;
  const mrrP90   = mrr ? mrr.mrr_prior90 / 100 : 0;
  const gmvTrend = gmvP90 > 0 ? ((gmvT90 - gmvP90) / gmvP90 * 100).toFixed(1) : '';

  const rowObj = {
    cid, tier, daysSinceLastAuction: dSince,
    gmv_t90: gmvT90, gmv_prior90: gmvP90,
    mrr_t90: mrrT90, mrr_prior90: mrrP90,
    auctions_t12m: t12m,
    auctions_t90d:      auc ? auc.auctions_t90d      : 0,
    auctions_prior90d:  auc ? auc.auctions_prior90d   : 0,
    payFailures: payFail,
  };

  const { primaryFired, signals, severity } = evalSignals(rowObj);
  const status = assignStatus(rowObj, mrr);

  const sellerDisplayName = (name && name.trim()) ? name.trim() : \`[ID: \${cid}]\`;
  const companyName = COMPANY_NAMES[cid] || '';
  sellers.push({
    'Seller ID':                  cid,
    'Company Name':               companyName,
    'Seller Name':                sellerDisplayName,
    'Tier':                       tier,
    'Median Cadence (days)':      t12m > 0 ? +(365/t12m).toFixed(1) : '',
    'Auction Count T12M':         t12m,
    'Auction Count T90d':         auc ? auc.auctions_t90d : 0,
    'Auction Count Prior T90d':   auc ? auc.auctions_prior90d : 0,
    'Days Since Last Auction':    dSince ?? '',
    'Last Auction Date':          lastDt ? lastDt.toISOString().slice(0,10) : '',
    'Trailing 90d Marketplace GMV': gmvT90,
    'Prior 90d Marketplace GMV':    gmvP90,
    'GMV Trend %':                gmvTrend,
    'Marketplace MRR (T90d $)':   mrrT90,
    'Prior MRR (T90d $)':         mrrP90,
    'Payment Failures T60d':      payFail,
    'Sold-By Rep':                rep || '',
    'Marketplace Billing T12M $': billingT12 / 100,
    'Status':                     status,
    'Status Last Updated':        '${AS_OF_ISO}',
    '_primary_fired':             primaryFired,
    '_signals':                   signals.join(', '),
    '_severity':                  severity,
  });
}

// ---------------------------------------------------------------------------
// 5.  BUILD TAB DATA
// ---------------------------------------------------------------------------
const sevOrder = { High: 0, Medium: 1, Low: 2 };

const riskRows = sellers
  .filter(s => s.Status.startsWith('Risk'))
  .sort((a,b) => {
    const sa = sevOrder[a._severity] ?? 2;
    const sb = sevOrder[b._severity] ?? 2;
    if (sa !== sb) return sa - sb;
    return b['Trailing 90d Marketplace GMV'] - a['Trailing 90d Marketplace GMV'];
  })
  .map((s, i) => ({
    '#':                          i + 1,
    'Chargebee ID':               s['Seller ID'],
    'Company Name':               s['Company Name'],
    'Seller Name':                s['Seller Name'],
    'Severity':                   s._severity,
    'Tier':                       s.Tier,
    'Sold-By Rep':                s['Sold-By Rep'],
    'Days Since Last Auction':    s['Days Since Last Auction'],
    'Primary Trigger Fired':      s._primary_fired ? 'YES' : '',
    'Secondary Signals':          s._signals,
    'Trailing 90d GMV $':         s['Trailing 90d Marketplace GMV'],
    'Prior 90d GMV $':            s['Prior 90d Marketplace GMV'],
    'GMV Change %':               s['GMV Trend %'],
    'Last Auction Date':          s['Last Auction Date'],
    'Median Cadence (days)':      s['Median Cadence (days)'],
    'Marketplace MRR $':          s['Marketplace MRR (T90d $)'],
    'Prior MRR $':                s['Prior MRR (T90d $)'],
    'Payment Failures T60d':      s['Payment Failures T60d'],
    'Notes':                      '',
    'First Flagged Date':         '${AS_OF_ISO}',
    'Action Taken':               '',
  }));

// Build churned rows from the dedicated CHURNED_RAW list (sellers whose last marketplace
// billing was 90+ days ago — true soft churn / behavioral absence + billing stoppage)
const churnedRows = CHURNED_RAW.map(([cid, rep, name, lastChargeStr, firstChargeStr, totalBilledCents], i) => {
  const lastChargeDt = new Date(lastChargeStr);
  const firstChargeDt = new Date(firstChargeStr);
  const tenureMonths = Math.round((lastChargeDt - firstChargeDt) / (1000 * 60 * 60 * 24 * 30.44));
  const daysSilent = Math.floor((AS_OF - lastChargeDt) / 86400000);
  const auc = auctionMap[cid];
  const t12m = auc ? auc.auctions_t12m : 0;
  const tier = assignTier(t12m);
  const lastDt = auc ? yyyymmddToDate(auc.last_close_dt) : null;
  const churnType = daysSilent >= 90 ? 'Soft' : 'Hard';
  const displayName = (name && name.trim()) ? name.trim() : \`[ID: \${cid}]\`;
  const churnedCompany = COMPANY_NAMES[cid] || '';
  return {
    '#':                           i + 1,
    'Chargebee ID':                cid,
    'Company Name':                churnedCompany,
    'Seller Name':                 displayName,
    'Date Classified':             '${AS_OF_ISO}',
    'Churn Type':                  churnType,
    'Cause Code':                  'Dormant — Unknown',
    'Tier at Churn':               tier,
    'Sold-By Rep':                 rep || '',
    'AF Retention Status':         '',
    'Trailing 90d GMV at Churn $': auc ? auc.gmv_t90 / 100 : 0,
    'Last Auction Date':           lastDt ? lastDt.toISOString().slice(0,10) : '',
    'Last Charge Date':            lastChargeStr,
    'Days Silent':                 daysSilent,
    'Tenure (months)':             tenureMonths,
    'Total Billed (T12M area) $':  totalBilledCents / 100,
    'Competitor Destination':      '',
    'Cause Notes':                 '',
    'Identified By':               'System',
  };
});

const refRows = sellers.map(s => {
  const out = Object.assign({}, s);
  delete out._primary_fired; delete out._signals; delete out._severity;
  return out;
});

// ---------------------------------------------------------------------------
// 6.  RULES TEXT
// ---------------------------------------------------------------------------
const RULES_TEXT = \`MARKETPLACE CHURN REPORT — RULES & DEFINITIONS
As of: ${AS_OF_ISO}  |  Version: 0.2  |  Owner: Nate Stack, CCO

DATA SOURCES
  Chargebee (hibid.chargebee.com) — marketplace billing, MRR, payment failures, rep attribution
  HiBid Warehouse — posted auction counts, GMV, category
  NOTE: Intercom signals (CSAT, escalations, competitor mentions) not yet wired — v2.

TIER ASSIGNMENT (approx cadence from 12-month auction count)
  Weekly   — avg cadence ≤ 7 days  (≥ 52 auctions/yr)
  Monthly  — avg cadence 8–30 days (12–51/yr)
  Quarterly— avg cadence 31–120 days (3–11/yr)
  Sparse   — avg cadence > 120 days (<3/yr)
  Note: v1 uses average cadence proxy; v2 should use exact per-auction dates for true median.

PRIMARY TRIGGERS (days since last posted auction)
  Weekly: ≥ 14 days  |  Monthly: ≥ 60 days  |  Quarterly: ≥ 240 days  |  Sparse: ≥ 548 days

SECONDARY SIGNALS (applied in v1)
  GMV Decline:  Trailing 90d GMV dropped ≥ 40% vs prior 90d
  MRR Downgrade: T90 MRR < 80% of prior 90d MRR
  Payment Failure: At least one failed invoice in last 60 days

SEVERITY
  High   = Primary trigger + ≥1 secondary, OR ≥3 secondary without primary
  Medium = Primary trigger alone, OR ≥2 secondary
  Low    = Fewer signals

CHURNED CLASSIFICATION (v1)
  Marketplace MRR T90d = $0 AND prior 90d MRR > $0 → Soft Churn
  (Hard Churn via explicit Chargebee cancellation not yet implemented — Intercom + login activity needed for full soft-churn validation)

V1 LIMITATIONS
  - Intercom signals (CSAT, escalations, competitor mentions) not wired
  - Tier uses avg cadence proxy, not true median
  - Seasonal sellers not individually classified
  - Hard churn via Chargebee cancellation event not yet detected
  - Login/AF360 activity excluded per spec

MARKETPLACE PLAN CODES
  Filter: dim.charge_account.category = 'Marketplace'
  Confirmed against warehouse on ${AS_OF_ISO}.
\`;

// ---------------------------------------------------------------------------
// 7.  WRITE WORKBOOK
// ---------------------------------------------------------------------------
function toWS(data, opts = {}) {
  const ws = XLSX.utils.json_to_sheet(data);
  // Column widths
  const cols = data.length > 0 ? Object.keys(data[0]) : [];
  ws['!cols'] = cols.map(k => ({ wch: Math.max(k.length + 2, 14) }));
  ws['!autofilter'] = { ref: XLSX.utils.encode_range({ s:{r:0,c:0}, e:{r:data.length,c:cols.length-1} }) };
  return ws;
}

const wb = XLSX.utils.book_new();

// Tab 1 — Churn Risk
const wsRisk = toWS(riskRows.length ? riskRows : [{'No data': 'No sellers meeting risk criteria at this time.'}]);
XLSX.utils.book_append_sheet(wb, wsRisk, 'Churn Risk');

// Tab 2 — Churned Log
const wsChurn = toWS(churnedRows.length ? churnedRows : [{'No data': 'No churned sellers detected at this time.'}]);
XLSX.utils.book_append_sheet(wb, wsChurn, 'Churned Log');

// Tab 3 — Seller Reference
const wsRef = toWS(refRows);
XLSX.utils.book_append_sheet(wb, wsRef, 'Seller Reference');

// Tab 4 — Rules & Definitions
const wsRules = XLSX.utils.aoa_to_sheet([[RULES_TEXT]]);
wsRules['!cols'] = [{ wch: 110 }];
XLSX.utils.book_append_sheet(wb, wsRules, 'Rules & Definitions');

const outPath = path.join(__dirname, 'output', 'marketplace_churn_report.xlsx');
fs.mkdirSync(path.dirname(outPath), { recursive: true });
XLSX.writeFile(wb, outPath);
console.log(\`\\n✓ Written: \${outPath}\`);
console.log(\`  Churn Risk rows:  \${riskRows.length}\`);
console.log(\`  Churned Log rows: \${churnedRows.length}\`);
console.log(\`  Reference rows:   \${sellers.length}\`);
`;

const outFile = path.resolve(dir, '..', 'generate_churn_report.js');
fs.writeFileSync(outFile, out);
console.log(`Wrote ${outFile} (${out.length} bytes)`);
