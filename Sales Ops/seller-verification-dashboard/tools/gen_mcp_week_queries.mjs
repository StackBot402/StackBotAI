/**
 * Embeds tools/_cohort_in.txt into standalone SELECTs for MCP run_query (no WITH).
 */
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));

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

function cohortIn() {
  const raw = fs.readFileSync(path.join(__dirname, '_cohort_in.txt'), 'utf8');
  return raw.replace(/^\uFEFF/, '').trim();
}

function sqlContact(kind, ph) {
  const matchCol =
    kind === 'email'
      ? `'email'::text AS match_type`
      : kind === 'phone'
        ? `'phone'::text AS match_type`
        : `'address'::text AS match_type`;

  let joinCond;
  if (kind === 'email') {
    joinCond = `  AND lower(trim(n.email)) = lower(trim(m.email))
  AND length(trim(lower(COALESCE(n.email, '')))) > 3`;
  } else if (kind === 'phone') {
    joinCond = `  AND length(regexp_replace(COALESCE(n.phone, ''), '[^0-9]', '', 'g')) >= 10
  AND length(regexp_replace(COALESCE(m.phone, ''), '[^0-9]', '', 'g')) >= 10
  AND right(regexp_replace(COALESCE(n.phone, ''), '[^0-9]', '', 'g'), 10)
      = right(regexp_replace(COALESCE(m.phone, ''), '[^0-9]', '', 'g'), 10)`;
  } else {
    joinCond = `  AND length(trim(lower(COALESCE(n.billing_address_json ->> 'line1', '')))) > 5
  AND lower(trim(n.billing_address_json ->> 'line1')) = lower(trim(m.billing_address_json ->> 'line1'))
  AND regexp_replace(lower(trim(COALESCE(n.billing_address_json ->> 'zip', ''))), '[^a-z0-9]', '', 'g')
      = regexp_replace(lower(trim(COALESCE(m.billing_address_json ->> 'zip', ''))), '[^a-z0-9]', '', 'g')
  AND length(regexp_replace(lower(trim(COALESCE(n.billing_address_json ->> 'zip', ''))), '[^a-z0-9]', '', 'g')) >= 3`;
  }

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
  ${matchCol}
FROM dim.charge_customer n
JOIN dim.charge_customer m ON n.id <> m.id
${joinCond}
LEFT JOIN dim.company dc ON dc.chargebee_id = m.id AND dc.current_flag = true
${UNPAID_LATERAL}
WHERE n.id::varchar IN (${ph})`.trim();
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
ORDER BY inv30.new_billing_dollars DESC NULLS LAST, cc.id`.trim();
}

const ph = cohortIn();
fs.writeFileSync(path.join(__dirname, '_mcp_query_contact_email.sql'), sqlContact('email', ph), 'utf8');
fs.writeFileSync(path.join(__dirname, '_mcp_query_contact_phone.sql'), sqlContact('phone', ph), 'utf8');
fs.writeFileSync(path.join(__dirname, '_mcp_query_contact_address.sql'), sqlContact('address', ph), 'utf8');
fs.writeFileSync(path.join(__dirname, '_mcp_query_bad_debt.sql'), sqlBadDebtRecent(20260501), 'utf8');
console.log('Wrote _mcp_query_contact_{email,phone,address}.sql and _mcp_query_bad_debt.sql');
