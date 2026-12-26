// going deep, continued: source and filter (LPC, formants, cepstrum, cross-synthesis), and changing rates
// (aliasing, sinc resampling, oversampling, a frequency shifter).
// The reference maths is in deep.js; the checks measure what your code does.
import * as D from './dsp.js';
import * as P from './deep.js';
import { ran, listClose, noise, near, fmt, gap, dbOf } from './checks.js';

const SR = 48000;

// ------------------------------------------------------------------ source and filter

const AUTO = `function autocorr(x, p) {
  let r = new Float64Array(p + 1)
  for (let lag = 0; lag <= p; lag++) {
    for (let n = 0; n + lag < x.length; n++) {
      r[lag] += x[n] * x[n + lag]
    }
  }
  return r
}
`;
const AUTO_USE = `
// "a" on 110 Hz, 40 thousandths of a second of it
let w = hann(1920), a = new Float64Array(1920)
for (let n = 0; n < 1920; n++) a[n] = vowels[7200 + n] * w[n]
let r = autocorr(a, 600)
show(a)
print('lag 0:', r[0])
let best = 200
for (let lag = 200; lag <= 600; lag++) {
  if (r[lag] > r[best]) best = lag
}
print('most like itself after', best, 'samples')
print('that is', SR / best, 'Hz')
play(vowels)
`;
const LEV = `function levinson(r, p) {
  let a = [1], err = r[0]
  for (let i = 1; i <= p; i++) {
    // what the filter so far still gets wrong at lag i
    let miss = r[i]
    for (let j = 1; j < i; j++) miss += a[j] * r[i - j]
    let k = -miss / err
    // mix the filter with itself, back to front
    let next = a.slice()
    for (let j = 1; j < i; j++) next[j] = a[j] + k * a[i - j]
    next[i] = k
    a = next
    err *= 1 - k * k
  }
  return { a, err }
}
`;
const LEV_USE = `
// a sound made by a known filter: hiss into a resonance
let white = new Float64Array(20000)
for (let n = 0; n < 20000; n++) white[n] = rand() * 2 - 1
let made = resonator(1000, 0.98)
let x = filter(made.b, made.a, white)

let found = levinson(autocorr(x, 2), 2)
print('the filter that made it:', made.a)
print('the filter found in it: ', found.a)
curve([1], found.a, { top: 6000 })
`;
const FORM = `function formantsOf(x, p) {
  let w = hann(x.length)
  let r = autocorr(x.map((v, n) => v * w[n]), p)
  let list = []
  for (let [re, im] of roots(levinson(r, p).a)) {
    if (im <= 0) continue  // the mirror twin
    if (Math.hypot(re, im) < 0.9) continue   // hardly rings
    list.push(Math.atan2(im, re) * SR / (2 * Math.PI))
  }
  return list.sort((x, y) => x - y)
}
`;
const FORM_USE = `
for (let i = 0; i < 3; i++) {
  let at = 24000 * i + 7200  // inside vowel i
  let piece = vowels.slice(at, at + 1920)
  print('aiu'[i], formantsOf(piece, 24).slice(0, 3))
}
// the filter of "a", as a curve and as poles
let q = lpc(vowels.slice(7200, 9120), 24)
curve([1], q.a, { top: 6000 })
zplane([1], q.a)
`;
const CEP = `function envelope(m, L) {
  let N = (m.length - 1) * 2
  // the log spectrum, all N bins of it
  let lg = new Float64Array(N)
  for (let k = 0; k < N; k++) {
    lg[k] = Math.log(m[k <= N / 2 ? k : N - k] + 1e-9)
  }
  let c = ifft(lg).re                     // the cepstrum
  // keep the slow ripples: the first L, and their mirror
  for (let n = 0; n < N; n++) {
    if (n >= L && n <= N - L) c[n] = 0
  }
  return fft(c).re.slice(0, m.length).map(v => Math.exp(v))
}
`;
const CEP_USE = `
let N = 2048, w = hann(N), x = new Float64Array(N)
for (let n = 0; n < N; n++) x[n] = vowels[7200 + n] * w[n]
let m = mags(fft(x))
let e = envelope(m, 60)
let at = f => Math.round(f * N / SR)
print('envelope at 1090 Hz (a formant):', db(e[at(1090)]))
print('envelope at 1750 Hz (a valley): ', db(e[at(1750)]))
spectrum(m, { top: 5000 })
spectrum(e, { top: 5000 })
`;
const CROSS = `function cross(mod, car) {
  let N = 2048, hop = 512, w = hann(N)
  let y = new Float64Array(car.length + N)
  for (let at = 0; at + N <= car.length; at += hop) {
    let a = new Float64Array(N), b = new Float64Array(N)
    for (let n = 0; n < N; n++) {
      a[n] = (mod[at + n] || 0) * w[n]
      b[n] = car[at + n] * w[n]
    }
    let B = fft(b)
    let shapeA = cepEnvelope(mags(fft(a)), 60)
    let shapeB = cepEnvelope(mags(B), 60)
    for (let k = 0; k < N; k++) {
      let bin = k <= N / 2 ? k : N - k  // and the mirror
      let gain = shapeA[bin] / (shapeB[bin] + 1e-9)
      B.re[k] *= gain
      B.im[k] *= gain
    }
    let z = ifft(B.re, B.im).re
    for (let n = 0; n < N; n++) {
      y[at + n] += z[n] * w[n] * 2 / 3
    }
  }
  return y.slice(0, car.length)
}
`;
const CROSS_USE = `
// the carrier: a chord of three buzzes, dull on purpose
let car = new Float64Array(vowels.length)
for (let f of [146.8, 220, 277.2]) {
  for (let t = 0; t < car.length; t += SR / f) {
    car[Math.round(t)] += 0.5
  }
}
car = filter([0.2], [1, -0.8], car)
let y = cross(vowels, car)
gram(stft(y, 2048, 512), { top: 5000 })
play(y)
`;

