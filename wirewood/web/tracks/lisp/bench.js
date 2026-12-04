// The lisp benches.
//
// lispBench: a workshop for a sound Lisp. Your code defines pieces (tokenize, parse, evaluate,
// build, compile, run, assemble, vm, DIALECT...); the bench tries them on an example patch and
// shows what each piece made: the tokens, the tree (drawn as nested bowls, the way Fish draws
// it), the value of every list, the sound (with a little scope on every list), the flat program,
// the bytes, and the checks. With `lisp: true` the editor holds Lisp itself, which the
// finished kit reads and runs.
//
// A step's `lab` says what to show and check:
//   { kit: ['tokenize'],              pieces from earlier lessons handed to you (yours win)
//     need: ['parse'],                what your code must define
//     lisp: true,                     the editor holds Lisp (the kit evaluates it; sound words build a patch)
//     demo: '(sine 220)' | f => text, the example (not used in lisp mode)
//     tokens: (f, d) => [...],        draw a token strip
//     tree: (f, d) => tree,           draw the tree
//     values: (f, list) => value,     write each list's value on it
//     value: (f, d) => anything,      one value to show
//     machine: (f, tree) => machine,  make the sound (and, with scopes: true, a scope on every list)
//     program: (f, tree) => [...],    draw the flat program   trace: true draws the stack for one sample
//     bytes: (f, program) => [...],   draw the bytes
//     sound: (f, made) => samples,    make the sound some other way (made = { tree, program, bytes })
//     shlisp: [[fish...]],            the bytes Shlisp would send for these soups
//     controls: true,                 four knobs, and a live button
//     card: true,                     draw f.DIALECT's reference card and its patches
//     seconds: 1, cases: [{ label, run: f => value, want | throws | test }] }
//
// cBench: your C virtual machine, compiled by clang on the Mac, running the bytes of a patch;
// it draws your C's sound over the JavaScript one and says how alike they are.
import * as K from './minnow.js';
import { analyse } from '../signal/dsp.js';

const GAIN = 0.4;

