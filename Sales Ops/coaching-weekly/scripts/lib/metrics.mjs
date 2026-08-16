import {
  TARGETS, PIPELINES, PIPELINE_LABEL, NEW_SELLER_STAGES,
  PACE_BANDS, COVERAGE_THRESHOLDS, WIN_RATE_TREND_BANDS,
  classifyMotion, capForStage,
} from './config.mjs';

const DAY_MS = 86400000;

function num(v) {
  if (v === null || v === undefined || v === '') return 0;
  const n = Number(v);
  return Number.isFinite(n) ? n : 0;
}

function bool(v) {
  return v === true || v === 'true';
}

function tsMs(v) {
  if (!v) return null;
  const t = Date.parse(v);
  return Number.isFinite(t) ? t : null;
}

export function classifyPace(attainmentPct, elapsedPct) {
  const deltaPct = (attainmentPct - elapsedPct) * 100;
  if (deltaPct >= PACE_BANDS.aheadDelta) return 'ahead';
  if (deltaPct < PACE_BANDS.behindDelta) return 'behind';
  return 'onpace';
}

export function classifyCoverage(ratio) {
  if (!Number.isFinite(ratio)) return 'unknown';
  if (ratio >= COVERAGE_THRESHOLDS.healthy) return 'healthy';
  if (ratio >= COVERAGE_THRESHOLDS.warning) return 'warning';
  return 'low';
}

export function classifyWinRateTrend(d30Pct, d90Pct) {
  const delta = (d30Pct - d90Pct) * 100;
  if (Math.abs(delta) <= WIN_RATE_TREND_BANDS.steady) return 'steady';
  return delta > 0 ? 'accelerating' : 'decelerating';
}

function paceBlock(actual, target, elapsedPct) {
  const attainment = target > 0 ? actual / target : 0;
  return {
    actual,
    target,
    attainmentPct: attainment,
    elapsedPct,
    status: classifyPace(attainment, elapsedPct),
  };
}

