#!/usr/bin/env node
/**
 * Convert MCP run_query { columns, rows } dumps into weekly_report cache files.
 *
 *   node tools/apply_mcp_verification_json.mjs <dfYYYYMMDD> <dtYYYYMMDD>
 *
 * Reads:
 *   tools/_mcp_match_email.json
 *   tools/_mcp_match_phone.json
 *   tools/_mcp_match_address.json
 *   tools/_mcp_bad_debt_recent.json
 *
 * Writes:
 *   output/cache/contact_matches.json
 *   output/cache/bad_debt_recent_billing.json
 */
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, '..');
const CACHE_DIR = path.join(ROOT, 'output', 'cache');

function toYYYYMMDD(d) {
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return parseInt(`${y}${m}${day}`, 10);
}

function rowToJson(row) {
  const o = {};
  for (const [k, v] of Object.entries(row)) {
    if (v === null || v === undefined) {
      o[k] = null;
      continue;
    }
    if (typeof v === 'bigint') o[k] = Number(v);
    else o[k] = v;
  }
  return o;
}

function mcpToObjects(j) {
  return j.rows.map((r) => {
    const row = {};
    j.columns.forEach((c, i) => {
      let v = r[i];
      if (v !== null && v !== undefined && typeof v === 'bigint') v = Number(v);
      row[c] = v;
    });
    return rowToJson(row);
  });
}

function writeContactEnvelope(filePath, matches, df, dt) {
  const today = toYYYYMMDD(new Date());
  const payload = {
    _description:
      "Cross-account matches: dim.charge_customer (different chargebee_id) shares email, phone, or address (line1+zip) with this period's new/restart customers.",
    _generated_dt: today,
    _period: `${df}-${dt}`,
    _field_definitions: {
      matched_unpaid_amount_due_dollars:
        "Sum of amtdue_cents on invoices where status IN ('payment_due','not_paid').",
      matched_unpaid_invoice_count: 'Number of unpaid invoices contributing to the above.',
      matched_oldest_unpaid_invoice_dt: 'YYYYMMDD of the oldest unpaid invoice.',
      matched_unbilled_dollars:
        'dim.charge_customer.unbilled_cents / 100 — not past-due debt.',
    },
    matches,
  };
  fs.writeFileSync(filePath, JSON.stringify(payload, null, 2), 'utf8');
}

function main() {
  const df = parseInt(process.argv[2], 10);
  const dt = parseInt(process.argv[3], 10);
  if (!df || !dt) {
    console.error('Usage: node tools/apply_mcp_verification_json.mjs <dfYYYYMMDD> <dtYYYYMMDD>');
    process.exit(1);
  }

  const load = (name) => JSON.parse(fs.readFileSync(path.join(__dirname, name), 'utf8'));

  const email = load('_mcp_match_email.json');
  const phone = load('_mcp_match_phone.json');
  const addr = load('_mcp_match_address.json');
  const bd = load('_mcp_bad_debt_recent.json');

  const matches = [...mcpToObjects(email), ...mcpToObjects(phone), ...mcpToObjects(addr)];

  fs.mkdirSync(CACHE_DIR, { recursive: true });
  writeContactEnvelope(path.join(CACHE_DIR, 'contact_matches.json'), matches, df, dt);
  fs.writeFileSync(
    path.join(CACHE_DIR, 'bad_debt_recent_billing.json'),
    JSON.stringify(mcpToObjects(bd), null, 2),
    'utf8',
  );

  console.log(`Wrote contact_matches.json (${matches.length} rows)`);
  console.log(`Wrote bad_debt_recent_billing.json (${bd.rows.length} rows)`);
}

main();
