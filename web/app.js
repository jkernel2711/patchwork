import { diff, fold } from './diff.js';

const $ = s => document.querySelector(s), main = $('#main');
/** Builds an element. Text is always set as text, so code from a project can never run here. */
function h(tag, props = {}, ...kids) {
  const [name, ...cls] = tag.split('.'), el = document.createElement(name || 'div'); if (cls.length) el.className = cls.join(' ');
  for (const [k, v] of Object.entries(props)) if (v !== undefined && v !== null && v !== false) k.startsWith('on') ? el.addEventListener(k.slice(2), v) : k === 'style' ? el.style.cssText = v : k in el && typeof v !== 'string' ? el[k] = v : el.setAttribute(k, v);
  el.append(...kids.flat(9).filter(k => k !== null && k !== undefined && k !== false)); return el;
}
const call = async (url, body) => {
  const r = await fetch(url, body ? { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) } : {}).catch(() => { throw new Error('Patchwork is not running. Open OPEN.command again.'); });
  const j = await r.json(); if (!r.ok) throw new Error(j.error); return j;
};
let toastTimer; const toast = m => { const t = $('#toast'); t.textContent = m; t.hidden = false; clearTimeout(toastTimer); toastTimer = setTimeout(() => t.hidden = true, 6000); };
const attempt = f => async (...a) => { try { await f(...a); } catch (e) { toast(e.message); } };
const time = s => s >= 60 ? `${Math.floor(s / 60)} min ${s % 60} s` : `${s} s`;
const tests = r => !r ? 'Not run' : r.timedOut ? 'Timed out' : r.none ? 'No tests' : r.total === null ? (r.ok ? 'Pass' : 'Fail') : r.ok ? `${r.total} pass` : r.failed ? `${r.failed} of ${r.total} fail` : 'Fail';
const VERDICT = { proven: 'Proven', unproven: 'Not proven', failed: 'Not fixed' };
const label = r => r.applied ? 'Applied' : r.verdict ? VERDICT[r.verdict] : { queued: 'Waiting', running: 'Working', stopped: 'Stopped', error: 'Error' }[r.status] || r.status;

let state = null, source = null, cleanup = () => { };
async function refresh() {
  state = await call('/api/state');
  const H = $('#health'); H.className = 'health' + (state.ollama ? '' : ' bad'); H.textContent = state.ollama ? 'Runs on this Mac only' : 'Ollama is not running. Open it to start a job.';
  const cur = location.hash.split('/')[2];
  $('#runs').replaceChildren(...state.runs.length ? state.runs.map(r => h('a.job', { href: '#/run/' + r.id, 'aria-current': r.id === cur && 'page' }, h('b', {}, r.task), h('span', {}, r.project + ' · ', h('span.' + (r.verdict || 'none'), {}, label(r))))) : [h('p', {}, 'Your jobs will show up here.')]);
}

