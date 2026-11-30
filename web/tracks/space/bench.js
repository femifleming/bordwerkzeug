// The space benches.
//
//   room   a room seen from above: you (the head) and sources you can drag. Your code runs (run.js);
//          the step's probe shows what your functions say about the scene as you drag, "your maths"
//          plays what your functions compute (two channels: for headphones), "real HRTF" plays the
//          same sound through the web engine's measured head (PannerNode, HRTF), and "listen live"
//          keeps every source sounding and following you while you drag or animate.
//   ir     impulse responses: the waveform, the energy decay (Schroeder) in dB, RT60 and C50, and a
//          clap played in the room.
//   cfdn   C, compiled by clang on the Mac (iron's runC); what comes back is drawn as an impulse response.
//
// A step can carry, for the room bench:
//   view: { sources: n, speakers: [az...], images: true, arc: true }
//   probe(r, scene)  -> [[label, text, bar (0..1, or -1..1 for signed)], ...]   (r: the run result: r.call(name, ...))
//   render(r, scene) -> { L, R } Float32Arrays to play for "your maths"
//   gains(r, scene)  -> one gain per speaker (drawn, and used by "real HRTF": a virtual speaker each)
//   pair(r, scene)   -> [left, right] short impulse responses, drawn under the room
//   points(r, scene) -> image sources [{x, y}] to draw beyond the walls
// and for the ir bench: show(r) -> { samples, name }.
import { runSpace, defaultScene, copyScene } from './run.js';
import { SR, azimuthOf, elevationOf, dist, deg, bursts, clicks, rng, schroeder, rt60, c50, clamp } from './spatial.js';
import { runC } from '../iron/cbench.js';
import { overview } from '../iron/cbench.js';

const INK = '#c6b8f0', SRC = ['#f2c46a', '#8fc7e8', '#ef9a7b', '#9fd6b0', '#d68fc0', '#e8e0c8'];

// ---------------------------------------------------------------- sounds for listening
let SOUNDS = null;
function sounds() {
  if (SOUNDS) return SOUNDS;
  const r = rng(5), n = 2 * SR;
  const pluck = new Float32Array(n), hum = new Float32Array(n), drops = new Float32Array(n);
  [0, 0.5, 1, 1.25, 1.5].forEach((at, k) => {
    const f = [220, 330, 294, 392, 247][k];
    for (let i = 0; i < 0.45 * SR; i++) { const t = i / SR; pluck[Math.round(at * SR) + i] += Math.sin(2 * Math.PI * f * t) * Math.exp(-t * 7) * 0.45 * (1 + 0.3 * Math.sin(2 * Math.PI * 2 * f * t)); }
  });
  for (let i = 0; i < n; i++) { const t = i / SR; hum[i] = 0.16 * (Math.sin(2 * Math.PI * 55 * t) + 0.5 * Math.sin(2 * Math.PI * 110 * t) + 0.3 * ((82.5 * t) % 1 - 0.5)); }
  for (let k = 0; k < 9; k++) {
    const at = Math.floor(r() * (n - 0.2 * SR)), f = 900 + r() * 1800;
    for (let i = 0; i < 0.15 * SR; i++) { const t = i / SR; drops[at + i] += Math.sin(2 * Math.PI * f * (1 + 0.6 * Math.exp(-t * 40)) * t) * Math.exp(-t * 30) * 0.5; }
  }
  SOUNDS = { noise: bursts(2), pluck, clicks: clicks(2), hum, drops };
  return SOUNDS;
}
const SOUND_ORDER = ['noise', 'pluck', 'drops', 'clicks', 'hum'];

/** where a point is, seen from the listener, in Web Audio's axes (x right, y up, -z ahead) */
function waPos(p, lis) {
  const dx = p.x - lis.x, dy = p.y - lis.y, f = lis.facing || 0;
  const ax = dx * Math.cos(f) + dy * Math.sin(f), ay = -dx * Math.sin(f) + dy * Math.cos(f);
  return [-ay, (p.z || 0) - (lis.z || 0), -ax];
}
function setPos(panner, xyz, c) {
  if (panner.positionX) { panner.positionX.setTargetAtTime(xyz[0], c.currentTime, 0.02); panner.positionY.setTargetAtTime(xyz[1], c.currentTime, 0.02); panner.positionZ.setTargetAtTime(xyz[2], c.currentTime, 0.02); }
  else panner.setPosition(...xyz);
}
function makePanner(c) {
  const p = c.createPanner();
  p.panningModel = 'HRTF'; p.distanceModel = 'inverse'; p.refDistance = 1; p.rolloff = 1; p.rolloffFactor = 1; p.maxDistance = 100;
  return p;
}

