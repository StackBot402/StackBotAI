const fs = require("fs");
const path = require("path");
const pptxgen = require("pptxgenjs");

// NOTE: This script generates a 3-slide deck:
// 1) Executive summary with KPIs + MoM/YoY deltas
// 2) Trend charts (Volume vs GMV ex-RE, Active vs Total merchants)
// 3) Top movers / decliners (MoM + YoY), never blank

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

function fmtMoney(n) {
  if (n == null) return "—";
  return `$${Math.round(n).toLocaleString("en-US")}`;
}

function fmtPct(p) {
  if (p == null) return "—";
  return `${(p * 100).toFixed(1)}%`;
}

function fmtInt(n) {
  if (n == null) return "—";
  return `${Math.round(n).toLocaleString("en-US")}`;
}

function getLatestMonth(rows) {
  const sorted = [...rows].sort((a, b) => String(a.yearMonth).localeCompare(String(b.yearMonth)));
  return sorted.at(-1) ?? null;
}

function prevMonthKey(ym) {
  const [yy, mm] = String(ym).split("-").map((x) => Number(x));
  if (!yy || !mm) return null;
  const d = new Date(Date.UTC(yy, mm - 1, 1));
  d.setUTCMonth(d.getUTCMonth() - 1);
  const y2 = d.getUTCFullYear();
  const m2 = String(d.getUTCMonth() + 1).padStart(2, "0");
  return `${y2}-${m2}`;
}

function titleFromYearMonth(ym) {
  const [yy, mm] = String(ym).split("-");
  const date = new Date(Date.UTC(Number(yy), Number(mm) - 1, 1));
  const month = date.toLocaleString("en-US", { month: "long", timeZone: "UTC" });
  return `${month} ${yy}`;
}

function yoyKey(ym) {
  const [yy, mm] = String(ym).split("-").map((x) => Number(x));
  if (!yy || !mm) return null;
  return `${yy - 1}-${String(mm).padStart(2, "0")}`;
}

function delta(curr, prev) {
  if (curr == null || prev == null) return null;
  if (!Number.isFinite(curr) || !Number.isFinite(prev)) return null;
  return curr - prev;
}

function pctDelta(curr, prev) {
  if (curr == null || prev == null) return null;
  if (!Number.isFinite(curr) || !Number.isFinite(prev) || prev === 0) return null;
  return (curr - prev) / prev;
}

function findComparisonRows(rows, latestYm, kind) {
  // rows: parsed CSV with "comparison" like "MoM:2026-02→2026-03"
  // We want any comparison that ends with the latestYm.
  const suffix = `→${latestYm}`;
  return rows.filter(
    (r) =>
      typeof r.comparison === "string" &&
      r.comparison.startsWith(`${kind}:`) &&
      r.comparison.includes(suffix)
  );
}

function pickTopDelta(rows, n) {
  const withDelta = rows
    .map((r) => ({
      ...r,
      delta: toNum(r.delta),
      currentVolume: toNum(r.currentVolume),
      previousVolume: toNum(r.previousVolume),
    }))
    .filter((r) => r.delta != null);
  const growers = [...withDelta].filter((r) => r.delta > 0).sort((a, b) => b.delta - a.delta).slice(0, n);
  const decliners = [...withDelta].filter((r) => r.delta < 0).sort((a, b) => a.delta - b.delta).slice(0, n);
  return { growers, decliners };
}

function fmtPctChange(curr, prev) {
  if (curr == null || prev == null) return "—";
  if (!Number.isFinite(curr) || !Number.isFinite(prev) || prev === 0) return "—";
  return `${(((curr - prev) / prev) * 100).toFixed(1)}%`;
}

