# Weekly Seller Enforcement Report

Scheduled Python job that produces the **Weekly Enforcement Report** defined in [Weekly Enforcement Report — Specification](https://402ventures.atlassian.net/wiki/spaces/Support/pages/1422852113) (parent: [Seller Accountability & Enforcement Policy](https://402ventures.atlassian.net/wiki/spaces/Support/pages/1419804689)).

This folder is self-contained. Run everything from `support-ops/purchase-concerns/` (in this workspace: `Support Ops/purchase-concerns/`).

## What it does

1. Pulls trailing-90-day Purchase Concern **tickets** from Intercom (attribute keys discovered at runtime).
2. Pulls TTM GMV, VIP tier, 90-day lots sold, onboarded date, and domain from the warehouse (`dim.company` + `fact.snapshot_daily_auction`).
3. Dedups complaints (same bidder + same lot = one), computes rates vs. the live platform baseline, and applies Standard / High-impact / Fraud Override / small-seller triggers plus log-based escalations.
4. Looks up the **HubSpot company owner** (not warehouse `soldby_rep`).
5. Writes `data/output/enforcement_report_YYYY-MM-DD.csv` and `.html`.
6. Emails the HTML (CSV attached) and posts a Slack summary + CSV. Slack summaries include each flagged seller's open ticket IDs (and a copy-paste ID list) — no bidder names.
7. **Reads** `data/enforcement_log.sqlite` for prior history and time-based ladder moves. Humans **write** the log after sending, via the CLI below.

`--dry-run` is the default until you confirm the output looks right.

## Setup

```bash
cd support-ops/purchase-concerns
python -m venv venv
# Linux/macOS
source venv/bin/activate
# Windows
.\venv\Scripts\Activate.ps1

pip install -r requirements.txt
copy .env.example .env   # Windows: Copy-Item .env.example .env
```

Fill in `.env`. Use a **read-only** warehouse user. Never commit `.env`.

Required Slack bot scopes: `chat:write`, `files:write`. Invite the bot to `SLACK_CHANNEL_ID`.

## First dry run

```bash
python -m enforcement_report.main
```

Optional:

| Flag | Purpose |
|---|---|
| `--dry-run` / `--no-send` | Write files only (default) |
| `--send` | Email + Slack |
| `--no-email` / `--no-slack` | Skip one channel (with `--send`) |
| `--as-of YYYY-MM-DD` | Reproduce a past run (windows end the day before) |
| `--limit N` | Cap the Intercom pull for testing |
| `--skip-hubspot` | Skip REST owner lookup when no `--owners-json` |
| `--owners-json PATH` | Inject HubSpot owners from MCP (`{chargebee_id: name}`) |

Weekly catch-up looks up owners through the **HubSpot MCP connector** (`user-hubspot`), writes `data/output/hubspot_owners.json`, and rebuilds with `--owners-json`. `HUBSPOT_PRIVATE_APP_TOKEN` is optional.

Watch the log for:

- `Ticket type attribute names: ...`
- `First ticket attribute keys (do not guess — discovered): ...`
- `Resolved attribute map: ...`

If a field is missing, set the matching `INTERCOM_ATTR_*` override in `.env` to the exact key from that log line and re-run.

Outputs land in `data/output/`. Open the HTML and confirm columns, baselines (computed vs published Aug 2026 0.127 / 0.062), VIP flags, and trigger explanations before using `--send`.

A coverage warning in the header means **>10%** of Auctioneer Customer IDs failed `dim.company` lookup — do not ignore it.

## Enforcement log CLI

The job never writes enforcement actions. After Account Services sends a communication:

```bash
python -m enforcement_report.log add \
  --seller-id 12345678 \
  --seller-name "Example Auction Co" \
  --action "Tier 1 warning" \
  --metrics "6 complaints, 4.1/1,000 = 32× baseline" \
  --approved-by "n/a" \
  --sent-by "you@hibid.com" \
  --notes ""

python -m enforcement_report.log list
python -m enforcement_report.log list --seller-id 12345678 --json
```

Canonical `--action` values:

- `Tier 1 warning`
- `Tier 2 suspension`
- `High-impact full suspension`
- `High-impact immediate review`
- `Tier 3 removal`
- `Fraud override suspension`
- `Small-seller management review`
- `Reinstatement`

Those rows become next week's "Prior enforcement history" and drive the 14-day Tier 1 → Tier 2 and second-Tier-2-in-12-months → Tier 3 escalations.

## Scheduling

**Cursor catch-up (no warehouse password):** Monday **09:00 America/Chicago** in `data/schedule.json`. Idle Cursor does nothing. The next **agent chat** in this workspace after that time runs a dry-run report and stamps `data/output/last_run.json`. Change weekday/time in `schedule.json`. Check / stamp:

```
.\venv\Scripts\python.exe -m enforcement_report.due
.\venv\Scripts\python.exe -m enforcement_report.due stamp
```

Unattended (PC off / no Cursor) still needs a read-only `WAREHOUSE_DSN` plus OS cron or a self-hosted GitHub Action:

```cron
0 12 * * MON cd /path/to/support-ops/purchase-concerns && ./venv/bin/python -m enforcement_report.main --send >> data/output/run.log 2>&1
```

GitHub Actions workflow is at `.github/workflows/weekly-report.yml` (`0 12 * * 1`). Use it only with a **self-hosted runner** that can reach Postgres, and store every `.env` value as a repo secret. If this folder is not the git root, copy that workflow to the repository's `.github/workflows/` and set `defaults.run.working-directory` to `Support Ops/purchase-concerns`.

## Guardrails

- Any unreachable data source (Intercom, warehouse, HubSpot, SMTP, Slack) exits non-zero and posts an error to Slack when Slack is configured. A silently skipped week is worse than a noisy failure.
- Zero flagged sellers still sends a short "no triggers this week" email/Slack post (when `--send`).
- HubSpot misses are `"None assigned"` — expected, not an error. Duplicate company records: prefer `*.hibid.com`. Weekly runs use the HubSpot MCP connector, not a private-app token.

## Intercom note

Purchase Concerns are Intercom **tickets**. This job uses `POST /tickets/search` filtered by ticket type + `created_at`, not `POST /conversations/search`, because conversation search cannot filter by ticket type. Ticket / conversation IDs are what appear in the open-tickets column.

## Spec sources

- [Weekly Enforcement Report — Specification](https://402ventures.atlassian.net/wiki/spaces/Support/pages/1422852113)
- [Seller Accountability & Enforcement Policy](https://402ventures.atlassian.net/wiki/spaces/Support/pages/1419804689)
- [Enforcement Communication Templates](https://402ventures.atlassian.net/wiki/spaces/Support/pages/1420099585) (Intercom macro names on the Template column)
