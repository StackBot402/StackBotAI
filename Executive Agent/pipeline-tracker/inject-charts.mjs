/**
 * Inject the original Q2 (a)-page combo charts into a freshly written Q3 workbook.
 * ExcelJS cannot create charts, so this patches the xlsx package after write.
 *
 * Excel repair drops later drawings when every chart shares style.xml/colors.xml
 * and the same cNvPr id. Each chart gets its own style/colors parts and shape id.
 */
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import JSZip from 'jszip';

const ROOT = path.dirname(fileURLToPath(import.meta.url));
const TPL = path.join(ROOT, 'chart-templates');

const CT_DRAWING = 'application/vnd.openxmlformats-officedocument.drawing+xml';
const CT_CHART = 'application/vnd.openxmlformats-officedocument.drawingml.chart+xml';
const CT_STYLE = 'application/vnd.ms-office.chartstyle+xml';
const CT_COLORS = 'application/vnd.ms-office.chartcolorstyle+xml';
const REL_DRAWING = 'http://schemas.openxmlformats.org/officeDocument/2006/relationships/drawing';
const REL_CHART = 'http://schemas.openxmlformats.org/officeDocument/2006/relationships/chart';
const REL_STYLE = 'http://schemas.microsoft.com/office/2011/relationships/chartStyle';
const REL_COLORS = 'http://schemas.microsoft.com/office/2011/relationships/chartColorStyle';

const CHARTS = [
  {
    id: 1,
    sheetName: '1a. Payments Pipeline',
    template: 'payments-chart.xml',
    patch: (xml) => xml.replaceAll('2026 Q2 Payments Bookings', '2026 Q3 Payments Bookings'),
    from: { col: 16, colOff: 201706, row: 5, rowOff: 180414 },
    to: { col: 35, colOff: 324969, row: 38, rowOff: 11205 },
    name: 'Payments Bookings',
    creationId: '{3396B4CA-88D0-817C-771B-198613802459}',
  },
  {
    id: 2,
    sheetName: '2a. Software Pipeline',
    template: 'software-chart.xml',
    patch: (xml) => xml.replaceAll('2026 Q2 Software Bookings', '2026 Q3 Software Bookings'),
    from: { col: 16, colOff: 274544, row: 4, rowOff: 4480 },
    to: { col: 34, colOff: 57149, row: 36, rowOff: 11205 },
    name: 'Software Bookings',
    creationId: '{33327567-BF40-4EFD-B624-5F499A230D52}',
  },
  {
    id: 3,
    sheetName: '3a. Customer Pipeline',
    template: 'customers-chart.xml',
    patch: patchCustomersChart,
    from: { col: 16, colOff: 179294, row: 5, rowOff: 23531 },
    to: { col: 33, colOff: 571499, row: 41, rowOff: 56029 },
    name: 'New Customers Onboarded',
    creationId: '{634AB9D0-7870-4F1A-B799-81CA9BCDC3C6}',
  },
  {
    id: 4,
    sheetName: '4a. Ads Results',
    template: 'ads-chart.xml',
    patch: (xml) =>
      xml
        .replaceAll('4a. Ads Q3 Results', '4a. Ads Results')
        .replaceAll('2026 Q2 Ads Bookings ($k)', '2026 Q3 Ads Bookings ($k)')
        .replaceAll("Q2'26", "Q3'26")
        .replaceAll("Q2'25", "Q3'25"),
    from: { col: 2, colOff: 1465170, row: 26, rowOff: 62192 },
    to: { col: 16, colOff: 161363, row: 49, rowOff: 5043 },
    name: 'Ads Bookings',
    creationId: '{68080B48-58B4-5DF9-9116-5DD8D0A2E9B4}',
  },
];

