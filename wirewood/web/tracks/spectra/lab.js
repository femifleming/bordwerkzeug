// The lab: runs your JavaScript with the frequency-domain words ready, and writes down what you
// showed, drew and played, so the bench can draw it and the checks can read it. No page here
// (node runs it too, in tests/spectra.test.mjs); bench.js does the drawing.
//
// In your code you can use:
//   print(x, ...)               show something in the console (lists come out short)
//   show(x)                     draw a sound (a list of samples) on the bench, with the bench's own spectrum under it
//   spectrum(m)                 draw a spectrum: a list of magnitudes, or { re, im } (only the first half is drawn)
//   gram(frames, { colour })    draw a spectrogram: a list of frames, each a list of magnitudes (or of dB, with { db: true })
//   waterfall(frames, x, { hop, colour })   play x and scroll its spectrogram past as it plays
//   ir(h)                       draw an impulse response
//   picture(grid)               draw a grid of levels (row 0 at the bottom), Partials-style
//   play(x)                     hear a list of samples (48000 a second; it's turned down if it goes past 1)
//   rand()                      a random number 0..1: the same ones every run, so your sounds are repeatable
//   SR                          48000, samples every second
// Lent (the bench's own versions of what the lessons have you write: write your own and yours is used):
//   fft ifft mags hann blackman stft strength chirp convolve fastConvolve partConvolve hzToMel melToHz
//   melEdges melBands paint listen freeze yin art peaks db
// Sounds to take apart: hit (a plucked blip), voice (a sung vowel), tune (five notes), mystery (a chord),
//   phone (touch-tone keys)
import { guard } from '../signal/dsp.js';
import { friendly } from '../signal/bench.js';
import * as D from './dsp.js';

export const PHONE = '1123581321';
export const LENT = {
  fft: D.fft, ifft: D.ifft, mags: D.mags, hann: D.hann, blackman: D.blackman, stft: D.stft, strength: D.strength, chirp: D.chirp,
  convolve: D.convolve, fastConvolve: D.fastConvolve, partConvolve: D.partConvolve, hzToMel: D.hzToMel, melToHz: D.melToHz,
  melEdges: D.melEdges, melBands: D.melBands, paint: D.paint, listen: D.listen, freeze: D.freeze, yin: D.yin, art: D.art,
  peaks: D.peaks, db: D.db,
};
const cache = {};
const once = (k, f) => () => cache[k] || (cache[k] = f());
export const SOUNDS = {
  hit: once('hit', () => D.blip()), voice: once('voice', () => D.vowel()), tune: once('tune', () => D.tuneSound()),
  mystery: once('mystery', () => D.mysterySound()), phone: once('phone', () => D.dtmf(PHONE)),
};

