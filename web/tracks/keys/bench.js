// The drill bench: a line of real code to type, a Mac keyboard that shows the next key and the
// finger for it, and your speed and accuracy as you go. A wrong key doesn't move you on: you
// press the right one (that's what builds accuracy). Spaces at the start of a line are typed for you.
import { keyOf, ROWS, FINGER_NAMES, score, learn, toType } from './drill.js';

const FINGER_COLORS = ['#e8875f', '#f2c46a', '#8fc7a0', '#7fb2e5', '#b9a6f2', '#7fb2e5', '#8fc7a0', '#f2c46a', '#d9d4c7'];

export function drillBench(el, ww, ctx) {
  const { h, progress, audio, celebrate } = ww;
  let text = '', want = [], at = 0, events = [], last = null, wrongFlash = 0;
  const stats = h('div', { class: 'keys-stats' });
  const target = h('div', { class: 'keys-target', tabindex: '0' });
  const kb = h('div', { class: 'keys-kb' });
  const hint = h('div', { class: 'keys-hint' });
  const summary = h('div', { class: 'keys-summary' });
  el.replaceChildren(h('div', { class: 'keys-bench' },
    h('div', { class: 'keys-top' }, stats, h('button', { class: 'btn ghost small', onclick: () => reset(true) }, 'start again')),
    target, hint, kb, summary));

  // positions in the text of the characters you type (leading spaces are skipped)
  function plan() {
    want = []; let lineStart = true;
    [...text].forEach((ch, i) => { if (lineStart && ch === ' ') return; lineStart = ch === '\n'; want.push(i); });
  }
  function reset(focus = false) {
    at = 0; events = []; last = null; summary.replaceChildren(); plan(); draw();
    if (focus) target.focus();
  }

  function draw() {
    const chars = [...text];
    const cur = want[at];
    target.replaceChildren(...chars.map((ch, i) => {
      const typed = want.indexOf(i) >= 0 && want.indexOf(i) < at, auto = want.indexOf(i) < 0 && i < (cur ?? chars.length);
      const cls = 'k-ch' + (i === cur ? ' here' + (wrongFlash ? ' oops' : '') : '') + (typed || auto ? ' done' : '') + (ch === '\n' ? ' nl' : ch === ' ' ? ' sp' : '');
      return h('span', { class: cls }, ch === '\n' ? '⏎\n' : ch);
    }));
    const s = score(events, text);
    stats.replaceChildren(
      h('span', {}, h('b', {}, events.length ? s.wpm : '—'), ' wpm'),
      h('span', {}, h('b', {}, s.accuracy), '% right'),
      h('span', {}, h('b', {}, at), ' / ', want.length));
    // the keyboard: the next key lit in its finger's colour, and the shift to hold
    const next = cur != null ? chars[cur] : null, k = next != null ? keyOf(next) : null;
    kb.replaceChildren(...ROWS.map((row, r) => h('div', { class: 'k-row r' + r },
      r === 3 ? h('span', { class: 'k-key wide' + (k && k.shift && k.finger >= 4 ? ' lit' : ''), style: litStyle(k && k.shift && k.finger >= 4 ? 0 : -1) }, 'shift') : null,
      row.map(([a, b], c) => {
        const on = k && k.row === r && k.col === c;
        return h('span', { class: 'k-key' + (on ? ' lit' : ''), style: litStyle(on ? k.finger : -1) }, h('small', {}, b), a);
      }),
      r === 2 ? h('span', { class: 'k-key wide' + (k && k.enter ? ' lit' : ''), style: litStyle(k && k.enter ? 7 : -1) }, 'return') : null,
      r === 3 ? h('span', { class: 'k-key wide' + (k && k.shift && k.finger <= 3 ? ' lit' : ''), style: litStyle(k && k.shift && k.finger <= 3 ? 7 : -1) }, 'shift') : null)),
      h('div', { class: 'k-row' }, h('span', { class: 'k-key space' + (k && k.finger === 8 ? ' lit' : ''), style: litStyle(k && k.finger === 8 ? 8 : -1) }, 'space')));
    hint.textContent = !text ? '' : next == null ? 'done' : document.activeElement !== target ? 'click the text, then type' :
      (k ? `${FINGER_NAMES[k.finger]}${k.shift ? ' + shift (other hand)' : ''}` : '');
  }
  const litStyle = f => f < 0 ? null : { '--fc': FINGER_COLORS[f] };

  function finish() {
    last = Object.assign(score(events, text), { ok: true });
    const d = progress.data.keys || (progress.data.keys = { chars: {}, runs: [], best: 0 });
    d.chars = learn(d.chars, events);
    d.runs = (d.runs || []).concat([{ day: new Date().toISOString().slice(0, 10), wpm: last.wpm, acc: last.accuracy }]).slice(-120);
    const pb = last.wpm > (d.best || 0) && last.accuracy >= 90;
    if (pb) d.best = last.wpm;
    progress.today(); progress.save();
    summary.replaceChildren(h('div', { class: 'keys-done' },
      h('b', {}, `${last.wpm} wpm`), ` · ${last.accuracy}% right · ${last.seconds} s`, pb ? h('span', { class: 'chip done' }, 'your best') : null));
    if (!audio.muted) celebrate(summary);
    ctx.report && ctx.report(last);
  }

  target.addEventListener('keydown', e => {
    if (e.metaKey || e.ctrlKey || e.altKey || !text || at >= want.length) return;
    let ch = e.key === 'Enter' ? '\n' : e.key === 'Backspace' ? '\b' : e.key === 'Tab' ? null : e.key.length === 1 ? e.key : null;
    if (e.key === 'Tab') { e.preventDefault(); return; }
    if (ch == null) return;
    e.preventDefault();
    const w = text[want[at]];
    events.push({ ch, want: w, t: performance.now() });
    if (ch === '\b') return;
    if (ch === w) { at++; wrongFlash = 0; }
    else { wrongFlash = 1; if (!audio.muted) audio.tone(140, 0.05, { type: 'square', gain: 0.05 }); }
    draw();
    if (at >= want.length) finish();
  });
  target.addEventListener('focus', draw);
  target.addEventListener('blur', draw);

  return {
    ownsEditor: true, noRun: true,
    load(t) { text = String(t || '').replace(/\s+$/, ''); reset(); setTimeout(() => target.focus(), 60); },
    code() { return text; },
    async run(code) {
      // the self-test types the text perfectly at 40 words a minute
      if (audio.muted && !events.length) {
        if (code != null && code !== text) this.load(code);
        let t = 0;
        for (const i of want) { events.push({ ch: text[i], want: text[i], t }); t += 300; }
        at = want.length; last = Object.assign(score(events, text), { ok: true });
        return last;
      }
      if (last) return Object.assign({}, last, { output: `${last.wpm} wpm, ${last.accuracy}% right` });
      target.focus();
      return { ok: false, error: 'type the text to the end first: click it and go' };
    },
    stop() {}, destroy() {},
  };
}

