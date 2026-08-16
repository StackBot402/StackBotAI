/**
 * Build script for atx-discount-tracking.xlsx (clean rebuild).
 *
 * Reads atx-discount-tracking.OLD.xlsx (the prior live file, renamed before this script runs)
 * Writes  atx-discount-tracking.xlsx with 4 sheets: Config, Locations, MonthlyData, WideView.
 *
 * Run from sales/atx-discount/_build/ via: node build.js
 */

const XLSX = require('../../marketplace-churn-report/node_modules/xlsx');
const path = require('path');
const fs = require('fs');

const FOLDER = path.join(__dirname, '..');
const SRC = path.join(FOLDER, 'atx-discount-tracking.OLD.xlsx');
const OUT = path.join(FOLDER, 'atx-discount-tracking.xlsx');

const STANDARD_DISCOUNT_PCT = 0.15;
const ACH_DISCOUNT_PCT = 0.015;
const ACH_RECIPIENT_ID = '001PP00000fEGRvYAO'; // ATX Auctions Orlando-North

// --------------------------------------------------------------------------
// 1. PARSE SOURCE WORKBOOK
// --------------------------------------------------------------------------

const src = XLSX.readFile(SRC, { cellFormula: false, raw: true });

function rows(sheetName) {
  const ws = src.Sheets[sheetName];
  if (!ws) throw new Error(`Missing sheet: ${sheetName}`);
  return XLSX.utils.sheet_to_json(ws, { header: 1, defval: '', raw: true });
}

function num(v) {
  if (v === '' || v === null || v === undefined) return null;
  const n = Number(v);
  if (!Number.isFinite(n) || n === 0) return null;
  return n;
}

// Each entry: { customer_id, location_name, year_month, gross, notes, source_year, source_status }
const monthlyEntries = [];

// Active vs disabled / inactive set, derived from where each row appears
// Map: customer_id -> { 2024_status, 2025_status, 2026_status, names: [{year, name}], prorate2025, prorate2026 }
const seen = new Map();

function ensureCustomer(id) {
  if (!seen.has(id)) {
    seen.set(id, { id, names: [], statuses: {} });
  }
  return seen.get(id);
}

// ---- 2024 sheet ----
{
  const r = rows('ATX Discount 2024');
  // Layout: A=customer_id, B=location, C=Aug, D=Sept Prorate Credit, E=Sept, F=Oct, G=Nov, H=Dec
  // Active rows: 4..35 (1-indexed) -> array indices 3..34
  // Disabled marker at row 38 ('Disabled Accounts')
  // Disabled row 39 -> index 38: Winter Haven
  let inDisabled = false;
  for (let i = 3; i < r.length; i++) {
    const row = r[i];
    const a = String(row[0] || '').trim();
    const b = String(row[1] || '').trim();
    if (!a && !b) continue;
    if (/^Disabled\b/i.test(a)) { inDisabled = true; continue; }
    if (!a || !b) continue;
    const cust = ensureCustomer(a);
    cust.names.push({ year: 2024, name: b });
    cust.statuses[2024] = inDisabled ? 'churned' : 'active';

    const aug = num(row[2]);
    const septProrate = num(row[3]);
    const sept = num(row[4]);
    const oct = num(row[5]);
    const nov = num(row[6]);
    const dec = num(row[7]);

    if (aug !== null) monthlyEntries.push({ customer_id: a, year_month: '2024-08', gross: aug, notes: '', source_year: 2024 });
    if (sept !== null) {
      const notes = septProrate !== null ? `Includes Sept prorate credit of $${septProrate.toFixed(2)} from old sheet` : '';
      monthlyEntries.push({ customer_id: a, year_month: '2024-09', gross: sept, notes, source_year: 2024 });
    } else if (septProrate !== null) {
      // Prorate but no Sept gross → record prorate alone
      monthlyEntries.push({ customer_id: a, year_month: '2024-09', gross: septProrate, notes: 'Sept prorate credit only (no full-month gross in old sheet)', source_year: 2024 });
    }
    if (oct !== null) monthlyEntries.push({ customer_id: a, year_month: '2024-10', gross: oct, notes: '', source_year: 2024 });
    if (nov !== null) monthlyEntries.push({ customer_id: a, year_month: '2024-11', gross: nov, notes: '', source_year: 2024 });
    if (dec !== null) monthlyEntries.push({ customer_id: a, year_month: '2024-12', gross: dec, notes: '', source_year: 2024 });
  }
}

