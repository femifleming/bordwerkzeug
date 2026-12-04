// Tongval end-to-end test library. tests/run.sh puts this in front of every scenario and the app runs the
// result inside the real page (TONGVAL_TEST), so it drives the same DOM, engine and native bridge a person uses.
// The page's own globals are in scope here: S, COURSE, STORIES, SOUNDS, L0, EX, VIEWS, Speech, go, $, $$, …
'use strict';
const T = window.TVT = {
  cbs: {}, n: 0, fails: 0, passes: 0, spoken: [], byId: {}, pending: [], hear: null, listens: 0, counts: {},
  cb(n, v) { const f = T.cbs[n]; delete T.cbs[n]; f && f(v); },
  call(op, o = {}) { return new Promise(r => { const n = ++T.n; T.cbs[n] = r; window.webkit.messageHandlers.tv.postMessage(Object.assign({ cmd: 'test', op, n }, o)); }); },
  log(msg) { return T.call('log', { msg: String(msg) }); },
  // native reports which voice spoke: at the start of a clip (rms -1, or an Apple voice) and at the end of a cached clip (rms = loudest block)
  src(id, src, rms) {
    if (src.startsWith('apple:') || rms === -1) { const e = T.pending.shift(); if (e) { e.src = src; e.id = id; T.byId[id] = e; } }
    else if (T.byId[id]) T.byId[id].rms = rms;
  },
  // the microphone is scripted: T.hear = { text } | { err: code } | { silent: true } | { hold: true }
  listen(id) {
    T.listens++; const h = T.hear || { text: '' }; T.lastListen = id;
    setTimeout(() => {
      if (h.err) return TVN.listenErr(id, h.err);
      TVN.listening(id); TVN.level(0.3);
      if (h.hold) return;                                   // keeps listening until the page stops it
      if (!h.silent) TVN.heard(id, String(h.text).split(' ')[0], false);
      TVN.heard(id, h.silent ? '' : h.text, true); TVN.level(0);
    }, 10);
  },
};
const ok = (cond, name, extra) => { if (cond) T.passes++; else { T.fails++; T.log('FAIL  ' + name + (extra !== undefined ? '  — ' + (typeof extra === 'string' ? extra : JSON.stringify(extra)) : '')); } return !!cond; };
const eq = (a, b, name) => ok(JSON.stringify(a) === JSON.stringify(b), name, { got: a, want: b });
const wait = ms => new Promise(r => setTimeout(r, ms));
const until = async (f, what = '', ms = 6000) => { const t0 = performance.now(); for (;;) { const v = f(); if (v) return v; if (performance.now() - t0 > ms) throw new Error('timeout waiting for ' + what); await wait(10); } };
const shot = name => T.call('shot', { name });
const section = async name => { await T.log('· ' + name); };
window.addEventListener('error', e => { T.fails++; T.log('FAIL  uncaught error: ' + e.message + ' @' + e.lineno); });
window.addEventListener('unhandledrejection', e => { T.fails++; T.log('FAIL  unhandled rejection: ' + (e.reason && e.reason.stack || e.reason)); });
// animations do not advance in a hidden window: show the end state at once
document.head.insertAdjacentHTML('beforeend', '<style>*{transition:none!important;animation:none!important;scroll-behavior:auto!important}</style>');

// every say() is recorded together with the voice that really played it
const speakOrig = Speech.speak;
Speech.speak = (text, o = {}) => { const e = { text, voice: o.voice || 'A', slow: !!o.slow, choice: (o.voice === 'B' ? S.settings.voiceB : S.settings.voiceA) || '' }; T.spoken.push(e); T.pending.push(e); return speakOrig(text, o); };
const settle = async () => { await until(() => !T.pending.length, 'native voice reports', 15000); };

