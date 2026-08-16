/**
 * Merge paginated auction row batches into raw_auction.json for transform_mcp_export.js.
 * Batch files: ar_<offset>.json = JSON array of row arrays (MCP shape).
 */
const fs = require('fs');
const path = require('path');
const dir = __dirname;
const offsets = [0, 55, 110, 165, 220, 275];
let rows = [];
for (const off of offsets) {
  const p = path.join(dir, `ar_${off}.json`);
  if (!fs.existsSync(p)) {
    console.error('Missing', p);
    process.exit(1);
  }
  const chunk = JSON.parse(fs.readFileSync(p, 'utf8'));
  rows = rows.concat(chunk);
}
const raw = {
  columns: ['customer_id', 'source_id', 'last_close_dt', 'n12', 'n90', 'np90', 'g90', 'gp90'],
  rows,
};
fs.writeFileSync(path.join(dir, 'raw_auction.json'), JSON.stringify(raw));
console.log('Merged auction rows:', rows.length);
