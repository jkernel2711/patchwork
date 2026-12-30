// Line diff by longest common subsequence, after trimming the matching start and end.
export function diff(before, after) {
  const a = before === null ? [] : before.replace(/\n$/, '').split('\n'), b = after === null ? [] : after.replace(/\n$/, '').split('\n');
  let s = 0, e = 0;
  while (s < a.length && s < b.length && a[s] === b[s]) s++;
  while (e < a.length - s && e < b.length - s && a[a.length - 1 - e] === b[b.length - 1 - e]) e++;
  const A = a.slice(s, a.length - e), B = b.slice(s, b.length - e), out = a.slice(0, s).map((t, i) => ({ k: ' ', t, n: i + 1 }));
  let i = 0, j = 0;
  if (A.length * B.length <= 4e6) {
    const L = Array.from({ length: A.length + 1 }, () => new Uint32Array(B.length + 1));
    for (let x = A.length - 1; x >= 0; x--) for (let y = B.length - 1; y >= 0; y--) L[x][y] = A[x] === B[y] ? L[x + 1][y + 1] + 1 : Math.max(L[x + 1][y], L[x][y + 1]);
    while (i < A.length && j < B.length) {
      if (A[i] === B[j]) { out.push({ k: ' ', t: A[i], n: s + j + 1 }); i++; j++; }
      else if (L[i + 1][j] >= L[i][j + 1]) out.push({ k: '-', t: A[i], n: s + ++i });
      else out.push({ k: '+', t: B[j], n: s + ++j });
    }
  }
  while (i < A.length) out.push({ k: '-', t: A[i], n: s + ++i });
  while (j < B.length) out.push({ k: '+', t: B[j], n: s + ++j });
  for (let x = b.length - e; x < b.length; x++) out.push({ k: ' ', t: b[x], n: x + 1 });
  return out;
}
/** Keeps three lines around each change and marks what was left out. */
export function fold(lines, around = 3) {
  const keep = new Set(); lines.forEach((l, i) => { if (l.k !== ' ') for (let x = i - around; x <= i + around; x++) keep.add(x); });
  const out = []; let hidden = 0;
  lines.forEach((l, i) => { if (keep.has(i)) { if (hidden) out.push({ k: 'gap', t: `${hidden} unchanged line${hidden > 1 ? 's' : ''}` }); hidden = 0; out.push(l); } else hidden++; });
  if (hidden) out.push({ k: 'gap', t: `${hidden} unchanged line${hidden > 1 ? 's' : ''}` });
  return out;
}
