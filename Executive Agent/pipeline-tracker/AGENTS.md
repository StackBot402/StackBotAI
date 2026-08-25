# Q3 Pipeline Tracker

HTML + Excel tracker (Software $MRR, Customers count, Payments $ARR, Ads $k) driven by one snapshot (HubSpot + warehouse).

This folder is a **new** tracker. Do **not** call `Executive Agent/weekly-pipeline/scripts/sync-pipeline.mjs` or `apply-writes.mjs`. Do not write into `*Weekly Pipeline.xlsx`.

## Outputs

| File | What it is |
|---|---|
| `data/q3-2026.json` | Snapshot (13 weeks, current-week open stages, YTD months) |
| `tracker.html` | Local HTML: Summary first, then Software, Customers, Payments, Ads (weekly + YTD each). Year/Quarter filter. Also copied to `public/index.html` for Vercel. |
| `2026Q3_Pipeline Summary.xlsx` | Workbook: Summary + Software + Customers + Payments + Ads weekly and YTD sheets |
| `2026Q3_ELT_Weekly.pptx` | 2-slide ELT pack from the last completed week, styled like the HTML Summary tab: slide 1 KPI tiles + QTD vs Q3 plan table, slide 2 Highlights |
| `weekly-sales-reports/YYYYMMDD_Weekly Sales Report_{n}/` | Dated copy of the three files (html / xlsx / pptx). `YYYYMMDD` is the **Sunday after** the completed Sat; `{n}` is that Sunday’s ISO week of year. W7 (ends 8/15) → `20260816_Weekly Sales Report_33`. |
| `data/summary-overrides.json` | Q3 Summary targets ($k): GMV 10000 ($10m), Featured 1196, Fixed 580. |
| `data/elt-overrides.json` | Slide-1 Support Answer % and Customer Sentiment. Sunday catch-up writes these from Intercom (`Support Ops/support-performance`). `null` renders an em dash. |
| `data/schedule.json` | Sunday 07:00 America/Chicago catch-up. Email `nate@hibid.com`, Slack DM Nate. |
| `data/historical-quarters/` | Frozen prior-quarter workbooks (`YYYYQn_Pipeline.xlsx`) plus `snapshots.json` for the HTML Year/Quarter filter. Reference only — do not refresh from HubSpot. Re-parse with `node parse-historical.mjs`. |

Regenerate both from JSON:

```powershell
cd "Executive Agent/pipeline-tracker"
npm run build
```

## Data rules

