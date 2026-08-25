/**
 * Two-slide ELT pack from the same snapshot as the HTML/Excel tracker.
 * Styled to match the tracker.html Summary tab: #f4f5f7 page, white header,
 * navy type, bordered white tiles and card, gray status pills.
 * Reports the last completed Sun–Sat week (week-end close), not the in-progress week.
 */
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import PptxGenJS from 'pptxgenjs';

const ROOT = path.dirname(fileURLToPath(import.meta.url));

const FONT = 'IBM Plex Sans';
const PAGE = 'F4F5F7';
const WHITE = 'FFFFFF';
const NAVY = '1B365D';
const INK = '1A202C';
const MUTED = '4A5568';
const SOFT = '718096';
const FAINT = 'A0AEC0';
const LINE = 'E2E8F0';
const HAIRLINE = 'EDF2F7';
const DASH = 'CBD5E0';
const PILL_BG = 'EDF2F7';
const NO_BORDER = { type: 'none' };

const GREEN = '1B5E3B';
const AMBER = '744210';
const RED = '9B2C2C';
const BAR_GREEN = '1B5E3B';
const BAR_AMBER = 'D69E2E';
const BAR_RED = 'C53030';

const WEEKS = 13;
const W = 13.333;
const H = 7.5;
const M = 0.5;
const CONTENT_W = W - M * 2;

function statusOf(forecastPct) {
  if (forecastPct == null) return '';
  if (forecastPct >= 1) return 'On Track';
  if (forecastPct >= 0.85) return 'Watch';
  return 'Behind';
}

function statusText(status) {
  if (status === 'On Track') return GREEN;
  if (status === 'Watch') return AMBER;
  if (status === 'Behind') return RED;
  return INK;
}

function statusBar(status) {
  if (status === 'On Track') return BAR_GREEN;
  if (status === 'Watch') return BAR_AMBER;
  if (status === 'Behind') return BAR_RED;
  return NAVY;
}

function mdY(ymd) {
  const [, m, d] = ymd.split('-');
  return `${Number(m)}/${Number(d)}`;
}

/** Matches the HTML intFmt: whole numbers with thousands separators. */
function intFmt(n) {
  if (n == null || Number.isNaN(n)) return '—';
  return Math.round(n).toLocaleString('en-US');
}

function money(n, digits = 0) {
  if (n == null || Number.isNaN(n)) return '—';
  return `$${Number(n).toLocaleString('en-US', {
    minimumFractionDigits: digits,
    maximumFractionDigits: digits,
  })}`;
}

function k1(n) {
  if (n == null || Number.isNaN(n)) return '—';
  return money(n, 1);
}

function count(n) {
  if (n == null || Number.isNaN(n)) return '—';
  return Math.round(n).toLocaleString('en-US');
}

function pct(n) {
  if (n == null || Number.isNaN(n)) return '—';
  return `${Math.round(n * 100)}%`;
}

function inc(week, prev, key) {
  if (week?.[key] == null) return null;
  if (prev?.[key] == null) return week[key];
  return week[key] - prev[key];
}

/** Hand-edited files may arrive with a UTF-8 BOM, which JSON.parse rejects. */
function loadJson(rel) {
  const full = path.join(ROOT, rel);
  let raw;
  try {
    raw = fs.readFileSync(full, 'utf8');
  } catch {
    return null;
  }
  try {
    return JSON.parse(raw.replace(/^\uFEFF/, ''));
  } catch (err) {
    console.error(`Could not parse ${rel}: ${err.message}. Falling back to defaults.`);
    return null;
  }
}

/** HTML kpi-label is uppercased by CSS; keep the $k unit readable. */
function tileLabel(label) {
  return label.toUpperCase().replace(/\(\$K\)/g, '($k)');
}

/**
 * Summary rows for a specific week. snap.summary is stamped from the
 * in-progress week, so slide 1 recomputes it for the last completed week.
 */
