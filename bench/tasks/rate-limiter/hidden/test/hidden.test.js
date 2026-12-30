import test from 'node:test';
import assert from 'node:assert/strict';
import { RateLimiter } from '../src/limiter.js';
test('retrying does not extend the block', () => { let t = 0; const l = new RateLimiter({ max: 1, windowMs: 1000, now: () => t }); l.check('a'); for (t = 100; t < 1000; t += 100) assert.equal(l.check('a').allowed, false); t = 1000; assert.equal(l.check('a').allowed, true); });
test('wait time', () => { let t = 0; const l = new RateLimiter({ max: 2, windowMs: 1000, now: () => t }); l.check('a'); t = 300; l.check('a'); t = 400; const r = l.check('a'); assert.equal(r.retryAfter, 600); assert.equal(r.remaining, 0); t = 1000; assert.deepEqual(l.check('a'), { allowed: true, remaining: 0, retryAfter: 0 }); t = 1100; assert.equal(l.check('a').retryAfter, 200); });
