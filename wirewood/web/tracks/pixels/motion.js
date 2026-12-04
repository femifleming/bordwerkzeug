// pixels, the motion chapter: everything pure (no DOM), so node can test it.
//   load(code)        runs the learner's JavaScript once and hands back the functions and values it made
//   REF               the reference answers (the bench shows them until yours run)
//   contrast(a, b)    the WCAG contrast ratio of two colours
// The look is peregrinstudio's ("Systems in Systemia", Instagram), as the user ported it into Luftlinie
// (~/luftlinie/Source/ui/Theme.h: Scramble, Typewriter, Glide, RectGlide, measure; Editor.cpp: the carousel).
import { guard, friendly } from './pix.js';

export const POOL = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789#%&*+-/';
export const NAMES = ['palette', 'grid', 'runs', 'typed', 'cursorOn', 'scramble', 'glide', 'glideDt', 'ease', 'handles', 'slide', 'readout'];

const lineOf = e => {
  const l = e && e.line ? e.line - 3 : +((String(e && e.stack).match(/<anonymous>:(\d+)/) || [])[1]) - 3;
  return l > 0 ? l : undefined;
};

/** run the code once; give back { ok, fns: { name: value }, prints, error, line, output } */
export function load(code) {
  const prints = [];
  const print = (...a) => { if (prints.length < 60) prints.push(a.map(x => (typeof x === 'object' && x ? JSON.stringify(x) : String(x))).join(' ')); };
  const g = { n: 0, max: 2e6 };
  const pick = () => POOL[Math.floor(Math.random() * POOL.length)];
  const clamp = (v, lo, hi) => (v < lo ? lo : v > hi ? hi : v);
  const tools = { POOL, pick, clamp, print };
  const ret = NAMES.map(n => `${n}: typeof ${n} === 'undefined' ? undefined : ${n}`).join(', ');
  let make;
  try { make = new Function(...Object.keys(tools), '__g', '"use strict"; {\n' + guard(String(code || '')) + `\n;return { ${ret} } }`); }
  catch (e) { return { ok: false, fns: {}, prints, error: friendly(e), line: lineOf(e), output: '' }; }
  let fns;
  try { fns = make(...Object.values(tools), g); }
  catch (e) { return { ok: false, fns: {}, prints, error: friendly(e), line: lineOf(e), output: prints.join('\n') }; }
  // every later call gets a fresh loop allowance
  for (const k of Object.keys(fns)) if (typeof fns[k] === 'function') { const f = fns[k]; fns[k] = (...a) => { g.n = 0; return f(...a); }; }
  const made = Object.keys(fns).filter(k => fns[k] !== undefined);
  return { ok: true, fns, prints, output: [...prints, made.length ? '✓ made ' + made.join(', ') : 'ran (no functions I know yet)'].join('\n') };
}

/** call one of the learner's functions safely: { value } or { error } */
export function call(r, name, ...args) {
  const f = r && r.fns && r.fns[name];
  if (typeof f !== 'function') return { error: `I can't find a function called ${name}. Is it spelled the same (capitals count)?` };
  try { return { value: f(...args) }; } catch (e) { return { error: `${name}(${args.map(a => JSON.stringify(a)).join(', ')}) stopped: ${friendly(e)}` }; }
}

/** a list of [args, want] for one function; numbers may be within tol */
export function cases(r, name, list, tol = 1e-6) {
  if (r && r.error) return `It stopped${r.line ? ` at line ${r.line}` : ''}: ${r.error}`;
  for (const [args, want] of list) {
    const got = call(r, name, ...args);
    if (got.error) return got.error;
    const ok = typeof want === 'number' ? typeof got.value === 'number' && Math.abs(got.value - want) <= tol : JSON.stringify(got.value) === JSON.stringify(want);
    if (!ok) return `${name}(${args.map(a => JSON.stringify(a)).join(', ')}) gave ${JSON.stringify(got.value)}; I wanted ${JSON.stringify(typeof want === 'number' ? +want.toFixed(4) : want)}.`;
  }
  return true;
}

