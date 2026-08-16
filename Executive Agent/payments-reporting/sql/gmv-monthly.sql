-- Monthly marketplace GMV for payments adoption reporting.
-- Source: dim.auction.close_dt (calendar month). Amounts in USD dollars from cents.
-- Note: matches the historical payments-reporting series (no FX divide). Auction-native
-- usd_rate conversion is intentionally NOT applied here so adoption stays comparable.
--
-- When refreshing via HiBid MCP: run_query on dataSource "warehouse".

SELECT
  TO_CHAR(TO_DATE(a.close_dt::text, 'YYYYMMDD'), 'YYYY-MM') AS year_month,
  ROUND(SUM(a.c_gmv_cents / 100.0)::numeric, 2) AS gmv,
  ROUND(
    SUM((a.c_gmv_cents - COALESCE(a.c_re_gmv_cents, 0)) / 100.0)::numeric,
    2
  ) AS gmv_ex_real_estate
FROM dim.auction a
WHERE a.close_dt BETWEEN 20240101 AND CAST(TO_CHAR(CURRENT_DATE, 'YYYYMMDD') AS integer)
GROUP BY 1
ORDER BY 1;
