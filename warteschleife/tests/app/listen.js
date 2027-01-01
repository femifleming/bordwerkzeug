// "listen to the songs" in setup listens, shows how far it is and stops; that nothing shows through the opening screen is checked in head.js
out.opened=Math.round(performance.now()); await w(400); if($('#opening')) errs.push('the opening screen stays');
await step('listen', async () => {
  await go('setup'); await w(400); const b = (t) => $$('#pg-setup .row').find((x) => x.querySelector('.l')?.textContent === t), had = Object.keys(S.heard).length;
  if (S.songs.length - had < 200) return 'nearly all songs are known'; b('listen to the songs').click(); await w(8000); const n = Object.keys(S.heard).length - had, j = S.job.listen;
  if (n < 5 || !j?.done) throw new Error('heard ' + n); b('stop listen to the songs').click(); await w(1500); const at = Object.keys(S.heard).length; await w(1500);
  if (S.job.listen || Object.keys(S.heard).length !== at) throw new Error('it does not stop'); return { heard: n, withTempo: Object.values(S.heard).filter((v) => v.b > 0).length, bpm: S.songs.filter((s) => s.bpm).length };
});
