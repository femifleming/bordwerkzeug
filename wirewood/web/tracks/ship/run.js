// What each ship bench does with your code, without drawing anything (so node can test it too).
// Every function gives back the result object a step's check() reads.
import { world, runScript, worldFrom, headId, headTree, treeOf, ancestors } from './git.js';
import './git-deep.js';                    // these two plug more commands into the little git
import './git-team.js';
import { checkWorkflow, simulate, EVENTS } from './yaml.js';
import { ciRun } from './cmake.js';
import { runFlaky } from './flaky.js';
import { sha256Subtle, RELEASES } from './sha.js';
import { parseCask, checkCask } from './cask.js';
import { checkKual, checkSaver, tablet, runAdb, kualRows } from './devices.js';

// ------------------------------------------------------------------ git

/** a step's starting world: step.pre (a script run first, quietly), then step.setup(w) for things done on github.com */
export function startWorld(step = {}) {
  const w = step.pre ? worldFrom(step.pre) : world();
  if (typeof step.setup === 'function') step.setup(w);
  return w;
}
export function runGit(code, step = {}) {
  const w = startWorld(step);
  const r = runScript(w, code);
  return { ...r, w, code };
}
// small questions the checks ask
export const G = {
  commits: w => Object.values(w.commits).filter(c => c.author === 'you'),
  onMain: w => [...ancestors(w, w.branches.main)].map(id => w.commits[id]),
  tip: (w, b = w.head) => w.branches[b] && w.commits[w.branches[b]],
  headTree, treeOf, headId, ancestors,
  merges: w => Object.values(w.commits).filter(c => c.parents.length > 1),
  repo: (w, name = 'you/glimmer') => w.github.repos[name],
  said: (r, text) => String(r.output || '').includes(text),
};

// ------------------------------------------------------------------ workflows

export function runYaml(code) {
  const c = checkWorkflow(code);
  if (!c.ok) {
    const [l, m] = c.errors[0];
    return { ok: false, error: m + (c.errors.length > 1 ? `  (and ${c.errors.length - 1} more: see the red lines)` : ''), line: l, lines: c.errors, errors: c.errors, code };
  }
  const runs = {};
  for (const [k, ev] of Object.entries(EVENTS)) runs[k] = simulate(c.doc, ev);
  const sum = k => { const s = runs[k]; return `${ev(k)}: ${s.triggered ? s.jobs.filter(j => j.ran).map(j => (j.name === j.os ? j.name : `${j.name} on ${j.os}`)).join(', ') || 'no jobs ran' : 'doesn\'t start (' + s.why + ')'}`; };
  const ev = k => EVENTS[k].label;
  return { ok: true, doc: c.doc, runs, code, output: ['✓ GitHub would accept this workflow.', sum('push'), sum('tag'), sum('pr')].join('\n') };
}
/** jobs that ran in one pretend run */
export const ran = (r, ev = 'push') => (r.runs && r.runs[ev] && r.runs[ev].triggered ? r.runs[ev].jobs.filter(j => j.ran) : []);

// ------------------------------------------------------------------ CMake + CI, and flaky tests

export function runCi(code, step = {}) {
  const res = ciRun(code, step.scenario || 'plugin');
  const first = ['macOS', 'Windows', 'Linux'].map(o => res.runs[o]).find(x => x.stage === 'configure' && x.error);
  const out = ['macOS', 'Windows', 'Linux'].map(o => { const x = res.runs[o]; return `${x.green ? '✓' : '✗'} ${o.padEnd(8)} ${x.green ? (x.outputs.join('  ') || 'ok') : x.stage + ' failed'}`; });
  return { ok: !first, error: first ? first.error : undefined, line: first ? first.line : undefined, output: out.join('\n'), code, ...res };
}
export async function runTests(code) {
  const r = await runFlaky(code);
  if (!r.ok) return { ...r, code };
  const out = Object.entries(r.grid).map(([os, runs]) => `${os.padEnd(8)} ${runs.map(x => (x.pass ? '●' : '○')).join(' ')}   ${runs.filter(x => x.pass).length}/5`);
  const fails = Object.values(r.grid).flat().filter(x => !x.pass);
  if (fails.length) out.push('', 'first failure: ' + fails[0].error);
  if (r.prints.length) out.push('', ...r.prints.slice(0, 6));
  return { ...r, code, output: out.join('\n') };
}

// ------------------------------------------------------------------ JavaScript with sha256 and a release

