# Weekly investor pipeline workbook

Quarterly revenue + pipeline report sent to investors. Updated weekly, snapshotted each Sunday/Monday.

## Files

- `<YYYY>Q<N>_Weekly Pipeline.xlsx` — **live workbook** for the current quarter (updated in place each week)
- `snapshots/<YYYYMMDD>_Weekly Sales Report_<weekNum>.xlsx` — dated weekly copies
- `templates/investor-pipeline-template.xlsx` — blank structure for spinning up the next quarter
- `scripts/save-snapshot.mjs` — copies the live workbook into `snapshots/` with the standard filename

## Sections in the workbook

Each of these has a **Pipeline** tab + a **YTD monthly breakdown** tab:

- Payments
- Software
- Customers
- Advertising

## Weekly routine (Sunday/Monday) — MCP-based

You open Cursor and say something like **"run the weekly investor pipeline sync"**.
The agent does the rest:

1. Close Excel if open (the live workbook).
2. Agent queries HubSpot via the MCP connection (Global Payments, New Seller, Restarts pipelines).
3. Agent reads `Executive Agent/revenue/spreadsheets/weekly-comparisons.xlsx` for Ads.
4. Agent computes all sheet values (Closed Won cumulative, Pipeline-by-Stage snapshot, monthly rollups, Summary).
5. Agent writes a payload JSON and runs:
   ```powershell
   cd scripts
   node apply-writes.mjs --payload writes.json
   ```
6. Agent runs `npm run snapshot` to file the dated snapshot under `snapshots/`.

The sync is dry-run-first by default — agent will show the change report before saving.

### Alternative: Private-App-token path (unattended)

If you ever get HubSpot admin rights and want Sunday morning automation, the existing
`sync-pipeline.mjs` orchestrator + `.env`-loaded private app token is wired up and ready.
See `.env.example` for token setup.

## Quarter rollover

When week 14 / 27 / 40 starts (Q2 / Q3 / Q4):

1. Copy `templates/investor-pipeline-template.xlsx` to this folder, rename to `<YYYY>Q<N>_Weekly Pipeline.xlsx`.
2. Fill in the new quarter's targets.
3. `save-snapshot.mjs` auto-detects the matching `<YYYY>Q<N>_Weekly Pipeline.xlsx` based on the just-ended week.

## Rules

- `.cursor/rules/investor-weekly-snapshot.mdc` — week numbering, snapshot naming, quarter math
