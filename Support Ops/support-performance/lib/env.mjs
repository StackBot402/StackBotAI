import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

function readEnvText(filePath) {
  const buf = fs.readFileSync(filePath);
  if (buf.length >= 2 && buf[0] === 0xff && buf[1] === 0xfe) {
    return buf.toString('utf16le').replace(/^\uFEFF/, '');
  }
  let text = buf.toString('utf8');
  if (text.charCodeAt(0) === 0xfeff) text = text.slice(1);
  return text;
}

export function loadEnvFile(filePath) {
  if (!fs.existsSync(filePath)) return false;
  const text = readEnvText(filePath);
  for (const raw of text.split(/\r?\n/)) {
    const line = raw.trim();
    if (!line || line.startsWith('#')) continue;
    const i = line.indexOf('=');
    if (i < 0) continue;
    let key = line.slice(0, i).trim();
    if (key.startsWith('export ')) key = key.slice(7).trim();
    let val = line.slice(i + 1).trim();
    if (
      (val.startsWith('"') && val.endsWith('"')) ||
      (val.startsWith("'") && val.endsWith("'"))
    ) {
      val = val.slice(1, -1);
    }
    if (key && (process.env[key] == null || process.env[key] === '')) {
      process.env[key] = val;
    }
  }
  return true;
}

export const ENV_CANDIDATES = [
  path.join(ROOT, '.env'),
  path.join(ROOT, '..', 'purchase-concerns', '.env'),
  path.join(ROOT, '..', '..', 'Executive Agent', 'pipeline-tracker', '.env'),
];

export function loadEnv() {
  return ENV_CANDIDATES.filter((p) => loadEnvFile(p));
}

export function intercomToken() {
  return (
    process.env.INTERCOM_ACCESS_TOKEN ||
    process.env.INTERCOM_TOKEN ||
    ''
  ).trim();
}
