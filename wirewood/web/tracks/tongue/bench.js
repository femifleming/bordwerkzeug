// The tongue bench: a workshop for little languages. Your code defines functions (tokenize,
// run, machine, step, dream, LANG...); the bench tries them on example programs and shows
// what they made: the token strip, the stack after every word, a playhead on a grid, your
// language's reference card, and the notes (which it plays). Then it runs the step's checks
// (examples with the answer they should give) and shows each one kindly.
//
// In your code you can use print(x, ...), mtof(midi) and Math. A step's `lab` says what to show:
//   { kit: ['NOTES', 'tokenize'],    pieces from earlier lessons handed to you (yours win)
//     need: ['run'],                 functions your code must define
//     demo: "c e g",                 the example program (or (f) => text)
//     tokens: (f, demo) => [...],    draw a token strip       kinds: 'stack' colours stack words
//     stack: true,                   draw the stack after each token (uses f.machine)
//     grid: true,                    walk a playhead over f.GRID with f.step
//     card: true,                    draw f.LANG's reference card
//     play: (f, demo) => [notes],    what to play (MIDI numbers, null for a rest)
//     cases: [{ label, run: (f, code) => value, want | throws | test }] }
// With no lab (the playground) it works out what to show from what you defined.
import { KIT, GRID, load, check, trace, walk, friendly, show, stackKind, lineOf } from './lang.js';
import { DEEP_KIT, DEEP_COLLECT } from './deep.js';
import { deepView } from './views.js';

