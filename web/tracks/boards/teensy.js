// A pretend Teensy Audio Library (no DOM, so node can test it). It reads the same C++ the Audio
// Design Tool writes: objects (AudioSynthWaveform wave1;), patch cords
// (AudioConnection patchCord1(wave1, 0, mixer1, 0);) and the calls in setup() and loop()
// (wave1.begin(0.5, 220, WAVEFORM_SAWTOOTH); delay(250);), then plays the patch the way the
// library does: every object in turn fills a block of 128 samples, 44100 times a second / 128.
//
//   readTeensy(code)          -> { ok, objects, cords, steps, vars, error, line }
//   renderTeensy(patch, secs) -> { left, right, mono, sr, notes, events }
//
// It understands a small part of C++: numbers and number variables, + - * / ( ), random(),
// method calls with numbers, delay(ms), AudioMemory(n). Enough for patches; not for everything.

export const SR = 44100;          // the real library runs at 44117.6 Hz; close enough to hear the same thing
export const BLOCK = 128;

const WAVE = { WAVEFORM_SINE: 0, WAVEFORM_SAWTOOTH: 1, WAVEFORM_SQUARE: 2, WAVEFORM_TRIANGLE: 3, WAVEFORM_ARBITRARY: 4,
  WAVEFORM_PULSE: 5, WAVEFORM_SAWTOOTH_REVERSE: 6, WAVEFORM_SAMPLE_HOLD: 7, WAVEFORM_TRIANGLE_VARIABLE: 8 };
const CONSTS = { ...WAVE, AUDIO_INPUT_LINEIN: 0, AUDIO_INPUT_MIC: 1, AUDIO_SAMPLE_RATE_EXACT: 44117.64706, AUDIO_BLOCK_SAMPLES: 128,
  true: 1, false: 0, HIGH: 1, LOW: 0, PI: Math.PI };

// ------------------------------------------------------------------ the objects
// each: kind (for colour), ins, outs, methods { name: [minArgs, maxArgs] }, make() -> state, run(state, ins, outs)
const ctrlMethods = { enable: [0, 0], volume: [1, 1], inputSelect: [1, 1], lineOutLevel: [1, 2], micGain: [1, 1], unmuteHeadphone: [0, 0],
  unmuteLineout: [0, 0], muteHeadphone: [0, 0], muteLineout: [0, 0], lineInLevel: [1, 2] };
const out2 = { kind: 'output', ins: 2, outs: 0, methods: {}, make: () => ({}), run() {} };
const in2 = { kind: 'input', ins: 0, outs: 2, methods: {}, make: () => ({}), run() {} };

let seed = 1;
const rnd = () => { seed = (seed * 1664525 + 1013904223) >>> 0; return seed / 4294967296; };

function wave(s, p) {
  switch (s.type) {
    case 1: return 2 * p - 1;
    case 2: return p < 0.5 ? 1 : -1;
    case 3: return p < 0.25 ? 4 * p : p < 0.75 ? 2 - 4 * p : 4 * p - 4;
    case 5: return p < s.pw ? 1 : -1;
    case 6: return 1 - 2 * p;
    case 7: return s.held;
    case 8: return p < s.pw ? 2 * p / s.pw - 1 : 1 - 2 * (p - s.pw) / (1 - s.pw);
    default: return Math.sin(2 * Math.PI * p);
  }
}

