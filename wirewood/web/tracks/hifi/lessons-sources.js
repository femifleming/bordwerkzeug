// Chapter 1, the end of it: the two kinds of source, the groove and the bits.
import * as D from '../spectra/dsp.js';
import { calc, lab, quiz, dB } from './kit.js';

/** the level a function of the learner gives a tone, in dB against what went in; or { error } */
const toneDb = (r, name, f, amp = 0.1) => {
  const g = r.call(name, D.sine(f, D.SR, amp));
  if (g.error) return g;
  if (!D.isList(g.value) || g.value.length < D.SR) return { error: `${name}( ) should give back as many samples as it gets.` };
  return { db: dB(D.level(g.value, f, D.SR, D.SR / 2, D.SR) / amp) };
};
const RIAA = f => { const w = 2 * Math.PI * f; return Math.hypot(1, w * 318e-6) / Math.hypot(1, w * 3180e-6) / Math.hypot(1, w * 75e-6); };

export const records = {
  id: 'records', title: 'records: the groove and its curve', minutes: 20, bench: 'calc', lang: 'js',
  blurb: 'how a wiggle in plastic becomes a voltage, and the filter every phono input hides',
  steps: [
    calc(`<p>A record holds one long groove. Its walls wiggle, a diamond follows, and a magnet and a coil at the other end of the needle
      make a voltage. The voltage follows the needle's <b>speed</b>, not how far it swings.</p>
      <p>To keep one speed, a slow wiggle has to be a wide one. For a peak speed v at frequency f the swing is
      <code>v / (2π f)</code> each way.</p>`,
    'Write <code>swing(v, f)</code> in micrometres (a millionth of a metre). v is in cm/s, as on test records.',
    `
function swing(v, f) {
  return ⟪v / 100 / (2 * Math.PI * f) * 1e6¦0  // your turn⟫
}
print('5 cm/s at 1000 Hz:', swing(5, 1000), 'um')
print('5 cm/s at 50 Hz:', swing(5, 50), 'um')
print('5 cm/s at 15000 Hz:', swing(5, 15000), 'um')
`, [['swing(5, 1000)', 7.9577, 'First cm/s to m/s, then over 2 pi f, then times a million.'], ['swing(5, 50)', 159.15, 'Twenty times lower needs twenty times the swing.']],
    ['5 cm/s is 0.05 m/s.', '<code>v / 100 / (2 * Math.PI * f) * 1e6</code>']),
    calc(`<p>Look at your numbers. Neighbouring grooves are about 100 micrometres apart, so that bass would cut into the next turn. The treble moves
      half a micrometre, near the size of the dust and the roughness.</p>
      <p>So the cutter turns the bass down and the treble up, and the phono preamp does the opposite. Since the 1950s nearly everyone uses one
      agreed curve, called <b>RIAA</b> after the record companies' association.</p>
      <p>It's written as three <b>time constants</b>: 3180, 318 and 75 microseconds. A time constant τ (tau) is another way to
      name a corner: <code>f = 1 / (2π τ)</code>.</p>`,
    'Write <code>cornerOf(us)</code>, from microseconds to hertz.',
    `
function cornerOf(us) {
  return ⟪1 / (2 * Math.PI * us * 1e-6)¦us  // your turn⟫
}
for (const us of [3180, 318, 75]) {
  print(us, 'us is', cornerOf(us), 'Hz')
}
`, [['cornerOf(3180)', 50.05, 'Microseconds are millionths: multiply by 1e-6 first.'], ['cornerOf(318)', 500.5, 'Ten times shorter is ten times higher.'], ['cornerOf(75)', 2122.1, 'This is the treble corner.']],
    ['<code>1 / (2 * Math.PI * us * 1e-6)</code>']),
    calc(`<p>Now the playback curve. Reading from the bass up: level at first, falling from 50 Hz, level again from 500, falling again from
      2122.</p>
      <p>Each corner is a term <code>√(1 + (2π f τ)²)</code>. The terms that turn the level down (3180 and 75) go under the line, the one that stops
      the fall (318) goes on top. <code>Math.hypot(1, x)</code> is √(1 + x²).</p>`,
    'Finish <code>riaa(f)</code>. <code>riaaDb</code> then compares it with 1 kHz, the usual zero.',
    `
function riaa(f) {
  const w = 2 * Math.PI * f
  const term = us => Math.hypot(1, w * us * 1e-6)
  return ⟪term(318) / (term(3180) * term(75))¦1  // your turn⟫
}
const riaaDb = f => 20 * Math.log10(riaa(f) / riaa(1000))

for (const f of [20, 100, 1000, 10000, 20000]) {
  print(f, 'Hz', riaaDb(f), 'dB')
}
plot('playback, dB', riaaDb)
`, [['riaaDb(20)', 19.274, 'At 20 Hz playback adds more than 19 dB.', 0.3], ['riaaDb(100)', 13.088, 'At 100 Hz it should add about 13 dB.', 0.3], ['riaaDb(10000)', -13.734, 'At 10 kHz it takes away nearly 14 dB.', 0.3], ['riaaDb(20000)', -19.62, 'At 20 kHz it takes away nearly 20 dB.', 0.3]],
    ['One term on top, two below.', '<code>term(318) / (term(3180) * term(75))</code>']),
    lab(`<p>Next, a filter that works on sound. In a computer a corner becomes a short rule with two numbers for the input (<code>b</code>) and two for what
      it gave last time (<code>a</code>). With <code>k = 2 * SR</code> a term with time constant T turns into the pair
      <code>[1 + k T, 1 - k T]</code>. That recipe is called the <b>bilinear transform</b>.</p>
      <p><code>groove</code> below is the tune as it would be cut. Play it raw: thin, with no bass. Then decode it.</p>`,
    'Fill in <code>decode</code>: first the 318 over 3180 pair, then the 75 one. <code>filter(b, a, x)</code> is lent.',
    `
let k = 2 * SR
let term = us => [1 + k * us * 1e-6, 1 - k * us * 1e-6]

// what the cutter did: the same terms, upside down
let groove = filter(term(3180), term(318), tune)
groove = filter(term(75), term(3.18), groove)
groove = groove.map(v => v * 0.1)

function decode(x) {
  ⟪let y = filter(term(318), term(3180), x)
  return filter([1, 1], term(75), y)¦// your turn
  return x⟫
}

let out = decode(groove)
show(out, { top: 3000 })
play([...groove, ...out.map(v => v * 5)])
`, r => {
      const ref = toneDb(r, 'decode', 1000); if (ref.error) return ref.error;
      for (const f of [50, 100, 500, 3000, 5000]) {
        const g = toneDb(r, 'decode', f), want = dB(RIAA(f) / RIAA(1000)), got = g.db - ref.db;
        if (Math.abs(got - want) > 0.4) return `Against 1 kHz a tone of ${f} Hz comes out at ${got.toFixed(1)} dB. The curve says ${want.toFixed(1)}. ${f < 1000 ? 'Look at the 3180 and 318 pair.' : 'Look at the 75 term.'}`;
      }
      return true;
    }, ['<code>filter(term(318), term(3180), x)</code>: the first list is the top of the fraction, the second the bottom.', 'The 75 term has nothing on top. The transform puts <code>[1, 1]</code> there.']),
    calc(`<p>Your digital curve isn't perfect. The bilinear transform squeezes all frequencies up to infinity into 0 to 24 kHz, so the top end falls
      too early. At 48 000 samples a second it's about 1.3 dB low at 10 kHz.</p>
      <p>A careful program measures its own error. This one asks whether the error stays within a limit up to a frequency.</p>`,
    'Write <code>worst(sr, top)</code>: the largest error in dB, without its sign, from 20 Hz to <code>top</code>. Then see what a higher rate does.',
    `
const riaa = f => {
  const w = 2e-6 * Math.PI * f
  const t = us => Math.hypot(1, w * us)
  return t(318) / (t(3180) * t(75))
}
// bilinear: the same curve at a bent frequency
const bent = (f, sr) =>
  sr / Math.PI * Math.tan(Math.PI * f / sr)
const level = (g, f) => 20 * Math.log10(g(f) / g(1000))

function worst(sr, top) {
  let most = 0
  for (const f of freqs(20, top, 100)) {
    const digital = level(x => riaa(bent(x, sr)), f)
    ⟪const err = Math.abs(digital - level(riaa, f))
    most = Math.max(most, err)¦// your turn⟫
  }
  return most
}
print('48000:', worst(48000, 10000), 'dB up to 10 kHz')
print('192000:', worst(192000, 10000), 'dB up to 10 kHz')
`, [['worst(48000, 10000)', 1.328, 'Take the digital level minus the true one, drop its sign, and keep the biggest.', 1], ['worst(48000, 5000)', 0.269, 'Lower down the error is smaller.', 2], ['worst(192000, 20000)', 0.316, 'At four times the rate it is small all the way up.', 5]],
    ['<code>Math.abs(digital - level(riaa, f))</code> is the error at one frequency.', 'Keep the biggest with <code>Math.max</code>.']),
    quiz('<p>A friend connects a turntable to the CD input of an amplifier. Something plays, very quietly. With the volume at full it\'s thin and hissy, with no bass.</p>', 'What is missing?', [
      'A better needle: worn needles lose the bass first', 'A phono preamp: about 40 dB of gain and the RIAA curve', 'More gain. The curve is only a matter of taste'], 1,
    'Quiet means no gain. Thin means no curve: the bass is 13 dB too low at 100 Hz and the treble 14 dB too high at 10 kHz.',
    { 0: 'A worn needle makes the treble rough and distorted. It doesn\'t take away 40 dB.', 2: 'With gain alone it would be loud and thin.' }),
  ],
  outro: 'A groove is a speed, and RIAA is three corners. You will build the electronics of it in the next chapter.',
};

