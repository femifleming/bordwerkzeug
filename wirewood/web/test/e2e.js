// The end-to-end test: drives the real app the way a person does (pages, buttons, keys, files,
// sound, every tool the Mac runs) and prints what worked. Run it with
//   Wirewood --e2e            everything but a plug-in build
//   Wirewood --e2e plugin     ... and a real plug-in build (minutes)
//   Wirewood --e2e verify     after a run: is what it saved still there after a restart?
//   Wirewood --e2e looks      only the colours
//   Wirewood --e2e sound      every run and every "hear it" button, measured after the volume ("steps=2/4&sound" for a quarter)
//   Wirewood --e2e steps=2/4  a quarter of the walk through every step, to run beside the others (part 1 also does the rest)
// WIREWOOD_QUIET=1 keeps the window behind the others, so you can go on working.
// It uses its own progress file (progress-e2e.json), so yours is never touched.
const lines = []; let failed = 0;
const errors = [];
const sleep = ms => new Promise(r => setTimeout(r, ms));
function log(ok, what, detail = '') {
  const l = (ok ? 'ok   ' : 'FAIL ') + what + (ok || !detail ? '' : ' -> ' + String(detail).slice(0, 2000));
  lines.push(l); if (!ok) failed++;
  const pre = document.querySelector('#e2e-log'); if (pre) { pre.textContent += l + '\n'; }
}
async function until(fn, ms = 4000, step = 40) {
  const end = Date.now() + ms;
  while (Date.now() < end) { try { const v = await fn(); if (v) return v; } catch (e) {} await sleep(step); }
  return null;
}
const $ = (s, root = document) => root.querySelector(s);
const $$ = (s, root = document) => [...root.querySelectorAll(s)];
let nav = 0;
async function go(main, hash, settle = 250) {
  const old = main.firstElementChild;
  location.hash = hash + (hash.includes('?') ? '&' : '?') + '_=' + (++nav);
  await until(() => main.firstElementChild && main.firstElementChild !== old, 6000);
  await sleep(settle);
}
function key(el, k, mods = {}) {
  const e = new KeyboardEvent('keydown', Object.assign({ key: k, bubbles: true, cancelable: true }, mods));
  el.dispatchEvent(e);
  return e.defaultPrevented;
}
/** type into the editor's textarea like a person: the editor's key handling first, then the letter */
function type(ta, text) {
  ta.focus();
  for (const ch of text) {
    const k = ch === '\n' ? 'Enter' : ch;
    if (!key(ta, k)) document.execCommand('insertText', false, ch);
    ta.dispatchEvent(new KeyboardEvent('keyup', { key: k, bubbles: true }));
  }
}
function clearEditor(ta) { ta.focus(); ta.select(); document.execCommand('insertText', false, ''); }
const watchErrors = () => errors.length;

export async function run({ main, tracks, ww }) {
  const { api, audio, progress } = ww;
  const q = new URLSearchParams(location.hash.split('?')[1] || '');
  addEventListener('error', e => errors.push(`${e.message} (${(e.filename || '').split('/').slice(-2).join('/')}:${e.lineno})`));
  addEventListener('unhandledrejection', e => errors.push('unhandled: ' + (e.reason && e.reason.stack || e.reason)));
  const ce = console.error; console.error = (...a) => { errors.push('console.error: ' + a.join(' ')); ce(...a); };
  audio.out.gain.value = 0.0003;                      // the sound runs, but you won't hear it
  document.title = 'Wirewood e2e';

  // what's in the app's web storage now (your editor text): the test puts it back exactly at the end
  const snapshot = {};
  for (let i = 0; i < localStorage.length; i++) { const k = localStorage.key(i); snapshot[k] = localStorage.getItem(k); }
  const restore = () => { localStorage.clear(); for (const [k, v] of Object.entries(snapshot)) localStorage.setItem(k, v); };
  for (const k of Object.keys(snapshot)) if (/^ww:(signal\/hello|signal\/_play|keys\/)/.test(k)) localStorage.removeItem(k);   // a known start

  if (q.has('verify')) { await verify({ main, tracks, ww }); restore(); return api('selftest.done', { lines, failed }); }

  // a clean progress file for this run
  progress.data = { done: {}, sparks: 0, days: [], made: 0, puzzles: {} }; progress.save();

  const t0 = Date.now();
  const [part, parts] = (q.get('steps') || '1/1').split('/').map(Number), mine = tracks.filter((_, i) => i % parts === part - 1);
  if (q.has('sound')) { if (part === 1) await sound(ww); await everySound(main, mine, ww); log(errors.length === 0, 'no uncaught errors', errors.slice(0, 8).join(' | ')); restore(); return api('selftest.done', { lines, failed }); }
  if (part === 1) {
  if (q.has('looks')) { await looks(main, ww); log(errors.length === 0, 'no uncaught errors', errors.join(' | ')); restore(); return api('selftest.done', { lines, failed }); }
    await rack(main, tracks);
    await trackPages(main, tracks);
    await aLessonLikeAPerson(main, ww);
    await editorKeys(main);
    await playground(main, ww);
    await today(main, ww);
    await warmup(main, ww);
    await files(main);
    await looks(main, ww);
    await sound(ww);
    await tools(ww, q.has('plugin'));
  }
  await everyStep(main, mine, ww);
  log(errors.length === 0, `no uncaught errors in the whole run`, errors.slice(0, 8).join(' | '));
  lines.push(`(took ${Math.round((Date.now() - t0) / 1000)} s)`);
  restore();
  log(Object.keys(snapshot).length === localStorage.length, 'the app\'s storage is left as it was found');
  api('selftest.done', { lines, failed });
}

