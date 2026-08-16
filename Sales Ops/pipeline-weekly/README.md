# Weekly sales pipeline workbook

Live template: `2026Q2-sales-pipeline.xlsx`  
Archived copies: `snapshots/<YYYYMMDD>_Weekly Sales Report_<weekNum>.xlsx`

Naming and week math match `.cursor/rules/sales-weekly-snapshot.mdc`.

## What runs today (no HubSpot)

Close Excel, then from this folder:

```powershell
cd scripts
npm install
npm run snapshot
```

That copies the live template into `snapshots/` with the correct filename for **today’s** date (warns if today isn’t Sunday).

## HubSpot connection

The **Cursor HubSpot MCP** (`user-hubspot`) must be fixed in Cursor Settings if you want in-chat pulls. For **scheduled / unattended** runs, use a **HubSpot private app** token instead (same API the MCP would call).

1. HubSpot → Settings → Integrations → Private Apps → Create app.
2. Scopes (minimum to start): `crm.objects.deals.read`, `crm.schemas.deals.read` (add quotes/companies later if needed).
3. Copy the access token.
4. In `pipeline-weekly/scripts/`, create `.env`:

   ```
   HUBSPOT_ACCESS_TOKEN=pat-na1-xxxx
   ```

5. List pipelines and stages (paste into `hubspot-mapping.json`):

   ```powershell
   npm run discover-hubspot
   ```

6. Copy `hubspot-mapping.example.json` → `hubspot-mapping.json` and replace placeholder pipeline/stage IDs with real ones from your portal.

7. Proof-of-life counts:

   ```powershell
   npm run sync-hubspot
   ```

`sync-from-hubspot.mjs` currently **only** counts open deals per configured pipeline. **Filling the Excel from HubSpot** requires a mapping workshop: each row under “Pipeline by Stage” / “Bookings” in `1a`, `2a`, `3a`, `4a` must correspond to specific HubSpot stage IDs (and possibly deal type or line-of-business properties). Once that mapping is agreed, extend `sync-from-hubspot.mjs` to write cells with `xlsx` (same approach as `Sales Ops/atx-discount/_build`).

## Fully automatic weekly run (later)

When sync writes the workbook:

1. Schedule **Task Scheduler** (or CI) on **Sundays** after you’re happy with sync quality.
2. Action: `node "c:\StackAI\Sales Ops\pipeline-weekly\scripts\save-snapshot.mjs"`  
   Optionally chain: `npm run weekly` in `scripts/` (sync then snapshot) once sync is implemented.
3. Ensure `.env` is available to the task (or set `HUBSPOT_ACCESS_TOKEN` as a system env var).

## Related docs

- `../AGENTS.md` — high-level sales folder workflow
- `.cursor/rules/sales-weekly-snapshot.mdc` — snapshot naming and quarter/week rules
