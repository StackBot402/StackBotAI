#!/usr/bin/env node
/*
 * Monthly Commission Report builder for 402 Ventures / HiBid.
 *
 * Data flow (mirrors Sales Ops/commissions/chargebee-soldby-report):
 *   warehouse run_query (MCP)  ->  output/cache/<YYYY-MM>/  ->  this renderer
 *
 * The cache holds two columnar {columns, rows} datasets (classified in SQL,
 * see queries/):
 *   billings.json  one row per charge_item line for commissioned reps
 *   credits.json   one row per charge_credit line for the same reps
 * plus output/cache/accounts.json (dim.charge_account dump for the Map tab).
 *
 * Tier tags (Marketing / Existing / New / Legacy / Advertising) are NOT in the
 * warehouse — they live only in Chargebee's "Sold By" custom field. Drop a
 * Chargebee "Sold By" export (CSV or XLSX) in input/ and tags are joined by
 * customer id (then company). With no export, every customer is treated as
 * untagged and a warning is logged.
 *
 * Usage:
 *   node src/build_report.js                # latest cache month
 *   node src/build_report.js --month 2026-05
 */

const fs = require('fs');
const path = require('path');

const PROJECT_ROOT = path.resolve(__dirname, '..');
const CACHE_ROOT = path.join(PROJECT_ROOT, 'output', 'cache');
const INPUT_DIR = path.join(PROJECT_ROOT, 'input');
const OUTPUT_DIR = path.join(PROJECT_ROOT, 'output');
// Persists ACROSS months (unlike output/cache/<month>/) — the running set of
// bad-debt-flagged customer ids already accounted for, so a given account is
// only clawed back once, the month it's newly flagged. See loadBadDebtWriteoffs().
const BAD_DEBT_SEEN_FILE = path.join(OUTPUT_DIR, 'bad_debt_seen.json');
const cfg = require(path.join(PROJECT_ROOT, 'config.js'));

// ---- exceljs (reuse a shared install if not vendored here) ----------------
let ExcelJS;
const EXCELJS_CANDIDATES = [
  'exceljs',
  'c:/StackAI/Executive Agent/revenue/scripts/node_modules/exceljs',
  'c:/StackAI/Sales Ops/marketplace-churn-report/node_modules/exceljs',
];
for (const cand of EXCELJS_CANDIDATES) {
  try { ExcelJS = require(cand); break; } catch (_) { /* keep trying */ }
}
if (!ExcelJS) {
  console.error('exceljs not found. Install it here (npm i exceljs) or ensure a shared copy exists.');
  process.exit(1);
}

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------
function pickMonthDir() {
  const i = process.argv.indexOf('--month');
  if (i !== -1 && process.argv[i + 1]) {
    const dir = path.join(CACHE_ROOT, process.argv[i + 1]);
    if (!fs.existsSync(dir)) { console.error(`cache month not found: ${dir}`); process.exit(1); }
    return { dir, key: process.argv[i + 1] };
  }
  const subs = fs.readdirSync(CACHE_ROOT, { withFileTypes: true })
    .filter((d) => d.isDirectory() && /^\d{4}-\d{2}$/.test(d.name))
    .map((d) => d.name).sort();
  if (!subs.length) { console.error(`no <YYYY-MM> month folders under ${CACHE_ROOT}`); process.exit(1); }
  const key = subs[subs.length - 1];
  return { dir: path.join(CACHE_ROOT, key), key };
}

// Resolve a cache dataset: prefer the local copy; else copy from the persisted
// warehouse source path recorded in the manifest, then use the local copy.
function resolveDataset(cacheDir, localName, sourcePath) {
  const local = path.join(cacheDir, localName);
  if (fs.existsSync(local)) return local;
  if (sourcePath && fs.existsSync(sourcePath)) {
    fs.copyFileSync(sourcePath, local);
    console.log(`  cached ${localName} from ${sourcePath}`);
    return local;
  }
  console.error(`missing dataset ${localName} (no local copy and no source at ${sourcePath})`);
  process.exit(1);
}

function loadColumnar(file) {
  const blob = JSON.parse(fs.readFileSync(file, 'utf8'));
  const cols = blob.columns;
  return blob.rows.map((r) => {
    const o = {};
    cols.forEach((c, idx) => { o[c] = r[idx]; });
    return o;
  });
}

const cents = (c) => {
  const n = typeof c === 'number' ? c : parseInt(c, 10);
  return Number.isFinite(n) ? n / 100 : 0;
};

function ymdToDate(ymd) {
  if (ymd == null) return null;
  const s = String(ymd);
  if (s.length !== 8) return null;
  return new Date(Number(s.slice(0, 4)), Number(s.slice(4, 6)) - 1, Number(s.slice(6, 8)));
}
function daysBetween(a, b) { return (a - b) / 86400000; }
function fmtMDY(ymd) {
  const d = ymdToDate(ymd);
  if (!d) return '';
  return `${d.getMonth() + 1}/${d.getDate()}/${d.getFullYear()}`;
}

function parseSoldBy(raw) {
  if (!raw) return { canonical: '', tag: '', raw: '' };
  const parts = String(raw).split(/\s[-–]\s/); // " - " (and en-dash)
  const name = parts[0].trim();
  const tagRaw = parts.slice(1).join(' - ').trim().toLowerCase();
  const canonical = cfg.CANONICAL_BY_BARE[name.toLowerCase()] || name;
  const tag = cfg.TAG_TOKENS[tagRaw] || '';
  return { canonical, tag, raw: String(raw) };
}

// ---------------------------------------------------------------------------
// Tag export ingest (optional) — input/*.csv | *.xlsx with a "Sold By" column
// ---------------------------------------------------------------------------
function splitCsvLine(line) {
  const out = []; let cur = ''; let q = false;
  for (let i = 0; i < line.length; i++) {
    const ch = line[i];
    if (q) {
      if (ch === '"' && line[i + 1] === '"') { cur += '"'; i++; }
      else if (ch === '"') q = false;
      else cur += ch;
    } else if (ch === '"') q = true;
    else if (ch === ',') { out.push(cur); cur = ''; }
    else cur += ch;
  }
  out.push(cur);
  return out;
}

function findCol(headers, re, excludeIdx) {
  for (let i = 0; i < headers.length; i++) {
    if (i === excludeIdx) continue;
    if (re.test(String(headers[i] || '').trim())) return i;
  }
  return -1;
}

// Categories that get redirected to the Advertising Sold By rep when the
// export sets one (and it differs from the account's Sold By rep). Fixed Ads
// ONLY — Featured Auctions always stay with the Sold By rep even when a
// distinct Advertising Sold By rep is set.
const ADVERTISING_SPLIT_CATEGORIES = new Set(['Fixed Ads']);

async function readTable(file) {
  if (/\.xlsx$/i.test(file)) {
    const wb = new ExcelJS.Workbook();
    await wb.xlsx.readFile(file);
    const ws = wb.worksheets[0];
    const rows = [];
    ws.eachRow((row) => rows.push(row.values.slice(1).map((v) => (v == null ? '' : (v.text != null ? v.text : v)))));
    return { headers: rows[0] || [], dataRows: rows.slice(1) };
  }
  const lines = fs.readFileSync(file, 'utf8').split(/\r?\n/).filter((l) => l.length);
  return { headers: splitCsvLine(lines[0]), dataRows: lines.slice(1).map(splitCsvLine) };
}

function parseMoney(v) {
  if (v == null) return 0;
  const n = parseFloat(String(v).replace(/[^0-9.\-]/g, ''));
  return Number.isFinite(n) ? n : 0;
}

function parseDateToYmd(v) {
  if (v == null || v === '') return null;
  const s = String(v).trim();
  if (/^\d{8}$/.test(s)) return parseInt(s, 10);
  const d = new Date(s);
  if (Number.isNaN(d.getTime())) return null;
  return d.getFullYear() * 10000 + (d.getMonth() + 1) * 100 + d.getDate();
}

// Map a promo-credit's product/category text to our commission categories.
function mapPromoCategory(text) {
  const t = String(text || '').toLowerCase();
  if (/gmv|gross merchandise/.test(t)) return { category: 'Marketplace', isGmv: true };
  if (/bidder|setup|listing|marketplace|hibid|cc auth/.test(t)) return { category: 'Marketplace', isGmv: false };
  if (/software|auction ?flex|afx|af360|gavel/.test(t)) return { category: 'Software', isGmv: false };
  if (/featured/.test(t)) return { category: 'Featured Ads', isGmv: false };
  if (/\bad\b|advertis|banner|email|spotlight|notification|social|package/.test(t)) return { category: 'Fixed Ads', isGmv: false };
  return { category: 'Uncategorized', isGmv: false };
}

