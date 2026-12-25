// A tiny git, in JavaScript, with a pretend GitHub next to it. No DOM, no real files, no network:
// everything lives in one object (a "world"), so you can try anything and break nothing.
//
//   const w = world()                    an empty folder, not yet a repository
//   const r = runScript(w, text)         run shell lines: echo, cat, ls, rm, git ..., gh ..., zip, shasum
//                                        -> { ok, output, error, line }   (stops at the first failure, like set -e)
//   graph(w)                             the commits, laid out for drawing
//
// What it does like real git: commits are snapshots with a fingerprint id; the index (staging area);
// branches are names pointing at commits; HEAD; fast-forward and three-way merges with conflict
// markers; tags; .gitignore; remotes with push / fetch / pull and the "rejected (fetch first)" refusal.
// What it skips: directories as such, real dates. The deep chapter's commands (objects, reset, stash,
// cherry-pick, revert, rebase, reflog, bisect, submodules, line endings) live in git-deep.js, which
// plugs itself in through EXT below.
import { sha256, utf8 } from './sha.js';

export function world() {
  return {
    repo: false, files: {}, index: {}, commits: {}, n: 0, branches: {}, head: 'main', tags: {},
    merging: null, unmerged: new Set(), remotes: {}, tracking: {}, upstream: {},
    github: { user: 'you', repos: {} },
    detached: null, reflog: [], stash: [],
  };
}

/** where git-deep.js plugs in: more git commands, more shell commands, and a wrapper around every git call */
export const EXT = { git: {}, shell: {}, around: null, prePush: null, onAdd: null };

// ------------------------------------------------------------------ small helpers

export const clone = o => JSON.parse(JSON.stringify(o));
export const same = (a, b) => JSON.stringify(sortKeys(a)) === JSON.stringify(sortKeys(b));
function sortKeys(o) { const r = {}; for (const k of Object.keys(o || {}).sort()) r[k] = o[k]; return r; }
export const short = id => (id || '').slice(0, 7);
const lines = t => (t === '' ? [] : t.replace(/\n$/, '').split('\n'));

export function headId(w) { return w.detached || w.branches[w.head] || null; }
/** move HEAD (and the branch it is on, unless HEAD is detached) to a commit */
export function setHead(w, id) { if (w.detached) w.detached = id; else w.branches[w.head] = id; }
export function treeOf(w, id) { return id ? w.commits[id].tree : {}; }
export const headTree = w => treeOf(w, headId(w));

/** every commit reachable from id (itself included) */
export function ancestors(w, id) {
  const seen = new Set(), todo = id ? [id] : [];
  while (todo.length) { const c = todo.pop(); if (!c || seen.has(c) || !w.commits[c]) continue; seen.add(c); todo.push(...w.commits[c].parents); }
  return seen;
}
export const isAncestor = (w, a, b) => !!a && ancestors(w, b).has(a);
export function mergeBase(w, a, b) {
  const A = ancestors(w, a);
  let best = null;
  for (const c of ancestors(w, b)) if (A.has(c) && (!best || w.commits[c].n > w.commits[best].n)) best = c;
  return best;
}
/** resolve a name: branch, tag, origin/x, a commit id (or its start), HEAD, HEAD~n */
export function resolve(w, name) {
  if (!name) return null;
  const at = /^(?:HEAD)?@\{(\d+)\}$/.exec(name);
  if (at) { const e = w.reflog[w.reflog.length - 1 - +at[1]]; return e ? e.id : null; }
  const hat = /^(.*)\^$/.exec(name);
  if (hat) { const id = resolve(w, hat[1]); return id ? w.commits[id].parents[0] || null : null; }
  const m = /^(.*)~(\d+)$/.exec(name);
  if (m) { let id = resolve(w, m[1]); for (let i = 0; i < +m[2] && id; i++) id = w.commits[id].parents[0] || null; return id; }
  if (name === 'HEAD') return headId(w);
  if (w.branches[name]) return w.branches[name];
  if (w.tags[name]) return w.tags[name];
  if (w.tracking[name]) return w.tracking[name];
  if (/^[0-9a-f]{4,40}$/.test(name)) { const hit = Object.keys(w.commits).filter(k => k.startsWith(name)); if (hit.length === 1) return hit[0]; }
  return null;
}

