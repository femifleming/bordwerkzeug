// hydra: a pretend sound for the `a` object, so that sound reaction can be learned (and checked) without a microphone.
// Pure. The loudness of 24 bands is worked out from the time; from there on the arithmetic is the documented one:
// the bands go into bins, a bin is smoothed, then fft[i] = (bin - cutoff) / scale, never below 0.
//   beat   a kick every 0.6 seconds (100 beats a minute), a hat between, a bass note that changes every four beats
//   drone  a low chord that swells and sinks over eight seconds, nothing sudden
//   quiet  a room with nobody playing: only its own faint noise
const BANDS = 24;
const hill = (b, mid, wide) => Math.exp(-(((b - mid) / wide) ** 2));
const since = (t, every, at = 0) => (((t - at) % every) + every) % every;
const SOUNDS = {
  beat: (t, b) => {
    const kick = Math.exp(-Math.max(0, since(t, 0.6) - 0.04) * 9) * hill(b, 0.5, 2.2) * 6, hat = Math.exp(-since(t, 0.6, 0.3) * 22) * hill(b, 20, 3.5) * 3;
    return kick + hat + hill(b, 4 + 2 * (Math.floor(t / 2.4) % 2), 1.3) * 2.2 + 0.12;
  },
  drone: (t, b) => (0.5 - 0.5 * Math.cos(t * Math.PI / 4)) * (hill(b, 2, 2) * 4 + hill(b, 7, 2.5) * 2) + 0.12,
  quiet: (t, b) => 0.1 + 0.06 * Math.sin(t * 3 + b * 1.7),
};
export const SOUND_NAMES = Object.keys(SOUNDS);

export function hear(name = 'beat') {
  let now = SOUNDS[name] || SOUNDS.quiet, prev = [0, 0, 0, 0], beatLine = 0, held = 99;
  const a = {
    fft: [0, 0, 0, 0], bins: [0, 0, 0, 0], prevBins: [0, 0, 0, 0], vol: 0, settings: null,
    beat: { holdFrames: 20, threshold: 40, _cutoff: 0, decay: 0.98 }, onBeat() {},
    setBins(n) {
      if (!(n >= 1 && n <= BANDS)) throw new Error(`setBins( ) wants a whole number from 1 to ${BANDS}`);
      n = Math.floor(n); a.fft = Array(n).fill(0); a.bins = Array(n).fill(0); a.prevBins = Array(n).fill(0); prev = Array(n).fill(0);
      a.settings = Array(n).fill(0).map(() => ({ ...(a.settings ? a.settings[0] : { cutoff: 2, scale: 10, smooth: 0.4 }) }));
    },
    setCutoff(x) { a.settings.forEach(s => { s.cutoff = +x; }); }, setScale(x) { a.settings.forEach(s => { s.scale = +x; }); },
    setSmooth(x) { a.settings.forEach(s => { s.smooth = +x; }); },
    show() { a.shown = true; }, hide() { a.shown = false; },
  };
  a.setBins(4);
  return {
    a, name, change(n) { now = SOUNDS[n] || SOUNDS.quiet; this.name = n; },
    /** the sound at time t, dt seconds after the last look */
    step(t, dt) {
      const n = a.fft.length, wide = Math.floor(BANDS / n), frames = dt * 60;
      const bands = Array.from({ length: BANDS }, (_, b) => now(t, b));
      a.vol = bands.reduce((p, q) => p + q, 0);
      for (let i = 0; i < n; i++) {
        const { smooth, cutoff, scale } = a.settings[i], loud = bands.slice(i * wide, (i + 1) * wide).reduce((p, q) => p + q, 0), keep = Math.max(0, smooth) ** frames;
        prev[i] = a.bins[i]; a.bins[i] = loud * (1 - keep) + a.bins[i] * keep;
        a.fft[i] = Math.max(0, (a.bins[i] - cutoff) / scale);
      }
      a.prevBins = prev.slice();
      // a beat: louder than the line; the line then jumps above it and sinks slowly back
      held += frames;
      if (a.vol > Math.max(beatLine, a.beat.threshold)) { beatLine = a.vol * 1.2; held = 0; try { a.onBeat(); } catch (e) { /* the learner's own function; the next frame goes on */ } }
      else if (held > a.beat.holdFrames) beatLine = Math.max(a.beat.threshold, beatLine * a.beat.decay ** frames);
      a.beat._cutoff = beatLine;
    },
  };
}
