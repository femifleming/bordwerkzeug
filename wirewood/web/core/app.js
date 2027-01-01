// Wirewood's pages. The address after # says which one: #/ the rack, #/track/orca, #/learn/orca/2,
// #/play/orca, #/today, #/selftest. Each page is a function that fills <main>.
import ww, { h, api, audio, progress, toast, celebrate } from './ww.js';
import { editor, addLanguage, paint } from './editor.js';
import { figure } from './fig.js';
import { applyLook, flipLook, groundOf, lookPage } from './look.js';
import { TRACKS } from '../tracks/index.js';
import { route as layRoute, stopsOf } from './path.js';
import { scramble, typewriter, rise, grow, countTo, blockwipe } from './motion.js';

const main = document.querySelector('main');
let tracks = [];                 // the loaded track modules, in order
let stages = [];                 // the route: core/path.js laid over the loaded tracks
let current = null;              // what the page has running (to stop it when we leave)

// ------------------------------------------------------------------ loading the tracks

async function loadTracks() {
  const loaded = await Promise.all(TRACKS.map(async id => {
    try {
      const m = await import(`../tracks/${id}/track.js`);
      const t = m.default; t.color = t.color || '#c8bfa9';
      for (const [name, def] of Object.entries(t.languages || {})) Array.isArray(def) ? addLanguage(name, def) : addLanguage(name, def.rules || [], def);   // rules, or { rules, words, snippets, comment, pairs }
      if (t.css) document.head.append(h('link', { rel: 'stylesheet', href: t.css }));   // a module's own look
      return t;
    } catch (e) {
      console.error('track', id, e);
      return { id, name: id, broken: String(e && e.stack || e), color: '#a39a86', lessons: [], benches: {} };
    }
  }));
  stages = layRoute(loaded);
  tracks = [...new Set(stopsOf(stages).map(s => s.track))];        // in the order the route meets them
}
const track = id => tracks.find(t => t.id === id);

// ------------------------------------------------------------------ the top bar

function topbar() {
  const sparks = h('span', { class: 'sparks', title: 'sparks: one for every step, five for every lesson' }, '✦ ' + progress.data.sparks);
  const streak = progress.streak();
  const streakEl = h('span', { class: 'streak' + (streak ? ' on' : ''), title: 'days in a row' }, (streak ? '◉ ' : '○ ') + streak + (streak === 1 ? ' day' : ' days'));
  progress.onChange(() => {
    sparks.textContent = '✦ ' + progress.data.sparks;
    const n = progress.streak();
    streakEl.className = 'streak' + (n ? ' on' : ''); streakEl.textContent = (n ? '◉ ' : '○ ') + n + (n === 1 ? ' day' : ' days');
  });
  return h('header', {
      class: 'top',
      // floating window (no title bar): an empty part of the bar moves the window, a double press toggles full screen
      onmousedown: e => {
        if (e.button !== 0 || e.target.closest('a,button,input,select,textarea')) return;
        e.preventDefault(); api(e.detail >= 2 ? 'window.zoom' : 'window.drag');
      },
    },
    h('a', { href: '#/', class: 'brand' }, 'Wirewood'),
    h('nav', {},
      h('a', { href: '#/' }, 'the route'),
      h('a', { href: '#/today' }, "today's patch"),
      h('a', { href: '#/warmup' }, 'warm-up'),
      h('a', { href: '#/files' }, 'my files'),
      h('a', { href: '#/colours' }, 'colours')),
    h('div', { class: 'meters' },
      streakEl,
      sparks,
      h('span', { class: 'pager' }, '1/4')),
    h('i', { class: 'hline' }));
}

// the strip along the bottom: where you are, how far you are, which Wirewood this is
function footbar() {
  const where = h('span', { class: 'f-left' }), counts = h('span', { class: 'f-mid' });
  const tally = () => {
    const total = tracks.reduce((n, t) => n + t.lessons.length, 0), done = tracks.reduce((n, t) => n + lessonsDone(t), 0);
    counts.replaceChildren(`${tracks.length} modules  ${total} lessons  `, h('b', {}, `${done} done`));
  };
  progress.onChange(tally); tally();
  const bar = h('footer', { class: 'foot' }, where, counts, h('span', { class: 'f-right' }, 'Wirewood ' + (globalThis.WIREWOOD_VERSION || '')));
  bar.show = () => { where.textContent = (location.hash.split('?')[0] || '#/'); tally(); };
  return bar;
}

// which tab is lit, the counter beside it, and the line under the bar that slides to it
const TABS = { rack: 1, track: 1, learn: 1, play: 1, today: 2, warmup: 3, files: 4, colours: 5 };
function chrome(page) {
  const n = TABS[page] || 0, links = [...document.querySelectorAll('header.top nav a')];
  links.forEach((a, i) => a.classList.toggle('on', i + 1 === n));
  const pager = document.querySelector('header.top .pager'), line = document.querySelector('header.top .hline');
  if (pager) pager.textContent = (n || '-') + '/' + links.length;
  if (line) { const a = links[n - 1]; line.style.left = (a ? a.offsetLeft : 0) + 'px'; line.style.width = (a ? a.offsetWidth : 0) + 'px'; }
  const foot = document.querySelector('footer.foot'); if (foot && foot.show) foot.show();
}

