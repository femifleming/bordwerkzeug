// spectra lessons 7-9: Partials (additive, picture -> sound -> picture), convolution, freeze and follow
import * as D from './dsp.js';
import { ran, agrees, listIs, list, noise, near, fmt, lastPlayed } from './checks.js';

const SR = D.SR;

// ------------------------------------------------------------------ 7. partials

const ADDITIVE = `function additive(amps, f0, seconds) {
  let x = new Float32Array(Math.round(seconds * SR))
  for (let k = 0; k < amps.length; k++) {
    let f = f0 * (k + 1)
    for (let n = 0; n < x.length; n++) {
      x[n] += amps[k] * Math.sin(2 * Math.PI * f * n / SR)
    }
  }
  return x
}
`;
const PAINT = `function paint(grid, f0, secPerCol) {
  let cols = grid[0].length
  let per = Math.round(secPerCol * SR)          // samples in one column
  let x = new Float32Array(cols * per)
  let phase = grid.map(() => 0)                 // one running phase per row
  for (let c = 0; c < cols; c++) {
    for (let r = 0; r < grid.length; r++) {
      let f = f0 * (r + 1)
      let a = grid[r][c] * 0.2
      for (let i = 0; i < per; i++) {
        phase[r] += 2 * Math.PI * f / SR
        x[c * per + i] += a * Math.sin(phase[r])
      }
    }
  }
  return x
}
`;
const STAIRS = `let grid = art([
  '.......#',
  '......#.',
  '.....#..',
  '....#...',
  '...#....',
  '..#.....',
  '.#......',
  '#.......',
])
picture(grid)
let x = paint(grid, 110, 0.15)
show(x)
play(x)
`;
const LISTEN = `function listen(x, f0, rows, secPerCol) {
  let per = Math.round(secPerCol * SR)
  let cols = Math.floor(x.length / per)
  let grid = []
  for (let r = 0; r < rows; r++) {
    let row = []
    for (let c = 0; c < cols; c++) {
      row.push(strength(x.slice(c * per, (c + 1) * per), f0 * (r + 1)))
    }
    grid.push(row)
  }
  return grid
}
`;

