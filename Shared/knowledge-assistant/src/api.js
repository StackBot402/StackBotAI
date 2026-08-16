import { MODEL, MCP_SERVER, ATLASSIAN_CLOUD_ID, CONFLUENCE_BASE } from "./config";

/**
 * Call the Anthropic messages API.
 * In production, proxy this through your own backend so the API key is never exposed client-side.
 */
async function callClaude({ system, userMessage, history = [] }) {
  const resp = await fetch("https://api.anthropic.com/v1/messages", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      model: MODEL,
      max_tokens: 1000,
      system,
      mcp_servers: [MCP_SERVER],
      messages: [...history, { role: "user", content: userMessage }],
    }),
  });
  if (!resp.ok) throw new Error(`API ${resp.status}`);
  return resp.json();
}

/** Extract all text blocks from a Claude response */
function extractText(data) {
  return (data.content || [])
    .filter((b) => b.type === "text")
    .map((b) => b.text)
    .join("\n");
}

/** Extract MCP tool result blocks */
function extractMcpResults(data) {
  return (data.content || [])
    .filter((b) => b.type === "mcp_tool_result")
    .map((b) => {
      try {
        return b.content?.[0]?.text || "";
      } catch {
        return "";
      }
    });
}

// ── Public helpers ──

/** Fetch child pages for a given Confluence page ID. Returns [{ title, id }] */
export async function fetchChildren(pageId) {
  const data = await callClaude({
    system:
      'Return ONLY a JSON array. No markdown. Format: [{"title":"...","id":"..."}]',
    userMessage: `Get child pages of Confluence page ${pageId} on cloud ${ATLASSIAN_CLOUD_ID}. Return as JSON array.`,
  });

  let kids = [];

  // Try MCP results first
  for (const txt of extractMcpResults(data)) {
    try {
      const parsed = JSON.parse(txt);
      if (parsed.results)
        kids = parsed.results.map((x) => ({ title: x.title, id: String(x.id) }));
    } catch {}
  }

  // Fallback: parse from text
  if (!kids.length) {
    const t = extractText(data);
    try {
      const m = t.match(/\[[\s\S]*\]/);
      if (m) kids = JSON.parse(m[0]);
    } catch {}
  }

  return kids;
}

/** Load a Confluence page's body text. Returns a plain string. */
export async function fetchPageContent(pageId) {
  const data = await callClaude({
    system:
      "Fetch the Confluence page and return its full text content. Plain text only, no JSON, no markdown fences. Strip HTML. If empty say 'No content.'",
    userMessage: `Get Confluence page ${pageId} from cloud ${ATLASSIAN_CLOUD_ID}. Return its full body text.`,
  });

  let c = extractText(data) + "\n";
  for (const txt of extractMcpResults(data)) {
    try {
      const p = JSON.parse(txt);
      c += p.body?.storage?.value || p.body?.atlas_doc_format?.value || txt;
    } catch {
      c += txt;
    }
  }

  return c
    .replace(/<[^>]*>/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

/** Ask the assistant a question (global or page-scoped). Returns answer string. */
export async function askAssistant({
  role,
  space,
  question,
  history = [],
  pageTitle = null,
  pageContent = null,
  globalMode = false,
}) {
  const sysBase = `You are the HiBid Knowledge Assistant for the ${role} team. You help employees by answering questions and drafting responses based on official Confluence documentation.

ROLE CONTEXT:
- Sales: Help draft outreach, follow-ups, objection handling, pitch talking points aligned with playbook guidelines.
- Success: Help draft onboarding messages, check-in templates, first-auction prep, escalation responses per CS playbooks.
- Support: Help draft customer-facing responses that are friendly, clear, and follow documented troubleshooting steps and procedures.

INSTRUCTIONS:
- Answer using documentation as your primary source.
- When asked to draft a response, make it professional, specific, and aligned with HiBid's documented processes.
- If asked for steps or a process, present them clearly and in order.
- If you don't have enough info, say what you'd need or suggest the right topic area.
- Always be concise and actionable.`;

  const sysPage = pageContent
    ? `\n\nCURRENT PAGE: "${pageTitle}"\nPAGE CONTENT:\n${pageContent.slice(0, 6000)}`
    : "";

  const sysGlobal = globalMode
    ? `\n\nYou are in GLOBAL MODE — the user hasn't selected a specific page. Search Confluence space "${space}" to find relevant documentation before answering. Synthesize the information and mention which docs you're referencing.`
    : "";

  const data = await callClaude({
    system: sysBase + sysPage + sysGlobal,
    userMessage: question,
    history,
  });

  return extractText(data) || "I wasn't able to generate a response. Try rephrasing.";
}

export function pageUrl(id) {
  return `${CONFLUENCE_BASE}/pages/${id}`;
}