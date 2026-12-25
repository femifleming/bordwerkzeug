// The deep chapter's git: what the little git in git.js skips. It plugs itself in through EXT.
// No DOM, no real files, no network.
//
//   objects      git hash-object, cat-file -t / -p, ls-tree, rev-parse, cat .git/HEAD: blobs and trees get
//                the ids real git gives them (SHA-1 of "blob 6\0hello\n"), so you can check them at home
//   moving HEAD  detached HEAD, reset --soft / --mixed / --hard, commit --amend, commit --fixup
//   replaying    cherry-pick, revert, rebase (plain, --onto, -i with a list, --autosquash), with a real diff3
//   safety net   reflog, HEAD@{n}; stash
//   bisect       start / good / bad / run / reset, choosing commits the way real git does
//   big repos    submodules (git submodule, git -C), .gitattributes and line endings (ls-files --eol,
//                add --renormalize), GitHub's 100 MB limit, count-objects
//   gh           release edit / delete / upload / view
import { EXT, Fail, fail, headId, headTree, treeOf, setHead, makeCommit, moveTo, stat, labels, resolve, short, ancestors, isAncestor, clone, same, compareTagNames } from './git.js';
import { utf8, sha256 } from './sha.js';

// ------------------------------------------------------------------ SHA-1 (git's object ids)

export function sha1(data) {
  const msg = typeof data === 'string' ? utf8(data) : data;
  const len = msg.length, total = Math.ceil((len + 9) / 64) * 64;
  const buf = new Uint8Array(total); buf.set(msg); buf[len] = 0x80;
  const dv = new DataView(buf.buffer);
  dv.setUint32(total - 8, Math.floor(len * 8 / 2 ** 32)); dv.setUint32(total - 4, (len * 8) >>> 0);
  const H = [0x67452301, 0xefcdab89, 0x98badcfe, 0x10325476, 0xc3d2e1f0], W = new Uint32Array(80);
  const rotl = (x, n) => (x << n) | (x >>> (32 - n));
  for (let o = 0; o < total; o += 64) {
    for (let i = 0; i < 16; i++) W[i] = dv.getUint32(o + i * 4);
    for (let i = 16; i < 80; i++) W[i] = rotl(W[i - 3] ^ W[i - 8] ^ W[i - 14] ^ W[i - 16], 1);
    let [a, b, c, d, e] = H;
    for (let i = 0; i < 80; i++) {
      const [f, k] = i < 20 ? [(b & c) | (~b & d), 0x5a827999] : i < 40 ? [b ^ c ^ d, 0x6ed9eba1] : i < 60 ? [(b & c) | (b & d) | (c & d), 0x8f1bbcdc] : [b ^ c ^ d, 0xca62c1d6];
      const t = (rotl(a, 5) + f + e + k + W[i]) >>> 0;
      e = d; d = c; c = rotl(b, 30) >>> 0; b = a; a = t;
    }
    H[0] = (H[0] + a) >>> 0; H[1] = (H[1] + b) >>> 0; H[2] = (H[2] + c) >>> 0; H[3] = (H[3] + d) >>> 0; H[4] = (H[4] + e) >>> 0;
  }
  return H.map(x => x.toString(16).padStart(8, '0')).join('');
}
const cat = (...parts) => { const out = new Uint8Array(parts.reduce((n, p) => n + p.length, 0)); let o = 0; for (const p of parts) { out.set(p, o); o += p.length; } return out; };
const unhex = h => Uint8Array.from(h.match(/../g).map(x => parseInt(x, 16)));

/** the id real git gives a file with this text */
export function blobId(text) { const b = utf8(text); return sha1(cat(utf8(`blob ${b.length}\0`), b)); }
const GITLINK = /^Subproject commit ([0-9a-f]{40})\n$/;

/** a flat { path: text } snapshot as git trees -> { id, objects: { id: { type, text | entries } } } */
export function treeObjects(tree, objects = {}) {
  const dirs = {};
  for (const [p, text] of Object.entries(tree)) {
    const [first, ...rest] = p.split('/');
    if (rest.length) (dirs[first] = dirs[first] || {})[rest.join('/')] = text;
    else dirs[first] = text;
  }
  const entries = Object.entries(dirs).map(([name, v]) => {
    if (typeof v !== 'string') return { mode: '40000', type: 'tree', id: treeObjects(v, objects).id, name };
    const link = GITLINK.exec(v);
    if (link) return { mode: '160000', type: 'commit', id: link[1], name };
    const id = blobId(v); objects[id] = { type: 'blob', text: v };
    return { mode: '100644', type: 'blob', id, name };
  });
  const key = e => e.name + (e.type === 'tree' ? '/' : '');
  entries.sort((a, b) => (key(a) < key(b) ? -1 : key(a) > key(b) ? 1 : 0));
  const body = cat(...entries.map(e => cat(utf8(`${e.mode} ${e.name}\0`), unhex(e.id))));
  const id = sha1(cat(utf8(`tree ${body.length}\0`), body));
  objects[id] = { type: 'tree', entries };
  return { id, objects };
}
/** every blob and tree in the repository (and in the index) */
export function allObjects(w) {
  const objects = {};
  for (const c of Object.values(w.commits)) treeObjects(c.tree, objects);
  treeObjects(w.index, objects);
  return objects;
}
function findObject(w, name) {
  const tr = /^(.*)\^\{tree\}$/.exec(name), col = /^([^:]*):(.*)$/.exec(name);
  if (tr) { const id = resolve(w, tr[1]); if (!id) return null; const t = treeObjects(treeOf(w, id)); return { id: t.id, ...t.objects[t.id] }; }
  if (col) {
    const id = resolve(w, col[1] || 'HEAD'); if (!id) return null;
    const t = treeObjects(treeOf(w, id)); let cur = t.objects[t.id], cid = t.id;
    for (const part of col[2].split('/').filter(Boolean)) { const e = cur.type === 'tree' && cur.entries.find(x => x.name === part); if (!e) return null; cid = e.id; cur = t.objects[e.id] || { type: 'commit' }; }
    return { id: cid, ...cur };
  }
  const c = resolve(w, name);
  if (c) return { id: c, type: 'commit', commit: w.commits[c] };
  if (/^[0-9a-f]{4,40}$/.test(name)) {
    const objects = allObjects(w), hit = Object.keys(objects).filter(k => k.startsWith(name));
    if (hit.length === 1) return { id: hit[0], ...objects[hit[0]] };
    if (hit.length > 1) fail(`error: short object ID ${name} is ambiguous`);
  }
  return null;
}
const lsTree = entries => entries.map(e => `${e.mode.padStart(6, '0')} ${e.type} ${e.id}\t${e.name}`).join('\n');

// ------------------------------------------------------------------ a real three-way merge of one file (diff3)

