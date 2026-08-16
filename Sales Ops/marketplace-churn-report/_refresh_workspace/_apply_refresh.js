/**
 * Apply MCP query JSON in this folder and rebuild marketplace_churn_report.xlsx.
 * Usage: node _apply_refresh.js [AS_OF_YYYYMMDD]
 * Default AS_OF: prior Saturday (yesterday if today is Sunday, else last Saturday).
 */
const fs = require('fs');
const path = require('path');
const { execSync } = require('child_process');

const dir = __dirname;
const root = path.join(dir, '..');

function defaultAsOfYmd() {
  const d = new Date();
  const dow = d.getDay(); // 0 Sun .. 6 Sat
  const sat = new Date(d);
  sat.setDate(d.getDate() - ((dow + 1) % 7));
  const y = sat.getFullYear();
  const m = String(sat.getMonth() + 1).padStart(2, '0');
  const day = String(sat.getDate()).padStart(2, '0');
  return +`${y}${m}${day}`;
}

const AS_OF_YYYYMMDD = +(process.argv[2] || defaultAsOfYmd());
const AS_OF_ISO = `${String(AS_OF_YYYYMMDD).slice(0, 4)}-${String(AS_OF_YYYYMMDD).slice(4, 6)}-${String(AS_OF_YYYYMMDD).slice(6, 8)}`;

const mcpToRaw = [
  ['mcp_billing.json', 'raw_billing.json'],
  ['mcp_mrr.json', 'raw_mrr.json'],
  ['mcp_auc.json', 'raw_auction.json'],
  ['mcp_churned.json', 'raw_churned.json'],
  ['mcp_co.json', 'raw_company_names.json'],
];

for (const [src, dst] of mcpToRaw) {
  const p = path.join(dir, src);
  if (!fs.existsSync(p)) throw new Error(`Missing ${src} — run warehouse queries first.`);
  const data = JSON.parse(fs.readFileSync(p, 'utf8'));
  fs.writeFileSync(path.join(dir, dst), JSON.stringify(data));
  console.log(`Wrote ${dst}: ${data.rows.length} rows`);
}

// payfail: optional separate mcp file, else keep existing payfail.json
if (fs.existsSync(path.join(dir, 'mcp_payfail.json'))) {
  const pf = JSON.parse(fs.readFileSync(path.join(dir, 'mcp_payfail.json'), 'utf8'));
  fs.writeFileSync(path.join(dir, 'raw_payfail.json'), JSON.stringify(pf));
  const rows = pf.rows.map((r) => [r[0], Number(r[1])]);
  fs.writeFileSync(path.join(dir, 'payfail.json'), JSON.stringify(rows));
  console.log(`Wrote payfail.json: ${rows.length} rows`);
}

execSync('node transform_mcp_export.js all', { cwd: dir, stdio: 'inherit' });

const swPath = path.join(dir, 'mcp_sw_mrr.json');
if (fs.existsSync(swPath)) {
  const sw = JSON.parse(fs.readFileSync(swPath, 'utf8'));
  fs.writeFileSync(path.join(root, 'refresh', 'software_mrr_af.json'), JSON.stringify(sw, null, 2));
  console.log(`Wrote refresh/software_mrr_af.json: ${sw.rows.length} rows`);
}

let sync = fs.readFileSync(path.join(root, 'sync_embedded_from_workspace.js'), 'utf8');
sync = sync.replace(/const AS_OF_ISO = '[^']+';/, `const AS_OF_ISO = '${AS_OF_ISO}';`);
sync = sync.replace(/const AS_OF_YYYYMMDD = \d+;/, `const AS_OF_YYYYMMDD = ${AS_OF_YYYYMMDD};`);
fs.writeFileSync(path.join(root, 'sync_embedded_from_workspace.js'), sync);

execSync('node sync_embedded_from_workspace.js', { cwd: root, stdio: 'inherit' });
execSync('node generate_churn_report.js', { cwd: root, stdio: 'inherit' });

const srcXlsx = path.join(root, 'output', 'marketplace_churn_report.xlsx');
const datedXlsx = path.join(root, 'output', `marketplace_churn_report_${AS_OF_ISO}.xlsx`);
fs.copyFileSync(srcXlsx, datedXlsx);

console.log(`Done — AS_OF ${AS_OF_ISO}`);
console.log(`  ${srcXlsx}`);
console.log(`  ${datedXlsx}`);
