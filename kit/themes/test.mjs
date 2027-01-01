// node kit/themes/test.mjs: every bundled theme reads well, bad files are refused, and Themes.h says the same as themes.js
import { execFileSync } from 'node:child_process';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import assert from 'node:assert/strict';
import './themes.js';
const T = globalThis.BordThemes, lines = [];
for (const n of T.names) {
  const s = T.bundled(n);
  assert.deepEqual(T.parse(T.svg(s)), s, n); assert.deepEqual(T.parse(JSON.stringify(s)), s, n); assert.deepEqual(T.bundled(T.nameOf(s)), s, n);
  for (const night of [false, true]) {
    const r = T.roles(s, night), low = [];
    for (const f of [r.a, r.b, r.c]) for (const [k, need] of [['ink', 4.5], ['soft', 4.5], ['signal', 4.5], ['bad', 4.5], ['good', 4.5], ['dim', 3], ['accent', 3]])
      if (T.contrast(r[k], f) < need) low.push(`${k} ${r[k]} on ${f} ${T.contrast(r[k], f).toFixed(2)}`);
    if (T.contrast(r.onAccent, r.accent) < 4.5) low.push('onAccent');
    assert.deepEqual(low, [], n + (night ? ' at night' : ''));
    if (night) assert.ok(r.dark, n + ' is dark at night'); else lines.push([n, +r.dark, r.a, r.b, r.c, r.ink, r.soft, r.dim, r.accent, r.onAccent, r.signal, r.bad, r.good].join(' '));
  }
}
const good = T.svg(T.bundled('orca'));
const bad = { empty: '', junk: 'hello', short: good.replace('#ffffff', '#ffff'), named: good.replace('#ffffff', 'red'), url: good.replace('#ffffff', 'url(#x)'), css: good.replace('#ffffff', '#fff;}body{x:y'),
  missing: good.replace('f_low', 'f_lo'), commented: good.replace('<rect', '<!-- <rect').replace('</rect>', '-->'), big: good + ' '.repeat(70000), cut: good.slice(0, 300) };
for (const [k, t] of Object.entries(bad)) assert.equal(T.parse(t), null, k);
for (const t of ['{"background":1}', '{', 'null', null, undefined]) assert.equal(T.parse(t), null);
assert.equal(T.parse(good.replace('#ffffff', '#FFF')).f_high, '#ffffff');
assert.ok(!/script|onload/.test(T.svg(T.parse(good.replace('<rect', '<script>alert(1)</script><rect onload="x"')))));

const d = mkdtempSync(join(tmpdir(), 'bord-themes-'));
try {
  writeFileSync(join(d, 't.cpp'), `#include "Themes.h"
#include <cstdio>
int main() {
  using namespace bord;
  for (auto& [n, c] : bundledThemes) {
    const auto t = *bundledTheme (n); const auto r = themeRoles (t);
    if (parseTheme (themeSvg (t)) != t || *bundledTheme (themeName (t)) != t) return 1;
    std::printf ("%s %d", n, (int) r.dark); for (auto x : { r.a, r.b, r.c, r.ink, r.soft, r.dim, r.accent, r.onAccent, r.signal, r.bad, r.good }) std::printf (" %s", hexOf (x).c_str()); std::printf ("\\n");
  }
  for (const char* bad : { ${Object.values(bad).map(b => JSON.stringify(b)).join(', ')} }) if (parseTheme (bad)) { std::printf ("took a bad file\\n"); return 1; }
}`);
  execFileSync(process.env.CXX || 'c++', ['-std=c++17', '-Wall', '-Wextra', '-I', fileURLToPath(new URL('.', import.meta.url)), '-o', join(d, 't'), join(d, 't.cpp')], { stdio: 'inherit' });
  assert.equal(execFileSync(join(d, 't'), { encoding: 'utf8' }).trim(), lines.join('\n'), 'Themes.h and themes.js agree');
} finally { rmSync(d, { recursive: true }); }
if (process.argv.includes('-v')) console.log(lines.join('\n'));
console.log(`${T.names.length} themes: readable by day and by night, bad files refused, C++ and JavaScript agree`);