export const OBJECTS = {
  AudioSynthWaveform: { kind: 'synth', ins: 0, outs: 1,
    methods: { begin: [1, 3], frequency: [1, 1], amplitude: [1, 1], offset: [1, 1], pulseWidth: [1, 1], phase: [1, 1] },
    make: () => ({ amp: 0, freq: 0, type: 0, phase: 0, pw: 0.5, off: 0, held: 0 }),
    call(s, m, a) {
      if (m === 'begin') { if (a.length === 1) s.type = a[0]; else { s.amp = a[0]; s.freq = a[1]; s.type = a.length > 2 ? a[2] : s.type; } }
      else if (m === 'frequency') s.freq = a[0]; else if (m === 'amplitude') s.amp = a[0]; else if (m === 'offset') s.off = a[0];
      else if (m === 'pulseWidth') s.pw = Math.min(0.99, Math.max(0.01, a[0])); else if (m === 'phase') s.phase = (a[0] / 360) % 1;
    },
    run(s, ins, outs) {
      const o = outs[0], inc = s.freq / SR;
      for (let i = 0; i < BLOCK; i++) {
        o[i] = s.amp * wave(s, s.phase) + s.off;
        s.phase += inc;
        if (s.phase >= 1) { s.phase -= Math.floor(s.phase); s.held = rnd() * 2 - 1; }
      }
    } },
  AudioSynthWaveformSine: { kind: 'synth', ins: 0, outs: 1, methods: { frequency: [1, 1], amplitude: [1, 1], phase: [1, 1] },
    make: () => ({ amp: 0.5, freq: 0, phase: 0 }),
    call(s, m, a) { if (m === 'frequency') s.freq = a[0]; else if (m === 'amplitude') s.amp = a[0]; else s.phase = (a[0] / 360) % 1; },
    run(s, ins, outs) { for (let i = 0; i < BLOCK; i++) { outs[0][i] = s.amp * Math.sin(2 * Math.PI * s.phase); s.phase = (s.phase + s.freq / SR) % 1; } } },
  AudioSynthWaveformDc: { kind: 'synth', ins: 0, outs: 1, methods: { amplitude: [1, 2] },
    make: () => ({ v: 0, target: 0, step: 0 }),
    call(s, m, a) { if (a.length > 1 && a[1] > 0) { s.target = a[0]; s.step = (a[0] - s.v) / (a[1] / 1000 * SR); } else { s.v = s.target = a[0]; s.step = 0; } },
    run(s, ins, outs) { for (let i = 0; i < BLOCK; i++) { if (s.step && Math.abs(s.target - s.v) > Math.abs(s.step)) s.v += s.step; else { s.v = s.target; s.step = 0; } outs[0][i] = s.v; } } },
  AudioSynthNoiseWhite: { kind: 'synth', ins: 0, outs: 1, methods: { amplitude: [1, 1] }, make: () => ({ amp: 0 }),
    call(s, m, a) { s.amp = a[0]; }, run(s, ins, outs) { for (let i = 0; i < BLOCK; i++) outs[0][i] = s.amp * (rnd() * 2 - 1); } },
  AudioSynthNoisePink: { kind: 'synth', ins: 0, outs: 1, methods: { amplitude: [1, 1] }, make: () => ({ amp: 0, b: [0, 0, 0] }),
    call(s, m, a) { s.amp = a[0]; },
    run(s, ins, outs) { for (let i = 0; i < BLOCK; i++) { const w = rnd() * 2 - 1; s.b[0] = 0.997 * s.b[0] + 0.029 * w; s.b[1] = 0.985 * s.b[1] + 0.032 * w; s.b[2] = 0.95 * s.b[2] + 0.048 * w; outs[0][i] = s.amp * (s.b[0] + s.b[1] + s.b[2] + 0.02 * w) * 3; } } },
  AudioSynthSimpleDrum: { kind: 'synth', ins: 0, outs: 1, methods: { frequency: [1, 1], length: [1, 1], secondMix: [1, 1], pitchMod: [1, 1], noteOn: [0, 0] },
    make: () => ({ freq: 60, len: 200, mix: 0, mod: 0.5, t: 1e9, phase: 0, phase2: 0 }),
    call(s, m, a) { if (m === 'frequency') s.freq = a[0]; else if (m === 'length') s.len = a[0]; else if (m === 'secondMix') s.mix = a[0]; else if (m === 'pitchMod') s.mod = a[0]; else { s.t = 0; s.phase = s.phase2 = 0; } },
    run(s, ins, outs) {
      const n = s.len / 1000 * SR;
      for (let i = 0; i < BLOCK; i++) {
        if (s.t >= n) { outs[0][i] = 0; continue; }
        const e = 1 - s.t / n, f = s.freq * (1 + (s.mod - 0.5) * 2 * e);
        s.phase = (s.phase + f / SR) % 1; s.phase2 = (s.phase2 + f * 1.5 / SR) % 1;
        outs[0][i] = e * e * ((1 - s.mix) * Math.sin(2 * Math.PI * s.phase) + s.mix * Math.sin(2 * Math.PI * s.phase2));
        s.t++;
      }
    } },
  AudioMixer4: { kind: 'mixer', ins: 4, outs: 1, methods: { gain: [2, 2] }, make: () => ({ g: [1, 1, 1, 1] }),
    call(s, m, a) { if (a[0] >= 0 && a[0] < 4) s.g[a[0] | 0] = a[1]; else throw new Error('a mixer has channels 0 to 3'); },
    run(s, ins, outs) { for (let i = 0; i < BLOCK; i++) outs[0][i] = ins[0][i] * s.g[0] + ins[1][i] * s.g[1] + ins[2][i] * s.g[2] + ins[3][i] * s.g[3]; } },
  AudioAmplifier: { kind: 'effect', ins: 1, outs: 1, methods: { gain: [1, 1] }, make: () => ({ g: 1 }),
    call(s, m, a) { s.g = a[0]; }, run(s, ins, outs) { for (let i = 0; i < BLOCK; i++) outs[0][i] = ins[0][i] * s.g; } },
  AudioEffectMultiply: { kind: 'effect', ins: 2, outs: 1, methods: {}, make: () => ({}),
    run(s, ins, outs) { for (let i = 0; i < BLOCK; i++) outs[0][i] = ins[0][i] * ins[1][i]; } },
  AudioEffectEnvelope: { kind: 'effect', ins: 1, outs: 1,
    methods: { delay: [1, 1], attack: [1, 1], hold: [1, 1], decay: [1, 1], sustain: [1, 1], release: [1, 1], noteOn: [0, 0], noteOff: [0, 0] },
    make: () => ({ dl: 0, a: 10.5, h: 2.5, d: 35, s: 0.5, r: 300, stage: 0, t: 0, x: 0, from: 0 }),
    call(s, m, a) {
      if (m === 'noteOn') { s.stage = 1; s.t = 0; s.from = s.x; }
      else if (m === 'noteOff') { if (s.stage) { s.stage = 5; s.t = 0; s.from = s.x; } }
      else if (m === 'sustain') s.s = Math.min(1, Math.max(0, a[0]));
      else s[{ delay: 'dl', attack: 'a', hold: 'h', decay: 'd', release: 'r' }[m]] = Math.max(0, a[0]);
    },
    run(s, ins, outs) {
      for (let i = 0; i < BLOCK; i++) {
        const ms = s.t / SR * 1000;
        if (s.stage === 1) { if (ms >= s.dl) { s.stage = 2; s.t = 0; continue; } s.x = s.from * (1 - ms / Math.max(s.dl, 0.01)); }
        else if (s.stage === 2) { s.x = s.a > 0 ? Math.min(1, ms / s.a) : 1; if (ms >= s.a) { s.stage = 3; s.t = 0; } }
        else if (s.stage === 3) { s.x = 1; if (ms >= s.h) { s.stage = 4; s.t = 0; } }
        else if (s.stage === 4) { s.x = s.d > 0 ? 1 + (s.s - 1) * Math.min(1, ms / s.d) : s.s; }
        else if (s.stage === 5) { s.x = s.r > 0 ? s.from * Math.max(0, 1 - ms / s.r) : 0; if (ms >= s.r) { s.stage = 0; s.x = 0; } }
        else s.x = 0;
        s.t++;
        outs[0][i] = ins[0][i] * s.x;
      }
    } },
  AudioFilterStateVariable: { kind: 'filter', ins: 2, outs: 3, methods: { frequency: [1, 1], resonance: [1, 1], octaveControl: [1, 1] },
    make: () => ({ f: 1000, q: 0.707, oct: 1, low: 0, band: 0 }),
    call(s, m, a) { if (m === 'frequency') s.f = Math.max(20, Math.min(SR / 2.5, a[0])); else if (m === 'resonance') s.q = Math.max(0.7, Math.min(5, a[0])); else s.oct = Math.max(0, Math.min(7, a[0])); },
    run(s, ins, outs) {
      const damp = 1 / s.q;
      for (let i = 0; i < BLOCK; i++) {
        const fc = Math.min(SR / 6, s.f * Math.pow(2, ins[1][i] * s.oct));
        const f = 2 * Math.sin(Math.PI * fc / (SR * 2));
        let hi = 0;
        for (let k = 0; k < 2; k++) {        // twice per sample, as the library does, to stay steady
          s.low += f * s.band; hi = ins[0][i] - s.low - damp * s.band; s.band += f * hi;
        }
        outs[0][i] = s.low; outs[1][i] = s.band; outs[2][i] = hi;
      }
    } },
  AudioEffectDelay: { kind: 'effect', ins: 1, outs: 8, methods: { delay: [2, 2], disable: [1, 1] },
    make: () => ({ buf: new Float32Array(SR * 3), at: 0, taps: [-1, -1, -1, -1, -1, -1, -1, -1] }),
    call(s, m, a) {
      const ch = a[0] | 0; if (ch < 0 || ch > 7) throw new Error('a delay has outputs 0 to 7');
      s.taps[ch] = m === 'disable' ? -1 : Math.round(Math.max(0, Math.min(2900, a[1])) / 1000 * SR);
    },
    run(s, ins, outs) {
      const n = s.buf.length;
      for (let i = 0; i < BLOCK; i++) {
        s.buf[s.at] = ins[0][i];
        for (let c = 0; c < 8; c++) outs[c][i] = s.taps[c] < 0 ? 0 : s.buf[(s.at - s.taps[c] + n) % n];
        s.at = (s.at + 1) % n;
      }
    } },
  AudioEffectBitcrusher: { kind: 'effect', ins: 1, outs: 1, methods: { bits: [1, 1], sampleRate: [1, 1] }, make: () => ({ bits: 16, rate: SR, hold: 0, acc: 0 }),
    call(s, m, a) { if (m === 'bits') s.bits = Math.max(1, Math.min(16, a[0] | 0)); else s.rate = Math.max(1, Math.min(SR, a[0])); },
    run(s, ins, outs) {
      const q = Math.pow(2, s.bits - 1);
      for (let i = 0; i < BLOCK; i++) {
        s.acc += s.rate / SR;
        if (s.acc >= 1) { s.acc -= Math.floor(s.acc); s.hold = Math.round(ins[0][i] * q) / q; }
        outs[0][i] = s.hold;
      }
    } },
  AudioEffectWaveshaper: { kind: 'effect', ins: 1, outs: 1, methods: {}, make: () => ({}), run(s, ins, outs) { for (let i = 0; i < BLOCK; i++) outs[0][i] = Math.tanh(ins[0][i] * 2); } },
  AudioOutputI2S: out2, AudioOutputUSB: out2, AudioOutputMQS: out2, AudioOutputPT8211: out2,
  AudioOutputAnalog: { ...out2, ins: 1 },
  AudioInputI2S: in2, AudioInputUSB: in2,
  AudioControlSGTL5000: { kind: 'control', ins: 0, outs: 0, methods: ctrlMethods, make: () => ({ on: false, vol: null }),
    call(s, m, a) { if (m === 'enable') s.on = true; if (m === 'volume') s.vol = Math.max(0, Math.min(1, a[0])); } },
};

