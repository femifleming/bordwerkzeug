// kernel: processes, pipes, signals, terminals and one shared clock, all pretend.
//
// A program is a generator: it runs until it has to wait and then yields what it waits for, { ready, until }.
// The world goes round all processes of all machines, wakes the ones whose wait is over, and when nobody
// can move it turns the clock forward to the next alarm. Nothing here takes real time or touches the page.
import { FS, SysErr, join, bytes } from './fs.js';

export const SIGNALS = {
  macos: { HUP: 1, INT: 2, QUIT: 3, ILL: 4, TRAP: 5, ABRT: 6, EMT: 7, FPE: 8, KILL: 9, BUS: 10, SEGV: 11, SYS: 12, PIPE: 13, ALRM: 14, TERM: 15, URG: 16, STOP: 17, TSTP: 18, CONT: 19, CHLD: 20, TTIN: 21, TTOU: 22, IO: 23, XCPU: 24, XFSZ: 25, VTALRM: 26, PROF: 27, WINCH: 28, INFO: 29, USR1: 30, USR2: 31 },
  linux: { HUP: 1, INT: 2, QUIT: 3, ILL: 4, TRAP: 5, ABRT: 6, BUS: 7, FPE: 8, KILL: 9, USR1: 10, SEGV: 11, USR2: 12, PIPE: 13, ALRM: 14, TERM: 15, STKFLT: 16, CHLD: 17, CONT: 18, STOP: 19, TSTP: 20, TTIN: 21, TTOU: 22, URG: 23, XCPU: 24, XFSZ: 25, VTALRM: 26, PROF: 27, WINCH: 28, IO: 29, PWR: 30, SYS: 31 },
};
/** what a shell says when a signal ended a job */
export const SIGWORDS = { HUP: 'Hangup', INT: 'Interrupt', QUIT: 'Quit', ILL: 'Illegal instruction', TRAP: 'Trace/BPT trap', ABRT: 'Aborted', FPE: 'Floating point exception', KILL: 'Killed', BUS: 'Bus error', SEGV: 'Segmentation fault', PIPE: 'Broken pipe', ALRM: 'Alarm clock', TERM: 'Terminated', USR1: 'User defined signal 1', USR2: 'User defined signal 2' };
const QUIET = new Set(['CHLD', 'WINCH', 'URG', 'IO', 'INFO', 'CONT']), STOPS = new Set(['STOP', 'TSTP', 'TTIN', 'TTOU']);

export class Exit { constructor(code) { this.code = code; } }
const isGen = g => g && typeof g.next === 'function' && typeof g[Symbol.iterator] === 'function';

// ------------------------------------------------------------------ what a descriptor points at

class Open {
  constructor() { this.refs = 0; }
  dup() { this.refs++; return this; }
  close() { if (--this.refs === 0) this.last(); }
  last() {}
  *readLine(p) { let s = ''; for (;;) { const c = yield* this.read(p, 1); if (!c) return s || null; s += c; if (c === '\n') return s; } }
}
export class OpenFile extends Open {
  constructor(fs, node, { append = false } = {}) { super(); this.fs = fs; this.node = node; this.pos = 0; this.append = append; }
  text() { return this.node.gen ? this.node.gen() : this.node.data || ''; }
  *read(p, max = Infinity) { const s = this.text().slice(this.pos, this.pos + max); this.pos += s.length; this.node.atime = this.fs.clock(); return s; }
  *readLine() { const t = this.text(); if (this.pos >= t.length) return null; const i = t.indexOf('\n', this.pos), s = t.slice(this.pos, i < 0 ? t.length : i + 1); this.pos += s.length; return s; }
  write(p, s) {
    if (this.node.put) { this.node.put(s, p); return; }
    const t = this.node.data || '', at = this.append ? t.length : this.pos;
    this.fs.set(this.node, at >= t.length ? t + '\0'.repeat(at - t.length) + s : t.slice(0, at) + s + t.slice(at + s.length));
    this.pos = at + s.length;
  }
}
export class Device extends Open {
  constructor(node, tty) { super(); this.node = node; this.tty = tty; }
  *read(p, max = Infinity) { return this.node.dev_read ? this.node.dev_read(Math.min(max, 65536)) : ''; }
  write(p, s) { if (this.node.dev_write) this.node.dev_write(s, p); }
}
export class Pipe {
  constructor() { this.buf = ''; this.readers = 0; this.writers = 0; this.log = ''; this.count = 0; }
  ends() { return [new PipeEnd(this, 'r'), new PipeEnd(this, 'w')]; }
}
class PipeEnd extends Open {
  constructor(pipe, dir) { super(); this.pipe = pipe; this.dir = dir; if (dir === 'r') pipe.readers = 1; else pipe.writers = 1; }
  last() { if (this.dir === 'r') this.pipe.readers = 0; else this.pipe.writers = 0; }
  *read(p, max = Infinity) {
    const q = this.pipe;
    while (!q.buf && q.writers) yield { ready: () => q.buf || !q.writers };
    const s = q.buf.slice(0, max); q.buf = q.buf.slice(s.length); return s;
  }
  *readLine() {
    const q = this.pipe;
    while (!q.buf.includes('\n') && q.writers) yield { ready: () => q.buf.includes('\n') || !q.writers };
    if (!q.buf) return null;
    const i = q.buf.indexOf('\n'), s = i < 0 ? q.buf : q.buf.slice(0, i + 1); q.buf = q.buf.slice(s.length); return s;
  }
  write(p, s) {
    const q = this.pipe;
    if (!q.readers) { p.signal('PIPE'); p.broken = true; return; }
    q.buf += s; q.count += s.length; if (q.log.length < 6000) q.log += s;
  }
  full() { return this.pipe.readers && this.pipe.buf.length > 65536; }
}

