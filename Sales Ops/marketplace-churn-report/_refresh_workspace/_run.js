// Helper: transforms an MCP run_query result {columns, rows} into a target JSON shape.
// Usage:  node _run.js <input_json_file> <output_json_file> <transform_name>
// transform: billing | auction | mrr | payfail | churned | company_names

const fs = require('fs');
const [, , inFile, outFile, transform] = process.argv;
const data = JSON.parse(fs.readFileSync(inFile, 'utf8'));
const rows = data.rows || data;

let out;
switch (transform) {
  case 'billing':
    out = rows.map(r => [r[0], r[1], r[2], Number(r[3])]);
    break;
  case 'auction':
    out = rows.map(r => [r[0], Number(r[1]), Number(r[2]), Number(r[3]), Number(r[4]), Number(r[5]), Number(r[6]), Number(r[7])]);
    break;
  case 'mrr':
    out = rows.map(r => [r[0], Number(r[1]), Number(r[2])]);
    break;
  case 'payfail':
    out = rows.map(r => [r[0], Number(r[1])]);
    break;
  case 'churned':
    out = rows.map(r => [r[0], r[1], r[2], Number(r[3]), Number(r[4]), Number(r[5])]);
    break;
  case 'company_names':
    out = rows;
    break;
  default:
    throw new Error('Unknown transform: ' + transform);
}
fs.writeFileSync(outFile, JSON.stringify(out));
console.log(`Wrote ${outFile}: ${out.length} rows`);
