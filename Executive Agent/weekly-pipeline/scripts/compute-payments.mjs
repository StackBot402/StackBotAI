#!/usr/bin/env node
/**
 * One-shot helper: given a HubSpot search response (`results` array of
 * Global Payments Closed-Won deals with closedate + estimated_monthly_credit_card_volume),
 * compute and emit writes for:
 *   - 1a Row 10 — cumulative $ARR by quarter-week (raw $)
 *   - 1b Row 8 — monthly $k ARR via Thursday-anchor bucketing (only active-quarter months)
 *
 * 1c Pipeline Created requires a separate query (createdate-based) — see compute-payments-1c.mjs (TODO).
 *
 * Usage:
 *   node compute-payments.mjs --deals deals.json
 *   node compute-payments.mjs --deals deals.json --emit-writes writes.json
 */
import fs from 'fs';
import path from 'path';
import { fileURLToPath, pathToFileURL } from 'url';
import { bucketQuarterWeeksToMonths, cumulativeToDeltas } from './lib/month-bucketing.mjs';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const PIPELINE_ROOT = path.resolve(__dirname, '..');
const EXCELJS = path.resolve(__dirname, '..', '..', 'revenue', 'scripts', 'node_modules', 'exceljs', 'excel.js');
const ExcelJS = (await import(pathToFileURL(EXCELJS).href)).default;

const ARR_FACTOR = 12 * 0.0085;
const MONTH_COLS = ['D','E','F','G','H','I','J','K','L','M','N','O']; // Jan..Dec on Xb tabs

function parseArgs() {
  const argv = process.argv.slice(2);
  const out = { deals: null, emit: null };
  for (let i = 0; i < argv.length; i++) {
    if (argv[i] === '--deals' && argv[i + 1]) { out.deals = argv[++i]; }
    else if (argv[i] === '--emit-writes' && argv[i + 1]) { out.emit = argv[++i]; }
  }
  if (!out.deals) { console.error('Usage: compute-payments.mjs --deals <json> [--emit-writes <out.json>]'); process.exit(1); }
  return out;
}

function findLiveWorkbook() {
  const files = fs.readdirSync(PIPELINE_ROOT)
    .filter((f) => /^\d{4}Q[1-4][_\- ].*\.xlsx$/i.test(f) && !f.toLowerCase().includes('backup'));
  files.sort();
  return path.join(PIPELINE_ROOT, files[files.length - 1]);
}

const opts = parseArgs();
const raw = JSON.parse(fs.readFileSync(opts.deals, 'utf8'));
const deals = Array.isArray(raw) ? raw : (raw.results || []);

const wb = new ExcelJS.Workbook();
await wb.xlsx.readFile(findLiveWorkbook());
const ws = wb.getWorksheet('1a. Payments Pipeline');
const q1Anchor = ws.getCell('D8').value;
const q1Sunday = new Date(q1Anchor.getFullYear(), q1Anchor.getMonth(), q1Anchor.getDate());

// Build 13 quarter-week Sat-end timestamps (end of day)
const weekEnds = [];
for (let w = 0; w < 13; w++) {
  const sat = new Date(q1Sunday); sat.setDate(sat.getDate() + w * 7 + 6); sat.setHours(23, 59, 59, 999);
  weekEnds.push(sat);
}

const cum = new Array(13).fill(0);
for (const d of deals) {
  const props = d.properties || d;
  const close = new Date(props.closedate);
  const mpv = Number(props.estimated_monthly_credit_card_volume || 0);
  const arr = mpv * ARR_FACTOR;
  for (let w = 0; w < 13; w++) {
    if (close <= weekEnds[w]) cum[w] += arr;
  }
}

