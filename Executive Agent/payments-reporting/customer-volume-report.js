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

function isCombinedFile(filename) {
  const f = filename.toLowerCase();
  return f.endsWith(".xlsx") && f.includes("combined");
}

function isActiveMidsFile(filename) {
  const f = filename.toLowerCase();
  return f.endsWith(".xlsx") && (f.includes("activemids") || f.includes("active mids"));
}

function readCombinedMidVolumes(filePath) {
  const wb = xlsx.readFile(filePath, { cellDates: true });
  const sheetName = wb.SheetNames[0];
  const sheet = wb.Sheets[sheetName];
  const grid = xlsx.utils.sheet_to_json(sheet, { header: 1, raw: true });
  const header = (grid[0] || []).map((v) => (typeof v === "string" ? v.trim() : ""));

  const midCol = header.findIndex((h) => /^mid$/i.test(h));
  const merchantCol = header.findIndex((h) => /merchantname/i.test(h) || /merchant name/i.test(h) || /dba name/i.test(h));
  const volCol = header.findIndex((h) => /processing volume/i.test(h) || /^volume$/i.test(h));

  if (midCol < 0 || volCol < 0) return new Map();

  const map = new Map();
  for (let r = 1; r < grid.length; r++) {
    const row = grid[r];
    if (!Array.isArray(row)) continue;
    const mid = String(row[midCol] ?? "").trim();
    if (!mid) continue;
    const vol = normalizeNumberLike(row[volCol]);
    if (vol == null) continue;
    const merchant = merchantCol >= 0 ? String(row[merchantCol] ?? "").trim() : "";
    map.set(mid, { volume: (map.get(mid)?.volume ?? 0) + vol, merchantName: merchant });
  }
  return map;
}

function readActiveMidsVolumes(filePath) {
  const wb = xlsx.readFile(filePath, { cellDates: true });
  const sheetName = wb.SheetNames[0];
  const sheet = wb.Sheets[sheetName];
  const grid = xlsx.utils.sheet_to_json(sheet, { header: 1, raw: true });
  const header = (grid[0] || []).map((v) => (typeof v === "string" ? v.trim().toLowerCase() : ""));

  const midCol = header.findIndex((h) => h === "mid");
  const volCol = header.findIndex((h) => h === "volume");
  const merchCol = header.findIndex((h) => h.includes("dba") && h.includes("name"));
  if (midCol < 0 || volCol < 0) return new Map();

  const map = new Map();
  for (let r = 1; r < grid.length; r++) {
    const row = grid[r];
    if (!Array.isArray(row)) continue;
    const mid = String(row[midCol] ?? "").trim();
    if (!mid) continue;
    const vol = normalizeNumberLike(row[volCol]);
    if (vol == null) continue;
    const name = merchCol >= 0 ? String(row[merchCol] ?? "").trim() : "";
    map.set(mid, { volume: (map.get(mid)?.volume ?? 0) + vol, merchantName: name });
  }
  return map;
}

function monthEndDate(yearMonth) {
  const [yy, mm] = yearMonth.split("-").map((x) => Number(x));
  if (!yy || !mm) return null;
  return new Date(Date.UTC(yy, mm, 0));
}

function monthStartDate(yearMonth) {
  const [yy, mm] = yearMonth.split("-").map((x) => Number(x));
  if (!yy || !mm) return null;
  return new Date(Date.UTC(yy, mm - 1, 1));
}

function daysInclusive(start, end) {
  const ms = end.getTime() - start.getTime();
  return Math.floor(ms / 86400000) + 1;
}

function overlapDays(monthYm, windowStart, windowEnd) {
  const start = monthStartDate(monthYm);
  const end = monthEndDate(monthYm);
  if (!start || !end) return 0;
  const overlapStart = start > windowStart ? start : windowStart;
  const overlapEnd = end < windowEnd ? end : windowEnd;
  if (overlapStart > overlapEnd) return 0;
  return daysInclusive(overlapStart, overlapEnd);
}

function sumTrailingMonths(volumesByMonth, yearMonths, count) {
  const slice = yearMonths.slice(-count);
  return slice.reduce((sum, ym) => sum + (volumesByMonth.get(ym) ?? 0), 0);
}

function sumTrailing90Days(volumesByMonth, yearMonths) {
  if (!yearMonths.length) return 0;
  const asOf = monthEndDate(yearMonths[yearMonths.length - 1]);
  if (!asOf) return 0;
  const windowStart = new Date(asOf);
  windowStart.setUTCDate(windowStart.getUTCDate() - 89);

  let total = 0;
  for (const ym of yearMonths) {
    const monthVol = volumesByMonth.get(ym) ?? 0;
    if (monthVol === 0) continue;
    const start = monthStartDate(ym);
    const end = monthEndDate(ym);
    if (!start || !end) continue;
    const overlap = overlapDays(ym, windowStart, asOf);
    if (overlap <= 0) continue;
    const monthDays = daysInclusive(start, end);
    total += monthVol * (overlap / monthDays);
  }
  return total;
}

