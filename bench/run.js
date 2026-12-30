// npm run bench -- [--model NAME] [--mode agent|oneshot|both] [--only id,id] [--runs 1]
// Scores with hidden tests. Results are added to bench/results.json as each task finishes.
import { promises as fs } from 'node:fs';
import path from 'node:path';
import { parseArgs } from 'node:util';
import { tasks, score, TASKS } from './score.js';
import { agent, oneShot } from '../server/agent.js';
import { models } from '../server/ollama.js';
import { snapshot } from '../server/workspace.js';

const { values: v } = parseArgs({ options: { model: { type: 'string' }, mode: { type: 'string', default: 'both' }, only: { type: 'string' }, runs: { type: 'string', default: '1' }, think: { type: 'boolean', default: false }, dry: { type: 'boolean', default: false }, verbose: { type: 'boolean', default: false } } });
const have = await models(); if (!have) { console.error('Ollama is not running.'); process.exit(1); }
const embedModel = have.find(m => m.embed)?.name, chosen = (v.model || 'gemma4:26b-nvfp4').split(',');
for (const m of chosen) if (!have.some(x => x.name === m)) { console.error(`Ollama does not have ${m}. Choose one with --model.`); process.exit(1); }
const FILE = path.join(TASKS, '../results.json'), only = v.only?.split(',');
const list = (await tasks()).filter(t => !only || only.includes(t.id));

for (const model of chosen) for (const mode of v.mode === 'both' ? ['oneshot', 'agent'] : [v.mode]) for (let run = 1; run <= +v.runs; run++) for (const t of list) {
  const dir = path.join(TASKS, '../../data/bench', `${t.id}-${process.pid}`); await fs.rm(dir, { recursive: true, force: true }); await fs.mkdir(dir, { recursive: true });
  const row = { task: t.id, model, mode, think: v.think, run, at: new Date().toISOString() };
  const emit = e => { if (v.verbose && e.type !== 'delta' && e.type !== 'stats') console.log('   ', JSON.stringify(e).slice(0, 700)); };
  try {
    const r = await (mode === 'agent' ? agent : oneShot)({ source: t.repo, dir, task: t.request, model, embedModel, think: v.think, emit });
    const files = await snapshot(t.repo); for (const c of r.changes) c.after === null ? delete files[c.path] : files[c.path] = c.after;
    const s = await score(t.id, files, dir);
    Object.assign(row, { solved: s.ok, verdict: r.verdict || null, reason: r.reason || '', stopped: r.stopped || '', hidden: { total: s.total, failed: s.failed }, ...r.stats, changes: r.changes });
  } catch (e) { Object.assign(row, { solved: false, error: e.message }); }
  await fs.rm(dir, { recursive: true, force: true });
  console.log(`${row.solved ? 'SOLVED' : 'missed'}  ${mode.padEnd(8)} ${t.id.padEnd(18)} ${model}  ${row.verdict || ''}  ${row.steps ?? 0} steps  ${row.seconds ?? 0}s ${row.error || row.stopped || ''}`);
  if (!v.dry) {
    const all = JSON.parse(await fs.readFile(FILE, 'utf8').catch(() => '[]')).filter(x => !(x.task === row.task && x.model === model && x.mode === mode && x.run === run && x.think === row.think));
    await fs.writeFile(FILE, JSON.stringify([...all, row], null, 1));
  }
}
