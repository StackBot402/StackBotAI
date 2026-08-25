/**
 * Render data/q3-2026.json → tracker.html + Excel + ELT slides.
 * Numbers are already derived in the snapshot; this file only formats them.
 */
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import { writeExcel } from './excel.mjs';
import { writeSlides } from './slides.mjs';
import { archiveWeek } from './archive-week.mjs';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = __dirname;

const NAVY = '1B365D';
const NAVY_HEX = '#1B365D';
const RED = '#C53030';
const BOOKED = '#1A202C';
const STAGE = {
  discovery: '#2B6CB0',
  freeTrial: '#3182CE',
  proposal: '#63B3ED',
  onboarding: '#90CDF4',
};

function money(n) {
  if (n == null || Number.isNaN(n)) return '';
  const sign = n < 0 ? '-' : '';
  return `${sign}$${Math.abs(Math.round(n)).toLocaleString('en-US')}`;
}

function k1(n) {
  if (n == null || Number.isNaN(n)) return '';
  return Number(n).toLocaleString('en-US', { minimumFractionDigits: 1, maximumFractionDigits: 1 });
}

function k3(n) {
  if (n == null || Number.isNaN(n)) return '';
  return Number(n).toFixed(3);
}

function pct(n) {
  if (n == null || Number.isNaN(n)) return '';
  return `${Math.round(n * 100)}%`;
}

function coverage(n) {
  if (n == null || Number.isNaN(n)) return '';
  return `${n.toFixed(2)}x`;
}

function mdY(ymd) {
  if (!ymd) return '';
  const [y, m, d] = ymd.split('-');
  return `${Number(m)}/${Number(d)}`;
}

function qMeta(snap) {
  const id = snap.quarter || '2026Q3';
  const m = String(id).match(/(\d{4})Q([1-4])/);
  const year = snap.year || (m ? Number(m[1]) : 2026);
  const n = snap.quarterNum || (m ? Number(m[2]) : 3);
  const short = snap.quarterShort || `Q${n}`;
  const live = snap.live !== false && id === '2026Q3';
  return { id, year, n, short, label: snap.label || `${short} ${year}`, live };
}

function qTag(snap) {
  return qMeta(snap).short;
}

function isLive(snap) {
  return qMeta(snap).live;
}

function reportWeekIndex(snap) {
  if (snap.reportWeekIndex != null) return snap.reportWeekIndex;
  return snap.lastCompleteWeekIndex >= 0 ? snap.lastCompleteWeekIndex : snap.currentWeekIndex;
}

