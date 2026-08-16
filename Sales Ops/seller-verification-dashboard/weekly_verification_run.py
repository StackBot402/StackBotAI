#!/usr/bin/env python3
"""
Pull warehouse cache + optional Claude web checks + render weekly Chargebee verification.

Matches Sales Ops convention: reporting weeks run Sunday → Saturday (inclusive).

Examples:
  python weekly_verification_run.py
  python weekly_verification_run.py --week-start 20260511 --skip-web
  python weekly_verification_run.py --rolling-through-today --skip-report --skip-web

Requires WAREHOUSE_DB_* in .env (same as main.py). Set ANTHROPIC_API_KEY for web_search (--skip-web to omit).

Without Python: run ``npm install`` then ``node tools/weekly_verification_run.mjs`` (see README).
"""

from __future__ import annotations

import json
import shutil
import subprocess
from datetime import date, timedelta
from decimal import Decimal
from pathlib import Path
from typing import Any

import click
import psycopg2
import psycopg2.extras

import config
from checks.web_presence import check_web_presence_batch_chargebee

ROOT = Path(__file__).resolve().parent
CACHE_DIR = config.CACHE_DIR
NODE_REPORT = ROOT / "tools" / "weekly_report.js"


def _sanitize(value: Any) -> Any:
    if isinstance(value, Decimal):
        return float(value)
    return value


def _rows_to_dicts(rows: list) -> list[dict]:
    out = []
    for r in rows:
        d = {k: _sanitize(v) for k, v in dict(r).items()}
        out.append(d)
    return out


def completed_week_sun_sat(ref: date | None = None) -> tuple[int, int]:
    """Return (df, dt) YYYYMMDD for Sunday through Saturday of the last completed Sat-relative week."""
    ref = ref or date.today()
    sat = ref - timedelta(days=(ref.weekday() - 5) % 7)
    sun = sat - timedelta(days=6)
    return int(sun.strftime("%Y%m%d")), int(sat.strftime("%Y%m%d"))


def invoice_window_rolling_7d() -> tuple[int, int]:
    """Rolling ~7 days inclusive ending today (warehouse invoice activity window)."""
    t = date.today()
    dt = int(t.strftime("%Y%m%d"))
    df = int((t - timedelta(days=7)).strftime("%Y%m%d"))
    return df, dt


def sql_new_restart(df: int, dt: int) -> str:
    """Invoice-driven NEW / RESTART cohort for [df, dt] inclusive (no WITH — MCP-safe pattern)."""
    return f"""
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
      CROSS JOIN ( SELECT {df} AS df, {dt} AS dt ) win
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
    CROSS JOIN ( SELECT {df} AS df, {dt} AS dt ) p
    WHERE inv.deleted_flag = false
    GROUP BY inv.customer_id::varchar, p.df, p.dt
  ) s
  CROSS JOIN ( SELECT {df} AS df, {dt} AS dt ) p
  LEFT JOIN (
    SELECT
      i.customer_id::varchar AS cid,
      COUNT(*) AS ip12
    FROM fact.charge_invoice i
    CROSS JOIN ( SELECT {df} AS df, {dt} AS dt ) p2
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
ORDER BY cohort.nb DESC NULLS LAST, cc.id
"""


MATCHED_ADDR_EXPR = """CONCAT_WS(', ',
  NULLIF(TRIM(m.billing_address_json ->> 'line1'), ''),
  TRIM(CONCAT_WS(' ',
    NULLIF(TRIM(m.billing_address_json ->> 'city'), ''),
    NULLIF(TRIM(COALESCE(m.billing_address_json ->> 'state_code', m.billing_address_json ->> 'state')), ''),
    NULLIF(TRIM(m.billing_address_json ->> 'zip'), '')
  ))
)"""


