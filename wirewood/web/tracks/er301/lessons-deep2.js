// er301, the deep chapter: filters, delays, grains and clocks. The code is written once per step, with fill():
// ⟪the answer¦what stands there first⟫.
import * as D from './examples-deep.js';
import { fill } from '../../core/fill.js';
import { near } from '../iron/clang.js';
import { object, heard, seg, bandDb, edges } from './object.js';
import { repeatError, steadiness, sinadDb } from './deep.js';

const S = String.raw;
const make = (...a) => { const { solution, code } = fill(object(...a)); return { solution, code }; };
const OPS = '#include <hal/ops.h>\n';

// ------------------------------------------------------------------ 11: filters
const svf = (note, o, body) => make('Svf', note, { params: { Cutoff: '1000.0f', Resonance: '0.0f' }, inc: OPS, ...o, keep: 'float mS1 = 0.0f, mS2 = 0.0f;             // the two integrators\' memory\n' }, `    float r = CLAMP(0.0f, 0.99f, mResonance.value());
    float k = 1.4142f * (1.0f - r);          // damping: 1.41 is flat, near 0 rings
` + body);
const TAN = S`// tan(x) without the C library, for x from 0 to about 1.5
static inline float tanish(float x)
{
  float x2 = x * x;
  return x * (15.0f - x2) / (15.0f - 6.0f * x2);
}
`;
const COEFF = n => ['float a1 = 1.0f / (1.0f + g * (g + k));', 'float a2 = g * a1;', 'float a3 = g * a2;'].map(l => ' '.repeat(n) + l + '\n').join('');
const HEART = S`      float v3 = in[i] - mS2;
      float band = a1 * mS1 + a2 * v3;
      float low = mS2 + a2 * mS1 + a3 * v3;
      mS1 = 2.0f * band - mS1;
      mS2 = 2.0f * low - mS2;
`;
const LOOP = S`    for (int i = 0; i < FRAMELENGTH; i++)
    {
`;

const TPT = svf('a low-pass that has to survive a cutoff of 12 kHz', {}, S`    float g = 3.1415927f * mCutoff.value() * globalConfig.samplePeriod;
⟪${COEFF(4)}¦    float f = 2.0f * g;
⟫${LOOP}⟪${HEART}      out[i] = low;
¦      // the first chapter's filter: mS1 is its band, mS2 its low
      float high = in[i] - mS2 - k * mS1;
      mS1 += f * high;
      mS2 += f * mS1;
      out[i] = mS2;
⟫    }
`);
const WARP = svf('the same filter, in tune all the way up', { above: TAN.replace(/  float x2[\s\S]*?6\.0f \* x2\);\n/, m => `⟪${m}¦  return x;                                // true for small x only\n⟫`) }, S`    float g = tanish(3.1415927f * mCutoff.value() * globalConfig.samplePeriod);
${COEFF(4)}${LOOP}${HEART}      out[i] = low;
    }
`);
const FOLLOW = svf('a low-pass that plays in tune: it whistles at its cutoff', { ins: ['In', 'V/Oct'], inc: OPS + '#include <math.h>\n', above: TAN }, S`⟪    float v = CLAMP(-1.0f, 1.0f, voct[0]);
    float fc = mCutoff.value() * expf(6.9314718f * v);
    fc = CLAMP(1.0f, 0.45f * globalConfig.sampleRate, fc);
¦    float fc = mCutoff.value() + 10000.0f * voct[0];   // hertz per volt: not an octave
⟫    float g = tanish(3.1415927f * fc * globalConfig.samplePeriod);
${COEFF(4)}${LOOP}${HEART}      out[i] = 0.2f * low;                   // it rings loudly
    }
`);
const FC = n => ['float v = CLAMP(-1.0f, 1.0f, voct[@]);', 'float fc = mCutoff.value() * expf(6.9314718f * v);', 'fc = CLAMP(1.0f, 0.45f * globalConfig.sampleRate, fc);', 'float g = tanish(3.1415927f * fc * globalConfig.samplePeriod);'].map(l => ' '.repeat(n) + l + '\n').join('');
const EVERY = svf('a low-pass whose cutoff can move at audio rate', { ins: ['In', 'V/Oct'], inc: OPS + '#include <math.h>\n', above: TAN }, S`⟪¦${FC(4).replace('@', '0')}${COEFF(4)}⟫${LOOP}⟪${FC(6).replace('@', 'i')}${COEFF(6)}¦⟫${HEART}      out[i] = low;
    }
`);

