// machine: one pretend computer (disk, users, programs, processes) and the session of somebody sitting at it.
import { FS, SysErr, byName, normal, dirname, join } from './fs.js';
import { World, Proc, Tty, TtyFd } from './kernel.js';
import { shellProgram } from './shell.js';
import { COMMANDS } from './commands.js';

const DAY = 86400000;
const when = (t, now) => t == null ? now - 2 * DAY : typeof t === 'number' ? t : Date.parse(t.replace(' ', 'T') + (t.length > 10 ? 'Z' : 'T12:00Z'));

/** Linux sorts names the way a dictionary does (its usual locale); a Mac puts capitals first */
const dictionary = (a, b) => { const k = s => s.toLowerCase().replace(/[^\p{L}\p{N}]/gu, ''); return byName(k(a), k(b)) || byName(a.toLowerCase(), b.toLowerCase()) || byName(b, a); };

const ETC = {
  macos: {
    '/etc/hosts': '##\n# Host Database\n#\n# localhost is used to configure the loopback interface\n# when the system is booting.  Do not change this entry.\n##\n127.0.0.1\tlocalhost\n255.255.255.255\tbroadcasthost\n::1             localhost\n',
    '/etc/paths': '/usr/local/bin\n/usr/bin\n/bin\n/usr/sbin\n/sbin\n', '/etc/shells': '/bin/bash\n/bin/dash\n/bin/sh\n/bin/zsh\n',
  },
  linux: { '/etc/shells': '/bin/sh\n/usr/bin/sh\n/bin/bash\n/usr/bin/bash\n', '/etc/os-release': 'PRETTY_NAME="Debian GNU/Linux 13 (trixie)"\nNAME="Debian GNU/Linux"\nVERSION_ID="13"\nVERSION="13 (trixie)"\nVERSION_CODENAME=trixie\nID=debian\nHOME_URL="https://www.debian.org/"\n', '/etc/profile': '# system-wide settings for login shells\n' },
};
const BASHRC = "# ~/.bashrc: read by every bash you type in\n[ -z \"$PS1\" ] && return\nPS1='\\u@\\h:\\w\\$ '\nHISTCONTROL=ignoreboth\nalias ll='ls -alF'\nalias la='ls -A'\n";
const PROFILE = '# ~/.profile: read once, when you log in\nif [ -f "$HOME/.bashrc" ]; then\n  . "$HOME/.bashrc"\nfi\n';
const DAEMONS = {
  macos: [['root', '/sbin/launchd', 1, 12000], ['root', '/usr/libexec/logd', 88, 21000], ['_windowserver', '/System/Library/PrivateFrameworks/SkyLight.framework/Resources/WindowServer -daemon', 154, 190000], ['_coreaudiod', '/usr/sbin/coreaudiod', 171, 38000], ['*', '/System/Library/CoreServices/Finder.app/Contents/MacOS/Finder', 402, 98000], ['*', '/System/Applications/Utilities/Terminal.app/Contents/MacOS/Terminal', 611, 91000]],
  linux: [['root', '/sbin/init', 1, 12400], ['root', '/usr/lib/systemd/systemd-journald', 231, 15800], ['root', '/usr/sbin/cron -f', 540, 2700], ['root', 'sshd: /usr/sbin/sshd -D [listener] 0 of 10-100 startups', 612, 8900]],
};

