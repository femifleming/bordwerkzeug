// bodies: physical modelling. Instead of describing a sound (an oscillator, an envelope), describe
// the thing that makes it (a mass, a spring, a string, a skin, a bow) and let it move, one tiny step
// of time after another. The sound is whatever the body does.
//
//   benches   body  your JavaScript, with show( ) to watch the body move (bench.js, phys.js)
//             c     C through clang (iron's bench), for the real thing
//             rig   a plug-in recipe in plug's test rig, and plug's real VST3/AU build button
import { bodyBench } from './bench.js';
import { runBody, analyse, pitch, rmsAt, brightAt, goertzel, strongest, lowest } from './phys.js';
import * as K from './codes.js';
import { deepLessons, deepPuzzles } from './lessons-deep.js';
import { makeCBench } from '../iron/cbench.js';
import { rigBench } from '../plug/benches.js';

// ---- helpers the checks share
const info = r => r.info || (r._info = r._info || analyse(r.samples, r.sr || 48000));
const near = (a, b, tol) => Math.abs(a - b) <= tol;
const code = r => r.code || '';
/** null when there's a sound worth judging, otherwise why not (said kindly) */
function heard(r) {
  if (r.stage === 'compile') return 'It didn\'t compile yet: the console and the red line say why.';
  if (r.error && !r.samples) return 'Fix the problem first: ' + r.error;
  if (!r.samples || !r.samples.length) return 'No sound came out: is there a sound( ... ) (or play( ... )) around it?';
  const i = info(r);
  if (i.blew) return 'It blew up: the numbers ran away to huge values. Undo the last change and look again.';
  if (i.silent) return 'It came out silent.';
  return null;
}
const hz = (r, a = 0.05, b = 0.25) => pitch(r.samples, r.sr || 48000, a, b);
const pitchIs = (r, want, tol, a, b) => { const f = hz(r, a, b); return near(f, want, tol) ? true : `I hear about ${f ? f.toFixed(1) : 'no clear'} Hz; I want ${want} Hz.`; };
const memo = new Map();
/** run a program (a starter, an answer) once and remember it: the checks compare against it */
const base = src => { if (!memo.has(src)) memo.set(src, runBody(src)); return memo.get(src); };
const g = (r, f, a, b) => goertzel(r.samples, r.sr || 48000, f, a, b);

