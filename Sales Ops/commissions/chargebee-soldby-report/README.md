# Chargebee Sold By Weekly Report

Weekly Sunday/Monday report that surfaces Chargebee customers billed last week whose **Sold By** field is missing, so they can be filled in manually. Covers two views:

| Tab | Scope |
|---|---|
| Tab 1 — **New & Restart Customers** | Customers whose first-ever invoice landed in the window (NEW), plus customers with a new subscription on prior-customer history (RESTART) |
| Tab 2 — **Fixed Advertising Billed** | Customers who were billed for Fixed Advertising line items in the window (excludes Featured Auctions) |

Rows where `soldby_rep` is `NULL` or `Unattributed` are highlighted amber and tagged **MISSING**. For MISSING rows, a suggested rep is sourced from the most recent HubSpot deal owner on the matched company.

## Window
Sunday → Saturday, matching `00-query-conventions.mdc`. Default = the most recent complete week.

## How it runs (current — cache mode)
The agent (Claude) populates four JSON files in `output/cache/<week-start-date>/` from MCP queries, then a renderer writes the .xlsx.

```powershell
cd "Sales Ops\commissions\chargebee-soldby-report"
# Node (preferred — uses shared exceljs from Executive Agent/scripts/node_modules):
node src\render_xlsx.js                   # renders latest week
node src\render_xlsx.js --week 2026-05-03 # renders a specific week

# Python (alternative, requires a real Python install + openpyxl):
python -m venv .venv
.venv\Scripts\Activate.ps1
pip install -r requirements.txt
python src\render_xlsx.py
python src\render_xlsx.py --week 2026-05-03
# → output\chargebee_soldby_<week>_<yyyymmdd_hhmm>.xlsx
```

## Cache files (preserved per week)
Each weekly pull lives in its own subfolder named for the **Sunday of the window** (e.g. `output/cache/2026-05-03/`). The renderer auto-picks the latest. Old weeks remain available for backfill / re-render.

| File | Source |
|---|---|
| `new_customers.json` | Warehouse: customers whose `MIN(fact.charge_invoice.created_dt)` falls in window |
| `restart_customers.json` | Warehouse: new `subscription_id` in window + customer's first-ever invoice predates window |
| `advertising_billed.json` | Warehouse: Fixed Advertising filter from `.cursor/rules/revenue-categories.mdc` line 34-38 |
| `hubspot_suggestions.json` | HubSpot: most-recent deal owner per company, for MISSING rows only |

## Joining
- **Chargebee ↔ Warehouse**: `fact.charge_invoice.customer_id` == `dim.charge_customer.id` == Chargebee customer id
- **HubSpot ↔ Chargebee**: fuzzy match on company name (no Chargebee-ID property exists on HubSpot company records as of 2026-05-15)

## "Sold By" name format
The warehouse `soldby_rep` is the bare name (e.g., `Nicole McGonigal`). In Chargebee, you may append a commission-tier suffix (e.g., ` - Existing Customer`, ` - Marketing`) when pasting from the report. The renderer leaves this to the user — the **Suggested Sold By** column shows the HubSpot deal owner name without suffix.

## Future (live mode)
Add direct Chargebee/HubSpot/warehouse API access (a `src/pull_cache.py` that hits live APIs instead of MCP) so this can run on a cron without the agent in the loop. Stubbed for now.
