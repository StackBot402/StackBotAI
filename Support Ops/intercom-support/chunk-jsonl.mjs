#!/usr/bin/env node
/**
 * Splits analysis/{auctioneer,bidder}.jsonl into shuffled chunks of CHUNK_SIZE
 * records each, written to analysis/chunks/. Shuffling makes each chunk a
 * representative random sample, so map-reduce theme counts approximate the
 * whole-corpus distribution.
 *
 * Usage: node chunk-jsonl.mjs
 */

import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const analysisDir = path.join(__dirname, 'analysis');
const chunkDir = path.join(analysisDir, 'chunks');
fs.mkdirSync(chunkDir, { recursive: true });

const CHUNK_SIZE = 1500;
// Deterministic shuffle so re-runs produce the same chunks.
function seededRandom(seed) {
  let s = seed >>> 0;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 0x100000000;
  };
}

function chunkCategory(category) {
  const src = path.join(analysisDir, `${category}.jsonl`);
  const lines = fs.readFileSync(src, 'utf8').split('\n').filter(Boolean);
  const rng = seededRandom(category === 'auctioneer' ? 42 : 99);
  for (let i = lines.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    [lines[i], lines[j]] = [lines[j], lines[i]];
  }
  const numChunks = Math.ceil(lines.length / CHUNK_SIZE);
  for (let c = 0; c < numChunks; c++) {
    const slice = lines.slice(c * CHUNK_SIZE, (c + 1) * CHUNK_SIZE);
    const fname = `${category}_${String(c + 1).padStart(2, '0')}.jsonl`;
    fs.writeFileSync(path.join(chunkDir, fname), slice.join('\n') + '\n');
  }
  return { category, total: lines.length, chunks: numChunks };
}

// Clear any prior chunks so a re-run doesn't leave stale files behind.
for (const f of fs.readdirSync(chunkDir)) {
  if (f.endsWith('.jsonl')) fs.unlinkSync(path.join(chunkDir, f));
}

const results = ['auctioneer', 'bidder'].map(chunkCategory);
console.log(JSON.stringify(results, null, 2));
