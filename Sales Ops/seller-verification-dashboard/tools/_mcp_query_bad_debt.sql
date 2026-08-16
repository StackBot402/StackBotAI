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
    AND inv.created_dt >= 20260501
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
ORDER BY inv30.new_billing_dollars DESC NULLS LAST, cc.id