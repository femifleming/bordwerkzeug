// circuit, "electronics by hand": seven small benches with sliders (a battery and its lead, a coil in a field, a contact
// microphone, a finger on a clock, a light sensor, one JFET, a feedback loop). The sums are in hand.js.
import * as E from './elec.js';
import * as H from './hand.js';
import { makeSim } from './benches.js';

const COLOR = '#e8875f', INK = '#e4e4e4', DIM = '#949494', FAINT = '#646464', BLUE = '#7fb2e5', BAD = '#ef7d6b';
const ohms = r => (r >= 1e9 ? 'nobody' : E.si(r, 'Ω'));
const hz = f => (f >= 1000 ? +(f / 1000).toPrecision(3) + ' kHz' : +f.toPrecision(3) + ' Hz');
const text = (x, y, s, fill = DIM, size = 11, anchor = 'start') => `<text x="${x}" y="${y}" fill="${fill}" font-size="${size}" text-anchor="${anchor}">${s}</text>`;
const wire = (d, stroke = INK, more = '') => `<path d="${d}" fill="none" stroke="${stroke}" stroke-width="2" ${more}/>`;
const svg = (h, body) => `<svg viewBox="0 0 560 ${h}" class="cir-svg">${body}</svg>`;
/** a chain of parts, left to right: [name, value, lit?] */
const chain = (parts, y = 14) => {
  const w = Math.min(150, (548 - 16 * (parts.length - 1)) / parts.length);
  return parts.map(([a, b, lit], i) => { const x = 6 + i * (w + 16); return `<rect x="${x}" y="${y}" width="${w}" height="42" fill="#101010" stroke="${lit ? COLOR : FAINT}"/>` + text(x + 8, y + 17, a) + text(x + 8, y + 34, b, INK, 12) + (i ? wire(`M${x - 16} ${y + 21} h16`) : ''); }).join('');
};
/** a plot: lines are [function of 0..1 giving 0..1, colour] or undefined points */
const plot = (x, y, w, h, lines, marks = '') => `<rect x="${x}" y="${y}" width="${w}" height="${h}" fill="#060606" stroke="#313131"/>` + marks + lines.map(([f, c]) => {
  let p = ''; const n = 240;
  for (let i = 0; i <= n; i++) p += (i ? 'L' : 'M') + (x + i / n * w).toFixed(1) + ' ' + (y + h * (1 - Math.max(0, Math.min(1, f(i / n))))).toFixed(1);
  return `<path d="${p}" fill="none" stroke="${c}" stroke-width="2"/>`;
}).join('');
const square = (hz, secs, on = 0.5) => { const n = Math.round(secs * 48000), out = new Float32Array(n); for (let i = 0; i < n; i++) out[i] = hz > 0 && hz < 20000 ? ((i * hz / 48000) % 1 < on ? 0.12 : -0.12) : 0; return out; };
const hear = samples => (box, api) => {
  const { h, audio } = api.ww;
  box.append(h('button', { class: 'btn small', onclick: () => { const [x, sr] = samples(api.d); audio.stopAll(); audio.play(x, sr); } }, '▶ hear it'));
};

const E24 = E.series(E.E24, 100, 1e6), GUARDS = [0, 10, 22, 47, 100, 150, 180, 220, 330, 470, 1000];
const FINGERS = [100, 1000, 10e3, 22e3, 47e3, 100e3, 160e3, 220e3, 470e3, 1e6, H.NOBODY];

