/** Date windows for marketplace churn refresh queries (AS_OF = inclusive Saturday YYYYMMDD). */
function ymdAddDays(yyyymmdd, delta) {
  const s = String(yyyymmdd);
  const d = new Date(+s.slice(0, 4), +s.slice(4, 6) - 1, +s.slice(6, 8));
  d.setDate(d.getDate() + delta);
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return +`${y}${m}${day}`;
}

function buildWindows(asOfYmd) {
  return {
    asOf: asOfYmd,
    t12Start: ymdAddDays(asOfYmd, -364),
    t90Start: ymdAddDays(asOfYmd, -89),
    prior90Start: ymdAddDays(asOfYmd, -179),
    prior90End: ymdAddDays(asOfYmd, -90),
    payfailStart: ymdAddDays(asOfYmd, -59),
    swMtdStart: +`${String(asOfYmd).slice(0, 6)}01`,
    swPrevStart: +`${String(asOfYmd).slice(0, 6)}01` - 100, // prior month 1st via Date
  };
}

function priorMonthBounds(asOfYmd) {
  const s = String(asOfYmd);
  const y = +s.slice(0, 4);
  const mo = +s.slice(4, 6);
  const prevEnd = new Date(y, mo - 1, 0);
  const prevStart = new Date(prevEnd.getFullYear(), prevEnd.getMonth(), 1);
  const fmt = (d) =>
    +`${d.getFullYear()}${String(d.getMonth() + 1).padStart(2, '0')}${String(d.getDate()).padStart(2, '0')}`;
  return { prevStart: fmt(prevStart), prevEnd: fmt(prevEnd) };
}

function mtdProrate(asOfYmd) {
  const s = String(asOfYmd);
  const y = +s.slice(0, 4);
  const mo = +s.slice(4, 6);
  const day = +s.slice(6, 8);
  const dim = new Date(y, mo, 0).getDate();
  return { day, dim };
}