- Q3 = 13 Sun–Sat weeks. **W1 Sunday = 2026-06-28** (America/Chicago). W6 ends Sat 8/8; W7 is 8/9–8/15.
- **Net New Closed Won:** New Seller pipeline `default`, stage `closedwon`, `closedate` ≤ that week’s Saturday. Cumulative. Sum `amount` ($MRR). Blank/null amount → $0.
- **Restarts Closed Won:** pipeline `720603561`, stage `1052367984`, same close-date rule.
- **Pipeline by stage:** Discovery `qualifiedtobuy`, Free Trial `presentationscheduled`, Proposal `decisionmakerboughtin`, Onboarding `1052383553`. Weekly sheets, Summary, HTML, and PPT fill **through the last completed Saturday** (`reportWeekIndex`). The in-progress week stays blank until that Saturday closes. **Prior weeks** are frozen in `data/stage-history.json` (W1–W6 came from the Software Pipeline sheet). When the quarter-week rolls forward, the just-finished week’s numbers are stamped into that file — HubSpot cannot reconstruct them later. Do not overwrite a week that already has values.
- **Implied forecast:** Net New cumulative / weekNum × 13 (Restarts excluded).
- **To-go coverage:** Total open pipeline / (Q3 plan − Net New booked).
- Software Q3 budget: **$42,900**. Customers Q3 budget: **330**. Payments Q3 budget: **$336,600**. Ads Q3 budget: **$1,775.8k**.
- **Summary tab:** QTD / target / implied forecast / status for Customers, Software $k MRR, Monthly GMV Potential, Payments $k ARR, and Total Ad Sales — always the **last completed week** (week cell = 7 after W7, not 8). Featured and Fixed are indented under Total Ads. **GMV** = HubSpot `expected_revenue` on **New Seller** deals (Gross Merchandise Volume), reported in **$k**. QTD = closed-won cumulative. Blank GMV → $0. **Not MPV** and not Payments. Q3 targets in `data/summary-overrides.json`: GMV **$10,000k** ($10m), Featured **$1,196k**, Fixed **$580k**.
- **Ads $k (warehouse, not HubSpot, not weekly-comparisons.xlsx):** Featured Auctions = `ca.id IN (169, 73, 70, 168, 232)`. Fixed Advertising = `(ca.category = 'Advertising' OR ca.id IN (298, 331)) AND ca.id NOT IN (169, 73, 70, 168, 232)`. `ci.net_cents / 100`, standard void/deleted exclusions, `inv.created_dt` Sun–Sat weeks. Round Featured and Fixed to 1 decimal $k separately, then add. Q3 plan $1,775.8k. Weekly budgets: W1–W5 $119.0, W6–W9 $149.6, W10–W13 $145.5 (from the 4a/4b sheets). Jan–Jun 2026 and all of 2025 monthly are frozen in `data/ads-history.json`. Jul–Dec from Q3 warehouse weeks (Thu-anchor). 2025 weekly comparison is `data/raw/ads_weekly_2025.json` (Q3 2025 weeks starting Sun 2025-06-29).
- Customers tab is the same New Seller + Restarts pull, **counts** instead of $MRR. Stage **counts** for W1–W6 are frozen in `data/stage-history.json` (from the 3a sheet). Customers YTD Jan–Jun and 2025 are frozen in `data/customers-ytd-history.json` (from the 3b sheet). Do not overwrite on refresh.
- **Payments $ARR:** Global Payments pipeline `721766976`. Value = HubSpot `estimated_monthly_credit_card_volume` × **12** × **0.0085** (85 bps residual). **Do not use `amount`.** Blank/null MPV → $0. Closed Won stage `1052383400`. Q3 bookings start **Monday 2026-06-29** (sheet W1 header); a Sunday 6/28 close stays in Q2. Open stages: Engagement `1052383395`, Statements `1052383396`, Rate Analysis `1052383397`, Onboarding `1052383398` (Installation `1052383399` folds into Onboarding). Exclude bulk placeholders from **open pipeline only**: exact names `Gp Top 200`, unlabeled `20xxQn GP - ASP`, and `Notes …` dumps. Named sellers (e.g. `2025Q3 GP-ASP Jeff Boone…`) stay in. W1–W6 stage $ are frozen in `data/payments-stage-history.json` (from the 1a sheet). Payments YTD Jan–Jun and 2025 are frozen in `data/payments-ytd-history.json`. Do not overwrite on refresh.
- YTD months: Thursday-anchor. **Jan–Jun 2026 and all of 2025** are frozen in `data/ytd-history.json` (from the 2b sheet). Do not overwrite on refresh. Jul–Dec come from Q3 HubSpot weeks. Total row is Net New only; Restarts are a separate (grey) row.

IDs live in `data/hubspot-mapping.json`.

## Weekly refresh (agent + HubSpot MCP)

Say **“refresh the pipeline tracker.”** No HubSpot private-app token.

### 0. Pull support performance (same Sunday)

From `Support Ops/support-performance` run `node pull.mjs` **before** `npm run refresh`. That fills `data/elt-overrides.json` (`supportAnswerPct`, `customerSentiment`) from Intercom inbound calls + conversation ratings for the last completed Sun–Sat week. See `.cursor/rules/support-performance-catchup.mdc`.