export const partials = {
  id: 'partials', title: 'partials: picture to sound and back', minutes: 18, bench: 'lab',
  blurb: 'additive synthesis, painting with harmonics, and taking a voice apart into a picture (your Partials synth)',
  steps: [
    {
      say: `<p>Your <b>Partials</b> synth builds every note from up to 516 sine <b>partials</b> (a partial is one sine
        ingredient; harmonics are partials at whole multiples). After the Harmor manual, it also plays <b>pictures</b>:
        x is time, y is the partial number, brightness is level, and the bottom row is the first partial. And it runs the
        other way: take a sound apart into that same picture, then play the picture back at any speed and pitch.</p>
        <p>That's this lesson: sound → picture → sound, by hand.</p>`,
    },
    {
      say: `<p>Start with <b>additive synthesis</b>, the first lesson in a function: <code>amps</code> is a list of
        levels, <code>amps[0]</code> for partial 1 (the fundamental, <code>f0</code>), <code>amps[1]</code> for
        partial 2 (<code>2 * f0</code>), and so on.</p>`,
      task: `Fill in <code>additive</code>. The test plays partials 1, 3 and 5: hollow, clarinet-ish.`,
      code: `function additive(amps, f0, seconds) {
  let x = new Float32Array(Math.round(seconds * SR))
  for (let k = 0; k < amps.length; k++) {
    let f = f0 * (k + 1)
    // your turn: add amps[k] times a sine at f into every x[n]
  }
  return x
}

let x = additive([0.4, 0, 0.13, 0, 0.08], 196, 1)
show(x)
play(x)
`,
      check: r => agrees(r, 'additive', [{ args: [[0.5, 0, 0.25], 200, 0.5], test: x => {
        if (!D.isList(x) || x.length !== 24000) return `additive([...], 200, 0.5) should give back 24000 samples; it gave ${x && x.length}.`;
        const a = D.level(x, 200), b = D.level(x, 400), c = D.level(x, 600);
        return near(a, 0.5, 0.02) && b < 0.02 && near(c, 0.25, 0.02) ? true : `Asked for 0.5 at 200 Hz, nothing at 400, 0.25 at 600, I heard ${fmt(a)}, ${fmt(b)}, ${fmt(c)}.`;
      } }]),
      hints: ['A loop over the samples inside the loop over partials: <code>for (let n = 0; n &lt; x.length; n++) x[n] += amps[k] * Math.sin(2 * Math.PI * f * n / SR)</code>'],
      solution: ADDITIVE + `
let x = additive([0.4, 0, 0.13, 0, 0.08], 196, 1)
show(x)
play(x)
`,
    },
    {
      say: `<p>Now a picture. <code>grid[r][c]</code> is the level of partial <code>r + 1</code> in column
        <code>c</code>; each column lasts <code>secPerCol</code> seconds. The lab's <code>art( )</code> turns text into a
        grid: <code>#</code> bright, <code>+</code> half, <code>-</code> a quarter, <code>.</code> dark, with the top line
        as the highest partial, like a picture.</p>
        <p>The important bit: each row keeps <b>its own running phase</b> from column to column. If every column
        restarted its sines at zero you'd hear a click at every column edge. <code>grid.map(() => 0)</code> makes one 0
        per row.</p>`,
      task: `Write the sample loop: turn row <code>r</code>'s phase by one sample, then add <code>a</code> × its sine. You should hear a staircase.`,
      code: PAINT.replace(`        phase[r] += 2 * Math.PI * f / SR
        x[c * per + i] += a * Math.sin(phase[r])
`, `        // your turn: phase[r] grows by 2π f / SR; add a times its sine into x[c * per + i]
`) + '\n' + STAIRS,
      check: r => agrees(r, 'paint', [{ args: [[[1, 0], [0, 0], [0, 1]], 200, 0.1], test: x => {
        if (!D.isList(x) || x.length !== 9600) return `paint( ) of 2 columns of 0.1 s should give back 9600 samples; it gave ${x && x.length}.`;
        const a1 = D.level(x, 200, SR, 0, 4800), a3 = D.level(x, 600, SR, 0, 4800), b1 = D.level(x, 200, SR, 4800, 9600), b3 = D.level(x, 600, SR, 4800, 9600);
        if (!near(a1, 0.2, 0.02) || a3 > 0.02) return `Column 0 lights partial 1 only (200 Hz at 0.2); I heard 200 Hz at ${fmt(a1)}, 600 Hz at ${fmt(a3)}.`;
        if (!near(b3, 0.2, 0.02) || b1 > 0.02) return `Column 1 lights partial 3 only (600 Hz at 0.2); I heard 600 Hz at ${fmt(b3)}, 200 Hz at ${fmt(b1)}.`;
        let jump = 0; for (let i = 1; i < x.length; i++) jump = Math.max(jump, Math.abs(x[i] - x[i - 1]));
        return jump < 0.1 ? true : 'There\'s a click somewhere: keep one running phase per row (phase[r]), not n.';
      } }]),
      hints: ['<code>phase[r] += 2 * Math.PI * f / SR</code>', '<code>x[c * per + i] += a * Math.sin(phase[r])</code>'],
      solution: PAINT + '\n' + STAIRS,
    },
    {
      say: `<p>Now backwards: a sound into a picture. For each column (a slice of the sound) and each row, ask
        <code>strength(slice, f0 * (r + 1))</code>: how much of that harmonic is there. That's your probe from the DFT
        lesson; the lab lends it. <code>x.slice(a, b)</code> copies samples a to b − 1.</p>`,
      task: `Fill in <code>listen</code>, then look at the voice as a picture.`,
      code: `function listen(x, f0, rows, secPerCol) {
  let per = Math.round(secPerCol * SR)
  let cols = Math.floor(x.length / per)
  let grid = []
  for (let r = 0; r < rows; r++) {
    let row = []
    for (let c = 0; c < cols; c++) {
      row.push(0)    // your turn: the strength of harmonic r + 1 in column c's slice
    }
    grid.push(row)
  }
  return grid
}

picture(listen(voice, 196, 40, 0.02))
`,
      check: r => {
        const x = D.additive([0.5, 0.25, 0, 0.1], 200, 0.2);
        return agrees(r, 'listen', [{ args: [x, 200, 5, 0.05], test: g => {
          const want = D.listen(x, 200, 5, 0.05);
          if (!Array.isArray(g) || g.length !== 5) return 'listen( ) should give back one row per partial (5 here).';
          for (let i = 0; i < 5; i++) { const t = listIs(want[i], 1e-6, `row ${i}`)(g[i]); if (t !== true) return t; }
          return true;
        } }]);
      },
      hints: ['The slice: <code>x.slice(c * per, (c + 1) * per)</code>', '<code>row.push(strength(x.slice(c * per, (c + 1) * per), f0 * (r + 1)))</code>'],
      solution: LISTEN + `
picture(listen(voice, 196, 40, 0.02))
`,
    },
    {
      say: `<p>Here's the magic Partials does. The picture doesn't care about speed or pitch: paint it with columns twice
        as long and the sound is twice as slow, at the <i>same</i> pitch. Paint it with a higher <code>f0</code> and the
        pitch goes up at the <i>same</i> speed. (Play a sample faster and you get both at once, the chipmunk.)</p>`,
      task: `Paint the voice back a fifth higher (<code>196 * 1.5</code>) and twice as slow (columns of 0.04 s).`,
      code: `let grid = listen(voice, 196, 40, 0.02)
picture(grid)
let y = paint(grid, 196, 0.02)       // your turn: a fifth higher, twice as slow
show(y)
play(y.map(v => v * 4))      // paint is gentle (0.2 × each level): four times louder
`,
      check: r => {
        const bad = ran(r); if (bad) return bad;
        const y = lastPlayed(r);
        if (!y) return 'Play y (louder: y.map(v => v * 4)).';
        if (y.length < 1.8 * D.SR * 1.5) return `y is ${(y.length / SR).toFixed(2)} s; twice as slow as the 1.5 s voice should be about 3 s.`;
        const N = 8192, f = new Float64Array(N), w = D.hann(N);
        for (let i = 0; i < N; i++) f[i] = y[SR + i] * w[i];
        const m = D.mags(D.fft(f)), pk = D.peakBin(m, 3) * SR / N, ratio = pk / 294;
        return Math.abs(ratio - Math.round(ratio)) < 0.05 * Math.round(ratio) ? true : `Its partials sit on multiples of ${fmt(pk / Math.max(1, Math.round(pk / 196)))} Hz; a fifth up from 196 is 294.`;
      },
      solution: `let grid = listen(voice, 196, 40, 0.02)
picture(grid)
let y = paint(grid, 196 * 1.5, 0.04)
show(y)
play(y.map(v => v * 4))      // paint is gentle (0.2 × each level): four times louder
`,
    },
  ],
  outro: `Sound to picture and back: that's resynthesis. The lab lends <code>additive</code>, <code>paint</code>, <code>listen</code> and <code>art</code>.`,
};

