// cmos, the handmade chapter: seven lessons that turn chips into instruments. Banks, gates, rhythms, a comparator that
// lets the box hear, a slope with a voltage-controlled speed, a speaker, and one whole instrument.
// Every check measures the board with sim.js (S.analyse): the wiring itself is never judged.
import * as S from './sim.js';
import * as M from './measure.js';

const osc = (r, c, x = {}) => ({ r, c, ...x });
const rFor = (f, c) => +(1 / (S.K * f * c)).toPrecision(3);
const at = (f, c = 100e-9, x = {}) => osc(rFor(f, c), c, x);
const B = (chips, wires = [], x = {}) => ({ chips, wires, ...x });
const U = (id, type, x = {}) => ({ id, type, ...x });
const silent = r => (!r.toOut.length ? 'Nothing is wired to OUT yet: drag from an output to the OUT jack.' : r.loud < 0.004 ? 'OUT has a wire, but nothing is moving on it.' : null);
const near = (a, b, part) => Math.abs(a - b) <= b * part;
const heard = r => r.toOut.map(k => r.f2[k] || 0).filter(f => f > 15).sort((a, b) => a - b);
const hz = f => S.hz(f);
const bit = f => (f > 0 ? `${f.toFixed(1)} a second` : 'never');

// ------------------------------------------------------------------ boards that several steps share

const bank = cells => B([U('U1', '40106', { cells })], Object.keys(cells).map(n => [`U1.${S.CELL[n][1]}`, 'OUT.i']));
const cascade = wires => B([U('U1', '4093', { cells: { 1: at(1.5, 2.2e-6), 2: at(9, 1e-6), 3: at(440) } })], [['U1.10', 'OUT.i'], ...wires]);
const lamp = (fall, wires) => B([U('U1', '40106', { cells: { 1: at(2, 1e-6), 2: at(330) } }), U('V1', 'vac', { fall })], wires || [['U1.4', 'V1.a'], ['U1.2', 'V1.c'], ['V1.o', 'OUT.i']]);
const against = wires => B([U('U1', '40106', { cells: { 1: at(8, 1e-6) } }), U('U2', '4017', { steps: [] }), U('U3', '4017', { steps: [] }), U('U4', '4070')], [['U1.2', 'U2.14'], ['U1.2', 'U3.14'], ['U2.3', 'U4.1'], ['U3.3', 'U4.2'], ['U4.3', 'OUT.i'], ...wires]);
const octaves = wires => B([U('U1', '40106', { cells: { 1: at(880, 22e-9), 2: at(3.1, 1e-6), 3: at(2, 1e-6) } }), U('U2', '4040'), U('U3', '4051')],
  [['U1.2', 'U2.10'], ['U2.9', 'U3.13'], ['U2.7', 'U3.14'], ['U2.6', 'U3.15'], ['U2.5', 'U3.12'], ['U3.3', 'OUT.i'], ...wires], { tie: { 'U3.9': 'vss' } });
const ROW = [68e3, 33e3, 47e3, 22e3, 100e3, 47e3, 47e3, 47e3, 47e3, 47e3];
const rhythm = r => B([U('U1', '40106', { cells: { 1: osc(r, 4.7e-6), 2: osc('U2', 47e-9) } }), U('U2', '4017', { steps: ROW })], [['U1.2', 'U2.14'], ['U2.1', 'U2.15'], ['U1.4', 'OUT.i']]);
const sung = { lo: -0.5, hi: 0.5, hz: 220, wave: 'voice' };
const ear = (k, more = [], wires = []) => B([U('X1', 'ext', sung), U('K1', 'cmp', k), ...more], [['X1.o', 'K1.i'], ...wires]);
const GOOD = { fc: 330, hyst: 0.1 };
const up2 = (r1, wires = []) => ear(GOOD, [U('U1', '4046', { r1, c1: 47e-9, r3: 100e3, c2: 470e-9 }), U('U2', '4040')], [['K1.o', 'U1.14'], ['U1.13', 'U1.9'], ['U1.4', 'U2.10'], ['U1.4', 'OUT.i'], ...wires]);
const pluck = (e, wires = []) => B([U('U1', '40106', { cells: { 1: at(2, 1e-6), 2: at(220) } }), U('E1', 'slope', e), U('V1', 'vac', { fall: 0.02 })], [['U1.2', 'E1.t'], ['U1.4', 'V1.a'], ['V1.o', 'OUT.i'], ...wires], { probe: 'E1.o' });
const alone = (e, wires = []) => B([U('E1', 'slope', e)], [['E1.e', 'OUT.i'], ...wires], { probe: 'E1.o' });
const skip = e => B([U('U1', '40106', { cells: { 1: at(8, 1e-6), 2: at(330) } }), U('E1', 'slope', e), U('V1', 'vac', { fall: 0.02 })], [['U1.2', 'E1.t'], ['E1.o', 'V1.c'], ['U1.4', 'V1.a'], ['V1.o', 'OUT.i']], { probe: 'E1.o' });
const siren = from => B([U('E1', 'slope', { rise: 0.002, fall: 0.005 }), U('E2', 'slope', { rise: 0.5, fall: 0.5 })], [['E1.e', 'E1.t'], ['E2.e', 'E2.t'], [from, 'E1.cv'], ['E1.e', 'OUT.i']], { probe: 'E1.e' });
const loudTone = a => B([U('U1', '40106', { cells: { 1: at(220) } }), U('A1', 'amp', a)], [['U1.2', 'A1.a'], ['A1.o', 'OUT.i']]);
const softTone = a => B([U('X1', 'ext', { lo: -0.02, hi: 0.02, hz: 330, wave: 'sine' }), U('A1', 'amp', a)], [['X1.o', 'A1.a'], ['A1.o', 'OUT.i']]);

