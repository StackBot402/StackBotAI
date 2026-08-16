# ATX Discount Tracking

Tracks the monthly promotional credits we apply in Chargebee for every ATX corporate-store location.

## What this report tracks

Two distinct credits land in Chargebee on the **last day of each month** (so they apply against the renewal invoice that bills on the **1st of the next month**):

1. **Per-location 15% credit** — every active ATX location gets a promotional credit equal to 15% of that month's pre-tax invoice total.
2. **One ACH credit on Orlando** — sum the *post-15%* net of **all** locations together, multiply by 1.5%. The entire amount is applied as a single promotional credit to the Orlando customer (`ATX Auctions Orlando-North`, `001PP00000fEGRvYAO`). It does **not** get distributed across the other locations.

## Files

```
atx-discount/
├── README.md                                this file
├── atx-discount-tracking.xlsx               the live workbook (edit this)
├── atx-discount-tracking.OLD.xlsx           prior version, kept for one cycle as a reference
├── atx-discount-tracking.bak.xlsx           older manual backup
└── _build/                                  scripts that built the new workbook (kept for re-runs)
    ├── build.js                             rebuilds the new workbook from atx-discount-tracking.OLD.xlsx
    ├── inspect.js                           dumps any existing workbook to text for inspection
    └── verify.js / verify2.js               sanity checks on the generated workbook
```

## Workbook structure (4 sheets)

### 1. `Config`
Single source of truth for rates and the ACH recipient. Change one cell and all formulas update.

| key | value | purpose |
|---|---|---|
| `standard_discount_pct` | 0.15 | Default per-location monthly discount |
| `ach_discount_pct` | 0.015 | Rate applied to the sum of all locations' net |
| `ach_recipient_customer_id` | `001PP00000fEGRvYAO` | The single Chargebee customer that receives the ACH credit |
| `ach_recipient_label` | `ATX Auctions Orlando-North` | Display label only; logic uses the ID |

### 2. `Locations`
One row per ATX location. The master list.

| column | purpose |
|---|---|
| `chargebee_customer_id` | Primary key. Type used in Chargebee (numeric or `001…`). |
| `salesforce_id` | Populated where the ID *looks* Salesforce-style; verify these against Chargebee |
| `location_name` | Display name (e.g. `ATX Auctions Utah`) |
| `status` | `active`, `inactive`, or `churned` |
| `started_month` | First month with data, e.g. `2024-08` |
| `ended_month` | Last month with data (blank for active) |
| `discount_pct_override` | Leave blank to use the 15% default. Set a value (e.g. 0.20) for special deals. |
| `notes` | Free text |

**Update workflow:** when a new ATX location signs on, add a row here *first* (so MonthlyData lookups resolve), then start adding their monthly data.

### 3. `MonthlyData` — the data sheet you actually edit
One row per location per month. Long format. The 3 bucket columns (`gross_non_renewal_inv`, `gross_unbilled`, `gross_subscription`) hold the breakdown of where each month's gross came from; `gross_invoiced` is their sum.

| column | input or formula | purpose |
|---|---|---|
| `year_month` | input | `YYYY-MM` |
| `chargebee_customer_id` | input | FK to `Locations` |
| `location_name` | formula | VLOOKUP from `Locations` (display only) |
| `gross_non_renewal_inv` | input | Sum of Chargebee invoices in the month, **excluding** the renewal invoice dated on the 1st |
| `gross_unbilled` | input | `dim.charge_customer.unbilled_cents` at end-of-month, converted to dollars |
| `gross_subscription` | input | Gross monthly subscription (the upcoming renewal amount) — sourced from the customer's `plan_item_price` line on the most recent renewal invoice |
| `gross_invoiced` | input or formula | For new rows: `= D + E + F`. For historical (pre-2026-04) rows: a hardcoded total because the bucket breakdown isn't available. |
| `discount_pct` | formula | Override from `Locations` if set, else `Config!standard_discount_pct` |
| `location_discount` | formula | `= gross_invoiced × discount_pct` |
| `net_after_discount` | formula | `= gross_invoiced − location_discount` |
| `ach_credit` | formula | Zero for everyone except the ACH recipient. For Orlando: `= SUMIFS(net, year_month) × Config!ach_discount_pct` |
| `final_billed` | formula | `= net − ach_credit` |
| `chargebee_credit_id` | input (after-the-fact) | The Chargebee promo-credit ID once you've actually posted it |
| `applied_date` | input (after-the-fact) | Date you posted the credit |
| `notes` | input | Free text |

The `chargebee_credit_id` and `applied_date` columns let this sheet double as a reconciliation log — you can filter for "rows where `applied_date` is blank" to find credits not yet posted.

**Why split `gross_invoiced` into three buckets?** When you look at a closed month later and a number looks off, you want to see which input drifted — was it an unbilled spike? A subscription change? An off-cycle invoice? Storing the buckets makes audits trivial and makes the monthly Chargebee pull self-documenting. Historical rows are unavoidably opaque; everything from April 2026 forward will have the breakdown.

