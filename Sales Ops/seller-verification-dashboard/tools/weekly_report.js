#!/usr/bin/env node
// Weekly seller verification report — Node port of tools/weekly_report.ps1.
// Created because the environment EDR/AppLocker blocks powershell.exe from
// reading any *.ps1 in this project tree. Logic is intentionally a 1:1 mirror
// of the PowerShell version (NEW/RESTART classification + cross-account
// contact matches + bad-debt watch).
//
// Run:
//   cd "Sales Ops/seller-verification-dashboard"
//   node tools/weekly_report.js --period "May 3 - May 9, 2026 (week 18)"
//
// Optional flags:
//   --period   "<text>"    Period label printed in the HTML header
//   --title    "<text>"    Override the H1 title
//   --prefix   "<name>"    File-prefix for output files (default: weekly_report)
//   --root     "<path>"    Project root (default: parent of this file)
//
// Cache refresh (automated — preferred):
//   npm install && node tools/weekly_verification_run.mjs
//     (no Python required)
//   — or: python weekly_verification_run.py
//     Rewrites output/cache/{new_restart_customers,contact_matches,bad_debt_recent_billing}.json,
//     runs Claude web_search for cohort + bad-debt rows unless --skip-web, then runs this script.
// Manual / MCP fallback:
//   1. Run tools/_pull_new_restart.sql via MCP user-hibid-mcp run_query (warehouse).
//      MCP rejects WITH clauses — keep the file as-is (nested subqueries only).
//   2. Save { columns, rows } JSON, then:
//        node tools/write_new_restart_cache.js path/to/mcp_dump.json
//   3. Cross-account contact_matches + bad_debt_recent_billing via MCP:
//      Build SQL with tools/gen_mcp_week_queries.mjs (needs tools/_cohort_in.txt from cohort IDs),
//      run_query each tools/_mcp_query_*.sql, save { columns, rows } as tools/_mcp_match_{email,phone,address}.json
//      and tools/_mcp_bad_debt_recent.json, then:
//        node tools/apply_mcp_verification_json.mjs <dfYYYYMMDD> <dtYYYYMMDD>
//
// Inputs (relative to project root):
//   output/cache/new_restart_customers.json
//   output/cache/contact_matches.json
//   output/cache/bad_debt_recent_billing.json
//   output/cache/web_presence.json          (optional, from Claude WebSearch)
//   tools/reps.json                          (optional, rep email lookup)
//
// Outputs (output/):
//   weekly_report_<yyyymmdd_hhmm>.html
//   weekly_report_<yyyymmdd_hhmm>.csv
//   bad_debt_watch_<yyyymmdd_hhmm>.csv

const fs = require('fs');
const path = require('path');

function parseArgs(argv) {
  const out = {};
  for (let i = 2; i < argv.length; i++) {
    const a = argv[i];
    if (a.startsWith('--')) {
      const key = a.slice(2);
      const val = (argv[i + 1] && !argv[i + 1].startsWith('--')) ? argv[++i] : true;
      out[key] = val;
    }
  }
  return out;
}

const args = parseArgs(process.argv);
const projectRoot = path.resolve(args.root || path.join(__dirname, '..'));
const cacheDir = path.join(projectRoot, 'output', 'cache');
const outputDir = path.join(projectRoot, 'output');
const periodLabel = typeof args.period === 'string' ? args.period : '';
const reportTitle = typeof args.title === 'string' ? args.title : '';
const outputPrefix = typeof args.prefix === 'string' ? args.prefix : 'weekly_report';

const ACCOUNT_SERVICES_EMAIL = 'accountservices@hibid.example';
const repEmails = {};
try {
  const repsPath = path.join(projectRoot, 'tools', 'reps.json');
  if (fs.existsSync(repsPath)) {
    const reps = JSON.parse(fs.readFileSync(repsPath, 'utf8'));
    for (const [k, v] of Object.entries(reps)) repEmails[k] = v;
  }
} catch (_) { /* ignore */ }

function getRepEmail(rep) {
  if (!rep) return '(no rep on file)';
  if (Object.prototype.hasOwnProperty.call(repEmails, rep)) return repEmails[rep];
  return `(rep email not yet configured for: ${rep})`;
}

function readJson(p, fallback) {
  if (!fs.existsSync(p)) return fallback;
  return JSON.parse(fs.readFileSync(p, 'utf8'));
}

const newRestart    = readJson(path.join(cacheDir, 'new_restart_customers.json'),   []);
const contactJson   = readJson(path.join(cacheDir, 'contact_matches.json'),         { matches: [] });
const badDebtWatch  = readJson(path.join(cacheDir, 'bad_debt_recent_billing.json'), []);
const webJson       = readJson(path.join(cacheDir, 'web_presence.json'),            null);