/** top-level names your code makes (let/const/var/function at the start of a line), so checks can call them */
export function declared(code) {
  const names = new Set();
  const re = /^(?:let|const|var)\s+([A-Za-z_$][\w$]*)|^(?:async\s+)?function\s*\*?\s*([A-Za-z_$][\w$]*)/gm;
  let m;
  while ((m = re.exec(code))) names.add(m[1] || m[2]);
  // let a = 1, b = 2 on one line
  for (const line of code.split('\n')) {
    const l = line.match(/^(?:let|const|var)\s+(.*)$/);
    if (!l || /[({[]/.test(l[1].split('=')[0])) continue;
    let depth = 0, part = '';
    const parts = [];
    for (const ch of l[1].replace(/\/\/.*$/, '')) {
      if ('([{'.includes(ch)) depth++; else if (')]}'.includes(ch)) depth--;
      if (ch === ',' && !depth) { parts.push(part); part = ''; } else part += ch;
    }
    parts.push(part);
    for (const p of parts.slice(1)) { const n = p.trim().match(/^([A-Za-z_$][\w$]*)\s*(?:=|$)/); if (n) names.add(n[1]); }
  }
  return [...names];
}

/** a short, readable form of anything you print */
export function show(v, depth = 0) {
  if (typeof v === 'number') return Number.isInteger(v) || !isFinite(v) ? String(v) : String(+v.toPrecision(6));
  if (typeof v === 'string') return depth ? JSON.stringify(v) : v;
  if (v == null || typeof v === 'boolean') return String(v);
  if (typeof v === 'function') return 'a function ' + (v.name || '');
  if (D.isList(v)) {
    const head = Array.from(v.slice(0, 8), x => show(x, depth + 1)).join(', ');
    return '[' + head + (v.length > 8 ? `, … ${v.length} in all` : '') + ']';
  }
  if (typeof v === 'object' && depth < 2) {
    if (typeof Node !== 'undefined' && v instanceof Node) return '<' + v.nodeName.toLowerCase() + '>';
    return '{ ' + Object.entries(v).slice(0, 8).map(([k, x]) => k + ': ' + show(x, depth + 1)).join(', ') + ' }';
  }
  return String(v);
}

const isList = D.isList;
const want = (x, what, example) => { if (!isList(x)) throw new Error(`${what} wants a list of numbers${example ? ', like ' + example : ''}; it got ${show(x)}`); };

/**
 * runLab(code, ui) -> result. ui (optional) gets ui.draw(kind, data) and ui.play(samples) as they happen.
 * result: { ok, error, line, prints, output, shown: { wave, spectrum, gram, waterfall, ir, picture }, played,
 *           vars (what your top-level names hold), call(name, ...args) (run one of your functions again, safely), code }
 */
export function runLab(code, ui = {}) {
  const prints = [], played = [], shown = {};
  const counter = { n: 0 };
  const random = D.rng(1);
  const draw = (kind, data) => { shown[kind] = data; if (ui.draw) ui.draw(kind, data); };
  const api = {
    print: (...a) => prints.push(a.map(x => show(x)).join(' ')),
    show(x, opts = {}) { want(x, 'show( )', 'show(x)'); draw('wave', { x, ...opts }); },
    spectrum(m, opts = {}) {
      if (m && isList(m.re)) m = D.mags({ re: m.re, im: m.im || new Float64Array(m.re.length) });
      want(m, 'spectrum( )', 'spectrum(mags(X)) or spectrum(X)');
      draw('spectrum', { m, ...opts });
    },
    gram(frames, opts = {}) {
      if (!Array.isArray(frames) || !frames.length || !isList(frames[0])) throw new Error('gram( ) wants a list of frames, each a list of numbers (what stft( ) gives back)');
      draw('gram', { frames, ...opts });
    },
    waterfall(frames, x, opts = {}) {
      if (!Array.isArray(frames) || !frames.length || !isList(frames[0])) throw new Error('waterfall( ) wants the frames first (what stft( ) gives back), then the sound');
      want(x, 'waterfall( )\'s second thing', 'waterfall(frames, x, { hop: 256 })');
      draw('waterfall', { frames, x, ...opts });
      api.play(x);
    },
    ir(h, opts = {}) { want(h, 'ir( )', 'ir(h)'); draw('ir', { h, ...opts }); },
    picture(grid, opts = {}) {
      if (!Array.isArray(grid) || !grid.length || !isList(grid[0])) throw new Error('picture( ) wants a grid: a list of rows, each a list of levels');
      draw('picture', { grid, ...opts });
    },
    play(x) {
      want(x, 'play( )', 'play(x)');
      const peak = D.peakAbs(x);
      played.push({ x, peak });
      if (ui.play) ui.play(x, peak > 1 ? 0.95 / peak : 1);
    },
    rand: () => random(),
    SR: D.SR,
  };
  const names = declared(code);
  const lent = { ...LENT };
  for (const [k, f] of Object.entries(SOUNDS)) lent[k] = f();
  const params = [...Object.keys(api), ...Object.keys(lent), '__ww'];
  const values = [...Object.values(api), ...Object.values(lent), counter];
  const grab = names.length ? '\n;return {' + names.map(n => `${n}: typeof ${n} !== 'undefined' ? ${n} : undefined`).join(', ') + '}' : '\n;return {}';
  const done = extra => ({
    prints, output: prints.join('\n'), shown, played, vars: {}, code, names,
    call: () => ({ error: 'your code didn\'t run' }), ...extra,
  });
  let vars;
  try {
    const f = new Function(...params, '"use strict"; return (() => {\n' + guard(code, '__ww.n', 3e8) + grab + '})()');
    vars = f(...values) || {};
  } catch (e) {
    const line = e.line ? e.line - 3 : (String(e.stack).match(/(?:<anonymous>|anonymous):(\d+)/) || [])[1] - 3;
    return done({ ok: false, error: friendly(e), line: line > 0 ? line : undefined });
  }
  const call = (name, ...args) => {
    const fn = vars[name];
    if (typeof fn !== 'function') return { error: `I can't find your function ${name}( ). Is it spelled the same, and made with function ${name}(...) at the start of a line?` };
    counter.n = 0;
    try { return { value: fn(...args) }; } catch (e) { return { error: `your ${name}( ) stopped: ` + friendly(e) }; }
  };
  return done({ ok: true, vars, call });
}
