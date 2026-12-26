// spectra's puzzles for the deep chapter: a filter to design, a vowel to recognise, a sample rate to find
import * as D from './dsp.js';
import * as P from './deep.js';
import { ran, fmt, gap, dbOf } from './checks.js';

const SR = 48000;

const HUM = `function clean(x) {
  let y = x
  for (let f of [50, 100, 150]) {
    let q = notch(f, 0.999)
    y = filter(q.b, q.a, y)
  }
  return y
}
`;
const HUM_USE = `
let hum = new Float64Array(tune.length)
for (let n = 0; n < hum.length; n++) {
  let t = 2 * Math.PI * 50 * n / SR
  hum[n] = 0.1 * Math.sin(t) + 0.05 * Math.sin(2 * t)
  hum[n] += 0.03 * Math.sin(3 * t)
}
let y = clean(tune.map((v, n) => v + hum[n]))
let mid = y.slice(24000, 72000)
for (let f of [50, 100, 150]) {
  print(f, 'Hz:', strength(mid, f))
}
spectrum(mags(fft(y.slice(0, 65536))), { top: 1200 })
play(y)
`;
const VOWEL = `function which(x) {
  let f = formants(lpc(x, 24).a)
  let known = {
    a: [730, 1090], i: [270, 2290], u: [300, 870]
  }
  let best = null, least = Infinity
  for (let v in known) {
    // compare as ratios: 100 Hz matters more down low
    let far = Math.abs(Math.log2(f[0] / known[v][0]))
    far += Math.abs(Math.log2(f[1] / known[v][1]))
    if (far < least) { least = far; best = v }
  }
  return best
}
`;
const VOWEL_USE = `
for (let i = 0; i < 3; i++) {
  let at = 24000 * i + 7200
  print(which(vowels.slice(at, at + 1920)))
}
play(vowels)
`;
const TAPE = `function repair(x) {
  let f = yin(x.slice(2000, 4048)).f0     // should be 220
  return resample(x, 220 / f)
}
`;
const TAPE_USE = `
// the tune as somebody sent it: 44100 samples a second
let sent = resample(tune, 48000 / 44100)
let y = repair(sent)
print(sent.length, 'samples became', y.length)
print('first note:', yin(y.slice(2000, 4048)).f0, 'Hz')
play(y)
`;

