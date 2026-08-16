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
  const merchantCol = header.findIndex((h) => /merchantname/i.test(h) || /merchant name/i.test(h));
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
  // ActiveMIDs exports have headers like:
  // Partner ID, Partner, MID, ..., Transaction, Volume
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

function computeChanges(currMap, prevMap) {
  const mids = new Set([...currMap.keys(), ...prevMap.keys()]);
  const changes = [];
  for (const mid of mids) {
    const curr = currMap.get(mid)?.volume ?? 0;
    const prev = prevMap.get(mid)?.volume ?? 0;
    const merchantName = currMap.get(mid)?.merchantName ?? prevMap.get(mid)?.merchantName ?? "";
    const delta = curr - prev;
    const pct = prev === 0 ? null : delta / prev;
    changes.push({ mid, merchantName, curr, prev, delta, pct });
  }
  changes.sort((a, b) => Math.abs(b.delta) - Math.abs(a.delta));
  return changes;
}

function prevCalendarMonth(yearMonth) {
  const [yy, mm] = yearMonth.split("-").map((x) => Number(x));
  if (!yy || !mm) return null;
  const d = new Date(Date.UTC(yy, mm - 1, 1));
  d.setUTCMonth(d.getUTCMonth() - 1);
  const y2 = d.getUTCFullYear();
  const m2 = String(d.getUTCMonth() + 1).padStart(2, "0");
  return `${y2}-${m2}`;
}

function writeTopChangesCsv(outPath, rows) {
  const header = ["comparison", "yearMonth", "mid", "merchantName", "currentVolume", "previousVolume", "delta", "pctChange"];
  const lines = [header.join(",")];
  for (const r of rows) {
    lines.push(
      [
        r.comparison,
        r.yearMonth,
        r.mid,
        r.merchantName,
        r.currentVolume,
        r.previousVolume,
        r.delta,
        r.pctChange,
      ]
        .map(csvEscape)
        .join(",")
    );
  }
  fs.writeFileSync(outPath, lines.join("\n"));
}

function main() {
  const volumeRoot = path.resolve(__dirname, "Volume");
  if (!isDirectory(volumeRoot)) {
    console.error(`Volume folder not found: ${volumeRoot}`);
    process.exit(1);
  }

  // Collect a "best available per-MID source" per month:
  // Prefer Combined (large export), else ActiveMIDs (Volume column).
  const months = [];
  for (const year of listDirs(volumeRoot).filter((d) => /^\d{4}$/.test(d))) {
    const yearDir = path.join(volumeRoot, year);
    for (const monthName of listDirs(yearDir)) {
      const monthDir = path.join(yearDir, monthName);
      const yearMonth = formatYearMonth(year, monthName);
      const files = listFiles(monthDir);

      // Choose combined if possible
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

      // Else choose ActiveMIDs
      if (!chosen) {
        const activeCandidates = files.filter(isActiveMidsFile);
        if (activeCandidates.length) {
          // pick largest file
          activeCandidates.sort((a, b) => fs.statSync(path.join(monthDir, b)).size - fs.statSync(path.join(monthDir, a)).size);
          chosen = { kind: "activemids", fileName: activeCandidates[0], filePath: path.join(monthDir, activeCandidates[0]) };
        }
      }

      if (!chosen) continue;
      months.push({ year: Number(year), monthName, yearMonth, ...chosen });
    }
  }

  months.sort((a, b) => a.yearMonth.localeCompare(b.yearMonth));

  const dataByMonth = new Map();
  for (const m of months) {
    const map = m.kind === "combined" ? readCombinedMidVolumes(m.filePath) : readActiveMidsVolumes(m.filePath);
    dataByMonth.set(m.yearMonth, map);
  }

  const { PROJECTS } = require("./lib/paths");
  const currentDir = PROJECTS.growth;
  fs.mkdirSync(currentDir, { recursive: true });

  const momTop = [];
  const yoyTop = [];

  for (let i = 0; i < months.length; i++) {
    const curr = months[i];
    const currMap = dataByMonth.get(curr.yearMonth);
    if (!currMap) continue;

    // MoM: compare to previous calendar month when we have ANY per-MID source for both months.
    const prevMonth = prevCalendarMonth(curr.yearMonth);
    if (prevMonth && dataByMonth.has(prevMonth)) {
      const prevMap = dataByMonth.get(prevMonth) ?? new Map();
      const changes = computeChanges(currMap, prevMap);
      const growers = changes
        .filter((c) => c.delta > 0)
        .sort((a, b) => b.delta - a.delta)
        .slice(0, 25);
      const decliners = changes
        .filter((c) => c.delta < 0)
        .sort((a, b) => a.delta - b.delta)
        .slice(0, 25);

      for (const c of growers) {
        momTop.push({
          comparison: `MoM:${prevMonth}→${curr.yearMonth}`,
          yearMonth: curr.yearMonth,
          mid: c.mid,
          merchantName: c.merchantName,
          currentVolume: c.curr,
          previousVolume: c.prev,
          delta: c.delta,
          pctChange: c.pct,
        });
      }
      for (const c of decliners) {
        momTop.push({
          comparison: `MoM:${prevMonth}→${curr.yearMonth}`,
          yearMonth: curr.yearMonth,
          mid: c.mid,
          merchantName: c.merchantName,
          currentVolume: c.curr,
          previousVolume: c.prev,
          delta: c.delta,
          pctChange: c.pct,
        });
      }
    }

    // YoY: compare to same month last year if exists
    const [yy, mm] = curr.yearMonth.split("-");
    const priorYearMonth = `${Number(yy) - 1}-${mm}`;
    if (dataByMonth.has(priorYearMonth)) {
      const prevMap = dataByMonth.get(priorYearMonth) ?? new Map();
      const changes = computeChanges(currMap, prevMap);
      const growers = changes
        .filter((c) => c.delta > 0)
        .sort((a, b) => b.delta - a.delta)
        .slice(0, 25);
      const decliners = changes
        .filter((c) => c.delta < 0)
        .sort((a, b) => a.delta - b.delta)
        .slice(0, 25);

      for (const c of growers) {
        yoyTop.push({
          comparison: `YoY:${priorYearMonth}→${curr.yearMonth}`,
          yearMonth: curr.yearMonth,
          mid: c.mid,
          merchantName: c.merchantName,
          currentVolume: c.curr,
          previousVolume: c.prev,
          delta: c.delta,
          pctChange: c.pct,
        });
      }
      for (const c of decliners) {
        yoyTop.push({
          comparison: `YoY:${priorYearMonth}→${curr.yearMonth}`,
          yearMonth: curr.yearMonth,
          mid: c.mid,
          merchantName: c.merchantName,
          currentVolume: c.curr,
          previousVolume: c.prev,
          delta: c.delta,
          pctChange: c.pct,
        });
      }
    }
  }

  writeTopChangesCsv(path.join(currentDir, "top-growers-decliners-mom.csv"), momTop);
  writeTopChangesCsv(path.join(currentDir, "top-growers-decliners-yoy.csv"), yoyTop);

  console.log(`Wrote MoM report to ${path.join(currentDir, "top-growers-decliners-mom.csv")}`);
  console.log(`Wrote YoY report to ${path.join(currentDir, "top-growers-decliners-yoy.csv")}`);
}

main();

