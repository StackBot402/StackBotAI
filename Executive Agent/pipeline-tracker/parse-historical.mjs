/**
 * Parse YYYYQn_Pipeline.xlsx workbooks into frozen snapshots for the
 * HTML Year/Quarter filter. Does not touch live Q3 2026 (data/q3-2026.json).
 *
 *   node parse-historical.mjs
 */
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import ExcelJS from 'exceljs';

const ROOT = path.dirname(fileURLToPath(import.meta.url));
const DIR = path.join(ROOT, 'data', 'historical-quarters');
const OUT = path.join(DIR, 'snapshots.json');
const CATALOG = path.join(DIR, 'catalog.json');
const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

function text(v) {
  if (v == null || v === '') return '';
  if (typeof v === 'object') {
    if (v.result != null) return text(v.result);
    if (Array.isArray(v.richText)) return v.richText.map((t) => t.text).join('');
    if (v.text) return String(v.text);
    if (v instanceof Date) return isoFromDate(v);
    return '';
  }
  return String(v);
}

function norm(s) {
  return text(s).toLowerCase().replace(/[%.'’]/g, '').replace(/[^a-z0-9 ]/g, ' ').replace(/\s+/g, ' ').trim();
}

function num(v) {
  if (v == null || v === '' || v === '-') return null;
  if (typeof v === 'number' && Number.isFinite(v)) return v;
  if (typeof v === 'object') {
    if (v.result != null) return num(v.result);
    if (v instanceof Date) return null;
  }
  const n = Number(String(v).replace(/[$,%\s]/g, ''));
  return Number.isFinite(n) ? n : null;
}

function isoFromDate(d) {
  const utcMidnight = d.getUTCHours() === 0 && d.getUTCMinutes() === 0 && d.getUTCSeconds() === 0;
  const y = utcMidnight ? d.getUTCFullYear() : d.getFullYear();
  const m = (utcMidnight ? d.getUTCMonth() : d.getMonth()) + 1;
  const day = utcMidnight ? d.getUTCDate() : d.getDate();
  return `${y}-${String(m).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
}

function toISODate(v) {
  if (v == null || v === '') return null;
  if (v instanceof Date) return isoFromDate(v);
  if (typeof v === 'object' && v.result != null) return toISODate(v.result);
  if (typeof v === 'number' && v > 20000 && v < 80000) {
    const utc = new Date(Date.UTC(1899, 11, 30) + Math.round(v) * 86400000);
    return utc.toISOString().slice(0, 10);
  }
  const s = text(v);
  const m = s.match(/(\d{4})-(\d{2})-(\d{2})/);
  return m ? `${m[1]}-${m[2]}-${m[3]}` : null;
}

function addDays(iso, n) {
  const [y, m, d] = iso.split('-').map(Number);
  const dt = new Date(y, m - 1, d + n);
  return isoFromDate(dt);
}

function round1(n) {
  if (n == null) return null;
  return Math.round(n * 10) / 10;
}

function findSheet(wb, pred) {
  return wb.worksheets.find((ws) => pred(ws.name)) || null;
}

function colBC(ws, r) {
  const row = ws.getRow(r);
  return { b: norm(row.getCell(2).value), c: norm(row.getCell(3).value), d: norm(row.getCell(4).value) };
}

function findRow(ws, test, { from = 1, to = ws.rowCount } = {}) {
  for (let r = from; r <= to; r++) {
    const { b, c, d } = colBC(ws, r);
    if (test(b, c, d, r)) return r;
  }
  return null;
}

function weekNums(ws, row, n = 13) {
  if (!row) return Array(n).fill(null);
  return Array.from({ length: n }, (_, i) => num(ws.getRow(row).getCell(4 + i).value));
}

function weekDates(ws) {
  const header = findRow(ws, (b, c, d) => /^week \d+$/.test(d) || /^week \d+$/.test(c));
  if (!header) return [];
  const dates = [];
  for (let i = 0; i < 13; i++) {
    const iso = toISODate(ws.getRow(header + 1).getCell(4 + i).value)
      || toISODate(ws.getRow(header).getCell(4 + i).value);
    dates.push(iso);
  }
  return dates;
}

function mapStatus(raw) {
  const s = norm(raw);
  if (!s) return null;
  if (s === 'achieved' || s === 'on track') return 'On Track';
  if (s === 'watch') return 'Watch';
  if (s === 'short' || s === 'behind') return 'Behind';
  return text(raw);
}

function statusFromForecast(pct) {
  if (pct == null) return null;
  if (pct >= 1) return 'On Track';
  if (pct >= 0.85) return 'Watch';
  return 'Behind';
}

function parseWeeklyPipeline(ws, kind) {
  if (!ws) {
    const empty = Array(13).fill(null);
    return { budget: null, dates: empty, netNew: empty, restarts: empty, totalCw: empty, discovery: empty, freeTrial: empty, proposal: empty, onboarding: empty, totalPipe: empty, implied: empty, forecastPct: empty, plan: empty, booked: empty, toGo: empty, coverage: empty, closedWon: empty, engagement: empty, statements: empty, rateAnalysis: empty };
  }
  const dates = weekDates(ws);
  const budgetRow = findRow(ws, (b) => b.startsWith('budget for quarter'));
  const budget = budgetRow ? num(ws.getRow(budgetRow).getCell(4).value) : null;

  const row = (...preds) => {
    for (const pred of preds) {
      const r = findRow(ws, pred);
      if (r) return r;
    }
    return null;
  };

  if (kind === 'software') {
    return {
      budget,
      dates,
      netNew: weekNums(ws, row((b, c) => c === 'net new closed won')),
      restarts: weekNums(ws, row((b, c) => c === 'restarts closed won')),
      totalCw: weekNums(ws, row((b, c) => c === 'total closed won')),
      discovery: weekNums(ws, row((b, c) => c === 'discovery' || c === 'discov ery')),
      freeTrial: weekNums(ws, row((b, c) => c === 'free trial')),
      proposal: weekNums(ws, row((b, c) => c === 'proposal')),
      onboarding: weekNums(ws, row((b, c) => c === 'onboarding')),
      totalPipe: weekNums(ws, row((b, c) => c === 'total pipeline')),
      implied: weekNums(ws, row((b, c) => c === 'implied forecast')),
      forecastPct: weekNums(ws, row((b, c) => c.startsWith('forecast as of budget'))),
      plan: weekNums(ws, row((b, c) => /^q[1-4] plan$/.test(c))),
      booked: weekNums(ws, row((b, c) => c === 'booked')),
      toGo: weekNums(ws, row((b, c) => c === 'to go vs plan')),
      coverage: weekNums(ws, row((b, c) => c === 'to go coverage')),
    };
  }

  if (kind === 'customers') {
    return {
      budget,
      dates,
      netNew: weekNums(ws, row((b, c) => c === 'net new customers' || c === 'net new closed won')),
      restarts: weekNums(ws, row((b, c) => c === 'restarts' || c === 'restarts closed won')),
      totalCw: weekNums(ws, row((b, c) => c === 'total closed won')),
      discovery: weekNums(ws, row((b, c) => c === 'discovery' || c === 'discov ery')),
      freeTrial: weekNums(ws, row((b, c) => c === 'free trial')),
      proposal: weekNums(ws, row((b, c) => c === 'proposal')),
      onboarding: weekNums(ws, row((b, c) => c === 'onboarding')),
      totalPipe: weekNums(ws, row((b, c) => c === 'total pipeline')),
      implied: weekNums(ws, row((b, c) => c === 'implied forecast')),
      forecastPct: weekNums(ws, row((b, c) => c.startsWith('forecast as of budget'))),
      plan: weekNums(ws, row((b, c) => /^q[1-4] plan$/.test(c))),
      booked: weekNums(ws, row((b, c) => c === 'booked')),
      toGo: weekNums(ws, row((b, c) => c === 'to go vs plan')),
      coverage: weekNums(ws, row((b, c) => c === 'to go coverage')),
    };
  }

  return {
    budget,
    dates,
    closedWon: weekNums(ws, row((b, c) => c === 'closed won')),
    engagement: weekNums(ws, row((b, c) => c === 'engagement')),
    statements: weekNums(ws, row((b, c) => c === 'statements')),
    rateAnalysis: weekNums(ws, row((b, c) => c === 'rate analysis')),
    onboarding: weekNums(ws, row((b, c) => c === 'onboarding')),
    totalPipe: weekNums(ws, row((b, c) => c === 'total pipeline')),
    implied: weekNums(ws, row((b, c) => c === 'implied forecast')),
    forecastPct: weekNums(ws, row((b, c) => c.startsWith('forecast as of budget'))),
    plan: weekNums(ws, row((b, c) => /^q[1-4] plan$/.test(c))),
    booked: weekNums(ws, row((b, c) => c === 'booked')),
    toGo: weekNums(ws, row((b, c) => c === 'to go vs plan')),
    coverage: weekNums(ws, row((b, c) => c === 'to go coverage')),
  };
}

function parseAdsWeekly(ws, { year, qn }) {
  const empty = Array(13).fill(null);
  if (!ws) {
    return {
      dates: empty,
      weeklyBudget: empty,
      featured: empty,
      fixed: empty,
      weekly: empty,
      priorYear: empty,
      featCum: empty,
      fixedCum: empty,
      totalCum: empty,
      priorCum: empty,
      planK: null,
    };
  }
  const dates = weekDates(ws);
  const yy = String(year).slice(2);
  const py = String(year - 1).slice(2);
  const weeklyBudget = weekNums(ws, findRow(ws, (b, c) => c === 'weekly bookings budget'));
  const featured = weekNums(ws, findRow(ws, (b, c) => c === 'featured auctions'));
  const fixed = weekNums(ws, findRow(ws, (b, c) => c === 'fixed ad sales'));
  const weekly = weekNums(ws, findRow(ws, (b, c) => c === 'weekly bookings'));
  const prior = weekNums(ws, findRow(ws, (b, c) => c === `q${qn}${py} bookings` || (c.endsWith(`${py} bookings`) && !c.includes('cumulative'))));
  const featCum = weekNums(ws, findRow(ws, (b, c) => c.includes('cumulative featured')));
  const fixedCum = weekNums(ws, findRow(ws, (b, c) => c.includes('cumulative fixed')));
  const totalCum = weekNums(ws, findRow(ws, (b, c) => c.includes('cumulative bookings') && c.includes(yy)));
  const priorCum = weekNums(ws, findRow(ws, (b, c) => c.includes('cumulative bookings') && c.includes(py)));
  const planRow = findRow(ws, (b, c) => c.includes('bookings budget') && c.startsWith('q'));
  const planK = planRow ? num(ws.getRow(planRow).getCell(4).value) : null;
  return {
    dates,
    weeklyBudget,
    featured,
    fixed,
    weekly,
    priorYear: prior,
    featCum,
    fixedCum,
    totalCum,
    priorCum,
    planK,
  };
}

function parseYtd(ws, { year, hideRestarts = false, unit = '$k' } = {}) {
  if (!ws) {
    return {
      year,
      note: 'No YTD sheet in this workbook.',
      months: MONTHS.map((label, i) => ({ monthIndex: i, label, key: `${year}-${String(i + 1).padStart(2, '0')}`, budgetK: null, netNewK: null, restartsK: null, priorYearK: null, pctOfBudget: null, yoyVsPrior: null })),
      quarters: [],
    };
  }
  const header = findRow(ws, (b, c, d, r) => Boolean(toISODate(ws.getRow(r).getCell(4).value)));
  const budget = findRow(ws, (b, c) => c.includes('bookings budget') && !c.includes('cumulative'));
  const netNew = findRow(ws, (b, c) => c.includes('new seller') || (hideRestarts && /^20\d\d bookings$/.test(c)));
  const restarts = hideRestarts ? null : findRow(ws, (b, c) => c.includes('restarts'));
  const prior = findRow(ws, (b, c) => /^20\d\d bookings$/.test(c) && !c.startsWith(String(year)));
  const pctRow = findRow(ws, (b, c) => c === 'of plan');
  const yoy = findRow(ws, (b, c) => c.startsWith('yoy'));

  const months = MONTHS.map((label, i) => {
    const col = 4 + i;
    const iso = header ? toISODate(ws.getRow(header).getCell(col).value) : null;
    const budgetK = budget ? num(ws.getRow(budget).getCell(col).value) : null;
    const netNewK = netNew ? num(ws.getRow(netNew).getCell(col).value) : null;
    const restartsK = restarts ? num(ws.getRow(restarts).getCell(col).value) : null;
    const priorYearK = prior ? num(ws.getRow(prior).getCell(col).value) : null;
    const pctOfBudget = pctRow ? num(ws.getRow(pctRow).getCell(col).value) : (budgetK && netNewK != null ? netNewK / budgetK : null);
    const yoyVsPrior = yoy ? num(ws.getRow(yoy).getCell(col).value) : (priorYearK ? netNewK / priorYearK : null);
    return {
      monthIndex: i,
      label,
      key: iso ? iso.slice(0, 7) : `${year}-${String(i + 1).padStart(2, '0')}`,
      source: 'historical-workbook',
      budgetK,
      netNewK,
      restartsK,
      priorYearK,
      pctOfBudget,
      yoyVsPrior,
      yoyVs2025: yoyVsPrior,
    };
  });

  const quarters = [0, 1, 2, 3].map((qi) => {
    const slice = months.slice(qi * 3, qi * 3 + 3);
    const budgetSum = slice.reduce((s, m) => s + (m.budgetK || 0), 0);
    const booked = slice.every((m) => m.netNewK == null) ? null : slice.reduce((s, m) => s + (m.netNewK || 0), 0);
    return {
      label: `Q${qi + 1} ${year}`,
      budgetK: round1(budgetSum) ?? budgetSum,
      netNewK: booked == null ? null : round1(booked) ?? booked,
      pctOfBudget: booked == null || !budgetSum ? null : booked / budgetSum,
    };
  });

  return {
    year,
    note: `Frozen from the ${year} quarter workbook YTD sheet (${unit}). Not refreshed from HubSpot.`,
    months,
    quarters,
  };
}

function parseSummary(ws, fallbackRows) {
  if (!ws) return { rows: fallbackRows, pctOfQuarter: 1 };
  const headerRow = findRow(ws, (b, c) => c === 'metric' || b === 'metric');
  let qtdCol = 5;
  let targetCol = 6;
  let attainCol = 7;
  let impliedCol = 8;
  let forecastCol = 9;
  let statusCol = 10;
  if (headerRow) {
    const hr = ws.getRow(headerRow);
    for (let c = 4; c <= 16; c++) {
      const t = norm(hr.getCell(c).value);
      if (t === 'qtd') qtdCol = c;
      if (t.endsWith('target')) targetCol = c;
      if (t === 'attainment' || t.includes('of target')) attainCol = c;
      if (t.endsWith('forecast') && t !== 'forecast') impliedCol = c;
      if (t === 'forecast') forecastCol = c;
      if (t === 'status') statusCol = c;
    }
  }
  const hasQtd = headerRow && norm(ws.getRow(headerRow).getCell(qtdCol).value) === 'qtd';
  if (!hasQtd) return { rows: fallbackRows, pctOfQuarter: 1 };

  const pick = (labelTest, id, unit) => {
    const r = findRow(ws, (b, c, d) => labelTest(b) || labelTest(c) || labelTest(d));
    if (!r) return null;
    const row = ws.getRow(r);
    const qtd = num(row.getCell(qtdCol).value);
    const target = num(row.getCell(targetCol).value);
    const implied = num(row.getCell(impliedCol).value);
    const forecastPct = num(row.getCell(forecastCol).value);
    const pctOfTarget = num(row.getCell(attainCol).value) ?? (target ? qtd / target : null);
    return {
      id,
      label: text(row.getCell(3).value) || text(row.getCell(4).value),
      unit,
      qtd: unit === 'count' ? qtd : round1(qtd) ?? qtd,
      target: unit === 'count' ? target : round1(target) ?? target,
      pctOfTarget,
      implied: unit === 'count' ? implied : round1(implied) ?? implied,
      forecastPct,
      status: mapStatus(row.getCell(statusCol).value) || statusFromForecast(forecastPct),
    };
  };

  const rows = [
    pick((s) => s === 'net new sellers', 'customers', 'count'),
    pick((s) => s.includes('new software mrr'), 'software', '$k1'),
    pick((s) => s.includes('monthly gmv'), 'gmv', '$k1'),
    pick((s) => s.includes('global payments'), 'payments', '$k1'),
    pick((s) => s === 'total ad sales k' || s.startsWith('total ad sales'), 'ads', '$k1'),
    pick((s) => s.startsWith('featured'), 'featured', '$k1'),
    pick((s) => s.startsWith('fixed ad'), 'fixed', '$k1'),
  ].filter(Boolean);

  const pctCell = findRow(ws, (b, c) => c.includes('of qtr') || b.includes('of qtr'));
  const pctOfQuarter = pctCell ? num(ws.getRow(pctCell).getCell(5).value) : 1;
  return { rows: rows.length ? rows : fallbackRows, pctOfQuarter: pctOfQuarter ?? 1 };
}

function synthesizeSummary(last, budgets) {
  const row = (id, label, unit, qtd, target, implied) => {
    const pctOfTarget = target ? qtd / target : null;
    const forecastPct = target && implied != null ? implied / target : null;
    return {
      id,
      label,
      unit,
      qtd,
      target,
      pctOfTarget,
      implied,
      forecastPct,
      status: statusFromForecast(forecastPct),
    };
  };
  const swK = last.netNewClosedWon != null ? round1(last.netNewClosedWon / 1000) : null;
  const swTarget = round1(budgets.software / 1000);
  const swImp = last.impliedForecast != null ? round1(last.impliedForecast / 1000) : null;
  const payK = last.paymentsClosedWon != null ? round1(last.paymentsClosedWon / 1000) : null;
  const payTarget = round1(budgets.payments / 1000);
  const payImp = last.paymentsImpliedForecast != null ? round1(last.paymentsImpliedForecast / 1000) : null;
  return [
    row('customers', 'Net New Sellers', 'count', last.netNewCount, budgets.customers, last.impliedForecastCount),
    row('software', 'New Software MRR ($k)', '$k1', swK, swTarget, swImp),
    row('payments', 'Global Payments ARR ($k)', '$k1', payK, payTarget, payImp),
    row('ads', 'Total Ad Sales ($k)', '$k1', round1(last.adsTotalCum), round1(budgets.ads), round1(last.adsImpliedForecast)),
    row('featured', 'Featured Ad Sales ($k)', '$k1', round1(last.adsFeaturedCum), null, null),
    row('fixed', 'Fixed Ad Sales ($k)', '$k1', round1(last.adsFixedCum), null, null),
  ];
}

async function parseWorkbook(filePath) {
  const file = path.basename(filePath);
  const m = file.match(/(\d{4})Q([1-4])/);
  if (!m) throw new Error(`Cannot parse quarter from ${file}`);
  const year = Number(m[1]);
  const qn = Number(m[2]);
  const id = `${year}Q${qn}`;
  const short = `Q${qn}`;
  const wb = new ExcelJS.Workbook();
  await wb.xlsx.readFile(filePath);

  const sw = parseWeeklyPipeline(findSheet(wb, (n) => n.startsWith('2a.')), 'software');
  const cu = parseWeeklyPipeline(findSheet(wb, (n) => n.startsWith('3a.')), 'customers');
  const py = parseWeeklyPipeline(findSheet(wb, (n) => n.startsWith('1a.')), 'payments');
  const adsWs = findSheet(wb, (n) => n.startsWith('4a.'));
  const ads = parseAdsWeekly(adsWs, { year, qn });

  const softwareBudget = sw.budget;
  const customerBudget = cu.budget;
  const paymentsBudget = py.budget;
  const adsBudget = ads.planK;

  const dates = sw.dates.map((d, i) => d || cu.dates[i] || py.dates[i] || ads.dates[i]);
  const weeks = dates.map((start, i) => {
    const week = i + 1;
    const nn = sw.netNew[i];
    const adsTot = ads.weekly[i] ?? ((ads.featured[i] || 0) + (ads.fixed[i] || 0) || null);
    const adsCum = ads.totalCum[i] ?? (ads.featCum[i] != null && ads.fixedCum[i] != null ? ads.featCum[i] + ads.fixedCum[i] : null);
    const adsImp = adsCum != null ? (adsCum / week) * 13 : null;
    return {
      week,
      start,
      end: start ? addDays(start, 6) : null,
      complete: nn != null,
      netNewClosedWon: nn,
      restartsClosedWon: sw.restarts[i],
      netNewCount: cu.netNew[i],
      restartsCount: cu.restarts[i],
      totalClosedWon: sw.totalCw[i],
      totalClosedWonCount: cu.totalCw[i],
      discovery: sw.discovery[i],
      freeTrial: sw.freeTrial[i],
      proposal: sw.proposal[i],
      onboarding: sw.onboarding[i],
      totalPipeline: sw.totalPipe[i],
      discoveryCount: cu.discovery[i],
      freeTrialCount: cu.freeTrial[i],
      proposalCount: cu.proposal[i],
      onboardingCount: cu.onboarding[i],
      totalPipelineCount: cu.totalPipe[i],
      impliedForecast: sw.implied[i],
      forecastPctOfBudget: sw.forecastPct[i],
      impliedForecastCount: cu.implied[i],
      forecastPctOfCustomerBudget: cu.forecastPct[i],
      q3Plan: sw.plan[i] ?? softwareBudget,
      customerPlan: cu.plan[i] ?? customerBudget,
      booked: sw.booked[i] ?? nn,
      bookedCount: cu.booked[i] ?? cu.netNew[i],
      toGoVsPlan: sw.toGo[i],
      toGoVsCustomerPlan: cu.toGo[i],
      toGoCoverage: sw.coverage[i],
      customerCoverage: cu.coverage[i],
      paymentsClosedWon: py.closedWon[i],
      paymentsEngagement: py.engagement[i],
      paymentsStatements: py.statements[i],
      paymentsRateAnalysis: py.rateAnalysis[i],
      paymentsOnboarding: py.onboarding[i],
      paymentsTotalPipeline: py.totalPipe[i],
      paymentsImpliedForecast: py.implied[i],
      paymentsForecastPctOfBudget: py.forecastPct[i],
      paymentsPlan: py.plan[i] ?? paymentsBudget,
      paymentsBooked: py.booked[i] ?? py.closedWon[i],
      paymentsToGoVsPlan: py.toGo[i],
      paymentsCoverage: py.coverage[i],
      adsBudget: round1(ads.weeklyBudget[i]),
      adsFeatured: round1(ads.featured[i]),
      adsFixed: round1(ads.fixed[i]),
      adsTotal: round1(adsTot),
      adsPctOfWeeklyBudget: ads.weeklyBudget[i] && adsTot != null ? adsTot / ads.weeklyBudget[i] : null,
      adsFeaturedCum: round1(ads.featCum[i]),
      adsFixedCum: round1(ads.fixedCum[i]),
      adsTotalCum: round1(adsCum),
      adsCumPctOfPlan: adsBudget && adsCum != null ? adsCum / adsBudget : null,
      adsPriorYear: round1(ads.priorYear[i]),
      adsPriorCum: round1(ads.priorCum[i]),
      adsYoy: ads.priorYear[i] && adsTot != null ? adsTot / ads.priorYear[i] - 1 : null,
      adsImpliedForecast: adsImp,
      adsForecastPctOfBudget: adsBudget && adsImp != null ? adsImp / adsBudget : null,
      adsPlan: adsBudget,
    };
  });

  const lastIdx = weeks.reduce((acc, w, i) => (w.netNewClosedWon != null ? i : acc), 0);
  const last = weeks[lastIdx] || weeks[weeks.length - 1];
  if (!last) throw new Error(`${id}: no weekly rows parsed from ${file}`);
  const fallbackRows = synthesizeSummary(last, {
    software: softwareBudget,
    customers: customerBudget,
    payments: paymentsBudget,
    ads: adsBudget,
  });
  const summarySheet = findSheet(wb, (n) => n === 'Summary');
  const summaryParsed = parseSummary(summarySheet, fallbackRows);

  return {
    quarter: id,
    year,
    quarterNum: qn,
    quarterShort: short,
    label: `${short} ${year}`,
    live: false,
    sourceFile: file,
    generatedAt: new Date().toISOString(),
    timezone: 'America/Chicago',
    week1Sunday: dates[0],
    currentWeekIndex: lastIdx,
    lastCompleteWeekIndex: lastIdx,
    softwareBudget,
    customerBudget,
    paymentsBudget,
    adsBudget,
    summary: {
      weekNum: last.week,
      weekStart: last.start,
      weekEnd: last.end,
      pctOfQuarter: summaryParsed.pctOfQuarter,
      rows: summaryParsed.rows,
    },
    weeks,
    ytd: parseYtd(findSheet(wb, (n) => n.startsWith('2b.')), { year, unit: '$k MRR' }),
    customersYtd: parseYtd(findSheet(wb, (n) => n.startsWith('3b.')), { year, unit: 'count' }),
    paymentsYtd: parseYtd(findSheet(wb, (n) => n.startsWith('1b.')), { year, hideRestarts: true, unit: '$k ARR' }),
    adsYtd: parseYtd(findSheet(wb, (n) => n.startsWith('4b.')), { year, hideRestarts: true, unit: '$k' }),
  };
}

const files = fs.readdirSync(DIR).filter((n) => /^\d{4}Q[1-4].*\.xlsx$/i.test(n)).sort();
const quarters = [];
for (const file of files) {
  const snap = await parseWorkbook(path.join(DIR, file));
  quarters.push(snap);
  const last = snap.weeks[snap.lastCompleteWeekIndex];
  console.log(`${snap.quarter}  W${last.week}  sellers ${last.netNewCount}  sw $${last.netNewClosedWon}  pay $${last.paymentsClosedWon}  ads ${last.adsTotalCum}k  from ${file}`);
}

const payload = {
  liveQuarter: '2026Q3',
  generatedAt: new Date().toISOString(),
  quarters,
};
fs.writeFileSync(OUT, `${JSON.stringify(payload, null, 2)}\n`);
fs.writeFileSync(CATALOG, `${JSON.stringify({
  _comment: 'Frozen prior-quarter workbooks for the HTML Year/Quarter filter. Live Q3 2026 is data/q3-2026.json.',
  liveQuarter: '2026Q3',
  quarters: quarters.map((q) => ({
    id: q.quarter,
    file: q.sourceFile,
    week1: q.week1Sunday,
    softwareBudget: q.softwareBudget,
    customerBudget: q.customerBudget,
    paymentsBudget: q.paymentsBudget,
    adsBudget: q.adsBudget,
  })),
}, null, 2)}\n`);
console.log(`Wrote ${quarters.length} quarters → ${path.relative(ROOT, OUT)}`);