// the editor: JavaScript's colours, plus this bench's words for Tab to complete
const JS_RULES = [
  [/\/\/.*/, 'c'], [/\/\*[\s\S]*?\*\//, 'c'], [/'(?:\\.|[^'\\])*'|"(?:\\.|[^"\\])*"|`(?:\\.|[^`\\])*`/, 's'],
  [/\b(?:let|const|var|function|return|if|else|for|while|of|in|new|true|false|null|undefined|break|continue)\b/, 'k'],
  [/\b\d+(?:\.\d+)?(?:e-?\d+)?\b/, 'n'], [/\b(?:sound|show|play|print|mtof|SR)\b/, 'v'], [/[A-Za-z_$][\w$]*(?=\s*\()/, 'f'], [/[{}()[\];,.]/, 'p'],
];
const BODY_LANG = {
  rules: JS_RULES,
  words: ['let', 'const', 'function', 'return', 'if', 'else', 'for', 'of', 'while', 'new', 'true', 'false',
    'Math', 'Math.sin', 'Math.cos', 'Math.random', 'Math.floor', 'Math.round', 'Math.ceil', 'Math.abs', 'Math.min', 'Math.max', 'Math.PI', 'Math.exp', 'Math.pow', 'Math.tanh', 'Math.sqrt',
    'Float32Array', 'Array', 'fill', 'length', 'push', 'map', 'sound', 'show', 'play', 'print', 'mtof', 'SR'],
  snippets: { for: 'for (let i = 0; i < $; i++) {\n  \n}', fn: 'function $() {\n  \n}', if: 'if ($) {\n  \n}',
    snd: 'sound(n => {\n  $\n  return 0\n}, 1)' },
  comment: '//', pairs: '()[]{}""\'\'``',
};

export default {
  id: 'bodies', name: 'bodies', tagline: 'physical modelling: strings, skins, bells, sitar', glyph: '≋', color: '#f0b88a', ink: '#0c0c0c', order: 16, hp: 10,
  lang: 'bodies',
  languages: { bodies: BODY_LANG },
  css: 'tracks/bodies/style.css',
  about: `<p>Every other synth here <i>describes</i> a sound: a sine, an envelope, a filter. Physical modelling
    describes the <b>thing</b> instead (a weight on a spring, a string, a drum skin, a bow) and lets it move,
    one tiny step of time after another. Whatever it does is the sound. Pluck it harder and it changes the way
    a real one would, because it <i>is</i> one, in numbers.</p>
    <p>You'll start with one mass bobbing on one spring, and end with a sitar: a string that buzzes on its
    jawari bridge while thirteen strings nobody touched ring along. That's your own <b>Tantri</b>, and the
    physical engines inside <b>Neurosonde</b> (strings, modal, membrane, bowed, scanned): by the end you'll be
    able to read their source and see every part. JavaScript first, where you can watch the body move; then
    C, and a plug-in of your own.</p>`,
  benches: { body: bodyBench, c: makeCBench({ lang: 'c', color: '#f0b88a' }), rig: rigBench },

  lessons: [
    // ------------------------------------------------------------------ 1
    {
      id: 'spring', title: 'a weight on a spring', minutes: 12, bench: 'body',
      chapter: 'strings and bars', chapterNote: 'from one mass to a bank of modes',
      blurb: 'stepping through time: displacement, velocity, force, and why simulations blow up',
      steps: [
        {
          say: `<p>Hang a weight on a spring, pull it down and let go: it bobs up and down. Do that fast enough and
            it's a note. Every instrument in this module is that idea, many times over.</p>
            <p>The words, once each:</p>
            <ul><li><b>displacement</b> <code>x</code>: how far the weight is from where it would rest (minus is the other way).</li>
            <li><b>velocity</b> <code>v</code>: how fast it's moving, and which way.</li>
            <li><b>force</b>: the push or pull on it. A spring pulls back harder the further you stretch it:
            <code>force = -k * x</code>. <code>k</code> is the <b>stiffness</b>; the minus means "back towards rest".</li>
            <li><b>acceleration</b> <code>a</code>: how fast the velocity changes. Newton: <code>a = force / m</code>, so a heavier
            <b>mass</b> <code>m</code> is harder to get moving.</li></ul>
            <p>A computer can't do "smoothly": it does <b>steps</b>. Each step is <code>dt</code> seconds long (here one
            sample, 1/48000 s). Every step: work out the force, let it nudge the velocity, let the velocity nudge the
            position. That's called <b>numerical integration</b>: adding up lots of tiny changes.</p>
            <p><code>sound(n => { ... }, 1)</code> runs the part in <code>{ }</code> once for every sample of one
            second (<code>n</code> counts them) and plays what it gives back. <code>show(x)</code> photographs the
            weight so you can watch it in slow motion. <code>**</code> means "to the power of".</p>`,
          task: `Run it: watch it bob, hear 220 Hz. Then make it ring at 330 Hz by changing one number.`,
          code: K.SPRING,
          check: r => heard(r) || pitchIs(r, 330, 3),
          hints: ['The 220 inside <code>k</code> is the frequency it was built for.'],
          solution: K.SPRING_330,
        },
        {
          say: `<p>Here's the same weight, with the two nudges done the other way round: move first with the old
            velocity, then change the velocity. That's the obvious way to write it (it's called <b>Euler's method</b>),
            and it's broken.</p>
            <p>Each step it overshoots a tiny bit, so the weight gains a little energy from nowhere. A tiny bit,
            48000 times a second: the swing grows and grows until the numbers are astronomical. Simulations <b>blow up</b>
            like this all the time; most of the craft is in keeping them from it.</p>`,
          task: `Run it and see it blow up (the bench won't play that). Then swap the two lines so the velocity changes first.`,
          code: K.EULER,
          check: r => {
            if (r.error && !r.samples) return 'Fix the problem first: ' + r.error;
            if (info(r).blew) return 'Still blowing up: change v first, then use the new v to move x.';
            if (heard(r)) return heard(r);
            if (info(r).decay < 0.8) return 'It shouldn\'t die away yet (there\'s no damping): keep the two lines, just in the other order.';
            return pitchIs(r, 220, 3);
          },
          hints: ['<code>v = v + a * dt</code> goes above <code>x = x + v * dt</code>.'],
          solution: K.EULER_FIXED,
        },
        {
          say: `<p>Real things don't ring forever: air, heat and friction take a little energy every moment. That's
            <b>damping</b>: a force against the velocity, <code>-c * v</code>. Moving fast, it drags hard; standing
            still, it does nothing.</p>
            <p>With damping the weight's swings shrink smoothly: the sound <b>decays</b>. Every body in this module
            has a line like this somewhere: it's what makes a pluck a pluck and not an organ.</p>`,
          task: `Give <code>c</code> a value so the note dies away within the second. Try 2, then 20, then 2000.`,
          code: K.DAMPED,
          check: r => {
            if (heard(r)) return heard(r);
            if (info(r).decay > 0.2) return 'It still rings to the end: make c bigger.';
            return pitchIs(r, 220, 6);
          },
          hints: ['<code>let c = 20</code>'],
          solution: K.DAMPED_SOL,
        },
        {
          say: `<p>With c = 2000 it didn't ring at all: it crept back to rest without bobbing. That's <b>over-damped</b>,
            like a door closer. Between "rings forever" and "never rings" is every pluck, knock and bonk you know.</p>
            <p>The pitch of a weight on a spring is <code>√(k / m) / 2π</code>: stiffer is higher, heavier is lower.
            That square root is why <code>k</code> had a <code>** 2</code> in it.</p>`,
          quiz: { q: 'You make the spring four times stiffer (k × 4). What happens to the pitch?',
            options: ['it goes up four octaves', 'it goes up one octave (twice the frequency)', 'it stays the same, only louder'], answer: 1,
            why: 'Yes: √4 = 2, and twice the frequency is an octave. Halve the mass for the same lift? No: you\'d need a quarter of it.',
            wrong: { 0: 'Four times the stiffness, but the pitch follows its square root.', 2: 'Stiffness changes how fast it swings: that\'s pitch.' } },
        },
      ],
      outro: `A mass, a spring, damping, and stepping through time. Everything else here is lots of these, joined together.`,
    },

    // ------------------------------------------------------------------ 2
    {
      id: 'pluck', title: 'the pluck: Karplus–Strong', minutes: 14, bench: 'body',
      blurb: 'a delay line full of noise, averaged as it goes round: a string, in six lines',
      steps: [
        {
          say: `<p>In 1983 Kevin Karplus and Alex Strong found the cheapest string ever. Take a short list of
            random numbers (<b>noise</b>: the sound of a pluck's first instant, all jagged). Play it, and as each
            number comes out, put it back in at the end. Round and round.</p>
            <p>That list is a <b>delay line</b>: what goes in comes out N samples later. Here N is 100, so the same
            100 samples repeat 480 times a second (48000 / 100): a buzzy 480 Hz note. Pitch comes from the
            <i>length</i>, just like a real string.</p>
            <ul><li><code>Math.random()</code> gives a number from 0 to 1, so <code>Math.random() * 2 - 1</code> is −1 to 1.</li>
            <li><code>%</code> is "what's left after dividing": <code>(at + 1) % N</code> counts 0, 1, … 99, 0, 1…
            It's how an array becomes a loop.</li>
            <li><code>show(buf)</code> every 20 samples lets you watch what's inside the loop.</li></ul>`,
          task: `Run it. Then change N so it plays 220 Hz (N = 48000 / 220, rounded).`,
          code: K.KS,
          check: r => heard(r) || pitchIs(r, 220, 2.5),
          hints: ['48000 / 220 is about 218.'],
          solution: K.KS_220,
        },
        {
          say: `<p>It buzzes forever, because nothing changes. A real string loses its sharp corners first: high
            frequencies die faster than low ones. Karplus and Strong's trick: instead of putting each sample back as
            it was, put back the <b>average</b> of it and its neighbour.</p>
            <p>Averaging smooths jagged edges away, a little more each time round. That's a <b>lowpass filter</b>
            (it lets the lows pass and dulls the highs), sitting inside the loop. Times 0.996 takes a little
            off everything as well (that's the damping from lesson 1).</p>
            <p>Watch the picture: the noise smooths into a soft wave. Listen: a pluck.</p>`,
          task: `Replace <code>buf[at] = y</code> with <code>buf[at] = 0.996 * 0.5 * (y + buf[(at + 1) % N])</code>, and run it.`,
          code: K.KS_220.replace('}, 1)', '}, 2)'),
          check: r => {
            if (heard(r)) return heard(r);
            const s = r.samples;
            if (info(r).decay > 0.3) return 'It doesn\'t die away yet: put back the average of y and the next sample, times 0.996.';
            if (brightAt(s, 48000, 1, 1.5) > 0.7 * brightAt(s, 48000, 0, 0.1)) return 'It should get darker as it rings: average with the neighbour.';
            return pitchIs(r, 220.7, 3);
          },
          hints: ['The neighbour is <code>buf[(at + 1) % N]</code>.'],
          solution: K.KS_AVG,
        },
        {
          say: `<p>The average of a sample and the one after it sits half a sample along, so the loop is really
            <code>N - 0.5</code> long and the pitch is <code>48000 / (N - 0.5)</code>. To aim at a note,
            work backwards: <code>N = 48000 / Hz + 0.5</code>, rounded.</p>
            <p><code>mtof(note)</code> turns a MIDI note number (60 is middle C, each 1 is one piano key) into Hz.</p>`,
          task: `Play MIDI note 64 (the E above middle C, 329.6 Hz).`,
          code: K.KS_NOTE,
          check: r => heard(r) || pitchIs(r, 329.6, 3),
          solution: K.KS_NOTE_SOL,
        },
        {
          say: `<p>Rounding N to a whole number puts most notes a little out of tune: there's no string 145.6 samples
            long. Lesson 3 fixes that.</p>
            <p>Now the pick. Noise is a hard, sharp pluck: a metal plectrum. Smooth the noise before you start (each
            value averaged with the one before it) and it's a softer pluck: a thumb. Tantri's sitar has exactly this
            knob, called <b>mizrab</b> after the wire plectrum sitar players wear on a finger.</p>`,
          task: `Smooth the starting noise (twice is nicer than once) so the attack is darker.`,
          code: K.KS_SOFT,
          check: r => {
            if (heard(r)) return heard(r);
            const was = base(K.KS_SOFT);
            return brightAt(r.samples, 48000, 0, 0.05) < 0.8 * brightAt(was.samples, 48000, 0, 0.05) ? true : 'The start is as bright as before: average each buf[i] with buf[i - 1] before the sound starts.';
          },
          hints: ['<code>for (let i = 1; i &lt; N; i++) buf[i] = 0.5 * (buf[i] + buf[i - 1])</code>'],
          solution: K.KS_SOFT_SOL,
        },
        {
          quiz: { q: 'A Karplus–Strong string with N = 100 (and the averaging). Its pitch is about…',
            options: ['100 Hz', '481 Hz (48000 / 99.5)', '4800 Hz'], answer: 1,
            why: 'Yes: the loop is 99.5 samples, so it comes round 481 times a second. Shorter loop, higher note: a shorter string.' },
        },
      ],
      outro: `A delay line, noise, an average: a string. Neurosonde's strings engine is 24 of these.`,
    },

    // ------------------------------------------------------------------ 3
    {
      id: 'waveguide', title: 'a string as two waves', minutes: 16, bench: 'body',
      blurb: 'digital waveguides: where you pluck, losing the highs at the bridge, tuning between samples',
      steps: [
        {
          say: `<p>Karplus–Strong works, but it hides the string. Here's the real thing. In 1747 d'Alembert showed
            that anything a string does is <b>two shapes travelling in opposite directions</b>, added together. When a
            shape reaches a fixed end it bounces back <b>upside down</b>.</p>
            <p>So: two arrays. <code>R</code> moves one step right each sample, <code>L</code> one step left. At the
            <b>nut</b> (the far end) and the <b>bridge</b> (the end that shakes the body) what arrives is sent back
            the other way, times −1. The string itself, the thing you'd see, is <code>R + L</code> at every point.
            This is a <b>digital waveguide</b>: Julius Smith's idea (1987), and how Tantri's strings work.</p>
            <p>You pluck by pulling the string into a triangle and letting go: half the triangle sets off each way.
            <code>R.map((r, k) => r + L[k])</code> makes a new array: for each place <code>k</code>, R and L added.</p>`,
          task: `Run it and watch: the triangle splits in two, the halves race off, bounce, and meet again.`,
          code: K.WG,
          check: r => heard(r) || (!r.shapes.length ? 'Keep the show( ) line so you can watch it.' : pitchIs(r, 220.2, 3)),
          solution: K.WG,
        },
        {
          say: `<p>A trip there and back is <code>2 * M</code> steps (218), so the pitch is 48000 / 218 = 220.2 Hz.</p>
            <p>Where you pluck changes the colour. A string plucked exactly in the middle can't make any
            <b>harmonic</b> (the 2×, 3×, 4×… frequencies above the note) that has a still point there: so every even
            harmonic vanishes, and it sounds hollow, almost like a clarinet. Plucked near the end, it's bright and
            twangy: that's why guitarists pick near the bridge for a bright sound.</p>`,
          task: `Pluck it in the middle.`,
          code: K.WG,
          check: r => {
            if (heard(r)) return heard(r);
            const f = 220.18, h1 = g(r, f, 0.05, 0.5), h2 = g(r, 2 * f, 0.05, 0.5), h3 = g(r, 3 * f, 0.05, 0.5);
            if (h2 > 0.05 * h1) return 'There\'s still a strong second harmonic: pluckAt = 0.5 is the middle.';
            return h3 > 0.03 * h1 ? true : 'Odd harmonics should still be there.';
          },
          solution: K.WG_MID,
        },
        {
          say: `<p>Every round trip loses <code>× 0.995</code> evenly, highs and lows alike, so the note stays as
            bright at the end as at the start: wrong. A real bridge (and the air, and the string's own stiffness)
            takes more of the highs.</p>
            <p>Put lesson 2's trick at the bridge: send back the <b>average</b> of what just arrived and what arrived
            the sample before. That's the <b>loss filter</b>. Tantri's has a knob for how dark it is.</p>`,
          task: `At the bridge, send back <code>-0.5 * (toBridge + last) * 0.999</code>, then remember <code>last = toBridge</code>.`,
          code: K.WG_LOSS,
          check: r => {
            if (heard(r)) return heard(r);
            const f = hz(r) || 220, highs = (a, b) => [6, 7, 8, 9].reduce((x, k) => x + g(r, k * f, a, b), 0) / (g(r, f, a, b) || 1e-9);
            return highs(0.8, 1.4) < 0.6 * highs(0.02, 0.2) ? true : 'It should get darker as it rings: average toBridge with last at the bridge.';
          },
          hints: ['Two lines: <code>L[M - 1] = -0.5 * (toBridge + last) * 0.999</code> and <code>last = toBridge</code>.'],
          solution: K.WG_LOSS_SOL,
        },
        {
          say: `<p>Tuning. At 1100 Hz the loop should be 43.64 samples, but <code>2 * M</code> can only be a whole
            number: 44 gives 1090.9 Hz, a sixth of a semitone flat. High notes are the worst: the loop is short, so a
            fraction of a sample is a big share of it.</p>
            <p>The fix is a <b>fractional delay</b>: read <i>between</i> two samples. Reading the one just before the end
            makes the loop one sample shorter; reading a mix, <code>R[M - 1] * (1 - frac) + R[M - 2] * frac</code>,
            makes it <code>frac</code> shorter. That mix is <b>linear interpolation</b>, the same thing as a CSS
            gradient between two colours.</p>`,
          task: `Read between the last two samples, so the string plays 1100 Hz, not 1091.`,
          code: K.WG_TUNE,
          check: r => {
            if (heard(r)) return heard(r);
            const f = strongest(r.samples, 48000, 1060, 1140, 0.02, 0.5, 1);
            return near(f, 1100, 2.5) ? true : `It rings at about ${f.toFixed(1)} Hz; I want 1100. Use frac to read between R[M - 1] and R[M - 2].`;
          },
          hints: ['<code>let toBridge = R[M - 1] * (1 - frac) + R[M - 2] * frac</code>'],
          solution: K.WG_TUNE_SOL,
        },
        {
          quiz: { q: 'You pluck a third of the way along. Which harmonics go missing?',
            options: ['the even ones (2, 4, 6…)', 'every third one (3, 6, 9…)', 'none: only the middle does that'], answer: 1,
            why: 'Yes: harmonics 3, 6, 9… all have a still point a third of the way along, exactly where you pulled, so the pluck can\'t start them.' },
        },
      ],
      outro: `Two travelling waves, two bounces, a loss filter and a fractional delay: that's a waveguide string, and the core of Tantri's ContactString.`,
    },

    // ------------------------------------------------------------------ 4
    {
      id: 'modes', title: 'modes: bars, bells, Rings', minutes: 14, bench: 'body',
      blurb: 'modal synthesis: a bank of resonators, one for every way a body can ring',
      steps: [
        {
          say: `<p>Strike a glass, a bar, a bell: it rings at a handful of frequencies at once, each fading at its
            own speed. Each of those is a <b>mode</b>: one way the body can vibrate. The surprise is that each mode
            behaves exactly like the weight on a spring from lesson 1.</p>
            <p>So we don't need to simulate the glass: just one damped spring per mode. This version does the spring's
            maths exactly (no stepping errors, it can't blow up) as a tiny <b>resonator</b> filter: the new output is
            made from the last two outputs.</p>
            <ul><li><code>w</code>: how far round a circle it turns each sample (its frequency).</li>
            <li><code>r</code>: how much is left after each sample (its damping), worked out from <code>t60</code>,
            the seconds it takes to fade to a thousandth.</li>
            <li><code>x</code>: what hits it. Here a single 1 at the start: a strike.</li></ul>`,
          task: `Run it. Then make it ring at 330 Hz, for at least 3 seconds (t60).`,
          code: K.MODE,
          check: r => {
            if (heard(r)) return heard(r);
            if (info(r).decay < 0.01) return 'It fades too fast: make t60 at least 3.';
            return pitchIs(r, 330, 3);
          },
          solution: K.MODE_SOL,
        },
        {
          say: `<p>A <b>bank</b> of modes is an instrument. A bar of wood or metal, free at both ends, rings at
            1, 2.756, 5.404, 8.933… times its lowest frequency (Lord Rayleigh worked these out in 1877). Not whole
            numbers: that's why a marimba bar sounds like a bar and not a string. Higher modes die faster.</p>
            <p>New JavaScript: <code>{ w: …, r: … }</code> is an <b>object</b>, a bundle of named values, written
            like a CSS rule: name, colon, value. <code>m.w</code> reads one. <code>ratios.map((q, i) => ...)</code>
            makes one object for each ratio.</p>`,
          task: `Add a fifth mode to the bar: ratio 13.34 (ring 0.1 s, loudness 0.15).`,
          code: K.BAR,
          check: r => {
            if (heard(r)) return heard(r);
            if (g(r, 220, 0, 0.5) < 0.02) return 'Keep the first mode at 220 Hz.';
            return g(r, 220 * 13.34, 0, 0.05) > 0.002 ? true : 'I can\'t hear a mode at 13.34 × 220 Hz: add 13.34 to ratios, and a t60 and an amp for it.';
          },
          hints: ['Each list gets one more number: ratios <code>…, 13.34</code>, t60s <code>…, 0.1</code>, amps <code>…, 0.15</code>.'],
          solution: K.BAR5,
        },
        {
          say: `<p>A church bell's modes have names: the <b>hum</b> (half the note), the <b>prime</b>, the
            <b>tierce</b> (1.2: a minor third, which is why bells sound a little sad), the <b>quint</b> (1.5), the
            <b>nominal</b> (2, the note you name), and more above. The low ones ring for many seconds.</p>`,
          task: `Turn the bar into a bell: ratios 0.5, 1, 1.2, 1.5, 2 (more if you like), with the low ones ringing longest.`,
          code: K.BAR,
          check: r => {
            if (heard(r)) return heard(r);
            const miss = [[0.5, 'the hum (0.5)'], [1.2, 'the tierce (1.2)'], [2, 'the nominal (2)']].find(([q]) => g(r, 220 * q, 0, 1) < 0.01);
            if (miss) return `I can't hear ${miss[1]}.`;
            return g(r, 110, 1.4, 2) > 0.004 ? true : 'The hum should still be ringing at the end: give it a long t60 (3 or 4 seconds).';
          },
          solution: K.BELL,
        },
        {
          say: `<p>Struck once, a bank of modes is a bell. Fed noise all the time, the same bank sings: each mode
            picks out its own frequency from the hiss and rings with it. That's how <b>Rings</b> (Mutable Instruments'
            resonator module) works, and Neurosonde's modal engine: 40 modes after Rings, with two ways in, a strike
            (one impulse into every mode) and a <i>stir</i> of noise.</p>`,
          task: `Feed the bell soft noise for the first second instead of one strike: <code>n &lt; SR ? (Math.random() * 2 - 1) * 0.03 : 0</code>.`,
          code: K.BELL_STRIKE,
          check: r => {
            if (heard(r)) return heard(r);
            const s = r.samples;
            if (rmsAt(s, 48000, 0.6, 0.95) < 1.2 * rmsAt(s, 48000, 0, 0.1)) return 'It should swell while the noise feeds it: make x noise for the first second.';
            return g(r, 440, 0.6, 0.95) > 3 * g(r, 380, 0.6, 0.95) ? true : 'The modes should stand out from the noise.';
          },
          solution: K.BELL_STIR,
        },
        {
          quiz: { q: 'Rings (and Neurosonde\'s modal engine) has a knob that goes from "string" to "bell". What does it change?',
            options: ['the loudness of each mode only', 'the ratios between the modes: whole numbers for a string, bar and bell ratios further along', 'how fast the noise is'], answer: 1,
            why: 'Yes. Modes at 1, 2, 3, 4… sound like a string (a harmonic series); stretch them to 2.756, 5.404… and it\'s a bar, to 1.2 and 2.5 a bell.' },
        },
      ],
      outro: `Modal synthesis: list how a body rings, and ring it. Tantri's sitar gourd is 14 modes; its tabla is two banks.`,
    },

    // ------------------------------------------------------------------ 5
    {
      id: 'membrane', title: 'a drum skin', minutes: 15, bench: 'body',
      chapter: 'skins, bows and sitar', chapterNote: 'bodies that are pushed around',
      blurb: 'a 2-D mesh: tension, the speed limit of a simulation, and the tabla\'s loaded head',
      steps: [
        {
          say: `<p>A drum skin is a string in two directions. Lay a <b>grid</b> of points over it (a <b>mesh</b>). Each
            step, every point is pulled towards the average of its four neighbours: up, down, left, right. The rim
            points never move.</p>
            <p>The update line is the 2-D <b>wave equation</b> in finite steps (Stefan Bilbao's book is all about this):
            the new height is <i>twice where it is, minus where it was</i> (it keeps moving the way it was moving),
            plus <code>c2</code> times the pull of the neighbours. <code>c2</code> is the <b>tension</b>.</p>
            <p>The grid is one long <code>Float32Array</code> (an array of numbers made for speed); point (x, y) lives
            at <code>y * G + x</code>. Three of them: before, now, next. <code>show(u, G)</code> draws the skin from
            above: warm is up, blue is down.</p>`,
          task: `Run it, and watch the ripples cross the skin and bounce off the rim.`,
          code: K.DRUM,
          check: r => heard(r) || (r.shapes.length ? true : 'Keep the show( ) line.'),
          solution: K.DRUM,
        },
        {
          say: `<p>Turn the tension up and the drum gets higher. Keep going and at some point it explodes.</p>
            <p>Why: in one step, a wave can only move one point along the grid. If the tension says it should travel
            further than that, the maths can't keep up and every step's error grows. For this grid that limit is
            exactly <code>c2 = 0.5</code> (the <b>Courant limit</b>, after Richard Courant, 1928). Every mesh, every
            weather model, every game physics engine has one.</p>`,
          task: `Find the edge: the highest c2 that doesn't blow up. (Try 0.6 first, to see it go.)`,
          code: K.DRUM,
          check: r => {
            const m = code(r).match(/let\s+c2\s*=\s*([\d.]+)/);
            if (info(r).blew) return 'That blew up: a little lower.';
            if (heard(r)) return heard(r);
            return m && +m[1] >= 0.45 ? true : 'It still works: push c2 higher, until it nearly breaks.';
          },
          hints: ['Anything up to 0.5 survives.'],
          solution: K.DRUM_EDGE,
        },
        {
          say: `<p>That was a tiny, tight drum. Real tension is gentler. <code>c2</code> is really tension divided by how
            heavy the skin is, so slacken it and the drum drops in pitch; quarter it and it drops an octave.</p>`,
          task: `Tune the drum down, about an octave: make c2 a quarter of 0.03 (or lower).`,
          code: K.DRUM,
          check: r => {
            if (heard(r)) return heard(r);
            const was = lowest(base(K.DRUM).samples), now = lowest(r.samples);
            return now && now < 0.8 * was ? true : `Its lowest ring is about ${now} Hz (it was ${was}): slacken it more.`;
          },
          solution: K.DRUM_LOW,
        },
        {
          say: `<p>The tabla's right-hand drum, the <b>dayan</b>, has a black circle in the middle: the <b>syahi</b>,
            layers of paste made of iron filings and rice. It makes the middle of the skin heavier. In 1934
            C. V. Raman found what that does: it pulls the skin's inharmonic modes into a near-harmonic series
            (1, 2, 3, 4, 5), so a tabla has a clear pitch where an ordinary drum just thuds.</p>
            <p>In the mesh, heavy points simply get less acceleration from the same pull: <code>c2 / mass[i]</code>.</p>`,
          task: `Make the middle of the skin (within 3 points of the centre) four times heavier, at the line that says the syahi goes here.`,
          code: K.DRUM,
          check: r => {
            if (heard(r)) return heard(r);
            if (!/mass\s*\[/.test(code(r).split('(the syahi goes here)').join(''))) return 'Set mass[…] = 4 for the points near the middle.';
            const was = lowest(base(K.DRUM).samples), now = lowest(r.samples);
            return now && now < 0.85 * was ? true : `The lowest ring hasn't moved down (${now} Hz, was ${was}): make the middle points heavier.`;
          },
          hints: ['<code>let mid = (G - 1) / 2</code>, then for every x and y: if <code>(x - mid) ** 2 + (y - mid) ** 2 &lt; 9</code>, <code>mass[y * G + x] = 4</code>.'],
          solution: K.DRUM_SYAHI,
        },
        {
          say: `<p>Tantri's tabla does the same thing faster: instead of a mesh it keeps a bank of modes for each
            drum, with an "ideal" and a "loaded" ratio for each, and the <b>SYAHI</b> knob slides between them.
            Neurosonde's membrane engine is a mesh like yours (14 × 14, after Bilbao) with one more physical touch,
            <b>tension modulation</b>: a hard hit stretches the skin, so it starts sharp and glides down.</p>`,
          quiz: { q: 'Your mesh blows up at c2 = 0.6. What would let you have more tension without exploding?',
            options: ['nothing: tension above 0.5 is impossible', 'more, smaller steps of time (run the mesh at a higher rate), or a heavier skin', 'a louder strike'], answer: 1,
            why: 'Yes. The limit is about how far a wave goes in one step; smaller steps (or a slower wave) keep it under one point per step.' },
        },
      ],
      outro: `A mesh, tension, a speed limit, and Raman's loaded skin: the tabla, from the inside.`,
    },

    // ------------------------------------------------------------------ 6
    {
      id: 'bow', title: 'the bow: stick and slip', minutes: 14, bench: 'body',
      blurb: 'friction that keeps a string going: a bowed waveguide, like a violin or a tanpura',
      steps: [
        {
          say: `<p>A plucked string is given its energy once. A bowed one is fed all the time, and the trick is
            <b>friction</b>. Rosin makes the bow sticky: the string <b>sticks</b> to the hair and is dragged along,
            until it's pulled so far that it breaks free and <b>slips</b> back, then sticks again. Stick, slip, stick,
            slip: hundreds of times a second. A squeaky door and a wet finger round a glass do the same.</p>
            <p>What decides stick or slip is the <b>difference in speed</b> between bow and string, <code>dv</code>.
            When it's small, the bow grips (passes on nearly all of it); when it's big, it slides (hardly any).
            Here's that grip as a curve, from dv = −1 to 1. The <code>slope</code> is the bow pressure the other way
            round: smaller slope, firmer pressure, a wider grip.</p>`,
          task: `Run it and look at the curve. Then press harder: halve the slope.`,
          code: K.GRIP,
          check: r => {
            if (r.error) return 'Fix the problem first: ' + r.error;
            const c = r.shapes.length && r.shapes[r.shapes.length - 1].data;
            if (!c) return 'Keep show(curve).';
            const wide = Array.from(c).filter(x => x >= 0.99).length;
            return wide > 15 ? true : 'The grip is still narrow: a smaller slope.';
          },
          solution: K.GRIP_SOL,
        },
        {
          say: `<p>Now the string. The bow sits near one end, so the waveguide has two parts: a short delay line
            from the bow to the bridge and back, and a long one from the bow to the nut and back. Each sample, the
            waves arriving at the bow are added up: that's how fast the string is moving there. Compare it with the
            bow's speed, look up the grip, and send the push off both ways.</p>
            <p>This is the model of McIntyre, Schumacher and Woodhouse (1983), as Julius Smith wrote it for
            waveguides, and almost line for line Neurosonde's bowed engine. Listen to it start: a bowed note takes a
            moment to catch, just like a real one.</p>`,
          task: `Run it. Then lift the bow after one second (<code>bowSpeed</code> 0 after <code>SR</code> samples) and hear it ring out.`,
          code: K.BOW,
          check: r => {
            if (heard(r)) return heard(r);
            const s = r.samples, on = rmsAt(s, 48000, 0.5, 0.9), off = rmsAt(s, 48000, 1.6, 1.95);
            if (on < 0.03) return 'It should sound while bowed.';
            if (off > 0.3 * on) return 'After a second it should fade: bowSpeed = n < SR ? 0.3 : 0.';
            return pitchIs(r, 196, 4, 0.4, 0.8);
          },
          hints: ['<code>let bowSpeed = n &lt; SR ? 0.3 : 0</code>'],
          solution: K.BOW_LIFT,
        },
        {
          say: `<p>Where you bow changes everything. Violinists call bowing close to the bridge <i>sul ponticello</i>:
            glassy, bright, full of high harmonics. Further away (<i>sul tasto</i>, over the fingerboard) it's soft and
            flutey. In the model that's <code>beta</code>: the share of the string between bow and bridge.</p>`,
          task: `Bow nearer the bridge: make beta about half as big.`,
          code: K.BOW,
          check: r => {
            if (heard(r)) return heard(r);
            const was = brightAt(base(K.BOW).samples, 48000, 0.5, 1.5), now = brightAt(r.samples, 48000, 0.5, 1.5);
            if (rmsAt(r.samples, 48000, 0.5, 1.5) < 0.03) return 'It stopped sounding: not quite that close.';
            return now > 1.3 * was ? true : 'Not brighter yet: a smaller beta (0.06, say).';
          },
          solution: K.BOW_PONT,
        },
        {
          say: `<p>Hermann von Helmholtz watched a bowed string through a microscope in the 1860s: it isn't a smooth
            swing but one sharp corner racing round the string, so the bridge feels a <b>sawtooth</b>. That's why a
            violin is so rich in harmonics.</p>
            <p>Tantri's tanpura uses a bow of its own: in drone mode, each string gets one soft push per period of its
            own pitch, a stick-slip pulse, so it sounds on and on while the jawari keeps the harmonics turning.</p>`,
          quiz: { q: 'Why does a bowed string keep sounding, when a plucked one dies away?',
            options: ['the bow is a loudspeaker', 'every cycle, the string sticks to the bow and is dragged: the bow tops up the energy the losses take', 'bowed strings have no damping'], answer: 1,
            why: 'Yes: friction turns the bow\'s steady movement into a push at the right moment of every cycle. The losses are the same; the bow pays for them.' },
        },
      ],
      outro: `Stick, slip, a sawtooth: the bow. Neurosonde's bowed engine is this, plus a body.`,
    },

    // ------------------------------------------------------------------ 7
    {
      id: 'scanned', title: 'scanned synthesis', minutes: 12, bench: 'body',
      blurb: 'a ring of masses that moves at hand speed, read at audio speed (Verplank)',
      steps: [
        {
          say: `<p>Bill Verplank, Max Mathews and Rob Shaw (around 2000) asked: what if the body moves slowly,
            as slowly as your hand, and we only <i>read</i> it fast? Take a ring of masses joined by springs (lesson 1,
            32 times). Let it wobble a thousand steps a second. Meanwhile a <b>scanner</b> runs round the ring
            <code>hz</code> times a second, reading the heights as a wave, the way a wavetable oscillator reads its table.</p>
            <p>The pitch comes from the scanner; the <b>timbre</b> (the colour of the sound) comes from the ring's shape,
            which is moving, so the sound slowly breathes. Each mass has three springs: to its neighbours
            (<code>stiff</code>), back to rest (<code>centre</code>), and drag (<code>damp</code>).</p>`,
          task: `Run it: watch the ring wobble and listen to the timbre move.`,
          code: K.SCAN,
          check: r => heard(r) || (r.shapes.length ? pitchIs(r, 110, 2) : 'Keep the show( ) line.'),
          solution: K.SCAN,
        },
        {
          say: `<p>Because pitch and timbre are separate, you can play the same moving ring at any note, and the
            timbre moves at the same speed whatever the note. That's the instrument.</p>`,
          task: `Play it an octave higher, without touching the ring.`,
          code: K.SCAN,
          check: r => heard(r) || pitchIs(r, 220, 3),
          solution: K.SCAN_220,
        },
        {
          say: `<p>Verplank played it with his hands on a touch surface, pushing the masses. A push changes the
            shape, the shape is the timbre, so you hear your hand. Here a "hand" pushes a few masses every second.</p>`,
          task: `Push the ring once a second: add 0.04 to the velocity of masses 3 to 6 whenever <code>n</code> is a whole number of seconds (not at 0).`,
          code: K.SCAN,
          check: r => {
            if (heard(r)) return heard(r);
            const s = r.samples;
            return rmsAt(s, 48000, 1.0, 1.2) > 1.2 * rmsAt(s, 48000, 0.8, 1.0) ? true : 'I don\'t hear a push at one second: if (n > 0 && n % SR === 0), add to v[3]…v[6].';
          },
          hints: ['<code>if (n &gt; 0 &amp;&amp; n % SR === 0) for (let i = 3; i &lt; 7; i++) v[i] += 0.04</code>'],
          solution: K.SCAN_PUSH,
        },
        {
          quiz: { q: 'In scanned synthesis, what sets the pitch, and what sets the timbre?',
            options: ['the ring\'s springs set both', 'the scanner\'s speed sets the pitch; the ring\'s moving shape sets the timbre', 'the pushes set the pitch'], answer: 1,
            why: 'Yes. Neurosonde\'s scanned engine is a ring of 64 masses pushed by the decoded spectrum, scanned as a band-limited table.' },
        },
      ],
      outro: `A slow body, read fast. The same idea as a wavetable, but the table is alive.`,
    },

    // ------------------------------------------------------------------ 8
    {
      id: 'sitar', title: 'the sitar: taraf and jawari', minutes: 18, bench: 'body',
      blurb: 'sympathetic strings and the buzzing bridge: Tantri, piece by piece',
      steps: [
        {
          say: `<p>A sitar has around 7 strings you play, and under them 11 to 13 you never touch: the <b>taraf</b>,
            tuned to the notes of the raga. They pass over the same bridge, so when you play a note, the bridge
            shakes them; the ones tuned to the note (or its harmonics) ring along. That's <b>sympathetic
            resonance</b>, and it's the halo round every sitar note.</p>
            <p>The strings here are lesson 2's, with one change: they average three neighbours (the one before, itself,
            the one after), centred, so the loop is <i>exactly</i> N samples, no half sample. That matters: a
            sympathetic string only answers if it's tuned almost perfectly. 216 is 2 × 2 × 2 × 3 × 3 × 3, so the
            upper Sa (216/2), Pa (216/1.5) and Ma (216 × 3/4) all land on whole numbers.</p>
            <p>Half a second in, your hand stops the played string. Listen to what's left.</p>`,
          task: `Switch the taraf on: set <code>drive</code> to 0.01, and hear them ring on after the played string stops.`,
          code: K.TARAF,
          check: r => {
            if (heard(r)) return heard(r);
            const s = r.samples;
            return rmsAt(s, 48000, 0.8, 1.5) > 0.2 * rmsAt(s, 48000, 0.1, 0.4) ? true : 'After the played string stops, nothing rings: give drive a value, like 0.01.';
          },
          solution: K.TARAF_ON,
        },
        {
          say: `<p>The played string's 3rd harmonic is 3 × 222.2 = 666.7 Hz: Pa, an octave up. A taraf string 72 samples
            long (216 / 3) sits right on it. (Listen closely and the Pa string, 144, already hums there: 666.7 Hz is
            its own 2nd harmonic. Strings answer with any of their harmonics.) Tantri tunes its 13 taraf from the raga's own notes, upwards from the Sa
            below the upper Sa, and Neurosonde's strings engine keeps 24 tuned to the notes it hears.</p>`,
          task: `Add a fourth taraf string, 72 samples long, and hear upper Pa join the halo.`,
          code: K.TARAF_ON,
          check: r => {
            if (heard(r)) return heard(r);
            const was = g(base(K.TARAF_ON), 666.7, 0.8, 1.5), now = g(r, 666.7, 0.8, 1.5);
            return now > 1.5 * was ? true : 'I don\'t hear 666.7 Hz ringing on: add 72 to the list of taraf lengths.';
          },
          solution: K.TARAF_PA,
        },
        {
          say: `<p>Now the sound everyone knows: the buzz. A sitar's main bridge isn't a sharp edge but a wide,
            gently curved bone plate, the <b>jawari</b>. The string lies along it; as it swings down it slaps the
            surface, and as it swings up it lifts off. That slap is a <b>nonlinearity</b>: the bridge's answer isn't
            in proportion to the string. Pluck twice as hard and you don't get the same sound twice as loud; you get a
            different, brighter sound. It throws energy up into high harmonics, and as the note dies they sweep down:
            the <i>jaw</i> of the sitar and the tanpura.</p>
            <p>The smallest version: wherever a wave arrives at the bridge lower than the bridge's surface
            (<code>-floor</code>), it bounces off it. (Tantri does it properly: the string touches a curved barrier at
            many points near the bridge, at twice the sample rate, and a lattice of allpass filters lets the bridge
            "wrap" the string. The idea is the same.)</p>`,
          task: `Where it says the jawari goes, add: if <code>toBridge</code> is below <code>-floor</code>, set it to <code>-floor - (toBridge + floor) * 0.5</code>.`,
          code: K.JAWARI,
          check: r => {
            if (heard(r)) return heard(r);
            const was = brightAt(base(K.JAWARI).samples, 48000, 0.05, 0.8), now = brightAt(r.samples, 48000, 0.05, 0.8);
            return now > 1.3 * was ? true : 'No buzz yet: when toBridge < -floor, make it bounce: -floor - (toBridge + floor) * 0.5.';
          },
          hints: ['<code>if (toBridge &lt; -floor) toBridge = -floor - (toBridge + floor) * 0.5</code>'],
          solution: K.JAWARI_SOL,
        },
        {
          say: `<p>Here's the nonlinearity you can hear. In every linear body (lessons 1 to 7) a softer pluck is the same
            sound, quieter. With the jawari, a soft pluck barely reaches the bridge's surface, so it hardly buzzes.
            Sitar players use this all the time: dynamics are timbre.</p>`,
          task: `Keep your jawari line, and pluck softly: <code>strength</code> 0.3.`,
          code: K.JAWARI_SOL,
          check: r => {
            if (heard(r)) return heard(r);
            if (!/toBridge\s*<\s*-\s*floor/.test(code(r))) return 'Keep the jawari line.';
            const hard = brightAt(base(K.JAWARI_SOL).samples, 48000, 0.05, 0.8), now = brightAt(r.samples, 48000, 0.05, 0.8);
            return now < 0.8 * hard ? true : 'Still as buzzy as the hard pluck: a smaller strength.';
          },
          solution: K.JAWARI_SOFT,
        },
        {
          say: `<p>Open <code>~/tantri/Source</code> now and you can read it:</p>
            <ul><li><code>Dsp.h</code>, <b>ContactString</b>: two travelling-wave rails (lesson 3), a loss filter at the
            bridge, a fractional delay at the nut for meend and gamak (the bends), and the jawari: a curved one-sided
            barrier <code>h = c · j²</code> near the bridge.</li>
            <li><code>Sitar.h</code>: 12 voices, 13 <b>taraf</b> tuned from the raga, 2 <b>chikari</b> drone strings, all
            shaken by one shared bridge signal; the <b>mizrab</b> knob is the plectrum's hardness (lesson 2); the gourd
            is a <b>ModalBody</b> of 14 modes (lesson 4).</li>
            <li><code>Tabla.h</code>: two modal drums with Raman's loaded ratios (lesson 5).</li>
            <li><code>Tanpura.h</code>: four strings with two polarisations each, both grazing a wide flat bridge, and a
            stick-slip drone bow (lesson 6).</li></ul>`,
          quiz: { q: 'Why do Tantri\'s taraf strings ring when you play the main string?',
            options: ['each has its own little exciter', 'they share the bridge: the main string shakes it, and strings tuned to its notes and harmonics resonate', 'the reverb adds them'], answer: 1,
            why: 'Yes: one bridge signal drives all thirteen; only the well-tuned ones answer.' },
        },
      ],
      outro: `Taraf and jawari: a sitar's whole personality, in two ideas you've now written yourself.`,
    },

    // ------------------------------------------------------------------ 9
    {
      id: 'real', title: 'the real thing: C and a plug-in', minutes: 18, bench: 'c', lang: 'c',
      blurb: 'your string and your bell in C, then Pluckbox: a physical model in your DAW',
      steps: [
        {
          say: `<p>JavaScript let you watch. For an instrument (a plug-in, firmware for the SP-1 or a Disting) the
            model is written in C: the same lines with <b>types</b> (<code>float</code> is a number with a fraction,
            <code>int</code> a whole number) and semicolons. Compiled ahead of time, it runs hundreds of strings at once.</p>
            <ul><li><code>#define N 218</code> names a fixed number. <code>static</code> keeps a variable between calls.</li>
            <li><code>float sound(long n)</code> is your <code>sound(n => …)</code>: called for each sample, it gives one back.</li>
            <li><code>rnd()</code> (from <code>wirewood.h</code>) is <code>Math.random()</code>.</li></ul>`,
          task: `Run it (clang compiles it on your Mac). Then retune it to 330 Hz.`,
          code: K.C_KS,
          check: r => heard(r) || (r.ok === false ? (r.error || 'It didn\'t run.') : pitchIs(r, 330, 4)),
          hints: ['N = 48000 / 330 + 0.5, rounded: 146.'],
          solution: K.C_KS_330,
        },
        {
          say: `<p>The bank of modes in C. Each mode is a <b>struct</b>: a named bundle of values, like the JavaScript
            object. <code>mode *p = &amp;m[i]</code> makes <code>p</code> a <b>pointer</b>: the address of one mode, so
            <code>p->y1</code> reads and writes that mode's memory directly. <code>cosf</code> and <code>powf</code> are
            the float versions of <code>Math.cos</code> and <code>Math.pow</code>.</p>`,
          task: `Make the bar a bell: 5 modes, ratios 0.5, 1, 1.2, 1.5, 2, with long rings for the low ones.`,
          code: K.C_BAR,
          check: r => {
            if (heard(r)) return heard(r);
            const miss = [[110, 'the hum (0.5)'], [264, 'the tierce (1.2)'], [440, 'the nominal (2)']].find(([f]) => g(r, f, 0, 1) < 0.01);
            return miss ? `I can't hear ${miss[1]}: MODES 5, and five numbers in each list.` : true;
          },
          solution: K.C_BELL,
        },
        {
          say: `<p>Now an instrument for your DAW. This is a plug recipe (the plug module's format): a few
            <code>// param:</code> lines become knobs, the members are memory kept between blocks, and the process
            part runs for every block of samples, with the held note's frequency in <code>hz</code> and
            <code>gate</code> at 1 while a key is down.</p>
            <p><b>Pluckbox</b> plucks when a key goes down: it fills the delay line with noise (a tiny random number
            maker, since there's no Math.random inside a plug-in) and goes round. But it only goes round: it's a
            loop, not a string yet. <b>run</b> tries it in the test rig, which plays it a little tune.</p>`,
          task: `Make it a string: put back the average of <code>y</code> and <code>buf[next]</code>, times <code>decay</code>.`,
          code: K.PLUCKBOX, bench: 'rig', lang: 'cpp',
          check: r => {
            if (heard(r)) return heard(r);
            const s = r.samples;
            if (rmsAt(s, r.sr, 0.2, 0.28) > 0.7 * rmsAt(s, r.sr, 0.01, 0.05)) return 'The first note doesn\'t fade: average y with buf[next].';
            return pitchIs(r, 220, 4, 0.03, 0.25);
          },
          hints: ['<code>buf[at] = decay * 0.5f * (y + buf[next]);</code>'],
          solution: K.PLUCKBOX_SOL,
        },
        {
          say: `<p>Build it. A first build compiles JUCE too, so it takes a few minutes; after that, seconds. It lands
            in <code>~/Library/Audio/Plug-Ins</code> as a VST3 and an AU: put it on a MIDI track and play.</p>
            <p>Then make it yours: a <code>// param: bright</code> that blends between <code>y</code> and the average
            (Tantri's brightness knob), a pluck position (lesson 3), a few taraf strings shaken by the output (lesson 8).
            Every lesson here is one more knob.</p>`,
          task: `Press <b>⚒ build the real plug-in</b>.`,
          keep: true, bench: 'rig', lang: 'cpp',
          check: undefined,
        },
      ],
      outro: `A physical model in C, and a plug-in you can play. From one weight on one spring.`,
    },
    ...deepLessons,
  ],

  playground: {
    bench: 'body', lang: 'bodies', file: 'sitar.js',
    about: `<p>A small sitar (strings with a jawari, six taraf) over a small tabla (two banks of modes, teentaal).
      Change the raga, the phrase, the floor, the bols; or throw it away and build a body of your own.
      <code>show( )</code> anything you want to watch.</p>`,
    starter: K.PLAYGROUND,
  },

  puzzles: [
    { id: 'bodies-octave', title: 'an octave up', bench: 'body', lang: 'bodies',
      say: '<p>A Karplus–Strong string at 220 Hz. Make it play 440 Hz, an octave higher.</p>',
      task: 'Change only the string\'s length.',
      code: K.KS_AVG,
      check: r => heard(r) || pitchIs(r, 440, 5),
      hints: ['Half the length (and remember the half sample).'],
      solution: K.P_OCTAVE_SOL },
    { id: 'bodies-glock', title: 'a glockenspiel bar', bench: 'body', lang: 'bodies',
      say: '<p>A bank of bar modes. Tune it so the bar\'s note is 880 Hz (the A two octaves above 220).</p>',
      task: 'The lowest mode at 880 Hz; the rest follow their ratios.',
      code: K.P_GLOCK,
      check: r => {
        if (heard(r)) return heard(r);
        if (g(r, 880, 0, 0.3) < 0.02) return 'I don\'t hear 880 Hz.';
        return g(r, 880 * 2.756, 0, 0.1) > 0.005 ? true : 'The second mode (2.756 × 880) should be there too.';
      },
      solution: K.P_GLOCK_SOL },
    { id: 'bodies-strum', title: 'strum', bench: 'body', lang: 'bodies',
      say: '<p>Three plucked strings, A, C♯ and E (220, 277.2, 329.6 Hz), a quarter of a second apart, all into one long array, played with <code>play(out)</code>.</p>',
      task: 'Fill in <code>pluck(hz, startSeconds)</code> and call it three times.',
      code: K.P_STRUM,
      check: r => {
        if (heard(r)) return heard(r);
        const at = (f, a, b) => [1, 2, 3, 4].reduce((x, k) => x + g(r, k * f, a, b), 0);   // a string and its harmonics
        if (at(220, 0.02, 0.2) < 0.02) return 'The first string (220 Hz) should start at 0.';
        if (at(277.2, 0.3, 0.45) < 2.5 * at(277.2, 0.02, 0.2)) return 'The second (277.2 Hz) should come in at 0.25 s.';
        return at(329.6, 0.55, 0.7) > 2.5 * at(329.6, 0.3, 0.45) ? true : 'The third (329.6 Hz) should come in at 0.5 s.';
      },
      hints: ['Inside pluck: make a buf of length N, then for n from startSeconds * SR to out.length, add the string\'s sample into out[n].'],
      solution: K.P_STRUM_SOL },
    { id: 'bodies-mute', title: 'palm mute', bench: 'body', lang: 'bodies',
      say: '<p>Half a second into the note, rest your palm on the string: it stops quickly, with a soft thud.</p>',
      task: 'After 0.5 s, make the loss much bigger (0.95 instead of 0.996).',
      code: K.P_MUTE,
      check: r => {
        if (heard(r)) return heard(r);
        const s = r.samples;
        if (rmsAt(s, 48000, 0.3, 0.45) < 0.02) return 'It should ring normally for the first half second.';
        return rmsAt(s, 48000, 0.65, 0.8) < 0.1 * rmsAt(s, 48000, 0.3, 0.45) ? true : 'It still rings after 0.5 s: use a smaller loss once n passes SR / 2.';
      },
      solution: K.P_MUTE_SOL },
    { id: 'bodies-c-low', title: 'a low string in C', bench: 'c', lang: 'c',
      say: '<p>The C Karplus–Strong string, an octave down: 110 Hz, ringing a little longer.</p>',
      task: 'Change N (and the loss, if you like).',
      code: K.C_KS,
      check: r => heard(r) || (r.ok === false ? (r.error || 'It didn\'t run.') : pitchIs(r, 110, 2)),
      solution: K.C_LOW },
    ...deepPuzzles,
  ],

  tests: [
    { name: 'the body bench runs code, keeps the pictures, and analyses the sound', run: async ww => {
      const el = document.createElement('div'); const b = bodyBench(el, ww, {});
      const r = await b.run('let x = 0\nsound(n => { show(n % 10); return Math.sin(2 * Math.PI * 220 * n / SR) * 0.5 }, 0.5)\nprint("hi")');
      b.destroy();
      return r.ok && r.shapes.length === 1500 && near(r.info.pitch, 220, 1) && /hi/.test(r.output) ? true : JSON.stringify({ ok: r.ok, n: r.shapes.length, p: r.info.pitch, out: r.output });
    } },
    { name: 'errors point at the line', run: async ww => {
      const el = document.createElement('div'); const b = bodyBench(el, ww, {});
      const r = await b.run('let a = 1\nsound(n => nope, 1)');
      b.destroy();
      return !r.ok && r.line === 2 ? true : 'line ' + r.line + ': ' + r.error;
    } },
    { name: 'a blown-up body is caught and not played', run: async () => {
      const r = runBody(K.EULER);
      return r.ok && r.info.blew ? true : JSON.stringify(r.info);
    } },
    { name: 'a mesh past the Courant limit blows up; under it, it doesn\'t', run: async () => {
      const a = runBody(K.DRUM_EDGE), b = runBody(K.DRUM.replace('let c2 = 0.03 ', 'let c2 = 0.51 '));
      return !a.info.blew && b.info.blew ? true : JSON.stringify([a.info.blew, b.info.blew]);
    } },
    { name: 'the playground sounds', run: async () => {
      const r = runBody(K.PLAYGROUND);
      return r.ok && !r.info.blew && r.info.rms > 0.01 ? true : (r.error || JSON.stringify(r.info));
    } },
  ],

  links: [['Julius O. Smith: Physical Audio Signal Processing', 'https://ccrma.stanford.edu/~jos/pasp/'],
    ['Karplus & Strong (1983): Digital synthesis of plucked-string and drum timbres', 'https://www.jstor.org/stable/3680062'],
    ['Stefan Bilbao: Numerical Sound Synthesis', 'https://www.wiley.com/en-us/Numerical+Sound+Synthesis-p-9780470510469'],
    ['Verplank, Mathews, Shaw: Scanned synthesis', 'https://www.nime.org/proceedings/2001/nime2001_037.pdf'],
    ['Mutable Instruments Rings', 'https://pichenettes.github.io/mutable-instruments-documentation/modules/rings/']],
};
