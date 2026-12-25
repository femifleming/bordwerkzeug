// The norns benches.
//   nornsBench   an emulator: the 128x64 OLED, K1-K3, E1-E3 (drag or scroll), a PARAMETERS list and a
//                PolyPerc-ish voice. Your script runs in LuaJIT on the Mac inside harness.lua (a tiny
//                matron); the page sends it key / enc / tick lines and draws what it prints.
//                When a script uses them, more appears under the box: a 16x8 grid (click its keys; shift-click
//                holds one down), softcut's two buffers with their heads, the bytes on the MIDI and OSC wires,
//                and the files on the pretend SD card.
//   matronBench  your own matron in C (c.run with lua: true): every frame it prints shows on the same OLED.
//   bootBench    unit files in the editor, and how systemd would bring the machine up with them (boot.js).
import { Session, runScript, runMatron } from './session.js';
import { W, H } from './oled.js';
import { midiText, oscText } from './wire.js';
import { parseUnits, boot } from './boot.js';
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

  // ---- a monome grid: 16 x 8 keys, each with a light of 16 levels
  const GC = 22;                                 // canvas pixels per key
  const gridCanvas = h('canvas', { class: 'norns-grid', width: 16 * GC, height: 8 * GC, title: 'click a key · shift-click holds it down' });
  const gridBox = h('div', { class: 'norns-panel', style: { display: 'none' } }, h('div', { class: 'panel-title' }, 'grid (16 × 8) · click keys, shift-click holds one'), gridCanvas);
  const latched = new Set();
  let gridDown = null;
  function drawGrid() {
    const g = gridCanvas.getContext('2d');
    g.fillStyle = '#1b1c1b'; g.fillRect(0, 0, gridCanvas.width, gridCanvas.height);
    for (let y = 0; y < 8; y++) for (let x = 0; x < 16; x++) {
      const l = session.grid[y * 16 + x], v = l / 15;
      g.fillStyle = l ? `rgb(${Math.round(70 + 185 * v)},${Math.round(62 + 168 * v)},${Math.round(40 + 120 * v)})` : '#2c2e2c';
      g.fillRect(x * GC + 3, y * GC + 3, GC - 6, GC - 6);
      if (latched.has(x + ',' + y)) { g.strokeStyle = '#e8792b'; g.lineWidth = 2; g.strokeRect(x * GC + 2, y * GC + 2, GC - 4, GC - 4); }
    }
  }
  const cell = e => { const r = gridCanvas.getBoundingClientRect(); return [Math.max(0, Math.min(15, Math.floor((e.clientX - r.left) / r.width * 16))), Math.max(0, Math.min(7, Math.floor((e.clientY - r.top) / r.height * 8)))]; };
  gridCanvas.addEventListener('pointerdown', e => {
    const [x, y] = cell(e), k = x + ',' + y;
    gridCanvas.setPointerCapture(e.pointerId);
    if (latched.has(k)) { latched.delete(k); queue.push(`gkey ${x + 1} ${y + 1} 0`); drawGrid(); return; }
    queue.push(`gkey ${x + 1} ${y + 1} 1`);
    if (e.shiftKey) { latched.add(k); drawGrid(); } else gridDown = [x, y];
  });
  const gridUp = () => { if (gridDown) { queue.push(`gkey ${gridDown[0] + 1} ${gridDown[1] + 1} 0`); gridDown = null; } };
  gridCanvas.addEventListener('pointerup', gridUp); gridCanvas.addEventListener('pointercancel', gridUp);

  // ---- softcut: each buffer as a strip of tape, with every voice's loop and head on it
  const cutCanvas = h('canvas', { class: 'norns-cut', width: 480, height: 96 });
  const cutInfo = h('div', { class: 'norns-cutinfo' });
  const jack = (label, line) => h('button', { class: 'btn ghost small', onclick: () => queue.push(line) }, label);
  const cutBox = h('div', { class: 'norns-panel', style: { display: 'none' } }, h('div', { class: 'panel-title' }, 'softcut · two buffers, six heads'), cutCanvas, cutInfo,
    h('div', { class: 'norns-jack' }, h('span', {}, 'input jack'), jack('silent', 'adc 0'), jack('steady 0.5', 'adc 0.5'), jack('220 Hz tone', 'adc 0.5 220')));
  const VC = ['#f2f4f1', '#e8792b', '#9fd6b0', '#8fb6e8', '#e3c35a', '#d58fd0'];
  function drawCut() {
    const c = session.cut, g = cutCanvas.getContext('2d'), cw = cutCanvas.width, sh = 44;
    g.fillStyle = '#0b0c0b'; g.fillRect(0, 0, cw, cutCanvas.height);
    const voices = Object.values(c.voices);
    for (let ch = 1; ch <= 2; ch++) {
      const y0 = (ch - 1) * (sh + 8), b = c.bufs[ch] || { span: 2, bins: [] };
      const span = Math.max(b.span || 2, ...voices.filter(v => v.buffer === ch).map(v => Math.ceil(v.end + 0.5)));
      const X = t => Math.round(t / span * (cw - 2)) + 1;
      g.fillStyle = '#161816'; g.fillRect(0, y0, cw, sh);
      g.fillStyle = '#6f9c8e';
      b.bins.forEach((v, i) => { if (v > 0.003) { const x = Math.round(i / b.bins.length * (b.span / span) * (cw - 2)) + 1, bh = Math.max(1, Math.round(v * (sh - 6))); g.fillRect(x, y0 + (sh - bh) / 2, Math.max(1, Math.ceil((cw - 2) / b.bins.length * (b.span / span)) - 1), bh); } });
      for (const v of voices.filter(v => v.buffer === ch)) {
        g.fillStyle = VC[v.voice - 1]; g.globalAlpha = 0.9;
        g.fillRect(X(v.start), y0 + sh - 3, Math.max(1, X(v.end) - X(v.start)), 2);          // the loop
        g.fillRect(X(Math.max(0, Math.min(span, v.pos))), y0, v.rec ? 3 : 1, sh);             // the head (fat while it records)
        g.globalAlpha = 1;
      }
      g.fillStyle = '#7d857f'; g.font = '9px Menlo, monospace'; g.fillText(`buffer ${ch} · 0 to ${span} s`, 4, y0 + 10);
    }
    cutInfo.replaceChildren(...(voices.length ? voices.map(v => h('div', { style: { color: VC[v.voice - 1] } },
      `voice ${v.voice}  ${v.pos.toFixed(2)} s  loop ${v.start}–${v.end}  rate ${v.rate}  ${v.play ? 'play' : '·'} ${v.rec ? 'REC' : '·'}  pre ${v.preLevel}`)) : [h('div', { class: 'note-empty' }, 'no voice enabled yet')]),
      h('div', { class: 'norns-cutin' }, `input ${c.input.toFixed(2)} · output ${c.out.toFixed(2)}`));
  }

  // ---- the wires: MIDI and OSC bytes, newest last
  const wireList = h('div', { class: 'norns-wire' });
  const wireBox = h('div', { class: 'norns-panel', style: { display: 'none' } }, h('div', { class: 'panel-title' }, 'on the wire · → out of norns, ← into it'), wireList);
  const wants = () => !!(ctx.lesson && ctx.lesson.wire);                                    // a lesson can ask to see engine commands too
  const shown = m => m.kind === 'midi' || wants() || !(m.dir === 'out' && m.port === 57120 && /^2f636f6d6d616e64/.test(m.hex));
  function drawWire() {
    const list = session.wire.filter(shown).slice(-9);
    wireBox.style.display = list.length ? '' : 'none';
    wireList.replaceChildren(...list.map(m => {
      const bytes = m.bytes.map(b => b.toString(16).padStart(2, '0').toUpperCase());
      const groups = m.kind === 'osc' ? bytes.join('').match(/.{1,8}/g) || [] : bytes;
      return h('div', { class: 'norns-msg ' + m.dir },
        h('span', { class: 'who' }, (m.dir === 'out' ? '→ ' : '← ') + (m.kind === 'midi' ? 'midi' : `${m.host}:${m.port}`)),
        h('span', { class: 'what' }, m.kind === 'midi' ? midiText(m.bytes) : oscText(m.bytes)),
        h('code', {}, groups.slice(0, 16).join(' ') + (groups.length > 16 ? ' …' : '')));
    }));
  }

  // ---- the card: files the script wrote under /home/we/dust
  const cardList = h('div', { class: 'norns-card' });
  const cardBox = h('div', { class: 'norns-panel', style: { display: 'none' } }, h('div', { class: 'panel-title' }, 'the SD card · /home/we/dust (pretend: gone when you leave)'), cardList);
  function drawCard() {
    const paths = Object.keys(session.files).sort();
    cardBox.style.display = paths.length ? '' : 'none';
    cardList.replaceChildren(...paths.map(p => h('div', { class: 'norns-file' }, h('b', {}, p.replace('/home/we/dust/', '')),
      h('pre', {}, session.files[p].split('\n').slice(0, 10).join('\n') + (session.files[p].split('\n').length > 10 ? '\n…' : '')))));
  }
  function drawPanels() {
    gridBox.style.display = session.gridOn ? '' : 'none'; if (session.gridOn) drawGrid();
    cutBox.style.display = session.cut.used ? '' : 'none'; if (session.cut.used) drawCut();
    drawWire(); drawCard();
  }

  const device = h('div', { class: 'norns-device' },
    h('div', { class: 'norns-screenwell' }, screen),
    h('div', { class: 'norns-controls' },
      h('div', { class: 'norns-row top' }, key(1), enc(1)),
      h('div', { class: 'norns-row' }, enc(2), enc(3)),
      h('div', { class: 'norns-row' }, key(2), key(3))));
  el.replaceChildren(h('div', { class: 'panel-title' }, 'norns (an emulator) · ', status), device,
    h('div', { class: 'norns-hint' }, 'keys: press · encoders: drag up and down, or scroll'),
    gridBox, cutBox, wireBox, cardBox,
    h('div', { class: 'panel-title', style: { marginTop: '12px' } }, 'parameters'), plist);

  let dirty = false, raf = 0, timer = 0, busy = false, lastTick = 0, demoCode = null, gen = 0;
  const paint = () => { raf = 0; if (dirty) { dirty = false; paintOled(screen, session.oled.front); } };
  session.on('frame', () => { dirty = true; if (!raf) raf = requestAnimationFrame(paint); });
  session.on('sound', s => { if (live()) perc(audio, s); });
  session.on('error', e => { ctx.print && live() && ctx.print('✗ ' + e.friendly + '\n'); });
  session.on('print', t => { live() && ctx.print && ctx.print(t + '\n'); });
  session.on('param', () => drawParams());
  let panelRaf = 0;
  const later = () => { if (!panelRaf) panelRaf = requestAnimationFrame(() => { panelRaf = 0; drawPanels(); }); };
  for (const kind of ['grid', 'wire', 'cut', 'file']) session.on(kind, later);
  session.on('tap', () => { if (live()) { status.textContent = 'K1 tap: on a norns that opens the menu. hold it to reach the script'; setTimeout(() => { if (liveOn) status.textContent = 'running'; }, 2600); } });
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
  async function stopAll() { stopLive(); gen++; queue.length = 0; latched.clear(); gridDown = null; await session.stop(); status.textContent = 'stopped'; }

  async function demo(code) {
    const my = ++gen;
    await session.start(code); await session.sync();
    if (my !== gen) return;
    paintOled(screen, session.oled.front); drawParams(); drawPanels();
    if (!globalThis.WIREWOOD_TEST) startLive();
  }

  return {
    step(s) { if (s.demo && s.demo !== demoCode) { demoCode = s.demo; demo(s.demo); } },
    async run(code, step) {
      await stopAll();
      const my = gen;
      const r = await runScript(session, code, step || {});
      paintOled(screen, session.oled.front); drawParams(); drawPanels();
      if (my === gen && !globalThis.WIREWOOD_TEST && session.id) startLive();
      return r;
    },
    stop() { stopAll(); audio.stopAll(); },
    destroy() { stopAll(); cancelAnimationFrame(raf); cancelAnimationFrame(panelRaf); },
  };
}