function collectMonthlySources(volumeRoot) {
  const months = [];
  for (const year of listDirs(volumeRoot).filter((d) => /^\d{4}$/.test(d))) {
    const yearDir = path.join(volumeRoot, year);
    for (const monthName of listDirs(yearDir)) {
      const monthDir = path.join(yearDir, monthName);
      const yearMonth = formatYearMonth(year, monthName);
      const files = listFiles(monthDir);

      const combinedCandidates = files.filter(isCombinedFile);
      let chosen = null;
      if (combinedCandidates.length) {
        let best = null;
        for (const f of combinedCandidates) {
          try {
            const wb = xlsx.readFile(path.join(monthDir, f), { cellDates: true });
            const sheet = wb.Sheets[wb.SheetNames[0]];
            const grid = xlsx.utils.sheet_to_json(sheet, { header: 1, raw: true });
            const rows = grid.length - 1;
            if (rows < 500) continue;
            if (!best || rows > best.rows) best = { fileName: f, rows };
          } catch {}
        }
        if (best) chosen = { kind: "combined", fileName: best.fileName, filePath: path.join(monthDir, best.fileName) };
      }

      if (!chosen) {
        const activeCandidates = files.filter(isActiveMidsFile);
        if (activeCandidates.length) {
          activeCandidates.sort(
            (a, b) => fs.statSync(path.join(monthDir, b)).size - fs.statSync(path.join(monthDir, a)).size
          );
          chosen = {
            kind: "activemids",
            fileName: activeCandidates[0],
            filePath: path.join(monthDir, activeCandidates[0]),
          };
        }
      }

      if (!chosen) continue;
      months.push({ yearMonth, ...chosen });
    }
  }

  months.sort((a, b) => a.yearMonth.localeCompare(b.yearMonth));
  return months;
}

function buildCustomerVolume(months) {
  const yearMonths = months.map((m) => m.yearMonth);
  const customers = new Map();

  for (const month of months) {
    const map =
      month.kind === "combined" ? readCombinedMidVolumes(month.filePath) : readActiveMidsVolumes(month.filePath);

    for (const [mid, row] of map.entries()) {
      if (!customers.has(mid)) {
        customers.set(mid, { mid, merchantName: row.merchantName, volumesByMonth: new Map() });
      }
      const customer = customers.get(mid);
      if (row.merchantName) customer.merchantName = row.merchantName;
      customer.volumesByMonth.set(month.yearMonth, (customer.volumesByMonth.get(month.yearMonth) ?? 0) + row.volume);
    }
  }

  const rows = [...customers.values()].map((customer) => {
    const lifetimeVolume = yearMonths.reduce((sum, ym) => sum + (customer.volumesByMonth.get(ym) ?? 0), 0);
    const monthsActive = yearMonths.filter((ym) => (customer.volumesByMonth.get(ym) ?? 0) > 0).length;
    const latestMonth = [...yearMonths].reverse().find((ym) => (customer.volumesByMonth.get(ym) ?? 0) > 0) ?? "";
    const latestMonthVolume = latestMonth ? customer.volumesByMonth.get(latestMonth) ?? 0 : 0;

    return {
      mid: customer.mid,
      merchantName: customer.merchantName,
      volumesByMonth: customer.volumesByMonth,
      ttmVolume: sumTrailingMonths(customer.volumesByMonth, yearMonths, 12),
      trailing90Volume: sumTrailing90Days(customer.volumesByMonth, yearMonths),
      lifetimeVolume,
      monthsActive,
      latestMonth,
      latestMonthVolume,
    };
  });

  rows.sort((a, b) => b.ttmVolume - a.ttmVolume || b.lifetimeVolume - a.lifetimeVolume);
  return { yearMonths, rows };
}

function writeLongCsv(outPath, yearMonths, rows) {
  const header = ["mid", "merchantName", "yearMonth", "volume"];
  const lines = [header.join(",")];
  for (const row of rows) {
    for (const ym of yearMonths) {
      const vol = row.volumesByMonth.get(ym) ?? 0;
      if (vol === 0) continue;
      lines.push([row.mid, row.merchantName, ym, vol].map(csvEscape).join(","));
    }
  }
  fs.writeFileSync(outPath, lines.join("\n"));
}

function writeWideCsv(outPath, yearMonths, rows) {
  const header = [
    "mid",
    "merchantName",
    ...yearMonths,
    "trailing90Volume",
    "ttmVolume",
    "lifetimeVolume",
    "monthsActive",
    "latestMonth",
    "latestMonthVolume",
  ];
  const lines = [header.join(",")];
  for (const row of rows) {
    lines.push(
      [
        row.mid,
        row.merchantName,
        ...yearMonths.map((ym) => row.volumesByMonth.get(ym) ?? 0),
        row.trailing90Volume,
        row.ttmVolume,
        row.lifetimeVolume,
        row.monthsActive,
        row.latestMonth,
        row.latestMonthVolume,
      ]
        .map(csvEscape)
        .join(",")
    );
  }
  fs.writeFileSync(outPath, lines.join("\n"));
}

