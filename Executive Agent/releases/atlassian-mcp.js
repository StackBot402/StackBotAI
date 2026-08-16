/**
 * atlassian-mcp.js
 * -----------------
 * Tiny helper for talking to the Atlassian MCP (Model Context Protocol) connector.
 *
 * WHY THIS EXISTS:
 *   Both fetch-releases.js (Jira) and post-to-confluence.js (Confluence) need to
 *   call Atlassian. Instead of each file re-implementing the connection logic, they
 *   both import this one helper. If Atlassian ever changes how the connector works,
 *   we only have to fix it here.
 *
 * HOW IT WORKS (plain English):
 *   The MCP connector is a single web endpoint (mcp.atlassian.com/v1/mcp) that
 *   exposes Atlassian "tools" — e.g. a tool to search Jira, a tool to create a
 *   Confluence page. We don't talk to Jira/Confluence REST APIs directly and we do
 *   NOT manage API tokens here. Authentication is handled by the MCP connector
 *   itself (OAuth), so there are no Jira/Confluence credentials in this codebase.
 *
 *   MCP uses a protocol called JSON-RPC over HTTP. Calling a tool is a 3-step dance:
 *     1. "initialize"               -> open a session, get back a session id
 *     2. "notifications/initialized" -> tell the server we're ready
 *     3. "tools/call"               -> actually run the tool and get the result
 */

const axios = require('axios');

// The Atlassian MCP connector endpoint. Single URL for both Jira and Confluence.
const MCP_ENDPOINT = 'https://mcp.atlassian.com/v1/mcp';

// MCP protocol version we speak. Bump only if Atlassian asks us to.
const PROTOCOL_VERSION = '2025-06-18';

/**
 * The MCP server can reply either as plain JSON or as an "SSE" stream
 * (Server-Sent Events), which looks like:
 *     event: message
 *     data: {"jsonrpc":"2.0", ... }
 *
 * This pulls the JSON payload out of either shape so the rest of the code
 * doesn't have to care which one came back.
 */
function parseMcpResponse(data) {
  // Already a parsed object (axios parsed the JSON for us).
  if (data && typeof data === 'object') {
    return data;
  }

  // It's a string — could be raw JSON or an SSE stream.
  const text = String(data);

  // Try straight JSON first.
  try {
    return JSON.parse(text);
  } catch (_) {
    // Not plain JSON — fall through to SSE parsing.
  }

  // SSE: find the last "data:" line and parse it.
  const dataLines = text
    .split(/\r?\n/)
    .filter((line) => line.startsWith('data:'))
    .map((line) => line.slice('data:'.length).trim())
    .filter((line) => line.length > 0);

  if (dataLines.length === 0) {
    throw new Error('Could not parse MCP response: ' + text.slice(0, 500));
  }

  // Use the last data frame (the final/result message).
  return JSON.parse(dataLines[dataLines.length - 1]);
}

// Standard headers every MCP request needs.
function baseHeaders(sessionId) {
  const headers = {
    'Content-Type': 'application/json',
    // We accept either a JSON reply or an SSE stream.
    Accept: 'application/json, text/event-stream',
  };
  if (sessionId) {
    headers['mcp-session-id'] = sessionId;
  }
  return headers;
}

/**
 * Opens a session with the MCP connector and returns the session id.
 * (Step 1 + Step 2 of the dance above.)
 */
async function openSession() {
  const initResponse = await axios.post(
    MCP_ENDPOINT,
    {
      jsonrpc: '2.0',
      id: 1,
      method: 'initialize',
      params: {
        protocolVersion: PROTOCOL_VERSION,
        capabilities: {},
        clientInfo: { name: 'executive-agent-releases', version: '1.0.0' },
      },
    },
    { headers: baseHeaders(), timeout: 30000 }
  );

  // The connector hands us a session id in a response header. We must send it
  // back on every subsequent request so it knows it's the same conversation.
  const sessionId =
    initResponse.headers['mcp-session-id'] ||
    initResponse.headers['Mcp-Session-Id'];

  // Politely tell the server we finished initializing (a "notification" — no reply
  // expected). Some connectors require this before they'll run tools.
  try {
    await axios.post(
      MCP_ENDPOINT,
      { jsonrpc: '2.0', method: 'notifications/initialized' },
      { headers: baseHeaders(sessionId), timeout: 30000 }
    );
  } catch (_) {
    // Non-fatal: if the server doesn't need this it may reject it. Carry on.
  }

  return sessionId;
}

/**
 * callTool — the only function the rest of the workflow needs.
 *
 * @param {string} toolName  Name of the Atlassian MCP tool, e.g.
 *                           "searchJiraIssuesUsingJql" or "createConfluencePage".
 * @param {object} args      Arguments object for that tool.
 * @returns {Promise<object>} The tool's result, already unwrapped to a plain object.
 *
 * Throws a readable Error if the connector reports a problem.
 */
async function callTool(toolName, args) {
  const sessionId = await openSession();

  const response = await axios.post(
    MCP_ENDPOINT,
    {
      jsonrpc: '2.0',
      id: 2,
      method: 'tools/call',
      params: { name: toolName, arguments: args || {} },
    },
    { headers: baseHeaders(sessionId), timeout: 60000 }
  );

  const payload = parseMcpResponse(response.data);

  // JSON-RPC errors come back under an "error" key.
  if (payload.error) {
    throw new Error(
      `MCP tool "${toolName}" failed: ${payload.error.message || JSON.stringify(payload.error)}`
    );
  }

  const result = payload.result || {};

  // MCP tool results are wrapped in a "content" array. The useful payload is
  // usually a text block containing JSON. We try to unwrap it to a real object.
  if (Array.isArray(result.content)) {
    const textBlock = result.content.find((c) => c.type === 'text' && c.text);
    if (textBlock) {
      try {
        return JSON.parse(textBlock.text);
      } catch (_) {
        // Not JSON — return the raw text so the caller can decide what to do.
        return { text: textBlock.text };
      }
    }
  }

  // Otherwise hand back whatever structured result we got.
  return result;
}

module.exports = { callTool, MCP_ENDPOINT };
