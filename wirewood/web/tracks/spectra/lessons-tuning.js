// tuning and the ear: beats and cents, scales from ratios over a hum, difference tones and how to aim them,
// a stair that never ends, and a small study that uses all of it. Checks measure pitches, never code text.
import * as D from './dsp.js';
import { ran, agrees, near, fmt, gap, listIs } from './checks.js';

const SR = 48000, TAU = 2 * Math.PI;
const cents = (a, b) => 1200 * Math.log2(b / a);
const pairOf = (f1, f2, sec = 0.5) => Float64Array.from({ length: sec * SR }, (_, n) => 0.5 * Math.sin(TAU * f1 * n / SR) + 0.5 * Math.sin(TAU * f2 * n / SR));
const bend = x => x.map(v => v + v * v + v * v * v);
const num = (want, tol, say) => v => (typeof v === 'number' && near(v, want, tol) ? true : say(v));

// ---------------------------------------------------------------- beats

const CENTS = `function cents(a, b) {
  return 1200 * Math.log2(b / a)
}
`;
const CENTS_USE = `
print('an octave:', cents(220, 440))
print('220 to 330:', cents(220, 330))
print('440 to 442:', cents(440, 442))
`;
const RATE = `function beatRate(x) {
  let y = x.map(v => v * v)
  let best = 0, top = 0
  for (let f = 0.5; f <= 10; f += 0.5) {
    let s = strength(y, f)
    if (s > top) {
      top = s
      best = f
    }
  }
  return best
}
`;
const RATE_USE = `
let x = new Float64Array(2 * SR)
for (let n = 0; n < x.length; n++) {
  x[n] = 0.2 * Math.sin(2 * Math.PI * 220 * n / SR)
  x[n] += 0.2 * Math.sin(2 * Math.PI * 224 * n / SR)
}
print('beats a second:', beatRate(x))
show(x)
play(x)
`;
const TUNE = `function tune(beats, start) {
  let d = beats(start)
  if (beats(start + d) < 0.001) return start + d
  return start - d
}
`;
const TUNE_USE = `
// a string at a pitch you can't see; beats(f) counts
// the beats when you play f beside it
let secret = 218.5
let beats = f => Math.abs(f - secret)
print('found:', tune(beats, 220))
`;
const EVEN = `function scale(base) {
  let out = []
  for (let i = 0; i <= 12; i++) {
    out.push(base * Math.pow(2, i / 12))
  }
  return out
}
`;
const EVEN_USE = `
let s = scale(220)
for (let i = 1; i <= 12; i++) {
  print(i, s[i], 'step in cents:', 1200 * Math.log2(s[i] / s[i - 1]))
}
let x = new Float64Array(13 * 7200)
for (let n = 0; n < x.length; n++) {
  let f = s[Math.floor(n / 7200)], t = (n % 7200) / 7200
  x[n] = 0.2 * Math.sin(Math.PI * t) * Math.sin(2 * Math.PI * f * n / SR)
}
play(x)
`;

export const beats = {
  id: 'beats', title: 'two notes that argue', minutes: 24, bench: 'lab',
  chapter: 'tuning and the ear',
  chapterNote: 'Pitch as numbers and as something heard: beats, scales made of ratios, tones that only a bent path adds, a stair that climbs for ever, and a study that uses them all.',
  blurb: 'cents, beats, and tuning a string without seeing its pitch',
  steps: [
    {
      say: `<p>From 100 to 200 Hz is an octave, and so is 1000 to 2000. The ear compares pitches by <b>ratio</b>, so a difference
        in hertz says little about how far apart two notes sound.</p>
        <p>The unit for that is the <b>cent</b>. An octave is 1200 of them, and a piano's half step is 100. Doubling is one step of
        <code>Math.log2</code>, so the distance from a to b is 1200 times log2 of b / a.</p>`,
      task: 'Write <code>cents(a, b)</code>. Going down should give a negative number.',
      code: gap(CENTS, '  return 1200 * Math.log2(b / a)', '  // your turn\n  return b - a') + CENTS_USE,
      check: r => agrees(r, 'cents', [[100, 200], [440, 220], [300, 450], [50, 51]].map(([a, b]) => ({ args: [a, b],
        test: num(cents(a, b), 0.01, v => `From ${a} to ${b} Hz is ${fmt(cents(a, b))} cents; yours says ${fmt(v)}.`) }))),
      hints: ['b / a is the ratio. <code>Math.log2(2)</code> is 1, and that should become 1200.', '<code>return 1200 * Math.log2(b / a)</code>'],
      solution: CENTS + CENTS_USE,
    },
    {
      say: `<p>Play 220 and 224 Hz together. You hear one note that swells and fades four times a second: the waves drift in and out
        of step. Those are <b>beats</b>, and there are as many each second as the two differ in hertz.</p>
        <p>To count them, look for 4 Hz. But a spectrum of the mix has lines at 220 and 224 and nothing at 4. Squaring every
        sample first turns loudness into something the spectrum can see. Then the swelling is a line of its own. Two seconds of sound tell half-hertz steps apart.</p>`,
      task: 'Finish <code>beatRate(x)</code>: square the samples into <code>y</code>, try each rate from 0.5 to 10 Hz with <code>strength(y, f)</code>, and give back the strongest.',
      code: gap(RATE, `  let y = x.map(v => v * v)
  let best = 0, top = 0`, `  let y = x                    // your turn: square it
  let best = 0, top = 0`).replace(`    if (s > top) {
      top = s
      best = f
    }`, '    // your turn: remember the strongest') + RATE_USE,
      check: r => agrees(r, 'beatRate', [[300, 303], [451, 446], [220, 227.5]].map(([a, b]) => ({ args: [pairOf(a, b, 2)],
        test: num(Math.abs(a - b), 0.11, v => `${a} and ${b} Hz together beat ${Math.abs(a - b)} times a second; yours counted ${fmt(v)}. Square first, then keep the f whose strength is largest.`) }))),
      hints: ['<code>x.map(v => v * v)</code>', '<code>if (s > top) { top = s; best = f }</code>'],
      solution: RATE + RATE_USE,
    },
    {
      say: `<p>You play 440 Hz beside a string and count two beats a second.</p>`,
      quiz: { q: 'What do you know about the string?', options: ['it is at 438 or at 442, and beats alone don\'t say which', 'it is at 442', 'it is two cents off', 'it is at 220, an octave below'], answer: 0,
        why: 'Beats give the size of the difference and hide its sign. Nudge your tone a little: if the beats slow down you went the right way.',
        wrong: { 1: 'It could be. 438 beats just as fast.', 2: 'Two hertz, not two cents. At 440 Hz that is about 8 cents.', 3: 'Two pure tones an octave apart don\'t beat at two a second.' } },
    },
    {
      say: `<p>That nudge is how pianos and organs were tuned long before there were meters. Your code gets a function
        <code>beats(f)</code>, which counts the beats between your tone f and a string. The string's pitch stays hidden.</p>`,
      task: 'Write <code>tune(beats, start)</code>: count at <code>start</code>, try one of the two candidates, and give back the pitch where the beats stop.',
      code: gap(TUNE, `  if (beats(start + d) < 0.001) return start + d
  return start - d`, `  // your turn: it is d above or d below
  return start`) + TUNE_USE,
      check: r => agrees(r, 'tune', [[331.25, 330], [97.5, 100], [440, 440]].map(([secret, start]) => ({ args: [f => Math.abs(f - secret), start],
        test: num(secret, 0.05, v => `A string at ${secret} Hz, starting from ${start}: you answered ${fmt(v)}. Try start + d; if it still beats, it was the other one.`) }))),
      hints: ['If <code>beats(start + d)</code> is as good as 0, that was it.', 'Otherwise it can only be <code>start - d</code>.'],
      solution: TUNE + TUNE_USE,
    },
    {
      say: `<p>Somebody built the twelve equal steps from 220 to 440 Hz. The ends are right. In between it sounds sour, and the printout shows
        steps that shrink from 133 cents to 77.</p>`,
      task: '<b>Bug hunt.</b> Repair <code>scale(base)</code> so that every step is the same size to the ear.',
      code: EVEN.replace('base * Math.pow(2, i / 12)', 'base + base * i / 12') + EVEN_USE,
      check: r => agrees(r, 'scale', [220, 100].map(b => ({ args: [b], test: listIs(Array.from({ length: 13 }, (_, i) => b * 2 ** (i / 12)), 1e-4, 'scale( )') }))),
      hints: ['The steps are equal in hertz. Which should be equal, the difference or the ratio?', 'Twelve equal ratios that together make 2: <code>base * Math.pow(2, i / 12)</code>'],
      solution: EVEN + EVEN_USE,
    },
    {
      say: `<p>Two pairs of notes are both 5 cents out. One sits near 110 Hz, the other near 1760 Hz.</p>`,
      quiz: { q: 'You have ten seconds for each and only your ears. Which do beats help you with most?', options: ['the high pair: it beats about five times a second', 'the low pair: low beats are slower, so easier to count', 'both the same: 5 cents is 5 cents', 'neither: beats need a difference of a whole half step'], answer: 0,
        why: '5 cents at 1760 Hz is 5.1 Hz. At 110 Hz it is 0.3 Hz, one swell in three seconds, so you must listen long to be sure. That is why low notes are often tuned by their upper partials.',
        wrong: { 1: 'Slow enough to miss: about one swell every three seconds.', 2: 'The interval is the same, but the beats follow hertz.', 3: 'At a half step beats are so fast that they turn into roughness.' } },
    },
  ],
  outro: 'Cents measure what you hear, and beats measure hertz. Next you leave the piano\'s twelve steps for ratios.',
};