const WAVE = f => Math.sin(2 * Math.PI * 0.21 * f);
const fine = Array.from({ length: 241 }, (_, i) => i / 20), dots = Array.from({ length: 13 }, (_, i) => i);
export const digital = {
  id: 'digital', title: 'digital: samples, bits, dither', minutes: 20, bench: 'lab', lang: 'spectra',
  blurb: 'what the numbers on a disc hold, and how smooth waves come back out',
  steps: [
    calc(`<p>A digital recording is a list of measurements of the wave: 44 100 a second on a CD, 48 000 in film. The surprising part is that the list
      is <i>complete</i> for every frequency below half the rate. Exactly one smooth wave fits.</p>
      <p>Above half the rate it goes wrong. A 30 kHz tone measured 44 100 times a second gives the same list as a lower
      tone. That's an <b>alias</b>. It has to be filtered out before the measuring.</p>`,
    'Write <code>heard(f, sr)</code>: the frequency you\'d hear, between 0 and half of <code>sr</code>.',
    `
function heard(f, sr) {
  ⟪return Math.abs(f - sr * Math.round(f / sr))¦return f  // your turn⟫
}
print('30 kHz on a CD:', heard(30000, 44100), 'Hz')
print('1 kHz on a CD:', heard(1000, 44100), 'Hz')
print('50 kHz on a CD:', heard(50000, 44100), 'Hz')
`, [['heard(30000, 44100)', 14100, 'It folds back: 44100 − 30000.'], ['heard(1000, 44100)', 1000, 'Below half the rate nothing changes.'], ['heard(50000, 44100)', 5900, 'Above the rate itself it starts again from zero.'], ['heard(90000, 44100)', 1800, 'Find the nearest multiple of the rate first.']],
    ['How far is f from the nearest multiple of the rate?', '<code>Math.abs(f - sr * Math.round(f / sr))</code>']),
    lab(`<p>Each sample is stored with a fixed number of <b>bits</b>. With 16 bits there are 65 536 steps between the lowest and the highest value, and
      every sample is rounded to the nearest. The rounding error sounds like noise.</p>
      <p>Every extra bit halves the step, and the noise drops by 6 dB. For a full-size sine the distance is about
      <code>6.02 · bits + 1.76</code> dB: 98 dB for 16 bits.</p>`,
    'Write <code>quantise(x, bits)</code>. The range from −1 to 1 holds <code>2 ** bits</code> steps.',
    `
function quantise(x, bits) {
  let step = ⟪2 / 2 ** bits¦1  // your turn⟫
  return x.map(v => ⟪Math.round(v / step) * step¦v⟫)
}
let x = chirp(200, 210, 1).map(v => v * 1.9)
for (let bits of [8, 12, 16]) {
  let y = quantise(x, bits), noise = 0, signal = 0
  for (let n = 0; n < x.length; n++) {
    noise += (y[n] - x[n]) ** 2
    signal += x[n] ** 2
  }
  let ratio = signal / noise
  print(bits, 'bits:', 10 * Math.log10(ratio), 'dB')
}
play(quantise(tune.map(v => v * 0.5), 5))
`, r => {
      const x = Float64Array.from({ length: 9000 }, (_, n) => 0.98 * Math.sin(n * 0.1234567));
      for (const bits of [6, 10, 16]) {
        const g = r.call('quantise', x, bits); if (g.error) return g.error;
        let e = 0, s = 0; for (let n = 0; n < x.length; n++) { e += (g.value[n] - x[n]) ** 2; s += x[n] ** 2; }
        const snr = 10 * Math.log10(s / e), want = 6.02 * bits + 1.6;
        if (!(Math.abs(snr - want) < 1)) return `With ${bits} bits the noise should lie about ${want.toFixed(0)} dB under the sine. Yours: ${e ? snr.toFixed(1) + ' dB' : 'no noise at all, so nothing was rounded'}.`;
      }
      return true;
    }, ['The step is the range, 2, over the number of steps, <code>2 ** bits</code>.', 'Divide by the step, <code>Math.round</code>, multiply by the step again.']),
    lab(`<p>Rounding is harmless while the music is much bigger than a step. When a tone fades to the size of one step, it turns into a square
      staircase and grows harmonics. You can hear that as a gritty buzz.</p>
      <p>The cure is odd: add a little noise <i>before</i> rounding. That's <b>dither</b>. Which way a sample rounds is now partly chance, and on
      average it comes out right. The best simple dither is one random number minus another, each 0 to 1 step.</p>`,
    'Add the dither. Listen to the difference: first without, then with.',
    `
function quantise(x, bits) {
  let step = 2 / 2 ** bits
  return x.map(v => {
    let dither = ⟪(rand() - rand()) * step¦0  // your turn⟫
    return Math.round((v + dither) / step) * step
  })
}
let plain = (x, step) =>
  x.map(v => Math.round(v / step) * step)
let quiet = new Float64Array(SR)
for (let n = 0; n < SR; n++) {
  quiet[n] = 0.006 * Math.sin(2 * Math.PI * 300 * n / SR)
}
let y = quantise(quiet, 8)
spectrum(fft(y.slice(0, 32768)), { top: 4000 })
play([...plain(quiet, 2 / 256), ...y].map(v => v * 20))
`, r => {
      const f = 300, x = D.sine(f, D.SR, 0.006), g = r.call('quantise', x, 8); if (g.error) return g.error;
      const h = [3, 5, 7].map(k => dB(D.level(g.value, k * f) / 0.006)), top = Math.max(...h), own = dB(D.level(g.value, f) / 0.006);
      const st = 2 / 256; if (!Array.from(g.value.slice(0, 2000)).every(v => Math.abs(v / st - Math.round(v / st)) < 1e-6)) return 'Some samples are no longer on a step. The dither goes in before the rounding.';
      if (top > -32) return `The harmonics still reach ${top.toFixed(0)} dB under the tone. The dither has to be as big as a step each way.`;
      if (Math.abs(own) > 0.6) return `The tone itself changed by ${own.toFixed(1)} dB.`;
      const err = D.rms(g.value.map((v, n) => v - x[n])) / st;
      return err < 0.65 ? true : `The noise is ${err.toFixed(2)} steps. With the right amount it is 0.5. Use less dither.`;
    }, ['<code>rand()</code> gives 0 to 1. The difference of two lies between −1 and 1.', '<code>(rand() - rand()) * step</code>']),
    calc(`<p>You've seen drawings of digital sound as a staircase. No stairs come out of a player. The <b>DAC</b>, the
      digital-to-analogue converter, has a filter that removes everything above half the rate. What remains is the one smooth wave that fits.</p>
      <p>You can compute it. Every sample puts a <b>sinc</b> at its place, <code>sin(π d) / (π d)</code>, where d is the distance in samples.
      Add them all up.</p>`,
    'Finish <code>between(x, t)</code>: the wave at time t, counted in samples. It may lie between two of them.',
    `
const wave = n => Math.sin(2 * Math.PI * 0.21 * n)
const samples = []
for (let n = 0; n < 800; n++) samples.push(wave(n))

const sinc = d => d === 0 ? 1
  : Math.sin(Math.PI * d) / (Math.PI * d)

function between(x, t) {
  let sum = 0
  for (let n = 0; n < x.length; n++) {
    ⟪sum += x[n] * sinc(t - n)¦// your turn⟫
  }
  return sum
}
print('at 400.5, from samples:', between(samples, 400.5))
print('the true wave there:   ', wave(400.5))
`, [['between(samples, 400.5)', Math.sin(2 * Math.PI * 0.21 * 400.5), 'Every sample counts, each times the sinc of its distance to t.', 1.5], ['between(samples, 403.25)', Math.sin(2 * Math.PI * 0.21 * 403.25), 'Quarter positions should work as well.', 1.5], ['between([0, 0, 5, 0], 2)', 5, 'At a sample itself you get that sample.']],
    ['Sample n is <code>t - n</code> away.', '<code>sum += x[n] * sinc(t - n)</code>'],
    { fig: { kind: 'plot', title: 'the samples (dots) and the one smooth wave through them', series: [{ name: 'what comes out', x: fine, y: fine.map(WAVE) }, { name: 'what is stored', x: dots, y: dots.map(WAVE), as: 'dots' }], xlabel: 'samples', yr: [-1.1, 1.1] } }),
    quiz('<p>The same recording is for sale as 16 bits at 44.1 kHz and as 24 bits at 96 kHz. Your living room at night has a background noise of about 25 dB. Your loudest peaks reach 105 dB.</p>', 'What does the 24-bit file bring you at playback?', [
      'Finer steps, so a smoother wave', 'Very little that can be heard. The noise of 16 bits already lies near the noise of the room, and both files hold everything up to 20 kHz', 'More dynamics: loud parts are louder'], 1,
    '105 minus about 93 (16 bits with dither) is 12 dB, below the noise of the room. In a studio 24 bits are precious, because levels are set before anybody knows the peaks. A different master can sound very different, so compare the masters.',
    { 0: 'The DAC gives the same smooth wave. The steps only decide how much noise comes with it.', 2: 'Full scale is the same voltage for both.' }),
  ],
  outro: 'Below half the rate the samples hold everything, bits set the noise, and dither keeps the smallest sounds clean.',
};