function summaryRows(week, snap) {
  const overrides = loadJson('data/summary-overrides.json') || {};
  const gmvTargetK = overrides.gmvTargetK ?? 10000;
  const featuredTargetK = overrides.featuredTargetK ?? 1196;
  const fixedTargetK = overrides.fixedTargetK ?? 580;
  const n = week.week;
  const perWeek = (cum) => (cum == null ? null : (cum / n) * WEEKS);
  const div = (a, b) => (a == null || !b ? null : a / b);

  const rows = [
    {
      id: 'customers',
      label: 'Net New Sellers',
      qtd: week.netNewCount,
      target: snap.customerBudget ?? 330,
      implied: week.impliedForecastCount,
    },
    {
      id: 'software',
      label: 'New Software MRR ($k)',
      qtd: div(week.netNewClosedWon, 1000),
      target: div(snap.softwareBudget ?? 42900, 1000),
      implied: div(week.impliedForecast, 1000),
    },
    {
      id: 'gmv',
      label: 'Monthly GMV Potential ($k)',
      qtd: div(week.gmvClosedWon, 1000),
      target: gmvTargetK,
      implied: div(week.gmvImpliedForecast, 1000),
    },
    {
      id: 'payments',
      label: 'Global Payments ARR ($k)',
      qtd: div(week.paymentsClosedWon, 1000),
      target: div(snap.paymentsBudget ?? 336600, 1000),
      implied: div(week.paymentsImpliedForecast, 1000),
    },
    {
      id: 'ads',
      label: 'Total Ad Sales ($k)',
      qtd: week.adsTotalCum,
      target: snap.adsBudget ?? 1775.8,
      implied: week.adsImpliedForecast,
    },
    {
      id: 'featured',
      label: 'Featured',
      nested: true,
      qtd: week.adsFeaturedCum,
      target: featuredTargetK,
      implied: perWeek(week.adsFeaturedCum),
    },
    {
      id: 'fixed',
      label: 'Fixed',
      nested: true,
      qtd: week.adsFixedCum,
      target: fixedTargetK,
      implied: perWeek(week.adsFixedCum),
    },
  ];

  return rows.map((r) => {
    const pctOfTarget = div(r.qtd, r.target);
    const forecastPct = div(r.implied, r.target);
    return { ...r, pctOfTarget, forecastPct, status: statusOf(forecastPct) };
  });
}

/** Page background + white header band, matching the HTML header. */
function addHeader(slide, title, subtitle) {
  slide.background = { color: PAGE };
  slide.addShape('rect', {
    x: 0, y: 0, w: W, h: 1.05, fill: { color: WHITE }, line: { type: 'none' },
  });
  slide.addShape('rect', {
    x: 0, y: 1.05, w: W, h: 0.012, fill: { color: LINE }, line: { type: 'none' },
  });
  slide.addText(title, {
    x: M, y: 0.24, w: CONTENT_W, h: 0.34,
    fontFace: FONT, fontSize: 20, bold: true, color: NAVY, charSpacing: -0.3,
  });
  slide.addText(subtitle, {
    x: M, y: 0.62, w: CONTENT_W, h: 0.28,
    fontFace: FONT, fontSize: 13, color: MUTED,
  });
}

function addFooter(slide, week, note, page, total) {
  slide.addText(note, {
    x: M, y: 6.68, w: CONTENT_W, h: 0.40,
    fontFace: FONT, fontSize: 10, color: SOFT, lineSpacingMultiple: 1.25,
  });
  slide.addShape('rect', {
    x: M, y: 7.06, w: CONTENT_W, h: 0.01, fill: { color: LINE }, line: { type: 'none' },
  });
  slide.addText('Q3 2026 Pipeline  ·  ELT weekly', {
    x: M, y: 7.14, w: 7, h: 0.24,
    fontFace: FONT, fontSize: 10, color: SOFT,
  });
  slide.addText(
    `W${week.week} complete  ·  ${mdY(week.start)}–${mdY(week.end)}  ·  Page ${page} of ${total}`,
    {
      x: W - M - 6, y: 7.14, w: 6, h: 0.24,
      fontFace: FONT, fontSize: 10, color: SOFT, align: 'right',
    },
  );
}

/** White, 1px-bordered, 4px-radius panel — the HTML .kpi / .card shell. */
function panel(slide, { x, y, w, h, dashed = false }) {
  slide.addShape('roundRect', {
    x, y, w, h,
    rectRadius: 0.04,
    fill: { color: WHITE },
    line: dashed
      ? { color: DASH, width: 1, dashType: 'dash' }
      : { color: LINE, width: 1 },
  });
}

function tileLabelText(slide, { x, y, w, h = 0.20, label }) {
  slide.addText(tileLabel(label), {
    x: x + 0.14, y, w: w - 0.26, h,
    fontFace: FONT, fontSize: 10, bold: true, color: SOFT, charSpacing: 0.3,
    valign: 'top', lineSpacingMultiple: 1.1,
  });
}