/** a piece of one of the test vowels, on any pitch */
const vowelPiece = (v, f0, n = 1920) => P.vowelSound(v, 0.4, f0).slice(9000, 9000 + n);

export const sourceFilter = {
  id: 'formants', title: 'source and filter', minutes: 28, bench: 'lab',
  blurb: 'a voice is a buzz through a filter: find that filter, twice, and put it on another sound',
  steps: [
    {
      say: `<p>Sing "aaa" and slide to "iii" on one note. Your vocal folds go on making the same buzz. Your mouth changes
        shape, so different resonances ring: the <b>formants</b>. A <b>source</b>, then a <b>filter</b>. This lesson works
        backwards: given only the sound, find the filter.</p>
        <p>The first clue is how much a sound resembles itself a little later. Take the sound, take a copy moved by
        <code>lag</code> samples, multiply the two sample by sample, add it all up. A big sum means they agree. Do that
        for every lag from 0 to p and you have the <b>autocorrelation</b>. It's the dot product from maths, of a sound with
        its own past.</p>
        <p>The lab has a new sound, <code>vowels</code>: a buzz on 110 Hz through three resonators, set for "a", "i" and "u".</p>`,
      task: `Write the sum for each lag. Stop before the moved copy runs off the end. The run then looks for the lag, from 200 to 600 samples, where the "a" is most like itself.`,
      code: gap(AUTO, `    for (let n = 0; n + lag < x.length; n++) {
      r[lag] += x[n] * x[n + lag]
    }`, `    // your turn: add up x[n] times x[n + lag]`) + AUTO_USE,
      check: r => {
        const bad = ran(r); if (bad) return bad;
        for (const x of [Float64Array.of(1, 2, 3, 4), noise(300, 3)]) {
          const p = Math.min(3, x.length - 1), got = r.call('autocorr', x, p);
          if (got.error) return got.error;
          const e = listClose(got.value, P.autocorr(x, p), 1e-6);
          if (e !== true) return x.length === 4 ? `autocorr([1, 2, 3, 4], 3) should be [30, 20, 11, 4]; ${got.value && got.value.length ? 'yours is [' + Array.from(got.value, fmt).join(', ') + ']' : 'it gave nothing'}. ${Array.from(got.value || []).some(Number.isNaN) ? 'NaN means you read past the end.' : ''}` : e;
        }
        return true;
      },
      hints: ['For lag 1 of [1, 2, 3, 4]: 1·2 + 2·3 + 3·4 = 20. The last n is the one where n + lag is still inside.', '<code>for (let n = 0; n + lag < x.length; n++) r[lag] += x[n] * x[n + lag]</code>'],
      solution: AUTO + AUTO_USE,
    },
    {
      say: `<p>436 samples is one period of 110 Hz: at long lags you find the source, the pitch. The <i>short</i> lags,
        up to 20 or 30, hold the filter.</p>
        <p>Here is how. A ringing sound can be guessed from its past: next sample ≈ a mix of the last <code>p</code>. Such a guess is called
        <b>linear prediction</b>. The mix that guesses best is exactly the feedback half of a filter, the
        <code>a</code> numbers of <code>filter(b, a, x)</code>, and what can't be guessed is what went in: the source.
        Predictors like this carried speech through GSM telephones.</p>
        <p>To find the best mix, Levinson and Durbin grow it one tap at a time. With a filter of
        <code>i − 1</code> taps in hand, measure what it still misses at lag i, divide by the error that is left, and that
        gives the new tap <code>k</code>. The older taps are then corrected by mixing in the same list back to front.</p>`,
      task: `Two lines to write: <code>miss</code>, which starts at <code>r[i]</code> and adds <code>a[j] · r[i − j]</code> for each older tap, and <code>k</code>, minus the miss over the error.`,
      code: gap(gap(LEV, `    for (let j = 1; j < i; j++) miss += a[j] * r[i - j]\n`, `    // your turn: add a[j] times r[i - j] for j = 1 to i - 1\n`), `    let k = -miss / err`, `    let k = 0                             // your turn`) + LEV_USE,
      check: r => {
        const bad = ran(r); if (bad) return bad;
        const x1 = P.vowelSound('a', 0.1), cases = [[Float64Array.of(1, 0.5), 1], [Float64Array.of(1, 0.5, 0.1), 2], [P.autocorr(x1, 12), 12]];
        for (const [ac, p] of cases) {
          const got = r.call('levinson', ac, p), want = P.levinson(ac, p);
          if (got.error) return got.error;
          const v = got.value;
          if (!v || !v.a || v.a.length !== p + 1) return `levinson(r, ${p}) should give back { a, err } with ${p + 1} numbers in a.`;
          if (listClose(v.a, want.a, 1e-4) !== true) {
            if (p === 1) return `With r = [1, 0.5] and one tap the best guess is half the last sample, so a = [1, -0.5]. Yours is [${Array.from(v.a, fmt).join(', ')}].`;
            if (p === 2) return `One tap is right. With r = [1, 0.5, 0.1] and two, a should be [${want.a.map(fmt).join(', ')}]; yours is [${Array.from(v.a, fmt).join(', ')}]. Look at the sum in miss.`;
            return 'Two taps are right, twelve are not. Look at the sum in miss: j goes from 1 to i - 1.';
          }
        }
        return true;
      },
      hints: ['<code>for (let j = 1; j < i; j++) miss += a[j] * r[i - j]</code>', '<code>let k = -miss / err</code>'],
      solution: LEV + LEV_USE,
    },
    {
      say: `<p>It listened to a hiss and told you which filter made it, to within a percent or so. That is
        <b>LPC</b>, linear predictive coding. The <code>k</code>s never go past 1 with this method, and that keeps the
        filter found stable, always.</p>
        <p>Now a voice. A filter's resonances are its poles, and you know how to read a pole: its <b>angle</b> is the
        frequency, a whole turn being SR. Three formants need three pairs of poles; the rest of the 24 taps take care of the buzz's own
        slope and the small print.</p>`,
      task: `Turn each pole into hertz, and print three formants for each vowel. The sounds were made with 730, 1090, 2440 for "a", 270, 2290, 3010 for "i" and 300, 870, 2240 for "u".`,
      code: gap(FORM, `    list.push(Math.atan2(im, re) * SR / (2 * Math.PI))`, `    // your turn: push this pole's frequency in hertz`) + FORM_USE,
      check: r => {
        const bad = ran(r); if (bad) return bad;
        for (const [v, f0] of [['a', 110], ['i', 110], ['u', 110], ['a', 130]]) {
          const got = r.call('formantsOf', vowelPiece(v, f0), 24);
          if (got.error) return got.error;
          const f = got.value, want = P.VOWELS[v];
          if (!D.isList(f) || !f.length) return 'The list is empty: push one frequency for each pole that survives the two tests.';
          if (f.some(q => !(q >= 0))) return 'Some frequencies are negative or not numbers. The angle is Math.atan2(im, re), in that order.';
          for (let i = 0; i < 3; i++) if (!near(f[i], want[i], want[i] * 0.06)) return `For "${v}" formant ${i + 1} came out as ${fmt(f[i])} Hz; it should be near ${want[i]}. An angle of 2π is a whole SR.`;
        }
        return true;
      },
      hints: ['The angle of the arrow (re, im) is <code>Math.atan2(im, re)</code>, in radians.', 'Radians to hertz: times <code>SR / (2 * Math.PI)</code>.'],
      solution: FORM + FORM_USE,
    },
    {
      say: `<p>There is a second way in, with no model of a mouth at all. Look at the log spectrum of a voice as if it
        were a <i>sound</i>: the harmonics are a fast, regular ripple, the formants a slow swell under it. To pull fast from
        slow you take a spectrum. So take the spectrum of the log spectrum. The result is the <b>cepstrum</b> (the
        first half of "spectrum", backwards: its inventors enjoyed themselves). Keep the slow numbers, throw the
        fast away, go back, and you have a smooth <b>envelope</b>.</p>
        <p>Below is that, and it's wrong. The envelope should have a clear valley between the formants at 1090 and 2440
        Hz. This one is too flat: only half the depth is there, in dB.</p>`,
      task: `<b>Bug hunt.</b> The log spectrum is real and symmetric, so its cepstrum has a mirror half, like every spectrum you have made. Which numbers does the loop keep, and which should it?`,
      code: gap(CEP, `  // keep the slow ripples: the first L, and their mirror
  for (let n = 0; n < N; n++) {
    if (n >= L && n <= N - L) c[n] = 0
  }`, `  // keep the slow ripples: the first L
  for (let n = 0; n < N; n++) {
    if (n >= L) c[n] = 0
  }`) + CEP_USE,
      check: r => {
        const bad = ran(r); if (bad) return bad;
        const w = D.hann(2048);
        for (const v of ['a', 'i']) {
          const x = vowelPiece(v, 110, 2048).map((q, n) => q * w[n]), m = D.mags(D.fft(x)), got = r.call('envelope', m, 60);
          if (got.error) return got.error;
          const e = got.value, want = P.cepEnvelope(m, 60);
          if (!D.isList(e) || e.length !== m.length) return `envelope(m, L) should give back ${m.length} levels, as many as it got.`;
          let worst = 0, at = 0;
          for (let k = 4; k < 400; k++) { const d = Math.abs(dbOf(e[k]) - dbOf(want[k])); if (d > worst) { worst = d; at = k; } }
          if (!(worst < 1.5)) return `At ${Math.round(at * SR / 2048)} Hz the envelope of "${v}" is ${fmt(worst)} dB from where it should be. Number n has its twin at N - n, and both halves of a slow ripple have to stay.`;
        }
        return true;
      },
      hints: ['Think of the filter you made by zeroing bins: a bin k had to go together with N − k. Here, a number n has to <i>stay</i> together with N − n.', 'Zero only the middle: <code>if (n >= L && n <= N - L) c[n] = 0</code>'],
      solution: CEP + CEP_USE,
    },
    {
      say: `<p>Now you have the filter, put it on something else. Divide a sound by its own envelope and it goes flat:
        only the source is left. Multiply by the envelope of a voice and the sound speaks. That's
        <b>cross-synthesis</b>, and with a chord as the carrier it is the talking-keyboard effect. (A channel vocoder does it with a
        bank of band-pass filters.)</p>
        <p>The voice is called the <b>modulator</b>, the sound that gets shaped is the <b>carrier</b>. The lab lends
        <code>cepEnvelope(m, L)</code>.</p>`,
      task: `Write <code>gain</code> for each bin: take the carrier's own shape off, put the modulator's on. Guard the division with <code>+ 1e-9</code>.`,
      code: gap(CROSS, `      let gain = shapeA[bin] / (shapeB[bin] + 1e-9)`, `      let gain = 1                        // your turn`) + CROSS_USE,
      check: r => {
        const bad = ran(r); if (bad) return bad;
        const len = 24000, mod = P.vowelSound('i', 0.5), car = new Float64Array(len);
        for (let t = 0; t < len; t += SR / 150) car[Math.round(t)] = 0.5;
        const dull = P.filter([0.2], [1, -0.8], car), got = r.call('cross', mod, dull);
        if (got.error) return got.error;
        const y = got.value;
        if (!D.isList(y) || y.length !== len) return 'cross( ) should give back as many samples as the carrier has.';
        const want = P.crossSynth(mod, dull), bands = [[200, 400], [900, 1500], [2100, 3200], [5000, 8000]];
        for (const [lo, hi] of bands) {
          const g = dbOf(P.bandLevel(y, lo, hi, 4000, 20000)), t = dbOf(P.bandLevel(want, lo, hi, 4000, 20000));
          if (!(Math.abs(g - t) < 2)) return `With an "i" for a modulator, the band from ${lo} to ${hi} Hz is ${fmt(Math.abs(g - t))} dB too ${g > t ? 'loud' : 'quiet'}. The modulator's shape (shapeA) goes on, the carrier's own (shapeB) comes off.`;
        }
        return true;
      },
      hints: ['Taking a shape off is dividing by it, putting one on is multiplying.', '<code>let gain = shapeA[bin] / (shapeB[bin] + 1e-9)</code>'],
      solution: CROSS + CROSS_USE,
    },
    {
      say: `<p>Two ways to one envelope. LPC gives you a small filter with poles you can move. The cepstrum gives you a curve,
        whatever the sound is. What people use them for most is a pitch shifter for voices.</p>`,
      quiz: { q: 'You pitch a singer up a fifth with your vocoder and they sound like a cartoon mouse. What do you change?',
        options: ['Take the envelope off, shift, and put the original envelope back on', 'Use a longer window, so that the harmonics are better separated', 'Low-pass the result: the mouse is in the highs', 'Lock the phases around the peaks'], answer: 0,
        why: 'Yes. Shifting moved the formants up by a fifth too, and that says "small mouth". The pitch should move and the mouth should stay, so the envelope comes off before the shift and goes back on after. Tools call it formant preservation, or formant correction.',
        wrong: { 1: 'Better separated harmonics, in the same wrong places. What tells the ear "mouse" is where the formants are.', 2: 'A dull mouse. The first formant has moved as well, and that one is under 1000 Hz.', 3: 'That fixes the hollow, far-away sound of a vocoder. The formants would still be a fifth too high.' } },
    },
  ],
  outro: `Buzz and mouth, taken apart and swapped. The lab lends <code>autocorr</code>, <code>levinson</code>, <code>lpc</code>, <code>formants</code>, <code>cepstrum</code> and <code>cepEnvelope</code>.`,
};

