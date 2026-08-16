---
report: monthly-commission-report
to:
  - TODO@hibid.com          # commissions approver / payroll
cc:
  - nathan-stack@hibid.com
subject: "Sales Commissions — {{month_label}}"
attach:
  - "output/Commission_Report_{{month_no_space}}.xlsx"
schedule: ""                # cron when automated. Suggested: "0 9 2 * *" (2nd of month)
timezone: "America/New_York"
---

Hi team,

Attached is the **sales commission workbook** for **{{month_label}}**.

Tabs:

1. **Rep Payout Summary** — Software / Marketplace / Advertising commission per
   rep, clawbacks, bonuses, total payout, and the weekly (no-base) figure. The
   **Check** row confirms the detail tabs tie to the summary.
2. **Weekly Base Pay** — base salary ÷ 52.
3. **Clawback** — credit/reversal lines at −10%.
4. **So + Mkt Payout** — per-customer Software + Marketplace detail (with the
   12-month eligibility status).
5. **Source- Billings** / **Source- 12 Mo Soft + Mkt** — audit source from the
   warehouse.
6. **Map** — product and rep mappings.

### Before this is final, confirm:

- **Tier tags** were sourced from the Chargebee "Sold By" export
  ({{tags_source}}). If that export was missing, Marketing / New-Customer /
  Legacy splits used defaults — re-run with the export to finalise.
- **Manual inputs** for the month (Beacom new-account bonuses, Taylor Global
  Payments) were entered in `config.js`.
- **Ben Taylor's Featured Auction growth incentive** is calculated **quarterly**,
  not in this monthly run.

Reply with any rep/account corrections and I'll re-run.

Thanks,
Sales Ops
