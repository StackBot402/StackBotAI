// Team-level aggregation + exception detection.
// Consumes per-rep report objects produced by computeReport(), produces
// a single object: { team: {...}, exceptions: {...} }.

import { classifyPace, classifyCoverage, classifyWinRateTrend } from './metrics.mjs';
import { COVERAGE_THRESHOLDS } from './config.mjs';

// Exception thresholds — these are the "raise your hand" signals.
export const EXCEPTION_THRESHOLDS = {
  atRiskBehindCount: 3,       // behind on this many of 5 goals → at-risk
  deceleratingDeltaPct: -0.10, // 30d rate < 90d rate by this much → decelerating
  deceleratingMinClosed: 10,   // need at least N closed deals in 30d window
  noCoverageRatio: 1.0,        // coverage ratio below this → no real coverage
  stalePileupPct: 0.75,        // stale % of open deals above this → pileup
  stalePileupMinCount: 20,     // need at least N stale deals to count as pileup
};

function sum(arr) { return arr.reduce((a, b) => a + b, 0); }

export function buildExecRollup(repReports) {
  if (repReports.length === 0) {
    throw new Error('exec rollup requires at least one rep report');
  }
  const team = {
    repCount: repReports.length,
    goals:           aggregateGoals(repReports),
    pipelineHealth:  aggregatePipelineHealth(repReports),
    activity:        aggregateActivity(repReports),
  };
  return {
    team,
    exceptions: detectExceptions(repReports),
    perRepSnapshot: snapshotReps(repReports),
  };
}

function aggregateGoals(reports) {
  const cats = ['newSellers', 'softwareMRR', 'monthlyGMV', 'payments', 'advertising'];
  const out = {};
  for (const cat of cats) {
    const actual = sum(reports.map(r => r.goals[cat].actual));
    const target = sum(reports.map(r => r.goals[cat].target));
    const attainmentPct = target > 0 ? actual / target : 0;
    const elapsedPct = reports[0].goals[cat].elapsedPct;
    out[cat] = {
      actual,
      target,
      attainmentPct,
      elapsedPct,
      status: classifyPace(attainmentPct, elapsedPct),
      repsAhead:  reports.filter(r => r.goals[cat].status === 'ahead').length,
      repsOnPace: reports.filter(r => r.goals[cat].status === 'onpace').length,
      repsBehind: reports.filter(r => r.goals[cat].status === 'behind').length,
    };
  }
  return out;
}

function aggregatePipelineHealth(reports) {
  const openCount       = sum(reports.map(r => r.pipelineHealth.openCount));
  const openAmountSum   = sum(reports.map(r => r.pipelineHealth.openAmountSum));
  const openExpectedSum = sum(reports.map(r => r.pipelineHealth.openExpectedSum));
  const staleCount      = sum(reports.map(r => r.pipelineHealth.staleCount));

  const w30 = sum(reports.map(r => r.pipelineHealth.winRate30.won));
  const l30 = sum(reports.map(r => r.pipelineHealth.winRate30.lost));
  const w90 = sum(reports.map(r => r.pipelineHealth.winRate90.won));
  const l90 = sum(reports.map(r => r.pipelineHealth.winRate90.lost));
  const rate30 = (w30 + l30) > 0 ? w30 / (w30 + l30) : 0;
  const rate90 = (w90 + l90) > 0 ? w90 / (w90 + l90) : 0;

  const nsRem  = sum(reports.map(r => r.pipelineHealth.coverage.newSellers.remaining));
  const mrrRem = sum(reports.map(r => r.pipelineHealth.coverage.softwareMRR.remaining));
  const gmvRem = sum(reports.map(r => r.pipelineHealth.coverage.monthlyGMV.remaining));

  const coverage = {
    newSellers:  buildCov(openCount,       nsRem),
    softwareMRR: buildCov(openAmountSum,   mrrRem),
    monthlyGMV:  buildCov(openExpectedSum, gmvRem),
  };

  return {
    openCount, openAmountSum, openExpectedSum,
    staleCount,
    stalePct: openCount > 0 ? staleCount / openCount : 0,
    winRate30: { won: w30, lost: l30, rate: rate30 },
    winRate90: { won: w90, lost: l90, rate: rate90 },
    winRateTrend: classifyWinRateTrend(rate30, rate90),
    coverage,
  };
}

