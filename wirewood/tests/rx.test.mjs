// node tests/rx.test.mjs : the regular expressions of older Macs (web/core/rx.js) find what the plain ones find
delete Object.hasOwn; delete Array.prototype.at; delete globalThis.structuredClone;
const { Old } = await import('../web/core/rx.js');
const text = 'git status; x=1 --all (define a (lambda (b) 2)) \n  - run: ls\nname: 3😀4 about 5 May, 12.5 k';
let bad = 0;
const ok = (name, a, b) => { if (JSON.stringify(a) !== JSON.stringify(b)) { bad++; console.log('FAIL', name, a, b); } };
for (const s of ['(?<=\\s)--?[\\w-]+', '(?<![\\d.])\\d', '(?<=\\()\\s*[^\\s();]+', '(?<=^|\\n)\\s*-(?=\\s)', '\\b(?<!x=)\\d+\\b', '(?<=3)\\S', '(?<=a)(?<!l)\\w']) {
  for (const f of ['g', 'gi', 'gu']) ok(`${s} ${f}`, [...text.matchAll(new Old(s, f))].map(m => [m.index, ...m]), [...text.matchAll(new RegExp(s, f))].map(m => [m.index, ...m]));
  ok(`${s} replace`, text.replace(new Old(s, 'g'), '_'), text.replace(new RegExp(s, 'g'), '_'));
  ok(`${s} split`, text.split(new Old(s)), text.split(new RegExp(s)));
}
ok('hasOwn', [Object.hasOwn({ a: 1 }, 'a'), Object.hasOwn({}, 'toString')], [true, false]);
ok('at', [[1, 2, 3].at(-1), 'abc'.at(0), [1].at(4) === undefined], [3, 'a', true]);
{ const o = { a: [1, { b: 2 }], f: new Float32Array([1, 2]) }, c = structuredClone(o); c.a[1].b = 3; c.f[0] = 9; ok('clone', [o.a[1].b, o.f[0], c.a[1].b, c.f.length], [2, 1, 3, 2]); }
console.log(bad ? `${bad} failed` : 'rx ok'); process.exit(bad ? 1 : 0);
