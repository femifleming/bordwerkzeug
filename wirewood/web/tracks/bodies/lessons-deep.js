// The deep chapter (lessons 10 to 14): stiffness and exact tuning, grids and their limit, energy and
// loss, collisions, and a bank of modes cheap enough to play. The programs are in codes-deep.js.
import * as D from './codes-deep.js';
import { runBody, peakHz, tone, brightAt } from './phys.js';

const memo = new Map();
const base = src => { if (!memo.has(src)) memo.set(src, runBody(src)); return memo.get(src); };
/** say why a run can't be judged, else judge it */
const run = f => r => {
  if (r.stage === 'compile') return 'It didn\'t compile yet: the console and the red line say why.';
  if (r.error) return 'Fix the problem first: ' + r.error;
  if (r.info && r.info.blew) return 'It blew up: the numbers ran away.';
  return f(r);
};
const bodyRun = f => run(r => (r.samples && r.samples.length ? f(r) : 'No sound came out.'));
const num = (text, re) => { const m = re.exec(text || ''); return m ? +m[1] : NaN; };
const pk = (r, lo, hi, a = 0, b = 0.5) => peakHz(r.samples, 48000, lo, hi, a, b);
const lowest_ = r => r.samples.reduce((m, v) => Math.min(m, v), 0);
const NUM = '(-?[0-9.]+(?:e-?\\d+)?|NaN|Infinity)';
const trigs = r => num(r.stdout, /trig calls (\d+)/);

// lesson 10, step 4: the stiff string, flat until the loop's length is worked out
const piece = (src, from, to) => { if (!src.includes(from)) throw new Error('lessons-deep: missing ' + from); return src.replace(from, () => to); };
const TUNE_HEAD = `let hz = 220
let a = -0.6, stages = 8
let rest = SR / hz - stages * (1 - a) / (1 + a) + 0.2  // samples left for the line and the tuner
let N = @N
let d = @D
let eta = (1 - d) / (1 + d), tx = 0, ty = 0
function tune(x) {  // an allpass that delays low notes by about d samples
  let y = eta * x + tx - eta * ty
  tx = x; ty = y
  return y
}
print('rest', rest, ' N', N, ' d', d)`;
const tuned = (N, d) => {
  let s = D.STIFF_KS_SOL;
  s = piece(s, s.slice(s.indexOf('let N = 218'), s.indexOf('let x1 =')), TUNE_HEAD.replace('@N', N).replace('@D', d) + '\n');
  return piece(s, 'buf[at] = 0.9985 * disperse(back)', 'buf[at] = 0.9985 * tune(disperse(back))');
};
const TUNE_SOL = tuned('Math.floor(rest - 0.5)', 'rest - N  // the fraction, between 0.5 and 1.5');
const TUNE = tuned('218  // too long now', '1  // a plain one sample delay');
const T60_SOL = piece(D.LOSS_SOL, 'let sigma = 0.00002  // damping: a little energy taken every step',
  'let t60 = 3  // seconds to fall 60 dB\nlet sigma = 3 * Math.log(10) / (SR * t60)');
const T60 = piece(T60_SOL, 'let sigma = 3 * Math.log(10) / (SR * t60)', 'let sigma = 0.00002  // work it out from t60');