function buildCov(openValue, remaining) {
  const ratio = remaining > 0 ? openValue / remaining : (openValue > 0 ? Infinity : 1);
  return { openValue, remaining, ratio, status: classifyCoverage(ratio) };
}

function aggregateActivity(reports) {
  const totalOpen = sum(reports.map(r => r.pipelineHealth.openCount));
  return {
    totalOpen,
    touchedThisWeek: sum(reports.map(r => r.activity.touchedThisWeek)),
    noContact7:      sum(reports.map(r => r.activity.noContact7)),
    noContact14:     sum(reports.map(r => r.activity.noContact14)),
    zeroActivityWinsCount: sum(reports.map(r => r.activity.zeroActivityWins.length)),
    createdQTDTotal: sum(reports.map(r => r.activity.createdQTDTotal || 0)),
  };
}

function detectExceptions(reports) {
  const atRisk = reports
    .map(r => {
      const behindCategories = Object.entries(r.goals)
        .filter(([, g]) => g.status === 'behind')
        .map(([k]) => k);
      return {
        rep: r.rep.name,
        slug: r.rep.slug,
        behindCount: behindCategories.length,
        behindCategories,
      };
    })
    .filter(x => x.behindCount >= EXCEPTION_THRESHOLDS.atRiskBehindCount)
    .sort((a, b) => b.behindCount - a.behindCount);

  const decelerating = reports
    .map(r => {
      const delta = r.pipelineHealth.winRate30.rate - r.pipelineHealth.winRate90.rate;
      const closedCount30 = r.pipelineHealth.winRate30.won + r.pipelineHealth.winRate30.lost;
      return {
        rep: r.rep.name,
        slug: r.rep.slug,
        delta,
        rate30: r.pipelineHealth.winRate30.rate,
        rate90: r.pipelineHealth.winRate90.rate,
        closedCount30,
      };
    })
    .filter(x =>
      x.delta < EXCEPTION_THRESHOLDS.deceleratingDeltaPct &&
      x.closedCount30 >= EXCEPTION_THRESHOLDS.deceleratingMinClosed
    )
    .sort((a, b) => a.delta - b.delta);

  const noCoverage = reports
    .map(r => {
      const c = r.pipelineHealth.coverage.newSellers;
      return {
        rep: r.rep.name,
        slug: r.rep.slug,
        ratio: c.ratio,
        remaining: c.remaining,
        openValue: c.openValue,
      };
    })
    .filter(x => x.ratio < EXCEPTION_THRESHOLDS.noCoverageRatio && x.remaining > 0)
    .sort((a, b) => a.ratio - b.ratio);

  const stalePileup = reports
    .map(r => {
      const oc = r.pipelineHealth.openCount;
      const sc = r.pipelineHealth.staleCount;
      const stalePct = oc > 0 ? sc / oc : 0;
      return {
        rep: r.rep.name,
        slug: r.rep.slug,
        stalePct,
        staleCount: sc,
        openCount: oc,
      };
    })
    .filter(x =>
      x.stalePct > EXCEPTION_THRESHOLDS.stalePileupPct &&
      x.staleCount > EXCEPTION_THRESHOLDS.stalePileupMinCount
    )
    .sort((a, b) => b.stalePct - a.stalePct);

  return { atRisk, decelerating, noCoverage, stalePileup };
}

function snapshotReps(reports) {
  // Compact per-rep line for the leaderboard table at the bottom of the exec page.
  return reports.map(r => ({
    name: r.rep.name,
    slug: r.rep.slug,
    newSellersActual: r.goals.newSellers.actual,
    newSellersPct: r.goals.newSellers.attainmentPct,
    paymentsActual: r.goals.payments.actual,
    paymentsPct: r.goals.payments.attainmentPct,
    advertisingActual: r.goals.advertising.actual,
    advertisingPct: r.goals.advertising.attainmentPct,
    winRate30: r.pipelineHealth.winRate30.rate,
    closed30: r.pipelineHealth.winRate30.won + r.pipelineHealth.winRate30.lost,
    openCount: r.pipelineHealth.openCount,
    staleCount: r.pipelineHealth.staleCount,
    behindCount: Object.values(r.goals).filter(g => g.status === 'behind').length,
  }));
}
