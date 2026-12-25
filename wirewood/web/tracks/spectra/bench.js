// spectra's benches:
//   lab    runs your JavaScript (lab.js) and draws what you showed: waves, spectra, spectrograms,
//          a scrolling waterfall, impulse responses, pictures, a filter's poles and zeros; plays what you play
//   leak   a sine, a window and 64 bins: slide the frequency between bins and watch it leak
//   c      your C through clang on the Mac: what it printed (as bars, when it's bins) or the sound it made
import { runLab } from './lab.js';
import * as D from './dsp.js';
import { runC, overview } from '../iron/cbench.js';
import { numbers } from '../iron/clang.js';

export const COLOR = '#9fd3e6';
const FLOOR = -90;                     // dB: anything quieter is drawn as nothing

/** the default spectrogram colours: night, then sea, then the track's ice blue, then white */
export function iceColour(level) {          // level 0..1
  const stops = [[10, 14, 20], [24, 52, 92], [60, 140, 170], [159, 211, 230], [250, 252, 255]];
  const t = Math.max(0, Math.min(1, level)) * (stops.length - 1), i = Math.min(stops.length - 2, Math.floor(t)), f = t - i;
  return stops[i].map((a, j) => Math.round(a + (stops[i + 1][j] - a) * f));
}

/** a CSS colour string -> [r, g, b] (through a 1-pixel canvas) */
function cssRGB(str) {
  const c = cssRGB.c || (cssRGB.c = document.createElement('canvas').getContext('2d', { willReadFrequently: true }));
  c.clearRect(0, 0, 1, 1); c.fillStyle = '#000'; c.fillStyle = String(str); c.fillRect(0, 0, 1, 1);
  const d = c.getImageData(0, 0, 1, 1).data;
  return [d[0], d[1], d[2]];
}

/** a function that turns dB (FLOOR..0) into [r,g,b], using yours (dB -> CSS colour) when you give one */
function palette(colour) {
  const memo = new Map();
  return dB => {
    const k = Math.max(FLOOR, Math.min(0, Math.round(dB)));
    if (!memo.has(k)) {
      let rgb = iceColour((k - FLOOR) / -FLOOR);
      if (typeof colour === 'function') { try { rgb = cssRGB(colour(k)); } catch (e) { rgb = [255, 0, 80]; } }
      memo.set(k, rgb);
    }
    return memo.get(k);
  };
}

/** frames (lists of magnitudes, or dB) -> columns of dB relative to the loudest, FLOOR..0 */
function toDb(frames, isDb) {
  let top = -Infinity;
  const cols = frames.map(fr => Array.from(fr, v => { const d = isDb ? +v : D.db(+v); if (d > top) top = d; return d; }));
  if (!isFinite(top)) top = 0;
  return cols.map(c => c.map(d => (isFinite(d) ? d - top : FLOOR)));
}

function grid(g, w, hh) {
  g.strokeStyle = 'rgba(255,255,255,0.07)'; g.lineWidth = 1;
  for (let i = 1; i < 4; i++) { g.beginPath(); g.moveTo(0, hh * i / 4 + 0.5); g.lineTo(w, hh * i / 4 + 0.5); g.stroke(); }
}
function label(g, text, x, y, align = 'left', color = 'rgba(228,228,228,0.75)') {
  const k = g.canvas.clientWidth ? g.canvas.width / g.canvas.clientWidth : 1.4;     // about 12 screen pixels, however wide the bench is
  g.font = Math.round(Math.min(20, 12 * k)) + 'px Plex, ui-monospace, Menlo, monospace'; g.fillStyle = color; g.textAlign = align; g.fillText(text, x, y);
}

