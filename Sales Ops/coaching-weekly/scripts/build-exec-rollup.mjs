#!/usr/bin/env node
// Builds a team-level exec rollup PDF from the per-rep metrics.json sidecars
// produced by render-reports.mjs. Output:
//   reports/<date>/exec-rollup.{html,pdf}
//   data/<date>/exec-rollup.metrics.json  (input for the commentary subagent)

import { readFile, writeFile, mkdir, readdir, stat } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import puppeteer from 'puppeteer';

import { REPS } from './lib/config.mjs';
import { quarterBounds } from './lib/quarter.mjs';
import { buildExecRollup } from './lib/exec-rollup.mjs';
import { renderExecHTML } from './lib/exec-render.mjs';

const __dirname = dirname(fileURLToPath(import.meta.url));
const ROOT = resolve(__dirname, '..');

async function pickDataDate(arg) {
  if (arg) return arg;
  const dataDir = join(ROOT, 'data');
  if (!existsSync(dataDir)) throw new Error(`No data directory at ${dataDir}`);
  const entries = await readdir(dataDir);
  const dirs = [];
  for (const e of entries) {
    const p = join(dataDir, e);
    const st = await stat(p);
    if (st.isDirectory() && /^\d{4}-\d{2}-\d{2}$/.test(e)) dirs.push(e);
  }
  if (dirs.length === 0) throw new Error(`No dated subdirectories in ${dataDir}`);
  dirs.sort();
  return dirs.at(-1);
}

async function main() {
  const dateArg = process.argv[2];
  const dataDate = await pickDataDate(dateArg);
  const today = new Date(`${dataDate}T00:00:00Z`);
  const quarter = quarterBounds(today);
  console.log(`Building exec rollup for ${dataDate}  (Q${quarter.quarter} ${quarter.year}, week ${quarter.weekOfQuarter}/13)`);

  const dataDir = join(ROOT, 'data', dataDate);
  const outDir = join(ROOT, 'reports', dataDate);
  await mkdir(outDir, { recursive: true });

  // Load per-rep metrics.json sidecars
  const reports = [];
  for (const rep of REPS) {
    const p = join(dataDir, `${rep.slug}.metrics.json`);
    if (!existsSync(p)) {
      console.warn(`  [skip] ${rep.name}: no metrics.json at ${p}. Run render-reports.mjs first.`);
      continue;
    }
    const obj = JSON.parse(await readFile(p, 'utf8'));
    reports.push(obj);
  }
  if (reports.length === 0) throw new Error('No rep metrics found. Run render-reports.mjs first.');
  console.log(`  Loaded ${reports.length} rep metrics`);

  const rollup = buildExecRollup(reports);
  rollup.date = dataDate;
  rollup.quarter = quarter;

  // Write the rollup metrics sidecar (input for the commentary subagent)
  const rollupMetricsPath = join(dataDir, `exec-rollup.metrics.json`);
  await writeFile(rollupMetricsPath, JSON.stringify(rollup, null, 2), 'utf8');

  // Load commentary if present
  let commentary = null;
  const commentaryPath = join(dataDir, `exec-rollup.commentary.json`);
  if (existsSync(commentaryPath)) {
    commentary = JSON.parse(await readFile(commentaryPath, 'utf8'));
  }

  const html = renderExecHTML({ today, quarter, rollup, commentary });
  const htmlPath = join(outDir, `exec-rollup.html`);
  const pdfPath  = join(outDir, `exec-rollup.pdf`);
  await writeFile(htmlPath, html, 'utf8');

  const sysChrome = 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe';
  const launchOpts = {
    headless: true,
    args: ['--no-sandbox', '--disable-setuid-sandbox', '--disable-dev-shm-usage'],
  };
  if (existsSync(sysChrome)) launchOpts.executablePath = sysChrome;
  const browser = await puppeteer.launch(launchOpts);
  try {
    const page = await browser.newPage();
    await page.setContent(html, { waitUntil: 'networkidle0' });
    await page.pdf({
      path: pdfPath,
      format: 'Letter',
      margin: { top: '0.5in', right: '0.5in', bottom: '0.5in', left: '0.5in' },
      printBackground: true,
    });
    await page.close();
  } finally {
    await browser.close();
  }
  console.log(`\nExec rollup → ${pdfPath}`);
  console.log(`Metrics sidecar → ${rollupMetricsPath}`);
  if (!commentary) {
    console.log(`\n(No commentary yet — write exec-rollup.commentary.json and re-run for the Pulse Read.)`);
  }
}

main().catch(err => { console.error(err); process.exit(1); });
