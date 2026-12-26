// circuit, the deep chapter's benches: three more little circuits with sliders (a coupling capacitor,
// an op-amp, a transistor switch), a board to poke with a multimeter, and the lab: the JavaScript
// calculator with a drawing above it (a captured bus, a measured filter) that the step supplies.
import * as E from './elec.js';
import * as D from './deep.js';
import { makeSim, hookShowMe, parseSettings } from './benches.js';

const COLOR = '#e8875f', INK = '#e4e4e4', DIM = '#949494', FAINT = '#646464', BLUE = '#7fb2e5', BAD = '#ef7d6b', GOLD = '#f2c46a';
const hz = f => (f >= 1000 ? +(f / 1000).toPrecision(3) + ' kHz' : f >= 10 ? Math.round(f) + ' Hz' : +f.toPrecision(2) + ' Hz');
const farads = c => (c >= 0.9995e-6 ? +(c * 1e6).toPrecision(3) + ' µF' : +(c * 1e9).toPrecision(3) + ' nF');
/** a resistor drawn left to right from (x, y), `len` long */
const zig = (x, y, len) => { const lead = (len - 36) / 2; return `M${x} ${y} h${lead} l3 -6 l6 12 l6 -12 l6 12 l6 -12 l6 12 l3 -6 h${lead}`; };
const ground = (x, y) => `M${x - 12} ${y} h24 M${x - 7} ${y + 5} h14 M${x - 3} ${y + 10} h6`;

// ------------------------------------------------------------------ a coupling capacitor and the input it feeds

const CP_R = [32, 600, 1000, 10000, 22000, 47000, 100000, 1000000];
const CP_C = E.series(E.E6, 1e-8, 1e-3);
export const couplingBench = makeSim({
  title: 'a capacitor in the signal path, then the next input',
  controls: [
    { key: 'r', label: 'R (the input it feeds)', values: CP_R, init: 100000, fmt: r => E.si(r, 'Ω') },
    { key: 'c', label: 'C (the coupling capacitor)', values: CP_C, init: 1e-8, fmt: farads, parse: v => +v },
  ],
  derive: s => { const fc = E.rcCutoff(s.r, s.c); return { ...s, fc, loss20: D.db(D.hpGain(20, fc)), x20: D.reactance(20, s.c) }; },
  draw(view, d) {
    const W = 380, H = 126, x0 = 164, lx = f => x0 + Math.log10(f) / Math.log10(20000) * W, ly = g => 20 + (1 - g) * H;
    let p = '';
    for (let i = 0; i <= 140; i++) { const f = 20000 ** (i / 140); p += (i ? 'L' : 'M') + lx(f).toFixed(1) + ' ' + ly(D.hpGain(f, d.fc)).toFixed(1); }
    const fx = lx(Math.max(1, Math.min(20000, d.fc)));
    view.innerHTML = `<svg viewBox="0 0 560 190" class="cir-svg">
      <text x="6" y="40" fill="${DIM}" font-size="11">in</text>
      <path d="M22 36 H58 M58 22 V50 M66 22 V50 M66 36 H112" fill="none" stroke="${INK}" stroke-width="2"/>
      <text x="62" y="16" fill="${DIM}" font-size="11" text-anchor="middle">C</text>
      <circle cx="112" cy="36" r="3" fill="${COLOR}"/><text x="120" y="40" fill="${DIM}" font-size="11">out</text>
      <path d="M112 36 V52 l-6 3 l12 6 l-12 6 l12 6 l-12 6 l12 6 l-6 3 V104 ${ground(112, 104).slice(0)}" fill="none" stroke="${INK}" stroke-width="2"/>
      <text x="90" y="80" fill="${DIM}" font-size="11" text-anchor="end">R</text>
      <text x="6" y="150" fill="${FAINT}" font-size="10">DC stops at the plates.</text>
      <text x="6" y="164" fill="${FAINT}" font-size="10">A wiggle gets across.</text>
      <text x="${x0 - 4}" y="28" fill="${FAINT}" font-size="9" text-anchor="end">all</text><text x="${x0 - 4}" y="${20 + H}" fill="${FAINT}" font-size="9" text-anchor="end">none</text>
      <rect x="${x0}" y="20" width="${W}" height="${H}" fill="#060606" stroke="#313131"/>
      <rect x="${lx(20)}" y="20" width="${x0 + W - lx(20)}" height="${H}" fill="${BLUE}" opacity=".07"/>
      <text x="${x0 + W}" y="${H + 50}" text-anchor="end" fill="${BLUE}" font-size="9.5" opacity=".8">the shaded part is what you can hear: 20 Hz and up</text>
      ${[1, 10, 100, 1000, 10000].map(f => `<line x1="${lx(f)}" y1="20" x2="${lx(f)}" y2="${20 + H}" stroke="#151515"/><text x="${lx(f)}" y="${H + 34}" fill="${FAINT}" font-size="10" text-anchor="middle">${hz(f)}</text>`).join('')}
      <line x1="${fx}" y1="20" x2="${fx}" y2="${20 + H}" stroke="${COLOR}" stroke-dasharray="3 3"/>
      <path d="${p}" fill="none" stroke="${COLOR}" stroke-width="2.4"/></svg>`;
  },
  read: d => `<span>corner <b>${hz(d.fc)}</b></span><span>= 1 ÷ (2π × ${E.si(d.r, 'Ω')} × ${farads(d.c)})</span>` +
    `<span>at 20 Hz: <b>${d.loss20 > -0.05 ? 'no loss' : d.loss20.toFixed(1) + ' dB'}</b></span>` +
    (d.loss20 < -3 ? '<span class="cir-warn">the bass is going missing</span>' : d.loss20 < -0.5 ? '<span>a little thin at the very bottom</span>' : '<span>all the bass arrives</span>'),
  say: d => `R ${d.r} Ω, C ${d.c} F: corner ${d.fc.toFixed(2)} Hz, ${d.loss20.toFixed(2)} dB at 20 Hz`,
});

