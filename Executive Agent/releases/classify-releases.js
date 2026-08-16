/**
 * classify-releases.js
 * --------------------
 * STEP 2 of the weekly Release Intelligence workflow.
 *
 * WHAT IT DOES:
 *   Takes the list of Jira issues from step 1 and sends them to the Claude API.
 *   Claude reads each upcoming release and classifies it by commercial impact:
 *   who cares about it (customers? internal teams? only engineering?), what
 *   Sales/CS/Support should know, and how urgent it is.
 *
 *   The result is a clean JSON array that step 3 turns into a Confluence page.
 *
 * WHAT YOU NEED:
 *   ANTHROPIC_API_KEY in the environment (see .env.example). That's the only
 *   credential this workflow needs — Jira/Confluence are handled by the MCP
 *   connector.
 */

const axios = require('axios');

// Claude API settings.
const ANTHROPIC_API_URL = 'https://api.anthropic.com/v1/messages';
const MODEL = 'claude-sonnet-4-20250514';
// Output token budget. Each classified issue needs ~100-150 output tokens, and a
// week can carry 60+ "In QA" issues across all projects, so 2000 would truncate
// the JSON mid-array and break parsing. 8000 comfortably covers a full week.
const MAX_TOKENS = 8000;
const ANTHROPIC_VERSION = '2023-06-01';

// The system prompt tells Claude exactly who HiBid is, who the audiences are,
// and what shape of JSON to return. Kept verbatim so behavior is predictable.
const SYSTEM_PROMPT = `You are a commercial intelligence assistant for HiBid, an auction technology SaaS platform. Your job is to analyze upcoming software releases and classify each one by commercial impact. HiBid has three key audiences: (1) Customers — auctioneers and bidders using the HiBid marketplace and Auction Flex software, (2) Internal Teams — Sales, Customer Success, Support, and Operations staff who need workflow or process awareness, (3) Engineering/Infra — backend or platform changes invisible to anyone outside engineering.

Return ONE JSON object (no markdown, no preamble) with exactly two keys:

"executive_summary": an HTML fragment for the Chief Commercial Officer, broken out by product area so it is skimmable. Structure: (a) ONE <p> headline sentence naming the week's single biggest commercial risk or opportunity; then (b) a <ul> with one <li> per product area that has issues this week, each as '<li><strong>[Area]:</strong> [1-2 sentences of impact + the next step for the relevant leader, citing issue keys].</li>'. Product areas: Marketplace (HB), Auction Flex (AFLEX), AF360 (AFX), Nexus (NX), Mobile (MOB/INMB), Platform (the shared-services projects). Only include areas with issues this week. Output valid HTML (a <p> then a <ul>); no markdown.

"issues": an array where each item has:
- key: Jira issue key
- summary: plain English one-liner of what this change does
- bucket: one of "Customer-Facing", "Internal Teams", or "Internal Only"
- commercial_impact: 2-3 sentence note on what Sales, CS, or Support should know or do — or null if Internal Only
- urgency: "High", "Medium", or "Low" based on customer or revenue exposure
- revenue_exposure: "High", "Medium", "Low", or "None" — does it touch billing, payments, GMV, ads, subscriptions, or revenue capture?
- doc_internal: boolean — does it need an internal runbook/process doc update?
- doc_customer: boolean — does it need customer-facing documentation (knowledge base / Intercom / release notes)?
- training: boolean — does it need team training or enablement before release?
- customer_doc_draft: if doc_customer is true, a 2-4 sentence DRAFT customer-friendly help/release-note blurb; otherwise null

Echo back the "key" exactly as given so the result can be matched to the source issue.`;

/**
 * Strips accidental markdown code fences from Claude's reply, just in case.
 * We ask for raw JSON, but this makes parsing robust.
 */
function stripFences(text) {
  return text
    .replace(/^\s*```(?:json)?\s*/i, '')
    .replace(/\s*```\s*$/i, '')
    .trim();
}

/**
 * classifyReleases — main entry point, called by run.js.
 * @param {Array} issues  The structured Jira issues from fetch-releases.js.
 * @returns {Promise<{executive_summary: string, issues: Array}>} Claude's
 *   CCO summary plus the per-issue classification (see system prompt).
 */
async function classifyReleases(issues) {
  const apiKey = process.env.ANTHROPIC_API_KEY;
  if (!apiKey) {
    throw new Error(
      'ANTHROPIC_API_KEY is not set. Copy .env.example to .env and fill it in.'
    );
  }

  // We hand Claude the issues as JSON inside the user message.
  const userMessage =
    'Classify the following upcoming HiBid Jira releases. Return only the JSON object (executive_summary + issues) described in your instructions.\n\n' +
    JSON.stringify(issues, null, 2);

  const response = await axios.post(
    ANTHROPIC_API_URL,
    {
      model: MODEL,
      max_tokens: MAX_TOKENS,
      system: SYSTEM_PROMPT,
      messages: [{ role: 'user', content: userMessage }],
    },
    {
      headers: {
        'x-api-key': apiKey,
        'anthropic-version': ANTHROPIC_VERSION,
        'content-type': 'application/json',
      },
      timeout: 90000,
    }
  );

  // Claude's text reply lives in content[0].text.
  const content = response.data && response.data.content;
  const rawText =
    Array.isArray(content) && content[0] && content[0].text
      ? content[0].text
      : '';

  if (!rawText) {
    throw new Error('Claude returned an empty response.');
  }

  // Parse the JSON object Claude produced.
  const cleaned = stripFences(rawText);
  let parsed;
  try {
    parsed = JSON.parse(cleaned);
  } catch (err) {
    throw new Error(
      'Could not parse Claude response as JSON. Raw response was:\n' +
        rawText.slice(0, 1000)
    );
  }

  // Accept either the new object shape ({executive_summary, issues}) or, for
  // resilience, a bare array (older behavior).
  const executiveSummary =
    parsed && typeof parsed === 'object' && !Array.isArray(parsed)
      ? parsed.executive_summary || ''
      : '';
  const classifiedIssues = Array.isArray(parsed)
    ? parsed
    : Array.isArray(parsed.issues)
    ? parsed.issues
    : [];

  // Merge Jira-sourced facts (owner, expected ship date) back onto each
  // classified item by key, so the model's judgment and the hard data stay in
  // sync. is_new (the "new since last week" diff) is produced by the live
  // scheduled agent, which reads last week's Confluence page; the standalone
  // node reference leaves it null.
  const byKey = new Map(issues.map((i) => [i.key, i]));
  const merged = classifiedIssues.map((item) => {
    const source = byKey.get(item.key) || {};
    return {
      ...item,
      owner: item.owner || source.owner || null,
      expected_ship: item.expected_ship || source.expectedShip || null,
      is_new: item.is_new === undefined ? null : item.is_new,
    };
  });

  return { executive_summary: executiveSummary, issues: merged };
}

module.exports = { classifyReleases, MODEL };

// Allow standalone testing: pipe JSON in, e.g.
//   node releases/fetch-releases.js > issues.json
//   node -e "require('./releases/classify-releases').classifyReleases(require('./issues.json')).then(r=>console.log(JSON.stringify(r,null,2)))"
if (require.main === module) {
  console.error(
    'This module is meant to be called by run.js. It needs the Jira issues array as input.'
  );
}