const filters = {
  id: 'svf', title: 'filters done right', minutes: 24, bench: 'obj', lang: 'cpp',
  blurb: 'a filter that never blows up, in tune to the top, V/oct cutoff, cutoff at audio rate',
  steps: [
    {
      say: `<p>The filter from the first chapter had a line that held its cutoff under 5000 Hz. Here that line is gone, and at
        one second the rig turns Cutoff to 12 000 Hz. Run it: the sound explodes. Each sample that filter uses values from
        <i>one sample ago</i>, and at a high cutoff one sample is too late to put the brakes on.</p>
        <p>The cure is the <b>trapezoidal</b> filter. It works out, with a bit of algebra, the output that is consistent with
        this very sample, so the delay in the loop is gone. It's stable at every cutoff and every damping. Two memories again,
        <code>s1</code> and <code>s2</code>, and three numbers made once from <code>g</code> (the cutoff) and <code>k</code> (the damping):</p>
<pre>a1 = 1 / (1 + g·(g + k))    a2 = g·a1    a3 = g·a2

v3   = in − s2
band = a1·s1 + a2·v3
low  = s2 + a2·s1 + a3·v3
s1   = 2·band − s1
s2   = 2·low − s2</pre>
        <p>High-pass is there too if you want it: <code>in − k·band − low</code>.</p>`,
      task: `Replace the old filter with the trapezoidal one: a1, a2, a3 before the loop, the five lines inside it.`,
      ...TPT, rig: { input: 'noise', at: [[1, 'Cutoff', 12000]] },
      check: r => {
        if (heard(r)) return heard(r);
        if (r.rig.broken || r.rig.peak > 2) return 'It blows up when the cutoff goes to 12 000 Hz at one second. Is the old loop still in there?';
        const at = bandDb(r, 900, 1100), up = bandDb(r, 3800, 4200), below = bandDb(r, 100, 400);
        r.output = (r.output || '') + `\ncutoff 1000 Hz: ${below.toFixed(1)} dB at 250 Hz, ${at.toFixed(1)} dB at 1000 Hz, ${up.toFixed(1)} dB at 4000 Hz`;
        if (!near(below, 0, 1) || !near(at, -3, 1)) return `With the cutoff at 1000 Hz I hear ${below.toFixed(1)} dB far below it (should be 0) and ${at.toFixed(1)} dB at it (should be -3). Check a1, a2 and a3, and that out[i] gets low.`;
        if (!near(up, -24, 2)) return `Two octaves above the cutoff it should be 24 dB down, and it's ${up.toFixed(1)}. Check the lines that update mS1 and mS2.`;
        return bandDb(r, 300, 3000, 1.2) > -1.5 ? true : 'With the cutoff at 12 000 Hz, the lows should pass untouched.';
      },
      hints: ['float a1 = 1.0f / (1.0f + g * (g + k)); float a2 = g * a1; float a3 = g * a2;', 'The two memories are updated last, from band and low: mS1 = 2.0f * band - mS1;'],
    },
    {
      say: `<p>Stable isn't yet in tune. The exact value is <code>g = tan(π · cutoff / sampleRate)</code>. For small numbers tan(x)
        is nearly x, so at 1000 Hz nobody notices. At 16 000 Hz x is 1.05 and tan(x) is 1.73: the filter closes far too early.</p>
        <p>The C library's <code>tanf</code> is out (a package can't use it), but a fraction of two small polynomials comes
        very close, all the way to the frequencies you need:</p>
<pre>tan(x) ≈ x · (15 − x²) / (15 − 6x²)</pre>
        <p>It costs one division. The rig sets the cutoff to 16 000 Hz: there, the noise should be 3 dB down.</p>`,
      task: `Write <code>tanish</code>.`,
      ...WARP, rig: { input: 'noise', set: { Cutoff: 16000 } },
      check: r => {
        if (heard(r)) return heard(r);
        const at = bandDb(r, 15700, 16300);
        r.output = (r.output || '') + `\nat 16 000 Hz: ${at.toFixed(1)} dB`;
        return near(at, -3, 0.7) ? true : `At its own cutoff, 16 000 Hz, the filter is ${(-at).toFixed(1)} dB down; it should be 3. ${at < -4 ? 'It closes too early: g is too small.' : 'It closes too late: g is too big.'}`;
      },
      hints: ['Work out x * x once: float x2 = x * x;', 'return x * (15.0f - x2) / (15.0f - 6.0f * x2);'],
    },
    {
      say: `<p>Now the cutoff follows a pitch, with the same law as the oscillator: 0.1 is an octave, so multiply by
        <code>expf(6.9314718f * v)</code>. With the resonance at 0.99 this filter whistles at its cutoff, and you can
        play it like an oscillator.</p>
        <p>One thing an oscillator doesn't have: past π/2 the tangent flips to minus. A cutoff above half the sample rate gives a
        negative <code>g</code>, and even this filter falls over. Someone <i>will</i> patch 10 volts in here, so hold the
        cutoff under 0.45 of the sample rate. <code>CLAMP(low, high, x)</code> from <code>hal/ops.h</code> does it.</p>
        <p>The rig holds V/Oct at 0, 1, 2 and then 10 volts. With Cutoff at 500 the whistle should be at 500, 1000 and 2000 Hz,
        and the last part only has to survive.</p>`,
      task: `Make the cutoff double for every 0.1, and keep it in bounds.`,
      ...FOLLOW, rig: { input: 'noise', set: { Cutoff: 500, Resonance: 0.99 }, gates: { 'V/Oct': 'stairs 0 0.1 0.2 1' } },
      check: r => {
        if (heard(r)) return heard(r);
        const got = [seg(r, 0.15, 0.48).hz, seg(r, 0.6, 0.98).hz, seg(r, 1.1, 1.48).hz];
        if (![500, 1000, 2000].every((f, i) => near(got[i], f, f * 0.04))) return `At 0, 1 and 2 volts it whistles at ${got.map(x => x.toFixed(0)).join(', ')} Hz: it should be about 500, 1000, 2000.`;
        return r.rig.broken || r.rig.peak > 2 ? 'The pitch is right, but at 10 volts it blows up: the cutoff went past half the sample rate.' : true;
      },
      hints: ['float fc = mCutoff.value() * expf(6.9314718f * voct[0]);', 'fc = CLAMP(1.0f, 0.45f * globalConfig.sampleRate, fc);'],
    },
    {
      say: `<p>So far the cutoff is read once a frame, 375 times a second. For a knob or a slow envelope that's plenty. For an
        oscillator into the cutoff it isn't: a change halfway through a frame is heard at the start of the next one, up to
        2.7 ms late, and never late by the same amount twice.</p>
        <p>The rig shows it. It sends a click every 480 samples, and a square wave of the same length into V/Oct. Click and
        square repeat together, so the output should repeat every 480 samples too. A frame is 128, which doesn't fit into 480, so
        with one cutoff a frame it can't.</p>`,
      task: `Work the coefficients out for every sample, from <code>voct[i]</code>.`,
      ...EVERY, rig: { input: 'tick 480', set: { Cutoff: 200 }, gates: { 'V/Oct': 'pulse 0.01 0.005' } },
      check: r => {
        if (heard(r)) return heard(r);
        if (r.sound.peak < 0.01) return 'Hardly anything comes out. Is the filter still in the loop, after the coefficients?';
        const e = repeatError(r.samples, 480, 0.5 * r.sr, 1.9 * r.sr) / r.sound.peak;
        return e < 0.02 ? true : `One round of the square wave doesn't sound like the next: they differ by ${(100 * e).toFixed(0)}% of the loudest sample. The cutoff must come from voct[i], inside the loop.`;
      },
      hints: ['Move the lines from float v to float a3 inside the loop.', 'And voct[0] becomes voct[i]: moving them alone changes nothing but the cost.'],
    },
    {
      say: `<p>That loop now does an <code>expf</code> and two divisions for every sample, which on this processor costs more than
        the filter. So it's a choice, and between the two ends there's a middle: work the coefficients out once a frame, and
        walk to them in 128 small equal steps.</p>`,
      quiz: { q: 'You are writing a stereo filter whose cutoff has a fader and a sub-chain. People will mostly put envelopes and LFOs in it, and they want eight copies running. Which one do you ship?',
        options: ['a new cutoff every sample: it\'s the most correct', 'a new cutoff each frame, used for the whole frame: the ear can\'t hear 2.7 ms', 'a new cutoff each frame, with the coefficients walking to it over the 128 samples', 'the old filter from the first chapter, because it\'s the cheapest'], answer: 2,
        why: 'Yes. A handful of additions a sample, no steps in a fast envelope, and what you lose (true audio-rate cutoff) is what these people rarely use. If you add it later, make it an option, so only the ones who want it pay.',
        wrong: { 0: 'Correct, and eight stereo copies of expf and two divisions a sample is a lot of the processor for envelopes and LFOs.', 1: 'You can hear it: a fast sweep in 375 steps a second leaves a faint buzz (zipper noise) on held notes. Something almost as cheap avoids it.', 3: 'It saves very little, and it blows up as soon as an envelope opens it wide.' } },
    },
  ],
  outro: `Stable at every setting, in tune to 20 kHz, playable from a keyboard, and you know what moving it costs. This heart goes into the capstone's echo.`,
};

