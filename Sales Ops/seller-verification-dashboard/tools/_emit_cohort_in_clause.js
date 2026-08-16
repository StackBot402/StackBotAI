const j = require('./_mcp_nr_week.json');
const i = j.columns.indexOf('chargebee_id');
const lit = j.rows.map((r) => "'" + String(r[i]).replace(/'/g, "''") + "'").join(',');
process.stdout.write(lit);