// ------------------------------------------------------------------ a terminal

/** What a person sits at. out: [{ s, k }] with k 'out' | 'err' | 'prompt' | 'in'. Programs read lines or keys from it. */
export class Tty {
  constructor(name, { cols = 80, rows = 24 } = {}) {
    this.name = name; this.cols = cols; this.rows = rows; this.out = []; this.lines = []; this.keys = []; this.eof = false; this.int = false;
    this.waiting = null; this.fg = null; this.echo = true; this.screen = null; this.edit = null; this.sends = 0;
  }
  put(s, k) {
    if (!s) return;
    if (this.tap) this.tap(s, k);
    const l = this.out[this.out.length - 1];
    if (l && l.k === k) l.s += s; else this.out.push({ s, k });
    if (this.out.length > 4000) this.out.splice(0, 1000);
  }
  /** is the cursor at the start of a line? */
  get fresh() { const l = this.out[this.out.length - 1]; return !l || l.s.endsWith('\n'); }
  *guard(p) { while (this.fg && p.gkey !== this.fg && p.tty === this) { p.signalGroup('TTIN'); yield { ready: () => true }; } }
  *line(p, prompt = '', o = {}) {
    yield* this.guard(p);
    if (!this.lines.length && !this.eof) {
      const w = this.waiting = { p, kind: 'line', prompt, ...o };
      yield { ready: () => this.lines.length || this.eof || (o.wake && o.wake()), what: 'tty' };
      if (this.waiting === w) this.waiting = null;
    }
    if (this.lines.length) return this.lines.shift();
    if (this.eof) { this.eof = false; return null; }
    return undefined;                                                 // woken for another reason
  }
  *key(p, o = {}) {
    yield* this.guard(p);
    if (!this.keys.length) {
      const w = this.waiting = { p, kind: 'key', ...o };
      yield { ready: () => this.keys.length, until: o.until, what: 'tty' };
      if (this.waiting === w) this.waiting = null;
    }
    return this.keys.shift();
  }
}
export class TtyFd extends Open {
  constructor(tty, k) { super(); this.tty = tty; this.k = k; }
  *read(p, max = Infinity) { const s = yield* this.tty.line(p); if (s == null) return ''; if (s.length > max) this.tty.lines.unshift(s.slice(max)); return s.slice(0, max); }
  *readLine(p) { return (yield* this.tty.line(p)) ?? null; }
  write(p, s) { this.tty.put(s, this.k); }
}

// ------------------------------------------------------------------ a process

