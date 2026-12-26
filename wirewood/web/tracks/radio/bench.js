// radio's benches.
//
//   radio   runs your JavaScript with a radio's worth of words ready (below), and shows what you drew:
//           a spectrum, a waterfall, the IQ constellation and a scope; plays what you listen( ) to.
//   dial    no code: a pretend receiver over the band. Drag the dial, pick a mode, listen.
//   c       your C, compiled by clang on the Mac with radio.h (tracks/radio/sim) on the include path.
//
// Words your code can use in the radio bench:
//   print(x, ...)          show something in the console (console.log works too)
//   band(seconds, kHz)     the band as IQ: { i, q, rate: 48000, center: 7100 } (kHz is where it's centred)
//   station(name)          a ready signal: 'am' 'usb' 'fm' 'cw' (IQ at 12 kHz), 'fading' 'squelchy' (sound),
//                          'clicks' (IQ), 'alarm' 'same' (sound at 48 kHz)
//   spectrum(x)            draw how strong each frequency is (IQ: -rate/2..+rate/2; a sound: 0..rate/2)
//   waterfall(x)           draw spectra over time (newest at the top), from IQ or from rows you made
//   constellation(x)       draw IQ as dots: every sample is a point (I across, Q up)
//   scope(x)               draw a sound's wave
//   listen(x, rate)        play a sound (a list of numbers); rate is x.rate or 12000
//   drone({ hz, wobble, hiss })   play a three-second drone (the weather lesson)
//   fft(re, im)            a fast Fourier transform, in place
//   rf                     the ready-made radio: rf.mix, rf.lowpass, rf.decimate, rf.am, rf.usb, rf.fm, rf.agc...
//   kiwi(path)             a pretend KiwiSDR socket (shaped like a WebSocket)      sleep(ms)   wait a while
//   net                    the pretend flaky internet and the match atlas (net.js): net.socket, net.world, net.atlas...
//   fetch(url)             answers from a recording of the internet (in the playground, the real one if you switch it on)
//
// What run() gives the checks: { ok, prints, output, fns (the functions and lets your code made),
//   drawn: { spectrum, waterfall, constellation, scope }, heard: [{ samples, rate }], drones, sockets, fetched }
import { guard } from '../signal/dsp.js';
import { friendly } from '../signal/bench.js';
import * as rf from './rf.js';
import * as modes from './modes.js';
import * as codes from './codes.js';
import * as netsim from './net.js';
import { compileProblem, tidyClang, parseWav, measure } from '../iron/clang.js';

const AsyncFunction = Object.getPrototypeOf(async function () {}).constructor;
const GREEN = '#b8e0a0';
const WORDS = { ...rf, ...modes, ...codes };          // what the learner calls rf
const NAMES = ['print', 'console', 'band', 'station', 'spectrum', 'waterfall', 'constellation', 'scope', 'listen', 'drone', 'fft', 'rf', 'kiwi', 'sleep', 'fetch', 'net'];

/** the names a program makes at its outer level (function x, let x, const x): the checks get these */
export function declared(code) {
  const out = new Set();
  const re = /^(?:async\s+)?function\s*\*?\s*([A-Za-z_$][\w$]*)|^(?:let|const|var)\s+([A-Za-z_$][\w$]*)/gm;
  let m;
  while ((m = re.exec(code))) { const n = m[1] || m[2]; if (!NAMES.includes(n) && n !== '__ww') out.add(n); }
  return [...out];
}
/** the program, ready for AsyncFunction: the loop guard, a block of its own, and a return of its names */
export function wrap(code) {
  const names = declared(code);
  return '"use strict"; let __ww = 0; {\n' + guard(code) + '\n;return {' + names.map(n => `${n}: typeof ${n} === 'undefined' ? undefined : ${n}`).join(', ') + '};\n}';
}
let OFFSET = null;
async function offset() {
  if (OFFSET !== null) return OFFSET;
  try { await new AsyncFunction('"use strict"; let __ww = 0; {\nthrow new Error("probe")\n}')(); } catch (e) { OFFSET = lineOf(e) ? lineOf(e) - 1 : 2; }
  return OFFSET;
}
function lineOf(e) {
  if (e && e.line) return e.line;
  const m = String(e && e.stack || '').match(/(?:<anonymous>|anonymous|eval code)[^\n]*?:(\d+):\d+/);
  return m ? +m[1] : 0;
}

