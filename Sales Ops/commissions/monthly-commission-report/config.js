/*
 * Monthly Commission Report — configuration.
 * Edit this file (not the engine) when rates, reps, salaries, or manual
 * inputs change. See README.md for the full commission plan write-up.
 */

// ---------------------------------------------------------------------------
// Manual inputs — values that CANNOT be pulled from Chargebee/warehouse.
// Update these each month before running. Defaults are 0.
// ---------------------------------------------------------------------------
const MANUAL_INPUTS = {
  // Mark Beacom — New Customer plan
  beacom_enterprise_new_accounts: 0, // count × $250
  beacom_nonenterprise_new_accounts: 0, // count × $50
  beacom_transaction_volume_bonus: 0, // 0.1% of GMV vol, first 2 full months — entered as $
  // Ben Taylor
  taylor_global_payments_accounts: 0, // count × $100
};

const BONUS_RATES = {
  beacom_enterprise_new: 250,
  beacom_nonenterprise_new: 50,
  taylor_global_payments: 100,
};

// ---------------------------------------------------------------------------
// Payout weeks: commissions are paid every Friday, so a month's commission is
// split across the number of Fridays in the PAYOUT month (the month after the
// commission month — usually 4, sometimes 5). Each Friday cheque also includes
// the weekly base. Set this per run in the month's manifest.json ("payoutWeeks");
// PAYOUT_WEEKS_DEFAULT is the fallback when the manifest doesn't specify it.
// (May 2026 commissions pay out over 5 Fridays in June 2026.)
// ---------------------------------------------------------------------------
const PAYOUT_WEEKS_DEFAULT = null; // null => renderer falls back to round(daysInMonth/7)

// ---------------------------------------------------------------------------
// Base pay. Paid each Friday. Bases vary by rep, so they are stored as the
// WEEKLY base directly (what payroll cuts each Friday). Mark Beacom & Ben Taylor
// are $70k/yr = 70000/52. Tab 2 ("Weekly Base Pay") and the summary's Weekly
// Base column read this map.
// ---------------------------------------------------------------------------
const WEEKS_PER_YEAR = 52;
const ANNUAL_BASE = 70000; // Mark Beacom & Ben Taylor

const WEEKLY_BASE = {
  'Brittany Mosier': 1057.69,
  'Ian Wilshusen': 921.15,
  'Jenny Tran': 1384.61,
  'Ramsey Nitzel': 1000.00,
  'Ryan Schommer': 1209.61,
  'Evan Connell': 1000.00,
  'Dalton Schmitt': 1000.00,
  'Trevor Dey': 825.00,
  'Mark Beacom': ANNUAL_BASE / WEEKS_PER_YEAR,
  'Ben Taylor': ANNUAL_BASE / WEEKS_PER_YEAR,
};

// Guaranteed MINIMUM total weekly pay (weekly base + weekly commission). When a
// rep's weekly total falls below `amount`, it is topped up to `amount` for each
// payout Friday, but only while the guarantee is in effect. `through` is a
// YYYYMMDD date compared against the commission month-end (payout is the
// following month). Keyed by canonical rep name.
const WEEKLY_MIN_GUARANTEE = {
  'Trevor Dey': { amount: 1200.00, through: 20261231 }, // $1,200/wk min total through end of 2026
};

// ---------------------------------------------------------------------------
// Rep roles. Drives which commission rule set applies.
//   'AE'        — standard Account Executive
//   'ENTERPRISE'— Mark Beacom
//   'ADV'       — Ben Taylor (Advertising Success Manager)
// ---------------------------------------------------------------------------
const REP_ROLE = {
  'Brittany Mosier': 'AE',
  'Ian Wilshusen': 'AE',
  'Jenny Tran': 'AE',
  'Ramsey Nitzel': 'AE',
  'Ryan Schommer': 'AE',
  'Evan Connell': 'AE',
  'Dalton Schmitt': 'AE',
  'Trevor Dey': 'AE',
  'Mark Beacom': 'ENTERPRISE',
  'Ben Taylor': 'ADV',
};

// Order reps appear in the summary. 2 blank "New Rep" rows are appended by the renderer.
const SUMMARY_REP_ORDER = [
  'Brittany Mosier', 'Ian Wilshusen', 'Jenny Tran', 'Ramsey Nitzel',
  'Ryan Schommer', 'Evan Connell', 'Dalton Schmitt', 'Trevor Dey',
  'Mark Beacom', 'Ben Taylor',
];

