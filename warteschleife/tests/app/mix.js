// every kind of transition once, for real: it starts, the new song takes over, nothing falls silent, the player is joined again. PART and OF split the kinds over runs side by side
const M = await import('/js/mix.js'), K = (await import('/js/mixcore.js')).KINDS, o = M.set(), part = +'PART' || 0, of = +'OF' || 1;
Object.assign(D.set, { shuffle: 'off', repeat: 'off' });   // the two songs must play in the order given
Object.assign(o, { on: true, bars: 2, secs: 4, range: 8, phrase: 4, glide: 1, where: 'always', albums: true, skip: true, not: [], edits: {} });
const l = S.songs.filter((x) => x.bpm > 122 && x.bpm < 127 && x.ms > 180000 && x.ms < 420000 && /mp3|m4a|aif|wav/i.test(x.path) && ['techno', 'house'].includes(x.fam)), some = (i) => l[(i * 37 + 11) % l.length];
await go('mix'); out.songs = l.length;
const kinds = Object.keys(K).filter((_, i) => i % of === part);
for (const [i, kind] of kinds.entries()) await step(kind, async () => {
  o.kind = kind; M.changed(); const a = some(part * 9 + i * 2), b = some(part * 9 + i * 2 + 1); A.playList([a.id, b.id], 't'); let r = null;
  for (let k = 0; k < 100 && !((r = M.now())?.a?.id === a.id && (r.plan || r.state === 'none')); k++) await w(100); if (r?.a?.id !== a.id || !r.plan) throw new Error('no plan: ' + (r?.why || r?.state || 'none') + ' ' + a.t + ' > ' + b.t);
  const why = await M.tryNow(); if (why) throw new Error(why); r = M.now(); let quiet = 0, most = 0, ran = 0, top = -60, shown = '', t = Date.now();
  while (Date.now() - t < 45000 && M.now()) { const x = M.progress(), v = snd.listen(); if (x > 0) { ran = Math.max(ran, x); if (x < 1) shown = $('.snd .hint')?.textContent || ''; } if (ran && ran < 1) { quiet = Math.max(v.l, v.r) < -50 ? quiet + 40 : 0; most = Math.max(most, quiet); top = Math.max(top, v.pl, v.pr); } await w(40); }
  const at = A.song()?.id === b.id, el = snd.cur?.(), res = { ran, silentMs: most, peak: +top.toFixed(1), kind: r.plan.kind, matched: r.plan.matched, score: +(r.score || 0).toFixed(2), joins: r.joins, off: r.offs, secs: Math.round((Date.now() - t) / 1000), playing: S.playing };
  if (!at || ran < 1 || M.now()) throw new Error(JSON.stringify({ ...res, song: A.song()?.t, want: b.t, state: M.now()?.state, why: M.now()?.why })); return JSON.stringify(res);
});