/** the capstone, a stage at a time */
const whole = (n, x = {}) => B([U('U1', '40106', { cells: { 1: at(5, 1e-6), 2: osc('U2', 47e-9) } }), U('U2', '4017', { steps: ROW }),
  ...(n > 1 ? [U('E1', 'slope', x.e || { rise: 0.002, fall: 0.1 }), U('V1', 'vac', { fall: 0.02 })] : []), ...(n > 2 ? [U('U3', '4040')] : []), ...(n > 3 ? [U('A1', 'amp', x.a || { vol: 0.5, gain: 20, pad: 1 })] : [])],
[['U1.2', 'U2.14'], ...(n < 2 ? [['U1.4', 'OUT.i']] : []), ...(x.wires || [])], x.more);
const W1 = [['U2.1', 'U2.15']], W2 = [...W1, ['U1.2', 'E1.t'], ['E1.o', 'V1.c'], ['U1.4', 'V1.a']], W3 = [...W2, ['U1.4', 'U3.10']];
const W4 = [...W3, ['V1.o', 'A1.a'], ['U3.7', 'A1.b'], ['A1.o', 'OUT.i']];
const ready = b => {                                       // the same board with every loose input tied and its power looked after
  const tie = {}; for (const w of S.inspect(b)) if (w.key) tie[w.key] = 'vss';
  return { ...b, tie, power: { v: 9, decouple: Object.fromEntries(b.chips.filter(c => S.isChip(c.type)).map(c => [c.id, true])), outCap: true, outPot: true, protect: true } };
};

// ------------------------------------------------------------------ what the checks measure

const shape = r => {                                       // how long the probe climbs and falls, in seconds a trigger
  const w = r.probe && r.probe.wave; if (!w) return null;
  let up = 0, dn = 0, n = 0; for (let i = Math.floor(w.length * 0.4) + 1; i < w.length; i++) { if (w[i] > w[i - 1]) up++; else if (w[i] < w[i - 1]) dn++; if (w[i] > -1 && w[i - 1] <= -1) n++; }
  return n ? { up: up / n / r.sr, dn: dn / n / r.sr } : null;
};
const sweep = r => {                                       // the slowest and fastest pitch at the probe
  const w = r.probe && r.probe.wave; if (!w) return 1;
  let last = 0, lo = Infinity, hi = 0; for (let i = Math.floor(w.length * 0.4); i < w.length; i++) if (w[i] > 0 && w[i - 1] <= 0) { if (last) { const f = r.sr / (i - last); lo = Math.min(lo, f); hi = Math.max(hi, f); } last = i; }
  return hi ? hi / lo : 1;
};
const tune = r => {                                        // the capstone's row of notes
  const s = [...new Set((r.steps.U2 || []))], f = [...new Set(r.melody['U1:2'] || [])];
  return s.length !== 5 ? `The row visits ${s.length} steps; the order is five.` : f.length < 4 ? `Only ${f.length} different notes.` : true;
};
const struck = r => {
  const a = r.f2['U1.2'] || 0, e = r.f2['E1.e'] || 0;
  return !e ? 'The slope never moves: it needs the clock on its trigger.' : !near(e, a, 0.12) ? `The clock ticks ${bit(a)}, the slope answers ${bit(e)}: it is still busy when the next tick comes.` : true;
};
const power = r => {
  const a = r.amps.A1;
  return a.watts < 0.005 ? 'Hardly anything reaches the speaker.' : a.clipped > 0.001 ? `The amplifier runs out ${Math.round(a.clipped * 100)}% of the time.` : a.watts > 0.5 ? `${a.watts.toFixed(2)} W: more than the speaker is rated for.` : null;
};

// ------------------------------------------------------------------ the lessons

