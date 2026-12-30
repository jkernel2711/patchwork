import { Cache } from './cache.js';

export function memoize(fn, limit = 100) {
  const cache = new Cache(limit);
  return arg => {
    if (cache.has(arg)) return cache.get(arg);
    const value = fn(arg);
    cache.set(arg, value);
    return value;
  };
}
