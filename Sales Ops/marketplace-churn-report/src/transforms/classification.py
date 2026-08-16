"""
Single place for Status assignment: Active / Risk-Low / Risk-Med / Risk-High / Churned.

Churn Risk tab vs Churned Log tab are filters on this status and supporting flags.
v1: behavioral absence without corroboration stays at Risk-High, not auto-Churned (no login data).
"""

from __future__ import annotations

from dataclasses import dataclass
from datetime import date
from typing import Any

from src.transforms.signals import (
    SignalResult,
    count_secondary_fired,
    primary_trigger_days_since_auction,
    risk_severity,
    secondary_ad_dropoff,
    secondary_chargebee_downgrade,
    secondary_competitor_mention,
    secondary_escalation,
    secondary_gmv_decline,
    secondary_negative_csat,
    secondary_payment_failure,
)


@dataclass
class ClassificationContext:
    seller_id: str
    tier: str
    as_of: date
    days_since_last_auction: int | None
    gmv_t90: float
    gmv_prior90: float
    marketplace_mrr: float
    plan_downgrade_t90: bool
    user_count_drop_t90: bool
    payment_failure_t60: bool
    negative_csat_t60: int
    escalated_open_days: int | None
    competitor_mention_t60: bool
    ad_spend_t180: float
    ad_spend_t30: float
    # Churned detection inputs (Chargebee)
    marketplace_line_canceled: bool
    marketplace_mrr_zero_streak_days: int
    # Soft churn corroboration
    chargebee_change_t180: bool
    zero_ads_90: bool
    competitor_migration_tag: bool
    stated_intent_to_leave: bool


def _churned_hard(ctx: ClassificationContext, rules: dict[str, Any]) -> bool:
    ch = rules.get("churned", {}).get("hard", {})
    streak = int(ch.get("mrr_zero_consecutive_days", 30))
    if ctx.marketplace_line_canceled:
        return True
    if ctx.marketplace_mrr <= 0 and ctx.marketplace_mrr_zero_streak_days >= streak:
        return True
    return False


def _churned_soft(ctx: ClassificationContext, rules: dict[str, Any]) -> bool:
    """Both absence (by tier) AND at least one corroborating signal."""
    # Full tier-based absence + corroboration lives in transforms/classification.py as we wire warehouse data.
    _ = ctx
    _ = rules
    return False


def classify_status(
    ctx: ClassificationContext,
    rules: dict[str, Any],
) -> tuple[str, list[SignalResult], SignalResult]:
    """
    Returns (status, secondary_results, primary_result).

    Status: Active | Risk-Low | Risk-Med | Risk-High | Churned
    """
    if _churned_hard(ctx, rules):
        return (
            "Churned",
            [],
            SignalResult(
                "hard_churn",
                True,
                "marketplace line canceled or MRR at $0 for streak",
            ),
        )

    primary = primary_trigger_days_since_auction(
        ctx.tier, ctx.days_since_last_auction, rules
    )

    secondary_results = [
        secondary_gmv_decline(ctx.gmv_t90, ctx.gmv_prior90, rules),
        secondary_chargebee_downgrade(ctx.plan_downgrade_t90, ctx.user_count_drop_t90),
        secondary_payment_failure(ctx.payment_failure_t60),
        secondary_negative_csat(ctx.negative_csat_t60),
        secondary_escalation(ctx.escalated_open_days, rules),
        secondary_competitor_mention(ctx.competitor_mention_t60),
        secondary_ad_dropoff(ctx.ad_spend_t180, ctx.ad_spend_t30, rules),
    ]

    if _churned_soft(ctx, rules):
        return "Churned", secondary_results, primary

    sec_n = count_secondary_fired(secondary_results)
    if not primary.fired and sec_n == 0:
        return "Active", secondary_results, primary

    sev = risk_severity(primary, secondary_results, rules)
    if sev == "High":
        return "Risk-High", secondary_results, primary
    if sev == "Medium":
        return "Risk-Med", secondary_results, primary
    return "Risk-Low", secondary_results, primary