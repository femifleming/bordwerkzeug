// Chapter 3, second half: mirrors, measuring with a sweep, words that carry, and one room for one evening.
import * as A from './air.js';
import { fn, quiz, fmt, all } from './checks.js';

const lineOf = (s, L, K) => { const o = []; for (let k = -K; k <= K; k++) o.push([2 * k * L + s, Math.abs(2 * k)], [2 * k * L - s, Math.abs(2 * k - 1)]); return o; };
export const mirrors = {
  id: 'mirrors', title: 'a room of mirrors', minutes: 16, bench: 'air', blurb: 'all echoes of a box-shaped room, from copies of the source behind its walls',
  steps: [
    { say: `<p>One wall made one copy of the speaker behind it. Two walls facing each other make copies of copies, like two mirrors in a lift. For a source at s between walls at 0 and L, the copies sit at</p>
        <p><code>2 * k * L + s</code> and <code>2 * k * L - s</code></p><p>for every whole number k, also below zero. The first kind has met the walls <code>|2k|</code> times, the second <code>|2k - 1|</code> times.</p>`,
      task: 'Write <code>copies(s, L, K)</code> for k from -K to K: a list of pairs <code>[place, bounces]</code>, both kinds for each k, in that order.',
      code: `function copies(s, L, K) {
  let out = []
  for (let k = -K; k <= K; k++) {
    out.push([2 * k * L + s, 0])
  }
  return out
}

for (let c of copies(1, 5, 1)) print(c)
`,
      check: fn('copies', lineOf, [[1, 5, 1], [2, 6, 2]], 'Two pushes for each k: first + s with |2k| bounces, then - s with |2k - 1|.'),
      hints: ['Math.abs(2 * k) for the first kind.', 'out.push([2 * k * L - s, Math.abs(2 * k - 1)])'],
      solution: `function copies(s, L, K) {
  let out = []
  for (let k = -K; k <= K; k++) {
    out.push([2 * k * L + s, Math.abs(2 * k)])
    out.push([2 * k * L - s, Math.abs(2 * k - 1)])
  }
  return out
}

for (let c of copies(1, 5, 1)) print(c)
` },
    { say: `<p>In a real room there are three such lines at once: length, width, height. Every combination of a place on each is one copy, and its bounces add up. Each copy is one arrival at your ear: as late as it is far, weaker by its distance, and weaker by <code>beta</code> for every bounce. Beta is the part of the <b>pressure</b> a wall gives back.</p>`,
      task: 'The echoes in this chart die far too fast. Repair <code>arrive</code>.',
      code: `// at, ear: [x, y, z]
function arrive(at, ear, bounces, beta) {
  let d = Math.hypot(
    at[0] - ear[0], at[1] - ear[1], at[2] - ear[2])
  return { t: d / 343, gain: beta ** bounces / (d * d) }
}

function copies(s, L, K) {
  let out = []
  for (let k = -K; k <= K; k++) {
    out.push([2 * k * L + s, Math.abs(2 * k)])
    out.push([2 * k * L - s, Math.abs(2 * k - 1)])
  }
  return out
}

let room = [6, 4.2, 2.7], src = [1, 1, 1.2]
let ear = [4.4, 2.6, 1.2], t = [], dB = []
for (let [x, a] of copies(src[0], room[0], 3))
  for (let [y, b] of copies(src[1], room[1], 3))
    for (let [z, c] of copies(src[2], room[2], 3)) {
      let e = arrive([x, y, z], ear, a + b + c, 0.8)
      if (e.t < 0.08) {
        t.push(e.t * 1000)
        dB.push(20 * Math.log10(e.gain))
      }
    }
chart(t.length + ' arrivals in 80 ms', 'ms', 'dB')
plot(t, dB, '', 'dots')
`,
      check: fn('arrive', (p, e, n, b) => { const d = A.dist(p, e); return { t: d / 343, gain: b ** n / d }; }, [[[1, 1, 1], [4, 5, 1], 0, 0.8], [[1, -1, 1], [4, 3, 1], 3, 0.8]], 'Pressure halves when the distance doubles. It is the power that goes with the square.'),
      hints: ['beta ** bounces / d'], solution: '' },
    { say: `<p>Look how they crowd together. The number of copies closer than <code>c * t</code> is the volume of a ball divided by the volume of the room, since every copy belongs to one mirrored room:</p><p><code>N = 4/3 * π * (c * t)³ / V</code></p>`,
      task: 'Write <code>count(t, V)</code>, with t in seconds.',
      code: `function count(t, V) {
  return 0
}

for (let ms of [10, 50, 200, 1000])
  print(ms, 'ms:', count(ms / 1000, 68), 'arrivals')
`,
      check: fn('count', (t, V) => 4 / 3 * Math.PI * (343 * t) ** 3 / V, [[0.05, 68], [1, 5000]]), hints: ['4 / 3 * Math.PI * (343 * t) ** 3 / V'],
      solution: `function count(t, V) {
  return 4 / 3 * Math.PI * (343 * t) ** 3 / V
}

for (let ms of [10, 50, 200, 1000])
  print(ms, 'ms:', count(ms / 1000, 68), 'arrivals')
` },
    { say: `<p>By one second there would be millions. Nobody hears those as echoes, and nobody has to compute them: from some point on, noise that fades does as well. Many room programs do just that, exact mirrors at the start and smooth noise after. In <b>space</b> you will build such tails.</p>`,
      quiz: quiz('You want to know how a planned gallery will treat a string quartet: 15 by 8 m, flat walls, a curved ceiling. Which method for which question?', ['Mirrors for everything, they are exact', 'A grid for the lowest octaves, mirrors or rays for the first echoes, Sabine or Eyring for the tail', 'A grid up to 20 000 Hz, to be sure', 'Only Sabine, the rest is decoration'], 1,
        'Each method is right in its own area. Waves count when the room is small next to them, single paths count early on, and later only the average is left.',
        { 0: 'The mirrors are exact for a box with flat hard walls. A curved ceiling has no simple mirror, and at low notes walls don’t act like mirrors.', 2: 'Count the cubes: at 20 000 Hz they are under two millimetres, and there are hundreds of billions.', 3: 'One number says nothing about an echo off the back wall or a boom at 43 Hz.' }) },
  ],
};
mirrors.steps[1].solution = mirrors.steps[1].code.replace('/ (d * d)', '/ d');

