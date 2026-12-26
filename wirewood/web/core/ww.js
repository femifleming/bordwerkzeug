// ww: what every page and every track can use. Small on purpose: read it, it's how the app works.
//
//   ww.api(name, args)        ask the Mac (the Swift shell) to do something: compile C, run gforth...
//   ww.audio                  play sound: tones, buffers you computed, WAV files
//   ww.h(tag, attrs, ...kids) make HTML elements from JavaScript
//   ww.progress               what you've finished, your sparks and your streak
//   ww.toast(text)            a little message in the corner

// ------------------------------------------------------------------ the Mac

export async function api(name, args = {}) {
  // the Mac app: a WebKit message handler; Windows and Linux (desktop/): WW_API, a POST to the app's own scheme
  const bridge = (globalThis.webkit && globalThis.webkit.messageHandlers && globalThis.webkit.messageHandlers.api)
    || (globalThis.WW_API && { postMessage: globalThis.WW_API });
  if (!bridge) return { ok: false, error: 'this needs the Wirewood app (it asks the Mac to run tools)' };
  try { return await bridge.postMessage({ name, args }); }
  catch (e) { return { ok: false, error: String(e) }; }
}

// ------------------------------------------------------------------ HTML from JavaScript

export function h(tag, attrs = {}, ...kids) {
  const el = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs || {})) {
    if (v == null || v === false) continue;
    if (k.startsWith('on') && typeof v === 'function') el.addEventListener(k.slice(2), v);
    else if (k === 'html') el.innerHTML = v;
    else if (k === 'style' && typeof v === 'object') for (const [p, x] of Object.entries(v)) { if (p.startsWith('--')) el.style.setProperty(p, x); else el.style[p] = x; }
    else el.setAttribute(k, v === true ? '' : v);
  }
  for (const k of kids.flat(Infinity)) if (k != null && k !== false) el.append(k.nodeType ? k : document.createTextNode(String(k)));
  return el;
}

// ------------------------------------------------------------------ sound