// ------------------------------------------------------------------ changing rates

const ALIAS = `function heard(f, sr) {
  // the nearest whole number of turns doesn't show
  let turns = Math.round(f / sr)
  return Math.abs(f - turns * sr)
}
`;
const ALIAS_USE = `
// a 7000 Hz sine, keeping one sample in four: rate 12000
let x = new Float64Array(24000), few = []
for (let n = 0; n < x.length; n++) {
  x[n] = 0.5 * Math.sin(2 * Math.PI * 7000 * n / SR)
}
for (let n = 0; n < x.length; n += 4) few.push(x[n])
let m = mags(fft(few.slice(0, 4096)))
let k = m.indexOf(Math.max(...m))
print('tallest bin says', k * 12000 / 4096)
print('you say', heard(7000, 12000))
for (let f of [5000, 6500, 11000, 12000, 13000]) {
  print(f, 'at a rate of 12000 sounds like', heard(f, 12000))
}
`;
const DROP = `function quarter(x) {
  // 129 taps, cutting at 5400: 0.45 of the new rate
  let h = sincLowpass(129, 5400, 48000)
  let clean = filter(h, [1], x)
  let y = new Float64Array(Math.floor(x.length / 4))
  for (let n = 0; n < y.length; n++) y[n] = clean[n * 4]
  return y
}
`;
const DROP_BUG = `function quarter(x) {
  let y = new Float64Array(Math.floor(x.length / 4))
  for (let n = 0; n < y.length; n++) y[n] = x[n * 4]
  // 129 taps, cutting at 5400: 0.45 of the new rate
  let h = sincLowpass(129, 5400, 12000)
  return filter(h, [1], y)
}
`;
const DROP_USE = `
// a 1000 Hz tone, with a whistle at 11000
let x = new Float64Array(48000)
for (let n = 0; n < x.length; n++) {
  x[n] = 0.3 * Math.sin(2 * Math.PI * 1000 * n / SR)
  x[n] += 0.2 * Math.sin(2 * Math.PI * 11000 * n / SR)
}
let y = quarter(x)
// strength( ) counts in 48000s: at a rate of 12000 a tone
// of 1000 Hz looks like one of 4000
let mid = y.slice(1000, 9000)
print('the tone went in at 0.3')
print('it came out at', strength(mid, 1000 * 4))
spectrum(mags(fft(y.slice(1000, 9192))))
`;
const SINC = `// the sinc under a Blackman window, 16 crossings a side.
// \`cut\` under 1 makes it wider, and lower in frequency
function kernel(t, cut) {
  let u = t * cut / 16
  if (Math.abs(u) >= 1) return 0
  let a = Math.PI * cut * t
  let sinc = t === 0 ? 1 : Math.sin(a) / a
  let window = 0.42 + 0.5 * Math.cos(Math.PI * u)
  window += 0.08 * Math.cos(2 * Math.PI * u)
  return cut * sinc * window
}

function convert(x, from, to) {
  let step = from / to  // input samples per output one
  let cut = Math.min(1, to / from)  // going down: cut
  let reach = Math.ceil(16 / cut)
  let y = new Float64Array(Math.floor(x.length / step))
  for (let n = 0; n < y.length; n++) {
    let t = n * step                        // read here
    let i = Math.floor(t)
    for (let j = i - reach; j <= i + reach + 1; j++) {
      if (j < 0 || j >= x.length) continue
      y[n] += x[j] * kernel(t - j, cut)
    }
  }
  return y
}
`;
const SINC_USE = `
// 15000 Hz recorded at 44100, played at 48000
let x = new Float64Array(20000)
for (let n = 0; n < x.length; n++) {
  x[n] = 0.5 * Math.sin(2 * Math.PI * 15000 * n / 44100)
}
let y = convert(x, 44100, 48000)
// the lazy way: a straight line between two samples
let lazy = new Float64Array(21000)
for (let n = 0; n < lazy.length; n++) {
  let t = n * 44100 / 48000, i = Math.floor(t)
  lazy[n] = x[i] + (x[i + 1] - x[i]) * (t - i)
}
let tell = (what, y) => {
  let mid = y.slice(2000, 18000)
  print(what, 'level:', db(strength(mid, 15000) / 0.5), 'dB')
  print('  ghost at 18900:', db(strength(mid, 18900) / 0.5))
}
tell('straight line,', lazy)
tell('sinc,', y)
let w = hann(8192), part = y.slice(2000, 10192)
spectrum(mags(fft(part.map((v, n) => v * w[n]))))
`;
const DRIVE = `function drive(x) {
  let clip = v => Math.max(-1, Math.min(1, 4 * v))
  let fast = upsample(x, 4)               // now at 192000
  fast = fast.map(clip)
  return decimate(fast, 4)
}
`;
const DRIVE_USE = `
let x = new Float64Array(24000)
for (let n = 0; n < x.length; n++) {
  x[n] = Math.sin(2 * Math.PI * 5000 * n / SR)
}
let y = drive(x), mid = y.slice(4000, 20000)
let level = f => db(strength(mid, f))
print('5000, the note:       ', level(5000), 'dB')
print('15000, harmonic 3:    ', level(15000), 'dB')
print('13000, 7 folded over: ', level(13000), 'dB')
print('3000, 9 folded over:  ', level(3000), 'dB')
let w = hann(8192), part = y.slice(4000, 12192)
spectrum(mags(fft(part.map((v, n) => v * w[n]))))
play(y)
`;
const SHIFT = `function shift(x, hz) {
  let N = 2
  while (N < x.length) N *= 2
  let padded = new Float64Array(N)
  padded.set(x)
  let X = fft(padded)
  // drop the mirror half, double what stays
  for (let k = 1; k < N; k++) {
    let keep = k < N / 2 ? 2 : k > N / 2 ? 0 : 1
    X.re[k] *= keep
    X.im[k] *= keep
  }
  let z = ifft(X.re, X.im)  // an arrow for every sample
  let y = new Float64Array(x.length)
  for (let n = 0; n < x.length; n++) {
    let turn = 2 * Math.PI * hz * n / SR
    // turn the arrow, and read off its horizontal part
    y[n] = z.re[n] * Math.cos(turn) - z.im[n] * Math.sin(turn)
  }
  return y
}
`;
const SHIFT_USE = `
// a note on 200 Hz with three harmonics, moved up by 50
let x = new Float64Array(48000)
for (let n = 0; n < x.length; n++) {
  let t = 2 * Math.PI * 200 * n / SR
  x[n] = 0.3 * Math.sin(t) + 0.2 * Math.sin(2 * t)
  x[n] += 0.1 * Math.sin(3 * t)
}
let y = shift(x, 50), mid = y.slice(8000, 40000)
for (let f of [150, 250, 350, 450, 550, 650]) {
  print(f, 'Hz:', strength(mid, f))
}
play(y)
`;

