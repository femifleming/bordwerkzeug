// The stack track's two benches.
//
//   forthBench   my little Forth, running right here: a big stack whose cells slide in and out as
//                each word runs, a step-by-step player, the notes you played, and the words you made.
//   gforthBench  real gforth on your Mac (with the esolang guide's pebble.fs next to it): what it
//                printed, pebble's events drawn as a piano roll, and out.wav played back.
import { runForth, DOCS } from './forth.js';
import { wrap, split, parseGforthError } from './gforth.js';
import { parseWav, drawOverview } from './wav.js';
import { paint } from '../../core/editor.js';

const CELL_H = 40, GAP = 6, SHOW = 6;          // stack cell size, and how many fit in the well
const esc = s => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');

// ================================================================== the in-browser Forth
export function forthBench(el, ww, ctx) {
  const { h, audio, mtof } = ww;
  const depth = h('span', { class: 'stack-depth' }, 'empty');
  const well = h('div', { class: 'stack-well' }, h('div', { class: 'stack-floor' }, 'bottom of the stack'));
  const more = h('div', { class: 'stack-more' });
  const src = h('div', { class: 'stack-src' }, h('span', { class: 'stack-dim' }, 'press run, then step through it word by word'));
  const doc = h('div', { class: 'stack-doc' });
  const inside = h('div', { class: 'stack-inside' });
  const pos = h('span', { class: 'stack-pos' }, '');
  const btn = (label, title, fn) => h('button', { class: 'btn ghost small', title, onclick: fn }, label);
  const ctl = h('div', { class: 'stack-ctl' },
    btn('⏮', 'back to the start', () => { halt(); show(0); }),
    btn('◀', 'one word back', () => { halt(); show(at - 1); }),
    btn('step ▶', 'run one more word', () => { halt(); show(at + 1, true); }),
    btn('▷ replay', 'watch it all again', () => replay()), pos);
  const printed = h('pre', { class: 'stack-printed' });
  const roll = h('div', { class: 'stack-roll' });
  const words = h('div', { class: 'stack-words' });
  el.replaceChildren(h('div', { class: 'stack-bench' },
    h('div', { class: 'panel-title stack-head' }, h('span', {}, 'the stack'), depth),
    h('div', { class: 'stack-wellbox' }, more, well),
    h('div', { class: 'stack-now' }, src, doc, inside),
    ctl,
    h('div', { class: 'panel-title' }, 'printed'), printed,
    h('div', { class: 'panel-title' }, 'notes'), roll,
    h('div', { class: 'panel-title' }, 'your words'), words));

  let res = null, lines = [], at = -1, timer = 0;
  const els = new Map();               // cell id -> its element

  function halt() { clearInterval(timer); timer = 0; }

  function drawStack(cells) {
    const keep = new Set(cells.map(c => c.id));
    for (const [id, e] of els) if (!keep.has(id)) {
      els.delete(id);
      e.classList.add('out');
      setTimeout(() => e.remove(), 320);
    }
    const hidden = Math.max(0, cells.length - SHOW);
    more.textContent = hidden ? `+ ${hidden} more underneath` : '';
    cells.forEach((c, k) => {
      let e = els.get(c.id);
      const y = (k - hidden) * (CELL_H + GAP);
      const fresh = !e;
      if (fresh) {
        e = h('div', { class: 'stack-cell' }, h('b'), h('small'));
        e.style.transform = `translateY(${-(y + 70)}px)`; e.style.opacity = '0';
        well.append(e); els.set(c.id, e);
        void e.offsetWidth;            // let the browser see where it starts, so it slides
      }
      e.firstChild.textContent = c.v;
      e.lastChild.textContent = c.label ? 'address of ' + c.label : '';
      e.classList.toggle('top', k === cells.length - 1);
      e.classList.toggle('under', k < hidden);
      e.style.transform = `translateY(${-y}px)`; e.style.opacity = k < hidden ? '0' : '1';
    });
    depth.textContent = cells.length ? `${cells.length} on it` : 'empty';
  }

  function showSource(t) {
    const line = lines[(t.line || 1) - 1] || '';
    const c0 = (t.col || 1) - 1, c1 = c0 + (t.len || 0);
    let a = Math.max(0, c0 - 28), b = Math.min(line.length, c1 + 28);
    src.innerHTML = `<span class="stack-ln">${t.line || ''}</span>${a ? '…' : ''}${esc(line.slice(a, c0))}<mark class="${t.error ? 'bad' : ''}">${esc(line.slice(c0, c1))}</mark>${esc(line.slice(c1, b))}${b < line.length ? '…' : ''}`;
    const w = (t.word || '').toLowerCase();
    const d = DOCS[w] || (res && res.defs[w] && res.defs[w].kind === 'word' ? ['', 'your word: ' + res.defs[w].src] : null)
      || (/^-?\d+$/.test(w) ? ['( -- n )', 'a number: it goes on top of the stack'] : null)
      || (/^variable |^constant |^create /.test(w) ? ['', 'made a new word'] : null);
    doc.innerHTML = t.error ? `<span class="stack-err">✗ ${esc(t.error)}</span>`
      : d ? `<code>${esc(t.word)}</code> <span class="stack-effect">${esc(d[0])}</span> ${esc(d[1])}` : '';
    inside.textContent = (t.inside || []).length ? 'inside: ' + t.inside.join(' › ') : '';
  }

  function show(i, sound = false) {
    if (!res || !res.trace.length) return;
    i = Math.max(0, Math.min(res.trace.length - 1, i));
    const prev = at;
    at = i;
    const t = res.trace[i];
    drawStack(t.stack);
    showSource(t);
    printed.textContent = res.out.slice(0, t.out) || ' ';
    pos.textContent = `word ${i + 1} of ${res.trace.length}${res.trace.length >= 3000 ? '+' : ''}`;
    drawRoll(t.events);
    if (sound && !audio.muted && prev >= 0 && i > prev) {
      const before = res.trace[prev].events;
      for (const e of res.events.slice(before, t.events)) playEvent(e, audio.now + 0.02);
    }
  }

  function replay() {
    halt();
    if (!res || !res.trace.length) return;
    const n = res.trace.length;
    if (n > 400) { show(n - 1); return; }
    const ms = Math.max(70, Math.min(420, 4500 / n));
    els.forEach(e => e.remove()); els.clear();
    show(0);
    timer = setInterval(() => { if (at >= n - 1) halt(); else show(at + 1); }, ms);
  }

  function playEvent(e, when) {
    if (e.kind === 'note' || e.kind === 'tone') audio.tone(e.freq, e.dur, { when, type: 'triangle', gain: 0.25 });
    else audio.hit(e.kind, { when });
  }

  function drawRoll(upto = Infinity) {
    roll.replaceChildren();
    const ev = res ? res.events : [];
    if (!ev.length) { roll.append(h('div', { class: 'stack-none' }, 'no notes yet: try 60 note')); return; }
    const end = Math.max(res.length, 0.5);
    const notes = ev.filter(e => e.midi !== undefined);
    const lo = Math.min(...notes.map(e => e.midi), 60) - 1, hi = Math.max(...notes.map(e => e.midi), lo + 12) + 1;
    ev.forEach((e, k) => {
      const drum = e.midi === undefined;
      const top = drum ? 88 : 72 - ((e.midi - lo) / (hi - lo)) * 62;
      roll.append(h('div', { class: 'stack-bar' + (drum ? ' drum ' + e.kind : '') + (k < upto ? ' lit' : ''),
        title: drum ? e.kind : 'note ' + Math.round(e.midi),
        style: { left: (e.at / end * 100) + '%', width: Math.max(1.2, e.dur / end * 100) + '%', top: top + '%' } }, drum ? e.kind[0] : ''));
    });
  }

  function drawWords() {
    words.replaceChildren();
    const names = res ? res.words : [];
    if (!names.length) { words.append(h('div', { class: 'stack-none' }, 'none yet: : name ... ; makes one')); return; }
    for (const n of names) {
      const d = res.defs[n];
      if (!d) continue;
      words.append(h('div', { class: 'stack-word' },
        d.kind === 'word' ? h('code', { html: paint(d.src, 'forth') })
          : d.kind === 'variable' ? h('span', {}, h('b', {}, n), ' a variable, holding ', h('b', {}, String(d.value)))
          : d.kind === 'constant' ? h('span', {}, h('b', {}, n), ' a constant: ', h('b', {}, String(d.value)))
          : h('span', {}, h('b', {}, n), ' made with create')));
    }
  }

  drawRoll(); drawWords();

  const self = {
    ownsEditor: false,           // said out loud: the app's layout toggle wants a real false here
    async run(code) {
      halt();
      lines = code.split('\n');
      res = runForth(code);
      els.forEach(e => e.remove()); els.clear(); at = -1;
      drawWords();
      if (res.trace.length) replay(); else { drawStack([]); drawRoll(); src.innerHTML = '<span class="stack-dim">nothing ran</span>'; }
      if (!audio.muted) { const t0 = audio.now + 0.08; for (const e of res.events) playEvent(e, t0 + e.at); }
      const output = res.out + (res.ok && res.stack.length ? `${res.out && !res.out.endsWith('\n') ? '\n' : ''}stack: ${res.stack.join(' ')}` : '');
      return Object.assign({}, res, { output, try: c => res.vm.try(c), again: c => res.vm.run(c, { fresh: true }), code });
    },
    stop() { halt(); audio.stopAll(); },
    destroy() { halt(); },
  };
  autorun(self, ctx);
  return self;
}

