/**
 * Build a Slack-ready monthly executive summary from payments outputs.
 *
 * Usage:
 *   node exec-summary.js              # latest month in adoption-monthly.csv
 *   node exec-summary.js 2026-07
 *
 * Writes:
 *   output/exec-summary/LATEST-slack.md
 *   output/exec-summary/<YYYY-MM>-slack.md
 *   output/exec-summary/archive/<YYYY-MM>/...
 */

const fs = require("fs");
const path = require("path");
const xlsx = require("xlsx");
const { PROJECTS, GLOBAL_WORKBOOK, VOLUME_ROOT, GLOBAL_DIR } = require("./lib/paths");
const { ensureDir, snapshotProject } = require("./lib/archive");

function parseCsv(filePath) {
  const text = fs.readFileSync(filePath, "utf8");
  const lines = text.split(/\r?\n/).filter((l) => l.trim().length);
  if (!lines.length) return [];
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

function toNum(v) {
  const n = Number(String(v ?? "").trim());
  return Number.isFinite(n) ? n : null;
}

function prevMonthKey(ym) {
  const [yy, mm] = String(ym).split("-").map(Number);
  const d = new Date(Date.UTC(yy, mm - 1, 1));
  d.setUTCMonth(d.getUTCMonth() - 1);
  return `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, "0")}`;
}

function yoyKey(ym) {
  const [yy, mm] = String(ym).split("-").map(Number);
  return `${yy - 1}-${String(mm).padStart(2, "0")}`;
}

function titleFromYearMonth(ym) {
  const [yy, mm] = String(ym).split("-");
  const date = new Date(Date.UTC(Number(yy), Number(mm) - 1, 1));
  return date.toLocaleString("en-US", { month: "long", year: "numeric", timeZone: "UTC" });
}

function fmtMoney(n, { compact = false } = {}) {
  if (n == null) return "—";
  if (compact) {
    const abs = Math.abs(n);
    if (abs >= 1e6) return `${n < 0 ? "-" : ""}$${(abs / 1e6).toFixed(1)}M`;
    if (abs >= 1e3) return `${n < 0 ? "-" : ""}$${(abs / 1e3).toFixed(0)}K`;
  }
  return `$${Math.round(n).toLocaleString("en-US")}`;
}

function fmtPct(p, digits = 1) {
  if (p == null) return "—";
  return `${(p * 100).toFixed(digits)}%`;
}

function fmtPp(curr, prev) {
  if (curr == null || prev == null) return null;
  return (curr - prev) * 100;
}

function pctDelta(curr, prev) {
  if (curr == null || prev == null || prev === 0) return null;
  return (curr - prev) / prev;
}

function signedPct(p) {
  if (p == null) return "—";
  const s = `${(p * 100).toFixed(1)}%`;
  return p > 0 ? `+${s}` : s;
}

function signedPp(pp) {
  if (pp == null) return "—";
  const s = `${pp.toFixed(1)}pp`;
  return pp > 0 ? `+${s}` : s;
}

function signedMoney(n) {
  if (n == null) return "—";
  const base = fmtMoney(Math.abs(n), { compact: true });
  if (n > 0) return `+${base}`;
  if (n < 0) return `-${base}`;
  return base;
}

function resolveGlobalPath() {
  if (fs.existsSync(GLOBAL_WORKBOOK)) return GLOBAL_WORKBOOK;
  const legacy = path.join(VOLUME_ROOT, "Global Payments Volume - 402 Ventures.xlsx");
  if (fs.existsSync(legacy)) return legacy;
  return null;
}

/** Read merchants setup / processed for a calendar month from the Global workbook. */
function readGlobalMonth(ym) {
  const filePath = resolveGlobalPath();
  if (!filePath) return null;
  const wb = xlsx.readFile(filePath, { raw: true, cellDates: true });
  const sh = wb.Sheets[wb.SheetNames[0]];
  const grid = xlsx.utils.sheet_to_json(sh, { header: 1, raw: true, cellDates: true });
  const [yy, mm] = ym.split("-").map(Number);
  for (let i = 1; i < grid.length; i++) {
    const row = grid[i];
    if (!row || row[0] == null) continue;
    let d = row[0];
    if (!(d instanceof Date)) {
      // Excel serial
      if (typeof d === "number") {
        const epoch = Date.UTC(1899, 11, 30);
        d = new Date(epoch + d * 86400000);
      } else continue;
    }
    if (d.getUTCFullYear() === yy && d.getUTCMonth() + 1 === mm) {
      return {
        merchantsSetup: toNum(row[2]),
        merchantGrowth: toNum(row[3]),
        merchantsProcessed: toNum(row[4]),
        percentProcessed: toNum(row[5]),
        hibidVolume: toNum(row[6]),
        merchantVolume: toNum(row[7]),
        totalVolume: toNum(row[8]),
      };
    }
  }
  return null;
}

function topMovers(rows, yearMonth, { limit = 5 } = {}) {
  const monthRows = rows.filter((r) => r.yearMonth === yearMonth);
  const growers = monthRows
    .filter((r) => toNum(r.delta) > 0)
    .sort((a, b) => toNum(b.delta) - toNum(a.delta))
    .slice(0, limit);
  const decliners = monthRows
    .filter((r) => toNum(r.delta) < 0)
    .sort((a, b) => toNum(a.delta) - toNum(b.delta))
    .slice(0, limit);
  return { growers, decliners };
}

function moverLine(r) {
  const name = (r.merchantName || r.mid || "Unknown").trim();
  const delta = toNum(r.delta);
  const prev = toNum(r.previousVolume);
  const pct = toNum(r.pctChange);
  let pctBit = "";
  if (prev === 0 || prev == null) pctBit = " · new / returning";
  else if (pct != null && Number.isFinite(pct)) pctBit = ` (${signedPct(pct)})`;
  return `• ${name}: ${signedMoney(delta)}${pctBit}`;
}

function buildNarrative({ ym, curr, prev, yoy, global, momMovers }) {
  const vol = toNum(curr.volume);
  const volPrev = prev ? toNum(prev.volume) : null;
  const volYoy = yoy ? toNum(yoy.volume) : null;
  const gmvEx = toNum(curr.gmvExRealEstate);
  const gmvExPrev = prev ? toNum(prev.gmvExRealEstate) : null;
  const gmvExYoy = yoy ? toNum(yoy.gmvExRealEstate) : null;
  const adoptEx = toNum(curr.adoptionPctWithoutHiBidMidExRealEstate);
  const adoptExPrev = prev ? toNum(prev.adoptionPctWithoutHiBidMidExRealEstate) : null;
  const adoptExYoy = yoy ? toNum(yoy.adoptionPctWithoutHiBidMidExRealEstate) : null;
  const hibid = toNum(curr.hibidMidVolume);
  const volExHiBid = toNum(curr.volumeWithoutHiBidMid);

  const momVol = pctDelta(vol, volPrev);
  const yoyVol = pctDelta(vol, volYoy);
  const momGmv = pctDelta(gmvEx, gmvExPrev);
  const yoyGmv = pctDelta(gmvEx, gmvExYoy);
  const momAdoptPp = fmtPp(adoptEx, adoptExPrev);
  const yoyAdoptPp = fmtPp(adoptEx, adoptExYoy);

  // Headline: lead with the most executive-relevant story
  let headline;
  if (adoptEx != null && momAdoptPp != null && momAdoptPp > 0 && momVol != null && momVol < 0) {
    headline = `Adoption rose even as processing volume softened — payments captured a larger share of marketplace GMV.`;
  } else if (yoyVol != null && yoyVol > 0.1) {
    headline = `Processing volume up ${signedPct(yoyVol)} YoY with adoption at ${fmtPct(adoptEx)}.`;
  } else if (momAdoptPp != null && Math.abs(momAdoptPp) >= 0.5) {
    headline = `Adoption ${momAdoptPp >= 0 ? "improved" : "eased"} ${signedPp(momAdoptPp)} MoM to ${fmtPct(adoptEx)}.`;
  } else {
    headline = `Global Payments update for ${titleFromYearMonth(ym)}.`;
  }

  const bigDecliner = momMovers.decliners[0];
  const bigGrower = momMovers.growers[0];
  const concentrationNote =
    bigDecliner && Math.abs(toNum(bigDecliner.delta) || 0) > 1_000_000
      ? `MoM volume was heavily influenced by ${String(bigDecliner.merchantName).trim()} (${signedMoney(toNum(bigDecliner.delta))}).`
      : null;

  const lines = [];
  lines.push(`*Global Payments — ${titleFromYearMonth(ym)}*`);
  lines.push("");
  lines.push(headline);
  lines.push("");
  lines.push("*Headline KPIs*");
  lines.push(
    `• Processing volume: *${fmtMoney(vol, { compact: true })}* (${signedPct(momVol)} MoM · ${signedPct(yoyVol)} YoY)`
  );
  lines.push(
    `• GMV ex–Real Estate: *${fmtMoney(gmvEx, { compact: true })}* (${signedPct(momGmv)} MoM · ${signedPct(yoyGmv)} YoY)`
  );
  lines.push(
    `• Adoption ex–RE (ex–HiBid MID): *${fmtPct(adoptEx)}* (${signedPp(momAdoptPp)} MoM · ${signedPp(yoyAdoptPp)} YoY)`
  );
  if (volExHiBid != null) {
    lines.push(
      `• Volume ex–HiBid MID: *${fmtMoney(volExHiBid, { compact: true })}* · HiBid MID: *${fmtMoney(hibid, { compact: true })}*`
    );
  }
  if (global) {
    lines.push(
      `• Merchants: *${Math.round(global.merchantsSetup).toLocaleString("en-US")}* setup (${global.merchantGrowth >= 0 ? "+" : ""}${Math.round(global.merchantGrowth)}) · *${Math.round(global.merchantsProcessed).toLocaleString("en-US")}* processed (${fmtPct(global.percentProcessed)} of setup)`
    );
  }
  lines.push("");
  lines.push("*What this means*");
  if (momVol != null && momGmv != null && adoptEx != null) {
    if (momVol < 0 && momGmv < 0 && momAdoptPp != null && momAdoptPp > 0) {
      lines.push(
        `• Marketplace GMV and GP volume both declined MoM, but adoption still expanded — a quality signal that payments penetration is improving independent of seasonal GMV.`
      );
    } else if (momVol > 0 && momAdoptPp != null && momAdoptPp > 0) {
      lines.push(`• Both volume and adoption moved up MoM — broad-based payments growth.`);
    } else if (momVol < 0 && momAdoptPp != null && momAdoptPp < 0) {
      lines.push(`• Volume and adoption both softened MoM — watch merchant activity and large-account concentration.`);
    } else {
      lines.push(
        `• Volume ${momVol >= 0 ? "grew" : "declined"} MoM while adoption ${momAdoptPp != null && momAdoptPp >= 0 ? "held/improved" : "softened"}; YoY volume is ${yoyVol != null && yoyVol >= 0 ? "ahead" : "behind"} last year.`
      );
    }
  }
  if (yoyVol != null) {
    lines.push(
      `• vs ${titleFromYearMonth(yoyKey(ym))}: volume ${signedPct(yoyVol)}, adoption ${signedPp(yoyAdoptPp)} — ${yoyVol > 0 ? "healthy year-over-year scale." : "YoY volume needs attention."}`
    );
  }
  if (global && global.merchantGrowth != null) {
    lines.push(
      `• Network grew by ${Math.round(global.merchantGrowth)} setup merchants; active processors were roughly flat, so penetration ${global.percentProcessed != null && global.percentProcessed < 0.42 ? "ticked down slightly as the setup base expanded." : "held steady."}`
    );
  }
  if (concentrationNote) lines.push(`• ${concentrationNote}`);
  if (bigGrower) {
    lines.push(
      `• Largest MoM add: ${String(bigGrower.merchantName).trim()} (${signedMoney(toNum(bigGrower.delta))}).`
    );
  }
  lines.push("");
  lines.push("*Top MoM growers*");
  for (const r of momMovers.growers.slice(0, 5)) lines.push(moverLine(r));
  lines.push("");
  lines.push("*Top MoM decliners*");
  for (const r of momMovers.decliners.slice(0, 5)) lines.push(moverLine(r));
  lines.push("");
  lines.push("_Sources: Combined Translink + ActiveMIDs volume, warehouse GMV (`dim.auction`), Global Payments workbook. Full deck in `output/decks`._");

  return lines.join("\n");
}

function main() {
  const argYm = process.argv[2] || null;
  const adoptionPath = path.join(PROJECTS.adoption, "adoption-monthly.csv");
  const momPath = path.join(PROJECTS.growth, "top-growers-decliners-mom.csv");

  if (!fs.existsSync(adoptionPath)) {
    console.error(`Missing ${adoptionPath}. Run the monthly job first.`);
    process.exit(1);
  }

  const adoption = parseCsv(adoptionPath).sort((a, b) =>
    String(a.yearMonth).localeCompare(String(b.yearMonth))
  );
  const ym = argYm || adoption[adoption.length - 1]?.yearMonth;
  if (!ym) {
    console.error("No adoption rows found.");
    process.exit(1);
  }

  const curr = adoption.find((r) => r.yearMonth === ym);
  if (!curr) {
    console.error(`No adoption row for ${ym}`);
    process.exit(1);
  }
  const prev = adoption.find((r) => r.yearMonth === prevMonthKey(ym)) || null;
  const yoy = adoption.find((r) => r.yearMonth === yoyKey(ym)) || null;
  const momRows = fs.existsSync(momPath) ? parseCsv(momPath) : [];
  const momMovers = topMovers(momRows, ym, { limit: 8 });
  const global = readGlobalMonth(ym);

  const slackText = buildNarrative({ ym, curr, prev, yoy, global, momMovers });

  ensureDir(PROJECTS.execSummary);
  const datedName = `${ym}-slack.md`;
  const datedPath = path.join(PROJECTS.execSummary, datedName);
  const latestPath = path.join(PROJECTS.execSummary, "LATEST-slack.md");
  fs.writeFileSync(datedPath, slackText + "\n");
  fs.writeFileSync(latestPath, slackText + "\n");
  snapshotProject("execSummary", ym, [datedName, "LATEST-slack.md"], { force: true });

  console.log(`Wrote ${datedPath}`);
  console.log(`Wrote ${latestPath}`);
  console.log("\n----- Slack paste -----\n");
  console.log(slackText);
}

main();
