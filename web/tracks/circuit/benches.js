// circuit's benches: little circuits with sliders (each reports its state to the lesson as you
// play, so a step passes the moment the circuit is right), a JavaScript calculator for formulas,
// and the SP-1 board map. The maths lives in elec.js; this file only draws and listens.
import * as E from './elec.js';
import { boardSvg, explain } from './sp1.js';

const COLOR = '#e8875f';

// ------------------------------------------------------------------ shared: "show me" for benches with no editor
// The lesson's "show me" button only fills an editor. A sim has no editor, so we listen to that
// button ourselves and set the sliders to the step's solution.
export function hookShowMe(s, apply) {
  if (!s || s.solution === undefined || typeof document === 'undefined') return;
  setTimeout(() => {
    const b = [...document.querySelectorAll('.story .helpers button')].find(x => x.textContent.trim() === 'show me');
    if (b && !b.dataset.cirHooked) { b.dataset.cirHooked = '1'; b.addEventListener('click', () => setTimeout(() => apply(s.solution), 0)); }
  }, 0);
}

/** "r=470 v=5 press=T1,T3" -> { r: '470', v: '5', press: 'T1,T3' } */
export function parseSettings(text) {
  const out = {};
  for (const m of String(text || '').matchAll(/([A-Za-z_]\w*)\s*=\s*([^\s]+)/g)) out[m[1]] = m[2];
  return out;
}

const nearestIn = (values, x) => values.reduce((best, v) => (Math.abs(v - x) < Math.abs(best - x) ? v : best), values[0]);

/**
 * A sim with sliders. spec: { title, controls: [{ key, label, values | min,max,step, init, fmt }],
 *   derive(state) -> full state (with computed things), draw(view, d, ww), read(d) -> html, say(d) -> console text,
 *   extra(box, api) optional: more buttons (api: { state, d(), update(), ww }) }
 */
export function makeSim(spec) {
  return (el, ww, ctx) => {
    const { h } = ww;
    const state = {};
    for (const c of spec.controls) state[c.key] = c.init;
    const view = h('div', { class: 'cir-view' });
    const read = h('div', { class: 'cir-read' });
    const knobs = h('div', { class: 'cir-knobs' });
    const ui = {};
    for (const c of spec.controls) {
      const val = h('b', {}, '');
      const input = c.values
        ? h('input', { type: 'range', min: 0, max: c.values.length - 1, step: 1, value: Math.max(0, c.values.indexOf(c.init)) })
        : h('input', { type: 'range', min: c.min, max: c.max, step: c.step || 'any', value: c.init });
      input.addEventListener('input', () => { state[c.key] = c.values ? c.values[+input.value] : +input.value; update(true); });
      ui[c.key] = { input, val, c };
      knobs.append(h('label', { class: 'cir-knob' }, h('span', {}, c.label, ' ', val), input));
    }
    const extraBox = h('div', { class: 'cir-extra' });
    el.replaceChildren(h('div', { class: 'panel-title' }, spec.title), view, knobs, extraBox, read);
    let d = null;
    function update(report) {
      d = spec.derive({ ...state });
      for (const k in ui) { const { c, val, input } = ui[k]; val.textContent = c.fmt ? c.fmt(state[k]) : state[k]; input.value = c.values ? c.values.indexOf(state[k]) : state[k]; }
      spec.draw(view, d, ww);
      read.innerHTML = spec.read(d);
      if (spec.onUpdate) spec.onUpdate(d, api);
      if (report) ctx.report && ctx.report(d);
      return d;
    }
    function apply(text, report = true) {
      const s = parseSettings(text);
      for (const c of spec.controls) if (s[c.key] !== undefined) {
        const x = c.parse ? c.parse(s[c.key]) : +s[c.key];
        state[c.key] = c.values ? nearestIn(c.values, x) : Math.max(c.min, Math.min(c.max, x));
      }
      if (spec.applyMore) spec.applyMore(state, s);
      return update(report);
    }
    const api = { state, get d() { return d; }, update, ww, apply };
    if (spec.extra) spec.extra(extraBox, api);
    update(false);
    return {
      step(s) { if (s && s.start) apply(s.start, false); hookShowMe(s, apply); },
      async run(code) { const r = apply(code, false); return { ok: true, ...r, output: spec.say ? spec.say(r) : '' }; },
      stop() { spec.stop && spec.stop(api); ww.audio.stopAll(); },
      destroy() { spec.stop && spec.stop(api); },
    };
  };
}

// ------------------------------------------------------------------ 1. Ohm's law, with water beside it

const R_VALUES = E.series(E.E24, 10, 10000).concat([500]).sort((a, b) => a - b);
const flowDur = ma => (ma <= 0.01 ? 0 : Math.max(0.15, Math.min(12, 6 / Math.sqrt(ma))));

