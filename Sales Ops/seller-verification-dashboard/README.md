# HiBid Seller Verification Dashboard

Weekly Python tool that pulls newly onboarded sellers, runs fraud-pattern checks (name dedup, geo clustering, activity anomalies, contact dedup, optional Claude web-presence verification), scores each one, and produces an HTML + CSV review report.

Use it before passing new onboards to the account services team.

---

## Two run modes

| Mode | When | Data source |
|---|---|---|
| **Cache mode** (default during fine-tuning) | Iterating on rules / scoring / report layout | JSON files in `output/cache/`, populated by the agent via `user-hibid-mcp` queries |
| **Live mode** | Production / scheduled runs | Direct `psycopg2` connections to `warehouse`, `production-auction`, `production-profile` (creds in `.env`) |

The CLI is identical for both — `--from-cache` switches modes.

---

## Setup

```bash
cd "Sales Ops/seller-verification-dashboard"
python -m venv .venv
.venv\Scripts\activate          # PowerShell
pip install -r requirements.txt
copy .env.example .env
```

Then edit `.env`:
- For **cache mode**: leave DB fields blank, optionally set `ANTHROPIC_API_KEY` for `--web-check`.
- For **live mode**: fill in `WAREHOUSE_*`, `AUCTION_*`, `PROFILE_*`.

---

## CLI usage

```bash
python main.py --doctor                         # check connections + cache
python main.py --from-cache                     # last 7 days, both formats (default)
python main.py --from-cache --days 14           # last 14 days
python main.py --from-cache --from-date 20260301 --to-date 20260307   # historical backtest
python main.py --from-cache --web-check         # add Claude web-presence checks for flagged sellers
python main.py --from-cache --format csv        # CSV only
```

Live mode (requires `.env` creds): drop `--from-cache`.

---

## Weekly Chargebee verification (invoice-driven HTML/CSV)

The **`tools/weekly_report.js`** report reads JSON under `output/cache/`. To refresh **each week** from the warehouse (cohort + cross-account matches + bad-debt watch + Claude web search) and regenerate HTML/CSV in one step:

**Node (no Python)** — recommended:

```bash
cd "Sales Ops/seller-verification-dashboard"
npm install
node tools/weekly_verification_run.mjs
```

**Python** (if you use `main.py` / venv already):

```bash
python weekly_verification_run.py
```

- **Default invoice window**: last completed **Sunday → Saturday** week (same convention as `00-query-conventions.mdc`).
- **`--rolling-through-today`**: rolling **7-day** window ending today.
- **`--week-start 20260511`**: explicit Sunday `YYYYMMDD` (Saturday = +6 days).
- **`--skip-web`**: skip Anthropic web_search (saves cost; web-driven scores stay stale unless you keep an older `web_presence.json`).
- **`--skip-report`**: only rewrite cache JSON; skip `node tools/weekly_report.js`.

Requires **`WAREHOUSE_DB_*`** in `.env`. **`ANTHROPIC_API_KEY`** is optional if **`--skip-web`**. **Node** must be on `PATH` for the HTML step (and for `weekly_verification_run.mjs`).

---

## Risk levels

| Level | Score | Meaning |
|---|---|---|
| HIGH | 60–100 | Do not activate until investigated |
| MEDIUM | 30–59 | Review before full activation |
| LOW | 1–29 | Minor flags; monitor |
| CLEAN | 0 | No fraud signals |

Name-match contribution is capped at 50 of 100, so a seller with multiple duplicate-name flags can still be differentiated by other signals (geo, activity, web).

---

## Output

Each run drops two files in `output/`:
- `seller_review_YYYYMMDD_HHMM.html` — self-contained, openable in any browser
- `seller_review_YYYYMMDD_HHMM.csv`  — spreadsheet-friendly summary

---

## Phases

- **Phase 1** ✓ pull + name similarity + geo clustering + report
- **Phase 2** ✓ enrichment + activity + contact dedup + scoring
- **Phase 3** ✓ Claude web-presence (`--web-check`)
- **Phase 4** (future) cron schedule, email delivery, Jira ticketing for high-risk, historical tracking

---

## Backtest workflow

To test the rules against an older week:

```bash
python main.py --from-cache --from-date 20260301 --to-date 20260307
```

Note: the existing-seller universe is current (not point-in-time), so a backtest answers *"would today's tooling have flagged that week's onboards?"* — useful for tuning, not a perfect historical replay.

---

## Project layout

```
seller-verification-dashboard/
├── main.py                      # CLI entry point
├── config.py                    # env loading, thresholds, paths
├── data/
│   ├── pull_new_sellers.py      # warehouse: dim.company + lookups
│   ├── pull_existing.py         # warehouse: full company list
│   └── enrich_sellers.py        # production-auction: org/auctions/comms
├── checks/
│   ├── name_similarity.py       # rapidfuzz exact + token_sort
│   ├── geo_clustering.py        # same-city batches
│   ├── activity_check.py        # post-onboarding anomalies
│   ├── contact_dedup.py         # shared email/phone/domain
│   └── web_presence.py          # Claude + web search
├── scoring/risk_scorer.py       # 0-100 composite, capped name contribution
├── report/generate_html.py      # self-contained HTML report
├── output/                      # generated reports + cache/ subfolder
├── requirements.txt
├── .env.example
└── README.md
```
