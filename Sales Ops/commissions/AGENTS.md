# Sales Rep Commissions

**Location:** `Sales Ops/commissions/` — part of **Sales Ops** alongside the pipeline / commercial tooling.

Calculation and tracking of sales rep commissions.

## Files

- **`monthly-commission-report/`** — automated monthly commission workbook builder.
  Warehouse (`run_query` MCP) → per-month JSON cache → Node/exceljs renderer →
  `Commission_Report_<Month><Year>.xlsx` (7 tabs). See its `README.md` for the
  commission plan, account-id categorisation, and the run procedure. The
  commission plan, rates, rep map, and manual inputs live in
  `monthly-commission-report/config.js`.
- **`chargebee-soldby-report/`** — weekly report flagging customers billed with a
  missing "Sold By" rep (feeds attribution quality, upstream of commissions).
- `Copy of Commission Calculator excl Payments (002).{xlsx,csv}` — the legacy
  manual calculator the monthly report automates (reference for target layout).

## Status

`monthly-commission-report` is the live tool. Key facts a future agent must know:

1. **No Chargebee API key exists** — pull from the warehouse via `run_query`
   (dataSource `warehouse`). The categorisation reuses
   `.cursor/rules/{revenue-categories,revenue-detail-mappings,00-account-overrides}.mdc`.
2. **"Sold By" is customer-level** in the warehouse (`dim.charge_customer.soldby_rep`)
   and **never carries the tier suffix** (Marketing/Existing/New/Legacy/Advertising).
   Those tags drive rates and exist only in Chargebee's custom field — supply them
   via a Chargebee "Sold By" export dropped in `monthly-commission-report/input/`.
   With no export the tool runs untagged (defaults) and warns.
3. Running the renderer is allowlisted in `.claude/settings.json` (PowerShell gate
   exception, alongside the coaching-weekly renderers).
4. After a successful `build_report.js` check, **`src/build_mom_html.js` runs
   automatically** and writes the MoM commission + base-pay HTML
   (`output/MoM_Commission_*_vs_*.html` and `MoM_Commission_Base_Pay_latest.html`).
   Needs the prior month's `Commission_Report_*.xlsx` + per-rep workbooks already
   on disk; skips with a warning if not. Standalone: `node src/build_mom_html.js --month YYYY-MM`.
5. If you formalise the plan into rules, add `.cursor/rules/commissions-plans.mdc`
   with `globs: ["Sales Ops/commissions/**"]`; until then `config.js` + the
   project `README.md` are the source of truth.
## Active Rules for This Folder

Currently only the cross-cutting rules apply:

- `00-warehouse.mdc`
- `00-query-conventions.mdc`
- `00-account-overrides.mdc`

(No `commissions-*` rules exist yet.)
