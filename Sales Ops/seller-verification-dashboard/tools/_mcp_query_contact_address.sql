SELECT
  n.id::varchar AS new_chargebee_id,
  m.id::varchar AS matched_chargebee_id,
  COALESCE(dc.name, NULLIF(trim(m.billing_address_json ->> 'company'), ''), m.id::varchar) AS matched_company,
  m.email AS matched_email,
  m.phone AS matched_phone,
  CONCAT_WS(', ',
  NULLIF(TRIM(m.billing_address_json ->> 'line1'), ''),
  TRIM(CONCAT_WS(' ',
    NULLIF(TRIM(m.billing_address_json ->> 'city'), ''),
    NULLIF(TRIM(COALESCE(m.billing_address_json ->> 'state_code', m.billing_address_json ->> 'state')), ''),
    NULLIF(TRIM(m.billing_address_json ->> 'zip'), '')
  ))
) AS matched_address,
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

LEFT JOIN LATERAL (
  SELECT
    COALESCE(SUM(inv.amtdue_cents) FILTER (WHERE inv.status IN ('payment_due','not_paid')), 0) / 100.0
      AS matched_unpaid_amount_due_dollars,
    COUNT(*) FILTER (WHERE inv.status IN ('payment_due','not_paid'))::int AS matched_unpaid_invoice_count,
    MIN(inv.created_dt) FILTER (WHERE inv.status IN ('payment_due','not_paid')) AS matched_oldest_unpaid_invoice_dt
  FROM fact.charge_invoice inv
  WHERE inv.customer_id::varchar = m.id AND inv.deleted_flag = false
) u ON true
WHERE n.id::varchar IN ('16682850','12913575','001PP00001cOCUfYAO','001PP00001dwOFvYAM','001PP00001dYGY7YAO','001PP00001dyHNEYA2','001PP00001dyNZ5YAM','001PP00001e0UD5YAM','001PP00001Xh8N0YAJ','16516029','14387479','16774086','18278027','001PP00001dYsobYAC','001PP00001WjENIYA3','001PP00001d1H6IYAU','001PP00001da1jRYAQ','001PP00001eDphvYAC','001PP00001bLonEYAS','001PP00001dcHC9YAM','001PP000012vaecYAA','001PP00001bYKbCYAW','001PP00001CtY1hYAF','001PP00001da4EGYAY','001PP00001dc9BOYAY','001PP00001dmxN1YAI','001PP00001dygtSYAQ','001PP00001dYqJtYAK','001PP00001e151KYAQ','001PP00001eAS9yYAG','16055922','001PP00000zZrABYA0','001PP00001dZNu2YAG','16682768')