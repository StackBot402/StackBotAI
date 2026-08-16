"""
Chargebee connector — marketplace billing only (plan codes from `config/marketplace_plans.yaml`).

Implements: subscriptions, MRR, payment failures, cancellations, sold-by rep, tenure.
Auction Flex lines must be excluded via plan / product filters.
"""

from __future__ import annotations

import logging
import os
from typing import Any

import pandas as pd

from src.utils.config import load_marketplace_plans

logger = logging.getLogger(__name__)


def _plan_list_allowed() -> bool:
    plans = load_marketplace_plans()
    codes = plans.get("plan_codes") or []
    product_ids = plans.get("product_ids") or []
    if codes or product_ids:
        return True
    return os.environ.get("CHURN_REPORT_ALLOW_EMPTY_PLAN_LIST") == "1"


def fetch_marketplace_accounts(
    *,
    as_of: Any = None,
) -> pd.DataFrame:
    """
    Return one row per marketplace seller with Chargebee fields needed for Seller Reference.

    Columns (minimum): seller_id, seller_name, marketplace_mrr_cents, sold_by_rep,
    tenure_months, plan_changes_t90d, payment_failures_t60d, marketplace_line_canceled,
    marketplace_mrr_zero_streak_days, ...
    """
    if not _plan_list_allowed():
        raise RuntimeError(
            "marketplace_plans.yaml has empty plan_codes/product_ids. "
            "Confirm plan list with Chargebee admin, then populate the YAML. "
            "For dev-only dry runs set CHURN_REPORT_ALLOW_EMPTY_PLAN_LIST=1."
        )
    logger.warning("Chargebee fetch not implemented — returning empty frame.")
    return pd.DataFrame()


def fetch_for_churned_log_fields(
    *,
    as_of: Any = None,
) -> pd.DataFrame:
    """AF retention, cancellation dates, etc., keyed by seller_id."""
    if not _plan_list_allowed():
        raise RuntimeError("Populate config/marketplace_plans.yaml (or set CHURN_REPORT_ALLOW_EMPTY_PLAN_LIST=1).")
    return pd.DataFrame()
