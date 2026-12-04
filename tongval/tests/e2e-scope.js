// Scenario 4 — the things that move: the sidebar oscilloscope (idle line, yellow while speaking, orange and
// level-driven while listening) and the daily-goal bar.
(async () => {
try {
  await section('oscilloscope + goal bar');
  const cv = $('#scope'), cx = cv.getContext('2d');
  const lit = () => { const d = cx.getImageData(0, 0, cv.width, cv.height).data; let n = 0; for (let i = 0; i < d.length; i += 4) if (d[i] + d[i + 1] + d[i + 2] > 90) n++; return n; };
  const colour = () => { const d = cx.getImageData(0, 0, cv.width, cv.height).data; let r = 0, g = 0, b = 0, n = 0; for (let i = 0; i < d.length; i += 4) if (d[i] + d[i + 1] + d[i + 2] > 250) { r += d[i]; g += d[i + 1]; b += d[i + 2]; n++; } return n ? [r / n | 0, g / n | 0, b / n | 0] : null; };
  let frames = 0; const tick = () => { frames++; requestAnimationFrame(tick); }; requestAnimationFrame(tick);
  await wait(700); ok(frames > 10, 'the page animates', frames); ok(lit() > 50, 'idle: a line is drawn', lit());
  eq($('#scopeLabel').textContent, 'quiet', 'idle label');
  const p = Speech.speak('Goedemorgen, hoe gaat het met u?'); await wait(450);
  eq($('#scopeLabel').textContent, 'speaking', 'label while speaking'); const c = colour(); ok(c && c[0] > 180 && c[1] > 140 && c[2] < 120, 'speaking: the trace turns yellow', c); await shot('40-scope-speaking');
  await p; await wait(100); eq($('#scopeLabel').textContent, 'quiet', 'back to quiet when the clip ends');
  T.hear = { hold: true }; const l = Speech.listen({}); await until(() => T.listens, 'listen'); TVN.level(0.5); await wait(400);
  eq($('#scopeLabel').textContent, 'listening', 'label while listening'); const c2 = colour(); ok(c2 && c2[0] > 200 && c2[1] < 170 && c2[2] < 90, 'listening: the trace turns orange and follows the level', c2);
  TVN.heard(T.lastListen, 'hallo', true); await l;
  addXP(30); await wait(600); const w = $('#goalFill').getBoundingClientRect().width / $('.goalbar').getBoundingClientRect().width; ok(w > 0.4 && w < 0.6, 'goal bar is half full at 30 of 60 XP', w);
  await shot('41-goal');
} catch (e) { await stopped(e); }
finally { await T.log(`scope scenario: ${T.passes} passed, ${T.fails} failed`); await wait(300); T.call('done', { code: T.fails ? 1 : 0 }); }
})();
