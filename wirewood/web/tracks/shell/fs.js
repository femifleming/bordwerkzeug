// fs: a Unix filesystem in memory. Inodes with owners, modes, links and times; names live in folders, not in files.
// No page, no shell: just the rules. Everything that can go wrong throws a SysErr with a real errno name.
export const STRERROR = {
  EPERM: 'Operation not permitted', ENOENT: 'No such file or directory', ESRCH: 'No such process', EIO: 'Input/output error',
  EACCES: 'Permission denied', EEXIST: 'File exists', ENOTDIR: 'Not a directory', EISDIR: 'Is a directory',
  EINVAL: 'Invalid argument', ENOSPC: 'No space left on device', ENOTEMPTY: 'Directory not empty', EBADF: 'Bad file descriptor',
  ELOOP: 'Too many levels of symbolic links', ENOEXEC: 'Exec format error', EPIPE: 'Broken pipe', EROFS: 'Read-only file system', EBUSY: 'Resource busy',
};
export class SysErr extends Error {
  constructor(code, path = '') { super(STRERROR[code] || code); this.code = code; this.path = path; }
}

const enc = new TextEncoder();
/** how many bytes a text takes on disk (UTF-8) */
export const bytes = s => { for (let i = 0; i < s.length; i++) if (s.charCodeAt(i) > 127) return enc.encode(s).length; return s.length; };

/** tidy a path by its text alone: no links are followed */
export function normal(path) {
  const abs = path[0] === '/', out = [];
  for (const s of path.split('/')) {
    if (!s || s === '.') continue;
    if (s === '..') { if (out.length && out[out.length - 1] !== '..') out.pop(); else if (!abs) out.push('..'); }
    else out.push(s);
  }
  return (abs ? '/' : '') + out.join('/') || (abs ? '/' : '.');
}
export const join = (cwd, p) => p[0] === '/' ? p : (cwd === '/' ? '' : cwd) + '/' + p;
export const basename = p => { const q = p.replace(/\/+$/, ''); return q === '' ? (p ? '/' : '') : q.slice(q.lastIndexOf('/') + 1); };
export const dirname = p => { const q = p.replace(/\/+$/, ''); if (!q) return p ? '/' : '.'; const i = q.lastIndexOf('/'); return i < 0 ? '.' : q.slice(0, i).replace(/\/+$/, '') || '/'; };

const ROOT = { uid: 0, gid: 0, gids: [0] };
let device = 1;

export class FS {
  /** clock: () => milliseconds; ino: the first inode number */
  constructor(clock = () => 0, ino = 2) {
    this.clock = clock; this.ino = ino; this.dev = device++;
    this.root = this.node('dir', 0o755, ROOT); this.root.parent = this.root;
    this.changes = 0;                                                // goes up with every change: views watch it
  }
  node(type, mode, cred) {
    const t = this.clock();
    const n = { ino: this.ino++, dev: this.dev, type, mode, uid: cred.uid, gid: cred.gid, nlink: type === 'dir' ? 2 : 1, mtime: t, atime: t, ctime: t };
    if (type === 'dir') n.entries = new Map(); else if (type !== 'dev') n.data = '';
    return n;
  }
  touchDir(d) { d.mtime = d.ctime = this.clock(); this.changes++; }

  /** may these credentials do this to the inode? want: 4 read, 2 write, 1 execute (for a folder: walk through) */
  may(n, cred, want) {
    if (cred.uid === 0) return !(want & 1) || n.type === 'dir' || (n.mode & 0o111) !== 0;
    const bits = n.uid === cred.uid ? n.mode >> 6 : cred.gids.includes(n.gid) ? n.mode >> 3 : n.mode;
    return (bits & want) === want;
  }