// ---------------------------------------------------------------- hum

const FOLD = `function fold(r) {
  while (r >= 2) r = r / 2
  while (r < 1) r = r * 2
  return r
}
`;
const FOLD_USE = `
print('9/4 folds to', fold(9 / 4))
print('1/3 folds to', fold(1 / 3))
print('7 folds to', fold(7))
`;
const LATTICE = `function ratios(threes, sevens) {
  let out = []
  for (let i = 0; i <= threes; i++) {
    for (let j = 0; j <= sevens; j++) {
      out.push(fold(Math.pow(3, i) * Math.pow(7, j)))
    }
  }
  return out.sort((a, b) => a - b)
}
`;
const LATTICE_USE = `
let s = ratios(3, 1)
for (let r of s) print(r, Math.round(1200 * Math.log2(r)), 'cents')
let x = new Float64Array(s.length * 14400)
for (let n = 0; n < x.length; n++) {
  let f = 200 * s[Math.floor(n / 14400)], t = (n % 14400) / 14400
  x[n] = 0.15 * Math.sin(Math.PI * t) * Math.sin(2 * Math.PI * f * n / SR)
  x[n] += 0.1 * Math.sin(2 * Math.PI * 100 * n / SR)
}
play(x)
`;
const SNAP = `function snap(f, base, ratios) {
  let best = 0, least = Infinity
  for (let oct = 0; oct < 8; oct++) {
    for (let r of ratios) {
      let g = base * r * Math.pow(2, oct)
      let away = Math.abs(1200 * Math.log2(f / g))
      if (away < least) {
        least = away
        best = g
      }
    }
  }
  return best
}
`;
const SNAP_USE = `
print('145 Hz over a 100 Hz hum:', snap(145, 100, [1]))
print('in cents, down to 100:', 1200 * Math.log2(145 / 100))
print('in cents, up to 200:', 1200 * Math.log2(200 / 145))
`;
const OVERHUM = `function overHum(notes, mains) {
  let set = ratios(2, 1)
  return notes.map(m => {
    let f = 440 * Math.pow(2, (m - 69) / 12)
    return snap(f, mains, set)
  })
}
`;
const OVERHUM_USE = `
let line = overHum([55, 58, 62, 60, 55], 50)
print(line)
let x = new Float64Array(5 * 19200)
for (let n = 0; n < x.length; n++) {
  let f = line[Math.floor(n / 19200)], t = (n % 19200) / 19200
  x[n] = 0.15 * Math.sin(Math.PI * t) * Math.sin(2 * Math.PI * f * n / SR)
  for (let h of [2, 4, 6]) {                 // the hum's partials
    x[n] += 0.12 / h * Math.sin(2 * Math.PI * 50 * h * n / SR)
  }
}
play(x)
`;
const lattice = (a, b) => { const o = []; for (let i = 0; i <= a; i++) for (let j = 0; j <= b; j++) { let r = 3 ** i * 7 ** j; while (r >= 2) r /= 2; o.push(r); } return o.sort((x, y) => x - y); };
const snapRef = (f, base, rs) => { let best = 0, least = Infinity; for (let o = 0; o < 8; o++) for (const r of rs) { const g = base * r * 2 ** o, a = Math.abs(cents(f, g)); if (a < least) { least = a; best = g; } } return best; };

