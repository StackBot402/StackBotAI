#!/usr/bin/env node
/**
 * Weekly sync for the investor pipeline workbook.
 *
 * Reads:
 *   - HubSpot Global Payments / New Seller / Restarts pipelines (via Private App token)
 *   - Executive Agent/revenue/spreadsheets/weekly-comparisons.xlsx (for Ads)
 *
 * Writes (formula-preserving) to:
 *   - 1a, 2a, 3a — Closed Won cumulative + open-pipeline-by-stage snapshot
 *   - 4a — Featured + Fixed Ad weekly $k
 *   - 1b, 2b, 3b, 4b — monthly buckets derived from Xa (Wednesday-anchor)
 *   - Summary — QTD + current-week pipeline values
 *
 * Usage:
 *   npm run sync                       # write changes for the just-ended week
 *   node sync-pipeline.mjs --dry-run   # show what would change, don't save
 *   node sync-pipeline.mjs --week 5    # force quarter-week index (0=W1, 5=W6)
 *   node sync-pipeline.mjs --date 2026-05-17  # treat this date as "today"
 */
import 'dotenv/config';
import path from 'path';
import fs from 'fs';
import { fileURLToPath } from 'url';

import { weekSundayOnOrBefore } from './lib/week-number.mjs';
import { loadWorkbook, saveWorkbook, readValue, formatChanges } from './lib/workbook.mjs';
import { syncPayments } from './lib/sync-payments.mjs';
import { syncSoftwareAndCustomers } from './lib/sync-software-customers.mjs';
import { syncAds } from './lib/sync-ads.mjs';
import { syncMonthly } from './lib/sync-monthly.mjs';
import { syncSummary } from './lib/sync-summary.mjs';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const PIPELINE_ROOT = path.resolve(__dirname, '..');
const MAPPING_PATH = path.join(PIPELINE_ROOT, 'hubspot-mapping.json');

function parseArgs() {
  const args = process.argv.slice(2);
  const out = { dryRun: false, week: null, date: null, file: null, skip: new Set() };
  for (let i = 0; i < args.length; i++) {
    if (args[i] === '--dry-run') out.dryRun = true;
    else if (args[i] === '--week' && args[i + 1]) { out.week = parseInt(args[++i], 10); }
    else if (args[i] === '--date' && args[i + 1]) { out.date = new Date(args[++i] + 'T12:00:00'); }
    else if (args[i] === '--file' && args[i + 1]) { out.file = args[++i]; }
    else if (args[i] === '--skip' && args[i + 1]) { args[++i].split(',').forEach((s) => out.skip.add(s.trim())); }
  }
  return out;
}

function findLiveWorkbook(override) {
  if (override) return path.join(PIPELINE_ROOT, override);
  const files = fs.readdirSync(PIPELINE_ROOT)
    .filter((f) => /^\d{4}Q[1-4][_\- ].*\.xlsx$/i.test(f) && !f.toLowerCase().includes('backup'));
  if (!files.length) throw new Error(`No live workbook found in ${PIPELINE_ROOT}`);
  files.sort();
  return path.join(PIPELINE_ROOT, files[files.length - 1]);
}

function diffDaysLocal(a, b) {
  const ua = Date.UTC(a.getFullYear(), a.getMonth(), a.getDate());
  const ub = Date.UTC(b.getFullYear(), b.getMonth(), b.getDate());
  return Math.round((ua - ub) / 86400000);
}

function buildWeeks(q1Sunday) {
  const out = [];
  for (let w = 0; w < 13; w++) {
    const weekSunday = new Date(q1Sunday);
    weekSunday.setDate(weekSunday.getDate() + w * 7);
    const weekSaturday = new Date(weekSunday);
    weekSaturday.setDate(weekSaturday.getDate() + 6);
    const weekSaturdayEnd = new Date(weekSaturday);
    weekSaturdayEnd.setHours(23, 59, 59, 999);
    out.push({ weekIndex: w, weekSunday, weekSaturday, weekSaturdayEnd });
  }
  return out;
}