export const deepLessons = [
  // ------------------------------------------------------------------ 10
  { id: 'deep-stiff', title: 'stiff strings and exact tuning', minutes: 30, bench: 'body',
    chapter: 'expert: the numbers that hold', chapterNote: 'stiffness, grids, collisions, then real time',
    blurb: 'why piano partials run sharp, allpass filters, fractions of a sample, a felt hammer',
    steps: [
      { say: `<p>A guitar string is nearly perfect: partial n rings at n times the lowest. A piano string is thick and
          hard to bend, and that stiffness is an extra spring that pulls hardest on short waves. So high partials
          come out sharp. For a stiff string with hinged ends, f<sub>n</sub> = n f<sub>0</sub> √(1 + B n²). B is the
          <b>inharmonicity coefficient</b>: small numbers, rising with thickness, falling with length.</p>`,
        task: 'Each mode of this string is one resonator. Give mode n its stiff frequency.',
        solution: D.STIFF_SOL, code: D.STIFF,
        check: bodyRun(r => { const f = pk(r, 2100, 2450); return Math.abs(f - 2307.4) < 6 ? true : `Partial 10 is at ${f.toFixed(0)} Hz. With B = 0.001 it belongs near 2307 Hz.`; }),
        hints: ['Math.sqrt(1 + B * n * n) multiplies n * f0.'] },
      { say: `<p>A delay line delays every frequency by the same time, so its partials are evenly spaced. To stretch
          them, high frequencies must get round the loop sooner than low ones. An <b>allpass filter</b> does that: it
          changes when each frequency leaves and not how loud. The first order one is
          <code>y = a*x + x_before - a*y_before</code>. With a below zero, lows are held longer than highs. This delay
          against frequency is called <b>dispersion</b>.</p>`,
        task: 'Write the allpass line. The energy out must still equal the energy in, spread over many samples.',
        solution: D.ALLPASS_SOL, code: D.ALLPASS,
        check: bodyRun(r => { const ref = base(D.ALLPASS_SOL).samples;
          return ref.every((v, i) => Math.abs(v - r.samples[i]) < 1e-5) ? true : `The click comes out with a tallest sample of ${r.info.peak.toFixed(2)}; this filter gives ${base(D.ALLPASS_SOL).info.peak.toFixed(2)}. Check the signs: a times x, plus the last input, minus a times the last output.`; }),
        hints: ['x1[i] is the last input of stage i, y1[i] its last output.'] },
      { say: `<p>Now put a chain of eight allpasses inside the plucked string's loop. The program measures partials
          and works B back out of each one. Watch what happens to the lowest note too.</p>`,
        task: 'Send the returning wave through disperse( ) before it goes back in the line.',
        solution: D.STIFF_KS_SOL, code: D.STIFF_KS,
        check: bodyRun(r => { const f1 = pk(r, 150, 260), f8 = pk(r, 7.6 * f1, 8.6 * f1, 0, 0.3), q = f8 / (8 * f1);
          return q > 1.003 ? true : `Partial 8 is ${q.toFixed(4)} times 8 × partial 1: still a perfect string.`; }) },
      { say: `<p>The stretch works and the note is now far below 220 Hz: each allpass holds the lows back
          (1 − a) / (1 + a) samples, 4 here, so the loop grew by 32. The loss filter gives back 0.2 of a sample. A delay
          line only comes in whole samples, and at 220 Hz a whole sample is about 8 cents. The fraction d comes from one
          more allpass with coefficient (1 − d) / (1 + d), best kept with d between 0.5 and 1.5.</p>`,
        task: 'The bug: N was left at 218. Work out N and d so the lowest partial lands within 1.5 cents of 220 Hz.',
        solution: TUNE_SOL, code: TUNE,
        check: bodyRun(r => { const f = pk(r, 180, 260), c = 1200 * Math.log2(f / 220);
          return Math.abs(c) < 1.5 ? true : `It rings at ${f.toFixed(2)} Hz, ${c.toFixed(1)} cents from 220.`; }),
        hints: ['rest = SR / hz - stages * (1 - a) / (1 + a) + 0.2 is what the line and the tuning allpass must share.', 'N = Math.floor(rest - 0.5), d = rest - N.'] },
      { say: `<p>A piano is struck by a hammer covered in felt. Felt is a <b>nonlinear spring</b>: force = K ×
          squash<sup>p</sup>, with p above 1, so it stiffens as it is pressed. A hard blow meets stiffer felt, leaves
          sooner and puts in more high partials. Here the hammer sits an eighth of the way along the waveguide and is
          thrown twice. (The units are the program's own, not newtons.)</p>`,
        task: 'Give the felt its power law, so the hard note touches the string for less time than the soft one.',
        solution: D.HAMMER_SOL, code: D.HAMMER,
        check: bodyRun(r => { const a = num(r.output, /for (\d+)/), b = num(r.output, /and (\d+)/);
          return a > 0 && b < 0.8 * a ? true : `Contact lasts ${a} samples soft and ${b} hard. A plain spring gives the same time however hard you hit.`; }),
        hints: ['K * Math.pow(squash, p), and only while squash > 0.'] },
    ] },

  // ------------------------------------------------------------------ 11
  { id: 'deep-grid', title: 'the grid and its limit', minutes: 28, bench: 'body',
    blurb: 'finite differences on the wave equation, the Courant limit, numerical dispersion, free ends',
    steps: [
      { say: `<p>Cut the string into N spaces and keep its height at each point, now and one step ago. A point speeds
          up according to how far it lies from the middle of its two neighbours. That gives a
          <b>finite difference scheme</b>:</p>
          <p><code>next = 2*u[i] - prev[i] + λ² (u[i+1] - 2*u[i] + u[i-1])</code></p>
          <p>λ (lam) is the <b>Courant number</b>, how many spaces a wave crosses in one sample. For a string of
          pitch f0 it is 2 f0 N / SR. The same recipe works for skins, plates and air in rooms.</p>`,
        task: 'Write the scheme for the inside points.', solution: D.GRID_SOL, code: D.GRID,
        check: bodyRun(r => { const f = pk(r, 180, 260); return Math.abs(f - 220) < 2 && tone(r.samples, 48000, f, 0, 0.5) > 0.05 ? true : 'I don\'t hear a string at 220 Hz. Compare the line with the one in the text, term by term.'; }),
        hints: ['lam * lam multiplies the whole bracket.'] },
      { say: `<p>A wave may not cross more than one space in one step, because a point only hears from its direct
          neighbours. So λ ≤ 1: the <b>Courant–Friedrichs–Lewy</b> condition. Past it, the shortest wave on the grid
          grows every step until the numbers overflow.</p>`,
        task: 'Someone chose 100 spaces for middle C. Run it, then pick N from f0 and SR with λ at least 0.98.',
        solution: D.CFL_SOL, code: D.CFL,
        check: bodyRun(r => { const l = num(r.output, /lambda = ([0-9.]+)/), f = pk(r, 230, 300);
          return l >= 0.98 && l <= 1 && Math.abs(f - 261.63) < 1.5 ? true : `λ is ${l} and it rings at ${f.toFixed(1)} Hz. Use as many whole spaces as the limit allows.`; }),
        hints: ['λ = 1 means N = SR / (2 f0). Which way do you round?'] },
      { say: `<p>Below λ = 1 the grid is safe but not exact: short waves travel too slowly, so high partials come out
          flat. This is <b>numerical dispersion</b>, an error of the method that sounds like physics. For this scheme
          partial p lands at (SR / π) asin(λ sin(pπ / 2N)).</p>`,
        task: 'Write predict(p) and compare it with what the program measures.', solution: D.DISP_SOL, code: D.DISP,
        check: bodyRun(r => { const rows = [...(r.output || '').matchAll(/predicted\s+([0-9.]+)\s+measured\s+([0-9.]+)/g)];
          const bad = rows.find(m => Math.abs(m[1] - m[2]) > 2);
          return rows.length === 4 && !bad ? true : bad ? `Predicted ${(+bad[1]).toFixed(0)} Hz, measured ${(+bad[2]).toFixed(0)} Hz.` : 'Keep the four lines of output.'; }),
        hints: ['Math.asin(lam * Math.sin(p * Math.PI / (2 * N))) * SR / Math.PI'] },
      { say: `<p>The ends of a grid are its <b>boundary conditions</b>. Holding the last point at zero is a fixed end.
          A free end has no neighbour beyond it: pretend one exists that mirrors the point inside, and the pull
          becomes <code>2*λ²*(u[N-1] - u[N])</code>. One fixed and one free end is how a marimba tube or a
          flagpole behaves.</p>`,
        task: 'Free the right end. Predict the new note before you run it.', solution: D.FREE_SOL, code: D.FREE,
        check: bodyRun(r => { const lo = tone(r.samples, 48000, pk(r, 100, 120), 0, 0.5), hi = tone(r.samples, 48000, 220, 0, 0.5);
          return lo > 0.05 && hi < lo / 3 ? true : 'The right end still behaves as fixed. A free string here sounds an octave lower.'; }),
        hints: ['next[N] follows the same scheme, with the missing neighbour equal to u[N - 1].'] },
      { say: '<p>A grid string has to be in tune and stable, at any pitch a player asks for.</p>',
        quiz: { q: 'SR / (2 f0) comes to 54.5 spaces. What do you do?',
          options: ['round down to 54 spaces and set λ = 2 f0 × 54 / SR', 'round to 55 spaces and set λ = 1', 'round to 55 spaces and keep λ exact for f0', 'keep λ = 1 and accept the nearest pitch'],
          answer: 0, why: 'The pitch is carried by λ, which lands just under 1. The price is slight flatness high up.',
          wrong: { 1: 'Stable, but 55 spaces at λ = 1 rings flat of the note.', 2: 'Exact for f0 then needs λ above 1, and it blows up.', 3: 'At high pitches the nearest whole N is many cents out.' } } },
    ] },

  // ------------------------------------------------------------------ 12
  { id: 'deep-energy', title: 'energy, loss and stiffness', minutes: 28, bench: 'body',
    blurb: 'an energy meter that catches bugs, and damping set from a decay time on strings and bars',
    steps: [
      { say: `<p>A string with no losses keeps its energy. The grid has its own version of that sum: speed squared,
          plus stretch taken as <b>now times one step ago</b>. When the code is right it stays constant to the last
          digits. A meter like this finds wrong boundaries and typos long before your ears do.</p>`,
        task: 'This meter wobbles by 4%, though the string is correct. Fix the meter.', solution: D.ENERGY_SOL, code: D.ENERGY,
        check: bodyRun(r => { const d = num(r.output, new RegExp('biggest drift ' + NUM)), e = num(r.output, new RegExp('at the start ' + NUM));
          return e > 0.01 && d < 1e-9 ? true : `The energy drifts by ${d}. It should not move at all.`; }),
        hints: ['The stretch of each space is taken once from u and once from prev, then multiplied.'] },
      { say: `<p>Damping goes into the scheme as a little speed taken away every step: <code>(1 - σ)</code> on the old
          value and a division by <code>(1 + σ)</code>. With the signs right, energy only falls.</p>`,
        task: 'This string gains energy. Find the sign bug.', solution: D.LOSS_SOL, code: D.LOSS,
        check: bodyRun(r => { const e = num(r.output, new RegExp('against the start: ' + NUM));
          return e > 0.01 && e < 0.05 ? true : `After two seconds the energy is ${e.toPrecision(3)} times what it began with.`; }),
        hints: ['prev is multiplied by 1 minus σ, and everything is divided by 1 plus σ.'] },
      { say: `<p>Players and builders think in decay time. <b>T60</b> is the seconds it takes to fall 60 dB, which is
          a factor of 1000 in amplitude. Here amplitude shrinks by about (1 − σ) per sample, so after SR × T60 samples
          it must be 1/1000: σ = 3 ln 10 / (SR × T60).</p>`,
        task: 'Set sigma from t60.', solution: T60_SOL, code: T60,
        check: bodyRun(r => { const e = num(r.output, new RegExp('against the start: ' + NUM));
          return e > 7e-5 && e < 1.4e-4 ? true : `Energy left after 2 s: ${e.toPrecision(3)}. A T60 of 3 s leaves about 1.0e-4.`; }),
        hints: ['3 * Math.log(10) / (SR * t60)'] },
      { say: `<p>A metal bar has no tension, only stiffness. The force on a point now depends on how the <i>bend</i>
          changes around it, which reaches two neighbours each side: 1, −4, 6, −4, 1. The stability limit is on a new
          number, μ ≤ 1/2, and it allows far fewer points than a string has. Its modes are not harmonic: hinged, they
          go as 1, 4, 9 (the grid pulls the upper ones a little low).</p>`,
        task: 'Write the bend with at(i), which already mirrors the hinged ends.', solution: D.BAR_FD_SOL, code: D.BAR_FD,
        check: bodyRun(r => { const a = pk(r, 80, 150, 0, 1), b = pk(r, 300, 600, 0, 1);
          return Math.abs(a - 110) < 2 && b / a > 3.8 && b / a < 4.1 ? true : `I find ${a.toFixed(0)} and ${b.toFixed(0)} Hz. A hinged bar at 110 Hz has its next mode near 437.`; }),
        hints: ['at(i+2) - 4*at(i+1) + 6*at(i) - 4*at(i-1) + at(i-2)'] },
      { say: '<p>Choosing what to watch when something goes wrong.</p>',
        quiz: { q: 'A new plate model sounds fine for ten seconds, then explodes. What tells you the most, soonest?',
          options: ['an energy meter with the losses set to zero', 'turning the output down', 'clipping every point to ±1', 'raising the damping until it stays quiet'],
          answer: 0, why: 'Without loss the sum must be constant, so any drift shows in the first few hundred steps.',
          wrong: { 1: 'The model is still diverging inside.', 2: 'It hides the fault and leaves a buzzing block.', 3: 'A small instability is masked until a setting changes.' } } },
    ] },

  // ------------------------------------------------------------------ 13
  { id: 'deep-hit', title: 'collisions and stretch', minutes: 30, bench: 'body',
    blurb: 'walls, oversampling, a curved bridge, a rattle coupled to a head, pitch glide',
    steps: [
      { say: `<p>A collision is a spring that exists only while two things overlap: force = K × dent when the dent is
          positive, otherwise nothing. This is the <b>penalty method</b>. A larger K means less sinking in.</p>`,
        task: 'Write the wall\'s push.', solution: D.STOP_SOL, code: D.STOP,
        check: bodyRun(r => lowest_(r) > -0.25 ? true : `The weight still reaches ${(lowest_(r) * 2).toFixed(2)}, far past the wall at -0.3.`) },
      { say: `<p>Make the wall forty times harder and the step is too long for it: the weight goes deep in one step,
          gets an enormous push and leaves with more energy than it brought. The usual cure is <b>oversampling</b>,
          several physics steps per sample of sound. It costs that many times more.</p>`,
        task: 'It was let go at 1 and flies past 40. Fix it without softening the wall.', solution: D.STIFF_WALL_SOL, code: D.STIFF_WALL,
        check: bodyRun(r => { const far = num(r.output, new RegExp('ever got: ' + NUM));
          return !/let Kc = 4e9/.test(r.code || 'let Kc = 4e9') ? 'Keep the wall at 4e9.' : far < 1.02 && lowest_(r) > -0.25 ? true : `The furthest it got is ${far.toFixed(2)}.`; }),
        hints: ['Change sub. Try 4, then 8.'] },
      { say: `<p>A sitar or tanpura string lies down on a wide, gently curved bridge, the <b>jawari</b>. The contact
          point moves as the string swings, and keeps throwing energy up into high partials. On a grid that is the
          penalty spring again, at the 16 points nearest the end, against a bone that drops as j².</p>`,
        task: 'For j from 1 to K: if point N − j is below the bone, push next[N − j] up by Kc times the dent.',
        solution: D.BRIDGE_SOL, code: D.BRIDGE,
        check: bodyRun(r => { const br = brightAt(r.samples, 48000, 0.05, 0.8), top = num(r.output, new RegExp('against the start: ' + NUM));
          return br > 0.35 && top < 1.01 ? true : br <= 0.35 ? 'It still sounds like a plain string: no buzz.' : `The energy reached ${top} times its start: the bone is adding energy.`; }),
        hints: ['dent = -curve * j * j - u[N - j]'] },
      { say: `<p><b>Coupling</b> means two bodies acting on each other, with equal and opposite forces. Here a wire
          rests on a drum head (five modes). The head throws the wire off, the wire falls back and slaps it.
          That is a snare in miniature.</p>`,
        task: 'Write the contact force between head and wire.', solution: D.RATTLE_SOL, code: D.RATTLE,
        check: bodyRun(r => { const n = num(r.output, /touching for (\d+)/);
          return n > 100 && n < 47000 ? true : `They were touching for ${n} of 48000 samples. They should meet and part again and again.`; }),
        hints: ['dent is already worked out; the force is one sided.'] },
      { say: `<p>Pull a string far and it gets longer, so tighter, so sharper: a hard pluck starts high and glides
          down. Here tension, and so λ², follows the average stretch. But λ is now moving, and it began right at the
          limit.</p>`,
        task: 'Run it and it blows up. Leave room under λ = 1 for the highest the tension will reach.',
        solution: D.TENSION_SOL, code: D.TENSION_BUG,
        check: bodyRun(r => { const top = num(r.output, /highest it reached: ([0-9.]+)/), a = pk(r, 170, 240, 0.02, 0.12), b = pk(r, 170, 240, 1, 1.2);
          return top < 1 && a - b > 3 ? true : `Highest λ² is ${top}, and the pitch goes from ${a.toFixed(1)} to ${b.toFixed(1)} Hz. I want the glide, and λ² under 1.`; }),
        hints: ['Make N smaller: Math.floor(0.85 * SR / (2 * f0)).'] },
    ] },

  // ------------------------------------------------------------------ 14
  { id: 'deep-real', title: 'a body that runs in real time', minutes: 35, bench: 'c', lang: 'c',
    blurb: 'what a mode costs, denormals, control rate, and a body of your own in C',
    steps: [
      { say: `<p>A plug-in has 1/48000 s, about 21 µs, for each sample, shared with everything else. A bank of modes is
          the cheapest way to make a body ring, if nothing in the inner loop is worked out twice. <code>cosf</code>
          and <code>sinf</code> cost many multiplies each. This program counts them and times itself. Separate arrays
          (a <b>struct of arrays</b>) also let the compiler treat several modes at once, though it cannot reorder a
          float sum without permission.</p>`,
        task: 'Move everything that never changes out of tick( ). Keep the checksum.', solution: D.C_FAST, code: D.C_SLOW,
        check: run(r => { const c = trigs(r);
          return !/checksum \d/.test(r.stdout || '') ? 'Keep the printed lines.' : c <= 200 && Math.abs(num(r.stdout, /checksum ([0-9.]+)/) / 9692.22 - 1) < 0.02 ? true : c > 200 ? `${c} trig calls. Work out each mode's coefficients once, before the loop over samples.` : 'The sound changed: the checksum is different.'; }),
        hints: ['c1 = 2 r cos w, c2 = r², b = sin w × gain: three arrays filled in main.'] },
      { say: `<p>A ringing filter fed silence decays for ever towards zero. Floats below about 1e-38 are
          <b>subnormal</b>, and on many processors, x86 above all, arithmetic on them is many times slower. The CPU
          meter jumps just after the music stops. Flush tiny values to zero, or switch the processor's
          flush-to-zero mode on.</p>`,
        task: 'Get the count of subnormal numbers to 0 without changing the first second.', solution: D.C_DENORMAL_SOL, code: D.C_DENORMAL,
        check: run(r => { const n = num(r.stdout, /met: (\d+)/), rms = num(r.stdout, /rms ([0-9.]+)/);
          return n === 0 && rms > 0 ? true : `${n} subnormal numbers, rms ${rms}.`; }),
        hints: ['If fabsf(y) is below 1e-18f, set y to 0.'] },
      { say: `<p>Pitch glide means new coefficients while it rings, and that brings cosf back. A glide that takes a
          quarter of a second does not need 48000 updates a second. Update every 32 samples: the
          <b>control rate</b>. Go much slower and you hear steps.</p>`,
        task: 'Retune every 32 samples.', solution: D.C_GLIDE_SOL, code: D.C_GLIDE,
        check: run(r => { const c = trigs(r);
          if (!r.samples) return 'No sound came out.';
          const a = peakHz(r.samples, r.sr, 180, 230, 0, 0.1), b = peakHz(r.samples, r.sr, 180, 230, 1.2, 1.8);
          return c <= 200000 && a - b > 2 ? true : c > 200000 ? `${c} trig calls in two seconds.` : `The glide is gone: ${a.toFixed(1)} to ${b.toFixed(1)} Hz.`; }),
        hints: ['if (n % 32 == 0) retune(...)'] },
      { say: `<p>Measure one mode's cost on the machine that will play it, then divide: at 2 ns a mode (an example, use
          your own number) one core fits about 10000 per sample, and a synth with 16 voices gets about 600 each, with
          nothing left for anything else.</p>`,
        quiz: { q: 'Eight voices of 200 modes use too much CPU. What do you cut first?',
          options: ['modes that are very quiet, very short or above Nyquist, per note', 'the sample rate, to 22 kHz, for the whole plug-in', 'the decay times of all modes by half', 'every second mode'],
          answer: 0, why: 'They cost the same as loud ones and you cannot hear them, or worse, they alias.',
          wrong: { 1: 'Everything above 11 kHz is lost, and the host still runs at its own rate.', 2: 'A mode costs the same per sample however long it rings, unless you stop computing it.', 3: 'That changes the instrument itself.' } } },
      { say: `<p>The capstone. Describe a body as a list of modes (frequency, T60, gain): a bell, a plate or
          something you measured from a recording. Then make it safe: refuse modes at or above half the sample rate,
          and keep the silence out of the subnormals.</p>`,
        task: 'Build at least 24 modes, strike it, and report 0 subnormals.', solution: D.C_BODY_SOL, code: D.C_BODY,
        check: run(r => { const m = num(r.stdout, /modes (\d+)/), c = num(r.stdout, /trig (\d+)/), t = num(r.stdout, /subnormal (\d+)/);
          if (!(m >= 24)) return `${m || 0} modes so far. Use loops in build( ).`;
          if (t !== 0) return `${t} subnormal numbers in two seconds.`;
          if (c > 600) return `${c} trig calls: keep cosf and sinf out of the sample loop.`;
          const peak = r.sound ? r.sound.peak : 0;
          return peak > 0.02 && peak <= 1.5 ? true : `The loudest sample is ${peak.toFixed(3)}. Adjust the gains.`; }),
        hints: ['A hinged plate: f = f11 (m²/a² + n²) / (1/a² + 1).', 'Flush in the loop: if (fabsf(y) < 1e-18f) y = 0;'] },
    ] },
];

export const deepPuzzles = [
  { id: 'bodies-a440', title: 'exactly A', bench: 'body', lang: 'bodies',
    say: '<p>This grid string rounds 54.5 spaces up and sets λ to 1. It is flat.</p>',
    task: 'Make it ring within 1 cent of 440 Hz.', code: D.P_A440, solution: D.P_A440_SOL,
    check: bodyRun(r => { const c = 1200 * Math.log2(pk(r, 400, 480) / 440);
      return Math.abs(c) < 1 ? true : `It is ${c.toFixed(1)} cents out.`; }),
    hints: ['Which of N and λ can take a fraction?'] },
];