// ---------------------------------------------------------------- the room
export function roomBench(el, ww, ctx) {
  const { h, audio } = ww;
  const canvas = h('canvas', { class: 'space-room', width: 600, height: 600 });
  const chips = h('div', { class: 'space-chips' });
  const pairCanvas = h('canvas', { class: 'space-pair', width: 600, height: 200, style: { display: 'none' } });
  const facing = h('input', { type: 'range', min: -180, max: 180, step: 1, value: 0 });
  const facingText = h('span', {}, '0°');
  const mine = h('button', { class: 'btn ghost small', disabled: true }, '▶ your maths');
  const real = h('button', { class: 'btn ghost small' }, '▶ real HRTF');
  const live = h('button', { class: 'btn ghost small' }, '◎ listen live');
  const stopB = h('button', { class: 'btn ghost small' }, '■');
  el.replaceChildren(
    h('div', { class: 'panel-title' }, 'the room, from above'),
    canvas,
    h('div', { class: 'knob-row space-row' }, mine, real, live, stopB, h('label', { class: 'space-face' }, h('span', {}, 'you face ', facingText), facing)),
    chips, pairCanvas,
    h('div', { class: 'space-help' }, 'drag the dots and the head · ahead is up the screen · headphones on for the listening'));

  let base = defaultScene(), scene = copyScene(base), step = {}, last = null;
  let raf = 0, t0 = 0, tPrev = 0, trails = [], liveOn = false, liveNodes = [], handles = [];

  const view = () => step.view || {};
  function fitScene() {
    const want = view().sources || 1;
    while (base.sources.length < want) {
      const k = base.sources.length;
      base.sources.push({ x: clamp(base.listener.x + 2.2 * Math.cos(k * 2.1 + 0.6), 0.3, base.room.x - 0.3), y: clamp(base.listener.y + 2.2 * Math.sin(k * 2.1 + 0.6), 0.3, base.room.y - 0.3), z: 1.6, name: 'abcdef'[k] });
    }
    base.sources.length = Math.max(1, Math.min(base.sources.length, want));
  }

  // ---- drawing
  let map = null;
  function mapping() {
    const W = canvas.width, H = canvas.height, room = scene.room, wide = view().images ? 3 : 1;
    const s = Math.min((W - 40) / (room.y * wide), (H - 40) / (room.x * wide));
    const cx = W / 2, cy = H / 2;
    return { s, X: p => cx + (room.y / 2 - p.y) * s, Y: p => cy - (p.x - room.x / 2) * s, back: (x, y) => ({ x: room.x / 2 - (y - cy) / s, y: room.y / 2 - (x - cx) / s }) };
  }
  const safe = (f, fallback) => { try { return f(); } catch (e) { return fallback; } };
  function draw() {
    const g = canvas.getContext('2d'), W = canvas.width, H = canvas.height, room = scene.room, lis = scene.listener;
    map = mapping();
    const { s, X, Y } = map;
    g.clearRect(0, 0, W, H);
    g.fillStyle = '#0b0a09'; g.fillRect(0, 0, W, H);
    // mirrored rooms (image sources)
    const pts = step.points && last && last.ok ? safe(() => step.points(last, scene) || [], []) : [];
    if (view().images) {
      g.strokeStyle = 'rgba(198,184,240,0.14)'; g.setLineDash([4, 5]);
      for (const [i, j] of [[-1, 0], [1, 0], [0, -1], [0, 1], [-1, -1], [1, 1], [-1, 1], [1, -1]]) g.strokeRect(X({ y: room.y * (j + 1) }) , Y({ x: room.x * (i + 1) }), room.y * s, room.x * s);
      g.setLineDash([]);
    }
    // the room
    g.fillStyle = '#15130f'; g.fillRect(X({ y: room.y }), Y({ x: room.x }), room.y * s, room.x * s);
    g.fillStyle = 'rgba(255,255,255,0.09)';
    for (let x = 1; x < room.x; x++) for (let y = 1; y < room.y; y++) g.fillRect(X({ y }) - 1, Y({ x }) - 1, 2, 2);
    g.strokeStyle = '#5d5448'; g.lineWidth = 2; g.strokeRect(X({ y: room.y }), Y({ x: room.x }), room.y * s, room.x * s); g.lineWidth = 1;
    g.font = '15px ui-monospace, Menlo, monospace'; g.fillStyle = '#6b6358';
    g.fillText(`room: ${room.x} m ahead × ${room.y} m wide × ${room.z} m high`, 8, H - 8);
    // image sources and their paths
    for (const p of pts) {
      if (!p || !isFinite(p.x) || !isFinite(p.y)) continue;
      g.strokeStyle = 'rgba(242,196,106,0.28)'; g.beginPath(); g.moveTo(X(p), Y(p)); g.lineTo(X(lis), Y(lis)); g.stroke();
      g.fillStyle = 'rgba(242,196,106,0.55)'; g.beginPath(); g.arc(X(p), Y(p), 5, 0, 7); g.fill();
    }
    // trails
    trails.forEach((tr, k) => {
      if (tr.length < 2) return;
      g.strokeStyle = SRC[k % SRC.length] + '55'; g.beginPath(); tr.forEach((p, i) => (i ? g.lineTo(X(p), Y(p)) : g.moveTo(X(p), Y(p)))); g.stroke();
    });
    // speakers
    const spk = view().speakers;
    if (spk) {
      const gains = step.gains && last && last.ok ? safe(() => step.gains(last, scene), null) : null;
      spk.forEach((az, k) => {
        const a = az + (lis.facing || 0), p = { x: lis.x + 1.9 * Math.cos(a), y: lis.y + 1.9 * Math.sin(a) };
        const v = gains && isFinite(gains[k]) ? gains[k] : null, size = 7 + (v == null ? 0 : Math.min(1, Math.abs(v)) * 16);
        g.fillStyle = v == null ? '#3b352d' : v >= 0 ? `rgba(198,184,240,${0.35 + 0.65 * Math.min(1, Math.abs(v))})` : 'rgba(239,125,107,0.85)';
        g.fillRect(X(p) - size / 2, Y(p) - size / 2, size, size);
        g.fillStyle = '#9d9384'; g.fillText(v == null ? `${Math.round(deg(az))}°` : v.toFixed(2), X(p) + size / 2 + 3, Y(p) + 4);
      });
    }
    // sources
    scene.sources.forEach((src, k) => {
      const c = SRC[k % SRC.length];
      if (k === 0 && view().arc) {
        const az = azimuthOf(src, lis), f = lis.facing || 0;
        g.strokeStyle = INK; g.beginPath();
        g.arc(X(lis), Y(lis), 34, -Math.PI / 2 - f, -Math.PI / 2 - f - az, az > 0); g.stroke();
      }
      g.strokeStyle = c + '66'; g.setLineDash([3, 4]); g.beginPath(); g.moveTo(X(lis), Y(lis)); g.lineTo(X(src), Y(src)); g.stroke(); g.setLineDash([]);
      g.fillStyle = c; g.beginPath(); g.arc(X(src), Y(src), 9, 0, 7); g.fill();
      g.fillStyle = '#14101e'; g.font = 'bold 13px ui-monospace, Menlo, monospace'; g.fillText(src.name || 'abcdef'[k], X(src) - 3.5, Y(src) + 4);
      g.font = '15px ui-monospace, Menlo, monospace'; g.fillStyle = '#9d9384';
      g.fillText(`${Math.round(deg(azimuthOf(src, lis)))}°  ${dist(src, lis).toFixed(1)} m`, X(src) + 13, Y(src) + 4);
    });
    // you
    const f = lis.facing || 0, hx = X(lis), hy = Y(lis), r = Math.max(9, 0.22 * s);
    const dir = (a, d) => [hx - Math.sin(a + f) * d, hy - Math.cos(a + f) * d];
    g.fillStyle = '#ece3d0'; g.beginPath(); g.moveTo(...dir(0, r + 9)); g.lineTo(...dir(0.45, r)); g.lineTo(...dir(-0.45, r)); g.fill();
    g.beginPath(); g.arc(hx, hy, r, 0, 7); g.fill();
    g.fillStyle = INK; for (const a of [Math.PI / 2, -Math.PI / 2]) { const [ex, ey] = dir(a, r); g.beginPath(); g.arc(ex, ey, 3.5, 0, 7); g.fill(); }
    g.fillStyle = '#6b6358'; g.fillText('you', hx + r + 4, hy + r + 8);
  }

  function drawPair() {
    const p = step.pair && last && last.ok ? safe(() => step.pair(last, scene), null) : null;
    pairCanvas.style.display = p ? '' : 'none';
    if (!p) return;
    const g = pairCanvas.getContext('2d'), W = pairCanvas.width, H = pairCanvas.height;
    g.clearRect(0, 0, W, H); g.fillStyle = '#0b0a09'; g.fillRect(0, 0, W, H);
    const n = Math.max(p[0] ? p[0].length : 0, p[1] ? p[1].length : 0, 1), top = Math.max(1e-6, ...[...(p[0] || []), ...(p[1] || [])].map(Math.abs));
    [['left ear', 0], ['right ear', 1]].forEach(([name, e]) => {
      const mid = H * (e ? 0.8 : 0.36), amp = H * 0.2;
      g.strokeStyle = '#2c2721'; g.beginPath(); g.moveTo(84, mid); g.lineTo(W - 10, mid); g.stroke();
      g.fillStyle = '#6b6358'; g.font = '15px ui-monospace, Menlo, monospace'; g.fillText(name, 4, mid + 5);
      const arr = p[e] || [];
      g.strokeStyle = e ? '#8fc7e8' : '#f2c46a';
      for (let i = 0; i < arr.length; i++) {
        const x = 84 + (i + 0.5) * (W - 94) / n, v = +arr[i] || 0;
        g.beginPath(); g.moveTo(x, mid); g.lineTo(x, mid - v / top * amp); g.stroke();
        if (Math.abs(v) > top * 0.05) { g.fillStyle = g.strokeStyle; g.beginPath(); g.arc(x, mid - v / top * amp, 2.5, 0, 7); g.fill(); }
      }
    });
    g.fillStyle = '#6b6358'; g.fillText(`${n} samples (${(n / SR * 1000).toFixed(2)} ms)`, W - 190, H - 4);
  }

  function probe() {
    chips.replaceChildren();
    if (!last) return;
    if (!last.ok) { chips.append(h('div', { class: 'space-chip bad' }, 'fix the code first: the console says why')); return; }
    if (!step.probe) return;
    let rows;
    try { rows = step.probe(last, scene) || []; } catch (e) { rows = [['probe', String(e.message || e)]]; }
    for (const [label, text, bar] of rows) {
      const chip = h('div', { class: 'space-chip' }, h('span', { class: 'l' }, label), h('b', {}, text));
      if (typeof bar === 'number' && isFinite(bar)) {
        const signed = bar < 0, w = Math.min(1, Math.abs(bar));
        chip.append(h('i', { class: 'space-bar' + (signed ? ' neg' : ''), style: { width: (w * 100).toFixed(1) + '%' } }));
      }
      chips.append(chip);
    }
  }
  function refresh() { draw(); probe(); drawPair(); mine.disabled = !(step.render && last && last.ok); }

  // ---- dragging
  let grab = null;
  canvas.addEventListener('pointerdown', e => {
    if (!map) return;
    const b = canvas.getBoundingClientRect(), x = (e.clientX - b.left) * canvas.width / b.width, y = (e.clientY - b.top) * canvas.height / b.height;
    const items = [scene.listener, ...scene.sources];
    let best = null, bd = 22;
    for (const it of items) { const d = Math.hypot(map.X(it) - x, map.Y(it) - y); if (d < bd) { bd = d; best = it; } }
    if (best) { grab = best; canvas.setPointerCapture(e.pointerId); }
  });
  canvas.addEventListener('pointermove', e => {
    if (!grab) return;
    const b = canvas.getBoundingClientRect(), x = (e.clientX - b.left) * canvas.width / b.width, y = (e.clientY - b.top) * canvas.height / b.height;
    const p = map.back(x, y);
    grab.x = +clamp(p.x, 0.1, scene.room.x - 0.1).toFixed(2); grab.y = +clamp(p.y, 0.1, scene.room.y - 0.1).toFixed(2);
    remember(); refresh(); follow();
  });
  canvas.addEventListener('pointerup', () => { if (grab) { grab = null; report(); } });
  facing.addEventListener('input', () => {
    scene.listener.facing = +facing.value * Math.PI / 180; facingText.textContent = facing.value + '°';
    remember(); refresh(); follow();
  });
  function remember() {           // dragged positions survive the next run
    base.listener = { ...scene.listener };
    scene.sources.forEach((s, i) => { if (base.sources[i]) Object.assign(base.sources[i], { x: s.x, y: s.y }); });
  }
  function report() { if (ctx.report && last) ctx.report(Object.assign(last, { scene })); }

  // ---- listening
  function playStereo(L, R) {
    if (audio.muted || !L) return;
    const c = audio.ctx, n = Math.max(L.length, R.length), b = c.createBuffer(2, n, SR);
    const peak = Math.max(1, ...[...L, ...R].map(v => Math.abs(v) || 0));
    b.getChannelData(0).set(L.map(v => (Number.isFinite(v) ? v / peak : 0)));
    b.getChannelData(1).set(R.map(v => (Number.isFinite(v) ? v / peak : 0)));
    handles.push(audio.playBuffer(b, { gain: 0.9 }));
  }
  function playYours() {
    if (!step.render || !last || !last.ok) return;
    try { const o = step.render(last, scene); if (o) playStereo(o.L, o.R); }
    catch (e) { ctx.print && ctx.print('✗ ' + (e.message || e) + '\n'); }
  }
  function playReal() {
    if (audio.muted) return;
    const c = audio.ctx, lis = scene.listener, snd = sounds().noise, b = c.createBuffer(1, snd.length, SR);
    b.getChannelData(0).set(snd);
    const spk = view().speakers, gains = spk && step.gains && last && last.ok ? safe(() => step.gains(last, scene), null) : null;
    const where = gains ? spk.map((az, k) => { const a = az + (lis.facing || 0); return [{ x: lis.x + 2 * Math.cos(a), y: lis.y + 2 * Math.sin(a), z: lis.z }, gains[k]]; })
      : [[scene.sources[0], 1]];
    for (const [p, gn] of where) {
      if (!isFinite(gn)) continue;
      const s = c.createBufferSource(), pan = makePanner(c), g = c.createGain();
      s.buffer = b; g.gain.value = gn * 0.8;
      setPos(pan, waPos(p, lis), c);
      s.connect(g); g.connect(pan); pan.connect(audio.out); s.start();
      handles.push({ stop() { try { s.stop(); } catch (e) {} } });
    }
  }
  function startLive() {
    if (audio.muted) return;
    stopLive();
    const c = audio.ctx;
    scene.sources.forEach((src, k) => {
      const name = SOUND_ORDER.includes(src.sound) ? src.sound : SOUND_ORDER[k % SOUND_ORDER.length], snd = sounds()[name];
      const b = c.createBuffer(1, snd.length, SR); b.getChannelData(0).set(snd);
      const s = c.createBufferSource(), pan = makePanner(c), g = c.createGain();
      s.buffer = b; s.loop = true; g.gain.value = 0.7;
      s.connect(g); g.connect(pan); pan.connect(audio.out); s.start(c.currentTime + 0.02 + k * 0.13);
      liveNodes.push({ s, pan, src: k });
    });
    liveOn = true; live.textContent = '◎ listening'; live.classList.add('on');
    follow();
  }
  function stopLive() {
    liveNodes.forEach(n => { try { n.s.stop(); } catch (e) {} });
    liveNodes = []; liveOn = false; live.textContent = '◎ listen live'; live.classList.remove('on');
  }
  function follow() {
    if (!liveOn) return;
    const c = audio.ctx;
    for (const n of liveNodes) { const src = scene.sources[n.src]; if (src) setPos(n.pan, waPos(src, scene.listener), c); }
  }
  mine.onclick = playYours; real.onclick = playReal;
  live.onclick = () => (liveOn ? stopLive() : startLive());
  stopB.onclick = () => stopAll();
  function stopAll() { handles.forEach(x => x.stop()); handles = []; stopLive(); stopAnim(); audio.stopAll(); }

  // ---- animation (your animate(fn))
  function stopAnim() { cancelAnimationFrame(raf); raf = 0; }
  function frame(now) {
    if (!last || !last.animations.length) return;
    const t = (now - t0) / 1000, dt = Math.min(0.1, Math.max(0.001, (now - tPrev) / 1000)); tPrev = now;
    try { last.reset(); for (const a of last.animations) a(t, dt); }
    catch (e) { ctx.print && ctx.print('✗ in your animate( ): ' + (e.message || e) + '\n'); stopAnim(); return; }
    scene.sources.forEach((s, k) => { (trails[k] = trails[k] || []).push({ x: s.x, y: s.y }); if (trails[k].length > 90) trails[k].shift(); });
    if (liveOn && liveNodes.length !== scene.sources.length) startLive();
    refresh(); follow();
    raf = requestAnimationFrame(frame);
  }

  fitScene(); scene = copyScene(base); refresh();
  return {
    step(s) {
      const before = step.view;
      step = s || {};
      if (JSON.stringify(before || {}) !== JSON.stringify(step.view || {})) { fitScene(); scene = copyScene(base); last = null; }
      refresh();
    },
    async run(code, s) {
      if (s && s !== step) this.step(s);
      stopAnim(); trails = [];
      fitScene();
      scene = copyScene(base);
      last = runSpace(code, { scene });
      if (last.ok && last.animations.length && !audio.muted && typeof requestAnimationFrame === 'function') { t0 = tPrev = performance.now(); raf = requestAnimationFrame(frame); }
      if (liveOn) startLive();
      refresh();
      if (last.ok && step.render && !audio.muted) playYours();
      return last;
    },
    load(code) { /* the editor holds the code */ },
    stop() { stopAll(); },
    destroy() { stopAll(); },
  };
}