// ------------------------------------------------------------------ 8. convolution

const CONV = `function convolve(x, h) {
  let y = new Float64Array(x.length + h.length - 1)
  for (let n = 0; n < x.length; n++) {
    for (let k = 0; k < h.length; k++) {
      y[n + k] += x[n] * h[k]
    }
  }
  return y
}
`;
const ROOM = `let h = new Float64Array(Math.round(0.3 * SR))
for (let k = 0; k < h.length; k++) {
  h[k] = (rand() * 2 - 1) * Math.exp(-k / SR * 14) * 0.04
}
h[0] = 1          // the dry sound comes straight through
ir(h)
let y = convolve(hit, h)
show(y)
play(y)
`;
const FAST = `function fastConvolve(x, h) {
  let L = x.length + h.length - 1
  let N = 1
  while (N < L) N *= 2                            // the next power of two
  let a = new Float64Array(N), b = new Float64Array(N)
  a.set(x)                                        // copy x into the start of a; the rest stays 0
  b.set(h)
  let X = fft(a), H = fft(b)
  let re = new Float64Array(N), im = new Float64Array(N)
  for (let k = 0; k < N; k++) {
    re[k] = X.re[k] * H.re[k] - X.im[k] * H.im[k]
    im[k] = X.re[k] * H.im[k] + X.im[k] * H.re[k]
  }
  return ifft(re, im).re.slice(0, L)
}
`;
const FAST_RACE = `
let h = new Float64Array(SR)                       // a one-second room
for (let k = 0; k < h.length; k++) h[k] = (rand() * 2 - 1) * Math.exp(-k / SR * 6) * 0.02
let t0 = performance.now()
let y = fastConvolve(hit, h)
print('one big FFT:', Math.round(performance.now() - t0), 'ms for a one-second room')
play(y)
`;
const PART = `function partConvolve(x, h, B) {
  let N = 2 * B, L = x.length + h.length - 1
  // the response, cut into partitions of B samples, each padded to 2B and turned into a spectrum
  let H = []
  for (let p = 0; p * B < h.length; p++) {
    let s = new Float64Array(N)
    s.set(h.slice(p * B, (p + 1) * B))
    H.push(fft(s))
  }
  let fdl = []                                    // the frequency-domain delay line: newest spectrum first
  let win = new Float64Array(N)                   // the last two blocks of input
  let y = new Float64Array(L)
  for (let j = 0; j * B < L; j++) {
    win.copyWithin(0, B)                          // slide: the newer half becomes the older half
    for (let i = 0; i < B; i++) win[B + i] = x[j * B + i] || 0
    fdl.unshift(fft(win))                         // unshift: add to the front
    if (fdl.length > H.length) fdl.pop()          // pop: drop the oldest
    let re = new Float64Array(N), im = new Float64Array(N)
    for (let p = 0; p < fdl.length; p++) {
      for (let k = 0; k < N; k++) {
        re[k] += fdl[p].re[k] * H[p].re[k] - fdl[p].im[k] * H[p].im[k]
        im[k] += fdl[p].re[k] * H[p].im[k] + fdl[p].im[k] * H[p].re[k]
      }
    }
    let out = ifft(re, im).re
    for (let i = 0; i < B && j * B + i < L; i++) y[j * B + i] = out[B + i]   // keep the clean second half
  }
  return y
}
`;
const C_REVERB = `#include "wirewood.h"
#define HITLEN 4800      /* 0.1 s of dry sound */
#define IRLEN 14400      /* 0.3 s of room */

static float hit[HITLEN], ir[IRLEN];
static int ready = 0;

static void setup(void)
{
    srand(7);
    for (int n = 0; n < HITLEN; n++)
        hit[n] = 0.8f * sinf(2 * PI * 330 * n / SR) * expf(-n / 700.0f);    /* a plucked blip */
    for (int k = 0; k < IRLEN; k++)
        ir[k] = (rnd() * 2 - 1) * expf(-k / 3400.0f) * 0.04f;               /* decaying noise: a room */
    ir[0] = 1;                                                              /* the dry sound */
    ready = 1;
}

float sound(long n)
{
    if (!ready) setup();
    float y = 0;
    /* CONVOLVE */
    return y * 0.5f;
}
`;
const C_LOOP = `for (long k = 0; k < IRLEN; k++) {
        long i = n - k;
        if (i >= 0 && i < HITLEN) y += ir[k] * hit[i];
    }`;

