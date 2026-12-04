// Scenario 1 — a whole learner's life in one run, on an empty profile:
// Lesson 0, all lessons (words, grammar, sentences, conversation), review, sound lab, stories, dictionary,
// settings, export/import/reset, error states of the microphone, and which voice really spoke every string.
(async () => {
try {
  await until(() => Speech.voices().length, 'the voice list');
  const cacheVoices = Speech.voices().filter(v => v.kind === 'cache').map(v => v.id);
  await T.log('voices: ' + Speech.voices().map(v => v.id + (v.count ? ' (' + v.count + ')' : '')).join(', '));

  await section('engine: numbers, normalising, matching, spaced repetition, streak');
  eq([0, 7, 20, 21, 22, 30, 48, 99, 100].map(numNl), ['nul', 'zeven', 'twintig', 'eenentwintig', 'tweeentwintig', 'dertig', 'achtenveertig', 'negenennegentig', 'honderd'], 'numNl');
  eq(norm('  Hé, ’s Avonds: 8 uur!  '), 'he s avonds acht uur', 'norm folds accents, digits and punctuation');
  eq(norm("Het is 's avonds 21 graden."), norm('het is s avonds eenentwintig graden'), 'norm: speech recogniser digits match written numbers');
  eq([lev('fiets', 'fiest'), lev('huis', 'huis'), lev('a', 'abcd')], [2, 0, 9], 'lev');
  eq(lcsMatch(toks('Ik woon in Rotterdam.'), toks('ik woon rotterdam')), [true, true, false, true], 'lcsMatch marks the missed word');
  eq(lcsMatch(toks('Goedemorgen, hoe gaat het?'), toks('goedemorgen hoe gaat het')), [true, true, true, true], 'lcsMatch full sentence');
  eq(wordIndexAt('Hoe gaat het?', 4), 1, 'wordIndexAt');
  eq(hiSpell('huis', 'ui'), 'h<u>ui</u>s', 'hiSpell underlines the letters of the sound');
  eq(cellSay('gewerkt {(k in kofschip)}'), 'gewerkt', 'grammar cell: English note is not spoken');
  eq(cellSay('{I may}'), '', 'grammar cell: an English cell is silent');
  eq(cellSay('bent  (ben jij?)'), 'bent ben jij?', 'grammar cell: Dutch in brackets is spoken');
  { // SM-2-ish schedule
    S.cards['w:test|test'] = { due: today(), ivl: 0, ease: 2.5, reps: 0, lapses: 0 };
    const seq = []; for (let i = 0; i < 5; i++) { grade('w:test|test', true); seq.push(S.cards['w:test|test'].ivl); }
    eq(seq, [1, 3, 8, 21, 57], 'review intervals grow: 1, 3, 8, 21, 57 days');
    grade('w:test|test', false); const c = S.cards['w:test|test'];
    ok(c.ivl === 0 && c.due === today() + 1 && c.lapses === 1 && c.ease < 2.75, 'a miss resets the card to tomorrow', c);
    delete S.cards['w:test|test'];
  }
  { // streak
    const keep = JSON.stringify(S); const t = today();
    S.lastDay = t - 1; S.streak = 4; addXP(1); eq(S.streak, 5, 'streak: yesterday → +1');
    S.lastDay = t - 3; S.streak = 9; addXP(1); eq(S.streak, 1, 'streak: a missed day starts again at 1');
    S.lastDay = t - 2; S.streak = 9; eq(streakNow(), 0, 'streak shown as 0 after a missed day');
    S = JSON.parse(keep); save(); header();
  }
  ok(Object.keys(INDEX).length > 900, 'index of words and sentences', Object.keys(INDEX).length);
  eq(INDEX['w:zijn|to be'].unit.id, 'u01', 'a word that returns later stays filed under its first lesson');

  await section('home on an empty profile');
  eq(S.xp, 0, 'empty profile starts at 0 XP'); eq(unitsDone(), 0, 'no lessons done');
  ok($('.card.next').textContent.includes('Klanken en spelling'), 'home offers Lesson 0 first');
  ok(/Start here/.test($('.card.next').textContent), 'UI is English for a beginner');
  eq($('nav a[data-go=home] span').textContent.trim(), 'Today Vandaag', 'sidebar shows English with the Dutch word next to it');
  eq(document.documentElement.lang, 'en', 'page language attribute');
  $('.h1 + .play, .row .play').click(); await settle();
  ok(/^Goede/.test(T.spoken[T.spoken.length - 1].text), 'greeting has a play button that speaks');
  await shot('01-home-new');

  await section('lesson 0');
  $('#goUnit').click(); ok($('.unit-head .n').textContent === '0', 'Start opens Lesson 0');
  eq($$('.step[data-p]').length, 3, 'Lesson 0 has three parts');
  for (const part of L0.parts) {
    go('lesson0'); $(`.step[data-p="${part.id}"]`).click();
    const r = await playSession({ shots: true, wrongEvery: part.id === 'klinkers' ? 5 : 0 });
    ok(r.kinds.soundCard === part.cards.length && r.kinds.ruleCard === 1 && r.kinds.earTest >= 8 && r.kinds.dictate >= 4, `lesson 0 ${part.id}: cards, rule, ear test, spelling`, r.kinds);
    const fin = await finishSession(); ok(/XP/.test(fin), 'finish card shows XP');
    ok(S.l0[part.id], `lesson 0 ${part.id} is marked done`); ok($('.unit-head'), 'back on the Lesson 0 page');
  }
  ok(l0Done(), 'Lesson 0 complete'); ok($$('.step.done').length === 3, 'all three parts show ✓');
  go('home'); ok(/Hallo!/.test($('.card.next').textContent), 'home now offers lesson 1');

  await section('course map + locking');
  go('course'); eq($$('.cell[data-u]').length, COURSE.length, 'every lesson on the map');
  eq($$('.cell.locked').length, COURSE.length - 1, 'only lesson 1 is open'); ok($('#zeroCell').classList.contains('c-yellow'), 'Lesson 0 block is coloured');
  $('.cell[data-u=u02]').click(); ok(route.v === 'course' && $('#toast').classList.contains('on'), 'a locked lesson explains itself and stays shut');
  await shot('02-course-start');

  await section('quitting a round keeps nothing half-done');
  go('unit', 'u01'); $('.step[data-k=words]').click(); await until(() => $('.session'), 'words session');
  $('#go').click(); await wait(0); $('.x').click(); await wait(0);
  ok($('.unit-head') && !(S.units.u01 || {}).words, '✕ returns to the lesson, words not marked done');
  eq((await T.call('alerts')).filter(a => /Stop\?/.test(a)).length, 1, '✕ asks before throwing a round away');
  // leaving through the sidebar: the round's keys must be dead, or Enter on another page would keep playing it
  $('.step[data-k=words]').click(); await until(() => $('.session'), 'words session'); $('#go').click(); await wait(0);
  $('nav a[data-go=words]').click(); ok($('.search') && !$('.session'), 'the sidebar leaves a round');
  { const said = T.spoken.length, xp = S.xp; for (let i = 0; i < 80; i++) key('Enter'); await wait(50);
    ok(T.spoken.length === said && S.xp === xp && !(S.units.u01 || {}).words, 'an abandoned round does not go on in the background', { said: T.spoken.slice(said).map(x => x.text), xp: S.xp - xp, focus: document.activeElement && document.activeElement.outerHTML.slice(0, 120) }); }
  { go('story', 's01'); const w = $$('.gw').find(x => x.dataset.g); w.click(); ok($('.gloss'), 'translation bubble shows'); go('home'); ok(!$('.gloss'), 'and does not follow you to another page'); }

  await section('microphone: errors and fallbacks (lesson 1 sentences + conversation)');
  { // speakIt error text + skip for an hour
    go('unit', 'u01'); $('.step[data-k=zinnen]').click(); await until(() => $('.session'), 'zinnen');
    let saw = false, guard = 0;
    while (!$('.finish') && ++guard < 200) {
      const st = window.__cur;
      if (st.ex === 'speakIt' && !saw) {
        saw = true;
        for (const code of ['speech-denied', 'mic-denied', 'no-mic', 'unavailable', 'mic-start']) {
          T.hear = { err: code }; $('.mic').click(); await until(() => !$('.mic').classList.contains('live') && $('.heard').textContent.length > 30, 'error ' + code);
          ok($('.heard').textContent.includes(listenMsg(code)) && /skip speaking/.test($('.heard').textContent), `speaking: ${code} is explained in English and points at the way out`, $('.heard').textContent);
        }
        await shot('03-mic-error');
        T.hear = { silent: true }; $('.mic').click(); await until(() => /didn’t hear anything/.test($('.heard').textContent), 'silence message');
        ok(!resolved(), 'silence is not counted as a wrong answer');
        // a result that arrives after the step was skipped must not land on the next step
        T.hear = { hold: true }; const ln = T.listens; $('.mic').click(); await until(() => T.listens > ln, 'listening'); const id = T.lastListen;
        $('.skiplink').click(); await wait(0);
        ok(S.micOffUntil > Date.now() + 3500e3, '“skip speaking for an hour” is stored');
        const cur = window.__cur; TVN.heard(id, 'hallo', true); await wait(30);
        ok(window.__cur === cur && !resolved(), 'late recogniser result is ignored after skipping');
        ok(!Speech.canListen(), 'speaking is off for now');
        continue;
      }
      await SOLVE[st.ex](st, false); if (GRADED.has(st.ex)) await until(resolved, 'feedback'); $('#go').click(); await wait(0);
    }
    ok(saw, 'lesson 1 sentences contain a speaking exercise'); ok($('.finish'), 'sentences round finishes with speaking skipped');
    ok(!$$('.s-inner .mic').length, 'no speaking steps are left'); await finishSession();
    ok(S.units.u01.zinnen, 'sentences done'); S.micOffUntil = 0; S.units.u01 = {}; for (const k of Object.keys(S.cards)) delete S.cards[k]; save();
  }
  { // conversation: listen error → type instead
    go('unit', 'u01'); $('.step[data-k=gesprek]').click(); $('#role').click(); await until(() => $('.session'), 'roleplay');
    let typed = 0, guard = 0;
    while (!$('.finish') && ++guard < 100) {
      const st = window.__cur;
      if (st.c.s === 'B' && typed === 0) {
        ok($('.mic') && $('#typeNow') && $('#typeHour'), 'your line: microphone plus two ways to type instead');
        T.hear = { err: 'mic-denied' }; $('.mic').click(); await until(() => /type the line instead/.test($('.heard').textContent), 'role error');
        ok($('.heard').textContent.includes('No microphone access'), 'conversation: microphone error is explained');
        $('#hint').click(); ok($('#hintTxt').style.visibility === 'visible', 'hint shows the line'); await settle(); eq(T.spoken[T.spoken.length - 1].voice, 'B', 'hint is spoken by voice B');
        $('#typeNow').click(); await wait(0);
        ok($('.tin') && !$('.mic') && window.__cur === st, 'the same line can now be typed'); await shot('04-role-typed');
        setInput($('.tin'), st.c.nl); $('#go').click(); await until(resolved, 'typed line'); ok(/\bok\b/.test(foot().className), 'typed line is accepted'); typed++;
        $('#go').click(); await wait(0); continue;
      }
      if (st.c.s === 'B' && typed === 1) {
        ok($('.mic'), 'the next line asks for the microphone again'); $('#typeHour').click(); await wait(0);
        ok($('.tin') && S.micOffUntil > Date.now(), '“type for an hour” switches the whole conversation to typing'); typed++;
      }
      await SOLVE.roleLine(st, false); if (st.c.s === 'B') await until(resolved, 'feedback'); $('#go').click(); await wait(0);
    }
    await finishSession(); ok(S.units.u01.gesprek, 'conversation can be finished without a microphone');
    S.micOffUntil = 0; S.units.u01 = {}; save();
  }

  await section('all lessons');
  let lastXp = S.xp;
  for (const u of COURSE) {
    go('course');
    const cell = $(`.cell[data-u=${u.id}]`);
    ok(!cell.classList.contains('locked') && cell.classList.contains('cur'), `lesson ${u.n}: open and marked as current`);
    const nx = COURSE.find(x => x.n === u.n + 1); if (nx) ok($(`.cell[data-u=${nx.id}]`).classList.contains('locked'), `lesson ${nx.n} still locked`);
    cell.click(); eq($('.unit-head .n').textContent, String(u.n), `lesson ${u.n}: page opens`);
    eq($$('.step').length, 4, `lesson ${u.n}: four parts`); eq($$('.wordlist .wl').length, u.words.length, `lesson ${u.n}: word list`);
    if (u.n === 4) await shot('05-unit');
    // A words — lesson 2 with mistakes, lesson 3 by keyboard
    $('.step[data-k=words]').click();
    let r = await playSession({ shots: true, wrongEvery: u.n === 2 ? 4 : 0, keys: u.n === 3 });
    ok(r.kinds.intro === u.words.length && r.kinds.match >= 3 && r.steps >= u.words.length * 2 + 4, `lesson ${u.n} words: every word introduced and practised`, r.kinds);
    let fin = await finishSession();
    if (u.n === 2) ok(r.wrong > 0 && !/100%/.test(fin), 'mistakes lower the first-time score and come back', { wrong: r.wrong, fin });
    else ok(/100%/.test(fin), `lesson ${u.n} words: 100% when everything is right`, fin);
    ok(S.units[u.id].words && u.words.every(w => S.cards[ck('w', w)]), `lesson ${u.n}: words done, cards made`);
    ok($('.step[data-k=words]').classList.contains('done'), `lesson ${u.n}: A shows ✓`);
    // B grammar
    $('.step[data-k=grammar]').click(); eq($('.h1').textContent, u.grammar.title, `lesson ${u.n}: grammar page`);
    ok($$('.gram .card p').length === u.grammar.body.length, `lesson ${u.n}: grammar text`);
    const cells = $$('.gtable td.say'); ok(!u.grammar.table || cells.length > 0, `lesson ${u.n}: grammar table has cells to hear`);
    ok(!$$('.gtable td').some(td => /[{}]/.test(td.textContent)), `lesson ${u.n}: no stray braces in the table`);
    if (cells.length) { const n0 = T.spoken.length; cells[0].click(); ok(T.spoken.length === n0 + 1 && T.spoken[n0].text === cells[0].dataset.say, `lesson ${u.n}: a table cell speaks`); }
    if (u.n === 4) await shot('06-grammar');
    $('#gotit').click(); ok(S.units[u.id].grammar, `lesson ${u.n}: grammar done`);
    // C sentences — lesson 5 with mistakes
    $('.step[data-k=zinnen]').click();
    r = await playSession({ shots: true, wrongEvery: u.n === 5 ? 3 : 0 });
    ok(r.kinds.tiles >= u.sentences.length && r.kinds.dictate >= 1 && r.kinds.listenPick >= 1 && r.kinds.speakIt >= 1, `lesson ${u.n} sentences: build, write, hear and say`, r.kinds);
    await finishSession();
    ok(S.units[u.id].zinnen && u.sentences.every(s => S.cards[ck('s', s)]), `lesson ${u.n}: sentences done, cards made`);
    // D conversation
    $('.step[data-k=gesprek]').click(); eq($$('.dlg .line').length, u.dialog.length, `lesson ${u.n}: conversation lines`);
    if (u.n === 1 || u.n === 35) {
      $('#playAll').click(); await until(() => $('.line.now'), 'conversation playback'); await until(() => $('.w.hl'), 'word highlight while speaking', 8000);
      ok(true, 'conversation plays with the spoken word highlighted'); if (u.n === 1) await shot('07-gesprek');
      $('#tgl').click(); ok($('#dlg').classList.contains('hide-en'), 'translation can be hidden'); $('#tgl').click();
    }
    $('#role').click();
    r = await playSession({ shots: true, wrongEvery: u.n === 6 ? 2 : 0 });
    eq(r.steps, u.dialog.length, `lesson ${u.n}: role-play goes through every line`);
    await finishSession();
    ok(S.units[u.id].gesprek && unitDone(u) && S.units[u.id].done === today(), `lesson ${u.n}: complete`);
    ok(S.xp > lastXp + 300, `lesson ${u.n}: XP earned`, S.xp - lastXp); lastXp = S.xp;
    if (u.n === 6) {
      await wait(700); const al = await T.call('alerts');
      ok(al.some(a => /Blok 1 af/.test(a)), 'finishing block 1 announces the switch to Dutch', al);
      ok(!uiEN() && $('nav a[data-go=home] span').textContent.trim() === 'Vandaag', 'the app now speaks Dutch'); eq(document.documentElement.lang, 'nl', 'page language follows');
      go('course'); await shot('08-course-blok1');
    }
  }
  eq(unitsDone(), COURSE.length, 'all lessons done'); go('course');
  ok($$('.cell[data-u]').every(c => /\bc-(red|white|yellow|blue|black)\b/.test(c.className)) && !$$('.cell.locked').length, 'the painting is complete');
  await shot('09-course-complete');
  await T.log('exercise counts: ' + JSON.stringify(T.counts));
  for (const k of Object.keys(EX)) ok(T.counts[k] > 0, `exercise type ${k} was played`);

  await section('saving');
  await wait(400); await T.log('state posted to the native side (' + JSON.stringify(S).length + ' bytes)');

  await section('review');
  go('home'); ok(/Niets te herhalen/.test(main.textContent), 'nothing is due on the day you learn it');
  go('review'); let r = await playSession({}); ok(r.steps === 15, 'extra practice gives 15 cards', r.steps); await finishSession();
  const keys = Object.keys(S.cards); keys.slice(0, 40).forEach(k => S.cards[k].due = today() - 1); save(); header();
  eq($('#duePill').textContent, '40', 'due count in the sidebar'); go('home'); ok(/40 kaarten/.test(main.textContent), 'home shows what is due');
  $('#goRev').click(); r = await playSession({ wrongEvery: 6 }); ok(r.steps >= 30, 'a review round takes up to 30 cards', r.steps); await finishSession();
  const graded = keys.slice(0, 40).filter(k => S.cards[k].seen === today());
  eq(graded.length, 30, '30 cards were graded'); ok(graded.some(k => S.cards[k].lapses === 1) && graded.some(k => S.cards[k].reps === 1 && S.cards[k].ivl === 1), 'right answers move out, misses come back tomorrow');
  eq(dueKeys().length, 10, 'the rest stays due');

  await section('sound lab');
  go('lab'); eq($$('.sg').length, SOUNDS.length, 'all sounds listed'); await shot('10-lab');
  for (const s of SOUNDS) { go('sound', s.id); ok($$('.wordlist .wl').length === s.words.length && $$('.pairs .pair').length === s.pairs.length, `sound ${s.id}: words and pairs`); ok($('#ear') && $('#spk'), `sound ${s.id}: ear test and say-after-me`); }
  go('sound', 'ui'); await shot('11-sound'); $('.pair button').click(); await settle(); eq(T.spoken[T.spoken.length - 1].text, SOUNDS.find(s => s.id === 'ui').pairs[0][0], 'a minimal pair speaks when clicked');
  $('#ear').click(); r = await playSession({}); eq(r.steps, 10, 'ear test: 10 rounds'); await finishSession(); ok(S.sounds.ui === today(), 'a passed ear test marks the sound');
  go('sound', 'g'); $('#ear').click(); await playSession({ wrongEvery: 2 }); await finishSession(); ok(!S.sounds.g, 'a failed ear test (under 80%) does not');
  go('sound', 'ui'); $('#spk').click(); r = await playSession({}); eq(r.kinds.speakIt, 5, 'say-after-me: five words'); await finishSession();
  go('lab'); ok($('.sg[data-id=ui]').classList.contains('done'), 'the lab shows which sounds are done');

  await section('stories');
  go('stories'); eq($$('.story-card').length, STORIES.length, 'all stories listed'); eq($$('.story-card.locked').length, 0, 'all unlocked after every lesson'); await shot('12-stories');
  for (const s of STORIES) { go('story', s.id); eq($$('.rline').length, s.lines.length, `story ${s.id}: lines`); const g = $$('.gw').filter(w => w.dataset.g).length, n = $$('.gw').length; ok(g / n > 0.75, `story ${s.id}: words carry their translation (names have none; tests/data.test.js checks every word)`, `${g}/${n}`); }
  go('story', 's01'); const gw = $$('.gw').find(w => w.dataset.g); gw.click(); ok($('.gloss') && $('.gloss').textContent === gw.dataset.g, 'tapping a word shows its translation'); await settle();
  eq(T.spoken[T.spoken.length - 1].text, gw.dataset.t, 'and speaks it'); await shot('13-story');
  $('#pa').click(); await until(() => $('.rline.now') && $('.w.hl'), 'story read-aloud highlight', 8000); $('#st').click(); ok(true, 'story reads aloud with highlight and stops');
  $('#tg').click(); ok(!$('#rd').classList.contains('hide-en'), 'translation toggles on');
  const xp0 = S.xp; $('#fin').click(); ok(S.stories.s01 === today() && S.xp === xp0 + 30, 'finishing a story gives 30 XP once'); go('story', 's01'); $('#fin').click(); eq(S.xp, xp0 + 30, 'reading it again gives no XP');
  // stories unlock by the number of lessons done: undo the last lesson and the last story locks again
  { const last = STORIES[STORIES.length - 1], lu = 'u' + String(last.after).padStart(2, '0'), keep = S.units[lu];
    S.units[lu] = {}; go('stories'); const c = $(`.story-card[data-id=${last.id}]`);
    ok(c.classList.contains('locked') && c.disabled, 'a story stays locked until its lesson is done'); S.units[lu] = keep; }

  await section('dictionary');
  go('words'); const total = COURSE.reduce((n, u) => n + u.words.length, 0); ok($('.h1').textContent.startsWith(String(total)), 'dictionary counts every word', $('.h1').textContent);
  setInput($('.search'), 'fiets'); ok($$('#wl .wl').length > 0 && $$('#wl .wl').every(w => /fiets|bi(ke|cycle)|cycl/i.test(w.textContent)), 'search by Dutch'); setInput($('.search'), 'cheese'); ok($$('#wl .wl').some(w => /kaas/.test(w.textContent)), 'search by English');
  setInput($('.search'), 'belgie'); ok($$('#wl .wl').some(w => /België/.test(w.textContent)), 'search ignores accents'); await shot('14-dictionary');

  await section('settings');
  go('settings'); await shot('15-settings-nl');
  ok(main.textContent.includes('gestart op ' + new Date().toLocaleDateString('nl-NL')), 'the “started on” date is the local date the profile was made', main.textContent.slice(-60));
  const sel = (id, v) => { const e = $(id); e.value = v; e.dispatchEvent(new Event(e.type === 'range' ? 'input' : 'change', { bubbles: true })); e.onchange && e.type === 'range' && e.onchange(); };
  const chk = (id, v) => { const e = $(id); e.checked = v; e.onchange({ target: e }); };
  sel('#ui', 'en'); ok(uiEN() && $('.h1').textContent === 'Settings', 'language: English'); await shot('16-settings-en');
  sel('#ui', 'nl'); ok(!uiEN() && $('.h1').textContent === 'Instellingen', 'language: Nederlands'); sel('#ui', 'auto');
  eq($$('#vA option').length, Speech.voices().length + 1, 'voice A lists every voice plus automatic');
  ok($('#engine').textContent.includes('Voxtral'), 'voice engine card names the neural voice', $('#engine').textContent);
  $('[data-say="Hallo! Zullen we Nederlands oefenen?"]').click(); await settle(); ok(/voxtral-nl_female/.test(T.spoken[T.spoken.length - 1].src), 'test A: best neural voice', T.spoken[T.spoken.length - 1].src);
  $('[data-say="Hoi! Ik ben de tweede stem."]').click(); await settle(); ok(/voxtral-nl_male/.test(T.spoken[T.spoken.length - 1].src), 'test B: second neural voice', T.spoken[T.spoken.length - 1].src);
  for (const v of Speech.voices()) {
    sel('#vA', v.id); eq(S.settings.voiceA, v.id, 'voice A stored'); Speech.speak('Hoe gaat het?'); await settle();
    const got = T.spoken[T.spoken.length - 1].src; ok(v.kind === 'cache' ? got === v.id : got === 'apple:' + v.name, `choosing ${v.id} really uses it`, got);
  }
  sel('#vA', ''); sel('#vB', cacheVoices[cacheVoices.length - 1]); Speech.speak('Hoe gaat het?', { voice: 'B' }); await settle(); eq(T.spoken[T.spoken.length - 1].src, cacheVoices[cacheVoices.length - 1], 'voice B choice is used'); sel('#vB', '');
  sel('#rate', '1.2'); eq(S.settings.rate, 1.2, 'speed stored'); eq($('#rateV').textContent, '1.2×', 'speed shown'); sel('#rate', '0.95');
  sel('#goal', '100'); eq(S.settings.goal, 100, 'daily goal stored'); ok(/\/ 100 XP/.test($('#goalText').textContent), 'sidebar goal follows'); sel('#goal', '60');
  chk('#mic', false); ok(!Speech.canListen(), 'speaking exercises can be switched off');
  go('unit', 'u01'); $('.step[data-k=zinnen]').click(); r = await playSession({}); ok(!r.kinds.speakIt, 'no speaking steps when switched off', r.kinds); await finishSession();
  go('sound', 'ui'); ok(!$('#spk'), 'say-after-me hidden when speaking is off');
  go('unit', 'u01'); $('.step[data-k=gesprek]').click(); $('#role').click(); await until(() => $('.session'), 'role'); $('#go').click(); await wait(0); ok($('.tin') && !$('.mic'), 'conversation is typed when speaking is off'); $('.x').click();
  go('settings'); chk('#mic', true); ok(Speech.canListen(), 'and on again');
  T.hear = { text: 'goedemorgen hoe gaat het' }; $('#micTest').click(); await until(() => /Verstaan|Understood/.test($('#micOut').textContent), 'mic test'); ok($('#micOut').textContent.includes('goedemorgen hoe gaat het'), 'microphone test reads back what was understood');
  T.hear = { err: 'speech-denied' }; $('#micTest').click(); await until(() => /Spraakherkenning staat uit|Speech recognition is off/.test($('#micOut').textContent), 'mic test error'); ok(true, 'microphone test explains a refused permission');
  chk('#auto', false); eq(S.settings.autoplay, false, 'auto-read stored'); chk('#auto', true);
  chk('#sfx', false); eq(S.settings.sfx, false, 'sound effects stored'); chk('#sfx', true);
  sel('#theme', 'light'); eq(document.documentElement.dataset.theme, 'light', 'light theme'); await shot('17-light'); sel('#theme', 'dark'); eq(document.documentElement.dataset.theme, 'dark', 'dark theme'); sel('#theme', 'auto'); ok(!document.documentElement.hasAttribute('data-theme'), 'theme auto');
  S.units.u20 = {}; go('course'); ok($('.cell[data-u=u21]').classList.contains('locked'), 'lesson after an unfinished one is locked'); go('settings'); chk('#ul', true); go('course'); eq($$('.cell.locked').length, 0, '“unlock all lessons” opens everything');
  go('settings'); chk('#ul', false); S.units.u20 = { words: true, grammar: true, zinnen: true, gesprek: true, done: today() };

  await section('export, import, erase');
  const snap = JSON.stringify(S, null, 1), xpAll = S.xp, cardsAll = Object.keys(S.cards).length;
  go('settings'); let exported = null; const exOrig = TVN.exported; TVN.exported = (okk, path) => { exported = { okk, path }; exOrig(okk, path); };
  $('#exp').click(); await until(() => exported, 'export'); ok(exported.okk && /tongval-\d{4}-\d\d-\d\d\.json$/.test(exported.path), 'export writes tongval-<date>.json', exported);
  ok($('#toast').classList.contains('on') && $('#toast').textContent.includes(exported.path), 'export says where the file went');
  $('#rst').click(); await wait(0); ok(S.xp === 0 && !Object.keys(S.cards).length && unitsDone() === 0 && route.v === 'home', 'erase everything empties the profile'); eq(S.settings.goal, 60, 'settings survive an erase');
  ok((await T.call('alerts')).some(a => /wissen|Erase/.test(a)), 'erase asks first');
  go('settings'); const give = (txt) => { const dt = new DataTransfer(); dt.items.add(new File([txt], 'x.json', { type: 'application/json' })); const i = $('#imp'); i.files = dt.files; i.dispatchEvent(new Event('change')); };
  give('{"nonsense":1}'); await until(() => /ken ik niet|recognise/.test($('#toast').textContent), 'bad import message'); eq(S.xp, 0, 'a wrong file is refused');
  give('not json at all'); await wait(60); eq(S.xp, 0, 'a broken file is refused');
  give(snap); await until(() => S.xp === xpAll, 'import'); ok(Object.keys(S.cards).length === cardsAll && unitsDone() === COURSE.length && route.v === 'home', 'import brings everything back');

  await section('which voice spoke');
  // a clip really plays: right voice, right length, audible, word events
  for (const [txt, o, want] of [['Goedemorgen, hoe gaat het met u?', {}, 'cache:voxtral-nl_female'], ['Goed, dank je wel. En met jou?', { voice: 'B' }, 'cache:voxtral-nl_male'], ['Het gaat goed.', { slow: true }, 'cache:voxtral-nl_female']]) {
    const info = await T.call('clip', { text: txt }); let words = 0; const t0 = performance.now();
    await Speech.speak(txt, Object.assign({ onWord: () => words++ }, o)); const el = (performance.now() - t0) / 1000; await wait(50);
    const e = T.spoken[T.spoken.length - 1], dur = info[want.slice(6)] / (S.settings.rate * (o.slow ? 0.62 : 1));
    eq(e.src, want, `“${txt}” is spoken by ${want}`);
    ok(Math.abs(el - dur) < 0.6, `clip plays for its real length (${dur.toFixed(2)} s${o.slow ? ', slowed' : ''})`, el.toFixed(2));
    ok(e.rms > 0.02, 'clip is audible (signal level at the player)', e.rms); ok(words >= txt.split(' ').length - 1, 'word-by-word events arrive', words);
  }
  Speech.speak('Dit zinnetje staat nergens in de cursus, echt niet.'); await settle(); ok(T.spoken[T.spoken.length - 1].src.startsWith('apple:'), 'text outside the cache falls back to the Apple voice', T.spoken[T.spoken.length - 1].src); Speech.stop();
  await settle();
  const want = e => e.voice === 'B' ? 'cache:voxtral-nl_male' : 'cache:voxtral-nl_female';
  const stray = T.spoken.filter(e => !e.choice && !/staat nergens/.test(e.text) && e.src !== want(e));
  ok(!stray.length, 'in automatic mode every string of the walk-through was spoken from the Voxtral cache (A nl_female, B nl_male)', [...new Set(stray.map(e => `${e.voice} “${e.text}” → ${e.src}`))].slice(0, 40));
  await T.log(`spoken: ${T.spoken.length} calls, ${new Set(T.spoken.map(e => e.text)).size} different strings, ${stray.length} not from the Voxtral cache`);
} catch (e) { await stopped(e); }
finally {
  await T.log(`course scenario: ${T.passes} passed, ${T.fails} failed`);
  await wait(400); T.call('done', { code: T.fails ? 1 : 0 });
}
})();
