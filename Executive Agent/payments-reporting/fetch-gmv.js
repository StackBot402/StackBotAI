/**
 * Refresh output/adoption/gmv-monthly.csv from warehouse GMV.
 *
 * Node cannot call the HiBid MCP connector directly. Two ways to refresh:
 *
 * 1) Preferred (Cursor agent): MCP run_query on dataSource "warehouse" using
 *    sql/gmv-monthly.sql, then:
 *      node fetch-gmv.js --from-mcp-json <path-to-mcp-result.json>
 *
 * 2) Paste MCP JSON on stdin:
 *      node fetch-gmv.js --from-mcp-json -
 *
 * MCP JSON shape: { "columns": [...], "rows": [[...], ...] }
 */

const fs = require("fs");
const path = require("path");
const { PROJECTS, SQL_ROOT } = require("./lib/paths");
const { ensureDir, snapshotProject } = require("./lib/archive");

function csvEscape(value) {
  const s = value == null ? "" : String(value);
  if (/[",\n]/.test(s)) return `"${s.replace(/"/g, '""')}"`;
  return s;
}

function readSql() {
  return fs.readFileSync(path.join(SQL_ROOT, "gmv-monthly.sql"), "utf8");
}

function parseMcpJson(text) {
  const data = JSON.parse(text);
  if (!data || !Array.isArray(data.columns) || !Array.isArray(data.rows)) {
    throw new Error('MCP JSON must be { "columns": [...], "rows": [...] }');
  }
  return data;
}

function rowsToCsv(columns, rows) {
  const colYear = columns.findIndex((c) => /year_?month/i.test(String(c)));
  const colGmv = columns.findIndex((c) => String(c).toLowerCase() === "gmv");
  const colEx = columns.findIndex((c) => /gmv_ex_real_estate|gmvexrealestate/i.test(String(c)));
  if (colYear < 0 || colGmv < 0 || colEx < 0) {
    throw new Error(`Could not map columns from: ${columns.join(", ")}`);
  }

  const lines = ["yearMonth,gmv,gmvExRealEstate"];
  for (const row of rows) {
    const ym = String(row[colYear]).trim();
    const gmv = row[colGmv];
    const ex = row[colEx];
    lines.push([ym, gmv, ex].map(csvEscape).join(","));
  }
  return lines.join("\n") + "\n";
}

function writeGmvCsv(csvText) {
  const projectDir = PROJECTS.adoption;
  ensureDir(projectDir);
  const outPath = path.join(projectDir, "gmv-monthly.csv");
  fs.writeFileSync(outPath, csvText);

  // Archive under the latest month present in the file
  const lines = csvText.trim().split(/\r?\n/);
  let latestYm = null;
  for (const line of lines.slice(1)) {
    const ym = line.split(",")[0];
    if (ym) latestYm = ym;
  }
  if (latestYm) {
    snapshotProject("adoption", latestYm, ["gmv-monthly.csv"], { force: true });
  }
  return { outPath, latestYm, rowCount: Math.max(0, lines.length - 1) };
}

function printHelp() {
  const sql = readSql();
  console.log(`Usage:
  node fetch-gmv.js --print-sql
  node fetch-gmv.js --from-mcp-json <file.json|->

Warehouse refresh (Cursor / HiBid MCP):
  1. run_query dataSource="warehouse" with the SQL below
  2. Save the JSON result, then: node fetch-gmv.js --from-mcp-json result.json

----- sql/gmv-monthly.sql -----
${sql}`);
}

function main() {
  const args = process.argv.slice(2);
  if (args.length === 0 || args.includes("--help") || args.includes("-h")) {
    printHelp();
    process.exit(args.length === 0 ? 1 : 0);
  }

  if (args[0] === "--print-sql") {
    process.stdout.write(readSql());
    return;
  }

  if (args[0] === "--from-mcp-json") {
    const src = args[1];
    if (!src) {
      console.error("Missing path (or '-') after --from-mcp-json");
      process.exit(1);
    }
    const text = src === "-" ? fs.readFileSync(0, "utf8") : fs.readFileSync(src, "utf8");
    const { columns, rows } = parseMcpJson(text);
    const csv = rowsToCsv(columns, rows);
    const { outPath, latestYm, rowCount } = writeGmvCsv(csv);
    console.log(`Wrote ${rowCount} months to ${outPath} (through ${latestYm})`);
    return;
  }

  console.error(`Unknown args: ${args.join(" ")}`);
  printHelp();
  process.exit(1);
}

main();
