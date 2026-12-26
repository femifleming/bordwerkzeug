// Two benches: a terminal you type at, and a runner for the script in the editor.
import { Desk, runScript } from './desk.js';

export function termBench(el, ww, ctx) {
  const { h } = ww;
  let desk, step = null, box = {}, at = 0, stash = '', tabs = 0;
  const log = h('pre', { class: 'sh-log' });
  const ps = h('span', { class: 'sh-ps' });
  const input = h('input', { class: 'sh-in', spellcheck: 'false', autocomplete: 'off',
    autocapitalize: 'off', 'aria-label': 'terminal line' });
  const screen = h('div', { class: 'sh-screen', onclick: () => { if (!String(getSelection())) input.focus(); } },
    log, h('div', { class: 'sh-row' }, ps, input));
  const goal = h('div', { class: 'sh-goal' });
  const list = h('div', { class: 'sh-list' });
  el.replaceChildren(h('div', { class: 'sh-bench' },
    h('div', { class: 'sh-top' }, h('span', { class: 'panel-title' }, 'a pretend computer'),
      h('button', { class: 'btn ghost', onclick: () => { reset(); input.focus(); } }, 'start over')),
    screen, list, goal));

  function draw() {
    const me = desk.me;
    log.replaceChildren(...me.tty.out.map(o => h('span', { class: 'sh-' + o.k }, o.s)));
    ps.textContent = me.state === 'busy' || me.state === 'key' ? '' : me.prompt;
    screen.scrollTop = screen.scrollHeight;
  }
  function reset() {
    desk = new Desk(box); at = 0; input.value = ''; goal.textContent = ''; list.textContent = ''; draw();
  }
  async function report(quiet) {
    const state = desk.state();
    if (step && step.check) {
      let v; try { v = await step.check(state, ctx); } catch (e) { v = 'not yet'; }
      goal.className = 'sh-goal' + (v === true ? ' ok' : '');
      if (!quiet) goal.innerHTML = v === true ? 'done' : 'not yet: ' + v;
    }
    if (ctx.report) ctx.report(state);
  }
  function enter() {
    const line = input.value; input.value = ''; list.textContent = ''; at = 0;
    if (desk.me.state === 'ended') return reset();
    desk.send(line); desk.me.tick(100); desk.close(); draw();
    if (desk.me.state === 'prompt') report();
  }
  function tab() {
    const c = desk.me.complete(input.value.slice(0, input.selectionStart));
    if (!c || !c.list.length) return;
    const rest = input.value.slice(input.selectionStart);
    const one = c.list.length === 1;
    const word = one ? c.list[0].text + (c.list[0].end || '') : c.common;
    if (one || word.length > c.raw.length) input.value = input.value.slice(0, c.from) + word + rest;
    else if (tabs > 1) list.textContent = c.list.map(x => x.show).join('   ');
  }
  input.addEventListener('keydown', e => {
    if (e.metaKey || e.altKey) return;
    const st = desk.me.state;
    tabs = e.key === 'Tab' ? tabs + 1 : 0;
    if (e.ctrlKey) {
      const k = e.key.toLowerCase();
      if (k === 'l') { desk.me.tty.out.length = 0; draw(); }
      else if ('czd'.includes(k)) {
        desk.press('C-' + k, input.value); if (k !== 'd') input.value = '';
        draw(); report();
      } else return;
    } else if (st === 'key') { desk.press(e.key); draw(); }
    else if (e.key === 'Enter') enter();
    else if (e.key === 'Tab') tab();
    else if (e.key === 'ArrowUp' || e.key === 'ArrowDown') {
      const past = desk.me.history;
      if (!at) stash = input.value;
      at = Math.max(0, Math.min(past.length, at + (e.key === 'ArrowUp' ? 1 : -1)));
      input.value = at ? past[past.length - at] : stash;
    } else return;
    e.preventDefault(); e.stopPropagation();
  });
  // the machine's clock runs while the bench is on screen
  const timer = setInterval(() => {
    if (!desk) return;
    const me = desk.me, before = me.state, size = () => me.tty.out.reduce((n, o) => n + o.s.length, 0), was = size();
    me.tick(200); desk.close();
    if (me.state === before && size() === was) return;
    draw();
    if (before === 'busy' && me.state === 'prompt') report();
  }, 200);

  return {
    ownsEditor: true, noRun: true,
    step(s) { step = s || null; box = (s && s.box) || {}; reset(); },
    load(text) { reset(); desk.play(text || ''); draw(); report(); },
    code() { return desk.typed.join('\n'); },
    async run() { return desk.state(); },
    stop() {}, destroy() { clearInterval(timer); },
  };
}

export function scriptBench(el, ww) {
  const { h } = ww;
  const files = h('pre', { class: 'sh-log sh-screen' });
  let step = null;
  el.replaceChildren(h('div', { class: 'sh-bench' },
    h('div', { class: 'sh-top' }, h('span', { class: 'panel-title' }, 'a fresh pretend computer on every run')),
    files));
  const show = () => {
    const go = (step && step.go) || ['./tool.sh'];
    files.textContent = 'run saves your text as ~/tool.sh and types:\n\n' + go.map(l => '$ ' + l).join('\n');
  };
  return {
    step(s) { step = s || null; show(); },
    async run(code, s) {
      const r = runScript(code, s || step || {});
      files.textContent = r.output;
      return r;
    },
    stop() {}, destroy() {},
  };
}