export const hum = {
  id: 'hum', title: 'in tune with the mains', minutes: 28, bench: 'lab',
  blurb: 'scales from ratios, prime by prime, laid over a 50 or 60 Hz hum',
  steps: [
    {
      say: `<p>Two notes whose frequencies are in a simple ratio share partials, so nothing beats. 3/2 is a clean fifth: every
        third partial of the lower note falls on every second one of the upper. Tuning by such whole-number ratios is called <b>just intonation</b>.</p>
        <p>Multiplying a ratio by 2 moves it an octave and keeps its name. So each ratio can be <b>folded</b> into one octave: at least 1 and less than 2.</p>`,
      task: 'Write <code>fold(r)</code>: halve or double until r is at least 1 and under 2.',
      code: gap(FOLD, `  while (r >= 2) r = r / 2
  while (r < 1) r = r * 2`, '  // your turn') + FOLD_USE,
      check: r => agrees(r, 'fold', [[2.25, 1.125], [1 / 3, 4 / 3], [7, 1.75], [2, 1], [1, 1], [0.2, 1.6]].map(([a, w]) => ({ args: [a],
        test: num(w, 1e-9, v => `fold(${fmt(a)}) should be ${fmt(w)}, and yours is ${fmt(v)}.${a === 2 ? ' 2 itself is the next octave, so it folds to 1.' : ''}`) }))),
      hints: ['Two <code>while</code> loops: one for too big, one for too small.', '<code>while (r >= 2) r = r / 2</code>'],
      solution: FOLD + FOLD_USE,
    },
    {
      say: `<p>Which ratios? Choose a few prime numbers and multiply them. With only 2 and 3 you get stacks of fifths. Add 7 and there are
        intervals no piano has: 7/4 is 969 cents, a seventh that is 31 cents flatter than the piano's. The largest prime you allow is the
        <b>prime limit</b> of the tuning.</p>`,
      task: 'Write <code>ratios(threes, sevens)</code>: every 3<sup>i</sup> × 7<sup>j</sup> with i from 0 to threes and j from 0 to sevens, folded, sorted from low to high.',
      code: FOLD + gap(LATTICE, `  for (let i = 0; i <= threes; i++) {
    for (let j = 0; j <= sevens; j++) {
      out.push(fold(Math.pow(3, i) * Math.pow(7, j)))
    }
  }`, '  // your turn: a loop in a loop\n  out.push(1)') + LATTICE_USE,
      check: r => agrees(r, 'ratios', [[1, 1], [3, 0], [2, 2]].map(a => ({ args: a, test: listIs(lattice(...a), 1e-9, `ratios(${a})`) }))),
      hints: ['Two loops, both starting at 0 and including their last number.', '<code>out.push(fold(Math.pow(3, i) * Math.pow(7, j)))</code>'],
      solution: FOLD + LATTICE + LATTICE_USE,
    },
    {
      say: `<p>Now snap any pitch to the scale. This function tries every ratio in eight octaves and keeps the nearest. With a scale of
        octaves only, over a 100 Hz hum, 145 Hz goes down to 100. Yet 145 is 643 cents above 100 and only 557 below 200.</p>`,
      task: '<b>Bug hunt.</b> The nearest is measured in the wrong unit. Repair <code>snap</code>.',
      code: SNAP.replace('Math.abs(1200 * Math.log2(f / g))', 'Math.abs(f - g)') + SNAP_USE,
      check: r => agrees(r, 'snap', [[145, 100, [1]], [290, 50, [1]], [320, 50, lattice(2, 1)], [1234, 60, lattice(1, 1)]].map(a => ({ args: a,
        test: num(snapRef(...a), 0.01, v => `${a[0]} Hz over ${a[1]} Hz should go to ${fmt(snapRef(...a))}, the nearest in cents. Yours went to ${fmt(v)}.`) }))),
      hints: ['The ear compares by ratio. Which line works out how far away g is?', '<code>let away = Math.abs(1200 * Math.log2(f / g))</code>'],
      solution: SNAP + SNAP_USE,
    },
    {
      say: `<p>Rooms already hold a drone. Transformers and lamps hum at the mains frequency and its multiples: 50 Hz in Europe and
        much of the world, 60 Hz in North America. A piece tuned to it sits in the room and doesn't argue with it.</p>`,
      task: 'Write <code>overHum(notes, mains)</code>: turn each MIDI note into hertz, 440 × 2<sup>(m − 69) / 12</sup>, and snap it to <code>ratios(2, 1)</code> over the mains.',
      code: FOLD + LATTICE + SNAP + gap(OVERHUM, `    let f = 440 * Math.pow(2, (m - 69) / 12)
    return snap(f, mains, set)`, '    // your turn\n    return mains') + OVERHUM_USE,
      check: r => agrees(r, 'overHum', [[[60, 64, 67], 50], [[57, 45, 70], 60]].map(a => ({ args: a,
        test: listIs(a[0].map(m => snapRef(D.mtof(m), a[1], lattice(2, 1))), 1e-6, `overHum([${a[0]}], ${a[1]})`) }))),
      hints: ['First the pitch in hertz, then <code>snap(f, mains, set)</code>.', '<code>let f = 440 * Math.pow(2, (m - 69) / 12)</code>'],
      solution: FOLD + LATTICE + SNAP + OVERHUM + OVERHUM_USE,
    },
    {
      say: `<p>A singer over a drone, and a pianist who changes key in every song, ask you for a tuning.</p>`,
      quiz: { q: 'What do you give them?', options: ['ratios for the drone, twelve equal steps for the pianist', 'ratios for both: they are purer', 'equal steps for both: they are the standard', 'ratios for the pianist, retuned to the average of all keys'], answer: 0,
        why: 'Over one fixed note ratios stay clean. Move the root and the same keys give other ratios, some of them sour. Equal steps make every key slightly wrong by the same amount: the fifth by only 2 cents, the third by about 14.',
        wrong: { 1: 'Pure from one root. From the next one, some fifths and thirds go sour.', 2: 'It works, but a held drone makes the 14 cents in the third easy to hear.', 3: 'An average of keys is close to what equal steps already are.' } },
    },
  ],
  outro: 'A scale is a choice of primes and a root. Now for tones that are in no scale you played.',
};

// ---------------------------------------------------------------- third

const TONES = `function tones(list) {
  let x = new Float64Array(24000)
  for (let f of list) {
    for (let n = 0; n < x.length; n++) {
      x[n] += 0.4 * Math.sin(2 * Math.PI * f * n / SR)
    }
  }
  return x
}
`;
const BEND = `function bend(x, two, three) {
  return x.map(v => v + two * v * v + three * v * v * v)
}
`;
const BEND_USE = `
let x = tones([800, 1000])
let y = bend(x, 0.5, 0.5)
for (let f of [200, 600, 800, 1000, 1200]) {
  print(f, 'Hz  before:', strength(x, f).toFixed(4), ' after:', strength(y, f).toFixed(4))
}
spectrum(mags(fft(y.slice(0, 16384))), { top: 4000 })
`;
const WHERE = `function thirds(a, b) {
  let low = Math.min(a, b), high = Math.max(a, b)
  return { square: high - low, cube: 2 * low - high }
}
`;
const WHERE_USE = `
let t = thirds(1100, 880)
print(t)
let y = bend(tones([880, 1100]), 0.5, 0.5)
print('found at', t.square, ':', strength(y, t.square))
print('found at', t.cube, ':', strength(y, t.cube))
`;
const HUNT = `let x = tones([700, 900])
let bent = bend(x, 0.6, 0)        // a small speaker, driven hard
let found = strength(bent, 200)
print('at 200 Hz:', found)
`;

