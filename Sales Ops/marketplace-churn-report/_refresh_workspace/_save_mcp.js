const fs = require('fs');
const path = require('path');
const [, , outName] = process.argv;
if (!outName) throw new Error('usage: node _save_mcp.js <filename> < json');
let input = '';
process.stdin.setEncoding('utf8');
process.stdin.on('data', (c) => (input += c));
process.stdin.on('end', () => {
  const data = JSON.parse(input);
  fs.writeFileSync(path.join(__dirname, outName), JSON.stringify(data));
  console.log(`Wrote ${outName}: ${(data.rows || []).length} rows`);
});
