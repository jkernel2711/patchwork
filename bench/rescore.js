// Scores the saved answers again, without running a model. Use it after changing a hidden test.
import { promises as fs } from 'node:fs';
import path from 'node:path';
import { score, TASKS } from './score.js';
import { snapshot } from '../server/workspace.js';

const FILE = path.join(TASKS, '../results.json'), rows = JSON.parse(await fs.readFile(FILE, 'utf8'));
for (const [i, r] of rows.entries()) {
  if (!r.changes) continue;
  const files = await snapshot(path.join(TASKS, r.task, 'repo')); for (const c of r.changes) c.after === null ? delete files[c.path] : files[c.path] = c.after;
  const dir = path.join(TASKS, '../../data/bench/rescore-' + i), s = await score(r.task, files, dir); await fs.rm(dir, { recursive: true, force: true });
  if (s.ok !== r.solved) console.log(`${r.task} ${r.model} ${r.mode}: ${r.solved ? 'solved' : 'missed'} -> ${s.ok ? 'solved' : 'missed'}`);
  Object.assign(r, { solved: s.ok, hidden: { total: s.total, failed: s.failed } });
}
await fs.writeFile(FILE, JSON.stringify(rows, null, 1));
