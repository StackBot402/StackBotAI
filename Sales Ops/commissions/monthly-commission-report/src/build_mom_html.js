#!/usr/bin/env node
/*
 * MoM commission + base-pay HTML comparison.
 *
 * Reads the last three months of Commission_Report_*.xlsx + per-rep workbooks
 * and writes a digestible HTML report. Invoked automatically at the end of
 * src/build_report.js, or standalone:
 *
 *   node src/build_mom_html.js                # latest cache month
 *   node src/build_mom_html.js --month 2026-07
 */

const fs = require('fs');
const path = require('path');

const PROJECT_ROOT = path.resolve(__dirname, '..');
const CACHE_ROOT = path.join(PROJECT_ROOT, 'output', 'cache');
const OUTPUT_DIR = path.join(PROJECT_ROOT, 'output');
const REPS_DIR = path.join(OUTPUT_DIR, 'reps');
const cfg = require(path.join(PROJECT_ROOT, 'config.js'));

let ExcelJS;
for (const cand of [
  'exceljs',
  path.join(PROJECT_ROOT, 'node_modules', 'exceljs'),
  'c:/StackAI/Executive Agent/revenue/scripts/node_modules/exceljs',
  'c:/StackAI/Sales Ops/marketplace-churn-report/node_modules/exceljs',
]) {
  try { ExcelJS = require(cand); break; } catch (_) { /* keep trying */ }
}
if (!ExcelJS) {
  throw new Error('exceljs not found — install it or ensure a shared copy exists');
}

function shiftMonth(ym, delta) {
  const [y, m] = ym.split('-').map(Number);
  const d = new Date(Date.UTC(y, m - 1 + delta, 1));
  return `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, '0')}`;
}

function monthNameFromKey(ym) {
  const [y, m] = ym.split('-').map(Number);
  const label = new Date(Date.UTC(y, m - 1, 1)).toLocaleString('en-US', {
    month: 'long', year: 'numeric', timeZone: 'UTC',
  });
  return { label, fileStub: label.replace(/\s+/g, '') };
}

function money(v) {
  if (v && typeof v === 'object' && v.result !== undefined) v = v.result;
  return Number(v) || 0;
}

function isGmv(desc) {
  return /Gross-?Merchandise-?Value|Gross Merchandise/i.test(String(desc || ''));
}
function isAds(cat) {
  return /Fixed|Featured|Ads|Advertising/i.test(String(cat || ''));
}

function roleLabel(name) {
  const role = cfg.REP_ROLE[name];
  if (role === 'ENTERPRISE') return 'Enterprise ($70k base)';
  if (role === 'ADV') return 'Ads Success ($70k base)';
  if (name === 'Trevor Dey') return 'AE (min $1,200/wk total)';
  return 'AE';
}

function pickMonthKey() {
  const i = process.argv.indexOf('--month');
  if (i !== -1 && process.argv[i + 1]) return process.argv[i + 1];
  const subs = fs.readdirSync(CACHE_ROOT, { withFileTypes: true })
    .filter((d) => d.isDirectory() && /^\d{4}-\d{2}$/.test(d.name))
    .map((d) => d.name)
    .sort();
  if (!subs.length) throw new Error(`no <YYYY-MM> folders under ${CACHE_ROOT}`);
  return subs[subs.length - 1];
}

function loadManifest(ym) {
  const p = path.join(CACHE_ROOT, ym, 'manifest.json');
  if (!fs.existsSync(p)) return null;
  return JSON.parse(fs.readFileSync(p, 'utf8'));
}