export function computeReport({ rep, today, quarter, closedWonQTD, closed90d, openDefault, createdQTDTotal }) {
  const todayMs = today.getTime();
  const q2StartMs = quarter.startDate.getTime();
  const elapsedPct = quarter.elapsedPct;

  // -------- Section 1: Goal Progress (QTD) --------
  const wonByPipeline = { default: [], '721766976': [], '721662475': [] };
  for (const d of closedWonQTD) {
    const p = d.properties.pipeline;
    if (wonByPipeline[p]) wonByPipeline[p].push(d);
  }
  const wonDefault   = wonByPipeline[PIPELINES.newSeller];
  const wonPayments  = wonByPipeline[PIPELINES.globalPayments];
  const wonAds       = wonByPipeline[PIPELINES.ads];

  const newSellersActual  = wonDefault.length;
  const softwareMRRActual = wonDefault.reduce((s, d) => s + num(d.properties.amount), 0);
  const monthlyGMVActual  = wonDefault.reduce((s, d) => s + num(d.properties.expected_revenue), 0);
  const paymentsActual    = wonPayments.reduce((s, d) => s + num(d.properties.expected_revenue), 0);
  const adsActual         = wonAds.reduce((s, d) => s + num(d.properties.amount), 0);

  const goals = {
    newSellers:  paceBlock(newSellersActual,  TARGETS.newSellers.quarterly,  elapsedPct),
    softwareMRR: paceBlock(softwareMRRActual, TARGETS.softwareMRR.quarterly, elapsedPct),
    monthlyGMV:  paceBlock(monthlyGMVActual,  TARGETS.monthlyGMV.quarterly,  elapsedPct),
    payments:    paceBlock(paymentsActual,    TARGETS.payments.quarterly,    elapsedPct),
    advertising: paceBlock(adsActual,         TARGETS.advertising.quarterly, elapsedPct),
  };
  // Attach raw counts/notes for the rendering layer
  goals.newSellers.note  = `${newSellersActual} of ${TARGETS.newSellers.quarterly} deals`;
  goals.payments.note    = `${wonPayments.length} deal${wonPayments.length === 1 ? '' : 's'} closed-won`;
  goals.advertising.note = `${wonAds.length} deal${wonAds.length === 1 ? '' : 's'} closed-won`;

  // -------- Section 2: Pipeline Health --------
  // Win rate (default pipeline only — non-default pipelines don't have a comparable lost flow)
  const closedDefault90d = closed90d.filter(d => d.properties.pipeline === PIPELINES.newSeller);
  const cutoff30d = todayMs - 30 * DAY_MS;
  const cutoff90d = todayMs - 90 * DAY_MS;
  let w30 = 0, l30 = 0, w90 = 0, l90 = 0;
  for (const d of closedDefault90d) {
    const cd = tsMs(d.properties.closedate);
    if (cd === null || cd > todayMs) continue;
    const isWon = d.properties.dealstage === 'closedwon';
    if (cd >= cutoff90d) { isWon ? w90++ : l90++; }
    if (cd >= cutoff30d) { isWon ? w30++ : l30++; }
  }
  const winRate30 = (w30 + l30) > 0 ? w30 / (w30 + l30) : 0;
  const winRate90 = (w90 + l90) > 0 ? w90 / (w90 + l90) : 0;

  // Stale & no-contact in default pipeline open deals
  const stale = [];
  const trialExpiring = [];
  let touchedThisWeek = 0;
  let noContact7 = 0, noContact14 = 0;
  let openAmountSum = 0;
  let openExpectedSum = 0;
  const noContactList = [];
  const openByMotion = { inbound: 0, outbound: 0 };

  for (const d of openDefault) {
    const p = d.properties;
    openAmountSum   += num(p.amount);
    openExpectedSum += num(p.expected_revenue);

    // Inbound vs. outbound determines the Discovery hard cap (3d inbound / 60d outbound).
    const motion = classifyMotion(p.lead_source, p.lead_subsource);
    const source = p.lead_source || p.lead_subsource || null;
    openByMotion[motion]++;

    const stage = p.dealstage;
    const stageInfo = NEW_SELLER_STAGES[stage];
    const cap = capForStage(stageInfo, motion);
    const enteredKey = `hs_v2_date_entered_${stage}`;
    const enteredMs = tsMs(p[enteredKey]) ?? tsMs(p.createdate);
    const daysInStage = enteredMs ? Math.floor((todayMs - enteredMs) / DAY_MS) : null;
    const isStalled = bool(p.hs_is_stalled);
    const overCap = cap !== null && daysInStage !== null && daysInStage > cap;
    if (isStalled || overCap) {
      stale.push({
        id: d.id,
        name: p.dealname,
        stage: stageInfo ? stageInfo.label : stage,
        daysInStage,
        cap,
        motion,
        source,
        isStalled,
        flag: isStalled && overCap ? 'STALLED+OVER-CAP' : (isStalled ? 'STALLED' : 'OVER-CAP'),
      });
    }
    if (stageInfo && stageInfo.urgent !== null && daysInStage !== null && daysInStage >= stageInfo.urgent) {
      trialExpiring.push({ id: d.id, name: p.dealname, daysInStage });
    }

    const updatedMs = tsMs(p.notes_last_updated);
    if (updatedMs !== null && updatedMs >= todayMs - 7 * DAY_MS) touchedThisWeek++;

    const contactedMs = tsMs(p.notes_last_contacted);
    const daysSinceContact = contactedMs === null ? null : Math.floor((todayMs - contactedMs) / DAY_MS);
    if (contactedMs === null || contactedMs < todayMs - 7 * DAY_MS)  noContact7++;
    if (contactedMs === null || contactedMs < todayMs - 14 * DAY_MS) noContact14++;
    noContactList.push({
      id: d.id,
      name: p.dealname,
      pipeline: PIPELINE_LABEL[p.pipeline] || p.pipeline,
      stage: stageInfo ? stageInfo.label : stage,
      motion,
      source,
      daysSinceContact, // null = never
    });
  }

  stale.sort((a, b) => (b.daysInStage ?? 0) - (a.daysInStage ?? 0));
  trialExpiring.sort((a, b) => b.daysInStage - a.daysInStage);
  noContactList.sort((a, b) => {
    if (a.daysSinceContact === null && b.daysSinceContact === null) return 0;
    if (a.daysSinceContact === null) return -1;
    if (b.daysSinceContact === null) return 1;
    return b.daysSinceContact - a.daysSinceContact;
  });

  // Pipeline Coverage (Default pipeline)
  const newSellersRemaining  = Math.max(0, TARGETS.newSellers.quarterly  - newSellersActual);
  const softwareMRRRemaining = Math.max(0, TARGETS.softwareMRR.quarterly - softwareMRRActual);
  const monthlyGMVRemaining  = Math.max(0, TARGETS.monthlyGMV.quarterly  - monthlyGMVActual);
  const coverage = {
    newSellers:  buildCoverage(openDefault.length, newSellersRemaining),
    softwareMRR: buildCoverage(openAmountSum,      softwareMRRRemaining),
    monthlyGMV:  buildCoverage(openExpectedSum,    monthlyGMVRemaining),
  };

  // -------- Section 3: Activity --------
  // Zero-activity wins (closed-won QTD with num_notes = 0, any pipeline)
  const zeroActivityWins = closedWonQTD
    .filter(d => num(d.properties.num_notes) === 0)
    .map(d => ({
      id: d.id,
      name: d.properties.dealname,
      pipeline: PIPELINE_LABEL[d.properties.pipeline] || d.properties.pipeline,
      source: d.properties.lead_source || d.properties.lead_subsource || null,
      amount: num(d.properties.amount),
      expectedRevenue: num(d.properties.expected_revenue),
    }));

  // Closed-lost last 7 days (default pipeline) — already in closed90d
  const lostLast7 = closedDefault90d
    .filter(d => {
      if (d.properties.dealstage !== 'closedlost') return false;
      const cd = tsMs(d.properties.closedate);
      return cd !== null && cd >= todayMs - 7 * DAY_MS && cd <= todayMs;
    })
    .map(d => {
      const created = tsMs(d.properties.createdate);
      const closed  = tsMs(d.properties.closedate);
      const days = (created && closed) ? Math.floor((closed - created) / DAY_MS) : null;
      return {
        id: d.id,
        name: d.properties.dealname,
        source: d.properties.lead_source || d.properties.lead_subsource || null,
        daysInPipe: days,
        numNotes: num(d.properties.num_notes),
        closedate: d.properties.closedate,
      };
    })
    .sort((a, b) => (tsMs(b.closedate) ?? 0) - (tsMs(a.closedate) ?? 0));

  // -------- Counts by stage in open default pipeline --------
  const stageCounts = { discovery: 0, freeTrial: 0, proposal: 0, onboarding: 0 };
  for (const d of openDefault) {
    const s = d.properties.dealstage;
    if (s === 'qualifiedtobuy') stageCounts.discovery++;
    else if (s === 'presentationscheduled') stageCounts.freeTrial++;
    else if (s === 'decisionmakerboughtin') stageCounts.proposal++;
    else if (s === '1052383553') stageCounts.onboarding++;
  }

  return {
    rep,
    today,
    quarter,
    goals,
    pipelineHealth: {
      winRate30: { won: w30, lost: l30, rate: winRate30 },
      winRate90: { won: w90, lost: l90, rate: winRate90 },
      winRateTrend: classifyWinRateTrend(winRate30, winRate90),
      coverage,
      stale,
      staleCount: stale.length,
      trialExpiring,
      openCount: openDefault.length,
      openAmountSum,
      openExpectedSum,
      openByMotion,
      stageCounts,
    },
    activity: {
      touchedThisWeek,
      touchedPct: openDefault.length > 0 ? touchedThisWeek / openDefault.length : 0,
      noContact7,
      noContact14,
      noContactList,
      zeroActivityWins,
      lostLast7,
      createdQTDTotal,
    },
  };
}

function buildCoverage(openValue, remaining) {
  const ratio = remaining > 0 ? openValue / remaining : (openValue > 0 ? Infinity : 1);
  return { openValue, remaining, ratio, status: classifyCoverage(ratio) };
}
