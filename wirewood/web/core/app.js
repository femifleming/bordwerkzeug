// Wirewood's pages. The address after # says which one: #/ the rack, #/track/orca, #/learn/orca/2,
// #/play/orca, #/today, #/selftest. Each page is a function that fills <main>.
import ww, { h, api, audio, progress, toast, celebrate } from './ww.js';
import { editor, addLanguage } from './editor.js';
import { TRACKS } from '../tracks/index.js';

const main = document.querySelector('main');
let tracks = [];                 // the loaded track modules, in order
let current = null;              // what the page has running (to stop it when we leave)

// ------------------------------------------------------------------ loading the tracks

async function loadTracks() {
  const loaded = await Promise.all(TRACKS.map(async id => {
    try {
      const m = await import(`../tracks/${id}/track.js`);
      const t = m.default;
      for (const [name, def] of Object.entries(t.languages || {})) Array.isArray(def) ? addLanguage(name, def) : addLanguage(name, def.rules || [], def);   // rules, or { rules, words, snippets, comment, pairs }
      if (t.css) document.head.append(h('link', { rel: 'stylesheet', href: t.css }));   // a module's own look
      return t;
    } catch (e) {
      console.error('track', id, e);
      return { id, name: id, broken: String(e && e.stack || e), color: '#553', lessons: [], benches: {} };
    }
  }));
  tracks = loaded.sort((a, b) => (a.order ?? 99) - (b.order ?? 99));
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
  return h('header', { class: 'top' },
    h('a', { href: '#/', class: 'brand' }, 'Wirewood'),
    h('nav', {},
      h('a', { href: '#/' }, 'the rack'),
      h('a', { href: '#/today' }, "today's patch"),
      h('a', { href: '#/warmup' }, 'warm-up'),
      h('a', { href: '#/files' }, 'my files')),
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
const TABS = { rack: 1, track: 1, learn: 1, play: 1, today: 2, warmup: 3, files: 4 };
function chrome(page) {
  const n = TABS[page] || 0, links = [...document.querySelectorAll('header.top nav a')];
  links.forEach((a, i) => a.classList.toggle('on', i + 1 === n));
  const pager = document.querySelector('header.top .pager'), line = document.querySelector('header.top .hline');
  if (pager) pager.textContent = (n || '-') + '/' + links.length;
  if (line) { const a = links[n - 1]; line.style.left = (a ? a.offsetLeft : 0) + 'px'; line.style.width = (a ? a.offsetWidth : 0) + 'px'; }
  const foot = document.querySelector('footer.foot'); if (foot && foot.show) foot.show();
}

// ------------------------------------------------------------------ the rack (home)

function lessonsDone(t) { return t.lessons.filter(l => progress.isDone(t.id, l.id)).length; }

function nextLesson() {
  // carry on in the module you were last in, then anything half done, then the first not done
  const last = progress.data.last && track(progress.data.last.track);
  if (last) {
    const at = last.lessons.findIndex(l => l.id === progress.data.last.lesson);
    for (const l of [...last.lessons.slice(Math.max(0, at)), ...last.lessons.slice(0, Math.max(0, at))]) if (!progress.isDone(last.id, l.id)) return [last, l];
  }
  for (const t of tracks) for (const l of t.lessons) if (!progress.isDone(t.id, l.id) && progress.stepsDone(t.id, l.id) > 0) return [t, l];
  for (const t of tracks) for (const l of t.lessons) if (!progress.isDone(t.id, l.id)) return [t, l];
  return null;
}

function moduleEl(t, next) {
  const done = lessonsDone(t);
  const leds = h('div', { class: 'leds' + (t.lessons.length > 11 ? ' many' : '') }, t.lessons.map(l =>
    h('a', { class: 'led' + (progress.isDone(t.id, l.id) ? ' lit' : progress.stepsDone(t.id, l.id) ? ' half' : ''), href: `#/learn/${t.id}/${l.id}`, title: l.title })));
  const hp = t.hp || 8;
  return h('section', { class: 'module' + (t.broken ? ' broken' : '') + (next ? ' next' : ''), style: { '--c': t.color, '--ink': t.ink || '#0a0a0a', '--hp': hp } },
    h('a', { class: 'mod-head', href: `#/track/${t.id}` },
      h('div', { class: 'mod-name' }, t.name),
      h('div', { class: 'mod-tag' }, t.broken ? 'this module didn\'t load' : t.tagline || '')),
    h('div', { class: 'mod-glyph' }, t.glyph || t.name[0]),
    leds,
    h('div', { class: 'mod-count' }, `${done}/${t.lessons.length}`),
    h('div', { class: 'jacks' },
      h('a', { class: 'jack', href: `#/track/${t.id}` }, 'learn'),
      t.playground ? h('a', { class: 'jack', href: `#/play/${t.id}` }, 'play') : null));
}

function rackPage() {
  const nx = nextLesson();
  const total = tracks.reduce((n, t) => n + t.lessons.length, 0), done = tracks.reduce((n, t) => n + lessonsDone(t), 0);
  main.dataset.view = 'rack';
  main.replaceChildren(
    h('div', { class: 'rack-intro' },
      h('div', {},
        h('h1', {}, 'the rack'),
        h('p', {}, `${tracks.length} modules, each one a way into making sound with code and hardware. Every lesson you finish lights an LED. Start anywhere; `,
          h('b', {}, 'signal'), ' is the friendliest door if HTML is what you know.')),
      nx ? h('a', { class: 'big-go', href: `#/learn/${nx[0].id}/${nx[1].id}` },
        h('small', {}, progress.stepsDone(nx[0].id, nx[1].id) ? 'carry on' : 'next up'),
        h('span', {}, nx[0].name + ' · ' + nx[1].title)) : h('div', { class: 'big-go' }, 'everything is lit ✦'),
      h('div', { class: 'tally' }, h('b', {}, `${done}`), ` of ${total} lessons`,
        track('keys') ? h('a', { class: 'btn ghost small warm', href: '#/warmup' }, 'warm up: type a minute') : null)),
    h('div', { class: 'rack' },
      h('div', { class: 'rack-head' }, ['', 'module', 'what it teaches', 'lessons', 'done', ''].map(w => h('span', {}, w))),
      h('div', { class: 'row' }, tracks.map(t => moduleEl(t, !!nx && nx[0] === t)))));
}

// ------------------------------------------------------------------ a track's page

function trackPage(id) {
  const t = track(id);
  if (!t) return rackPage();
  main.dataset.view = 'track';
  main.replaceChildren(h('div', { class: 'track-page', style: { '--c': t.color, '--ink': t.ink || '#0a0a0a' } },
    h('div', { class: 'track-side' },
      h('div', { class: 'track-head' },
        h('div', { class: 'track-glyph' }, t.glyph || t.name[0]),
        h('div', {}, h('h1', {}, t.name), h('p', { class: 'tag' }, t.tagline || ''))),
      t.broken ? h('pre', { class: 'broken-msg' }, t.broken) : null,
      h('div', { class: 'track-about', html: t.about || '' }),
      t.panel ? (() => { try { return t.panel(ww); } catch (e) { return null; } })() : null,
      h('div', { class: 'track-more' },
        t.playground ? h('a', { class: 'btn', href: `#/play/${t.id}` }, 'playground: free play') : null,
        (t.puzzles || []).length ? h('span', { class: 'note' }, `${t.puzzles.length} puzzles turn up in today's patch`) : null,
        (t.links || []).length ? h('div', { class: 'links' }, 'further: ', t.links.map(([text, href]) => h('a', { href }, text))) : null)),
    h('ol', { class: 'lesson-list' }, t.lessons.flatMap((l, i) => [
      l.chapter ? h('li', { class: 'chapter' }, h('span', {}, l.chapter), l.chapterNote ? h('small', {}, l.chapterNote) : null) : null,   // a lesson with `chapter` opens a new part of the module
      h('li', { class: progress.isDone(t.id, l.id) ? 'done' : progress.stepsDone(t.id, l.id) ? 'half' : '' },
        h('a', { href: `#/learn/${t.id}/${l.id}` },
          h('span', { class: 'num' }, String(i + 1).padStart(2, '0')),
          h('span', { class: 'title' }, l.title),
          h('span', { class: 'blurb' }, l.blurb || ''),
          h('span', { class: 'mins' }, (l.minutes || 10) + ' min')))])) ));
}

// ------------------------------------------------------------------ the lesson runner

/** mounts a bench (the device on the right: an emulator, a synth, a circuit...) */
function mountBench(t, name, el, ctx) {
  const make = name && t.benches && t.benches[name];
  if (!make) { el.replaceChildren(); return null; }
  try { return make(el, ww, ctx) || null; }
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
    h('div', { class: 'crumbs' }, crumbs || [h('a', { href: '#/' }, 'rack'), ' / ', h('a', { href: `#/track/${t.id}` }, t.name), ' / ', h('b', {}, title || lesson.title)]),
    h('div', { class: 'lesson-cols' }, story, codeCol, benchEl));
  main.dataset.view = 'lesson';
  main.replaceChildren(layout);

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
    if (bench && bench.step) bench.step(s, i);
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
    kids.push(helpers, h('div', { class: 'step-nav' },
      i > 0 ? h('button', { class: 'btn ghost', onclick: () => show(i - 1) }, '← back') : h('span'), nextBtn));
    story.replaceChildren(...kids);
    story.scrollTop = 0;
    story._next = nextBtn;
    // a step with nothing to do can be left at once
    if (!s.check && !s.quiz) pass(nextBtn, true);
    if (ed && !document.activeElement?.closest('.story')) setTimeout(() => ed && ed.focus(), 50);
  }

  function quizEl(q, ok) {
    const box = h('div', { class: 'quiz' }, h('div', { class: 'q', html: q.q }));
    const why = h('div', { class: 'why' });
    q.options.forEach((o, k) => box.append(h('button', { class: 'opt', html: o, onclick: e => {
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
    const idx = t.lessons.indexOf(lesson), next = t.lessons[idx + 1];
    story.replaceChildren(
      h('div', { class: 'finished' },
        h('div', { class: 'big' }, '✦'),
        h('h2', {}, lesson.title + ': done'),
        h('p', { html: lesson.outro || 'An LED just lit on the ' + t.name + ' module.' }),
        next ? h('a', { class: 'btn next', href: `#/learn/${t.id}/${next.id}` }, 'next: ' + next.title + ' →') : h('a', { class: 'btn next', href: `#/track/${t.id}` }, 'back to ' + t.name),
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
  const [t, p] = pool[(day * 7919) % pool.length];
  const solvedToday = progress.data.puzzles[p.id] === new Date().toISOString().slice(0, 10);
  const lesson = { id: '_p_' + p.id, title: p.title, bench: p.bench, lang: p.lang, steps: [Object.assign({}, p)] };
  lessonView(t, lesson, {
    title: "today's patch",
    crumbs: [h('a', { href: '#/' }, 'rack'), ' / ', h('b', {}, "today's patch: " + p.title), ' ', h('span', { class: 'chip', style: { background: t.color } }, t.name), solvedToday ? h('span', { class: 'chip done' }, 'solved today') : null],
    onDone() {
      progress.data.puzzles[p.id] = new Date().toISOString().slice(0, 10);
      progress.spark(3); progress.today(); progress.save();
      main.querySelector('.story').replaceChildren(h('div', { class: 'finished' }, h('div', { class: 'big' }, '✦'),
        h('h2', {}, "today's patch: solved"), h('p', {}, 'Come back tomorrow for another. Your streak is ' + progress.streak() + '.'),
        h('a', { class: 'btn next', href: '#/' }, 'back to the rack')));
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
    crumbs: [h('a', { href: '#/' }, 'rack'), ' / ', h('b', {}, 'warm-up'), ' ', h('a', { class: 'chip', style: { background: k.color }, href: '#/track/keys' }, 'keys')],
    onDone() {
      progress.spark(2); progress.today(); progress.save();
      main.querySelector('.story').replaceChildren(h('div', { class: 'finished' }, h('div', { class: 'big' }, '✦'), h('h2', {}, 'warmed up'),
        h('p', {}, 'Your hands are ready. Another set, or off to a module?'),
        h('a', { class: 'btn next', href: '#/warmup?' + Date.now() }, 'another set'), h('a', { class: 'btn ghost', href: '#/' }, 'the rack')));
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
    h('ul', { class: 'tools' }, [['clang', 'C and C++ (iron, plug)'], ['gforth', 'Forth (stack)'], ['gs', 'Ghostscript (paper)'], ['uxn', 'uxnasm + uxncli (uxn)'], ['uxnemu', 'the uxn window'], ['juce', 'JUCE (plug)'], ['er301', 'ER-301 packages and emulator (er-301 units)']]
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
  for (const t of tracks) {
    if (only && t.id !== only) continue;
    if (t.broken) { log(false, `${t.id}: didn't load: ${t.broken.split('\n')[0]}`); continue; }
    for (const test of t.tests || []) {
      let v; try { v = await test.run(ww); } catch (e) { v = String(e && e.stack || e); }
      log(v === true, `${t.id}: ${test.name}${v === true ? '' : ' -> ' + v}`);
    }
    const lessons = [...t.lessons.map(l => [l, l.steps]), ...(t.puzzles || []).map(p => [{ id: 'puzzle ' + p.id, bench: p.bench }, [p]])];
    for (const [l, steps] of lessons) for (const [i, s] of (steps || []).entries()) {
      if (s.solution === undefined || !s.check) continue;
      const name = s.bench !== undefined ? s.bench : l.bench;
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
  chrome(page || 'rack');
  if (page === 'track') return trackPage(a);
  if (page === 'learn') return lessonPage(a, b);
  if (page === 'play') return playPage(a);
  if (page === 'today') return todayPage();
  if (page === 'warmup') return warmupPage();
  if (page === 'files') return filesPage();
  if (page === 'selftest') return selftestPage();
  if (page === 'e2e' && globalThis.WIREWOOD_E2E) return import('../test/e2e.js').then(m => m.run({ main, tracks, ww, editor }));
  return rackPage();
}

(async function start() {
  await progress.load();
  await loadTracks();
  if (globalThis.WIREWOOD_SHOT) audio.out.gain.value = 0;   // a screenshot (--shot) may run a lesson's code, but never out loud
  document.body.prepend(topbar());
  document.body.append(footbar());
  addEventListener('hashchange', route);
  if (document.fonts && document.fonts.load) document.fonts.load('11px Plex').then(() => chrome(document.body.dataset.page), () => {});   // the line under the tabs, once the type has its real width
  // the first click anywhere lets sound play (browsers start quiet)
  addEventListener('pointerdown', () => audio.ctx, { once: true });
  route();
})();
