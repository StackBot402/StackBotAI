-- Monthly commission billings pull (one row per charge_item line) for ALL
-- customers billed in the month (NO rep filter). Run via the run_query MCP tool
-- on dataSource = "warehouse". Replace the two YYYYMMDD bounds with the target
-- month's first/last day.
--
-- Rep + tier tag are attributed downstream from the Chargebee "Sold By" export
-- (input/), which is authoritative and carries the suffix; the warehouse
-- soldby_rep below is only the fallback. We pull all customers (not just
-- warehouse plan reps) so that customers the warehouse left Unattributed but the
-- export attributes to a plan rep are not missed. The renderer filters to the
-- 10 plan reps after attribution.
-- The result persists to a tool-results file; record its path in the month's
-- cache manifest.json under "billingsSource" (the renderer copies it to
-- billings.json on first run).
--
-- Classification mirrors config.js and .cursor/rules/{revenue-categories,
-- revenue-detail-mappings,00-account-overrides}.mdc.  net_cents/100 is the
-- pre-tax, pre-discount amount per 00-query-conventions.mdc.

SELECT ci.invoice_id, ci.customer_id, co.name AS company, cc.soldby_rep AS rep,
  ci.description, ci.total_cents, ci.discount_cents, ci.net_cents, inv.created_dt AS invoice_dt,
  cc.created_dt AS cust_created_dt, ci.account_id,
  CASE WHEN ca.parent_account_id = 5 THEN 1 ELSE 0 END AS is_gmv,
  CASE
    WHEN ci.account_id = 35 OR (ci.account_id = 137 AND ci.description ~* 'MAGNETIC STRIPE READER|MA20 CABLE|MAGNETIC ANTENNA MOUNT|RF MODEM|HMA6') THEN 'Other-Hardware'
    -- Named ad packages classified by description (no dedicated Advertising
    -- account yet) -> Fixed Ads, 10% like other advertising. Mirrors config.FIXED_ADS_DESC_RE.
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
WHERE inv.created_dt BETWEEN 20260501 AND 20260531
  AND ci.voided_flag = false AND ci.deleted_flag = false AND inv.deleted_flag = false
ORDER BY ci.customer_id, ci.invoice_id, ci.id;
