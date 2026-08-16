"""Convert MCP run_query columns/rows JSON dumps to list-of-dicts cache files.

The agent runs MCP queries, writes the raw {"columns":[...],"rows":[...]}
response to output/cache/_raw_<name>.json, then runs:

    python tools/mcp_relay.py _raw_<name>.json <name>.json

For enrichment, this script can also merge multiple raw outputs into a single
enrichment.json with keys: org_company, auctions, communications.
"""

import json
import sys
from pathlib import Path

CACHE_DIR = Path(__file__).resolve().parent.parent / "output" / "cache"


def relay(raw_filename: str, out_filename: str):
    raw_path = CACHE_DIR / raw_filename
    out_path = CACHE_DIR / out_filename
    with open(raw_path, "r", encoding="utf-8") as f:
        payload = json.load(f)

    cols = payload["columns"]
    rows = payload["rows"]
    records = [dict(zip(cols, row)) for row in rows]

    with open(out_path, "w", encoding="utf-8") as f:
        json.dump(records, f, ensure_ascii=False)

    print(f"Wrote {len(records):,} rows to {out_path}")


def relay_enrichment():
    """Combine three raw enrichment dumps into one enrichment.json."""
    bundle = {}
    for key, raw_name in [
        ("org_company", "_raw_org_company.json"),
        ("auctions", "_raw_auctions.json"),
        ("communications", "_raw_communications.json"),
    ]:
        raw_path = CACHE_DIR / raw_name
        if not raw_path.exists():
            print(f"[skip] {raw_name} not found")
            bundle[key] = []
            continue
        with open(raw_path, "r", encoding="utf-8") as f:
            payload = json.load(f)
        cols = payload["columns"]
        rows = payload["rows"]
        bundle[key] = [dict(zip(cols, row)) for row in rows]
        print(f"  {key}: {len(bundle[key]):,} rows")

    out = CACHE_DIR / "enrichment.json"
    with open(out, "w", encoding="utf-8") as f:
        json.dump(bundle, f, ensure_ascii=False)
    print(f"Wrote enrichment bundle to {out}")


if __name__ == "__main__":
    if len(sys.argv) == 2 and sys.argv[1] == "enrichment":
        relay_enrichment()
    elif len(sys.argv) == 3:
        relay(sys.argv[1], sys.argv[2])
    else:
        print("Usage:")
        print("  python tools/mcp_relay.py <raw_file> <out_file>")
        print("  python tools/mcp_relay.py enrichment")
        sys.exit(1)
