// Exec rollup HTML renderer. Brand matches the per-rep coaching reports
// (slate palette, white cards, status colors).

const fmt = {
  int:   (n) => Math.round(n).toLocaleString('en-US'),
  usd:   (n) => '$' + Math.round(n).toLocaleString('en-US'),
  pct:   (n) => (n * 100).toFixed(1) + '%',
  pct0:  (n) => (n * 100).toFixed(0) + '%',
  ratio: (n) => !Number.isFinite(n) ? '∞' : n.toFixed(2) + 'x',
  date:  (d) => d.toISOString().slice(0, 10),
};

const PACE_LABEL = { ahead: 'Ahead', onpace: 'On Pace', behind: 'Behind' };
const PACE_COLOR = {
  ahead:  { bg: '#d1fae5', fg: '#065f46' },
  onpace: { bg: '#fef3c7', fg: '#78350f' },
  behind: { bg: '#fee2e2', fg: '#991b1b' },
};
const COV_LABEL = { healthy: 'Healthy', warning: 'Warning', low: 'Low' };
const COV_COLOR = {
  healthy: { bg: '#d1fae5', fg: '#065f46' },
  warning: { bg: '#fef3c7', fg: '#78350f' },
  low:     { bg: '#fee2e2', fg: '#991b1b' },
  unknown: { bg: '#f1f5f9', fg: '#475569' },
};
const TREND_LABEL = { accelerating: 'Accelerating ▲', steady: 'Steady ▶', decelerating: 'Decelerating ▼' };