export const third = {
  id: 'third', title: 'the third tone', minutes: 26, bench: 'lab',
  blurb: 'difference tones: where they come from, where they land, and whose they are',
  steps: [
    {
      say: `<p>Two flutes play high and close together, and there is a third, low note that nobody plays. Such <b>difference tones</b>, or
        combination tones, were described by musicians in the 1700s.</p>
        <p>Adding two sines makes no new frequency. Something has to <b>bend</b> the sound: let the output be a little more than
        proportional to the input. An amplifier pushed hard does it, a small speaker does it, and so does the inner ear.</p>
        <p>A bend can be written as the sample plus a bit of its square plus a bit of its cube.</p>`,
      task: 'Write <code>bend(x, two, three)</code>: each sample v becomes v + two × v² + three × v³. Compare the table before and after.',
      code: TONES + gap(BEND, 'x.map(v => v + two * v * v + three * v * v * v)', 'x.map(v => v)   // your turn') + BEND_USE,
      check: r => agrees(r, 'bend', [[[0.5, -0.5, 1], 1, 0], [[0.5, -0.5, 1], 0.2, 0.4]].map(a => ({ args: a, test: listIs(a[0].map(v => v + a[1] * v * v + a[2] * v ** 3), 1e-9, 'bend( )') }))),
      hints: ['v² is <code>v * v</code> and v³ is <code>v * v * v</code>.', '<code>v + two * v * v + three * v * v * v</code>'],
      solution: TONES + BEND + BEND_USE,
    },
    {
      say: `<p>From 800 and 1000 the bend made 200 and 600. The square gives the plain difference, high − low. It is called the
        <b>quadratic</b> difference tone. The cube gives 2 × low − high, the <b>cubic</b> one, just under the lower note.</p>`,
      task: 'Write <code>thirds(a, b)</code>, which gives back <code>{ square, cube }</code> in hertz. The two notes may come in either order.',
      code: TONES + BEND + gap(WHERE, `  let low = Math.min(a, b), high = Math.max(a, b)
  return { square: high - low, cube: 2 * low - high }`, '  // your turn\n  return { square: 0, cube: 0 }') + WHERE_USE,
      check: r => agrees(r, 'thirds', [[1000, 1200, 200, 800], [1500, 1250, 250, 1000]].map(([a, b, s, c]) => ({ args: [a, b],
        test: v => (v && near(v.square, s, 1e-6) && near(v.cube, c, 1e-6) ? true : `${a} and ${b} Hz: I expect square ${s} and cube ${c}, and got ${v ? fmt(v.square) + ' and ' + fmt(v.cube) : 'nothing'}. Sort the two notes first.`) }))),
      hints: ['<code>Math.min(a, b)</code> and <code>Math.max(a, b)</code> put them in order.', '<code>{ square: high - low, cube: 2 * low - high }</code>'],
      solution: TONES + BEND + WHERE + WHERE_USE,
    },
    {
      say: `<p>Someone wants to show that a small speaker makes a tone at 200 Hz out of 700 and 900. The program says there is as good as
        nothing there, and they conclude that difference tones are a myth.</p>`,
      task: '<b>Bug hunt.</b> They measured in the wrong place. Repair it, so that <code>found</code> is the strength of the third tone.',
      code: TONES + BEND + HUNT.replace('strength(bent, 200)', 'strength(x, 200)'),
      check: r => {
        const bad = ran(r); if (bad) return bad;
        const f = r.vars.found;
        return near(f, 0.096, 0.002) ? true : `found is ${fmt(f)}. In the plain sum it is 0, because adding makes nothing new. Look at the sound after the bend, at 900 − 700.`;
      },
      hints: ['Which list went through the speaker?', '<code>let found = strength(bent, 200)</code>'],
      solution: TONES + BEND + HUNT,
    },
    {
      say: `<p>Turn the notes down to half. The two notes halve. The square falls to a quarter and the cube to an eighth. So difference
        tones fade much faster than the notes that make them, and people are tempted to turn it up.</p>
        <p>Don't: two steady high sines are tiring and can harm your hearing long before they feel loud. Keep it at the level of a
        quiet talk, and take breaks.</p>`,
      quiz: { q: 'In a bend with equal parts of square and cube, two loud notes give 1 for the square and 0.75 for the cube. Which will a listener hear better?', options: ['the sum can\'t say: the ear isn\'t this formula', 'the square, always, because 1 is more than 0.75', 'the cube, because it is higher', 'both the same: the difference is only 2.5 dB'], answer: 0,
        why: 'The formula tells you where the tones can be, and it is right about that. How loud the ear makes them depends on the pitches, their ratio and the listener. The cubic one is often easy to hear when the notes are close and weakens as they move apart.',
        wrong: { 1: 'True for this formula. Measured ears don\'t follow its ranking.', 2: 'Height alone doesn\'t decide it.', 3: 'For one bend on paper. Ears differ from it, and from each other.' } },
    },
    {
      say: `<p>You hear a third tone from two notes. You want to know if it is made in your ear or in the equipment.</p>`,
      quiz: { q: 'What is the best test?', options: ['give each note its own amplifier and speaker, and see if the tone is still there', 'play both through one better speaker', 'record it with a phone and look at the spectrum', 'turn both up until it is clear'], answer: 0,
        why: 'Then no single device ever carries both notes, so no device can bend them together. What is left is made in the ear (at quiet levels air adds next to nothing).',
        wrong: { 1: 'Better, but both notes still share one path, so you can\'t be sure.', 2: 'The phone\'s microphone and input bend too, so it can show a tone of its own.', 3: 'More level means more bend everywhere, and it is bad for your ears.' } },
    },
  ],
  outro: 'Sums are innocent, bends make new tones, and you know where they land. Next: choose where.',
};

// ---------------------------------------------------------------- backwards

const SOLVE = `function primaries(q, c) {
  return [q + c, 2 * q + c]
}
`;
const SOLVE_USE = `
let [a, b] = primaries(220, 660)
print('play', a, 'and', b)
print('the square gives', b - a, ' the cube gives', 2 * a - b)
`;
const RATIO = `function lowestCube(q, limit) {
  return q * (2 - limit) / (limit - 1)
}
`;
const RATIO_USE = `
let q = 200, c = lowestCube(q, 1.2)
let [a, b] = primaries(q, c)
print('cube', c, ' play', a, 'and', b, ' ratio', b / a)
`;
const CUBEHUNT = `// the upper note stays at 1500; which lower note
// puts the cube at c?
function lower(c, high) {
  return (c + high) / 2
}
for (let c of [900, 1000, 1125]) {
  let a = lower(c, 1500)
  print('wanted', c, ' got', 2 * a - 1500)
}
`;
const HIDDEN = `function hidden(melody, keep, seconds) {
  let N = Math.round(seconds * SR)
  let x = new Float64Array(melody.length * N)
  for (let i = 0; i < melody.length; i++) {
    let high = keep + melody[i]
    for (let n = 0; n < N; n++) {
      let edge = Math.min(1, n / 480, (N - n) / 480)
      let a = Math.sin(2 * Math.PI * keep * n / SR)
      let b = Math.sin(2 * Math.PI * high * n / SR)
      x[i * N + n] = 0.2 * edge * (a + b)
    }
  }
  return x
}
`;
const HIDDEN_USE = `
let x = hidden([220, 260, 330, 290, 220], 1300, 0.5)
let bent = x.map(v => v + v * v)
gram(stft(bent, 4096, 2048), { top: 2000 })
play(x)
`;

/** is each note of melody absent from x and present in the bent x? */
function melodyHidden(x, melody, sec) {
  const N = Math.round(sec * SR), from = i => Math.round(i * N + N * 0.1), to = i => Math.round(i * N + N * 0.9), y = bend(Float64Array.from(x));
  for (let i = 0; i < melody.length; i++) {
    const before = D.level(x, melody[i], SR, from(i), to(i)), after = D.level(y, melody[i], SR, from(i), to(i));
    if (before > 0.002) return `Note ${i + 1}, ${fmt(melody[i])} Hz, is already in the sound itself. Play only the two high notes.`;
    if (!(after > 0.005)) return `After a bend I look for note ${i + 1} at ${fmt(melody[i])} Hz and don't find it. The upper note should be that many hertz above the lower.`;
  }
  return true;
}

