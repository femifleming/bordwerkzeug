// commands: the ordinary programs in /bin and /usr/bin, small versions of the ones on a Mac (BSD) and on Linux (GNU).
// Each is a function (or generator) of the process that runs it and gives back an exit code.
import { SysErr, basename, dirname, join, modeText, parseMode, bytes } from './fs.js';
import { SIGNALS } from './kernel.js';
import { test, printf } from './shell.js';
import { awk } from './awk.js';

export const COMMANDS = {};
const def = (name, mac, usage, what, fn, o = {}) => { fn.info = { mac, usage, what, ...o }; COMMANDS[name] = fn; };

/** read flags: opts(p, 'lar', 'n') → { l, a, r, n: 'value', _: rest }. Unknown ones end the program as the real one does */
function opts(p, flags, valued = '', o = {}) {
  const r = { _: [] }, a = p.args.map(String);
  for (let i = 0; i < a.length; i++) {
    const w = a[i];
    if (w === '--') { r._.push(...a.slice(i + 1)); break; }
    if (o.long && w.startsWith('--')) { const [k, v] = w.slice(2).split('='); if (o.long[k]) { r[o.long[k]] = v ?? true; continue; } }
    if (o.num && /^-\d+$/.test(w)) { r[o.num] = w.slice(1); continue; }
    if (w[0] !== '-' || w === '-') { r._.push(w); if (o.stop) { r._.push(...a.slice(i + 1)); break; } continue; }
    for (let k = 1; k < w.length; k++) {
      const c = w[k];
      if (valued.includes(c)) { const v = w.slice(k + 1) || a[++i]; if (v === undefined) { p.err(`${p.name}: option requires an argument -- ${c}\n`); p.exit(2); } r[c] = r[c] !== undefined && o.many ? [].concat(r[c], v) : v; break; }
      if (!flags.includes(c)) { p.err(`${p.name}: ${p.bsd ? 'illegal option' : 'invalid option'} -- ${p.bsd ? c : `'${c}'`}\n`); const u = COMMANDS[p.name]; if (u && u.info.usage) p.err(`usage: ${u.info.usage}\n`); p.exit(p.name === 'grep' || p.name === 'ls' ? 2 : 1); }
      r[c] = true;
    }
  }
  return r;
}
const why = (p, e, path = e.path) => { if (!(e instanceof SysErr)) throw e; p.err(`${p.name}: ${path ? path + ': ' : ''}${e.message}\n`); return 1; };
/** the texts named, or what comes in on the standard input. `-` is the input too */
function* inputs(p, files) {
  const out = []; out.code = 0;
  for (const f of files.length ? files : ['-']) {
    if (f === '-') { out.push({ name: '', text: yield* p.all(0) }); continue; }
    try { const s = p.stat(f); if (s.type === 'dir') throw new SysErr('EISDIR', f); if (s.type === 'dev') { out.push({ name: f, text: '' }); continue; } out.push({ name: f, text: p.read(f) }); } catch (e) { out.code = why(p, e, f); }
  }
  return out;
}
const linesOf = t => { if (!t) return []; const l = t.split('\n'); if (l[l.length - 1] === '') l.pop(); return l; };
const put = (p, l) => { if (l.length) p.out(l.join('\n') + '\n'); };
const pad = (s, n) => String(s).padStart(n);
const human = n => { if (n < 1024) return n + 'B'; let i = -1; do { n /= 1024; i++; } while (n >= 1000 && i < 4); return (n < 10 ? n.toFixed(1) : Math.round(n)) + 'KMGTP'[i]; };
const MON = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'], DAY = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
const two = n => String(n).padStart(2, '0');
function stamp(p, t) { const d = new Date(t), old = Math.abs(p.now - t) > 180 * 86400000; return `${p.bsd ? pad(d.getUTCDate(), 2) + ' ' + MON[d.getUTCMonth()] : MON[d.getUTCMonth()] + ' ' + pad(d.getUTCDate(), 2)} ${old ? pad(d.getUTCFullYear(), 5) : two(d.getUTCHours()) + ':' + two(d.getUTCMinutes())}`; }
export function strftime(f, t) {
  const d = new Date(t), h = d.getUTCHours();
  return f.replace(/%([a-zA-Z%])/g, (m, c) => ({ Y: d.getUTCFullYear(), m: two(d.getUTCMonth() + 1), d: two(d.getUTCDate()), H: two(h), M: two(d.getUTCMinutes()), S: two(d.getUTCSeconds()), y: two(d.getUTCFullYear() % 100), b: MON[d.getUTCMonth()], a: DAY[d.getUTCDay()], e: pad(d.getUTCDate(), 2), s: Math.floor(t / 1000), F: strftime2(d), T: `${two(h)}:${two(d.getUTCMinutes())}:${two(d.getUTCSeconds())}`, Z: 'UTC', z: '+0000', I: two(h % 12 || 12), p: h < 12 ? 'AM' : 'PM', j: String(Math.floor((t - Date.UTC(d.getUTCFullYear(), 0, 1)) / 86400000) + 1).padStart(3, '0'), u: d.getUTCDay() || 7, n: '\n', t: '\t', '%': '%' }[c] ?? m));
}
const strftime2 = d => `${d.getUTCFullYear()}-${two(d.getUTCMonth() + 1)}-${two(d.getUTCDate())}`;

/** a basic or extended regular expression as a JavaScript one */
export function regex(src, { ext = false, flags = '', fixed = false } = {}) {
  if (fixed) return new RegExp(src.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), flags);
  let o = '';
  for (let i = 0; i < src.length; i++) {
    const c = src[i];
    if (c === '[') {
      let j = i + 1; if (src[j] === '^') j++; if (src[j] === ']') j++;
      while (j < src.length && src[j] !== ']') { if (src[j] === '[' && src[j + 1] === ':') j = src.indexOf(':]', j) + 1; j++; }
      if (j >= src.length) throw new Error('brackets ([ ]) not balanced');
      o += src.slice(i, j + 1).replace(/^\[(\^?)\]/, '[$1\\]').replace(/\[:(\w+):\]/g, (m, n) => ({ alpha: 'A-Za-z', digit: '0-9', alnum: 'A-Za-z0-9', upper: 'A-Z', lower: 'a-z', space: '\\s', punct: '!-\\/:-@\\[-`{-~', blank: ' \\t' }[n] || m)); i = j; continue;
    }
    if (c === '\\') { const n = src[++i] ?? ''; if (!ext && '(){}|+?'.includes(n) && n) o += n; else if (n === '<' || n === '>') o += '\\b'; else o += '\\' + n; continue; }
    if (!ext && '(){}|+?'.includes(c)) { o += '\\' + c; continue; }
    if (!ext && c === '*' && (o === '' || o === '^')) { o += '\\*'; continue; }
    o += c;
  }
  return new RegExp(o, flags);
}

// ------------------------------------------------------------------ looking at folders and files