// ------------------------------------------------------------------ colour
export function rgb(hex) {
  const m = /^#([0-9a-f]{6})$/i.exec(String(hex || '').trim());
  if (!m) return null;
  const n = parseInt(m[1], 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}
/** relative luminance (sRGB, as WCAG defines it) */
export function luminance(hex) {
  const c = rgb(hex);
  if (!c) return NaN;
  const [r, g, b] = c.map(v => { v /= 255; return v <= 0.03928 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4); });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}
/** 1 (no difference) to 21 (black on white) */
export function contrast(a, b) {
  const la = luminance(a), lb = luminance(b);
  if (!isFinite(la) || !isFinite(lb)) return NaN;
  return (Math.max(la, lb) + 0.05) / (Math.min(la, lb) + 0.05);
}

// ------------------------------------------------------------------ the reference answers
export const REF = {
  palette: { field: '#252321', paper: '#1a1917', ink: '#e9e5dc', accent: '#f2a71d' },
  grid: (height, n) => Math.max(18, Math.min(30, Math.floor((height - 16) / n))),
  runs(s) {
    const out = [];
    let sub = false, run = '';
    const flush = () => { if (run) out.push([run, sub]); run = ''; };
    for (const ch of String(s)) {
      if (ch === '_') { flush(); sub = true; continue; }
      if (sub && !/[0-9.]/.test(ch)) { flush(); sub = false; }
      run += ch;
    }
    flush();
    return out;
  },
  typed: (text, t) => text.slice(0, Math.max(0, Math.floor(t * 28))),
  cursorOn(text, t) {
    const done = text.length / 28;
    if (t < done) return true;
    return t - done < 1.6 && (t - done) % 0.5 < 0.25;
  },
  scramble(target, age) {
    let out = '';
    for (let i = 0; i < target.length; i++) {
      const settle = 0.12 + 0.025 * i;
      out += age >= settle || target[i] === ' ' ? target[i] : POOL[Math.floor(Math.random() * POOL.length)];
    }
    return out;
  },
  glide: (v, target, k) => v + (target - v) * k,
  glideDt: (v, target, rate, dt) => v + (target - v) * (1 - Math.pow(1 - rate, dt * 60)),
  ease: t => (t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2),
  handles: r => [[r.x, r.y], [r.x + r.w / 2, r.y], [r.x + r.w, r.y], [r.x, r.y + r.h / 2], [r.x + r.w, r.y + r.h / 2],
                 [r.x, r.y + r.h], [r.x + r.w / 2, r.y + r.h], [r.x + r.w, r.y + r.h]],
  slide(t, width) {
    const k = REF.ease(Math.max(0, Math.min(1, t / 0.28)));
    return { out: -width * k, in: width * (1 - k) };
  },
  readout: (x, y) => 'X ' + String(x).padStart(4, '0') + '  Y ' + String(y).padStart(4, '0'),
};

/** the learner's function when it runs, else the reference (and say which) */
export function pickFn(r, name) {
  const f = r && r.fns && r.fns[name];
  if (name === 'palette') {
    const p = f && typeof f === 'object' ? f : null;
    return p && ['field', 'paper', 'ink', 'accent'].every(k => rgb(p[k])) ? { f: p, mine: true } : { f: REF.palette, mine: false };
  }
  if (typeof f !== 'function') return { f: REF[name], mine: false };
  return { f: (...a) => { try { return f(...a); } catch { return REF[name](...a); } }, mine: true };
}

// ------------------------------------------------------------------ what the checks read
export function checkPalette(r) {
  if (r.error) return `It stopped${r.line ? ` at line ${r.line}` : ''}: ${r.error}`;
  const p = r.fns.palette;
  if (!p || typeof p !== 'object') return 'Make it with const palette = { field: ..., paper: ..., ink: ..., accent: ... }.';
  for (const k of ['field', 'paper', 'ink', 'accent']) if (!rgb(p[k])) return `palette.${k} should be a colour written like '#e9e5dc' (a # and six hex digits).`;
  const a = contrast(p.ink, p.field), b = contrast(p.ink, p.paper), c = contrast(p.accent, p.field);
  if (a < 7) return `ink on field is only ${a.toFixed(1)} : 1. Small type wants 7 : 1 or more: make the ink lighter (or the field darker).`;
  if (b < 7) return `ink on paper is only ${b.toFixed(1)} : 1; aim for 7 : 1.`;
  if (c < 3) return `the accent barely stands off the field (${c.toFixed(1)} : 1). An orange that reads wants at least 3 : 1.`;
  if (contrast(p.field, p.paper) < 1.05) return 'field and paper are the same colour: make paper a step darker or lighter, so two areas can sit side by side.';
  return true;
}

