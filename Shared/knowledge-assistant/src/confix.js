// ── HiBid Knowledge Assistant Configuration ──
// Update these values for your environment.

// Anthropic API — the key is injected server-side in production.
// For local dev, set VITE_ANTHROPIC_API_KEY in a .env file.
export const ANTHROPIC_API_KEY = import.meta.env.VITE_ANTHROPIC_API_KEY || "";

// Atlassian
export const ATLASSIAN_CLOUD_ID = "4e952c18-3e63-4b87-8bb3-8d3e5bf28caa";
export const CONFLUENCE_BASE = "https://402ventures.atlassian.net/wiki";

// Anthropic model
export const MODEL = "claude-sonnet-4-20250514";

// MCP connector
export const MCP_SERVER = {
  type: "url",
  url: "https://mcp.atlassian.com/v1/mcp",
  name: "atlassian",
};