function addTableBlock(pptx, slide, { x, y, w, h, title, subtitle, rows, accent, maxRows = 5, fontSize = 10.5 }) {
  slide.addShape(pptx.ShapeType.roundRect, {
    x,
    y,
    w,
    h,
    fill: { color: "FFFFFF" },
    line: { color: "E5E7EB", width: 1 },
    radius: 10,
  });
  slide.addText(title, {
    x: x + 0.25,
    y: y + 0.2,
    w: w - 0.5,
    h: 0.35,
    fontFace: "Aptos",
    fontSize: 14,
    bold: true,
    color: "111827",
  });
  if (subtitle) {
    slide.addText(subtitle, {
      x: x + 0.25,
      y: y + 0.55,
      w: w - 0.5,
      h: 0.3,
      fontFace: "Aptos",
      fontSize: 11,
      color: "6B7280",
    });
  }

  const header = ["Merchant", "Δ Volume", "%", "Current", "Previous"];
  const body = rows.length
    ? rows.map((r) => {
        const name = (r.merchantName || "").trim() || r.mid || "—";
        const delta = toNum(r.delta);
        const curr = toNum(r.currentVolume);
        const prev = toNum(r.previousVolume);
        return [
          name,
          fmtMoney(delta),
          fmtPctChange(curr, prev),
          fmtMoney(curr),
          fmtMoney(prev),
        ];
      })
    : [["No comparison data available for this period.", "", "", "", ""]];

  const sliced = body.slice(0, maxRows);

  // Add table
  slide.addTable([header, ...sliced], {
    x: x + 0.25,
    y: y + 0.9,
    w: w - 0.5,
    h: h - 1.15,
    fontFace: "Aptos",
    fontSize,
    border: { pt: 0.5, color: "E5E7EB" },
    fill: "FFFFFF",
    colW: [w * 0.43, w * 0.14, w * 0.09, w * 0.17, w * 0.17],
    rowH: 0.28,
    color: "0F172A",
    valign: "mid",
    // Header styling
    bold: true,
    fillHead: accent || "EEF2FF",
    colorHead: "0F172A",
  });
}

function addLineChart(pptx, slide, { x, y, w, h, title, categories, series }) {
  slide.addShape(pptx.ShapeType.roundRect, {
    x,
    y,
    w,
    h,
    fill: { color: "FFFFFF" },
    line: { color: "E5E7EB", width: 1 },
    radius: 10,
  });
  slide.addText(title, {
    x: x + 0.25,
    y: y + 0.2,
    w: w - 0.5,
    h: 0.35,
    fontFace: "Aptos",
    fontSize: 14,
    bold: true,
    color: "111827",
  });

  const chartData = series.map((s) => ({
    name: s.name,
    labels: categories,
    values: s.values,
  }));

  slide.addChart(pptx.ChartType.line, chartData, {
    x: x + 0.25,
    y: y + 0.6,
    w: w - 0.5,
    h: h - 0.85,
    showLegend: true,
    legendPos: "b",
    valAxisLabelFormatCode: "0",
    catAxisLabelRotation: 0,
    dataLabelPosition: "none",
  });
}

function addDualAxisLineChart(pptx, slide, { x, y, w, h, title, categories, left, right }) {
  // Uses PptxGenJS multi-chart support with secondaryValAxis.
  slide.addShape(pptx.ShapeType.roundRect, {
    x,
    y,
    w,
    h,
    fill: { color: "FFFFFF" },
    line: { color: "E5E7EB", width: 1 },
    radius: 10,
  });
  slide.addText(title, {
    x: x + 0.25,
    y: y + 0.2,
    w: w - 0.5,
    h: 0.35,
    fontFace: "Aptos",
    fontSize: 14,
    bold: true,
    color: "111827",
  });

  const dataLeft = [
    {
      name: left.name,
      labels: categories,
      values: left.values,
    },
  ];
  const dataRight = [
    {
      name: right.name,
      labels: categories,
      values: right.values,
    },
  ];

  // Combo charts use signature: addChart(typeArray, data, options)
  // `data` can be [] when each type contains its own data.
  slide.addChart(
    [
      { type: pptx.ChartType.line, data: dataLeft, options: { secondaryValAxis: false } },
      { type: pptx.ChartType.line, data: dataRight, options: { secondaryValAxis: true } },
    ],
    [],
    {
      x: x + 0.25,
      y: y + 0.6,
      w: w - 0.5,
      h: h - 0.85,
      showLegend: true,
      legendPos: "b",
      dataLabelPosition: "none",
      // Ensure PPT builds a secondary value axis
      valAxes: [{}, {}],
      // Guardrails: keep plotArea fill/border well-typed (string colors)
      plotArea: { fill: { color: "FFFFFF" }, border: { color: "E5E7EB", pt: 1 } },
    }
  );
}

function addKpiTile(pptx, slide, { x, y, w, h, label, value, note }) {
  slide.addShape(pptx.ShapeType.roundRect, {
    x,
    y,
    w,
    h,
    fill: { color: "FFFFFF" },
    line: { color: "E5E7EB", width: 1 },
    radius: 10,
  });
  slide.addText(label, {
    x: x + 0.2,
    y: y + 0.15,
    w: w - 0.4,
    h: 0.3,
    fontFace: "Aptos",
    fontSize: 12,
    color: "6B7280",
  });
  slide.addText(value, {
    x: x + 0.2,
    y: y + 0.5,
    w: w - 0.4,
    h: 0.6,
    fontFace: "Aptos Display",
    fontSize: 28,
    bold: true,
    color: "111827",
  });
  if (note) {
    slide.addText(note, {
      x: x + 0.2,
      y: y + 1.2,
      w: w - 0.4,
      h: 0.35,
      fontFace: "Aptos",
      fontSize: 11,
      color: "6B7280",
    });
  }
}

