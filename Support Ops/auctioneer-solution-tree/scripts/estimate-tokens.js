// Estimate token counts and cost across the formatted transcripts folder.
// Token approximation: 1 token ≈ 4 chars of English (OpenAI/Anthropic rule of thumb).
// We sum the JSON-stringified transcript text since that's what the LLM will see.

import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const DIR = path.join(__dirname, '..', '..', '..', '..', 'intercom-transcripts', 'transcripts_formatted');
const APPROX_CHARS_PER_TOKEN = 4;

const PROMPT_OVERHEAD_TOKENS = 600;
const OUTPUT_TOKENS_PER_CALL = 250;

const files = fs.readdirSync(DIR);
console.log(`Total files: ${files.length}`);

const sizeBuckets = {
  trivial: 0,
  short: 0,
  medium: 0,
  long: 0,
  veryLong: 0,
};
let totalInputChars = 0;
let totalCalls = 0;
let totalOutputTokens = 0;

const sampleSize = files.length;
for (let i = 0; i < sampleSize; i++) {
  const filePath = path.join(DIR, files[i]);
  const stat = fs.statSync(filePath);

  if (stat.size < 200) {
    sizeBuckets.trivial++;
    continue;
  }

  let txt;
  try {
    const raw = fs.readFileSync(filePath, 'utf8');
    const obj = JSON.parse(raw);
    txt = (obj.transcript || []).map((t) => `${t.role}: ${t.text}`).join('\n');
  } catch {
    continue;
  }

  if (txt.length < 100) {
    sizeBuckets.trivial++;
    continue;
  }
  if (txt.length < 500) sizeBuckets.short++;
  else if (txt.length < 2000) sizeBuckets.medium++;
  else if (txt.length < 8000) sizeBuckets.long++;
  else sizeBuckets.veryLong++;

  totalInputChars += txt.length;
  totalCalls++;
  totalOutputTokens += OUTPUT_TOKENS_PER_CALL;
}

const transcriptInputTokens = Math.round(totalInputChars / APPROX_CHARS_PER_TOKEN);
const promptOverheadTokens = totalCalls * PROMPT_OVERHEAD_TOKENS;
const totalInputTokens = transcriptInputTokens + promptOverheadTokens;

console.log('\n=== Size buckets (after junk filter) ===');
console.log(sizeBuckets);
console.log(`\nClassifiable calls: ${totalCalls}`);
console.log(`Skipped as trivial: ${sizeBuckets.trivial}`);

console.log('\n=== Token totals (approx) ===');
console.log(`Transcript input tokens : ${transcriptInputTokens.toLocaleString()}`);
console.log(`Prompt overhead tokens  : ${promptOverheadTokens.toLocaleString()}`);
console.log(`TOTAL input tokens      : ${totalInputTokens.toLocaleString()}`);
console.log(`TOTAL output tokens     : ${totalOutputTokens.toLocaleString()}`);

const PRICES = [
  { name: 'OpenAI gpt-4o-mini',   inP: 0.15,  outP: 0.60  },
  { name: 'OpenAI gpt-4.1-mini',  inP: 0.40,  outP: 1.60  },
  { name: 'OpenAI gpt-4.1',       inP: 2.00,  outP: 8.00  },
  { name: 'Anthropic Haiku 3.5',  inP: 0.80,  outP: 4.00  },
  { name: 'Anthropic Sonnet 4',   inP: 3.00,  outP: 15.00 },
];

console.log('\n=== Cost estimate (USD, list prices) ===');
for (const p of PRICES) {
  const cost =
    (totalInputTokens / 1_000_000) * p.inP +
    (totalOutputTokens / 1_000_000) * p.outP;
  console.log(`${p.name.padEnd(25)} $${cost.toFixed(2)}`);
}
