// Every benchmark task must be fair: visible tests pass, hidden tests fail, and a known solution passes.
import test from 'node:test';
import assert from 'node:assert/strict';
import { rmSync, mkdirSync } from 'node:fs';
import path from 'node:path';
import { tasks, score, TASKS } from '../bench/score.js';
import { snapshot, materialize } from '../server/workspace.js';
import { detectTests, runTests } from '../server/proof.js';

const base = path.join(TASKS, '../../data/test/bench');
test('benchmark tasks are fair', { concurrency: 4 }, async t => {
  await Promise.all((await tasks()).map(k => t.test(k.id, async () => {
    const dir = path.join(base, k.id); mkdirSync(dir, { recursive: true });
    const repo = await snapshot(k.repo), fix = await snapshot(path.join(TASKS, k.id, 'solution'));
    await materialize(dir + '/w', repo);
    const seen = await runTests(detectTests(repo), { root: dir + '/w', tmp: dir + '/t' }); assert.ok(seen.ok, 'visible tests should pass\n' + seen.output);
    const broken = await score(k.id, repo, dir); assert.ok(!broken.ok && broken.failed > 0, 'hidden tests should fail');
    const fixed = await score(k.id, { ...repo, ...fix }, dir); assert.ok(fixed.ok, 'solution should pass\n' + fixed.output);
    rmSync(dir, { recursive: true, force: true });
  })));
});