export const convolution = {
  id: 'convolve', title: 'convolution: a room in a list', minutes: 22, bench: 'lab',
  blurb: 'impulse responses, convolution the slow way, with one FFT, then in partitions (ConvoSolution, Neurosonde)',
  steps: [
    {
      say: `<p>Clap in a church and listen: the clap, then thousands of echoes melting into a tail. Record that and you
        have the room's <b>impulse response</b> (IR): how it answers one click.</p>
        <p>Now play anything in that room. Every sample of your sound is a little click, at its own loudness and its
        own moment, and the room answers each one with a copy of the IR. Add all the copies up: that's
        <b>convolution</b>.</p>
        <pre>y[n + k] += x[n] * h[k]     (for every n in x, every k in h)</pre>
        <p>Your <b>ConvoSolution</b> plays recorded rooms this way; <b>Neurosonde</b>'s neural convolution plays a room
        that its network writes, live, from what it hears (<code>Source/dsp/NeuralConv.h</code>).</p>`,
      task: `Fill in <code>convolve</code>: two loops and that one line. The output is <code>x.length + h.length − 1</code> long.`,
      code: `function convolve(x, h) {
  let y = new Float64Array(x.length + h.length - 1)
  // your turn: for every n in x, every k in h, y[n + k] += x[n] * h[k]
  return y
}

print(convolve([1, 0, 0, 0.5], [1, 0.6, 0.3]))    // a click, and a quieter click later
`,
      check: r => agrees(r, 'convolve', [
        { args: [[1, 0, 0, 0.5], [1, 0.6, 0.3]], test: listIs([1, 0.6, 0.3, 0.5, 0.3, 0.15], 1e-9, 'convolve([1, 0, 0, 0.5], [1, 0.6, 0.3])') },
        { args: [noise(50, 2), noise(30, 3)], test: listIs(D.convolve(noise(50, 2), noise(30, 3)), 1e-9, 'convolve( ) of two noisy lists') },
      ]),
      hints: ['<code>for (let n = 0; n &lt; x.length; n++) {</code> with <code>for (let k = 0; k &lt; h.length; k++) {</code> inside it.'],
      solution: CONV + `
print(convolve([1, 0, 0, 0.5], [1, 0.6, 0.3]))
`,
    },
    {
      say: `<p>Make a room. A real IR is roughly <b>noise that dies away</b>: echoes everywhere, getting quieter.
        <code>Math.exp(-t * 14)</code> (e, about 2.718, to the power −14t) falls smoothly from 1 towards 0: the tail.
        <code>hit</code> is a plucked blip the lab lends you.</p>`,
      task: `Run it; then change the 14 (smaller is a bigger room) and the 0.3 seconds, and listen.`,
      code: CONV + '\n' + ROOM,
      check: r => {
        const bad = ran(r); if (bad) return bad;
        const h = list(r, 'h'), y = list(r, 'y');
        if (!h || h.length < 2400) return 'Keep h, the room: at least 0.05 s of it.';
        if (!y || y.length !== D.blip().length + h.length - 1) return 'y should be convolve(hit, h).';
        return r.played.length ? true : 'play(y) so you can hear the room.';
      },
      solution: CONV + '\n' + ROOM.replace('* 14)', '* 9)').replace('0.3 * SR', '0.45 * SR'),
    },
    {
      say: `<p>That took a while: 5760 × 14400 multiplications. A real room is seconds long. Here's the shortcut, one of
        the best facts in all of sound:</p>
        <p><b>Convolution in time is multiplication in frequency.</b> FFT the sound, FFT the IR, multiply them bin by bin
        (the arrow rule: lengths multiply, angles add), then <code>ifft</code> back.</p>
        <p>Two details. Pad both with zeros to a power of two at least <code>L = x.length + h.length − 1</code> long
        (or the tail wraps round onto the start). And keep only the first L samples.</p>`,
      task: `Write the bin-by-bin multiply in <code>fastConvolve</code>: (a, b) × (c, d) = (a·c − b·d, a·d + b·c).`,
      code: FAST.replace(`    re[k] = X.re[k] * H.re[k] - X.im[k] * H.im[k]
    im[k] = X.re[k] * H.im[k] + X.im[k] * H.re[k]
`, `    // your turn: re[k], im[k] = X[k] times H[k]
`) + FAST_RACE,
      check: r => agrees(r, 'fastConvolve', [
        { args: [noise(300, 4), noise(200, 5)], test: listIs(D.convolve(noise(300, 4), noise(200, 5)), 1e-6, 'fastConvolve( )') },
        { args: [[1, 0, 0, 0.5], [1, 0.6, 0.3]], test: listIs([1, 0.6, 0.3, 0.5, 0.3, 0.15], 1e-6, 'fastConvolve([1, 0, 0, 0.5], [1, 0.6, 0.3])') },
      ]),
      hints: ['<code>re[k] = X.re[k] * H.re[k] - X.im[k] * H.im[k]</code>', '<code>im[k] = X.re[k] * H.im[k] + X.im[k] * H.re[k]</code>'],
      solution: FAST + FAST_RACE,
    },
    {
      say: `<p>One big FFT needs the whole sound first. A plug-in gets 256 samples at a time and must answer
        straight away. So cut the <i>IR</i> into <b>partitions</b> of B samples, and work block by block
        (<b>uniformly partitioned convolution</b>, the <b>overlap-save</b> kind):</p>
        <ol><li>Keep the last two blocks of input (2B samples) and FFT them. Put that spectrum at the front of a list of
        recent ones, the <b>frequency-domain delay line</b>.</li>
        <li>Output spectrum = Σ (the sum, over every partition p) of delay-line spectrum p × partition p's spectrum.
        Partition p is the room p blocks later, so it meets the input from p blocks ago.</li>
        <li><code>ifft</code>; the second half is clean (the first half has wrapped-round junk); that's the next B samples out.</li></ol>
        <p>This is exactly Neurosonde's <code>NeuralConvolver</code>, with B = 256: one block of latency, 256 samples
        (5.3 ms).</p>`,
      task: `Write the multiply-and-add inside the two inner loops (partition p, bin k), into <code>re[k]</code> and <code>im[k]</code>.`,
      code: PART.replace(`        re[k] += fdl[p].re[k] * H[p].re[k] - fdl[p].im[k] * H[p].im[k]
        im[k] += fdl[p].re[k] * H[p].im[k] + fdl[p].im[k] * H[p].re[k]
`, `        // your turn: re[k], im[k] += fdl[p][k] times H[p][k]
`) + `
let h = new Float64Array(SR)
for (let k = 0; k < h.length; k++) h[k] = (rand() * 2 - 1) * Math.exp(-k / SR * 6) * 0.02
let y = partConvolve(hit, h, 256)
play(y)
`,
      check: r => agrees(r, 'partConvolve', [
        { args: [noise(3000, 6), noise(1000, 7), 256], test: listIs(D.convolve(noise(3000, 6), noise(1000, 7)), 1e-6, 'partConvolve( ) with B = 256') },
        { args: [noise(500, 8), noise(700, 9), 64], test: listIs(D.convolve(noise(500, 8), noise(700, 9)), 1e-6, 'partConvolve( ) with B = 64') },
      ]),
      hints: ['It\'s the same multiply as fastConvolve, with <code>+=</code>, between <code>fdl[p]</code> and <code>H[p]</code>.',
        '<code>re[k] += fdl[p].re[k] * H[p].re[k] - fdl[p].im[k] * H[p].im[k]</code>'],
      solution: PART + `
let h = new Float64Array(SR)
for (let k = 0; k < h.length; k++) h[k] = (rand() * 2 - 1) * Math.exp(-k / SR * 6) * 0.02
let y = partConvolve(hit, h, 256)
play(y)
`,
    },
    {
      quiz: { q: 'ConvoSolution says "zero latency". Blocks have to fill up before an FFT, so how?',
        options: ['the first bit of the IR is done directly, sample by sample; then partitions that grow (64, 512, 4096, 32768) take over', 'it guesses the next 256 samples', 'it only uses very short rooms'], answer: 0,
        why: 'Yes: a short direct head covers the first samples while the first FFT block fills, and bigger partitions later save work where nobody can hear the wait. Look at the plan table in ConvoSolution\'s Source/dsp/ConvEngine.cpp.' },
    },
    {
      bench: 'c', lang: 'c', mode: 'audio', seconds: 1,
      say: `<p>Last, the direct way in C, as one <code>float sound(long n)</code> that the bench calls for every sample
        (see the C module). Sample <code>n</code> of the output is everything that has arrived at time n:</p>
        <pre>y = Σ over k of  ir[k] · hit[n − k]</pre>
        <p>(the room's answer at k samples after each earlier moment). Only add where <code>n − k</code> is inside
        <code>hit</code>. C is fast enough to do this 14400 times a sample.</p>`,
      task: `Write the loop where it says <code>/* CONVOLVE */</code>.`,
      code: C_REVERB,
      check: r => {
        if (r.stage === 'compile') return 'It didn\'t compile yet: the console and the red line say why.';
        if (r.error) return r.error;
        if (!r.samples) return 'No sound came back.';
        const tail = D.rms(r.samples, 0.15 * r.sr, 0.3 * r.sr), dry = D.rms(r.samples, 0, 0.05 * r.sr);
        if (dry < 0.02) return 'It\'s silent at the start: y should add up ir[k] * hit[n - k].';
        return tail > 0.003 ? true : 'I hear the blip but no room after it: add every k, not just k = 0.';
      },
      hints: ['<code>for (long k = 0; k &lt; IRLEN; k++) {</code> … <code>}</code>', 'Inside: <code>long i = n - k; if (i >= 0 && i &lt; HITLEN) y += ir[k] * hit[i];</code>'],
      solution: C_REVERB.replace('/* CONVOLVE */', C_LOOP),
    },
  ],
  outro: `Direct, one big FFT, partitioned: the three convolvers, in order of cleverness. The lab lends <code>convolve</code>, <code>fastConvolve</code> and <code>partConvolve</code>.`,
};