// ------------------------------------------------------------------ 12: delay and memory
const HEAP = '#include <od/extras/BigHeap.h>\n#include <hal/ops.h>\n';
const GONE = '    if (mpLine) od::BigHeap::free((char *)mpLine);\n';
const PASS = S`    if (!mpLine)                              // no memory: let the sound through
    {
      for (int i = 0; i < FRAMELENGTH; i++) out[i] = in[i];
      return;
    }
`;
const ROOM = make('Echo', 'an echo that would like ten minutes of memory', { params: { Time: '0.25f' }, inc: HEAP, gone: GONE,
  make: S`    int n = 600 * globalConfig.sampleRate;   // ten minutes of floats: 115 MB
⟪    while (n > 1024)
    {
      mpLine = (float *)od::BigHeap::allocateZeroed(n * sizeof(float));
      if (mpLine) break;
      n /= 2;                                // too much? then half of it
    }
    mSize = mpLine ? n : 0;
¦    mpLine = (float *)od::BigHeap::allocateZeroed(n * sizeof(float));
    mSize = n;
⟫`, keep: 'float *mpLine = 0;\nint mSize = 0, mWrite = 0;\n' }, S`⟪${PASS}¦⟫    int d = CLAMP(1, mSize - 1, (int)(mTime.value() * globalConfig.sampleRate));
${LOOP}      int r = mWrite - d;
      if (r < 0) r += mSize;
      mpLine[mWrite] = in[i];
      out[i] = in[i] + 0.5f * mpLine[r];
      if (++mWrite >= mSize) mWrite = 0;
    }
`);
const BETWEEN = make('Line', 'a delay of any length, also between two samples', { params: { Samples: '100.5f' }, inc: OPS, keep: 'float mLine[4096] = {0};\nint mWrite = 0;\n' }, S`    float d = CLAMP(1.0f, 4000.0f, mSamples.value());
    int whole = (int)d;
    float frac = d - (float)whole;           // 0.5 when d is 100.5
${LOOP}      mLine[mWrite] = in[i];
      int r = mWrite - whole;                // "whole" samples ago
      if (r < 0) r += 4096;
⟪      int older = r - 1;                     // and one more
      if (older < 0) older += 4096;
      out[i] = mLine[r] + frac * (mLine[older] - mLine[r]);
¦      out[i] = mLine[r];
⟫      mWrite = (mWrite + 1) & 4095;
    }
`);
const READ = S`      int whole = (int)mDelay;
      float frac = mDelay - (float)whole;
      int r = mWrite - whole;
      if (r < 0) r += mSize;
      int older = r - 1;
      if (older < 0) older += mSize;
`;
const LINE = secs => ({ inc: HEAP, gone: GONE, make: S`    mSize = ${secs} * globalConfig.sampleRate;
    mpLine = (float *)od::BigHeap::allocateZeroed(mSize * sizeof(float));
`, keep: 'float *mpLine = 0;\nint mSize = 0, mWrite = 0;\nfloat mDelay = 0.0f;                       // how far back we read now, in samples\n' });
const GLIDE = make('Line', 'a delay whose time can be turned while it plays', { ...LINE(2), params: { Time: '0.2f' } }, PASS + S`    float want = CLAMP(1.0f, (float)(mSize - 2), mTime.value() * globalConfig.sampleRate);
    if (mDelay == 0.0f) mDelay = want;       // the very first frame: start there
${LOOP}⟪      mDelay += 0.0002f * (want - mDelay);
¦      mDelay = want;
⟫      mpLine[mWrite] = in[i];
${READ}      out[i] = mpLine[r] + frac * (mpLine[older] - mpLine[r]);
      if (++mWrite >= mSize) mWrite = 0;
    }
`);
const LOUD = make('Echo', 'an echo with a feedback fader that goes to 1.2', { ...LINE(2), params: { Time: '0.05f', Feedback: '0.5f' } }, PASS + S`    float want = CLAMP(1.0f, (float)(mSize - 2), mTime.value() * globalConfig.sampleRate);
    if (mDelay == 0.0f) mDelay = want;
    float fb = CLAMP(0.0f, 1.2f, mFeedback.value());
${LOOP}      mDelay += 0.0002f * (want - mDelay);
${READ}      float echo = mpLine[r] + frac * (mpLine[older] - mpLine[r]);
⟪      float x = in[i] + fb * echo;
      mpLine[mWrite] = x / (1.0f + 0.25f * fabsf(x));   // soft: quiet echoes pass, loud ones lean on a wall
¦      mpLine[mWrite] = in[i] + fb * echo;
⟫      out[i] = echo;
      if (++mWrite >= mSize) mWrite = 0;
    }
`);
LOUD.solution = LOUD.solution.replace('#include <hal/ops.h>\n', '#include <hal/ops.h>\n#include <math.h>\n');
LOUD.code = LOUD.code.replace('#include <hal/ops.h>\n', '#include <hal/ops.h>\n#include <math.h>\n');

