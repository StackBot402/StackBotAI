Drop the Chargebee "Sold By" export here (CSV or XLSX) to supply commission
tier tags (Marketing / Existing Customer / New Customer / Legacy / Advertising).

These tags live ONLY in Chargebee's "Sold By" custom field — they are stripped
from the warehouse — so without an export every customer is treated as untagged
and the report applies the no-tag defaults (AEs 10% across eligible categories;
Mark Beacom = Existing Customer logic). The build logs a warning listing how
many customers were untagged.

Expected columns (header names are matched case-insensitively / fuzzily):
  - a "Sold By" column      e.g. "Sold By"  -> "Jenny Tran - Marketing"
  - a customer id column     e.g. "Customer Id" / "Chargebee Id"  (preferred join key)
  - a company column         e.g. "Company" / "Customer Name"      (fallback join key)
  - an "Advertising Sold By" column (optional) — see SPLIT COMMISSIONS below

The newest NON-promo file (by name) in this folder is used for Sold By tags.
Tags join to billings by customer id first, then company name.

------------------------------------------------------------------------------
SPLIT COMMISSIONS — "Advertising Sold By" (optional)
------------------------------------------------------------------------------
Chargebee has a second custom field, "Advertising Sold By", for accounts where
a different rep sold the advertising add-on than the rep who sold the account.
When a row's "Advertising Sold By" is set AND names a rep different from that
row's "Sold By" rep:
  - the Sold By rep keeps everything except Fixed Ads — Software and
    Marketplace commission (standard 12-month AE eligibility applies as usual)
    AND Featured Auctions, which always stay with the Sold By rep.
  - the Advertising Sold By rep receives ALL Fixed Ads commission (and any
    related clawback) for that account instead.
If "Advertising Sold By" is blank, or names the same rep as "Sold By", nothing
changes — the Sold By rep gets 100% as before. Most accounts will have no
Advertising Sold By value; the column is optional and the build no-ops (logs
"0 account(s) carry an Advertising Sold By value") when it's absent or empty.
Column is matched fuzzily, e.g. "Advertising Sold By" / "Ad Sold By".

------------------------------------------------------------------------------
PROMOTIONAL CREDITS (optional)
------------------------------------------------------------------------------
Promotional credits are NOT in the warehouse credit-note table and the redacted
Chargebee MCP can't return them, so to account for them export promotional
credits from Chargebee and drop the file here with **"promo" in the filename**
(e.g. "promo_credits_May2026.csv"). They are clawed back at each rep's
commission rate for the credit's category (same logic as other clawbacks) and
appear in the Clawback tab and each rep's Account Detail tab tagged "Promo Credit".

Expected columns (fuzzy-matched, case-insensitive; only amount is required):
  - amount        e.g. "Promotional Credit" / "Credit Amount" / "Amount"  (required; treated as a positive credit applied)
  - customer id   e.g. "Customer Id" / "Chargebee Id" / "Id"   (preferred join key)
  - company       e.g. "Company" / "Customer Name"             (fallback join key)
  - date applied  e.g. "Date" / "Applied"                       (optional; defaults to month-end)
  - product/category  e.g. "Product" / "Category" / "Description"  (optional; sets the
                  clawback category — GMV/marketplace/software/advertising; blank => treated
                  as Uncategorized, which routes through UNCATEGORIZED_CREDIT_CATEGORY in config.js)

The newest file with "promo" in its name is used.
