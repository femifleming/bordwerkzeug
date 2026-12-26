// The signal bench: runs your JavaScript with a few sound words ready to use, and shows what
// came out: what you printed, the notes you played, the shape of any sound you computed, and
// (when your code builds one) a little page of buttons you can click.
//
// In your code you can use:
//   print(x, ...)                  show something in the console
//   tone(freq, seconds, at, loud)  play a note (Hz) for some seconds, starting `at` seconds from now;
//                                  loud is 0..1 (1 if you leave it out)
//   note(midi, seconds, at, loud)  the same with a MIDI note number (60 = middle C)
//   drum('kick'|'snare'|'hat', at, loud)
//   sound(fn, seconds)             compute a sound sample by sample: fn(n) gives back -1..1 for sample n
//   bytebeat(fn, seconds)          a bytebeat: fn(t) gives a whole number, t counts 8000 times a second
//   every(seconds, fn)             call fn(i) again and again (i = 0, 1, 2...); gives back a loop with .stop()
//   page                           an empty <div> on the right: put elements you make into it
//   onKey(fn)                      call fn(key) when a key on the computer's keyboard is pressed
//   mtof(midi)                     MIDI note -> Hz        SR = 48000 (samples every second)
//
// What run() gives the checks: { ok, prints, tones, samples, info (analyse(samples)), buttons,
//   loops, tick(k), click(i), press(key) }. tick/click/press replay your loop, a button or a key
//   silently and give back the tones that would have played (so checks work with the sound off).
import { analyse, beat, due, guard, render } from './dsp.js';
import { blame } from './modules.js';

