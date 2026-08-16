#!/usr/bin/env node
/**
 * Copy the live Q2 template to snapshots/ with the standard weekly filename.
 * Mirrors .cursor/rules/sales-weekly-snapshot.mdc
 *
 * Usage:
 *   node save-snapshot.mjs
 *   node save-snapshot.mjs --date 2026-04-26   (force "run" Sunday for testing)
 */
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import { snapshotBasename, computeSnapshotWeek } from './lib/week-number.mjs';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const PIPELINE_ROOT = path.resolve(__dirname, '..');
const TEMPLATE = path.join(PIPELINE_ROOT, '2026Q2-sales-pipeline.xlsx');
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

const { forceDate } = parseArgs();
const runDate = forceDate || new Date();
const { weekNum, filename } = snapshotBasename(runDate);
const { runSunday, priorWeekStart, priorWeekEnd } = computeSnapshotWeek(runDate);
const dow = runSunday.getDay();
if (dow !== 0) {
  console.warn(`Warning: run date is not a Sunday (local weekday ${dow}). Snapshot name still uses the Sunday of that week: ${runSunday.toDateString()}`);
}

if (!fs.existsSync(TEMPLATE)) {
  console.error(`Template not found: ${TEMPLATE}`);
  process.exit(1);
}
if (!fs.existsSync(SNAPSHOTS)) {
  fs.mkdirSync(SNAPSHOTS, { recursive: true });
}

const dest = path.join(SNAPSHOTS, filename);
fs.copyFileSync(TEMPLATE, dest);
const stat = fs.statSync(dest);
const srcStat = fs.statSync(TEMPLATE);

console.log('Weekly sales snapshot saved.');
console.log(`  Prior week (just ended): ${priorWeekStart.toLocaleDateString()} – ${priorWeekEnd.toLocaleDateString()}`);
console.log(`  Week number: ${weekNum}`);
console.log(`  File: ${dest}`);
console.log(`  Size: ${stat.size} bytes (template ${srcStat.size})`);
