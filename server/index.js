// The local web server. It listens on this Mac only and has no dependencies.
import http from 'node:http';
import { promises as fs, readFileSync, existsSync, mkdirSync } from 'node:fs';
import { execFile } from 'node:child_process';
import { randomBytes } from 'node:crypto';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { agent } from './agent.js';
import { models } from './ollama.js';
import { apply, checkProject, snapshot } from './workspace.js';
import { detectTests } from './proof.js';
import { tasks, TASKS } from '../bench/score.js';

const HERE = path.dirname(fileURLToPath(import.meta.url)), WEB = path.join(HERE, '../web');
const DATA = process.env.PATCHWORK_DATA || path.join(HERE, '../data'), RUNS = path.join(DATA, 'runs'), DEMOS = path.join(DATA, 'demos');
const PORT = +process.env.PORT || 7705, ORIGIN = `http://127.0.0.1:${PORT}`;
mkdirSync(RUNS, { recursive: true });
const fail = (m, status = 400) => { throw Object.assign(new Error(m), { user: true, status }); };

// ---- Runs: one JSON file each. Only one works at a time, the rest wait in line.
const runs = new Map(), streams = new Map(), queue = []; let active = null;
for (const f of await fs.readdir(RUNS)) if (f.endsWith('.json')) try {
  const r = JSON.parse(readFileSync(path.join(RUNS, f), 'utf8'));
  if (['queued', 'running'].includes(r.status)) { r.status = 'stopped'; r.error = 'Patchwork was closed during this run.'; }
  runs.set(r.id, r);
} catch { console.error('Skipped an unreadable run:', f); }
const save = async r => { const f = path.join(RUNS, r.id + '.json'); await fs.writeFile(f + '.tmp', JSON.stringify(r)); await fs.rename(f + '.tmp', f); };
const brief = r => ({ id: r.id, task: r.task, project: r.project, status: r.status, verdict: r.result?.verdict || null, applied: r.applied, at: r.at, seconds: r.result?.stats?.seconds });
const send = (r, e) => { for (const res of streams.get(r.id) || []) res.write(`data: ${JSON.stringify(e)}\n\n`); };
const record = (r, e) => { if (e.type !== 'delta') { e.t = Date.now(); const last = r.events.at(-1); ['changes', 'stats'].includes(e.type) && last?.type === e.type ? r.events[r.events.length - 1] = e : r.events.push(e); } send(r, e); };

async function work() {
  if (active || !queue.length) return;
  const r = queue.shift(), stop = new AbortController(); active = { id: r.id, stop };
  const dir = path.join(RUNS, r.id);
  r.status = 'running'; r.started = Date.now(); record(r, { type: 'status', status: r.status });
  try {
    await fs.mkdir(dir, { recursive: true });
    const embedModel = (await models())?.find(m => m.embed)?.name;
    r.result = await agent({ source: r.path, dir, task: r.task, model: r.model, command: r.command, think: r.think, embedModel, signal: stop.signal, emit: e => record(r, e) });
    r.status = 'done';
  } catch (e) {
    r.status = stop.signal.aborted ? 'stopped' : 'error'; r.error = stop.signal.aborted ? 'You stopped this run.' : e.message;
    if (!e.user && !stop.signal.aborted) console.error(e);
  }
  await fs.rm(dir, { recursive: true, force: true }).catch(() => { });
  await save(r).catch(e => console.error('Could not save the run:', e.message));
  record(r, { type: 'end' }); active = null; work();
}