// ------------------------------------------------------------------ the route (home): stages, and in each the stops

const lessonsDone = t => t.lessons.filter(l => progress.isDone(t.id, l.id)).length;      // (a track or a stop)
const doneIn = s => s.lessons.filter(l => progress.isDone(s.id, l.id)).length;
const isDone = s => s.lessons.length > 0 && doneIn(s) === s.lessons.length;
const stopOf = (tid, lid) => stopsOf(stages).find(s => s.id === tid && s.lessons.some(l => l.id === lid));
const stopName = s => s.track.name + (s.part ? ' · ' + s.part : '');
const unmet = s => s.needs.filter(n => !isDone(n));

function nextLesson() {
  // carry on in the stop you were last in, then anything half done, then the first lesson on the route that isn't
  const open = (s, l) => !progress.isDone(s.id, l.id), last = progress.data.last && stopOf(progress.data.last.track, progress.data.last.lesson);
  if (last) {
    const at = last.lessons.findIndex(l => l.id === progress.data.last.lesson);
    for (const l of [...last.lessons.slice(at), ...last.lessons.slice(0, at)]) if (open(last, l)) return [last, l];
  }
  const all = stopsOf(stages);
  for (const s of all) for (const l of s.lessons) if (open(s, l) && progress.stepsDone(s.id, l.id) > 0) return [s, l];
  const from = last ? all.indexOf(last) + 1 : 0;                       // after a finished stop: the next one down the line, then back round
  for (const s of [...all.slice(from), ...all.slice(0, from)]) for (const l of s.lessons) if (open(s, l)) return [s, l];
  return null;
}

function stopEl(s, n, next) {
  const t = s.track, done = doneIn(s), late = done ? [] : unmet(s);
  return h('section', { class: 'module' + (t.broken ? ' broken' : '') + (next ? ' next' : '') + (s.lessons.length && done === s.lessons.length ? ' lit' : ''), style: { '--c': t.color, '--ink': t.ink || '#0a0a0a' } },
    h('span', { class: 'mod-no' }, String(n).padStart(2, '0')),
    h('div', { class: 'mod-glyph' }, t.glyph || t.name[0]),
    h('a', { class: 'mod-head', href: `#/track/${t.id}` + (s.part ? '?at=' + s.lessons[0].id : '') },
      h('div', { class: 'mod-name' }, t.name, s.part ? h('small', {}, s.part) : null),
      h('div', { class: 'mod-tag' }, t.broken ? 'this module didn\'t load' : s.part && s.chapters[0].note || t.tagline || '')),
    h('div', { class: 'leds' }, s.lessons.map(l =>
      h('a', { class: 'led' + (progress.isDone(t.id, l.id) ? ' lit' : progress.stepsDone(t.id, l.id) ? ' half' : ''), href: `#/learn/${t.id}/${l.id}`, title: l.title }))),
    h('div', { class: 'mod-count' }, `${done}/${s.lessons.length}`),
    h('div', { class: 'jacks' }, next ? h('span', { class: 'you' }, 'you are here') : late.length ? h('span', { class: 'after', title: 'leans on ' + late.map(stopName).join(', ') }, 'after ' + late[late.length - 1].track.name)
      : t.playground ? h('a', { class: 'jack', href: `#/play/${t.id}` }, 'play') : null));
}

function rackPage() {
  const nx = nextLesson();
  const total = tracks.reduce((n, t) => n + t.lessons.length, 0), done = tracks.reduce((n, t) => n + lessonsDone(t), 0);
  let n = 0;
  const big = h('b', {}, String(done)), name = nx && h('span', {}, nx[1].title);
  const heads = stages.map(s => {
    const all = s.stops.reduce((k, x) => k + x.lessons.length, 0), d = s.stops.reduce((k, x) => k + doneIn(x), 0);
    return { s, all, d, el: h('div', { class: 'stage' + (nx && nx[0].stage === s.n ? ' here' : ''), id: 'stage-' + s.id }, h('b', {}, String(s.n)), h('span', { class: 'stage-name' }, s.name), h('small', {}, s.note), h('i', {}, `${d}/${all}`)) };
  });
  const board = h('div', { class: 'rack' }, heads.map(({ s, el }) => h('div', { class: 'leg' }, el, s.stops.map(x => stopEl(x, ++n, !!nx && nx[0] === x)))));
  main.dataset.view = 'rack';
  main.replaceChildren(
    h('div', { class: 'rack-intro' },
      nx ? h('a', { class: 'big-go', href: `#/learn/${nx[0].id}/${nx[1].id}` },
        h('small', {}, (progress.stepsDone(nx[0].id, nx[1].id) ? 'carry on' : 'next up') + ' in ' + nx[0].track.name), name) : h('div', { class: 'big-go' }, h('span', {}, 'every lamp is lit')),
      h('div', { class: 'tally' }, big, `of ${total} lessons`),
      h('nav', { class: 'legs' }, heads.map(({ s, all, d, el }) => h('button', { class: nx && nx[0].stage === s.n ? 'here' : '', onclick: () => el.scrollIntoView({ block: 'start' }) },
        h('b', {}, String(s.n)), h('span', {}, s.name), h('i', { style: { '--p': all ? d / all : 0 } })))),
      h('p', {}, 'Each stop only uses what the stops before it taught. Nothing is locked: go anywhere.'),
      track('keys') && track('keys').lessons.length ? h('a', { class: 'warm', href: '#/warmup' }, 'warm up: type a minute') : null),
    board);
  const here = board.querySelector('.module.next');
  if (here) board.scrollTop = Math.max(0, here.offsetTop - board.offsetTop - 120);
  const seen = [...board.querySelectorAll('.module, .stage')].filter(e => { const y = e.offsetTop - board.offsetTop - board.scrollTop; return y > -40 && y < board.clientHeight; });
  rise(seen); seen.forEach((e, i) => { const w = e.querySelector('.stage-name'); if (w) scramble(w, w.textContent, { delay: i * 16 }); });
  if (name) scramble(name, nx[1].title);
  countTo(big, done);
}

