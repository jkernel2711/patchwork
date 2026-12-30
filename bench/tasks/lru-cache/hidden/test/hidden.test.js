import test from 'node:test';
import assert from 'node:assert/strict';
import { Cache } from '../src/cache.js';
test('read refreshes', () => { const c = new Cache(2); c.set('a', 1).set('b', 2); c.get('a'); c.set('c', 3); assert.ok(c.has('a')); assert.ok(!c.has('b')); });
test('update keeps others and refreshes', () => { const c = new Cache(2); c.set('a', 1).set('b', 2).set('a', 9); assert.equal(c.size, 2); assert.ok(c.has('b')); c.set('c', 3); assert.equal(c.get('a'), 9); assert.ok(!c.has('b')); });
test('undefined and falsy values', () => { const c = new Cache(2); c.set('a', 0).set('b', undefined); assert.equal(c.get('a'), 0); c.get('b'); assert.equal(c.misses, 0); c.get('a'); c.set('c', 1); assert.ok(!c.has('b')); });
