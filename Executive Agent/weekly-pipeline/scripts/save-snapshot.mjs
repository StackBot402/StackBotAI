#!/usr/bin/env node
/**
 * Copy the live quarterly pipeline workbook to snapshots/ with the standard weekly filename.
 * Mirrors .cursor/rules/investor-weekly-snapshot.mdc
 *
 * Usage:
 *   node save-snapshot.mjs
 *   node save-snapshot.mjs --date 2026-05-17   (force a "run" Sunday for testing)
 */
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import { snapshotBasename, computeSnapshotWeek } from './lib/week-number.mjs';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const PIPELINE_ROOT = path.resolve(__dirname, '..');
const SNAPSHOTS = path.join(PIPELINE_ROOT, 'snapshots');

function parseArgs() {
  const args = process.argv.slice(2);
  let forceDate = null;
  for (let i = 0; i < args.length; i++) {
    if (args[i] === '--date' && args[i + 1]) {
      forceDate = new Date(args[i + 1] + 'T12:00:00');
      i++;
    }
  }
  return { forceDate };
}

/**
 * Find the live workbook matching the just-ended week's quarter, e.g. 2026Q2_Weekly Pipeline.xlsx.
 * Falls back to any <YYYY>Q<N>*.xlsx at PIPELINE_ROOT (with a warning).
 */
function findLiveTemplate(yearForWeek, quarter) {
  const preferred = `${yearForWeek}Q${quarter}_Weekly Pipeline.xlsx`;
  const preferredPath = path.join(PIPELINE_ROOT, preferred);
  if (fs.existsSync(preferredPath)) return { path: preferredPath, matchedPreferred: true };

  const candidates = fs
    .readdirSync(PIPELINE_ROOT)
    .filter((f) => /^\d{4}Q[1-4][_\- ].*\.xlsx$/i.test(f) && !f.includes('backup'))
    .map((f) => path.join(PIPELINE_ROOT, f));
  if (candidates.length === 0) return { path: null, matchedPreferred: false };

  candidates.sort();
  return { path: candidates[candidates.length - 1], matchedPreferred: false, expected: preferred };
}

const { forceDate } = parseArgs();
const runDate = forceDate || new Date();
const { weekNum, filename } = snapshotBasename(runDate);
const { runSunday, priorWeekStart, priorWeekEnd, yearForWeek, quarter } = computeSnapshotWeek(runDate);

const dow = runSunday.getDay();
if (dow !== 0) {
  console.warn(`Warning: run date is not a Sunday (local weekday ${dow}). Snapshot name still uses the Sunday of that week: ${runSunday.toDateString()}`);
}

const { path: templatePath, matchedPreferred, expected } = findLiveTemplate(yearForWeek, quarter);
if (!templatePath) {
  console.error(`No live workbook found in ${PIPELINE_ROOT}. Expected ${yearForWeek}Q${quarter}-pipeline.xlsx`);
  process.exit(1);
}
if (!matchedPreferred) {
  console.warn(`Warning: expected ${expected} but using ${path.basename(templatePath)} — check the quarter rollover.`);
}

if (!fs.existsSync(SNAPSHOTS)) {
  fs.mkdirSync(SNAPSHOTS, { recursive: true });
}

const dest = path.join(SNAPSHOTS, filename);
fs.copyFileSync(templatePath, dest);
const stat = fs.statSync(dest);
const srcStat = fs.statSync(templatePath);

console.log('Weekly investor pipeline snapshot saved.');
console.log(`  Live workbook: ${path.basename(templatePath)} (Q${quarter} ${yearForWeek})`);
console.log(`  Prior week (just ended): ${priorWeekStart.toLocaleDateString()} – ${priorWeekEnd.toLocaleDateString()}`);
console.log(`  Week number: ${weekNum}`);
console.log(`  File: ${dest}`);
console.log(`  Size: ${stat.size} bytes (template ${srcStat.size})`);
