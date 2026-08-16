const fs = require("fs");
const path = require("path");
const AdmZip = require("adm-zip");

const MONTH_NUMBERS = {
  january: 1, february: 2, march: 3, april: 4, may: 5, june: 6,
  july: 7, august: 8, september: 9, october: 10, november: 11, december: 12,
};

const { GLOBAL_WORKBOOK, GLOBAL_BACKUPS_DIR, VOLUME_ROOT, GLOBAL_DIR } = require("./lib/paths");

function resolveGlobalWorkbook() {
  if (fs.existsSync(GLOBAL_WORKBOOK)) return GLOBAL_WORKBOOK;
  const legacy = path.join(VOLUME_ROOT, "Global Payments Volume - 402 Ventures.xlsx");
  if (fs.existsSync(legacy)) {
    console.warn(`Using legacy Global workbook (move into ${GLOBAL_DIR} when Excel is closed)`);
    return legacy;
  }
  throw new Error(`Global workbook missing at ${GLOBAL_WORKBOOK}`);
}

const FILE_PATH = resolveGlobalWorkbook();

function excelSerialFromUTC(year, month, day) {
  const epoch = Date.UTC(1899, 11, 30);
  const ts = Date.UTC(year, month - 1, day);
  return Math.round((ts - epoch) / 86400000);
}

function buildMonthRowXml({
  rowNum,
  prevRowNum,
  dateSerial,
  merchantsSetup,
  merchantGrowth,
  merchantsProcessed,
  percentProcessed,
  hibidVolume,
  merchantVolume,
  totalVolume,
}) {
  return (
    `<row r="${rowNum}" spans="1:19" x14ac:dyDescent="0.25">` +
    `<c r="A${rowNum}" s="3"><v>${dateSerial}</v></c>` +
    `<c r="B${rowNum}" s="10"/>` +
    `<c r="C${rowNum}" s="1"><v>${merchantsSetup}</v></c>` +
    `<c r="D${rowNum}" s="22"><f>Table2[[#This Row],[Merchants Setup]]-C${prevRowNum}</f><v>${merchantGrowth}</v></c>` +
    `<c r="E${rowNum}" s="1"><v>${merchantsProcessed}</v></c>` +
    `<c r="F${rowNum}" s="6"><f>Table2[[#This Row],[Merchants Processed]]/Table2[[#This Row],[Merchants Setup]]</f><v>${percentProcessed}</v></c>` +
    `<c r="G${rowNum}" s="24"><v>${hibidVolume}</v></c>` +
    `<c r="H${rowNum}" s="2"><v>${merchantVolume}</v></c>` +
    `<c r="I${rowNum}" s="2"><f>SUM(Table2[[#This Row],[HiBid Volume]:[Merchant Volume]])</f><v>${totalVolume}</v></c>` +
    `<c r="J${rowNum}" s="5"/>` +
    `<c r="K${rowNum}" s="2"/>` +
    `<c r="L${rowNum}" s="6" t="e"><f>Table2[[#This Row],[Merchant Volume]]/K${rowNum}</f><v>#DIV/0!</v></c>` +
    `<c r="M${rowNum}" s="7"/>` +
    `<c r="N${rowNum}" s="23" t="e"><f>Table2[[#This Row],[Merchant Volume]]/Table2[[#This Row],[Non R/E or EQ GMV]]</f><v>#DIV/0!</v></c>` +
    `</row>`
  );
}

function bumpRowXml(rowXml, fromRow, toRow) {
  let out = rowXml.replace(`r="${fromRow}"`, `r="${toRow}"`);
  out = out.replace(new RegExp(`r="([A-Z]+)${fromRow}"`, "g"), `r="$1${toRow}"`);
  return out;
}