const sweepRef = (f1, f2, T, sr) => { const k = Math.log(f2 / f1); return Array.from({ length: Math.round(T * sr) }, (_, i) => Math.sin(A.TAU * f1 * T / k * (Math.exp(i / sr / T * k) - 1))); };
const sweepCode = `function sweep(f1, f2, T, sr) {
  let out = [], k = Math.log(f2 / f1)
  for (let i = 0; i < T * sr; i++) {
    let t = i / sr
    let turns = f1 * T / k * (Math.exp(t / T * k) - 1)
    out.push(Math.sin(2 * Math.PI * turns))
  }
  return out
}
`;
const echoRoom = (() => { const r = A.rng(4), x = Array.from({ length: 256 }, () => r() * 2 - 1); x.length = 512; x.fill(0, 256); const h = Array(512).fill(0); h[5] = 1; h[40] = 0.5; h[90] = -0.3; return { x, h, y: x.map((_, i) => (i >= 5 ? x[i - 5] : 0) + 0.5 * (i >= 40 ? x[i - 40] : 0) - 0.3 * (i >= 90 ? x[i - 90] : 0)) }; })();
const tails = [[0.6, 0.004, 2], [1.4, 0.002, 7]].map(([T, hiss, seed]) => [A.decay(A.fakeRoom(T, 2000, 2.2, { hiss, seed })).map(v => +v.toFixed(3)), 2000]);
export const sweep = {
  id: 'sweep', title: 'measuring with a sweep', minutes: 20, bench: 'air', blurb: 'from a rising tone to the impulse response, and from there to the reverberation time',
  steps: [
    { say: `<p>Everything a room does to a sound, from one place to another, fits in one recording: the answer to a click, its <b>impulse response</b>. A real click is short, though, and drowns in the noise of the room.</p>
        <p>So we play the same frequencies one after another, in a tone that rises for some seconds, and undo the rising afterwards. All of its energy counts then. The usual one spends equal time on each octave:</p>
        <p><code>turns = f1 * T / k * (exp(t / T * k) - 1)</code>, with <code>k = ln(f2 / f1)</code></p><p><code>turns</code> is how many full waves have gone by at time t, <code>T</code> how long the sweep lasts. <code>exp</code> is <code>Math.exp</code>.</p>`,
      task: 'Finish <code>sweep(f1, f2, T, sr)</code>, where <code>sr</code> is the number of samples per second. Nothing is played: it is only a list.',
      code: `function sweep(f1, f2, T, sr) {
  let out = [], k = Math.log(f2 / f1)
  for (let i = 0; i < T * sr; i++) {
    let t = i / sr
    let turns = f1 * t
    out.push(Math.sin(2 * Math.PI * turns))
  }
  return out
}

let x = sweep(5, 80, 1, 1000)
chart('5 to 80 Hz in one second', 'seconds', '')
plot(x.map((v, i) => i / 1000), x)
`,
      check: fn('sweep', sweepRef, [[5, 80, 1, 200], [20, 400, 0.5, 1000]], 'With f1 * t the tone never rises.', 0.02),
      hints: ['let turns = f1 * T / k * (Math.exp(t / T * k) - 1)'],
      solution: sweepCode + `
let x = sweep(5, 80, 1, 1000)
chart('5 to 80 Hz in one second', 'seconds', '')
plot(x.map((v, i) => i / 1000), x)
` },
    { say: `<p>In the spectrum a room <b>multiplies</b>: what comes out is what went in, times the room, for each frequency. So divide. Each value is a complex number, a pair (re, im), and dividing Y by X goes like this:</p>
        <p><code>re = (Yr * Xr + Yi * Xi) / (Xr² + Xi²)</code><br><code>im = (Yi * Xr - Yr * Xi) / (Xr² + Xi²)</code></p>
        <p>Where the sweep held no energy we would divide by nearly nothing, so a small number is added below the line. <code>measure(x)</code> stands for a real hall: you give it a sound and get the recording, hiss included. If <code>fft</code> is new to you: it turns a list into its spectrum and <code>ifft</code> turns it back; <b>spectra</b> builds them.</p>`,
      task: 'Finish <code>impulse(x, y)</code>. The chart should then show a click at 10 ms and two echoes after it.',
      code: sweepCode + `
function impulse(x, y) {
  let full = y.map((v, i) => i < x.length ? x[i] : 0)
  let X = fft(full), Y = fft(y), re = [], im = []
  for (let i = 0; i < y.length; i++) {
    let below = X.re[i] ** 2 + X.im[i] ** 2 + 1
    re.push(Y.re[i] / below)
    im.push(Y.im[i] / below)
  }
  return Array.from(ifft(re, im).re)
}

let x = sweep(40, 3900, 1.5, SR)
let h = impulse(x, measure(x)).slice(0, 400)
chart('the hall answers', 'ms', '')
plot(h.map((v, i) => i / SR * 1000), h)
`,
      check: r => {
        if (!r.ok) return r.error; const g = r.call('impulse', echoRoom.x, echoRoom.y); if (g.error) return g.error; if (!g.value || g.value.length !== 512) return 'impulse should give back a list as long as y.';
        const off = echoRoom.h.reduce((s, v, i) => s + (v - g.value[i]) ** 2, 0) / 1.34; if (off < 0.02) return true;
        return `I sent noise through a room with a click at sample 5 and echoes at 40 and 90. Your answer has ${fmt(g.value[5])}, ${fmt(g.value[40])} and ${fmt(g.value[90])} there; it should be 1, 0.5 and -0.3.`;
      },
      hints: ['Only the two push lines have to change.', 're: (Y.re[i] * X.re[i] + Y.im[i] * X.im[i]) / below', 'im: (Y.im[i] * X.re[i] - Y.re[i] * X.im[i]) / below'], solution: '' },
    { say: `<p>To judge the speaker without the room, keep only the part before the first echo. This is <b>windowing</b>. It has a price: in t seconds there is no room for a wave longer than t, so you know nothing below <code>1 / t</code> hertz.</p>
        <p>Speaker and microphone both stand h metres above the floor, r metres apart. The echo off the floor travels <code>sqrt(r² + (2h)²)</code>.</p>`,
      task: 'Write <code>lowest(h, r)</code>: the lowest frequency you can trust.',
      code: `function lowest(h, r) {
  let t = r / 343
  return 1 / t
}

print('at 1.2 m high, 1 m apart:', lowest(1.2, 1), 'Hz')
print('3 m up on a stand:', lowest(3, 1), 'Hz')
`,
      check: fn('lowest', (h, r) => 343 / (Math.hypot(r, 2 * h) - r), [[1.2, 1], [3, 1], [1, 2]], 't is how much later the floor arrives than the straight sound.'),
      hints: ['let t = (Math.hypot(r, 2 * h) - r) / 343'],
      solution: `function lowest(h, r) {
  let t = (Math.hypot(r, 2 * h) - r) / 343
  return 1 / t
}

print('at 1.2 m high, 1 m apart:', lowest(1.2, 1), 'Hz')
print('3 m up on a stand:', lowest(3, 1), 'Hz')
` },
    { say: `<p>For the room it is the tail that counts. An impulse response jumps up and down too wildly to read a slope from. Schroeder's trick: for every moment, add up all the energy that is <b>still to come</b>. That line falls smoothly.</p>
        <p>Square every value, then add from the end backward. In dB, next to the total.</p>`,
      task: 'Write <code>decay(h)</code>: a list as long as h, starting at 0 dB.',
      code: `function decay(h) {
  let out = [], sum = 0
  for (let i = 0; i < h.length; i++) {
    sum += h[i] * h[i]
    out[i] = sum
  }
  return out.map(v => 10 * Math.log10(v / sum))
}

// a made-up tail that falls 60 dB in 1.2 seconds
let h = []
for (let i = 0; i < 3000; i++) {
  let level = 10 ** (-3 * i / 2000 / 1.2)
  h.push((Math.random() * 2 - 1) * level)
}
let d = decay(h)
chart('energy still to come', 'seconds', 'dB')
plot(d.map((v, i) => i / 2000), d)
`,
      check: fn('decay', A.decay, [[[1, 0.5, 0.25, 0.125]], [[0, 2, 1, 1]]], 'It has to start at 0 and only go down. Which end does the loop start from?', 0.005),
      hints: ['for (let i = h.length - 1; i >= 0; i--)'], solution: '' },
    { say: `<p>A real recording never falls 60 dB cleanly: at some point the hiss of the room takes over and the line bends. So use the straight part. Skip the first 5 dB, which belong to the direct sound, take the time from -5 to -25 dB, and multiply by three. That is called T20. It needs the hiss to lie well under the point where you stop, by 10 dB or more.</p>`,
      task: 'This waits for -60 dB and gets lost in the hiss. Repair <code>rt(d, sr)</code>, where d is such a line and sr its samples per second.',
      code: `function rt(d, sr) {
  let end = d.findIndex(v => v <= -60)
  return end / sr
}

// a hall with a true T of 1 second, and hiss
let e = [], h = []
for (let i = 0; i < 4000; i++) h.push(
  (Math.random() - 0.5) * 10 ** (-3 * i / 2000) +
  (Math.random() - 0.5) * 0.002)
let sum = 0
for (let i = 3999; i >= 0; i--) {
  sum += h[i] ** 2
  e[i] = sum
}
let d = e.map(v => 10 * Math.log10(v / sum))
chart('with hiss', 'seconds', 'dB')
plot(d.map((v, i) => i / 2000), d)
print('T =', rt(d, 2000), 's')
`,
      check: fn('rt', (d, sr) => A.fallTime(d, sr, -5, -25), tails, 'Find where the line passes -5, and where it passes -25.', 0.03),
      hints: ['let a = d.findIndex(v => v <= -5), and b the same for -25.', 'return (b - a) / sr * 3'], solution: '' },
    { say: `<p>The impulse response is now yours, and everything else comes out of it: the reverberation time per octave, the early echoes one by one, how clear speech will be.</p>`,
      quiz: quiz('In a hall with rattling lamps you may use a balloon pop or a ten second sweep. Why does the sweep usually win?', ['It is more pleasant for the staff', 'It puts far more energy in without being as loud at any moment, and it separates most of the distortion', 'It has more bass than any pop', 'It needs no microphone'], 1,
        'Ten seconds of energy get folded into one moment, while hiss doesn’t fold. What the speaker adds as overtones lands before the click, where you can cut it off. Wear ear protection for either, and keep the public out.',
        { 0: 'A matter of taste. A pop is over at once.', 2: 'It can have, if the speaker plays it, but that isn’t the main gain.', 3: 'Both need one, and it matters where it stands. Use several places.' }) },
  ],
};
sweep.steps[1].solution = sweep.steps[1].code.replace('re.push(Y.re[i] / below)', 're.push(\n      (Y.re[i] * X.re[i] + Y.im[i] * X.im[i]) / below)').replace('im.push(Y.im[i] / below)', 'im.push(\n      (Y.im[i] * X.re[i] - Y.re[i] * X.im[i]) / below)');
sweep.steps[3].solution = sweep.steps[3].code.replace('let i = 0; i < h.length; i++', 'let i = h.length - 1; i >= 0; i--');
sweep.steps[4].solution = sweep.steps[4].code.replace('let end = d.findIndex(v => v <= -60)\n  return end / sr', 'let a = d.findIndex(v => v <= -5)\n  let b = d.findIndex(v => v <= -25)\n  return (b - a) / sr * 3');

