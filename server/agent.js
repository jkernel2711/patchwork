// The agent loop. The model chooses what to read and change; the harness runs the checks,
// and `finish` is refused until the proof holds or the limits run out.
import { promises as fs } from 'node:fs';
import path from 'node:path';
import { run } from './sandbox.js';
import { snapshot, materialize, safePath, changes } from './workspace.js';
import { detectTests, isTest, prove, runTests, trim } from './proof.js';
import { index } from './search.js';
import { chat } from './ollama.js';

export const LIMITS = { steps: 36, minutes: 12, rejections: 4, ctx: 24576, reply: 6000 };

const fn = (name, description, properties = {}, required = Object.keys(properties)) => ({ type: 'function', function: { name, description, parameters: { type: 'object', properties, required } } });
const str = description => ({ type: 'string', description }), int = description => ({ type: 'integer', description });
const TOOLS = [
  fn('search_code', 'Search the project by keywords or by meaning.', { query: str('What to look for') }),
  fn('read_file', 'Read a file with line numbers.', { path: str('File path'), start: int('First line, optional'), end: int('Last line, optional') }, ['path']),
  fn('edit_file', 'Replace one exact piece of an existing file. Copy old_text exactly, without line numbers.', { path: str('File path'), old_text: str('Existing text, must match once'), new_text: str('Replacement') }),
  fn('write_file', 'Create a file, or replace a whole file.', { path: str('File path'), content: str('Complete content') }),
  fn('run_tests', 'Run the project test suite.'),
  fn('run_command', 'Run a shell command in the project, for example a small script that reproduces the problem. No internet.', { command: str('Command') }),
  fn('finish', 'Call when the work is done. It is checked automatically.', { summary: str('Two or three plain sentences: the cause, and what you changed') }),
];

const SYSTEM = command => `You are Patchwork, a careful software engineer. You fix problems in a small project by calling tools.

Work in this order:
1. Find the cause. Read the relevant code before changing it.
2. Add a NEW test file that shows the problem. It must fail on the original code. Copy the style and imports of the existing tests.
3. Change the source code so it is correct. Keep the change small and handle the general case, not only the example in the request.
4. Call run_tests. If something fails, read the output and fix the cause.
5. Call finish.

Rules:
- Do not edit or delete existing tests. They describe behaviour that must keep working.
- Do not special-case test inputs, and do not add dependencies.
- After you finish, the harness runs your new test on the original code, where it must fail, and on your code, where it must pass.
- The test command is: ${command || '(none found; use node --test or python3 -m unittest)'}
- Act by calling tools. Keep any text to a sentence or two.`;

const number = (text, start = 1) => text.split('\n').map((l, i) => `${start + i}\t${l}`).join('\n');

/** Exact match first, then a match that ignores trailing spaces and overall indentation. */
export function replaceOnce(text, old, next) {
  if (!old) throw new Error('old_text is empty. Use write_file to create a file.');
  const n = text.split(old).length - 1;
  if (n === 1) return text.replace(old, () => next);
  if (n > 1) throw new Error(`old_text occurs ${n} times. Include more surrounding lines so it is unique.`);
  const T = text.split('\n'), O = old.replace(/^\n+|\n+$/g, '').split('\n').map(l => l.replace(/^\d+\t/, '')), hits = [];
  for (let i = 0; i + O.length <= T.length; i++) if (O.every((l, k) => T[i + k].trim() === l.trim())) hits.push(i);
  if (hits.length !== 1) throw new Error(hits.length ? 'old_text matches several places. Include more lines.' : 'old_text was not found. Read the file again and copy the text exactly.');
  const lead = s => s.match(/^\s*/)[0], first = O.findIndex(l => l.trim()), shift = lead(T[hits[0] + first]).length - lead(O[first]).length;
  const fixed = next.replace(/^\n+|\n+$/g, '').split('\n').map(l => l.replace(/^\d+\t/, '')).map(l => !l.trim() ? '' : shift > 0 ? lead(T[hits[0] + first]).slice(0, shift) + l : l.slice(Math.min(-shift, lead(l).length)));
  return [...T.slice(0, hits[0]), ...fixed, ...T.slice(hits[0] + O.length)].join('\n');
}