/** a plain editor step: run gives back the code so the check can look at it */
export function textBench(el, ww) {
  const { h } = ww;
  const rows = [['⌘↩', 'run'], ['tab', 'take the word offered (or a shape: for, fn, if)'], ['↑ ↓', 'choose in the list'], ['esc', 'close the list'],
    ['⌘/', 'comment the lines'], ['⌘D', 'duplicate the line'], ['⌥↑ ⌥↓', 'move lines'], ['⌘] ⌘[', 'indent, outdent'], ['⌘Z', 'undo (all of the above too)']];
  el.replaceChildren(h('div', { class: 'panel-title' }, 'the editor\'s keys'),
    h('table', { class: 'keys-cheat' }, rows.map(([k, what]) => h('tr', {}, h('td', {}, h('kbd', {}, k)), h('td', {}, what)))));
  return { async run(code) { return { ok: true, code, output: 'checked' }; }, stop() {}, destroy() {} };
}

/** the track page's panel: your best, your last runs, your weakest keys */
export function keysPanel(ww, weakest) {
  const { h, progress } = ww;
  const d = progress.data.keys || { chars: {}, runs: [], best: 0 };
  const runs = (d.runs || []).slice(-30);
  const max = Math.max(30, ...runs.map(r => r.wpm));
  const weak = weakest(d.chars || {}, 10);
  return h('div', { class: 'keys-panel' },
    h('div', {}, h('div', { class: 'panel-title' }, 'your best'), h('div', { class: 'keys-big' }, d.best ? d.best + ' wpm' : '—')),
    h('div', { class: 'keys-spark' }, h('div', { class: 'panel-title' }, 'the last ' + runs.length + ' runs'),
      h('div', { class: 'keys-bars' }, runs.map(r => h('i', { title: `${r.wpm} wpm, ${r.acc}%`, style: { height: (r.wpm / max * 100) + '%', opacity: r.acc >= 95 ? 1 : r.acc >= 85 ? 0.7 : 0.4 } })))),
    h('div', {}, h('div', { class: 'panel-title' }, 'keys to practise'),
      h('div', { class: 'keys-weak' }, weak.length ? weak.map(k => h('kbd', {}, k === '\n' ? '⏎' : k)) : 'type a few drills first')));
}