### 4. `WideView`
Read-only display. Auto-generates from `MonthlyData` via SUMIFS. Three sections, one row per location, columns are months:
- **Section 1:** Gross invoiced
- **Section 2:** 15% location credit
- **Section 3:** Net after discount
- **Section 4:** Per-month totals — total net, ACH credit (1.5% of total net, going to Orlando), and final billed total

This sheet looks like the old wide layout you're used to seeing. Don't edit it; it auto-updates.

## Monthly workflow

At month-end (or on the last calendar day of the month):

1. Ask the agent: *"Process the ATX discount for {month}"*. The agent pulls, per active location:
   - **Non-renewal invoices** for the month from Chargebee (excluding any invoice dated on the 1st — that one is the renewal that the credits will apply against).
   - **Current unbilled balance** from `dim.charge_customer.unbilled_cents` in the warehouse.
   - **Upcoming subscription gross** from the `plan_item_price` line on the most recent renewal invoice (for usage-only customers this is $0).
2. The agent appends one row per active location to `MonthlyData` for the new `year_month`, populating `gross_non_renewal_inv`, `gross_unbilled`, `gross_subscription`, and setting `gross_invoiced = D + E + F` as a formula. Verify the numbers against Chargebee.
3. Open `WideView` → look at Section 4 for the month → that's the ACH credit total to apply to Orlando.
4. Apply the credits in Chargebee:
   - For each location: a 15% credit (the value from `MonthlyData!location_discount` for that row).
   - One credit to Orlando: the value from `WideView!Section 4 → ACH credit` for that month.
5. As you post each credit in Chargebee, copy the Chargebee credit ID back into `MonthlyData!chargebee_credit_id` and the date into `applied_date`. This closes the loop.

## Special situations

**A location's first month is partial.**
Add a normal row with the partial-month gross, and put `1st month prorate` in the `notes` column. (You can split into two rows if you want — one for the prorate and one for the regular month — but a single row with a note is simpler.)

**A location closes mid-year.**
Set `status = inactive` (still paying us but no longer in the ATX program) or `churned` (gone) on the `Locations` row. Set `ended_month`. Stop adding new `MonthlyData` rows for them.

**Special discount rate for one location.**
Put the override (e.g. `0.20` for 20%) in `Locations.discount_pct_override` for that customer. The MonthlyData formula will pick it up automatically.

**Discount rate or ACH rate changes globally.**
Change one cell on `Config` (B2 or B3). Don't hunt through cells.

**ACH recipient changes (Orlando hands the program to a different location).**
Change `Config!B4` to the new customer ID. All historical rows reattribute automatically.

## About the historical data (2024–2026 backfill)

**Be skeptical of pre-2026 numbers.** The old workbook had several inconsistencies that the new structure highlights:

- **2024 sheet** values were small relative to 2025/2026 — possibly because August 2024 was a partial first month, possibly because the columns were storing the *discount amount* rather than the gross invoice. The new sheet imported them as `gross_invoiced` as labeled. If your spot-checks against Chargebee don't match, edit the rows directly.
- **2025 has a data gap in September & October** — those months were empty for every location in the old sheet. No rows were created for those months in `MonthlyData`. If you can recover the values from Chargebee, add the rows.
- **The old "ACH Discount" per-row columns are NOT migrated.** They appear to have distributed the 1.5% across all locations pro-rata, which contradicts the current rule (Orlando-only). The new formulas compute the correct per-month amount on Orlando from scratch.
- **Pre-Orlando months get no ACH credit.** Orlando's first data is March 2025. For months earlier than that (2024-08 through 2025-02), the formulas correctly produce $0.00 for ACH credit on every row — there was no ACH-paying location to receive it. If those months should have had a different ACH recipient, set up additional logic in `Config` (or, more simply, just edit those rows manually).
- **2026 inactive locations** (`Heber City`, `Dayton`, `Boise`) are flagged `inactive` based on where they appeared in the old 2026 sheet. Boise had a full March block of data despite being listed as inactive — confirm whether they should actually be `active`.

The build script `_build/build.js` documents exactly how each historical value was mapped. To re-run the backfill from scratch (e.g. if you correct the old sheet first), re-run that script.

## Rebuilding from the old file

If you ever need to rebuild from scratch:

```powershell
cd "c:\StackAI\Sales Ops\atx-discount"
# (close Excel first if the file is open)
Move-Item atx-discount-tracking.xlsx atx-discount-tracking.OLD.xlsx
cd _build
node build.js
```

The build script reads `atx-discount-tracking.OLD.xlsx` and writes a fresh `atx-discount-tracking.xlsx`.

## Future enhancements

- **Auto-pull `gross_invoiced` from the warehouse.** A small script that queries `fact.charge_invoice` for each ATX customer's monthly total and appends rows to `MonthlyData`. Removes the manual step.
- **Auto-post credits to Chargebee.** Once `gross_invoiced` is in, an additional script could create the promotional credits via the Chargebee API and back-fill `chargebee_credit_id`.
- **Variance alerts.** Flag months where a location's gross dropped >50% from the trailing 3-month average — could indicate a bug or a churn risk.

These would all live as scripts inside this folder, leaving the spreadsheet as the human-readable source of truth.
