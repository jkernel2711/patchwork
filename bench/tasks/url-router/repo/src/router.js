import { match } from './match.js';

export class Router {
  routes = [];

  add(pattern, handler) {
    this.routes.push({ pattern, handler });
    return this;
  }

  resolve(path) {
    for (const r of this.routes) {
      const params = match(r.pattern, path);
      if (params) return { handler: r.handler, params };
    }
    return null;
  }
}