export class Proc {
  constructor(m, o) {
    this.m = m; this.pid = o.pid || m.nextPid++; this.parent = o.parent || null; this.pgid = o.pgid || this.pid;
    this.tty = o.tty || null; this.cred = o.cred; this.env = { ...o.env }; this.cwd = o.cwd || '/'; this.umask = o.umask ?? 0o022;
    this.argv = o.argv || ['?']; this.title = o.title || null; this.fds = o.fds || new Map(); this.gen = null; this.wait = null;
    this.pending = []; this.handlers = {}; this.ignored = new Set(o.ignored || []); this.status = null; this.stopped = false; this.changed = false;
    this.start = m.world.now; this.cpu = o.cpu || 0; this.load = o.load ?? null; this.mem = o.mem ?? 2400; this.steps = 0; this.daemon = !!o.daemon; this.alarm = 0;
  }
  get name() { const a = this.argv[0] || ''; return a.slice(a.lastIndexOf('/') + 1).replace(/^-/, ''); }
  get args() { return this.argv.slice(1); }
  get ppid() { return this.parent && !this.parent.status ? this.parent.pid : this.parent || this.pid !== 1 ? 1 : 0; }
  get gkey() { return this.m.id + ':' + this.pgid; }
  get user() { return this.m.userName(this.cred.uid); }
  get os() { return this.m.os; }
  get bsd() { return this.m.os === 'macos'; }
  get world() { return this.m.world; }
  get now() { return this.m.world.now; }
  /** 'R', 'S', 'T' or 'Z', as ps shows it */
  get state() { return this.status ? 'Z' : this.stopped ? 'T' : this.wait || this.daemon ? (this.load > 50 ? 'R' : 'S') : 'R'; }
  get command() { return this.title || this.argv.join(' '); }

  // ---- files, as this user from this folder
  o(x) { return { cwd: this.cwd, cred: this.cred, umask: this.umask, ...x }; }
  stat(path) { return this.m.fs.stat(path, this.o()); }
  lstat(path) { return this.m.fs.lstat(path, this.o()); }
  exists(path) { return this.m.fs.exists(path, this.o()); }
  read(path) { const n = this.stat(path); if (n.gen) { if (!this.m.fs.may(n, this.cred, 4)) throw new SysErr('EACCES', path); return n.gen(this); } return this.m.fs.read(path, this.o()); }
  write(path, s, o) { return this.m.fs.write(path, s, this.o(o)); }
  readdir(path) { return this.m.fs.readdir(path, this.o()); }
  isDir(path) { try { return this.stat(path).type === 'dir'; } catch { return false; } }
  /** open a path: 'r', 'w', 'a' or '>|'. Returns an open file, not yet given a number */
  open(path, how) {
    const fs = this.m.fs;
    if (/^\/dev\/(tty|stdin|stdout|stderr)$/.test(path)) {
      const n = { tty: null, stdin: 0, stdout: 1, stderr: 2 }[path.slice(5)];
      if (n != null) return this.fds.get(n); if (this.tty) return new TtyFd(this.tty, 'out');
    }
    if (how === 'r') {
      const n = this.stat(path);
      if (!fs.may(n, this.cred, 4)) throw new SysErr('EACCES', path);
      if (n.type === 'dir') { const d = new Open(); d.isDir = true; d.read = function* () { throw new SysErr('EISDIR'); }; d.readLine = d.read; d.write = () => {}; return d; }
      return n.type === 'dev' ? new Device(n) : new OpenFile(fs, n);
    }
    const n = fs.create(path, this.o({ truncate: how !== 'a' }));
    return n.type === 'dev' ? new Device(n) : new OpenFile(fs, n, { append: how === 'a' });
  }
  setFd(n, open) { if (open === this.fds.get(n)) return; open.dup(); this.closeFd(n); this.fds.set(n, open); }
  closeFd(n) { const f = this.fds.get(n); if (f) { this.fds.delete(n); f.close(); } }
  isTty(n) { return this.fds.get(n) instanceof TtyFd; }

  // ---- talking
  put(n, s) { const f = this.fds.get(n); if (!f) throw new SysErr('EBADF', ''); if (s !== '') f.write(this, String(s)); }
  out(s) { this.put(1, s); }
  err(s) { if (this.fds.get(2)) this.put(2, s); }
  /** say `name: message` on the error stream; returns the exit code so a program can `return p.fail(...)` */
  fail(msg, code = 1) { this.err(`${this.name}: ${msg}\n`); return code; }
  exit(code) { throw new Exit(code); }
  /** let others run, and wait while the pipe we write to is full */
  *flush() { const f = this.fds.get(1); yield { ready: () => !(f && f.full && f.full()) }; }
  *line(n = 0) { const f = this.fds.get(n); if (!f) return null; return yield* f.readLine(this); }
  /** everything on a descriptor until it ends */
  *all(n = 0) { let s = ''; const f = this.fds.get(n); if (!f) return ''; for (;;) { const c = yield* f.read(this); if (!c) return s; s += c; if (s.length > 4e6) return s; } }
  *sleep(ms) { const until = this.now + ms; yield { ready: () => false, until }; }

