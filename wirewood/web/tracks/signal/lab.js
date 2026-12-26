// The lab: the bench of signal's second chapter. It runs your JavaScript the way a page would, with
// two differences that make it a place to measure things:
//
//   - the sound is rendered first (a real Web Audio graph on an OfflineAudioContext, faster than
//     real time) and then played, so the whole of it can be drawn and measured;
//   - time is pretend (deep.js: makeWorld). Timers fire late, by the same amounts every run, and
//     ctx.currentTime is the exact audio clock. Nothing waits for real.
//
// In your code you can use everything a page has for sound and waiting:
//   ctx                            an audio context: createOscillator, createGain, createBiquadFilter,
//                                  createBufferSource, decodeAudioData, destination, currentTime...
//   setTimeout, setInterval, clearTimeout, clearInterval, fetch (three files: kick.wav, snare.wav, hat.wav)
//   print(x, ...) / console.log    note, tone, drum, sound as in the first bench (they join the same mix)
//   play(samples, at)              put a list of samples you computed into the mix
//   busy(ms)                       pretend the page is stuck for a while (a long task)
//   mtof(midi)   SR = 48000
//   page, document                 an empty element on the right to build in, and the document to build with
//   registerProcessor, AudioWorkletProcessor as on the audio thread, and runProcessor(name, seconds, { params, input })
//                                  which calls process( ) for every 128 samples and puts the result in the mix
//   // file: name.js               starts a new file: import and export work between them (modules.js)
//
// What run() gives the checks: everything labRun gives ({ ok, prints, tones, plays, starts, fetched,
// got, replay(f), ... }) plus samples (the rendered sound, a Float32Array), info (analyse), jump
// (biggestJump), rerun() (the same code again, silently: is the piece the same twice?) and fire(element,
// type, init) (let an event happen, silently, and see what it would have played).
//
// A step can ask for more on the right: zoom: true (the sharpest moment, enlarged), grid: 0.25 or
// 'asked' (how late each note was), meters: [[from, to], ...] (levels in dB), seconds (how long the
// world runs, 8 if not said), wants: ['name', ...] (things your code made, for the check to try).
import { analyse } from './dsp.js';
import { activeEnd, biggestJump, dB, drumSound, explain, labRun, lateness, pretendDocument, rmsIn, tapNode } from './deep.js';

const SR = 48000;

/** the sound for one run: a real graph that renders offline, with the world's clock in place of its own */
function realAudio(world, seconds) {
  const OC = globalThis.OfflineAudioContext || globalThis.webkitOfflineAudioContext;
  const real = new OC(1, Math.round(SR * (seconds + 2)), SR);
  const starts = [], keep = new Set();
  let used = false;
  const quiet = name => () => { throw new Error('the lab renders the sound for you when your code is done: no need for ' + name + '( )'); };
  const ctx = new Proxy({}, {
    get(_, p) {
      if (p === 'currentTime') return world.now;
      if (p === 'state') return 'running';
      if (p === 'resume' || p === 'suspend' || p === 'close') return () => Promise.resolve();
      if (p === 'startRendering') return quiet('startRendering');
      if (p === 'decodeAudioData') return (bytes, ok, bad) => {
        const pr = world.hold(real.decodeAudioData(bytes));
        if (ok || bad) pr.then(ok, bad || (() => {}));
        return pr;
      };
      const v = real[p];
      if (typeof v !== 'function') return v;
      return (...a) => {
        const out = v.apply(real, a);
        if (out && typeof out.connect === 'function') { used = true; tapNode(out, world, starts, keep); }
        return out;
      };
    },
    set(_, p, v) { real[p] = v; return true; },
    has(_, p) { return p in real; },
  });
  const buffer = (samples, gain = 1) => {
    const b = real.createBuffer(1, Math.max(1, samples.length), SR), d = b.getChannelData(0);
    for (let i = 0; i < samples.length; i++) { const x = +samples[i] * gain; d[i] = x === x && Math.abs(x) < 1e6 ? x : 0; }
    return b;
  };
  const playBuffer = (b, when) => { used = true; const s = real.createBufferSource(); s.buffer = b; s.connect(real.destination); s.start(Math.max(0, when)); };
  return { ctx, starts, real,
    tone(freq, dur, when, loud) {                               // the first bench's voice: a triangle with a little envelope
      used = true;
      const o = real.createOscillator(), g = real.createGain(), top = 0.3 * loud;
      o.type = 'triangle'; o.frequency.value = freq;
      g.gain.setValueAtTime(0, when); g.gain.linearRampToValueAtTime(top, when + 0.005);
      g.gain.setValueAtTime(top, when + Math.max(0.005, dur - 0.08)); g.gain.linearRampToValueAtTime(0, when + Math.max(0.01, dur));
      o.connect(g); g.connect(real.destination); o.start(when); o.stop(when + dur + 0.02);
    },
    drum(kind, when, loud) { playBuffer(buffer(drumSound(kind), 0.6 * loud), when); },
    play(samples, when) { playBuffer(buffer(samples), when); },
    async render() { return used ? (await real.startRendering()).getChannelData(0) : null; },
  };
}

