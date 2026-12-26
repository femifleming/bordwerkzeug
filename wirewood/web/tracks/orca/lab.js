// The lab: runs the learner's JavaScript, finds the functions they wrote, and lets each step test them
// (step.probe) against the reference engine. It also gives their code a few things to use:
//
//   print(...)                      show something in the console
//   play(channel, note, frames)     play a MIDI note (channel 9 is drums)
//   save(name, text)                save a text file into ~/Documents/Wirewood/<track>/
//   screen                          a <div> on the bench that's theirs to draw into
//   style(css)                      CSS for the screen (their own classes)
//   step.api                        extra functions a step hands to their code (the reference engine)
//   step.kit                        code loaded above theirs: what earlier steps built (shown folded)
//   setInterval / setTimeout ...    the usual ones (stopped when you press stop or leave)
//
// A step can say:
//   probe(fns, lab) -> [{ name, ok, why }]     tests; the first failing why becomes "not yet"
//   live: { patch, bpm }                        afterwards, run their engine on this patch, drawn and heard
//   screen: true                                show the screen (and send it key presses)

export function labBench(el, ww, ctx, { names = [], title = 'the bench: your code, tested', extra = null, screenAlways = false } = {}) {
  const { h, audio, mtof } = ww;
  const screen = h('div', { class: 'lab-screen', tabindex: '0' });
  const sheet = h('style');
  const film = h('div', { class: 'lab-film' });
  const tests = h('div', { class: 'lab-tests' });
  const extraEl = h('div', { class: 'lab-extra' });
  const kitCode = h('pre', { class: 'lab-c-out' });
  const kitEl = h('details', { style: { display: 'none' } }, h('summary', {}, 'the code loaded above yours'), kitCode);
  let ttl;
  el.replaceChildren(h('div', { class: 'lab' },
    h('div', { class: 'panel-title' }, title), sheet, screen, film, ttl = h('div', { class: 'panel-title lab-tt' }, 'tests'), tests, extraEl, kitEl));
  const ext = extra ? extra(extraEl, ww) : null;
  let timers = new Set(), fns = null, quiet = false, played = [], saved = [], filmTimer = 0, live = 0, keyHandler = null, step = {};

  const T = {
    setInterval: (f, ms) => { const id = setInterval(() => { try { f(); } catch (e) { report(e); } }, Math.max(10, +ms || 0)); timers.add(id); return id; },
    setTimeout: (f, ms) => { const id = setTimeout(() => { timers.delete(id); try { f(); } catch (e) { report(e); } }, +ms || 0); timers.add(id); return id; },
    clearInterval: id => { clearInterval(id); timers.delete(id); },
    clearTimeout: id => { clearTimeout(id); timers.delete(id); },
  };
  function report(e) { ctx.print && ctx.print('\n✗ ' + (e && e.message || e)); stopTimers(); }
  function stopTimers() { for (const id of timers) { clearInterval(id); clearTimeout(id); } timers.clear(); clearInterval(live); live = 0; }

  function play(channel, note, frames = 1) {
    channel = +channel || 0; note = +note; frames = +frames || 1;
    played.push({ channel, note, frames });
    if (quiet || audio.muted || !(note >= 0)) return;
    if (channel === 9) audio.hit(note % 12 === 0 ? 'kick' : note % 12 === 2 ? 'snare' : 'hat');
    else audio.tone(mtof(note), Math.min(2, frames * 0.11), { type: ['triangle', 'square', 'sawtooth', 'sine'][channel % 4], gain: channel % 4 === 1 || channel % 4 === 2 ? 0.08 : 0.25 });
  }
  function save(name, text) {
    saved.push({ name: String(name), text: String(text) });
    if (quiet || audio.muted) return Promise.resolve({ ok: true, path: '(not saved during a check)' });
    return ww.api('file.save', { name: (ctx.track ? ctx.track.id : 'lab') + '/' + name, text: String(text) });
  }
  const style = css => { sheet.textContent = String(css); };

  /** run their code and hand back what it defined (getters, so changing variables stay live) */
  function load(code, prints) {
    const api = { print: (...a) => prints.push(a.map(x => typeof x === 'object' ? JSON.stringify(x) : String(x)).join(' ')), play, save, screen, style, ...T, ...step.api };
    if (step.kit) code = step.kit + '\n' + code;
    const body = '"use strict";\n' + code + '\n;return {' + names.map(n => `get ${n}() { return typeof ${n} === 'undefined' ? undefined : ${n} }`).join(',\n') + '}';
    const f = new Function(...Object.keys(api), body);
    return f(...Object.values(api));
  }
  const lineOf = e => { const n = rawLine(e) - (step.kit ? step.kit.split('\n').length : 0); return n > 0 ? n : undefined; };
  const rawLine = e => { if (e && e.line > 3) return e.line - 3; const m = String(e && e.stack || '').match(/<anonymous>:(\d+)/) || String(e && e.stack || '').match(/:(\d+):\d+\)?\s*$/m); const n = m ? +m[1] - 3 : 0; return n > 0 ? n : 0; };

  function showTests(list) {
    tests.replaceChildren(...list.map(t => h('div', { class: 'lab-test ' + (t.ok ? 'ok' : 'no') }, h('b', {}, t.ok ? '✓' : '✗'), h('span', { html: t.name }), !t.ok && t.why ? h('i', { html: t.why }) : null)));
    ttl.style.display = list.length ? '' : 'none';
  }
  /** frames side by side: [{ label, frames: [text, ...] }], animated */
  function showFilm(reels, { fps = 6, mark = null } = {}) {
    clearInterval(filmTimer);
    if (!reels || !reels.length) { film.replaceChildren(); return; }
    const pres = reels.map(r => h('pre', { class: 'lab-grid' }));
    const caps = reels.map(r => h('div', { class: 'lab-cap' }, r.label));
    const fEl = h('div', { class: 'lab-f' });
    film.replaceChildren(h('div', { class: 'lab-reels' }, reels.map((r, i) => h('div', { class: 'lab-reel' + (r.bad ? ' bad' : '') }, caps[i], pres[i]))), fEl);
    const n = Math.max(...reels.map(r => r.frames.length));
    let k = mark ? mark.frame : 0;
    const paint = () => {
      reels.forEach((r, i) => {
        const t = r.frames[Math.min(k, r.frames.length - 1)] || '';
        pres[i].innerHTML = paintGrid(t, mark && mark.frame === k && r.bad ? mark : null);
      });
      fEl.textContent = 'frame ' + k;
      k = (k + 1) % n;
    };
    paint();
    if (n > 1 && !mark) filmTimer = setInterval(paint, 1000 / fps);   // a mistake stays still, on its frame
  }

  async function startLive(spec) {
    if (!fns || !fns.frame || !fns.load) return;
    try { fns.load(spec.patch); } catch (e) { report(e); return; }
    let f = 0;
    const tick = () => {
      try {
        fns.frame(f++);
        if (fns.draw && step.screen) fns.draw(screen); else showFilm([{ label: 'your engine, live', frames: [fns.toText ? fns.toText() : ''] }]);
      } catch (e) { report(e); }
    };
    clearInterval(live);
    live = setInterval(tick, 60000 / (spec.bpm || 120) / 4);
  }

  screen.addEventListener('keydown', e => {
    if (!fns || !fns.key || e.metaKey || e.ctrlKey) return;
    e.preventDefault();
    try { fns.key({ key: e.key, shiftKey: e.shiftKey }); fns.draw && fns.draw(screen); } catch (err) { report(err); }
  });
  screen.addEventListener('mousedown', () => setTimeout(() => screen.focus(), 0));

  const lab = {
    get played() { return played; }, get saved() { return saved; }, screen,
    quietly(f) { quiet = true; try { return f(); } finally { quiet = false; } },
    wait: ms => new Promise(r => setTimeout(r, ms)),
    film: showFilm,
  };

  return {
    step(s) { step = s || {}; kitCode.textContent = step.kit || ''; kitEl.style.display = step.kit ? '' : 'none'; kitEl.open = false; screen.style.display = step.screen || screenAlways ? '' : 'none'; film.replaceChildren(); tests.replaceChildren(); ext && ext.reset && ext.reset();
      if (/[?&]run=1/.test(location.hash)) setTimeout(() => { const b = el.closest('.lesson') && el.closest('.lesson').querySelector('.btn.run'); b && b.click(); }, 400);   // screenshots
    },
    async run(code, s = {}) {
      step = s; stopTimers(); clearInterval(filmTimer); audio.stopAll(); ext && ext.stop && ext.stop();
      screen.style.display = s.screen || screenAlways ? '' : 'none';
      screen.replaceChildren(); sheet.textContent = '';
      const prints = []; played = []; saved = [];
      try { fns = load(code, prints); }
      catch (e) { return { ok: false, error: friendly(e), line: lineOf(e), prints, output: prints.join('\n') }; }
      let list = [];
      if (s.probe) {
        try { list = (await s.probe(fns, lab, ext)) || []; }
        catch (e) { list = [{ name: 'running your code', ok: false, why: friendly(e) }]; }
      }
      showTests(list);
      const fail = list.find(t => !t.ok);
      if (ext && ext.attach) ext.attach(fns, s, !!fail);
      if (s.live && s.live.patch && !fail) startLive(s.live);
      if (s.screen && fns.draw && !s.live) { try { fns.draw(screen); } catch (e) { report(e); } }
      const passed = list.filter(t => t.ok).length;
      const out = prints.concat(list.length ? [`${passed} of ${list.length} tests pass`] : []);
      return { ok: true, fns, tests: list, fail: fail ? (fail.why ? fail.name + ": " + fail.why : fail.name) : null, prints, played, saved, output: out.join('\n') };
    },
    stop() { stopTimers(); clearInterval(filmTimer); ext && ext.stop && ext.stop(); },
    destroy() { stopTimers(); clearInterval(filmTimer); ext && ext.stop && ext.stop(); },
  };
}