export const ohmBench = makeSim({
  title: 'a battery and a resistor',
  controls: [
    { key: 'v', label: 'voltage', min: 0, max: 12, step: 0.1, init: 3, fmt: v => v.toFixed(1) + ' V' },
    { key: 'r', label: 'resistance', values: R_VALUES, init: 1000, fmt: r => E.si(r, 'Ω') },
  ],
  derive: s => { const i = E.ohm.current(s.v, s.r); return { ...s, i, ma: i * 1000, mw: s.v * i * 1000 }; },
  draw(view, d) {
    const dur = flowDur(d.ma), w = Math.max(3, Math.min(22, 2200 / d.r + 3));
    const level = 20 + d.v / 12 * 110;
    view.innerHTML = `<svg viewBox="0 0 560 210" class="cir-svg">
      <g transform="translate(10 10)">
        <path id="loop" d="M40 40 H220 V150 H40 Z" fill="none" stroke="#6b6358" stroke-width="3"/>
        <path d="M40 40 H220 V150 H40 Z" fill="none" stroke="${COLOR}" stroke-width="4" stroke-dasharray="2 16" class="cir-flow" style="animation-duration:${dur || 1}s;${dur ? '' : 'animation:none;opacity:.25'}"/>
        <rect x="24" y="78" width="32" height="34" fill="#151311"/><line x1="26" y1="86" x2="54" y2="86" stroke="#ece3d0" stroke-width="3"/><line x1="32" y1="100" x2="48" y2="100" stroke="#ece3d0" stroke-width="3"/>
        <text x="0" y="128" fill="#9d9384" font-size="12">${d.v.toFixed(1)} V</text>
        <rect x="204" y="70" width="32" height="50" fill="#151311"/><path d="M220 70 l-10 5 l20 6 l-20 6 l20 6 l-20 6 l20 6 l-10 5" fill="none" stroke="#ece3d0" stroke-width="2"/>
        <text x="244" y="100" fill="#9d9384" font-size="12">${E.si(d.r, 'Ω')}</text>
      </g>
      <g transform="translate(310 10)">
        <text x="0" y="12" fill="#6b6358" font-size="11">the same thing, as water</text>
        <rect x="0" y="${150 - level}" width="60" height="${level}" fill="#7fb2e5" opacity=".55"/><rect x="0" y="20" width="60" height="130" fill="none" stroke="#6b6358"/>
        <text x="0" y="170" fill="#9d9384" font-size="11">height = volts</text>
        <rect x="60" y="${140 - w / 2}" width="170" height="${w}" fill="#7fb2e5" opacity=".35"/>
        <line x1="62" y1="140" x2="228" y2="140" stroke="#7fb2e5" stroke-width="${Math.max(1, w - 2)}" stroke-dasharray="3 14" class="cir-flow" style="animation-duration:${dur || 1}s;${dur ? '' : 'animation:none;opacity:.2'}"/>
        <text x="80" y="${128 - w / 2}" fill="#9d9384" font-size="11">narrow pipe = more ohms</text>
      </g></svg>`;
  },
  read: d => `<span>current <b>${d.ma < 1 ? d.ma.toFixed(3) : d.ma.toFixed(1)} mA</b></span><span>= ${d.v.toFixed(1)} V ÷ ${E.si(d.r, 'Ω')}</span><span>heat ${d.mw.toFixed(1)} mW</span>`,
  say: d => `${d.v} V across ${d.r} Ω: ${d.ma.toFixed(2)} mA`,
});

// ------------------------------------------------------------------ 2. the voltage divider