let ctx = null, master = null, analyser = null;
const playing = new Set();
export const audio = {
  muted: false,                                   // the self-test runs silently
  get ctx() {
    if (!ctx) {
      ctx = new (globalThis.AudioContext || globalThis.webkitAudioContext)({ sampleRate: 48000 });
      master = ctx.createGain(); master.gain.value = 0.8;
      analyser = ctx.createAnalyser(); analyser.fftSize = 2048;
      master.connect(analyser); analyser.connect(ctx.destination);
    }
    if (ctx.state !== 'running') ctx.resume();   // also 'interrupted': after sleep, or when headphones come and go
    return ctx;
  },
  get out() { this.ctx; return master; },
  get analyser() { this.ctx; return analyser; },
  get now() { return this.ctx.currentTime; },

  /** play samples you computed (-1..1), at sampleRate */
  play(samples, sampleRate = 48000, { loop = false, gain = 1 } = {}) {
    if (this.muted || !samples || !samples.length) return { stop() {} };
    const c = this.ctx, b = c.createBuffer(1, samples.length, sampleRate);
    const d = b.getChannelData(0);
    for (let i = 0; i < samples.length; i++) { const x = +samples[i]; d[i] = x !== x ? 0 : Math.max(-1, Math.min(1, x)); }
    return this.playBuffer(b, { loop, gain });
  },
  playBuffer(b, { loop = false, gain = 1, when = 0 } = {}) {
    if (this.muted) return { stop() {} };
    const c = this.ctx, s = c.createBufferSource(), g = c.createGain();
    s.buffer = b; s.loop = loop; g.gain.value = gain;
    s.connect(g); g.connect(master); s.start(when || c.currentTime);
    const handle = { stop() { try { s.stop(); } catch (e) {} playing.delete(handle); }, source: s };
    playing.add(handle); s.onended = () => playing.delete(handle);
    return handle;
  },
  /** a WAV file given as base64 (what the Mac sends back after running your C or Forth) */
  async playWav(b64, opts) {
    const b = await this.decodeWav(b64);
    return b ? this.playBuffer(b, opts) : { stop() {} };
  },
  async decodeWav(b64) {
    if (!b64) return null;
    const bytes = Uint8Array.from(atob(b64), ch => ch.charCodeAt(0));
    try { return await this.ctx.decodeAudioData(bytes.buffer); } catch (e) { return null; }
  },
  /** one note: a simple voice with a little envelope. freq in Hz; returns when it ends */
  tone(freq, dur = 0.2, { type = 'triangle', gain = 0.3, when = 0, attack = 0.005, release = 0.08, pan = 0 } = {}) {
    if (this.muted || !(freq > 0)) return;
    const c = this.ctx, t = when || c.currentTime;
    const o = c.createOscillator(), g = c.createGain(), p = c.createStereoPanner ? c.createStereoPanner() : null;
    o.type = type; o.frequency.setValueAtTime(freq, t);
    g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(gain, t + attack);
    g.gain.setValueAtTime(gain, t + Math.max(attack, dur - release));
    g.gain.linearRampToValueAtTime(0, t + dur);
    o.connect(g); if (p) { p.pan.value = pan; g.connect(p); p.connect(master); } else g.connect(master);
    o.start(t); o.stop(t + dur + 0.02);
  },
  /** a short click / drum hit: noise or a falling sine */
  hit(kind = 'kick', { when = 0, gain = 0.5 } = {}) {
    if (this.muted) return;
    const c = this.ctx, t = when || c.currentTime, g = c.createGain();
    g.connect(master);
    if (kind === 'kick') {
      const o = c.createOscillator(); o.frequency.setValueAtTime(140, t); o.frequency.exponentialRampToValueAtTime(40, t + 0.15);
      g.gain.setValueAtTime(gain, t); g.gain.exponentialRampToValueAtTime(0.001, t + 0.25); o.connect(g); o.start(t); o.stop(t + 0.3);
    } else {
      const n = c.createBuffer(1, 4800, 48000), d = n.getChannelData(0);
      for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
      const s = c.createBufferSource(), f = c.createBiquadFilter();
      s.buffer = n; f.type = 'highpass'; f.frequency.value = kind === 'hat' ? 7000 : 1500;
      g.gain.setValueAtTime(gain * (kind === 'hat' ? 0.4 : 0.7), t); g.gain.exponentialRampToValueAtTime(0.001, t + (kind === 'hat' ? 0.05 : 0.15));
      s.connect(f); f.connect(g); s.start(t);
    }
  },
  stopAll() { for (const p of [...playing]) p.stop(); },
};
export const mtof = n => 440 * Math.pow(2, (n - 69) / 12);

/** draw samples (or the live output when samples is null) on a canvas */
export function scope(canvas, samples = null, { color = '#f2c46a', bg = null } = {}) {
  const g = canvas.getContext('2d'), w = canvas.width, hh = canvas.height;
  if (bg) { g.fillStyle = bg; g.fillRect(0, 0, w, hh); } else g.clearRect(0, 0, w, hh);
  g.strokeStyle = 'rgba(255,255,255,0.12)'; g.beginPath(); g.moveTo(0, hh / 2); g.lineTo(w, hh / 2); g.stroke();
  let d = samples;
  if (!d) { if (!ctx) return; d = new Float32Array(audio.analyser.fftSize); audio.analyser.getFloatTimeDomainData(d); }
  if (!d.length) return;
  g.strokeStyle = color; g.lineWidth = 2; g.beginPath();
  const n = Math.min(d.length, w * 4);
  for (let i = 0; i < n; i++) {
    const x = i / (n - 1) * w, y = hh / 2 - Math.max(-1, Math.min(1, d[i])) * (hh / 2 - 3);
    i ? g.lineTo(x, y) : g.moveTo(x, y);
  }
  g.stroke();
}