/** Manual ELT tile: label + a plain text box the user clicks and types into. */
function manualTile(slide, { x, y, w, h, label, value }) {
  const empty = value == null || String(value).trim() === '';
  panel(slide, { x, y, w, h, dashed: empty });
  tileLabelText(slide, { x, y: y + 0.13, w, label });
  slide.addText(empty ? '—' : String(value), {
    x: x + 0.14, y: y + 0.35, w: w - 0.28, h: 0.34,
    fontFace: FONT, fontSize: 19, bold: true,
    color: empty ? FAINT : NAVY,
  });
}

/**
 * Pipeline KPI tile: label, QTD / target, gray pill + forecast %, thin bar.
 * Five tiles across 16:9 leaves ~2.1in of text width, so the forecast % sits on
 * the pill row instead of trailing the value and wrapping it.
 */
function kpiTile(slide, { x, y, w, h, row }) {
  panel(slide, { x, y, w, h });
  tileLabelText(slide, { x, y: y + 0.10, w, h: 0.34, label: row.label });

  const runs = [{
    text: intFmt(row.qtd),
    options: { fontFace: FONT, fontSize: 18, bold: true, color: NAVY },
  }];
  if (row.target != null) {
    runs.push({
      text: ` / ${intFmt(row.target)}`,
      options: { fontFace: FONT, fontSize: 11, bold: true, color: MUTED },
    });
  }
  slide.addText(runs, {
    x: x + 0.14, y: y + 0.46, w: w - 0.24, h: 0.34, valign: 'middle',
  });

  if (row.status) {
    slide.addText(row.status, {
      x: x + 0.14, y: y + 0.84, w: 0.075 * row.status.length + 0.22, h: 0.22,
      fontFace: FONT, fontSize: 10, bold: true,
      color: statusText(row.status),
      fill: { color: PILL_BG },
      align: 'center', valign: 'middle', margin: 0, charSpacing: 0.2,
    });
  }
  if (row.forecastPct != null) {
    slide.addText(`(${pct(row.forecastPct)})`, {
      x: x + w - 0.98, y: y + 0.84, w: 0.84, h: 0.22,
      fontFace: FONT, fontSize: 10.5, bold: true, color: MUTED,
      align: 'right', valign: 'middle', margin: 0,
    });
  }

  if (row.pctOfTarget != null) {
    const trackW = w - 0.28;
    slide.addShape('rect', {
      x: x + 0.14, y: y + 1.14, w: trackW, h: 0.055,
      fill: { color: PILL_BG }, line: { type: 'none' },
    });
    const fillW = Math.max(0, Math.min(1, row.pctOfTarget)) * trackW;
    if (fillW > 0.01) {
      slide.addShape('rect', {
        x: x + 0.14, y: y + 1.14, w: fillW, h: 0.055,
        fill: { color: statusBar(row.status) }, line: { type: 'none' },
      });
    }
  }
}

/**
 * HTML summary table: white header row with a 2px navy underline, no fills.
 * pptxgenjs cell `margin` is in inches (values >= 1 are read as points).
 */
function summaryTable(rows) {
  const heads = ['Metric', 'QTD', 'Q3 Target', '% of Target', 'Implied Forecast', 'Forecast %', 'Status'];
  const head = heads.map((t, i) => ({
    text: t,
    options: {
      fontFace: FONT, fontSize: 10.5, bold: true, color: NAVY,
      fill: { color: WHITE },
      align: i === 0 ? 'left' : 'center',
      valign: 'middle',
      charSpacing: 0.4,
      margin: [0.02, 0.08, 0.04, 0.08],
      border: [NO_BORDER, NO_BORDER, { type: 'solid', pt: 1.5, color: NAVY }, NO_BORDER],
    },
  }));

  const body = rows.map((r) => {
    const color = r.nested ? MUTED : INK;
    const base = {
      fontFace: FONT,
      fontSize: r.nested ? 11.5 : 12,
      italic: Boolean(r.nested),
      color,
      valign: 'middle',
      fill: { color: WHITE },
      border: [NO_BORDER, NO_BORDER, { type: 'solid', pt: 0.5, color: HAIRLINE }, NO_BORDER],
    };
    const num = (text, extra = {}) => ({
      text,
      options: { ...base, align: 'right', margin: [0.02, 0.16, 0.02, 0.06], ...extra },
    });
    return [
      {
        text: r.label,
        options: {
          ...base, align: 'left',
          margin: [0.02, 0.06, 0.02, r.nested ? 0.34 : 0.08],
        },
      },
      num(intFmt(r.qtd)),
      num(intFmt(r.target)),
      num(pct(r.pctOfTarget)),
      num(intFmt(r.implied)),
      num(pct(r.forecastPct), { bold: true, color: r.nested ? MUTED : NAVY }),
      {
        text: r.status || '',
        options: {
          ...base, align: 'left', bold: true, italic: false,
          color: statusText(r.status), margin: [0.02, 0.06, 0.02, 0.20],
        },
      },
    ];
  });

  return [head, ...body];
}