// ------------------------------------------------------------------ a track's page

function trackPage(id) {
  const t = track(id);
  if (!t) return rackPage();
  const mine = stopsOf(stages).filter(s => s.id === t.id), needs = [...new Set(mine.flatMap(s => s.needs.filter(n => n.id !== t.id)))];
  main.dataset.view = 'track';
  main.replaceChildren(h('div', { class: 'track-page', style: { '--c': t.color, '--ink': t.ink || '#0a0a0a' } },
    h('div', { class: 'track-side' },
      h('div', { class: 'track-head' },
        h('div', { class: 'track-glyph' }, t.glyph || t.name[0]),
        h('div', {}, h('h1', {}, t.name), h('p', { class: 'tag' }, t.tagline || ''))),
      t.broken ? h('pre', { class: 'broken-msg' }, t.broken) : null,
      needs.length ? h('div', { class: 'needs' }, h('span', {}, 'leans on'), needs.map(n => h('a', { class: isDone(n) ? 'done' : '', href: `#/track/${n.id}`, title: isDone(n) ? 'done' : `${doneIn(n)} of ${n.lessons.length} done` }, stopName(n)))) : null,
      h('div', { class: 'track-about', html: t.about || '' }),
      t.panel ? (() => { try { return t.panel(ww); } catch (e) { return null; } })() : null,
      h('div', { class: 'track-more' },
        t.playground ? h('a', { class: 'btn', href: `#/play/${t.id}` }, 'playground: free play') : null,
        (t.puzzles || []).length ? h('span', { class: 'note' }, `${t.puzzles.length} puzzles turn up in today's patch`) : null,
        (t.links || []).length ? h('div', { class: 'links' }, 'further: ', t.links.map(([text, href]) => h('a', { href }, text))) : null)),
    h('ol', { class: 'lesson-list' }, t.lessons.flatMap((l, i) => [
      l.chapter ? h('li', { class: 'chapter', id: 'at-' + l.id }, h('span', {}, l.chapter), l.chapterNote ? h('small', {}, l.chapterNote) : null) : null,   // a lesson with `chapter` opens a new part of the module
      h('li', { class: progress.isDone(t.id, l.id) ? 'done' : progress.stepsDone(t.id, l.id) ? 'half' : '' },
        h('a', { href: `#/learn/${t.id}/${l.id}` },
          h('span', { class: 'num' }, String(i + 1).padStart(2, '0')),
          h('span', { class: 'title' }, l.title),
          h('span', { class: 'blurb' }, l.blurb || ''),
          h('span', { class: 'mins' }, (l.minutes || 10) + ' min')))])) ));
  typewriter(main.querySelector('h1'));
  const at = document.getElementById('at-' + new URLSearchParams(location.hash.split('?')[1] || '').get('at')), list = main.querySelector('.lesson-list');
  if (at) list.scrollTop = at.offsetTop - list.offsetTop;
  rise([...list.children].filter(e => e.offsetTop - list.offsetTop >= list.scrollTop - 40));
}

// ------------------------------------------------------------------ the lesson runner

/** mounts a bench (the device on the right: an emulator, a synth, a circuit...) */
function mountBench(t, name, el, ctx) {
  const make = name && t.benches && t.benches[name];
  if (!make) { el.replaceChildren(); return null; }
  try { groundOf(el, false); const b = make(el, ww, ctx) || null; groundOf(el, !!(b && b.page)); return b; }
  catch (e) { el.replaceChildren(h('pre', { class: 'err' }, 'this bench broke: ' + e)); return null; }
}

/**
 * The lesson view. `steps` are shown one at a time:
 *   { say: html, task: html, code: '...', lang, bench, check(result, ctx) -> true|'hint', hints: [], solution: '...',
 *     quiz: { q, options, answer, why }, keep: true (carry the editor over) }
 */
