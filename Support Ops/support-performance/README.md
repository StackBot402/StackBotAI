# Weekly Support Performance

Sunday Intercom pull for the weekly ELT pack. Fills **Support Answer %** (inbound phone answer rate) and **Customer Sentiment** (average conversation rating) so those tiles are not blank when the sales pack builds.

This is part of the **Sunday 07:00 America/Chicago** pack, not a Monday job. Run it **before** `npm run refresh` in `Executive Agent/pipeline-tracker`.

## What it measures

| Tile | Source | Definition |
|---|---|---|
| Support Answer % | Intercom Calls API, or MCP phone conversations | Inbound calls in the last completed Sun–Sat week that were answered ÷ inbound calls. REST uses `answered_at` / `talk_time`. MCP uses `Last inbound call state` (`Answered` / `Answered callback`); abandoned, voicemail, and no-answer count as missed. Outbound (`Last outbound call state` / `admin_initiated`) is excluded from the rate. |
| Customer Sentiment | Intercom conversation ratings | Average `conversation_rating.score` (or `.rating`) for ratings **replied** in that same week. Shown as `4.2 / 5`. |

Also writes inbound/missed/outbound counts, CSAT (% rated 4–5), and new conversation mix (phone / chat / email).

## Run

**Agent chat (preferred):** Intercom MCP → `node apply.mjs --stdin` with the conversation JSON. No `.env` required.

**REST fallback** (token in `.env`):

```bash
cd "Support Ops/support-performance"
node due.mjs            # exit 10 if this Sunday period is unstamped
node pull.mjs           # writes data/output/ + pipeline-tracker data/elt-overrides.json
node due.mjs stamp      # only after a successful pull
```

`--as-of YYYY-MM-DD` reproduces a past week. `--dry-run` prints JSON without writing files.

## Outputs

| File | Purpose |
|---|---|
| `data/output/latest.json` | Full metrics payload |
| `data/output/<reportSunday>.json` / `.html` | Dated copy (report Sunday = day after the completed Saturday) |
| `Executive Agent/pipeline-tracker/data/elt-overrides.json` | `supportAnswerPct` + `customerSentiment` consumed by PPT + HTML + email |

## Catch-up

See `.cursor/rules/support-performance-catchup.mdc`. Do not stamp if Intercom failed. Do not skip this pull because the sales pack already ran — empty tiles are the failure mode this job exists to prevent.
