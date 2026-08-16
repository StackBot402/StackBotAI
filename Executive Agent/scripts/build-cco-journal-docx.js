/**
 * Build journal/<weekEndYmd>-CCO-Week <N>.docx (under **Executive Agent**) — CCO weekly journal shell + exec snapshot pull.
 * Reads the frozen weekly tab on executive-summary.xlsx (e.g. 20260418_Week 16), not Latest (dynamic row heights).
 *
 * Usage:
 *   node build-cco-journal-docx.js
 *   node build-cco-journal-docx.js --tab 20260418_Week 16
 *
 * Confluence supervisor text is NOT fetched here (no API); paste link in chat for agent assist, or add manually.
 */

const fs = require('fs');
const path = require('path');
const ExcelJS = require('exceljs');
const docx = require('docx');

const { Document, Packer, Paragraph, TextRun, HeadingLevel } = docx;

const ROOT = path.resolve(__dirname, '..');
const EXEC_FILE = path.join(ROOT, 'revenue/spreadsheets/executive-summary.xlsx');
const OUT_DIR = path.join(ROOT, 'journal');

function addDays(d, n) {
  return new Date(d.getTime() + n * 86400000);
}

function priorSaturday(date) {
  const d = new Date(Date.UTC(date.getUTCFullYear(), date.getUTCMonth(), date.getUTCDate()));
  const dow = d.getUTCDay();
  const offset = (dow + 1) % 7;
  d.setUTCDate(d.getUTCDate() - offset);
  return d;
}

function weekNumberOf(date) {
  const year = date.getUTCFullYear();
  const jan1 = new Date(Date.UTC(year, 0, 1));
  const w1Start = new Date(jan1);
  w1Start.setUTCDate(jan1.getUTCDate() - jan1.getUTCDay());
  const weekStart = addDays(date, -6);
  return Math.floor((weekStart - w1Start) / (7 * 86400000)) + 1;
}

function fmtYMD(d) {
  return `${d.getUTCFullYear()}${String(d.getUTCMonth() + 1).padStart(2, '0')}${String(d.getUTCDate()).padStart(2, '0')}`;
}

function bText(ws, row) {
  const v = ws.getRow(row).getCell(2).value;
  if (v == null || v === '') return '';
  if (typeof v === 'string' || typeof v === 'number') return String(v);
  if (v.richText) return v.richText.map((x) => x.text).join('');
  return String(v);
}

function cellVal(cell) {
  const v = cell.value;
  if (v == null || v === '') return null;
  if (typeof v === 'number') return v;
  if (typeof v === 'string') return v;
  if (typeof v === 'object' && v.result != null && v.result !== '') return v.result;
  if (typeof v === 'object' && typeof v.result === 'number') return v.result;
  return null;
}

function colToNum(letters) {
  let n = 0;
  for (const ch of letters) n = n * 26 + (ch.charCodeAt(0) - 64);
  return n;
}

/** UTC midnight comparable */
function utcDay(d) {
  return Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate());
}

function addMonthsUTC(d, months) {
  const x = new Date(d.getTime());
  x.setUTCMonth(x.getUTCMonth() + months);
  return x;
}

/** Match exec workbook SUMIFS for net (gross rev cols minus credits col). */
function sumWeekNet(dataWs, periodStart, periodEnd, revLetters, creditsLetter) {
  const t0 = utcDay(periodStart);
  const t1 = utcDay(periodEnd);
  const credN = colToNum(creditsLetter);
  const revNs = revLetters.map((L) => colToNum(L));
  let gross = 0;
  let credits = 0;
  dataWs.eachRow((row, rn) => {
    if (rn === 1) return;
    const a = row.getCell(1).value;
    if (!(a instanceof Date)) return;
    const ta = utcDay(a);
    if (ta < t0 || ta > t1) return;
    for (const ci of revNs) {
      const v = row.getCell(ci).value;
      if (typeof v === 'number' && Number.isFinite(v)) gross += v;
    }
    const cv = row.getCell(credN).value;
    if (typeof cv === 'number' && Number.isFinite(cv)) credits += cv;
  });
  return { gross, credits, net: gross - credits };
}

function money(v) {
  if (v == null || v === '' || (typeof v === 'number' && !Number.isFinite(v))) return '—';
  if (typeof v !== 'number') return String(v);
  return new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD', maximumFractionDigits: 0 }).format(v);
}

function pct(v) {
  if (v == null || v === '' || (typeof v === 'number' && !Number.isFinite(v))) return '—';
  if (typeof v !== 'number') return String(v);
  return new Intl.NumberFormat('en-US', { style: 'percent', maximumFractionDigits: 1 }).format(v);
}

function findRow(ws, test, maxRow = 450) {
  for (let r = 1; r <= maxRow; r++) {
    if (test(bText(ws, r), r)) return r;
  }
  return null;
}