function lessonView(t, lesson, { onDone, title, crumbs } = {}) {
  const steps = lesson.steps || [];
  let at = Math.min(progress.stepsDone(t.id, lesson.id), steps.length - 1);
  if (progress.isDone(t.id, lesson.id) || at < 0) at = 0;
  const story = h('div', { class: 'story' });
  const consoleEl = h('pre', { class: 'console' });
  const edWrap = h('div', { class: 'ed-wrap' });
  const benchEl = h('div', { class: 'bench' });
  const runBtn = h('button', { class: 'btn run' }, '▶ run');
  const stopBtn = h('button', { class: 'btn ghost' }, '■ stop');
  const codeCol = h('div', { class: 'code-col' }, h('div', { class: 'code-bar' }, runBtn, stopBtn, h('span', { class: 'kbd' }, '⌘↩ runs')), edWrap, consoleEl);
  const layout = h('div', { class: 'lesson', style: { '--c': t.color, '--ink': t.ink || '#0a0a0a' } },
    h('div', { class: 'crumbs' }, crumbs || [h('a', { href: '#/' }, 'route'), ' / ', h('a', { href: `#/track/${t.id}` }, t.name), ' / ', h('b', { class: 'flap' }, title || lesson.title)]),
    h('div', { class: 'lesson-cols' }, story, codeCol, benchEl));
  main.dataset.view = 'lesson';
  main.replaceChildren(layout);
  const flap = layout.querySelector('.flap'); if (flap) scramble(flap);

  let ed = null, bench = null, benchName = null, tries = 0, hintsShown = 0, passed = false;
  const ctx = {
    ww, track: t, lesson,
    report(result) { if (steps[at] && steps[at].check && !passed) judge(result, true); },   // a bench that has no Run button
    print(text) { consoleEl.textContent += text; consoleEl.scrollTop = 1e9; },
    get code() { return ed ? ed.value : (bench && bench.code ? bench.code() : ''); },
  };
  current = { stop() { bench && bench.stop && bench.stop(); bench && bench.destroy && bench.destroy(); audio.stopAll(); } };

  function say(text, cls = '') { consoleEl.className = 'console ' + cls; consoleEl.textContent = text; }
  const saved = i => `ww:${t.id}/${lesson.id}/${i}`;

  function show(i) {
    at = i; tries = 0; hintsShown = 0; passed = false;
    const s = steps[i];
    // the bench: kept when the step names the same one
    const want = s.bench !== undefined ? s.bench : lesson.bench;
    if (want !== benchName || !bench) {
      bench && bench.stop && bench.stop(); bench && bench.destroy && bench.destroy();
      benchName = want; bench = mountBench(t, want, benchEl, ctx);
    }
    benchEl.style.display = bench ? '' : 'none';
    try { if (bench && bench.step) bench.step(s, i); } catch (e) { benchEl.replaceChildren(h('pre', { class: 'err' }, 'this bench broke: ' + (e && e.stack || e))); }
    // the editor
    const hasCode = s.code !== undefined || (s.keep && ed);
    const own = bench && bench.ownsEditor;
    const bare = !!(own && bench.noRun);                 // the bench is everything (a typing drill): no editor column
    codeCol.style.display = (hasCode || own) && !bare ? '' : 'none';
    layout.classList.toggle('no-code', !(hasCode || own) || bare);
    layout.classList.toggle('no-bench', !bench);
    if (own) {
      edWrap.style.display = 'none'; ed = null;
      if (s.code !== undefined) bench.load((globalThis.WIREWOOD_TEST ? null : localStorage.getItem(saved(i))) ?? s.code);
    } else if (hasCode) {
      edWrap.style.display = '';
      const start = s.code !== undefined ? ((globalThis.WIREWOOD_TEST ? null : localStorage.getItem(saved(i))) ?? s.code) : ed.value;
      const lang = s.lang || lesson.lang || t.lang || 'js';
      ed = editor(edWrap, { value: start, lang, onRun: run, onChange: v => { if (globalThis.WIREWOOD_TEST) return; try { localStorage.setItem(saved(i), v); } catch (e) {} } });
    } else ed = null;
    runBtn.style.display = s.check === null ? 'none' : '';
    say(s.console || '');
    // the story
    const dots = h('div', { class: 'dots' }, steps.map((_, k) => h('button', {
      class: 'dot' + (k === i ? ' here' : '') + (k < progress.stepsDone(t.id, lesson.id) ? ' done' : ''),
      title: 'step ' + (k + 1), onclick: () => { if (k <= progress.stepsDone(t.id, lesson.id)) show(k); } })));
    const hintBox = h('div', { class: 'hints' });
    const nextBtn = h('button', { class: 'btn next', disabled: true, onclick: () => advance() }, i === steps.length - 1 ? 'finish ✦' : 'next →');
    const kids = [h('div', { class: 'step-n' }, `step ${i + 1} of ${steps.length}`), dots, h('div', { class: 'say', html: s.say || '' })];
    if (s.task) kids.push(h('div', { class: 'task' }, h('b', {}, 'your turn '), h('span', { html: s.task })));
    if (s.quiz) kids.push(quizEl(s.quiz, () => pass(nextBtn)));
    kids.push(hintBox);
    const helpers = h('div', { class: 'helpers' });
    if ((s.hints || []).length) helpers.append(h('button', { class: 'btn ghost', onclick: () => {
      if (hintsShown < s.hints.length) hintBox.append(h('div', { class: 'hint', html: '💡 ' + s.hints[hintsShown++] }));
    } }, 'a hint'));
    if (s.solution !== undefined) helpers.append(h('button', { class: 'btn ghost', onclick: () => {
      if (tries < 1 && hintsShown < (s.hints || []).length && !confirm('Have a go first? Running it once (even wrong) teaches more than reading the answer.')) return;
      if (own || (!ed && bench && bench.load)) bench.load(s.solution);          // a bench with no editor (sliders) sets itself
      else if (ed) { ed.value = s.solution; if (!globalThis.WIREWOOD_TEST) try { localStorage.setItem(saved(i), s.solution); } catch (e) {} }
      toast('there it is: run it, then change something');
    } }, 'show me'));
    // start over: the step as it first opened (starting code, fresh bench). Skipped when the bench has its own.
    if (s.check && ![...benchEl.querySelectorAll('button')].some(b => b.textContent.trim() === 'start over'))
      helpers.append(h('button', { class: 'btn ghost', onclick: () => {
        try { localStorage.removeItem(saved(i)); } catch (e) {}
        show(i);
      } }, 'start over'));
    kids.push(helpers, h('div', { class: 'step-nav' },
      i > 0 ? h('button', { class: 'btn ghost', onclick: () => show(i - 1) }, '← back') : h('span'), nextBtn));
    story.replaceChildren(...kids);
    story.scrollTop = 0;
    story._next = nextBtn;
    // a step with nothing to do can be left at once
    if (!s.check && !s.quiz) pass(nextBtn, true);
    if (ed && !document.activeElement?.closest('.story')) setTimeout(() => ed && ed.focus(), 50);
  }

  // the options in an order of their own, the same at every visit, so the place of an answer gives nothing away
  function shuffled(q) {
    const order = q.options.map((_, k) => k);
    if (q.options.some(o => /^(neither|none|both|all)\b/i.test(o))) return order;        // these lean on the options before them
    let seed = 7; for (const c of q.q) seed = (Math.imul(seed, 31) + c.charCodeAt(0)) >>> 0;
    for (let i = order.length - 1; i > 0; i--) { seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0; const j = (seed >>> 16) % (i + 1); [order[i], order[j]] = [order[j], order[i]]; }
    return order;
  }

  function quizEl(q, ok) {
    const box = h('div', { class: 'quiz' }, h('div', { class: 'q', html: q.q }));
    const why = h('div', { class: 'why' });
    shuffled(q).forEach(k => box.append(h('button', { class: 'opt', 'data-k': k, html: q.options[k], onclick: e => {
      if (k === q.answer) { e.target.classList.add('right'); why.innerHTML = q.why || 'yes.'; ok(); }
      else { e.target.classList.add('wrong'); why.innerHTML = (q.wrong && q.wrong[k]) || 'not that one: try another'; }
    } })));
    box.append(why);
    return box;
  }

  function pass(nextBtn, quiet = false) {
    if (passed) return;
    passed = true;
    nextBtn.disabled = false;
    if (!quiet) { progress.step(t.id, lesson.id, at); celebrate(nextBtn); nextBtn.focus(); }
  }

  function advance() {
    progress.step(t.id, lesson.id, at);
    if (at < steps.length - 1) return show(at + 1);
    progress.finish(t.id, lesson.id);
    celebrate(story);
    if (onDone) return onDone();
    const stop = stopOf(t.id, lesson.id), i = stop ? stop.lessons.indexOf(lesson) : -1, within = stop && stop.lessons[i + 1], onward = !within && nextLesson();
    const next = within ? [stop, within] : onward;                 // the rest of this stop, then the next one down the route
    story.replaceChildren(
      h('div', { class: 'finished' },
        h('div', { class: 'big' }, '✦'),
        h('h2', {}, lesson.title + ': done'),
        h('p', { html: lesson.outro || 'Another lamp is lit in ' + t.name + '.' }),
        !within && stop && isDone(stop) ? h('p', {}, h('b', {}, stopName(stop)), ' is done, all ' + stop.lessons.length + ' of it.', next ? ' The next stop is ' + stopName(next[0]) + '.' : '') : null,
        next ? h('a', { class: 'btn next', href: `#/learn/${next[0].id}/${next[1].id}` }, 'next: ' + next[1].title + ' →') : h('a', { class: 'btn next', href: '#/' }, 'back to the route'),
        t.playground ? h('a', { class: 'btn ghost', href: `#/play/${t.id}` }, 'or play freely') : null));
  }

  async function judge(result, fromBench = false) {
    const s = steps[at];
    if (!s.check) { if (!fromBench) pass(story._next); return; }
    let v;
    try { v = await s.check(result || {}, ctx); } catch (e) { v = 'the check itself broke: ' + e; }
    if (v === true) { pass(story._next); if (!fromBench) consoleEl.classList.add('good'); }
    else if (typeof v === 'string' && !fromBench) {
      const box = story.querySelector('.hints');
      box.querySelectorAll('.notyet').forEach(e => e.remove());
      box.prepend(h('div', { class: 'notyet', html: v }));
    }
  }

  async function run() {
    if (!bench) { say('this step has nothing to run'); return; }
    tries++;
    ed && ed.clear();
    say('running…', 'busy');
    let result;
    try { result = await bench.run(ed ? ed.value : (bench.code ? bench.code() : ''), steps[at]); }
    catch (e) { result = { ok: false, error: String(e && e.message || e) }; }
    result = result || {};
    let text = result.output != null ? String(result.output) : '';
    if (result.error) text += (text ? '\n' : '') + '✗ ' + result.error;
    say(text || (result.ok === false ? '✗ that didn\'t work' : '✓ ran'), result.error || result.ok === false ? 'bad' : '');
    if (result.missing) { pass(story._next, true); toast('this computer can\'t run this one: you can go on'); }      // a tool that isn't installed never blocks the way
    if (result.line && ed) ed.mark(result.line, result.error);
    (result.lines || []).forEach(([n, m]) => ed && ed.mark(n, m));
    await judge(result);
  }

  runBtn.onclick = run;
  stopBtn.onclick = () => { bench && bench.stop && bench.stop(); audio.stopAll(); };
  // for screenshots: #/learn/t/l?step=3&solve&run opens step 3, puts the solution in, and runs it
  const q = new URLSearchParams(location.hash.split('?')[1] || '');
  const wantStep = q.has('step') ? Math.max(0, Math.min(steps.length - 1, (+q.get('step') || 1) - 1)) : at;
  show(wantStep);
  if (q.has('solve') && steps[wantStep] && steps[wantStep].solution !== undefined) {
    if (bench && bench.ownsEditor) bench.load(steps[wantStep].solution); else if (ed) ed.value = steps[wantStep].solution;
  }
  if (q.has('run')) setTimeout(run, 300);
  return { run, show };
}