function addHeaderBand(pptx, slide, { title, rightTitle }) {
  // Navy header
  slide.addShape(pptx.ShapeType.rect, { x: 0, y: 0, w: 13.333, h: 1.0, fill: { color: "0B1F3B" } });
  slide.addText(title, {
    x: 0.6,
    y: 0.25,
    w: 12.2,
    h: 0.5,
    fontFace: "Aptos Display",
    fontSize: 26,
    bold: true,
    color: "FFFFFF",
  });
  if (rightTitle) {
    slide.addText(rightTitle, {
      x: 10.6,
      y: 0.32,
      w: 2.6,
      h: 0.4,
      fontFace: "Aptos",
      fontSize: 14,
      color: "CBD5E1",
      align: "right",
    });
  }
}

function detectMerchantsFile(baseDir) {
  // User will drop a folder named like "Global Payments Volume 402 ventures".
  // We'll search within payments-reporting/ for that folder when it exists.
  const candidates = [
    path.join(baseDir, "Global Payments Volume 402 ventures"),
    path.join(baseDir, "Global Payments Volume 402 Ventures"),
    path.join(baseDir, "Global Payments Volume 402 ventures".toLowerCase()),
  ];
  const root = candidates.find((p) => fs.existsSync(p) && fs.statSync(p).isDirectory());
  if (!root) return null;

  const files = fs.readdirSync(root).filter((f) => /\.(csv|xlsx)$/i.test(f));
  if (!files.length) return null;

  // Prefer CSV if present (easy to parse), else first XLSX.
  const csv = files.find((f) => /\.csv$/i.test(f));
  return path.join(root, csv || files[0]);
}

function parseMerchantMetrics(paymentsReportingDir) {
  // Expected output shape:
  // { yearMonth, totalMerchants, activeMerchants }
  // If we can't parse, return [] (and deck will show "data not loaded").
  const f = detectMerchantsFile(paymentsReportingDir);
  if (!f) return [];

  try {
    if (/\.csv$/i.test(f)) {
      const rows = parseCsv(f);
      // Try to map headers flexibly.
      // yearMonth: "2026-04" or "April 2026" (we'll only support YYYY-MM here)
      const out = [];
      for (const r of rows) {
        const ym =
          r.yearMonth ||
          r.YearMonth ||
          r["Year Month"] ||
          r.month ||
          r.Month ||
          r["Year-Month"];
        const total = toNum(r.totalMerchants ?? r["Total Merchants"] ?? r.total ?? r["Total"]);
        const active = toNum(r.activeMerchants ?? r["Active Merchants"] ?? r.active ?? r["Processed Merchants"] ?? r.processed);
        if (ym && (total != null || active != null)) out.push({ yearMonth: String(ym).trim(), totalMerchants: total, activeMerchants: active });
      }
      return out.filter((r) => /^\d{4}-\d{2}$/.test(r.yearMonth)).sort((a, b) => a.yearMonth.localeCompare(b.yearMonth));
    }

    // XLSX parsing (simple: first sheet, header row).
    const xlsx = require("xlsx");
    const wb = xlsx.readFile(f);
    const sh = wb.Sheets[wb.SheetNames[0]];
    const grid = xlsx.utils.sheet_to_json(sh, { header: 1, raw: true });
    const header = (grid[0] || []).map((v) => String(v ?? "").trim().toLowerCase());
    const ymCol = header.findIndex((h) => h === "yearmonth" || h === "year month" || h.includes("year") && h.includes("month"));
    const totalCol = header.findIndex((h) => h.includes("total") && h.includes("merchant"));
    const activeCol = header.findIndex((h) => (h.includes("active") && h.includes("merchant")) || h.includes("processed") && h.includes("merchant"));
    const out = [];
    for (let r = 1; r < grid.length; r++) {
      const row = grid[r];
      if (!Array.isArray(row)) continue;
      const ym = ymCol >= 0 ? String(row[ymCol] ?? "").trim() : "";
      if (!/^\d{4}-\d{2}$/.test(ym)) continue;
      const total = totalCol >= 0 ? toNum(row[totalCol]) : null;
      const active = activeCol >= 0 ? toNum(row[activeCol]) : null;
      if (total != null || active != null) out.push({ yearMonth: ym, totalMerchants: total, activeMerchants: active });
    }
    return out.sort((a, b) => a.yearMonth.localeCompare(b.yearMonth));
  } catch {
    return [];
  }
}

