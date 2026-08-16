/**
 * Sync the `Summary` tab from current-week values across section tabs.
 *
 *   E10 (Net New Sellers QTD)        ← '3a. Customer Pipeline' Row 11 current-week col
 *   E11 (New Software MRR QTD $k)    ← '2a. Software Pipeline' Row 10 current-week col / 1000
 *   E12 (Monthly GMV Potential $k)   ← sum of `expected_revenue` for open Global Payments deals / 1000
 *   E13 (Global Payments ARR QTD $k) ← '1a. Payments Pipeline' Row 10 current-week col / 1000
 *   E14 (Total Ad Sales $k QTD)      ← '4a. Ads Results' R12 quarter-total cell (R12)
 *   E15 (Featured Ad Sales $k QTD)   ← sum '4a' Row 10 weekly D..current
 *   E16 (Fixed Ad Sales $k QTD)      ← sum '4a' Row 11 weekly D..current
 *
 *   L10..L13 = current-week total pipeline from each section's Total Pipeline row
 *   L14..L16 stay '-' (Ads has no pipeline tracking)
 *
 * Targets (F10..F16) are written on quarter-start from each section's D5/D4 cell — we leave
 * them alone here unless missing. F-cells with values are skipped on subsequent runs.
 */
import { dealsInPipeline, num } from './hubspot.mjs';
import { readValue, writeNumber, quarterWeekColumns } from './workbook.mjs';

const SHEET = 'Summary';

export async function syncSummary(wb, ctx, changes) {
  const { token, mapping, currentWeekIndex, dryRun } = ctx;
  const ws = wb.getWorksheet(SHEET);
  if (!ws) throw new Error(`Missing sheet: ${SHEET}`);
  const cols = quarterWeekColumns('D');
  const col = cols[currentWeekIndex];

  // --- E column (QTD values) ---
  const ws1a = wb.getWorksheet('1a. Payments Pipeline');
  const ws2a = wb.getWorksheet('2a. Software Pipeline');
  const ws3a = wb.getWorksheet('3a. Customer Pipeline');
  const ws4a = wb.getWorksheet('4a. Ads Results');

  const v3aR11 = Number(readValue(ws3a.getCell(`${col}11`)) || 0);
  const v2aR10 = Number(readValue(ws2a.getCell(`${col}10`)) || 0);
  const v1aR10 = Number(readValue(ws1a.getCell(`${col}10`)) || 0);

  writeNumber(ws, 'E10', v3aR11, changes, { dryRun });                 // Net New Sellers count
  writeNumber(ws, 'E11', Number((v2aR10 / 1000).toFixed(3)), changes, { dryRun }); // Software $k MRR
  writeNumber(ws, 'E13', Number((v1aR10 / 1000).toFixed(3)), changes, { dryRun }); // Payments $k ARR

  // E12: Monthly GMV Potential — sum of `expected_revenue` over open Global Payments deals
  const gp = mapping.pipelines.globalPayments;
  const openGp = await dealsInPipeline(token, {
    pipelineId: gp.id,
    stages: gp.openStages,
    properties: [mapping.properties.monthlyGmvPotential],
  });
  let gmvSum = 0;
  for (const d of openGp) gmvSum += num(d.properties[mapping.properties.monthlyGmvPotential]);
  writeNumber(ws, 'E12', Number((gmvSum / 1000).toFixed(3)), changes, { dryRun });

  // E14: Total Ad Sales QTD — read 4a R12 quarter-total cell. The R12 cell in 4a sums D12:P12.
  const adsTotalCell = readValue(ws4a.getCell('R12'));
  writeNumber(ws, 'E14', adsTotalCell == null ? null : Number(Number(adsTotalCell).toFixed(3)), changes, { dryRun });

  // E15/E16: Featured + Fixed cumulative through current week
  let featCum = 0, fixCum = 0;
  for (let w = 0; w <= currentWeekIndex; w++) {
    featCum += Number(readValue(ws4a.getCell(`${cols[w]}10`)) || 0);
    fixCum  += Number(readValue(ws4a.getCell(`${cols[w]}11`)) || 0);
  }
  writeNumber(ws, 'E15', Number(featCum.toFixed(3)), changes, { dryRun });
  writeNumber(ws, 'E16', Number(fixCum.toFixed(3)), changes, { dryRun });

  // --- L column (current-week Total Pipeline) ---
  const v3aTP = Number(readValue(ws3a.getCell(`${col}20`)) || 0); // 3a R20 = Total Pipeline (counts)
  const v2aTP = Number(readValue(ws2a.getCell(`${col}19`)) || 0); // 2a R19 = Total Pipeline ($MRR)
  const v1aTP = Number(readValue(ws1a.getCell(`${col}17`)) || 0); // 1a R17 = Total Pipeline ($ARR)

  writeNumber(ws, 'L10', v3aTP, changes, { dryRun });
  writeNumber(ws, 'L11', Number((v2aTP / 1000).toFixed(3)), changes, { dryRun });
  writeNumber(ws, 'L12', Number((gmvSum / 1000).toFixed(3)), changes, { dryRun }); // same as E12 source
  writeNumber(ws, 'L13', Number((v1aTP / 1000).toFixed(3)), changes, { dryRun });
  // L14..L16 stay "-" (Ads — no pipeline tracking yet)

  return { section: 'Summary' };
}