const cols = ['D','E','F','G','H','I','J','K','L','M','N','O','P'];
console.log(`Q1 Sunday: ${q1Sunday.toDateString()}`);
console.log(`Deals in input: ${deals.length}`);
console.log('');
console.log('Week | Sat end       | Computed ARR  | Workbook 1a R10 | Delta');
console.log('-----+---------------+---------------+-----------------+----------');
for (let w = 0; w < 13; w++) {
  const computed = Math.round(cum[w]);
  const cellVal = ws.getCell(`${cols[w]}10`).value;
  const wbVal = cellVal == null ? null : (typeof cellVal === 'object' && 'result' in cellVal ? cellVal.result : Number(cellVal));
  const delta = wbVal == null ? null : computed - wbVal;
  const dispWb = wbVal == null ? '(empty)'.padStart(15) : String(wbVal).padStart(15);
  const dispDelta = delta == null ? '' : (delta === 0 ? '✓' : (delta > 0 ? `+${delta}` : String(delta)));
  console.log(` ${String(w + 1).padStart(3)} | ${weekEnds[w].toDateString().slice(4)} | ${String(computed).padStart(13)} | ${dispWb} | ${dispDelta}`);
}

// ---- 1b Row 8: monthly $k ARR via Thursday-anchor bucketing (active quarter only) ----
// Truncate cum to only filled weeks (those with Sat-end ≤ today)
const now = new Date();
const filledWeeks = weekEnds.findIndex((d) => d > now);
const lastWeek = filledWeeks === -1 ? 13 : filledWeeks;
const cumFilled = cum.slice(0, lastWeek);
const deltas = cumulativeToDeltas(cumFilled);
const monthBuckets = bucketQuarterWeeksToMonths(q1Sunday).slice(0, lastWeek);
const monthlyTotals = new Map(); // "YYYY-MM" → $ARR
for (let w = 0; w < lastWeek; w++) {
  if (deltas[w] == null) continue;
  const { year, monthIndex } = monthBuckets[w];
  const key = `${year}-${String(monthIndex + 1).padStart(2, '0')}`;
  monthlyTotals.set(key, (monthlyTotals.get(key) || 0) + deltas[w]);
}

const ws1b = wb.getWorksheet('1b. Payments YTD');
console.log('\n1b Row 8 (monthly $k ARR, active-quarter months only):');
console.log('Month     | Computed $k | Workbook 1b R8 | Delta');
console.log('----------+-------------+----------------+--------');
for (const [key, arr] of monthlyTotals) {
  const [, monthStr] = key.split('-');
  const monthIdx = parseInt(monthStr, 10) - 1;
  const col = MONTH_COLS[monthIdx];
  const k = Number((arr / 1000).toFixed(1));
  const cellVal = ws1b.getCell(`${col}8`).value;
  const wbVal = cellVal == null ? null : (typeof cellVal === 'object' && 'result' in cellVal ? cellVal.result : Number(cellVal));
  const delta = wbVal == null ? null : Number((k - wbVal).toFixed(1));
  const dispWb = wbVal == null ? '(empty)'.padStart(14) : String(wbVal).padStart(14);
  const dispDelta = delta == null ? '' : (delta === 0 ? '✓' : (delta > 0 ? `+${delta}` : String(delta)));
  console.log(` ${key}  | ${String(k).padStart(11)} | ${dispWb} | ${dispDelta}`);
}

if (opts.emit) {
  const writes = { '1a. Payments Pipeline': {}, '1b. Payments YTD': {} };
  for (let w = 0; w < lastWeek; w++) {
    writes['1a. Payments Pipeline'][`${cols[w]}10`] = Math.round(cum[w]);
  }
  for (const [key, arr] of monthlyTotals) {
    const monthIdx = parseInt(key.split('-')[1], 10) - 1;
    writes['1b. Payments YTD'][`${MONTH_COLS[monthIdx]}8`] = Number((arr / 1000).toFixed(1));
  }
  fs.writeFileSync(opts.emit, JSON.stringify(writes, null, 2));
  console.log(`\nWrote ${opts.emit}`);
}