async function loadSummary(ym) {
  const meta = monthNameFromKey(ym);
  const file = path.join(OUTPUT_DIR, `Commission_Report_${meta.fileStub}.xlsx`);
  if (!fs.existsSync(file)) return null;
  const manifest = loadManifest(ym);
  const payoutWeeks = (manifest && typeof manifest.payoutWeeks === 'number' && manifest.payoutWeeks > 0)
    ? manifest.payoutWeeks
    : 4;
  const wb = new ExcelJS.Workbook();
  await wb.xlsx.readFile(file);
  const ws = wb.getWorksheet('Rep Payout Summary');
  const byRep = {};
  ws.eachRow((row, n) => {
    if (n < 8 || n > 20) return;
    const name = String(row.getCell(1).value || '').replace(/\s+\(min.*$/, '').trim();
    if (!name || /Total|Check|New Rep|Guarantee/i.test(name)) return;
    byRep[name] = {
      software: money(row.getCell(2).value),
      marketplace: money(row.getCell(3).value),
      advertising: money(row.getCell(4).value),
      sma: money(row.getCell(5).value),
      clawback: money(row.getCell(6).value),
      bonus: money(row.getCell(7).value),
      payout: money(row.getCell(8).value),
    };
  });
  return {
    ym,
    label: (manifest && manifest.monthLabel) || meta.label,
    fileStub: meta.fileStub,
    payoutWeeks,
    byRep,
    file,
  };
}

async function loadMovers(currYm, priorYm) {
  const currStub = monthNameFromKey(currYm).fileStub;
  const priorStub = monthNameFromKey(priorYm).fileStub;
  const out = {};

  async function accountMap(repName, stub) {
    const folder = path.join(REPS_DIR, repName);
    if (!fs.existsSync(folder)) return {};
    const file = fs.readdirSync(folder).find((f) => f.includes(stub) && f.endsWith('.xlsx'));
    if (!file) return {};
    const wb = new ExcelJS.Workbook();
    await wb.xlsx.readFile(path.join(folder, file));
    const ws = wb.getWorksheet('Account Detail');
    if (!ws) return {};
    const by = {};
    ws.eachRow((row, n) => {
      if (n === 1) return;
      const type = String(row.getCell(1).value || '');
      const company = String(row.getCell(5).value || '').trim() || '(unknown)';
      const desc = String(row.getCell(6).value || '');
      const cat = String(row.getCell(7).value || '');
      const netAmt = money(row.getCell(8).value);
      const comm = money(row.getCell(11).value);
      if (!by[company]) by[company] = { commission: 0, gmvSpend: 0, adSpend: 0 };
      if (type === 'Billing') {
        by[company].commission += comm;
        if (isGmv(desc)) by[company].gmvSpend += netAmt;
        if (isAds(cat)) by[company].adSpend += netAmt;
      } else if (type === 'Clawback') {
        by[company].commission += comm;
      }
    });
    return by;
  }

  for (const rep of cfg.SUMMARY_REP_ORDER) {
    const prior = await accountMap(rep, priorStub);
    const curr = await accountMap(rep, currStub);
    const companies = new Set([...Object.keys(prior), ...Object.keys(curr)]);
    const movers = [];
    for (const c of companies) {
      const a = prior[c] || { commission: 0, gmvSpend: 0, adSpend: 0 };
      const b = curr[c] || { commission: 0, gmvSpend: 0, adSpend: 0 };
      movers.push({
        company: c,
        priorComm: +a.commission.toFixed(2),
        currComm: +b.commission.toFixed(2),
        deltaComm: +(b.commission - a.commission).toFixed(2),
        priorGmv: +a.gmvSpend.toFixed(2),
        currGmv: +b.gmvSpend.toFixed(2),
        priorAds: +a.adSpend.toFixed(2),
        currAds: +b.adSpend.toFixed(2),
      });
    }
    movers.sort((a, b) => Math.abs(b.deltaComm) - Math.abs(a.deltaComm));
    out[rep] = movers.slice(0, 5);
  }
  return out;
}

function oneLiner(r, priorLabel, currLabel) {
  const bits = [];
  const softD = r.curr.software - r.prior.software;
  const mktD = r.curr.marketplace - r.prior.marketplace;
  const adsD = r.curr.advertising - r.prior.advertising;
  const clawD = r.curr.clawback - r.prior.clawback;
  if (Math.abs(mktD) >= Math.abs(adsD) && Math.abs(mktD) >= Math.abs(softD) && Math.abs(mktD) > 100) {
    bits.push(`Marketplace ${mktD >= 0 ? 'up' : 'down'} ${usdAbs(mktD)}`);
  } else if (Math.abs(adsD) > 100) {
    bits.push(`Advertising ${adsD >= 0 ? 'up' : 'down'} ${usdAbs(adsD)}`);
  } else if (Math.abs(softD) > 50) {
    bits.push(`Software ${softD >= 0 ? 'up' : 'down'} ${usdAbs(softD)}`);
  }
  if (clawD < -50) bits.push(`heavier clawbacks (${usdAbs(clawD)} more)`);
  else if (clawD > 50) bits.push(`lighter clawbacks (${usdAbs(clawD)} less)`);
  if (!bits.length) bits.push(`${currLabel} vs ${priorLabel} roughly flat by category`);
  return bits.join('; ') + '.';
}

function usdAbs(n) {
  return '$' + Math.abs(n).toLocaleString('en-US', { maximumFractionDigits: 0 });
}

function buildHtml(data) {
  const payload = JSON.stringify(data);
  return `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="utf-8" />
<meta name="viewport" content="width=device-width, initial-scale=1" />
<title>${data.curr.label} vs ${data.prior.label} — Commission + Base Pay</title>
<style>
  :root {
    --bg:#f4f7fb; --card:#fff; --line:#d7e0ec; --text:#0b1f3a; --muted:#5b6b7c;
    --navy:#003a70; --navy-deep:#00264d; --navy-soft:#e8f0f8;
    --green:#0f7a4a; --green-bg:#e8f6ef; --red:#b42318; --red-bg:#fdeceb;
    --warn-bg:#fff7e8; --warn-border:#f0c36a; --warn-text:#7a4b00;
    --base-bar:#9db4cc; --comm-bar:#003a70;
  }
  *{box-sizing:border-box}
  body{margin:0;font-family:"Segoe UI",system-ui,-apple-system,sans-serif;background:var(--bg);color:var(--text);line-height:1.45}
  .wrap{max-width:1100px;margin:0 auto;padding:32px 24px 64px}
  h1{font-size:1.85rem;margin:0 0 6px;font-weight:700;color:var(--navy)}
  h2{font-size:1.25rem;margin:0 0 12px;font-weight:650;color:var(--navy-deep)}
  h3{font-size:1.05rem;margin:0;font-weight:650;color:var(--navy-deep)}
  .sub{color:var(--muted);font-size:.92rem;margin-bottom:22px}
  .callout{background:var(--warn-bg);border:1px solid var(--warn-border);border-radius:10px;padding:14px 16px;margin-bottom:22px;color:var(--warn-text);font-size:.95rem}
  .stats{display:grid;grid-template-columns:repeat(4,1fr);gap:12px;margin-bottom:28px}
  .stat{background:var(--card);border:1px solid var(--line);border-radius:10px;padding:14px 16px}
  .stat .label{color:var(--muted);font-size:.78rem;margin-bottom:4px}
  .stat .value{font-size:1.35rem;font-weight:700;color:var(--navy)}
  .stat .value.up{color:var(--green)}.stat .value.down{color:var(--red)}
  .section{margin-bottom:36px}
  .card{background:var(--card);border:1px solid var(--line);border-radius:12px;padding:18px 18px 14px;margin-bottom:14px}
  .card-head{display:flex;justify-content:space-between;align-items:baseline;gap:12px;margin-bottom:12px}
  .pill{font-size:.78rem;font-weight:650;padding:4px 10px;border-radius:999px;white-space:nowrap}
  .pill.up{color:var(--green);background:var(--green-bg)}
  .pill.down{color:var(--red);background:var(--red-bg)}
  .pill.flat{color:var(--muted);background:var(--navy-soft)}
  .role{color:var(--muted);font-size:.8rem}
  table{width:100%;border-collapse:collapse;font-size:.86rem}
  th,td{padding:8px;text-align:right;border-bottom:1px solid var(--line)}
  th:first-child,td:first-child{text-align:left}
  th{color:var(--muted);font-weight:600;font-size:.78rem}
  td.total-pay{font-weight:700;color:var(--navy-deep)}
  tr.up .delta-hl{color:var(--green);font-weight:650}
  tr.down .delta-hl{color:var(--red);font-weight:650}
  .muted{color:var(--muted)}.note{color:var(--muted);font-size:.85rem;font-style:italic;margin-top:10px}
  .caption{color:var(--muted);font-size:.78rem;margin-top:8px}
  .grid2{display:grid;grid-template-columns:1fr 1fr;gap:14px}
  .kpi-row{display:grid;grid-template-columns:repeat(4,1fr);gap:10px;margin-bottom:14px}
  .kpi{background:var(--navy-soft);border-radius:8px;padding:10px 12px}
  .kpi .label{color:var(--muted);font-size:.72rem}
  .kpi .value{font-size:1.05rem;font-weight:700;color:var(--navy)}
  .legend{display:flex;gap:14px;flex-wrap:wrap;font-size:.75rem;color:var(--muted);margin-bottom:6px}
  .legend span::before{content:"";display:inline-block;width:8px;height:8px;border-radius:2px;margin-right:5px;vertical-align:middle}
  .legend .l-comm::before{background:var(--comm-bar)}.legend .l-base::before{background:var(--base-bar)}
  .compare-bars{display:grid;gap:10px;margin:4px 0 12px}
  .compare-label{display:flex;justify-content:space-between;gap:8px;font-size:.78rem;color:var(--muted);margin-bottom:3px}
  .stack-bar{height:18px;border-radius:6px;overflow:hidden;display:flex;background:#e6edf5}
  .stack-bar .comm{background:var(--comm-bar)}.stack-bar .base{background:var(--base-bar)}
  .cat-grid{display:grid;grid-template-columns:repeat(4,1fr);gap:8px;margin-bottom:10px}
  .cat{background:var(--navy-soft);border-radius:8px;padding:8px 10px}
  .cat .label{font-size:.72rem;color:var(--muted)}.cat .vals{font-size:.82rem;margin-top:2px}
  .cat .delta{font-size:.78rem;font-weight:650}
  .delta.up{color:var(--green)}.delta.down{color:var(--red)}.delta.flat{color:var(--muted)}
  .movers-title,.proj-title{margin:16px 0 8px;font-size:.9rem;font-weight:650;color:var(--navy)}
  .movers td.company{font-weight:600}
  .proj-box{background:var(--navy-soft);border-radius:10px;padding:14px;margin:14px 0 8px;border:1px solid var(--line)}
  .proj-grid{display:grid;grid-template-columns:repeat(4,1fr);gap:10px;margin-top:10px}
  .proj-grid .label{font-size:.72rem;color:var(--muted)}.proj-grid .value{font-size:1.1rem;font-weight:700;color:var(--navy)}
  .trend-pills{display:flex;gap:8px;flex-wrap:wrap;margin-top:8px}
  .trend-pill{background:#fff;border:1px solid var(--line);border-radius:8px;padding:8px 10px;min-width:110px}
  .trend-pill .m{font-size:.72rem;color:var(--muted)}.trend-pill .v{font-size:.95rem;font-weight:700;color:var(--navy-deep)}.trend-pill .w{font-size:.72rem;color:var(--muted)}
  .exec p{margin:0 0 12px;font-size:.95rem}.exec ul{margin:0 0 14px;padding-left:1.2rem}.exec li{margin-bottom:8px}
  .exec .highlight{background:var(--navy-soft);border-left:3px solid var(--navy);padding:12px 14px;margin:14px 0;border-radius:0 8px 8px 0}
  .toolbar{display:flex;gap:10px;margin-bottom:20px}
  button{background:var(--navy);color:#fff;border:none;border-radius:8px;padding:8px 14px;font-size:.85rem;cursor:pointer}
  button:hover{background:var(--navy-deep)}
  footer{margin-top:40px;color:var(--muted);font-size:.78rem;border-top:1px solid var(--line);padding-top:14px}
  @media(max-width:900px){.stats,.kpi-row,.cat-grid,.proj-grid{grid-template-columns:repeat(2,1fr)}.grid2{grid-template-columns:1fr}}
  @media print{.toolbar{display:none}.card,.stat,.proj-box{break-inside:avoid}body{background:#fff}
    .wrap{max-width:none;padding:12px 16px}
    h1{font-size:1.5rem}h2{font-size:1.1rem;margin-top:18px}
    .callout{break-inside:avoid}
    table{font-size:.78rem}
    a{color:inherit;text-decoration:none}
  }
  @page{size:letter;margin:0.55in}
</style>
</head>
<body>
<div class="wrap">
  <div class="toolbar"><button type="button" onclick="window.print()">Print / Save as PDF</button></div>
  <h1>Commission + Base Pay</h1>
  <p class="sub" id="subtitle"></p>
  <div class="callout" id="team-callout"></div>
  <div class="stats" id="team-stats"></div>

  <div class="section">
    <h2>Scoreboard</h2>
    <div class="card" style="overflow-x:auto">
      <table id="scoreboard"><thead></thead><tbody></tbody></table>
      <p class="caption"><strong>Base</strong> = weekly base × payout Fridays.
        <strong>Commission</strong> = Software + Marketplace + Advertising − clawbacks.
        <strong>Total pay</strong> = Base + Commission.</p>
    </div>
  </div>

  <div class="section grid2">
    <div class="card">
      <h3 style="color:var(--green);margin-bottom:10px">Up MoM (total pay)</h3>
      <table id="gainers"><thead><tr><th>Rep</th><th>Δ total</th><th>Why</th></tr></thead><tbody></tbody></table>
    </div>
    <div class="card">
      <h3 style="color:var(--red);margin-bottom:10px">Down MoM (total pay)</h3>
      <table id="losers"><thead><tr><th>Rep</th><th>Δ total</th><th>Why</th></tr></thead><tbody></tbody></table>
    </div>
  </div>

  <div class="section"><h2>Per-rep detail</h2><div id="rep-cards"></div></div>
  <div class="section"><h2>Executive summary</h2><div class="card exec" id="exec-summary"></div></div>
  <footer id="footer"></footer>
</div>
<script>
const DATA = ${payload};

function usd(n, d = 0) {
  const sign = n < 0 ? "-" : "";
  return sign + "$" + Math.abs(n).toLocaleString("en-US", { minimumFractionDigits: d, maximumFractionDigits: d });
}
function signed(n, d = 0) {
  const sign = n > 0 ? "+" : n < 0 ? "-" : "";
  return sign + "$" + Math.abs(n).toLocaleString("en-US", { minimumFractionDigits: d, maximumFractionDigits: d });
}
function pct(a, b) {
  if (!b) return a === 0 ? "0%" : "n/a";
  const p = ((a - b) / Math.abs(b)) * 100;
  return (p > 0 ? "+" : "") + p.toFixed(0) + "%";
}
function cls(n, invert) {
  if (invert) { if (n < -50) return "down"; if (n > 50) return "up"; return "flat"; }
  if (n > 50) return "up"; if (n < -50) return "down"; return "flat";
}

const { curr, prior, prior2, reps } = DATA;
const hasPrior2 = !!prior2;

const enriched = reps.map((r) => {
  const priorBase = r.weeklyBase * prior.payoutWeeks;
  const currBase = r.weeklyBase * curr.payoutWeeks;
  const prior2Base = hasPrior2 ? r.weeklyBase * prior2.payoutWeeks : 0;
  const priorTotal = r.prior.payout + priorBase;
  const currTotal = r.curr.payout + currBase;
  const prior2Total = hasPrior2 ? r.prior2.payout + prior2Base : 0;
  const priorWeekly = r.prior.payout / prior.payoutWeeks + r.weeklyBase;
  const currWeekly = r.curr.payout / curr.payoutWeeks + r.weeklyBase;
  const prior2Weekly = hasPrior2 ? r.prior2.payout / prior2.payoutWeeks + r.weeklyBase : currWeekly;
  const weeks = hasPrior2 ? [prior2Weekly, priorWeekly, currWeekly] : [priorWeekly, currWeekly];
  const avgWeekly = weeks.reduce((a, b) => a + b, 0) / weeks.length;
  const projectedAnnual = avgWeekly * 52;
  const currAnnualized = currWeekly * 52;
  const priorAnnualized = priorWeekly * 52;
  return {
    ...r, priorBase, currBase, prior2Base, priorTotal, currTotal, prior2Total,
    priorWeekly, currWeekly, prior2Weekly, avgWeekly, projectedAnnual,
    currAnnualized, priorAnnualized,
    annualDeltaMoM: currAnnualized - priorAnnualized,
    deltaTotal: currTotal - priorTotal,
    deltaComm: r.curr.payout - r.prior.payout,
  };
}).sort((a, b) => b.currTotal - a.currTotal);

const team = (key) => enriched.reduce((s, r) => s + r[key], 0);
const teamPriorComm = enriched.reduce((s, r) => s + r.prior.payout, 0);
const teamCurrComm = enriched.reduce((s, r) => s + r.curr.payout, 0);
const teamPrior2Comm = hasPrior2 ? enriched.reduce((s, r) => s + r.prior2.payout, 0) : 0;
const teamPriorBase = enriched.reduce((s, r) => s + r.priorBase, 0);
const teamCurrBase = enriched.reduce((s, r) => s + r.currBase, 0);
const teamPrior2Base = hasPrior2 ? enriched.reduce((s, r) => s + r.prior2Base, 0) : 0;
const teamPriorTotal = teamPriorComm + teamPriorBase;
const teamCurrTotal = teamCurrComm + teamCurrBase;
const teamPrior2Total = teamPrior2Comm + teamPrior2Base;
const teamDeltaTotal = teamCurrTotal - teamPriorTotal;
const teamDeltaComm = teamCurrComm - teamPriorComm;

document.getElementById("subtitle").textContent =
  curr.label + " vs " + prior.label + (hasPrior2 ? " (trend includes " + prior2.label + ")" : "") +
  " · " + enriched.length + " plan reps · Base = weekly base × payout Fridays";

document.getElementById("team-callout").textContent =
  curr.label + " team total pay was " + usd(teamCurrTotal, 0) + " vs " + usd(teamPriorTotal, 0) + " in " + prior.label +
  " (" + signed(teamDeltaTotal) + " / " + pct(teamCurrTotal, teamPriorTotal) + "). Commission moved " +
  signed(teamDeltaComm) + " (" + usd(teamPriorComm, 0) + " → " + usd(teamCurrComm, 0) + ")." +
  (hasPrior2 ? " Vs " + prior2.label + ", commission is " + signed(teamCurrComm - teamPrior2Comm) + " (" + usd(teamPrior2Comm, 0) + ")." : "");

document.getElementById("team-stats").innerHTML = [
  { label: curr.label + " total pay", value: usd(teamCurrTotal), cls: "" },
  { label: "Δ total pay vs " + prior.label.split(" ")[0], value: signed(teamDeltaTotal) + " (" + pct(teamCurrTotal, teamPriorTotal) + ")", cls: teamDeltaTotal >= 0 ? "up" : "down" },
  { label: curr.label + " commission", value: usd(teamCurrComm), cls: "" },
  { label: "Team cycle base", value: usd(teamCurrBase), cls: "" },
].map((s) => '<div class="stat"><div class="label">' + s.label + '</div><div class="value ' + s.cls + '">' + s.value + '</div></div>').join("");

document.querySelector("#scoreboard thead").innerHTML =
  "<tr><th>Rep</th><th>Base (cycle)</th><th>" + prior.label.split(" ")[0] + " commission</th><th>" + curr.label.split(" ")[0] +
  " commission</th><th>Δ commission</th><th>" + prior.label.split(" ")[0] + " total pay</th><th>" + curr.label.split(" ")[0] +
  " total pay</th><th>Δ total pay</th><th>Δ %</th></tr>";

document.querySelector("#scoreboard tbody").innerHTML = enriched.map((r) =>
  '<tr class="' + cls(r.deltaTotal) + '"><td>' + r.name + '</td><td>' + usd(r.currBase) + '</td><td>' + usd(r.prior.payout) +
  '</td><td><strong>' + usd(r.curr.payout) + '</strong></td><td class="delta-hl">' + signed(r.deltaComm) +
  '</td><td class="total-pay">' + usd(r.priorTotal) + '</td><td class="total-pay">' + usd(r.currTotal) +
  '</td><td class="delta-hl">' + signed(r.deltaTotal) + '</td><td class="delta-hl">' + pct(r.currTotal, r.priorTotal) + '</td></tr>'
).join("") +
  '<tr><td><strong>Team</strong></td><td><strong>' + usd(teamCurrBase) + '</strong></td><td><strong>' + usd(teamPriorComm) +
  '</strong></td><td><strong>' + usd(teamCurrComm) + '</strong></td><td class="delta-hl"><strong>' + signed(teamDeltaComm) +
  '</strong></td><td class="total-pay"><strong>' + usd(teamPriorTotal) + '</strong></td><td class="total-pay"><strong>' +
  usd(teamCurrTotal) + '</strong></td><td class="delta-hl"><strong>' + signed(teamDeltaTotal) +
  '</strong></td><td class="delta-hl"><strong>' + pct(teamCurrTotal, teamPriorTotal) + '</strong></td></tr>';

const gainers = enriched.filter((r) => r.deltaTotal > 50).sort((a, b) => b.deltaTotal - a.deltaTotal);
const losers = enriched.filter((r) => r.deltaTotal < -50).sort((a, b) => a.deltaTotal - b.deltaTotal);
function moverRows(list) {
  return list.map((r) => '<tr><td><strong>' + r.short + '</strong></td><td>' + signed(r.deltaTotal) +
    '</td><td class="muted" style="text-align:left">' + r.note + '</td></tr>').join("");
}
document.querySelector("#gainers tbody").innerHTML = moverRows(gainers) || '<tr><td colspan="3" class="muted">None above +$50</td></tr>';
document.querySelector("#losers tbody").innerHTML = moverRows(losers) || '<tr><td colspan="3" class="muted">None below −$50</td></tr>';

const pShort = prior.label.split(" ")[0];
const cShort = curr.label.split(" ")[0];
const p2Short = hasPrior2 ? prior2.label.split(" ")[0] : "";

document.getElementById("rep-cards").innerHTML = enriched.map((r) => {
  const cats = [
    { label: "Software", j: r.prior.software, y: r.curr.software },
    { label: "Marketplace", j: r.prior.marketplace, y: r.curr.marketplace },
    { label: "Advertising", j: r.prior.advertising, y: r.curr.advertising },
    { label: "Clawback", j: r.prior.clawback, y: r.curr.clawback, invert: true },
  ];
  const maxT = Math.max(r.priorTotal, r.currTotal) || 1;
  const trendPills = (hasPrior2 ? [
    { m: p2Short + " total pay", v: r.prior2Total, w: usd(r.prior2Weekly, 0) + "/wk · " + prior2.payoutWeeks + " Fridays" },
  ] : []).concat([
    { m: pShort + " total pay", v: r.priorTotal, w: usd(r.priorWeekly, 0) + "/wk · " + prior.payoutWeeks + " Fridays" },
    { m: cShort + " total pay", v: r.currTotal, w: usd(r.currWeekly, 0) + "/wk · " + curr.payoutWeeks + " Fridays" },
  ]);

  const moversHtml = r.movers.length ? (
    '<div class="movers-title">Top account movers (by |Δ commission|)</div><div style="overflow-x:auto"><table class="movers"><thead><tr>' +
    '<th>Account</th><th>' + pShort + ' GMV</th><th>' + cShort + ' GMV</th><th>' + pShort + ' Ads</th><th>' + cShort +
    ' Ads</th><th>' + pShort + ' Comm</th><th>' + cShort + ' Comm</th><th>Δ Comm</th></tr></thead><tbody>' +
    r.movers.map((m) => '<tr><td class="company">' + m.company + '</td><td>' + usd(m.priorGmv) + '</td><td>' + usd(m.currGmv) +
      '</td><td>' + usd(m.priorAds) + '</td><td>' + usd(m.currAds) + '</td><td>' + usd(m.priorComm, 2) + '</td><td>' +
      usd(m.currComm, 2) + '</td><td class="delta ' + cls(m.deltaComm) + '">' + signed(m.deltaComm, 2) + '</td></tr>').join("") +
    '</tbody></table></div><p class="caption">GMV = Gross Merchandise Value fee billings. Ads = Fixed + Featured billings. Comm = net commission (billings − clawbacks).</p>'
  ) : "";

  return '<div class="card"><div class="card-head"><div><h3>' + r.name + '</h3><div class="role">' + r.role +
    (hasPrior2 ? ' · ' + p2Short + ' commission ' + usd(r.prior2.payout) : '') +
    '</div></div><span class="pill ' + cls(r.deltaTotal) + '">' + signed(r.deltaTotal) + ' total (' + pct(r.currTotal, r.priorTotal) +
    ')</span></div><div class="kpi-row">' +
    '<div class="kpi"><div class="label">' + cShort + ' total pay</div><div class="value ' + cls(r.deltaTotal) + '">' + usd(r.currTotal, 2) + '</div></div>' +
    '<div class="kpi"><div class="label">' + cShort + ' commission</div><div class="value">' + usd(r.curr.payout, 2) + '</div></div>' +
    '<div class="kpi"><div class="label">Cycle base</div><div class="value">' + usd(r.currBase, 2) + '</div></div>' +
    '<div class="kpi"><div class="label">Projected annual</div><div class="value">' + usd(r.projectedAnnual) + '</div></div></div>' +
    '<div class="proj-title">Pay trend &amp; projected annual</div><div class="proj-box"><div class="trend-pills">' +
    trendPills.map((t) => '<div class="trend-pill"><div class="m">' + t.m + '</div><div class="v">' + usd(t.v) +
      '</div><div class="w">' + t.w + '</div></div>').join("") +
    '</div><div class="proj-grid"><div><div class="label">Projected annual (' + (hasPrior2 ? '3' : '2') + '-mo avg)</div><div class="value">' +
    usd(r.projectedAnnual) + '</div></div><div><div class="label">' + cShort + ' run-rate annual</div><div class="value">' +
    usd(r.currAnnualized) + '</div></div><div><div class="label">Δ total pay vs ' + pShort + '</div><div class="value delta ' +
    cls(r.deltaTotal) + '">' + signed(r.deltaTotal) + '</div></div><div><div class="label">Δ annualized vs ' + pShort +
    '</div><div class="value delta ' + cls(r.annualDeltaMoM) + '">' + signed(r.annualDeltaMoM) + '</div></div></div>' +
    '<p class="caption" style="margin-top:10px;margin-bottom:0">Projected annual = avg weekly total (base + commission) × 52. Δ annualized = (current weekly × 52) − (prior weekly × 52).</p></div>' +
    '<div class="legend"><span class="l-base">Base</span><span class="l-comm">Commission</span></div><div class="compare-bars" style="margin-bottom:14px">' +
    '<div><div class="compare-label"><span>' + pShort + '</span><span>' + usd(r.priorTotal) + ' = ' + usd(r.priorBase) + ' base + ' + usd(r.prior.payout) +
    ' commission</span></div><div class="stack-bar"><div class="base" style="width:' + ((r.priorBase / maxT) * 100) +
    '%"></div><div class="comm" style="width:' + ((r.prior.payout / maxT) * 100) + '%"></div></div></div>' +
    '<div><div class="compare-label"><span>' + cShort + '</span><span>' + usd(r.currTotal) + ' = ' + usd(r.currBase) + ' base + ' + usd(r.curr.payout) +
    ' commission</span></div><div class="stack-bar"><div class="base" style="width:' + ((r.currBase / maxT) * 100) +
    '%"></div><div class="comm" style="width:' + ((r.curr.payout / maxT) * 100) + '%"></div></div></div></div>' +
    '<div class="cat-grid">' + cats.map((c) => {
      const d = c.y - c.j;
      return '<div class="cat"><div class="label">' + c.label + '</div><div class="vals">' + usd(c.j) + ' → ' + usd(c.y) +
        '</div><div class="delta ' + cls(d, c.invert) + '">' + signed(d) + '</div></div>';
    }).join("") + '</div>' +
    '<table><thead><tr><th></th><th>Software</th><th>Marketplace</th><th>Advertising</th><th>Clawback</th><th>Commission</th><th>Base</th><th>Total pay</th></tr></thead><tbody>' +
    '<tr><td>' + pShort + '</td><td>' + usd(r.prior.software, 2) + '</td><td>' + usd(r.prior.marketplace, 2) + '</td><td>' +
    usd(r.prior.advertising, 2) + '</td><td>' + usd(r.prior.clawback, 2) + '</td><td>' + usd(r.prior.payout, 2) + '</td><td>' +
    usd(r.priorBase, 2) + '</td><td>' + usd(r.priorTotal, 2) + '</td></tr>' +
    '<tr><td><strong>' + cShort + '</strong></td><td><strong>' + usd(r.curr.software, 2) + '</strong></td><td><strong>' +
    usd(r.curr.marketplace, 2) + '</strong></td><td><strong>' + usd(r.curr.advertising, 2) + '</strong></td><td><strong>' +
    usd(r.curr.clawback, 2) + '</strong></td><td><strong>' + usd(r.curr.payout, 2) + '</strong></td><td><strong>' +
    usd(r.currBase, 2) + '</strong></td><td><strong>' + usd(r.currTotal, 2) + '</strong></td></tr>' +
    '<tr><td class="muted">Δ</td><td class="delta ' + cls(r.curr.software - r.prior.software) + '">' + signed(r.curr.software - r.prior.software) +
    '</td><td class="delta ' + cls(r.curr.marketplace - r.prior.marketplace) + '">' + signed(r.curr.marketplace - r.prior.marketplace) +
    '</td><td class="delta ' + cls(r.curr.advertising - r.prior.advertising) + '">' + signed(r.curr.advertising - r.prior.advertising) +
    '</td><td class="delta ' + cls(r.curr.clawback - r.prior.clawback, true) + '">' + signed(r.curr.clawback - r.prior.clawback) +
    '</td><td class="delta ' + cls(r.deltaComm) + '">' + signed(r.deltaComm) + '</td><td class="muted">' +
    signed(r.currBase - r.priorBase) + '</td><td class="delta ' + cls(r.deltaTotal) + '"><strong>' + signed(r.deltaTotal) +
    '</strong></td></tr></tbody></table>' + moversHtml + '<p class="note">' + r.note + '</p></div>';
}).join("");

const byComm = [...enriched].sort((a, b) => b.curr.payout - a.curr.payout);
const vsPrior2 = hasPrior2
  ? [...enriched].map((r) => ({ ...r, vsP2: r.curr.payout - r.prior2.payout })).sort((a, b) => b.vsP2 - a.vsP2)
  : [];
const best = hasPrior2 ? vsPrior2.filter((r) => r.vsP2 > 100).slice(0, 3) : [];
const worst = hasPrior2 ? [...vsPrior2].filter((r) => r.vsP2 < -100).sort((a, b) => a.vsP2 - b.vsP2).slice(0, 3) : [];

document.getElementById("exec-summary").innerHTML =
  '<div class="highlight"><strong>Bottom line:</strong> ' + cShort + ' commission (' + usd(teamCurrComm) + ') is ' +
  signed(teamDeltaComm) + ' vs ' + pShort +
  (hasPrior2 ? ' and ' + signed(teamCurrComm - teamPrior2Comm) + ' vs ' + p2Short : '') +
  '. Team total pay ' + (teamDeltaTotal >= 0 ? 'rose' : 'slipped') + ' ' + pct(teamCurrTotal, teamPriorTotal) +
  ' MoM on a ' + curr.payoutWeeks + '-Friday base.</div>' +
  '<p><strong>Commission trend</strong></p><table><thead><tr><th>Month</th><th>Payout Fridays</th><th>Team commission</th><th>Team cycle base</th><th>Team total pay</th><th>Δ commission vs prior</th></tr></thead><tbody>' +
  (hasPrior2 ? '<tr><td>' + prior2.label + '</td><td>' + prior2.payoutWeeks + '</td><td>' + usd(teamPrior2Comm) + '</td><td>' +
    usd(teamPrior2Base) + '</td><td>' + usd(teamPrior2Total) + '</td><td class="muted">—</td></tr>' : '') +
  '<tr><td>' + prior.label + '</td><td>' + prior.payoutWeeks + '</td><td>' + usd(teamPriorComm) + '</td><td>' + usd(teamPriorBase) +
  '</td><td>' + usd(teamPriorTotal) + '</td><td class="delta ' + cls(hasPrior2 ? teamPriorComm - teamPrior2Comm : 0) + '">' +
  (hasPrior2 ? signed(teamPriorComm - teamPrior2Comm) + ' (' + pct(teamPriorComm, teamPrior2Comm) + ')' : '—') + '</td></tr>' +
  '<tr><td><strong>' + curr.label + '</strong></td><td>' + curr.payoutWeeks + '</td><td><strong>' + usd(teamCurrComm) +
  '</strong></td><td><strong>' + usd(teamCurrBase) + '</strong></td><td><strong>' + usd(teamCurrTotal) +
  '</strong></td><td class="delta ' + cls(teamDeltaComm) + '"><strong>' + signed(teamDeltaComm) + ' (' +
  pct(teamCurrComm, teamPriorComm) + ')</strong></td></tr></tbody></table>' +
  '<p class="caption">When payout-Friday counts differ, commission is the cleanest MoM comparison; total pay includes base × Fridays.</p>' +
  '<p><strong>' + cShort + ' ranking (by commission)</strong></p><table><thead><tr><th>#</th><th>Rep</th>' +
  (hasPrior2 ? '<th>' + p2Short + '</th>' : '') + '<th>' + pShort + '</th><th>' + cShort + '</th>' +
  (hasPrior2 ? '<th>' + cShort + ' vs ' + p2Short + '</th>' : '') +
  '<th>Projected annual</th></tr></thead><tbody>' +
  byComm.map((r, i) => '<tr><td>' + (i + 1) + '</td><td>' + r.name + '</td>' +
    (hasPrior2 ? '<td>' + usd(r.prior2.payout) + '</td>' : '') +
    '<td>' + usd(r.prior.payout) + '</td><td><strong>' + usd(r.curr.payout) + '</strong></td>' +
    (hasPrior2 ? '<td class="delta ' + cls(r.curr.payout - r.prior2.payout) + '">' + signed(r.curr.payout - r.prior2.payout) + '</td>' : '') +
    '<td>' + usd(r.projectedAnnual) + '</td></tr>').join("") +
  '</tbody></table>' +
  (hasPrior2 ? ('<p><strong>Quarter highlights vs ' + p2Short + '</strong></p><ul>' +
    '<li><strong>Up:</strong> ' + (best.map((r) => r.short + ' ' + signed(r.vsP2)).join('; ') || 'none above +$100') + '</li>' +
    '<li><strong>Down:</strong> ' + (worst.map((r) => r.short + ' ' + signed(r.vsP2)).join('; ') || 'none below −$100') + '</li>' +
    '<li><strong>MoM swing leaders:</strong> ' +
      (gainers[0] ? gainers[0].short + ' ' + signed(gainers[0].deltaTotal) : '—') + ' / ' +
      (losers[0] ? losers[0].short + ' ' + signed(losers[0].deltaTotal) : '—') + '</li></ul>') : '') +
  '<p><strong>Watch into next payout</strong></p><ul>' +
  '<li>Confirm clawbacks / bad-debt write-offs do not double-count accounts already taken.</li>' +
  '<li>Check whether largest |Δ commission| accounts are timing noise or a lasting trend.</li>' +
  '<li>Re-run this HTML automatically via <code>node src/build_report.js</code> after each month closes.</li></ul>';

document.getElementById("footer").textContent =
  "Source: Commission_Report_" + (hasPrior2 ? prior2.fileStub + " / " : "") + prior.fileStub + " / " + curr.fileStub +
  " · Weekly base from config.js · Generated with monthly-commission-report · HiBid / 402 Ventures · Confidential";
</script>
</body>
</html>`;
}

async function buildMomHtml(opts = {}) {
  const monthKey = opts.monthKey || pickMonthKey();
  const priorKey = shiftMonth(monthKey, -1);
  const prior2Key = shiftMonth(monthKey, -2);

  const curr = await loadSummary(monthKey);
  if (!curr) {
    throw new Error(`missing Commission_Report for ${monthKey} — run build_report.js first`);
  }
  const prior = await loadSummary(priorKey);
  if (!prior) {
    throw new Error(`missing prior month Commission_Report for ${priorKey} — need at least 2 months to compare`);
  }
  const prior2 = await loadSummary(prior2Key); // optional

  const movers = await loadMovers(monthKey, priorKey);

  const reps = cfg.SUMMARY_REP_ORDER.map((name) => {
    const weeklyBase = cfg.WEEKLY_BASE[name] || 0;
    const c = curr.byRep[name] || { software: 0, marketplace: 0, advertising: 0, clawback: 0, payout: 0 };
    const p = prior.byRep[name] || { software: 0, marketplace: 0, advertising: 0, clawback: 0, payout: 0 };
    const p2 = (prior2 && prior2.byRep[name]) || { software: 0, marketplace: 0, advertising: 0, clawback: 0, payout: 0 };
    const short = name.split(' ')[0];
    const row = {
      name,
      short,
      role: roleLabel(name),
      weeklyBase,
      curr: c,
      prior: p,
      prior2: p2,
      movers: movers[name] || [],
      note: '',
    };
    row.note = oneLiner(row, prior.label, curr.label);
    return row;
  });

  const data = {
    curr: { label: curr.label, fileStub: curr.fileStub, payoutWeeks: curr.payoutWeeks, ym: curr.ym },
    prior: { label: prior.label, fileStub: prior.fileStub, payoutWeeks: prior.payoutWeeks, ym: prior.ym },
    prior2: prior2
      ? { label: prior2.label, fileStub: prior2.fileStub, payoutWeeks: prior2.payoutWeeks, ym: prior2.ym }
      : null,
    reps,
  };

  const html = buildHtml(data);
  const outName = `MoM_Commission_${curr.fileStub}_vs_${prior.fileStub}.html`;
  const outPath = path.join(OUTPUT_DIR, outName);
  const latestPath = path.join(OUTPUT_DIR, 'MoM_Commission_Base_Pay_latest.html');
  fs.writeFileSync(outPath, html);
  fs.writeFileSync(latestPath, html);

  // Keep the July/June filename working for continuity with earlier shares this month.
  if (curr.fileStub === 'July2026' && prior.fileStub === 'June2026') {
    fs.writeFileSync(path.join(OUTPUT_DIR, 'July_vs_June_2026_Commission_Base_Pay.html'), html);
  }

  return outPath;
}

module.exports = { buildMomHtml };

if (require.main === module) {
  buildMomHtml({ monthKey: process.argv.includes('--month') ? process.argv[process.argv.indexOf('--month') + 1] : undefined })
    .then((p) => {
      console.log(`wrote ${p}`);
      console.log(`  also ${path.join(OUTPUT_DIR, 'MoM_Commission_Base_Pay_latest.html')}`);
    })
    .catch((err) => {
      console.error(err.message || err);
      process.exit(1);
    });
}
