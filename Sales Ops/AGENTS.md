# Sales Ops — pipeline & commercial tooling

Sales-side reporting and analysis lives directly under **`Sales Ops/`** (alongside **`commissions/`**). Each project below is its own folder. For **commission** planning and spreadsheets, see **`commissions/AGENTS.md`**.

## Projects

```
Sales Ops/
├── pipeline-weekly/                Weekly sales pipeline workbook + dated snapshots
│   ├── 2026Q2-sales-pipeline.xlsx     (live template — you edit this each week)
│   └── snapshots/                     (dated copies — one per Sunday)
│       └── <YYYYMMDD>_Weekly Sales Report_<weekNum>.xlsx
├── marketplace-churn-report/       Code project that generates a churn report (Python/JS)
├── atx-discount/                   ATX-related tooling — see README
├── seller-verification-dashboard/  Weekly seller verification report tooling
├── coaching-weekly/                Weekly per-rep AE coaching reports (HubSpot)
└── commissions/                    Sales rep commissions — see commissions/AGENTS.md
```

When adding a new sales workflow, give it its **own folder under `Sales Ops/`** rather than mixing files into an existing one.

## Weekly Pipeline Snapshot Workflow

Each Sunday:

1. **You** update `pipeline-weekly/2026Q2-sales-pipeline.xlsx` with the week's data (or run HubSpot sync once that is wired — see `pipeline-weekly/README.md`).
2. **Ask the agent**: *"Save this week's sales snapshot"* **or** run locally from **`Sales Ops`** (or `pipeline-weekly/scripts`): `cd pipeline-weekly/scripts && npm install && npm run snapshot` (close Excel first).
3. The agent / script will:
   - Compute today's `YYYYMMDD` and the just-ended week number
   - Copy the template to `pipeline-weekly/snapshots/<date>_Weekly Sales Report_<weekNum>.xlsx`
   - Confirm the file was created

The naming + week-numbering convention is fully documented in `.cursor/rules/sales-weekly-snapshot.mdc`.

### HubSpot (pipeline + closed-won revenue)

- **Cursor MCP:** `user-hubspot` must be connected in Cursor Settings if you want the agent to query HubSpot in chat.
- **Automation / scheduler:** use a HubSpot **private app** token and the scripts in `pipeline-weekly/scripts/` (`discover-hubspot`, then `sync-hubspot` once `hubspot-mapping.json` is filled). Full workbook fill still needs a RevOps mapping from HubSpot pipelines/stages to each row in the four tracker tabs — see `pipeline-weekly/README.md`.

### Naming Examples

| Run on | Snapshot file |
|---|---|
| Sun 4/19/2026 | `20260419_Weekly Sales Report_16.xlsx` |
| Sun 4/26/2026 | `20260426_Weekly Sales Report_17.xlsx` |
| Sun 5/3/2026 | `20260503_Weekly Sales Report_18.xlsx` |

## Active Rules for These Folders

**Cross-cutting (`00-*`):**

- `00-warehouse.mdc`
- `00-query-conventions.mdc`
- `00-account-overrides.mdc`

**Sales-scoped (`sales-*`, glob `Sales Ops/pipeline-weekly/**` for snapshots):**

- `sales-weekly-snapshot.mdc` — snapshot/copy convention for the pipeline workbook
- `sales-coaching-weekly.mdc` — weekly per-rep AE coaching reports (glob `Sales Ops/coaching-weekly/**`)

## Future Rules to Consider

When the workflow grows, add:

- `sales-data-sources.mdc` — where pipeline data comes from (Salesforce? warehouse? manual entry?)
- `sales-stages.mdc` — pipeline stage definitions and conventions
- `sales-template-structure.mdc` — layout of the live template (sheets, columns, formulas)
- `sales-template-update-workflow.mdc` — if the template should be auto-updated from a data source

## Quarter Rollover

When Q3 2026 begins, you'll likely want to swap to `2026Q3-sales-pipeline.xlsx` inside `pipeline-weekly/`. Update `.cursor/rules/sales-weekly-snapshot.mdc` to point at the new template name (or generalize it to `*-sales-pipeline.xlsx`).
