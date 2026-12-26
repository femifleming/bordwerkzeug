// plug: make your own instruments and effects. First the sound maths in C++ (compiled by clang,
// heard at once), then the shape of a plug-in, then real VST3 + AU builds with JUCE.
import { cppBench, rigBench, windowBench } from './benches.js';
import { deepBench } from './benches-deep.js';
import { DEEP_LESSONS_1 } from './lessons-deep1.js';
import { DEEP_LESSONS_2 } from './lessons-deep2.js';
import { DEEP_LESSONS_3 } from './lessons-deep3.js';
import { WINDOW_LESSONS, WINDOW_PUZZLES } from './lessons-window.js';
import { runWindow, sweepAll, refLayout } from './window.js';
import { FUZZBOX, GLOWBOX, GLOWBOX2, parseRecipe } from './examples.js';
import { runC } from '../iron/cbench.js';
import { numbers, near, measure, goertzel } from '../iron/clang.js';

const C = String.raw;
const ran = r => (r.stage === 'compile' ? 'It didn\'t compile yet: the console and the red line say why.' : r.ok ? null : (r.error || 'It didn\'t run to the end.'));
const heard = r => r.samples ? null : (ran(r) || 'No sound came back.');
const nums = r => numbers(r.stdout);
const seg = (r, a, b) => measure(r.samples, r.sr, a * r.sr, b * r.sr);
/** how bright a stretch of sound is: the size of sample-to-sample steps against the size of the sound */
function brightness(r, a = 0, b = 2) {
  const s = r.samples, from = Math.floor(a * r.sr), to = Math.min(s.length, Math.floor(b * r.sr));
  let d = 0, e = 0;
  for (let i = from + 1; i < to; i++) { d += (s[i] - s[i - 1]) ** 2; e += s[i] ** 2; }
  return e > 0 ? Math.sqrt(d / e) : 0;
}

// the test sound every effect lesson starts from
const TEST = C`#define USE_RENDER
#include "wirewood.h"
#include <cmath>

// the test sound: a plucked note, twice a second (pretend it comes from your DAW)
float test_sound(long t)
{
    float env = std::exp(-(t % 24000) / 6000.0f);
    return 0.8f * env * std::sin(2 * PI * 220 * t / SR);
}
`;

const GAIN = TEST + C`
float gain = 1.0f;                         // your knob

void render(float *out, long frames)
{
    static long t = 0;
    for (long i = 0; i < frames; i++) {
        float in = test_sound(t);
        out[i] = in;                       // the effect goes here
        t++;
    }
}
`;

const CLIP = TEST + C`
float drive = 8.0f;

void render(float *out, long frames)
{
    static long t = 0;
    for (long i = 0; i < frames; i++) {
        float in = test_sound(t);
        out[i] = 0.5f * in;
        t++;
    }
}
`;

const NOISE = C`#define USE_RENDER
#include "wirewood.h"
#include <cmath>

void render(float *out, long frames)
{
    static float y = 0;                    // the filter's memory
    const float a = 1.0f;                  // 1: everything through
    for (long i = 0; i < frames; i++) {
        float x = 0.5f * (rnd() * 2 - 1);  // white noise in
        y += a * (x - y);
        out[i] = y;
    }
}
`;
const NOISE_LP = NOISE.replace('    const float a = 1.0f;                  // 1: everything through',
  '    const float a = 1.0f - std::exp(-2 * PI * 500.0f / SR);');

const SWEEP = C`#define USE_RENDER
#include "wirewood.h"
#include <cmath>

void render(float *out, long frames)
{
    static float y = 0;
    static long t = 0;
    for (long i = 0; i < frames; i++) {
        float cutoff = 200.0f;             // make me move
        float a = 1.0f - std::exp(-2 * PI * cutoff / SR);
        float x = 0.5f * (rnd() * 2 - 1);
        y += a * (x - y);
        out[i] = y;
        t++;
    }
}
`;

const DELAY = C`#define USE_RENDER
#include "wirewood.h"
#include <cmath>

// one blip at the very start, then silence: the echoes are easy to see
float test_sound(long t)
{
    return t < 2400 ? 0.6f * std::sin(2 * PI * 440 * t / SR) * (1 - t / 2400.0f) : 0;
}

const int SIZE = 48000;                    // one second of memory
float memory[SIZE];                        // starts as silence
int pos = 0;                               // where we write next
float feedback = 0.0f;

void render(float *out, long frames)
{
    static long t = 0;
    for (long i = 0; i < frames; i++) {
        float in = test_sound(t);
        float delayed = 0;                 // read from 12000 samples ago here
        out[i] = in + delayed;
        memory[pos] = in + delayed * feedback;
        pos = (pos + 1) % SIZE;
        t++;
    }
}
`;
const DELAY_ECHO = DELAY.replace('        float delayed = 0;                 // read from 12000 samples ago here',
  '        float delayed = memory[(pos - 12000 + SIZE) % SIZE];');

