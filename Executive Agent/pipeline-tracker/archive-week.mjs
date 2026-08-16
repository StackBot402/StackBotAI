/**
 * Stamp the three live outputs into a dated weekly folder.
 *
 * Name: YYYYMMDD_Weekly Sales Report_{ISO week}
 * Date = Sunday following the completed Sun–Sat week (the day after that Saturday).
 * Example: W7 ends Sat 2026-08-15 → 20260816_Weekly Sales Report_33
 */
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';

const ROOT = path.dirname(fileURLToPath(import.meta.url));
const ARCHIVE_DIR = path.join(ROOT, 'weekly-sales-reports');

function addDays(ymd, n) {
  const [y, m, d] = ymd.split('-').map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d + n));
  return dt.toISOString().slice(0, 10);
}

function yyyymmdd(ymd) {
  return ymd.replaceAll('-', '');
}

/** ISO week of a YYYY-MM-DD date (Monday-start weeks; Sunday belongs to the week just ending). */
export function isoWeek(ymd) {
  const [y, m, d] = ymd.split('-').map(Number);
  const date = new Date(Date.UTC(y, m - 1, d));
  const dayNum = date.getUTCDay() || 7;
  date.setUTCDate(date.getUTCDate() + 4 - dayNum);
  const yearStart = new Date(Date.UTC(date.getUTCFullYear(), 0, 1));
  return Math.ceil(((date - yearStart) / 86400000 + 1) / 7);
}

export function reportMeta(snap, opts = {}) {
  const idx = opts.weekIndex ?? (snap.lastCompleteWeekIndex >= 0 ? snap.lastCompleteWeekIndex : snap.currentWeekIndex);
  const week = snap.weeks[idx];
  if (!week?.end) throw new Error('Snapshot has no week to archive.');
  const sunday = addDays(week.end, 1);
  const weekNum = isoWeek(sunday);
  const folderName = `${yyyymmdd(sunday)}_Weekly Sales Report_${weekNum}`;
  return { sunday, weekNum, folderName, week, weekIndex: idx };
}

function copyAs(src, dest) {
  if (!src || !fs.existsSync(src)) {
    console.error(`Skip missing file: ${src || '(none)'}`);
    return null;
  }
  fs.copyFileSync(src, dest);
  return dest;
}

/**
 * Copy html / xlsx / pptx into weekly-sales-reports/<label>/<label>.{html,xlsx,pptx}.
 * Overwrites the same week's folder if you rebuild later the same week.
 */
export function archiveWeek(snap, files, opts = {}) {
  const meta = reportMeta(snap, opts);
  const dir = path.join(ARCHIVE_DIR, meta.folderName);
  fs.mkdirSync(dir, { recursive: true });
  const stem = path.join(dir, meta.folderName);
  const copied = {
    html: copyAs(files.html, `${stem}.html`),
    xlsx: copyAs(files.xlsx, `${stem}.xlsx`),
    pptx: copyAs(files.pptx, `${stem}.pptx`),
  };
  return { ...meta, dir, copied };
}

function weekIndexFromArgv(snap, argv) {
  const i = argv.indexOf('--week');
  if (i >= 0 && argv[i + 1]) {
    const n = Number(argv[i + 1]);
    if (!Number.isInteger(n) || n < 1 || n > snap.weeks.length) {
      throw new Error(`Invalid --week ${argv[i + 1]}`);
    }
    return n - 1;
  }
  if (argv.includes('--current')) return snap.currentWeekIndex;
  return snap.lastCompleteWeekIndex >= 0 ? snap.lastCompleteWeekIndex : snap.currentWeekIndex;
}

const isMain = process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);
if (isMain) {
  const snap = JSON.parse(fs.readFileSync(path.join(ROOT, 'data', 'q3-2026.json'), 'utf8'));
  const weekIndex = weekIndexFromArgv(snap, process.argv);
  const result = archiveWeek(snap, {
    html: path.join(ROOT, 'tracker.html'),
    xlsx: path.join(ROOT, '2026Q3_Pipeline Summary.xlsx'),
    pptx: path.join(ROOT, '2026Q3_ELT_Weekly.pptx'),
  }, { weekIndex });
  console.log(JSON.stringify(result, null, 2));
}