export const backwards = {
  id: 'backwards', title: 'a tune nobody plays', minutes: 28, bench: 'lab',
  blurb: 'solve for the notes that make the difference tones you want',
  steps: [
    {
      say: `<p>Forwards it was two subtractions: Q = high − low, C = 2 × low − high. Now you know Q and C and want the notes.</p>
        <p>Add the two lines and high drops out: Q + C = low. And high is Q above that.</p>`,
      task: 'Write <code>primaries(q, c)</code>, which gives back the list <code>[low, high]</code>.',
      code: gap(SOLVE, 'return [q + c, 2 * q + c]', 'return [c, q]   // your turn') + SOLVE_USE,
      check: r => agrees(r, 'primaries', [[200, 600], [150, 900], [333, 777]].map(([q, c]) => ({ args: [q, c],
        test: v => (D.isList(v) && near(v[1] - v[0], q, 1e-6) && near(2 * v[0] - v[1], c, 1e-6) ? true : `For Q ${q} and C ${c} your notes ${D.isList(v) ? Array.from(v, fmt).join(' and ') : v} give ${D.isList(v) ? fmt(v[1] - v[0]) + ' and ' + fmt(2 * v[0] - v[1]) : 'nothing'}.`) }))),
      hints: ['low = Q + C.', 'high = low + Q, which is 2 × Q + C: <code>return [q + c, 2 * q + c]</code>'],
      solution: SOLVE + SOLVE_USE,
    },
    {
      say: `<p>Not every answer is useful. The cubic tone weakens when the two notes move apart, so their ratio high / low should stay small. Take 1.2 as a
        working limit; it is a rule of thumb.</p>
        <p>For a wanted Q, how low may C go? Put the ratio at the limit L: (2Q + C) / (Q + C) = L, and solve for C. It comes out as
        Q × (2 − L) / (L − 1).</p>`,
      task: 'Write <code>lowestCube(q, limit)</code>, and check in the printout that the ratio is just at the limit.',
      code: SOLVE + gap(RATIO, 'return q * (2 - limit) / (limit - 1)', 'return q   // your turn') + RATIO_USE,
      check: r => agrees(r, 'lowestCube', [[200, 1.2], [100, 1.25], [300, 1.1]].map(([q, L]) => ({ args: [q, L],
        test: v => (near((2 * q + v) / (q + v), L, 1e-6) ? true : `With Q ${q} and C ${fmt(v)} the ratio is ${fmt((2 * q + v) / (q + v))}, and the limit is ${L}.`) }))),
      hints: ['Mind the brackets: both <code>(2 - limit)</code> and <code>(limit - 1)</code> need them.'],
      solution: SOLVE + RATIO + RATIO_USE,
    },
    {
      say: `<p>You can also hold one note still and move the other. Here the upper note stays at 1500 Hz and the lower should move so that the cubic tone
        plays a tune: 900, 1000, 1125. It comes out as 1800, 2000 and so on.</p>`,
      task: '<b>Bug hunt.</b> Start from C = 2 × low − high, solve it for low, and compare with the code.',
      code: CUBEHUNT.replace('(c + high) / 2', 'c + high / 2'),
      check: r => agrees(r, 'lower', [[900, 1500], [1000, 1200]].map(([c, h]) => ({ args: [c, h],
        test: v => (near(2 * v - h, c, 1e-6) ? true : `For C ${c} under ${h} Hz your lower note ${fmt(v)} gives ${fmt(2 * v - h)}.`) }))),
      hints: ['C + high = 2 × low. The half belongs to all of it.', '<code>return (c + high) / 2</code>'],
      solution: CUBEHUNT,
    },
    {
      say: `<p>Now a melody. Keep the lower note still at 1300 Hz and let the upper one be 1300 plus the melody. The square then sings the tune,
        far below anything in the file. The picture shows the sound after a bend, with the tune at the bottom.</p>`,
      task: 'In <code>hidden</code>, set <code>high</code> and write the sample: both sines, times <code>edge</code>, at 0.2.',
      code: gap(gap(HIDDEN, 'let high = keep + melody[i]', 'let high = keep   // your turn'), 'x[i * N + n] = 0.2 * edge * (a + b)', '// your turn: put them in x') + HIDDEN_USE,
      check: r => {
        const m = [250, 300, 375];
        return agrees(r, 'hidden', [{ args: [m, 1100, 0.3], test: v => {
          if (!D.isList(v) || v.length !== 3 * 14400) return `Three notes of 0.3 s are 43200 samples; I got ${D.isList(v) ? v.length : 'none'}.`;
          if (D.peakAbs(v) > 0.45) return 'Keep it at 0.2 for each note: high sines are tiring.';
          return melodyHidden(v, m, 0.3);
        } }]);
      },
      hints: ['The upper note is the melody\'s frequency above the kept one: <code>keep + melody[i]</code>', '<code>x[i * N + n] = 0.2 * edge * (a + b)</code>'],
      solution: HIDDEN + HIDDEN_USE,
    },
    {
      say: `<p>You want listeners in a room to notice the hidden tune. There is also a bass player.</p>`,
      quiz: { q: 'What helps the most?', options: ['keep the range of the tune free of other sound', 'make the two high notes much louder', 'add the tune itself, quietly, underneath', 'raise the kept note to 9000 Hz so that it is out of the way'], answer: 0,
        why: 'A difference tone is faint, so any real sound close to it covers it (that is masking). Leave its octave empty and moderate levels are enough.',
        wrong: { 1: 'It grows, but so do the discomfort and the risk. Space is cheaper than level.', 2: 'Then somebody does play it, and there is nothing left to discover.', 3: 'Few hear 9 kHz sines well, many find them unpleasant, and the effect is weaker up there.' } },
    },
  ],
  outro: 'You can now write for an instrument that exists only while two others play. The next illusion needs only a slope.',
};

// ---------------------------------------------------------------- stairs

const MISSING = `function stack(f0, from, to, shift) {
  let x = new Float64Array(24000)
  for (let h = from; h <= to; h++) {
    let f = f0 * h + shift
    for (let n = 0; n < x.length; n++) {
      x[n] += 0.1 * Math.sin(2 * Math.PI * f * n / SR)
    }
  }
  return x
}
`;
const MISSING_USE = `
let x = stack(200, 3, 6, 0)          // 600 800 1000 1200
print('strength at 200:', strength(x, 200))
print('pitch found by yin:', yin(x, SR, 60, 500).f0)
let y = stack(200, 3, 6, 40)         // every partial 40 Hz up
print('shifted, pitch by yin:', yin(y, SR, 60, 500).f0)
play([...x, ...y])
`;
const BELL = `function bell(place) {
  return 0.5 - 0.5 * Math.cos(2 * Math.PI * place)
}
`;
const STAIR = `function partials(turn) {
  let out = []
  for (let k = 0; k < 9; k++) {
    let up = k + turn - Math.floor(turn)
    out.push([30 * Math.pow(2, up), bell(up / 9)])
  }
  return out
}
`;
const STAIR_USE = `
for (let turn of [0, 0.5, 1]) {
  print('turn', turn)
  for (let [f, a] of partials(turn)) print(Math.round(f), a.toFixed(3))
}
`;
const RISE = `function rise(f0, octaves, seconds) {
  let x = new Float64Array(seconds * SR)
  let phase = 0
  for (let n = 0; n < x.length; n++) {
    let f = f0 * Math.pow(2, octaves * n / x.length)
    phase += 2 * Math.PI * f / SR
    x[n] = 0.2 * Math.sin(phase)
  }
  return x
}
`;
const RISE_USE = `
let x = rise(200, 1, 2)
print('at the end:', yin(x.slice(-4800), SR, 60, 1500).f0, 'Hz')
gram(stft(x, 2048, 512), { top: 2000 })
play(x)
`;
const ENDLESS = `function endless(seconds, perTurn) {
  let x = new Float64Array(seconds * SR)
  let phase = new Float64Array(9)
  for (let n = 0; n < x.length; n++) {
    let turn = n / SR / perTurn
    for (let k = 0; k < 9; k++) {
      let up = (k + turn) % 9
      let f = 30 * Math.pow(2, up)
      phase[k] += 2 * Math.PI * f / SR
      x[n] += 0.1 * bell(up / 9) * Math.sin(phase[k])
    }
  }
  return x
}
`;
const ENDLESS_USE = `
let x = endless(8, 4)
gram(stft(x, 4096, 1024), { top: 4000 })
play(x)
`;
const bellRef = p => 0.5 - 0.5 * Math.cos(TAU * p);

