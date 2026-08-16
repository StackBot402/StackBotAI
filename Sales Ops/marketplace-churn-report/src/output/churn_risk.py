"""Churn Risk tab — filtered from Seller Reference + signal detail columns."""

from __future__ import annotations

import pandas as pd

CHURN_RISK_COLUMNS = [
    "Seller Name",
    "Severity",
    "Tier",
    "Sold-By Rep",
    "Days Since Last Auction",
    "Primary Trigger",
    "Secondary Signals",
    "Trailing 90d GMV",
    "Prior 90d GMV",
    "GMV Change %",
    "Category",
    "Last Auction Date",
    "Median Cadence (days)",
    "Marketplace MRR",
    "Recent Chargebee Activity",
    "Intercom Signals",
    "Notes",
    "First Flagged Date",
    "Action Taken",
]


def filter_churn_risk(seller_reference: pd.DataFrame) -> pd.DataFrame:
    """Rows with Status in Risk-Low / Risk-Med / Risk-High."""
    if seller_reference.empty:
        return pd.DataFrame(columns=CHURN_RISK_COLUMNS)
    mask = seller_reference["Status"].str.startswith("Risk", na=False)
    risk = seller_reference.loc[mask].copy()
    # Placeholder columns until signal evaluators attach per-row strings
    risk["Severity"] = risk["Status"].map(
        {"Risk-High": "High", "Risk-Med": "Medium", "Risk-Low": "Low"}
    )
    risk["Primary Trigger"] = ""
    risk["Secondary Signals"] = ""
    risk["Trailing 90d GMV"] = risk["Trailing 90d Marketplace GMV"]
    risk["Prior 90d GMV"] = risk["Prior 90d Marketplace GMV"]
    risk["GMV Change %"] = risk["GMV Trend %"]
    risk["Recent Chargebee Activity"] = risk["Chargebee Plan Changes T90d"]
    risk["Intercom Signals"] = risk.apply(_intercom_summary, axis=1)
    risk["Notes"] = ""
    risk["First Flagged Date"] = risk["Status Last Updated"]
    risk["Action Taken"] = ""

    sev_order = {"High": 0, "Medium": 1, "Low": 2}
    risk["_sev_sort"] = risk["Severity"].map(sev_order)
    risk = risk.sort_values(
        by=["_sev_sort", "Trailing 90d GMV"],
        ascending=[True, False],
    ).drop(columns=["_sev_sort"])

    return risk[
        [
            "Seller Name",
            "Severity",
            "Tier",
            "Sold-By Rep",
            "Days Since Last Auction",
            "Primary Trigger",
            "Secondary Signals",
            "Trailing 90d GMV",
            "Prior 90d GMV",
            "GMV Change %",
            "Category",
            "Last Auction Date",
            "Median Cadence (days)",
            "Marketplace MRR",
            "Recent Chargebee Activity",
            "Intercom Signals",
            "Notes",
            "First Flagged Date",
            "Action Taken",
        ]
    ]


def _intercom_summary(row: pd.Series) -> str:
    parts: list[str] = []
    if row.get("Negative CSAT Count T60d", 0):
        parts.append(f"CSAT1×{row['Negative CSAT Count T60d']}")
    if row.get("Open Escalations"):
        parts.append("escalation")
    if row.get("Competitor Mention in Tickets"):
        parts.append("competitor")
    return ", ".join(parts)
