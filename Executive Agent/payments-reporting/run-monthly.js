/**
 * Monthly payments reporting job.
 *
 * Usage:
 *   node run-monthly.js 2026 July
 *   node run-monthly.js 2026 July --skip-ppt
 *   node run-monthly.js 2026 July --skip-gmv   (use existing gmv-monthly.csv)
 *
 * GMV is refreshed from the warehouse via HiBid MCP (Cursor agent), then applied with:
 *   node fetch-gmv.js --from-mcp-json <mcp-result.json>
 * When this script is run by Cursor, pass --gmv-json <file> to apply GMV in-line.
 */

const fs = require("fs");
const path = require("path");
const { spawnSync } = require("child_process");
const {
  ROOT,
  VOLUME_ROOT,
  GLOBAL_WORKBOOK,
  GLOBAL_DIR,
  PROJECTS,
  monthDir,
} = require("./lib/paths");
const { ensureDir, snapshotProject } = require("./lib/archive");

const MONTH_NUMBERS = {
  january: 1,
  february: 2,
  march: 3,
  april: 4,
  may: 5,
  june: 6,
  july: 7,
  august: 8,
  september: 9,
  october: 10,
  november: 11,
  december: 12,
};

function capitalize(s) {
  return s.charAt(0).toUpperCase() + s.slice(1).toLowerCase();
}

function yearMonthOf(year, monthName) {
  const n = MONTH_NUMBERS[monthName.toLowerCase()];
  if (!n) throw new Error(`Unknown month: ${monthName}`);
  return `${year}-${String(n).padStart(2, "0")}`;
}

function resolveGlobalWorkbook() {
  if (fs.existsSync(GLOBAL_WORKBOOK)) return GLOBAL_WORKBOOK;
  const legacy = path.join(VOLUME_ROOT, "Global Payments Volume - 402 Ventures.xlsx");
  if (fs.existsSync(legacy)) {
    console.warn(`Using legacy Global workbook path (move into ${GLOBAL_DIR} when Excel is closed):\n  ${legacy}`);
    return legacy;
  }
  throw new Error(`Global workbook missing at ${GLOBAL_WORKBOOK}`);
}

function runNode(script, args = []) {
  console.log(`\n>>> node ${script} ${args.join(" ")}`.trim());
  const result = spawnSync(process.execPath, [path.join(ROOT, script), ...args], {
    cwd: ROOT,
    stdio: "inherit",
    env: process.env,
  });
  if (result.status !== 0) {
    throw new Error(`${script} failed with exit ${result.status}`);
  }
}

function assertMonthSources(year, monthName) {
  const dir = monthDir(year, monthName);
  if (!fs.existsSync(dir)) {
    throw new Error(`Month folder not found: ${dir}\nDrop Translink + ActiveMIDs there first.`);
  }
  const files = fs.readdirSync(dir);
  const hasTranslink = files.some((f) => /translink/i.test(f) && f.toLowerCase().endsWith(".xlsx"));
  const hasActive = files.some((f) => /activemids/i.test(f) && f.toLowerCase().endsWith(".xlsx"));
  if (!hasTranslink || !hasActive) {
    throw new Error(
      `Need both Translink and ActiveMIDs xlsx in ${dir}\nFound: ${files.join(", ") || "(empty)"}`
    );
  }
  return dir;
}

function gmvCoversMonth(yearMonth) {
  const gmvPath = path.join(PROJECTS.adoption, "gmv-monthly.csv");
  if (!fs.existsSync(gmvPath)) return false;
  const text = fs.readFileSync(gmvPath, "utf8");
  return text.split(/\r?\n/).some((line) => line.startsWith(`${yearMonth},`));
}