function lcsPairs(A, B) {
  const n = A.length, m = B.length, L = Array.from({ length: n + 1 }, () => new Int32Array(m + 1));
  for (let i = n - 1; i >= 0; i--) for (let j = m - 1; j >= 0; j--) L[i][j] = A[i] === B[j] ? L[i + 1][j + 1] + 1 : Math.max(L[i + 1][j], L[i][j + 1]);
  const map = new Array(n).fill(-1); let i = 0, j = 0;
  while (i < n && j < m) { if (A[i] === B[j]) { map[i] = j; i++; j++; } else if (L[i + 1][j] >= L[i][j + 1]) i++; else j++; }
  return map;
}
const toLines = t => (t === '' ? [] : t.replace(/\n$/, '').split('\n'));
/** base, ours, theirs (text or undefined for "no file") -> { text, conflict } */
export function diff3(base, ours, theirs, label = 'theirs') {
  if (ours === theirs) return { text: ours };
  if (ours === base) return { text: theirs };
  if (theirs === base) return { text: ours };
  if (ours == null || theirs == null) return { conflict: true, text: ours ?? theirs };
  const B = toLines(base ?? ''), O = toLines(ours), T = toLines(theirs);
  const mo = lcsPairs(B, O), mt = lcsPairs(B, T);
  const out = []; let conflict = false, b = 0, o = 0, t = 0;
  const flush = (b2, o2, t2) => {
    const cb = B.slice(b, b2).join('\n'), co = O.slice(o, o2), ct = T.slice(t, t2);
    if (co.join('\n') === ct.join('\n') || ct.join('\n') === cb) out.push(...co);
    else if (co.join('\n') === cb) out.push(...ct);
    else { conflict = true; out.push('<<<<<<< HEAD', ...co, '=======', ...ct, '>>>>>>> ' + label); }
    b = b2; o = o2; t = t2;
  };
  for (let i = 0; i < B.length; i++) {
    if (mo[i] < 0 || mt[i] < 0 || mo[i] < o || mt[i] < t) continue;      // not a line all three share
    flush(i, mo[i], mt[i]);
    out.push(B[i]); b = i + 1; o = mo[i] + 1; t = mt[i] + 1;
  }
  flush(B.length, O.length, T.length);
  return { text: out.length ? out.join('\n') + '\n' : '', conflict };
}

// ------------------------------------------------------------------ the reflog: every place HEAD has been

let CORE = null;
const first = m => String(m).split('\n')[0];
const logRef = (w, msg) => { const id = headId(w); if (id) w.reflog.push({ id, msg }); };
const here = w => (w.detached ? w.detached : w.head);
const reachable = w => { const s = new Set(); for (const t of [...Object.values(w.branches), ...Object.values(w.tags), ...Object.values(w.tracking)]) for (const c of ancestors(w, t)) s.add(c); return s; };
const flags = (args, ...names) => names.some(n => args.includes(n));
const positional = args => args.filter(a => !a.startsWith('-'));
const busy = w => (w.rebasing ? 'a rebase' : w.picking ? `a ${w.picking.kind}` : w.merging ? 'a merge' : null);
function needClean(w, what) {
  const h = headTree(w);
  const dirty = [...new Set([...Object.keys(h), ...Object.keys(w.index)])].filter(p => w.index[p] !== h[p] || (w.files[p] ?? null) !== (w.index[p] ?? null));
  if (dirty.length) fail(`error: cannot ${what}: You have unstaged changes.\n\t${dirty.join('\n\t')}\nerror: Please commit or stash them.`);
}

/** every git call goes through here: deep variants first, then the little git, then the reflog */
function around(w, args, core) {
  CORE = core;
  if (args[0] === '-C') return inSubmodule(w, args[1], args.slice(2));
  const cmd = args[0], rest = args.slice(1);
  const b = { id: w.repo ? headId(w) : null, at: here(w), det: w.detached, merging: !!w.merging, picking: w.picking };
  let out = PRE[cmd] && w.repo ? PRE[cmd](w, rest, core) : undefined;
  const deep = out !== undefined;
  if (!deep) out = core(w, args);
  if (!w.repo || deep) return out;
  const id = headId(w);
  if (cmd === 'commit' && id !== b.id) { logRef(w, `commit${b.merging ? ' (merge)' : !b.id ? ' (initial)' : ''}: ${first(w.commits[id].msg)}`); if (b.picking) w.picking = null; }
  else if ((cmd === 'switch' || cmd === 'checkout') && here(w) !== b.at) {
    logRef(w, `checkout: moving from ${b.at} to ${here(w)}`);
    if (b.det && !reachable(w).has(b.det)) {
      const lost = [...ancestors(w, b.det)].filter(c => !reachable(w).has(c)).map(c => w.commits[c]).sort((x, y) => y.n - x.n);
      out = `Warning: you are leaving ${lost.length} commit${lost.length === 1 ? '' : 's'} behind, not connected to\nany of your branches:\n\n${lost.map(c => `  ${short(c.id)} ${first(c.msg)}`).join('\n')}\n\nIf you want to keep ${lost.length === 1 ? 'it' : 'them'} by creating a new branch, this may be a good time\nto do so with:\n\n git branch <new-branch-name> ${short(b.det)}\n\n` + out;
    }
  } else if (cmd === 'merge' && id !== b.id) logRef(w, `merge ${positional(rest)[0]}: ${/Fast-forward/.test(out) ? 'Fast-forward' : "Merge made by the 'ort' strategy."}`);
  else if (cmd === 'pull' && id !== b.id) logRef(w, `pull: ${/Fast-forward/.test(out) ? 'Fast-forward' : "Merge made by the 'ort' strategy."}`);
  return out;
}

// ------------------------------------------------------------------ replaying one commit's change onto HEAD

/** apply the change base -> theirs to HEAD, the index and the folder; returns the paths that conflict */
function applyChange(w, base, theirs, label, what) {
  const O = headTree(w), paths = [...new Set([...Object.keys(base), ...Object.keys(theirs)])].filter(p => base[p] !== theirs[p]).sort();
  const dirty = paths.filter(p => (w.files[p] ?? null) !== (O[p] ?? null) || (w.index[p] ?? null) !== (O[p] ?? null));
  if (dirty.length) fail(`error: your local changes would be overwritten by ${what}.\n\t${dirty.join('\n\t')}\nhint: commit your changes or stash them to proceed.`);
  const conflicts = [], out = [];
  for (const p of paths) {
    const m = diff3(base[p], O[p], theirs[p], label);
    if (O[p] != null && base[p] != null && theirs[p] != null && O[p] !== base[p]) out.push('Auto-merging ' + p);
    if (m.conflict) { conflicts.push(p); w.files[p] = m.text ?? ''; w.unmerged.add(p); out.push(`CONFLICT (${O[p] == null || theirs[p] == null ? 'modify/delete' : 'content'}): Merge conflict in ${p}`); }
    else if (m.text == null) { delete w.files[p]; delete w.index[p]; }
    else { w.files[p] = m.text; w.index[p] = m.text; }
  }
  return { conflicts, out };
}
function commitNow(w, msg, parents = [headId(w)]) {
  const from = headTree(w), id = makeCommit(w, msg, parents.filter(Boolean));
  setHead(w, id);
  return { id, line: `[${w.detached ? 'detached HEAD' : w.head} ${short(id)}] ${first(msg)}\n${stat(from, w.index)}` };
}
function hardTo(w, id) {
  const to = treeOf(w, id), from = headTree(w);
  for (const p of new Set([...Object.keys(from), ...Object.keys(w.index), ...Object.keys(to)])) { if (to[p] == null) delete w.files[p]; else w.files[p] = to[p]; }
  w.index = clone(to); w.merging = null; w.picking = null; w.unmerged.clear();
}
function revOr(w, name) { const id = resolve(w, name); if (!id) fail(`fatal: ambiguous argument '${name}': unknown revision or path not in the working tree.`); return id; }