function patchCustomersChart(xml) {
  const pairs = [
    ['$D$19:$P$19', '$D$17:$P$17'],
    ['$D$18:$P$18', '$D$16:$P$16'],
    ['$D$17:$P$17', '$D$15:$P$15'],
    ['$D$16:$P$16', '$D$14:$P$14'],
    ['$D$11:$P$11', '$D$9:$P$9'],
    ['$D$28:$P$28', '$D$26:$P$26'],
    ['$C$19', '$C$17'],
    ['$C$18', '$C$16'],
    ['$C$17', '$C$15'],
    ['$C$16', '$C$14'],
    ['$C$11', '$C$9'],
    ['$C$28', '$C$26'],
    ['> Q1</a:t>', '> Q3</a:t>'],
  ];
  let out = xml;
  const tokens = pairs.map(([from], i) => {
    const token = `__PATCH${i}__`;
    out = out.replaceAll(from, token);
    return token;
  });
  pairs.forEach(([, to], i) => {
    out = out.replaceAll(tokens[i], to);
  });
  return out;
}

function drawingXml(spec) {
  const shapeId = spec.id + 1;
  const { from, to } = spec;
  return `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<xdr:wsDr xmlns:xdr="http://schemas.openxmlformats.org/drawingml/2006/spreadsheetDrawing" xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main"><xdr:twoCellAnchor><xdr:from><xdr:col>${from.col}</xdr:col><xdr:colOff>${from.colOff}</xdr:colOff><xdr:row>${from.row}</xdr:row><xdr:rowOff>${from.rowOff}</xdr:rowOff></xdr:from><xdr:to><xdr:col>${to.col}</xdr:col><xdr:colOff>${to.colOff}</xdr:colOff><xdr:row>${to.row}</xdr:row><xdr:rowOff>${to.rowOff}</xdr:rowOff></xdr:to><xdr:graphicFrame macro=""><xdr:nvGraphicFramePr><xdr:cNvPr id="${shapeId}" name="${spec.name}"><a:extLst><a:ext uri="{FF2B5EF4-FFF2-40B4-BE49-F238E27FC236}"><a16:creationId xmlns:a16="http://schemas.microsoft.com/office/drawing/2014/main" id="${spec.creationId}"/></a:ext></a:extLst></xdr:cNvPr><xdr:cNvGraphicFramePr><a:graphicFrameLocks noGrp="1"/></xdr:cNvGraphicFramePr></xdr:nvGraphicFramePr><xdr:xfrm><a:off x="0" y="0"/><a:ext cx="0" cy="0"/></xdr:xfrm><a:graphic><a:graphicData uri="http://schemas.openxmlformats.org/drawingml/2006/chart"><c:chart xmlns:c="http://schemas.openxmlformats.org/drawingml/2006/chart" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships" r:id="rId1"/></a:graphicData></a:graphic></xdr:graphicFrame><xdr:clientData/></xdr:twoCellAnchor></xdr:wsDr>`;
}

function chartRelsXml(id) {
  return `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="${REL_STYLE}" Target="style${id}.xml"/><Relationship Id="rId2" Type="${REL_COLORS}" Target="colors${id}.xml"/></Relationships>`;
}

function drawingRelsXml(chartFile) {
  return `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="${REL_CHART}" Target="../charts/${chartFile}"/></Relationships>`;
}

function override(part, type) {
  return `<Override PartName="${part}" ContentType="${type}"/>`;
}

function attr(block, name) {
  return new RegExp(`(?:\\s|^)${name}="([^"]+)"`).exec(block)?.[1];
}

