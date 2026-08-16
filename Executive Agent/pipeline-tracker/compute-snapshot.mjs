/**
 * Load HubSpot search JSON pages and build the Q3 Software snapshot.
 * Week math: Sun–Sat, Q3 W1 = 2026-06-28 America/Chicago.
 */
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = __dirname;
const RAW = path.join(ROOT, 'data', 'raw');

const TZ = 'America/Chicago';
const Q_START = '2026-06-28'; // Sunday W1
const WEEK_COUNT = 13;
const SOFTWARE_BUDGET = 42900;
const CUSTOMER_BUDGET = 330;
const PAYMENTS_BUDGET = 336600;
const TARGET_W6_NET_NEW = 17720;
const TARGET_W6_NET_NEW_COUNT = 162;
const TARGET_W6_PAYMENTS = 304776;
const TARGET_W6_ADS_K = 706.5;
const ARR_MONTHS = 12;
const ARR_TAKE_RATE = 0.0085;
/** $k ARR monthly payments budget (1b sheet): $112.2k every month */
const PAYMENTS_MONTHLY_BUDGET_K = Array(12).fill(112.2);
/** $k MRR monthly software budget (2b sheet): Jan–Mar 13.65, Apr–Oct 14.3, Nov–Dec 11.7 */
const MONTHLY_BUDGET_K = [13.65, 13.65, 13.65, 14.3, 14.3, 14.3, 14.3, 14.3, 14.3, 14.3, 11.7, 11.7];
/** Customer monthly count targets: Q1=105, Apr–Oct=110, Nov–Dec=90 */
const CUSTOMER_MONTHLY_BUDGET = [105, 105, 105, 110, 110, 110, 110, 110, 110, 110, 90, 90];
const MONTH_LABELS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

export function amountOf(deal) {
  const v = deal?.properties?.amount;
  if (v == null || v === '') return 0;
  const n = Number(v);
  return Number.isFinite(n) ? n : 0;
}

/** New Seller Monthly GMV Potential (HubSpot `expected_revenue`). Blank → $0. Not MPV. */
export function gmvOf(deal) {
  const v = deal?.properties?.expected_revenue;
  if (v == null || v === '') return 0;
  const n = Number(v);
  return Number.isFinite(n) ? n : 0;
}

function sumGmv(deals) {
  return Math.round(deals.reduce((s, d) => s + gmvOf(d), 0));
}

/** Payments $ARR = monthly processing volume × 12 × 85 bps. Blank MPV → $0. Never use amount. */
export function arrFromMpv(deal) {
  const v = deal?.properties?.estimated_monthly_credit_card_volume;
  if (v == null || v === '') return 0;
  const n = Number(v);
  return Number.isFinite(n) ? n * ARR_MONTHS * ARR_TAKE_RATE : 0;
}

/** Bulk HubSpot dumps (not named sellers). Exclude from open-pipeline ARR so stages match the sheet. Keep in closed-won. */
export function isBulkPaymentsPlaceholder(deal) {
  const name = String(deal?.properties?.dealname || '').trim();
  if (/^gp top 200$/i.test(name)) return true;
  if (/^notes\b/i.test(name)) return true;
  if (/^20\d{2}Q[1-4]\s+GP\s*[-–]\s*ASP$/i.test(name)) return true;
  return false;
}

export function chicagoYmd(iso) {
  const d = new Date(iso);
  const parts = new Intl.DateTimeFormat('en-US', {
    timeZone: TZ,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).formatToParts(d);
  const g = (t) => parts.find((p) => p.type === t).value;
  return `${g('year')}-${g('month')}-${g('day')}`;
}

export function addDaysYmd(ymd, days) {
  const [y, m, d] = ymd.split('-').map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d));
  dt.setUTCDate(dt.getUTCDate() + days);
  return dt.toISOString().slice(0, 10);
}

export function weekBounds(weekIndex) {
  const start = addDaysYmd(Q_START, weekIndex * 7);
  const end = addDaysYmd(start, 6);
  return { start, end, label: start };
}

export function weekIndexForYmd(ymd) {
  if (!ymd || ymd < Q_START) return -1;
  const qEnd = addDaysYmd(Q_START, WEEK_COUNT * 7 - 1);
  if (ymd > qEnd) return -1;
  const [ys, ms, ds] = Q_START.split('-').map(Number);
  const [y, m, d] = ymd.split('-').map(Number);
  const a = Date.UTC(ys, ms - 1, ds);
  const b = Date.UTC(y, m - 1, d);
  return Math.floor((b - a) / 86400000 / 7);
}

export function weekIndexForClose(iso) {
  if (!iso) return -1;
  return weekIndexForYmd(chicagoYmd(iso));
}

/** Current quarter-week (0-based) and last fully complete week from today's Chicago date. */
export function stampWeeks(now = new Date()) {
  const ymd = chicagoYmd(now.toISOString());
  let currentWeekIndex = weekIndexForYmd(ymd);
  if (currentWeekIndex < 0) currentWeekIndex = 0;
  if (currentWeekIndex > WEEK_COUNT - 1) currentWeekIndex = WEEK_COUNT - 1;
  return {
    currentWeekIndex,
    lastCompleteWeekIndex: currentWeekIndex - 1,
    todayChicago: ymd,
  };
}

function loadYtdHistory() {
  return JSON.parse(fs.readFileSync(path.join(ROOT, 'data', 'ytd-history.json'), 'utf8'));
}

