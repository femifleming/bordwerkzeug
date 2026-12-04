// The C bench (iron) and C++ bench (plug): sends your code to clang on the Mac (ww.api('c.run')),
// shows what it printed, and when it made sound, draws it and plays it.
//
// A step can say { mode: 'audio'|'main', seconds: 2 }. With no mode, a program that has
// float sound(long n) or #define USE_RENDER is a sound program; anything else just runs main().
import { compileProblem, tidyClang, parseWav, measure } from './clang.js';

export function wantsAudio(code) { return /\bfloat\s+sound\s*\(\s*long\b|#\s*define\s+USE_RENDER\b/.test(code); }

/** run C/C++ through the Mac and turn the answer into a bench result (no DOM needed) */
export async function runC(ww, code, { lang = 'c', mode, seconds = 2, map = null } = {}) {
  mode = mode || (wantsAudio(code) ? 'audio' : 'main');
  const r = await ww.api('c.run', { code, lang, mode, seconds });
  if (!r || r.ok === undefined) return { ok: false, error: 'the Mac didn\'t answer' };
  if (r.stage === 'compile' || (r.ok === false && r.errors)) {
    const p = compileProblem(r.errors, map);
    return { ok: false, stage: 'compile', ...p, errors: r.errors, output: tidyClang(r.errors).split('\n').slice(0, 14).join('\n') };
  }
  const res = { ok: !!r.ok, stage: 'run', stdout: r.stdout || '', stderr: r.stderr || '', mode };
  res.output = (r.stdout || '').slice(0, 6000) + (r.stderr ? (r.stdout ? '\n' : '') + r.stderr.slice(0, 1000) : '');
  if (r.timedOut) res.error = 'It ran for 10 seconds without finishing: is there a loop that never ends?';
  else if (!r.ok && !r.wav) res.error = r.status > 128 || r.status < 0 ? 'The program crashed. Often that\'s reading or writing past the end of an array.' : 'main gave back ' + r.status + ' (0 means all went well)';
  if (r.wav) {
    const w = parseWav(r.wav);
    if (w) { res.samples = w.samples; res.sr = w.sampleRate; res.sound = measure(w.samples, w.sampleRate); res.wav = r.wav; }
  }
  if (mode === 'audio' && res.ok && !res.samples) res.error = 'No sound came back.';
  if (res.sound && !res.output) res.output = `made ${res.sound.seconds.toFixed(1)} s of sound: loudest ${res.sound.peak.toFixed(2)}` + (res.sound.hz > 20 ? `, about ${Math.round(res.sound.hz)} Hz` : '');
  return res;
}

/** draw a whole sound as a band (min..max per pixel) */
export function overview(canvas, samples, color) {
  const g = canvas.getContext('2d'), w = canvas.width, hh = canvas.height;
  g.clearRect(0, 0, w, hh);
  g.strokeStyle = 'rgba(255,255,255,0.12)'; g.beginPath(); g.moveTo(0, hh / 2); g.lineTo(w, hh / 2); g.stroke();
  if (!samples || !samples.length) return;
  g.fillStyle = color;
  const per = samples.length / w;
  for (let x = 0; x < w; x++) {
    let lo = 1, hi = -1;
    const a = Math.floor(x * per), b = Math.max(a + 1, Math.floor((x + 1) * per));
    for (let i = a; i < b && i < samples.length; i++) { const v = samples[i]; if (v < lo) lo = v; if (v > hi) hi = v; }
    const y1 = hh / 2 - Math.min(1, hi) * (hh / 2 - 2), y2 = hh / 2 - Math.max(-1, lo) * (hh / 2 - 2);
    g.fillRect(x, y1, 1, Math.max(1, y2 - y1));
  }
}

/**
 * makeCBench({ lang, color, title, extra }) -> a bench. `extra(el, ww)` may add a panel under the
 * sound view (the SP-1 bench adds its board there).
 */
export function makeCBench({ lang = 'c', color = '#a7b0b8', title = 'what came out', map = null, prepare = null } = {}) {
  return (el, ww, ctx) => {
    const { h, audio, scope } = ww;
    const zoom = h('canvas', { class: 'scope', width: 800, height: 200 });
    const whole = h('canvas', { class: 'scope', width: 800, height: 90, style: { height: '60px', marginTop: '8px' } });
    const info = h('div', { class: 'readout', style: { marginTop: '8px' } }, 'run a program: what it prints goes in the console; sound shows up here');
    let last = null, handle = null;
    const play = h('button', { class: 'btn ghost small', disabled: true, onclick: () => { if (last) { handle && handle.stop(); handle = audio.play(last.samples, last.sr); } } }, '▶ play again');
    el.replaceChildren(h('div', { class: 'panel-title' }, title), zoom, whole, h('div', { class: 'knob-row' }, play), info);
    scope(zoom, new Float32Array(0), { color });
    let step = null;
    return {
      step(s) { step = s; },
      async run(code, s) {
        s = s || step || {};
        const src = prepare ? prepare(code, s) : code;
        const r = await runC(ww, src, { lang, mode: s.mode, seconds: s.seconds || 2, map: map ? (f, l) => map(code, f, l) : null });
        if (r.samples) {
          last = r;
          scope(zoom, r.samples.subarray(0, Math.min(r.samples.length, 1600)), { color });
          overview(whole, r.samples, color);
          play.disabled = false;
          const m = r.sound;
          info.textContent = `${m.seconds.toFixed(2)} s · loudest ${m.peak.toFixed(2)} · rms ${m.rms.toFixed(2)}` + (m.hz > 20 ? ` · pitch ≈ ${Math.round(m.hz)} Hz` : '') +
            (r.stderr && /clipped/.test(r.stderr) ? ' · some samples went past 1 and were clipped' : '');
          if (!audio.muted) { handle && handle.stop(); handle = audio.play(r.samples, r.sr); }
        } else if (r.stage === 'run') {
          info.textContent = r.ok ? 'it ran (no sound this time: what it printed is in the console)' : 'it ran, then stopped with a problem';
        } else info.textContent = 'clang couldn\'t compile it yet: the console says why';
        return r;
      },
      stop() { handle && handle.stop(); audio.stopAll(); },
      destroy() { handle && handle.stop(); },
    };
  };
}
