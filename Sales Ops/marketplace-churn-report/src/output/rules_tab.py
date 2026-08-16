"""Rules & Definitions sheet — generated from config so the workbook matches YAML."""

from __future__ import annotations

import io
from typing import Any

import yaml


def render_rules_document(
    rules: dict[str, Any],
    marketplace_plans: dict[str, Any],
    seasonal: dict[str, Any],
) -> str:
    """Plain-language spec + YAML echo for auditability."""
    buf = io.StringIO()
    buf.write("MARKETPLACE CHURN REPORT — RULES & DEFINITIONS\n")
    buf.write(f"Config version: {rules.get('version', '')}  Last updated: {rules.get('last_updated', '')}\n\n")

    buf.write("=== TIER (cadence) ===\n")
    buf.write("Computed from median days between posted marketplace auctions (T12M).\n")
    buf.write("Minimum auctions for median: ")
    buf.write(str(rules.get('tier', {}).get('min_auctions_for_median', '')))
    buf.write("\n\n")

    buf.write("=== MARKETPLACE PLAN CODES (Chargebee) ===\n")
    buf.write("Site: ")
    buf.write(str(marketplace_plans.get("site", "")))
    buf.write("\nPlan codes (must be confirmed with admin):\n")
    for c in marketplace_plans.get("plan_codes") or []:
        buf.write(f"  - {c}\n")
    if not marketplace_plans.get("plan_codes"):
        buf.write("  (none listed — populate marketplace_plans.yaml)\n")
    buf.write("\n")

    buf.write("=== SEASONAL OVERRIDES ===\n")
    buf.write(str(len(seasonal.get("sellers") or [])))
    buf.write(" manual seller row(s) in seasonal_sellers.yaml.\n\n")

    buf.write("=== FULL rules.yaml ===\n")
    buf.write(yaml.safe_dump(rules, sort_keys=False, allow_unicode=True))

    return buf.getvalue()