const api = {
  'GET /api/state': async () => {
    const m = await models();
    return { ollama: !!m, models: (m || []).filter(x => !x.embed).sort((a, b) => b.size - a.size).map(x => ({ name: x.name, gb: +(x.size / 1e9).toFixed(1), heavy: x.size > os.totalmem() * 0.75 })), search: (m || []).some(x => x.embed), runs: [...runs.values()].sort((a, b) => b.at - a.at).map(brief), demos: (await tasks()).map(({ id, title, lang, kind, request }) => ({ id, title, lang, kind, request })) };
  },
  'GET /api/bench': async () => ({ tasks: (await tasks()).map(({ id, title, lang, kind }) => ({ id, title, lang, kind })), results: JSON.parse(await fs.readFile(path.join(TASKS, '../results.json'), 'utf8').catch(() => '[]')).map(({ changes, ...r }) => r) }),
  'POST /api/pick': () => new Promise(ok => execFile('/usr/bin/osascript', ['-e', 'tell me to activate', '-e', 'POSIX path of (choose folder with prompt "Choose a project folder for Patchwork")'], { timeout: 120_000 }, (e, out) => ok({ path: e ? null : out.trim().replace(/\/$/, '') }))),
  'POST /api/inspect': async b => { const p = checkProject(b.path), f = await snapshot(p); return { path: p, name: path.basename(p), files: Object.keys(f).length, command: detectTests(f) }; },
  'POST /api/runs': async b => {
    const task = String(b.task || '').trim(); if (!task) fail('Describe what you want done.'); if (task.length > 8000) fail('That request is too long. Keep it under 8,000 characters.');
    const have = await models(); if (!have) fail('Ollama is not running. Open it, then try again.');
    if (!have.some(m => m.name === b.model && !m.embed)) fail('Pick a model.');
    let where, project;
    if (b.demo) { // each demo run gets a fresh copy, so Apply is safe to try
      const t = (await tasks()).find(x => x.id === b.demo) || fail('No such demo.');
      where = path.join(DEMOS, `${t.id}-${randomBytes(3).toString('hex')}`); await fs.cp(t.repo, where, { recursive: true }); project = t.id; where = checkProject(where);
    } else { where = checkProject(b.path); project = path.basename(where); }
    const r = { id: Date.now().toString(36) + randomBytes(3).toString('hex'), at: Date.now(), task, project, path: where, demo: b.demo || null, model: b.model, think: !!b.think, command: String(b.command || '').trim().slice(0, 300), status: 'queued', applied: false, events: [], result: null };
    runs.set(r.id, r); queue.push(r); await save(r); work(); return { id: r.id };
  },
};
const one = {
  'GET': r => r,
  'POST stop': async r => { const i = queue.indexOf(r); if (i >= 0) { queue.splice(i, 1); r.status = 'stopped'; r.error = 'You stopped this run.'; await save(r); record(r, { type: 'end' }); } else if (active?.id === r.id) active.stop.abort(); return {}; },
  'POST apply': r => move(r, false),
  'POST undo': r => move(r, true),
  'POST delete': async r => { if (['queued', 'running'].includes(r.status)) fail('Stop this run first.'); runs.delete(r.id); await fs.rm(path.join(RUNS, r.id + '.json'), { force: true }); return {}; },
};
const moving = new Set();
async function move(r, reverse) {
  if (!r.result?.changes.length) fail('There is nothing to apply.');
  if (r.applied !== reverse || moving.has(r.id)) fail(reverse ? 'This is not applied.' : 'This is already applied.');
  moving.add(r.id);
  try { await apply(r.path, r.result.changes, { reverse }); r.applied = !reverse; await save(r); } finally { moving.delete(r.id); }
  return { applied: r.applied };
}

const TYPES = { '.html': 'text/html', '.css': 'text/css', '.js': 'text/javascript', '.svg': 'image/svg+xml' };
const server = http.createServer(async (req, res) => {
  const json = (o, status = 200) => { res.writeHead(status, { 'content-type': 'application/json', 'cache-control': 'no-store' }); res.end(JSON.stringify(o)); };
  try {
    // Other websites open in your browser must not be able to drive this.
    if (![`127.0.0.1:${PORT}`, `localhost:${PORT}`].includes(req.headers.host)) return json({ error: 'Not allowed.' }, 403);
    if (req.method !== 'GET' && (![ORIGIN, `http://localhost:${PORT}`].includes(req.headers.origin) || req.headers['content-type'] !== 'application/json')) return json({ error: 'Not allowed.' }, 403);
    const url = new URL(req.url, ORIGIN), key = `${req.method} ${url.pathname}`;
    let body = {};
    if (req.method === 'POST') { let s = ''; for await (const c of req) if ((s += c).length > 100_000) return json({ error: 'Too large.' }, 413); try { body = JSON.parse(s || '{}'); } catch { fail('Bad request.'); } }
    if (api[key]) return json(await api[key](body));
    const m = url.pathname.match(/^\/api\/runs\/([a-z0-9]+)(?:\/(\w+))?$/);
    if (m) {
      const r = runs.get(m[1]); if (!r) return json({ error: 'That run no longer exists.' }, 404);
      if (req.method === 'GET' && m[2] === 'live') {
        res.writeHead(200, { 'content-type': 'text/event-stream', 'cache-control': 'no-store' });
        const set = streams.get(r.id) || new Set(); streams.set(r.id, set.add(res));
        res.write(`data: ${JSON.stringify({ type: 'sync', run: r })}\n\n`);
        const beat = setInterval(() => res.write(':\n\n'), 20_000);
        res.on('close', () => { clearInterval(beat); set.delete(res); if (!set.size) streams.delete(r.id); }); return;
      }
      const f = one[req.method + (m[2] ? ' ' + m[2] : '')]; if (f) return json(await f(r));
    }
    if (req.method !== 'GET' || url.pathname.startsWith('/api/')) return json({ error: 'Not found.' }, 404);
    const file = path.join(WEB, url.pathname === '/' ? 'index.html' : path.normalize(decodeURIComponent(url.pathname)));
    if (!file.startsWith(WEB + path.sep) || !existsSync(file)) return json({ error: 'Not found.' }, 404);
    res.writeHead(200, { 'content-type': (TYPES[path.extname(file)] || 'application/octet-stream') + '; charset=utf-8', 'cache-control': 'no-cache', 'content-security-policy': "default-src 'self'; frame-ancestors 'none'; base-uri 'none'", 'x-content-type-options': 'nosniff' });
    res.end(await fs.readFile(file));
  } catch (e) { if (!e.user) console.error(e); if (!res.headersSent) json({ error: e.user ? e.message : 'Something went wrong. See the Patchwork window for details.' }, e.status || (e.user ? 400 : 500)); }
});
server.on('error', e => { console.error(e.code === 'EADDRINUSE' ? `Patchwork seems to be open already: ${ORIGIN}` : e.message); process.exit(1); });
server.listen(PORT, '127.0.0.1', () => console.log(`Patchwork is ready: ${ORIGIN}\nKeep this window open. Press Control-C to quit.`));