function parseArgs() {
  const argv = process.argv.slice(2);
  let tab = null;
  for (let i = 0; i < argv.length; i++) {
    if (argv[i] === '--tab' && argv[i + 1]) {
      tab = argv[i + 1];
      i++;
    }
  }
  return { tab };
}

function pickLatestSnapshotTab(wb) {
  let best = null;
  for (const ws of wb.worksheets) {
    const m = /^(\d{8})_Week (\d+)$/.exec(ws.name);
    if (m) {
      if (!best || m[1] > best.key) best = { name: ws.name, key: m[1], weekNum: parseInt(m[2], 10) };
    }
  }
  return best;
}

const REV_COLS_2026 = ['C', 'D', 'E', 'F', 'O', 'P', 'Q', 'R', 'S', 'T', 'U', 'V', 'W', 'X', 'Y'];
const REV_COLS_2025 = ['C', 'D', 'E', 'F', 'O', 'P', 'Q', 'R', 'S', 'T', 'U', 'V', 'W'];

/**
 * Revenue + YoY from hidden mirrors (snapshot tab revenue cells are formulas; mirrors hold values).
 * Pipeline rows use pasted numbers + a few formulas; fill % to-go and to-go when cache missing.
 */
function extractExecSnapshot(wb, snapWs) {
  const c8 = snapWs.getCell('C8').value;
  const c9 = snapWs.getCell('C9').value;
  let lastWeek = { gross: null, net: null, yoy: null };

  const d2026 = wb.getWorksheet('_data_2026');
  const d2025 = wb.getWorksheet('_data_2025');
  if (c8 instanceof Date && c9 instanceof Date && d2026 && d2025) {
    const cur = sumWeekNet(d2026, c8, c9, REV_COLS_2026, 'Z');
    const pyStart = addMonthsUTC(c8, -12);
    const pyEnd = addMonthsUTC(c9, -12);
    const pri = sumWeekNet(d2025, pyStart, pyEnd, REV_COLS_2025, 'X');
    lastWeek.gross = cur.gross;
    lastWeek.net = cur.net;
    if (pri.net != null && Number.isFinite(pri.net) && Math.abs(pri.net) > 1e-6) {
      lastWeek.yoy = cur.net / pri.net - 1;
    }
  }

  const pipeline = [];
  const labels = [
    'Payments ARR',
    'New Software MRR',
    'Net New Customers',
    'Featured Auctions',
    'Fixed Ad Sales',
    'Total Advertising',
  ];
  for (const label of labels) {
    const r = findRow(snapWs, (t) => t.startsWith(label));
    if (!r) continue;
    const row = snapWs.getRow(r);
    const booked = cellVal(row.getCell(3));
    const plan = cellVal(row.getCell(4));
    let toPlan = cellVal(row.getCell(5));
    const forecast = cellVal(row.getCell(6));
    let toGo = cellVal(row.getCell(7));
    const pipe = cellVal(row.getCell(8));
    const coverage = cellVal(row.getCell(9));
    if (toPlan == null && typeof booked === 'number' && typeof plan === 'number' && plan !== 0) {
      toPlan = booked / plan;
    }
    if (toGo == null && typeof booked === 'number' && typeof plan === 'number') {
      toGo = plan - booked;
    }
    pipeline.push({
      label,
      booked,
      plan,
      toPlan,
      forecast,
      toGo,
      pipe,
      coverage,
    });
  }

  return { lastWeek, pipeline };
}