function main() {
  const args = process.argv.slice(2);
  const positional = args.filter((a) => !a.startsWith("--"));
  const flags = new Set(args.filter((a) => a.startsWith("--")));

  const year = positional[0] || String(new Date().getFullYear());
  const monthName = capitalize(positional[1] || "July");
  const ym = yearMonthOf(year, monthName);
  const skipPpt = flags.has("--skip-ppt");
  const skipGmv = flags.has("--skip-gmv");
  const gmvJsonIdx = args.indexOf("--gmv-json");
  const gmvJsonPath = gmvJsonIdx >= 0 ? args[gmvJsonIdx + 1] : null;

  const globalPath = resolveGlobalWorkbook();
  console.log(`Monthly payments job: ${monthName} ${year} (${ym})`);
  console.log(`Volume root: ${VOLUME_ROOT}`);
  console.log(`Global workbook: ${globalPath}`);

  assertMonthSources(year, monthName);

  // Ensure project folders exist
  for (const dir of Object.values(PROJECTS)) ensureDir(dir);

  // 1) Combined MID file (stays in month folder)
  runNode("build-combined-volume.js", [year, monthName]);

  // 2) Append to Global Payments Volume workbook
  runNode("update-global-payments-volume.js", [year, monthName]);

  // 3) Volume rollups → output/volume
  runNode("rollup-volume.js");
  snapshotProject(
    "volume",
    ym,
    [
      "volume-monthly-totals-preferred.csv",
      "volume-monthly-totals-ex-hibid-mid.csv",
      "volume-combined-split.csv",
    ],
    { force: true }
  );

  // 4) GMV from warehouse (via MCP JSON) then adoption
  if (gmvJsonPath) {
    runNode("fetch-gmv.js", ["--from-mcp-json", gmvJsonPath]);
  } else if (!skipGmv) {
    if (!gmvCoversMonth(ym)) {
      console.log(`\nGMV for ${ym} not in output/adoption/gmv-monthly.csv yet.`);
      console.log("Ask Cursor to refresh GMV via HiBid MCP (sql/gmv-monthly.sql), then:");
      console.log(`  node fetch-gmv.js --from-mcp-json <result.json>`);
      console.log(`  node run-monthly.js ${year} ${monthName} --gmv-json <result.json>`);
      console.log("Or re-run with --skip-gmv if you intentionally want adoption without that month.");
      throw new Error(`Missing GMV for ${ym}`);
    }
    console.log(`\nUsing existing GMV file (covers ${ym}).`);
  } else {
    console.log("\n--skip-gmv: leaving gmv-monthly.csv unchanged.");
  }

  runNode("adoption-report.js");
  snapshotProject("adoption", ym, ["adoption-monthly.csv", "gmv-monthly.csv"], { force: true });

  // 5) Customer volume + growth
  runNode("customer-volume-report.js");
  snapshotProject(
    "customerVolume",
    ym,
    [
      "customer-volume-long.csv",
      "customer-volume-by-month.csv",
      "customer-volume-summary.csv",
      "customer-volume-by-month.xlsx",
    ],
    { force: true }
  );

  runNode("growth-report.js");
  snapshotProject(
    "growth",
    ym,
    ["top-growers-decliners-mom.csv", "top-growers-decliners-yoy.csv"],
    { force: true }
  );

  // 6) Exec deck + Slack narrative
  if (!skipPpt) {
    runNode("make-exec-summary-ppt.js");
  } else {
    console.log("\n--skip-ppt: skipped executive summary deck.");
  }

  runNode("exec-summary.js", [ym]);

  // 7) Payments Specialist incentive (DJ Anderson)
  runNode("payments-specialist-incentive.js", [ym]);

  console.log(`\nDone. Latest outputs by project under output/, archives under output/<project>/archive/${ym}/`);
  console.log(`Global workbook: ${globalPath}`);
  console.log(`\n=== APPROVAL NEEDED (Cursor will ask you) ===`);
  console.log(`1. Exec Slack     → #executive-leadership`);
  console.log(`   ${path.join(PROJECTS.execSummary, "LATEST-slack.md")}`);
  console.log(`2. Payroll Slack  → Kenzie + Chris`);
  console.log(`   ${path.join(PROJECTS.incentive, "LATEST-slack-payroll.md")}`);
  console.log(`Reply: "send both" | "send exec only" | "send payroll only" | "don't send"`);
  console.log(`\n=== THEN: DJ draft for Nate to copy/tweak/send ===`);
  console.log(`   ${path.join(PROJECTS.incentive, "LATEST-slack-specialist.md")}`);
}

main();
