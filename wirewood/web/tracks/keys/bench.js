// The drill bench: a line of real code to type, a Mac keyboard that shows the next key and the
// finger for it, and your speed and accuracy as you go. A wrong key doesn't move you on: you
// press the right one (that's what builds accuracy). Spaces at the start of a line are typed for you.
import { keyOf, ROWS, FINGER_NAMES, score, learn, toType } from './drill.js';
import { steadiness, learnPairs, slowest, averagePair, pairDrill, level } from './rhythm.js';

const FINGER_COLORS = ['#e8875f', '#f2c46a', '#8fc7a0', '#7fb2e5', '#b9a6f2', '#7fb2e5', '#8fc7a0', '#f2c46a', '#d4d4d4'];

export function drillBench(el, ww, ctx) {
  const { h, progress, audio, celebrate } = ww;
  let text = '', want = [], at = 0, events = [], last = null, wrongFlash = 0;
  // a step may ask for more with `drill: { ... }` (the deep chapter does):
  //   clock: seconds   show a clock running towards a limit        blind: true   no keyboard picture
  //   rhythm: true     show steadiness and the slowest pairs       fromPairs: [lines]   build the text from your slowest pairs
  let opt = {}, theStep = null, ticker = 0;
  const clock = h('span', { class: 'keys-clock' });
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
    at = 0; events = []; last = null; summary.replaceChildren(); plan(); stopClock(); draw();
    target.scrollTop = 0;
    if (focus) target.focus();
  }
  const mmss = s => Math.floor(s / 60) + ':' + String(Math.floor(s % 60)).padStart(2, '0');
  function drawClock() {
    if (!opt.clock) { clock.textContent = ''; return; }
    const now = events.length ? ((ticker ? performance.now() : events[events.length - 1].t) - events[0].t) / 1000 : 0;
    clock.textContent = `${mmss(now)} / ${mmss(opt.clock)}`;
    clock.classList.toggle('over', now > opt.clock);
  }
  function startClock() { if (opt.clock && !ticker) ticker = setInterval(drawClock, 250); }
  function stopClock() { clearInterval(ticker); ticker = 0; }
  /** everything a check can read about a run: score() plus rhythm */
  function measure() {
    const r = steadiness(events), pairs = learnPairs({}, events);
    let slow = slowest(pairs, 3, 2);                             // pairs typed twice or more say more than a one-off
    if (slow.length < 3) slow = slowest(pairs, 3, 1);
    return Object.assign(score(events, text), { ok: true, steady: r.steady, beat: r.median, slow });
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
      h('span', {}, h('b', {}, at), ' / ', want.length), clock);
    drawClock();
    target.classList.toggle('long', text.split('\n').length > 7);
    const here = target.querySelector('.here');                 // a long text scrolls with you
    if (here && target.scrollHeight > target.clientHeight) target.scrollTop = Math.max(0, here.offsetTop - target.offsetTop - target.clientHeight / 2);
    kb.style.display = hint.style.display = opt.blind ? 'none' : '';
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

  const showPair = p => [...p].map(c => c === ' ' ? '␣' : c).join('');
  function finish() {
    stopClock();
    last = measure();
    const d = progress.data.keys || (progress.data.keys = { chars: {}, runs: [], best: 0 });
    d.chars = learn(d.chars, events);
    d.pairs = learnPairs(d.pairs || {}, events);
    d.runs = (d.runs || []).concat([{ day: new Date().toISOString().slice(0, 10), wpm: last.wpm, acc: last.accuracy, steady: last.steady }]).slice(-120);
    const pb = last.wpm > (d.best || 0) && last.accuracy >= 90;
    if (pb) d.best = last.wpm;
    progress.today(); progress.save();
    summary.replaceChildren(h('div', { class: 'keys-done' },
      h('b', {}, `${last.wpm} wpm`), ` · ${last.accuracy}% right · ${last.seconds} s`, pb ? h('span', { class: 'chip done' }, 'your best') : null));
    if (opt.rhythm) summary.append(h('div', { class: 'keys-rhythm' },
      h('span', {}, 'steadiness ', h('b', {}, last.steady + '%'), ` (your beat: a key every ${last.beat} ms)`),
      h('span', {}, 'pace: ', h('b', {}, level(last.wpm))),
      last.slow.length ? h('span', {}, 'slowest pairs this run: ', last.slow.map(([p, ms]) => [h('kbd', {}, showPair(p)), ` ${ms} ms `])) : null));
    // say why a run didn't pass (the lesson runner stays quiet about a result a bench reports by itself)
    let verdict = true;
    try { if (theStep && theStep.check) verdict = theStep.check(last, ctx); } catch (e) { verdict = true; }
    if (typeof verdict === 'string') summary.append(h('div', { class: 'keys-notyet' }, 'not yet: ' + verdict));
    else if (!audio.muted) celebrate(summary);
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
    startClock();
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
    step(s) { theStep = s || null; opt = (s && s.drill) || {}; },
    load(t) {
      text = String(t || '').replace(/\s+$/, '');
      const mine = opt.fromPairs ? pairDrill((progress.data.keys || {}).pairs, opt.fromPairs) : '';   // your own slow pairs, once there are some
      if (mine) text = mine;
      reset();
      if (opt.fromPairs) summary.replaceChildren(h('div', { class: 'keys-rhythm' }, mine
        ? h('span', {}, 'chosen for your slowest pairs: ', slowest((progress.data.keys || {}).pairs, 6).map(([p, ms]) => [h('kbd', {}, showPair(p)), ` ${ms} ms `]))
        : h('span', {}, 'no pair has been typed three times yet, so this is a starter text: finish a few drills and come back')));
      setTimeout(() => target.focus(), 60);
    },
    code() { return text; },
    async run(code) {
      // the self-test types the text perfectly at 40 words a minute
      if (audio.muted && !events.length) {
        if (code != null && code !== text) this.load(code);
        let t = 0;
        for (const i of want) { events.push({ ch: text[i], want: text[i], t }); t += 300; }
        at = want.length; last = measure();
        return last;
      }
      if (last) return Object.assign({}, last, { output: `${last.wpm} wpm, ${last.accuracy}% right` });
      target.focus();
      return { ok: false, error: 'type the text to the end first: click it and go' };
    },
    stop() { stopClock(); }, destroy() { stopClock(); },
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
  const slow = slowest(d.pairs || {}, 8), avg = averagePair(d.pairs || {});
  const steady = (d.runs || []).slice(-10).map(r => r.steady).filter(x => x != null);
  return h('div', { class: 'keys-panel' },
    h('div', {}, h('div', { class: 'panel-title' }, 'your best'), h('div', { class: 'keys-big' }, d.best ? d.best + ' wpm' : '—')),
    h('div', { class: 'keys-spark' }, h('div', { class: 'panel-title' }, 'the last ' + runs.length + ' runs'),
      h('div', { class: 'keys-bars' }, runs.map(r => h('i', { title: `${r.wpm} wpm, ${r.acc}%`, style: { height: (r.wpm / max * 100) + '%', opacity: r.acc >= 95 ? 1 : r.acc >= 85 ? 0.7 : 0.4 } })))),
    h('div', {}, h('div', { class: 'panel-title' }, 'keys to practise'),
      h('div', { class: 'keys-weak' }, weak.length ? weak.map(k => h('kbd', {}, k === '\n' ? '⏎' : k)) : 'type a few drills first')),
    h('div', { class: 'keys-pairs' }, h('div', { class: 'panel-title' }, 'your slowest pairs' + (avg ? ` (your average pair: ${avg} ms)` : '')),
      h('div', { class: 'keys-weak' }, slow.length ? slow.map(([p, ms]) => h('span', {}, h('kbd', {}, [...p].map(c => c === ' ' ? '␣' : c).join('')), ` ${ms} ms`)) : 'two keys in a row, timed: they show up here after a few drills',
        steady.length ? h('span', { class: 'keys-steady' }, `steadiness, last ${steady.length} runs: ${Math.round(steady.reduce((a, b) => a + b, 0) / steady.length)}%`) : null)));
}