function writeSummaryCsv(outPath, rows) {
  const header = [
    "mid",
    "merchantName",
    "trailing90Volume",
    "ttmVolume",
    "lifetimeVolume",
    "monthsActive",
    "latestMonth",
    "latestMonthVolume",
  ];
  const lines = [header.join(",")];
  for (const row of rows) {
    lines.push(
      [
        row.mid,
        row.merchantName,
        row.trailing90Volume,
        row.ttmVolume,
        row.lifetimeVolume,
        row.monthsActive,
        row.latestMonth,
        row.latestMonthVolume,
      ]
        .map(csvEscape)
        .join(",")
    );
  }
  fs.writeFileSync(outPath, lines.join("\n"));
}

function roundMoney(n) {
  return Math.round(n * 100) / 100;
}

function writeWorkbook(outPath, yearMonths, rows) {
  const monthlyHeader = [
    "MID",
    "Merchant Name",
    ...yearMonths,
    "Trailing 90 Day Volume",
    "Trailing 12 Month Volume",
    "Lifetime Volume",
    "Months Active",
    "Latest Month",
    "Latest Month Volume",
  ];
  const monthlyRows = rows.map((row) => [
    row.mid,
    row.merchantName,
    ...yearMonths.map((ym) => roundMoney(row.volumesByMonth.get(ym) ?? 0)),
    roundMoney(row.trailing90Volume),
    roundMoney(row.ttmVolume),
    roundMoney(row.lifetimeVolume),
    row.monthsActive,
    row.latestMonth,
    roundMoney(row.latestMonthVolume),
  ]);

  const summaryHeader = [
    "MID",
    "Merchant Name",
    "Trailing 90 Day Volume",
    "Trailing 12 Month Volume",
    "Lifetime Volume",
    "Months Active",
    "Latest Month",
    "Latest Month Volume",
  ];
  const summaryRows = rows.map((row) => [
    row.mid,
    row.merchantName,
    roundMoney(row.trailing90Volume),
    roundMoney(row.ttmVolume),
    roundMoney(row.lifetimeVolume),
    row.monthsActive,
    row.latestMonth,
    roundMoney(row.latestMonthVolume),
  ]);

  const wb = xlsx.utils.book_new();
  xlsx.utils.book_append_sheet(wb, xlsx.utils.aoa_to_sheet([monthlyHeader, ...monthlyRows]), "Monthly by Customer");
  xlsx.utils.book_append_sheet(wb, xlsx.utils.aoa_to_sheet([summaryHeader, ...summaryRows]), "Summary");
  xlsx.writeFile(wb, outPath);
}

function main() {
  const volumeRoot = path.resolve(__dirname, "Volume");
  if (!isDirectory(volumeRoot)) {
    console.error(`Volume folder not found: ${volumeRoot}`);
    process.exit(1);
  }

  const months = collectMonthlySources(volumeRoot);
  if (!months.length) {
    console.error("No monthly Combined/ActiveMIDs source files found under Volume/.");
    process.exit(1);
  }

  const { yearMonths, rows } = buildCustomerVolume(months);
  const { PROJECTS } = require("./lib/paths");
  const outDir = PROJECTS.customerVolume;
  fs.mkdirSync(outDir, { recursive: true });

  const longPath = path.join(outDir, "customer-volume-long.csv");
  const widePath = path.join(outDir, "customer-volume-by-month.csv");
  const summaryPath = path.join(outDir, "customer-volume-summary.csv");
  const workbookPath = path.join(outDir, "customer-volume-by-month.xlsx");

  writeLongCsv(longPath, yearMonths, rows);
  writeWideCsv(widePath, yearMonths, rows);
  writeSummaryCsv(summaryPath, rows);
  writeWorkbook(workbookPath, yearMonths, rows);

  const latestMonth = yearMonths[yearMonths.length - 1];
  const activeCustomers = rows.filter((r) => r.latestMonthVolume > 0).length;

  console.log(`Months included: ${yearMonths[0]} through ${latestMonth} (${yearMonths.length} months)`);
  console.log(`Customers: ${rows.length} total, ${activeCustomers} with volume in latest active month`);
  console.log(`Trailing 90-day volume uses calendar overlap through ${latestMonth} month-end (monthly data is day-prorated).`);
  console.log(`Wrote ${path.basename(longPath)}`);
  console.log(`Wrote ${path.basename(widePath)}`);
  console.log(`Wrote ${path.basename(summaryPath)}`);
  console.log(`Wrote ${path.basename(workbookPath)}`);
}

main();
