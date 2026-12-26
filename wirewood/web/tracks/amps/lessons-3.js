// amps, chapter 3: tubes. Seven lessons: emission, triode stage, pentode, output transformer, single-ended and push-pull, supplies, a whole schematic.
import * as S from './sim.js';
import { tabled, need, ready, call, near, nice, trace as deg, logs, bars } from './run.js';
import { schem } from './schem.js';
import { waves } from './lessons-2.js';
const { PI, sqrt, abs, max, min } = Math;
const DANGER = '<p class="amps-danger"><b>Tubes run on 250 to 500 volts, and that kills.</b> The big capacitors hold it after the plug is out, for minutes or for days. Here everything is simulated. Never open a tube amplifier on the strength of a lesson.</p>';
const steps = (lo, hi, n) => Array.from({ length: n }, (_, i) => lo + (hi - lo) * i / (n - 1));
const TRIODE = schem({ title: 'a triode', w: 23, h: 9, parts: [['w', 9, 0.8, 9, 2.8], ['t', 9.4, 1, 'plate (anode): + 250 V'], ['triode', 9, 4.3, ''], ['w', 5, 4.3, 7.5, 4.3], ['t', 4.8, 4.3, 'grid: -2 V', 'end'], ['w', 9, 5.8, 9, 7.2], ['gnd', 9, 7.2], ['t', 10, 6.8, 'cathode: hot, gives off electrons']] });
const STAGE = schem({ title: 'the triode gain stage', w: 23, h: 11, parts: [['w', 6, 0.7, 16, 0.7], ['t', 16.3, 0.7, '+ 300 V'], ['w', 10, 0.7, 10, 1], ['r', 10, 2, 'v', 'Rp 100k'], ['w', 10, 3, 10, 3.9], ['triode', 10, 5.4, ''], ['dot', 10, 3.4], ['w', 10, 3.4, 14, 3.4, '!'], ['c', 15, 3.4, 'h', '', '!'], ['w', 16, 3.4, 19, 3.4, '!'], ['t', 19.2, 3.4, 'out', '!'],
  ['w', 4, 5.4, 8.5, 5.4], ['t', 3.8, 5.4, 'in', 'end'], ['dot', 6, 5.4], ['w', 6, 5.4, 6, 7], ['r', 6, 8, 'v', ''], ['t', 5.4, 8, '1M', 'end'], ['w', 6, 9, 6, 9.6], ['gnd', 6, 9.6], ['w', 10, 6.9, 10, 7], ['r', 10, 8, 'v', ''], ['t', 9.4, 8, 'Rk', 'end'], ['w', 10, 9, 10, 9.6], ['gnd', 10, 9.6], ['dot', 10, 7], ['w', 10, 7, 13, 7], ['c', 13, 8, 'v', 'Ck'], ['w', 13, 9, 13, 9.6], ['gnd', 13, 9.6]] });
const SE = schem({ title: 'single-ended', w: 23, h: 9, parts: [['triode', 7, 5.5, 'one tube'], ['w', 7, 4, 7, 3.7, 12, 3.7], ['w', 12, 0.5, 12, 0.7], ['tx', 12.5, 2.2, ''], ['w', 12, 0.2, 12, 0.6], ['w', 12, 3.7, 12, 4.2], ['t', 11.6, 0.6, '+ supply', 'end'], ['w', 13, 0.2, 17, 0.2, 17, 1.2], ['spk', 17, 2.2, 'speaker'], ['w', 17, 3.2, 17, 4.2, 13, 4.2], ['w', 4, 5.5, 5.5, 5.5], ['t', 3.8, 5.5, 'in', 'end'], ['w', 7, 7, 7, 7.6], ['gnd', 7, 7.6]] });
const SPLIT = schem({ title: 'the split-load phase splitter (cathodyne)', w: 23, h: 10, parts: [['w', 9, 0.4, 9, 0.7], ['t', 9.4, 0.3, '+ supply'], ['r', 9, 1.7, 'v', 'plate resistor'], ['w', 9, 2.7, 9, 3.2], ['triode', 9, 4.7, ''], ['w', 5, 4.7, 7.5, 4.7], ['t', 4.8, 4.7, 'in', 'end'], ['w', 9, 6.2, 9, 6.7], ['r', 9, 7.7, 'v', 'cathode resistor'], ['w', 9, 8.7, 9, 9], ['gnd', 9, 9], ['dot', 9, 3], ['w', 9, 3, 16, 3, '!'], ['t', 16.4, 3, 'upside down', '!'], ['dot', 9, 6.4], ['w', 9, 6.4, 16, 6.4, '!'], ['t', 16.4, 6.4, 'the right way up', '!']] });
const CLASSIC = schem({ title: 'a small push-pull amplifier of the classic kind', w: 34, h: 15, parts: [
  ['w', 4, 0.6, 32, 0.6], ['t', 3.2, 1.3, 'B+ 400 V'], ['r', 7, 2.2, 'v', 'R2 100k'], ['w', 7, 0.6, 7, 1.2], ['w', 7, 3.2, 7, 5], ['triode', 7, 6.5, 'V1'], ['w', 3, 6.5, 5.5, 6.5], ['t', 2.8, 6.5, 'in', 'end'], ['dot', 4, 6.5], ['w', 4, 6.5, 4, 9], ['r', 4, 10, 'v', ''], ['t', 3.4, 10, 'R1', 'end'], ['w', 4, 11, 4, 12], ['gnd', 4, 12], ['w', 7, 8, 7, 9], ['r', 7, 10, 'v', 'R3'], ['w', 7, 11, 7, 12], ['gnd', 7, 12],
  ['dot', 7, 4.2], ['w', 7, 4.2, 10, 4.2, 10, 6.5, 11, 6.5], ['triode', 12.5, 6.5, 'V2'], ['w', 12.5, 0.6, 12.5, 1.2], ['r', 12.5, 2.2, 'v', 'R4 47k'], ['w', 12.5, 3.2, 12.5, 5], ['w', 12.5, 8, 12.5, 9], ['r', 12.5, 10, 'v', 'R5 47k'], ['w', 12.5, 11, 12.5, 12], ['gnd', 12.5, 12],
  ['dot', 12.5, 4], ['w', 12.5, 4, 16, 4], ['c', 17, 4, 'h', 'C1'], ['w', 18, 4, 20.5, 4], ['dot', 12.5, 8.6], ['w', 12.5, 8.6, 16, 8.6], ['c', 17, 8.6, 'h', 'C2'], ['w', 18, 8.6, 20.5, 8.6],
  ['pentode', 22, 3.75, 'V3'], ['pentode', 22, 8.35, 'V4'], ['w', 22, 5.25, 22, 5.8, 24.6, 5.8, 24.6, 13], ['w', 22, 9.85, 22, 13, 24.6, 13], ['gnd', 24.6, 13],
  ['w', 22, 2.25, 22, 1.7, 28, 1.7, 28, 4.3], ['w', 22, 6.85, 26, 6.85, 26, 8.3, 28, 8.3], ['tx', 28.5, 6.3, ''], ['w', 28, 6.3, 27, 6.3, 27, 0.6], ['w', 29, 4.3, 32, 4.3, 32, 5.3], ['spk', 32, 6.3, ''], ['w', 32, 7.3, 32, 8.3, 29, 8.3], ['w', 32, 8.3, 32, 9], ['gnd', 32, 9],
  ['w', 19, 4, 19, 4.6, '!'], ['w', 19, 8.6, 19, 9.6, '!'], ['r', 19, 10.6, 'v', '', '!'], ['t', 18.4, 10.6, 'R7', 'end', '!'], ['t', 19, 12.4, '-36 V', 'mid', '!'], ['r', 19, 5.6, 'v', '', '!'], ['t', 18.4, 5.6, 'R6', 'end', '!'], ['t', 19, 7.4, '-36 V', 'mid', '!'],
  ['w', 30.5, 4.3, 30.5, 14, 18, 14, '!'], ['r', 17, 14, 'h', '', '!'], ['w', 16, 14, 9, 14, 9, 8.6, 7, 8.6, '!'], ['t', 13, 13.5, 'R8 feedback', '!']] });