// ------------------------------------------------------------------ drawing

/** size a canvas to how big it shows (times the screen's pixel density) so text isn't stretched; gives back that density */
export function fit(canvas) {
  const cw = canvas.clientWidth, ch = canvas.clientHeight, d = (globalThis.devicePixelRatio || 1);
  if (cw > 0 && ch > 0) { const W = Math.round(cw * d), H = Math.round(ch * d); if (canvas.width !== W) canvas.width = W; if (canvas.height !== H) canvas.height = H; return d; }
  return canvas.width / 400;
}
const mono = px => px + 'px Plex, Menlo, monospace';
function grid(g, w, hh) {
  g.fillStyle = '#060606'; g.fillRect(0, 0, w, hh);
  g.strokeStyle = 'rgba(255,255,255,0.07)'; g.lineWidth = 1;
  for (let k = 1; k < 8; k++) { g.beginPath(); g.moveTo(k * w / 8, 0); g.lineTo(k * w / 8, hh); g.stroke(); }
  for (let k = 1; k < 4; k++) { g.beginPath(); g.moveTo(0, k * hh / 4); g.lineTo(w, k * hh / 4); g.stroke(); }
}
const kHz = hz => (Math.abs(hz) < 50 ? '0.0' : (hz > 0 ? '+' : '') + (hz / 1000).toFixed(Math.abs(hz) < 10000 ? 1 : 0));
export function drawSpectrum(canvas, spec, label = '') {
  const d = fit(canvas);
  const g = canvas.getContext('2d'), w = canvas.width, hh = canvas.height;
  grid(g, w, hh);
  const top = Math.max(...spec.db), lo = top - 80;
  g.strokeStyle = GREEN; g.lineWidth = 1.5 * d; g.beginPath();
  for (let k = 0; k < spec.db.length; k++) {
    const x = k / (spec.db.length - 1) * w, y = 6 * d + (1 - (Math.max(lo, spec.db[k]) - lo) / 80) * (hh - 22 * d);
    k ? g.lineTo(x, y) : g.moveTo(x, y);
  }
  g.stroke();
  g.lineTo(w, hh - 16 * d); g.lineTo(0, hh - 16 * d); g.closePath(); g.fillStyle = 'rgba(184,224,160,0.08)'; g.fill();
  g.fillStyle = '#949494'; g.font = mono(10 * d); g.textBaseline = 'bottom';
  const a = spec.hz[0], b = spec.hz[spec.hz.length - 1];
  for (let k = 0; k <= 4; k++) { const f = a + (b - a) * k / 4; g.textAlign = k === 0 ? 'left' : k === 4 ? 'right' : 'center'; g.fillText(kHz(f) + (k === 4 ? ' kHz' : ''), k * w / 4, hh - 1); }
  if (label) { g.textAlign = 'right'; g.textBaseline = 'top'; g.fillStyle = GREEN; g.fillText(label, w - 6 * d, 5 * d); }
}
/** dB -> a waterfall colour (black, blue, green, yellow, white: a KiwiSDR-ish palette) */
export function heat(v) {
  const stops = [[0, 6, 8, 14], [0.3, 20, 40, 110], [0.55, 60, 170, 90], [0.75, 184, 224, 160], [0.9, 250, 230, 120], [1, 255, 255, 255]];
  v = Math.max(0, Math.min(1, v));
  for (let k = 1; k < stops.length; k++) if (v <= stops[k][0]) {
    const [a, ...c0] = stops[k - 1], [b, ...c1] = stops[k], t = (v - a) / (b - a);
    return c0.map((c, j) => Math.round(c + (c1[j] - c) * t));
  }
  return [255, 255, 255];
}
export function drawWaterfall(canvas, rowsList, floor = null, ceil = null) {
  fit(canvas);
  const g = canvas.getContext('2d'), w = canvas.width, hh = canvas.height;
  g.fillStyle = '#030303'; g.fillRect(0, 0, w, hh);
  if (!rowsList.length) return;
  const n = rowsList[0].length;
  let hi = -Infinity, all = [];
  for (const r of rowsList) for (let k = 0; k < r.length; k += 4) { all.push(r[k]); if (r[k] > hi) hi = r[k]; }
  all.sort((a, b) => a - b);
  const lo = floor ?? all[Math.floor(all.length * 0.3)] - 3, top = ceil ?? hi;
  const img = g.createImageData(n, rowsList.length);
  rowsList.forEach((r, y) => {
    const row = rowsList.length - 1 - y;          // newest at the top
    for (let k = 0; k < n; k++) {
      const [R, G, B] = heat((r[k] - lo) / Math.max(1, top - lo));
      const o = (row * n + k) * 4; img.data[o] = R; img.data[o + 1] = G; img.data[o + 2] = B; img.data[o + 3] = 255;
    }
  });
  const tmp = document.createElement('canvas'); tmp.width = n; tmp.height = rowsList.length;
  tmp.getContext('2d').putImageData(img, 0, 0);
  g.imageSmoothingEnabled = true; g.drawImage(tmp, 0, 0, w, hh);
}
export function drawConstellation(canvas, s) {
  const d = fit(canvas);
  const g = canvas.getContext('2d'), w = canvas.width, hh = canvas.height;
  g.fillStyle = '#060606'; g.fillRect(0, 0, w, hh);
  g.strokeStyle = 'rgba(255,255,255,0.12)'; g.beginPath(); g.moveTo(w / 2, 0); g.lineTo(w / 2, hh); g.moveTo(0, hh / 2); g.lineTo(w, hh / 2); g.stroke();
  const n = Math.min(s.i.length, 4000);
  let m = 1e-9; for (let k = 0; k < n; k++) m = Math.max(m, Math.abs(s.i[k]), Math.abs(s.q[k]));
  const sc = (w / 2 - 10) / m;
  g.fillStyle = 'rgba(184,224,160,0.55)';
  for (let k = 0; k < n; k++) g.fillRect(w / 2 + s.i[k] * sc - d, hh / 2 - s.q[k] * sc - d, 2 * d, 2 * d);
  g.fillStyle = '#646464'; g.font = mono(10 * d); g.textAlign = 'right'; g.textBaseline = 'middle'; g.fillText('I', w - 4 * d, hh / 2 - 8 * d);
  g.textAlign = 'left'; g.textBaseline = 'top'; g.fillText('Q', w / 2 + 4 * d, 3 * d);
}
function hint(canvas, text) {
  const d = fit(canvas);
  const g = canvas.getContext('2d'), w = canvas.width, hh = canvas.height;
  g.fillStyle = '#060606'; g.fillRect(0, 0, w, hh);
  g.fillStyle = '#484848'; g.font = mono(11 * d); g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText(text, w / 2, hh / 2);
}