const matchesByNew = {};
for (const m of (contactJson.matches || [])) {
  const k = m.new_chargebee_id;
  (matchesByNew[k] || (matchesByNew[k] = [])).push(m);
}

const webByCb = {};
if (webJson && webJson.results) {
  for (const [k, v] of Object.entries(webJson.results)) webByCb[k] = v;
}

const FREE_DOMAINS = new Set([
  'gmail.com','yahoo.com','hotmail.com','outlook.com','aol.com',
  'icloud.com','mail.com','live.com','msn.com','ymail.com',
  'comcast.net','verizon.net','att.net','sbcglobal.net',
  'cox.net','me.com','protonmail.com','outlook.fr','yahoo.ca',
]);

function isPoBox(line1) {
  if (!line1) return false;
  const l = line1.toLowerCase();
  return /\bp\.?\s*o\.?\s*box\b/.test(l) || /\bpost\s+office\s+box\b/.test(l);
}

function isFreeEmailOnIncorporated(email, company) {
  if (!email || !company) return false;
  const parts = email.split('@');
  if (parts.length !== 2) return false;
  const domain = parts[1].toLowerCase();
  if (!FREE_DOMAINS.has(domain)) return false;
  return /\b(llc|inc\.?|corp|corporation|incorporated|ltd|l\.?l\.?c\.?)\b/.test(company.toLowerCase());
}