// ------------------------------------------------------------------ one op-amp stage

const OP_R = E.series(E.E24, 1000, 100000);
const MODES = { buffer: 'buffer', inv: 'inverting', non: 'non-inverting' };
export const opampBench = makeSim({
  title: 'one op-amp, a sine going through it',
  controls: [
    { key: 'amp', label: 'signal in (peak)', min: 0.1, max: 10, step: 0.1, init: 1, fmt: v => '±' + v.toFixed(1) + ' V' },
    { key: 'r1', label: 'R1', values: OP_R, init: 10000, fmt: r => E.si(r, 'Ω') },
    { key: 'rf', label: 'Rf (feedback)', values: OP_R, init: 10000, fmt: r => E.si(r, 'Ω') },
    { key: 'bias', label: 'bias (single supply only)', min: 0, max: 3.3, step: 0.05, init: 0, fmt: v => v.toFixed(2) + ' V' },
  ],
  applyMore(state, s) { if (MODES[s.mode]) state.mode = s.mode; if (D.SUPPLIES[s.supply]) state.supply = s.supply; },
  derive: s => D.opamp({ ...s, mode: s.mode || 'buffer', supply: s.supply || 'pm12' }),
  draw(view, d) {
    const single = d.supply === 'single';
    // the schematic
    const tri = `<path d="M120 46 V134 L196 90 Z" fill="#121212" stroke="${INK}" stroke-width="2"/><text x="128" y="74" fill="${INK}" font-size="13">−</text><text x="128" y="115" fill="${INK}" font-size="13">+</text>`;
    const out = `<path d="M196 90 H240" stroke="${COLOR}" stroke-width="2"/><circle cx="216" cy="90" r="3" fill="${COLOR}"/><text x="244" y="94" fill="${DIM}" font-size="11">out</text>`;
    const fb = d.mode === 'buffer'
      ? `<path d="M216 90 V24 H96 V70 H120" fill="none" stroke="${INK}" stroke-width="2"/><text x="156" y="18" fill="${FAINT}" font-size="10" text-anchor="middle">a plain wire</text>`
      : `<path d="M216 90 V24 H186 M126 24 H96 V70 H120" fill="none" stroke="${INK}" stroke-width="2"/><path d="${zig(126, 24, 60)}" fill="none" stroke="${INK}" stroke-width="2"/><text x="156" y="12" fill="${DIM}" font-size="10.5" text-anchor="middle">Rf ${E.si(d.rf, 'Ω')}</text>`;
    const rest = single ? `<text x="62" y="160" fill="${GOLD}" font-size="10.5">bias ${d.bias.toFixed(2)} V</text>` : '';
    const toRest = (x, y) => (single ? `<path d="M${x} ${y} V146" stroke="${GOLD}" stroke-width="2" fill="none"/><circle cx="${x}" cy="148" r="3" fill="${GOLD}"/>` : `<path d="M${x} ${y} V138 ${ground(x, 138)}" stroke="${INK}" stroke-width="2" fill="none"/>`);
    let ins;
    if (d.mode === 'buffer') ins = `<text x="6" y="114" fill="${BLUE}" font-size="11">in</text><path d="M24 110 H120" stroke="${BLUE}" stroke-width="2"/>`;
    else if (d.mode === 'inv') ins = `<text x="6" y="74" fill="${BLUE}" font-size="11">in</text><path d="${zig(24, 70, 72)}" fill="none" stroke="${INK}" stroke-width="2"/><text x="60" y="58" fill="${DIM}" font-size="10.5" text-anchor="middle">R1 ${E.si(d.r1, 'Ω')}</text>` +
      `<circle cx="96" cy="70" r="3" fill="${INK}"/><path d="M120 110 H100" stroke="${INK}" stroke-width="2"/>${toRest(100, 110)}`;
    else ins = `<text x="48" y="114" fill="${BLUE}" font-size="11">in</text><path d="M66 110 H120" stroke="${BLUE}" stroke-width="2"/><circle cx="96" cy="70" r="3" fill="${INK}"/>` +
      `<path d="${zig(24, 70, 72)}" fill="none" stroke="${INK}" stroke-width="2"/><text x="60" y="58" fill="${DIM}" font-size="10.5" text-anchor="middle">R1 ${E.si(d.r1, 'Ω')}</text>${toRest(24, 70)}`;
    // the scope
    const X0 = 290, W = 258, Y0 = 14, H = 152, vmin = single ? -0.7 : -13.5, vmax = single ? 4 : 13.5, ly = v => Y0 + (vmax - Math.max(vmin, Math.min(vmax, v))) / (vmax - vmin) * H;
    let pin = '', pout = '';
    const sign = d.gain < 0 ? -1 : 1;
    for (let i = 0; i <= 128; i++) {
      const s = Math.sin(i / 128 * 4 * Math.PI), x = X0 + i / 128 * W;
      pin += (i ? 'L' : 'M') + x.toFixed(1) + ' ' + ly(d.centre + d.amp * s).toFixed(1);
      pout += (i ? 'L' : 'M') + x.toFixed(1) + ' ' + ly(Math.max(d.lo, Math.min(d.hi, d.centre + sign * Math.abs(d.gain) * d.amp * s))).toFixed(1);
    }
    view.innerHTML = `<svg viewBox="0 0 560 180" class="cir-svg">${tri}${out}${fb}${ins}${rest}
      <text x="150" y="176" fill="${FAINT}" font-size="10" text-anchor="middle">${D.SUPPLIES[d.supply].name}</text>
      <rect x="${X0}" y="${Y0}" width="${W}" height="${H}" fill="#060606" stroke="#313131"/>
      <line x1="${X0}" y1="${ly(0)}" x2="${X0 + W}" y2="${ly(0)}" stroke="#222"/><text x="${X0 - 4}" y="${ly(0) + 3}" fill="${FAINT}" font-size="9" text-anchor="end">0 V</text>
      <line x1="${X0}" y1="${ly(d.hi)}" x2="${X0 + W}" y2="${ly(d.hi)}" stroke="${BAD}" stroke-dasharray="4 3" opacity=".8"/>
      <line x1="${X0}" y1="${ly(d.lo)}" x2="${X0 + W}" y2="${ly(d.lo)}" stroke="${BAD}" stroke-dasharray="4 3" opacity=".8"/>
      <path d="${pin}" fill="none" stroke="${BLUE}" stroke-width="1.3" opacity=".75"/>
      <path d="${pout}" fill="none" stroke="${COLOR}" stroke-width="2.2"/></svg>
      <div class="cir-legend">blue: in · orange: out · red dashes: the output can't pass ${d.hi} V or ${String(d.lo).replace('-', '−')} V</div>`;
  },
  extra(box, api) {
    const { h } = api.ww;
    const set = (k, v) => () => { api.state[k] = v; api.update(true); };
    for (const [k, name] of Object.entries(MODES)) box.append(h('button', { class: 'btn ghost small', 'data-mode': k, onclick: set('mode', k) }, name));
    box.append(h('span', { class: 'cir-gap' }), h('button', { class: 'btn ghost small', 'data-supply': 'pm12', onclick: set('supply', 'pm12') }, '±12 V'),
      h('button', { class: 'btn ghost small', 'data-supply': 'single', onclick: set('supply', 'single') }, '3.3 V only'));
    api.box = box;
  },
  onUpdate(d, api) {
    if (api.box) api.box.querySelectorAll('button').forEach(b => b.classList.toggle('cir-picked', b.dataset.mode === d.mode || b.dataset.supply === d.supply));
  },
  read: d => `<span>${MODES[d.mode]}</span><span>gain <b>${d.gain < 0 ? '−' : ''}${+Math.abs(d.gain).toFixed(2)}</b>${d.mode === 'inv' ? ' = −Rf ÷ R1' : d.mode === 'non' ? ' = 1 + Rf ÷ R1' : ''}</span>` +
    `<span>out wants ${String(+d.wantLo.toFixed(2)).replace('-', '−')} to ${+d.wantHi.toFixed(2)} V</span>` +
    (d.clipped ? '<span class="cir-warn">clipping: the wave is cut flat</span>' : '<span>it fits: clean</span>'),
  say: d => `${d.mode}, gain ${d.gain.toFixed(2)}, out ${d.wantLo.toFixed(2)}..${d.wantHi.toFixed(2)} V${d.clipped ? ' (clipped)' : ''}`,
});

