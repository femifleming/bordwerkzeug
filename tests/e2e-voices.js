// Scenario 3 — the voice fallback chain on real files (TV_CASE):
//   chain   one Voxtral clip + the whole Piper voice   → Voxtral, else Piper, else the system voice
//   none    an empty voice cache                        → system voice for everything; the course still runs
//   broken  a Voxtral "clip" that is not audio + Piper  → skipped without a crash, Piper speaks
//   migrate / migrate-nocache   a profile from app 1.0 with Apple voices picked (see migrateVoices in app.js)
(async () => {
try {
  const kase = window.TV_CASE;
  await until(() => Speech.voices().length, 'the voice list');
  const vs = Speech.voices(), last = () => T.spoken[T.spoken.length - 1];
  const spoke = async (t, o) => { Speech.speak(t, o); await settle(); return last().src; };
  await section('voices: ' + kase + ' — ' + vs.map(v => v.id + (v.count ? `(${v.count})` : '')).join(', '));
  const apple = vs.filter(v => v.kind === 'apple');
  ok(apple.length > 0, 'a Dutch system voice is installed');
  if (kase === 'chain') {
    eq(vs.filter(v => v.kind === 'cache').map(v => v.id), ['cache:voxtral-nl_female', 'cache:piper-nl_NL-pim-medium'], 'cache voices, best engine first');
    eq(await spoke('hallo'), 'cache:voxtral-nl_female', 'a string Voxtral has → Voxtral');
    eq(await spoke('Hoe gaat het?'), 'cache:piper-nl_NL-pim-medium', 'a string only Piper has → Piper');
    eq(await spoke('Dit staat in geen enkele cache.'), 'apple:' + apple[0].name, 'a string nobody has → the best system voice');
    eq(await spoke('hallo', { voice: 'B' }), 'cache:voxtral-nl_female+pitch', 'speaker B without a second Voxtral voice → same voice, pitched');
    eq(await spoke('Hoe gaat het?', { voice: 'B' }), 'cache:piper-nl_NL-pim-medium+pitch', 'speaker B, Piper-only string → Piper, pitched');
    go('settings'); ok(/Voxtral/.test($('#engine').textContent) && /1 clips/.test($('#engine').textContent), 'settings name the engine and its clip count', $('#engine').textContent);
    await shot('30-settings-chain');
  } else if (kase === 'none') {
    eq(vs.filter(v => v.kind === 'cache').length, 0, 'no cache voices');
    eq(await spoke('hallo'), 'apple:' + apple[0].name, 'everything is spoken by the best system voice');
    if (apple.length > 1) eq(await spoke('hallo', { voice: 'B' }), 'apple:' + apple[1].name, 'speaker B gets the second system voice');
    go('settings'); ok(/Apple/.test($('#engine').textContent) && /render-voice/.test($('#engine').textContent), 'settings say it is the Apple voice and how to get the neural one', $('#engine').textContent);
    await shot('31-settings-none');
    go('home'); const hasGood = apple.some(v => v.q >= 2);
    eq(!!$('#vnotice'), !hasGood, hasGood ? 'no “old voice” notice when an enhanced system voice is installed' : 'the “old compact voice” notice is shown');
    go('unit', 'u01'); $('.step[data-k=words]').click(); const r = await playSession({}); ok(r.steps > 30, 'a lesson runs start to finish on the system voice', r.steps); await finishSession(); ok(S.units.u01.words, 'and is saved');
    ok(T.spoken.every(e => e.src && e.src.startsWith('apple:')), 'every string went to the system voice');
  } else if (kase === 'broken') {
    eq(await spoke('hallo'), 'cache:piper-nl_NL-pim-medium', 'an unreadable clip is skipped and the next voice speaks');
    let ended = false; Speech.speak('hallo').then(() => ended = true); await until(() => ended, 'the clip to end', 5000); ok(true, 'playback still ends normally');
  } else if (kase === 'migrate') {
    // a profile from app 1.0 with Apple voices picked, on the real cache: you keep hearing the neural voice, and Settings says so once
    const A = 'com.apple.voice.compact.nl-NL.Xander', B = 'com.apple.voice.compact.nl-BE.Ellen', nameA = vs.find(v => v.id === A).name;
    await until(() => S.v === 2, 'the profile to be migrated');
    eq([S.settings.voiceA, S.settings.voiceB], ['', ''], 'old Apple picks are set back to automatic'); eq(S.voiceWas, { voiceA: A, voiceB: B }, 'and remembered');
    eq(await spoke('hallo'), 'cache:voxtral-nl_female', 'the course is still spoken by the neural voice');
    go('settings'); ok($('#vwas') && $('#vwas').textContent.includes(nameA), 'Settings explains the change once', $('#engine').textContent); await shot('32-settings-migrated');
    $('#vwasUse').click(); eq([S.settings.voiceA, S.settings.voiceB], [A, B], '“use them after all” restores the picks'); ok(!S.voiceWas && !$('#vwas'), 'the note is gone');
    eq(await spoke('hallo'), 'apple:' + nameA, 'and now the picked Apple voice really speaks'); ok(/picked this voice yourself/.test($('#engine').textContent), 'the engine card says why it is the Apple voice');
  } else if (kase === 'migrate-nocache') {
    await until(() => S.v === 2, 'the profile to be migrated');
    eq(S.settings.voiceA, 'com.apple.voice.compact.nl-NL.Xander', 'without a neural cache an Apple pick was already in effect and stays'); ok(!S.voiceWas, 'no note');
  }
} catch (e) { await stopped(e); }
finally { await T.log(`voices scenario ${window.TV_CASE}: ${T.passes} passed, ${T.fails} failed`); await wait(300); T.call('done', { code: T.fails ? 1 : 0 }); }
})();
