export class RateLimiter {
  constructor({ max, windowMs, now = Date.now }) {
    this.max = max;
    this.windowMs = windowMs;
    this.now = now;
    this.log = new Map();
  }

  check(user) {
    const t = this.now();
    const recent = (this.log.get(user) || []).filter(x => t - x < this.windowMs);
    recent.push(t);
    this.log.set(user, recent);
    const allowed = recent.length <= this.max;
    return { allowed, remaining: Math.max(0, this.max - recent.length), retryAfter: allowed ? 0 : this.windowMs };
  }
}
