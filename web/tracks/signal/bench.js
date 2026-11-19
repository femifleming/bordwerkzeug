// The signal bench: runs your JavaScript with a few sound words ready to use, and shows what
// came out: what you printed, the notes you played, and the shape of any sound you computed.
//
// In your code you can use:
//   print(x, ...)            show something in the console
//   tone(freq, seconds, at)  play a note (Hz) for some seconds, starting `at` seconds from now
//   note(midi, seconds, at)  the same with a MIDI note number (60 = middle C)
//   sound(fn, seconds)       compute a sound sample by sample: fn(n) gives back -1..1 for sample n
//   drum('kick'|'snare'|'hat', at)
//   mtof(midi)               MIDI note -> Hz        SR = 48000 (samples every second)
export function signalBench(el, ww, ctx) {
  const { h, audio, scope, mtof } = ww;
  const canvas = h('canvas', { class: 'scope', width: 800, height: 220 });
  const roll = h('div', { class: 'sig-roll' });
  el.replaceChildren(h('div', { class: 'panel-title' }, 'what came out'), canvas, h('div', { class: 'panel-title', style: { marginTop: '14px' } }, 'notes'), roll);
  let raf = 0, live = false;
  function animate() { if (live) { scope(canvas); raf = requestAnimationFrame(animate); } }

  function drawRoll(tones) {
    roll.replaceChildren();
    if (!tones.length) { roll.append(h('div', { class: 'note-empty' }, 'no notes yet')); return; }
    const end = Math.max(...tones.map(t => t.at + t.dur), 0.5);
    const lo = Math.min(...tones.map(t => t.freq)), hi = Math.max(...tones.map(t => t.freq));
    for (const t of tones) {
      const y = hi === lo ? 50 : 90 - (Math.log2(t.freq / lo) / Math.log2(hi / lo)) * 80;
      roll.append(h('div', { class: 'note-bar', title: Math.round(t.freq) + ' Hz', style: {
        left: (t.at / end * 100) + '%', width: Math.max(1.5, t.dur / end * 100) + '%', top: y + '%' } }));
    }
  }

  return {
    async run(code) {
      const prints = [], tones = [];
      let samples = null;
      const api = {
        print: (...a) => prints.push(a.map(x => typeof x === 'object' ? JSON.stringify(x) : String(x)).join(' ')),
        tone: (freq, seconds = 0.3, at = 0) => { freq = +freq; tones.push({ freq, dur: +seconds, at: +at }); audio.tone(freq, +seconds, { when: audio.muted ? 0 : audio.now + 0.05 + +at }); },
        note: (m, seconds = 0.3, at = 0) => api.tone(mtof(+m), seconds, at),
        drum: (kind = 'kick', at = 0) => { tones.push({ freq: kind === 'kick' ? 50 : kind === 'hat' ? 8000 : 1500, dur: 0.05, at: +at, drum: kind }); audio.hit(kind, { when: audio.muted ? 0 : audio.now + 0.05 + +at }); },
        sound: (fn, seconds = 1) => {
          const n = Math.min(48000 * 10, Math.round(48000 * seconds));
          samples = new Float32Array(n);
          for (let i = 0; i < n; i++) samples[i] = +fn(i) || 0;
          audio.play(samples, 48000);
          scope(canvas, samples.subarray(0, Math.min(n, 960)));
          return samples;
        },
        mtof, SR: 48000, Math,
      };
      try {
        const f = new Function(...Object.keys(api), '"use strict";\n' + code);
        f(...Object.values(api));
      } catch (e) {
        const line = e.line ? e.line - 3 : (String(e.stack).match(/<anonymous>:(\d+)/) || [])[1] - 3;
        return { ok: false, error: friendly(e), line: line > 0 ? line : undefined, prints, tones, output: prints.join('\n') };
      }
      drawRoll(tones);
      if (!samples && tones.length && !audio.muted) { live = true; cancelAnimationFrame(raf); animate(); setTimeout(() => { live = false; }, (Math.max(...tones.map(t => t.at + t.dur)) + 0.5) * 1000); }
      return { ok: true, prints, tones, samples, output: prints.join('\n') };
    },
    stop() { live = false; cancelAnimationFrame(raf); audio.stopAll(); },
    destroy() { live = false; cancelAnimationFrame(raf); },
  };
}

/** JavaScript's error messages, said more kindly */
export function friendly(e) {
  const m = String(e && e.message || e);
  if (/Can't find variable: (\w+)|(\w+) is not defined/.test(m)) {
    const v = m.match(/variable: (\w+)/)?.[1] || m.match(/(\w+) is not defined/)?.[1];
    return `I don't know "${v}". Is it spelled the same everywhere (capitals count)? Did you make it with let first?`;
  }
  if (/Unexpected end of script|Unexpected end of input/.test(m)) return 'The code stops in the middle: is a ( { or " missing its partner?';
  if (/Unexpected token|Unexpected identifier|SyntaxError/.test(m)) return 'Something is written in a way JavaScript can\'t read: ' + m;
  if (/is not a function/.test(m)) return m + ': check the spelling, and that you used ( ) only after a function\'s name';
  return m;
}
