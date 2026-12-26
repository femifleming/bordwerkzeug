// The lab's pure logic (iron's second chapter). No DOM: node tests import this file.
//
//   runLab(ww, code, step)     run a step: C on the Mac (with the step's hidden test appended), and/or the
//                              same C compiled for the SP-1's Cortex-M4F (mcu.size), or a Makefile (make sim)
//   parseProbes(stdout)        lines a program prints for the bench: @test, @val, @reg, @plot
//   parseSize / parseAsm       arm-none-eabi-size -A and objdump -d, read into numbers and instructions
//   readChip(size, asm)        sections, each function's bytes, stack frame, loops and their cycles
//   make(text, { files })      a small make: which recipes run, in which order, and why
//   step.san / build / variants / image   the real tools: sanitizers, many files, a linker script (real.js)
//   residualDb(samples, sr, f) how far a recording is from a pure sine at f (distortion + noise, in dB)
import { parseClang, friendlyC, compileProblem } from './clang.js';
import { runC } from './cbench.js';
import { runSan, runBuild, runVariants, runImage } from './real.js';

/** the learner's SP-1, in numbers (firmware/boards/.../stem_player.dts and app/prj.conf of Sleepcousonique) */
export const SP1 = {
  chip: 'nRF52840 · Cortex-M4F · 64 MHz',
  flash: 0xC7000,            // the application partition: 0x20000 to 0xE7000
  ram: 256 * 1024,
  cyclesPerSample: 1333,     // 64 MHz / 48 kHz
  audioStack: 4096,          // the audio thread's stack
  mainStack: 6144,           // CONFIG_MAIN_STACK_SIZE
};

// ------------------------------------------------------------------ the test kit every hidden test starts with

export const KIT = String.raw`#include <stdio.h>
#include <stdlib.h>
#include <string.h>
#include <stddef.h>
#include <stdint.h>
#include <math.h>
static void ww_begin(void) { setvbuf(stdout, NULL, _IONBF, 0); }
static void ww_end(void) { printf("@done\n"); }
#define T(cond, ...) do { int ww_ok = !!(cond); printf("@test %s ", ww_ok ? "ok" : "FAIL"); printf(__VA_ARGS__); printf("\n"); } while (0)
static uint32_t ww_seed = 1;
static uint32_t ww_rand(void) { ww_seed = ww_seed * 1664525u + 1013904223u; return ww_seed >> 8; }
static float ww_frand(void) { return (float)(ww_rand() & 0xFFFF) / 32768.0f - 1.0f; }
`;

// ------------------------------------------------------------------ probes: what a program tells the bench

export function parseProbes(stdout) {
  const vals = {}, notes = {}, regs = {}, plots = {}, tests = [], rest = [];
  let done = false;
  for (const raw of String(stdout || '').split('\n')) {
    const line = raw.replace(/\s+$/, '');
    let m;
    if ((m = line.match(/^@test\s+(ok|FAIL)\s+(.*)$/))) tests.push({ ok: m[1] === 'ok', name: m[2] });
    else if ((m = line.match(/^@val\s+(\S+)\s+(\S+)\s*(.*)$/))) {
      const n = /^-?0x[0-9a-f]+$/i.test(m[2]) ? parseInt(m[2], 16) : Number(m[2]);
      vals[m[1]] = Number.isFinite(n) ? n : m[2];
      notes[m[1]] = { text: m[2], unit: m[3] || '' };
    } else if ((m = line.match(/^@reg\s+(\S+)\s+(?:0x)?([0-9a-fA-F]+)(?:\s+(\d+))?$/))) regs[m[1]] = { value: parseInt(m[2], 16) >>> 0, width: +(m[3] || 32) };
    else if ((m = line.match(/^@plot\s+(\S+)\s+(.*)$/))) plots[m[1]] = (plots[m[1]] || []).concat(m[2].trim().split(/\s+/).map(Number).filter(Number.isFinite));
    else if (/^@done$/.test(line)) done = true;
    else if (!/^@/.test(line)) rest.push(raw);
  }
  while (rest.length && !rest[rest.length - 1].trim()) rest.pop();
  return { vals, notes, regs, plots, tests, done, text: rest.join('\n') };
}

const esc = s => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');

