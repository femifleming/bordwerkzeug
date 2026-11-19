// The norns benches.
//   nornsBench   an emulator: the 128x64 OLED, K1-K3, E1-E3 (drag or scroll), a PARAMETERS list and a
//                PolyPerc-ish voice. Your script runs in LuaJIT on the Mac inside harness.lua (a tiny
//                matron); the page sends it key / enc / tick lines and draws what it prints.
//   matronBench  your own matron in C (c.run with lua: true): every frame it prints shows on the same OLED.
import { Session, runScript, runMatron } from './session.js';
import { W, H } from './oled.js';
import { compileProblem, tidyClang } from '../iron/clang.js';

const S = 4;                                   // screen pixels per OLED pixel
const PAL = Array.from({ length: 16 }, (_, l) => { const v = Math.pow(l / 15, 0.8); return `rgb(${Math.round(250 * v)},${Math.round(252 * v)},${Math.round(255 * v)})`; });

export function paintOled(canvas, fb) {
  const g = canvas.getContext('2d');
  g.fillStyle = '#030303'; g.fillRect(0, 0, canvas.width, canvas.height);
  if (!fb) return;
  for (let l = 1; l < 16; l++) {
    g.fillStyle = PAL[l];
    for (let i = 0; i < fb.length; i++) if (fb[i] === l) g.fillRect((i % W) * S + 0.35, Math.floor(i / W) * S + 0.35, S - 0.7, S - 0.7);
  }
}

function oledEl(h) {
  const c = h('canvas', { class: 'norns-oled', width: W * S, height: H * S });
  paintOled(c, null);
  return c;
}

/** the PolyPerc engine, roughly: a pulse wave through a lowpass, with a percussive envelope */
function perc(audio, s) {
  if (audio.muted || !(s.hz > 0)) return;
  const c = audio.ctx, t = c.currentTime + 0.01, rel = Math.max(0.05, Math.min(4, +s.release || 0.5));
  const o = c.createOscillator(), f = c.createBiquadFilter(), g = c.createGain();
  o.type = 'square'; o.frequency.value = Math.min(12000, s.hz);
  f.type = 'lowpass'; f.frequency.value = Math.max(60, Math.min(16000, +s.cutoff || 1000)); f.Q.value = Math.min(12, (+s.gain || 2) * 1.5);
  const amp = Math.max(0, Math.min(1, s.amp === undefined ? 0.3 : +s.amp)) * 0.35;
  g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(amp, t + 0.005); g.gain.exponentialRampToValueAtTime(0.0008, t + rel);
  o.connect(f); f.connect(g); g.connect(audio.out); o.start(t); o.stop(t + rel + 0.05);
}

