"""
Seller Reference — full 27-column table; Churn Risk and Churned Log are filtered views.
"""

from __future__ import annotations

import json
from datetime import date
from pathlib import Path
from typing import Any

import pandas as pd

from src.transforms.cadence import assign_tier
from src.transforms.classification import ClassificationContext, classify_status
from src.utils.dates import parse_iso_date

SELLER_REFERENCE_COLUMNS = [
    "Seller ID",
    "Seller Name",
    "Tier",
    "Median Cadence (days)",
    "Auction Count T12M",
    "Auction Count T90d",
    "Auction Count Prior T90d",
    "Days Since Last Auction",
    "Last Auction Date",
    "Trailing 90d Marketplace GMV",
    "Prior 90d Marketplace GMV",
    "GMV Trend %",
    "Trailing 180d Ad Spend",
    "Trailing 30d Ad Spend",
    "Category",
    "Seasonality Flag",
    "Expected Active Window",
    "Marketplace MRR",
    "Chargebee Plan Changes T90d",
    "Payment Failures T60d",
    "Sold-By Rep",
    "Tenure (months)",
    "Negative CSAT Count T60d",
    "Open Escalations",
    "Competitor Mention in Tickets",
    "Status",
    "Status Last Updated",
]


def _gmv_trend_pct(row: dict[str, Any]) -> float:
    prior = float(row.get("Prior 90d Marketplace GMV") or 0)
    cur = float(row.get("Trailing 90d Marketplace GMV") or 0)
    if prior <= 0:
        return 0.0
    return (cur - prior) / prior * 100.0


def build_seller_reference_from_fixture(
    fixture_path: Path,
    rules: dict[str, Any],
    seasonal: dict[str, Any],
    as_of: date | None = None,
) -> pd.DataFrame:
    """End-to-end reference table from `tests/fixtures/sample_sellers.json` (for `--sample`)."""
    raw = json.loads(fixture_path.read_text(encoding="utf-8"))
    as_of = as_of or parse_iso_date(raw.get("as_of", "2026-04-20"))
    rows: list[dict[str, Any]] = []

    for s in raw.get("sellers", []):
        sid = s["seller_id"]
        name = s.get("seller_name", "")
        auction_dates = [parse_iso_date(d) for d in s.get("auction_dates", [])]
        tier, med, _dbg = assign_tier(
            auction_dates,
            as_of,
            rules,
            seller_id=sid,
            seasonal_config=seasonal,
        )
        last_dt = max(auction_dates) if auction_dates else None
        days_since = (as_of - last_dt).days if last_dt else None

        gmv_t90 = float(s.get("gmv_t90", 0))
        gmv_p90 = float(s.get("gmv_p90", 0))
        ad180 = float(s.get("ad_spend_t180", 0))
        ad30 = float(s.get("ad_spend_t30", 0))

        ctx = ClassificationContext(
            seller_id=sid,
            tier=tier,
            as_of=as_of,
            days_since_last_auction=days_since,
            gmv_t90=gmv_t90,
            gmv_prior90=gmv_p90,
            marketplace_mrr=float(s.get("marketplace_mrr", 0)),
            plan_downgrade_t90=bool(s.get("plan_downgrade_t90", False)),
            user_count_drop_t90=bool(s.get("user_count_drop_t90", False)),
            payment_failure_t60=bool(s.get("payment_failure_t60", False)),
            negative_csat_t60=int(s.get("negative_csat_t60", 0)),
            escalated_open_days=s.get("escalated_open_days"),
            competitor_mention_t60=bool(s.get("competitor_mention_t60", False)),
            ad_spend_t180=ad180,
            ad_spend_t30=ad30,
            marketplace_line_canceled=bool(s.get("marketplace_line_canceled", False)),
            marketplace_mrr_zero_streak_days=int(s.get("marketplace_mrr_zero_streak_days", 0)),
            chargebee_change_t180=bool(s.get("chargebee_change_t180", False)),
            zero_ads_90=bool(s.get("zero_ads_90", False)),
            competitor_migration_tag=bool(s.get("competitor_migration_tag", False)),
            stated_intent_to_leave=bool(s.get("stated_intent_to_leave", False)),
        )
        status, sec, primary = classify_status(ctx, rules)

        row = {
            "Seller ID": sid,
            "Seller Name": name,
            "Tier": tier,
            "Median Cadence (days)": med if med is not None else "",
            "Auction Count T12M": len([d for d in auction_dates if (as_of - d).days <= 365]),
            "Auction Count T90d": len([d for d in auction_dates if (as_of - d).days <= 90]),
            "Auction Count Prior T90d": len(
                [d for d in auction_dates if 90 < (as_of - d).days <= 180]
            ),
            "Days Since Last Auction": days_since if days_since is not None else "",
            "Last Auction Date": last_dt.isoformat() if last_dt else "",
            "Trailing 90d Marketplace GMV": gmv_t90,
            "Prior 90d Marketplace GMV": gmv_p90,
            "GMV Trend %": "",
            "Trailing 180d Ad Spend": ad180,
            "Trailing 30d Ad Spend": ad30,
            "Category": s.get("category", ""),
            "Seasonality Flag": tier == "seasonal",
            "Expected Active Window": s.get("expected_active_window", ""),
            "Marketplace MRR": float(s.get("marketplace_mrr", 0)),
            "Chargebee Plan Changes T90d": "Y" if ctx.plan_downgrade_t90 else "",
            "Payment Failures T60d": int(ctx.payment_failure_t60),
            "Sold-By Rep": s.get("sold_by_rep", ""),
            "Tenure (months)": s.get("tenure_months", ""),
            "Negative CSAT Count T60d": ctx.negative_csat_t60,
            "Open Escalations": 1 if (ctx.escalated_open_days or 0) > 0 else 0,
            "Competitor Mention in Tickets": ctx.competitor_mention_t60,
            "Status": status,
            "Status Last Updated": as_of.isoformat(),
        }
        row["GMV Trend %"] = round(_gmv_trend_pct(row), 2)
        rows.append(row)

    return pd.DataFrame(rows, columns=SELLER_REFERENCE_COLUMNS)


def empty_seller_reference() -> pd.DataFrame:
    return pd.DataFrame(columns=SELLER_REFERENCE_COLUMNS)
