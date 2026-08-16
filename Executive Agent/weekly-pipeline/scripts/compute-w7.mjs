#!/usr/bin/env node
/**
 * Q2 2026 W7 (week ending 2026-05-16) — compute writes-20260517.json
 */
import fs from 'fs';
import path from 'path';
import { pathToFileURL } from 'url';

const SAVED_DIR = 'C:\\Users\\NathanStack\\.claude\\projects\\c--StackAI\\de1a7f70-1010-488c-81e7-5d706843d1e0\\tool-results';
const DATA_DIR = 'C:\\StackAI\\Executive Agent\\weekly-pipeline\\scripts\\data';
const OUT = 'C:\\StackAI\\Executive Agent\\weekly-pipeline\\scripts\\writes-20260517.json';
const EXCELJS = 'C:\\StackAI\\Executive Agent\\revenue\\scripts\\node_modules\\exceljs\\excel.js';
const ExcelJS = (await import(pathToFileURL(EXCELJS).href)).default;

const ARR_FACTOR = 12 * 0.0085;
const Q2_W1_SUN = new Date(2026, 2, 29);
const weekEnds = [];
for (let w = 0; w < 13; w++) {
  const sat = new Date(Q2_W1_SUN);
  sat.setDate(sat.getDate() + w * 7 + 6);
  sat.setHours(23, 59, 59, 999);
  weekEnds.push(sat);
}
const COLS = ['D','E','F','G','H','I','J','K','L','M','N','O','P'];
const MONTH_COLS = ['D','E','F','G','H','I','J','K','L','M','N','O'];

function loadSaved(name) {
  const f = path.join(SAVED_DIR, `mcp-claude_ai_HubSpot-search_crm_objects-${name}.txt`);
  return JSON.parse(fs.readFileSync(f, 'utf8'));
}
function loadData(name) {
  return JSON.parse(fs.readFileSync(path.join(DATA_DIR, name), 'utf8'));
}

// GP open: page1 saved + page2 saved + page3 from disk
const gpOpenP1 = loadSaved('1779027754214');
const gpOpenP2 = loadSaved('1779028156868');
const gpOpenP3 = loadData('gp_open_p3.json');

// NS open: page1 saved + page2 saved + page3 from disk
const nsOpenP1 = loadSaved('1779027760085');
const nsOpenP2 = loadSaved('1779028159210');
const nsOpenP3 = loadData('ns_open_p3.json');

// NS closed-won: page1 saved + page2 from disk
const nsCwP1 = loadSaved('1779027757108');
const nsCwP2 = loadData('ns_cw_p2.json');

// GP closed-won: from disk
const gpCw = loadData('gp_cw.json');

// Restarts closed-won: from disk
const restartsCw = loadData('restarts_cw.json');

function dealsOf(obj) { return (obj.results || []).map(d => d.properties || d); }

const gpOpenAll = [...dealsOf(gpOpenP1), ...dealsOf(gpOpenP2), ...dealsOf(gpOpenP3)];
const nsOpenAll = [...dealsOf(nsOpenP1), ...dealsOf(nsOpenP2), ...dealsOf(nsOpenP3)];
const nsCwAll = [...dealsOf(nsCwP1), ...dealsOf(nsCwP2)];
const gpCwAll = dealsOf(gpCw);
const restartsCwAll = dealsOf(restartsCw);

console.log(`GP closed-won:    ${gpCwAll.length}`);
console.log(`GP open:          ${gpOpenAll.length}`);
console.log(`NS closed-won:    ${nsCwAll.length}`);
console.log(`NS open:          ${nsOpenAll.length}`);
console.log(`Restarts CW:      ${restartsCwAll.length}`);

// =========================================================================
// 1a Row 10 — cumulative ARR by quarter-week
// =========================================================================
function cumByWeek(deals, valueFn) {
  const cum = new Array(13).fill(0);
  for (const d of deals) {
    const close = new Date(d.closedate);
    const v = valueFn(d);
    for (let w = 0; w < 13; w++) {
      if (close <= weekEnds[w]) cum[w] += v;
    }
  }
  return cum;
}

const gpArr = cumByWeek(gpCwAll, d => Number(d.estimated_monthly_credit_card_volume || 0) * ARR_FACTOR);
const nsMrr = cumByWeek(nsCwAll, d => Number(d.amount || 0));
const restartsMrr = cumByWeek(restartsCwAll, d => Number(d.amount || 0));
const nsCount = cumByWeek(nsCwAll, () => 1);
const restartsCount = cumByWeek(restartsCwAll, () => 1);

