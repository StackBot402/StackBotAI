const fs = require("fs");
const path = require("path");
const xlsx = require("xlsx");

function isDirectory(p) {
  try {
    return fs.statSync(p).isDirectory();
  } catch {
    return false;
  }
}

function listDirs(p) {
  return fs
    .readdirSync(p, { withFileTypes: true })
    .filter((d) => d.isDirectory())
    .map((d) => d.name);
}

function listFiles(p) {
  return fs
    .readdirSync(p, { withFileTypes: true })
    .filter((d) => d.isFile())
    .map((d) => d.name);
}

function monthNameToNumber(monthName) {
  const map = {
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
  return map[String(monthName).trim().toLowerCase()] ?? null;
}

function formatYearMonth(year, monthName) {
  const m = monthNameToNumber(monthName);
  if (!m) return `${year}-${monthName}`;
  return `${year}-${String(m).padStart(2, "0")}`;
}

function normalizeNumberLike(value) {
  if (typeof value === "number" && Number.isFinite(value)) return value;
  if (typeof value !== "string") return null;
  const s = value.trim();
  if (!s) return null;
  const neg = /^\(.*\)$/.test(s);
  const cleaned = s
    .replace(/^\(/, "")
    .replace(/\)$/, "")
    .replace(/\$/g, "")
    .replace(/,/g, "")
    .replace(/\s+/g, "");
  if (!/^-?\d+(\.\d+)?$/.test(cleaned)) return null;
  const n = Number(cleaned);
  if (!Number.isFinite(n)) return null;
  return neg ? -n : n;
}

function csvEscape(value) {
  const s = value == null ? "" : String(value);
  if (/[",\n]/.test(s)) return `"${s.replace(/"/g, '""')}"`;
  return s;
}

function classifyFile(filename) {
  const f = filename.toLowerCase();
  if (!f.endsWith(".xlsx")) return "skip";
  if (f.includes("combined")) return "combined";
  if (f.includes("commission") || f.includes("rep incentive") || f.includes("spiff")) return "skip";
  if (f.includes("activemids") || f.includes("active mids")) return "activemids";
  if (f.includes("translink") || f.includes("processing volume")) return "translink";
  if (f.includes("transfirst")) return "transfirst";
  if (f.includes("openedge") || f.includes("open edge")) return "openedge";
  return "unknown";
}

function sheetGrid(filePath) {
  const wb = xlsx.readFile(filePath, { cellDates: true });
  const sheetName = wb.SheetNames[0];
  const sheet = wb.Sheets[sheetName];
  const grid = xlsx.utils.sheet_to_json(sheet, { header: 1, raw: true });
  return { sheetName, grid };
}

function sumByHeader(grid, headerPredicate, midColumnName = "mid") {
  const header = (grid[0] || []).map((v) => (typeof v === "string" ? v.trim().toLowerCase() : ""));
  const col = header.findIndex((h) => headerPredicate(h));
  const midCol = header.findIndex((h) => h === midColumnName);
  if (col < 0) return { sumAll: null, sumWithMidOnly: null, hasBlankMidTotals: false, rowCount: 0 };

  let sumAll = 0;
  let sumWithMidOnly = 0;
  let rowCount = 0;
  let hasBlankMidTotals = false;

  for (let r = 1; r < grid.length; r++) {
    const row = grid[r];
    if (!Array.isArray(row)) continue;
    const n = normalizeNumberLike(row[col]);
    if (n == null) continue;
    rowCount++;
    sumAll += n;

    const mid = midCol >= 0 ? String(row[midCol] ?? "").trim() : "";
    if (midCol >= 0) {
      if (mid) sumWithMidOnly += n;
      else if (n !== 0) hasBlankMidTotals = true;
    } else {
      // no MID col; treat all as usable
      sumWithMidOnly += n;
    }
  }

  return { sumAll, sumWithMidOnly, hasBlankMidTotals, rowCount };
}

function main() {
  const { VOLUME_ROOT, PROJECTS } = require("./lib/paths");
  const volumeRoot = VOLUME_ROOT;
  if (!isDirectory(volumeRoot)) {
    console.error(`Volume folder not found: ${volumeRoot}`);
    process.exit(1);
  }

  const currentDir = PROJECTS.volume;
  const debugDir = PROJECTS.debug;
  const preferredPath = path.join(currentDir, "volume-monthly-totals-preferred.csv");
  const combinedSplitPath = path.join(currentDir, "volume-combined-split.csv");
  const preferred = fs.existsSync(preferredPath)
    ? fs
        .readFileSync(preferredPath, "utf8")
        .split(/\r?\n/)
        .slice(1)
        .filter(Boolean)
        .map((l) => {
          const [yearMonth, totalVolume, source] = l.split(",");
          return { yearMonth, totalVolume: Number(totalVolume), source };
        })
    : [];
  const preferredByMonth = new Map(preferred.map((r) => [r.yearMonth, r]));

  const combinedByMonth = fs.existsSync(combinedSplitPath)
    ? fs
        .readFileSync(combinedSplitPath, "utf8")
        .split(/\r?\n/)
        .slice(1)
        .filter(Boolean)
        .map((l) => {
          // yearMonth,year,month,totalVolumeWithHiBidMid,...
          const cols = [];
          let cur = "";
          let inQuotes = false;
          for (let i = 0; i < l.length; i++) {
            const ch = l[i];
            if (ch === '"' && l[i + 1] === '"') {
              cur += '"';
              i++;
              continue;
            }
            if (ch === '"') {
              inQuotes = !inQuotes;
              continue;
            }
            if (ch === "," && !inQuotes) {
              cols.push(cur);
              cur = "";
              continue;
            }
            cur += ch;
          }
          cols.push(cur);

          return {
            yearMonth: cols[0],
            combinedTotal: Number(cols[3]),
          };
        })
    : [];
  const combinedByMonthMap = new Map(combinedByMonth.map((r) => [r.yearMonth, r]));

  const months = [];
  for (const year of listDirs(volumeRoot).filter((d) => /^\d{4}$/.test(d))) {
    const yearDir = path.join(volumeRoot, year);
    for (const monthName of listDirs(yearDir)) {
      const monthDir = path.join(yearDir, monthName);
      months.push({ year: Number(year), monthName, yearMonth: formatYearMonth(year, monthName), monthDir });
    }
  }
  months.sort((a, b) => a.yearMonth.localeCompare(b.yearMonth));

  const results = [];

  for (const m of months) {
    const files = listFiles(m.monthDir).filter((f) => f.toLowerCase().endsWith(".xlsx"));

    let translinkSum = 0;
    let translinkHasBlankTotalRow = false;
    let translinkFilesUsed = 0;

    let activeMidsSum = 0;
    let activeMidsFilesUsed = 0;

    let otherSums = 0;
    let otherFilesUsed = 0;

    const warnings = [];

    for (const file of files) {
      const kind = classifyFile(file);
      if (kind === "skip" || kind === "combined") continue;

      const full = path.join(m.monthDir, file);
      let grid;
      try {
        grid = sheetGrid(full).grid;
      } catch (e) {
        warnings.push(`read-error:${file}`);
        continue;
      }

      if (kind === "activemids") {
        const s = sumByHeader(grid, (h) => h === "volume", "mid");
        if (s.sumWithMidOnly == null) continue;
        activeMidsSum += s.sumWithMidOnly;
        activeMidsFilesUsed++;
        continue;
      }

      // translink + unknown + others: look for processing volume columns (or generic "volume")
      const s =
        sumByHeader(grid, (h) => h.includes("processing volume") || h === "volume", "mid");
      if (s.sumWithMidOnly == null) continue;

      if (kind === "translink") {
        translinkSum += s.sumWithMidOnly;
        translinkFilesUsed++;
        if (s.hasBlankMidTotals) translinkHasBlankTotalRow = true;
      } else {
        otherSums += s.sumWithMidOnly;
        otherFilesUsed++;
      }
    }

    const computedProvidersTotal = translinkSum + activeMidsSum + otherSums;

    results.push({
      yearMonth: m.yearMonth,
      translinkSum,
      translinkFilesUsed,
      translinkHasBlankTotalRow,
      activeMidsSum,
      activeMidsFilesUsed,
      otherSums,
      otherFilesUsed,
      computedProvidersTotal,
      warnings: warnings.join(";"),
    });
  }

  fs.mkdirSync(debugDir, { recursive: true });
  const outPath = path.join(debugDir, "volume-validation.csv");
  const header = [
    "yearMonth",
    "computedProvidersTotal",
    "translinkSum",
    "translinkFilesUsed",
    "translinkHasBlankTotalRow",
    "activeMidsSum",
    "activeMidsFilesUsed",
    "otherSums",
    "otherFilesUsed",
    "warnings",
  ];
  const lines = [header.join(",")];
  for (const r of results) {
    lines.push(header.map((k) => csvEscape(r[k] ?? "")).join(","));
  }
  fs.writeFileSync(outPath, lines.join("\n"));

  // Compare against the rollup’s preferred totals.
  const compareHeader = [
    "yearMonth",
    "rollupPreferredTotal",
    "rollupSource",
    "computedProvidersTotal",
    "combinedTotalIfAny",
    "deltaPreferredMinusComputed",
  ];
  const compareLines = [compareHeader.join(",")];
  for (const r of results) {
    const pref = preferredByMonth.get(r.yearMonth);
    const comb = combinedByMonthMap.get(r.yearMonth);
    const rollupPreferredTotal = pref ? pref.totalVolume : "";
    const rollupSource = pref ? pref.source : "";
    const combinedTotalIfAny = comb ? comb.combinedTotal : "";
    const delta =
      pref && Number.isFinite(pref.totalVolume)
        ? pref.totalVolume - r.computedProvidersTotal
        : "";
    compareLines.push(
      [
        r.yearMonth,
        rollupPreferredTotal,
        rollupSource,
        r.computedProvidersTotal,
        combinedTotalIfAny,
        delta,
      ].map(csvEscape).join(",")
    );
  }
  const comparePath = path.join(debugDir, "volume-validation-vs-rollup.csv");
  fs.writeFileSync(comparePath, compareLines.join("\n"));

  // Print quick anomalies: months where we saw blank-MID totals in translink (risk of double counting if not excluded)
  const risky = results.filter((r) => r.translinkHasBlankTotalRow);
  console.log(`Wrote ${outPath}`);
  console.log(`Wrote ${comparePath}`);
  console.log(`Months with translink blank-MID total rows: ${risky.length}`);
  if (risky.length) {
    console.log(risky.map((r) => r.yearMonth).join(", "));
  }
}

main();

