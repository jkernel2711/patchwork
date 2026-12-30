import test from 'node:test';
import assert from 'node:assert/strict';
import { Bus } from '../src/bus.js';

test('on and off', () => {
  const bus = new Bus(); let n = 0;
  const stop = bus.on('x', v => { n += v; });
  bus.emit('x', 2); stop(); bus.emit('x', 2);
  assert.equal(n, 2);
});

test('once fires a single time', () => {
  const bus = new Bus(); let n = 0;
  bus.once('x', () => n++);
  bus.emit('x'); bus.emit('x');
  assert.equal(n, 1);
});