  /** find a name. Returns { node (or null), dir, name, path }: path has its links resolved. */
  walk(path, { cwd = '/', cred = ROOT, follow = true } = {}) {
    if (path === '') throw new SysErr('ENOENT', path);
    let hops = 0;
    const go = (from, text, follow) => {
      let at = text[0] === '/' ? { node: this.root, path: '/' } : from;
      const parts = text.split('/').filter(Boolean), slash = /\/$/.test(text);
      let dir = at.node.parent || this.root, name = basename(at.path);
      for (let i = 0; i < parts.length; i++) {
        const s = parts[i], last = i === parts.length - 1;
        if (at.node.type !== 'dir') throw new SysErr('ENOTDIR', path);
        if (!this.may(at.node, cred, 1)) throw new SysErr('EACCES', path);
        if (s === '.') continue;
        if (s === '..') { at = { node: at.node.parent, path: dirname(at.path) }; dir = at.node.parent; name = basename(at.path); continue; }
        dir = at.node; name = s;
        const child = dir.entries.get(s), here = (at.path === '/' ? '' : at.path) + '/' + s;
        if (!child) { if (last) return { node: null, dir, name, path: here }; throw new SysErr('ENOENT', path); }
        if (child.type === 'link' && (!last || follow || slash)) {
          if (++hops > 32) throw new SysErr('ELOOP', path);
          const r = go(at, child.target, true);
          if (!r.node) { if (last) return r; throw new SysErr('ENOENT', path); }
          at = { node: r.node, path: r.path }; dir = r.dir; name = r.name;
        } else at = { node: child, path: here };
      }
      if (slash && at.node.type !== 'dir') throw new SysErr('ENOTDIR', path);
      return { node: at.node, dir, name, path: at.path };
    };
    // the working folder is trusted: a process may sit in a folder it could no longer walk to
    const start = path[0] === '/' ? null : typeof cwd === 'string' ? this.walk(cwd, { cred: ROOT }) : cwd;
    if (start && !start.node) throw new SysErr('ENOENT', path);
    return go(start, path, follow);
  }
  get(path, o) { const r = this.walk(path, o); if (!r.node) throw new SysErr('ENOENT', path); return r; }

  // ---- looking
  stat(path, o) { return this.get(path, o).node; }
  lstat(path, o) { return this.get(path, { ...o, follow: false }).node; }
  exists(path, o) { try { return !!this.walk(path, o).node; } catch { return false; } }
  realpath(path, o) { return this.get(path, o).path; }
  size(n) { return n.type === 'dir' ? 64 + 32 * n.entries.size : n.type === 'link' ? bytes(n.target) : n.size != null ? n.size : bytes(n.data || ''); }
  readdir(path, o = {}) {
    const n = this.stat(path, o);
    if (n.type !== 'dir') throw new SysErr('ENOTDIR', path);
    if (!this.may(n, o.cred || ROOT, 4)) throw new SysErr('EACCES', path);
    return [...n.entries.keys()].sort(byName);
  }
  read(path, o = {}) {
    const n = this.stat(path, o);
    if (n.type === 'dir') throw new SysErr('EISDIR', path);
    if (!this.may(n, o.cred || ROOT, 4)) throw new SysErr('EACCES', path);
    n.atime = this.clock();
    return n.data || '';
  }

