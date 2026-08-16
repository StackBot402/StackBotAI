/**
 * Split pack files into base64 chunks under the Read-tool character limit
 * so Gmail MCP can attach them without truncation.
 *
 *   node encode-attachments.mjs --dir weekly-sales-reports/<folder>
 */
import crypto from 'crypto';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';

const ROOT = path.dirname(fileURLToPath(import.meta.url));
const CHUNK = 80000;

const i = process.argv.indexOf('--dir');
if (i < 0 || !process.argv[i + 1]) {
  console.error('Usage: node encode-attachments.mjs --dir <archive-folder>');
  process.exit(2);
}
const dir = path.isAbsolute(process.argv[i + 1])
  ? process.argv[i + 1]
  : path.join(ROOT, process.argv[i + 1]);
const outDir = path.join(ROOT, 'data', 'output', '_mail_b64');
fs.rmSync(outDir, { recursive: true, force: true });
fs.mkdirSync(outDir, { recursive: true });

const mime = {
  '.html': 'text/html',
  '.xlsx': 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  '.pptx': 'application/vnd.openxmlformats-officedocument.presentationml.presentation',
};

const files = fs.readdirSync(dir)
  .filter((n) => /\.(html|xlsx|pptx)$/i.test(n))
  .sort();

const manifest = [];
for (const name of files) {
  const buf = fs.readFileSync(path.join(dir, name));
  const b64 = buf.toString('base64');
  const chunks = [];
  for (let offset = 0; offset < b64.length; offset += CHUNK) {
    const idx = String(chunks.length).padStart(2, '0');
    const chunkName = `${name}.${idx}.b64`;
    const slice = b64.slice(offset, offset + CHUNK);
    fs.writeFileSync(path.join(outDir, chunkName), slice);
    chunks.push({ file: chunkName, chars: slice.length });
  }
  manifest.push({
    name,
    mimeType: mime[path.extname(name).toLowerCase()],
    bytes: buf.length,
    sha256: crypto.createHash('sha256').update(buf).digest('hex'),
    b64Chars: b64.length,
    chunks,
  });
}
fs.writeFileSync(path.join(outDir, 'manifest.json'), JSON.stringify(manifest, null, 2));
console.log(JSON.stringify({ outDir, manifest }, null, 2));