async function loadTagExport() {
  const result = { byCustomer: {}, byCompany: {}, file: null, count: 0, advCount: 0, mismatches: [] };
  if (!fs.existsSync(INPUT_DIR)) return result;
  // Sold By export = newest input file that is NOT a promo-credit file.
  const files = fs.readdirSync(INPUT_DIR).filter((f) => /\.(csv|xlsx)$/i.test(f) && !f.startsWith('~') && !/promo/i.test(f));
  if (!files.length) return result;
  const file = path.join(INPUT_DIR, files.sort().reverse()[0]); // newest by name
  result.file = file;

  const { headers, dataRows } = await readTable(file);

  // "Advertising Sold By" is matched first (and excluded from the plain "Sold
  // By" match, since "Sold By" is a substring of it) — an optional second
  // Chargebee custom field used to split ad commissions to a different rep.
  const advSoldByIdx = findCol(headers, /advertis(?:ing)?[\s._-]*sold[\s._-]*by/i);
  const soldByIdx = findCol(headers, /sold.?by/i, advSoldByIdx);
  const idIdx = findCol(headers, /customer.*id|chargebee.*id|^cb.?id$|^id$/i);
  const companyIdx = findCol(headers, /company|customer name|account name|^name$|display/i);
  if (soldByIdx === -1) {
    console.log(`  tag export ${path.basename(file)} has no "Sold By" column — ignoring.`);
    result.file = null;
    return result;
  }
  const advAccounts = new Set();
  for (const r of dataRows) {
    const parsed = parseSoldBy(r[soldByIdx]);
    const advParsed = advSoldByIdx !== -1 ? parseSoldBy(r[advSoldByIdx]) : { canonical: '', tag: '', raw: '' };
    // Keep the row even if Sold By is blank, as long as Advertising Sold By is
    // set — otherwise a blank Sold By silently drops the advertising split too
    // (the export is line-item level, so this is common: some accounts have no
    // Sold By value on any line but do carry an Advertising Sold By).
    if (!parsed.raw && !advParsed.raw) continue;
    const entry = { primary: parsed, advertising: advParsed.raw ? advParsed : null };
    const key = idIdx !== -1 && r[idIdx] ? `id:${String(r[idIdx]).trim()}`
      : companyIdx !== -1 && r[companyIdx] ? `co:${String(r[companyIdx]).trim().toLowerCase()}` : null;
    if (entry.advertising && key) advAccounts.add(key);
    if (idIdx !== -1 && r[idIdx]) result.byCustomer[String(r[idIdx]).trim()] = entry;
    if (companyIdx !== -1 && r[companyIdx]) result.byCompany[String(r[companyIdx]).trim().toLowerCase()] = entry;
    result.count++;
  }
  result.advCount = advAccounts.size;
  return result;
}

function entryForCustomer(tagExport, customerId, company) {
  if (customerId && tagExport.byCustomer[String(customerId)]) return tagExport.byCustomer[String(customerId)];
  if (company && tagExport.byCompany[String(company).trim().toLowerCase()]) {
    return tagExport.byCompany[String(company).trim().toLowerCase()];
  }
  return null;
}

function tagForCustomer(tagExport, customerId, company) {
  const e = entryForCustomer(tagExport, customerId, company);
  return e ? e.primary : null;
}

function advTagForCustomer(tagExport, customerId, company) {
  const e = entryForCustomer(tagExport, customerId, company);
  return e && e.advertising ? e.advertising : null;
}

// Resolve rep + tag for a customer row. The Chargebee export is authoritative
// (it carries the tier suffix); the warehouse soldby_rep is only a fallback for
// customers the export has no non-blank entry for.
function attribute(tagExport, customerId, company, warehouseRep) {
  const t = tagExport ? tagForCustomer(tagExport, customerId, company) : null;
  if (t && t.canonical) return { rep: t.canonical, tag: t.tag, source: 'export' };
  const wh = cfg.CANONICAL_BY_BARE[String(warehouseRep || '').toLowerCase()];
  if (wh) return { rep: wh, tag: '', source: 'warehouse' };
  return { rep: null, tag: '', source: 'none' };
}

// Split-commission attribution: an account can carry a Chargebee "Advertising
// Sold By" rep distinct from its "Sold By" rep. When set (and different from
// the Sold By rep), Fixed Ads billing & clawback lines for that account go to
// the Advertising Sold By rep instead of the Sold By rep; the Sold By rep
// keeps everything else — Software/Marketplace (standard 12-month AE
// commission) AND Featured Ads, which never splits. Returns the normal
// `attribute()` result for non-Fixed-Ads categories, or when no distinct
// advertising rep is set.
function attributeWithSplit(tagExport, customerId, company, warehouseRep, category) {
  const primary = attribute(tagExport, customerId, company, warehouseRep);
  if (ADVERTISING_SPLIT_CATEGORIES.has(category)) {
    const advT = tagExport ? advTagForCustomer(tagExport, customerId, company) : null;
    if (advT && advT.canonical && advT.canonical !== primary.rep) {
      return { rep: advT.canonical, tag: advT.tag, source: 'export-advertising' };
    }
  }
  return primary;
}

// Promotional credits — sourced from a Chargebee export in input/ whose filename
// contains "promo". These aren't in the warehouse credit-note table, so they are
// ingested here and normalised into the same credit pipeline (clawed back at the
// rep's category rate). Expected columns (fuzzy-matched, case-insensitive):
//   customer id (Customer Id / Chargebee Id / Id), amount (Amount / Promotional
//   Credit / Credit), and optionally company, date applied, and a product/
//   category column. Amount is treated as a positive promo-credit applied.
async function loadPromoCredits() {
  const result = { rows: [], file: null };
  if (!fs.existsSync(INPUT_DIR)) return result;
  const files = fs.readdirSync(INPUT_DIR).filter((f) => /\.(csv|xlsx)$/i.test(f) && /promo/i.test(f) && !f.startsWith('~'));
  if (!files.length) return result;
  const file = path.join(INPUT_DIR, files.sort().reverse()[0]);
  result.file = file;
  const { headers, dataRows } = await readTable(file);
  const idIdx = findCol(headers, /customer.*id|chargebee.*id|^cb.?id$|^id$/i);
  const companyIdx = findCol(headers, /company|customer name|account name|^name$/i);
  const amtIdx = findCol(headers, /promotional credit|promo.*credit|credit.*amount|amount|credit/i);
  const dateIdx = findCol(headers, /date|applied/i);
  const catIdx = findCol(headers, /category|product|plan|type|description|reason/i);
  if (amtIdx === -1) { console.log(`  promo file ${path.basename(file)} has no amount column — ignoring.`); result.file = null; return result; }
  for (const r of dataRows) {
    const amount = Math.abs(parseMoney(r[amtIdx]));
    if (!amount) continue;
    result.rows.push({
      customer_id: idIdx !== -1 ? String(r[idIdx]).trim() : '',
      company: companyIdx !== -1 ? String(r[companyIdx]).trim() : '',
      amount,
      date: dateIdx !== -1 ? parseDateToYmd(r[dateIdx]) : null,
      category: catIdx !== -1 ? String(r[catIdx]).trim() : '',
    });
  }
  return result;
}

// ---------------------------------------------------------------------------
// Build per-customer aggregates from billing lines
// ---------------------------------------------------------------------------
function aggregateCustomers(planLines) {
  const byCust = new Map();
  for (const ln of planLines) {
    const net = cents(ln.net_cents);
    // Keyed by customer+rep, not customer alone: a split account (Advertising
    // Sold By rep differs from Sold By rep) produces two aggregate rows for
    // the same customer_id, one per rep, each earning only its own lines'
    // categories — see attributeWithSplit().
    const key = `${ln.customer_id}::${ln._rep}`;
    if (!byCust.has(key)) {
      byCust.set(key, {
        customer_id: ln.customer_id,
        company: ln.company || '',
        rep: ln._rep,
        tag: ln._tag || '',
        tagSource: ln._tagSource,
        custCreatedDt: ln.cust_created_dt,
        minInvoiceDt: ln.invoice_dt,
        billed: { software: 0, marketplace: 0, fixedAds: 0, featuredAds: 0, other: 0, hardware: 0 },
        swEligible: 0, swIneligible: 0, mktEligible: 0, mktIneligible: 0,
        gmv: 0, hasSwMkt: false, hasEligibleSwMkt: false, hasIneligibleSwMkt: false,
      });
    }
    const c = byCust.get(key);
    if (ln.invoice_dt < c.minInvoiceDt) c.minInvoiceDt = ln.invoice_dt;

    // eligibility (Software/Marketplace only; AE rule). null signup => eligible.
    let eligible = true;
    const inv = ymdToDate(ln.invoice_dt);
    const cre = ymdToDate(ln.cust_created_dt);
    if (inv && cre) eligible = daysBetween(inv, cre) <= cfg.ELIGIBILITY_DAYS;

    switch (ln.category) {
      case 'Software':
        c.billed.software += net; c.hasSwMkt = true;
        if (eligible) { c.swEligible += net; c.hasEligibleSwMkt = true; }
        else { c.swIneligible += net; c.hasIneligibleSwMkt = true; }
        break;
      case 'Marketplace':
        c.billed.marketplace += net; c.hasSwMkt = true;
        if (ln.is_gmv) c.gmv += net;
        if (eligible) { c.mktEligible += net; c.hasEligibleSwMkt = true; }
        else { c.mktIneligible += net; c.hasIneligibleSwMkt = true; }
        break;
      case 'Fixed Ads': c.billed.fixedAds += net; break;
      case 'Featured Ads': c.billed.featuredAds += net; break;
      case 'Other-Hardware': c.billed.hardware += net; break;
      default: c.billed.other += net;
    }
  }
  return { customers: [...byCust.values()] };
}