const delays = {
  id: 'delay', title: 'delay and memory', minutes: 22, bench: 'obj', lang: 'cpp',
  blurb: 'where big buffers live, reading between samples, turning the time, feedback in bounds',
  steps: [
    {
      say: `<p>A second of sound is 48 000 floats, 192 KB. That's far too much for the stack, and big for an object. The firmware
        has a separate store for large things, the <b>big heap</b>, and the stock delays take their lines from it:</p>
<pre>float *p = (float *)od::BigHeap::allocateZeroed(bytes);
od::BigHeap::free((char *)p);</pre>
        <p>It's shared: every sample in the pool and every other delay lives there. So it can say no, and then you get
        <code>0</code> instead of an address. Writing to address 0 takes the whole module down. The stock delay asks again
        for half as much until it's given something, and if there's nothing at all it lets the sound pass through.</p>
        <p>Here the rig's heap gives at most 64 MB, and this echo asks for 115. Run it: it crashes.</p>`,
      task: `Ask for half as much until it fits. In <code>process()</code>, pass the input through when there's no line.`,
      ...ROOM, rig: { input: 'blip' },
      check: r => {
        if (heard(r)) return heard(r);
        const dry = seg(r, 0, 0.05).rms, echo = seg(r, 0.25, 0.3).rms;
        return near(echo / dry, 0.5, 0.03) && seg(r, 0.06, 0.24).peak < 0.01 ? true : echo < 0.001 ? 'It runs, but the echo at 0.25 s is missing. Does mSize hold the size you were really given?' : `The echo at 0.25 s should be half as loud as the blip, and it's ${(echo / dry).toFixed(2)} of it.`;
      },
      hints: ['while (n > 1024) { mpLine = ...; if (mpLine) break; n /= 2; }', 'After the loop: mSize = mpLine ? n : 0;', 'if (!mpLine) { for (int i = 0; i < FRAMELENGTH; i++) out[i] = in[i]; return; }'],
    },
    {
      say: `<p>A delay of 100.5 samples lies between two places in the line. Round it and a flanger turns into a staircase, and a
        short loop with feedback (a string) goes out of tune. So read <b>both</b> neighbours and mix them:
        <code>a + frac · (b − a)</code>. This is <b>linear interpolation</b>.</p>
        <p>Two traps. The second neighbour is the <i>older</i> one, further back, because a longer delay means longer ago. And it
        has its own wrap: when <code>r</code> is 0, one further back is the last place of the line, not place −1.</p>
        <p>The rig sends single clicks of 0.5. Delayed by 100.5 samples, each should come out as two halves, 0.25 at 100 and 0.25 at 101.</p>`,
      task: `Read the older neighbour too, and mix the two by <code>frac</code>.`,
      ...BETWEEN, rig: { input: 'tick 4096 4095' },
      check: r => {
        if (heard(r)) return heard(r);
        for (let t = 4095, k = 1; t + 200 < r.samples.length; t += 4096, k++) {
          let sum = 0, at = 0;
          for (let i = 0; i < 200; i++) { sum += r.samples[t + i]; at += i * r.samples[t + i]; }
          at /= sum || 1;
          if (!near(sum, 0.5, 0.01)) return `Click ${k} comes out at ${sum.toFixed(2)} in all, and 0.5 went in. Does the older neighbour wrap when r is 0?`;
          if (!near(at, 100.5, 0.05)) return `The click comes out ${at.toFixed(2)} samples late: it should be 100.5.${near(at, 99.5, 0.05) || at < 100 ? ' The other neighbour is one further back, so r - 1.' : ''}`;
        }
        return true;
      },
      hints: ['int older = r - 1; if (older < 0) older += 4096;', 'out[i] = mLine[r] + frac * (mLine[older] - mLine[r]);'],
    },
    {
      say: `<p>Turn the time while a note sounds and the reading place jumps to another part of the wave: a loud click. A tape
        machine doesn't jump, its head has to travel. Do the same: keep the delay you read at <i>now</i>
        (<code>mDelay</code>), and every sample let it cover a small part of what's left to go.</p>
        <p>While it travels you're reading faster or slower than you write, so the pitch bends. That's the sound of a tape echo being
        turned, and it only works because you can read between samples. (The stock Delay crossfades between two
        reading places instead, over 25 ms: no click and no bend.)</p>`,
      task: `Let <code>mDelay</code> glide to <code>want</code>, a part in 5000 of the way each sample.`,
      ...GLIDE, rig: { input: 'sine', at: [[1, 'Time', 0.3011]] },
      check: r => {
        if (heard(r)) return heard(r);
        const j = seg(r, 0.9, 1.95).jump;
        if (j > 0.06) return `There's still a click at one second: a step of ${j.toFixed(2)} between two samples, where the sine itself never moves more than 0.015.`;
        if (near(seg(r, 1.01, 1.15).hz, 220, 10)) return 'No click, but the delay doesn\'t seem to move either: while it glides, the pitch should bend.';
        const end = seg(r, 1.8, 1.99).hz;
        return near(end, 220, 4) ? true : `Almost a second after the turn the pitch is still ${end.toFixed(0)} Hz: it should have arrived, back at 220.`;
      },
      hints: ['mDelay += 0.0002f * (want - mDelay);', 'It belongs inside the loop: once a frame would be a staircase.'],
    },
    {
      say: `<p>Feedback of 1 repeats for ever, and people want to go a little past it: the echo swells into a cloud. But at 1.2
        every round is 20% louder, and after a second it's thirty-eight times as loud, then infinite. Limiting the fader to 0.99
        is safe and dull.</p>
        <p>Better: put a <b>soft limit inside the loop</b>, where the sound is written. Quiet echoes pass almost unchanged, loud
        ones get squashed, and the swelling settles by itself at the level where the loss equals the gain.
        <code>x / (1 + 0.25·|x|)</code> is one that never leaves ±4; a hard <code>CLAMP</code> also keeps it in bounds,
        and sounds harsher.</p>`,
      task: `Keep the loop in bounds without lowering the feedback. The rig sets it to 1.2 and listens for four seconds.`,
      ...LOUD, rig: { input: 'blip', set: { Feedback: 1.2 } }, seconds: 4,
      check: r => {
        if (heard(r)) return heard(r);
        if (r.rig.broken || r.rig.peak > 4.5) return `The loudest sample is ${r.rig.peak > 1e5 || r.rig.broken ? 'beyond counting' : r.rig.peak.toFixed(1)}: the loop still grows without end.`;
        const late = seg(r, 3.5, 3.95).rms;
        return late > 0.03 ? true : 'It stays in bounds, but the echo has died out. At 1.2 it should swell and stay: limit what is written, and leave fb alone.';
      },
      hints: ['float x = in[i] + fb * echo;', 'mpLine[mWrite] = x / (1.0f + 0.25f * fabsf(x));'],
    },
    {
      say: `<p>One more thing about big memory: it's far from the processor. A small piece of it is kept close by, in the
        <b>cache</b>, and it's fetched in short runs of neighbours. Reading a line in order is cheap. Forty taps
        scattered over a minute of sound each fetch from far away, and can cost more than all your arithmetic.</p>`,
      quiz: { q: 'Your echo has a Time fader from 0 to 10 seconds, stereo. That\'s 3.8 MB of line. When do you ask for it?',
        options: ['each time the fader goes up, for just as much as it now needs, so nothing is wasted', 'once, in the constructor, for the full ten seconds, and handle a refusal', 'the first time process() gets a sound, so an idle unit takes nothing', 'never: a member array float mLine[960000] always exists'], answer: 1,
        why: 'Yes. The constructor runs while the unit is being loaded, not in the middle of a frame, and a refusal there can be handled calmly. If ten seconds is too much for most people, let the unit offer a few sizes in its menu.',
        wrong: { 0: 'Thrifty, but the fader moves while the sound runs: you\'d have to throw the line away, echoes and all, and search for memory within a frame.', 2: 'process() has 2.7 ms for the entire patch. Clearing 3.8 MB in there is heard as a gap.', 3: 'Then making the object itself needs 3.8 MB from the ordinary heap, and there\'s no moment where you can handle a no.' } },
    },
  ],
  outro: `Memory that may say no, a line read between its samples, a time that glides, and feedback you can lean on. That's a complete tape echo.`,
};