// ------------------------------------------------------------------ progress: saved by the Mac in ~/Library/Application Support/Wirewood

const blank = () => ({ done: {}, sparks: 0, days: [], made: 0, puzzles: {} });
export const progress = {
  data: blank(),
  async load() {
    if (globalThis.WIREWOOD_TEST) return;                 // tests start from nothing
    const r = await api('progress.load');
    if (r.ok) { if (r.progress) this.data = Object.assign(blank(), r.progress); }     // the app's own file is the truth
    else { try { const s = localStorage.getItem('wirewood'); if (s) this.data = Object.assign(blank(), JSON.parse(s)); } catch (e) {} }
  },
  save() {
    if (globalThis.WIREWOOD_TEST) return;                 // screenshots and the self-test leave your progress alone
    try { localStorage.setItem('wirewood', JSON.stringify(this.data)); } catch (e) {}
    // one save at a time, in order: two quick saves (a step, then the lesson) must not land the wrong way round
    const snapshot = JSON.parse(JSON.stringify(this.data));
    this._saving = (this._saving || Promise.resolve()).then(() => api('progress.save', { progress: snapshot }));
    return this._saving;
  },
  key: (track, lesson) => track + '/' + lesson,
  isDone(track, lesson) { return !!this.data.done[this.key(track, lesson)]; },
  stepsDone(track, lesson) { return (this.data.done[this.key(track, lesson) + '#'] || 0); },
  step(track, lesson, i) {
    const k = this.key(track, lesson) + '#';
    this.today(); this.data.last = { track, lesson };
    if ((this.data.done[k] || 0) < i + 1) { this.data.done[k] = i + 1; this.spark(1); }
    this.save();
  },
  finish(track, lesson) {
    const k = this.key(track, lesson);
    this.today(); this.data.last = { track, lesson };
    if (!this.data.done[k]) { this.data.done[k] = new Date().toISOString().slice(0, 10); this.spark(5); }
    this.save();
  },
  spark(n) { this.data.sparks += n; listeners.forEach(f => f()); },
  today() {
    const d = new Date().toISOString().slice(0, 10);
    if (!this.data.days.includes(d)) { this.data.days.push(d); this.data.days = this.data.days.slice(-400); listeners.forEach(f => f()); }
  },
  /** days in a row you've been here (today counts if you've done anything) */
  streak() {
    const set = new Set(this.data.days); let n = 0;
    const d = new Date();
    if (!set.has(d.toISOString().slice(0, 10))) d.setDate(d.getDate() - 1);
    while (set.has(d.toISOString().slice(0, 10))) { n++; d.setDate(d.getDate() - 1); }
    return n;
  },
  onChange(f) { listeners.push(f); },
};
const listeners = [];

// ------------------------------------------------------------------ little messages

export function toast(text, kind = '') {
  if (typeof document === 'undefined') return;
  const t = h('div', { class: 'toast ' + kind }, text);
  document.body.append(t);
  setTimeout(() => t.classList.add('gone'), 2600);
  setTimeout(() => t.remove(), 3200);
}

/** a burst of sparks from an element (when you finish something) */
export function celebrate(el) {
  if (typeof document === 'undefined') return;
  const r = (el || document.body).getBoundingClientRect();
  for (let i = 0; i < 18; i++) {
    const s = h('div', { class: 'spark' });
    s.style.left = (r.left + r.width / 2) + 'px'; s.style.top = (r.top + r.height / 2) + 'px';
    s.style.setProperty('--dx', (Math.random() * 240 - 120) + 'px');
    s.style.setProperty('--dy', (Math.random() * -200 - 20) + 'px');
    document.body.append(s); setTimeout(() => s.remove(), 900);
  }
  if (!audio.muted) [72, 76, 79, 84].forEach((n, i) => audio.tone(mtof(n), 0.18, { when: audio.now + i * 0.07, gain: 0.15, type: 'sine' }));
}

export const ww = { api, h, audio, mtof, scope, progress, toast, celebrate };
export default ww;
