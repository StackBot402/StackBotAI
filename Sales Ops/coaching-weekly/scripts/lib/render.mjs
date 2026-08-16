// Render a single coaching report as styled HTML. Brand matches the
// seller-verification-dashboard output (slate palette, white cards, status colors).

import { PIPELINES } from './config.mjs';

const fmt = {
  int:   (n) => Math.round(n).toLocaleString('en-US'),
  usd:   (n) => '$' + Math.round(n).toLocaleString('en-US'),
  pct:   (n) => (n * 100).toFixed(1) + '%',
  pct0:  (n) => (n * 100).toFixed(0) + '%',
  ratio: (n) => !Number.isFinite(n) ? '∞' : n.toFixed(2) + 'x',
  date:  (d) => d.toISOString().slice(0, 10),
  ddmm:  (d) => d.toUTCString().slice(5, 16),
};

const PACE_LABEL = { ahead: 'Ahead', onpace: 'On Pace', behind: 'Behind' };
const PACE_COLOR = {
  ahead:  { bg: '#d1fae5', fg: '#065f46' },
  onpace: { bg: '#fef3c7', fg: '#78350f' },
  behind: { bg: '#fee2e2', fg: '#991b1b' },
};
const COVERAGE_LABEL = { healthy: 'Healthy', warning: 'Warning', low: 'Low' };
const COVERAGE_COLOR = {
  healthy: { bg: '#d1fae5', fg: '#065f46' },
  warning: { bg: '#fef3c7', fg: '#78350f' },
  low:     { bg: '#fee2e2', fg: '#991b1b' },
  unknown: { bg: '#f1f5f9', fg: '#475569' },
};
const TREND_LABEL = { accelerating: 'Accelerating ▲', steady: 'Steady ▶', decelerating: 'Decelerating ▼' };

function escape(s) {
  return String(s ?? '').replace(/[&<>"']/g, c => ({
    '&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'
  }[c]));
}

function badge(label, color) {
  return `<span style="display:inline-block;padding:3px 10px;border-radius:12px;font-size:11px;font-weight:700;color:${color.fg};background:${color.bg};">${escape(label)}</span>`;
}

function goalRow(label, goal, formatter, isUSD) {
  const actualStr = isUSD ? fmt.usd(goal.actual) : fmt.int(goal.actual);
  const targetStr = isUSD ? fmt.usd(goal.target) : fmt.int(goal.target);
  return `
    <tr>
      <td>${escape(label)}</td>
      <td class="num">${actualStr}</td>
      <td class="num">${targetStr}</td>
      <td class="num">${fmt.pct(goal.attainmentPct)}</td>
      <td>${badge(PACE_LABEL[goal.status], PACE_COLOR[goal.status])}</td>
      <td class="muted">${goal.note ? escape(goal.note) : ''}</td>
    </tr>`;
}

function coverageRow(label, c, isUSD) {
  const openStr = isUSD ? fmt.usd(c.openValue) : fmt.int(c.openValue);
  const remStr  = isUSD ? fmt.usd(c.remaining) : fmt.int(c.remaining);
  return `
    <tr>
      <td>${escape(label)}</td>
      <td class="num">${openStr}</td>
      <td class="num">${remStr}</td>
      <td class="num">${fmt.ratio(c.ratio)}</td>
      <td>${badge(COVERAGE_LABEL[c.status] ?? '—', COVERAGE_COLOR[c.status] ?? COVERAGE_COLOR.unknown)}</td>
    </tr>`;
}

const MOTION_COLOR = {
  inbound:  { bg: '#e0e7ff', fg: '#3730a3' },
  outbound: { bg: '#f1f5f9', fg: '#475569' },
};
function motionTag(motion) {
  if (!motion) return '';
  return badge(motion === 'inbound' ? 'Inbound' : 'Outbound', MOTION_COLOR[motion] ?? MOTION_COLOR.outbound);
}
// Source cell: Deal Source label + a small motion chip (so an over-cap call is self-explanatory).
function sourceCell(source, motion) {
  const src = source ? escape(source) : '<span class="muted">—</span>';
  return `${src}${motion ? ` ${motionTag(motion)}` : ''}`;
}

