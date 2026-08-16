"""Pull all existing seller companies for fuzzy-name comparison.

Cached: typically ~75k rows; reuse same-day cache by default.
"""

import json

import config

EXISTING_SELLERS_SQL = """
SELECT
  c.source_id,
  c.name,
  c.onboarded_dt,
  c.country_state_id,
  c.country_state_city_id
FROM dim.company c
WHERE c.current_flag = true
"""


def pull_existing_sellers(from_cache: bool = False) -> list[dict]:
    if from_cache:
        if not config.CACHE_EXISTING_SELLERS.exists():
            raise FileNotFoundError(
                f"Cache file not found: {config.CACHE_EXISTING_SELLERS}\n"
                f"Run the MCP fetch step first."
            )
        with open(config.CACHE_EXISTING_SELLERS, "r", encoding="utf-8") as f:
            return json.load(f)

    if not config.db_configured("WAREHOUSE"):
        raise RuntimeError(
            "Live mode requested but WAREHOUSE_DB_* env vars are not configured."
        )
    import psycopg2
    import psycopg2.extras
    conn = psycopg2.connect(**config.get_db_dsn("WAREHOUSE"))
    try:
        with conn.cursor(cursor_factory=psycopg2.extras.RealDictCursor) as cur:
            cur.execute(EXISTING_SELLERS_SQL)
            return [dict(row) for row in cur.fetchall()]
    finally:
        conn.close()
