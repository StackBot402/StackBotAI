/**
 * Pull last completed Sun–Sat Intercom support performance and stamp
 * pipeline-tracker ELT tiles (Support Answer %, Customer Sentiment).
 *
 * Prefer the Intercom MCP in an agent chat (see support-performance-catchup.mdc).
 * This script is the REST fallback when INTERCOM_ACCESS_TOKEN is in .env.
 *
 *   node pull.mjs
 *   node pull.mjs --as-of 2026-08-25
 *   node pull.mjs --dry-run
 */
import { fileURLToPath } from 'url';
import path from 'path';
import { intercomToken, loadEnv } from './lib/env.mjs';
import {
  createdAtQuery,
  listCalls,
  ratingRepliedQuery,
  searchConversations,
} from './lib/intercom.mjs';
import { summarizeCalls, summarizeChannels, summarizeRatings, tileValues } from './lib/metrics.mjs';
import { lastCompleteWeek } from './lib/week.mjs';
import { persistReport } from './lib/write.mjs';

function argValue(flag) {
  const i = process.argv.indexOf(flag);
  return i >= 0 ? process.argv[i + 1] : null;
}

function parseAsOf(raw) {
  if (!raw) return new Date();
  const m = String(raw).match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (!m) throw new Error(`Invalid --as-of ${raw} (use YYYY-MM-DD)`);
  return new Date(Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3]), 17, 0, 0));
}

async function main() {
  loadEnv();
  const asOf = parseAsOf(argValue('--as-of'));
  const dryRun = process.argv.includes('--dry-run');
  const week = lastCompleteWeek(asOf);
  const token = intercomToken();
  if (!token) {
    const err = {
      ok: false,
      error: 'Missing INTERCOM_ACCESS_TOKEN',
      hint: 'In a Cursor agent chat, use the Intercom MCP (search_conversations) and `node apply.mjs`. REST token is only needed for this unattended script.',
      week,
    };
    console.error(JSON.stringify(err, null, 2));
    process.exit(2);
  }

  const [callsRaw, createdConvs, ratedConvs] = await Promise.all([
    listCalls(token),
    searchConversations(token, createdAtQuery(week.startUnix, week.endExclusiveUnix)),
    searchConversations(token, ratingRepliedQuery(week.startUnix, week.endExclusiveUnix)),
  ]);

  const calls = summarizeCalls(callsRaw, week);
  const ratings = summarizeRatings(ratedConvs);
  const channels = summarizeChannels(createdConvs, week);
  const tiles = tileValues({ calls, ratings });
  const pulledAt = new Date().toISOString();
  const report = {
    ok: true,
    pulledAt,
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
    counts: {
      callsFetched: callsRaw.length,
      conversationsCreated: createdConvs.length,
      conversationsRated: ratedConvs.length,
    },
  };

  if (!dryRun) persistReport(report);
  console.log(JSON.stringify(report, null, 2));
}

const isMain = process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);
if (isMain) {
  main().catch((err) => {
    console.error(JSON.stringify({ ok: false, error: String(err?.message || err) }, null, 2));
    process.exit(1);
  });
}
