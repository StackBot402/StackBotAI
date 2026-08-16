/**
 * sessionStart hook: if the Sunday 07:00 weekly sales pack is due, inject
 * catch-up instructions into the new agent session.
 */
import { spawnSync } from 'child_process';
import path from 'path';
import { fileURLToPath } from 'url';

for await (const _ of process.stdin) {
  /* drain Cursor's hook payload */
}

const workspace = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
const due = path.join(workspace, 'Executive Agent', 'pipeline-tracker', 'due.mjs');
const result = spawnSync(process.execPath, [due, '--hook'], {
  encoding: 'utf8',
  cwd: path.dirname(due),
});
process.stdout.write(result.stdout || '{}\n');
process.exit(0);