function esc(s) {
  return String(s ?? '').replace(/[&<>"']/g, c => ({ '&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;' }[c]));
}

function badge(label, color) {
  return `<span style="display:inline-block;padding:3px 10px;border-radius:12px;font-size:11px;font-weight:700;color:${color.fg};background:${color.bg};">${esc(label)}</span>`;
}

function coachBlock(text, accent = 'blue') {
  if (!text) return '';
  const palettes = {
    amber:   { bg: '#fffbeb', border: '#fde68a', tag: '#b45309', fg: '#78350f' },
    blue:    { bg: '#eff6ff', border: '#bfdbfe', tag: '#1d4ed8', fg: '#1e3a8a' },
    emerald: { bg: '#ecfdf5', border: '#a7f3d0', tag: '#047857', fg: '#064e3b' },
  };
  const c = palettes[accent] ?? palettes.blue;
  const html = String(text)
    .split(/\n\n+/).map(p => p.trim()).filter(Boolean)
    .map(p => `<p style="margin:0 0 6px;">${
      p.replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;')
       .replace(/\*\*(.+?)\*\*/g, '<strong>$1</strong>')
       .replace(/`([^`]+)`/g, '<code style="background:rgba(0,0,0,.05);padding:1px 4px;border-radius:3px;font-size:11px;">$1</code>')
    }</p>`).join('');
  return `<div style="background:${c.bg};border:1px solid ${c.border};border-left:4px solid ${c.tag};border-radius:8px;padding:14px 16px;font-size:13px;color:${c.fg};margin:12px 0 20px;">
    <div style="font-size:10px;font-weight:700;text-transform:uppercase;letter-spacing:.6px;color:${c.tag};margin-bottom:8px;">Pulse Read</div>
    ${html}
  </div>`;
}

function goalCard(label, g, isUSD) {
  const v = isUSD ? fmt.usd(g.actual) : fmt.int(g.actual);
  const t = isUSD ? fmt.usd(g.target) : fmt.int(g.target);
  return `<div class="card">
    <div class="lbl">${esc(label)}</div>
    <div class="num">${v}</div>
    <div class="sub">of ${t} · <strong>${fmt.pct(g.attainmentPct)}</strong> attained</div>
    <div style="margin-top:6px;">${badge(PACE_LABEL[g.status], PACE_COLOR[g.status])}</div>
    <div class="sub" style="margin-top:6px;">${g.repsAhead}↑ · ${g.repsOnPace}→ · ${g.repsBehind}↓ reps</div>
  </div>`;
}

function coverageRow(label, c, isUSD) {
  const ov = isUSD ? fmt.usd(c.openValue) : fmt.int(c.openValue);
  const rv = isUSD ? fmt.usd(c.remaining) : fmt.int(c.remaining);
  const cov = COV_COLOR[c.status] ?? COV_COLOR.unknown;
  return `<tr>
    <td>${esc(label)}</td>
    <td class="num">${ov}</td>
    <td class="num">${rv}</td>
    <td class="num">${fmt.ratio(c.ratio)}</td>
    <td>${badge(COV_LABEL[c.status] ?? '—', cov)}</td>
  </tr>`;
}

function repLine(rep, prefix = '') {
  return prefix + esc(rep);
}

const PRETTY_CAT = {
  newSellers: 'New Sellers', softwareMRR: 'Software MRR',
  monthlyGMV: 'Monthly GMV', payments: 'Payments', advertising: 'Advertising',
};

export function renderExecHTML({ today, quarter, rollup, commentary }) {
  const c = commentary || {};
  const team = rollup.team;
  const ex = rollup.exceptions;
  const headerDate = fmt.date(today);
  const quarterTag = `Q${quarter.quarter} ${quarter.year} · Week ${quarter.weekOfQuarter} of 13 · ${fmt.pct0(quarter.elapsedPct)} elapsed`;

  const aheadCount = Object.values(team.goals).filter(g => g.status === 'ahead').length;
  const onpaceCount = Object.values(team.goals).filter(g => g.status === 'onpace').length;
  const behindCount = Object.values(team.goals).filter(g => g.status === 'behind').length;

  const exceptionCount =
    ex.atRisk.length + ex.decelerating.length + ex.noCoverage.length + ex.stalePileup.length;

  return `<!DOCTYPE html><html><head><meta charset="UTF-8">
<title>HiBid Sales Exec Pulse — ${headerDate}</title>
<style>
  *{margin:0;padding:0;box-sizing:border-box}
  body{font-family:-apple-system,'Segoe UI',Roboto,sans-serif;background:#f8fafc;color:#1e293b;line-height:1.5;font-size:13px}
  .container{max-width:1100px;margin:0 auto;padding:24px}
  h1{font-size:24px;font-weight:700}
  h2{font-size:16px;font-weight:700;margin:22px 0 10px;color:#0f172a}
  h3{font-size:13px;font-weight:700;margin:14px 0 6px;color:#334155;text-transform:uppercase;letter-spacing:.5px}
  .meta{color:#64748b;font-size:13px;margin-top:4px}
  .banner{background:#1e293b;color:white;border-radius:10px;padding:14px 18px;font-size:14px;margin:14px 0 22px;display:flex;justify-content:space-between;align-items:center;gap:16px;flex-wrap:wrap}
  .banner strong{color:#fbbf24}
  .grid5{display:grid;grid-template-columns:repeat(5,1fr);gap:10px;margin:14px 0}
  .grid3{display:grid;grid-template-columns:repeat(3,1fr);gap:10px;margin:14px 0}
  .card{background:white;border-radius:10px;padding:12px 14px;border:1px solid #e2e8f0}
  .card .lbl{font-size:11px;color:#64748b;text-transform:uppercase;letter-spacing:.5px}
  .card .num{font-size:24px;font-weight:800;margin-top:4px}
  .card .sub{font-size:11px;color:#64748b;margin-top:2px}
  table{width:100%;border-collapse:collapse;background:white;border-radius:8px;overflow:hidden;border:1px solid #e2e8f0;font-size:12px}
  th{background:#f1f5f9;padding:8px 12px;text-align:left;font-size:11px;font-weight:600;color:#475569;text-transform:uppercase;letter-spacing:.5px}
  td{padding:8px 12px;border-top:1px solid #f1f5f9;vertical-align:top}
  td.num{text-align:right;font-variant-numeric:tabular-nums}
  td.muted{color:#64748b;font-size:11px}
  .section{margin-bottom:24px;page-break-inside:avoid}
  .footer{margin-top:24px;padding-top:16px;border-top:1px solid #e2e8f0;font-size:11px;color:#94a3b8;text-align:center}
  .empty{padding:14px;color:#94a3b8;font-style:italic;font-size:12px;background:white;border:1px dashed #e2e8f0;border-radius:8px;text-align:center}
  .exc-card{background:white;border:1px solid #e2e8f0;border-left:4px solid #dc2626;border-radius:8px;padding:12px 14px;margin-bottom:10px}
  .exc-card .exc-h{font-size:11px;font-weight:700;color:#dc2626;text-transform:uppercase;letter-spacing:.5px}
  .exc-card .exc-body{font-size:13px;color:#1e293b;margin-top:4px}
  @media print{
    body{background:white}
    .container{padding:18px;max-width:none}
    .section{page-break-inside:avoid}
  }
</style></head><body><div class="container">

<div style="display:flex;justify-content:space-between;align-items:flex-end;">
  <div>
    <h1>HiBid Sales Exec Pulse</h1>
    <div class="meta">${quarterTag} · ${team.repCount} AE/Sr AE reps</div>
  </div>
  <div style="text-align:right;font-size:12px;color:#94a3b8;">Generated ${headerDate}</div>
</div>

<div class="banner">
  <div>
    <div style="font-size:11px;opacity:.8;text-transform:uppercase;letter-spacing:.6px;">This Quarter</div>
    <div style="margin-top:4px;"><strong>${aheadCount}</strong> categories ahead · <strong>${onpaceCount}</strong> on pace · <strong>${behindCount}</strong> behind</div>
  </div>
  <div>
    <div style="font-size:11px;opacity:.8;text-transform:uppercase;letter-spacing:.6px;">Team Win Rate</div>
    <div style="margin-top:4px;"><strong>${fmt.pct(team.pipelineHealth.winRate30.rate)}</strong> 30d &nbsp;·&nbsp; <strong>${fmt.pct(team.pipelineHealth.winRate90.rate)}</strong> 90d &nbsp;·&nbsp; ${TREND_LABEL[team.pipelineHealth.winRateTrend]}</div>
  </div>
  <div>
    <div style="font-size:11px;opacity:.8;text-transform:uppercase;letter-spacing:.6px;">Open / Stale</div>
    <div style="margin-top:4px;"><strong>${team.pipelineHealth.openCount}</strong> open · <strong>${team.pipelineHealth.staleCount}</strong> stale (${fmt.pct0(team.pipelineHealth.stalePct)})</div>
  </div>
  <div>
    <div style="font-size:11px;opacity:.8;text-transform:uppercase;letter-spacing:.6px;">Exceptions</div>
    <div style="margin-top:4px;"><strong style="color:${exceptionCount > 0 ? '#fca5a5' : '#86efac'};">${exceptionCount}</strong> flagged below</div>
  </div>
</div>

${coachBlock(c.headlineRead, 'blue')}

<div class="section">
  <h2>Are we going to hit Q2?</h2>
  <div class="grid5">
    ${goalCard('New Sellers',       team.goals.newSellers,  false)}
    ${goalCard('Software MRR',      team.goals.softwareMRR, true)}
    ${goalCard('Monthly GMV',       team.goals.monthlyGMV,  true)}
    ${goalCard('Payments MPV',      team.goals.payments,    true)}
    ${goalCard('Advertising',       team.goals.advertising, true)}
  </div>
  <div class="meta">Quarter elapsed: ${fmt.pct(team.goals.newSellers.elapsedPct)} · Pace bands: Ahead ≥ elapsed +5pts · Behind &lt; elapsed −5pts.</div>
  ${coachBlock(c.attainmentNotes, 'amber')}
</div>

<div class="section">
  <h2>Where is the risk?</h2>
  <h3>Pipeline Coverage (New Seller pipeline · team-wide)</h3>
  <table>
    <thead><tr><th>Metric</th><th class="num">Team Open</th><th class="num">Remaining Quota</th><th class="num">Coverage</th><th>Status</th></tr></thead>
    <tbody>
      ${coverageRow('New Sellers (count)', team.pipelineHealth.coverage.newSellers,  false)}
      ${coverageRow('Software MRR',        team.pipelineHealth.coverage.softwareMRR, true)}
      ${coverageRow('Monthly GMV',         team.pipelineHealth.coverage.monthlyGMV,  true)}
    </tbody>
  </table>
  <div class="meta">Healthy ≥ 3x · Warning ≥ 2x · Low &lt; 2x · Note: coverage that includes large stale-deal counts can overstate true capacity.</div>
  ${coachBlock(c.riskNotes, 'amber')}
</div>

<div class="section">
  <h2>Is the team accelerating or decelerating?</h2>
  <div class="grid3">
    <div class="card">
      <div class="lbl">Win Rate · Trailing 30d</div>
      <div class="num">${fmt.pct(team.pipelineHealth.winRate30.rate)}</div>
      <div class="sub">${team.pipelineHealth.winRate30.won}W / ${team.pipelineHealth.winRate30.lost}L</div>
    </div>
    <div class="card">
      <div class="lbl">Win Rate · Trailing 90d</div>
      <div class="num">${fmt.pct(team.pipelineHealth.winRate90.rate)}</div>
      <div class="sub">${team.pipelineHealth.winRate90.won}W / ${team.pipelineHealth.winRate90.lost}L</div>
    </div>
    <div class="card">
      <div class="lbl">Trend</div>
      <div class="num" style="font-size:18px;">${TREND_LABEL[team.pipelineHealth.winRateTrend]}</div>
      <div class="sub">Δ ${((team.pipelineHealth.winRate30.rate - team.pipelineHealth.winRate90.rate) * 100).toFixed(1)} pts</div>
    </div>
  </div>
  ${coachBlock(c.trendNotes, 'amber')}
</div>

<div class="section">
  <h2>Exceptions — reps worth your attention</h2>

  <h3>At-risk · behind on 3 or more goals</h3>
  ${ex.atRisk.length === 0
    ? `<div class="empty">No rep is behind on 3+ categories. Team is balanced.</div>`
    : ex.atRisk.map(x => `<div class="exc-card">
        <div class="exc-h">AT RISK · behind on ${x.behindCount} of 5 goals</div>
        <div class="exc-body"><strong>${esc(x.rep)}</strong> &nbsp;<span class="muted" style="color:#64748b;font-size:11px;">behind: ${x.behindCategories.map(k => PRETTY_CAT[k] || k).join(', ')}</span></div>
      </div>`).join('')}

  <h3>Decelerating · 30d win rate dropped 10+ pts vs 90d</h3>
  ${ex.decelerating.length === 0
    ? `<div class="empty">No significant deceleration after the 5/8 cleanup adjustment.</div>`
    : ex.decelerating.map(x => `<div class="exc-card">
        <div class="exc-h">DECELERATING · Δ ${(x.delta * 100).toFixed(1)} pts</div>
        <div class="exc-body"><strong>${esc(x.rep)}</strong> · 30d ${fmt.pct(x.rate30)} (${x.closedCount30} closed) vs 90d ${fmt.pct(x.rate90)}</div>
      </div>`).join('')}

  <h3>No real coverage · New Sellers coverage &lt; 1x remaining quota</h3>
  ${ex.noCoverage.length === 0
    ? `<div class="empty">All reps have at least 1x pipeline coverage on New Sellers.</div>`
    : ex.noCoverage.map(x => `<div class="exc-card">
        <div class="exc-h">NO COVERAGE · ${fmt.ratio(x.ratio)} on New Sellers</div>
        <div class="exc-body"><strong>${esc(x.rep)}</strong> · ${x.openValue} open · ${x.remaining} deals still needed to hit target</div>
      </div>`).join('')}

  <h3>Stale pileup · more than 75% of open deals over hard cap</h3>
  ${ex.stalePileup.length === 0
    ? `<div class="empty">No rep has a severe stale-deal pileup right now.</div>`
    : ex.stalePileup.map(x => `<div class="exc-card">
        <div class="exc-h">STALE PILEUP · ${fmt.pct0(x.stalePct)} of open deals over cap</div>
        <div class="exc-body"><strong>${esc(x.rep)}</strong> · ${x.staleCount} stale of ${x.openCount} open</div>
      </div>`).join('')}

  ${coachBlock(c.exceptionsNotes, 'amber')}
</div>

<div class="section">
  <h2>Rep Leaderboard</h2>
  <table>
    <thead><tr>
      <th>Rep</th>
      <th class="num">New Sellers</th>
      <th class="num">Payments</th>
      <th class="num">Ads</th>
      <th class="num">30d Win Rate</th>
      <th class="num">Open / Stale</th>
      <th class="num">Behind</th>
    </tr></thead>
    <tbody>
      ${rollup.perRepSnapshot
        .slice()
        .sort((a, b) => b.newSellersPct - a.newSellersPct)
        .map(r => `<tr>
          <td>${esc(r.name)}</td>
          <td class="num">${r.newSellersActual} <span class="muted">(${fmt.pct(r.newSellersPct)})</span></td>
          <td class="num">${fmt.usd(r.paymentsActual)} <span class="muted">(${fmt.pct(r.paymentsPct)})</span></td>
          <td class="num">${fmt.usd(r.advertisingActual)} <span class="muted">(${fmt.pct(r.advertisingPct)})</span></td>
          <td class="num">${fmt.pct(r.winRate30)} <span class="muted">(${r.closed30})</span></td>
          <td class="num">${r.openCount} / ${r.staleCount}</td>
          <td class="num">${r.behindCount}/5</td>
        </tr>`).join('')}
    </tbody>
  </table>
</div>

${c.recommendation ? `<div class="section"><h2>Recommended Focus This Week</h2>${coachBlock(c.recommendation, 'emerald')}</div>` : ''}

<div class="footer">
  Source: HubSpot account 48456079 · Aggregated from 8 per-rep coaching reports · Spec: <code>Sales Ops/coaching-weekly/README.md</code>
</div>

</div></body></html>`;
}
