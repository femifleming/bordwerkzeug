// Scenario 6 (tests/run.sh profile) — open a COPY of your real profile with this build and report what you would
// see: nothing is written back to ~/Library/Application Support/Tongval. Use it before installing a new build.
(async () => {
try {
  await until(() => Speech.voices().length, 'the voice list');
  await section('your profile, opened with this build');
  const cur = currentUnit(), p = S.units[cur.id] || {};
  await T.log(`lessons done ${unitsDone()}/${COURSE.length} · lesson 0 parts ${Object.keys(S.l0 || {}).length}/3 · XP ${S.xp} · streak ${streakNow()} · cards ${Object.keys(S.cards).length} (due ${dueKeys().length}) · stories read ${Object.keys(S.stories).length} · sounds passed ${Object.keys(S.sounds).length}`);
  await T.log(`next: lesson ${cur.n} “${cur.title}” (${['words', 'grammar', 'zinnen', 'gesprek'].filter(k => p[k]).join(', ') || 'not started'}) · interface ${uiEN() ? 'English' : 'Nederlands'} (${S.settings.ui}) · listening XP today ${(S.listen || {}).xp || 0}`);
  ok(Object.keys(S.cards).every(k => INDEX[k]), 'every saved card still belongs to a word or sentence of the course', Object.keys(S.cards).filter(k => !INDEX[k]).slice(0, 5));
  ok(Object.keys(S.units).every(id => COURSE.some(u => u.id === id)), 'every saved lesson exists');
  ok($('.card.next') && $('#goUnit'), 'home shows the next lesson'); await shot('50-your-home');
  go('course'); eq($$('.cell[data-u]').length, COURSE.length, 'course map draws'); await shot('51-your-course');
  go('unit', cur.id); eq($$('.step').length, 4, 'your current lesson opens'); await shot('52-your-lesson');
  go('review'); ok($('.session') || /herhalen|review/i.test(main.textContent), 'review opens'); if ($('.session')) { await shot('53-your-review'); $('.x').click(); }
  go('words'); ok($$('#wl .wl').length > 0, 'dictionary lists your words');
  go('settings'); ok($('#engine').textContent.includes('Voxtral'), 'the neural voice is the active engine', $('#engine').textContent.slice(0, 80));
  Speech.speak(cur.words[0].nl); await settle(); await T.log(`voice A setting: ${S.settings.voiceA || 'automatic'} → “${cur.words[0].nl}” spoken by ${T.spoken[T.spoken.length - 1].src}`);
  if (!S.settings.voiceA) eq(T.spoken[T.spoken.length - 1].src, 'cache:voxtral-nl_female', 'a word of your lesson is spoken by the Voxtral voice'); Speech.stop();
} catch (e) { await stopped(e); }
finally { await T.log(`profile scenario: ${T.passes} passed, ${T.fails} failed`); await wait(300); T.call('done', { code: T.fails ? 1 : 0 }); }
})();
