const path = require("path");

const ROOT = path.resolve(__dirname, "..");
const VOLUME_ROOT = path.join(ROOT, "Volume");
const OUTPUT_ROOT = path.join(ROOT, "output");
const SQL_ROOT = path.join(ROOT, "sql");

const GLOBAL_DIR = path.join(VOLUME_ROOT, "Global");
const GLOBAL_WORKBOOK = path.join(GLOBAL_DIR, "Global Payments Volume - 402 Ventures.xlsx");
const GLOBAL_BACKUPS_DIR = path.join(GLOBAL_DIR, "backups");
const VOLUME_ARCHIVE_DIR = path.join(VOLUME_ROOT, "_archive");

/** Per-project output folders. Latest files live at the project root; dated copies under archive/. */
const PROJECTS = {
  volume: path.join(OUTPUT_ROOT, "volume"),
  adoption: path.join(OUTPUT_ROOT, "adoption"),
  customerVolume: path.join(OUTPUT_ROOT, "customer-volume"),
  growth: path.join(OUTPUT_ROOT, "growth"),
  decks: path.join(OUTPUT_ROOT, "decks"),
  execSummary: path.join(OUTPUT_ROOT, "exec-summary"),
  incentive: path.join(OUTPUT_ROOT, "incentive"),
  debug: path.join(OUTPUT_ROOT, "_debug"),
};

function projectArchiveDir(projectKey, yearMonth) {
  const base = PROJECTS[projectKey];
  if (!base) throw new Error(`Unknown project: ${projectKey}`);
  return path.join(base, "archive", yearMonth);
}

function monthDir(year, monthName) {
  const cap = monthName.charAt(0).toUpperCase() + monthName.slice(1).toLowerCase();
  return path.join(VOLUME_ROOT, String(year), cap);
}

module.exports = {
  ROOT,
  VOLUME_ROOT,
  OUTPUT_ROOT,
  SQL_ROOT,
  GLOBAL_DIR,
  GLOBAL_WORKBOOK,
  GLOBAL_BACKUPS_DIR,
  VOLUME_ARCHIVE_DIR,
  PROJECTS,
  projectArchiveDir,
  monthDir,
};