export async function prepare({ source, dir, command, embedModel, signal, emit }) {
  const before = await snapshot(source);
  if (!Object.keys(before).length) throw Object.assign(new Error('That folder has no text files to work on.'), { user: true });
  const root = path.join(dir, 'work'), tmp = path.join(dir, 'tmp');
  const readOnly = await materialize(root, before, source);
  command ||= detectTests(before);
  emit({ type: 'phase', name: 'Reading the project' });
  const [idx, baseline] = await Promise.all([index(before, embedModel, signal), command ? runTests(command, { root, tmp, readOnly, signal }) : null]);
  emit({ type: 'baseline', files: Object.keys(before).length, chunks: idx.size, semantic: idx.semantic, command, result: baseline });
  return { before, root, tmp, readOnly, command, idx, baseline };
}

export async function agent({ source, dir, task, model, command, embedModel, think = false, limits = {}, signal, emit }) {
  const L = { ...LIMITS, ...limits }, started = Date.now(), stats = { steps: 0, tokens: 0, prompt: 0, rejections: 0 };
  const p = await prepare({ source, dir, command, embedModel, signal, emit });
  const box = { root: p.root, tmp: p.tmp, readOnly: p.readOnly, signal };
  const testCommand = () => p.command || detectTests(Object.fromEntries(Object.entries(current).map(([k, v]) => [k, v])));
  let current = p.before;

  const hits = await p.idx.find(task, 5), names = Object.keys(p.before);
  emit({ type: 'found', hits: hits.map(({ path, start, end }) => ({ path, start, end })) });
  const messages = [
    { role: 'system', content: SYSTEM(p.command) },
    { role: 'user', content: `Request:\n${task}\n\nFiles:\n${names.slice(0, 150).join('\n')}${names.length > 150 ? `\n… and ${names.length - 150} more` : ''}\n\nTests before any change: ${p.baseline ? (p.baseline.ok ? 'all pass, so they do not catch this problem' : p.baseline.none ? 'none ran' : 'some FAIL\n' + trim(p.baseline.output, 2500)) : 'none found'}\n\nCode that may be relevant:\n${hits.map(h => `--- ${h.path} (lines ${h.start}-${h.end})\n${trim(h.text, 2500)}`).join('\n\n')}` },
  ];

  const checkSyntax = async rel => {
    const c = /\.[cm]?js$/.test(rel) ? `node --check "$F"` : rel.endsWith('.py') ? `python3 -c 'import ast,sys;ast.parse(open(sys.argv[1]).read(),sys.argv[1])' "$F"` : null;
    if (!c) return '';
    const r = await run(`F='${rel.replace(/'/g, `'\\''`)}'; ${c}`, { ...box, timeout: 10_000 });
    return r.code ? `\nWarning, this file now has a syntax error:\n${trim(r.output, 1200)}` : '';
  };
  let proof = null, best = null;
  const verify = async () => {
    current = await snapshot(p.root);
    emit({ type: 'phase', name: 'Checking the proof' });
    proof = await prove({ before: p.before, after: current, baseline: p.baseline, command: testCommand(), dir, source, signal });
    emit({ type: 'proof', proof });
    const rank = { failed: 0, unproven: 1, proven: 2 }[proof.verdict];
    if (!best || rank >= best.rank) best = { rank, proof, files: current };
    return proof;
  };

  const act = async (name, a) => {
    switch (name) {
      case 'search_code': {
        const r = await p.idx.find(String(a.query || ''), 5);
        return r.map(h => `--- ${h.path} (lines ${h.start}-${h.end})\n${trim(h.text, 1500)}`).join('\n\n') || 'Nothing found.';
      }
      case 'read_file': {
        const { abs, rel } = safePath(p.root, a.path);
        const t = await fs.readFile(abs, 'utf8').catch(() => { throw new Error(`${rel} does not exist.`); });
        const all = t.split('\n'), s = Math.max(1, a.start | 0), e = Math.min(all.length, (a.end | 0) || s + 399);
        return trim(number(all.slice(s - 1, e).join('\n'), s), 14000) + (e < all.length ? `\n(${all.length - e} more lines)` : '');
      }
      case 'edit_file': case 'write_file': {
        const { abs, rel } = safePath(p.root, a.path);
        if (isTest(rel) && rel in p.before) throw new Error(`${rel} is an existing test and must stay as it is. Put new tests in a new file.`);
        let next = String(a.content ?? '');
        if (name === 'edit_file') next = replaceOnce(await fs.readFile(abs, 'utf8').catch(() => { throw new Error(`${rel} does not exist. Use write_file.`); }), String(a.old_text ?? ''), String(a.new_text ?? ''));
        await fs.mkdir(path.dirname(abs), { recursive: true }); await fs.writeFile(abs, next);
        current = await snapshot(p.root); emit({ type: 'changes', changes: changes(p.before, current) });
        return `Saved ${rel}.` + await checkSyntax(rel);
      }
      case 'run_tests': {
        current = await snapshot(p.root);
        const c = testCommand(); if (!c) return 'There are no tests yet. Create a test file first.';
        const r = await runTests(c, box);
        const coded = changes(p.before, current).some(c => !isTest(c.path));
        return `${r.ok ? (coded ? 'All tests pass. If every part of the request is covered by your new test, call finish now.' : 'All tests pass, but no source code has changed yet. Your new test must fail on the original code.') : r.none ? 'No tests ran. Check the file name and location of your test.' : 'Tests FAIL.'}\n${trim(r.output, r.ok ? 600 : 5000)}`;
      }
      case 'run_command': {
        const r = await run(String(a.command || ''), box);
        current = await snapshot(p.root); emit({ type: 'changes', changes: changes(p.before, current) });
        return `Exit code ${r.code}\n${trim(r.output, 4000)}`;
      }
      default: throw new Error(`There is no tool called ${name}.`);
    }
  };

  // Old tool output is the first thing to go when the conversation nears the context limit.
  const fit = () => {
    const size = () => messages.reduce((s, m) => s + (m.content?.length || 0) + JSON.stringify(m.tool_calls || '').length, 0) / 3.2;
    for (let i = 2; i < messages.length - 6 && size() > L.ctx - L.reply - 1500; i++) {
      const m = messages[i];
      if (m.role === 'tool' && m.content.length > 300) m.content = m.content.slice(0, 150) + '\n(older output removed; read it again if needed)';
      for (const c of m.tool_calls || []) for (const k of ['content', 'old_text', 'new_text']) if (c.function.arguments?.[k]?.length > 300) c.function.arguments[k] = '(removed to save space; the file has it)';
    }
  };

  let summary = '', stopped = '', idle = 0, garbled = 0; const seen = new Map();
  emit({ type: 'phase', name: 'Working' });
  while (!stopped) {
    if (stats.steps >= L.steps) { stopped = `Stopped at the limit of ${L.steps} steps.`; break; }
    if (Date.now() - started > L.minutes * 60_000) { stopped = `Stopped at the limit of ${L.minutes} minutes.`; break; }
    stats.steps++; fit();
    let r;
    try { r = await chat({ model, messages, tools: TOOLS, think, signal, options: { num_ctx: L.ctx, num_predict: L.reply, temperature: 0.2 + 0.15 * stats.rejections }, onDelta: d => emit({ type: 'delta', ...d }) }); }
    catch (e) { // local models sometimes write a tool call that Ollama cannot read; ask again instead of giving up
      if (signal?.aborted || !/expected|pars|tool call|unmarshal|invalid character|syntax|unexpected/i.test(e.message)) throw e;
      if (++garbled > 4) { stopped = 'The model kept sending tool calls that could not be read.'; break; }
      emit({ type: 'retry', reason: e.message });
      if (garbled === 1) continue; // often fixed by simply sampling again
      messages.push({ role: 'user', content: 'Your last tool call was malformed and was not run. Send one valid tool call.' }); continue;
    }
    garbled = 0;
    stats.tokens += r.tokens; stats.prompt += r.prompt;
    emit({ type: 'stats', ...stats, seconds: Math.round((Date.now() - started) / 1000) });
    messages.push({ role: 'assistant', content: r.text, ...(r.calls.length ? { tool_calls: r.calls } : {}) });
    if (r.text.trim() || r.thinking.trim()) emit({ type: 'say', text: r.text.trim(), thinking: r.thinking.trim() });
    if (!r.calls.length) {
      if (++idle > 3) { stopped = 'The model stopped using its tools.'; break; }
      messages.push({ role: 'user', content: r.cut ? 'That reply was too long and got cut off. Take one smaller step with a tool.' : 'Continue by calling a tool. Call finish if the work is complete.' });
      continue;
    }
    idle = 0;
    for (const c of r.calls) {
      const name = c.function.name, a = c.function.arguments || {};
      let out, ok = true;
      if (name === 'finish') {
        summary = String(a.summary || ''); emit({ type: 'tool', name, args: a, ok, output: '' });
        const v = await verify();
        if (v.verdict === 'proven') { stopped = 'done'; break; }
        if (++stats.rejections >= L.rejections) { stopped = `Could not prove a fix in ${L.rejections} tries.`; break; }
        const detail = v.reason.startsWith('Tests fail') ? '\n' + trim(v.green.output, 4000) : v.guard && !v.guard.ok ? '\n' + trim(v.guard.output, 3000) : '';
        out = `Not accepted. ${v.reason}${detail}\nFix this, then call finish again.`; emit({ type: 'rejected', reason: v.reason });
      } else {
        const key = name + JSON.stringify(a) + (['run_tests', 'run_command', 'read_file'].includes(name) ? changes(p.before, current).map(x => x.after).join() : '');
        seen.set(key, (seen.get(key) || 0) + 1);
        const t = Date.now();
        try { out = await act(name, a); } catch (e) { if (signal?.aborted) throw e; ok = false; out = 'Error: ' + e.message; }
        if (seen.get(key) >= 3) out += '\nYou have done exactly this several times. Try a different approach.';
        emit({ type: 'tool', name, args: a, ok, output: trim(out, 5000), ms: Date.now() - t });
      }
      messages.push({ role: 'tool', tool_name: name, tool_call_id: c.id, content: out });
    }
    signal?.throwIfAborted();
  }
  if (stopped !== 'done') { const now = await snapshot(p.root); if (changes(best?.files || p.before, now).length) await verify(); }
  const final = best || { proof: { verdict: 'failed', reason: 'No code was changed.', flags: [], baseline: p.baseline }, files: p.before };
  return { ...final.proof, summary, stopped: stopped === 'done' ? '' : stopped, changes: changes(p.before, final.files), command: testCommand(), stats: { ...stats, seconds: Math.round((Date.now() - started) / 1000) } };
}

/** Finds "FILE: path" followed by a fenced block. Forgiving about bold, backticks and headings around the path. */
export const readFiles = text => [...text.matchAll(/^[#*\s]*FILE:[*\s]*`?([^\s`*]+)`?[*\s]*\n+```[^\n]*\n([\s\S]*?)\n?```\s*$/gm)].map(m => [m[1], m[2] + '\n']);

/** The comparison for the benchmark: same model, same context, one reply, no tools and no feedback. */
export async function oneShot({ source, dir, task, model, signal, emit = () => { } }) {
  const started = Date.now(), before = await snapshot(source);
  const r = await chat({
    model, signal, options: { num_ctx: LIMITS.ctx, num_predict: LIMITS.reply, temperature: 0.2 }, onDelta: d => emit({ type: 'delta', ...d }),
    messages: [{ role: 'system', content: `You are a careful software engineer. Fix the problem, handling the general case. Reply with the complete new content of every source file you change, each in this form:\n\nFILE: path/to/file\n\`\`\`\n(complete content)\n\`\`\`` },
      { role: 'user', content: `Request:\n${task}\n\n${Object.entries(before).map(([p, t]) => `--- ${p}\n${t}`).join('\n\n')}` }],
  });
  const after = { ...before };
  for (const [p, content] of readFiles(r.text)) try { after[safePath(source, p).rel] = content; } catch { /* not a usable path */ }
  return { changes: changes(before, after), stats: { steps: 1, tokens: r.tokens, seconds: Math.round((Date.now() - started) / 1000) } };
}
