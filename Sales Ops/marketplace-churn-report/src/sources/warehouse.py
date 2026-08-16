"""
Warehouse connector — posted marketplace auctions, GMV, categories, ad spend (Featured / Fixed).

Uses SQLAlchemy + Postgres driver; connection string from env `CHURN_REPORT_WAREHOUSE_URL`.
Schema/table names are environment-specific — confirm with data team before production queries.
"""

from __future__ import annotations

import logging
import os
from typing import Any

import pandas as pd
from sqlalchemy import create_engine
from sqlalchemy.engine import Engine

logger = logging.getLogger(__name__)


def get_engine() -> Engine | None:
    url = os.environ.get("CHURN_REPORT_WAREHOUSE_URL")
    if not url:
        return None
    return create_engine(url, pool_pre_ping=True)


def fetch_auction_and_gmv_features(
    *,
    seller_ids: list[str] | None,
    as_of: Any = None,
) -> pd.DataFrame:
    """
    Per seller: auction dates (for cadence), T12M/T90d counts, GMV windows, category, ad spend.
    """
    engine = get_engine()
    if engine is None:
        logger.warning(
            "CHURN_REPORT_WAREHOUSE_URL not set — returning empty warehouse frame."
        )
        return pd.DataFrame()
    # TODO: parameterized SQL joining dim.auction, lot facts, ad spend facts (confirm table names).
    logger.warning("Warehouse SQL not implemented — returning empty frame.")
    return pd.DataFrame()


def fetch_marketplace_auction_dates(
    seller_id: str,
    *,
    as_of: Any = None,
) -> pd.DataFrame:
    """Posted auction timestamps for one seller (for tests / spot checks)."""
    return pd.DataFrame()