const clear = (r, rc, T) => { const k = (r / rc) ** 2, e = Math.exp(-0.691 / T); return 10 * Math.log10((1 + k * (1 - e)) / (k * e)); };
export const cover = {
  id: 'cover', title: 'every seat, every word', minutes: 16, bench: 'air', blurb: 'coverage on the floor, even levels, clear speech and helper speakers',
  steps: [
    { say: `<p>A ceiling speaker lights a circle, like a lamp. Its <b>coverage angle</b> is the whole angle within 6 dB, and the circle at a distance d is <code>2 * d * tan(angle / 2)</code> wide.</p>`,
      task: 'With this plan the audience gets gaps. People sit, with their ears 1.2 m above the floor. Repair <code>circle(ceiling, angle)</code>.',
      code: `function circle(ceiling, angle) {
  let half = angle / 2 * Math.PI / 180
  return 2 * ceiling * Math.tan(half)
}

print('3 m ceiling, 90 degrees:', circle(3, 90), 'm')
print('5 m ceiling, 60 degrees:', circle(5, 60), 'm')
`,
      check: fn('circle', (c, a) => 2 * (c - 1.2) * Math.tan(a / 360 * Math.PI), [[3, 90], [5, 60]], 'The circle is needed at the height of the ears, not of the floor.'),
      hints: ['The distance is ceiling - 1.2.'],
      solution: `function circle(ceiling, angle) {
  let half = angle / 2 * Math.PI / 180
  return 2 * (ceiling - 1.2) * Math.tan(half)
}

print('3 m ceiling, 90 degrees:', circle(3, 90), 'm')
print('5 m ceiling, 60 degrees:', circle(5, 60), 'm')
` },
    { say: `<p>Hanging a speaker up makes near and far more alike. With ears at 1.2 m and the speaker <code>up</code> metres above the floor, a listener <code>x</code> metres away along the floor is <code>hypot(x, up - 1.2)</code> metres from it.</p>`,
      task: 'Write <code>uneven(up, near, far)</code>: how many dB louder it is for the nearest than for the farthest listener.',
      code: `function uneven(up, near, far) {
  return 20 * Math.log10(far / near)
}

for (let up of [1.2, 2.5, 4, 6])
  print(up, 'm up:', uneven(up, 2, 14), 'dB')
`,
      check: fn('uneven', (u, n, f) => 20 * Math.log10(Math.hypot(f, u - 1.2) / Math.hypot(n, u - 1.2)), [[1.2, 2, 14], [4, 2, 14], [6, 3, 10]], 'Use the slanted distances.'),
      hints: ['Math.hypot(far, up - 1.2) over Math.hypot(near, up - 1.2)'],
      solution: `function uneven(up, near, far) {
  let a = Math.hypot(near, up - 1.2)
  let b = Math.hypot(far, up - 1.2)
  return 20 * Math.log10(b / a)
}

for (let up of [1.2, 2.5, 4, 6])
  print(up, 'm up:', uneven(up, 2, 14), 'dB')
` },
    { say: `<p>Loud enough isn't clear enough. For speech, sound within 50 ms of the first arrival helps, and later sound covers the next syllable. The ratio of the two in dB is <b>C50</b>. Around 0 dB you follow with some effort, above 3 it is comfortable.</p>
        <p>You can predict it. Take the direct sound as 1. The room then has <code>k = (r / rc)²</code>, by the critical distance. Of the room's part <code>e = exp(-0.691 / T)</code> comes later than 50 ms. So:</p>
        <p><code>C50 = 10 * log10((1 + k * (1 - e)) / (k * e))</code></p>`,
      task: 'Write <code>c50(r, rc, T)</code>.',
      code: `function c50(r, rc, T) {
  return 0
}

let r = [], dry = [], wet = []
for (let m = 1; m <= 20; m++) {
  r.push(m)
  dry.push(c50(m, 5, 0.7))
  wet.push(c50(m, 2.7, 2.4))
}
chart('one hall, two treatments', 'metres', 'C50 dB')
plot(r, dry, 'T 0.7 s')
plot(r, wet, 'T 2.4 s')
`,
      check: fn('c50', clear, [[5, 5, 0.7], [12, 2.7, 2.4], [2, 3, 1]], 'k goes with the square of r / rc.'),
      hints: ['let k = (r / rc) ** 2', 'let e = Math.exp(-0.691 / T)'],
      solution: `function c50(r, rc, T) {
  let k = (r / rc) ** 2
  let e = Math.exp(-0.691 / T)
  return 10 * Math.log10((1 + k * (1 - e)) / (k * e))
}

let r = [], dry = [], wet = []
for (let m = 1; m <= 20; m++) {
  r.push(m)
  dry.push(c50(m, 5, 0.7))
  wet.push(c50(m, 2.7, 2.4))
}
chart('one hall, two treatments', 'metres', 'C50 dB')
plot(r, dry, 'T 0.7 s')
plot(r, wet, 'T 2.4 s')
` },
    { say: `<p>In the wet hall the back can't be saved by turning up: the room gets louder too. Come closer instead, with a helper speaker. It waits for the sound of the stage, plus some 10 ms, so that the ear goes on hearing the stage as the source.</p>`,
      task: 'Write <code>hold(main, helper)</code>: the delay in ms for a listener who is <code>main</code> metres from the stage speaker and <code>helper</code> metres from the helper. The helper should arrive 10 ms after the stage.',
      code: `function hold(main, helper) {
  return main / 343 * 1000
}

print(hold(18, 4), 'ms')
`,
      check: fn('hold', (m, h) => (m - h) / 0.343 + 10, [[18, 4], [10, 9]], 'The helper\'s own way to the listener takes time as well.'),
      hints: ['(main - helper) / 343 * 1000 + 10'],
      solution: `function hold(main, helper) {
  return (main - helper) / 343 * 1000 + 10
}

print(hold(18, 4), 'ms')
` },
    { say: `<p>The delay fits one listener exactly and others roughly. Check it at the edges of the zone: the helper should come 0 to 25 ms late for all of them.</p>`,
      quiz: quiz('A talk in a stone chapel, T = 3.5 s, 80 people. Which helps the words most?', ['One strong speaker at the front, well turned up', 'Small speakers close to the rows, each fairly soft, delayed to the front', 'Subwoofers, for a fuller voice', 'A little reverb, to blend in'], 1,
        'Every listener sits inside the critical distance of a nearby speaker, and soft speakers wake the chapel less. Fewer of them per listener is better still.',
        { 0: 'Behind the critical distance more volume lifts the words and the wash together.', 2: 'Words live from about 500 to 4000 Hz. Extra bass rings longest in stone and covers them.', 3: 'The chapel has enough of that to give away.' }) },
  ],
};