export class Machine {
  constructor(world, d = {}) {
    this.world = world; this.id = 'm' + world.ids++; this.d = d; this.os = d.os === 'linux' ? 'linux' : 'macos';
    const mac = this.os === 'macos';
    this.host = d.host || (mac ? 'studio' : 'pi'); this.hostname = d.hostname || (mac ? this.host + '.local' : this.host); this.names = [this.hostname, this.host + '.local', ...(d.names || []), ...(d.ip ? [d.ip] : [])]; this.ip = d.ip || (mac ? '192.168.1.20' : '192.168.1.30');
    this.programs = new Map(); this.procs = new Map(); this.changes = 0; this.nextPid = d.pid || 1000; this.ttys = 0; this.booted = world.now - 3 * DAY - 4 * 3600000 - 11 * 60000;
    this.collate = mac ? byName : dictionary; this.sudo = d.sudo || 'free'; this.password = d.password || ''; this.sudoUntil = 0; this.packages = d.packages || {}; this.installed = new Set();
    this.disk = { total: 494384795648, used: 212000000000, ...d.disk };
    this.fs = new FS(() => world.now, mac ? 41200000 : 262000);
    this.groups = mac ? { wheel: 0, everyone: 12, staff: 20, admin: 80 } : { root: 0, adm: 4, sudo: 27, users: 100, nogroup: 65534 };
    this.users = {}; const user = d.user || 'you'; this.user = user;
    this.adduser({ name: 'root', uid: 0, gid: 0, home: mac ? '/var/root' : '/root', shell: mac ? '/bin/sh' : '/bin/bash', full: mac ? 'System Administrator' : 'root' });
    this.adduser({ name: user, home: d.home, shell: d.shell && '/bin/' + d.shell, admin: d.admin !== false });
    for (const u of d.users || []) this.adduser(typeof u === 'string' ? { name: u } : u);
    for (const [g, v] of Object.entries(d.groups || {})) { if (!(g in this.groups)) this.groups[g] = v.gid || 1100 + Object.keys(this.groups).length; for (const n of v.members || (Array.isArray(v) ? v : [])) if (!this.users[n].groups.includes(g)) this.users[n].groups.push(g); }
    this.tree(); this.install();
    for (const [n, c] of Object.entries(d.commands || {})) this.command(n, typeof c === 'function' ? c : c.run, c);
    this.files(d.files || {});
    this.boot();
    world.machines.set(this.id, this);
  }
  // ---- people
  adduser({ name, uid, gid, home, shell, full, admin = false, groups = [] }) {
    const mac = this.os === 'macos', n = Object.keys(this.users).length;
    uid ??= (mac ? 500 : 999) + n; if (gid == null) { if (mac) gid = 20; else { gid = uid; this.groups[name] = gid; } }
    const main = Object.keys(this.groups).find(g => this.groups[g] === gid) || name;
    this.users[name] = { name, uid, gid, home: home || (mac ? '/Users/' : '/home/') + name, shell: shell || (mac ? '/bin/zsh' : '/bin/bash'), full: full || name[0].toUpperCase() + name.slice(1), groups: [main, ...(mac && uid ? ['everyone'] : []), ...(admin ? [mac ? 'admin' : 'sudo'] : []), ...groups] };
    return this.users[name];
  }
  userName(uid) { for (const u of Object.values(this.users)) if (u.uid === uid) return u.name; return { 88: '_windowserver', 202: '_coreaudiod' }[uid] || String(uid); }
  groupName(gid) { for (const [g, n] of Object.entries(this.groups)) if (n === gid) return g; return String(gid); }
  cred(name) { const u = this.users[name]; if (!u) return { uid: { _windowserver: 88, _coreaudiod: 202 }[name] ?? 99, gid: 99, gids: [99] }; return { uid: u.uid, gid: u.gid, gids: u.groups.map(g => this.groups[g]) }; }
  isAdmin(name) { return name === 'root' || !!this.users[name] && this.users[name].groups.includes(this.os === 'macos' ? 'admin' : 'sudo'); }
  // ---- the disk
  tree() {
    const mac = this.os === 'macos', f = this.fs, dir = (p, mode = 0o755) => { if (!f.exists(p)) f.mkdir(p, { mode, umask: 0 }); };
    f.root.mtime = this.world.now - 90 * DAY;
    if (mac) {
      for (const p of ['/Applications', '/Library', '/System', '/Users', '/Volumes', '/bin', '/dev', '/opt', '/private', '/private/etc', '/private/tmp', '/private/var', '/private/var/log', '/private/var/root', '/sbin', '/usr', '/usr/bin', '/usr/lib', '/usr/libexec', '/usr/local', '/usr/local/bin', '/usr/sbin', '/usr/share']) dir(p);
      for (const l of ['etc', 'tmp', 'var']) f.symlink('private/' + l, '/' + l); f.chmod('/private/tmp', 0o1777); f.chmod('/private/var/root', 0o750);
      for (const a of ['Safari', 'Music', 'Calculator']) dir(`/Applications/${a}.app`);
    } else {
      for (const p of ['/boot', '/dev', '/etc', '/home', '/media', '/mnt', '/opt', '/proc', '/root', '/run', '/srv', '/sys', '/tmp', '/usr', '/usr/bin', '/usr/lib', '/usr/local', '/usr/local/bin', '/usr/sbin', '/usr/share', '/var', '/var/log', '/var/tmp', '/var/www']) dir(p);
      for (const l of ['bin', 'lib', 'sbin']) f.symlink('usr/' + l, '/' + l); f.chmod('/tmp', 0o1777); f.chmod('/root', 0o700);
    }
    const dev = (n, o) => { const r = f.walk('/dev/' + n), x = f.node('dev', 0o666, { uid: 0, gid: 0 }); Object.assign(x, o); f.link1(r, x, { uid: 0, gid: 0, gids: [] }, n); };
    dev('null', {}); dev('zero', { dev_read: n => '\0'.repeat(n) }); let seed = 99991; const rnd = n => { let s = ''; for (let i = 0; i < n; i++) { seed = (seed * 1103515245 + 12345) % 2147483648; s += String.fromCharCode(seed >> 16 & 127); } return s; }; dev('random', { dev_read: rnd }); dev('urandom', { dev_read: rnd }); dev('tty', {});
    dev('full', { dev_write: () => { throw new SysErr('ENOSPC', ''); } });
    for (const u of Object.values(this.users)) { if (!f.exists(u.home)) this.dirs(u.home, u); if (u.uid) { const n = f.stat(u.home); n.mode = mac ? 0o750 : 0o755; n.uid = u.uid; n.gid = u.gid; } }
    const etc = { ...ETC[this.os] }, us = Object.values(this.users);
    etc['/etc/passwd'] = us.map(u => mac ? `${u.name}:*:${u.uid}:${u.gid}:${u.full}:${u.home}:${u.shell}` : `${u.name}:x:${u.uid}:${u.gid}:${u.full},,,:${u.home}:${u.shell}`.replace('root,,,', 'root')).join('\n') + '\n';
    etc['/etc/group'] = Object.entries(this.groups).map(([g, n]) => `${g}:${mac ? '*' : 'x'}:${n}:${us.filter(u => u.gid !== n && u.groups.includes(g)).map(u => u.name).join(',')}`).join('\n') + '\n';
    if (!mac) {
      etc['/etc/hostname'] = this.host + '\n'; etc['/etc/hosts'] = `127.0.0.1\tlocalhost\n127.0.1.1\t${this.host}\n`; etc['/etc/shadow'] = { text: us.map(u => `${u.name}:${u.uid ? '$y$j9T$...' : '*'}:20500:0:99999:7:::`).join('\n') + '\n', mode: 0o640 };
      for (const u of us) { etc[u.home + '/.bashrc'] = { text: BASHRC, owner: u.name }; etc[u.home + '/.profile'] = { text: PROFILE, owner: u.name }; }
      const gen = (p, g) => { const n = f.write(p, ''); n.mode = 0o444; n.gen = g; };
      gen('/proc/uptime', () => { const s = (this.world.now - this.booted) / 1000; return `${s.toFixed(2)} ${(s * 3.9).toFixed(2)}\n`; }); gen('/proc/loadavg', () => `0.08 0.03 0.01 1/${this.procs.size} ${this.nextPid}\n`); gen('/proc/version', () => 'Linux version 6.12.0 (simulated)\n');
      gen('/proc/meminfo', () => 'MemTotal:        4028712 kB\nMemFree:         2210440 kB\nMemAvailable:    3412008 kB\n'); gen('/proc/cpuinfo', () => [0, 1, 2, 3].map(i => `processor\t: ${i}\nBogoMIPS\t: 108.00\n`).join('\n') + '\nModel\t\t: simulated\n');
    } else for (const d of ['Desktop', 'Documents', 'Downloads', 'Library', 'Music', 'Pictures']) { const u = this.users[this.user], p = u.home + '/' + d; this.dirs(p, u); f.stat(p).mode = 0o700; f.stat(p).mtime = this.world.now - 30 * DAY; }
    if (this.d.bare) for (const d of ['Desktop', 'Documents', 'Downloads', 'Library', 'Music', 'Pictures']) { const p = this.users[this.user].home + '/' + d; if (f.exists(p)) f.rmdir(p); }
    this.files(etc);
  }
  dirs(path, u) {
    const f = this.fs, parts = path.split('/').filter(Boolean); let at = '';
    for (const s of parts) { at += '/' + s; if (f.exists(at)) continue; const n = f.mkdir(at); if (u && (at + '/').startsWith(u.home + '/')) { n.uid = u.uid; n.gid = u.gid; } n.fresh = true; }
  }
  /** ~ is the machine's own user */
  path(p) { return p === '~' ? this.users[this.user].home : p.startsWith('~/') ? this.users[this.user].home + p.slice(1) : p; }
  /** put files on the disk: { path: text | null (a folder) | { text, mode, owner, group, time, size, link, dir } } */
  files(list) {
    const f = this.fs, made = [];
    for (const [k, v] of Object.entries(list)) {
      const o = v === null || typeof v === 'string' ? { text: v ?? undefined, dir: v === null } : v, p = this.path(k).replace(/(.)\/$/, '$1'), dir = o.dir || /\/$/.test(k);
      const u = this.users[o.owner] || Object.values(this.users).find(x => x.uid && (p + '/').startsWith(x.home + '/')) || this.users.root;
      this.dirs(dir ? p : dirname(p), u);
      let n; if (dir) n = f.stat(p); else if (o.link != null) { if (f.exists(p)) f.unlink(p); n = f.symlink(o.link, p); } else { n = f.write(p, o.text || ''); if (o.size != null) n.size = o.size; }
      n.uid = u.uid; n.gid = o.group != null ? this.groups[o.group] ?? u.gid : u.gid; if (o.mode != null) n.mode = typeof o.mode === 'string' ? parseInt(o.mode, 8) : o.mode; n.mtime = n.ctime = n.atime = when(o.time, this.world.now); n.said = true; made.push(p);
    }
    // a folder is as old as the newest thing put in it
    for (const p of made) for (let d = dirname(p); d !== '/'; d = dirname(d)) { const n = f.stat(d); if (n.fresh || n.type === 'dir' && !n.said && n.uid) { n.mtime = Math.max(...[...n.entries.values()].map(x => x.mtime)); } }
    return this;
  }
  // ---- programs
  /** add a program. fn is a function or generator of the process p; it returns the exit code. o: { path, man, setuid } */
  command(name, fn, o = {}) {
    this.programs.set(name, Object.assign(fn, { info: { ...fn.info, ...o } }));
    const path = o.path || (this.os === 'macos' ? '/usr/local/bin/' : '/usr/bin/') + name; this.dirs(dirname(path));
    const n = this.fs.write(path, ''); n.exe = name; n.mode = o.setuid ? 0o4755 : 0o755; n.uid = n.gid = 0; n.size = o.size || 34000 + (name.length * 7919 + name.charCodeAt(0) * 331) % 160000; n.mtime = this.world.now - 60 * DAY; return this;
  }
  install() {
    const mac = this.os === 'macos';
    for (const k of ['zsh', 'bash', 'sh', 'dash']) { if (!mac && k === 'zsh') continue; const kind = k === 'dash' ? 'sh' : k; const fn = shellProgram(kind); fn.info = COMMANDS[k] ? COMMANDS[k].info : {}; this.command(k, fn, { path: '/bin/' + k, size: 1310000 }); }
    for (const [n, fn] of Object.entries(COMMANDS)) {
      const i = fn.info || {}; if (i.shell || i.package) continue; const at = mac ? i.mac : i.linux ?? (i.mac && /sbin/.test(i.mac) ? '/usr/sbin' : '/usr/bin'); if (!at) continue;
      this.programs.set(n, fn); this.command(n, fn, { path: at + '/' + n, setuid: i.setuid });
    }
    for (const n of this.d.installed || []) this.add(n);
  }
  /** what a package manager does in the end: programs appear in a folder on the PATH */
  add(name) { const fn = COMMANDS[name] || this.packages[name]; if (!fn || typeof fn !== 'function') return false; this.command(name, fn, { path: (this.os === 'macos' ? '/opt/homebrew/bin/' : '/usr/bin/') + name }); if (this.os === 'macos') { const u = this.users[this.user]; for (const p of ['/opt/homebrew', '/opt/homebrew/bin', '/opt/homebrew/bin/' + name]) { const n = this.fs.stat(p); n.uid = u.uid; n.gid = 80; } } this.installed.add(name); return true; }
  // ---- processes
  start(o) { const p = new Proc(this, o); this.procs.set(p.pid, p); this.changes++; return p; }
  daemon({ user = 'root', command, pid, mem = 9000, cpu = 0, load = 0, parent, tty, run }) {
    const p = this.start({ pid, argv: command.split(' '), title: command, cred: this.cred(user), parent: parent || this.procs.get(1) || null, daemon: !run, mem, cpu, load, cwd: '/' }); p.start = this.booted + 4000; if (tty) p.ttyName = tty; if (run) p.gen = run(p); return p;
  }
  boot() { for (const [u, c, pid, mem] of DAEMONS[this.os]) this.daemon({ user: u === '*' ? this.user : u, command: c, pid, mem, cpu: pid * 40 }); for (const x of this.d.processes || []) this.daemon({ user: this.user, ...x }); }
  // ---- somebody logs in
  env(name, extra = {}) {
    const u = this.users[name], mac = this.os === 'macos'; let path = mac ? '/usr/local/bin:/usr/bin:/bin:/usr/sbin:/sbin' : u.uid ? '/usr/local/bin:/usr/bin:/bin' : '/usr/local/sbin:/usr/local/bin:/usr/sbin:/usr/bin:/sbin:/bin'; if (mac && (this.d.installed || this.programs.has('brew'))) path = '/opt/homebrew/bin:' + path;
    return { HOME: u.home, USER: name, LOGNAME: name, SHELL: u.shell, PATH: path, TERM: 'xterm-256color', LANG: 'en_US.UTF-8', ...(mac ? { TMPDIR: '/tmp/' } : {}), PWD: u.home, SHLVL: '0', ...extra };
  }
  session(o) { return new Session(this, o); }
  get me() { return this.main ||= this.session({ env: this.d.env, cwd: this.d.cwd && this.path(this.d.cwd) }); }
  /** type a line (or several) at the machine's own terminal: { out, err, code, all, stuck } */
  run(line, o) { return this.me.run(line, o); }
  // ---- looking, for checks and pictures. Paths may start with ~
  text(p) { try { return this.fs.read(this.path(p)); } catch { return null; } }
  has(p) { return this.fs.exists(this.path(p)); }
  node(p) { try { return this.fs.lstat(this.path(p)); } catch { return null; } }
  ls(p = '~') { try { return this.fs.readdir(this.path(p)).filter(n => n[0] !== '.'); } catch { return null; } }
  mode(p) { const n = this.node(p); return n ? n.mode.toString(8).padStart(3, '0') : null; }
  /** every process somebody started: [{ pid, ppid, user, command, state }] */
  ps({ all = false } = {}) { return [...this.procs.values()].filter(p => all || !p.daemon).map(p => ({ pid: p.pid, ppid: p.ppid, user: p.user, command: p.command, state: p.state, proc: p })); }
}