  // ---- children
  /** start a program: argv[0] is looked up in PATH. Options: env, cwd, fds (Map), pgid, in / out / err (open files) */
  spawn(argv, o = {}) {
    const fds = new Map();
    for (const [n, f] of o.fds || this.fds) if (n < 3 || o.fds) fds.set(n, f.dup());
    const c = this.m.start({ parent: this, pgid: this.pgid, tty: this.tty, cred: this.cred, env: this.env, cwd: this.cwd, umask: this.umask, ignored: this.ignored, ...o, argv, fds });
    if (o.in) c.setFd(0, o.in); if (o.out) c.setFd(1, o.out); if (o.err) c.setFd(2, o.err);
    if (!c.gen) c.gen = o.body ? o.body(c) : c.launch(argv);
    return c;
  }
  /** wait for a child to end; its code (128 + n after a signal) */
  *waitFor(c) { if (!c.status) yield { ready: () => c.status }; c.reap(); return c.code; }
  /** run a program and give back its code */
  *call(argv, o) { return yield* this.waitFor(this.spawn(argv, o)); }
  /** run a program and keep what it prints: { code, out } */
  *capture(argv, o = {}) { const [r, w] = new Pipe().ends(); const c = this.spawn(argv, { ...o, out: w }); let s = ''; for (;;) { const t = yield* r.read(this); if (!t) break; s += t; } r.last(); return { code: yield* this.waitFor(c), out: s }; }
  get code() { return this.status ? this.status.sig ? 128 + SIGNALS[this.m.os][this.status.sig] : this.status.code : null; }
  reap() { this.m.procs.delete(this.pid); }

  /** find a command the way execvp does: { path } or { code: 127 | 126, why } */
  find(name) {
    const fs = this.m.fs, ok = path => {
      const n = fs.stat(path, this.o());
      if (n.type === 'dir' || !fs.may(n, this.cred, 1)) throw new SysErr(n.type === 'dir' ? 'EISDIR' : 'EACCES', path);
      return n;
    };
    if (name.includes('/')) { try { return { path: name, node: ok(name) }; } catch (e) { return { code: e.code === 'ENOENT' ? 127 : 126, why: e.code }; } }
    let denied = false;
    if (name) for (const d of (this.env.PATH ?? '').split(':')) {
      const path = (d === '' ? '.' : d.replace(/\/$/, '')) + '/' + name;
      try { return { path, node: ok(path) }; } catch (e) { if (e.code === 'EACCES') denied = true; }
    }
    return denied ? { code: 126, why: 'EACCES' } : { code: 127, why: 'ENOENT', path: null };
  }
  /** become another program (exec). Says what is wrong itself when it can't */
  *launch(argv, o = {}) {
    const f = this.find(argv[0]);
    if (f.code) return this.fail(`${argv[0]}: ${new SysErr(f.why).message}`, f.code);
    return yield* this.image(f.path, f.node, argv, o);
  }
  *image(path, node, argv, o = {}, depth = 0) {
    this.argv = argv; this.title = null;
    if (node.exe) {
      const fn = this.m.programs.get(node.exe);
      if (!fn) return this.fail('this program is not simulated', 126);
      if (fn.info && fn.info.setuid && !this.real) { this.real = this.cred; }
      const r = fn(this); return (isGen(r) ? yield* r : r) ?? 0;
    }
    const text = node.data || '', bang = /^#! *(\S+)(?:[ \t]+([^\n]*?))?[ \t]*(?:\n|$)/.exec(text);
    if (bang && depth < 4) {
      const inter = bang[1].replace(/\r$/, ''), f = this.find(inter);
      const cr = /\r/.test(text.split('\n')[0]);
      if (f.code || cr) return this.fail(`${path}: ${o.shell || inter}${cr ? '^M' : ''}: bad interpreter: ${new SysErr(cr ? 'ENOENT' : f.why).message}`, 126);
      return yield* this.image(f.path, f.node, [inter, ...(bang[2] ? [bang[2]] : []), path, ...argv.slice(1)], o, depth + 1);
    }
    const sh = this.m.programs.get('sh');                              // no #! line: the shell that called runs it itself
    if (!sh || /\0/.test(text.slice(0, 80))) return this.fail(`${path}: cannot execute binary file`, 126);
    this.argv = ['sh', path, ...argv.slice(1)];
    return yield* sh(this);
  }