function ytdMonths(weeks, nsWeekly, rsWeekly) {
  const history = loadYtdHistory();
  const liveNN = Array(12).fill(0);
  const liveRS = Array(12).fill(0);
  const liveTouched = Array(12).fill(false);
  for (let i = 0; i < WEEK_COUNT; i++) {
    if (weeks[i].netNewClosedWon == null) continue;
    const thu = addDaysYmd(weeks[i].start, 4);
    const monthIndex = Number(thu.slice(5, 7)) - 1;
    liveNN[monthIndex] += nsWeekly[i];
    liveRS[monthIndex] += rsWeekly[i];
    liveTouched[monthIndex] = true;
  }

  const months = MONTH_LABELS.map((label, i) => {
    const frozenNN = history.year2026FrozenK.netNew[i];
    const frozenRS = history.year2026FrozenK.restarts[i];
    const fromHistory = frozenNN != null;
    const fromLive = liveTouched[i];
    const netNewK = fromHistory ? frozenNN : (fromLive ? liveNN[i] / 1000 : null);
    const restartsK = fromHistory ? frozenRS : (fromLive ? liveRS[i] / 1000 : null);
    const budgetK = MONTHLY_BUDGET_K[i];
    const priorYearK = history.year2025NetNewK[i];
    return {
      monthIndex: i,
      label,
      key: `2026-${String(i + 1).padStart(2, '0')}`,
      source: fromHistory ? 'history' : (fromLive ? 'hubspot' : null),
      budgetK,
      netNewK,
      restartsK,
      priorYearK,
      pctOfBudget: netNewK != null && budgetK ? netNewK / budgetK : null,
      yoyVs2025: netNewK != null && priorYearK ? netNewK / priorYearK : null,
    };
  });

  const quarters = [0, 1, 2, 3].map((q) => {
    const slice = months.slice(q * 3, q * 3 + 3);
    const budgetK = slice.reduce((s, m) => s + m.budgetK, 0);
    const filled = slice.filter((m) => m.netNewK != null);
    const netNewK = filled.length ? filled.reduce((s, m) => s + m.netNewK, 0) : null;
    return {
      label: `Q${q + 1}'26`,
      budgetK,
      netNewK,
      pctOfBudget: netNewK != null ? netNewK / budgetK : null,
    };
  });

  return { months, quarters };
}

function countYtdMonths(weeks, nsWeeklyCount, rsWeeklyCount) {
  const history = loadJson('data/customers-ytd-history.json') || {};
  const frozenNN = history.year2026Frozen?.netNew || [];
  const frozenRS = history.year2026Frozen?.restarts || [];
  const prior = history.year2025NetNew || [];
  const liveNN = Array(12).fill(0);
  const liveRS = Array(12).fill(0);
  const liveTouched = Array(12).fill(false);
  for (let i = 0; i < WEEK_COUNT; i++) {
    if (weeks[i].netNewCount == null) continue;
    const thu = addDaysYmd(weeks[i].start, 4);
    const monthIndex = Number(thu.slice(5, 7)) - 1;
    liveNN[monthIndex] += nsWeeklyCount[i];
    liveRS[monthIndex] += rsWeeklyCount[i];
    liveTouched[monthIndex] = true;
  }
  const months = MONTH_LABELS.map((label, i) => {
    const fromHistory = frozenNN[i] != null;
    const fromLive = liveTouched[i];
    const netNew = fromHistory ? frozenNN[i] : (fromLive ? liveNN[i] : null);
    const restarts = fromHistory ? frozenRS[i] : (fromLive ? liveRS[i] : null);
    const budget = CUSTOMER_MONTHLY_BUDGET[i];
    const priorYear = prior[i] ?? null;
    return {
      monthIndex: i,
      label,
      key: `2026-${String(i + 1).padStart(2, '0')}`,
      source: fromHistory ? 'history' : (fromLive ? 'hubspot' : null),
      budget,
      netNew,
      restarts,
      priorYear,
      pctOfBudget: netNew != null && budget ? netNew / budget : null,
      yoyVs2025: netNew != null && priorYear ? netNew / priorYear : null,
    };
  });
  const quarters = [0, 1, 2, 3].map((q) => {
    const slice = months.slice(q * 3, q * 3 + 3);
    const budget = slice.reduce((s, m) => s + m.budget, 0);
    const filled = slice.filter((m) => m.netNew != null);
    const netNew = filled.length ? filled.reduce((s, m) => s + m.netNew, 0) : null;
    return {
      label: `Q${q + 1}'26`,
      budget,
      netNew,
      pctOfBudget: netNew != null ? netNew / budget : null,
    };
  });
  return { months, quarters };
}

function loadJson(rel) {
  const p = path.join(ROOT, rel);
  if (!fs.existsSync(p)) return null;
  return JSON.parse(fs.readFileSync(p, 'utf8'));
}

function stageBundle(row) {
  if (!row || row.discovery == null) return null;
  return {
    discovery: row.discovery,
    freeTrial: row.freeTrial,
    proposal: row.proposal,
    onboarding: row.onboarding,
  };
}

function resolveStages(weekIndex, currentWeekIndex, open, history, prevSnap) {
  if (weekIndex === currentWeekIndex) return { ...open };
  const fromHist = stageBundle(history?.weeks?.[weekIndex]);
  if (fromHist) return fromHist;
  const fromPrev = stageBundle(prevSnap?.weeks?.[weekIndex]);
  if (fromPrev) return fromPrev;
  return null;
}

