# Marketplace Churn Report

Weekly-refreshed Excel workbook: marketplace **churn risk**, **churned log**, **seller reference**, and **rules & definitions**. This package lives under `Sales Ops/marketplace-churn-report/` and does **not** modify existing sales spreadsheet templates.

## Prerequisites

- Python 3.11+
- Dependencies: `pip install -r requirements.txt`

## Run

From this directory (`marketplace-churn-report/`):

```bash
python -m src.main --sample
```

Writes `output/marketplace_churn_report.xlsx` (gitignored).

**Live data:** not wired yet. Without `--sample`, `src.main` exits with an error until Chargebee, warehouse, and Intercom connectors are implemented and the seller reference pipeline is built from live pulls.

## Configuration

| File | Purpose |
|------|---------|
| `config/rules.yaml` | All numeric thresholds (tier boundaries, triggers, severity, cause codes list) |
| `config/marketplace_plans.yaml` | **Required** Chargebee plan codes that count as marketplace (single source of truth) |
| `config/seasonal_sellers.yaml` | Manual seasonal windows (overrides pattern-only detection) |
| `refresh/software_mrr_af.json` | Optional: software (category) trailing vs prior invoiced totals + Auction Flex workstation seat snapshot per window (`queries/export_software_mrr_af_windows.sql`) fed into `generate_churn_report.js` |

## Environment (upcoming)

| Variable | Purpose |
|----------|---------|
| `CHURN_REPORT_WAREHOUSE_URL` | SQLAlchemy Postgres URL for HiBid warehouse |
| `INTERCOM_ACCESS_TOKEN` | Intercom API token |
| Chargebee API key / site | Set per Chargebee SDK conventions (see `src/sources/chargebee.py`) |
| `CHURN_REPORT_ALLOW_EMPTY_PLAN_LIST` | Set to `1` only for dev when `marketplace_plans.yaml` is intentionally empty |

## Tests

```bash
pytest
```

## Confirm before production

1. **Marketplace plan codes** — enumerate with Chargebee admin; fill `config/marketplace_plans.yaml`.
2. **Warehouse** — table/column names for posted auctions, GMV, category, ad spend (`Featured` / `Fixed Ad`).
3. **Intercom** — tag IDs for competitor mentions and complaint routing.
4. **Output** — local path vs SharePoint (automation TBD).
5. **Refresh cadence** — weekly (confirm with stakeholders).

## v1 limitations (spec)

- **Software MRR + AF seats:** Loaded from `refresh/software_mrr_af.json` when present. Secondary signal **Software MRR downgrade** uses the same 80% rule vs **prior window** invoiced SOFTWARE net cents (warehouse category). **AF “users”** are a **monthly billing snapshot**: the **single latest** invoice in each 90d window that carries AFX Cloud Monthly or AFX Legacy Workstation lines (`dim.charge_account` ids **24** and **32**); on that invoice we take **MAX(quantity_amt) per account id** (so duplicate lines do not 3× the count), then add across 24 + 32 if both appear. This is not a sum of seat quantities across every bill in the trailing 90 days—not true login-based user counts.

- Auction Flex subscription state does not affect classification (AF-only retention is surfaced on the Churned Log for context).
- AF360 / v10 login activity is not available — soft churn without corroboration does not auto-promote to Churned.
- HubSpot CSM metadata — future integration.

## Implementation status

Skeleton complete: config-driven rules, cadence/tier helpers, signal and classification scaffolding, sample fixture pipeline, xlsx writer with frozen headers and dropdowns.

**Next:** populate marketplace plan list, implement `sources/*.py` pulls, build full Seller Reference from a single merged query path, complete signal strings per row, seasonal primary trigger, backtest harness, and `python -m src.main` without `--sample`.

**Version:** 0.2 (see `config/rules.yaml`)
