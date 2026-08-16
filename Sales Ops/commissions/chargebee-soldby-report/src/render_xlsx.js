#!/usr/bin/env node
/*
 * Render the Chargebee Sold By weekly report as a two-tab .xlsx.
 * Node mirror of src/render_xlsx.py (kept in step because Python isn't
 * always available on this machine; same exceljs pattern as
 * Executive Agent/scripts).
 */

const fs = require('fs');
const path = require('path');

const PROJECT_ROOT = path.resolve(__dirname, '..');
const CACHE_ROOT = path.join(PROJECT_ROOT, 'output', 'cache');
const OUTPUT_DIR = path.join(PROJECT_ROOT, 'output');

// --week 2026-05-03 to render a specific week's cache, else latest subfolder
function pickWeekDir() {
  const argIdx = process.argv.indexOf('--week');
  if (argIdx !== -1 && process.argv[argIdx + 1]) {
    const dir = path.join(CACHE_ROOT, process.argv[argIdx + 1]);
    if (!fs.existsSync(dir)) {
      console.error(`week cache folder not found: ${dir}`);
      process.exit(1);
    }
    return { dir, key: process.argv[argIdx + 1] };
  }
  const subdirs = fs.readdirSync(CACHE_ROOT, { withFileTypes: true })
    .filter((d) => d.isDirectory() && /^\d{4}-\d{2}-\d{2}$/.test(d.name))
    .map((d) => d.name)
    .sort();
  if (subdirs.length === 0) {
    console.error(`no week-of cache folders under ${CACHE_ROOT}`);
    process.exit(1);
  }
  const key = subdirs[subdirs.length - 1];
  return { dir: path.join(CACHE_ROOT, key), key };
}

const { dir: CACHE_DIR, key: WEEK_KEY } = pickWeekDir();

// Reuse the shared exceljs install under Executive Agent/scripts
let ExcelJS;
try {
  ExcelJS = require('exceljs');
} catch (_) {
  ExcelJS = require('c:/StackAI/Executive Agent/scripts/node_modules/exceljs');
}

const MISSING_FILL = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFFFE6B3' } };
const HEADER_FILL = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF1F4E78' } };
const HEADER_FONT = { bold: true, color: { argb: 'FFFFFFFF' } };

function loadJson(name) {
  const p = path.join(CACHE_DIR, name);
  if (!fs.existsSync(p)) {
    console.error(`missing cache file: ${p}`);
    process.exit(1);
  }
  return JSON.parse(fs.readFileSync(p, 'utf8'));
}

function isMissing(rep) {
  if (!rep) return true;
  return rep.trim().toLowerCase() === 'unattributed';
}

function fmtDt(yyyymmdd) {
  if (!yyyymmdd) return '';
  const s = String(yyyymmdd);
  return `${s.slice(0, 4)}-${s.slice(4, 6)}-${s.slice(6, 8)}`;
}

function cents(c) {
  const n = parseInt(c, 10);
  return Number.isFinite(n) ? Math.round(n) / 100 : 0;
}

function styleHeader(ws) {
  const headerRow = ws.getRow(1);
  headerRow.eachCell((cell) => {
    cell.fill = HEADER_FILL;
    cell.font = HEADER_FONT;
    cell.alignment = { horizontal: 'center', vertical: 'middle' };
  });
  ws.views = [{ state: 'frozen', ySplit: 1 }];
  ws.autoFilter = { from: { row: 1, column: 1 }, to: { row: ws.rowCount, column: ws.columnCount } };
}

function autosize(ws, maxWidth = 50) {
  ws.columns.forEach((col) => {
    let longest = 10;
    col.eachCell({ includeEmpty: false }, (cell) => {
      const v = cell.value == null ? '' : String(cell.value);
      if (v.length > longest) longest = v.length;
    });
    col.width = Math.min(longest + 2, maxWidth);
  });
}

function paintMissing(ws, rowIdx, cols) {
  for (let c = 1; c <= cols; c++) {
    ws.getCell(rowIdx, c).fill = MISSING_FILL;
  }
}

function buildTab1(wb, newData, restartData, suggestionsBlob) {
  const ws = wb.addWorksheet('New & Restart Customers');
  const headers = [
    'Action', 'Type', 'Company', 'Contact', 'Email', 'Chargebee ID',
    'Billed ($)', 'First Invoice', 'First-Ever Date',
    'Current Sold By', 'Suggested Sold By (HubSpot)',
    'HubSpot Deal Pipeline', 'HubSpot Deal Close',
  ];
  ws.addRow(headers);

  const rows = [];
  for (const r of newData.rows) {
    rows.push({
      type: 'NEW',
      company: r.company || '',
      contact: r.contact || '',
      email: r.email || '',
      customer_id: r.customer_id,
      billed: cents(r.billed_cents),
      first_dt: fmtDt(r.first_dt),
      first_ever_dt: fmtDt(r.first_dt),
      current_rep: r.soldby_rep || '',
    });
  }
  for (const r of restartData.rows) {
    rows.push({
      type: 'RESTART',
      company: r.company || '',
      contact: r.contact || '',
      email: r.email || '',
      customer_id: r.customer_id,
      billed: cents(r.billed_cents),
      first_dt: fmtDt(r.sub_first_dt),
      first_ever_dt: fmtDt(r.first_ever_dt),
      current_rep: r.soldby_rep || '',
    });
  }

  // MISSING first, then by billed desc
  rows.sort((a, b) => {
    const am = isMissing(a.current_rep) ? 0 : 1;
    const bm = isMissing(b.current_rep) ? 0 : 1;
    if (am !== bm) return am - bm;
    return b.billed - a.billed;
  });

  const suggestions = suggestionsBlob.suggestions || {};
  let missingCount = 0;
  let noDealCount = 0;
  for (const r of rows) {
    const missing = isMissing(r.current_rep);
    if (missing) missingCount++;
    const sugg = suggestions[r.customer_id] || {};
    const hasHsDeal = !!sugg.hs_deal_id;
    if (!hasHsDeal) noDealCount++;
    ws.addRow([
      missing ? 'MISSING' : 'OK',
      r.type,
      r.company,
      r.contact,
      r.email,
      r.customer_id,
      r.billed,
      r.first_dt,
      r.first_ever_dt,
      r.current_rep,
      sugg.suggested_rep || (hasHsDeal ? '' : '(no HubSpot deal found)'),
      sugg.deal_pipeline || '',
      sugg.deal_closedate || '',
    ]);
    if (missing) paintMissing(ws, ws.rowCount, headers.length);
  }
  if (noDealCount) console.log(`  Tab 1 — ${noDealCount} customer(s) have no HubSpot deal on record`);

  styleHeader(ws);
  autosize(ws);
  return missingCount;
}