// ------------------------------------------------------------------ 13: grains
const SAMPLE = '#include <od/audio/Sample.h>\n';
const HOLD = S`  void setSample(od::Sample *s)
  {
    if (mpSample) mpSample->release();
    mpSample = s;
    if (mpSample) mpSample->attach();
  }
`;
const cloud = (note, params, { pub = '', keep = '', pick, start, gain }) => make('Cloud', note, {
  ins: [], params: { Density: '40.0f', Size: '0.1f', Speed: '1.0f', ...params }, inc: SAMPLE + OPS + (/sqrtf/.test(gain) ? '#include <math.h>\n' : ''),
  gone: '    if (mpSample) mpSample->release();\n', pub: HOLD + pub,
  keep: S`struct Grain
{
  int start;                               // where in the sample it began
  int age;                                 // samples since then; -1: this voice is free
};
static const int VOICES = 16;
Grain mGrain[VOICES];
od::Sample *mpSample = 0;
float mWait = 0.0f;                        // samples until the next grain
${keep}`, make: '    for (int g = 0; g < VOICES; g++) mGrain[g].age = -1;\n' }, S`    for (int i = 0; i < FRAMELENGTH; i++) out[i] = 0.0f;
    if (!mpSample || mpSample->mSampleCount < 4800) return;
    float *data = mpSample->mpData;
    int count = (int)mpSample->mSampleCount;
    int channels = (int)mpSample->mChannelCount;
    float speed = CLAMP(0.25f, 4.0f, mSpeed.value());
    float density = CLAMP(0.5f, 1000.0f, mDensity.value());
    int size = (int)(mSize.value() * globalConfig.sampleRate);
    size = CLAMP(64, (int)((count - 2) / speed), size);
    int last = count - 2 - (int)(size * speed);        // a grain that starts here ends just in time
${gain}${LOOP}      mWait -= 1.0f;
      if (mWait <= 0.0f)                     // time for a new grain
      {
        mWait += globalConfig.sampleRate / density;
${pick}        if (free >= 0)
        {
${start}          mGrain[free].age = 0;
        }
      }
      for (int g = 0; g < VOICES; g++)
      {
        if (mGrain[g].age < 0) continue;
        float p = (float)mGrain[g].age / (float)size;
        float window = p < 0.5f ? 2.0f * p : 2.0f - 2.0f * p;
        float pos = (float)mGrain[g].age * speed;
        int whole = (int)pos;
        float *at = data + (mGrain[g].start + whole) * channels;
        out[i] += gain * window * (at[0] + (pos - (float)whole) * (at[channels] - at[0]));
        if (++mGrain[g].age >= size) mGrain[g].age = -1;
      }
    }
`);
const SEARCH = S`        int free = -1;                       // a voice with nothing to do
        for (int g = 0; g < VOICES; g++)
          if (mGrain[g].age < 0) free = g;
`;
const RANDOM = S`  float random()
  {
    mSeed ^= mSeed << 13;
    mSeed ^= mSeed >> 17;
    mSeed ^= mSeed << 5;
    return (float)(mSeed >> 8) * (1.0f / 16777216.0f);
  }
`;
const GAIN = '    float gain = 0.25f;\n', START = '          mGrain[free].start = 0;\n', ANYWHERE = '          mGrain[free].start = (int)(random() * last);\n', SEED = 'unsigned int mSeed = 2463534242u;         // anything but 0\n';
const VOICES = cloud('a cloud of grains from a fixed set of voices', {}, { gain: GAIN, start: START, pick: `⟪${SEARCH}¦        int free = 0;                        // always the first voice: it cuts off the grain before\n⟫` });
const SCATTER = cloud('a cloud that takes its grains from all over the sample', {}, { gain: GAIN, start: ANYWHERE, pick: SEARCH, keep: SEED, pub: '\n  // a number from 0 up to (not including) 1, another one each time\n' + RANDOM.replace(/( {4}mSeed \^=[^\n]*\n)+/, m => `⟪${m}¦⟫`) });
const LEVEL = cloud('a cloud that stays as loud when it gets thicker', {}, { pick: SEARCH, start: ANYWHERE, keep: SEED, pub: '\n' + RANDOM, gain: S`    float overlap = CLAMP(1.0f, (float)VOICES, density * size * globalConfig.samplePeriod);   // grains at a time
⟪    float gain = 1.0f / sqrtf(overlap);
¦    float gain = 0.5f;
⟫` });