// ---- 2025 sheet ----
{
  const r = rows('ATX Discount 2025');
  // Layout: A=customer_id, B=location, C=1st Month's Prorate, D=Jan ... O=Dec
  // Sept (col K idx 10) and Oct (col L idx 11) entirely empty across all rows.
  let inDisabled = false;
  for (let i = 3; i < r.length; i++) {
    const row = r[i];
    const a = String(row[0] || '').trim();
    const b = String(row[1] || '').trim();
    if (!a && !b) continue;
    if (/^Disabled\b/i.test(a)) { inDisabled = true; continue; }
    if (!a || !b) continue;
    const cust = ensureCustomer(a);
    cust.names.push({ year: 2025, name: b });
    cust.statuses[2025] = inDisabled ? 'churned' : 'active';

    const prorate = num(row[2]);
    const months = [
      ['2025-01', num(row[3])],
      ['2025-02', num(row[4])],
      ['2025-03', num(row[5])],
      ['2025-04', num(row[6])],
      ['2025-05', num(row[7])],
      ['2025-06', num(row[8])],
      ['2025-07', num(row[9])],
      ['2025-08', num(row[10])],
      // Sept idx 11, Oct idx 12 = empty in source
      ['2025-09', num(row[11])],
      ['2025-10', num(row[12])],
      ['2025-11', num(row[13])],
      ['2025-12', num(row[14])],
    ];

    let firstMonthIdx = months.findIndex(m => m[1] !== null);
    for (let mi = 0; mi < months.length; mi++) {
      const [ym, gross] = months[mi];
      if (gross === null) continue;
      const notes = (mi === firstMonthIdx && prorate !== null)
        ? `Includes 1st month prorate of $${prorate.toFixed(2)} from old sheet`
        : '';
      monthlyEntries.push({ customer_id: a, year_month: ym, gross, notes, source_year: 2025 });
    }
    if (firstMonthIdx === -1 && prorate !== null) {
      // Prorate only, no full months yet → store as own row in earliest plausible slot
      monthlyEntries.push({ customer_id: a, year_month: '2025-12', gross: prorate, notes: 'Prorate only (no full month data in 2025 sheet)', source_year: 2025 });
    }
  }
}

// ---- 2026 sheet ----
{
  const r = rows('ATX Discount 2026');
  // Layout: A=customer_id, B=location, C=1st Month's Prorate,
  //   D=January gross, E=Jan ACH (skip),
  //   F=February gross, G=Feb ACH (skip),
  //   H=March Beginning Total (=gross), I=March Discount (skip), J=March New Total (skip), K=March ACH (skip)
  //   L..AC = April..December (we'll grab L,N,P,R,T,V,X,Z = month grosses; alternating columns are ACH which we skip)
  // Active rows 4..39, totals at row 40, "Inactive Locations" header at row 42, inactive rows 43..45.
  let inInactive = false;
  for (let i = 3; i < r.length; i++) {
    const row = r[i];
    const a = String(row[0] || '').trim();
    const b = String(row[1] || '').trim();
    if (!a && !b) continue;
    if (/Payment Discount Total/i.test(b) || /Payment Discount Total/i.test(a)) continue;
    if (/^Inactive\b/i.test(a)) { inInactive = true; continue; }
    if (!a || !b) continue;
    const cust = ensureCustomer(a);
    cust.names.push({ year: 2026, name: b });
    cust.statuses[2026] = inInactive ? 'inactive' : 'active';

    const prorate = num(row[2]);
    const jan = num(row[3]);          // D
    const feb = num(row[5]);          // F
    const mar = num(row[7]);          // H = Beginning Total
    // Apr onwards: L=11, N=13, P=15, R=17, T=19, V=21, X=23, Z=25  → Apr,May,Jun,Jul,Aug,Sep,Oct,Nov; AB=27 → Dec
    // (Each month has a paired ACH col immediately after, which we skip.)
    const monthsAfterMar = [
      ['2026-04', num(row[11])],
      ['2026-05', num(row[13])],
      ['2026-06', num(row[15])],
      ['2026-07', num(row[17])],
      ['2026-08', num(row[19])],
      ['2026-09', num(row[21])],
      ['2026-10', num(row[23])],
      ['2026-11', num(row[25])],
      ['2026-12', num(row[27])],
    ];

    const ordered = [
      ['2026-01', jan],
      ['2026-02', feb],
      ['2026-03', mar],
      ...monthsAfterMar,
    ];

    let firstIdx = ordered.findIndex(m => m[1] !== null);
    for (let mi = 0; mi < ordered.length; mi++) {
      const [ym, gross] = ordered[mi];
      if (gross === null) continue;
      const notes = (mi === firstIdx && prorate !== null)
        ? `Includes 1st month prorate of $${prorate.toFixed(2)} from old sheet`
        : '';
      monthlyEntries.push({ customer_id: a, year_month: ym, gross, notes, source_year: 2026 });
    }
    if (firstIdx === -1 && prorate !== null) {
      monthlyEntries.push({ customer_id: a, year_month: '2026-01', gross: prorate, notes: 'Prorate only', source_year: 2026 });
    }
  }
}