// ---------------------------------------------------------------------------
// Commission engine — per customer, by role + tag
// ---------------------------------------------------------------------------
function customerCommission(c) {
  const role = cfg.REP_ROLE[c.rep];
  const R = cfg.RATES;
  const comm = { software: 0, marketplace: 0, fixedAds: 0, featuredAds: 0 };

  if (role === 'AE') {
    if (c.tag === 'Marketing') {
      comm.fixedAds = R.aeMarketing.fixedAds * c.billed.fixedAds;
    } else { // none or Legacy
      comm.software = R.ae.software * c.swEligible;
      comm.marketplace = R.ae.marketplace * c.mktEligible;
      comm.fixedAds = R.ae.fixedAds * c.billed.fixedAds;
      comm.featuredAds = R.ae.featuredAds * c.billed.featuredAds;
    }
  } else if (role === 'ENTERPRISE') { // Mark Beacom
    if (c.tag === 'New') {
      comm.marketplace = R.beacomNew.gmv * c.gmv;
      comm.featuredAds = R.beacomNew.featuredAds * c.billed.featuredAds;
      comm.fixedAds = R.beacomNew.fixedAds * c.billed.fixedAds;
      comm.software = R.beacomNew.software * c.billed.software;
    } else if (c.tag === 'Marketing' || c.tag === 'Advertising') {
      comm.fixedAds = R.beacomAdvertising.fixedAds * c.billed.fixedAds;
    } else { // Existing or untagged
      comm.marketplace = R.beacomExisting.gmv * c.gmv;
    }
  } else if (role === 'ADV') { // Ben Taylor
    comm.fixedAds = R.taylor.fixedAds * c.billed.fixedAds;
    comm.featuredAds = R.taylor.featuredAdsMonthly * c.billed.featuredAds; // 0 monthly
    if (c.tag === 'New') comm.marketplace = R.taylor.gmvNewCustomer * c.gmv;
  }
  comm.advertising = comm.fixedAds + comm.featuredAds;
  comm.smaTotal = comm.software + comm.marketplace + comm.advertising;
  return comm;
}

// Commission rate a rep earns on a single line/credit of `category`, given role,
// tag, AE 12-month eligibility, and whether a marketplace amount is GMV. This is
// the rate basis for BOTH commission and clawback (clawback reverses earned
// commission), so it MUST mirror the rates used in customerCommission above.
function categoryRate(role, tag, category, opts) {
  const { eligible = true, isGmv = false } = opts || {};
  const R = cfg.RATES;
  if (role === 'AE') {
    if (tag === 'Marketing') return category === 'Fixed Ads' ? R.aeMarketing.fixedAds : 0;
    switch (category) {
      case 'Software': return eligible ? R.ae.software : 0;
      case 'Marketplace': return eligible ? R.ae.marketplace : 0;
      case 'Fixed Ads': return R.ae.fixedAds;
      case 'Featured Ads': return R.ae.featuredAds;
      default: return 0;
    }
  }
  if (role === 'ENTERPRISE') { // Mark Beacom
    if (tag === 'New') {
      switch (category) {
        case 'Marketplace': return isGmv ? R.beacomNew.gmv : 0;
        case 'Featured Ads': return R.beacomNew.featuredAds;
        case 'Fixed Ads': return R.beacomNew.fixedAds;
        case 'Software': return R.beacomNew.software;
        default: return 0;
      }
    }
    if (tag === 'Marketing' || tag === 'Advertising') return category === 'Fixed Ads' ? R.beacomAdvertising.fixedAds : 0;
    return category === 'Marketplace' && isGmv ? R.beacomExisting.gmv : 0; // Existing / untagged
  }
  if (role === 'ADV') { // Ben Taylor
    if (category === 'Fixed Ads') return R.taylor.fixedAds;
    if (category === 'Featured Ads') return R.taylor.featuredAdsMonthly;
    if (category === 'Marketplace' && tag === 'New' && isGmv) return R.taylor.gmvNewCustomer;
    return 0;
  }
  return 0;
}

// Classify a credit/reversal into a commission category from its warehouse
// description. Covers refunds, GMV corrections, downtime credits, subscription
// changes, ad/discount credits, and tax/payment credits (no commission). Tunable
// here without re-pulling the data. Returns { category, isGmv }.
function classifyCredit(desc) {
  const d = String(desc || '').toLowerCase();
  if (/gross merchandise refund|gmv correction|credit gmv|\bgmv\b/.test(d)) return { category: 'Marketplace', isGmv: true };
  if (/bidder credit|insertion fee|setup fee|listing fee|cc auth|re-list|premium fee/.test(d)) return { category: 'Marketplace', isGmv: false };
  if (/creditnote subscription|subscription change|subscription cancellation|af ?360|afx|auction ?flex|gavel|users credit/.test(d)) return { category: 'Software', isGmv: false };
  if (/featured/.test(d)) return { category: 'Featured Ads', isGmv: false };
  if (cfg.FIXED_ADS_DESC_RE.test(d)) return { category: 'Fixed Ads', isGmv: false }; // named ad packages (e.g. Onboarding Success Package)
  if (/ad package|banner|spotlight|advertis|newsletter|social media|browser notification/.test(d)) return { category: 'Fixed Ads', isGmv: false };
  if (/atx discount|payment discount|tax credit/.test(d)) return { category: 'Other', isGmv: false }; // not commissionable
  return { category: 'Uncategorized', isGmv: false };
}

// Promo/manual credits carry their category from the export mapping; warehouse
// credit notes are classified from their description. Shared by the split
// attribution decision (main()) and creditClawbackDetail so both agree on
// which category a credit belongs to.
function creditCategoryInfo(cr) {
  return (cr._promo || cr._manual || cr._badDebt) ? { category: cr.category, isGmv: !!cr.is_gmv } : classifyCredit(cr.description);
}

// ---------------------------------------------------------------------------
// Bad debt write-offs — Chargebee's "bad debt" checkbox (dim.charge_customer.
// bad_debt_flag), synced to the warehouse. When an account is newly flagged,
// claw back commission on that account's UNPAID invoices only (status
// not_paid/payment_due), at each rep's normal category rate — same rate they
// were originally paid, so it reverses exactly what was paid. Decision
// (2026-08-01): going-forward only — the 266 already-flagged accounts at
// rollout are baselined with NO retroactive clawback; only accounts flagged
// AFTER rollout trigger a write-off. bad_debt_seen.json (project-level,
// outside output/cache/<month>/) tracks which customer ids have already been
// accounted for so each account is only clawed back once, the month it's
// newly detected.
function loadBadDebtWriteoffs(manifest, cacheDir) {
  const result = { rows: [], newIds: [], baselineEstablished: false, flaggedCount: 0 };
  const flaggedIds = manifest.badDebtFlaggedCustomerIds || null;
  if (!flaggedIds) return result; // not wired for this month — no-op
  result.flaggedCount = flaggedIds.length;

  const seenExists = fs.existsSync(BAD_DEBT_SEEN_FILE);
  const seen = new Set(seenExists ? JSON.parse(fs.readFileSync(BAD_DEBT_SEEN_FILE, 'utf8')) : []);

  if (!seenExists) {
    fs.writeFileSync(BAD_DEBT_SEEN_FILE, JSON.stringify([...flaggedIds].sort(), null, 2));
    result.baselineEstablished = true;
    return result;
  }

  const newIds = flaggedIds.filter((id) => !seen.has(String(id)));
  result.newIds = newIds;

  if (newIds.length) {
    const local = path.join(cacheDir, 'bad_debt.json');
    // Self-heal a stale/superseded cache: if it doesn't byte-for-byte match the
    // current manifest.badDebtSource, refresh from source rather than trust it.
    if (fs.existsSync(local) && manifest.badDebtSource && fs.existsSync(manifest.badDebtSource)
        && fs.readFileSync(local, 'utf8') !== fs.readFileSync(manifest.badDebtSource, 'utf8')) {
      console.log('  bad_debt.json cache does not match manifest.badDebtSource — refreshing from source.');
      fs.unlinkSync(local);
    }
    if (!fs.existsSync(local)) {
      if (!manifest.badDebtSource || !fs.existsSync(manifest.badDebtSource)) {
        console.log(`  WARNING: ${newIds.length} newly-flagged bad-debt account(s) but no badDebtSource to pull unpaid invoice lines from — skipped this run.`);
        newIds.length = 0;
      } else {
        fs.copyFileSync(manifest.badDebtSource, local);
        console.log(`  cached bad_debt.json from ${manifest.badDebtSource}`);
      }
    }
    if (fs.existsSync(local)) {
      const allLines = loadColumnar(local);
      const newIdSet = new Set(newIds.map(String));
      result.rows = allLines.filter((r) => newIdSet.has(String(r.customer_id)));
    }
  }

  // Grow the baseline to everyone currently flagged, whether or not they had
  // unpaid invoices this run, so they never re-trigger a write-off later.
  const updated = new Set([...seen, ...flaggedIds.map(String)]);
  fs.writeFileSync(BAD_DEBT_SEEN_FILE, JSON.stringify([...updated].sort(), null, 2));

  return result;
}

