"""
Primary triggers and secondary signals — all thresholds read from `config/rules.yaml`.
Each evaluator should be independently unit-testable.
"""

from __future__ import annotations

from dataclasses import dataclass, field
from datetime import date
from typing import Any


@dataclass
class SignalResult:
    name: str
    fired: bool
    detail: str = ""


def primary_trigger_days_since_auction(
    tier: str,
    days_since_last_auction: int | None,
    rules: dict[str, Any],
    *,
    seasonal_window_start: date | None = None,
    as_of: date | None = None,
) -> SignalResult:
    """No posted marketplace auction beyond tier-specific threshold."""
    if days_since_last_auction is None:
        return SignalResult("primary_no_auction_data", False, "no last auction date")
    cr = rules.get("churn_risk", {}).get("primary_trigger_days_since_last_auction", {})
    tier = tier.lower()
    limit_days: int | None = None
    if tier == "weekly":
        limit_days = int(cr.get("weekly", 14))
    elif tier == "monthly":
        limit_days = int(cr.get("monthly", 60))
    elif tier == "quarterly":
        limit_days = int(cr.get("quarterly", 240))
    elif tier == "sparse":
        months = int(cr.get("sparse_months", 18))
        limit_days = months * 30
    elif tier == "seasonal":
        # 30 days past start of typical window — needs expected window from config; placeholder uses static days
        limit_days = int(cr.get("seasonal_days_past_window_start", 30))
        if seasonal_window_start and as_of:
            # If before window, not triggered by this rule
            pass
    else:
        limit_days = int(cr.get("monthly", 60))

    if limit_days is None:
        return SignalResult("primary_cadence", False, "unknown tier")
    fired = days_since_last_auction >= limit_days
    return SignalResult(
        "primary_days_since_auction",
        fired,
        f"{days_since_last_auction}d vs limit {limit_days}d ({tier})",
    )


def secondary_gmv_decline(
    gmv_t90: float,
    gmv_prior90: float,
    rules: dict[str, Any],
) -> SignalResult:
    sec = rules.get("churn_risk", {}).get("secondary", {})
    pct = float(sec.get("gmv_decline_pct", 40)) / 100.0
    if gmv_prior90 <= 0:
        return SignalResult("secondary_gmv_decline", False, "no prior GMV baseline")
    decline = (gmv_prior90 - gmv_t90) / gmv_prior90
    fired = decline >= pct
    return SignalResult(
        "secondary_gmv_decline",
        fired,
        f"{decline:.1%} vs threshold {pct:.1%}",
    )


def secondary_chargebee_downgrade(plan_downgrade: bool, user_count_drop: bool) -> SignalResult:
    fired = plan_downgrade or user_count_drop
    return SignalResult(
        "secondary_chargebee_downgrade",
        fired,
        f"plan_downgrade={plan_downgrade}, user_count_drop={user_count_drop}",
    )


def secondary_payment_failure(had_failure: bool) -> SignalResult:
    return SignalResult("secondary_payment_failure", had_failure, "")


def secondary_negative_csat(count: int) -> SignalResult:
    return SignalResult("secondary_negative_csat", count > 0, f"count={count}")


def secondary_escalation(escalated_open_days: int | None, rules: dict[str, Any]) -> SignalResult:
    limit = int(rules.get("churn_risk", {}).get("secondary", {}).get("escalation_open_days", 14))
    if escalated_open_days is None:
        return SignalResult("secondary_escalation", False, "")
    return SignalResult(
        "secondary_escalation",
        escalated_open_days >= limit,
        f"open {escalated_open_days}d",
    )


def secondary_competitor_mention(mentioned: bool) -> SignalResult:
    return SignalResult("secondary_competitor_mention", mentioned, "")


def secondary_ad_dropoff(
    ad_spend_t180: float,
    ad_spend_t30: float,
    rules: dict[str, Any],
) -> SignalResult:
    ad = rules.get("churn_risk", {}).get("secondary", {}).get("advertising", {})
    min_spend = float(ad.get("min_trailing_spend_usd", 500))
    if ad_spend_t180 < min_spend:
        return SignalResult("secondary_ad_dropoff", False, "below min historical spend — excluded")
    fired = ad_spend_t180 >= min_spend and ad_spend_t30 <= 0
    return SignalResult("secondary_ad_dropoff", fired, f"t180=${ad_spend_t180:.2f}, t30=${ad_spend_t30:.2f}")


def count_secondary_fired(results: list[SignalResult]) -> int:
    return sum(1 for r in results if r.fired and r.name.startswith("secondary_"))


def risk_severity(
    primary: SignalResult,
    secondary_results: list[SignalResult],
    rules: dict[str, Any],
) -> str:
    """Returns High / Medium / Low."""
    sec_count = count_secondary_fired(secondary_results)
    sev = rules.get("churn_risk", {}).get("severity", {})
    high_min_sec = int(sev.get("high_min_secondary_with_primary", 1))
    high_only_sec = int(sev.get("high_min_secondary_without_primary", 3))
    med_sec = int(sev.get("medium_secondary_count", 2))

    if primary.fired and sec_count >= high_min_sec:
        return "High"
    if sec_count >= high_only_sec:
        return "High"
    if primary.fired:
        return "Medium"
    if sec_count >= med_sec:
        return "Medium"
    if sec_count >= 1:
        return "Low"
    return "Low"