console.log('\n1a Row 10 (GP $ARR cumulative):');
for (let w = 0; w < 7; w++) console.log(`  W${w+1} (${COLS[w]}): ${Math.round(gpArr[w])}`);

console.log('\n2a Row 10 (NS $MRR cumulative):');
for (let w = 0; w < 7; w++) console.log(`  W${w+1} (${COLS[w]}): ${Math.round(nsMrr[w])}`);

console.log('\n2a Row 11 (Restarts $MRR cumulative):');
for (let w = 0; w < 7; w++) console.log(`  W${w+1} (${COLS[w]}): ${Math.round(restartsMrr[w])}`);

console.log('\n3a Row 11 (NS count cumulative):');
for (let w = 0; w < 7; w++) console.log(`  W${w+1} (${COLS[w]}): ${nsCount[w]}`);

console.log('\n3a Row 12 (Restarts count cumulative):');
for (let w = 0; w < 7; w++) console.log(`  W${w+1} (${COLS[w]}): ${restartsCount[w]}`);

// =========================================================================
// Pipeline by stage snapshot (current week J only)
// =========================================================================
// 1a stages: 1052383395=Engagement (r13), 1052383396=Statements (r14),
//            1052383397=Rate Analysis (r15), 1052383398+1052383399=Onboarding (r16)
const gpStageArr = { '1052383395':0, '1052383396':0, '1052383397':0, '1052383398':0, '1052383399':0 };
let gpExpectedRev = 0;
for (const d of gpOpenAll) {
  const mpv = Number(d.estimated_monthly_credit_card_volume || 0);
  const er = Number(d.expected_revenue || 0);
  const stage = d.dealstage;
  if (stage in gpStageArr) gpStageArr[stage] += mpv * ARR_FACTOR;
  gpExpectedRev += er;
}
const gpEngagementArr   = gpStageArr['1052383395'];
const gpStatementsArr   = gpStageArr['1052383396'];
const gpRateAnalysisArr = gpStageArr['1052383397'];
const gpOnboardingArr   = gpStageArr['1052383398'] + gpStageArr['1052383399'];

console.log('\n1a Pipeline by Stage (col J snapshot, $ARR):');
console.log(`  J13 Engagement:    ${Math.round(gpEngagementArr)}`);
console.log(`  J14 Statements:    ${Math.round(gpStatementsArr)}`);
console.log(`  J15 Rate Analysis: ${Math.round(gpRateAnalysisArr)}`);
console.log(`  J16 Onboarding:    ${Math.round(gpOnboardingArr)}`);
console.log(`  Total $ARR:        ${Math.round(gpEngagementArr+gpStatementsArr+gpRateAnalysisArr+gpOnboardingArr)}`);
console.log(`  Total expected_revenue (MPV potential): ${gpExpectedRev}`);

// 2a/3a stages from NS open
const nsStages = { 'qualifiedtobuy':{mrr:0,count:0},
                   'presentationscheduled':{mrr:0,count:0},
                   'decisionmakerboughtin':{mrr:0,count:0},
                   '1052383553':{mrr:0,count:0} };
for (const d of nsOpenAll) {
  const stage = d.dealstage;
  const amt = Number(d.amount || 0);
  if (stage in nsStages) { nsStages[stage].mrr += amt; nsStages[stage].count += 1; }
}
const discoveryMrr = nsStages['qualifiedtobuy'].mrr;
const freeTrialMrr = nsStages['presentationscheduled'].mrr;
const proposalMrr  = nsStages['decisionmakerboughtin'].mrr;
const onboardingMrr= nsStages['1052383553'].mrr;
const discoveryCt  = nsStages['qualifiedtobuy'].count;
const freeTrialCt  = nsStages['presentationscheduled'].count;
const proposalCt   = nsStages['decisionmakerboughtin'].count;
const onboardingCt = nsStages['1052383553'].count;

console.log('\n2a Pipeline by Stage (col J $MRR):');
console.log(`  J15 Discovery:  ${discoveryMrr}`);
console.log(`  J16 Free Trial: ${freeTrialMrr}`);
console.log(`  J17 Proposal:   ${proposalMrr}`);
console.log(`  J18 Onboarding: ${onboardingMrr}`);

