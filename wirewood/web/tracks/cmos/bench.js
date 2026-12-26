// The cmos bench: a breadboard with real chips on it. Drag from a pin to another pin and a wire
// joins them (or click one, then the other). Drag a wire's end to move it, or off the pins to take it out
// (a click on a wire takes it out too). Resistors and capacitors sit on the 40106's
// inverters; their values are knobs underneath. Switch the power on and it sounds: the board is
// simulated 48000 times a second (sim.js) and streamed to the speakers, while the pins glow.
//
// What the lesson's checks get (from ctx.report as you play, and from run()): analyse(board),
// see sim.js: measured frequencies, the oscillators' R, C and pitch, wires, the 4017's steps...
import * as S from './sim.js';

const PALETTE = ['40106', '4093', '4040', '4024', '4013', '4017', '4070', '4081', '4071', '4066', '4051', '4046', '4094', '4015', '4069', 'switch', 'led', 'dac', 'ext', 'inp', 'npn', 'cmp', 'slope', 'vac', 'amp'];
const PART_NAME = { switch: 'switch', led: 'led', dac: 'ladder', ext: 'outside signal', inp: 'input stage', npn: 'transistor input', cmp: 'comparator', slope: 'slope', vac: 'vactrol', amp: 'LM386' };
/** the parts of the handmade chapter: every pin in a row [pin, label, side, what it is] */
const HAND = {
  cmp: [['i', 'in', 'in', 'in: a sound, any level from a few tenths of a volt'], ['o', 'out', 'out', 'out: high while the sound is above its middle']],
  slope: [['t', 'trig', 'in', 'trigger: a rising edge starts it, if it is done'], ['cv', 'speed', 'in', 'speed: a voltage here makes it up to eight times faster'], ['o', 'out', 'out', 'out: the slope itself, 0 V up to the supply and back'], ['e', 'END', 'out', 'END: high when the slope is done, low while it moves']],
  vac: [['a', 'in', 'in', 'in: the sound'], ['c', 'light', 'in', 'light: the voltage on the lamp'], ['o', 'out', 'out', 'out: the sound, as loud as the light lets it']],
  amp: [['a', 'in 1', 'in', 'in 1: through its own resistor'], ['b', 'in 2', 'in', 'in 2: through its own resistor'], ['o', 'out', 'out', 'out: to the speaker']],
};
const HAND_SAY = { cmp: 'sound in, square out', slope: 'up, down, done', vac: 'light opens it', amp: 'to an 8 ohm speaker' };
const PART_W = { dac: 120, ext: 96, inp: 96, npn: 96, cmp: 96, slope: 120, vac: 96, amp: 96 };
/** what an outside signal is, in a few words: "0 to 5 V, 4 Hz" */
const volt = x => (x < 0 ? '−' : '') + +Math.abs(x).toFixed(2);
const extSays = c => c.wave === 'dc' ? `${volt(c.hi ?? 5)} V, steady` : c.wave === 'steps' ? `steps, ${S.hz(c.hz ?? 1)}` : `${volt(c.lo ?? 0)} to ${volt(c.hi ?? 5)} V`;
const extHelp = c => `${c.id}: a signal from another instrument, a ${{ sine: 'sine', tri: 'triangle', steps: 'stepped voltage', dc: 'steady voltage' }[c.wave] || 'square'}, ${extSays(c)}` + (c.wave === 'dc' || c.wave === 'steps' ? '' : `, ${S.hz(c.hz ?? 1)}`);
const EXT_KINDS = { gate5: ['a gate, 0 to 5 V', { lo: 0, hi: 5, wave: 'square' }], gate10: ['a gate, 0 to 10 V', { lo: 0, hi: 10, wave: 'square' }], lfo: ['an LFO, −5 to +5 V', { lo: -5, hi: 5, wave: 'tri' }],
  audio: ['audio, −5 to +5 V', { lo: -5, hi: 5, wave: 'sine' }], quiet: ['quiet audio, −0.2 to +0.2 V', { lo: -0.2, hi: 0.2, wave: 'sine' }] };
const WIRE_COLORS = ['#e8875f', '#7fb2e5', '#8fd18a', '#f2c46a', '#d68fc0', '#9fd6b0', '#ef7d6b', '#b9a6f2'];
const PIN_HELP = {
  VSS: '0 V: ground', VDD: 'the supply, + of the battery', NC: 'not connected inside',
  CLK: 'clock in: each edge moves it on one', RST: 'reset: high sends the count back to 0', EN: 'clock inhibit: high freezes the steps',
  CO: 'carry out: high during steps 0 to 4', D: 'data in: the bit that goes in next', STR: 'strobe: while high the outputs follow the register, low freezes them (left alone it sits high here)',
  OE: 'output enable: low disconnects the eight outputs (left alone it sits high here)', QS: 'serial out: the last bit, for chaining another 4094', "QS'": 'serial out, half a clock later',
  SIG: 'signal in: the pitch to follow', COMP: 'comparator in: the VCO, divided, comes back here', VCO: 'the VCO\'s square wave out',
  VCOIN: 'control voltage in: higher voltage, higher pitch', PC1: 'phase comparator 1: SIG XOR COMP', PC2: 'phase comparator 2: pushes the loop up or down',
  INH: 'inhibit: high stops the VCO', C1: 'the VCO\'s timing capacitor', R1: 'the VCO\'s timing resistor', R2: 'an offset resistor: fitted, it sets the lowest pitch',
  DEM: 'demodulator out (unused here)', PCP: 'phase pulses out (unused here)', Z: 'a built-in zener (unused here)',
};
function pinHelp(type, name) {
  let m;
  if (type === '4013') {
    if ((m = name.match(/^CLK(\d)$/))) return 'clock: on each rising edge, Q copies D';
    if ((m = name.match(/^D(\d)$/))) return 'data: what Q becomes at the next clock';
    if ((m = name.match(/^R(\d)$/))) return 'reset: high forces Q low';
    if ((m = name.match(/^S(\d)$/))) return 'set: high forces Q high';
    if (name.startsWith('/Q')) return 'the opposite of Q';
    return 'the stored bit';
  }
  if (type === '4066') return name.startsWith('IN') ? 'signal in' : name.startsWith('OUT') ? `signal out, only while CTL ${name.slice(-1)} is high` : 'control: high closes the switch';
  if (type === '4051') {
    if (/^X\d$/.test(name)) return `input ${name.slice(1)}: goes through to X when the address is ${name.slice(1)}`;
    return { X: 'common out: whichever input the address picks', A: 'address bit worth 1', B: 'address bit worth 2', C: 'address bit worth 4', INH: 'inhibit: high disconnects everything', VEE: 'negative supply (tied to 0 V here)' }[name] || '';
  }
  if (type === '4015') {
    if (name.startsWith('CLK')) return `clock for register ${name.slice(-1)}: each rising edge shifts it`;
    if (name.startsWith('D ')) return `data in for register ${name.slice(-1)}`;
    if (name.startsWith('RST')) return `reset register ${name.slice(-1)} to all zeros`;
    return `bit ${name[1]} of register ${name.slice(-1)}`;
  }
  if (type === '4093') {
    if ((m = name.match(/^A(\d)$/))) return `input A of NAND gate ${m[1]} (an oscillator's capacitor goes here)`;
    if ((m = name.match(/^B(\d)$/))) return `input B of NAND gate ${m[1]}: the gate. High lets its oscillator run, low stops it`;
    if ((m = name.match(/^Y(\d)$/))) return `output of NAND gate ${m[1]}: low only when A and B are both high`;
  }
  if ((type === '4081' || type === '4071') && /^Y\d$/.test(name)) return type === '4081' ? 'output: high only when A and B are both high' : 'output: high when A or B (or both) is high';
  if ((type === '4081' || type === '4071') && /^[AB]\d$/.test(name)) return `input ${name[0]} of gate ${name[1]}`;
  if (PIN_HELP[name]) return PIN_HELP[name];
  if (type === '4069' && (m = name.match(/^A(\d)$/))) return `input of unbuffered inverter ${m[1]} (with a feedback resistor: an amplifier's input)`;
  if (type === '4069' && (m = name.match(/^Y(\d)$/))) return `output of unbuffered inverter ${m[1]}`;
  if ((m = name.match(/^A(\d)$/))) return type === '4070' ? `input A of XOR gate ${m[1]}` : `input of inverter ${m[1]}`;
  if ((m = name.match(/^B(\d)$/))) return `input B of XOR gate ${m[1]}`;
  if ((m = name.match(/^Y(\d)$/))) return type === '4070' ? `output of XOR gate ${m[1]}: high when A and B differ` : `output of inverter ${m[1]}: the opposite of its input`;
  if ((m = name.match(/^Q(\d+)$/))) {
    const k = +m[1];
    if (type === '4017') return `high only on step ${k}`;
    if (type === '4094') return `bit ${k} of the register` + (k === 1 ? ' (the newest)' : k === 8 ? ' (the oldest)' : '');
    return `the clock divided by ${2 ** k}`;
  }
  return '';
}

// ------------------------------------------------------------------ where things go on the board

const PITCH = 26, BODY = 58, W = 660;
function layout(board) {
  const chips = board.chips.filter(c => S.isChip(c.type)), parts = board.chips.filter(c => !S.isChip(c.type));
  const pos = {};
  let y = 100, col = 0, rowH = 0;
  chips.forEach((c, i) => {
    const pins = S.CHIPS[c.type].pins, w = pins / 2 * PITCH + 14;
    if (col === 2) { col = 0; y += rowH; rowH = 0; }
    const x = col === 0 ? 24 : 24 + 330;
    pos[c.id] = { x, y, w, pins };
    rowH = Math.max(rowH, BODY + 140);
    col++;
  });
  let partsY = chips.length ? y + rowH - 30 : 70;
  const widths = parts.map(c => (PART_W[c.type] || 64) + 18);
  // the last row has a free right half: the small parts sit there, next to the chips they're wired to
  const beside = chips.length % 2 === 1 && parts.length && widths.reduce((a, b) => a + b, 0) <= 230;
  let px = beside ? 354 : 24;
  for (const c of parts) { pos[c.id] = { x: px, y: beside ? y + 4 : partsY, w: PART_W[c.type] || 64, part: true }; px += pos[c.id].w + 18; }
  if (beside) partsY = y + 4;
  const H = beside ? y + BODY + 110 : partsY + (parts.length ? 70 : 0) + 40;
  pos.OUT = { x: W - 70, y: partsY, w: 50, part: true };
  return { pos, H: Math.max(H, partsY + 90) };
}
/** where a pin is: { x, y, side: -1 up / 1 down } */
function pinXY(board, L, key) {
  const { id, pin } = S.splitKey(key);
  const p = L.pos[id];
  if (!p) return null;
  if (id === 'OUT') return { x: p.x + 25, y: p.y + 6, side: -1 };
  const c = board.chips.find(q => q.id === id);
  if (!c) return null;
  if (S.isChip(c.type)) {
    const n = +pin, half = p.pins / 2;
    if (n <= half) return { x: p.x + 20 + (n - 1) * PITCH, y: p.y + BODY + 11, side: 1 };
    return { x: p.x + 20 + (p.pins - n) * PITCH, y: p.y - 11, side: -1 };
  }
  if (c.type === 'switch') return { x: p.x + 32, y: p.y + 6, side: -1 };
  if (c.type === 'led') return { x: p.x + 32, y: p.y + 6, side: -1 };
  if (c.type === 'dac') return pin === 'V' ? { x: p.x + 108, y: p.y + 6, side: -1 } : { x: p.x + 14 + (+pin) * 28, y: p.y + 6, side: -1 };
  if (c.type === 'ext') return { x: p.x + 32, y: p.y + 6, side: -1 };
  if (c.type === 'inp' || c.type === 'npn') return { x: p.x + (pin === 'i' ? 16 : 80), y: p.y + 6, side: -1 };
  if (HAND[c.type]) { const l = HAND[c.type], i = l.findIndex(q => q[0] === pin); return i < 0 ? null : { x: p.x + 16 + i * (PART_W[c.type] - 32) / (l.length - 1), y: p.y + 6, side: -1 }; }
  return null;
}

