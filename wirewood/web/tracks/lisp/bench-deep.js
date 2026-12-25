// The deep chapter's bench: the same workshop, with more instruments on the wall.
//
// Your code (JavaScript that defines pieces, or minnow Lisp when the step says lisp: true) is run
// by deep.js's judge(); then the step's lab says what to draw. A lab is
//   { kit: [...], need: [...], lisp: true, demo: 'text shown as the example', seconds,
//     cases: [{ label, run: f => value, want | throws | test }],
//     show: (f, out) => [view, ...] }          f: what your code defined (and the kit), out: a Lisp program's results
// and a view is one of
//   { title, text }                      plain text            { title, lisp: tree }        Lisp, laid out
//   { title, tree }                      bowls inside bowls    { title, program, heights }  a flat program (and its stack)
//   { title, nodes, rates }              a graph, node by node { title, cells: arena }      the arena, cell by cell
//   { title, wave: samples | [[samples, colour]...], whole, play, say }      a scope
//   { title, spectrum: [[samples, colour, name]...], f0 }                    what frequencies are in it
//   { title, bytes, roles }              bytes with what each is             { title, rows: [[a, b]...] }   a little table
//   { title, bars: [[name, value, text]...] }                                numbers side by side
// each with an optional `note` underneath.
import * as K from './minnow.js';
import * as D from './deep.js';
import { analyse } from '../signal/dsp.js';

const GAIN = 0.4;
const GREEN = '#a3b86c', GREY = 'rgba(228,228,228,0.4)';