function buildQueries(asOfYmd) {
  const w = buildWindows(asOfYmd);
  const pm = priorMonthBounds(asOfYmd);
  const { day, dim } = mtdProrate(asOfYmd);

  return {
    windows: w,
    billing: `SELECT ci.customer_id, COALESCE(cc.soldby_rep, 'Unattributed') AS soldby_rep, MAX(co.name) AS seller_name, SUM(ci.net_cents)::bigint AS cents_t12m FROM fact.charge_item ci JOIN fact.charge_invoice inv ON ci.invoice_id = inv.id AND inv.deleted_flag = false JOIN dim.charge_account ca ON ci.account_id = ca.id LEFT JOIN dim.charge_customer cc ON cc.id = ci.customer_id LEFT JOIN dim.company co ON co.chargebee_id = ci.customer_id AND co.current_flag = true WHERE ci.voided_flag = false AND ci.deleted_flag = false AND ca.category = 'Marketplace' AND inv.created_dt BETWEEN ${w.t12Start} AND ${w.asOf} GROUP BY ci.customer_id, cc.soldby_rep HAVING SUM(ci.net_cents) >= 2500000 ORDER BY cents_t12m DESC`,
    mrr: `SELECT sq.customer_id, COALESCE(SUM(CASE WHEN inv.created_dt BETWEEN ${w.t90Start} AND ${w.asOf} THEN ci.net_cents ELSE 0 END),0)::bigint AS m90, COALESCE(SUM(CASE WHEN inv.created_dt BETWEEN ${w.prior90Start} AND ${w.prior90End} THEN ci.net_cents ELSE 0 END),0)::bigint AS mp90 FROM ( SELECT ci.customer_id FROM fact.charge_item ci JOIN fact.charge_invoice inv ON ci.invoice_id = inv.id AND inv.deleted_flag = false JOIN dim.charge_account ca ON ci.account_id = ca.id WHERE ci.voided_flag = false AND ci.deleted_flag = false AND ca.category = 'Marketplace' AND inv.created_dt BETWEEN ${w.t12Start} AND ${w.asOf} GROUP BY ci.customer_id HAVING SUM(ci.net_cents) >= 2500000 ) sq JOIN fact.charge_item ci ON ci.customer_id = sq.customer_id AND ci.voided_flag = false AND ci.deleted_flag = false JOIN fact.charge_invoice inv ON ci.invoice_id = inv.id AND inv.deleted_flag = false JOIN dim.charge_account ca ON ci.account_id = ca.id AND ca.category = 'Marketplace' WHERE inv.created_dt BETWEEN ${w.prior90Start} AND ${w.asOf} GROUP BY sq.customer_id ORDER BY sq.customer_id`,
    auction: `SELECT co.chargebee_id AS customer_id, co.source_id::int AS source_id, MAX(CASE WHEN a.close_dt <= ${w.asOf} THEN a.close_dt END) AS last_close_dt, COUNT(DISTINCT CASE WHEN a.close_dt BETWEEN ${w.t12Start} AND ${w.asOf} THEN a.id END)::int AS n12, COUNT(DISTINCT CASE WHEN a.close_dt BETWEEN ${w.t90Start} AND ${w.asOf} THEN a.id END)::int AS n90, COUNT(DISTINCT CASE WHEN a.close_dt BETWEEN ${w.prior90Start} AND ${w.prior90End} THEN a.id END)::int AS np90, COALESCE(SUM(CASE WHEN a.close_dt BETWEEN ${w.t90Start} AND ${w.asOf} THEN a.c_gmv_hibid_cents::numeric / NULLIF(a.usd_rate,0) ELSE 0 END),0)::bigint AS g90, COALESCE(SUM(CASE WHEN a.close_dt BETWEEN ${w.prior90Start} AND ${w.prior90End} THEN a.c_gmv_hibid_cents::numeric / NULLIF(a.usd_rate,0) ELSE 0 END),0)::bigint AS gp90 FROM ( SELECT ci.customer_id FROM fact.charge_item ci JOIN fact.charge_invoice inv ON ci.invoice_id = inv.id AND inv.deleted_flag = false JOIN dim.charge_account ca ON ci.account_id = ca.id WHERE ci.voided_flag = false AND ci.deleted_flag = false AND ca.category = 'Marketplace' AND inv.created_dt BETWEEN ${w.t12Start} AND ${w.asOf} GROUP BY ci.customer_id HAVING SUM(ci.net_cents) >= 2500000 ) sq JOIN dim.company co ON co.chargebee_id = sq.customer_id AND co.current_flag = true JOIN dim.auction a ON a.company_src_id = co.source_id GROUP BY co.chargebee_id, co.source_id`,
    payfail: `SELECT inv.customer_id, COUNT(*)::int AS n FROM fact.charge_invoice inv WHERE inv.deleted_flag = false AND inv.pay_fail_amt > 0 AND inv.created_dt BETWEEN ${w.payfailStart} AND ${w.asOf} GROUP BY inv.customer_id ORDER BY inv.customer_id`,
    churned: `SELECT t.customer_id, COALESCE(cc.soldby_rep, 'Unattributed') AS rep, co.name, t.last_dt, t.first_dt, t.t12m_cents FROM ( SELECT ci.customer_id, MAX(inv.created_dt) AS last_dt, MIN(inv.created_dt) AS first_dt, SUM(ci.net_cents)::bigint AS t12m_cents FROM fact.charge_item ci JOIN fact.charge_invoice inv ON ci.invoice_id = inv.id AND inv.deleted_flag = false JOIN dim.charge_account ca ON ci.account_id = ca.id WHERE ci.voided_flag = false AND ci.deleted_flag = false AND ca.category = 'Marketplace' AND inv.created_dt BETWEEN ${w.t12Start} AND ${w.asOf} GROUP BY ci.customer_id HAVING MAX(inv.created_dt) < ${w.t90Start} AND SUM(ci.net_cents) >= 200000 ) t LEFT JOIN dim.charge_customer cc ON cc.id = t.customer_id LEFT JOIN dim.company co ON co.chargebee_id = t.customer_id AND co.current_flag = true ORDER BY t.t12m_cents DESC`,
    company: `SELECT DISTINCT co.chargebee_id::text AS cid, co.name FROM dim.company co WHERE co.current_flag = true AND co.chargebee_id IN ( SELECT ci.customer_id FROM fact.charge_item ci JOIN fact.charge_invoice inv ON ci.invoice_id = inv.id AND inv.deleted_flag = false JOIN dim.charge_account ca ON ci.account_id = ca.id WHERE ci.voided_flag = false AND ci.deleted_flag = false AND ca.category = 'Marketplace' AND inv.created_dt BETWEEN ${w.t12Start} AND ${w.asOf} GROUP BY ci.customer_id HAVING SUM(ci.net_cents) >= 2500000 UNION SELECT t.customer_id FROM ( SELECT ci.customer_id FROM fact.charge_item ci JOIN fact.charge_invoice inv ON ci.invoice_id = inv.id AND inv.deleted_flag = false JOIN dim.charge_account ca ON ci.account_id = ca.id WHERE ci.voided_flag = false AND ci.deleted_flag = false AND ca.category = 'Marketplace' AND inv.created_dt BETWEEN ${w.t12Start} AND ${w.asOf} GROUP BY ci.customer_id HAVING MAX(inv.created_dt) < ${w.t90Start} AND SUM(ci.net_cents) >= 200000 ) t ) ORDER BY 1`,
    softwareMrr: `SELECT flt.customer_id, flt.sw_this AS software_mrr_this_month_cents, flt.sw_prev AS software_mrr_prev_month_cents, (SELECT SUM(s.max_q)::int FROM ( SELECT MAX(ci.quantity_amt) AS max_q FROM fact.charge_item ci JOIN fact.charge_invoice inv ON ci.invoice_id = inv.id AND inv.deleted_flag = false JOIN dim.charge_account ca ON ci.account_id = ca.id JOIN dim.charge_subscription cs ON ci.subscription_id = cs.id WHERE ci.customer_id = flt.customer_id AND ci.voided_flag = false AND ci.deleted_flag = false AND ca.id IN (24, 32) AND cs.active_flag = true AND inv.id = ( SELECT inv_pick.id FROM fact.charge_item ci2 JOIN fact.charge_invoice inv_pick ON ci2.invoice_id = inv_pick.id AND inv_pick.deleted_flag = false JOIN dim.charge_account ca2 ON ci2.account_id = ca2.id JOIN dim.charge_subscription cs2 ON ci2.subscription_id = cs2.id WHERE ci2.customer_id = flt.customer_id AND ci2.voided_flag = false AND ci2.deleted_flag = false AND ca2.id IN (24, 32) AND cs2.active_flag = true AND inv_pick.created_dt <= ${w.asOf} ORDER BY inv_pick.created_dt DESC, inv_pick.id DESC LIMIT 1 ) GROUP BY ca.id ) s ) AS af_users_this_month, (SELECT SUM(s.max_q)::int FROM ( SELECT MAX(ci.quantity_amt) AS max_q FROM fact.charge_item ci JOIN fact.charge_invoice inv ON ci.invoice_id = inv.id AND inv.deleted_flag = false JOIN dim.charge_account ca ON ci.account_id = ca.id WHERE ci.customer_id = flt.customer_id AND ci.voided_flag = false AND ci.deleted_flag = false AND ca.id IN (24, 32) AND inv.id = ( SELECT inv_pick.id FROM fact.charge_item ci2 JOIN fact.charge_invoice inv_pick ON ci2.invoice_id = inv_pick.id AND inv_pick.deleted_flag = false JOIN dim.charge_account ca2 ON ci2.account_id = ca2.id WHERE ci2.customer_id = flt.customer_id AND ci2.voided_flag = false AND ci2.deleted_flag = false AND ca2.id IN (24, 32) AND inv_pick.created_dt BETWEEN ${pm.prevStart} AND ${pm.prevEnd} ORDER BY inv_pick.created_dt DESC, inv_pick.id DESC LIMIT 1 ) GROUP BY ca.id ) s ) AS af_users_prev_month FROM ( SELECT ci.customer_id, SUM(CASE WHEN inv.created_dt BETWEEN ${pm.prevStart} AND ${pm.prevEnd} THEN ci.net_cents ELSE 0 END)::bigint AS sw_prev, SUM(CASE WHEN inv.created_dt BETWEEN ${w.swMtdStart} AND ${w.asOf} THEN ci.net_cents ELSE 0 END)::bigint AS sw_this FROM fact.charge_item ci JOIN fact.charge_invoice inv ON ci.invoice_id = inv.id AND inv.deleted_flag = false JOIN dim.charge_account ca ON ci.account_id = ca.id AND ca.category = 'Software' WHERE ci.voided_flag = false AND ci.deleted_flag = false GROUP BY ci.customer_id ) flt WHERE flt.sw_prev > 50000 AND flt.sw_this::numeric < flt.sw_prev::numeric * 0.80 * (${day}::numeric / ${dim}::numeric) ORDER BY flt.sw_prev DESC`,
    mtdProrate: { day, dim },
    priorMonth: pm,
  };
}

module.exports = { buildQueries, buildWindows, priorMonthBounds, mtdProrate, ymdAddDays };

if (require.main === module) {
  const asOf = +(process.argv[2] || 20260614);
  console.log(JSON.stringify(buildQueries(asOf), null, 2));
}
