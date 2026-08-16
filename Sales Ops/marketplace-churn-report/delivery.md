---
report: marketplace-churn-report
to:
  - TODO@hibid.com          # CSMs / account managers
cc:
  - TODO@hibid.com          # sales leadership
  - nathan-stack@hibid.com
subject: "Marketplace Churn Report — week of {{week_start}}"
attach:
  - "output/marketplace_churn_report.xlsx"
schedule: ""                # cron, when ready to automate. Suggested: "0 9 * * MON"
timezone: "America/New_York"
---

Hi team,

Attached is the weekly **Marketplace Churn Report** for the window ending **{{week_end}}**.

Four tabs:

1. **Churn Risk** — sellers currently trending toward churn, ranked by severity.
2. **Churned Log** — sellers that crossed the churn threshold this window (with cause codes).
3. **Seller Reference** — supporting context: cadence tier, plan, GMV, software MRR, AF seats.
4. **Rules & Definitions** — thresholds and trigger logic (read-only — see `config/rules.yaml` for changes).

### What to do

**Churn Risk tab — high/critical severity rows:**

1. Reach out to the seller within **48 hours** of receipt.
2. Log the outreach in HubSpot against the company record (note the cause code from the row).
3. If the seller confirms they're leaving, flag the row back to Sales Ops so we can move it to the Churned Log next refresh.

**Churned Log tab:**

1. Confirm the cause code is correct. If it's wrong or missing context, reply with the correction.
2. If retention is still possible (e.g., soft churn, AF-only retained), note it in HubSpot.

**Seasonal sellers** are excluded from triggers when a manual window is set in `config/seasonal_sellers.yaml` — let Sales Ops know if a seller is being mis-classified.

Reply-all with questions on definitions; rule changes go through Sales Ops.

Thanks,
Sales Ops
