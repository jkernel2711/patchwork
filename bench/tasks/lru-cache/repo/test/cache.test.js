import test from 'node:test';
import assert from 'node:assert/strict';
import { Cache } from '../src/cache.js';

test('stores and limits', () => {
  const c = new Cache(2);
  c.set('a', 1).set('b', 2).set('c', 3);
  assert.equal(c.size, 2);
  assert.equal(c.get('a'), undefined);
  assert.equal(c.get('c'), 3);
});
