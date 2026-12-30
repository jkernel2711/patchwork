// Finds the code that matters for a job. Two rankings, keyword (BM25) and meaning (embeddings),
// are merged with reciprocal rank fusion. If the embedding model is missing, keywords carry on alone.
import { embed } from './ollama.js';
import { hash } from './workspace.js';

const CODE = /\.([cm]?[jt]sx?|py|java|go|rs|rb|php|c|h|cc|cpp|hpp|cs|swift|kt|sql|sh|html|css|json|ya?ml|toml|md|txt)$/i;
const STOP = new Set('the a an is are to of and or in on it this that with for when if not be as but i my should does do at by from'.split(' '));
export const words = s => (s.replace(/([a-z0-9])([A-Z])/g, '$1 $2').toLowerCase().match(/[a-z]+|\d+/g) || []).filter(w => w.length > 1 && !STOP.has(w)).map(w => w.length > 4 ? w.replace(/(ing|ed|es|s)$/, '') : w);

/** Splits at top-level definitions so a chunk is usually one function or class. */
export function chunk(file, text) {
  const lines = text.split('\n'), out = []; let start = 0;
  const push = end => { const body = lines.slice(start, end).join('\n'); if (body.trim()) out.push({ path: file, start: start + 1, end, text: body }); start = end; };
  lines.forEach((l, i) => {
    const size = i - start;
    if (size >= 60 || (size >= 6 && /^(export |async |def |class |function |const \w+ = (async )?(\(|function)|func |fn |pub |@|public |## )/.test(l))) push(i);
  });
  push(lines.length);
  return out;
}

const cache = new Map();
export async function index(files, embedModel, signal) {
  const chunks = Object.entries(files).filter(([p, t]) => CODE.test(p) && !/lock\.(json|yaml)$|-lock\.json$|\.min\./.test(p) && t.length < 200_000).flatMap(([p, t]) => chunk(p, t));
  const df = new Map(); let total = 0;
  for (const c of chunks) {
    c.tf = new Map(); const w = words(c.path + ' ' + c.text); c.len = w.length; total += c.len;
    for (const x of w) c.tf.set(x, (c.tf.get(x) || 0) + 1);
    for (const x of c.tf.keys()) df.set(x, (df.get(x) || 0) + 1);
  }
  const avg = total / (chunks.length || 1);
  let semantic = false;
  if (embedModel && chunks.length <= 1500) try {
    for (const c of chunks) c.key = hash(c.path + c.text);
    const need = chunks.filter(c => !cache.has(c.key));
    for (let i = 0; i < need.length; i += 32) {
      const part = need.slice(i, i + 32);
      (await embed(embedModel, part.map(c => `search_document: ${c.path}\n${c.text.slice(0, 4000)}`), signal)).forEach((v, k) => cache.set(part[k].key, v));
    }
    semantic = true;
  } catch (e) { if (signal?.aborted) throw e; }

  return {
    size: chunks.length, semantic,
    async find(query, k = 6) {
      const qw = [...new Set(words(query))], N = chunks.length;
      const lexical = chunks.map(c => [c, qw.reduce((s, w) => { const f = c.tf.get(w); return f ? s + Math.log(1 + (N - df.get(w) + 0.5) / (df.get(w) + 0.5)) * f * 2.2 / (f + 1.2 * (0.25 + 0.75 * c.len / avg)) : s; }, 0)]).filter(x => x[1] > 0).sort((a, b) => b[1] - a[1]);
      const lists = [lexical];
      if (semantic) try {
        const [v] = await embed(embedModel, ['search_query: ' + query.slice(0, 4000)], signal);
        lists.push(chunks.map(c => [c, cache.get(c.key).reduce((s, x, i) => s + x * v[i], 0)]).sort((a, b) => b[1] - a[1]));
      } catch { /* keywords only */ }
      const score = new Map();
      for (const l of lists) l.slice(0, 40).forEach(([c], r) => score.set(c, (score.get(c) || 0) + 1 / (60 + r)));
      return [...score].sort((a, b) => b[1] - a[1]).slice(0, k).map(([c]) => ({ path: c.path, start: c.start, end: c.end, text: c.text }));
    },
  };
}