// ------------------------------------------------------------------ 9. freeze and follow

const FREEZE = `function freeze(x, at, seconds) {
  let N = 2048, hop = 512, K = N / 2 + 1
  let w = hann(N)
  function grab(start) {                          // one windowed frame, as a spectrum
    let frame = new Float64Array(N)
    for (let n = 0; n < N; n++) frame[n] = (x[start + n] || 0) * w[n]
    return fft(frame)
  }
  let A = grab(at - hop), B = grab(at)            // two frames, one hop apart
  let mag = [], phase = [], step = []
  for (let k = 0; k < K; k++) {
    mag[k] = Math.hypot(B.re[k], B.im[k])         // the arrow's length
    phase[k] = Math.atan2(B.im[k], B.re[k])       // the arrow's angle now
    step[k] = phase[k] - Math.atan2(A.im[k], A.re[k])   // how far it turned in one hop
  }
  let len = Math.round(seconds * SR)
  let out = new Float64Array(len + N)
  for (let f = 0; f * hop < len; f++) {
    let re = new Float64Array(N), im = new Float64Array(N)
    for (let k = 0; k < K; k++) {
      phase[k] += step[k]
      re[k] = mag[k] * Math.cos(phase[k])
      im[k] = mag[k] * Math.sin(phase[k])
      if (k > 0 && k < N / 2) { re[N - k] = re[k]; im[N - k] = -im[k] }   // the mirror half
    }
    let y = ifft(re, im).re
    for (let n = 0; n < N; n++) out[f * hop + n] += y[n] * w[n] * 2 / 3   // overlap-add
  }
  return out.slice(0, len)
}
`;
const DIFF = `function diff(x, tmax) {
  let W = x.length - tmax
  let d = new Float64Array(tmax + 1)
  for (let t = 1; t <= tmax; t++) {
    let sum = 0
    for (let i = 0; i < W; i++) {
      let v = x[i] - x[i + t]
      sum += v * v
    }
    d[t] = sum
  }
  return d
}
`;
const YIN = `function yin(x) {
  let tmin = Math.floor(SR / 1000), tmax = Math.ceil(SR / 80)    // listen for 80 to 1000 Hz
  let d = diff(x, tmax)
  let cm = new Float64Array(tmax + 1).fill(1)
  let run = 0
  for (let t = 1; t <= tmax; t++) {
    run += d[t]
    cm[t] = run > 0 ? d[t] * t / run : 1
  }
  let best = -1
  for (let t = tmin; t < tmax; t++) {
    if (cm[t] < 0.15) {
      while (t + 1 < tmax && cm[t + 1] < cm[t]) t++
      best = t
      break
    }
  }
  if (best < 0) return 0                        // no clear pitch: noise, or silence
  // a parabola through three points finds the bottom of the dip between two samples
  let a = cm[best - 1], b = cm[best], c = cm[best + 1]
  let shift = (a - c) / (2 * (a - 2 * b + c))
  if (!isFinite(shift)) shift = 0
  return SR / (best + shift)
}
`;
const FOLLOW = `let N = 1536, hop = 1920
let track = []
for (let s = 0; s + N <= tune.length; s += hop) {
  track.push(yin(tune.slice(s, s + N)))
}
print(track.map(Math.round))

// an ear tone: a sine that follows the pitch, an octave up, under the tune
let both = new Float32Array(tune.length)
let ph = 0
for (let n = 0; n < tune.length; n++) {
  let f = track[Math.min(track.length - 1, Math.floor(n / hop))]
  ph += 2 * Math.PI * f * 2 / SR
  both[n] = tune[n] + 0.15 * Math.sin(ph)
}
play(both)
`;

