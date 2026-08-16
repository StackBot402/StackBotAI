"""Churned Log tab — sellers with Status == Churned."""

from __future__ import annotations

import pandas as pd

CHURNED_LOG_COLUMNS = [
    "Seller Name",
    "Date Classified",
    "Churn Type",
    "Cause Code",
    "Tier at Churn",
    "Sold-By Rep",
    "AF Retention Status",
    "Trailing 90d GMV at Churn",
    "Peak Monthly GMV (T12M)",
    "Category",
    "Tenure (months)",
    "Last Auction Date",
    "Cancellation Date",
    "Competitor Destination",
    "Cause Notes",
    "Identified By",
]


def filter_churned_log(seller_reference: pd.DataFrame) -> pd.DataFrame:
    if seller_reference.empty:
        return pd.DataFrame(columns=CHURNED_LOG_COLUMNS)
    churned = seller_reference.loc[seller_reference["Status"] == "Churned"].copy()
    churned["Date Classified"] = churned["Status Last Updated"]
    churned["Churn Type"] = ""
    churned["Cause Code"] = ""
    churned["Tier at Churn"] = churned["Tier"]
    churned["AF Retention Status"] = ""
    churned["Trailing 90d GMV at Churn"] = churned["Trailing 90d Marketplace GMV"]
    churned["Peak Monthly GMV (T12M)"] = ""
    churned["Cancellation Date"] = ""
    churned["Competitor Destination"] = ""
    churned["Cause Notes"] = ""
    churned["Identified By"] = "System"

    return churned[
        [
            "Seller Name",
            "Date Classified",
            "Churn Type",
            "Cause Code",
            "Tier at Churn",
            "Sold-By Rep",
            "AF Retention Status",
            "Trailing 90d GMV at Churn",
            "Peak Monthly GMV (T12M)",
            "Category",
            "Tenure (months)",
            "Last Auction Date",
            "Cancellation Date",
            "Competitor Destination",
            "Cause Notes",
            "Identified By",
        ]
    ]