export function drawSpectrum(canvas, m, { sr = 0, N = 0, top = 0, linear = false, color = COLOR } = {}) {
  const g = canvas.getContext('2d'), w = canvas.width, hh = canvas.height - 26;
  g.clearRect(0, 0, canvas.width, canvas.height); grid(g, w, hh);
  if (!m || !m.length) return;
  let bins = m.length;
  if (top && sr && N) bins = Math.max(2, Math.min(bins, Math.floor(top * N / sr) + 1));
  let max = 0;
  for (let k = 0; k < bins; k++) max = Math.max(max, Math.abs(m[k]));
  const yOf = v => (linear ? hh - (max > 0 ? Math.abs(v) / max : 0) * (hh - 4) : hh - Math.max(0, (D.db(v) - D.db(max || 1e-10) - FLOOR) / -FLOOR) * (hh - 4));
  g.fillStyle = color;
  if (bins <= w / 2) {
    const bw = w / bins;
    for (let k = 0; k < bins; k++) { const y = yOf(m[k]); g.fillRect(k * bw + bw * 0.15, y, Math.max(1, bw * 0.7), hh - y); }
  } else {
    for (let x = 0; x < w; x++) {
      const a = Math.floor(x * bins / w), b = Math.max(a + 1, Math.floor((x + 1) * bins / w));
      let v = 0; for (let k = a; k < b && k < bins; k++) v = Math.max(v, Math.abs(m[k]));
      const y = yOf(v); g.fillRect(x, y, 1, hh - y);
    }
  }
  // the axis: hertz when we know them, bins when we don't
  const pk = D.peakBin(Array.from(m.slice(0, bins), Math.abs), 1);
  const hz = k => (sr && N ? Math.round(k * sr / N) + ' Hz' : 'bin ' + k);
  label(g, sr && N ? '0 Hz' : 'bin 0', 2, canvas.height - 4);
  label(g, hz(bins - 1), w - 2, canvas.height - 4, 'right');
  label(g, 'loudest: ' + (sr && N ? `bin ${pk} ≈ ${hz(pk)}` : 'bin ' + pk) + (linear ? '' : ' · height in dB'), w / 2, canvas.height - 4, 'center', COLOR);
}

export function drawGram(canvas, frames, { colour, db: isDb = false, top = 0, sr = D.SR, N = 0 } = {}, upto = Infinity) {
  const g = canvas.getContext('2d'), w = canvas.width, hh = canvas.height;
  g.fillStyle = '#0a0e14'; g.fillRect(0, 0, w, hh);
  if (!frames || !frames.length) return;
  const cols = toDb(frames, isDb), pal = palette(colour);
  let bins = cols[0].length;
  const n = N || (bins - 1) * 2;
  if (top && !isDb) bins = Math.max(2, Math.min(bins, Math.floor(top * n / sr) + 1));
  const F = Math.min(cols.length, upto);
  const img = g.createImageData(w, hh);
  for (let x = 0; x < w; x++) {
    const f = Math.floor(x * cols.length / w);
    if (f >= F) continue;
    const col = cols[f];
    for (let y = 0; y < hh; y++) {
      const a = Math.floor((hh - 1 - y) * bins / hh), b = Math.max(a + 1, Math.floor((hh - y) * bins / hh));
      let v = FLOOR; for (let k = a; k < b; k++) if (col[k] > v) v = col[k];
      const [r, gg, bb] = pal(v), o = (y * w + x) * 4;
      img.data[o] = r; img.data[o + 1] = gg; img.data[o + 2] = bb; img.data[o + 3] = 255;
    }
  }
  g.putImageData(img, 0, 0);
}

export function drawIR(canvas, h) {
  const p = D.peakAbs(h) || 1;
  overview(canvas, Float32Array.from(h, v => v / p), COLOR);
  const g = canvas.getContext('2d');
  label(g, `${h.length} samples · ${(h.length / D.SR * 1000).toFixed(1)} ms`, canvas.width - 4, 20, 'right');
}

