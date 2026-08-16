"""Pull newly onboarded seller companies from the warehouse.

Two modes:
- from_cache=True  → read pre-fetched JSON from output/cache/new_sellers.json
                     (populated via MCP queries during fine-tuning)
- from_cache=False → live psycopg2 connection using .env credentials
"""

import json
from typing import Optional

import config

NEW_SELLERS_SQL = """
SELECT
  c.source_id,
  c.name,
  c.onboarded_dt,
  c.chargebee_id,
  c.country_id,
  c.country_state_id,
  c.country_state_city_id,
  c.hibid_flag,
  c.migration_status,
  c.capped_flag,
  cs.label   AS state_name,
  cn.label   AS country_name,
  csc.label  AS city_name,
  cc.soldby_rep,
  cc.bad_debt_flag,
  cc.taxable_flag,
  cc.created_dt AS cb_created_dt,
  cc.email      AS cb_email,
  cc.phone      AS cb_phone
FROM dim.company c
LEFT JOIN dim.country_state cs       ON cs.country_state_id      = c.country_state_id
LEFT JOIN dim.country cn             ON cn.country_id            = c.country_id
LEFT JOIN dim.country_state_city csc ON csc.country_state_city_id = c.country_state_city_id
LEFT JOIN dim.charge_customer cc     ON cc.id = c.chargebee_id
WHERE c.current_flag = true
  AND c.onboarded_dt >= {cutoff_dt}
  AND c.onboarded_dt <= {end_dt}
ORDER BY c.onboarded_dt DESC
"""


def pull_new_sellers(
    cutoff_dt: int,
    end_dt: int,
    from_cache: bool = False,
) -> list[dict]:
    """Return list of new-seller dicts for the period [cutoff_dt, end_dt]."""
    if from_cache:
        return _from_cache(cutoff_dt, end_dt)
    return _from_live(cutoff_dt, end_dt)


def _from_cache(cutoff_dt: int, end_dt: int) -> list[dict]:
    if not config.CACHE_NEW_SELLERS.exists():
        raise FileNotFoundError(
            f"Cache file not found: {config.CACHE_NEW_SELLERS}\n"
            f"Run the MCP fetch step first (or supply DB creds + drop --from-cache)."
        )
    with open(config.CACHE_NEW_SELLERS, "r", encoding="utf-8") as f:
        all_rows = json.load(f)

    return [
        r for r in all_rows
        if r.get("onboarded_dt") is not None
        and cutoff_dt <= r["onboarded_dt"] <= end_dt
    ]


def _from_live(cutoff_dt: int, end_dt: int) -> list[dict]:
    if not config.db_configured("WAREHOUSE"):
        raise RuntimeError(
            "Live mode requested but WAREHOUSE_DB_* env vars are not configured. "
            "Either fill in .env or run with --from-cache."
        )
    import psycopg2
    import psycopg2.extras
    sql = NEW_SELLERS_SQL.format(cutoff_dt=cutoff_dt, end_dt=end_dt)
    conn = psycopg2.connect(**config.get_db_dsn("WAREHOUSE"))
    try:
        with conn.cursor(cursor_factory=psycopg2.extras.RealDictCursor) as cur:
            cur.execute(sql)
            return [dict(row) for row in cur.fetchall()]
    finally:
        conn.close()