function fmtMoney(n) {
  const v = Number(n) || 0;
  return v.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
}
function esc(s) {
  if (s === null || s === undefined) return '';
  return String(s)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

const scored = [];
for (const s of newRestart) {
  let score = 0;
  const flags = [];
  const rawMatches = matchesByNew[s.chargebee_id] || [];

  const matchedByCb = {};
  for (const m of rawMatches) {
    const k = m.matched_chargebee_id;
    if (!matchedByCb[k]) {
      matchedByCb[k] = {
        matched_chargebee_id: m.matched_chargebee_id,
        matched_company:      m.matched_company,
        matched_email:        m.matched_email,
        matched_phone:        m.matched_phone,
        matched_address:      m.matched_address,
        matched_bad_debt:     m.matched_bad_debt_flag,
        matched_unpaid:       Number(m.matched_unpaid_amount_due_dollars) || 0,
        matched_unpaid_count: Number(m.matched_unpaid_invoice_count)      || 0,
        matched_oldest_unpaid_dt: m.matched_oldest_unpaid_invoice_dt,
        matched_unbilled:     Number(m.matched_unbilled_dollars) || 0,
        match_types: [],
      };
    }
    matchedByCb[k].match_types.push(m.match_type);
  }

  let hasBadDebtMatch = false;
  let hasUnpaidMatch  = false;
  for (const cb of Object.values(matchedByCb)) {
    const types = Array.from(new Set(cb.match_types)).sort().join('+');
    let balanceTag = '';
    if (cb.matched_bad_debt) {
      hasBadDebtMatch = true;
      score += 40;
      balanceTag = ' [BAD DEBT FLAG]';
    } else if (cb.matched_unpaid >= 500) {
      hasUnpaidMatch = true;
      score += 25;
      balanceTag = ` [$${fmtMoney(cb.matched_unpaid)} UNPAID across ${cb.matched_unpaid_count} inv, oldest ${cb.matched_oldest_unpaid_dt}]`;
    } else if (cb.matched_unpaid > 0) {
      hasUnpaidMatch = true;
      score += 12;
      balanceTag = ` [$${fmtMoney(cb.matched_unpaid)} UNPAID, ${cb.matched_unpaid_count} inv]`;
    } else {
      score += 5;
      if (cb.matched_unbilled > 0) {
        balanceTag = ` [$${fmtMoney(cb.matched_unbilled)} unbilled-pending; not past-due]`;
      }
    }
    flags.push(`Matches existing customer on ${types} : '${cb.matched_company}' (cb=${cb.matched_chargebee_id})${balanceTag} — ${cb.matched_address}`);
  }

  if (isPoBox(s.address_line1)) {
    score += 10;
    flags.push(`Address is a PO Box (no street address): ${s.address_line1}`);
  }
  if (isFreeEmailOnIncorporated(s.email, s.name)) {
    score += 5;
    flags.push(`Free-email domain on incorporated entity: ${s.email}`);
  }
  if (typeof s.classification === 'string' && s.classification.startsWith('RESTART')) {
    flags.push(`Classification: ${s.classification} (returning after dormancy)`);
  }
  if (Number(s.unbilled_dollars) > 0) {
    flags.push(`Unbilled-pending on this account: $${fmtMoney(s.unbilled_dollars)} (charges accrued, not yet invoiced)`);
  }

  let webConfidence = null;
  let hasSuspiciousWeb = false;
  if (webByCb[s.chargebee_id]) {
    const w = webByCb[s.chargebee_id];
    webConfidence = w.confidence;
    if (w.confidence === 'suspicious') {
      hasSuspiciousWeb = true;
      score += 30;
      flags.push(`Web check: SUSPICIOUS - ${w.summary}`);
      for (const rf of (w.red_flags || [])) flags.push(`Web red flag: ${rf}`);
    } else if (w.confidence === 'uncertain') {
      score += 10;
      flags.push(`Web check: UNCERTAIN - ${w.summary}`);
      for (const rf of (w.red_flags || [])) flags.push(`Web concern: ${rf}`);
    } else if (w.confidence === 'legitimate') {
      score = Math.max(0, score - 8);
      flags.push(`Web check: LEGITIMATE - ${w.summary}`);
      if (w.website_url) flags.push(`Verified site: ${w.website_url}`);
    }
  }

  let level;
  if (hasBadDebtMatch || hasSuspiciousWeb) level = 'HIGH';
  else if (hasUnpaidMatch || score >= 30)  level = 'REVIEW';
  else if (score >= 10)                    level = 'LOW';
  else                                     level = 'CLEAR';

  scored.push({
    chargebee_id:    s.chargebee_id,
    hibid_source_id: s.hibid_source_id,
    name:            s.name,
    first_name:      s.first_name,
    last_name:       s.last_name,
    email:           s.email,
    phone:           s.phone,
    address:         `${s.address_line1 || ''}, ${s.city || ''}, ${s.state || ''} ${s.zip || ''}`,
    rep:             s.soldby_rep,
    rep_email:       getRepEmail(s.soldby_rep),
    classification:  s.classification,
    first_invoice_dt:s.first_invoice_dt,
    new_billing:     Number(s.new_billing_dollars) || 0,
    unbilled:        Number(s.unbilled_dollars) || 0,
    web_confidence:  webConfidence,
    risk_level:      level,
    risk_score:      score,
    flags,
    matches:         Object.values(matchedByCb),
  });
}

const high   = scored.filter(x => x.risk_level === 'HIGH'  ).sort((a,b) => b.risk_score - a.risk_score);
const review = scored.filter(x => x.risk_level === 'REVIEW').sort((a,b) => b.risk_score - a.risk_score);
const low    = scored.filter(x => x.risk_level === 'LOW'   ).sort((a,b) => b.risk_score - a.risk_score);
const clear  = scored.filter(x => x.risk_level === 'CLEAR' );
const news     = scored.filter(x => x.classification === 'NEW');
const restarts = scored.filter(x => typeof x.classification === 'string' && x.classification.startsWith('RESTART'));

const BAD_DEBT_SIGNIFICANCE = 500;
const bdScored = [];
for (const w of badDebtWatch) {
  const newBill  = Number(w.new_billing_dollars) || 0;
  const unpaid   = Number(w.unpaid_amount_due_dollars) || 0;
  const unbilled = Number(w.unbilled_dollars) || 0;
  const isSig    = (newBill >= BAD_DEBT_SIGNIFICANCE) || (unpaid >= BAD_DEBT_SIGNIFICANCE);
  const level    = isSig ? 'HIGH'  : 'WATCH';
  const sc       = isSig ? 90      : 30;
  const reasons  = [];
  reasons.push(`Bad-debt-flagged account with $${fmtMoney(newBill)} in new billing (last 30d, ${w.invoices_last_30d} invoice(s))`);
  if (unpaid   > 0) reasons.push(`$${fmtMoney(unpaid)} unpaid across ${w.unpaid_invoice_count} invoice(s) (oldest ${w.oldest_unpaid_invoice_dt})`);
  if (unbilled > 0) reasons.push(`$${fmtMoney(unbilled)} unbilled-pending (not past-due)`);

  let webConf = null;
  if (webByCb[w.chargebee_id]) {
    const bdw = webByCb[w.chargebee_id];
    webConf = bdw.confidence;
    if (bdw.confidence === 'suspicious') {
      reasons.push(`Web check: SUSPICIOUS - ${bdw.summary}`);
      for (const rf of (bdw.red_flags || [])) reasons.push(`Web red flag: ${rf}`);
    } else if (bdw.confidence === 'legitimate') {
      reasons.push(`Web check: LEGITIMATE - ${bdw.summary}`);
      if (bdw.website_url) reasons.push(`Verified site: ${bdw.website_url}`);
    }
  }

  bdScored.push({
    chargebee_id:    w.chargebee_id,
    display_name:    w.display_name,
    hibid_source_id: w.hibid_source_id,
    email:           w.email,
    phone:           w.phone,
    rep:             w.soldby_rep,
    rep_email:       getRepEmail(w.soldby_rep),
    address:         `${w.address_line1 || ''}, ${w.city || ''}, ${w.state || ''} ${w.zip || ''}`,
    new_billing:     newBill,
    invoices_30d:    w.invoices_last_30d,
    most_recent_dt:  w.most_recent_invoice_dt,
    unpaid_amount:   unpaid,
    unpaid_count:    Number(w.unpaid_invoice_count) || 0,
    unbilled_amount: unbilled,
    web_confidence:  webConf,
    risk_level:      level,
    risk_score:      sc,
    flags:           reasons,
  });
}
bdScored.sort((a,b) => b.new_billing - a.new_billing);
const bdHigh = bdScored.filter(x => x.risk_level === 'HIGH');

const bar = '='.repeat(70);
console.log('');
console.log(bar);
console.log('  New Seller Verification Report');
console.log(bar);
console.log(`  New / Restart customers this week: ${scored.length}`);
console.log(`    NEW:           ${news.length}`);
console.log(`    RESTART:       ${restarts.length}`);
console.log('');
console.log(`  HIGH (bad-debt match):    ${high.length}`);
console.log(`  REVIEW REQUIRED:          ${review.length}`);
console.log(`  LOW (soft flag only):     ${low.length}`);
console.log(`  CLEAR:                    ${clear.length}`);
console.log('');
console.log(`  Bad-Debt Watch HIGH:      ${bdHigh.length}`);
console.log(`  Bad-Debt Watch list:      ${bdScored.length}`);
console.log(bar);

function printGroup(label, rows) {
  if (!rows || rows.length === 0) return;
  console.log('');
  console.log(`  ${label}:`);
  for (const s of rows) {
    console.log(`  --- [${s.risk_level}] ${s.name}  cb=${s.chargebee_id}  hibid=${s.hibid_source_id}  rep=${s.rep}  score=${s.risk_score}`);
    console.log(`      ${s.address}  |  ${s.email}  |  ${s.phone}`);
    for (const f of s.flags) console.log(`      - ${f}`);
  }
}
printGroup('HIGH',   high);
printGroup('REVIEW', review);
printGroup('LOW',    low);

if (bdScored.length > 0) {
  console.log('');
  console.log('  BAD-DEBT WATCH (existing accounts w/ new billing on bad-debt customers):');
  for (const w of bdScored) {
    console.log(`  --- [${w.risk_level}] ${w.display_name}  cb=${w.chargebee_id}  hibid=${w.hibid_source_id}  rep=${w.rep}`);
    console.log(`      ${w.address}`);
    for (const f of w.flags) console.log(`      - ${f}`);
  }
}

function emailBody(s) {
  const lines = [];
  lines.push(`Subject: Verification needed: ${s.name} (cb=${s.chargebee_id})`);
  lines.push('');
  lines.push(`Hi ${s.rep},`);
  lines.push('');
  lines.push("A new HiBid customer was billed in Chargebee this week and our New Seller Verification check flagged some items for review. Please coordinate with Account Services on the following:");
  lines.push('');
  lines.push('Customer:');
  lines.push(`  Company:        ${s.name}`);
  lines.push(`  Contact:        ${s.first_name} ${s.last_name} <${s.email}>, ${s.phone}`);
  lines.push(`  Address:        ${s.address}`);
  lines.push(`  Sold-by rep:    ${s.rep}`);
  lines.push(`  Classification: ${s.classification}`);
  lines.push(`  First invoice:  ${s.first_invoice_dt}`);
  lines.push(`  New billing:    $${fmtMoney(s.new_billing)}`);
  lines.push(`  HiBid sid:      ${s.hibid_source_id}`);
  lines.push(`  Chargebee id:   ${s.chargebee_id}`);
  lines.push('');
  lines.push(`Risk: ${s.risk_level}  (score ${s.risk_score})`);
  lines.push('');
  lines.push('Findings:');
  for (const f of s.flags) lines.push(`  - ${f}`);
  lines.push('');
  lines.push('Suggested next steps:');
  lines.push('  - Confirm contact authenticity (verify phone + email)');
  lines.push('  - Request 2 client references');
  lines.push('  - Run KYC verification (Verif link)');
  if (s.risk_level === 'HIGH') lines.push('  - Hold high-value listings pending verification');
  lines.push('');
  lines.push('Reply-all with your findings.');
  lines.push('');
  lines.push('-- HiBid New Seller Verification');
  return lines.join('\n');
}

function webBadge(conf) {
  if (!conf) return '';
  const cfg = ({
    legitimate: { fg:'#065f46', bg:'#d1fae5', lbl:'WEB: LEGIT' },
    uncertain:  { fg:'#92400e', bg:'#fef3c7', lbl:'WEB: UNCERTAIN' },
    suspicious: { fg:'#991b1b', bg:'#fee2e2', lbl:'WEB: SUSPICIOUS' },
  })[conf] || { fg:'#475569', bg:'#f1f5f9', lbl:`WEB: ${conf}` };
  return `<span style="display:inline-block;padding:2px 8px;border-radius:4px;font-size:11px;font-weight:600;color:${cfg.fg};background:${cfg.bg};">${cfg.lbl}</span>`;
}

function card(s, color, border) {
  let flagHtml = '';
  for (const f of s.flags) flagHtml += `<div style="padding:4px 0;color:#444;font-size:13px;">!! ${esc(f)}</div>`;
  if (!flagHtml) flagHtml = '<span style="color:#999;font-size:13px;">No flags</span>';
  const emailBodyHtml = esc(emailBody(s)).replace(/\n/g, '<br>');
  return `
<div style="border:1px solid ${border};border-left:4px solid ${border};border-radius:8px;padding:16px;margin-bottom:14px;background:white;">
  <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:8px;">
    <div>
      <span style="font-weight:700;font-size:15px;">${esc(s.name)}</span>
      <span style="color:#888;font-size:12px;margin-left:8px;">cb=${esc(s.chargebee_id)} | hibid=${esc(s.hibid_source_id)} | ${esc(s.classification)}</span>
    </div>
    <span style="display:flex;gap:6px;align-items:center;">
      ${webBadge(s.web_confidence)}
      <span style="display:inline-block;padding:3px 10px;border-radius:12px;font-size:12px;font-weight:700;color:white;background:${color};">${s.risk_level} &middot; ${s.risk_score}</span>
    </span>
  </div>
  <div style="display:flex;gap:24px;font-size:13px;color:#666;margin-bottom:8px;flex-wrap:wrap;">
    <span>Contact: ${esc(s.first_name)} ${esc(s.last_name)} &lt;${esc(s.email)}&gt;</span>
    <span>Phone: ${esc(s.phone)}</span>
    <span>New billing: $${fmtMoney(s.new_billing)}</span>
  </div>
  <div style="font-size:13px;color:#666;margin-bottom:8px;">Address: ${esc(s.address)}</div>
  <div style="font-size:13px;color:#666;margin-bottom:10px;">Rep: ${esc(s.rep)} (${esc(s.rep_email)})</div>
  <div style="border-top:1px solid #f0f0f0;padding-top:8px;margin-bottom:10px;">${flagHtml}</div>
  <details style="margin-top:6px;">
    <summary style="cursor:pointer;font-size:12px;color:#2563eb;font-weight:600;">Copy email to rep + AS team</summary>
    <div style="margin-top:8px;font-size:12px;color:#555;">
      <div style="margin-bottom:6px;">To: <code>${esc(s.rep_email)}</code> ; Cc: <code>${ACCOUNT_SERVICES_EMAIL}</code></div>
      <pre style="background:#f8fafc;border:1px solid #e2e8f0;border-radius:6px;padding:10px;font-size:12px;line-height:1.4;white-space:pre-wrap;">${emailBodyHtml}</pre>
    </div>
  </details>
</div>`;
}

function bdCard(w) {
  const color  = w.risk_level === 'HIGH' ? '#dc2626' : '#7c3aed';
  const border = w.risk_level === 'HIGH' ? '#fca5a5' : '#c4b5fd';
  let flagHtml = '';
  for (const f of w.flags) flagHtml += `<div style="padding:4px 0;color:#444;font-size:13px;">!! ${esc(f)}</div>`;
  return `
<div style="border:1px solid ${border};border-left:4px solid ${border};border-radius:8px;padding:16px;margin-bottom:14px;background:white;">
  <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:8px;">
    <div>
      <span style="font-weight:700;font-size:15px;">${esc(w.display_name)}</span>
      <span style="color:#888;font-size:12px;margin-left:8px;">cb=${esc(w.chargebee_id)} | hibid=${esc(w.hibid_source_id)}</span>
    </div>
    <span style="display:flex;gap:6px;align-items:center;">
      ${webBadge(w.web_confidence)}
      <span style="display:inline-block;padding:3px 10px;border-radius:12px;font-size:12px;font-weight:700;color:white;background:${color};">${w.risk_level}</span>
    </span>
  </div>
  <div style="display:flex;gap:24px;font-size:13px;color:#666;margin-bottom:8px;flex-wrap:wrap;">
    <span>Email: ${esc(w.email)}</span>
    <span>Phone: ${esc(w.phone)}</span>
    <span>Rep: ${esc(w.rep)}</span>
    <span>Most recent: ${esc(w.most_recent_dt)}</span>
  </div>
  <div style="font-size:13px;color:#666;margin-bottom:8px;">Address: ${esc(w.address)}</div>
  <div style="border-top:1px solid #f0f0f0;padding-top:8px;">${flagHtml}</div>
</div>`;
}

const cardsHigh   = high.map(x   => card(x, '#dc2626', '#fca5a5')).join('');
const cardsReview = review.map(x => card(x, '#d97706', '#fcd34d')).join('');
const cardsLow    = low.map(x    => card(x, '#2563eb', '#93c5fd')).join('');
const bdCardsAll  = bdScored.map(x => bdCard(x)).join('');

const clearBlocks = clear.map(s => {
  const findings = [];
  for (const f of s.flags) {
    let icon = '&check;'; let cls = 'ok';
    if (/po box|free-email|unbilled-pending|web check: uncertain|web concern/i.test(f)) {
      icon = '!'; cls = 'warn';
    }
    findings.push(`<div><span class="${cls}">${icon}</span> ${esc(f)}</div>`);
  }
  if (findings.length === 0) findings.push('<div style="color:#94a3b8;font-style:italic;">No notable findings &mdash; passed every check with no soft signals.</div>');
  const checks = '<ul style="margin:6px 0 0 18px;padding:0;color:#64748b;font-size:12px;">' +
    '<li>Email / phone / address cross-match against the full Chargebee customer universe</li>' +
    '<li>Bad-debt flag carry from this account or any matched account</li>' +
    '<li>Fuzzy name match (token-sort &ge; 85) against the HiBid existing-seller universe</li>' +
    '<li>Tier-1 local KYB: PO Box detection, free-email on incorporated entity</li>' +
    '<li>Web presence + reputation (Claude WebSearch on company name + city + named principal)</li>' +
    '</ul>';
  return `<details class="clear-row"><summary>` +
         `<span class="c-id">cb=${esc(s.chargebee_id)}</span>` +
         `<span class="c-name">${esc(s.name)}</span>` +
         `<span class="c-addr">${esc(s.address)}</span>` +
         `<span class="c-class">${esc(s.classification)}</span>` +
         `<span class="c-bill">$${fmtMoney(s.new_billing)}</span>` +
         `<span class="c-rep">${esc(s.rep)}</span>` +
         `</summary>` +
         `<div class="clear-detail">` +
         `<div class="ch-h">Findings</div>${findings.join('')}` +
         `<div class="ch-h">Standard checks performed</div>${checks}` +
         `</div></details>`;
}).join('');

let bdSection = '';
if (bdScored.length > 0) {
  bdSection = `<div class="section"><h2 style="color:#7c3aed">Bad-Debt Watch (${bdScored.length})</h2>` +
              `<p style="font-size:13px;color:#666;margin-bottom:12px;">Existing Chargebee customers flagged <code>bad_debt_flag = TRUE</code> who generated new billing in the last 30 days. HIGH = $${BAD_DEBT_SIGNIFICANCE}+ in new charges. These are <strong>not</strong> new onboards &mdash; they are portfolio risk.</p>${bdCardsAll}</div>`;
}

const now = new Date();
const pad = (n, l=2) => String(n).padStart(l, '0');
const tsStr = `${now.getFullYear()}${pad(now.getMonth()+1)}${pad(now.getDate())}_${pad(now.getHours())}${pad(now.getMinutes())}`;
const nowDisplay = now.toLocaleString('en-US', { month:'long', day:'2-digit', year:'numeric', hour:'2-digit', minute:'2-digit', hour12:true });

const headerTitle = reportTitle || 'New Seller Verification';
const periodHtml  = periodLabel ? `Period: ${esc(periodLabel)}` : '';

const html = `<!DOCTYPE html><html><head><meta charset="UTF-8"><title>New Seller Verification</title>
<style>
  *{margin:0;padding:0;box-sizing:border-box}
  body{font-family:-apple-system,'Segoe UI',Roboto,sans-serif;background:#f8fafc;color:#1e293b;line-height:1.5}
  .container{max-width:1100px;margin:0 auto;padding:24px}
  h1{font-size:22px;font-weight:700}
  h2{font-size:17px;font-weight:700;margin:24px 0 12px}
  .grid{display:grid;grid-template-columns:repeat(7,1fr);gap:10px;margin:20px 0}
  .card{background:white;border-radius:10px;padding:14px;text-align:center;border:1px solid #e2e8f0}
  .card .num{font-size:24px;font-weight:800}
  .card .lbl{font-size:11px;color:#64748b;margin-top:4px}
  table{width:100%;border-collapse:collapse;background:white;border-radius:8px;overflow:hidden;border:1px solid #e2e8f0}
  th{background:#f1f5f9;padding:8px 12px;text-align:left;font-size:12px;font-weight:600;color:#475569;text-transform:uppercase;letter-spacing:.5px}
  td{border-top:1px solid #f1f5f9}
  .section{margin-bottom:32px}
  .banner{background:#fef3c7;border:1px solid #fcd34d;border-radius:6px;padding:10px 14px;font-size:13px;color:#78350f;margin:8px 0 20px}
  code{background:#f1f5f9;padding:1px 4px;border-radius:3px;font-size:12px}
  details.clear-row{background:white;border:1px solid #e2e8f0;border-radius:6px;margin-bottom:6px}
  details.clear-row > summary{display:flex;gap:12px;padding:10px 14px;cursor:pointer;font-size:13px;align-items:center;list-style:none}
  details.clear-row > summary::-webkit-details-marker{display:none}
  details.clear-row > summary::before{content:'\\25B8';color:#94a3b8;flex:0 0 12px;font-size:10px}
  details.clear-row[open] > summary::before{content:'\\25BE'}
  details.clear-row > summary:hover{background:#f8fafc}
  details.clear-row .c-id{font-family:monospace;font-size:11px;color:#666;flex:0 0 200px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
  details.clear-row .c-name{font-weight:600;flex:0 0 220px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
  details.clear-row .c-addr{color:#666;flex:1;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
  details.clear-row .c-class{flex:0 0 70px;font-size:11px;color:#475569}
  details.clear-row .c-bill{flex:0 0 80px}
  details.clear-row .c-rep{flex:0 0 130px;color:#475569}
  .clear-detail{padding:10px 16px 12px 30px;border-top:1px solid #f1f5f9;background:#f8fafc;font-size:13px;color:#475569}
  .clear-detail > div{padding:2px 0}
  .clear-detail .ok{color:#16a34a;display:inline-block;width:14px;font-weight:700}
  .clear-detail .warn{color:#d97706;display:inline-block;width:14px;font-weight:700}
  .clear-detail .ch-h{font-weight:600;color:#1e293b;margin:8px 0 4px;font-size:12px;text-transform:uppercase;letter-spacing:.5px}
  .clear-detail .ch-h:first-child{margin-top:0}
  .clear-header{display:flex;gap:12px;padding:8px 14px 8px 30px;font-size:11px;font-weight:600;color:#475569;text-transform:uppercase;letter-spacing:.5px;background:#f1f5f9;border:1px solid #e2e8f0;border-radius:6px 6px 0 0;margin-top:4px}
  .clear-header .c-id{flex:0 0 200px}
  .clear-header .c-name{flex:0 0 220px}
  .clear-header .c-addr{flex:1}
  .clear-header .c-class{flex:0 0 70px}
  .clear-header .c-bill{flex:0 0 80px}
  .clear-header .c-rep{flex:0 0 130px}
</style></head><body><div class="container">
<div style="display:flex;justify-content:space-between;align-items:center;">
  <h1>${esc(headerTitle)}</h1>
  <span style="font-size:13px;color:#94a3b8;">${esc(nowDisplay)}</span>
</div>
<p style="color:#64748b;font-size:14px;">${periodHtml}</p>
<div class="banner">v1.1 Node port (tools/weekly_report.js). NEW/RESTART are Chargebee-driven (first or returning invoice activity). Match checks against full Chargebee universe (email/phone/address). Tier-1 local KYB only (PO Box, free-email-LLC).</div>

<div class="grid">
  <div class="card"><div class="num">${scored.length}</div><div class="lbl">Total New/Restart</div></div>
  <div class="card"><div class="num">${news.length}</div><div class="lbl">New</div></div>
  <div class="card"><div class="num">${restarts.length}</div><div class="lbl">Restart</div></div>
  <div class="card"><div class="num" style="color:#dc2626">${high.length}</div><div class="lbl">High Risk</div></div>
  <div class="card"><div class="num" style="color:#d97706">${review.length}</div><div class="lbl">Review Required</div></div>
  <div class="card"><div class="num" style="color:#2563eb">${low.length}</div><div class="lbl">Low</div></div>
  <div class="card"><div class="num" style="color:#16a34a">${clear.length}</div><div class="lbl">Clear</div></div>
</div>

${bdSection}
${high.length   > 0 ? `<div class="section"><h2 style="color:#dc2626">High Risk (${high.length})</h2><p style="font-size:13px;color:#666;margin-bottom:12px;">Match against an existing customer flagged for bad debt. Hold listing pending review.</p>${cardsHigh}</div>` : ''}
${review.length > 0 ? `<div class="section"><h2 style="color:#d97706">Review Required (${review.length})</h2><p style="font-size:13px;color:#666;margin-bottom:12px;">Cross-account match or multiple soft signals. Confirm with rep + AS team before activating.</p>${cardsReview}</div>` : ''}
${low.length    > 0 ? `<div class="section"><h2 style="color:#2563eb">Low (${low.length})</h2><p style="font-size:13px;color:#666;margin-bottom:12px;">Single soft signal (PO Box address, free-email on LLC, etc.). Monitor.</p>${cardsLow}</div>` : ''}
${clear.length  > 0 ? `<div class="section"><h2 style="color:#16a34a">Clear (${clear.length})</h2><p style="font-size:13px;color:#666;margin-bottom:8px;">Click any row to see what was found and what checks were performed.</p><div class="clear-header"><span class="c-id">cb id</span><span class="c-name">Name</span><span class="c-addr">Address</span><span class="c-class">Class</span><span class="c-bill">New $</span><span class="c-rep">Rep</span></div>${clearBlocks}</div>` : ''}

<div style="border-top:1px solid #e2e8f0;padding-top:16px;margin-top:32px;font-size:12px;color:#94a3b8;text-align:center;">
  HiBid New Seller Verification &middot; tools/weekly_report.js &middot; ${esc(nowDisplay)}
</div>
</div></body></html>`;

if (!fs.existsSync(outputDir)) fs.mkdirSync(outputDir, { recursive: true });
const htmlPath  = path.join(outputDir, `${outputPrefix}_${tsStr}.html`);
const csvPath   = path.join(outputDir, `${outputPrefix}_${tsStr}.csv`);
const bdCsvPath = path.join(outputDir, `bad_debt_watch_${tsStr}.csv`);
fs.writeFileSync(htmlPath, html, 'utf8');

function csvCell(v) {
  if (v === null || v === undefined) return '';
  const s = String(v);
  if (/[",\r\n]/.test(s)) return '"' + s.replace(/"/g, '""') + '"';
  return s;
}
function writeCsv(file, rows, columns) {
  const lines = [columns.map(c => csvCell(c.header)).join(',')];
  for (const r of rows) lines.push(columns.map(c => csvCell(c.get(r))).join(','));
  fs.writeFileSync(file, lines.join('\r\n'), 'utf8');
}

const mainSorted = scored.slice().sort((a,b) => b.risk_score - a.risk_score);
writeCsv(csvPath, mainSorted, [
  { header:'risk_level',       get: r => r.risk_level },
  { header:'risk_score',       get: r => r.risk_score },
  { header:'classification',   get: r => r.classification },
  { header:'chargebee_id',     get: r => r.chargebee_id },
  { header:'hibid_source_id',  get: r => r.hibid_source_id },
  { header:'name',             get: r => r.name },
  { header:'first_name',       get: r => r.first_name },
  { header:'last_name',        get: r => r.last_name },
  { header:'email',            get: r => r.email },
  { header:'phone',            get: r => r.phone },
  { header:'address',          get: r => r.address },
  { header:'rep',              get: r => r.rep },
  { header:'rep_email',        get: r => r.rep_email },
  { header:'first_invoice_dt', get: r => r.first_invoice_dt },
  { header:'new_billing',      get: r => r.new_billing },
  { header:'unbilled_pending', get: r => r.unbilled },
  { header:'flags',            get: r => (r.flags || []).join('; ') },
  { header:'match_count',      get: r => (r.matches || []).length },
]);

if (bdScored.length > 0) {
  writeCsv(bdCsvPath, bdScored, [
    { header:'risk_level',      get: r => r.risk_level },
    { header:'risk_score',      get: r => r.risk_score },
    { header:'chargebee_id',    get: r => r.chargebee_id },
    { header:'hibid_source_id', get: r => r.hibid_source_id },
    { header:'display_name',    get: r => r.display_name },
    { header:'email',           get: r => r.email },
    { header:'phone',           get: r => r.phone },
    { header:'rep',             get: r => r.rep },
    { header:'address',         get: r => r.address },
    { header:'new_billing',     get: r => r.new_billing },
    { header:'invoices_30d',    get: r => r.invoices_30d },
    { header:'most_recent_dt',  get: r => r.most_recent_dt },
    { header:'unpaid_amount',   get: r => r.unpaid_amount },
    { header:'unpaid_count',    get: r => r.unpaid_count },
    { header:'unbilled_amount', get: r => r.unbilled_amount },
    { header:'flags',           get: r => (r.flags || []).join('; ') },
  ]);
}

console.log('');
console.log(`  HTML report:       ${htmlPath}`);
console.log(`  CSV (new+restart): ${csvPath}`);
if (bdScored.length > 0) console.log(`  CSV (bad-debt):    ${bdCsvPath}`);
console.log('');
