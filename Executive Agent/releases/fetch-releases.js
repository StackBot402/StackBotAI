/**
 * fetch-releases.js
 * -----------------
 * STEP 1 of the weekly Release Intelligence workflow.
 *
 * WHAT IT DOES:
 *   Asks Jira (through the Atlassian MCP connector) for every issue that is
 *   code-complete and being verified — i.e. sitting in the "In QA" status.
 *   These are the changes about to ship. Returns a clean list as structured
 *   JSON so the next step (classify-releases.js) can analyze them.
 *
 * WHY "In QA" INSTEAD OF A RELEASE DATE:
 *   HiBid only stamps a Fix Version's release date on (or just before) the day
 *   it ships — so a date-based lookahead gives almost no warning and misses
 *   work that's clearly imminent. The "In QA" status is the reliable *leading*
 *   signal: it means development and code review are done and the change is in
 *   final verification, typically days from release. We surface the Fix Version
 *   release date and the active sprint's end date as extra context when present,
 *   but they don't gate the list.
 *
 * NO CREDENTIALS NEEDED HERE:
 *   Jira authentication is handled by the Atlassian MCP connector. We just call
 *   the connector's Jira search tool — see atlassian-mcp.js.
 */

const { callTool } = require('./atlassian-mcp');

// The Jira query (JQL) that defines "about to ship". Two product families use
// DIFFERENT workflows, so we OR two clauses together:
//   1. The product apps use the status "In QA":
//        HB=HiBid marketplace, NX=Nexus, INMB=Inventory Mobile, MOB=Mobile AF,
//        AFLEX=Auction Flex desktop/cloud, AFX=Auction Flex 360 (AF360)
//   2. The V2 platform / shared-services projects use "In QA Review" as their
//      equivalent final-QA stage (auth, billing, AI, core, search, settlement,
//      reporting, messaging, profile, inventory service, etc.):
//        ACT, ATH, BILL, CORE, COR, MSG, PRFL, INVT, RPRT, SRCH, SETS, BSAT, AIOPS
// Widen either project list as new products/services start shipping.
const RELEASE_JQL =
  '(project in (HB, NX, INMB, MOB, AFLEX, AFX) AND status = "In QA") ' +
  'OR (project in (ACT, ATH, BILL, CORE, COR, MSG, PRFL, INVT, RPRT, SRCH, SETS, BSAT, AIOPS) AND status = "In QA Review")';

// The Jira fields we want back for each issue.
//   customfield_10020 is the Sprint field — it carries the sprint name and,
//   importantly, the sprint's end date (our best "expected ship window").
const FIELDS = [
  'summary',
  'description',
  'fixVersions',
  'issuetype',
  'labels',
  'status',
  'assignee', // who owns it — so the CCO knows which leader to talk to
  'project', // project name, shown alongside the owner
  'customfield_10020', // Sprint
];

/**
 * Pulls release info from an issue's fix versions. The release date is OPTIONAL
 * now — many in-flight versions don't have one yet. We return the first version
 * that has a date if there is one; otherwise just the first version's name.
 */
function extractReleaseInfo(fixVersions) {
  if (!Array.isArray(fixVersions) || fixVersions.length === 0) {
    return { fixVersion: null, releaseDate: null };
  }
  const withDate = fixVersions.find((v) => v && v.releaseDate);
  const chosen = withDate || fixVersions[0];
  return {
    fixVersion: chosen.name || null,
    releaseDate: chosen.releaseDate || null, // may be null — that's fine
  };
}

/**
 * Pulls the active sprint (name + end date) from the Sprint field. An issue can
 * carry several sprints (past + current); we want the one that's currently open.
 * The sprint end date is our "expected ship window" hint.
 */
function extractSprintInfo(sprints) {
  if (!Array.isArray(sprints) || sprints.length === 0) {
    return { sprintName: null, sprintEndDate: null };
  }
  const active =
    sprints.find((s) => s && s.state === 'active') ||
    sprints[sprints.length - 1]; // fall back to the most recent one
  return {
    sprintName: active.name || null,
    // Trim the time portion so downstream output shows a clean date.
    sprintEndDate: active.endDate ? String(active.endDate).slice(0, 10) : null,
  };
}

/**
 * Jira's "description" field can come back as plain text or as a rich
 * "Atlassian Document Format" object. This flattens either into plain text
 * so the Claude step gets something clean to read.
 */
function flattenDescription(description) {
  if (!description) return '';
  if (typeof description === 'string') return description;

  // Atlassian Document Format: walk the node tree and collect any "text" values.
  const parts = [];
  const walk = (node) => {
    if (!node) return;
    if (typeof node.text === 'string') parts.push(node.text);
    if (Array.isArray(node.content)) node.content.forEach(walk);
  };
  walk(description);
  return parts.join(' ').trim();
}

/**
 * fetchReleases — main entry point, called by run.js.
 * @returns {Promise<Array>} list of issue objects, each with:
 *   key, summary, description, status, sprintName, sprintEndDate,
 *   fixVersion, releaseDate, issueType, labels
 */
async function fetchReleases() {
  // Ask the MCP Jira search tool to run our JQL.
  const result = await callTool('searchJiraIssuesUsingJql', {
    jql: RELEASE_JQL,
    fields: FIELDS,
    maxResults: 100,
  });

  // The connector returns Jira's standard search shape. Depending on the MCP
  // tool version this is either `result.issues` (array) or
  // `result.issues.nodes` (array) — handle both.
  let rawIssues = [];
  if (Array.isArray(result.issues)) {
    rawIssues = result.issues;
  } else if (result.issues && Array.isArray(result.issues.nodes)) {
    rawIssues = result.issues.nodes;
  }

  // Reshape each raw Jira issue into the tidy structure our workflow expects.
  return rawIssues.map((issue) => {
    const fields = issue.fields || {};
    const { fixVersion, releaseDate } = extractReleaseInfo(fields.fixVersions);
    const { sprintName, sprintEndDate } = extractSprintInfo(
      fields.customfield_10020
    );

    // Owner = "assignee name (project name)" so each row points the CCO at a
    // person and team. Falls back gracefully when either is missing.
    const assigneeName =
      (fields.assignee && fields.assignee.displayName) || 'Unassigned';
    const projectName = (fields.project && fields.project.name) || null;
    const owner = projectName
      ? `${assigneeName} (${projectName})`
      : assigneeName;

    // Expected ship window: prefer the active sprint's end date, fall back to a
    // set fix-version release date, else null. (Sprint end is the better signal
    // because release dates are rarely filled in ahead of time.)
    const expectedShip = sprintEndDate || releaseDate || null;

    return {
      key: issue.key,
      summary: fields.summary || '',
      description: flattenDescription(fields.description),
      status: (fields.status && fields.status.name) || null,
      owner,
      expectedShip, // "Month D, YYYY"-ready date string, or null
      sprintName,
      sprintEndDate,
      fixVersion,
      releaseDate, // confirmed ship date if set, else null
      issueType: (fields.issuetype && fields.issuetype.name) || null,
      labels: Array.isArray(fields.labels) ? fields.labels : [],
    };
  });
}

module.exports = { fetchReleases, RELEASE_JQL };

// Allow running this file on its own for testing: `node releases/fetch-releases.js`
if (require.main === module) {
  fetchReleases()
    .then((issues) => console.log(JSON.stringify(issues, null, 2)))
    .catch((err) => {
      console.error('fetch-releases failed:', err.message);
      process.exit(1);
    });
}