function detectCombinedFile(volumeRoot, yearMonth) {
  const [yy, mm] = String(yearMonth).split("-");
  if (!yy || !mm) return null;
  const monthName = new Date(Date.UTC(Number(yy), Number(mm) - 1, 1)).toLocaleString("en-US", {
    month: "long",
    timeZone: "UTC",
  });
  const dir = path.join(volumeRoot, yy, monthName);
  if (!fs.existsSync(dir)) return null;
  const files = fs.readdirSync(dir).filter((f) => /\.xlsx$/i.test(f));
  const combinedCandidates = files.filter((f) => f.toLowerCase().includes("combined"));
  if (!combinedCandidates.length) return null;
  // Prefer the largest xlsx by size (usually the real export)
  combinedCandidates.sort((a, b) => fs.statSync(path.join(dir, b)).size - fs.statSync(path.join(dir, a)).size);
  return path.join(dir, combinedCandidates[0]);
}

function detectActiveMidsFile(volumeRoot, yearMonth) {
  const [yy, mm] = String(yearMonth).split("-");
  if (!yy || !mm) return null;
  const monthName = new Date(Date.UTC(Number(yy), Number(mm) - 1, 1)).toLocaleString("en-US", {
    month: "long",
    timeZone: "UTC",
  });
  const dir = path.join(volumeRoot, yy, monthName);
  if (!fs.existsSync(dir)) return null;
  const files = fs.readdirSync(dir).filter((f) => /\.xlsx$/i.test(f));
  const active = files.filter((f) => /activemids|active mids/i.test(f));
  if (!active.length) return null;
  active.sort((a, b) => fs.statSync(path.join(dir, b)).size - fs.statSync(path.join(dir, a)).size);
  return path.join(dir, active[0]);
}

function computeMerchantCounts(volumeRoot, yearMonth) {
  // totalMerchants = unique MIDs
  // activeMonthlyMerchants = unique MIDs where volume > 0
  const xlsx = require("xlsx");

  const combined = detectCombinedFile(volumeRoot, yearMonth);
  const sourcePath = combined || detectActiveMidsFile(volumeRoot, yearMonth);
  if (!sourcePath) return { total: null, active: null, source: null };

  const wb = xlsx.readFile(sourcePath, { cellDates: true });
  const sh = wb.Sheets[wb.SheetNames[0]];
  const grid = xlsx.utils.sheet_to_json(sh, { header: 1, raw: true });
  const header = (grid[0] || []).map((v) => String(v ?? "").trim().toLowerCase());

  const midCol = header.findIndex((h) => h === "mid");
  const volCol = header.findIndex((h) => h === "volume" || h.includes("processing volume"));
  if (midCol < 0 || volCol < 0) return { total: null, active: null, source: path.basename(sourcePath) };

  const all = new Set();
  const active = new Set();
  for (let r = 1; r < grid.length; r++) {
    const row = grid[r];
    if (!Array.isArray(row)) continue;
    const mid = String(row[midCol] ?? "").trim();
    if (!mid) continue;
    all.add(mid);
    const v = toNum(row[volCol]);
    if (v != null && v > 0) active.add(mid);
  }
  return { total: all.size, active: active.size, source: path.basename(sourcePath) };
}