async function main() {
  const opts = parseArgs();
  const filePath = findLiveWorkbook(opts.file);
  const fileName = path.basename(filePath);

  const token = process.env.HUBSPOT_ACCESS_TOKEN?.trim();
  if (!token) {
    console.error('Missing HUBSPOT_ACCESS_TOKEN.');
    console.error('Create a HubSpot Private App with scopes: crm.objects.deals.read, crm.schemas.deals.read');
    console.error(`Copy .env.example to .env in ${__dirname} and set the token.`);
    process.exit(1);
  }

  const mapping = JSON.parse(fs.readFileSync(MAPPING_PATH, 'utf8'));

  console.log(`Workbook: ${fileName}`);
  console.log(`Mode:     ${opts.dryRun ? 'DRY RUN (no file write)' : 'LIVE WRITE'}`);

  const wb = await loadWorkbook(filePath);

  // Q1 Sunday = 1a D8. The user enters this at quarter start.
  const ws1a = wb.getWorksheet('1a. Payments Pipeline');
  const q1SundayRaw = readValue(ws1a.getCell('D8'));
  if (!(q1SundayRaw instanceof Date)) {
    throw new Error(`1a D8 must be a date (quarter Week 1 Sunday). Got: ${q1SundayRaw}`);
  }
  const q1Sunday = new Date(q1SundayRaw.getFullYear(), q1SundayRaw.getMonth(), q1SundayRaw.getDate());
  const weeks = buildWeeks(q1Sunday);

  // Resolve current week index: just-ended week relative to "today"
  let currentWeekIndex;
  if (opts.week != null) {
    currentWeekIndex = opts.week;
  } else {
    const today = opts.date || new Date();
    const todaySunday = weekSundayOnOrBefore(today);
    // The just-ended week's Sunday = todaySunday - 7 days
    const justEndedSunday = new Date(todaySunday);
    justEndedSunday.setDate(justEndedSunday.getDate() - 7);
    const idx = diffDaysLocal(justEndedSunday, q1Sunday) / 7;
    currentWeekIndex = Math.max(0, Math.min(12, idx));
    if (!Number.isInteger(currentWeekIndex)) {
      console.warn(`Computed week index ${idx} is fractional — rounding to ${Math.floor(idx)}`);
      currentWeekIndex = Math.floor(idx);
    }
  }
  console.log(`Q1 Sunday: ${q1Sunday.toLocaleDateString()}`);
  console.log(`Current quarter-week index: ${currentWeekIndex} (Week ${currentWeekIndex + 1})`);
  console.log(`Just-ended week: ${weeks[currentWeekIndex].weekSunday.toLocaleDateString()} – ${weeks[currentWeekIndex].weekSaturday.toLocaleDateString()}\n`);

  const ctx = { token, mapping, weeks, currentWeekIndex, dryRun: opts.dryRun };
  const changes = [];
  const summaries = [];

  const sections = [
    { key: 'payments', label: 'Payments (1a)', fn: () => syncPayments(wb, ctx, changes) },
    { key: 'software-customers', label: 'Software + Customers (2a + 3a)', fn: () => syncSoftwareAndCustomers(wb, ctx, changes) },
    { key: 'ads', label: 'Ads (4a)', fn: () => syncAds(wb, ctx, changes) },
    { key: 'monthly', label: 'Monthly rollups (1b/2b/3b/4b)', fn: () => syncMonthly(wb, ctx, changes) },
    { key: 'summary', label: 'Summary', fn: () => syncSummary(wb, ctx, changes) },
  ];
  for (const s of sections) {
    if (opts.skip.has(s.key)) {
      console.log(`Skipping ${s.label} (--skip)`);
      continue;
    }
    console.log(`→ ${s.label}`);
    try {
      const r = await s.fn();
      summaries.push(r);
    } catch (e) {
      console.error(`  ERROR: ${e.message}`);
      if (!opts.dryRun) throw e;
    }
  }

  console.log('\n=== Change report ===');
  console.log(formatChanges(changes));

  const counts = changes.reduce((m, c) => ({ ...m, [c.action]: (m[c.action] || 0) + 1 }), {});
  console.log(`\nTotals: ${Object.entries(counts).map(([k, v]) => `${k}=${v}`).join('  ')}`);

  if (!opts.dryRun) {
    await saveWorkbook(wb, filePath);
    console.log(`\nSaved: ${fileName}`);
  } else {
    console.log('\n(dry run — no file changes saved)');
  }
}

main().catch((e) => { console.error(e); process.exit(1); });