export function nornsBench(el, ww, ctx) {
  const { h, audio } = ww;
  const session = new Session(ww.api);
  const screen = oledEl(h);
  const status = h('span', { class: 'norns-status' }, 'stopped');
  const queue = [];
  const key = n => {
    const b = h('button', { class: 'norns-key', title: 'K' + n }, h('i'), h('span', {}, 'K' + n));
    b.addEventListener('pointerdown', e => { b.setPointerCapture(e.pointerId); b.classList.add('down'); queue.push(`key ${n} 1`); });
    const up = () => { if (b.classList.contains('down')) { b.classList.remove('down'); queue.push(`key ${n} 0`); } };
    b.addEventListener('pointerup', up); b.addEventListener('pointercancel', up);
    return b;
  };
  const encs = [];
  const enc = n => {
    const knob = h('div', { class: 'norns-enc', title: 'E' + n + ': drag up/down or scroll' }, h('i'));
    const box = h('div', { class: 'norns-encbox' }, knob, h('span', {}, 'E' + n));
    let y0 = null, acc = 0, turn = 0;
    const spin = d => { turn += d * 18; knob.style.transform = `rotate(${turn}deg)`; queue.push(`enc ${n} ${d}`); };
    knob.addEventListener('pointerdown', e => { knob.setPointerCapture(e.pointerId); y0 = e.clientY; acc = 0; });
    knob.addEventListener('pointermove', e => { if (y0 === null) return; acc += y0 - e.clientY; y0 = e.clientY; while (Math.abs(acc) >= 7) { const d = Math.sign(acc); acc -= d * 7; spin(d); } });
    knob.addEventListener('pointerup', () => { y0 = null; });
    knob.addEventListener('wheel', e => { e.preventDefault(); spin(e.deltaY < 0 ? 1 : -1); }, { passive: false });
    encs.push(knob);
    return box;
  };
  const plist = h('div', { class: 'norns-params' });
  const device = h('div', { class: 'norns-device' },
    h('div', { class: 'norns-screenwell' }, screen),
    h('div', { class: 'norns-controls' },
      h('div', { class: 'norns-row top' }, key(1), enc(1)),
      h('div', { class: 'norns-row' }, enc(2), enc(3)),
      h('div', { class: 'norns-row' }, key(2), key(3))));
  el.replaceChildren(h('div', { class: 'panel-title' }, 'norns (an emulator) · ', status), device,
    h('div', { class: 'norns-hint' }, 'keys: press · encoders: drag up and down, or scroll'),
    h('div', { class: 'panel-title', style: { marginTop: '12px' } }, 'parameters'), plist);

  let dirty = false, raf = 0, timer = 0, busy = false, lastTick = 0, demoCode = null, gen = 0;
  const paint = () => { raf = 0; if (dirty) { dirty = false; paintOled(screen, session.oled.front); } };
  session.on('frame', () => { dirty = true; if (!raf) raf = requestAnimationFrame(paint); });
  session.on('sound', s => { if (live()) perc(audio, s); });
  session.on('error', e => { ctx.print && live() && ctx.print('✗ ' + e.friendly + '\n'); });
  session.on('print', t => { live() && ctx.print && ctx.print(t + '\n'); });
  session.on('param', () => drawParams());
  let liveOn = false;
  const live = () => liveOn;

  function drawParams() {
    const ids = session.order;
    if (!ids.length) { plist.replaceChildren(h('div', { class: 'note-empty' }, 'no params yet')); return; }
    plist.replaceChildren(...ids.map(id => { const p = session.params[id];
      return p.kind === 'separator' ? h('div', { class: 'norns-sep' }, p.name) : h('div', { class: 'norns-param' }, h('span', {}, p.name), h('b', {}, p.text)); }));
  }
  drawParams();

  async function pump() {
    if (busy || !session.id) return;
    busy = true;
    try {
      const now = performance.now(), dt = Math.min(250, Math.max(1, Math.round(now - lastTick)));
      lastTick = now;
      const lines = queue.splice(0, queue.length); lines.push('tick ' + dt);
      await session.send(lines, 10);
      if (!session.alive) { stopLive(); status.textContent = 'stopped (the script ended)'; }
    } finally { busy = false; }
  }
  function startLive() {
    stopLive();
    liveOn = true; lastTick = performance.now(); status.textContent = 'running';
    timer = setInterval(pump, 40);
  }
  function stopLive() { liveOn = false; clearInterval(timer); timer = 0; }
  async function stopAll() { stopLive(); gen++; queue.length = 0; await session.stop(); status.textContent = 'stopped'; }

  async function demo(code) {
    const my = ++gen;
    await session.start(code); await session.sync();
    if (my !== gen) return;
    paintOled(screen, session.oled.front); drawParams();
    if (!globalThis.WIREWOOD_TEST) startLive();
  }

  return {
    step(s) { if (s.demo && s.demo !== demoCode) { demoCode = s.demo; demo(s.demo); } },
    async run(code, step) {
      await stopAll();
      const my = gen;
      const r = await runScript(session, code, step || {});
      paintOled(screen, session.oled.front); drawParams();
      if (my === gen && !globalThis.WIREWOOD_TEST && session.id) startLive();
      return r;
    },
    stop() { stopAll(); audio.stopAll(); },
    destroy() { stopAll(); cancelAnimationFrame(raf); },
  };
}

export function matronBench(el, ww) {
  const { h } = ww;
  const screen = oledEl(h);
  const label = h('span', {}, 'no frames yet');
  let frames = [], at = 0, timer = 0;
  const show = i => { at = Math.max(0, Math.min(frames.length - 1, i)); paintOled(screen, frames[at]); label.textContent = frames.length ? `frame ${at + 1} of ${frames.length}` : 'no frames yet'; };
  const prev = h('button', { class: 'btn ghost small', onclick: () => { clearInterval(timer); show(at - 1); } }, '◀');
  const next = h('button', { class: 'btn ghost small', onclick: () => { clearInterval(timer); show(at + 1); } }, '▶');
  el.replaceChildren(h('div', { class: 'panel-title' }, 'your matron\'s screen'),
    h('div', { class: 'norns-device solo' }, h('div', { class: 'norns-screenwell' }, screen)),
    h('div', { class: 'knob-row' }, prev, label, next),
    h('div', { class: 'norns-hint' }, 'your C program prints "frame" and 64 rows of 128 hex digits (0-f, one per pixel); each one shows here'));
  return {
    async run(code) {
      clearInterval(timer);
      const r = await runMatron(ww.api, code);
      if (r.stage === 'compile') {
        const p = compileProblem(r.errors);
        Object.assign(r, p, { output: tidyClang(r.errors).split('\n').slice(0, 14).join('\n') });
      }
      frames = r.frames || [];
      show(0);
      if (frames.length > 1) { let k = 0; timer = setInterval(() => { k++; if (k >= frames.length) clearInterval(timer); else show(k); }, 450); }
      return r;
    },
    stop() { clearInterval(timer); },
    destroy() { clearInterval(timer); },
  };
}
