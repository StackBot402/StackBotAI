#!/usr/bin/env node
/**
 * Generic workbook writer for the MCP-based weekly sync.
 *
 * Reads a JSON "writes spec" — a map of {sheetName: {cellAddr: value}} — and applies
 * it to the live quarterly workbook with formula preservation + change tracking.
 *
 * Used by Claude when running the weekly sync in-session:
 *   1. Claude queries HubSpot via MCP, computes values per the mapping rule.
 *   2. Claude writes a `writes-<YYYYMMDD>.json` spec.
 *   3. Run: `node apply-writes.mjs writes-<YYYYMMDD>.json [--dry-run]`
 *
 * Skips any cell that currently holds a formula (preserves it, reports skipped).
 *
 * Spec format:
 *   {
 *     "1a. Payments Pipeline": {
 *       "D10": 97869,
 *       "E10": 148563,
 *       "J13": 12345
 *     },
 *     "Summary": {
 *       "E10": 190,
 *       "E11": 19.75
 *     }
 *   }
 */
import 'dotenv/config';
import path from 'path';
import fs from 'fs';
import { fileURLToPath } from 'url';
import { loadWorkbook, saveWorkbook, writeNumber, formatChanges } from './lib/workbook.mjs';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const PIPELINE_ROOT = path.resolve(__dirname, '..');

function parseArgs() {
  const args = process.argv.slice(2);
  const out = { spec: null, dryRun: false, file: null };
  for (let i = 0; i < args.length; i++) {
    if (args[i] === '--dry-run') out.dryRun = true;
    else if (args[i] === '--file' && args[i + 1]) { out.file = args[++i]; }
    else if (!args[i].startsWith('--')) out.spec = args[i];
  }
  if (!out.spec) {
    console.error('Usage: apply-writes.mjs <spec.json> [--dry-run] [--file <workbook.xlsx>]');
    process.exit(1);
  }
  return out;
}

function findLiveWorkbook(override) {
  if (override) return path.isAbsolute(override) ? override : path.join(PIPELINE_ROOT, override);
  const files = fs.readdirSync(PIPELINE_ROOT)
    .filter((f) => /^\d{4}Q[1-4][_\- ].*\.xlsx$/i.test(f) && !f.toLowerCase().includes('backup'));
  if (!files.length) throw new Error(`No live workbook found in ${PIPELINE_ROOT}`);
  files.sort();
  return path.join(PIPELINE_ROOT, files[files.length - 1]);
}

const opts = parseArgs();
const specPath = path.isAbsolute(opts.spec) ? opts.spec : path.resolve(opts.spec);
if (!fs.existsSync(specPath)) {
  console.error(`Spec not found: ${specPath}`);
  process.exit(1);
}
const spec = JSON.parse(fs.readFileSync(specPath, 'utf8'));
const filePath = findLiveWorkbook(opts.file);

console.log(`Workbook: ${path.basename(filePath)}`);
console.log(`Spec:     ${path.basename(specPath)}`);
console.log(`Mode:     ${opts.dryRun ? 'DRY RUN (no save)' : 'LIVE WRITE'}\n`);

const wb = await loadWorkbook(filePath);
const changes = [];

for (const [sheetName, cells] of Object.entries(spec)) {
  if (sheetName.startsWith('_')) continue; // skip meta keys like _comment
  const ws = wb.getWorksheet(sheetName);
  if (!ws) {
    console.warn(`[warn] Sheet not found: "${sheetName}" — skipping ${Object.keys(cells).length} writes`);
    continue;
  }
  for (const [addr, val] of Object.entries(cells)) {
    if (val == null || val === '') continue;
    writeNumber(ws, addr, Number(val), changes, { dryRun: opts.dryRun });
  }
}

console.log('=== Change report ===');
console.log(formatChanges(changes));
const counts = changes.reduce((m, c) => ({ ...m, [c.action]: (m[c.action] || 0) + 1 }), {});
console.log(`\nTotals: ${Object.entries(counts).map(([k, v]) => `${k}=${v}`).join('  ')}`);

if (!opts.dryRun) {
  await saveWorkbook(wb, filePath);
  console.log(`\nSaved: ${path.basename(filePath)}`);
} else {
  console.log('\n(dry run — no file changes saved)');
}