export const deepPuzzles = [
  { id: 'spectra-hum', title: 'mains hum', bench: 'lab', lang: 'spectra',
    say: `<p>A recording picked up the mains: 50 Hz, with overtones at 100 and 150. The music starts at 220 Hz and has to
      stay as it is.</p>
      <p>The lab lends <code>notch(f, r)</code>, which gives <code>{ b, a }</code> (zeros on the circle at f, poles at
      radius r just behind them), and <code>filter(b, a, x)</code>.</p>`,
    task: 'Write <code>clean(x)</code>: each of the three hum tones at least 30 dB down, and everything from 200 Hz up within 1 dB.',
    code: gap(HUM, HUM.slice(HUM.indexOf('  let y = x'), HUM.indexOf('  return y')), '  let y = x\n  // your turn\n') + HUM_USE,
    check: r => {
      const bad = ran(r); if (bad) return bad;
      const tone = f => {
        const x = Float64Array.from({ length: SR * 1.5 }, (_, n) => 0.5 * Math.sin(2 * Math.PI * f * n / SR)), got = r.call('clean', x);
        if (got.error) return got;
        if (!D.isList(got.value) || got.value.length < SR) return { error: 'clean( ) should give back the whole sound.' };
        return { db: dbOf(D.level(got.value, f, SR, SR / 2, SR) / 0.5) };
      };
      for (const f of [200, 220, 440, 1000, 5000]) { const t = tone(f); if (t.error) return t.error; if (Math.abs(t.db) > 1) return `The hum aside: a tone at ${f} Hz, which is music, changed by ${fmt(t.db)} dB. Poles closer to the circle make a narrower notch.`; }
      for (const f of [50, 100, 150]) { const t = tone(f); if (t.error) return t.error; if (t.db > -30) return `The music is untouched. The hum at ${f} Hz is only ${fmt(Math.max(0, Math.round(-t.db)))} dB down.`; }
      return true;
    },
    hints: ['One notch for each hum tone, one after the other: the output of the first goes into the second.', 'At 50 Hz a radius of 0.99 is far too wide: it digs a hole of about 150 Hz. Try 0.999.'],
    solution: HUM + HUM_USE },

  { id: 'spectra-vowel', title: 'which vowel?', bench: 'lab', lang: 'spectra',
    say: `<p>Somebody holds a vowel: "a", "i" or "u". You get 1920 samples, and you don't know the pitch or how loud it is.</p>
      <p>From the lesson: "a" has formants near 730 and 1090 Hz, "i" near 270 and 2290, "u" near 300 and 870. The lab lends
      <code>lpc(x, 24).a</code> and <code>formants(a)</code>, a list in hertz, lowest first.</p>`,
    task: "Write <code>which(x)</code>, which returns <code>'a'</code>, <code>'i'</code> or <code>'u'</code>. It's tried on notes from 90 to 180 Hz.",
    code: gap(VOWEL, VOWEL.slice(VOWEL.indexOf('  let f ='), VOWEL.lastIndexOf('}')), "  // your turn\n  return 'a'\n") + VOWEL_USE,
    check: r => {
      const bad = ran(r); if (bad) return bad;
      for (const f0 of [90, 110, 130, 155, 180]) for (const v of ['i', 'a', 'u']) {
        const x = P.vowelSound(v, 0.4, f0).slice(9000, 10920).map(q => q * (f0 === 130 ? 0.1 : 1)), got = r.call('which', x);
        if (got.error) return got.error;
        if (got.value !== v) return `An "${v}" sung at ${f0} Hz was taken for ${JSON.stringify(got.value)}. Its first formants measure ${P.formants(P.lpc(x, 24).a).slice(0, 2).map(Math.round).join(' and ')} Hz.`;
      }
      return true;
    },
    hints: ['The first formant tells "a" from the others. The second tells "i" from "u".', "<code>let f = formants(lpc(x, 24).a)</code>, then <code>if (f[0] > 500) return 'a'</code> and one more question about <code>f[1]</code>."],
    solution: VOWEL + VOWEL_USE },

  { id: 'spectra-tape', title: 'the wrong rate', bench: 'lab', lang: 'spectra',
    say: `<p>A file arrives without its sample rate. Played at 48000 it's too high and too short, or too low and too long.
      One thing is known: the first note is an A, 220 Hz, and it lasts long enough to measure.</p>
      <p>The lab lends <code>yin(frame).f0</code>, the pitch of a frame in hertz if its rate is 48000, and
      <code>resample(x, ratio)</code>, where <code>ratio</code> is how many input samples go by for each output
      sample.</p>`,
    task: 'Write <code>repair(x)</code>: the same recording at 48000 samples a second, in tune and at its own speed.',
    code: gap(TAPE, TAPE.slice(TAPE.indexOf('  let f ='), TAPE.lastIndexOf('}')), '  // your turn\n  return x\n') + TAPE_USE,
    check: r => {
      const bad = ran(r); if (bad) return bad;
      for (const rate of [44100, 32000, 22050, 88200]) {
        const x = D.tuneSound(rate), got = r.call('repair', x);
        if (got.error) return got.error;
        const y = got.value, secs = D.isList(y) ? y.length / SR : 0;
        if (Math.abs(secs - 1.6) > 0.02) return `A recording made at ${rate} lasts 1.6 s. Repaired it lasts ${fmt(secs)}. If the first note measures ${fmt(220 * SR / rate)} Hz and should be 220, how many input samples go by for each output sample?`;
        for (let j = 0; j < 5; j++) {
          const at = Math.round((j + 0.5) * 0.32 * SR), f = D.yin(y.slice(at - 1024, at + 1024)).f0, want = D.mtof(D.TUNE_NOTES[j]);
          if (Math.abs(f / want - 1) > 0.01) return `For a recording made at ${rate}, note ${j + 1} comes out at ${fmt(f)} Hz; it should be ${fmt(want)}.`;
        }
      }
      return true;
    },
    hints: ['A recording made at 44100 and played at 48000 has every frequency multiplied by 48000 / 44100. The first note tells you that number.', 'The ratio you need is rate / 48000, and that is 220 / what you measure.'],
    solution: TAPE + TAPE_USE },
];
