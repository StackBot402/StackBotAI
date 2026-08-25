/**
 * sessionStart hook: if the Sunday 07:00 weekly sales pack or support
 * performance pull is due, inject catch-up instructions into the new session.
 */
import { spawnSync } from 'child_process';
import path from 'path';
import { fileURLToPath } from 'url';

for await (const _ of process.stdin) {
  /* drain Cursor's hook payload */
}

const workspace = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');

function hookJson(relParts) {
  const due = path.join(workspace, ...relParts);
  const result = spawnSync(process.execPath, [due, '--hook'], {
    encoding: 'utf8',
    cwd: path.dirname(due),
  });
  try {
    return JSON.parse(result.stdout || '{}');
  } catch {
    return {};
  }
}

const sales = hookJson(['Executive Agent', 'pipeline-tracker', 'due.mjs']);
const support = hookJson(['Support Ops', 'support-performance', 'due.mjs']);
const parts = [sales.additional_context, support.additional_context].filter(Boolean);
const payload = parts.length ? { additional_context: parts.join('\n\n') } : {};
process.stdout.write(`${JSON.stringify(payload)}\n`);
process.exit(0);
