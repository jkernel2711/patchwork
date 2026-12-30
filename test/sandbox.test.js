import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, mkdirSync, writeFileSync, existsSync, rmSync, realpathSync } from 'node:fs';
import http from 'node:http';
import { userInfo } from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { run } from '../server/sandbox.js';

const base = path.join(path.dirname(fileURLToPath(import.meta.url)), '../data/test'); mkdirSync(base, { recursive: true });
const dir = realpathSync(mkdtempSync(base + '/box-')), root = dir + '/work', tmp = dir + '/tmp', outside = dir + '/outside.txt';
mkdirSync(root); writeFileSync(outside, 'secret-value');
const sh = (c, o) => run(c, { root, tmp, ...o });
test.after(() => rmSync(dir, { recursive: true, force: true }));

test('node, npm and python run', { concurrency: true }, async t => {
  await Promise.all([['node -p 6*7', /42/], ['npm --version', /^\d+\./], ['python3 -c "import json,unittest;print(6*7)"', /42/]].map(([c, re]) => t.test(c, async () => { const r = await sh(c); assert.equal(r.code, 0, r.output); assert.match(r.output, re); })));
});
test('can write inside, not outside', async () => {
  assert.equal((await sh('echo hi > a.txt && cat a.txt')).code, 0);
  assert.notEqual((await sh(`echo x > '${dir}/escape.txt'`)).code, 0);
  assert.equal(existsSync(dir + '/escape.txt'), false);
});
test('cannot read outside, even through a link', async () => {
  for (const c of [`cat '${outside}'`, `ln -s '${outside}' link; cat link`, `ls ~${userInfo().username} /Users/*/Desktop`]) {
    const r = await sh(c); assert.doesNotMatch(r.output, /secret-value/); assert.notEqual(r.code, 0);
  }
});
test('no network, not even to local services', async () => {
  let hits = 0; const s = http.createServer((q, r) => { hits++; r.end('x'); }); await new Promise(ok => s.listen(0, '127.0.0.1', ok));
  const r = await sh(`curl -sm 3 http://127.0.0.1:${s.address().port}/`); s.close();
  assert.notEqual(r.code, 0); assert.equal(hits, 0);
});
test('cannot launch apps or signal outside processes', async () => {
  assert.notEqual((await sh('open -g -a Calculator')).code, 0);
  assert.notEqual((await sh(`kill -0 ${process.pid}`)).code, 0);
});
test('runaway commands are stopped', async () => {
  const r = await sh('sleep 30 & sleep 30', { timeout: 700 }); assert.equal(r.timedOut, true); assert.ok(r.ms < 3000);
});