async function worksheetPathByName(zip, sheetName) {
  const wb = await zip.file('xl/workbook.xml').async('string');
  const rels = await zip.file('xl/_rels/workbook.xml.rels').async('string');
  const relById = {};
  for (const m of rels.matchAll(/<Relationship\b([^>]*)\/>/g)) {
    const id = attr(m[1], 'Id');
    const target = attr(m[1], 'Target');
    if (id && target) relById[id] = target.replace(/^\//, '');
  }
  for (const m of wb.matchAll(/<sheet\b([^>]*)\/>/g)) {
    const name = attr(m[1], 'name');
    const rid = attr(m[1], 'r:id');
    if (name === sheetName && rid && relById[rid]) {
      const t = relById[rid];
      return t.startsWith('xl/') ? t : `xl/${t}`;
    }
  }
  throw new Error(`Worksheet not found: ${sheetName}`);
}

async function attachDrawingRel(zip, sheetPath, drawingFile) {
  const relsPath = `xl/worksheets/_rels/${path.basename(sheetPath)}.rels`;
  const existing = zip.file(relsPath);
  if (!existing) {
    zip.file(
      relsPath,
      `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="${REL_DRAWING}" Target="../drawings/${drawingFile}"/></Relationships>`,
    );
    return 'rId1';
  }
  let xml = await existing.async('string');
  const drawingRel = xml.match(
    new RegExp(`<Relationship\\b([^>]*)Type="${REL_DRAWING.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}"([^>]*)/>`),
  );
  if (drawingRel) {
    const rid = attr(`${drawingRel[1]} ${drawingRel[2]}`, 'Id') || 'rId1';
    xml = xml.replace(
      drawingRel[0],
      `<Relationship Id="${rid}" Type="${REL_DRAWING}" Target="../drawings/${drawingFile}"/>`,
    );
    zip.file(relsPath, xml);
    return rid;
  }
  const nums = [...xml.matchAll(/Id="rId(\d+)"/g)].map((m) => Number(m[1]));
  const rid = `rId${Math.max(0, ...nums) + 1}`;
  xml = xml.replace(
    '</Relationships>',
    `<Relationship Id="${rid}" Type="${REL_DRAWING}" Target="../drawings/${drawingFile}"/></Relationships>`,
  );
  zip.file(relsPath, xml);
  return rid;
}

function insertDrawing(sheetXml, rid) {
  let next = sheetXml;
  if (!next.includes('xmlns:r=')) {
    next = next.replace(
      '<worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"',
      '<worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"',
    );
  }
  if (next.includes('<drawing ')) {
    next = next.replace(/<drawing r:id="[^"]+"\/>/, `<drawing r:id="${rid}"/>`);
    return next;
  }
  if (next.includes('<extLst>')) {
    return next.replace('<extLst>', `<drawing r:id="${rid}"/><extLst>`);
  }
  return next.replace('</worksheet>', `<drawing r:id="${rid}"/></worksheet>`);
}

export async function injectCharts(xlsxPath) {
  const zip = await JSZip.loadAsync(fs.readFileSync(xlsxPath));
  const styleBytes = fs.readFileSync(path.join(TPL, 'style.xml'));
  const colorsBytes = fs.readFileSync(path.join(TPL, 'colors.xml'));

  for (const spec of CHARTS) {
    const chartFile = `chart${spec.id}.xml`;
    const drawingFile = `drawing${spec.id}.xml`;
    const sheetPath = await worksheetPathByName(zip, spec.sheetName);
    let xml = fs.readFileSync(path.join(TPL, spec.template), 'utf8');
    xml = spec.patch(xml);

    zip.file(`xl/charts/${chartFile}`, xml);
    zip.file(`xl/charts/style${spec.id}.xml`, styleBytes);
    zip.file(`xl/charts/colors${spec.id}.xml`, colorsBytes);
    zip.file(`xl/charts/_rels/${chartFile}.rels`, chartRelsXml(spec.id));
    zip.file(`xl/drawings/${drawingFile}`, drawingXml(spec));
    zip.file(`xl/drawings/_rels/${drawingFile}.rels`, drawingRelsXml(chartFile));

    const rid = await attachDrawingRel(zip, sheetPath, drawingFile);
    const sheetXml = await zip.file(sheetPath).async('string');
    zip.file(sheetPath, insertDrawing(sheetXml, rid));
  }

  let ctypes = await zip.file('[Content_Types].xml').async('string');
  const extras = CHARTS.flatMap((spec) => [
    override(`/xl/drawings/drawing${spec.id}.xml`, CT_DRAWING),
    override(`/xl/charts/chart${spec.id}.xml`, CT_CHART),
    override(`/xl/charts/style${spec.id}.xml`, CT_STYLE),
    override(`/xl/charts/colors${spec.id}.xml`, CT_COLORS),
  ]).join('');
  if (!ctypes.includes('/xl/charts/chart1.xml')) {
    ctypes = ctypes.replace('</Types>', `${extras}</Types>`);
    zip.file('[Content_Types].xml', ctypes);
  }

  const out = await zip.generateAsync({
    type: 'nodebuffer',
    compression: 'DEFLATE',
    compressionOptions: { level: 9 },
  });
  fs.writeFileSync(xlsxPath, out);
}