// ------------------------------------------------------------------ a transistor as a switch

const SW_RB = E.series(E.E24, 100, 100000);
const SW_STATE = { off: 'off: the pin is low', starved: 'starved: not enough base current, the load only gets part', thin: 'on, but with no margin: a weak transistor would fail', solid: 'on, hard: a proper switch' };
export const switchBench = makeSim({
  title: 'a pin, a base resistor, an NPN transistor, a load on 5 V',
  controls: [
    { key: 'rb', label: 'base resistor', values: SW_RB, init: 47000, fmt: r => E.si(r, 'Ω') },
    { key: 'load', label: 'the load wants', values: [10, 20, 50, 100, 200], init: 50, fmt: m => m + ' mA' },
  ],
  applyMore(state, s) { if (s.on !== undefined) state.on = s.on === '1' || s.on === 'true'; },
  derive: s => D.bjtSwitch({ ...s, on: s.on !== false }),
  draw(view, d) {
    const share = d.ic / d.load, bar = (v, max) => Math.max(0, Math.min(1, v / max)) * 180;
    view.innerHTML = `<svg viewBox="0 0 560 196" class="cir-svg">
      <text x="8" y="92" fill="${d.on ? COLOR : DIM}" font-size="11">GPIO ${d.on ? '3.3 V' : '0 V'}</text>
      <path d="${zig(72, 104, 84)}" fill="none" stroke="${INK}" stroke-width="2"/><path d="M20 104 H72" stroke="${d.on ? COLOR : INK}" stroke-width="2"/>
      <text x="114" y="126" fill="${DIM}" font-size="10.5" text-anchor="middle">${E.si(d.rb, 'Ω')}</text>
      <circle cx="184" cy="104" r="26" fill="#101010" stroke="${FAINT}"/>
      <path d="M156 104 H172 M172 88 V120 M172 96 L196 80 V56 M172 112 L196 128 V160 ${ground(196, 160)}" fill="none" stroke="${INK}" stroke-width="2"/>
      <path d="M196 128 l-10 -1 l5 -8 z" fill="${INK}"/>
      <text x="216" y="84" fill="${FAINT}" font-size="9.5">collector</text><text x="216" y="134" fill="${FAINT}" font-size="9.5">emitter</text><text x="150" y="96" fill="${FAINT}" font-size="9.5" text-anchor="end">base</text>
      <rect x="170" y="26" width="52" height="30" rx="4" fill="${GOLD}" opacity="${0.12 + share * 0.8}" stroke="${GOLD}"/>
      <text x="196" y="45" fill="${share > 0.5 ? '#0a0a0a' : INK}" font-size="11" text-anchor="middle">load</text>
      <path d="M196 26 V12" stroke="${INK}" stroke-width="2"/><text x="204" y="16" fill="${DIM}" font-size="11">+5 V</text>
      <g transform="translate(310 22)">
        <text x="0" y="10" fill="${DIM}" font-size="10.5">from the pin, into the base: ${d.ib.toFixed(2)} mA</text>
        <rect x="0" y="16" width="180" height="9" fill="#0a0a0a" stroke="#313131"/><rect x="0" y="16" width="${bar(d.ib, 10)}" height="9" fill="${d.pinOver ? BAD : COLOR}"/>
        <line x1="90" y1="13" x2="90" y2="28" stroke="${BAD}"/><text x="186" y="25" fill="${FAINT}" font-size="9">5 mA: enough for a pin</text>
        <text x="0" y="58" fill="${DIM}" font-size="10.5">the transistor could pass: ${d.can > 999 ? '> 999' : d.can.toFixed(0)} mA (×100)</text>
        <rect x="0" y="64" width="180" height="9" fill="#0a0a0a" stroke="#313131"/><rect x="0" y="64" width="${bar(d.can, d.load * 20)}" height="9" fill="${BLUE}"/>
        <line x1="9" y1="61" x2="9" y2="76" stroke="${INK}"/><text x="186" y="73" fill="${FAINT}" font-size="9">white: the load</text>
        <text x="0" y="106" fill="${DIM}" font-size="10.5">the load gets: ${d.ic.toFixed(1)} of ${d.load} mA</text>
        <rect x="0" y="112" width="180" height="9" fill="#0a0a0a" stroke="#313131"/><rect x="0" y="112" width="${share * 180}" height="9" fill="${GOLD}"/>
        <text x="0" y="148" fill="${FAINT}" font-size="10">across the transistor: ${d.vce.toFixed(1)} V · heat ${d.heatMw.toFixed(0)} mW</text>
      </g></svg>`;
  },
  extra(box, api) {
    const b = api.ww.h('button', { class: 'btn ghost small', onclick: () => { api.state.on = api.state.on === false; api.update(true); } }, 'flip the pin');
    box.append(b);
  },
  read: d => `<span><b>${SW_STATE[d.state]}</b></span>` + (d.pinOver ? '<span class="cir-warn">the pin is giving more than 5 mA</span>' : ''),
  say: d => `Rb ${d.rb} Ω, load ${d.load} mA: base ${d.ib.toFixed(2)} mA, collector ${d.ic.toFixed(1)} mA, ${d.state}`,
});

