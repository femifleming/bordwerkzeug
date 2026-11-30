// spectra lessons 4-6: windows and leakage, the spectrogram (STFT), mel bands
import * as D from './dsp.js';
import { ran, agrees, listIs, list, noise, near, fmt } from './checks.js';

const SR = D.SR;
const frac = s => Math.abs(s.bin - Math.round(s.bin));

// ------------------------------------------------------------------ 4. windows

const HANN = `function hann(N) {
  let w = new Float64Array(N)
  for (let n = 0; n < N; n++) {
    w[n] = 0.5 - 0.5 * Math.cos(2 * Math.PI * n / N)
  }
  return w
}
`;
const WINDOWED = `let N = 1024
let x = new Float64Array(N)
for (let n = 0; n < N; n++) x[n] = Math.sin(2 * Math.PI * 1000 * n / SR)   // 21.33 cycles: not a whole number

let w = hann(N)
let y = new Float64Array(N)
for (let n = 0; n < N; n++) y[n] = x[n] * w[n]

let m = mags(fft(y))
spectrum(m, { N: N })
`;

export const windows = {
  id: 'windows', title: 'windows and leakage', minutes: 12, bench: 'leak',
  blurb: 'why a sine smears across every bin, and the soft-edged window that tidies it',
  steps: [
    {
      say: `<p>The FFT has a secret assumption: that your N samples <b>repeat forever</b>, the end joined back onto the
        start. If the sine does a whole number of cycles in the frame, the ends meet smoothly, and all of it lands in
        one bin.</p>
        <p>If not, there's a jump where the end meets the start. A jump is a sharp edge, and sharp edges are made of
        <i>every</i> frequency. So the sine's energy smears out across all the bins. That's <b>leakage</b>.</p>
        <p>The bars are in <b>decibels</b> (dB): 20 × log₁₀ of how loud, compared to the loudest. Every −20 dB is ten
        times quieter: −20 dB is a tenth, −60 dB a thousandth. Ears hear like this, so spectra are drawn like this.</p>`,
      task: `With the <b>rect</b> window (no window at all), slide to about <b>10.5</b> cycles. Watch the orange bars, far from the tone, wake up.`,
      check: s => (s.window === 'rect' && frac(s) > 0.35 && s.far > -40 ? true : s.window !== 'rect' ? 'Pick the rect window first.' : 'Slide between two whole numbers, around 10.5.'),
      solution: '{"bin":10.5,"window":"rect"}',
    },
    {
      say: `<p>The cure: fade each frame in and out, so the ends are always zero and the join has no jump. The fade is a
        <b>window</b>, multiplied in sample by sample. The favourite is the <b>Hann</b> window, one smooth hump of a
        cosine:</p>
        <pre>w[n] = 0.5 − 0.5 · cos(2π n / N)</pre>
        <p>The dim line on the frame is the window; the dots are the sine times the window.</p>`,
      task: `Keep it between bins (around 10.5) and switch to <b>hann</b>. The far bars should drop below −40 dB.`,
      check: s => (s.window === 'rect' ? 'Press hann (or blackman).' : frac(s) < 0.25 ? 'Slide back between bins (around 10.5) to see what the window does there.' : s.far < -40 ? true : `The far bins are at ${s.far.toFixed(0)} dB: try hann.`),
      solution: '{"bin":10.5,"window":"hann"}',
    },
    {
      quiz: { q: 'The window cleaned up the far bins. What did it cost?', options: ['the peak got wider: the tone covers two or three bins now', 'the sound got louder', 'nothing at all'], answer: 0,
        why: 'Yes: a window trades a wider main peak for much quieter leakage. Blackman goes further both ways. There\'s no free lunch, only good trades.' },
    },
    {
      bench: 'lab',
      say: `<p>Back to code. Write the Hann window yourself: a list of N numbers following that formula.</p>
        <p class="aside">You'll meet two versions: dividing by <code>N</code> (Spectral Freeze on your disting EX does
        this) or by <code>N − 1</code> (Neurosonde's analyser does). With N, frames overlapped by a half or a quarter add
        up to a perfectly flat line, which matters when you turn frames back into sound. We'll use N.</p>`,
      task: `Fill in <code>hann(N)</code>; it draws the window.`,
      code: `function hann(N) {
  let w = new Float64Array(N)
  for (let n = 0; n < N; n++) {
    w[n] = 0    // your turn
  }
  return w
}

show(hann(512), { spectrum: false })
`,
      check: r => agrees(r, 'hann', [8, 64, 1000].map(n => ({ args: [n], test: listIs(D.hann(n), 1e-9, `hann(${n})`) }))),
      hints: ['<code>w[n] = 0.5 - 0.5 * Math.cos(2 * Math.PI * n / N)</code>'],
      solution: HANN + `
show(hann(512), { spectrum: false })
`,
    },
    {
      bench: 'lab',
      say: `<p>Now window a real frame: 1024 samples of a 1000 Hz sine. 1000 Hz sits at bin 21.33, between bins, so it
        leaks. Multiply by the window first, then FFT: <code>mags(fft(y))</code> gives the 513 bar heights.</p>`,
      task: `Run it as it is (no window: <code>y</code> is just <code>x</code>), look, then make <code>y[n] = x[n] * w[n]</code>.`,
      code: HANN + WINDOWED.replace('y[n] = x[n] * w[n]', 'y[n] = x[n]          // your turn: times the window'),
      check: r => {
        const bad = ran(r); if (bad) return bad;
        const m = list(r, 'm');
        if (!m || m.length !== 513) return 'Keep m = mags(fft(y)): 513 magnitudes.';
        const top = Math.max(...m);
        let far = -300;
        for (let k = 0; k < m.length; k++) if (Math.abs(k - 1000 * 1024 / SR) >= 8) far = Math.max(far, D.db(m[k] / top));
        return far < -50 ? true : `The far bins are still at ${far.toFixed(0)} dB: multiply by the window, y[n] = x[n] * w[n].`;
      },
      solution: HANN + WINDOWED,
    },
  ],
  outro: `Every serious spectrum is windowed. Next: windows in a row, a spectrum every few milliseconds.`,
};