const SYNTH_TOP = C`#define USE_RENDER
#include "wirewood.h"
#include <cmath>
#include <algorithm>

struct Note { float start, length; int key; };     // seconds, seconds, MIDI note
`;
const SYNTH_BODY = C`
float phase = 0, env = 0;

void render(float *out, long frames)
{
    static long t = 0;
    for (long i = 0; i < frames; i++) {
        float now = (float) t / SR, hz = 0, gate = 0;
        for (const Note &n : song) {                    // which note is held now?
            if (now >= n.start && now < n.start + n.length) { hz = mtof(n.key); gate = 1; }
        }
        env = gate;                                      // no envelope yet: it clicks
        phase += hz / SR;
        phase -= std::floor(phase);
        out[i] = 0.4f * env * std::sin(2 * PI * phase);
        t++;
    }
}
`;
const SONG = C`Note song[] = { { 0.0f, 0.4f, 60 }, { 0.5f, 0.4f, 64 }, { 1.0f, 0.4f, 67 }, { 1.5f, 0.4f, 72 } };
`;
const SYNTH = SYNTH_TOP + SONG + SYNTH_BODY;
const ENV = C`        if (gate > 0) env = std::min(1.0f, env + 1 / (0.005f * SR));   // up in 5 ms
        else          env = std::max(0.0f, env - 1 / (0.08f * SR));    // down in 80 ms`;
const SYNTH_ENV = SYNTH.replace('        env = gate;                                      // no envelope yet: it clicks', ENV);
const SYNTH_TUNE = SYNTH_TOP + C`Note song[] = {
    { 0.00f, 0.2f, 57 }, { 0.25f, 0.2f, 60 }, { 0.50f, 0.2f, 64 }, { 0.75f, 0.4f, 69 },
    { 1.25f, 0.2f, 67 }, { 1.50f, 0.2f, 64 }, { 1.75f, 0.6f, 62 },
};
` + SYNTH_BODY.replace('        env = gate;                                      // no envelope yet: it clicks', ENV);

const BLANK = `// name: Mine
// kind: effect
// param: amount  Amount  0  1  0.5

// ---- members
float memory = 0;

// ---- process
const float amount = p("amount");
for (int i = 0; i < n; i++) {
    left[i]  *= 1 - amount;
    right[i] *= 1 - amount;
}
`;

const CPP_WORDS = ['p("$")', 'left', 'right', 'sr', 'hz', 'gate', 'velocity', 'note', 'std::sin', 'std::cos', 'std::tanh', 'std::exp', 'std::pow', 'std::min', 'std::max', 'std::floor', 'std::abs', 'test_sound', 'render', 'SR', 'PI', 'mtof', 'rnd'];