function readCombinedStats(combinedPath) {
  const xlsx = require("xlsx");
  const wb = xlsx.readFile(combinedPath, { raw: true });
  const sh = wb.Sheets[wb.SheetNames[0]];
  const grid = xlsx.utils.sheet_to_json(sh, { header: 1, raw: true });
  const totalRowsInclHeader = grid.length;
  let merchantsProcessed = 0;
  let totalVolume = 0;
  let hibidVolume = 0;
  for (let r = 1; r < grid.length; r++) {
    const row = grid[r] || [];
    const v = row[5];
    if (typeof v === "number") {
      totalVolume += v;
      if (v > 0) merchantsProcessed++;
      const merchant = String(row[4] ?? "").trim().toUpperCase();
      if (merchant === "HIBID") hibidVolume += v;
    }
  }
  return {
    merchantsSetup: totalRowsInclHeader,
    merchantsProcessed,
    totalVolume: Math.round(totalVolume * 100) / 100,
    hibidVolume: Math.round(hibidVolume * 100) / 100,
    merchantVolume: Math.round((totalVolume - hibidVolume) * 100) / 100,
  };
}

function readPrevMerchantsSetup(prevRowNum) {
  const xlsx = require("xlsx");
  const wb = xlsx.readFile(FILE_PATH, { raw: true });
  const sh = wb.Sheets[wb.SheetNames[0]];
  const cell = sh[`C${prevRowNum}`];
  if (!cell || typeof cell.v !== "number") {
    throw new Error(`Could not read Merchants Setup from C${prevRowNum}`);
  }
  return cell.v;
}

function parseTableEndRow(tableXml) {
  const match = tableXml.match(/<table[^>]*\sref="A1:N(\d+)"/);
  if (!match) throw new Error("Could not parse table ref from table1.xml");
  return Number(match[1]);
}

function extractRowXml(sheetXml, rowNum) {
  const marker = `<row r="${rowNum}" spans="1:19"`;
  const idx = sheetXml.indexOf(marker);
  if (idx < 0) throw new Error(`Could not locate <row r="${rowNum}"> in sheet1.xml`);
  const endIdx = sheetXml.indexOf("</row>", idx) + "</row>".length;
  return {
    xml: sheetXml.substring(idx, endIdx),
    start: idx,
    end: endIdx,
  };
}