const sine = (f, n, a = 0.5, sr = SR) => Float64Array.from({ length: n }, (_, i) => a * Math.sin(2 * Math.PI * f * i / sr));
const inside = (x, f, sr) => D.level(x, f, sr, Math.floor(x.length / 4), Math.floor(x.length * 3 / 4));

export const rates = {
  id: 'rates', title: 'changing rates', minutes: 27, bench: 'lab',
  blurb: 'folding, a proper sample-rate converter, a clipper that doesn\'t whistle back, and a frequency shifter',
  steps: [
    {
      say: `<p>A wheel filmed at 24 pictures a second can seem to stand still, or turn backwards. Between two pictures it made
        almost a whole turn, and the film can't tell that from a small turn back.</p>
        <p>Samples are pictures of a sound. A sine that makes 7/12 of a turn between two samples gives the same numbers as one that
        goes 5/12 of a turn the other way. So whole turns don't show, and neither does the direction. A
        frequency too high for the rate comes out as a lower one: it <b>folds</b>, or <b>aliases</b>. The highest that
        survives is half the rate, the <b>Nyquist frequency</b>.</p>`,
      task: `Write <code>heard(f, sr)</code>: the frequency you get when a sine at <code>f</code> is sampled <code>sr</code> times a second. Take away the nearest whole number of <code>sr</code>s, and drop the sign.`,
      code: gap(ALIAS, `  let turns = Math.round(f / sr)
  return Math.abs(f - turns * sr)`, `  // your turn
  return f`) + ALIAS_USE,
      check: r => {
        const bad = ran(r); if (bad) return bad;
        for (const [f, sr] of [[7000, 12000], [1000, 48000], [30000, 48000], [47000, 48000], [50000, 48000], [100000, 44100], [24000, 48000]]) {
          const got = r.call('heard', f, sr);
          if (got.error) return got.error;
          if (!near(got.value, P.alias(f, sr), 1e-6)) return `heard(${f}, ${sr}) gave ${got.value === undefined ? 'nothing' : fmt(got.value)}; it should be ${P.alias(f, sr)}. ${f} is ${fmt(f / sr)} turns per sample, and the nearest whole number is ${Math.round(f / sr)}.`;
        }
        return true;
      },
      hints: ['How many whole turns between two samples: <code>Math.round(f / sr)</code>.', '<code>return Math.abs(f - Math.round(f / sr) * sr)</code>'],
      solution: ALIAS + ALIAS_USE,
    },
    {
      say: `<p>Making a sound smaller by keeping every fourth sample is called <b>decimation</b>. A phone call does it to a
        voice. Everything above the new Nyquist, here 6000 Hz, will fold, so a low-pass has to go somewhere.</p>
        <p>In this one the whistle at 11000 Hz is gone from the result. And yet the tone at 1000 Hz, made with a strength of 0.3, has the wrong
        strength.</p>`,
      task: `<b>Bug hunt.</b> Work out with your rule where 11000 lands at a rate of 12000. Then put the steps of <code>quarter( )</code> in an order that works. (<code>sincLowpass(taps, cutoff, rate)</code> wants the rate of the sound it will filter.)`,
      code: DROP_BUG + DROP_USE,
      check: r => {
        const bad = ran(r); if (bad) return bad;
        const get = f => { const got = r.call('quarter', sine(f, 24000)); return got.error ? got : got.value; };
        const pass = get(1500);
        if (pass && pass.error) return pass.error;
        if (!D.isList(pass) || Math.abs(pass.length - 6000) > 40) return `24000 samples should become 6000; you gave back ${D.isList(pass) ? pass.length : 'no list'}.`;
        const kept = inside(pass, 1500, 12000);
        if (!near(kept, 0.5, 0.03)) return `A tone at 1500 Hz goes in at 0.5 and comes out at ${fmt(kept)}. ${kept < 0.45 ? 'Too low a cutoff? If you filter at the old rate, tell sincLowpass the old rate, 48000.' : ''}`;
        for (const f of [11000, 9000, 13000]) {
          const left = inside(get(f), P.alias(f, 12000), 12000);
          if (left > 0.01) return `A whistle at ${f} Hz comes out at ${P.alias(f, 12000)} Hz with a strength of ${fmt(left)}. Once it has folded it's a tone like any other, and no filter can find it. It has to go before samples are dropped.`;
        }
        return true;
      },
      hints: ['11000 at a rate of 12000 is one turn minus a twelfth: it lands on 1000, on top of the tone.', 'Filter x first, at 48000, then keep every fourth sample of the filtered sound.', '<code>let h = sincLowpass(129, 5400, 48000)</code>, <code>let clean = filter(h, [1], x)</code>, then <code>y[n] = clean[n * 4]</code>.'],
      solution: DROP + DROP_USE,
    },
    {
      say: `<p>One in four was easy. What about a 44100 recording in a 48000 project? Every output sample needs the sound
        <i>between</i> two input samples. A straight line between the neighbours is quick and dulls the highs.</p>
        <p>There is an exact answer. Samples of a sound with nothing above Nyquist decide the whole curve between them:
        put a <b>sinc</b> on every sample, as tall as the sample, and add them up. A sinc is 1 at its own sample
        and 0 at all the others, so nobody disturbs anybody. A real one is cut off by a window, as in your FIR
        filters. Here it reaches 16 zero crossings each way.</p>
        <p>Going <i>down</i> in rate the same kernel is stretched (<code>cut</code> below 1), which makes it the low-pass
        you just learned to put first.</p>`,
      task: `Write the line in the middle: each input sample <code>j</code> adds itself times the kernel, taken at the distance from <code>j</code> to <code>t</code>. Compare the two printed levels.`,
      code: gap(SINC, `      y[n] += x[j] * kernel(t - j, cut)`, `      // your turn: add x[j]'s part to y[n]`) + SINC_USE,
      check: r => {
        const bad = ran(r); if (bad) return bad;
        for (const [f, a, b] of [[15000, 44100, 48000], [3000, 48000, 44100], [1000, 22050, 48000]]) {
          const got = r.call('convert', sine(f, 6000, 0.5, a), a, b);
          if (got.error) return got.error;
          const y = got.value;
          if (!D.isList(y) || !y.length) return 'convert( ) should give back a list of samples.';
          const l = inside(y, f, b);
          if (!near(l, 0.5, 0.01)) return `A ${f} Hz sine at 0.5, converted from ${a} to ${b}, comes out at ${fmt(l)}. Each x[j] counts for kernel(t - j, cut).`;
        }
        const down = inside(r.call('convert', sine(20000, 6000), 48000, 32000).value, 12000, 32000);
        return down < 0.01 ? true : `From 48000 to 32000 a sine at 20000 Hz should vanish; it folds to 12000 at ${fmt(down)}. Hand the kernel \`cut\` as well.`;
      },
      hints: ['The distance is <code>t - j</code>: how far the reading point is from sample j.', '<code>y[n] += x[j] * kernel(t - j, cut)</code>'],
      solution: SINC + SINC_USE,
    },
    {
      say: `<p>The straight line lost over 3 dB at 15000 Hz and left a ghost. Real converters are your loop with the kernel's values worked out
        beforehand and kept in a table; look for the word <b>polyphase</b>.</p>
        <p>Folding also happens where nobody changes the rate. Clip a sine and it grows harmonics: 3, 5, 7, 9 times the
        note. For a note on 5000 Hz the seventh is 35000, over Nyquist. It has nowhere to go, so it folds to 13000, which isn't in
        tune with anything. That's the glassy whistle of cheap distortion.</p>
        <p>The cure is <b>oversampling</b>: go to four times the rate, clip there, where 35000 is a legal
        frequency, and come back down through a low-pass. The lab lends <code>upsample(x, 4)</code> and <code>decimate(x, 4)</code>.</p>`,
      task: `Rewrite <code>drive(x)</code> so that it clips at four times the rate. Harmonic 3 should stay where it is, the two folded ones should drop by 30 dB and more.`,
      code: gap(DRIVE, `  let fast = upsample(x, 4)               // now at 192000
  fast = fast.map(clip)
  return decimate(fast, 4)`, `  // your turn: up, clip, down
  return x.map(clip)`) + DRIVE_USE,
      check: r => {
        const bad = ran(r); if (bad) return bad;
        const x = sine(5000, 24000, 1), got = r.call('drive', x);
        if (got.error) return got.error;
        const y = got.value;
        if (!D.isList(y) || Math.abs(y.length - 24000) > 10) return `drive( ) should give back as many samples as it got (24000); it gave ${D.isList(y) ? y.length : 'no list'}. After clipping, come down again with decimate(…, 4).`;
        const h1 = dbOf(inside(y, 5000, SR)), h3 = dbOf(inside(y, 15000, SR)), f7 = dbOf(inside(y, 13000, SR)), f9 = dbOf(inside(y, 3000, SR));
        if (Math.abs(h1 - 2) > 1) return `The note itself should be at about 2 dB, clipped; it is at ${fmt(h1)}.`;
        if (Math.abs(h3 + 8.2) > 1.5) return `Harmonic 3, at 15000 Hz, should be at about -8 dB; it is at ${fmt(h3)}. The clipping has to happen, between the two.`;
        return f7 < -45 && f9 < -45 ? true : `The folded harmonics are still loud: ${fmt(f7)} dB at 13000 and ${fmt(f9)} dB at 3000. Clip the upsampled sound, not x.`;
      },
      hints: ['Three moves: <code>upsample</code>, then <code>.map(clip)</code>, then <code>decimate</code>.', '<code>return decimate(upsample(x, 4).map(clip), 4)</code>'],
      solution: DRIVE + DRIVE_USE,
    },
    {
      say: `<p>The last one <i>moves</i> frequencies on purpose. A pitch shifter multiplies them, so 200, 400, 600 stays a chord of
        harmonics. A <b>frequency shifter</b> adds: up by 50 gives 250, 450, 650, and those are harmonics of nothing you
        hear as the note. It sounds like struck metal, and when the shift is under 1 Hz, like a slow phaser.</p>
        <p>Multiply by a cosine and you get the sums <i>and</i> the differences: a ring modulator, which is what the code
        does now. To get one side only, make each sample an <b>arrow</b> first. Take the FFT, drop the mirror half, double the rest, and
        come back. Every sine is now an arrow going round one way (this is the <b>analytic signal</b>, and its vertical part is the
        <b>Hilbert transform</b> of x). Give all arrows an extra turn and every frequency goes up by the same amount.</p>`,
      task: `Turn the arrow (re, im) by the angle <code>turn</code> and keep its horizontal part: <code>re · cos − im · sin</code>.`,
      code: gap(SHIFT, `    y[n] = z.re[n] * Math.cos(turn) - z.im[n] * Math.sin(turn)`, `    // (your turn: the second half is missing)
    y[n] = z.re[n] * Math.cos(turn)`) + SHIFT_USE,
      check: r => {
        const bad = ran(r); if (bad) return bad;
        for (const [f, hz] of [[1000, 300], [440, 50], [2000, -500]]) {
          const got = r.call('shift', sine(f, 24000), hz);
          if (got.error) return got.error;
          const y = got.value;
          if (!D.isList(y) || y.length !== 24000) return 'shift( ) should give back as many samples as it got.';
          const up = inside(y, f + hz, SR), other = inside(y, f - hz, SR);
          if (other > 0.02 && up < 0.02) return `shift(${f} Hz, ${hz}) went the wrong way, to ${f - hz} Hz. Check the sign between the two halves.`;
          if (other > 0.02) return `shift(${f} Hz, ${hz}) gives ${f + hz} Hz at ${fmt(up)}, and also ${f - hz} Hz at ${fmt(other)}. That is still a ring modulator: take z.im[n] times the sine away.`;
          if (!near(up, 0.5, 0.02)) return `The strength at ${f + hz} Hz is ${fmt(up)}; it went in at 0.5.`;
        }
        return true;
      },
      hints: ['Turning an arrow is on the maths route: new horizontal = re · cos − im · sin.', '<code>y[n] = z.re[n] * Math.cos(turn) - z.im[n] * Math.sin(turn)</code>'],
      solution: SHIFT + SHIFT_USE,
    },
    {
      say: `<p>You now own four ways to read between samples: nearest, straight line, a curve through four points (cubic) and the
        sinc. More work each time.</p>`,
      quiz: { q: 'A delay whose time the player bends by hand, so the read position glides, eight taps in stereo, live. How do you read between samples?',
        options: ['A cubic through four points', 'The 33-point sinc: it measured best', 'The nearest sample: the glide hides it', 'Oversample the whole delay eight times and use straight lines'], answer: 0,
        why: 'Yes. A handful of multiplications per read, and much less dulling than a straight line. The sinc would be right for converting a file once, where nobody waits. While the player is bending the pitch, nobody can hear what it would add.',
        wrong: { 1: 'It did, and it costs 33 reads and kernels for each of 16 readers at every sample, plus 16 samples of extra delay. Keep it for converting files.', 2: 'The read position jumps by a whole sample every so often, and each jump is a small click. On a glide that is a buzz.', 3: 'That would sound fine. It also holds eight times the memory, and runs filters at 384000 a second, to mend something a cubic mends for nearly nothing.' } },
    },
  ],
  outro: `Low-pass before you drop, sinc for files, oversample where you bend the wave. The lab lends <code>alias</code>, <code>decimate</code>, <code>upsample</code>, <code>resample(x, ratio)</code>, <code>analytic</code> and <code>freqShift</code>.`,
};
