import test from 'node:test';
import assert from 'node:assert/strict';
import { Bus } from '../src/bus.js';
test('next listener runs', () => { const b = new Bus(), log = []; b.once('x', () => log.push(1)); b.on('x', () => log.push(2)); b.once('x', () => log.push(3)); b.on('x', () => log.push(4)); b.emit('x'); assert.deepEqual(log, [1, 2, 3, 4]); b.emit('x'); assert.deepEqual(log, [1, 2, 3, 4, 2, 4]); });
test('off removes once', () => { const b = new Bus(); let n = 0; const f = () => n++; b.once('x', f); b.off('x', f); b.emit('x'); assert.equal(n, 0); });
test('off with a stranger removes nobody', () => { const b = new Bus(); let n = 0; b.on('x', () => n++); b.off('x', () => {}); b.emit('x'); assert.equal(n, 1); });
test('unsubscribe from once', () => { const b = new Bus(); let n = 0; b.once('x', () => n++)(); b.emit('x'); assert.equal(n, 0); });