function main() {
  const args = process.argv.slice(2);
  const year = Number(args[0] || 2026);
  const monthName = (args[1] || "June").toLowerCase();
  const monthNum = MONTH_NUMBERS[monthName];
  if (!monthNum) throw new Error(`Unknown month: ${monthName}`);

  const monthCap = monthName.charAt(0).toUpperCase() + monthName.slice(1);
  const combinedPath = path.resolve(
    __dirname,
    `Volume/${year}/${monthCap}/${monthCap} Combined.xlsx`
  );
  if (!fs.existsSync(combinedPath)) {
    throw new Error(`Combined file not found: ${combinedPath}`);
  }

  const stats = readCombinedStats(combinedPath);
  const percentProcessed = stats.merchantsProcessed / stats.merchantsSetup;
  const dateSerial = excelSerialFromUTC(year, monthNum, 1);

  const zip = new AdmZip(FILE_PATH);
  const tableXmlBefore = zip.readAsText("xl/tables/table1.xml");
  const currentTableEnd = parseTableEndRow(tableXmlBefore);
  const currentTotalsRow = currentTableEnd;
  const currentLastDataRow = currentTotalsRow - 1;
  const newDataRow = currentTotalsRow;
  const newTotalsRow = currentTotalsRow + 1;
  const newTableEnd = currentTableEnd + 1;
  const newAutoFilterEnd = currentLastDataRow + 1;
  const prevMerchantsSetup = readPrevMerchantsSetup(currentLastDataRow);
  const merchantGrowth = stats.merchantsSetup - prevMerchantsSetup;

  console.log(`Source: ${combinedPath}`);
  console.log(`Stats:`, stats);
  console.log(`Date serial (${year}-${String(monthNum).padStart(2, "0")}-01): ${dateSerial}`);
  console.log(
    `Rows: last data ${currentLastDataRow} -> new ${newDataRow}, totals ${currentTotalsRow} -> ${newTotalsRow}`
  );

  fs.mkdirSync(GLOBAL_BACKUPS_DIR, { recursive: true });
  const backupName = `Global Payments Volume - 402 Ventures backup-${new Date()
    .toISOString()
    .replace(/[:.]/g, "-")
    .slice(0, 19)}.xlsx`;
  const backupPath = path.join(GLOBAL_BACKUPS_DIR, backupName);
  fs.copyFileSync(FILE_PATH, backupPath);
  console.log(`Backup: ${backupPath}`);

  // ---- 1. table1.xml ----
  let tableXml = tableXmlBefore;
  const oldTableRef = `ref="A1:N${currentTableEnd}"`;
  const newTableRef = `ref="A1:N${newTableEnd}"`;
  if (!tableXml.includes(oldTableRef)) {
    throw new Error(`Table ref '${oldTableRef}' not found. Has this file already been updated?`);
  }
  tableXml = tableXml.replace(oldTableRef, newTableRef);
  tableXml = tableXml.replace(
    `autoFilter ref="A1:N${currentLastDataRow}"`,
    `autoFilter ref="A1:N${newAutoFilterEnd}"`
  );
  zip.updateFile("xl/tables/table1.xml", Buffer.from(tableXml, "utf8"));
  console.log(
    `  ✓ table1.xml updated (A1:N${newTableEnd}, autoFilter A1:N${newAutoFilterEnd})`
  );

  // ---- 2. sheet1.xml ----
  let sheetXml = zip.readAsText("xl/worksheets/sheet1.xml");
  sheetXml = sheetXml.replace(
    `<dimension ref="A1:T${currentTableEnd}"/>`,
    `<dimension ref="A1:T${newTableEnd}"/>`
  );

  const totalsRow = extractRowXml(sheetXml, currentTotalsRow);
  const newTotalsXml = bumpRowXml(totalsRow.xml, currentTotalsRow, newTotalsRow);
  const newMonthXml = buildMonthRowXml({
    rowNum: newDataRow,
    prevRowNum: currentLastDataRow,
    dateSerial,
    merchantsSetup: stats.merchantsSetup,
    merchantGrowth,
    merchantsProcessed: stats.merchantsProcessed,
    percentProcessed,
    hibidVolume: stats.hibidVolume,
    merchantVolume: stats.merchantVolume,
    totalVolume: stats.totalVolume,
  });

  sheetXml =
    sheetXml.substring(0, totalsRow.start) +
    newMonthXml +
    newTotalsXml +
    sheetXml.substring(totalsRow.end);

  zip.updateFile("xl/worksheets/sheet1.xml", Buffer.from(sheetXml, "utf8"));
  console.log(
    `  ✓ sheet1.xml updated (row ${newDataRow} = ${monthCap}, row ${newTotalsRow} = totals)`
  );

  // ---- 3. charts ----
  for (const f of ["chart1.xml", "chart2.xml", "chart3.xml", "chart4.xml", "chart5.xml"]) {
    const fp = `xl/charts/${f}`;
    let xml = zip.readAsText(fp);
    const before = xml;
    const chartEndPattern = new RegExp(
      `(Sheet2!\\$[A-Z]+\\$\\d+:\\$[A-Z]+\\$)${currentLastDataRow}(?=<)`,
      "g"
    );
    xml = xml.replace(chartEndPattern, `$1${newDataRow}`);
    if (xml === before) {
      console.warn(`  ! ${f}: no $${currentLastDataRow} range found to extend`);
    } else {
      zip.updateFile(fp, Buffer.from(xml, "utf8"));
      console.log(`  ✓ ${f} ranges extended to $${newDataRow}`);
    }
  }

  // ---- 4. calcChain.xml ----
  let calcXml = zip.readAsText("xl/calcChain.xml");
  for (const col of ["G", "H", "I"]) {
    calcXml = calcXml.replace(
      new RegExp(`r="${col}${currentTotalsRow}"`, "g"),
      `r="${col}${newTotalsRow}"`
    );
  }
  const newEntries =
    `<c r="D${newDataRow}" i="2"/><c r="F${newDataRow}" i="2"/><c r="I${newDataRow}" i="2"/>` +
    `<c r="L${newDataRow}" i="2"/><c r="N${newDataRow}" i="2"/>`;
  calcXml = calcXml.replace("</calcChain>", newEntries + "</calcChain>");
  zip.updateFile("xl/calcChain.xml", Buffer.from(calcXml, "utf8"));
  console.log("  ✓ calcChain.xml updated");

  zip.writeZip(FILE_PATH);
  console.log(`\nWrote ${FILE_PATH}`);
}

main();
