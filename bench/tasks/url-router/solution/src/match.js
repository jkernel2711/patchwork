export const split = path => path.split('?')[0].split('/').filter(Boolean);

const decode = s => { try { return decodeURIComponent(s); } catch { return s; } };

export function match(pattern, path) {
  const a = split(pattern), b = split(path);
  if (a.length !== b.length) return null;
  const params = {};
  for (let i = 0; i < a.length; i++) {
    if (a[i].startsWith(':')) params[a[i].slice(1)] = decode(b[i]);
    else if (a[i] !== b[i]) return null;
  }
  return params;
}
