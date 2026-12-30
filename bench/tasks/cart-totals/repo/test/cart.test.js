import test from 'node:test';
import assert from 'node:assert/strict';
import { summarize } from '../src/cart.js';

test('adds items and tax', () => {
  const s = summarize([{ price: 1000, qty: 2 }, { price: 500, qty: 1 }], { taxRate: 10 });
  assert.equal(s.subtotal, 2500);
  assert.equal(s.tax, 250);
  assert.equal(s.total, 2750);
});

test('fixed coupon without tax', () => {
  assert.equal(summarize([{ price: 1000, qty: 1 }], { coupon: { type: 'fixed', value: 300 } }).total, 700);
});