export const freezeFollow = {
  id: 'freeze', title: 'freeze and follow', minutes: 22, bench: 'lab',
  blurb: 'hold a moment forever (Spectral Freeze, a phase vocoder); hear the pitch with YIN (Neurosonde\'s ear tones)',
  steps: [
    {
      say: `<p>Your disting EX <b>Spectral Freeze</b> grabs one moment of sound and holds it forever. Not by looping a
        few samples (that buzzes at the loop's rate) but in the frequency domain:</p>
        <ul><li>Take two frames one hop apart (2048 samples, hop 512, Hann). For each bin keep the
        <b>magnitude</b> (the arrow's length) and the <b>step</b>: how far its angle turned in one hop.</li>
        <li>Then, frame after frame, turn each bin's arrow on by its step and build a new spectrum: same lengths, angles
        still moving at the right speed. That's a <b>phase vocoder</b>.</li>
        <li>Back to sound: <code>ifft</code>, window again, and <b>overlap-add</b> (OLA): add each frame into the output
        at <code>f × hop</code>. Hann twice over, four frames deep, adds up to 1.5, hence the <code>2 / 3</code>.</li></ul>
        <p>From an angle and a length back to an arrow: <code>re = length · cos(angle)</code>,
        <code>im = length · sin(angle)</code>. <code>Math.atan2(im, re)</code> goes the other way (arrow → angle);
        <code>Math.hypot(re, im)</code> is the length. <code>x[i] || 0</code> means "x[i], or 0 if there's nothing there".</p>`,
    },
    {
      task: `Fill in the inside of the synthesis loop: step the phase, then build <code>re[k]</code> and <code>im[k]</code>. A frozen sine should hold steady.`,
      code: FREEZE.replace(`      phase[k] += step[k]
      re[k] = mag[k] * Math.cos(phase[k])
      im[k] = mag[k] * Math.sin(phase[k])
`, `      // your turn: phase[k] moves on by step[k]; re[k], im[k] = the arrow of length mag[k] at that angle
`) + `
let y = freeze(voice, 0.6 * SR, 3)
show(y)
play(y)
`,
      check: r => agrees(r, 'freeze', [{ args: [D.sine(440, SR, 0.5), 20000, 1], test: y => {
        if (!D.isList(y) || y.length !== SR) return `freeze(x, at, 1) should give back 48000 samples; it gave ${y && y.length}.`;
        const a = D.level(y, 440, SR, 4800, SR);
        if (!near(a, 0.5, 0.05)) return `A frozen 440 Hz sine at 0.5 came out at ${fmt(a)}: check the cos and sin lines.`;
        const q = [1, 2, 3].map(i => D.rms(y, i * 12000 - 6000, i * 12000 + 6000));
        return Math.max(...q) / Math.min(...q) < 1.15 ? true : 'It wobbles in loudness: step the phase every frame (phase[k] += step[k]).';
      } }]),
      hints: ['<code>phase[k] += step[k]</code>', '<code>re[k] = mag[k] * Math.cos(phase[k])</code> and <code>im[k] = mag[k] * Math.sin(phase[k])</code>'],
      solution: FREEZE + `
let y = freeze(voice, 0.6 * SR, 3)
show(y)
play(y)
`,
    },
    {
      say: `<p>Now <b>pitch</b>. Neurosonde's ear tones follow the pitch of whatever you play into it, using
        <b>YIN</b> (de Cheveigné and Kawahara, 2002; the "yin" of yin and yang).</p>
        <p>The idea: a note with a pitch repeats itself. Slide a copy of the sound along by <code>t</code> samples and
        compare: the <b>difference</b> <code>d(t) = Σ (x[i] − x[i + t])²</code> dips to almost nothing when
        <code>t</code> is exactly one period. Period in samples → pitch: <code>SR / t</code>.</p>`,
      task: `Write <code>diff(x, tmax)</code>: for each <code>t</code> from 1 to tmax, the sum over <code>i</code> of the squared difference.`,
      code: `function diff(x, tmax) {
  let W = x.length - tmax                  // how many samples to compare
  let d = new Float64Array(tmax + 1)
  for (let t = 1; t <= tmax; t++) {
    // your turn: d[t] = the sum, for i from 0 to W - 1, of (x[i] - x[i + t]) squared
  }
  return d
}

let x = new Float64Array(2048)
for (let n = 0; n < x.length; n++) x[n] = Math.sin(2 * Math.PI * 200 * n / SR)
let d = diff(x, 600)
show(d, { spectrum: false })
print('smallest after t = 20 is at t =', d.indexOf(Math.min(...d.slice(20))), '(SR / 200 = 240)')
`,
      check: r => agrees(r, 'diff', [{ args: [noise(300, 12), 100], test: listIs(D.diff(noise(300, 12), 100), 1e-9, 'diff( )') }]),
      hints: ['A loop over i inside: <code>let v = x[i] - x[i + t]</code> then <code>sum += v * v</code>; after it, <code>d[t] = sum</code>.'],
      solution: DIFF + `
let x = new Float64Array(2048)
for (let n = 0; n < x.length; n++) x[n] = Math.sin(2 * Math.PI * 200 * n / SR)
let d = diff(x, 600)
show(d, { spectrum: false })
print('smallest after t = 20 is at t =', d.indexOf(Math.min(...d.slice(20))), '(SR / 200 = 240)')
`,
    },
    {
      say: `<p>Raw <code>d(t)</code> has a problem: it's 0 at t = 0 and small for tiny t, and it dips at 2, 3, 4 periods
        too. YIN's fix is the <b>cumulative mean normalised difference</b>: divide each d(t) by the average of all the
        d's so far.</p>
        <pre>cm[t] = d[t] · t / (d[1] + d[2] + … + d[t])</pre>
        <p>Now "1" means ordinary, and a real period dips far below 1. Take the <b>first</b> dip under 0.15, slide down to
        its bottom, and that's the period. (The first, so you get the note, not the note an octave below.)</p>`,
      task: `Fill in <code>cm[t]</code>, and the "slide down to the bottom" loop.`,
      code: DIFF + '\n' + YIN.replace('    cm[t] = run > 0 ? d[t] * t / run : 1\n', '    cm[t] = 1      // your turn: d[t] times t, divided by run (if run is 0, use 1)\n')
        .replace(`      while (t + 1 < tmax && cm[t + 1] < cm[t]) t++
      best = t
      break
`, `      // your turn: while the next cm is lower, t++; then best = t, and break (stop the for loop)
`) + `
for (let f of [110, 196, 220.5, 440]) {
  let x = new Float64Array(2048)
  for (let n = 0; n < x.length; n++) x[n] = Math.sin(2 * Math.PI * f * n / SR) + 0.3 * Math.sin(4 * Math.PI * f * n / SR)
  print(f, 'Hz ->', yin(x))
}
`,
      check: r => agrees(r, 'yin', [110, 196, 220.5, 330, 440].map(f => {
        const x = new Float64Array(2048);
        for (let n = 0; n < x.length; n++) x[n] = Math.sin(2 * Math.PI * f * n / SR) + 0.3 * Math.sin(4 * Math.PI * f * n / SR) + 0.2 * Math.sin(6 * Math.PI * f * n / SR + 1);
        return { args: [x], test: v => (typeof v === 'number' && Math.abs(v / f - 1) < 0.005 ? true : `yin( ) of a ${f} Hz note said ${fmt(v)}.${v > 0 && Math.abs(v * 2 / f - 1) < 0.02 ? ' That\'s an octave low: take the FIRST dip under 0.15.' : ''}`) };
      })),
      hints: ['<code>cm[t] = run > 0 ? d[t] * t / run : 1</code> (<code>a ? b : c</code> means "if a then b, else c")',
        '<code>while (t + 1 &lt; tmax && cm[t + 1] &lt; cm[t]) t++</code>, then <code>best = t</code> and <code>break</code>'],
      solution: DIFF + '\n' + YIN + `
for (let f of [110, 196, 220.5, 440]) {
  let x = new Float64Array(2048)
  for (let n = 0; n < x.length; n++) x[n] = Math.sin(2 * Math.PI * f * n / SR) + 0.3 * Math.sin(4 * Math.PI * f * n / SR)
  print(f, 'Hz ->', yin(x))
}
`,
    },
    {
      say: `<p>Follow a tune. <code>tune</code> is five notes the lab lends you. Cut it into frames, ask YIN about each,
        and you have a <b>pitch track</b>. Then do what Neurosonde's ear does: a sine that follows it (here an octave up),
        played under the tune.</p>`,
      task: `Fill the loop so <code>track</code> gets one pitch per frame, and listen to the ear tone follow along.`,
      code: DIFF + '\n' + YIN + '\n' + FOLLOW.replace('  track.push(yin(tune.slice(s, s + N)))\n', '  // your turn: push the pitch of the frame from s to s + N\n'),
      check: r => {
        const bad = ran(r); if (bad) return bad;
        const t = list(r, 'track');
        if (!t || t.length < 30) return 'track should have one pitch per frame (about 40).';
        const per = Math.round(D.NOTE_SEC * SR);
        for (let f = 0; f < t.length; f++) {
          const s = f * 1920, j = Math.floor(s / per);
          if (s < j * per + 400 || s + 1536 > (j + 1) * per - 400) continue;   // frames that straddle two notes don't count
          const want = D.mtof(D.TUNE_NOTES[j]);
          if (!(Math.abs(t[f] / want - 1) < 0.02)) return `Frame ${f} says ${fmt(t[f])} Hz; that note is ${fmt(want)}.`;
        }
        return r.played.length ? true : 'Play it: play(both).';
      },
      hints: ['<code>track.push(yin(tune.slice(s, s + N)))</code>'],
      solution: DIFF + '\n' + YIN + '\n' + FOLLOW,
    },
  ],
  outro: `You held a moment still and followed a melody: the two halves of Neurosonde's and the disting's live tricks. The lab lends <code>freeze</code> and <code>yin</code> (its yin gives back <code>{ f0, clarity }</code>).`,
};
