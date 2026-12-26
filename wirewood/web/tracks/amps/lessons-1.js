// amps, chapter 1: what an amplifier does. Six lessons from nothing: watts, gain, load lines, clipping, the classes.
import * as S from './sim.js';
import { tabled, need, ready, call, near, nice, trace, t256, logs, bars } from './run.js';
import { schem } from './schem.js';

const { PI, sqrt, log10, max, min, abs } = Math;
const deg = (w, name, extra) => trace(name, w, extra);
const wavePlot = (title, series, more = {}) => ({ kind: 'plot', title, xlabel: 'degrees of one cycle', ylabel: 'V', xr: [0, 360], series, ...more });

// ---- lesson 3: a MOSFET, 40 V and 20 ohm
const SUP = 40, RL = 20, vds = Array.from({ length: 81 }, (_, i) => i / 2);
const drainAt = g => S.solve(v => (SUP - v) / RL - S.fet(v, g), 0, SUP);
const fetCurves = (more = []) => ({ kind: 'plot', xlabel: 'volts across the device', ylabel: 'A', xr: [0, 40], yr: [0, 2.6],
  series: [...[4, 4.25, 4.5, 4.75, 5].map(g => ({ name: g + ' V', x: vds, y: vds.map(v => S.fet(v, g)) })), ...more] });
const LINE = { name: 'load line', x: [0, 40], y: [2, 0], color: 'var(--text)' };
const dot = (v, i, name) => ({ name, as: 'dots', x: [v], y: [i], color: 'var(--signal)' });

// ---- lesson 5 and 6
const heatB = (vp, vs, r) => 2 * vs * vp / (PI * r) - vp * vp / (2 * r);
const railG = v => (abs(v) < 18 ? 20 : 40), railH = v => max(20, abs(v) + 4);
const heatWith = (rail, vp) => { const w = S.sine(vp); return S.mean(w.map(v => (rail(v) - abs(v)) * abs(v) / 8)); };