function esc(s) {
  return String(s)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function cell(v, { cls = '', fmt = (x) => x } = {}) {
  if (v == null || v === '') return `<td class="${cls} empty"></td>`;
  return `<td class="${cls}">${esc(fmt(v))}</td>`;
}

function stackedChart(snap, opts = {}) {
  const weeks = snap.weeks;
  const plan = opts.plan ?? snap.softwareBudget;
  const bookedKey = opts.bookedKey ?? 'booked';
  const stageKeys = opts.stageKeys ?? ['discovery', 'freeTrial', 'proposal', 'onboarding'];
  const tickStep = opts.tickStep ?? 5000;
  const formatTick = opts.formatTick ?? money;
  const planLabel = opts.planLabel ?? `${qTag(snap)} Plan ${money(plan)}`;
  const aria = opts.aria ?? `Weekly booked MRR stacked with open pipeline vs ${qTag(snap)} plan`;
  const W = 920;
  const H = 320;
  const pad = { l: 56, r: 16, t: 16, b: 48 };
  const innerW = W - pad.l - pad.r;
  const innerH = H - pad.t - pad.b;
  const gap = 8;
  const barW = (innerW - gap * 12) / 13;
  let maxStack = plan;
  for (const w of weeks) {
    const stack = (w[bookedKey] || 0) + stageKeys.reduce((s, k) => s + (w[k] || 0), 0);
    if (stack > maxStack) maxStack = stack;
    if (opts.compareKey && w[opts.compareKey] > maxStack) maxStack = w[opts.compareKey];
  }
  maxStack = Math.ceil(maxStack / tickStep) * tickStep || tickStep;
  const y = (v) => pad.t + innerH - (v / maxStack) * innerH;
  const ticks = [];
  for (let t = 0; t <= maxStack; t += tickStep) ticks.push(t);

  const fills = [BOOKED, STAGE.discovery, STAGE.freeTrial, STAGE.proposal, STAGE.onboarding];
  const bars = weeks.map((w, i) => {
    const x = pad.l + i * (barW + gap);
    if (w[bookedKey] == null) {
      return `<g class="future"><rect x="${x}" y="${pad.t}" width="${barW}" height="${innerH}" fill="#f7fafc"/></g>`;
    }
    const layers = [{ v: w[bookedKey] || 0, fill: fills[0] }, ...stageKeys.map((k, j) => ({ v: w[k] || 0, fill: fills[j + 1] }))];
    let acc = 0;
    const rects = [];
    for (const layer of layers) {
      if (!layer.v) continue;
      const y1 = y(acc + layer.v);
      const h = y(acc) - y1;
      rects.push(`<rect x="${x}" y="${y1}" width="${barW}" height="${h}" fill="${layer.fill}"/>`);
      acc += layer.v;
    }
    const labelY = H - 28;
    const current = i === reportWeekIndex(snap) ? `stroke="${NAVY_HEX}" stroke-width="1.5"` : '';
    return `<g>
      ${current ? `<rect x="${x - 2}" y="${pad.t - 2}" width="${barW + 4}" height="${innerH + 4}" fill="none" ${current} rx="2"/>` : ''}
      ${rects.join('')}
      <text x="${x + barW / 2}" y="${labelY}" text-anchor="middle" font-size="10" fill="#4a5568">W${w.week}</text>
      <text x="${x + barW / 2}" y="${labelY + 12}" text-anchor="middle" font-size="9" fill="#718096">${mdY(w.start)}</text>
    </g>`;
  }).join('');

  const grid = ticks.map((t) => {
    const yy = y(t);
    return `<line x1="${pad.l}" y1="${yy}" x2="${W - pad.r}" y2="${yy}" stroke="#edf2f7" />
      <text x="${pad.l - 8}" y="${yy + 3}" text-anchor="end" font-size="10" fill="#718096">${formatTick(t)}</text>`;
  }).join('');

  const planY = y(plan);
  const planLine = `<line x1="${pad.l}" y1="${planY}" x2="${W - pad.r}" y2="${planY}" stroke="${RED}" stroke-width="2"/>
    <text x="${W - pad.r}" y="${planY - 6}" text-anchor="end" font-size="11" font-weight="600" fill="${RED}">${esc(planLabel)}</text>`;

  let compareLine = '';
  if (opts.compareKey) {
    const pts = weeks.map((w, i) => {
      const x = pad.l + i * (barW + gap) + barW / 2;
      return `${x},${y(w[opts.compareKey] || 0)}`;
    }).join(' ');
    const dots = weeks.map((w, i) => {
      const x = pad.l + i * (barW + gap) + barW / 2;
      return `<circle cx="${x}" cy="${y(w[opts.compareKey] || 0)}" r="2.5" fill="#63B3ED"/>`;
    }).join('');
    compareLine = `<polyline fill="none" stroke="#63B3ED" stroke-width="2" points="${pts}"/>${dots}`;
  }

  return `<svg viewBox="0 0 ${W} ${H}" role="img" aria-label="${esc(aria)}">
    ${grid}
    ${bars}
    ${planLine}
    ${compareLine}
  </svg>`;
}

function signedPct(n) {
  if (n == null || Number.isNaN(n)) return '';
  const v = Math.round(n * 100);
  return `${v > 0 ? '+' : ''}${v}%`;
}

function kMoney(n) {
  if (n == null || Number.isNaN(n)) return '';
  return `$${Number(n).toLocaleString('en-US', { minimumFractionDigits: 1, maximumFractionDigits: 1 })}`;
}

function intFmt(n) {
  if (n == null || Number.isNaN(n)) return '';
  return Math.round(n).toLocaleString('en-US');
}

function kpis(snap, opts = {}) {
  const last = snap.lastCompleteWeekIndex >= 0
    ? snap.weeks[snap.lastCompleteWeekIndex]
    : snap.weeks[snap.currentWeekIndex];
  const fmt = opts.fmt ?? money;
  const budget = opts.budget ?? snap.softwareBudget;
  const lastVal = last[opts.bookedKey ?? 'netNewClosedWon'];
  const forecast = last[opts.forecastKey ?? 'impliedForecast'];
  const forecastPct = last[opts.forecastPctKey ?? 'forecastPctOfBudget'];
  const cov = last[opts.coverageKey ?? 'toGoCoverage'];
  const covKpi = opts.hideCoverage ? '' : `<div class="kpi"><div class="kpi-label">To-go coverage</div><div class="kpi-value">${coverage(cov)}</div></div>`;
  return `
    <div class="kpis">
      <div class="kpi"><div class="kpi-label">${qTag(snap)} Budget</div><div class="kpi-value">${fmt(budget)}</div></div>
      <div class="kpi"><div class="kpi-label">W${last.week} Net New</div><div class="kpi-value">${fmt(lastVal)}</div></div>
      <div class="kpi"><div class="kpi-label">Implied forecast</div><div class="kpi-value">${fmt(forecast)} <span class="sub">${pct(forecastPct)} of plan</span></div></div>
      ${covKpi}
    </div>`;
}

function weeklyTable(snap, { title, defaultFmt, rows }) {
  const weeks = snap.weeks;
  const heads = weeks.map((w) => {
    const cur = w.week === reportWeekIndex(snap) + 1 ? ' class="current"' : '';
    const tag = w.complete ? '' : (w.netNewClosedWon != null ? '<div class="hint">in progress</div>' : '<div class="hint">—</div>');
    return `<th${cur}>W${w.week}${tag}<div class="dates">${mdY(w.start)}–${mdY(w.end)}</div></th>`;
  }).join('');

  const body = rows.map((row) => {
    const fmt = row.fmt || defaultFmt;
    const tds = weeks.map((w, i) => {
      const cls = i === reportWeekIndex(snap) ? 'current' : '';
      return cell(w[row.key], { fmt, cls });
    }).join('');
    const lab = row.strong ? `<strong>${esc(row.label)}</strong>` : esc(row.label);
    const cls = [row.section || '', row.nested ? 'nested' : ''].filter(Boolean).join(' ');
    return `<tr class="${cls}"><th>${lab}</th>${tds}</tr>`;
  }).join('');

  return `
    <table class="sheet">
      <thead>
        <tr><th>${esc(title)}</th>${heads}</tr>
      </thead>
      <tbody>
        ${body}
      </tbody>
    </table>`;
}

function softwareTable(snap) {
  return weeklyTable(snap, {
    title: 'SOFTWARE · $MRR',
    defaultFmt: money,
    rows: [
      { label: 'Budget', key: 'q3Plan', section: 'budget' },
      { label: 'Net New Closed Won', key: 'netNewClosedWon', section: 'booked', strong: true },
      { label: 'Restarts Closed Won', key: 'restartsClosedWon', section: 'booked', nested: true },
      { label: 'Total Closed Won', key: 'totalClosedWon', section: 'booked total', strong: true },
      { label: 'Discovery', key: 'discovery', section: 'stage', nested: true },
      { label: 'Free Trial', key: 'freeTrial', section: 'stage', nested: true },
      { label: 'Proposal', key: 'proposal', section: 'stage', nested: true },
      { label: 'Onboarding', key: 'onboarding', section: 'stage', nested: true },
      { label: 'Total Pipeline', key: 'totalPipeline', section: 'stage total', strong: true },
      { label: 'Implied Forecast', key: 'impliedForecast', section: 'forecast', strong: true },
      { label: `% of ${qTag(snap)} Budget`, key: 'forecastPctOfBudget', section: 'forecast', fmt: pct },
      { label: `${qTag(snap)} Plan`, key: 'q3Plan', section: 'togo' },
      { label: 'Booked (Net New)', key: 'booked', section: 'togo' },
      { label: 'To-Go vs Plan', key: 'toGoVsPlan', section: 'togo', strong: true },
      { label: 'To-Go Coverage', key: 'toGoCoverage', section: 'togo', fmt: coverage },
    ],
  });
}

function customersTable(snap) {
  return weeklyTable(snap, {
    title: 'NEW CUSTOMERS · count',
    defaultFmt: intFmt,
    rows: [
      { label: 'Budget', key: 'customerPlan', section: 'budget' },
      { label: 'Net New Closed Won', key: 'netNewCount', section: 'booked', strong: true },
      { label: 'Restarts Closed Won', key: 'restartsCount', section: 'booked', nested: true },
      { label: 'Total Closed Won', key: 'totalClosedWonCount', section: 'booked total', strong: true },
      { label: 'Discovery', key: 'discoveryCount', section: 'stage', nested: true },
      { label: 'Free Trial', key: 'freeTrialCount', section: 'stage', nested: true },
      { label: 'Proposal', key: 'proposalCount', section: 'stage', nested: true },
      { label: 'Onboarding', key: 'onboardingCount', section: 'stage', nested: true },
      { label: 'Total Pipeline', key: 'totalPipelineCount', section: 'stage total', strong: true },
      { label: 'Implied Forecast', key: 'impliedForecastCount', section: 'forecast', strong: true },
      { label: `% of ${qTag(snap)} Budget`, key: 'forecastPctOfCustomerBudget', section: 'forecast', fmt: pct },
      { label: `${qTag(snap)} Plan`, key: 'customerPlan', section: 'togo' },
      { label: 'Booked (Net New)', key: 'bookedCount', section: 'togo' },
      { label: 'To-Go vs Plan', key: 'toGoVsCustomerPlan', section: 'togo', strong: true },
      { label: 'To-Go Coverage', key: 'customerCoverage', section: 'togo', fmt: coverage },
    ],
  });
}

function ytdTable(ytd, { fmt = k1, unit = '$k MRR', hideRestarts = false, yoyFmt = pct } = {}) {
  const months = ytd?.months || [];
  const year = ytd.year || 2026;
  const prior = year - 1;
  const yy = String(prior).slice(2);
  const heads = months.map((m) => `<th>${esc(m.label)}</th>`).join('');
  const pickNN = (m) => m.bookedK ?? m.netNewK ?? m.netNew;
  const pickRS = (m) => m.restartsK ?? m.restarts;
  const pickBudget = (m) => m.budgetK ?? m.budget;
  const pickPrior = (m) => m.priorYearK ?? m.priorYear;
  const row = (label, pick, fmtFn, cls = '') => {
    const tds = months.map((m) => cell(pick(m), { fmt: fmtFn })).join('');
    return `<tr class="${cls}"><th>${esc(label)}</th>${tds}</tr>`;
  };
  const section = (title) =>
    `<tr class="section"><th colspan="${1 + months.length}">${esc(title)}</th></tr>`;

  let cumBudget = 0;
  let cumNN = 0;
  const cumBudgetCells = [];
  const cumNNCells = [];
  const cumPctCells = [];
  for (const m of months) {
    const b = pickBudget(m);
    const nn = pickNN(m);
    cumBudget += b;
    cumBudgetCells.push(`<td>${esc(fmt(cumBudget))}</td>`);
    if (nn == null) {
      cumNNCells.push('<td class="empty"></td>');
      cumPctCells.push('<td class="empty"></td>');
      continue;
    }
    cumNN += nn;
    cumNNCells.push(`<td>${esc(fmt(cumNN))}</td>`);
    cumPctCells.push(`<td>${esc(pct(cumNN / cumBudget))}</td>`);
  }

  const qCards = (ytd.quarters || []).map((q) => {
    const actual = q.bookedK ?? q.netNewK ?? q.netNew;
    return `
    <div class="qcard">
      <div class="q-label">${esc(q.label)}</div>
      <div class="q-row"><span>Budget</span><strong>${esc(fmt(q.budgetK ?? q.budget))}</strong></div>
      <div class="q-row"><span>${hideRestarts ? 'Bookings' : 'Net New'}</span><strong>${actual == null ? '—' : esc(fmt(actual))}</strong></div>
      <div class="q-row"><span>% of plan</span><strong>${q.pctOfBudget == null ? '—' : esc(pct(q.pctOfBudget))}</strong></div>
    </div>`;
  }).join('');

  return `
    <div class="ytd-layout">
      <div>
        <p class="note">${esc(ytd.note || '')}</p>
        <table class="sheet ytd">
          <thead><tr><th>${esc(unit)}</th>${heads}</tr></thead>
          <tbody>
            ${section('YTD Bookings Results vs. Plan')}
            ${row(`${year} Bookings Budget`, pickBudget, fmt, 'budget')}
            ${row(hideRestarts ? `${year} Bookings (Actuals)` : `${year} Bookings — New Seller`, pickNN, fmt, 'booked')}
            ${hideRestarts ? '' : row(`${year} Bookings — Restarts`, pickRS, fmt, 'muted nested')}
            ${row(hideRestarts ? `${year} Bookings Total` : `${year} Bookings Total (Net New)`, pickNN, fmt, 'booked total')}
            ${row('% of Plan', (m) => m.pctOfBudget, pct, 'forecast')}
            ${section("YoY Bookings Growth")}
            ${row(`${year} Bookings`, pickNN, fmt, 'booked')}
            ${row(`${prior} Bookings`, pickPrior, fmt, 'budget')}
            ${row(`YoY vs '${yy}`, (m) => m.yoyVs2025 ?? m.yoyVsPrior, yoyFmt, 'forecast')}
            ${section('YTD Cumulative Results vs. Plan')}
            <tr class="budget"><th>${year} Budget (Cumulative)</th>${cumBudgetCells.join('')}</tr>
            <tr class="booked total"><th><strong>${year} Bookings (Cumulative)</strong></th>${cumNNCells.join('')}</tr>
            <tr class="forecast"><th>% of Plan (Cumulative)</th>${cumPctCells.join('')}</tr>
          </tbody>
        </table>
      </div>
      <aside class="quarters">${qCards}</aside>
    </div>`;
}

function paymentsTable(snap) {
  return weeklyTable(snap, {
    title: 'PAYMENTS · $ARR',
    defaultFmt: money,
    rows: [
      { label: 'Budget', key: 'paymentsPlan', section: 'budget' },
      { label: 'Closed Won', key: 'paymentsClosedWon', section: 'booked', strong: true },
      { label: 'Engagement', key: 'paymentsEngagement', section: 'stage', nested: true },
      { label: 'Statements', key: 'paymentsStatements', section: 'stage', nested: true },
      { label: 'Rate Analysis', key: 'paymentsRateAnalysis', section: 'stage', nested: true },
      { label: 'Onboarding', key: 'paymentsOnboarding', section: 'stage', nested: true },
      { label: 'Total Pipeline', key: 'paymentsTotalPipeline', section: 'stage total', strong: true },
      { label: 'Implied Forecast', key: 'paymentsImpliedForecast', section: 'forecast', strong: true },
      { label: `% of ${qTag(snap)} Budget`, key: 'paymentsForecastPctOfBudget', section: 'forecast', fmt: pct },
      { label: `${qTag(snap)} Plan`, key: 'paymentsPlan', section: 'togo' },
      { label: 'Booked', key: 'paymentsBooked', section: 'togo' },
      { label: 'To-Go vs Plan', key: 'paymentsToGoVsPlan', section: 'togo', strong: true },
      { label: 'To-Go Coverage', key: 'paymentsCoverage', section: 'togo', fmt: coverage },
    ],
  });
}

function summaryFmt(row, key) {
  const n = row[key];
  if (n == null) return '';
  if (key === 'status') return n;
  if (key === 'coverage') return coverage(n);
  if (key === 'pctOfTarget' || key === 'forecastPct') return pct(n);
  return intFmt(n);
}

function statusClass(status) {
  if (status === 'On Track') return 'on-track';
  if (status === 'Watch') return 'watch';
  if (status === 'Behind') return 'behind';
  return '';
}

function summaryKpis(snap) {
  const rows = (snap.summary?.rows || []).filter((r) =>
    ['customers', 'software', 'gmv', 'payments', 'ads'].includes(r.id),
  );
  const cards = rows.map((r) => {
    const qtd = summaryFmt(r, 'qtd') || '—';
    const target = summaryFmt(r, 'target');
    const forecast = summaryFmt(r, 'forecastPct');
    const cls = statusClass(r.status);
    const width = Math.max(0, Math.min(100, Math.round((r.pctOfTarget || 0) * 100)));
    const forecastBit = forecast ? ` <span class="sub">(${esc(forecast)})</span>` : '';
    return `<div class="kpi">
      <div class="kpi-label">${esc(r.label)}</div>
      <div class="kpi-value">${esc(qtd)}${target ? ` <span class="sub">/ ${esc(target)}</span>` : ''}${forecastBit}</div>
      ${r.status ? `<div class="status ${cls}">${esc(r.status)}</div>` : ''}
      ${r.pctOfTarget != null ? `<div class="bar ${cls}"><span style="width:${width}%"></span></div>` : ''}
    </div>`;
  }).join('');
  return `<div class="kpis">${cards}</div>`;
}

function loadEltOverrides() {
  const p = path.join(ROOT, 'data', 'elt-overrides.json');
  if (!fs.existsSync(p)) return {};
  try {
    return JSON.parse(fs.readFileSync(p, 'utf8').replace(/^\uFEFF/, '')) || {};
  } catch {
    return {};
  }
}

function supportKpis() {
  const o = loadEltOverrides();
  const answer = o.supportAnswerPct && String(o.supportAnswerPct).trim();
  const sentiment = o.customerSentiment && String(o.customerSentiment).trim();
  if (!answer && !sentiment) return '';
  const card = (label, value) => `<div class="kpi">
      <div class="kpi-label">${esc(label)}</div>
      <div class="kpi-value">${esc(value || '—')}</div>
    </div>`;
  return `<div class="kpis">${card('Support Answer %', answer)}${card('Customer Sentiment', sentiment)}</div>`;
}

function summaryTable(snap) {
  const rows = snap.summary?.rows || [];
  const head = `<tr>
    <th>Metric</th>
    <th>QTD</th>
    <th>${qTag(snap)} Target</th>
    <th>% of Target</th>
    <th>Implied Forecast</th>
    <th>Forecast %</th>
    <th>Status</th>
  </tr>`;
  const nestedLabel = { featured: 'Featured', fixed: 'Fixed' };
  const body = rows.map((r) => {
    const nested = Boolean(nestedLabel[r.id]);
    const label = nestedLabel[r.id] || r.label;
    const statusHtml = r.status
      ? `<span class="status ${statusClass(r.status)}">${esc(r.status)}</span>`
      : '';
    const rowCls = nested ? 'nested' : '';
    return `<tr class="${rowCls}">
      <th>${esc(label)}</th>
      <td>${esc(summaryFmt(r, 'qtd'))}</td>
      <td>${esc(summaryFmt(r, 'target'))}</td>
      <td>${esc(summaryFmt(r, 'pctOfTarget'))}</td>
      <td>${esc(summaryFmt(r, 'implied'))}</td>
      <td>${esc(summaryFmt(r, 'forecastPct'))}</td>
      <td>${statusHtml}</td>
    </tr>`;
  }).join('');
  return `<table class="sheet summary">
    <thead>${head}</thead>
    <tbody>${body}</tbody>
  </table>`;
}

function adsTable(snap) {
  const q = qMeta(snap);
  const yy = String(q.year).slice(2);
  const py = String(q.year - 1).slice(2);
  return weeklyTable(snap, {
    title: 'ADS · $k',
    defaultFmt: k1,
    rows: [
      { label: 'Weekly Bookings Budget', key: 'adsBudget', section: 'budget' },
      { label: 'Total Weekly Bookings', key: 'adsTotal', section: 'booked total', strong: true },
      { label: 'Featured Auctions', key: 'adsFeatured', section: 'stage', nested: true },
      { label: 'Fixed Ad Sales', key: 'adsFixed', section: 'stage', nested: true },
      { label: '% of Plan', key: 'adsPctOfWeeklyBudget', section: 'forecast', fmt: pct },
      { label: `${q.short}'${yy} Bookings`, key: 'adsTotal', section: 'booked' },
      { label: `${q.short}'${py} Bookings`, key: 'adsPriorYear', section: 'budget' },
      { label: `YoY vs '${py}`, key: 'adsYoy', section: 'forecast', fmt: signedPct },
      { label: 'Total Cumulative Bookings', key: 'adsTotalCum', section: 'booked total', strong: true },
      { label: 'Cumulative Featured', key: 'adsFeaturedCum', section: 'stage', nested: true },
      { label: 'Cumulative Fixed Ad Sales', key: 'adsFixedCum', section: 'stage', nested: true },
      { label: `Cumulative % of ${q.short} Plan`, key: 'adsCumPctOfPlan', section: 'forecast', fmt: pct },
    ],
  });
}