/** for checks: null when the program ran, else why not */
export const ran = r => (r.stage === 'compile' ? 'It didn\'t compile yet: the console and the red line say why.' : (!r.ok && r.error ? esc(r.error) : null));
/** for checks: clean under the sanitizers, then passed() */
export function clean(r) {
  const p = ran(r);
  if (p) return p;
  const s = (r.san || [])[0];
  if (s) return `${s.tool} stopped at ${s.line ? 'line ' + s.line : 'the test\'s own code'}: ${esc(s.msg)}.`;
  return passed(r);
}
/** for checks: true when every test the step's hidden test printed is ok (and it got to the end) */
export function passed(r) {
  const p = ran(r);
  if (p) return p;
  const bad = (r.tests || []).find(t => !t.ok);
  if (bad) return 'Not yet: ' + esc(bad.name);
  if (!(r.tests || []).length || !r.done) return 'The test didn\'t get to its end: does your code return from every function?';
  return true;
}

// ------------------------------------------------------------------ the chip: sizes

/** arm-none-eabi-size -A main.o -> bytes per kind of memory, and per function (-ffunction-sections) */
export function parseSize(text) {
  const s = { text: 0, rodata: 0, data: 0, bss: 0, fns: [] };
  for (const line of String(text || '').split('\n')) {
    const m = line.match(/^(\.[\w.$]+)\s+(\d+)\s+\d+\s*$/);
    if (!m) continue;
    const name = m[1], size = +m[2];
    if (name === '.text' || name.startsWith('.text.')) { s.text += size; if (name.length > 6) s.fns.push({ name: name.slice(6), size }); }
    else if (name === '.rodata' || name.startsWith('.rodata.')) s.rodata += size;
    else if (name === '.data' || name.startsWith('.data.')) s.data += size;
    else if (name === '.bss' || name.startsWith('.bss.')) s.bss += size;
  }
  s.flash = s.text + s.rodata + s.data;      // .data's starting values are kept in flash and copied to RAM at boot
  s.ram = s.data + s.bss;
  return s;
}

// ------------------------------------------------------------------ the chip: instructions

const COND = '(?:eq|ne|cs|hs|cc|lo|mi|pl|vs|vc|hi|ls|ge|lt|gt|le)';
const isCondBranch = op => new RegExp(`^b${COND}$`).test(op) || op === 'cbz' || op === 'cbnz';
const regCount = args => {
  const m = String(args || '').match(/\{([^}]*)\}/);
  if (!m) return 0;
  let n = 0;
  for (const part of m[1].split(',')) {
    const r = part.trim().match(/^([a-z]+)(\d+)-[a-z]+(\d+)$/);
    n += r ? Math.abs(+r[3] - +r[2]) + 1 : 1;
  }
  return n;
};

/** objdump -d --no-show-raw-insn -> { name: [{ addr, op, args, target, callee, ret }] } in source order */
export function parseAsm(text) {
  const fns = {};
  let cur = null;
  for (const line of String(text || '').split('\n')) {
    let m;
    if ((m = line.match(/^[0-9a-f]+ <([\w.$]+)>:\s*$/))) { cur = fns[m[1]] = []; continue; }
    if (!cur || !(m = line.match(/^\s*([0-9a-f]+):\t(\S+)(?:\t(.*))?$/))) continue;
    const full = m[2], args = (m[3] || '').replace(/\s*[@;].*$/, '').trim();
    if (full.startsWith('.')) continue;                                  // .word: a number kept next to the code
    const op = full.replace(/\.(n|w|f32|f64)$/, '');
    const insn = { addr: parseInt(m[1], 16), op, full, args };
    const t = args.match(/(?:^|,\s*)([0-9a-f]+) <([\w.$]+)(?:\+0x[0-9a-f]+)?>$/);
    if (op === 'bl' || op === 'blx') insn.callee = t ? t[2] : '?';
    else if (t && (op === 'b' || isCondBranch(op))) insn.target = parseInt(t[1], 16);
    if ((op === 'bx' && /\blr\b/.test(args)) || (/^(pop|ldm)/.test(op) && /\bpc\b/.test(args))) insn.ret = true;
    cur.push(insn);
  }
  return fns;
}