const grains = {
  id: 'cloud', title: 'a cloud of grains', minutes: 24, bench: 'obj', lang: 'cpp',
  blurb: 'windows, a fixed set of voices, scatter, and a level that holds',
  steps: [
    {
      say: `<p>A <b>grain</b> is a short piece of a sample, a twentieth of a second or so. Play many, overlapping, and you can stretch a
        sound without changing its pitch, hold one moment for ever, or make a cloud of it.</p>
        <p>A grain that simply starts and stops clicks twice. So each one gets a <b>window</b>, a volume curve that rises from 0 and
        returns to 0. This reader has two grains, each starting halfway through the other. With a <b>triangle</b> as
        window, one falls exactly as much as the other rises, and together they're always 1.</p>
        <p>The rig sets Rate to 1. Then the two grains read the same place in the sample, and a right window gives back the plain
        sample, as if nothing had happened.</p>`,
      task: `Make <code>window</code> a triangle over <code>p</code>, the way through the grain from 0 to 1.`,
      code: D.GRAINS, solution: D.GRAINS_DONE, rig: { sample: { seconds: 2, fill: 'sine 440' }, set: { Rate: 1 } },
      check: r => {
        if (heard(r)) return heard(r);
        const s = seg(r, 0.2, 1.9), even = steadiness(r.samples, r.sr, 0.2 * r.sr, 1.9 * r.sr);
        if (!near(s.peak, 0.5, 0.05)) return `The two together peak at ${s.peak.toFixed(2)}, and the sample itself at 0.50. The two windows should add up to 1.`;
        return even > 0.9 ? true : `The level wobbles: the quietest hundredth of a second has ${(100 * even).toFixed(0)}% of the loudest. The window should be 0 at p = 0 and p = 1, and 1 at p = 0.5.`;
      },
      hints: ['fabsf(2.0f * p - 1.0f) is 1 at both ends and 0 in the middle. You need the opposite.', 'float window = 1.0f - fabsf(2.0f * p - 1.0f);'],
    },
    {
      say: `<p>A cloud has grains coming and going at any moment. You can't make a new object for each: no <code>new</code> in
        <code>process()</code>. So the object owns a fixed <b>pool</b>, here sixteen voices. Each has a start and an age, and
        an age of −1 means it's free.</p>
        <p>When it's time for a grain, look for a free voice. If there isn't one, <b>skip the grain</b>. Then the most
        this unit can ever cost is sixteen grains, whatever anyone does with the Density fader.</p>
        <p>The rig starts with 40 grains a second of a tenth of a second each, so four at a time. At one second it asks for 400
        a second.</p>`,
      task: `Set <code>free</code> to the number of a free voice, or −1 if all are busy.`,
      ...VOICES, rig: { sample: { seconds: 2, fill: 'sine 440' }, at: [[1, 'Density', 400]] },
      check: r => {
        if (heard(r)) return heard(r);
        const a = seg(r, 0.2, 0.95);
        if (a.jump > 0.05) return `There are clicks (a step of ${a.jump.toFixed(2)} between two samples): grains are being cut off before their window has closed. Only hand out a voice whose age is below 0.`;
        if (!near(a.peak, 0.25, 0.04)) return `Four grains at a time should peak at 0.25 here; I measure ${a.peak.toFixed(2)}. Is each new grain cutting off the one before, or skipped although a voice is free?`;
        return r.rig.broken || r.rig.peak > 2.1 ? `At 400 grains a second it reaches ${r.rig.peak.toFixed(1)}: more than sixteen voices could give.` : seg(r, 1.2, 1.95).rms > a.rms ? true : 'With more grains it should get louder, not quieter. Is every free voice found?';
      },
      hints: ['Start with int free = -1; and go through all the voices.', 'for (int g = 0; g < VOICES; g++) if (mGrain[g].age < 0) free = g;'],
    },
    {
      say: `<p>Now let each grain start somewhere else. You need numbers that seem random, thousands of times a second, and without the
        C library: its <code>rand()</code> shares one hidden state between everyone who calls it.</p>
        <p><b>xorshift</b> is three lines. Keep one whole number, the seed. Shift it and mix it with itself
        (<code>^</code> is "exclusive or": a bit is 1 where the two differ):</p>
<pre>seed ^= seed &lt;&lt; 13;
seed ^= seed >> 17;
seed ^= seed &lt;&lt; 5;</pre>
        <p>It passes through every 32-bit number except 0 before it repeats, over four thousand million. The last line is there already:
        it keeps the top 24 bits, which is what a float can hold, and makes them a number from 0 up to 1.</p>
        <p>The rig's sample is a ramp: its value tells <i>where</i> a grain was taken.</p>`,
      task: `Write the three lines of <code>random()</code>.`,
      ...SCATTER, rig: { sample: { seconds: 2, fill: 'ramp' }, set: { Density: 10, Size: 0.05 } }, seconds: 4,
      check: r => {
        if (heard(r)) return heard(r);
        const got = [];
        for (let t = 0; t + 4800 <= r.samples.length; t += 4800) got.push(r.samples.slice(t, t + 4800).reduce((m, x) => Math.max(m, Math.abs(x)), 0) * 8);
        const kinds = new Set(got.map(x => Math.round(x * 200))).size, low = Math.min(...got), high = Math.max(...got);
        r.output = (r.output || '') + '\nwhere the grains came from (0 start, 1 end): ' + got.slice(0, 12).map(x => x.toFixed(2)).join(' ') + ' ...';
        if (kinds < got.length * 0.6) return `${got.length} grains came from only ${kinds} different places. Does mSeed change at every call?`;
        return low < 0.25 && high > 0.75 ? true : `The grains come from ${low.toFixed(2)} to ${high.toFixed(2)} of the sample: they should use all of it.`;
      },
      hints: ['mSeed ^= mSeed << 13; and so on: the member, so that it\'s remembered.', 'The three shifts are left 13, right 17, left 5.'],
    },
    {
      say: `<p>Turn up the density and the cloud gets louder. Dividing by the number of overlapping grains is too much, though. Grains
        from different places don't line up: where one goes up another goes down. <code>n</code> sounds that have nothing to
        do with each other add up to <code>√n</code> times the level, not <code>n</code> times.</p>
        <p>So the gain is <code>1 / √n</code>, the same compensation the stock granular head uses. <code>n</code> is easy: grains per second times
        the length of one. <code>sqrtf</code> is one instruction on this processor, so it's allowed.</p>`,
      task: `Set <code>gain</code> from <code>overlap</code>. The rig goes from 2 grains at a time to 12, halfway through.`,
      ...LEVEL, rig: { sample: { seconds: 2, fill: 'sine 440' }, set: { Density: 40, Size: 0.05 }, at: [[4, 'Density', 240]] }, seconds: 8,
      check: r => {
        if (heard(r)) return heard(r);
        const a = seg(r, 0.2, 3.9).rms, b = seg(r, 4.2, 7.9).rms, ratio = b / a;
        r.output = (r.output || '') + `\nthin: ${a.toFixed(3)}  thick: ${b.toFixed(3)}`;
        if (a < 0.02) return 'Hardly anything comes out.';
        return near(ratio, 1, 0.25) ? true : `The thick cloud is ${ratio.toFixed(2)} times as loud as the thin one. ${ratio < 1 ? 'That is too much compensation: divide by the square root.' : 'The gain should come down as overlap goes up.'}`;
      },
      hints: ['One over the square root of overlap.', 'float gain = 1.0f / sqrtf(overlap);'],
    },
    {
      say: `<p>The pool is a promise about cost. What it does when it's full is a choice you make for the people who play it.</p>`,
      quiz: { q: 'All sixteen voices are busy and a new grain is due. Someone wants the newest grain always to be heard, because they trigger grains by hand. What do you build?',
        options: ['take the oldest voice and start the new grain in it at once', 'make the pool bigger when it\'s full', 'let the oldest voice fade out over a few milliseconds, and start the new grain in a spare voice', 'wait until a voice is free, and play the grain then'], answer: 2,
        why: 'Yes. One or two spare voices for the fades keep the cost fixed, the new grain is on time, and nothing clicks. For a dense cloud nobody would notice a skipped grain; for a hand on a button it\'s the only thing they notice.',
        wrong: { 0: 'On time, but the old grain stops halfway up its window: a click, right at the moment of the new note.', 1: 'New memory in the middle of a frame, and no limit on the cost any more. Both are what the pool is for.', 3: 'Late by up to a whole grain, and differently every time. For something played by hand that feels broken.' } },
    },
  ],
  outro: `Windows that add up, a cost with a ceiling, your own dice, and a level that holds. Give the start position a fader of its own and you can walk through a sound.`,
};

