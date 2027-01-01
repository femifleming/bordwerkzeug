// the shortwave page on a real receiver: it connects by itself, draws the waterfall, follows a drag and a zoom smoothly, keeps floor under ceiling
const M = await import('/js/pg-shortwave.js');
await step('pick', async () => {
  const all = [{ url: 'a', free: 1, lat: 0, lon: 0, snr: 1 }, { url: 'b', free: 0, lat: 0, lon: 0 }, { url: 'c', free: 2, lat: 50, lon: 5, snr: 9 }, { url: 'https://x/proxy', free: 3, lat: 52, lon: 5 }];
  return { near: M.nearest(all, { lat: 52, lon: 5 }, 7000, new Set())?.url, skip: M.nearest(all, { lat: 52, lon: 5 }, 7000, new Set(['c']))?.url, none: M.nearest(all, null, 7000, new Set(['a', 'c'])) ?? null };
});
await step('connect', async () => { go('shortwave'); await w(800); const hit = [...document.querySelectorAll('#pg-shortwave *')].find((b) => b.matches('.row.act') && b.textContent.trim() === 'listen'); hit?.click(); out.clicked = !!hit; for (let i = 0; i < 90 && !M.meter().waves; i++) await w(500); await w(3000); pic('sw1'); const b = document.querySelector('.link'); return { ...M.meter(), box: b && !b.hidden ? b.innerText.slice(0, 120) : '' }; });
await step('levels', async () => { const m = D.set.shortwave; m.floor = -150; m.ceil = -20; const a = M.range(); m.ceil = -140; m.floor = Math.min(m.floor, m.ceil - 10); const b = M.range(); m.floor = m.ceil = null; return { a, b, auto: M.range().map(Math.round) }; });
await step('drag', async () => {
  const c = document.querySelector('.views .fall'), r = c.getBoundingClientRect(), y = r.top + r.height / 2, k0 = D.set.shortwave.khz, ev = (t, x) => c.dispatchEvent(new PointerEvent(t, { clientX: x, clientY: y, button: 0, pointerId: 1, bubbles: true }));
  ev('pointerdown', r.left + 300); const seen = []; for (let i = 1; i <= 20; i++) { ev('pointermove', r.left + 300 - i * 10); await w(16); seen.push(D.set.shortwave.khz); } ev('pointerup', r.left + 100); await w(600); pic('sw2');
  const steps = new Set(seen.map((x) => x.toFixed(3))).size; return { from: k0, to: D.set.shortwave.khz, distinct: steps };
});
await step('zoom', async () => { const c = document.querySelector('.views .fall'); const z0 = D.set.shortwave.zoom; for (let i = 0; i < 12; i++) { c.dispatchEvent(new WheelEvent('wheel', { deltaY: -40, bubbles: true, cancelable: true })); await w(30); } await w(1500); pic('sw3'); return { z0, z: D.set.shortwave.zoom, ...M.meter() }; });
