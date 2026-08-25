import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import { tileValues } from './metrics.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
export const OUTPUT_DIR = path.join(ROOT, 'data', 'output');
export const TRACKER_OVERRIDES = path.resolve(
  ROOT,
  '..',
  '..',
  'Executive Agent',
  'pipeline-tracker',
  'data',
  'elt-overrides.json',
);

export function writeJson(filePath, value) {
  fs.mkdirSync(path.dirname(filePath), { recursive: true });
  fs.writeFileSync(filePath, `${JSON.stringify(value, null, 2)}\n`, 'utf8');
}

export function applyEltOverrides(overridesPath, tiles, meta) {
  let existing = {};
  if (fs.existsSync(overridesPath)) {
    try {
      existing = JSON.parse(fs.readFileSync(overridesPath, 'utf8').replace(/^\uFEFF/, ''));
    } catch {
      existing = {};
    }
  }
  const next = {
    ...existing,
    _comment:
      existing._comment ||
      'Sunday Intercom pull writes supportAnswerPct and customerSentiment. Override by hand only if Intercom is down.',
    supportAnswerPct: tiles.supportAnswerPct,
    customerSentiment: tiles.customerSentiment,
    supportWeekStart: meta.start,
    supportWeekEnd: meta.end,
    supportPulledAt: meta.pulledAt,
  };
  writeJson(overridesPath, next);
  return next;
}

export function renderHtml(report) {
  const { week, calls, ratings, channels, tiles } = report;
  const row = (label, value) =>
    `<tr><th>${label}</th><td>${value == null || value === '' ? '—' : value}</td></tr>`;
  const pct = (n) => (n == null ? '—' : `${Math.round(n * 100)}%`);
  return `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="utf-8"/>
  <title>Support Performance ${week.start}–${week.end}</title>
  <style>
    body { font-family: "IBM Plex Sans", Helvetica, Arial, sans-serif; color: #1a202c; background: #f4f5f7; margin: 0; }
    header { background: #fff; border-bottom: 1px solid #e2e8f0; padding: 22px 32px; }
    h1 { margin: 0 0 4px; font-size: 20px; color: #1B365D; }
    .sub { color: #4a5568; font-size: 13px; }
    main { padding: 24px 32px 48px; }
    .kpis { display: grid; grid-template-columns: repeat(auto-fit, minmax(180px, 1fr)); gap: 12px; margin-bottom: 20px; }
    .kpi { background: #fff; border: 1px solid #e2e8f0; padding: 12px 14px; }
    .kpi-label { font-size: 11px; text-transform: uppercase; letter-spacing: .06em; color: #718096; }
    .kpi-value { font-size: 22px; font-weight: 600; margin-top: 4px; color: #1B365D; }
    .card { background: #fff; border: 1px solid #e2e8f0; padding: 18px 16px; }
    table { border-collapse: collapse; width: 100%; font-size: 13px; }
    th { text-align: left; color: #4a5568; font-weight: 500; padding: 8px 0; width: 280px; }
    td { text-align: right; font-variant-numeric: tabular-nums; padding: 8px 0; }
    tr { border-bottom: 1px solid #edf2f7; }
  </style>
</head>
<body>
  <header>
    <h1>Support Performance</h1>
    <div class="sub">Sun–Sat ${week.start} – ${week.end} · America/Chicago · Intercom calls + CSAT</div>
  </header>
  <main>
    <div class="kpis">
      <div class="kpi"><div class="kpi-label">Support Answer %</div><div class="kpi-value">${tiles.supportAnswerPct || '—'}</div></div>
      <div class="kpi"><div class="kpi-label">Customer Sentiment</div><div class="kpi-value">${tiles.customerSentiment || '—'}</div></div>
      <div class="kpi"><div class="kpi-label">Inbound calls</div><div class="kpi-value">${calls.inbound}</div></div>
      <div class="kpi"><div class="kpi-label">CSAT ratings</div><div class="kpi-value">${ratings.count}</div></div>
    </div>
    <div class="card">
      <table>
        ${row('Inbound answered', calls.answered)}
        ${row('Inbound missed', calls.missed)}
        ${row('Outbound calls', calls.outbound)}
        ${row('CSAT (4–5 / rated)', pct(ratings.csat))}
        ${row('Average rating', ratings.avg == null ? '—' : ratings.avg.toFixed(2))}
        ${row('New conversations — phone', channels.phone)}
        ${row('New conversations — chat', channels.chat)}
        ${row('New conversations — email', channels.email)}
        ${row('New conversations — other', channels.other)}
      </table>
    </div>
  </main>
</body>
</html>
`;
}

export function persistReport(report, { overridesPath = TRACKER_OVERRIDES } = {}) {
  const tiles = report.tiles || tileValues(report);
  const full = { ...report, tiles, ok: true };
  const sunday = full.week.reportSunday;
  fs.mkdirSync(OUTPUT_DIR, { recursive: true });
  writeJson(path.join(OUTPUT_DIR, 'latest.json'), full);
  writeJson(path.join(OUTPUT_DIR, `${sunday}.json`), full);
  fs.writeFileSync(path.join(OUTPUT_DIR, `${sunday}.html`), renderHtml(full), 'utf8');
  applyEltOverrides(overridesPath, tiles, {
    start: full.week.start,
    end: full.week.end,
    pulledAt: full.pulledAt,
  });
  return full;
}
