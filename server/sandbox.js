// Runs untrusted code (the project's, and whatever the model wrote) under macOS sandbox-exec.
// It can write only to its own workspace, cannot read your home folder, and has no network.
import { spawn } from 'node:child_process';
import { existsSync, mkdirSync, realpathSync } from 'node:fs';
import path from 'node:path';

const q = s => JSON.stringify(s);
const CLT = '/Library/Developer/CommandLineTools/usr/bin';
const PATH = ['/opt/homebrew/bin', '/usr/local/bin', ...(existsSync(CLT) ? [CLT] : []), '/usr/bin', '/bin'].join(':');
const MAX_OUTPUT = 200_000;

export function profile({ root, tmp, readOnly = [] }) {
  const open = [root, tmp, ...readOnly];
  const parents = new Set();
  for (const p of open) for (let d = path.dirname(p); d !== '/'; d = path.dirname(d)) parents.add(d);
  return `(version 1)
(allow default)
(deny network*)
(deny mach-lookup)
(deny appleevent-send)
(deny signal)
(allow signal (target same-sandbox))
(deny file-write*)
(allow file-write* (subpath ${q(root)}) (subpath ${q(tmp)}) (literal "/dev/null") (literal "/dev/zero") (literal "/dev/tty") (literal "/dev/dtracehelper"))
(deny file-read* (subpath "/Users") (subpath "/Volumes") (subpath "/private/tmp") (subpath "/private/var/folders") (subpath "/Library/Keychains"))
(allow file-read-metadata ${[...parents].map(p => `(literal ${q(p)})`).join(' ')})
(allow file-read* ${open.map(p => `(subpath ${q(p)})`).join(' ')})`;
}

/** Runs a shell command. Always resolves; look at `code` and `timedOut`. */
export function run(command, { root, tmp, readOnly = [], timeout = 30_000, signal }) {
  if (process.platform !== 'darwin' || !existsSync('/usr/bin/sandbox-exec')) throw new Error('Patchwork needs the macOS sandbox to run code safely.');
  mkdirSync(tmp, { recursive: true });
  root = realpathSync(root); tmp = realpathSync(tmp);
  const cpu = Math.ceil(timeout / 1000) * 4;
  return new Promise(resolve => {
    const started = Date.now();
    const child = spawn('/usr/bin/sandbox-exec', ['-p', profile({ root, tmp, readOnly }), '/bin/bash', '--noprofile', '--norc', '-c', `ulimit -t ${cpu}; ${command}`], {
      cwd: root, detached: true, stdio: ['ignore', 'pipe', 'pipe'],
      env: { PATH, HOME: tmp, TMPDIR: tmp + '/', LANG: 'en_US.UTF-8', NO_COLOR: '1', CI: '1', PYTHONDONTWRITEBYTECODE: '1', PYTHONUNBUFFERED: '1', npm_config_update_notifier: 'false', npm_config_cache: tmp + '/npm' },
    });
    let output = '', timedOut = false, settled = false;
    const kill = () => { try { process.kill(-child.pid, 'SIGKILL'); } catch { /* already gone */ } };
    const add = d => { output += d; if (output.length > MAX_OUTPUT * 2) output = output.slice(0, 20_000) + '\n…\n' + output.slice(-MAX_OUTPUT / 2); };
    child.stdout.setEncoding('utf8').on('data', add); child.stderr.setEncoding('utf8').on('data', add);
    const timer = setTimeout(() => { timedOut = true; kill(); }, timeout);
    signal?.addEventListener('abort', kill, { once: true });
    const done = code => {
      if (settled) return; settled = true;
      clearTimeout(timer); signal?.removeEventListener('abort', kill); kill();
      resolve({ code: timedOut ? 124 : code ?? 1, timedOut, output: output + (timedOut ? `\n(stopped after ${timeout / 1000}s)` : ''), ms: Date.now() - started });
    };
    child.on('error', e => { output += e.message; done(1); });
    child.on('exit', code => setTimeout(() => done(code), 30)); // a stray background process must not hold us open
  });
}
