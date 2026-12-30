// A run never touches the real project. It works on a copy, and changes are found by comparing
// the copy with the original afterwards, so nothing depends on the model reporting what it did.
import { promises as fs, existsSync, lstatSync, realpathSync, symlinkSync } from 'node:fs';
import { createHash } from 'node:crypto';
import os from 'node:os';
import path from 'node:path';

const SKIP = new Set(['.git', 'node_modules', '.venv', 'venv', '__pycache__', '.pytest_cache', '.DS_Store', 'dist', 'build', 'coverage', '.next', 'target', '.idea', '.vscode']);
const SECRET = /^(\.env(\..+)?|.*\.(pem|key|p12)|id_(rsa|ed25519).*|\.npmrc|\.netrc|credentials.*\.json)$/i;
const LIMIT = { files: 3000, file: 1_000_000 };
const fail = m => { throw Object.assign(new Error(m), { user: true }); };
export const hash = s => createHash('sha256').update(s).digest('hex').slice(0, 16);

/** Every readable text file as { path: content }. Links are never followed. */
export async function snapshot(root) {
  const files = {}; let count = 0;
  const walk = async (dir, rel) => {
    for (const e of (await fs.readdir(dir, { withFileTypes: true })).sort((a, b) => a.name < b.name ? -1 : 1)) {
      if (SKIP.has(e.name) || SECRET.test(e.name)) continue;
      const abs = path.join(dir, e.name), r = rel ? rel + '/' + e.name : e.name;
      if (e.isDirectory()) await walk(abs, r);
      else if (e.isFile()) {
        if (++count > LIMIT.files) fail(`That folder has more than ${LIMIT.files} files. Pick a smaller project folder.`);
        if ((await fs.stat(abs)).size > LIMIT.file) continue;
        const b = await fs.readFile(abs);
        if (!b.includes(0) && b.equals(Buffer.from(b.toString('utf8')))) files[r] = b.toString('utf8');
      }
    }
  };
  await walk(root, '');
  return files;
}

export function checkProject(p) {
  p = String(p || '').trim().replace(/^~(?=\/|$)/, os.homedir());
  if (!path.isAbsolute(p)) fail('Give the full path of a project folder.');
  if (!existsSync(p) || !lstatSync(realpathSync(p)).isDirectory()) fail('That folder does not exist.');
  p = realpathSync(p);
  if (os.homedir().startsWith(p) || p.split('/').length < 4 || p.startsWith(os.homedir() + '/Library') || p.startsWith(os.homedir() + '/.')) fail('Pick one project folder, not a whole home or system folder.');
  return p;
}

export async function materialize(dir, files, source) {
  await fs.mkdir(dir, { recursive: true });
  for (const [p, content] of Object.entries(files)) {
    const f = path.join(dir, p); await fs.mkdir(path.dirname(f), { recursive: true }); await fs.writeFile(f, content);
  }
  // Installed packages are linked, and the sandbox can only read them.
  const readOnly = [];
  for (const d of ['node_modules', '.venv', 'venv']) {
    const from = source && path.join(source, d);
    if (from && existsSync(from)) { const real = realpathSync(from); symlinkSync(real, path.join(dir, d)); readOnly.push(real); }
  }
  return readOnly;
}

/** Turns a path from the model into a safe one inside `root`, refusing links that lead out. */
export function safePath(root, p) {
  const rel = path.normalize(String(p ?? '').trim().replace(/^(\.?\/)+/, ''));
  if (!rel || rel === '.' || rel.startsWith('..')) throw new Error('Use a path inside the project.');
  if (rel.split('/').some(s => SKIP.has(s) || SECRET.test(s))) throw new Error(`${rel} is off limits.`);
  let cur = root;
  for (const part of rel.split('/')) {
    cur = path.join(cur, part);
    let st; try { st = lstatSync(cur); } catch { break; }
    if (st.isSymbolicLink()) throw new Error(`${rel} goes through a link, which is not allowed.`);
  }
  return { rel, abs: path.join(root, rel) };
}

export function changes(before, after) {
  return [...new Set([...Object.keys(before), ...Object.keys(after)])].sort()
    .filter(p => before[p] !== after[p])
    .map(p => ({ path: p, before: before[p] ?? null, after: after[p] ?? null }));
}

/** Writes or reverses changes in the real project. Checks every file first, so it is all or nothing. */
export async function apply(root, list, { reverse = false } = {}) {
  const plan = list.map(c => ({ ...safePath(root, c.path), expect: reverse ? c.after : c.before, next: reverse ? c.before : c.after }));
  const read = f => fs.readFile(f, 'utf8').catch(e => { if (e.code === 'ENOENT') return null; throw e; });
  const clash = [];
  for (const c of plan) if (await read(c.abs) !== c.expect) clash.push(c.rel);
  if (clash.length) fail(`Nothing was changed. ${clash.join(', ')} ${clash.length > 1 ? 'have' : 'has'} been edited since this run.`);
  const done = [];
  try {
    for (const c of plan) {
      done.push(c);
      if (c.next === null) await fs.rm(c.abs);
      else { await fs.mkdir(path.dirname(c.abs), { recursive: true }); await fs.writeFile(c.abs, c.next); }
    }
  } catch (e) {
    for (const c of done) c.expect === null ? await fs.rm(c.abs, { force: true }) : await fs.writeFile(c.abs, c.expect);
    throw e;
  }
}
