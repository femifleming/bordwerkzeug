// fork: the pure logic behind the benches (no DOM, so node can test it).
//
//   runJS(code, api, names)      run the learner's JavaScript with some words ready; give back the names it defined
//   crc32, symbolsOf, qpsk...    Mutable's audio bootloader, in small: bytes -> packets with a CRC -> a sound
//   render(fns, scenario)        the audio-callback sim: call process() every 32 samples, like FillBuffer
//   parseSections(text)          arm-none-eabi-size -A -> flash, RAM, and each function's size
//   mothImage(), bootMoth(img)   a made-up closed OS image (big-endian, additive checksum) to patch
//   runWingie(p, script)         the Wingie2's two tasks: control(ui) and audio(...) on a pretend panel

// ------------------------------------------------------------------ running learner code

/** a loop that never ends would freeze the app: count loop turns and stop after `limit` */
export function guard(code, name = '__ww', limit = 3e7) {
  const stop = ` if (++${name} > ${limit}) throw new Error('a loop went round and round and never ended: is something counting the wrong way, or never changing?');`;
  let out = '', i = 0;
  const n = code.length;
  while (i < n) {
    const c = code[i], d = code[i + 1];
    if (c === '/' && d === '/') { const j = code.indexOf('\n', i); const e = j < 0 ? n : j; out += code.slice(i, e); i = e; continue; }
    if (c === '/' && d === '*') { const j = code.indexOf('*/', i + 2); const e = j < 0 ? n : j + 2; out += code.slice(i, e); i = e; continue; }
    if (c === '"' || c === "'" || c === '`') {
      let j = i + 1;
      while (j < n && code[j] !== c) { if (code[j] === '\\') j++; j++; }
      out += code.slice(i, j + 1); i = j + 1; continue;
    }
    const m = /^(?:for|while)\s*\(/.exec(code.slice(i, i + 16));
    if (m && !/[\w$.]/.test(code[i - 1] || '')) {
      let j = i + m[0].length, depth = 1;
      while (j < n && depth) { if (code[j] === '(') depth++; else if (code[j] === ')') depth--; j++; }
      let k = j;
      while (k < n && (code[k] === ' ' || code[k] === '\t')) k++;
      if (code[k] === '{') { out += code.slice(i, k + 1) + stop; i = k + 1; continue; }
      out += code.slice(i, j); i = j; continue;
    }
    out += c; i++;
  }
  return out;
}

/** JavaScript's error messages, said more kindly */
export function friendly(e) {
  const m = String(e && e.message || e);
  if (/Can't find variable: (\w+)|(\w+) is not defined/.test(m)) {
    const v = m.match(/variable: (\w+)/)?.[1] || m.match(/(\w+) is not defined/)?.[1];
    return `I don't know "${v}". Is it spelled the same everywhere (capitals count)? Did you make it with let, const or function first?`;
  }
  if (/Unexpected end of script|Unexpected end of input/.test(m)) return 'The code stops in the middle: is a ( { or " missing its partner?';
  if (/Unexpected token|Unexpected identifier|SyntaxError/.test(m)) return 'Something is written in a way JavaScript can\'t read: ' + m;
  if (/is not a function/.test(m)) return m + ': check the spelling, and that you used ( ) only after a function\'s name';
  if (/undefined is not an object|Cannot read propert|null is not an object/.test(m)) return m + ': something here is empty (undefined). A position past the end of a list?';
  return m;
}

/** the line (in the learner's code) an error happened on, if the engine says */
export function errorLine(e) {
  const raw = e && e.line ? e.line : +((String(e && e.stack).match(/<anonymous>:(\d+)/) || [])[1] || 0);
  const l = raw - 3;
  return l > 0 ? l : undefined;
}

/** run code with `api` words in scope; `names` are things the code defines that we want back */
export function runJS(code, api = {}, names = []) {
  const body = '"use strict"; let __ww = 0;\n' + guard(String(code)) + '\n;return {' +
    names.map(n => `get ${n}() { return typeof ${n} === 'undefined' ? undefined : ${n} }`).join(',\n') + '}';
  try {
    const f = new Function(...Object.keys(api), body);
    const got = f(...Object.values(api));
    const fns = {};
    for (const n of names) fns[n] = got[n];
    return { ok: true, fns };
  } catch (e) {
    return { ok: false, error: friendly(e), line: errorLine(e), fns: {} };
  }
}

/** a little deterministic random: the same numbers every run */
export function lcg(seed = 1) {
  let s = seed >>> 0;
  return () => { s = (Math.imul(s, 1664525) + 1013904223) >>> 0; return s; };
}

export const hex2 = b => (b & 255).toString(16).padStart(2, '0');
export const hex8 = n => (n >>> 0).toString(16).padStart(8, '0');

// ------------------------------------------------------------------ the audio bootloader (Mutable's, in small)

let CRC_TABLE = null;
/** CRC-32 (the zlib one: polynomial 0xEDB88320), as stmlib/utils/crc32 computes it */
export function crc32(bytes) {
  if (typeof bytes === 'string') bytes = [...bytes].map(c => c.charCodeAt(0) & 255);
  if (!CRC_TABLE) {
    CRC_TABLE = new Uint32Array(256);
    for (let n = 0; n < 256; n++) { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xEDB88320 ^ (c >>> 1) : c >>> 1; CRC_TABLE[n] = c >>> 0; }
  }
  let c = 0xFFFFFFFF;
  for (const b of bytes) c = CRC_TABLE[(c ^ b) & 255] ^ (c >>> 8);
  return (c ^ 0xFFFFFFFF) >>> 0;
}

/** one byte -> four 2-bit symbols, highest bits first (as the encoder does) */
export const symbolsOf = b => [(b >> 6) & 3, (b >> 4) & 3, (b >> 2) & 3, b & 3];

export const PREAMBLE = [0, 0, 0, 0, 0, 0, 0, 0, 0x99, 0x99, 0x99, 0x99, 0xcc, 0xcc, 0xcc, 0xcc];

/** a packet as it goes down the cable: preamble, 256 data bytes (padded with 0xFF), CRC (high byte first) */
export function packetBytes(data, size = 256) {
  const d = Array.from(data).slice(0, size);
  while (d.length < size) d.push(0xff);
  const c = crc32(d);
  return { data: d, crc: c, wire: [...PREAMBLE, ...d, c >>> 24, (c >>> 16) & 255, (c >>> 8) & 255, c & 255] };
}

export function packetsOf(bytes, size = 256) {
  const out = [];
  for (let i = 0; i < bytes.length; i += size) out.push(packetBytes(Array.from(bytes).slice(i, i + size), size));
  return out;
}

/**
 * QPSK: each 2-bit symbol picks one of four phases of a 6 kHz carrier for one carrier cycle (8 samples at 48 kHz).
 * The even bit rides on the sine, the odd bit on the cosine (Mutable's qpsk/encoder: 12000 bits/s, carrier 6000 Hz).
 */
export function qpsk(bytes, { sr = 48000, carrier = 6000, bitRate = 12000 } = {}) {
  const per = sr / bitRate * 2;            // samples per symbol (8)
  const syms = [];
  for (const b of bytes) syms.push(...symbolsOf(b));
  const out = new Float32Array(syms.length * per);
  const r = Math.SQRT1_2;
  for (let s = 0; s < syms.length; s++) {
    const q = (2 * (syms[s] % 2) - 1) * r, i = (2 * (syms[s] >> 1) - 1) * r;
    for (let k = 0; k < per; k++) {
      const n = s * per + k, ph = 2 * Math.PI * carrier * n / sr;
      out[n] = 0.8 * (q * Math.sin(ph) + i * Math.cos(ph));
    }
  }
  return out;
}

/** read symbols back out of a QPSK sound (a perfect, in-step receiver: the real one also has to find the carrier) */
export function deqpsk(samples, { sr = 48000, carrier = 6000, bitRate = 12000 } = {}) {
  const per = sr / bitRate * 2, syms = [];
  for (let s = 0; s + per <= samples.length; s += per) {
    let qs = 0, is = 0;
    for (let k = 0; k < per; k++) { const ph = 2 * Math.PI * carrier * (s + k) / sr; qs += samples[s + k] * Math.sin(ph); is += samples[s + k] * Math.cos(ph); }
    syms.push((qs > 0 ? 1 : 0) | (is > 0 ? 2 : 0));
  }
  const bytes = [];
  for (let i = 0; i + 3 < syms.length; i += 4) bytes.push(syms[i] << 6 | syms[i + 1] << 4 | syms[i + 2] << 2 | syms[i + 3]);
  return bytes;
}

/** a pretend firmware for an STM32 (little-endian, like the real chip): stack top, reset address, then "code" */
export function toyFirmware(n = 1024) {
  const b = new Uint8Array(n), r = lcg(0xC10D5);
  const put32 = (at, v) => { b[at] = v & 255; b[at + 1] = (v >>> 8) & 255; b[at + 2] = (v >>> 16) & 255; b[at + 3] = v >>> 24; };
  put32(0, 0x20020000);            // where the stack starts (the top of RAM)
  put32(4, 0x08008f15);            // where to start running (odd: Thumb code)
  for (let i = 8; i < n; i++) b[i] = r() >>> 24;
  const name = 'cirrostratus toy 0.1';
  for (let i = 0; i < name.length; i++) b[0x200 + i] = name.charCodeAt(i);
  return b;
}

/** flip one bit, the way a crackly cable or a notification sound would */
export function damage(wire, byteIndex, bit = 3) { const w = wire.slice(); w[byteIndex] ^= 1 << bit; return w; }

// ------------------------------------------------------------------ the audio-callback sim

export const SR = 48000, BLOCK = 32;

/** the test input: plucked notes (A minor, a new one every quarter second), a little hiss; deterministic */
export function testInput(seconds = 1, sr = SR) {
  const n = Math.round(seconds * sr), out = new Float32Array(n), r = lcg(77);
  const notes = [220, 261.63, 329.63, 392, 440, 329.63, 261.63, 196];
  for (let i = 0; i < n; i++) {
    const t = i / sr, k = Math.floor(t / 0.25), age = t - k * 0.25, f = notes[k % notes.length];
    const env = Math.exp(-age * 9);
    out[i] = 0.55 * env * (Math.sin(2 * Math.PI * f * age) + 0.35 * Math.sin(4 * Math.PI * f * age)) + 0.01 * ((r() >>> 16) / 32768 - 1);
  }
  return out;
}

/** what the knob does over time in a scenario: a number, or a function of the block number */
const ctl = (v, b, nb) => typeof v === 'function' ? v(b, nb) : v;
export const SCENES = {
  still: { knob: 0.5, mode: 0, extra: 0 },
  sweep: { knob: (b, nb) => b / Math.max(1, nb - 1), mode: 0, extra: 0 },
};

/**
 * Calls fns.process(c, input, output, n) for every block of 32 samples, like the codec calls FillBuffer.
 * scenario: { knob, mode, extra (numbers or (block, blocks) => number), seconds, input }
 * Gives back { out, input, blocks, error, line, bad (first sample that wasn't a number) }.
 */
export function render(fns, scenario = {}) {
  const input = scenario.input || testInput(scenario.seconds || 1);
  const n = input.length, nb = Math.ceil(n / BLOCK), out = new Float32Array(n);
  if (!fns || typeof fns.process !== 'function') return { out, input, blocks: 0, error: 'There\'s no function called process yet: function process(c, input, output, n) { ... }' };
  let bad = -1;
  for (let b = 0; b < nb; b++) {
    const len = Math.min(BLOCK, n - b * BLOCK);
    const i0 = input.slice(b * BLOCK, b * BLOCK + len), o0 = new Float32Array(len);
    const c = { knob: ctl(scenario.knob ?? 0.5, b, nb), mode: ctl(scenario.mode ?? 0, b, nb), extra: ctl(scenario.extra ?? 0, b, nb), block: b };
    try { fns.process(c, i0, o0, len); }
    catch (e) { return { out, input, blocks: b, error: friendly(e), line: errorLine(e) }; }
    for (let i = 0; i < len; i++) { const v = o0[i]; if (bad < 0 && !(v === v && Math.abs(v) < 1e6)) bad = b * BLOCK + i; out[b * BLOCK + i] = v; }
  }
  return { out, input, blocks: nb, bad };
}

export function same(a, b) { if (!a || !b || a.length !== b.length) return false; for (let i = 0; i < a.length; i++) if (a[i] !== b[i] && !(a[i] !== a[i] && b[i] !== b[i])) return false; return true; }
export function maxDiff(a, b) { let m = 0; for (let i = 0; i < Math.min(a.length, b.length); i++) m = Math.max(m, Math.abs(a[i] - b[i])); return m; }
export function rms(a, from = 0, to = a.length) { let s = 0; for (let i = from; i < to; i++) s += a[i] * a[i]; return Math.sqrt(s / Math.max(1, to - from)); }
/** how sharply the sound bends (second difference) on block edges, against everywhere else: a click shows as a big edge */
export function edgeJumps(a, block = BLOCK) {
  let edge = 0, inner = 0;
  for (let i = 2; i < a.length; i++) {
    const j = Math.abs(a[i] - 2 * a[i - 1] + a[i - 2]);
    if (i % block === 0 || i % block === 1) edge = Math.max(edge, j); else inner = Math.max(inner, j);
  }
  return { edge, inner };
}

// ------------------------------------------------------------------ flash and RAM

/** arm-none-eabi-size -A main.o -> sections, flash, RAM, and the size of each function (-ffunction-sections) */
export function parseSections(text) {
  const rows = [];
  for (const l of String(text || '').split('\n')) {
    const m = l.match(/^(\.\S+)\s+(\d+)\s+(\d+)/);
    if (m) rows.push({ name: m[1], size: +m[2] });
  }
  const sum = re => rows.filter(r => re.test(r.name)).reduce((n, r) => n + r.size, 0);
  const code = sum(/^\.(text|rodata)/), data = sum(/^\.data/), bss = sum(/^\.bss/);
  const fns = rows.filter(r => /^\.text\./.test(r.name) && r.size > 0).map(r => ({ name: r.name.slice(6), size: r.size }));
  return { text: code, data, bss, flash: code + data, ram: data + bss, fns, rows };
}

/** the modules' real budgets: the linker scripts' FLASH and RAM, and the 1.3.3 / 1.5.3 builds (arm-none-eabi-size) */
export const BUDGETS = {
  stages: { name: 'Cirrostratus Stages 1.3.3', chip: 'STM32F373 · Cortex-M4F · 72 MHz', flash: 224 * 1024, flashUsed: 221024 + 416, ram: 32 * 1024, ramUsed: 416 + 31168 },
  monsoon: { name: 'Cirrostratus 1.5.3 (Monsoon)', chip: 'STM32F405 · Cortex-M4F · 168 MHz', flash: 480 * 1024, flashUsed: 477440 + 1104, ram: 192 * 1024, ramUsed: 1104 + 187536 },
  tiny: { name: 'a module with 320 bytes of flash left', chip: 'pretend Cortex-M4F', flash: 64 * 1024, flashUsed: 64 * 1024 - 320, ram: 8 * 1024, ramUsed: 4096 },
};
export const freeOf = (b, kind) => b[kind] - b[kind + 'Used'];

/** the instructions inside the (last) loop of a function: from a backward branch's target to the branch */
export function loopBody(asm, fn) {
  const ls = asmOf(asm, fn).map(l => { const m = l.match(/^([0-9a-f]+):\s+(\S+)\s*(.*)$/); return m ? { at: parseInt(m[1], 16), op: m[2], args: m[3] } : null; }).filter(Boolean);
  for (let k = ls.length - 1; k >= 0; k--) {
    const b = ls[k];
    if (!/^b(ne|eq|cc|cs|lt|gt|le|ge|hi|ls|mi|pl)?(\.[nw])?$/.test(b.op)) continue;
    const t = parseInt((b.args.match(/^([0-9a-f]+)/) || [])[1], 16);
    if (t <= b.at) return ls.filter(x => x.at >= t && x.at <= b.at);
  }
  return [];
}

/** count instructions in an objdump listing */
export function countInstructions(asm) { return String(asm || '').split('\n').filter(l => /^\s+[0-9a-f]+:\s+[a-z]/.test(l)).length; }
/** the lines of one function in an objdump listing */
export function asmOf(asm, fn) {
  const ls = String(asm || '').split('\n'), out = [];
  let on = false;
  for (const l of ls) {
    if (/^[0-9a-f]+ <.+>:$/.test(l.trim())) on = l.includes('<' + fn + '>');
    if (on && /^\s+[0-9a-f]+:/.test(l)) out.push(l.trim());
  }
  return out;
}

// ------------------------------------------------------------------ MOTH OS: a made-up closed image to patch respectfully

// A pretend sampler's OS, 1 KB, big-endian (the high byte first, as on the Octatrack's ColdFire).
// None of this is anybody's real firmware.
export const MOTH = {
  size: 0x400, magic: 0x00, version: 0x04, length: 0x08, strPtr: 0x0c, tempoPtr: 0x10,
  strings: 0x280, tempo: 0x300, hello: 0x310, sum: 0x3fc,
  names: ['FILTER', 'AMP', 'LFO', 'DELAY', 'REVERB', 'LOOPER'],
};
let MOTH_CACHE = null;
export function mothImage() {
  if (MOTH_CACHE) return MOTH_CACHE.slice();
  const b = new Uint8Array(MOTH.size).fill(0xff), r = lcg(0x407);
  const put = (at, bytes) => bytes.forEach((v, i) => { b[at + i] = v & 255; });
  const be16 = v => [v >> 8, v & 255], be32 = v => [v >>> 24, (v >>> 16) & 255, (v >>> 8) & 255, v & 255];
  put(0, [...'MOTH'].map(c => c.charCodeAt(0)));
  put(MOTH.version, be16(0x0102));
  put(0x06, be16(0));
  put(MOTH.length, be32(MOTH.size));
  put(MOTH.strPtr, be32(MOTH.strings));
  put(MOTH.tempoPtr, be32(MOTH.tempo));
  // "code": pretend instructions (never zero, so the only zero runs are the ones we leave)
  for (let i = 0x14; i < 0x280; i++) b[i] = 1 + ((r() >>> 24) % 255);
  for (let i = 0x40; i < 0x280; i += 0x2e) put(i, [0x4e, 0x75]);          // 0x4E75 is "rts" (return) on 68k chips
  b.fill(0, 0x0f0, 0x100);          // a short run of zeros: 16 bytes
  b.fill(0, 0x1c4, 0x24c);          // a longer one: 136 bytes, room for a little cave
  b.fill(0, 0x262, 0x26a);          // and a tiny one
  let at = MOTH.strings;
  for (const s of MOTH.names) { put(at, [...s].map(c => c.charCodeAt(0))); at += s.length; b[at++] = 0; }
  put(MOTH.tempo, [...be16(30), ...be16(300), ...be16(120)]);
  put(MOTH.hello, [...'HELLO MOTH'].map(c => c.charCodeAt(0))); b[MOTH.hello + 10] = 0;
  put(MOTH.sum, be32(sum32(b, 0, MOTH.sum)));
  MOTH_CACHE = b;
  return b.slice();
}
/** the additive checksum: every byte added up, kept to 32 bits */
export function sum32(img, from = 0, to = img.length) { let s = 0; for (let i = from; i < to; i++) s = (s + img[i]) >>> 0; return s; }
export const be16At = (img, a) => img[a] << 8 | img[a + 1];
export const be32At = (img, a) => ((img[a] << 24) | (img[a + 1] << 16) | (img[a + 2] << 8) | img[a + 3]) >>> 0;
export function findText(img, text, from = 0) {
  const t = [...String(text)].map(c => c.charCodeAt(0) & 255);
  outer: for (let i = from; i + t.length <= img.length; i++) { for (let k = 0; k < t.length; k++) if (img[i + k] !== t[k]) continue outer; return i; }
  return -1;
}
/** the string table as the Moth reads it: NUL-terminated names until the first 0xFF */
export function mothNames(img) {
  const out = []; let at = be32At(img, MOTH.strPtr), cur = '';
  for (let guard = 0; at < img.length && img[at] !== 0xff && guard < 200; at++, guard++) {
    if (img[at] === 0) { out.push(cur); cur = ''; } else cur += String.fromCharCode(img[at]);
  }
  if (cur) out.push(cur);
  return out;
}
/** power on the pretend Moth: it checks the image the way an OS update does (codes after the Octatrack's: -2, -3, -4) */
export function bootMoth(img) {
  if (!img || img.length !== MOTH.size) return { ok: false, code: -3, screen: 'ERROR -3: LENGTH' };
  if (String.fromCharCode(...img.slice(0, 4)) !== 'MOTH') return { ok: false, code: -2, screen: 'ERROR -2: NOT A VALID OS' };
  if (be32At(img, MOTH.length) !== MOTH.size) return { ok: false, code: -3, screen: 'ERROR -3: LENGTH' };
  const want = be32At(img, MOTH.sum), got = sum32(img, 0, MOTH.sum);
  if (want !== got) return { ok: false, code: -4, screen: `ERROR -4: CHECKSUM\n(stored ${hex8(want)}, the bytes add up to ${hex8(got)})`, want, got };
  const t = be32At(img, MOTH.tempoPtr), v = be16At(img, MOTH.version);
  const tempo = { min: be16At(img, t), max: be16At(img, t + 2), start: be16At(img, t + 4) };
  const names = mothNames(img);
  let hello = ''; for (let a = MOTH.hello; img[a] && a < MOTH.hello + 24; a++) hello += String.fromCharCode(img[a]);
  return { ok: true, code: 0, tempo, names, version: `${v >> 8}.${String(v & 255).padStart(2, '0')}`, hello,
    screen: `${hello}\nMOTH OS ${v >> 8}.${String(v & 255).padStart(2, '0')}\nTEMPO ${tempo.min}–${tempo.max} (starts at ${tempo.start})\nFX: ${names.join(' · ')}` };
}
/** which bytes differ between two images */
export function diffBytes(a, b) { const d = []; for (let i = 0; i < Math.max(a.length, b.length); i++) if (a[i] !== b[i]) d.push(i); return d; }
/** the first run of at least `size` zero bytes that starts on a multiple of `align`; -1 if none */
export function findCaveRef(img, size, align = 16) {
  for (let s = 0; s + size <= img.length; s += align) {
    let ok = true;
    for (let k = 0; k < size; k++) if (img[s + k] !== 0) { ok = false; break; }
    if (ok) return s;
  }
  return -1;
}

// ------------------------------------------------------------------ the Wingie2: two tasks on a pretend panel

export const WSR = 44100, WBLOCK = 64;
export const sideNote = (side, key, oct) => 48 + key + oct * 12 + (side ? 12 : 0);
export const mtof = n => 440 * Math.pow(2, (n - 69) / 12);

/** a struck tone that rings down: what one of the Wingie's resonator modes does when it's hit, in small */
export function bell(decaySeconds = 1.2, sr = WSR) {
  let ph = 0, inc = 0, amp = 0;
  const fall = Math.exp(-6.9 / (decaySeconds * sr));
  return {
    strike(hz, level = 0.8) { inc = 2 * Math.PI * (+hz || 0) / sr; amp = Math.max(0, Math.min(1, +level || 0)); },
    next() { const v = amp * Math.sin(ph); ph += inc; if (ph > 2 * Math.PI) ph -= 2 * Math.PI; amp *= fall; return v; },
    get hz() { return inc * sr / (2 * Math.PI); },
  };
}

/**
 * script: { seconds, keys: [[at, side, key, holdSeconds]], faders: [[at, i, value]], oct: [l, r] }
 * Calls control(ui) once a block (the real one: every 2 ms) and audio(inL, inR, outL, outR, 64) once a block.
 */
export function runWingie(p, script = {}) {
  const seconds = script.seconds || 2, n = Math.round(seconds * WSR), nb = Math.ceil(n / WBLOCK);
  const outL = new Float32Array(nb * WBLOCK), outR = new Float32Array(nb * WBLOCK);
  if (!p || typeof p.audio !== 'function' || typeof p.control !== 'function') return { outL, outR, error: 'Make a personality: an object with control(ui) and audio(inL, inR, outL, outR, n).' };
  const grid = () => [Array(12).fill(false), Array(12).fill(false)];
  const ui = { fader: [0.5, 0.5, 0.7], oct: (script.oct || [0, 0]).slice(), key: grid(), keyDown: grid(), keyUp: grid(), mode: [false, false],
    ms: 0, led: ['red', 'red'], ledOn: [false, false] };
  const leds = [], presses = [];
  const inL = new Float32Array(WBLOCK), inR = new Float32Array(WBLOCK);
  try { p.init && p.init(); } catch (e) { return { outL, outR, error: 'in init: ' + friendly(e), line: errorLine(e) }; }
  let lastLed = '';
  for (let b = 0; b < nb; b++) {
    const t0 = b * WBLOCK / WSR, t1 = (b + 1) * WBLOCK / WSR;
    ui.ms = Math.round(t0 * 1000);
    ui.keyDown = grid(); ui.keyUp = grid();
    for (const [at, side, key, hold = 0.2] of script.keys || []) {
      if (at >= t0 && at < t1) { ui.key[side][key] = true; ui.keyDown[side][key] = true; presses.push({ at, side, key, block: b }); }
      if (at + hold >= t0 && at + hold < t1) { ui.key[side][key] = false; ui.keyUp[side][key] = true; }
    }
    for (const [at, i, v] of script.faders || []) if (at >= t0 && at < t1) ui.fader[i] = v;
    try { p.control(ui); } catch (e) { return { outL, outR, leds, presses, error: 'in control: ' + friendly(e), line: errorLine(e) }; }
    const l = ui.led.map((c, s) => (ui.ledOn[s] ? c : 'red')).join(',');     // the Wingie's red is always lit: "off" shows red
    if (l !== lastLed) { leds.push({ at: t0, led: l.split(',') }); lastLed = l; }
    const oL = outL.subarray(b * WBLOCK, (b + 1) * WBLOCK), oR = outR.subarray(b * WBLOCK, (b + 1) * WBLOCK);
    try { p.audio(inL, inR, oL, oR, WBLOCK); } catch (e) { return { outL, outR, leds, presses, error: 'in audio: ' + friendly(e), line: errorLine(e) }; }
  }
  return { outL, outR, leds, presses, ui };
}

/** pitch by counting upward zero crossings in a window (fine for one ringing tone) */
export function pitchOf(a, sr, from, to) {
  from = Math.max(1, Math.floor(from)); to = Math.min(a.length, Math.floor(to));
  let first = -1, last = -1, count = 0;
  for (let i = from; i < to; i++) if (a[i - 1] < 0 && a[i] >= 0) { if (first < 0) first = i; last = i; count++; }
  return count > 1 ? (count - 1) * sr / (last - first) : 0;
}