function resolveStageCounts(weekIndex, currentWeekIndex, open, history, prevSnap) {
  if (weekIndex === currentWeekIndex) {
    return {
      discovery: open.discoveryCount,
      freeTrial: open.freeTrialCount,
      proposal: open.proposalCount,
      onboarding: open.onboardingCount,
    };
  }
  const h = history?.weeks?.[weekIndex];
  if (h?.discoveryCount != null) {
    return {
      discovery: h.discoveryCount,
      freeTrial: h.freeTrialCount,
      proposal: h.proposalCount,
      onboarding: h.onboardingCount,
    };
  }
  const p = prevSnap?.weeks?.[weekIndex];
  if (p?.discoveryCount != null) {
    return {
      discovery: p.discoveryCount,
      freeTrial: p.freeTrialCount,
      proposal: p.proposalCount,
      onboarding: p.onboardingCount,
    };
  }
  return null;
}

function paymentsStageBundle(row) {
  if (!row || row.engagement == null) return null;
  return {
    engagement: row.engagement,
    statements: row.statements,
    rateAnalysis: row.rateAnalysis,
    onboarding: row.onboarding,
  };
}

function resolvePaymentsStages(weekIndex, currentWeekIndex, open, history, prevSnap) {
  if (weekIndex === currentWeekIndex) return { ...open };
  const fromHist = paymentsStageBundle(history?.weeks?.[weekIndex]);
  if (fromHist) return fromHist;
  const p = prevSnap?.weeks?.[weekIndex];
  if (p?.paymentsEngagement != null) {
    return {
      engagement: p.paymentsEngagement,
      statements: p.paymentsStatements,
      rateAnalysis: p.paymentsRateAnalysis,
      onboarding: p.paymentsOnboarding,
    };
  }
  return null;
}

function persistPaymentsStageHistory(history, weeks, currentWeekIndex) {
  const next = {
    ...history,
    weeks: Array.from({ length: WEEK_COUNT }, (_, i) => {
      const existing = history?.weeks?.[i] || null;
      if (i >= currentWeekIndex) return existing;
      const w = weeks[i];
      const frozen = {
        week: i + 1,
        engagement: w.paymentsEngagement ?? existing?.engagement ?? null,
        statements: w.paymentsStatements ?? existing?.statements ?? null,
        rateAnalysis: w.paymentsRateAnalysis ?? existing?.rateAnalysis ?? null,
        onboarding: w.paymentsOnboarding ?? existing?.onboarding ?? null,
      };
      const hasAny = frozen.engagement != null;
      return hasAny ? frozen : existing;
    }),
  };
  fs.writeFileSync(
    path.join(ROOT, 'data', 'payments-stage-history.json'),
    JSON.stringify(next, null, 2) + '\n',
  );
}

function k1usd(dollars) {
  if (dollars == null || dollars === '') return 0;
  return Number((Number(dollars) / 1000).toFixed(1));
}

function loadAdsWeekly(rel) {
  const j = loadJson(rel) || { weeks: [] };
  const featured = Array(WEEK_COUNT).fill(0);
  const fixed = Array(WEEK_COUNT).fill(0);
  const present = Array(WEEK_COUNT).fill(false);
  for (const row of j.weeks || []) {
    const i = row.week - 1;
    if (i < 0 || i >= WEEK_COUNT) continue;
    featured[i] = k1usd(row.featured);
    fixed[i] = k1usd(row.fixed);
    present[i] = true;
  }
  return { featured, fixed, present };
}

function adsYtdMonths(weeks, weeklyTotalK) {
  const history = loadJson('data/ads-history.json') || {};
  const frozen = history.year2026FrozenK || [];
  const prior = history.year2025K || [];
  const monthlyBudget = history.monthlyBudgetK || [];
  const live = Array(12).fill(0);
  const liveTouched = Array(12).fill(false);
  for (let i = 0; i < WEEK_COUNT; i++) {
    if (weeks[i].adsTotal == null) continue;
    const thu = addDaysYmd(weeks[i].start, 4);
    const monthIndex = Number(thu.slice(5, 7)) - 1;
    live[monthIndex] += weeklyTotalK[i];
    liveTouched[monthIndex] = true;
  }
  const months = MONTH_LABELS.map((label, i) => {
    const fromHistory = frozen[i] != null;
    const fromLive = liveTouched[i];
    const bookedK = fromHistory ? frozen[i] : (fromLive ? Number(live[i].toFixed(1)) : null);
    const budgetK = monthlyBudget[i] ?? null;
    const priorYearK = prior[i] ?? null;
    return {
      monthIndex: i,
      label,
      key: `2026-${String(i + 1).padStart(2, '0')}`,
      source: fromHistory ? 'history' : (fromLive ? 'warehouse' : null),
      budgetK,
      bookedK,
      priorYearK,
      pctOfBudget: bookedK != null && budgetK ? bookedK / budgetK : null,
      yoyVs2025: bookedK != null && priorYearK ? bookedK / priorYearK - 1 : null,
    };
  });
  const quarters = [0, 1, 2, 3].map((q) => {
    const slice = months.slice(q * 3, q * 3 + 3);
    const budgetK = Number(slice.reduce((s, m) => s + (m.budgetK || 0), 0).toFixed(1));
    const filled = slice.filter((m) => m.bookedK != null);
    const bookedK = filled.length ? Number(filled.reduce((s, m) => s + m.bookedK, 0).toFixed(1)) : null;
    return {
      label: `Q${q + 1}'26`,
      budgetK,
      bookedK,
      pctOfBudget: bookedK != null && budgetK ? bookedK / budgetK : null,
    };
  });
  return { months, quarters };
}