// ------------------------------------------------------------------ the bench

export function cmosBench(el, ww, ctx) {
  const { h, audio } = ww;
  let board = S.normalize({ chips: [], wires: [] });
  let opts = {}, cur = null, sel = null, msg = '', power = false, vol = 0.6;
  let sim = null, timer = 0, raf = 0, nextT = 0, snaps = [], live = new Map(), busy = new Map(), handles = [];
  let reportTimer = 0, destroyed = false, lastR = null;
  let view = 'breadboard';
  try { view = localStorage.getItem('ww:cmos-view') || 'breadboard'; } catch (e) {}

  const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
  svg.setAttribute('class', 'cmos-board');
  const powerBtn = h('button', { class: 'cmos-power', title: 'switch the battery on or off' }, '');
  const volIn = h('input', { type: 'range', min: 0, max: 1, step: 0.01, value: vol, title: 'volume (the pot on the output)' });
  const status = h('span', { class: 'cmos-status' });
  const viewBtn = h('button', { class: 'btn ghost small cmos-viewbtn', title: 'the same circuit as a breadboard of chips, or as a Lunetta panel of jacks' });
  const hint = h('div', { class: 'cmos-hint' });
  const panel = h('div', { class: 'cmos-parts' });
  const meterEl = h('div', { class: 'cmos-meterwrap' });
  const canvas = h('canvas', { class: 'scope cmos-scope', width: 700, height: 120 });
  el.replaceChildren(h('div', { class: 'cmos-bench' },
    h('div', { class: 'cmos-top' }, powerBtn, h('label', { class: 'cmos-vol' }, 'vol', volIn), status, viewBtn),
    h('div', { class: 'cmos-boardwrap' }, svg), hint, canvas, meterEl, panel));
  canvas.style.display = 'none';
  // in the playground, the app's save and open buttons read and write a .ed-text box: give them one that holds the board
  const mirror = ctx.lesson && ctx.lesson.id === '_play' ? h('textarea', { class: 'ed-text cmos-mirror', 'aria-hidden': 'true', tabindex: '-1' }) : null;
  if (mirror) {
    el.append(mirror);
    mirror.addEventListener('input', () => { try { const b = JSON.parse(mirror.value); if (b && b.chips) { msg = 'opened a saved board'; load(b); } } catch (e) { msg = '✗ that file isn\'t a board'; draw(); } });
  }

  // ---------------------------------------------------------------- sound
  function startSound() {
    if (audio.muted) { power = false; drawTop(); return; }
    power = true;
    audio.ctx;
    sim = new S.Sim(board);
    nextT = audio.now + 0.08; snaps = [];
    clearInterval(timer); timer = setInterval(pump, 40);
    pump();
    cancelAnimationFrame(raf); raf = requestAnimationFrame(animate);
    drawTop();
  }
  function stopSound() {
    power = false;
    clearInterval(timer); timer = 0; cancelAnimationFrame(raf);
    handles.forEach(x => x.stop()); handles = [];
    live = new Map(); busy = new Map(); snaps = [];
    canvas.style.display = 'none';
    paintPins(); drawTop();
  }
  function pump() {
    if (!power || !sim) return;
    const c = audio.ctx;
    while (nextT < audio.now + 0.25) {
      const n = 4800, start = nextT;
      const samples = sim.run(n, (t, vals, ch) => snaps.push({ at: start + (t % n || n) / S.SR, vals, ch }), 1600);
      const buf = c.createBuffer(1, n, S.SR);
      buf.getChannelData(0).set(samples);
      const hd = audio.playBuffer(buf, { when: start, gain: vol });
      handles.push(hd); if (handles.length > 12) handles.shift();
      nextT += n / S.SR;
      lastChunk = samples;
    }
  }
  let lastChunk = null, scopeAt = 0;
  function animate() {
    if (!power) return;
    const now = audio.now;
    let s = null;
    while (snaps.length && snaps[0].at <= now) s = snaps.shift();
    if (s) { live = s.vals; busy = s.ch; paintPins(); }
    canvas.style.display = '';
    if (lastChunk && now - scopeAt > 0.05) {
      scopeAt = now;
      let k = 0;                                   // start the picture at an upward edge, so it stands still
      while (k < 2400 && !(lastChunk[k] <= 0 && lastChunk[k + 1] > 0)) k++;
      ww.scope(canvas, lastChunk.subarray(k, k + 1200), { color: '#9fd6c8' });
    }
    raf = requestAnimationFrame(animate);
  }

  // ---------------------------------------------------------------- changing the board
  function change(next, { report = true, rebuild = true } = {}) {
    board = S.normalize(next);
    if (sim) sim.set(board);
    if (rebuild) draw(); else { drawSvg(); if (mirror) mirror.value = JSON.stringify(board, null, 1); }
    if (report) scheduleReport();
  }
  const measure = () => (lastR = S.analyse(board, { seconds: opts.seconds }));
  function scheduleReport(now = false, tell = true) {
    clearTimeout(reportTimer);
    const go = () => { if (destroyed) return; const r = measure(); drawMeter(); if (tell && ctx.report) ctx.report(r); };
    if (now) go(); else reportTimer = setTimeout(go, 220);
  }
  // the meter under the board: a step asks for the rows it wants with sim: { meter: ['peaks', 'probe', 'out', 'pll', 'reg', 'supply'] }
  function drawMeter() {
    const r = lastR, want = opts.meter || [];
    if (!r || !want.length) { meterEl.replaceChildren(); return; }
    const hz = f => (f >= 1000 ? (f / 1000).toFixed(2) + ' kHz' : (f || 0).toFixed(1) + ' Hz'), rows = [];
    if (want.includes('peaks')) rows.push(['at the jack', r.peaks.length ? r.peaks.slice(0, 5).map(p => `${hz(p.f)} ${p.db.toFixed(0)} dB`).join('   ') : 'silence']);
    if (want.includes('probe')) rows.push([probeSelect(), r.probe ? `${hz(r.probe.freq)}, high ${Math.round(r.probe.mean * 100)}% of the time, ${(r.probe.lo * board.power.v).toFixed(1)} to ${(r.probe.hi * board.power.v).toFixed(1)} V` : 'not on a pin yet']);
    if (want.includes('out')) rows.push(['output', `${r.out.vpp.toFixed(2)} V peak to peak, ${r.out.vrms.toFixed(2)} V rms`]);
    if (want.includes('pll')) for (const [id, p] of Object.entries(r.pll)) rows.push([id, `${hz(p.fmin)} to ${hz(p.fmax)}, now ${hz(p.vco)}: ${p.locked ? 'locked' : 'not locked'}`]);
    if (want.includes('reg')) for (const [id, g] of Object.entries(r.reg)) rows.push([id, g.period ? `repeats after ${g.period} shifts` : `${g.states.length} shifts, no repeat seen`]);
    if (want.includes('steps')) for (const [id, m] of Object.entries(r.moves)) rows.push([id, m > 0 ? `${m.toFixed(1)} steps a second` : 'not stepping']);
    if (want.includes('clamp')) for (const [k, ma] of Object.entries(r.clamp)) rows.push([k, ma > 0 ? `${ma.toFixed(2)} mA through a protection diode` : 'no current through the protection diodes']);
    if (want.includes('supply')) rows.push(['supply', `${r.rail.mean.toFixed(2)} V (${r.rail.lo.toFixed(1)} to ${r.rail.hi.toFixed(1)}), about ${r.ma < 0.1 ? r.ma.toFixed(3) : r.ma.toFixed(1)} mA`]);
    if (want.includes('amp')) for (const [id, a] of Object.entries(r.amps)) rows.push([id, `${a.peak.toFixed(2)} V peak, ${a.watts.toFixed(2)} W into 8 Ω, ${a.clipped > 0.001 ? 'clipped ' + Math.round(a.clipped * 100) + '% of the time' : 'not clipping'}`]);
    if (want.includes('ends')) for (const c of board.chips) if (c.type === 'slope') rows.push([c.id, `finishes ${hz(r.f2[c.id + '.e'])}`]);
    // a picture: the first moments of the settled signal at the probe (or the jack), or the control voltage over the whole run
    const tr = opts.trace, sig = tr === 'glide' ? (Object.values(r.pll)[0] || {}).track : tr ? (r.probe || r).wave : null;
    const pic = sig && sig.length ? h('canvas', { class: 'scope cmos-trace', width: 700, height: 90 }) : null;
    if (pic) {
      if (tr === 'glide') ww.scope(pic, Float32Array.from(sig, x => x * 2 - 1), { color: '#9fd6c8' });
      else { const from = Math.floor(sig.length * 0.4), n = Math.min(sig.length - from, Math.round(r.sr * (tr === true ? 0.02 : tr))); let k = from; while (k < sig.length - n && !(sig[k] <= 0 && sig[k + 1] > 0)) k++; ww.scope(pic, sig.subarray(k, k + n), { color: '#9fd6c8' }); }
    }
    meterEl.replaceChildren(h('div', { class: 'cmos-meter' }, pic, rows.map(([k, v]) => h('div', { class: 'cmos-meterrow' }, h('span', {}, k), h('b', {}, v)))));
  }
  /** the probe goes on any output pin: pick it here */
  function probeSelect() {
    const keys = board.chips.flatMap(c => ((S.CHIPS[c.type] || S.PARTS[c.type] || {}).outs || []).map(p => c.id + '.' + p));
    const s = h('select', { class: 'cmos-sel cmos-probesel', title: 'which pin the probe touches' }, h('option', { value: '' }, 'probe: no pin'), keys.map(k => h('option', { value: k, selected: k === board.probe ? true : null }, S.pinName(board, k))));
    s.addEventListener('change', () => { const b = clone(); if (s.value) b.probe = s.value; else delete b.probe; msg = s.value ? `the probe is on ${S.pinName(board, s.value)}` : ''; change(b); });
    return s;
  }
  const clone = () => JSON.parse(JSON.stringify(board));
  const chipOf = (b, id) => b.chips.find(c => c.id === id);

  function clickPin(key) {
    const kind = S.pinKind(board, key);
    if ((opts.build || opts.tools) && !sel && kind === 'in' && key !== 'OUT.i' && !board.wires.some(w => w[1] === key)) {   // build mode: tie unused inputs
      const b = clone(), now = b.tie[key];
      b.tie[key] = now === 'vss' ? 'vdd' : now === 'vdd' ? undefined : 'vss';
      if (!b.tie[key]) delete b.tie[key];
      msg = `${S.pinName(board, key)} ${b.tie[key] ? 'tied to ' + b.tie[key].toUpperCase() : 'left floating'}`;
      change(b); return;
    }
    if (!kind) { msg = 'that pin is power or belongs to a part: wires go between outputs (orange rings) and inputs (blue rings)'; sel = null; draw(); return; }
    if (!sel) { sel = key; msg = `${S.pinName(board, key)}: now click the pin to wire it to, or drag from here (Esc lets go)`; draw(); return; }
    if (sel === key) { sel = null; msg = ''; draw(); return; }
    const r = S.connect(board, sel, key);
    if (typeof r === 'string') { msg = '✗ ' + r; sel = null; draw(); return; }
    msg = `wired ${S.pinName(board, sel)} → ${S.pinName(board, key)}`;
    sel = null;
    change(r);
  }
  function onKey(e) {
    if (e.key !== 'Escape') return;
    if (drag) return dragCancel();
    if (sel) { sel = null; msg = ''; draw(); }
  }
  addEventListener('keydown', onKey);

  // ---------------------------------------------------------------- dragging: press on a pin and pull a wire to another pin;
  // press on a wire and pull its nearer end to another pin (it moves) or off into nothing (it comes out).
  // A press that doesn't travel 5 px is a click, and the click handlers above and below take it as before.
  let drag = null, swallowClick = false, pinAt = new Map();
  const toBoard = e => { const m = svg.getScreenCTM(); return m ? new DOMPoint(e.clientX, e.clientY).matrixTransform(m.inverse()) : null; };
  function pinNear(p, except) {
    let best = null, bd = 18;
    for (const [key, q] of pinAt) {
      if (key === except) continue;
      const d = Math.hypot(q.x - p.x, q.y - p.y);
      if (d < bd) { bd = d; best = key; }
    }
    return best;
  }
  function pinDown(e, key) {
    if (e.button || drag) return;
    const kind = S.pinKind(board, key);
    if (!kind) return;
    if ((opts.build || opts.tools) && kind === 'in' && key !== 'OUT.i' && !board.wires.some(w => w[1] === key)) return;   // build mode: a click ties this pin
    startDrag(e, { from: key });
  }
  function wireDown(e, i) { if (!e.button && !drag) startDrag(e, { wire: i }); }
  function startDrag(e, d) {
    drag = { ...d, x0: e.clientX, y0: e.clientY, p0: toBoard(e), id: e.pointerId, moved: false, line: null, aim: null, hidden: null };
    addEventListener('pointermove', dragMove); addEventListener('pointerup', dragEnd); addEventListener('pointercancel', dragCancel);
  }
  function dragStop() {
    removeEventListener('pointermove', dragMove); removeEventListener('pointerup', dragEnd); removeEventListener('pointercancel', dragCancel);
    if (!drag) return;
    if (drag.line) drag.line.remove();
    if (drag.hidden) drag.hidden.style.display = '';
    for (const k of [drag.aim, drag.from]) if (k && pinEls.get(k)) pinEls.get(k).classList.remove('aim', 'no', 'sel');
    svg.classList.remove('dragging');
    drag = null;
  }
  function dragCancel() { const moved = drag && drag.moved; dragStop(); if (moved) { sel = null; msg = ''; draw(); } }
  function dragMove(e) {
    if (!drag || e.pointerId !== drag.id) return;
    const p = toBoard(e);
    if (!p) return;
    if (!drag.moved) {
      if (Math.hypot(e.clientX - drag.x0, e.clientY - drag.y0) < 5) return;
      if (drag.wire !== undefined) {                        // a wire, picked up by its nearer end: the other end stays in
        const w = board.wires[drag.wire], a = w && pinAt.get(w[0]), b = w && pinAt.get(w[1]);
        if (!a || !b) return dragStop();
        const g = drag.p0 || p;                               // the end nearer to where it was grabbed
        const nearA = Math.hypot(a.x - g.x, a.y - g.y) < Math.hypot(b.x - g.x, b.y - g.y);
        drag.from = nearA ? w[1] : w[0]; drag.was = nearA ? w[0] : w[1];
        drag.hidden = svg.querySelector(`.cmos-wire[data-i="${drag.wire}"]`);
        if (drag.hidden) drag.hidden.style.display = 'none';
      }
      drag.moved = true;
      if (sel && pinEls.get(sel)) pinEls.get(sel).classList.remove('sel');
      sel = null;
      if (pinEls.get(drag.from)) pinEls.get(drag.from).classList.add('sel');
      drag.line = E('path', { class: 'cmos-wire-line cmos-dragline' + (view === 'panel' ? ' cable' : ''),
        stroke: WIRE_COLORS[(drag.wire !== undefined ? drag.wire : board.wires.length) % WIRE_COLORS.length] });
      svg.classList.add('dragging');
    }
    if (!drag.line.isConnected) svg.append(drag.line);
    const a = pinAt.get(drag.from);
    if (!a) return;
    const aim = pinNear(p, drag.from), q = aim ? pinAt.get(aim) : p;
    const d = Math.hypot(q.x - a.x, q.y - a.y), sag = Math.min(90, 14 + d * 0.22);
    drag.line.setAttribute('d', `M${a.x} ${a.y} C ${a.x} ${a.y + sag}, ${q.x} ${q.y + sag}, ${q.x} ${q.y}`);
    if (aim !== drag.aim) {
      if (drag.aim && pinEls.get(drag.aim)) pinEls.get(drag.aim).classList.remove('aim', 'no');
      drag.aim = aim;
      const clash = aim && S.pinKind(board, aim) === S.pinKind(board, drag.from);
      if (aim && pinEls.get(aim)) { pinEls.get(aim).classList.add('aim'); pinEls.get(aim).classList.toggle('no', !!clash); }
      const from = S.pinName(board, drag.from);
      hint.classList.toggle('bad', !!clash);
      hint.textContent = clash ? `✗ ${from} and ${S.pinName(board, aim)} are both ${S.pinKind(board, aim)}puts: a wire goes from an output (orange) to an input (blue)`
        : aim ? `let go to wire ${from} → ${S.pinName(board, aim)}`
        : drag.wire !== undefined ? `holding the end of the wire from ${from}: let go on a pin to move it, anywhere else to take it out (Esc puts it back)`
        : `pulling a wire from ${from}: let go on a pin (orange out → blue in)`;
    }
    e.preventDefault();
  }
  function dragEnd(e) {
    if (!drag || e.pointerId !== drag.id) return;
    const d = drag, p = toBoard(e);
    dragStop();
    if (!d.moved) return;                                   // it was a click
    swallowClick = true; setTimeout(() => { swallowClick = false; }, 0);   // the click this very release makes is not a click on a pin or a wire
    const to = p && pinNear(p, d.from);
    sel = null;
    if (d.wire !== undefined) {
      const w = board.wires[d.wire], name = `${S.pinName(board, w[0])} → ${S.pinName(board, w[1])}`;
      if (!to) { msg = `${view === 'panel' ? 'unpatched' : 'took out the wire'} ${name}`; return change(S.disconnect(board, d.wire)); }
      if (to === d.was) { msg = ''; return draw(); }
      const r = S.connect(S.normalize(S.disconnect(board, d.wire)), d.from, to);
      if (typeof r === 'string') { msg = '✗ ' + r; return draw(); }
      msg = `moved the wire: ${S.pinName(board, d.from)} → ${S.pinName(board, to)}`;
      return change(r);
    }
    if (!to) { msg = ''; return draw(); }
    const r = S.connect(board, d.from, to);
    if (typeof r === 'string') { msg = '✗ ' + r; return draw(); }
    msg = `wired ${S.pinName(board, d.from)} → ${S.pinName(board, to)}`;
    change(r);
  }

  // ---------------------------------------------------------------- drawing: the board
  const NS = 'http://www.w3.org/2000/svg';
  const E = (tag, attrs = {}, ...kids) => {
    const e = document.createElementNS(NS, tag);
    for (const [k, v] of Object.entries(attrs)) if (v != null) { if (k.startsWith('on')) e.addEventListener(k.slice(2), v); else e.setAttribute(k, v); }
    for (const k of kids.flat()) if (k != null) e.append(k.nodeType ? k : document.createTextNode(String(k)));
    return e;
  };
  let pinEls = new Map(), ledEls = new Map(), L = null;

  function drawSvg() {
    if (view === 'panel') return drawPanelView();
    L = layout(board);
    svg.setAttribute('viewBox', `0 0 ${W} ${L.H}`);
    pinEls = new Map(); ledEls = new Map(); pinAt = new Map();
    const g = [], top = [];
    // the breadboard: holes, and the two power rails
    g.push(E('rect', { x: 2, y: 2, width: W - 4, height: L.H - 4, class: 'cmos-pcb' }));
    g.push(E('line', { x1: 16, y1: 18, x2: W - 16, y2: 18, class: 'cmos-rail vdd' }), E('text', { x: 18, y: 13, class: 'cmos-railt' }, `+${board.power.v} V (VDD)`));
    g.push(E('line', { x1: 16, y1: L.H - 14, x2: W - 16, y2: L.H - 14, class: 'cmos-rail vss' }), E('text', { x: 18, y: L.H - 19, class: 'cmos-railt' }, '0 V (VSS)'));
    for (const c of board.chips) {
      const p = L.pos[c.id];
      if (!p) continue;
      if (S.isChip(c.type)) g.push(drawChip(c, p));
      else top.push(drawPart(c, p));                    // switches, LEDs, the DAC: drawn over the wires
    }
    top.push(drawJack(L.pos.OUT));
    // the 4017 picking an oscillator's resistor: a dashed bus
    for (const c of board.chips) if (S.OSC_CELLS[c.type]) for (const [n, cell] of Object.entries(c.cells)) if (typeof cell.r === 'string' && L.pos[cell.r]) {
      const a = L.pos[cell.r], b = pinXY(board, L, c.id + '.' + S.OSC_CELLS[c.type][n][0]);
      if (!b) continue;
      const x1 = a.x - 2, y1 = a.y + BODY / 2, by = b.y + b.side * 20;   // from the 4017's side to the oscillator's resistor
      g.push(E('path', { d: `M${x1} ${y1} C ${x1 - 50} ${y1}, ${b.x + 60} ${by + b.side * 90}, ${b.x + 12} ${by}`, class: 'cmos-bus' }, E('title', {}, `${c.id}'s inverter ${n} takes its resistor from ${cell.r}'s steps`)));
    }
    // wires on top
    board.wires.forEach((w, i) => {
      const a = pinXY(board, L, w[0]), b = pinXY(board, L, w[1]);
      if (!a || !b) return;
      const isPart = k => { const id = S.splitKey(k).id; return id === 'OUT' || (L.pos[id] && L.pos[id].part); };
      if (isPart(w[0])) a.side = b.y > a.y + 10 ? 1 : b.y < a.y - 10 ? -1 : b.side;   // a part's wire leaves towards the other end
      if (isPart(w[1])) b.side = a.y > b.y + 10 ? 1 : a.y < b.y - 10 ? -1 : a.side;
      const d = Math.hypot(b.x - a.x, b.y - a.y), lift = Math.min(150, 34 + d * 0.32);
      const cy = y => Math.max(26, Math.min(L.H - 26, y));            // keep the wires on the board
      const path = `M${a.x} ${a.y} C ${a.x} ${cy(a.y + a.side * lift)}, ${b.x} ${cy(b.y + b.side * lift)}, ${b.x} ${b.y}`;
      const col = WIRE_COLORS[i % WIRE_COLORS.length];
      g.push(E('g', { class: 'cmos-wire', 'data-i': i, onpointerdown: e => wireDown(e, i), onclick: e => { e.stopPropagation(); msg = `took out the wire ${S.pinName(board, w[0])} → ${S.pinName(board, w[1])}`; change(S.disconnect(board, i)); } },
        E('title', {}, `${S.pinName(board, w[0])} → ${S.pinName(board, w[1])} (click to take it out, or drag an end to move it)`),
        E('path', { d: path, class: 'cmos-wire-hit' }),
        E('path', { d: path, class: 'cmos-wire-line', stroke: col })));
    });
    if (board.probe && pinAt.has(board.probe)) { const q = pinAt.get(board.probe); top.push(E('rect', { x: q.x - 12, y: q.y - 12, width: 24, height: 24, class: 'cmos-probe' }, E('title', {}, 'the probe is on this pin'))); }
    svg.replaceChildren(...g, ...top);
    paintPins();
  }

  // ---------------------------------------------------------------- drawing: the Lunetta panel (the same circuit, as modules with jacks)
  function drawPanelView() {
    pinEls = new Map(); ledEls = new Map(); pinAt = new Map();
    const PW = 206, GAP = 10, cols = [16, 16, 16], mods = [], jacks = new Map();
    const chips = board.chips.filter(c => S.isChip(c.type)), parts = board.chips.filter(c => !S.isChip(c.type));
    const place = hgt => { let k = 0; for (let i = 1; i < 3; i++) if (cols[i] < cols[k] - 4) k = i; const y = cols[k]; cols[k] += hgt + GAP; return { x: 12 + k * (PW + GAP), y }; };
    const rowsOf = c => {
      const lines = [];
      for (const grp of S.PANEL[c.type] || []) {
        const [ins, outs, note] = grp, all = [...ins.map(n => ['in', n]), ...(ins.length && outs.length ? ['→'] : []), ...outs.map(n => ['out', n])];
        let line = [];
        for (const j of all) { if (j !== '→' && line.filter(x => x !== '→').length >= 5) { lines.push(line); line = []; } line.push(j); }
        if (line.length) lines.push(line);
        if (note) lines[lines.length - 1].note = note(c);
      }
      return lines;
    };
    for (const c of [...chips, ...parts, { id: 'OUT', type: 'out' }]) {
      const lines = S.isChip(c.type) ? rowsOf(c) : null;
      const hgt = S.isChip(c.type) ? 34 + lines.length * 46 : 86;
      const at = place(hgt);
      mods.push({ c, lines, hgt, ...at });
    }
    const H = Math.max(...cols) + 6;
    svg.setAttribute('viewBox', `0 0 ${W} ${H}`);
    const g = [E('rect', { x: 2, y: 2, width: W - 4, height: H - 4, class: 'cmos-case' })], top = [];
    const jack = (key, x, y, kind, label, help) => {
      jacks.set(key, { x, y }); pinAt.set(key, { x, y });
      const gg = E('g', { class: 'cmos-pin cmos-jackp ' + kind + (sel === key ? ' sel' : ''), 'data-key': key, onpointerdown: e => pinDown(e, key), onclick: e => { e.stopPropagation(); clickPin(key); } },
        E('title', {}, help), E('circle', { cx: x, cy: y, r: 9 }), E('circle', { cx: x, cy: y, r: 3.4, class: 'cmos-hole' }),
        E('text', { x, y: y + 20, class: 'cmos-jackl' }, label));
      pinEls.set(key, gg);
      return gg;
    };
    for (const m of mods) {
      const { c, x, y, hgt } = m, kids = [];
      kids.push(E('rect', { x, y, width: PW, height: hgt, class: 'cmos-mod' }),
        E('circle', { cx: x + 7, cy: y + 7, r: 2.2, class: 'cmos-screw' }), E('circle', { cx: x + PW - 7, cy: y + 7, r: 2.2, class: 'cmos-screw' }));
      if (S.isChip(c.type)) {
        const def = S.CHIPS[c.type];
        kids.push(E('text', { x: x + 16, y: y + 19, class: 'cmos-modname' }, `${c.id} · ${def.name.replace('CD', '')}`),
          E('text', { x: x + PW - 14, y: y + 19, class: 'cmos-modwhat' }, def.what.replace(/ \(.*\)/, '')));
        m.lines.forEach((line, li) => {
          let jx = x + 22;
          const jy = y + 42 + li * 46;
          for (const j of line) {
            if (j === '→') { kids.push(E('text', { x: jx - 6, y: jy + 4, class: 'cmos-arrow' }, '→')); jx += 12; continue; }
            const [kind, n] = j, key = c.id + '.' + n, name = def.pin[n];
            kids.push(jack(key, jx, jy, kind, name, `${name} (pin ${n}): ${pinHelp(c.type, name)}`));
            jx += 36;
          }
          if (line.note) kids.push(E('text', { x: jx + 2, y: jy + 4, class: 'cmos-modnote' }, line.note));
        });
      } else if (c.type === 'switch') {
        kids.push(E('text', { x: x + 16, y: y + 19, class: 'cmos-modname' }, `${c.id} · switch`),
          E('g', { class: 'cmos-switch' + (c.on ? ' on' : ''), onclick: () => { const b = clone(); chipOf(b, c.id).on = c.on ? 0 : 1; msg = `${c.id} ${c.on ? 'down: low, 0 V' : `up: high, ${board.power.v} V`}`; change(b); } },
            E('title', {}, `${c.id}: click to flip`), E('rect', { x: x + 20, y: y + 40, width: 34, height: 16 }), E('rect', { x: x + (c.on ? 40 : 22), y: y + 42, width: 12, height: 12, class: 'cmos-lever' })),
          jack(c.id + '.o', x + PW - 40, y + 48, 'out', 'out', `${c.id}: ${c.on ? `high (${board.power.v} V)` : 'low (0 V)'}`));
      } else if (c.type === 'led') {
        const led = E('circle', { cx: x + 38, cy: y + 48, r: 9, class: 'cmos-led' });
        ledEls.set(c.id, led);
        kids.push(E('text', { x: x + 16, y: y + 19, class: 'cmos-modname' }, `${c.id} · LED`), led,
          jack(c.id + '.i', x + PW - 40, y + 48, 'in', 'in', `${c.id}: lights when its input is high`));
      } else if (c.type === 'dac') {
        kids.push(E('text', { x: x + 16, y: y + 19, class: 'cmos-modname' }, 'R-2R ladder'));
        ['0', '1', '2'].forEach((bt, k) => kids.push(jack('DAC.' + bt, x + 22 + k * 36, y + 46, 'in', 'bit ' + bt, `bit ${bt} (worth ${2 ** +bt} of 7)`)));
        kids.push(E('text', { x: x + 126, y: y + 50, class: 'cmos-arrow' }, '→'), jack('DAC.V', x + 160, y + 46, 'out', 'volts', `a voltage from 0 to ${board.power.v} V in eight steps`));
      } else if (c.type === 'ext') {
        kids.push(E('text', { x: x + 16, y: y + 19, class: 'cmos-modname' }, `${c.id} · from outside`), E('text', { x: x + 16, y: y + 50, class: 'cmos-modnote' }, extSays(c)),
          jack(c.id + '.o', x + PW - 40, y + 48, 'out', 'out', extHelp(c)));
      } else if (c.type === 'inp' || c.type === 'npn') {
        const say = c.type === 'npn' ? 'NPN: gate in, upside-down logic out' : 'resistors into a chip input';
        kids.push(E('text', { x: x + 16, y: y + 19, class: 'cmos-modname' }, `${c.id} · ${PART_NAME[c.type]}`), E('text', { x: x + 16, y: y + 78, class: 'cmos-modwhat start' }, say),
          jack(c.id + '.i', x + 36, y + 44, 'in', 'in', `${c.id} in: the jack the outside signal arrives at`), E('text', { x: x + 92, y: y + 48, class: 'cmos-arrow' }, '→'),
          jack(c.id + '.o', x + PW - 40, y + 44, 'out', 'out', `${c.id} out: ${c.type === 'npn' ? 'high while the input is under 0.65 V, low above it' : 'what is left after the resistors: safe for a chip'}`));
      } else if (HAND[c.type]) {
        const l = HAND[c.type];
        kids.push(E('text', { x: x + 16, y: y + 19, class: 'cmos-modname' }, `${c.id} · ${PART_NAME[c.type]}`), E('text', { x: x + 16, y: y + 78, class: 'cmos-modwhat start' }, HAND_SAY[c.type]),
          ...l.map(([pin, label, side, what], i) => jack(c.id + '.' + pin, x + 30 + i * (PW - 60) / (l.length - 1), y + 44, side, label, `${c.id} ${what}`)));
      } else if (c.type === 'out') {
        kids.push(E('text', { x: x + 16, y: y + 19, class: 'cmos-modname' }, 'OUT · mixer'),
          E('text', { x: x + 70, y: y + 76, class: 'cmos-modwhat start' }, 'every cable here is mixed'),
          jack('OUT.i', x + 40, y + 46, 'in', 'in', 'the output: everything patched here is mixed (each through its own resistor) and goes to the speakers'),
          E('circle', { cx: x + 150, cy: y + 46, r: 14, class: 'cmos-jack' }), E('circle', { cx: x + 150, cy: y + 46, r: 4.5, class: 'cmos-jackhole' }));
      }
      g.push(E('g', {}, ...kids));
    }
    // patch cables hang under their own weight
    board.wires.forEach((w, i) => {
      const a = jacks.get(w[0]), b = jacks.get(w[1]);
      if (!a || !b) return;
      const d = Math.hypot(b.x - a.x, b.y - a.y), sag = Math.min(110, 26 + d * 0.28);
      const path = `M${a.x} ${a.y} C ${a.x} ${Math.min(H - 8, a.y + sag)}, ${b.x} ${Math.min(H - 8, b.y + sag)}, ${b.x} ${b.y}`;
      top.push(E('g', { class: 'cmos-wire', 'data-i': i, onpointerdown: e => wireDown(e, i), onclick: e => { e.stopPropagation(); msg = `unpatched ${S.pinName(board, w[0])} → ${S.pinName(board, w[1])}`; change(S.disconnect(board, i)); } },
        E('title', {}, `${S.pinName(board, w[0])} → ${S.pinName(board, w[1])} (click to unpatch, or drag an end to move it)`),
        E('path', { d: path, class: 'cmos-wire-hit' }), E('path', { d: path, class: 'cmos-wire-line cable', stroke: WIRE_COLORS[i % WIRE_COLORS.length] }),
        E('circle', { cx: a.x, cy: a.y, r: 5, fill: WIRE_COLORS[i % WIRE_COLORS.length], class: 'cmos-plug' }), E('circle', { cx: b.x, cy: b.y, r: 5, fill: WIRE_COLORS[i % WIRE_COLORS.length], class: 'cmos-plug' })));
    });
    svg.replaceChildren(...g, ...top);
    paintPins();
  }

  function pinEl(key, x, y, kind, label, help) {
    const cls = 'cmos-pin ' + (kind || 'pwr') + (sel === key ? ' sel' : '') + (board.tie[key] ? ' tied' : '');
    const g = E('g', { class: cls, 'data-key': key, onpointerdown: e => pinDown(e, key), onclick: e => { e.stopPropagation(); clickPin(key); } },
      E('title', {}, help),
      E('circle', { cx: x, cy: y, r: 8.5 }),
      E('text', { x, y: y + 3.2, class: 'cmos-pinn' }, label));
    if (kind) { pinEls.set(key, g); pinAt.set(key, { x, y }); }
    return g;
  }

  function drawChip(c, p) {
    const def = S.CHIPS[c.type], half = p.pins / 2, g = [];
    g.push(E('rect', { x: p.x, y: p.y, width: p.w, height: BODY, class: 'cmos-chip' }));
    g.push(E('path', { d: `M${p.x} ${p.y + BODY / 2 - 7} a 7 7 0 0 1 0 14`, class: 'cmos-notch' }));
    g.push(E('text', { x: p.x + p.w / 2, y: p.y + BODY / 2 + 2, class: 'cmos-chipname' }, `${c.id} · ${def.name}`));
    g.push(E('text', { x: p.x + p.w / 2, y: p.y + BODY / 2 + 14, class: 'cmos-chipwhat' }, def.what));
    for (let n = 1; n <= p.pins; n++) {
      const key = c.id + '.' + n, xy = pinXY(board, L, key), name = def.pin[n];
      const kind = def.outs.includes(n) ? 'out' : def.ins.includes(n) ? 'in' : null;
      g.push(E('line', { x1: xy.x, y1: n <= half ? p.y + BODY : p.y, x2: xy.x, y2: xy.y, class: 'cmos-leg' }));
      g.push(E('text', { x: xy.x, y: n <= half ? p.y + BODY - 5 : p.y + 11, class: 'cmos-fn' + (kind ? '' : ' dim') }, name));
      let help = `pin ${n}: ${name}. ${pinHelp(c.type, name)}`;
      if (board.tie[key]) help += ` (tied to ${board.tie[key].toUpperCase()})`;
      g.push(pinEl(key, xy.x, xy.y, kind, n, help));
    }
    // the parts on a 40106's inverters: R from output to input, C from input to ground
    if (S.OSC_CELLS[c.type]) for (const [n, cell] of Object.entries(c.cells)) {
      if (!(cell.c > 0)) continue;
      const [a, y] = S.OSC_CELLS[c.type][n], A = pinXY(board, L, c.id + '.' + a), Y = pinXY(board, L, c.id + '.' + y), s = A.side;
      const lo = Math.min(A.x, Y.x), hi = Math.max(A.x, Y.x);
      const ry = A.y + s * 20, cy = A.y + s * 44;
      const rLabel = cell.ldr ? 'LDR' : typeof cell.r === 'string' ? 'steps' : short(cell.r, 'Ω');
      g.push(E('path', { d: `M${A.x} ${A.y + s * 8} V${ry} M${lo} ${ry} H${lo + 5} M${hi - 5} ${ry} H${hi} M${Y.x} ${ry} V${Y.y + s * 8}`, class: 'cmos-lead' }));
      if (cell.ldr) g.push(E('circle', { cx: (A.x + Y.x) / 2, cy: ry, r: 7, class: 'cmos-ldr', style: `--light:${board.light}` }),
        E('path', { d: `M${(A.x + Y.x) / 2 - 4} ${ry - 2} l3 2 l-3 2 l3 2`, class: 'cmos-ldrz' }));
      else g.push(E('rect', { x: lo + 5, y: ry - 4, width: hi - lo - 10, height: 8, class: 'cmos-res' }));
      g.push(E('text', { x: (A.x + Y.x) / 2 + 3, y: ry + s * 11 + (s > 0 ? 3 : 0), class: 'cmos-val' }, rLabel));
      g.push(E('path', { d: `M${A.x} ${ry} V${cy - s * 2} M${A.x - 7} ${cy - s * 2} H${A.x + 7} M${A.x - 7} ${cy + s * 2} H${A.x + 7} M${A.x} ${cy + s * 2} V${cy + s * 9} M${A.x - 5} ${cy + s * 9} H${A.x + 5}`, class: 'cmos-lead' }));
      g.push(E('text', { x: A.x - 10, y: cy + 3, class: 'cmos-val end' }, short(cell.c, 'F')));
    }
    // an amplifier: the feedback resistor from output to input (and the capacitor beside it); a hold capacitor under a 4066 output
    if (S.AMP_CELLS[c.type]) for (const [n, cell] of Object.entries(c.cells)) {
      if (!(cell.rf > 0)) continue;
      const [a, y] = S.AMP_CELLS[c.type][n], A = pinXY(board, L, c.id + '.' + a), Y = pinXY(board, L, c.id + '.' + y), s = A.side, lo = Math.min(A.x, Y.x), hi = Math.max(A.x, Y.x), ry = A.y + s * 20;
      g.push(E('path', { d: `M${A.x} ${A.y + s * 8} V${ry} M${lo} ${ry} H${lo + 5} M${hi - 5} ${ry} H${hi} M${Y.x} ${ry} V${Y.y + s * 8}`, class: 'cmos-lead' }),
        E('rect', { x: lo + 5, y: ry - 4, width: hi - lo - 10, height: 8, class: 'cmos-res' }),
        E('text', { x: (A.x + Y.x) / 2, y: ry + s * 12 + (s > 0 ? 3 : 0), class: 'cmos-val' }, short(cell.rf, 'Ω')));
      if (cell.cf > 0) g.push(E('text', { x: (A.x + Y.x) / 2, y: ry + s * 23 + (s > 0 ? 3 : 0), class: 'cmos-val' }, '∥ ' + short(cell.cf, 'F')));
    }
    if (c.hold) for (const [pin, f] of Object.entries(c.hold)) if (f > 0) {
      const A = pinXY(board, L, c.id + '.' + pin), s = A.side, cy = A.y + s * 22;
      g.push(E('path', { d: `M${A.x} ${A.y + s * 8} V${cy - s * 2} M${A.x - 7} ${cy - s * 2} H${A.x + 7} M${A.x - 7} ${cy + s * 2} H${A.x + 7} M${A.x} ${cy + s * 2} V${cy + s * 9} M${A.x - 5} ${cy + s * 9} H${A.x + 5}`, class: 'cmos-lead' }),
        E('text', { x: A.x + 10, y: cy + 3, class: 'cmos-val start' }, short(f, 'F')));
    }
    if (c.type === '4046') {
      if (c.r2 > 0) { const r2 = pinXY(board, L, c.id + '.12'); g.push(E('text', { x: r2.x, y: r2.y - 13, class: 'cmos-val' }, short(c.r2, 'Ω'))); }
      const r1 = pinXY(board, L, c.id + '.11'), c1 = pinXY(board, L, c.id + '.6');
      g.push(E('text', { x: r1.x, y: r1.y - 13, class: 'cmos-val' }, short(c.r1 || 10e3, 'Ω')));
      g.push(E('text', { x: c1.x + PITCH / 2, y: c1.y + 22, class: 'cmos-val' }, short(c.c1 || 10e-9, 'F')));
    }
    return E('g', {}, ...g);
  }
  function drawPart(c, p) {
    const g = [];
    if (c.type === 'switch') {
      g.push(E('rect', { x: p.x, y: p.y + 18, width: 64, height: 30, class: 'cmos-partbox' }));
      g.push(E('g', { class: 'cmos-switch' + (c.on ? ' on' : ''), onclick: () => { const b = clone(); chipOf(b, c.id).on = c.on ? 0 : 1; msg = `${c.id} ${c.on ? 'down: low, 0 V' : `up: high, ${board.power.v} V`}`; change(b); } },
        E('title', {}, `${c.id}: click to flip`), E('rect', { x: p.x + 8, y: p.y + 26, width: 30, height: 14 }), E('rect', { x: p.x + (c.on ? 26 : 10), y: p.y + 28, width: 10, height: 10, class: 'cmos-lever' })));
      g.push(E('text', { x: p.x + 50, y: p.y + 37, class: 'cmos-partt' }, c.id));
      g.push(pinEl(c.id + '.o', p.x + 32, p.y + 6, 'out', '', `${c.id}: ${c.on ? `high (${board.power.v} V)` : 'low (0 V)'}`));
    } else if (c.type === 'led') {
      g.push(E('rect', { x: p.x, y: p.y + 18, width: 64, height: 30, class: 'cmos-partbox' }));
      const led = E('circle', { cx: p.x + 20, cy: p.y + 33, r: 8, class: 'cmos-led' });
      ledEls.set(c.id, led);
      g.push(led, E('text', { x: p.x + 46, y: p.y + 37, class: 'cmos-partt' }, c.id));
      g.push(pinEl(c.id + '.i', p.x + 32, p.y + 6, 'in', '', `${c.id}: lights when its input is high (through a resistor, so it doesn't burn)`));
    } else if (c.type === 'dac') {
      g.push(E('rect', { x: p.x, y: p.y + 18, width: 120, height: 34, class: 'cmos-partbox' }));
      g.push(E('text', { x: p.x + 60, y: p.y + 39, class: 'cmos-partt mid' }, 'R-2R ladder: bits → volts'));
      for (const b of ['0', '1', '2']) g.push(pinEl('DAC.' + b, p.x + 14 + (+b) * 28, p.y + 6, 'in', b, `DAC bit ${b} (worth ${2 ** +b} of 7)`));
      g.push(pinEl('DAC.V', p.x + 108, p.y + 6, 'out', 'V', `DAC out: a voltage from 0 to ${board.power.v} V in eight steps`));
    } else if (c.type === 'ext') {
      g.push(E('rect', { x: p.x, y: p.y + 18, width: 96, height: 34, class: 'cmos-partbox out' }), E('text', { x: p.x + 48, y: p.y + 32, class: 'cmos-partt mid' }, c.id + ' · outside'),
        E('text', { x: p.x + 48, y: p.y + 45, class: 'cmos-partt mid' }, extSays(c)), pinEl(c.id + '.o', p.x + 32, p.y + 6, 'out', '', extHelp(c)));
    } else if (c.type === 'inp' || c.type === 'npn') {
      g.push(E('rect', { x: p.x, y: p.y + 18, width: 96, height: 34, class: 'cmos-partbox' }), E('text', { x: p.x + 48, y: p.y + 32, class: 'cmos-partt mid' }, c.id + (c.type === 'npn' ? ' · NPN' : ' · input')),
        E('text', { x: p.x + 48, y: p.y + 45, class: 'cmos-partt mid' }, c.type === 'npn' ? 'upside down' : 'resistors'),
        pinEl(c.id + '.i', p.x + 16, p.y + 6, 'in', '', `${c.id} in: the jack the outside signal arrives at`),
        pinEl(c.id + '.o', p.x + 80, p.y + 6, 'out', '', `${c.id} out: ${c.type === 'npn' ? 'high while the input is under 0.65 V, low above it' : 'what is left after the resistors: safe for a chip'}`));
    } else if (HAND[c.type]) {
      const w = PART_W[c.type], l = HAND[c.type];
      g.push(E('rect', { x: p.x, y: p.y + 18, width: w, height: 34, class: 'cmos-partbox' }), E('text', { x: p.x + w / 2, y: p.y + 32, class: 'cmos-partt mid' }, `${c.id} · ${PART_NAME[c.type]}`),
        E('text', { x: p.x + w / 2, y: p.y + 45, class: 'cmos-partt mid' }, l.map(q => q[1]).join(' ')),
        ...l.map(([pin, , side, what], i) => pinEl(c.id + '.' + pin, p.x + 16 + i * (w - 32) / (l.length - 1), p.y + 6, side, '', `${c.id} ${what}`)));
    }
    return E('g', {}, ...g);
  }
  function drawJack(p) {
    return E('g', {},
      E('circle', { cx: p.x + 25, cy: p.y + 36, r: 15, class: 'cmos-jack' }), E('circle', { cx: p.x + 25, cy: p.y + 36, r: 5, class: 'cmos-jackhole' }),
      E('text', { x: p.x + 25, y: p.y + 66, class: 'cmos-partt mid' }, 'OUT'),
      pinEl('OUT.i', p.x + 25, p.y + 6, 'in', '', 'the output jack: everything wired here is mixed (each through its own resistor) and goes to the speakers'));
  }
  function paintPins() {
    for (const [key, g] of pinEls) {
      const kind = S.pinKind(board, key);
      let v = 0, b = 0;
      if (kind === 'out') { v = live.get(key) ?? 0; b = busy.get(key) || 0; }
      else { const d = board.wires.find(w => w[1] === key); if (d) { v = live.get(d[0]) ?? 0; b = busy.get(d[0]) || 0; } }
      g.classList.toggle('hi', power && v > 0.5 && b < 3);
      g.classList.toggle('buzz', power && b >= 3);
    }
    for (const [id, e] of ledEls) {
      const d = board.wires.find(w => w[1] === id + '.i');
      let on = false;
      if (d) {
        on = power ? (live.get(d[0]) ?? 0) > 0.5 : staticLevel(d[0]) > 0.5;
      }
      e.classList.toggle('on', on);
    }
  }
  /** with the power off, still show logic that doesn't move (switches through gates) */
  function staticLevel(key) {
    const s = new S.Sim(board);
    for (let i = 0; i < 8; i++) s.tick();
    return s.get(key);
  }

  // ---------------------------------------------------------------- drawing: the controls
  function drawTop() {
    powerBtn.textContent = power ? `⏻ on: ${board.power.v} V` : '⏻ power';
    viewBtn.textContent = view === 'panel' ? 'see the breadboard' : 'see it as a panel';
    powerBtn.classList.toggle('on', power);
    const outs = board.wires.filter(w => w[1] === 'OUT.i').length;
    status.textContent = audio.muted ? 'sound is off in the self-test' : !power ? 'switch the power on to hear it' : outs ? `${outs} wire${outs > 1 ? 's' : ''} into the output` : 'nothing wired to OUT yet: silence';
  }
  function knob(label, input, readout) { return h('label', { class: 'cmos-knob' }, h('span', {}, label, ' ', readout), input); }
  /** a slider over a range of resistances, on a log scale */
  function rSlider(value, min, max, onInput, onChange) {
    const steps = 1000, lo = Math.log(min), hi = Math.log(max);
    const toPos = r => Math.round((Math.log(Math.max(min, Math.min(max, r))) - lo) / (hi - lo) * steps);
    const input = h('input', { type: 'range', min: 0, max: steps, step: 1, value: toPos(value) });
    const val = () => +Math.exp(lo + (+input.value / steps) * (hi - lo)).toPrecision(3);
    input.addEventListener('input', () => onInput(val()));
    input.addEventListener('change', () => onChange(val()));
    return input;
  }
  function capSelect(value, onPick) {
    const list = opts.drawer || S.DRAWER;
    const sel = h('select', { class: 'cmos-sel' }, list.map(c => h('option', { value: c, selected: Math.abs(c - value) < c * 0.01 ? true : null }, S.farads(c))));
    if (!list.some(c => Math.abs(c - value) < c * 0.01)) sel.prepend(h('option', { value, selected: true }, S.farads(value)));
    sel.addEventListener('change', () => onPick(+sel.value));
    return sel;
  }

  function drawPanel() {
    const kids = [];
    const anyLdr = board.chips.some(c => S.OSC_CELLS[c.type] && Object.values(c.cells).some(x => x.ldr));
    if (anyLdr) {
      const read = h('b', {}, Math.round(board.light * 100) + '%');
      const input = h('input', { type: 'range', min: 0, max: 1, step: 0.01, value: board.light });
      input.addEventListener('input', () => { board.light = +input.value; read.textContent = Math.round(board.light * 100) + '%'; liveSet(); refreshReadouts(); });
      input.addEventListener('change', () => change(clone(), { rebuild: false }));
      kids.push(h('div', { class: 'cmos-card light' }, h('div', { class: 'cmos-cardh' }, '☀ light on the LDR'), knob('', input, read), h('div', { class: 'cmos-note' }, 'slide left: your hand covers it (dark). Right: a torch on it.')));
    }
    for (const c of board.chips) {
      if (S.OSC_CELLS[c.type]) kids.push(card40106(c));
      else if (c.type === '4017') kids.push(card4017(c));
      else if (c.type === '4046') kids.push(card4046(c));
      else if (S.AMP_CELLS[c.type]) kids.push(card4069(c));
      else if (c.type === '4066' && (opts.hold || opts.add || c.hold)) kids.push(card4066(c));
      else if (c.type === 'ext' || c.type === 'inp' || c.type === 'npn') kids.push(cardOutside(c));
      else if (HAND[c.type]) kids.push(cardHand(c));
    }
    if (opts.mix && outWires().length) kids.push(mixCard());
    if (opts.out && board.outStage) kids.push(outCard());
    if (opts.supply) kids.push(supplyCard());
    if (opts.tools) kids.push(toolCard());
    if (opts.build) kids.push(buildCard());
    if (opts.add) kids.push(h('div', { class: 'cmos-card add' }, h('div', { class: 'cmos-cardh' }, 'the parts box'),
      h('div', { class: 'cmos-addrow' }, opts.add.map(t => h('button', { class: 'btn ghost small', onclick: () => addPart(t) }, '+ ' + (S.CHIPS[t] ? t : PART_NAME[t]))),
        board.chips.length ? h('button', { class: 'btn ghost small', onclick: () => { if (confirm('Clear the whole board?')) { msg = 'a clean board'; change({ chips: [], wires: [], power: board.power }); } } }, 'clear') : null)));
    panel.replaceChildren(...kids);
    refreshReadouts();
  }
  function addPart(t) {
    const b = clone();
    const prefix = S.CHIPS[t] ? 'U' : { switch: 'S', led: 'LED', ext: 'X', inp: 'J', npn: 'T', cmp: 'K', slope: 'E', vac: 'V', amp: 'A' }[t] || 'DAC';
    if (t === 'dac' && b.chips.some(c => c.type === 'dac')) { msg = 'one ladder is enough here'; draw(); return; }
    let k = 1; while (b.chips.some(c => c.id === (t === 'dac' ? 'DAC' : prefix + k))) k++;
    const id = t === 'dac' ? 'DAC' : prefix + k;
    if (S.CHIPS[t] && b.chips.filter(c => S.isChip(c.type)).length >= 6) { msg = 'the breadboard is full: six chips at most'; draw(); return; }
    const made = { cmp: { fc: 1000, hyst: 0.1 }, slope: { rise: 0.005, fall: 0.2 }, vac: { fall: 0.05 }, amp: { vol: 0.3, gain: 20, pad: 1 } }[t];
    b.chips.push(made ? { id, type: t, ...made } : S.OSC_CELLS[t] ? { id, type: t, cells: {} } : t === '4017' ? { id, type: t, steps: [60e3, 50e3, 40e3, 30e3, 45e3, 35e3, 25e3, 20e3, 55e3, 33e3] } : t === '4046' ? { id, type: t, r1: 10e3, c1: 47e-9, cv: 0.5 } : t === 'switch' ? { id, type: t, on: 0 } : t === '4069' ? { id, type: t, cells: {} } : t === 'ext' ? { id, type: t, lo: 0, hi: 5, hz: 2, wave: 'square' } : t === 'inp' ? { id, type: t, ra: 100e3, rb: 0, rc: 0 } : { id, type: t });
    msg = `added ${id}`;
    change(b);
  }
  const readouts = [];
  function refreshReadouts() { for (const f of readouts) f(); }
  /** a knob turning: change the sound now, report a moment later */
  function liveSet() { if (sim) sim.set(board); drawSvg(); scheduleReport(); }

  function card40106(c) {
    const rows = [];
    const fit = opts.fit !== false, units = S.OSC_CELLS[c.type], nand = c.type === '4093', unit = nand ? 'gate' : 'inverter';
    if (fit) rows.push(h('div', { class: 'cmos-fitrow' }, h('span', { class: 'cmos-note' }, 'resistor + capacitor on inverter:'),
      Object.keys(units).map(Number).map(n => h('button', { class: 'cmos-fit' + (c.cells[n] ? ' on' : ''), title: c.cells[n] ? `take the R and C off ${unit} ${n}` : `fit an R and a C to ${unit} ${n}: an oscillator`,
        onclick: () => { const b = clone(), cc = chipOf(b, c.id); if (cc.cells[n]) delete cc.cells[n]; else cc.cells[n] = { r: 47e3, c: (opts.drawer || [47e-9]).includes(47e-9) ? 47e-9 : (opts.drawer || S.DRAWER)[0] }; msg = cc.cells[n] ? `${unit} ${n} is an oscillator now: pins ${units[n][0]} → ${units[n][1]}` + (nand ? `; pin ${units[n][2]} is its gate` : '') : `${unit} ${n} is a plain ${nand ? 'NAND gate' : 'inverter'} again`; change(b); } }, n))));
    for (const [n, cell] of Object.entries(c.cells)) {
      if (!(cell.c > 0)) continue;
      const [a, y, gp] = units[n];
      const fRead = h('b', { class: 'cmos-freq' });
      readouts.push(() => {
        const cell = live() || {};
        const r = cell.ldr ? S.ldrOhms(board.light) : typeof cell.r === 'string' ? null : cell.r;
        fRead.textContent = r ? `≈ ${S.hz(S.oscFreq(r, cell.c))} ${S.noteName(S.oscFreq(r, cell.c))}` : 'pitch from the 4017';
      });
      const live = () => ((chipOf(board, c.id) || { cells: {} }).cells[n]);
      const mode = cell.ldr ? 'ldr' : typeof cell.r === 'string' ? 'seq' : 'pot';
      const seqs = board.chips.filter(x => x.type === '4017');
      const modes = [['pot', 'a pot'], ...(opts.ldr || cell.ldr ? [['ldr', 'an LDR']] : []), ...seqs.map(s => ['seq:' + s.id, `${s.id}'s step resistors`])];
      let rCtl;
      if (mode === 'pot') {
        const rv = h('b', {}, S.ohms(cell.r));
        rCtl = knob('R', rSlider(cell.r, opts.rmin || 1e3, opts.rmax || 1e6,
          v => { live().r = v; rv.textContent = S.ohms(v); refreshReadouts(); liveSet(); },
          v => { live().r = v; change(clone(), { rebuild: false }); }), rv);
      } else rCtl = h('span', { class: 'cmos-note' }, mode === 'ldr' ? 'R is the LDR: use the light slider' : 'R comes from the 4017: one resistor for each step');
      const modeSel = modes.length > 1 ? h('select', { class: 'cmos-sel', title: 'what the timing resistor is' },
        modes.map(([v, t]) => h('option', { value: v, selected: (mode === 'seq' ? 'seq:' + cell.r : mode) === v ? true : null }, t))) : null;
      if (modeSel) modeSel.addEventListener('change', () => {
        const b = clone(), cc = chipOf(b, c.id).cells[n], v = modeSel.value;
        delete cc.ldr;
        if (v === 'ldr') { cc.ldr = true; cc.r = 0; } else if (v.startsWith('seq:')) cc.r = v.slice(4); else cc.r = 47e3;
        change(b);
      });
      const cCtl = knob('C', capSelect(cell.c, v => { const b = clone(); chipOf(b, c.id).cells[n].c = v; change(b); }), '');
      const cvIn = board.wires.find(w => w[1] === c.id + '.' + a && isCv(w[0]));
      let depth = null;
      if (cvIn) {
        const dv = h('b', {}, (cell.depth ?? 2) + ' oct');
        const inp = h('input', { type: 'range', min: 0, max: 4, step: 0.1, value: cell.depth ?? 2 });
        inp.addEventListener('input', () => { live().depth = +inp.value; dv.textContent = inp.value + ' oct'; liveSet(); });
        depth = knob('CV depth', inp, dv);
      }
      rows.push(h('div', { class: 'cmos-cell' },
        h('div', { class: 'cmos-cellh' }, `${unit} ${n}`, h('small', {}, ` pins ${a} → ${y}` + (gp ? `, gate on ${gp}` : '')), fRead),
        h('div', { class: 'cmos-knobs' }, modeSel, rCtl, cCtl, depth)));
    }
    if (!Object.keys(c.cells).length && !fit) return h('span');
    return h('div', { class: 'cmos-card' }, h('div', { class: 'cmos-cardh' }, `${c.id} · ${S.CHIPS[c.type].name}`, removeBtn(c)), ...rows);
  }
  /** does this output carry a voltage (which bends an oscillator's pitch) rather than logic (which starts and stops it)? */
  function isCv(key) {
    const { id, pin } = S.splitKey(key), c = chipOf(board, id);
    if (!c) return false;
    if (c.type === '4066') return !!(c.hold || {})[pin];
    if (S.AMP_CELLS[c.type]) return Object.entries(c.cells).some(([n, x]) => x.rf > 0 && S.CELL[n][1] === +pin);
    return ['dac', 'ext', 'inp', 'vac'].includes(c.type) || (c.type === 'slope' && pin === 'o') || (c.type === '4046' && pin === '13');
  }
  function removeBtn(c) {
    return opts.add ? h('button', { class: 'cmos-x', title: 'take this off the board', onclick: () => {
      const b = clone(); b.chips = b.chips.filter(x => x.id !== c.id);
      b.wires = b.wires.filter(w => S.splitKey(w[0]).id !== c.id && S.splitKey(w[1]).id !== c.id);
      for (const x of b.chips) if (x.cells) for (const cell of Object.values(x.cells)) if (cell.r === c.id) cell.r = 47e3;
      msg = `took ${c.id} off`; change(b);
    } }, '×') : null;
  }
  function card4017(c) {
    const steps = c.steps || [];
    const user = board.chips.find(x => S.OSC_CELLS[x.type] && Object.values(x.cells).some(cell => cell.r === c.id));
    const cap = user ? Object.values(user.cells).find(cell => cell.r === c.id).c : null;
    const reset = board.wires.find(w => w[1] === c.id + '.15');
    const len = reset ? (S.CHIPS['4017'].pin[S.splitKey(reset[0]).pin] || '').replace('Q', '') : '';
    const cols = [];
    for (let k = 0; k < 10; k++) {
      const r = steps[k] || 0, read = h('small', {});
      const show = rr => { read.textContent = rr > 0 ? (cap ? S.noteName(S.oscFreq(rr, cap)) || S.hz(S.oscFreq(rr, cap)) : S.ohms(rr)) : 'rest'; read.title = rr > 0 ? S.ohms(rr) + (cap ? ' → ' + S.hz(S.oscFreq(rr, cap)) : '') : 'no resistor: silence'; };
      show(r);
      const lo = Math.log(opts.smin || 5e3), hi = Math.log(opts.smax || 200e3), N = 200;
      const inp = h('input', { type: 'range', class: 'cmos-vslider', min: 0, max: N, step: 1, value: r > 0 ? Math.max(1, Math.round((Math.log(r) - lo) / (hi - lo) * (N - 1)) + 1) : 0, title: `step ${k}` });
      const val = () => (+inp.value === 0 ? 0 : +Math.exp(lo + (+inp.value - 1) / (N - 1) * (hi - lo)).toPrecision(3));
      inp.addEventListener('input', () => { const cc = chipOf(board, c.id); cc.steps = (cc.steps || []).slice(); while (cc.steps.length < 10) cc.steps.push(0); cc.steps[k] = val(); show(val()); liveSet(); });
      inp.addEventListener('change', () => change(clone(), { rebuild: false }));
      const inUse = !len || k < +len;
      cols.push(h('div', { class: 'cmos-step' + (inUse ? '' : ' unused'), 'data-k': k }, h('span', {}, 'Q' + k), inp, read));
    }
    return h('div', { class: 'cmos-card' }, h('div', { class: 'cmos-cardh' }, `${c.id} · CD4017 step resistors`, removeBtn(c)),
      h('div', { class: 'cmos-note' }, user ? `each step puts its own resistor into ${user.id}'s oscillator (through a CD4066 switch): slide up for higher notes${len ? `; the reset wire makes it ${len} steps long` : ''}. All the way down = a rest.` : 'fit an oscillator and choose "step resistors" as its R to hear these'),
      h('div', { class: 'cmos-steps' }, cols));
  }
  function card4046(c) {
    const fr = h('b', { class: 'cmos-freq' });
    readouts.push(() => { const { fmin, fmax } = S.vcoRange(chipOf(board, c.id) || c); fr.textContent = fmin > 0 ? `${S.hz(fmin)} to ${S.hz(fmax)}` : `top ≈ ${S.hz(fmax)}`; });
    const loop = board.wires.some(w => w[0] === c.id + '.13' && w[1] === c.id + '.9') ? 'PC2' : board.wires.some(w => w[0] === c.id + '.2' && w[1] === c.id + '.9') ? 'PC1' : '';
    const at = v => { const { fmin, span } = S.vcoRange(c); return S.hz(fmin + span * v); };
    const wired = board.wires.some(w => w[1] === c.id + '.9');
    const kids = [];
    if (!wired) {
      const read = h('b', {}, (c.cv ?? 0.5).toFixed(2));
      const inp = h('input', { type: 'range', min: 0, max: 1, step: 0.01, value: c.cv ?? 0.5 });
      inp.addEventListener('input', () => { chipOf(board, c.id).cv = +inp.value; read.textContent = (+inp.value).toFixed(2) + ` (${at(+inp.value)})`; liveSet(); });
      inp.addEventListener('change', () => change(clone(), { rebuild: false }));
      kids.push(knob('VCOIN (pin 9) pot', inp, read));
    } else kids.push(h('span', { class: 'cmos-note' }, loop ? `pin 9 listens to ${loop} through the loop filter: the loop steers the VCO` : 'pin 9 is wired: that wire is the control voltage'));
    if (opts.pll || opts.add) {                                       // the second chapter: R1 and R2 as pots, and the loop filter
      const pot = (label, key, title, min = 5e3) => {
        const rv = h('b', {}, c[key] > 0 ? S.ohms(c[key]) : 'not fitted'), put = v => { chipOf(board, c.id)[key] = v; rv.textContent = S.ohms(v); refreshReadouts(); };
        const k = knob(label, rSlider(c[key] || 1e6, min, 1e6, v => { put(v); liveSet(); }, v => { put(v); change(clone(), { rebuild: false }); }), rv);
        k.title = title; return k;
      };
      const setC = (key, v) => { const b = clone(); chipOf(b, c.id)[key] = v; change(b); };
      kids.push(pot('R1', 'r1', 'how much the control voltage can add to the lowest pitch: smaller R1, wider range'), pot('R2', 'r2', 'the lowest pitch: smaller R2, higher floor'),
        knob('C1', capSelect(c.c1 || 10e-9, v => setC('c1', v)), ''));
      if (loop) kids.push(knob('R3 (loop filter)', rSelect(c.r3 || 100e3, [10e3, 22e3, 47e3, 100e3, 220e3, 470e3, 1e6], v => setC('r3', v)), ''), knob('C2 (loop filter)', capSelect(c.c2 || 1e-6, v => setC('c2', v)), ''));
      return h('div', { class: 'cmos-card' }, h('div', { class: 'cmos-cardh' }, `${c.id} · CD4046`, fr, removeBtn(c)), h('div', { class: 'cmos-knobs' }, kids));
    }
    const rs = [10e3, 22e3, 47e3, 100e3];
    if (!rs.includes(c.r1 || 10e3)) rs.unshift(c.r1);
    const r1 = h('select', { class: 'cmos-sel' }, rs.map(r => h('option', { value: r, selected: r === (c.r1 || 10e3) ? true : null }, S.ohms(r))));
    r1.addEventListener('change', () => { const b = clone(); chipOf(b, c.id).r1 = +r1.value; change(b); });
    kids.push(knob('R1', r1, ''), knob('C1', capSelect(c.c1 || 10e-9, v => { const b = clone(); chipOf(b, c.id).c1 = v; change(b); }), ''));
    return h('div', { class: 'cmos-card' }, h('div', { class: 'cmos-cardh' }, `${c.id} · CD4046`, fr, removeBtn(c)), h('div', { class: 'cmos-knobs' }, kids));
  }
  /** a menu of resistor values; 0 is "none" when the part may be left out */
  function rSelect(value, list, onPick, none = '') {
    const all = [...new Set([...list, ...(value > 0 ? [value] : [])])].sort((a, b) => a - b);
    const s = h('select', { class: 'cmos-sel' }, none ? h('option', { value: 0, selected: value > 0 ? null : true }, none) : null, all.map(r => h('option', { value: r, selected: r === value ? true : null }, S.ohms(r))));
    s.addEventListener('change', () => onPick(+s.value));
    return s;
  }
  const outWires = () => board.wires.filter(w => w[1] === 'OUT.i');
  const set = f => { const b = clone(); f(b); change(b); };
  const mixSelect = w => rSelect(S.mixOhms(board, w[0], w[1]), [2.2e3, 4.7e3, 10e3, 22e3, 47e3, 100e3, 220e3], v => set(b => { b.mix = { ...b.mix, [w[0] + '>' + w[1]]: v }; }));
  function card4069(c) {
    const rows = [h('div', { class: 'cmos-fitrow' }, h('span', { class: 'cmos-note' }, 'feedback resistor on inverter:'), [1, 2, 3, 4, 5, 6].map(n => h('button', { class: 'cmos-fit' + (c.cells[n] ? ' on' : ''), title: c.cells[n] ? `take the feedback resistor off inverter ${n}` : `fit a feedback resistor to inverter ${n}: an amplifier`,
      onclick: () => { msg = c.cells[n] ? `inverter ${n} is a plain inverter again` : `inverter ${n} is an amplifier now: pins ${S.CELL[n][0]} → ${S.CELL[n][1]}`; set(b => { const cc = chipOf(b, c.id); if (cc.cells[n]) delete cc.cells[n]; else cc.cells[n] = { rf: 100e3, rin: 10e3 }; }); } }, n)))];
    for (const [n, cell] of Object.entries(c.cells)) {
      if (!(cell.rf > 0)) continue;
      const [a, y] = S.CELL[n], key = c.id + '.' + a, ins = board.wires.filter(w => w[1] === key), put = (k, v) => set(b => { chipOf(b, c.id).cells[n][k] = v; });
      const caps = [100e-12, 220e-12, 470e-12, 1e-9, 2.2e-9, 4.7e-9, 10e-9, 22e-9, 47e-9];
      const cf = h('select', { class: 'cmos-sel' }, h('option', { value: 0 }, 'none'), caps.map(f => h('option', { value: f, selected: Math.abs(f - (cell.cf || 0)) < f * 0.01 ? true : null }, S.farads(f))));
      cf.addEventListener('change', () => put('cf', +cf.value));
      rows.push(h('div', { class: 'cmos-cell' }, h('div', { class: 'cmos-cellh' }, `amplifier ${n}`, h('small', {}, ` pins ${a} → ${y}`), h('b', { class: 'cmos-freq' }, cell.cf > 0 ? `corner ≈ ${S.hz(1 / (2 * Math.PI * cell.rf * cell.cf))}` : '')),
        h('div', { class: 'cmos-knobs' }, knob('Rf (feedback)', rSelect(cell.rf, [10e3, 22e3, 47e3, 100e3, 220e3, 470e3, 1e6], v => put('rf', v)), ''), knob('Cf (beside Rf)', cf, ''),
          ins.length ? ins.map(w => knob(`Rin from ${S.pinName(board, w[0])}`, mixSelect(w), '')) : h('span', { class: 'cmos-note' }, 'nothing wired to its input yet'))));
    }
    return h('div', { class: 'cmos-card' }, h('div', { class: 'cmos-cardh' }, `${c.id} · CD4069UB`, removeBtn(c)), ...rows);
  }
  function card4066(c) {
    const caps = [1e-9, 10e-9, 47e-9, 100e-9];
    const one = ([out, name]) => { const now = (c.hold || {})[out] || 0, s = h('select', { class: 'cmos-sel' }, h('option', { value: 0 }, 'none'), caps.map(f => h('option', { value: f, selected: Math.abs(f - now) < f * 0.01 ? true : null }, S.farads(f))));
      s.addEventListener('change', () => set(b => { const cc = chipOf(b, c.id); cc.hold = { ...cc.hold, [out]: +s.value }; if (!+s.value) delete cc.hold[out]; })); return knob(name, s, ''); };
    return h('div', { class: 'cmos-card' }, h('div', { class: 'cmos-cardh' }, `${c.id} · CD4066 hold capacitors`, removeBtn(c)), h('div', { class: 'cmos-note' }, 'a capacitor from a switch\'s output to VSS keeps the last voltage while the switch is open'),
      h('div', { class: 'cmos-knobs' }, [[2, 'pin 2'], [3, 'pin 3'], [9, 'pin 9'], [10, 'pin 10']].map(one)));
  }
  /** a signal from outside, or the stage that takes it in */
  function cardOutside(c) {
    const put = (k, v) => set(b => { chipOf(b, c.id)[k] = v; }), kids = [];
    if (c.type === 'npn') return opts.add ? h('div', { class: 'cmos-card' }, h('div', { class: 'cmos-cardh' }, `${c.id} · transistor input`, removeBtn(c)), h('div', { class: 'cmos-note' }, 'a base resistor, an NPN and a resistor up to VDD: any gate over about 0.65 V pulls its output low')) : h('span');
    if (c.type === 'inp') {
      const list = [10e3, 22e3, 47e3, 100e3, 220e3, 470e3, 1e6];
      return h('div', { class: 'cmos-card' }, h('div', { class: 'cmos-cardh' }, `${c.id} · input stage`, removeBtn(c)), h('div', { class: 'cmos-knobs' }, knob('Ra, in series', rSelect(c.ra || 0, list, v => put('ra', v), 'a plain wire'), ''),
        knob('Rb, up to VDD', rSelect(c.rb || 0, list, v => put('rb', v), 'none'), ''), knob('Rc, down to VSS', rSelect(c.rc || 0, list, v => put('rc', v), 'none'), '')));
    }
    if (opts.add) {
      const s = h('select', { class: 'cmos-sel' }, Object.entries(EXT_KINDS).map(([k, [t, x]]) => h('option', { value: k, selected: x.lo === c.lo && x.hi === c.hi && x.wave === c.wave ? true : null }, t)));
      s.addEventListener('change', () => set(b => Object.assign(chipOf(b, c.id), EXT_KINDS[s.value][1])));
      kids.push(knob('what it sends', s, ''));
    }
    if ((opts.add || opts.rate) && c.wave !== 'dc') {
      const rv = h('b', {}, S.hz(c.hz ?? 1)), lo = Math.log(0.2), hi = Math.log(1000), inp = h('input', { type: 'range', min: 0, max: 400, step: 1, value: Math.round((Math.log(c.hz ?? 1) - lo) / (hi - lo) * 400) }), val = () => +Math.exp(lo + inp.value / 400 * (hi - lo)).toPrecision(3);
      inp.addEventListener('input', () => { chipOf(board, c.id).hz = val(); rv.textContent = S.hz(val()); liveSet(); });
      inp.addEventListener('change', () => change(clone(), { rebuild: false }));
      kids.push(knob('how fast', inp, rv));
    }
    return h('div', { class: 'cmos-card' }, h('div', { class: 'cmos-cardh' }, `${c.id} · from another instrument`, removeBtn(c)), h('div', { class: 'cmos-note' }, extHelp(c).replace(c.id + ': ', '')), kids.length ? h('div', { class: 'cmos-knobs' }, kids) : null);
  }
  /** the handmade chapter's parts: a few choices each */
  function cardHand(c) {
    const pick = (k, list, say) => { const s = h('select', { class: 'cmos-sel' }, list.map(v => h('option', { value: v, selected: v === c[k] ? true : null }, say(v)))); s.addEventListener('change', () => set(b => { chipOf(b, c.id)[k] = +s.value; })); return s; };
    const sec = v => (v < 1 ? +(v * 1000).toPrecision(3) + ' ms' : v + ' s'), T = [0.001, 0.002, 0.005, 0.01, 0.02, 0.05, 0.1, 0.2, 0.5, 1, 2];
    const rows = c.type === 'cmp' ? [knob('low-pass in front', pick('fc', [0, 100, 330, 1000, 3300], v => (v ? S.hz(v) : 'none')), ''), knob('hysteresis', pick('hyst', [0, 0.02, 0.05, 0.1, 0.2, 0.5, 2], v => (v ? v + ' V' : 'none')), '')]
      : c.type === 'slope' ? [knob('rise', pick('rise', T, sec), ''), knob('fall', pick('fall', T, sec), '')]
      : c.type === 'vac' ? [knob('how slowly it goes dark', pick('fall', [0.02, 0.05, 0.1, 0.2, 0.5], sec), '')]
      : [knob('volume', pick('vol', [0.05, 0.1, 0.2, 0.3, 0.4, 0.5, 0.6, 0.7, 0.8, 0.9, 1], v => Math.round(v * 100) + '%'), ''), knob('gain', pick('gain', [20, 50, 200], v => '× ' + v), ''), knob('220 kΩ before the pot', pick('pad', [0, 1], v => (v ? 'yes: ÷ 23' : 'no')), '')];
    return h('div', { class: 'cmos-card' }, h('div', { class: 'cmos-cardh' }, `${c.id} · ${PART_NAME[c.type]}`, removeBtn(c)), h('div', { class: 'cmos-knobs' }, rows));
  }
  function mixCard() {
    return h('div', { class: 'cmos-card' }, h('div', { class: 'cmos-cardh' }, 'the mixer: a resistor for each wire into OUT'), h('div', { class: 'cmos-knobs' }, outWires().map(w => knob(S.pinName(board, w[0]), mixSelect(w), ''))));
  }
  function outCard() {
    const o = board.outStage, put = (k, v) => set(b => { b.outStage = { ...b.outStage, [k]: v }; }), st = S.outStage(board);
    const load = h('select', { class: 'cmos-sel' }, [[10e3, 'a line input, 10 kΩ'], [100e3, 'a Eurorack input, 100 kΩ'], [32, 'headphones, 32 Ω']].map(([v, t]) => h('option', { value: v, selected: v === o.load ? true : null }, t)));
    load.addEventListener('change', () => put('load', +load.value));
    return h('div', { class: 'cmos-card' }, h('div', { class: 'cmos-cardh' }, 'the output stage', h('b', { class: 'cmos-freq' }, st && st.fc ? `bass corner ≈ ${S.hz(st.fc)}` : '')), h('div', { class: 'cmos-knobs' },
      knob('C, in series', capSelect(o.c || 0, v => put('c', v)), ''), knob('Ra, in series', rSelect(o.ra || 0, [1e3, 4.7e3, 10e3, 22e3, 47e3, 100e3], v => put('ra', v), 'a plain wire'), ''),
      knob('Rb, jack to VSS', rSelect(o.rb || 0, [1e3, 2.2e3, 4.7e3, 10e3, 100e3], v => put('rb', v), 'none'), ''), knob('plugged into', load, '')));
  }
  function supplyCard() {
    const p = board.power, put = (k, v) => set(b => { b.power[k] = v; });
    const volts = h('select', { class: 'cmos-sel' }, [5, 9, 12, 15].concat([5, 9, 12, 15].includes(p.v) ? [] : [p.v]).map(v => h('option', { value: v, selected: v === p.v ? true : null }, v + ' V')));
    volts.addEventListener('change', () => put('v', +volts.value));
    const bulk = h('select', { class: 'cmos-sel' }, [[0, 'none'], [1e-6, '1 µF'], [10e-6, '10 µF'], [100e-6, '100 µF']].map(([v, t]) => h('option', { value: v, selected: v === (p.bulk || 0) ? true : null }, t)));
    bulk.addEventListener('change', () => put('bulk', +bulk.value));
    return h('div', { class: 'cmos-card' }, h('div', { class: 'cmos-cardh' }, 'the supply'), h('div', { class: 'cmos-knobs' }, knob('VDD', volts, ''),
      opts.supply === 'starve' ? knob('resistor in the + wire', rSelect(p.starve || 0, [1e3, 4.7e3, 10e3, 22e3, 47e3, 100e3], v => put('starve', v), 'a plain wire'), '') : null, opts.supply === 'starve' ? knob('reservoir after it', bulk, '') : null));
  }
  function toolCard() {
    const p = board.power, chips = board.chips.filter(c => S.isChip(c.type));
    return h('div', { class: 'cmos-card build' }, h('div', { class: 'cmos-cardh' }, 'the repair box'), h('div', { class: 'cmos-ticks' }, chips.map(c => h('label', { class: 'cmos-tick' }, h('input', { type: 'checkbox', checked: p.decouple[c.id] ? true : null, onchange: e => set(b => { b.power.decouple = { ...b.power.decouple, [c.id]: e.target.checked }; }) }), `100 nF across ${c.id}'s power pins`))),
      h('div', { class: 'cmos-note' }, 'Click an input pin with no wire on it to tie it to VSS, again for VDD, again to leave it loose. A tied pin has a green dashed ring.'));
  }
  function buildCard() {
    const pw = board.power, w = S.inspect(board);
    const setP = f => set(b => f(b.power));
    const tick = (label, on, f, title) => h('label', { class: 'cmos-tick', title }, h('input', { type: 'checkbox', checked: on ? true : null, onchange: e => setP(p => f(p, e.target.checked)) }), label);
    const volts = h('select', { class: 'cmos-sel' }, [1.5, 3, 4.5, 9, 12, 24].map(v => h('option', { value: v, selected: v === pw.v ? true : null }, v + ' V')));
    volts.addEventListener('change', () => setP(p => { p.v = +volts.value; }));
    const chips = board.chips.filter(c => S.isChip(c.type));
    return h('div', { class: 'cmos-card build' }, h('div', { class: 'cmos-cardh' }, 'before you switch on'),
      h('div', { class: 'cmos-knobs' }, knob('battery', volts, ''), tick('78L05 regulator (steady 5 V)', pw.reg, (p, v) => { p.reg = v; }, 'keeps the pitch steady as the battery runs down')),
      h('div', { class: 'cmos-ticks' },
        chips.map(c => tick(`100 nF across ${c.id}'s power pins`, pw.decouple[c.id], (p, v) => { p.decouple = { ...p.decouple, [c.id]: v }; }, 'a decoupling capacitor: a tiny local reservoir for each chip')),
        tick('1 kΩ in series with every output jack', pw.protect, (p, v) => { p.protect = v; }, 'so a patching mistake (two outputs together) can\'t hurt a chip'),
        tick('10 µF coupling capacitor on OUT', pw.outCap, (p, v) => { p.outCap = v; }, 'lets the wobble through and blocks the DC'),
        tick('10 kΩ resistor + volume pot on OUT', pw.outPot, (p, v) => { p.outPot = v; }, 'brings 9 V down to line level')),
      h('div', { class: 'cmos-note' }, 'Unused inputs: click a red-ringed input pin on the board to tie it to VSS, again for VDD, again to untie.'),
      w.length ? h('ul', { class: 'cmos-warn' }, w.slice(0, 8).map(x => h('li', {}, x.what)), w.length > 8 ? h('li', {}, `…and ${w.length - 8} more`) : null)
        : h('div', { class: 'cmos-allclear' }, '✓ all clear: safe to switch on and plug into a mixer'));
  }

  function draw() {
    if (opts.build) view = 'breadboard';
    readouts.length = 0;
    if (mirror) mirror.value = JSON.stringify(board, null, 1);
    drawSvg(); drawPanel(); drawTop();
    hint.textContent = msg || (opts.build ? 'click a floating input (red ring) to tie it; tick the parts below' : view === 'panel' ? 'drag from a jack to another to patch a cable (orange out → blue in), or click one then the other · drag a cable\'s end to move it, off the jacks to unpatch (or click it) · hover a jack to see what it does' : 'drag from a pin to another to wire them, or click one then the other · drag a wire\'s end to move it, off the pins to take it out (or click it) · hover a pin to see what it does');
    hint.classList.toggle('bad', msg.startsWith('✗'));
    svg.classList.toggle('build', !!opts.build);
    svg.classList.toggle('panel', view === 'panel');
    if (opts.build) for (const x of S.inspect(board)) if (x.key && pinEls.get(x.key)) pinEls.get(x.key).classList.add('float');
  }

  powerBtn.onclick = () => (power ? stopSound() : startSound());
  viewBtn.onclick = () => { view = view === 'panel' ? 'breadboard' : 'panel'; try { localStorage.setItem('ww:cmos-view', view); } catch (e) {} sel = null; draw(); };
  volIn.addEventListener('input', () => { vol = +volIn.value; });
  svg.addEventListener('click', e => { if (swallowClick) { swallowClick = false; e.stopPropagation(); e.preventDefault(); } }, true);   // the click a drag ends with
  svg.addEventListener('click', () => { if (sel) { sel = null; msg = ''; draw(); } });
  draw();

  function load(b) {
    if (typeof b === 'string') { try { b = JSON.parse(b); } catch (e) { return; } }
    if (!b) return;
    sel = null; msg = '';
    board = S.normalize(b);
    if (sim) sim.set(board);
    draw();
    if (cur && b === cur.solution) scheduleReport(true);     // "show me" loaded the answer
  }

  return {
    ownsEditor: true, noRun: true,
    load,
    code: () => JSON.stringify(board),
    step(s) {
      cur = s; msg = ''; sel = null;
      opts = s.sim || (ctx.lesson && ctx.lesson.id === '_play' ? { add: PALETTE, ldr: true, view: 'panel' } : {});
      if (opts.view) view = opts.view;
      if (s.code === undefined) draw();
    },
    async run(code) {
      if (code) load(code);
      const r = S.analyse(board, { seconds: opts.seconds });
      lastR = r; drawMeter();
      const outs = r.toOut.map(k => `${k} ${S.hz(r.freq[k] || 0)}`).join(', ');
      return { ...r, output: outs ? 'into OUT: ' + outs : 'nothing wired to OUT' };
    },
    stop() { stopSound(); },
    destroy() { destroyed = true; dragStop(); stopSound(); clearTimeout(reportTimer); removeEventListener('keydown', onKey); },
  };
}

/** 47000 -> 47k, 4.7e-8 -> 47n (how values are printed on a schematic) */
function short(x, unit) {
  if (!(x > 0)) return '—';
  const P = unit === 'Ω' ? [[1e6, 'M'], [1e3, 'k'], [1, 'R']] : [[1e-6, 'µ'], [1e-9, 'n'], [1e-12, 'p']];
  for (const [m, s] of P) if (x >= m * 0.999 || m === P[P.length - 1][0]) {
    const [i, f] = String(+(x / m).toPrecision(3)).split('.');
    return f ? i + s + f : i + s;            // 4.7k is written 4k7 on schematics: the letter is the decimal point
  }
  return String(x);
}
