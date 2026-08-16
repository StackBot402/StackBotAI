#!/usr/bin/env node
/**
 * Weekly Chargebee verification — warehouse pull + caches + optional Claude web_search + weekly_report.js
 *
 * No Python required. From project root:
 *   npm install
 *   node tools/weekly_verification_run.mjs
 *
 * Env (.env): WAREHOUSE_DB_HOST, WAREHOUSE_DB_PORT, WAREHOUSE_DB_NAME, WAREHOUSE_DB_USER, WAREHOUSE_DB_PASS
 * Optional web: ANTHROPIC_API_KEY (or pass --skip-web)
 */

import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import { spawnSync } from 'child_process';

import dotenv from 'dotenv';
import pg from 'pg';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, '..');
const CACHE_DIR = path.join(ROOT, 'output', 'cache');
const NODE_REPORT = path.join(ROOT, 'tools', 'weekly_report.js');

dotenv.config({ path: path.join(ROOT, '.env') });

// ── date helpers (mirror weekly_verification_run.py: Sun–Sat uses Python weekday Mon=0..Sun=6) ──
function toYYYYMMDD(d) {
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return parseInt(`${y}${m}${day}`, 10);
}

/** JS getDay Sun=0..Sat=6 → Python-style Mon=0..Sun=6 */
function pyWeekday(d) {
  return (d.getDay() + 6) % 7;
}

function completedWeekSunSat(ref = new Date()) {
  const pyWd = pyWeekday(ref);
  const satDelta = (pyWd - 5 + 7) % 7;
  const sat = new Date(ref);
  sat.setDate(ref.getDate() - satDelta);
  sat.setHours(0, 0, 0, 0);
  const sun = new Date(sat);
  sun.setDate(sat.getDate() - 6);
  return [toYYYYMMDD(sun), toYYYYMMDD(sat)];
}

function invoiceWindowRolling7d() {
  const t = new Date();
  const dt = toYYYYMMDD(t);
  const start = new Date(t);
  start.setDate(t.getDate() - 7);
  return [toYYYYMMDD(start), dt];
}

function parseArgs(argv) {
  const out = {
    weekStart: null,
    rollingThroughToday: false,
    skipWeb: false,
    skipReport: false,
    webThrottle: 1.0,
  };
  for (let i = 2; i < argv.length; i++) {
    const a = argv[i];
    if (a === '--rolling-through-today') out.rollingThroughToday = true;
    else if (a === '--skip-web') out.skipWeb = true;
    else if (a === '--skip-report') out.skipReport = true;
    else if (a === '--week-start') out.weekStart = parseInt(argv[++i], 10);
    else if (a === '--web-throttle') out.webThrottle = parseFloat(argv[++i]) || 1.0;
  }
  return out;
}