// ------------------------------------------------------------------ reading the C++

function blank(code) {         // comments become spaces, so positions and lines stay put
  return code.replace(/\/\*[\s\S]*?\*\//g, m => m.replace(/[^\n]/g, ' ')).replace(/\/\/[^\n]*/g, m => ' '.repeat(m.length));
}
const lineAt = (code, i) => code.slice(0, i).split('\n').length;
class ReadError extends Error { constructor(msg, line) { super(msg); this.line = line; } }

/** a number expression: numbers, names of number variables and constants, + - * / % ( ), random(), min(), max() */
export function evalExpr(src, vars = {}, line) {
  const toks = String(src).match(/\d+\.?\d*(?:e[+-]?\d+)?f?|\.\d+f?|[A-Za-z_]\w*|\S/gi) || [];
  let i = 0;
  const peek = () => toks[i], take = () => toks[i++];
  const fail = m => { throw new ReadError(m, line); };
  function prim() {
    const t = take();
    if (t === undefined) fail('a number is missing');
    if (t === '(') { const v = sum(); if (take() !== ')') fail('a ( isn\'t closed'); return v; }
    if (t === '-') return -prim();
    if (t === '+') return prim();
    if (/^(\d|\.\d)/.test(t)) return parseFloat(t);
    if (/^(?:float|int|double|long)$/.test(t) && peek() === ')') fail('casts like (float) aren\'t needed here');
    if (/^[A-Za-z_]/.test(t)) {
      if (peek() === '(') {
        take(); const args = [];
        if (peek() !== ')') { args.push(sum()); while (peek() === ',') { take(); args.push(sum()); } }
        if (take() !== ')') fail('a ( isn\'t closed');
        if (t === 'random') return args.length > 1 ? Math.floor(args[0] + rnd() * (args[1] - args[0])) : Math.floor(rnd() * args[0]);
        if (t === 'min') return Math.min(...args);
        if (t === 'max') return Math.max(...args);
        if (t === 'pow') return Math.pow(args[0], args[1]);
        fail(`I can't work out ${t}( ) here`);
      }
      if (t in vars) return vars[t];
      if (t in CONSTS) return CONSTS[t];
      fail(`I don't know "${t}": a number variable has to be made at the top first (float ${t} = 220;)`);
    }
    fail(`I didn't expect "${t}" here`);
  }
  function prod() { let v = prim(); while (['*', '/', '%'].includes(peek())) { const o = take(), w = prim(); v = o === '*' ? v * w : o === '/' ? v / w : v % w; } return v; }
  function sum() { let v = prod(); while (['+', '-'].includes(peek())) { const o = take(), w = prod(); v = o === '+' ? v + w : v - w; } return v; }
  const v = sum();
  if (i < toks.length) fail(`I didn't expect "${toks[i]}" here`);
  return v;
}

/** split "a, b(c, d), e" at the top-level commas */
function splitArgs(s) {
  const out = []; let depth = 0, cur = '';
  for (const ch of s) {
    if (ch === '(') depth++; if (ch === ')') depth--;
    if (ch === ',' && depth === 0) { out.push(cur); cur = ''; } else cur += ch;
  }
  if (cur.trim()) out.push(cur);
  return out.map(x => x.trim());
}

/** statements in a stretch of code, with their lines: [{ text, line }] */
function statements(code, from, to) {
  const out = []; let start = from;
  for (let i = from; i < to; i++) {
    if (code[i] === ';') { const text = code.slice(start, i).trim(); if (text) out.push({ text, line: lineAt(code, start + (code.slice(start, i).length - code.slice(start, i).trimStart().length)) }); start = i + 1; }
  }
  const rest = code.slice(start, to).trim();
  if (rest) out.push({ text: rest, line: lineAt(code, start + code.slice(start, to).search(/\S/)), unfinished: true });
  return out;
}

export function readTeensy(source) {
  try { return readOrThrow(source); }
  catch (e) { return { ok: false, error: e.message, line: e.line }; }
}

function readOrThrow(source) {
  const code = blank(source);
  const objects = [], cords = [], vars = {}, fns = {};
  const byName = {};
  // the functions: void setup() { ... } and void loop() { ... }
  const top = [];
  let last = 0;
  const fnRe = /\bvoid\s+(\w+)\s*\(\s*(?:void)?\s*\)\s*\{/g;
  let m;
  while ((m = fnRe.exec(code))) {
    if (m.index < last) continue;
    let depth = 1, i = m.index + m[0].length;
    while (i < code.length && depth) { if (code[i] === '{') depth++; else if (code[i] === '}') depth--; i++; }
    if (depth) throw new ReadError(`the { of ${m[1]}() is never closed`, lineAt(code, m.index));
    top.push([last, m.index]);
    fns[m[1]] = { from: m.index + m[0].length, to: i - 1, line: lineAt(code, m.index) };
    last = i; fnRe.lastIndex = i;
  }
  top.push([last, code.length]);
  // the top: #includes, objects, cords, number variables
  for (const [a, b] of top) {
    const chunk = code.slice(a, b).replace(/^\s*#.*$/gm, l => ' '.repeat(l.length));
    for (const st of statements(code.slice(0, a) + chunk, a, b)) {
      if (st.unfinished) throw new ReadError('this line needs a ; at the end', st.line);
      const t = st.text.replace(/\s+/g, ' ');
      let x;
      if ((x = t.match(/^AudioConnection (\w+) ?\((.*)\)$/))) {
        const args = splitArgs(x[2]);
        if (args.length !== 2 && args.length !== 4) throw new ReadError('a patch cord is (from, to) or (from, outputNumber, to, inputNumber)', st.line);
        const [from, fromPort, to, toPort] = args.length === 2 ? [args[0], 0, args[1], 0] : [args[0], evalExpr(args[1], vars, st.line), args[2], evalExpr(args[3], vars, st.line)];
        for (const n of [from, to]) if (!byName[n]) throw new ReadError(`the cord ${x[1]} goes to "${n}", but there's no object with that name (above it)`, st.line);
        const A = OBJECTS[byName[from].type], B = OBJECTS[byName[to].type];
        if (fromPort < 0 || fromPort >= A.outs) throw new ReadError(`${from} (${byName[from].type}) has ${A.outs ? 'outputs 0 to ' + (A.outs - 1) : 'no outputs'}`, st.line);
        if (toPort < 0 || toPort >= B.ins) throw new ReadError(`${to} (${byName[to].type}) has ${B.ins ? 'inputs 0 to ' + (B.ins - 1) : 'no inputs'}`, st.line);
        cords.push({ name: x[1], from, fromPort, to, toPort, line: st.line });
      } else if ((x = t.match(/^(Audio\w+) (\w+)(?: ?\((.*)\))?$/))) {
        if (!OBJECTS[x[1]]) throw new ReadError(`the pretend Teensy doesn't have ${x[1]}. It has: ${Object.keys(OBJECTS).join(', ')}`, st.line);
        if (byName[x[2]] || x[2] in vars) throw new ReadError(`"${x[2]}" is used twice`, st.line);
        const o = { name: x[2], type: x[1], line: st.line, kind: OBJECTS[x[1]].kind };
        objects.push(o); byName[o.name] = o;
      } else if ((x = t.match(/^(?:const )?(?:float|int|double|long|unsigned|unsigned int|unsigned long|byte|uint8_t|int16_t) (\w+) ?= ?(.+)$/))) {
        vars[x[1]] = evalExpr(x[2], vars, st.line);
      } else if ((x = t.match(/^(?:const )?(?:float|int|double|long|unsigned|byte) (\w+)$/))) {
        vars[x[1]] = 0;
      } else throw new ReadError(`I can read Audio objects, AudioConnection cords and number variables up here, but not "${t.slice(0, 40)}"`, st.line);
    }
  }
  if (!fns.setup) throw new ReadError('there\'s no void setup() { }', 1);
  const steps = { setup: body(code, fns.setup, byName, vars), loop: fns.loop ? body(code, fns.loop, byName, vars) : [] };
  // two cords into one input: the library only listens to one
  const seen = {}, notes = [];
  for (const c of cords) { const k = c.to + ':' + c.toPort; if (seen[k]) notes.push(`line ${c.line}: two cords go into ${c.to}'s input ${c.toPort}; the Teensy only listens to one (use an AudioMixer4 to join them)`); seen[k] = 1; }
  return { ok: true, objects, cords, steps, vars, notes, code: source };
}

function body(code, fn, byName, vars) {
  const out = [];
  for (const st of statements(code, fn.from, fn.to)) {
    if (st.unfinished) throw new ReadError('this line needs a ; at the end', st.line);
    const t = st.text.replace(/\s+/g, ' ');
    let x;
    if ((x = t.match(/^AudioMemory ?\((.*)\)$/))) out.push({ op: 'memory', n: evalExpr(x[1], vars, st.line), line: st.line });
    else if ((x = t.match(/^delay ?\((.*)\)$/))) out.push({ op: 'delay', expr: x[1], line: st.line });
    else if ((x = t.match(/^Serial\.(\w+) ?\((.*)\)$/))) out.push({ op: 'serial', method: x[1], args: x[2], line: st.line });
    else if ((x = t.match(/^(\w+)\.(\w+) ?\((.*)\)$/))) {
      const o = byName[x[1]];
      if (!o) throw new ReadError(`there's no object called "${x[1]}"`, st.line);
      const def = OBJECTS[o.type], arity = def.methods[x[2]];
      if (!arity) throw new ReadError(`${x[1]} is an ${o.type}: it doesn't have .${x[2]}( ). It has ${Object.keys(def.methods).map(k => '.' + k + '( )').join(' ') || 'nothing to call'}`, st.line);
      const args = splitArgs(x[3]);
      if (args.length < arity[0] || args.length > arity[1]) throw new ReadError(`.${x[2]}( ) wants ${arity[0] === arity[1] ? arity[0] : arity[0] + ' to ' + arity[1]} number${arity[1] === 1 ? '' : 's'}`, st.line);
      out.push({ op: 'call', obj: x[1], method: x[2], args, line: st.line });
    } else if ((x = t.match(/^(\w+) ?([+\-*/]?=) ?(.+)$/)) && x[1] in vars) out.push({ op: 'set', name: x[1], how: x[2], expr: x[3], line: st.line });
    else throw new ReadError(`the pretend Teensy can run object calls (wave1.frequency(440);), delay(ms); and number sums here, but not "${t.slice(0, 40)}"`, st.line);
  }
  return out;
}

// ------------------------------------------------------------------ playing the patch

/** order the objects so each one runs after what feeds it (cords in a loop keep the order you wrote) */
function order(patch) {
  const names = patch.objects.map(o => o.name), feeds = {};
  for (const n of names) feeds[n] = new Set();
  for (const c of patch.cords) feeds[c.to].add(c.from);
  const out = [], done = new Set();
  let progress = true;
  while (out.length < names.length && progress) {
    progress = false;
    for (const n of names) if (!done.has(n) && [...feeds[n]].every(f => done.has(f) || f === n)) { out.push(n); done.add(n); progress = true; }
    if (!progress) { const n = names.find(x => !done.has(x)); out.push(n); done.add(n); progress = true; }
  }
  return out;
}

/** how far along each object is from the sources (for drawing columns) */
export function depths(patch) {
  const d = {};
  for (const o of patch.objects) d[o.name] = 0;
  for (let k = 0; k < patch.objects.length; k++) for (const c of patch.cords) if (c.from !== c.to) d[c.to] = Math.max(d[c.to], Math.min(d[c.from] + 1, 12));
  return d;
}

export function renderTeensy(patch, seconds = 3) {
  seed = 1;
  const vars = { ...patch.vars };
  const state = {}, bufs = {}, zero = new Float32Array(BLOCK);
  for (const o of patch.objects) {
    const def = OBJECTS[o.type];
    state[o.name] = def.make();
    bufs[o.name] = Array.from({ length: def.outs }, () => new Float32Array(BLOCK));
  }
  const inputs = {};
  for (const o of patch.objects) inputs[o.name] = Array.from({ length: OBJECTS[o.type].ins }, () => zero);
  for (const c of patch.cords) inputs[c.to][c.toPort] = bufs[c.from][c.fromPort];
  // the timeline: setup at 0, then loop() again and again, moved on by delay()
  const events = [], printed = [];
  let t = 0, memory = 0, guard = 0;
  const exec = st => {
    if (st.op === 'delay') { t += Math.max(0, evalExpr(st.expr, vars, st.line)) / 1000; return; }
    if (st.op === 'memory') { memory = st.n; return; }
    if (st.op === 'set') { const v = evalExpr(st.expr, vars, st.line); vars[st.name] = st.how === '=' ? v : st.how === '+=' ? vars[st.name] + v : st.how === '-=' ? vars[st.name] - v : st.how === '*=' ? vars[st.name] * v : vars[st.name] / v; return; }
    if (st.op === 'serial') { if (/^print/.test(st.method) && events.length < 2000) printed.push({ t, text: st.args }); return; }
    events.push({ t, obj: st.obj, method: st.method, args: st.args.map(a => evalExpr(a, vars, st.line)), line: st.line });
  };
  patch.steps.setup.forEach(exec);
  const loopHasDelay = patch.steps.loop.some(s => s.op === 'delay');
  if (patch.steps.loop.length) {
    do { patch.steps.loop.forEach(exec); } while (loopHasDelay && t < seconds && ++guard < 5000 && events.length < 20000);
  }
  // play it
  const frames = Math.floor(seconds * SR / BLOCK) * BLOCK;
  const left = new Float32Array(frames), right = new Float32Array(frames);
  const run = order(patch);
  const outs = patch.objects.filter(o => OBJECTS[o.type].kind === 'output');
  const sgtl = patch.objects.find(o => o.type === 'AudioControlSGTL5000');
  let e = 0;
  const notes = [...patch.notes];
  if (!memory) notes.push('There\'s no AudioMemory( ) in setup: the library has no blocks to fill, so a real Teensy stays silent. AudioMemory(20) is plenty here.');
  if (!outs.length) notes.push('There\'s no output object (AudioOutputI2S for the audio shield): nothing reaches your ears.');
  for (let b = 0; b * BLOCK < frames; b++) {
    const now = b * BLOCK / SR;
    while (e < events.length && events[e].t <= now) { const ev = events[e++]; OBJECTS[byType(patch, ev.obj)].call(state[ev.obj], ev.method, ev.args); }
    for (const n of run) { const o = patch.objects.find(x => x.name === n); const def = OBJECTS[o.type]; if (def.run) def.run(state[n], inputs[n], bufs[n]); }
    if (!memory) continue;
    let gain = 1;
    if (sgtl) { const s = state[sgtl.name]; gain = s.on ? (s.vol == null ? 0.5 : s.vol) * 1.6 : 0; }
    for (const o of outs) {
      const [L, R] = [inputs[o.name][0], inputs[o.name][1] || inputs[o.name][0]];
      for (let i = 0; i < BLOCK; i++) { left[b * BLOCK + i] += L[i] * gain; right[b * BLOCK + i] += R[i] * gain; }
    }
  }
  if (sgtl && !state[sgtl.name].on) notes.push(`${sgtl.name}.enable( ) is never called: the audio shield's chip stays asleep, so you'd hear nothing.`);
  const mono = new Float32Array(frames);
  for (let i = 0; i < frames; i++) mono[i] = Math.max(-1, Math.min(1, (left[i] + right[i]) / 2));
  return { left, right, mono, sr: SR, events, notes, memory, printed };
}
const byType = (patch, name) => patch.objects.find(o => o.name === name).type;

/** the patch as text, the way Sleepcousonique writes it: "wave1 -> filter1", "filter1.0 -> mixer1.2" */
export function asCords(patch) {
  return patch.cords.map(c => `${c.from}${c.fromPort ? '.' + c.fromPort : ''} -> ${c.to}${c.toPort ? '.' + c.toPort : ''}`);
}