// ------------------------------------------------------------------ the radio bench

export function radioBench(el, ww, ctx) {
  const { h, audio } = ww;
  const cv = (w, hh, cls) => h('canvas', { class: 'scope radio-' + cls, width: w, height: hh });
  const spec = cv(800, 220, 'spec'), fall = cv(800, 200, 'fall'), cons = cv(300, 300, 'cons'), wave = cv(600, 300, 'wave');
  const info = h('div', { class: 'readout radio-info' }, 'run some code: what you draw shows up here');
  const playground = ctx && ctx.lesson && ctx.lesson.id === '_play';
  let live = false;
  const liveBox = playground ? h('label', { class: 'radio-live' }, h('input', { type: 'checkbox', onchange: e => { live = e.target.checked; } }),
    ' live internet: fetch( ) asks the real servers, kiwi(\'ws://...\') opens a real receiver') : null;
  el.replaceChildren(
    h('div', { class: 'panel-title' }, 'spectrum'), spec,
    h('div', { class: 'panel-title radio-gap' }, 'waterfall'), fall,
    h('div', { class: 'radio-pair' }, h('div', {}, h('div', { class: 'panel-title radio-gap' }, 'IQ'), cons),
      h('div', {}, h('div', { class: 'panel-title radio-gap' }, 'sound'), wave)),
    ...[info, liveBox].filter(Boolean));
  const blankAll = () => { hint(spec, 'spectrum( ) draws here'); hint(fall, 'waterfall( ) draws here'); hint(cons, 'constellation( )'); hint(wave, 'scope( ) / listen( )'); };
  blankAll();

  let handles = [], sockets = [], timers = new Set();
  const stopSound = () => { handles.forEach(x => x.stop()); handles = []; };
  const closeAll = () => { sockets.forEach(s => { try { s.close(); } catch (e) {} }); sockets = []; timers.forEach(clearTimeout); timers.clear(); };
  const later = (f, ms) => { const t = setTimeout(() => { timers.delete(t); f(); }, ms); timers.add(t); return t; };

  function fakeSocket(path, out) {
    const srv = new rf.KiwiServer(String(path));
    const ws = { url: 'ws://kiwi.pretend:8073' + path, readyState: 0, binaryType: 'arraybuffer', bufferedAmount: 0, server: srv,
      onopen: null, onmessage: null, onclose: null, onerror: null,
      send(text) {
        if (ws.readyState !== 1) throw new Error('the socket isn\'t open yet: send after onopen has happened (await it)');
        for (const m of srv.receive(String(text))) deliver(m);
      },
      close() { if (ws.readyState === 3) return; ws.readyState = 3; clearInterval(pump); later(() => ws.onclose && ws.onclose({ code: 1000 }), 0); },
      addEventListener(kind, f) { const was = ws['on' + kind]; ws['on' + kind] = e => { was && was(e); f(e); }; } };
    const event = bytes => ({ data: bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength) });
    // text answers arrive as soon as the program waits for anything (a microtask, like a real socket's next event)
    const deliver = bytes => Promise.resolve().then(() => { if (ws.readyState === 1 && ws.onmessage) ws.onmessage(event(bytes)); });
    // SND frames keep real time (256 samples at 12 kHz = one every 21.3 ms), caught up whenever we look,
    // so a page whose timers are slowed down (hidden, or busy) still gets every frame it waited for
    let t0 = 0;
    ws.pump = () => {
      if (ws.readyState !== 1 || !srv.streaming) return;
      const now = performance.now();
      if (!t0) t0 = now;
      const due = Math.min(400, Math.floor((now - t0) / (1000 * srv.frame / srv.rate)) + 1);
      while (srv.frames < due && ws.readyState === 1) { const f = srv.next(); if (ws.onmessage) ws.onmessage(event(f)); }
    };
    const pump = setInterval(ws.pump, 10);
    later(() => { ws.readyState = 1; ws.onopen && ws.onopen({}); }, 0);
    sockets.push(ws); out.push(srv);
    return ws;
  }

  return {
    async run(code) {
      stopSound(); closeAll();
      const prints = [], heard = [], drones = [], servers = [], fetched = [], drawn = {};
      const say = (...a) => prints.push(a.map(x => typeof x === 'object' && x !== null ? (ArrayBuffer.isView(x) ? `[${Array.from(x.slice(0, 12), v => +v.toFixed(4)).join(', ')}${x.length > 12 ? ', … ' + x.length + ' numbers' : ''}]` : JSON.stringify(x)) : String(x)).join(' '));
      const asSound = (x, what) => {
        if (rf.isIQ(x)) throw new Error(what + ' wants a sound (one number per sample). This is IQ: demodulate it first (rf.am, rf.usb, rf.fm...), or use x.i');
        if (!x || typeof x.length !== 'number') throw new Error(what + ' wants a list of numbers');
        return x;
      };
      const api = {
        print: say, console: { log: say, error: say, warn: say },
        band(seconds = 1, center = rf.CENTER) { return rf.bandIQ(+center, 48000, Math.max(0.05, Math.min(4, +seconds || 1))); },
        station(name = 'am') {
          const S = { am: () => rf.bandIQ(7110, 12000, 2), usb: () => rf.bandIQ(7094, 12000, 2.4), fm: () => rf.bandIQ(7121, 12000, 2), cw: () => rf.cwIQ(),
            fading: () => rf.fading(), squelchy: () => rf.squelchy(), clicks: () => rf.testClicks(12000, 2).sig, alarm: () => rf.alarm(),
            same: () => rf.afsk(rf.HEADER) };
          if (!S[name]) throw new Error(`there's no station "${name}": try ${Object.keys(S).join(', ')}`);
          return S[name]();
        },
        spectrum(x) {
          if (!x) throw new Error('spectrum( ) wants a signal');
          const sp = rf.welch(x, 1024);
          drawn.spectrum = sp;
          drawSpectrum(spec, sp, 'loudest ' + kHz(rf.strongest(sp)) + ' kHz');
          return sp;
        },
        waterfall(x, n = 256) {
          const rowsList = Array.isArray(x) ? x : rf.isIQ(x) ? rf.rows(x, n) : rf.rows({ i: x, q: new Float32Array(x.length), rate: x.rate }, n);
          if (!rowsList.length || !rowsList[0] || typeof rowsList[0].length !== 'number') throw new Error('waterfall( ) wants IQ, a sound, or a list of rows (each a list of dB)');
          drawn.waterfall = { rows: rowsList.length, n: rowsList[0].length };
          drawWaterfall(fall, rowsList.slice(-400));
          return rowsList;
        },
        constellation(x) {
          if (!rf.isIQ(x)) throw new Error('constellation( ) wants IQ: something with .i and .q');
          drawn.constellation = x; drawConstellation(cons, x); return x;
        },
        scope(x) { x = asSound(x, 'scope( )'); drawn.scope = x; ww.scope(wave, Float32Array.from(x.slice(0, 1600)), { color: GREEN }); return x; },
        listen(x, rate) {
          x = asSound(x, 'listen( )');
          rate = +(rate || x.rate || 12000);
          if (!(rate >= 3000 && rate <= 192000)) throw new Error('listen( ) needs a rate between 3000 and 192000 samples a second, not ' + rate);
          let pk = 0; for (let k = 0; k < x.length; k++) { const v = Math.abs(x[k]); if (v === v && v > pk) pk = v; }
          const g = pk > 0.95 ? 0.9 / pk : 1, s = Float32Array.from(x, v => (v === v ? v * g : 0));
          heard.push({ samples: s, rate });
          if (!drawn.scope) ww.scope(wave, s.slice(0, Math.round(rate * 0.03)), { color: GREEN });
          if (!audio.muted) handles.push(audio.play(s, rate));
          return s;
        },
        drone(p = {}) {
          const hz = +p.hz, wob = +p.wobble || 0, hiss = Math.max(0, Math.min(1, +p.hiss || 0));
          if (!(hz > 20 && hz < 5000)) throw new Error('drone( ) wants { hz } between 20 and 5000, got ' + p.hz);
          drones.push({ hz, wobble: wob, hiss });
          const n = 48000 * 3, s = new Float32Array(n);
          for (let k = 0; k < n; k++) {
            const t = k / 48000, env = Math.min(1, t * 4, (3 - t) * 4);
            s[k] = env * (0.3 * Math.sin(rf.TAU * hz * t) * (0.6 + 0.4 * Math.sin(rf.TAU * wob * t)) + 0.25 * hiss * rf.noiseAt(k, 9) * 0.5);
          }
          return api.listen(Object.assign(s, { rate: 48000 }));
        },
        fft: rf.fft, rf: WORDS, net: netsim,
        kiwi(path = '/0/SND') {
          if (/^wss?:\/\//.test(path)) {
            if (!live) throw new Error('a real receiver needs the playground\'s "live internet" switch (lessons use the pretend one: kiwi(\'/1234/SND\'))');
            const ws = new WebSocket(path); ws.binaryType = 'arraybuffer'; sockets.push(ws); return ws;
          }
          return fakeSocket(path, servers);
        },
        sleep: ms => new Promise(res => later(() => { sockets.forEach(s => s.pump && s.pump()); res(); }, Math.max(0, Math.min(10000, +ms || 0)))),
        async fetch(url, opts) {
          fetched.push(String(url));
          if (live) return globalThis.fetch(url, opts);
          await new Promise(res => later(res, 20));
          return rf.fakeFetch(url);
        },
      };
      blankAll();
      const done = extra => {
        const out = { prints, output: prints.join('\n'), heard, drones, drawn, sockets: servers, fetched, code, ...extra };
        const bits = [];
        if (drawn.spectrum) bits.push('spectrum: loudest at ' + kHz(rf.strongest(drawn.spectrum)) + ' kHz');
        if (heard.length) bits.push(`heard ${(heard[heard.length - 1].samples.length / heard[heard.length - 1].rate).toFixed(2)} s at ${heard[heard.length - 1].rate} Hz`);
        if (servers.length) bits.push(`socket: ${servers[0].log.length} sent, ${servers[0].frames} frames back`);
        if (fetched.length) bits.push((live ? 'fetched ' : 'fetched (recorded) ') + fetched.length);
        info.textContent = bits.join(' · ') || (extra.ok ? (prints.length || Object.values(drawn).some(Boolean) ? 'it ran' : 'ran: nothing drawn or heard this time') : 'it stopped with a problem: see the console');
        return out;
      };
      const off = await offset();
      let f;
      try { f = new AsyncFunction(...NAMES, wrap(code)); }
      catch (e) { return done({ ok: false, error: friendly(e), fns: {} }); }
      try {
        let timer;
        const fns = await Promise.race([f(...NAMES.map(n => api[n])),
          new Promise((_, no) => { timer = later(() => no(new Error('still waiting after 20 seconds: is something awaiting a message that never comes?')), 20000); })]);
        clearTimeout(timer); timers.delete(timer);
        return done({ ok: true, fns: fns || {} });
      } catch (e) {
        const ln = lineOf(e) - off;
        return done({ ok: false, error: friendly(e), line: ln > 0 && ln <= code.split('\n').length ? ln : undefined, fns: {} });
      }
    },
    stop() { stopSound(); closeAll(); audio.stopAll(); },
    destroy() { stopSound(); closeAll(); },
  };
}

