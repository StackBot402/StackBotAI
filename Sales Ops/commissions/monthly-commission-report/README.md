# Monthly Commission Report

Builds the monthly sales-rep commission workbook for 402 Ventures / HiBid from
warehouse billing data, the way the manual *Commission Calculator* spreadsheet
used to be assembled by hand.

```
warehouse (run_query MCP)  ->  output/cache/<YYYY-MM>/  ->  node src/build_report.js  ->  output/Commission_Report_<Month><Year>.xlsx
```

This mirrors the architecture of `../chargebee-soldby-report` and
`Executive Agent/revenue` (agent populates a JSON cache from MCP queries, a Node
+ exceljs renderer writes the workbook). There is **no Chargebee API key** in
this repo — the prompt's "daily-revenue-report" folder does not exist; the
warehouse is the source of truth.

## Output tabs

| Tab | Contents |
|---|---|
| **Rep Payout Summary** | Per-rep Software / Marketplace / Advertising commission, Total S+M+A, Clawback, Bonus, Total Payout (commission), then **Weekly Commission** (Total Payout ÷ payout Fridays), **Weekly Base**, **Weekly Total (incl. Base)**. Total + independent **Check** row (detail must tie to summary). 2 blank "New Rep" rows. |
| **Weekly Base Pay** | Annual base ÷ 52 per rep. |
| **Clawback** | One row per credit-note line: Month, Rep, Customer, Company, Credit Description, **Category**, **Comm. Rate**, Billings Amt, Clawback Amt, Rationale. Clawback = credit × the rep's commission rate for that category (0 if the rep doesn't earn on it). |
| **So + Mkt Payout** | Per-customer Software + Marketplace billings & commission, with Initial (signup) Date and Payout Status (`--` = outside the 12-month AE window). |
| **Source- Billings** | Every charge_item line for commissioned reps, with Product Lookup (commission category), Rep Lookup, and a Commissionable Y/N flag. Audit source. |
| **Source- 12 Mo Soft + Mkt** | The Software/Marketplace subset within the 12-month eligibility window — the data that feeds So + Mkt Payout. |
| **Map** | Account-id → commission-category mapping (left) and Chargebee Sold By → Rep + Tag mapping (right). Reference. |

## How categorisation works (account-id, not description)

Line items are classified by **warehouse account id**, using the maintained
rules in `.cursor/rules/revenue-categories.mdc`,
`revenue-detail-mappings.mdc`, and `00-account-overrides.mdc`. The exact CASE is
in `queries/billings.sql` and mirrored in `config.js`. Key overrides handled:

- **Account 298** (HiBid Customer Spotlight) — dim says Marketplace, business
  logic = **Fixed Ads**.
- **Account 61** — dim says Software, business logic = **Marketplace**.
- **Account 137** lines matching the hardware regex (`MAGNETIC STRIPE READER`,
  `MA20 CABLE`, `MAGNETIC ANTENNA MOUNT`, `RF MODEM`, `HMA6`) and **account 35**
  → **Hardware**, which earns **no commission** even though its budget is Software.
- **Featured Auctions** = account ids `169, 73, 70, 168, 232`. Everything else
  in the Advertising category is **Fixed Ads**.