// ------------------------------------------------------------------ a board, a multimeter, a fault to name

const SPOT = { USB: [62, 44], BAT: [176, 150], IN: [286, 44], EN: [330, 112], OUT: [424, 44] };
export function probeBench(el, ww, ctx) {
  const { h } = ww;
  const view = h('div', { class: 'cir-view' });
  const meter = h('div', { class: 'cir-meter' });
  const log = h('div', { class: 'cir-read' });
  const names = h('div', { class: 'cir-names' });
  const info = h('div', { class: 'cir-info' });
  const ohm = h('button', { class: 'btn ghost small', onclick: () => probe('OHM') }, 'Ω: power off, rail to ground');
  el.replaceChildren(h('div', { class: 'panel-title' }, 'a board on the bench · black probe on ground, touch the red one to a point'), view, meter, h('div', { class: 'cir-extra' }, ohm), log,
    h('div', { class: 'panel-title cir-names-title' }, 'when you know, name it'), names, info);
  let fault = 'enable', seen = [], named = null, last = null;
  const state = () => ({ fault, seen: [...seen], named, readings: Object.fromEntries(seen.map(p => [p, D.FAULTS[fault].readings[p]])) });
  function draw() {
    const f = D.FAULTS[fault];
    const dot = id => { const [x, y] = SPOT[id]; return `<g class="cir-hot${last === id ? ' on' : ''}" data-id="${id}"><circle cx="${x}" cy="${y}" r="9" fill="#0a0a0a" stroke="${seen.includes(id) ? COLOR : INK}" stroke-width="2"/><circle cx="${x}" cy="${y}" r="3" fill="${seen.includes(id) ? COLOR : INK}"/><text x="${x}" y="${y - 14}" fill="${DIM}" font-size="10" text-anchor="middle">${id}</text></g>`; };
    const box = (x, y, w, hh, a, b) => `<rect x="${x}" y="${y}" width="${w}" height="${hh}" rx="5" fill="#121212" stroke="${FAINT}"/><text x="${x + w / 2}" y="${y + hh / 2 - (b ? 2 : -4)}" fill="${INK}" font-size="11" text-anchor="middle">${a}</text>` + (b ? `<text x="${x + w / 2}" y="${y + hh / 2 + 12}" fill="${DIM}" font-size="9.5" text-anchor="middle">${b}</text>` : '');
    view.innerHTML = `<svg viewBox="0 0 560 190" class="cir-svg">
      <path d="M40 44 H110 M190 44 H300 M380 44 H470 M150 64 V150 H120 M286 44 V112 M286 112 h8 l3 -5 l5 10 l5 -10 l5 10 l3 -5 h5 M330 112 V64" fill="none" stroke="${INK}" stroke-width="1.6"/>
      <rect x="8" y="32" width="34" height="24" rx="12" fill="#0a0a0a" stroke="${INK}"/><text x="25" y="48" fill="${INK}" font-size="9" text-anchor="middle">USB</text>
      ${box(110, 24, 80, 40, 'charger')}${box(300, 24, 80, 40, 'regulator', '3.3 V')}${box(470, 16, 80, 56, 'the chips', 'MCU · codec')}
      ${box(40, 130, 80, 40, 'LiPo cell')}
      <text x="306" y="132" fill="${FAINT}" font-size="9.5" text-anchor="middle">pull-up</text><text x="352" y="100" fill="${FAINT}" font-size="9.5">enable</text>
      <path d="M510 72 V120 ${ground(510, 120)}" fill="none" stroke="${INK}" stroke-width="1.6"/>
      ${Object.keys(SPOT).map(dot).join('')}
      <text x="280" y="182" fill="${FAINT}" font-size="10" text-anchor="middle">the complaint: ${f.symptom}</text></svg>`;
    const p = last && D.POINTS[last];
    meter.innerHTML = p ? `<b>${f.readings[last]}</b><span>${p.label}</span><small>healthy: ${p.healthy}</small>` : '<b>—.—</b><span>the meter</span><small>click a point on the board</small>';
    log.innerHTML = seen.map(id => `<span>${id} <b>${f.readings[id]}</b></span>`).join('');
    names.replaceChildren(...Object.entries(D.NAMES).map(([k, t]) => h('button', { class: 'cir-name' + (named === k ? ' on' : ''), onclick: () => name(k) }, t)));
    const v = named ? D.judgeFault(fault, state()) : null;
    info.innerHTML = v === true ? `<b>found it.</b><p>${f.why}</p>` : v ? `<p>${v}</p>` : '';
  }
  function probe(id, report = true) { if (!D.POINTS[id]) return; last = id; if (!seen.includes(id)) seen.push(id); draw(); if (report) ctx.report && ctx.report(state()); }
  function name(k, report = true) { if (!D.NAMES[k]) return; named = k; draw(); if (report) ctx.report && ctx.report(state()); }
  function apply(text, report = true) {
    const s = parseSettings(text);
    for (const id of String(s.probe || '').split(',').map(x => x.trim().toUpperCase()).filter(Boolean)) probe(id, false);
    if (s.name) name(s.name, false);
    draw();
    if (report) ctx.report && ctx.report(state());
    return state();
  }
  view.addEventListener('click', e => { const g = e.target.closest('.cir-hot'); if (g) probe(g.dataset.id); });
  draw();
  return {
    step(s) { fault = (s && D.FAULTS[s.fault]) ? s.fault : 'enable'; seen = []; named = null; last = null; draw(); hookShowMe(s, apply); },
    async run(code) { const d = apply(code, false); return { ok: true, ...d, output: d.seen.map(p => p + ' ' + d.readings[p]).join(', ') + (d.named ? '\nnamed: ' + D.NAMES[d.named] : '') }; },
    stop() {}, destroy() {},
  };
}