// Clawback for one credit line (already attributed: cr._rep, cr._tag). Returns
// { category, rate, clawback } where clawback is negative. Only categories the
// rep earns commission on (at their rate) are clawed; uncategorized credits use
// cfg.UNCATEGORIZED_CREDIT_CATEGORY. 'None' there => never claw uncategorized.
function creditClawbackDetail(cr) {
  const role = cfg.REP_ROLE[cr._rep];
  const cl = creditCategoryInfo(cr);
  const rawCat = cl.category;
  const cat = rawCat === 'Uncategorized' ? cfg.UNCATEGORIZED_CREDIT_CATEGORY : rawCat;
  if (!role || cat === 'None' || cat === 'Other') {
    return { category: rawCat, isGmv: cl.isGmv, assumed: rawCat === 'Uncategorized', rate: 0, clawback: 0 };
  }
  let eligible = true;
  const cd = ymdToDate(cr.created_dt);
  const cc2 = ymdToDate(cr.cust_created_dt);
  if (cd && cc2) eligible = daysBetween(cd, cc2) <= cfg.ELIGIBILITY_DAYS;
  const rate = categoryRate(role, cr._tag || '', cat, { eligible, isGmv: cl.isGmv });
  return { category: rawCat, isGmv: cl.isGmv, assumed: rawCat === 'Uncategorized', rate, clawback: -rate * Math.abs(cents(cr.amount_cents)) };
}

function buildRepRollup(customers, credits) {
  const reps = new Map();
  const ensure = (name) => {
    if (!reps.has(name)) reps.set(name, {
      rep: name, role: cfg.REP_ROLE[name],
      software: 0, marketplace: 0, advertising: 0, fixedAds: 0, featuredAds: 0,
      bonus: 0, clawback: 0, featuredBillings: 0,
    });
    return reps.get(name);
  };
  cfg.SUMMARY_REP_ORDER.forEach(ensure);

  for (const c of customers) {
    const r = ensure(c.rep);
    const comm = customerCommission(c);
    c._comm = comm; // stash for detail tabs
    r.software += comm.software;
    r.marketplace += comm.marketplace;
    r.advertising += comm.advertising;
    r.fixedAds += comm.fixedAds;
    r.featuredAds += comm.featuredAds;
    r.featuredBillings += c.billed.featuredAds;
  }

  // Manual bonuses
  const MI = cfg.MANUAL_INPUTS; const BR = cfg.BONUS_RATES;
  if (reps.has('Mark Beacom')) {
    reps.get('Mark Beacom').bonus =
      MI.beacom_enterprise_new_accounts * BR.beacom_enterprise_new +
      MI.beacom_nonenterprise_new_accounts * BR.beacom_nonenterprise_new +
      MI.beacom_transaction_volume_bonus;
  }
  if (reps.has('Ben Taylor')) {
    reps.get('Ben Taylor').bonus = MI.taylor_global_payments_accounts * BR.taylor_global_payments;
  }

  // Clawbacks — category & rate aware (reverses earned commission only)
  for (const cr of credits) {
    if (!cr._rep || !reps.has(cr._rep)) continue;
    reps.get(cr._rep).clawback += creditClawbackDetail(cr).clawback;
  }

  for (const r of reps.values()) {
    r.smaTotal = r.software + r.marketplace + r.advertising;
    r.totalPayout = r.smaTotal + r.clawback + r.bonus;
  }
  return reps;
}

// ---------------------------------------------------------------------------
// Rendering
// ---------------------------------------------------------------------------
const HEADER_FILL = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF1F4E78' } };
const HEADER_FONT = { bold: true, color: { argb: 'FFFFFFFF' } };
const TOTAL_FILL = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFFFF2CC' } };
const BLUE_FONT = { color: { argb: 'FF0000FF' } };
const CUR = '$#,##0.00;($#,##0.00)';

function styleHeaderRow(ws, rowIdx, nCols) {
  const row = ws.getRow(rowIdx);
  for (let c = 1; c <= nCols; c++) {
    const cell = row.getCell(c);
    cell.fill = HEADER_FILL; cell.font = HEADER_FONT;
    cell.alignment = { horizontal: 'center', vertical: 'middle' };
  }
}
function autosize(ws, maxWidth = 48) {
  ws.columns.forEach((col) => {
    let longest = 10;
    col.eachCell({ includeEmpty: false }, (cell) => {
      const v = cell.value == null ? '' : (cell.value.richText ? cell.value.richText.map((t) => t.text).join('') : String(cell.value));
      if (v.length > longest) longest = v.length;
    });
    col.width = Math.min(longest + 2, maxWidth);
  });
}

function buildSummaryTab(wb, reps, info) {
  const ws = wb.addWorksheet('Rep Payout Summary');
  ws.addRow([`Monthly Commission Report — ${info.monthLabel}`]);
  ws.getCell('A1').font = { bold: true, size: 14 };
  ws.addRow([`Date of Analysis`, info.dateOfAnalysis]);
  ws.addRow([`Payout Fridays this cycle (commission ÷ this # = weekly)`, info.payoutWeeks]);
  ws.addRow([`Weekly base`, 'varies by rep — see Weekly Base Pay tab']);
  ws.addRow([`Tags source`, info.tagSource]);
  ws.addRow([]);
  const headerRowIdx = ws.rowCount + 1;
  const headers = ['Sales Rep', 'Software', 'Marketplace', 'Advertising', 'Total S+M+A',
    'Clawback', 'Bonus', 'Total Payout (Commission)',
    'Weekly Commission', 'Weekly Base', 'Weekly Total (incl. Base)'];
  ws.addRow(headers);
  styleHeaderRow(ws, headerRowIdx, headers.length);

  const W = info.payoutWeeks || 1;
  const tot = { software: 0, marketplace: 0, advertising: 0, smaTotal: 0, clawback: 0, bonus: 0, totalPayout: 0, weeklyComm: 0, weeklyBase: 0, weeklyTotal: 0 };
  const moneyCols = [2, 3, 4, 5, 6, 7, 8, 9, 10, 11];

  const writeRep = (r) => {
    const weeklyComm = r.totalPayout / W;
    const weeklyBase = cfg.WEEKLY_BASE[r.rep] || 0;
    const floor = (info.guarantee[r.rep] && info.guarantee[r.rep].amount) || 0;
    const weeklyTotal = Math.max(weeklyComm + weeklyBase, floor); // honor min-total guarantee
    const label = floor ? `${r.rep}  (min $${floor.toFixed(2)}/wk gtee)` : r.rep;
    const row = ws.addRow([label, r.software, r.marketplace, r.advertising, r.smaTotal, r.clawback, r.bonus, r.totalPayout, weeklyComm, weeklyBase, weeklyTotal]);
    row.getCell(1).font = BLUE_FONT;
    moneyCols.forEach((ci) => { row.getCell(ci).numFmt = CUR; });
    tot.software += r.software; tot.marketplace += r.marketplace; tot.advertising += r.advertising;
    tot.smaTotal += r.smaTotal; tot.clawback += r.clawback; tot.bonus += r.bonus; tot.totalPayout += r.totalPayout;
    tot.weeklyComm += weeklyComm; tot.weeklyBase += weeklyBase; tot.weeklyTotal += weeklyTotal;
  };
  cfg.SUMMARY_REP_ORDER.forEach((name) => writeRep(reps.get(name)));

  // 2 blank New Rep rows
  ws.addRow(['New Rep']).getCell(1).font = BLUE_FONT;
  ws.addRow(['New Rep']).getCell(1).font = BLUE_FONT;

  const totalRow = ws.addRow(['Total', tot.software, tot.marketplace, tot.advertising, tot.smaTotal, tot.clawback, tot.bonus, tot.totalPayout, tot.weeklyComm, tot.weeklyBase, tot.weeklyTotal]);
  totalRow.eachCell((cell, ci) => { cell.font = { bold: true }; cell.fill = TOTAL_FILL; if (moneyCols.includes(ci)) cell.numFmt = CUR; });

  // Check row — independent recompute from per-customer commissions + credits
  const chk = info.check;
  const checkRow = ws.addRow(['Check (detail − summary)', chk.software, chk.marketplace, chk.advertising, chk.smaTotal, chk.clawback, 0, chk.totalPayout, '', '', '']);
  checkRow.eachCell((cell, ci) => { if (moneyCols.includes(ci) && typeof cell.value === 'number') cell.numFmt = CUR; });
  ws.addRow([chk.ok ? 'Check OK — detail ties to summary' : 'CHECK FAILED — investigate detail vs summary']).getCell(1).font = { bold: true, color: { argb: chk.ok ? 'FF008000' : 'FFFF0000' } };

  // Minimum-guarantee notes (show base+commission vs floor and any weekly top-up)
  const guaranteeReps = Object.keys(info.guarantee);
  if (guaranteeReps.length) {
    ws.addRow([]);
    for (const rep of guaranteeReps) {
      const g = info.guarantee[rep];
      const r = reps.get(rep);
      const raw = (r ? r.totalPayout / W : 0) + (cfg.WEEKLY_BASE[rep] || 0);
      const topUp = Math.max(0, g.amount - raw);
      const note = `Guarantee — ${rep}: $${g.amount.toFixed(2)}/wk minimum total (base + commission) through ${fmtMDY(g.through)}. `
        + `This cycle base+commission = $${raw.toFixed(2)}/wk → weekly top-up $${topUp.toFixed(2)} (×${W} = $${(topUp * W).toFixed(2)} this cycle).`;
      ws.addRow([note]).getCell(1).font = { italic: true, color: { argb: topUp > 0 ? 'FFC00000' : 'FF555555' } };
    }
  }

  autosize(ws);
  ws.getColumn(1).width = 40;
  ws.views = [{ state: 'frozen', ySplit: headerRowIdx }];
  return tot;
}