export function drawPicture(canvas, rows) {
  const g = canvas.getContext('2d'), w = canvas.width, hh = canvas.height;
  g.fillStyle = '#0a0e14'; g.fillRect(0, 0, w, hh);
  const R = rows.length, C = rows[0].length;
  let max = 0; for (const r of rows) for (const v of r) max = Math.max(max, Math.abs(v));
  const cw = w / C, ch = hh / R;
  for (let r = 0; r < R; r++) for (let c = 0; c < C; c++) {
    const v = max ? Math.abs(rows[r][c]) / max : 0, [a, b, d] = iceColour(v > 0 ? Math.max(0, 1 + D.db(v) / 50) : 0);   // 50 dB from dark to white
    g.fillStyle = `rgb(${a},${b},${d})`; g.fillRect(c * cw, hh - (r + 1) * ch, Math.ceil(cw) - (cw > 6 ? 1 : 0), Math.ceil(ch) - (ch > 6 ? 1 : 0));
  }
}

/** zeros (rings) and poles (crosses) around the unit circle; 0 Hz is at the right, SR / 2 at the left */
export function drawZplane(canvas, { zeros = [], poles = [] } = {}) {
  const g = canvas.getContext('2d'), w = canvas.width, hh = canvas.height;
  g.clearRect(0, 0, w, hh);
  let far = 1;
  for (const [re, im] of [...zeros, ...poles]) far = Math.max(far, Math.min(2.5, Math.hypot(re, im)));
  const R = (hh / 2 - 28) / far, cx = w / 2, cy = hh / 2;
  g.strokeStyle = 'rgba(255,255,255,0.12)'; g.lineWidth = 1;
  g.beginPath(); g.moveTo(cx - R * far - 16, cy + 0.5); g.lineTo(cx + R * far + 16, cy + 0.5); g.moveTo(cx + 0.5, 8); g.lineTo(cx + 0.5, hh - 8); g.stroke();
  g.strokeStyle = 'rgba(159,211,230,0.55)'; g.lineWidth = 2;
  g.beginPath(); g.arc(cx, cy, R, 0, 2 * Math.PI); g.stroke();
  g.lineWidth = 3;
  for (const [re, im] of zeros) { g.strokeStyle = COLOR; g.beginPath(); g.arc(cx + re * R, cy - im * R, 8, 0, 2 * Math.PI); g.stroke(); }
  for (const [re, im] of poles) {
    const x = cx + re * R, y = cy - im * R;
    g.strokeStyle = Math.hypot(re, im) >= 1 ? '#e0896f' : '#f4f4f4';
    g.beginPath(); g.moveTo(x - 8, y - 8); g.lineTo(x + 8, y + 8); g.moveTo(x + 8, y - 8); g.lineTo(x - 8, y + 8); g.stroke();
  }
  label(g, '0 Hz', cx + R + 12, cy - 8);
  label(g, 'SR / 2', cx - R - 12, cy - 8, 'right');
  label(g, 'SR / 4', cx + 8, cy - R - 8);
  label(g, 'o zero: silence there · x pole: a ring there (orange: outside, it blows up)', w / 2, hh - 6, 'center', COLOR);
}

/** the bench's own ears: a spectrum of (the start of) a sound */
export function earSpectrum(x) {
  let n = 2;
  while (n * 2 <= Math.min(16384, x.length)) n *= 2;               // the biggest power of two that fits
  const w = D.hann(n), f = new Float64Array(n);
  for (let i = 0; i < n && i < x.length; i++) f[i] = x[i] * w[i];
  return { m: D.mags(D.fft(f)), N: n };
}

function panel(h, title, canvas, extra) {
  const t = h('div', { class: 'panel-title' }, title);
  const box = h('div', { class: 'spx-panel', style: { display: 'none' } }, t, canvas, extra || null);
  box.title_ = t;
  return box;
}

// ------------------------------------------------------------------ lab