export function deepBench(el, ww, ctx) {
  const { h, audio } = ww;
  const root = h('div', { class: 'lisp-bench' });
  el.replaceChildren(root);
  const counter = { n: 0, limit: 5e6 };
  let handle = null;

  const sec = (title, ...kids) => h('div', { class: 'lisp-sec' }, title ? h('div', { class: 'panel-title' }, title) : null, ...kids);
  const oops = text => h('div', { class: 'lisp-oops' }, text);
  const hex = b => (typeof b === 'number' ? (b & 0xFF).toString(16).toUpperCase().padStart(2, '0') : '??');

  function stop() { handle && handle.stop(); handle = null; audio.stopAll(); }
  function hear(samples) {
    stop();
    if (audio.muted || !samples || !samples.length) return;
    let peak = 0;
    for (let i = 0; i < samples.length; i++) peak = Math.max(peak, Math.abs(samples[i]));
    const g = peak > 1 ? 1 / peak : 1;
    handle = audio.play(Float32Array.from(samples, x => x * g * GAIN), K.SR);
  }

  // ---------------------------------------------------------------- pictures
  function grid(g, w, hh) {
    g.clearRect(0, 0, w, hh);
    g.strokeStyle = 'rgba(255,255,255,0.1)'; g.lineWidth = 1; g.beginPath(); g.moveTo(0, hh / 2); g.lineTo(w, hh / 2); g.stroke();
  }
  /** a few cycles if it's fast, the whole thing if it's slow */
  function glimpse(s) {
    const i = analyse(s);
    if (i.freq > 25) return s.subarray(0, Math.min(s.length, Math.round(K.SR / i.freq * 3)));
    return s;
  }
  const layersOf = v => (v.wave && v.wave.length && typeof v.wave[0] !== 'number' ? v.wave : [[v.wave, GREEN]]).filter(l => l && l[0] && l[0].length);
  /** the samples a view's "hear it" plays: its own (play: true means the last line drawn) */
  const playable = v => v.play === true ? (layersOf(v).length ? layersOf(v)[layersOf(v).length - 1][0] : null) : (v.play || null);
  function waveEl(v) {
    const layers = layersOf(v);
    const canvas = h('canvas', { class: 'lisp-scope', width: 800, height: 180 });
    const g = canvas.getContext('2d'), w = canvas.width, hh = canvas.height;
    grid(g, w, hh);
    let peak = 1e-9;
    const shown = layers.map(([s, colour]) => [v.whole ? s : glimpse(s), colour]);
    const n = shown.length ? Math.min(...shown.map(l => l[0].length)) : 0;
    for (const [s] of shown) for (let i = 0; i < n; i++) peak = Math.max(peak, Math.abs(s[i]));
    if (peak < 1 && !v.zoom) peak = 1;
    shown.forEach(([s, colour], li) => {
      g.strokeStyle = colour || GREEN; g.lineWidth = shown.length > 1 && li === 0 ? 4 : 2; g.beginPath();
      const stepBy = Math.max(1, Math.floor(n / (w * 2)));
      for (let i = 0; i < n; i += stepBy) { const x = i / Math.max(1, n - 1) * w, y = hh / 2 - (s[i] / peak) * (hh / 2 - 3); i ? g.lineTo(x, y) : g.moveTo(x, y); }
      g.stroke();
    });
    const main = playable(v);
    const btn = main ? h('button', { class: 'btn ghost small', onclick: () => hear(main) }, '▶ hear it') : null;
    return h('div', {}, canvas, (btn || v.say) ? h('div', { class: 'lisp-under' }, btn, v.say ? h('span', { class: 'lisp-say' }, v.say) : null) : null);
  }
  function spectrumEl(v) {
    const canvas = h('canvas', { class: 'lisp-scope lisp-spec', width: 800, height: 220 });
    const g = canvas.getContext('2d'), w = canvas.width, hh = canvas.height, N = 8192, floor = -90;
    g.clearRect(0, 0, w, hh);
    g.font = '18px ui-monospace, Menlo, monospace'; g.fillStyle = 'rgba(255,255,255,0.35)'; g.strokeStyle = 'rgba(255,255,255,0.08)'; g.lineWidth = 1;
    for (let khz = 0; khz <= 24; khz += 4) { const x = khz / 24 * w; g.beginPath(); g.moveTo(x, 0); g.lineTo(x, hh); g.stroke(); if (khz && khz < 24) g.fillText(khz + 'k', x + 4, hh - 6); }
    if (v.f0) {                                   // where the real harmonics are
      g.fillStyle = 'rgba(232,178,106,0.9)';
      for (let k = 1; k * v.f0 < K.SR / 2; k++) g.fillRect(k * v.f0 / (K.SR / 2) * w - 1, 0, 2, 9);
    }
    (v.spectrum || []).forEach(([s, colour]) => {
      if (!s || !s.length) return;
      const m = D.spectrum(s, N);
      g.strokeStyle = colour || GREEN; g.lineWidth = 2; g.beginPath();
      for (let x = 0; x < w; x++) {
        const a = Math.floor(x / w * m.length), b = Math.max(a + 1, Math.floor((x + 1) / w * m.length));
        let top = 0;
        for (let k = a; k < b; k++) top = Math.max(top, m[k]);
        const db = Math.max(floor, 20 * Math.log10(top + 1e-12)), y = 12 + (db / floor) * (hh - 16);
        x ? g.lineTo(x, y) : g.moveTo(x, y);
      }
      g.stroke();
    });
    const legend = (v.spectrum || []).filter(l => l[2]).map(([, colour, name]) => h('span', { class: 'lisp-key' }, h('i', { style: { background: colour || GREEN } }), name));
    return h('div', {}, canvas, h('div', { class: 'lisp-under' }, ...legend, v.f0 ? h('span', { class: 'lisp-key' }, h('i', { style: { background: '#e8b26a' } }), 'where the true harmonics are') : null));
  }
  function treeEl(x, depth = 0, count = { n: 0 }) {
    if (++count.n > 260) return h('span', { class: 'lisp-more' }, '…');
    if (typeof x === 'number') return h('span', { class: 'lisp-num' }, D.lisp(x));
    if (typeof x === 'string') return h('span', { class: 'lisp-word' }, x);
    if (!Array.isArray(x)) return h('span', { class: 'lisp-other' }, D.lisp(x));
    return h('div', { class: 'lisp-bowl d' + (depth % 4) }, x.map((y, i) => i === 0 && typeof y === 'string' ? h('span', { class: 'lisp-head' }, y) : treeEl(y, depth + 1, count)));
  }
  const kind = word => word === 'num' ? 'num' : ['sine', 'saw', 'square', 'tri', 'noise', 'lp'].includes(word) ? 'osc' : ['mul', 'add', 'range'].includes(word) ? 'math' : word === 'knob' ? 'knob' : 'other';
  function programEl(v) {
    const p = v.program;
    if (!Array.isArray(p)) return oops('that should be a list of ops, but it is ' + K.show(p));
    const heights = v.heights;
    if (!heights) return h('div', { class: 'lisp-ops' }, p.slice(0, 160).map(([word, n]) => h('span', { class: 'lisp-op lisp-k-' + kind(word) }, h('b', {}, String(word)), n !== undefined ? ' ' + D.lisp(n) : '')));
    const top = Math.max(1, ...heights);
    return h('div', { class: 'lisp-trace' }, p.slice(0, 80).map(([word], i) => h('div', { class: 'lisp-col' },
      h('div', { class: 'lisp-stk' }, Array.from({ length: Math.max(0, heights[i]) }, (_, k) => h('span', { class: heights[i] === top ? 'top' : '' }, k === heights[i] - 1 ? String(heights[i]) : ' '))),
      h('div', { class: 'lisp-colop lisp-k-' + kind(word) }, String(word)))));
  }
  function nodesEl(v) {
    if (!Array.isArray(v.nodes)) return oops('that should be a list of nodes, but it is ' + K.show(v.nodes));
    return h('div', { class: 'lisp-nodes' }, v.nodes.slice(0, 80).map((n, i) => {
      const r = v.rates && v.rates[i];
      return h('span', { class: 'lisp-node' + (r ? ' r-' + r : '') },
        h('small', {}, '#' + i), h('b', {}, n && n.op === 'num' ? D.lisp(n.value) : String(n && n.op)),
        n && n.args && n.args.length ? h('i', {}, n.args.map(a => '#' + a).join(' ')) : null, r ? h('em', {}, r) : null);
    }));
  }
  function cellsEl(v) {
    const A = v.cells;
    if (!A || !A.car) return oops('there is no arena to draw');
    const states = D.cellStates(A);
    const val = x => x === 0 ? '·' : x < 0 ? '→' + (-x) : String(x);
    const kids = [];
    for (let i = 1; i <= A.n && i <= 96; i++) {
      const st = states[i], isRoot = A.roots.includes(-i);
      kids.push(h('span', { class: 'lisp-cell c-' + st + (A.mark[i] ? ' marked' : '') + (isRoot ? ' root' : ''), title: `cell ${i}: ${st}${isRoot ? ' (a root points here)' : ''}` },
        h('small', {}, String(i)), st === 'free' ? h('b', {}, 'free') : h('b', {}, val(A.car[i]) + ' | ' + val(A.cdr[i]))));
    }
    const count = k => states.filter(s => s === k).length;
    return h('div', {}, h('div', { class: 'lisp-cells' }, kids),
      h('div', { class: 'lisp-under' }, h('span', { class: 'lisp-key' }, h('i', { class: 'k-live' }), `in use ${count('live')}`),
        h('span', { class: 'lisp-key' }, h('i', { class: 'k-lost' }), `garbage ${count('lost')}`), h('span', { class: 'lisp-key' }, h('i', { class: 'k-free' }), `free ${count('free')}`)));
  }
  function bytesEl(v) {
    const b = v.bytes;
    if (!Array.isArray(b)) return oops('that should be a list of bytes, but it is ' + K.show(b));
    return h('div', { class: 'lisp-shlisp' }, b.slice(0, 220).map((x, i) => h('span', { class: 'lisp-sb w-' + ((v.roles && v.roles[i]) || 'data'), title: (v.roles && v.roles[i]) || '' }, hex(x))),
      b.length > 220 ? h('span', { class: 'lisp-more' }, `… ${b.length} bytes`) : null);
  }
  function barsEl(v) {
    const top = Math.max(1e-9, ...v.bars.map(b => Math.abs(b[1]) || 0));
    return h('div', { class: 'lisp-bars' }, v.bars.map(([name, value, text]) => h('div', { class: 'lisp-bar' },
      h('span', {}, name), h('div', {}, h('i', { style: { width: Math.max(1, Math.abs(value) / top * 100) + '%' } })), h('b', {}, text ?? String(value)))));
  }
  function viewEl(v) {
    let body;
    try {
      if (v.wave !== undefined) body = waveEl(v);
      else if (v.spectrum) body = spectrumEl(v);
      else if (v.tree !== undefined) body = h('div', { class: 'lisp-tree' }, treeEl(v.tree));
      else if (v.lisp !== undefined) body = h('pre', { class: 'lisp-prog lisp-tall' }, D.pretty(v.lisp));
      else if (v.program !== undefined) body = programEl(v);
      else if (v.nodes !== undefined) body = nodesEl(v);
      else if (v.cells !== undefined) body = cellsEl(v);
      else if (v.bytes !== undefined) body = bytesEl(v);
      else if (v.bars) body = barsEl(v);
      else if (v.rows) body = h('table', { class: 'lisp-rows' }, v.rows.map(r => h('tr', {}, r.map((c, i) => h('td', {}, i === 0 ? h('code', {}, String(c)) : String(c))))));
      else body = h('pre', { class: 'lisp-prog' + (v.tall ? ' lisp-tall' : '') }, String(v.text ?? ''));
    } catch (e) { body = oops(K.friendly(e)); }
    return sec(v.title, body, v.note ? h('div', { class: 'lisp-under' }, h('span', { class: 'lisp-say' }, v.note)) : null);
  }
  function casesView(results, pending) {
    if (!results.length) return null;
    return sec('checks', h('div', { class: 'lisp-cases' }, results.map(r => h('div', { class: 'lisp-case ' + (pending ? 'wait' : r.ok ? 'ok' : 'no') },
      h('span', { class: 'mark' }, pending ? '○' : r.ok ? '✓' : '✗'),
      h('span', {}, r.label, !pending && !r.ok ? h('small', {}, r.why) : null)))));
  }
  /** what a Lisp program made: its last form after the macros, then its patch and sound (or its value) */
  function lispViews(out) {
    const v = [];
    const last = out.expanded && out.expanded[out.expanded.length - 1], src = out.forms && out.forms[out.forms.length - 1];
    if (last !== undefined && D.lisp(last) !== D.lisp(src)) v.push({ title: 'the last line, after the macros', lisp: last });
    if (out.tree) {
      v.push({ title: 'the patch it wrote', tree: out.tree });
      if (out.samples) v.push({ title: 'the sound', wave: out.samples, play: true, say: describe(out.info) });
    } else if (out.value !== undefined) v.push({ title: 'it gives back', text: D.lisp(out.value) });
    return v;
  }
  function views(lab, f, out) {
    let list = lab.lisp ? lispViews(out || {}) : [];
    if (lab.show) {
      try { counter.n = 0; list = list.concat(lab.show(f, out || {}) || []); }
      catch (e) { list.push({ title: 'the picture', text: '✗ ' + K.friendly(e) }); }
    }
    return list;
  }
  const kitF = () => ({ ...K.KIT, ...D.KIT });

  return {
    step(s) {
      stop();
      const lab = s.lab;
      if (!lab) { root.replaceChildren(h('div', { class: 'lisp-title' }, 'the workshop'), h('p', { class: 'lisp-note' }, 'Run your code: I\'ll try it on examples and show you what it made.')); return; }
      if (s.code === undefined) {                                   // a step for looking: the finished kit does it
        let out = {};
        if (lab.lisp && lab.demo) { const r = D.judge(lab.demo, lab, { __ww: counter }); out = r.out || {}; if (r.error) { root.replaceChildren(oops(r.error)); return; } }
        root.replaceChildren(h('div', { class: 'lisp-title' }, lab.title || 'for you to look at'),
          lab.demo ? sec('the example', h('pre', { class: 'lisp-prog' }, String(lab.demo).trim())) : null, ...views(lab, kitF(), out).map(viewEl));
        return;
      }
      root.replaceChildren(lab.demo && !lab.lisp ? sec('the example', h('pre', { class: 'lisp-prog' }, String(lab.demo).trim())) : null,
        casesView((lab.cases || []).map(c => ({ label: c.label })), true) || h('p', { class: 'lisp-note' }, 'Run it and I\'ll show you what it made.'));
    },
    async run(code, s) {
      stop();
      const prints = [];
      const lab = (s && s.lab) || {};
      const api = { print: (...a) => prints.push(a.map(x => typeof x === 'string' ? x : K.show(x)).join(' ')), __ww: counter };
      counter.n = 0;
      const r = D.judge(code, lab, api);
      if (r.error) {
        root.replaceChildren(oops(r.error));
        return { ok: false, error: r.error, line: r.line, verdict: 'It didn\'t run yet: ' + r.error, output: prints.join('\n'), cases: [] };
      }
      const results = r.results || [];
      const list = r.missing ? [] : views(lab, r.f, r.out);
      const kids = [];
      if (r.missing) kids.push(oops(`I can't find ${r.missing.map(n => '"' + n + '"').join(' or ')} in your code: is it spelled exactly like that (capitals count)?`));
      if (lab.demo && !lab.lisp) kids.push(sec('the example', h('pre', { class: 'lisp-prog' }, String(lab.demo).trim())));
      kids.push(...list.map(viewEl));
      const cv = casesView(results, false);
      if (cv) kids.push(cv);
      root.replaceChildren(...kids);
      const fail = results.find(x => !x.ok);
      const verdict = r.missing ? `I can't find ${r.missing.join(', ')}: is it spelled exactly like that?` : fail ? `✗ ${fail.label}: ${fail.why}` : true;
      const sound = list.find(v => v.play);
      if (sound && !audio.muted) hear(playable(sound));
      const passed = results.filter(x => x.ok).length;
      const said = lab.lisp && r.out && r.out.value !== undefined ? D.lisp(r.out.value) : '';
      return { ok: true, verdict, cases: results, passed, total: results.length, f: r.f, out: r.out,
        lines: results.filter(x => x.line).map(x => [x.line, x.error]),
        output: [...prints, said.length < 400 ? said : '', results.length ? (passed === results.length ? `✓ all ${passed} checks pass` : `${passed} of ${results.length} checks pass`) : ''].filter(Boolean).join('\n') };
    },
    stop,
    destroy: stop,
  };
}

function describe(i) {
  if (!i || i.rms < 0.001) return 'silent';
  const pitch = i.freq > 25 && i.freq < 8000 ? `about ${Math.round(i.freq)} Hz` : i.freq <= 25 ? 'slow (under 25 Hz)' : 'noisy';
  return `${pitch} · loudness ${i.rms.toFixed(2)} · peak ${i.peak.toFixed(2)}`;
}
