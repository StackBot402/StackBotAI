"""
Intercom connector — ticket volume, 1-star CSAT, complaint tags, escalations, competitor mentions.

Credentials from env (e.g. `INTERCOM_ACCESS_TOKEN`). Tag IDs for competitor / complaint
routing must be confirmed with CS ops — see README.
"""

from __future__ import annotations

import logging
import os
from typing import Any

import pandas as pd

logger = logging.getLogger(__name__)


def fetch_intercom_signals(
    *,
    seller_ids: list[str] | None,
    as_of: Any = None,
) -> pd.DataFrame:
    """
    Per seller: negative_csat_t60d, open_escalations, competitor_mentions_t60d, etc.
    """
    if not os.environ.get("INTERCOM_ACCESS_TOKEN"):
        logger.warning("INTERCOM_ACCESS_TOKEN not set — returning empty Intercom frame.")
    # TODO: Intercom Python SDK — search conversations / tickets linked to seller account.
    logger.warning("Intercom fetch not implemented — returning empty frame.")
    return pd.DataFrame()