export function labBench(el, ww, ctx) {
  const { h, audio } = ww;
  const big = h('canvas', { class: 'scope sig-lab-big', width: 800, height: 260 });
  const read = h('div', { class: 'sig-read' });
  const zoomTitle = h('div', { class: 'panel-title' }, 'the sharpest moment');
  const zoom = h('canvas', { class: 'scope sig-lab-zoom', width: 800, height: 200 });
  const zoomBox = h('div', { class: 'sig-lab-box', style: { display: 'none' } }, zoomTitle, zoom);
  const roll = h('div', { class: 'sig-roll sig-lab-roll' });
  const lateTitle = h('div', { class: 'panel-title' }, 'how late each note was');
  const late = h('div', { class: 'sig-late' });
  const lateBox = h('div', { class: 'sig-lab-box', style: { display: 'none' } }, lateTitle, late);
  const pageHolder = h('div');
  const pageBox = h('div', { class: 'sig-pagebox', style: { display: 'none' } }, h('div', { class: 'panel-title' }, 'your page'), pageHolder);
  const waveBox = h('div', {}, h('div', { class: 'panel-title' }, 'the whole sound'), big, read);
  const rollBox = h('div', { class: 'sig-lab-box' }, h('div', { class: 'panel-title' }, 'notes'), roll);
  const quietBox = h('div', { class: 'note-empty', style: { display: 'none' } }, 'no sound in this one: the console has the answer');
  el.replaceChildren(pageBox, waveBox, zoomBox, rollBox, lateBox, quietBox);

  let current = {}, last = null, pretend = null, timers = new Set();

  /** a fresh page for a run: the listeners the last one left are gone with it */
  function freshPage() {
    if (pretend) pretend.clear();
    timers.forEach(clearTimeout); timers.clear();
    const page = h('div', { class: 'sig-page' });
    pageHolder.replaceChildren(page);
    pretend = pretendDocument(document, page);
    return page;
  }
  /** what the words do when someone clicks after the run: play now, print under the editor */
  const live = {
    tone(freq, secs, at, loud) { if (!audio.muted && freq > 0 && secs > 0) audio.tone(freq, secs, { when: audio.now + 0.02 + at, gain: 0.3 * loud }); },
    drum(kind, at, loud) { if (!audio.muted) audio.hit(kind, { when: audio.now + 0.02 + at, gain: 0.5 * loud }); },
    play(samples) { if (!audio.muted) audio.play(samples, SR, { gain: 0.5 }); },
    print(text) { ctx && ctx.print && ctx.print('\n' + text); },
    setTimeout(fn, ms, ...a) { const id = setTimeout(() => { timers.delete(id); fn(...a); }, ms); timers.add(id); return id; },
    clearTimeout(id) { clearTimeout(id); timers.delete(id); },
  };

  /** fit a canvas to the room it has, sharp on any screen; gives back its 2D context and the scale */
  function fit(canvas, cssHeight) {
    const dpr = globalThis.devicePixelRatio || 1, cw = canvas.clientWidth || 400;
    canvas.width = Math.round(cw * dpr); canvas.height = Math.round(cssHeight * dpr);
    const g = canvas.getContext('2d');
    g.setTransform(dpr, 0, 0, dpr, 0, 0);
    g.clearRect(0, 0, cw, cssHeight);
    g.font = '10px ui-monospace, Menlo, monospace';
    return [g, cw, cssHeight];
  }

  function drawWave(s, step) {
    const [g, w, hh] = fit(big, 130);
    const mid = hh / 2 - 5, room = mid - 6;
    g.strokeStyle = 'rgba(255,255,255,0.12)'; g.beginPath(); g.moveTo(0, mid); g.lineTo(w, mid); g.stroke();
    if (!s || !s.length) { g.fillStyle = 'rgba(255,255,255,0.4)'; g.fillText('no sound yet', 10, 18); return; }
    let peak = 0;
    for (let i = 0; i < s.length; i++) if (Math.abs(s[i]) > peak) peak = Math.abs(s[i]);
    const top = Math.max(1, peak), y = v => mid - v / top * room, secs = s.length / SR;
    for (const [a, b] of step.meters || []) {                     // the stretches the meters listen to
      g.fillStyle = 'rgba(255,255,255,0.07)'; g.fillRect(a / secs * w, 0, (b - a) / secs * w, hh - 12);
    }
    for (let x = 0; x < w; x++) {
      const a = Math.floor(x / w * s.length), b = Math.max(a + 1, Math.floor((x + 1) / w * s.length));
      let lo = 1e9, hi = -1e9;
      for (let i = a; i < b && i < s.length; i++) { if (s[i] < lo) lo = s[i]; if (s[i] > hi) hi = s[i]; }
      g.fillStyle = '#f2c46a'; g.fillRect(x, y(hi), 1, Math.max(1, y(lo) - y(hi)));
      if (hi > 1) { g.fillStyle = '#ef6a5b'; g.fillRect(x, y(hi), 1, y(1) - y(hi)); }
      if (lo < -1) { g.fillStyle = '#ef6a5b'; g.fillRect(x, y(-1), 1, y(lo) - y(-1)); }
    }
    if (peak > 1) {                                               // where the speaker stops
      g.strokeStyle = '#ef6a5b'; g.setLineDash([3, 3]);
      for (const v of [1, -1]) { g.beginPath(); g.moveTo(0, y(v)); g.lineTo(w, y(v)); g.stroke(); }
      g.setLineDash([]);
    }
    g.fillStyle = 'rgba(255,255,255,0.45)';
    const every = secs > 12 ? 2 : secs > 3 ? 1 : secs > 1.2 ? 0.5 : 0.1;
    for (let t = 0; t <= secs + 1e-9; t += every) {
      const x = t / secs * w, label = (+t.toFixed(1)) + (t === 0 ? ' s' : '');
      g.fillRect(Math.min(w - 1, x), hh - 12, 1, 3);
      g.fillText(label, Math.min(w - g.measureText(label).width - 1, x + 3), hh - 2);
    }
  }

  function drawZoom(s, j) {
    const [g, w, hh] = fit(zoom, 100);
    if (!s || !s.length) return;
    const half = 120, a = j.at - half, n = half * 2;
    let top = 0.05;
    for (let i = 0; i <= n; i++) { const v = Math.abs(s[a + i] || 0); if (v > top) top = v; }
    const x = i => i / n * w, y = v => hh / 2 - v / top * (hh / 2 - 8);
    g.strokeStyle = 'rgba(255,255,255,0.12)'; g.beginPath(); g.moveTo(0, hh / 2); g.lineTo(w, hh / 2); g.stroke();
    g.strokeStyle = '#f2c46a'; g.lineWidth = 1.5; g.beginPath();
    for (let i = 0; i <= n; i++) { const v = s[a + i] || 0; i ? g.lineTo(x(i), y(v)) : g.moveTo(x(i), y(v)); }
    g.stroke();
    g.fillStyle = '#f2c46a';
    for (let i = 0; i <= n; i += 4) g.fillRect(x(i) - 1, y(s[a + i] || 0) - 1, 2, 2);
    g.strokeStyle = '#ffffff'; g.lineWidth = 2; g.beginPath();           // the jump itself
    g.moveTo(x(half - 1), y(s[j.at - 1] || 0)); g.lineTo(x(half), y(s[j.at] || 0)); g.stroke();
    g.fillStyle = 'rgba(255,255,255,0.45)'; g.fillText('5 ms across', 6, hh - 4);
  }

  function drawRoll(r) {
    roll.replaceChildren();
    const bars = [...r.tones.filter(t => t.freq > 0).map(t => ({ at: t.at, dur: t.dur, freq: t.freq, loud: t.loud, drum: t.drum })),
      ...r.starts.map(e => ({ at: e.at, dur: Math.min(0.4, (e.end < Infinity ? e.end - e.at : e.dur) || 0.15), freq: e.freq || 0, loud: 1,
        drum: e.kind === 'osc' ? '' : 'a sample' }))];
    if (!bars.length) { roll.append(h('div', { class: 'note-empty' }, r.plays.length ? 'a sound you computed yourself' : 'no notes yet')); return; }
    const end = Math.max(...bars.map(t => t.at + t.dur), 0.5);
    const pitched = bars.filter(t => t.freq > 0 && !t.drum).map(t => t.freq);
    const lo = Math.min(...pitched), hi = Math.max(...pitched);
    for (const t of bars.slice(0, 600)) {
      const y = t.drum ? 95 : hi === lo ? 50 : 88 - (Math.log2(t.freq / lo) / Math.log2(hi / lo)) * 80;
      roll.append(h('div', { class: 'note-bar' + (t.drum ? ' sig-drum' : ''), title: (t.drum || Math.round(t.freq) + ' Hz') + ' at ' + t.at.toFixed(3) + ' s', style: {
        left: (t.at / end * 100) + '%', width: Math.max(0.8, t.dur / end * 100) + '%', top: y + '%', opacity: 0.35 + 0.65 * t.loud } }));
    }
  }

  function drawLate(r, grid) {
    const l = lateness(r.starts.length ? r.starts : r.tones, grid), worst = Math.max(0, ...l), top = Math.max(0.05, worst);
    lateTitle.textContent = 'how late each note was, against ' + (grid === 'asked' ? 'the time it was scheduled for' : 'a perfect ' + grid + ' s grid')
      + (l.length ? ': worst ' + (worst * 1000).toFixed(worst < 0.0005 ? 0 : 1) + ' ms' : '');
    late.replaceChildren(...l.slice(0, 200).map(x => h('div', { class: 'sig-late-bar' + (x > 0.0005 ? ' on' : ''), title: (x * 1000).toFixed(1) + ' ms',
      style: { height: Math.max(3, x / top * 100) + '%' } })));
    if (!l.length) late.append(h('div', { class: 'note-empty' }, 'nothing started yet'));
  }

  function draw(r, step) {
    const s = r.samples;
    drawWave(s, step);
    const bits = [];
    if (s) {
      bits.push((s.length / SR).toFixed(2) + ' s', 'peak ' + r.info.peak.toFixed(2) + (r.info.peak > 1.001 ? ' (over 1: it clips)' : ''),
        'sharpest jump ' + r.jump.jump.toFixed(3));
      for (const [a, b] of step.meters || []) bits.push(a + ' to ' + b + ' s: ' + dB(rmsIn(s, a, b) * Math.SQRT2).toFixed(1) + ' dB');
    }
    const n = r.tones.length + r.starts.length;
    if (n) bits.push(n + (n === 1 ? ' note' : ' notes'));
    read.textContent = bits.join('  ·  ');
    zoomBox.style.display = step.zoom && s ? '' : 'none';
    if (step.zoom && s) {
      zoomTitle.textContent = 'the sharpest moment: a jump of ' + r.jump.jump.toFixed(3) + ' in one sample, at ' + (r.jump.at / SR).toFixed(3) + ' s';
      drawZoom(s, r.jump);
    }
    drawRoll(r);
    lateBox.style.display = step.grid ? '' : 'none';
    if (step.grid) drawLate(r, step.grid);
    const built = r.page && r.page.childNodes.length > 0;
    pageBox.style.display = built ? '' : 'none';
    waveBox.style.display = s || (n && !built) ? '' : 'none';
    rollBox.style.display = n ? '' : 'none';
    quietBox.style.display = s || n || built ? 'none' : '';
  }

  async function exec(code, step, dry) {
    const seconds = Math.max(1, Math.min(30, +step.seconds || 8));
    let lost = null;
    const onLost = e => { lost = lost || e.reason || new Error('a promise failed'); e.preventDefault(); };
    addEventListener('unhandledrejection', onLost);
    let r;
    const page = dry ? h('div', { class: 'sig-page' }) : freshPage(), doc = dry ? pretendDocument(document, page) : pretend;
    try {
      r = await labRun(code, { wants: step.wants || [], seconds, host: w => realAudio(w, seconds), page, document: doc.document, live: dry ? null : live });
      for (let i = 0; i < 2; i++) await new Promise(res => setTimeout(res, 0));     // a lost promise speaks up a moment later
    } finally { removeEventListener('unhandledrejection', onLost); }
    if (lost && r.ok) {
      r.lost = explain(lost).message;
      r.prints.push('✗ a promise failed and nobody was listening (no await, no catch): ' + explain(lost).error);
      r.output = r.prints.join('\n');
    }
    let s = null;
    try { s = await r.audio.render(); } catch (e) { r.prints.push('✗ the sound could not be rendered: ' + (e && e.message || e)); r.output = r.prints.join('\n'); }
    const end = s ? activeEnd(s) : 0;
    r.samples = end ? s.subarray(0, Math.min(s.length, end + 2400)) : null;
    r.info = analyse(r.samples);
    r.jump = biggestJump(r.samples);
    r.rerun = () => exec(code, step, true);
    r.press = (key, init) => r.replay(() => doc.mine.filter(m => m.type === 'keydown').forEach(m => m.fn.call(doc.document, new KeyboardEvent('keydown', { key, ...init }))));
    if (dry) doc.clear();
    if (!dry) {
      last = r;
      draw(r, step);
      if (r.samples && !audio.muted) audio.play(r.samples, SR, { gain: 0.5 });
    }
    return r;
  }

  const onResize = () => { if (last) draw(last, current); };
  addEventListener('resize', onResize);

  return {
    step(s) {
      current = s || {}; last = null;
      pageBox.style.display = zoomBox.style.display = lateBox.style.display = rollBox.style.display = quietBox.style.display = 'none';
      waveBox.style.display = '';
      drawWave(null, current); read.textContent = 'run the code and the whole of its sound is drawn here';
    },
    async run(code, step) { audio.stopAll(); current = step || current; return exec(code, current, false); },
    stop() { audio.stopAll(); },
    destroy() { audio.stopAll(); if (pretend) pretend.clear(); timers.forEach(clearTimeout); removeEventListener('resize', onResize); },
  };
}