const SPECS = {
  cell: {
    title: 'a battery, a resistor in its lead, and a circuit',
    controls: [
      { key: 'kind', label: 'battery', values: [0, 1, 2], init: 0, fmt: k => H.CELLS[k].name },
      { key: 'load', label: 'the circuit', values: E.series(E.E24, 100, 10000), init: 1800, fmt: ohms },
      { key: 'guard', label: 'resistor in the lead', values: GUARDS, init: 0, fmt: r => (r ? ohms(r) : 'none') },
    ],
    derive: H.cell,
    draw(view, d) {
      const slip = Math.min(1, Math.log10(d.slipMa) / 5), ok = d.volts >= 0.85 * H.CELLS[d.kind].v;
      view.innerHTML = svg(168, chain([['battery', d.name, 1], ['inside it', ohms(H.CELLS[d.kind].ri)], ['in the lead', d.guard ? ohms(d.guard) : 'a wire'], ['the circuit', ohms(d.load)]]) +
        text(6, 84, 'volts the circuit gets') + `<rect x="190" y="74" width="${Math.max(1, d.volts / 9 * 280)}" height="13" fill="${ok ? BLUE : BAD}"/>` + text(550, 85, d.volts.toFixed(2) + ' V', INK, 12, 'end') +
        text(6, 114, 'current if a tool slips') + `<rect x="190" y="104" width="${slip * 280}" height="13" fill="${d.slipMa > 1000 ? BAD : COLOR}"/>` + text(550, 115, E.si(d.slipMa / 1000, 'A'), INK, 12, 'end') +
        text(190, 134, '1 mA') + text(302, 134, '100 mA') + text(470, 134, '100 A', DIM, 11, 'end') + text(6, 158, 'The lower bar is drawn on a scale where each equal step is ten times more.', FAINT, 10));
    },
    read: d => `<span>circuit gets <b>${d.volts.toFixed(2)} V</b>, ${d.ma.toFixed(1)} mA</span><span>a slip: <b>${E.si(d.slipMa / 1000, 'A')}</b>, ${d.slipW.toFixed(2)} W of heat</span><span>${d.hours >= 1 ? Math.round(d.hours) + ' hours' : 'under an hour'}</span>`,
    say: d => `${d.name}, ${d.guard} Ω in the lead: ${d.volts.toFixed(2)} V at the circuit; a slip draws ${Math.round(d.slipMa)} mA`,
  },
  field: {
    title: 'a coil held near something electric',
    controls: [
      { key: 'src', label: 'listening to', values: [0, 1, 2], init: 2, fmt: k => H.FIELDS[k].name },
      { key: 'cm', label: 'distance', min: 2, max: 30, step: 1, init: 20, fmt: v => v + ' cm' },
      { key: 'angle', label: 'turned by', min: -90, max: 90, step: 5, init: 0, fmt: v => v + '°' },
      { key: 'turns', label: 'turns of wire', values: [100, 300, 1000, 3000], init: 1000 },
      { key: 'gain', label: 'amplifier', values: [1, 10, 50, 100, 200, 500, 1000, 2000], init: 1, fmt: v => '× ' + v },
    ],
    derive: H.field,
    draw(view, d) {
      const top = Math.max(d.mv / Math.max(0.05, Math.abs(Math.cos(d.angle * Math.PI / 180))), H.field({ ...d, angle: 60 }).hum), at = a => H.field({ ...d, angle: a * 180 - 90 });
      const x = 60 + (d.angle + 90) / 180 * 480;
      view.innerHTML = svg(210, chain([['source', `${d.name}, ${d.hz} Hz`, 1], ['coil', d.turns + ' turns'], ['amplifier', '× ' + d.gain], ['out', d.out.toFixed(3) + ' V']]) +
        plot(60, 76, 480, 100, [[a => at(a).mv / top * 0.95, COLOR], [a => at(a).hum / top * 0.95, BLUE]], `<line x1="${x}" y1="76" x2="${x}" y2="176" stroke="${INK}" stroke-dasharray="3 3"/>`) +
        text(60, 192, '-90°', FAINT) + text(300, 192, 'how the coil is turned', FAINT, 11, 'middle') + text(540, 192, '90°', FAINT, 11, 'end') + text(54, 90, 'loud', FAINT, 10, 'end') + text(54, 176, 'silent', FAINT, 10, 'end')) +
        '<div class="cir-legend">orange: what you came to hear · blue: the hum of the room\'s wiring</div>';
    },
    read: d => `<span>source <b>${d.mv.toPrecision(3)} mV</b></span><span>room hum ${d.hum.toPrecision(2)} mV</span><span>source ÷ hum <b>${d.ratio > 999 ? 'over 999' : d.ratio.toFixed(1)}</b></span><span class="${d.clipped ? 'cir-warn' : ''}">out ${d.out.toFixed(2)} V${d.clipped ? ': clipping' : ''}</span>`,
    say: d => `${d.name} at ${d.cm} cm, turned ${d.angle}°: ${d.mv.toFixed(4)} mV, hum ${d.hum.toFixed(4)} mV, out ${d.out.toFixed(3)} V`,
  },
  disc: {
    title: 'a piezo disc, and what it is plugged into',
    controls: [
      { key: 'hit', label: 'the tap', values: [60, 400], init: 60, fmt: v => (v > 100 ? 'hard' : 'gentle') + `, ${v} mV` },
      { key: 'load', label: 'the input at the far end', values: [10e3, 47e3, 100e3, 470e3, 1e6], init: 10e3, fmt: ohms },
      { key: 'buf', label: 'preamp between them', values: [0, 1], init: 0, fmt: v => (v ? 'yes' : 'no') },
      { key: 'rb', label: "preamp's resistor to ground", values: [10e3, 47e3, 100e3, 470e3, 1e6, 10e6], init: 1e6, fmt: ohms },
      { key: 'gain', label: "preamp's gain", values: [1, 2, 5, 10, 20, 50, 100], init: 1, fmt: v => '× ' + v },
    ],
    derive: H.contact,
    draw(view, d) {
      const f = x => 10 * 1000 ** x, x = 60 + Math.max(0, Math.min(1, Math.log10(d.fc / 10) / 3)) * 480;
      const parts = [['disc', '20 nF, ' + d.hit + ' mV', 1]];
      if (d.buf) parts.push(['resistor', ohms(d.rb)], ['preamp', '× ' + d.gain]);
      view.innerHTML = svg(206, chain([...parts, ['input', ohms(d.load)]]) +
        plot(60, 76, 480, 100, [[t => 0.92 / Math.hypot(1, d.fc / f(t)), COLOR]], `<line x1="${x}" y1="76" x2="${x}" y2="176" stroke="${INK}" stroke-dasharray="3 3"/><line x1="60" y1="84" x2="540" y2="84" stroke="#222"/>`) +
        [10, 100, 1000, 10000].map((v, i) => text(60 + i * 160, 192, hz(v), FAINT, 10, 'middle')).join('') + text(54, 88, 'all', FAINT, 10, 'end') + text(54, 176, 'none', FAINT, 10, 'end'));
    },
    read: d => `<span>corner <b>${hz(d.fc)}</b></span><span>of 100 Hz, <b>${Math.round(d.bass * 100)}%</b> arrives</span><span class="${d.clipped ? 'cir-warn' : ''}">out ${d.out.toFixed(2)} V${d.clipped ? ': clipping' : ''}</span>`,
    say: d => `the disc sees ${d.sees} Ω: corner ${d.fc.toFixed(1)} Hz, out ${d.out.toFixed(2)} V${d.clipped ? ' (clipping)' : ''}`,
  },
  touch: {
    title: 'a toy clock and a finger',
    controls: [
      { key: 'finger', label: 'your skin', values: FINGERS, init: H.NOBODY, fmt: ohms },
      { key: 'where', label: 'where', values: [0, 1, 2], init: 0, fmt: v => ['across the resistor', 'in series with it', 'across the capacitor'][v] },
      { key: 'stop', label: 'stop resistor', values: [0, 1000, 4700, 10e3, 22e3, 47e3], init: 0, fmt: r => (r ? ohms(r) : 'none') },
    ],
    derive: s => H.touch({ r: 100e3, ...s }),
    draw(view, d) {
      const cyc = Math.min(60, d.hz * 0.004), top = 0.9;
      const parts = d.where === 1 ? [['clock', '40106', 1], ['its resistor', ohms(d.r)], ['finger', ohms(d.finger)], ['capacitor', '10 nF']] : [['clock', '40106', 1], ['its resistor', ohms(d.r)], ['capacitor', '10 nF'], ['finger, ' + (d.where ? 'on the capacitor' : 'on the resistor'), ohms(d.finger)]];
      view.innerHTML = svg(178, chain(parts) + plot(60, 76, 480, 74, [[t => (d.hz > 0 && (t * cyc) % 1 < 0.5 ? top : 0.1), COLOR]]) + text(300, 168, 'four thousandths of a second', FAINT, 10, 'middle') + text(54, 88, 'high', FAINT, 10, 'end') + text(54, 148, 'low', FAINT, 10, 'end'));
    },
    read: d => (d.state === 'runs' ? `<span><b>${hz(d.hz)}</b></span><span>${d.times.toFixed(2)} × the untouched pitch</span>` : `<span class="cir-warn">${d.state === 'crashed' ? 'it has stopped: the resistor is as good as shorted' : 'it has stopped: the capacitor never fills far enough'}</span>`) + `<span>resistance at work ${ohms(d.ohms)}</span>`,
    say: d => (d.state === 'runs' ? `${d.hz.toFixed(0)} Hz, ${d.times.toFixed(2)} times the untouched pitch` : 'silence: the clock has ' + (d.state === 'crashed' ? 'crashed' : 'stuck')),
    extra: hear(d => [square(d.hz, 0.8), 48000]),
  },
  light: {
    title: 'a photocell playing a clock',
    controls: [
      { key: 'lux', label: 'light', values: [0.1, 1, 10, 30, 100, 300, 1000], init: 100, fmt: l => l + ' lux' },
      { key: 'ser', label: 'resistor in series', values: [0, ...E.series(E.E24, 1000, 100000)], init: 0, fmt: r => (r ? ohms(r) : 'none') },
      { key: 'par', label: 'resistor across it', values: [...E.series(E.E24, 10000, 1e6), H.NOBODY], init: H.NOBODY, fmt: r => (r >= 1e9 ? 'none' : ohms(r)) },
    ],
    derive: H.sense,
    draw(view, d) {
      const y = f => Math.log10(f / 20) / 3.3, lux = t => 0.1 * 10000 ** t, x = 60 + Math.log10(d.lux / 0.1) / 4 * 480;
      view.innerHTML = svg(210, chain([['photocell', ohms(+d.ohms.toPrecision(3)), 1], ['across it', d.par >= 1e9 ? 'nothing' : ohms(d.par)], ['in series', d.ser ? ohms(d.ser) : 'nothing'], ['clock', '100 nF']]) +
        plot(60, 76, 480, 104, [[t => y(H.sense({ ...d, lux: lux(t) }).hz), COLOR]], [100, 1000, 10000].map(f => `<line x1="60" x2="540" y1="${76 + 104 * (1 - y(f))}" y2="${76 + 104 * (1 - y(f))}" stroke="#222"/>` + text(54, 80 + 104 * (1 - y(f)), hz(f), FAINT, 10, 'end')).join('') + `<line x1="${x}" y1="76" x2="${x}" y2="180" stroke="${INK}" stroke-dasharray="3 3"/>`) +
        text(60, 196, 'moonlight', FAINT, 10) + text(300, 196, 'a dim room', FAINT, 10, 'middle') + text(540, 196, 'by a window', FAINT, 10, 'end'));
    },
    read: d => `<span>now <b>${hz(d.hz)}</b></span><span>darkest <b>${hz(d.dark)}</b></span><span>brightest <b>${hz(d.bright)}</b></span>`,
    say: d => `${d.lux} lux: ${d.hz.toFixed(0)} Hz; from ${d.dark.toFixed(0)} Hz in the dark to ${d.bright.toFixed(0)} Hz in bright light`,
    extra: hear(d => [square(d.hz, 0.8), 48000]),
  },
  jfet: {
    title: 'one JFET, two resistors, 9 volts',
    controls: [
      { key: 'fet', label: 'which one you got', values: [0, 1, 2], init: 1, fmt: k => 'transistor ' + H.FETS[k].name },
      { key: 'rd', label: 'drain resistor', values: E.series(E.E24, 1000, 22000), init: 1000, fmt: ohms },
      { key: 'rs', label: 'source resistor', values: E.series(E.E24, 100, 10000), init: 1000, fmt: ohms },
      { key: 'amp', label: 'signal in (peak)', values: [10, 20, 50, 100, 200, 300, 500], init: 50, fmt: v => v + ' mV' },
    ],
    derive: H.stage,
    draw(view, d) {
      const v = x => x / 9, W = t => d.wave[Math.floor(t * 512) % 256], x = 120;
      view.innerHTML = svg(228,
        text(x + 10, 14, '9 V', INK) + wire(`M${x} 8 V22`) + `<rect x="${x - 7}" y="22" width="14" height="38" fill="#101010" stroke="${INK}" stroke-width="2"/>` + text(x + 14, 46, ohms(d.rd)) +
        wire(`M${x} 60 V92 H${x - 22} M${x - 22} 84 V130 M${x - 22} 122 H${x} V150`) + wire(`M${x} 74 H182`, COLOR) + text(186, 78, 'out', COLOR) + text(x + 6, 92, 'drain') + text(x + 6, 128, 'source') +
        wire(`M14 107 H${x - 22}`, BLUE) + `<path d="M${x - 24} 107 l-9 -5 v10 z" fill="${BLUE}"/>` + text(6, 98, 'in, gate', BLUE) + wire('M44 107 V150 M34 200 h20 M44 188 V200') + `<rect x="37" y="150" width="14" height="38" fill="#101010" stroke="${INK}" stroke-width="2"/>` + text(8, 172, '1 MΩ', DIM, 10) +
        `<rect x="${x - 7}" y="150" width="14" height="38" fill="#101010" stroke="${INK}" stroke-width="2"/>` + wire(`M${x} 188 V200 M${x - 10} 200 h20`) + text(x + 14, 174, ohms(d.rs)) +
        plot(250, 14, 300, 186, [[t => v(W(t)), COLOR]], `<line x1="250" x2="550" y1="${200 - v(d.vd) * 186}" y2="${200 - v(d.vd) * 186}" stroke="${INK}" stroke-dasharray="3 3"/>`) +
        text(246, 24, '9 V', FAINT, 10, 'end') + text(246, 200, '0 V', FAINT, 10, 'end') + text(400, 218, 'the drain, two cycles; dashes: where it rests', FAINT, 10, 'middle'));
    },
    read: d => `<span>current <b>${d.ma.toFixed(2)} mA</b></span><span>source sits at ${d.vs.toFixed(2)} V</span><span>drain rests at <b>${d.vd.toFixed(2)} V</b></span><span>gain <b>${d.gain.toFixed(1)}</b></span><span class="${d.dist > 0.1 ? 'cir-warn' : ''}">distortion ${(d.dist * 100).toFixed(1)}%</span>`,
    say: d => `transistor ${d.name}: ${d.ma.toFixed(2)} mA, drain at ${d.vd.toFixed(2)} V, gain ${d.gain.toFixed(1)}, distortion ${(d.dist * 100).toFixed(1)}%`,
  },
  howl: {
    title: 'an output plugged back into its own input',
    controls: [
      { key: 'gain', label: 'loop gain', min: 0, max: 3, step: 0.05, init: 0.5, fmt: v => '× ' + v.toFixed(2) },
      { key: 'ms', label: 'time round the loop', values: [2, 3, 4, 5, 6], init: 5, fmt: v => v + ' ms' },
      { key: 'tone', label: 'treble cut above', values: [300, 500, 1000, 2000, 3000], init: 1000, fmt: hz },
    ],
    derive: H.howl,
    draw(view, d) {
      const n = d.wave.length, peak = t => { let m = 0; for (let i = Math.floor(t * (n - 80)), e = i + 40; i < e; i++) m = Math.max(m, Math.abs(d.wave[i])); return m; };
      view.innerHTML = svg(176, chain([['mixer', '× ' + d.gain.toFixed(2), 1], ['delay', d.ms + ' ms'], ['tone', hz(d.tone)], ['back to', 'the mixer', 1]]) + plot(60, 76, 480, 74, [[t => peak(t) / 1.4, COLOR]]) +
        text(54, 88, 'loud', FAINT, 10, 'end') + text(60, 168, 'one click', FAINT, 10) + text(540, 168, 'a second later', FAINT, 10, 'end'));
    },
    read: d => (d.howls ? `<span>it sings by itself at <b>${Math.round(d.hz)} Hz</b></span><span>level ${d.level.toFixed(2)}</span>` : `<span>a click dies away in <b>${d.ring.toFixed(2)} s</b></span><span>then silence</span>`),
    say: d => (d.howls ? `it howls at ${Math.round(d.hz)} Hz` : `a click rings for ${d.ring.toFixed(2)} s and stops`),
    extra: hear(d => [d.wave.map(x => x * 0.25), 8000]),
  },
};
export const handBenches = Object.fromEntries(Object.entries(SPECS).map(([k, s]) => [k, makeSim(s)]));
/** what a bench reports for these settings, without a page (for the tests) */
export function settle(bench, set) {
  const { controls, derive } = SPECS[bench], s = {};
  for (const c of controls) { const x = set[c.key] === undefined ? c.init : +set[c.key]; s[c.key] = c.values ? c.values.reduce((b, v) => (Math.abs(v - x) < Math.abs(b - x) ? v : b)) : Math.max(c.min, Math.min(c.max, x)); }
  return derive(s);
}
