// More of the little git: what you need once other people (or your own future self) share the repository.
// It plugs into git.js and git-deep.js by itself; run.js imports it. No DOM.
//
//   hooks        .git/hooks/pre-commit, commit-msg, pre-push (or core.hooksPath), run by the small sh in sh.js
//   worktrees    git worktree add / list / remove, and cd between them
//   history      git log with -- path, -S, --all, --grep, --format; git diff A...B, --stat, --name-only; describe; clean
//   filter-repo  git filter-repo --invert-paths --path FILE --force (a separate tool in real life)
//   GitHub       forks, protected branches, pull requests: gh pr create / list / view / diff / checks / review / merge
//
// A lesson sets up the other people: repo.protected = { main: { approvals: 1, checks: true } }, repo.ci(tree) -> [{ name, ok, says }],
// repo.reviewer({ tree, base, pr, commits }) -> { ok, body } (they look again after every push), and openPr(w, {...}).
import { EXT, Fail, fail, headId, headTree, treeOf, moveTo, stat, labels, resolve, short, ancestors, isAncestor, mergeBase, merge3, treeDiff, diffLines, ignored, clone, same, makeCommit, setHead, shell, runScript } from './git.js';
import { PRE, runProgram } from './git-deep.js';
import { sha256 } from './sha.js';
import { runSh, hasOps } from './sh.js';

const first = m => String(m).split('\n')[0];
const MAIN = '/Users/you/glimmer';
const WEB = 'you (on github.com)';

// ------------------------------------------------------------------ worktrees: a second folder on the same repository

const FIELDS = ['files', 'index', 'head', 'detached', 'merging', 'unmerged', 'picking', 'rebasing', 'bisect', 'previous', 'reflog'];
const cwd = w => w.cwd || MAIN;
const trees = w => (w.trees = w.trees || {});
function absolute(w, p) {
  if (p.startsWith('/')) return p.replace(/\/+$/, '');
  if (p === '~') return '/Users/you';
  const at = cwd(w).split('/');
  for (const part of p.split('/')) { if (part === '..') at.pop(); else if (part && part !== '.') at.push(part); }
  return at.join('/');
}
function enter(w, path) {
  if (path === cwd(w)) return;
  trees(w)[cwd(w)] = Object.fromEntries(FIELDS.map(f => [f, w[f]]));
  Object.assign(w, trees(w)[path]); delete trees(w)[path]; w.cwd = path;
}
const mainFiles = w => (cwd(w) === MAIN ? w.files : trees(w)[MAIN].files);
/** the files, index and branch of another worktree (for checks); '../glimmer-fix' or the current one */
export function treeAt(w, path) { const p = absolute({ cwd: MAIN }, path); return p === cwd(w) ? w : trees(w)[p] || null; }
EXT.elsewhere = (w, b) => { for (const [p, t] of Object.entries(trees(w))) if (t.head === b && !t.detached) return p; return null; };

function worktree(w, args) {
  const [sub, ...rest] = args;
  const all = () => [[cwd(w), w], ...Object.entries(trees(w))].sort((a, b) => (a[0] === MAIN ? -1 : b[0] === MAIN ? 1 : a[0] < b[0] ? -1 : 1));
  if (sub === 'list') {
    const rows = all(), wide = Math.max(...rows.map(r => r[0].length));
    return rows.map(([p, t]) => `${p.padEnd(wide)} ${short(t.detached || w.branches[t.head])} ${t.detached ? '(detached HEAD)' : `[${t.head}]`}`).join('\n');
  }
  if (sub === 'add') {
    const pos = []; let name = null;
    for (let i = 0; i < rest.length; i++) { if (rest[i] === '-b') name = rest[++i]; else if (!rest[i].startsWith('-')) pos.push(rest[i]); }
    if (!pos.length) fail('usage: git worktree add <path> [-b <new-branch>] [<commit-ish>]');
    const path = absolute(w, pos[0]), made = !!name || !pos[1];
    if (path === cwd(w) || trees(w)[path] || path.startsWith(cwd(w) + '/')) fail(path.startsWith(cwd(w) + '/') ? `'${pos[0]}' is inside this project: put the second folder next to it, like ../glimmer-fix` : `fatal: '${pos[0]}' already exists`);
    if (made) {
      name = name || path.split('/').pop();
      if (w.branches[name]) fail(`fatal: a branch named '${name}' already exists`);
      const at = resolve(w, pos[1] || 'HEAD'); if (!at) fail(`fatal: invalid reference: ${pos[1]}`);
      w.branches[name] = at;
    } else {
      name = pos[1];
      if (!w.branches[name]) { if (w.tracking['origin/' + name]) { w.branches[name] = w.tracking['origin/' + name]; w.upstream[name] = 'origin/' + name; } else fail(`fatal: invalid reference: ${name}`); }
      const used = all().find(([, t]) => t.head === name && !t.detached);
      if (used) fail(`fatal: '${name}' is already used by worktree at '${used[0]}'`);
    }
    const tree = treeOf(w, w.branches[name]);
    trees(w)[path] = { files: clone(tree), index: clone(tree), head: name, detached: null, merging: null, unmerged: new Set(), picking: null, rebasing: null, bisect: null, previous: null, reflog: [] };
    return `Preparing worktree (${made ? 'new branch' : 'checking out'} '${name}')\nHEAD is now at ${short(w.branches[name])} ${first(w.commits[w.branches[name]].msg)}`;
  }
  if (sub === 'remove') {
    const name = rest.find(x => !x.startsWith('-')); if (!name) fail('usage: git worktree remove [--force] <worktree>');
    const path = absolute(w, name);
    if (path === MAIN) fail(`fatal: '${name}' is a main working tree`);
    if (path === cwd(w)) fail(`you are standing in ${name}: cd ../glimmer first`);
    const t = trees(w)[path]; if (!t) fail(`fatal: '${name}' is not a working tree`);
    const h = treeOf(w, t.detached || w.branches[t.head]);
    const dirty = [...new Set([...Object.keys(t.files), ...Object.keys(h)])].some(p => t.files[p] !== h[p] && !ignored(t, p)) || !same(t.index, h);
    if (dirty && !rest.includes('--force') && !rest.includes('-f')) fail(`fatal: '${name}' contains modified or untracked files, use --force to delete it`);
    delete trees(w)[path];
    return '';
  }
  fail('this little git knows: git worktree add PATH -b BRANCH, git worktree list, git worktree remove PATH');
}

