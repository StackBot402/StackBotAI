-- Bad debt write-off pull (run TWO queries each month; both run on
-- dataSource = "warehouse"). Feeds the "going-forward only" clawback: an
-- account newly flagged bad_debt_flag=true has commission clawed back on its
-- UNPAID invoices only, at each rep's normal category rate. See
-- loadBadDebtWriteoffs() in src/build_report.js and the README Clawback
-- section for the full mechanics (bad_debt_seen.json tracks which customer
-- ids have already been accounted for, so each account only triggers once).

-- Query A — record the full JSON result inline as manifest.badDebtFlaggedCustomerIds
-- (small, ~250-300 rows; this is the state build_report.js diffs against
-- output/bad_debt_seen.json to find newly-flagged accounts this month).
SELECT id AS customer_id FROM dim.charge_customer WHERE bad_debt_flag = true ORDER BY id;

-- Query B — record the result path in manifest.badDebtSource. One row per
-- unpaid-BALANCE invoice line item for EVERY currently-flagged customer (not
-- just new ones — build_report.js filters down to newly-flagged customer ids
-- itself). Categorization mirrors billings.sql exactly.
--
-- IMPORTANT: filters on the DOLLAR balance (billed_cents > paid_cents), NOT
-- invoice status. Status is unreliable here — some bad-debt invoices are
-- marked status='paid' with paid_cents = 0 (e.g. written off through a
-- workflow that closes the invoice without actually collecting), so a
-- status-based filter silently misses real uncollected balances. Also
-- prorates for PARTIALLY paid invoices: uncollected_net_cents scales each
-- line's net_cents by the invoice's uncollected fraction
-- (billed_cents - paid_cents) / billed_cents, so we only claw back the
-- portion that was genuinely never collected, not the full original line
-- amount when some of it was actually paid.
SELECT ci.invoice_id, ci.customer_id, co.name AS company, cc.soldby_rep AS rep,
  ci.description, ci.net_cents, inv.billed_cents, inv.paid_cents,
  ROUND(ci.net_cents::numeric * (inv.billed_cents - inv.paid_cents)::numeric / NULLIF(inv.billed_cents,0)::numeric) AS uncollected_net_cents,
  inv.status AS invoice_status, inv.created_dt AS invoice_dt,
  cc.created_dt AS cust_created_dt, ci.account_id,
  CASE WHEN ca.parent_account_id = 5 THEN 1 ELSE 0 END AS is_gmv,
  CASE
    WHEN ci.account_id = 35 OR (ci.account_id = 137 AND ci.description ~* 'MAGNETIC STRIPE READER|MA20 CABLE|MAGNETIC ANTENNA MOUNT|RF MODEM|HMA6') THEN 'Other-Hardware'
    WHEN ci.description ~* 'onboarding success' THEN 'Fixed Ads'
    WHEN ca.id IN (169,73,70,168,232) THEN 'Featured Ads'
    WHEN (ca.category = 'Advertising' OR ca.id = 298) THEN 'Fixed Ads'
    WHEN (ca.category = 'Marketplace' OR ca.id = 61) AND ca.id <> 298 THEN 'Marketplace'
    WHEN ca.category = 'Software' THEN 'Software'
    ELSE 'Other'
  END AS category
FROM fact.charge_item ci
JOIN fact.charge_invoice inv ON ci.invoice_id = inv.id
JOIN dim.charge_customer cc ON ci.customer_id = cc.id
JOIN dim.charge_account ca ON ci.account_id = ca.id
LEFT JOIN dim.company co ON co.chargebee_id = ci.customer_id AND co.current_flag = true
WHERE cc.bad_debt_flag = true
  AND inv.billed_cents > inv.paid_cents
  AND ci.voided_flag = false AND ci.deleted_flag = false AND inv.deleted_flag = false
ORDER BY ci.customer_id, ci.invoice_id, ci.id;
