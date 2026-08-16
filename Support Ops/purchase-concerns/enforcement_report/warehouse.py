"""Read-only Postgres queries for seller TTM GMV, VIP tier, 90-day lots, onboarded date."""

from __future__ import annotations

import logging
from typing import Any

import psycopg2
import psycopg2.extras
from psycopg2 import sql

from .config import DataSourceError, Settings, Windows

log = logging.getLogger(__name__)

SELLER_METRICS_SQL = """
WITH ids(chargebee_id) AS (
  VALUES {ids}
),
co AS (
  SELECT c.chargebee_id, c.source_id, c.name, c.onboarded_dt, c.domain
  FROM dim.company c
  JOIN ids ON ids.chargebee_id = c.chargebee_id
  WHERE c.current_flag = true
),
gmv_ttm AS (
  SELECT f.company_src_id,
         SUM(f.c_gmv_cents/100.0 * COALESCE(f.usd_rate,1)) AS ttm_gmv_usd
  FROM fact.snapshot_daily_auction f
  WHERE f.day_dt BETWEEN %s AND %s
  GROUP BY f.company_src_id
),
lots_90d AS (
  SELECT f.company_src_id, SUM(f.c_lots_sold_amt) AS lots_sold_90d
  FROM fact.snapshot_daily_auction f
  WHERE f.day_dt BETWEEN %s AND %s
  GROUP BY f.company_src_id
)
SELECT co.name,
       co.chargebee_id,
       co.onboarded_dt,
       co.domain,
       ROUND(COALESCE(g.ttm_gmv_usd, 0)::numeric, 0) AS ttm_gmv_usd,
       CASE WHEN g.ttm_gmv_usd >= 10000000 THEN 'VIP 1'
            WHEN g.ttm_gmv_usd >=  2500000 THEN 'VIP 2'
            ELSE 'Standard' END AS vip_tier,
       COALESCE(l.lots_sold_90d, 0) AS lots_sold_90d
FROM co
LEFT JOIN gmv_ttm g ON g.company_src_id = co.source_id
LEFT JOIN lots_90d l ON l.company_src_id = co.source_id
ORDER BY ttm_gmv_usd DESC
"""

PLATFORM_LOTS_SQL = """
SELECT COALESCE(SUM(c_lots_sold_amt), 0) AS lots_sold_90d
FROM fact.snapshot_daily_auction
WHERE day_dt BETWEEN %s AND %s
"""


def _connect(settings: Settings):
    if not (settings.warehouse_dsn or "").strip():
        raise DataSourceError(
            "warehouse",
            "WAREHOUSE_DSN is empty. Provide a read-only DSN or pass metrics JSON from the Cursor warehouse connection.",
        )
    try:
        conn = psycopg2.connect(settings.warehouse_dsn)
        conn.set_session(readonly=True, autocommit=True)
        return conn
    except Exception as exc:  # noqa: BLE001 — surface any driver/network failure
        raise DataSourceError("warehouse", str(exc)) from exc


def _values_list(ids: list[str]) -> sql.Composed:
    """SQL-literal VALUES list; ids are quoted by psycopg2.sql.Literal."""
    return sql.SQL(", ").join(sql.SQL("({})").format(sql.Literal(i)) for i in ids)


def fetch_seller_metrics(
    settings: Settings,
    chargebee_ids: list[str],
    windows: Windows,
) -> tuple[dict[str, dict[str, Any]], list[str]]:
    """Return (metrics_by_chargebee_id, unresolved_ids)."""
    unique_ids = sorted({i.strip() for i in chargebee_ids if i and str(i).strip()})
    if not unique_ids:
        return {}, []

    query = sql.SQL(SELLER_METRICS_SQL).format(ids=_values_list(unique_ids))
    try:
        with _connect(settings) as conn:
            with conn.cursor(cursor_factory=psycopg2.extras.RealDictCursor) as cur:
                cur.execute(
                    query,
                    (
                        windows.ttm_start_dt,
                        windows.ttm_end_dt,
                        windows.w90_start_dt,
                        windows.w90_end_dt,
                    ),
                )
                rows = [dict(r) for r in cur.fetchall()]
    except DataSourceError:
        raise
    except Exception as exc:  # noqa: BLE001
        raise DataSourceError("warehouse", str(exc)) from exc

    by_id = {str(r["chargebee_id"]): r for r in rows if r.get("chargebee_id") is not None}
    unresolved = [i for i in unique_ids if i not in by_id]
    log.info(
        "Warehouse seller metrics: %s resolved, %s unresolved of %s ids",
        len(by_id),
        len(unresolved),
        len(unique_ids),
    )
    return by_id, unresolved


def fetch_platform_lots(settings: Settings, windows: Windows) -> float:
    try:
        with _connect(settings) as conn:
            with conn.cursor() as cur:
                cur.execute(PLATFORM_LOTS_SQL, (windows.w90_start_dt, windows.w90_end_dt))
                row = cur.fetchone()
                lots = float(row[0] or 0) if row else 0.0
    except DataSourceError:
        raise
    except Exception as exc:  # noqa: BLE001
        raise DataSourceError("warehouse", str(exc)) from exc
    log.info("Platform lots sold (90d ending %s): %s", windows.yesterday_iso, lots)
    return lots
