import test from 'node:test';
import assert from 'node:assert/strict';
import { Router } from '../src/router.js';

test('params', () => {
  const r = new Router().add('/users/:id', 'show');
  assert.deepEqual(r.resolve('/users/7?x=1'), { handler: 'show', params: { id: '7' } });
  assert.equal(r.resolve('/nope'), null);
});
