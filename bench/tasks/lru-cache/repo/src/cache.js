export class Cache {
  constructor(limit) {
    if (!(limit > 0)) throw new RangeError('limit must be positive');
    this.limit = limit;
    this.map = new Map();
    this.hits = 0;
    this.misses = 0;
  }

  get(key) {
    if (!this.map.has(key)) { this.misses++; return undefined; }
    this.hits++;
    return this.map.get(key);
  }

  set(key, value) {
    if (this.map.size >= this.limit) {
      const oldest = this.map.keys().next().value;
      this.map.delete(oldest);
    }
    this.map.set(key, value);
    return this;
  }

  has(key) { return this.map.has(key); }
  get size() { return this.map.size; }
}