const RK = E.series(E.E24, 1000, 100000);
export const dividerBench = makeSim({
  title: 'two resistors in a row',
  controls: [
    { key: 'vin', label: 'in', min: 0, max: 5, step: 0.1, init: 3.3, fmt: v => v.toFixed(1) + ' V' },
    { key: 'r1', label: 'R1 (top)', values: RK, init: 10000, fmt: r => E.si(r, 'Ω') },
    { key: 'r2', label: 'R2 (bottom)', values: RK, init: 22000, fmt: r => E.si(r, 'Ω') },
  ],
  derive: s => { const vout = E.divider(s.vin, s.r1, s.r2); return { ...s, vout, ratio: s.r2 / (s.r1 + s.r2), count: E.adc(vout), over: vout > E.ADC_FULL, ua: s.vin / (s.r1 + s.r2) * 1e6 }; },
  draw(view, d) {
    const y = 40 + 140 * (1 - d.vout / Math.max(0.01, d.vin));
    view.innerHTML = `<svg viewBox="0 0 560 230" class="cir-svg">
      <text x="70" y="22" fill="#ece3d0" font-size="13" text-anchor="middle">${d.vin.toFixed(1)} V</text>
      <line x1="70" y1="28" x2="70" y2="46" stroke="#ece3d0" stroke-width="2"/>
      <path d="M70 46 l-10 5 l20 7 l-20 7 l20 7 l-20 7 l20 7 l-10 5 V110" fill="none" stroke="#ece3d0" stroke-width="2"/>
      <text x="92" y="74" fill="#9d9384" font-size="12">R1 ${E.si(d.r1, 'Ω')}</text>
      <circle cx="70" cy="114" r="5" fill="${COLOR}"/>
      <line x1="70" y1="114" x2="210" y2="114" stroke="${COLOR}" stroke-width="2"/>
      <path d="M70 118 V130 l-10 5 l20 7 l-20 7 l20 7 l-20 7 l20 7 l-10 5 V196" fill="none" stroke="#ece3d0" stroke-width="2"/>
      <text x="92" y="166" fill="#9d9384" font-size="12">R2 ${E.si(d.r2, 'Ω')}</text>
      <path d="M52 198 h36 M58 205 h24 M64 212 h12" stroke="#ece3d0" stroke-width="2"/>
      <rect x="210" y="96" width="120" height="36" rx="6" fill="#24201c" stroke="${COLOR}"/>
      <text x="270" y="119" fill="#ece3d0" font-size="12" text-anchor="middle">ADC · P0.28</text>
      <g transform="translate(380 30)">
        <rect x="0" y="10" width="26" height="140" fill="#151311" stroke="#6b6358"/>
        <rect x="0" y="${10 + 140 * (1 - Math.min(1, d.vout / E.ADC_FULL))}" width="26" height="${140 * Math.min(1, d.vout / E.ADC_FULL)}" fill="${d.over ? '#ef7d6b' : COLOR}" opacity=".8"/>
        <text x="36" y="18" fill="#9d9384" font-size="11">3.6 V = 4095</text><text x="36" y="150" fill="#9d9384" font-size="11">0 V = 0</text>
        <text x="36" y="${Math.max(34, Math.min(140, 14 + 140 * (1 - d.vout / E.ADC_FULL)))}" fill="#ece3d0" font-size="13">${d.count}</text>
      </g>
      <line x1="40" y1="${y}" x2="40" y2="${y}" /></svg>`;
  },
  read: d => `<span>middle <b>${d.vout.toFixed(2)} V</b></span><span>${(d.ratio * 100).toFixed(0)}% of the input</span><span>ADC reads <b>${d.count}</b></span>` +
    (d.over ? '<span class="cir-warn">over the ADC\'s 3.6 V: it just says 4095</span>' : '') + `<span>${d.ua.toFixed(0)} µA flows through both</span>`,
  say: d => `${d.vin} V, R1 ${d.r1} Ω, R2 ${d.r2} Ω: ${d.vout.toFixed(3)} V in the middle, ADC ${d.count}`,
});

// ------------------------------------------------------------------ 3. the SP-1's button ladder

