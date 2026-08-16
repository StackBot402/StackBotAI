# Revenue Reporting

Weekly HiBid revenue reports under **`Executive Agent/revenue/`**, sourced from the Postgres warehouse, refreshed every Sunday at 7am Central Time.

## Files

- `spreadsheets/daily-revenue-detail.xlsx` — daily breakdown across 22 revenue sub-columns, one sheet per year (2017–2026)
- `spreadsheets/weekly-comparisons.xlsx` — weekly key metrics + revenue totals, year blocks of 22 rows each
- `spreadsheets/executive-summary.xlsx` — standalone exec workbook (`Latest`, weekly snapshot tabs, `Trends`); built by `Executive Agent/scripts/build-exec-workbook.js`. **Top Movers:** by category = TTM YoY gross (live formulas on hidden `_data_*` mirrors); **established** customers = TTM YoY net; **new sellers** = trailing **90 days** ending reporting Saturday (first activity and net in that same window) — from `Executive Agent/scripts/data/top-movers.json`.

## How to Trigger an Update

Open this workspace and tell the agent:

> *"Update this week's revenue reports."*

The agent will:
1. Read the rules in `.cursor/rules/` (cross-cutting `00-*` rules + `revenue-*` rules auto-load when working in this folder)
2. Determine the target week (just-ended Sun–Sat) and prior week
3. Query the warehouse using documented mappings
4. Compare to current sheet values
5. Auto-apply per refresh policy + flag anything needing review
6. Run any `revenue-recurring-checks.mdc` checks (e.g., 1st-of-month James G Murphy Co. fees)
7. Save and present a change summary

## Active Rules for This Folder

When you open any file under **`Executive Agent/revenue/`**, these rules auto-load:

**Cross-cutting (`00-*`, always-apply):**
- `00-warehouse.mdc`
- `00-query-conventions.mdc`
- `00-account-overrides.mdc`

**Revenue-scoped (`revenue-*`, glob `Executive Agent/revenue/**`):**
- `revenue-categories.mdc` — top-level buckets (HiBid, Auction Flex, AF360, Featured, Advertising)
- `revenue-detail-mappings.mdc` — sub-column account ID mappings (most-edited file)
- `revenue-key-metrics.mdc` — GMV, THV, FX rules
- `revenue-spreadsheet-structure.mdc` — exact xlsx layouts
- `revenue-weekly-workflow.mdc` — cadence, refresh policy, formula preservation
- `revenue-recurring-checks.mdc` — James G Murphy Co. monthly check, etc.

**Executive workbook (loads under `Executive Agent/revenue/**` and `Executive Agent/scripts/**`):**
- `executive-snapshot-workflow.mdc` — `executive-summary.xlsx` tab layout, weekly `node build-exec-workbook.js` run (from **`Executive Agent/scripts`**), **Top Movers TTM YoY** (category + customer), SQL + `top-movers.json` / `_build-ttm-top-movers.js` refresh steps

## Common Edits

| Change | File to edit |
|---|---|
| New product / pricing change → new account ID | `.cursor/rules/revenue-detail-mappings.mdc` |
| New top-level category | `.cursor/rules/revenue-categories.mdc` |
| New recurring data-quality check | `.cursor/rules/revenue-recurring-checks.mdc` |
| Schedule / cadence change | `.cursor/rules/revenue-weekly-workflow.mdc` |
| Sheet structure change (year rollover, new sub-column) | `.cursor/rules/revenue-spreadsheet-structure.mdc` |
| Executive summary workbook / Top Movers logic | `.cursor/rules/executive-snapshot-workflow.mdc` + `Executive Agent/scripts/build-exec-workbook.js` |
| Refresh customer Top Movers (TTM net vs prior TTM) | Warehouse query per `executive-snapshot-workflow.mdc`, then `node Executive Agent/scripts/data/_build-ttm-top-movers.js`, then `node Executive Agent/scripts/build-exec-workbook.js` |