function main() {
  const { PROJECTS } = require("./lib/paths");
  const currentDir = PROJECTS.decks;
  const decksDir = PROJECTS.decks;
  const adoptionPath = path.join(PROJECTS.adoption, "adoption-monthly.csv");
  const momPath = path.join(PROJECTS.growth, "top-growers-decliners-mom.csv");
  const yoyPath = path.join(PROJECTS.growth, "top-growers-decliners-yoy.csv");
  if (!fs.existsSync(adoptionPath)) {
    console.error(`Missing ${adoptionPath}. Run: npm run monthly (or rollup:volume + rollup:adoption)`);
    process.exit(1);
  }

  const adoption = parseCsv(adoptionPath);
  const latest = getLatestMonth(adoption);
  if (!latest) {
    console.error("No rows in adoption-monthly.csv");
    process.exit(1);
  }

  const latestYm = latest.yearMonth;
  const prevYm = prevMonthKey(latestYm);
  const prev = adoption.find((r) => r.yearMonth === prevYm) ?? null;
  const priorYearYm = yoyKey(latestYm);
  const priorYear = adoption.find((r) => r.yearMonth === priorYearYm) ?? null;

  const vol = toNum(latest.volume);
  const volExHiBid = toNum(latest.volumeWithoutHiBidMid);
  const hibidMidVol = toNum(latest.hibidMidVolume);
  const gmv = toNum(latest.gmv);
  const gmvExRe = toNum(latest.gmvExRealEstate);

  const adoptionExRe = toNum(latest.adoptionPctWithoutHiBidMidExRealEstate);
  const adoptionExHiBid = toNum(latest.adoptionPctWithoutHiBidMid);
  const adoptionExHiBidExRe = adoptionExRe;

  const momVolDelta = prev ? delta(vol, toNum(prev.volume)) : null;
  const momVolPct = prev ? pctDelta(vol, toNum(prev.volume)) : null;
  const momGmvDelta = prev ? delta(gmv, toNum(prev.gmv)) : null;
  const momGmvPct = prev ? pctDelta(gmv, toNum(prev.gmv)) : null;
  const momGmvExReDelta = prev ? delta(gmvExRe, toNum(prev.gmvExRealEstate)) : null;
  const momGmvExRePct = prev ? pctDelta(gmvExRe, toNum(prev.gmvExRealEstate)) : null;
  const momAdoptionDeltaPp = prev
    ? (adoptionExHiBid - toNum(prev.adoptionPctWithoutHiBidMid)) * 100
    : null;
  const momAdoptionExReDeltaPp = prev
    ? (adoptionExRe - toNum(prev.adoptionPctWithoutHiBidMidExRealEstate)) * 100
    : null;

  const yoyVolDelta = priorYear ? delta(vol, toNum(priorYear.volume)) : null;
  const yoyVolPct = priorYear ? pctDelta(vol, toNum(priorYear.volume)) : null;
  const yoyGmvDelta = priorYear ? delta(gmv, toNum(priorYear.gmv)) : null;
  const yoyGmvPct = priorYear ? pctDelta(gmv, toNum(priorYear.gmv)) : null;
  const yoyGmvExReDelta = priorYear ? delta(gmvExRe, toNum(priorYear.gmvExRealEstate)) : null;
  const yoyGmvExRePct = priorYear ? pctDelta(gmvExRe, toNum(priorYear.gmvExRealEstate)) : null;
  const yoyAdoptionDeltaPp = priorYear
    ? (adoptionExHiBid - toNum(priorYear.adoptionPctWithoutHiBidMid)) * 100
    : null;
  const yoyAdoptionExReDeltaPp = priorYear
    ? (adoptionExRe - toNum(priorYear.adoptionPctWithoutHiBidMidExRealEstate)) * 100
    : null;

  // Merchants computed from exports in Volume folder
  const volumeRoot = path.resolve(__dirname, "Volume");
  const mLatest = computeMerchantCounts(volumeRoot, latestYm);
  const mPrev = prevYm ? computeMerchantCounts(volumeRoot, prevYm) : { total: null, active: null };
  const mYoY = priorYearYm ? computeMerchantCounts(volumeRoot, priorYearYm) : { total: null, active: null };

  const totalMerchants = mLatest.total;
  const activeMerchants = mLatest.active;

  const momTotalMerchantsDelta = mPrev.total != null ? delta(totalMerchants, mPrev.total) : null;
  const momTotalMerchantsPct = mPrev.total != null ? pctDelta(totalMerchants, mPrev.total) : null;
  const momActiveMerchantsDelta = mPrev.active != null ? delta(activeMerchants, mPrev.active) : null;
  const momActiveMerchantsPct = mPrev.active != null ? pctDelta(activeMerchants, mPrev.active) : null;

  const yoyTotalMerchantsDelta = mYoY.total != null ? delta(totalMerchants, mYoY.total) : null;
  const yoyTotalMerchantsPct = mYoY.total != null ? pctDelta(totalMerchants, mYoY.total) : null;
  const yoyActiveMerchantsDelta = mYoY.active != null ? delta(activeMerchants, mYoY.active) : null;
  const yoyActiveMerchantsPct = mYoY.active != null ? pctDelta(activeMerchants, mYoY.active) : null;

  const pptx = new pptxgen();
  pptx.layout = "LAYOUT_WIDE";
  pptx.author = "Payments Reporting";
  pptx.company = "HiBid";
  pptx.subject = "Global Payments Adoption";

  // Theme-ish defaults
  pptx.theme = {
    headFontFace: "Aptos Display",
    bodyFontFace: "Aptos",
    lang: "en-US",
  };

  // ---------------------------
  // Slide 1: Executive summary
  // ---------------------------
  const s1 = pptx.addSlide();
  s1.background = { color: "F8FAFC" };
  addHeaderBand(pptx, s1, {
    title: "Global Payments Adoption — Executive Summary",
    rightTitle: titleFromYearMonth(latestYm),
  });

  // KPI tiles (top row) — remove Total GMV + Adoption; keep GMV ex RE + Adoption ex RE
  addKpiTile(pptx, s1, {
    x: 0.6,
    y: 1.25,
    w: 3.55,
    h: 1.45,
    label: "GP Processing Volume",
    value: fmtMoney(vol),
    note: latest.volumeSource ? `Source: ${latest.volumeSource}` : undefined,
  });
  addKpiTile(pptx, s1, {
    x: 4.25,
    y: 1.25,
    w: 3.55,
    h: 1.45,
    label: "GMV (ex Real Estate)",
    value: fmtMoney(gmvExRe),
  });
  addKpiTile(pptx, s1, {
    x: 7.9,
    y: 1.25,
    w: 2.85,
    h: 1.45,
    label: "Adoption (ex RE, ex HiBid MID)",
    value: fmtPct(adoptionExRe),
  });
  addKpiTile(pptx, s1, { x: 10.85, y: 1.25, w: 1.88, h: 1.45, label: "HiBid MID volume", value: fmtMoney(hibidMidVol) });

  // Merchants tiles (second row)
  addKpiTile(pptx, s1, {
    x: 0.6,
    y: 2.85,
    w: 3.55,
    h: 1.25,
    label: "Total merchants onboarded",
    value: fmtInt(totalMerchants),
    note: mLatest.source ? `Source: ${mLatest.source}` : "No merchant source found",
  });
  addKpiTile(pptx, s1, {
    x: 4.25,
    y: 2.85,
    w: 3.55,
    h: 1.25,
    label: "Active monthly merchants",
    value: fmtInt(activeMerchants),
    note: mLatest.source ? "Volume > 0" : "No merchant source found",
  });
  addKpiTile(pptx, s1, { x: 7.9, y: 2.85, w: 4.83, h: 1.25, label: "Merchant penetration", value: totalMerchants && activeMerchants ? fmtPct(activeMerchants / totalMerchants) : "—" });

  // MoM/YoY table
  s1.addShape(pptx.ShapeType.roundRect, {
    x: 0.6,
    y: 4.25,
    w: 12.13,
    h: 2.75,
    fill: { color: "FFFFFF" },
    line: { color: "E5E7EB", width: 1 },
    radius: 10,
  });
  s1.addText("MoM / YoY change", {
    x: 0.85,
    y: 4.4,
    w: 11.6,
    h: 0.3,
    fontFace: "Aptos",
    fontSize: 14,
    bold: true,
    color: "111827",
  });

  const changeHeader = ["Metric", "MoM Δ", "MoM %", "YoY Δ", "YoY %"];
  const changeRows = [
    ["Processing volume", fmtMoney(momVolDelta), fmtPct(momVolPct), fmtMoney(yoyVolDelta), fmtPct(yoyVolPct)],
    ["GMV (ex RE)", fmtMoney(momGmvExReDelta), fmtPct(momGmvExRePct), fmtMoney(yoyGmvExReDelta), fmtPct(yoyGmvExRePct)],
    ["Adoption (ex RE, ex HiBid)", momAdoptionExReDeltaPp == null ? "—" : `${momAdoptionExReDeltaPp.toFixed(1)}pp`, "—", yoyAdoptionExReDeltaPp == null ? "—" : `${yoyAdoptionExReDeltaPp.toFixed(1)}pp`, "—"],
    ["Total merchants onboarded", fmtInt(momTotalMerchantsDelta), fmtPct(momTotalMerchantsPct), fmtInt(yoyTotalMerchantsDelta), fmtPct(yoyTotalMerchantsPct)],
    ["Active monthly merchants", fmtInt(momActiveMerchantsDelta), fmtPct(momActiveMerchantsPct), fmtInt(yoyActiveMerchantsDelta), fmtPct(yoyActiveMerchantsPct)],
  ];

  s1.addTable([changeHeader, ...changeRows], {
    x: 0.85,
    y: 4.8,
    w: 11.63,
    h: 2.0,
    fontFace: "Aptos",
    fontSize: 11,
    border: { pt: 0.5, color: "E5E7EB" },
    fill: "FFFFFF",
    colW: [4.3, 1.8, 1.3, 1.8, 1.3],
    rowH: 0.3,
    color: "0F172A",
    valign: "mid",
    bold: true,
    fillHead: "EEF2FF",
    colorHead: "0F172A",
  });

  s1.addText("Source: payments-reporting outputs (volume rollup + warehouse GMV + merchant file when provided)", {
    x: 0.6,
    y: 7.25,
    w: 12.1,
    h: 0.3,
    fontFace: "Aptos",
    fontSize: 10,
    color: "64748B",
  });

  // ---------------------------
  // Slide 2: Trend charts
  // ---------------------------
  const s2 = pptx.addSlide();
  s2.background = { color: "F8FAFC" };
  addHeaderBand(pptx, s2, { title: "Trends", rightTitle: titleFromYearMonth(latestYm) });

  // Build time series from adoption-monthly.csv
  const adoptionSorted = [...adoption]
    .filter((r) => /^\d{4}-\d{2}$/.test(String(r.yearMonth || "")))
    .sort((a, b) => String(a.yearMonth).localeCompare(String(b.yearMonth)));
  const categories = adoptionSorted.map((r) => r.yearMonth);
  const volSeries = adoptionSorted.map((r) => (toNum(r.volume) ?? 0) / 1_000_000);
  const gmvExReSeries = adoptionSorted.map((r) => (toNum(r.gmvExRealEstate) ?? 0) / 1_000_000);

  // NOTE: Combo/dual-axis charts can be finicky across PPT renderers.
  // We render two separate charts side-by-side (top half).
  addLineChart(pptx, s2, {
    x: 0.6,
    y: 1.25,
    w: 5.95,
    h: 2.9,
    title: "Processing volume — $M",
    categories,
    series: [{ name: "Processing volume ($M)", values: volSeries }],
  });
  addLineChart(pptx, s2, {
    x: 6.78,
    y: 1.25,
    w: 5.95,
    h: 2.9,
    title: "GMV (ex Real Estate) — $M",
    categories,
    series: [{ name: "GMV ex RE ($M)", values: gmvExReSeries }],
  });

  // Merchants trend chart built from exports (Combined/ActiveMIDs) across months
  const months = adoptionSorted.map((r) => r.yearMonth);
  const merchantSeriesRows = months.map((ym) => ({ ym, counts: computeMerchantCounts(volumeRoot, ym) }));
  const merchantCategories = merchantSeriesRows.map((r) => r.ym);
  const totalMerchSeries = merchantSeriesRows.map((r) => r.counts.total ?? 0);
  const activeMerchSeries = merchantSeriesRows.map((r) => r.counts.active ?? 0);

  const anyMerchantData = merchantSeriesRows.some((r) => r.counts.total != null || r.counts.active != null);
  if (anyMerchantData) {
    addLineChart(pptx, s2, {
      x: 0.6,
      y: 4.35,
      w: 12.13,
      h: 2.85,
      title: "Active merchants vs Total merchants",
      categories: merchantCategories,
      series: [
        { name: "Active monthly merchants", values: activeMerchSeries },
        { name: "Total merchants onboarded", values: totalMerchSeries },
      ],
    });
  } else {
    s2.addShape(pptx.ShapeType.roundRect, {
      x: 0.6,
      y: 4.35,
      w: 12.13,
      h: 2.85,
      fill: { color: "FFFFFF" },
      line: { color: "E5E7EB", width: 1 },
      radius: 10,
    });
    s2.addText("Active merchants vs Total merchants", {
      x: 0.85,
      y: 4.55,
      w: 11.6,
      h: 0.35,
      fontFace: "Aptos",
      fontSize: 14,
      bold: true,
      color: "111827",
    });
    s2.addText("No Combined/ActiveMIDs exports found to compute merchant counts.", {
      x: 0.85,
      y: 5.05,
      w: 11.6,
      h: 0.6,
      fontFace: "Aptos",
      fontSize: 12,
      color: "334155",
    });
  }

  s2.addText("Charts are generated from the latest CSV outputs; values are editable in PowerPoint.", {
    x: 0.6,
    y: 7.25,
    w: 12.1,
    h: 0.3,
    fontFace: "Aptos",
    fontSize: 10,
    color: "64748B",
  });

  // ---------------------------
  // Slide 3: Top movers/decliners
  // ---------------------------
  const s3 = pptx.addSlide();
  s3.background = { color: "F8FAFC" };
  addHeaderBand(pptx, s3, { title: "Top movers & decliners — MoM", rightTitle: titleFromYearMonth(latestYm) });

  const momRowsAll = fs.existsSync(momPath) ? parseCsv(momPath) : [];
  const yoyRowsAll = fs.existsSync(yoyPath) ? parseCsv(yoyPath) : [];
  const momSlice = findComparisonRows(momRowsAll, latestYm, "MoM");
  const yoySlice = findComparisonRows(yoyRowsAll, latestYm, "YoY");
  const momTop = pickTopDelta(momSlice, 10);
  const yoyTop = pickTopDelta(yoySlice, 10);

  const momSubtitle =
    momSlice[0]?.comparison ||
    (prevYm ? `MoM:${prevYm}→${latestYm} (not available)` : "MoM comparison unavailable");
  const yoySubtitle =
    yoySlice[0]?.comparison ||
    (priorYearYm ? `YoY:${priorYearYm}→${latestYm} (not available)` : "YoY comparison unavailable");

  // Side-by-side: growers (left) and declines (right)
  addTableBlock(pptx, s3, {
    x: 0.6,
    y: 1.3,
    w: 6.0,
    h: 5.9,
    title: "Top 10 growers",
    subtitle: momSubtitle,
    rows: momTop.growers,
    accent: "DCFCE7",
    maxRows: 10,
    fontSize: 9.0,
  });
  addTableBlock(pptx, s3, {
    x: 6.73,
    y: 1.3,
    w: 6.0,
    h: 5.9,
    title: "Top 10 declines",
    subtitle: undefined,
    rows: momTop.decliners,
    accent: "FEE2E2",
    maxRows: 10,
    fontSize: 9.0,
  });

  s3.addText("If MoM data is missing, the table shows a placeholder row.", {
    x: 0.6,
    y: 7.25,
    w: 12.1,
    h: 0.3,
    fontFace: "Aptos",
    fontSize: 10,
    color: "64748B",
  });

  // ---------------------------
  // Slide 4: Top movers/decliners (YoY)
  // ---------------------------
  const s4 = pptx.addSlide();
  s4.background = { color: "F8FAFC" };
  addHeaderBand(pptx, s4, { title: "Top movers & decliners — YoY", rightTitle: titleFromYearMonth(latestYm) });

  // Side-by-side: growers (left) and declines (right)
  addTableBlock(pptx, s4, {
    x: 0.6,
    y: 1.3,
    w: 6.0,
    h: 5.9,
    title: "Top 10 growers",
    subtitle: yoySubtitle,
    rows: yoyTop.growers,
    accent: "DCFCE7",
    maxRows: 10,
    fontSize: 9.0,
  });
  addTableBlock(pptx, s4, {
    x: 6.73,
    y: 1.3,
    w: 6.0,
    h: 5.9,
    title: "Top 10 declines",
    subtitle: undefined,
    rows: yoyTop.decliners,
    accent: "FEE2E2",
    maxRows: 10,
    fontSize: 9.0,
  });

  s4.addText("If YoY data is missing, the table shows a placeholder row.", {
    x: 0.6,
    y: 7.25,
    w: 12.1,
    h: 0.3,
    fontFace: "Aptos",
    fontSize: 10,
    color: "64748B",
  });

  fs.mkdirSync(decksDir, { recursive: true });

  const fileName = `Executive Summary - Global Payments - ${latestYm}.pptx`;
  const outPath = path.join(decksDir, fileName);

  // Always write the dated + latest decks for quick access
  pptx.writeFile({ fileName: outPath });

  // Also archive a copy by month so you build a history over time.
  const archiveDir = path.join(decksDir, "archive", latestYm);
  fs.mkdirSync(archiveDir, { recursive: true });
  const archivedPath = path.join(archiveDir, fileName);
  try {
    fs.copyFileSync(outPath, archivedPath);
  } catch (e) {
    // If copy fails (file locks, etc.), we still have the main output.
  }

  // Convenience "latest" pointer
  const latestPath = path.join(decksDir, "Executive Summary - Global Payments - LATEST.pptx");
  try {
    fs.copyFileSync(outPath, latestPath);
  } catch {}

  console.log(`Wrote ${outPath}`);
  console.log(`Archived ${archivedPath}`);
  console.log(`Updated ${latestPath}`);
}

main();