export function ladderBench(el, ww, ctx) {
  const { h } = ww;
  const names = ['T1', 'T2', 'T3', 'T4', 'PLAY'];
  const pressed = new Set();
  let yours = false;
  const view = h('div', { class: 'cir-view' }), read = h('div', { class: 'cir-read' });
  const btns = names.map(n => h('button', { class: 'cir-btn', onclick: () => { pressed.has(n) ? pressed.delete(n) : pressed.add(n); update(true); } }, n));
  const unit = h('label', { class: 'cir-check' }, h('input', { type: 'checkbox', onchange: e => { yours = e.target.checked; update(true); } }), ' my SP-1 (its PLAY reads 1850)');
  el.replaceChildren(h('div', { class: 'panel-title' }, 'ladder A on P0.02 · click a button to hold it down, again to let go'), view,
    h('div', { class: 'cir-btnrow' }, btns), unit, read);
  const rOf = { T1: '160k', T2: '80k', T3: '40k', T4: '20k', PLAY: '10k' };
  let d;
  function update(report) {
    const adc = E.ladderReading(pressed, { yours });
    d = { pressed: names.filter(n => pressed.has(n)), adc, yours, decoded: E.nearestButton(adc, yours ? { ...E.LADDER_SINGLE, PLAY: E.LADDER_PLAY_YOURS } : E.LADDER_SINGLE) };
    btns.forEach((b, i) => b.classList.toggle('on', pressed.has(names[i])));
    const marks = Object.entries({ ...E.LADDER_SINGLE, ...(yours ? { PLAY: E.LADDER_PLAY_YOURS } : {}) }).map(([k, v]) =>
      `<line x1="${20 + v / 4095 * 520}" y1="176" x2="${20 + v / 4095 * 520}" y2="190" stroke="#6b6358"/><text x="${20 + v / 4095 * 520}" y="204" fill="#6b6358" font-size="10" text-anchor="middle">${k}</text>`).join('');
    view.innerHTML = `<svg viewBox="0 0 560 210" class="cir-svg">
      <text x="20" y="18" fill="#9d9384" font-size="11">P1.10 (on while reading)</text>
      <line x1="20" y1="26" x2="420" y2="26" stroke="#ece3d0" stroke-width="2"/>
      ${names.map((n, i) => { const x = 50 + i * 80, on = pressed.has(n); return `
        <line x1="${x}" y1="26" x2="${x}" y2="38" stroke="#ece3d0" stroke-width="2"/>
        <line x1="${x}" y1="38" x2="${x + (on ? 0 : 12)}" y2="${on ? 52 : 48}" stroke="${on ? COLOR : '#9d9384'}" stroke-width="3"/>
        <text x="${x + 16}" y="48" fill="${on ? COLOR : '#9d9384'}" font-size="11">${n}</text>
        <path d="M${x} 54 v6 l-7 4 l14 5 l-14 5 l14 5 l-14 5 l7 4 v6" fill="none" stroke="#ece3d0" stroke-width="1.6"/>
        <text x="${x + 12}" y="78" fill="#6b6358" font-size="10">${rOf[n]}</text>
        <line x1="${x}" y1="94" x2="${x}" y2="110" stroke="${on ? COLOR : '#ece3d0'}" stroke-width="2"/>`; }).join('')}
      <line x1="50" y1="110" x2="470" y2="110" stroke="${pressed.size ? COLOR : '#ece3d0'}" stroke-width="2"/>
      <text x="476" y="114" fill="#ece3d0" font-size="12">→ ADC</text>
      <path d="M440 110 v8 l-7 4 l14 5 l-14 5 l14 5 l-7 4 v6 M428 148 h24" fill="none" stroke="#ece3d0" stroke-width="1.6"/>
      <text x="456" y="134" fill="#6b6358" font-size="10">10k to ground</text>
      <rect x="20" y="166" width="520" height="8" fill="#151311" stroke="#36302a"/>
      <rect x="20" y="166" width="${adc / 4095 * 520}" height="8" fill="${COLOR}"/>${marks}</svg>`;
    read.innerHTML = `<span>ADC <b class="cir-big">${adc}</b></span><span>${d.pressed.length ? 'pressed: ' + d.pressed.join(' + ') : 'nothing pressed'}</span>` +
      `<span>the firmware's nearest-centre guess: <b>${d.pressed.length > 1 ? 'a chord (ignored)' : d.decoded}</b></span>`;
    if (report) ctx.report && ctx.report(d);
    return d;
  }
  function apply(text, report = true) {
    const s = parseSettings(text);
    pressed.clear();
    String(s.press || '').split(',').map(x => x.trim().toUpperCase()).filter(x => names.includes(x)).forEach(x => pressed.add(x));
    yours = s.yours === '1' || s.yours === 'true';
    unit.querySelector('input').checked = yours;
    return update(report);
  }
  update(false);
  return {
    step(s) { if (s && s.start !== undefined) apply(s.start, false); hookShowMe(s, apply); },
    async run(code) { const r = apply(code, false); return { ok: true, ...r, output: `pressed ${r.pressed.join('+') || 'nothing'}: ${r.adc}` }; },
    stop() {}, destroy() {},
  };
}

// ------------------------------------------------------------------ 4. an LED and its resistor

const LED_R = E.series(E.E24, 10, 4700);
const LED_HUE = { red: '#ff5a4a', green: '#6dff7a', blue: '#5aa8ff' };
export const ledBench = makeSim({
  title: 'a GPIO pin (3.3 V), a resistor, an LED',
  controls: [
    { key: 'r', label: 'resistor', values: LED_R, init: 1000, fmt: r => E.si(r, 'Ω') },
  ],
  applyMore(state, s) { if (s.color && E.LED_VF[s.color]) state.color = s.color; },
  derive: s => { const color = s.color || 'red', vf = E.LED_VF[color]; const ma = E.ledCurrent(3.3, vf, s.r) * 1000; return { ...s, color, vf, ma, burnt: ma > 30 }; },
  draw(view, d) {
    const glow = d.burnt ? 0 : Math.min(1, d.ma / 12), hue = LED_HUE[d.color];
    view.innerHTML = `<svg viewBox="0 0 560 190" class="cir-svg">
      <text x="20" y="40" fill="#ece3d0" font-size="12">GPIO pin · 3.3 V</text>
      <path d="M60 50 V70 H120" fill="none" stroke="#ece3d0" stroke-width="2"/>
      <path d="M120 70 l5 -10 l10 20 l10 -20 l10 20 l10 -20 l10 20 l5 -10 H250" fill="none" stroke="#ece3d0" stroke-width="2"/>
      <text x="150" y="104" fill="#9d9384" font-size="12" text-anchor="middle">${E.si(d.r, 'Ω')}</text>
      <circle cx="290" cy="70" r="${18 + glow * 26}" fill="${hue}" opacity="${glow * 0.35}"/>
      <path d="M250 70 H274 M274 56 V84 L302 70 Z M302 56 V84 M302 70 H330" fill="${d.burnt ? '#333' : hue}" stroke="#ece3d0" stroke-width="2" opacity="${d.burnt ? 0.6 : 0.5 + glow / 2}"/>
      ${d.burnt ? '<text x="290" y="36" fill="#ef7d6b" font-size="13" text-anchor="middle">pop. (too much current)</text>' : ''}
      <path d="M330 70 H380 V120" fill="none" stroke="#ece3d0" stroke-width="2"/><path d="M362 122 h36 M368 129 h24 M374 136 h12" stroke="#ece3d0" stroke-width="2"/>
      <text x="290" y="120" fill="#9d9384" font-size="12" text-anchor="middle">${d.color} LED drops ${d.vf} V</text>
      <text x="20" y="170" fill="#6b6358" font-size="11">the resistor gets what's left: 3.3 − ${d.vf} = ${(3.3 - d.vf).toFixed(1)} V</text></svg>`;
  },
  extra(box, api) {
    for (const c of ['red', 'green', 'blue']) box.append(api.ww.h('button', { class: 'btn ghost small cir-led-' + c, onclick: () => { api.state.color = c; api.update(true); } }, c));
  },
  read: d => `<span>current <b>${d.ma.toFixed(1)} mA</b></span><span>${d.burnt ? 'far too much for the LED and the pin' : d.ma > 10 ? 'more than the pin should give (about 10 mA at most)' : d.ma < 0.5 ? 'barely glowing' : 'a happy LED'}</span>`,
  say: d => `${d.color} LED with ${d.r} Ω: ${d.ma.toFixed(2)} mA`,
});