export const stairs = {
  id: 'stairs', title: 'the stair that never ends', minutes: 32, bench: 'lab',
  blurb: 'a pitch with no partial of its own, and a glide that rises for ever',
  steps: [
    {
      say: `<p>Partials at 600, 800, 1000 and 1200 Hz sound like a note at 200, though nothing is there: the <b>missing fundamental</b>. A telephone
        cuts off most voices' lowest partial, and you still hear how low somebody speaks.</p>
        <p>Is it just the difference tone from two lessons ago? Test it: move every partial up by 40 Hz. The differences stay 200.</p>`,
      task: 'Write <code>stack(f0, from, to, shift)</code>: sines at f0 × h + shift for h from <code>from</code> to <code>to</code>, each at 0.1. Then compare the two pitches.',
      code: gap(MISSING, `    let f = f0 * h + shift
    for (let n = 0; n < x.length; n++) {
      x[n] += 0.1 * Math.sin(2 * Math.PI * f * n / SR)
    }`, '    // your turn') + MISSING_USE,
      check: r => agrees(r, 'stack', [[200, 3, 6, 0], [100, 4, 7, 30]].map(a => ({ args: a, test: v => {
        if (!D.isList(v) || v.length !== 24000) return 'stack( ) should give back its 24000 samples.';
        for (let h = a[1] - 1; h <= a[2] + 1; h++) {
          const s = D.strength(v, a[0] * h + a[3]), want = h >= a[1] && h <= a[2] ? 0.1 : 0;
          if (!near(s, want, 0.004)) return `stack(${a.join(', ')}) has ${fmt(s)} at ${a[0] * h + a[3]} Hz; I expected ${want}.`;
        }
        return true;
      } }))),
      hints: ['The frequency of partial h is <code>f0 * h + shift</code>.', 'Inside a loop over n: <code>x[n] += 0.1 * Math.sin(2 * Math.PI * f * n / SR)</code>'],
      solution: MISSING + MISSING_USE,
    },
    {
      say: `<p>The pitch moved to about 209, while the difference stayed 200. Listeners report the same kind of shift.</p>`,
      quiz: { q: 'So what does the ear seem to do?', options: ['it looks for the one note whose partials fit best', 'it hears the difference tone', 'it hears the lowest partial, 640 Hz', 'it averages the partials'], answer: 0,
        why: '640, 840, 1040 and 1240 are close to partials 3 to 6 of something near 209. A difference tone would have stayed at 200. Both effects are real, and they are different things.',
        wrong: { 1: 'That one stays at 200 when everything shifts by the same amount.', 2: 'You can pick it out if you try, but the note as a whole is far lower.', 3: 'The average is near 940 Hz.' } },
    },
    {
      say: `<p>Now the stair. Stack nine sines an octave apart, loud in the middle and silent at both ends. When all of them have climbed one octave the
        picture is the same as at the start: the top one faded out, a new one faded in below. Roger Shepard made such tones in 1964.</p>
        <p>The loudness is a <b>bell</b> that stays put: <code>bell(place)</code> is 0 at place 0, 1 in the middle, 0 at place 1.</p>`,
      task: 'In <code>partials(turn)</code>, partial k sits <code>up</code> octaves above 30 Hz: k plus the part of the turn after the point. Push <code>[frequency, bell(up / 9)]</code>.',
      code: BELL + gap(STAIR, `    let up = k + turn - Math.floor(turn)
    out.push([30 * Math.pow(2, up), bell(up / 9)])`, '    // your turn\n    out.push([30, 0])') + STAIR_USE,
      check: r => agrees(r, 'partials', [0, 0.25, 1, 2.5].map(t => ({ args: [t], test: v => {
        if (!D.isList(v) || v.length !== 9) return 'I want nine [frequency, level] pairs.';
        for (let k = 0; k < 9; k++) {
          const up = k + t % 1, p = v[k] || [];
          if (!near(p[0], 30 * 2 ** up, 0.01)) return `At turn ${t}, partial ${k} should be at ${fmt(30 * 2 ** up)} Hz and is at ${fmt(p[0])}.`;
          if (!near(p[1], bellRef(up / 9), 1e-4)) return `At turn ${t}, partial ${k} should have level ${fmt(bellRef(up / 9))} and has ${fmt(p[1])}.`;
        }
        return true;
      } }))),
      hints: ['The part after the point: <code>turn - Math.floor(turn)</code>', '<code>out.push([30 * Math.pow(2, up), bell(up / 9)])</code>'],
      solution: BELL + STAIR + STAIR_USE,
    },
    {
      say: `<p>To glide you need one sine whose pitch moves. This one should go from 200 to 400 Hz in two seconds. The picture shows it shooting well past 400.</p>
        <p><code>Math.sin(2 * Math.PI * f * n / SR)</code> is right only for a fixed f. If f changes, the whole past is recounted at the new
        frequency. A moving sine must <b>add up</b> its angle, a little for every sample.</p>`,
      task: '<b>Bug hunt.</b> Repair <code>rise</code> with a running <code>phase</code>.',
      code: RISE.replace('    phase += 2 * Math.PI * f / SR\n', '').replace('Math.sin(phase)', 'Math.sin(2 * Math.PI * f * n / SR)') + RISE_USE,
      check: r => agrees(r, 'rise', [[200, 1, 1], [300, 2, 1]].map(a => ({ args: a, test: v => {
        if (!D.isList(v) || v.length < SR) return 'rise( ) should give back its samples.';
        let up = 0; const from = SR - 4800;
        for (let n = from + 1; n < SR; n++) if (v[n - 1] < 0 && v[n] >= 0) up++;
        const want = a[0] * 2 ** (a[1] * 0.95);
        return near(up * 10, want, want * 0.03) ? true : `rise(${a.join(', ')}) should be near ${Math.round(want)} Hz in its last tenth of a second; I count ${up * 10}.`;
      } }))),
      hints: ['Before the sine: <code>phase += 2 * Math.PI * f / SR</code>', 'and then only <code>Math.sin(phase)</code>.'],
      solution: RISE + RISE_USE,
    },
    {
      say: `<p>All together: nine rising sines under a bell that stands still, each with its own phase. A partial that reaches the top starts again at the
        bottom. That is what <code>% 9</code> does, and nobody hears it because the bell is 0 there.</p>
        <p>As a glide this is called a <b>Shepard-Risset glissando</b>, after Jean-Claude Risset too.</p>`,
      task: 'Write the inner loop: <code>up</code>, the frequency, the running phase, and add 0.1 × bell × sine to x[n].',
      code: BELL + gap(ENDLESS, `      let up = (k + turn) % 9
      let f = 30 * Math.pow(2, up)
      phase[k] += 2 * Math.PI * f / SR
      x[n] += 0.1 * bell(up / 9) * Math.sin(phase[k])`, '      // your turn') + ENDLESS_USE,
      check: r => {
        const got = agrees(r, 'endless', [{ args: [3, 1], test: v => (D.isList(v) && v.length === 3 * SR && D.rms(v) > 0.02 ? true : 'endless(3, 1) should give back three seconds of sound.') }]);
        if (got !== true) return got;
        const x = r.call('endless', 3, 1).value;
        for (const [t, k] of [[0.5, 3], [0.5, 5], [1.5, 4], [2.25, 4]]) {
          const f = 30 * 2 ** (k + t % 1), a = D.level(x, f, SR, t * SR - 1200, t * SR + 1200), b = D.level(x, f * 1.3, SR, t * SR - 1200, t * SR + 1200);
          if (!(a > 0.02 && a > 3 * b)) return `At ${t} s I look for a partial near ${Math.round(f)} Hz and find ${fmt(a)}. All nine should climb one octave in perTurn seconds.`;
        }
        const jump = Math.max(...Array.from({ length: 200 }, (_, i) => Math.abs(x[SR - 100 + i] - x[SR - 101 + i])));
        if (jump > 0.12) return 'There is a click where a turn ends. Each partial keeps its own phase, and at the top the bell should be 0.';
        const a = D.rms(x, 0.3 * SR, 0.8 * SR), b = D.rms(x, 2.3 * SR, 2.8 * SR);
        return near(a / b, 1, 0.1) ? true : 'The level changes from one turn to the next. The bell belongs to the place, up / 9.';
      },
      hints: ['<code>let up = (k + turn) % 9</code>, then <code>30 * Math.pow(2, up)</code>', '<code>phase[k] += 2 * Math.PI * f / SR</code>', '<code>x[n] += 0.1 * bell(up / 9) * Math.sin(phase[k])</code>'],
      solution: BELL + ENDLESS + ENDLESS_USE,
    },
  ],
  outro: 'Every partial rises and the whole stays where it is. All that is left is to make something with it.',
};

