// The model never decides whether it succeeded. This file does, by running the tests itself.
//
//   original code + new tests  -> must FAIL   (the test really catches the problem)
//   patched code  + new tests  -> must PASS   (the patch really fixes it)
//   patched code  + old tests  -> must PASS   (only needed if existing tests were edited)
import path from 'node:path';
import { rmSync } from 'node:fs';
import { run } from './sandbox.js';
import { materialize, changes } from './workspace.js';

export const isTest = p => /(^|\/)(tests?|__tests__|spec)\//i.test(p) || /(^|\/)(test_[^/]+\.py|[^/]+_test\.py|[^/]+\.(test|spec)\.[cm]?[jt]sx?)$/i.test(p);
const isTestConfig = p => /(^|\/)(conftest\.py|pytest\.ini|tox\.ini|setup\.cfg|(jest|vitest)\.config\.[^/]+)$/.test(p);

export function detectTests(files) {
  const names = Object.keys(files);
  try {
    const t = JSON.parse(files['package.json'] || '{}').scripts?.test;
    if (t && !/no test specified/.test(t)) return 'npm test --silent';
  } catch { /* fall through */ }
  const py = names.filter(n => n.endsWith('.py')).length, js = names.filter(n => /\.[cm]?js$/.test(n)).length;
  if (py > js) return names.some(isTestConfig) || names.some(n => n.endsWith('.py') && isTest(n) && /^\s*(import|from) pytest/m.test(files[n])) ? 'python3 -m pytest -q' : `python3 -m unittest discover ${names.some(n => n.startsWith('tests/')) ? '-s tests -t .' : ''}`.trim();
  return js ? 'node --test' : '';
}

/** Reads counts out of node:test, unittest, pytest, jest, vitest and mocha output. */
export function parse({ code, output, timedOut, ms }) {
  let total = null, failed = null, m;
  const num = re => { const x = output.match(re); return x ? +x[1] : null; };
  if ((m = num(/^(?:ℹ|#) tests (\d+)/m)) !== null) { total = m; failed = (num(/^(?:ℹ|#) fail (\d+)/m) || 0) + (num(/^(?:ℹ|#) cancelled (\d+)/m) || 0); }
  else if ((m = num(/^Ran (\d+) tests?/m)) !== null) { total = m; failed = (num(/failures=(\d+)/) || 0) + (num(/errors=(\d+)/) || 0); }
  else {
    const line = output.match(/^.*\b\d+ (?:passed|failed)\b.*$/gm)?.pop();
    if (line) { failed = +(line.match(/(\d+) failed/)?.[1] || 0); total = +(line.match(/(\d+) passed/)?.[1] || 0) + failed; }
    else if ((m = num(/(\d+) passing/)) !== null) { failed = num(/(\d+) failing/) || 0; total = m + failed; }
  }
  const none = total === 0 || (total === null && /no tests? (ran|found)/i.test(output));
  return { ok: code === 0 && !none, none, total, failed, timedOut, ms, output: trim(output) };
}

export function trim(s, n = 6000) {
  s = s.replace(/\x1b\[[0-9;]*m/g, '');
  return s.length <= n ? s : s.slice(0, n * 0.6) + '\n… (middle cut) …\n' + s.slice(-n * 0.4);
}

export async function runTests(command, box) { return parse(await run(command, { timeout: 60_000, ...box })); }

/** Runs a set of files as a throwaway project. */
async function trial(name, files, { dir, source, command, signal }) {
  const root = path.join(dir, name), tmp = path.join(dir, 'tmp-' + name);
  rmSync(root, { recursive: true, force: true });
  const readOnly = await materialize(root, files, source);
  try { return await runTests(command, { root, tmp, readOnly, signal }); }
  finally { rmSync(root, { recursive: true, force: true }); rmSync(tmp, { recursive: true, force: true }); }
}

export async function prove({ before, after, baseline, command, dir, source, signal }) {
  const diff = changes(before, after), tests = diff.filter(c => isTest(c.path)), code = diff.filter(c => !isTest(c.path));
  const script = f => { try { return JSON.stringify(JSON.parse(f['package.json']).scripts); } catch { return ''; } };
  const flags = [];
  for (const t of tests) if (t.before !== null) flags.push(t.after === null ? `Deleted an existing test file: ${t.path}` : `Edited an existing test file: ${t.path}`);
  for (const c of code) if (isTestConfig(c.path)) flags.push(`Changed test settings: ${c.path}`);
  if (script(before) !== script(after)) flags.push('Changed the scripts in package.json');

  const o = { dir, source, command, signal };
  const withTests = { ...before }; for (const t of tests) t.after === null ? delete withTests[t.path] : withTests[t.path] = t.after;
  const old = tests.some(t => t.before !== null) ? { ...after } : null;
  if (old) for (const t of tests) if (t.before !== null) old[t.path] = t.before;
  const [green, red, guard] = await Promise.all([
    trial('green', after, o),
    code.length && tests.length ? trial('red', withTests, o) : null,
    old ? trial('guard', old, o) : null,
  ]);
  const caught = red ? !red.ok : !!baseline && !baseline.ok && !baseline.none;
  let verdict, reason;
  if (!code.length) { verdict = 'failed'; reason = 'No code was changed.'; }
  else if (green.none) { verdict = 'unproven'; reason = 'The project has no tests that ran, so nothing checks this change.'; }
  else if (!green.ok) { verdict = 'failed'; reason = 'Tests fail with this change.'; }
  else if (guard && !guard.ok && baseline?.ok) { verdict = 'unproven'; reason = 'It passes only because existing tests were edited.'; }
  else if (!caught) { verdict = 'unproven'; reason = tests.length ? 'The new test also passes on the original code, so it does not catch the problem.' : 'No test was added that fails on the original code.'; }
  else { verdict = 'proven'; reason = red ? 'The tests fail on the original code and pass with this change.' : 'Tests that were failing before now pass.'; }
  return { verdict, reason, flags, baseline, red, green, guard };
}