export async function runJs(code, step = {}, print = null) {
  const prints = [], hashes = [];
  const rel = RELEASES[step.release || 'glimmer'];
  const say = (...a) => { const l = a.map(x => (typeof x === 'object' && x !== null && !(x instanceof Uint8Array) ? JSON.stringify(x) : x instanceof Uint8Array ? `<${x.length} bytes>` : String(x))).join(' '); prints.push(l); if (print) print(l); };
  const sha256 = async x => { if (x == null) throw new Error('sha256( ) wants some text or the bytes of a file, like sha256(asset(\'Glimmer-macOS.zip\'))'); const h = await sha256Subtle(x); hashes.push(h); return h; };
  const asset = name => { const a = rel.assets.find(x => x.name === name); if (!a) throw new Error(`there's no ${name} in release ${rel.tag} (it has ${rel.assets.map(x => x.name).join(', ')})`); return a.bytes; };
  const release = { repo: rel.repo, tag: rel.tag, assets: rel.assets.map(a => ({ name: a.name, size: a.size })) };
  const names = step.exports || [];
  const tail = `\n;return {${names.map(n => `${n}: typeof ${n} === 'undefined' ? undefined : ${n}`).join(', ')}}`;
  let fns = {};
  try {
    const AsyncFunction = Object.getPrototypeOf(async function () {}).constructor;
    const f = new AsyncFunction('print', 'sha256', 'asset', 'release', '"use strict";\n' + code + tail);
    fns = (await f(say, sha256, asset, release)) || {};
  } catch (e) {
    const line = (String(e.stack).match(/<anonymous>:(\d+)/) || [])[1];
    return { ok: false, error: String(e && e.message || e), line: line ? line - 3 : undefined, prints, hashes, output: prints.join('\n'), code, fns: {} };
  }
  return { ok: true, prints, hashes, output: prints.join('\n'), code, fns, release: rel };
}
/** call one of the learner's functions; any error comes back as a string */
export function call(r, name, ...args) {
  const f = r.fns && r.fns[name];
  if (typeof f !== 'function') return { error: `I can't find a function called ${name}: is it spelled the same?` };
  try { return { value: f(...args) }; } catch (e) { return { error: `${name}(${args.map(a => JSON.stringify(a)).join(', ')}) broke: ${e.message}` }; }
}

// ------------------------------------------------------------------ casks

export function runCask(code, step = {}) {
  const rel = RELEASES[step.release || 'glimmer'];
  const c = parseCask(code);
  const k = checkCask(c, rel);
  if (!k.ok) {
    const [l, m] = k.problems[0];
    return { ok: false, error: m + (k.problems.length > 1 ? `\n(and ${k.problems.length - 1} more: see the marked lines)` : ''), line: l, lines: k.problems, cask: c, check: k, release: rel, code };
  }
  return { ok: true, output: `$ brew install --cask you/tap/${c.token}\n` + k.install, cask: c, check: k, release: rel, code };
}

// ------------------------------------------------------------------ devices

export function runDevice(code, step = {}) {
  const kind = step.device || 'kual';
  if (kind === 'kual') {
    const k = checkKual(code);
    if (k.error) return { ok: false, error: k.error, line: k.line, kind, code };
    const rows = kualRows(k.menu);
    if (!k.ok) return { ok: false, error: k.problems[0][1], line: k.problems[0][0], lines: k.problems, kind, rows, kual: k, code };
    return { ok: true, kind, rows, kual: k, code, output: `✓ KUAL would show ${rows.length} rows:\n` + rows.map(r => '  '.repeat(r.depth) + (r.sub ? '▸ ' : '· ') + r.name + (r.action ? `   (runs ${r.action})` : '')).join('\n') };
  }
  if (kind === 'saver') {
    const s = checkSaver(code);
    if (s.error) return { ok: false, error: s.error, line: s.line, kind, code };
    if (!s.ok) return { ok: false, error: s.problems[0][1], line: s.problems[0][0], lines: s.problems, kind, saver: s, code };
    return { ok: true, kind, saver: s, code, output: `✓ System Settings would list "${s.plist.CFBundleName}" ${s.plist.CFBundleShortVersionString} and create a ${s.plist.NSPrincipalClass} to draw it.` };
  }
  const t = tablet();
  const r = runAdb(t, code);
  return { ...r, kind, tablet: t, code };
}

export { RELEASES };
