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

function normalizeNumberLike(value) {
  if (typeof value === "number" && Number.isFinite(value)) return value;
  if (typeof value !== "string") return null;

  const s = value.trim();
  if (!s) return null;

  // e.g. "$1,234.56" or "(1,234.56)"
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

function looksLikeVolumeLabel(s) {
  const t = String(s).trim().toLowerCase();
  if (!t) return false;
  // Keep broad; we’ll validate by finding a nearby numeric cell.
  return (
    (t.includes("total") && t.includes("volume")) ||
    t.includes("processing volume") ||
    (t.includes("net") && t.includes("volume")) ||
    t === "volume" ||
    t.includes("sales volume")
  );
}

function extractCandidateVolumesFromSheet(sheet) {
  // Convert to a 2D grid. "raw: true" preserves numbers as numbers when possible.
  const grid = xlsx.utils.sheet_to_json(sheet, { header: 1, raw: true });

  const candidates = [];
  const height = grid.length;
  const width = Math.max(0, ...grid.map((r) => (Array.isArray(r) ? r.length : 0)));

  const get = (r, c) => (grid[r] ? grid[r][c] : undefined);

  for (let r = 0; r < height; r++) {
    for (let c = 0; c < width; c++) {
      const cell = get(r, c);
      if (cell == null) continue;

      if (typeof cell === "string" && looksLikeVolumeLabel(cell)) {
        // Check immediate neighbors for a number.
        const neighborCoords = [
          [r, c + 1],
          [r, c + 2],
          [r + 1, c],
          [r + 2, c],
          [r + 1, c + 1],
          [r - 1, c + 1],
        ];

        for (const [rr, cc] of neighborCoords) {
          if (rr < 0 || cc < 0) continue;
          const v = get(rr, cc);
          const n = normalizeNumberLike(v);
          if (n == null) continue;
          candidates.push({
            value: n,
            reason: `label-nearby:${String(cell).slice(0, 40)}`,
          });
        }
      }

      // Fallback: some files have a header row with "Volume" and a "Total" row.
      // We'll catch that by remembering column indices named like "volume".
    }
  }

  // Header/Total heuristic
  // Many monthly exports are "one row per MID" with a column like
  // "Processing Volume - April 2026". In that case, total volume is SUM(column).
  const headerRowIdx = grid.findIndex(
    (row) =>
      Array.isArray(row) &&
      row.some(
        (v) =>
          typeof v === "string" &&
          (v.trim().toLowerCase() === "volume" ||
            v.trim().toLowerCase().includes("processing volume"))
      )
  );
  if (headerRowIdx >= 0) {
    const header = grid[headerRowIdx].map((v) =>
      typeof v === "string" ? v.trim().toLowerCase() : ""
    );
    const midCol = header.findIndex((h) => h === "mid");
    const volCol = header.findIndex(
      (h) => h === "volume" || h.includes("processing volume") || h.endsWith("volume")
    );
    if (volCol >= 0) {
      let sum = 0;
      let count = 0;
      for (let r = headerRowIdx + 1; r < height; r++) {
        const row = grid[r];
        if (!Array.isArray(row)) continue;
        // Some exports include a final aggregate total with blank MID/merchant columns.
        // Skip rows with no MID when MID column exists.
        if (midCol >= 0) {
          const mid = String(row[midCol] ?? "").trim();
          if (!mid) continue;
        }
        const n = normalizeNumberLike(row[volCol]);
        if (n == null) continue;
        sum += n;
        count++;
      }
      if (count > 0) {
        candidates.push({ value: sum, reason: `sum-column:${count}-rows` });
      }
    }
  }

  return candidates;
}

function chooseBestCandidate(candidates) {
  if (!candidates.length) return null;

  // Prefer non-zero positive numbers; then prefer larger magnitude (volume is usually largest number on page).
  const scored = candidates
    .map((c) => {
      const abs = Math.abs(c.value);
      const isZero = c.value === 0;
      const isNeg = c.value < 0;
      const penalty = (isZero ? 1e12 : 0) + (isNeg ? 1e6 : 0);
      return { ...c, score: abs - penalty };
    })
    .sort((a, b) => b.score - a.score);

  // If the only thing we found is 0, treat as "not found" to avoid false rollups.
  const firstNonZero = scored.find((s) => s.value !== 0);
  return firstNonZero ?? null;
}

function extractTotalVolumeFromWorkbook(filePath) {
  const wb = xlsx.readFile(filePath, {
    cellDates: true,
    cellText: false,
    cellNF: false,
  });

  const allCandidates = [];
  for (const sheetName of wb.SheetNames) {
    const sheet = wb.Sheets[sheetName];
    if (!sheet) continue;
    const cands = extractCandidateVolumesFromSheet(sheet).map((c) => ({
      ...c,
      sheet: sheetName,
    }));
    allCandidates.push(...cands);
  }

  const best = chooseBestCandidate(allCandidates);
  if (!best) return { volume: null, detail: null };
  return {
    volume: best.value,
    detail: { sheet: best.sheet, reason: best.reason },
  };
}

function classifyProviderFromFilename(filename) {
  const f = filename.toLowerCase();
  if (f.includes("activemids") || f.includes("active mids")) return "activemids";
  if (f.includes("openedge") || f.includes("open edge")) return "openedge";
  if (f.includes("transfirst")) return "transfirst";
  if (f.includes("translink")) return "translink";
  return "unknown";
}

function isLikelySourceVolumeFile(filename) {
  const f = filename.toLowerCase();
  if (!f.endsWith(".xlsx")) return false;

  // Exclude outputs/other artifacts
  // Combined is handled separately (it includes per-MID rows we may want).
  if (f.includes("combined")) return false;
  if (f.includes("rep incentive")) return false;
  if (f.includes("commission")) return false;
  if (f.includes("spiff")) return false;

  // Be permissive: attempt to read any remaining xlsx in the month folder.
  // Some source files don't include "transfirst/openedge/volume" in the filename.
  return true;
}

function isLikelyCombinedVolumeFile(filename) {
  const f = filename.toLowerCase();
  if (!f.endsWith(".xlsx")) return false;
  // Accept variants like:
  // - "April Combined.xlsx"
  // - "September Combined Volume.xlsx"
  // - "Combined.xlsx"
  if (!f.includes("combined")) return false;
  if (f === "combined.xlsx") return true;
  if (f.includes("combined volume")) return true;
  if (f.includes(" combined.xlsx")) return true;
  // Some files include only "Combined" (no "Volume")
  return /^.*combined.*\.xlsx$/.test(f);
}

function sumVolumeByHeaderInWorkbook(filePath) {
  const wb = xlsx.readFile(filePath, {
    cellDates: true,
    cellText: false,
    cellNF: false,
  });

  // Prefer first sheet; combined workbooks in this repo look like a single-sheet export.
  const sheetName = wb.SheetNames[0];
  const sheet = wb.Sheets[sheetName];
  const grid = xlsx.utils.sheet_to_json(sheet, { header: 1, raw: true });
  const header = (grid[0] || []).map((v) => (typeof v === "string" ? v.trim() : ""));

  const volumeCol = header.findIndex((h) => /processing volume/i.test(h) || /^volume$/i.test(h));
  const midCol = header.findIndex((h) => /^mid$/i.test(h));
  const merchantCol = header.findIndex((h) => /merchantname/i.test(h) || /merchant name/i.test(h));

  if (volumeCol < 0) {
    return { total: null, hibidMid: null, detail: { sheet: sheetName, reason: "no-volume-col" } };
  }

  let total = 0;
  let hibidMid = 0;
  let any = 0;

  for (let r = 1; r < grid.length; r++) {
    const row = grid[r];
    if (!Array.isArray(row)) continue;
    // Skip aggregate lines that have no MID (seen in some Translink exports)
    const mid = midCol >= 0 ? String(row[midCol] ?? "").trim() : "";
    if (midCol >= 0 && !mid) continue;
    const n = normalizeNumberLike(row[volumeCol]);
    if (n == null) continue;
    total += n;
    any++;

    const merchant = merchantCol >= 0 ? String(row[merchantCol] ?? "").trim() : "";
    const isHiBidMerchant = merchant.toUpperCase() === "HIBID";
    const isHiBidMid = mid === "0008788242909631"; // seen in 2026 April Combined
    if (isHiBidMerchant || isHiBidMid) hibidMid += n;
  }

  if (!any) {
    return { total: null, hibidMid: null, detail: { sheet: sheetName, reason: "no-numeric-rows" } };
  }

  // Guardrail: some "combined" files are small subsets (e.g., commissions/onboards).
  // Treat those as not-a-real combined export for totals/growth.
  if (any < 500) {
    return {
      total: null,
      hibidMid: null,
      detail: { sheet: sheetName, reason: `too-few-rows:${any}` },
    };
  }

  return {
    total,
    hibidMid,
    detail: { sheet: sheetName, reason: `sum-column:${any}-rows` },
  };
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

function ensureDir(p) {
  fs.mkdirSync(p, { recursive: true });
}

function getOutputDirs() {
  const { PROJECTS, OUTPUT_ROOT } = require("./lib/paths");
  ensureDir(PROJECTS.volume);
  ensureDir(PROJECTS.debug);
  return { root: OUTPUT_ROOT, current: PROJECTS.volume, debug: PROJECTS.debug };
}

function csvEscape(value) {
  const s = value == null ? "" : String(value);
  if (/[",\n]/.test(s)) return `"${s.replace(/"/g, '""')}"`;
  return s;
}

function main() {
  const volumeRoot = path.resolve(__dirname, "Volume");
  if (!isDirectory(volumeRoot)) {
    console.error(`Volume folder not found: ${volumeRoot}`);
    process.exit(1);
  }

  const years = listDirs(volumeRoot).filter((d) => /^\d{4}$/.test(d));
  const rows = [];
  const warnings = [];
  const combinedByMonth = [];

  for (const year of years) {
    const yearDir = path.join(volumeRoot, year);
    for (const month of listDirs(yearDir)) {
      const monthDir = path.join(yearDir, month);
      const ym = formatYearMonth(year, month);
      const monthFiles = listFiles(monthDir);

      // Combined rollup (supports "with HiBid MID" vs "without HiBid MID")
      const combinedCandidates = monthFiles.filter(isLikelyCombinedVolumeFile);
      if (combinedCandidates.length) {
        let best = null;
        for (const candidate of combinedCandidates) {
          const full = path.join(monthDir, candidate);
          try {
            const res = sumVolumeByHeaderInWorkbook(full);
            if (res.total == null) continue;
            if (!best || res.total > best.totalVolumeWithHiBidMid) {
              best = {
                year: Number(year),
                month,
                yearMonth: ym,
                totalVolumeWithHiBidMid: res.total,
                hibidMidVolume: res.hibidMid ?? 0,
                totalVolumeWithoutHiBidMid: res.total - (res.hibidMid ?? 0),
                sourceFile: candidate,
                sourceSheet: res.detail.sheet,
                parseReason: res.detail.reason,
              };
            }
          } catch (e) {
            warnings.push({
              year,
              month,
              provider: "combined",
              filename: candidate,
              warning: `read-error:${e && e.message ? e.message : String(e)}`,
            });
          }
        }

        if (best) {
          combinedByMonth.push(best);
        } else {
          // Only warn if we had candidates but none looked usable.
          warnings.push({
            year,
            month,
            provider: "combined",
            filename: combinedCandidates.join(" | "),
            warning: "no-usable-combined-found",
          });
        }
      }

      const files = monthFiles.filter(isLikelySourceVolumeFile);

      const byProvider = new Map();
      for (const f of files) {
        const provider = classifyProviderFromFilename(f);
        const key = provider === "unknown" ? `unknown:${f}` : provider;
        if (!byProvider.has(key)) byProvider.set(key, []);
        byProvider.get(key).push(f);
      }

      for (const [providerKey, providerFiles] of byProvider.entries()) {
        const provider = providerKey.startsWith("unknown:") ? "unknown" : providerKey;
        // If multiple files match, pick the one that yields a volume; prefer larger volume.
        let best = null;
        for (const filename of providerFiles) {
          const full = path.join(monthDir, filename);
          try {
            const { volume, detail } = extractTotalVolumeFromWorkbook(full);
            if (volume == null) {
              warnings.push({ year, month, provider, filename, warning: "no-volume-found" });
              continue;
            }
            if (!best || Math.abs(volume) > Math.abs(best.volume)) {
              best = { volume, filename, detail };
            }
          } catch (e) {
            warnings.push({
              year,
              month,
              provider,
              filename,
              warning: `read-error:${e && e.message ? e.message : String(e)}`,
            });
          }
        }

        if (best) {
          rows.push({
            year: Number(year),
            month,
            yearMonth: ym,
            provider,
            volume: best.volume,
            sourceFile: best.filename,
            sourceSheet: best.detail?.sheet ?? "",
            parseReason: best.detail?.reason ?? "",
          });
        }
      }
    }
  }

  // Build monthly totals across providers
  const totalsByMonth = new Map();
  for (const r of rows) {
    const key = r.yearMonth;
    const prev = totalsByMonth.get(key) ?? 0;
    totalsByMonth.set(key, prev + (Number.isFinite(r.volume) ? r.volume : 0));
  }

  // Prefer combined totals when available (avoids double-counting).
  const combinedByMonthMap = new Map(combinedByMonth.map((r) => [r.yearMonth, r]));
  const allMonths = new Set([...totalsByMonth.keys(), ...combinedByMonthMap.keys()]);
  const preferredMonthlyTotals = Array.from(allMonths)
    .map((yearMonth) => {
      const combined = combinedByMonthMap.get(yearMonth);
      if (combined) {
        return { yearMonth, totalVolume: combined.totalVolumeWithHiBidMid, source: "combined" };
      }
      return { yearMonth, totalVolume: totalsByMonth.get(yearMonth) ?? 0, source: "providers" };
    })
    .sort((a, b) => a.yearMonth.localeCompare(b.yearMonth));

  const preferredMonthlyTotalsExHiBidMid = Array.from(allMonths)
    .map((yearMonth) => {
      const combined = combinedByMonthMap.get(yearMonth);
      if (combined) {
        return {
          yearMonth,
          totalVolumeWithoutHiBidMid: combined.totalVolumeWithoutHiBidMid,
          hibidMidVolume: combined.hibidMidVolume,
          source: "combined",
        };
      }
      return {
        yearMonth,
        totalVolumeWithoutHiBidMid: null,
        hibidMidVolume: null,
        source: "missing-combined",
      };
    })
    .sort((a, b) => a.yearMonth.localeCompare(b.yearMonth));

  const out = getOutputDirs();

  const jsonOut = {
    generatedAt: new Date().toISOString(),
    sourceRoot: volumeRoot,
    rows,
    combinedByMonth,
    monthlyTotals: Array.from(totalsByMonth.entries())
      .map(([yearMonth, totalVolume]) => ({ yearMonth, totalVolume }))
      .sort((a, b) => a.yearMonth.localeCompare(b.yearMonth)),
    preferredMonthlyTotals,
    preferredMonthlyTotalsExHiBidMid,
    warnings,
  };

  fs.writeFileSync(path.join(out.debug, "volume-rollup.json"), JSON.stringify(jsonOut, null, 2));

  const csvHeader = [
    "yearMonth",
    "year",
    "month",
    "provider",
    "volume",
    "sourceFile",
    "sourceSheet",
    "parseReason",
  ];
  const csvLines = [csvHeader.join(",")];
  for (const r of rows.sort((a, b) => a.yearMonth.localeCompare(b.yearMonth))) {
    csvLines.push(
      [
        r.yearMonth,
        r.year,
        r.month,
        r.provider,
        r.volume,
        r.sourceFile,
        r.sourceSheet,
        r.parseReason,
      ]
        .map(csvEscape)
        .join(",")
    );
  }
  fs.writeFileSync(path.join(out.debug, "volume-rollup.csv"), csvLines.join("\n"));

  const monthlyCsvHeader = ["yearMonth", "totalVolume"];
  const monthlyCsvLines = [monthlyCsvHeader.join(",")];
  for (const r of jsonOut.monthlyTotals) {
    monthlyCsvLines.push([r.yearMonth, r.totalVolume].map(csvEscape).join(","));
  }
  fs.writeFileSync(path.join(out.debug, "volume-monthly-totals.csv"), monthlyCsvLines.join("\n"));

  const preferredCsvHeader = ["yearMonth", "totalVolume", "source"];
  const preferredCsvLines = [preferredCsvHeader.join(",")];
  for (const r of preferredMonthlyTotals) {
    preferredCsvLines.push([r.yearMonth, r.totalVolume, r.source].map(csvEscape).join(","));
  }
  fs.writeFileSync(path.join(out.current, "volume-monthly-totals-preferred.csv"), preferredCsvLines.join("\n"));

  const exHeader = ["yearMonth", "totalVolumeWithoutHiBidMid", "hibidMidVolume", "source"];
  const exLines = [exHeader.join(",")];
  for (const r of preferredMonthlyTotalsExHiBidMid) {
    exLines.push(
      [r.yearMonth, r.totalVolumeWithoutHiBidMid, r.hibidMidVolume, r.source].map(csvEscape).join(",")
    );
  }
  fs.writeFileSync(path.join(out.current, "volume-monthly-totals-ex-hibid-mid.csv"), exLines.join("\n"));

  // Combined split totals (if present)
  const combinedHeader = [
    "yearMonth",
    "year",
    "month",
    "totalVolumeWithHiBidMid",
    "hibidMidVolume",
    "totalVolumeWithoutHiBidMid",
    "sourceFile",
    "sourceSheet",
    "parseReason",
  ];
  const combinedLines = [combinedHeader.join(",")];
  for (const r of combinedByMonth.sort((a, b) => a.yearMonth.localeCompare(b.yearMonth))) {
    combinedLines.push(
      [
        r.yearMonth,
        r.year,
        r.month,
        r.totalVolumeWithHiBidMid,
        r.hibidMidVolume,
        r.totalVolumeWithoutHiBidMid,
        r.sourceFile,
        r.sourceSheet,
        r.parseReason,
      ]
        .map(csvEscape)
        .join(",")
    );
  }
  fs.writeFileSync(path.join(out.current, "volume-combined-split.csv"), combinedLines.join("\n"));

  console.log(`Wrote ${rows.length} provider rows to ${path.join(out.debug, "volume-rollup.csv")}`);
  console.log(
    `Wrote ${jsonOut.monthlyTotals.length} monthly totals to ${path.join(out.debug, "volume-monthly-totals.csv")}`
  );
  console.log(`Wrote ${preferredMonthlyTotals.length} preferred totals to ${path.join(out.current, "volume-monthly-totals-preferred.csv")}`);
  console.log(`Wrote ex-HiBid totals to ${path.join(out.current, "volume-monthly-totals-ex-hibid-mid.csv")}`);
  console.log(`Wrote ${combinedByMonth.length} combined rows to ${path.join(out.current, "volume-combined-split.csv")}`);
  if (warnings.length) {
    console.log(`Warnings: ${warnings.length} (see ${path.join(out.debug, "volume-rollup.json")})`);
  }
}

main();

