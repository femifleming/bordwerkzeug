import test from 'node:test'; import assert from 'node:assert/strict'; import { readFileSync } from 'node:fs';
// the simulation alone, without the page around it
const src = readFileSync(new URL('../web/js/pics-sand.js', import.meta.url), 'utf8').replace(/^import.*$/gm, '').split('\n/** the cover as grains')[0];
const { sandbox } = await import('data:text/javascript,' + encodeURIComponent(src));
const W = 160, H = 90, filled = (c) => c.reduce((k, x) => k + (x > 0), 0);
test('sand: heavy sinks, nothing is lost or made', () => {
  const b = sandbox(W, H); b.drop((u, w) => (w < .5 ? 0xf02080f0 : 0x20f08020) >>> 0); for (let i = 0; i < H; i++) b.step(0, 0, 0, false);
  const n = filled(b.c), mean = () => { let s = 0, k = 0; b.c.forEach((x, i) => { if (x >>> 24 > 128) { s += i / W | 0; k++; } }); return s / k; }, before = mean(); assert.ok(b.landed && n > 3000);
  let made = 0; for (let i = 0; i < 600; i++) b.step(0, 1, 0, false); assert.ok(mean() > before + 8, `${before} ${mean()}`); assert.equal(filled(b.c) + b.flying, n);
});
test('sand: loud moments tear sheets off, and it stays fast', () => {
  const b = sandbox(W, H); b.drop((u, w) => ((40 + 200 * u) << 24 | 0x8080f0) >>> 0); const t = performance.now(); let top = 0;
  for (let i = 0; i < 1500; i++) { b.step(.6, .5, i % 60 < 5 ? .9 : 0, i % 60 === 0); top = Math.max(top, b.flying); }
  assert.ok(top > 150 && top <= 16000, 'flying ' + top); assert.ok((performance.now() - t) / 1500 < 6);
});
test('sand: water finds its level, a plant hangs and drinks', () => {
  const b = sandbox(W, H); b.drop((u, w) => (w > .5 ? 0x60ff3010 : 0) >>> 0); for (let i = 0; i < 2500; i++) b.step(.3, 0, 0, false);
  const high = []; for (let x = 10; x < W - 10; x++) { let y = 0; while (y < H && !b.c[y * W + x]) y++; high.push(y); } assert.ok(Math.max(...high) - Math.min(...high) < 12, 'level ' + Math.min(...high) + ' ' + Math.max(...high));
  const p = sandbox(W, H); p.drop((u, w) => (w > .5 ? 0x60ff3010 : 0x6010d020) >>> 0); const green = () => p.c.reduce((k, x) => k + ((x & 0xffffff) === 0x10d020), 0); for (let i = 0; i < H; i++) p.step(0, 0, 0, false); const g = green(); for (let i = 0; i < 1500; i++) p.step(.3, .5, 0, false); assert.ok(green() > g + 20, g + ' ' + green());
});

test('gravity turns keep every grain where it is', () => {
  const b = sandbox(7, 4); b.open(); for (let i = 0; i < 28; i += 3) b.c[i] = 0x80000000 + i;
  const was = Array.from(b.c); b.tilt(1); assert.equal(b.W, 4); assert.equal(b.H, 7); assert.equal(b.c[0 * 4 + 3], was[0]);
  b.tilt(3); assert.deepEqual(Array.from(b.c), was); b.tilt(2); b.tilt(-2); assert.deepEqual(Array.from(b.c), was);
});