// ---- the capstone's room: 14 x 9 x 4.5 m
const ALPHA = { people: [0.2, 0.6, 0.8], floor: [0.15, 0.1, 0.06], ceiling: [0.1, 0.06, 0.08], wall: [0.2, 0.06, 0.06], curtain: [0.1, 0.5, 0.7], deep: [0.7, 0.9, 0.8] };
const roomTimes = (curtain, deep) => [0, 1, 2].map(b => A.sabine(567, 60 * ALPHA.people[b] + 66 * ALPHA.floor[b] + 126 * ALPHA.ceiling[b] + (207 - curtain - deep) * ALPHA.wall[b] + curtain * ALPHA.curtain[b] + deep * ALPHA.deep[b]));
const SEATS = [3, 5, 7, 9, 11, 13].flatMap(x => [1.5, 3, 4.5, 6, 7.5].map(y => [x, y]));
const directAt = (sp, seat) => A.addDb(sp.map(s => s.db - 20 * Math.log10(Math.max(0.5, Math.hypot(s.x - seat[0], s.y - seat[1])))));
const drive = (n, xs) => Math.abs(xs.reduce((s, x) => s + Math.cos(n * Math.PI * x / 9), 0)) / xs.length;
const setup = sp => {
  if (!Array.isArray(sp) || !sp.length || sp.some(s => !s || ![s.x, s.y, s.db, s.ms].every(Number.isFinite))) return 'speakers should be a list of { x, y, db, ms }, all four of them numbers.';
  if (sp.length > 6) return 'Six speakers is all you have.';
  if (sp.some(s => s.x < 0 || s.x > 14 || s.y < 0 || s.y > 9)) return 'One speaker stands outside the room (14 by 9 m).';
  if (sp.some(s => s.db > 96)) return 'No speaker may be over 96 dB at 1 m.';
  if (sp.some(s => SEATS.some(q => Math.hypot(s.x - q[0], s.y - q[1]) < 0.9))) return 'One speaker is within 0.9 m of a chair. Nobody should sit against a loudspeaker.';
  if (sp.some(s => s.ms < 0)) return 'A delay can\'t be below 0.';
  const L = SEATS.map(q => directAt(sp, q)), hi = Math.max(...L), lo = Math.min(...L), at = v => SEATS[L.indexOf(v)].join(', ');
  if (hi - lo > 6) return `The seats differ by ${(hi - lo).toFixed(1)} dB: ${hi.toFixed(1)} at [${at(hi)}] and ${lo.toFixed(1)} at [${at(lo)}]. Get it to 6 or less.`;
  if (lo < 76) return `The softest seat gets ${lo.toFixed(1)} dB. It should have at least 76.`;
  const front = sp.filter(s => s.x < 2); if (!front.length) return 'Put at least one speaker at the front (x below 2), where the performers are.';
  for (const q of SEATS) { const when = s => A.dist([s.x, s.y], q) / 0.343 + s.ms, first = Math.min(...front.map(when)); for (const s of sp) if (s.x >= 2 && s.x < q[0] && Math.abs(s.y - q[1]) < 2) { const late = when(s) - first; if (late < 0 || late > 25) return `At seat [${q}] the helper at [${s.x}, ${s.y}] arrives ${Math.abs(late).toFixed(1)} ms ${late < 0 ? 'before' : 'after'} the front. It should be 0 to 25 ms after.`; } }
  return true;
};
export const event = {
  id: 'event', title: 'capstone: one room, one evening', minutes: 30, bench: 'air', blurb: 'materials, bass, speakers, delays and a safe programme for a listening evening of sixty',
  steps: [
    { say: `<p>The room is an old workshop, 14 by 9 metres and 4.5 high: 567 m³. Sixty people come to listen to a piece for speakers, with some spoken text. You have an evening to set it up.</p>
        <p>First the reverberation. For this use 0.6 to 0.9 seconds in every band is good. You may hang curtains, and build deep panels (20 cm of wool), on 207 m² of wall. Build as little as you can, 100 m² together at most.</p>`,
      task: 'Finish <code>time(b)</code> for band b (0, 1 or 2) and choose <code>curtain</code> and <code>deep</code>, in m². Both cover bare wall.',
      code: `let curtain = 60, deep = 0
// alpha at 125, 500 and 2000 Hz
let people = [0.2, 0.6, 0.8]      // 60 m2 of seats
let floor = [0.15, 0.1, 0.06]     // the other 66 m2
let ceiling = [0.1, 0.06, 0.08]   // 126 m2
let wall = [0.2, 0.06, 0.06]      // 207 m2 less your cover
let cloth = [0.1, 0.5, 0.7]
let wool = [0.7, 0.9, 0.8]

function time(b) {
  let A = 60 * people[b] + 66 * floor[b]
  A += 126 * ceiling[b] + 207 * wall[b]
  return 0.161 * 567 / A
}

let T = [0, 1, 2].map(time)
print(T)
bars([125, 500, 2000], T, 'seconds')
`,
      check: r => {
        if (!r.ok) return r.error; const { curtain: c, deep: d } = r.vars; if (!(c >= 0 && d >= 0)) return 'curtain and deep should be areas, 0 or more.';
        if (c + d > 100) return `That is ${c + d} m². You have time for 100.`;
        const want = roomTimes(c, d);
        for (const b of [0, 1, 2]) { const g = r.call('time', b); if (g.error) return g.error; if (!(Math.abs(g.value - want[b]) < 0.01 * want[b])) return `time(${b}) gives ${fmt(g.value)} s; with ${c} m² of curtain and ${d} m² of panels I get ${fmt(want[b])}. Did the bare wall shrink, and are both materials in?`; }
        const bad = want.findIndex(v => v < 0.6 || v > 0.9); return bad < 0 ? true : `Your sum is right. ${[125, 500, 2000][bad]} Hz comes out at ${want[bad].toFixed(2)} s, and we want 0.6 to 0.9. Which material works there?`;
      },
      hints: ['The bare wall is 207 - curtain - deep.', 'A curtain does even less than the wall at 125 Hz. Try deep = 60.'], solution: '' },
    { say: `<p>Then the bass. The subs stand along the front wall, which is 9 metres wide. Its first three modes are at 19, 38 and 57 Hz. Each sub pushes mode n by <code>cos(n π y / 9)</code>, sign included.</p>`,
      task: 'Place two subs, <code>subs = [y1, y2]</code> in metres, so that the average push on each of the three modes is at most 0.2.',
      code: `let subs = [0, 1]

function push(n) {
  let sum = 0
  for (let y of subs) sum += Math.cos(n * Math.PI * y / 9)
  return Math.abs(sum) / subs.length
}
bars(['19 Hz', '38 Hz', '57 Hz'], [1, 2, 3].map(push),
  'how hard each mode is pushed')
`,
      check: r => {
        if (!r.ok) return r.error; const s = r.vars.subs; if (!Array.isArray(s) || s.length !== 2 || s.some(y => !(y >= 0 && y <= 9))) return 'subs should be two places between 0 and 9.';
        const n = [1, 2, 3].find(k => drive(k, s) > 0.2); return n ? `Mode ${n} (${19 * n} Hz) still gets ${drive(n, s).toFixed(2)}. ${n === 2 ? 'Mode 2 sleeps for a sub at a quarter of the width.' : 'For modes 1 and 3 the two must push in opposite ways: place them as mirror images.'}` : true;
      },
      hints: ['Mirror images around the middle take care of modes 1 and 3.', 'A quarter of 9 is 2.25.'], solution: '' },
    { say: `<p>Now the speakers. First the tool to judge them. Take the direct sound only, since that is what carries the detail, and treat the speakers as strangers: add powers.</p>`,
      task: 'Write <code>direct(speakers, seat)</code> in dB. A speaker has <code>x</code>, <code>y</code> and <code>db</code>, its level at 1 metre. A seat is <code>[x, y]</code>.',
      code: `function direct(speakers, seat) {
  let power = 0
  for (let s of speakers) {
    let r = Math.hypot(s.x - seat[0], s.y - seat[1])
    power += 0
  }
  return 10 * Math.log10(power)
}

let two = [{ x: 0.5, y: 2, db: 94 }, { x: 0.5, y: 7, db: 94 }]
print('first row:', direct(two, [3, 4.5]))
print('last row:', direct(two, [13, 4.5]))
`,
      check: fn('direct', (sp, q) => A.addDb(sp.map(s => s.db - 20 * Math.log10(Math.hypot(s.x - q[0], s.y - q[1])))), [[[{ x: 0.5, y: 2, db: 94 }], [3, 4.5]], [[{ x: 0.5, y: 2, db: 94 }, { x: 6, y: 7, db: 88 }], [13, 4.5]]], 'Level at the seat first (20 * log10 of r), then its power.'),
      hints: ['let L = s.db - 20 * Math.log10(r)', 'power += 10 ** (L / 10)'],
      solution: `function direct(speakers, seat) {
  let power = 0
  for (let s of speakers) {
    let r = Math.hypot(s.x - seat[0], s.y - seat[1])
    let L = s.db - 20 * Math.log10(r)
    power += 10 ** (L / 10)
  }
  return 10 * Math.log10(power)
}

let two = [{ x: 0.5, y: 2, db: 94 }, { x: 0.5, y: 7, db: 94 }]
print('first row:', direct(two, [3, 4.5]))
print('last row:', direct(two, [13, 4.5]))
` },
    { say: `<p>The design. Seats run from x = 3 to 13 and y = 1.5 to 7.5. Two speakers at the front leave the last row far behind. You have up to six.</p>
        <ul><li>No two seats more than 6 dB apart, and none below 76 dB.</li><li>No speaker over 96 dB at 1 m, or closer than 0.9 m to a seat.</li><li>A helper in the room (x of 2 or more) reaches the seats behind it 0 to 25 ms after the front does. <code>ms</code> is its delay.</li></ul>`,
      task: 'Change the list <code>speakers</code> until the check agrees. The map shows the level in the room.',
      code: `let speakers = [
  { x: 0.5, y: 2, db: 94, ms: 0 },
  { x: 0.5, y: 7, db: 94, ms: 0 },
]

function direct(speakers, seat) {
  let power = 0
  for (let s of speakers) {
    let r = Math.hypot(s.x - seat[0], s.y - seat[1])
    power += 10 ** (s.db / 10) / Math.max(r, 0.5) ** 2
  }
  return 10 * Math.log10(power)
}

let rows = [], L = []
for (let y = 0.25; y < 9; y += 0.25) {
  let row = []
  for (let x = 0.25; x < 14; x += 0.25)
    row.push(Math.min(90, direct(speakers, [x, y])))
  rows.push(row)
}
map(rows, 'dB, from above. the front is on the left')
for (let x = 3; x <= 13; x += 2) {
  let row = [1.5, 3, 4.5, 6, 7.5].map(y =>
    direct(speakers, [x, y]))
  print('x =', x, row.map(v => Math.round(v * 10) / 10))
}
`,
      check: r => (r.ok ? setup(r.vars.speakers) : r.error),
      hints: ['Add two helpers along the side walls, near x = 8, and two more near x = 12.', 'Side walls: y = 0.3 and y = 8.7 keep them away from the chairs.', 'Delay: (x of the helper - 0.5) / 343 * 1000, plus about 10 ms.'], solution: '' },
    { say: `<p>Last, the ears of your audience. Sixty people for three hours, and some of them will have had a loud day.</p>`,
      task: 'Write the programme as <code>night</code>, a list of <code>[dBA, hours]</code>. It lasts 3 hours in total, has at least half an hour at 92 dBA or more, no part above 100, and at most half of a day\'s dose (50 percent).',
      code: `let night = [[94, 3]]

function dose(parts) {
  let sum = 0
  for (let [L, h] of parts)
    sum += h / (8 / 2 ** ((L - 85) / 3))
  return 100 * sum
}
print('dose:', dose(night), '%')
`,
      check: r => {
        if (!r.ok) return r.error; const n = r.vars.night; if (!Array.isArray(n) || !n.length || n.some(p => !Array.isArray(p) || !(p[0] > 0) || !(p[1] > 0))) return 'night should be a list of [dBA, hours].';
        const h = n.reduce((s, p) => s + p[1], 0); if (Math.abs(h - 3) > 0.02) return `That makes ${fmt(h)} hours, and the evening has 3.`;
        const top = Math.max(...n.map(p => p[0])); if (top > 100) return `${top} dBA is over the limit for venues.`;
        const loud = n.filter(p => p[0] >= 92).reduce((s, p) => s + p[1], 0); if (loud < 0.499) return `Only ${fmt(loud)} hours are at 92 dBA or more. The piece asks for half an hour.`;
        const d = A.dose(n); return d <= 50 ? true : `The dose is ${d.toFixed(0)} percent. Which part takes most of it?`;
      },
      hints: ['Half an hour at 92 is about 31 percent.', 'Keep the rest around 80 to 82.'], solution: '' },
    { say: `<p>On paper it works. Paper doesn't know about the loose window, the lorry at eight o'clock, or the one chair somebody moved.</p>`,
      quiz: quiz('It is the afternoon before the doors open. You have one hour. In which order do you work?', ['Equalise the speakers first, then place them', 'Place, listen and measure at several seats, set the delays, then a little equalising, then levels with a meter', 'Set the final level first, then see how much time is left', 'Measure at the mixing desk only, since that is where you sit'], 1,
        'Places and delays change everything after them, so they come first. Equalising can’t mend a position. And walk to the worst seat before you sit down.',
        { 0: 'Move a speaker by half a metre and its bass is different. The equalising would have to be done again.', 2: 'The level depends on all the rest, and a meter reading is only worth something at the seats.', 3: 'Sixty people sit elsewhere. One place tells you about its own modes and combs.' }) },
  ],
};
event.steps[0].solution = event.steps[0].code.replace('curtain = 60, deep = 0', 'curtain = 0, deep = 60').replace('+ 207 * wall[b]\n', '+ curtain * cloth[b]\n  A += (207 - curtain - deep) * wall[b] + deep * wool[b]\n');
event.steps[1].solution = event.steps[1].code.replace('[0, 1]', '[2.25, 6.75]');
event.steps[3].solution = event.steps[3].code.replaceAll('db: 94', 'db: 90').replace("y: 7, db: 90, ms: 0 },\n]", `y: 7, db: 90, ms: 0 },
  { x: 6, y: 0.3, db: 82, ms: 26 },
  { x: 6, y: 8.7, db: 82, ms: 26 },
  { x: 12, y: 0.3, db: 86, ms: 44 },
  { x: 12, y: 8.7, db: 86, ms: 44 },
]`);
event.steps[4].solution = event.steps[4].code.replace('[[94, 3]]', '[[80, 1.5], [92, 0.5], [82, 1]]');

export const checkLessons = [mirrors, sweep, cover, event];
export { setup, SEATS, directAt };
