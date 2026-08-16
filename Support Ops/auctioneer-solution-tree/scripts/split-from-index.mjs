#!/usr/bin/env node
/**
 * Extracts the S (steps), R (replies), SC (shortcuts), and T (tree) blocks
 * from the embedded <script> in index.html and writes them to:
 *   - steps.js   (const S = {...};)
 *   - replies.js (const R = {...};)
 *   - config.js  (CF, SN, SE, ED, EB, HELP_*, SC = {...};)
 *   - tree.js    (const T = {...};)
 *
 * Usage:  node scripts/split-from-index.mjs
 */

import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const root = path.join(__dirname, '..');

const html = fs.readFileSync(path.join(root, 'index.html'), 'utf8');

const scriptMatch = html.match(/<script>([\s\S]*?)<\/script>/g);
if (!scriptMatch) throw new Error('No <script> block found in index.html');
// Pick the big one (the one containing "const T=")
const source = scriptMatch
  .map((s) => s.replace(/^<script>/, '').replace(/<\/script>$/, ''))
  .find((s) => s.includes('const T={'));
if (!source) throw new Error('Could not locate T object in any <script> tag');

// Extract a balanced-brace object literal starting at `const <name>=` or `const <name> = `.
function extractBlock(src, declaration) {
  const startIdx = src.indexOf(declaration);
  if (startIdx === -1) throw new Error(`Could not find ${declaration}`);
  const openBrace = src.indexOf('{', startIdx);
  if (openBrace === -1) throw new Error(`Could not find opening brace for ${declaration}`);
  let depth = 0;
  let inStr = null;
  let escaped = false;
  for (let i = openBrace; i < src.length; i++) {
    const ch = src[i];
    if (escaped) { escaped = false; continue; }
    if (inStr) {
      if (ch === '\\') { escaped = true; continue; }
      if (ch === inStr) inStr = null;
      continue;
    }
    if (ch === "'" || ch === '"' || ch === '`') { inStr = ch; continue; }
    if (ch === '{') depth++;
    else if (ch === '}') {
      depth--;
      if (depth === 0) {
        return { body: src.slice(openBrace, i + 1), start: startIdx, end: i + 1 };
      }
    }
  }
  throw new Error(`Unbalanced braces after ${declaration}`);
}

const S  = extractBlock(source, 'const S=');
const R  = extractBlock(source, 'const R=');
const SC = extractBlock(source, 'const SC=');
const T  = extractBlock(source, 'const T=');

// Also grab the helper constants the split files rely on.
function grab(src, re) {
  const m = src.match(re);
  return m ? m[0] : null;
}
const CF = grab(source, /const\s+CF\s*=\s*'[^']*';/);
const SN = grab(source, /const\s+SN\s*=\s*\{[^}]*\};/);
const SE = grab(source, /const\s+SE\s*=\s*\{[^}]*\};/);
const ED = grab(source, /const\s+ED\s*=\s*\{[\s\S]*?\};/);
const EB = grab(source, /const\s+EB\s*=\s*\{[\s\S]*?\};/);

const header = (section) => `// ══════════════════════════════════════════════
// ${section}  (generated from index.html)
// Edit index.html and re-run: npm run split-mirror
// ══════════════════════════════════════════════
`;

// ── steps.js ──
fs.writeFileSync(
  path.join(root, 'steps.js'),
  header('STEPS — walkthrough content for destination cards') + '\nconst S = ' + S.body + ';\n'
);

// ── replies.js ──
fs.writeFileSync(
  path.join(root, 'replies.js'),
  header('REPLIES — customer reply templates (copy-to-clipboard)') + '\nconst R = ' + R.body + ';\n'
);

// ── config.js (constants + SC) ──
const configOut = [
  header('CONFIG — SLAs, escalation templates, Intercom shortcuts'),
  '',
  '// Confluence base URL — all page IDs append to this',
  CF || "const CF = 'https://402ventures.atlassian.net/wiki/spaces/Support/pages/';",
  '',
  '// Public help centers',
  "const HELP_AF360 = 'https://help.auctionflex360.com/en/articles/';",
  "const HELP_LEGACY = 'https://help.auctionflex.com/en/articles/';",
  '',
  '// SLA definitions',
  SN || "const SN = { phone: '30 min', msg: '1 hr', email: '4 hrs' };",
  SE || "const SE = { phone: '15 min', msg: '15 min', email: '15 min', note: 'ticket close: 1 hr', esc: true };",
  '',
  '// Escalation templates',
  ED || '',
  '',
  EB || '',
  '',
  '// Intercom saved-reply shortcuts',
  'const SC = ' + SC.body + ';',
  '',
].join('\n');
fs.writeFileSync(path.join(root, 'config.js'), configOut);

// ── tree.js ──
fs.writeFileSync(
  path.join(root, 'tree.js'),
  header('TREE — decision tree nodes') + '\nconst T = ' + T.body + ';\n'
);

console.log('Wrote:');
console.log('  steps.js   (S — ' + (S.body.length / 1024).toFixed(1) + ' KB)');
console.log('  replies.js (R — ' + (R.body.length / 1024).toFixed(1) + ' KB)');
console.log('  config.js  (SC — ' + (SC.body.length / 1024).toFixed(1) + ' KB + constants)');
console.log('  tree.js    (T — ' + (T.body.length / 1024).toFixed(1) + ' KB)');