UNPAID_LATERAL = """
LEFT JOIN LATERAL (
  SELECT
    COALESCE(SUM(inv.amtdue_cents) FILTER (WHERE inv.status IN ('payment_due','not_paid')), 0) / 100.0
      AS matched_unpaid_amount_due_dollars,
    COUNT(*) FILTER (WHERE inv.status IN ('payment_due','not_paid'))::int AS matched_unpaid_invoice_count,
    MIN(inv.created_dt) FILTER (WHERE inv.status IN ('payment_due','not_paid')) AS matched_oldest_unpaid_invoice_dt
  FROM fact.charge_invoice inv
  WHERE inv.customer_id::varchar = m.id AND inv.deleted_flag = false
) u ON true
"""


def _contact_email_sql(placeholders: str) -> str:
    return f"""
SELECT
  n.id::varchar AS new_chargebee_id,
  m.id::varchar AS matched_chargebee_id,
  COALESCE(dc.name, NULLIF(trim(m.billing_address_json ->> 'company'), ''), m.id::varchar) AS matched_company,
  m.email AS matched_email,
  m.phone AS matched_phone,
  {MATCHED_ADDR_EXPR} AS matched_address,
  COALESCE(m.bad_debt_flag, false) AS matched_bad_debt_flag,
  COALESCE(u.matched_unpaid_amount_due_dollars, 0) AS matched_unpaid_amount_due_dollars,
  COALESCE(u.matched_unpaid_invoice_count, 0) AS matched_unpaid_invoice_count,
  u.matched_oldest_unpaid_invoice_dt AS matched_oldest_unpaid_invoice_dt,
  COALESCE(m.unbilled_cents, 0) / 100.0 AS matched_unbilled_dollars,
  'email'::text AS match_type
FROM dim.charge_customer n
JOIN dim.charge_customer m ON n.id <> m.id
  AND lower(trim(n.email)) = lower(trim(m.email))
  AND length(trim(lower(COALESCE(n.email, '')))) > 3
LEFT JOIN dim.company dc ON dc.chargebee_id = m.id AND dc.current_flag = true
{UNPAID_LATERAL}
WHERE n.id::varchar IN ({placeholders})
"""


def _contact_phone_sql(placeholders: str) -> str:
    return f"""
SELECT
  n.id::varchar AS new_chargebee_id,
  m.id::varchar AS matched_chargebee_id,
  COALESCE(dc.name, NULLIF(trim(m.billing_address_json ->> 'company'), ''), m.id::varchar) AS matched_company,
  m.email AS matched_email,
  m.phone AS matched_phone,
  {MATCHED_ADDR_EXPR} AS matched_address,
  COALESCE(m.bad_debt_flag, false) AS matched_bad_debt_flag,
  COALESCE(u.matched_unpaid_amount_due_dollars, 0) AS matched_unpaid_amount_due_dollars,
  COALESCE(u.matched_unpaid_invoice_count, 0) AS matched_unpaid_invoice_count,
  u.matched_oldest_unpaid_invoice_dt AS matched_oldest_unpaid_invoice_dt,
  COALESCE(m.unbilled_cents, 0) / 100.0 AS matched_unbilled_dollars,
  'phone'::text AS match_type
FROM dim.charge_customer n
JOIN dim.charge_customer m ON n.id <> m.id
  AND length(regexp_replace(COALESCE(n.phone, ''), '[^0-9]', '', 'g')) >= 10
  AND length(regexp_replace(COALESCE(m.phone, ''), '[^0-9]', '', 'g')) >= 10
  AND right(regexp_replace(COALESCE(n.phone, ''), '[^0-9]', '', 'g'), 10)
      = right(regexp_replace(COALESCE(m.phone, ''), '[^0-9]', '', 'g'), 10)
LEFT JOIN dim.company dc ON dc.chargebee_id = m.id AND dc.current_flag = true
{UNPAID_LATERAL}
WHERE n.id::varchar IN ({placeholders})
"""