// ---- New job
const draft = { task: '', path: '', command: '', demo: null };
function home() {
  const best = localStorage.model && state.models.some(m => m.name === localStorage.model) ? localStorage.model : (state.models.find(m => !m.heavy) || state.models[0])?.name;
  const task = h('textarea', { id: 'task', 'aria-label': 'What should be fixed or added?', placeholder: 'What should be fixed or added? For example: the score resets when I pause the game.', oninput: () => draft.task = task.value });
  const where = h('input', { id: 'path', placeholder: '/Users/you/projects/my-app', spellcheck: 'false', onchange: () => { draft.path = where.value; draft.demo = null; paint(); look(); } }), note = h('small');
  const command = h('input', { id: 'command', placeholder: 'Found automatically', spellcheck: 'false', oninput: () => draft.command = command.value });
  const model = h('select', { id: 'model', onchange: () => localStorage.model = model.value }, state.models.map(m => h('option', { value: m.name, selected: m.name === best }, `${m.name} (${m.gb} GB)`)));
  const think = h('input', { type: 'checkbox', checked: localStorage.think === '1', onchange: () => localStorage.think = think.checked ? '1' : '' });
  const look = attempt(async () => {
    note.textContent = ''; command.placeholder = 'Found automatically'; if (!draft.path) return;
    try { const i = await call('/api/inspect', { path: draft.path }); if (draft.path !== where.value) return; note.textContent = `${i.files} files. Patchwork works on a copy.`; command.placeholder = i.command || 'No tests found. Patchwork will add some.'; }
    catch (e) { note.textContent = e.message; }
  });
  const cards = state.demos.map(d => h('button.demo', { type: 'button', onclick: () => { Object.assign(draft, { demo: d.id, task: d.request, path: '', command: '' }); paint(); scrollTo({ top: 0, behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' }); go.focus({ preventScroll: true }); } }, h('b', {}, d.title), h('span', {}, `${d.lang} ${d.kind}`)));
  const paint = () => { task.value = draft.task; where.value = draft.demo ? '' : draft.path; where.placeholder = draft.demo ? `Demo project: ${draft.demo}` : '/Users/you/projects/my-app'; command.value = draft.command; if (draft.demo) note.textContent = 'A fresh copy of the demo is used each time.'; cards.forEach((c, i) => c.setAttribute('aria-pressed', state.demos[i].id === draft.demo)); };
  const go = h('button.btn.main', { type: 'submit' }, 'Start job');
  main.replaceChildren(h('div.narrow', {},
    h('h1', {}, 'Describe the problem. Get a fix that has been proven to work.'),
    h('p.soft', { style: 'margin-top:12px' }, 'Patchwork writes a test that fails on your code, fixes the code, then runs both versions to check. Nothing in your project changes until you apply it.'),
    h('form.composer', { onsubmit: attempt(async e => { e.preventDefault(); go.disabled = true; try { const { id } = await call('/api/runs', { ...draft, model: model.value, think: think.checked }); Object.assign(draft, { task: '', demo: null, command: '' }); location.hash = '#/run/' + id; } finally { go.disabled = false; } }) },
      task,
      h('div.fields', {},
        h('div.field', {}, h('label', { for: 'path' }, 'Project folder'), h('div.with', {}, where, h('button.btn', { type: 'button', onclick: attempt(async () => { const r = await call('/api/pick', {}); if (r.path) { draft.path = r.path; draft.demo = null; paint(); look(); } }) }, 'Browse')), note),
        h('div.field', {}, h('label', { for: 'command' }, 'Test command'), command),
        h('div.field', {}, h('label', { for: 'model' }, 'Local model'), model, h('small', {}, state.search ? '' : 'Add nomic-embed-text in Ollama for better code search.'))),
      h('div.go', {}, h('label', {}, think, 'Think longer before each step'), go)),
    h('h2', {}, 'Or try a broken demo project'), h('div.demos', {}, cards)));
  paint(); if (draft.path) look();
}

// ---- One run
const toolText = e => { const a = e.args || {}; const c = t => h('code', {}, String(t ?? '')); return { search_code: ['Searched for ', c(a.query)], read_file: ['Read ', c(a.path)], edit_file: [e.ok ? 'Edited ' : 'Could not edit ', c(a.path)], write_file: [e.ok ? 'Wrote ' : 'Could not write ', c(a.path)], run_tests: [/^All tests pass/.test(e.output) ? 'Ran the tests: all pass' : 'Ran the tests: not passing'], run_command: ['Ran ', c(a.command)], finish: ['Says it is finished'] }[e.name] || [e.name]; };
function step(e) {
  const box = (sum, body, cls = '') => h('li' + cls, {}, body ? h('details', {}, h('summary', {}, sum), h('pre', {}, body)) : sum);
  switch (e.type) {
    case 'phase': return h('li.phase', {}, e.name);
    case 'baseline': return box([`${e.files} files. Tests before any change: ${tests(e.result).toLowerCase()}`], e.result?.output);
    case 'found': return box([`Found ${e.hits.length} places to look`], e.hits.map(x => `${x.path}:${x.start}-${x.end}`).join('\n'));
    case 'say': return e.text ? h('li', {}, e.text) : box('Thought it through', e.thinking);
    case 'tool': { const a = e.args || {}, body = e.name === 'edit_file' ? `- ${String(a.old_text).replaceAll('\n', '\n- ')}\n+ ${String(a.new_text).replaceAll('\n', '\n+ ')}\n\n${e.output}` : e.name === 'write_file' ? `${a.content}\n\n${e.output}` : e.name === 'finish' ? a.summary : e.output; return box(toolText(e), body, !e.ok ? '.bad' : e.name === 'run_tests' ? (/^All tests pass/.test(e.output) ? '.good' : '.bad') : ''); }
    case 'retry': return box('Garbled reply from the model, asked again', e.reason);
    case 'rejected': return h('li.bad', {}, 'Sent back: ' + e.reason);
    case 'proof': return e.proof.verdict === 'proven' ? h('li.good', {}, 'Proof holds') : null;
  }
  return null;
}
function proofView(p, summary) {
  const cell = (r, what, good) => h('div.patch' + (r ? (good ? '.pass' : '.fail') : ''), {}, h('span', {}, what), h('b', {}, tests(r)));
  const caught = p.red || (p.baseline && !p.baseline.ok && !p.baseline.none ? p.baseline : null);
  return h('div.proof', {}, h('div.verdict.' + p.verdict, {}, h('h2', {}, VERDICT[p.verdict]), h('p', {}, p.reason)),
    h('div.quilt', {}, cell(p.baseline, 'Before: your tests, your code', p.baseline?.ok), h('div.stitch'), cell(caught, 'New tests on your old code (should fail)', caught && !caught.ok), h('div.stitch'), cell(p.green, 'All tests on the fixed code', p.green?.ok)),
    p.flags?.length ? h('ul.flags', {}, p.flags.map(f => h('li', {}, f))) : null, summary ? h('p.summary', {}, summary.split(/`([^`\n]+)`/).map((t, i) => i % 2 ? h('code.mono', {}, t) : t)) : null);
}
const isTest = p => /(^|\/)(tests?|__tests__|spec)\//i.test(p) || /(test_[^/]+\.py|\.(test|spec)\.[cm]?[jt]sx?)$/i.test(p);
function fileView(c) {
  const d = diff(c.before, c.after), n = k => d.filter(l => l.k === k).length;
  return h('details.file', { open: true }, h('summary', {}, c.path, h('span.tag', {}, c.before === null ? (isTest(c.path) ? 'new test' : 'new') : c.after === null ? 'deleted' : ''), h('span.n', {}, h('span.plus', {}, '+' + n('+')), ' ', h('span.minus', {}, '−' + n('-')))),
    h('div.diff', {}, h('table', {}, h('tbody', {}, fold(d).map(l => l.k === 'gap' ? h('tr.gap', {}, h('td'), h('td', {}, l.t)) : h('tr' + (l.k === '+' ? '.add' : l.k === '-' ? '.del' : ''), {}, h('td', {}, String(l.n)), h('td', {}, (l.k === ' ' ? '  ' : l.k + ' ') + l.t)))))));
}
const sortFiles = l => [...l].sort((a, b) => isTest(a.path) - isTest(b.path));
const prText = r => `## ${r.task.split('\n')[0].slice(0, 100)}\n\n${r.result.summary}\n\n**Check:** ${r.result.reason}\n\n| Run | Result |\n|---|---|\n| Original code | ${tests(r.result.baseline)} |\n| Original code + new tests | ${tests(r.result.red)} |\n| Fixed code | ${tests(r.result.green)} |\n\nFiles: ${r.result.changes.map(c => '`' + c.path + '`').join(', ')}\n\nWritten with Patchwork using ${r.model}, running locally.`;

function runPage(id) {
  let run, list, live, right, top, proof, buffer = '', stats, timer;
  const header = () => {
    const busy = ['queued', 'running'].includes(run.status), res = run.result, act = (name, text, cls = '') => h('button.btn' + cls, { onclick: attempt(async ev => { ev.target.disabled = true; try { const r = await call(`/api/runs/${id}/${name}`, {}); if (name === 'delete') { location.hash = '#/'; return; } if ('applied' in r) { run.applied = r.applied; toast(r.applied ? 'Applied to your project.' : 'Your project is back to how it was.'); } header(); refresh(); } finally { ev.target.disabled = false; } }) }, text);
    const secs = busy && run.started ? Math.round((Date.now() - run.started) / 1000) : (res?.stats || stats)?.seconds, s = res?.stats || stats;
    top.replaceChildren(h('div', {}, h('h1' + (run.task.length > 90 ? '.long' : ''), {}, run.task), h('p.meta', {}, [run.status === 'done' ? null : label(run), run.demo ? 'Demo: ' + run.project : run.path, run.model, secs !== undefined && time(secs), s && `${s.steps} steps`, s && `${s.tokens.toLocaleString()} tokens`].filter(Boolean).join(' · '))),
      h('div.acts', {}, busy ? act('stop', 'Stop') : [h('button.btn.quiet', { onclick: () => { Object.assign(draft, { task: run.task, demo: run.demo, path: run.demo ? '' : run.path, command: run.command }); location.hash = '#/'; } }, 'Try again'), act('delete', 'Delete', '.quiet'),
        res?.changes.length ? h('button.btn', { onclick: attempt(async () => { await navigator.clipboard.writeText(prText(run)); toast('Pull request text copied.'); }) }, 'Copy PR text') : null, res?.changes.length ? run.applied ? act('undo', 'Undo') : act('apply', res.verdict === 'proven' ? 'Apply to project' : 'Apply anyway', res.verdict === 'proven' ? '.main' : '') : null]));
  };
  const files = l => right.replaceChildren(h('h2', {}, 'Changes'), ...(l?.length ? sortFiles(l).map(fileView) : [h('p.soft', { style: 'margin-top:12px' }, ['queued', 'running'].includes(run.status) ? 'Changes appear here as they are made.' : 'No changes were made.')]));
  const add = e => {
    if (e.type === 'delta') { buffer = (buffer + (e.text || e.thinking || '')).slice(-500); live.replaceChildren(h('div', {}, buffer)); return; }
    if (e.type === 'stats') { stats = e; buffer = ''; live.replaceChildren(); return; }
    if (e.type === 'changes') return files(e.changes);
    if (e.type === 'proof') proof.replaceChildren(proofView(e.proof));
    const s = step(e); if (s) list.append(s);
  };
  const draw = () => {
    clearInterval(timer); top = h('div.head'); proof = h('div', { 'aria-live': 'polite' }); right = h('div'); list = h('ol.trace'); live = h('div.live');
    main.replaceChildren(h('div.wrap', {}, top, proof, h('div.cols', {}, h('div', {}, h('h2', {}, 'What it did'), list, live), right)));
    files(null); run.events.forEach(add); header();
    if (run.result) { proof.replaceChildren(proofView(run.result, run.result.summary)); if (run.result.stopped) list.append(h('li.bad', {}, run.result.stopped)); files(run.result.changes); }
    if (run.error) list.append(h('li.bad', {}, run.error));
    if (['queued', 'running'].includes(run.status)) timer = setInterval(header, 1000);
  };
  source = new EventSource(`/api/runs/${id}/live`);
  source.onmessage = attempt(async m => {
    const e = JSON.parse(m.data);
    if (e.type === 'sync') { run = e.run; draw(); if (!['queued', 'running'].includes(run.status)) source.close(); }
    else if (e.type === 'status') { run.status = e.status; run.started = Date.now(); header(); refresh(); }
    else if (e.type === 'end') { source.close(); run = await call('/api/runs/' + id); if (location.hash === '#/run/' + id) draw(); refresh(); }
    else add(e);
  });
  source.onerror = () => { if (!run) { source.close(); main.replaceChildren(h('div.narrow', {}, h('h1', {}, 'That job no longer exists.'), h('p', {}, h('a', { href: '#/' }, 'Start a new one')))); } };
  cleanup = () => { clearInterval(timer); source.close(); };
}

// ---- Benchmark
async function bench() {
  const { tasks: T, results: R } = await call('/api/bench'), models = [...new Set(R.map(r => r.model))].sort(), of = (m, mode) => R.filter(r => r.model === m && r.mode === mode);
  const pct = l => l.length ? `${l.filter(r => r.solved).length} of ${l.length}` : '–', mid = l => { const s = l.map(r => r.seconds || 0).sort((a, b) => a - b); return s.length ? time(s[s.length >> 1]) : '–'; };
  const cell = l => h('td', {}, l.length ? [h('span.' + (l.every(r => r.solved) ? 'yes' : 'no'), {}, l.length > 1 ? `${l.filter(r => r.solved).length}/${l.length} solved` : l[0].solved ? 'Solved' : 'Missed'), h('small', {}, l[0].mode === 'agent' ? l.map(r => VERDICT[r.verdict] || 'Error').join(', ') : '')] : '–');
  main.replaceChildren(h('div.wrap', {}, h('h1', {}, 'How often does it really fix the problem?'),
    h('p.soft', { style: 'margin-top:12px;max-width:74ch' }, `${T.length} small projects, each with a planted bug or a missing feature. Answers are scored with hidden tests that the model never sees. “One reply” gives the same model the whole project and one chance, with no tools.`),
    !R.length ? h('section', {}, h('p', {}, 'No results yet. Run ', h('code.mono', {}, 'npm run bench'), ' in the Patchwork folder.')) : [
      h('section', {}, h('h2', {}, 'Results'), h('div.scroll', {}, h('table.score', {}, h('thead', {}, h('tr', {}, ['Model', 'One reply', 'With Patchwork', 'Correct when it says “Proven”', 'Typical time'].map(t => h('th', { scope: 'col' }, t)))), h('tbody', {}, models.map(m => { const a = of(m, 'agent'); return h('tr', {}, h('td', {}, h('b', {}, m)), h('td.big', {}, pct(of(m, 'oneshot'))), h('td.big', {}, pct(a)), h('td.big', {}, pct(a.filter(r => r.verdict === 'proven'))), h('td.big', {}, mid(a))); })))), h('p.soft', {}, 'This is a small set, so a difference of one or two tasks can be luck.')),
      h('section', {}, h('h2', {}, 'Task by task'), h('div.scroll', {}, h('table.score', {}, h('thead', {}, h('tr', {}, h('th', { scope: 'col' }, 'Task'), models.flatMap(m => [h('th', { scope: 'col' }, m, h('small', {}, 'One reply')), h('th', { scope: 'col' }, m, h('small', {}, 'With Patchwork'))]))), h('tbody', {}, T.map(t => h('tr', {}, h('td', {}, t.title, h('small', {}, `${t.lang} ${t.kind}`)), models.flatMap(m => ['oneshot', 'agent'].map(k => cell(of(m, k).filter(r => r.task === t.id))))))))))]));
}

const route = attempt(async () => {
  cleanup(); cleanup = () => { }; const [, page, id] = location.hash.split('/');
  await refresh(); document.querySelectorAll('nav a').forEach(a => a.getAttribute('href') === (location.hash || '#/') ? a.setAttribute('aria-current', 'page') : a.removeAttribute('aria-current'));
  scrollTo(0, 0); page === 'run' ? runPage(id) : page === 'benchmark' ? await bench() : home();
});
addEventListener('hashchange', route); route();