/* ---------- solving exercises the way a learner would ---------- */
const setInput = (inp, v) => { inp.focus(); inp.value = v; inp.oninput && inp.oninput(); };
const tokClean = t => t.replace(/[.,!?;:]+$/g, '').replace(/^[“"(]+|[”")]+$/g, '');
const key = k => document.dispatchEvent(new KeyboardEvent('keydown', { key: k, bubbles: true }));
const foot = () => $('.s-foot');
const resolved = () => /\b(ok|bad)\b/.test(foot().className);
const SOLVE = {
  intro() { }, soundCard() { }, ruleCard() { },
  async pickOpt(st, right, wrong, useKeys) {
    const btns = $$('.opt', $('.s-inner'));
    let i = btns.findIndex(b => b.textContent.replace(/^\d/, '') === right);
    ok(i >= 0, `${st.ex}: the right answer is among the options`, { right, opts: btns.map(b => b.textContent) });
    eq(new Set(btns.map(b => b.textContent)).size, btns.length, `${st.ex}: options are all different (${right})`);
    if (wrong) i = (i + 1) % btns.length;
    ok($('#go').disabled, `${st.ex}: Check is disabled until something is picked`);
    if (useKeys) { key(String(i + 1)); key('Enter'); } else { btns[i].click(); $('#go').click(); }
  },
  listenPick(st, w, k) { return SOLVE.pickOpt(st, st.c.en, w, k); },
  readPick(st, w, k) { return SOLVE.pickOpt(st, st.c.nl, w, k); },
  earTest(st, w, k) { return SOLVE.pickOpt(st, st.pair[st.which], w, k); },
  async match(st, wrong) {
    const body = $('.s-inner');
    if (wrong) {   // one wrong pair first
      const l = $('[data-l]', body), it = st.items.find(x => x.nl === l.textContent);
      const r = $$('[data-r]', body).find(b => b.textContent !== it.en);
      l.click(); r.click(); ok(l.classList.contains('wrong'), 'match: a wrong pair is marked'); await wait(450);
    }
    for (const it of st.items) {
      const l = $$('[data-l]', body).find(b => !b.classList.contains('good') && b.textContent === it.nl);
      const r = $$('[data-r]', body).find(b => !b.classList.contains('good') && b.textContent === it.en);
      if (!ok(l && r, 'match: both halves of a pair are on screen', it)) continue;
      l.click(); r.click();
    }
    await until(resolved, 'match to resolve');
    ok(/\bok\b/.test(foot().className), 'match: resolves as correct');
  },
  typeNl(st, wrong, useKeys) {
    const inp = $('.tin'); ok(document.activeElement === inp, 'typeNl: the field has focus');
    setInput(inp, wrong ? 'zzzz' : st.c.nl);
    useKeys ? inp.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true })) : $('#go').click();
  },
  dictate(st, wrong) { setInput($('.tin'), wrong ? 'zzzz' : st.c.nl); $('#go').click(); if (!wrong) ok($$('.diff .w.miss').length === 0, 'dictate: every word marked as heard', st.c.nl); },
  tiles(st, wrong) {
    const body = $('.s-inner'), want = st.c.nl.split(/\s+/).map(tokClean).filter(Boolean).map(t => t.toLowerCase());
    ok($$('.slot', body).length >= want.length, 'tiles: enough steps for the sentence', st.c.nl);
    const seq = wrong ? want.slice(1) : want;
    for (const w of seq) {
      const b = $$('.bank .tile', body).find(b => !b.classList.contains('used') && b.textContent.toLowerCase() === w);
      if (!ok(b, 'tiles: a tile exists for every word', { w, nl: st.c.nl, bank: $$('.bank .tile', body).map(b => b.textContent) })) return;
      b.click();
    }
    if (wrong && !seq.length) $('.bank .tile', body).click();
    $('#go').click();
  },
  async speakIt(st, wrong) {
    const mic = $('.mic');
    for (let i = 0; i < (wrong ? 3 : 1) && !resolved(); i++) {
      T.hear = { text: wrong ? 'bla bla ' + 'bla '.repeat(i) : st.c.nl };
      const before = $('.heard').textContent; mic.click();
      await until(() => resolved() || (!mic.classList.contains('live') && $('.heard').textContent !== before && !/…$/.test($('.heard').textContent)), 'speakIt to answer');
    }
    await until(resolved, 'speakIt to resolve');
    if (!wrong) ok($$('.sent .w.miss').length === 0 && $$('.sent .w.hit').length > 0, 'speakIt: every word turns green', st.c.nl);
    else ok($$('.sent .w.miss').length > 0, 'speakIt: missed words turn red');
  },
  async roleLine(st, wrong) {
    if (st.c.s === 'A') return;
    const mic = $('.mic');
    if (mic) {
      for (let i = 0; i < (wrong ? 3 : 1) && !resolved(); i++) { T.hear = { text: wrong ? 'ik weet het niet ' + 'meer '.repeat(i) : st.c.nl }; const before = $('.heard').textContent; mic.click(); await until(() => resolved() || (!mic.classList.contains('live') && $('.heard').textContent !== before), 'roleLine to answer'); }
      await until(resolved, 'roleLine to resolve');
    } else { setInput($('.tin'), wrong ? 'zzzz' : st.c.nl); $('#go').click(); }
  },
};
const GRADED = new Set(['listenPick', 'readPick', 'earTest', 'match', 'typeNl', 'dictate', 'tiles', 'speakIt', 'roleLine']);