function paymentsYtdMonths(weeks, weeklyArr) {
  const history = loadJson('data/payments-ytd-history.json') || {};
  const frozen = history.year2026FrozenK || [];
  const prior = history.year2025K || [];
  const live = Array(12).fill(0);
  const liveTouched = Array(12).fill(false);
  for (let i = 0; i < WEEK_COUNT; i++) {
    if (weeks[i].paymentsClosedWon == null) continue;
    const thu = addDaysYmd(weeks[i].start, 4);
    const monthIndex = Number(thu.slice(5, 7)) - 1;
    live[monthIndex] += weeklyArr[i];
    liveTouched[monthIndex] = true;
  }
  const months = MONTH_LABELS.map((label, i) => {
    const fromHistory = frozen[i] != null;
    const fromLive = liveTouched[i];
    const bookedK = fromHistory ? frozen[i] : (fromLive ? Number((live[i] / 1000).toFixed(1)) : null);
    const budgetK = PAYMENTS_MONTHLY_BUDGET_K[i];
    const priorYearK = prior[i] ?? null;
    return {
      monthIndex: i,
      label,
      key: `2026-${String(i + 1).padStart(2, '0')}`,
      source: fromHistory ? 'history' : (fromLive ? 'hubspot' : null),
      budgetK,
      bookedK,
      priorYearK,
      pctOfBudget: bookedK != null && budgetK ? bookedK / budgetK : null,
      yoyVs2025: bookedK != null && priorYearK ? bookedK / priorYearK : null,
    };
  });
  const quarters = [0, 1, 2, 3].map((q) => {
    const slice = months.slice(q * 3, q * 3 + 3);
    const budgetK = slice.reduce((s, m) => s + m.budgetK, 0);
    const filled = slice.filter((m) => m.bookedK != null);
    const bookedK = filled.length ? Number(filled.reduce((s, m) => s + m.bookedK, 0).toFixed(1)) : null;
    return {
      label: `Q${q + 1}'26`,
      budgetK,
      bookedK,
      pctOfBudget: bookedK != null ? bookedK / budgetK : null,
    };
  });
  return { months, quarters };
}

function kFromDollars(n, digits = 3) {
  if (n == null || Number.isNaN(n)) return null;
  return Number((n / 1000).toFixed(digits));
}

function summaryStatus(forecastPct) {
  if (forecastPct == null) return null;
  if (forecastPct >= 1) return 'On Track';
  if (forecastPct >= 0.85) return 'Watch';
  return 'Behind';
}

function summaryMetric({
  id,
  label,
  unit,
  qtd,
  target,
  implied,
  pipeline,
  hasPipeline = true,
}) {
  const pctOfTarget = qtd != null && target ? qtd / target : null;
  const forecastPct = implied != null && target ? implied / target : null;
  const digits = unit === 'count' ? 0 : unit === '$k1' ? 1 : 3;
  const toGo = qtd != null && target != null
    ? Number((target - qtd).toFixed(digits))
    : null;
  let coverage = null;
  if (hasPipeline && pipeline != null && toGo != null && toGo > 0) {
    coverage = pipeline / toGo;
  }
  return {
    id,
    label,
    unit,
    qtd,
    target,
    pctOfTarget,
    implied,
    forecastPct,
    status: summaryStatus(forecastPct),
    pipeline: hasPipeline ? pipeline : null,
    hasPipeline,
    toGo,
    coverage,
  };
}

