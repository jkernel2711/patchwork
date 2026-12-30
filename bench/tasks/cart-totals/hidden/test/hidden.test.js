import test from 'node:test';
import assert from 'node:assert/strict';
import { summarize } from '../src/cart.js';
const s = (p, o) => summarize([{ price: p, qty: 1 }], o);
test('tax after percent coupon', () => { const r = s(10000, { taxRate: 10, coupon: { type: 'percent', value: 20 } }); assert.equal(r.tax, 800); assert.equal(r.total, 8800); });
test('tax after fixed coupon', () => assert.equal(s(10000, { taxRate: 10, coupon: { type: 'fixed', value: 5000 } }).total, 5500));
test('never negative', () => { const r = s(1000, { taxRate: 10, coupon: { type: 'fixed', value: 5000 } }); assert.equal(r.total, 0); assert.equal(Math.abs(r.tax), 0); });
