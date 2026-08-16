/**
 * Sync `1a. Payments Pipeline`:
 *   - Row 10 D:P  — cumulative $ARR closed-won through each week (refresh all weeks Q1..current)
 *   - Rows 13–16 — current-week snapshot of open deals by stage (Engagement/Statements/Rate Analysis/Onboarding)
 *
 * Computation: $ARR = estimated_monthly_credit_card_volume × 12 × 0.0085
 */
import { dealsInPipeline, num } from './hubspot.mjs';
import { writeNumber, quarterWeekColumns } from './workbook.mjs';

const SHEET = '1a. Payments Pipeline';

export async function syncPayments(wb, ctx, changes) {
  const { token, mapping, weeks, currentWeekIndex, dryRun } = ctx;
  const p = mapping.pipelines.globalPayments;
  const props = [mapping.properties.dealStage, mapping.properties.closeDate, mapping.properties.monthlyProcessingVolume];
  const ws = wb.getWorksheet(SHEET);
  if (!ws) throw new Error(`Missing sheet: ${SHEET}`);
  const cols = quarterWeekColumns('D'); // D..P

  const arrFromMpv = (mpv) => mpv * mapping.conversion.paymentsArrFromMpv.monthsPerYear * mapping.conversion.paymentsArrFromMpv.takeRate;

  // 1. Closed-won deals in this quarter (closedate >= Q1 Sunday, closedate <= current week end)
  const closedRange = {
    property: mapping.properties.closeDate,
    gte: weeks[0].weekSunday,
    lte: weeks[currentWeekIndex].weekSaturdayEnd,
  };
  const closedDeals = await dealsInPipeline(token, {
    pipelineId: p.id,
    stages: [p.stages.closedWon],
    dateFilter: closedRange,
    properties: props,
  });

  // Cumulative through each week-end
  for (let w = 0; w <= currentWeekIndex; w++) {
    const cutoff = weeks[w].weekSaturdayEnd.getTime();
    let arrCum = 0;
    for (const d of closedDeals) {
      const cd = Number(d.properties[mapping.properties.closeDate]);
      if (cd && cd <= cutoff) {
        arrCum += arrFromMpv(num(d.properties[mapping.properties.monthlyProcessingVolume]));
      }
    }
    writeNumber(ws, `${cols[w]}10`, Math.round(arrCum), changes, { dryRun });
  }

  // 2. Open pipeline snapshot — current week only
  const openDeals = await dealsInPipeline(token, {
    pipelineId: p.id,
    stages: p.openStages,
    properties: props,
  });
  const byStage = new Map();
  for (const d of openDeals) {
    const stage = d.properties[mapping.properties.dealStage];
    const arr = arrFromMpv(num(d.properties[mapping.properties.monthlyProcessingVolume]));
    byStage.set(stage, (byStage.get(stage) || 0) + arr);
  }
  const col = cols[currentWeekIndex];
  // Rows: 13=Engagement, 14=Statements, 15=Rate Analysis, 16=Onboarding
  // Installation (1052383399) is folded into Onboarding bucket if any deals are there;
  // adjust if you prefer to track separately.
  const stageToRow = {
    [p.stages.engagement]:   13,
    [p.stages.statements]:   14,
    [p.stages.rateAnalysis]: 15,
    [p.stages.onboarding]:   16,
    [p.stages.installation]: 16, // fold into Onboarding
  };
  const rowSums = { 13: 0, 14: 0, 15: 0, 16: 0 };
  for (const [stage, arr] of byStage) {
    const row = stageToRow[stage];
    if (row) rowSums[row] += arr;
  }
  for (const row of [13, 14, 15, 16]) {
    writeNumber(ws, `${col}${row}`, Math.round(rowSums[row]), changes, { dryRun });
  }

  return {
    section: 'Payments',
    closedDealsCount: closedDeals.length,
    openDealsCount: openDeals.length,
  };
}
