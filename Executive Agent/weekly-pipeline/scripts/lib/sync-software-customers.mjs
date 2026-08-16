/**
 * Sync `2a. Software Pipeline` + `3a. Customer Pipeline` together (shared HubSpot queries).
 *
 * 2a (Software, $MRR):
 *   - Row 10 D:P — cumulative $MRR Net New (New Seller pipeline closed-won)
 *   - Row 11 D:P — cumulative $MRR Restarts (Restarts pipeline closed-won)
 *   - Rows 15–18 — current-week open pipeline by stage (New Seller only)
 *
 * 3a (Customers, count):
 *   - Row 11 D:P — cumulative count Net New
 *   - Row 12 D:P — cumulative count Restarts
 *   - Rows 16–19 — current-week open pipeline by stage (count, New Seller only)
 */
import { dealsInPipeline, num } from './hubspot.mjs';
import { writeNumber, quarterWeekColumns } from './workbook.mjs';

const SOFTWARE_SHEET = '2a. Software Pipeline';
const CUSTOMER_SHEET = '3a. Customer Pipeline';

export async function syncSoftwareAndCustomers(wb, ctx, changes) {
  const { token, mapping, weeks, currentWeekIndex, dryRun } = ctx;
  const ns = mapping.pipelines.newSeller;
  const rs = mapping.pipelines.restarts;
  const props = [mapping.properties.dealStage, mapping.properties.closeDate, mapping.properties.amount];
  const wsSW = wb.getWorksheet(SOFTWARE_SHEET);
  const wsCS = wb.getWorksheet(CUSTOMER_SHEET);
  if (!wsSW) throw new Error(`Missing sheet: ${SOFTWARE_SHEET}`);
  if (!wsCS) throw new Error(`Missing sheet: ${CUSTOMER_SHEET}`);
  const cols = quarterWeekColumns('D');

  const closedRange = {
    property: mapping.properties.closeDate,
    gte: weeks[0].weekSunday,
    lte: weeks[currentWeekIndex].weekSaturdayEnd,
  };

  // --- Closed-won queries ---
  const nsClosed = await dealsInPipeline(token, {
    pipelineId: ns.id,
    stages: [ns.stages.closedWon],
    dateFilter: closedRange,
    properties: props,
  });
  const rsClosed = await dealsInPipeline(token, {
    pipelineId: rs.id,
    stages: [rs.stages.closedWon],
    dateFilter: closedRange,
    properties: props,
  });

  // Cumulative through each week-end (both $MRR and count)
  for (let w = 0; w <= currentWeekIndex; w++) {
    const cutoff = weeks[w].weekSaturdayEnd.getTime();
    let nsArr = 0, nsCnt = 0, rsArr = 0, rsCnt = 0;
    for (const d of nsClosed) {
      const cd = Number(d.properties[mapping.properties.closeDate]);
      if (cd && cd <= cutoff) { nsArr += num(d.properties[mapping.properties.amount]); nsCnt++; }
    }
    for (const d of rsClosed) {
      const cd = Number(d.properties[mapping.properties.closeDate]);
      if (cd && cd <= cutoff) { rsArr += num(d.properties[mapping.properties.amount]); rsCnt++; }
    }
    // 2a Software: Row 10 = Net New $MRR, Row 11 = Restarts $MRR
    writeNumber(wsSW, `${cols[w]}10`, Math.round(nsArr), changes, { dryRun });
    writeNumber(wsSW, `${cols[w]}11`, Math.round(rsArr), changes, { dryRun });
    // 3a Customers: Row 11 = Net New count, Row 12 = Restarts count
    writeNumber(wsCS, `${cols[w]}11`, nsCnt, changes, { dryRun });
    writeNumber(wsCS, `${cols[w]}12`, rsCnt, changes, { dryRun });
  }

  // --- Open pipeline snapshot (New Seller only) — current week ---
  const nsOpen = await dealsInPipeline(token, {
    pipelineId: ns.id,
    stages: ns.openStages,
    properties: props,
  });
  const byStageMRR = new Map();
  const byStageCount = new Map();
  for (const d of nsOpen) {
    const stage = d.properties[mapping.properties.dealStage];
    const mrr = num(d.properties[mapping.properties.amount]);
    byStageMRR.set(stage, (byStageMRR.get(stage) || 0) + mrr);
    byStageCount.set(stage, (byStageCount.get(stage) || 0) + 1);
  }

  const col = cols[currentWeekIndex];
  // 2a stages: 15=Discovery, 16=Free Trial, 17=Proposal, 18=Onboarding
  // 3a stages: 16=Discovery, 17=Free Trial, 18=Proposal, 19=Onboarding
  const stageMapping = [
    { stage: ns.stages.discovery,  swRow: 15, csRow: 16 },
    { stage: ns.stages.freeTrial,  swRow: 16, csRow: 17 },
    { stage: ns.stages.proposal,   swRow: 17, csRow: 18 },
    { stage: ns.stages.onboarding, swRow: 18, csRow: 19 },
  ];
  for (const { stage, swRow, csRow } of stageMapping) {
    const mrr = byStageMRR.get(stage) || 0;
    const cnt = byStageCount.get(stage) || 0;
    writeNumber(wsSW, `${col}${swRow}`, Math.round(mrr), changes, { dryRun });
    writeNumber(wsCS, `${col}${csRow}`, cnt, changes, { dryRun });
  }

  return {
    section: 'Software+Customers',
    newSellerClosed: nsClosed.length,
    restartsClosed: rsClosed.length,
    newSellerOpen: nsOpen.length,
  };
}