// ------------------------------------------------------------------ 5. sampling: rate and bits

const FREQS = [100, 200, 440, 1000, 2000, 3000, 4000, 5000, 6000, 7000, 8000, 10000, 12000, 15000, 18000, 20000, 25000, 30000, 40000];
const RATES = [4000, 6000, 8000, 11025, 16000, 22050, 32000, 44100, 48000];
function crushed(f, rate, bits, seconds = 1.2) {
  const n = Math.round(48000 * seconds), out = new Float32Array(n);
  let held = 0, next = 0;
  for (let i = 0; i < n; i++) {
    const t = i / 48000;
    if (t >= next) { const k = Math.round(next * rate); held = E.quantize(0.6 * Math.sin(2 * Math.PI * f * k / rate), bits); next = (k + 1) / rate; }
    out[i] = held * Math.min(1, i / 400, (n - i) / 400);
  }
  return out;
}
export const samplerBench = makeSim({
  title: 'a tone, sampled',
  controls: [
    { key: 'freq', label: 'tone', values: FREQS, init: 1000, fmt: f => E.si(f, 'Hz') },
    { key: 'rate', label: 'sample rate', values: RATES, init: 48000, fmt: f => E.si(f, 'Hz') },
    { key: 'bits', label: 'bits', min: 1, max: 16, step: 1, init: 16, fmt: b => b + (b === 1 ? ' bit' : ' bits') },
  ],
  derive: s => ({ ...s, levels: E.levels(s.bits), nyquist: s.rate / 2, alias: E.alias(s.freq, s.rate), aliased: s.freq > s.rate / 2 }),
  draw(view, d) {
    const W = 540, H = 150, n = Math.max(12, Math.min(96, Math.round(2 * d.rate / Math.max(1, Math.min(d.freq, d.alias))))), span = n / d.rate, dot = n > 48 ? 2 : 3.5;
    let wave = '', stair = '', dots = '';
    for (let x = 0; x <= W; x += 1) { const t = x / W * span; const y = H / 2 - Math.sin(2 * Math.PI * d.freq * t) * 55; wave += (x ? 'L' : 'M') + (x + 10) + ' ' + y.toFixed(1); }
    for (let k = 0; k < n; k++) {
      const x = 10 + k / n * W, v = E.quantize(Math.sin(2 * Math.PI * d.freq * k / d.rate), d.bits), y = H / 2 - v * 55;
      stair += (k ? 'L' : 'M') + x.toFixed(1) + ' ' + y.toFixed(1) + ' L' + (x + W / n).toFixed(1) + ' ' + y.toFixed(1);
      dots += `<line x1="${x}" y1="${H / 2}" x2="${x}" y2="${y}" stroke="${COLOR}" opacity=".35"/><circle cx="${x}" cy="${y}" r="${dot}" fill="${COLOR}"/>`;
    }
    view.innerHTML = `<svg viewBox="0 0 560 ${H}" class="cir-svg">
      <line x1="10" y1="${H / 2}" x2="${W + 10}" y2="${H / 2}" stroke="#36302a"/>
      <path d="${wave}" fill="none" stroke="#7fb2e5" stroke-width="1.2" opacity=".55"/>
      <path d="${stair}" fill="none" stroke="#ece3d0" stroke-width="1.6" opacity=".8"/>${dots}
</svg><div class="cir-legend">blue: the real tone · dots: what the ADC wrote down · white: what the DAC plays back (${n} samples shown)</div>`;
  },
  extra(box, api) {
    const { h, audio } = api.ww;
    box.append(h('button', { class: 'btn small', onclick: () => { const d = api.d; audio.stopAll(); audio.play(crushed(d.freq, d.rate, d.bits), 48000); } }, '▶ hear it sampled'),
      h('button', { class: 'btn ghost small', onclick: () => { const d = api.d; audio.stopAll(); audio.play(crushed(Math.min(d.freq, 23000), 48000, 16), 48000); } }, '▶ the clean tone'));
  },
  read: d => `<span>${d.levels.toLocaleString('en')} levels</span><span>Nyquist: ${E.si(d.nyquist, 'Hz')}</span>` +
    `<span>you hear <b>${E.si(Math.round(d.alias), 'Hz')}</b></span>` + (d.aliased ? '<span class="cir-warn">above Nyquist: it folds back down (aliasing)</span>' : ''),
  say: d => `${d.freq} Hz at ${d.rate} Hz, ${d.bits} bits: heard as ${Math.round(d.alias)} Hz, ${d.levels} levels`,
});