// --------------------------------------------------------------------------
// 2. BUILD CUSTOMER MASTER (Locations sheet)
// --------------------------------------------------------------------------

// Pick canonical location name: most recent year wins, normalized
function canonicalName(cust) {
  const byYear = {};
  for (const n of cust.names) byYear[n.year] = n.name;
  let raw = byYear[2026] || byYear[2025] || byYear[2024] || cust.id;
  // Normalize: ensure "ATX Auctions <X>" prefix where prior sheets used short names
  if (!/^ATX Auctions/i.test(raw)) {
    raw = `ATX Auctions ${raw}`;
  }
  return raw;
}

// Resolve effective status:
//  - active  : present in 2026 active rows OR latest year's status was active
//  - inactive: explicitly listed under "Inactive Locations" in 2026 sheet
//  - churned : last seen before 2026 in disabled section, or simply not in 2026
function resolveStatus(cust, lastMonthSeen) {
  if (cust.statuses[2026] === 'inactive') return 'inactive';
  if (cust.statuses[2026] === 'active') return 'active';
  if (cust.statuses[2025] === 'churned' || cust.statuses[2024] === 'churned') return 'churned';
  if (cust.statuses[2026] === undefined) return 'churned';
  return 'active';
}

// Compute first/last month with data from monthlyEntries
const dataByCust = {};
for (const e of monthlyEntries) {
  if (!dataByCust[e.customer_id]) dataByCust[e.customer_id] = [];
  dataByCust[e.customer_id].push(e.year_month);
}
for (const id of Object.keys(dataByCust)) dataByCust[id].sort();

const locations = [];
for (const cust of seen.values()) {
  const months = dataByCust[cust.id] || [];
  const startedMonth = months[0] || '';
  const lastMonth = months[months.length - 1] || '';
  const status = resolveStatus(cust, lastMonth);
  const endedMonth = (status === 'active') ? '' : lastMonth;
  const idLooksSalesforce = /^001/.test(cust.id);
  const notes = idLooksSalesforce
    ? 'ID looks like Salesforce-style; verify it matches the Chargebee customer record.'
    : '';
  locations.push({
    chargebee_customer_id: cust.id,
    salesforce_id: idLooksSalesforce ? cust.id : '',
    location_name: canonicalName(cust),
    status,
    started_month: startedMonth,
    ended_month: endedMonth,
    discount_pct_override: '',
    notes,
  });
}

// Sort: active first, then inactive, then churned; within each, by location name
const STATUS_RANK = { active: 0, inactive: 1, churned: 2 };
locations.sort((a, b) => {
  const r = STATUS_RANK[a.status] - STATUS_RANK[b.status];
  if (r !== 0) return r;
  return a.location_name.localeCompare(b.location_name);
});

// --------------------------------------------------------------------------
// 3. BUILD MONTHLY DATA (long format) — sort + compute helper values
// --------------------------------------------------------------------------

const locById = Object.fromEntries(locations.map(l => [l.chargebee_customer_id, l]));

monthlyEntries.sort((a, b) => {
  if (a.year_month !== b.year_month) return a.year_month.localeCompare(b.year_month);
  const an = locById[a.customer_id]?.location_name || a.customer_id;
  const bn = locById[b.customer_id]?.location_name || b.customer_id;
  return an.localeCompare(bn);
});

// Pre-compute net per (year_month) so we can compute ACH credit values for Orlando rows
const netByMonth = {};
for (const e of monthlyEntries) {
  const net = e.gross * (1 - STANDARD_DISCOUNT_PCT);
  netByMonth[e.year_month] = (netByMonth[e.year_month] || 0) + net;
}

// --------------------------------------------------------------------------
// 4. BUILD WORKBOOK
// --------------------------------------------------------------------------

const wb = XLSX.utils.book_new();
wb.Workbook = wb.Workbook || {};
wb.Workbook.CalcPr = { fullCalcOnLoad: true };

// helper to set a cell with value + optional formula
function cell(ws, addr, opts) {
  const c = { ...opts };
  if (c.t === undefined) {
    if (typeof c.v === 'number') c.t = 'n';
    else c.t = 's';
  }
  ws[addr] = c;
}
function setRange(ws, range) {
  const existing = ws['!ref'];
  if (!existing) { ws['!ref'] = range; return; }
  const a = XLSX.utils.decode_range(existing);
  const b = XLSX.utils.decode_range(range);
  const merged = {
    s: { r: Math.min(a.s.r, b.s.r), c: Math.min(a.s.c, b.s.c) },
    e: { r: Math.max(a.e.r, b.e.r), c: Math.max(a.e.c, b.e.c) },
  };
  ws['!ref'] = XLSX.utils.encode_range(merged);
}

