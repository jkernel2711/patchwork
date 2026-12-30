import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, mkdirSync, writeFileSync, readFileSync, symlinkSync, rmSync, realpathSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { snapshot, apply, changes, safePath, checkProject } from '../server/workspace.js';
import { prove, parse, runTests, detectTests } from '../server/proof.js';
import { replaceOnce, readFiles } from '../server/agent.js';
import { index, chunk } from '../server/search.js';

const base = path.join(path.dirname(fileURLToPath(import.meta.url)), '../data/test'); mkdirSync(base, { recursive: true });
const make = (files = {}) => { const d = realpathSync(mkdtempSync(base + '/core-')); for (const [p, c] of Object.entries(files)) { mkdirSync(path.dirname(d + '/' + p), { recursive: true }); writeFileSync(d + '/' + p, c); } made.push(d); return d; };
const made = []; test.after(() => made.forEach(d => rmSync(d, { recursive: true, force: true })));

const bad = 'export const add = (a, b) => a - b;\n', good = 'export const add = (a, b) => a + b;\n';
const T = (a, b, c) => `import test from 'node:test';\nimport assert from 'node:assert/strict';\nimport { add } from '../add.js';\ntest('t', () => assert.equal(add(${a}, ${b}), ${c}));\n`;
const orig = { 'package.json': '{"type":"module"}', 'add.js': bad, 'test/a.test.js': T(2, 0, 2) };
const judge = async (after, before = orig) => {
  const dir = make(), command = detectTests(before);
  const root = make(before), baseline = await runTests(command, { root, tmp: dir + '/t' });
  return prove({ before, after, baseline, command, dir, source: root });
};
test('proof verdicts', { concurrency: true }, async t => {
  const cases = {
    'a real fix with a test that catches it': ['proven', { ...orig, 'add.js': good, 'test/b.test.js': T(1, 2, 3) }],
    'a fix without a test': ['unproven', { ...orig, 'add.js': good }],
    'a test that never failed': ['unproven', { ...orig, 'add.js': good, 'test/b.test.js': T(5, 0, 5) }],
    'a wrong fix': ['failed', { ...orig, 'add.js': 'export const add = (a, b) => a * b;\n', 'test/b.test.js': T(1, 2, 3) }],
    'only a test': ['failed', { ...orig, 'test/b.test.js': T(5, 0, 5) }],
    'passing by editing an old test': ['unproven', { ...orig, 'add.js': 'export const add = () => 3;\n', 'test/a.test.js': T(1, 2, 3) }],
  };
  await Promise.all(Object.entries(cases).map(([n, [want, after]]) => t.test(n, async () => { const r = await judge(after); assert.equal(r.verdict, want, r.reason); if (/old test/.test(n)) assert.equal(r.flags.length, 1); })));
});
test('already failing tests count as the proof', async () => { const before = { ...orig, 'test/b.test.js': T(1, 2, 3) }; assert.equal((await judge({ ...before, 'add.js': good }, before)).verdict, 'proven'); });
test('python projects', async () => {
  const py = { 'm.py': 'def f(x):\n    return x\n', 'tests/__init__.py': '', 'tests/test_m.py': 'import unittest\nfrom m import f\nclass A(unittest.TestCase):\n    def test_a(self):\n        self.assertEqual(f(0), 0)\n' };
  assert.equal((await judge({ ...py, 'm.py': 'def f(x):\n    return x*2\n', 'tests/test_n.py': py['tests/test_m.py'].replace('f(0), 0', 'f(2), 4') }, py)).verdict, 'proven');
});
test('reads test output', () => {
  const p = (code, output) => { const { ok, total, failed } = parse({ code, output }); return [ok, total, failed]; };
  assert.deepEqual(p(1, 'ℹ tests 5\nℹ fail 2'), [false, 5, 2]);
  assert.deepEqual(p(0, 'Ran 0 tests in 0s\n\nOK'), [false, 0, 0]);
  assert.deepEqual(p(1, '1 failed, 3 passed in 0.1s'), [false, 4, 1]);
});
test('snapshots skip secrets and links', async () => {
  const d = make({ 'a.js': '1', '.env': 'KEY=1', 'k.pem': 'x', 'node_modules/x/i.js': '1' }); symlinkSync('/etc/hosts', d + '/hosts');
  assert.deepEqual(Object.keys(await snapshot(d)), ['a.js']);
  assert.throws(() => safePath(d, 'hosts')); assert.throws(() => safePath(d, '../x')); assert.throws(() => safePath(d, 'a/../../x')); assert.throws(() => safePath(d, '.env'));
});
test('apply and undo, and refuse when the file moved on', async () => {
  const d = make({ 'a.txt': 'one', 'gone.txt': 'bye' }), before = await snapshot(d), list = changes(before, { 'a.txt': 'two', 'n/b.txt': 'new' });
  await apply(d, list); assert.deepEqual(await snapshot(d), { 'a.txt': 'two', 'n/b.txt': 'new' });
  await apply(d, list, { reverse: true }); assert.deepEqual(await snapshot(d), before);
  writeFileSync(d + '/a.txt', 'mine'); await assert.rejects(apply(d, list), /edited since/);
  assert.equal(readFileSync(d + '/a.txt', 'utf8'), 'mine'); assert.equal(readFileSync(d + '/gone.txt', 'utf8'), 'bye');
});
test('will not take a whole home folder', () => { for (const p of ['/', '~', '~/Library/Mail', '/Users', 'relative']) assert.throws(() => checkProject(p)); });
test('edits tolerate indentation but not ambiguity', () => {
  assert.equal(replaceOnce('a\n  if (x)\n    y();\n', 'if (x)\n  y();', 'if (z)\n  y();'), 'a\n  if (z)\n    y();\n');
  assert.equal(replaceOnce('a $1 b', 'a', '$&'), '$& $1 b');
  assert.throws(() => replaceOnce('x\nx\n', 'x', 'y'), /2 times/);
});
test('search finds the function by keyword', async () => {
  const pad = '// filler line\n'.repeat(8), idx = await index({ 'a.js': `function parseDate(s) { return 1 }\n${pad}\nfunction renderMenu() { return 2 }\n${pad}`, 'b.js': 'const z = 1' });
  assert.match((await idx.find('menu rendering'))[0].text, /renderMenu/); assert.ok(chunk('a.py', 'def a():\n' + ' x\n'.repeat(9) + 'def b():\n  y').length === 2);
});
test('reads files out of a one-reply answer', () => {
  assert.deepEqual(readFiles('Sure.\nFILE: a/b.py\n```python\nx = 1\n```\n\n**FILE: `c.js`**\n```\nlet y;\n```\nDone.'), [['a/b.py', 'x = 1\n'], ['c.js', 'let y;\n']]);
  assert.deepEqual(readFiles('no files here'), []);
});