// ---------------------------------------------------------------------------
// Rep name mapping: Chargebee "Sold By" value -> { rep (canonical), tag }.
// The tag after the hyphen is metadata, not a separate person. Tags drive
// rate selection. Build the canonical/tag pair by splitting the CB value on
// " - " (see parseSoldBy in src/build_report.js); this table documents the
// recognised variants and is also rendered into the "Map" tab.
// ---------------------------------------------------------------------------
const REP_MAP = [
  ['Brittany Mosier', 'Brittany Mosier', ''],
  ['Brittany Mosier - Marketing', 'Brittany Mosier', 'Marketing'],
  ['Ian Wilshusen', 'Ian Wilshusen', ''],
  ['Ian Wilshusen - Marketing', 'Ian Wilshusen', 'Marketing'],
  ['Jenny Tran', 'Jenny Tran', ''],
  ['Jenny Tran - Legacy', 'Jenny Tran', 'Legacy'],
  ['Jenny Tran - Marketing', 'Jenny Tran', 'Marketing'],
  ['Ramsey Nitzel', 'Ramsey Nitzel', ''],
  ['Ramsey Nitzel - Legacy', 'Ramsey Nitzel', 'Legacy'],
  ['Ramsey Nitzel - Marketing', 'Ramsey Nitzel', 'Marketing'],
  ['Ryan Schommer', 'Ryan Schommer', ''],
  ['Ryan Schommer - Legacy', 'Ryan Schommer', 'Legacy'],
  ['Ryan Schommer - Marketing', 'Ryan Schommer', 'Marketing'],
  ['Ryan Schom', 'Ryan Schommer', ''],
  ['Evan Connell', 'Evan Connell', ''],
  ['Evan Connell - Marketing', 'Evan Connell', 'Marketing'],
  ['Dalton Schmitt', 'Dalton Schmitt', ''],
  ['Dalton Schmitt - Marketing', 'Dalton Schmitt', 'Marketing'],
  ['Trevor Dey', 'Trevor Dey', ''],
  ['Trevor Dey - Marketing', 'Trevor Dey', 'Marketing'],
  ['Mark Beacom', 'Mark Beacom', ''],
  ['Mark Beacom - Existing Customer', 'Mark Beacom', 'Existing'],
  ['Mark Beacom - New Customer', 'Mark Beacom', 'New'],
  ['Mark Beacom - Marketing', 'Mark Beacom', 'Marketing'],
  ['Mark Beacom - Advertising', 'Mark Beacom', 'Advertising'],
  ['Ben Taylor', 'Ben Taylor', ''],
];

// Canonical-name lookup keyed on the lower-cased bare name (no tag), used to
// resolve a warehouse soldby_rep (which never carries a tag) to a canonical rep.
const CANONICAL_BY_BARE = (() => {
  const m = {};
  for (const [, canonical] of REP_MAP) m[canonical.toLowerCase()] = canonical;
  // common CB typo variant
  m['ryan schom'] = 'Ryan Schommer';
  return m;
})();

// Recognised tag tokens (normalised). Anything else -> '' (none).
const TAG_TOKENS = {
  'marketing': 'Marketing',
  'legacy': 'Legacy',
  'existing customer': 'Existing',
  'existing': 'Existing',
  'new customer': 'New',
  'new': 'New',
  'advertising': 'Advertising',
};

// ---------------------------------------------------------------------------
// Commission rates.
// ---------------------------------------------------------------------------
const RATES = {
  ae: { software: 0.10, marketplace: 0.10, fixedAds: 0.10, featuredAds: 0.10 },
  aeMarketing: { software: 0, marketplace: 0, fixedAds: 0.10, featuredAds: 0 },
  // Mark Beacom by tag
  beacomExisting: { gmv: 0.01 }, // Marketplace GMV fees only
  beacomNew: { gmv: 0.05, featuredAds: 0.10, fixedAds: 0.10, software: 0.10 },
  beacomAdvertising: { fixedAds: 0.10, featuredAds: 0 },
  // Ben Taylor
  taylor: { fixedAds: 0.10, featuredAdsMonthly: 0, gmvNewCustomer: 0.05, software: 0 },
};