function takeaways(week, prev) {
  const left = WEEKS - week.week;
  const swNeed = week.toGoVsPlan != null && left > 0 ? week.toGoVsPlan / left : null;
  const swLast = inc(week, prev, 'netNewClosedWon');
  const featNeed = week.adsFeaturedCum != null && left > 0 ? (1196 - week.adsFeaturedCum) / left : null;
  const bullets = [];

  const paySt = statusOf(week.paymentsForecastPctOfBudget);
  const gmvFp = week.gmvImpliedForecast != null ? week.gmvImpliedForecast / 10_000_000 : null;
  bullets.push({
    title: `Payments ${paySt} · GMV ${statusOf(gmvFp)}`,
    body: `Payments are ${pct(week.paymentsClosedWon / 336600)} of the Q3 ARR target with ${left} weeks left. GMV implied forecast is ${pct(gmvFp)} of the $10m plan. Neither is the constraint this week.`,
  });

  const swSt = statusOf(week.forecastPctOfBudget);
  bullets.push({
    title: `Software ${swSt} (${pct(week.forecastPctOfBudget)} implied)`,
    body: `${money(week.netNewClosedWon)} of ${money(42900)} booked. Open pipeline ${money(week.totalPipeline)} covers ${week.toGoCoverage?.toFixed(2)}x of the ${money(week.toGoVsPlan)} still needed. W${week.week} booked ${money(swLast)} vs ${money(swNeed)} weekly pace.`,
  });

  const adsSt = statusOf(week.adsForecastPctOfBudget);
  const featFp = week.adsFeaturedCum != null ? ((week.adsFeaturedCum / week.week) * WEEKS) / 1196 : null;
  const fixFp = week.adsFixedCum != null ? ((week.adsFixedCum / week.week) * WEEKS) / 580 : null;
  bullets.push({
    title: `Ads ${adsSt} — mix is Featured, not Fixed`,
    body: `Total ads implied ${pct(week.adsForecastPctOfBudget)}. Featured is ${statusOf(featFp)} (${pct(featFp)} implied, ${k1(week.adsFeatured)} last week vs ${k1(featNeed)} needed). Fixed is ${statusOf(fixFp)} (${pct(fixFp)} implied).`,
  });

  const cuSt = statusOf(week.forecastPctOfCustomerBudget);
  bullets.push({
    title: `Customers ${cuSt} (${pct(week.forecastPctOfCustomerBudget)} implied)`,
    body: `${count(week.netNewCount)} of 330 sellers. W${week.week} added ${count(inc(week, prev, 'netNewCount'))}. Open pipeline ${count(week.totalPipelineCount)} vs ${count(week.toGoVsCustomerPlan)} to-go.`,
  });

  return bullets;
}

