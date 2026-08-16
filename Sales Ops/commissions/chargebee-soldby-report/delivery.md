---
report: chargebee-soldby-report
to:
  - TODO@hibid.com          # primary recipients who fill in Sold By
cc:
  - nathan-stack@hibid.com
subject: "Chargebee Sold By — week of {{week_start}}"
attach:
  - "output/chargebee_soldby_{{week_start}}_*.xlsx"   # latest run for the window
schedule: ""                # cron, when ready to automate. Suggested: "0 8 * * MON"
timezone: "America/New_York"
---

Hi team,

Attached is the **Chargebee Sold By** report for the week of **{{week_start}}** (Sun–Sat).

Two tabs:

1. **New & Restart Customers** — first-ever invoice in the window (NEW), or new subscription on an existing customer (RESTART).
2. **Fixed Advertising Billed** — customers billed for Fixed Advertising line items in the window (excludes Featured Auctions).

### What to do

**Tab 1 — New & Restart Customers.** For every row highlighted **amber / tagged MISSING**:

1. Open the customer in Chargebee.
2. Set the **Sold By** field to the correct rep. The **Suggested Sold By** column shows the most-recent HubSpot deal owner on a fuzzy-matched company — confirm before pasting.
3. Append the commission-tier suffix where applicable (e.g., ` - Existing Customer`, ` - Marketing`). The suggestion column intentionally omits the suffix.
4. If no rep applies, set Sold By to `Unattributed` so it stops appearing as MISSING.

**Tab 2 — Fixed Advertising Billed.** Two checks for every row:

1. **Missing names** — same MISSING workflow as Tab 1: fill in the correct rep + commission-tier suffix in Chargebee, or set to `Unattributed`.
2. **Stale reps** — scan the **Sold By** column for any rep who is **no longer with the company** or **no longer owns this account**. If you find one, update Chargebee to the current rep (use the HubSpot deal owner as the starting point, then confirm with sales leadership if unclear). The advertising list should always reflect the *current* rep relationship, not the historical one.

Please complete by **end of day Wednesday** so commissions can close the week.

Reply-all if you hit a row you can't resolve and we'll triage.

Thanks,
Sales Ops