// ================================================================== real gforth, and pebble
export function gforthBench(el, ww, ctx) {
  const { h, audio, api } = ww;
  const status = h('span', { class: 'stack-gf-status' }, 'ready');
  const rollC = h('canvas', { class: 'stack-gf-roll', width: 840, height: 300 });
  const wavC = h('canvas', { class: 'stack-gf-wave', width: 840, height: 110 });
  const playBtn = h('button', { class: 'btn small', disabled: true, onclick: () => playWav() }, '▶ play out.wav');
  const wavInfo = h('span', { class: 'stack-dim' }, 'no out.wav yet');
  const fileBox = h('div', { class: 'stack-file' });
  const live = h('div', { class: 'stack-bench' },
    h('div', { class: 'panel-title' }, 'events: pebble\'s .events, drawn'), rollC,
    h('div', { class: 'stack-gf-legend' }, 'one column per tick (a 16th note); a bar line every 16'),
    h('div', { class: 'panel-title', style: { marginTop: '12px' } }, 'out.wav'), wavC,
    h('div', { class: 'stack-ctl' }, playBtn, wavInfo));
  el.replaceChildren(h('div', { class: 'stack-bench' },
    h('div', { class: 'panel-title stack-head' }, h('span', {}, 'gforth, on this Mac'), status),
    live,
    fileBox));

  let wav = null, playing = null, raf = 0, events = [], tickSec = 0.125, started = 0, ticks = 16;
  drawRoll(-1);

  function fit(c) {                    // match the canvas's pixels to its size on screen, so text isn't stretched
    const dpr = globalThis.devicePixelRatio || 1, w = Math.round(c.clientWidth * dpr), hh = Math.round(c.clientHeight * dpr);
    if (w && hh && (c.width !== w || c.height !== hh)) { c.width = w; c.height = hh; }
    return dpr;
  }

  function drawRoll(head) {
    const dpr = fit(rollC);
    const g = rollC.getContext('2d'), W = rollC.width, H = rollC.height;
    g.fillStyle = '#060606'; g.fillRect(0, 0, W, H);
    const n = Math.max(ticks, 16, ...events.map(e => e.tick + 1));
    const cols = Math.ceil(n / 16) * 16;
    const pad = 26 * dpr, cw = (W - pad) / cols;
    const ps = events.map(e => e.note);
    const lo = ps.length ? Math.min(...ps) - 2 : 46, hi = ps.length ? Math.max(...ps) + 2 : 74;
    const rh = Math.min(10 * dpr, (H - 10) / (hi - lo + 1));
    const y = p => H - 5 - (p - lo + 1) * rh;
    for (let c = 0; c <= cols; c++) {
      g.fillStyle = c % 16 === 0 ? 'rgba(255,255,255,.28)' : c % 4 === 0 ? 'rgba(255,255,255,.12)' : 'rgba(255,255,255,.04)';
      g.fillRect(pad + c * cw, 0, 1, H);
    }
    g.fillStyle = '#646464'; g.font = `${11 * dpr}px Plex, monospace`;
    for (let p = lo; p <= hi; p++) if (p % 12 === 0) { g.fillText('C' + (p / 12 - 1), 0, y(p) + rh - 2); g.fillStyle = 'rgba(255,255,255,.05)'; g.fillRect(pad, y(p), W, rh); g.fillStyle = '#646464'; }
    if (!events.length) { g.fillStyle = '#646464'; g.fillText('no events yet: play .events prints them', pad + 12, H / 2); return; }
    for (const e of events) {
      const lit = head >= e.tick && head < e.tick + 2;
      g.fillStyle = lit ? '#f2c46a' : `hsl(${140 + (e.note % 12) * 9}, 45%, ${58 + (e.note % 3) * 6}%)`;
      g.fillRect(pad + e.tick * cw + 1, y(e.note) + 1, Math.max(3, cw - 2), Math.max(3, rh - 2));
    }
    if (head >= 0) { g.fillStyle = '#f2c46a'; g.fillRect(pad + head * cw, 0, 2, H); }
  }

  function animate() {
    const sec = audio.now - started;
    const head = sec / tickSec;
    drawRoll(head);
    if (wav) drawOverview(wavC, wav.samples, { at: Math.min(1, sec / (wav.frames / wav.rate)) });
    if (wav && sec < wav.frames / wav.rate) raf = requestAnimationFrame(animate);
    else { drawRoll(-1); wav && drawOverview(wavC, wav.samples); }
  }

  function playWav() {
    if (!wav || audio.muted) return;
    stopSound();
    playing = audio.play(wav.samples, wav.rate);
    started = audio.now;
    raf = requestAnimationFrame(animate);
  }
  function stopSound() { cancelAnimationFrame(raf); if (playing) playing.stop(); playing = null; }

  async function showFile(name) {
    if (!name) { fileBox.replaceChildren(); return; }
    let text = '';
    try { text = await (await fetch('examples/' + name)).text(); } catch (e) { text = '(couldn\'t open ' + name + ')'; }
    fileBox.replaceChildren(h('div', { class: 'panel-title', style: { marginTop: '14px' } }, name + ' (the guide\'s file, read-only)'),
      h('pre', { class: 'stack-filetext', html: paint(text, 'forth') }));
  }

  const self = {
    ownsEditor: false,           // said out loud: the app's layout toggle wants a real false here
    step(s) { showFile(s && s.file); live.style.display = s && s.file && s.code === undefined ? 'none' : ''; setTimeout(() => drawRoll(-1), 0); },
    async run(code) {
      stopSound();
      status.textContent = 'running gforth…';
      const bpm = +((code.match(/(\d+)\s+bpm\s+!/) || [])[1] || 120);
      ticks = +((code.match(/(\d+)\s+ticks\s+!/) || [])[1] || 32);
      tickSec = 15 / bpm;
      const r = await api('forth.run', { code: wrap(code), seconds: 10 });
      const { text, events: ev } = split(r.stdout || '');
      events = ev;
      wav = r.wav ? parseWav(r.wav) : null;
      if (wav && !wav.ok) wav = null;
      playBtn.disabled = !wav;
      wavInfo.textContent = wav ? `${(wav.frames / wav.rate).toFixed(1)} s, ${wav.rate} samples a second` : 'no out.wav (s" out.wav" render writes one)';
      drawRoll(-1);
      fit(wavC);
      if (wav) drawOverview(wavC, wav.samples); else wavC.getContext('2d').clearRect(0, 0, wavC.width, wavC.height);
      let error, line;
      if (r.timedOut) error = 'gforth was still going after 10 seconds, so I stopped it: a loop that never ends, or `live` (which plays forever)?';
      else if (!r.ok) {
        const e = parseGforthError(r.stderr || r.errors || '', code);
        error = e ? e.error : (r.error || r.errors || 'gforth stopped with an error');
        line = e && e.line;
      }
      status.textContent = error ? 'stopped with an error' : 'done';
      if (wav && !error) playWav();
      const output = text.replace(/^redefined \S+\s*/gm, '').replace(/\s+$/, '');
      return { ok: !error, error, line, output, stdout: r.stdout || '', text, stderr: r.stderr || '', events, wav: r.wav, wavInfo: wav && { frames: wav.frames, rate: wav.rate }, code };
    },
    stop() { stopSound(); },
    destroy() { stopSound(); },
  };
  autorun(self, ctx);
  return self;
}

/** for screenshots: #/learn/<track>/<lesson>?autorun runs the editor's code as soon as the bench is up */
function autorun(bench, ctx) {
  if (typeof location === 'undefined' || !/[?&]autorun/.test(location.hash) || !ctx || !('code' in ctx)) return;
  setTimeout(() => bench.run(ctx.code, {}), 400);
}