export function lispBench(el, ww, ctx) {
  const { h, audio } = ww;
  const root = h('div', { class: 'lisp-bench' });
  el.replaceChildren(root);
  const counter = { n: 0, limit: 5e6 };
  const reset = () => { counter.n = 0; };
  let liveTimer = 0, lastSamples = null, handle = null, liveMake = null, liveCanvas = null, onLiveError = null;

  const sec = (title, ...kids) => h('div', { class: 'lisp-sec' }, h('div', { class: 'panel-title' }, title), ...kids);
  const oops = text => h('div', { class: 'lisp-oops' }, text);
  const safe = (f, ...a) => { try { reset(); return { v: f(...a) }; } catch (e) { return { e: K.friendly(e), line: K.lineOf(e) }; } };

  // ---------------------------------------------------------------- sound out
  function stopLive() { clearInterval(liveTimer); liveTimer = 0; root.querySelectorAll('.lisp-live').forEach(b => { b.classList.remove('on'); b.textContent = '▶ live'; }); }
  function stopAll() { stopLive(); handle && handle.stop(); handle = null; audio.stopAll(); }
  function hear(samples) {
    stopAll();
    if (audio.muted || !samples || !samples.length) return;
    let peak = 0;
    for (let i = 0; i < samples.length; i++) peak = Math.max(peak, Math.abs(samples[i]));
    const g = peak > 1 ? 1 / peak : 1;
    handle = audio.play(samples.map(x => x * g * GAIN), K.SR);
  }
  function goLive(button) {
    if (liveTimer) { stopLive(); return; }
    stopAll();
    if (audio.muted || !liveMake) return;
    let m;
    try { reset(); m = liveMake(); } catch (e) { onLiveError && onLiveError(K.friendly(e)); return; }
    const c = audio.ctx, N = 2048;
    let t = c.currentTime + 0.08;
    button.classList.add('on'); button.textContent = '■ live';
    liveTimer = setInterval(() => {
      try {
        while (t < c.currentTime + 0.22) {
          reset();
          const buf = c.createBuffer(1, N, K.SR), d = buf.getChannelData(0);
          for (let i = 0; i < N; i++) { const v = +m.tick(); d[i] = Number.isFinite(v) ? Math.max(-1, Math.min(1, v * GAIN)) : 0; }
          audio.playBuffer(buf, { when: t });
          t += N / K.SR;
          if (liveCanvas) wave(liveCanvas, d.map(x => x / GAIN).subarray(0, 960));
        }
      } catch (e) { stopLive(); onLiveError && onLiveError(K.friendly(e)); }
    }, 30);
  }

  function wave(canvas, s, color = '#a3b86c', clear = true) {
    const g = canvas.getContext('2d'), w = canvas.width, hh = canvas.height;
    if (clear) {
      g.clearRect(0, 0, w, hh);
      g.strokeStyle = 'rgba(255,255,255,0.1)'; g.beginPath(); g.moveTo(0, hh / 2); g.lineTo(w, hh / 2); g.stroke();
    }
    if (!s || !s.length) return;
    let peak = 1;
    for (let i = 0; i < s.length; i++) peak = Math.max(peak, Math.abs(s[i]));
    g.strokeStyle = color; g.lineWidth = w < 300 ? 2.6 : Math.max(1, w / 400); g.beginPath();
    const n = Math.min(s.length, w * 3);
    for (let i = 0; i < n; i++) {
      const x = i / Math.max(1, n - 1) * w, y = hh / 2 - (s[i] / peak) * (hh / 2 - 2);
      i ? g.lineTo(x, y) : g.moveTo(x, y);
    }
    g.stroke();
  }
  /** what's interesting about a sound: a few cycles if it's fast, the whole thing if it's slow */
  function glimpse(s) {
    if (!s || !s.length) return s;
    const i = analyse(s);
    if (i.freq > 25) return s.subarray(0, Math.min(s.length, Math.round(K.SR / i.freq * 3)));
    const step = Math.max(1, Math.floor(s.length / 400)), out = new Float32Array(Math.floor(s.length / step));
    for (let k = 0; k < out.length; k++) out[k] = s[k * step];
    return out;
  }

  /** the whole sound as a band (lowest..highest in each pixel): shows how its loudness moves */
  function band(canvas, s, color = '#a3b86c') {
    const g = canvas.getContext('2d'), w = canvas.width, hh = canvas.height;
    g.clearRect(0, 0, w, hh);
    g.strokeStyle = 'rgba(255,255,255,0.1)'; g.beginPath(); g.moveTo(0, hh / 2); g.lineTo(w, hh / 2); g.stroke();
    if (!s || !s.length) return;
    let peak = 1;
    for (let i = 0; i < s.length; i++) peak = Math.max(peak, Math.abs(s[i]));
    g.fillStyle = color;
    const per = s.length / w;
    for (let x = 0; x < w; x++) {
      let lo = 1e9, hi = -1e9;
      const a = Math.floor(x * per), b = Math.max(a + 1, Math.floor((x + 1) * per));
      for (let i = a; i < b && i < s.length; i++) { if (s[i] < lo) lo = s[i]; if (s[i] > hi) hi = s[i]; }
      const y1 = hh / 2 - (hi / peak) * (hh / 2 - 1), y2 = hh / 2 - (lo / peak) * (hh / 2 - 1);
      g.fillRect(x, y1, 1, Math.max(1, y2 - y1));
    }
  }
  /** does its loudness move a lot (a tremolo, a swell)? then the band shows it better than a few cycles */
  function swells(s) {
    const w = 960, r = [];
    for (let i = 0; i + w <= s.length; i += w) { let q = 0; for (let k = i; k < i + w; k++) q += s[k] * s[k]; r.push(Math.sqrt(q / w)); }
    return r.length > 2 && Math.max(...r) > 0.01 && Math.max(...r) / Math.max(1e-6, Math.min(...r)) > 2;
  }
  const picture = (canvas, s) => { if (s && s.length && analyse(s).freq > 25 && swells(s)) band(canvas, s); else wave(canvas, glimpse(s)); };

  // ---------------------------------------------------------------- pictures
  function strip(tokens) {
    if (!Array.isArray(tokens)) return oops('tokenize should give back a list, but gave ' + K.show(tokens));
    if (!tokens.length) return h('div', { class: 'lisp-empty' }, 'no tokens');
    return h('div', { class: 'lisp-strip' }, tokens.slice(0, 160).map(t => {
      const k = t === '(' || t === ')' ? 'paren' : typeof t !== 'string' ? 'bad' : t !== '' && !isNaN(t) ? 'num' : /\s/.test(t) || t === '' ? 'bad' : 'word';
      return h('span', { class: 'lisp-tok t-' + k }, typeof t === 'string' ? t : K.show(t));
    }));
  }

  /** the tree as nested bowls; ann(list) -> { value } | { samples } adds a tag or a scope to each list */
  function treeEl(x, ann, depth = 0, count = { n: 0 }) {
    if (++count.n > 300) return h('span', { class: 'lisp-more' }, '…');
    if (typeof x === 'number') return h('span', { class: 'lisp-num' }, K.lisp(x));
    if (typeof x === 'string') return h('span', { class: 'lisp-word' }, x);
    if (!Array.isArray(x)) return h('span', { class: 'lisp-other', title: K.show(x) }, K.show(x));
    const kids = x.map((y, i) => i === 0 && typeof y === 'string' ? h('span', { class: 'lisp-head' }, y) : treeEl(y, ann, depth + 1, count));
    const box = h('div', { class: 'lisp-bowl d' + (depth % 4) }, kids);
    if (ann) {
      const a = ann(x);
      if (a && 'value' in a) box.append(h('span', { class: 'lisp-val', title: 'what this list gives back' }, '= ' + (typeof a.value === 'object' ? (Array.isArray(a.value) ? K.lisp(a.value) : K.show(a.value)) : K.show(a.value))));
      else if (a && a.error) box.append(h('span', { class: 'lisp-val bad', title: a.error }, '?'));
      else if (a && a.samples) {
        const c = h('canvas', { class: 'lisp-mini', width: 128, height: 36, title: 'what this list sounds like on its own' });
        picture(c, a.samples);
        box.insertBefore(c, box.children[1] || null);
      }
    }
    return box;
  }

  function programEl(program) {
    if (!Array.isArray(program)) return oops('compile should give back a list, but gave ' + K.show(program));
    return h('div', { class: 'lisp-ops' }, program.slice(0, 120).map((op, i) => {
      const [word, n] = Array.isArray(op) ? op : [op];
      return h('span', { class: 'lisp-op lisp-k-' + kind(word), title: 'op ' + i }, h('b', {}, String(word)), n !== undefined ? ' ' + K.lisp(n) : '');
    }));
  }
  function traceEl(program) {
    let t;
    try { t = K.stackTrace(program); } catch (e) { return null; }
    return h('div', { class: 'lisp-trace' }, t.map(c => h('div', { class: 'lisp-col' },
      h('div', { class: 'lisp-stk' }, c.stack.map(v => h('span', {}, K.lisp(+(+v).toFixed(3))))),
      h('div', { class: 'lisp-colop lisp-k-' + kind(c.op[0]) }, c.op[0]))));
  }
  function bytesEl(bytes) {
    if (!Array.isArray(bytes)) return oops('assemble should give back a list of numbers, but gave ' + K.show(bytes));
    const bad = bytes.findIndex(b => !(Number.isInteger(b) && b >= 0 && b <= 255));
    if (bad >= 0) return oops(`byte ${bad} is ${K.show(bytes[bad])}: a byte is a whole number from 0 to 255`);
    const parts = K.describeBytes(bytes);
    return h('div', { class: 'lisp-bytes' }, parts.map(p => h('span', { class: 'lisp-bgroup lisp-k-' + kind(p.word) },
      h('span', { class: 'hex' }, bytes.slice(p.at, p.at + p.len).map((b, i) => h('i', { class: i ? 'arg' : 'op' }, hex(b)))),
      h('small', {}, p.word === 'num' ? K.lisp(+p.value.toFixed(4)) : p.word === 'end' || p.word === '?' ? p.word : p.word + ' ' + p.n))));
  }
  function shlispEl(soups) {
    const kids = [];
    let all;
    try { all = K.shlispSoups(soups); } catch (e) { return oops(String(e.message)); }
    const head = 2 + (soups.length - 1) * 2;
    kids.push(h('span', { class: 'lisp-bgroup lisp-k-head' }, h('span', { class: 'hex' }, all.slice(0, head).map(b => h('i', { class: 'arg' }, hex(b)))), h('small', {}, 'header')));
    soups.forEach((soup, si) => {
      for (const fish of soup) for (const r of K.shlispRoles(fish)) kids.push(h('span', { class: 'lisp-sb r-' + r.role, title: r.text }, hex(r.b)));
      kids.push(h('span', { class: 'lisp-sb r-soup', title: 'end of soup ' + (si + 1) }, '00'));
    });
    kids.push(h('span', { class: 'lisp-bgroup lisp-k-head' }, h('span', { class: 'hex' }, h('i', { class: 'arg' }, '00 ×16')), h('small', {}, 'tail')));
    return h('div', { class: 'lisp-shlisp' }, kids);
  }
  function card(D, play) {
    const rows = Array.isArray(D.card) ? D.card : [];
    return h('div', { class: 'lisp-card' },
      h('div', { class: 'lisp-card-name' }, String(D.name || 'unnamed')),
      D.world ? h('div', { class: 'lisp-card-world' }, String(D.world)) : null,
      h('table', {}, rows.map(r => h('tr', {}, h('td', {}, h('code', {}, String(r[0]))), h('td', {}, String(r[1] ?? ''))))),
      (Array.isArray(D.patches) ? D.patches : []).map((p, i) => h('div', { class: 'lisp-card-patch' },
        h('button', { class: 'btn ghost small', onclick: () => play(i) }, '▶'), h('pre', {}, String(p)))));
  }
  function casesView(results, pending) {
    if (!results.length) return null;
    return sec('checks', h('div', { class: 'lisp-cases' }, results.map(r => h('div', { class: 'lisp-case ' + (pending ? 'wait' : r.ok ? 'ok' : 'no') },
      h('span', { class: 'mark' }, pending ? '○' : r.ok ? '✓' : '✗'),
      h('span', {}, r.label, !pending && !r.ok ? h('small', {}, r.why) : null)))));
  }
  function knobs() {
    return h('div', { class: 'lisp-knobs' }, K.CONTROLS.map((v, i) => {
      const out = h('output', {}, v.toFixed(2));
      return h('label', { class: 'lisp-knob' }, h('span', {}, 'knob ' + (i + 1)),
        h('input', { type: 'range', min: 0, max: 1, step: 0.001, value: v, oninput: e => { K.CONTROLS[i] = +e.target.value; out.textContent = (+e.target.value).toFixed(2); } }), out);
    }));
  }

  // ---------------------------------------------------------------- the whole picture
  /** draw everything a lab asks for, using the pieces in f; gives back what came out */
  function draw(f, lab, results, { pending = false, title = '', code = '' } = {}) {
    stopLive();
    const kids = [], out = { lines: [], samples: null };
    const bad = (r, where) => { if (r.e) { if (r.line) out.lines.push([r.line, r.e]); kids.push(sec(where, oops(r.e))); return true; } return false; };
    if (title) kids.push(h('div', { class: 'lisp-title' }, title));
    let d = lab.lisp ? code || lab.demo : typeof lab.demo === 'function' ? safe(lab.demo, f).v : lab.demo;
    if (d !== undefined && d !== null && !lab.lisp && !lab.card) kids.push(sec('the example', h('pre', { class: 'lisp-prog' }, String(d).trim())));

    // the tree: from your reader, or (in Lisp mode) from running the program with the kit
    let tree;
    if (lab.lisp && !pending) {
      const r = safe(() => K.evalProgram(d, K.soundEnv()));
      if (!bad(r, 'your program')) {
        out.value = r.v.value;
        if (K.isPatch(out.value)) tree = out.value;
        else kids.push(sec('it gives back', h('div', { class: 'readout' }, Array.isArray(out.value) ? K.lisp(out.value) : K.show(out.value))));
      }
    }
    if (lab.tokens && !pending) {
      const r = safe(lab.tokens, f, d);
      out.tokens = r.v;
      if (!bad(r, 'tokens')) kids.push(sec('tokens', strip(r.v)));
    }
    if (lab.tree && !pending) {
      const r = safe(lab.tree, f, d);
      if (!bad(r, 'the tree')) tree = r.v;
    }
    out.tree = tree;
    if (lab.value && !pending) {
      const r = safe(lab.value, f, d);
      out.value = r.v;
      if (!bad(r, 'the value')) kids.push(sec('the value', h('div', { class: 'readout lisp-value' }, Array.isArray(r.v) ? K.lisp(r.v) : K.show(r.v))));
    }

    // the sound, and a scope on every list
    let machineOf = null;
    if (lab.machine) machineOf = t => lab.machine(f, t);
    else if (lab.lisp) machineOf = t => K.build(t);
    const seconds = lab.seconds || 1;
    let ann = null;
    if (tree !== undefined && !pending) {
      if (lab.values) ann = x => { try { reset(); return { value: lab.values(f, x) }; } catch (e) { return { error: K.friendly(e) }; } };
      else if (machineOf && (lab.scopes || lab.lisp) && Array.isArray(tree)) {
        ann = x => { if (!Array.isArray(x) || K.lists(x).length > 40) return null; try { reset(); return { samples: K.render(machineOf(x), 0.25, reset) }; } catch (e) { return null; } };
      }
      kids.push(sec(lab.lisp ? 'the patch' : 'the tree', h('div', { class: 'lisp-tree' }, treeEl(tree, ann))));
    }
    if (lab.program && !pending && tree !== undefined) {
      const r = safe(lab.program, f, tree);
      out.program = r.v;
      if (!bad(r, 'the flat program')) {
        kids.push(sec('the flat program', programEl(r.v),
          Array.isArray(r.v) ? h('div', { class: 'lisp-under' }, `${r.v.length} ops every sample · ${(r.v.length * K.SR).toLocaleString('en')} a second`) : null));
        if (lab.trace && Array.isArray(r.v)) { const t = traceEl(r.v); if (t) kids.push(sec('the stack after each op (the first sample)', t)); }
      }
    }
    if (lab.bytes && !pending && out.program) {
      const r = safe(lab.bytes, f, out.program);
      out.bytes = r.v;
      if (!bad(r, 'the bytes')) kids.push(sec('the bytes', bytesEl(r.v), Array.isArray(r.v) ? h('div', { class: 'lisp-under' }, r.v.length + ' bytes') : null));
    }
    if (lab.shlisp) kids.push(sec('what shlisp sends', shlispEl(lab.shlisp),
      h('div', { class: 'lisp-legend' }, h('span', { class: 'lisp-sb r-open' }, 'FF'), ' a fish starts ', h('span', { class: 'lisp-sb r-word' }, '10'), ' a word ',
        h('span', { class: 'lisp-sb r-num' }, '40'), ' a number ', h('span', { class: 'lisp-sb r-close' }, '00'), ' it ends')));

    if (!pending && (lab.sound || (machineOf && tree !== undefined))) {
      const r = safe(() => lab.sound ? lab.sound(f, out, seconds, reset) : K.render(machineOf(tree), seconds, reset));
      if (!bad(r, 'the sound')) out.samples = r.v;
    }
    if (out.samples || lab.controls) {
      const zoom = h('canvas', { class: 'lisp-scope', width: 800, height: 180 });
      const info = out.samples ? analyse(out.samples) : null;
      out.info = info;
      const again = h('button', { class: 'btn ghost small', disabled: !out.samples, onclick: () => hear(out.samples) }, '▶ hear it');
      const liveBtn = (lab.controls || lab.live) && machineOf && tree !== undefined ? h('button', { class: 'btn ghost small lisp-live', onclick: e => goLive(e.target) }, '▶ live') : null;
      liveMake = liveBtn ? () => machineOf(tree) : null;
      liveCanvas = zoom;
      const say = h('span', { class: 'lisp-say' }, info ? describe(info) : 'no sound yet');
      onLiveError = msg => { say.textContent = '✗ ' + msg; };
      const whole = out.samples ? h('canvas', { class: 'lisp-scope lisp-whole', width: 800, height: 70, title: 'the whole sound, start to end' }) : null;
      kids.push(sec('the sound', zoom, whole, h('div', { class: 'lisp-under' }, again, liveBtn, say), lab.controls ? knobs() : null));
      if (out.samples) { wave(zoom, glimpse(out.samples)); band(whole, out.samples, '#6f7f45'); }
    }
    if (lab.card && !pending) {
      const D = f.DIALECT;
      if (!D || typeof D !== 'object') kids.push(oops('I can\'t find DIALECT: is it spelled exactly like that?'));
      else {
        const sounds = [];
        const playOne = i => { const s = sounds[i]; if (s) hear(s); };
        (Array.isArray(D.patches) ? D.patches : []).forEach((p, i) => {
          try { reset(); const t = K.translate(K.read(K.stripComments(String(p))), D.words || {}); sounds[i] = K.render(K.build(t), 1.5); if (i === 0) out.firstTree = t; }
          catch (e) { kids.push(oops(`patch ${i + 1}: ${K.friendly(e)}`)); }
        });
        out.samples = sounds[0] || null;
        kids.splice(title ? 1 : 0, 0, sec('reference card', card(D, playOne)));
        if (out.firstTree) kids.push(sec('patch 1, in the kit\'s words', h('div', { class: 'lisp-tree' }, treeEl(out.firstTree, null))));
        out.play = () => playOne(0);
      }
    }
    const cv = casesView(results, pending);
    if (cv) kids.push(cv);
    root.replaceChildren(...kids);
    if (!out.play) out.play = () => out.samples && hear(out.samples);
    return out;
  }

  /** the pieces from the kit, for steps where you just look */
  const kitF = () => ({ ...K.KIT });

  return {
    step(s) {
      stopAll();
      const lab = s.lab;
      if (!lab) {
        root.replaceChildren(h('div', { class: 'lisp-title' }, 'the workshop'),
          h('p', { class: 'lisp-note' }, 'Run your code: I\'ll try it on an example patch and show you what each piece made.'));
        return;
      }
      if (s.code === undefined) { draw({ ...kitF(), DIALECT: lab.example }, lab, [], { title: lab.example ? 'a dialect, for you to look at' : 'the finished machine, for you to look at', code: lab.lisp ? lab.demo : '' }); return; }
      draw({}, lab, (lab.cases || []).map(c => ({ label: c.label })), { pending: true });
    },
    async run(code, s) {
      stopAll();
      const prints = [];
      const api = { print: (...a) => prints.push(a.map(x => typeof x === 'string' ? x : K.show(x)).join(' ')), Math, SR: K.SR, CONTROLS: K.CONTROLS, __ww: counter };
      let lab = s && s.lab;
      if (lab && lab.lisp) {
        const out = draw(kitF(), lab, [], { code });
        const err = out.lines[0];
        const results = err ? [] : K.check({ ...kitF(), program: code, out }, lab.cases || [], code, reset);
        const fail = results.find(r => !r.ok);
        const cv = casesView(results, false);
        if (cv) root.append(cv);
        if (!audio.muted && out.samples) out.play();
        const v = out.value;
        const said = err ? '✗ ' + err[1] : Array.isArray(v) ? K.lisp(v) : v === undefined ? '' : K.show(v);
        return { ok: !err, error: err ? err[1] : undefined, line: err ? err[0] : undefined, verdict: err ? err[1] : fail ? `✗ ${fail.label}: ${fail.why}` : true,
          cases: results, value: v, tree: out.tree, samples: out.samples, info: out.info, output: [...prints, err ? '' : said, results.length ? summary(results) : ''].filter(Boolean).join('\n') };
      }
      let f;
      try { f = K.load(code, (lab && lab.kit) || [], api); }
      catch (e) {
        const msg = K.friendly(e);
        root.replaceChildren(oops(msg));
        return { ok: false, error: msg, line: K.lineOf(e), verdict: 'It didn\'t run yet: ' + msg, output: prints.join('\n'), cases: [] };
      }
      if (!lab) lab = auto(f);
      if (!lab) {
        root.replaceChildren(h('div', { class: 'lisp-title' }, 'nothing to show yet'), h('p', { class: 'lisp-note', html:
          'Define <code>patch</code> (Lisp text) with <code>tokenize</code>, <code>parse</code> and <code>build</code>, or a <code>DIALECT</code>, and I\'ll draw it and play it.' }));
        return { ok: true, verdict: true, output: prints.join('\n') || 'ran (nothing to play yet)', cases: [], f };
      }
      const missing = (lab.need || []).filter(n => f[n] === undefined);
      const results = missing.length ? [] : K.check(f, lab.cases || [], code, reset);
      const out = draw(f, lab, results);
      if (missing.length) root.prepend(oops(`I can't find ${missing.map(n => '"' + n + '"').join(' or ')} in your code: is it spelled exactly like that (capitals count)?`));
      const fail = results.find(r => !r.ok);
      const verdict = missing.length ? `I can't find ${missing.join(', ')}: is it spelled exactly like that?` : fail ? `✗ ${fail.label}: ${fail.why}` : true;
      const lines = [...out.lines, ...results.filter(r => r.line).map(r => [r.line, r.error])];
      if (!audio.muted && out.samples) out.play();
      return { ok: true, verdict, cases: results, passed: results.filter(r => r.ok).length, total: results.length, f, lines,
        tree: out.tree, program: out.program, bytes: out.bytes, samples: out.samples, info: out.info,
        output: [...prints, results.length ? summary(results) : ''].filter(Boolean).join('\n') };
    },
    stop() { stopAll(); },
    destroy() { stopAll(); },
  };
}

