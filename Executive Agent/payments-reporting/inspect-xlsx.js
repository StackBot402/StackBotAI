const xlsx = require("xlsx");

function normalizeCell(v) {
  if (v == null) return "";
  return String(v).trim();
}

function main() {
  const filePath = process.argv.slice(2).join(" ").trim();
  if (!filePath) {
    console.error("Usage: node inspect-xlsx.js <path-to-xlsx>");
    process.exit(1);
  }

  const wb = xlsx.readFile(filePath, { cellDates: true });
  console.log("file", filePath);
  console.log("sheets", wb.SheetNames);

  for (const sheetName of wb.SheetNames) {
    const sh = wb.Sheets[sheetName];
    const grid = xlsx.utils.sheet_to_json(sh, { header: 1, raw: true });
    const rows = grid.length;
    const cols = Math.max(0, ...grid.map((r) => (Array.isArray(r) ? r.length : 0)));

    console.log("\n---", sheetName, "rows", rows, "cols", cols);
    console.log("top-left preview:");
    for (const r of grid.slice(0, 25)) {
      console.log((r || []).slice(0, 12));
    }

    // Try to locate labels that contain "volume" or "processing".
    const hits = [];
    for (let r = 0; r < grid.length; r++) {
      const row = grid[r];
      if (!Array.isArray(row)) continue;
      for (let c = 0; c < row.length; c++) {
        const s = normalizeCell(row[c]).toLowerCase();
        if (!s) continue;
        if (s.includes("volume") || s.includes("processing")) {
          hits.push({ r, c, text: normalizeCell(row[c]) });
          if (hits.length >= 30) break;
        }
      }
      if (hits.length >= 30) break;
    }

    if (hits.length) {
      console.log("\nlabel-ish hits (first 30):");
      for (const h of hits) {
        const neighbors = [];
        for (const [rr, cc] of [
          [h.r, h.c + 1],
          [h.r, h.c + 2],
          [h.r + 1, h.c],
          [h.r + 1, h.c + 1],
          [h.r + 2, h.c],
        ]) {
          const v = grid[rr]?.[cc];
          if (v == null) continue;
          neighbors.push({ at: `${rr},${cc}`, v });
        }
        console.log(`- (${h.r},${h.c}) ${h.text}`);
        if (neighbors.length) console.log("  neighbors:", neighbors);
      }
    }
  }
}

main();