export function checkScramble(r) {
  if (r.error) return `It stopped${r.line ? ` at line ${r.line}` : ''}: ${r.error}`;
  const late = call(r, 'scramble', 'BAW72J', 5);
  if (late.error) return late.error;
  if (late.value !== 'BAW72J') return `Long after it started, scramble('BAW72J', 5) should be the target itself; I got ${JSON.stringify(late.value)}.`;
  for (let k = 0; k < 20; k++) {
    const early = call(r, 'scramble', 'BAW72J', 0).value;
    if (typeof early !== 'string' || early.length !== 6) return `scramble('BAW72J', 0) should still be 6 letters long; I got ${JSON.stringify(early)}.`;
    if ([...early].some(ch => !POOL.includes(ch))) return `At age 0 every letter should come from POOL; I got ${JSON.stringify(early)}.`;
    const mid = call(r, 'scramble', 'BAW72J', 0.12 + 0.025 * 2).value;
    if (typeof mid !== 'string' || !mid.startsWith('BAW')) return `At age 0.17 the first three letters (0.12, 0.145 and 0.17) have settled: it should start with BAW; I got ${JSON.stringify(mid)}.`;
    const sp = call(r, 'scramble', 'JL 44', 0).value;
    if (typeof sp !== 'string' || sp[2] !== ' ') return `Spaces stay spaces from the start (a flap with nothing on it): scramble('JL 44', 0) should keep the gap; I got ${JSON.stringify(sp)}.`;
  }
  let same = 0;
  for (let k = 0; k < 20; k++) same += call(r, 'scramble', 'BAW72J', 0).value === call(r, 'scramble', 'BAW72J', 0).value;
  if (same > 15) return 'At age 0 the letters should be random (use pick( )): they come out the same every time.';
  return true;
}

export function checkEase(r) {
  const c = cases(r, 'ease', [[[0], 0], [[1], 1], [[0.5], 0.5]], 1e-9);
  if (c !== true) return c;
  let prev = -1;
  for (let i = 0; i <= 100; i++) {
    const t = i / 100, v = call(r, 'ease', t).value;
    if (typeof v !== 'number' || !isFinite(v)) return `ease(${t}) gave ${JSON.stringify(v)}.`;
    if (v < prev - 1e-12) return `ease should never go backwards: ease(${t}) is below ease(${(i - 1) / 100}).`;
    if (Math.abs(v - (1 - call(r, 'ease', 1 - t).value)) > 1e-9) return `ease should be the same shape at both ends: ease(${t}) and 1 - ease(${+(1 - t).toFixed(2)}) differ.`;
    prev = v;
  }
  const q = call(r, 'ease', 0.25).value;
  return q < 0.15 ? true : `ease(0.25) is ${q.toFixed(3)}: that's nearly a straight line. It should start slow (about 0.06).`;
}

export function checkHandles(r) {
  if (r.error) return `It stopped${r.line ? ` at line ${r.line}` : ''}: ${r.error}`;
  const rect = { x: 10, y: 20, w: 100, h: 40 };
  const got = call(r, 'handles', rect);
  if (got.error) return got.error;
  if (!Array.isArray(got.value) || got.value.length !== 8) return `handles(r) should give back 8 points; I got ${Array.isArray(got.value) ? got.value.length : JSON.stringify(got.value)}.`;
  const key = p => (Array.isArray(p) ? p.join(',') : JSON.stringify(p));
  const want = new Set(REF.handles(rect).map(key)), have = new Set(got.value.map(key));
  for (const w of want) if (!have.has(w)) return `For ${JSON.stringify(rect)} I miss the handle at [${w}] (the four corners and the four middles of the sides; not the centre).`;
  return true;
}