// Work through the session on screen until its finish card; returns { steps, wrong, kinds }.
// o.wrongEvery: answer every n-th graded step wrongly the first time it appears. o.keys: answer by keyboard where possible.
async function playSession(o = {}) {
  let steps = 0, wrong = 0, guard = 0, graded = 0; const kinds = {};
  await until(() => $('.session'), 'a session to start');
  while (!$('.finish')) {
    if (++guard > 3000) throw new Error('session does not end');
    const st = window.__cur; kinds[st.ex] = (kinds[st.ex] || 0) + 1; T.counts[st.ex] = (T.counts[st.ex] || 0) + 1; steps++;
    if (o.onStep) await o.onStep(st);
    if (o.shots && !T.shotDone[st.ex] && !(st.ex === 'roleLine' && st.c.s === 'A')) { T.shotDone[st.ex] = 1; await shot('ex-' + st.ex); }
    const isGraded = GRADED.has(st.ex) && !(st.ex === 'roleLine' && st.c.s === 'A');
    let w = false;
    if (isGraded) { graded++; if (o.wrongEvery && graded % o.wrongEvery === 0 && !st._w) { w = st._w = true; wrong++; } }
    await SOLVE[st.ex](st, w, !!o.keys);
    if (isGraded) {
      await until(resolved, st.ex + ' to show feedback');
      const wantOk = st.ex === 'match' ? true : !w;   // pairs always end right; the misses are counted on the way
      eq(/\bok\b/.test(foot().className), wantOk, `${st.ex}: ${wantOk ? 'the right answer is accepted' : 'a wrong answer is marked wrong'} (${(st.c && st.c.nl) || ''})`);
      ok($('.fb').textContent.trim().length > 0, `${st.ex}: feedback text is shown`);
    } else ok(!$('#go').disabled && $('#go').style.visibility !== 'hidden', `${st.ex}: Continue is available`);
    if (o.keys) key('Enter'); else $('#go').click();
    await wait(0);
  }
  return { steps, wrong, kinds };
}
T.shotDone = {};
const finishSession = async () => { await until(() => $('.finish'), 'the finish card'); const t = $('.finish').textContent; $('#go').click(); await wait(0); return t; };
// a scenario that cannot go on says where it was: the error, what is on screen, and a screenshot
const stopped = async e => { T.fails++; await T.log('FAIL  scenario stopped: ' + (e && (e.message + '  ' + String(e.stack).split('\n').slice(0, 3).join(' < ')) || e)); await T.log('      on screen: ' + main.innerText.replace(/\s+/g, ' ').slice(0, 400)); await shot('zz-stopped'); };