/** .gitignore: one pattern a line; "dir/" is a folder, * matches within a name, # is a comment */
export function ignored(w, path) {
  const text = w.files['.gitignore'];
  if (text == null) return false;
  for (let p of text.split('\n')) {
    p = p.trim();
    if (!p || p.startsWith('#')) continue;
    if (p.endsWith('/')) { const d = p.replace(/^\//, ''); if (path.startsWith(d) || path.includes('/' + d)) return true; continue; }
    const re = new RegExp('^' + p.replace(/^\//, '').replace(/[.+^${}()|[\]\\]/g, '\\$&').replace(/\*/g, '[^/]*').replace(/\?/g, '[^/]') + '$');
    if (re.test(path) || (!p.includes('/') && re.test(path.split('/').pop()))) return true;
  }
  return false;
}

/** split a shell line into words: quotes keep spaces, > and >> are words of their own */
export function words(line) {
  const out = []; let cur = null, i = 0;
  while (i < line.length) {
    const ch = line[i];
    if (ch === '"' || ch === "'") {
      const end = line.indexOf(ch, i + 1);
      if (end < 0) throw new Error(`a ${ch} quote is opened but never closed`);
      cur = (cur || '') + line.slice(i + 1, end); i = end + 1; continue;
    }
    if (ch === '#' && cur === null) break;                      // a comment, like this one
    if (/\s/.test(ch)) { if (cur !== null) out.push(cur); cur = null; i++; continue; }
    if (ch === '>') { if (cur !== null) out.push(cur); cur = null; if (line[i + 1] === '>') { out.push('>>'); i += 2; } else { out.push('>'); i++; } continue; }
    cur = (cur || '') + ch; i++;
  }
  if (cur !== null) out.push(cur);
  return out;
}

// ------------------------------------------------------------------ diff (line by line, longest common part)

export function diffLines(a, b) {
  const A = lines(a), B = lines(b), n = A.length, m = B.length;
  const L = Array.from({ length: n + 1 }, () => new Int32Array(m + 1));
  for (let i = n - 1; i >= 0; i--) for (let j = m - 1; j >= 0; j--) L[i][j] = A[i] === B[j] ? L[i + 1][j + 1] + 1 : Math.max(L[i + 1][j], L[i][j + 1]);
  const out = []; let i = 0, j = 0;
  while (i < n || j < m) {
    if (i < n && j < m && A[i] === B[j]) { out.push(' ' + A[i]); i++; j++; }
    else if (i < n && (j >= m || L[i + 1][j] >= L[i][j + 1])) out.push('-' + A[i++]);
    else out.push('+' + B[j++]);
  }
  return out;
}
function fileDiff(path, a, b) {
  if (a === b) return '';
  const d = diffLines(a ?? '', b ?? '');
  return [`diff --git a/${path} b/${path}`, a == null ? '--- /dev/null' : `--- a/${path}`, b == null ? '+++ /dev/null' : `+++ b/${path}`, ...d].join('\n');
}
export function treeDiff(from, to) {
  const paths = [...new Set([...Object.keys(from), ...Object.keys(to)])].sort();
  return paths.map(p => fileDiff(p, from[p], to[p])).filter(Boolean).join('\n');
}
export function stat(from, to) {
  let files = 0, ins = 0, del = 0;
  for (const p of new Set([...Object.keys(from), ...Object.keys(to)])) {
    if (from[p] === to[p]) continue;
    files++;
    for (const l of diffLines(from[p] ?? '', to[p] ?? '')) { if (l[0] === '+') ins++; else if (l[0] === '-') del++; }
  }
  return ` ${files} file${files === 1 ? '' : 's'} changed` + (ins ? `, ${ins} insertion${ins === 1 ? '' : 's'}(+)` : '') + (del ? `, ${del} deletion${del === 1 ? '' : 's'}(-)` : '');
}

// ------------------------------------------------------------------ three-way merge of one file

export function merge3(base, ours, theirs, name) {
  if (ours === theirs) return { text: ours };
  if (ours === base) return { text: theirs };
  if (theirs === base) return { text: ours };
  if (ours == null || theirs == null) return { conflict: true, text: ours ?? theirs };   // changed on one side, deleted on the other
  const B = lines(base ?? ''), O = lines(ours), T = lines(theirs);
  if (base != null && B.length === O.length && B.length === T.length) {        // the same lines, edited: merge line by line
    const out = []; let conflict = false;
    for (let i = 0; i < B.length; i++) {
      if (O[i] === T[i] || T[i] === B[i]) out.push(O[i]);
      else if (O[i] === B[i]) out.push(T[i]);
      else { conflict = true; out.push('<<<<<<< HEAD', O[i], '=======', T[i], '>>>>>>> ' + name); }
    }
    return { text: out.join('\n') + '\n', conflict };
  }
  return { conflict: true, text: ['<<<<<<< HEAD', ...O, '=======', ...T, '>>>>>>> ' + name].join('\n') + '\n' };
}

// ------------------------------------------------------------------ the commands

export class Fail extends Error {}
export const fail = m => { throw new Fail(m); };
export const needRepo = w => { if (!w.repo) fail('fatal: not a git repository (or any of the parent directories): .git\n(make one first: git init)'); };

export function makeCommit(w, msg, parents) {
  const tree = clone(w.index);
  const id = sha256(JSON.stringify([sortKeys(tree), parents, msg, w.n])).slice(0, 40);
  w.commits[id] = { id, tree, parents, msg, n: ++w.n, author: 'you' };
  return id;
}

/** move the working folder and index from one snapshot to another (what switch and merge do) */
export function moveTo(w, from, to, what) {
  const paths = [...new Set([...Object.keys(from), ...Object.keys(to)])];
  const blocked = paths.filter(p => from[p] !== to[p] && (w.files[p] !== from[p] || w.index[p] !== from[p]));
  if (blocked.length) fail(`error: Your local changes to the following files would be overwritten by ${what}:\n\t${blocked.join('\n\t')}\nPlease commit your changes before you ${what === 'merge' ? 'merge' : 'switch branches'}.`);
  for (const p of paths) {
    if (from[p] === to[p]) continue;
    if (to[p] == null) { delete w.files[p]; delete w.index[p]; } else { w.files[p] = to[p]; w.index[p] = to[p]; }
  }
}

function status(w) {
  const head = headTree(w), out = [w.detached ? `HEAD detached at ${short(w.detached)}` : `On branch ${w.head}`];
  if (!headId(w)) out.push('', 'No commits yet');
  const staged = [], unstaged = [], untracked = [];
  for (const p of [...new Set([...Object.keys(head), ...Object.keys(w.index)])].sort())
    if (head[p] !== w.index[p]) staged.push((head[p] == null ? 'new file:   ' : w.index[p] == null ? 'deleted:    ' : 'modified:   ') + p);
  for (const p of [...new Set([...Object.keys(w.index), ...Object.keys(w.files)])].sort()) {
    if (w.index[p] == null) { if (w.files[p] != null && !ignored(w, p)) untracked.push(p); continue; }
    if (w.files[p] == null) unstaged.push('deleted:    ' + p);
    else if (w.files[p] !== w.index[p]) unstaged.push((w.unmerged.has(p) ? 'both modified:   ' : 'modified:   ') + p);
  }
  if (w.merging) out.push('', 'You have unmerged paths.', '  (fix conflicts and run "git commit")');
  if (staged.length) out.push('', 'Changes to be committed:', ...staged.map(s => '\t' + s));
  if (unstaged.length) out.push('', 'Changes not staged for commit:', '  (use "git add <file>..." to update what will be committed)', ...unstaged.map(s => '\t' + s));
  if (untracked.length) out.push('', 'Untracked files:', '  (use "git add <file>..." to include in what will be committed)', ...untracked.map(s => '\t' + s));
  if (!staged.length && !unstaged.length) out.push(untracked.length ? '\nnothing added to commit but untracked files present (use "git add" to track)' : '\nnothing to commit, working tree clean');
  return out.join('\n');
}

export function labels(w, id) {
  const l = [];
  if (w.detached && w.detached === id) l.push('HEAD');
  for (const [b, c] of Object.entries(w.branches)) if (c === id) l.push(b === w.head && !w.detached ? 'HEAD -> ' + b : b);
  l.sort((a, b) => (b.startsWith('HEAD') ? 1 : 0) - (a.startsWith('HEAD') ? 1 : 0));
  for (const [t, c] of Object.entries(w.tracking)) if (c === id) l.push(t);
  for (const [t, c] of Object.entries(w.tags)) if (c === id) l.push('tag: ' + t);
  return l;
}

function log(w, args) {
  const oneline = args.includes('--oneline'), all = args.includes('--all');
  const starts = all ? [...Object.values(w.branches), ...Object.values(w.tracking)] : [resolve(w, args.find(a => !a.startsWith('-')) || 'HEAD')];
  if (!headId(w) && !all) fail(`fatal: your current branch '${w.head}' does not have any commits yet`);
  const ids = new Set(); for (const s of starts) for (const c of ancestors(w, s)) ids.add(c);
  const list = [...ids].map(i => w.commits[i]).sort((a, b) => b.n - a.n);
  return list.map(c => {
    const l = labels(w, c.id), lab = l.length ? ` (${l.join(', ')})` : '';
    if (oneline) return short(c.id) + lab + ' ' + c.msg.split('\n')[0];
    return [`commit ${c.id}${lab}`, ...(c.parents.length > 1 ? [`Merge: ${c.parents.map(short).join(' ')}`] : []), `Author: you <you@example.com>`, '', ...c.msg.split('\n').map(l => '    ' + l), ''].join('\n');
  }).join('\n').replace(/\n$/, '');
}

function parseRemoteUrl(url) {
  const m = /github\.com[/:]([\w.-]+)\/([\w.-]+?)(?:\.git)?\/?$/.exec(url || '');
  return m ? m[1] + '/' + m[2] : null;
}
export function remoteRepo(w, name = 'origin') {
  const url = w.remotes[name];
  if (!url) fail(`fatal: '${name}' does not appear to be a git repository\nfatal: Could not read from remote repository.\n(add one: git remote add ${name} https://github.com/${w.github.user}/NAME.git)`);
  const gh = w.github.repos[parseRemoteUrl(url)];
  if (!gh) fail(`remote: Repository not found.\nfatal: repository '${url}' not found`);
  return { url, gh };
}

function push(w, args) {
  const pos = args.filter(a => !a.startsWith('-'));
  const tagsToo = args.includes('--tags'), follow = args.includes('--follow-tags'), setUp = args.includes('-u') || args.includes('--set-upstream');
  const lease = args.includes('--force-with-lease');
  if (args.includes('--force') || args.includes('-f')) fail('This little git doesn\'t do --force: on GitHub it throws away other people\'s (or your other computer\'s) commits. Pull first instead.');
  const remote = pos[0] || 'origin';
  const { url, gh } = remoteRepo(w, remote);
  let refs = pos.slice(1);
  if (!refs.length && !tagsToo) {
    if (!headId(w)) fail(`error: src refspec ${w.head} does not match any\n(nothing to push yet: make a commit first)`);
    if (!w.upstream[w.head] && !setUp) fail(`fatal: The current branch ${w.head} has no upstream branch.\nTo push the current branch and set the remote as upstream, use\n\n    git push --set-upstream origin ${w.head}\n\n(or the short way: git push -u origin ${w.head})`);
    refs = [w.head];
  }
  const out = [`To ${url}`];
  for (const ref of refs) {
    if (w.branches[ref]) {
      const mine = w.branches[ref], theirs = gh.branches[ref];
      if (lease && theirs && theirs !== mine && !isAncestor(w, theirs, mine) && theirs !== w.tracking[remote + '/' + ref])
        fail(`To ${url}\n ! [rejected]        ${ref} -> ${ref} (stale info)\nerror: failed to push some refs to '${url}'\n(GitHub's ${ref} has moved since your last fetch: someone else pushed. The lease protected their work; fetch and look before you try again.)`);
      if (EXT.prePush) EXT.prePush(w, gh, mine, url);
      const forced = lease && theirs && theirs !== mine && !isAncestor(w, theirs, mine);
      if (forced) out.push(` + ${short(theirs)}...${short(mine)} ${ref} -> ${ref} (forced update)`);
      else if (theirs && theirs !== mine && !isAncestor(w, theirs, mine)) {
        out.push(` ! [rejected]        ${ref} -> ${ref} (fetch first)`, `error: failed to push some refs to '${url}'`,
          `hint: Updates were rejected because the remote contains work that you do not`, `hint: have locally. Integrate the remote changes (e.g.`, `hint: 'git pull') before pushing again.`);
        fail(out.join('\n'));
      }
      if (!forced) out.push(theirs === mine ? `   ${short(mine)}  ${ref} -> ${ref} (up to date)` : theirs ? `   ${short(theirs)}..${short(mine)}  ${ref} -> ${ref}` : ` * [new branch]      ${ref} -> ${ref}`);
      gh.branches[ref] = mine; w.tracking[remote + '/' + ref] = mine;
      for (const c of ancestors(w, mine)) gh.commits[c] = true;
      if (setUp && !w.upstream[ref]) { w.upstream[ref] = remote + '/' + ref; out.push(`branch '${ref}' set up to track '${remote}/${ref}'.`); }
    } else if (w.tags[ref]) pushTag(w, gh, ref, out);
    else fail(`error: src refspec ${ref} does not match any\nerror: failed to push some refs to '${url}'`);
  }
  if (tagsToo || follow) for (const t of Object.keys(w.tags).sort()) if (gh.tags[t] !== w.tags[t] && (tagsToo || gh.commits[w.tags[t]])) pushTag(w, gh, t, out);
  return out.join('\n');
}
function pushTag(w, gh, t, out) {
  if (gh.tags[t] && gh.tags[t] !== w.tags[t]) fail(` ! [rejected]        ${t} -> ${t} (already exists)\n(that tag already means another commit on GitHub: make a new version instead of moving an old one)`);
  if (gh.tags[t] === w.tags[t]) return;
  gh.tags[t] = w.tags[t];
  for (const c of ancestors(w, w.tags[t])) gh.commits[c] = true;
  out.push(` * [new tag]         ${t} -> ${t}`);
}

function fetch(w, remote = 'origin') {
  const { url, gh } = remoteRepo(w, remote);
  const out = [];
  for (const [b, id] of Object.entries(gh.branches)) {
    const was = w.tracking[remote + '/' + b];
    if (was !== id) out.push(was ? `   ${short(was)}..${short(id)}  ${b}       -> ${remote}/${b}` : ` * [new branch]      ${b}       -> ${remote}/${b}`);
    w.tracking[remote + '/' + b] = id;
  }
  for (const [t, id] of Object.entries(gh.tags)) if (!w.tags[t]) { w.tags[t] = id; out.push(` * [new tag]         ${t}       -> ${t}`); }
  return out.length ? `From ${url}\n` + out.join('\n') : '';
}

function doMerge(w, name, label = name) {
  const theirs = resolve(w, name);
  if (!theirs) fail(`merge: ${name} - not something we can merge`);
  const ours = headId(w);
  if (w.merging) fail('error: Merging is not possible because you have unmerged files.\nhint: Fix them up in the work tree, and then use \'git add <file>\'\nhint: as appropriate to mark resolution and make a commit.');
  if (isAncestor(w, theirs, ours)) return 'Already up to date.';
  if (!ours || isAncestor(w, ours, theirs)) {
    const from = headTree(w), to = treeOf(w, theirs);
    moveTo(w, from, to, 'merge');
    setHead(w, theirs);
    return `Updating ${short(ours)}..${short(theirs)}\nFast-forward\n${stat(from, to)}`;
  }
  const base = treeOf(w, mergeBase(w, ours, theirs)), O = headTree(w), T = treeOf(w, theirs);
  const dirty = Object.keys({ ...w.files, ...w.index }).filter(p => (w.files[p] !== O[p] || w.index[p] !== O[p]) && T[p] !== O[p] && !ignored(w, p) && (O[p] != null || w.index[p] != null));
  if (dirty.length) fail(`error: Your local changes to the following files would be overwritten by merge:\n\t${dirty.join('\n\t')}\nPlease commit your changes before you merge.`);
  const out = [], conflicts = [];
  for (const p of [...new Set([...Object.keys(base), ...Object.keys(O), ...Object.keys(T)])].sort()) {
    const m = merge3(base[p], O[p], T[p], label);
    if (O[p] !== T[p] && base[p] != null && O[p] !== base[p] && T[p] !== base[p]) out.push('Auto-merging ' + p);
    if (m.conflict) { conflicts.push(p); w.files[p] = m.text; out.push('CONFLICT (content): Merge conflict in ' + p); continue; }
    if (m.text == null) { delete w.files[p]; delete w.index[p]; } else { w.files[p] = m.text; w.index[p] = m.text; }
  }
  if (conflicts.length) {
    w.merging = { theirs, name: label }; conflicts.forEach(p => w.unmerged.add(p));
    out.push('Automatic merge failed; fix conflicts and then commit the result.');
    return out.join('\n');          // git says this with exit code 1; here the script goes on so you can fix it
  }
  const id = makeCommit(w, `Merge branch '${label}'`, [ours, theirs]);
  setHead(w, id);
  return out.concat("Merge made by the 'ort' strategy.", stat(O, w.index)).join('\n');
}

function git(w, a) {
  const cmd = a[0], args = a.slice(1);
  if (!cmd) return 'usage: git <command> [<args>]\n(try git init, git status, git add, git commit -m "...", git log)';
  if (cmd === 'init') {
    if (w.repo) return 'Reinitialized existing Git repository in ./.git/';
    w.repo = true; w.head = args.includes('-b') ? args[args.indexOf('-b') + 1] : 'main';
    return 'Initialized empty Git repository in ./.git/';
  }
  if (cmd === '--version' || cmd === 'version') return 'git version 2.47.1 (a small one, made of JavaScript)';
  needRepo(w);
  switch (cmd) {
    case 'status': return status(w);
    case 'add': {
      if (!args.length) fail('Nothing specified, nothing added.\nhint: Maybe you wanted to say \'git add .\'?');
      const all = args.some(x => x === '.' || x === '-A' || x === '--all');
      const paths = all ? [...new Set([...Object.keys(w.files), ...Object.keys(w.index)])] : args;
      for (const p of paths) {
        if (w.files[p] != null) {
          if (ignored(w, p) && w.index[p] == null) { if (all) continue; fail(`The following paths are ignored by one of your .gitignore files:\n${p}\nhint: Use -f if you really want to add them.`); }
          w.index[p] = EXT.onAdd ? EXT.onAdd(w, p, w.files[p]) : w.files[p]; w.unmerged.delete(p);
        } else if (w.index[p] != null) { delete w.index[p]; w.unmerged.delete(p); }
        else if (!all) fail(`fatal: pathspec '${p}' did not match any files`);
      }
      return '';
    }
    case 'rm': {
      const p = args.filter(x => !x.startsWith('-'))[0];
      if (w.index[p] == null) fail(`fatal: pathspec '${p}' did not match any files`);
      delete w.index[p]; if (!args.includes('--cached')) delete w.files[p];
      return `rm '${p}'`;
    }
    case 'restore': {
      const staged = args.includes('--staged'), ps = args.filter(x => !x.startsWith('-'));
      if (!ps.length) fail('fatal: you must specify path(s) to restore');
      for (const p of ps) {
        if (staged) { const h = headTree(w)[p]; if (h == null) delete w.index[p]; else w.index[p] = h; }
        else { if (w.index[p] == null) fail(`error: pathspec '${p}' did not match any file(s) known to git`); w.files[p] = w.index[p]; }
      }
      return '';
    }
    case 'commit': {
      const mi = args.findIndex(x => x === '-m' || x === '-am' || x === '--message');
      const msg = mi >= 0 ? args[mi + 1] ?? '' : null;
      if (args.includes('-a') || args.includes('-am') || args.includes('--all'))
        for (const p of Object.keys(w.index)) { if (w.files[p] == null) delete w.index[p]; else w.index[p] = w.files[p]; w.unmerged.delete(p); }
      if (msg == null) fail('Aborting commit: no message. (Real git would open a text editor here; say it on the line instead: git commit -m "what changed")');
      if (!msg.trim()) fail('Aborting commit due to empty commit message.');
      if (w.unmerged.size) fail(`error: Committing is not possible because you have unmerged files.\n\t${[...w.unmerged].join('\n\t')}\nhint: Fix them up in the work tree, and then use 'git add <file>'.`);
      for (const p of Object.keys(w.index)) if (/^<<<<<<< |^>>>>>>> /m.test(w.index[p])) fail(`error: ${p} still has conflict markers (<<<<<<< ======= >>>>>>>) in it: write the version you want, then git add ${p}.`);
      const parent = headId(w);
      if (!w.merging && same(w.index, treeOf(w, parent))) fail(status(w) + (Object.keys(w.files).some(p => w.files[p] !== w.index[p]) ? '\n(nothing is staged: git add the files first, or use git commit -am)' : ''));
      const parents = parent ? [parent] : [];
      if (w.merging) parents.push(w.merging.theirs);
      const from = treeOf(w, parent);
      const id = makeCommit(w, msg, parents);
      setHead(w, id); w.merging = null;
      return `[${w.detached ? 'detached HEAD' : w.head}${parent ? '' : ' (root-commit)'} ${short(id)}] ${msg}\n${stat(from, w.index)}`;
    }
    case 'log': return log(w, args);
    case 'show': {
      const id = resolve(w, args[0] || 'HEAD');
      if (!id) fail(`fatal: ambiguous argument '${args[0]}': unknown revision`);
      const c = w.commits[id];
      return `commit ${id}\nAuthor: you <you@example.com>\n\n    ${c.msg}\n\n` + treeDiff(treeOf(w, c.parents[0]), c.tree);
    }
    case 'diff': {
      if (args.includes('--staged') || args.includes('--cached')) return treeDiff(headTree(w), w.index);
      const revs = args.filter(x => !x.startsWith('-'));
      if (revs.length === 2) {
        const [x, y] = revs.map(r => resolve(w, r));
        if (!x || !y) fail(`fatal: ambiguous argument '${!x ? revs[0] : revs[1]}': unknown revision`);
        return treeDiff(treeOf(w, x), treeOf(w, y));
      }
      const work = {}; for (const p of Object.keys(w.index)) if (w.files[p] != null) work[p] = w.files[p];
      const idx = {}; for (const p of Object.keys(w.index)) idx[p] = w.index[p];
      for (const p of Object.keys(w.index)) if (w.files[p] == null) delete work[p];
      return treeDiff(idx, work);
    }
    case 'branch': {
      const pos = args.filter(x => !x.startsWith('-'));
      if (args.includes('-d') || args.includes('-D')) {
        const b = pos[0];
        if (!w.branches[b]) fail(`error: branch '${b}' not found.`);
        if (b === w.head) fail(`error: Cannot delete branch '${b}' checked out at '.'`);
        if (args.includes('-d') && !isAncestor(w, w.branches[b], headId(w))) fail(`error: The branch '${b}' is not fully merged.\n(merge it first, or use -D to throw it away)`);
        const id = w.branches[b]; delete w.branches[b];
        return `Deleted branch ${b} (was ${short(id)}).`;
      }
      if (!pos.length) return Object.keys(w.branches).sort().map(b => (b === w.head ? '* ' : '  ') + b).join('\n') || `(no branches yet: ${w.head} appears with the first commit)`;
      const b = pos[0];
      if (!headId(w)) fail(`fatal: not a valid object name: '${w.head}'\n(make the first commit before a branch: a branch points at a commit)`);
      if (!/^[\w./-]+$/.test(b) || b.includes('..')) fail(`fatal: '${b}' is not a valid branch name`);
      if (w.branches[b]) fail(`fatal: a branch named '${b}' already exists`);
      w.branches[b] = resolve(w, pos[1] || 'HEAD');
      return '';
    }
    case 'switch': case 'checkout': {
      const create = args.includes('-c') || args.includes('-b');
      if (cmd === 'checkout' && args[0] === '--') return git(w, ['restore', ...args.slice(1)]);
      const [b, startAt] = args.filter(x => !x.startsWith('-'));
      if (!b) fail(`fatal: missing branch name; try -${cmd === 'switch' ? 'c' : 'b'}`);
      if (create) {
        if (w.branches[b]) fail(`fatal: a branch named '${b}' already exists`);
        if (!headId(w)) { w.head = b; return `Switched to a new branch '${b}'`; }
        const from = startAt ? resolve(w, startAt) : headId(w);
        if (!from) fail(`fatal: invalid reference: ${startAt}`);
        moveTo(w, headTree(w), treeOf(w, from), 'checkout');
        w.branches[b] = from; w.head = b; w.detached = null;
        return `Switched to a new branch '${b}'`;
      }
      if (!w.branches[b]) {
        if (w.tracking['origin/' + b]) { w.branches[b] = w.tracking['origin/' + b]; w.upstream[b] = 'origin/' + b; }
        else if (cmd === 'checkout' && w.index[b] != null) return git(w, ['restore', b]);
        else fail(`fatal: invalid reference: ${b}` + (w.tags[b] ? `\n(${b} is a tag: tags don't move, so you can't work "on" one. Make a branch from it: git switch -c fix ${b})` : ''));
      }
      if (b === w.head && !w.detached) return `Already on '${b}'`;
      moveTo(w, headTree(w), treeOf(w, w.branches[b]), 'checkout');
      w.head = b; w.detached = null;
      return `Switched to branch '${b}'`;
    }
    case 'merge': {
      if (args.includes('--abort')) {
        if (!w.merging) fail('fatal: There is no merge to abort (MERGE_HEAD missing).');
        const t = headTree(w);
        for (const p of Object.keys({ ...w.files, ...w.index })) if (w.index[p] !== t[p] || w.unmerged.has(p)) { if (t[p] == null) delete w.files[p]; else w.files[p] = t[p]; }
        w.index = clone(t); w.merging = null; w.unmerged.clear();
        return '';
      }
      const name = args.filter(x => !x.startsWith('-'))[0];
      if (!name) fail('fatal: No remote for the current branch.\n(say what to merge: git merge NAME)');
      if (!headId(w)) fail('fatal: can\'t merge into a branch with no commits yet');
      return doMerge(w, name);
    }
    case 'tag': {
      const pos = []; let msg = null;
      for (let i = 0; i < args.length; i++) { if (args[i] === '-m') { msg = args[++i]; continue; } if (!args[i].startsWith('-')) pos.push(args[i]); }
      if (args.includes('-d')) { const t = pos[0]; if (!w.tags[t]) fail(`error: tag '${t}' not found.`); const id = w.tags[t]; delete w.tags[t]; return `Deleted tag '${t}' (was ${short(id)})`; }
      if (!pos.length) return Object.keys(w.tags).sort(compareTagNames).join('\n');
      const t = pos[0];
      if (!headId(w)) fail('fatal: Failed to resolve \'HEAD\' as a valid ref.\n(a tag names a commit: commit something first)');
      if (w.tags[t]) fail(`fatal: tag '${t}' already exists`);
      if (!/^[\w.+-]+$/.test(t)) fail(`fatal: '${t}' is not a valid tag name.`);
      const at = resolve(w, pos[1] || 'HEAD');
      if (!at) fail(`fatal: Failed to resolve '${pos[1]}' as a valid ref.`);
      w.tags[t] = at;
      if (msg != null) w.commits[at].tagMsg = Object.assign(w.commits[at].tagMsg || {}, { [t]: msg });
      return '';
    }
    case 'remote': {
      if (!args.length) return Object.keys(w.remotes).join('\n');
      if (args[0] === '-v') return Object.entries(w.remotes).map(([n, u]) => `${n}\t${u} (fetch)\n${n}\t${u} (push)`).join('\n');
      if (args[0] === 'add') {
        const [, name, url] = args;
        if (!name || !url) fail('usage: git remote add <name> <url>');
        if (w.remotes[name]) fail(`error: remote ${name} already exists.`);
        if (!parseRemoteUrl(url)) fail(`'${url}' doesn't look like a GitHub address. It looks like https://github.com/${w.github.user}/NAME.git`);
        w.remotes[name] = url; return '';
      }
      if (args[0] === 'remove' || args[0] === 'rm') { delete w.remotes[args[1]]; return ''; }
      fail(`error: Unknown subcommand: ${args[0]}`);
      break;
    }
    case 'push': return push(w, args);
    case 'fetch': return fetch(w, args[0]);
    case 'pull': {
      const remote = args.filter(x => !x.startsWith('-'))[0] || 'origin';
      const f = fetch(w, remote);
      const up = 'origin/' + (args.filter(x => !x.startsWith('-'))[1] || w.head);
      if (!w.tracking[up]) fail(`${f}\nThere is no tracking information for the current branch.\n(push it first: git push -u origin ${w.head})`);
      return [f, doMerge(w, up, up)].filter(Boolean).join('\n');
    }
    default:
      if (EXT.git[cmd]) return EXT.git[cmd](w, args);
      fail(`git: '${cmd}' is not a git command. See 'git --help'.\n(this little git knows: init status add rm restore commit log show diff branch switch checkout merge tag remote push fetch pull${Object.keys(EXT.git).length ? ' ' + Object.keys(EXT.git).join(' ') : ''})`);
  }
}

/** sort v1.2.10 after v1.2.9 (numbers as numbers), the way people expect */
export function compareTagNames(a, b) {
  const pa = a.match(/\d+|\D+/g) || [], pb = b.match(/\d+|\D+/g) || [];
  for (let i = 0; i < Math.max(pa.length, pb.length); i++) {
    const x = pa[i], y = pb[i];
    if (x === undefined) return -1; if (y === undefined) return 1;
    if (/^\d/.test(x) && /^\d/.test(y)) { if (+x !== +y) return +x - +y; }
    else if (x !== y) return x < y ? -1 : 1;
  }
  return 0;
}

// ------------------------------------------------------------------ gh: GitHub's own command-line tool

function gh(w, a) {
  const [what, sub, ...rest] = a;
  if (EXT.gh) { const r = EXT.gh(w, a, remoteRepo); if (r !== undefined) return r; }
  const flag = (name, list = rest) => { const i = list.indexOf(name); return i >= 0 ? list[i + 1] : null; };
  if (what === 'repo' && sub === 'create') {
    const name = rest.find(x => !x.startsWith('-'));
    if (!name) fail('usage: gh repo create NAME --private (or --public)');
    const vis = rest.includes('--public') ? 'public' : rest.includes('--private') ? 'private' : null;
    if (!vis) fail('--public, --private, or --internal required when not running interactively');
    const full = name.includes('/') ? name : w.github.user + '/' + name;
    if (w.github.repos[full]) fail(`GraphQL: Name already exists on this account (createRepository)`);
    w.github.repos[full] = { name: full, visibility: vis, branches: {}, tags: {}, commits: {}, releases: [] };
    return `✓ Created repository ${full} on GitHub\n  https://github.com/${full}`;
  }
  if (what === 'repo' && sub === 'edit') {
    const { gh: repo } = remoteRepo(w);
    const vis = flag('--visibility');
    if (vis) {
      if (!['public', 'private'].includes(vis)) fail('--visibility must be public or private');
      if (!rest.includes('--accept-visibility-change-consequences')) fail('use of --visibility flag requires --accept-visibility-change-consequences flag\n(gh asks you to say it twice on purpose: making a repository public shows its whole history to everyone)');
      repo.visibility = vis;
    }
    return `✓ Edited repository ${repo.name}`;
  }
  if (what === 'repo' && sub === 'view') {
    const { gh: repo } = remoteRepo(w);
    return `${repo.name} (${repo.visibility})\nbranches: ${Object.keys(repo.branches).join(', ') || 'none'}\ntags: ${Object.keys(repo.tags).sort(compareTagNames).join(', ') || 'none'}\nreleases: ${repo.releases.map(r => r.tag).join(', ') || 'none'}`;
  }
  if (what === 'release' && sub === 'create') {
    const { gh: repo } = remoteRepo(w);
    const tag = rest[0];
    if (!tag || tag.startsWith('-')) fail('usage: gh release create TAG [FILES...] --title "..." --notes "..."');
    if (!repo.tags[tag]) fail(`tag ${tag} isn't on GitHub yet: push it first (git push origin ${tag}).\n(Real gh would make the tag for you from GitHub's newest main, which may not be the commit you mean; pushing your own tag keeps it exact.)`);
    if (repo.releases.some(r => r.tag === tag)) fail(`a release with the same tag name already exists: ${tag}`);
    const files = [], skip = new Set(['--title', '-t', '--notes', '-n', '--notes-file', '-F']);
    for (let i = 1; i < rest.length; i++) { if (skip.has(rest[i])) { i++; continue; } if (!rest[i].startsWith('-')) files.push(rest[i]); }
    for (const f of files) if (w.files[f] == null) fail(`open ${f}: no such file or directory`);
    const notes = flag('--notes') ?? flag('-n') ?? (flag('--notes-file') != null ? w.files[flag('--notes-file')] : null);
    repo.releases.push({ tag, title: flag('--title') ?? flag('-t') ?? tag, notes: notes ?? '', latest: true,
      assets: files.map(f => ({ name: f, size: EXT.sizeOf ? EXT.sizeOf(w.files[f]) : utf8(w.files[f]).length, sha: sha256(w.files[f]) })) });
    repo.releases.forEach((r, k) => { r.latest = k === repo.releases.length - 1; });
    return `https://github.com/${repo.name}/releases/tag/${tag}`;
  }
  if (what === 'release' && sub === 'list') {
    const { gh: repo } = remoteRepo(w);
    return repo.releases.slice().reverse().map(r => `${r.title}\t${r.latest ? 'Latest' : ''}\t${r.tag}`).join('\n') || 'no releases found';
  }
  if (what === '--version') return 'gh version 2.63.0 (a small one, made of JavaScript)';
  fail(`unknown command "${[what, sub].filter(Boolean).join(' ')}" for "gh"\n(this little gh knows: repo create, repo edit, repo view, release create, release list)`);
}

// ------------------------------------------------------------------ the shell around them

function shell(w, a, raw) {
  const [cmd, ...args] = a;
  const redir = args.findIndex(x => x === '>' || x === '>>');
  if (cmd === 'echo') {
    const text = (redir < 0 ? args : args.slice(0, redir)).join(' ') + '\n';
    if (redir < 0) return text.replace(/\n$/, '');
    const f = args[redir + 1];
    if (!f) fail('zsh: parse error near `\\n\'');
    w.files[f] = args[redir] === '>>' && w.files[f] != null ? w.files[f] + text : text;
    return '';
  }
  switch (cmd) {
    case 'cat': return args.map(f => { if (EXT.cat) { const v = EXT.cat(w, f); if (v != null) return v; } if (w.files[f] == null) fail(`cat: ${f}: No such file or directory`); return w.files[f].replace(/\n$/, ''); }).join('\n');
    case 'ls': { const all = args.includes('-a'); return Object.keys(w.files).sort().filter(f => all || !f.startsWith('.')).concat(all && w.repo ? ['.git/'] : []).join('\n'); }
    case 'touch': for (const f of args) if (w.files[f] == null) w.files[f] = ''; return '';
    case 'rm': for (const f of args.filter(x => !x.startsWith('-'))) { if (w.files[f] == null) fail(`rm: ${f}: No such file or directory`); delete w.files[f]; } return '';
    case 'mv': case 'cp': {
      const [x, y] = args;
      if (w.files[x] == null) fail(`${cmd}: ${x}: No such file or directory`);
      w.files[y] = w.files[x]; if (cmd === 'mv') delete w.files[x]; return '';
    }
    case 'mkdir': return '';
    case 'zip': {
      const pos = args.filter(x => !x.startsWith('-'));
      const out = pos[0], ins = pos.slice(1);
      if (!out || !ins.length) fail('usage: zip -r OUT.zip FILES...');
      const inside = [];
      for (const p of ins) { const hit = Object.keys(w.files).filter(f => f === p || f.startsWith(p.replace(/\/?$/, '/'))); if (!hit.length) fail(`zip warning: name not matched: ${p}`); inside.push(...hit); }
      w.files[out] = 'PK (a zip of: ' + inside.join(', ') + ')\n' + inside.map(f => `--- ${f}\n${w.files[f]}`).join('');
      return inside.map(f => '  adding: ' + f).join('\n');
    }
    case 'shasum': case 'sha256sum': {
      const files = args.filter(x => !x.startsWith('-') && x !== '256');
      return files.map(f => { if (w.files[f] == null) fail(`${cmd}: ${f}: No such file or directory`); return `${sha256(w.files[f])}  ${f}`; }).join('\n');
    }
    case 'pwd': return '/Users/you/glimmer';
    case 'clear': return '';
    case 'git': return EXT.around ? EXT.around(w, args, git) : git(w, args);
    case 'gh': return gh(w, args);
    default: if (EXT.shell[cmd]) return EXT.shell[cmd](w, args, a); if (EXT.program) { const r = EXT.program(w, cmd, args); if (r !== undefined) return r; } fail(`zsh: command not found: ${cmd}` + (/^(cd|vim?|nano|code|open)$/.test(cmd) ? `\n(this pretend Terminal has one folder and no editors: make files with echo "text" > file)` : ''));
  }
  return raw;
}

/** run a script, one command a line; stops at the first failure */
export function runScript(w, text) {
  const out = [];
  const src = String(text).split('\n');
  for (let i = 0; i < src.length; i++) {
    const line = src[i].trim();
    if (!line || line.startsWith('#')) continue;
    let a;
    try { a = words(line); } catch (e) { return { ok: false, output: out.join('\n'), error: e.message, line: i + 1 }; }
    if (!a.length) continue;
    out.push('$ ' + line);
    const at = i + 1;
    // some commands open an editor in real git; here the lines under them are what you'd type in it
    if (EXT.more) { const k = EXT.more(w, a, src, i); if (k) { for (let j = 1; j <= k; j++) out.push('  ' + src[i + j].trim()); i += k; } }
    try { const r = shell(w, a, ''); if (r) out.push(r); }
    catch (e) {
      if (!(e instanceof Fail)) throw e;
      return { ok: false, output: out.join('\n'), error: e.message, line: e.line || at };
    }
  }
  return { ok: true, output: out.join('\n') };
}

/** a world with a script already run (for a lesson's starting point) */
export function worldFrom(script) {
  const w = world();
  if (script) { const r = runScript(w, script); if (!r.ok) throw new Error('setup failed at line ' + r.line + ': ' + r.error); }
  return w;
}

/** something happening on github.com (an edit in the browser): a commit on GitHub's copy of a branch */
export function commitOnGitHub(w, repoName, branch, path, text, msg) {
  const repo = w.github.repos[repoName], parent = repo.branches[branch];
  const tree = Object.assign(clone(treeOf(w, parent)), { [path]: text });
  const id = sha256(JSON.stringify([sortKeys(tree), [parent], msg, w.n, 'web'])).slice(0, 40);
  w.commits[id] = { id, tree, parents: parent ? [parent] : [], msg, n: ++w.n, author: 'you (on github.com)' };
  repo.branches[branch] = id; repo.commits[id] = true;
  return id;
}

// ------------------------------------------------------------------ for drawing

/** commits with a lane (row) each: main's line first, then each branch's own commits */
export function graph(w) {
  const lane = {}, order = [];
  const tips = [['main', w.branches.main], ...Object.entries(w.branches).filter(([b]) => b !== 'main').sort(), ...Object.entries(w.tracking).sort(), ...(w.detached ? [['HEAD', w.detached]] : [])];
  let next = 0;
  for (const [, tip] of tips) {
    let c = tip, used = false;
    while (c && w.commits[c] && lane[c] === undefined) { lane[c] = next; used = true; c = w.commits[c].parents[0]; }
    if (used) next++;
  }
  for (const id of Object.keys(w.commits)) if (lane[id] === undefined) lane[id] = next;
  const visible = new Set();
  for (const [, tip] of tips) for (const c of ancestors(w, tip)) visible.add(c);
  for (const t of Object.values(w.tags)) for (const c of ancestors(w, t)) visible.add(c);
  for (const r of Object.values(w.github.repos)) for (const t of Object.values(r.branches)) for (const c of ancestors(w, t)) visible.add(c);
  for (const id of visible) order.push(w.commits[id]);
  order.sort((a, b) => a.n - b.n);
  return order.map((c, x) => ({ id: c.id, short: short(c.id), msg: c.msg, parents: c.parents, lane: lane[c.id], x, labels: labels(w, c.id), web: c.author !== 'you' }));
}
