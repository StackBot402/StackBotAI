const fs = require("fs");
const path = require("path");

function parseCsv(filePath) {
  const text = fs.readFileSync(filePath, "utf8");
  const lines = text.split(/\r?\n/).filter((l) => l.trim().length);
  if (lines.length === 0) return [];
  const header = lines[0].split(",").map((h) => h.trim());
  const rows = [];
  for (const line of lines.slice(1)) {
    const cols = [];
    let cur = "";
    let inQuotes = false;
    for (let i = 0; i < line.length; i++) {
      const ch = line[i];
      if (ch === '"' && line[i + 1] === '"') {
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

    const obj = {};
    for (let i = 0; i < header.length; i++) obj[header[i]] = (cols[i] ?? "").trim();
    rows.push(obj);
  }
  return rows;
}

function toNumberOrNull(v) {
  if (v == null) return null;
  const s = String(v).trim();
  if (!s) return null;
  const n = Number(s);
  return Number.isFinite(n) ? n : null;
}

function pct(numer, denom) {
  if (numer == null || denom == null) return null;
  if (!Number.isFinite(numer) || !Number.isFinite(denom) || denom === 0) return null;
  return numer / denom;
}

function csvEscape(value) {
  const s = value == null ? "" : String(value);
  if (/[",\n]/.test(s)) return `"${s.replace(/"/g, '""')}"`;
  return s;
}

function main() {
  const { PROJECTS } = require("./lib/paths");
  const volumePreferred = path.join(PROJECTS.volume, "volume-monthly-totals-preferred.csv");
  const volumeExHiBid = path.join(PROJECTS.volume, "volume-monthly-totals-ex-hibid-mid.csv");
  const gmvMonthly = path.join(PROJECTS.adoption, "gmv-monthly.csv");

  if (!fs.existsSync(volumePreferred)) {
    console.error(`Missing ${volumePreferred}. Run: npm run rollup:volume`);
    process.exit(1);
  }
  if (!fs.existsSync(gmvMonthly)) {
    console.error(`Missing ${gmvMonthly}. Refresh via: node fetch-gmv.js (HiBid MCP + --from-mcp-json)`);
    process.exit(1);
  }

  const vol = parseCsv(volumePreferred);
  const ex = fs.existsSync(volumeExHiBid) ? parseCsv(volumeExHiBid) : [];
  const gmv = parseCsv(gmvMonthly);

  const exByMonth = new Map(ex.map((r) => [r.yearMonth, r]));
  const gmvByMonth = new Map(gmv.map((r) => [r.yearMonth, r]));

  const rows = [];
  for (const r of vol) {
    const yearMonth = r.yearMonth;
    const totalVolume = toNumberOrNull(r.totalVolume);
    const source = r.source;

    const g = gmvByMonth.get(yearMonth);
    const gmvVal = g ? toNumberOrNull(g.gmv) : null;
    const gmvExReVal = g ? toNumberOrNull(g.gmvExRealEstate) : null;

    const exRow = exByMonth.get(yearMonth);
    const totalVolumeWithoutHiBidMid = exRow ? toNumberOrNull(exRow.totalVolumeWithoutHiBidMid) : null;
    const hibidMidVolume = exRow ? toNumberOrNull(exRow.hibidMidVolume) : null;

    rows.push({
      yearMonth,
      volume: totalVolume,
      volumeSource: source,
      volumeWithoutHiBidMid: totalVolumeWithoutHiBidMid,
      hibidMidVolume,
      gmv: gmvVal,
      gmvExRealEstate: gmvExReVal,
      adoptionPct: pct(totalVolume, gmvVal),
      adoptionPctExRealEstate: pct(totalVolume, gmvExReVal),
      adoptionPctWithoutHiBidMid: pct(totalVolumeWithoutHiBidMid, gmvVal),
      adoptionPctWithoutHiBidMidExRealEstate: pct(totalVolumeWithoutHiBidMid, gmvExReVal),
    });
  }

  const header = [
    "yearMonth",
    "volume",
    "volumeSource",
    "volumeWithoutHiBidMid",
    "hibidMidVolume",
    "gmv",
    "gmvExRealEstate",
    "adoptionPct",
    "adoptionPctExRealEstate",
    "adoptionPctWithoutHiBidMid",
    "adoptionPctWithoutHiBidMidExRealEstate",
  ];

  const lines = [header.join(",")];
  for (const r of rows) {
    lines.push(
      header
        .map((k) => {
          const v = r[k];
          // keep pct as decimal; user can format as % in Excel
          return csvEscape(v == null ? "" : v);
        })
        .join(",")
    );
  }

  fs.mkdirSync(PROJECTS.adoption, { recursive: true });
  const outPath = path.join(PROJECTS.adoption, "adoption-monthly.csv");
  fs.writeFileSync(outPath, lines.join("\n"));
  console.log(`Wrote adoption report to ${outPath}`);
}

main();

