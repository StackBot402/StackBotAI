-- Software MRR + AF seats — calendar PRIOR MONTH (full) vs ACTIVE SUBSCRIPTION snapshot (as of AS_OF).
-- Keep AS_OF and month bounds in sync with generate_churn_report.js AS_OF_YYYYMMDD.
--
-- AS_OF (inclusive YYYYMMDD): 20260614
-- → prior month: 20260501 .. 20260531
-- → this month software MTD: 20260601 .. 20260614
-- → mtd_prorate: 14/30
--
-- AF seats — "what is set to change"
--   af_users_this_month (JSON column name): ACTIVE SUBSCRIPTION view
--     = Pick the latest invoice with created_dt <= AS_OF that has at least one AF line (accounts 24 or 32)
--       tied to dim.charge_subscription.active_flag = true. On THAT invoice only, for each account 24/32,
--       take MAX(quantity_amt) among rows whose subscription_id is still ACTIVE — sum those MAXes.
--     This reflects current Chargebee subscription state as expressed on the most recent qualifying bill.
--   af_users_prev_month: HISTORICAL PRIOR MONTH
--     = Latest invoice dated entirely in the prior calendar month with AF lines 24/32; same MAX-per-account
--       SUM on that invoice (no active_flag filter — “what last month’s bill showed”).
--
-- Row filter unchanged: prior Software month > $500 AND MTD < 80% × prorated prior.

SELECT
  flt.customer_id,
  flt.sw_this AS software_mrr_this_month_cents,
  flt.sw_prev AS software_mrr_prev_month_cents,

  (SELECT SUM(s.max_q)::int
   FROM (
     SELECT MAX(ci.quantity_amt) AS max_q
     FROM fact.charge_item ci
     JOIN fact.charge_invoice inv ON ci.invoice_id = inv.id AND inv.deleted_flag = false
     JOIN dim.charge_account ca ON ci.account_id = ca.id
     JOIN dim.charge_subscription cs ON ci.subscription_id = cs.id
     WHERE ci.customer_id = flt.customer_id
       AND ci.voided_flag = false
       AND ci.deleted_flag = false
       AND ca.id IN (24, 32)
       AND cs.active_flag = true
       AND inv.id = (
         SELECT inv_pick.id
         FROM fact.charge_item ci2
         JOIN fact.charge_invoice inv_pick ON ci2.invoice_id = inv_pick.id AND inv_pick.deleted_flag = false
         JOIN dim.charge_account ca2 ON ci2.account_id = ca2.id
         JOIN dim.charge_subscription cs2 ON ci2.subscription_id = cs2.id
        WHERE ci2.customer_id = flt.customer_id
          AND ci2.voided_flag = false
          AND ci2.deleted_flag = false
          AND ca2.id IN (24, 32)
          AND cs2.active_flag = true
          AND inv_pick.created_dt <= 20260614
        ORDER BY inv_pick.created_dt DESC, inv_pick.id DESC
        LIMIT 1
      )
    GROUP BY ca.id
  ) s
  ) AS af_users_this_month,

  (SELECT SUM(s.max_q)::int
   FROM (
     SELECT MAX(ci.quantity_amt) AS max_q
     FROM fact.charge_item ci
     JOIN fact.charge_invoice inv ON ci.invoice_id = inv.id AND inv.deleted_flag = false
     JOIN dim.charge_account ca ON ci.account_id = ca.id
     WHERE ci.customer_id = flt.customer_id
       AND ci.voided_flag = false
       AND ci.deleted_flag = false
       AND ca.id IN (24, 32)
       AND inv.id = (
         SELECT inv_pick.id
         FROM fact.charge_item ci2
         JOIN fact.charge_invoice inv_pick ON ci2.invoice_id = inv_pick.id AND inv_pick.deleted_flag = false
         JOIN dim.charge_account ca2 ON ci2.account_id = ca2.id
         WHERE ci2.customer_id = flt.customer_id
           AND ci2.voided_flag = false
           AND ci2.deleted_flag = false
          AND ca2.id IN (24, 32)
          AND inv_pick.created_dt BETWEEN 20260501 AND 20260531
        ORDER BY inv_pick.created_dt DESC, inv_pick.id DESC
        LIMIT 1
      )
    GROUP BY ca.id
  ) s
  ) AS af_users_prev_month

FROM (
  SELECT
    ci.customer_id,
    SUM(
      CASE
        WHEN inv.created_dt BETWEEN 20260501 AND 20260531 THEN ci.net_cents
        ELSE 0
      END
    )::bigint AS sw_prev,
    SUM(
      CASE
        WHEN inv.created_dt BETWEEN 20260601 AND 20260614 THEN ci.net_cents
        ELSE 0
      END
    )::bigint AS sw_this
  FROM fact.charge_item ci
  JOIN fact.charge_invoice inv ON ci.invoice_id = inv.id AND inv.deleted_flag = false
  JOIN dim.charge_account ca ON ci.account_id = ca.id AND ca.category = 'Software'
  WHERE ci.voided_flag = false
    AND ci.deleted_flag = false
  GROUP BY ci.customer_id
) flt
WHERE flt.sw_prev > 50000
  AND flt.sw_this::numeric < flt.sw_prev::numeric * 0.80 * (14::numeric / 30::numeric)
ORDER BY flt.sw_prev DESC
