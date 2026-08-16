-- Monthly clawback pull (one row per charge_credit line) for ALL customers in
-- the month (NO rep filter). fact.charge_credit has NO soldby_rep and NO
-- invoice_id, so the rep is taken from the customer (dim.charge_customer.soldby_rep)
-- as a fallback; the Chargebee export (input/) is the authoritative rep+tag, joined
-- downstream by customer id. amount_cents is positive; clawback = -10% * amount
-- (config.CLAWBACK_RATE). Run on dataSource = "warehouse"; record the result path
-- in manifest.creditsSource. The renderer filters to the 10 plan reps after attribution.

SELECT cr.id, cr.customer_id, co.name AS company, cc.soldby_rep AS rep,
  cr.description, cr.amount_cents, cr.created_dt
FROM fact.charge_credit cr
JOIN dim.charge_customer cc ON cr.customer_id = cc.id
LEFT JOIN dim.company co ON co.chargebee_id = cr.customer_id AND co.current_flag = true
WHERE cr.created_dt BETWEEN 20260501 AND 20260531
ORDER BY cr.customer_id, cr.created_dt;
