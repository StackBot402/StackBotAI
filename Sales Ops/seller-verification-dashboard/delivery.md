---
report: seller-verification-dashboard
to:
  - TODO@hibid.com          # account services team
cc:
  - nathan-stack@hibid.com
subject: "New Seller Verification — week of {{week_start}}"
attach:
  - "output/seller_review_{{run_timestamp}}.html"
  - "output/seller_review_{{run_timestamp}}.csv"
schedule: ""                # cron, when ready to automate. Suggested: "0 8 * * TUE"
timezone: "America/New_York"
---

Hi team,

Attached is the weekly **New Seller Verification** report covering onboards from **{{from_date}} → {{to_date}}**.

Open the **HTML** for the readable review (works in any browser). The **CSV** is for filtering / tracking in a sheet.

### Risk levels

| Level    | Score   | Action                                                |
|----------|---------|-------------------------------------------------------|
| HIGH     | 60–100  | **Do not activate** until investigated                |
| MEDIUM   | 30–59   | Review before full activation                         |
| LOW      | 1–29    | Minor flags; activate, monitor                        |
| CLEAN    | 0       | No fraud signals; activate normally                   |

### What to do

1. **HIGH risk** — investigate before anything else. Check the flagged signals (name match, geo cluster, activity anomaly, contact dedup, web-presence). Document the call in the seller's account record. If verified legitimate, mark as approved and note the reason. If suspicious, escalate to Sales Ops.
2. **MEDIUM risk** — confirm at least the primary contact and business name match a real, locatable seller. Activate with a note on which flag was cleared.
3. **LOW / CLEAN** — activate per normal onboarding workflow.

Name-match contribution is capped at 50/100, so a HIGH seller usually has signals beyond just a duplicate name — read the full flag list.

Please complete HIGH reviews by **end of day Wednesday**. Reply-all if a flag pattern looks wrong so we can tune the rules.

Thanks,
Sales Ops