// ------------------------------------------------------------------ 14: clocks and gates
const EDGE = S`      bool now = clock[i] > 0.0f;
      bool edge = now && !mWas;
      mWas = now;
`;
const FIRE = make('Edge', 'one short trigger for every gate that opens', { ins: ['Gate'], keep: '⟪bool mWas = false;                        // was it open a sample ago? Kept from frame to frame\n¦⟫' }, S`⟪¦    bool was = false;
⟫${LOOP}      bool now = gate[i] > 0.0f;
      out[i] = now && !⟪mWas¦was⟫ ? 1.0f : 0.0f;
      ⟪mWas¦was⟫ = now;
    }
`);
const TEMPO = make('Beat', 'a ramp from 0 to 1 over every beat of a clock', { ins: ['Clock'], keep: 'bool mWas = false;\nint mCount = 0;                           // samples since the last edge\nint mPeriod = 0;                          // samples from one edge to the next; 0: not known yet\n' }, LOOP + EDGE + S`      if (edge)
      {
⟪        mPeriod = mCount;                    // how long the beat was
        mCount = 0;
¦        mPeriod = 24000;                     // a guess: 120 beats a minute
⟫      }
      float phase = mPeriod > 0 ? (float)mCount / (float)mPeriod : 0.0f;
      out[i] = phase < 1.0f ? phase : 1.0f;  // the clock is late or has stopped: wait at the top
      mCount++;
    }
`);
const DIVIDE = make('Divide', 'lets through every n-th beat, starting with the first', { ins: ['Clock', 'Reset'], params: { Divide: '3.0f' }, inc: OPS, keep: 'bool mWas = false;\nbool mWasReset = false;\nint mBeat = 0;                            // which beat of the n comes next: 0 is the one that sounds\n' }, S`    int n = CLAMP(1, 64, mDivide.roundValue());
${LOOP}${EDGE}      bool again = reset[i] > 0.0f;
      if (again && !mWasReset) mBeat = 0;
      mWasReset = again;
      out[i] = 0.0f;
      if (edge)
      {
⟪        if (mBeat == 0) out[i] = 1.0f;
        mBeat++;
        if (mBeat >= n) mBeat = 0;           // ">=": n may have become smaller
¦        out[i] = 1.0f;                       // every beat
⟫      }
    }
`);
const SWING = make('Swing', 'two hits a beat, the second one late', { ins: ['Clock'], params: { Swing: '0.5f' }, inc: OPS, keep: 'bool mWas = false;\nint mCount = 0, mPeriod = 0;\n' }, S`    float swing = CLAMP(0.5f, 0.75f, mSwing.value());
${LOOP}${EDGE}      if (edge)
      {
        mPeriod = mCount;
        mCount = 0;
      }
      bool hit = edge;
⟪      int late = (int)(swing * (float)mPeriod);
      if (mPeriod > 0 && mCount == late) hit = true;
¦⟫      out[i] = hit ? 1.0f : 0.0f;
      mCount++;
    }
`);
const compare = (got, want, slack = 1) => got.length === want.length && want.every((w, i) => Math.abs(got[i] - w) <= slack);
const list = a => a.slice(0, 6).join(', ') + (a.length > 6 ? ', ...' : '');

const clocks = {
  id: 'clock', title: 'clocks and gates', minutes: 20, bench: 'obj', lang: 'cpp',
  blurb: 'edges inside a frame, measuring a tempo, dividing it, and making it swing',
  steps: [
    {
      say: `<p>On this module a gate is a signal like any other: 48 000 numbers a second, above 0 while the gate is open. What you mostly want
        is the <b>edge</b>, the one sample where it opens. That's where this sample is above 0 and the one before wasn't.</p>
        <p>The one before may lie in the <i>previous frame</i>. This object forgets that: at the start of every frame it
        supposes the gate was shut. A gate of 50 ms spans about twenty frames, so it fires about twenty times.</p>`,
      task: `Fire once for each gate. What was seen last has to survive until the next frame.`,
      ...FIRE, rig: { input: 'pulse 0.1 0.05' },
      check: r => {
        if (heard(r)) return heard(r);
        const got = edges(r), want = Array.from({ length: 20 }, (_, i) => i * 4800);
        if (got.length !== 20) return `The gate opens 20 times in these two seconds, and I count ${got.length} triggers.`;
        if (!compare(got, want)) return `The triggers come at samples ${list(got)}; the gate opens at ${list(want)}.`;
        const on = r.samples.reduce((n, x) => n + (x > 0.01), 0);
        return on === 20 ? true : `The triggers are ${(on / 20).toFixed(0)} samples long: 1.0 for one sample, then 0.`;
      },
      hints: ['Make it a member: bool mWas = false; under private.', 'Use mWas in the loop in place of was, and delete the local one.'],
    },
    {
      say: `<p>With the edges found, a tempo is just counting. Count samples; at each edge the count is the length of the beat that just
        ended. Keep it and start again from 0. It's exact to one sample, a fiftieth of a millisecond.</p>
        <p>From that you can make anything that follows a clock. Here it's a ramp, from 0 at the beat to 1 just before the next, as
        a clocked LFO or the time of a synced delay would use. In the first beat it can't know the length yet, so it
        waits at 0.</p>`,
      task: `At an edge, keep the length of the beat and start counting again. The rig's clock ticks every 4800 samples.`,
      ...TEMPO, rig: { input: 'tick 4800' },
      check: r => {
        if (heard(r)) return heard(r);
        for (const [i, w] of [[9600, 0], [10800, 0.25], [12000, 0.5], [14300, 0.98], [14400, 0], [88800, 0.5]]) {
          const v = r.samples[i];
          if (!near(v, w, 0.01)) return `${((i % 4800) / 48).toFixed(0)} ms into beat ${Math.floor(i / 4800) + 1}, which is 100 ms long, the ramp is at ${v.toFixed(2)}. It should be ${w.toFixed(2)}.`;
        }
        return true;
      },
      hints: ['mPeriod = mCount; and then mCount = 0;', 'In that order: the other way round the period is always 0.'],
    },
    {
      say: `<p>A <b>divider</b> lets through one beat in n. The detail everybody notices: it should be the <i>first</i> one. Press play,
        and the bar starts now, not three beats later. So count from 0, and sound on 0.</p>
        <p>And a Reset input, for when the rest of the patch starts the bar again: after it, the next beat is a first one.
        That part is written.</p>`,
      task: `Let through beat 0 of every <code>n</code>. Divide is 3 here, and a reset arrives in the middle.`,
      ...DIVIDE, rig: { input: 'tick 2400', in: 'Clock', gates: { Reset: 'tick 90000 50000' } },
      check: r => {
        if (heard(r)) return heard(r);
        const want = [];
        for (let k = 0, at = 0, done = false; k * 2400 < r.samples.length; k++) { if (!done && k * 2400 > 50000) { at = 0; done = true; } if (at === 0) want.push(k * 2400); at = (at + 1) % 3; }
        const got = edges(r);
        if (compare(got, want)) return true;
        const i = want.findIndex((w, j) => Math.abs((got[j] === undefined ? -9 : got[j]) - w) > 1);
        return `It fires on beats ${list(got.map(x => Math.round(x / 2400) + 1))}. It should be 1, 4, 7, 10 and so on${want[i] > 50000 ? ', and after the reset (between beats 21 and 22) again from the next beat, 22' : ''}.`;
      },
      hints: ['if (mBeat == 0) out[i] = 1.0f;', 'Then mBeat++, and back to 0 when it reaches n.'],
    },
    {
      say: `<p>Straight eighth notes fall at 0 and at one half of a beat. Play the second one later and it <b>swings</b>. At two thirds
        you have the shuffle of a triplet; most grooves live between 0.52 and 0.6.</p>
        <p>The first hit is the edge itself. The second has no edge of its own: you have to know the length of the beat, and wait for
        the right sample. You measured it a moment ago.</p>`,
      task: `Add the second hit, <code>swing</code> of the way through the beat.`,
      ...SWING, rig: { input: 'tick 4800', set: { Swing: 0.6667 } },
      check: r => {
        if (heard(r)) return heard(r);
        const got = edges(r).filter(t => t >= 9600), want = [];
        for (let t = 9600; t < r.samples.length; t += 4800) want.push(t, t + 3200);
        if (compare(got, want, 2)) return true;
        if (got.length < want.length * 0.75) return `I count ${got.length} hits from the third beat on, and there should be ${want.length}: two for every beat.`;
        return `The second hit comes ${((got.find(t => t % 4800 > 2) || 0) % 4800 / 4800).toFixed(2)} of the way through the beat. With Swing at 0.67 it should be 0.67.`;
      },
      hints: ['int late = (int)(swing * (float)mPeriod);', 'if (mPeriod > 0 && mCount == late) hit = true;'],
    },
    {
      say: `<p>In here every edge is a clean step from 0 to 0.5. What comes in through a jack isn't. A slow or noisy signal can cross 0
        several times on its way up, and each crossing is an edge.</p>`,
      quiz: { q: 'A drummer\'s clock comes in over a long cable, and your divider now and then counts one beat twice. What do you change?',
        options: ['ignore every edge that comes within 100 ms of the last one', 'open above one level and shut again only below a lower one, and ignore a second edge within a millisecond or two', 'average the clock over 20 ms before looking for edges', 'halve the count whenever it seems to run too fast'], answer: 1,
        why: 'Yes. Two levels, called hysteresis, mean that small wobbles can\'t cross both. The short pause catches what\'s left, and it\'s shorter than any beat anyone plays. The stock tap tempo has a pause like that too: 2 ms.',
        wrong: { 0: 'That works for a slow clock. At 24 pulses a beat and 120 BPM the pulses are 21 ms apart, and you\'d miss most of them.', 2: 'That cleans it, and makes every beat about 10 ms late. Drummers hear that.', 3: 'By then the wrong beat has already sounded. Repair it where it comes in.' } },
    },
  ],
  outro: `You can follow a clock to the sample, split it, and push it around. Put the measured period into the glide of the delay lesson and you have a synced echo.`,
};