function pick(w, args, kind) {
  if (flags(args, '--abort')) { if (!w.picking) fail(`error: no ${kind} in progress`); hardTo(w, headId(w)); return ''; }
  if (flags(args, '--continue')) {
    if (!w.picking) fail(`error: no ${kind} in progress`);
    if (w.unmerged.size) fail(`error: Committing is not possible because you have unmerged files.\n\t${[...w.unmerged].join('\n\t')}\nhint: Fix them up in the work tree, and then use 'git add <file>'.`);
    const p = w.picking; w.picking = null;
    const r = commitNow(w, p.msg); logRef(w, `${kind}: ${first(p.msg)}`);
    return r.line;
  }
  const revs = positional(args);
  if (!revs.length) fail(`usage: git ${kind} <commit>`);
  if (busy(w)) fail(`error: ${kind} is not possible: ${busy(w)} is in progress`);
  const out = [];
  for (const name of revs) {
    const c = w.commits[revOr(w, name)];
    if (c.parents.length > 1) fail(`error: commit ${short(c.id)} is a merge but no -m option was given.`);
    const parent = treeOf(w, c.parents[0]);
    const [base, theirs, msg] = kind === 'revert' ? [c.tree, parent, `Revert "${first(c.msg)}"\n\nThis reverts commit ${c.id}.`] : [parent, c.tree, c.msg];
    const r = applyChange(w, base, theirs, `${short(c.id)} (${first(c.msg)})`, kind);
    out.push(...r.out);
    if (r.conflicts.length) {
      w.picking = { kind, msg };
      out.push(`error: could not ${kind === 'revert' ? 'revert' : 'apply'} ${short(c.id)}... ${first(c.msg)}`, 'hint: After resolving the conflicts, mark them with', `hint: "git add <pathspec>", then run "git ${kind} --continue".`);
      return out.join('\n');
    }
    if (same(w.index, headTree(w))) fail(`The previous ${kind} is now empty: HEAD already has this change.\n(nothing to do for ${short(c.id)}; pick another commit)`);
    const done = commitNow(w, msg); logRef(w, `${kind}: ${first(msg)}`);
    out.push(done.line);
  }
  return out.join('\n');
}

// ------------------------------------------------------------------ rebase

const VERBS = { p: 'pick', pick: 'pick', r: 'reword', reword: 'reword', s: 'squash', squash: 'squash', f: 'fixup', fixup: 'fixup', d: 'drop', drop: 'drop', e: 'edit', edit: 'edit' };
const TODO = /^(pick|p|reword|r|squash|s|fixup|f|drop|d|edit|e)\s+[0-9a-f]{4,40}\b/;
/** the lines under "git rebase -i ..." are the list you'd edit in real git's editor */
function more(w, a, src, i) {
  w.todo = null;
  if (a[0] !== 'git' || a[1] !== 'rebase' || !(a.includes('-i') || a.includes('--interactive'))) return 0;
  let k = 0; const list = [];
  while (i + 1 + k < src.length && TODO.test(src[i + 1 + k].trim())) { list.push([src[i + 1 + k].trim(), i + 2 + k]); k++; }
  w.todo = list;
  return k;
}
function autosquash(todo) {
  const out = todo.filter(t => !/^(fixup|squash)! /.test(t.msg));
  for (const t of todo.filter(x => /^(fixup|squash)! /.test(x.msg))) {
    const want = t.msg.replace(/^(fixup|squash)! /, ''), verb = t.msg.startsWith('fixup') ? 'fixup' : 'squash';
    let at = -1;
    out.forEach((o, k) => { if (o.verb === 'pick' && (first(o.msg) === want || first(o.msg).startsWith(want) || o.id.startsWith(want))) at = at < 0 ? k : at; });
    if (at < 0) { out.push(t); continue; }
    while (at + 1 < out.length && out[at + 1].verb !== 'pick') at++;
    out.splice(at + 1, 0, { ...t, verb });
  }
  return out;
}
function rebaseRun(w, st) {
  const out = [];
  while (st.todo.length) {
    const t = st.todo.shift(), c = w.commits[t.id];
    if (t.verb === 'drop') continue;
    const r = applyChange(w, treeOf(w, c.parents[0]), c.tree, `${short(c.id)} (${first(c.msg)})`, 'rebase');
    out.push(...r.out);
    if (r.conflicts.length) {
      st.current = t; w.rebasing = st;
      out.push(`error: could not apply ${short(c.id)}... ${first(c.msg)}`, 'hint: Resolve all conflicts manually, mark them as resolved with', 'hint: "git add/rm <conflicted_files>", then run "git rebase --continue".', 'hint: To abort and get back to the state before "git rebase", run "git rebase --abort".');
      return out.join('\n');
    }
    rebaseCommit(w, st, t);
  }
  w.rebasing = null;
  const tip = w.detached;
  w.detached = null; w.head = st.branch; w.branches[st.branch] = tip;
  logRef(w, `rebase (finish): returning to refs/heads/${st.branch}`);
  out.push(`Successfully rebased and updated refs/heads/${st.branch}.`);
  return out.join('\n');
}
function rebaseCommit(w, st, t) {
  const c = w.commits[t.id];
  if (t.verb === 'fixup' || t.verb === 'squash') {
    const prev = w.commits[headId(w)];
    const id = makeCommit(w, t.verb === 'squash' ? prev.msg + '\n\n' + c.msg : prev.msg, prev.parents);
    setHead(w, id); logRef(w, `rebase (${t.verb}): ${first(prev.msg)}`);
    return;
  }
  if (same(w.index, headTree(w))) return;               // this change is already there: git drops the commit
  const msg = t.verb === 'reword' && t.text ? t.text : c.msg;
  const id = makeCommit(w, msg, [headId(w)]);
  setHead(w, id); st.made++; logRef(w, `rebase (${t.verb}): ${first(msg)}`);
}
function rebase(w, args) {
  if (flags(args, '--abort')) {
    const st = w.rebasing; if (!st) fail('fatal: No rebase in progress?');
    w.rebasing = null; w.detached = null; w.head = st.branch; hardTo(w, st.orig);
    logRef(w, `rebase (abort): returning to refs/heads/${st.branch}`);
    return '';
  }
  if (flags(args, '--continue')) {
    const st = w.rebasing; if (!st) fail('fatal: No rebase in progress?');
    if (w.unmerged.size) fail(`error: You must edit all merge conflicts and then\nmark them as resolved using git add\n\t${[...w.unmerged].join('\n\t')}`);
    for (const p of Object.keys(w.index)) if (/^<<<<<<< |^>>>>>>> /m.test(w.index[p])) fail(`error: ${p} still has conflict markers in it: write the version you want, then git add ${p}.`);
    rebaseCommit(w, st, st.current); st.current = null;
    return rebaseRun(w, st);
  }
  if (busy(w)) fail(`fatal: It seems that there is already ${busy(w)} in progress.`);
  if (w.detached) fail('fatal: this little git only rebases a branch: git switch to one first');
  const interactive = flags(args, '-i', '--interactive'), squashToo = flags(args, '--autosquash');
  let onto = null; const pos = [];
  for (let i = 0; i < args.length; i++) { if (args[i] === '--onto') onto = args[++i]; else if (!args[i].startsWith('-')) pos.push(args[i]); }
  const upName = pos[0];
  if (!upName) fail('fatal: say what to rebase onto: git rebase main');
  const up = revOr(w, upName), ontoId = onto ? revOr(w, onto) : up, head = headId(w), branch = w.head;
  needClean(w, 'rebase');
  const skip = ancestors(w, up);
  const mine = [...ancestors(w, head)].filter(c => !skip.has(c) && w.commits[c].parents.length < 2).map(c => w.commits[c]).sort((a, b) => a.n - b.n);
  let todo = mine.map(c => ({ verb: 'pick', id: c.id, msg: c.msg }));
  if (squashToo) todo = autosquash(todo);
  if (interactive) {
    const typed = w.todo || [];
    if (!typed.length && !squashToo) {
      fail('Real git opens your editor now, with this list (oldest first). In this pretend Terminal,\nwrite the list on the lines under the command, change the first words, and run again:\n\n'
        + todo.map(t => `pick ${short(t.id)} ${first(t.msg)}`).join('\n')
        + '\n\n# pick = keep    reword = keep, new message    fixup = melt into the commit above\n# squash = melt, keep both messages    drop = throw away    (the order of the lines is the order of the commits)');
    }
    if (typed.length) {
      todo = typed.map(([line, n]) => {
        const [v, id, ...text] = line.split(/\s+/);
        const hit = mine.filter(c => c.id.startsWith(id));
        if (hit.length !== 1) throw Object.assign(new Fail(`error: invalid line: ${line}\n(${short(id)} isn't one of the commits being rebased: ${mine.map(c => short(c.id)).join(' ')})`), { line: n });
        if (VERBS[v] === 'edit') throw Object.assign(new Fail('this little git doesn\'t stop for edit: use reword for a message, fixup or squash to combine'), { line: n });
        return { verb: VERBS[v], id: hit[0].id, msg: hit[0].msg, text: text.join(' '), line: n };
      });
      const seen = new Set();
      for (const t of todo) { if (seen.has(t.id)) throw Object.assign(new Fail(`error: commit ${short(t.id)} is in the list twice`), { line: t.line }); seen.add(t.id); }
      const firstReal = todo.find(t => t.verb !== 'drop');
      if (firstReal && (firstReal.verb === 'fixup' || firstReal.verb === 'squash')) throw Object.assign(new Fail(`error: cannot '${firstReal.verb}' without a previous commit\n(the first line of the list has to be a pick or a reword: there's nothing above it to melt into)`), { line: firstReal.line });
    }
  }
  const plain = todo.length === mine.length && todo.every((t, k) => t.verb === 'pick' && t.id === mine[k].id);
  if (plain && (!mine.length ? isAncestor(w, ontoId, head) : mine[0].parents[0] === ontoId)) return `Current branch ${branch} is up to date.`;
  moveTo(w, headTree(w), treeOf(w, ontoId), 'rebase');
  w.detached = ontoId;
  logRef(w, `rebase (start): checkout ${onto || upName}`);
  return rebaseRun(w, { branch, orig: head, todo, made: 0, current: null });
}

