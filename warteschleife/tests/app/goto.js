// right click on the cover in the bar and on the now page: album, artist, label and country each open the library with only those songs
const C = await import('/js/core.js'), s = S.songs.find((x) => x.al && x.a && x.label && x.ms > 120000 && S.songs.filter((y) => y.al === x.al).length > 4); for (const x of S.songs) if (x.a === s.a) x.land = 'Norway';
A.playList([s.id], 't'); await w(1500);
const right = (n) => { const r = $(n).getBoundingClientRect(); $(n).dispatchEvent(new MouseEvent('contextmenu', { bubbles: true, cancelable: true, clientX: r.x + r.width / 2, clientY: r.y + r.height / 2 })); return $$('#menu.on .row').map((x) => x.innerText.replace(/\s+/g, ' ').trim()); };
const ok = { album: (x) => x.al === s.al, artist: (x) => [x.a, x.aa].includes(s.a) || s.a.startsWith(x.a), label: (x) => x.label.toLowerCase() === s.label.toLowerCase(), country: (x) => x.land === 'Norway' };
for (const [where, page] of [['#d-art', 'library'], ['#slabs .cover', 'playing']]) for (const k of Object.keys(ok)) await step(where + ' ' + k, async () => {
  await go(page); await w(250); const m = right(where); if (!m.some((x) => x.startsWith('go to ' + k))) throw new Error('no entry: ' + m); if (k === 'album') await pic('g' + page);
  $$('#menu.on .row').find((x) => x.innerText.trim().startsWith('go to ' + k)).click(); await w(500);
  const l = C.select(S.songs, S.filter.library); if (S.page !== 'library' || !l.includes(s) || !l.every(ok[k])) throw new Error('wrong songs ' + S.page + ' ' + l.length); return $('#pg-library .name').textContent + ' | ' + l.length;
});
await pic('gend'); right('#d-art'); $$('#menu.on .row').at(-1).click(); out.more = $$('#menu.on .row').length;