export function tongueBench(el, ww, ctx) {
  const { h, audio, mtof } = ww;
  const root = h('div', { class: 'tongue-bench' });
  el.replaceChildren(root);
  let timers = [];
  const clear = () => { timers.forEach(clearTimeout); timers = []; };
  const later = (f, s) => timers.push(setTimeout(f, s * 1000));
  const STEP = 0.18;

  const sec = (title, ...kids) => h('div', { class: 'tongue-sec' }, h('div', { class: 'panel-title' }, title), ...kids);
  const oops = text => h('div', { class: 'tongue-oops' }, text);
  const safe = (f, ...a) => { try { return { v: f(...a) }; } catch (e) { return { e: friendly(e), line: lineOf(e) }; } };

  function strip(tokens, kindFn) {
    if (!Array.isArray(tokens)) return oops('tokenize should give back a list, but gave ' + show(tokens));
    if (!tokens.length) return h('div', { class: 'tongue-empty' }, 'no tokens');
    return h('div', { class: 'tongue-strip' }, tokens.map(t => {
      let k = 'unknown';
      try { k = String(kindFn(t) || 'unknown').replace(/[^\w-]/g, ''); } catch (e) {}
      return h('span', { class: 'tongue-tok k-' + k, title: k }, typeof t === 'string' ? t : show(t));
    }));
  }

  function score(list) {
    if (!Array.isArray(list)) return { el: oops('the notes should be a list, but came out as ' + show(list)), cells: [] };
    const nums = list.filter(n => typeof n === 'number' && isFinite(n));
    const lo = Math.min(...nums, 60), hi = Math.max(...nums, lo + 12);
    const cells = list.map(n => {
      const good = typeof n === 'number' && isFinite(n);
      const y = good ? 4 + (1 - (n - lo) / (hi - lo)) * 62 : 0;
      return h('div', { class: 'tongue-cell' + (n === null ? ' rest' : good ? '' : ' bad'), title: n === null ? 'rest' : show(n) },
        good ? h('i', { style: { top: y + 'px' } }) : n === null ? null : h('b', {}, '?'));
    });
    return { el: h('div', { class: 'tongue-score' }, cells), cells };
  }

  function stackView(tr) {
    return h('div', { class: 'tongue-trace' }, tr.map(c => h('div', { class: 'tongue-col' + (c.error ? ' err' : '') },
      h('div', { class: 'tongue-stk' }, c.stack ? c.stack.map(v => h('span', {}, typeof v === 'number' ? show(v) : show(v))) : h('em', { title: c.error || '' }, '…')),
      h('div', { class: 'tongue-word k-' + stackKind(c.token) }, c.token))));
  }

  function gridView(g) {
    const cells = [];
    const el = h('div', { class: 'tongue-grid' }, g.map((row, y) => h('div', { class: 'tongue-row' }, [...row].map((ch, x) => {
      const c = h('span', { class: 'g' + (/[a-gA-G]/.test(ch) ? ' n' : /[<>^v#?]/.test(ch) ? ' d' : '') }, ch);
      (cells[y] = cells[y] || [])[x] = c; return c;
    }))));
    return { el, cells };
  }

  function card(L) {
    const rows = Array.isArray(L.card) ? L.card : [];
    return h('div', { class: 'tongue-card' },
      h('div', { class: 'tongue-card-name' }, String(L.name || 'unnamed')),
      L.world ? h('div', { class: 'tongue-card-world' }, String(L.world)) : null,
      h('table', {}, rows.map(r => h('tr', {}, h('td', {}, h('code', {}, String(r[0]))), h('td', {}, String(r[1] ?? ''))))),
      L.example ? h('pre', {}, String(L.example)) : null);
  }

  function casesView(results, pending) {
    if (!results.length) return null;
    return sec('checks', h('div', { class: 'tongue-cases' }, results.map(r => h('div', { class: 'tongue-case ' + (pending ? 'wait' : r.ok ? 'ok' : 'no') },
      h('span', { class: 'mark' }, pending ? '○' : r.ok ? '✓' : '✗'),
      h('span', {}, r.label, !pending && !r.ok ? h('small', {}, r.why) : null)))));
  }

  function play(list, cells, path, gcells) {
    clear();
    if (audio.muted || !Array.isArray(list)) return;
    const t0 = audio.now + 0.05;
    list.forEach((n, i) => {
      if (typeof n === 'number' && n > 0 && n < 128) audio.tone(mtof(n), STEP * 0.9, { when: t0 + i * STEP, gain: 0.25 });
      later(() => {
        cells.forEach(c => c.classList.remove('on')); cells[i] && cells[i].classList.add('on');
        if (path && gcells) { gcells.flat().forEach(c => c && c.classList.remove('on')); const p = path[i]; p && gcells[p.y] && gcells[p.y][p.x] && gcells[p.y][p.x].classList.add('on'); }
      }, 0.05 + i * STEP);
    });
    later(() => { cells.forEach(c => c.classList.remove('on')); }, 0.1 + list.length * STEP);
  }

  /** what to show when there's no lab: look at what the code defined */
  function auto(f) {
    if (f.LANG && typeof f.LANG.run === 'function') return { card: true, demo: () => f.LANG.example, play: x => x.LANG.run(x.LANG.example) };
    if (f.step && f.GRID) return { grid: true };
    const prog = f.program !== undefined ? f.program : f.song;
    if (f.machine && prog !== undefined) return { demo: prog, stack: true, kinds: 'stack', tokens: (x, d) => String(d).trim().split(/\s+/), play: (x, d) => x.machine(d).notes };
    if (f.run && f.tokenize && prog !== undefined) return { demo: prog, tokens: (x, d) => x.tokenize(d), play: (x, d) => x.run(x.tokenize(d)) };
    if (f.dream && prog !== undefined) return { demo: prog, play: (x, d) => x.dream(d) };
    return null;
  }

  /** draw everything a lab asks for, using the functions in f; returns what came out */
  function draw(f, lab, results, { pending = false, title = '' } = {}) {
    const kids = [], out = { notes: null, tokens: null, path: null, lines: [] };
    if (title) kids.push(h('div', { class: 'tongue-title' }, title));
    let demo = typeof lab.demo === 'function' ? safe(lab.demo, f).v : lab.demo;
    if (demo !== undefined && demo !== null && !lab.card) kids.push(sec('program', h('pre', { class: 'tongue-prog' }, String(demo))));
    if (lab.card && f.LANG) kids.push(sec('reference card', card(f.LANG)));
    if (lab.tokens && !pending) {
      const r = safe(lab.tokens, f, demo);
      const kindFn = lab.kinds === 'stack' ? stackKind : (typeof f.kind === 'function' ? f.kind : KIT.kind);
      out.tokens = r.v;
      kids.push(sec('tokens', r.e ? oops(r.e) : strip(r.v, kindFn)));
      if (r.line) out.lines.push([r.line, r.e]);
    }
    if (lab.stack && !pending && typeof f.machine === 'function') kids.push(sec('the stack after each word', stackView(trace(f.machine, demo))));
    let gcells = null;
    if (lab.grid && pending) kids.push(sec('the grid', gridView(GRID).el));
    if (lab.grid && !pending) {
      const g = Array.isArray(f.GRID) && f.GRID.length && typeof f.GRID[0] === 'string' ? f.GRID : GRID;
      const path = typeof f.step === 'function' ? walk(f.step, g, lab.steps || 32) : [];
      out.path = path;
      const gv = gridView(g); gcells = gv.cells;
      kids.push(sec('the grid', gv.el, path.error ? oops(path.error) : null));
      if (path.line) out.lines.push([path.line, path.error]);
      out.notes = path.map(p => (typeof p.note === 'number' ? p.note : null));
    }
    for (const v of pending ? [] : lab.show || []) {
      const r = safe(v.from, f, demo);
      kids.push(sec(v.title, r.e ? oops(r.e) : deepView(v.kind, r.v, { h, stackView }).el));
    }
    if (lab.play && !pending) {
      const r = safe(lab.play, f, demo);
      if (r.e) { kids.push(sec('notes', oops(r.e))); if (r.line) out.lines.push([r.line, r.e]); }
      else out.notes = r.v;
    }
    let cells = [];
    if (out.notes) {
      const s = score(out.notes); cells = s.cells;
      const again = h('button', { class: 'btn ghost small', onclick: () => play(out.notes, cells, out.path, gcells) }, '▶ hear it');
      kids.push(sec('notes', s.el, h('div', { class: 'tongue-under' }, again,
        h('span', {}, out.notes.length + (out.notes.length === 1 ? ' step' : ' steps')))));
    }
    const cv = casesView(results, pending);
    if (cv) kids.push(cv);
    root.replaceChildren(...kids);
    out.play = () => play(out.notes, cells, out.path, gcells);
    return out;
  }

  return {
    step(s) {
      clear();
      const lab = s.lab;
      if (!lab) { root.replaceChildren(h('div', { class: 'tongue-title' }, 'the workshop'), h('p', { class: 'tongue-note' }, 'Run your code: I\'ll try it on example programs and show what it made.')); return; }
      if (s.code === undefined) { draw(lab.deep ? DEEP_KIT : KIT, lab, [], { title: 'the finished machine, for you to look at' }); return; }
      draw({}, lab, (lab.cases || []).map(c => ({ label: c.label })), { pending: true });
    },
    async run(code, s) {
      clear();
      const prints = [];
      const api = { print: (...a) => prints.push(a.map(x => typeof x === 'string' ? x : show(x)).join(' ')), mtof: ww.mtof, Math };
      let lab = s && s.lab;
      let f;
      try { f = load(code, (lab && lab.kit) || [], api, lab && lab.deep ? { kit: DEEP_KIT, collect: DEEP_COLLECT } : null); }
      catch (e) {
        const msg = friendly(e);
        root.replaceChildren(oops(msg));
        return { ok: false, error: msg, line: lineOf(e), verdict: 'It didn\'t run yet: ' + msg, output: prints.join('\n'), cases: [] };
      }
      if (!lab) lab = auto(f);
      if (!lab) {
        root.replaceChildren(h('div', { class: 'tongue-title' }, 'nothing to show yet'), h('p', { class: 'tongue-note', html:
          'Define <code>program</code> (a string) plus <code>tokenize</code> and <code>run</code>, or a <code>machine</code>, or a <code>GRID</code> and <code>step</code>, or a whole <code>LANG</code>, and I\'ll show and play it.' }));
        return { ok: true, verdict: true, output: prints.join('\n') || 'ran (nothing to play yet)', cases: [], f };
      }
      const missing = (lab.need || []).filter(n => f[n] === undefined);
      const results = missing.length ? [] : check(f, lab.cases || [], code);
      const out = draw(f, lab, results);
      if (missing.length) root.prepend(oops(`I can't find ${missing.map(n => '"' + n + '"').join(' or ')} in your code: is it spelled exactly like that (capitals count)?`));
      const passed = results.filter(r => r.ok).length;
      const fail = results.find(r => !r.ok);
      const verdict = missing.length ? `I can't find ${missing.join(', ')}: is it spelled exactly like that?`
        : fail ? `✗ ${fail.label}: ${fail.why}` : true;
      const lines = [...out.lines, ...results.filter(r => r.line).map(r => [r.line, r.error])];
      const summary = results.length ? (passed === results.length ? `✓ all ${passed} checks pass` : `${passed} of ${results.length} checks pass`) : '';
      out.play();
      return { ok: true, verdict, cases: results, passed, total: results.length, notes: out.notes, tokens: out.tokens, path: out.path, f, lines,
        output: [...prints, summary].filter(Boolean).join('\n') };
    },
    stop() { clear(); audio.stopAll(); },
    destroy() { clear(); },
  };
}