export function labBench(el, ww, ctx) {
  const { h, audio, scope } = ww;
  const cv = (hgt, cls = 'scope spx-c') => h('canvas', { class: cls, width: 800, height: hgt });
  const waveC = cv(150), specC = cv(190), gramC = cv(240, 'scope spx-c spx-gram'), irC = cv(120), picC = cv(180, 'scope spx-c spx-gram'), zC = cv(300);
  const P = { wave: panel(h, 'the sound', waveC), spectrum: panel(h, 'its spectrum', specC), gram: panel(h, 'spectrogram', gramC),
    ir: panel(h, 'impulse response', irC), picture: panel(h, 'picture', picC), zplane: panel(h, 'the z-plane', zC) };
  const empty = h('div', { class: 'spx-empty' }, 'run some code: what you show( ), spectrum( ), gram( ) or play( ) appears here');
  let lastPlay = null, handle = null, raf = 0;
  const again = h('button', { class: 'btn ghost small', disabled: true, onclick: () => lastPlay && playIt(...lastPlay) }, '▶ play again');
  el.replaceChildren(empty, P.zplane, P.wave, P.spectrum, P.gram, P.picture, P.ir, h('div', { class: 'knob-row' }, again));

  function playIt(x, gain, then) {
    lastPlay = [x, gain, then]; again.disabled = false;
    if (audio.muted) return;
    handle && handle.stop();
    handle = audio.play(Float32Array.from(x, v => v * gain), D.SR);
    if (then) then(audio.now);
  }
  function showPanel(k, title) { P[k].style.display = ''; if (title) P[k].title_.textContent = title; empty.style.display = 'none'; }

  const ui = {
    draw(kind, d) {
      if (kind === 'wave') {
        const x = d.x;
        showPanel('wave', `the sound · ${x.length} samples · ${(x.length / D.SR).toFixed(3)} s`);
        const p = Math.max(1, D.peakAbs(x)), xs = Float32Array.from(x, v => v / p);
        if (x.length <= 2400) scope(waveC, xs, { color: COLOR });
        else overview(waveC, xs, COLOR);
        if (d.spectrum !== false && !shownNow.spectrum) {
          const e = earSpectrum(x);
          showPanel('spectrum', 'its spectrum (heard by the bench\'s own FFT)');
          drawSpectrum(specC, e.m, { sr: D.SR, N: e.N, top: d.top || 5000 });
          autoSpec = true;
        }
      } else if (kind === 'spectrum') {
        showPanel('spectrum', d.title || 'your spectrum · ' + d.m.length + ' bins');
        drawSpectrum(specC, d.m, { sr: d.sr || (d.N ? D.SR : 0), N: d.N || 0, top: d.top || 0, linear: !!d.linear });
        autoSpec = false;
      } else if (kind === 'gram') {
        showPanel('gram', `spectrogram · ${d.frames.length} frames × ${d.frames[0].length} ${d.db ? 'bands' : 'bins'} · time →, frequency ↑`);
        drawGram(gramC, d.frames, d);
      } else if (kind === 'waterfall') {
        showPanel('gram', `waterfall · ${d.frames.length} frames, scrolling as it plays`);
        startWaterfall(d);
      } else if (kind === 'ir') {
        showPanel('ir', 'impulse response'); drawIR(irC, d.h);
      } else if (kind === 'zplane') {
        const out = d.poles.some(([re, im]) => Math.hypot(re, im) >= 1);
        showPanel('zplane', `the z-plane · ${d.zeros.length} zero${d.zeros.length === 1 ? '' : 's'} (o), ${d.poles.length} pole${d.poles.length === 1 ? '' : 's'} (x) · ${out ? 'a pole is on or outside the circle: unstable' : 'every pole inside the circle: stable'}`);
        drawZplane(zC, d);
      } else if (kind === 'picture') {
        showPanel('picture', `picture · ${d.grid[0].length} columns (time →) × ${d.grid.length} rows (partials ↑)`); drawPicture(picC, d.grid);
      }
      shownNow[kind] = true;
    },
    play(x, gain) { pendingPlay = [x, gain]; },
  };
  let shownNow = {}, autoSpec = false, pendingPlay = null, wf = null;

  function startWaterfall(d) {
    cancelAnimationFrame(raf);
    const hop = d.hop || 256, total = d.frames.length;
    if (audio.muted) { drawGram(gramC, d.frames, d); return; }
    wf = { d, hop, total, start: 0 };
    drawGram(gramC, d.frames, d, 0);
  }
  function tickWaterfall() {
    if (!wf) return;
    const done = Math.floor((audio.now - wf.start) * D.SR / wf.hop);
    // scroll: the newest frame at the right edge, the last 120 frames visible
    const vis = 120, from = Math.max(0, done - vis), slice = wf.d.frames.slice(from, Math.min(wf.total, done));
    if (slice.length) drawGram(gramC, slice.length < vis ? [...Array(vis - slice.length).fill(slice[0].map(() => 0)), ...slice] : slice, wf.d);
    if (done < wf.total + 2) raf = requestAnimationFrame(tickWaterfall); else { drawGram(gramC, wf.d.frames, wf.d); wf = null; }
  }

  function hideAll() { for (const p of Object.values(P)) p.style.display = 'none'; empty.style.display = ''; }

  return {
    async run(code) {
      cancelAnimationFrame(raf); wf = null; handle && handle.stop();
      shownNow = {}; autoSpec = false; pendingPlay = null;
      hideAll();
      const r = runLab(code, ui);
      if (!r.ok) { if (!Object.keys(shownNow).length) hideAll(); return r; }
      if (pendingPlay) {
        playIt(pendingPlay[0], pendingPlay[1], wf ? t0 => { wf.start = t0; raf = requestAnimationFrame(tickWaterfall); } : null);
        if (pendingPlay[0].length && D.peakAbs(pendingPlay[0]) > 1) r.output += (r.output ? '\n' : '') + `(it went past 1, up to ${D.peakAbs(pendingPlay[0]).toFixed(2)}: I turned it down so it doesn't clip)`;
      }
      if (!r.output && !Object.keys(shownNow).length && !r.played.length) r.output = '✓ ran (nothing printed, shown or played)';
      return r;
    },
    stop() { cancelAnimationFrame(raf); wf = null; handle && handle.stop(); audio.stopAll(); },
    destroy() { cancelAnimationFrame(raf); wf = null; handle && handle.stop(); },
  };
}