async function build() {
  const { tab: explicitTab } = parseArgs();
  if (!fs.existsSync(EXEC_FILE)) {
    console.error('Missing:', EXEC_FILE);
    process.exit(1);
  }
  if (!fs.existsSync(OUT_DIR)) fs.mkdirSync(OUT_DIR, { recursive: true });

  const wb = new ExcelJS.Workbook();
  await wb.xlsx.readFile(EXEC_FILE);

  let snapName = explicitTab;
  let meta = null;
  if (snapName) {
    if (!wb.getWorksheet(snapName)) {
      console.error(`Tab not found: ${snapName}`);
      process.exit(1);
    }
    const m = /^(\d{8})_Week (\d+)$/.exec(snapName);
    if (m) meta = { key: m[1], weekNum: parseInt(m[2], 10) };
  } else {
    meta = pickLatestSnapshotTab(wb);
    if (!meta) {
      console.error('No snapshot tab matching YYYYMMDD_Week N in executive-summary.xlsx');
      process.exit(1);
    }
    snapName = meta.name;
  }

  const ws = wb.getWorksheet(snapName);
  const data = extractExecSnapshot(wb, ws);

  const weekEnd = meta
    ? new Date(Date.UTC(
        parseInt(meta.key.slice(0, 4), 10),
        parseInt(meta.key.slice(4, 6), 10) - 1,
        parseInt(meta.key.slice(6, 8), 10)
      ))
    : priorSaturday(new Date());
  const weekNum = meta ? meta.weekNum : weekNumberOf(weekEnd);
  const ymd = meta ? meta.key : fmtYMD(weekEnd);

  const fileBase = `${ymd}-CCO-Week ${weekNum}`;
  const outPath = path.join(OUT_DIR, `${fileBase}.docx`);

  const kids = [];

  kids.push(
    new Paragraph({
      text: 'Office of the CCO — Weekly journal',
      heading: HeadingLevel.TITLE,
    }),
    new Paragraph({
      children: [
        new TextRun({ text: `Week ${weekNum}`, bold: true }),
        new TextRun(` — week ending Saturday ${weekEnd.toLocaleDateString('en-US', { timeZone: 'UTC', month: 'long', day: 'numeric', year: 'numeric' })}`),
      ],
    }),
    new Paragraph({ text: '' })
  );

  kids.push(
    new Paragraph({
      text: 'From executive summary (frozen snapshot tab: ' + snapName + ')',
      heading: HeadingLevel.HEADING_1,
    })
  );

  kids.push(
    new Paragraph({
      text: 'Last week — revenue',
      heading: HeadingLevel.HEADING_2,
    }),
    new Paragraph({
      text: `Gross billed: ${money(data.lastWeek.gross)}  |  Net revenue: ${money(data.lastWeek.net)}  |  YoY (net vs same week PY): ${pct(data.lastWeek.yoy)}`,
    }),
    new Paragraph({ text: '' })
  );

  kids.push(
    new Paragraph({
      text: 'Q2 pipeline & bookings (summary)',
      heading: HeadingLevel.HEADING_2,
    })
  );

  if (data.pipeline.length === 0) {
    kids.push(new Paragraph({ text: 'Could not locate pipeline rows — open executive-summary.xlsx snapshot and paste key lines here.' }));
  } else {
    for (const row of data.pipeline) {
      const parts = [
        `${row.label}:`,
        `Booked ${money(row.booked)}`,
        `Plan ${money(row.plan)}`,
      ];
      if (row.toPlan != null) parts.push(`% to plan ${pct(row.toPlan)}`);
      parts.push(`FC ${money(row.forecast)}`);
      if (row.toGo != null) parts.push(`To-go ${money(row.toGo)}`);
      if (row.pipe != null) {
        const ptxt =
          typeof row.pipe === 'number'
            ? row.label.includes('Customers')
              ? String(Math.round(row.pipe))
              : money(row.pipe)
            : row.pipe;
        parts.push(`Pipeline ${ptxt}`);
      }
      if (row.coverage != null && typeof row.coverage === 'number') {
        parts.push(`Coverage ${row.coverage.toFixed(2)}x`);
      }
      kids.push(new Paragraph({ text: parts.join('  ·  ') }));
    }
  }

  kids.push(new Paragraph({ text: '' }));

  const placeholderSections = [
    ['Sales', '(CCO paragraph — draft your summary; use exec summary + pipeline above as needed.)'],
    ['Support', '(CCO paragraph — incorporate supervisor section from Confluence when you paste; do not edit their source.)'],
    ['Operations', '(CCO paragraph.)'],
    ['Highlights', '—\n—\n—'],
    ['Lowlights', '—\n—\n—'],
    ['Customer pulse', '—\n—\n—'],
  ];

  kids.push(
    new Paragraph({
      text: 'CCO narrative',
      heading: HeadingLevel.HEADING_1,
    })
  );

  for (const [title, hint] of placeholderSections) {
    kids.push(
      new Paragraph({
        text: title,
        heading: HeadingLevel.HEADING_2,
      }),
      new Paragraph({
        children: [
          new TextRun({
            text: hint,
            italics: true,
            color: '666666',
          }),
        ],
      }),
      new Paragraph({ text: '' })
    );
  }

  kids.push(
    new Paragraph({
      text: 'References',
      heading: HeadingLevel.HEADING_1,
    }),
    new Paragraph({
      text: `Executive summary workbook: Executive Agent/revenue/spreadsheets/executive-summary.xlsx (tab ${snapName}).`,
    }),
    new Paragraph({
      text: 'Daily revenue / weekly comps: Executive Agent/revenue/spreadsheets/daily-revenue-detail.xlsx, weekly-comparisons.xlsx.',
    }),
    new Paragraph({
      text: 'Q2 pipeline file (Summary sheet): Sales Ops/pipeline-weekly/2026Q2-sales-pipeline.xlsx — mirrored on exec workbook.',
    }),
    new Paragraph({
      children: [
        new TextRun({
          text: 'This week’s Confluence page (Sales Manager & Support Supervisor — read-only in Cursor): paste URL when coordinating with the agent.',
          italics: true,
        }),
      ],
    })
  );

  const doc = new Document({
    sections: [
      {
        properties: {},
        children: kids,
      },
    ],
  });

  const buf = await Packer.toBuffer(doc);
  fs.writeFileSync(outPath, buf);
  console.log(`Wrote ${outPath}`);
}

build().catch((e) => {
  console.error(e);
  process.exit(1);
});
