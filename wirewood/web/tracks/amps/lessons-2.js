// amps, chapter 2: solid state. Seven lessons: follower, push-pull, bias, the pair, feedback, output devices, heat and supply.
import * as S from './sim.js';
import { tabled, need, ready, call, near, nice, trace as deg, logs, bars } from './run.js';
import { schem } from './schem.js';
const { PI, sqrt, abs, max, min } = Math;
export const waves = (title, series, more = {}) => ({ kind: 'plot', title, xlabel: 'degrees of one cycle', ylabel: 'V', xr: [0, 360], series, ...more });
const zone = v => (v > 0.6 ? v - 0.6 : v < -0.6 ? v + 0.6 : 0);
// safe area of one MJL3281A-like transistor, direct current, case at `temp`
export const safe = (v, i, temp = 25) => { const k = max(0, (150 - temp) / 125); return i <= 15 && v * i <= 200 * k + 1e-9 && (v <= 50 || i <= 4 * k * (50 / v) ** 2 + 1e-9); };
const sides = [['w', 11, 0.6, 11, 1.5], ['t', 11.4, 0.6, '+ rail'], ['w', 11, 8.5, 11, 9.4], ['t', 11.4, 9.4, '- rail']];
const PUSHPULL = schem({ title: 'one transistor pushes, one pulls', w: 23, h: 10, parts: [...sides,
  ['npn', 11, 3, 'NPN: pushes'], ['pnp', 11, 7, 'PNP: pulls'], ['w', 11, 4.5, 11, 5.5], ['w', 9.5, 3, 7, 3, 7, 7, 9.5, 7], ['w', 4, 5, 7, 5], ['t', 3.8, 5, 'signal', 'end'], ['dot', 7, 5], ['dot', 11, 5], ['w', 11, 5, 17, 5, 17, 5.5], ['spk', 17, 6.5, 'speaker'], ['w', 17, 7.5, 17, 8], ['gnd', 17, 8]] });
const MULTI = schem({ title: 'the bias maker (Vbe multiplier) between the two bases', w: 23, h: 10, parts: [
  ['w', 8, 0.5, 8, 1.5], ['cur', 8, 1.5, ''], ['w', 8, 2.5, 8, 5], ['npn', 8, 6, 'Q'], ['w', 5, 3, 8, 3], ['r', 5, 4, 'v', ''], ['t', 4.4, 4, 'r1', 'end'], ['w', 5, 5, 5, 7], ['w', 5, 6, 6.5, 6], ['r', 5, 8, 'v', ''], ['t', 4.4, 8, 'r2', 'end'], ['w', 5, 9, 8, 9], ['w', 8, 7.5, 8, 9.8], ['dot', 5, 6], ['dot', 8, 3], ['dot', 8, 9],
  ['w', 8, 3, 14, 3, '!'], ['t', 14.4, 3, 'to the base that pushes', '!'], ['w', 8, 9, 14, 9, '!'], ['t', 14.4, 9, 'to the base that pulls', '!'], ['t', 14.4, 6, 'about 1.2 V apart', '!']] });
const WHOLE = schem({ title: 'nearly every transistor amplifier', w: 23, h: 7.5, parts: [
  ['box', 3, 2, 4, 2.6, 'pair'], ['box', 9, 2, 4, 2.6, 'voltage'], ['box', 15, 2, 4, 2.6, 'output'], ['w', 1, 2.8, 3, 2.8], ['t', 0.6, 2.1, 'in'], ['w', 7, 3.3, 9, 3.3], ['w', 13, 3.3, 15, 3.3], ['w', 19, 3.3, 22, 3.3], ['t', 20.6, 2.6, 'out'], ['dot', 20.5, 3.3],
  ['w', 20.5, 3.3, 20.5, 6, 12, 6, '!'], ['r', 11, 6, 'h', '', '!'], ['w', 10, 6, 2, 6, 2, 4, 3, 4, '!'], ['t', 11, 7, 'feedback: a small share of the output', 'mid', '!'], ['t', 3.2, 1.3, '1 compares'], ['t', 9.2, 1.3, '2 makes volts'], ['t', 15.2, 1.3, '3 makes amps']] });