function buildBaseTab(wb) {
  const ws = wb.addWorksheet('Weekly Base Pay');
  const headers = ['Sales Rep', 'Weekly Base', 'Annual (Weekly × 52)', 'Min Weekly Total Guarantee', 'Guarantee Through'];
  ws.addRow(headers);
  styleHeaderRow(ws, 1, headers.length);
  cfg.SUMMARY_REP_ORDER.forEach((name) => {
    const weekly = cfg.WEEKLY_BASE[name] || 0;
    const g = cfg.WEEKLY_MIN_GUARANTEE[name];
    const row = ws.addRow([name, weekly, weekly * cfg.WEEKS_PER_YEAR, g ? g.amount : '', g ? fmtMDY(g.through) : '']);
    row.getCell(1).font = BLUE_FONT;
    row.getCell(2).numFmt = CUR; row.getCell(3).numFmt = CUR;
    if (g) row.getCell(4).numFmt = CUR;
  });
  autosize(ws);
  return ws;
}

function buildClawbackTab(wb, credits, monthLabel) {
  const ws = wb.addWorksheet('Clawback');
  const headers = ['Month', 'Rep Name', 'Customer ID', 'Company', 'Credit Description',
    'Category', 'Comm. Rate', 'Billings Amt', 'Clawback Amt', 'Rationale'];
  ws.addRow(headers);
  styleHeaderRow(ws, 1, headers.length);
  const rows = [...credits]
    .filter((cr) => cr._rep)
    .sort((a, b) => (a._rep < b._rep ? -1 : a._rep > b._rep ? 1 : 0));
  for (const cr of rows) {
    const billed = Math.abs(cents(cr.amount_cents));
    const d = creditClawbackDetail(cr);
    const catLabel = d.assumed ? `Uncategorized → ${cfg.UNCATEGORIZED_CREDIT_CATEGORY} (assumed)` : d.category;
    const rationale = d.rate > 0
      ? (cr._badDebt ? 'Bad Debt Write-off (unpaid invoice, newly flagged)' : 'Credits/Reversals')
      : `No clawback — rep earns 0% on ${d.category}${cr._tag ? ` (${cr._tag})` : ''}`;
    const row = ws.addRow([fmtMDY(cr.created_dt), cr._rep, cr.customer_id, cr.company || '',
      cr.description || '', catLabel, d.rate, billed, d.clawback, rationale]);
    row.getCell(2).font = BLUE_FONT;
    row.getCell(7).numFmt = '0.00%';
    row.getCell(8).numFmt = CUR; row.getCell(9).numFmt = CUR;
  }
  autosize(ws);
  ws.views = [{ state: 'frozen', ySplit: 1 }];
  ws.autoFilter = { from: { row: 1, column: 1 }, to: { row: 1, column: headers.length } };
  return ws;
}

function buildSoMktTab(wb, customers) {
  const ws = wb.addWorksheet('So + Mkt Payout');
  const headers = ['Customer ID', 'Company', 'Initial Date', 'Rep', 'Payout Status',
    'Software Billings', 'Marketplace Billings', 'Total Billings',
    'Software Commission', 'Marketplace Commission', 'Total Commission', 'Rep Lookup'];
  ws.addRow(headers);
  styleHeaderRow(ws, 1, headers.length);
  const rows = customers.filter((c) => c.hasSwMkt)
    .sort((a, b) => (b._comm.software + b._comm.marketplace) - (a._comm.software + a._comm.marketplace));
  for (const c of rows) {
    const isAE = c.rep && cfg.REP_ROLE[c.rep] === 'AE';
    const status = (isAE && c.hasIneligibleSwMkt && !c.hasEligibleSwMkt) ? '--' : '';
    const swBilled = c.billed.software, mktBilled = c.billed.marketplace;
    const swComm = c._comm.software, mktComm = c._comm.marketplace;
    const row = ws.addRow([
      c.customer_id, c.company, fmtMDY(c.custCreatedDt), c.rep, status,
      swBilled, mktBilled, swBilled + mktBilled,
      swComm, mktComm, swComm + mktComm, c.rep,
    ]);
    row.getCell(4).font = BLUE_FONT;
    [6, 7, 8, 9, 10, 11].forEach((ci) => { row.getCell(ci).numFmt = CUR; });
  }
  autosize(ws);
  ws.views = [{ state: 'frozen', ySplit: 1 }];
  ws.autoFilter = { from: { row: 1, column: 1 }, to: { row: 1, column: headers.length } };
  ws.properties.tabColor = { argb: 'FFFF0000' };
  return ws;
}

function buildSourceTab(wb, name, lines, onlyEligibleSwMkt) {
  const ws = wb.addWorksheet(name);
  const headers = ['Invoice', 'Customer ID', 'Company', 'Rep', 'Description', 'Amount',
    'Invoice Date', 'Discount', 'Net Amount', 'Product Lookup', 'Rep Lookup', 'Commissionable'];
  ws.addRow(headers);
  styleHeaderRow(ws, 1, headers.length);
  for (const ln of lines) {
    if (onlyEligibleSwMkt) {
      if (ln.category !== 'Software' && ln.category !== 'Marketplace') continue;
      const inv = ymdToDate(ln.invoice_dt), cre = ymdToDate(ln.cust_created_dt);
      const eligible = !(inv && cre) || daysBetween(inv, cre) <= cfg.ELIGIBILITY_DAYS;
      if (!eligible) continue;
    }
    const repLookup = ln._rep ? (ln._tag ? `${ln._rep} - ${ln._tag}` : ln._rep) : (ln.rep || '');
    const commissionable = !cfg.NON_COMMISSION_CATEGORIES.has(ln.category);
    const row = ws.addRow([
      ln.invoice_id, ln.customer_id, ln.company || '', ln.rep, ln.description,
      cents(ln.total_cents), fmtMDY(ln.invoice_dt), cents(ln.discount_cents), cents(ln.net_cents),
      cfg.CATEGORY_LABELS[ln.category] || ln.category, repLookup, commissionable ? 'Y' : 'N',
    ]);
    row.getCell(4).font = BLUE_FONT;
    [6, 8, 9].forEach((ci) => { row.getCell(ci).numFmt = CUR; });
  }
  autosize(ws);
  ws.views = [{ state: 'frozen', ySplit: 1 }];
  ws.autoFilter = { from: { row: 1, column: 1 }, to: { row: 1, column: headers.length } };
  ws.properties.tabColor = { argb: 'FFFF0000' };
  return ws;
}