// ---------------------------------------------------------------- study

const OFF = `function offGrid(notes, root, set) {
  return notes.filter(note => {
    let r = fold(note.hz / root)
    let least = Infinity
    for (let s of [...set, 2]) {
      least = Math.min(least, Math.abs(1200 * Math.log2(r / s)))
    }
    return least > 1
  })
}
`;
const OFF_USE = `
let root = 55, set = ratios(2, 1)
let notes = [
  { at: 0, dur: 4, hz: 55 }, { at: 0, dur: 2, hz: 165 },
  { at: 1, dur: 2, hz: 192.5 }, { at: 2, dur: 2, hz: 200 },
]
print('out of tune:', offGrid(notes, root, set))
`;
const RENDER = `function render(notes, seconds) {
  let x = new Float64Array(seconds * SR)
  for (let { at, dur, hz, amp = 0.1 } of notes) {
    let from = Math.round(at * SR), N = Math.round(dur * SR)
    for (let n = 0; n < N && from + n < x.length; n++) {
      let edge = Math.min(1, n / 2400, (N - n) / 2400)
      x[from + n] += amp * edge * Math.sin(2 * Math.PI * hz * n / SR)
    }
  }
  return x
}
`;
const RENDER_USE = `
let x = render([
  { at: 0, dur: 3, hz: 110 },
  { at: 0.5, dur: 1, hz: 165, amp: 0.05 },
  { at: 1.5, dur: 1, hz: 192.5, amp: 0.05 },
], 3)
show(x)
play(x)
`;
const PAIRS = `function pairs(melody, keep, at, dur) {
  let out = []
  for (let i = 0; i < melody.length; i++) {
    let when = at + i * dur
    out.push({ at: when, dur, hz: keep, amp: 0.12 })
    out.push({ at: when, dur, hz: keep + melody[i], amp: 0.12 })
  }
  return out
}
`;
const PAIRS_USE = `
let x = render(pairs([275, 330, 385], 1320, 0, 0.8), 2.4)
let bent = x.map(v => v + v * v)
gram(stft(bent, 4096, 2048), { top: 2000 })
play(x)
`;
const STUDY_USE = `
print('hidden melody:', melody)
gram(stft(x, 4096, 2048), { top: 2000 })
play(x)
`;
const TOOLS = FOLD + LATTICE + SNAP;
const foldRef = r => { while (r >= 2) r /= 2; while (r < 1) r *= 2; return r; };
const offBy = (hz, root, set) => Math.min(...[...set, 2].map(s => Math.abs(cents(s, foldRef(hz / root)))));

