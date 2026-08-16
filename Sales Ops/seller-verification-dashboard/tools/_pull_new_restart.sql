-- Rolling 7-day window (no CTEs — MCP run_query rejects WITH).
-- Params: current_date - 7 days through current_date inclusive.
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
      CROSS JOIN (
        SELECT
          to_char(current_date - interval '7 days', 'YYYYMMDD')::int AS df,
          to_char(current_date, 'YYYYMMDD')::int AS dt
      ) win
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
    CROSS JOIN (
      SELECT
        to_char(current_date - interval '7 days', 'YYYYMMDD')::int AS df,
        to_char(current_date, 'YYYYMMDD')::int AS dt
    ) p
    WHERE inv.deleted_flag = false
    GROUP BY inv.customer_id::varchar, p.df, p.dt
  ) s
  CROSS JOIN (
    SELECT
      to_char(current_date - interval '7 days', 'YYYYMMDD')::int AS df,
      to_char(current_date, 'YYYYMMDD')::int AS dt
  ) p
  LEFT JOIN (
    SELECT
      i.customer_id::varchar AS cid,
      COUNT(*) AS ip12
    FROM fact.charge_invoice i
    CROSS JOIN (
      SELECT
        to_char(current_date - interval '7 days', 'YYYYMMDD')::int AS df,
        to_char(current_date, 'YYYYMMDD')::int AS dt
    ) p2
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
ORDER BY cohort.nb DESC NULLS LAST, cc.id;
