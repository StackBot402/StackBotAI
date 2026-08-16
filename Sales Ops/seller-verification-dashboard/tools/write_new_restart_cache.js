#!/usr/bin/env node
/**
 * Convert MCP run_query dump ({ columns, rows }) into new_restart_customers.json
 * shape expected by tools/weekly_report.js.
 *
 * Usage: node tools/write_new_restart_cache.js < tools/cache_sync_rows.json
 *    or: node tools/write_new_restart_cache.js path/to/dump.json
 */
const fs = require('fs');
const path = require('path');

const root = path.join(__dirname, '..');
const outPath = path.join(root, 'output', 'cache', 'new_restart_customers.json');

function loadPayload() {
  const arg = process.argv[2];
  const raw = arg && arg !== '-'
    ? fs.readFileSync(path.resolve(arg), 'utf8')
    : fs.readFileSync(0, 'utf8');
  return JSON.parse(raw);
}

function num(v, dflt = null) {
  if (v === null || v === undefined || v === '') return dflt;
  const n = Number(v);
  return Number.isFinite(n) ? n : dflt;
}

function int(v) {
  const n = num(v);
  return n === null ? null : Math.trunc(n);
}

const { columns, rows } = loadPayload();
const records = rows.map((row) => {
  const o = {};
  columns.forEach((c, i) => {
    o[c] = row[i];
  });
  return {
    chargebee_id: String(o.chargebee_id),
    name: o.name,
    first_name: o.first_name,
    last_name: o.last_name,
    email: o.email,
    phone: o.phone,
    soldby_rep: o.soldby_rep,
    bad_debt_flag: Boolean(o.bad_debt_flag),
    unbilled_dollars: num(o.unbilled_dollars, 0),
    cb_created_dt: int(o.cb_created_dt),
    first_invoice_dt: int(o.first_invoice_dt),
    invoices_last_7d: int(o.invoices_last_7d),
    invoices_before_7d: int(o.invoices_before_7d),
    invoices_prior_12mo: int(o.invoices_prior_12mo),
    new_billing_dollars: num(o.new_billing_dollars, 0),
    address_line1: o.address_line1 || '',
    city: o.city || '',
    state: o.state || '',
    zip: o.zip || '',
    hibid_source_id: int(o.hibid_source_id),
    hibid_onboarded_dt: int(o.hibid_onboarded_dt),
    classification: o.classification,
  };
});

fs.mkdirSync(path.dirname(outPath), { recursive: true });
fs.writeFileSync(outPath, JSON.stringify(records, null, 2), 'utf8');
console.error(`Wrote ${records.length} rows to ${outPath}`);