// ------------------------------------------------------------------ bisect

/** how many more tests git expects (its own formula) */
export function bisectSteps(all) {
  if (all < 3) return 0;
  const n = Math.floor(Math.log2(all)), e = 1 << n, x = all - e;
  return e < 3 * x ? n : n - 1;
}
function bisectNext(w) {
  const B = w.bisect;
  if (!B.bad || !B.good.length) return `status: waiting for ${!B.bad && !B.good.length ? "both 'good' and 'bad' commits" : !B.bad ? `'bad' commit, ${B.good.length} 'good' commit${B.good.length > 1 ? 's' : ''} known` : "'good' commit(s), 'bad' commit known"}`;
  const ok = new Set(); for (const g of B.good) for (const c of ancestors(w, g)) ok.add(c);
  if (ok.has(B.bad)) fail(`Some good revs are not ancestors of the bad rev.\ngit bisect cannot work properly in this case.\n(the commit you called bad comes before one you called good: are good and bad the right way round?)`);
  const suspects = [...ancestors(w, B.bad)].filter(c => !ok.has(c)).map(c => w.commits[c]).sort((a, b) => a.n - b.n);
  const nr = suspects.length, ids = new Set(suspects.map(c => c.id));
  if (nr === 1) {
    const c = suspects[0];
    B.found = c.id; w.bisectFound = c.id;
    return `${c.id} is the first 'bad' commit\ncommit ${c.id}\nAuthor: you <you@example.com>\n\n    ${first(c.msg)}\n\n${stat(treeOf(w, c.parents[0]), c.tree)}`;
  }
  const weight = c => [...ancestors(w, c.id)].filter(x => ids.has(x)).length;
  let chosen = suspects.find(c => weight(c) >= 2 && Math.abs(2 * weight(c) - nr) <= 1);
  if (!chosen) chosen = suspects.slice().sort((a, b) => Math.min(weight(b), nr - weight(b)) - Math.min(weight(a), nr - weight(a)))[0];
  const left = nr - weight(chosen) - 1, steps = bisectSteps(nr);
  const from = here(w);
  moveTo(w, headTree(w), chosen.tree, 'checkout');
  w.detached = chosen.id; B.tests++;
  logRef(w, `checkout: moving from ${from} to ${chosen.id}`);
  return `Bisecting: ${left} revision${left === 1 ? '' : 's'} left to test after this (roughly ${steps} step${steps === 1 ? '' : 's'})\n[${chosen.id}] ${first(chosen.msg)}`;
}
function bisect(w, args) {
  const [sub, ...rest] = args;
  if (sub === 'start') {
    if (w.bisect) fail('error: a bisect is already running (git bisect reset ends it)');
    needClean(w, 'bisect');
    w.bisect = { head: w.head, detached: w.detached, bad: null, good: [], tests: 0, found: null };
    w.bisectFound = null;
    if (rest[0]) w.bisect.bad = revOr(w, rest[0]);
    for (const g of rest.slice(1)) w.bisect.good.push(revOr(w, g));
    return bisectNext(w);
  }
  if (!w.bisect) fail('You need to start by "git bisect start"');
  const B = w.bisect;
  if (sub === 'good' || sub === 'bad' || sub === 'old' || sub === 'new') {
    const id = revOr(w, rest[0] || 'HEAD');
    if (sub === 'bad' || sub === 'new') B.bad = id; else B.good.push(id);
    return bisectNext(w);
  }
  if (sub === 'reset') {
    const was = headId(w), to = B.detached || w.branches[B.head];
    moveTo(w, headTree(w), treeOf(w, to), 'checkout');
    w.detached = B.detached; w.head = B.head; w.bisect = null;
    logRef(w, `checkout: moving from ${was} to ${here(w)}`);
    return `Previous HEAD position was ${short(was)} ${first(w.commits[was].msg)}\n${w.detached ? `HEAD is now at ${short(to)}` : `Switched to branch '${w.head}'`}`;
  }
  if (sub === 'run') {
    if (!rest.length) fail('usage: git bisect run <command>   (a command that exits 0 when the commit is good)');
    if (!B.bad || !B.good.length) fail("error: bisect run failed: no command can run until you've said one good and one bad commit");
    const out = [];
    for (let guard = 0; guard < 40 && !B.found; guard++) {
      const r = runProgram(w, rest[0], rest.slice(1));
      if (!r) fail(`error: bisect run failed: this pretend Terminal can't run '${rest.join(' ')}'`);
      out.push(`running '${rest.join("' '")}'`, r.out);
      if (r.code === 125) fail('this little git doesn\'t skip commits (exit code 125)');
      if (r.code > 127) fail(`bisect run failed: exit code ${r.code} from '${rest.join(' ')}' is < 0 or >= 128`);
      if (r.code) B.bad = headId(w); else B.good.push(headId(w));
      out.push(bisectNext(w));
    }
    out.push('bisect found first bad commit');
    return out.join('\n');
  }
  if (sub === 'log') return `git bisect start\n# bad: ${B.bad ? short(B.bad) : '?'}\n# good: ${B.good.map(short).join(' ') || '?'}`;
  fail(`usage: git bisect [start|bad|good|run|reset|log]`);
}

