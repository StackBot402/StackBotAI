const fs = require("fs");
const path = require("path");
const xlsx = require("xlsx");

const MONTH_NUMBERS = {
  january: 1, february: 2, march: 3, april: 4, may: 5, june: 6,
  july: 7, august: 8, september: 9, october: 10, november: 11, december: 12,
};

function capitalize(s) {
  return s.charAt(0).toUpperCase() + s.slice(1).toLowerCase();
}

function pickFile(monthDir, predicate) {
  const matches = fs.readdirSync(monthDir).filter(predicate);
  if (matches.length === 0) return null;
  if (matches.length > 1) {
    console.warn(`Multiple matches in ${monthDir}, picking newest: ${matches.join(", ")}`);
    matches.sort((a, b) => {
      const sa = fs.statSync(path.join(monthDir, a)).mtimeMs;
      const sb = fs.statSync(path.join(monthDir, b)).mtimeMs;
      return sb - sa;
    });
  }
  return path.join(monthDir, matches[0]);
}

function readGrid(filePath) {
  const wb = xlsx.readFile(filePath, { cellDates: true, raw: true });
  const sheetName = wb.SheetNames[0];
  const sheet = wb.Sheets[sheetName];
  return xlsx.utils.sheet_to_json(sheet, { header: 1, raw: true });
}

function rowsFromTranslink(filePath) {
  const grid = readGrid(filePath);
  const header = grid[0] || [];
  const expected = ["Month", "AgentID", "AgentName", "MID", "MerchantName"];
  for (let i = 0; i < expected.length; i++) {
    if (String(header[i] ?? "").trim().toLowerCase() !== expected[i].toLowerCase()) {
      throw new Error(`Translink header mismatch at col ${i}: got "${header[i]}", expected "${expected[i]}"`);
    }
  }
  const rows = [];
  for (let r = 1; r < grid.length; r++) {
    const row = grid[r];
    if (!Array.isArray(row) || row.length === 0) continue;
    const mid = String(row[3] ?? "").trim();
    if (!mid) continue;
    rows.push({
      Month: row[0],
      AgentID: row[1],
      AgentName: row[2],
      MID: row[3],
      MerchantName: row[4],
      Volume: typeof row[5] === "number" ? row[5] : Number(row[5]) || 0,
      DBAState: row[6],
    });
  }
  return rows;
}

function rowsFromActiveMids(filePath, monthStr) {
  const grid = readGrid(filePath);
  const header = (grid[0] || []).map((v) => String(v ?? "").trim());

  const findCol = (name) => header.findIndex((h) => h.toLowerCase() === name.toLowerCase());
  const partnerIdCol = findCol("Partner ID");
  const midCol = findCol("MID");
  const dbaNameCol = findCol("DBA Name");
  const dbaStateCol = findCol("DBA State");
  const volumeCol = findCol("Volume");

  for (const [name, idx] of Object.entries({
    "Partner ID": partnerIdCol,
    MID: midCol,
    "DBA Name": dbaNameCol,
    "DBA State": dbaStateCol,
    Volume: volumeCol,
  })) {
    if (idx < 0) throw new Error(`ActiveMIDs missing required column: ${name}`);
  }

  const rows = [];
  for (let r = 1; r < grid.length; r++) {
    const row = grid[r];
    if (!Array.isArray(row) || row.length === 0) continue;
    const mid = String(row[midCol] ?? "").trim();
    if (!mid) continue;
    rows.push({
      Month: monthStr,
      AgentID: row[partnerIdCol],
      AgentName: "HIBID",
      MID: row[midCol],
      MerchantName: row[dbaNameCol],
      Volume: typeof row[volumeCol] === "number" ? row[volumeCol] : Number(row[volumeCol]) || 0,
      DBAState: row[dbaStateCol],
    });
  }
  return rows;
}

function buildCombined({ year, monthName, monthDir, outPath }) {
  const monthNum = MONTH_NUMBERS[monthName.toLowerCase()];
  if (!monthNum) throw new Error(`Unknown month: ${monthName}`);
  const monthStr = `${year}/${String(monthNum).padStart(2, "0")}`;
  const volColHeader = `Processing Volume - ${capitalize(monthName)} ${year}`;

  const translinkPath = pickFile(monthDir, (f) => /translink/i.test(f) && f.toLowerCase().endsWith(".xlsx") && !/combined/i.test(f));
  const activeMidsPath = pickFile(monthDir, (f) => /activemids/i.test(f) && f.toLowerCase().endsWith(".xlsx") && !/combined/i.test(f));

  if (!translinkPath) throw new Error("Translink source file not found");
  if (!activeMidsPath) throw new Error("ActiveMIDs source file not found");

  console.log(`Translink:  ${path.basename(translinkPath)}`);
  console.log(`ActiveMIDs: ${path.basename(activeMidsPath)}`);

  const translinkRows = rowsFromTranslink(translinkPath);
  const activeMidsRows = rowsFromActiveMids(activeMidsPath, monthStr);

  const all = [...translinkRows, ...activeMidsRows];
  all.sort((a, b) => (b.Volume || 0) - (a.Volume || 0));

  const aoa = [
    ["Month", "AgentID", "AgentName", "MID", "MerchantName", volColHeader, "DBA State"],
    ...all.map((r) => [r.Month, r.AgentID, r.AgentName, r.MID, r.MerchantName, r.Volume, r.DBAState]),
  ];

  const ws = xlsx.utils.aoa_to_sheet(aoa);

  ws["!cols"] = [
    { wch: 8 },   // Month
    { wch: 9 },   // AgentID
    { wch: 11 },  // AgentName
    { wch: 22 },  // MID
    { wch: 34 },  // MerchantName
    { wch: 28 },  // Processing Volume - ...
    { wch: 11 },  // DBA State
  ];

  const range = xlsx.utils.decode_range(ws["!ref"]);
  for (let r = 1; r <= range.e.r; r++) {
    const cellAddr = xlsx.utils.encode_cell({ r, c: 5 });
    const cell = ws[cellAddr];
    if (cell && typeof cell.v === "number") {
      cell.t = "n";
      cell.z = '"$"#,##0.00';
    }
  }

  const wbOut = xlsx.utils.book_new();
  xlsx.utils.book_append_sheet(wbOut, ws, "Sheet1");
  xlsx.writeFile(wbOut, outPath);

  const totalVolume = all.reduce((s, r) => s + (r.Volume || 0), 0);
  const hibidRow = all.find((r) => String(r.MerchantName ?? "").trim().toUpperCase() === "HIBID");
  const hibidVolume = hibidRow ? hibidRow.Volume : 0;

  console.log(`\nWrote ${outPath}`);
  console.log(`  Rows:             ${all.length.toLocaleString()} (Translink ${translinkRows.length}, ActiveMIDs ${activeMidsRows.length})`);
  console.log(`  Total volume:     $${totalVolume.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`);
  console.log(`  HiBid MID volume: $${hibidVolume.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`);
  console.log(`  Net of HiBid:     $${(totalVolume - hibidVolume).toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`);
}

function main() {
  const args = process.argv.slice(2);
  const year = args[0] || "2026";
  const monthName = args[1] || "May";
  const monthDir = path.resolve(__dirname, "Volume", year, capitalize(monthName));
  if (!fs.existsSync(monthDir)) {
    console.error(`Month folder not found: ${monthDir}`);
    process.exit(1);
  }
  const outPath = path.join(monthDir, `${capitalize(monthName)} Combined.xlsx`);
  buildCombined({ year, monthName, monthDir, outPath });
}

main();