// ------------------------------------------------------------------ 6. the RC low-pass

const RC_R = E.series(E.E24, 100, 100000);
const RC_C = E.series(E.E6, 1e-9, 1e-6);
function noiseThrough(fc, kind) {
  const n = 48000 * 1.5, x = new Float32Array(n);
  let ph = 0;
  for (let i = 0; i < n; i++) {
    if (kind === 'noise') x[i] = (Math.random() * 2 - 1) * 0.5;
    else { ph = (ph + 110 / 48000) % 1; x[i] = (ph * 2 - 1) * 0.5; }
  }
  const y = E.onePole(x, fc);
  for (let i = 0; i < 300; i++) { y[i] *= i / 300; y[n - 1 - i] *= i / 300; }
  return y;
}
export const rcBench = makeSim({
  title: 'a resistor, then a capacitor to ground',
  controls: [
    { key: 'r', label: 'R', values: RC_R, init: 10000, fmt: r => E.si(r, 'Ω') },
    { key: 'c', label: 'C', values: RC_C, init: 1e-7, fmt: c => E.si(c, 'F'), parse: v => +v },
  ],
  derive: s => ({ ...s, fc: E.rcCutoff(s.r, s.c) }),
  draw(view, d) {
    const W = 380, H = 130, x0 = 160, lx = f => x0 + (Math.log10(f) - Math.log10(20)) / 3 * W;
    let p = '';
    for (let i = 0; i <= 120; i++) { const f = 20 * 1000 ** (i / 120); const g = E.rcGain(f, d.fc); p += (i ? 'L' : 'M') + lx(f).toFixed(1) + ' ' + (20 + (1 - g) * H).toFixed(1); }
    const fx = lx(Math.max(20, Math.min(20000, d.fc)));
    view.innerHTML = `<svg viewBox="0 0 560 190" class="cir-svg">
      <text x="6" y="40" fill="#9d9384" font-size="11">in</text>
      <path d="M20 36 H40 l4 -8 l8 16 l8 -16 l8 16 l8 -16 l4 8 H110" fill="none" stroke="#ece3d0" stroke-width="2"/>
      <text x="58" y="62" fill="#9d9384" font-size="11">R</text>
      <circle cx="110" cy="36" r="3" fill="${COLOR}"/><text x="118" y="40" fill="#9d9384" font-size="11">out</text>
      <path d="M110 36 V80 M96 80 h28 M96 88 h28 M110 88 V110 M98 112 h24 M103 118 h14" fill="none" stroke="#ece3d0" stroke-width="2"/>
      <text x="76" y="88" fill="#9d9384" font-size="11">C</text>
      <rect x="${x0}" y="20" width="${W}" height="${H}" fill="#0b0a09" stroke="#36302a"/>
      ${[100, 1000, 10000].map(f => `<line x1="${lx(f)}" y1="20" x2="${lx(f)}" y2="${20 + H}" stroke="#26221f"/><text x="${lx(f)}" y="${H + 34}" fill="#6b6358" font-size="10" text-anchor="middle">${E.si(f, 'Hz')}</text>`).join('')}
      <line x1="${fx}" y1="20" x2="${fx}" y2="${20 + H}" stroke="${COLOR}" stroke-dasharray="3 3"/>
      <path d="${p}" fill="none" stroke="${COLOR}" stroke-width="2.4"/>
      <text x="${x0 + 4}" y="34" fill="#6b6358" font-size="10">all gets through</text><text x="${x0 + 4}" y="${H + 14}" fill="#6b6358" font-size="10">nothing</text></svg>`;
  },
  extra(box, api) {
    const { h, audio } = api.ww;
    box.append(h('button', { class: 'btn small', onclick: () => { audio.stopAll(); audio.play(noiseThrough(api.d.fc, 'noise'), 48000); } }, '▶ noise through it'),
      h('button', { class: 'btn ghost small', onclick: () => { audio.stopAll(); audio.play(noiseThrough(api.d.fc, 'saw'), 48000); } }, '▶ a buzzy saw through it'));
  },
  read: d => `<span>cutoff <b>${E.si(Math.round(d.fc), 'Hz')}</b></span><span>= 1 ÷ (2π × ${E.si(d.r, 'Ω')} × ${E.si(d.c, 'F')})</span>`,
  say: d => `R ${d.r} Ω, C ${d.c} F: cutoff ${d.fc.toFixed(1)} Hz`,
});