// ------------------------------------------------------------------ pretend programs in the repository

/** scripts a lesson's repository can hold; each looks at the folder and answers { out, code } like a real test would */
export const PROGRAMS = {
  // renders the patch and checks it doesn't clip: every "osc" line adds a voice at full level, "gain" scales the sum
  'listen.sh': w => {
    const t = w.files['patch.txt'];
    if (t == null) return { out: 'listen.sh: patch.txt: No such file or directory', code: 2 };
    const voices = (t.match(/^osc\b/gm) || []).length;
    const gain = [...t.matchAll(/^gain\s+([\d.]+)/gm)].reduce((g, m) => g * +m[1], 1);
    const peak = voices * gain;
    return peak > 1 ? { out: `rendered 1 s: peak ${peak.toFixed(2)}   CLIPS (louder than 1.0)`, code: 1 } : { out: `rendered 1 s: peak ${peak.toFixed(2)}   fine`, code: 0 };
  },
  // the packaging script CI runs with bash: a Windows line ending makes bash read "\r" as part of each command
  'package.sh': (w, path) => {
    const t = w.files[path] || '';
    if (/\r\n/.test(t)) return { out: `${path}: line 2: $'\\r': command not found\n${path}: line 3: syntax error near unexpected token \`$'\\r''`, code: 2 };
    return { out: 'packaged dist/Glimmer-Linux.tar.gz', code: 0 };
  },
};
function runProgram(w, cmd, args) {
  let path = null;
  if (cmd.startsWith('./')) path = cmd.slice(2);
  else if ((cmd === 'bash' || cmd === 'sh') && args[0]) path = args[0].replace(/^\.\//, '');
  if (path == null) return null;
  if (w.files[path] == null) fail(`zsh: no such file or directory: ${cmd.startsWith('./') ? cmd : path}`);
  const p = PROGRAMS[path.split('/').pop()];
  if (!p) fail(`this pretend Terminal doesn't know how to run ${path} (it knows ${Object.keys(PROGRAMS).join(', ')})`);
  return p(w, path);
}
function program(w, cmd, args) {
  const r = runProgram(w, cmd, args);
  if (!r) return undefined;
  w.exits = (w.exits || []).concat([[cmd + (args.length ? ' ' + args.join(' ') : ''), r.code]]);
  return r.out + (r.code ? `\n(exit status ${r.code})` : '');
}

// ------------------------------------------------------------------ .gitattributes and line endings

function globRe(pat) { return new RegExp('^' + pat.replace(/[.+^${}()|[\]\\]/g, '\\$&').replace(/\*\*\/?/g, '\u0000').replace(/\*/g, '[^/]*').replace(/\u0000/g, '.*').replace(/\?/g, '[^/]') + '$'); }
/** the attributes .gitattributes gives a path -> { text, eol, binary, shown } */
export function attrs(w, path) {
  const a = {};
  for (let l of (w.files['.gitattributes'] || '').split('\n')) {
    l = l.trim(); if (!l || l.startsWith('#')) continue;
    const [pat, ...list] = l.split(/\s+/);
    const re = globRe(pat.replace(/^\//, ''));
    if (!(re.test(path) || (!pat.includes('/') && re.test(path.split('/').pop())))) continue;
    for (const x of list) {
      if (x === 'binary') { a.text = false; a.binary = true; }
      else if (x === 'text') a.text = true; else if (x === '-text') a.text = false;
      else if (x.startsWith('text=')) a.text = x.slice(5); else if (x.startsWith('eol=')) a.eol = x.slice(4);
    }
  }
  a.shown = [a.text === true ? 'text' : a.text === false ? '-text' : a.text ? 'text=' + a.text : '', a.eol ? 'eol=' + a.eol : ''].filter(Boolean).join(' ');
  return a;
}
const eolOf = t => (t == null ? '' : /\0/.test(t) ? '-text' : !/\n/.test(t) ? 'none' : !/\r\n/.test(t) ? 'lf' : /(^|[^\r])\n/.test(t) ? 'mixed' : 'crlf');
/** what git stores when you add this file: text files lose their Windows line endings on the way in */
function onAdd(w, path, text) {
  const a = attrs(w, path);
  return a.text === true || a.text === 'auto' || (a.text === undefined && a.eol) ? text.replace(/\r\n/g, '\n') : text;
}

// ------------------------------------------------------------------ sizes: pretend big files, GitHub's limit

/** a file's size in bytes: "(12 MB of audio)" on its first line counts as 12 MB, like the lessons' pretend renders */
export function sizeOf(text) {
  const m = /\((\d+(?:\.\d+)?) ?(KB|MB|GB)\b/.exec(String(text).split('\n')[0]);
  return m ? Math.round(+m[1] * { KB: 1024, MB: 1048576, GB: 1073741824 }[m[2]]) : utf8(String(text)).length;
}
export const human = b => (b >= 1073741824 ? (b / 1073741824).toFixed(2) + ' GiB' : b >= 1048576 ? (b / 1048576).toFixed(2) + ' MiB' : b >= 1024 ? (b / 1024).toFixed(2) + ' KiB' : b + ' bytes');
/** bytes in every different file version these commits hold (git keeps each version of a file once) */
export function sizeOfCommits(w, ids) {
  const seen = new Set(); let n = 0;
  for (const id of ids) for (const t of Object.values(treeOf(w, id))) if (!seen.has(t)) { seen.add(t); n += sizeOf(t); }
  return n;
}
/** what a fresh clone of the GitHub repository downloads */
export const repoSize = (w, name = 'you/glimmer') => { const r = w.github.repos[name]; return r ? sizeOfCommits(w, Object.keys(r.commits)) : 0; };
const LIMIT = 100 * 1048576;
function prePush(w, gh, tip, url) {
  for (const id of ancestors(w, tip)) {
    if (gh.commits[id]) continue;
    for (const [p, t] of Object.entries(treeOf(w, id))) if (sizeOf(t) > LIMIT)
      fail(`remote: error: See https://gh.io/lfs for more information.\nremote: error: File ${p} is ${(sizeOf(t) / 1048576).toFixed(2)} MB; this exceeds GitHub's file size limit of 100.00 MB\nremote: error: GH001: Large files detected. You may want to try Git Large File Storage - https://git-lfs.github.com.\nTo ${url}\n ! [remote rejected] ${w.head} -> ${w.head} (pre-receive hook declined)\nerror: failed to push some refs to '${url}'\n(the file is in commit ${short(id)} "${first(w.commits[id].msg)}": every commit you push is checked, not only the newest)`);
  }
}

// ------------------------------------------------------------------ submodules: another repository, pinned at one commit

/** put a small library on the pretend GitHub, with two tagged versions (for a lesson's setup) */
export function seedLibrary(w, url = 'https://github.com/you/lattice.git') {
  const mk = (n, msg, parent) => { const id = sha256(JSON.stringify(['lib', url, n, msg])).slice(0, 40); return { id, msg, parent }; };
  const a = mk(1, 'lattice 2.1.0: filters'), b = mk(2, 'fix: denormals in the ladder filter', a.id), c = mk(3, 'lattice 2.2.0: oversampling', b.id);
  w.libraries = w.libraries || {};
  w.libraries[url] = { url, commits: { [a.id]: a, [b.id]: b, [c.id]: c }, tags: { 'v2.1.0': a.id, 'v2.2.0': c.id }, main: c.id };
  return w.libraries[url];
}
const subs = w => [...(w.files['.gitmodules'] || '').matchAll(/\[submodule "([^"]+)"\]\s*\n\s*path = (\S+)\s*\n\s*url = (\S+)/g)].map(m => ({ name: m[1], path: m[2], url: m[3] }));
const linkOf = t => (GITLINK.exec(t || '') || [])[1] || null;
const describe = (lib, id) => { const t = Object.entries(lib.tags).find(([, c]) => c === id); return t ? t[0] : short(id); };
function libOf(w, s) { const lib = (w.libraries || {})[s.url]; if (!lib) fail(`fatal: repository '${s.url}' not found`); return lib; }
function submodule(w, args) {
  const [sub, ...rest] = args;
  if (sub === 'add') {
    const [url, pathArg] = positional(rest);
    if (!url) fail('usage: git submodule add <repository> [<path>]');
    const path = pathArg || url.replace(/\.git$/, '').split('/').pop();
    const lib = (w.libraries || {})[url];
    if (!lib) fail(`Cloning into '/Users/you/glimmer/${path}'...\nremote: Repository not found.\nfatal: repository '${url}' not found`);
    if (w.files[path] != null || Object.keys(w.files).some(f => f.startsWith(path + '/'))) fail(`fatal: '${path}' already exists in the index`);
    w.files['.gitmodules'] = (w.files['.gitmodules'] || '') + `[submodule "${path}"]\n\tpath = ${path}\n\turl = ${url}\n`;
    w.files[path] = `Subproject commit ${lib.main}\n`;
    w.index['.gitmodules'] = w.files['.gitmodules']; w.index[path] = w.files[path];
    return `Cloning into '/Users/you/glimmer/${path}'...\ndone.`;
  }
  if (!sub || sub === 'status') return subs(w).map(s => {
    const pinned = linkOf(w.index[s.path]) || linkOf(headTree(w)[s.path]), have = linkOf(w.files[s.path]), lib = libOf(w, s);
    return `${!have ? '-' : have !== pinned ? '+' : ' '}${have || pinned} ${s.path}${have ? ` (${describe(lib, have)})` : ''}`;
  }).join('\n');
  if (sub === 'update') return subs(w).map(s => {
    const pinned = linkOf(w.index[s.path]); if (!pinned || linkOf(w.files[s.path]) === pinned) return '';
    w.files[s.path] = `Subproject commit ${pinned}\n`;
    return `Submodule path '${s.path}': checked out '${pinned}'`;
  }).filter(Boolean).join('\n');
  fail('this little git knows: git submodule add URL [path], git submodule status, git submodule update --init');
}
/** git -C <submodule> ...: a few commands run inside the submodule's own repository */
function inSubmodule(w, path, args) {
  const s = subs(w).find(x => x.path === String(path).replace(/\/$/, ''));
  if (!s) fail(`fatal: cannot change to '${path}': No such file or directory\n(git -C works on a submodule's folder here: ${subs(w).map(x => x.path).join(', ') || 'there is none yet'})`);
  const lib = libOf(w, s), have = linkOf(w.files[s.path]);
  if (!have) fail(`fatal: not a git repository: ${s.path}\n(the folder is empty: git submodule update --init fills it)`);
  const [cmd, ...rest] = args;
  const find = name => lib.tags[name] || (name === 'main' || name === 'origin/main' ? lib.main : Object.keys(lib.commits).find(k => name && name.length >= 4 && k.startsWith(name)));
  if (cmd === 'checkout' || cmd === 'switch') {
    const name = positional(rest)[0], id = find(name);
    if (!id) fail(`error: pathspec '${name}' did not match any file(s) known to git\n(${s.path} has the tags ${Object.keys(lib.tags).join(', ')})`);
    w.files[s.path] = `Subproject commit ${id}\n`;
    return `Previous HEAD position was ${short(have)} ${lib.commits[have].msg}\nHEAD is now at ${short(id)} ${lib.commits[id].msg}`;
  }
  if (cmd === 'log') { const out = []; for (let c = lib.commits[have]; c; c = lib.commits[c.parent]) out.push(`${short(c.id)}${Object.entries(lib.tags).filter(([, x]) => x === c.id).map(([t]) => ` (tag: ${t})`).join('')} ${c.msg}`); return out.join('\n'); }
  if (cmd === 'tag') return Object.keys(lib.tags).sort(compareTagNames).join('\n');
  if (cmd === 'describe') return describe(lib, have);
  if (cmd === 'fetch') return '';
  if (cmd === 'rev-parse') return have;
  fail(`inside a submodule this little git knows: checkout <tag>, log, tag, describe, fetch, rev-parse`);
}

// ------------------------------------------------------------------ deep variants of commands the little git already has

const PRE = {
  commit(w, args, core) {
    if (flags(args, '--amend')) {
      const old = w.commits[headId(w)]; if (!old) fail('fatal: You have nothing to amend.');
      if (busy(w)) fail(`fatal: You are in the middle of ${busy(w)} -- cannot amend.`);
      if (flags(args, '-a', '-am', '--all')) for (const p of Object.keys(w.index)) { if (w.files[p] == null) delete w.index[p]; else w.index[p] = onAdd(w, p, w.files[p]); }
      const mi = args.findIndex(x => x === '-m' || x === '-am' || x === '--message');
      if (mi < 0 && !flags(args, '--no-edit')) fail('Real git would open an editor for the message: say it with -m "...", or keep the old one with --no-edit.');
      const msg = mi >= 0 ? args[mi + 1] : old.msg, from = treeOf(w, old.parents[0]);
      const id = makeCommit(w, msg, old.parents); setHead(w, id); logRef(w, `commit (amend): ${first(msg)}`);
      return `[${w.detached ? 'detached HEAD' : w.head} ${short(id)}] ${first(msg)}\n${stat(from, w.index)}`;
    }
    const fx = args.findIndex(x => x === '--fixup' || x.startsWith('--fixup='));
    if (fx >= 0) {
      const name = args[fx].includes('=') ? args[fx].split('=')[1] : args[fx + 1];
      const target = w.commits[revOr(w, name)];
      const rest = args.filter((x, i) => i !== fx && (args[fx].includes('=') || i !== fx + 1));
      const b = headId(w), out = core(w, ['commit', ...rest, '-m', 'fixup! ' + first(target.msg)]);
      if (headId(w) !== b) logRef(w, `commit: fixup! ${first(target.msg)}`);
      return out;
    }
    return undefined;
  },
  switch(w, args) { return detachMaybe(w, args, 'switch'); },
  checkout(w, args) { return detachMaybe(w, args, 'checkout'); },
  add(w, args) {
    if (!flags(args, '--renormalize')) return undefined;
    for (const p of Object.keys(w.index)) if (w.files[p] != null) w.index[p] = onAdd(w, p, w.index[p]);
    return '';
  },
  log(w, args, core) {
    const ni = args.findIndex(a => a === '-n' || /^-\d+$/.test(a) || /^-n\d+$/.test(a));
    if (ni >= 0) {                                       // -n 3, -n3, -3: only the newest few
      const n = args[ni] === '-n' ? +args[ni + 1] : +args[ni].replace(/^-n?/, '');
      const rest = args.filter((_, i) => i !== ni && !(args[ni] === '-n' && i === ni + 1));
      const all = PRE.log(w, rest, core) ?? core(w, ['log', ...rest]);
      return rest.includes('--oneline') ? all.split('\n').slice(0, n).join('\n') : all.split(/\n(?=commit [0-9a-f]{40})/).slice(0, n).join('\n');
    }
    const range = args.find(a => /^[^-].*\.\.[^.]/.test(a));
    if (!range) return undefined;
    const [x, y] = range.split('..'), a = revOr(w, x), b = revOr(w, y || 'HEAD'), skip = ancestors(w, a);
    return [...ancestors(w, b)].filter(c => !skip.has(c)).map(c => w.commits[c]).sort((p, q) => q.n - p.n)
      .map(c => { const l = labels(w, c.id); return `${short(c.id)}${l.length ? ` (${l.join(', ')})` : ''} ${first(c.msg)}`; }).join('\n');
  },
  push(w, args) {
    if (!flags(args, '--delete', '-d')) return undefined;
    const [remote, name] = positional(args);
    const gh = w.github.repos[(/github\.com[/:]([\w.-]+\/[\w.-]+?)(?:\.git)?$/.exec(w.remotes[remote] || '') || [])[1]];
    if (!gh) fail(`fatal: '${remote}' does not appear to be a git repository`);
    if (gh.tags[name]) { delete gh.tags[name]; return `To ${w.remotes[remote]}\n - [deleted]         ${name}`; }
    if (gh.branches[name]) { delete gh.branches[name]; delete w.tracking[remote + '/' + name]; return `To ${w.remotes[remote]}\n - [deleted]         ${name}`; }
    fail(`error: unable to delete '${name}': remote ref does not exist`);
  },
};
function detachMaybe(w, args, cmd) {
  const pos = positional(args), name = pos[0];
  if (flags(args, '-c', '-b') || !name || args[0] === '--') return undefined;
  const wantDetach = flags(args, '--detach', '-d');
  if (!wantDetach && (cmd === 'switch' || w.branches[name] || w.tracking['origin/' + name] || w.index[name] != null)) return undefined;
  const id = resolve(w, name);
  if (!id) return undefined;
  if (w.bisect && !wantDetach) fail('You are bisecting: say git bisect good or git bisect bad (or git bisect reset to stop).');
  const from = here(w);
  moveTo(w, headTree(w), treeOf(w, id), 'checkout');
  w.detached = id;
  logRef(w, `checkout: moving from ${from} to ${name}`);
  return `Note: switching to '${name}'.\n\nYou are in 'detached HEAD' state: HEAD points at a commit, not at a branch.\nCommits you make here belong to no branch. To keep them: git switch -c <new-branch-name>\n\nHEAD is now at ${short(id)} ${first(w.commits[id].msg)}`;
}

// ------------------------------------------------------------------ commands the little git doesn't have at all

Object.assign(EXT.git, {
  'hash-object'(w, args) { return positional(args).map(f => { if (w.files[f] == null) fail(`fatal: could not open '${f}' for reading: No such file or directory`); return blobId(onAdd(w, f, w.files[f])); }).join('\n'); },
  'cat-file'(w, args) {
    const name = positional(args)[0], o = name && findObject(w, name);
    if (!name || !flags(args, '-t', '-p', '-s')) fail('usage: git cat-file (-t | -p) <object>   (-t: its type, -p: print it)');
    if (!o) fail(`fatal: Not a valid object name ${name}`);
    if (args.includes('-t')) return o.type;
    if (o.type === 'blob') return args.includes('-s') ? String(utf8(o.text).length) : o.text.replace(/\n$/, '');
    if (o.type === 'tree') return lsTree(o.entries);
    const c = o.commit;
    return [`tree ${treeObjects(c.tree).id}`, ...c.parents.map(p => 'parent ' + p), 'author you <you@example.com>', 'committer you <you@example.com>', '', c.msg].join('\n');
  },
  'ls-tree'(w, args) { const o = findObject(w, (positional(args)[0] || 'HEAD') + '^{tree}'); if (!o) fail('fatal: not a tree object'); return lsTree(o.entries); },
  'rev-parse'(w, args) { return positional(args).map(n => { const o = findObject(w, n); if (!o) fail(`fatal: ambiguous argument '${n}': unknown revision or path not in the working tree.`); return args.includes('--short') ? short(o.id) : o.id; }).join('\n'); },
  'ls-files'(w, args) {
    const paths = Object.keys(w.index).sort();
    if (!args.includes('--eol')) return paths.join('\n');
    return paths.map(p => `i/${eolOf(w.index[p]).padEnd(5)} w/${eolOf(w.files[p]).padEnd(5)} attr/${attrs(w, p).shown.padEnd(17)} \t${p}`).join('\n');
  },
  'count-objects'(w) {
    const objects = allObjects(w), blobs = Object.values(objects).filter(o => o.type === 'blob');
    const bytes = blobs.reduce((n, o) => n + sizeOf(o.text), 0);
    return `count: ${Object.keys(objects).length + Object.keys(w.commits).length}\nsize: ${human(bytes)}`;
  },
  reset(w, args) {
    const mode = flags(args, '--hard') ? 'hard' : flags(args, '--soft') ? 'soft' : 'mixed', pos = positional(args);
    if (pos.length && mode === 'mixed' && !resolve(w, pos[0])) return CORE(w, ['restore', '--staged', ...pos]);
    if (w.rebasing || w.bisect) fail(`fatal: you are in the middle of ${w.rebasing ? 'a rebase (git rebase --abort ends it)' : 'a bisect (git bisect reset ends it)'}`);
    const name = pos[0] || 'HEAD', id = revOr(w, name), to = treeOf(w, id);
    if (mode === 'hard') hardTo(w, id);
    else if (mode === 'mixed') { w.index = clone(to); w.merging = null; w.picking = null; w.unmerged.clear(); }
    const moved = id !== headId(w);
    setHead(w, id);
    if (moved || name !== 'HEAD') logRef(w, `reset: moving to ${name}`);
    if (mode === 'hard') return `HEAD is now at ${short(id)} ${first(w.commits[id].msg)}`;
    const changed = Object.keys({ ...w.files, ...to }).filter(p => (to[p] != null || w.index[p] != null) && w.files[p] !== to[p]).sort();
    return mode === 'mixed' && changed.length ? 'Unstaged changes after reset:\n' + changed.map(p => `${w.files[p] == null ? 'D' : 'M'}\t${p}`).join('\n') : '';
  },
  stash(w, args) {
    const sub = positional(args)[0] || 'push';
    if (sub === 'list') return w.stash.map((s, k) => `stash@{${k}}: ${s.msg}`).join('\n');
    if (sub === 'push' || sub === 'save') {
      const h = headTree(w), id = headId(w); if (!id) fail('You do not have the initial commit yet');
      const paths = [...new Set([...Object.keys(h), ...Object.keys(w.index)])].filter(p => (w.files[p] ?? null) !== (h[p] ?? null) || (w.index[p] ?? null) !== (h[p] ?? null));
      if (!paths.length) return 'No local changes to save';
      const mi = args.indexOf('-m'), on = w.detached ? '(no branch)' : w.head;
      const msg = mi >= 0 ? `On ${on}: ${args[mi + 1]}` : `WIP on ${on}: ${short(id)} ${first(w.commits[id].msg)}`;
      w.stash.unshift({ base: id, msg, files: Object.fromEntries(paths.map(p => [p, w.files[p] ?? null])) });
      for (const p of paths) { if (h[p] == null) { delete w.files[p]; delete w.index[p]; } else { w.files[p] = h[p]; w.index[p] = h[p]; } }
      return `Saved working directory and index state ${msg}`;
    }
    if (sub === 'pop' || sub === 'apply' || sub === 'drop') {
      const s = w.stash[0]; if (!s) fail('error: No stash entries found.');
      const sid = sha256(JSON.stringify(s)).slice(0, 40);
      if (sub === 'drop') { w.stash.shift(); return `Dropped refs/stash@{0} (${sid})`; }
      const base = treeOf(w, s.base), out = [];
      const blocked = Object.keys(s.files).filter(p => (w.files[p] ?? null) !== (w.index[p] ?? null));
      if (blocked.length) fail(`error: Your local changes to the following files would be overwritten by merge:\n\t${blocked.join('\n\t')}\nPlease commit your changes or stash them before you merge.\nThe stash entry is kept in case you need it again.`);
      let conflict = false;
      for (const [p, t] of Object.entries(s.files)) {
        const m = diff3(base[p], w.files[p], t ?? undefined, 'Stashed changes');
        if (m.conflict) { conflict = true; w.files[p] = m.text ?? ''; w.unmerged.add(p); out.push('Auto-merging ' + p, `CONFLICT (content): Merge conflict in ${p}`); }
        else if (m.text == null) delete w.files[p]; else w.files[p] = m.text;
      }
      if (conflict) return out.concat('The stash entry is kept in case you need it again.').join('\n');
      out.push(CORE(w, ['status']));
      if (sub === 'pop') { w.stash.shift(); out.push(`Dropped refs/stash@{0} (${sid})`); }
      return out.join('\n');
    }
    fail('this little git knows: git stash, git stash list, git stash pop, git stash apply, git stash drop');
  },
  'cherry-pick': (w, args) => pick(w, args, 'cherry-pick'),
  revert: (w, args) => pick(w, args.filter(a => a !== '--no-edit'), 'revert'),
  rebase,
  reflog(w) { const n = w.reflog.length; return w.reflog.slice().reverse().map((e, k) => { const l = labels(w, e.id); return `${short(e.id)}${k === 0 && l.length ? ` (${l.join(', ')})` : ''} HEAD@{${k}}: ${e.msg}`; }).slice(0, Math.min(n, 40)).join('\n'); },
  bisect,
  submodule,
});

// ------------------------------------------------------------------ gh: more of a release's life

function ghMore(w, a, remoteRepo) {
  const [what, sub, ...rest] = a;
  if (what !== 'release' || !['edit', 'delete', 'upload', 'view', 'list'].includes(sub)) return undefined;
  const { gh: repo } = remoteRepo(w);
  const kind = r => (r.draft ? 'Draft' : r.prerelease ? 'Pre-release' : r.latest ? 'Latest' : '');
  if (sub === 'list') return repo.releases.slice().reverse().map(r => `${r.title}\t${kind(r)}\t${r.tag}`).join('\n') || 'no releases found';
  const tag = rest[0], rel = repo.releases.find(r => r.tag === tag);
  if (!tag || tag.startsWith('-')) fail(`usage: gh release ${sub} TAG`);
  if (!rel) fail('release not found');
  const relatest = () => { if (!repo.releases.some(r => r.latest)) { const c = repo.releases.filter(r => !r.prerelease && !r.draft).sort((x, y) => compareTagNames(x.tag, y.tag)).pop(); if (c) c.latest = true; } };
  if (sub === 'view') return `${rel.title}\n${kind(rel) || 'Published'} • ${rel.tag}\n\n${rel.notes || '(no notes)'}\n\nAssets\n${rel.assets.map(x => `${x.name}\t${human(x.size)}`).join('\n') || '(none)'}`;
  if (sub === 'delete') {
    if (!flags(rest, '--yes', '-y')) fail('--yes required when not running interactively\n(deleting a release takes its downloads away from everyone, at once: gh wants you to say so)');
    repo.releases.splice(repo.releases.indexOf(rel), 1);
    if (flags(rest, '--cleanup-tag')) delete repo.tags[tag];
    relatest();
    return `✓ Deleted release ${tag}`;
  }
  if (sub === 'upload') {
    const files = positional(rest.slice(1));
    for (const f of files) {
      if (w.files[f] == null) fail(`open ${f}: no such file or directory`);
      const old = rel.assets.findIndex(x => x.name === f);
      if (old >= 0 && !flags(rest, '--clobber')) fail(`asset under the same name already exists: [${f}]\n(--clobber replaces it)`);
      if (old >= 0) rel.assets.splice(old, 1);
      rel.assets.push({ name: f, size: sizeOf(w.files[f]), sha: sha256(w.files[f]) });
    }
    return `Successfully uploaded ${files.length} asset${files.length === 1 ? '' : 's'} to ${tag}`;
  }
  const val = n => { const i = rest.indexOf(n); return i >= 0 ? rest[i + 1] : null; };
  if (val('--title') != null) rel.title = val('--title');
  if (val('--notes') != null) rel.notes = val('--notes');
  if (flags(rest, '--prerelease')) { rel.prerelease = true; rel.latest = false; }
  if (flags(rest, '--prerelease=false')) rel.prerelease = false;
  if (flags(rest, '--draft')) { rel.draft = true; rel.latest = false; }
  if (flags(rest, '--draft=false')) rel.draft = false;
  if (flags(rest, '--latest')) {
    if (rel.prerelease || rel.draft) fail('HTTP 422: a pre-release or a draft can\'t be the latest release');
    repo.releases.forEach(r => { r.latest = r === rel; });
  }
  relatest();
  return `https://github.com/${repo.name}/releases/tag/${tag}`;
}

// ------------------------------------------------------------------ the shell's side: .git files, file(1), programs

function gitFile(w, f) {
  if ((w.files['.gitmodules'] || '').includes(`path = ${f}\n`)) fail(`cat: ${f}: Is a directory`);
  if (!f.startsWith('.git/') || !w.repo) return null;
  if (f === '.git/HEAD') return w.detached || `ref: refs/heads/${w.head}`;
  const b = /^\.git\/refs\/heads\/(.+)$/.exec(f), t = /^\.git\/refs\/tags\/(.+)$/.exec(f);
  if (b && w.branches[b[1]]) return w.branches[b[1]];
  if (t && w.tags[t[1]]) return w.tags[t[1]];
  fail(`cat: ${f}: No such file or directory`);
}
Object.assign(EXT.shell, {
  file(w, args) { return args.map(f => { const t = w.files[f]; if (t == null) return `${f}: cannot open \`${f}' (No such file or directory)`; return `${f}: ${/^#!/.test(t) ? 'Bourne-Again shell script text executable, ' : ''}ASCII text${/\r\n/.test(t) ? ', with CRLF line terminators' : ''}`; }).join('\n'); },
});
Object.assign(EXT, { around, more, prePush, onAdd, sizeOf, program, cat: gitFile, gh: ghMore });

export { eolOf, bisectNext };