export const study = {
  id: 'study', title: 'capstone: a tuned study', minutes: 40, bench: 'lab',
  blurb: 'a drone, a scale of ratios and a melody that isn\'t in the file, with proof',
  steps: [
    {
      say: `<p>Twelve seconds of music that can prove what it claims. The claims: every note belongs to one scale of ratios over 55 Hz, and there is a melody
        that isn't in the file.</p>
        <p>First a judge for the scale. Each note is <code>{ at, dur, hz }</code>. Fold hz / root, and measure how many cents it is from the nearest
        ratio. Take 2 along with the set, or a note a hair below the octave looks 1200 cents out.</p>`,
      task: 'Write <code>offGrid(notes, root, set)</code>: give back the notes that are more than 1 cent from every ratio.',
      code: FOLD + LATTICE + gap(OFF, `    let least = Infinity
    for (let s of [...set, 2]) {
      least = Math.min(least, Math.abs(1200 * Math.log2(r / s)))
    }
    return least > 1`, '    // your turn\n    return true') + OFF_USE,
      check: r => {
        const set = [1, 1.25, 1.5], notes = [100, 125, 300, 151, 199.99, 50, 63].map(hz => ({ hz }));
        return agrees(r, 'offGrid', [{ args: [notes, 100, set], test: v => {
          if (!Array.isArray(v)) return 'Give back a list of notes: notes.filter(...) does that.';
          const got = v.map(n => n.hz).join(', ');
          return got === '151, 63' ? true : `Over 100 Hz with 1, 5/4 and 3/2, only 151 and 63 are out. Yours says: ${got || 'none'}.`;
        } }]);
      },
      hints: ['Go through <code>[...set, 2]</code> and keep the smallest distance in cents.', '<code>Math.abs(1200 * Math.log2(r / s))</code>, and at the end <code>return least > 1</code>'],
      solution: FOLD + LATTICE + OFF + OFF_USE,
    },
    {
      say: `<p>Next the player. A note that starts at full strength clicks, and a click is a bit of every frequency, so the edges take 2400 samples
        (a twentieth of a second) to rise and to fall.</p>`,
      task: 'In <code>render</code>, work out <code>edge</code> and <b>add</b> the note into x. Notes may overlap.',
      code: gap(RENDER, `      let edge = Math.min(1, n / 2400, (N - n) / 2400)
      x[from + n] += amp * edge * Math.sin(2 * Math.PI * hz * n / SR)`, '      // your turn') + RENDER_USE,
      check: r => agrees(r, 'render', [{ args: [[{ at: 0, dur: 1, hz: 200 }, { at: 0.5, dur: 1, hz: 300, amp: 0.2 }], 2], test: v => {
        if (!D.isList(v) || v.length !== 2 * SR) return 'render(notes, 2) should give back two seconds.';
        const a = D.level(v, 200, SR, 0.55 * SR, 0.9 * SR), b = D.level(v, 300, SR, 0.55 * SR, 0.9 * SR);
        if (!near(a, 0.1, 0.01) || !near(b, 0.2, 0.01)) return `Where two notes overlap I expect 0.1 at 200 Hz and 0.2 at 300; I measure ${fmt(a)} and ${fmt(b)}. Use += .`;
        if (D.peakAbs(v.slice(0, 240)) > 0.02 || D.peakAbs(v.slice(1.5 * SR - 240, 1.5 * SR)) > 0.04) return 'The edges are still abrupt. In the first 2400 samples edge grows from 0 to 1, and in the last 2400 it goes back.';
        return D.peakAbs(v.slice(1.5 * SR + 10)) < 1e-9 ? true : 'There is sound after the last note.';
      } }]),
      hints: ['<code>Math.min(1, n / 2400, (N - n) / 2400)</code> does both edges at once.', '<code>x[from + n] += amp * edge * Math.sin(…)</code>'],
      solution: RENDER + RENDER_USE,
    },
    {
      say: `<p>The hidden melody, as notes this time: for each of its notes two high ones, the kept one and the one that is melody[i] above it.</p>`,
      task: 'Write <code>pairs(melody, keep, at, dur)</code>. Every note of the melody becomes two notes at amp 0.12, one after the other from <code>at</code>.',
      code: RENDER + gap(PAIRS, `    let when = at + i * dur
    out.push({ at: when, dur, hz: keep, amp: 0.12 })
    out.push({ at: when, dur, hz: keep + melody[i], amp: 0.12 })`, '    // your turn') + PAIRS_USE,
      check: r => agrees(r, 'pairs', [{ args: [[200, 250], 1000, 3, 0.5], test: v => {
        if (!Array.isArray(v) || v.length !== 4) return `Two melody notes make four notes; I got ${Array.isArray(v) ? v.length : 'no list'}.`;
        const got = v.map(n => `${fmt(n.at)}:${fmt(n.hz)}`).sort().join(' ');
        if (got !== '3.5:1000 3.5:1250 3:1000 3:1200') return `I expected 1000 with 1200 at 3 s, and 1000 with 1250 at 3.5 s. I got ${got}.`;
        return v.every(n => near(n.amp, 0.12, 1e-9) && near(n.dur, 0.5, 1e-9)) ? true : 'Each should have dur and amp 0.12.';
      } }]),
      hints: ['When does note i start? <code>at + i * dur</code>', 'Two pushes: one with <code>hz: keep</code>, one with <code>hz: keep + melody[i]</code>.'],
      solution: RENDER + PAIRS + PAIRS_USE,
    },
    {
      say: `<p>Before you put it together: the kept note is 1320 Hz, and 1320 / 55 = 24, which folds to 3/2. So it is in the scale. The upper notes are 1320 + 275 = 1595 and so on.</p>`,
      quiz: { q: 'Your judge says 1595 Hz is out of tune: 1595 / 55 = 29 is no product of 2, 3 and 7. What do you do?', options: ['judge the melody and the audible low notes, and say in the text that the high carriers are free', 'snap the upper notes to the scale too', 'widen the judge to 50 cents', 'leave the judge out'], answer: 0,
        why: 'The melody is a difference. Move the upper note by 10 Hz and the melody moves by 10 Hz, which is a lot at 275. You can\'t have both, so choose and say so.',
        wrong: { 1: 'Then the differences go wrong, and those are the melody.', 2: 'A judge that accepts 50 cents accepts every note of a piano.', 3: 'It still has work to do on everything else.' } },
    },
    {
      say: `<p>Now yours. The names I look at: <code>root</code>, <code>set</code> (your ratios), <code>notes</code> (everything you play), <code>melody</code> (the hidden one, in hertz),
        <code>seconds</code>, and the sound <code>x</code>. The example is a start. Change the drone, the scale, the melody.</p>
        <ul><li>10 to 20 seconds, no louder than 0.5</li><li>a drone: a note under 200 Hz for at least 8 seconds</li>
        <li>a hidden melody of 4 notes or more, all in your scale</li><li>every note under 1000 Hz in the scale, to 1 cent</li><li>nothing in <code>notes</code> closer than 40 cents to a hidden note while it sounds</li></ul>`,
      task: 'Fill in the melody and the notes. All helpers of this chapter are above your code.',
      code: TOOLS + RENDER + PAIRS + `
let root = 55
let set = ratios(2, 1)
let melody = []        // your turn: hidden notes, in hertz
let notes = [
  { at: 0, dur: 12, hz: 110, amp: 0.08 },
  // your turn: more notes, and ...pairs(melody, 1320, 4, 1.5)
]
let seconds = 12
let x = render(notes, seconds)
` + STUDY_USE,
      check: r => {
        const bad = ran(r); if (bad) return bad;
        const { root, set, notes, melody, x } = r.vars;
        if (!D.isList(x) || !Array.isArray(notes) || !D.isList(melody) || !D.isList(set) || !(root > 0)) return 'I need root, set, notes, melody and x at the top level of your code.';
        const sec = x.length / SR;
        if (sec < 10 || sec > 20) return `It lasts ${fmt(sec)} seconds; I asked for 10 to 20.`;
        const p = D.peakAbs(x);
        if (p > 0.5) return `The peak is ${fmt(p)}. Lower some amps until it stays under 0.5.`;
        if (!notes.some(n => n.hz < 200 && n.dur >= 8)) return 'I don\'t find a drone: one note under 200 Hz with a dur of 8 or more.';
        if (melody.length < 4) return `The hidden melody has ${melody.length} notes; make it 4 or more.`;
        for (const n of [...notes.filter(n => n.hz < 1000), ...Array.from(melody, hz => ({ hz }))]) {
          const off = offBy(n.hz, root, set);
          if (!(off <= 1)) return `${fmt(n.hz)} Hz is ${fmt(off)} cents from the nearest note of your scale. snap(f, root, set) puts it right.`;
        }
        for (const hz of melody) {
          const high = notes.filter(n => n.hz >= 1000);
          const pair = high.map(a => [a, high.find(b => near(b.hz - a.hz, hz, 0.01) && near(a.at, b.at, 1e-6))]).find(q => q[1]);
          if (!pair) return `No two high notes that start together are ${fmt(hz)} Hz apart, so nobody can hear that note of the melody.`;
          const a = pair[0], t0 = (a.at + 0.1 * a.dur) * SR, t1 = (a.at + 0.9 * a.dur) * SR;
          const cover = notes.find(n => n.at < a.at + a.dur && n.at + n.dur > a.at && Math.abs(cents(n.hz, hz)) < 40);
          if (cover) return `At ${fmt(a.at)} s a note of ${fmt(cover.hz)} Hz sits on top of the hidden ${fmt(hz)}. Move one of them.`;
          const y = Float64Array.from(x.slice(t0, t1)), before = D.level(y, hz), after = D.level(y.map(v => v + v * v), hz);
          if (before > 0.004) return `${fmt(hz)} Hz is in the sound itself (${fmt(before)}), so it isn't hidden.`;
          if (!(after > 0.004)) return `After a bend I don't find ${fmt(hz)} Hz at ${fmt(a.at)} s. Are the two high notes loud enough?`;
        }
        return true;
      },
      hints: ['Make the melody from ratios, so that it can\'t be out: <code>[4, 6, 7, 6].map(h => root * h)</code>', 'Put it in with <code>...pairs(melody, 1320, 4, 1.5)</code> inside the list.', 'If a drone partial covers a hidden note, leave that partial out or move the melody an octave.'],
      solution: TOOLS + RENDER + PAIRS + `
let root = 55
let set = ratios(2, 1)
let melody = [4, 4.5, 7, 6].map(h => root * h)
let notes = [
  { at: 0, dur: 12, hz: 110, amp: 0.08 },
  { at: 0, dur: 12, hz: 165, amp: 0.05 },
  { at: 1, dur: 2.5, hz: 385, amp: 0.05 },
  ...pairs(melody, 1320, 4, 1.5),
]
let seconds = 12
let x = render(notes, seconds)
` + STUDY_USE,
    },
  ],
  outro: 'A piece with its own proof. Play it softly over two speakers, walk about, and find where the melody is clearest.',
};
