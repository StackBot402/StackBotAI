import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { StdioClientTransport } from '@modelcontextprotocol/sdk/client/stdio.js';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import { createRequire } from 'module';

const require = createRequire(import.meta.url);
const { buildQueries } = require('./query_windows.js');

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const asOf = +(process.argv[2] || 20260614);
const q = buildQueries(asOf);

const FILES = [
  ['mcp_billing.json', q.billing],
  ['mcp_mrr.json', q.mrr],
  ['mcp_auc.json', q.auction],
  ['mcp_payfail.json', q.payfail],
  ['mcp_churned.json', q.churned],
  ['mcp_co.json', q.company],
  ['mcp_sw_mrr.json', q.softwareMrr],
];

function parseToolResult(result) {
  if (result.structuredContent) return result.structuredContent;
  const text = result.content?.find((c) => c.type === 'text')?.text;
  if (!text) throw new Error('No text in tool result: ' + JSON.stringify(result).slice(0, 500));
  return JSON.parse(text);
}

const transport = new StdioClientTransport({
  command: 'C:\\Program Files\\nodejs\\node.exe',
  args: ['C:\\MCP\\hibid-mcp-server\\dist\\index.js'],
});

const client = new Client({ name: 'churn-refresh', version: '1.0.0' });
await client.connect(transport);

for (const [file, query] of FILES) {
  process.stderr.write(`Running ${file} (AS_OF=${asOf})...\n`);
  const result = await client.callTool({
    name: 'run_query',
    arguments: { dataSource: 'warehouse', query },
  });
  if (result.isError) throw new Error(`${file} failed: ${JSON.stringify(result)}`);
  const data = parseToolResult(result);
  fs.writeFileSync(path.join(__dirname, file), JSON.stringify(data));
  process.stderr.write(`Wrote ${file}: ${(data.rows || []).length} rows\n`);
}

await client.close();
console.log(JSON.stringify({ asOf, ok: true }));
