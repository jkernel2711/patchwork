// Scores a set of files against a task's hidden tests, which the model never sees.
import { promises as fs } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { snapshot, materialize } from '../server/workspace.js';
import { detectTests, isTest, runTests } from '../server/proof.js';

export const TASKS = path.join(path.dirname(fileURLToPath(import.meta.url)), 'tasks');
export async function tasks() {
  return Promise.all((await fs.readdir(TASKS)).filter(n => !n.startsWith('.')).sort().map(async id => ({ id, repo: path.join(TASKS, id, 'repo'), ...JSON.parse(await fs.readFile(path.join(TASKS, id, 'task.json'), 'utf8')) })));
}
/** Original tests and hidden tests must both pass. Tests written by the model are left out. */
export async function score(id, files, dir) {
  const original = await snapshot(path.join(TASKS, id, 'repo')), hidden = await snapshot(path.join(TASKS, id, 'hidden'));
  const all = Object.fromEntries(Object.entries(files).filter(([p]) => !isTest(p)));
  for (const [p, t] of Object.entries(original)) if (isTest(p) || p === 'package.json') all[p] = t;
  const root = path.join(dir, 'score'); await fs.rm(root, { recursive: true, force: true });
  await materialize(root, { ...all, ...hidden });
  try { return await runTests(detectTests(original), { root, tmp: path.join(dir, 'score-tmp') }); }
  finally { await fs.rm(root, { recursive: true, force: true }); }
}