function lessonPage(tid, lid) {
  const t = track(tid);
  const lesson = t && t.lessons.find(l => l.id === lid);
  if (!lesson) return trackPage(tid);
  lessonView(t, lesson);
}

// ------------------------------------------------------------------ playground

function playPage(tid) {
  const t = track(tid);
  if (!t || !t.playground) return rackPage();
  const p = t.playground;
  const lesson = { id: '_play', title: 'playground', bench: p.bench, lang: p.lang,
    steps: [{ say: p.about || `Free play. Nothing to pass: change things and run them.`, code: p.starter, lang: p.lang, check: undefined }] };
  // the playground saves and opens files in ~/Documents/Wirewood/<track>/
  lessonView(t, lesson, { title: 'playground' });
  const story = main.querySelector('.story');
  const name = h('input', { class: 'file-name', value: p.file || 'mine.txt' });
  const list = h('div', { class: 'file-list' });
  async function refresh() {
    const r = await api('file.list');
    list.replaceChildren(...(r.files || []).filter(f => f.startsWith(t.id + '/')).map(f =>
      h('button', { class: 'btn ghost small', onclick: async () => {
        const o = await api('file.load', { name: f });
        if (o.ok) { const ta = main.querySelector('.ed-text'); if (ta) { ta.value = o.text; ta.dispatchEvent(new Event('input')); } name.value = f.slice(t.id.length + 1); }
      } }, f.slice(t.id.length + 1))));
  }
  story.append(h('div', { class: 'files' }, h('div', { class: 'step-n' }, 'your files'),
    h('div', { class: 'save-row' }, name, h('button', { class: 'btn', onclick: async () => {
      const ta = main.querySelector('.ed-text');
      const r = await api('file.save', { name: t.id + '/' + name.value, text: ta ? ta.value : '' });
      toast(r.ok ? 'saved to ' + r.path.replace(/^.*\/Documents\//, 'Documents/') : 'couldn\'t save: ' + (r.error || ''));
      if (r.ok) { progress.data.made++; progress.spark(1); progress.save(); }
      refresh();
    } }, 'save')), list));
  refresh();
}

// ------------------------------------------------------------------ today's patch: one puzzle a day

function allPuzzles() {
  const out = [];
  for (const t of tracks) for (const p of t.puzzles || []) out.push([t, p]);
  return out;
}
function todayPage() {
  const all = allPuzzles();
  if (!all.length) { main.dataset.view = 'empty'; main.replaceChildren(h('div', { class: 'empty' }, 'no puzzles yet')); return; }
  const day = Math.floor(Date.now() / 86400000);
  // prefer a module you've started, then any
  const started = all.filter(([t]) => lessonsDone(t) > 0);
  const pool = started.length ? started : all;
  const asked = new URLSearchParams(location.hash.split('?')[1] || '').get('puzzle');   // the self-tester opens each one
  const [t, p] = all.find(([, z]) => asked && z.id === asked) || pool[(day * 7919) % pool.length];
  const solvedToday = progress.data.puzzles[p.id] === new Date().toISOString().slice(0, 10);
  const lesson = { id: '_p_' + p.id, title: p.title, bench: p.bench, lang: p.lang, steps: [Object.assign({}, p)] };
  lessonView(t, lesson, {
    title: "today's patch",
    crumbs: [h('a', { href: '#/' }, 'route'), ' / ', h('b', {}, "today's patch: " + p.title), ' ', h('span', { class: 'chip', style: { background: t.color } }, t.name), solvedToday ? h('span', { class: 'chip done' }, 'solved today') : null],
    onDone() {
      progress.data.puzzles[p.id] = new Date().toISOString().slice(0, 10);
      progress.spark(3); progress.today(); progress.save();
      main.querySelector('.story').replaceChildren(h('div', { class: 'finished' }, h('div', { class: 'big' }, '✦'),
        h('h2', {}, "today's patch: solved"), h('p', {}, 'Come back tomorrow for another. Your streak is ' + progress.streak() + '.'),
        h('a', { class: 'btn next', href: '#/' }, 'back to the route')));
    },
  });
}

// ------------------------------------------------------------------ warm-up: a minute of typing real code, leaning on your weak keys

async function warmupPage() {
  const k = track('keys');
  if (!k) return rackPage();
  const { pickLines } = await import('../tracks/keys/drill.js');
  const lines = [];
  for (const t of tracks) {
    if (t.id === 'keys') continue;
    for (const s of [...t.lessons.flatMap(l => l.steps || []), ...(t.puzzles || [])]) {
      if (typeof s.code !== 'string') continue;                 // only steps with code in an editor (not slider settings)
      for (const src of [s.solution, s.code]) if (typeof src === 'string') lines.push(...src.split('\n'));
    }
  }
  const day = Math.floor(Date.now() / 86400000), runs = ((progress.data.keys || {}).runs || []).length;
  const text = pickLines(lines.filter(l => !/^\s*(\/\/|\\ |%|;|\()/.test(l)), (progress.data.keys || {}).chars || {}, { count: 4, seed: day * 131 + runs }).join('\n');
  const lesson = { id: '_warmup', title: 'warm-up', bench: 'drill', steps: [{
    say: `<p>Four real lines from the modules, chosen to lean on the keys you miss most. Right first, then fast.</p>
      <p>Your best: <b>${(progress.data.keys || {}).best || '—'}</b> wpm. A new set every time you come back.</p>`,
    task: 'Click the text and type it.', code: text || 'tone(440, 1)', solution: text,
    check: r => r.done ? true : 'Type it to the end.' }] };
  lessonView(k, lesson, {
    title: 'warm-up',
    crumbs: [h('a', { href: '#/' }, 'route'), ' / ', h('b', {}, 'warm-up'), ' ', h('a', { class: 'chip', style: { background: k.color }, href: '#/track/keys' }, 'keys')],
    onDone() {
      progress.spark(2); progress.today(); progress.save();
      main.querySelector('.story').replaceChildren(h('div', { class: 'finished' }, h('div', { class: 'big' }, '✦'), h('h2', {}, 'warmed up'),
        h('p', {}, 'Your hands are ready. Another set, or off to a module?'),
        h('a', { class: 'btn next', href: '#/warmup?' + Date.now() }, 'another set'), h('a', { class: 'btn ghost', href: '#/' }, 'the route')));
    },
  });
}

// ------------------------------------------------------------------ my files

async function filesPage() {
  const r = await api('file.list'), t = await api('tools');
  main.dataset.view = 'files';
  main.replaceChildren(h('div', { class: 'files-page' },
    h('h1', {}, 'my files'),
    h('p', {}, 'Everything you save in a playground lives in ', h('code', {}, (t.documents || '~/Documents/Wirewood').replace(/^\/Users\/[^/]+/, '~')),
      ': plain text files, yours to open, copy and keep. Plug-ins you build are in its plugins folder, ER-301 packages in er301/<name>.'),
    h('button', { class: 'btn', onclick: () => api('reveal', {}) }, 'show in Finder'),
    h('ul', {}, (r.files || []).map(f => h('li', {}, h('code', {}, f)))),
    h('h2', {}, 'tools on this Mac'),
    h('ul', { class: 'tools' }, [['python', 'Python 3 (python, maths and on)'], ['numpy', 'numpy for Python'], ['torch', 'PyTorch for Python (learn, llm)'], ['go', 'Go (gopher; it has its own small one too)'], ['clang', 'C and C++ (iron, plug)'], ['gforth', 'Forth (stack)'], ['gs', 'Ghostscript (paper)'], ['uxn', 'uxnasm + uxncli (uxn)'], ['uxnemu', 'the uxn window'], ['juce', 'JUCE (plug)'], ['er301', 'ER-301 packages and emulator (er-301 units)']]
      .map(([k, what]) => h('li', { class: t[k] ? 'ok' : 'no' }, (t[k] ? '✓ ' : '✗ ') + what)))));
}

// ------------------------------------------------------------------ self-test: every track's checks, and every lesson solved by its own solution

async function selftestPage() {
  audio.muted = true;
  const lines = [], out = h('pre', { class: 'selftest' });
  main.dataset.view = 'selftest';
  main.replaceChildren(h('h1', {}, 'self-test'), out);
  let failed = 0;
  const log = (ok, what) => { const l = (ok ? 'ok   ' : 'FAIL ') + what; lines.push(l); out.textContent += l + '\n'; if (!ok) failed++; };
  const only = new URLSearchParams(location.hash.split('?')[1] || '').get('track');
  if (only && only.split(':')[0] === 'colours') {                    // can every word be read, in all ten looks?
    const home = location.hash, show = p => { history.replaceState(null, '', p); route(); };
    await (await import('../test/colours.js')).run({ only: only.split(':')[1], tracks, log, go: show, lessonView, stop: () => { current && current.stop && current.stop(); } });
    history.replaceState(null, '', home); main.dataset.view = 'selftest'; main.replaceChildren(h('h1', {}, 'self-test'), out);
    api('selftest.done', { lines, failed }); return;
  }
  for (const t of tracks) {
    if (only && t.id !== only) continue;
    if (t.broken) { log(false, `${t.id}: didn't load: ${t.broken.split('\n')[0]}`); continue; }
    for (const test of t.tests || []) {
      let v; try { v = await test.run(ww); } catch (e) { v = String(e && e.stack || e); }
      log(v === true, `${t.id}: ${test.name}${v === true ? '' : ' -> ' + v}`);
    }
    const lessons = [...t.lessons.map(l => [l, l.steps]), ...(t.puzzles || []).map(p => [{ id: 'puzzle ' + p.id, bench: p.bench }, [p]])];
    for (const [l, steps] of lessons) for (const [i, s] of (steps || []).entries()) {
      const name = s.bench !== undefined ? s.bench : l.bench;
      if (s.solution === undefined || !s.check) {
        if (!s.fig || !t.benches[name]) continue;
        const el = h('div', { class: 'offscreen' }); document.body.append(el); let v = true;   // a figure with nothing to solve: it must draw
        try { const b = t.benches[name](el, ww, { ww, track: t, lesson: l, report() {}, print() {}, code: '' }); b.step(s, i); await new Promise(r => setTimeout(r, 30)); if (!el.querySelector('.fig, svg, canvas') && !el.textContent.trim()) v = 'nothing was drawn'; b.destroy && b.destroy(); } catch (e) { v = String(e && e.stack || e); }
        el.remove(); log(v === true, `${t.id}: ${l.id} step ${i + 1} draws${v === true ? '' : ' -> ' + v}`); continue;
      }
      const el = h('div', { class: 'offscreen' }); document.body.append(el);
      let v;
      try {
        const reported = [];
        const ctx = { ww, track: t, lesson: l, report: r => reported.push(r), print() {}, code: s.solution };
        const b = t.benches[name] ? t.benches[name](el, ww, ctx) : null;
        if (!b) v = 'no bench ' + name;
        else {
          if (b.step) b.step(s, i);
          if (b.ownsEditor) b.load(s.solution);
          const r = await Promise.race([b.run(s.solution, s), new Promise(res => setTimeout(() => res({ ok: false, error: 'timed out (60 s)' }), 60000))]);
          if (r && r.missing) { log(true, `${t.id}: ${l.id} step ${i + 1} skipped: no ${[].concat(r.missing).join(', ')} here`); b.destroy && b.destroy(); el.remove(); continue; }
          v = await s.check(r || {}, ctx);
          if (v !== true) v = (typeof v === 'string' ? v : 'check said no') + (r && r.error ? ' | ' + r.error : '') + (r && r.output ? ' | ' + String(r.output).slice(0, 200) : '');
          b.stop && b.stop(); b.destroy && b.destroy();
        }
      } catch (e) { v = String(e && e.stack || e); }
      el.remove();
      log(v === true, `${t.id}: ${l.id} step ${i + 1} solves${v === true ? '' : ' -> ' + v}`);
    }
  }
  out.textContent += failed ? `\n${failed} failed` : '\nall good';
  api('selftest.done', { lines, failed });
}

// ------------------------------------------------------------------ routing

function route() {
  current && current.stop && current.stop();
  current = null;
  const [, page, a, b] = (location.hash.split('?')[0] || '#/').split('/');
  window.scrollTo(0, 0);
  document.body.dataset.page = page || 'rack';
  applyLook();
  chrome(page || 'rack');
  if (page === 'track') return trackPage(a);
  if (page === 'learn') return lessonPage(a, b);
  if (page === 'play') return playPage(a);
  if (page === 'today') return todayPage();
  if (page === 'warmup') return warmupPage();
  if (page === 'files') return filesPage();
  if (page === 'colours') { current = lookPage(main, { figure, paint }); return; }
  if (page === 'selftest') return selftestPage();
  if (page === 'e2e' && globalThis.WIREWOOD_E2E) return import('../test/e2e.js').then(m => m.run({ main, tracks, ww, editor }));
  return rackPage();
}

(async function start() {
  applyLook();
  await progress.load();
  applyLook();
  await loadTracks();
  if (globalThis.WIREWOOD_SHOT) audio.out.gain.value = 0;   // a screenshot (--shot) may run a lesson's code, but never out loud
  document.body.prepend(topbar());
  document.body.append(footbar());
  addEventListener('hashchange', route);
  addEventListener('keydown', e => { if (e.shiftKey && (e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'd') { e.preventDefault(); flipLook(); } });
  if (document.fonts && document.fonts.load) document.fonts.load('11px Plex').then(() => chrome(document.body.dataset.page), () => {});   // the line under the tabs, once the type has its real width
  // the first click anywhere lets sound play (browsers start quiet)
  addEventListener('pointerdown', () => audio.ctx, { once: true });
  route();
})();