// ---- 4a. Config sheet ----
{
  const ws = {};
  const rowsData = [
    ['key', 'value', 'notes'],
    ['standard_discount_pct', STANDARD_DISCOUNT_PCT, 'Per-location 15% promotional credit applied each month'],
    ['ach_discount_pct', ACH_DISCOUNT_PCT, 'Additional 1.5% credit on the SUM of all locations\' net'],
    ['ach_recipient_customer_id', ACH_RECIPIENT_ID, 'The single Chargebee customer that receives the ACH credit (Orlando)'],
    ['ach_recipient_label', 'ATX Auctions Orlando-North', 'Display label only; logic uses the ID above'],
  ];
  rowsData.forEach((r, ri) => r.forEach((v, ci) => {
    cell(ws, XLSX.utils.encode_cell({ r: ri, c: ci }), { v, t: typeof v === 'number' ? 'n' : 's' });
  }));
  ws['!ref'] = `A1:C${rowsData.length}`;
  ws['!cols'] = [{ wch: 28 }, { wch: 26 }, { wch: 75 }];
  XLSX.utils.book_append_sheet(wb, ws, 'Config');
}

// ---- 4b. Locations sheet ----
{
  const ws = {};
  const headers = ['chargebee_customer_id', 'salesforce_id', 'location_name', 'status',
                   'started_month', 'ended_month', 'discount_pct_override', 'notes'];
  headers.forEach((h, ci) => cell(ws, XLSX.utils.encode_cell({ r: 0, c: ci }), { v: h, t: 's' }));
  locations.forEach((loc, ri) => {
    const r = ri + 1;
    cell(ws, XLSX.utils.encode_cell({ r, c: 0 }), { v: loc.chargebee_customer_id, t: 's' });
    cell(ws, XLSX.utils.encode_cell({ r, c: 1 }), { v: loc.salesforce_id, t: 's' });
    cell(ws, XLSX.utils.encode_cell({ r, c: 2 }), { v: loc.location_name, t: 's' });
    cell(ws, XLSX.utils.encode_cell({ r, c: 3 }), { v: loc.status, t: 's' });
    cell(ws, XLSX.utils.encode_cell({ r, c: 4 }), { v: loc.started_month, t: 's' });
    cell(ws, XLSX.utils.encode_cell({ r, c: 5 }), { v: loc.ended_month, t: 's' });
    if (loc.discount_pct_override !== '' && loc.discount_pct_override !== null) {
      cell(ws, XLSX.utils.encode_cell({ r, c: 6 }), { v: loc.discount_pct_override, t: 'n' });
    }
    // else: leave column G empty (no cell written). Empty cell → VLOOKUP returns 0 → ISNUMBER(0)=TRUE
    // BUT the discount_pct formula uses ISNUMBER+IF combined to require the value be > 0,
    // so a 0 from an empty cell falls through to the Config default. See MonthlyData column H.
    cell(ws, XLSX.utils.encode_cell({ r, c: 7 }), { v: loc.notes, t: 's' });
  });
  ws['!ref'] = `A1:H${locations.length + 1}`;
  ws['!cols'] = [{ wch: 22 }, { wch: 22 }, { wch: 36 }, { wch: 10 }, { wch: 14 }, { wch: 14 }, { wch: 22 }, { wch: 60 }];
  ws['!freeze'] = { xSplit: 0, ySplit: 1 };
  XLSX.utils.book_append_sheet(wb, ws, 'Locations');
}

const LOCATIONS_END_ROW = locations.length + 1; // 1-indexed last data row