export function signalBench(el, ww, ctx) {
  const { h, audio, scope, mtof } = ww;
  const canvas = h('canvas', { class: 'scope', width: 800, height: 220 });
  const roll = h('div', { class: 'sig-roll' });
  const page = h('div', { class: 'sig-page' });
  const pageBox = h('div', { class: 'sig-pagebox', style: { display: 'none' } }, h('div', { class: 'panel-title' }, 'your page'), page);
  el.replaceChildren(pageBox, h('div', { class: 'panel-title' }, 'what came out'), canvas,
    h('div', { class: 'panel-title', style: { marginTop: '14px' } }, 'notes'), roll);

  let raf = 0, live = false, liveUntil = 0;
  let loops = [], keyFns = [];
  let rec = null;          // when an array: tones are written down here
  let dry = false;         // true: write tones down but make no sound (for the checks)
  let clock = null;        // the audio time that `at = 0` means (null: right now)
  let base = 0;            // added to `at` when writing a tone down (a loop's tick time)
  let prints = null;       // while running: the console lines

  function animate() { if (live && audio.now < liveUntil) { scope(canvas); raf = requestAnimationFrame(animate); } else live = false; }
  function wake(seconds) {
    if (audio.muted || dry) return;
    liveUntil = Math.max(liveUntil, audio.now + seconds + 0.5);
    if (!live) { live = true; cancelAnimationFrame(raf); animate(); }
  }
  const when = at => (clock != null ? clock : audio.now + 0.03) + at;
  const say = line => prints ? prints.push(line) : ctx.print && ctx.print(line + '\n');

  function drawRoll(tones) {
    roll.replaceChildren();
    if (!tones.length) { roll.append(h('div', { class: 'note-empty' }, 'no notes yet')); return; }
    const end = Math.max(...tones.map(t => t.at + t.dur), 0.5);
    const lo = Math.min(...tones.map(t => t.freq)), hi = Math.max(...tones.map(t => t.freq));
    for (const t of tones) {
      const y = hi === lo ? 50 : 90 - (Math.log2(t.freq / lo) / Math.log2(hi / lo)) * 80;
      roll.append(h('div', { class: 'note-bar' + (t.drum ? ' sig-drum' : ''), title: t.drum || Math.round(t.freq) + ' Hz', style: {
        left: (t.at / end * 100) + '%', width: Math.max(1.5, t.dur / end * 100) + '%', top: y + '%', opacity: 0.35 + 0.65 * t.loud } }));
    }
  }

  const level = x => { x = +x; return x === x ? Math.max(0, Math.min(1, x)) : 1; };
  const api = {
    print: (...a) => say(a.map(x => typeof x === 'object' && x !== null && !(x instanceof Node) ? JSON.stringify(x) : String(x)).join(' ')),
    tone(freq, seconds = 0.3, at = 0, loud = 1) {
      freq = +freq; seconds = +seconds; at = +at || 0; loud = level(loud);
      if (rec) rec.push({ freq, dur: seconds, at: base + at, loud });
      if (!dry && !audio.muted) { audio.tone(freq, seconds, { when: when(at), gain: 0.3 * loud }); wake(at + seconds); }
    },
    note: (m, seconds = 0.3, at = 0, loud = 1) => api.tone(mtof(+m), seconds, at, loud),
    drum(kind = 'kick', at = 0, loud = 1) {
      at = +at || 0; loud = level(loud);
      if (rec) rec.push({ freq: kind === 'kick' ? 50 : kind === 'hat' ? 8000 : 1500, dur: 0.05, at: base + at, drum: kind, loud });
      if (!dry && !audio.muted) { audio.hit(kind, { when: when(at), gain: 0.5 * loud }); wake(at + 0.3); }
    },
    sound(fn, seconds = 1) {
      if (typeof fn !== 'function') throw new Error('sound( ) wants a function first, like sound(n => Math.sin(n * 0.05))');
      const s = render(fn, seconds);
      last = s;
      if (!dry) { audio.play(s, 48000); scope(canvas, s.subarray(0, Math.min(s.length, 960))); }
      return s;
    },
    bytebeat(fn, seconds = 8) {
      if (typeof fn !== 'function') throw new Error('bytebeat( ) wants a function of t, like bytebeat(t => t * (t >> 5 | t >> 8))');
      return api.sound(n => beat(fn, n), seconds);
    },
    every(seconds, fn) {
      if (typeof fn !== 'function') throw new Error('every( ) wants a number of seconds, then a function, like every(0.25, i => note(60 + i))');
      seconds = Math.max(0.03, +seconds || 0.25);
      const loop = { seconds, fn, next: 0, timer: 0, start: 0,
        stop() { clearInterval(loop.timer); loop.timer = 0; loop.stopped = true; } };
      loops.push(loop);
      if (!dry && !audio.muted) {
        loop.start = when(0);
        const pump = () => {
          for (const i of due(loop.next, loop.start, loop.seconds, audio.now + 0.12)) {
            loop.next = i + 1;
            const was = [clock, rec]; clock = loop.start + i * loop.seconds; rec = null;
            try { fn(i); } catch (e) { loop.stop(); say('✗ in your every( ) loop: ' + friendly(e)); }
            [clock, rec] = was;
            if (loop.stopped) break;
          }
        };
        loop.timer = setInterval(pump, 25);
        pump();
      }
      return loop;
    },
    onKey(fn) { if (typeof fn !== 'function') throw new Error('onKey( ) wants a function, like onKey(k => print(k))'); keyFns.push(fn); },
    page, mtof, SR: 48000, Math,
  };
  let last = null;

  function onKeyDown(e) {
    if (!keyFns.length || e.metaKey || e.ctrlKey || e.altKey || e.repeat) return;
    if (e.target && e.target.closest && e.target.closest('textarea, input, select, [contenteditable]')) return;
    for (const f of keyFns) { try { f(e.key); } catch (err) { say('✗ in onKey: ' + friendly(err)); } }
  }
  addEventListener('keydown', onKeyDown);

  /** run something silently and give back the tones it would have played */
  function replay(f) {
    const was = [rec, dry, base, clock, prints];
    rec = []; dry = true; prints = [];
    try { f(); } catch (e) { rec.error = friendly(e); }
    const out = rec;
    [rec, dry, base, clock, prints] = was;
    return out;
  }

  function stopLoops() { loops.forEach(l => l.stop()); }

  return {
    async run(code) {
      stopLoops(); loops = []; keyFns = []; last = null;
      page.replaceChildren(); page.removeAttribute('style'); page.className = 'sig-page';
      const tones = [];
      prints = []; rec = tones; base = 0; dry = false;
      clock = audio.muted ? 0 : audio.now + 0.05;
      const done = extra => {
        const out = { prints, tones, samples: last, info: analyse(last), output: prints.join('\n'), code,
          buttons: page.querySelectorAll('button').length, loops: loops.length, page,
          tick: (k = 4) => replay(() => { for (let i = 0; i < k; i++) for (const l of loops) { base = i * l.seconds; l.fn(i); } }),
          click: i => replay(() => { const b = page.querySelectorAll('button')[i]; if (b) b.click(); }),
          press: key => replay(() => keyFns.forEach(f => f(key))),
          ...extra };
        prints = null; rec = null; clock = null;
        pageBox.style.display = page.childNodes.length ? '' : 'none';
        drawRoll(loops.length && !extra.error ? tones.concat(out.tick(16)) : tones);   // a loop's first 16 ticks, for the picture
        return out;
      };
      try {
        let f;                                               // in a block, so your code may reuse a name of ours (let note = 60)
        try { f = new Function(...Object.keys(api), '"use strict"; let __ww = 0; {\n' + guard(code) + '\n}'); } catch (e) { throw blame(e, code); }
        f(...Object.values(api));
      } catch (e) {
        stopLoops();
        const line = e.at ? e.at : e.kind ? 0 : e.line ? e.line - 3 : (String(e.stack).match(/<anonymous>:(\d+)/) || [])[1] - 3;
        return done({ ok: false, error: friendly(e), line: line > 0 ? line : undefined });
      }
      return done({ ok: true });
    },
    stop() { stopLoops(); live = false; cancelAnimationFrame(raf); audio.stopAll(); },
    destroy() { stopLoops(); live = false; cancelAnimationFrame(raf); removeEventListener('keydown', onKeyDown); },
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
  if (/Assignment to constant variable|readonly property/.test(m)) return 'This can\'t get a new value: it was made with const, it came in through an import, or it is frozen. (' + m + ')';
  if (/is not a function/.test(m)) return m + ': check the spelling, and that you used ( ) only after a function\'s name';
  if (/undefined is not an object|Cannot read propert/.test(m)) return m + ': something here is empty (undefined). A list index past the end? A name that was never given a value?';
  return m;
}