// ------------------------------------------------------------------ 7. control voltage

const VOLTS = []; for (let k = -24; k <= 60; k++) VOLTS.push(+(k / 12).toFixed(4));
const NOTE = ['C', 'C♯', 'D', 'D♯', 'E', 'F', 'F♯', 'G', 'G♯', 'A', 'A♯', 'B'];
const noteName = v => { const k = Math.round(v * 12) + 48; return NOTE[((k % 12) + 12) % 12] + Math.floor(k / 12); };
export const cvBench = makeSim({
  title: 'a 1 V/octave oscillator · 0 V plays C4',
  controls: [{ key: 'volts', label: 'pitch CV', values: VOLTS, init: 0, fmt: v => (v >= 0 ? '+' : '') + v.toFixed(3) + ' V' }],
  derive: s => ({ ...s, hz: E.voctHz(s.volts), note: noteName(s.volts) }),
  draw(view, d, ww) {
    const W = 520;
    let g = 'M10 150', tr = 'M10 150';
    // a gate held for half the window, a trigger at the same moment
    g = `M10 150 H120 V100 H340 V150 H${W + 10}`;
    tr = `M10 70 H120 V20 H128 V70 H${W + 10}`;
    view.innerHTML = `<svg viewBox="0 0 560 190" class="cir-svg">
      <text x="10" y="14" fill="#9d9384" font-size="11">trigger: a blip (a few ms of +5 V or more) · "now!"</text>
      <path d="${tr}" fill="none" stroke="${COLOR}" stroke-width="2"/>
      <text x="10" y="94" fill="#9d9384" font-size="11">gate: high for as long as the key is held · "now, and until…"</text>
      <path d="${g}" fill="none" stroke="#f2c46a" stroke-width="2"/>
      <text x="10" y="180" fill="#6b6358" font-size="11">pitch CV ${d.volts.toFixed(3)} V → ${d.hz.toFixed(2)} Hz (${d.note})</text></svg>`;
  },
  extra(box, api) {
    const { h, audio } = api.ww;
    let o = null;
    const hold = h('button', { class: 'btn small' }, '▶ hold the gate');
    const start = () => {
      if (audio.muted) return;
      const c = audio.ctx; o = c.createOscillator(); const g = c.createGain();
      o.type = 'sawtooth'; o.frequency.value = api.d.hz; g.gain.value = 0.15; o.connect(g); g.connect(audio.out); o.start();
      api._o = o;
    };
    const end = () => { if (o) { try { o.stop(); } catch (e) {} o = null; api._o = null; } };
    hold.addEventListener('pointerdown', start); hold.addEventListener('pointerup', end); hold.addEventListener('pointerleave', end);
    box.append(hold, h('button', { class: 'btn ghost small', onclick: () => audio.tone(api.d.hz, 0.06, { type: 'sawtooth', gain: 0.2 }) }, '▶ a trigger'));
  },
  onUpdate(d, api) { if (api._o) api._o.frequency.value = d.hz; },
  stop(api) { if (api._o) { try { api._o.stop(); } catch (e) {} api._o = null; } },
  read: d => `<span><b>${d.hz.toFixed(2)} Hz</b></span><span>${d.note}</span><span>every +1 V doubles it</span>`,
  say: d => `${d.volts.toFixed(3)} V: ${d.hz.toFixed(2)} Hz (${d.note})`,
});

// ------------------------------------------------------------------ the SP-1 map