function buildSummary(weeks, reportWeekIndex, budgets, overrides = {}) {
  const w = weeks[reportWeekIndex];
  const weekNum = reportWeekIndex + 1;
  const pctOfQuarter = weekNum / WEEK_COUNT;
  const rows = [
    summaryMetric({
      id: 'customers',
      label: 'Net New Sellers',
      unit: 'count',
      qtd: w.netNewCount,
      target: budgets.customers,
      implied: w.impliedForecastCount,
      pipeline: w.totalPipelineCount,
    }),
    summaryMetric({
      id: 'software',
      label: 'New Software MRR ($k)',
      unit: '$k1',
      qtd: kFromDollars(w.netNewClosedWon, 1),
      target: kFromDollars(budgets.software, 1),
      implied: kFromDollars(w.impliedForecast, 1),
      pipeline: kFromDollars(w.totalPipeline, 1),
    }),
    summaryMetric({
      id: 'gmv',
      label: 'Monthly GMV Potential ($k)',
      unit: '$k1',
      qtd: kFromDollars(w.gmvClosedWon, 1),
      target: overrides.gmvTargetK ?? null,
      implied: kFromDollars(w.gmvImpliedForecast, 1),
      pipeline: kFromDollars(w.gmvTotalPipeline, 1),
    }),
    summaryMetric({
      id: 'payments',
      label: 'Global Payments ARR ($k)',
      unit: '$k1',
      qtd: kFromDollars(w.paymentsClosedWon, 1),
      target: kFromDollars(budgets.payments, 1),
      implied: kFromDollars(w.paymentsImpliedForecast, 1),
      pipeline: kFromDollars(w.paymentsTotalPipeline, 1),
    }),
    summaryMetric({
      id: 'ads',
      label: 'Total Ad Sales ($k)',
      unit: '$k1',
      qtd: w.adsTotalCum,
      target: budgets.ads,
      implied: w.adsImpliedForecast,
      pipeline: null,
      hasPipeline: false,
    }),
    summaryMetric({
      id: 'featured',
      label: 'Featured Ad Sales ($k)',
      unit: '$k1',
      qtd: w.adsFeaturedCum,
      target: overrides.featuredTargetK ?? null,
      implied: w.adsFeaturedCum != null
        ? Number(((w.adsFeaturedCum / weekNum) * WEEK_COUNT).toFixed(1))
        : null,
      pipeline: null,
      hasPipeline: false,
    }),
    summaryMetric({
      id: 'fixed',
      label: 'Fixed Ad Sales ($k)',
      unit: '$k1',
      qtd: w.adsFixedCum,
      target: overrides.fixedTargetK ?? null,
      implied: w.adsFixedCum != null
        ? Number(((w.adsFixedCum / weekNum) * WEEK_COUNT).toFixed(1))
        : null,
      pipeline: null,
      hasPipeline: false,
    }),
  ];
  return {
    weekNum,
    weekStart: w.start,
    weekEnd: w.end,
    pctOfQuarter,
    gmvNote: overrides.gmvTargetK == null
      ? 'Monthly GMV Potential is HubSpot expected_revenue on New Seller deals (Gross Merchandise Volume). Payments uses MPV, not GMV. Q3 GMV target is blank unless set in data/summary-overrides.json (gmvTargetK).'
      : null,
    rows,
  };
}

function persistStageHistory(history, weeks, currentWeekIndex) {
  const next = {
    ...history,
    weeks: Array.from({ length: WEEK_COUNT }, (_, i) => {
      const existing = history?.weeks?.[i] || null;
      if (i >= currentWeekIndex) return existing;
      const w = weeks[i];
      const frozen = {
        week: i + 1,
        discovery: w.discovery ?? existing?.discovery ?? null,
        freeTrial: w.freeTrial ?? existing?.freeTrial ?? null,
        proposal: w.proposal ?? existing?.proposal ?? null,
        onboarding: w.onboarding ?? existing?.onboarding ?? null,
        discoveryCount: w.discoveryCount ?? existing?.discoveryCount ?? null,
        freeTrialCount: w.freeTrialCount ?? existing?.freeTrialCount ?? null,
        proposalCount: w.proposalCount ?? existing?.proposalCount ?? null,
        onboardingCount: w.onboardingCount ?? existing?.onboardingCount ?? null,
      };
      const hasAny = frozen.discovery != null || frozen.discoveryCount != null;
      return hasAny ? frozen : existing;
    }),
  };
  fs.writeFileSync(
    path.join(ROOT, 'data', 'stage-history.json'),
    JSON.stringify(next, null, 2) + '\n',
  );
}

function loadResults(...files) {
  const out = [];
  for (const f of files) {
    const p = path.join(RAW, f);
    const j = JSON.parse(fs.readFileSync(p, 'utf8'));
    out.push(...(j.results || []));
  }
  return out;
}

function sumAmounts(deals) {
  return deals.reduce((s, d) => s + amountOf(d), 0);
}

function sumArr(deals) {
  return Math.round(deals.reduce((s, d) => s + arrFromMpv(d), 0));
}

function cumulatives(deals, throughWeek, valueFn = amountOf) {
  const weekly = Array(WEEK_COUNT).fill(0);
  const weeklyCount = Array(WEEK_COUNT).fill(0);
  for (const d of deals) {
    const w = weekIndexForClose(d.properties?.closedate);
    if (w < 0 || w > throughWeek) continue;
    weekly[w] += valueFn(d);
    weeklyCount[w] += 1;
  }
  const cum = [];
  const cumCount = [];
  let a = 0;
  let c = 0;
  for (let i = 0; i < WEEK_COUNT; i++) {
    if (i > throughWeek) {
      cum.push(null);
      cumCount.push(null);
      continue;
    }
    a += weekly[i];
    c += weeklyCount[i];
    cum.push(Math.round(a));
    cumCount.push(c);
  }
  return { weekly, weeklyCount, cum, cumCount };
}