def _contact_address_sql(placeholders: str) -> str:
    return f"""
SELECT
  n.id::varchar AS new_chargebee_id,
  m.id::varchar AS matched_chargebee_id,
  COALESCE(dc.name, NULLIF(trim(m.billing_address_json ->> 'company'), ''), m.id::varchar) AS matched_company,
  m.email AS matched_email,
  m.phone AS matched_phone,
  {MATCHED_ADDR_EXPR} AS matched_address,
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
{UNPAID_LATERAL}
WHERE n.id::varchar IN ({placeholders})
"""


def fetch_contact_matches(cur, cohort_ids: list[str]) -> list[dict]:
    if not cohort_ids:
        return []
    ph = ",".join(["%s"] * len(cohort_ids))
    matches: list[dict] = []
    for factory in (_contact_email_sql, _contact_phone_sql, _contact_address_sql):
        cur.execute(factory(ph), cohort_ids)
        matches.extend(_rows_to_dicts(cur.fetchall()))
    return matches


def sql_bad_debt_recent(dt30: int) -> str:
    return f"""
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
    AND inv.created_dt >= {dt30}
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
"""


def format_period_label(df: int, dt: int, *, rolling: bool = False) -> str:
    def parse(x: int) -> date:
        s = str(x)
        return date(int(s[:4]), int(s[4:6]), int(s[6:8]))

    a, b = parse(df), parse(dt)
    span = f"{a.strftime('%b')} {a.day} – {b.strftime('%b')} {b.day}, {b.year}"
    if rolling:
        return f"{span} (rolling 7d)"
    return f"{span} (Sun–Sat)" if df <= dt else f"{df}–{dt}"


def write_contact_envelope(path: Path, matches: list[dict], df: int, dt: int) -> None:
    payload = {
        "_description": (
            "Cross-account matches: dim.charge_customer (different chargebee_id) shares "
            "email, phone, or address (line1+zip) with this period's new/restart customers."
        ),
        "_generated_dt": int(date.today().strftime("%Y%m%d")),
        "_period": f"{df}-{dt}",
        "_field_definitions": {
            "matched_unpaid_amount_due_dollars": (
                "Sum of amtdue_cents on invoices where status IN ('payment_due','not_paid')."
            ),
            "matched_unpaid_invoice_count": "Number of unpaid invoices contributing to the above.",
            "matched_oldest_unpaid_invoice_dt": "YYYYMMDD of the oldest unpaid invoice.",
            "matched_unbilled_dollars": "dim.charge_customer.unbilled_cents / 100 — not past-due debt.",
        },
        "matches": matches,
    }
    path.write_text(json.dumps(payload, indent=2), encoding="utf-8")


def merge_web_presence_cache(cache_path: Path, fresh: dict[str, dict]) -> None:
    prev = {}
    if cache_path.exists():
        try:
            prev = json.loads(cache_path.read_text(encoding="utf-8"))
        except json.JSONDecodeError:
            prev = {}
    results = prev.get("results") if isinstance(prev.get("results"), dict) else {}
    results.update(fresh)
    out = {
        "_description": (
            "Web presence + reputation (Claude web_search). Keyed by chargebee_id. "
            "Updated incrementally by weekly_verification_run.py."
        ),
        "_generated_dt": int(date.today().strftime("%Y%m%d")),
        "_search_method": "Anthropic Messages API + web_search tool",
        "_confidence_levels": "legitimate | uncertain | suspicious",
        "results": results,
    }
    cache_path.write_text(json.dumps(out, indent=2), encoding="utf-8")