// ------------------------------------------------------------------ the dial: a receiver with no code

const MODES = ['am', 'usb', 'lsb', 'fm', 'cw'];
/** what you'd hear at kHz in a mode: the whole receiver chain, from rf.js (2 s at 12 kHz) */
export function receive(band, kHzDial, mode, seconds = 2) {
  const off = (kHzDial - band.center) * 1000 + (mode === 'cw' ? -700 : 0);
  const width = mode === 'fm' ? 5000 : mode === 'am' ? 4000 : mode === 'cw' ? 1500 : 3500;
  const s = rf.decimate(rf.lowpass(rf.mix(band, off), width, 81), 4);
  const x = mode === 'am' ? rf.am(s) : mode === 'usb' ? rf.usb(s) : mode === 'lsb' ? rf.lsb(s) : mode === 'fm' ? rf.fm(s) : Object.assign(Float32Array.from(s.i), { rate: s.rate });
  return rf.agc(x, s.rate, 0.25);
}
export function dialState(kHzDial, mode) {
  const st = rf.stationNear(kHzDial, 1.2);
  return { kHz: Math.round(kHzDial * 10) / 10, mode, station: st ? st.name : null, stationMode: st ? st.mode : null, right: !!(st && st.mode === mode) };
}

export function dialBench(el, ww, ctx) {
  const { h, audio } = ww;
  const band = rf.bandIQ(rf.CENTER, 48000, 2);
  const rowsList = rf.rows(band, 256).slice(0, 180);
  const fall = h('canvas', { class: 'scope radio-fall radio-dialfall', width: 800, height: 260 });
  const lo = rf.CENTER - 24, hi = rf.CENTER + 24;
  let kHzDial = 7100, mode = 'am', handle = null;
  const readout = h('div', { class: 'radio-freq' });
  const what = h('div', { class: 'readout radio-info' }, 'drag the dial, or click the waterfall');
  const slider = h('input', { type: 'range', min: lo, max: hi, step: 0.1, value: kHzDial, class: 'radio-slider', oninput: e => set(+e.target.value, mode, true) });
  const modeBtns = MODES.map(m => h('button', { class: 'btn ghost small radio-mode', onclick: () => set(kHzDial, m, true) }, m.toUpperCase()));
  const listenBtn = h('button', { class: 'btn small', onclick: () => listen() }, '▶ listen');
  el.replaceChildren(h('div', { class: 'panel-title' }, `the 40 m band: ${lo} to ${hi} kHz`), fall,
    h('div', { class: 'radio-dialrow' }, readout, slider),
    h('div', { class: 'knob-row' }, ...modeBtns, listenBtn), what);
  fall.onclick = e => { const r = fall.getBoundingClientRect(); set(Math.round((lo + (e.clientX - r.left) / r.width * 48) * 10) / 10, mode, true); };
  function draw() {
    drawWaterfall(fall, rowsList);
    const d = fit(fall);
    const g = fall.getContext('2d'), x = (kHzDial - lo) / 48 * fall.width;
    const bw = (mode === 'fm' ? 10 : mode === 'am' ? 8 : 3) / 48 * fall.width;
    g.fillStyle = 'rgba(242,196,106,0.18)';
    if (mode === 'usb') g.fillRect(x, 0, bw, fall.height); else if (mode === 'lsb') g.fillRect(x - bw, 0, bw, fall.height); else g.fillRect(x - bw / 2, 0, bw, fall.height);
    g.strokeStyle = '#f2c46a'; g.lineWidth = 1.5 * d; g.beginPath(); g.moveTo(x, 0); g.lineTo(x, fall.height); g.stroke();
    g.fillStyle = '#949494'; g.font = mono(10 * d); g.textBaseline = 'bottom';
    for (let f = lo + 4; f < hi; f += 8) { g.textAlign = 'center'; g.fillText(String(f), (f - lo) / 48 * fall.width, fall.height - 2 * d); }
  }
  function set(k, m, user) {
    kHzDial = Math.max(lo, Math.min(hi, k)); mode = m;
    slider.value = kHzDial;
    readout.textContent = kHzDial.toFixed(1) + ' kHz';
    modeBtns.forEach((b, j) => b.classList.toggle('on', MODES[j] === mode));
    const s = dialState(kHzDial, mode);
    what.textContent = s.station ? (s.right ? `you're on ${s.station}. press listen.` : `something's here, but it sounds wrong in ${mode.toUpperCase()}: try another mode`) : 'hiss: nothing on this frequency';
    draw();
    if (user && ctx && ctx.report) ctx.report(s);
    return s;
  }
  function listen() {
    handle && handle.stop();
    const x = receive(band, kHzDial, mode);
    if (!audio.muted) handle = audio.play(x, x.rate);
  }
  set(kHzDial, mode, false);
  const parse = code => { const m = /([\d.]+)\s*(am|usb|lsb|fm|cw)?/i.exec(String(code || '')); return m ? [+m[1], (m[2] || mode).toLowerCase()] : [kHzDial, mode]; };
  return {
    async run(code) { const [k, m] = parse(code); return { ok: true, ...set(k, m, false) }; },
    load(code) { const [k, m] = parse(code); set(k, m, true); },
    stop() { handle && handle.stop(); },
    destroy() { handle && handle.stop(); },
  };
}

