/**
 * Pull last completed Sun–Sat Intercom support performance and stamp
 * pipeline-tracker ELT tiles (Support Answer %, Customer Sentiment).
 *
 *   node pull.mjs
 *   node pull.mjs --as-of 2026-08-25
 *   node pull.mjs --dry-run
 */
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import { intercomToken, loadEnv } from './lib/env.mjs';
import {
  createdAtQuery,
  listCalls,
  ratingRepliedQuery,
  searchConversations,
} from './lib/intercom.mjs';
import { summarizeCalls, summarizeChannels, summarizeRatings, tileValues } from './lib/metrics.mjs';
import { lastCompleteWeek } from './lib/week.mjs';

const ROOT = path.dirname(fileURLToPath(import.meta.url));
const OUTPUT_DIR = path.join(ROOT, 'data', 'output');
const TRACKER_OVERRIDES = path.resolve(
  ROOT,
  '..',
  '..',
  'Executive Agent',
  'pipeline-tracker',
  'data',
  'elt-overrides.json',
);

function argValue(flag) {
  const i = process.argv.indexOf(flag);
  return i >= 0 ? process.argv[i + 1] : null;
}

function parseAsOf(raw) {
  if (!raw) return new Date();
  const m = String(raw).match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (!m) throw new Error(`Invalid --as-of ${raw} (use YYYY-MM-DD)`);
  return new Date(Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3]), 17, 0, 0));
}

function writeJson(filePath, value) {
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

function renderHtml(report) {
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

async function main() {
  loadEnv();
  const asOf = parseAsOf(argValue('--as-of'));
  const dryRun = process.argv.includes('--dry-run');
  const week = lastCompleteWeek(asOf);
  const token = intercomToken();
  if (!token) {
    const err = {
      ok: false,
      error: 'Missing INTERCOM_ACCESS_TOKEN',
      hint: 'Add it to Support Ops/support-performance/.env or Support Ops/purchase-concerns/.env (same token as the enforcement report).',
      week,
    };
    console.error(JSON.stringify(err, null, 2));
    process.exit(2);
  }

  const [callsRaw, createdConvs, ratedConvs] = await Promise.all([
    listCalls(token),
    searchConversations(token, createdAtQuery(week.startUnix, week.endExclusiveUnix)),
    searchConversations(token, ratingRepliedQuery(week.startUnix, week.endExclusiveUnix)),
  ]);

  const calls = summarizeCalls(callsRaw, week);
  const ratings = summarizeRatings(ratedConvs);
  const channels = summarizeChannels(createdConvs, week);
  const tiles = tileValues({ calls, ratings });
  const pulledAt = new Date().toISOString();
  const report = {
    ok: true,
    pulledAt,
    week: {
      start: week.start,
      end: week.end,
      reportSunday: week.reportSunday,
      startUnix: week.startUnix,
      endExclusiveUnix: week.endExclusiveUnix,
    },
    calls,
    ratings,
    channels,
    tiles,
    counts: {
      callsFetched: callsRaw.length,
      conversationsCreated: createdConvs.length,
      conversationsRated: ratedConvs.length,
    },
  };

  if (!dryRun) {
    fs.mkdirSync(OUTPUT_DIR, { recursive: true });
    writeJson(path.join(OUTPUT_DIR, 'latest.json'), report);
    writeJson(path.join(OUTPUT_DIR, `${week.reportSunday}.json`), report);
    fs.writeFileSync(path.join(OUTPUT_DIR, `${week.reportSunday}.html`), renderHtml(report), 'utf8');
    applyEltOverrides(TRACKER_OVERRIDES, tiles, {
      start: week.start,
      end: week.end,
      pulledAt,
    });
  }

  console.log(JSON.stringify(report, null, 2));
}

const isMain = process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);
if (isMain) {
  main().catch((err) => {
    console.error(JSON.stringify({ ok: false, error: String(err?.message || err) }, null, 2));
    process.exit(1);
  });
}
