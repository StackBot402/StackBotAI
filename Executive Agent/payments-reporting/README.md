# Payments reporting

Monthly Global Payments volume + adoption package.

## Your habit

1. Drop the two source files into `Volume/<YYYY>/<Month>/`
   - Translink processing volume `.xlsx`
   - ActiveMIDs `.xlsx`
2. Ask Cursor: **run payments monthly for \<Month\> \<Year\>**  
   (or run locally after GMV is refreshed — see below)

That builds Combined (stays in the month folder), updates the Global workbook, refreshes GMV from the warehouse, writes all project outputs, **then Cursor will**:
1. Ask you to approve Slack sends (exec `#executive-leadership` + payroll DM to Kenzie/Chris)
2. Show the DJ incentive draft for you to copy, tweak, and send personally

## Folder map

```
Volume/
  <YYYY>/<Month>/          ← drop Translink + ActiveMIDs here; Combined lands here too
  Global/
    Global Payments Volume - 402 Ventures.xlsx
    backups/               ← auto backups before each Global update
  _archive/                ← remittance PDFs, one-offs

reference/
  Customer & Product Map - July 2026_v2.0.xlsx
                           ← Global Payments MID → warehouse / Chargebee customer map

output/
  volume/                  ← monthly totals / combined split
  adoption/                ← gmv-monthly.csv + adoption-monthly.csv
  customer-volume/         ← per-MID history + summary workbook
  growth/                  ← MoM / YoY growers & decliners
  decks/                   ← exec PPT (LATEST + dated)
  _debug/                  ← rollup/validation noise
  <each project>/archive/<YYYY-MM>/   ← dated snapshots of that run
```

## Monthly job

```bash
npm run monthly -- 2026 July
# or
node run-monthly.js 2026 July
```

Flags:
- `--gmv-json <file>` — apply warehouse GMV MCP result, then continue
- `--skip-gmv` — use existing `output/adoption/gmv-monthly.csv`
- `--skip-ppt` — skip executive summary deck

Steps inside the job:
1. `build-combined-volume.js`
2. `update-global-payments-volume.js`
3. `rollup-volume.js`
4. GMV refresh (warehouse via HiBid MCP) → `fetch-gmv.js`
5. `adoption-report.js`
6. `customer-volume-report.js`
7. `growth-report.js`
8. `make-exec-summary-ppt.js`
9. `exec-summary.js` → Slack-ready narrative in `output/exec-summary/LATEST-slack.md`
10. `payments-specialist-incentive.js` → DJ Anderson MoM bonus calc + Slack drafts in `output/incentive/`

### Payments Specialist incentive
- Person: DJ Anderson (`dj-anderson@hibid.com`, Slack `U0BDZ0QAWQY`)
- Metric: MoM growth in processing volume **excluding HiBid MID**
- Tiers (from Volume Growth Monthly Incentive schedule):

| MoM growth | Bonus |
|---|---|
| $1–1.9M | $100 |
| $2–2.9M | $250 |
| $3–3.9M | $500 |
| $4–4.9M | $750 |
| $5M+ | $1,000 |

**Pay history:** `output/incentive/incentive-ledger.csv` — upserted every run (amounts due by month). Status columns: `calculated` → `hr_notified` → `paid`.

**Payroll notify (Slack):** Kenzie Garrison + Chris Stiegal  
Draft: `output/incentive/LATEST-slack-payroll.md`  
Config: `payrollSlack.recipients` in `config/payments-specialist-incentive.json`

**Specialist draft (Nate sends personally):** DJ Anderson  
Draft: `output/incentive/LATEST-slack-specialist.md`  
Shown in chat after the exec + payroll Slack approval prompt. Not auto-sent via Slack MCP.  
Config: `specialistSlack.slackUserId` in `config/payments-specialist-incentive.json`

```bash
npm run incentive:specialist -- 2026-07
npm run incentive:specialist -- --backfill   # rebuild ledger for all months
```

Config: `config/payments-specialist-incentive.json`

## GMV from the warehouse

Node cannot call MCP itself. Cursor uses the HiBid MCP `run_query` tool on dataSource `warehouse` with [`sql/gmv-monthly.sql`](sql/gmv-monthly.sql), then:

```bash
node fetch-gmv.js --from-mcp-json result.json
```

Amounts match the historical payments series: `dim.auction` GMV cents ÷ 100 by `close_dt` month (no FX divide).

## One-off scripts

Still available individually via `package.json` (`rollup:volume`, `ppt:exec`, etc.) if you need to re-run a single step.

## Note on Global workbook location

Canonical path: `Volume/Global/Global Payments Volume - 402 Ventures.xlsx`  
If Excel still has the old file open at `Volume/Global Payments Volume - 402 Ventures.xlsx`, close it and delete that leftover — scripts already read from `Volume/Global/`.
