# Sales Coaching Report — Spec

Weekly per-rep sales coaching reports for AE / Senior AE managers at HiBid. Reports pull from HubSpot CRM via the HubSpot MCP server and render to branded PDFs (one per rep) for sharing in 1:1s.

**Quick start:** see [Workflow — generating this week's reports](#workflow--generating-this-weeks-reports) at the bottom. Spec details start below.

## Role Scope
**Applies to:** Account Executives and Senior Account Executives only.
**Excludes:** Sales management (Mark Beacom, Ben Taylor).

## Reps
| Name              | HubSpot Owner ID |
|-------------------|------------------|
| Evan Connell      | 83728744         |
| Ian Wilshusen     | 81112274         |
| Brittany Mosier   | 81039405         |
| Ryan Schommer     | 79763086         |
| Dalton Schmitt    | 83728740         |
| Trevor Dey        | 81039406         |
| Ramsey Nitzel     | 81039403         |
| Jenny Tran        | 79763075         |

## Targets (Per Rep)
Source: https://402ventures.atlassian.net/wiki/spaces/Sales/pages/945095007/Current+Quarter+Targets

All AEs carry the same quarterly targets. Track each category independently.

| Category              | Quarterly | Weekly Pace |
|-----------------------|-----------|-------------|
| Net New Sellers       | 65        | 5/week      |
| New Software MRR      | $5,590    | $430/week   |
| Monthly GMV Potential | $1.25M    | $96K/week   |
| Payments MPV          | $600K MPV | $46.2K/week |
| Advertising           | $65K      | $5K/week    |

## HubSpot Pipelines
| Pipeline                 | Internal Value  | Goal Categories                              |
|--------------------------|-----------------|----------------------------------------------|
| New Seller Pipeline      | `default`       | New Sellers, Software MRR, Monthly GMV       |
| Global Payments Pipeline | `721766976`     | Payments                                     |
| Ads Pipeline             | `721662475`     | Ads                                          |

### Important: cross-pipeline closed-won queries
The literal `dealstage = "closedwon"` filter **only matches the default pipeline**. Each pipeline has its own internal stage IDs. To query closed-won across all pipelines, filter on the system property `hs_is_closed_won = true` instead. Same idea for closed-lost — use `hs_is_closed = true` and bucket by stage / a custom `is_won` flag client-side.

| Pipeline             | "Closed Won" stage ID |
|----------------------|-----------------------|
| New Seller (default) | `closedwon`           |
| Global Payments      | `1052383400`          |
| Ads                  | `1052365936`          |

## New Seller Pipeline Stages
Hard caps differ by **motion** (inbound vs. outbound) — only Discovery differs; the other stages share one cap. See [Inbound vs. Outbound Classification](#inbound-vs-outbound-classification) below.

| Stage        | Value                  | Inbound cap | Outbound cap | Notes                              |
|--------------|------------------------|-------------|--------------|------------------------------------|
| Discovery    | `qualifiedtobuy`       | 3 days      | 60 days      | Outbound prospecting moves slower  |
| Free Trial   | `presentationscheduled`| 30 days     | 30 days      | urgent at 25 — trial is 30d. Cap raised 21→30 effective the 2026-06-05 run (the 2026-05-29 reports used 21). |
| Proposal     | `decisionmakerboughtin`| 10 days     | 10 days      |                                    |
| Onboarding   | `1052383553`           | 7 days      | 7 days       |                                    |
| Closed Won   | `closedwon`            | —           | —            |                                    |
| Closed Lost  | `closedlost`           | —           | —            |                                    |

### Inbound vs. Outbound Classification
Source of truth: https://402ventures.atlassian.net/wiki/spaces/Sales/pages/929890344/Deal+Management+Rules

Motion is read from the deal's **Deal Source** (`lead_source`) and **Deal Subsource** (`lead_subsource`). A deal is **inbound** only if either field is one of these values; **everything else — including blank/unrecognized — falls back to outbound** (the longer 60-day Discovery leash; we'd rather give a miscategorized deal more room than flag it stale at 3 days).

| Motion   | Deal Source values            | Deal Subsource values                          |
|----------|-------------------------------|------------------------------------------------|
| Inbound  | `AF Free Trial`, `HiBid Seller Lead`, `Call In` | `AuctionFlex Free Trial`, `HiBid Seller Form`, `Call In` |
| Outbound | everything else (`Prospecting`, `Trade Show`, `WHSL Market Week`, `Website`, `Intercom`, …) + blank | everything else + blank |

The sets and `classifyMotion()` / `capForStage()` live in `scripts/lib/config.mjs`.

## Key HubSpot Properties
- `hubspot_owner_id` — rep assignment
- `pipeline` — filter by pipeline
- `dealstage` — current stage
- `amount` — Software MRR (deal value)
- `expected_revenue` — Monthly GMV Potential
- `lead_source` — Deal Source (drives inbound/outbound motion → Discovery hard cap)
- `lead_subsource` — Deal Subsource (secondary motion signal; inbound if either field matches)
- `notes_last_contacted` — last call/email/meeting (use this for "no contact" flags, NOT `notes_last_updated`)
- `notes_last_updated` — any activity including notes/tasks
- `num_notes` — total activity count
- `hs_is_stalled` — HubSpot auto-flag (20% longer than rep's own avg for that stage)
- `hs_v2_date_entered_*` / `hs_v2_date_exited_*` — stage timestamps
- `closedate` — win/loss date
- `createdate` — deal creation date

## Report Structure

### Section 1: Goal Progress (per rep, quarterly)
For each of the 5 categories independently:
- **Actual:** Query closed-won deals in the relevant pipeline, QTD, filtered by `hubspot_owner_id`. Use `hs_is_closed_won = true` to match closed-won deals across all pipelines (the literal `closedwon` stage value only matches the default pipeline).
- **New Sellers** = count of closed-won in `default` pipeline
- **Software MRR** = sum of `amount` on closed-won in `default` pipeline
- **Monthly GMV** = sum of `expected_revenue` on closed-won in `default` pipeline
- **Payments MPV** = sum of `expected_revenue` on closed-won in `721766976` pipeline (target is dollar-denominated MPV, not deal count)
- **Advertising** = sum of `amount` on closed-won in `721662475` pipeline (Ads pipeline carries the dollar amount on `amount`, not `expected_revenue`)
- **Pace:** `attainment_pct` vs `quarter_elapsed_pct`. Ahead (green) if attainment >= elapsed + 5%, Behind (red) if attainment < elapsed - 5%, On Pace (yellow) otherwise.

### Section 2: Pipeline Health (per rep)
- **Lead Conversion:** Qualified leads → deals created, QTD. If lead data unavailable, use deal creation count as proxy.
- **Deal Win Rate:** `closed_won / (closed_won + closed_lost)` — calculate trailing 30d AND trailing 90d. Trend: 30d > 90d = Accelerating, 30d < 90d = Decelerating, within 5pts = Steady.
- **Stale Deals:** Primary = `hs_is_stalled`. Hard cap overrides from stage table above. Flag deals exceeding either threshold. Free Trial 25d+ flagged as TRIAL EXPIRING.
- **Pipeline Coverage:** `open_pipeline_value / remaining_quota`. Healthy >= 3x, Warning < 2x.

### Section 3: Activity & Coaching Signals (per rep, weekly)
- **Deals touched this week:** deals with `notes_last_updated` in last 7 days
- **7-day no contact:** open deals where `notes_last_contacted` > 7 days ago or null
- **14-day no contact:** open deals where `notes_last_contacted` > 14 days ago or null
- **Zero-activity wins:** closed-won QTD where `num_notes = 0` (replication risk)
- **Closed-lost review queue:** losses from past 7 days with deal name, stage at loss, days in pipeline, activity count
- **HubSpot calling adoption:** placeholder — requires engagement data access from HubSpot admin

## Implementation Notes
- Use `notes_last_contacted` for contact flags (calls/emails/meetings only), not `notes_last_updated`
- `hs_is_stalled` is per-rep dynamic. Hard caps catch reps whose average is itself too slow.
- Engagement data (call/email/meeting breakdown) requires HubSpot admin to enable "AI-assistant access to sensitive engagement data"
- Targets are uniform now. If a rep ever needs a custom override, add a `targets_override` object to their entry.

## Quarter / Week Numbering
Use the same convention defined in [.cursor/rules/sales-weekly-snapshot.mdc](../../.cursor/rules/sales-weekly-snapshot.mdc): 13-week quarters, week 1 = the Sun–Sat week containing Jan 1 of that year.

## Workflow — generating this week's reports

The script in `scripts/` consumes raw HubSpot search responses (saved as JSON) and renders one branded PDF per rep.

### Layout
```
coaching-weekly/
├── README.md                  (this spec)
├── scripts/                   Node.js renderer
│   ├── package.json
│   ├── render-reports.mjs     entry point
│   └── lib/
│       ├── config.mjs         reps, targets, pipelines, stage caps
│       ├── quarter.mjs        13-week quarter math
│       ├── metrics.mjs        attainment / win rate / stale / coverage
│       └── render.mjs         HTML template (HiBid-branded)
├── data/<YYYY-MM-DD>/         raw HubSpot data (4 JSON files per rep)
│   ├── <rep-slug>.closedWonQTD.json
│   ├── <rep-slug>.closed90d.json
│   ├── <rep-slug>.openDefault.json
│   └── <rep-slug>.createdQTDTotal.json
└── reports/<YYYY-MM-DD>/      rendered output
    ├── <rep-slug>.html
    └── <rep-slug>.pdf
```

### Steps
1. **Ask the agent**: *"Pull this week's coaching data for all reps"*. The agent runs 4 HubSpot MCP queries per rep (8 × 4 = 32 calls), saving each response verbatim to `data/<today>/<rep-slug>.<query>.json`. (Subagents handle one rep each, in parallel.)
2. **First render** — produces machine-only tables and the per-rep `*.metrics.json` sidecar that the commentary step needs:
   ```powershell
   cd "Sales Ops/coaching-weekly/scripts"
   npm install   # one time
   node render-reports.mjs        # uses latest dated dir under data/
   # or pin a date:
   node render-reports.mjs 2026-05-15
   ```
3. **Ask the agent**: *"Write coaching commentary for all reps"*. The agent dispatches a subagent per rep; each reads `<rep>.metrics.json` (plus optionally the raw deal JSON) and writes `<rep>.commentary.json` with five fields: `headlineRead`, `section1Notes`, `section2Notes`, `section3Notes`, `recommendation`. This is the synthesis/narrative layer — without it the PDFs are accurate-but-flat.
4. **Re-render** to bake the commentary into each PDF:
   ```powershell
   node render-reports.mjs
   ```
5. PDFs land in `reports/<date>/`. Share per-rep with each manager.

### Exec rollup (team-level pulse)

After step 4, the same data drives a one-page **Exec Pulse PDF** for the VP / founder — the people who manage the managers. Different altitude, same source of truth.

6. **Build the rollup** — aggregates the 8 `metrics.json` sidecars and detects exception reps:
   ```powershell
   node build-exec-rollup.mjs   # uses latest dated dir under data/
   # or pin a date:
   node build-exec-rollup.mjs 2026-05-15
   ```
   This writes `data/<date>/exec-rollup.metrics.json` and renders `reports/<date>/exec-rollup.pdf` (without commentary yet).
7. **Ask the agent**: *"Write the exec pulse commentary for this week"*. One subagent reads `exec-rollup.metrics.json` (plus optionally the per-rep commentary files for context on artifacts like bulk-cleanup waves) and writes `exec-rollup.commentary.json`.
8. **Re-run** `node build-exec-rollup.mjs` to bake the Pulse Read into the PDF.

The exec rollup answers four questions:
- **Are we going to hit the quarter?** Team-level attainment across all 5 categories with #reps ahead/onpace/behind per category.
- **Where is the risk?** Team pipeline coverage (ratio for New Sellers / Software MRR / Monthly GMV) — flagged when ratio &lt; 2x.
- **Is the team getting better or worse?** Team trailing 30d vs 90d win rate + trend label, with cleanup-wave artifacts called out in the Pulse Read.
- **Which reps need a manager check-in?** Four exception buckets surface outliers:
  - **At-risk**: behind on 3+ of 5 goals
  - **Decelerating**: 30d win rate dropped 10+ pts vs 90d (with min 10 closed deals so it's not noise)
  - **No coverage**: New Seller pipeline coverage &lt; 1x remaining quota
  - **Stale pileup**: more than 75% of open deals over hard cap (and ≥20 deals)

Thresholds live in `scripts/lib/exec-rollup.mjs` under `EXCEPTION_THRESHOLDS`.

### Exec commentary shape
```json
{
  "headlineRead":    "Top-line: are we tracking Q2? Dominant pattern?",
  "attainmentNotes": "5 categories interpreted at team level.",
  "riskNotes":       "Coverage quality — propped by stale or real?",
  "trendNotes":      "30d vs 90d with cleanup artifact callout.",
  "exceptionsNotes": "Which reps appear in multiple exception buckets — names.",
  "recommendation":  "ONE leadership-level move this week (process/policy/focus)."
}
```

### Per-rep data pull (the 4 queries)
The renderer expects each rep's 4 files. The agent uses the HubSpot MCP `search_crm_objects` tool with these filters (Owner IDs in the rep table above):

| File | Filter | Properties |
|---|---|---|
| `*.closedWonQTD.json`     | `hubspot_owner_id = <id>` + `hs_is_closed_won = true` + `closedate >= Q2_start_ms` | dealname, pipeline, dealstage, amount, expected_revenue, deal_currency_code, closedate, createdate, num_notes, lead_source, lead_subsource |
| `*.closed90d.json`        | `hubspot_owner_id = <id>` + `hs_is_closed = true` + `closedate >= 90d_ago_ms` | dealname, pipeline, dealstage, amount, closedate, createdate, num_notes, lead_source, lead_subsource |
| `*.openDefault.json`      | `hubspot_owner_id = <id>` + `pipeline = "default"` + `dealstage NOT IN ["closedwon","closedlost"]` | dealname, pipeline, dealstage, amount, expected_revenue, deal_currency_code, hs_is_stalled, hs_v2_date_entered_*, notes_last_contacted, notes_last_updated, createdate, num_notes, lead_source, lead_subsource |
| `*.createdQTDTotal.json`  | `hubspot_owner_id = <id>` + `createdate >= Q2_start_ms` | just `dealname`, limit 1 (we only need `total`) |

Use the system properties `hs_is_closed_won` / `hs_is_closed` so the filter works across all 3 pipelines.

### Renderer behavior
- Reads `data/<date>/<rep-slug>.<query>.json` (each file is the full MCP response object; the renderer pulls `.results` and `.total`).
- Computes the 3 report sections defined above and writes `<rep-slug>.metrics.json` next to the data files (sidecar used by the commentary step).
- Reads `<rep-slug>.commentary.json` if present and injects 5 Coach's-Read blocks (headline + per-section notes + recommendation). If missing, PDFs render without commentary (accurate but flat).
- Renders one branded HTML page → headless Chrome → PDF (Letter, 0.5in margins, backgrounds enabled).
- On Windows, prefers the system Chrome install if present; falls back to puppeteer's bundled Chromium.
- Targets, rep roster, pipeline IDs, and stage caps all live in `scripts/lib/config.mjs`. Keep that file in sync with this spec.

### Commentary JSON shape
Each `<rep-slug>.commentary.json` is a flat object — strings only, no nested arrays/objects:
```json
{
  "headlineRead": "1 paragraph synthesizing the dominant story this week.",
  "section1Notes": "Why each goal landed where it did. Not a restatement of numbers.",
  "section2Notes": "Win-rate trend with artifact callout, stale pattern, coverage quality.",
  "section3Notes": "Activity discipline — no-contact, zero-activity wins, recent-loss pattern.",
  "recommendation": "ONE concrete next step for the 1:1."
}
```
Markdown is supported inside each field: `**bold**` and inline backtick code. Each field renders as a Coach's-Read callout in the PDF.