const P = 2;   // a taken branch refills the pipeline: 1 to 3 cycles more; 2 is the usual middle
/**
 * cycles for one instruction on a Cortex-M4 (ARM's Cortex-M4 Technical Reference Manual, the instruction
 * tables for the core and the FPU). A taken branch costs P more: that is added where the path is walked.
 */
export function cyclesOf(insn) {
  const op = insn.op;
  if (/^(vdiv|vsqrt)/.test(op)) return 14;
  if (/^(vmla|vmls|vfma|vfms|vfnma|vfnms|vnmla|vnmls)/.test(op)) return 3;
  if (/^(sdiv|udiv)/.test(op)) return 12;                               // 2 to 12, by how big the numbers are
  if (/^(push|pop|stm|ldm|vpush|vpop|vstm|vldm)/.test(op)) return 1 + regCount(insn.args);
  if (/^(ldrd|strd)/.test(op)) return 3;
  if (/^(v?ldr|v?str)/.test(op)) return 2;
  if (/^(tbb|tbh)/.test(op)) return 2 + P;
  return 1;
}

const isLoad = i => /^(v?ldr|ldm|vldm|pop)/.test(i.op) && !/\[pc\b/.test(i.args) && !/\bsp\b/.test(i.args.split('{')[0]);
const isStore = i => /^(v?str|stm|vstm|push)/.test(i.op) && !/\bsp\b/.test(i.args.split('{')[0]);

/** one function's instructions -> its stack frame, loops (cycles a pass), and calls */
export function analyseFn(insns, all = {}, seen = new Set()) {
  const n = insns.length, at = new Map(insns.map((x, i) => [x.addr, i]));
  // the stack frame: what the opening pushes and "sub sp" take
  let frame = 0;
  for (const x of insns.slice(0, 10)) {
    const sp = /^(push|vpush)$/.test(x.op) || (/^(stmdb|vstmdb)$/.test(x.op) && /^sp!/.test(x.args));
    if (sp) frame += regCount(x.args) * (/\{d\d/.test(x.args) ? 8 : 4);
    const m = x.op === 'sub' && x.args.match(/^sp,(?:\s*sp,)?\s*#(\d+)/);
    if (m) frame += +m[1];
    if (x.target !== undefined || x.callee) break;
  }
  const succ = i => {
    const x = insns[i], out = [];
    if (x.ret) return out;
    const ti = x.target !== undefined ? at.get(x.target) : undefined;
    if (x.op === 'b') { if (ti !== undefined) out.push([ti, true]); return out; }
    if (i + 1 < n) out.push([i + 1, false]);
    if (ti !== undefined && isCondBranch(x.op)) out.push([ti, true]);
    return out;
  };
  // what a call costs, when the function called is in this same listing and has no loop of its own
  const callCost = name => {
    if (!all[name] || seen.has(name)) return null;
    const a = analyseFn(all[name], all, new Set([...seen, name]));
    return a.loops.length || a.unknown.length ? null : a.straight;
  };
  const cost = i => {
    const x = insns[i];
    if (!x.callee) return cyclesOf(x);
    const c = callCost(x.callee);
    return 1 + P + (c || 0);
  };
  // the longest way from instruction a to instruction b, going only forwards through `inside`
  const longest = (a, b, inside) => {
    const best = new Map([[a, cost(a)]]);
    for (let i = a; i <= b; i++) {
      if (!best.has(i)) continue;
      for (const [j, taken] of succ(i)) {
        if (j <= i || j > b || (inside && !inside.has(j))) continue;
        const c = best.get(i) + (taken ? P : 0) + cost(j);
        if (!best.has(j) || c > best.get(j)) best.set(j, c);
      }
    }
    return best.get(b);
  };
  // loops: every branch that goes backwards closes one
  const pred = insns.map(() => []);
  for (let i = 0; i < n; i++) for (const [j] of succ(i)) pred[j].push(i);
  const loops = [];
  for (let t = 0; t < n; t++) for (const [hd, taken] of succ(t)) {
    if (hd > t) continue;
    const inside = new Set([hd, t]), todo = [t];
    while (todo.length) { const k = todo.pop(); if (k === hd) continue; for (const p of pred[k]) if (!inside.has(p) && p >= hd) { inside.add(p); todo.push(p); } }
    const body = [...inside].sort((a, b) => a - b).map(i => insns[i]);
    const calls = body.filter(x => x.callee).map(x => x.callee);
    loops.push({
      from: insns[hd].addr, to: insns[t].addr, count: body.length,
      cycles: (longest(hd, t, inside) || 0) + (taken ? P : 0),
      calls, unknown: calls.filter(c => callCost(c) === null),
      loads: body.filter(isLoad).length, stores: body.filter(isStore).length,
      divides: body.filter(x => /^(vdiv|vsqrt|sdiv|udiv)/.test(x.op)).length,
      addrs: new Set(body.map(x => x.addr)),
    });
  }
  loops.forEach(l => { l.inner = !loops.some(o => o !== l && o.from >= l.from && o.to <= l.to && (o.from !== l.from || o.to !== l.to)); });
  const calls = insns.filter(x => x.callee).map(x => x.callee);
  // straight through, start to the last return, when there is no loop
  let straight = 0;
  if (!loops.length && n) { const ends = insns.map((x, i) => (x.ret || i === n - 1 ? i : -1)).filter(i => i >= 0); straight = Math.max(...ends.map(e => longest(0, e) || 0)) + P; }
  return { frame, loops, calls, unknown: calls.filter(c => callCost(c) === null), straight, count: n };
}

/** everything the bench and the checks want to know about code compiled for the chip */
export function readChip(size, asm) {
  const sections = parseSize(size), code = parseAsm(asm);
  const fns = Object.keys(code).map(name => ({ name, size: (sections.fns.find(f => f.name === name) || {}).size || 0, insns: code[name], ...analyseFn(code[name], code) }));
  for (const f of sections.fns) if (!code[f.name]) fns.push({ name: f.name, size: f.size, insns: [], frame: 0, loops: [], calls: [], unknown: [], straight: 0, count: 0, cut: true });
  return { sections, fns, fn: name => fns.find(f => f.name === name) || null };
}

/** the loop that costs the most in a function (null when it has none) */
export const hotLoop = f => (f && f.loops.length ? f.loops.reduce((a, b) => (b.cycles > a.cycles ? b : a)) : null);

// ------------------------------------------------------------------ a small make

const expand = (s, vars, auto = {}, depth = 0) => String(s).replace(/\$\(([\w.]+)\)|\$\{([\w.]+)\}|\$([@<^$])/g, (_, a, b, c) => {
  if (c === '$') return '$';
  if (c) return auto[c] !== undefined ? auto[c] : '';
  const v = vars[a || b];
  return v === undefined || depth > 8 ? '' : expand(v, vars, auto, depth + 1);
});

/** a Makefile's text -> { rules: [{ targets, deps, recipe, line }], vars, phony, problems: [[line, msg]] } */
export function parseMake(text) {
  const rules = [], vars = {}, phony = new Set(), problems = [];
  let cur = null;
  String(text || '').split('\n').forEach((raw, i) => {
    if (/^\s+\S/.test(raw) && !/^\s*#/.test(raw)) {                       // an indented line: a recipe (a real make wants a TAB here)
      if (!cur) problems.push([i + 1, 'a recipe line with no rule above it']);
      else cur.recipe.push(raw.trim());
      return;
    }
    const line = raw.replace(/#.*$/, '').trim();
    if (!line) return;
    let m;
    if ((m = line.match(/^([A-Za-z_][\w.]*)\s*[:?+]?=\s*(.*)$/))) { vars[m[1]] = m[2]; cur = null; return; }
    if ((m = line.match(/^([^:=]+):(?!=)(.*)$/))) {
      const targets = expand(m[1], vars).trim().split(/\s+/).filter(Boolean), deps = expand(m[2], vars).trim().split(/\s+/).filter(Boolean);
      if (targets[0] === '.PHONY') { deps.forEach(d => phony.add(d)); cur = null; return; }
      cur = { targets, deps, recipe: [], line: i + 1 };
      rules.push(cur);
      return;
    }
    problems.push([i + 1, 'make can\'t read this line: a rule looks like  target: what it is made from']);
    cur = null;
  });
  return { rules, vars, phony, problems };
}

/**
 * run make. `files` is { name: time } (a bigger number is newer). Gives back what ran, in order:
 * { ok, ran: [{ target, why, cmds }], targets: [names], log: [lines], problems, files }
 */
export function make(text, { files = {}, goal } = {}) {
  const mk = parseMake(text), time = { ...files }, ran = [], log = [], state = new Map();
  let clock = Math.max(0, ...Object.values(time)) + 1, error = null;
  if (mk.problems.length) return { ok: false, ran, targets: [], log, problems: mk.problems, error: mk.problems[0][1], line: mk.problems[0][0], files: time };
  const first = mk.rules.find(r => !r.targets[0].includes('%'));
  goal = goal || (first && first.targets[0]);
  if (!goal) return { ok: false, ran, targets: [], log, problems: [], error: 'make: *** No targets.  Stop.', files: time };
  const ruleFor = t => {
    const exact = mk.rules.filter(r => r.targets.includes(t));
    if (exact.length) return { deps: [...new Set(exact.flatMap(r => r.deps))], recipe: (exact.filter(r => r.recipe.length).pop() || { recipe: [] }).recipe, stem: '', line: exact[0].line };
    for (const r of mk.rules) for (const pat of r.targets) {
      if (!pat.includes('%')) continue;
      const [a, b] = pat.split('%');
      if (t.length <= a.length + b.length || !t.startsWith(a) || !t.endsWith(b)) continue;
      const stem = t.slice(a.length, t.length - b.length), deps = r.deps.map(d => d.replace('%', stem));
      if (deps.every(d => time[d] !== undefined || mk.rules.some(q => q.targets.includes(d)))) return { deps, recipe: r.recipe, stem, line: r.line };
    }
    return null;
  };
  const build = (t, neededBy) => {                                          // -> true when t was (re)made in this run
    if (error) return false;
    if (state.get(t) === 'busy') { error = `make: Circular ${neededBy} <- ${t} dependency dropped.`; return false; }
    if (state.has(t)) return state.get(t);
    state.set(t, 'busy');
    const rule = ruleFor(t);
    if (!rule) {
      state.set(t, false);
      if (time[t] === undefined) error = `make: *** No rule to make target '${t}'${neededBy ? `, needed by '${neededBy}'` : ''}.  Stop.`;
      return false;
    }
    const remade = rule.deps.filter(d => build(d, t));
    if (error) return false;
    const newer = rule.deps.filter(d => time[t] !== undefined && time[d] !== undefined && time[d] > time[t] && !remade.includes(d));
    const why = time[t] === undefined && !mk.phony.has(t) ? 'it doesn\'t exist yet' : mk.phony.has(t) ? 'it is .PHONY: always' :
      remade.length ? remade.join(' and ') + (remade.length > 1 ? ' were' : ' was') + ' just rebuilt' : newer.length ? newer.join(' and ') + (newer.length > 1 ? ' are' : ' is') + ' newer' : null;
    if (!why) { state.set(t, false); return false; }
    const cmds = rule.recipe.map(c => expand(c, mk.vars, { '@': t, '<': rule.deps[0] || '', '^': rule.deps.join(' ') }));
    ran.push({ target: t, why, cmds });
    cmds.forEach(c => log.push(c.replace(/^[@-]+/, '')));
    if (!mk.phony.has(t)) time[t] = clock++;
    state.set(t, true);
    return true;
  };
  build(goal, '');
  if (error) { log.push(error); return { ok: false, ran, targets: ran.map(r => r.target), log, problems: [], error, files: time, goal }; }
  if (!ran.length) log.push(`make: '${goal}' is up to date.`);
  return { ok: true, ran, targets: ran.map(r => r.target), log, problems: [], files: time, goal };
}

// ------------------------------------------------------------------ listening: how pure is a sine

/** fit a sine of frequency f to the samples and give what is left over, in dB below the sine (more negative = purer) */
export function residualDb(samples, sr, f, from = 0, to = samples.length) {
  let ss = 0, cc = 0, sc = 0, xs = 0, xc = 0;
  const w = 2 * Math.PI * f / sr;
  for (let i = from; i < to; i++) { const s = Math.sin(w * i), c = Math.cos(w * i), x = samples[i]; ss += s * s; cc += c * c; sc += s * c; xs += x * s; xc += x * c; }
  const det = ss * cc - sc * sc || 1, a = (xs * cc - xc * sc) / det, b = (xc * ss - xs * sc) / det;
  let err = 0, sig = 0;
  for (let i = from; i < to; i++) { const y = a * Math.sin(w * i) + b * Math.cos(w * i), e = samples[i] - y; err += e * e; sig += y * y; }
  if (sig <= 0) return 0;
  return 10 * Math.log10(Math.max(err, 1e-30) / sig);
}

// ------------------------------------------------------------------ running a step

const short = (text, n) => String(text || '').split('\n').slice(0, n).join('\n');

export async function runLab(ww, code, step = {}) {
  if (step.make) {
    const r = make(code, step.make);
    return { ...r, stage: 'make', make: true, before: step.make.files, edited: step.make.edited || [], output: r.log.join('\n'), error: r.ok ? undefined : r.error };
  }
  if (step.image) return { tests: [], ...await runImage(ww, code, step) };
  if (step.san || step.build || step.variants) {
    const r = await (step.san ? runSan(ww, code, step, KIT) : step.build ? runBuild(ww, code, step) : runVariants(ww, code, step, KIT));
    if (r.stage !== 'run') return r;
    const p = parseProbes(r.stdout), good = p.tests.filter(t => t.ok).length;
    return { ...r, ...p, output: [short(p.text, 40), p.tests.length ? `${good} of ${p.tests.length} tests pass` + p.tests.filter(t => !t.ok).map(t => '\n✗ ' + t.name).join('') : '',
      ...(r.san || []).map(s => `${s.tool}${s.line ? ' line ' + s.line : ''}: ${s.msg}`)].filter(Boolean).join('\n') };
  }
  let res = { ok: true, stage: 'run', output: '', tests: [], vals: {}, regs: {}, plots: {}, notes: {} };
  if (!step.chip || step.harness) {
    const src = step.harness ? code + '\n#line 1 "rig"\n' + KIT + step.harness : code;
    const r = await runC(ww, src, { lang: 'c', mode: step.mode || (step.harness ? 'main' : undefined), seconds: step.seconds || 2, map: (f, l) => (f === 'rig' ? 0 : l) });
    if (r.stage === 'compile') {
      const first = parseClang(r.errors).filter(e => e.kind !== 'warning')[0];
      if (first && first.file === 'rig') { r.error = 'The test that runs after your code couldn\'t use it. ' + friendlyC(first.msg) + ' (Keep the names and the brackets of the functions this step gave you.)'; r.line = undefined; r.lines = []; }
      return r;
    }
    const p = parseProbes(r.stdout);
    res = { ...res, ...r, ...p };
    const good = p.tests.filter(t => t.ok).length;
    res.output = [short(p.text, 40), p.tests.length ? `${good} of ${p.tests.length} tests pass` + p.tests.filter(t => !t.ok).map(t => '\n✗ ' + t.name).join('') : '',
      r.sound && !p.text ? `made ${r.sound.seconds.toFixed(1)} s of sound` : '', (r.stderr || '').slice(0, 600)].filter(Boolean).join('\n');
  }
  if (step.chip) {
    const m = await ww.api('mcu.size', { code, target: 'm4', lang: 'c' });
    if (!m || !m.ok) {
      const errors = (m && (m.errors || m.error)) || 'the Mac didn\'t answer';
      if (/isn.t installed|not installed|not found/i.test(errors) && !parseClang(errors).length) return { ...res, ok: false, stage: 'missing', missing: ['arm-none-eabi-gcc'], output: (res.output ? res.output + '\n' : '') + 'The compiler for the chip (arm-none-eabi-gcc) isn\'t on this computer: read the step, and go on.' };
      if (!parseClang(errors).length) return { ...res, ok: false, stage: 'chip', error: String(errors).split('\n')[0], output: short(errors, 10) };
      return { ...res, ok: false, stage: 'compile', ...compileProblem(errors), errors, output: short(errors, 12) };
    }
    res.chip = readChip(m.size, m.asm);
    res.asm = m.asm;
    const s = res.chip.sections;
    res.output += (res.output ? '\n' : '') + `for the SP-1's chip: ${s.text} bytes of code, ${s.rodata} of constants, ${s.data} of .data, ${s.bss} of .bss`;
  }
  return res;
}