function classifyAccount(acc) {
  // Mirror of the SQL CASE / config rules, for the Map tab reference.
  const id = acc.id, parent = acc.parent_account_id, category = acc.category;
  if (cfg.HARDWARE_ACCOUNT_IDS.includes(id)) return 'Other-Hardware (no commission)';
  if (cfg.FEATURED_ACCOUNT_IDS.includes(id)) return 'Featured Ads';
  if (category === 'Advertising' || id === cfg.SPOTLIGHT_ACCOUNT_ID) return 'Fixed Ads';
  if ((category === 'Marketplace' || cfg.MARKETPLACE_OVERRIDE_IDS.includes(id)) && id !== cfg.SPOTLIGHT_ACCOUNT_ID) {
    return parent === cfg.GMV_PARENT_ACCOUNT_ID ? 'Marketplace (GMV)' : 'Marketplace';
  }
  if (category === 'Software') return 'Software';
  return 'Other (no commission)';
}

function buildMapTab(wb, accounts) {
  const ws = wb.addWorksheet('Map');
  ws.addRow(['Product Mapping (warehouse account id → commission category)']);
  ws.getCell('A1').font = { bold: true };
  const ph = ['Account ID', 'Label', 'Parent', 'Dim Category', 'Commission Category'];
  ws.addRow(ph);
  styleHeaderRow(ws, 2, ph.length);
  for (const a of accounts) {
    ws.addRow([a.id, a.label, a.parent_account_id, a.category, classifyAccount(a)]);
  }
  // Rep mapping block to the right (cols H+)
  ws.getCell('H1').value = 'Rep Mapping (Chargebee Sold By → Rep + Tag)';
  ws.getCell('H1').font = { bold: true };
  const repHeaderRow = ws.getRow(2);
  ['CB Sold By', 'Rep', 'Tag'].forEach((h, i) => {
    const cell = repHeaderRow.getCell(8 + i);
    cell.value = h; cell.fill = HEADER_FILL; cell.font = HEADER_FONT;
    cell.alignment = { horizontal: 'center' };
  });
  cfg.REP_MAP.forEach((m, i) => {
    const row = ws.getRow(3 + i);
    row.getCell(8).value = m[0]; row.getCell(9).value = m[1]; row.getCell(10).value = m[2] || '(none)';
  });
  ws.columns.forEach((c, i) => { c.width = [12, 38, 8, 16, 26, 4, 4, 32, 18, 14][i] || 12; });
  return ws;
}

// Per-line commission (rate × net) using the same rate basis as everything else.
function lineCommission(ln) {
  const role = cfg.REP_ROLE[ln._rep];
  if (!role) return { rate: 0, commission: 0, eligible: true };
  let eligible = true;
  const inv = ymdToDate(ln.invoice_dt), cre = ymdToDate(ln.cust_created_dt);
  if (inv && cre) eligible = daysBetween(inv, cre) <= cfg.ELIGIBILITY_DAYS;
  const rate = categoryRate(role, ln._tag || '', ln.category, { eligible, isGmv: !!ln.is_gmv });
  return { rate, commission: rate * cents(ln.net_cents), eligible };
}