console.log('\n3a Pipeline by Stage (col J counts):');
console.log(`  J16 Discovery:  ${discoveryCt}`);
console.log(`  J17 Free Trial: ${freeTrialCt}`);
console.log(`  J18 Proposal:   ${proposalCt}`);
console.log(`  J19 Onboarding: ${onboardingCt}`);

// =========================================================================
// Ads data: read from weekly-comparisons.xlsx
// =========================================================================
const adsWb = new ExcelJS.Workbook();
await adsWb.xlsx.readFile('C:\\StackAI\\Executive Agent\\revenue\\spreadsheets\\weekly-comparisons.xlsx');
const adsWs = adsWb.getWorksheet('Sheet1');

// Row 69 = week-start Sundays. Find Q2 W1 (3/29/2026) ... W7 (5/10/2026)
// User said: W1=col 15(O), W2=P, W3=Q, W4=R, W5=S, W6=T, W7=U
// Let me verify by reading row 69 across cols 15..22 to confirm
const cellToDate = (c) => {
  let v = c.value;
  if (v == null) return null;
  if (typeof v === 'object' && 'result' in v) v = v.result;
  if (v instanceof Date) return v;
  if (typeof v === 'string') {
    const d = new Date(v);
    if (!isNaN(d.getTime())) return d;
  }
  if (typeof v === 'number') {
    const epoch = new Date(Date.UTC(1899, 11, 30));
    return new Date(epoch.getTime() + v * 86400000);
  }
  return null;
};
console.log('\nweekly-comparisons row 69 (week-start Sundays) cols 13..23:');
for (let c = 13; c <= 23; c++) {
  const cell = adsWs.getCell(69, c);
  const d = cellToDate(cell);
  const colLetter = adsWs.getColumn(c).letter;
  console.log(`  col ${c} (${colLetter}): raw=${JSON.stringify(cell.value)}  asDate=${d ? d.toISOString().slice(0,10) : 'n/a'}`);
}

// Map Q2 weeks to ads columns. We need to find which column has 3/29/2026 in row 69.
// Per parent run, the column for 5/3 was 20(T) and 5/10 was 21(U). So 3/29 = col 14 = N.
// Wait, T=20 (5/3), U=21 (5/10). So Q2 W7 = U=21. Q2 W1 = 21-6 = 15 (O). Let me just trust and verify.
// We'll look up each Q2 week directly.
const Q2_WEEK_SUNDAYS = [];
for (let w = 0; w < 7; w++) {
  const s = new Date(Q2_W1_SUN); s.setDate(s.getDate() + w * 7);
  Q2_WEEK_SUNDAYS.push(s);
}
function findAdsColForDate(targetDate) {
  for (let c = 1; c <= 60; c++) {
    const d = cellToDate(adsWs.getCell(69, c));
    if (d && d.toISOString().slice(0,10) === targetDate.toISOString().slice(0,10)) {
      return c;
    }
  }
  return -1;
}
const adsCols = Q2_WEEK_SUNDAYS.map(d => findAdsColForDate(d));
console.log('\nAds-spreadsheet column for each Q2 week Sunday:');
Q2_WEEK_SUNDAYS.forEach((s, i) => console.log(`  W${i+1} ${s.toISOString().slice(0,10)}: col ${adsCols[i]} (${adsWs.getColumn(adsCols[i]).letter})`));

// Row 86 = Advertising = Fixed; Row 87 = Featured Auctions = Featured. (Wait — confirm)
// User said: Row 86 (Advertising) = Fixed Ad Sales weekly $ → 4a row 11
//             Row 87 (Featured Auctions) = Featured weekly $ → 4a row 10
// Let me read those labels to confirm
console.log('\nweekly-comparisons row labels around 85-90 (col A or B):');
for (let r = 84; r <= 90; r++) {
  console.log(`  row ${r}: A="${adsWs.getCell(r,1).value}"  B="${adsWs.getCell(r,2).value}"`);
}

// Read values per week (Fixed and Featured), convert to $k
function readNumCell(r, c) {
  const v = adsWs.getCell(r, c).value;
  if (v == null) return 0;
  if (typeof v === 'number') return v;
  if (typeof v === 'object' && 'result' in v) return Number(v.result || 0);
  return Number(v) || 0;
}
const fixedWeekly = adsCols.map(c => readNumCell(86, c));   // Advertising
const featuredWeekly = adsCols.map(c => readNumCell(87, c)); // Featured Auctions

