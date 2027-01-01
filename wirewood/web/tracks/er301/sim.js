// er301: the pure parts (no DOM, node tests import this file).
//
//   SIGNALS, signal(kind, t)       the test sounds (the same as the C++ rig's)
//   runFrames(fn, opts)            run a JavaScript process() 128 samples at a time, like the ER-301
//   parseSheet(text)               a package written as one sheet (==> file lines) -> its files
//   parseClasses(cpp)              the od::Object / od::Graphic classes in C++, with their ports
//   lintCpp(cpp)                   the ER-301's rules, checked in the text
//   makeRig(code, rig, classes)    your object + Wirewood's test rig, ready for clang
//   swigFor(name, headers)         the .cpp.swig file a package needs
//   luaClasses(classes)            the classes as a Lua table, for the unit harness
//   parseUnitReport(stdout)        what the Lua harness found in a unit file
//   checkImports / stackOf / neonAlign / costOf   the package checker, on nm and objdump output
//   parseFrames(stdout)            the screens the rig drew
import { rx } from '../../core/rx.js';
export const FRAME = 128, SR = 48000;

// ------------------------------------------------------------------ test sounds

function makeNoise(seed = 22222) {
  let s = seed >>> 0;
  return () => { s = (Math.imul(s, 1664525) + 1013904223) >>> 0; return ((s >>> 9) & 0xffff) / 32768 - 1; };
}
const sine = (hz, t) => Math.sin(2 * Math.PI * hz * t / SR);
export const SIGNALS = {
  pluck: { name: 'a plucked note, twice a second', make: () => t => 0.5 * Math.exp(-(t % 24000) / 6000) * sine(220, t) },
  blip: { name: 'one blip, then silence', make: () => t => (t < 2400 ? 0.5 * sine(440, t) * (1 - t / 2400) : 0) },
  saw: { name: 'a saw wave (110 Hz)', make: () => t => 0.5 * (2 * ((t % 436) / 436) - 1) },
  noise: { name: 'white noise', make: () => { const n = makeNoise(); return () => 0.5 * n(); } },
  sine: { name: 'a sine (220 Hz)', make: () => t => 0.5 * sine(220, t) },
  drums: { name: 'a little beat', make: () => { const n = makeNoise(); return t => {
    const beat = t % 12000, bar = Math.floor(t / 12000) % 4;
    const kick = beat < 6000 ? Math.exp(-beat / 900) * Math.sin(2 * Math.PI * (55 + 90 * Math.exp(-beat / 500)) * beat / SR) : 0;
    const hat = bar % 2 === 1 && beat < 3000 ? 0.3 * n() * Math.exp(-beat / 400) : 0;
    return 0.5 * (kick + hat);
  }; } },
};

// ------------------------------------------------------------------ the JavaScript frame bench

/**
 * Runs `process(input, output, p, state)` once per frame of 128 samples, like the ER-301's
 * audio thread calls an object's process(). Returns the output and what went wrong.
 */
export function runFrames(process, { seconds = 2, input = 'pluck', params = {}, state = {} } = {}) {
  const total = Math.floor(seconds * SR / FRAME) * FRAME;
  const sig = (SIGNALS[input] || SIGNALS.pluck).make();
  const out = new Float32Array(total);
  const inp = new Float32Array(FRAME), o = new Float32Array(FRAME);
  let frames = 0, broken = 0;
  for (let at = 0; at < total; at += FRAME) {
    for (let i = 0; i < FRAME; i++) inp[i] = sig(at + i);
    o.fill(0);
    process(inp, o, params, state, at);
    for (let i = 0; i < FRAME; i++) { let x = o[i]; if (!Number.isFinite(x)) { broken++; x = 0; } out[at + i] = x; }
    frames++;
  }
  return { samples: out, sr: SR, frames, broken };
}

/** the learner's JavaScript for the frame bench: `params`, and function process(input, output, p, state) */
export function compileFrameCode(code) {
  const f = new Function(`"use strict";\n${code}\n;return { process: typeof process === 'function' ? process : null, params: typeof params === 'object' && params ? params : {} };`);
  return f();
}

// ------------------------------------------------------------------ a package as one sheet

/**
 * The first line names the package:   -- package: mine 0.0.1
 * then every file starts with a line   ==> Gain.h   (Lua files go in assets/ by themselves)
 */