function formatPeriodLabel(df, dt, rolling) {
  const parse = (x) => {
    const s = String(x);
    return new Date(
      parseInt(s.slice(0, 4), 10),
      parseInt(s.slice(4, 6), 10) - 1,
      parseInt(s.slice(6, 8), 10),
    );
  };
  const a = parse(df);
  const b = parse(dt);
  const mo = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
  const span = `${mo[a.getMonth()]} ${a.getDate()} – ${mo[b.getMonth()]} ${b.getDate()}, ${b.getFullYear()}`;
  if (rolling) return `${span} (rolling 7d)`;
  return df <= dt ? `${span} (Sun–Sat)` : `${df}–${dt}`;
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

// ── SQL (same strings as weekly_verification_run.py) ──
function sqlNewRestart(df, dt) {
  return `
SELECT
  cc.id AS chargebee_id,
  COALESCE(
    c.name,
    NULLIF(trim(cc.billing_address_json ->> 'company'), ''),
    cc.id::varchar
  ) AS name,
  cc.first_name,
  cc.last_name,
  cc.email,
  cc.phone,
  COALESCE(
    (
      SELECT inv.soldby_rep
      FROM fact.charge_invoice inv
      CROSS JOIN ( SELECT ${df} AS df, ${dt} AS dt ) win
      WHERE inv.customer_id::varchar = cc.id
        AND inv.deleted_flag = false
        AND inv.created_dt BETWEEN win.df AND win.dt
        AND inv.soldby_rep IS NOT NULL
        AND trim(inv.soldby_rep) <> ''
      ORDER BY inv.created_dt DESC
      LIMIT 1
    ),
    cc.soldby_rep,
    'Unattributed'
  ) AS soldby_rep,
  COALESCE(cc.bad_debt_flag, false) AS bad_debt_flag,
  COALESCE(cc.unbilled_cents, 0) / 100.0 AS unbilled_dollars,
  cc.created_dt AS cb_created_dt,
  cohort.first_invoice_dt,
  cohort.iwin AS invoices_last_7d,
  cohort.ibef AS invoices_before_7d,
  cohort.invoices_prior_12mo,
  cohort.nb AS new_billing_dollars,
  COALESCE(cc.billing_address_json ->> 'line1', '') AS address_line1,
  COALESCE(cc.billing_address_json ->> 'city', '') AS city,
  COALESCE(
    NULLIF(cc.billing_address_json ->> 'state_code', ''),
    cc.billing_address_json ->> 'state',
    ''
  ) AS state,
  COALESCE(cc.billing_address_json ->> 'zip', '') AS zip,
  c.source_id AS hibid_source_id,
  c.onboarded_dt AS hibid_onboarded_dt,
  cohort.classification
FROM (
  SELECT
    s.cid,
    s.first_invoice_dt,
    s.iwin,
    s.ibef,
    s.nb,
    COALESCE(pr.ip12, 0) AS invoices_prior_12mo,
    p.df,
    p.dt,
    CASE
      WHEN s.ibef = 0 THEN 'NEW'
      WHEN s.max_bef IS NOT NULL
           AND (to_date(p.df::text, 'YYYYMMDD') - to_date(s.max_bef::text, 'YYYYMMDD')) >= 365
        THEN 'RESTART_12MO'
      WHEN s.max_bef IS NOT NULL
           AND (to_date(p.df::text, 'YYYYMMDD') - to_date(s.max_bef::text, 'YYYYMMDD')) >= 90
        THEN 'RESTART_90D'
      ELSE NULL
    END AS classification
  FROM (
    SELECT
      inv.customer_id::varchar AS cid,
      MIN(inv.created_dt) AS min_e,
      MAX(inv.created_dt) FILTER (WHERE inv.created_dt < p.df) AS max_bef,
      COUNT(*) FILTER (
        WHERE inv.created_dt BETWEEN p.df AND p.dt
      ) AS iwin,
      COUNT(*) FILTER (WHERE inv.created_dt < p.df) AS ibef,
      COALESCE(
        SUM(inv.billed_cents) FILTER (
          WHERE inv.created_dt BETWEEN p.df AND p.dt
        ),
        0
      ) / 100.0 AS nb,
      MIN(inv.created_dt) FILTER (
        WHERE inv.created_dt BETWEEN p.df AND p.dt
      ) AS first_invoice_dt
    FROM fact.charge_invoice inv
    CROSS JOIN ( SELECT ${df} AS df, ${dt} AS dt ) p
    WHERE inv.deleted_flag = false
    GROUP BY inv.customer_id::varchar, p.df, p.dt
  ) s
  CROSS JOIN ( SELECT ${df} AS df, ${dt} AS dt ) p
  LEFT JOIN (
    SELECT
      i.customer_id::varchar AS cid,
      COUNT(*) AS ip12
    FROM fact.charge_invoice i
    CROSS JOIN ( SELECT ${df} AS df, ${dt} AS dt ) p2
    WHERE i.deleted_flag = false
      AND i.created_dt >= to_char(
            to_date(p2.df::text, 'YYYYMMDD') - interval '365 days',
            'YYYYMMDD'
          )::int
      AND i.created_dt < p2.df
    GROUP BY i.customer_id::varchar
  ) pr ON pr.cid = s.cid
  WHERE s.iwin > 0
) cohort
JOIN dim.charge_customer cc ON cc.id = cohort.cid
LEFT JOIN dim.company c ON c.chargebee_id = cc.id AND c.current_flag = true
WHERE cohort.classification IS NOT NULL
ORDER BY cohort.nb DESC NULLS LAST, cc.id`;
}

const MATCHED_ADDR_EXPR = `CONCAT_WS(', ',
  NULLIF(TRIM(m.billing_address_json ->> 'line1'), ''),
  TRIM(CONCAT_WS(' ',
    NULLIF(TRIM(m.billing_address_json ->> 'city'), ''),
    NULLIF(TRIM(COALESCE(m.billing_address_json ->> 'state_code', m.billing_address_json ->> 'state')), ''),
    NULLIF(TRIM(m.billing_address_json ->> 'zip'), '')
  ))
)`;

const UNPAID_LATERAL = `
LEFT JOIN LATERAL (
  SELECT
    COALESCE(SUM(inv.amtdue_cents) FILTER (WHERE inv.status IN ('payment_due','not_paid')), 0) / 100.0
      AS matched_unpaid_amount_due_dollars,
    COUNT(*) FILTER (WHERE inv.status IN ('payment_due','not_paid'))::int AS matched_unpaid_invoice_count,
    MIN(inv.created_dt) FILTER (WHERE inv.status IN ('payment_due','not_paid')) AS matched_oldest_unpaid_invoice_dt
  FROM fact.charge_invoice inv
  WHERE inv.customer_id::varchar = m.id AND inv.deleted_flag = false
) u ON true`;

function contactEmailSql(ph) {
  return `
SELECT
  n.id::varchar AS new_chargebee_id,
  m.id::varchar AS matched_chargebee_id,
  COALESCE(dc.name, NULLIF(trim(m.billing_address_json ->> 'company'), ''), m.id::varchar) AS matched_company,
  m.email AS matched_email,
  m.phone AS matched_phone,
  ${MATCHED_ADDR_EXPR} AS matched_address,
  COALESCE(m.bad_debt_flag, false) AS matched_bad_debt_flag,
  COALESCE(u.matched_unpaid_amount_due_dollars, 0) AS matched_unpaid_amount_due_dollars,
  COALESCE(u.matched_unpaid_invoice_count, 0) AS matched_unpaid_invoice_count,
  u.matched_oldest_unpaid_invoice_dt AS matched_oldest_unpaid_invoice_dt,
  COALESCE(m.unbilled_cents, 0) / 100.0 AS matched_unbilled_dollars,
  'email'::text AS match_type
FROM dim.charge_customer n
JOIN dim.charge_customer m ON n.id <> m.id
  AND lower(trim(n.email)) = lower(trim(m.email))
  AND length(trim(lower(COALESCE(n.email, '')))) > 3
LEFT JOIN dim.company dc ON dc.chargebee_id = m.id AND dc.current_flag = true
${UNPAID_LATERAL}
WHERE n.id::varchar IN (${ph})`;
}

function contactPhoneSql(ph) {
  return `
SELECT
  n.id::varchar AS new_chargebee_id,
  m.id::varchar AS matched_chargebee_id,
  COALESCE(dc.name, NULLIF(trim(m.billing_address_json ->> 'company'), ''), m.id::varchar) AS matched_company,
  m.email AS matched_email,
  m.phone AS matched_phone,
  ${MATCHED_ADDR_EXPR} AS matched_address,
  COALESCE(m.bad_debt_flag, false) AS matched_bad_debt_flag,
  COALESCE(u.matched_unpaid_amount_due_dollars, 0) AS matched_unpaid_amount_due_dollars,
  COALESCE(u.matched_unpaid_invoice_count, 0) AS matched_unpaid_invoice_count,
  u.matched_oldest_unpaid_invoice_dt AS matched_oldest_unpaid_invoice_dt,
  COALESCE(m.unbilled_cents, 0) / 100.0 AS matched_unbilled_dollars,
  'phone'::text AS match_type
FROM dim.charge_customer n
JOIN dim.charge_customer m ON n.id <> m.id
  AND length(regexp_replace(COALESCE(n.phone, ''), '[^0-9]', '', 'g')) >= 10
  AND length(regexp_replace(COALESCE(m.phone, ''), '[^0-9]', '', 'g')) >= 10
  AND right(regexp_replace(COALESCE(n.phone, ''), '[^0-9]', '', 'g'), 10)
      = right(regexp_replace(COALESCE(m.phone, ''), '[^0-9]', '', 'g'), 10)
LEFT JOIN dim.company dc ON dc.chargebee_id = m.id AND dc.current_flag = true
${UNPAID_LATERAL}
WHERE n.id::varchar IN (${ph})`;
}

function contactAddressSql(ph) {
  return `
SELECT
  n.id::varchar AS new_chargebee_id,
  m.id::varchar AS matched_chargebee_id,
  COALESCE(dc.name, NULLIF(trim(m.billing_address_json ->> 'company'), ''), m.id::varchar) AS matched_company,
  m.email AS matched_email,
  m.phone AS matched_phone,
  ${MATCHED_ADDR_EXPR} AS matched_address,
  COALESCE(m.bad_debt_flag, false) AS matched_bad_debt_flag,
  COALESCE(u.matched_unpaid_amount_due_dollars, 0) AS matched_unpaid_amount_due_dollars,
  COALESCE(u.matched_unpaid_invoice_count, 0) AS matched_unpaid_invoice_count,
  u.matched_oldest_unpaid_invoice_dt AS matched_oldest_unpaid_invoice_dt,
  COALESCE(m.unbilled_cents, 0) / 100.0 AS matched_unbilled_dollars,
  'address'::text AS match_type
FROM dim.charge_customer n
JOIN dim.charge_customer m ON n.id <> m.id
  AND length(trim(lower(COALESCE(n.billing_address_json ->> 'line1', '')))) > 5
  AND lower(trim(n.billing_address_json ->> 'line1')) = lower(trim(m.billing_address_json ->> 'line1'))
  AND regexp_replace(lower(trim(COALESCE(n.billing_address_json ->> 'zip', ''))), '[^a-z0-9]', '', 'g')
      = regexp_replace(lower(trim(COALESCE(m.billing_address_json ->> 'zip', ''))), '[^a-z0-9]', '', 'g')
  AND length(regexp_replace(lower(trim(COALESCE(n.billing_address_json ->> 'zip', ''))), '[^a-z0-9]', '', 'g')) >= 3
LEFT JOIN dim.company dc ON dc.chargebee_id = m.id AND dc.current_flag = true
${UNPAID_LATERAL}
WHERE n.id::varchar IN (${ph})`;
}

async function fetchContactMatches(client, cohortIds) {
  if (!cohortIds.length) return [];
  const ph = cohortIds.map((_, i) => `$${i + 1}`).join(', ');
  const factories = [contactEmailSql, contactPhoneSql, contactAddressSql];
  const matches = [];
  for (const factory of factories) {
    const { rows } = await client.query(factory(ph), cohortIds);
    matches.push(...rows.map(rowToJson));
  }
  return matches;
}

function sqlBadDebtRecent(dt30) {
  return `
SELECT
  cc.id::varchar AS chargebee_id,
  COALESCE(
    c.name,
    NULLIF(trim(cc.billing_address_json ->> 'company'), ''),
    cc.id::varchar
  ) AS display_name,
  cc.first_name,
  cc.last_name,
  cc.email,
  cc.phone,
  COALESCE(cc.soldby_rep, 'Unattributed') AS soldby_rep,
  true AS bad_debt_flag,
  COALESCE(cc.unbilled_cents, 0) / 100.0 AS unbilled_dollars,
  COALESCE(u.unpaid_amount_due_dollars, 0) AS unpaid_amount_due_dollars,
  COALESCE(u.unpaid_invoice_count, 0)::int AS unpaid_invoice_count,
  u.oldest_unpaid_invoice_dt AS oldest_unpaid_invoice_dt,
  COALESCE(cc.credit_refund_cents, 0) / 100.0 AS credit_refund_dollars,
  cc.created_dt AS cb_created_dt,
  inv30.invoices_last_30d::int AS invoices_last_30d,
  inv30.new_billing_dollars AS new_billing_dollars,
  inv30.most_recent_invoice_dt AS most_recent_invoice_dt,
  NULLIF(trim(cc.billing_address_json ->> 'company'), '') AS billing_company,
  COALESCE(cc.billing_address_json ->> 'line1', '') AS address_line1,
  COALESCE(cc.billing_address_json ->> 'city', '') AS city,
  COALESCE(
    NULLIF(cc.billing_address_json ->> 'state_code', ''),
    cc.billing_address_json ->> 'state',
    ''
  ) AS state,
  COALESCE(cc.billing_address_json ->> 'zip', '') AS zip,
  c.source_id AS hibid_source_id,
  c.onboarded_dt AS hibid_onboarded_dt
FROM dim.charge_customer cc
LEFT JOIN dim.company c ON c.chargebee_id = cc.id AND c.current_flag = true
JOIN LATERAL (
  SELECT
    COUNT(*)::bigint AS invoices_last_30d,
    COALESCE(SUM(inv.billed_cents), 0) / 100.0 AS new_billing_dollars,
    MAX(inv.created_dt) AS most_recent_invoice_dt
  FROM fact.charge_invoice inv
  WHERE inv.customer_id::varchar = cc.id
    AND inv.deleted_flag = false
    AND inv.created_dt >= ${dt30}
) inv30 ON inv30.invoices_last_30d > 0
LEFT JOIN LATERAL (
  SELECT
    COALESCE(SUM(inv.amtdue_cents) FILTER (WHERE inv.status IN ('payment_due','not_paid')), 0) / 100.0
      AS unpaid_amount_due_dollars,
    COUNT(*) FILTER (WHERE inv.status IN ('payment_due','not_paid'))::bigint AS unpaid_invoice_count,
    MIN(inv.created_dt) FILTER (WHERE inv.status IN ('payment_due','not_paid')) AS oldest_unpaid_invoice_dt
  FROM fact.charge_invoice inv
  WHERE inv.customer_id::varchar = cc.id AND inv.deleted_flag = false
) u ON true
WHERE cc.bad_debt_flag = true
ORDER BY inv30.new_billing_dollars DESC NULLS LAST, cc.id`;
}

function writeContactEnvelope(filePath, matches, df, dt) {
  const today = toYYYYMMDD(new Date());
  const payload = {
    _description:
      'Cross-account matches: dim.charge_customer (different chargebee_id) shares email, phone, or address (line1+zip) with this period\'s new/restart customers.',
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

function mergeWebPresenceCache(cachePath, fresh) {
  let prev = {};
  try {
    if (fs.existsSync(cachePath)) prev = JSON.parse(fs.readFileSync(cachePath, 'utf8'));
  } catch {
    prev = {};
  }
  const results = typeof prev.results === 'object' && prev.results !== null ? { ...prev.results } : {};
  Object.assign(results, fresh);
  const out = {
    _description:
      'Web presence + reputation (Claude web_search). Keyed by chargebee_id. Updated by weekly_verification_run.mjs.',
    _generated_dt: toYYYYMMDD(new Date()),
    _search_method: 'Anthropic Messages API + web_search tool (Node)',
    _confidence_levels: 'legitimate | uncertain | suspicious',
    results,
  };
  fs.writeFileSync(cachePath, JSON.stringify(out, null, 2), 'utf8');
}

function buildPrompt(name, city, state) {
  return `Research this auction company and determine if it's a legitimate business. Return ONLY JSON.

Company: ${name}
Location: ${city}, ${state}

Search for:
1. Company website
2. Social media presence (Facebook, Instagram)
3. Marketplace presence (eBay, Facebook Marketplace)
4. Business registration / BBB listing
5. Any red flags (complaints, scam reports)

Return JSON ONLY (no surrounding text):
{
  "has_website": bool,
  "website_url": str or null,
  "has_social_media": bool,
  "social_urls": [str],
  "has_marketplace_presence": bool,
  "has_business_registration": bool,
  "red_flags": [str],
  "confidence": "legitimate" | "uncertain" | "suspicious",
  "summary": "one sentence"
}`;
}

function extractJson(text) {
  if (!text) return null;
  const m = text.match(/\{[\s\S]*\}/);
  if (!m) return null;
  try {
    return JSON.parse(m[0]);
  } catch {
    return null;
  }
}

function sleep(ms) {
  return new Promise((r) => setTimeout(r, ms));
}

async function checkWebPresenceBatchChargebee(sellers, throttleSec) {
  const key = process.env.ANTHROPIC_API_KEY;
  if (!key) {
    console.error('ANTHROPIC_API_KEY not set — skipping web checks (use --skip-web to silence)');
    return {};
  }
  let Anthropic;
  try {
    const mod = await import('@anthropic-ai/sdk');
    Anthropic = mod.default;
  } catch {
    console.error('Missing @anthropic-ai/sdk — run npm install in seller-verification-dashboard');
    return {};
  }

  const model = process.env.ANTHROPIC_MODEL || 'claude-sonnet-4-20250514';
  const anthropic = new Anthropic({ apiKey: key });
  const results = {};

  for (let i = 0; i < sellers.length; i++) {
    const s = sellers[i];
    const cb = String(s.chargebee_id);
    const city = s.city || 'Unknown';
    const state = s.state || '';
    const prompt = buildPrompt(s.name || '', city, state);

    try {
      const resp = await anthropic.messages.create({
        model,
        max_tokens: 1000,
        tools: [{ type: 'web_search_20250305', name: 'web_search' }],
        messages: [{ role: 'user', content: prompt }],
      });

      const textParts = [];
      for (const block of resp.content || []) {
        if (block.type === 'text') textParts.push(block.text);
      }
      let parsed = extractJson(textParts.join('\n'));
      if (!parsed) {
        parsed = {
          error: 'could_not_parse_json',
          confidence: 'uncertain',
          summary: 'Web check returned no parseable JSON',
        };
      }
      results[cb] = {
        ...parsed,
        company: s.name || '',
        city,
        state,
      };
    } catch (e) {
      results[cb] = {
        error: String(e),
        confidence: 'uncertain',
        summary: `Web check failed: ${e}`,
        company: s.name || '',
        city,
        state,
      };
    }

    if (i < sellers.length - 1) await sleep(throttleSec * 1000);
  }
  return results;
}

function warehouseConfigured() {
  return !!(
    process.env.WAREHOUSE_DB_HOST &&
    process.env.WAREHOUSE_DB_NAME &&
    process.env.WAREHOUSE_DB_USER &&
    process.env.WAREHOUSE_DB_PASS !== undefined
  );
}

async function main() {
  const args = parseArgs(process.argv);
  if (!warehouseConfigured()) {
    console.error('Missing WAREHOUSE_DB_* in .env (HOST, NAME, USER, PASS).');
    process.exit(1);
  }

  let df;
  let dt;
  if (args.rollingThroughToday) {
    [df, dt] = invoiceWindowRolling7d();
  } else if (args.weekStart) {
    const s = String(args.weekStart);
    const y = parseInt(s.slice(0, 4), 10);
    const m = parseInt(s.slice(4, 6), 10) - 1;
    const day = parseInt(s.slice(6, 8), 10);
    const sun = new Date(y, m, day);
    const sat = new Date(sun);
    sat.setDate(sun.getDate() + 6);
    df = args.weekStart;
    dt = toYYYYMMDD(sat);
  } else {
    [df, dt] = completedWeekSunSat();
  }

  const rolling = args.rollingThroughToday;
  console.log(`Invoice window: ${df} → ${dt} (${formatPeriodLabel(df, dt, rolling)})`);

  const client = new pg.Client({
    host: process.env.WAREHOUSE_DB_HOST,
    port: parseInt(process.env.WAREHOUSE_DB_PORT || '5432', 10),
    database: process.env.WAREHOUSE_DB_NAME,
    user: process.env.WAREHOUSE_DB_USER,
    password: process.env.WAREHOUSE_DB_PASS,
    connectionTimeoutMillis: 30000,
  });

  await client.connect();
  try {
    fs.mkdirSync(CACHE_DIR, { recursive: true });

    const { rows: nrRows } = await client.query(sqlNewRestart(df, dt));
    const newRestart = nrRows.map(rowToJson);
    fs.writeFileSync(
      path.join(CACHE_DIR, 'new_restart_customers.json'),
      JSON.stringify(newRestart, null, 2),
      'utf8',
    );
    console.log(`  new_restart_customers.json  (${newRestart.length} rows)`);

    const cohortIds = newRestart.map((r) => String(r.chargebee_id));
    const matches = await fetchContactMatches(client, cohortIds);
    writeContactEnvelope(path.join(CACHE_DIR, 'contact_matches.json'), matches, df, dt);
    console.log(`  contact_matches.json  (${matches.length} rows)`);

    const ref = new Date();
    const dt30 = toYYYYMMDD(new Date(ref.getTime() - 30 * 86400000));
    const { rows: bdRows } = await client.query(sqlBadDebtRecent(dt30));
    const badDebt = bdRows.map(rowToJson);
    fs.writeFileSync(
      path.join(CACHE_DIR, 'bad_debt_recent_billing.json'),
      JSON.stringify(badDebt, null, 2),
      'utf8',
    );
    console.log(`  bad_debt_recent_billing.json  (${badDebt.length} rows)`);

    if (!args.skipWeb) {
      const sellersNr = newRestart.map((r) => ({
        chargebee_id: r.chargebee_id,
        name: r.name || '',
        city: r.city || '',
        state: r.state || '',
      }));
      const sellersBd = badDebt.map((r) => ({
        chargebee_id: r.chargebee_id,
        name: r.display_name || '',
        city: r.city || '',
        state: r.state || '',
      }));
      const seen = new Set();
      const combined = [];
      for (const s of [...sellersNr, ...sellersBd]) {
        const k = String(s.chargebee_id);
        if (seen.has(k)) continue;
        seen.add(k);
        combined.push(s);
      }
      console.log(`  web_presence.json  (Anthropic, ${combined.length} sellers) …`);
      const fresh = await checkWebPresenceBatchChargebee(combined, args.webThrottle);
      mergeWebPresenceCache(path.join(CACHE_DIR, 'web_presence.json'), fresh);
      console.log('  web_presence.json  updated');
    } else {
      console.log('  web_presence.json  skipped (--skip-web)');
    }
  } finally {
    await client.end();
  }

  if (args.skipReport) {
    console.log('Skipping weekly_report.js (--skip-report)');
    return;
  }

  const label = formatPeriodLabel(df, dt, rolling);
  const r = spawnSync('node', [NODE_REPORT, '--period', label], {
    cwd: ROOT,
    stdio: 'inherit',
    shell: false,
  });
  if (r.status !== 0) process.exit(r.status ?? 1);
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