/** unit files in the editor; a timeline of the boot they give (the step supplies the machine: step.boot) */
export function bootBench(el, ww) {
  const { h } = ww;
  const chart = h('div', { class: 'norns-boot' }), verdict = h('div', { class: 'norns-bootsay' }, 'run to boot the machine');
  el.replaceChildren(h('div', { class: 'panel-title' }, 'boot · what systemd does with these units'), verdict, chart,
    h('div', { class: 'norns-hint' }, 'a bar runs from launch to ready · ✗ a failed start · the times are pretend, the rules are systemd\'s'));
  return {
    async run(code, step) {
      const machine = (step && step.boot) || {};
      const { units, problems } = parseUnits(code);
      const r = boot(units, machine);
      const end = Math.max(1, ...Object.values(r.rows).flatMap(x => [x.usable || 0, ...x.fails]), ...Object.values(machine.builtin || {})) * 1.1;
      const pct = t => (t / end * 100).toFixed(2) + '%';
      const rows = [...Object.entries(machine.builtin || {}).map(([name, t]) => ({ name, start: 0, usable: t, fails: [], state: 'up', given: true })), ...Object.values(r.rows).sort((a, b) => (a.start ?? 99) - (b.start ?? 99))];
      chart.replaceChildren(...rows.map(x => h('div', { class: 'norns-bootrow ' + x.state },
        h('span', { class: 'name' }, x.name + (x.given ? ' (the system\'s)' : '')),
        h('span', { class: 'lane' },
          x.usable !== null && x.usable !== undefined ? h('i', { class: 'bar', style: { left: pct(x.fails.length ? x.fails[x.fails.length - 1] : x.start), width: `max(2px, ${pct(x.usable - (x.fails.length ? x.fails[x.fails.length - 1] : x.start))})` } }) : null,
          ...x.fails.map(t => h('i', { class: 'fail', style: { left: pct(t) } }, '✗'))),
        h('span', { class: 'when' }, x.state === 'up' ? x.usable.toFixed(2) + ' s' : x.state === 'waiting' ? 'not started' : x.state))),
        ...(r.unstarted || []).map(n => h('div', { class: 'norns-bootrow stuck' }, h('span', { class: 'name' }, n), h('span', { class: 'lane' }), h('span', { class: 'when' }, 'never asked for'))));
      verdict.textContent = r.ok ? `${machine.target} reached: the instrument is up at ${r.reached.toFixed(2)} s` : (r.why || 'the machine did not come up');
      verdict.className = 'norns-bootsay ' + (r.ok ? 'good' : 'bad');
      const text = r.log.map(e => `${e.t.toFixed(2).padStart(5)}  ${e.text}`).join('\n');
      return { ok: !problems.length, code, units, problems, boot: r, output: text + (r.why ? '\n' + r.why : ''), lines: problems, error: problems.length ? problems[0][1] : undefined };
    },
    stop() {}, destroy() {},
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