// Clawbacks reverse previously-earned commission, so a credit is clawed back at
// the SAME rate the rep earns on that credit's category (e.g. Beacom GMV credit
// claws at 1%, a Marketing rep's marketplace credit claws at 0%, an established
// >12-mo customer's marketplace credit claws at 0%). See categoryRate() in
// src/build_report.js. CLAWBACK_RATE is retained only as the legacy flat fallback
// and is not used by the category-aware path.
const CLAWBACK_RATE = 0.10;

// Credits whose warehouse description can't be classified ("CreditNote Other",
// "Returned while creating the Credit Note #…") are routed through this category
// for clawback, so the rep's tag + 12-month eligibility still decide the rate.
// Set to 'None' to never claw back uncategorized credits.
const UNCATEGORIZED_CREDIT_CATEGORY = 'Marketplace';

// AE Software/Marketplace eligibility window (days). Customer signup more than
// this many days before the invoice date -> no Software/Marketplace commission
// (ad commissions remain eligible). Does NOT apply to Enterprise/ADV roles.
const ELIGIBILITY_DAYS = 365;

// ---------------------------------------------------------------------------
// Product categorisation by warehouse account id. This MIRRORS the SQL CASE
// used to populate the cache (see queries/billings.sql) and the maintained
// rules in .cursor/rules/{revenue-categories,revenue-detail-mappings,
// 00-account-overrides}.mdc. Line items in the cache already carry `category`
// and `is_gmv`; this block is the documented reference + drives the Map tab.
// ---------------------------------------------------------------------------
// Named billing items classified into Fixed Ads by DESCRIPTION rather than
// account id. Use this when a new advertising product is billed before the
// warehouse carries a dedicated Advertising-category account for it, so it would
// otherwise fall through to 'Other' (no commission). Matched lines join the
// Advertising bucket and earn the standard 10% (R.ae.fixedAds etc.) for every
// role exactly like other Fixed Ads advertising. Mirrored in queries/billings.sql
// and applied as a renderer-side override + in the credit classifier.
//   - Onboarding Success Package (added Jun 2026): advertising, 10% like other ads.
const FIXED_ADS_DESC_RE = /onboarding success/i;

const FEATURED_ACCOUNT_IDS = [169, 73, 70, 168, 232];
const HARDWARE_ACCOUNT_IDS = [35];
const HARDWARE_DESC_RE = /MAGNETIC STRIPE READER|MA20 CABLE|MAGNETIC ANTENNA MOUNT|RF MODEM|HMA6/i;
const HARDWARE_SPLIT_ACCOUNT_ID = 137; // 137 lines matching HARDWARE_DESC_RE -> hardware
const GMV_PARENT_ACCOUNT_ID = 5;
const SPOTLIGHT_ACCOUNT_ID = 298; // category=Marketplace in dim, but business logic = Advertising
const MARKETPLACE_OVERRIDE_IDS = [61]; // category=Software in dim, but business logic = Marketplace

// Categories that earn no commission for anyone.
const NON_COMMISSION_CATEGORIES = new Set(['Other', 'Other-Hardware']);

// Which of the four ad/featured/sw/mkt buckets each category maps to for output.
// (Fixed Ads + Featured Ads roll up into the "Advertising" summary column.)
const CATEGORY_LABELS = {
  Software: 'Software',
  Marketplace: 'Marketplace',
  'Fixed Ads': 'Fixed Ads',
  'Featured Ads': 'Featured Ads',
  Other: 'Other (no commission)',
  'Other-Hardware': 'Hardware (no commission)',
};

module.exports = {
  MANUAL_INPUTS, BONUS_RATES, WEEKLY_BASE, WEEKLY_MIN_GUARANTEE, ANNUAL_BASE, WEEKS_PER_YEAR, PAYOUT_WEEKS_DEFAULT,
  REP_ROLE, SUMMARY_REP_ORDER,
  REP_MAP, CANONICAL_BY_BARE, TAG_TOKENS, RATES, CLAWBACK_RATE, UNCATEGORIZED_CREDIT_CATEGORY, ELIGIBILITY_DAYS,
  FEATURED_ACCOUNT_IDS, HARDWARE_ACCOUNT_IDS, HARDWARE_DESC_RE, HARDWARE_SPLIT_ACCOUNT_ID,
  GMV_PARENT_ACCOUNT_ID, SPOTLIGHT_ACCOUNT_ID, MARKETPLACE_OVERRIDE_IDS,
  NON_COMMISSION_CATEGORIES, CATEGORY_LABELS, FIXED_ADS_DESC_RE,
};