console.log('\nAds weekly values (raw $):');
for (let w = 0; w < 7; w++) {
  console.log(`  W${w+1}: Featured=${featuredWeekly[w]}  Fixed=${fixedWeekly[w]}`);
}

// 4a rows: r10=Featured ($k), r11=Fixed ($k)
const featuredK = featuredWeekly.map(v => Number((v/1000).toFixed(2)));
const fixedK = fixedWeekly.map(v => Number((v/1000).toFixed(2)));
console.log('\n4a values ($k):');
for (let w = 0; w < 7; w++) {
  console.log(`  W${w+1} (${COLS[w]}): r10 Featured=${featuredK[w]}  r11 Fixed=${fixedK[w]}`);
}

// =========================================================================
// Monthly bucketing (Thursday-anchor)
// =========================================================================
// Q2 W1..W7. Thursday = Sun + 4 days.
// W1 (3/29) Thu=4/2 → April
// W2 (4/5) Thu=4/9 → April
// W3 (4/12) Thu=4/16 → April
// W4 (4/19) Thu=4/23 → April
// W5 (4/26) Thu=4/30 → April
// W6 (5/3) Thu=5/7 → May
// W7 (5/10) Thu=5/14 → May
// So weeks 1-5 = April, weeks 6-7 = May.
function deltas(cum) {
  const d = []; let prev = 0;
  for (const v of cum) { d.push(v - prev); prev = v; }
  return d;
}
const aprWeeks = [0,1,2,3,4]; // W1..W5
const mayWeeks = [5,6];       // W6..W7

function sumWeeks(arr, idxs) { return idxs.reduce((s,i) => s + arr[i], 0); }

// 1b row 8 (April col G, May col H) in $k from cumulative ARR
const gpDelta = deltas(gpArr);
const aprPayments = sumWeeks(gpDelta, aprWeeks) / 1000;
const mayPayments = sumWeeks(gpDelta, mayWeeks) / 1000;

// 2b row 8 (Net New), row 9 (Restarts) in $k
const nsDelta = deltas(nsMrr);
const restartsDelta = deltas(restartsMrr);
const aprNetNew = sumWeeks(nsDelta, aprWeeks) / 1000;
const mayNetNew = sumWeeks(nsDelta, mayWeeks) / 1000;
const aprRestarts = sumWeeks(restartsDelta, aprWeeks) / 1000;
const mayRestarts = sumWeeks(restartsDelta, mayWeeks) / 1000;

// 3b row 8 (Net New count), row 9 (Restarts count)
const nsCountDelta = deltas(nsCount);
const restartsCountDelta = deltas(restartsCount);
const aprNetNewCt = sumWeeks(nsCountDelta, aprWeeks);
const mayNetNewCt = sumWeeks(nsCountDelta, mayWeeks);
const aprRestartsCt = sumWeeks(restartsCountDelta, aprWeeks);
const mayRestartsCt = sumWeeks(restartsCountDelta, mayWeeks);

// 4b row 8: total weekly = featured + fixed, ÷1000, summed by month
const adsTotalWeekly = featuredWeekly.map((v,i) => v + fixedWeekly[i]);
const aprAds = sumWeeks(adsTotalWeekly, aprWeeks) / 1000;
const mayAds = sumWeeks(adsTotalWeekly, mayWeeks) / 1000;

// =========================================================================
// Summary cells
// =========================================================================
const W7 = 6; // index for col J
const E10 = nsCount[W7]; // 3a R11 current week (cumulative net-new count Q2 thru W7)
const E11 = nsMrr[W7] / 1000; // 2a R10 current week / 1000
const E12 = gpExpectedRev / 1000;
const E13 = gpArr[W7] / 1000;
const E14 = adsTotalWeekly.reduce((a,b)=>a+b,0) / 1000; // 4a R12 sum D..J
const E15 = featuredWeekly.reduce((a,b)=>a+b,0) / 1000;
const E16 = fixedWeekly.reduce((a,b)=>a+b,0) / 1000;
const L10 = discoveryCt + freeTrialCt + proposalCt + onboardingCt;
const L11 = (discoveryMrr + freeTrialMrr + proposalMrr + onboardingMrr) / 1000;
const L12 = E12;
const L13 = (gpEngagementArr + gpStatementsArr + gpRateAnalysisArr + gpOnboardingArr) / 1000;