export function boardBench(el, ww, ctx) {
  const { h } = ww;
  const map = h('div', { class: 'cir-board', html: boardSvg() });
  const info = h('div', { class: 'cir-info' }, h('b', {}, 'the SP-1, as a map'), h('p', {}, 'Click a pin or a part. Colours: orange analog, green input, yellow output, blue the buses (I2C and I2S).'));
  el.replaceChildren(h('div', { class: 'panel-title' }, 'inside the SP-1 (a map, not a photo)'), map, info);
  const seen = new Set();
  let picked = null;
  function pick(id, report = true) {
    const e = explain(id);
    if (!e) return null;
    picked = id; seen.add(id);
    map.querySelectorAll('.cir-hot').forEach(g => g.classList.toggle('on', g.dataset.id === id));
    info.replaceChildren(h('b', {}, e.title), h('p', { html: e.text }));
    const d = { picked, seen: [...seen] };
    if (report) ctx.report && ctx.report(d);
    return d;
  }
  map.addEventListener('click', e => { const g = e.target.closest('.cir-hot'); if (g) pick(g.dataset.id); });
  return {
    step(s) { hookShowMe(s, text => { for (const id of String(parseSettings(text).pick || '').split(',')) pick(id); }); },
    async run(code) {
      let d = { picked: null, seen: [] };
      for (const id of String(parseSettings(code).pick || '').split(',').filter(Boolean)) d = pick(id, false) || d;
      return { ok: true, ...d, output: 'picked ' + d.picked };
    },
    stop() {}, destroy() {},
    pick,
  };
}

// ------------------------------------------------------------------ a JavaScript calculator for formulas

/** run JS with print(); hand back every function it made, so a check can try it */
export function runJs(code) {
  const prints = [];
  const print = (...a) => prints.push(a.map(x => (typeof x === 'number' ? +x.toFixed(6) : typeof x === 'object' ? JSON.stringify(x) : String(x))).join(' '));
  const names = [...String(code).matchAll(/function\s+([A-Za-z_$][\w$]*)|(?:let|const|var)\s+([A-Za-z_$][\w$]*)\s*=\s*(?:\([^)]*\)|[A-Za-z_$][\w$]*)\s*=>/g)].map(m => m[1] || m[2]);
  try {
    const f = new Function('print', 'Math', '"use strict";\n' + code + '\n;return {' + names.map(n => `${n}: typeof ${n} === 'function' ? ${n} : undefined`).join(',') + '};');
    const fn = f(print, Math) || {};
    return { ok: true, prints, fn, output: prints.join('\n') };
  } catch (e) {
    const m = String(e && e.message || e);
    const line = (e && e.line) || (String(e && e.stack).match(/<anonymous>:(\d+)/) || [])[1];
    let msg = m;
    const v = m.match(/Can't find variable: (\w+)|(\w+) is not defined/);
    if (v) msg = `I don't know "${v[1] || v[2]}". Spelled the same everywhere? Made with let, or a function's name?`;
    else if (/Unexpected end/.test(m)) msg = 'The code stops in the middle: is a ( or { missing its partner?';
    return { ok: false, prints, fn: {}, error: msg, line: line ? +line - 3 : undefined, output: prints.join('\n') };
  }
}

/** call a learner's function safely: undefined if it isn't there or throws */
export function tryFn(r, name, ...args) {
  const f = r && r.fn && r.fn[name];
  if (typeof f !== 'function') return undefined;
  try { return f(...args); } catch (e) { return undefined; }
}

export function calcBench(el, ww) {
  const { h } = ww;
  const table = h('div', { class: 'cir-table' });
  const note = h('div', { class: 'cir-info' });
  el.replaceChildren(h('div', { class: 'panel-title' }, 'your formulas, tried out'), table, note);
  let step = null;
  function show(s, r) {
    const t = s && s.table;
    note.innerHTML = (s && s.card) || '';
    if (!t) {
      const fns = r ? Object.keys(r.fn || {}).filter(k => r.fn[k]) : [];
      table.replaceChildren(r && r.prints.length ? h('div', { class: 'cir-prints' }, r.prints.map(p => h('div', {}, p))) : h('div', { class: 'note-empty' }, 'what you print shows here and in the console'),
        fns.length ? h('div', { class: 'cir-fns' }, 'your functions: ', fns.join(', ')) : null);
      return;
    }
    const rows = t.inputs.map(args => {
      const a = Array.isArray(args) ? args : [args];
      const got = r ? tryFn(r, t.fn, ...a) : undefined;
      const want = t.want ? t.want(...a) : undefined;
      const fmt = x => (x === undefined ? '…' : typeof x === 'number' ? +x.toFixed(4) : String(x));
      const ok = got !== undefined && want !== undefined && (typeof want === 'number' ? Math.abs(got - want) <= (t.tol ?? 1e-6) * Math.max(1, Math.abs(want)) : got === want);
      return h('tr', { class: got === undefined ? '' : ok ? 'ok' : 'off' }, h('td', {}, `${t.fn}(${a.join(', ')})`), h('td', {}, fmt(got)), t.want ? h('td', {}, fmt(want)) : null);
    });
    table.replaceChildren(h('table', {}, h('tr', {}, h('th', {}, 'call'), h('th', {}, 'yours'), t.want ? h('th', {}, 'should be') : null), rows));
  }
  return {
    step(s) { step = s; show(s, null); },
    async run(code, s) { s = s || step; const r = runJs(code); show(s, r); return r; },
    stop() {}, destroy() {},
  };
}
