"""Centralized config: env vars, thresholds, paths.

All modules read from here so a single .env update changes behavior.
"""

import os
from pathlib import Path

from dotenv import load_dotenv

load_dotenv()

# ── Paths ────────────────────────────────────────────────────────
ROOT_DIR = Path(__file__).resolve().parent
OUTPUT_DIR = ROOT_DIR / "output"
CACHE_DIR = OUTPUT_DIR / "cache"
OUTPUT_DIR.mkdir(exist_ok=True)
CACHE_DIR.mkdir(exist_ok=True)

# ── Cache filenames (populated by MCP fetch step) ────────────────
CACHE_NEW_SELLERS = CACHE_DIR / "new_sellers.json"
CACHE_EXISTING_SELLERS = CACHE_DIR / "existing_sellers.json"
CACHE_ENRICHMENT = CACHE_DIR / "enrichment.json"

# ── Thresholds ───────────────────────────────────────────────────
NAME_SIMILARITY_THRESHOLD = int(os.getenv("NAME_SIMILARITY_THRESHOLD", "85"))
CITY_CLUSTER_THRESHOLD = int(os.getenv("CITY_CLUSTER_THRESHOLD", "2"))
DAYS_NO_ACTIVITY_FLAG = int(os.getenv("DAYS_NO_ACTIVITY_FLAG", "14"))

# ── Anthropic ────────────────────────────────────────────────────
ANTHROPIC_API_KEY = os.getenv("ANTHROPIC_API_KEY", "")
ANTHROPIC_MODEL = os.getenv("ANTHROPIC_MODEL", "claude-opus-4-5-20251015")

# ── Output ───────────────────────────────────────────────────────
OUTPUT_FORMAT_DEFAULT = os.getenv("OUTPUT_FORMAT_DEFAULT", "both")


def get_db_dsn(prefix: str) -> dict:
    """Return psycopg2 connection kwargs for a DB prefix (WAREHOUSE/AUCTION/PROFILE)."""
    return {
        "host": os.getenv(f"{prefix}_DB_HOST", ""),
        "port": int(os.getenv(f"{prefix}_DB_PORT", "5432")),
        "dbname": os.getenv(f"{prefix}_DB_NAME", ""),
        "user": os.getenv(f"{prefix}_DB_USER", ""),
        "password": os.getenv(f"{prefix}_DB_PASS", ""),
    }


def db_configured(prefix: str) -> bool:
    dsn = get_db_dsn(prefix)
    return all([dsn["host"], dsn["dbname"], dsn["user"], dsn["password"]])