export default {
  id: 'plug', name: 'plug', tagline: 'make your own instruments and effects (VST / AU)', glyph: '▷', color: '#ef7d6b', ink: '#2a0d08', order: 11, hp: 8,
  lang: 'cpp',
  css: 'tracks/plug/style.css',
  about: `<p>A plug-in is a small program your DAW calls hundreds of times a second: "here are 512 samples,
    change them" (an effect) or "fill these 512 samples" (an instrument). That's all faltung, Partials, Quell and
    ConvoSolution are, underneath their faces.</p>
    <p>First you'll write the sound maths in C++ and hear it at once: gain, soft clipping, a filter, a
    delay, a synth voice. Then you'll see the anatomy of a real plug-in and build two of your own as
    VST3 and AU with JUCE, ready to load in REAPER or Ableton.</p>`,
  languages: {
    cpp: { rules: [
      [/\/\/.*/, 'c'], [/\/\*[\s\S]*?\*\//, 'c'], [/#\s*\w+.*/, 'm'], [/'(?:\\.|[^'\\])'|"(?:\\.|[^"\\])*"/, 's'],
      [/\b(?:int|long|float|double|char|void|unsigned|signed|short|const|static|struct|typedef|return|if|else|for|while|do|switch|case|break|continue|sizeof|uint8_t|uint16_t|uint32_t|int16_t|int32_t|bool|auto|class|public|private|template|namespace|using|true|false|nullptr)\b/, 'k'],
      [/\b(?:left|right|sr|hz|gate|velocity)\b/, 'v'],
      [/\b(?:0x[0-9a-fA-F]+|\d+(?:\.\d+)?f?)\b/, 'n'], [/[A-Za-z_][\w:]*(?=\s*\()/, 'f'], [/[{}()[\];,.]/, 'p']],
      words: CPP_WORDS,
      snippets: { for: 'for (int i = 0; i < $; i++) {\n    \n}', loop: 'for (int i = 0; i < n; i++) {\n    $\n}', param: '// param: $  Name  0  1  0.5', if: 'if ($) {\n    \n}' } },
  },
  benches: { cpp: cppBench, rig: rigBench, window: windowBench, deep: deepBench },

  lessons: [
    // ------------------------------------------------------------------ 1
    {
      id: 'gain', title: 'first DSP: a volume knob', minutes: 10, bench: 'cpp',
      blurb: 'C++, a test sound, gain and decibels',
      steps: [
        {
          say: `<p>Plug-ins are written in <b>C++</b>: C with more built in. Everything from iron still works.
            New here: <code>std::sin</code>, <code>std::exp</code> and friends live in a <b>namespace</b> called
            <code>std</code> (the standard library), written with <code>::</code>.</p>
            <p>An effect is a function from sound to sound. The editor has a <b>test sound</b> standing in for your
            DAW, and a render loop that passes it through unchanged. The simplest effect there is: multiply.</p>`,
          task: `Halve the volume: set <code>gain</code> to 0.5 and use it on <code>in</code>.`,
          code: GAIN,
          check: r => heard(r) || (near(r.sound.peak, 0.4, 0.03) ? true : `The loudest sample is ${r.sound.peak.toFixed(2)}: it should be 0.40 (half of 0.8).`),
          hints: ['out[i] = in * gain;'],
          solution: GAIN.replace('float gain = 1.0f;', 'float gain = 0.5f;').replace('        out[i] = in;                       // the effect goes here', '        out[i] = in * gain;'),
        },
        {
          say: `<p>Ears hear loudness in ratios, so audio people count in <b>decibels</b> (dB): -6 dB is about half,
            -20 dB a tenth, 0 dB unchanged. Turning dB into a multiplier:</p><pre>gain = 10 to the power (dB / 20)</pre>
            <p>In C++: <code>std::pow(10.0f, db / 20)</code>. This step just prints, with a <code>main</code>.</p>`,
          task: `Finish <code>db_to_gain</code>.`,
          code: C`#include <cstdio>
#include <cmath>

float db_to_gain(float db)
{
    return 1;
}

int main()
{
    std::printf("%.3f %.3f %.3f\n", db_to_gain(0), db_to_gain(-6), db_to_gain(-20));
    return 0;
}
`,
          check: r => { const n = nums(r); return ran(r) || (near(n[0], 1, 0.002) && near(n[1], 0.501, 0.002) && near(n[2], 0.1, 0.002) ? true : 'It should print 1.000 0.501 0.100.'); },
          hints: ['return std::pow(10.0f, db / 20);'],
          solution: C`#include <cstdio>
#include <cmath>

float db_to_gain(float db)
{
    return std::pow(10.0f, db / 20);
}

int main()
{
    std::printf("%.3f %.3f %.3f\n", db_to_gain(0), db_to_gain(-6), db_to_gain(-20));
    return 0;
}
`,
        },
        {
          quiz: { q: 'A knob goes from -60 dB to +6 dB. At +6 dB, the multiplier is about…',
            options: ['2: twice as loud', '6', '0.5'], answer: 0,
            why: '10 to the power 6/20 is about 2. Anything above 0 dB makes it louder, and can push samples past 1.' },
        },
      ],
      outro: `out = in × gain. Every mixer channel in your DAW does exactly this.`,
    },

    // ------------------------------------------------------------------ 2
    {
      id: 'shape', title: 'pan and soft clipping', minutes: 12, bench: 'cpp',
      blurb: 'equal-power panning, references, and tanh',
      steps: [
        {
          say: `<p>Panning sends a sound more to the left or the right. Simply fading one side down makes the middle
            sound quieter, so pan knobs use a quarter circle: left = cos, right = sin. At the middle both are 0.707,
            and the total power stays the same.</p>
            <p>The function gives back <b>two</b> numbers, so it takes <b>references</b>: <code>float &amp;left</code>
            means "the caller's own variable, not a copy": change it here and it changes there.</p>`,
          task: `Finish <code>pan_gains</code> (pan goes 0 = left to 1 = right).`,
          code: C`#include <cstdio>
#include <cmath>

void pan_gains(float pan, float &left, float &right)
{
    left = 1;
    right = 1;
}

int main()
{
    float pans[3] = { 0.0f, 0.5f, 1.0f };
    for (float pan : pans) {
        float l, r;
        pan_gains(pan, l, r);
        std::printf("%.3f %.3f\n", l, r);
    }
    return 0;
}
`,
          check: r => { const n = nums(r); return ran(r) || (n.length >= 6 && near(n[0], 1, 0.002) && near(n[1], 0, 0.002) && near(n[2], 0.707, 0.002) && near(n[3], 0.707, 0.002) && near(n[4], 0, 0.002) && near(n[5], 1, 0.002) ? true : 'It should print 1 0, then 0.707 0.707, then 0 1.'); },
          hints: ['left = std::cos(pan * PI / 2); the angle goes from 0 to a quarter turn. PI isn\'t in <cmath>: write 3.14159265f.'],
          solution: C`#include <cstdio>
#include <cmath>

void pan_gains(float pan, float &left, float &right)
{
    left = std::cos(pan * 3.14159265f / 2);
    right = std::sin(pan * 3.14159265f / 2);
}

int main()
{
    float pans[3] = { 0.0f, 0.5f, 1.0f };
    for (float pan : pans) {
        float l, r;
        pan_gains(pan, l, r);
        std::printf("%.3f %.3f\n", l, r);
    }
    return 0;
}
`,
        },
        {
          say: `<p>Push a sound too hard and it clips. Hard clipping chops the top flat: harsh. <code>std::tanh</code>
            bends it instead: small values pass almost unchanged, big ones lean gently towards 1. Drive it hard and
            you get warmth, then fuzz, and quiet parts come up: it's a compressor too.</p>`,
          task: `Drive the test sound by <code>drive</code> into tanh: <code>0.5f * std::tanh(drive * in)</code>.`,
          code: CLIP,
          check: r => heard(r) || (r.sound.peak <= 0.51 && r.sound.peak > 0.45 && r.sound.rms > 0.22 ? true : `Loudest ${r.sound.peak.toFixed(2)}, average ${r.sound.rms.toFixed(2)}: through tanh, the loudest stays under 0.5 and the average rises.`),
          solution: CLIP.replace('        out[i] = 0.5f * in;', '        out[i] = 0.5f * std::tanh(drive * in);'),
        },
        {
          quiz: { q: 'Why do so many plug-ins use tanh instead of simply cutting at 1?',
            options: ['it\'s faster', 'its smooth bend adds gentler harmonics than a sharp corner, so it sounds warmer and aliases less', 'it makes the sound quieter'], answer: 1,
            why: 'Yes: a sharp corner is made of very high harmonics, which fold back down (aliasing, from circuit). A curve has far fewer.' },
        },
      ],
      outro: `Pan and saturation: half of what a channel strip does.`,
    },

    // ------------------------------------------------------------------ 3
    {
      id: 'filter', title: 'a one-pole low-pass', minutes: 12, bench: 'cpp',
      blurb: 'the RC filter from circuit, as one line of code',
      steps: [
        {
          say: `<p>In circuit you built a low-pass from a resistor and a capacitor. Its digital twin is one line,
            run once per sample:</p><pre>y += a * (x - y);</pre>
            <p><code>x</code> is the sound in, <code>y</code> the filter's memory (and its output). Each sample,
            <code>y</code> moves a little of the way toward <code>x</code>. The amount <code>a</code> comes from the cutoff:</p>
            <pre>a = 1 - exp(-2π × cutoff / SR)</pre>`,
          task: `Set <code>a</code> for a cutoff of 500 Hz, and hear white noise turn into a rumble.`,
          code: NOISE,
          check: r => heard(r) || (brightness(r) < 0.5 && r.sound.rms > 0.01 ? true : 'Still bright: a = 1.0f - std::exp(-2 * PI * 500.0f / SR);'),
          hints: ['const float a = 1.0f - std::exp(-2 * PI * 500.0f / SR);'],
          solution: NOISE_LP,
        },
        {
          say: `<p>A filter gets interesting when its cutoff moves. <code>t</code> counts samples; make the cutoff
            grow with it and the noise opens up like a wave breaking.</p>`,
          task: `Sweep the cutoff from 200 Hz up to about 5000 Hz over the two seconds.`,
          code: SWEEP,
          check: r => { if (heard(r)) return heard(r); const a = brightness(r, 0, 0.1), b = brightness(r, 1.8, 2); return b > 2 * a ? true : 'The end should be much brighter than the start: let cutoff grow with t.'; },
          hints: ['float cutoff = 200.0f + 4800.0f * t / (2 * SR);'],
          solution: SWEEP.replace('        float cutoff = 200.0f;             // make me move', '        float cutoff = 200.0f + 4800.0f * t / (2 * SR);'),
        },
        {
          quiz: { q: '<code>a</code> is computed from the cutoff and the sample rate. A DAW runs at 96 kHz instead of 48. If the plug-in forgot to use the real sample rate…',
            options: ['nothing changes', 'every filter would sit an octave too high or low', 'it would crash'], answer: 1,
            why: 'Right. That\'s why every plug-in is told the sample rate (sr) and uses it in its maths.' },
        },
      ],
      outro: `y += a * (x - y). You'll find this line in almost every plug-in, smoothing knobs as well as sound.`,
    },

    // ------------------------------------------------------------------ 4
    {
      id: 'delay', title: 'a delay line', minutes: 14, bench: 'cpp',
      blurb: 'a ring buffer, echoes, and feedback',
      steps: [
        {
          say: `<p>An echo is the past played back. Keep the last second of sound in an array, writing round and round
            like the hand of a clock: a <b>ring buffer</b>. <code>pos</code> is where we write now; 12000 samples
            behind it (a quarter second) is the echo.</p>
            <pre>memory[(pos - 12000 + SIZE) % SIZE]</pre><p>The <code>+ SIZE</code> keeps it from going below zero near
            the start; <code>% SIZE</code> wraps it round.</p>`,
          task: `Read the echo into <code>delayed</code>. The blip should come back a quarter second later.`,
          code: DELAY,
          check: r => { if (heard(r)) return heard(r); const a = seg(r, 0, 0.05).rms, e = seg(r, 0.25, 0.3).rms; return e > 0.5 * a ? true : 'Nothing at a quarter second yet.'; },
          hints: ['float delayed = memory[(pos - 12000 + SIZE) % SIZE];'],
          solution: DELAY_ECHO,
        },
        {
          say: `<p>Now <b>feedback</b>: some of the echo goes back into the memory, so it echoes again, quieter each
            time. Below 1 it dies away; at 1 or above it never stops (and grows). Every delay pedal has this knob.</p>`,
          task: `Set <code>feedback</code> to 0.5: echoes at 0.25, 0.5, 0.75 seconds…`,
          keep: true,
          check: r => { if (heard(r)) return heard(r); const a = seg(r, 0, 0.05).rms, e3 = seg(r, 0.75, 0.8).rms; return e3 > 0.08 * a && e3 < 0.5 * a ? true : 'The third echo (at 0.75 s) should be there, and quieter.'; },
          solution: DELAY_ECHO.replace('float feedback = 0.0f;', 'float feedback = 0.5f;'),
        },
        {
          quiz: { q: 'You want up to 2 seconds of delay at 48 kHz. How big must the memory be?',
            options: ['2 floats', '96000 floats', '48000 floats'], answer: 1,
            why: '2 × 48000. Plug-ins make this memory once, in prepareToPlay, when they learn the sample rate: never inside processBlock.' },
        },
      ],
      outro: `A ring buffer is the heart of delays, choruses, flangers, reverbs and loopers.`,
    },

    // ------------------------------------------------------------------ 5
    {
      id: 'synth', title: 'a synth voice', minutes: 14, bench: 'cpp',
      blurb: 'an oscillator, an envelope, and a list of notes',
      steps: [
        {
          say: `<p>An instrument makes sound from notes. Here a <code>Note</code> is a struct (start, length, key), and
            <code>song</code> an array of them. Each sample, the code asks which note is held, and plays a sine.
            <code>for (const Note &amp;n : song)</code> walks through every note in the array.</p>
            <p>But <code>env = gate</code> switches the sound on and off instantly: listen for the clicks.</p>`,
          task: `Give it an <b>envelope</b>: rise to 1 in 5 ms while the gate is on, fall to 0 in 80 ms when it's off.`,
          code: SYNTH,
          check: r => {
            if (heard(r)) return heard(r);
            const notes = [[0.05, 261.63], [0.55, 329.63], [1.05, 392], [1.55, 523.25]].every(([t, f]) => goertzel(r.samples, r.sr, f, t * r.sr, (t + 0.3) * r.sr) > 0.15);
            return notes && r.sound.jump < 0.06 ? true : !notes ? 'Keep the four notes playing.' : 'Still clicking: env has to move a little each sample, not jump.';
          },
          hints: ['if (gate > 0) env = std::min(1.0f, env + 1 / (0.005f * SR));', 'else env = std::max(0.0f, env - 1 / (0.08f * SR));'],
          solution: SYNTH_ENV,
        },
        {
          task: `Write your own tune in <code>song</code>: at least six notes, at least four different keys.`,
          keep: true,
          seconds: 3,
          check: r => {
            if (heard(r)) return heard(r);
            const keys = new Set();
            for (let t = 0; t + 0.08 < r.samples.length / r.sr; t += 0.05) {
              const m = seg(r, t, t + 0.08);
              if (m.rms > 0.05 && m.hz > 30) keys.add(Math.round(12 * Math.log2(m.hz / 440)));
            }
            return keys.size >= 4 ? true : `I hear ${keys.size} different note${keys.size === 1 ? '' : 's'}.`;
          },
          solution: SYNTH_TUNE,
        },
        {
          quiz: { q: 'In a real synth plug-in, where do the notes come from?',
            options: ['an array typed into the code', 'MIDI messages the DAW sends with each block: note on, note off, velocity', 'the microphone'], answer: 1,
            why: 'Yes: the plug-in reads note-ons and note-offs from the block\'s MIDI and sets hz, gate and velocity, just like your song loop did.' },
        },
      ],
      outro: `Oscillator, envelope, notes. Add a filter and you have a whole subtractive synth.`,
    },

    // ------------------------------------------------------------------ 6
    {
      id: 'anatomy', title: 'anatomy of a plug-in: build an effect', minutes: 20, bench: 'rig',
      blurb: 'processBlock, buffers, parameters; then a real VST3 + AU',
      steps: [
        {
          say: `<p>A plug-in is a C++ class the DAW talks to through a few functions:</p>
            <ul><li><code>prepareToPlay(sampleRate, blockSize)</code>: "get ready": make your memory here.</li>
            <li><code>processBlock(buffer, midi)</code>: called over and over, each time with a block of samples
            (often 64 to 1024) to change or fill, and the MIDI that arrived meanwhile.</li>
            <li><b>parameters</b>: the knobs the DAW can show, save and automate.</li></ul>
            <p>Wirewood writes the frame for you (JUCE does the talking to the DAW). You write a <b>recipe</b>: the name,
            the knobs, the memory, and the code that runs inside processBlock, where <code>left</code>, <code>right</code>,
            <code>n</code> (samples in this block), <code>sr</code> and <code>p("id")</code> (a knob's value) are ready.</p>`,
          task: `This is <b>Fuzzbox</b>: tanh fuzz, then a low-pass to tame the fizz. Press <b>run</b> to hear it in the test rig. Press "see the Plugin.cpp it makes" to see the whole plug-in.`,
          code: FUZZBOX,
          check: r => heard(r) || (r.recipe && r.recipe.params.length === 3 ? true : 'Keep the three // param: lines.'),
          solution: FUZZBOX,
        },
        {
          say: `<p>Make it yours before you build it. Each <code>// param:</code> line is a knob:
            <code>id Name min max default</code>. Its value is <code>p("id")</code>. A new knob idea: a <b>level</b>
            at the end, so heavy fuzz doesn't get too loud.</p>`,
          task: `Add a <code>level</code> knob (0 to 1, default 0.7) and multiply both outputs by it.`,
          code: FUZZBOX,
          check: r => {
            if (heard(r)) return heard(r);
            const lv = r.recipe.params.find(p => p[0] === 'level');
            if (!lv) return 'Add a line: // param: level  Level  0  1  0.7';
            return r.sound.peak < 0.85 ? true : `The loudest sample is ${r.sound.peak.toFixed(2)}: multiply left[i] and right[i] by p("level").`;
          },
          hints: ['// param: level   Level   0    1      0.7', 'const float level = p("level"); then left[i] = (...) * level;'],
          solution: FUZZBOX.replace('// param: mix     Mix     0    1      1', '// param: mix     Mix     0    1      1\n// param: level   Level   0    1      0.7')
            .replace('const float drive = p("drive"), mix = p("mix");', 'const float drive = p("drive"), mix = p("mix"), level = p("level");')
            .replace('    left[i]  = inL * (1 - mix) + lpL * mix;\n    right[i] = inR * (1 - mix) + lpR * mix;', '    left[i]  = (inL * (1 - mix) + lpL * mix) * level;\n    right[i] = (inR * (1 - mix) + lpR * mix) * level;'),
        },
        {
          say: `<p>Now the real thing. <b>Build</b> sends your recipe to the Mac, which writes a JUCE project into
            <code>~/Documents/Wirewood/plugins/Fuzzbox</code>, compiles it with cmake and clang, and installs
            <code>Fuzzbox.vst3</code> and <code>Fuzzbox.component</code> (the AU) into <code>~/Library/Audio/Plug-Ins</code>.</p>
            <p>The <b>first build takes a few minutes</b>: it compiles JUCE itself. Every build after that takes seconds.
            The log on the right shows it working; the last lines say whether it made it.</p>`,
          task: `Press <b>⚒ build the real plug-in</b>. While it builds, read on: the next lesson is a synth.`,
          keep: true,
          check: undefined,
        },
      ],
      outro: `You built a plug-in. It's sitting in ~/Library/Audio/Plug-Ins, next to faltung and Quell.`,
    },

    // ------------------------------------------------------------------ 7
    {
      id: 'instrument', title: 'build an instrument', minutes: 18, bench: 'rig',
      blurb: 'MIDI in, sound out: Glowbox, your own synth',
      steps: [
        {
          say: `<p>An instrument's recipe says <code>// kind: synth</code>. It gets no sound in; instead the frame reads
            the block's MIDI and hands you <code>hz</code> (the held note's frequency), <code>gate</code> (1 while a
            key is down), <code>velocity</code> (how hard, 0 to 1) and <code>note</code>. You fill
            <code>left</code> and <code>right</code>.</p>
            <p><b>Glowbox</b> is your synth voice from lesson 5 with knobs: attack, release, a "bright" knob that pushes
            the sine through tanh towards a square, and volume. The test rig plays it a little tune.</p>`,
          task: `Run it.`,
          code: GLOWBOX,
          check: r => heard(r) || (r.sound.rms > 0.02 ? true : 'It came out silent.'),
          solution: GLOWBOX,
        },
        {
          say: `<p>Two oscillators a few hertz apart beat against each other: the classic way to make a synth sound
            wide and alive. Add a second phase, a knob for how far apart, and mix the two.</p>`,
          task: `Add a <code>detune</code> knob (0 to 20 Hz) and a second oscillator at <code>hz + detune</code>.`,
          keep: true,
          check: r => {
            if (heard(r)) return heard(r);
            if (!r.recipe.params.find(p => p[0] === 'detune')) return 'Add a line: // param: detune  Detune  0  20  6';
            return /hz\s*\+\s*detune|detune\s*\+\s*hz/.test(r.recipe.process) ? true : 'Make a second phase that moves by (hz + detune) / sr, and mix it in.';
          },
          hints: ['members: float phase = 0, phase2 = 0, env = 0;', 'phase2 += (hz + detune) / sr; if (phase2 >= 1) phase2 -= 1;', 'mix: (std::sin(2 * 3.14159265f * phase) + std::sin(2 * 3.14159265f * phase2)) * 0.5f'],
          solution: GLOWBOX2,
        },
        {
          say: `<p>Build it. It shows up in your DAW as an instrument: put it on a MIDI track and play.</p>
            <p>This voice is <b>monophonic</b>: one note at a time (the frame keeps the latest key). A polyphonic synth
            keeps an array of voices, like the chord of structs in iron, and hands each new note to a free one.</p>`,
          task: `Press <b>⚒ build the real plug-in</b>.`,
          keep: true,
          check: undefined,
        },
      ],
      outro: `An instrument of your own, playable from any keyboard.`,
    },

    // ------------------------------------------------------------------ 8
    {
      id: 'daw', title: 'in your DAW, and what next', minutes: 10, bench: null,
      blurb: 'rescanning, AU and VST3, and where to go from here',
      steps: [
        {
          say: `<h3>finding your plug-ins</h3>
            <p>They're installed in two formats, in two folders:</p>
            <ul><li><code>~/Library/Audio/Plug-Ins/VST3/Fuzzbox.vst3</code>: <b>VST3</b>, Steinberg's format: REAPER, Ableton, Bitwig, most hosts.</li>
            <li><code>~/Library/Audio/Plug-Ins/Components/Fuzzbox.component</code>: <b>AU</b>, Apple's Audio Unit: Logic, GarageBand, and Ableton too.</li></ul>
            <h3>rescanning</h3>
            <ul><li><b>REAPER</b>: Options → Preferences → Plug-ins → VST → "Re-scan". AUs are found at start-up.</li>
            <li><b>Ableton Live</b>: Settings → Plug-Ins: switch on "Use Audio Units v2" and "Use VST3 Plug-in System Folders", then "Rescan".</li>
            <li><b>Logic</b> tests every AU first; if one fails, it's switched off in the Plug-in Manager.</li></ul>
            <p>After a rebuild, the DAW may still hold the old copy: close the project (or restart the DAW) and rescan.</p>`,
          quiz: { q: 'You rebuilt Fuzzbox with a new knob, but the DAW still shows three knobs. Most likely…',
            options: ['the build failed silently', 'the DAW still has the old version loaded: reopen the project or restart it, then rescan', 'VST3 can\'t have four knobs'], answer: 1,
            why: 'Yes. A loaded plug-in stays in memory until the DAW lets go of it.' },
        },
        {
          say: `<h3>where to go next</h3>
            <ul><li><b>JUCE</b> itself: your recipes became <code>Plugin.cpp</code> files in
            <code>~/Documents/Wirewood/plugins</code>. Open one: everything around your code is plain JUCE. Next steps
            there are a real editor (the knobs drawn your way, instead of the generic panel), smoothing parameter
            changes, and polyphony with <code>juce::Synthesiser</code>.</li>
            <li><b>your own plug-ins</b> as maps: <b>Quell</b> is filters and envelope followers;
            <b>ConvoSolution</b> a long delay line where every sample is an echo (convolution); <b>Partials</b> hundreds of
            sine voices (additive); <b>faltung</b> drum voices built from oscillators, noise and envelopes. Every one
            of them is made of the lines you wrote this week.</li>
            <li>The plug-ins' <code>processBlock</code> is the SP-1's render callback with another name. A place you
            write for Sleepcousonique could be a Wirewood plug-in by lunchtime, and the other way round.</li></ul>`,
          quiz: { q: 'Which of your own plug-ins is, at heart, a huge delay line?',
            options: ['ConvoSolution (convolution: an echo for every sample of the impulse)', 'Partials', 'Quell'], answer: 0,
            why: 'Yes: convolution multiplies the sound by every sample of a recorded space and adds the echoes up. Partials is additive sines; Quell is filters and followers.' },
        },
      ],
      outro: `From y += a * (x - y) to your own VST3s. Go make something nobody else would.`,
    },

    // ------------------------------------------------------------------ 9, 10: the window (lessons-window.js)
    ...WINDOW_LESSONS, ...DEEP_LESSONS_1, ...DEEP_LESSONS_2, ...DEEP_LESSONS_3,
  ],

  playground: {
    bench: 'rig', lang: 'cpp', file: 'mine.plug',
    about: '<p>A blank recipe. <b>run</b> tries it in the test rig in a second; <b>build</b> makes a real VST3 + AU. Change <code>// name:</code> for each new plug-in, and <code>// kind: synth</code> for an instrument.</p>',
    starter: BLANK,
  },

  puzzles: [
    { id: 'plug-crush', title: 'sixteen steps', bench: 'cpp', lang: 'cpp',
      say: '<p>A bitcrusher rounds every sample to a few levels. Round the test sound to steps of 1/8 (so -1 to 1 has 16 steps).</p>',
      task: 'Use std::round(in * 8) / 8.',
      code: TEST + C`
void render(float *out, long frames)
{
    static long t = 0;
    for (long i = 0; i < frames; i++) {
        float in = test_sound(t);
        out[i] = in;
        t++;
    }
}
`,
      check: r => { if (heard(r)) return heard(r); const v = new Set(); for (const x of r.samples) v.add(Math.round(x * 4096)); return v.size <= 17 && r.sound.peak > 0.5 ? true : `${v.size} different levels.`; },
      solution: TEST + C`
void render(float *out, long frames)
{
    static long t = 0;
    for (long i = 0; i < frames; i++) {
        float in = test_sound(t);
        out[i] = std::round(in * 8) / 8;
        t++;
    }
}
`,
    },
    { id: 'plug-trem', title: 'a tremolo', bench: 'cpp', lang: 'cpp',
      say: '<p>Wobble the test sound\'s volume six times a second.</p>', task: 'Multiply by 0.5 + 0.5 × sin(2π × 6 × t / SR).',
      code: TEST + C`
void render(float *out, long frames)
{
    static long t = 0;
    for (long i = 0; i < frames; i++) {
        out[i] = test_sound(t);
        t++;
    }
}
`,
      check: r => { if (heard(r)) return heard(r); const w = [0.06, 0.1, 0.14].map(a => seg(r, a, a + 0.02).rms); return w[1] < 0.5 * Math.max(w[0], w[2]) || w[1] > 2 * Math.min(w[0], w[2]) ? true : 'No wobble yet.'; },
      solution: TEST + C`
void render(float *out, long frames)
{
    static long t = 0;
    for (long i = 0; i < frames; i++) {
        float wobble = 0.5f + 0.5f * std::sin(2 * PI * 6 * t / SR);
        out[i] = test_sound(t) * wobble;
        t++;
    }
}
`,
    },
    { id: 'plug-fold', title: 'a wavefolder', bench: 'cpp', lang: 'cpp',
      say: '<p>West-coast synths fold a wave back on itself instead of clipping it: <code>std::sin(drive * in)</code>. With drive 6, the loud start of each pluck folds into bright overtones.</p>',
      task: 'Fold the test sound with std::sin(6 * in), at half volume.',
      code: TEST + C`
void render(float *out, long frames)
{
    static long t = 0;
    for (long i = 0; i < frames; i++) {
        float in = test_sound(t);
        out[i] = 0.5f * in;
        t++;
    }
}
`,
      check: r => { if (heard(r)) return heard(r); return brightness(r, 0, 0.05) > 2 * brightness(r, 0.35, 0.45) ? true : 'The loud start of each pluck should be much brighter than its quiet tail.'; },
      solution: TEST + C`
void render(float *out, long frames)
{
    static long t = 0;
    for (long i = 0; i < frames; i++) {
        float in = test_sound(t);
        out[i] = 0.5f * std::sin(6 * in);
        t++;
    }
}
`,
    },
    { id: 'plug-slap', title: 'slapback', bench: 'cpp', lang: 'cpp',
      say: '<p>Rockabilly\'s slapback echo: one repeat, 80 ms later (3840 samples), no feedback.</p>', task: 'An echo at 80 ms.',
      code: DELAY,
      check: r => { if (heard(r)) return heard(r); const a = seg(r, 0, 0.04).rms, e = seg(r, 0.08, 0.12).rms, later = seg(r, 0.25, 0.3).rms; return e > 0.5 * a && later < 0.05 * a ? true : 'One echo at 0.08 s, and nothing after.'; },
      solution: DELAY.replace('        float delayed = 0;                 // read from 12000 samples ago here', '        float delayed = memory[(pos - 3840 + SIZE) % SIZE];'),
    },
    ...WINDOW_PUZZLES,
  ],

  tests: [
    { name: 'the window bench runs JavaScript, and the reference layout sweeps clean', run: async () => {
      const r = await runWindow('function layout(w, h) { return { a: { x: 0, y: 0, w: w, h: 10 } } }\nprint("hi")', { exports: ['layout'] });
      const good = (w, h) => { const o = refLayout(w, h); delete o.middle; return o; };
      const p = sweepAll(good), bad = await runWindow('let x = 1\nnope()', {});
      return r.ok && r.output === 'hi' && !p.length && !bad.ok ? true : JSON.stringify([r.error, p[0], bad.line]);
    } },
    { name: 'C++ compiles and makes sound', run: async ww => {
      const r = await runC(ww, GAIN, { lang: 'cpp' });
      return r.samples && Math.abs(r.sound.peak - 0.8) < 0.02 ? true : JSON.stringify(r.error || r.sound);
    } },
    { name: 'the test rig runs both example plug-ins', run: async ww => {
      const { rigSource } = await import('./examples.js');
      const a = await runC(ww, rigSource(FUZZBOX), { lang: 'cpp' }), b = await runC(ww, rigSource(GLOWBOX), { lang: 'cpp' });
      return a.samples && b.samples && a.sound.rms > 0.02 && b.sound.rms > 0.02 ? true : JSON.stringify([a.error, b.error]);
    } },
    { name: 'a rig error points at the recipe\'s own line', run: async ww => {
      const el = document.createElement('div'); const code = FUZZBOX.replace('lpL += a *', 'lpL += aa *');
      const b = rigBench(el, ww, { code, report() {} });
      const r = await b.run(code); b.destroy();
      const want = code.split('\n').findIndex(l => l.includes('aa *')) + 1;
      return !r.ok && r.line === want ? true : `line ${r.line}, wanted ${want}: ${r.error}`;
    } },
    { name: 'recipes parse', run: async () => {
      const r = parseRecipe(GLOWBOX2);
      return r.kind === 'synth' && r.name === 'Glowbox' && r.params.length === 5 && !r.problems.length ? true : JSON.stringify(r);
    } },
  ],

  links: [
    ['JUCE tutorials', 'https://juce.com/learn/tutorials/'],
    ['The Audio Programmer', 'https://www.theaudioprogrammer.com/'],
    ['Will Pirkle: Designing Audio Effect Plugins in C++', 'https://www.willpirkle.com/'],
    ['musicdsp.org: code snippets', 'https://www.musicdsp.org/'],
  ],
};