// ------------------------------------------------------------------ C, with radio.h

export async function runRadioC(ww, code, { mode, seconds = 2 } = {}) {
  mode = mode || (/\bfloat\s+sound\s*\(\s*long\b|#\s*define\s+USE_RENDER\b/.test(code) ? 'audio' : 'main');
  const r = await ww.api('c.run', { code, lang: 'c', mode, seconds, includes: ['tracks/radio/sim'] });
  if (!r || r.ok === undefined) return { ok: false, error: 'the Mac didn\'t answer' };
  if (r.stage === 'compile' || (r.ok === false && r.errors)) {
    const p = compileProblem(r.errors);
    return { ok: false, stage: 'compile', ...p, errors: r.errors, output: tidyClang(r.errors).split('\n').slice(0, 14).join('\n') };
  }
  const res = { ok: !!r.ok, stage: 'run', stdout: r.stdout || '', stderr: r.stderr || '', mode };
  res.output = (r.stdout || '').slice(0, 6000) + (r.stderr ? (r.stdout ? '\n' : '') + r.stderr.slice(0, 1000) : '');
  if (r.timedOut) res.error = 'It ran for 10 seconds without finishing: is there a loop that never ends?';
  else if (!r.ok && !r.wav) res.error = r.status > 128 || r.status < 0 ? 'The program crashed. Often that\'s reading or writing past the end of an array.' : 'main gave back ' + r.status + ' (0 means all went well)';
  if (r.wav) { const w = parseWav(r.wav); if (w) { res.samples = w.samples; res.sr = w.sampleRate; res.sound = measure(w.samples, w.sampleRate); } }
  if (mode === 'audio' && res.ok && !res.samples) res.error = 'No sound came back.';
  if (res.sound && !res.output) res.output = `made ${res.sound.seconds.toFixed(1)} s of sound, loudest ${res.sound.peak.toFixed(2)}`;
  return res;
}
export function cBench(el, ww) {
  const { h, audio } = ww;
  const zoom = h('canvas', { class: 'scope', width: 800, height: 200 });
  const spec = h('canvas', { class: 'scope radio-spec', width: 800, height: 220 });
  const info = h('div', { class: 'readout radio-info' }, 'run a program: what it prints goes in the console; sound shows up here');
  let last = null, handle = null, step = null;
  const play = h('button', { class: 'btn ghost small', disabled: true, onclick: () => { if (last) { handle && handle.stop(); handle = audio.play(last.samples, last.sr); } } }, '▶ play again');
  el.replaceChildren(h('div', { class: 'panel-title' }, 'what came out (clang + radio.h)'), zoom,
    h('div', { class: 'panel-title radio-gap' }, 'its spectrum'), spec, h('div', { class: 'knob-row' }, play), info);
  hint(zoom, 'sound from float sound(long n) shows here'); hint(spec, '');
  return {
    step(s) { step = s; },
    async run(code, s) {
      s = s || step || {};
      const r = await runRadioC(ww, code, { mode: s.mode, seconds: s.seconds || 2 });
      if (r.samples) {
        last = r; play.disabled = false;
        ww.scope(zoom, r.samples.subarray(Math.round(r.sr * 0.3), Math.round(r.sr * 0.3) + 1600), { color: GREEN });
        const sp = rf.welch(Object.assign(r.samples, { rate: r.sr }), 2048);
        const cut = { db: sp.db.slice(0, sp.db.length / 4), hz: sp.hz.slice(0, sp.hz.length / 4) };
        drawSpectrum(spec, cut, 'loudest ' + Math.round(rf.strongest(cut)) + ' Hz');
        info.textContent = `${r.sound.seconds.toFixed(2)} s · loudest ${r.sound.peak.toFixed(2)} · rms ${r.sound.rms.toFixed(2)}`;
        if (!audio.muted) { handle && handle.stop(); handle = audio.play(r.samples, r.sr); }
      } else info.textContent = r.stage === 'compile' ? 'clang couldn\'t compile it yet: the console says why' : r.ok ? 'it ran: what it printed is in the console' : 'it ran, then stopped with a problem';
      return r;
    },
    stop() { handle && handle.stop(); audio.stopAll(); },
    destroy() { handle && handle.stop(); },
  };
}
