/**
 * run.js
 * ------
 * ORCHESTRATOR for the weekly Release Intelligence workflow.
 *
 * It runs the three steps in order:
 *   1. fetch-releases.js     -> get upcoming unreleased Jira issues
 *   2. classify-releases.js  -> ask Claude to classify them by commercial impact
 *   3. post-to-confluence.js -> publish the result as a Confluence page
 *
 * Design rules (per the brief):
 *   - Log each step to the console.
 *   - If Jira returns ZERO issues, skip the Claude call and post a short
 *     "nothing scheduled" page instead.
 *   - On any error, log full context but DO NOT crash. We catch and continue
 *     so a single bad step never takes the whole run down.
 *   - At the end, append a summary line to releases/logs/run.log.
 *
 * Run manually with:  node releases/run.js
 */

// Load ANTHROPIC_API_KEY (and anything else) from releases/.env.
require('dotenv').config({ path: require('path').join(__dirname, '.env') });

const fs = require('fs');
const path = require('path');

const { fetchReleases } = require('./fetch-releases');
const { classifyReleases } = require('./classify-releases');
const { postToConfluence } = require('./post-to-confluence');

const LOG_DIR = path.join(__dirname, 'logs');
const LOG_FILE = path.join(LOG_DIR, 'run.log');

/** Simple timestamped console logger. */
function log(message) {
  console.log(`[${new Date().toISOString()}] ${message}`);
}

/** Counts how many items fell into each bucket, for the log summary. */
function bucketBreakdown(items) {
  const counts = {
    'Customer-Facing': 0,
    'Internal Teams': 0,
    'Internal Only': 0,
  };
  (items || []).forEach((i) => {
    if (counts[i.bucket] !== undefined) counts[i.bucket] += 1;
  });
  return counts;
}

/** Appends a one-line summary of this run to releases/logs/run.log. */
function writeRunLog({ issuesFetched, buckets, pageUrl, draftUrl }) {
  try {
    // Make sure the logs directory exists before writing.
    if (!fs.existsSync(LOG_DIR)) {
      fs.mkdirSync(LOG_DIR, { recursive: true });
    }
    const breakdown = buckets
      ? `Customer-Facing=${buckets['Customer-Facing']}, Internal Teams=${buckets['Internal Teams']}, Internal Only=${buckets['Internal Only']}`
      : 'n/a';
    const line =
      `[${new Date().toISOString()}] ` +
      `issuesFetched=${issuesFetched} | buckets: ${breakdown} | ` +
      `page=${pageUrl || '(none)'} | draftDocPage=${draftUrl || '(none)'}\n`;
    fs.appendFileSync(LOG_FILE, line, 'utf8');
  } catch (err) {
    // Logging must never crash the run.
    log(`WARNING: could not write run log: ${err.message}`);
  }
}

async function main() {
  log('=== Weekly Release Intelligence run started ===');

  let issues = [];
  // classified is the object { executive_summary, issues: [...] }.
  let classified = { executive_summary: '', issues: [] };
  let pageUrl = null;
  let draftUrl = null;

  // --- STEP 1: Fetch from Jira ---
  try {
    log('Step 1/3: Fetching upcoming releases from Jira...');
    issues = await fetchReleases();
    log(`Step 1/3: Fetched ${issues.length} issue(s) from Jira.`);
  } catch (err) {
    log(`ERROR in Step 1 (fetch): ${err.stack || err.message}`);
    // Without issues we can't classify, but we can still try to post an
    // empty page so the weekly page always exists. Leave issues = [].
  }

  // --- STEP 2: Classify with Claude (skipped when there are no issues) ---
  if (issues.length === 0) {
    log('Step 2/3: No issues to classify — skipping Claude call.');
  } else {
    try {
      log(`Step 2/3: Sending ${issues.length} issue(s) to Claude for classification...`);
      classified = await classifyReleases(issues);
      log(`Step 2/3: Claude classified ${classified.issues.length} item(s).`);
    } catch (err) {
      log(`ERROR in Step 2 (classify): ${err.stack || err.message}`);
      // Continue with whatever we have (likely empty) — the post step will
      // still produce a page.
    }
  }

  // --- STEP 3: Post to Confluence ---
  try {
    log('Step 3/3: Posting results to Confluence...');
    const posted = await postToConfluence(classified);
    pageUrl = posted.url;
    draftUrl = posted.draftUrl;
    log(`Step 3/3: Confluence page created: ${pageUrl}`);
    if (draftUrl) log(`Step 3/3: Draft customer-docs page created: ${draftUrl}`);
  } catch (err) {
    log(`ERROR in Step 3 (post): ${err.stack || err.message}`);
  }

  // --- Summary log ---
  const buckets = bucketBreakdown(classified.issues);
  writeRunLog({ issuesFetched: issues.length, buckets, pageUrl, draftUrl });

  log('=== Weekly Release Intelligence run finished ===');
  if (pageUrl) log(`Confluence page: ${pageUrl}`);
  if (draftUrl) log(`Draft customer-docs page: ${draftUrl}`);
}

// Top-level safety net: even an unexpected error should be logged, not crash.
main().catch((err) => {
  console.error(
    `[${new Date().toISOString()}] FATAL (unexpected): ${err.stack || err.message}`
  );
  // Exit 0 so a scheduler doesn't treat the catch-and-continue run as a failure.
  process.exit(0);
});