export function parseSheet(text) {
  const lines = String(text || '').split('\n');
  const problems = [];
  const head = lines[0] || '';
  const m = head.match(/^\s*(?:--|\/\/)\s*package:\s*([a-z][a-z0-9]*)\s+(\d+\.\d+\.\d+)\s*$/);
  if (!m) problems.push([1, 'The first line names the package: -- package: mine 0.0.1 (lowercase letters and digits, then a version)']);
  const files = [];
  let cur = null;
  lines.forEach((l, i) => {
    const f = l.match(/^==>\s*(\S+)\s*$/);
    if (f) {
      if (!/^[A-Za-z][A-Za-z0-9_.-]*\.(lua|h|cpp|swig)$/.test(f[1])) problems.push([i + 1, `"${f[1]}" isn't a file name a package can have (letters, digits, then .lua, .h, .cpp or .cpp.swig)`]);
      cur = { name: f[1], line: i + 2, lines: [] }; files.push(cur);
    } else if (cur) cur.lines.push(l);
  });
  for (const f of files) {
    f.text = f.lines.join('\n').replace(/\s+$/, '') + '\n';
    delete f.lines;
    f.path = f.name.endsWith('.lua') ? 'assets/' + f.name : f.name;
  }
  const seen = new Set();
  for (const f of files) { if (seen.has(f.name)) problems.push([f.line - 1, `${f.name} is in the sheet twice`]); seen.add(f.name); }
  return { name: m ? m[1] : 'mine', version: m ? m[2] : '0.0.1', files, problems, file: n => files.find(f => f.name === n) };
}

/** the sheet line of line `n` of file `name` (for marking errors in the editor) */
export function sheetLine(sheet, name, n) {
  const f = sheet.files.find(x => x.name === name);
  return f ? f.line + n - 1 : undefined;
}

/** the files to send to er301.build: path -> text, with a .cpp.swig made if there isn't one */
export function packageFiles(sheet) {
  const out = {};
  for (const f of sheet.files) out[f.path] = f.text;
  const swig = sheet.name + '.cpp.swig';
  const headers = sheet.files.filter(f => f.name.endsWith('.h')).map(f => f.name);
  if (!out[swig] && headers.length) out[swig] = swigFor(sheet.name, headers);
  return out;
}

export function swigFor(name, headers) {
  return `%module ${name}_lib${name}
%include <od/glue/mod.cpp.swig>

%{
#undef SWIGLUA
${headers.map(h => `#include "${h}"`).join('\n')}
#define SWIGLUA
%}

