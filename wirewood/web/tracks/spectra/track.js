// spectra: the frequency domain. Sound as a sum of sines; the DFT by hand, then the FFT (JavaScript,
// then C); windows and leakage; the spectrogram; mel bands; additive resynthesis and pictures; convolution
// three ways; a phase-vocoder freeze and YIN pitch tracking. The owner's own instruments are the worked
// examples: Partials, ConvoSolution, Neurosonde (mel analysis, neural convolution, ear tones), and the
// disting EX Spectral Freeze.
//
//   dsp.js       the reference maths (no page: node tests it)
//   lab.js       runs your JavaScript with the lab's words (no page either: node runs the lessons through it)
//   bench.js     the benches: lab (draws), leak (a window toy), c (clang on the Mac)
//   checks.js    helpers the checks share
//   lessons1-4.js, puzzles.js (lessons4.js: Neurosonde 1.3's microsound engines and gain staging, + a puzzle)
//   deep.js      the reference maths of the second chapter, going deep
//   lessons-deep.js (poles and zeros, the phase vocoder), lessons-deep2.js (biquads, sines plus noise),
//   lessons-deep3.js (source and filter, changing rates), lessons-deep4.js (a quell of your own), puzzles-deep.js
//   lessons-tuning.js   the third chapter: tuning and the ear
import { labBench, leakBench, cBench, leakage, drawGram } from './bench.js';
import { runLab } from './lab.js';
import * as D from './dsp.js';
import { sines, dftLesson, fftLesson } from './lessons1.js';
import { windows, stftLesson, mel } from './lessons2.js';
import { partials, convolution, freezeFollow } from './lessons3.js';
import { microsound, gainStaging, wavesetPuzzle } from './lessons4.js';
import { puzzles } from './puzzles.js';
import { poles, vocoder } from './lessons-deep.js';
import { biquads, sinesNoise } from './lessons-deep2.js';
import { sourceFilter, rates } from './lessons-deep3.js';
import { quell } from './lessons-deep4.js';
import { beats, hum, third, backwards, stairs, study } from './lessons-tuning.js';
import { deepPuzzles } from './puzzles-deep.js';

