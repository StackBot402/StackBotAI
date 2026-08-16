"""Render the weekly report as CSV + HTML (Jinja2)."""

from __future__ import annotations

import logging
from pathlib import Path

import pandas as pd
from jinja2 import Environment, FileSystemLoader, select_autoescape

from .config import (
    ACTION_LABELS,
    OUTPUT_DIR,
    REFERENCE_BASELINE_ALL,
    REFERENCE_BASELINE_AS_OF,
    REFERENCE_BASELINE_HIGH,
    REPORT_COLUMNS,
    TRIGGER_SORT_ORDER,
    UNRESOLVED_ID_WARN_PCT,
    Windows,
)
from .logic import SellerRow, open_tickets_cell, trigger_counts

log = logging.getLogger(__name__)

_TEMPLATES = Path(__file__).resolve().parent / "templates"


def _why(row: SellerRow) -> str:
    parts = [f"{row.complaints_90d} complaints"]
    if row.high_impact_90d:
        parts.append(f"{row.high_impact_90d} High-impact")
    n_open = len(row.open_tickets)
    if n_open:
        parts.append(f"{n_open} open")
    return ", ".join(parts)


def _action(row: SellerRow) -> str:
    key = row.primary_trigger.key if row.primary_trigger else ""
    return ACTION_LABELS.get(key, row.trigger_text or "")


def _vip_label(tier: str) -> str:
    return tier if tier in ("VIP 1", "VIP 2") else ""


def rows_to_dataframe(rows: list[SellerRow], windows: Windows) -> pd.DataFrame:
    records = []
    for r in rows:
        records.append(
            {
                "Action": _action(r),
                "Seller name": r.seller_name,
                "VIP": _vip_label(r.vip_tier),
                "Approval": r.approval_required,
                "Template": r.template_name,
                "Why": _why(r),
                "Open tickets": open_tickets_cell(r, windows.as_of),
                "Owner": r.hubspot_owner,
                "Prior action": r.prior_history,
                "ChargeBee ID": r.chargebee_id,
                "Status": r.status,
                "_vip": r.vip_tier in ("VIP 1", "VIP 2"),
                "_trigger_key": r.primary_trigger.key if r.primary_trigger else "",
                "_unresolved": r.unresolved_in_warehouse,
            }
        )
    df = pd.DataFrame(records)
    if df.empty:
        df = pd.DataFrame(columns=REPORT_COLUMNS)
    return df


def write_csv(df: pd.DataFrame, as_of_iso: str) -> Path:
    path = OUTPUT_DIR / f"enforcement_report_{as_of_iso}.csv"
    export = df[[c for c in REPORT_COLUMNS if c in df.columns]].copy()
    export.to_csv(path, index=False)
    log.info("Wrote CSV %s (%s rows)", path, len(export))
    return path


def write_html(
    df: pd.DataFrame,
    rows: list[SellerRow],
    windows: Windows,
    baselines: dict[str, float],
    unresolved_ids: list[str],
    total_ids: int,
) -> Path:
    path = OUTPUT_DIR / f"enforcement_report_{windows.as_of_iso}.html"
    env = Environment(
        loader=FileSystemLoader(str(_TEMPLATES)),
        autoescape=select_autoescape(["html"]),
    )
    counts = trigger_counts(rows)
    unresolved_pct = (len(unresolved_ids) / total_ids) if total_ids else 0.0
    warn_unresolved = total_ids > 0 and unresolved_pct > UNRESOLVED_ID_WARN_PCT

    display_cols = [c for c in REPORT_COLUMNS if c in df.columns]
    table_rows = []
    if not df.empty:
        for rec in df.to_dict(orient="records"):
            table_rows.append(
                {
                    "cells": [rec.get(c, "") for c in display_cols],
                    "vip": bool(rec.get("_vip")),
                    "trigger_key": rec.get("_trigger_key") or "",
                    "unresolved": bool(rec.get("_unresolved")),
                }
            )

    html = env.get_template("report.html").render(
        as_of=windows.as_of_iso,
        complaints_end=windows.yesterday_iso,
        complaints_start=windows.w90_start.isoformat(),
        ttm_end=windows.yesterday_iso,
        ttm_start=windows.ttm_start.isoformat(),
        baseline_all=baselines.get("all", 0),
        baseline_high=baselines.get("high", 0),
        ref_all=REFERENCE_BASELINE_ALL,
        ref_high=REFERENCE_BASELINE_HIGH,
        ref_as_of=REFERENCE_BASELINE_AS_OF,
        platform_lots=int(baselines.get("platform_lots") or 0),
        complaints_all=int(baselines.get("complaints_all") or 0),
        complaints_high=int(baselines.get("complaints_high") or 0),
        n_flagged=len(rows),
        n_vip=sum(1 for r in rows if r.vip_tier in ("VIP 1", "VIP 2")),
        counts=counts,
        trigger_order=list(TRIGGER_SORT_ORDER.keys()),
        columns=display_cols,
        table_rows=table_rows,
        warn_unresolved=warn_unresolved,
        unresolved_pct=unresolved_pct,
        unresolved_n=len(unresolved_ids),
        total_ids=total_ids,
        unresolved_sample=unresolved_ids[:25],
        trigger_labels={
            "fraud_override": "Fraud Override",
            "high_removal": "High-impact Removal",
            "high_full_suspension": "High-impact Full Suspension",
            "high_immediate_review": "High-impact Immediate Review",
            "standard_tier_3": "Standard Tier 3",
            "standard_tier_2": "Standard Tier 2",
            "standard_tier_1": "Standard Tier 1",
            "small_seller_floor": "Small-seller floor",
        },
        action_labels=ACTION_LABELS,
    )
    path.write_text(html, encoding="utf-8")
    log.info("Wrote HTML %s", path)
    return path
