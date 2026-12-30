import test from 'node:test';
import assert from 'node:assert/strict';
import { RateLimiter } from '../src/limiter.js';

test('blocks over the limit, per user', () => {
  const l = new RateLimiter({ max: 2, windowMs: 1000, now: () => 0 });
  assert.deepEqual(l.check('a'), { allowed: true, remaining: 1, retryAfter: 0 });
  assert.equal(l.check('a').allowed, true);
  assert.equal(l.check('a').allowed, false);
  assert.equal(l.check('b').allowed, true);
});
