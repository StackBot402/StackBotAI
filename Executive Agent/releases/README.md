# Weekly Release Intelligence

An automated workflow that turns upcoming Jira releases into a plain-English
commercial briefing in Confluence — so Sales, CS, and Support always know what's
shipping and why it matters.

## What it does

Every Sunday morning (or on demand), it:

1. **Fetches** every Jira issue currently in the **"In QA"** status, across all
   projects. _(`fetch-releases.js`)_
   - **Why "In QA" and not a release date:** HiBid only stamps a Fix Version's
     release date on (or just before) the day it ships, so a date-based lookahead
     gives almost no warning and misses work that's clearly imminent. "In QA" means
     development and code review are done and the change is in final verification —
     a reliable *leading* signal, usually days from release.
   - The Fix Version release date (when set) and the issue's active **sprint end
     date** are carried along as "expected ship window" context, but they do **not**
     gate the list — the `status = "In QA"` query does.
2. **Classifies** each release with the Claude API — sorting them into
   Customer-Facing, Internal Team, or Internal/Infra-Only, and producing:
   _(`classify-releases.js`)_
   - a **CCO Executive Summary** with directive next steps per leader (Sales / CS / Support / Marketing);
   - per-issue **revenue/GMV exposure**, **owner & team**, **expected ship** (sprint end), and a **"new since last week"** flag;
   - **documentation & training** flags (internal doc / customer doc / training) and a draft customer-doc blurb for anything customer-facing.
3. **Posts** a new Confluence page under the CCO space's release parent page,
   with sections for the Executive Summary, Customer-Facing changes, Internal
   Team changes, Internal/Infra-Only, and Documentation & Training Needs. If any
   change needs customer-facing docs, it also creates a **"Draft Customer
   Documentation"** child page (KB/Intercom-ready, review-only — not published).
   Returns the page URL(s). _(`post-to-confluence.js`)_

If there are **no issues in QA**, it skips the Claude step and posts a short
"No releases scheduled in the next 14 days." page instead.

Every run appends a one-line summary to [`logs/run.log`](logs/run.log)
(timestamp, issues fetched, bucket breakdown, and the new page URL).

## Authentication — what you need

| Service | How it's authenticated |
| --- | --- |
| **Jira & Confluence** | Handled automatically by the **Atlassian MCP connector** (`mcp.atlassian.com/v1/mcp`). **No Jira/Confluence credentials needed** in this project. |
| **Claude API** | A single `ANTHROPIC_API_KEY` you provide (see below). |

## Setup

This workflow needs **one** environment variable: your Anthropic API key.

1. Copy the example env file:
   ```powershell
   Copy-Item .env.example .env
   ```
2. Open `.env` and paste your key (get one at
   <https://console.anthropic.com/settings/keys>):
   ```
   ANTHROPIC_API_KEY=sk-ant-...
   ```
3. Install dependencies (run from the repo root or this folder):
   ```powershell
   npm install axios dotenv
   ```

> `.env` is git-ignored and must **never** be committed.

## Run it manually

From the repository root:

```powershell
node releases/run.js
```

(or `node "Executive Agent/releases/run.js"` depending on your working directory)

You'll see each step logged to the console, and the final Confluence page URL at
the end.

## Scheduling

[`schedule.json`](schedule.json) defines a Cursor agent task named
**"Weekly Release Intelligence"** that runs `node releases/run.js` every
**Sunday at 7:00 AM** with a 120-second timeout.

## Files

| File | Purpose |
| --- | --- |
| `run.js` | Orchestrator — runs all three steps, handles errors, writes the log. |
| `fetch-releases.js` | Queries Jira for upcoming unreleased issues. |
| `classify-releases.js` | Sends issues to Claude for commercial classification. |
| `post-to-confluence.js` | Builds and publishes the Confluence page. |
| `atlassian-mcp.js` | Shared helper for talking to the Atlassian MCP connector. |
| `schedule.json` | Weekly schedule config. |
| `.env.example` | Template for your `.env` (Anthropic key only). |
| `logs/run.log` | Auto-generated run history (git-ignored). |