- **Named ad packages by description** (`config.FIXED_ADS_DESC_RE`) — products
  billed before the warehouse carries a dedicated Advertising-category account are
  forced to **Fixed Ads** from their description, so they land in the Advertising
  bucket at the standard 10% (otherwise they'd fall to `Other` = no commission).
  Currently: **Onboarding Success Package** (added Jun 2026). Applied in the SQL
  pull, as a renderer-side reclassification (covers already-cached data), and in
  the credit classifier (refunds claw back at the Fixed Ads rate). To add another
  package, extend the one regex in `config.js`.

Commission categories: `Software`, `Marketplace`, `Fixed Ads`, `Featured Ads`,
`Other` / `Other-Hardware` (non-commissionable).

## Clawbacks (category- & rate-aware)

A clawback reverses **previously-earned** commission, so each credit is clawed at
the **same rate the rep earns on that credit's category** — not a flat 10%:

- The credit is categorised from its warehouse description (`classifyCredit` in
  `src/build_report.js`): Gross Merchandise Refund / **GMV Correction** / downtime
  "… GMV …" credits / Bidder / Insertion / Setup / Listing → Marketplace;
  `CreditNote Subscription` (change/cancellation) / AF / AFX / Gavel → Software;
  Featured → Featured Ads; Ad Package / banner / spotlight / newsletter / social /
  browser notification → Fixed Ads; ATX Discount / Payment Discount / Tax Credit →
  none. Everything else → Uncategorized.
- The clawback rate = `categoryRate(role, tag, category, eligibility, isGmv)`,
  the same function used for commission. So a **Marketing-tagged** rep's
  marketplace/software credits claw **$0**; **Mark Beacom's** GMV credits claw at
  **1%**; an **established (>12-mo)** customer's marketplace credit claws **$0**
  (the rep never earned that commission).
- Credits with a generic description (`CreditNote Other`, `Returned while creating
  the Credit Note #…`) are **Uncategorized**; they route through
  `config.UNCATEGORIZED_CREDIT_CATEGORY` (default `Marketplace`, so tag + 12-month
  eligibility still apply). Set it to `'None'` to never claw uncategorized credits.
  These rows are marked "Uncategorized → … (assumed)" in the Clawback tab.
- **Promotional credits** are not in the warehouse credit-note table (they're a
  Chargebee customer balance) and the redacted MCP can't return them. To account
  for them, export promotional credits from Chargebee and drop a file with
  `promo` in its name into `input/` (see `input/README.txt` for columns). They are
  normalised into the same credit pipeline — clawed at each rep's category rate —
  and tagged "Promo Credit" in the Clawback tab and each rep's Account Detail.
- **Bad debt write-offs** (added 2026-08-01) — Chargebee's "bad debt" checkbox
  (`dim.charge_customer.bad_debt_flag` in the warehouse) marks an account sent to
  collections. When an account is **newly** flagged, commission is clawed back on
  that account's **unpaid invoices only** (`fact.charge_invoice.status IN
  ('not_paid','payment_due')`), at each rep's normal category rate — the same rate
  they were originally paid, so it reverses exactly what was paid. Paid invoices on
  a bad-debt account are untouched. Run both queries in `queries/bad_debt.sql` each
  month: record the full flagged-customer-id list inline as manifest
  `badDebtFlaggedCustomerIds`, and the unpaid-line-item pull's result path as
  manifest `badDebtSource`. `output/bad_debt_seen.json` (project-level — persists
  across months, unlike `output/cache/<month>/`) tracks every customer id already
  accounted for, so `loadBadDebtWriteoffs()` in `src/build_report.js` only claws
  back an account the one month it's newly detected, never again after. Rollout
  decision (2026-08-01): **going-forward only** — the July 2026 run baselined the
  266 accounts already flagged at that point with **no retroactive clawback** (22
  of them had $82,528.20 in unpaid invoices dating to Oct 2024 that were
  deliberately left unclawed); only accounts flagged after that baseline trigger a
  write-off. These rows are tagged "Bad Debt Write-off" in the Clawback tab and
  each rep's Account Detail.

## Per-rep workbooks (send-ready)

Every run also writes a per-rep workbook to
`output/reps/<Rep>/Commission_<Rep>_<Month><Year>.xlsx` — what you forward to each
rep:

- **Pay Summary** — their Software / Marketplace / Advertising commission, clawback
  total, bonus, Total Payout, and the weekly figures (Weekly Commission, Weekly
  Base, Weekly Total incl. base + any guarantee top-up).
- **Account Detail** — a `Type` column tags each row `Billing` or `Clawback`. Every
  billing line shows category, net amount, 12-month eligibility, the rate applied,
  and commission earned; clawback (credit) lines show the credit amount, category,
  rate, and clawback. So a specific account/invoice can be looked up and verified,
  and the Commission/Clawback column nets to the rep's Total Payout.

## Payout schedule (weekly / base)

Reps are paid **every Friday**, so a month's commission is split across the
number of Fridays in the **payout month** (the month *after* the commission
month) — usually 4, sometimes 5. Each Friday cheque is `Weekly Commission +
Weekly Base`. Set the Friday count per run via `payoutWeeks` in the month's
`manifest.json` (it depends on the payout month's calendar, not the commission
month's). **May 2026 commissions pay out over 5 Fridays in June 2026, so
`payoutWeeks: 5`.** With no `payoutWeeks` set, the renderer falls back to
`round(daysInMonth / 7)`.

**Base pay** is per-rep and stored as the **weekly** amount in `config.WEEKLY_BASE`
(what payroll cuts each Friday). AEs vary; Mark Beacom & Ben Taylor are $70k/yr
(70000 ÷ 52). The "Weekly Base Pay" tab lists each rep's weekly base and annual
equivalent.

**Minimum-total guarantees** live in `config.WEEKLY_MIN_GUARANTEE` (keyed by rep,
with an `amount` and a `through` YYYYMMDD date). When active, a rep's
`Weekly Total (incl. Base)` is floored at the guaranteed amount — if base +
weekly commission falls below it, the difference is topped up per Friday. The
guarantee is active when the commission month-end is on/before `through`.
*Current: Trevor Dey — $1,200/wk minimum total through 12/31/2026.* The summary
tab footnotes each active guarantee with the cycle's base+commission and any
top-up.

## Commission rules

See `config.js` for the exact rates. Summary:

- **Account Executives** — 10% on Software, Marketplace, Fixed Ads, Featured Ads.
  Software/Marketplace only count when the customer signed up within **12 months**
  of the invoice date (`ELIGIBILITY_DAYS`); ad commissions are always eligible.
  A **Marketing** tag zeroes everything except Fixed Ads (10%). **Legacy** tag =
  same as no tag.
- **Mark Beacom (Enterprise)** — by tag: *Existing* (or untagged) = 1% of GMV
  fees only; *New* = 5% GMV + 10% Featured/Fixed/Software; *Marketing/Advertising*
  = 10% Fixed Ads only. The $2,500/mo GMV floor **no longer applies** (past the
  12-month window) — straight rate, no floor. New-account bonuses are manual
  inputs.
- **Ben Taylor (Advertising Success Mgr)** — 10% Fixed Ads; Featured Auction
  growth incentive is **quarterly** (5% of YoY-quarter increment) and is *not*
  computed monthly — his Featured billings show in the detail with a note;
  Marketplace GMV 5% only on New-flagged customers; Global Payments bonus manual.

### ⚠️ Tier tags require a Chargebee export

The tags (`Marketing` / `Existing` / `New` / `Legacy` / `Advertising`) live
**only in Chargebee's "Sold By" custom field**. The warehouse stores the bare
rep name and the redacted Chargebee MCP returns only customer names — so tags
**cannot** be pulled automatically. Drop the Chargebee "Sold By" export (CSV or
XLSX) in `input/` and the export becomes the **authoritative rep + tag source**,
joined to the warehouse financials by customer id, then company name. The
warehouse `soldby_rep` is only a fallback for customers the export has no
non-blank entry for. (May 2026 used `TOTALREVENUE (18).csv`, column
`Customers.Sold By Rep`.) See `input/README.txt` for expected columns. **With no
export, every customer is treated as untagged** (AEs 10%; Beacom = Existing
logic) and the build logs a warning — Marketing/New/Legacy splits will be off
until the export is added.

Because the export is authoritative, the warehouse pull is the **full month
(no rep filter)** — otherwise a customer the warehouse leaves Unattributed but
the export attributes to a plan rep would be missed. The renderer attributes
every line/credit, then keeps only the 10 plan reps.

### Split commissions (Advertising Sold By)

Chargebee also has an **"Advertising Sold By"** custom field for accounts where
a different rep sold the advertising add-on than the rep who sold the account.
When a row's Advertising Sold By names a rep **different** from that row's Sold
By rep:

- the **Sold By rep** keeps Software + Marketplace commission (standard
  12-month AE eligibility applies as usual) **and Featured Auctions**, which
  never splits — their new-account onboarding commission is untouched.
- the **Advertising Sold By rep** receives **all Fixed Ads** commission for
  that account instead (and any related clawback reverses from them, not the
  Sold By rep).

If Advertising Sold By is blank or matches the Sold By rep, nothing changes —
one rep gets 100% as usual. This is implemented in `attributeWithSplit()` in
`src/build_report.js`: billing lines and credits are attributed per-category
(only Fixed Ads goes through the split check; everything else, including
Featured Ads, attributes to the Sold By rep as before), and `aggregateCustomers`
keys its per-customer
rollup by `customer_id + rep` so a split account produces one aggregate row per
rep, each earning only its own categories. See `input/README.txt` for the
column format. Most accounts won't have an Advertising Sold By value — the
build logs how many do (`advertising sold-by split: N account(s)...`) and is a
no-op when the column is absent or empty.

## Running a month

1. **Pull the two datasets** (full month, no rep filter) from the warehouse via
   the `run_query` MCP tool (dataSource `warehouse`) using `queries/billings.sql`
   and `queries/credits.sql` with the month's `YYYYMMDD` bounds. Each result
   persists to a tool-results file.
2. **Create `output/cache/<YYYY-MM>/manifest.json`** (copy the May one) and point
   `billingsSource` / `creditsSource` at those file paths. On first run the
   renderer copies them to `billings.json` / `credits.json` so the month becomes
   self-contained.
3. **(Optional) Drop the Chargebee Sold By export** in `input/` for tier tags.
4. **Set manual inputs** for the month in `config.js` (`MANUAL_INPUTS`): Beacom
   new-account counts, Taylor Global Payments count, Beacom transaction-volume
   bonus.
4b. **Pull bad debt state** via `queries/bad_debt.sql`'s two queries — record the
   flagged-customer-id list inline as manifest `badDebtFlaggedCustomerIds` and the
   unpaid-line-item result path as manifest `badDebtSource`. See "Bad debt
   write-offs" under Clawbacks above.
5. **Render**:
   ```powershell
   cd "Sales Ops\commissions\monthly-commission-report"
   node src\build_report.js --month 2026-05   # or omit --month for the latest
   ```
   Output: `output/Commission_Report_<Month><Year>.xlsx`. Confirm the console
   prints `check: OK`.

   On a successful check, the renderer also rebuilds the **MoM commission + base-pay
   HTML** (current vs prior vs prior-2 months): scoreboard with base / commission /
   total pay, per-rep account movers (GMV + Ads spend + commission), 3-month
   projected annual, and an executive summary. Files:

   - `output/MoM_Commission_<Curr>_vs_<Prior>.html`
   - `output/MoM_Commission_Base_Pay_latest.html` (always the newest)

   Standalone re-run (after workbooks already exist):

   ```powershell
   node src\build_mom_html.js --month 2026-07
   ```

## Reconciliation / Check

The **Check** row independently re-sums every per-customer commission and the
credit clawbacks and subtracts the rendered summary totals; all cells should be
~0 and the build prints `check: OK`. Non-plan reps (former/uncommissioned reps
and `Unattributed`) are attributed but then excluded from the report — only the
10 plan reps in `config.SUMMARY_REP_ORDER` appear.

## Files

```
config.js                  rates, rep map + tags, base salaries, manual inputs, classifier
src/build_report.js        engine + 7-tab exceljs renderer
queries/billings.sql       warehouse line-item pull (classified in SQL)
queries/credits.sql        warehouse credit-note pull for clawbacks
queries/bad_debt.sql       warehouse pull for bad-debt-flagged accounts' unpaid invoices
input/                     drop Chargebee "Sold By" export here for tier tags
output/cache/accounts.json dim.charge_account dump (Map tab + classifier reference)
output/bad_debt_seen.json  persists ACROSS months — bad-debt customer ids already accounted for
output/cache/<YYYY-MM>/    per-month manifest + cached billings/credits (preserved per month)
output/Commission_Report_<Month><Year>.xlsx   canonical "latest" for that month
output/archive/Commission_Report_<Month><Year>_<yyyymmdd_hhmm>.xlsx   one per run, never overwritten
output/reps/<Rep>/Commission_<Rep>_<Month><Year>.xlsx   per-rep send-ready workbook
output/MoM_Commission_<Curr>_vs_<Prior>.html  MoM + base-pay digest (auto after each build)
output/MoM_Commission_Base_Pay_latest.html    always points at the newest MoM HTML
src/build_mom_html.js                         MoM HTML builder (also callable standalone)
```

## History / look-back

Nothing is ever lost:

- **Across months** — each month is its own file (`...May2026.xlsx`,
  `...June2026.xlsx`, …); they never collide.
- **Across re-runs** — every run also drops a timestamped copy in
  `output/archive/`. The canonical month file is just the most recent run. The
  archive is written **first**, so even if the canonical file is open in Excel
  (locked), the run still captures a fresh archived copy and warns instead of
  failing.
- **Reproducibility** — each month's `output/cache/<YYYY-MM>/` keeps the exact
  `billings_full.json` / `credits_full.json` + `manifest.json` it was built from,
  so any month can be re-rendered byte-for-byte later.

## Known deviations from the original prompt

- **Data source**: warehouse via MCP (no Chargebee API key / `daily-revenue-report`
  folder exists). Confirmed with stakeholder.
- **Categorisation**: account-id mapping (robust, override-aware) instead of the
  prompt's "first 28 characters of description" dictionary, which was not actually
  supplied and is brittle for hardware/override cases.
- **Sold By**: lives at the **customer** level in the warehouse and never carries
  the tier suffix — hence the `input/` export requirement above.
- **Beacom GMV floor**: removed per prompt note 7 (past 12-month window).
- **Taylor Featured growth incentive**: quarterly, not auto-computed monthly.