// ---------------------------------------------------------------- impulse responses
function irPanel(h, ww) {
  const wave = h('canvas', { class: 'scope', width: 760, height: 150 });
  const decay = h('canvas', { class: 'scope space-decay', width: 760, height: 180 });
  const info = h('div', { class: 'readout' }, 'no impulse response yet');
  const play = h('button', { class: 'btn ghost small', disabled: true }, '▶ the impulse response');
  const clap = h('button', { class: 'btn ghost small', disabled: true }, '▶ a clap in this room');
  const voice = h('button', { class: 'btn ghost small', disabled: true }, '▶ plucks in this room');
  const el = h('div', {}, h('div', { class: 'panel-title' }, 'impulse response'), wave,
    h('div', { class: 'panel-title', style: { marginTop: '10px' } }, 'energy still to come (Schroeder), dB'), decay,
    h('div', { class: 'knob-row' }, play, clap, voice), info);
  let cur = null, handles = [];
  const { audio } = ww;
  function drawDecay(s) {
    const g = decay.getContext('2d'), W = decay.width, H = decay.height;
    g.clearRect(0, 0, W, H);
    const yOf = db => 8 + (-db / 70) * (H - 20);
    g.font = '13px ui-monospace, Menlo, monospace';
    for (const db of [0, -20, -40, -60]) { g.strokeStyle = '#26221c'; g.beginPath(); g.moveTo(34, yOf(db)); g.lineTo(W, yOf(db)); g.stroke(); g.fillStyle = '#6b6358'; g.fillText(String(db), 4, yOf(db) + 4); }
    if (!s || !s.length) return;
    const n = s.length, per = Math.max(1, Math.floor(n / (W - 34)));
    // the echogram: energy per pixel, in dB under the loudest
    let top = 1e-12; for (let i = 0; i < n; i++) top = Math.max(top, s[i] * s[i]);
    g.fillStyle = 'rgba(198,184,240,0.25)';
    for (let x = 0; x < W - 34; x++) {
      let m = 0; for (let i = x * per; i < Math.min(n, (x + 1) * per); i++) m = Math.max(m, s[i] * s[i]);
      if (m > 0) { const y = yOf(Math.max(-70, 10 * Math.log10(m / top))); g.fillRect(34 + x, y, 1, H - 12 - y); }
    }
    const d = schroeder(s);
    g.strokeStyle = '#c6b8f0'; g.lineWidth = 2; g.beginPath();
    for (let x = 0; x < W - 34; x++) { const v = d[Math.min(n - 1, x * per)]; const y = yOf(Math.max(-70, v)); x ? g.lineTo(34 + x, y) : g.moveTo(34, y); }
    g.stroke(); g.lineWidth = 1;
    g.fillStyle = '#6b6358'; g.fillText((n / SR).toFixed(2) + ' s', W - 50, H - 2);
  }
  function convolved(src) {
    if (audio.muted || !cur) return;
    const c = audio.ctx, irb = c.createBuffer(1, cur.length, SR); irb.getChannelData(0).set(cur);
    const conv = c.createConvolver(); conv.normalize = true; conv.buffer = irb;
    const b = c.createBuffer(1, src.length, SR); b.getChannelData(0).set(src);
    const s = c.createBufferSource(), dry = c.createGain(), wet = c.createGain();
    s.buffer = b; dry.gain.value = 0.25; wet.gain.value = 0.9;
    s.connect(dry); dry.connect(audio.out); s.connect(conv); conv.connect(wet); wet.connect(audio.out); s.start();
    handles.push({ stop() { try { s.stop(); } catch (e) {} } });
  }
  function clapSound() {
    const r = rng(9), x = new Float32Array(Math.round(0.6 * SR));
    for (let i = 0; i < 0.03 * SR; i++) x[i] = (r() * 2 - 1) * Math.exp(-i / SR * 120) * 0.8;
    return x;
  }
  play.onclick = () => { if (cur) { const peak = Math.max(1e-6, ...cur.slice(0, SR).map(Math.abs)); handles.push(audio.play(cur.map(v => v / peak * 0.7), SR)); } };
  clap.onclick = () => convolved(clapSound());
  voice.onclick = () => convolved(sounds().pluck);
  return {
    el,
    show(samples, name = 'impulse response') {
      cur = samples && samples.length ? Float32Array.from(samples, v => (Number.isFinite(v) ? v : 0)) : null;
      [play, clap, voice].forEach(b => (b.disabled = !cur));
      if (!cur) { overview(wave, null, INK); drawDecay(null); info.textContent = 'no impulse response yet'; return null; }
      let peak = 0; for (const v of cur) peak = Math.max(peak, Math.abs(v));
      overview(wave, peak > 1 ? cur.map(v => v / peak) : cur, INK);
      drawDecay(cur);
      const rt = rt60(cur), cl = c50(cur);
      info.textContent = `${name} · ${(cur.length / SR).toFixed(2)} s · loudest ${peak.toFixed(2)} · RT60 ≈ ${rt ? rt.toFixed(2) + ' s' : '(too short to say)'} · C50 ${isFinite(cl) ? cl.toFixed(1) + ' dB' : '-'}`;
      return { rt, c50: cl, peak };
    },
    stop() { handles.forEach(x => x.stop()); handles = []; },
  };
}