function renderPanels(snap) {
  const q = qMeta(snap);
  const live = isLive(snap);
  const pipeNote = live
    ? 'Black = cumulative Net New booked. Blues = open pipeline by stage (prior weeks frozen; current week is live HubSpot).'
    : `Black = cumulative Net New booked. Blues = open pipeline by stage. Copied from ${esc(snap.sourceFile || 'the quarter workbook')}; not refreshed from HubSpot.`;
  const ref = live ? '' : `<div class="callout">Reference — ${esc(q.label)} copied from ${esc(snap.sourceFile)}. Live tracking stays on Q3 2026.</div>`;
  return `
    ${ref}
    <section data-tab="summary" class="panel active">
      ${summaryKpis(snap)}
      ${supportKpis()}
      ${snap.summary?.gmvNote ? `<div class="callout">${esc(snap.summary.gmvNote)}</div>` : ''}
      <div class="card">
        <h2>QTD vs ${q.short} plan</h2>
        <p class="note">QTD is cumulative through the last completed week. Implied forecast = QTD ÷ week × 13. Monthly GMV Potential is expected_revenue on New Seller deals (not Payments MPV). Featured and Fixed are subsets of Total Ad Sales. Status is derived from forecast % (≥100% On Track, ≥85% Watch, else Behind).</p>
        ${summaryTable(snap)}
      </div>
    </section>
    <section data-tab="software" class="panel">
      ${kpis(snap)}
      <div class="card">
        ${softwareTable(snap)}
      </div>
      <div class="card">
        <h2>Booked + open pipeline vs ${q.short} plan</h2>
        <p class="note">${pipeNote} Red = ${money(snap.softwareBudget)} ${q.short} plan.</p>
        ${stackedChart(snap)}
        <div class="legend">
          <span><i class="swatch" style="background:${BOOKED}"></i>Net New booked</span>
          <span><i class="swatch" style="background:${STAGE.discovery}"></i>Discovery</span>
          <span><i class="swatch" style="background:${STAGE.freeTrial}"></i>Free Trial</span>
          <span><i class="swatch" style="background:${STAGE.proposal}"></i>Proposal</span>
          <span><i class="swatch" style="background:${STAGE.onboarding}"></i>Onboarding</span>
          <span><i class="swatch" style="background:${RED}"></i>${q.short} Plan</span>
        </div>
      </div>
    </section>
    <section data-tab="ytd" class="panel">
      <div class="card">
        <h2>SOFTWARE — YTD Bookings Results vs. Budget ($k MRR)</h2>
        ${ytdTable(snap.ytd || { year: q.year, note: '', months: [] }, { fmt: k1, unit: 'SOFTWARE YTD · $k MRR' })}
      </div>
    </section>
    <section data-tab="customers" class="panel">
      ${kpis(snap, {
        fmt: intFmt,
        budget: snap.customerBudget,
        bookedKey: 'netNewCount',
        forecastKey: 'impliedForecastCount',
        forecastPctKey: 'forecastPctOfCustomerBudget',
        coverageKey: 'customerCoverage',
      })}
      <div class="card">
        ${customersTable(snap)}
      </div>
      <div class="card">
        <h2>Booked + open pipeline vs ${q.short} plan (counts)</h2>
        <p class="note">${live ? 'Black = cumulative Net New closed-won count. Blues = open pipeline counts (prior weeks frozen; current week is live HubSpot).' : `Copied from ${esc(snap.sourceFile)}.`} Red = ${snap.customerBudget} ${q.short} plan.</p>
        ${stackedChart(snap, {
          plan: snap.customerBudget,
          bookedKey: 'netNewCount',
          stageKeys: ['discoveryCount', 'freeTrialCount', 'proposalCount', 'onboardingCount'],
          tickStep: 50,
          formatTick: intFmt,
          planLabel: `${q.short} Plan ${snap.customerBudget}`,
          aria: `Weekly new customer counts stacked with open pipeline vs ${q.short} plan`,
        })}
        <div class="legend">
          <span><i class="swatch" style="background:${BOOKED}"></i>Net New booked</span>
          <span><i class="swatch" style="background:${STAGE.discovery}"></i>Discovery</span>
          <span><i class="swatch" style="background:${STAGE.freeTrial}"></i>Free Trial</span>
          <span><i class="swatch" style="background:${STAGE.proposal}"></i>Proposal</span>
          <span><i class="swatch" style="background:${STAGE.onboarding}"></i>Onboarding</span>
          <span><i class="swatch" style="background:${RED}"></i>${q.short} Plan ${snap.customerBudget}</span>
        </div>
      </div>
    </section>
    <section data-tab="customers-ytd" class="panel">
      <div class="card">
        <h2>CUSTOMERS — YTD vs. Budget (count)</h2>
        ${ytdTable(snap.customersYtd || { year: q.year, note: '', months: [] }, { fmt: intFmt, unit: 'CUSTOMERS YTD · count' })}
      </div>
    </section>
    <section data-tab="payments" class="panel">
      ${kpis(snap, {
        budget: snap.paymentsBudget,
        bookedKey: 'paymentsClosedWon',
        forecastKey: 'paymentsImpliedForecast',
        forecastPctKey: 'paymentsForecastPctOfBudget',
        coverageKey: 'paymentsCoverage',
      })}
      <div class="card">
        ${paymentsTable(snap)}
      </div>
      <div class="card">
        <h2>Booked + open pipeline vs ${q.short} plan ($ARR)</h2>
        <p class="note">${live ? 'Black = cumulative Closed Won $ARR (MPV × 12 × 0.0085). Blues = open pipeline by stage (prior weeks frozen; current week is live HubSpot). Blank MPV = $0. Do not use deal amount.' : `Copied from ${esc(snap.sourceFile)}.`} Red = ${money(snap.paymentsBudget)} ${q.short} plan.</p>
        ${stackedChart(snap, {
          plan: snap.paymentsBudget,
          bookedKey: 'paymentsBooked',
          stageKeys: ['paymentsEngagement', 'paymentsStatements', 'paymentsRateAnalysis', 'paymentsOnboarding'],
          tickStep: 100000,
          planLabel: `${q.short} Plan ${money(snap.paymentsBudget)}`,
          aria: `Weekly payments ARR stacked with open pipeline vs ${q.short} plan`,
        })}
        <div class="legend">
          <span><i class="swatch" style="background:${BOOKED}"></i>Closed Won booked</span>
          <span><i class="swatch" style="background:${STAGE.discovery}"></i>Engagement</span>
          <span><i class="swatch" style="background:${STAGE.freeTrial}"></i>Statements</span>
          <span><i class="swatch" style="background:${STAGE.proposal}"></i>Rate Analysis</span>
          <span><i class="swatch" style="background:${STAGE.onboarding}"></i>Onboarding</span>
          <span><i class="swatch" style="background:${RED}"></i>${q.short} Plan ${money(snap.paymentsBudget)}</span>
        </div>
      </div>
    </section>
    <section data-tab="payments-ytd" class="panel">
      <div class="card">
        <h2>PAYMENTS — YTD Bookings Results vs. Budget ($k ARR at 85 bps)</h2>
        ${ytdTable(snap.paymentsYtd || { year: q.year, note: '', months: [] }, { fmt: k1, unit: 'PAYMENTS YTD · $k ARR', hideRestarts: true })}
      </div>
    </section>
    <section data-tab="ads" class="panel">
      ${kpis(snap, {
        fmt: kMoney,
        budget: snap.adsBudget,
        bookedKey: 'adsTotalCum',
        forecastKey: 'adsImpliedForecast',
        forecastPctKey: 'adsForecastPctOfBudget',
        hideCoverage: true,
      })}
      <div class="card">
        ${adsTable(snap)}
      </div>
      <div class="card">
        <h2>${q.label} Ads Bookings ($k)</h2>
        <p class="note">Stacked bars = cumulative Featured + Fixed Ad Sales. Red = ${k1(snap.adsBudget)} ${q.short} plan. Light blue line = prior-year same quarter cumulative.</p>
        ${stackedChart(snap, {
          plan: snap.adsBudget,
          bookedKey: 'adsFeaturedCum',
          stageKeys: ['adsFixedCum'],
          tickStep: 200,
          formatTick: (n) => k1(n),
          planLabel: `${q.short} Plan ${k1(snap.adsBudget)}`,
          compareKey: 'adsPriorCum',
          compareLabel: `${q.short}'${String(q.year - 1).slice(2)}`,
          aria: `Cumulative ads bookings vs ${q.short} plan and prior year`,
        })}
        <div class="legend">
          <span><i class="swatch" style="background:${BOOKED}"></i>Featured Auctions (cum)</span>
          <span><i class="swatch" style="background:${STAGE.discovery}"></i>Fixed Ad Sales (cum)</span>
          <span><i class="swatch" style="background:#63B3ED"></i>${q.short}'${String(q.year - 1).slice(2)} cumulative</span>
          <span><i class="swatch" style="background:${RED}"></i>${q.short} Plan ${k1(snap.adsBudget)}</span>
        </div>
      </div>
    </section>
    <section data-tab="ads-ytd" class="panel">
      <div class="card">
        <h2>ADS — YTD Bookings Results vs. Budget ($k)</h2>
        ${ytdTable(snap.adsYtd || { year: q.year, note: '', months: [] }, { fmt: k1, unit: 'ADS YTD · $k', hideRestarts: true, yoyFmt: signedPct })}
      </div>
    </section>`;
}

function renderHtml(liveSnap, historicalSnaps = []) {
  const live = { ...liveSnap, live: true, quarter: liveSnap.quarter || '2026Q3', quarterShort: 'Q3', year: 2026, quarterNum: 3, label: 'Q3 2026' };
  const all = [live, ...historicalSnaps];
  const catalog = all.map((s) => {
    const q = qMeta(s);
    const reportIdx = reportWeekIndex(s);
    const w = s.weeks[reportIdx] || s.weeks[s.lastCompleteWeekIndex] || s.weeks[s.currentWeekIndex] || s.weeks[0];
    const gen = s.generatedAt
      ? new Date(s.generatedAt).toLocaleString('en-US', { timeZone: s.timezone || 'America/Chicago' })
      : '';
    const pctQ = Math.round((s.summary?.pctOfQuarter ?? (q.live ? 0 : 1)) * 100);
    return {
      id: q.id,
      year: q.year,
      n: q.n,
      short: q.short,
      label: q.label,
      live: q.live,
      sub: `${q.label} · W${w?.week ?? ''} ${mdY(w?.start)}–${mdY(w?.end)} · ${pctQ}% of quarter${q.live && gen ? ` · generated ${gen} Central Time` : q.live ? '' : ' · reference'}`,
    };
  });
  const years = [...new Set(catalog.map((c) => c.year))].sort((a, b) => b - a);
  const liveMeta = catalog.find((c) => c.live) || catalog[0];
  const views = all.map((s) => {
    const q = qMeta(s);
    const hidden = q.id === liveMeta.id ? '' : ' hidden';
    const active = q.id === liveMeta.id ? ' active' : '';
    return `<div class="quarter-view${active}" data-quarter="${esc(q.id)}"${hidden}>${renderPanels(s)}</div>`;
  }).join('\n');
  const yearOpts = years.map((y) => `<option value="${y}"${y === liveMeta.year ? ' selected' : ''}>${y}</option>`).join('');
  const qOpts = catalog
    .filter((c) => c.year === liveMeta.year)
    .sort((a, b) => a.n - b.n)
    .map((c) => `<option value="${esc(c.id)}"${c.id === liveMeta.id ? ' selected' : ''}>${c.short}${c.live ? ' (live)' : ''}</option>`)
    .join('');

  return `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="utf-8"/>
  <meta name="viewport" content="width=device-width, initial-scale=1"/>
  <title>${esc(liveMeta.label)} Pipeline Summary</title>
  <link rel="preconnect" href="https://fonts.googleapis.com"/>
  <link rel="preconnect" href="https://fonts.gstatic.com" crossorigin/>
  <link href="https://fonts.googleapis.com/css2?family=IBM+Plex+Sans:wght@400;500;600;700&display=swap" rel="stylesheet"/>
  <style>
    :root { --navy: ${NAVY_HEX}; --red: ${RED}; --bg: #f4f5f7; --ink: #1a202c; --line: #e2e8f0; }
    * { box-sizing: border-box; }
    body { margin: 0; font-family: "IBM Plex Sans", "Helvetica Neue", Helvetica, Arial, sans-serif; color: var(--ink); background: var(--bg); }
    header { background: #fff; color: var(--navy); padding: 22px 32px 0; border-bottom: 1px solid var(--line); }
    header h1 { margin: 0 0 4px; font-size: 20px; font-weight: 600; letter-spacing: -0.02em; color: var(--navy); }
    header .sub { color: #4a5568; font-size: 13px; margin-bottom: 14px; }
    .title-row { display: flex; justify-content: space-between; gap: 24px; align-items: flex-end; flex-wrap: wrap; }
    .filters { display: flex; gap: 12px; align-items: center; margin: 0 0 12px; }
    .filters label { font-size: 12px; color: #4a5568; font-weight: 500; display: flex; gap: 6px; align-items: center; }
    .filters select { font: inherit; font-size: 13px; padding: 4px 8px; border: 1px solid var(--line); border-radius: 4px; color: var(--navy); background: #fff; }
    .ref-pill { font-size: 11px; font-weight: 600; letter-spacing: .04em; text-transform: uppercase; color: #744210; background: #edf2f7; padding: 2px 8px; border-radius: 2px; }
    .tabs { display: flex; gap: 0; }
    .tabs button { background: transparent; color: #4a5568; border: 0; border-bottom: 2px solid transparent; padding: 10px 14px; font: inherit; font-size: 13px; cursor: pointer; }
    .tabs button.active { color: var(--navy); font-weight: 600; border-bottom-color: var(--navy); }
    .tabs button:disabled { opacity: .45; cursor: default; }
    main { padding: 24px 32px 48px; }
    .quarter-view[hidden] { display: none !important; }
    .panel { display: none; }
    .panel.active { display: block; }
    .kpis { display: grid; grid-template-columns: repeat(auto-fit, minmax(160px, 1fr)); gap: 12px; margin-bottom: 20px; }
    .kpi { background: #fff; border: 1px solid var(--line); border-radius: 4px; padding: 12px 14px; }
    .kpi-label { font-size: 11px; text-transform: uppercase; letter-spacing: .06em; color: #718096; font-weight: 500; }
    .kpi-value { font-size: 20px; font-weight: 600; margin-top: 4px; color: var(--navy); font-variant-numeric: tabular-nums; }
    .kpi-value .sub { font-size: 12px; font-weight: 500; color: #4a5568; }
    .card { background: #fff; border: 1px solid var(--line); border-radius: 4px; padding: 18px 16px; margin-bottom: 16px; overflow-x: auto; }
    .card h2 { margin: 0 0 12px; font-size: 14px; font-weight: 600; color: var(--navy); }
    table.sheet { border-collapse: collapse; font-size: 12.5px; min-width: 1100px; width: 100%; }
    table.sheet th, table.sheet td { padding: 7px 10px; border-bottom: 1px solid #edf2f7; text-align: right; white-space: nowrap; font-variant-numeric: tabular-nums; }
    table.sheet thead th { background: #fff; color: var(--navy); font-weight: 600; text-align: center; font-size: 11px; letter-spacing: .04em; border-bottom: 2px solid var(--navy); }
    table.sheet thead th:first-child, table.sheet tbody th { text-align: left; position: sticky; left: 0; background: #fff; z-index: 1; min-width: 180px; }
    table.sheet thead th:first-child { background: #fff; color: var(--navy); }
    table.sheet .dates { font-weight: 400; color: #718096; font-size: 10px; }
    table.sheet .hint { font-size: 9px; font-weight: 500; color: #a0aec0; }
    table.sheet.summary { min-width: 720px; }
    table.sheet.summary tbody th { min-width: 230px; }
    tr.nested th { padding-left: 28px; font-weight: 400; color: #4a5568; }
    tr.nested td { color: #4a5568; }
    table.sheet.summary tr.nested th,
    table.sheet.summary tr.nested td { font-style: italic; }
    .status { display: inline-block; padding: 2px 8px; border-radius: 2px; font-size: 11px; font-weight: 600; letter-spacing: .02em; }
    .status.on-track { background: #edf2f7; color: #1b5e3b; }
    .status.watch { background: #edf2f7; color: #744210; }
    .status.behind { background: #edf2f7; color: #9b2c2c; }
    .bar { height: 4px; background: #edf2f7; border-radius: 0; overflow: hidden; margin-top: 8px; }
    .bar > span { display: block; height: 100%; background: var(--navy); }
    .bar.behind > span { background: #c53030; }
    .bar.watch > span { background: #d69e2e; }
    .bar.on-track > span { background: #1b5e3b; }
    .callout { background: #fff; border: 1px solid var(--line); border-left: 3px solid var(--navy); border-radius: 0; padding: 12px 14px; font-size: 12px; color: #4a5568; margin-bottom: 16px; }
    table.sheet td.current, table.sheet thead th.current { background: #f7fafc; }
    table.sheet thead th.current { background: #f7fafc; color: var(--navy); }
    table.sheet td.empty { color: transparent; }
    tr.budget td { color: #4a5568; }
    tr.booked td { font-variant-numeric: tabular-nums; }
    tr.stage td { color: #4a5568; }
    tr.total th, tr.total td { border-top: 1px solid #cbd5e0; font-weight: 600; }
    tr.muted td { color: #718096; }
    .ytd-layout { display: grid; grid-template-columns: 1fr 200px; gap: 16px; align-items: start; }
    @media (max-width: 1100px) { .ytd-layout { grid-template-columns: 1fr; } }
    tr.section th { background: #fff; color: var(--navy); text-align: left; font-size: 11px; text-transform: uppercase; letter-spacing: .06em; padding-top: 16px; border-bottom: 1px solid var(--navy); font-weight: 600; }
    .quarters { display: flex; flex-direction: column; gap: 10px; }
    .qcard { background: #fff; border: 1px solid var(--line); border-radius: 4px; padding: 12px 14px; }
    .q-label { font-weight: 600; color: var(--navy); margin-bottom: 8px; }
    .q-row { display: flex; justify-content: space-between; font-size: 12px; padding: 3px 0; color: #4a5568; }
    .legend { display: flex; flex-wrap: wrap; gap: 14px; font-size: 12px; color: #4a5568; margin: 8px 0 0; }
    .swatch { display: inline-block; width: 10px; height: 10px; border-radius: 0; margin-right: 6px; vertical-align: -1px; }
    .note { font-size: 12px; color: #718096; margin: 0 0 12px; line-height: 1.45; }
    .placeholder { background: #fff; border: 1px dashed #cbd5e0; border-radius: 4px; padding: 40px; color: #718096; }
    footer { font-size: 11px; color: #718096; padding: 0 32px 24px; }
  </style>
</head>
<body>
  <header>
    <div class="title-row">
      <div>
        <h1 id="page-title">${esc(liveMeta.label)} Pipeline Summary</h1>
        <div class="sub" id="page-sub">${esc(liveMeta.sub)}</div>
      </div>
      <div class="filters">
        <label>Year <select id="year-filter">${yearOpts}</select></label>
        <label>Quarter <select id="quarter-filter">${qOpts}</select></label>
        <span id="ref-pill" class="ref-pill" hidden>Reference</span>
      </div>
    </div>
    <nav class="tabs">
      <button type="button" class="active" data-tab="summary">Summary</button>
      <button type="button" data-tab="software">Software</button>
      <button type="button" data-tab="ytd">Software YTD</button>
      <button type="button" data-tab="customers">Customers</button>
      <button type="button" data-tab="customers-ytd">Customers YTD</button>
      <button type="button" data-tab="payments">Payments</button>
      <button type="button" data-tab="payments-ytd">Payments YTD</button>
      <button type="button" data-tab="ads">Ads</button>
      <button type="button" data-tab="ads-ytd">Ads YTD</button>
    </nav>
  </header>
  <main>
    ${views}
  </main>
  <footer>Q3 2026 is live (HubSpot + warehouse). Other quarters are frozen copies of the uploaded workbooks. Payments ARR = MPV × 12 × 0.0085. Weeks run Sunday–Saturday, Central Time.</footer>
  <script type="application/json" id="quarter-catalog">${JSON.stringify(catalog)}</script>
  <script>
    const catalog = JSON.parse(document.getElementById('quarter-catalog').textContent);
    const yearSel = document.getElementById('year-filter');
    const qSel = document.getElementById('quarter-filter');
    const pill = document.getElementById('ref-pill');
    const title = document.getElementById('page-title');
    const sub = document.getElementById('page-sub');

    function quartersFor(year) {
      return catalog.filter((c) => c.year === Number(year)).sort((a, b) => a.n - b.n);
    }

    function fillQuarters(year, selectedId) {
      const list = quartersFor(year);
      const pick = list.find((c) => c.id === selectedId) || list.find((c) => c.live) || list[list.length - 1];
      qSel.innerHTML = list.map((c) => {
        const sel = c.id === pick.id ? ' selected' : '';
        return '<option value="' + c.id + '"' + sel + '>' + c.short + (c.live ? ' (live)' : '') + '</option>';
      }).join('');
      return pick.id;
    }

    function show(id) {
      const meta = catalog.find((c) => c.id === id);
      if (!meta) return;
      document.querySelectorAll('.quarter-view').forEach((v) => {
        const on = v.dataset.quarter === id;
        v.hidden = !on;
        v.classList.toggle('active', on);
      });
      const tab = document.querySelector('.tabs button.active')?.dataset.tab || 'summary';
      document.querySelectorAll('.quarter-view').forEach((v) => {
        v.querySelectorAll('.panel').forEach((p) => {
          p.classList.toggle('active', !v.hidden && p.dataset.tab === tab);
        });
      });
      title.textContent = meta.label + ' Pipeline Summary';
      sub.textContent = meta.sub;
      pill.hidden = meta.live;
    }

    yearSel.addEventListener('change', () => {
      show(fillQuarters(yearSel.value, qSel.value));
    });
    qSel.addEventListener('change', () => show(qSel.value));
    document.querySelectorAll('.tabs button[data-tab]').forEach((btn) => {
      btn.addEventListener('click', () => {
        document.querySelectorAll('.tabs button').forEach((b) => b.classList.toggle('active', b === btn));
        const view = document.querySelector('.quarter-view.active') || document.querySelector('.quarter-view:not([hidden])');
        document.querySelectorAll('.panel').forEach((p) => p.classList.remove('active'));
        view?.querySelectorAll('.panel').forEach((p) => p.classList.toggle('active', p.dataset.tab === btn.dataset.tab));
        const meta = catalog.find((c) => c.id === (view?.dataset.quarter));
        if (meta) title.textContent = meta.label + ' Pipeline Summary';
      });
    });
  </script>
</body>
</html>
`;
}
function weekIndexFromArgv(snap, argv) {
  const i = argv.indexOf('--week');
  if (i >= 0 && argv[i + 1]) {
    const n = Number(argv[i + 1]);
    if (!Number.isInteger(n) || n < 1 || n > snap.weeks.length) {
      throw new Error(`Invalid --week ${argv[i + 1]}`);
    }
    return n - 1;
  }
  if (argv.includes('--current')) return snap.currentWeekIndex;
  return snap.lastCompleteWeekIndex >= 0 ? snap.lastCompleteWeekIndex : snap.currentWeekIndex;
}

const snapPath = path.join(ROOT, 'data', 'q3-2026.json');
const snap = JSON.parse(fs.readFileSync(snapPath, 'utf8'));
const histPath = path.join(ROOT, 'data', 'historical-quarters', 'snapshots.json');
const historical = fs.existsSync(histPath)
  ? (JSON.parse(fs.readFileSync(histPath, 'utf8')).quarters || [])
  : [];
const weekIndex = weekIndexFromArgv(snap, process.argv);
const htmlPath = path.join(ROOT, 'tracker.html');
const xlsxPath = path.join(ROOT, '2026Q3_Pipeline Summary.xlsx');
const pptxPath = path.join(ROOT, '2026Q3_ELT_Weekly.pptx');
fs.writeFileSync(htmlPath, renderHtml(snap, historical));
const publicDir = path.join(ROOT, 'public');
fs.mkdirSync(publicDir, { recursive: true });
fs.copyFileSync(htmlPath, path.join(publicDir, 'index.html'));
const written = await writeExcel(snap, xlsxPath);
const pptx = await writeSlides(snap, pptxPath, { weekIndex });
const archived = archiveWeek(snap, { html: htmlPath, xlsx: written, pptx }, { weekIndex });
console.log(JSON.stringify({ html: htmlPath, xlsx: written, pptx, archived, recon: snap.reconciliation }, null, 2));
