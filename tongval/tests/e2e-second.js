// Scenario 2 — relaunch on the profile the course run left behind (TV_CASE 1), and once more (TV_CASE 2):
// progress survives a restart, Spreekbuis plays turn into ♪ counts and capped listening XP exactly once,
// and a change made a moment before quitting is still written (the quit path flushes the page's state).
(async () => {
try {
  const phase = window.TV_CASE;
  await section('relaunch ' + phase + ': progress is back');
  eq(unitsDone(), COURSE.length, 'all lessons still done'); ok(l0Done(), 'Lesson 0 still done');
  ok(Object.keys(S.cards).length > 900, 'cards restored', Object.keys(S.cards).length);
  ok(S.stories.s01 && S.sounds.ui, 'stories and sounds restored'); ok(!uiEN(), 'the app is in Dutch (block 1 is done)');
  ok(new RegExp(`${COURSE.length} van ${COURSE.length} lessen af`).test(main.textContent), 'home shows all lessons done');
  go('course'); ok($$('.cell[data-u]').every(c => /\bc-/.test(c.className)), 'painting still complete'); if (phase === '1') await shot('20-relaunch-course');

  await section('Spreekbuis plays');
  eq((S.heard || {})['w:hallo|hello'], 400, 'play counts are read'); eq(S.listen.xp, 30, 'listening XP is capped at 30 a day');
  if (phase === '1') { await until(() => /\+30 XP/.test($('#toast').textContent), 'listening XP toast', 3000); ok(true, 'a toast announces the listening XP'); eq(S.listen.carry, 468 % 5, 'left-over plays are carried'); }
  go('unit', 'u01'); const badge = $$('.wordlist .wl').find(w => /^hallo/.test(w.querySelector('.nl').textContent)).querySelector('.heard');
  ok(badge && badge.textContent.trim() === '♪ 400', 'lesson word list shows ♪ 400', badge && badge.textContent); if (phase === '1') await shot('21-heard-badge');
  go('words'); ok($$('#wl .heard').length === 3, 'dictionary shows the three played words', $$('#wl .heard').length);

  await section('quit right after a change');
  await wait(600);            // let earlier saves land, so the next one is the only thing in flight
  addXP(1);                   // saved 250 ms from now — the quit comes first
  await T.log(`second scenario ${phase}: ${T.passes} passed, ${T.fails} failed; xp at quit ${S.xp}`);
  await T.log('exit ' + (T.fails ? 1 : 0));
  T.call('quit');
} catch (e) { await stopped(e); await T.call('done', { code: 1 }); }
})();