@click.command()
@click.option(
    "--week-start",
    type=int,
    default=None,
    help="YYYYMMDD Sunday beginning the report week (default: last completed Sun–Sat week)",
)
@click.option(
    "--rolling-through-today",
    is_flag=True,
    help="Use rolling 7-day invoice window ending today instead of calendar week",
)
@click.option(
    "--skip-web",
    is_flag=True,
    help="Skip Claude web_search (faster; LOW/HIGH web signals will not refresh)",
)
@click.option("--web-throttle", default=1.0, type=float, help="Seconds between Anthropic calls")
@click.option("--skip-report", is_flag=True, help="Stop after cache JSON (no node weekly_report.js)")
def main(
    week_start: int | None,
    rolling_through_today: bool,
    skip_web: bool,
    web_throttle: float,
    skip_report: bool,
) -> None:
    """Pull verification caches from warehouse and render the weekly HTML/CSV."""
    if not config.db_configured("WAREHOUSE"):
        raise click.ClickException(
            "WAREHOUSE_DB_* not set in .env — configure warehouse credentials first."
        )

    if rolling_through_today:
        df, dt = invoice_window_rolling_7d()
    elif week_start:
        sun = week_start
        s = str(sun)
        d0 = date(int(s[:4]), int(s[4:6]), int(s[6:8]))
        sat = d0 + timedelta(days=6)
        df, dt = sun, int(sat.strftime("%Y%m%d"))
    else:
        df, dt = completed_week_sun_sat()

    click.echo(f"Invoice window: {df} → {dt} ({format_period_label(df, dt, rolling=rolling_through_today)})")

    conn = psycopg2.connect(connect_timeout=30, **config.get_db_dsn("WAREHOUSE"))
    try:
        conn.autocommit = True
        cur = conn.cursor(cursor_factory=psycopg2.extras.RealDictCursor)

        cur.execute(sql_new_restart(df, dt))
        new_restart = _rows_to_dicts(cur.fetchall())
        out_nr = CACHE_DIR / "new_restart_customers.json"
        out_nr.write_text(json.dumps(new_restart, indent=2), encoding="utf-8")
        click.echo(f"  new_restart_customers.json  ({len(new_restart)} rows)")

        cohort_ids = [str(r["chargebee_id"]) for r in new_restart]
        matches = fetch_contact_matches(cur, cohort_ids)
        write_contact_envelope(CACHE_DIR / "contact_matches.json", matches, df, dt)
        click.echo(f"  contact_matches.json  ({len(matches)} rows)")

        ref = date.today()
        dt30 = int((ref - timedelta(days=30)).strftime("%Y%m%d"))
        cur.execute(sql_bad_debt_recent(dt30))
        bad_debt = _rows_to_dicts(cur.fetchall())
        (CACHE_DIR / "bad_debt_recent_billing.json").write_text(
            json.dumps(bad_debt, indent=2), encoding="utf-8"
        )
        click.echo(f"  bad_debt_recent_billing.json  ({len(bad_debt)} rows)")

        run_web = not skip_web
        if run_web:
            sellers_nr = [
                {
                    "chargebee_id": r["chargebee_id"],
                    "name": r.get("name") or "",
                    "city": r.get("city") or "",
                    "state": r.get("state") or "",
                }
                for r in new_restart
            ]
            sellers_bd = [
                {
                    "chargebee_id": r["chargebee_id"],
                    "name": r.get("display_name") or "",
                    "city": r.get("city") or "",
                    "state": r.get("state") or "",
                }
                for r in bad_debt
            ]
            seen: set[str] = set()
            combined = []
            for s in sellers_nr + sellers_bd:
                cb = str(s["chargebee_id"])
                if cb in seen:
                    continue
                seen.add(cb)
                combined.append(s)
            click.echo(f"  web_presence.json  (Anthropic, {len(combined)} sellers) …")
            fresh = check_web_presence_batch_chargebee(combined, throttle_seconds=web_throttle)
            merge_web_presence_cache(CACHE_DIR / "web_presence.json", fresh)
            click.echo("  web_presence.json  updated")
        else:
            click.echo("  web_presence.json  skipped (--skip-web)")

    finally:
        conn.close()

    if skip_report:
        click.echo("Skipping weekly_report.js (--skip-report)")
        return

    node = shutil.which("node")
    if not node:
        raise click.ClickException("node not found on PATH — install Node or run weekly_report.js manually")

    label = format_period_label(df, dt, rolling=rolling_through_today)
    cmd = [node, str(NODE_REPORT), "--period", label]
    click.echo("Running: " + " ".join(cmd))
    subprocess.run(cmd, cwd=str(ROOT), check=True)


if __name__ == "__main__":
    main()
