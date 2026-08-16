"""Enrich new sellers with auction activity, org mapping, and communications.

Modifies sellers in place by attaching:
  - org_id, company_type
  - auction_count, total_lots, first_auction_utc
  - has_communications (bool)

In cache mode, reads pre-fetched data from output/cache/enrichment.json.
The enrichment cache shape:
{
  "org_company": [{company_id, org_id, name, type}, ...],
  "auctions":    [{org_id, auction_count, total_lots, first_auction_utc}, ...],
  "communications": [{company_id, comm_count}, ...]
}
"""

import json

import config


def enrich_sellers(new_sellers: list[dict], from_cache: bool = False) -> list[dict]:
    if not new_sellers:
        return new_sellers

    company_ids = [s["source_id"] for s in new_sellers if s.get("source_id")]
    if not company_ids:
        return new_sellers

    if from_cache:
        bundle = _load_cache()
    else:
        bundle = _load_live(company_ids)

    org_company = bundle.get("org_company", [])
    auctions = bundle.get("auctions", [])
    comms = bundle.get("communications", [])

    company_to_org = {row["company_id"]: row for row in org_company}
    org_to_auctions = {row["org_id"]: row for row in auctions}
    company_to_comms = {row["company_id"]: row.get("comm_count", 0) for row in comms}

    for s in new_sellers:
        cid = s.get("source_id")
        org_row = company_to_org.get(cid)
        if org_row:
            s["org_id"] = org_row.get("org_id")
            s["company_type"] = org_row.get("type")
            auction_row = org_to_auctions.get(s["org_id"])
            if auction_row:
                s["auction_count"] = auction_row.get("auction_count", 0)
                s["total_lots"] = auction_row.get("total_lots", 0)
                s["first_auction_utc"] = auction_row.get("first_auction_utc")
            else:
                s["auction_count"] = 0
                s["total_lots"] = 0
                s["first_auction_utc"] = None
        else:
            s["org_id"] = None
            s["company_type"] = None
            s["auction_count"] = 0
            s["total_lots"] = 0
            s["first_auction_utc"] = None

        s["comm_count"] = company_to_comms.get(cid, 0)

    return new_sellers


def _load_cache() -> dict:
    if not config.CACHE_ENRICHMENT.exists():
        # Enrichment is optional; missing cache is OK, just return empty
        return {"org_company": [], "auctions": [], "communications": []}
    with open(config.CACHE_ENRICHMENT, "r", encoding="utf-8") as f:
        return json.load(f)


def _load_live(company_ids: list[int]) -> dict:
    if not config.db_configured("AUCTION"):
        raise RuntimeError(
            "Live enrichment requested but AUCTION_DB_* env vars are not configured."
        )
    import psycopg2
    import psycopg2.extras

    ids_csv = ",".join(str(cid) for cid in company_ids)
    org_sql = f"""
        SELECT org_id, company_id, name, type AS type
        FROM ops.org_company
        WHERE company_id IN ({ids_csv})
    """

    conn = psycopg2.connect(**config.get_db_dsn("AUCTION"))
    try:
        with conn.cursor(cursor_factory=psycopg2.extras.RealDictCursor) as cur:
            cur.execute(org_sql)
            org_company = [dict(r) for r in cur.fetchall()]

            org_ids = [r["org_id"] for r in org_company if r.get("org_id")]
            if org_ids:
                ids_csv2 = ",".join(str(o) for o in org_ids)
                cur.execute(f"""
                    SELECT
                      org_id,
                      COUNT(*)           AS auction_count,
                      SUM(lot_amt)       AS total_lots,
                      MIN(created_utc)   AS first_auction_utc
                    FROM ops.v1_auction
                    WHERE org_id IN ({ids_csv2})
                    GROUP BY org_id
                """)
                auctions = [dict(r) for r in cur.fetchall()]
            else:
                auctions = []

            cur.execute(f"""
                SELECT company_id, COUNT(*) AS comm_count
                FROM ops.company_communications
                WHERE company_id IN ({ids_csv})
                GROUP BY company_id
            """)
            communications = [dict(r) for r in cur.fetchall()]
    finally:
        conn.close()

    return {
        "org_company": org_company,
        "auctions": auctions,
        "communications": communications,
    }