function staleRow(s) {
  const flagColor = s.flag === 'STALLED+OVER-CAP' ? { bg:'#fee2e2', fg:'#991b1b' }
                  : s.flag === 'STALLED'           ? { bg:'#fef3c7', fg:'#78350f' }
                  :                                  { bg:'#fef3c7', fg:'#78350f' };
  const capStr = s.cap == null ? '—' : `${s.cap}d`;
  return `
    <tr>
      <td class="num">${s.daysInStage ?? '?'}</td>
      <td>${escape(s.stage)}</td>
      <td class="num">${capStr}</td>
      <td>${sourceCell(s.source, s.motion)}</td>
      <td>${badge(s.flag, flagColor)}</td>
      <td>${escape(s.name)}</td>
    </tr>`;
}

function coachBlock(text, accent = 'amber') {
  if (!text) return '';
  const palettes = {
    amber:   { bg: '#fffbeb', border: '#fde68a', fg: '#78350f', tag: '#b45309' },
    blue:    { bg: '#eff6ff', border: '#bfdbfe', fg: '#1e3a8a', tag: '#1d4ed8' },
    rose:    { bg: '#fff1f2', border: '#fecdd3', fg: '#881337', tag: '#be123c' },
    emerald: { bg: '#ecfdf5', border: '#a7f3d0', fg: '#064e3b', tag: '#047857' },
  };
  const c = palettes[accent] ?? palettes.amber;
  // Light markdown: **bold** and inline `code`
  const html = String(text)
    .split(/\n\n+/).map(p => p.trim()).filter(Boolean)
    .map(p => `<p style="margin:0 0 6px;">${
      p.replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;')
       .replace(/\*\*(.+?)\*\*/g, '<strong>$1</strong>')
       .replace(/`([^`]+)`/g, '<code style="background:rgba(0,0,0,.05);padding:1px 4px;border-radius:3px;font-size:11px;">$1</code>')
    }</p>`).join('');
  return `<div style="background:${c.bg};border:1px solid ${c.border};border-left:4px solid ${c.tag};border-radius:8px;padding:12px 14px;font-size:12px;color:${c.fg};margin:12px 0 18px;">
    <div style="font-size:10px;font-weight:700;text-transform:uppercase;letter-spacing:.6px;color:${c.tag};margin-bottom:6px;">Coach's Read</div>
    ${html}
  </div>`;
}

export function renderReportHTML(report, commentary) {
  const r = report;
  const { rep, today, quarter, goals, pipelineHealth: ph, activity } = r;
  const c = commentary || {};
  const headerDate = fmt.date(today);
  const quarterTag = `Q${quarter.quarter} ${quarter.year} · Week ${quarter.weekOfQuarter} of 13 · ${fmt.pct0(quarter.elapsedPct)} elapsed`;

  // Headline status — count goals by pace
  const aheadCount = Object.values(goals).filter(g => g.status === 'ahead').length;
  const onpaceCount = Object.values(goals).filter(g => g.status === 'onpace').length;
  const behindCount = Object.values(goals).filter(g => g.status === 'behind').length;

  const topStale = ph.stale.slice(0, 15);
  const topTrial = ph.trialExpiring.slice(0, 15);
  const topNoContact = activity.noContactList.slice(0, 12);
  const topLost = activity.lostLast7.slice(0, 12);
  const topZero = activity.zeroActivityWins.slice(0, 12);

  return `<!DOCTYPE html><html><head><meta charset="UTF-8">
<title>Sales Coaching — ${escape(rep.name)} — ${headerDate}</title>
<style>
  *{margin:0;padding:0;box-sizing:border-box}
  body{font-family:-apple-system,'Segoe UI',Roboto,sans-serif;background:#f8fafc;color:#1e293b;line-height:1.5;font-size:13px}
  .container{max-width:1100px;margin:0 auto;padding:24px}
  h1{font-size:22px;font-weight:700}
  h2{font-size:16px;font-weight:700;margin:22px 0 10px;color:#0f172a}
  h3{font-size:13px;font-weight:700;margin:14px 0 6px;color:#334155;text-transform:uppercase;letter-spacing:.5px}
  .meta{color:#64748b;font-size:13px;margin-top:4px}
  .banner{background:#eef2ff;border:1px solid #c7d2fe;border-radius:8px;padding:12px 16px;font-size:13px;color:#312e81;margin:14px 0 24px}
  .banner strong{color:#1e1b4b}
  .grid5{display:grid;grid-template-columns:repeat(5,1fr);gap:10px;margin:14px 0}
  .card{background:white;border-radius:10px;padding:12px 14px;border:1px solid #e2e8f0}
  .card .lbl{font-size:11px;color:#64748b;text-transform:uppercase;letter-spacing:.5px}
  .card .num{font-size:22px;font-weight:800;margin-top:4px}
  .card .sub{font-size:11px;color:#94a3b8;margin-top:2px}
  table{width:100%;border-collapse:collapse;background:white;border-radius:8px;overflow:hidden;border:1px solid #e2e8f0;font-size:12px}
  th{background:#f1f5f9;padding:8px 12px;text-align:left;font-size:11px;font-weight:600;color:#475569;text-transform:uppercase;letter-spacing:.5px}
  td{padding:8px 12px;border-top:1px solid #f1f5f9;vertical-align:top}
  td.num{text-align:right;font-variant-numeric:tabular-nums}
  td.muted{color:#64748b;font-size:11px}
  .section{margin-bottom:24px;page-break-inside:avoid}
  .twocol{display:grid;grid-template-columns:1fr 1fr;gap:16px}
  .twocol > div{min-width:0}
  .footer{margin-top:24px;padding-top:16px;border-top:1px solid #e2e8f0;font-size:11px;color:#94a3b8;text-align:center}
  .note{font-size:12px;color:#64748b;margin-bottom:8px}
  .empty{padding:14px;color:#94a3b8;font-style:italic;font-size:12px;background:white;border:1px dashed #e2e8f0;border-radius:8px;text-align:center}
  @media print{
    body{background:white}
    .container{padding:18px;max-width:none}
    .section{page-break-inside:avoid}
    table{box-shadow:none}
  }
</style></head><body><div class="container">

<div style="display:flex;justify-content:space-between;align-items:flex-end;">
  <div>
    <h1>HiBid Sales Coaching — ${escape(rep.name)}</h1>
    <div class="meta">${quarterTag}</div>
  </div>
  <div style="text-align:right;font-size:12px;color:#94a3b8;">
    Generated ${headerDate}<br/>
    HubSpot Owner ID ${escape(rep.ownerId)}
  </div>
</div>

<div class="banner">
  <strong>This Quarter:</strong> ${aheadCount} goal${aheadCount===1?'':'s'} ahead · ${onpaceCount} on pace · ${behindCount} behind.
  Win rate (30d): <strong>${fmt.pct(ph.winRate30.rate)}</strong> (${ph.winRate30.won}W / ${ph.winRate30.lost}L) · Open New Seller pipeline: <strong>${ph.openCount}</strong> deals
  (<strong>${ph.staleCount}</strong> over hard cap).
</div>

${coachBlock(c.headlineRead, 'blue')}

<div class="section">
  <h2>Section 1 — Goal Progress (QTD)</h2>
  <table>
    <thead><tr><th>Category</th><th class="num">Actual</th><th class="num">Quarterly Target</th><th class="num">Attainment</th><th>Pace</th><th></th></tr></thead>
    <tbody>
      ${goalRow('Net New Sellers',       goals.newSellers,  null, false)}
      ${goalRow('Software MRR',          goals.softwareMRR, null, true)}
      ${goalRow('Monthly GMV Potential', goals.monthlyGMV,  null, true)}
      ${goalRow('Payments (MPV)',        goals.payments,    null, true)}
      ${goalRow('Advertising',           goals.advertising, null, true)}
    </tbody>
  </table>
  <div class="note" style="margin-top:8px">Quarter elapsed: ${fmt.pct(quarter.elapsedPct)} · Pace bands: Ahead ≥ elapsed +5pts · Behind &lt; elapsed −5pts · Otherwise On Pace.</div>
  ${coachBlock(c.section1Notes, 'amber')}
</div>

<div class="section">
  <h2>Section 2 — Pipeline Health</h2>

  <div class="twocol">
    <div>
      <h3>Win Rate Trend (New Seller pipeline)</h3>
      <table>
        <thead><tr><th>Window</th><th class="num">Won</th><th class="num">Lost</th><th class="num">Rate</th></tr></thead>
        <tbody>
          <tr><td>Trailing 30 days</td><td class="num">${ph.winRate30.won}</td><td class="num">${ph.winRate30.lost}</td><td class="num">${fmt.pct(ph.winRate30.rate)}</td></tr>
          <tr><td>Trailing 90 days</td><td class="num">${ph.winRate90.won}</td><td class="num">${ph.winRate90.lost}</td><td class="num">${fmt.pct(ph.winRate90.rate)}</td></tr>
        </tbody>
      </table>
      <div class="note" style="margin-top:6px">Trend: <strong>${TREND_LABEL[ph.winRateTrend]}</strong></div>
    </div>

    <div>
      <h3>Pipeline Coverage (New Seller)</h3>
      <table>
        <thead><tr><th>Metric</th><th class="num">Open Value</th><th class="num">Remaining</th><th class="num">Coverage</th><th>Status</th></tr></thead>
        <tbody>
          ${coverageRow('New Sellers (count)', ph.coverage.newSellers,  false)}
          ${coverageRow('Software MRR',        ph.coverage.softwareMRR, true)}
          ${coverageRow('Monthly GMV',         ph.coverage.monthlyGMV,  true)}
        </tbody>
      </table>
      <div class="note" style="margin-top:6px">Healthy ≥ 3x · Warning ≥ 2x · Low &lt; 2x</div>
    </div>
  </div>

  <h3 style="margin-top:18px">Stale Deals by Stage (New Seller pipeline · ${ph.staleCount} of ${ph.openCount} over hard cap)</h3>
  <table>
    <thead><tr><th>Stage</th><th class="num">Open</th><th class="num">Discovery (3d in / 60d out)</th><th class="num">Free Trial (30d/25d)</th><th class="num">Proposal (10d)</th><th class="num">Onboarding (7d)</th></tr></thead>
    <tbody>
      <tr><td>Count</td><td class="num">${ph.openCount}</td><td class="num">${ph.stageCounts.discovery}</td><td class="num">${ph.stageCounts.freeTrial}</td><td class="num">${ph.stageCounts.proposal}</td><td class="num">${ph.stageCounts.onboarding}</td></tr>
    </tbody>
  </table>
  ${ph.openByMotion ? `<div class="note" style="margin-top:6px">Open motion mix: <strong>${ph.openByMotion.inbound}</strong> inbound · <strong>${ph.openByMotion.outbound}</strong> outbound (prospected). Discovery deals are held to the cap for their motion.</div>` : ''}

  <h3>Top 15 oldest stale deals</h3>
  ${topStale.length === 0
    ? `<div class="empty">No stale deals — well kept!</div>`
    : `<table>
        <thead><tr><th class="num">Days</th><th>Stage</th><th class="num">Cap</th><th>Source</th><th>Flag</th><th>Deal</th></tr></thead>
        <tbody>${topStale.map(staleRow).join('')}</tbody>
      </table>
      <div class="note" style="margin-top:6px">Discovery cap is motion-dependent: <strong>3d inbound</strong> · <strong>60d outbound</strong> (prospected). Other stages share one cap.</div>`}

  <h3>Trial Expiring (Free Trial 25+ days)</h3>
  ${topTrial.length === 0
    ? `<div class="empty">No trials at risk.</div>`
    : `<table>
        <thead><tr><th class="num">Days in FT</th><th>Deal</th></tr></thead>
        <tbody>${topTrial.map(t => `<tr><td class="num">${t.daysInStage}</td><td>${escape(t.name)}</td></tr>`).join('')}</tbody>
      </table>
      ${ph.trialExpiring.length > 15 ? `<div class="note" style="margin-top:6px">…and ${ph.trialExpiring.length - 15} more.</div>` : ''}`}
  ${coachBlock(c.section2Notes, 'amber')}
</div>

<div class="section">
  <h2>Section 3 — Activity &amp; Coaching Signals</h2>

  <div class="grid5">
    <div class="card"><div class="lbl">Deals touched this week</div><div class="num">${activity.touchedThisWeek}</div><div class="sub">${fmt.pct0(activity.touchedPct)} of open ${ph.openCount}</div></div>
    <div class="card"><div class="lbl">7-day no contact</div><div class="num">${activity.noContact7}</div><div class="sub">of ${ph.openCount} open</div></div>
    <div class="card"><div class="lbl">14-day no contact</div><div class="num">${activity.noContact14}</div><div class="sub">of ${ph.openCount} open</div></div>
    <div class="card"><div class="lbl">Zero-activity wins (QTD)</div><div class="num">${activity.zeroActivityWins.length}</div><div class="sub">num_notes = 0</div></div>
    <div class="card"><div class="lbl">Deals created QTD</div><div class="num">${activity.createdQTDTotal ?? '—'}</div><div class="sub">all pipelines</div></div>
  </div>

  <h3>Longest no-contact (top 12)</h3>
  ${topNoContact.length === 0
    ? `<div class="empty">All open deals contacted recently.</div>`
    : `<table>
        <thead><tr><th>Days since</th><th>Stage</th><th>Source</th><th>Deal</th></tr></thead>
        <tbody>${topNoContact.map(n => `<tr><td>${n.daysSinceContact === null ? 'never' : n.daysSinceContact}</td><td>${escape(n.stage)}</td><td>${sourceCell(n.source, n.motion)}</td><td>${escape(n.name)}</td></tr>`).join('')}</tbody>
      </table>`}

  <h3>Zero-activity wins (QTD)</h3>
  ${topZero.length === 0
    ? `<div class="empty">No undocumented wins.</div>`
    : `<table>
        <thead><tr><th>Pipeline</th><th>Source</th><th class="num">Amount</th><th class="num">Expected Rev.</th><th>Deal</th></tr></thead>
        <tbody>${topZero.map(z => `<tr><td>${escape(z.pipeline)}</td><td>${sourceCell(z.source, null)}</td><td class="num">${fmt.usd(z.amount)}</td><td class="num">${fmt.usd(z.expectedRevenue)}</td><td>${escape(z.name)}</td></tr>`).join('')}</tbody>
      </table>`}

  <h3>Closed-lost — last 7 days (New Seller pipeline)</h3>
  ${topLost.length === 0
    ? `<div class="empty">No closed-lost in last 7 days.</div>`
    : `<table>
        <thead><tr><th>Closed</th><th class="num">Days in pipe</th><th class="num">Notes</th><th>Source</th><th>Deal</th></tr></thead>
        <tbody>${topLost.map(l => `<tr><td>${l.closedate.slice(0,10)}</td><td class="num">${l.daysInPipe ?? '?'}</td><td class="num">${l.numNotes}</td><td>${sourceCell(l.source, null)}</td><td>${escape(l.name)}</td></tr>`).join('')}</tbody>
      </table>`}
  ${coachBlock(c.section3Notes, 'amber')}
</div>

${c.recommendation ? `<div class="section"><h2>Recommended Coaching Focus</h2>${coachBlock(c.recommendation, 'emerald')}</div>` : ''}

<div class="footer">
  Source: HubSpot account 48456079 · Pulled via Claude.ai HubSpot MCP · Spec: <code>Sales Ops/coaching-weekly/README.md</code>
</div>

</div></body></html>`;
}