export const handLessons = [
  {
    id: 'bank', chapter: 'handmade instruments', chapterNote: 'banks, rhythms, a box that listens, slopes, a speaker, and one whole instrument',
    title: 'a bank of oscillators', minutes: 14, bench: 'board', blurb: 'One chip, up to six voices: beating, chords, and a voice that has gone missing.',
    steps: [
      { say: `<p>A 40106 holds six oscillators and costs less than a coffee. One square alone is plain. Two that are <b>almost</b> the same are not: they drift in and out of step, and the sum swells and thins at the <b>difference</b> of the two pitches.</p>`,
        task: 'Turn the second oscillator until it beats against the first between 1 and 5 times a second.',
        code: bank({ 1: at(110), 2: at(150) }), solution: bank({ 1: at(110), 2: at(112.5) }), sim: { seconds: 2, meter: ['peaks'] },
        check: r => { const s = silent(r); if (s) return s; const f = heard(r), d = f[1] - f[0]; return f.length < 2 ? 'OUT should hear both oscillators.' : d >= 0.9 && d <= 5.1 ? true : `${hz(f[0])} and ${hz(f[1])}: a difference of ${d.toFixed(1)} Hz.`; },
        hints: ['Bring the second one close to 110 Hz.', 'Anything from 111 to 115 Hz does it.'] },
      { say: `<p>A chord is a set of ratios. A major chord is close to <b>4 : 5 : 6</b>. Tune by ratio and the beating stops, because the waves share a common period. In between, every wrong tuning has its own rough texture, and a drone player lives there.</p>`,
        task: 'The first voice plays 220 Hz. Set the other two to 5/4 and 3/2 of it, each within 2%.',
        code: bank({ 1: at(220), 2: at(300), 3: at(400) }), solution: bank({ 1: at(220), 2: at(275), 3: at(330) }), sim: { meter: ['peaks'] },
        check: r => { const s = silent(r); if (s) return s; const f = heard(r); return f.length < 3 ? 'All three voices should reach OUT.' : near(f[1] / f[0], 1.25, 0.02) && near(f[2] / f[0], 1.5, 0.02) ? true : `The ratios are now 1 : ${(f[1] / f[0]).toFixed(2)} : ${(f[2] / f[0]).toFixed(2)}.`; },
        hints: ['5/4 of 220 is 275.', '3/2 of 220 is 330.'] },
      { say: `<p><b>One is missing.</b> Four oscillators are built and four wires go to OUT, and you hear three. The chip is fine. Small capacitors are marked with a code: 104 is 100 nF, 102 is 1 nF. They look the same from a hand's width away.</p>`,
        task: 'Find the voice that nobody can hear and bring it back below 2 kHz.',
        code: bank({ 1: at(110), 2: at(165), 3: osc(rFor(220, 100e-9), 1e-9), 4: at(275) }), solution: bank({ 1: at(110), 2: at(165), 3: at(220), 4: at(275) }), sim: { meter: ['peaks'] },
        check: r => { const s = silent(r); if (s) return s; const f = heard(r); return f.length < 4 ? `Only ${f.length} voices reach OUT.` : f[3] > 2000 ? `One voice runs at ${hz(f[3])}: it is playing, up where dogs live.` : true; },
        hints: ['Look at the frequency on each oscillator\'s card.', 'Oscillator 3 has 1 nF where the others have 100 nF.'] },
      { say: '<p>Every one of these pitches is set by a resistor, a capacitor and the two switching levels of the chip.</p>',
        quiz: { q: 'You tune a bank at home and it is out of tune at the concert. What do you build in?', options: ['a trimmer or pot on every voice, and an evening of tuning by ear', 'resistors of 1% and no knobs', 'a bigger battery', 'smaller capacitors'], answer: 0,
          why: 'The switching levels of a 40106 differ from chip to chip and move with supply and temperature, so exact resistors don\'t help. If a piece needs stable pitch, take one crystal oscillator and divide it.',
          wrong: { 1: 'The resistors would be right and the chip would still be off by 10% or more.', 2: 'It lasts longer, but falls all the same.', 3: 'Ceramic ones of low value drift just as much.' } } },
    ],
    outro: 'Take a 40106 or CD74C14 from the 4000 family. The faster 74HC14 has the same pins and is damaged by a 9 V battery.',
  },
  {
    id: 'gated', title: 'gates in a row, and a gate made of light', minutes: 15, bench: 'board', blurb: 'Bursts inside bursts from one chip, then a vactrol for soft edges.',
    steps: [
      { say: `<p>In a 4093 each oscillator has a second input that stops it when low. Let a slow one hold the gate of a middle one, and the middle one hold the gate of a tone. You get bursts, and bursts of bursts: a cricket, a phone, a motor that won't start.</p>
          <p>A 4093's output rests <b>high</b> when it is stopped, so the next one runs during the pause.</p>`,
        task: 'Oscillator 1 (out on pin 3) into the gate of 2 (pin 6), and 2 (pin 4) into the gate of the tone (pin 9). The tone should sound less than 80% of the time, and the middle one should stop and start too.',
        code: cascade([]), solution: cascade([['U1.3', 'U1.6'], ['U1.4', 'U1.9']]), sim: { seconds: 5, meter: ['peaks'] },
        check: r => { const s = silent(r); if (s) return s; const tone = (r.f2['U1.10'] || 0) / 440, mid = (r.f2['U1.4'] || 0) / 9; return tone > 0.8 ? 'The tone plays without a break: its gate, pin 9, hears nothing.' : tone < 0.1 ? 'Now it hardly plays at all.' : mid > 0.8 ? 'Bursts, all alike. The middle oscillator should be interrupted as well: its gate is pin 6.' : true; },
        hints: ['Two cables: 3 to 6, 4 to 9.'] },
      { say: `<p>A logic gate cuts: on, off, with a click. A <b>vactrol</b> is a lamp (an LED) facing a photocell inside a dark tube. Light opens it at once and darkness comes slowly, so sounds get a tail like something struck. It also keeps the two circuits apart: only light passes between them.</p>
          <p>You can make one from an LED, a photocell and black shrink tube.</p>`,
        task: 'The lamp is on for a quarter of a second and off for a quarter. Choose the tail so that at its quietest the sound is still 10 to 50% as strong as at its loudest.',
        code: lamp(0.02), solution: lamp(0.2), sim: { seconds: 3, meter: ['out'], trace: 0.6 },
        check: r => { const s = silent(r); if (s) return s; const q = r.env.lo / r.env.hi; return q >= 0.1 && q <= 0.5 ? true : `At its quietest it is ${Math.round(q * 100)}%${q < 0.1 ? ': gone long before the next one' : ': hardly a gap left'}.`; },
        hints: ['After one tail length about a third is left.', 'The quarter second should be a little longer than the tail: 200 ms.'] },
      { say: `<p><b>A swapped pair.</b> The same board, rebuilt from memory. It should swell and fade twice a second, and it is a faint steady buzz.</p>`,
        task: 'Repair it: the tone through the photocell, the slow square on the lamp.',
        code: lamp(0.1, [['U1.2', 'V1.a'], ['U1.4', 'V1.c'], ['V1.o', 'OUT.i']]), solution: lamp(0.1), sim: { seconds: 3, meter: ['peaks', 'out'], trace: 0.6 },
        check: r => { const s = silent(r); if (s) return s; const p = M.peakNear(r.peaks, 330, 8), q = r.env.lo / r.env.hi; return !p || p.db < -20 ? 'The 330 Hz tone isn\'t what comes out.' : q > 0.5 ? 'The tone is there, but it doesn\'t breathe.' : true; },
        hints: ['The lamp flickers 330 times a second, faster than a photocell can follow.', 'Swap the two wires at V1.'] },
      { say: '<p>Two ways to switch a sound, then: the gate and the lamp.</p>',
        quiz: { q: 'Which job is wrong for a vactrol?', options: ['ring modulation with a 500 Hz square', 'the envelope of a plucked sound', 'fading an audio signal of 1 V', 'keeping a mains-powered mixer and a toy apart'], answer: 0,
          why: 'It needs milliseconds to open and tens of milliseconds to close, so 500 Hz becomes a steady half-light. An XOR gate or a 4066 switch does that job.',
          wrong: { 1: 'Its favourite: the slow closing is the pluck.', 2: 'Good at it: a photocell is only a resistor, so small analog sounds pass cleanly. A logic gate would turn them into squares.', 3: 'Good at it, as far as the signal goes. Homemade ones are no safety barrier, so the mains still stays inside a bought, sealed adapter.' } } },
    ],
    outro: 'Gates for rhythm, light for dynamics. An LED needs a series resistor of a kilohm or so here too.',
  },
  {
    id: 'tunes', title: 'counting out rhythms and rows', minutes: 18, bench: 'board', blurb: 'Three against four, one pitch in four octaves, and notes that set their own length.',
    steps: [
      { say: `<p>A 4017 walks through ten outputs. Wire one of them to its own <b>reset</b> (pin 15) and it goes home early: output Q3 on reset gives a cycle of three, Q0, Q1, Q2.</p>
          <p>Two 4017s on one clock with different resets drift apart and meet again. Three against four meets every twelve ticks. The XOR (a 4070) puts both on one wire.</p>
          <p>The outputs: Q3 is pin 7, Q4 is pin 10.</p>`,
        task: 'Make U2 count to three and U3 count to four.',
        code: against([]), solution: against([['U2.7', 'U2.15'], ['U3.10', 'U3.15']]), sim: { seconds: 8, meter: ['steps'] },
        check: r => { const c = r.f2['U1.2'], a = c / r.f2['U2.3'], b = c / r.f2['U3.3']; return near(a, 3, 0.12) && near(b, 4, 0.12) ? true : `U2 comes home every ${a.toFixed(0)} ticks and U3 every ${b.toFixed(0)}.`; },
        hints: ['The reset takes the first output you do not want.', 'U2 pin 7 to U2 pin 15; U3 pin 10 to U3 pin 15.'] },
      { say: `<p><b>One short.</b> Somebody wanted five against four and wired Q4 to the reset of U2, "because it is the fifth output". It counts to four, and the two run together like one.</p>`,
        task: 'Make it five against four.',
        code: against([['U2.10', 'U2.15'], ['U3.10', 'U3.15']]), solution: against([['U2.1', 'U2.15'], ['U3.10', 'U3.15']]), sim: { seconds: 10, meter: ['steps'] },
        check: r => { const c = r.f2['U1.2'], a = c / r.f2['U2.3'], b = c / r.f2['U3.3']; return near(a, 5, 0.12) && near(b, 4, 0.12) ? true : `U2 counts to ${a.toFixed(0)}, U3 to ${b.toFixed(0)}.`; },
        hints: ['Q4 is the fifth output, and the reset cuts it off at once: only Q0 to Q3 are left.', 'Q5 is on pin 1.'] },
      { say: `<p>A 4040 halves a pitch again and again, so its outputs are the same note in different octaves. A 4051 picks one of them, by the number on its address pins 11 and 10. Drive those from two slow oscillators that don't agree, and one fixed pitch becomes a leaping line.</p>`,
        task: 'Wire oscillator 2 (pin 4) and oscillator 3 (pin 6) to the address pins 11 and 10 of U3, so that all four octaves are heard.',
        code: octaves([]), solution: octaves([['U1.4', 'U3.11'], ['U1.6', 'U3.10']]), sim: { seconds: 6, meter: ['peaks'] },
        check: r => { const s = silent(r); if (s) return s; const n = new Set(r.mux.U3).size; return n >= 4 ? true : `Only ${n} of the four octaves ${n === 1 ? 'is' : 'are'} chosen.`; },
        hints: ['Pin 4 to pin 11, pin 6 to pin 10.'] },
      { say: `<p>In the step sequencer the 4017 chose the <b>pitch</b> resistor. The clock is an oscillator with a resistor too. Let the same steps set both, and every note decides how long it lasts: low notes long, high notes short.</p>`,
        task: 'On the card of U1, give the clock (oscillator 1) the 4017\'s steps as its resistor. The longest step should last at least twice the shortest.',
        code: rhythm(47e3), solution: rhythm('U2'), sim: { seconds: 10, meter: ['steps'] },
        check: r => { const m = (r.melody['U1:1'] || []).filter(f => f > 0), n = new Set(r.steps.U2).size; return !m.length ? 'The clock still ticks evenly: its resistor doesn\'t change from step to step.' : n < 3 ? 'The row has stopped moving.' : Math.max(...m) >= 2 * Math.min(...m) ? true : 'The steps are nearly equal in length: make their resistors differ more.'; },
        hints: ['Where the clock\'s R is chosen, pick U2 instead of a pot.'] },
      { say: '<p>Everything here hangs on one clock.</p>',
        quiz: { q: 'You want two rhythms that slowly slide past each other and never quite repeat. What do you use?', options: ['two free oscillators, one for each rhythm', 'one clock and two counters', 'one clock and a longer counter', 'a 4051 with more inputs'], answer: 0,
          why: 'Counters on one clock always meet again, after 12 ticks or 20. Two clocks have no common period worth waiting for. The price: you can never bring them home on purpose.',
          wrong: { 1: 'They return together after a fixed number of ticks, which is what you want for a dance and not here.', 2: 'Longer, and still a loop.', 3: 'It chooses between signals; it has no time of its own.' } } },
    ],
    outro: 'Reset for metre, division for octaves, resistors for length. The shift register from the last chapter fits any place where a counter stands here.',
  },
  {
    id: 'ears', title: 'a box that listens', minutes: 20, bench: 'board', blurb: 'A comparator turns a voice into a clean square; counters and a PLL play along.',
    steps: [
      { say: `<p>Chips read high and low. A voice is a few tenths of a volt of wriggling. A <b>comparator</b>, half an LM393, decides one thing: is the input above the middle or below it? Out comes a square with the voice's pitch.</p>
          <p>If only the voice crossed the middle once a cycle. Its overtones make it cross three times, and hiss makes it chatter at every crossing. Two cures: a <b>low-pass</b> in front removes overtones, and <b>hysteresis</b> makes the input travel a little past the middle before the answer changes.</p>`,
        task: 'X1 sings 220 Hz. Set the low-pass and the hysteresis on the card of K1 so the output is 220 Hz, within 1%.',
        code: ear({ fc: 0, hyst: 0 }, [], [['K1.o', 'OUT.i']]), solution: ear(GOOD, [], [['K1.o', 'OUT.i']]), sim: { meter: ['peaks'] },
        check: r => { const f = r.f2['K1.o'] || 0; return near(f, 220, 0.01) ? true : !f ? 'No crossings at all: the voice never gets past the hysteresis, or never arrives.' : `The output flips ${Math.round(f)} times a second for a voice of 220.`; },
        hints: ['The overtone sits at 660 Hz: the corner has to be well below that.', '330 Hz, and 0.1 V.'] },
      { say: `<p>Once it is a square, everything you know works on it. A 4040 divides it: the octave below the singer, and the one below that. This is the old octave pedal.</p>`,
        task: 'Send the comparator into the 4040 (pin 10), and mix the first two octaves down, pins 9 and 7, at OUT.',
        code: ear(GOOD, [U('U1', '4040')]), solution: ear(GOOD, [U('U1', '4040')], [['K1.o', 'U1.10'], ['U1.9', 'OUT.i'], ['U1.7', 'OUT.i']]), sim: { meter: ['peaks'] },
        check: r => { const s = silent(r); if (s) return s; const m = [110, 55].filter(f => { const p = M.peakNear(r.peaks, f, 3); return !p || p.db < -20; }); return m.length ? `Still missing at the jack: ${m.map(hz).join(' and ')}.` : true; },
        hints: ['K1 out to U1 pin 10, then two wires to OUT.'] },
      { say: `<p>Upwards, a 4046 has to chase it. You met this loop in the last chapter: a divider between the VCO and the comparator input makes the VCO run faster by that number. Divide by two and the box sings an octave <b>above</b> you.</p>`,
        task: 'The divider is on the board. Wire its first output (U2 pin 9) back to the loop, U1 pin 3, and lock at 440 Hz.',
        code: up2(22e3), solution: up2(22e3, [['U2.9', 'U1.3']]), sim: { seconds: 3, meter: ['pll'] },
        check: r => { const p = r.pll.U1; return p.locked && near(p.vco, 440, 0.02) ? true : `The VCO runs at ${hz(p.vco)} and the loop is ${p.locked ? 'locked' : 'not locked'}.`; },
        hints: ['One cable.', 'U2 pin 9 to U1 pin 3.'] },
      { say: `<p><b>It won't go high.</b> The same circuit from someone else's bench: it hums along with a low voice and gives up on this one. The loop is right. A VCO can only reach the pitches its own resistor and capacitor allow: the highest is about 1 ÷ (R1 × C1).</p>`,
        task: 'Change the 4046\'s parts so it reaches 440 Hz and locks.',
        code: up2(100e3, [['U2.9', 'U1.3']]), solution: up2(22e3, [['U2.9', 'U1.3']]), sim: { seconds: 3, meter: ['pll'] },
        check: r => { const p = r.pll.U1; return p.locked && near(p.vco, 440, 0.02) ? true : `Its range ends at ${hz(p.fmax)}, and 440 is wanted.`.replace(/^Its range.*$/, m => (p.fmax > 440 ? `The range reaches ${hz(p.fmax)}, but it hasn't settled at 440 Hz.` : m)); },
        hints: ['100 kΩ × 47 nF: 213 Hz at most.', 'R1 of 22 kΩ or so.'] },
      { say: '<p>Real singers slide, breathe and stop.</p>',
        quiz: { q: 'The loop filter\'s capacitor sets how fast the 4046 follows. Which way for a voice?', options: ['small enough to follow a slide in a tenth of a second, and accept some roughness', 'as large as possible, for a pure tone', 'none, for the fastest reaction', 'it makes no difference once locked'], answer: 0,
          why: 'A big capacitor swoops after the singer like a drunken shadow, which can be lovely, and is late. Without one the VCO is shaken by every correction. You choose between late and rough.',
          wrong: { 1: 'Pure and always seconds behind.', 2: 'The comparator\'s pulses would jerk the pitch every cycle.', 3: 'A voice is never locked for long.' } } },
    ],
    outro: 'Between notes the box hears hiss and plays nonsense. Raise the hysteresis until silence is silent, or leave it in and call it the second player.',
  },
  {
    id: 'slope', title: 'one slope, many modules', minutes: 22, bench: 'board', blurb: 'A voltage that rises and falls is an envelope, an oscillator, a divider and a siren.',
    steps: [
      { say: `<p>In the 1970s Serge Tcherepnin built synthesizers out of a few general circuits that players patched into whatever they needed. The best known is a <b>slope</b>: a trigger sends a voltage up at one speed and down at another. An extra output, <b>END</b>, is high when it is finished. While it is moving it ignores new triggers.</p>
          <p>First use: an envelope. The slope lights the vactrol, and the vactrol opens the sound. The probe is on the slope.</p>`,
        task: 'Patch the slope (E1 out) to the light of V1. Then make it a pluck: up in 10 ms or less, down in 200 ms or more, and finished before the next trigger, half a second later.',
        code: pluck({ rise: 0.2, fall: 0.05 }), solution: pluck({ rise: 0.005, fall: 0.2 }, [['E1.o', 'V1.c']]), sim: { seconds: 4, meter: ['ends', 'probe'], trace: 0.6 },
        check: r => { const s = shape(r); return !s ? 'Put the probe on E1 out, and see that the clock still reaches its trigger.' : r.loud < 0.004 ? 'The slope moves, but the vactrol is dark: E1 out goes to its light.' : s.up > 0.011 ? `It takes ${Math.round(s.up * 1000)} ms to rise: a swell, not a pluck.` : s.dn < 0.19 ? `It is gone in ${Math.round(s.dn * 1000)} ms.` : !near(r.f2['E1.e'], 2, 0.12) ? `It finishes ${bit(r.f2['E1.e'])}, for two triggers a second.` : true; },
        hints: ['Rise 5 ms, fall 200 ms.', 'With a fall of 500 ms it is still falling at the next trigger, and misses it.'] },
      { say: `<p>Second use. If END starts the slope again, it never stops: up, down, done, up. That is an <b>oscillator</b>, and its period is rise plus fall. Slow, it is a sweep; fast, it is a pitch.</p>`,
        task: 'Patch END to the slope\'s own trigger and choose times for a pitch of 90 to 150 Hz.',
        code: alone({ rise: 0.05, fall: 0.05 }), solution: alone({ rise: 0.005, fall: 0.005 }, [['E1.e', 'E1.t']]), sim: { meter: ['ends'], trace: true },
        check: r => { const f = r.f2['E1.e'] || 0; return !f ? 'Nothing starts it. END is an output like any other.' : f >= 90 && f <= 150 ? true : `It goes round ${bit(f)}.`; },
        hints: ['100 Hz is a period of 10 ms.', '5 ms up and 5 ms down.'] },
      { say: `<p>Third use, from the rule that it ignores triggers while it is busy. Send eight ticks a second and make the slope a little <b>longer</b> than the gap between two: it misses every second tick. Longer than two gaps: it hears every third. A slope is a <b>divider</b>, and its fall time chooses the number.</p>
          <p>At audio speed the same patch gives an octave below, then an octave and a fifth below, and so on down.</p>`,
        task: 'A tick comes every 125 ms. Let the slope answer every <b>third</b> one.',
        code: skip({ rise: 0.01, fall: 0.05 }), solution: skip({ rise: 0.1, fall: 0.2 }), sim: { seconds: 6, meter: ['ends'], trace: 0.6 },
        check: r => { const q = (r.f2['U1.2'] || 0) / (r.f2['E1.e'] || 1e-9); return near(q, 3, 0.12) ? true : q > 100 ? 'The slope isn\'t running.' : `It answers every ${q.toFixed(0)}${q < 1.5 ? 'st tick: it is done well before the next' : 'th tick'}.`; },
        hints: ['Rise and fall together: more than 250 ms, less than 375.', '100 and 200 ms.'] },
      { say: `<p>Fourth: the speed itself takes a <b>voltage</b>. Two slopes, both going round by themselves: a slow one bends the pitch of a fast one, and you have a siren.</p>
          <p><b>This one is dead level.</b> The slow slope runs, its cable is in, and the pitch hardly bends. A slope has two outputs.</p>`,
        task: 'Make the pitch sweep over at least an octave and a half.',
        code: siren('E1.o'), solution: siren('E2.o'), sim: { seconds: 4, meter: ['ends', 'peaks'] },
        check: r => { const q = sweep(r); return q >= 2.8 ? true : `The highest pitch is ${q.toFixed(2)} times the lowest.`; },
        hints: ['Follow the cable at the speed input of E1: whose output is it?', 'It should come from the slow one, E2 out.'] },
      { say: '<p>One circuit, four modules, and nothing on the panel says which it is.</p>',
        quiz: { q: 'You have room for two slopes, or for one envelope, one oscillator and one divider. When are the three separate ones better?', options: ['when you need all three at the same moment', 'when you like to repatch during a concert', 'when parts are expensive', 'when you want slopes at audio speed'], answer: 0,
          why: 'Two slopes can be any two of them, never three. General circuits win on variety, special ones on having everything at once and on being quick to understand.',
          wrong: { 1: 'That is where the general one shines.', 2: 'Two circuits are cheaper than three.', 3: 'A slope runs at audio speed if its parts are fast enough.' } } },
    ],
    outro: 'To build one you need an op-amp or two, a capacitor and a transistor pair for the speed input; the names to look for are dual slope generator and universal slope generator. The idea works in code as well.',
  },
  {
    id: 'speaker', title: 'a speaker of its own', minutes: 14, bench: 'board', blurb: 'Why a logic chip can\'t push a speaker, and an LM386 that can.',
    steps: [
      { say: '<p>So far a mixer or headphones did the last part. A box with its own speaker can go into the woods.</p>',
        quiz: { q: 'A CMOS output swings 9 V. Why not wire it straight to an 8 Ω speaker?', options: ['it can only deliver a few milliamps, and the speaker wants hundreds', 'the voltage is too low', 'the speaker would only play one pitch', 'squares damage speakers'], answer: 0,
          why: 'Volts it has, amps it hasn\'t. Into 8 Ω the 9 V collapse to a few hundredths. An amplifier here is mostly a supplier of current.',
          wrong: { 1: '9 V would be more than a small speaker can take.', 2: 'It plays any pitch, inaudibly.', 3: 'They are fine at a sensible level.' } } },
      { say: `<p>The <b>LM386</b> multiplies by 20 with nothing added. A logic square is already 4.5 V each way; times 20 is far beyond the battery. It runs out at about 2.8 V, and does that all the time: hot chip, hot speaker, empty battery.</p>
          <p>So first make the signal <b>smaller</b>: 220 kΩ in front of the 10 kΩ volume pot divides it by 23.</p>
          <p>Power is <b>volts² ÷ ohms</b>, for a square at its peak volts. This speaker is rated 0.5 W.</p>`,
        task: 'Give the speaker between 0.15 and 0.5 W without running out.',
        code: loudTone({ vol: 0.5, gain: 20, pad: 0 }), solution: loudTone({ vol: 0.4, gain: 20, pad: 1 }), sim: { meter: ['amp'] },
        check: r => silent(r) || power(r) || (r.amps.A1.watts < 0.15 ? `Clean, but only ${r.amps.A1.watts.toFixed(2)} W.` : true),
        hints: ['Switch the 220 kΩ in.', 'Then a volume of 40 or 50%.'] },
      { say: `<p>A contact microphone behind its buffer is the opposite case: 20 mV. The LM386 can do <b>200</b> times with one 10 µF capacitor between pins 1 and 8, and something in between with a resistor beside it.</p>`,
        task: 'X1 is that quiet signal. Get at least 0.1 W, still without running out.',
        code: softTone({ vol: 0.5, gain: 20, pad: 1 }), solution: softTone({ vol: 0.6, gain: 200, pad: 0 }), sim: { meter: ['amp'] },
        check: r => silent(r) || power(r) || (r.amps.A1.watts < 0.1 ? `${r.amps.A1.watts.toFixed(3)} W.` : true),
        hints: ['This one needs no 220 kΩ.', '0.02 V × 200 is 4 V: too much for full volume, about right at 60%.'] },
      { say: `<p>The parts around it, from the data sheet: 250 µF from pin 5 to the speaker, so no direct current heats the coil; 10 Ω and 50 nF in series from pin 5 to ground against squealing; 100 µF across the supply right at pins 6 and 4.</p>`,
        quiz: { q: 'With the speaker on, the oscillators change pitch on every loud beat. What helps most?', options: ['their own supply through a small resistor with a large capacitor after it', 'a bigger speaker', 'a gain of 200', 'removing the 100 µF'], answer: 0,
          why: 'Loud beats pull the battery down, and a 40106\'s pitch follows its supply a little. 100 Ω and 100 µF give the logic a small pond of its own. Or keep the effect: many boxes are liked for it.',
          wrong: { 1: 'It would draw the same current.', 2: 'More signal, more current, more wobble.', 3: 'That is the reservoir. Without it the sag gets worse.' } } },
    ],
    outro: 'A small speaker in free air has no bass. The same one in a box or against a tin is a different instrument.',
  },
  {
    id: 'whole', title: 'capstone: a whole instrument', minutes: 30, bench: 'board', blurb: 'A row of notes, struck by a slope, with a bass, an amplifier and a board you could solder.',
    steps: [
      { say: `<p>One box, built in stages, and every stage tested before the next. The order: <b>five notes in a row, each one struck, a bass two octaves down, its own speaker, ready to solder</b>.</p>
          <p>Stage one. The clock ticks, the 4017 chooses the pitch resistor of oscillator 2.</p>`,
        task: 'Make the row exactly five steps long, with at least four different notes.',
        code: whole(1), solution: whole(1, { wires: W1 }), sim: { fit: false, seconds: 5, meter: ['steps', 'peaks'] },
        check: r => silent(r) || tune(r), hints: ['The first output you don\'t want goes to the reset, pin 15.', 'Q5 is pin 1.'] },
      { say: `<p>Stage two: the slope strikes, the vactrol opens. Three cables. Mind the time: a slope that is still busy at the next tick skips a note.</p>`,
        task: 'Clock to the trigger of E1, its slope to the light of V1, the voice (U1 pin 4) through V1 to OUT. Every tick should be answered, and between notes the sound should fall below a third.',
        code: whole(2, { wires: W1, e: { rise: 0.002, fall: 0.5 } }), solution: whole(2, { wires: [...W2, ['V1.o', 'OUT.i']] }), sim: { fit: false, seconds: 5, meter: ['ends', 'out'], trace: 0.4 },
        check: r => { const a = tune(r); if (a !== true) return a; const b = struck(r); if (b !== true) return b; return silent(r) || (r.env.lo / r.env.hi < 0.34 ? true : `Between notes it only falls to ${Math.round(r.env.lo / r.env.hi * 100)}%.`); },
        hints: ['Five ticks a second leave 200 ms for each note.', 'A fall of 100 ms.'] },
      { say: `<p>Stage three: a bass that always agrees, because it is the same voice divided. The 4040 takes it before the vactrol, so it hums on while the notes above are struck.</p>`,
        task: 'Voice to U3 pin 10, and its second octave down (pin 7) to OUT beside V1. The bass should run at a quarter of the voice.',
        code: whole(3, { wires: [...W2, ['V1.o', 'OUT.i']] }), solution: whole(3, { wires: [...W3, ['V1.o', 'OUT.i'], ['U3.7', 'OUT.i']] }), sim: { fit: false, seconds: 5, mix: true, meter: ['peaks', 'out'] },
        check: r => { const a = tune(r); if (a !== true) return a; const b = struck(r); if (b !== true) return b; const q = r.toOut.filter(k => near((r.f2[k] || 0) / r.f2['U1.4'], 0.25, 0.03)); return !r.toOut.includes('V1.o') ? 'The struck voice should still reach OUT.' : q.length ? true : 'No wire into OUT carries a quarter of the voice\'s pitch.'; },
        hints: ['U1 pin 4 to U3 pin 10.', 'U3 pin 7 to OUT.'] },
      { say: `<p>Stage four: the speaker. Both voices into the LM386, the LM386 to OUT. The amplifier has an input for each, with a resistor in front, so the two don't fight.</p>`,
        task: 'Between 0.1 and 0.5 W at the speaker, never running out.',
        code: whole(4, { wires: W4, a: { vol: 0.5, gain: 200, pad: 1 } }), solution: whole(4, { wires: W4 }), sim: { fit: false, seconds: 5, meter: ['amp'] },
        check: r => { const a = tune(r); if (a !== true) return a; const b = struck(r); if (b !== true) return b; return silent(r) || (!r.f2['U3.7'] ? 'The bass is gone.' : null) || power(r) || (r.amps.A1.watts < 0.1 ? `Only ${r.amps.A1.watts.toFixed(2)} W.` : true); },
        hints: ['A gain of 20 is enough for logic signals.', 'Then the volume.'] },
      { say: `<p>Stage five: from a drawing to something you can solder. Unused inputs of CMOS chips must be tied, every chip gets 100 nF at its supply pins, patch outputs get 1 kΩ, and the output a capacitor and a volume pot.</p>`,
        task: 'Clear the whole list of warnings, and keep the instrument playing as it did.',
        code: whole(4, { wires: W4 }), solution: ready(whole(4, { wires: W4 })), sim: { fit: false, seconds: 5, build: true, meter: ['amp'] },
        check: r => { const a = tune(r); if (a !== true) return a; const b = struck(r); if (b !== true) return b; const p = silent(r) || power(r); return p || (r.warnings.length ? `${r.warnings.length} left on the list. The first: ${r.warnings[0].what}.` : true); },
        hints: ['Click an unused input to tie it.', 'The 4017 and the 4040 have inputs that should rest at VSS: 13 on the 4017, 11 on the 4040.'] },
    ],
    outro: 'Five stages, each measured, and a wiring list without open ends. Build it in the same order on a breadboard. Then change one thing that this lesson told you to do, and keep it if it sounds better.',
  },
];

