// The deep chapter's two benches.
//
//   deepBench   real gforth again, but looking closer: what it printed, what was left on the stack,
//               a row of memory cells (when the step watches some), the numbers the check measured
//               with its own probe, and, when the program wrote out.wav, the sound drawn and measured.
//   coreBench   a Forth core you write in JavaScript (corevm.js): the memory as a column of cells,
//               the two stacks, and a stepper that walks the thread one next() at a time.
import { runDeep } from './deep.js';
import { runStep } from './corevm.js';
import { parseWav, drawOverview } from './wav.js';
import { peak, freqOf } from './measure.js';

const esc = s => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');

// ================================================================== gforth, looked at closely
export function deepBench(el, ww, ctx) {
  const { h, audio, api } = ww;
  const status = h('span', { class: 'stack-gf-status' }, 'ready');
  const printed = h('pre', { class: 'stack-printed stack-dp-printed' });
  const left = h('div', { class: 'stack-dp-left' });
  const memTitle = h('div', { class: 'panel-title' }, 'memory');
  const memBox = h('div', { class: 'stack-dp-mem' });
  const memPanel = h('div', { class: 'stack-dp-panel' }, memTitle, memBox);
  const probeBox = h('div', { class: 'stack-dp-probe' });
  const probePanel = h('div', { class: 'stack-dp-panel' }, h('div', { class: 'panel-title' }, 'the check runs your words too'), probeBox);
  const wavC = h('canvas', { class: 'stack-gf-wave', width: 840, height: 110 });
  const zoomC = h('canvas', { class: 'stack-dp-zoom', width: 840, height: 150 });
  const playBtn = h('button', { class: 'btn small', onclick: () => playWav() }, '▶ play out.wav');
  const facts = h('span', { class: 'stack-dim' });
  const wavPanel = h('div', { class: 'stack-dp-panel' },
    h('div', { class: 'panel-title' }, 'out.wav, whole'), wavC,
    h('div', { class: 'panel-title', style: { marginTop: '8px' } }, 'its first 20 milliseconds'), zoomC,
    h('div', { class: 'stack-ctl' }, playBtn, facts));
  el.replaceChildren(h('div', { class: 'stack-bench' },
    h('div', { class: 'panel-title stack-head' }, h('span', {}, 'gforth, on this Mac'), status),
    h('div', { class: 'panel-title' }, 'printed'), printed, left, memPanel, probePanel, wavPanel));

  let wav = null, playing = null, cur = {};

  function fit(c) {
    const dpr = globalThis.devicePixelRatio || 1, w = Math.round(c.clientWidth * dpr), hh = Math.round(c.clientHeight * dpr);
    if (w && hh && (c.width !== w || c.height !== hh)) { c.width = w; c.height = hh; }
    return dpr;
  }

  function drawZoom() {
    fit(zoomC);
    const g = zoomC.getContext('2d'), W = zoomC.width, H = zoomC.height;
    g.clearRect(0, 0, W, H);
    g.strokeStyle = 'rgba(255,255,255,0.1)'; g.beginPath(); g.moveTo(0, H / 2); g.lineTo(W, H / 2); g.stroke();
    if (!wav) return;
    const n = Math.min(wav.frames, Math.round(wav.rate * 0.02));
    g.strokeStyle = '#8fc7a0'; g.lineWidth = Math.max(1, (globalThis.devicePixelRatio || 1)); g.beginPath();
    for (let i = 0; i < n; i++) { const x = i / (n - 1) * W, y = H / 2 - wav.samples[i] * (H / 2 - 4); if (i) g.lineTo(x, y); else g.moveTo(x, y); }
    g.stroke();
  }

  function playWav() {
    if (!wav || audio.muted) return;
    stopSound();
    playing = audio.play(wav.samples, wav.rate);
  }
  function stopSound() { if (playing) playing.stop(); playing = null; }

  function drawMem(mem) {
    memBox.replaceChildren();
    if (!mem) return;
    memTitle.textContent = 'memory: ' + mem.title + (mem.bytes ? '  (one box is one byte)' : '  (one box is one cell, 8 bytes)');
    if (!mem.values) { memBox.append(h('div', { class: 'stack-none' }, 'nothing to show yet: the word this step watches isn\'t there')); return; }
    mem.values.forEach((v, i) => memBox.append(h('div', { class: 'stack-dp-cell' + (mem.bytes ? ' byte' : '') },
      h('small', {}, '+' + (mem.bytes ? i : i * 8)), h('b', {}, Math.abs(v) > 1e9 ? 'an address' : String(v)))));
  }

  function drawProbe(p) {
    probeBox.replaceChildren();
    if (!p) return;
    probeBox.append(h('pre', { class: 'stack-dp-code' }, p.code));
    probeBox.append(h('div', { class: 'stack-dp-said' + (p.ok ? '' : ' bad') },
      p.ok ? 'and they printed:  ' + (p.words.join(' ') || '(nothing)') : p.error ? 'but that stopped: ' + p.error : 'not run yet: the program has to run first'));
  }

  function layout(step) {
    cur = step || {};
    memPanel.style.display = cur.watch ? '' : 'none';
    probePanel.style.display = cur.probe ? '' : 'none';
    wavPanel.style.display = wav ? '' : 'none';
  }
  layout({});
  printed.innerHTML = '<span class="stack-dim">press run: what gforth prints lands here</span>';

  const self = {
    ownsEditor: false,
    step(s) {
      wav = null; stopSound(); layout(s);
      left.textContent = '';
      printed.innerHTML = '<span class="stack-dim">press run: what gforth prints lands here</span>';
      if (s && s.watch) drawMem({ title: typeof s.watch === 'string' ? s.watch : (s.watch.title || s.watch.code), bytes: !!s.watch.bytes, values: null });
      if (s && s.probe) drawProbe({ code: s.probe, ok: false });
    },
    async run(code, step) {
      stopSound();
      if (step) cur = step;
      status.textContent = 'running gforth…';
      const r = await runDeep(api, code, cur);
      wav = r.wav ? parseWav(r.wav) : null;
      if (wav && !wav.ok) wav = null;
      layout(cur);
      printed.textContent = r.text || ' ';
      if (!r.text) printed.innerHTML = `<span class="stack-dim">${r.ok ? 'it ran, and printed nothing' : 'nothing printed before it stopped'}</span>`;
      left.textContent = r.ok && r.left ? 'left on the stack: ' + r.left : '';
      drawMem(r.mem); drawProbe(r.probe);
      if (wav) {
        fit(wavC); drawOverview(wavC, wav.samples); drawZoom();
        const f = freqOf(wav.samples, wav.rate, 0, Math.min(wav.frames, wav.rate * 0.2));
        facts.textContent = `${(wav.frames / wav.rate).toFixed(2)} s, ${wav.rate} samples a second · peak ${peak(wav.samples).toFixed(2)}` + (f ? ` · starts at about ${f.toFixed(1)} Hz` : '');
        r.sound = { rate: wav.rate, frames: wav.frames, samples: wav.samples };
      }
      status.textContent = r.error ? 'stopped with an error' : 'done';
      if (wav && !r.error) playWav();
      return r;
    },
    stop() { stopSound(); },
    destroy() { stopSound(); },
  };
  autorun(self, ctx);
  return self;
}