// ------------------------------------------------------------------ the lab: JavaScript, a table, and a drawing the step brings

export function labBench(el, ww) {
  const { h } = ww;
  const title = h('div', { class: 'panel-title' }, '');
  const fig = h('div', { class: 'cir-view cir-fig' });
  const table = h('div', { class: 'cir-table' });
  const note = h('div', { class: 'cir-info' });
  el.replaceChildren(title, fig, table, note);
  let step = null;
  const toolsOf = s => ({ hex: D.hex, ...(s && s.tools ? (typeof s.tools === 'function' ? s.tools() : s.tools) : {}) });
  function show(s, r) {
    title.textContent = (s && s.panel) || 'your formulas, tried out';
    let f = '';
    if (s && s.figure) { try { f = s.figure(r, s) || ''; } catch (e) { f = ''; } }
    fig.innerHTML = f; fig.style.display = f ? '' : 'none';
    note.innerHTML = (s && s.card) || '';
    const t = s && s.table;
    if (!t) {
      table.replaceChildren(r && r.prints.length ? h('div', { class: 'cir-prints' }, r.prints.map(p => h('div', {}, p))) : (f ? '' : h('div', { class: 'note-empty' }, 'what you print shows here and in the console')));
      return;
    }
    const fmt = x => (x === undefined ? '…' : t.fmt ? t.fmt(x) : typeof x === 'number' ? +x.toFixed(4) : String(x));
    const rows = t.inputs.map(args => {
      const a = Array.isArray(args) ? args : [args];
      const got = r ? D.tryLab(r, t.fn, ...a) : undefined, want = t.want(...a);
      const ok = got !== undefined && (typeof want === 'number' ? Math.abs(got - want) <= (t.tol ?? 1e-3) * Math.max(1, Math.abs(want)) : got === want);
      return h('tr', { class: got === undefined ? '' : ok ? 'ok' : 'off' }, h('td', {}, `${t.fn}(${a.map(x => (t.argFmt ? t.argFmt(x) : x)).join(', ')})`), h('td', {}, fmt(got)), h('td', {}, fmt(want)));
    });
    table.replaceChildren(h('table', {}, h('tr', {}, h('th', {}, 'call'), h('th', {}, 'yours'), h('th', {}, 'should be')), rows));
  }
  return {
    step(s) { step = s; show(s, null); },
    async run(code, s) { s = s || step; const r = D.runLab(code, toolsOf(s)); show(s, r); return r; },
    stop() {}, destroy() {},
  };
}
