/**
 * Stamp ELT tiles from a metrics JSON file (or stdin).
 * Used after an agent chat pulls Intercom via MCP (no REST token).
 *
 *   node apply.mjs data/output/latest.json
 *   node apply.mjs --stdin < report.json
 */
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import { summarizeChannels, summarizePhoneConversations, summarizeRatings, tileValues } from './lib/metrics.mjs';
import { lastCompleteWeek } from './lib/week.mjs';
import { persistReport } from './lib/write.mjs';

function readStdin() {
  return new Promise((resolve, reject) => {
    let buf = '';
    process.stdin.setEncoding('utf8');
    process.stdin.on('data', (c) => {
      buf += c;
    });
    process.stdin.on('end', () => resolve(buf));
    process.stdin.on('error', reject);
  });
}

function fromMcpPayload(raw, week) {
  if (raw.calls && raw.ratings && raw.week) return raw;
  const created = raw.conversations || raw.created || [];
  const rated = raw.rated || raw.ratingsConversations || created;
  const calls = raw.calls || summarizePhoneConversations(created, week);
  const ratings = raw.ratings?.avg != null || raw.ratings?.count != null
    ? raw.ratings
    : summarizeRatings(rated);
  const channels = raw.channels || summarizeChannels(created, week);
  const tiles = raw.tiles || tileValues({ calls, ratings });
  return {
    ok: true,
    pulledAt: raw.pulledAt || new Date().toISOString(),
    source: raw.source || 'intercom-mcp',
    week: {
      start: week.start,
      end: week.end,
      reportSunday: week.reportSunday,
      startUnix: week.startUnix,
      endExclusiveUnix: week.endExclusiveUnix,
    },
    calls,
    ratings,
    channels,
    tiles,
  };
}

async function main() {
  const stdin = process.argv.includes('--stdin');
  const file = process.argv.find((a, i) => i > 1 && !a.startsWith('--') && a !== '--stdin');
  let text;
  if (stdin || !file) {
    if (!stdin && process.stdin.isTTY) {
      console.error('Usage: node apply.mjs <report.json> | node apply.mjs --stdin');
      process.exit(1);
    }
    text = await readStdin();
  } else {
    text = fs.readFileSync(file, 'utf8');
  }
  const raw = JSON.parse(text);
  const week = raw.week?.start ? raw.week : lastCompleteWeek();
  const report = persistReport(fromMcpPayload(raw, week));
  console.log(JSON.stringify(report, null, 2));
}

const isMain = process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);
if (isMain) {
  main().catch((err) => {
    console.error(JSON.stringify({ ok: false, error: String(err?.message || err) }, null, 2));
    process.exit(1);
  });
}
