#!/usr/bin/env node
/**
 * HubSpot → pipeline workbook sync (stub).
 *
 * Once hubspot-mapping.json is filled with pipeline/stage → workbook cell rules,
 * this script will:
 *   - Pull open deals (pipeline totals) and closed-won in range (bookings)
 *   - Write into 2026Q2-sales-pipeline.xlsx without destroying formulas
 *
 * Today: validates token, prints deal counts by pipeline if mapping file exists,
 * and reminds you to complete the mapping workshop with RevOps.
 *
 * Usage: node sync-from-hubspot.mjs
 */
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import 'dotenv/config';
import { searchDeals } from './lib/hubspot.mjs';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, '..');
const MAPPING = path.join(ROOT, 'hubspot-mapping.json');

const token = process.env.HUBSPOT_ACCESS_TOKEN?.trim();
if (!token) {
  console.error('Missing HUBSPOT_ACCESS_TOKEN.');
  process.exit(1);
}

if (!fs.existsSync(MAPPING)) {
  console.log(`No ${path.basename(MAPPING)} yet.`);
  console.log('1. Run: node discover-hubspot.mjs');
  console.log('2. Copy hubspot-mapping.example.json → hubspot-mapping.json and edit.');
  console.log('3. Re-run this script.');
  process.exit(0);
}

const mapping = JSON.parse(fs.readFileSync(MAPPING, 'utf8'));
const pipelineIds = mapping.pipelines?.map((p) => p.hubspotPipelineId).filter(Boolean) || [];

if (pipelineIds.length === 0) {
  console.log('hubspot-mapping.json has no pipelines[].hubspotPipelineId entries yet.');
  process.exit(0);
}

// Minimal proof-of-life: count open deals per configured pipeline
const filterGroups = [
  {
    filters: [
      { propertyName: 'pipeline', operator: 'IN', values: pipelineIds },
      { propertyName: 'hs_is_closed', operator: 'EQ', value: 'false' },
    ],
  },
];

const props = ['dealname', 'pipeline', 'dealstage', 'amount', 'closedate', 'createdate'];
let after;
let total = 0;
const byPipeline = Object.fromEntries(pipelineIds.map((id) => [id, 0]));

do {
  const body = {
    filterGroups,
    properties: props,
    limit: 100,
  };
  if (after) body.after = after;

  const page = await searchDeals(token, body);
  for (const r of page.results || []) {
    const pid = r.properties?.pipeline;
    if (pid && byPipeline[pid] !== undefined) byPipeline[pid]++;
    total++;
  }
  after = page.paging?.next?.after;
} while (after);

console.log('Open deals (hs_is_closed = false) in configured pipelines:');
for (const p of mapping.pipelines || []) {
  const c = byPipeline[p.hubspotPipelineId] ?? 0;
  console.log(`  ${p.label || p.hubspotPipelineId}: ${c} deals`);
}
console.log(`  Total rows scanned this page set: ${total}`);
console.log('\nNext: extend hubspot-mapping.json with stage → workbook row/column rules, then implement XLSX writes in this script.');