function buildSummarySlide(pptx, snap, week) {
  const manual = loadJson('data/elt-overrides.json') || {};
  const rows = summaryRows(week, snap);
  const tiles = rows.filter((r) => !r.nested);
  const slide = pptx.addSlide();

  addHeader(
    slide,
    'Q3 Weekly Progress Report',
    `Q3 2026  ·  W${week.week} ${mdY(week.start)}–${mdY(week.end)}  ·  ${Math.round((week.week / WEEKS) * 100)}% of quarter`,
  );

  const tileGap = 0.14;
  const tileW = (CONTENT_W - tileGap * (tiles.length - 1)) / tiles.length;
  const kpiY = 1.20;
  const kpiH = 1.30;
  tiles.forEach((row, i) => {
    kpiTile(slide, { x: M + i * (tileW + tileGap), y: kpiY, w: tileW, h: kpiH, row });
  });

  const manualW = 4.0;
  const manualGap = 0.14;
  const manualY = kpiY + kpiH + tileGap;
  const manualH = 0.80;
  manualTile(slide, {
    x: M, y: manualY, w: manualW, h: manualH,
    label: 'Support Answer %', value: manual.supportAnswerPct,
  });
  manualTile(slide, {
    x: M + manualW + manualGap, y: manualY, w: manualW, h: manualH,
    label: 'Customer Sentiment Analysis', value: manual.customerSentiment,
  });

  const calloutX = M + (manualW + manualGap) * 2;
  const calloutW = W - M - calloutX;
  slide.addShape('rect', {
    x: calloutX, y: manualY, w: calloutW, h: manualH,
    fill: { color: WHITE }, line: { color: LINE, width: 1 },
  });
  slide.addShape('rect', {
    x: calloutX, y: manualY, w: 0.035, h: manualH,
    fill: { color: NAVY }, line: { type: 'none' },
  });
  slide.addText(
    'Support tiles come from the Sunday Intercom pull (Support Ops/support-performance). Override in data/elt-overrides.json if Intercom is down.',
    {
      x: calloutX + 0.16, y: manualY + 0.06, w: calloutW - 0.30, h: 0.68,
      fontFace: FONT, fontSize: 10.5, color: MUTED, valign: 'middle',
      lineSpacingMultiple: 1.25,
    },
  );

  panel(slide, { x: M, y: 3.56, w: CONTENT_W, h: 3.06 });
  slide.addText('QTD vs Q3 plan', {
    x: M + 0.22, y: 3.67, w: 6, h: 0.26,
    fontFace: FONT, fontSize: 14, bold: true, color: NAVY,
  });
  slide.addTable(summaryTable(rows), {
    x: M + 0.18, y: 4.03, w: CONTENT_W - 0.36,
    colW: [3.30, 1.42, 1.42, 1.42, 1.86, 1.32, 1.23],
    rowH: 0.315,
    autoPage: false,
  });

  addFooter(
    slide,
    week,
    'QTD is cumulative through the last completed week. Implied forecast = QTD ÷ weeks complete × 13. Monthly GMV Potential is expected_revenue on New Seller deals, not Payments MPV. Featured and Fixed are subsets of Total Ad Sales. Status is derived from forecast % (≥100% On Track, ≥85% Watch, else Behind). Ads are warehouse billed revenue; all other rows are HubSpot.',
    1,
    2,
  );
}

function buildTakeawaysSlide(pptx, snap, week, prev) {
  const slide = pptx.addSlide();
  addHeader(
    slide,
    'Highlights',
    'Four points. Software and Featured are the conversation; Payments and GMV are not.',
  );

  takeaways(week, prev).forEach((b, i) => {
    const y = 1.28 + i * 1.33;
    panel(slide, { x: M, y, w: CONTENT_W, h: 1.22 });
    slide.addShape('rect', {
      x: M, y, w: 0.035, h: 1.22, fill: { color: NAVY }, line: { type: 'none' },
    });
    slide.addText(b.title, {
      x: M + 0.24, y: y + 0.11, w: CONTENT_W - 0.48, h: 0.30,
      fontFace: FONT, fontSize: 15, bold: true, color: NAVY,
    });
    slide.addText(b.body, {
      x: M + 0.24, y: y + 0.44, w: CONTENT_W - 0.48, h: 0.66,
      fontFace: FONT, fontSize: 12.5, color: INK, lineSpacingMultiple: 1.3,
    });
  });

  addFooter(
    slide,
    week,
    'Weekly pace = remaining gap to the Q3 target ÷ weeks left. Implied forecast = QTD ÷ weeks complete × 13.',
    2,
    2,
  );
}

export async function writeSlides(snap, outPath, opts = {}) {
  const idx = opts.weekIndex ?? (snap.lastCompleteWeekIndex >= 0 ? snap.lastCompleteWeekIndex : snap.currentWeekIndex);
  const week = snap.weeks[idx];
  const prev = idx > 0 ? snap.weeks[idx - 1] : null;

  const pptx = new PptxGenJS();
  pptx.defineLayout({ name: 'ELT', width: W, height: H });
  pptx.layout = 'ELT';
  pptx.author = 'Pipeline tracker';
  pptx.title = `Q3 Weekly Progress Report — W${week.week}`;
  pptx.subject = 'Weekly pipeline progress for ELT';
  pptx.theme = { headFontFace: FONT, bodyFontFace: FONT };

  buildSummarySlide(pptx, snap, week);
  buildTakeawaysSlide(pptx, snap, week, prev);

  try {
    await pptx.writeFile({ fileName: outPath });
    return outPath;
  } catch (err) {
    if (err.code === 'EBUSY' || err.errno === -4082) {
      const alt = outPath.replace(/\.pptx$/i, '.next.pptx');
      await pptx.writeFile({ fileName: alt });
      console.error(`PowerPoint file is open; wrote ${alt} instead. Close the deck and rebuild to replace the main file.`);
      return alt;
    }
    throw err;
  }
}
