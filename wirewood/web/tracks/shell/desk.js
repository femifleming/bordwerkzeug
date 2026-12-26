// The pretend computer behind the terminal and script benches. No page in here: tests use it too.
import { createMachine } from './machine.js';

// a small program that isn't there until somebody installs it
function tree(p) {
  const top = String(p.args[0] || '.');
  if (!p.isDir(top)) { p.err(`tree: ${top}: not a folder\n`); return 1; }
  let dirs = 0, files = 0;
  const walk = (path, pre) => {
    const names = p.readdir(path).filter(n => n[0] !== '.').sort();
    names.forEach((n, i) => {
      const last = i === names.length - 1, full = path + '/' + n;
      p.out(pre + (last ? '└── ' : '├── ') + n + '\n');
      if (p.isDir(full)) { dirs++; walk(full, pre + (last ? '    ' : '│   ')); } else files++;
    });
  };
  p.out(top + '\n'); walk(top, ''); p.out(`\n${dirs} directories, ${files} files\n`);
  return 0;
}
tree.info = { what: 'draw a folder and what is inside', usage: 'tree [folder]' };

/** brew (Mac) and apt (Linux), only as far as install and list */
function manager(name, root) {
  const f = p => {
    const [verb, ...what] = p.args.map(String).filter(a => a !== '-y');
    if (verb === 'list') { p.out([...p.m.installed].map(x => x + '\n').join('')); return 0; }
    if (root && p.user !== 'root') { p.err('E: Permission denied, are you root?\n'); return 100; }
    if (verb === 'update') { p.out('Updated the list of packages.\n'); return 0; }
    if (verb !== 'install' || !what.length) { p.err(`usage: ${name} install <name> | ${name} list\n`); return 1; }
    for (const w of what) {
      if (!p.m.add(w)) { p.err(`${name}: no package called "${w}"\n`); return 1; }
      p.out(`Installed ${w}.\n`);
    }
    return 0;
  };
  f.info = { what: 'install programs (pretend)', usage: `${name} install name` };
  return f;
}

export function makeMachine(box = {}) {
  const linux = box.os === 'linux', name = linux ? 'apt' : 'brew';
  return createMachine({ ...box, packages: { tree, ...box.packages },
    commands: { [name]: manager(name, linux), ...box.commands } });
}

const CTRL = { '^C': 'C-c', '^Z': 'C-z', '^D': 'C-d' };

/** a machine plus a record of what was typed and what came back */
export class Desk {
  constructor(box) {
    this.m = makeMachine(box); this.typed = []; this.runs = []; this.open = null;
    this.me.tty.tap = (s, k) => {
      const r = this.open; if (!r || k === 'prompt' || k === 'in') return;
      r[k] += s; r.all += s;
    };
  }
  get me() { return this.m.me; }
  send(line) {
    const st = this.me.state;
    if (st === 'prompt' || !this.open) {
      this.open = { line, out: '', err: '', all: '', code: 0 };
      this.typed.push(line); this.runs.push(this.open);
    } else { this.open.line += '\n' + line; if (st === 'more') this.typed.push(line); }
    this.me.send(line);
  }
  /** note the exit code once the prompt is back */
  close() { if (this.open && this.me.state === 'prompt') this.open.code = this.me.reader.last; }
  press(key, typed) { this.me.press(key, typed); this.me.tick(100); this.close(); }
  /** type several lines at once; ^C ^Z ^D stand for those keys */
  play(text) {
    const lines = String(text).replace(/\n$/, '').split('\n');
    lines.forEach((l, i) => {
      if (CTRL[l]) return this.press(CTRL[l]);
      this.send(l);
      if (CTRL[lines[i + 1]]) this.me.tick(500);
      else { this.me.settle(); if (this.me.state === 'busy') this.press('C-c'); else this.me.tick(100); }
      this.close();
    });
    return this;
  }
  state() {
    return { ok: true, m: this.m, typed: this.typed, runs: this.runs,
      cwd: this.me.reader ? this.me.reader.p.cwd : '' };
  }
}

/** write the editor's text to ~/tool.sh on a fresh machine, then run the step's command lines */
export function runScript(code, step = {}) {
  const box = step.box || {};
  const d = new Desk({ ...box, files: { ...box.files, '~/tool.sh': { text: code.replace(/\n*$/, '\n'), mode: 0o755 } } });
  for (const line of step.go || ['./tool.sh']) d.play(line);
  const r = d.state();
  r.output = r.runs.map(x => `$ ${x.line}\n${x.all}[exit ${x.code}]`).join('\n');
  const bad = r.runs.map(x => /tool\.sh: (?:line )?(\d+):/.exec(x.err)).find(Boolean);
  if (bad) r.line = +bad[1];
  return r;
}