// ------------------------------------------------------------------ leak: a window toy

export const LEAK_N = 64;
const WINDOWS = { rect: D.rect, hann: D.hann, blackman: D.blackman };
/** the spectrum of a sine at `bin` (can be between bins) through a window, and how loud the far bins are */
export function leakage(bin, win = 'rect', N = LEAK_N) {
  const w = (WINDOWS[win] || D.rect)(N), x = new Float64Array(N);
  for (let n = 0; n < N; n++) x[n] = Math.sin(2 * Math.PI * bin * n / N) * w[n];
  const m = D.mags(D.fft(x)), top = Math.max(...m);
  let far = -300;
  for (let k = 0; k < m.length; k++) if (Math.abs(k - bin) >= 4) far = Math.max(far, D.db(m[k] / top, 1e-15));
  return { x, w, m, far };
}

export function leakBench(el, ww, ctx) {
  const { h, audio } = ww;
  const st = { bin: 10, window: 'rect' };
  const top = h('canvas', { class: 'scope spx-c', width: 800, height: 150 });
  const bot = h('canvas', { class: 'scope spx-c', width: 800, height: 210 });
  const readout = h('div', { class: 'readout spx-readout' });
  const slider = h('input', { type: 'range', min: 6, max: 16, step: 0.05, value: st.bin, class: 'spx-slider',
    oninput: e => { st.bin = +e.target.value; draw(); ctx.report(state()); } });
  const binVal = h('b', {}, '');
  const wins = h('div', { class: 'spx-wins' });
  const play = h('button', { class: 'btn ghost small', onclick: () => {
    if (audio.muted) return;
    const f = st.bin * D.SR / LEAK_N / 8, w = WINDOWS[st.window](24000), s = new Float32Array(24000);
    for (let n = 0; n < s.length; n++) s[n] = 0.4 * Math.sin(2 * Math.PI * f * n / D.SR) * (st.window === 'rect' ? 1 : w[n]);
    audio.play(s, D.SR);
  } }, '▶ hear it (an octave of octaves lower)');
  el.replaceChildren(
    h('div', { class: 'panel-title' }, `one frame: ${LEAK_N} samples of a sine, times the window (dim line)`), top,
    h('div', { class: 'spx-controls' }, h('label', {}, 'cycles in the frame ', binVal), slider, wins),
    h('div', { class: 'panel-title', style: { marginTop: '10px' } }, `its ${LEAK_N / 2 + 1} bins, in dB (0 at the top, ${-120} at the bottom)`), bot, readout,
    h('div', { class: 'knob-row' }, play));
  const state = () => ({ ...st, far: leakage(st.bin, st.window).far, frac: Math.abs(st.bin - Math.round(st.bin)) });
  function draw() {
    const L = leakage(st.bin, st.window);
    binVal.textContent = st.bin.toFixed(2);
    slider.value = st.bin;
    wins.replaceChildren(...Object.keys(WINDOWS).map(k => h('button', { class: 'btn small' + (k === st.window ? '' : ' ghost'), onclick: () => { st.window = k; draw(); ctx.report(state()); } }, k)));
    // the frame
    const g = top.getContext('2d'), W = top.width, H = top.height;
    g.clearRect(0, 0, W, H);
    g.strokeStyle = 'rgba(255,255,255,0.12)'; g.beginPath(); g.moveTo(0, H / 2); g.lineTo(W, H / 2); g.stroke();
    g.strokeStyle = 'rgba(159,211,230,0.35)'; g.lineWidth = 2; g.beginPath();
    for (let n = 0; n < LEAK_N; n++) { const X = n / (LEAK_N - 1) * W, Y = H / 2 - L.w[n] * (H / 2 - 8); n ? g.lineTo(X, Y) : g.moveTo(X, Y); }
    g.stroke();
    g.strokeStyle = 'rgba(159,211,230,0.25)'; g.lineWidth = 1; g.beginPath();
    for (let n = 0; n < LEAK_N; n++) { const X = n / (LEAK_N - 1) * W, Y = H / 2 - L.x[n] * (H / 2 - 8); n ? g.lineTo(X, Y) : g.moveTo(X, Y); }
    g.stroke();
    g.fillStyle = COLOR;
    for (let n = 0; n < LEAK_N; n++) { const X = n / (LEAK_N - 1) * W, Y = H / 2 - L.x[n] * (H / 2 - 8); g.fillRect(X - 3, Y - 3, 6, 6); }
    // the bins
    const b = bot.getContext('2d'), BW = bot.width, BH = bot.height - 26, top0 = Math.max(...L.m);
    b.clearRect(0, 0, BW, bot.height); grid(b, BW, BH);
    const bw = BW / L.m.length;
    for (let k = 0; k < L.m.length; k++) {
      const d = Math.max(-120, D.db(L.m[k] / top0, 1e-15)), y = BH - (d + 120) / 120 * (BH - 4);
      b.fillStyle = Math.abs(k - st.bin) >= 4 ? '#e0896f' : COLOR;
      b.fillRect(k * bw + bw * 0.15, y, bw * 0.7, BH - y);
    }
    label(b, 'bin 0', 2, bot.height - 4); label(b, 'bin ' + (LEAK_N / 2), BW - 2, bot.height - 4, 'right');
    label(b, 'orange: bins 4 or more away from the tone', BW / 2, bot.height - 4, 'center', '#e0896f');
    const far = L.far < -200 ? 'nothing at all (below −200 dB)' : `${L.far.toFixed(0)} dB`;
    readout.textContent = `window: ${st.window} · loudest far bin: ${far}`;
  }
  draw();
  if (typeof requestAnimationFrame === "function") requestAnimationFrame(() => draw());   // again once laid out, so the labels get their size right
  return {
    run: async code => { if (code && /^\s*\{/.test(code)) { try { Object.assign(st, JSON.parse(code)); } catch (e) {} } draw(); const s = state(); return { ok: true, output: `${s.bin.toFixed(2)} cycles, ${s.window} window: far bins ${s.far < -200 ? 'silent' : s.far.toFixed(0) + ' dB'}`, ...s }; },
    load(v) { try { Object.assign(st, JSON.parse(v)); } catch (e) {} draw(); ctx.report(state()); },
    stop() {}, destroy() {},
  };
}

// ------------------------------------------------------------------ c: clang on the Mac

/** "k value" lines a program printed -> [[k, value], ...] */
export function binLines(stdout) {
  const out = [];
  for (const l of String(stdout || '').split('\n')) { const m = l.trim().match(/^(-?\d+)[\s:,]+(-?\d+(?:\.\d+)?(?:e[-+]?\d+)?)\b/i); if (m) out.push([+m[1], +m[2]]); }
  return out;
}

export function cBench(el, ww, ctx) {
  const { h, audio, scope } = ww;
  const waveC = h('canvas', { class: 'scope spx-c', width: 800, height: 150 }), specC = h('canvas', { class: 'scope spx-c', width: 800, height: 190 });
  const P = { wave: panel(h, 'the sound your C made', waveC), spectrum: panel(h, 'spectrum', specC) };
  const info = h('div', { class: 'readout spx-readout' }, 'run your C: what it prints goes in the console; bins it prints are drawn here, sound is drawn and played');
  let last = null, handle = null, step = {};
  const again = h('button', { class: 'btn ghost small', disabled: true, onclick: () => { if (last) { handle && handle.stop(); handle = audio.play(last.samples, last.sr); } } }, '▶ play again');
  el.replaceChildren(P.wave, P.spectrum, info, h('div', { class: 'knob-row' }, again));
  return {
    step(s) { step = s; },
    async run(code, s) {
      s = s || step || {};
      P.wave.style.display = P.spectrum.style.display = 'none';
      const r = await runC(ww, code, { lang: 'c', mode: s.mode, seconds: s.seconds || 1 });
      r.bins = binLines(r.stdout);
      r.nums = numbers(r.stdout);
      if (r.samples) {
        last = r; again.disabled = false;
        P.wave.style.display = ''; P.spectrum.style.display = '';
        overview(waveC, r.samples, COLOR);
        const e = earSpectrum(r.samples);
        P.spectrum.title_.textContent = 'its spectrum (heard by the bench\'s FFT, in JavaScript)';
        drawSpectrum(specC, e.m, { sr: r.sr, N: e.N, top: 4000 });
        info.textContent = `${r.sound.seconds.toFixed(2)} s · loudest ${r.sound.peak.toFixed(2)}`;
        if (!audio.muted) { handle && handle.stop(); handle = audio.play(r.samples, r.sr); }
      } else if (r.bins.length >= 4) {
        P.spectrum.style.display = '';
        P.spectrum.title_.textContent = `the ${r.bins.length} bins your program printed`;
        const m = []; for (const [k, v] of r.bins) if (k >= 0 && k < 4096) m[k] = Math.abs(v);
        drawSpectrum(specC, Array.from(m, v => v || 0), { linear: true });
        info.textContent = 'bars: the numbers your program printed, one per bin';
      } else if (r.stage === 'compile') info.textContent = 'clang couldn\'t compile it yet: the console says why';
      else info.textContent = r.ok ? 'it ran: what it printed is in the console' : 'it ran, then stopped with a problem';
      return r;
    },
    stop() { handle && handle.stop(); audio.stopAll(); },
    destroy() { handle && handle.stop(); },
  };
}