const JS_RULES = [
  [/\/\/.*/, 'c'], [/\/\*[\s\S]*?\*\//, 'c'], [/'(?:\\.|[^'\\])*'|"(?:\\.|[^"\\])*"|`(?:\\.|[^`\\])*`/, 's'],
  [/\b(?:let|const|var|function|return|if|else|for|while|of|in|new|true|false|null|undefined|break|continue)\b/, 'k'],
  [/\b(?:SR|Math\.PI|hit|voice|tune|mystery|phone|vowels|harsh)\b/, 'v'],
  [/\b\d+(?:\.\d+)?(?:e-?\d+)?\b/, 'n'], [/[A-Za-z_$][\w$]*(?=\s*\()/, 'f'], [/[{}()[\];,.]/, 'p'],
];
const LAB_LANG = {
  rules: JS_RULES,
  words: ['let', 'const', 'function', 'return', 'if', 'else', 'for', 'of', 'while', 'break', 'true', 'false',
    'Math', 'Math.sin', 'Math.cos', 'Math.sqrt', 'Math.hypot', 'Math.atan2', 'Math.exp', 'Math.log10', 'Math.log2', 'Math.pow', 'Math.PI', 'Math.round', 'Math.floor', 'Math.abs', 'Math.max', 'Math.min',
    'Float32Array', 'Float64Array', 'length', 'push', 'slice', 'map', 'set', 'fill', 'performance.now',
    'print', 'show', 'spectrum', 'gram', 'waterfall', 'ir', 'picture', 'play', 'rand', 'SR',
    'fft', 'ifft', 'mags', 'hann', 'blackman', 'stft', 'strength', 'chirp', 'convolve', 'fastConvolve', 'partConvolve',
    'hzToMel', 'melToHz', 'melEdges', 'melBands', 'additive', 'paint', 'listen', 'freeze', 'yin', 'art', 'peaks', 'db',
    'zplane', 'curve', 'filter', 'response', 'roots', 'resonator', 'notch', 'sincLowpass', 'lowpass', 'peaking', 'biquad',
    'wrap', 'pvStretch', 'findPeaks', 'trackPeaks', 'oscBank', 'autocorr', 'levinson', 'lpc', 'formants', 'cepstrum', 'cepEnvelope',
    'alias', 'decimate', 'upsample', 'resample', 'analytic', 'freqShift', 'stream', 'boxSmooth', 'excess', 'knee', 'glide', 'bandLevel',
    'hit', 'voice', 'tune', 'mystery', 'phone', 'vowels', 'harsh'],
  snippets: { for: 'for (let n = 0; n < $; n++) {\n  \n}', fn: 'function $() {\n  \n}', if: 'if ($) {\n  \n}',
    sine: 'Math.sin(2 * Math.PI * $ * n / SR)', frame: 'let frame = new Float64Array(N)\nfor (let n = 0; n < N; n++) frame[n] = x[start + n] * w[n]' },
  comment: '//', pairs: '()[]{}""\'\'',
};

const lab = () => document.createElement('div');

export default {
  id: 'spectra', name: 'spectra', tagline: 'FFT, spectrograms, convolution, resynthesis', glyph: '▥', color: '#9fd3e6', ink: '#0f1a1e', order: 13, hp: 10,
  lang: 'spectra',
  css: 'tracks/spectra/style.css',
  languages: { spectra: LAB_LANG },
  about: `<p>Every sound is a pile of sine waves. This module is about seeing the pile: turning a sound into its
    <b>spectrum</b> (which frequencies, how much of each), working on it there, and turning it back.</p>
    <p>You'll write the DFT by hand and then the FFT, in JavaScript and in C. Then windows and leakage, the
    spectrogram and a scrolling waterfall, the mel bands your <b>Neurosonde</b> hears through, additive resynthesis and
    pictures you can play (your <b>Partials</b>), convolution three ways (your <b>ConvoSolution</b>, and Neurosonde's
    neural reverb, 256 samples at a time), the phase-vocoder trick inside your disting EX <b>Spectral Freeze</b>, and
    YIN, the pitch tracker behind Neurosonde's ear tones.</p>
    <p>Then what Neurosonde 1.3 added: Curtis Roads' <b>microsound</b> (grains, FOF formants, Wishart's wavesets) and
    <b>gain staging</b> that never jumps.</p>
    <p>The second chapter goes deep. Filters from their poles and zeros, from formulas and from sincs; the phase vocoder
    done properly; a sound as moving sines plus noise; a voice as a buzz through a filter; sample rates changed without
    aliasing. It ends with a resonance suppressor that runs in blocks like a plug-in, after your <b>Quell</b>.</p>
    <p>The third is about tuning: beats, scales made of ratios, difference tones you can aim, and a glide that never ends.</p>
    <p>No libraries: everything the lab lends you, you'll have written first.</p>`,
  benches: { lab: labBench, leak: leakBench, c: cBench },

  lessons: [sines, dftLesson, fftLesson, windows, stftLesson, mel, partials, convolution, freezeFollow, microsound, gainStaging,
    poles, biquads, vocoder, sinesNoise, sourceFilter, rates, quell,
    beats, hum, third, backwards, stairs, study],

  playground: { bench: 'lab', lang: 'spectra', file: 'spectra.js',
    about: `<p>The spectral sketchbook. Everything the lessons built is lent here: <code>fft ifft mags hann stft
      strength chirp convolve fastConvolve partConvolve melEdges melBands additive paint listen freeze yin art peaks</code>,
      and the sounds <code>hit voice tune mystery phone vowels harsh</code>. Draw with <code>show spectrum gram waterfall ir
      picture zplane curve</code>, hear with <code>play</code>.</p>
      <p>From the second chapter: <code>filter response roots resonator notch sincLowpass lowpass peaking biquad pvStretch
      findPeaks trackPeaks oscBank autocorr levinson lpc formants cepstrum cepEnvelope alias decimate upsample resample
      analytic freqShift stream boxSmooth excess knee glide bandLevel</code>.</p>
      <p>The starter is a <b>robot voice</b>: every frame keeps its magnitudes but loses its phases (all set to zero),
      so each frame comes out as one buzz, and the hop (256 samples) becomes the pitch: 48000 / 256 = 187.5 Hz.
      Change the hop. Then try a freeze, or a picture, or a room.</p>`,
    starter: `// robot voice: keep each frame's levels, throw away its phases, overlap-add
let x = voice                          // or: tune, hit, chirp(100, 8000, 2)
let N = 1024, hop = 256
let w = hann(N)
let out = new Float64Array(x.length + N)

for (let start = 0; start + N <= x.length; start += hop) {
  let frame = new Float64Array(N)
  for (let n = 0; n < N; n++) frame[n] = x[start + n] * w[n]
  let m = mags(fft(frame))
  // a spectrum with the same lengths, every angle 0 (and its mirror half)
  let re = new Float64Array(N), im = new Float64Array(N)
  for (let k = 0; k < m.length; k++) { re[k] = m[k]; if (k > 0 && k < N / 2) re[N - k] = m[k] }
  let y = ifft(re, im).re
  // the buzz sits at the middle of the frame: roll it round so it lands at the start
  for (let n = 0; n < N; n++) out[start + n] += y[(n + N / 2) % N] * w[n] * 2 / 3
}

gram(stft(out, 1024, 256), { top: 5000 })
play(out)

// other things to try (remove the // to switch one on):
// play(freeze(voice, 0.7 * SR, 4))
// let g = art(['#.#.#.#.', '.#.#.#.#', '##..##..']); picture(g); play(paint(g, 130, 0.2))
// let room = new Float64Array(SR); for (let k = 0; k < SR; k++) room[k] = (rand() * 2 - 1) * Math.exp(-k / SR * 5) * 0.02
// ir(room); play(fastConvolve(tune, room))
` },

  puzzles: [...puzzles, wavesetPuzzle, ...deepPuzzles],

  tests: [
    { name: 'the lab runs code, keeps your names and lends its words', run: async () => {
      const r = runLab('let a = 2, b = 3\nfunction sq(v) { return v * v }\nprint(sq(a + b), fft([1, 0, 0, 0]).re.length)');
      return r.ok && r.output === '25 4' && r.call('sq', 4).value === 16 && r.vars.b === 3 ? true : JSON.stringify([r.output, r.error]);
    } },
    { name: 'your own fft replaces the lent one, even made with let', run: async () => {
      const r = runLab('let fft = x => "mine"\nprint(fft([1]))');
      return r.ok && r.output === 'mine' ? true : r.error || r.output;
    } },
    { name: 'errors point at the line', run: async () => {
      const r = runLab('print(1)\nprint(nope)');
      return !r.ok && r.line === 2 ? true : 'line ' + r.line + ': ' + r.error;
    } },
    { name: 'a loop that never ends is stopped', run: async () => {
      const r = runLab('let i = 0\nwhile (true) { i = i + 1 }');
      return !r.ok && /never ended/.test(r.error) ? true : r.error;
    } },
    { name: 'the lent FFT agrees with a DFT', run: async () => {
      const x = Array.from({ length: 32 }, (_, i) => Math.sin(i * 1.3) + (i % 5) * 0.1);
      const a = D.dft(x), b = D.fft(x);
      return D.maxDiff(a.re, b.re) < 1e-9 && D.maxDiff(a.im, b.im) < 1e-9 ? true : 'they differ';
    } },
    { name: 'the leak toy: whole cycles are clean, half cycles leak, Hann tames it', run: async () => {
      const a = leakage(10, 'rect').far, b = leakage(10.5, 'rect').far, c = leakage(10.5, 'hann').far;
      return a < -200 && b > -25 && c < -40 ? true : [a, b, c].join(' ');
    } },
    { name: 'the lab bench draws everything without breaking', run: async ww => {
      const el = lab(); document.body.append(el);
      const b = labBench(el, ww, {});
      const r = await b.run(`show(hit)\nspectrum(fft(new Float64Array(64)))\ngram(stft(chirp(100, 2000, 0.3), 512, 128), { colour: d => 'hsl(200, 80%, ' + (100 + d) + '%)' })
ir(hit)\npicture(art(['#.', '.#']))\nwaterfall(stft(hit, 256, 64), hit, { hop: 64 })\nzplane([1, 0, -1], [1, -1.8, 0.9])\ncurve([1, 0, -1], [1, -1.8, 0.9], { top: 8000 })`);
      b.destroy(); el.remove();
      return r.ok && ['wave', 'spectrum', 'gram', 'ir', 'picture', 'waterfall', 'zplane'].every(k => r.shown[k]) ? true : r.error || Object.keys(r.shown).join(',');
    } },
    { name: 'a spectrogram with your colours paints them', run: async () => {
      const c = document.createElement('canvas'); c.width = 40; c.height = 20;
      drawGram(c, [[1, 1, 1], [1, 1, 1]], { colour: () => 'rgb(255, 0, 0)' });
      const d = c.getContext('2d').getImageData(5, 5, 1, 1).data;
      return d[0] === 255 && d[1] === 0 ? true : Array.from(d).join(',');
    } },
  ],

  links: [
    ['3Blue1Brown: But what is the Fourier transform?', 'https://www.youtube.com/watch?v=spUNpyF58BY'],
    ['Steven W. Smith: The Scientist and Engineer\'s Guide to DSP', 'https://www.dspguide.com/pdfbook.htm'],
    ['Robert Bristow-Johnson: Audio EQ Cookbook (W3C)', 'https://www.w3.org/TR/audio-eq-cookbook/'],
    ['Julius O. Smith: Introduction to Digital Filters', 'https://ccrma.stanford.edu/~jos/filters/'],
    ['Julius O. Smith: Spectral Audio Signal Processing', 'https://ccrma.stanford.edu/~jos/sasp/'],
    ['de Cheveigné & Kawahara: YIN (2002)', 'http://audition.ens.fr/adc/pdf/2002_JASA_YIN.pdf'],
    ['Curtis Roads: Microsound (MIT Press, 2001)', 'https://mitpress.mit.edu/9780262681544/microsound/'],
    ['Trevor Wishart: Audible Design', 'https://www.trevorwishart.co.uk/AuD.html'],
    ['Wefers: Partitioned convolution algorithms for real-time auralization', 'https://publications.rwth-aachen.de/record/466561/files/466561.pdf'],
  ],
};