/** what to show when there's no lab (the playground): look at what the code defined */
function auto(f) {
  if (f.DIALECT && typeof f.DIALECT === 'object') return { card: true };
  if (typeof f.patch === 'string' && f.tokenize && f.parse) {
    const tree = (g, d) => g.parse(g.tokenize(d));
    if (f.build) return { demo: g => g.patch, tokens: (g, d) => g.tokenize(d), tree, machine: (g, t) => g.build(t), scopes: true, controls: true, seconds: 2 };
    if (f.evaluate && f.env) return { demo: g => g.patch, tokens: (g, d) => g.tokenize(d), tree, values: (g, x) => g.evaluate(x, g.env) };
    return { demo: g => g.patch, tokens: (g, d) => g.tokenize(d), tree };
  }
  return null;
}

const summary = results => { const p = results.filter(r => r.ok).length; return p === results.length ? `✓ all ${p} checks pass` : `${p} of ${results.length} checks pass`; };
const hex = b => (typeof b === 'number' ? b.toString(16).toUpperCase().padStart(2, '0') : '??');
function kind(word) {
  if (word === 'num') return 'num';
  if (['sine', 'saw', 'square', 'tri', 'noise', 'lp'].includes(word)) return 'osc';
  if (['mul', 'add', 'range'].includes(word)) return 'math';
  if (word === 'knob') return 'knob';
  if (word === 'end') return 'end';
  return 'other';
}
function describe(i) {
  if (i.rms < 0.001) return 'silent';
  const pitch = i.freq > 25 && i.freq < 8000 ? `about ${Math.round(i.freq)} Hz` : i.freq <= 25 ? 'slow (under 25 Hz)' : 'noisy';
  return `${pitch} · loudness ${i.rms.toFixed(2)} · peak ${i.peak.toFixed(2)}`;
}