export function irBench(el, ww, ctx) {
  const { h, audio } = ww;
  const panel = irPanel(h, ww);
  el.replaceChildren(panel.el);
  let step = {};
  return {
    step(s) { step = s || {}; },
    async run(code, s) {
      step = s || step;
      const r = runSpace(code, {});
      let shown = r.irs[r.irs.length - 1] || null;
      if (!shown && r.ok && step.show) { try { shown = step.show(r); } catch (e) { r.output += (r.output ? '\n' : '') + '(couldn\'t draw it yet: ' + (e.message || e) + ')'; } }
      r.shown = shown ? panel.show(shown.samples, shown.name) : panel.show(null);
      return r;
    },
    stop() { panel.stop(); audio.stopAll(); },
    destroy() { panel.stop(); },
  };
}

export function cBench(el, ww, ctx) {
  const { h, audio } = ww;
  const panel = irPanel(h, ww);
  const note = h('div', { class: 'space-help' }, 'your C is compiled by clang on the Mac; the sound it makes comes back and is drawn here');
  el.replaceChildren(panel.el, note);
  let step = {};
  return {
    step(s) { step = s || {}; },
    async run(code, s) {
      step = s || step;
      const r = await runC(ww, code, { lang: 'c', mode: step.mode, seconds: step.seconds || 3 });
      if (r.samples) r.shown = panel.show(r.samples, 'from your C');
      return r;
    },
    stop() { panel.stop(); audio.stopAll(); },
    destroy() { panel.stop(); },
  };
}
