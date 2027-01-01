// the speed: the song runs on faster and slower, the next song keeps it, no transition starts meanwhile, 100 % is the old state
await step('speed', async () => {
  const { tempo, player, place, cur, other, mixer } = await import('./js/sound.js'), [a, b] = S.songs.filter((s) => s.ms > 120000 && /\.mp3$/i.test(s.path)), r = {};
  const runs = async () => { await w(900); const t = performance.now(), p = place(); await w(1500); return +((place() - p) / ((performance.now() - t) / 1000)).toFixed(2); };
  await player.play({ song: a, t: 30 }); await w(800); r.usual = await runs(); tempo.set(1.25); r.fast = await runs(); r.pitch = cur().el.preservesPitch; tempo.set(0.8, false); r.slow = await runs(); r.turntable = !cur().el.preservesPitch;
  player.next({ song: b }); await w(1500); const arm = mixer.arm; let asked = 0; mixer.arm = () => { asked++; return false; }; await w(800); r.asked = asked;
  await player.seek({ t: a.ms / 1000 - 2 }); await w(4500); r.next = cur().id === b.id; r.kept = await runs(); tempo.set(1, true); await w(600); r.askedAgain = asked; mixer.arm = arm;
  go('playing'); await w(1500); const i = document.querySelector('#pg-playing input[type=range]'); i.value = 110; i.dispatchEvent(new Event('input')); r.dragging = cur().el.playbackRate; i.dispatchEvent(new Event('change')); r.slider = cur().el.playbackRate; await w(200); await pic('speed'); tempo.set(1); player.pause(); return r;
});