// ------------------------------------------------------------------ the C bench
export function cBench(el, ww, ctx) {
  const { h, audio } = ww;
  const root = h('div', { class: 'lisp-bench' });
  el.replaceChildren(root);
  let handle = null;
  const sec = (title, ...kids) => h('div', { class: 'lisp-sec' }, h('div', { class: 'panel-title' }, title), ...kids);

  function wave(canvas, layers) {
    const g = canvas.getContext('2d'), w = canvas.width, hh = canvas.height;
    g.clearRect(0, 0, w, hh);
    g.strokeStyle = 'rgba(255,255,255,0.1)'; g.beginPath(); g.moveTo(0, hh / 2); g.lineTo(w, hh / 2); g.stroke();
    for (const [s, color, width] of layers) {
      if (!s) continue;
      g.strokeStyle = color; g.lineWidth = width; g.beginPath();
      const n = Math.min(s.length, 2400);
      for (let i = 0; i < n; i++) { const x = i / (n - 1) * w, y = hh / 2 - Math.max(-1, Math.min(1, s[i])) * (hh / 2 - 2); i ? g.lineTo(x, y) : g.moveTo(x, y); }
      g.stroke();
    }
  }
  function head(lab, bytes) {
    return [sec('the patch', h('pre', { class: 'lisp-prog' }, lab.demo)),
      sec('its bytes (the bench puts these above your code)', h('pre', { class: 'lisp-prog lisp-cline' }, K.cPatchLine(bytes)))];
  }
  return {
    step(s) {
      const lab = s.lab || {};
      if (!lab.demo) { root.replaceChildren(); return; }
      root.replaceChildren(...head(lab, K.bytesOf(lab.demo)), h('p', { class: 'lisp-note' }, 'Run it: clang compiles your C on this Mac, runs it, and I draw its sound over the JavaScript machine\'s.'));
    },
    async run(code, s) {
      handle && handle.stop();
      const lab = (s && s.lab) || {};
      const seconds = lab.seconds || 1;
      const bytes = K.bytesOf(lab.demo || '(sine 220)');
      const full = K.cPatchLine(bytes) + '\n' + code;
      root.replaceChildren(...head(lab, bytes), h('div', { class: 'lisp-note' }, 'compiling with clang…'));
      const r = await ww.api('c.run', { code: full, lang: 'c', mode: 'audio', seconds });
      if (!r || r.ok === undefined) return { ok: false, error: 'the Mac didn\'t answer' };
      if (r.stage === 'compile' || (r.ok === false && r.errors && !r.wav)) {
        const errs = String(r.errors || r.error || '');
        const m = errs.match(/main\.c:(\d+):\d+: (?:fatal )?error: (.*)/);
        const line = m ? +m[1] - 1 : undefined;
        const text = errs.split('\n').filter(l => /error|warning: /.test(l)).slice(0, 8).join('\n').replace(/main\.c:(\d+)/g, (_, n) => 'line ' + (n - 1)) || errs.slice(0, 600);
        root.replaceChildren(...head(lab, bytes), h('div', { class: 'lisp-oops' }, text));
        return { ok: false, stage: 'compile', error: m ? m[2] : 'it didn\'t compile', line: line > 0 ? line : undefined, output: text, verdict: 'It didn\'t compile yet.' };
      }
      const w = r.wav ? K.parseWav(r.wav) : null;
      if (!w) {
        const why = r.timedOut ? 'it ran for a long time without finishing: a loop that never ends?' : r.stderr ? String(r.stderr).slice(0, 400) : 'no sound came back (did it crash? reading past the end of the bytes can do that)';
        root.replaceChildren(...head(lab, bytes), h('div', { class: 'lisp-oops' }, why));
        return { ok: false, error: why, verdict: why, output: (r.stdout || '') + (r.stderr || '') };
      }
      const ref = K.renderBytes(K.vm, bytes, seconds);
      const n = Math.min(w.samples.length, ref.length, 24000);
      const alike = K.correlation(w.samples, ref, n);
      const info = analyse(w.samples), refInfo = analyse(ref);
      const canvas = h('canvas', { class: 'lisp-scope', width: 800, height: 180 });
      const cycles = Math.max(240, Math.min(2400, refInfo.freq > 25 ? Math.round(K.SR / refInfo.freq * 4) : 2400));
      const play = h('button', { class: 'btn ghost small', onclick: () => { handle && handle.stop(); handle = audio.play(w.samples.map(x => x * GAIN), w.sampleRate); } }, '▶ hear your C');
      const pct = Math.max(0, alike * 100);
      root.replaceChildren(...head(lab, bytes), sec('your C (green) over the JavaScript machine (grey)', canvas,
        h('div', { class: 'lisp-under' }, play, h('span', { class: 'lisp-say' }, `${describe(info)} · alike: ${pct.toFixed(1)}%`))));
      wave(canvas, [[ref.subarray(0, cycles), 'rgba(228,228,228,0.35)', 5], [w.samples.subarray(0, cycles), '#a3b86c', 1.6]]);
      if (!audio.muted) handle = audio.play(w.samples.map(x => x * GAIN), w.sampleRate);
      let verdict = info.rms < 0.001 ? 'It came out silent: does every case put something in out, and does the end of sound give back the top of the stack?'
        : alike < 0.98 ? `Your C sounds different from the JavaScript machine (only ${pct.toFixed(0)}% alike). Compare your case with the JavaScript op for the same word.` : true;
      if (verdict === true && lab.test) { const v = lab.test(code); if (v !== true) verdict = v; }
      return { ok: true, verdict, samples: w.samples, info, alike, output: `made ${(w.samples.length / w.sampleRate).toFixed(1)} s of sound · alike: ${pct.toFixed(1)}%` + (r.stderr ? '\n' + r.stderr : '') };
    },
    stop() { handle && handle.stop(); audio.stopAll(); },
    destroy() { handle && handle.stop(); },
  };
}
