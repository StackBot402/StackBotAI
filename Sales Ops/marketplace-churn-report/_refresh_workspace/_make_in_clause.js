// Read mcp_billing.json -> emit comma-separated 'id' list for use in SQL IN clauses.
const fs = require('fs');
const path = require('path');
const data = JSON.parse(fs.readFileSync(path.join(__dirname, 'mcp_billing.json'), 'utf8'));
const ids = data.rows.map((r) => r[0]).sort();
const inClause = ids.map((x) => `'${x}'`).join(',');
fs.writeFileSync(path.join(__dirname, 'all_customer_ids.txt'), inClause);
process.stdout.write(`ids=${ids.length} chars=${inClause.length}\n`);