  // ---- changing
  /** open for writing: makes the file if it isn't there. Returns its inode. */
  create(path, { cwd, cred = ROOT, mode = 0o666, umask = 0o022, excl = false, truncate = true } = {}) {
    const r = this.walk(path, { cwd, cred });
    if (r.node) {
      if (excl) throw new SysErr('EEXIST', path);
      if (r.node.type === 'dir') throw new SysErr('EISDIR', path);
      if (!this.may(r.node, cred, 2)) throw new SysErr('EACCES', path);
      if (truncate && r.node.type === 'file') this.set(r.node, '');
      return r.node;
    }
    if (/\/$/.test(path)) throw new SysErr('EISDIR', path);
    this.link1(r, this.node('file', mode & ~umask, cred), cred, path);
    return r.dir.entries.get(r.name);
  }
  /** put an inode under a name */
  link1(r, node, cred, path) {
    if (!this.may(r.dir, cred, 3)) throw new SysErr('EACCES', path);
    r.dir.entries.set(r.name, node);
    if (node.type === 'dir') { node.parent = r.dir; r.dir.nlink++; }
    this.touchDir(r.dir);
    return node;
  }
  set(n, data) { n.data = data; delete n.size; n.mtime = n.ctime = this.clock(); this.changes++; }
  write(path, data, o = {}) {
    const n = this.create(path, { ...o, truncate: false });
    if (n.type === 'dev') return n;
    this.set(n, o.append ? (n.data || '') + data : data);
    return n;
  }
  mkdir(path, { cwd, cred = ROOT, mode = 0o777, umask = 0o022 } = {}) {
    const r = this.walk(path.replace(/(.)\/+$/, '$1'), { cwd, cred, follow: false });
    if (r.node) throw new SysErr('EEXIST', path);
    return this.link1(r, this.node('dir', mode & ~umask, cred), cred, path);
  }
  symlink(target, path, { cwd, cred = ROOT } = {}) {
    const r = this.walk(path, { cwd, cred, follow: false });
    if (r.node) throw new SysErr('EEXIST', path);
    const n = this.node('link', 0o755, cred); n.target = target; delete n.data;
    return this.link1(r, n, cred, path);
  }
  link(from, path, { cwd, cred = ROOT } = {}) {
    const n = this.stat(from, { cwd, cred }), r = this.walk(path, { cwd, cred, follow: false });
    if (n.type === 'dir') throw new SysErr('EPERM', from);
    if (r.node) throw new SysErr('EEXIST', path);
    this.link1(r, n, cred, path); n.nlink++; n.ctime = this.clock();
    return n;
  }
  /** may this name be taken out of its folder? (the folder's write bit decides, plus the sticky bit of /tmp) */
  mayRemove(r, cred, path) {
    if (!this.may(r.dir, cred, 3)) throw new SysErr('EACCES', path);
    if ((r.dir.mode & 0o1000) && cred.uid !== 0 && cred.uid !== r.node.uid && cred.uid !== r.dir.uid) throw new SysErr('EPERM', path);
  }
  unlink(path, { cwd, cred = ROOT } = {}) {
    const r = this.get(path, { cwd, cred, follow: false });
    if (r.node.type === 'dir') throw new SysErr('EISDIR', path);
    this.mayRemove(r, cred, path);
    r.dir.entries.delete(r.name); r.node.nlink--; r.node.ctime = this.clock(); this.touchDir(r.dir);
  }
  rmdir(path, { cwd, cred = ROOT } = {}) {
    const r = this.get(path, { cwd, cred, follow: false });
    if (r.node.type !== 'dir') throw new SysErr('ENOTDIR', path);
    if (r.node === this.root) throw new SysErr('EBUSY', path);
    if (r.node.entries.size) throw new SysErr('ENOTEMPTY', path);
    this.mayRemove(r, cred, path);
    r.dir.entries.delete(r.name); r.dir.nlink--; r.node.nlink = 0; this.touchDir(r.dir);
  }
  rename(from, to, { cwd, cred = ROOT } = {}) {
    const a = this.get(from.replace(/(.)\/+$/, '$1'), { cwd, cred, follow: false }), b = this.walk(to.replace(/(.)\/+$/, '$1'), { cwd, cred, follow: false });
    if (a.node === b.node) return;
    this.mayRemove(a, cred, from);
    if (!this.may(b.dir, cred, 3)) throw new SysErr('EACCES', to);
    for (let d = b.dir; ; d = d.parent) { if (d === a.node) throw new SysErr('EINVAL', to); if (d === d.parent) break; }
    if (b.node) {
      if (b.node.type === 'dir' && a.node.type !== 'dir') throw new SysErr('EISDIR', to);
      if (b.node.type !== 'dir' && a.node.type === 'dir') throw new SysErr('ENOTDIR', to);
      if (b.node.type === 'dir' && b.node.entries.size) throw new SysErr('ENOTEMPTY', to);
      this.mayRemove(b, cred, to); b.node.nlink--;
      if (b.node.type === 'dir') b.dir.nlink--;
    }
    a.dir.entries.delete(a.name); b.dir.entries.set(b.name, a.node);
    if (a.node.type === 'dir') { a.dir.nlink--; b.dir.nlink++; a.node.parent = b.dir; }
    this.touchDir(a.dir); this.touchDir(b.dir); a.node.ctime = this.clock();
  }
  chmod(path, mode, { cwd, cred = ROOT } = {}) {
    const n = this.stat(path, { cwd, cred });
    if (cred.uid !== 0 && cred.uid !== n.uid) throw new SysErr('EPERM', path);
    n.mode = mode & 0o7777; n.ctime = this.clock(); this.changes++;
  }
  chown(path, uid, gid, { cwd, cred = ROOT, follow = true } = {}) {
    const n = this.get(path, { cwd, cred, follow }).node;
    const own = uid == null || uid === n.uid, group = gid == null || gid === n.gid || (cred.uid === n.uid && cred.gids.includes(gid));
    if (cred.uid !== 0 && !(own && group)) throw new SysErr('EPERM', path);
    if (uid != null) n.uid = uid;
    if (gid != null) n.gid = gid;
    n.ctime = this.clock(); this.changes++;
  }
  utimes(path, mtime, { cwd, cred = ROOT, atime = mtime } = {}) {
    const n = this.stat(path, { cwd, cred });
    if (cred.uid !== 0 && cred.uid !== n.uid && !this.may(n, cred, 2)) throw new SysErr('EACCES', path);
    if (mtime != null) n.mtime = mtime;
    if (atime != null) n.atime = atime;
    n.ctime = this.clock(); this.changes++;
  }
  /** every path under a folder, depth first: [{ path, node }] */
  list(path = '/', o = {}) {
    const out = [], go = (p, n) => { out.push({ path: p, node: n }); if (n.type === 'dir') for (const k of [...n.entries.keys()].sort(byName)) go((p === '/' ? '' : p) + '/' + k, n.entries.get(k)); };
    const r = this.walk(path, o); if (r.node) go(r.path, r.node);
    return out;
  }
}