console.log('\nSummary E:');
console.log(`  E10 = ${E10}`);
console.log(`  E11 = ${E11.toFixed(2)}`);
console.log(`  E12 = ${E12.toFixed(2)}`);
console.log(`  E13 = ${E13.toFixed(2)}`);
console.log(`  E14 = ${E14.toFixed(2)}`);
console.log(`  E15 = ${E15.toFixed(2)}`);
console.log(`  E16 = ${E16.toFixed(2)}`);
console.log(`  L10 = ${L10}`);
console.log(`  L11 = ${L11.toFixed(2)}`);
console.log(`  L12 = ${L12.toFixed(2)}`);
console.log(`  L13 = ${L13.toFixed(2)}`);

// =========================================================================
// Build spec
// =========================================================================
const round2 = v => Number(Number(v).toFixed(2));
const spec = {
  _comment: 'Generated 2026-05-17 for Q2 W7 (week of 2026-05-10..16). Cumulative through W7; pipeline-by-stage snapshot current week (J) only.',
};
// 1a — row 10 D..J (raw $ARR); J13..J16 stage snapshot (raw $ARR)
spec['1a. Payments Pipeline'] = {};
for (let w = 0; w < 7; w++) spec['1a. Payments Pipeline'][`${COLS[w]}10`] = Math.round(gpArr[w]);
spec['1a. Payments Pipeline']['J13'] = Math.round(gpEngagementArr);
spec['1a. Payments Pipeline']['J14'] = Math.round(gpStatementsArr);
spec['1a. Payments Pipeline']['J15'] = Math.round(gpRateAnalysisArr);
spec['1a. Payments Pipeline']['J16'] = Math.round(gpOnboardingArr);

// 2a — row 10 NS, row 11 Restarts ($MRR raw); J15..J18 stages
spec['2a. Software Pipeline'] = {};
for (let w = 0; w < 7; w++) {
  spec['2a. Software Pipeline'][`${COLS[w]}10`] = round2(nsMrr[w]);
  spec['2a. Software Pipeline'][`${COLS[w]}11`] = round2(restartsMrr[w]);
}
spec['2a. Software Pipeline']['J15'] = round2(discoveryMrr);
spec['2a. Software Pipeline']['J16'] = round2(freeTrialMrr);
spec['2a. Software Pipeline']['J17'] = round2(proposalMrr);
spec['2a. Software Pipeline']['J18'] = round2(onboardingMrr);

// 3a — row 11 NS count, row 12 Restarts count; J16..J19 stages
spec['3a. Customer Pipeline'] = {};
for (let w = 0; w < 7; w++) {
  spec['3a. Customer Pipeline'][`${COLS[w]}11`] = nsCount[w];
  spec['3a. Customer Pipeline'][`${COLS[w]}12`] = restartsCount[w];
}
spec['3a. Customer Pipeline']['J16'] = discoveryCt;
spec['3a. Customer Pipeline']['J17'] = freeTrialCt;
spec['3a. Customer Pipeline']['J18'] = proposalCt;
spec['3a. Customer Pipeline']['J19'] = onboardingCt;

// 4a — row 10 Featured $k, row 11 Fixed $k
spec['4a. Ads Results'] = {};
for (let w = 0; w < 7; w++) {
  spec['4a. Ads Results'][`${COLS[w]}10`] = round2(featuredK[w]);
  spec['4a. Ads Results'][`${COLS[w]}11`] = round2(fixedK[w]);
}

// Monthly — Xb tabs. G=April, H=May
spec['1b. Payments YTD'] = { G8: round2(aprPayments), H8: round2(mayPayments) };
spec['2b. Software YTD'] = {
  G8: round2(aprNetNew),  H8: round2(mayNetNew),
  G9: round2(aprRestarts), H9: round2(mayRestarts),
};
spec['3b. Customers - YTD'] = {
  G8: aprNetNewCt, H8: mayNetNewCt,
  G9: aprRestartsCt, H9: mayRestartsCt,
};
spec['4b. Ads YTD Results'] = { G8: round2(aprAds), H8: round2(mayAds) };

// Summary
spec['Summary'] = {
  E10: E10,
  E11: round2(E11),
  E12: round2(E12),
  E13: round2(E13),
  E14: round2(E14),
  E15: round2(E15),
  E16: round2(E16),
  L10: L10,
  L11: round2(L11),
  L12: round2(L12),
  L13: round2(L13),
};

fs.writeFileSync(OUT, JSON.stringify(spec, null, 2));
console.log(`\nWrote ${OUT}`);