// ================================================================== a Forth core in JavaScript
export function coreBench(el, ww, ctx) {
  const { h } = ww;
  const status = h('span', { class: 'stack-gf-status' }, 'ready');
  const srcBox = h('pre', { class: 'stack-dp-code stack-cr-src' });
  const memBox = h('div', { class: 'stack-cr-mem' });
  const prims = h('div', { class: 'stack-dim stack-cr-prims' });
  const sBox = h('div', { class: 'stack-cr-stack' }), rBox = h('div', { class: 'stack-cr-stack' });
  const printed = h('pre', { class: 'stack-printed' });
  const pos = h('span', { class: 'stack-pos' });
  const tests = h('div', { class: 'stack-cr-tests' });
  const btn = (label, title, fn) => h('button', { class: 'btn ghost small', title, onclick: fn }, label);
  const ctl = h('div', { class: 'stack-ctl' },
    btn('⏮', 'back to the start', () => { halt(); show(0); }),
    btn('◀', 'one next() back', () => { halt(); show(at - 1); }),
    btn('step ▶', 'one more next()', () => { halt(); show(at + 1); }),
    btn('▷ replay', 'watch it all again', () => replay()), pos);
  el.replaceChildren(h('div', { class: 'stack-bench' },
    h('div', { class: 'panel-title stack-head' }, h('span', {}, 'a Forth core, in JavaScript'), status),
    h('div', { class: 'panel-title' }, 'the Forth it is given'), srcBox,
    h('div', { class: 'panel-title' }, 'memory (m.mem): the cell that just ran is lit, ▸ is where ip points now'), memBox, prims,
    h('div', { class: 'stack-cr-stacks' },
      h('div', {}, h('div', { class: 'panel-title' }, 'stack (m.s)'), sBox),
      h('div', {}, h('div', { class: 'panel-title' }, 'return stack (m.r)'), rBox)),
    ctl,
    h('div', { class: 'panel-title' }, 'printed'), printed,
    h('div', { class: 'panel-title' }, 'tests'), tests));

  let res = null, at = -1, timer = 0, cur = {}, cells = new Map();
  function halt() { clearInterval(timer); timer = 0; }

  function drawMemory() {
    memBox.replaceChildren(); cells = new Map();
    if (!res || !res.rows.length) { memBox.append(h('div', { class: 'stack-none' }, 'press run: the words get laid out here, one cell each')); return; }
    for (const row of res.rows) {
      const e = h('div', { class: 'stack-cr-cell' + (row.label ? ' head' : '') },
        h('i', {}, '▸'), h('small', {}, String(row.a)), h('em', {}, row.label), h('b', {}, row.text));
      cells.set(row.a, e); memBox.append(e);
    }
    prims.textContent = res.prims ? `cells 0 to ${res.rows[0].a - 1} hold the built-in words, one cell each: ${res.prims.join(' ')} ${res.engineWords.join(' ')} and the compiler's ( : ; if else then begin until again while repeat )` : '';
  }

  const pile = (box, list, empty) => { box.replaceChildren(...(list.length ? list.map((v, k) => h('span', { class: k === list.length - 1 ? 'top' : '' }, String(v))) : [h('span', { class: 'none' }, empty)])); };

  function show(i) {
    if (!res) return;
    const n = res.trace.length;
    if (!n) { pile(sBox, res.stack, 'empty'); pile(rBox, res.rstack, 'empty'); printed.textContent = res.out || ' '; pos.textContent = ''; return; }
    i = Math.max(0, Math.min(n - 1, i)); at = i;
    const t = res.trace[i];
    for (const [a, e] of cells) { e.classList.toggle('ran', a === t.at); e.classList.toggle('ip', a === t.ip); e.classList.toggle('later', a >= t.here); }
    const lit = cells.get(t.at);
    if (lit && lit.scrollIntoView && memBox.scrollHeight > memBox.clientHeight) lit.scrollIntoView({ block: 'nearest' });
    pile(sBox, t.s, 'empty'); pile(rBox, t.r, 'empty');
    printed.textContent = res.out.slice(0, t.out) || ' ';
    pos.textContent = `next() ${i + 1} of ${n}${n >= 700 ? '+' : ''}`;
  }

  function replay() {
    halt();
    if (!res || !res.trace.length) return;
    const n = res.trace.length;
    if (n > 300) { show(n - 1); return; }
    show(0);
    timer = setInterval(() => { if (at >= n - 1) halt(); else show(at + 1); }, Math.max(90, Math.min(420, 6000 / n)));
  }

  function drawTests() {
    tests.replaceChildren();
    const list = res ? res.tests : (cur.core && cur.core.tests || []).map(([src, want]) => ({ src, want, pending: true }));
    if (!list.length) { tests.append(h('div', { class: 'stack-none' }, 'none for this step')); return; }
    for (const t of list) tests.append(h('div', { class: 'stack-cr-test' + (t.pending ? '' : t.ok ? ' ok' : ' bad') },
      h('span', {}, t.pending ? '·' : t.ok ? '✓' : '✗'), h('code', {}, t.src),
      h('small', {}, t.pending ? 'should print ' + t.want : t.ok ? 'printed ' + t.out : t.error ? t.error : `printed ${t.out || 'nothing'}, should print ${t.want}`)));
  }

  const self = {
    ownsEditor: false,
    step(s) {
      halt(); cur = s || {}; res = null; at = -1;
      srcBox.textContent = (cur.core && cur.core.src) || '';
      drawMemory(); drawTests(); pile(sBox, [], 'empty'); pile(rBox, [], 'empty'); printed.textContent = ' '; pos.textContent = '';
      status.textContent = 'ready';
    },
    async run(code, step) {
      halt();
      if (step) cur = step;
      const core = cur.core || { src: '7 dup * .', mode: 'thread' };
      srcBox.textContent = core.src || '';
      res = runStep(code, core);
      drawMemory(); drawTests();
      if (res.trace.length) { if (ww.audio && ww.audio.muted) show(res.trace.length - 1); else replay(); } else show(0);
      const yours = res.mine || [];
      status.textContent = res.error ? 'stopped' : yours.length ? 'yours: ' + yours.join(' ') : 'all the bench\'s own so far';
      const good = res.tests.filter(t => t.ok).length;
      const output = (res.out ? 'printed: ' + res.out.trim() + '\n' : '') + (res.tests.length ? `${good} of ${res.tests.length} tests pass` : '');
      return Object.assign({}, res, { output, code });
    },
    stop() { halt(); },
    destroy() { halt(); },
  };
  autorun(self, ctx);
  return self;
}

/** for screenshots: #/learn/<track>/<lesson>?autorun runs the editor's code as soon as the bench is up */
function autorun(bench, ctx) {
  if (typeof location === 'undefined' || !/[?&]autorun/.test(location.hash) || !ctx || !('code' in ctx)) return;
  setTimeout(() => bench.run(ctx.code, {}), 400);
}