### 1. Pull HubSpot into `data/raw/`

Use `user-hubspot` → `hubspot-search-objects` (`objectType: deals`, `limit: 100`, paginate with `after`). Properties: `dealname`, `amount`, `expected_revenue`, `estimated_monthly_credit_card_volume`, `dealstage`, `pipeline`, `closedate`. Sort `closedate` ascending.

`expected_revenue` is **Monthly GMV Potential** on New Seller deals (Gross Merchandise Volume). Payments uses `estimated_monthly_credit_card_volume` (MPV), not GMV.

**New Seller Closed Won** — save `ns_cw_p1.json`, `ns_cw_p2.json`, …

```
filterGroups: [{ filters: [
  { propertyName: "pipeline", operator: "EQ", value: "default" },
  { propertyName: "dealstage", operator: "EQ", value: "closedwon" },
  { propertyName: "closedate", operator: "GTE", value: "2026-06-28T00:00:00.000Z" }
]}]
```

Keep deals whose **Chicago** close date is on/after 2026-06-28. Do not filter by invoice status.

**Restarts Closed Won** — `restarts_cw_p1.json`, …

```
pipeline = 720603561
dealstage = 1052367984
closedate GTE 2026-06-28
```

**Open stages (no date filter)** — current snapshot:

| File | Stage |
|---|---|
| `ns_discovery.json` | `qualifiedtobuy` |
| `ns_ft_p1.json` + `ns_ft_p2.json` | `presentationscheduled` |
| `ns_proposal.json` | `decisionmakerboughtin` |
| `ns_onboarding.json` | `1052383553` |

Each of those: `pipeline = default` AND `dealstage = <id>`. Paginate until a page has no `paging.next.after`.

**Payments Closed Won** — `gp_cw_p1.json`, `gp_cw_p2.json`, …

```
pipeline = 721766976
dealstage = 1052383400
closedate GTE 2026-06-28
```

Include `estimated_monthly_credit_card_volume`. Keep deals whose **Chicago** close date is on/after 2026-06-28.

**Payments open stages (no date filter)** — current snapshot:

| File | Stage |
|---|---|
| `gp_engagement_p1.json` + p2 + p3 | `1052383395` Engagement |
| `gp_statements.json` | `1052383396` |
| `gp_rate.json` | `1052383397` Rate Analysis |
| `gp_onboarding_p1.json` + p2 + p3 | `1052383398` Onboarding **OR** `1052383399` Installation |

**Ads weekly** — `user-hibid-mcp` → `run_query` (`dataSource: warehouse`). Save `data/raw/ads_weekly_2026.json` as `{ weeks: [{ week, featured, fixed }] }` with **dollars** (`net_cents/100`), not $k. Sun–Sat buckets: W1 `20260628–20260704` … W13 `20260920–20260926`. A Sunday refresh will omit the new week until invoices post — leave that week blank; Summary uses the last completed week’s QTD. Do **not** read `weekly-comparisons.xlsx`.