// ---- 4c. MonthlyData sheet ----
{
  const ws = {};
  const headers = [
    'year_month',             // A
    'chargebee_customer_id',  // B
    'location_name',          // C  (formula → Locations)
    'gross_non_renewal_inv',  // D  (manual / from monthly pull — invoices NOT dated on the 1st)
    'gross_unbilled',         // E  (manual / from monthly pull — dim.charge_customer.unbilled_cents)
    'gross_subscription',     // F  (manual / from monthly pull — plan_item_price gross from latest renewal)
    'gross_invoiced',         // G  (= D + E + F for new rows; hardcoded value for historical rows)
    'discount_pct',           // H  (formula → Locations override OR Config)
    'location_discount',      // I  (= G * H)
    'net_after_discount',     // J  (= G - I)
    'ach_credit',             // K  (Orlando: SUMIFS net for this ym * Config.ach; else 0)
    'final_billed',           // L  (= J - K)
    'chargebee_credit_id',    // M  (manual after-the-fact)
    'applied_date',           // N  (manual after-the-fact)
    'notes',                  // O
  ];
  headers.forEach((h, ci) => cell(ws, XLSX.utils.encode_cell({ r: 0, c: ci }), { v: h, t: 's' }));

  monthlyEntries.forEach((e, ri) => {
    const r = ri + 1;            // 0-indexed sheet row
    const xlrow = r + 1;         // 1-indexed for formulas

    cell(ws, `A${xlrow}`, { v: e.year_month, t: 's' });
    cell(ws, `B${xlrow}`, { v: e.customer_id, t: 's' });

    // C: location_name = VLOOKUP customer_id from Locations
    cell(ws, `C${xlrow}`, {
      f: `IFERROR(VLOOKUP(B${xlrow},Locations!$A$2:$C$${LOCATIONS_END_ROW},3,FALSE),"")`,
      v: locById[e.customer_id]?.location_name || '',
      t: 's',
    });

    // D, E, F: bucket breakdown — blank for historical rows (we don't have it).
    //   The monthly process-month workflow populates these for new (post-launch) rows
    //   and replaces G with a `=D+E+F` formula at the same time.
    cell(ws, `D${xlrow}`, { v: '', t: 's' });
    cell(ws, `E${xlrow}`, { v: '', t: 's' });
    cell(ws, `F${xlrow}`, { v: '', t: 's' });

    // G: gross_invoiced — historical: hardcoded value; future rows: =D+E+F
    cell(ws, `G${xlrow}`, { v: e.gross, t: 'n', z: '#,##0.00' });

    // H: discount_pct
    //   Use override iff it's a positive number; otherwise the standard 15% from Config.
    //   ISNUMBER guards against the case where Locations!G is empty (VLOOKUP returns 0)
    //   or contains a stray text value (Excel coerces "" > 0 to TRUE, which would silently
    //   break the discount).
    cell(ws, `H${xlrow}`, {
      f: `IFERROR(IF(AND(ISNUMBER(VLOOKUP(B${xlrow},Locations!$A$2:$G$${LOCATIONS_END_ROW},7,FALSE)),VLOOKUP(B${xlrow},Locations!$A$2:$G$${LOCATIONS_END_ROW},7,FALSE)>0),VLOOKUP(B${xlrow},Locations!$A$2:$G$${LOCATIONS_END_ROW},7,FALSE),Config!$B$2),Config!$B$2)`,
      v: STANDARD_DISCOUNT_PCT,
      t: 'n',
      z: '0.0%',
    });

    // I: location_discount = G * H
    const locDisc = e.gross * STANDARD_DISCOUNT_PCT;
    cell(ws, `I${xlrow}`, {
      f: `G${xlrow}*H${xlrow}`,
      v: locDisc,
      t: 'n',
      z: '#,##0.00',
    });

    // J: net_after_discount = G - I
    const net = e.gross - locDisc;
    cell(ws, `J${xlrow}`, {
      f: `G${xlrow}-I${xlrow}`,
      v: net,
      t: 'n',
      z: '#,##0.00',
    });

    // K: ach_credit = IF(B = Config!B4, SUMIFS(J:J, A:A, A_row) * Config!B3, 0)
    //   For non-Orlando rows this is exactly 0 (skip the SUMIFS for speed).
    const isRecipient = e.customer_id === ACH_RECIPIENT_ID;
    const achVal = isRecipient ? (netByMonth[e.year_month] * ACH_DISCOUNT_PCT) : 0;
    cell(ws, `K${xlrow}`, {
      f: `IF(B${xlrow}=Config!$B$4,SUMIFS(J:J,A:A,A${xlrow})*Config!$B$3,0)`,
      v: achVal,
      t: 'n',
      z: '#,##0.00',
    });

    // L: final_billed = J - K
    cell(ws, `L${xlrow}`, {
      f: `J${xlrow}-K${xlrow}`,
      v: net - achVal,
      t: 'n',
      z: '#,##0.00',
    });

    // M, N: blank slots for after-the-fact attribution
    cell(ws, `M${xlrow}`, { v: '', t: 's' });
    cell(ws, `N${xlrow}`, { v: '', t: 's' });

    // O: notes
    cell(ws, `O${xlrow}`, { v: e.notes || '', t: 's' });
  });

  const lastRow = monthlyEntries.length + 1;
  ws['!ref'] = `A1:O${lastRow}`;
  ws['!cols'] = [
    { wch: 11 }, { wch: 22 }, { wch: 32 },
    { wch: 16 }, { wch: 14 }, { wch: 16 },
    { wch: 14 }, { wch: 11 }, { wch: 14 },
    { wch: 14 }, { wch: 12 }, { wch: 14 },
    { wch: 22 }, { wch: 12 }, { wch: 50 },
  ];
  ws['!freeze'] = { xSplit: 3, ySplit: 1 };
  ws['!autofilter'] = { ref: ws['!ref'] };
  XLSX.utils.book_append_sheet(wb, ws, 'MonthlyData');
}