export const handPuzzles = [
  { id: 'cmos-third', title: 'a slope that skips', bench: 'board',
    say: '<p>One tone, 330 Hz, and one slope that is triggered by it. No counters in the drawer today.</p>',
    task: 'Get 110 Hz out of the slope\'s END output, and send that to OUT.',
    code: B([U('U1', '40106', { cells: { 1: at(330) } }), U('E1', 'slope', { rise: 0.001, fall: 0.001 })], [['U1.2', 'E1.t'], ['E1.e', 'OUT.i']]),
    solution: B([U('U1', '40106', { cells: { 1: at(330) } }), U('E1', 'slope', { rise: 0.002, fall: 0.005 })], [['U1.2', 'E1.t'], ['E1.e', 'OUT.i']]), sim: { meter: ['ends', 'peaks'] },
    check: r => { const s = silent(r); if (s) return s; const f = r.f2['E1.e'] || 0; return !near(r.f2['U1.2'] || 0, 330, 0.03) ? 'Leave the tone at 330 Hz.' : near(f, 110, 0.03) ? true : `END comes ${bit(f)}.`; },
    hints: ['One tick every 3 ms. It has to be busy for more than two of them.', '2 ms up and 5 ms down.'] },
];

export const handTests = [
  { name: 'a self-triggered slope runs at one over rise plus fall', run: async () => { const f = S.analyse(alone({ rise: 0.005, fall: 0.005 }, [['E1.e', 'E1.t']]), { seconds: 1 }).f2['E1.e']; return near(f, 100, 0.03) ? true : String(f); } },
];
