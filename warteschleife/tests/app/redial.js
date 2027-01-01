// the plain player: a station that hangs up every 3 s and does not answer calls 4 and 5 has to come back by itself.
// /proxy refuses the local address, so the main player gives up at once; the plain one is handed a sound made here
await step('redial', async () => {
  const n = 44100 * 3, v = new DataView(new ArrayBuffer(44 + n * 2)), str = (i, s) => [...s].forEach((c, k) => v.setUint8(i + k, c.charCodeAt(0)));
  str(0, 'RIFF'); v.setUint32(4, 36 + n * 2, true); str(8, 'WAVEfmt '); v.setUint32(16, 16, true); v.setUint16(20, 1, true); v.setUint16(22, 1, true); v.setUint32(24, 44100, true); v.setUint32(28, 88200, true); v.setUint16(32, 2, true); v.setUint16(34, 16, true); str(36, 'data'); v.setUint32(40, n * 2, true);
  for (let i = 0; i < n; i++) v.setInt16(44 + i * 2, 3000 * Math.sin(i / 20), true);
  const good = URL.createObjectURL(new Blob([v.buffer], { type: 'audio/wav' })), d = Object.getOwnPropertyDescriptor(HTMLMediaElement.prototype, 'src'); let calls = 0, dead = false;
  Object.defineProperty(HTMLMediaElement.prototype, 'src', { ...d, set(u) { if (String(u).includes('8899')) { calls++; u = dead || calls === 4 || calls === 5 ? 'blob:none' : good; } d.set.call(this, u); } });
  const m = await import('/js/pg-world.js'), s = { id: '', name: 'test', url: 'http://127.0.0.1:8899/live', tags: '', country: '' }, seen = [];
  const look = () => { const t = /does not play/.test(document.body.innerText); if (seen.at(-1) !== t) seen.push(t); };
  go('radio'); await w(500); await m.play(s); for (let i = 0; i < 100; i++) { await w(250); }
  const drops = calls; dead = true; await m.play(s); for (let i = 0; i < 8; i++) { await w(250); look(); }
  return { cameBack: drops >= 6, neverHeard: { calls: calls - drops, givesUp: seen.at(-1) } };
});
