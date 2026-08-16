#!/usr/bin/env node
/**
 * One-time (or occasional) helper: print all HubSpot deal pipelines and stage IDs.
 * Requires: HUBSPOT_ACCESS_TOKEN in env or .env (see README).
 *
 * Usage: node discover-hubspot.mjs
 */
import 'dotenv/config';
import { listDealPipelines } from './lib/hubspot.mjs';

const token = process.env.HUBSPOT_ACCESS_TOKEN?.trim();
if (!token) {
  console.error('Missing HUBSPOT_ACCESS_TOKEN. Create a HubSpot private app and set the token.');
  process.exit(1);
}

const data = await listDealPipelines(token);
for (const pipe of data.results || []) {
  console.log(`\nPipeline: ${pipe.label}`);
  console.log(`  id: ${pipe.id}`);
  for (const st of pipe.stages || []) {
    console.log(`  - stage: ${st.label}`);
    console.log(`      id: ${st.id}`);
  }
}

console.log('\n---\nCopy the pipeline + stage ids you need into hubspot-mapping.json (see hubspot-mapping.example.json).');