def('ls', '/bin', 'ls [-1AadFhlRrSt] [file ...]', 'list what is in a folder', p => {
  const o = opts(p, '1AadFhlRrStGi'), fs = p.m.fs; let code = 0;
  const cmp = (a, b) => (o.t ? b.n.mtime - a.n.mtime : o.S ? fs.size(b.n) - fs.size(a.n) : 0) || p.m.collate(a.name, b.name);
  const order = l => { l.sort(cmp); if (o.r) l.reverse(); return l; };
  const label = x => x.name + (o.F ? { dir: '/', link: '@' }[x.n.type] || (x.n.mode & 0o111 ? '*' : '') : '');
  const show = l => {
    if (!l.length) return;
    if (o.l) {
      const rows = l.map(x => [modeText(x.n), x.n.nlink, p.m.userName(x.n.uid), p.m.groupName(x.n.gid), o.h ? human(fs.size(x.n)) : fs.size(x.n), stamp(p, x.n.mtime), label(x) + (x.n.type === 'link' ? ' -> ' + x.n.target : '')]);
      const w = k => Math.max(...rows.map(r => String(r[k]).length)), W = [1, 2, 3, 4].map(w);
      for (const r of rows) p.out(`${r[0]}${p.bsd ? ' ' : ''} ${pad(r[1], W[0])} ${r[2].padEnd(W[1])}${p.bsd ? ' ' : ''} ${r[3].padEnd(W[2])}${p.bsd ? ' ' : ''} ${pad(r[4], W[3])} ${r[5]} ${r[6]}\n`);
    } else if (o[1] || !p.isTty(1)) for (const x of l) p.out((o.i ? x.n.ino + ' ' : '') + label(x) + '\n');
    else {
      const n = l.map(label), w = Math.max(...n.map(s => s.length)) + 2, cols = Math.max(1, Math.floor((p.tty.cols || 80) / w)), rows = Math.ceil(n.length / cols);
      for (let r = 0; r < rows; r++) { let s = ''; for (let c = r; c < n.length; c += rows) s += n[c].padEnd(w); p.out(s.trimEnd() + '\n'); }
    }
  };
  const files = [], dirs = [];
  for (const f of o._.length ? o._ : ['.']) try { const n = o.d || o.l && !/\/$/.test(f) && p.lstat(f).type === 'link' ? p.lstat(f) : p.stat(f); (n.type === 'dir' && !o.d ? dirs : files).push({ name: f, n }); } catch (e) { why(p, p.bsd ? e : new SysErr(e.code, ''), p.bsd ? f : `cannot access '${f}'`); code = p.bsd ? 1 : 2; }
  show(order(files)); let first = !files.length; const many = o._.length > 1 || o.R;
  const dir = (path) => {
    if (many) { p.out((first ? '' : '\n') + (o._.length > 1 || !first ? path + ':\n' : p.bsd ? '' : path + ':\n')); } first = false;
    let names; try { names = p.readdir(path); } catch (e) { code = why(p, e, path); return; }
    let l = names.map(name => ({ name, n: p.lstat(join(path, name)) })); if (!o.a && !o.A) l = l.filter(x => x.name[0] !== '.');
    if (o.a) l.push({ name: '.', n: p.stat(path) }, { name: '..', n: p.stat(path + '/..') });
    if (o.l) p.out('total ' + l.reduce((s, x) => s + (x.n.type === 'dir' ? 0 : Math.ceil(fs.size(x.n) / 4096) * (p.bsd ? 8 : 4)), 0) + '\n');
    show(order(l)); if (o.R) for (const x of l) if (x.n.type === 'dir' && !/^\.\.?$/.test(x.name)) dir((path === '/' ? '' : path) + '/' + x.name);
  };
  for (const d of order(dirs)) dir(d.name);
  return code;
});
def('cat', '/bin', 'cat [-nb] [file ...]', 'print files, one after the other', function* (p) {
  const o = opts(p, 'nbu'); let k = 0, code = 0;
  for (const f of o._.length ? o._ : ['-']) {
    if (f === '-') { for (;;) { const l = yield* p.line(0); if (l === null) break; p.out((o.n || o.b && l !== '\n' ? pad(++k, 6) + '\t' : '') + l); yield* p.flush(); } continue; }
    const r = yield* inputs(p, [f]); code ||= r.code; if (!r.length) continue;
    p.out(o.n || o.b ? r[0].text.replace(/^.*\n|.+$/gm, l => o.b && l === '\n' ? l : pad(++k, 6) + '\t' + l) : r[0].text); yield* p.flush();
  }
  return code;
});
for (const n of ['less', 'more']) def(n, '/usr/bin', n + ' [file ...]', 'read a long text page by page (here it is printed whole)', function* (p) { const r = yield* inputs(p, opts(p, 'RNSFX')._); for (const x of r) p.out(x.text); return r.code; });
for (const [n, first] of [['head', true], ['tail', false]]) def(n, '/usr/bin', first ? 'head [-n lines] [file ...]' : 'tail [-f] [-n lines] [file ...]', first ? 'print the first lines' : 'print the last lines, or follow a file as it grows', function* (p) {
  const o = opts(p, 'fqF', 'nc', { num: 'n' }), many = o._.length > 1;
  const cut = t => { if (o.c) return first ? t.slice(0, +o.c) : t.slice(-o.c); const l = t.match(/[^\n]*\n|[^\n]+$/g) || [], k = String(o.n ?? 10); if (!/^[-+]?\d+$/.test(k)) { p.err(`${n}: illegal line count -- ${k}\n`); p.exit(1); } const v = +k; return (first ? (v < 0 ? l.slice(0, v) : l.slice(0, v)) : k[0] === '+' ? l.slice(v - 1) : Math.abs(v) ? l.slice(-Math.abs(v)) : []).join(''); };
  if (first && !o._.length && !o.c) { for (let i = 0; i < (+o.n || (o.n === undefined ? 10 : 0)); i++) { const l = yield* p.line(0); if (l === null) break; p.out(l); } return 0; }
  const r = yield* inputs(p, o._); r.forEach((x, i) => p.out((many ? (i ? '\n' : '') + `==> ${x.name} <==\n` : '') + cut(x.text)));
  if (!first && o.f && o._.length) { let at = p.read(o._[0]).length; for (;;) { yield* p.sleep(250); const t = p.read(o._[0]); if (t.length < at) at = 0; if (t.length > at) { p.out(t.slice(at)); at = t.length; } } }
  return r.code;
});
def('wc', '/usr/bin', 'wc [-clmw] [file ...]', 'count lines, words and bytes', function* (p) {
  const o = opts(p, 'clmw'), all = !o.c && !o.l && !o.m && !o.w, r = yield* inputs(p, o._), sum = [0, 0, 0];
  const row = (c, name) => { const s = c.filter((v, i) => all || [o.l, o.w, o.c || o.m][i]).map(v => p.bsd ? pad(v, 8) : all ? pad(v, 3) : v).join(p.bsd ? '' : ' '); p.out(s + (name ? ' ' + name : '') + '\n'); };
  for (const x of r) { const c = [(x.text.match(/\n/g) || []).length, (x.text.match(/\S+/g) || []).length, o.m ? [...x.text].length : bytes(x.text)]; c.forEach((v, i) => { sum[i] += v; }); row(c, x.name); }
  if (r.length > 1) row(sum, 'total'); return r.code;
});
def('file', '/usr/bin', 'file file ...', 'say what kind of file it is', p => { for (const f of opts(p, 'b')._) { let s; try { const n = p.lstat(f), t = n.data || ''; s = n.type === 'dir' ? 'directory' : n.type === 'link' ? `symbolic link to ${n.target}` : n.exe ? (p.bsd ? 'Mach-O 64-bit executable arm64' : 'ELF 64-bit LSB pie executable, ARM aarch64') : !t ? 'empty' : /^#!.*\b(\w+)\s*$/m.test(t.split('\n')[0]) ? `${/(\w+)\s*$/.exec(t.split('\n')[0])[1]} script text executable, ASCII text` : /^\s*[{[]/.test(t) ? 'JSON data' : /[^\x00-\x7f]/.test(t) ? 'Unicode text, UTF-8 text' : 'ASCII text'; } catch { s = `cannot open \`${f}' (No such file or directory)`; } p.out(`${f}: ${s}\n`); } });
def('stat', '/usr/bin', 'stat file ...', 'print what the filesystem knows about a file', p => { for (const f of opts(p, 'x', 'fc')._) { const n = p.lstat(f), u = p.m.userName(n.uid), g = p.m.groupName(n.gid); p.out(`  File: "${f}"\n  Size: ${p.m.fs.size(n)}\tFileType: ${{ dir: 'Directory', link: 'Symbolic Link' }[n.type] || 'Regular File'}\n  Mode: (${(n.mode & 0o7777).toString(8).padStart(4, '0')}/${modeText(n)})  Uid: (${n.uid}/${u})  Gid: (${n.gid}/${g})\nInode: ${n.ino}  Links: ${n.nlink}\nModify: ${strftime('%a %b %e %T %Y', n.mtime)}\n`); } });
def('du', '/usr/bin', 'du [-hsk] [file ...]', 'how much room folders take', p => { const o = opts(p, 'hska'), fs = p.m.fs, kb = n => Math.ceil(fs.size(n) / 4096) * 4, one = f => { const l = fs.list(f, p.o()).filter(x => x.node.type !== 'dir'), root = p.m.fs.realpath(f, p.o()); const sum = d => l.filter(x => (x.path + '/').startsWith(d + '/')).reduce((s, x) => s + kb(x.node), 0); const say = (d, name) => { const k = sum(d); p.out(`${o.h ? pad(human(k * 1024), 4) : k * (p.bsd && !o.k ? 2 : 1)}\t${name}\n`); }; if (!o.s) for (const x of fs.list(f, p.o()).filter(x => x.node.type === 'dir' && x.path !== root).reverse()) say(x.path, f + x.path.slice(root.length)); say(root, f); }; for (const f of o._.length ? o._ : ['.']) one(f); });
def('df', '/bin', 'df [-h]', 'how full the disks are', p => { opts(p, 'hk'); p.out('Filesystem     Size   Used  Avail Capacity  Mounted on\n/dev/disk3s1s1 460Gi   12Gi  181Gi     7%    /\n'); });

// ------------------------------------------------------------------ making, copying, moving, removing

def('mkdir', '/bin', 'mkdir [-pv] [-m mode] directory ...', 'make folders', p => {
  const o = opts(p, 'pv', 'm'); let code = 0; if (!o._.length) { p.err('usage: mkdir [-pv] [-m mode] directory_name ...\n'); return 64; }
  for (const f of o._) try { if (o.p) { let at = f[0] === '/' ? '' : '.'; for (const s of f.split('/').filter(Boolean)) { at = at === '.' ? s : at + '/' + s; if (!p.isDir(at)) p.m.fs.mkdir(at, p.o()); } } else p.m.fs.mkdir(f, p.o()); if (o.m) p.m.fs.chmod(f, parseMode(o.m, 0o777, true), p.o()); if (o.v) p.out(f + '\n'); } catch (e) { code = why(p, e, e.code === 'ENOENT' ? dirname(f) : f); }
  return code;
});
def('rmdir', '/bin', 'rmdir [-p] directory ...', 'remove empty folders', p => { let c = 0; for (const f of opts(p, 'p')._) try { p.m.fs.rmdir(f, p.o()); } catch (e) { c = why(p, e, f); } return c; });
def('touch', '/usr/bin', 'touch [-c] file ...', 'make an empty file, or set its time to now', p => { let c = 0; const o = opts(p, 'cam', 't'); for (const f of o._) try { if (p.exists(f)) p.m.fs.utimes(f, p.now, p.o()); else if (!o.c) p.write(f, ''); } catch (e) { c = why(p, e, f); } return c; });
function* sure(p, text) { p.err(text); const l = yield* p.line(0); return /^y/i.test(l || ''); }
def('rm', '/bin', 'rm [-dfiRrv] file ...', 'remove files for good (there is no bin to get them back from)', function* (p) {
  const o = opts(p, 'dfiRrv'), fs = p.m.fs, deep = o.r || o.R; let code = 0; if (!o._.length) { if (o.f) return 0; p.err('usage: rm [-f | -i] [-dIPRrvWx] file ...\n'); return 64; }
  const kill = function* (f) { const n = p.lstat(f); if (n.type === 'dir') { for (const k of p.readdir(f)) yield* kill(f.replace(/\/$/, '') + '/' + k); if (o.i && !(yield* sure(p, `remove ${f}? `))) return; fs.rmdir(f, p.o()); } else { if (o.i && !(yield* sure(p, `remove ${f}? `))) return; fs.unlink(f, p.o()); } if (o.v) p.out(f + '\n'); };
  for (const f of o._) { if (/^(.*\/)?\.\.?\/?$/.test(f)) { p.err('rm: "." and ".." may not be removed\n'); code = 1; continue; } if (f === '/') { p.err('rm: "/" may not be removed\n'); code = 1; continue; } try { if (p.lstat(f).type === 'dir' && !deep) { p.err(p.bsd ? `rm: ${f}: is a directory\n` : `rm: cannot remove '${f}': Is a directory\n`); code = 1; continue; } yield* kill(f); } catch (e) { if (!(e instanceof SysErr)) throw e; if (!(o.f && e.code === 'ENOENT')) code = why(p, e, f); } }
  return code;
});
const into = (p, to, from) => p.isDir(to) ? to.replace(/(.)\/$/, '$1') + '/' + basename(from) : to;
def('cp', '/bin', 'cp [-afinpRrv] source ... target', 'copy files, or folders with -R', function* (p) {
  const o = opts(p, 'afinpRrv'), deep = o.r || o.R || o.a, fs = p.m.fs; let code = 0; if (o._.length < 2) { p.err('usage: cp [-R] [-fi | -n] [-apv] source_file target_file\n       cp [-R] [-fi | -n] [-apv] source_file ... target_directory\n'); return 64; }
  const to = o._.pop(); if (o._.length > 1 && !p.isDir(to)) return p.fail(`${to} is not a directory`, 64);
  const copy = (a, b) => { const n = deep ? p.lstat(a) : p.stat(a); if (n.type === 'dir') { const l = p.readdir(a); if (!p.exists(b)) fs.mkdir(b, p.o({ mode: n.mode })); for (const k of l) copy(a + '/' + k, b + '/' + k); } else if (n.type === 'link') fs.symlink(n.target, b, p.o()); else { const t = p.read(a), x = fs.write(b, t, p.o({ mode: n.mode })); if (n.exe) x.exe = n.exe; if (n.size != null) x.size = n.size; if (o.p || o.a) { x.mtime = n.mtime; x.mode = n.mode; } } if (o.v) p.out(`${a} -> ${b}\n`); };
  for (const f of o._) try { const b = into(p, to, f), n = p.stat(f); if (n.type === 'dir' && !deep) { p.err(`cp: ${f} is a directory (not copied).\n`); code = 1; continue; } if (p.exists(b) && p.stat(b) === n) { p.err(`cp: ${b} and ${f} are identical (not copied).\n`); code = 1; continue; } if (p.exists(b) && o.n) continue; if (p.exists(b) && o.i && !(yield* sure(p, `overwrite ${b}? (y/n [n]) `))) continue; copy(f.replace(/(.)\/$/, '$1'), b); } catch (e) { code = why(p, e); }
  return code;
});
def('mv', '/bin', 'mv [-finv] source ... target', 'move files, or give one another name', function* (p) {
  const o = opts(p, 'finv'); let code = 0; if (o._.length < 2) { p.err('usage: mv [-f | -i | -n] [-hv] source target\n       mv [-f | -i | -n] [-v] source ... directory\n'); return 64; }
  const to = o._.pop(); if (o._.length > 1 && !p.isDir(to)) return p.fail(`${to} is not a directory`, 64);
  for (const f of o._) try { const b = into(p, to, f); if (p.exists(b) && o.n) continue; if (p.exists(b) && o.i && !(yield* sure(p, `overwrite ${b}? (y/n [n]) `))) continue; p.m.fs.rename(f, b, p.o()); if (o.v) p.out(`${f} -> ${b}\n`); } catch (e) { code = why(p, e.code === 'EINVAL' ? e : e, `rename ${f} to ${into(p, to, f)}`); }
  return code;
});
def('ln', '/bin', 'ln [-fs] source [target]', 'give a file a second name, or make a link that points to a name', p => { const o = opts(p, 'fsnv'), [a, b = basename(a || '')] = o._; if (!a) { p.err('usage: ln [-s [-F] | -L | -P] [-f | -i] [-hnv] source_file [target_file]\n'); return 1; } const t = into(p, b, a); if (o.f && p.exists(t)) p.m.fs.unlink(t, p.o()); try { if (o.s) p.m.fs.symlink(a, t, p.o()); else p.m.fs.link(a, t, p.o()); } catch (e) { return why(p, e, e.code === 'EPERM' ? a : t); } });
def('readlink', '/usr/bin', 'readlink [-f] file', 'where a link points', p => { const o = opts(p, 'fn'); try { p.out((o.f ? p.m.fs.realpath(o._[0], p.o()) : p.lstat(o._[0]).target ?? p.exit(1)) + '\n'); } catch (e) { if (e instanceof SysErr) return 1; throw e; } });
def('realpath', '/bin', 'realpath [file]', 'the whole path with every link followed', p => { p.out(p.m.fs.realpath(p.args[0] || '.', p.o()) + '\n'); });
def('basename', '/usr/bin', 'basename string [suffix]', 'the last part of a path', p => { let b = basename(p.args[0] || ''); if (p.args[1] && b !== p.args[1] && b.endsWith(p.args[1])) b = b.slice(0, -p.args[1].length); p.out(b + '\n'); });
def('dirname', '/usr/bin', 'dirname string', 'a path without its last part', p => { p.out(dirname(p.args[0] || '') + '\n'); });
def('mktemp', '/usr/bin', 'mktemp [-d]', 'make a new file with a name nobody else has', p => { const o = opts(p, 'd', 't'); let f; do f = '/tmp/tmp.' + (p.pid * 7919 + p.m.fs.changes * 131 + 1e6).toString(36).slice(-6).toUpperCase() + 'aQ'; while (p.exists(f)); if (o.d) p.m.fs.mkdir(f, p.o({ mode: 0o700 })); else p.write(f, '', { mode: 0o600 }); p.out(f + '\n'); });
def('chmod', '/bin', 'chmod [-Rv] mode file ...', 'change who may do what with a file', p => {
  const o = { _: [] }; for (const w of p.args.map(String)) if (/^-[Rv]+$/.test(w)) o.R = o.R || w.includes('R'); else o._.push(w); const mode = o._.shift(); let code = 0; if (!o._.length) { p.err('usage: chmod [-fhv] [-R [-H | -L | -P]] mode file ...\n'); return 1; }
  const set = f => { const n = p.stat(f), m = parseMode(mode, n.mode, n.type === 'dir', p.umask); if (m === null) { p.err(`chmod: Invalid file mode: ${mode}\n`); p.exit(1); } p.m.fs.chmod(f, m, p.o()); if (o.R && n.type === 'dir') for (const k of p.readdir(f)) set(f + '/' + k); };
  for (const f of o._) try { set(f); } catch (e) { code = why(p, e.code === 'EPERM' ? new SysErr('EPERM', '') : e, e.code === 'EPERM' ? `Unable to change file mode on ${f}` : f); } return code;
});
const owner = (name, group) => p => { const o = opts(p, 'R'), who = o._.shift() || '', [u, g] = group ? [null, who] : who.split(':'); let code = 0; const uid = u ? p.m.users[u]?.uid ?? (/^\d+$/.test(u) ? +u : null) : undefined, gid = g ? p.m.groups[g] : undefined; if (uid === null) return p.fail(`${u}: illegal user name`); if (g && gid === undefined) return p.fail(`${g}: illegal group name`); const set = f => { p.m.fs.chown(f, uid, gid, p.o()); if (o.R && p.isDir(f)) for (const k of p.readdir(f)) set(f + '/' + k); }; for (const f of o._) try { set(f); } catch (e) { code = why(p, e, f); } return code; };
def('chown', '/usr/sbin', 'chown [-R] owner[:group] file ...', 'give a file to somebody else', owner('chown')); def('chgrp', '/usr/bin', 'chgrp [-R] group file ...', 'give a file to another group', owner('chgrp', true));

// ------------------------------------------------------------------ text

def('grep', '/usr/bin', 'grep [-EFHLRchilnoqrvwx] [-A num] [-B num] [-e pattern] [pattern] [file ...]', 'print the lines that match a pattern', function* (p) {
  const o = opts(p, 'EFGHLRchilnoqrsvwxI', 'eABCm', { many: true, long: { color: 'color', include: 'include' } }); const pats = o.e ? [].concat(o.e) : [o._.shift()];
  if (pats[0] === undefined) { p.err('usage: grep [-abcdDEFGHhIiJLlMmnOopqRSsUVvwXxZz] [-A num] [-B num] [-C[num]]\n\t[-e pattern] [-f file] [pattern] [file ...]\n'); return 2; }
  let re; try { re = pats.flatMap(x => x.split('\n')).map(x => regex(x, { ext: o.E || p.name === 'egrep', fixed: o.F, flags: 'g' + (o.i ? 'i' : '') })); if (o.w || o.x) re = re.map(r => new RegExp(o.x ? `^(?:${r.source})$` : `\\b(?:${r.source})\\b`, r.flags)); } catch (e) { p.err(`grep: ${e.message.replace(/^Invalid regular expression: /, '')}\n`); return 2; }
  const hit = l => re.some(r => { r.lastIndex = 0; return r.test(l); }), deep = o.r || o.R; let code = 0, any = false, files = o._;
  if (deep) { const list = []; for (const f of files.length ? files : ['.']) { let n; try { n = p.stat(f); } catch (e) { why(p, e, f); code = 2; continue; } if (n.type !== 'dir') list.push(f); else { const root = p.m.fs.realpath(f, p.o()); for (const x of p.m.fs.list(f, p.o())) if (x.node.type === 'file') { const name = f.replace(/\/$/, '') + x.path.slice(root === '/' ? 0 : root.length); if (!o.include || globRe(o.include).test(basename(name))) list.push(name); } } } files = list; if (!files.length) return code || 1; }
  if (!files.length) { let k = 0, count = 0; for (;;) { const s = yield* p.line(0); if (s === null) break; k++; const l = s.replace(/\n$/, ''); if (hit(l) === !!o.v) continue; any = true; count++; if (o.q) return 0; if (o.c || o.l) continue; if (o.o) { for (const r of re) for (const m of l.matchAll(r)) if (m[0]) p.out((o.n ? k + ':' : '') + m[0] + '\n'); } else p.out((o.n ? k + ':' : '') + l + '\n'); if (o.m && count >= +o.m) break; yield* p.flush(); } if (o.c) p.out(count + '\n'); if (o.l && any) p.out('(standard input)\n'); return any ? 0 : 1; }
  const name = (files.length > 1 || deep || o.H) && !o.h, before = +(o.B ?? o.C ?? 0), after = +(o.A ?? o.C ?? 0);
  for (const f of files) {
    if (p.isDir(f)) { p.err(`grep: ${f}: Is a directory\n`); code = 2; continue; } const r = yield* inputs(p, [f]); if (!r.length) { code = 2; continue; }
    const l = linesOf(r[0].text), hits = l.map((x, i) => hit(x) !== !!o.v ? i : -1).filter(i => i >= 0).slice(0, o.m ? +o.m : undefined), pre = name ? f + ':' : ''; if (hits.length) any = true; if (o.q) { if (any) return 0; continue; }
    if (o.l) { if (hits.length) p.out(f + '\n'); continue; } if (o.L) { if (!hits.length) p.out(f + '\n'); continue; } if (o.c) { p.out(pre + hits.length + '\n'); continue; }
    if (o.o) { for (const i of hits) for (const x of re) for (const m of l[i].matchAll(x)) if (m[0]) p.out(pre + (o.n ? i + 1 + ':' : '') + m[0] + '\n'); continue; }
    let last = -1; const set = new Set(hits); for (const i of hits) for (let k = Math.max(last + 1, i - before); k <= Math.min(l.length - 1, i + after); k++) { if (last >= 0 && k > last + 1 && (before || after)) p.out('--\n'); const c = set.has(k) ? ':' : '-'; p.out((name ? f + c : '') + (o.n ? k + 1 + c : '') + l[k] + '\n'); last = k; }
  }
  return code || (any ? 0 : 1);
});
COMMANDS.egrep = Object.assign(function* (p) { return yield* COMMANDS.grep(p); }, { info: { ...COMMANDS.grep.info, what: 'grep -E' } });
const natural = s => { const m = /^\s*-?\d*\.?\d+/.exec(s); return m ? parseFloat(m[0]) : 0; };
def('sort', '/usr/bin', 'sort [-fnrsuh] [-k field] [-t char] [-o output] [file ...]', 'put lines in order', function* (p) {
  const o = opts(p, 'bfnrsuhV', 'kto', { many: true }), r = yield* inputs(p, o._), sep = o.t, keys = o.k ? [].concat(o.k) : [];
  const size = s => natural(s) * ({ K: 1, M: 2, G: 3, T: 4 }[(/\d\s*([KMGT])/.exec(s) || [])[1]] ? 1024 ** { K: 1, M: 2, G: 3, T: 4 }[/\d\s*([KMGT])/.exec(s)[1]] : 1);
  const val = (l, f) => { const f2 = sep ? l.split(sep) : l.match(/\s*\S+/g) || []; const [a, b] = f.split(',').map(x => parseInt(x)); return f2.slice(a - 1, b || undefined).join(sep || ''); };
  const one = (a, b, fl) => { const n = /n/.test(fl), h = /h/.test(fl), f = /f/.test(fl); const c = h ? size(a) - size(b) : n ? natural(a) - natural(b) : f ? (a = a.toLowerCase(), b = b.toLowerCase(), a < b ? -1 : a > b ? 1 : 0) : p.bsd ? (a < b ? -1 : a > b ? 1 : 0) : p.m.collate(a, b); return /r/.test(fl) ? -c : c; };
  const all = (o.n ? 'n' : '') + (o.h ? 'h' : '') + (o.f ? 'f' : '') + (o.r ? 'r' : ''), key = (a, b) => { for (const k of keys) { const own = k.replace(/[\d.,b]/g, ''), c = one(val(a, k), val(b, k), own || all); if (c) return c; } return keys.length ? 0 : one(a, b, all); };
  let l = r.flatMap(x => linesOf(x.text)); l.sort((a, b) => key(a, b) || (o.s || o.u ? 0 : one(a, b, o.r ? 'r' : ''))); if (o.u) l = l.filter((x, i) => !i || key(l[i - 1], x) !== 0);
  const t = l.length ? l.join('\n') + '\n' : ''; if (o.o) p.write(o.o, t); else p.out(t); return r.code;
});
def('uniq', '/usr/bin', 'uniq [-cdiu] [file]', 'drop a line when it is the same as the one before', function* (p) { const o = opts(p, 'cdiu'), r = yield* inputs(p, o._.slice(0, 1)), g = []; for (const l of linesOf(r[0]?.text)) { const k = o.i ? l.toLowerCase() : l, z = g[g.length - 1]; if (z && z.k === k) z.n++; else g.push({ k, l, n: 1 }); } put(p, g.filter(x => (!o.d || x.n > 1) && (!o.u || x.n === 1)).map(x => (o.c ? pad(x.n, p.bsd ? 4 : 7) + ' ' : '') + x.l)); return r.code; });
def('cut', '/usr/bin', 'cut -f list [-d delim] [file ...]  |  cut -c list [file ...]', 'keep some columns of every line', function* (p) {
  const o = opts(p, 's', 'fdcb'), r = yield* inputs(p, o._), list = o.f || o.c || o.b; if (!list) { p.err('usage: cut -b list [-n] [file ...]\n       cut -c list [file ...]\n       cut -f list [-s] [-w | -d delim] [file ...]\n'); return 1; }
  const on = list.split(',').map(x => { const m = /^(\d*)(-?)(\d*)$/.exec(x); if (!m) { p.err('cut: [-bcf] list: illegal list value\n'); p.exit(1); } return [+(m[1] || 1), m[2] ? +(m[3] || Infinity) : +m[1]]; }), keep = (v, i) => on.some(([a, b]) => i + 1 >= a && i + 1 <= b), d = o.d ?? '\t';
  put(p, r.flatMap(x => linesOf(x.text)).flatMap(l => o.f ? (l.includes(d) ? [l.split(d).filter(keep).join(d)] : o.s ? [] : [l]) : [[...l].filter(keep).join('')])); return r.code;
});
def('tr', '/usr/bin', 'tr [-cds] string1 [string2]', 'swap or delete single characters', function* (p) {
  const o = opts(p, 'cdsC', '', { stop: true }), cls = { upper: 'A-Z', lower: 'a-z', digit: '0-9', alpha: 'A-Za-z', alnum: 'A-Za-z0-9', space: ' \t\n\r\f\v', punct: '!-/:-@[-`{-~' };
  const open = s => { s = (s || '').replace(/\[:(\w+):\]/g, (m, c) => cls[c] ?? m).replace(/\\([ntr\\])/g, (m, c) => ({ n: '\n', t: '\t', r: '\r', '\\': '\\' }[c])); let r = ''; for (let i = 0; i < s.length; i++) if (s[i + 1] === '-' && i + 2 < s.length && s[i + 2] >= s[i]) { for (let c = s.charCodeAt(i); c <= s.charCodeAt(i + 2); c++) r += String.fromCharCode(c); i += 2; } else r += s[i]; return r; };
  const a = open(o._[0]), b = open(o._[1]), not = o.c || o.C, inA = c => a.includes(c) !== !!not, sq = b || a; let t = yield* p.all(0), out = '', last = '';
  for (const c of t) { let d = c; if (o.d) { if (inA(c)) continue; } else if (b && inA(c)) d = not ? b[b.length - 1] : b[Math.min(a.lastIndexOf(c), b.length - 1)]; if (o.s && d === last && (b ? sq.includes(d) : inA(d))) continue; out += d; last = d; }
  p.out(out);
});
def('rev', '/usr/bin', 'rev [file ...]', 'turn every line round', function* (p) { const r = yield* inputs(p, p.args); put(p, r.flatMap(x => linesOf(x.text)).map(l => [...l].reverse().join(''))); return r.code; });
def('tac', null, 'tac [file ...]', 'print the lines last one first', function* (p) { const r = yield* inputs(p, p.args); put(p, r.flatMap(x => linesOf(x.text)).reverse()); return r.code; }, { linux: '/usr/bin' });
def('nl', '/usr/bin', 'nl [file]', 'number the lines', function* (p) { const o = opts(p, '', 'b'), r = yield* inputs(p, o._); let k = 0; put(p, r.flatMap(x => linesOf(x.text)).map(l => l || o.b === 'a' ? pad(++k, 6) + '\t' + l : '')); return r.code; });
def('paste', '/usr/bin', 'paste [-s] [-d list] file ...', 'put files next to each other', function* (p) { const o = opts(p, 's', 'd'), r = yield* inputs(p, o._), d = (o.d ?? '\t').replace('\\n', '\n'), l = r.map(x => linesOf(x.text)); if (o.s) put(p, l.map(x => x.join(d))); else put(p, Array.from({ length: Math.max(0, ...l.map(x => x.length)) }, (_, i) => l.map(x => x[i] ?? '').join(d))); return r.code; });
def('seq', '/usr/bin', 'seq [-w] [first [step]] last', 'count', p => { const a = p.args.filter(x => x !== '-w').map(Number), [f, s, l] = a.length === 1 ? [1, 1, a[0]] : a.length === 2 ? [a[0], a[1] < a[0] && p.bsd ? -1 : 1, a[1]] : a; const r = []; for (let i = f; s > 0 ? i <= l + 1e-9 : i >= l - 1e-9; i += s) r.push(String(+i.toFixed(10))); const w = p.args.includes('-w') ? Math.max(...r.map(x => x.length)) : 0; put(p, r.map(x => x.padStart(w, '0'))); });
def('yes', '/usr/bin', 'yes [word]', 'say y for ever', function* (p) { const s = (p.args.join(' ') || 'y') + '\n'; for (;;) { p.out(s.repeat(64)); yield* p.flush(); if (p.broken) return 1; } });
def('tee', '/usr/bin', 'tee [-a] [file ...]', 'pass the input on and keep a copy in a file', function* (p) { const o = opts(p, 'ai'), f = o._.map(x => { const n = p.open(x, o.a ? 'a' : 'w'); n.dup(); return n; }); for (;;) { const l = yield* p.line(0); if (l === null) break; p.out(l); for (const x of f) x.write(p, l); yield* p.flush(); } });
def('sed', '/usr/bin', "sed [-Ein] 's/old/new/g' [file ...]", 'edit text as it flows by', function* (p) {
  const o = { _: [], e: [] }, a = p.args.map(String); for (let i = 0; i < a.length; i++) { if (a[i] === '-n') o.n = true; else if (a[i] === '-E' || a[i] === '-r') o.E = true; else if (a[i] === '-e') o.e.push(a[++i]); else if (/^-i/.test(a[i])) { o.i = true; if (p.bsd) { if (a[i] === '-i') { const x = a[i + 1]; if (x === '' || x && x[0] === '.') { o.bak = a[++i]; } else { o.bak = a[++i]; } } else o.bak = a[i].slice(2); } else o.bak = a[i].slice(2); } else o._.push(a[i]); }
  if (!o.e.length) o.e.push(o._.shift() ?? ''); let prog; try { prog = sedParse(o.e.join('\n'), o.E); } catch (e) { p.err(`sed: 1: "${o.e[0]}": ${e.message}\n`); return 1; }
  const r = yield* inputs(p, o._), run = text => { const l = linesOf(text); let out = ''; const st = prog.map(() => false); for (let i = 0; i < l.length; i++) { let s = l[i], dead = false, quit = false, post = ''; const at = (x) => x.re ? x.re.test(s) : x.last ? i === l.length - 1 : i + 1 === x.n; for (let c = 0; c < prog.length; c++) { const k = prog[c]; let on = true; if (k.b) { if (st[c]) { if (at(k.b) || k.b.n && i + 1 >= k.b.n) st[c] = false; } else if (at(k.a)) { if (!(k.b.n && k.b.n <= i + 1)) st[c] = true; } else on = false; } else if (k.a) on = at(k.a); if (on === !!k.not) continue; if (k.c === 'd') { dead = true; break; } if (k.c === 'p') out += s + '\n'; else if (k.c === 'q') { quit = true; break; } else if (k.c === '=') out += i + 1 + '\n'; else if (k.c === 'a') post += k.text + '\n'; else if (k.c === 'i') out += k.text + '\n'; else if (k.c === 'c') { out += k.text + '\n'; dead = true; break; } else if (k.c === 'y') s = [...s].map(x => { const z = k.from.indexOf(x); return z < 0 ? x : k.to[z]; }).join(''); else { let n = 0, did = false; const t = s.replace(k.re, (...m) => { const cut = typeof m[m.length - 1] === 'object' ? -3 : -2; n++; if (!k.g && n !== k.nth || k.g && n < k.nth) return m[0]; did = true; const g = m.slice(0, cut); return k.to.replace(/\\(\d)|\\(n)|\\(.)|&/g, (x, d, nl, c2) => d ? g[+d] ?? '' : nl ? '\n' : c2 ? c2 : g[0]); }); s = t; if (did && k.p) out += s + '\n'; } } if (!dead && !o.n) out += s + '\n'; out += post; if (quit) break; } return out; };
  if (o.i) for (const x of r) { if (o.bak) p.write(x.name + o.bak, x.text); p.write(x.name, run(x.text)); } else p.out(run(r.map(x => x.text).join(''))); return r.code;
});
function sedParse(src, ext) {
  const out = []; let i = 0; const ws = () => { while (/[\s;]/.test(src[i] ?? 'x')) i++; }, part = d => { let s = ''; while (i < src.length && src[i] !== d) { if (src[i] === '\\' && src[i + 1] === d) { s += d; i += 2; } else if (src[i] === '\\') { s += src[i] + src[i + 1]; i += 2; } else s += src[i++]; } if (i >= src.length) throw new Error('unterminated substitute pattern'); i++; return s; };
  const addr = () => { if (/\d/.test(src[i] || '')) { let n = ''; while (/\d/.test(src[i] || '')) n += src[i++]; return { n: +n }; } if (src[i] === '$') { i++; return { last: true }; } if (src[i] === '/') { i++; return { re: regex(part('/'), { ext }) }; } return null; };
  for (ws(); i < src.length; ws()) { const k = {}; k.a = addr(); if (src[i] === ',') { i++; k.b = addr(); if (!k.b) throw new Error('expected context address'); } while (src[i] === ' ') i++; if (src[i] === '!') { k.not = true; i++; } k.c = src[i++];
    if (k.c === 's') { const d = src[i++], re = part(d); k.to = part(d); let f = ''; while (/[gpI\di]/.test(src[i] || '')) f += src[i++]; k.g = f.includes('g'); k.p = f.includes('p'); k.nth = +(/\d+/.exec(f) || [1])[0]; k.re = regex(re, { ext, flags: 'g' + (/[iI]/.test(f) ? 'i' : '') }); if (src[i] && !/[\s;}]/.test(src[i])) throw new Error(`bad flag in substitute command: '${src[i]}'`); }
    else if (k.c === 'y') { const d = src[i++]; k.from = part(d); k.to = part(d); } else if ('aic'.includes(k.c)) { const e = src.indexOf('\n', src[i] === '\\' ? i + 2 : i); k.text = src.slice(i, e < 0 ? undefined : e).replace(/^\\?\s*/, ''); i = e < 0 ? src.length : e; } else if (!'dpq='.includes(k.c || '?')) throw new Error(k.c ? `invalid command code ${k.c}` : 'command expected'); out.push(k); }
  return out;
}
def('awk', '/usr/bin', "awk [-F fs] [-v var=value] 'pattern { action }' [file ...]", 'a small language for text in columns', function* (p) {
  const v = {}, a = p.args.map(String), rest = []; let fs; for (let i = 0; i < a.length; i++) { if (!rest.length && /^-F/.test(a[i])) fs = a[i].slice(2) || a[++i]; else if (!rest.length && a[i] === '-v') { const [k, ...x] = a[++i].split('='); v[k] = x.join('='); } else rest.push(a[i]); }
  const src = rest.shift(); if (src === undefined) { p.err('usage: awk [-F fs][-v var=value][prog | -f progfile][file ...]\n'); return 2; }
  let prog; try { prog = awk(src, { regex, printf }); } catch (e) { p.err(`awk: syntax error: ${e.message}\n source line number 1\n`); return 2; }
  const r = prog.begin({ fs: fs === 't' || fs === '\\t' ? '\t' : fs, vars: v, out: s => p.out(s) }); if (r.exit != null) return r.exit; if (!prog.needsInput) return 0;
  const t = yield* inputs(p, rest); for (const x of t) { prog.file(x.name); for (const l of linesOf(x.text)) { prog.line(l); if (p.broken || r.exit != null) break; } } prog.end(); return r.exit ?? t.code;
});
def('diff', '/usr/bin', 'diff [-u] [-q] file1 file2', 'what is different between two files', function* (p) {
  const o = opts(p, 'uqrw'), r = yield* inputs(p, o._); if (r.length < 2) return 2; const [A, B] = r.map(x => linesOf(x.text)); if (r[0].text === r[1].text) return 0; if (o.q) { p.out(`Files ${o._[0]} and ${o._[1]} differ\n`); return 1; }
  const n = A.length, m = B.length, L = Array.from({ length: n + 1 }, () => new Uint16Array(m + 1)); for (let i = n - 1; i >= 0; i--) for (let j = m - 1; j >= 0; j--) L[i][j] = A[i] === B[j] ? L[i + 1][j + 1] + 1 : Math.max(L[i + 1][j], L[i][j + 1]);
  const ops = []; for (let i = 0, j = 0; i < n || j < m;) { if (i < n && j < m && A[i] === B[j]) { ops.push([' ', A[i++], i, ++j]); } else if (i < n && (j >= m || L[i + 1][j] >= L[i][j + 1])) ops.push(['-', A[i++], i, j]); else ops.push(['+', B[j++], i, j]); }
  if (o.u) { p.out(`--- ${o._[0]}\n+++ ${o._[1]}\n`); const near = ops.map((x, i) => ops.slice(Math.max(0, i - 3), i + 4).some(y => y[0] !== ' ')); for (let i = 0; i < ops.length; i++) if (near[i]) { let j = i; while (j < ops.length && near[j]) j++; const h = ops.slice(i, j), a = h.filter(x => x[0] !== '+'), b = h.filter(x => x[0] !== '-'); p.out(`@@ -${a.length ? a[0][2] : 0}${a.length === 1 ? '' : ',' + a.length} +${b.length ? b[0][3] : 0}${b.length === 1 ? '' : ',' + b.length} @@\n` + h.map(x => x[0] + x[1] + '\n').join('')); i = j; } return 1; }
  const rg = (a, b) => a === b ? a : a + ',' + b; for (let i = 0; i < ops.length; i++) if (ops[i][0] !== ' ') { let j = i; while (j < ops.length && ops[j][0] !== ' ') j++; const h = ops.slice(i, j), a = h.filter(x => x[0] === '-'), b = h.filter(x => x[0] === '+'); p.out((a.length ? rg(a[0][2], a[a.length - 1][2]) : h[0][2]) + (a.length && b.length ? 'c' : a.length ? 'd' : 'a') + (b.length ? rg(b[0][3], b[b.length - 1][3]) : h[0][3]) + '\n' + a.map(x => '< ' + x[1] + '\n').join('') + (a.length && b.length ? '---\n' : '') + b.map(x => '> ' + x[1] + '\n').join('')); i = j; } return 1;
});
for (const [n, bits] of [['md5', 0], ['shasum', 160]]) def(n, n === 'md5' ? '/sbin' : '/usr/bin', n + ' [file ...]', 'a short fingerprint of a file (a simple stand-in here, not the real sum)', function* (p) { const r = yield* inputs(p, opts(p, '', 'a')._); for (const x of r) { let h = ''; for (let k = 0; k < (bits ? 5 : 4); k++) { let v = 2166136261 + k * 7919; for (let i = 0; i < x.text.length; i++) v = Math.imul(v ^ x.text.charCodeAt(i), 16777619); h += (v >>> 0).toString(16).padStart(8, '0'); } p.out(bits ? `${h}  ${x.name || '-'}\n` : x.name ? `MD5 (${x.name}) = ${h}\n` : h + '\n'); } return r.code; });

// ------------------------------------------------------------------ finding, and running other programs

const globRe = g => new RegExp('^' + g.replace(/[.+^${}()|\\]/g, '\\$&').replace(/\*/g, '.*').replace(/\?/g, '.').replace(/\[!/g, '[^') + '$');
def('find', '/usr/bin', 'find path ... [-name glob] [-type f|d] [-size +n] [-mtime -n] [-exec cmd {} \\;]', 'walk through folders and pick files', function* (p) {
  const a = p.args.map(String), roots = []; while (a.length && a[0][0] !== '-' && !'(!'.includes(a[0])) roots.push(a.shift()); if (!roots.length) { if (p.bsd) { p.err('usage: find [-H | -L | -P] [-EXdsx] [-f path] path ... [expression]\n       find [-H | -L | -P] [-EXdsx] -f path [path ...] [expression]\n'); return 1; } roots.push('.'); }
  let i = 0, acts = false, max = Infinity, min = 0; const batch = []; const cmpN = (t, v) => t[0] === '+' ? v > +t.slice(1) : t[0] === '-' ? v < +t.slice(1) : v === +t; const bad = m => { p.err(`find: ${m}\n`); p.exit(1); };
  const or = () => { let l = and(); while (a[i] === '-o') { i++; const r = and(), x = l; l = function* (f) { return (yield* x(f)) || (yield* r(f)); }; } return l; };
  const and = () => { let l = not(); while (i < a.length && a[i] !== '-o' && a[i] !== ')') { if (a[i] === '-a') i++; const r = not(), x = l; l = function* (f) { return (yield* x(f)) && (yield* r(f)); }; } return l; };
  const not = () => { if (a[i] === '!' || a[i] === '-not') { i++; const x = not(); return function* (f) { return !(yield* x(f)); }; } if (a[i] === '(') { i++; const x = or(); if (a[i++] !== ')') bad('(: missing closing )'); return x; } return prim(); };
  const pure = g => function* (f) { return g(f); };
  const prim = () => { const w = a[i++], v = () => { if (i >= a.length) bad(`${w}: requires additional arguments`); return a[i++]; };
    switch (w) { case '-name': case '-iname': { const g = v(), r = w === '-iname' ? new RegExp(globRe(g).source, 'i') : globRe(g); return pure(f => r.test(basename(f.name))); } case '-path': { const r = globRe(v()); return pure(f => r.test(f.name)); } case '-type': { const t = { f: 'file', d: 'dir', l: 'link' }[v()]; return pure(f => f.node.type === t); } case '-size': { const t = v(), m = /^([-+]?\d+)([ckMG]?)$/.exec(t); if (!m) bad(`-size: ${t}: illegal trailing character`); const u = { c: 1, k: 1024, M: 1048576, G: 1073741824, '': 512 }[m[2]]; return pure(f => cmpN(m[1], Math.ceil(p.m.fs.size(f.node) / u))); } case '-mtime': { const t = v(); return pure(f => cmpN(t, Math.floor((p.now - f.node.mtime) / 86400000))); } case '-mmin': { const t = v(); return pure(f => cmpN(t, Math.floor((p.now - f.node.mtime) / 60000))); } case '-newer': { const t = p.stat(v()).mtime; return pure(f => f.node.mtime > t); } case '-perm': { const t = v(), n = parseInt(t.replace(/^[-+/]/, ''), 8); return pure(f => t[0] === '-' ? (f.node.mode & n) === n : /^[+/]/.test(t) ? !!(f.node.mode & n) : (f.node.mode & 0o7777) === n); } case '-user': { const u = v(); return pure(f => p.m.userName(f.node.uid) === u); } case '-empty': return pure(f => f.node.type === 'dir' ? !f.node.entries.size : !p.m.fs.size(f.node)); case '-maxdepth': max = +v(); return pure(() => true); case '-mindepth': min = +v(); return pure(() => true); case '-print': acts = true; return pure(f => { p.out(f.name + '\n'); return true; }); case '-print0': acts = true; return pure(f => { p.out(f.name + '\0'); return true; }); case '-delete': acts = true; return pure(f => { try { if (f.node.type === 'dir') p.m.fs.rmdir(f.name, p.o()); else p.m.fs.unlink(f.name, p.o()); return true; } catch (e) { why(p, e, `-delete: ${f.name}`); return false; } }); case '-exec': { acts = true; const c = []; while (i < a.length && a[i] !== ';' && !(a[i] === '+' && a[i - 1] === '{}')) c.push(a[i++]); if (i >= a.length) bad('-exec: no terminating ";" or "+"'); const plus = a[i++] === '+'; if (plus) { const b = { c, l: [] }; batch.push(b); return pure(f => { b.l.push(f.name); return true; }); } return function* (f) { return (yield* p.call(c.map(x => x.replace(/\{\}/g, f.name)))) === 0; }; } case '-prune': return pure(f => { f.prune = true; return true; }); default: return bad(`${w}: unknown primary or operator`); } };
  const expr = a.length ? or() : pure(() => true); if (i < a.length) bad(`${a[i]}: unknown primary or operator`); let code = 0; const depthFirst = a.includes('-delete');
  const go = function* (name, node, d) { const f = { name, node }; const act = function* () { if (d < min) return; if ((yield* expr(f)) && !acts) p.out(name + '\n'); }; if (!depthFirst) yield* act(); if (node.type === 'dir' && d < max && !f.prune) { let l; try { l = p.readdir(name); } catch (e) { code = why(p, e, name); l = []; } for (const k of l) { const n = name.replace(/(.)\/$/, '$1') + '/' + k; yield* go(n, p.lstat(n), d + 1); } } if (depthFirst) yield* act(); yield* p.flush(); };
  for (const r of roots) { let n; try { n = p.lstat(r); } catch (e) { code = why(p, e, r); continue; } yield* go(r, n, 0); } for (const b of batch) if (b.l.length) yield* p.call(b.c.flatMap(x => x === '{}' ? b.l : [x])); return code;
});
def('xargs', '/usr/bin', 'xargs [-0] [-n number] [-I replstr] utility [argument ...]', 'turn lines of input into arguments of a command', function* (p) {
  const o = opts(p, '0rtp', 'nIP', { stop: true }), t = yield* p.all(0), cmd = o._.length ? o._ : ['echo']; let code = 0;
  if (o.I) { for (const l of linesOf(t)) if (l.trim()) if (yield* p.call(cmd.map(x => x.split(o.I).join(l.trim())))) code = 1; return code; }
  const w = o[0] ? t.split('\0').filter(Boolean) : [...t.matchAll(/"([^"]*)"|'([^']*)'|((?:\\.|[^\s'"\\])+)/g)].map(m => m[1] ?? m[2] ?? m[3].replace(/\\(.)/g, '$1')); if (!w.length && (o.r || p.bsd)) return 0; const n = +o.n || 5000; for (let i = 0; i < Math.max(1, w.length); i += n) { const c = yield* p.call([...cmd, ...w.slice(i, i + n)]); if (c) code = c === 127 ? 127 : 1; } return code;
});
def('env', '/usr/bin', 'env [name=value ...] [utility [argument ...]]', 'run a program with other variables, or print them all', function* (p) { const a = p.args.map(String), e = a[0] === '-i' ? (a.shift(), {}) : { ...p.env }; while (a[0] && /^\w+=/.test(a[0])) { const k = a.shift(), i = k.indexOf('='); e[k.slice(0, i)] = k.slice(i + 1); } if (!a.length) { put(p, Object.entries(e).map(([k, v]) => `${k}=${v}`)); return 0; } return yield* p.call(a, { env: e }); });
def('printenv', '/usr/bin', 'printenv [name]', 'print the variables programs get', p => { if (p.args[0]) { const v = p.env[p.args[0]]; if (v === undefined) return 1; p.out(v + '\n'); } else put(p, Object.entries(p.env).map(([k, v]) => `${k}=${v}`)); });
def('sudo', '/usr/bin', 'sudo [-u user] command', 'run one command as another user, normally root', function* (p) { const o = opts(p, 'kn', 'u', { stop: true }), u = o.u || 'root', me = p.m.userName((p.real || p.cred).uid); if (!o._.length) { p.err('usage: sudo -h | -K | -k | -V\nusage: sudo [-u user] command [arg ...]\n'); return 1; } if (!p.m.isAdmin(me)) { p.err(`${me} is not in the sudoers file.\n`); return 1; } return yield* p.call(o._, { cred: p.m.cred(u), env: { ...p.env, USER: u, LOGNAME: u, SUDO_USER: me } }); }, { setuid: true });