  // ---- signals
  signal(sig) { if (this.status || this.pid === 1 && !this.handlers[sig]) return; this.pending.push(sig); if (sig === 'CONT' || sig === 'KILL') { if (this.stopped) this.changed = true; this.stopped = false; } this.m.world.dirty = true; }
  signalGroup(sig) { for (const q of this.m.procs.values()) if (q.pgid === this.pgid) q.signal(sig); }
  /** act on pending signals; true if the process ended */
  deliver() {
    while (this.pending.length) {
      const s = this.pending.shift();
      if (s !== 'KILL' && s !== 'STOP') {
        const h = this.handlers[s];
        if (h) { h(s); continue; }
        if (this.ignored.has(s) || QUIET.has(s)) continue;
      }
      if (STOPS.has(s)) { this.stopped = s; this.changed = true; this.m.changes++; continue; }
      this.end({ sig: s }); return true;
    }
    return false;
  }
  end(status) {
    if (this.status) return;
    this.status = status; this.ended = this.m.world.now; this.gen = null; this.wait = null; this.stopped = false; this.changed = true; this.m.changes++;
    for (const n of [...this.fds.keys()]) this.closeFd(n);
    if (this.tty && this.tty.waiting && this.tty.waiting.p === this) this.tty.waiting = null;
    for (const c of this.m.procs.values()) if (c.parent === this && c !== this) { c.parent = this.m.procs.get(1) || null; if (c.status) c.reap(); }
    if (this.onEnd) this.onEnd(this);
    if (!this.parent || this.parent.pid === 1 || this.parent.status) this.reap();
    else this.parent.signal('CHLD');
  }
  step() {
    const w = this.m.world; this.steps++; w.steps++;
    this.wait = null;
    try {
      const r = this.gen.next();
      if (!r.done) this.wait = r.value || { ready: () => true };
      else if (this.broken) this.end({ sig: 'PIPE' });
      else this.end({ code: (r.value ?? 0) & 255 });
    } catch (e) {
      if (e instanceof Exit) this.end({ code: e.code & 255 });
      else if (e instanceof SysErr) { if (e.code !== 'EPIPE') this.err(`${this.name}: ${e.path ? e.path + ': ' : ''}${e.message}\n`); this.end({ code: 1 }); }
      else { w.crash = e; try { this.err(`${this.name}: the simulator itself broke here: ${e.message}\n`); } catch { /* nowhere to say it */ } this.end({ code: 70 }); }
    }
  }
}

// ------------------------------------------------------------------ the world

export class World {
  constructor({ time = Date.UTC(2026, 2, 14, 9, 30, 0) } = {}) { this.now = time; this.machines = new Map(); this.sites = {}; this.steps = 0; this.crash = null; this.ids = 0; }
  /** find a machine by any of its names or addresses */
  machine(name) { for (const m of this.machines.values()) if (m.host === name || m.names.includes(name)) return m; return null; }
  /** run processes. until: stop when this says so; limit: at most so many steps; clock: may time be moved forward (up to `max`)? */
  pump({ until = () => false, limit = 400000, clock = true, max = Infinity } = {}) {
    const from = this.steps;
    for (;;) {
      let moved = false, next = Infinity;
      for (const m of this.machines.values()) for (const p of [...m.procs.values()]) {
        if (p.status || !p.gen) { if (p.pending.length && !p.status) p.deliver(); continue; }
        if (p.pending.length && p.deliver()) { moved = true; continue; }
        if (p.stopped) continue;
        const w = p.wait;
        if (w && !(w.ready && w.ready())) { if (w.until == null || w.until > this.now) { if (w.until != null && w.until < next) next = w.until; continue; } }
        const hog = p.steps > 3000;
        p.step(); if (!hog) moved = true; else { p.cpu += 2; this.hogs = true; }
        if (until()) return 'done';
      }
      if (until()) return 'done';
      if (moved) { if (this.steps - from > limit) return 'limit'; continue; }
      if (next < Infinity && clock) {
        if (next > max) { this.pass(max - this.now); return 'time'; }
        this.pass(next - this.now); if (this.steps++ - from > limit) return 'limit'; continue;
      }
      if (this.hogs) { this.hogs = false; if (max < Infinity && clock) { this.pass(Math.min(20, max - this.now)); if (this.now >= max) return 'time'; } if (this.steps - from > limit) return 'limit'; continue; }
      if (max < Infinity && clock) this.pass(max - this.now);
      return next < Infinity ? 'time' : 'idle';
    }
  }
  /** move the clock: processes that are working use it up */
  pass(ms) {
    if (!(ms > 0)) return;
    this.now += ms;
    for (const m of this.machines.values()) for (const p of m.procs.values()) if (!p.status && !p.stopped) { if (p.load) p.cpu += ms * p.load / 100; else if (p.gen && !p.wait) p.cpu += ms; else if (p.steps > 3000 && !(p.wait && p.wait.until)) p.cpu += ms * 0.98; }
  }
}
export { FS, SysErr, join, bytes };