export function buildSnapshot() {
  const nsClosed = loadResults('ns_cw_p1.json', 'ns_cw_p2.json');
  const rsClosed = loadResults('restarts_cw_p1.json', 'restarts_cw_p2.json');
  const discovery = loadResults('ns_discovery.json');
  const freeTrial = loadResults('ns_ft_p1.json', 'ns_ft_p2.json');
  const proposal = loadResults('ns_proposal.json');
  const onboarding = loadResults('ns_onboarding.json');
  const gpClosed = loadResults('gp_cw_p1.json', 'gp_cw_p2.json')
    .filter((d) => {
      const iso = d.properties?.closedate;
      if (!iso) return false;
      // Payments sheet W1 is dated Mon 6/29; Sunday 6/28 closes stay in Q2.
      return chicagoYmd(iso) >= '2026-06-29';
    });
  const gpEngagement = loadResults('gp_engagement_p1.json', 'gp_engagement_p2.json', 'gp_engagement_p3.json')
    .filter((d) => !isBulkPaymentsPlaceholder(d));
  const gpStatements = loadResults('gp_statements.json').filter((d) => !isBulkPaymentsPlaceholder(d));
  const gpRate = loadResults('gp_rate.json').filter((d) => !isBulkPaymentsPlaceholder(d));
  const gpOnboarding = loadResults('gp_onboarding_p1.json', 'gp_onboarding_p2.json', 'gp_onboarding_p3.json')
    .filter((d) => !isBulkPaymentsPlaceholder(d));

  const { currentWeekIndex, lastCompleteWeekIndex, todayChicago } = stampWeeks();
  // Sunday pack and live files show the last completed Sat only. Do not fill the
  // in-progress week (W8 on Sun 8/16) with HubSpot or carried-forward ads.
  const reportWeekIndex = lastCompleteWeekIndex >= 0 ? lastCompleteWeekIndex : currentWeekIndex;
  const throughWeek = reportWeekIndex;
  const ns = cumulatives(nsClosed, throughWeek);
  const rs = cumulatives(rsClosed, throughWeek);
  const pay = cumulatives(gpClosed, throughWeek, arrFromMpv);
  const gmv = cumulatives(nsClosed, throughWeek, gmvOf);

  const open = {
    discovery: Math.round(sumAmounts(discovery)),
    freeTrial: Math.round(sumAmounts(freeTrial)),
    proposal: Math.round(sumAmounts(proposal)),
    onboarding: Math.round(sumAmounts(onboarding)),
    discoveryCount: discovery.length,
    freeTrialCount: freeTrial.length,
    proposalCount: proposal.length,
    onboardingCount: onboarding.length,
    gmvDiscovery: sumGmv(discovery),
    gmvFreeTrial: sumGmv(freeTrial),
    gmvProposal: sumGmv(proposal),
    gmvOnboarding: sumGmv(onboarding),
  };
  open.total = open.discovery + open.freeTrial + open.proposal + open.onboarding;
  open.gmvTotal = open.gmvDiscovery + open.gmvFreeTrial + open.gmvProposal + open.gmvOnboarding;

  const payOpen = {
    engagement: sumArr(gpEngagement),
    statements: sumArr(gpStatements),
    rateAnalysis: sumArr(gpRate),
    onboarding: sumArr(gpOnboarding),
  };

  const history = loadJson('data/stage-history.json') || { weeks: [] };
  const payHistory = loadJson('data/payments-stage-history.json') || { weeks: [] };
  const prevSnap = loadJson('data/q3-2026.json');

  const adsPlan = loadJson('data/ads-history.json') || {};
  const ADS_BUDGET_K = adsPlan.q3BudgetK ?? 1775.8;
  const adsWeeklyBudget = adsPlan.weeklyBudgetK || Array(WEEK_COUNT).fill(0);
  const ads26 = loadAdsWeekly('data/raw/ads_weekly_2026.json');
  const ads25 = loadAdsWeekly('data/raw/ads_weekly_2025.json');
  const ads25Weekly = ads25.featured.map((f, i) => Number((f + ads25.fixed[i]).toFixed(1)));

  const weeks = [];
  let adsFeatCum = 0;
  let adsFixedCum = 0;
  let adsPriorCum = 0;
  for (let i = 0; i < WEEK_COUNT; i++) {
    const { start, end } = weekBounds(i);
    const filled = i <= throughWeek;
    const netNew = filled ? ns.cum[i] : null;
    const restarts = filled ? rs.cum[i] : null;
    const weekNum = i + 1;
    const implied = filled && weekNum ? Math.round((netNew / weekNum) * 13) : null;
    const toGo = filled ? SOFTWARE_BUDGET - netNew : null;
    const stages = filled ? resolveStages(i, currentWeekIndex, open, history, prevSnap) : null;
    const stageCounts = filled ? resolveStageCounts(i, currentWeekIndex, open, history, prevSnap) : null;
    const pipeline = stages
      ? stages.discovery + stages.freeTrial + stages.proposal + stages.onboarding
      : null;
    const pipelineCount = stageCounts
      ? stageCounts.discovery + stageCounts.freeTrial + stageCounts.proposal + stageCounts.onboarding
      : null;
    const nnCount = filled ? ns.cumCount[i] : null;
    const rsCount = filled ? rs.cumCount[i] : null;
    const impliedCount = filled && weekNum ? Math.round((nnCount / weekNum) * 13) : null;
    const customerToGo = filled ? CUSTOMER_BUDGET - nnCount : null;
    const payBooked = filled ? pay.cum[i] : null;
    const payImplied = filled && weekNum ? Math.round((payBooked / weekNum) * 13) : null;
    const payToGo = filled ? PAYMENTS_BUDGET - payBooked : null;
    const payStages = filled ? resolvePaymentsStages(i, currentWeekIndex, payOpen, payHistory, prevSnap) : null;
    const payPipeline = payStages
      ? payStages.engagement + payStages.statements + payStages.rateAnalysis + payStages.onboarding
      : null;
    const adsHas = filled && ads26.present[i];
    const adsFeat = adsHas ? ads26.featured[i] : null;
    const adsFixedW = adsHas ? ads26.fixed[i] : null;
    const adsTotal = adsHas ? Number((adsFeat + adsFixedW).toFixed(1)) : null;
    if (adsHas) {
      adsFeatCum = Number((adsFeatCum + adsFeat).toFixed(1));
      adsFixedCum = Number((adsFixedCum + adsFixedW).toFixed(1));
    }
    adsPriorCum = Number((adsPriorCum + ads25Weekly[i]).toFixed(1));
    const adsBudgetW = adsWeeklyBudget[i] ?? null;
    const adsImplied = adsHas && weekNum
      ? Number(((adsFeatCum + adsFixedCum) / weekNum * 13).toFixed(1))
      : null;
    const gmvBooked = filled ? gmv.cum[i] : null;
    const gmvImplied = filled && weekNum ? Math.round((gmvBooked / weekNum) * 13) : null;
    const gmvPipeline = filled && i === currentWeekIndex ? open.gmvTotal : null;
    weeks.push({
      week: weekNum,
      start,
      end,
      complete: i <= lastCompleteWeekIndex,
      netNewClosedWon: netNew,
      restartsClosedWon: restarts,
      netNewCount: nnCount,
      restartsCount: rsCount,
      totalClosedWon: filled ? netNew + restarts : null,
      totalClosedWonCount: filled ? nnCount + rsCount : null,
      discovery: stages ? stages.discovery : null,
      freeTrial: stages ? stages.freeTrial : null,
      proposal: stages ? stages.proposal : null,
      onboarding: stages ? stages.onboarding : null,
      totalPipeline: pipeline,
      discoveryCount: stageCounts ? stageCounts.discovery : null,
      freeTrialCount: stageCounts ? stageCounts.freeTrial : null,
      proposalCount: stageCounts ? stageCounts.proposal : null,
      onboardingCount: stageCounts ? stageCounts.onboarding : null,
      totalPipelineCount: pipelineCount,
      impliedForecast: implied,
      forecastPctOfBudget: implied != null ? implied / SOFTWARE_BUDGET : null,
      impliedForecastCount: impliedCount,
      forecastPctOfCustomerBudget: impliedCount != null ? impliedCount / CUSTOMER_BUDGET : null,
      q3Plan: SOFTWARE_BUDGET,
      customerPlan: CUSTOMER_BUDGET,
      booked: netNew,
      bookedCount: nnCount,
      toGoVsPlan: toGo,
      toGoVsCustomerPlan: customerToGo,
      toGoCoverage: pipeline != null && toGo ? pipeline / toGo : null,
      customerCoverage: pipelineCount != null && customerToGo ? pipelineCount / customerToGo : null,
      paymentsClosedWon: payBooked,
      paymentsEngagement: payStages ? payStages.engagement : null,
      paymentsStatements: payStages ? payStages.statements : null,
      paymentsRateAnalysis: payStages ? payStages.rateAnalysis : null,
      paymentsOnboarding: payStages ? payStages.onboarding : null,
      paymentsTotalPipeline: payPipeline,
      paymentsImpliedForecast: payImplied,
      paymentsForecastPctOfBudget: payImplied != null ? payImplied / PAYMENTS_BUDGET : null,
      paymentsPlan: PAYMENTS_BUDGET,
      paymentsBooked: payBooked,
      paymentsToGoVsPlan: payToGo,
      paymentsCoverage: payPipeline != null && payToGo > 0 ? payPipeline / payToGo : null,
      adsBudget: adsBudgetW,
      adsFeatured: adsFeat,
      adsFixed: adsFixedW,
      adsTotal,
      adsPctOfWeeklyBudget: adsTotal != null && adsBudgetW ? adsTotal / adsBudgetW : null,
      adsFeaturedCum: adsHas ? adsFeatCum : null,
      adsFixedCum: adsHas ? adsFixedCum : null,
      adsTotalCum: adsHas ? Number((adsFeatCum + adsFixedCum).toFixed(1)) : null,
      adsCumPctOfPlan: adsHas ? Number((adsFeatCum + adsFixedCum).toFixed(1)) / ADS_BUDGET_K : null,
      adsPriorYear: ads25Weekly[i],
      adsPriorCum,
      adsYoy: adsTotal != null && ads25Weekly[i] ? adsTotal / ads25Weekly[i] - 1 : null,
      adsImpliedForecast: adsImplied,
      adsForecastPctOfBudget: adsImplied != null ? adsImplied / ADS_BUDGET_K : null,
      adsPlan: ADS_BUDGET_K,
      gmvClosedWon: gmvBooked,
      gmvImpliedForecast: gmvImplied,
      gmvTotalPipeline: gmvPipeline,
    });
  }

  persistStageHistory(history, weeks, currentWeekIndex);
  persistPaymentsStageHistory(payHistory, weeks, currentWeekIndex);

  const w6 = weeks[5];
  const recon = {
    targetW6NetNew: TARGET_W6_NET_NEW,
    actualW6NetNew: w6?.netNewClosedWon ?? null,
    delta: w6?.netNewClosedWon != null ? w6.netNewClosedWon - TARGET_W6_NET_NEW : null,
    targetW6NetNewCount: TARGET_W6_NET_NEW_COUNT,
    actualW6NetNewCount: w6?.netNewCount ?? null,
    countDelta: w6?.netNewCount != null ? w6.netNewCount - TARGET_W6_NET_NEW_COUNT : null,
    targetW6Payments: TARGET_W6_PAYMENTS,
    actualW6Payments: w6?.paymentsClosedWon ?? null,
    paymentsDelta: w6?.paymentsClosedWon != null ? w6.paymentsClosedWon - TARGET_W6_PAYMENTS : null,
    targetW6AdsK: TARGET_W6_ADS_K,
    actualW6AdsK: w6?.adsTotalCum ?? null,
    adsDelta: w6?.adsTotalCum != null ? Number((w6.adsTotalCum - TARGET_W6_ADS_K).toFixed(1)) : null,
  };

  return {
    generatedAt: new Date().toISOString(),
    timezone: TZ,
    quarter: '2026Q3',
    week1Sunday: Q_START,
    todayChicago,
    currentWeekIndex,
    lastCompleteWeekIndex,
    reportWeekIndex,
    softwareBudget: SOFTWARE_BUDGET,
    customerBudget: CUSTOMER_BUDGET,
    paymentsBudget: PAYMENTS_BUDGET,
    adsBudget: ADS_BUDGET_K,
    source: {
      newSellerClosedWonDeals: nsClosed.length,
      restartsClosedWonDeals: rsClosed.length,
      paymentsClosedWonDeals: gpClosed.length,
    },
    openSnapshot: {
      ...open,
      payments: payOpen,
    },
    reconciliation: recon,
    summary: buildSummary(weeks, reportWeekIndex, {
      software: SOFTWARE_BUDGET,
      customers: CUSTOMER_BUDGET,
      payments: PAYMENTS_BUDGET,
      ads: ADS_BUDGET_K,
    }, loadJson('data/summary-overrides.json') || {}),
    weeks,
    ytd: {
      year: 2026,
      note: 'Jan–Jun frozen from the 2b Software YTD sheet. Jul–Dec from Q3 HubSpot (Thu-anchor). Total = Net New; Restarts shown separately. 2025 row is static.',
      ...ytdMonths(weeks, ns.weekly, rs.weekly),
    },
    customersYtd: {
      year: 2026,
      note: 'Jan–Jun frozen from the 3b Customers YTD sheet. Jul–Dec from Q3 HubSpot week counts (Thu-anchor). Total = Net New count; Restarts shown separately. 2025 row is static.',
      ...countYtdMonths(weeks, ns.weeklyCount, rs.weeklyCount),
    },
    paymentsYtd: {
      year: 2026,
      note: 'Jan–Jun frozen from the Payments YTD sheet. Jul–Dec from Q3 HubSpot closed-won MPV × 12 × 0.0085 (Thu-anchor). $ARR at 85 bps; blank MPV = $0. Do not use deal amount.',
      ...paymentsYtdMonths(weeks, pay.weekly),
    },
    adsYtd: {
      year: 2026,
      note: 'Jan–Jun frozen from the Ads YTD sheet. Jul–Dec from warehouse Featured + Fixed Advertising (Thu-anchor). Do not read weekly-comparisons.xlsx.',
      ...adsYtdMonths(weeks, weeks.map((w) => w.adsTotal || 0)),
    },
  };
}