/** a grid as HTML, Orca-ish: operators lit, bangs bright; mark = { x, y } draws a red box */
export function paintGrid(text, mark = null) {
  return String(text).split('\n').map((row, y) => [...row].map((g, x) => {
    const cls = g === '*' ? 'b' : /[A-Z:]/.test(g) ? 'o' : g === '.' ? 'e' : 'v';
    const m = mark && mark.x === x && mark.y === y ? ' m' : '';
    return `<span class="${cls}${m}">${g === '<' ? '&lt;' : g === '&' ? '&amp;' : g}</span>`;
  }).join('')).join('\n');
}

/** every step that tests something: true, or the first thing that's wrong */
export const passes = r => r.ok === false ? (r.error ? 'Fix the error first: ' + r.error : 'That didn\'t run.') : r.fail ? r.fail : true;

export function friendly(e) {
  const m = String(e && e.message || e);
  const v = m.match(/Can't find variable: (\w+)/) || m.match(/(\w+) is not defined/);
  if (v) return `I don't know "${v[1]}". Is it spelled the same everywhere (capitals count)? Did you make it with let, const or function first?`;
  if (/Unexpected end of script|Unexpected end of input/.test(m)) return 'The code stops in the middle: is a ( { or " missing its partner?';
  if (/is not a function/.test(m)) return m + ': check the spelling, and that you wrote that function';
  if (/Unexpected token|Unexpected identifier|SyntaxError/.test(m)) return 'JavaScript can\'t read something here: ' + m;
  return m;
}

/** the C bench: compiles and runs a C program on this Mac (clang), and lets the step compare what it printed */
export function cBench(el, ww, ctx) {
  const { h } = ww;
  const out = h('pre', { class: 'lab-c-out' });
  const tests = h('div', { class: 'lab-tests' });
  const ttl = h('div', { class: 'panel-title lab-tt', style: { display: 'none' } }, 'tests');
  el.replaceChildren(h('div', { class: 'lab' }, h('div', { class: 'panel-title' }, 'what your C program printed'), out, ttl, tests));
  return {
    step() { out.textContent = ''; tests.replaceChildren(); ttl.style.display = 'none'; },
    async run(code, s = {}) {
      out.textContent = 'compiling with clang…';
      const r = await ww.api('c.run', { code, lang: 'c', mode: 'main', seconds: 5 });
      if (!r.ok && r.stage === 'compile') {
        const m = /main\.c:(\d+):\d+: (?:fatal )?error: (.*)/.exec(r.errors || '');
        out.textContent = r.errors || r.error || 'it didn\'t compile';
        return { ok: false, error: m ? m[2] : (r.error || 'it didn\'t compile'), line: m ? +m[1] : undefined, output: '' };
      }
      const stdout = r.stdout || '';
      out.textContent = stdout || '(nothing printed)';
      if (!r.ok) return { ok: false, error: r.timedOut ? 'it ran too long (a loop that never ends?)' : 'the program stopped with an error ' + (r.stderr || r.status || r.error || ''), stdout, output: stdout };
      const list = s.probe ? s.probe(stdout) : [];
      tests.replaceChildren(...list.map(t => h('div', { class: 'lab-test ' + (t.ok ? 'ok' : 'no') }, h('b', {}, t.ok ? '✓' : '✗'), h('span', { html: t.name }), !t.ok && t.why ? h('i', { html: t.why }) : null)));
      ttl.style.display = list.length ? '' : 'none';
      const fail = list.find(t => !t.ok);
      return { ok: true, stdout, tests: list, fail: fail ? (fail.why || fail.name) : null, output: stdout };
    },
  };
}