const MD_LAST_ROW = monthlyEntries.length + 1;

// ---- 4d. WideView sheet ----
{
  // Build month list from data
  const allMonths = Array.from(new Set(monthlyEntries.map(e => e.year_month))).sort();
  // Extend through 2026-12
  const extendedThrough = '2026-12';
  const ymList = [...allMonths];
  if (!ymList.includes(extendedThrough)) {
    const last = ymList[ymList.length - 1];
    let [y, m] = last.split('-').map(Number);
    while (`${y}-${String(m).padStart(2, '0')}` < extendedThrough) {
      m++;
      if (m > 12) { m = 1; y++; }
      const ym = `${y}-${String(m).padStart(2, '0')}`;
      if (!ymList.includes(ym)) ymList.push(ym);
    }
  }

  // Pre-compute lookup: customerId -> ym -> gross
  const grossLookup = {};
  for (const e of monthlyEntries) {
    if (!grossLookup[e.customer_id]) grossLookup[e.customer_id] = {};
    grossLookup[e.customer_id][e.year_month] = (grossLookup[e.customer_id][e.year_month] || 0) + e.gross;
  }
  // For ACH section we already have netByMonth (from earlier)

  const ws = {};
  let r = 0;

  function writeTitle(text) {
    cell(ws, XLSX.utils.encode_cell({ r, c: 0 }), { v: text, t: 's' });
    r++;
  }
  function writeBlank() { r++; }
  function writeHeaderRow() {
    cell(ws, XLSX.utils.encode_cell({ r, c: 0 }), { v: 'Location', t: 's' });
    cell(ws, XLSX.utils.encode_cell({ r, c: 1 }), { v: 'Customer ID', t: 's' });
    cell(ws, XLSX.utils.encode_cell({ r, c: 2 }), { v: 'Status', t: 's' });
    ymList.forEach((ym, i) => {
      cell(ws, XLSX.utils.encode_cell({ r, c: 3 + i }), { v: ym, t: 's' });
    });
    cell(ws, XLSX.utils.encode_cell({ r, c: 3 + ymList.length }), { v: 'Total', t: 's' });
    r++;
  }

  // viewKind: 'gross', 'discount', 'net' — tells us which value to compute & cache
  function writeSection(title, mdValueCol, viewKind) {
    writeTitle(title);
    writeHeaderRow();
    const sectionStart = r; // Excel row of header (sectionStart matches Excel row of header because r was just bumped)
    // sectionStart is 0-indexed-r AFTER bump → equals header's 1-indexed Excel row. Wait:
    // After writeHeaderRow, r is the 0-indexed row of the NEXT empty row, but header was written at r-1 in 0-indexed terms (which is r in 1-indexed Excel).
    // So sectionStart (r) IS the Excel-1-indexed row of the header. Good.
    const headerExcelRow = sectionStart;

    locations.forEach((loc) => {
      const xlrow = r + 1;
      cell(ws, `A${xlrow}`, { v: loc.location_name, t: 's' });
      cell(ws, `B${xlrow}`, { v: loc.chargebee_customer_id, t: 's' });
      cell(ws, `C${xlrow}`, { v: loc.status, t: 's' });

      let rowSum = 0;
      ymList.forEach((ym, i) => {
        const colLetter = XLSX.utils.encode_col(3 + i);
        const formula = `IFERROR(SUMIFS(MonthlyData!$${mdValueCol}$2:$${mdValueCol}$${MD_LAST_ROW},MonthlyData!$B$2:$B$${MD_LAST_ROW},$B${xlrow},MonthlyData!$A$2:$A$${MD_LAST_ROW},${colLetter}$${headerExcelRow}),0)`;

        const gross = grossLookup[loc.chargebee_customer_id]?.[ym] || 0;
        let v;
        if (viewKind === 'gross') v = gross;
        else if (viewKind === 'discount') v = gross * STANDARD_DISCOUNT_PCT;
        else if (viewKind === 'net') v = gross * (1 - STANDARD_DISCOUNT_PCT);
        else v = 0;
        rowSum += v;

        cell(ws, `${colLetter}${xlrow}`, { f: formula, v, t: 'n', z: '#,##0.00' });
      });
      // Row total
      const totalCol = XLSX.utils.encode_col(3 + ymList.length);
      const firstYmCol = XLSX.utils.encode_col(3);
      const lastYmCol = XLSX.utils.encode_col(3 + ymList.length - 1);
      cell(ws, `${totalCol}${xlrow}`, {
        f: `SUM(${firstYmCol}${xlrow}:${lastYmCol}${xlrow})`,
        v: rowSum, t: 'n', z: '#,##0.00',
      });
      r++;
    });
    // Footer total row
    const xlrow = r + 1;
    cell(ws, `A${xlrow}`, { v: 'TOTAL', t: 's' });
    cell(ws, `B${xlrow}`, { v: '', t: 's' });
    cell(ws, `C${xlrow}`, { v: '', t: 's' });
    let footerGrandTotal = 0;
    ymList.forEach((ym, i) => {
      const colLetter = XLSX.utils.encode_col(3 + i);
      // Sum all locations for this month (all entries with this ym, viewKind applied)
      let monthSum = 0;
      for (const cust of Object.keys(grossLookup)) {
        const g = grossLookup[cust][ym] || 0;
        if (viewKind === 'gross') monthSum += g;
        else if (viewKind === 'discount') monthSum += g * STANDARD_DISCOUNT_PCT;
        else if (viewKind === 'net') monthSum += g * (1 - STANDARD_DISCOUNT_PCT);
      }
      footerGrandTotal += monthSum;
      cell(ws, `${colLetter}${xlrow}`, {
        f: `SUM(${colLetter}${sectionStart + 1}:${colLetter}${r})`,
        v: monthSum, t: 'n', z: '#,##0.00',
      });
    });
    const totalCol = XLSX.utils.encode_col(3 + ymList.length);
    const firstYmCol = XLSX.utils.encode_col(3);
    const lastYmCol = XLSX.utils.encode_col(3 + ymList.length - 1);
    cell(ws, `${totalCol}${xlrow}`, {
      f: `SUM(${firstYmCol}${xlrow}:${lastYmCol}${xlrow})`,
      v: footerGrandTotal, t: 'n', z: '#,##0.00',
    });
    r++;
    writeBlank();
  }

  writeTitle('ATX Discount Tracking — Wide View');
  writeTitle('Auto-generated from MonthlyData. Read-only — change MonthlyData to update these numbers.');
  writeBlank();

  writeSection('Section 1: Gross invoiced (pre-discount, per location × month)', 'G', 'gross');
  writeSection('Section 2: 15% location credit (per location × month)', 'I', 'discount');
  writeSection('Section 3: Net after 15% discount (per location × month)', 'J', 'net');

  // Section 4: ACH credit summary (per month, 1.5% of total net, applied to Orlando)
  writeTitle('Section 4: ACH credit (1.5% of total Net, applied to Orlando only)');
  cell(ws, XLSX.utils.encode_cell({ r, c: 0 }), { v: 'Metric', t: 's' });
  ymList.forEach((ym, i) => cell(ws, XLSX.utils.encode_cell({ r, c: 3 + i }), { v: ym, t: 's' }));
  cell(ws, XLSX.utils.encode_cell({ r, c: 3 + ymList.length }), { v: 'Total', t: 's' });
  const sec4HeaderRow = r + 1; // Excel-1-indexed
  r++;

  // Row: Total Net for month (across all locations)
  const totalNetRow = r + 1;
  cell(ws, `A${totalNetRow}`, { v: 'Total Net (sum of all locations)', t: 's' });
  let s4_totalNetGrand = 0;
  ymList.forEach((ym, i) => {
    const colLetter = XLSX.utils.encode_col(3 + i);
    const v = netByMonth[ym] || 0;
    s4_totalNetGrand += v;
    cell(ws, `${colLetter}${totalNetRow}`, {
      f: `SUMIFS(MonthlyData!$J$2:$J$${MD_LAST_ROW},MonthlyData!$A$2:$A$${MD_LAST_ROW},${colLetter}$${sec4HeaderRow})`,
      v, t: 'n', z: '#,##0.00',
    });
  });
  {
    const totalCol = XLSX.utils.encode_col(3 + ymList.length);
    const firstYmCol = XLSX.utils.encode_col(3);
    const lastYmCol = XLSX.utils.encode_col(3 + ymList.length - 1);
    cell(ws, `${totalCol}${totalNetRow}`, {
      f: `SUM(${firstYmCol}${totalNetRow}:${lastYmCol}${totalNetRow})`,
      v: s4_totalNetGrand, t: 'n', z: '#,##0.00',
    });
  }
  r++;

  // Row: ACH credit (1.5% of total net) — this lands on Orlando
  const achRow = r + 1;
  cell(ws, `A${achRow}`, { v: 'ACH credit @ 1.5% (applied to Orlando)', t: 's' });
  let s4_achGrand = 0;
  ymList.forEach((ym, i) => {
    const colLetter = XLSX.utils.encode_col(3 + i);
    const v = (netByMonth[ym] || 0) * ACH_DISCOUNT_PCT;
    s4_achGrand += v;
    cell(ws, `${colLetter}${achRow}`, {
      f: `${colLetter}${totalNetRow}*Config!$B$3`,
      v, t: 'n', z: '#,##0.00',
    });
  });
  {
    const totalCol = XLSX.utils.encode_col(3 + ymList.length);
    const firstYmCol = XLSX.utils.encode_col(3);
    const lastYmCol = XLSX.utils.encode_col(3 + ymList.length - 1);
    cell(ws, `${totalCol}${achRow}`, {
      f: `SUM(${firstYmCol}${achRow}:${lastYmCol}${achRow})`,
      v: s4_achGrand, t: 'n', z: '#,##0.00',
    });
  }
  r++;

  // Row: Final billed total (= total_net - ach_credit)
  const finalRow = r + 1;
  cell(ws, `A${finalRow}`, { v: 'Final billed (Total Net − ACH credit)', t: 's' });
  let s4_finalGrand = 0;
  ymList.forEach((ym, i) => {
    const colLetter = XLSX.utils.encode_col(3 + i);
    const totalNet = netByMonth[ym] || 0;
    const ach = totalNet * ACH_DISCOUNT_PCT;
    const v = totalNet - ach;
    s4_finalGrand += v;
    cell(ws, `${colLetter}${finalRow}`, {
      f: `${colLetter}${totalNetRow}-${colLetter}${achRow}`,
      v, t: 'n', z: '#,##0.00',
    });
  });
  {
    const totalCol = XLSX.utils.encode_col(3 + ymList.length);
    const firstYmCol = XLSX.utils.encode_col(3);
    const lastYmCol = XLSX.utils.encode_col(3 + ymList.length - 1);
    cell(ws, `${totalCol}${finalRow}`, {
      f: `SUM(${firstYmCol}${finalRow}:${lastYmCol}${finalRow})`,
      v: s4_finalGrand, t: 'n', z: '#,##0.00',
    });
  }
  r++;

  const lastRow = r;
  const lastCol = XLSX.utils.encode_col(3 + ymList.length);
  ws['!ref'] = `A1:${lastCol}${lastRow}`;
  const cols = [{ wch: 36 }, { wch: 22 }, { wch: 10 }];
  for (let i = 0; i < ymList.length; i++) cols.push({ wch: 11 });
  cols.push({ wch: 14 });
  ws['!cols'] = cols;
  ws['!freeze'] = { xSplit: 3, ySplit: 0 };
  XLSX.utils.book_append_sheet(wb, ws, 'WideView');
}