const isMain = process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);
if (isMain) {
  const snap = buildSnapshot();
  const out = path.join(ROOT, 'data', 'q3-2026.json');
  fs.writeFileSync(out, JSON.stringify(snap, null, 2) + '\n');
  console.log(JSON.stringify({
    wrote: out,
    nsDeals: snap.source.newSellerClosedWonDeals,
    rsDeals: snap.source.restartsClosedWonDeals,
    open: snap.openSnapshot,
    w6: snap.weeks[5],
    w7: snap.weeks[6],
    recon: snap.reconciliation,
    summary: snap.summary,
    payOpen: snap.openSnapshot.payments,
    payW6: {
      closedWon: snap.weeks[5].paymentsClosedWon,
      stages: {
        engagement: snap.weeks[5].paymentsEngagement,
        statements: snap.weeks[5].paymentsStatements,
        rateAnalysis: snap.weeks[5].paymentsRateAnalysis,
        onboarding: snap.weeks[5].paymentsOnboarding,
        total: snap.weeks[5].paymentsTotalPipeline,
      },
    },
    payW7: {
      closedWon: snap.weeks[6].paymentsClosedWon,
      stages: {
        engagement: snap.weeks[6].paymentsEngagement,
        statements: snap.weeks[6].paymentsStatements,
        rateAnalysis: snap.weeks[6].paymentsRateAnalysis,
        onboarding: snap.weeks[6].paymentsOnboarding,
        total: snap.weeks[6].paymentsTotalPipeline,
      },
    },
    ytd: snap.ytd.months.map((m) => ({ label: m.label, nn: m.netNewK, rs: m.restartsK, src: m.source })),
    payYtd: snap.paymentsYtd.months.map((m) => ({ label: m.label, booked: m.bookedK, src: m.source })),
    adsW6: { featured: snap.weeks[5].adsFeatured, fixed: snap.weeks[5].adsFixed, total: snap.weeks[5].adsTotal, cum: snap.weeks[5].adsTotalCum },
    adsW7: { featured: snap.weeks[6].adsFeatured, fixed: snap.weeks[6].adsFixed, total: snap.weeks[6].adsTotal, cum: snap.weeks[6].adsTotalCum },
    adsYtd: snap.adsYtd.months.map((m) => ({ label: m.label, booked: m.bookedK, src: m.source })),
  }, null, 2));
}