export const two = [
  {
    id: 'follower', chapter: 'solid state', chapterNote: 'the transistor amplifier taken apart, stage by stage: output, bias, input, feedback, and the metal that keeps it alive',
    title: 'the emitter follower', blurb: 'the same volts, a hundred times the current', minutes: 14, bench: 'amp',
    steps: [
      {
        say: `<p>A power amplifier needs an output stage that hardly changes the voltage but multiplies the <b>current</b>. The simplest one is a single bipolar transistor used as an <b>emitter follower</b>.</p>
<p>A bipolar transistor has three legs. A small current into the <b>base</b> lets a much larger one flow from <b>collector</b> to <b>emitter</b>. How many times larger is its <b>beta</b> (data sheets write hFE), often 50 to 150 for a big audio transistor.</p>
<p>Put the speaker at the emitter. The emitter then follows the base, always about 0.6 V below it. That 0.6 V is the junction's toll, and it will keep us busy.</p>`,
        fig: schem({ title: 'emitter follower', w: 23, h: 9.5, parts: [['w', 10, 0.6, 10, 1.5], ['t', 10.4, 0.6, '+ supply'], ['npn', 10, 3, 'collector on top, emitter below'], ['w', 5, 3, 8.5, 3], ['t', 4.8, 3, 'signal, base', 'end'], ['w', 10, 4.5, 10, 6, '!'], ['spk', 10, 7, '8 ohm', '!'], ['w', 10, 8, 10, 8.4], ['gnd', 10, 8.4], ['t', 10.5, 5.3, 'same volts less 0.6', '!']] }),
        quiz: { q: 'The voltage gain of a follower is slightly below 1. Why is it still an amplifier?', options: ['it isn\'t, it only protects the speaker', 'it gives much more current than it takes, so the power grows', 'it raises the frequency', 'its gain rises with the supply voltage'], answer: 1,
          why: 'Power is volts times amps. The same volts with a hundred times the amps is a hundred times the power. You met this idea as the op-amp buffer in circuit; this is its big brother.',
          wrong: { 0: 'Without it the stage before would have to deliver whole amperes.', 2: 'Nothing here changes the frequency.', 3: 'The emitter follows the base. The supply only has to be high enough.' } },
      },
      {
        say: `<p>The current that arrives at the emitter is the base current plus beta times the base current. So the base has to supply <code>loadAmps / (beta + 1)</code>.</p>
<p>50 watts into 8 ohms needs 3.5 A at the top. The stage before can give perhaps 10 milliamps. One transistor isn't enough, so designers put a smaller one in front of the big one: the emitter of the first feeds the base of the second. That is a <b>Darlington</b> pair, and the betas nearly multiply.</p>`,
        task: 'Write <code>baseAmps(loadAmps, beta)</code>, and then <code>two(loadAmps, betaBig, betaSmall)</code> for the pair. The second can use the first twice.',
        code: `function baseAmps(loadAmps, beta) {
  return loadAmps * beta
}

function two(loadAmps, betaBig, betaSmall) {
  return 0
}

print('one:', baseAmps(3.54, 75) * 1000, 'mA')
print('two:', two(3.54, 75, 100) * 1000, 'mA')
`,
        ...tabled('baseAmps', [[3.54, 75], [1, 99], [7, 45]], (i, b) => i / (b + 1), { more: r => { const no = ready(r, 'two'); if (no) return no; const g = call(r, 'two', 3.54, 75, 100), w = 3.54 / 76 / 101; return near(g, w) || `baseAmps is right. two(3.54, 75, 100) gave ${nice(g)}; it should be ${nice(w)}: the big one's base current is the small one's load.`; } }),
        hints: ['Divide, and count the base current itself: beta + 1.', 'two: return baseAmps(baseAmps(loadAmps, betaBig), betaSmall)'],
        solution: `function baseAmps(loadAmps, beta) {
  return loadAmps / (beta + 1)
}

function two(loadAmps, betaBig, betaSmall) {
  return baseAmps(baseAmps(loadAmps, betaBig), betaSmall)
}

print('one:', baseAmps(3.54, 75) * 1000, 'mA')
print('two:', two(3.54, 75, 100) * 1000, 'mA')
`,
      },
      {
        say: `<p>0.46 milliamps for three and a half amps. That is manageable.</p>
<p>Now the catch. This transistor can only push current out of its emitter. It can't pull any in. When the signal goes below zero there is nobody to drive the speaker the other way.</p>`,
        task: 'Write <code>follow(v)</code>: the output for a base voltage v with only the speaker at the emitter. It is 0.6 below v, but never below 0.',
        code: `function follow(v) {
  return v
}

let wave = sine(10).map(follow)
print('distortion:', thd(wave), '%')
`,
        ...tabled('follow', [10, 1, 0.3, -5], v => max(0, v - 0.6), { hint: ([v], got) => (got < 0 ? 'Below zero the transistor is off, and the speaker sits at 0.' : '') }),
        draw: r => { const w = S.sine(10); return [waves('half an amplifier', [deg('base', w, { dash: true }), deg('speaker', w.map(v => call(r, 'follow', v)))], { h: 170 })]; },
        hear: r => [['it', S.sine(10).map(v => call(r, 'follow', v))]],
        hints: ['Math.max gives the larger of two numbers.', 'return Math.max(0, v - 0.6)'],
        solution: `function follow(v) {
  return Math.max(0, v - 0.6)
}

let wave = sine(10).map(follow)
print('distortion:', thd(wave), '%')
`,
      },
      {
        bench: 'dial',
        say: `<p>One way out: a <b>constant current</b> that always pulls. Put a current source below the emitter that takes, say, 2 A out all the time. When the signal goes down, the transistor gives less and the current source takes the difference out of the speaker.</p>
<p>That is single-ended class A, and it can only pull as hard as its idle current. Here the output should reach 10 V at the top in 8 ohms, from rails of plus and minus 15 V.</p>`,
        task: 'Find the smallest idle current that keeps the distortion below 0.5%.',
        knobs: [{ name: 'idle', min: 0.3, max: 3, step: 0.05, value: 0.6, unit: 'A' }], model: ({ idle }) => S.follower({ idle, amp: 10 }),
        read: s => [['distortion', nice(+s.thd.toFixed(2)) + ' %', s.thd > 0.5], ['to the speaker', s.pOut.toFixed(1) + ' W'], ['heat', s.heat.toFixed(0) + ' W'], ['efficiency', s.efficiency.toFixed(0) + ' %']],
        pics: s => [waves('10 V asked', [deg('output', s.out), deg('transistor current x 5', s.up.map(i => i * 5))], { yr: [-12, 25] })],
        check: s => (s.thd > 0.5 ? 'The bottom of the wave is cut off: the current source can\'t pull hard enough.' : s.v.idle <= 1.45 || 'Clean, but it burns more than it has to. Go down until it just stays clean.'),
        hints: ['10 V in 8 ohms is 1.25 A.', 'Try 1.3 A.'], solution: { idle: 1.3 },
      },
      {
        say: `<p>6 watts of music for 33 watts of heat, and the heat is there all evening. Some people love these amplifiers, and small ones make fine headphone amplifiers. For more power we need a second transistor that can pull.</p>
<p>One more useful number: seen from the speaker, a follower looks like a small resistor in series, about <code>0.026 / idleAmps</code> ohms.</p>`,
        quiz: { q: 'Why does that small output resistance shrink when the idle current grows?', options: ['the transistor gets warmer', 'at higher current a tiny change at the junction already changes the current a lot, so the output barely moves', 'the wires get shorter', 'the supply gets stiffer'], answer: 1,
          why: 'The current grows by a factor of e for every 26 millivolts. At 1 A idle, one more millivolt gives almost 40 mA more: that acts like 0.026 ohms. At 10 mA idle it is 2.6 ohms, and it changes as the music swings. That change is what bends the wave near zero in the next lesson.',
          wrong: { 0: 'Warmth raises the 26 millivolts a little, which is the wrong direction.', 2: 'The wires don\'t know about the current.', 3: 'That would matter for hum, not for this.' } },
      },
    ],
    outro: '<p>You have a stage that pushes. Now it gets a partner.</p>',
  },
  {
    id: 'pushpull', title: 'push-pull, and the notch', blurb: 'two transistors, and the most famous flaw in transistor sound', minutes: 15, bench: 'amp',
    steps: [
      {
        say: `<p>Transistors come in two mirror types. An <b>NPN</b> pushes current out of its emitter, a <b>PNP</b> pulls current in. Join the two emitters at the speaker and you have <b>push-pull</b>: the NPN handles the upper half of the wave from the plus rail, the PNP the lower half from the minus rail.</p>
<p>With no signal both are off. No idle current, no heat. This is class B, and on paper it is perfect.</p>`,
        fig: PUSHPULL,
        quiz: { q: 'Both bases get the same signal. It stands at 0.3 V. Which transistor conducts?', options: ['the NPN', 'the PNP', 'neither of them', 'both, half each'], answer: 2,
          why: 'Each junction needs about 0.6 V before current worth mentioning flows. Between -0.6 and 0.6 V nobody drives the speaker. The wave gets a flat step every time it passes zero: the crossover notch.',
          wrong: { 0: 'It would need about 0.6 V between base and emitter, and there are only 0.3.', 1: 'The PNP waits for the signal to go 0.6 V below its emitter.', 3: 'That is how it should be, and it takes a trick to get there: the next lesson.' } },
      },
      {
        task: 'Write <code>stage(v)</code>: 0 between -0.6 and 0.6; above that v less 0.6; below that v plus 0.6. Then listen to it at two levels.',
        say: `<p>Write the flaw down as a function. A program that has the same fault as the circuit is a good way to be sure you understand it.</p>`,
        code: `function stage(v) {
  if (v > 0.6) return v - 0.6
  return v
}

print('at 20 V:', thd(sine(20).map(stage)), '%')
print('at 1 V:', thd(sine(1).map(stage)), '%')
`,
        ...tabled('stage', [5, 0.7, 0.3, -0.3, -5], zone),
        draw: r => { const w = S.sine(2.5).map(v => call(r, 'stage', v)); return [waves('2.5 V in', [deg('in', S.sine(2.5), { dash: true }), deg('out', w)], { h: 160 }), bars(S.harmonics(w, 9))]; },
        hear: r => [['20 V', S.sine(20).map(v => call(r, 'stage', v))], ['1 V, turned up', S.sine(1).map(v => call(r, 'stage', v))]],
        hints: ['Three cases: above, below, and in between.', 'if (v < -0.6) return v + 0.6, and at the end return 0'],
        solution: `function stage(v) {
  if (v > 0.6) return v - 0.6
  if (v < -0.6) return v + 0.6
  return 0
}

print('at 20 V:', thd(sine(20).map(stage)), '%')
print('at 1 V:', thd(sine(1).map(stage)), '%')
`,
      },
      {
        say: `<p>Look at the two numbers. Clipping gets worse when you turn up. The notch gets worse when you turn <b>down</b>: it always takes the same 1.2 volts, and in a quiet passage that is most of the wave.</p>
<p>The simulator knows a finer model: <code>outputStage({ bias, amp })</code> uses the real exponential curve of the junction. <code>bias</code> is the voltage between the two bases, <code>amp</code> the volts at the top of the signal. Its answer has a <code>.thd</code>.</p>`,
        task: 'Write <code>noise(amp)</code>: the distortion of a stage with <code>bias: 0</code> at that level. The drawing shows it from a whisper to full power.',
        code: `function noise(amp) {
  let result = outputStage({ bias: 0, amp: 10 })
  return result.thd
}

print(noise(1), noise(5), noise(20))
`,
        ...tabled('noise', [1, 5, 20], a => S.outputStage({ bias: 0, amp: a }).thd, { hint: () => 'Is the level passed on, or always 10?' }),
        draw: r => { const x = [1, 2, 3, 5, 8, 12, 16, 20, 24, 28]; return { kind: 'plot', title: 'distortion against level, no bias', xlabel: 'V at the top', ylabel: '%', yr: [0, 40], series: [{ name: 'yours', x, y: x.map(a => call(r, 'noise', a)) }] }; },
        hints: ['The function receives amp but doesn\'t use it.', 'outputStage({ bias: 0, amp: amp })'],
        solution: `function noise(amp) {
  let result = outputStage({ bias: 0, amp: amp })
  return result.thd
}

print(noise(1), noise(5), noise(20))
`,
      },
      {
        bench: 'dial',
        say: `<p>The cure is to keep the two bases a little over a volt apart, so both transistors are just awake at zero. The current that then flows through both is the <b>idle</b> or <b>quiescent current</b>.</p>
<p>A small resistor in each emitter, 0.22 ohms here, helps the two share. Watch the two halves as they hand over.</p>`,
        task: 'The signal is quiet: 2 V. Find a bias that brings the distortion below 0.1% while each transistor idles at less than 150 mA.',
        knobs: [{ name: 'bias', min: 0, max: 1.6, step: 0.01, value: 0.6, unit: 'V' }, { name: 'signal', min: 1, max: 20, step: 1, value: 2, unit: 'V' }], model: ({ bias, signal }) => S.outputStage({ bias, amp: signal }),
        read: s => [['distortion', nice(+s.thd.toFixed(3)) + ' %', s.thd > 0.1], ['idle', (s.idle * 1000).toFixed(0) + ' mA', s.idle > 0.15]],
        pics: s => [waves('in and out', [deg('drive', s.drive, { dash: true }), deg('speaker', s.out)], { h: 150 }), waves('the two halves', [deg('pushes', s.up), deg('pulls', s.down.map(v => -v))], { h: 150, ylabel: 'A' })], hear: s => [['the speaker', s.out]],
        check: s => (s.v.signal > 3 ? 'Test it with a quiet signal, 2 V. That is where the notch lives.' : s.thd > 0.1 ? `${nice(+s.thd.toFixed(2))}% is left: the handover still has a gap. More bias.` : s.idle < 0.15 || `Clean, but ${(s.idle * 1000).toFixed(0)} mA idle is more than this needs.`),
        hints: ['Two junctions of 0.6 V: start around 1.2.', 'Try 1.22 V.'], solution: { bias: 1.22, signal: 2 },
      },
      {
        say: `<p>Between about 1.19 and 1.28 V it is good, a hundredth of a volt lower or higher already shows. And too much isn't simply better: with emitter resistors there is a best place, where the voltage across each resistor at idle is near 26 millivolts. Above it the two halves overlap too much and the middle gets a little <b>more</b> gain than the rest. Try the 10 V signal at 1.4 V.</p>`,
        quiz: { q: 'Amplifier P has 0.5% second harmonic at all levels. Amplifier Q has 0.5% of crossover distortion at 1 W. The same number on paper. Which one is likelier to be heard?', options: ['P, because the second harmonic is the strongest', 'Q: its products are high harmonics, far from the note, and they grow when the music is quiet', 'both the same, a percentage is a percentage', 'neither can ever be heard'], answer: 1,
          why: 'A note hides what is close above it (masking), and hides far less what lies five or nine times higher. A second harmonic is an octave: it blends in. This is why one THD number says little without the level and the harmonics behind it.',
          wrong: { 0: 'Strong, but close to the note and in tune with it. The ear forgives that most.', 2: 'The percentage adds up energy. The ear doesn\'t work like that.', 3: 'Half a percent of high harmonics on a flute at low level is well within reach of careful listeners.' } },
      },
    ],
    outro: '<p>1.2 volts, give or take a hundredth. Now the bad news: that number changes with temperature.</p>',
  },
  {
    id: 'bias', title: 'bias and thermal runaway', blurb: 'why amplifiers burn themselves, and the small transistor that prevents it', minutes: 16, bench: 'amp',
    steps: [
      {
        say: `<p>A transistor junction is a good thermometer. For the same current its voltage drops by about 2 millivolts for each degree it gets warmer. Turned around: hold the voltage fixed, and a warmer transistor lets <b>more</b> current through.</p>`,
        task: 'Write <code>junctionVolts(temp)</code>: 0.6 V at 25 degrees, and 0.002 V less for every degree above it.',
        code: `function junctionVolts(temp) {
  return 0.6
}

print('cold:', junctionVolts(25), 'V')
print('hot:', junctionVolts(75), 'V')
`,
        ...tabled('junctionVolts', [25, 50, 75, 0], t => 0.6 - 0.002 * (t - 25), { tol: 0.001 }),
        draw: () => { const x = Array.from({ length: 41 }, (_, i) => 1 + i * 0.01); return { kind: 'plot', title: 'idle current against bias, cold and hot', xlabel: 'V between the bases', ylabel: 'A', yr: [0, 2], series: [25, 75].map(t => ({ name: t + ' C', x, y: x.map(b => S.outputStage({ bias: b, amp: 0.001, temp: t }).idle) })) }; },
        hints: ['How far above 25? temp - 25.', 'return 0.6 - 0.002 * (temp - 25)'],
        solution: `function junctionVolts(temp) {
  return 0.6 - 0.002 * (temp - 25)
}

print('cold:', junctionVolts(25), 'V')
print('hot:', junctionVolts(75), 'V')
`,
      },
      {
        say: `<p>Now follow the circle. More current makes more heat. More heat makes the junction warmer. A warmer junction lets more current through. If each trip around adds more than the last, the current climbs until the transistor melts, in seconds. That is <b>thermal runaway</b>.</p>
<p>You can calculate one trip. One extra watt warms the junction by <code>theta</code> degrees. Each degree is worth 2 mV of drive. Those millivolts push extra current through the emitter resistor <code>re</code> plus the junction's own <code>0.026 / idle</code> ohms. And that current, times the volts across the transistor, is new heat.</p>`,
        task: 'Write <code>trip(volts, idle, re, theta)</code> = <code>volts * 0.002 * theta / (re + 0.026 / idle)</code>. Below 1 it settles, above 1 it runs away.',
        code: `function trip(volts, idle, re, theta) {
  return 0
}

print('re 0.22:', trip(40, 0.1, 0.22, 3))
print('re 0.05:', trip(40, 0.5, 0.05, 3))
`,
        ...tabled('trip', [[40, 0.1, 0.22, 3], [40, 0.5, 0.05, 3], [60, 0.2, 0.1, 5]], (v, i, re, th) => v * 0.002 * th / (re + 0.026 / i)),
        hints: ['Mind the brackets: the whole sum goes under the line.', 'return volts * 0.002 * theta / (re + 0.026 / idle)'],
        solution: `function trip(volts, idle, re, theta) {
  return volts * 0.002 * theta / (re + 0.026 / idle)
}

print('re 0.22:', trip(40, 0.1, 0.22, 3))
print('re 0.05:', trip(40, 0.5, 0.05, 3))
`,
      },
      {
        bench: 'dial',
        say: `<p>Two cures, used together. The emitter resistor <code>re</code> pushes back: more current costs more volts across it. And the bias maker can sit on the <b>same heatsink</b> as the output transistors, so that it gets warm too and lowers the bias. <code>track</code> says how much of the warmth it feels: 0 is a bias maker somewhere cool on the board.</p>
<p>The bias is set once, cold, at 1.24 V. Then five minutes pass.</p>`,
        task: 'Make it survive with an idle current that ends no more than 40% above where it began, and keep <code>re</code> at 0.25 or less: a big resistor eats power and spoils the handover.',
        knobs: [{ name: 're', min: 0.05, max: 0.5, step: 0.01, value: 0.08, unit: 'ohm' }, { name: 'track', min: 0, max: 1, step: 0.05, value: 0 }], model: ({ re, track }) => S.warmUp({ re, track, bias: 1.24 }),
        read: s => [['at the start', (s.amps[0] * 1000).toFixed(0) + ' mA'], ['at the end', s.burnt ? 'burnt' : (s.final * 1000).toFixed(0) + ' mA', s.burnt], ['junction', s.hot.toFixed(0) + ' C', s.hot > 120]],
        pics: s => [{ kind: 'plot', title: 'idle current while it warms up', xlabel: 'seconds', ylabel: 'A', xr: [0, 300], yr: [0, 1], series: [{ name: 'idle', x: s.t, y: s.amps.map(a => min(a, 1)) }] }],
        check: s => (s.burnt ? 'Smoke. The current ran away.' : s.v.re > 0.25 ? 'Keep re at 0.25 ohm or less.' : s.final <= 1.4 * s.amps[0] || `It climbs from ${(s.amps[0] * 1000).toFixed(0)} to ${(s.final * 1000).toFixed(0)} mA: let the bias maker feel more of the heat.`),
        hints: ['Move the bias maker onto the heatsink: track near 0.9.', 're 0.22 with track 0.9.'], solution: { re: 0.22, track: 0.9 },
      },
      {
        say: `<p>The bias maker is a neat little circuit, the <b>Vbe multiplier</b>. One small transistor and two resistors. The transistor holds its own junction voltage, 0.6 V, across <code>r2</code>. The same current also runs through <code>r1</code>, so the total is multiplied. And since its junction is a thermometer too, the total falls as it warms, twice as fast as one junction. Just what two output junctions need.</p>`,
        fig: MULTI,
        task: 'Write <code>biasVolts(r1, r2)</code>: <code>0.6 * (1 + r1 / r2)</code>. Then put an <code>r1</code> in <code>choice</code> that gives 1.24 V when r2 is 1000 ohms.',
        code: `function biasVolts(r1, r2) {
  return 0.6 * r1 / r2
}

let choice = 1000
print(biasVolts(choice, 1000), 'V')
`,
        ...tabled('biasVolts', [[1000, 1000], [0, 1000], [3000, 1000]], (a, b) => 0.6 * (1 + a / b), { more: r => { const no = need(r, 'choice'); return no || abs(0.6 * (1 + r.vars.choice / 1000) - 1.24) < 0.006 || `The function is right. r1 of ${nice(r.vars.choice)} gives ${nice(0.6 * (1 + r.vars.choice / 1000))} V.`; } }),
        hints: ['With r1 at 0 there is still one junction: 0.6 V. That is the 1 in the formula.', '1.24 / 0.6 is 2.067, so r1 is 1067.'],
        solution: `function biasVolts(r1, r2) {
  return 0.6 * (1 + r1 / r2)
}

let choice = 1067
print(biasVolts(choice, 1000), 'V')
`,
      },
      {
        say: `<p>In a real amplifier one of the two resistors is a small trimmer, so the idle current can be set by hand. Trimmers are the parts that fail: with age the moving contact loses touch, and the resistor is suddenly an open gap.</p>`,
        quiz: { q: 'In which place does a trimmer that fails open destroy the amplifier?', options: ['in place of r2: the bias rises without limit', 'in place of r1: the small transistor loses its base current, switches off, and the full voltage lands between the output bases', 'in both places the bias just drops to zero', 'it doesn\'t matter, the fuse saves the transistors'], answer: 1,
          why: 'With r1 open the multiplier stops conducting, so nothing holds the bases together and both output transistors turn on hard. With r2 open the sum becomes 0.6 V: a bit of crossover distortion and no harm. Good designers ask of every part: what happens when this one fails?',
          wrong: { 0: 'With r2 at infinity, r1 / r2 is 0, and 0.6 V remains.', 2: 'Follow the base current of the small transistor when r1 is missing.', 3: 'Transistors die in thousandths of a second. A fuse takes much longer: it saves the house, not the transistor.' } },
      },
      {
        say: `<p>When you set the idle current of a real transistor amplifier, you do it with the volume down, the trimmer at the end that gives the <b>lowest</b> bias, and a meter in millivolts across an emitter resistor. Then slowly up, wait ten minutes, and correct.</p>`,
        task: 'The meter reads 21 mV across a 0.22 ohm emitter resistor. The heat in one transistor at rest is that current times 40 V. Fill in <code>idle</code> (amps) and <code>heat</code> (watts).',
        code: `let idle = 0.021
let heat = 0
print(idle, 'A,', heat, 'W')
`,
        check: r => need(r, 'idle', 'heat') || (!near(r.vars.idle, 0.021 / 0.22) ? `idle is ${nice(r.vars.idle)}. 21 mV is a voltage; divide it by the resistor.` : near(r.vars.heat, 0.021 / 0.22 * 40) || `idle is right. heat is ${nice(r.vars.heat)}; it should be volts times amps, ${nice(0.021 / 0.22 * 40)}.`),
        hints: ['let idle = 0.021 / 0.22', 'let heat = idle * 40'],
        solution: `let idle = 0.021 / 0.22
let heat = idle * 40
print(idle, 'A,', heat, 'W')
`,
      },
    ],
    outro: '<p>95 milliamps, 4 watts: warm to the hand and no more. The output stage is ready. It needs somebody to drive it.</p>',
  },
  {
    id: 'ltp', title: 'the pair and the voltage stage', blurb: 'the two stages in front: one compares, one makes the volts', minutes: 16, bench: 'amp',
    steps: [
      {
        say: `<p>The output stage makes amps, no volts. So something in front has to turn 1 volt into 30. Almost every transistor amplifier of the last fifty years does it with the same three stages. It is an op-amp with muscles.</p>
<p><b>1</b> The input <b>pair</b> compares the signal with a share of the output, and turns the difference into a small current. <b>2</b> The <b>voltage stage</b> turns that current into the full swing. <b>3</b> The output stage copies the volts and adds the amps.</p>`,
        fig: WHOLE,
        quiz: { q: 'A technician finds the voltage stage dead. What do you expect at the speaker terminals?', options: ['music, only quieter', 'no music, and possibly a rail\'s worth of DC, because nobody steers the output any more', 'music without treble', 'a louder hum but normal music'], answer: 1,
          why: 'Everything is directly coupled, so one dead part can push the output to a rail and hold it there. 30 V of DC cooks a woofer coil in seconds. That is why good amplifiers have a relay that cuts the speaker when it sees DC, and why you measure DC at the output before you connect a speaker to anything repaired.',
          wrong: { 0: 'All the voltage gain sits there.', 2: 'The treble would be the least of it.', 3: 'No voltage stage, no music.' } },
      },
      {
        say: `<p>The pair is two equal transistors that share one current, the <b>tail</b>. Equal inputs: each takes half. If one base is a few millivolts higher, that side takes more and the other gets less. For a difference of <code>v</code> volts one side carries</p><p><code>tail / (1 + Math.exp(-v / 0.026))</code></p><p><code>Math.exp</code> is the exponential from maths: the junction's own curve.</p>`,
        task: 'Write <code>left(v, tail)</code> and <code>right(v, tail)</code>. Together they must always add up to the tail.',
        code: `function left(v, tail) {
  return tail / 2
}

function right(v, tail) {
  return tail / 2
}

print(left(0.01, 0.002) * 1000, right(0.01, 0.002) * 1000)
`,
        ...tabled('left', [[0, 0.002], [0.01, 0.002], [-0.01, 0.002], [0.1, 0.002]], (v, t) => t / (1 + Math.exp(-v / 0.026)), { more: r => { const no = ready(r, 'right'); if (no) return no; for (const v of [0, 0.02, -0.05]) { const s = call(r, 'left', v, 0.002) + call(r, 'right', v, 0.002); if (!near(s, 0.002, 1e-6)) return `left is right. But at ${v} V the two add up to ${nice(s)}, not to the tail of 0.002.`; } return true; } }),
        draw: r => { const x = Array.from({ length: 81 }, (_, i) => (i - 40) * 4); return { kind: 'plot', title: 'sharing 2 mA', xlabel: 'mV between the bases', ylabel: 'mA', series: [{ name: 'left', x, y: x.map(v => 1000 * call(r, 'left', v / 1000, 0.002)) }, { name: 'right', x, y: x.map(v => 1000 * call(r, 'right', v / 1000, 0.002)) }] }; },
        hints: ['left is the formula from the text.', 'right: return tail - left(v, tail)'],
        solution: `function left(v, tail) {
  return tail / (1 + Math.exp(-v / 0.026))
}

function right(v, tail) {
  return tail - left(v, tail)
}

print(left(0.01, 0.002) * 1000, right(0.01, 0.002) * 1000)
`,
      },
      {
        say: `<p>The pair is straight only for a few millivolts either way. By 100 mV it is used up: one side has it all. So it must only ever see tiny differences, and later the feedback makes sure of that.</p>
<p>Next the voltage stage. It is one transistor with a small capacitor, often 100 pF, from its output back to its input. The pair's current has to charge that capacitor. The result is a gain that falls evenly with frequency:</p><p><code>gm / (2 * Math.PI * f * c)</code>, where <code>gm</code> is how many amps the pair gives per volt. With a current mirror (which uses both sides) that is <code>tail / 0.052</code>.</p>`,
        task: 'Write <code>openGain(f, tail, c)</code>. How much gain is there at 20 kHz, and how much at 1 kHz?',
        code: `function openGain(f, tail, c) {
  let gm = tail / 0.052
  return gm
}

print('1 kHz:', openGain(1000, 0.002, 100e-12))
print('20 kHz:', openGain(20000, 0.002, 100e-12))
`,
        ...tabled('openGain', [[1000, 0.002, 1e-10], [20000, 0.002, 1e-10], [20000, 0.002, 2e-10]], (f, t, c) => t / 0.052 / (2 * PI * f * c)),
        draw: r => { const x = logs(10, 1e6, 40); return { kind: 'plot', title: 'gain without feedback', xlabel: 'frequency, each step is 10 times', ylabel: 'dB', xr: [1, 6], yr: [0, 140], series: [{ name: 'yours', x: x.map(Math.log10), y: x.map(f => min(120, S.dB(call(r, 'openGain', f, 0.002, 1e-10)))) }], marks: [{ x: Math.log10(20000), name: '20 kHz' }] }; },
        hints: ['100e-12 is 100 pF: 100 with twelve zeros behind the point.', 'return gm / (2 * Math.PI * f * c)'],
        solution: `function openGain(f, tail, c) {
  let gm = tail / 0.052
  return gm / (2 * Math.PI * f * c)
}

print('1 kHz:', openGain(1000, 0.002, 100e-12))
print('20 kHz:', openGain(20000, 0.002, 100e-12))
`,
      },
      {
        say: `<p>A gain of 60 thousand at 1 kHz, and it falls to 3 thousand at 20 kHz. We will spend it in the next lesson.</p>
<p>That capacitor sets one more limit. The most current the pair can give is its whole tail, so the output can only climb at <code>tail / c</code> volts per second. This is the <b>slew rate</b>. A sine needs its steepest climb where it crosses zero: <code>2 * Math.PI * f * top</code>.</p>`,
        task: 'Write <code>slew(tail, c)</code> and <code>needed(f, top)</code>, both in volts per <b>micro</b>second: divide the volts per second by a million.',
        code: `function slew(tail, c) {
  return 0
}

function needed(f, top) {
  return 0
}

print('can do:', slew(0.002, 100e-12), 'V/us')
print('100 W at 20 kHz:', needed(20000, 40), 'V/us')
`,
        ...tabled('slew', [[0.002, 1e-10], [0.0002, 1e-10], [0.002, 4.7e-10]], (t, c) => t / c / 1e6, { more: r => { const no = ready(r, 'needed'); if (no) return no; const g = call(r, 'needed', 20000, 40); return near(g, 2 * PI * 0.8) || `slew is right. needed(20000, 40) gave ${nice(g)}; it should be ${nice(2 * PI * 0.8)}.`; } }),
        hints: ['A million is 1e6.', 'return tail / c / 1e6, and return 2 * Math.PI * f * top / 1e6'],
        solution: `function slew(tail, c) {
  return tail / c / 1e6
}

function needed(f, top) {
  return 2 * Math.PI * f * top / 1e6
}

print('can do:', slew(0.002, 100e-12), 'V/us')
print('100 W at 20 kHz:', needed(20000, 40), 'V/us')
`,
      },
      {
        say: `<p>5 volts per microsecond for 100 watts at the very top of hearing, and music never has that much treble. 20 is comfortable. Advertised hundreds buy nothing you can hear.</p>`,
        quiz: { q: 'You want more slew rate. Someone proposes to simply use a smaller capacitor. What is the risk?', options: ['less bass', 'the gain now reaches 1 at a higher frequency, where the slow output transistors add delay: the amplifier may oscillate', 'more hum', 'none, smaller is always faster'], answer: 1,
          why: 'The capacitor is there to bring the gain down before the delays of the other stages turn the correction upside down. A better route: more tail current, with small resistors in the emitters of the pair so the gain stays the same. The last chapter does this calculation.',
          wrong: { 0: 'The bass has gain to spare.', 2: 'Hum comes from supply and wiring.', 3: 'Faster, yes. And possibly a radio transmitter that burns its own output stage.' } },
      },
    ],
    outro: '<p>Three stages, thousands of times too much gain. That is not a mistake.</p>',
  },
  {
    id: 'feedback', title: 'negative feedback', blurb: 'compare the output with the input, and correct', minutes: 16, bench: 'amp',
    steps: [
      {
        say: `<p>Riding a bicycle you don't calculate a perfect line. You look, notice you drift, and steer against it. An amplifier with <b>negative feedback</b> does the same: it takes a small share of its output, subtracts it from the input, and amplifies only the difference.</p>
<p>Call the raw gain <code>a</code> and the share that comes back <code>b</code>. The gain that is left is <code>a / (1 + a * b)</code>. When <code>a</code> is huge, that is nearly <code>1 / b</code>: two resistors decide the gain, not the transistors.</p>`,
        fig: WHOLE,
        task: 'Write <code>closedGain(a, b)</code>. The transistors in the second case have only half the raw gain of the first. How much does the result change?',
        code: `function closedGain(a, b) {
  return a
}

print(closedGain(60000, 0.05))
print(closedGain(30000, 0.05))
`,
        ...tabled('closedGain', [[60000, 0.05], [30000, 0.05], [100, 0.05], [60000, 1]], (a, b) => a / (1 + a * b), { tol: 1e-4 }),
        hints: ['Straight from the text.', 'return a / (1 + a * b)'],
        solution: `function closedGain(a, b) {
  return a / (1 + a * b)
}

print(closedGain(60000, 0.05))
print(closedGain(30000, 0.05))
`,
      },
      {
        say: `<p>Half the raw gain, and the result changes by three hundredths of a percent. The same thing happens to every fault <b>inside</b> the loop: distortion, the hum of the rails, the resistance of the output. They shrink by <code>1 + a * b</code>. The product <code>a * b</code> is called the <b>loop gain</b>: what you have left to correct with.</p>`,
        task: 'The output stage alone has 0.5% distortion. Write <code>left(percent, a, b)</code>, what remains with feedback. The table uses the raw gain at 1 kHz and at 20 kHz from the last lesson.',
        code: `function left(percent, a, b) {
  return percent / a
}

print('1 kHz:', left(0.5, 61000, 0.05), '%')
print('20 kHz:', left(0.5, 3060, 0.05), '%')
`,
        ...tabled('left', [[0.5, 61000, 0.05], [0.5, 3060, 0.05], [5, 100, 0.05]], (p, a, b) => p / (1 + a * b)),
        hints: ['Divide by 1 + a * b.', 'return percent / (1 + a * b)'],
        solution: `function left(percent, a, b) {
  return percent / (1 + a * b)
}

print('1 kHz:', left(0.5, 61000, 0.05), '%')
print('20 kHz:', left(0.5, 3060, 0.05), '%')
`,
      },
      {
        bench: 'dial',
        say: `<p>Here is the worst output stage we have, no bias at all, inside a loop. Raise the loop gain and see the notch being filled in. The amplifier does it by jumping very quickly through the dead zone: watch what the drive has to do.</p>
<p>(This model reacts instantly. A real one can't jump that fast at 20 kHz, so bias is still needed.)</p>`,
        knobs: [{ name: 'loop gain', min: 0, max: 60, step: 2, value: 0, unit: 'dB' }], model: s => { const g = 20 * (10 ** (s['loop gain'] / 20)); return S.outputStage({ bias: 0, amp: 3, gain: s['loop gain'] ? g : 0 }); },
        read: s => [['distortion', nice(+s.thd.toFixed(3)) + ' %']],
        pics: s => { const need = s.out.map(o => o + (o > 1e-3 ? 0.6 : o < -1e-3 ? -0.6 : 0)); return [waves('speaker, and the drive it needs', [deg('speaker', s.out), deg('drive', need, { dash: true })], { h: 170, yr: [-4.5, 4.5] }), bars(s.harm)]; }, hear: s => [['it', s.out]],
        quiz: { q: 'Which fault can no amount of feedback repair?', options: ['the bend of the voltage stage', 'clipping: the output is at the rail and can\'t go further, however hard the loop shouts', 'ripple on the rails', 'a gain that varies from transistor to transistor'], answer: 1,
          why: 'Feedback can only command what the output stage is able to do. At the rail, at the slew limit and at the current limit the loop is open, and the amplifier is on its own. High feedback even makes the corner sharper: perfect until the last volt, then abrupt.',
          wrong: { 0: 'It is inside the loop, so it shrinks by 1 + a * b.', 2: 'Also inside the loop. That is why simple supplies are good enough for good amplifiers.', 3: 'That was the first thing you calculated.' } },
      },
      {
        say: `<p>The share that comes back is a divider, like the ones in circuit: a resistor <code>top</code> from the output to the comparing input, and <code>bottom</code> from there to ground.</p>
<p>Somebody built this one for a gain of 20 and measured 1.05.</p>`,
        task: 'Find the mistake in <code>share</code> and repair it.',
        code: `function share(top, bottom) {
  return top / (top + bottom)
}

function gain(top, bottom) {
  return 1 / share(top, bottom)
}

print('19k and 1k:', gain(19000, 1000))
`,
        ...tabled('gain', [[19000, 1000], [22000, 1000], [0, 1000]], (t, b) => (t + b) / b, { hint: () => 'Which resistor does the comparing input sit across?' }),
        hints: ['A divider gives the share of the resistor you measure across. That is the one to ground.', 'return bottom / (top + bottom)'],
        solution: `function share(top, bottom) {
  return bottom / (top + bottom)
}

function gain(top, bottom) {
  return 1 / share(top, bottom)
}

print('19k and 1k:', gain(19000, 1000))
`,
      },
      {
        say: `<p>Feedback has a bad name in some hi-fi circles. There is a true core. A <b>small</b> amount around a bent amplifier lowers the second harmonic but makes new, higher ones: the output's distortion goes around and gets distorted again. With 10 or 15 dB you can end up with a lower number and a less pleasant spectrum. With 40 dB and more everything is pushed far down, the new products too.</p>`,
        quiz: { q: 'What is a fair conclusion?', options: ['no feedback is always best', 'use none and live with gentle low harmonics, or use plenty and make it fast and stable; the half measure needs care', 'more feedback always sounds better, whatever the design', 'feedback arrives too late to correct music'], answer: 1,
          why: 'Both ways give excellent amplifiers. The delay around the loop is well under a microsecond, against 50 microseconds for one whole cycle at 20 kHz, so "too late" isn\'t the trouble. Stability is, and that has its own lesson.',
          wrong: { 0: 'Without it you also lose the low output resistance and the hum rejection. That is a taste with a price.', 2: 'Too much for a slow amplifier makes it ring or oscillate.', 3: 'Compare the times: the loop is hundreds of times faster than the fastest thing you can hear.' } },
      },
    ],
    outro: '<p>Feedback is the most powerful idea in this module, and the most argued about. Keep the formula at hand when you read a forum.</p>',
  },
  {
    id: 'devices', title: 'output devices and their limits', blurb: 'the safe area, and why a real speaker is harder than a resistor', minutes: 15, bench: 'amp',
    steps: [
      {
        say: `<p>Four families do the heavy work. The numbers come from the makers' data sheets for typical members: a bipolar pair made for audio (MJL3281A and its PNP partner), a switching MOSFET (IRFP240), and a complete amplifier in one chip (LM3886).</p>
<p><b>Lateral</b> MOSFETs, a type made for audio, are not in the table: they need little drive, and above a fairly low current they conduct <b>less</b> when hot, so they protect themselves. They cost more and lose a few more volts.</p>`,
        fig: { kind: 'table', title: 'what the data sheets promise', columns: ['', 'bipolar', 'switching MOSFET', 'chip'], rows: [['most volts', '260', '200', '84 in total'], ['heat, case kept at 25 C', '200 W', '150 W', '125 W'], ['junction to case', '0.63 C/W', '0.83 C/W', '1 C/W'], ['steered by', 'about 0.6 V and base current', '2 to 4 V, no steady current', 'a line level'], ['hot means', 'more current', 'more current at audio levels', 'it shuts itself down']] },
        quiz: { q: 'The bipolar transistor is rated 200 W. Can you build a 200 W class AB amplifier with it and its partner?', options: ['yes, 200 W is what it says', 'yes, even 400 W: there are two', 'no: the 200 W are heat with the case held at 25 degrees, and a real case gets hot and a real speaker is worse than a resistor', 'no, transistors can\'t do more than 50 W'], answer: 2,
          why: 'The rating is the heat it survives under ideal cooling, not music power. The next steps turn it into honest numbers. In practice one good pair is used for something like 60 to 100 W into 8 ohms.',
          wrong: { 0: 'Which watts? Heat in the transistor, not power in the speaker.', 1: 'Two of them share the work, but neither of them gets a case of 25 degrees.', 3: 'Many a 100 W amplifier runs on one pair.' } },
      },
      {
        say: `<p>First the temperature. The junction may reach 150 degrees. Between junction and case there are 0.625 degrees per watt. With the case at 25 there is room for 125 degrees: 200 W. With the case at 70, much less.</p>`,
        task: 'Write <code>allowed(caseTemp)</code>: the watts one transistor may turn into heat.',
        code: `function allowed(caseTemp) {
  return 200
}

print('case at 25:', allowed(25), 'W')
print('case at 70:', allowed(70), 'W')
`,
        ...tabled('allowed', [25, 70, 100, 150], t => (150 - t) / 0.625, { tol: 0.001 }),
        hints: ['How many degrees are left up to 150?', 'return (150 - caseTemp) / 0.625'],
        solution: `function allowed(caseTemp) {
  return (150 - caseTemp) / 0.625
}

print('case at 25:', allowed(25), 'W')
print('case at 70:', allowed(70), 'W')
`,
      },
      {
        say: `<p>Then the voltage. At high volts a bipolar transistor doesn't warm evenly: the current crowds into one hot spot. This is <b>second breakdown</b>, and it kills at powers that look safe. The data sheet draws the border as the <b>safe operating area</b>. For our transistor: 4 A is allowed at 50 V, but only 1 A at 100 V.</p>
<p>So three rules: never above 15 A; volts times amps at most 200 W; and above 50 V at most <code>4 * (50 / v) ** 2</code> amps.</p>`,
        task: 'Write <code>inside(v, i)</code>: true when all three rules hold (case at 25 degrees).',
        code: `function inside(v, i) {
  if (i > 15) return false
  if (v * i > 200) return false
  return true
}

print('100 V, 1.9 A:', inside(100, 1.9))
`,
        ...tabled('inside', [[10, 12], [10, 16], [40, 5], [45, 5], [70, 2.5], [100, 1.9], [100, 0.9]], (v, i) => safe(v, i)),
        draw: () => { const v = logs(4, 200, 50); return { kind: 'plot', title: 'the safe area of one transistor', xlabel: 'V across it', ylabel: 'A', series: [{ name: 'by heat alone', dash: true, x: v, y: v.map(x => min(15, 200 / x)) }, { name: 'the real border', x: v, y: v.map(x => min(15, 200 / x, x > 50 ? 4 * (50 / x) ** 2 : 99)) }] }; },
        hints: ['One more rule before the last line, for v above 50.', 'if (v > 50 && i > 4 * (50 / v) ** 2) return false'],
        solution: `function inside(v, i) {
  if (i > 15) return false
  if (v * i > 200) return false
  if (v > 50 && i > 4 * (50 / v) ** 2) return false
  return true
}

print('100 V, 1.9 A:', inside(100, 1.9))
`,
      },
      {
        bench: 'dial',
        say: `<p>Now a real speaker. Its coil and its moving cone store energy, so the current doesn't run in step with the volts: there is a <b>phase angle</b>. At the worst moment the output is near zero volts, so the transistor has the full rail across it, and yet a big current flows.</p>
<p>In the picture, the resistor's load line opens up into a loop that reaches towards the border. The case is at 70 degrees, rails 42 V, output 36 V at the top. With more transistors side by side each carries a share.</p>`,
        task: 'The load is 4 ohms with a phase angle of 45 degrees, not unusual in the bass. Use the fewest transistors per side that stay inside.',
        knobs: [{ name: 'ohms', min: 3, max: 8, step: 1, value: 8 }, { name: 'phase', min: 0, max: 60, step: 5, value: 0, unit: 'degrees' }, { name: 'per side', min: 1, max: 5, step: 1, value: 1 }],
        model: v => { const n = v['per side'], a = S.sine(1).map((s, k) => [42 - 36 * s, 36 / v.ohms * Math.sin(2 * PI * k / 256 + v.phase * PI / 180) / n]).filter(([, i]) => i > 0); return { a, ok: a.every(([x, i]) => safe(x, i, 70)), worst: max(...a.map(([x, i]) => x * i)) }; },
        read: s => [['worst moment, each', s.worst.toFixed(0) + ' W', !s.ok], ['', s.ok ? 'inside' : 'outside: it would fail', !s.ok]],
        pics: s => { const v = logs(4, 90, 50); return [{ kind: 'plot', title: 'one transistor over a cycle, case at 70 C', xlabel: 'V across it', ylabel: 'A', yr: [0, 12], xr: [0, 90], series: [{ name: 'border', x: v, y: v.map(x => min(12, 128 / x, x > 50 ? 2.56 * (50 / x) ** 2 : 99)) }, { name: 'the signal', as: 'dots', x: s.a.map(p => p[0]), y: s.a.map(p => p[1]) }] }]; },
        check: s => (s.v.ohms !== 4 || s.v.phase !== 45 ? 'Set 4 ohms and 45 degrees first.' : !s.ok ? 'Part of the loop is outside the border.' : s.v['per side'] <= 3 || 'Safe, and one more than needed.'),
        hints: ['Set the load, then add transistors until the loop fits.', 'Three per side.'], solution: { ohms: 4, phase: 45, 'per side': 3 },
      },
      {
        say: `<p>So a <q>4 ohm speaker</q> with a phase angle asks for three times the silicon of a 4 ohm resistor. Cheap amplifiers handle this with a protection circuit that cuts the current when it gets dangerous. Fine in an accident. If it steps in during normal music, you hear clicks or a sudden hardness in loud bass.</p>`,
        quiz: { q: 'Two amplifiers measure the same into an 8 ohm resistor. On a pair of big old loudspeakers one sounds strained at half volume. What would you check first?', options: ['the color of the capacitors', 'the impedance and phase curve of the speakers against the current the amplifier can give', 'the direction of the speaker cable', 'the sampling rate of the player'], answer: 1,
          why: 'A test resistor never asks the hard question. A speaker that dips to 3 ohms with a large phase angle does. Here two amplifiers really differ, for a reason you can measure.',
          wrong: { 0: 'Capacitors matter in a supply. Their color doesn\'t.', 2: 'Audio is alternating current. It uses the cable in both directions.', 3: 'That would be the same with both amplifiers.' } },
      },
    ],
    outro: '<p>You can read a safe area plot now, and you know why heavy amplifiers have rows of transistors.</p>',
  },
  {
    id: 'heat', title: 'heatsinks and power supplies', blurb: 'the heaviest parts, calculated', minutes: 17, bench: 'amp',
    steps: [
      {
        say: `<p>Heat flows through resistances like current does. Watts take the place of amps, degrees the place of volts, and each part of the way has its <b>degrees per watt</b>: from the junction to the case, through the insulating pad, from the heatsink to the air. In a row they add up.</p>`,
        task: 'Write <code>hot(watts, jc, pad, sink, air)</code>: the junction temperature. <code>air</code> is the temperature inside the cabinet, not in the garden.',
        code: `function hot(watts, jc, pad, sink, air) {
  return watts * sink
}

print(hot(30, 0.625, 0.4, 1.5, 35), 'degrees')
`,
        ...tabled('hot', [[30, 0.625, 0.4, 1.5, 35], [30, 0.625, 0.4, 4, 35], [0, 1, 0.2, 2, 25]], (w, a, b, c, t) => t + w * (a + b + c), { tol: 0.002 }),
        hints: ['Add up the three resistances, times the watts, plus the air.', 'return air + watts * (jc + pad + sink)'],
        solution: `function hot(watts, jc, pad, sink, air) {
  return air + watts * (jc + pad + sink)
}

print(hot(30, 0.625, 0.4, 1.5, 35), 'degrees')
`,
      },
      {
        say: `<p>111 degrees: hot, and allowed. The second heatsink is a small one with 4 degrees per watt, and there the junction would be at 186. It would not last the evening.</p>
<p>When you design, you ask the question backwards: which heatsink do I need?</p>`,
        task: 'Write <code>sinkFor(watts, jc, pad, limit, air)</code>: the most degrees per watt the heatsink may have so the junction stays at <code>limit</code>. Smaller numbers mean bigger heatsinks.',
        code: `function sinkFor(watts, jc, pad, limit, air) {
  let room = limit - air
  return room / watts
}

print('chip amp, 40 W:', sinkFor(40, 1, 0.2, 125, 35), 'C/W')
`,
        ...tabled('sinkFor', [[40, 1, 0.2, 125, 35], [30, 0.625, 0.4, 120, 35], [20, 1, 0.2, 125, 40]], (w, a, b, l, t) => (l - t) / w - a - b),
        hints: ['room / watts is the whole path. Part of it is already used up inside.', 'return room / watts - jc - pad'],
        solution: `function sinkFor(watts, jc, pad, limit, air) {
  let room = limit - air
  return room / watts - jc - pad
}

print('chip amp, 40 W:', sinkFor(40, 1, 0.2, 125, 35), 'C/W')
`,
      },
      {
        say: `<p>Now the supply. A transformer turns the mains into a low alternating voltage. Its label gives <b>rms</b> volts; a rectifier (four diodes) flips the lower halves up, and big capacitors charge to the <b>top</b>, 1.414 times higher, less about 1 V for the diodes.</p>
<p>Between two tops the capacitor alone feeds the amplifier and sinks a little: the <b>ripple</b>. In Europe the tops come 100 times a second, so roughly <code>amps / (100 * farads)</code> volts. (With 60 Hz mains, 120 times.) It is an upper estimate, since the capacitor is refilled before the time is quite up.</p>`,
        task: 'Write <code>rail(vac)</code> and <code>ripple(amps, farads)</code>.',
        code: `function rail(vac) {
  return vac
}

function ripple(amps, farads) {
  return 0
}

print('28 V transformer:', rail(28), 'V')
print('3 A, 10000 uF:', ripple(3, 0.01), 'V')
`,
        ...tabled('rail', [28, 18, 40], v => v * Math.SQRT2 - 1, { tol: 0.004, more: r => { const no = ready(r, 'ripple'); if (no) return no; const g = call(r, 'ripple', 3, 0.0047); return near(g, 3 / 0.47) || `rail is right. ripple(3, 0.0047) gave ${nice(g)}; it should be ${nice(3 / 0.47)}.`; } }),
        draw: () => { const s = S.supply({ vac: 28, farads: 0.01, amps: 3, ohms: 0.3 }), x = s.wave.map((_, i) => i / 50); return { kind: 'plot', title: 'the simulator: 28 V, 10000 uF, 3 A', xlabel: 'milliseconds', ylabel: 'V, A', series: [{ name: 'rail', x, y: s.wave }, { name: 'current from the transformer', x, y: s.current }] }; },
        hints: ['Math.sqrt(2) * vac - 1', 'return amps / (100 * farads)'],
        solution: `function rail(vac) {
  return Math.sqrt(2) * vac - 1
}

function ripple(amps, farads) {
  return amps / (100 * farads)
}

print('28 V transformer:', rail(28), 'V')
print('3 A, 10000 uF:', ripple(3, 0.01), 'V')
`,
      },
      {
        bench: 'dial',
        say: `<p>Look at the current in that drawing: the transformer delivers it in short, violent bursts, 15 A for an average of 3. Those bursts are why supply wiring makes noise, and why the ground of the capacitors is laid out with care.</p>
<p>A real transformer also has resistance, so the rail <b>sags</b> as you draw more. Here is a 28 V transformer under a load of your choice.</p>`,
        task: 'At 3 A the lowest point of the rail should still be above 33 V. Find a capacitor that does it, but stay at or under 15 thousand microfarads: bigger ones cost money and make the bursts sharper.',
        knobs: [{ name: 'capacitor', min: 1000, max: 22000, step: 500, value: 2000, unit: 'uF' }, { name: 'load', min: 0.1, max: 5, step: 0.1, value: 3, unit: 'A' }], model: v => S.supply({ vac: 28, farads: v.capacitor * 1e-6, amps: v.load, ohms: 0.3 }),
        read: s => [['average', s.dc.toFixed(1) + ' V'], ['lowest', s.low.toFixed(1) + ' V', s.low < 33], ['ripple', s.ripple.toFixed(1) + ' V'], ['bursts of', s.peakCurrent.toFixed(0) + ' A']],
        pics: s => [{ kind: 'plot', title: 'the rail over two cycles of the mains', xlabel: 'milliseconds', ylabel: 'V', yr: [0, 42], series: [{ name: 'rail', x: s.wave.map((_, i) => i / 50), y: s.wave }] }],
        check: s => (s.v.load < 3 ? 'Test it at 3 A.' : s.low <= 33 ? `The lowest point is ${s.low.toFixed(1)} V. The music clips there first.` : s.v.capacitor <= 15000 || 'That works, but it is more than allowed here.'),
        hints: ['Ten thousand is a common size.', 'Try 12000.'], solution: { capacitor: 12000, load: 3 },
      },
      {
        say: `<p class="amps-danger"><b>This part is not simulated in real life.</b> Behind the transformer you have 40 volts. In front of it you have the mains, and that kills. The fuse holder, the switch and the primary wires carry it with the lid off, some of them also when the switch is off. Big capacitors keep their charge after unplugging and can weld a screwdriver. High-power transistor amplifiers have rails of 80 V and more, across which a shock is dangerous too.</p>
<p>So: unplug it, don't just switch it off. Discharge the capacitors through a resistor and <b>measure</b> that they are empty. For a first build choose a kit that runs from a finished, closed low-voltage adapter: the mains then stays inside somebody else's certified box.</p>
<p>A <b>dim-bulb tester</b>, an old filament lamp in series with the amplifier, limits the current at the first switch-on: a bright lamp means a short, and nothing burns. It limits current. It doesn't protect <b>you</b>. An <b>isolation transformer</b> cuts the path to earth but not the path between the two wires, so it isn't a permission to touch things.</p>`,
        quiz: { q: 'You have repaired an amplifier and switch it on for the first time. What is the best order?', options: ['speakers on, full volume: then you hear at once whether it works', 'lamp in series, no speaker, look at the lamp, measure DC at the output, then a cheap test speaker at low volume', 'measure nothing, the fuse will tell', 'hold the heatsink to feel whether it warms up'], answer: 1,
          why: 'If something is still wrong the lamp takes the energy, not the new transistors. A few millivolts of DC at the output are fine, volts are not. And mains-powered work like this is done with someone experienced next to you until you are that person.',
          wrong: { 0: 'If the output is stuck at a rail, the speaker burns first.', 2: 'A fuse blows after the transistors have died.', 3: 'Never touch anything in a live amplifier. Look and measure with clips put on beforehand.' } },
      },
    ],
    outro: '<p>That was a complete transistor amplifier, from input pair to mains plug. Next we go back a century, to the glowing ones.</p>',
  },
];