// --------------------------------------------------------------------------
// 5. WRITE
// --------------------------------------------------------------------------

XLSX.writeFile(wb, OUT, { bookType: 'xlsx', cellDates: false });

// --------------------------------------------------------------------------
// 6. SUMMARY OUTPUT
// --------------------------------------------------------------------------
const totalsByYear = {};
for (const e of monthlyEntries) {
  const y = e.year_month.slice(0, 4);
  totalsByYear[y] = (totalsByYear[y] || 0) + e.gross;
}
const statusCounts = locations.reduce((acc, l) => { acc[l.status] = (acc[l.status] || 0) + 1; return acc; }, {});

console.log('=== BUILD COMPLETE ===');
console.log(`Wrote: ${OUT}`);
console.log(`Locations: ${locations.length} total ${JSON.stringify(statusCounts)}`);
console.log(`MonthlyData rows: ${monthlyEntries.length}`);
console.log(`Total gross by year:`);
for (const [y, t] of Object.entries(totalsByYear).sort()) {
  console.log(`  ${y}: $${t.toFixed(2)}`);
}
console.log(`ACH recipient: ${ACH_RECIPIENT_ID}`);
console.log(`ACH credit by year (computed from sum of net × 1.5%):`);
const achByYear = {};
for (const [ym, totalNet] of Object.entries(netByMonth)) {
  const y = ym.slice(0, 4);
  achByYear[y] = (achByYear[y] || 0) + totalNet * ACH_DISCOUNT_PCT;
}
for (const [y, t] of Object.entries(achByYear).sort()) {
  console.log(`  ${y}: $${t.toFixed(2)}`);
}
