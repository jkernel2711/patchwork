import { match, split } from './match.js';

// '0' for a fixed part and '1' for a parameter, so fixed parts sort first from the left.
const rank = pattern => split(pattern).map(p => p.startsWith(':') ? '1' : '0').join('');

export class Router {
  routes = [];

  add(pattern, handler) {
    this.routes.push({ pattern, handler });
    return this;
  }

  resolve(path) {
    let best = null;
    for (const r of this.routes) {
      const params = match(r.pattern, path);
      if (params && (!best || rank(r.pattern) < best.rank)) best = { handler: r.handler, params, rank: rank(r.pattern) };
    }
    return best && { handler: best.handler, params: best.params };
  }
}