${headers.map(h => `%include "${h}"`).join('\n')}
`;
}

// ------------------------------------------------------------------ reading C++

/** strips comments and string contents (keeping lines and lengths), so regexes don't trip on them */
export function blankComments(src) {
  return String(src).replace(/\/\*[\s\S]*?\*\/|\/\/[^\n]*/g, s => s.replace(/[^\n]/g, ' '));
}

function matchBrace(src, open) {
  let d = 0;
  for (let i = open; i < src.length; i++) {
    if (src[i] === '{') d++;
    else if (src[i] === '}') { d--; if (d === 0) return i; }
  }
  return src.length;
}
const lineAt = (src, i) => src.slice(0, i).split('\n').length;

/** the od::Object and od::Graphic classes in some C++, with their ports by name */
export function parseClasses(cpp) {
  const src = blankComments(cpp);
  const out = [];
  const re = /\bclass\s+(\w+)\s*:\s*public\s+od::(Object|Graphic)\b/g;
  let m;
  while ((m = re.exec(src))) {
    const open = src.indexOf('{', m.index);
    if (open < 0) continue;
    const close = matchBrace(src, open);
    const body = src.slice(open, close + 1), raw = String(cpp).slice(open, close + 1);
    const c = { name: m[1], base: m[2], line: lineAt(src, m.index), inputs: [], outputs: [], params: [], options: [], body: raw };
    const port = /od::(Inlet|Outlet|Parameter|Option)\s+(\w+)\s*[{(]\s*"([^"]*)"\s*(?:,\s*(-?[\d.]+(?:e-?\d+)?)f?\s*)?[})]/g;
    let p;
    // the names are inside quotes, which blankComments keeps: read them from the original text
    while ((p = port.exec(raw))) {
      if (p[1] === 'Inlet') c.inputs.push(p[3]);
      else if (p[1] === 'Outlet') c.outputs.push(p[3]);
      else if (p[1] === 'Parameter') c.params.push([p[3], p[4] !== undefined ? +p[4] : 0]);
      else c.options.push([p[3], p[4] !== undefined ? +p[4] : 0]);
    }
    const ctor = new RegExp(`(^|[^~\\w])${c.name}\\s*\\(([^)]*)\\)\\s*(?::|\\{)`).exec(body);
    c.ctorArgs = ctor ? ctor[2].trim() : '';
    c.hasProcess = /\bvoid\s+process\s*\(\s*\)/.test(body);
    c.hasDraw = /\bvoid\s+draw\s*\(\s*od::FrameBuffer\s*&\s*\w+\s*\)/.test(body);
    const fol = body.match(/\bvoid\s+follow\s*\(\s*(\w+)\s*\*/);
    c.follows = fol ? fol[1] : null;
    c.hasSetSample = /\bvoid\s+setSample\s*\(\s*od::Sample\s*\*/.test(body);
    c.setSampleTakesSlices = /\bvoid\s+setSample\s*\(\s*od::Sample\s*\*\s*\w*\s*,\s*od::Slices\s*\*/.test(body);
    out.push(c);
  }
  return out;
}

/** the body of process() in a class (or in the first one), with the line it starts on */
export function processBody(cpp) {
  const src = blankComments(cpp);
  const m = /\bvoid\s+process\s*\(\s*\)\s*\{/.exec(src);
  if (!m) return null;
  const open = m.index + m[0].length - 1, close = matchBrace(src, open);
  return { text: src.slice(open, close + 1), line: lineAt(src, open), start: open };
}

/**
 * The ER-301's rules, read off the text. [line, message, 'error'|'warn'].
 * Errors crash or break a package on the module; warnings make it slow.
 */
export function lintCpp(cpp) {
  const src = blankComments(cpp), out = [];
  const each = (re, f) => { let m; re.lastIndex = 0; while ((m = re.exec(src))) f(m, lineAt(src, m.index)); };
  each(/(?:\bstd::)?\b(sin|cos|tan|sinh|cosh|tanh|asin|acos|atan|atan2)(f|l)?\s*\(/g, (m, l) => out.push([l, `${m[0].replace(/\s*\($/, '')}: no C library sin, cos, tan or tanh in a package (they come out wrong when a package calls them on the module). Use a parabola, a table, or x / (1 + |x|).`, 'error']));
  each(/#\s*include\s*<(iostream|fstream|sstream|thread|mutex|chrono)>/g, (m, l) => out.push([l, `<${m[1]}> isn't on the ER-301: a package that uses it fails to load ("Failed to load ELF File").`, 'error']));
  each(/\b(\w+)::(process|draw)\s*\([^)]*\)\s*\{/g, (m, l) => out.push([l, `${m[1]}::${m[2]} is written outside its class. Keep a package's virtual functions inside the class (inline), or the module can't use them.`, 'error']));
  const p = processBody(cpp);
  if (p) {
    const at = i => p.line + p.text.slice(0, i).split('\n').length - 1;
    let m;
    const alloc = /\bnew\b|\bmalloc\s*\(|std::vector|push_back|std::string/g;
    while ((m = alloc.exec(p.text))) out.push([at(m.index), `"${m[0]}" in process(): never make memory while the sound runs (make it in the constructor).`, 'error']);
    let stack = 0;
    const arr = /(^|[;{}\s])(?!static\b)(float|int|double|int32_t|uint32_t|int16_t)\s+\w+\s*\[\s*(\d+)\s*\]/g;
    while ((m = arr.exec(p.text))) {
      const before = p.text.slice(Math.max(0, m.index - 8), m.index + 1);
      if (/static\s*$/.test(before)) continue;
      stack += (+m[3]) * (m[2] === 'double' ? 8 : m[2] === 'int16_t' ? 2 : 4);
      if (stack > 512) { out.push([at(m.index), `about ${stack} bytes of arrays on the stack in process(): the whole audio task has 2 KB; keep one process() under 512 bytes (make big arrays members of the class).`, 'error']); break; }
    }
    const dbl = rx(String.raw`\bdouble\b|(?<![\w.])\d+\.\d*(?:e-?\d+)?(?![\w.])(?!f)`, 'g');
    let warned = 0;
    while ((m = dbl.exec(p.text)) && warned < 2) { warned++; out.push([at(m.index), m[0] === 'double' ? 'double in process(): the ER-301 works in float; doubles are much slower.' : `${m[0]} is a double: write ${m[0]}f so the maths stays in float.`, 'warn']); }
  }
  return out;
}

// ------------------------------------------------------------------ the C++ rig

const fnum = v => { const n = Number(v) || 0; const t = String(n); return /[.e]/.test(t) ? t + 'f' : t + '.0f'; };
const INPUT_C = { pluck: 'rig_pluck(t)', blip: 'rig_blip(t)', saw: 'rig_saw(t)', noise: '0.5f * rig_noise()', sine: '0.5f * rig_sine(220, t)', drums: 'rig_drums(t)', silence: '0' };

/**
 * Your code with the rig after it. rig = {
 *   cls: 'Gain' (default: the first od::Object), make: 'new Delay(0)',
 *   input: 'pluck' | 'blip' | 'saw' | 'noise' | 'sine' | 'drums' | 'silence', stopAt: seconds (input goes silent),
 *   in: 'In' (default: the first input), out: 'Out' (default: the first output),
 *   set: { Gain: 0.5 }, options: { Mode: 2 }, at: [[seconds, 'Param', value]],
 *   gates: { Freeze: 'pulse 0.5 0.01' | 'hold 1 1.5' }, sample: seconds (a buffer from the pool),
 *   draw: [seconds, ...] (the display at those moments; the first od::Graphic) }
 * The deep chapter added (all optional):
 *   input and gates also take 'const 0.1', 'stairs 0 0.1 0.2' (each value for an equal share of the run),
 *   'tick 218' (one sample high every 218 samples; 'tick 4800 100' starts at sample 100), 'ramp 0 1';
 *   sample: { seconds, fill: 'sine 440' | 'ramp' | 'tones 440 880' | 'silence', channels, rate, slices: [0, 0.25, ...] }
 *     (a filled buffer with 0.9 written just past its end, so a read past the end is heard);
 *   dirty: true (the object's memory starts as 0x7f bytes, not zero); stereo: true (every outlet connected).
 */
export function makeRig(code, rig = {}, classes = parseClasses(code)) {
  const objs = classes.filter(c => c.base === 'Object');
  const cls = objs.find(c => c.name === rig.cls) || objs[0];
  if (!cls) return { error: 'There\'s no class here that is an od::Object yet: class Name : public od::Object { ... };' };
  const input = rig.in || cls.inputs[0];
  const output = rig.out || cls.outputs[0];
  if (!output) return { error: `${cls.name} has no outlet yet: add one (od::Outlet mOut{"Out"};) and addOutput(mOut) in the constructor.` };
  if (cls.ctorArgs && !rig.make) return { error: `${cls.name}'s constructor wants (${cls.ctorArgs}): this step doesn't know what to give it.` };
  const gates = Object.entries(rig.gates || {});
  const ins = [input, ...gates.map(g => g[0])].filter(Boolean);
  const q = s => JSON.stringify(String(s));
  const stop = rig.stopAt != null ? `t >= ${Math.round(rig.stopAt * SR)} ? 0.0f : ` : '';
  let tables = '';
  const feedC = g => {
    const [kind, ...v] = String(g).trim().split(/\s+/);
    if (kind === 'hold') return `(t >= ${Math.round(+v[0] * SR)} && t < ${Math.round(+v[1] * SR)} ? 0.5f : 0.0f)`;
    if (kind === 'pulse') return `rig_pulse(t, ${fnum(+v[0] || 0.5)}, ${fnum(+v[1] || 0.01)})`;
    if (kind === 'const') return fnum(+v[0]);
    if (kind === 'tick') return `rig_tick(t, ${Math.max(1, Math.round(+v[0]) || 1)}, ${Math.max(0, Math.round(+v[1]) || 0)})`;
    if (kind === 'ramp') return `(${fnum(+v[0])} + (${fnum(+v[1])} - ${fnum(+v[0])}) * (float)t / (float)(WW_SECONDS * SR))`;
    if (kind === 'stairs' && v.length) {
      const name = `rig_steps${tables.split('\n').length - 1}`;
      tables += `static const float ${name}[] = { ${v.map(x => fnum(+x)).join(', ')} };\n`;
      return `rig_stairs(t, ${name}, ${v.length})`;
    }
    return null;
  };
  const gateC = g => feedC(g) || `rig_pulse(t, ${fnum(+String(g).split(/\s+/)[1] || 0.5)}, ${fnum(+String(g).split(/\s+/)[2] || 0.01)})`;
  const gateCs = gates.map(([, g], i) => `  if (k == ${i + 1}) return ${gateC(g)};\n`).join('');   // before the tables are written out: 'stairs' adds one
  const mainC = INPUT_C[rig.input || 'pluck'] || feedC(rig.input) || INPUT_C.pluck;
  let setup = '';
  for (const [k, v] of Object.entries(rig.set || {})) setup += `  if (!o->getParameter(${q(k)})) printf("rig: your object has no parameter called \\"%s\\"\\n", ${q(k)}); else o->getParameter(${q(k)})->hardSet(${fnum(v)});\n`;
  for (const [k, v] of Object.entries(rig.options || {})) setup += `  if (!o->getOption(${q(k)})) printf("rig: your object has no option called \\"%s\\"\\n", ${q(k)}); else o->getOption(${q(k)})->set(${v | 0});\n`;
  if (typeof rig.sample === 'number') setup += `  { static od::Sample s; s.mChannelCount = 1; s.mSampleCount = ${Math.round(rig.sample * SR)}; s.mpData = new float[s.mSampleCount](); s.attach(); o->setSample(&s); }\n`;
  else if (rig.sample) {
    const sm = rig.sample, n = Math.round((sm.seconds || 1) * SR), ch = sm.channels === 2 ? 2 : 1, rate = +sm.rate || SR;
    const [fill, a, b] = String(sm.fill || 'silence').split(/\s+/);
    const value = fill === 'sine' ? `0.5f * sinf(6.28318530718f * ${fnum(+a || 440)} * (float)i / ${fnum(rate)})`
      : fill === 'ramp' ? `0.5f * (float)i / ${fnum(n)}`
        : fill === 'tones' ? `0.5f * sinf(6.28318530718f * (i < ${n >> 1} ? ${fnum(+a || 440)} : ${fnum(+b || 880)}) * (float)i / ${fnum(rate)})` : '0.0f';
    const slices = (sm.slices || []).map(f => `sl.append(od::Slice(${Math.round(f * n)})); `).join('');
    setup += `  { static od::Sample s; s.mChannelCount = ${ch}; s.mSampleCount = ${n}; s.mSampleRate = ${fnum(rate)}; s.mSamplePeriod = 1.0f / ${fnum(rate)};\n` +
      `    s.mpData = new float[(${n} + 16) * ${ch}];\n` +
      `    for (long i = 0; i < ${n}; i++) for (int c = 0; c < ${ch}; c++) s.mpData[i * ${ch} + c] = ${value};\n` +
      `    for (long i = ${n} * ${ch}; i < (${n} + 16) * ${ch}; i++) s.mpData[i] = 0.9f;   // past the end: not yours to read\n` +
      `    s.attach(); static od::Slices sl; ${slices}sl.attach(); o->setSample(&s${cls.setSampleTakesSlices ? ', &sl' : ''}); }\n`;
  }
  let frame = '';
  for (const [sec, k, v] of rig.at || []) frame += `  if (t == ${Math.floor(sec * SR / FRAME) * FRAME} && o->getParameter(${q(k)})) o->getParameter(${q(k)})->hardSet(${fnum(v)});\n`;
  let drawDecl = '', drawDef = '';
  const gfx = classes.find(c => c.base === 'Graphic');
  if (rig.draw && gfx) {
    const follow = gfx.follows === cls.name ? 'g->follow(o); ' : '';
    drawDecl = '#define RIG_DRAW\n' + `static void rig_draw(${cls.name} *o, od::FrameBuffer &fb, long t);\n`;
    drawDef = `static void rig_draw(${cls.name} *o, od::FrameBuffer &fb, long t)\n{\n  static ${gfx.name} *g = 0;\n  if (!g) { g = new ${gfx.name}(0, 0, 128, 64); ${follow}}\n` +
      rig.draw.map((sec, k) => `  if (t == ${Math.floor(sec * SR / FRAME) * FRAME}) { fb.clear(); g->draw(fb); rig_dump(${k}); }\n`).join('') + '}\n';
  }
  const spaces = [...new Set([...blankComments(code).matchAll(/\bnamespace\s+(\w+)\s*\{/g)].map(m => m[1]))];
  const defs = spaces.map(n => `using namespace ${n};\n`).join('') + (rig.stereo ? '#define RIG_ALL_OUTS\n' : '') + tables + `#define RIG_CLASS ${cls.name}\n${drawDecl}static ${cls.name} *rig_new() { return ${rig.make || `new ${cls.name}()`}; }\n` +
    `static void rig_setup(${cls.name} *o)\n{\n${setup}}\n` +
    `static void rig_frame(${cls.name} *o, long t)\n{\n${frame}}\n` +
    `static float rig_in(int k, long t)\n{\n  if (k == 0) return ${stop}${mainC};\n` +
    gateCs + `  return 0;\n}\n` +
    `static const char *rig_inputs[] = { ${ins.map(q).join(', ')}${ins.length ? ', ' : ''}0 };\nstatic const char *rig_output = ${q(output)};\n`;
  const body = String(code).replace(/^[ \t]*#\s*pragma\s+once\b.*$/m, '');
  const source = `#line 1 "main.cpp"\n${body}\n#line 1 "rig"\n${rig.dirty ? '#define RIG_DIRTY\n' : ''}#include "er301rig.h"\n${defs}#include "er301run.h"\n${drawDef}`;
  return { source, cls, input, output, gfx };
}

/** what the rig printed: the object's ports, its complaints, the numbers */
export function parseRigOutput(stdout) {
  const s = String(stdout || '');
  const r = { inputs: [], outputs: [], params: {}, options: {}, complaints: [], frames: 0, peak: 0, subnormal: 0, broken: 0, outlets: {}, alike: null };
  const o = s.match(/^object:.*$/m);
  if (o) {
    const part = name => { const m = o[0].match(new RegExp(name + '((?: \\[[^\\]]*\\])*)')); return m ? [...m[1].matchAll(/\[([^\]]*)\]/g)].map(x => x[1]) : []; };
    r.inputs = part('inputs'); r.outputs = part('outputs');
    for (const p of part('parameters')) { const i = p.lastIndexOf('='); r.params[p.slice(0, i)] = +p.slice(i + 1); }
    for (const p of part('options')) { const i = p.lastIndexOf('='); r.options[p.slice(0, i)] = +p.slice(i + 1); }
  }
  for (const m of s.matchAll(/^rig: your object has no (\w+) called "([^"]*)"$/gm)) r.complaints.push(`your object has no ${m[1]} called "${m[2]}"`);
  const n = s.match(/^rig: (\d+) frames, peak ([\d.]+), subnormal samples (\d+), broken samples (\d+)$/m);
  if (n) { r.frames = +n[1]; r.peak = +n[2]; r.subnormal = +n[3]; r.broken = +n[4]; }
  for (const m of s.matchAll(/^rig: outlet \[([^\]]*)\] peak ([\d.]+) rms ([\d.]+)$/gm)) r.outlets[m[1]] = { peak: +m[2], rms: +m[3] };
  const al = s.match(/^rig: alike (-?[\d.]+)$/m);
  if (al) r.alike = +al[1];
  return r;
}

/** the screens the rig drew: [{ k, px: [[0..15] x 128] x 64 rows, top first }] */
export function parseFrames(stdout) {
  const out = [];
  const lines = String(stdout || '').split('\n');
  for (let i = 0; i < lines.length; i++) {
    const m = lines[i].match(/^FB (\d+)$/);
    if (!m) continue;
    const rows = [];
    for (let y = 0; y < 64 && i + 1 + y < lines.length; y++) rows.push([...lines[i + 1 + y]].map(ch => parseInt(ch, 16) || 0));
    out.push({ k: +m[1], rows });
    i += 64;
  }
  return out;
}
/** how many pixels are lit (above `level`), in a rectangle (x0..x1, y0..y1 from the bottom) */
export function lit(frame, { level = 0, x0 = 0, x1 = 127, y0 = 0, y1 = 63 } = {}) {
  let n = 0;
  if (!frame) return 0;
  for (let y = y0; y <= y1; y++) { const row = frame.rows[63 - y]; if (!row) continue; for (let x = x0; x <= x1; x++) if (row[x] > level) n++; }
  return n;
}
/** the highest lit row (0 = bottom), or -1 */
export function topLit(frame, x0 = 0, x1 = 127, level = 0) {
  if (!frame) return -1;
  for (let y = 63; y >= 0; y--) { const row = frame.rows[63 - y]; for (let x = x0; x <= x1; x++) if (row && row[x] > level) return y; }
  return -1;
}

// ------------------------------------------------------------------ the Lua side

/** the C++ classes as a Lua table: the harness uses it to know each object's ports */
export function luaClasses(classes) {
  const s = v => JSON.stringify(String(v));
  return 'return {\n' + classes.filter(c => c.base === 'Object' || c.base === 'Graphic').map(c =>
    `  [${s(c.name)}] = { base = ${s(c.base)}, inputs = { ${c.inputs.map(s).join(', ')} }, outputs = { ${c.outputs.map(s).join(', ')} }, params = { ${c.params.map(p => `{ ${s(p[0])}, ${p[1]} }`).join(', ')} }, options = { ${c.options.map(p => `{ ${s(p[0])}, ${p[1]} }`).join(', ')} }, args = ${c.ctorArgs ? 'true' : 'false'}, follows = ${c.follows ? s(c.follows) : 'nil'} },`).join('\n') + '\n}\n';
}

/** a long-bracket Lua string that can hold any text */
export function luaString(text) {
  let eq = '';
  while (String(text).includes(']' + eq + ']')) eq += '=';
  return `[${eq}[\n${text}]${eq}]`;
}

/**
 * The harness prints lines:
 *   UNIT <title> <mnemonic> <channels>      OBJECT <name> <class>      CONNECT <a> <port> <b> <port>
 *   TIE <obj> <param> <obj> <param>          BRANCH <name> <obj>.<inlet>
 *   CONTROL <id> <type> <json-ish fields>    VIEW <expanded|collapsed> <ids...>     ERROR <file>:<line>: <message>
 *   TOC <json>
 */
export function parseUnitReport(stdout) {
  const units = [];
  let u = null;
  const errors = [], toc = [], results = {};
  for (const line of String(stdout || '').split('\n')) {
    const [kind, ...rest] = line.split('\t');
    if (kind === 'UNIT') { u = { file: rest[0], title: rest[1], mnemonic: rest[2], channels: +rest[3], objects: {}, connections: [], ties: [], branches: {}, controls: {}, views: {}, errors: [], modes: {}, menu: {}, menuOrder: [], version: 1 }; units.push(u); }
    else if (kind === 'RESULT') results[rest[0]] = rest.slice(1).join('\t');
    else if (kind === 'ERROR') { errors.push(rest.join('\t')); if (u) u.errors.push(rest.join('\t')); }
    else if (kind === 'TOC') toc.push({ title: rest[0], moduleName: rest[1], category: rest[2] });
    else if (kind === 'TOCNAME') toc.name = rest[0], toc.title = rest[1];
    else if (!u) continue;
    else if (kind === 'OBJECT') u.objects[rest[0]] = rest[1];
    else if (kind === 'CONNECT') u.connections.push(rest.slice(0, 4));
    else if (kind === 'TIE') u.ties.push(rest.slice(0, 4));
    else if (kind === 'BRANCH') u.branches[rest[0]] = rest[1];
    else if (kind === 'CONTROL') { try { u.controls[rest[0]] = Object.assign({ type: rest[1] }, JSON.parse(rest[2] || '{}')); } catch (e) { u.controls[rest[0]] = { type: rest[1] }; } }
    else if (kind === 'VIEW') u.views[rest[0]] = rest.slice(1).filter(Boolean);
    else if (kind === 'MODE') u.modes[rest[0]] = rest[1];
    else if (kind === 'VERSION') u.version = +rest[0];
    else if (kind === 'MENU') { try { u.menu[rest[0]] = Object.assign({ type: rest[1] }, JSON.parse(rest[2] || '{}')); } catch (e) { u.menu[rest[0]] = { type: rest[1] }; } }
    else if (kind === 'MENUORDER') u.menuOrder = rest.filter(Boolean);
  }
  return { units, errors, toc, results };
}
/** does unit u connect a.port to b.port */
export const connects = (u, a, ap, b, bp) => !!u && u.connections.some(c => c[0] === a && c[1] === ap && c[2] === b && c[3] === bp);

// ------------------------------------------------------------------ the package checker (after a build for the module)

const ALLOWED = [/^_ZN2od/, /^_ZNK2od/, /^_ZT[IVS]N2od/, /^_ZT[IV]N10__cxxabiv1/, /^__cxa_/, /^__gxx_personality_v0$/, /^__aeabi_/, /^__getreent$/, /^__assert_func$/,
  /^_Zn[wa]j$/, /^_Zd[la]Pv$/, /^_ZdlPvj$/, /^_ZNSs/, /^_ZNKSs/, /^_ZSt/, /^lua_/, /^luaL_/, /^globalConfig$/,
  /^(memcpy|memset|memmove|memcmp|strlen|strcmp|strncmp|strstr|fprintf|printf|puts|abort)$/, /^(expf|logf|powf|sqrtf|sqrt|fabsf)$/];
const REFUSED = /^(sin|cos|tan|asin|acos|atan|atan2|sinh|cosh|tanh)(f|l)?$/;

/** `nm -u` of the package's library -> { refused: [], unknown: [], ok: [] } */
export function checkImports(nmText) {
  const r = { refused: [], unknown: [], ok: [] };
  for (const l of String(nmText || '').split('\n')) {
    const m = l.trim().match(/^(?:U\s+)?(\S+)$/);
    if (!m || /:$/.test(m[1])) continue;
    const s = m[1];
    if (REFUSED.test(s)) r.refused.push(s);
    else if (ALLOWED.some(a => a.test(s))) r.ok.push(s);
    else r.unknown.push(s);
  }
  return r;
}

/** objdump -d text -> { name: { bytes, calls: [] } } per function */
export function framesOf(asmText) {
  const fns = {};
  let cur = null;
  for (const line of String(asmText || '').split('\n')) {
    const h = line.match(/^[0-9a-f]+ <(.+)>:\s*$/);
    if (h) { cur = fns[h[1]] = { bytes: 0, calls: [], insns: [] }; continue; }
    if (!cur) continue;
    const ins = line.match(/^\s*[0-9a-f]+:\s+(?:[0-9a-f]{8}\s+|(?:[0-9a-f]{2} ){4}\s*)?([a-z][\w.]*)\s*(.*)$/);
    if (!ins) continue;
    const [, op, args] = ins;
    cur.insns.push([op, args]);
    if (/^(push|stmdb)$/.test(op) && /sp!?,?\s*\{|^\{/.test(args) || op === 'push') cur.bytes += 4 * regCount(args);
    else if (op === 'vpush') cur.bytes += 8 * regCount(args);
    else if (/^sub/.test(op)) { const k = args.match(/^sp,\s*sp,\s*#(\d+)/); if (k) cur.bytes += +k[1]; }
    const c = args.match(/<([^>+]+)(?:\+0x[0-9a-f]+)?>/);
    if (/^(bl|blx|b)$/.test(op) && c && c[1] !== undefined) cur.calls.push(c[1]);
  }
  return fns;
}
function regCount(args) {
  const m = args.match(/\{([^}]*)\}/);
  if (!m) return 0;
  let n = 0;
  for (const part of m[1].split(',')) {
    const r = part.trim().match(/^([a-z]+)(\d+)-[a-z]+(\d+)$/);
    n += r ? (+r[3] - +r[2] + 1) : (part.trim() ? 1 : 0);
  }
  return n;
}
/** the deepest stack use under each process(): [{ fn, bytes }] */
export function stackOf(asmText) {
  const fns = framesOf(asmText);
  const deep = (name, seen = new Set()) => {
    const f = fns[name];
    if (!f || seen.has(name)) return 0;
    seen.add(name);
    return f.bytes + Math.max(0, ...f.calls.map(c => deep(c, new Set(seen))));
  };
  return Object.keys(fns).filter(n => /::process\(\)/.test(n)).map(fn => ({ fn, bytes: deep(fn) }));
}
/** NEON loads and stores that promise an alignment (they trap on the module): [lines] */
export function neonAlign(asmText) {
  return String(asmText || '').split('\n').filter(l => /\bv(ld|st)\d\.\d+\s.*\[[^\]]*:(64|128|256)\]/.test(l)).map(l => l.trim());
}

/**
 * A rough cost of the instructions in a process() on the Cortex-A8, per pass through its
 * busiest loop. Cycles are this module's estimate (ER301/bench has the real model): integer and
 * NEON about 1, VFP (scalar float, outside RunFast) about 20 with the slowness measured on real
 * modules, divide and square root more, moving a NEON value to an ARM register about 20.
 */
export function costOf(insns) {
  const cls = { int: 0, vfp: 0, neon: 0, slow: 0, load: 0, xfer: 0, branch: 0 };
  let cycles = 0;
  for (const [op, args] of insns) {
    const neonVec = /\b[qd]\d+\b/.test(args) && /\.(f32|i32|32|u32|s32)\b/.test(op) && !/\bs\d+\b/.test(args);
    if (/^v(div|sqrt)/.test(op)) { cls.slow++; cycles += 30; }
    else if (/^vmov/.test(op) && /\br\d+\b/.test(args)) { cls.xfer++; cycles += 20; }
    else if (/^v(ld|st)/.test(op) || /^(vldr|vstr|vldm|vstm)/.test(op)) { cls.load++; cycles += 1; }
    else if (/^v/.test(op) && neonVec) { cls.neon++; cycles += 1; }
    else if (/^v/.test(op)) { cls.vfp++; cycles += 20; }
    else if (/^(b|bl|bx|blx|b\w\w)$/.test(op) || /^b(eq|ne|gt|lt|ge|le|hi|ls|cc|cs|mi|pl)$/.test(op)) { cls.branch++; cycles += 1; }
    else if (/^(ldr|str|ldm|stm|push|pop)/.test(op)) { cls.load++; cycles += 1; }
    else { cls.int++; cycles += 1; }
  }
  return { ...cls, cycles };
}
/** the busiest loop of a function: the instructions between a backward branch and its target */
export function loopOf(fn) {
  if (!fn) return [];
  const ins = fn.insnsAt || [];
  let best = [];
  for (let i = 0; i < ins.length; i++) {
    const [addr, op, args] = ins[i];
    const t = args.match(/^([0-9a-f]+)\s*</);
    if (!/^b/.test(op) || !t) continue;
    const to = parseInt(t[1], 16);
    if (to >= addr) continue;
    const from = ins.findIndex(x => x[0] === to);
    if (from >= 0 && i - from + 1 > best.length) best = ins.slice(from, i + 1).map(x => [x[1], x[2]]);
  }
  return best;
}
/** objdump text -> per function, instructions with addresses (for loopOf) */
export function functionsOf(asmText) {
  const fns = {};
  let cur = null;
  for (const line of String(asmText || '').split('\n')) {
    const h = line.match(/^[0-9a-f]+ <(.+)>:\s*$/);
    if (h) { cur = fns[h[1]] = { insnsAt: [] }; continue; }
    if (!cur) continue;
    const ins = line.match(/^\s*([0-9a-f]+):\s+(?:[0-9a-f]{8}\s+|(?:[0-9a-f]{2} ){4}\s*)?([a-z][\w.]*)\s*(.*)$/);
    if (ins) cur.insnsAt.push([parseInt(ins[1], 16), ins[2], ins[3]]);
  }
  return fns;
}
/** percent of the ER-301's processor: cycles per sample at 48 kHz on a 1 GHz Cortex-A8 */
export const cpuPercent = cyclesPerSample => 100 * cyclesPerSample * SR / 1e9;
