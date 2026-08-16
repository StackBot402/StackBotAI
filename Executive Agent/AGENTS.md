# HiBid Reporting Workspace

This repo organizes HiBid reporting under **`Executive Agent`** (finance, exec summaries, CCO journal) and **`Sales Ops`** (pipeline, churn tools, commissions), sharing the same Postgres warehouse and `user-hibid-mcp` MCP server.

## Project Structure

```
.
├── Executive Agent/     Revenue, billing, journal; exec-facing workflows
│   ├── revenue/
│   ├── billing/
│   ├── journal/
│   └── scripts/          Shared automation (exec workbook, CCO docx, data JSON)
├── Sales Ops/            Commercial operations
│   ├── sales/
│   └── commissions/
└── .cursor/rules/        Workspace rules (glob-scoped below)
```

Each domain leaf folder has its own **`AGENTS.md`** (orientation), typically a **`spreadsheets/`** subfolder, and optional project subfolders (`pipeline-weekly/`, churn report, etc.).

## Rules Layout

Rules live at **`.cursor/rules/`** under the **`StackAI`** repo root:

### Cross-cutting rules (`00-*`, always apply)

| File | Purpose |
|---|---|
| `00-warehouse.mdc` | DB connection, core tables, standard SQL aliases |
| `00-query-conventions.mdc` | Date filters, exclusions, currency conversion |
| `00-account-overrides.mdc` | Warehouse dim values that don't match business logic |

### Scoped rules (`<domain>-*`, glob-restricted)

| Area | Glob (prefix) | Files |
|---|---|---|
| Revenue & exec workbook inputs | `Executive Agent/revenue/**` | `revenue-*`, `executive-snapshot-workflow.mdc` (also `Executive Agent/scripts/**`) |
| CCO journal | `Executive Agent/journal/**` | `cco-weekly-journal.mdc` |
| Sales snapshots / pipeline tools | `Sales Ops/pipeline-weekly/**`, `atx-discount/**`, `marketplace-churn-report/**`, `seller-verification-dashboard/**` | `sales-weekly-snapshot.mdc` (pipeline workbook) |
| Billing / commissions | _(none yet)_ | Future: `billing-*`, `commissions-*` with `Executive Agent/billing/**`, `Sales Ops/commissions/**` |

## `Executive Agent/scripts/`

Keeps **`build-exec-workbook.js`**, **`build-cco-journal-docx.js`**, shared **`Executive Agent/scripts/data/`** JSON used by exec + revenue refresh. Paths in those scripts point at **`Executive Agent/revenue/...`** and **`Sales Ops/...`** (e.g. pipeline weekly).

**`Executive Agent/revenue/scripts/`** keeps domain-local Node helpers (`update-weekly-reports.js`, etc.) with relative paths to **`../spreadsheets/`**.

## Key MCP Tools (`user-hibid-mcp`)

- `run_query` — execute SELECT against warehouse Postgres
- `get_data_source_schema`, `docs_get_schema` — inspect tables before querying
- `chargebee_*` — billing reconciliation
- `confluence_*`, `jira_*` — publishing / tracking

## Common Tasks

| Task | Where to look |
|---|---|
| Update weekly revenue reports | `Executive Agent/revenue/AGENTS.md` |
| Executive summary workbook, Top Movers TTM | `.cursor/rules/executive-snapshot-workflow.mdc`; run `Executive Agent/scripts/build-exec-workbook.js` |
| CCO weekly journal `.docx` | `.cursor/rules/cco-weekly-journal.mdc`; run `Executive Agent/scripts/build-cco-journal-docx.js` |
| Track sales pipeline | `Sales Ops/AGENTS.md` |
| Calculate commissions | `Sales Ops/commissions/AGENTS.md` |
| One-off billing analysis | `Executive Agent/billing/AGENTS.md` |
| Add a recurring data-quality check | `revenue-recurring-checks.mdc` (when working under `Executive Agent/revenue/**`) |
| Modify revenue category mappings | `.cursor/rules/revenue-categories.mdc` |
| Modify date/currency conventions | `.cursor/rules/00-query-conventions.mdc` |
