#!/usr/bin/env node
// Renders one branded PDF coaching report per rep from raw HubSpot data in
//   ../data/<date>/<rep-slug>.json
// Outputs to:
//   ../reports/<date>/<rep-slug>.pdf
//
// Each rep JSON contains { closedWonQTD, closed90d, openDefault, createdQTDTotal }.
// The agent (Claude via HubSpot MCP) populates the JSONs; this script handles
// metrics + rendering + PDF.

import { readFile, writeFile, mkdir, readdir, stat } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import puppeteer from 'puppeteer';

import { REPS } from './lib/config.mjs';
import { quarterBounds, isoDate } from './lib/quarter.mjs';
import { computeReport } from './lib/metrics.mjs';
import { renderReportHTML } from './lib/render.mjs';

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
  console.log(`Rendering reports for ${dataDate}  (Q${quarter.quarter} ${quarter.year}, week ${quarter.weekOfQuarter}/13)`);

  const dataDir = join(ROOT, 'data', dataDate);
  const outDir = join(ROOT, 'reports', dataDate);
  await mkdir(outDir, { recursive: true });

  // On Windows, puppeteer's bundled Chromium sometimes hits EPERM on spawn
  // (antivirus/permissions). Prefer the user's installed Chrome if available.
  const sysChrome = 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe';
  const launchOpts = {
    headless: true,
    args: ['--no-sandbox', '--disable-setuid-sandbox', '--disable-dev-shm-usage'],
  };
  if (existsSync(sysChrome)) launchOpts.executablePath = sysChrome;
  const browser = await puppeteer.launch(launchOpts);
  try {
    for (const rep of REPS) {
      const sentinel = join(dataDir, `${rep.slug}.closedWonQTD.json`);
      if (!existsSync(sentinel)) {
        console.warn(`  [skip] ${rep.name}: no data files for slug "${rep.slug}" in ${dataDir}`);
        continue;
      }
      // Each rep dir has 4 files (raw MCP responses):
      //   <slug>.closedWonQTD.json, <slug>.closed90d.json,
      //   <slug>.openDefault.json, <slug>.createdQTDTotal.json
      const loadResults = async (suffix) => {
        const p = join(dataDir, `${rep.slug}.${suffix}.json`);
        if (!existsSync(p)) return [];
        const obj = JSON.parse((await readFile(p, 'utf8')).replace(/^﻿/, ''));
        return Array.isArray(obj) ? obj : (obj.results ?? []);
      };
      const loadTotal = async (suffix) => {
        const p = join(dataDir, `${rep.slug}.${suffix}.json`);
        if (!existsSync(p)) return null;
        const obj = JSON.parse((await readFile(p, 'utf8')).replace(/^﻿/, ''));
        return obj.total ?? null;
      };
      const report = computeReport({
        rep,
        today,
        quarter,
        closedWonQTD:    await loadResults('closedWonQTD'),
        closed90d:       await loadResults('closed90d'),
        openDefault:     await loadResults('openDefault'),
        createdQTDTotal: await loadTotal('createdQTDTotal'),
      });
      // Side-effect: write a compact metrics summary so the commentary-generation
      // subagent can read it without re-parsing all the raw deal JSON.
      const metricsPath = join(dataDir, `${rep.slug}.metrics.json`);
      await writeFile(metricsPath, JSON.stringify(report, null, 2), 'utf8');

      // Optional: per-rep commentary written by a subagent (Coach's Read +
      // section notes + recommendation). Renderer degrades gracefully if missing.
      let commentary = null;
      const commentaryPath = join(dataDir, `${rep.slug}.commentary.json`);
      if (existsSync(commentaryPath)) {
        commentary = JSON.parse(await readFile(commentaryPath, 'utf8'));
      }
      const html = renderReportHTML(report, commentary);
      const htmlPath = join(outDir, `${rep.slug}.html`);
      const pdfPath  = join(outDir, `${rep.slug}.pdf`);
      await writeFile(htmlPath, html, 'utf8');

      const page = await browser.newPage();
      await page.setContent(html, { waitUntil: 'networkidle0' });
      await page.pdf({
        path: pdfPath,
        format: 'Letter',
        margin: { top: '0.5in', right: '0.5in', bottom: '0.5in', left: '0.5in' },
        printBackground: true,
      });
      await page.close();
      console.log(`  ${rep.name.padEnd(20)} → ${pdfPath}`);
    }
  } finally {
    await browser.close();
  }
  console.log(`\nDone. PDFs in ${outDir}`);
}

main().catch(err => { console.error(err); process.exit(1); });