function buildTab2(wb, adData) {
  const ws = wb.addWorksheet('Fixed Advertising Billed');
  const headers = [
    'Action', 'Company', 'Contact', 'Email', 'Chargebee ID',
    'Advertising ($)', 'Ad Products', 'Current Sold By',
  ];
  ws.addRow(headers);

  const rows = [...adData.rows].sort((a, b) => {
    const am = isMissing(a.soldby_rep) ? 0 : 1;
    const bm = isMissing(b.soldby_rep) ? 0 : 1;
    if (am !== bm) return am - bm;
    return cents(b.ad_net_cents) - cents(a.ad_net_cents);
  });

  let missingCount = 0;
  for (const r of rows) {
    const missing = isMissing(r.soldby_rep);
    if (missing) missingCount++;
    ws.addRow([
      missing ? 'MISSING' : 'OK',
      r.company || '',
      r.contact || '',
      r.email || '',
      r.customer_id,
      cents(r.ad_net_cents),
      r.account_labels || '',
      r.soldby_rep || '',
    ]);
    if (missing) paintMissing(ws, ws.rowCount, headers.length);
  }

  styleHeader(ws);
  autosize(ws);
  return missingCount;
}

function buildSummary(wb, info) {
  const ws = wb.addWorksheet('Summary');
  ws.addRow(['Chargebee Sold By Weekly Report']);
  ws.getCell('A1').font = { bold: true, size: 14 };
  ws.addRow([`Window: ${info.window}`]);
  ws.addRow([`Generated: ${new Date().toISOString().slice(0, 16).replace('T', ' ')}`]);
  ws.addRow([]);
  ws.addRow(['Tab 1 — New & Restart Customers']);
  ws.addRow(['  New customers (first-ever invoice)', info.nNew]);
  ws.addRow(['  Restart customers (new subscription, prior history)', info.nRestart]);
  ws.addRow(['  MISSING Sold By rep', info.t1Missing]);
  ws.addRow([]);
  ws.addRow(['Tab 2 — Fixed Advertising Billed']);
  ws.addRow(['  Customers with advertising billed', info.nAds]);
  ws.addRow(['  MISSING Sold By rep', info.t2Missing]);
  ws.addRow([]);
  ws.addRow(['Definitions']);
  ws.addRow(['  NEW', "Customer's first-ever invoice falls in window"]);
  ws.addRow(['  RESTART', 'Customer has a new subscription_id this week AND prior invoice history']);
  ws.addRow(['  Fixed Advertising', "(ca.category='Advertising' OR ca.id=298) AND ca.id NOT IN (169,73,70,168,232)"]);
  ws.addRow(['  MISSING', "soldby_rep is NULL or 'Unattributed' on dim.charge_customer"]);
  ws.addRow(['  Suggested Sold By', "Owner of most recent HubSpot deal on the matched company. Add commission-tier suffix (e.g. ' - Existing Customer') manually when entering in Chargebee."]);
  ws.getColumn(1).width = 60;
  ws.getColumn(2).width = 80;

  // Move Summary to be the first tab
  wb._worksheets = [ws, ...wb._worksheets.filter((s) => s !== ws)];
}

async function main() {
  const newData = loadJson('new_customers.json');
  const restartData = loadJson('restart_customers.json');
  const adData = loadJson('advertising_billed.json');
  const suggestionsBlob = loadJson('hubspot_suggestions.json');

  const wb = new ExcelJS.Workbook();
  const t1Missing = buildTab1(wb, newData, restartData, suggestionsBlob);
  const t2Missing = buildTab2(wb, adData);
  buildSummary(wb, {
    window: newData.window.label,
    nNew: newData.rows.length,
    nRestart: restartData.rows.length,
    nAds: adData.rows.length,
    t1Missing,
    t2Missing,
  });

  const now = new Date();
  const pad = (n) => String(n).padStart(2, '0');
  const stamp = `${now.getFullYear()}${pad(now.getMonth() + 1)}${pad(now.getDate())}_${pad(now.getHours())}${pad(now.getMinutes())}`;
  const outPath = path.join(OUTPUT_DIR, `chargebee_soldby_${WEEK_KEY}_${stamp}.xlsx`);
  await wb.xlsx.writeFile(outPath);
  console.log(`wrote ${outPath} (week of ${WEEK_KEY})`);
  console.log(`  Tab 1 — New & Restart: ${newData.rows.length} new + ${restartData.rows.length} restart, ${t1Missing} missing`);
  console.log(`  Tab 2 — Fixed Advertising: ${adData.rows.length} customers, ${t2Missing} missing`);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
