import test from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import http from 'node:http';
import { mkdtempSync, mkdirSync, rmSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url)), base = path.join(here, '../data/test'); mkdirSync(base, { recursive: true });
const PORT = 7791, data = mkdtempSync(base + '/srv-');
const srv = spawn(process.execPath, [path.join(here, '../server/index.js')], { env: { ...process.env, PORT, PATCHWORK_DATA: data } });
await new Promise((ok, no) => { srv.stdout.once('data', ok); srv.once('exit', () => no(new Error('server did not start'))); });
test.after(() => { srv.kill(); rmSync(data, { recursive: true, force: true }); });
const req = (method, url, { headers = {}, body } = {}) => new Promise((ok, no) => { const r = http.request({ host: '127.0.0.1', port: PORT, method, path: url, headers }, res => { let s = ''; res.on('data', d => s += d).on('end', () => ok({ status: res.statusCode, body: s, headers: res.headers })); }); r.on('error', no); r.end(body); });
const mine = { origin: `http://127.0.0.1:${PORT}`, 'content-type': 'application/json' };

test('serves the page and the demo list', async () => {
  const r = await req('GET', '/'); assert.equal(r.status, 200); assert.match(r.headers['content-security-policy'], /default-src 'self'/);
  assert.equal(JSON.parse((await req('GET', '/api/state')).body).demos.length, 12);
});
test('other websites cannot use it', async () => {
  assert.equal((await req('GET', '/api/state', { headers: { host: 'evil.example' } })).status, 403);
  assert.equal((await req('POST', '/api/runs', { headers: { ...mine, origin: 'https://evil.example' }, body: '{}' })).status, 403);
  assert.equal((await req('POST', '/api/runs', { headers: { origin: mine.origin, 'content-type': 'text/plain' }, body: '{}' })).status, 403);
});
test('does not serve files outside the web folder', async () => { for (const u of ['/../package.json', '/%2e%2e/package.json', '/..%2fpackage.json']) assert.equal((await req('GET', u)).status, 404); });
test('explains bad input', async () => {
  const r = await req('POST', '/api/runs', { headers: mine, body: '{"task":""}' }); assert.equal(r.status, 400); assert.match(r.body, /Describe/);
  assert.equal((await req('POST', '/api/inspect', { headers: mine, body: '{"path":"/"}' })).status, 400);
  assert.equal((await req('POST', '/api/inspect', { headers: mine, body: 'nope' })).status, 400);
});