export const one = [
  {
    id: 'watts', chapter: 'what an amplifier does', chapterNote: 'from a line output to a moving cone: power, gain, the load line, clipping, and what the letters A to H mean',
    title: 'volts, amps and watts', blurb: 'why a line output can\'t move a loudspeaker, and what the number on the box means', minutes: 14, bench: 'amp',
    steps: [
      {
        say: `<p>Plug headphones into the line output of a synth and you may just hear something. Wire a loudspeaker to it and you hear almost nothing. The voltage is there. What is missing is <b>current</b>.</p>
<p>A line output gives a volt or two, but it can only push a few thousandths of an ampere. A loudspeaker is a coil of copper of about 8 ohms. By Ohm's law, 2 volts across 8 ohms asks for a quarter of an ampere: a hundred times more than the line output has.</p>
<p>A <b>power amplifier</b> takes a weak signal and makes a strong copy of it. It doesn't add strength to the signal itself. It has a store of energy, the <b>power supply</b>, and the small signal only decides how much of that store reaches the speaker at each moment, like a hand on a tap.</p>`,
        fig: schem({ title: 'the signal steers, the supply does the work', w: 23, h: 9, parts: [
          ['box', 9, 3, 4, 3, 'amplifier'], ['src', 3, 4.5, 'synth'], ['w', 3, 3.5, 3, 3, 6, 3, 6, 4, 9, 4], ['w', 3, 5.5, 3, 7], ['gnd', 3, 7],
          ['box', 9, 0.4, 4, 1.4, 'supply', '!'], ['w', 11, 1.8, 11, 3, '!'], ['w', 13, 4.5, 18, 4.5, 18, 5, '!'], ['spk', 18, 6, '8 ohm', '!'], ['w', 18, 7, 18, 7.2], ['gnd', 18, 7.2], ['t', 4.2, 2.5, 'milliamps'], ['t', 13.6, 3.9, 'amps', '!']] }),
        quiz: { q: 'Where does the energy that moves the cone come from?', options: ['from the synth: the amplifier makes its signal stronger', 'from the power supply: the signal only steers it', 'from the loudspeaker\'s magnet', 'half from the synth, half from the supply'], answer: 1,
          why: 'The signal may carry a few microwatts. Every watt in the speaker, and every watt of heat in the amplifier, came through the mains plug. So the supply is part of the sound path, and we will treat it that way.',
          wrong: { 0: 'That would be energy from nowhere. The synth\'s signal is a pattern, and it is copied with other energy.', 2: 'The magnet gives the coil something to push against, but it gives no energy away.', 3: 'The synth\'s share is about a millionth: a 10 kilohm input at 1 volt takes a tenth of a milliwatt.' } },
      },
      {
        say: `<p><b>Power</b> is how much energy goes over each second. It is volts times amps, and its unit is the <b>watt</b> (W).</p>
<p>For a speaker you usually know the volts and the ohms. The amps are <code>volts / ohms</code>, so the power is <code>volts * volts / ohms</code>. The volts count twice: once for the push, once for the current that the push makes.</p>`,
        task: 'Write <code>watts(volts, ohms)</code>. Look at the table: what happens to the power when the volts double? And when the ohms halve?',
        code: `// volts across the speaker, ohms of the speaker
function watts(volts, ohms) {
  return volts / ohms
}

print('20 V into 8 ohms:', watts(20, 8), 'W')
print('20 V into 4 ohms:', watts(20, 4), 'W')
`,
        ...tabled('watts', [[2.83, 8], [20, 8], [20, 4], [40, 8]], (v, r) => v * v / r, { hint: ([v, r], got) => near(got, v / r) ? 'That is the current in amps. Power is that current times the volts.' : '' }),
        hints: ['Now it returns the current. The power is the current times the volts.', 'return volts * volts / ohms'],
        solution: `function watts(volts, ohms) {
  return volts * volts / ohms
}

print('20 V into 8 ohms:', watts(20, 8), 'W')
print('20 V into 4 ohms:', watts(20, 4), 'W')
`,
      },
      {
        say: `<p>2.83 volts into 8 ohms was exactly 1 watt. Remember that number: speakers are measured with it.</p>
<p>But music isn't one voltage. It swings above and below zero. What is <q>the</q> voltage of a wave? For power there is one honest answer: the steady voltage that would heat the speaker just as much. It is called <b>rms</b>, root mean square, and the name is the recipe read backwards: <b>square</b> each sample, take the <b>mean</b> (the average) of those squares, then the square <b>root</b>.</p>`,
        task: 'This <code>rms</code> takes the plain average size of the samples. On a square wave that is right, on a sine it is too low. Repair it so it follows the recipe.',
        code: `function rms(wave) {
  let sum = 0
  for (let i = 0; i < wave.length; i++) {
    sum = sum + Math.abs(wave[i])
  }
  return sum / wave.length
}

let sineWave = sine(10)       // 10 V at its top
print('sine, 10 V at the top:', rms(sineWave), 'V')
`,
        draw: () => { const w = S.sine(10), p = w.map(v => v * v / 8); return { kind: 'plot', title: 'a 10 V sine in 8 ohms: the volts, and the watts', xlabel: 'degrees of one cycle', xr: [0, 360], marks: [{ y: 6.25, name: 'average 6.25 W' }], series: [deg(w, 'volts'), deg(p, 'watts')] }; },
        check(r) {
          const no = ready(r, 'rms'); if (no) return no;
          const a = call(r, 'rms', S.sine(10)), b = call(r, 'rms', [3, -3, 3, -3]), c = call(r, 'rms', [0, 0, 0, 4]);
          if (near(a, 50)) return 'You have the mean of the squares: 50. One thing left, the root.';
          if (!near(a, 7.0711)) return `For a sine with 10 V at its top your rms says ${nice(a)}; it should be 7.071.`;
          if (!near(b, 3)) return `For samples that jump between 3 and -3 it should say 3, not ${nice(b)}.`;
          return near(c, 2) || `For [0, 0, 0, 4]: squares 0, 0, 0, 16, mean 4, root 2. Yours says ${nice(c)}.`;
        },
        hints: ['Square each sample where Math.abs stands now: wave[i] * wave[i].', 'At the end: return Math.sqrt(sum / wave.length)'],
        solution: `function rms(wave) {
  let sum = 0
  for (let i = 0; i < wave.length; i++) {
    sum = sum + wave[i] * wave[i]
  }
  return Math.sqrt(sum / wave.length)
}

let sineWave = sine(10)       // 10 V at its top
print('sine, 10 V at the top:', rms(sineWave), 'V')
`,
      },
      {
        say: `<p>For a sine, the top is <code>Math.sqrt(2)</code> times the rms value: 1.414. An amplifier has to reach the <b>top</b>, not the average. So a specification of 50 watts tells you what the supply must be able to do.</p>
<p>Turn the power formula around. If <code>watts = volts * volts / ohms</code>, then the rms volts are <code>Math.sqrt(watts * ohms)</code>. Times 1.414 gives the top. The top current is the top voltage divided by the ohms.</p>`,
        task: 'Write <code>topVolts(watts, ohms)</code> and <code>topAmps(watts, ohms)</code>, for a sine.',
        code: `function topVolts(watts, ohms) {
  return 0
}

function topAmps(watts, ohms) {
  return 0
}

print('50 W, 8 ohms:', topVolts(50, 8), topAmps(50, 8))
print('50 W, 4 ohms:', topVolts(50, 4), topAmps(50, 4))
`,
        ...tabled('topVolts', [[1, 8], [50, 8], [50, 4], [100, 8]], (p, r) => sqrt(2 * p * r), { hint: ([p, r], got) => near(got, sqrt(p * r)) ? 'That is the rms voltage. The top is 1.414 times higher.' : '',
          more(r) { const no = ready(r, 'topAmps'); if (no) return no; for (const [p, o] of [[50, 8], [50, 4]]) { const g = call(r, 'topAmps', p, o); if (!near(g, sqrt(2 * p / o))) return `topVolts is right. topAmps(${p}, ${o}) gave ${nice(g)}; it should be ${nice(sqrt(2 * p / o))}: the top volts divided by the ohms.`; } return true; } }),
        hints: ['Rms volts first: Math.sqrt(watts * ohms). Then times Math.sqrt(2).', 'topAmps can call topVolts: return topVolts(watts, ohms) / ohms'],
        solution: `function topVolts(watts, ohms) {
  return Math.sqrt(2) * Math.sqrt(watts * ohms)
}

function topAmps(watts, ohms) {
  return topVolts(watts, ohms) / ohms
}

print('50 W, 8 ohms:', topVolts(50, 8), topAmps(50, 8))
print('50 W, 4 ohms:', topVolts(50, 4), topAmps(50, 4))
`,
      },
      {
        say: `<p>50 watts into 8 ohms: 28.3 volts and 3.5 amps at the top. Into 4 ohms the same power needs fewer volts and more amps. An amplifier can run out of either one.</p>
<p>Boxes like big numbers. Watch for <q>peak power</q> (volts at the top times amps at the top: for a sine exactly twice the honest figure) and for watts <q>at 10% distortion</q>, which means the tops are already cut off.</p>`,
        quiz: { q: 'An amplifier is rated 60 W into 8 ohms and 80 W into 4 ohms. An ideal one would double to 120 W. What held it back?', options: ['it ran out of voltage: 4 ohms needs more volts', 'it ran out of current, or its supply sagged under the load', 'nothing: 4 ohm speakers are simply quieter', 'its input signal was too small'], answer: 1,
          why: 'For the same volts, 4 ohms draws twice the current. The supply voltage drops as more is drawn, the output devices have limits, and protection circuits step in. How close to doubling an amplifier comes is a hint about how solid its supply is.',
          wrong: { 0: 'The other way round: 80 W into 4 ohms needs 25 V at the top, and 60 W into 8 ohms needs 31 V. It had volts to spare.', 2: 'The speaker doesn\'t change what the amplifier can give. At equal volts a 4 ohm load takes more power.', 3: 'You can turn the input up in both tests. The rating is where the output gives in.' } },
      },
    ],
    outro: '<p>You can now read the first line of any amplifier\'s specification and turn it into volts and amps. Next: how many watts do you need?</p>',
  },
  {
    id: 'gain', title: 'gain, and how loud', blurb: 'decibels between volts and watts, and the few watts you really use', minutes: 14, bench: 'amp',
    steps: [
      {
        say: `<p>A player gives 2 volts. Your amplifier should give 20 volts. It multiplies by 10, and that number is its <b>voltage gain</b>.</p>
<p>Gain is mostly written in <b>decibels</b>, which you know from spectra. For volts: <code>20 * Math.log10(out / in)</code>. Times 10 is 20 dB, times 2 is about 6 dB, times 1 is 0 dB. A lot of power amplifiers sit near 26 dB, which is times 20.</p>`,
        task: 'Write <code>gainDb(out, input)</code>.',
        code: `function gainDb(out, input) {
  return out / input
}

print('2 V in, 20 V out:', gainDb(20, 2), 'dB')
print('1 V in, 20 V out:', gainDb(20, 1), 'dB')
`,
        ...tabled('gainDb', [[20, 2], [20, 1], [28.3, 0.775], [1, 1], [0.5, 1]], (a, b) => 20 * log10(a / b), { hint: (a, got, w) => near(got, w / 2) ? '10 times the logarithm is for watts. For volts it is 20.' : '' }),
        hints: ['Math.log10(100) is 2.', 'return 20 * Math.log10(out / input)'],
        solution: `function gainDb(out, input) {
  return 20 * Math.log10(out / input)
}

print('2 V in, 20 V out:', gainDb(20, 2), 'dB')
print('1 V in, 20 V out:', gainDb(20, 1), 'dB')
`,
      },
      {
        say: `<p>For <b>watts</b> the formula has a 10 in front: <code>10 * Math.log10(p2 / p1)</code>. It isn't a different kind of decibel. Watts go with the square of the volts, and a square doubles a logarithm.</p>
<p>What do you hear? 1 dB is about the smallest step you notice in music. 3 dB is clear but modest. For most people <q>twice as loud</q> takes around 10 dB.</p>`,
        task: 'Write <code>moreDb(p1, p2)</code>: how many dB louder p2 watts are than p1 watts. Then look at what going from 50 to 100 watts buys you.',
        code: `function moreDb(p1, p2) {
  return 0
}

print('from 50 to 60 W:', moreDb(50, 60), 'dB')
print('from 50 to 100 W:', moreDb(50, 100), 'dB')
print('from 50 to 500 W:', moreDb(50, 500), 'dB')
`,
        ...tabled('moreDb', [[50, 60], [50, 100], [50, 500], [100, 1]], (a, b) => 10 * log10(b / a), { hint: (a, got, w) => near(got, 2 * w) ? 'These are watts already, so 10 in front, not 20.' : near(got, -w) ? 'Turned around: p2 goes on top.' : '' }),
        hints: ['Same shape as gainDb, with 10 instead of 20.', 'return 10 * Math.log10(p2 / p1)'],
        solution: `function moreDb(p1, p2) {
  return 10 * Math.log10(p2 / p1)
}

print('from 50 to 60 W:', moreDb(50, 60), 'dB')
print('from 50 to 100 W:', moreDb(50, 100), 'dB')
print('from 50 to 500 W:', moreDb(50, 500), 'dB')
`,
      },
      {
        say: `<p>Twice the watts is 3 dB. Ten times the watts is needed to sound about twice as loud. The other half of the story is the speaker.</p>
<p>Its <b>sensitivity</b> says how loud it is at 1 metre with 1 watt (2.83 V into 8 ohms): 84 to 88 dB for a small box, 95 and up for big or horn-loaded ones. In the open air you lose 6 dB each time the distance doubles: <code>20 * Math.log10(metres)</code> in all. In a room the walls give some of it back, so this estimate is on the safe side.</p>`,
        task: 'Write <code>wattsFor(level, sensitivity, metres)</code>. First count how many dB you are short of what 1 watt gives, then turn dB into watts: <code>10 ** (db / 10)</code>.',
        code: `function wattsFor(level, sensitivity, metres) {
  let short = level - sensitivity
  return 10 ** (short / 10)
}

print('85 dB, 3 m, 87 dB speaker:', wattsFor(85, 87, 3), 'W')
print('85 dB, 3 m, 100 dB horn:', wattsFor(85, 100, 3), 'W')
`,
        ...tabled('wattsFor', [[85, 87, 1], [85, 87, 3], [85, 100, 3], [105, 87, 3], [105, 100, 3]], (l, s, m) => 10 ** ((l - s + 20 * log10(m)) / 10), { hint: ([l, s, m], got) => near(got, 10 ** ((l - s) / 10)) && m !== 1 ? 'The distance isn\'t in it yet.' : '' }),
        draw: r => { const x = Array.from({ length: 31 }, (_, i) => 80 + i); return { kind: 'plot', title: 'watts needed at 3 metres', xlabel: 'dB at your chair', ylabel: 'W', yr: [0, 100], series: [84, 90, 100].map(s => ({ name: s + ' dB speaker', x, y: x.map(l => { const w = call(r, 'wattsFor', l, s, 3); return w <= 100 ? w : null; }) })) }; },
        hints: ['Distance makes you shorter: add 20 * Math.log10(metres) to short.', 'let short = level - sensitivity + 20 * Math.log10(metres)'],
        solution: `function wattsFor(level, sensitivity, metres) {
  let lost = 20 * Math.log10(metres)
  let short = level - sensitivity + lost
  return 10 ** (short / 10)
}

print('85 dB, 3 m, 87 dB speaker:', wattsFor(85, 87, 3), 'W')
print('85 dB, 3 m, 100 dB horn:', wattsFor(85, 100, 3), 'W')
`,
      },
      {
        say: `<p>85 dB at your chair is loud, and it took under 6 watts. Most listening happens on a watt or less. Why then does anybody buy 100?</p>
<p>Because music has <b>peaks</b>. A drum hit can stand 15 dB or more above the average level. A squashed pop master has 6 to 8 dB of it, a good recording of an orchestra or a drum kit 20. This distance between average and top is the <b>crest factor</b>, and the amplifier must reach the top.</p>`,
        task: 'You listen at an average of 80 dB, 3 metres from 87 dB speakers, and the peaks stand 15 dB higher. Put the watts for the average in <code>average</code> and for the peaks in <code>peaks</code>. Work them out with the function.',
        code: `function wattsFor(level, sensitivity, metres) {
  let lost = 20 * Math.log10(metres)
  return 10 ** ((level - sensitivity + lost) / 10)
}

let average = 0
let peaks = 0
print('average', average, 'W, peaks', peaks, 'W')
`,
        check(r) { const no = need(r, 'average', 'peaks'); if (no) return no; const a = 10 ** ((80 - 87 + 20 * log10(3)) / 10), p = a * 10 ** 1.5;
          if (!near(r.vars.average, a)) return `The average needs ${nice(a)} W; you have ${nice(r.vars.average)}. Call wattsFor with 80, 87 and 3.`;
          return near(r.vars.peaks, p) || `The peaks are at 80 + 15 = 95 dB. That gives ${nice(p)} W; you have ${nice(r.vars.peaks)}.`; },
        hints: ['let average = wattsFor(80, 87, 3)', 'let peaks = wattsFor(80 + 15, 87, 3)'],
        solution: `function wattsFor(level, sensitivity, metres) {
  let lost = 20 * Math.log10(metres)
  return 10 ** ((level - sensitivity + lost) / 10)
}

let average = wattsFor(80, 87, 3)
let peaks = wattsFor(80 + 15, 87, 3)
print('average', average, 'W, peaks', peaks, 'W')
`,
      },
      {
        say: `<p>Not even 2 watts on average, and 57 for an instant. That is the life of a hi-fi amplifier: idling, with short sprints. It has a consequence we will come back to often: what an amplifier does at <b>one watt</b> matters more than what it does at full power.</p>`,
        quiz: { q: 'You love a single-ended tube amplifier that gives 7 watts. The room is 3 metres deep. Which speakers make the pair work at normal listening levels?', options: ['84 dB bookshelf speakers: small speakers for a small amplifier', 'speakers of 95 dB or more', 'any speaker, as long as it is 8 ohms', 'no speaker: 7 watts is never enough'], answer: 1,
          why: 'With 95 dB speakers, 7 watts reach about 94 dB at 3 metres before anything clips. With 84 dB speakers the ceiling is 83 dB, and drums run into it. Early cinemas filled a hall with a few watts because the horns were so sensitive.',
          wrong: { 0: 'Small boxes are usually the least sensitive ones: they need the most watts, not the fewest.', 2: 'The ohms decide the current. Sensitivity decides how much sound a watt makes, and it differs by 20 dB between speakers.', 3: 'Count again with 100 dB horns: 7 watts would give 99 dB at 3 metres.' } },
      },
    ],
    outro: '<p>Watts, decibels, sensitivity, distance, peaks: with those five you can match any amplifier to any speaker. Next we look inside.</p>',
  },
  {
    id: 'loadline', title: 'the load line', blurb: 'one device, one load, and the line on which every amplifier lives', minutes: 16, bench: 'amp',
    steps: [
      {
        say: `<p>In <a href="#/track/circuit">circuit</a> you used a MOSFET as a switch: on or off. In between lies a region where the voltage on its gate sets <b>how much</b> current flows. That region is the whole art of amplifiers.</p>
<p>The picture is the character sheet of one MOSFET. Pick a gate voltage, say 4.5 V, and follow its curve: past the first volt or so the current hardly cares how many volts stand across the device. It is about 1 ampere, all the way. The gate decides. Tubes and transistors have sheets like this too, and data sheets print them.</p>`,
        fig: { ...fetCurves(), title: 'current through the device, for five gate voltages' },
        quiz: { q: 'The gate goes from 4.5 V to 5 V, half a volt more. What happens to the current at 20 V across the device?', options: ['it stays at 1 A', 'it goes from about 1 A to about 2.25 A', 'it doubles its voltage to 40 V', 'it drops by half a volt divided by the ohms'], answer: 1,
          why: 'Half a volt at the gate steers more than an ampere. The gate itself takes practically no steady current. That is amplification: a small voltage commands a big current.',
          wrong: { 0: 'Read the two curves at 20 V: they lie well apart.', 2: 'The curve shows current. The voltage across the device will be decided by the load, in the next step.', 3: 'There is no resistor in this picture yet, only the device.' } },
      },
      {
        say: `<p>Now add the rest: a supply of 40 V, and a load of 20 ohms between the supply and the device. Current through the load costs voltage, so the device gets what is left.</p>
<p>That gives a second rule for the same current. If the device has <code>v</code> volts across it, the load has <code>40 - v</code>, and Ohm's law says what flows. Drawn in the same picture this rule is a straight line: the <b>load line</b>. The circuit must obey the device's curve and the line at once, so it always sits where they cross.</p>`,
        fig: schem({ title: 'a device and its load', w: 23, h: 9.5, parts: [['t', 10.6, 0.6, '+40 V'], ['w', 10, 0.6, 10, 1], ['r', 10, 2, 'v', '20 ohm load'], ['w', 10, 3, 10, 5], ['npn', 10, 6.5, 'the device (v volts across it)'], ['w', 10, 8, 10, 8.4], ['gnd', 10, 8.4], ['w', 5, 6.5, 8.5, 6.5], ['t', 4.8, 6.5, 'signal in', 'end'], ['dot', 10, 4], ['w', 10, 4, 14, 4, '!'], ['t', 14.4, 4, 'signal out', '!']] }),
        task: 'Write <code>current(v)</code>: the amps through the 20 ohm load when the device has v volts across it.',
        code: `let supply = 40
let load = 20

function current(v) {
  return v / load
}
`,
        ...tabled('current', [0, 10, 20, 40], v => (SUP - v) / RL, { hint: ([v], got) => near(got, v / RL) && v ? 'That is the current if v stood across the load. The load gets what the device leaves: supply - v.' : '' }),
        draw: r => ({ ...fetCurves([{ name: 'your line', x: vds, y: vds.map(v => call(r, 'current', v)), color: 'var(--signal)' }]), title: 'your line across the curves' }),
        hints: ['The load has supply - v volts across it.', 'return (supply - v) / load'],
        solution: `let supply = 40
let load = 20

function current(v) {
  return (supply - v) / load
}
`,
      },
      {
        bench: 'dial',
        say: `<p>With no signal the gate still gets a steady voltage, the <b>bias</b>. It picks the curve, and so the place on the line where the circuit rests: the <b>operating point</b>. The signal then rides up and down the line around it.</p>
<p>Slide the bias and watch the output. Too low, and one side of the wave runs into <q>no current at all</q>. Too high, and the other side runs into <q>no volts left</q>.</p>`,
        task: 'Keep the signal at 0.2 V. Find the bias where the output swings evenly around the middle of the line, and nothing is cut off.',
        knobs: [{ name: 'bias', min: 3.6, max: 5.2, step: 0.01, value: 3.9, unit: 'V' }, { name: 'signal', min: 0.02, max: 0.6, step: 0.01, value: 0.2, unit: 'V' }],
        model: ({ bias, signal }) => { const w = S.sine(signal).map(x => drainAt(bias + x)), rest = drainAt(bias); return { rest, w, up: max(...w) - rest, down: rest - min(...w) }; },
        read: s => [['rests at', nice(+s.rest.toFixed(1)) + ' V'], ['swings up', s.up.toFixed(1) + ' V'], ['down', s.down.toFixed(1) + ' V'], ['gain', nice(+((s.up + s.down) / 2 / s.v.signal).toFixed(1))], ['heat at rest', (s.rest * (SUP - s.rest) / RL).toFixed(1) + ' W']],
        pics: s => { const a = min(...s.w), b = max(...s.w); return [{ ...fetCurves([LINE, { name: 'the signal rides here', x: [a, b], y: [(SUP - a) / RL, (SUP - b) / RL], color: 'var(--signal)' }, dot(s.rest, (SUP - s.rest) / RL, 'rest')]), title: 'the load line' }, wavePlot('the output', [deg(s.w, 'volts across the device')], { yr: [0, 42], h: 150 })]; },
        check: s => { if (s.v.signal < 0.18) return 'Keep the signal at 0.2 V: with a tiny one every place looks fine.'; if (abs(s.up - s.down) > 1.6) return s.up < s.down ? `It goes down ${s.down.toFixed(1)} V but up only ${s.up.toFixed(1)} V: ${s.rest > 25 ? 'near the top there is no current left to give up. Bias higher.' : 'nearly there.'}` : `It goes up ${s.up.toFixed(1)} V but down only ${s.down.toFixed(1)} V.`; return abs(s.rest - 20) < 3 || `It rests at ${s.rest.toFixed(1)} V. The middle of a 40 V line is 20 V.`; },
        hints: ['At rest the device should have about 20 V: half the supply.', 'Try 4.5 V.'], solution: { bias: 4.5, signal: 0.2 },
      },
      {
        say: `<p>Now make the amplifier in code. <code>mosfet(v)</code> gives the current for a gate voltage. The output is the supply minus what the load drops.</p>
<p>Play the picture when it runs: the point walks along the line, and the output is its shadow on the volt axis.</p>`,
        task: 'Write <code>out(vin)</code>: the volts across the device when <code>vin</code> is added to the bias of 4.5 V.',
        code: `let supply = 40
let load = 20
let bias = 4.5

function out(vin) {
  let amps = mosfet(vin)
  return supply - amps * load
}

print('at rest:', out(0), 'V')
print('0.1 V more:', out(0.1), 'V')
print('0.1 V less:', out(-0.1), 'V')
`,
        ...tabled('out', [0, 0.1, -0.1, 0.25], x => SUP - RL * S.mosfet(4.5 + x), { hint: ([x], got) => near(got, SUP - RL * S.mosfet(x)) ? 'The gate sees only vin, so the device stays shut. Add the bias.' : '' }),
        draw: r => { const w = S.sine(0.35), y = w.map(v => max(0.4, call(r, 'out', v))), F = Array.from({ length: 13 }, (_, k) => k * 21 % 256); return { ...fetCurves(), title: 'the signal on the line', ms: 350, frames: F.map(k => ({ say: `gate ${(4.5 + w[k]).toFixed(2)} V, ${((SUP - y[k]) / RL).toFixed(2)} A, output ${y[k].toFixed(1)} V`, series: [...fetCurves([LINE, dot(y[k], (SUP - y[k]) / RL, 'now')]).series] })) }; },
        hints: ['mosfet wants the whole gate voltage: bias + vin.', 'let amps = mosfet(bias + vin)'],
        solution: `let supply = 40
let load = 20
let bias = 4.5

function out(vin) {
  let amps = mosfet(bias + vin)
  return supply - amps * load
}

print('at rest:', out(0), 'V')
print('0.1 V more:', out(0.1), 'V')
print('0.1 V less:', out(-0.1), 'V')
`,
      },
      {
        say: `<p>A tenth of a volt in, about 4 volts out: a gain near 40, upside down (more in gives less out). Look closely at your two numbers though. 0.1 V up moved the output by 4.2 V, 0.1 V down by 3.8 V. The curves aren't evenly spaced, so the copy is a little bent.</p>
<p>That bend is <b>distortion</b>, and it was there before anything clipped. Nearly every idea in the coming chapters is a way to bend less: run at a better place, use two devices against each other, or compare the output with the input and correct.</p>`,
        quiz: { q: 'This stage rests at 20 V and 1 A, all evening, also when no music plays. What does it cost?', options: ['nothing: without a signal there is no power', '20 W of heat in the device and 20 W in the load', '1 W, for one ampere', '40 W, all of it in the loudspeaker'], answer: 1,
          why: '20 V times 1 A in each of them. The best this circuit can do for a signal is a small part of that. It is the simplest class A stage, the cleanest idea and the hungriest.',
          wrong: { 0: 'The current at rest is real current through real volts.', 2: 'Watts are volts times amps. One ampere at 20 volts is 20.', 3: 'Half the supply stands across the device, so half the power heats the device.' } },
      },
    ],
    outro: '<p>Curves, line, operating point. When you see a tube or transistor data sheet, you can now lay a ruler on it and read off a stage.</p>',
  },
  {
    id: 'clip', title: 'clipping', blurb: 'what happens at the end of the supply, seen and heard', minutes: 13, bench: 'amp',
    steps: [
      {
        bench: 'dial',
        say: `<p>An amplifier can't give more volts than its supply has. Ask for more and the wave is cut off flat. That is <b>clipping</b>. You know it as a fuzz pedal or an overloaded mixer, and there it can be the point. In hi-fi it is the accident to avoid.</p>
<p>Turn the drive up past the supply of 28 V and watch the harmonics grow. The buttons play the wave.</p>`,
        knobs: [{ name: 'drive', min: 10, max: 80, step: 1, value: 24, unit: 'V' }],
        model: ({ drive }) => { const w = S.sine(drive).map(v => max(-28, min(28, v))); return { w, thd: S.thd(w), harm: S.harmonics(w, 9) }; },
        read: s => [['distortion', nice(+s.thd.toFixed(2)) + ' %'], ['power in 8 ohms', (S.rms(s.w) ** 2 / 8).toFixed(0) + ' W']],
        pics: s => [wavePlot('the output, with a supply of plus and minus 28 V', [deg(S.sine(s.v.drive), 'asked for', { dash: true }), deg(s.w, 'given')], { yr: [-60, 60], h: 180 }), bars(s.harm)],
        hear: s => [['the clean tone', S.sine(1)], ['this one', s.w]],
        quiz: { q: 'Which harmonics does this even, two-sided clipping add?', options: ['only even ones: 2, 4, 6', 'only odd ones: 3, 5, 7', 'all of them alike', 'none, it only gets louder'], answer: 1,
          why: 'Both halves are cut in the same way, and a wave whose halves mirror each other can only hold odd harmonics. Cut one side only and the even ones appear. You can read an amplifier\'s symmetry from its harmonics.',
          wrong: { 0: 'Even harmonics come from a difference between the upper and the lower half. Here there is none.', 2: 'Look at the bars: 2, 4 and 6 stay empty.', 3: 'Turn the drive well past 28 V and look again.' } },
      },
      {
        say: `<p>Clipping is one line of code, and you will use it for every amplifier in this module. <code>Math.min(a, b)</code> gives the smaller of two numbers and <code>Math.max(a, b)</code> the larger.</p>`,
        task: 'Write <code>clip(v, rail)</code>: v itself while it lies between <code>-rail</code> and <code>rail</code>, and otherwise the rail it ran into. (The supply lines of an amplifier are called <b>rails</b>.)',
        code: `function clip(v, rail) {
  return Math.min(v, rail)
}

let wave = sine(40).map(v => clip(v, 28))
print('distortion:', thd(wave), '%')
`,
        ...tabled('clip', [[10, 28], [40, 28], [-10, 28], [-40, 28], [-9, 5]], (v, r) => max(-r, min(r, v)), { hint: ([v, r], got) => v < -r && got === v ? 'The bottom is still open: keep it above -rail with Math.max.' : '' }),
        draw: r => { const w = S.sine(40).map(v => call(r, 'clip', v, 28)); return [wavePlot('40 V asked, 28 V rails', [deg(w, 'yours')], { h: 150 }), bars(S.harmonics(w, 9))]; },
        hints: ['Wrap what you have in a Math.max with -rail.', 'return Math.max(-rail, Math.min(rail, v))'],
        solution: `function clip(v, rail) {
  return Math.max(-rail, Math.min(rail, v))
}

let wave = sine(40).map(v => clip(v, 28))
print('distortion:', thd(wave), '%')
`,
      },
      {
        say: `<p>Not every amplifier hits the wall that hard. Many tube amplifiers bend gradually: the top of the wave is squeezed before it is cut. Engineers call it <b>soft clipping</b>. The solid-state amplifiers with a lot of correction inside stay perfectly straight until the last volt and then stop dead: <b>hard clipping</b>.</p>`,
        task: 'Write <code>soft(v, rail)</code> with any curve you like. It has to leave small signals nearly alone (within 5% up to a tenth of the rail), never go past the rail, keep rising, and treat both sides alike. <code>Math.tanh(x)</code> is a classic: it is almost x for small x and ends at 1.',
        code: `function soft(v, rail) {
  return Math.max(-rail, Math.min(rail, v))
}

let wave = sine(28).map(v => soft(v, 28))
print('distortion at 28 V:', thd(wave), '%')
`,
        check(r) { const no = ready(r, 'soft'); if (no) return no; const f = v => call(r, 'soft', v, 28);
          for (const v of [0.5, 2.8, -2.8]) if (!near(f(v), v, 0.05)) return `A small signal of ${v} V comes out as ${nice(f(v))} V. Small ones should pass almost untouched.`;
          let last = -Infinity; for (let v = -80; v <= 80; v += 4) { const y = f(v); if (!(y > last - 1e-9)) return `It stops rising near ${v} V: from ${nice(last)} to ${nice(y)}.`; last = y; if (abs(y) > 28.001) return `At ${v} V in, ${nice(y)} V comes out: past the rail.`; if (!near(f(-v), -y, 0.001) && abs(y) > 1e-9) return `It isn't even-handed: ${v} V gives ${nice(y)}, but ${-v} V gives ${nice(f(-v))}.`; }
          const y = f(25); return y < 24 || `At 25 V in it still gives ${nice(y)} V. This is the hard corner: it should start to bend before the rail.`; },
        draw: r => { const x = Array.from({ length: 81 }, (_, i) => i * 2 - 80); return [{ kind: 'plot', title: 'volts in, volts out', xlabel: 'V in', ylabel: 'V out', h: 170, series: [{ name: 'hard', dash: true, x, y: x.map(v => max(-28, min(28, v))) }, { name: 'yours', x, y: x.map(v => call(r, 'soft', v, 28)) }] }, bars(S.harmonics(S.sine(40).map(v => call(r, 'soft', v, 28)), 9))]; },
        hear: r => [['hard clipping', S.sine(56).map(v => max(-28, min(28, v)))], ['yours', S.sine(56).map(v => call(r, 'soft', v, 28))]],
        hints: ['tanh works between -1 and 1. Divide by the rail on the way in, multiply on the way out.', 'return rail * Math.tanh(v / rail)'],
        solution: `function soft(v, rail) {
  return rail * Math.tanh(v / rail)
}

let wave = sine(28).map(v => soft(v, 28))
print('distortion at 28 V:', thd(wave), '%')
`,
      },
      {
        say: `<p>Clipping also changes the <b>power</b>. A sine that just touches 28 V has an rms value of 19.8 V. Push it until it is almost a square wave and it stands at 28 V nearly all the time. The amplifier's supply is the same, but the speaker now gets much more heat.</p>`,
        task: 'Fill in the watts in 8 ohms: <code>clean</code> for a sine that just reaches 28 V, and <code>square</code> for a wave that is always at 28 or -28 V. <code>rms(wave)</code> is there for you.',
        code: `let clean = 28 * 28 / 8
let square = 28 * 28 / 8
print('clean:', clean, 'W')
print('fully clipped:', square, 'W')
print('times', square / clean)
`,
        check(r) { const no = need(r, 'clean', 'square'); if (no) return no; if (!near(r.vars.clean, 49)) return `clean is ${nice(r.vars.clean)} W. That uses the top of the sine; power goes with its rms value.`; return near(r.vars.square, 98) || `square is ${nice(r.vars.square)} W. A wave that is always at 28 V has an rms value of 28 V: 28 * 28 / 8.`; },
        hints: ['rms(sine(28)) is 19.8. Square that and divide by 8.', 'let clean = rms(sine(28)) ** 2 / 8'],
        solution: `let clean = rms(sine(28)) ** 2 / 8
let square = 28 * 28 / 8
print('clean:', clean, 'W')
print('fully clipped:', square, 'W')
print('times', square / clean)
`,
      },
      {
        quiz: { q: 'A friend\'s party blew the tweeters. The amplifier was rated 40 W and the speakers 100 W. "Too small an amplifier," someone says, "clipping makes direct current." What most likely happened?', options: ['the flat tops are direct current, and that burned the coils', 'pushed far into clipping, the music\'s average power rose for hours, the treble with it, and the small coils overheated', 'small amplifiers always kill tweeters', 'the speakers were too sensitive'], answer: 1,
          why: 'A clipped wave still swings both ways, so its average is zero: no DC. But turned up 10 dB past clipping, the peaks stay put while everything below them rises: the average power, the treble in the recording, and some new harmonics on top. A tweeter\'s coil is built for a few watts over time.',
          wrong: { 0: 'Flat for a moment isn\'t direct current: the next half cycle is flat the other way. The tweeter also sits behind a capacitor that blocks DC.', 2: 'Used below clipping, 40 W is safer than 400. It was the pushing.', 3: 'Sensitive speakers would have been louder at lower power, so there would have been less pushing.' } },
        say: `<p>One more piece of folklore to test with what you know. The rating on a speaker assumes music with peaks: mostly low average power, and little of it in the treble.</p>`,
      },
    ],
    outro: '<p>Rails, clip, crest factor, power. When a system sounds harsh only when it is loud, you now know the first suspect.</p>',
  },
  {
    id: 'classes', title: 'class A, B and AB', blurb: 'the letters are about time: how long does each device work', minutes: 16, bench: 'amp',
    steps: [
      {
        bench: 'dial',
        say: `<p>The letters aren't marks. Class A isn't better than class B the way an A is in school. They say for how much of each cycle an output device conducts.</p>
<p>Most power amplifiers have two devices: one <b>pushes</b> current into the speaker, the other <b>pulls</b> it out. Give both a high idle current and both work all the time: <b>class A</b>, 360 degrees. Give them none and each works half the time: <b>class B</b>, 180 degrees. In between, both work together only near zero: <b>class AB</b>, and that is most of hi-fi.</p>`,
        knobs: [{ name: 'bias', min: 0.9, max: 2.1, step: 0.02, value: 1.5, unit: 'V' }, { name: 'signal', min: 1, max: 24, step: 1, value: 12, unit: 'V' }],
        model: ({ bias, signal }) => S.outputStage({ bias, amp: signal }),
        read: s => { const on = s.up.filter(i => i > 0.005 * max(...s.up)).length / 256 * 360; return [['idle', nice(+s.idle.toFixed(3)) + ' A'], ['each works', on.toFixed(0) + ' degrees'], ['out', s.pOut.toFixed(1) + ' W'], ['heat', s.heat.toFixed(1) + ' W']]; },
        pics: s => [wavePlot('the two halves', [deg(s.up, 'pushes'), deg(s.down.map(v => -v), 'pulls'), deg(s.out.map(v => v / 8), 'the speaker gets', { dash: true })], { ylabel: 'A' })],
        quiz: { q: 'Leave the bias at 1.8 V and turn the signal from 12 V down to 2 V. What happens to the class?', options: ['nothing: a class is fixed by the maker', 'for the small signal the stage works in class A, for the big one in class AB', 'it becomes class B when it is quiet', 'it becomes class D'], answer: 1,
          why: 'While the speaker\'s current stays below about twice the idle current, neither device ever switches off. So every class AB amplifier has some class A in it. For quiet music through sensitive speakers it may be all you use.',
          wrong: { 0: 'Move the signal slider and read how many degrees each device works.', 2: 'The other way round: a small signal never manages to shut a device off.', 3: 'D is a different idea: switching. It has its own lesson.' } },
      },
      {
        say: `<p>So here is the list. <b>A</b>: all 360 degrees. <b>AB</b>: less than 360, more than 180. <b>B</b>: 180. <b>C</b>: less than 180, which leaves gaps in the wave. C comes back in the next lesson.</p>
<p>The letters after that, D, G and H, don't describe time. They describe other ways to waste less power.</p>`,
        task: 'Write <code>classOf(degrees)</code>, returning <code>\'A\'</code>, <code>\'AB\'</code>, <code>\'B\'</code> or <code>\'C\'</code>.',
        code: `function classOf(degrees) {
  if (degrees >= 180) return 'A'
  return 'B'
}
`,
        ...tabled('classOf', [360, 300, 190, 180, 120], d => (d >= 360 ? 'A' : d > 180 ? 'AB' : d === 180 ? 'B' : 'C')),
        hints: ['Ask the questions from the top down: 360 first, then more than 180, then exactly 180.', 'The last line, for all that is left: return \'C\''],
        solution: `function classOf(degrees) {
  if (degrees >= 360) return 'A'
  if (degrees > 180) return 'AB'
  if (degrees === 180) return 'B'
  return 'C'
}
`,
      },
      {
        say: `<p>What does class B win? The supply only gives current while there is music. For a sine with a top current <code>i</code>, the average drawn from each rail is <code>i / Math.PI</code>. The rest is arithmetic: power into the speaker divided by power out of the supply. For a top of <code>v</code> volts and rails of <code>rail</code> volts it comes to <code>Math.PI / 4 * v / rail</code>, and times 100 for percent.</p>
<p>You may have read that class B is 78.5 percent efficient. That is this formula with v equal to the rail: full power, one instant before clipping. Some older books forget to say so.</p>`,
        task: 'Write <code>efficiency(v, rail)</code> in percent, and read off what is left of 78.5 at a fifth of the rail.',
        code: `function efficiency(v, rail) {
  return 78.5
}
`,
        ...tabled('efficiency', [[30, 30], [15, 30], [6, 30], [20, 40]], (v, r) => 100 * PI / 4 * v / r),
        draw: r => { const x = Array.from({ length: 31 }, (_, i) => i); return { kind: 'plot', title: 'efficiency against the output', xlabel: 'V at the top, 30 V rails', ylabel: '%', yr: [0, 100], series: [{ name: 'yours (class B)', x, y: x.map(v => call(r, 'efficiency', v, 30)) }, { name: 'class A push-pull', x, y: x.map(v => 50 * (v / 30) ** 2) }] }; },
        hints: ['Math.PI / 4 is 0.785.', 'return 100 * Math.PI / 4 * v / rail'],
        solution: `function efficiency(v, rail) {
  return 100 * Math.PI / 4 * v / rail
}
`,
      },
      {
        say: `<p>What the speaker doesn't get becomes heat. For class B with rails of <code>rail</code> volts and a load of <code>r</code> ohms the heat is</p><p><code>2 * rail * v / (Math.PI * r) - v * v / (2 * r)</code></p>
<p>The first part comes out of the supply, the second goes into the speaker. The surprise is the shape. An idle class B amplifier is cool, one at full power is fairly efficient, and in between it is <b>hottest</b>.</p>`,
        task: 'Write <code>heat(v, rail, r)</code>. Then find the worst case for 30 V rails and 8 ohms: let the loop try every tenth of a volt and keep the output voltage that heats most in <code>worst</code>.',
        code: `function heat(v, rail, r) {
  return 0
}

let worst = 0
for (let v = 0; v <= 30; v += 0.1) {
  if (heat(v, 30, 8) < heat(worst, 30, 8)) {
    worst = v
  }
}
print('hottest at', worst, 'V:', heat(worst, 30, 8), 'W')
`,
        ...tabled('heat', [[0, 30, 8], [10, 30, 8], [19, 30, 8], [30, 30, 8], [20, 40, 4]], heatB, { more: r => { const no = need(r, 'worst'); return no || abs(r.vars.worst - 60 / PI) < 0.3 || `heat is right. But worst is ${nice(r.vars.worst)} V: is the loop keeping the larger heat, or the smaller?`; } }),
        draw: r => { const x = Array.from({ length: 61 }, (_, i) => i / 2); return { kind: 'plot', title: 'where the power goes, 30 V rails, 8 ohms', xlabel: 'V at the top', ylabel: 'W', series: [{ name: 'speaker', x, y: x.map(v => v * v / 16) }, { name: 'heat', x, y: x.map(v => call(r, 'heat', v, 30, 8)) }] }; },
        hints: ['return 2 * rail * v / (Math.PI * r) - v * v / (2 * r)', 'To find the largest, replace worst when the new heat is greater: use >.'],
        solution: `function heat(v, rail, r) {
  let supplied = 2 * rail * v / (Math.PI * r)
  let speaker = v * v / (2 * r)
  return supplied - speaker
}

let worst = 0
for (let v = 0; v <= 30; v += 0.1) {
  if (heat(v, 30, 8) > heat(worst, 30, 8)) {
    worst = v
  }
}
print('hottest at', worst, 'V:', heat(worst, 30, 8), 'W')
`,
      },
      {
        say: `<p>Now class A. For two devices to stay on all the time, the idle current must be at least <b>half</b> the top current in the speaker. At the top of the wave one device then carries twice its idle current and the other just reaches zero.</p>`,
        task: 'Write <code>idleA(watts, ohms)</code>: the idle current in amps for push-pull class A. The top current for a sine was <code>Math.sqrt(2 * watts / ohms)</code>.',
        code: `function idleA(watts, ohms) {
  return Math.sqrt(2 * watts / ohms)
}

let idle = idleA(25, 8)
print('25 W into 8 ohms:', idle, 'A')
print('at plus and minus 23 V:', idle * 46, 'W, always')
`,
        ...tabled('idleA', [[1, 8], [25, 8], [25, 4], [100, 8]], (p, r) => sqrt(2 * p / r) / 2, { hint: ([p, r], got) => near(got, sqrt(2 * p / r)) ? 'That is the whole top current. Two devices share the work.' : '' }),
        hints: ['Half of what is there.', 'return Math.sqrt(2 * watts / ohms) / 2'],
        solution: `function idleA(watts, ohms) {
  return Math.sqrt(2 * watts / ohms) / 2
}

let idle = idleA(25, 8)
print('25 W into 8 ohms:', idle, 'A')
print('at plus and minus 23 V:', idle * 46, 'W, always')
`,
      },
      {
        say: `<p>57 watts of heat for each channel to have 25 watts ready, whether anybody plays music or not. For stereo that is a small electric heater with a volume knob.</p>`,
        quiz: { q: 'Two amplifiers, each 25 W. One is real class A and weighs 20 kg. The other is a good class AB design with 100 mA idle current and a tenth of the heat. Which argument for the class A one holds up?', options: ['class A amplifiers have more bass', 'its devices never switch off, so there is no handover near zero to go wrong, and simple circuits get away with less correction', 'class A has no distortion', 'it uses less electricity at low volume'], answer: 1,
          why: 'That is the true advantage, and it matters most at low levels. A well designed AB amplifier can push its handover error far below what anyone hears, so the argument is about means, not magic. The next chapter shows how.',
          wrong: { 0: 'The class says nothing about frequency.', 2: 'You bent a class A wave yourself in the load line lesson.', 3: 'It uses most of all at low volume: the same as always, with nothing to show for it.' } },
      },
    ],
    outro: '<p>You can now say what a class is and what it costs. Three letters are left, and one of them runs radio stations.</p>',
  },
  {
    id: 'letters', title: 'class C, D, G and H', blurb: 'one that is useless for hi-fi, and three that fight the heat', minutes: 15, bench: 'amp',
    steps: [
      {
        bench: 'dial',
        say: `<p>In <b>class C</b> the device conducts for less than half a cycle: a short kick, then nothing. The output of such a stage alone is a row of pulses. Listen to it: it is a fuzz box.</p>
<p>Now put a <b>tuned circuit</b> behind it: a coil and a capacitor that ring at one frequency, like a bell. The kicks keep the bell ringing and it fills in the rest of the wave by itself. Out comes a nearly clean sine, and very little is wasted.</p>`,
        knobs: [{ name: 'angle', min: 40, max: 180, step: 5, value: 120, unit: 'degrees' }],
        model: ({ angle }) => ({ a: S.classC({ angle }), b: S.classC({ angle, tuned: false }) }),
        read: s => [['efficiency', s.a.efficiency.toFixed(0) + ' %'], ['distortion without the bell', s.b.thd.toFixed(0) + ' %'], ['with it', s.a.thd.toFixed(1) + ' %']],
        pics: s => [wavePlot('kicks in, ringing out', [deg(s.a.current, 'current kicks'), deg(s.a.out, 'after the tuned circuit')], { ylabel: '' })],
        hear: s => [['the kicks', s.b.out], ['after the bell', s.a.out]],
        quiz: { q: 'It turns 90% of its power into signal and the wave looks clean. Why does no hi-fi amplifier use class C?', options: ['it is too expensive', 'the bell rings at one frequency, and music is made of all of them', 'hi-fi makers don\'t know about it', 'it only works with tubes'], answer: 1,
          why: 'A tuned circuit repairs the wave only near its own frequency. A radio transmitter sends on one frequency, so there class C is excellent: FM stations used it for decades. From 20 Hz to 20 kHz nothing can repair the gaps. If you see "class C" on an audio amplifier, somebody is mistaken.',
          wrong: { 0: 'It is one of the cheapest stages there is.', 2: 'It has been in every textbook for about a century.', 3: 'Transistors do it too, in small transmitters everywhere.' } },
      },
      {
        say: `<p><b>Class D</b> is the letter after C, and no more than that: it doesn't stand for digital. Its idea: a switch wastes almost nothing. When it is open no current flows, when it is closed there are no volts across it, and either way volts times amps is close to zero.</p>
<p>So compare the music with a fast triangle wave. While the music is above the triangle, switch to the plus rail, otherwise to the minus rail. The output is only ever fully up or fully down, but its <b>average</b> follows the music. A coil and a capacitor smooth it, and the speaker gets the average.</p>`,
        task: 'Write <code>pulse(music, triangle)</code>: return 1 when the music is above the triangle, otherwise -1.',
        code: `function pulse(music, triangle) {
  return music
}
`,
        check(r) { const no = ready(r, 'pulse'); if (no) return no; for (const m of [-0.8, -0.2, 0, 0.5, 0.9]) { let s = 0; for (let k = 0; k < 400; k++) { const y = call(r, 'pulse', m, 4 * abs((k + 0.5) / 400 - 0.5) - 1); if (y !== 1 && y !== -1) return `It gave ${nice(y)}. A switch has two places: 1 and -1.`; s += y / 400; }
          if (abs(s - m) > 0.02) return `For music at ${m} the average of your pulses is ${s.toFixed(2)}. ${abs(s + m) < 0.02 ? 'It is upside down.' : 'It should be the same as the music.'}`; } return true; },
        draw: r => { const n = 600, x = Array.from({ length: n }, (_, i) => i / n * 360), m = x.map(d => 0.8 * Math.sin(d * PI / 180)), t = x.map((_, i) => 4 * abs(i % 50 / 50 - 0.5) - 1); return [{ kind: 'plot', title: 'music and triangle', h: 130, xr: [0, 360], series: [{ name: 'music', x, y: m }, { name: 'triangle', x, y: t }] }, { kind: 'plot', title: 'your switch', h: 120, xr: [0, 360], xlabel: 'degrees of the music', series: [{ name: 'output', as: 'step', x, y: x.map((_, i) => call(r, 'pulse', m[i], t[i])) }] }]; },
        hints: ['An if with two returns, or the short form: condition ? this : that.', 'return music > triangle ? 1 : -1'],
        solution: `function pulse(music, triangle) {
  return music > triangle ? 1 : -1
}
`,
      },
      {
        say: `<p>The triangle in the picture runs only 12 times as fast as the music, so you can see it. Real ones run at 300 to 600 thousand cycles a second or more. Class D gets a whole lesson in the last chapter.</p>
<p><b>Class G</b> and <b>class H</b> keep the AB output stage but starve it. The heat in a device is the volts <b>left over</b> across it times the current. High rails are only needed for the rare peaks. So class G has two sets of rails and switches to the high ones when needed. Class H lets the rail follow the music, just above it. (Makers don't all agree on which is G and which is H. Read what it does, not the letter.)</p>`,
        task: 'Write <code>railG(v)</code>: 20 while the size of v is below 18, otherwise 40. And <code>railH(v)</code>: always 4 volts above the size of v, but never below 20.',
        code: `function railG(v) {
  return 40
}

function railH(v) {
  return 40
}
`,
        check(r) { const no = ready(r, 'railG', 'railH'); if (no) return no; for (const v of [0, 10, -17, 19, 35, -35]) { const g = call(r, 'railG', v), k = call(r, 'railH', v); if (g !== railG(v)) return `railG(${v}) gave ${nice(g)}; it should be ${railG(v)}.${v < 0 ? ' The music goes below zero too: use Math.abs(v).' : ''}`; if (!near(k, railH(v), 0.001)) return `railG is fine there. railH(${v}) gave ${nice(k)}; it should be ${nice(railH(v))}.`; } return true; },
        draw: r => { const w = S.sine(34), x = Array.from({ length: 34 }, (_, i) => i + 2), H = f => x.map(v => heatWith(f, v)); return [wavePlot('rails around a 34 V wave', [deg(w, 'music'), deg(w.map(v => call(r, 'railG', v)), 'G'), deg(w.map(v => call(r, 'railH', v)), 'H')], { h: 160, yr: [-40, 45] }), { kind: 'plot', title: 'heat in the output devices, 8 ohms', h: 150, xlabel: 'V at the top', ylabel: 'W', series: [{ name: 'fixed 40 V', x, y: H(() => 40) }, { name: 'G', x, y: H(v => call(r, 'railG', v)) }, { name: 'H', x, y: H(v => call(r, 'railH', v)) }] }]; },
        hints: ['Math.abs(v) is the size without the sign.', 'railH: return Math.max(20, Math.abs(v) + 4)'],
        solution: `function railG(v) {
  return Math.abs(v) < 18 ? 20 : 40
}

function railH(v) {
  return Math.max(20, Math.abs(v) + 4)
}
`,
      },
      {
        say: `<p>All of them side by side, worked out for the same job: 1 watt into 8 ohms, which is what a hi-fi amplifier does most of the time, and 50 watts. The rails are 32 V (G: 16 and 32 V). The class D row takes 3 W for the electronics that always run and loses 8% of what it delivers; those two are typical figures, not a law.</p>`,
        fig: { kind: 'table', title: 'heat, in watts', columns: ['class', 'at 1 W', 'at 50 W', 'where you meet it'], rows: (() => {
          const v = p => sqrt(16 * p), b = p => heatB(v(p), 32, 8), q = 0.05 * 64, g = p => S.mean(S.sine(v(p)).map(x => ((abs(x) < 14 ? 16 : 32) - abs(x)) * abs(x) / 8)) + 0.05 * 32, A = sqrt(100 / 8) / 2 * 64, f = x => +x.toFixed(1);
          return [['A, push-pull', f(A - 1), f(A - 50), 'small, heavy, loved'], ['AB', f(b(1) + q), f(b(50) + q * 0.5), 'most hi-fi'], ['B', f(b(1)), f(b(50)), 'in books, and behind a lot of feedback'], ['C', null, null, 'transmitters, never audio'], ['D', f(3 + 0.08), f(3 + 4), 'active speakers, stage, phones'], ['G', f(g(1)), f(g(50)), 'big stage amps, home cinema']];
        })() },
        quiz: { q: 'You build a portable speaker that runs on a battery, and it should also sound good. Which class do you choose, and what do you give up?', options: ['class A, and you give up nothing', 'class D: you accept a filter at the output and some radio noise to keep in check', 'class C, because it is the most efficient', 'class B, because of its 78.5%'], answer: 1,
          why: 'At 1 watt class D wastes a few watts, or far less in a chip made for batteries. Its price is a layout that must keep fast switching out of everything else. Good ones measure as well as anything in this module.',
          wrong: { 0: 'Look at the first row: it would empty the battery in an hour and burn your fingers.', 2: 'It is the most efficient, for one frequency.', 3: 'That number belongs to full power. At 1 W class B is near 10%.' } },
      },
    ],
    outro: '<p>That is the alphabet. From here on we open the box: first transistors, then tubes.</p>',
  },
];
