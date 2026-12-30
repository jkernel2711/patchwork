import test from 'node:test';
import assert from 'node:assert/strict';
import { Router } from '../src/router.js';
test('fixed wins in either order', () => { for (const o of [['/users/:id', '/users/new'], ['/users/new', '/users/:id']]) { const r = new Router(); o.forEach(p => r.add(p, p)); assert.equal(r.resolve('/users/new').handler, '/users/new'); assert.equal(r.resolve('/users/3').handler, '/users/:id'); } });
test('decodes', () => assert.equal(new Router().add('/u/:n', 1).resolve('/u/Ada%20L').params.n, 'Ada L'));
