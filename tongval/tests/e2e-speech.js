// Scenario 5 (tests/run.sh speech) — Apple's Dutch recogniser on the app's own clips, scored with the same code as
// the speaking exercises. Only possible once Tongval has the Speech Recognition permission; without it this reports
// the state and stops (it never asks for permission itself).
(async () => {
try {
  const st = await T.call('speech');
  await T.log('speech state: ' + JSON.stringify(st) + '  (speech/mic: 0 not asked yet, 3 allowed; anything else refused)');
  if (st.speech !== 3) { await T.log('SKIPPED: Speech Recognition is not allowed for Tongval yet. Open Tongval → Instellingen → Spreekoefeningen → test, allow both prompts, then run this again.'); return; }
  const picks = COURSE.slice(0, 12).map(u => u.sentences[1]);
  let good = 0;
  for (const s of picks) {
    const r = await T.call('recognize', { text: s.nl });
    if (r.error) { ok(false, 'recognise “' + s.nl + '”', r.error); continue; }
    const m = lcsMatch(toks(s.nl), toks(r.text)), sc = m.filter(Boolean).length / m.length;
    await T.log(`  ${Math.round(sc * 100)}%  “${s.nl}” → “${r.text}”`); if (sc >= 0.7) good++;
  }
  ok(good >= picks.length * 0.8, 'the recogniser understands the course voice well enough to pass the speaking exercises', `${good}/${picks.length}`);
} catch (e) { await stopped(e); }
finally { await T.log(`speech scenario: ${T.passes} passed, ${T.fails} failed`); await wait(300); T.call('done', { code: T.fails ? 1 : 0 }); }
})();