// ------------------------------------------------------------------ hooks

const err = f => { try { return { code: 0, out: f(), err: '' }; } catch (e) { if (!(e instanceof Fail)) throw e; return { code: 1, out: '', err: e.message + '\n' }; } };
const nl = t => (t ? t.replace(/\n?$/, '\n') : '');
function command(w, name, args, stdin) {
  if (name === 'cat' && !args.length) return { code: 0, out: stdin || '', err: '' };
  if ((name === 'sh' || name === 'bash') && args[0] === '-c') return sh(w, args[1], args.slice(2));
  const own = (name.startsWith('./') ? name.slice(2) : /^(sh|bash)$/.test(name) ? args[0] : null);
  if (own != null) {
    if (w.files[own] == null) return { code: 127, out: '', err: `sh: ${name.startsWith('./') ? name : own}: No such file or directory\n` };
    const r = runProgram(w, name, args);
    return { code: r.code, out: nl(r.out), err: '' };
  }
  const r = err(() => shell(w, [name, ...args], ''));
  if (/command not found/.test(r.err)) { r.code = 127; r.err = `sh: ${name}: command not found\n`; }
  if (name === 'git' && args[0] === 'diff' && args.includes('--quiet')) r.code = r.out ? 1 : 0, r.out = '';
  r.out = nl(r.out);
  return r;
}
const sh = (w, text, args = [], extra = {}) => runSh(text, {
  args, cmd: (n, a, s) => command(w, n, a, s),
  read: f => { const p = f.replace(/^\.\//, ''); return extra[p] ?? w.files[p] ?? null; },
  write: (f, t, more) => { w.files[f] = (more ? w.files[f] || '' : '') + t; },
});
/** run one hook if there is one; { ran, code, out } */
function hook(w, name, args = [], extra = {}) {
  const dir = (w.config && w.config['core.hooksPath']) || '.git/hooks', path = `${dir}/${name}`;
  const files = dir.startsWith('.git') ? mainFiles(w) : w.files;
  if (files[path] == null) return { ran: false, code: 0, out: '' };
  if (!(w.exec || {})[path]) return { ran: false, code: 0, out: `hint: The '${path}' hook was ignored because it's not set as executable.\nhint: You can disable this warning with \`git config set advice.ignoredHook false\`.` };
  const r = sh(w, files[path], args, extra);
  (w.hookRuns = w.hookRuns || []).push({ name, code: r.code });
  return { ran: true, code: r.code, out: (r.out + r.err).replace(/\n$/, '') };
}

/** several -m make several paragraphs; -qam and friends become separate flags */
function tidyCommit(args) {
  const out = [], msgs = []; let at = -1;
  for (let i = 0; i < args.length; i++) {
    let a = args[i];
    if (/^-[anqs]*m./.test(a) && !a.startsWith('--')) { args = [...args.slice(0, i), a.slice(0, a.indexOf('m') + 1), a.slice(a.indexOf('m') + 1), ...args.slice(i + 1)]; a = args[i]; }
    if (/^-[anqs]*m$/.test(a) || a === '--message') { [...a.replace(/^--message$/, '').slice(1).replace('m', '')].forEach(c => out.push('-' + c)); if (at < 0) at = out.length; msgs.push(args[++i] ?? ''); continue; }
    if (a.startsWith('--message=')) { if (at < 0) at = out.length; msgs.push(a.slice(10)); continue; }
    if (/^-[anqs]{2,}$/.test(a)) { [...a.slice(1)].forEach(c => out.push('-' + c)); continue; }
    out.push(a);
  }
  if (msgs.length) out.splice(at, 0, '-m', msgs.join('\n\n'));
  return out;
}
const deepCommit = PRE.commit;
PRE.commit = (w, args, core) => {
  const skip = args.includes('-n') || args.includes('--no-verify');
  const a = args.filter(x => x !== '-n' && x !== '--no-verify' && x !== '-q' && x !== '--quiet'), notes = [];
  if (!skip && !w.unmerged.size) {
    const keep = clone(w.index);
    if (a.includes('-a') || a.includes('--all')) for (const p of Object.keys(w.index)) { if (w.files[p] == null) delete w.index[p]; else w.index[p] = EXT.onAdd(w, p, w.files[p]); }
    const stop = (name, r) => { w.index = keep; fail([...notes, r.out, `(the ${name} hook ended with exit status ${r.code}, so there is no commit)`].filter(Boolean).join('\n')); };
    const pre = hook(w, 'pre-commit'); if (pre.out) notes.push(pre.out);
    if (pre.code) { notes.pop(); stop('pre-commit', pre); }
    const mi = a.indexOf('-m');
    if (mi >= 0) {
      const m = hook(w, 'commit-msg', ['.git/COMMIT_EDITMSG'], { '.git/COMMIT_EDITMSG': a[mi + 1] + '\n' });
      if (m.code) stop('commit-msg', m);
      if (m.out) notes.push(m.out);
    }
  }
  w.notes = notes;
  return deepCommit(w, a, core);
};

// ------------------------------------------------------------------ log, diff, describe, clean, config

const inPath = (p, want) => want.length === 0 || want.some(x => x === '.' || p === x || p.startsWith(x.replace(/\/?$/, '/')));
const oldLog = PRE.log;
PRE.log = (w, args, core) => {
  const dash = args.indexOf('--'), paths = dash >= 0 ? args.slice(dash + 1) : [], a = dash >= 0 ? args.slice(0, dash) : [...args];
  let pick = null, grep = null, format = null, n = Infinity; const rest = [], pos = [];
  for (let i = 0; i < a.length; i++) {
    const x = a[i];
    if (x === '-S') pick = a[++i]; else if (/^-S./.test(x)) pick = x.slice(2);
    else if (x.startsWith('--grep=')) grep = x.slice(7); else if (x === '--grep') grep = a[++i];
    else if (/^--(format|pretty)=/.test(x)) format = x.replace(/^--\w+=(format:)?/, '');
    else if (x === '-n') n = +a[++i]; else if (/^-n?\d+$/.test(x)) n = +x.replace(/^-n?/, '');
    else if (x[0] !== '-') { if (w.files[x] != null && !resolve(w, x.split('..')[0])) paths.push(x); else pos.push(x); } else rest.push(x);
  }
  if (!paths.length && pick == null && grep == null && format == null && !rest.some(x => /^--(no-)?merges$|^--first-parent$|^--stat$|^-p$/.test(x)) && pos.length < 2) return oldLog(w, args, core);
  if (!headId(w)) fail(`fatal: your current branch '${w.head}' does not have any commits yet`);
  let ids = new Set(); const starts = rest.includes('--all') ? [...Object.values(w.branches), ...Object.values(w.tracking), ...Object.values(w.tags)] : [];
  let hide = new Set();
  const rev = x => resolve(w, x) || fail(`fatal: ambiguous argument '${x}': unknown revision or path not in the working tree.`);
  for (const x of pos) { const m = /^(.*?)\.\.(.*)$/.exec(x); if (m) { hide = ancestors(w, rev(m[1] || 'HEAD')); starts.push(rev(m[2] || 'HEAD')); } else starts.push(rev(x)); }
  if (!starts.length) starts.push(headId(w));
  for (const s of starts) { if (rest.includes('--first-parent')) for (let c = s; c; c = w.commits[c].parents[0]) ids.add(c); else for (const c of ancestors(w, s)) ids.add(c); }
  const count = (t, s) => String(t ?? '').split(s).length;
  const list = [...ids].filter(c => !hide.has(c)).map(c => w.commits[c]).sort((x, y) => y.n - x.n).filter(c => {
    const was = treeOf(w, c.parents[0]), all = [...new Set([...Object.keys(was), ...Object.keys(c.tree)])];
    if (rest.includes('--merges') && c.parents.length < 2) return false;
    if (rest.includes('--no-merges') && c.parents.length > 1) return false;
    if (grep != null && !new RegExp(grep).test(c.msg)) return false;
    if (paths.length && (c.parents.length > 1 || !all.some(p => was[p] !== c.tree[p] && inPath(p, paths)))) return false;
    if (pick != null && (c.parents.length > 1 || !all.some(p => inPath(p, paths) && count(was[p], pick) !== count(c.tree[p], pick)))) return false;
    return true;
  }).slice(0, n);
  return list.map(c => {
    const l = labels(w, c.id), lab = l.length ? ` (${l.join(', ')})` : '', was = treeOf(w, c.parents[0]);
    if (format != null && format !== 'oneline') return format.replace(/%(h|H|s|b|an|d|D)/g, (_, k) => ({ h: short(c.id), H: c.id, s: first(c.msg), b: c.msg.split('\n').slice(2).join('\n'), an: 'you', d: lab, D: l.join(', ') }[k]));
    const head = rest.includes('--oneline') || format === 'oneline' ? short(c.id) + lab + ' ' + first(c.msg)
      : [`commit ${c.id}${lab}`, ...(c.parents.length > 1 ? [`Merge: ${c.parents.map(short).join(' ')}`] : []), 'Author: you <you@example.com>', '', ...c.msg.split('\n').map(x => '    ' + x), ''].join('\n');
    return head + (rest.includes('--stat') ? '\n' + files(was, c.tree) + '\n' + stat(was, c.tree) : '') + (rest.includes('-p') ? '\n' + treeDiff(was, c.tree) : '');
  }).join('\n').replace(/\n$/, '');
};
function files(a, b) {
  const ps = [...new Set([...Object.keys(a), ...Object.keys(b)])].filter(p => a[p] !== b[p]).sort(), wide = Math.max(0, ...ps.map(p => p.length));
  return ps.map(p => { const d = diffLines(a[p] ?? '', b[p] ?? ''), plus = d.filter(l => l[0] === '+').length, minus = d.filter(l => l[0] === '-').length; return ` ${p.padEnd(wide)} | ${plus + minus} ${'+'.repeat(Math.min(plus, 20))}${'-'.repeat(Math.min(minus, 20))}`; }).join('\n');
}
PRE.diff = (w, args) => {
  const dash = args.indexOf('--'), a = dash >= 0 ? args.slice(0, dash) : args, flag = a.filter(x => x[0] === '-'), revs = [], paths = dash >= 0 ? args.slice(dash + 1) : [];
  for (const x of a) if (x[0] !== '-') { if (/\.\./.test(x) || resolve(w, x)) revs.push(x); else if (w.files[x] != null || w.index[x] != null || Object.keys(w.index).some(p => p.startsWith(x.replace(/\/?$/, '/')))) paths.push(x); else fail(`fatal: ambiguous argument '${x}': unknown revision or path not in the working tree.`); }
  const work = Object.fromEntries(Object.keys(w.index).filter(p => w.files[p] != null).map(p => [p, w.files[p]])), staged = flag.includes('--staged') || flag.includes('--cached');
  const rev = x => resolve(w, x || 'HEAD') || fail(`fatal: ambiguous argument '${x}': unknown revision or path not in the working tree.`);
  let from, to; const m = revs[0] && /^(.*?)(\.\.\.?)(.*)$/.exec(revs[0]);
  if (m) { const x = rev(m[1]), y = rev(m[3]); from = treeOf(w, m[2] === '...' ? mergeBase(w, x, y) : x); to = treeOf(w, y); }
  else if (revs.length === 2) { from = treeOf(w, rev(revs[0])); to = treeOf(w, rev(revs[1])); }
  else { from = revs[0] ? treeOf(w, rev(revs[0])) : staged ? headTree(w) : w.index; to = staged ? w.index : work; }
  const cut = t => Object.fromEntries(Object.entries(t).filter(([p]) => inPath(p, paths)));
  from = cut(from); to = cut(to);
  if (flag.includes('--name-only')) return [...new Set([...Object.keys(from), ...Object.keys(to)])].filter(p => from[p] !== to[p] && !(flag.some(f => f === '--diff-filter=d') && to[p] == null)).sort().join('\n');
  if (flag.includes('--stat')) return same(from, to) ? '' : files(from, to) + '\n' + stat(from, to);
  return treeDiff(from, to);
};
PRE.show = (w, args) => {
  const x = args.find(a => a[0] !== '-');
  if (!x || !/^[^:]*:./.test(x)) { if (x && !args.includes('--stat')) return undefined; const id = resolve(w, x || 'HEAD'); if (!id || !args.includes('--stat')) return undefined; const c = w.commits[id], was = treeOf(w, c.parents[0]); return `commit ${id}\nAuthor: you <you@example.com>\n\n    ${c.msg}\n\n${files(was, c.tree)}\n${stat(was, c.tree)}`; }
  const [r, p] = [x.slice(0, x.indexOf(':')), x.slice(x.indexOf(':') + 1)], id = r ? resolve(w, r) : null;
  if (r && !id) fail(`fatal: invalid object name '${r}'.`);
  const t = r ? treeOf(w, id) : w.index;
  if (t[p] == null) fail(`fatal: path '${p}' does not exist in '${r || 'the index'}'`);
  return t[p].replace(/\n$/, '');
};
PRE.push = (deep => (w, args, core) => {
  if (!args.includes('--no-verify')) {
    const r = hook(w, 'pre-push', [args.find(a => a[0] !== '-') || 'origin']);
    if (r.code) fail([r.out, `(the pre-push hook ended with exit status ${r.code}: nothing was pushed)`].filter(Boolean).join('\n'));
    w.notes = r.out ? [r.out] : [];
  }
  return deep(w, args.filter(a => a !== '--no-verify'), core);
})(PRE.push);

function describe(w, args) {
  let pat = '*'; const pos = []; let abbrev = 7;
  for (let i = 0; i < args.length; i++) { const x = args[i]; if (x === '--match') pat = args[++i]; else if (x.startsWith('--match=')) pat = x.slice(8); else if (x.startsWith('--abbrev=')) abbrev = +x.slice(9); else if (x[0] !== '-') pos.push(x); }
  const at = resolve(w, pos[0] || 'HEAD'); if (!at) fail(`fatal: Not a valid object name ${pos[0]}`);
  const re = new RegExp('^' + pat.replace(/[.+^${}()|[\]\\]/g, '\\$&').replace(/\*/g, '.*') + '$'), mine = ancestors(w, at);
  const noted = t => args.includes('--tags') || (w.commits[w.tags[t]].tagMsg || {})[t] != null;
  const c = Object.keys(w.tags).filter(t => mine.has(w.tags[t]) && re.test(t) && noted(t)).map(t => [[...mine].filter(x => !ancestors(w, w.tags[t]).has(x)).length, t]).sort((a, b) => a[0] - b[0] || (a[1] < b[1] ? 1 : -1))[0];
  if (!c) fail(Object.keys(w.tags).some(t => mine.has(w.tags[t]) && re.test(t)) ? `fatal: No annotated tags can describe '${at}'.\nHowever, there were unannotated tags: try --tags.` : 'fatal: No names found, cannot describe anything.');
  return c[0] && abbrev ? `${c[1]}-${c[0]}-g${short(at)}` : c[1];
}
function clean(w, args) {
  const dry = args.some(a => /^-\w*n/.test(a)), force = args.some(a => /^-\w*f/.test(a));
  if (!dry && !force) fail('fatal: clean.requireForce is true and -f not given: refusing to clean');
  const loose = Object.keys(w.files).filter(p => w.index[p] == null && !ignored(w, p)).sort();
  if (!dry) loose.forEach(p => delete w.files[p]);
  return loose.map(p => `${dry ? 'Would remove' : 'Removing'} ${p}`).join('\n');
}
function config(w, args) {
  const a = args.filter(x => !/^--(global|local|get)$/.test(x) && x !== 'set' && x !== 'get'), c = (w.config = w.config || {});
  if (a.length < 2) return a[0] ? c[a[0]] ?? '' : Object.entries(c).map(([k, v]) => `${k}=${v}`).join('\n');
  c[a[0]] = a[1]; return '';
}

// ------------------------------------------------------------------ filter-repo: history written again without some files

function filterRepo(w, args) {
  const paths = [], invert = args.includes('--invert-paths');
  for (let i = 0; i < args.length; i++) { if (args[i] === '--path') paths.push(args[++i]); else if (args[i].startsWith('--path=')) paths.push(args[i].slice(7)); }
  if (!paths.length) fail('this little filter-repo knows: git filter-repo --invert-paths --path FILE   (leave out --invert-paths to keep only that path)');
  if (!args.includes('--force') && !args.includes('-f')) fail('Aborting: Refusing to destructively overwrite repo history since\nthis does not look like a fresh clone.\n  (expected freshly packed repo)\nPlease operate on a fresh clone instead.  If you want to proceed\nanyway, use --force.');
  const keep = p => (invert ? !inPath(p, paths) : inPath(p, paths)), map = {}, strip = t => Object.fromEntries(Object.entries(t).filter(([p]) => keep(p)));
  const mine = new Set(); for (const id of [...Object.values(w.branches), ...Object.values(w.tags)]) for (const c of ancestors(w, id)) mine.add(c);
  for (const c of [...mine].map(id => w.commits[id]).sort((a, b) => a.n - b.n)) {
    const tree = strip(c.tree), parents = [...new Set(c.parents.map(p => map[p]).filter(Boolean))];
    if (!same(tree, c.tree) || parents.some((p, k) => p !== c.parents[k]) || parents.length !== c.parents.length) {
      if (parents.length < 2 && same(tree, parents[0] ? treeOf(w, parents[0]) : {}) && !same(c.tree, treeOf(w, c.parents[0]))) { map[c.id] = parents[0] || null; continue; }
      const id = sha256(JSON.stringify([tree, parents, c.msg, c.n, 'again'])).slice(0, 40);
      w.commits[id] = { ...c, id, tree, parents }; map[c.id] = id;
    } else map[c.id] = c.id;
  }
  for (const set of [w.branches, w.tags]) for (const k of Object.keys(set)) { if (map[set[k]]) set[k] = map[set[k]]; else delete set[k]; }
  for (const p of Object.keys(w.index)) if (!keep(p)) { delete w.index[p]; delete w.files[p]; }
  const had = w.remotes.origin; delete w.remotes.origin; w.tracking = {}; w.upstream = {}; w.stash = []; w.reflog = [];
  const onHub = new Set(Object.values(w.github.repos).flatMap(r => Object.keys(r.commits)));
  for (const id of mine) if (map[id] !== id && !onHub.has(id)) delete w.commits[id];
  return (had ? `NOTICE: Removing 'origin' remote; see 'Why is my origin removed?'\n        in the manual if you want to push back there.\n        (was ${had})\n` : '')
    + `Parsed ${mine.size} commits\nHEAD is now at ${short(headId(w))} ${first(w.commits[headId(w)].msg)}\nNew history written; now repacking/cleaning...\nCompletely finished.`;
}

// ------------------------------------------------------------------ GitHub: whose repository, protected branches

const nameOf = url => (/github\.com[/:]([\w.-]+\/[\w.-]+?)(?:\.git)?\/?$/.exec(url || '') || [])[1];
const mineOnHub = (w, repo) => repo.name.startsWith(w.github.user + '/') || repo.writers === true;
EXT.prePush = (deep => (w, gh, tip, url, ref) => {
  if (!mineOnHub(w, gh)) fail(`remote: Permission to ${gh.name}.git denied to ${w.github.user}.\nfatal: unable to access 'https://github.com/${gh.name}.git/': The requested URL returned error: 403`);
  const rule = ref && gh.protected && gh.protected[ref];
  if (rule && gh.branches[ref] !== tip) fail(`remote: error: GH006: Protected branch update failed for refs/heads/${ref}.\nremote:\nremote: - Changes must be made through a pull request.\nTo ${url}\n ! [remote rejected] ${ref} -> ${ref} (protected branch hook declined)\nerror: failed to push some refs to '${url}'`);
  return deep(w, gh, tip, url, ref);
})(EXT.prePush);

function cloneInto(w, repo, url, remote) {
  if (w.repo) fail(`you already stand in a repository (${cwd(w)}): this lesson has one project folder`);
  w.repo = true; w.remotes[remote] = url; w.head = repo.branches.main ? 'main' : Object.keys(repo.branches)[0] || 'main';
  for (const [b, id] of Object.entries(repo.branches)) w.tracking[remote + '/' + b] = id;
  Object.assign(w.tags, repo.tags);
  const id = repo.branches[w.head]; if (!id) return;
  w.branches[w.head] = id; w.upstream[w.head] = remote + '/' + w.head;
  w.files = { ...w.files, ...clone(treeOf(w, id)) }; w.index = clone(treeOf(w, id));
  w.reflog.push({ id, msg: `clone: from ${url}` });
}
/** a repository that somebody else owns, for a lesson's setup; files are its first commit */
export function theirRepo(w, name, history) {
  let id = null; const repo = { name, visibility: 'public', branches: {}, tags: {}, commits: {}, releases: [], prs: [] };
  for (const [msg, files] of history) { const tree = { ...treeOf(w, id), ...files }; id = hubCommit(w, repo, tree, id ? [id] : [], msg, name.split('/')[0]); }
  repo.branches.main = id; w.github.repos[name] = repo;
  return repo;
}
function hubCommit(w, repo, tree, parents, msg, author = WEB) {
  const id = sha256(JSON.stringify([Object.entries(tree).sort(), parents, msg, w.n, author])).slice(0, 40);
  w.commits[id] = { id, tree: clone(tree), parents, msg, n: ++w.n, author }; repo.commits[id] = true;
  return id;
}

// ------------------------------------------------------------------ pull requests

export function mergeTrees(w, baseId, oursId, theirsId) {
  const B = treeOf(w, baseId), O = treeOf(w, oursId), T = treeOf(w, theirsId), tree = {}, conflicts = [];
  for (const p of new Set([...Object.keys(B), ...Object.keys(O), ...Object.keys(T)])) { const m = merge3(B[p], O[p], T[p]); if (m.conflict) conflicts.push(p); else if (m.text != null) tree[p] = m.text; }
  return { tree, conflicts: conflicts.sort() };
}
const prs = repo => (repo.prs = repo.prs || []);
/** where the pull request stands now: its commits, whether it merges, its checks and its reviews */
export function prNow(w, repo, pr) {
  const from = w.github.repos[pr.from], base = pr.baseId || repo.branches[pr.base], head = pr.headId || (from && from.branches[pr.head]);
  const skip = ancestors(w, base), commits = head ? [...ancestors(w, head)].filter(c => !skip.has(c)).map(c => w.commits[c]).sort((a, b) => a.n - b.n) : [];
  const fork = head ? mergeBase(w, base, head) : null, m = head ? mergeTrees(w, fork, base, head) : { tree: {}, conflicts: [] };
  const checks = head && repo.ci && !m.conflicts.length ? repo.ci(m.tree, { base: treeOf(w, base), commits, pr }) : [];
  if (repo.reviewer && head && pr.author === w.github.user && !pr.draft && pr.state === 'OPEN') {
    pr.seen = pr.seen || {};
    if (!pr.seen[head]) { const r = repo.reviewer({ tree: treeOf(w, head), base: treeOf(w, fork), pr, commits }); if (r) pr.seen[head] = { by: repo.reviewerName || 'sol', state: r.ok ? 'APPROVED' : 'CHANGES_REQUESTED', body: r.body }; }
  }
  const reviews = [...(pr.reviews || []), ...((pr.seen && pr.seen[head]) ? [pr.seen[head]] : [])], lastBy = {};
  for (const r of reviews) if (r.state !== 'COMMENTED') lastBy[r.by] = r.state;
  const rule = (repo.protected || {})[pr.base] || {}, why = [];
  const yes = Object.values(lastBy).filter(s => s === 'APPROVED').length, no = Object.values(lastBy).includes('CHANGES_REQUESTED');
  if (rule.approvals && (yes < rule.approvals || no)) why.push(no ? 'a reviewer asked for changes' : `${rule.approvals} approving review${rule.approvals > 1 ? 's' : ''} required, ${yes} so far`);
  if (rule.checks && (!checks.length || checks.some(c => !c.ok))) why.push(checks.length ? 'a required check fails: ' + checks.filter(c => !c.ok).map(c => c.name).join(', ') : 'the required checks have not run');
  if (rule.upToDate && head && !isAncestor(w, base, head)) why.push(`the branch is out of date with ${pr.base}`);
  return { head, base, fork, commits, tree: m.tree, conflicts: m.conflicts, checks, reviews, blocked: why, approved: yes > 0 && !no };
}
/** a pull request by somebody else, for a lesson's setup: files changed on a new branch of the repository */
export function openPr(w, { repo = 'you/glimmer', branch, title, body = '', author = 'sol', commits, base = 'main', from }) {
  const r = w.github.repos[repo]; let id = r.branches[base];
  if (from) id = resolve(w, from) || id;
  for (const [msg, files] of commits) { const tree = { ...treeOf(w, id) }; for (const [p, t] of Object.entries(files)) { if (t == null) delete tree[p]; else tree[p] = t; } id = hubCommit(w, r, tree, [id], msg, author); }
  r.branches[branch] = id;
  const pr = { n: nextNumber(r), title, body, head: branch, base, from: repo, author, state: 'OPEN', reviews: [] };
  prs(r).push(pr); return pr;
}
const nextNumber = r => (r.nextNumber = (r.nextNumber || 0) + 1);

function ghPr(w, sub, rest) {
  const main = Object.keys(w.remotes).includes('upstream') ? 'upstream' : 'origin', repo = w.github.repos[nameOf(w.remotes[main])];
  if (!w.repo) fail('failed to run git: fatal: not a git repository (or any of the parent directories): .git');
  if (!repo) fail('no git remotes found\n(put the project on GitHub first: gh repo create, git remote add, git push)');
  const TAKES = new Set(['--title', '-t', '--body', '-b', '--base', '-B', '--head', '-H', '--subject']);
  const flag = {}, pos = [];
  for (let i = 0; i < rest.length; i++) {
    const x = rest[i], LONG = { '-t': '--title', '-b': '--body', '-B': '--base', '-H': '--head', '-s': '--squash', '-m': '--merge', '-r': '--rebase', '-d': sub === 'create' ? '--draft' : '--delete-branch', '-f': '--fill', '-a': '--approve', '-c': '--comment' };
    if (sub === 'review' && x === '-r') { flag['--request-changes'] = true; continue; }
    if (/^--\w[\w-]*=/.test(x)) { flag[x.slice(0, x.indexOf('='))] = x.slice(x.indexOf('=') + 1); continue; }
    if (TAKES.has(x)) { flag[LONG[x] || x] = rest[++i] ?? ''; continue; }
    if (x[0] === '-') flag[LONG[x] || x] = true; else pos.push(x);
  }
  const url = pr => `https://github.com/${repo.name}/pull/${pr.n}`;
  if (sub === 'list') return prs(repo).filter(p => (flag['--state'] === 'all' || pos.includes('all') ? true : p.state === 'OPEN')).reverse().map(p => `${p.n}\t${p.title}\t${p.from !== repo.name ? p.from.split('/')[0] + ':' : ''}${p.head}\t${p.draft ? 'DRAFT' : p.state}`).join('\n') || `no open pull requests in ${repo.name}`;
  if (sub === 'create') {
    const [who, bare] = /:/.test(flag['--head'] || '') ? flag['--head'].split(':') : [null, flag['--head'] || w.head];
    const origin = w.github.repos[nameOf(w.remotes.origin)], base = flag['--base'] || 'main';
    if (!origin) fail('no git remotes found');
    if (bare === base && origin === repo) fail(`head branch "${bare}" is the same as base branch "${base}", cannot create a pull request\n(make a branch for the work first: git switch -c NAME)`);
    if (!origin.branches[bare]) fail(`aborted: you must first push the current branch to a remote, or use the --head flag\n(git push -u origin ${bare})`);
    if (!repo.branches[base]) fail('pull request create failed: GraphQL: Base ref must be a branch (createPullRequest)');
    const ahead = [...ancestors(w, origin.branches[bare])].filter(c => !ancestors(w, repo.branches[base]).has(c)).map(c => w.commits[c]).sort((a, b) => a.n - b.n);
    if (!ahead.length) fail(`pull request create failed: GraphQL: No commits between ${base} and ${bare} (createPullRequest)`);
    const open = prs(repo).find(p => p.state === 'OPEN' && p.head === bare && p.from === origin.name && p.base === base);
    if (open) fail(`a pull request for branch "${bare}" into branch "${base}" already exists:\n${url(open)}`);
    let title = flag['--title'], body = flag['--body'];
    if (flag['--fill']) { title = title ?? (ahead.length === 1 ? first(ahead[0].msg) : bare.replace(/[-_/]/g, ' ')); body = body ?? (ahead.length === 1 ? ahead[0].msg.split('\n').slice(2).join('\n') : ahead.map(c => '- ' + first(c.msg)).join('\n')); }
    if (title == null || body == null) fail('must provide `--title` and `--body` (or `--fill` or `fill-first` or `--fillverbose`) when not running interactively');
    if (!title.trim()) fail("pull request create failed: GraphQL: Title can't be blank (createPullRequest)");
    const pr = { n: nextNumber(repo), title, body, head: bare, base, from: origin.name, author: w.github.user, state: 'OPEN', draft: !!flag['--draft'], reviews: [] };
    prs(repo).push(pr); prNow(w, repo, pr);
    return url(pr);
  }
  const from = nameOf(w.remotes.origin), pr = pos[0] ? prs(repo).find(p => p.n === +String(pos[0]).replace('#', '') || p.head === pos[0]) : [...prs(repo)].reverse().find(p => p.head === w.head && p.from === from);
  if (!pr) fail(pos[0] ? `GraphQL: Could not resolve to a PullRequest with the number of ${pos[0]}. (repository.pullRequest)` : `no pull requests found for branch "${w.head}"`);
  const now = prNow(w, repo, pr);
  if (sub === 'view') return [
    `${pr.title} ${repo.name}#${pr.n}`,
    `${pr.draft ? 'Draft' : pr.state[0] + pr.state.slice(1).toLowerCase()} • ${pr.author} wants to merge ${now.commits.length} commit${now.commits.length === 1 ? '' : 's'} into ${pr.base} from ${pr.head}`,
    ...(now.checks.length ? ['Checks: ' + (now.checks.every(c => c.ok) ? '✓ all passing' : `× ${now.checks.filter(c => !c.ok).length}/${now.checks.length} failing`)] : []),
    ...(now.conflicts.length ? [`× This branch has conflicts that must be resolved: ${now.conflicts.join(', ')}`] : []),
    '', pr.body || 'No description provided', ...now.reviews.flatMap(r => ['', `${r.by} (${r.state[0] + r.state.slice(1).toLowerCase().replace('_', ' ')})`, '  ' + r.body]), '', `View this pull request on GitHub: ${url(pr)}`].join('\n');
  if (sub === 'diff') return treeDiff(treeOf(w, now.fork), treeOf(w, now.head));
  if (sub === 'checks') return now.checks.length ? (now.checks.some(c => !c.ok) ? 'Some checks were not successful\n' : 'All checks were successful\n') + `${now.checks.filter(c => !c.ok).length} failing, ${now.checks.filter(c => c.ok).length} successful, 0 skipped, and 0 pending checks\n\n` + now.checks.map(c => `${c.ok ? '✓' : 'X'}  ${c.name}${c.says ? '   ' + c.says : ''}`).join('\n') : now.conflicts.length ? `no checks reported: the pull request conflicts with ${pr.base}` : `no checks reported on the '${pr.head}' branch`;
  if (sub === 'checkout') {
    if (w.branches[pr.head]) fail(`this little gh won't move your own branch ${pr.head}`);
    moveTo(w, headTree(w), treeOf(w, now.head), 'checkout');
    w.branches[pr.head] = now.head; w.previous = w.head; w.head = pr.head; w.detached = null; w.tracking['origin/' + pr.head] = now.head; w.upstream[pr.head] = 'origin/' + pr.head;
    w.reflog.push({ id: now.head, msg: `checkout: moving from ${w.previous} to ${pr.head}` });
    return `branch '${pr.head}' set up to track 'origin/${pr.head}'.\nSwitched to a new branch '${pr.head}'`;
  }
  if (sub === 'review') {
    const kind = flag['--approve'] ? 'APPROVED' : flag['--request-changes'] ? 'CHANGES_REQUESTED' : flag['--comment'] ? 'COMMENTED' : fail('--approve, --request-changes, or --comment required when not running interactively');
    if (pr.author === w.github.user && kind !== 'COMMENTED') fail(`failed to create review: GraphQL: Review Can not ${kind === 'APPROVED' ? 'approve' : 'request changes on'} your own pull request (addPullRequestReview)`);
    if (kind !== 'APPROVED' && !flag['--body']) fail('body cannot be blank for ' + (kind === 'COMMENTED' ? 'comment' : 'request-changes') + ' review');
    pr.reviews.push({ by: w.github.user, state: kind, body: flag['--body'] || '', at: now.head });
    return kind === 'APPROVED' ? `✓ Approved pull request ${repo.name}#${pr.n}` : kind === 'COMMENTED' ? `- Reviewed pull request ${repo.name}#${pr.n}` : `+ Requested changes to pull request ${repo.name}#${pr.n}`;
  }
  if (sub === 'ready') { pr.draft = false; prNow(w, repo, pr); return `✓ Pull request ${repo.name}#${pr.n} is marked as "ready for review"`; }
  if (sub === 'edit') { if (flag['--title'] != null) pr.title = flag['--title']; if (flag['--body'] != null) pr.body = flag['--body']; return url(pr); }
  if (sub === 'close') { pr.state = 'CLOSED'; pr.headId = now.head; pr.baseId = now.base; return `✓ Closed pull request ${repo.name}#${pr.n} (${pr.title})`; }
  if (sub === 'merge') {
    const how = ['--squash', '--merge', '--rebase'].filter(k => flag[k]);
    if (pr.state !== 'OPEN') fail(`! Pull request ${repo.name}#${pr.n} was already ${pr.state.toLowerCase()}`);
    if (!mineOnHub(w, repo)) fail(`GraphQL: ${w.github.user} does not have the correct permissions to execute \`MergePullRequest\` (mergePullRequest)\n(it isn't your repository: its owner decides)`);
    if (how.length !== 1) fail(how.length ? 'only one of --merge, --rebase, or --squash can be enabled' : '--merge, --rebase, or --squash required when not running interactively');
    if (pr.draft) fail('GraphQL: Pull Request is still a draft (mergePullRequest)');
    if (now.conflicts.length) fail(`X Pull request ${repo.name}#${pr.n} is not mergeable: the merge commit cannot be cleanly created.\n(conflicts in ${now.conflicts.join(', ')})`);
    if (now.blocked.length) fail(`X Pull request ${repo.name}#${pr.n} is not mergeable: the base branch policy prohibits the merge.\n(${now.blocked.join('; ')})`);
    if (repo.allow && !repo.allow.includes(how[0].slice(2))) fail(`GraphQL: ${{ '--merge': 'Merge commits', '--squash': 'Squash merges', '--rebase': 'Rebase merges' }[how[0]]} are not allowed on this repository. (mergePullRequest)`);
    if (how[0] === '--squash') repo.branches[pr.base] = hubCommit(w, repo, now.tree, [now.base], `${flag['--subject'] || pr.title} (#${pr.n})${flag['--body'] || now.commits.length < 2 ? (flag['--body'] ? '\n\n' + flag['--body'] : '') : '\n\n' + now.commits.map(c => '* ' + first(c.msg)).join('\n\n')}`);
    else if (how[0] === '--merge') repo.branches[pr.base] = hubCommit(w, repo, now.tree, [now.base, now.head], `Merge pull request #${pr.n} from ${pr.from.split('/')[0]}/${pr.head}\n\n${pr.title}`);
    else {
      let at = now.base;
      for (const c of now.commits.filter(x => x.parents.length < 2)) { const m = mergeTrees(w, c.parents[0], at, c.id); if (m.conflicts.length) fail('GraphQL: Rebase failed (mergePullRequest)'); if (!same(m.tree, treeOf(w, at))) at = hubCommit(w, repo, m.tree, [at], c.msg); }
      repo.branches[pr.base] = at;
    }
    for (const c of now.commits) repo.commits[c.id] = true;
    Object.assign(pr, { state: 'MERGED', headId: now.head, baseId: now.base, how: how[0].slice(2), mergedAs: repo.branches[pr.base] });
    const out = [`✓ ${{ '--squash': 'Squashed and merged', '--merge': 'Merged', '--rebase': 'Rebased and merged' }[how[0]]} pull request ${repo.name}#${pr.n} (${pr.title})`];
    if (flag['--delete-branch']) {
      const there = w.github.repos[pr.from];
      if (w.branches[pr.head] && w.head === pr.head) {
        moveTo(w, headTree(w), treeOf(w, w.branches[pr.base]), 'checkout'); w.head = pr.base;
        w.reflog.push({ id: headId(w), msg: `checkout: moving from ${pr.head} to ${pr.base}` });
        out.push('$ git pull', shell(w, ['git', 'pull'], ''));
        delete w.branches[pr.head]; delete w.upstream[pr.head]; out.push(`✓ Deleted local branch ${pr.head} and switched to branch ${pr.base}`);
      } else if (w.branches[pr.head]) { delete w.branches[pr.head]; out.push(`✓ Deleted local branch ${pr.head}`); }
      delete there.branches[pr.head]; delete w.tracking['origin/' + pr.head]; out.push(`✓ Deleted remote branch ${pr.head}`);
    }
    return out.join('\n');
  }
  fail(`unknown command "pr ${sub || ''}" for "gh"\n(this little gh knows: gh pr create, list, view, diff, checks, checkout, review, ready, edit, merge, close)`);
}

EXT.gh = (deep => (w, a, remoteRepo) => {
  const [what, sub, ...rest] = a;
  if (what === 'pr') return ghPr(w, sub, rest);
  if (what === 'repo' && sub === 'fork') {
    const name = rest.find(x => x[0] !== '-'), up = w.github.repos[name];
    if (!up) fail(`GraphQL: Could not resolve to a Repository with the name '${name}'. (repository)`);
    if (name.startsWith(w.github.user + '/')) fail(`failed to fork: ${name} is already yours`);
    const mine = w.github.user + '/' + name.split('/')[1];
    if (!w.github.repos[mine]) w.github.repos[mine] = { name: mine, visibility: 'public', parent: name, branches: { ...up.branches }, tags: {}, commits: { ...up.commits }, releases: [], prs: [] };
    if (!rest.includes('--clone')) return `✓ Created fork ${mine}`;
    cloneInto(w, w.github.repos[mine], `https://github.com/${mine}.git`, 'origin');
    w.remotes.upstream = `https://github.com/${name}.git`;
    for (const [b, id] of Object.entries(up.branches)) w.tracking['upstream/' + b] = id;
    return `✓ Created fork ${mine}\nCloning into '${name.split('/')[1]}'...\n✓ Cloned fork\n(origin is your copy, upstream is ${name})`;
  }
  return deep(w, a, remoteRepo);
})(EXT.gh);

// ------------------------------------------------------------------ plugging in

EXT.around = (deep => (w, args, core) => {
  if (args[0] === '-C' && trees(w)[absolute(w, args[1] || '')] ) { const back = cwd(w); enter(w, absolute(w, args[1])); try { return EXT.around(w, args.slice(2), core); } finally { enter(w, back); } }
  if (args[0] === 'clone') { const url = args.slice(1).find(x => x[0] !== '-'), repo = w.github.repos[nameOf(url)]; if (!repo) fail(`remote: Repository not found.\nfatal: repository '${url}' not found`); cloneInto(w, repo, url, 'origin'); return `Cloning into '${repo.name.split('/')[1]}'...`; }
  if (args[0] === 'branch' && args.some(x => /^(-d|-D|--delete)$/.test(x))) for (const b of args.slice(1)) if (w.branches[b] && EXT.elsewhere(w, b)) fail(`error: cannot delete branch '${b}' used by worktree at '${EXT.elsewhere(w, b)}'`);
  w.notes = null;
  if (args[0] === 'commit') args = ['commit', ...tidyCommit(args.slice(1))];
  let out = deep(w, args, core);
  if (args[0] === 'commit') out = out.replace(/^(\[[^\]]+\] [^\n]*)\n(?:(?! \d+ files? changed)[^\n]*\n)+/, '$1\n');
  return w.notes && w.notes.length ? w.notes.join('\n') + '\n' + out : out;
})(EXT.around);
Object.assign(EXT.git, { worktree, describe, clean, config, 'filter-repo': filterRepo });
Object.assign(EXT.shell, {
  cd(w, args) {
    const path = absolute(w, args[0] || '~');
    if (path === cwd(w)) return '';
    if (trees(w)[path]) { enter(w, path); return ''; }
    if (w.remotes.origin && nameOf(w.remotes.origin).split('/')[1] === String(args[0]).replace(/\/$/, '')) return '';   // the folder a clone just made
    if (Object.keys(w.files).some(p => p.startsWith(path.slice(cwd(w).length + 1) + '/')) && path.startsWith(cwd(w) + '/')) fail(`this pretend Terminal stays at the top of a project: write the folder in the name instead, like ${args[0].replace(/\/$/, '')}/FILE`);
    fail(`cd: no such file or directory: ${args[0]}\n(this pretend Terminal knows the project's own folder and its worktrees)`);
  },
  printf(w, args) { let k = 1; return (args[0] || '').replace(/\\n/g, '\n').replace(/\\t/g, '\t').replace(/%s/g, () => args[k++] ?? '').replace(/%%/g, '%').replace(/\n$/, ''); },
  chmod(w, args) {
    const mode = args[0], on = /^(\+x|u\+x|a\+x|7[0-7]{2})$/.test(mode), off = /^(-x|a-x|6[0-7]{2})$/.test(mode);
    if (args.length < 2 || (!on && !off)) fail('usage: chmod +x FILE   (+x: allowed to run as a program, -x: not)');
    for (const f of args.slice(1)) { if (w.files[f] == null) fail(`chmod: ${f}: No such file or directory`); (w.exec = w.exec || {})[f] = on; }
    return '';
  },
});
EXT.pipeline = {
  test: line => /[|;&]|\$\(/.test(line) && hasOps(line),
  run(w, line) { const r = sh(w, line); return { code: r.code, out: (r.out + r.err).replace(/\n$/, ''), say: r.err.trim() || null }; },
};
export { hook, runScript, makeCommit, setHead };
