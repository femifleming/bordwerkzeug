// YAML (the part GitHub Actions workflows use), a workflow checker, and a pretend GitHub Actions run.
// No DOM, nothing runs for real.
//
//   parseYaml(text)          -> { value, lines }   (lines: 'jobs.build.steps[2].run' -> line number)
//                               throws YamlError { line, message }
//   checkWorkflow(text)      -> { ok, doc, lines, errors: [[line, msg]], warnings }
//   simulate(doc, event)     -> which jobs run on this event, as which machines, which steps, what they leave behind
//   EVENTS                   the events the bench tries: a push to main, a version tag, a pull request

export class YamlError extends Error { constructor(line, message) { super(message); this.line = line; } }

/** where a # comment starts (outside quotes, at the start or after a space), or -1 */
function commentAt(s) {
  let q = null;
  for (let i = 0; i < s.length; i++) {
    const c = s[i];
    if (q) { if (c === q) q = null; continue; }
    if ((c === '"' || c === "'") && (i === 0 || /[\s:[{,-]/.test(s[i - 1]))) { q = c; continue; }
    if (c === '#' && (i === 0 || /\s/.test(s[i - 1]))) return i;
  }
  return -1;
}
/** "key: rest" -> [key, rest], or null */
function splitKey(t) {
  let k, j;
  if (t[0] === '"' || t[0] === "'") {
    const e = t.indexOf(t[0], 1);
    if (e < 0) return null;
    k = t.slice(1, e); j = e + 1;
    while (t[j] === ' ') j++;
    if (t[j] !== ':') return null;
  } else {
    j = -1;
    for (let i = 0; i < t.length; i++) if (t[i] === ':' && (i === t.length - 1 || t[i + 1] === ' ')) { j = i; break; }
    if (j <= 0) return null;
    k = t.slice(0, j).trim();
    if (/^[[{]/.test(k) || /^- /.test(k)) return null;
  }
  return [k, t.slice(j + 1).trim()];
}
const isDash = t => t === '-' || t.startsWith('- ');

function splitFlow(s, line) {
  const out = []; let depth = 0, q = null, cur = '';
  for (const c of s) {
    if (q) { cur += c; if (c === q) q = null; continue; }
    if (c === '"' || c === "'") { q = c; cur += c; continue; }
    if (c === '[' || c === '{') depth++;
    if (c === ']' || c === '}') depth--;
    if (c === ',' && depth === 0) { out.push(cur.trim()); cur = ''; continue; }
    cur += c;
  }
  if (q) throw new YamlError(line, `a ${q} quote is opened but never closed`);
  if (cur.trim()) out.push(cur.trim());
  return out;
}

export function scalar(s, line) {
  s = s.trim();
  if (s[0] === '"') {
    if (s.length < 2 || s[s.length - 1] !== '"') throw new YamlError(line, 'this "quoted text" doesn\'t end with a closing " (or something follows it)');
    try { return JSON.parse(s); } catch (e) { return s.slice(1, -1); }
  }
  if (s[0] === "'") {
    if (s.length < 2 || s[s.length - 1] !== "'") throw new YamlError(line, 'this \'quoted text\' doesn\'t end with a closing \' (or something follows it)');
    return s.slice(1, -1).replace(/''/g, "'");
  }
  if (s[0] === '[') {
    if (s[s.length - 1] !== ']') throw new YamlError(line, 'a [ list ] here opens but doesn\'t close on the same line');
    return splitFlow(s.slice(1, -1), line).map(x => scalar(x, line));
  }
  if (s[0] === '{') {
    if (s[s.length - 1] !== '}') throw new YamlError(line, 'a { map } here opens but doesn\'t close on the same line');
    const o = {};
    for (const part of splitFlow(s.slice(1, -1), line)) {
      const kv = splitKey(part);
      if (!kv) throw new YamlError(line, `inside { }, each part is key: value ("${part}" isn't)`);
      o[kv[0]] = scalar(kv[1], line);
    }
    return o;
  }
  if (s === 'true' || s === 'True') return true;
  if (s === 'false' || s === 'False') return false;
  if (s === '' || s === 'null' || s === '~') return null;
  if (/^-?\d+(\.\d+)?$/.test(s)) return +s;
  if (/^[|>]/.test(s)) throw new YamlError(line, `${s[0]} starts a block of text: put nothing after it on this line, and the text on the lines below, indented`);
  return s;
}

export function parseYaml(text) {
  const src = String(text).split('\n');
  const lines = {}, override = {};
  let i = 0;
  function content(k) {
    if (override[k]) return override[k];
    const raw = src[k];
    const lead = /^[ \t]*/.exec(raw)[0];
    const c = commentAt(raw);
    const body = (c >= 0 ? raw.slice(0, c) : raw).trimEnd();
    if (!body.trim() || body.trim() === '---') return null;
    if (lead.includes('\t')) throw new YamlError(k + 1, 'a tab in the indentation: YAML only allows spaces there');
    return { ind: lead.length, text: body.trim() };
  }
  function next() { let k = i; while (k < src.length && !content(k)) k++; return k < src.length ? k : null; }
  const err = (k, m) => { throw new YamlError(k + 1, m); };
  const child = (p, key) => (p ? p + '.' + key : key);

  function block(path, above) {
    const k = next();
    if (k == null) return null;
    const c = content(k);
    if (c.ind <= above) return null;
    return isDash(c.text) ? list(c.ind, path) : map(c.ind, path);
  }
  function value(rest, k, ind, path) {
    if (rest === '') {
      const n = next();
      if (n != null) {
        const c = content(n);
        if (c.ind > ind) return block(path, ind);
        if (c.ind === ind && isDash(c.text)) return list(ind, path);
      }
      return null;
    }
    if (/^[|>][-+]?$/.test(rest)) return blockText(rest, k, ind);
    return scalar(rest, k + 1);
  }
  function blockText(head, k, ind) {
    const body = []; let j = k + 1, bi = null;
    for (; j < src.length; j++) {
      const raw = src[j];
      if (!raw.trim()) { body.push(''); continue; }
      const lead = /^ */.exec(raw)[0].length;
      if (lead <= ind) break;
      if (bi == null) bi = lead;
      if (lead < bi) break;
      body.push(raw.slice(bi));
    }
    while (body.length && body[body.length - 1] === '') { body.pop(); j--; }
    i = j;
    let s = head[0] === '|' ? body.join('\n') : body.join(' ').replace(/ ?\n ?/g, '\n');
    if (!head.endsWith('-')) s += '\n';
    return s;
  }
  function map(ind, path) {
    const o = {};
    for (;;) {
      const k = next();
      if (k == null) break;
      const c = content(k);
      if (c.ind < ind) break;
      if (c.ind > ind) err(k, `this line is indented further than the lines around it: line it up with ${path ? 'the other keys of ' + path : 'the keys above'}`);
      if (isDash(c.text)) {
        if (!path) err(k, 'a list item (- ...) at the top: a workflow starts with keys like name:, on:, jobs:');
        break;
      }
      const kv = splitKey(c.text);
      if (!kv) err(k, `expected key: value here (a word, a colon, a space, then the value)${c.text.includes(':') ? ': is there a space after the colon?' : ''}`);
      const [key, rest] = kv;
      if (Object.prototype.hasOwnProperty.call(o, key)) err(k, `${key} is here twice in the same map`);
      const p = child(path, key);
      lines[p] = k + 1;
      i = k + 1;
      delete override[k];
      o[key] = value(rest, k, ind, p);
    }
    return o;
  }
  function list(ind, path) {
    const a = [];
    for (;;) {
      const k = next();
      if (k == null) break;
      const c = content(k);
      if (c.ind < ind) break;
      if (c.ind > ind) err(k, 'this line is indented further than the list items around it');
      if (!isDash(c.text)) break;
      const rest = c.text.slice(1).trimStart(), off = c.text.length - rest.length;
      const p = `${path}[${a.length}]`;
      lines[p] = k + 1;
      if (rest === '') { i = k + 1; a.push(block(p, ind)); continue; }
      if (splitKey(rest) && !/^["'[{]/.test(rest.trim()) || /^["'][^"']*["']\s*:/.test(rest)) {
        override[k] = { ind: ind + off, text: rest };
        i = k;
        a.push(map(ind + off, p));
        continue;
      }
      i = k + 1;
      a.push(value(rest, k, ind, p));
    }
    return a;
  }

  const value0 = block('', -1);
  const left = next();
  if (left != null) err(left, 'this line doesn\'t fit under anything above: check its indentation');
  return { value: value0, lines };
}

// ------------------------------------------------------------------ ${{ expressions }}

function tokens(s) {
  const out = []; let i = 0;
  while (i < s.length) {
    const c = s[i];
    if (/\s/.test(c)) { i++; continue; }
    if (c === "'") { const e = s.indexOf("'", i + 1); if (e < 0) throw new Error('a \' quote is never closed'); out.push({ t: 'str', v: s.slice(i + 1, e) }); i = e + 1; continue; }
    const two = s.slice(i, i + 2);
    if (['==', '!=', '&&', '||', '<=', '>='].includes(two)) { out.push({ t: 'op', v: two }); i += 2; continue; }
    if ('!()<>,'.includes(c)) { out.push({ t: 'op', v: c }); i++; continue; }
    const m = /^[A-Za-z_][\w-]*(?:\.[\w-]+|\.\*|\[\d+\])*/.exec(s.slice(i)) || /^-?\d+(\.\d+)?/.exec(s.slice(i));
    if (!m) throw new Error(`I can't read "${s.slice(i)}"`);
    out.push(/^-?\d/.test(m[0]) ? { t: 'num', v: +m[0] } : { t: 'id', v: m[0] }); i += m[0].length;
  }
  return out;
}
const CONTEXTS = ['github', 'matrix', 'runner', 'env', 'secrets', 'needs', 'steps', 'inputs', 'job', 'strategy', 'vars'];
const FUNCS = {
  startswith: (a, b) => String(a ?? '').toLowerCase().startsWith(String(b ?? '').toLowerCase()),
  endswith: (a, b) => String(a ?? '').toLowerCase().endsWith(String(b ?? '').toLowerCase()),
  contains: (a, b) => (Array.isArray(a) ? a.includes(b) : String(a ?? '').toLowerCase().includes(String(b ?? '').toLowerCase())),
  format: (f, ...a) => String(f).replace(/\{(\d+)\}/g, (_, n) => a[n]),
};
/** evaluate one expression; refs collects the names it reads */
export function evalExpr(src, ctx, refs = []) {
  const ts = tokens(src); let p = 0;
  const peek = () => ts[p], eat = v => { if (ts[p] && ts[p].v === v) { p++; return true; } return false; };
  function prim() {
    const t = ts[p++];
    if (!t) throw new Error('the expression ends too soon');
    if (t.t === 'str' || t.t === 'num') return t.v;
    if (t.t === 'op' && t.v === '(') { const v = or(); if (!eat(')')) throw new Error('a ( is never closed'); return v; }
    if (t.t === 'op' && t.v === '!') return !prim();
    if (t.t === 'id') {
      if (t.v === 'true') return true; if (t.v === 'false') return false; if (t.v === 'null') return null;
      if (peek() && peek().v === '(') {
        p++; const args = [];
        if (!eat(')')) { do args.push(or()); while (eat(',')); if (!eat(')')) throw new Error('a function call\'s ( is never closed'); }
        const name = t.v.toLowerCase();
        if (name === 'always') return true;
        if (name === 'success') return ctx.__ok !== false;
        if (name === 'failure') return ctx.__ok === false;
        if (name === 'cancelled') return false;
        if (name === 'hashfiles') return ctx.__hashFiles ? ctx.__hashFiles(...args) : 'f00d';
        if (!FUNCS[name]) throw new Error(`there's no function called ${t.v}`);
        return FUNCS[name](...args);
      }
      const parts = t.v.split('.');
      if (!CONTEXTS.includes(parts[0])) throw new Error(`I don't know "${parts[0]}": expressions start from github, matrix, runner, env, secrets, needs, steps...`);
      refs.push(t.v);
      let v = ctx[parts[0]];
      for (const q of parts.slice(1)) v = v == null ? undefined : v[q];
      return v === undefined ? '' : v;
    }
    throw new Error(`unexpected "${t.v}"`);
  }
  function cmp() {
    let a = prim();
    for (;;) {
      const t = peek();
      if (!t || t.t !== 'op' || !['==', '!=', '<', '>', '<=', '>='].includes(t.v)) return a;
      p++; const b = prim();
      const A = typeof a === 'string' ? a.toLowerCase() : a, B = typeof b === 'string' ? b.toLowerCase() : b;
      a = t.v === '==' ? A == B : t.v === '!=' ? A != B : t.v === '<' ? A < B : t.v === '>' ? A > B : t.v === '<=' ? A <= B : A >= B;   // eslint-disable-line eqeqeq
    }
  }
  function and() { let a = cmp(); while (eat('&&')) { const b = cmp(); a = a && b; } return a; }
  function or() { let a = and(); while (eat('||')) { const b = and(); a = a || b; } return a; }
  const v = or();
  if (p < ts.length) throw new Error(`I don't understand "${ts.slice(p).map(t => t.v).join(' ')}"`);
  return v;
}
/** replace every ${{ ... }} in a string */
export function expand(s, ctx, refs) {
  if (typeof s !== 'string') return s;
  return s.replace(/\$\{\{([\s\S]*?)\}\}/g, (_, e) => { const v = evalExpr(e, ctx, refs); return v == null ? '' : String(v); });
}
const ifExpr = s => (typeof s === 'string' ? s.replace(/^\s*\$\{\{([\s\S]*)\}\}\s*$/, '$1') : String(s));

// ------------------------------------------------------------------ runners

export const RUNNERS = {
  'ubuntu-latest': 'Linux', 'ubuntu-24.04': 'Linux', 'ubuntu-22.04': 'Linux',
  'macos-latest': 'macOS', 'macos-15': 'macOS', 'macos-14': 'macOS', 'macos-13': 'macOS',
  'windows-latest': 'Windows', 'windows-2025': 'Windows', 'windows-2022': 'Windows',
};
function guessRunner(s) {
  s = String(s).toLowerCase();
  if (/mac|osx|darwin|apple/.test(s)) return 'macos-latest';
  if (/win/.test(s)) return 'windows-latest';
  if (/ubuntu|linux|debian/.test(s)) return 'ubuntu-latest';
  return null;
}

const EVENTS_KNOWN = ['push', 'pull_request', 'workflow_dispatch', 'release', 'schedule', 'pull_request_target', 'workflow_call', 'workflow_run', 'issues', 'create'];
const JOB_KEYS = ['name', 'runs-on', 'steps', 'needs', 'if', 'strategy', 'env', 'permissions', 'timeout-minutes', 'continue-on-error', 'outputs', 'defaults', 'container', 'services', 'environment', 'concurrency', 'uses', 'with', 'secrets'];
const STEP_KEYS = ['name', 'uses', 'run', 'with', 'if', 'env', 'id', 'shell', 'working-directory', 'continue-on-error', 'timeout-minutes'];

/** every combination a matrix makes (GitHub's rules for include and exclude) */
export function combos(matrix) {
  if (!matrix || typeof matrix !== 'object') return [{}];
  const keys = Object.keys(matrix).filter(k => k !== 'include' && k !== 'exclude');
  let out = [{}];
  for (const k of keys) { const vals = Array.isArray(matrix[k]) ? matrix[k] : [matrix[k]]; out = out.flatMap(c => vals.map(v => ({ ...c, [k]: v }))); }
  if (!keys.length) out = [];
  for (const ex of matrix.exclude || []) out = out.filter(c => !Object.entries(ex || {}).every(([k, v]) => c[k] === v));
  const base = out.slice();
  for (const inc of matrix.include || []) {
    let used = 0;
    for (const c of base) {
      if (Object.entries(inc || {}).every(([k, v]) => !keys.includes(k) || c[k] === v)) { Object.assign(c, Object.fromEntries(Object.entries(inc).filter(([k]) => !keys.includes(k) || c[k] === inc[k]))); used++; }
    }
    if (!used) out.push({ ...inc });
  }
  return out.length ? out : [{}];
}

function walkStrings(v, path, f) {
  if (typeof v === 'string') f(v, path);
  else if (Array.isArray(v)) v.forEach((x, i) => walkStrings(x, `${path}[${i}]`, f));
  else if (v && typeof v === 'object') for (const [k, x] of Object.entries(v)) walkStrings(x, path ? path + '.' + k : k, f);
}
function lineFor(lines, path) {
  for (let p = path; p; p = p.replace(/(\.[^.[\]]+|\[\d+\])$/, '')) if (lines[p]) return lines[p];
  return 1;
}

export function checkWorkflow(text) {
  let parsed;
  try { parsed = parseYaml(text); } catch (e) { if (e instanceof YamlError) return { ok: false, errors: [[e.line, e.message]], warnings: [] }; throw e; }
  const doc = parsed.value, lines = parsed.lines, errors = [], warnings = [];
  const E = (path, m) => errors.push([lineFor(lines, path), m]);
  if (!doc || typeof doc !== 'object' || Array.isArray(doc)) return { ok: false, errors: [[1, 'a workflow is a map of keys: name:, on:, jobs:']], warnings, doc, lines };
  for (const k of Object.keys(doc)) if (!['name', 'on', 'jobs', 'permissions', 'env', 'concurrency', 'defaults', 'run-name'].includes(k)) E(k, `GitHub doesn't know a top-level key "${k}"` + (k === 'job' ? ' (it\'s jobs:, with an s)' : k === 'steps' ? ' (steps go inside a job: jobs: → build: → steps:)' : ''));
  // on
  if (!('on' in doc)) errors.push([1, 'there\'s no on: — a workflow has to say when it runs (on: push, for a start)']);
  else {
    const on = doc.on, evs = typeof on === 'string' ? [on] : Array.isArray(on) ? on : on && typeof on === 'object' ? Object.keys(on) : [];
    if (!evs.length) E('on', 'on: is empty: name at least one event, like push');
    for (const e of evs) if (!EVENTS_KNOWN.includes(e)) E(typeof on === 'object' && !Array.isArray(on) ? 'on.' + e : 'on', `"${e}" isn't an event GitHub sends` + (/^tags?$/.test(e) ? ' (a tag is a kind of push: on: push: tags: [\'v*\'])' : ''));
    if (on && typeof on === 'object' && !Array.isArray(on) && on.push && typeof on.push === 'object')
      for (const [k, v] of Object.entries(on.push)) {
        if (!['branches', 'tags', 'paths', 'branches-ignore', 'tags-ignore', 'paths-ignore'].includes(k)) E('on.push.' + k, `push: knows branches:, tags: and paths:, not "${k}"`);
        else if (!Array.isArray(v) && typeof v !== 'string') E('on.push.' + k, `${k}: wants a list, like [ main ] or [ 'v*' ]`);
      }
  }
  // jobs
  const jobs = doc.jobs;
  if (!('jobs' in doc)) errors.push([Math.max(1, ...Object.values(lines)), 'there\'s no jobs: — what should the machine do?']);
  else if (!jobs || typeof jobs !== 'object' || Array.isArray(jobs) || !Object.keys(jobs).length) E('jobs', 'jobs: wants one or more named jobs under it (build:, release: ...)');
  else for (const [id, job] of Object.entries(jobs)) {
    const jp = 'jobs.' + id;
    if (!/^[A-Za-z_][\w-]*$/.test(id)) E(jp, `a job's id is letters, digits, - and _ ("${id}" isn't)`);
    if (!job || typeof job !== 'object' || Array.isArray(job)) { E(jp, `job ${id} needs keys under it: runs-on: and steps:`); continue; }
    for (const k of Object.keys(job)) if (!JOB_KEYS.includes(k)) E(jp + '.' + k, `a job doesn't have a "${k}" key` + (k === 'run-on' || k === 'runs_on' || k === 'runson' ? ' (it\'s runs-on)' : k === 'step' ? ' (it\'s steps)' : k === 'need' ? ' (it\'s needs)' : ''));
    if (!('runs-on' in job) && !job.uses) E(jp, `job ${id} has no runs-on: which machine should run it? (ubuntu-latest, macos-latest, windows-latest)`);
    const needs = job.needs == null ? [] : Array.isArray(job.needs) ? job.needs : [job.needs];
    for (const n of needs) if (!(n in jobs)) E(jp + '.needs', `${id} needs "${n}", but there's no job with that id`);
    // the matrix
    const st = job.strategy;
    if (st != null && (typeof st !== 'object' || Array.isArray(st))) E(jp + '.strategy', 'strategy: is a map (matrix:, fail-fast:)');
    const matrix = st && st.matrix;
    if (st && 'matrix' in st) {
      if (!matrix || typeof matrix !== 'object' || Array.isArray(matrix)) E(jp + '.strategy.matrix', 'matrix: is a map: each key a list of values (os: [ubuntu-latest, macos-latest]) or include: a list of maps');
      else for (const [k, v] of Object.entries(matrix)) {
        if ((k === 'include' || k === 'exclude')) { if (!Array.isArray(v) || v.some(x => !x || typeof x !== 'object')) E(`${jp}.strategy.matrix.${k}`, `${k}: is a list of maps (- os: windows-latest)`); }
        else if (!Array.isArray(v)) E(`${jp}.strategy.matrix.${k}`, `matrix key ${k} wants a list of values, like [a, b, c]`);
      }
    }
    if (st && 'fail-fast' in st && typeof st['fail-fast'] !== 'boolean') E(jp + '.strategy.fail-fast', 'fail-fast: is true or false');
    const mkeys = new Set(); for (const c of combos(matrix)) Object.keys(c).forEach(k => mkeys.add(k));
    // runs-on, for every combination
    if ('runs-on' in job) for (const c of combos(matrix)) {
      let ro;
      try { ro = expand(Array.isArray(job['runs-on']) ? job['runs-on'][0] : job['runs-on'], { matrix: c }); } catch (e) { continue; }
      if (!ro) E(jp + '.runs-on', `runs-on came out empty for ${JSON.stringify(c)}: is every matrix row giving it a value?`);
      else if (!RUNNERS[ro]) { const g = guessRunner(ro); E(jp + '.runs-on', `there's no GitHub machine called "${ro}"` + (g ? ` (did you mean ${g}?)` : ': try ubuntu-latest, macos-latest or windows-latest')); break; }
    }
    // steps
    if (!job.uses) {
      if (!Array.isArray(job.steps) || !job.steps.length) E(jp + (job.steps !== undefined ? '.steps' : ''), `job ${id} needs steps: a list, each step starting with - (uses: or run:)`);
      else job.steps.forEach((s, k) => {
        const sp = `${jp}.steps[${k}]`;
        if (!s || typeof s !== 'object' || Array.isArray(s)) { E(sp, `step ${k + 1} should be a map with uses: or run: (is a - missing, or a key?)`); return; }
        for (const key of Object.keys(s)) if (!STEP_KEYS.includes(key)) E(sp + '.' + key, `a step doesn't have a "${key}" key` + (key === 'runs' ? ' (it\'s run)' : key === 'use' ? ' (it\'s uses)' : key === 'runs-on' ? ' (runs-on belongs to the job, not a step: indent it less)' : ''));
        if ('uses' in s && 'run' in s) E(sp, `step ${k + 1} has both uses: and run: — one or the other`);
        else if (!('uses' in s) && !('run' in s)) E(sp, `step ${k + 1} does nothing: give it uses: (someone's action) or run: (a command)`);
        if (typeof s.uses === 'string' && !/^[\w.-]+\/[\w./-]+@[\w.-]+$/.test(s.uses) && !s.uses.startsWith('./')) E(sp + '.uses', `uses: is owner/name@version, like actions/checkout@v4` + (!s.uses.includes('@') ? ' (the @version is missing)' : ''));
        if ('run' in s && (typeof s.run !== 'string' || !s.run.trim())) E(sp + '.run', 'run: needs a command (or several, after run: |)');
        if ('with' in s && (!s.with || typeof s.with !== 'object' || Array.isArray(s.with))) E(sp + '.with', 'with: is a map of the action\'s settings (name: x, path: y)');
      });
    }
    // the expressions in this job: do they name things that exist?
    walkStrings(job, jp, (s, path) => {
      const exprs = [...s.matchAll(/\$\{\{([\s\S]*?)\}\}/g)].map(m => m[1]);
      if (path.endsWith('.if') && !exprs.length) exprs.push(s);
      if (/\$\{\{/.test(s) && !/\}\}/.test(s)) { E(path, 'a ${{ is never closed with }}'); return; }
      for (const e of exprs) {
        const refs = [];
        try { evalExpr(e, { github: {}, matrix: {}, runner: {}, env: {}, secrets: {}, needs: {}, steps: {} }, refs); }
        catch (err) { E(path, `in \${{ ${e.trim()} }}: ${err.message}`); continue; }
        for (const r of refs) {
          const [c, k] = r.split('.');
          if (c === 'matrix' && k && !mkeys.has(k)) E(path, `matrix.${k} isn't in this job's matrix` + (mkeys.size ? ` (it has ${[...mkeys].join(', ')})` : ' (the job has no strategy: matrix:)'));
          if (c === 'needs' && k && !needs.includes(k)) E(path, `needs.${k} only works when the job says needs: ${k}`);
        }
      }
    });
  }
  // a circle of needs never starts
  if (jobs && typeof jobs === 'object') {
    const seen = {}, visit = (id, stack) => {
      if (stack.includes(id)) { E('jobs.' + id + '.needs', `the jobs wait for each other in a circle: ${[...stack, id].join(' → ')}`); return; }
      if (seen[id]) return; seen[id] = 1;
      const n = jobs[id] && jobs[id].needs; for (const x of (n == null ? [] : Array.isArray(n) ? n : [n])) if (jobs[x]) visit(x, [...stack, id]);
    };
    Object.keys(jobs).forEach(id => visit(id, []));
  }
  const uniq = []; for (const e of errors) if (!uniq.some(u => u[0] === e[0] && u[1] === e[1])) uniq.push(e);
  uniq.sort((a, b) => a[0] - b[0]);
  return { ok: !uniq.length, doc, lines, errors: uniq, warnings };
}

// ------------------------------------------------------------------ a pretend run

export const EVENTS = {
  push: { name: 'push', ref: 'refs/heads/main', label: 'push to main' },
  tag: { name: 'push', ref: 'refs/tags/v1.2.0', label: 'push tag v1.2.0' },
  pr: { name: 'pull_request', ref: 'refs/pull/7/merge', label: 'pull request #7', base: 'main' },
};
function glob(pat, s) {
  const re = '^' + String(pat).replace(/[.+^$()|[\]\\]/g, '\\$&').replace(/\*\*/g, '\u0000').replace(/\*/g, '[^/]*').replace(/\u0000/g, '.*').replace(/\?/g, '.') + '$';
  return new RegExp(re).test(s);
}
const asList = v => (v == null ? null : Array.isArray(v) ? v : [v]);

/** does this workflow start on this event? -> [yes, why] */
export function triggers(doc, ev) {
  const on = doc.on;
  if (typeof on === 'string' || Array.isArray(on)) { const l = asList(on); return l.includes(ev.name) ? [true, `on: ${ev.name}`] : [false, `${ev.name} isn't in on:`]; }
  if (!on || typeof on !== 'object' || !(ev.name in on)) return [false, `${ev.name} isn't in on:`];
  const f = on[ev.name];
  if (!f || typeof f !== 'object') return [true, `on: ${ev.name}`];
  const isTag = ev.ref.startsWith('refs/tags/'), name = ev.ref.replace(/^refs\/(heads|tags)\//, '');
  if (ev.name === 'pull_request') { const b = asList(f.branches); return !b || b.some(p => glob(p, ev.base)) ? [true, 'on: pull_request'] : [false, `pull_request only for branches ${b.join(', ')}`]; }
  const br = asList(f.branches), tg = asList(f.tags);
  if (!br && !tg) return [true, `on: ${ev.name}`];
  if (isTag) return tg && tg.some(p => glob(p, name)) ? [true, `tag ${name} matches tags: ${tg.join(', ')}`] : [false, tg ? `tag ${name} doesn't match tags: ${tg.join(', ')}` : 'only branches: are listed, so tag pushes don\'t start it'];
  return br && br.some(p => glob(p, name)) ? [true, `branch ${name} matches branches: ${br.join(', ')}`] : [false, br ? `branch ${name} isn't in branches: ${br.join(', ')}` : 'only tags: are listed, so branch pushes don\'t start it'];
}

function order(jobs) {
  const out = [], done = new Set();
  const visit = (id, depth = 0) => {
    if (done.has(id) || depth > 50) return;
    const n = asList(jobs[id].needs) || [];
    for (const x of n) if (jobs[x]) visit(x, depth + 1);
    done.add(id); out.push(id);
  };
  Object.keys(jobs).forEach(id => visit(id));
  return out;
}

export function simulate(doc, ev) {
  const [go, why] = triggers(doc, ev);
  const res = { event: ev, triggered: go, why, jobs: [], artifacts: [], release: null, checksums: false };
  if (!go) return res;
  const github = { ref: ev.ref, ref_name: ev.ref.replace(/^refs\/(heads|tags)\//, ''), ref_type: ev.ref.startsWith('refs/tags/') ? 'tag' : 'branch',
    event_name: ev.name, repository: 'you/glimmer', sha: '6005ac9f1e', token: '***', workspace: '/home/runner/work/glimmer' };
  const results = {};
  for (const id of order(doc.jobs)) {
    const job = doc.jobs[id], needs = asList(job.needs) || [];
    const needCtx = Object.fromEntries(needs.map(n => [n, { result: results[n] || 'skipped' }]));
    const allOk = needs.every(n => results[n] === 'success');
    const list = combos(job.strategy && job.strategy.matrix);
    let any = false, anyRan = false;
    for (const m of list) {
      const ro = expand(Array.isArray(job['runs-on']) ? job['runs-on'][0] : job['runs-on'], { matrix: m, github });
      const os = RUNNERS[ro] || 'Linux';
      const ctx = { github, matrix: m, runner: { os, arch: os === 'macOS' ? 'ARM64' : 'X64', temp: '/tmp' }, needs: needCtx, env: { ...(doc.env || {}), ...(job.env || {}) }, secrets: { GITHUB_TOKEN: '***' }, steps: {}, __ok: allOk };
      const nameRaw = job.name != null ? expand(String(job.name), ctx) : id + (Object.keys(m).length ? ` (${Object.values(m).filter(v => typeof v !== 'object').join(', ')})` : '');
      let ran = allOk, reason = allOk ? '' : `skipped: it needs ${needs.filter(n => results[n] !== 'success').join(', ')}, which didn't succeed`;
      if (job.if != null) { ran = !!evalExpr(ifExpr(job.if), ctx); reason = ran ? '' : `skipped: if: ${ifExpr(job.if).trim()} is false here`; }
      const steps = [];
      if (ran) for (const s of job.steps || []) {
        const sctx = { ...ctx, env: { ...ctx.env, ...(s.env || {}) } };
        const sRan = s.if == null ? true : !!evalExpr(ifExpr(s.if), sctx);
        const label = s.name != null ? expand(String(s.name), sctx) : s.uses ? 'Run ' + s.uses : 'Run ' + String(s.run).split('\n')[0];
        const w = s.with ? Object.fromEntries(Object.entries(s.with).map(([k, v]) => [k, expand(v, sctx)])) : {};
        const run = s.run != null ? expand(String(s.run), sctx) : '';
        steps.push({ name: label, ran: sRan, uses: s.uses || null, run, with: w });
        if (!sRan) continue;
        if (/^actions\/upload-artifact@/.test(s.uses || '')) res.artifacts.push({ name: w.name || 'artifact', path: w.path || '', job: nameRaw, os });
        if (/^softprops\/action-gh-release@/.test(s.uses || '')) res.release = { files: w.files || '', tag: github.ref_name, by: nameRaw };
        if (/\bgh release create\b/.test(run)) res.release = { files: run, tag: github.ref_name, by: nameRaw };
        if (/\b(sha256sum|shasum)\b/.test(run)) res.checksums = true;
      }
      res.jobs.push({ id, name: nameRaw, os, label: ro, matrix: m, ran, reason, steps });
      any = true; if (ran) anyRan = true;
    }
    results[id] = any && anyRan ? 'success' : 'skipped';
  }
  return res;
}
