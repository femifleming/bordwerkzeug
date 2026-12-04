// node tests/paper.test.mjs: the paper track's PostScript helpers (no DOM)
import assert from 'node:assert';
import { wrapForPage, parseOutput, lineAt, stdoutError, pageLooker, friendly, bytebeat, prefix, SUFFIX } from '../web/tracks/paper/ps.js';
import { parseWav } from '../web/tracks/stack/wav.js';

let n = 0;
const t = (name, f) => { try { f(); n++; } catch (e) { console.error('FAIL', name, '\n', e.message); process.exitCode = 1; } };

t('the wrapper puts your code between the prefix and suffix', () => {
  const w = wrapForPage('1 2 add');
  assert.ok(w.text.startsWith(prefix()));
  assert.ok(w.text.endsWith('1 2 add' + SUFFIX));
  assert.strictEqual(w.skip, Buffer.byteLength(prefix()));
  assert.match(prefix(), /PageSize \[800 800\]/);
});

t('byte positions become lines, even after non-ASCII text', () => {
  const code = 'a b c\n(é) show\nfoo bar\n';
  assert.strictEqual(lineAt(code, 3), 1);
  assert.strictEqual(lineAt(code, Buffer.byteLength('a b c\n(é) show\nfoo')), 3);
  assert.strictEqual(lineAt(code, Buffer.byteLength('a b c\n(é) sh')), 2);
});

t('output splits into printed text, stack and error', () => {
  const ok = parseOutput('7\n\n%%wwstack\n6\n5\n');
  assert.strictEqual(ok.printed, '7\n'); assert.deepStrictEqual(ok.stack, ['5', '6']); assert.strictEqual(ok.error, null);
  const code = 'newpath\n1 2 3 (hi) add\n';
  const skip = 100;
  const bad = parseOutput('hello\n\n%%wwerror typecheck add\n%%wwstack\n(hi)\n3\nError: /typecheck in --add--\nOperand stack: ...\nCurrent file position is ' + (skip + 22) + '\n', code, skip);
  assert.strictEqual(bad.printed, 'hello\n');
  assert.strictEqual(bad.error.name, 'typecheck'); assert.strictEqual(bad.error.command, 'add'); assert.strictEqual(bad.error.line, 2);
  assert.deepStrictEqual(bad.stack, ['3', '(hi)']);
  const u = parseOutput('\n%%wwerror undefined foo\n%%wwstack\n', 'foo', 0);
  assert.match(u.error.message, /doesn't know the word "foo"/);
});

t('kind error messages', () => {
  assert.match(friendly('nocurrentpoint', 'lineto'), /moveto first/);
  assert.match(friendly('stackunderflow', 'add'), /more things on the stack/);
});

t('an error after printed bytes is found', () => {
  const bytes = new Uint8Array([...Buffer.from('RIFF....'), ...Buffer.from('Error: /undefined in frob\nCurrent file position is 8\n')]);
  const e = stdoutError(bytes, 'a\nb frob\n');
  assert.strictEqual(e.name, 'undefined'); assert.strictEqual(e.command, 'frob'); assert.strictEqual(e.at, 8); assert.strictEqual(e.line, 2);
  assert.strictEqual(stdoutError(new Uint8Array([1, 2, 3])), null);
});

t('the page looker reads points from the bottom-left', () => {
  const k = 2, W = 10, H = 10, img = { width: W * k, height: H * k, data: new Uint8ClampedArray(W * k * H * k * 4).fill(255) };
  // paint the point-square x 0..2, y 0..2 (the bottom-left corner) black
  for (let py = (H - 2) * k; py < H * k; py++) for (let px = 0; px < 2 * k; px++) { const i = (py * img.width + px) * 4; img.data[i] = img.data[i + 1] = img.data[i + 2] = 0; }
  const p = pageLooker(img, k);
  assert.strictEqual(p.W, 10);
  assert.strictEqual(p.ink(0, 0, 2, 2), 1);
  assert.strictEqual(p.ink(0, 8, 2, 2), 0);
  assert.deepStrictEqual(p.pixel(1, 1), [0, 0, 0]);
  assert.deepStrictEqual(p.pixel(5, 5), [255, 255, 255]);
});

t('WAV parsing (8-bit, like bytebeat.ps)', () => {
  const n = 16, b = [];
  const s = x => b.push(...Buffer.from(x)), le = (v, c) => { for (let i = 0; i < c; i++) b.push((v >> (8 * i)) & 255); };
  s('RIFF'); le(n + 36, 4); s('WAVE'); s('fmt '); le(16, 4); le(1, 2); le(1, 2); le(8000, 4); le(8000, 4); le(1, 2); le(8, 2); s('data'); le(n, 4);
  for (let t = 0; t < n; t++) b.push(bytebeat(t));
  const w = parseWav(new Uint8Array(b));
  assert.ok(w.ok); assert.strictEqual(w.frames, 16); assert.strictEqual(w.rate, 8000); assert.strictEqual(w.bytes[w.dataStart + 3], bytebeat(3));
  assert.ok(!parseWav(new Uint8Array([1, 2, 3])).ok);
});

t('bytebeat formula matches the guide', () => {
  assert.strictEqual(bytebeat(0), 0);
  assert.strictEqual(bytebeat(300), (300 * ((300 >> 5) | (300 >> 8))) & 255);
});

console.log(process.exitCode ? 'paper: some tests failed' : `paper: ${n} tests passed`);
