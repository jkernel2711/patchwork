// A stand-in for Ollama that sends a garbled call, then does the job properly.
import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, mkdirSync, rmSync } from 'node:fs';
import path from 'node:path';
import { agent } from '../server/agent.js';
import { TASKS } from '../bench/score.js';

const base = path.join(TASKS, '../../data/test'); mkdirSync(base, { recursive: true });
const call = (name, args) => ({ message: { tool_calls: [{ function: { name, arguments: args } }] } });
async function play(replies) {
  const real = globalThis.fetch, dir = mkdtempSync(base + '/retry-'), events = [];
  globalThis.fetch = async () => new Response(JSON.stringify(replies.length > 1 ? replies.shift() : replies[0]) + '\n');
  try { return { r: await agent({ source: path.join(TASKS, 'calendar-merge/repo'), dir, task: 'Meetings inside others', model: 'fake', emit: e => events.push(e.type) }), events }; }
  finally { globalThis.fetch = real; rmSync(dir, { recursive: true, force: true }); }
}
const bad = { error: "expected 'call:' prefix" };
test('recovers from garbled tool calls and finishes', async () => {
  const { r, events } = await play([bad, bad,
    call('write_file', { path: 'tests/test_inside.py', content: 'import unittest\nfrom calendar_app.busy import merge\nclass T(unittest.TestCase):\n    def test_a(self):\n        self.assertEqual(merge([(0, 9), (1, 2)]), [(0, 9)])\n' }),
    call('edit_file', { path: 'calendar_app/busy.py', old_text: '(blocks[-1][0], end)', new_text: '(blocks[-1][0], max(end, blocks[-1][1]))' }),
    call('finish', { summary: 'done' })]);
  assert.equal(r.verdict, 'proven', r.reason); assert.equal(events.filter(e => e === 'retry').length, 2); assert.equal(r.changes.length, 2);
});
test('gives up cleanly when every call is garbled', async () => { const { r } = await play([bad]); assert.equal(r.verdict, 'failed'); assert.match(r.stopped, /could not be read/); });
test('a real Ollama error still ends the job', async () => { await assert.rejects(play([{ error: 'model ran out of memory' }]), /out of memory/); });
