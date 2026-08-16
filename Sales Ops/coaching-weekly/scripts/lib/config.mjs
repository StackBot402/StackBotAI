// Coaching report configuration — reps, targets, pipelines, stages.
// Source of truth in spec form is Sales Ops/coaching-weekly/README.md.
// Keep this file in sync when targets, roster, pipeline IDs, or stage caps change.

export const REPS = [
  { name: 'Evan Connell',    ownerId: '83728744', slug: 'evan-connell' },
  { name: 'Ian Wilshusen',   ownerId: '81112274', slug: 'ian-wilshusen' },
  { name: 'Brittany Mosier', ownerId: '81039405', slug: 'brittany-mosier' },
  { name: 'Ryan Schommer',   ownerId: '79763086', slug: 'ryan-schommer' },
  { name: 'Dalton Schmitt',  ownerId: '83728740', slug: 'dalton-schmitt' },
  { name: 'Trevor Dey',      ownerId: '81039406', slug: 'trevor-dey' },
  { name: 'Ramsey Nitzel',   ownerId: '81039403', slug: 'ramsey-nitzel' },
  { name: 'Jenny Tran',      ownerId: '79763075', slug: 'jenny-tran' },
];

// Quarterly targets per AE (all reps carry the same targets).
export const TARGETS = {
  newSellers:   { label: 'Net New Sellers',       quarterly: 65,      unit: 'count',  format: 'int' },
  softwareMRR:  { label: 'Software MRR',          quarterly: 5590,    unit: 'usd',    format: 'usd' },
  monthlyGMV:   { label: 'Monthly GMV Potential', quarterly: 1250000, unit: 'usd',    format: 'usd' },
  payments:     { label: 'Payments MPV',          quarterly: 600000,  unit: 'usd',    format: 'usd' },
  advertising:  { label: 'Advertising',           quarterly: 65000,   unit: 'usd',    format: 'usd' },
};

// Pipeline IDs
export const PIPELINES = {
  newSeller:      'default',
  globalPayments: '721766976',
  ads:            '721662475',
};

export const PIPELINE_LABEL = {
  [PIPELINES.newSeller]:      'New Seller',
  [PIPELINES.globalPayments]: 'Global Payments',
  [PIPELINES.ads]:            'Ads',
};

// New Seller pipeline stages — value, friendly name, hard cap (days), urgent threshold.
// Discovery's cap differs by motion (inbound 3 / outbound 60) per the Deal Management Rules;
// all other stages share one cap across both motions. See classifyMotion / capForStage below.
export const NEW_SELLER_STAGES = {
  qualifiedtobuy:          { label: 'Discovery',   cap: { inbound: 3, outbound: 60 }, urgent: null },
  presentationscheduled:   { label: 'Free Trial',  cap: 30, urgent: 25 }, // trial is 30d; cap raised 21→30 (effective 2026-06-05 run) so "stale" = trial window elapsed, not a still-live trial. Urgent at 25 still nudges engagement before expiry.
  decisionmakerboughtin:   { label: 'Proposal',    cap: 10, urgent: null },
  '1052383553':            { label: 'Onboarding',  cap: 7,  urgent: null },
  closedwon:               { label: 'Closed Won',  cap: null, urgent: null },
  closedlost:              { label: 'Closed Lost', cap: null, urgent: null },
};

// ── Inbound vs. Outbound classification ──────────────────────────────────────
// Source: https://402ventures.atlassian.net/wiki/spaces/Sales/pages/929890344/Deal+Management+Rules
// Only these Deal Source / Deal Subsource (HubSpot `lead_source` / `lead_subsource`) values are
// inbound. EVERYTHING else — including unrecognized or blank — falls back to OUTBOUND. This is
// intentional: a miscategorized deal gets the longer 60-day Discovery leash rather than being
// flagged stale at 3 days. Outbound is a prospecting motion (Prospecting, Trade Show, WHSL Market
// Week, etc.) where deals legitimately sit longer in Discovery.
export const INBOUND_SOURCES = new Set([
  'AF Free Trial',
  'HiBid Seller Lead',
  'Call In',
]);
export const INBOUND_SUBSOURCES = new Set([
  'AuctionFlex Free Trial', // ≙ AF Free Trial
  'HiBid Seller Form',      // ≙ HiBid Seller Lead
  'Call In',
]);

// Returns 'inbound' if either the Deal Source or Deal Subsource is an inbound value; else 'outbound'.
export function classifyMotion(source, subsource) {
  if (INBOUND_SOURCES.has(source) || INBOUND_SUBSOURCES.has(subsource)) return 'inbound';
  return 'outbound';
}

// Resolve a stage's hard cap (in days) for a given motion. Discovery's cap is motion-dependent
// (object form { inbound, outbound }); every other stage stores a single number. Returns null
// for stages with no cap (Closed Won/Lost).
export function capForStage(stageInfo, motion) {
  if (!stageInfo || stageInfo.cap === null || stageInfo.cap === undefined) return null;
  if (typeof stageInfo.cap === 'object') return stageInfo.cap[motion] ?? stageInfo.cap.outbound ?? null;
  return stageInfo.cap;
}

// Pace bands — relative to quarter elapsed pct (in points)
export const PACE_BANDS = {
  aheadDelta:  +5,  // attainment_pct >= elapsed_pct + 5 → Ahead
  behindDelta: -5,  // attainment_pct <  elapsed_pct - 5 → Behind
};

// Pipeline coverage thresholds (x times remaining quota)
export const COVERAGE_THRESHOLDS = {
  healthy: 3,
  warning: 2,
};

// Win-rate trend bands (in percentage points difference 30d - 90d)
export const WIN_RATE_TREND_BANDS = {
  steady: 5, // within ±5pts = Steady
};