```sql
SELECT
  CASE
    WHEN inv.created_dt BETWEEN 20260628 AND 20260704 THEN 1
    WHEN inv.created_dt BETWEEN 20260705 AND 20260711 THEN 2
    WHEN inv.created_dt BETWEEN 20260712 AND 20260718 THEN 3
    WHEN inv.created_dt BETWEEN 20260719 AND 20260725 THEN 4
    WHEN inv.created_dt BETWEEN 20260726 AND 20260801 THEN 5
    WHEN inv.created_dt BETWEEN 20260802 AND 20260808 THEN 6
    WHEN inv.created_dt BETWEEN 20260809 AND 20260815 THEN 7
    WHEN inv.created_dt BETWEEN 20260816 AND 20260822 THEN 8
    WHEN inv.created_dt BETWEEN 20260823 AND 20260829 THEN 9
    WHEN inv.created_dt BETWEEN 20260830 AND 20260905 THEN 10
    WHEN inv.created_dt BETWEEN 20260906 AND 20260912 THEN 11
    WHEN inv.created_dt BETWEEN 20260913 AND 20260919 THEN 12
    WHEN inv.created_dt BETWEEN 20260920 AND 20260926 THEN 13
  END AS wk,
  ROUND(SUM(CASE WHEN ca.id IN (169, 73, 70, 168, 232) THEN ci.net_cents ELSE 0 END)::numeric / 100.0, 2) AS featured,
  ROUND(SUM(CASE WHEN ((ca.category = 'Advertising' OR ca.id IN (298, 331)) AND ca.id NOT IN (169, 73, 70, 168, 232)) THEN ci.net_cents ELSE 0 END)::numeric / 100.0, 2) AS fixed_adv
FROM fact.charge_item ci
JOIN fact.charge_invoice inv ON ci.invoice_id = inv.id
JOIN dim.charge_account ca ON ci.account_id = ca.id
WHERE inv.created_dt BETWEEN 20260628 AND 20260926
  AND ci.voided_flag = false AND ci.deleted_flag = false AND inv.deleted_flag = false
GROUP BY 1 ORDER BY 1
```

`ads_weekly_2025.json` is frozen (Q3 2025 weeks starting 2025-06-29). Do not overwrite unless asked.

### 2. Stamp the current week and rebuild

`compute-snapshot.mjs` stamps the in-progress calendar week from today’s America/Chicago date (W1 = 6/28). **Last complete week** is the prior Saturday. Summary, Excel, HTML, and PPT report that completed week; the in-progress week stays blank.

```powershell
npm run refresh
```

That writes `data/q3-2026.json`, then the live `tracker.html` / xlsx / pptx at the folder root (and `public/index.html` for Vercel), and copies those three into `weekly-sales-reports/YYYYMMDD_Weekly Sales Report_{n}/` named for the Sunday after the completed week. `npm run archive` copies the current live files without rebuilding.

To publish the HTML as a web app (one bookmarkable URL): `npx vercel login` once, then `npm run deploy` after a build. Turn on Vercel Deployment Protection so it is not public. The page updates when we deploy, not on every browser refresh.

### 3. Reconcile before calling it done

Open the JSON `reconciliation` object (or the HTML footer).

- **W6 Net New $MRR must be $17,720** (delta 0). If it drifts, check Chicago close-date bucketing vs UTC, and whether a deal closed on 6/28 00:xx UTC actually landed on 6/27 CDT (exclude it).
- W6 Restarts on the old sheet was **$10,020**.
- **W6 Payments Closed Won must be $304,776** (delta 0). Formula is MPV × 12 × 0.0085, not `amount`.
- **W6 Ads cumulative must be $706.5k** (delta 0). Featured + Fixed, 1-decimal $k, then summed.
- Future weeks (after the last completed week) must be JSON `null` / blank cells, **not** `$0`.

### 4. When this is the Sunday due run, send it

Email `nate@hibid.com` with the **weekly HTML attached** and Excel / PowerPoint as OneDrive hyperlinks. Slack DM `U0BBUGMDZ1D` with the same bullets. Run `node send-pack.mjs --dir weekly-sales-reports/<folder>` — default `send_mode` is `attach` in `data/schedule.json` (SMTP via gitignored `.env`). Body: one metric per line with implied **% of Q3**, plus Support Answer % and Customer Sentiment from `elt-overrides.json`. Do not paste base64. Then `node due.mjs stamp`. Stamp support-performance too (`cd "Support Ops/support-performance" && node due.mjs stamp`). See `.cursor/rules/weekly-sales-report-catchup.mdc` and `.cursor/rules/support-performance-catchup.mdc`.

### 5. Do not

- Do not run `sync-pipeline.mjs` / `apply-writes.mjs`.
- Do not email or Slack the pack except on a due Sunday run, or when the user explicitly asks to send.
