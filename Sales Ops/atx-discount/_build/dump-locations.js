/**
 * Dump active locations + their Chargebee customer IDs from the live workbook.
 * Used to drive the monthly Chargebee pull.
 */
const XLSX = require('../../marketplace-churn-report/node_modules/xlsx');
const path = require('path');

const FILE = path.join(__dirname, '..', 'atx-discount-tracking.xlsx');
const wb = XLSX.readFile(FILE, { cellFormula: false, raw: true });
const ws = wb.Sheets['Locations'];
if (!ws) throw new Error('Locations sheet not found');

const rows = XLSX.utils.sheet_to_json(ws, { defval: '', raw: true });

const active = rows.filter(r => String(r.status || '').toLowerCase() === 'active');

console.log(`Total rows: ${rows.length}`);
console.log(`Active: ${active.length}`);
console.log('---');
console.log(JSON.stringify(active, null, 2));