// Build a per-rep, send-ready workbook (Pay Summary + Account Detail) into
// output/reps/<Rep>/. Returns the path written (or null if skipped/locked).
async function buildRepWorkbook(repName, r, repLines, repCredits, info) {
  const wb = new ExcelJS.Workbook();
  wb.creator = 'monthly-commission-report';
  const W = info.payoutWeeks || 1;
  const weeklyBase = cfg.WEEKLY_BASE[repName] || 0;
  const weeklyComm = r.totalPayout / W;
  const floor = (info.guarantee[repName] && info.guarantee[repName].amount) || 0;
  const weeklyTotalRaw = weeklyComm + weeklyBase;
  const weeklyTotal = Math.max(weeklyTotalRaw, floor);

  // ---- Tab 1: Pay Summary ----
  const ps = wb.addWorksheet('Pay Summary');
  ps.addRow([`Commission Summary — ${repName}`]); ps.getCell('A1').font = { bold: true, size: 14 };
  ps.addRow([info.monthLabel]); ps.getCell('A2').font = { bold: true, size: 12 };
  ps.addRow([`Paid every Friday — this cycle: ${W} Fridays`]);
  ps.addRow([]);
  const hdr = ps.addRow(['Commission', 'Amount']); hdr.eachCell((c) => { c.fill = HEADER_FILL; c.font = HEADER_FONT; });
  const money = (label, val, opts = {}) => {
    const row = ps.addRow([label, val]);
    row.getCell(2).numFmt = CUR;
    if (opts.bold) row.font = { bold: true };
    if (opts.fill) row.eachCell((c) => { c.fill = TOTAL_FILL; });
    return row;
  };
  money('Software', r.software);
  money('Marketplace', r.marketplace);
  money('Advertising (Fixed + Featured)', r.advertising);
  money('Total Commission (S+M+A)', r.smaTotal, { bold: true });
  money('Clawback (credits/reversals)', r.clawback);
  if (r.bonus) money('Bonus', r.bonus);
  money('Total Payout (Commission)', r.totalPayout, { bold: true, fill: true });
  ps.addRow([]);
  const hdr2 = ps.addRow(['Weekly (paid each Friday)', 'Amount']); hdr2.eachCell((c) => { c.fill = HEADER_FILL; c.font = HEADER_FONT; });
  money(`Weekly Commission (Total ÷ ${W})`, weeklyComm);
  money('Weekly Base', weeklyBase);
  money('Weekly Total (incl. Base)', weeklyTotal, { bold: true, fill: true });
  if (floor) {
    const topUp = Math.max(0, floor - weeklyTotalRaw);
    ps.addRow([`Minimum guarantee: $${floor.toFixed(2)}/wk total through ${fmtMDY(info.guarantee[repName].through)}. `
      + `Base + commission = $${weeklyTotalRaw.toFixed(2)}/wk → top-up $${topUp.toFixed(2)}/wk.`])
      .getCell(1).font = { italic: true, color: { argb: topUp > 0 ? 'FFC00000' : 'FF555555' } };
  }
  ps.getColumn(1).width = 44; ps.getColumn(2).width = 16;

  // ---- Tab 2: Account Detail (billing lines + clawback lines) ----
  const det = wb.addWorksheet('Account Detail');
  const dHeaders = ['Type', 'Invoice / Credit', 'Date', 'Customer ID', 'Company', 'Description',
    'Category', 'Net Amount', 'Within 12mo?', 'Comm. Rate', 'Commission / Clawback'];
  det.addRow(dHeaders);
  styleHeaderRow(det, 1, dHeaders.length);
  const sorted = [...repLines].sort((a, b) => String(a.company || '').localeCompare(String(b.company || '')) || String(a.invoice_id).localeCompare(String(b.invoice_id)));
  for (const ln of sorted) {
    const lc = lineCommission(ln);
    const swmkt = ln.category === 'Software' || ln.category === 'Marketplace';
    const row = det.addRow(['Billing', ln.invoice_id, fmtMDY(ln.invoice_dt), ln.customer_id, ln.company || '',
      ln.description, cfg.CATEGORY_LABELS[ln.category] || ln.category, cents(ln.net_cents),
      swmkt ? (lc.eligible ? 'Yes' : 'No') : '', lc.rate, lc.commission]);
    row.getCell(8).numFmt = CUR; row.getCell(10).numFmt = '0.00%'; row.getCell(11).numFmt = CUR;
  }
  // Clawback (credit) lines for this rep — moved here from Pay Summary
  const cbRows = [...repCredits].sort((a, b) => String(a.company || '').localeCompare(String(b.company || '')) || a.created_dt - b.created_dt);
  for (const cr of cbRows) {
    const d = creditClawbackDetail(cr);
    const catLabel = d.assumed ? `Uncategorized → ${cfg.UNCATEGORIZED_CREDIT_CATEGORY} (assumed)` : d.category;
    const typeLabel = cr._promo ? 'Promo Credit' : cr._manual ? 'Manual Adj' : cr._badDebt ? 'Bad Debt Write-off' : 'Clawback';
    const row = det.addRow([typeLabel, cr.id, fmtMDY(cr.created_dt), cr.customer_id, cr.company || '',
      cr.description || '', catLabel, -Math.abs(cents(cr.amount_cents)),
      '', d.rate, d.clawback]);
    row.getCell(8).numFmt = CUR; row.getCell(10).numFmt = '0.00%'; row.getCell(11).numFmt = CUR;
    row.getCell(1).font = { color: { argb: 'FFC00000' } };
  }
  det.views = [{ state: 'frozen', ySplit: 1 }];
  det.autoFilter = { from: { row: 1, column: 1 }, to: { row: 1, column: dHeaders.length } };
  autosize(det);

  // ---- write ----
  const repDir = path.join(OUTPUT_DIR, 'reps', repName.replace(/[\\/:*?"<>|]/g, '_'));
  if (!fs.existsSync(repDir)) fs.mkdirSync(repDir, { recursive: true });
  const fname = `Commission_${repName.replace(/\s+/g, '_')}_${info.monthName}.xlsx`;
  const outPath = path.join(repDir, fname);
  try {
    await wb.xlsx.writeFile(outPath);
    return outPath;
  } catch (e) {
    console.log(`  WARNING: could not write ${fname} (${e.code}) — may be open in Excel; skipped.`);
    return null;
  }
}

// ---------------------------------------------------------------------------
// Main
// ---------------------------------------------------------------------------
async function main() {
  const { dir: cacheDir, key: monthKey } = pickMonthDir();
  const manifest = JSON.parse(fs.readFileSync(path.join(cacheDir, 'manifest.json'), 'utf8'));

  const billingsFile = resolveDataset(cacheDir, manifest.billingsLocal || 'billings.json', manifest.billingsSource);
  const creditsFile = resolveDataset(cacheDir, manifest.creditsLocal || 'credits.json', manifest.creditsSource);
  const accountsFile = path.resolve(cacheDir, manifest.accountsFile || '../accounts.json');

  const lines = loadColumnar(billingsFile);
  const credits = loadColumnar(creditsFile);
  const accounts = loadColumnar(accountsFile);

  // Description-based Fixed Ads override (named ad packages the warehouse doesn't
  // yet carry as an Advertising-category account, e.g. Onboarding Success Package).
  // Mirrors the SQL CASE so already-cached data is reclassified too. Never touches
  // hardware lines. Matched lines join the Advertising bucket at the standard 10%.
  for (const ln of lines) {
    if (ln.category !== 'Other-Hardware' && cfg.FIXED_ADS_DESC_RE.test(ln.description || '')) {
      ln.category = 'Fixed Ads';
    }
  }

  const tagExport = await loadTagExport();
  if (tagExport.file) {
    console.log(`  tags: ${tagExport.count} rows from ${path.basename(tagExport.file)}`);
    console.log(`  advertising sold-by split: ${tagExport.advCount} distinct account(s) carry an Advertising Sold By value`);
  } else console.log('  tags: NONE found in input/ — every customer treated as untagged (see warnings).');

  // Attribute rep + tag onto every line (export authoritative, warehouse
  // fallback), redirecting Fixed/Featured Ads lines to the Advertising Sold
  // By rep when the export sets one distinct from the account's Sold By rep.
  for (const ln of lines) {
    const a = attributeWithSplit(tagExport, ln.customer_id, ln.company, ln.rep, ln.category);
    ln._rep = a.rep; ln._tag = a.tag; ln._tagSource = a.source;
  }

  // customer -> signup date map, for eligibility on injected (promo/manual) credits.
  const createdMap = {};
  for (const ln of lines) if (!(ln.customer_id in createdMap)) createdMap[ln.customer_id] = ln.cust_created_dt;

  // Promotional credits (optional input/*promo* file) — normalised into the
  // credit pipeline so they claw back at each rep's category rate.
  const promo = await loadPromoCredits();
  if (promo.file) {
    let i = 0;
    for (const p of promo.rows) {
      const mc = mapPromoCategory(p.category);
      credits.push({
        id: `promo-${++i}`,
        customer_id: p.customer_id,
        company: p.company,
        description: p.category ? `Promotional credit — ${p.category}` : 'Promotional credit',
        amount_cents: Math.round(p.amount * 100),
        created_dt: p.date || manifest.monthEndDt,
        cust_created_dt: createdMap[p.customer_id] != null ? createdMap[p.customer_id] : null,
        is_gmv: mc.isGmv ? 1 : 0,
        category: mc.category,
        _promo: true,
      });
    }
    console.log(`  promo credits: ${promo.rows.length} rows from ${path.basename(promo.file)} (clawed at each rep's category rate)`);
  }

  // Manual one-off credit adjustments from the month manifest — e.g. a prior-month
  // credit that was consumed on this month's invoice. Each flows through the same
  // category-rate clawback logic. Fields: customer_id, company, amount, category,
  // isGmv, date (YYYYMMDD), description.
  for (const m of (manifest.manualCredits || [])) {
    credits.push({
      id: m.id || `manual-${m.customer_id}`,
      customer_id: m.customer_id,
      company: m.company || '',
      description: m.description || 'Manual credit adjustment',
      amount_cents: Math.round((m.amount || 0) * 100),
      created_dt: m.date || manifest.monthEndDt,
      cust_created_dt: (m.customer_id in createdMap) ? createdMap[m.customer_id] : (m.cust_created_dt || null),
      is_gmv: m.isGmv ? 1 : 0,
      category: m.category || 'Uncategorized',
      _manual: true,
    });
  }
  if ((manifest.manualCredits || []).length) {
    console.log(`  manual credit adjustments: ${manifest.manualCredits.length} from manifest.manualCredits`);
  }

  // Bad debt write-offs — newly-flagged accounts (dim.charge_customer.bad_debt_flag)
  // claw back commission on their unpaid invoices only, at each rep's normal rate.
  const badDebt = loadBadDebtWriteoffs(manifest, cacheDir);
  if (badDebt.baselineEstablished) {
    console.log(`  bad debt: baseline established with ${badDebt.flaggedCount} currently-flagged account(s) — no clawback this run (going-forward only, see README).`);
  } else if (badDebt.flaggedCount) {
    if (!badDebt.newIds.length) {
      console.log(`  bad debt: ${badDebt.flaggedCount} flagged account(s) tracked, 0 newly flagged this run.`);
    } else {
      let bi = 0;
      for (const r of badDebt.rows) {
        // uncollected_net_cents prorates for partially-paid invoices (see
        // queries/bad_debt.sql) — only the genuinely uncollected portion of
        // this line is clawed, not the full original billed amount.
        const uncollected = r.uncollected_net_cents != null ? r.uncollected_net_cents : r.net_cents;
        if (!uncollected) continue; // fully collected despite the invoice showing an open balance elsewhere
        credits.push({
          id: `baddebt-${r.customer_id}-${r.invoice_id}-${++bi}`,
          customer_id: r.customer_id,
          company: r.company,
          rep: r.rep,
          description: `Bad debt write-off — uncollected balance on invoice ${r.invoice_id}: ${r.description || ''}`.trim(),
          amount_cents: uncollected,
          created_dt: r.invoice_dt,
          cust_created_dt: r.cust_created_dt,
          is_gmv: r.is_gmv,
          category: r.category,
          _badDebt: true,
        });
      }
      const newNet = badDebt.rows.reduce((s, r) => s + cents(r.uncollected_net_cents != null ? r.uncollected_net_cents : r.net_cents), 0);
      console.log(`  bad debt: ${badDebt.newIds.length} newly-flagged account(s), ${badDebt.rows.length} unpaid line(s), $${newNet.toFixed(2)} uncollected net revenue to claw back.`);
    }
  }

  // Exclude specific credit lines flagged as data errors (e.g. a duplicate the
  // warehouse booked twice as separate credit notes). Ids listed in the month
  // manifest's `excludeCreditIds` are dropped from the clawback pipeline.
  // Recorded per-month so re-renders are reproducible and the exclusion is auditable.
  const excludeCreditIds = new Set((manifest.excludeCreditIds || []).map(String));
  if (excludeCreditIds.size) {
    const before = credits.length;
    for (let i = credits.length - 1; i >= 0; i--) {
      if (excludeCreditIds.has(String(credits[i].id))) credits.splice(i, 1);
    }
    console.log(`  excluded credits: ${before - credits.length} line(s) via manifest.excludeCreditIds [${[...excludeCreditIds].join(', ')}]`);
  }

  // Same split as billing lines: an advertising-category credit (clawback)
  // reverses commission from whichever rep actually earned it.
  for (const cr of credits) {
    const cl = creditCategoryInfo(cr);
    const effCat = cl.category === 'Uncategorized' ? cfg.UNCATEGORIZED_CREDIT_CATEGORY : cl.category;
    const a = attributeWithSplit(tagExport, cr.customer_id, cr.company, cr.rep, effCat);
    cr._rep = a.rep; cr._tag = a.tag;
  }
  const planLines = lines.filter((l) => l._rep && cfg.REP_ROLE[l._rep]);
  const planCredits = credits.filter((c) => c._rep && cfg.REP_ROLE[c._rep]);

  const { customers } = aggregateCustomers(planLines);
  const reps = buildRepRollup(customers, planCredits);

  // Independent check: recompute summary numbers a second way and diff.
  const recomputed = { software: 0, marketplace: 0, advertising: 0, clawback: 0 };
  for (const c of customers) {
    recomputed.software += c._comm.software;
    recomputed.marketplace += c._comm.marketplace;
    recomputed.advertising += c._comm.advertising;
  }
  for (const cr of planCredits) {
    if (cr._rep && reps.has(cr._rep)) recomputed.clawback += creditClawbackDetail(cr).clawback;
  }
  let sumSw = 0, sumMkt = 0, sumAdv = 0, sumClaw = 0, sumBonus = 0, sumPay = 0;
  for (const name of cfg.SUMMARY_REP_ORDER) {
    const r = reps.get(name);
    sumSw += r.software; sumMkt += r.marketplace; sumAdv += r.advertising;
    sumClaw += r.clawback; sumBonus += r.bonus; sumPay += r.totalPayout;
  }
  const near = (x) => Math.abs(x) < 0.005;
  const check = {
    software: recomputed.software - sumSw,
    marketplace: recomputed.marketplace - sumMkt,
    advertising: recomputed.advertising - sumAdv,
    smaTotal: (recomputed.software + recomputed.marketplace + recomputed.advertising) - (sumSw + sumMkt + sumAdv),
    clawback: recomputed.clawback - sumClaw,
    totalPayout: (recomputed.software + recomputed.marketplace + recomputed.advertising + recomputed.clawback + sumBonus) - sumPay,
  };
  check.ok = [check.software, check.marketplace, check.advertising, check.clawback, check.totalPayout].every(near);

  const daysInMonth = ymdToDate(manifest.monthEndDt).getDate();
  const payoutWeeks = (typeof manifest.payoutWeeks === 'number' && manifest.payoutWeeks > 0)
    ? manifest.payoutWeeks
    : (cfg.PAYOUT_WEEKS_DEFAULT || Math.round(daysInMonth / 7));
  // Active minimum-total guarantees (config entry whose `through` date covers this month).
  const guarantee = {};
  for (const [rep, g] of Object.entries(cfg.WEEKLY_MIN_GUARANTEE)) {
    if (manifest.monthEndDt <= g.through) guarantee[rep] = { amount: g.amount, through: g.through };
  }
  const info = {
    monthLabel: manifest.monthLabel, monthName: manifest.monthLabel.replace(/\s+/g, ''),
    dateOfAnalysis: manifest.dateOfAnalysis,
    payoutWeeks, guarantee,
    tagSource: tagExport.file ? `Chargebee export: ${path.basename(tagExport.file)}` : 'UNTAGGED (no Chargebee export supplied)',
    check,
  };

  const wb = new ExcelJS.Workbook();
  wb.creator = 'monthly-commission-report';
  buildSummaryTab(wb, reps, info);
  buildBaseTab(wb);
  buildClawbackTab(wb, planCredits, manifest.monthLabel);
  buildSoMktTab(wb, customers);
  buildSourceTab(wb, 'Source- Billings', planLines, false);
  buildSourceTab(wb, 'Source- 12 Mo Soft + Mkt', planLines, true);
  buildMapTab(wb, accounts);

  const monthName = manifest.monthLabel.replace(/\s+/g, '');

  // Write the timestamped archive FIRST — unique name, never locked — so every
  // run is preserved to look back on even if the canonical file is open in Excel.
  const archiveDir = path.join(OUTPUT_DIR, 'archive');
  if (!fs.existsSync(archiveDir)) fs.mkdirSync(archiveDir, { recursive: true });
  const now = new Date();
  const p2 = (n) => String(n).padStart(2, '0');
  const stamp = `${now.getFullYear()}${p2(now.getMonth() + 1)}${p2(now.getDate())}_${p2(now.getHours())}${p2(now.getMinutes())}`;
  const archivePath = path.join(archiveDir, `Commission_Report_${monthName}_${stamp}.xlsx`);
  await wb.xlsx.writeFile(archivePath);

  // Then update the canonical "latest" month file. If it's open in Excel (EBUSY),
  // keep the archive and warn rather than failing the run.
  const outPath = path.join(OUTPUT_DIR, `Commission_Report_${monthName}.xlsx`);
  let canonicalOk = true;
  try {
    fs.copyFileSync(archivePath, outPath);
  } catch (e) {
    canonicalOk = false;
    console.log(`  WARNING: could not update ${path.basename(outPath)} (${e.code}) — it may be open in Excel. The fresh copy is the archive below; close the file and re-run to refresh the canonical one.`);
  }

  // Per-rep send-ready workbooks (Pay Summary + Account Detail) under output/reps/<Rep>/
  let repFilesWritten = 0;
  for (const name of cfg.SUMMARY_REP_ORDER) {
    const repLines = planLines.filter((l) => l._rep === name);
    const repCredits = planCredits.filter((c) => c._rep === name);
    const p = await buildRepWorkbook(name, reps.get(name), repLines, repCredits, info);
    if (p) repFilesWritten++;
  }

  // Warnings / logs
  const fromExport = customers.filter((c) => c.tagSource === 'export').length;
  const fromWarehouse = customers.filter((c) => c.tagSource === 'warehouse').length;
  console.log(`  attribution: ${fromExport} customers from Chargebee export, ${fromWarehouse} from warehouse fallback`);
  if (!tagExport.file) {
    console.log('  WARNING: no Chargebee Sold By export in input/ — every customer is untagged (AEs 10%; Beacom=Existing). Tier splits will be off.');
  } else if (fromWarehouse) {
    console.log(`  NOTE: ${fromWarehouse} plan-rep customer(s) had no export Sold By entry — treated as untagged (no tier). Add them to the export to tag.`);
  }
  const tagCounts = {};
  for (const c of customers) { const k = c.tag || '(none)'; tagCounts[k] = (tagCounts[k] || 0) + 1; }
  console.log('  tag distribution:', JSON.stringify(tagCounts));

  console.log(`\n${canonicalOk ? 'wrote' : '(canonical NOT updated, see warning)'} ${outPath}`);
  console.log(`  archived ${archivePath}`);
  console.log(`  per-rep workbooks: ${repFilesWritten}/${cfg.SUMMARY_REP_ORDER.length} written to output/reps/<Rep>/`);
  console.log(`  month: ${manifest.monthLabel} | plan customers: ${customers.length} | plan credit lines: ${planCredits.length}`);
  console.log(`  payout weeks (Fridays this cycle): ${payoutWeeks} | weekly base varies by rep (Weekly Base Pay tab)`);
  const pad = (s, n) => String(s).padStart(n);
  console.log(`    ${'Rep'.padEnd(16)} ${pad('Commission', 11)} ${pad('Wk Comm', 9)} ${pad('Wk Base', 9)} ${pad('Wk Total', 9)}`);
  for (const name of cfg.SUMMARY_REP_ORDER) {
    const r = reps.get(name);
    const wkComm = r.totalPayout / payoutWeeks;
    const wkBase = cfg.WEEKLY_BASE[name] || 0;
    const floor = (guarantee[name] && guarantee[name].amount) || 0;
    const wkTotal = Math.max(wkComm + wkBase, floor);
    const flag = floor && wkTotal > wkComm + wkBase ? ' *gtee' : '';
    console.log(`    ${name.padEnd(16)} ${pad(r.totalPayout.toFixed(2), 11)} ${pad(wkComm.toFixed(2), 9)} ${pad(wkBase.toFixed(2), 9)} ${pad(wkTotal.toFixed(2), 9)}${flag}`);
  }
  console.log(`  totals -> Software ${sumSw.toFixed(2)}  Marketplace ${sumMkt.toFixed(2)}  Advertising ${sumAdv.toFixed(2)}  Clawback ${sumClaw.toFixed(2)}  Bonus ${sumBonus.toFixed(2)}  Payout ${sumPay.toFixed(2)}`);
  console.log(`  check: ${check.ok ? 'OK (detail ties to summary)' : 'FAILED'}`);

  // MoM HTML comparison (current vs prior vs prior-2) — skip quietly if prior month
  // isn't available yet (first month) or exceljs can't read a locked workbook.
  if (check.ok) {
    try {
      const { buildMomHtml } = require('./build_mom_html');
      const htmlPath = await buildMomHtml({ monthKey });
      console.log(`  MoM HTML: ${htmlPath}`);
      console.log(`            ${path.join(OUTPUT_DIR, 'MoM_Commission_Base_Pay_latest.html')}`);
    } catch (e) {
      console.log(`  MoM HTML skipped: ${e.message || e}`);
    }
  }
}

main().catch((err) => { console.error(err); process.exit(1); });