// ---------------------------------------------------------------- the rack and the track pages
async function rack(main, tracks) {
  await go(main, '#/');
  const mods = $$('.module'), leds = $$('.led');
  const { route, stopsOf } = await import('../core/path.js'), stops = stopsOf(route(tracks));
  log(mods.length === stops.length && tracks.length >= 15, `the route shows all ${stops.length} stops of ${tracks.length} modules`, mods.length);
  const lessons = tracks.reduce((n, t) => n + t.lessons.length, 0);
  log(leds.length === lessons, `one LED per lesson (${lessons})`, leds.length);
  log(!!$('.big-go') && !!$('a.warm'), 'next up and warm-up are on the route');
  log(tracks.every(t => !t.broken), 'every module loaded', tracks.filter(t => t.broken).map(t => t.id).join(','));
}
async function trackPages(main, tracks) {
  for (const t of tracks) {
    const e = watchErrors();
    await go(main, `#/track/${t.id}`, 120);
    const n = $$('.lesson-list li:not(.chapter)').length;
    log(n === t.lessons.length && n > 0 && watchErrors() === e, `${t.id}: its page lists ${n} lessons`, errors.slice(e).join(' | '));
  }
}

// ---------------------------------------------------------------- the colours
async function looks(main, ww) {
  const { progress } = ww, body = document.body, on = () => body.dataset.scheme + ' ' + body.dataset.theme;
  const ground = () => getComputedStyle(body).backgroundColor + getComputedStyle($('header')).backgroundColor + getComputedStyle(body).color;
  await go(main, '#/colours');
  log($$('.look-set').length === 5 && $$('.look-modes button').length === 3, 'five sets of colours, and dark, light and auto');
  const seen = new Set();
  for (const s of ['flight', 'ink', 'sand', 'cobalt', 'signal']) for (const t of ['dark', 'light']) {
    $(`[data-set=${s}]`).click(); $(`[data-mode=${t}]`).click();
    if (on() === `${s} ${t}` && $('.look-set.on').dataset.set === s && $('.look-modes .on').dataset.mode === t) seen.add(ground());
  }
  log(seen.size === 10, 'the ten looks are ten different looks', seen.size);
  $('[data-mode=auto]').click();
  log(body.dataset.theme === (matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light'), 'auto follows the computer');
  $('[data-set=sand]').click(); $('[data-mode=dark]').click(); $('.look-set.on').focus(); key($('.look-set.on'), 'ArrowDown');
  log(on() === 'cobalt dark' && document.activeElement === $('.look-set.on'), 'the arrow keys walk through the sets', on());
  key(body, 'D', { shiftKey: true, metaKey: true });
  log(on() === 'cobalt light' && progress.data.look.theme === 'light', 'shift cmd D turns dark to light', on());
  const B = globalThis.BordThemes, pick = $('#shared-theme'), before = ground(), a = name => B.bundled(name).background;
  pick.value = 'nightowl'; pick.dispatchEvent(new Event('change'));
  log(ground() !== before && body.dataset.theme === 'dark' && !$('.look-set.on') && body.style.getPropertyValue('--field-c') === a('nightowl'), 'a shared theme goes over the sets', body.style.getPropertyValue('--field-c'));
  const drop = async (name, text) => { const d = new DataTransfer(); d.items.add(new File([text], name)); body.dispatchEvent(new DragEvent('drop', { bubbles: true, cancelable: true, dataTransfer: d })); await new Promise(r => setTimeout(r, 100)); };
  await drop('marble.svg', B.svg(B.bundled('marble')));
  log(pick.value === 'marble' && body.dataset.theme === 'light', 'a theme file dropped on the window is worn', pick.value);
  await drop('bad.svg', '<svg><script>1</script></svg>');
  log(pick.value === 'marble', 'a file that is not a theme changes nothing', pick.value);
  $('[data-set=cobalt]').click();
  log(ground() === before && !pick.value && on() === 'cobalt light', 'choosing a set puts the shared theme away', on());
  await go(main, '#/learn/orca/' + (await import('../tracks/orca/track.js')).default.lessons[0].id);
  const b = $('.bench');
  log(b && b.dataset.theme === 'dark' && b.dataset.scheme === 'cobalt' && on() === 'cobalt light', 'a device keeps a dark ground in the same set', b && b.dataset.theme);
}

// ---------------------------------------------------------------- one whole lesson, like a person
async function aLessonLikeAPerson(main, ww) {
  const { progress, api } = ww;
  await go(main, '#/learn/signal/hello');
  const story = $('.story'), runBtn = $('.btn.run'), ta = $('.ed-text');
  const next = () => $('.story .btn.next');
  log(!!story && !!runBtn && !!ta, 'a lesson opens with story, editor and run');
  log(next() && next().disabled, 'next waits until the step is done');
  runBtn.click();
  log(!!await until(() => /hello/.test($('.console').textContent)), 'run: the console says hello', $('.console').textContent);
  log(!!await until(() => next() && !next().disabled), 'the step passes and next lights up');
  next().click(); await sleep(200);
  // step 2: type it yourself
  const ta2 = $('.ed-text'); clearEditor(ta2); type(ta2, 'tone(220, 1');           // the ) comes by itself
  log(ta2.value.trim() === 'tone(220, 1)', 'typing tone( closes the bracket for you', JSON.stringify(ta2.value));
  const hint = $$('.story .btn').find(b => b.textContent === 'a hint');
  if (hint) { hint.click(); log(!!await until(() => $('.hint')), 'a hint shows'); }
  $('.btn.run').click();
  log(!!await until(() => next() && !next().disabled), 'step 2 passes with typed code');
  next().click(); await sleep(200);
  // step 3: not yet, then show me
  $('.btn.run').click();
  log(!!await until(() => $('.notyet')), 'a wrong answer says "not yet" kindly', $('.hints') && $('.hints').textContent);
  const show = $$('.story .btn').find(b => b.textContent === 'show me');
  show.click(); await sleep(150);
  log(/tone\(392/.test($('.ed-text').value), 'show me puts the answer in the editor');
  const over = $$('.story .btn').find(b => b.textContent === 'start over');
  if (!over) log(false, 'an exercise has start over');
  else {
    over.click(); await sleep(150);
    log(!/tone\(392/.test($('.ed-text').value) && !$('.notyet'), 'start over brings back the starting code', $('.ed-text').value);
    $('.btn.run').click(); await until(() => $('.notyet'));        // one try first, so show me doesn't ask
    $$('.story .btn').find(b => b.textContent === 'show me').click(); await sleep(150);
  }
  $('.btn.run').click();
  log(!!await until(() => next() && !next().disabled), 'the answer passes');
  next().click(); await sleep(200);
  // step 4: the quiz
  const opts = [0, 1].map(k => $(`.quiz .opt[data-k="${k}"]`));   // by their place in the lesson: the page shuffles them
  opts[0].click(); await sleep(80);
  log(opts[0].classList.contains('wrong') && next().disabled, 'a wrong quiz answer is marked and doesn\'t pass');
  opts[1].click(); await sleep(80);
  log(opts[1].classList.contains('right') && !next().disabled, 'the right answer passes');
  next().click();
  log(!!await until(() => $('.finished')), 'finish shows the done panel');
  log(progress.isDone('signal', 'hello'), 'the lesson is marked done');
  log(progress.data.sparks >= 9, `sparks were earned (${progress.data.sparks})`);
  const saved = await until(async () => { const r = await api('progress.load'); return r.progress && r.progress.done && r.progress.done['signal/hello'] ? r : null; });
  log(!!saved, 'progress is saved by the Mac');
  await go(main, '#/');
  const lit = $$('.led.lit');
  log(lit.length === 1 && lit[0].getAttribute('href') === '#/learn/signal/hello', 'its LED is lit on the route', lit.length);
  log(/1 day/.test($('.streak').textContent), 'the streak counts today', $('.streak').textContent);
  const up = $('.big-go').getAttribute('href') || '';
  log(up.startsWith('#/learn/') && up !== '#/learn/signal/hello', 'next up points at a lesson that isn\'t done', up);
}

// ---------------------------------------------------------------- the editor's keys
async function editorKeys(main) {
  await go(main, '#/play/signal');
  const ta = $('.ed-text');
  clearEditor(ta);
  type(ta, 'note(60');                              // ( closes itself
  log(ta.value === 'note(60)', '( closes itself', JSON.stringify(ta.value));
  type(ta, ')');
  log(ta.value === 'note(60)' && ta.selectionStart === 8, 'typing the ) steps over it', JSON.stringify(ta.value) + ' at ' + ta.selectionStart);
  type(ta, ' [');
  log(ta.value === 'note(60) []', '[ closes itself');
  key(ta, 'Backspace'); await sleep(30);
  log(ta.value === 'note(60) ', 'backspace between [ ] removes both', JSON.stringify(ta.value));
  clearEditor(ta); type(ta, "print('hi");
  log(ta.value === "print('hi')", 'quotes close themselves', JSON.stringify(ta.value));
  clearEditor(ta); type(ta, 'tone(220, 1)');
  key(ta, '/', { metaKey: true }); await sleep(30);
  log(ta.value === '// tone(220, 1)', '⌘/ comments the line', JSON.stringify(ta.value));
  key(ta, '/', { metaKey: true }); await sleep(30);
  log(ta.value === 'tone(220, 1)', '⌘/ again uncomments it', JSON.stringify(ta.value));
  key(ta, 'd', { metaKey: true }); await sleep(30);
  log(ta.value === 'tone(220, 1)\ntone(220, 1)', '⌘D duplicates the line', JSON.stringify(ta.value));
  clearEditor(ta); document.execCommand('insertText', false, 'b\na');
  ta.setSelectionRange(ta.value.length, ta.value.length);
  key(ta, 'ArrowUp', { altKey: true }); await sleep(30);
  log(ta.value === 'a\nb', '⌥↑ moves the line up', JSON.stringify(ta.value));
  clearEditor(ta); type(ta, 'Math.ra');
  const pop = await until(() => $('.ed-pop').style.display === 'block' && $$('.ed-choice').length ? $('.ed-pop') : null, 1500);
  log(!!pop && /Math\.random/.test(pop.textContent), 'completions pop up while typing', pop && pop.textContent);
  key(ta, 'Tab'); await sleep(30);
  log(ta.value === 'Math.random', 'tab takes the completion', JSON.stringify(ta.value));
  clearEditor(ta); type(ta, 'for'); key(ta, 'Escape'); key(ta, 'Tab'); await sleep(30);
  log(/^for \(let i = 0; i < ; i\+\+\) \{\n  \n\}$/.test(ta.value) && ta.value.slice(ta.selectionStart, ta.selectionStart + 4) === '; i+', 'for + tab grows a loop, cursor at the count', JSON.stringify(ta.value));
  clearEditor(ta); type(ta, 'if (x) {'); key(ta, 'Enter'); await sleep(30);
  log(/^if \(x\) \{\n  \n\}$/.test(ta.value), 'enter between { } opens an indented line', JSON.stringify(ta.value));
  clearEditor(ta); document.execCommand('insertText', false, 'tone(440, 1\nprint(2)');
  log(!!await until(() => /never closed/.test($('.ed-status').textContent), 2000), 'an open bracket is warned about under the editor', $('.ed-status').textContent);
  clearEditor(ta); type(ta, 'abc'); document.execCommand('undo');
  log(ta.value !== 'abc', '⌘Z undoes typing', JSON.stringify(ta.value));
  clearEditor(ta); document.execCommand('insertText', false, "print('ran by keys')");
  key(ta, 'Enter', { metaKey: true });
  log(!!await until(() => /ran by keys/.test($('.console').textContent)), '⌘↩ runs');
}

// ---------------------------------------------------------------- playground files
async function playground(main, ww) {
  const { api } = ww;
  await go(main, '#/play/signal');
  const ta = $('.ed-text'), name = $('.file-name');
  clearEditor(ta); document.execCommand('insertText', false, "print('saved by the test')");
  name.value = 'e2e-test.js';
  $('.save-row .btn').click();
  const listed = await until(async () => ((await api('file.list')).files || []).includes('signal/e2e-test.js'));
  log(!!listed, 'save writes ~/Documents/Wirewood/signal/e2e-test.js');
  const back = await api('file.load', { name: 'signal/e2e-test.js' });
  log(back.text === "print('saved by the test')", 'the file holds what was in the editor', back.text);
  const btn = await until(() => $$('.file-list button').find(b => b.textContent === 'e2e-test.js'));
  clearEditor(ta);
  if (btn) btn.click();
  log(!!await until(() => $('.ed-text').value === "print('saved by the test')"), 'opening it puts it back in the editor');
  await api('file.delete', { name: 'signal/e2e-test.js' });
}

// ---------------------------------------------------------------- today's patch
async function today(main, ww) {
  await go(main, '#/today');
  log(/today's patch/.test($('.crumbs').textContent), "today's patch shows a puzzle", $('.crumbs').textContent);
  const show = $$('.story .btn').find(b => b.textContent === 'show me');
  if (!show) return log(false, 'the puzzle has show me');
  show.click(); await sleep(300);
  const run = $('.btn.run');
  if (run && run.offsetParent) run.click();
  const next = await until(() => { const n = $('.story .btn.next'); return n && !n.disabled ? n : null; }, 60000);
  log(!!next, 'the puzzle can be solved');
  if (next) { next.click(); log(!!await until(() => /solved/.test(main.textContent)), 'solving it says so and counts for the streak'); }
  log(Object.values(ww.progress.data.puzzles).includes(new Date().toISOString().slice(0, 10)), 'the puzzle is recorded as solved today');
}

// ---------------------------------------------------------------- the warm-up drill
async function warmup(main, ww) {
  const { toType } = await import('../tracks/keys/drill.js');
  await go(main, '#/warmup', 400);
  const target = $('.keys-target');
  const text = $$('.k-ch', target).map(s => s.classList.contains('nl') ? '\n' : s.textContent).join('');
  log(text.length > 10 && $$('.k-key').length > 40, 'the warm-up shows real code and a keyboard', text.slice(0, 40));
  target.focus();
  const lit = $('.k-key.lit');
  log(!!lit, 'the next key is lit on the keyboard');
  key(target, '~');                                  // one wrong key
  for (const ch of toType(text)) { key(target, ch === '\n' ? 'Enter' : ch); await sleep(4); }
  log(!!await until(() => $('.keys-done')), 'typing it all to the end scores it', $('.keys-summary') && $('.keys-summary').textContent);
  const d = ww.progress.data.keys || {};
  log((d.runs || []).length === 1 && d.runs[0].acc < 100, 'the run (and the one wrong key) is remembered', JSON.stringify(d.runs));
  await go(main, '#/track/keys');
  log(!!$('.keys-panel') && /\d/.test($('.keys-bars').innerHTML), 'the keys page shows the run');
}

// ---------------------------------------------------------------- my files, sound
async function files(main) {
  await go(main, '#/files', 600);
  const tools = $$('.tools li');
  log(tools.length >= 6 && tools.every(li => li.classList.contains('ok') || /^✗ Go /.test(li.textContent)), 'my files: every tool is found on this Mac', tools.map(li => li.textContent).join(' | '));
}
async function sound(ww) {
  const { audio } = ww;
  await until(() => audio.ctx.state === 'running');
  log(audio.ctx.state === 'running', 'the sound engine is running', audio.ctx.state);
  audio.tone(440, 0.4);
  await sleep(150);
  const d = new Float32Array(audio.analyser.fftSize); audio.analyser.getFloatTimeDomainData(d);
  const rms = Math.sqrt(d.reduce((a, x) => a + x * x, 0) / d.length);
  log(rms > 1e-6, 'a tone really comes out (measured after the volume)', rms);
  const b = new Float32Array(4800).map((_, i) => Math.sin(i / 10));
  const h = audio.play(b, 48000);
  log(!!h && !!h.source, 'computed samples play');
}

// ---------------------------------------------------------------- every tool the Mac runs
async function tools(ww, buildPlugin) {
  const { api } = ww;
  const t = await api('tools');
  log(['clang', 'gforth', 'gs', 'uxn', 'uxnemu', 'juce', 'avr', 'arm', 'arduino', 'lua'].every(k => t[k]), 'tools: clang gforth gs uxn uxnemu juce avr-gcc arm-gcc arduino-cli luajit', JSON.stringify(t));
  let r = await api('c.run', { code: '#include <stdio.h>\nint main(void){ printf("hi %d\\n", 6*7); return 0; }' });
  log(r.ok && r.stdout === 'hi 42\n', 'c.run: C compiles and runs', r.errors || r.stdout);
  r = await api('c.run', { code: '#include "wirewood.h"\nfloat sound(long n){ return 0.5f * sinf(2*PI*440*n/SR); }', mode: 'audio', seconds: 1 });
  const buf = r.wav && await ww.audio.decodeWav(r.wav);
  log(r.ok && buf && Math.abs(buf.duration - 1) < 0.01, 'c.run audio: a WAV comes back and decodes', r.errors || (buf && buf.duration));
  r = await api('c.run', { code: '#include <cstdio>\n#include <vector>\nint main(){ std::vector<int> v{1,2,3}; std::printf("%zu\\n", v.size()); }', lang: 'cpp' });
  log(r.ok && r.stdout === '3\n', 'c.run: C++ too', r.errors);
  r = await api('c.run', { code: 'int main(void){ return x; }' });
  log(!r.ok && r.stage === 'compile' && /main\.c:1:\d+: error/.test(r.errors), 'c.run: a mistake comes back as clang\'s error', r.errors);
  r = await api('c.run', { code: 'int main(void){ for(;;); }' });
  log(r.timedOut === true, 'c.run: a program that never ends is stopped', JSON.stringify(r).slice(0, 120));
  r = await api('forth.run', { code: '2 3 + . cr' });
  log(r.ok && /^5\s*$/.test(r.stdout), 'forth.run: gforth', r.stdout + r.stderr);
  r = await api('forth.run', { code: 'require pebble.fs\nlist: a 0 3 7 ;\na 1 at . cr' });
  log(r.ok && /^3\s*$/.test(r.stdout), 'forth.run: the guide\'s pebble.fs is there', r.stdout + r.stderr);
  r = await api('ps.run', { code: 'newpath 10 10 moveto 100 100 lineto stroke showpage' });
  log(r.ok && r.png && r.png.length > 200, 'ps.run: Ghostscript draws a page', r.stderr);
  r = await api('ps.run', { code: '(hi) print', as: 'stdout' });
  log(r.ok && atob(r.stdout) === 'hi', 'ps.run: what PostScript prints comes back', r.stderr);
  r = await api('uxn.run', { code: '|0100 #68 #18 DEO #69 #18 DEO BRK' });
  log(r.ok && r.text === 'hi', 'uxn.run: uxnasm and uxncli', r.assembler + r.text);
  r = await api('uxn.run', { code: '|0100 #68 #18 DEOO BRK' });
  log(!r.ok && r.stage === 'assemble', 'uxn.run: an assembler mistake comes back', r.errors);
  r = await api('uxn.run', { code: '|0100 #01 #02 ADD POP BRK', emu: true });
  const up = await until(async () => (await api('proc.running', { name: 'uxnemu' })).running, 5000, 300);
  log(r.ok && !!up, 'uxn.run: the real uxnemu window opens');
  await api('proc.stop', { name: 'uxnemu' });
  const c = 'int main(void){ volatile unsigned char *p = (unsigned char *)0x25; *p ^= 32; return 0; }';
  for (const target of ['avr', 'm4', 'm7']) {
    r = await api('mcu.size', { code: c, target });
    log(r.ok && /text/.test(r.size) && r.asm.length > 20, `mcu.size: real ${target} size and assembly`, r.errors);
  }
  r = await api('mcu.size', { code: 'struct V { int x; int get() { return x; } }; int main() { V v{3}; return v.get(); }', target: 'm7', lang: 'cpp' });
  log(r.ok, 'mcu.size: C++ for the M7', r.errors);
  r = await api('arduino.cores');
  log(r.ok && /arduino:avr/.test(r.text), 'arduino-cli: the AVR boards are installed', r.text);
  r = await api('arduino.boards');
  log(r.ok, 'arduino-cli: lists boards (none plugged in is fine)', r.error);
  r = await api('arduino.build', { code: 'void setup(){ pinMode(13, OUTPUT); }\nvoid loop(){ digitalWrite(13, HIGH); delay(500); digitalWrite(13, LOW); delay(500); }' });
  log(r.ok && /Sketch uses \d+ bytes/.test(r.output), 'arduino-cli: a real Uno sketch compiles', (r.errors || r.output).slice(0, 200));
  r = await api('lua.run', { code: 'local t = {} for i = 1, 4 do t[#t + 1] = i * i end print(table.concat(t, ","))' });
  log(r.ok && r.stdout === '1,4,9,16\n', 'lua.run: LuaJIT runs Lua', r.stderr || r.stdout);
  r = await api('lua.run', { code: 'print(1)\nprint(nope.x)' });
  log(!r.ok && /main\.lua:2:/.test(r.stderr), 'lua.run: a mistake comes back with its line', r.stderr);
  r = await api('lua.start', { code: 'n = 0\nfor line in io.lines() do n = n + 1; print("got " .. line .. " " .. n); io.stdout:flush() end' });
  let s2 = r.ok ? await api('lua.send', { id: r.id, lines: ['enc 1 1', 'key 2 1'], wait: 120 }) : {};
  log(r.ok && /got enc 1 1 1\ngot key 2 1 2/.test(s2.out), 'lua.start + lua.send: a running Lua program answers events', JSON.stringify(s2));
  if (r.ok) { await api('lua.stop', { id: r.id }); const s3 = await api('lua.send', { id: r.id, lines: ['x'] }); log(!s3.ok, 'lua.stop ends it'); }
  r = await api('c.run', { lua: true, code: '#include <stdio.h>\n#include <lua.h>\n#include <lauxlib.h>\n#include <lualib.h>\nint main(void){ lua_State *L = luaL_newstate(); luaL_openlibs(L); luaL_dostring(L, "return 6 * 7"); printf("%d\\n", (int)lua_tointeger(L, -1)); lua_close(L); return 0; }' });
  log(r.ok && r.stdout === '42\n', 'c.run lua: C that embeds Lua (like norns\' matron)', r.errors || r.stdout);
  const ports = await api('sp1.ports');
  log(ports.ok, `sp1: looks for SP-1s (${(ports.ports || []).length} plugged in)`);
  if (!(ports.ports || []).length) {
    r = await api('sp1.try', { text: 'the s is sine\ns -> out\n' });
    log(!r.ok && /no SP-1/.test(r.error), 'sp1: with none plugged in, it says so kindly', r.error);
  }
  // the ER-301: a package built for the emulator, run there, compiled for the module's processor, built for the module
  r = await api('er301.tools');
  log(r.ok && typeof r.build === 'boolean' && typeof r.emu === 'boolean', 'er301.tools says what this Mac has', JSON.stringify(r).slice(0, 200));
  if (r.build) {
    const X = await import('../tracks/er301/examples.js'), S = await import('../tracks/er301/sim.js');
    const sheet = S.parseSheet(X.SHEET.replace(/mine/g, 'wwetoe'));
    const files = S.packageFiles(sheet);
    let b = await api('er301.build', { name: 'wwetoe', version: '0.0.1', files, target: 'emu' });
    log(b.ok && /wwetoe-0\.0\.1\.pkg/.test(b.pkg || '') && /libwwetoe\.so/.test(b.contents || ''), 'er301.build: a package for the emulator', (b.errors || b.error || '').slice(0, 300));
    const bad = await api('er301.build', { name: 'wwetoe', version: '0.0.1', files: { ...files, 'Gain.h': files['Gain.h'].replace('mGain.value()', 'mGian.value()') }, target: 'emu' });
    log(!bad.ok && /mGian/.test(bad.errors || ''), 'er301.build: a mistake comes back as GCC\'s error');
    b = await api('er301.build', { name: 'wwetoe', version: '0.0.1', files, target: 'emu' });
    if (r.emu) {
      const e = await api('er301.emu', { name: 'wwetoe', version: '0.0.1', units: ['Gain'], source: 'Test Osc', frames: 60 });
      log(e.ok && /Gain/.test(e.chain || '') && (e.png || '').length > 1000, 'er301.emu: it installs, loads and runs in the emulator, with a picture', JSON.stringify([e.error, e.loaded, e.chain, e.errors]).slice(0, 300));
    }
    if (r.asm) {
      const a = await api('er301.asm', { code: X.NEON, makes: ['new Gain()'], opt: 'Os' });
      log(a.ok && /vmul\.f32/.test(a.asm || ''), 'er301.asm: process() compiled for the Cortex-A8', (a.errors || a.error || '').slice(0, 200));
    }
    if (r.hw) {
      const h = await api('er301.build', { name: 'wwetoe', version: '0.0.1', files, target: 'hw' });
      const { hwChecks } = await import('../tracks/er301/benches.js');
      log(h.ok && hwChecks(h).ok, 'er301.build: a package for the module, and it passes the checker', (h.errors || h.error || '').slice(0, 300));
    }
    const card = await api('er301.card', {});
    log(card.ok && Array.isArray(card.cards), 'er301.card looks for an ER-301 SD card');
    await api('file.delete', { name: 'er301/wwetoe' });
  }
  r = await api('file.save', { name: 'e2e/a.txt', text: 'x' });
  log(r.ok && (await api('file.load', { name: 'e2e/a.txt' })).text === 'x', 'files: save and load');
  await api('file.delete', { name: 'e2e/a.txt' }); await api('file.delete', { name: 'e2e' });
  r = await api('file.load', { name: '../../etc/passwd' });
  log(!r.ok, 'files: can\'t reach outside ~/Documents/Wirewood');
  if (buildPlugin) {
    r = await api('plugin.build', { name: 'WwEndToEnd', kind: 'effect', process: 'for (int i = 0; i < n; i++) { left[i] *= p("gain"); right[i] *= p("gain"); }', params: [['gain', 'Gain', 0, 1, 0.5]] });
    log(r.ok && r.job, 'plugin.build starts a JUCE build', r.error);
    let st = {};
    const end = Date.now() + 20 * 60000;
    while (r.ok && Date.now() < end) { await sleep(3000); st = await api('plugin.status', { job: r.job }); if (st.done) break; }
    log(st.done && st.built, 'plugin.build: a real plug-in builds and installs', (st.log || '').slice(-400));
    lines.push('(remove the test plug-in afterwards: WwEndToEnd in ~/Library/Audio/Plug-Ins and ~/Documents/Wirewood/plugins)');
  }
}

// ---------------------------------------------------------------- every step of every lesson, every button on its bench
const AWAY = /upload|build|uxnemu|uxncli|send|try|hello|reveal|finder|compile|flash|save|open|play it on|real chip/i;
/** what a person would see at once: a broken number, a label cut off at the edge of its drawing, a page wider than the window */
function looksWrong() {
  for (const el of $$('.bench svg')) {
    const box = el.getBoundingClientRect(); if (!box.width || getComputedStyle(el).overflow === 'visible') continue;
    for (const x of $$('text', el)) {
      const b = x.getBoundingClientRect(); if (!b.width) continue;
      if (/\bNaN\b|\bundefined\b|\[object /.test(x.textContent)) return `a drawing says "${x.textContent}"`;
      if (b.left < box.left - 2 || b.right > box.right + 2 || b.top < box.top - 4 || b.bottom > box.bottom + 4) return `"${x.textContent}" is cut off in its drawing`;
    }
  }
  const wide = document.documentElement.scrollWidth - innerWidth;
  return wide > 1 ? `the page is ${wide} px wider than the window` : '';
}
/** every option of a quiz: the wrong ones and the right one all have something to say */
function everyAnswer(bad) {
  const opts = $$('.story .quiz .opt');
  for (const o of opts) { o.click(); if (!$('.story .why').textContent.trim()) bad('a quiz answer says nothing'); }
  if (opts.length && $$('.story .opt.right').length !== 1) bad('the quiz has no right answer');
  return opts.length;
}
async function everyStep(main, tracks, ww) {
  let steps = 0, clicks = 0, puzzles = 0;
  for (const t of tracks) {
    let bad = [];
    for (const l of t.lessons) {
      for (let i = 0; i < (l.steps || []).length; i++) {
        const e = watchErrors();
        await go(main, `#/learn/${t.id}/${l.id}?step=${i + 1}`, 120);
        steps++;
        const broke = $('.bench .err') && /broke/.test($('.bench .err').textContent);
        if (!$('.story .say') || broke) bad.push(`${l.id} step ${i + 1}: ${broke ? $('.bench .err').textContent : 'no story'}`);
        // the run button, with the starter code as it is
        const run = $('.btn.run');
        if (run && run.offsetParent) { run.click(); await until(() => !/running…/.test($('.console').textContent), 30000, 60); }
        // every button and slider on the bench
        for (const b of $$('.bench button, .bench [role=button]')) {
          if (!b.isConnected || AWAY.test(b.textContent) || b.disabled) continue;
          b.click(); clicks++; await sleep(15);
        }
        for (const r of $$('.bench input[type=range]')) {
          if (!r.isConnected) continue;
          for (const v of [r.min, r.max, (+r.min + +r.max) / 2]) {
            if (!r.isConnected) break;
            r.value = v; r.dispatchEvent(new Event('input', { bubbles: true })); r.dispatchEvent(new Event('change', { bubbles: true })); clicks++;
            const odd = looksWrong(); if (odd) bad.push(`${l.id} step ${i + 1}, slider at ${v}: ${odd}`);
          }
        }
        for (const c of $$('.bench input[type=checkbox]')) { if (c.isConnected) { c.click(); clicks++; } }
        clicks += everyAnswer(why => bad.push(`${l.id} step ${i + 1}: ${why}`));
        await sleep(60);
        const odd = looksWrong(); if (odd) bad.push(`${l.id} step ${i + 1}: ${odd}`);
        if (watchErrors() > e) bad.push(`${l.id} step ${i + 1}: ${errors.slice(e).join(' | ')}`);
      }
    }
    for (const p of t.puzzles || []) {
      const e = watchErrors();
      await go(main, `#/today?puzzle=${encodeURIComponent(p.id)}`, 120);
      clicks += everyAnswer(why => bad.push(`puzzle ${p.id}: ${why}`));
      const odd = !$('.crumbs').textContent.includes(p.title) ? 'does not open' : looksWrong();
      if (odd || watchErrors() > e) bad.push(`puzzle ${p.id}: ${odd || errors.slice(e).join(' | ')}`);
      puzzles++;
    }
    if (t.playground) {
      const e = watchErrors();
      await go(main, `#/play/${t.id}`, 300);
      for (const b of $$('.bench button')) { if (b.isConnected && !AWAY.test(b.textContent) && !b.disabled) { b.click(); clicks++; await sleep(15); } }
      if (watchErrors() > e) bad.push(`playground: ${errors.slice(e).join(' | ')}`);
    }
    log(bad.length === 0, `${t.id}: every step opens, runs its starter, and every bench control works`, [...new Map(bad.map(b => [b.replace(/, slider at [^:]*/, ''), b])).values()].join(' || '));
  }
  ww.audio.stopAll();
  lines.push(`(${steps} steps and ${puzzles} puzzles opened, ${clicks} controls pressed)`);
}

// ---------------------------------------------------------------- every place that should make a sound does
/** each step with its solution: run it, press every button that promises sound, and measure what leaves the volume knob */
async function everySound(main, tracks, ww) {
  const { audio } = ww, d = new Float32Array(audio.analyser.fftSize);
  let asked = 0;
  for (const k of ['playBuffer', 'tone', 'hit']) { const f = audio[k]; audio[k] = function (...a) { asked++; return f.apply(this, a); }; }
  const tone = audio.tone; audio.tone = function (...a) { if (!/celebrate/.test(new Error().stack)) return tone.apply(this, a); asked--; };   // the little tune for a right answer proves nothing
  const level = () => { audio.analyser.getFloatTimeDomainData(d); return d.reduce((m, x) => Math.max(m, Math.abs(x)), 0); };
  const heard = ms => until(() => level() > 1e-7, ms, 15);
  const quiet = async () => { audio.stopAll(); await until(() => level() < 1e-8, 1500, 15); };
  for (const t of tracks) {
    const bad = []; let sounds = 0;
    const check = async where => {
      const run = $('.btn.run'); let made = false;
      if (run && run.offsetParent) {
        await quiet(); const n = asked;
        run.click(); await until(() => !/running…/.test($('.console').textContent), 30000, 30); await sleep(40);
        if (asked > n) { made = true; if (await heard(1200)) sounds++; else bad.push(`${where}: run plays silence`); }
      }
      // cmos plays while its power is on; norns and teletype play when a key or a trigger is pressed. What they play is the learner's, so silence is not a fault here
      for (const b of $$('.cmos-power, .norns-key, .tt-jack.in')) {
        if (!b.offsetParent) continue;
        await quiet(); b.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true, pointerId: 1 })); b.click();
        if (await heard(b.matches('.cmos-power') ? 900 : 250)) sounds++;
        b.dispatchEvent(new PointerEvent('pointerup', { bubbles: true, pointerId: 1 })); if (b.matches('.cmos-power')) b.click();
      }
      for (const b of $$('.bench button, .bench [role=button]')) {
        const name = b.textContent.trim().slice(0, 30);
        // "step" and "watch" move a picture; a bare "play" too
        if (!b.offsetParent || !/\bhear|listen|▶ *\w|\bsound|noise/i.test(name) || /step|watch/.test(name) || b.matches('.run, .pix-play') || AWAY.test(name)) continue;
        if (b.disabled) { if (made && /again/.test(name)) bad.push(`${where}: "${name}" stays off though the code made sound`); continue; }
        await quiet(); b.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true, pointerId: 1 })); b.click();
        const ok = await heard(1500); b.dispatchEvent(new PointerEvent('pointerup', { bubbles: true, pointerId: 1 }));
        if (ok) sounds++; else if (!/it has stopped/.test($('.bench').textContent)) bad.push(`${where}: "${name}" is silent`);
      }
    };
    for (const l of t.lessons) for (let i = 0; i < (l.steps || []).length; i++) {
      await go(main, `#/learn/${t.id}/${l.id}?step=${i + 1}&solve`, 60);
      if ($('.bench')) await check(`${l.id} step ${i + 1}`);
    }
    if (t.playground) { await go(main, `#/play/${t.id}`, 300); await check('playground'); }
    if (!sounds && /^(cmos|norns|orca|speakers|acoustics)$/.test(t.id)) bad.push('no sound at all');
    log(!bad.length, `${t.id}: ${sounds} sounds asked for and measured`, bad.join(' || '));
  }
  audio.stopAll();
}

// ---------------------------------------------------------------- after a restart
async function verify({ main, tracks, ww }) {
  const { progress, api } = ww;
  log(progress.isDone('signal', 'hello'), 'after a restart: the finished lesson is still done');
  log(((progress.data.keys || {}).runs || []).length >= 1, 'after a restart: the typing run is still there');
  log((progress.data.look || {}).scheme === 'cobalt' && document.body.dataset.scheme === 'cobalt' && document.body.dataset.theme === 'light', 'after a restart: the colours are still the chosen ones', JSON.stringify(progress.data.look));
  await go(main, '#/');
  const signal = $$('.module').find(m => /signal/.test(m.textContent));
  log(signal && $$('.led.lit', signal).length === 1, 'after a restart: its LED is still lit');
  log(/1 day/.test($('.streak').textContent), 'after a restart: the streak is still 1 day');
}