/** A person at a terminal: a login shell, a prompt, keys. */
export class Session {
  constructor(m, { user, env, cwd, cols = 80, rows = 24, login = true } = {}) { this.m = m; this.o = { user: user || m.user, env, cwd, cols, rows, login }; this.start(); }
  start() {
    const m = this.m, u = m.users[this.o.user]; this.queue = [];
    const old = this.tty; this.tty = new Tty((m.os === 'macos' ? 'ttys00' : 'pts/') + m.ttys++, this.o); if (old) { this.tty.tap = old.tap; m.ttys--; this.tty.name = old.name; }
    const name = u.shell.slice(u.shell.lastIndexOf('/') + 1);
    const p = this.shell = m.start({ tty: this.tty, cred: m.cred(u.name), env: m.env(u.name, this.o.env), cwd: this.o.cwd || u.home, argv: [(this.o.login ? '-' : '') + name], parent: [...m.procs.values()].find(x => /Terminal$/.test(x.title || '')) || m.procs.get(1), mem: 5200 });
    if (this.o.cwd) p.env.PWD = this.o.cwd; for (const [n, k] of [[0, 'in'], [1, 'out'], [2, 'err']]) p.setFd(n, new TtyFd(this.tty, k));
    p.gen = p.image(u.shell, m.fs.stat(u.shell), p.argv); this.tty.fg = p.gkey; this.settle();
  }
  get world() { return this.m.world; }
  get ended() { return !!this.shell.status; }
  /** 'prompt' a shell waits for a command · 'more' it wants the rest of one · 'read' a program reads a line · 'key' a program waits for a key · 'busy' · 'ended' */
  get state() { const w = this.tty.waiting; return this.ended ? 'ended' : !w ? 'busy' : w.kind === 'key' ? 'key' : w.shell ? w.more ? 'more' : 'prompt' : 'read'; }
  get prompt() { const w = this.tty.waiting; return w ? w.prompt || '' : ''; }
  /** the shell that is reading (another machine's, over ssh) */
  get reader() { const w = this.tty.waiting; return w && w.shell || this.tty.shell; }
  /** the machine the person is on right now */
  get here() { const r = this.reader; return r ? r.p.m : this.m; }
  settle(o = {}) { return this.world.pump({ limit: 60000, ...o, until: () => this.ended || !!this.tty.waiting && !this.tty.lines.length && !this.tty.keys.length }); }
  /** hand one line over, as if typed and Enter pressed. While something is busy it waits its turn */
  send(line) { if (this.state === 'busy') { this.queue.push(line); return; } this.type(line); }
  type(line) { const t = this.tty; if (t.waiting) t.put(t.waiting.prompt || '', 'prompt'); t.put(t.echo ? line + '\n' : '\n', 'in'); t.lines.push(line + '\n'); }
  /** let `ms` of the machine's time go by */
  tick(ms = 50, limit = 30000) {
    const r = this.world.pump({ max: this.world.now + ms, limit, until: () => false });
    if (this.queue.length && this.tty.waiting && this.tty.waiting.kind === 'line') this.type(this.queue.shift());
    return r;
  }
  group() { const l = []; for (const m of this.world.machines.values()) for (const p of m.procs.values()) if (p.gkey === this.tty.fg && !p.status) l.push(p); return l; }
  /** Ctrl-C, Ctrl-Z, Ctrl-D and other keys a program may wait for */
  press(key, typed = '') {
    const t = this.tty, w = t.waiting;
    if (key === 'C-c' || key === 'C-z' && !(w && w.shell) || key === 'C-\\') {
      this.queue.length = 0; t.lines.length = 0; if (w && w.kind === 'line') t.put((w.prompt || '') + typed, 'prompt'); t.echo = true;
      t.put({ 'C-c': '^C', 'C-z': '^Z', 'C-\\': '^\\' }[key] + '\n', 'in');
      for (const p of this.group()) p.signal({ 'C-c': 'INT', 'C-z': 'TSTP', 'C-\\': 'QUIT' }[key]);
    } else if (key === 'C-d') { if (w && w.kind === 'line') { t.put(w.prompt || '', 'prompt'); if (!w.shell || w.more) t.put('', 'in'); t.eof = true; } } else t.keys.push(key);
  }
  complete(line) { const r = this.reader; return r && this.state === 'prompt' ? r.complete(line) : null; }
  get history() { return this.reader ? this.reader.history : []; }
  /** type lines and give back what came of them. input: lines for programs that ask; think: ms between lines */
  run(text, { input = [], think = 1000, limit = 400000, max = 7 * DAY } = {}) {
    const t = this.tty, w = this.world, r = { out: '', err: '', all: '', code: 0, stuck: false }, was = t.tap, end = w.now + max;
    if (this.ended) this.start();
    t.tap = (s, k) => { if (k === 'out') r.out += s; else if (k === 'err') r.err += s; if (k !== 'prompt' && k !== 'in') r.all += s; if (was) was(s, k); };
    const lines = text.replace(/\n$/, '').split('\n'), asked = [...input]; let bored = 0;
    for (let turn = 0; turn < 5000; turn++) {
      const how = w.pump({ limit, max: end, until: () => this.ended || !!t.waiting && !t.lines.length && !t.keys.length });
      if (this.ended) break; const st = this.state;
      if (how === 'limit' || how === 'time' || st === 'busy') { r.stuck = true; r.why = how === 'limit' ? 'it never ends' : 'it waits for something that never comes'; if (bored++ > 3) break; this.press('C-c'); lines.length = 0; continue; }
      if (st === 'prompt') { if (!lines.length) break; w.pump({ max: w.now + think, limit: 20000, until: () => false }); this.type(lines.shift()); bored = 0; } else if (st === 'more') { if (lines.length) this.type(lines.shift()); else { r.stuck = true; r.why = 'the command is not finished: a quote or a word like done is missing'; this.press('C-c'); if (bored++ > 3) break; } } else if (st === 'read') { if (asked.length) this.type(asked.shift()); else if (lines.length) this.type(lines.shift()); else if (bored++ < 3) this.press('C-d'); else this.press('C-c'); if (bored > 8) break; } else if (st === 'key') { if (bored++ > 60) this.press('C-c'); else t.keys.push(bored > 40 ? 'q' : asked.length ? asked.shift() : 'q'); if (bored > 70) break; }
    }
    t.tap = was; r.code = this.ended ? this.shell.code : this.reader ? this.reader.last : 0; if (w.crash) r.crash = w.crash; return r;
  }
}

/** A computer from a description, in its own world (or `world`). See unix.js for the whole list of what a description may hold. */
export function createMachine(d = {}, world = new World({ time: when(d.time ?? '2026-03-14 09:30', 0) })) {
  Object.assign(world.sites, d.sites); const m = new Machine(world, d);
  for (const [name, x] of Object.entries(d.hosts || {})) createMachine({ os: 'linux', host: name, ...x }, world);
  return m;
}
export { World, normal, join };
