// Runs a module's Python steps from node, exactly as the app's Python bench does (the same runner, the same checks),
// so a lesson can be tested without opening the app:
//
//   import { python, checkPython } from './py.mjs';
//   const n = await checkPython(track, { need: [...] });     every step and puzzle with a solution on the 'python' bench
//
// With no Python 3 on the PATH (or without a package a step needs) those steps are skipped, and it says so.
import { execFile, execFileSync } from 'node:child_process';
import fs from 'node:fs'; import os from 'node:os'; import path from 'node:path';

const here = path.dirname(new URL(import.meta.url).pathname), helpers = path.join(here, '../web/core/benches/py');
globalThis.document ??= { createElement: () => ({ style: {}, setAttribute() {}, append() {}, classList: { add() {}, toggle() {} } }), querySelector: () => null, addEventListener() {} };
globalThis.localStorage ??= { getItem: () => null, setItem() {} };
const pythons = [...new Set(['/usr/local/bin/python3', '/opt/homebrew/bin/python3', ...(process.env.PATH || '').split(':').filter(d => d && !(process.platform === 'darwin' && d === '/usr/bin')).map(d => d + '/python3')])].flatMap(p => {
  try { const w = execFileSync(p, ['-B', '-c', "import sys,importlib.util as u;print('%d.%d'%sys.version_info[:2],*[m for m in ('numpy','torch','pandas') if u.find_spec(m)])"], { stdio: ['ignore', 'pipe', 'ignore'] }).toString().trim().split(' '); return +w[0].split('.')[1] >= 9 ? [{ p, version: w[0], has: w.slice(1) }] : []; } catch (e) { return []; }
});
export const has = (...need) => pythons.some(p => need.every(n => p.has.includes(n)));
/** (args as the app's py.run) */
export function pyRun(a) {
  const need = a.need || [], py = pythons.find(p => need.every(n => p.has.includes(n)));
  if (!py) return Promise.resolve({ ok: false, missing: pythons.length ? need : ['python'], errors: 'not on this computer: ' + (pythons.length ? need : ['python']).join(', ') });
  const d = fs.mkdtempSync(path.join(os.tmpdir(), 'ww-py-'));
  for (const [n, t] of Object.entries(a.files || {})) { fs.mkdirSync(path.dirname(path.join(d, n)), { recursive: true }); fs.writeFileSync(path.join(d, n), t); }
  return new Promise(done => {
    const c = execFile(py.p, ['-B', a.main || 'main.py', ...(a.args || [])], { cwd: d, timeout: (a.seconds || 10) * 1000, maxBuffer: 5e7, env: { ...process.env, PYTHONHASHSEED: '0', PYTHONUTF8: '1', PYTHON_COLORS: '0', PYTHONPATH: '' } }, (e, stdout, stderr) => {
      fs.rmSync(d, { recursive: true, force: true });
      const clean = s => s.split(fs.realpathSync(os.tmpdir()) + '/' + path.basename(d) + '/').join('').split(d + '/').join('');
      done({ ok: !e, stdout: clean(stdout), stderr: clean(stderr), timedOut: !!(e && e.killed), version: py.version });
    });
    c.stdin.on('error', () => {}); c.stdin.end(a.stdin || '');
  });
}
const realFetch = globalThis.fetch;
globalThis.fetch = (u, o) => { const s = String(u); return s.startsWith('file:') ? Promise.resolve({ ok: true, text: async () => fs.readFileSync(new URL(s), 'utf8'), json: async () => JSON.parse(fs.readFileSync(new URL(s), 'utf8')) }) : realFetch(u, o); };
globalThis.WW_API = ({ name, args }) => name === 'py.run' ? pyRun(args) : Promise.resolve({ ok: false, errors: 'no ' + name + ' in a node test' });
const bench = await import('../web/core/benches/python.js');
export const python = bench.python;

/** runs every python step's solution through its own check, a few at a time; also says when the starting code already passes */
export async function checkPython(track, { benches = ['python'], base = {}, only = null, at = 4 } = {}) {
  const jobs = [];
  for (const l of track.lessons) (l.steps || []).forEach((s, i) => jobs.push([`${l.id} step ${i + 1}`, s, s.bench ?? l.bench]));
  for (const p of track.puzzles || []) jobs.push([`puzzle ${p.id}`, p, p.bench]);
  const todo = jobs.filter(([n, s, b]) => benches.includes(b) && s.check && s.solution !== undefined && (!only || n.startsWith(only)));
  let ok = 0, skipped = 0; const bad = [], easy = [];
  const opts = s => ({ ...base, ...(s.py || {}), files: { ...(base.files || {}), ...((s.py || {}).files || {}) }, need: [...new Set([...(base.need || []), ...((s.py || {}).need || [])])] });
  await Promise.all(Array.from({ length: at }, async () => {
    while (todo.length) {
      const [name, s] = todo.shift(), r = await python(s.solution, opts(s));
      if (r.missing) { skipped++; continue; }
      let v; try { v = await s.check(r, { code: s.solution, lesson: {}, track }); } catch (e) { v = 'the check broke: ' + e; }
      if (v === true) ok++; else bad.push(`${name}: ${v}${r.error ? ' | ' + r.error : ''}`);
      if (s.code !== undefined && s.code !== s.solution) { const r0 = await python(s.code, opts(s)); let w; try { w = await s.check(r0, { code: s.code, lesson: {}, track }); } catch (e) { w = 'x'; bad.push(`${name}: the check breaks on the starting code: ${e}`); } if (w === true) easy.push(name); }
    }
  }));
  if (skipped) console.log(`${skipped} steps skipped (Python, or a package they need, isn't on this computer)`);
  if (easy.length) console.log('the starting code already passes in: ' + easy.join(', '));
  if (bad.length) { console.error(bad.join('\n')); process.exitCode = 1; }
  return { ok, skipped, bad, easy };
}