// ------------------------------------------------------------------ people, processes, the machine

def('whoami', '/usr/bin', 'whoami', 'your user name', p => p.out(p.user + '\n'));
def('id', '/usr/bin', 'id [-un] [user]', 'your user, and the groups you are in', p => { const o = opts(p, 'ungG'), c = o._[0] ? p.m.cred(o._[0]) : p.cred; if (o.u) return p.out((o.n ? p.m.userName(c.uid) : c.uid) + '\n'); const g = n => `${n}(${p.m.groupName(n)})`; p.out(`uid=${c.uid}(${p.m.userName(c.uid)}) gid=${g(c.gid)} groups=${[...new Set([c.gid, ...c.gids])].map(g).join(',')}\n`); });
def('groups', '/usr/bin', 'groups [user]', 'the groups somebody is in', p => { const c = p.args[0] ? p.m.cred(p.args[0]) : p.cred; p.out([...new Set([c.gid, ...c.gids])].map(n => p.m.groupName(n)).join(' ') + '\n'); });
def('who', '/usr/bin', 'who', 'who is logged in', p => p.out(`${p.user.padEnd(9)}${p.tty ? p.tty.name : 'console'}  ${strftime('%b %e %H:%M', p.m.booted ?? p.now)}\n`));
def('hostname', '/bin', 'hostname', 'the name of this computer', p => p.out(p.m.host + '\n'));
def('uname', '/usr/bin', 'uname [-amnrs]', 'which system this is', p => { const o = opts(p, 'amnrsv'), k = p.bsd ? ['Darwin', '25.0.0', 'arm64'] : ['Linux', '6.12.0', 'aarch64']; p.out((o.a ? `${k[0]} ${p.m.host} ${k[1]} ${k[2]}` : [(o.s || !(o.m || o.n || o.r)) && k[0], o.n && p.m.host, o.r && k[1], o.m && k[2]].filter(Boolean).join(' ')) + '\n'); });
def('uptime', '/usr/bin', 'uptime', 'how long the machine has been on', p => p.out(`${strftime('%H:%M', p.now)}  up ${Math.max(1, Math.round((p.now - (p.m.booted ?? p.now)) / 3600000))} hrs, 1 user, load averages: 1.31 1.12 1.04\n`));
def('date', '/bin', 'date [-u] [+format]', 'the date and time', p => { const f = p.args.find(x => x[0] === '+'); p.out(strftime(f ? f.slice(1) : '%a %b %e %T UTC %Y', p.now) + '\n'); });
def('sleep', '/bin', 'sleep seconds', 'do nothing for a while', function* (p) { const m = /^(\d*\.?\d+)([smhd]?)$/.exec(p.args[0] || ''); if (!m) { p.err('usage: sleep number[unit] [...]\n'); return 1; } yield* p.sleep(m[1] * { '': 1e3, s: 1e3, m: 6e4, h: 36e5, d: 864e5 }[m[2]]); });
def('ps', '/bin', 'ps [aux] [-ef] [-p pid] [-o fields]', 'the programs that are running', p => {
  const w = p.args.map(String), a = w.join(' '), o = {}; for (let i = 0; i < w.length; i++) { if (w[i] === '-p') o.p = w[++i]; if (w[i] === '-o') o.o = w[++i]; } let l = [...p.m.procs.values()].sort((x, y) => x.pid - y.pid); const all = /^-?a?x?u?a?x/.test(a) && /[ax]/.test(a.split(' ')[0]) || /e/.test(w[0] || '') && w[0][0] === '-' || /A/.test(a); if (o.p) l = l.filter(q => o.p.split(',').includes(String(q.pid))); else if (!all) l = l.filter(q => q.cred.uid === p.cred.uid && q.tty);
  const t = q => { const s = Math.floor((q.cpu + q.steps) / 1000); return `${Math.floor(s / 60)}:${two(s % 60)}.${two(Math.floor((q.cpu + q.steps) / 10) % 100)}`; }, tty = q => q.tty ? q.tty.name : q.ttyName || '??';
  const F = { pid: q => q.pid, ppid: q => q.ppid, user: q => q.user, stat: q => q.state, state: q => q.state, comm: q => q.argv[0], command: q => q.command, args: q => q.command, tty, time: t, pgid: q => q.pgid, '%cpu': q => (q.load ?? 0).toFixed(1), '%mem': q => (q.mem / 160000).toFixed(1) };
  const cols = o.o ? o.o.split(',') : /u/.test(w[0] || '') ? ['user', 'pid', '%cpu', '%mem', 'tty', 'stat', 'time', 'command'] : /f/.test(w[0] || '') ? ['user', 'pid', 'ppid', 'tty', 'time', 'command'] : ['pid', 'tty', 'time', 'command'];
  const rows = [cols.map(c => c.replace(/=$/, '').toUpperCase()), ...l.map(q => cols.map(c => String((F[c.replace(/=$/, '')] || (() => '-'))(q))))], W = cols.map((c, i) => Math.max(...rows.map(r => r[i].length))); if (/=$/.test(o.o || '')) rows.shift(); if (!l.length && o.p) { p.out(rows[0].join(' ') + '\n'); return 1; }
  for (const r of rows) p.out(r.map((x, i) => i === cols.length - 1 ? x : /user|tty|stat|comm/.test(cols[i]) ? x.padEnd(W[i]) : pad(x, W[i])).join(' ') + '\n');
});
const match = (p, o, pat) => [...p.m.procs.values()].filter(q => q !== p && !q.status && (o.x ? q.name === pat : new RegExp(pat).test(o.f ? q.command : q.name)));
def('pgrep', '/usr/bin', 'pgrep [-flx] pattern', 'the numbers of the processes with a name', p => { const o = opts(p, 'flx'), l = match(p, o, o._[0]); for (const q of l) p.out(q.pid + (o.l ? ' ' + (o.f ? q.command : q.name) : '') + '\n'); return l.length ? 0 : 1; });
for (const n of ['pkill', 'killall']) def(n, '/usr/bin', n + ' [-signal] name', 'send a signal to processes by name', p => { const a = p.args.map(String); let s = 'TERM'; if (/^-([A-Z]+|\d+)$/.test(a[0] || '')) { s = a.shift().slice(1); if (/^\d/.test(s)) s = Object.entries(SIGNALS[p.os]).find(x => x[1] === +s)?.[0] || 'TERM'; } const f = a[0] === '-f' && a.shift(), l = match(p, { f, x: n === 'killall' }, a[0]).filter(q => p.cred.uid === 0 || q.cred.uid === p.cred.uid); if (!l.length) { if (n === 'killall') p.err(`No matching processes belonging to you were found\n`); return 1; } for (const q of l) q.signal(s); });
def('lsof', '/usr/sbin', 'lsof [-i :port] [-p pid]', 'which program has which file or port open', p => { const w = p.args.map(String), port = (/:(\d+)/.exec(w.join(' ')) || [])[1], l = [...p.m.procs.values()].filter(q => port ? String(q.port) === port : !q.daemon); if (!l.length) return 1; p.out('COMMAND   PID USER   FD   TYPE NAME\n'); for (const q of l) p.out(port ? `${q.name.padEnd(9).slice(0, 9)} ${q.pid} ${q.user}  3u  IPv4 TCP *:${q.port} (LISTEN)\n` : `${q.name.padEnd(9).slice(0, 9)} ${q.pid} ${q.user}  cwd  DIR  ${q.cwd}\n`); });
def('nohup', '/usr/bin', 'nohup utility [arg ...]', 'run a program that stays when the terminal closes', function* (p) { p.ignored.add('HUP'); if (p.isTty(1)) { p.err('appending output to nohup.out\n'); return yield* p.call(p.args, { out: p.open('nohup.out', 'a'), ignored: ['HUP'] }); } return yield* p.call(p.args, { ignored: ['HUP'] }); });
def('curl', '/usr/bin', 'curl [-fsSLIo file] url', 'fetch something from the web (from a pretend web, here)', function* (p) { const o = opts(p, 'fsSLIOiv', 'oHXdA'), u = (o._[0] || '').replace(/^https?:\/\//, ''), host = u.split('/')[0]; yield* p.sleep(120); const s = p.world.sites[u] ?? p.world.sites[u.replace(/\/$/, '')]; if (s === undefined) { if (!Object.keys(p.world.sites).some(k => k.split('/')[0] === host)) { p.err(`curl: (6) Could not resolve host: ${host}\n`); return 6; } if (o.f) { p.err('curl: (22) The requested URL returned error: 404\n'); return 22; } p.out('404 Not Found\n'); return 0; } if (o.I) { p.out(`HTTP/2 200\ncontent-type: text/plain\ncontent-length: ${bytes(s)}\n\n`); return 0; } const f = o.o || o.O && basename(u); if (f) p.write(f, s); else p.out(s); return 0; });
def('man', '/usr/bin', 'man name', 'the manual', p => { const n = p.args[p.args.length - 1]; if (!n) { p.err('What manual page do you want?\n'); return 1; } const c = p.m.programs.get(n), i = c && c.info; if (!i || !i.what) { p.err(`No manual entry for ${n}\n`); return 1; } p.out(`NAME\n     ${n} - ${i.what}\n\nSYNOPSIS\n     ${i.usage.split('\n').join('\n     ')}\n${i.man ? '\nDESCRIPTION\n     ' + i.man.split('\n').join('\n     ') + '\n' : ''}`); });
def('clear', '/usr/bin', 'clear', 'empty the window', p => { if (p.tty) p.tty.out.length = 0; });
def('open', '/usr/bin', 'open file ...', 'open a file as if you double-clicked it', p => { for (const f of p.args.filter(x => x[0] !== '-')) if (!p.exists(f)) { p.err(`The file ${join(p.cwd, f)} does not exist.\n`); return 1; } });
def('pbcopy', '/usr/bin', 'pbcopy', 'put the input on the clipboard', function* (p) { p.m.clip = yield* p.all(0); }); def('pbpaste', '/usr/bin', 'pbpaste', 'print the clipboard', p => p.out(p.m.clip || ''));
def('true', '/usr/bin', 'true', 'succeed', () => 0); def('false', '/usr/bin', 'false', 'fail', () => 1);
def('test', '/bin', 'test expression', 'is something so?', p => { const r = test(p.args.map(String), p); if (r.err) { p.err(`test: ${r.err}\n`); return 2; } return r.v ? 0 : 1; });
def('printf', '/usr/bin', 'printf format [argument ...]', 'print with a pattern', p => { const r = printf(String(p.args[0] ?? ''), p.args.slice(1).map(String)); p.out(r.out); return r.code; });
def('echo', '/bin', 'echo [-n] [string ...]', 'print words', p => { const a = p.args.map(String), n = a[0] === '-n'; if (n) a.shift(); p.out(a.join(' ') + (n ? '' : '\n')); });
def('pwd', '/bin', 'pwd', 'the folder you are in', p => p.out(p.m.fs.realpath(p.cwd) + '\n'));
def('time', '/usr/bin', 'time utility', 'how long a program takes', function* (p) { const t = p.now, c = yield* p.call(p.args); p.err(`        ${((p.now - t) / 1000).toFixed(2)} real         0.00 user         0.00 sys\n`); return c; });