// ------------------------------------------------------------------ 5. the STFT

const STFT = `function stft(x, N, hop) {
  let w = hann(N)
  let frames = []
  for (let start = 0; start + N <= x.length; start += hop) {
    let frame = new Float64Array(N)
    for (let n = 0; n < N; n++) frame[n] = x[start + n] * w[n]
    frames.push(mags(fft(frame)))
  }
  return frames
}
`;
const CHIRP = `let x = new Float32Array(2 * SR)
let phase = 0
for (let n = 0; n < x.length; n++) {
  let f = 200 + (4000 - 200) * n / x.length     // 200 Hz rising to 4000 Hz
  phase += 2 * Math.PI * f / SR
  x[n] = 0.4 * Math.sin(phase)
}
`;
const COLOUR = `function colour(db) {
  let light = 100 + db            // db goes from -90 (quiet) to 0 (the loudest)
  return 'hsl(' + (200 + db) + ', 80%, ' + light + '%)'
}
`;

export const stftLesson = {
  id: 'stft', title: 'the spectrogram', minutes: 16, bench: 'lab',
  blurb: 'frames, hops and overlap: a spectrum every few milliseconds, as a picture and a waterfall',
  steps: [
    {
      say: `<p>One FFT of a whole song tells you which frequencies are in it, but not <i>when</i>. So chop the sound into
        short <b>frames</b>, window each one, FFT each one, and stand the spectra side by side. That's the
        <b>STFT</b> (short-time Fourier transform). Drawn as a picture, time going right and frequency going up,
        it's a <b>spectrogram</b>.</p>
        <ul><li><b>N</b>: the frame size (1024 samples is 21 ms)</li>
        <li><b>hop</b>: how far to move between frames</li>
        <li><b>overlap</b>: N − hop. A hop of N/4 means each sample turns up in four frames.</li></ul>
        <p>Your Neurosonde listens with N = 2048 and a hop of 10 ms (480 samples). The disting EX Spectral Freeze uses
        2048 with a hop of 512.</p>`,
    },
    {
      say: `<p>The lab lends you <code>hann</code>, <code>fft</code> and <code>mags</code> now. A frame starting at
        <code>start</code> is samples <code>start</code> to <code>start + N − 1</code>; stop when the next frame would run
        off the end. <code>frames.push(...)</code> adds one to the end of the list.</p>`,
      task: `Fill in the loop: copy the windowed frame, then push its magnitudes. A chirp's spectrogram should appear.`,
      code: `function stft(x, N, hop) {
  let w = hann(N)
  let frames = []
  for (let start = 0; start + N <= x.length; start += hop) {
    let frame = new Float64Array(N)
    // your turn: frame[n] = x[start + n] times w[n], for every n; then push mags(fft(frame))
  }
  return frames
}

gram(stft(chirp(200, 4000, 2), 1024, 256), { top: 6000 })
`,
      check: r => {
        const x = D.chirp(300, 3000, 0.25), want = D.stft(x, 256, 64);
        return agrees(r, 'stft', [{ args: [x, 256, 64], test: v => {
          if (!Array.isArray(v)) return 'stft( ) should give back a list of frames.';
          if (v.length !== want.length) return `It made ${v.length} frames; I expected ${want.length} (from 12000 samples, N 256, hop 64).`;
          for (let f = 0; f < want.length; f += 17) { const t = listIs(want[f], 1e-6, `frame ${f}`)(v[f]); if (t !== true) return t; }
          return true;
        } }]);
      },
      hints: ['<code>for (let n = 0; n &lt; N; n++) frame[n] = x[start + n] * w[n]</code>', 'then <code>frames.push(mags(fft(frame)))</code>'],
      solution: STFT + `
gram(stft(chirp(200, 4000, 2), 1024, 256), { top: 6000 })
`,
    },
    {
      say: `<p>That diagonal line was a <b>chirp</b>, a sine sliding upwards. Make your own. When the frequency keeps
        changing you can't use <code>2π f n / SR</code> any more (try it: it squeals off twice as high). Instead keep a
        running <b>phase</b>: frequency is how fast the phase turns, so each sample add a little turn:</p>
        <pre>phase += 2 * Math.PI * f / SR</pre>
        <p>Every oscillator in every synth you've made works this way.</p>`,
      task: `Make <code>x</code> sweep from 200 Hz up to 4000 Hz over two seconds, draw its spectrogram and play it.`,
      code: `let x = new Float32Array(2 * SR)
let phase = 0
for (let n = 0; n < x.length; n++) {
  let f = 200      // your turn: from 200 at the start to 4000 at the end
  phase += 2 * Math.PI * f / SR
  x[n] = 0.4 * Math.sin(phase)
}
gram(stft(x, 1024, 256), { top: 6000 })
play(x)
`,
      check: r => {
        const bad = ran(r); if (bad) return bad;
        const x = list(r, 'x'); if (!x || x.length < SR) return 'Keep x, two seconds long.';
        const fr = D.stft(x, 1024, 256), hz = f => D.peakBin(fr[f]) * SR / 1024;
        const a = hz(2), b = hz(fr.length - 3);
        if (!near(a, 200, 120)) return `It starts at about ${Math.round(a)} Hz; it should start at 200.`;
        return near(b, 4000, 200) ? true : `It ends at about ${Math.round(b)} Hz; it should end at 4000. Try f = 200 + (4000 - 200) * n / x.length.`;
      },
      hints: ['<code>n / x.length</code> goes from 0 to 1 over the sound.', '<code>let f = 200 + (4000 - 200) * n / x.length</code>'],
      solution: CHIRP + `gram(stft(x, 1024, 256), { top: 6000 })
play(x)
`,
    },
    {
      say: `<p>Try <code>stft(voice, 256, 64)</code> and then <code>stft(voice, 4096, 1024)</code> with
        <code>gram</code> (<code>voice</code> is a sung vowel the lab lends you).</p>`,
      quiz: { q: 'A bigger frame (N = 4096 instead of 256) makes the spectrogram…', options: ['sharper in frequency, blurrier in time', 'sharper in both', 'blurrier in both'], answer: 0,
        why: 'Bins are SR / N apart, so more samples mean finer bins; but each frame now covers 85 ms, so quick changes smear. Every analyser picks a trade; Neurosonde picked 2048 (43 ms) and hops every 10 ms to see change often.' },
    },
    {
      say: `<p>A <b>waterfall</b> is a spectrogram that scrolls while the sound plays. The lab's
        <code>waterfall(frames, x, { hop, colour })</code> does the scrolling; the colours are yours.</p>
        <p>Your <code>colour(db)</code> gets a level from −90 (quiet) to 0 (the loudest) and gives back a CSS colour,
        as text. <code>'hsl(200, 80%, 50%)'</code> is the CSS you know: hue (0 to 360 round the colour wheel), saturation,
        lightness. <code>+</code> glues text and numbers together.</p>`,
      task: `Make <code>colour</code> give different colours for quiet and loud, and watch the voice go by.`,
      code: `function colour(db) {
  return 'hsl(200, 80%, 50%)'      // your turn: let db change the lightness (and the hue?)
}

waterfall(stft(voice, 1024, 256), voice, { hop: 256, colour: colour, top: 5000 })
`,
      check: r => {
        const bad = ran(r); if (bad) return bad;
        if (typeof r.vars.colour !== 'function') return 'Keep function colour(db).';
        const a = r.call('colour', -90), b = r.call('colour', 0);
        if (a.error || b.error) return a.error || b.error;
        if (typeof a.value !== 'string' || typeof b.value !== 'string') return 'colour( ) should give back text, like \'hsl(200, 80%, 50%)\'.';
        const ok = s => (typeof CSS !== 'undefined' && CSS.supports ? CSS.supports('color', s) : /^(hsl|rgb|#)/.test(s.trim()));
        if (!ok(a.value) || !ok(b.value)) return `"${a.value}" isn't a colour CSS understands.`;
        if (a.value === b.value) return 'Quiet (−90) and loud (0) get the same colour: make db change it.';
        return r.shown.waterfall ? true : 'Keep the waterfall( ) line.';
      },
      hints: ['<code>let light = 100 + db</code> goes from 10 (dark) to 100 (white).', '<code>return \'hsl(200, 80%, \' + (100 + db) + \'%)\'</code>'],
      solution: COLOUR + `
waterfall(stft(voice, 1024, 256), voice, { hop: 256, colour: colour, top: 5000 })
`,
    },
  ],
  outro: `You can see sound now. The lab lends <code>stft(x, N, hop)</code> and <code>chirp(f0, f1, seconds)</code> from here on.`,
};

// ------------------------------------------------------------------ 6. mel

const MELS = `function hzToMel(f) {
  return 2595 * Math.log10(1 + f / 700)
}
function melToHz(m) {
  return 700 * (Math.pow(10, m / 2595) - 1)
}
`;
const EDGES = `function melEdges(lo, hi, bands) {
  let a = hzToMel(lo), b = hzToMel(hi)
  let edges = []
  for (let i = 0; i < bands + 2; i++) {
    edges.push(melToHz(a + (b - a) * i / (bands + 1)))
  }
  return edges
}
`;
const BANDS = `function melBands(m, N, sr, edges) {
  let bands = edges.length - 2
  let out = new Float64Array(bands)
  for (let b = 0; b < bands; b++) {
    let lo = edges[b], mid = edges[b + 1], hi = edges[b + 2]
    let energy = 0
    for (let k = 0; k < m.length; k++) {
      let f = k * sr / N
      let weight = 0
      if (f > lo && f <= mid) weight = (f - lo) / (mid - lo)
      else if (f > mid && f < hi) weight = (hi - f) / (hi - mid)
      energy += weight * m[k] * m[k]
    }
    out[b] = 10 * Math.log10(energy + 1e-10)
  }
  return out
}
`;

export const mel = {
  id: 'mel', title: 'mel bands: the ear\'s ruler', minutes: 15, bench: 'lab',
  blurb: '64 bands spaced the way hearing is, as your Neurosonde listens',
  steps: [
    {
      say: `<p>FFT bins are evenly spaced: 23 Hz apart at N = 2048. But ears aren't even. 100 → 200 Hz sounds like the
        same step as 1000 → 2000 Hz (an octave each), so half of all the bins are spent on the top octave, 12 to 24 kHz,
        where there's hardly anything to hear.</p>
        <p>The <b>mel</b> scale is a ruler shaped like hearing: nearly straight below about 700 Hz, then squashed
        (logarithmic) above:</p>
        <pre>mel = 2595 · log₁₀(1 + f / 700)</pre>
        <p><code>Math.log10(x)</code> is "how many times do I multiply 10 to get x" (log₁₀ 1000 = 3). Its opposite is
        <code>Math.pow(10, y)</code>, 10 to the power y.</p>
        <p>Your Neurosonde hears through exactly this: every 10 ms, a 2048-point spectrum folded into <b>64 mel bands</b>
        from 30 Hz to 16 kHz (<code>Source/dsp/Analysis.h</code>). Those 64 numbers, with chroma, pitch and loudness,
        are what its network learns from.</p>`,
      task: `Write <code>hzToMel</code> and its way back, <code>melToHz</code> = 700 · (10^(m / 2595) − 1).`,
      code: `function hzToMel(f) {
  return 0    // your turn
}
function melToHz(m) {
  return 0    // your turn
}

print('1000 Hz is', hzToMel(1000), 'mel')
print('and back:', melToHz(hzToMel(1000)), 'Hz')
`,
      check: r => {
        const fs = [0, 30, 440, 1000, 8000, 16000];
        const a = agrees(r, 'hzToMel', fs.map(f => ({ args: [f], test: v => near(v, D.hzToMel(f), 1e-6) ? true : `hzToMel(${f}) gave ${fmt(v)}; it should be ${fmt(D.hzToMel(f))}.` })));
        if (a !== true) return a;
        return agrees(r, 'melToHz', [0, 500, 1000, 3000].map(m => ({ args: [m], test: v => near(v, D.melToHz(m), 1e-6) ? true : `melToHz(${m}) gave ${fmt(v)}; it should be ${fmt(D.melToHz(m))}.` })));
      },
      hints: ['<code>return 2595 * Math.log10(1 + f / 700)</code>', '<code>return 700 * (Math.pow(10, m / 2595) - 1)</code>'],
      solution: MELS + `
print('1000 Hz is', hzToMel(1000), 'mel')
print('and back:', melToHz(hzToMel(1000)), 'Hz')
`,
    },
    {
      say: `<p>Now the bands. For 64 of them you need 66 <b>edges</b>, evenly spaced on the mel ruler between
        <code>lo</code> and <code>hi</code>: walk from mel(lo) to mel(hi) in <code>bands + 1</code> equal steps, and turn
        each point back into hertz. Band <code>b</code> runs from edge <code>b</code> to edge <code>b + 2</code>,
        peaking at <code>b + 1</code>: neighbours overlap by half.</p>`,
      task: `Fill in <code>melEdges</code>. The first few edges for Neurosonde's bands are about 30, 66, 104, 144 Hz.`,
      code: MELS + `
function melEdges(lo, hi, bands) {
  let a = hzToMel(lo), b = hzToMel(hi)
  let edges = []
  for (let i = 0; i < bands + 2; i++) {
    // your turn: the point i / (bands + 1) of the way from a to b, back in Hz
  }
  return edges
}

print(melEdges(30, 16000, 64).map(Math.round))
`,
      check: r => agrees(r, 'melEdges', [[30, 16000, 64], [0, 8000, 10]].map(a => ({ args: a, test: listIs(D.melEdges(...a), 1e-6, `melEdges(${a.join(', ')})`) }))),
      hints: ['<code>edges.push(melToHz(a + (b - a) * i / (bands + 1)))</code>'],
      solution: MELS + '\n' + EDGES + `
print(melEdges(30, 16000, 64).map(Math.round))
`,
    },
    {
      say: `<p>Each band is a <b>triangle</b> laid over the bins: its weight climbs from 0 at <code>lo</code> to 1 at
        <code>mid</code>, then falls back to 0 at <code>hi</code>. A band's energy is the sum, over the bins, of
        weight × magnitude². In dB that's <code>10 * Math.log10(energy)</code> (10, not 20: energy is already
        squared). The tiny <code>1e-10</code> (0.0000000001) keeps log10 away from zero.</p>
        <p><code>else if</code> is "otherwise, if": only checked when the first <code>if</code> wasn't true.</p>`,
      task: `Fill in the two weights in <code>melBands</code>. You'll see a vowel's spectrum folded into 64 bands.`,
      code: BANDS.replace(`      if (f > lo && f <= mid) weight = (f - lo) / (mid - lo)
      else if (f > mid && f < hi) weight = (hi - f) / (hi - mid)
`, `      if (f > lo && f <= mid) weight = 0     // your turn: climbing, 0 at lo up to 1 at mid
      else if (f > mid && f < hi) weight = 0 // your turn: falling, 1 at mid down to 0 at hi
`) + `
let frame = stft(voice.slice(24000, 26048), 2048, 2048)[0]
let bands = melBands(frame, 2048, SR, melEdges(30, 16000, 64))
spectrum(bands.map(d => Math.pow(10, d / 20)))
`,
      check: r => {
        const m = D.stft(D.vowel().slice(24000, 26048), 2048, 2048)[0], e = D.melEdges(30, 16000, 64);
        const m2 = D.mags(D.fft(noise(512, 5))), e2 = D.melEdges(100, 10000, 12);
        return agrees(r, 'melBands', [
          { args: [m, 2048, SR, e], test: listIs(D.melBands(m, 2048, SR, e), 1e-6, 'melBands( ) of the vowel') },
          { args: [m2, 512, SR, e2], test: listIs(D.melBands(m2, 512, SR, e2), 1e-6, 'melBands( ) of some noise') },
        ]);
      },
      hints: ['Climbing: <code>(f - lo) / (mid - lo)</code> is 0 at lo and 1 at mid.', 'Falling: <code>(hi - f) / (hi - mid)</code>.'],
      solution: BANDS + `
let frame = stft(voice.slice(24000, 26048), 2048, 2048)[0]
let bands = melBands(frame, 2048, SR, melEdges(30, 16000, 64))
spectrum(bands.map(d => Math.pow(10, d / 20)))
`,
    },
    {
      say: `<p>Now the whole picture, the way Neurosonde sees it: every frame of an STFT folded into 64 bands.
        <code>gram(frames, { db: true })</code> draws frames that are already in dB.
        <code>frames.map(f => ...)</code> makes a new list by doing the same thing to every frame.</p>`,
      task: `Make <code>melFrames</code> from the chirp's frames and draw them. Then compare with <code>gram(frames)</code>.`,
      code: `let x = chirp(100, 12000, 3)
let frames = stft(x, 2048, 480)            // Neurosonde's frame and hop
let edges = melEdges(30, 16000, 64)
let melFrames = []                         // your turn: frames.map( ... melBands ... )
gram(melFrames, { db: true })
`,
      check: r => {
        const bad = ran(r); if (bad) return bad;
        const mf = r.vars.melFrames;
        if (!Array.isArray(mf) || mf.length < 20) return 'melFrames should have one list of bands per frame (there are about 300 frames).';
        if (!D.isList(mf[0]) || mf[0].length !== 64) return `Each frame should become 64 bands; the first has ${mf[0] && mf[0].length}.`;
        return r.shown.gram ? true : 'Draw it: gram(melFrames, { db: true }).';
      },
      hints: ['<code>let melFrames = frames.map(f => melBands(f, 2048, SR, edges))</code>'],
      solution: `let x = chirp(100, 12000, 3)
let frames = stft(x, 2048, 480)
let edges = melEdges(30, 16000, 64)
let melFrames = frames.map(f => melBands(f, 2048, SR, edges))
gram(melFrames, { db: true })
`,
    },
    {
      quiz: { q: 'The chirp rises in a straight line in hertz. On the mel picture it…', options: ['shoots up fast at first, then flattens: low hertz get lots of bands', 'is still a straight line', 'goes down'], answer: 0,
        why: 'About 17 of the 64 bands sit below 1000 Hz, which is only 6% of the range up to 16 kHz. The low end, where pitch and vowels live, gets the detail.' },
    },
  ],
  outro: `Mel bands are how most audio machine learning hears, Neurosonde included. The lab lends <code>hzToMel</code>, <code>melToHz</code>, <code>melEdges</code> and <code>melBands</code>.`,
};