export const three = [
  {
    id: 'tubes', chapter: 'tubes', chapterNote: 'hot metal, high voltage and big transformers: how tube amplifiers work, what they really do to the sound, and why their insides are dangerous',
    title: 'what a tube does', blurb: 'electrons boil off a hot wire, a grid steers them', minutes: 14, bench: 'amp',
    steps: [
      {
        say: `${DANGER}
<p>Heat a metal cylinder until it glows and electrons boil off its surface: <b>thermionic emission</b>. In air they would get nowhere, so the parts sit in a glass bulb with nearly all the air pumped out. Around the hot <b>cathode</b> stands a metal <b>plate</b> at a few hundred volts. It pulls the electrons over, and a current flows.</p>
<p>Between them is a spiral of thin wire, the <b>grid</b>. Make it a few volts negative and it pushes electrons back. It is close to the cathode, so its small voltage has much more say than the large one of the plate.</p>`,
        fig: TRIODE,
        quiz: { q: 'The grid of a normal amplifier tube is negative all the time. What does that give you?', options: ['the tube stays cool', 'the grid draws practically no current, so a weak signal can steer it', 'the plate voltage can be low', 'the sound gets warmer'], answer: 1,
          why: 'Electrons are negative, so they don\'t land on a negative grid. The input takes almost nothing from the pickup or preamp. A transistor always wants a little base current. A MOSFET behaves like the tube here.',
          wrong: { 0: 'The heater alone makes sure it doesn\'t.', 2: 'On the contrary: the plate has to pull against the grid.', 3: 'What a tube does to the sound comes later, in numbers.' } },
      },
      {
        say: `<p>Add up the two pulls. The plate counts <code>mu</code> times less than the grid; <b>mu</b> is the <b>amplification factor</b>, about 100 for a 12AX7 (also called ECC83). The current goes with the power 1.5 of the sum:</p>
<p><code>k * (vg + vp / mu) ** 1.5</code>, and no current at all when the sum is below 0.</p>
<p>In program code <code>**</code> means "to the power of". Watch out: a negative number to the power 1.5 is not a number (NaN).</p>`,
        task: 'Write <code>plateAmps(vp, vg)</code> with mu = 100 and k = 0.0034. At 250 V and -2 V the data sheet says 1.2 mA.',
        code: `function plateAmps(vp, vg) {
  return 0.0034 * (vg + vp / 100)
}

print(plateAmps(250, -2) * 1000, 'mA')
`,
        ...tabled('plateAmps', [[250, -2], [250, -1], [100, -2], [200, 0]], (p, g) => 0.0034 * max(0, g + p / 100) ** 1.5, { hint: (a, g) => (Number.isNaN(g) ? 'NaN: the sum was negative. Keep it at 0 with Math.max before you use the power.' : '') }),
        draw: r => { const x = steps(0, 300, 40); return [{ kind: 'plot', title: 'your tube, and a better model of the 12AX7 (dashed)', xlabel: 'plate volts', ylabel: 'mA', yr: [0, 5], series: [0, -1, -2].flatMap(g => [{ name: `grid ${g} V`, x, y: x.map(p => 1000 * call(r, 'plateAmps', p, g)) }, { name: '', dash: true, x, y: x.map(p => 1000 * S.tube('12AX7', p, g)) }]) }]; },
        hints: ['First the sum, not below zero: let pull = Math.max(0, vg + vp / 100)', 'return 0.0034 * pull ** 1.5'],
        solution: `function plateAmps(vp, vg) {
  let pull = Math.max(0, vg + vp / 100)
  return 0.0034 * pull ** 1.5
}

print(plateAmps(250, -2) * 1000, 'mA')
`,
      },
      {
        say: `<p>Three numbers describe a tube around one working point. You can measure them by wiggling one voltage a little and watching:</p>
<p><b>gm</b> (transconductance): how many amps more per volt on the grid. <b>rp</b> (plate resistance): how many volts more on the plate for one amp more. <b>mu</b>: the two multiplied.</p>
<p>The simulator's tube is <code>tube('12AX7', vp, vg)</code>. It gives amps.</p>`,
        task: 'Write <code>gm(vp, vg)</code>: the current with the grid 0.05 V higher, less the current 0.05 V lower, divided by 0.1.',
        code: `function gm(vp, vg) {
  return tube('12AX7', vp, vg)
}

print(gm(250, -2) * 1000, 'mA per volt')
`,
        ...tabled('gm', [[250, -2], [200, -1.5], [250, -3]], (p, g) => (S.tube('12AX7', p, g + 0.05) - S.tube('12AX7', p, g - 0.05)) / 0.1, { tol: 0.03 }),
        hints: ['Call tube twice, once with vg + 0.05 and once with vg - 0.05.', "return (tube('12AX7', vp, vg + 0.05) - tube('12AX7', vp, vg - 0.05)) / 0.1"],
        solution: `function gm(vp, vg) {
  let up = tube('12AX7', vp, vg + 0.05)
  let down = tube('12AX7', vp, vg - 0.05)
  return (up - down) / 0.1
}

print(gm(250, -2) * 1000, 'mA per volt')
`,
      },
      {
        say: `<p>About 1.7 mA per volt; the data sheet says 1.6. A small transistor at the same current gives 46. So tubes have little gm and need high voltages and large resistors to make gain. That is where the hundreds of volts come from.</p>
<p>Notice also that gm falls with the current. The bottom of the wave is amplified less than the top. A gentle bend like that makes mostly second harmonic.</p>`,
        quiz: { q: 'A tube has been used for 8000 hours. What wears out, and what would you measure?', options: ['the glass: nothing to measure', 'the coating of the cathode: it gives off fewer electrons, so current and gm sink', 'the grid: the gain rises', 'the plate: it gets thinner'], answer: 1,
          why: 'The emitting layer is used up, faster in hard-driven output tubes (a few thousand hours) than in small signal tubes (often ten thousand and more). Rough figures, they vary a lot. The silvery patch inside the glass is the <b>getter</b>, which catches stray gas: when it turns milky white, air has come in and the tube is dead.',
          wrong: { 0: 'Glass breaks but doesn\'t wear.', 2: 'A grid can start to emit when it gets coated, but the gain doesn\'t improve.', 3: 'The plate is heavy metal. It survives everything but gross overload.' } },
      },
    ],
    outro: '<p>A hot cathode, a pulling plate, a steering grid. Now a resistor makes a voltage of it.</p>',
  },
  {
    id: 'triode', title: 'the triode stage', blurb: 'three resistors and a tube, calculated by hand and by load line', minutes: 17, bench: 'amp',
    steps: [
      {
        say: `<p>The stage in every tube preamp and in the front of every tube amplifier: a plate resistor <code>Rp</code> to the supply, and a small <b>cathode resistor</b> <code>Rk</code> to ground.</p>
<p>That second one is clever. The grid sits at 0 V through 1M. The tube's own current lifts the <b>cathode</b> by one or two volts, and seen from the cathode the grid is then negative. If the tube wants more current, the cathode rises and holds it back. This is <b>cathode bias</b>, and it corrects itself as the tube ages.</p>`,
        fig: STAGE,
        task: 'You want 1.2 mA with the grid 2 V below the cathode. Fill in <code>rk</code> in ohms, and <code>heat</code>, the watts in the tube with 250 V across it.',
        code: `let rk = 0
let heat = 0
print(rk, 'ohm,', heat, 'W')
`,
        check: r => need(r, 'rk', 'heat') || (!near(r.vars.rk, 2 / 0.0012) ? `rk is ${nice(r.vars.rk)}. Ohm's law: 2 volts at 0.0012 amps.` : near(r.vars.heat, 0.3) || `rk is right. heat is ${nice(r.vars.heat)}; 250 volts times 0.0012 amps is 0.3.`),
        hints: ['let rk = 2 / 0.0012', 'let heat = 250 * 0.0012'],
        solution: `let rk = 2 / 0.0012
let heat = 250 * 0.0012
print(rk, 'ohm,', heat, 'W')
`,
      },
      {
        bench: 'dial',
        say: `<p>The load line from chapter 1 works here too. The supply is 300 V. With no current the plate is at 300 V; with the tube a dead short 300 V over <code>Rp</code> would flow. The resting point lies on that line, and <code>Rk</code> decides where.</p>
<p>The signal then slides along it. Watch how the grid lines are spaced: wide apart at the top left, crowded at the bottom right.</p>`,
        task: 'Get a gain of at least 55 with less than 4% distortion, at an input of 1 V. It needs a large plate resistor and the right place on the line.',
        knobs: [{ name: 'Rp', min: 22, max: 330, step: 1, value: 33, unit: 'k' }, { name: 'Rk', min: 0.3, max: 8, step: 0.1, value: 6, unit: 'k' }], model: v => S.triodeStage({ tube: '12AX7', supply: 300, rp: v.Rp * 1000, rk: v.Rk * 1000, bypass: true, amp: 1 }),
        read: s => [['rest', `${(s.idle * 1000).toFixed(2)} mA, ${s.vp.toFixed(0)} V`], ['gain', s.gain.toFixed(0), s.gain < 55], ['distortion', s.thd.toFixed(1) + ' %', s.thd > 4]],
        pics: s => { const vb = 300, x = s.plate.map(p => p); return [{ kind: 'plot', title: 'the load line on the curves', xlabel: 'plate volts', ylabel: 'mA', xr: [0, 320], yr: [0, 5], series: [...S.curves('12AX7', [0, -1, -2, -3, -4], 320), { name: 'load line', dash: true, x: [0, vb], y: [vb / s.v.Rp, 0] }, { name: 'the signal', x, y: s.current.map(i => i * 1000), color: 'var(--signal)' }] }, waves('in x 50 and out', [deg('in x 50', s.drive.map(v => v * 50), { dash: true }), deg('out', s.out)], { h: 140 })]; },
        hear: s => [['out', s.out]],
        check: s => (s.gain < 55 ? `The gain is ${s.gain.toFixed(0)}. A larger Rp gives more.` : s.thd < 4 || `${s.thd.toFixed(1)}% is too much. The signal reaches into a bend: move the resting point with Rk, towards the middle of the line.`),
        hints: ['Rp around 150k.', 'Rp 150, Rk 1.'], solution: { Rp: 150, Rk: 1 },
      },
      {
        say: `<p>By hand: the tube acts like a voltage source <code>mu</code> times the input, behind its own resistance <code>rp</code>. The plate resistor and <code>rp</code> form a divider.</p>
<p><code>mu * load / (load + rp)</code></p>
<p>The next stage also draws: its grid resistor lies beside the plate resistor, as far as the signal is concerned.</p>`,
        task: 'Write <code>gain(mu, rp, plateR, nextR)</code>. First the two resistors side by side, then the divider.',
        code: `function gain(mu, rp, plateR, nextR) {
  let load = plateR
  return mu * load / (load + rp)
}

print('12AX7:', gain(100, 62500, 100000, 470000))
print('12AU7:', gain(17, 7700, 100000, 470000))
`,
        ...tabled('gain', [[100, 62500, 1e5, 4.7e5], [17, 7700, 1e5, 4.7e5], [100, 62500, 1e5, 5e4]], (m, r, a, b) => { const l = a * b / (a + b); return m * l / (l + r); }),
        hints: ['Side by side: a * b / (a + b).', 'let load = plateR * nextR / (plateR + nextR)'],
        solution: `function gain(mu, rp, plateR, nextR) {
  let load = plateR * nextR / (plateR + nextR)
  return mu * load / (load + rp)
}

print('12AX7:', gain(100, 62500, 100000, 470000))
print('12AU7:', gain(17, 7700, 100000, 470000))
`,
      },
      {
        say: `<p>Beside <code>Rk</code> sits a large capacitor, <code>Ck</code>. It holds the cathode still while music plays. Without it the cathode follows the signal and the stage works against itself: feedback inside one tube, less gain and less distortion.</p>
<p>This program compares the two. But both lines print the same.</p>`,
        task: 'Repair it: <code>withCap</code> should have the capacitor, <code>without</code> should not. <code>triodeStage</code> takes <code>bypass: true</code> or <code>bypass: false</code>.',
        code: `let parts = {
  tube: '12AX7', supply: 300,
  rp: 100000, rk: 1500, amp: 1
}

let withCap = triodeStage({ ...parts, bypass: false })
let without = triodeStage({ ...parts, bypass: false })

print('with:', withCap.gain, withCap.thd, '%')
print('without:', without.gain, without.thd, '%')
`,
        check: r => { const a = r.vars.withCap, b = r.vars.without; if (!a?.gain || !b?.gain) return 'withCap and without should both hold a result of triodeStage.'; return a.gain < 40 ? `withCap has a gain of ${nice(a.gain)}. With the capacitor it is near 60.` : b.gain < 40 || `without has a gain of ${nice(b.gain)}. Without the capacitor it is near 30.`; },
        hints: ['Only one word is wrong.', 'bypass: true in the first of the two.'],
        solution: `let parts = {
  tube: '12AX7', supply: 300,
  rp: 100000, rk: 1500, amp: 1
}

let withCap = triodeStage({ ...parts, bypass: true })
let without = triodeStage({ ...parts, bypass: false })

print('with:', withCap.gain, withCap.thd, '%')
print('without:', without.gain, without.thd, '%')
`,
      },
      {
        say: `<p>Now a hidden thief of treble. Grid and plate are two pieces of metal side by side: a capacitor of 1.6 pF. When the grid goes up 1 V, the plate goes down 60, so 61 V change across that tiny capacitor, and it feels 61 times as large. This is the <b>Miller effect</b>.</p>
<p>Together with the resistance of whatever feeds the grid it forms a low-pass, as you know them from circuit.</p>`,
        task: 'Write <code>miller(pF, gain)</code> = <code>pF * (1 + gain)</code>, and <code>corner(ohms, pF)</code>, the frequency where the treble is 3 dB down: <code>1 / (2 * Math.PI * ohms * farads)</code>.',
        code: `function miller(pF, gain) {
  return pF
}

function corner(ohms, pF) {
  return 0
}

let c = miller(1.6, 60)
print(c, 'pF')
print('volume knob, 1M, halfway:', corner(250000, c))
print('50k knob, halfway:', corner(12500, c))
`,
        ...tabled('miller', [[1.6, 60], [1.6, 0], [1.5, 14]], (c, g) => c * (1 + g), { more: r => { const no = ready(r, 'corner'); if (no) return no; const g = call(r, 'corner', 250000, 97.6), w = 1 / (2 * PI * 250000 * 97.6e-12); return near(g, w) || `miller is right. corner(250000, 97.6) gave ${nice(g)}; it should be ${nice(w)}. A picofarad is 1e-12 farads.`; } }),
        hints: ['A pF has to become farads: pF * 1e-12.', 'return 1 / (2 * Math.PI * ohms * pF * 1e-12)'],
        solution: `function miller(pF, gain) {
  return pF * (1 + gain)
}

function corner(ohms, pF) {
  return 1 / (2 * Math.PI * ohms * pF * 1e-12)
}

let c = miller(1.6, 60)
print(c, 'pF')
print('volume knob, 1M, halfway:', corner(250000, c))
print('50k knob, halfway:', corner(12500, c))
`,
      },
      {
        say: `<p>6.5 kHz with the 1M knob halfway: dull, and it changes as you turn it. With 50k it is 130 kHz. So the value of a volume knob in front of a 12AX7 isn't a matter of taste.</p>`,
        quiz: { q: 'A hi-fi builder needs a gain of 15 and low output resistance to drive a power tube. A 12AX7 or a 12AU7 (mu 17, rp 7.7k)?', options: ['the 12AX7, more gain is always better', 'the 12AU7: its low plate resistance drives the next stage with ease, and the gain is just enough', 'either, a tube is a tube', 'the 12AX7, turned down by a volume knob behind it'], answer: 1,
          why: 'The 12AX7 comes from 62 thousand ohms and has only a milliamp to give. The next tube\'s own Miller capacitance would steal its treble. Use the gain you need, and no more: the rest is noise.',
          wrong: { 0: 'Gain you don\'t need amplifies hiss.', 2: 'They have the same socket wiring and quite different jobs.', 3: 'Then the source resistance is even higher.' } },
      },
    ],
    outro: '<p>One triode, about 60 times. For a loudspeaker we need a stronger kind of tube.</p>',
  },
  {
    id: 'pentode', title: 'pentodes, beam tubes, ultralinear', blurb: 'an extra grid gives twice the power, and takes something in return', minutes: 14, bench: 'amp',
    steps: [
      {
        say: `<p>In a triode the plate itself works against you: when the current rises, the plate voltage falls, and then the plate pulls less. The cure is a second grid at a fixed high voltage, the <b>screen</b>. The electrons are now pulled by the screen, and most of them fly on to the plate, whatever its voltage. The current hardly depends on the plate any more.</p>
<p>One trouble is left: fast electrons knock others out of the plate, and the screen steals them. A third grid (a <b>pentode</b>: five parts, like the EL34) or a shape that bundles the electrons into sheets (a <b>beam tetrode</b>: 6V6, 6L6, KT88) sends them back.</p>`,
        fig: { kind: 'plot', title: 'EL34 with a screen at 250 V, and the same tube wired as a triode', xlabel: 'plate volts', ylabel: 'mA', xr: [0, 400], yr: [0, 250], series: [...S.curves('EL34', [-5, -10, -15, -20], 400, 250), ...[-10, -20].map(g => { const x = steps(5, 400, 50); return { name: `triode ${g} V`, dash: true, x, y: x.map(v => 1000 * S.tube('EL34', v, g, v)) }; })] },
        quiz: { q: 'The pentode curves are nearly flat. What does that say about the output resistance of the tube?', options: ['very low: it holds the voltage', 'very high: it holds the current, whatever the voltage does', 'zero', 'nothing, resistance has to do with the heater'], answer: 1,
          why: 'Flat means that a big change in volts gives nearly no change in amps: tens of thousands of ohms. The triode\'s curves are steep: a few hundred to a few thousand. A loudspeaker prefers to be driven by a low resistance, so pentodes need feedback to behave.',
          wrong: { 0: 'That would be a steep line, as in the triode.', 2: 'Zero would be a vertical line.', 3: 'You can read it straight off the curves: volts over amps.' } },
      },
      {
        say: `<p>The current of a pentode is set by the grid and the screen: <code>pull = vg + vs / 11</code> for an EL34. The screen counts 11 times less than the grid. What leaves the cathode splits: about 87% to the plate and 13% to the screen.</p>`,
        task: 'The tube has 100 mA in the plate and 15 mA in the screen, both at 250 V. Fill in the watts of heat for each, and <code>rk</code>, the cathode resistor that gives 13.5 V of bias. Which currents run through it?',
        code: `let plateHeat = 0
let screenHeat = 0
let rk = 13.5 / 0.1
print(plateHeat, screenHeat, rk)
`,
        check: r => need(r, 'plateHeat', 'screenHeat', 'rk') || (!near(r.vars.plateHeat, 25) ? 'plateHeat is volts times amps: 250 and 0.1.' : !near(r.vars.screenHeat, 3.75) ? 'screenHeat is 250 V times 0.015 A.' : near(r.vars.rk, 13.5 / 0.115) || `rk is ${nice(r.vars.rk)}. The cathode carries both currents, 115 mA.`),
        hints: ['250 * 0.1 and 250 * 0.015.', 'let rk = 13.5 / 0.115'],
        solution: `let plateHeat = 250 * 0.1
let screenHeat = 250 * 0.015
let rk = 13.5 / 0.115
print(plateHeat, screenHeat, rk)
`,
      },
      {
        say: `<p>25 W: exactly the limit of the plate. That is the data sheet's own class A example, and it gives 11 W with 10% distortion. More than one watt in ten bent. Nobody listens to that without feedback.</p>
<p>In 1951 David Hafler and Herbert Keroes made a compromise popular that others had tried before: connect the screen to a <b>tap</b> on the output transformer, so it gets part of the plate's swing. 0% is a pentode, 100% a triode. Around 43% (counted in volts) you keep over half the power and get much of the triode's low resistance. They called it <b>ultralinear</b>.</p>`,
        task: 'Write <code>watts(ul)</code>: the power of a pair of EL34 for a tap <code>ul</code> from 0 to 1. Use <code>pushPull({ ...pair, ul: ul })</code>; the result has <code>.pOut</code>.',
        code: `let pair = {
  tube: 'EL34', plate: 400, screen: 400,
  grid: -34, amp: 34, load: 3400
}

function watts(ul) {
  return 0
}

print('pentode', watts(0))
print('ultralinear', watts(0.43))
print('triode', watts(1))
`,
        ...tabled('watts', [0, 0.43, 1], u => S.pushPull({ tube: 'EL34', plate: 400, screen: 400, grid: -34, amp: 34, load: 3400, ul: u }).pOut, { tol: 0.01 }),
        draw: () => { const x = steps(0, 1, 11), o = x.map(ul => S.pushPull({ tube: 'EL34', plate: 400, screen: 400, grid: -34, amp: 34, load: 3400, ul })); return [{ kind: 'plot', title: 'power', xlabel: 'share of the swing on the screen', ylabel: 'W', yr: [0, 100], h: 150, series: [{ name: 'W', x, y: o.map(p => p.pOut) }] }, { kind: 'plot', title: 'output resistance at the speaker, without feedback', xlabel: 'share of the swing on the screen', ylabel: 'ohm', yr: [0, 40], h: 150, series: [{ name: 'ohm', x: x.slice(1), y: o.slice(1).map(p => p.rout / 425) }] }]; },
        hints: ['Call pushPull and take .pOut from the answer.', 'return pushPull({ ...pair, ul: ul }).pOut'],
        solution: `let pair = {
  tube: 'EL34', plate: 400, screen: 400,
  grid: -34, amp: 34, load: 3400
}

function watts(ul) {
  return pushPull({ ...pair, ul: ul }).pOut
}

print('pentode', watts(0))
print('ultralinear', watts(0.43))
print('triode', watts(1))
`,
      },
      {
        say: `<p>The simulator is generous: its supply never sags and its screens never tire. A real pair at these voltages gives perhaps 50 W as pentodes. But the proportions are right, and they are the reason for half the arguments in tube hi-fi.</p>`,
        bench: 'dial', task: 'Set up the pair yourself: at least 40 W, less than 1.5% distortion, and at most 24 W of heat in each tube at rest. The grid voltage sets the idle current.',
        knobs: [{ name: 'tap', min: 0, max: 100, step: 1, value: 0, unit: '%' }, { name: 'grid', min: -45, max: -28, step: 1, value: -42, unit: 'V' }], model: v => S.pushPull({ tube: 'EL34', plate: 400, screen: 400, grid: v.grid, amp: -v.grid, load: 3400, ul: v.tap / 100 }),
        read: s => [['power', s.pOut.toFixed(0) + ' W', s.pOut < 40], ['distortion', s.thd.toFixed(1) + ' %', s.thd > 1.5], ['idle', (s.idle * 1000).toFixed(0) + ' mA'], ['heat at rest', s.idleHeat.toFixed(0) + ' W', s.idleHeat > 24]],
        pics: s => [waves('current in the two tubes', [deg('one', s.up.map(i => i * 1000)), deg('other', s.down.map(i => i * 1000))], { h: 150, ylabel: 'mA' }), bars(s.harm)], hear: s => [['it', s.out]],
        check: s => (s.idleHeat > 24 ? 'Too hot at rest: the plates would glow red. A more negative grid.' : s.thd > 1.5 ? 'Too much distortion: a tap between pentode and triode, and less negative on the grid.' : s.pOut >= 40 || 'Clean and cool, but not 40 W. A smaller tap gives more power.'),
        hints: ['A tap near 43%.', 'Tap 43, grid -33.'], solution: { tap: 43, grid: -33 },
      },
      {
        say: `<p>Now a real data sheet. The KT88 is a big beam tube, and this is what Genalex promised in 1959. The last column is a pair in push-pull. Every rating is a border, and a tube that sits on one all day doesn't get old. Builders often let it idle at about 70% of its plate heat.</p>`,
        fig: { kind: 'table', title: 'KT88, after the 1959 sheet', columns: ['one tube, at most', '', 'a pair gives', ''], rows: [['plate heat', '35 W', 'cathode resistors, 425 V', '50 W'], ['plate and screen together', '40 W', 'fixed bias, 550 V', '100 W'], ['plate volts', '600 V', 'wired as triodes, 425 V', '27 W'], ['glass', '250 °C', 'grid resistor, fixed bias', '100k']] },
        task: 'Write <code>idle(volts, heat, share)</code>: the plate current in mA that uses that share of the heat. How much may a KT88 idle at 550 V?',
        code: `function idle(volts, heat, share) {
  return heat / volts
}

print('KT88 at 550 V:', idle(550, 35, 0.7), 'mA')
print('KT88 at 425 V:', idle(425, 35, 0.7), 'mA')
print('EL34 at 400 V:', idle(400, 25, 0.7), 'mA')
`,
        ...tabled('idle', [[550, 35, 0.7], [425, 35, 0.7], [400, 25, 1]], (v, h, s) => h * s / v * 1000, { tol: 0.01 }),
        hints: ['Watts over volts gives amps. Times the share, times 1000.', 'return heat * share / volts * 1000'],
        solution: `function idle(volts, heat, share) {
  return heat * share / volts * 1000
}

print('KT88 at 550 V:', idle(550, 35, 0.7), 'mA')
print('KT88 at 425 V:', idle(425, 35, 0.7), 'mA')
print('EL34 at 400 V:', idle(400, 25, 0.7), 'mA')
`,
      },
      {
        say: `<p>The same two tubes give 50 W or 100 W, and the sheet doesn't call either one better. With a resistor under each cathode a tube corrects itself: more current, more bias. With <b>fixed bias</b> the grid gets its minus 80 V or so from a supply of its own.</p>`,
        quiz: { q: 'What do you take on when you build the 100 W version?', options: ['nothing, it is a free doubling', 'a higher voltage and a bias supply that you must set and check, for 3 dB more', 'a second pair of tubes', 'twice the loudness, so it is worth any trouble'], answer: 1,
          why: 'At 550 V everything is nearer its border, and no resistor saves a tube that starts to run away. That is also why the grid resistor has to be smaller there, 100k where the self-correcting circuit may have 220k. And 100 W against 50 W is 3 dB: you hear it, but it is a modest step.',
          wrong: { 0: 'The supply, the transformer and the setting all change.', 2: 'It is the same pair, driven from more volts.', 3: 'Twice the watts is 3 dB. For twice as loud most people want about 10.' } },
      },
      {
        say: `<p>Notice how the two tubes hand over: with more idle current the swap is smooth. It is the same crossover question as in the transistor chapter, only softer, because tubes switch off gradually.</p>`,
        quiz: { q: 'A friend\'s amplifier has a triode/pentode switch. In triode mode it is said to sound "sweeter". What is the fairest test?', options: ['switch while listening and trust the first impression', 'match the loudness of both to a fraction of a dB, then compare without knowing which is on', 'measure the power: the stronger one is better', 'look at the price of the tubes'], answer: 1,
          why: 'Triode mode is a few dB weaker and has a lower output resistance, so level and tonal balance both change. A louder version nearly always seems better, so level comes first. Then the ear can judge. The module on hi-fi listening goes on from here.',
          wrong: { 0: 'You would mostly hear the difference in level.', 2: 'Power matters when you run out of it.', 3: 'Price says what people pay.' } },
      },
    ],
    outro: '<p>A tube wants thousands of ohms. A speaker has 8. Next: the heavy block of iron between them.</p>',
  },
  {
    id: 'output', title: 'the output transformer', blurb: 'the most expensive part, and the one that decides bass and treble', minutes: 14, bench: 'amp',
    steps: [
      {
        say: `<p>A tube gives high volts and little current. A speaker wants the reverse. A transformer trades one for the other: two coils on one iron core. With a turns ratio <code>n</code> the volts are divided by n and the amps multiplied by n. So resistance, volts over amps, changes by <b>n times n</b>.</p>
<p>From the tube's side an 8 ohm speaker behind a ratio of 22 looks like about 4000 ohms.</p>`,
        fig: SE,
        task: 'Write <code>ratio(primary, speaker)</code>: the turns ratio that makes the speaker look like <code>primary</code> ohms.',
        code: `function ratio(primary, speaker) {
  return primary / speaker
}

print('300B, 4000 ohm:', ratio(4000, 8))
print('EL34 pair, 3400:', ratio(3400, 8))
`,
        ...tabled('ratio', [[4000, 8], [3400, 8], [5000, 4]], (a, b) => sqrt(a / b)),
        hints: ['Resistance goes with the ratio squared, so you need a root.', 'return Math.sqrt(primary / speaker)'],
        solution: `function ratio(primary, speaker) {
  return Math.sqrt(primary / speaker)
}

print('300B, 4000 ohm:', ratio(4000, 8))
print('EL34 pair, 3400:', ratio(3400, 8))
`,
      },
      {
        say: `<p>That is why tube amplifiers have separate terminals for 4, 8 and 16 ohms: each is another place on the secondary coil. The tube should always see the load it was designed for.</p>
<p>Here is a 300B, the famous triode of 1938, at 350 V. Its data sheet gives 7 W with 5% distortion into 4000 ohms.</p>`,
        task: 'Write <code>seen(speaker)</code>: the load the tube sees when this speaker hangs on a transformer made for 4000 to 8 ohms. The run shows the power and distortion for 4, 8 and 16 ohms.',
        code: `function seen(speaker) {
  return 4000
}

for (let ohms of [4, 8, 16]) {
  let r = singleEnded({
    tube: '300B', plate: 350, grid: -74,
    amp: 74, load: seen(ohms)
  })
  print(ohms, 'ohm:', r.pOut, 'W,', r.thd, '%')
}
`,
        ...tabled('seen', [4, 8, 16], s => s * 500),
        draw: () => { const x = [1500, 2000, 3000, 4000, 5000, 6000, 8000, 10000], o = x.map(load => S.singleEnded({ tube: '300B', plate: 350, grid: -74, amp: 74, load })); return { kind: 'plot', title: '300B: power against distortion', xlabel: 'load the tube sees, ohms', ylabel: 'W, %', yr: [0, 14], series: [{ name: 'watts', x, y: o.map(p => p.pOut) }, { name: 'distortion %', x, y: o.map(p => p.thd) }] }; },
        hints: ['4000 / 8 is 500: every ohm of speaker counts for 500.', 'return speaker * 4000 / 8'],
        solution: `function seen(speaker) {
  return speaker * 4000 / 8
}

for (let ohms of [4, 8, 16]) {
  let r = singleEnded({
    tube: '300B', plate: 350, grid: -74,
    amp: 74, load: seen(ohms)
  })
  print(ohms, 'ohm:', r.pOut, 'W,', r.thd, '%')
}
`,
      },
      {
        say: `<p>A triode likes a higher load: less power, less distortion. With pentodes it is different, they get worse in both directions.</p>
<p>The iron has limits. In the <b>bass</b> the coil's own inductance <code>L</code> becomes a short path beside the speaker. The bass is 3 dB down where <code>2 * Math.PI * f * L</code> equals the resistance the coil sees: the tube's and the load's, side by side.</p>`,
        task: 'Write <code>bassLimit(tubeOhms, loadOhms, henry)</code>. Compare a triode and a pentode on the same transformer.',
        code: `function bassLimit(tubeOhms, loadOhms, henry) {
  let r = tubeOhms + loadOhms
  return r / (2 * Math.PI * henry)
}

print('300B:', bassLimit(700, 4000, 20), 'Hz')
print('pentode:', bassLimit(40000, 4000, 20), 'Hz')
`,
        ...tabled('bassLimit', [[700, 4000, 20], [40000, 4000, 20], [700, 4000, 10]], (a, b, l) => a * b / (a + b) / (2 * PI * l), { hint: () => 'Side by side, not one after the other: a * b / (a + b).' }),
        hints: ['One line is wrong: the way the two are combined.', 'let r = tubeOhms * loadOhms / (tubeOhms + loadOhms)'],
        solution: `function bassLimit(tubeOhms, loadOhms, henry) {
  let r = tubeOhms * loadOhms / (tubeOhms + loadOhms)
  return r / (2 * Math.PI * henry)
}

print('300B:', bassLimit(700, 4000, 20), 'Hz')
print('pentode:', bassLimit(40000, 4000, 20), 'Hz')
`,
      },
      {
        bench: 'dial',
        say: `<p>In the <b>treble</b> the trouble is <b>leakage inductance</b>: the part of one coil's magnetism that misses the other coil. It sits in series and blocks high notes. More turns give more bass and also more leakage. The way out is to wind the coils in interleaved layers, in <b>sections</b>. That is hand work, and it adds capacitance between the layers, so nobody does it more than needed.</p>
<p>A simple model: leakage is 4 thousandths of the main inductance, divided by the number of sections squared. The tube is a 300B into 3000 ohms.</p>`,
        task: 'Lose no more than 1 dB at 20 Hz and at 20 kHz, with at most 3 sections.',
        knobs: [{ name: 'inductance', min: 2, max: 40, step: 1, value: 5, unit: 'H' }, { name: 'sections', min: 1, max: 6, step: 1, value: 1 }],
        model: v => { const at = f => S.dB(S.transformer(f, { lp: v.inductance, leak: 0.004 * v.inductance / v.sections ** 2, source: 700, load: 3000 })); return { at, low: at(20), high: at(20000) }; },
        read: s => [['at 20 Hz', s.low.toFixed(1) + ' dB', s.low < -1], ['at 20 kHz', s.high.toFixed(1) + ' dB', s.high < -1]],
        pics: s => { const x = logs(5, 100000, 60); return [{ kind: 'plot', title: 'frequency response', xlabel: 'frequency, each step is 10 times', ylabel: 'dB', xr: [0.7, 5], yr: [-12, 1], series: [{ name: 'response', x: x.map(Math.log10), y: x.map(s.at) }], marks: [{ x: Math.log10(20), name: '20 Hz' }, { x: Math.log10(20000), name: '20 kHz' }] }]; },
        check: s => (s.low < -1 ? 'The bass is weak: more inductance.' : s.high < -1 ? 'The treble is weak: more sections, or less inductance.' : s.v.sections <= 3 || 'It works, with more sections than allowed.'),
        hints: ['Around 15 H.', '15 H with 3 sections.'], solution: { inductance: 15, sections: 3 },
      },
      {
        say: `<p>In a single-ended amplifier the tube's idle current also runs through the coil and magnetises the iron before any music plays. An <b>air gap</b> in the core prevents saturation, and costs most of the inductance. So single-ended transformers are big, and still weaker in the bass. Next lesson: how push-pull gets rid of that.</p>`,
        quiz: { q: 'Why should you never play a tube amplifier loud with no speaker connected?', options: ['it plays too quietly', 'the current in the coil has nowhere to go, the voltage at the tubes shoots up, and it can arc through sockets and transformer', 'the tubes get cold', 'it uses more electricity'], answer: 1,
          why: 'An open secondary means the tube sees an enormous load, and a coil answers a sudden change of current with whatever voltage it takes. A short circuit is usually kinder to a tube amplifier than an open one. With a transistor amplifier it is the other way round: open is fine, a short is deadly.',
          wrong: { 0: 'The cure for quiet is not the trouble here.', 2: 'They have their own heaters.', 3: 'Not the reason.' } },
      },
    ],
    outro: '<p>Iron and copper set the limits at both ends. That is why the good ones weigh so much.</p>',
  },
  {
    id: 'sepp', title: 'single-ended against push-pull', blurb: 'who cancels what, and the circuits that split a signal in two', minutes: 15, bench: 'amp',
    steps: [
      {
        say: `<p>In a <b>single-ended</b> amplifier one tube does it all, always in class A. In <b>push-pull</b> two tubes pull at the two ends of the transformer's coil, and the supply feeds the middle. When one takes more, the other takes less. Their idle currents magnetise the iron in opposite directions and cancel.</p>
<p>Something else cancels too. Say one tube bends the signal like this: <code>v + 0.1 * v * v</code>. The other one gets the signal upside down, and the transformer turns its output back.</p>`,
        task: 'Write <code>both(v)</code>: <code>one(v)</code> less <code>one(-v)</code>, divided by 2. What happens to the bend?',
        code: `function one(v) {
  return v + 0.1 * v * v
}

function both(v) {
  return one(v)
}

print('one:', thd(sine(1).map(one)), '%')
print('both:', thd(sine(1).map(both)), '%')
`,
        ...tabled('both', [1, -1, 0.5, 2], v => v),
        draw: r => { const a = S.sine(1).map(v => call(r, 'one', v)), b = S.sine(1).map(v => call(r, 'both', v)); return [bars(S.harmonics(a, 6)), bars(S.harmonics(b, 6))]; },
        hints: ['Two calls, one with -v.', 'return (one(v) - one(-v)) / 2'],
        solution: `function one(v) {
  return v + 0.1 * v * v
}

function both(v) {
  return (one(v) - one(-v)) / 2
}

print('one:', thd(sine(1).map(one)), '%')
print('both:', thd(sine(1).map(both)), '%')
`,
      },
      {
        say: `<p>The even harmonics are gone: 2, 4, 6. The odd ones stay. So a single-ended triode sounds the way it does because of its <b>second</b> harmonic, and a push-pull amplifier has less distortion, with the third in front.</p>
<p>It only works as well as the two halves match.</p>`,
        bench: 'dial', task: 'One tube of the pair is old and gives only part of the current. How far may it fall before the total distortion of this 300B pair passes 1%? Find the lowest whole step where it is still below.',
        knobs: [{ name: 'old tube', min: 50, max: 100, step: 5, value: 100, unit: '%' }], model: v => S.pushPull({ tube: '300B', plate: 350, grid: -67.5, load: 4000, amp: 67.5, match: v['old tube'] / 100 }),
        read: s => [['distortion', s.thd.toFixed(2) + ' %', s.thd >= 1], ['power', s.pOut.toFixed(0) + ' W'], ['second harmonic', nice(+(100 * s.harm[2] / s.harm[1]).toFixed(2)) + ' %']],
        pics: s => [waves('current in the two tubes', [deg('good', s.up.map(i => i * 1000)), deg('old', s.down.map(i => i * 1000))], { h: 150, ylabel: 'mA' }), bars(s.harm)],
        check: s => { if (s.thd >= 1) return 'Already above 1%.'; const next = S.pushPull({ tube: '300B', plate: 350, grid: -67.5, load: 4000, amp: 67.5, match: s.v['old tube'] / 100 - 0.05 }).thd; return next >= 1 || 'Still below 1%, and the next step down is too. Go on.'; },
        hints: ['Go down in steps and watch the distortion.', '75% is just below, 70% just above.'], solution: { 'old tube': 75 },
      },
      {
        say: `<p>Push-pull needs the signal twice, once upside down. A circuit that does this is a <b>phase splitter</b>. The simplest is one triode with two equal resistors, the <b>cathodyne</b>. The same current runs through both. When it rises, the cathode goes up and the plate goes down, by the same number of volts.</p>`,
        fig: SPLIT,
        task: 'This splitter is lopsided: the lower tube of the push-pull gets less than the upper. Find out why and repair it. The current change is <code>i</code> amps.',
        code: `let plateR = 47000
let cathodeR = 33000

function split(i) {
  let up = i * cathodeR
  let down = -i * plateR
  return [up, down]
}

print(split(0.0005))
`,
        check: r => { const no = ready(r, 'split'); if (no) return no; const o = call(r, 'split', 0.0005); if (!Array.isArray(o) || o.length !== 2) return 'split should return two numbers, [up, down].'; const [a, b] = o; return !(a > 0 && b < 0) ? 'The first should go up and the second down.' : near(a, -b, 0.01) || `It gives ${nice(a)} V and ${nice(b)} V. The same current runs through both resistors, so what must be true of them?`; },
        hints: ['Same current, so the resistors must be equal.', 'let cathodeR = 47000'],
        solution: `let plateR = 47000
let cathodeR = 47000

function split(i) {
  let up = i * cathodeR
  let down = -i * plateR
  return [up, down]
}

print(split(0.0005))
`,
      },
      {
        say: `<p>The cathodyne has no gain (each output is a bit less than the input) but near-perfect balance. The other common splitter is a friend from the transistor chapter: the <b>long-tailed pair</b>. It has gain, and needs help to be balanced.</p>
<p>Now the bias of the output tubes. A rule of thumb for class AB says: at rest, about 70% of the plate's allowed heat.</p>`,
        task: 'Write <code>idleFor(volts, limit)</code>: amps per tube for 70% of <code>limit</code> watts at this plate voltage.',
        code: `function idleFor(volts, limit) {
  return limit / volts
}

print('EL34, 400 V:', idleFor(400, 25) * 1000, 'mA')
print('EL34, 450 V:', idleFor(450, 25) * 1000, 'mA')
`,
        ...tabled('idleFor', [[400, 25], [450, 25], [300, 12]], (v, w) => 0.7 * w / v),
        hints: ['Amps are watts over volts.', 'return 0.7 * limit / volts'],
        solution: `function idleFor(volts, limit) {
  return 0.7 * limit / volts
}

print('EL34, 400 V:', idleFor(400, 25) * 1000, 'mA')
print('EL34, 450 V:', idleFor(450, 25) * 1000, 'mA')
`,
      },
      {
        say: `<p>There are two ways to set it. <b>Cathode bias</b>: a resistor under the cathodes. It takes care of itself and wastes some volts; it is gentle on ageing tubes. <b>Fixed bias</b>: a separate negative supply for the grids. More power, and it must be set by hand each time the tubes are changed. In spite of its name it is the adjustable one.</p>`,
        quiz: { q: 'In a fixed-bias amplifier the negative supply fails. What happens?', options: ['the amplifier goes silent and nothing else', 'the grids go to 0 V, the tubes draw all they can, the plates glow red, and without a fuse tubes and transformer burn', 'the sound gets a little thinner', 'the heaters switch off'], answer: 1,
          why: 'No bias is the worst case for a tube, just as an open trimmer was for the transistor. That is why a small fuse or resistor in each cathode is a good idea, and why the bias supply is the first thing to check in an old amplifier.',
          wrong: { 0: 'A tube without bias is fully open.', 2: 'You would smell it before you noticed the sound.', 3: 'The heaters have a winding of their own.' } },
      },
      {
        say: `<p>So which one? Side by side, with rough figures from data sheets and the simulator.</p>`,
        fig: { kind: 'table', title: 'one or two', columns: ['', 'one 300B', 'two 300B'], rows: [['power', '7 W', '20 W'], ['distortion at full power', '5%, second harmonic', '2% or less, third harmonic'], ['at 1 W', 'about 2%', 'a few tenths'], ['transformer', 'big, with air gap', 'smaller, better bass'], ['hum of the supply', 'goes straight in', 'largely cancels'], ['speaker', 'very sensitive ones', 'most ones']] },
        quiz: { q: 'Someone with 86 dB speakers in a large room falls in love with a 7 W single-ended amplifier in a shop, where it played on 100 dB horns. What do you say?', options: ['buy it: watts are only numbers', 'at home it will clip on every peak: the horns are 14 dB more sensitive, which is worth 25 times the power', 'buy it, but with a thicker cable', 'tubes are always too weak'], answer: 1,
          why: '14 dB is a factor of 25. What 7 W did in the shop would take 175 W at home. Tube amplifier and speaker have to be chosen together. You calculated this in the first chapter.',
          wrong: { 0: 'These are numbers you can hear, as distortion.', 2: 'The cable costs a tenth of a dB. You are missing 14.', 3: 'On those horns, 7 W is plenty.' } },
      },
    ],
    outro: '<p>One tube for the simplicity, two for the power and the bass. Both need a supply, and it is more than a battery.</p>',
  },
  {
    id: 'rectifier', title: 'rectifiers, chokes and sag', blurb: 'the high-voltage supply, and how to be sure it is empty', minutes: 16, bench: 'amp',
    steps: [
      {
        say: `${DANGER}
<p>The supply is like the one for transistors, with ten times the volts and a tenth of the amps. The rectifier can be silicon or a tube. A <b>rectifier tube</b> such as the GZ34 has a voltage drop of its own that grows with the current: 17 V at 225 mA for each half. So the supply gives in a little when you play loud. That is <b>sag</b>.</p>`,
        fig: (() => { const x = steps(0.02, 0.24, 9), f = kind => x.map(amps => S.supply({ vac: 300, farads: 47e-6, amps, ohms: 60, kind }).dc); return { kind: 'plot', title: '300 V winding, 47 uF: the voltage against the load', xlabel: 'mA', ylabel: 'V', yr: [300, 430], series: [{ name: 'silicon', x: x.map(a => a * 1000), y: f('silicon') }, { name: 'GZ34', x: x.map(a => a * 1000), y: f('tube') }] }; })(),
        quiz: { q: 'A guitarist loves sag: a hard chord is squeezed and then blooms. Is it also good in a hi-fi amplifier?', options: ['yes, what is good for guitar is good for records', 'mostly no: it lets a loud bass note change the level of the voice above it', 'it doesn\'t matter, sag can\'t be heard', 'yes, because the tube rectifier removes all ripple'], answer: 1,
          why: 'A guitar amplifier is part of the instrument. A hi-fi amplifier plays back what others have finished. In class A the current hardly changes with the music, so sag matters little there; in class AB it does.',
          wrong: { 0: 'The records already have the guitarist\'s sag on them.', 2: 'It is easily heard when it is deep.', 3: 'The ripple comes from the capacitor and the load. Look at the simulator in the next step.' } },
      },
      {
        bench: 'dial',
        say: `<p>Behind the first capacitor often comes a <b>choke</b>: a coil on an iron core, 5 to 20 henry. It lets the steady current through and resists change. With a second capacitor behind it the ripple all but disappears.</p>
<p>The first capacitor can't be as large as you like. The GZ34 data sheet allows 60 microfarads at most and 750 mA in the bursts. More would tear the cathode's coating off.</p>`,
        task: 'The amplifier draws 120 mA. Get the ripple below 0.5 V, and stay within the limits of the rectifier.',
        knobs: [{ name: 'first', min: 4, max: 200, step: 1, value: 100, unit: 'uF' }, { name: 'choke', min: 0, max: 20, step: 1, value: 0, unit: 'H' }], model: v => S.supply({ vac: 300, farads: v.first * 1e-6, amps: 0.12, ohms: 60, kind: 'tube', choke: v.choke, farads2: 47e-6 }),
        read: s => [['volts', s.dc.toFixed(0) + ' V'], ['ripple', nice(+s.ripple.toFixed(2)) + ' V', s.ripple > 0.5], ['bursts', (s.peakCurrent * 1000).toFixed(0) + ' mA', s.peakCurrent > 0.75]],
        pics: s => [{ kind: 'plot', title: 'over two cycles of the mains', xlabel: 'milliseconds', ylabel: 'V', series: [{ name: 'first capacitor', dash: true, x: s.wave.map((_, i) => i / 50), y: s.wave }, { name: 'to the amplifier', x: s.after.map((_, i) => i / 50), y: s.after }] }],
        check: s => (s.v.first > 60 ? 'The first capacitor is larger than the rectifier allows: 60 uF.' : s.peakCurrent > 0.75 ? 'The bursts are above 750 mA.' : s.ripple < 0.5 || `${s.ripple.toFixed(1)} V of ripple. A choke helps more than any capacitor.`),
        hints: ['First capacitor below 60, and a choke.', '47 uF and 10 H.'], solution: { first: 47, choke: 10 },
      },
      {
        say: `<p>Now the part that saves lives. A charged capacitor doesn't know that you pulled the plug. A <b>bleeder</b> resistor across it lets the charge out. The voltage falls like this:</p>
<p><code>volts * Math.exp(-seconds / (ohms * farads))</code></p>
<p>The question is how long until it is below 50 V. (Even that isn't a promise of safety, only a common limit.)</p>`,
        task: 'Write <code>wait(volts, ohms, farads)</code>: the seconds until 50 V are left. Turned around, the formula is <code>ohms * farads * Math.log(volts / 50)</code>.',
        code: `function wait(volts, ohms, farads) {
  return ohms * farads
}

print('220k bleeder:', wait(400, 220000, 100e-6), 's')
print('no bleeder, 20M leak:', wait(400, 20e6, 100e-6), 's')
`,
        ...tabled('wait', [[400, 220000, 1e-4], [400, 20e6, 1e-4], [500, 100000, 4.7e-5]], (v, r, c) => r * c * Math.log(v / 50)),
        draw: () => { const x = steps(0, 120, 50); return { kind: 'plot', title: '100 uF at 400 V after the plug is out', xlabel: 'seconds', ylabel: 'V', yr: [0, 420], series: [{ name: '220k bleeder', x, y: x.map(t => 400 * Math.exp(-t / 22)) }, { name: 'no bleeder', x, y: x.map(t => 400 * Math.exp(-t / 2000)) }], marks: [{ y: 50, name: '50 V' }] }; },
        hints: ['Math.log is the natural logarithm.', 'return ohms * farads * Math.log(volts / 50)'],
        solution: `function wait(volts, ohms, farads) {
  return ohms * farads * Math.log(volts / 50)
}

print('220k bleeder:', wait(400, 220000, 100e-6), 's')
print('no bleeder, 20M leak:', wait(400, 20e6, 100e-6), 's')
`,
      },
      {
        say: `<p>46 seconds with a bleeder, more than an hour without. And a bleeder can be broken: a resistor that failed open looks just like a good one. So you never <b>assume</b> the capacitor is empty.</p>
<p>How experienced people do it: plug out and in sight. One hand in the back pocket, so no current can go through the chest from hand to hand. No rings, no headphones, nobody distracting. Discharge through a resistor made for the voltage and power, on an insulated lead (never a screwdriver, it explodes in sparks and can ruin the capacitor). Then measure, each capacitor, with a meter rated for the voltage. And test the meter on a known voltage before and after.</p>`,
        quiz: { q: 'The meter shows 0 V across the big capacitor. What do you still have to do before you touch anything?', options: ['nothing, zero is zero', 'check on a known voltage that the meter works, and measure the other capacitors too', 'switch the amplifier on again for a moment to see whether the reading changes', 'wait until the tubes are cold, that is the signal'], answer: 1,
          why: 'A dead battery, a broken lead or the wrong range also show 0. And each stage of the filter has a capacitor of its own, sometimes behind a resistor that is the broken part. Capacitors can also regain some charge by themselves after a quick discharge, so the discharge lead stays on.',
          wrong: { 0: 'Zero can also mean that the meter isn\'t measuring.', 2: 'That charges everything again.', 3: 'A warm glass says nothing about the volts.' } },
      },
      {
        say: `<p>When you leave the simulator: start with a battery or low-voltage kit. Headphone amplifiers, chip amplifiers on a closed adapter. If tubes attract you, do your first high-voltage work with someone experienced beside you, in the same room, who knows where the mains switch is.</p>`,
        task: 'A last design check. Two 100 uF capacitors of 350 V stand in <b>series</b> across 500 V, each with a resistor beside it. Fill in <code>farads</code> of the pair, <code>each</code> (the volts per capacitor when they share equally) and <code>ok</code>: true if each stays below its 350 V.',
        code: `let farads = 200e-6
let each = 500
let ok = false
print(farads, each, ok)
`,
        check: r => need(r, 'farads', 'each') || (!near(r.vars.farads, 5e-5) ? `farads is ${nice(r.vars.farads)}. In series capacitors behave like resistors in parallel: two equal ones give half.` : !near(r.vars.each, 250) ? 'In series they share the voltage: half each.' : r.vars.ok === true || 'each is 250 V, below 350. So ok should be true.'),
        hints: ['Half the capacitance, half the voltage each.', 'let ok = each < 350'],
        solution: `let farads = 100e-6 / 2
let each = 500 / 2
let ok = each < 350
print(farads, each, ok)
`,
      },
    ],
    outro: '<p>The resistors beside them make sure they really share, and bleed them as well. One part, two jobs. Now you know all the pieces of a tube amplifier.</p>',
  },
  {
    id: 'schematic', title: 'reading a whole schematic', blurb: 'a classic push-pull amplifier, from input to speaker', minutes: 17, bench: 'amp',
    steps: [
      {
        say: `<p>A schematic looks like a city map at first. Read it like a journey: find the input, follow the signal to the right, name each stage, and only then look at values.</p>
<p>This is a drawing of the kind behind thousands of hi-fi amplifiers from the fifties and sixties on. The screens, the heaters, the supply and some small parts are left out. Everything in it you have calculated by now.</p>`,
        fig: CLASSIC,
        quiz: { q: 'What are V1 and V2 doing?', options: ['V1 rectifies, V2 amplifies', 'V1 is the voltage amplifier, V2 with its two equal resistors is the phase splitter', 'they are the left and the right channel', 'both drive the speaker directly'], answer: 1,
          why: 'V1 has a large resistor at the plate and a small one at the cathode: gain. V2 has the same 47k above and below: a cathodyne. V1\'s plate is wired straight to V2\'s grid, so V1\'s resting voltage also sets V2. The orange path at the bottom is the feedback.',
          wrong: { 0: 'A rectifier would sit in the supply, which isn\'t drawn.', 2: 'One goes into the other, so it is one path.', 3: 'Between them and the speaker are V3, V4 and the transformer.' } },
      },
      {
        say: `<p>Now the resting voltages. A repair person writes them on the drawing first, and later compares them with the meter. V1's plate rests at 110 V, and that is V2's grid. V2's cathode sits about 3 V higher.</p>`,
        task: 'Fill in <code>vk</code> (V2\'s cathode), <code>i2</code> (the current through its 47k, in amps) and <code>vp</code> (its plate: 400 V less the drop across the other 47k).',
        code: `let vk = 110
let i2 = 0
let vp = 400
print(vk, i2 * 1000, vp)
`,
        check: r => need(r, 'vk', 'i2', 'vp') || (!near(r.vars.vk, 113) ? 'vk is the grid plus 3 volts.' : !near(r.vars.i2, 113 / 47000) ? `i2 is ${nice(r.vars.i2)}. The cathode voltage stands across 47000 ohms.` : near(r.vars.vp, 287) || `vp is ${nice(r.vars.vp)}. The same current makes the same 113 V in the upper resistor.`),
        hints: ['i2 = vk / 47000', 'vp = 400 - i2 * 47000'],
        solution: `let vk = 113
let i2 = vk / 47000
let vp = 400 - i2 * 47000
print(vk, i2 * 1000, vp)
`,
      },
      {
        say: `<p>113 V below, 287 V above, 174 V across the tube. That leaves each half enough room to swing the 36 V that the output tubes need.</p>
<p>How much input does the amplifier need for full power? Go backwards: the grids of V3 and V4 want 36 V at the top. V2 has a gain of 0.9. V1 has 55.</p>`,
        task: 'Write <code>inputFor(grid, split, first)</code> without feedback. Then <code>withLoop(input, factor)</code>: feedback of 20 dB means everything needs <code>factor</code> = 10 times more input.',
        code: `function inputFor(grid, split, first) {
  return grid
}

function withLoop(input, factor) {
  return input
}

let raw = inputFor(36, 0.9, 55)
print('without:', raw, 'V, with:', withLoop(raw, 10), 'V')
`,
        ...tabled('inputFor', [[36, 0.9, 55], [12.5, 0.9, 60], [36, 1, 15]], (g, s, f) => g / s / f, { more: r => { const no = ready(r, 'withLoop'); return no || near(call(r, 'withLoop', 0.7, 10), 7) || 'inputFor is right. withLoop should multiply the input by the factor.'; } }),
        hints: ['Going backwards means dividing by each gain.', 'return grid / split / first, and return input * factor'],
        solution: `function inputFor(grid, split, first) {
  return grid / split / first
}

function withLoop(input, factor) {
  return input * factor
}

let raw = inputFor(36, 0.9, 55)
print('without:', raw, 'V, with:', withLoop(raw, 10), 'V')
`,
      },
      {
        say: `<p>7.3 V at the top: more than a record player's preamp gives with ease. So a real design uses less feedback, or one more gain stage. You found a true design decision by dividing three numbers.</p>
<p>Next, the heaters. V1 and V2 share one bottle with 0.3 A at 6.3 V, V3 and V4 are EL34 with 1.5 A each. A rectifier tube has its own winding.</p>`,
        task: 'Fill in <code>amps</code> of the heater winding and <code>watts</code>, for a <b>stereo</b> amplifier: everything twice.',
        code: `let amps = 0.3 + 1.5
let watts = amps * 6.3
print(amps, 'A', watts, 'W')
`,
        check: r => need(r, 'amps', 'watts') || (!near(r.vars.amps, 6.6) ? `amps is ${nice(r.vars.amps)}. One channel: one bottle of 0.3 A and two of 1.5 A. Then twice.` : near(r.vars.watts, 41.58) || 'watts is amps times 6.3.'),
        hints: ['0.3 + 2 * 1.5 is 3.3 A per channel.', 'let amps = 2 * (0.3 + 2 * 1.5)'],
        solution: `let amps = 2 * (0.3 + 2 * 1.5)
let watts = amps * 6.3
print(amps, 'A', watts, 'W')
`,
      },
      {
        say: `<p>42 watts only to keep the cathodes hot, before a note sounds.</p>
<p>Now a fault. The plate of V4 glows dull red. The meter on the drawing's own points says (in someone's hands who is allowed to do this):</p>`,
        fig: { kind: 'table', title: 'measured against expected', columns: ['point', 'expected', 'measured'], rows: [['B+', '400 V', '372 V'], ['V3 grid', '-36 V', '-36 V'], ['V4 grid', '-36 V', '-11 V'], ['V2 cathode', '113 V', '112 V'], ['negative supply', '-36 V', '-36 V']] },
        quiz: { q: 'Which part is the most likely culprit?', options: ['the output transformer', 'C2: it leaks, and lets part of V2\'s 113 V through to V4\'s grid', 'R3, the cathode resistor of V1', 'the negative supply'], answer: 1,
          why: 'The negative supply is fine, V3 is fine, only V4\'s grid is wrong, and it is wrong towards positive. C2 has 113 V on its other side. Leaky coupling capacitors are among the commonest faults in old amplifiers. A second suspect would be V4 itself, with gas inside: swap V3 and V4, and see whether the fault moves along.',
          wrong: { 0: 'It has no way to move a grid voltage.', 2: 'V2\'s cathode is right, so V1 and V2 rest where they should.', 3: 'It measures -36 V, and V3 gets it properly.' } },
      },
      {
        say: `<p>How much leak does it take? The coupling capacitor's leak and the grid resistor R7 form a divider between 113 V and -36 V.</p>`,
        task: 'Write <code>gridVolts(leak, grid)</code> with both in ohms: start at -36 and add the share <code>grid / (grid + leak)</code> of the whole 149 V. Then find with it which leak gives about -11 V with 220k.',
        code: `function gridVolts(leak, grid) {
  return -36
}

let leak = 100e6
print(gridVolts(leak, 220000), 'V')
`,
        ...tabled('gridVolts', [[100e6, 220000], [1e6, 220000], [220000, 220000]], (l, g) => -36 + 149 * g / (g + l), { more: r => need(r, 'leak') || abs(-36 + 149 * 220000 / (220000 + r.vars.leak) + 11) < 1.5 || `The function is right. With a leak of ${nice(r.vars.leak / 1e6)}M the grid stands at ${nice(-36 + 149 * 220000 / (220000 + r.vars.leak))} V. Look for about -11.` }),
        hints: ['return -36 + 149 * grid / (grid + leak)', 'A leak of about 1.1 megohms: let leak = 1.1e6'],
        solution: `function gridVolts(leak, grid) {
  return -36 + 149 * grid / (grid + leak)
}

let leak = 1.1e6
print(gridVolts(leak, 220000), 'V')
`,
      },
    ],
    outro: '<p>A megohm looks like nothing on a cheap ohmmeter, and it was enough to burn a tube. You can now read an amplifier, calculate it, and find a fault in it on paper.</p>',
  },
];