export const workLessons = [filters, delays, grains, clocks];
export const workPuzzles = [
  { id: 'er301-seam', title: 'the click at the seam', bench: 'obj', lang: 'cpp', rig: { sample: { seconds: 0.01, fill: 'sine 500' }, set: { Speed: 0.5 } },
    say: '<p>This loop player reads between samples, and it clicks once every round. The sample itself loops perfectly.</p>', task: 'Find what it reads at the very end of the loop, and repair it.',
    code: D.SEAM, solution: D.SEAM_DONE,
    check: r => heard(r) || (r.sound.peak < 0.3 ? 'The sound got lost.' : r.sound.jump < 0.03 ? true : `There's still a step of ${r.sound.jump.toFixed(2)} between two samples. When mIndex is count - 1, which sample is its neighbour?`) },
  { id: 'er301-slice', title: 'play that slice', bench: 'obj', lang: 'cpp', rig: { sample: { seconds: 2, fill: 'ramp', slices: [0, 0.25, 0.625, 0.75] }, gates: { Trigger: 'pulse 0.5 0.01' }, at: [[0.2, 'Slice', 1], [0.7, 'Slice', 3], [1.2, 'Slice', 9]] },
    say: '<p>A trigger should start the slice the fader points at, and that slice goes round until the next trigger. <code>mpSlices->isIndexValid(k)</code> says whether slice k exists, <code>mpSlices->getPosition(k)</code> where it starts. The sample is a ramp, so its value shows the place. The last slice ends where the sample ends, and a slice that doesn\'t exist changes nothing.</p>', task: 'Set mStart, mEnd and mIndex.',
    code: D.SLICER, solution: D.SLICER_DONE,
    check: r => {
      if (heard(r)) return heard(r);
      const span = (a, b) => { const s = r.samples.slice(a * r.sr, b * r.sr); return [Math.min(...s), Math.max(...s)]; };
      for (const [a, b, lo, hi, what] of [[0.51, 0.99, 0.25, 0.62, 'slice 1'], [1.01, 1.49, 0.75, 1, 'slice 3, the last one'], [1.51, 1.99, 0.75, 1, 'slice 9, which doesn\'t exist (so slice 3 goes on)']]) {
        const [x, y] = span(a, b).map(v => v * 2);
        if (x < lo - 0.02 || y > hi + 0.02 || y - x < (hi - lo) * 0.5) return `After the trigger for ${what} I hear the sample from ${x.toFixed(2)} to ${y.toFixed(2)} of its length. It should stay between ${lo} and ${hi}.`;
      }
      return true;
    } },
  { id: 'er301-cubic', title: 'a rounder line', bench: 'obj', lang: 'cpp', rig: { sample: { seconds: 1, fill: 'sine 5000' }, set: { Speed: 0.71 } },
    say: '<p>A straight line between two samples is a poor guess for high notes: it dulls them and adds noise. A curve through four neighbours does better. The four coefficients are almost there.</p>', task: 'Give c1 its slope, half of (y1 - ym1), and use the cubic ((c3 * x + c2) * x + c1) * x + c0 for the output.',
    code: D.CUBIC, solution: D.CUBIC_DONE,
    check: r => { if (heard(r)) return heard(r); const d = sinadDb(r.samples, r.sr, 3550, 0.1 * r.sr); r.output = (r.output || '') + `\nthe note is ${d.toFixed(0)} dB above everything else`; return d > 40 ? true : `The note is only ${d.toFixed(0)} dB above the noise around it; the cubic gets past 40.`; } },
];
