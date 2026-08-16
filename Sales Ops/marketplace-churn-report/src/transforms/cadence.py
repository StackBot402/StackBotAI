"""
Median cadence (days between posted auctions) and tier assignment from `config/rules.yaml`.
Manual seasonal overrides come from `config/seasonal_sellers.yaml`.
"""

from __future__ import annotations

from datetime import date
from datetime import timedelta
from statistics import median
from typing import Any

from src.utils.dates import parse_iso_date


def filter_trailing_months(dates: list[date], as_of: date, months: int = 12) -> list[date]:
    start = as_of - timedelta(days=int(months * 30.4375))  # approx month
    return [d for d in dates if start < d <= as_of]


def median_gap_days(auction_dates: list[date]) -> float | None:
    """Median days between consecutive posted auctions (requires sorted unique dates)."""
    ordered = sorted({d for d in auction_dates})
    if len(ordered) < 2:
        return None
    gaps = [(ordered[i] - ordered[i - 1]).days for i in range(1, len(ordered))]
    return float(median(gaps))


def best_4_month_concentration(auction_dates: list[date], as_of: date) -> float:
    """
    Share of T12M auctions that fall in the best contiguous 4-calendar-month window.
    Months are 1–12; window wraps (e.g. Nov–Feb).
    """
    t12 = filter_trailing_months(auction_dates, as_of, 12)
    if not t12:
        return 0.0
    counts: dict[int, int] = {m: 0 for m in range(1, 13)}
    for d in t12:
        counts[d.month] = counts.get(d.month, 0) + 1
    total = sum(counts.values())
    if total == 0:
        return 0.0
    best = 0
    for start in range(1, 13):
        s = 0
        for k in range(4):
            m = ((start - 1 + k) % 12) + 1
            s += counts.get(m, 0)
        best = max(best, s)
    return best / total


def is_seasonal_pattern(
    auction_dates: list[date],
    as_of: date,
    rules: dict[str, Any],
) -> bool:
    tier_cfg = rules.get("tier", {})
    sea = tier_cfg.get("seasonal", {})
    threshold = float(sea.get("concentration_threshold", 0.70))
    t12 = filter_trailing_months(auction_dates, as_of, 12)
    if len(t12) < int(tier_cfg.get("min_auctions_for_median", 4)):
        return False
    return best_4_month_concentration(auction_dates, as_of) >= threshold


def tier_from_median(median_days: float | None, rules: dict[str, Any]) -> str:
    if median_days is None:
        return str(rules.get("tier", {}).get("insufficient_history", {}).get("default_tier", "monthly"))
    t = rules["tier"]["cadence_days"]
    if median_days <= t["weekly_max"]:
        return "weekly"
    if t["monthly_min"] <= median_days <= t["monthly_max"]:
        return "monthly"
    if t["quarterly_min"] <= median_days <= t["quarterly_max"]:
        return "quarterly"
    if median_days >= t["sparse_min"]:
        return "sparse"
    return "monthly"


def assign_tier(
    auction_dates: list[date] | list[str],
    as_of: date,
    rules: dict[str, Any],
    *,
    seller_id: str,
    seasonal_config: dict[str, Any],
) -> tuple[str, float | None, dict[str, Any]]:
    """
    Returns (tier, median_cadence_days or None, debug dict).

    Seasonal manual list overrides pattern-based tier when present.
    """
    dates = [parse_iso_date(d) for d in auction_dates]
    t12 = filter_trailing_months(dates, as_of, 12)
    min_a = int(rules.get("tier", {}).get("min_auctions_for_median", 4))
    debug: dict[str, Any] = {"auctions_t12m": len(t12)}

    for row in seasonal_config.get("sellers", []) or []:
        if str(row.get("seller_id")) == str(seller_id):
            debug["seasonal_override"] = True
            return "seasonal", None, debug

    med = median_gap_days(t12) if len(t12) >= 2 else None
    if len(t12) < min_a:
        if is_seasonal_pattern(dates, as_of, rules):
            debug["seasonal_pattern"] = True
            return "seasonal", med, debug
        ins = rules.get("tier", {}).get("insufficient_history", {})
        return str(ins.get("default_tier", "monthly")), med, debug

    if is_seasonal_pattern(dates, as_of, rules):
        debug["seasonal_pattern"] = True
        return "seasonal", med, debug

    assert med is not None
    return tier_from_median(med, rules), med, debug