/** the plain order of characters: capitals first, as `ls` in the C locale and on a Mac */
export const byName = (a, b) => a < b ? -1 : a > b ? 1 : 0;

const RWX = n => (n & 4 ? 'r' : '-') + (n & 2 ? 'w' : '-');
/** 'drwxr-xr-x' */
export function modeText(n) {
  const m = n.mode, x = (bit, special, on, off) => m & special ? (m & bit ? on : off) : m & bit ? 'x' : '-';
  return ({ dir: 'd', link: 'l', dev: 'c', sock: 's' }[n.type] || '-') + RWX(m >> 6) + x(0o100, 0o4000, 's', 'S') + RWX(m >> 3) + x(0o010, 0o2000, 's', 'S') + RWX(m) + x(0o001, 0o1000, 't', 'T');
}
/** chmod's language: 755, u+x, go-w, a=r, +x, u=rwx,g=rx ... Returns the new mode, or null when it makes no sense */
export function parseMode(text, old, isDir = false, umask = 0o022) {
  if (/^[0-7]{1,4}$/.test(text)) return parseInt(text, 8);
  let m = old;
  for (const clause of text.split(',')) {
    const c = /^([ugoa]*)((?:[-+=](?:[rwxXst]*|[ugo]))+)$/.exec(clause);
    if (!c) return null;
    const who = c[1] || '', ops = c[2].match(/[-+=][rwxXstugo]*/g);
    let mask = 0;
    if (!who || who.includes('a')) mask = 0o777; else { if (who.includes('u')) mask |= 0o700; if (who.includes('g')) mask |= 0o070; if (who.includes('o')) mask |= 0o007; }
    for (const op of ops) {
      let bits = 0, special = 0;
      for (const ch of op.slice(1)) {
        if (ch === 'r') bits |= 0o444; else if (ch === 'w') bits |= 0o222; else if (ch === 'x') bits |= 0o111;
        else if (ch === 'X') { if (isDir || m & 0o111) bits |= 0o111; }
        else if (ch === 's') special |= (!who || /[ua]/.test(who) ? 0o4000 : 0) | (!who || /[ga]/.test(who) ? 0o2000 : 0);
        else if (ch === 't') special |= 0o1000;
        else { const k = (m >> { u: 6, g: 3, o: 0 }[ch]) & 7; bits |= k * 0o111; }
      }
      let b = bits & mask; if (!who) b &= ~umask;
      if (op[0] === '+') m |= b | special; else if (op[0] === '-') m &= ~(b | special); else m = (m & ~mask) | b | special;
    }
  }
  return m & 0o7777;
}
