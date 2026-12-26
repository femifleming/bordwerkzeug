// The TypeScript bench (web/core/benches/typescript.js) without a page: checking, running, clocks, tests, packages.
import assert from 'node:assert/strict';
import { typescript, typeAt, checkNow, plainWords, inspect, same, loadTypescript } from '../web/core/benches/typescript.js';

let n = 0; const bad = [];
const it = async (name, f) => { n++; try { await f(); } catch (e) { bad.push(`${name}: ${e.message.split('\n').slice(0, 12).join('\n    ')}`); } };
const eq = assert.deepEqual;

await it('a type error is shown at its line, in the compiler\'s words and in plain ones, and the program still runs', async () => {
  const r = await typescript('let bpm: number = 96;\nbpm = "fast";\nconsole.log(bpm);');
  eq(r.errors.map(e => [e.code, e.line, e.col, e.file]), [['TS2322', 2, 1, 'main.ts']]);
  assert.match(r.errors[0].message, /'string' is not assignable to type 'number'/); assert.match(r.errors[0].plain, /wants a number, and it was given a string/);
  eq([r.ok, r.line, r.output], [false, 2, 'fast']); assert.match(r.error, /TS2322/); eq(r.lines[0][0], 2);
});
await it('a right program: output, values, inferred types, the JavaScript', async () => {
  const r = await typescript('type Song = { title: string; bpm: number };\nconst song: Song = { title: "low tide", bpm: 84 };\nfunction half(n: number) { return n / 2; }\nconsole.log(song, half(song.bpm));', { probe: { a: 'half(10)', b: 'song.title', c: 'nope' } });
  eq([r.ok, r.error, r.output], [true, undefined, "{ title: 'low tide', bpm: 84 } 42"]); eq(r.values, { a: 5, b: 'low tide' });
  assert.match(r.probeErrors.c, /nope is not defined|Can't find variable/); eq(r.typeOf.half, '(n: number) => number'); eq(r.typeOf.song, 'Song');
  assert.ok(!/: number|type Song/.test(r.js) && /n \/ 2/.test(r.js), r.js);
});
await it('strict unless told otherwise', async () => {
  const code = 'function f(x) { return x; }\nlet a: string = null;\nconsole.log(f(a));';
  eq((await typescript(code)).errors.map(e => e.code), ['TS7006', 'TS2322']); eq((await typescript(code, { strict: false })).errors, []);
  eq((await typescript(code, { options: { strictNullChecks: false } })).errors.map(e => e.code), ['TS7006']);
});
await it('types on request, with Equal, Same and IsAny', async () => {
  const r = await typescript('type P<T, K extends keyof T> = { [X in K]: T[X] };\ntype S = { id: number; name: string };\nfunction first<T>(xs: T[]) { return xs[0]; }\nconst j = JSON.parse("1");', {
    types: { a: 'first(["x"])', eq: 'Equal<P<S, "id">, { id: number }>', no: 'Equal<P<S, "id">, S>', p: 'type: P<S, "id">', any: 'IsAny<typeof j>', unk: 'IsAny<unknown>', bad: 'first(1)', k: 'type: keyof S', same: 'Same<P<S, "id">, Pick<S, "id">>', sn: 'Same<any, string>' } });
  eq({ ...r.typeOf, first: 0, j: 0, S: 0 }, { a: 'string', eq: 'true', no: 'false', p: '{ id: number; }', any: 'true', unk: 'false', k: "keyof S", same: 'true', sn: 'false', first: 0, j: 0, S: 0 });
  assert.match(r.typeErrors.bad, /not assignable/);
});
await it('several files, a default export, json, a package with types', async () => {
  const r = await typescript('import { mean } from "./maths";\nimport shout, { type Loud } from "./shout.js";\nimport gigs from "./gigs.json";\nimport { tiny } from "tiny";\nimport * as m from "./maths";\nconst l: Loud = "x";\nconsole.log(mean([1, 2, 3]), shout("hey"), gigs.length, tiny(2), Object.keys(m), l);', { files: {
    'maths.ts': 'export function mean(x: number[]) { return x.reduce((a, b) => a + b, 0) / x.length; }', 'shout.ts': 'export type Loud = string;\nexport default (s: string): Loud => s.toUpperCase();', 'gigs.json': '[{"city":"Ghent"}]',
    'node_modules/tiny/package.json': '{"name":"tiny","version":"1.0.0","type":"module","exports":{"types":"./index.d.ts","default":"./index.js"}}', 'node_modules/tiny/index.js': 'export const tiny = n => n * 10;', 'node_modules/tiny/index.d.ts': 'export declare const tiny: (n: number) => number;' } });
  eq([r.error, r.output], [undefined, "2 HEY 1 20 [ 'mean' ] x"]);
  const e = await typescript('import { mean } from "./maths";\nimport { x } from "nowhere";\nconsole.log(1);', { files: { 'maths.ts': 'function mean() {}\nexport const y = 1;' } }); eq(e.errors.map(x => x.code), ['TS2459', 'TS2307']);
});
await it('an error in another file says which; a circular import works', async () => {
  const r = await typescript('import { f } from "./b";\nexport const one = 1;\nconsole.log(f());', { files: { 'b.ts': 'import { one } from "./main";\nexport const f = () => one + 1;\nconst n: number = "x";' } });
  eq(r.errors.map(e => [e.file, e.line]), [['b.ts', 3]]); eq(r.output, '2'); eq(r.line, undefined);
});
await it('promises, await at the top, a clock that jumps', async () => {
  const code = 'const wait = (ms: number) => new Promise<void>(r => setTimeout(r, ms));\nconst t = Date.now();\nawait Promise.all([wait(3000), wait(5000)]);\nconsole.log(Date.now() - t);\nsetTimeout(() => console.log("late"), 1000);\nconst id = setInterval(() => { console.log("tick"); clearInterval(id); }, 10);', t0 = Date.now();
  const r = await typescript(code, { probe: { p: 'wait(20).then(() => 7)', w: 'Promise.race([wait(50).then(() => "slow"), wait(9).then(() => "fast")])' } });
  eq([r.error, r.output, r.took], [undefined, '5000\ntick\nlate', r.took]); eq(r.values, { p: 7, w: 'fast' }); assert.ok(Date.now() - t0 < 2500, 'took ' + (Date.now() - t0));
});
await it('what never ends is stopped, and it says why', async () => {
  const a = await typescript('let i = 0;\nwhile (true) { i++; }', { seconds: 0.4 }); eq([a.ok, a.timedOut, a.dead], [false, true, 'loop']); assert.match(a.error, /loop that never ends/);
  const b = await typescript('setInterval(() => {}, 100);'); eq(b.dead, 'until'); const c = await typescript('await new Promise(() => {});\nconsole.log(1);'); eq(c.threw.name, 'Unsettled');
  const d = await typescript('while (true) { await null; }', { seconds: 0.4 }); eq(d.dead, 'loop'); const e = await typescript('const f = (): number => f() + 1;\nf();'); eq([e.threw.name, e.threw.line], ['RangeError', 1]);
  const g = await typescript('for (;;) { try { while (true) {} } catch { } }', { seconds: 0.4 }); eq(g.dead, 'loop'); const h = await typescript('console.log("still well")'); eq(h.output, 'still well');
  const k = await typescript('const xs: number[] = [];\nconst go = () => { for (;;) xs.push(1); };\nconsole.log(1);', { probe: { x: 'go()', y: 'xs.length > 0' }, seconds: 0.3 }); eq([k.probeErrors.x, k.values.y], ['it never ended', true]);
});
await it('a crash has a line, through functions, classes and an await', async () => {
  const r = await typescript('interface A { b?: { c: number } }\n\nfunction f(a: A) {\n  // a lie\n  return a.b!.c;\n}\nf({});'); eq([r.errors.length, r.threw.name, r.threw.line, r.line], [0, 'TypeError', 5, 5]);
  const s = await typescript('type X = 1;\ntype Y = 2;\nclass Reel {\n  play() {\n    throw new RangeError("no tape");\n  }\n}\nasync function go() {\n  await null;\n  new Reel().play();\n}\nawait go();', { probe: { z: '1' } }); eq([s.threw.name, s.threw.message, s.threw.line], ['RangeError', 'no tape', 5]);
  const t = await typescript('throw new Error("first line");', { probe: { z: '1' } }); eq([t.threw.line, t.values.z], [1, 1]);
  const u = await typescript('import { g } from "./b";\ng();', { files: { 'b.ts': 'export function g() {\n  throw new Error("in b");\n}' } }); eq([u.threw.file, u.threw.line, u.line], ['b.ts', 2, undefined]);
});
await it('a rejection nobody caught is found', async () => {
  const r = await typescript('async function f() { throw new Error("lost"); }\nf();\nconsole.log("on");'); eq([r.output, r.threw?.message, r.threw?.floating, r.threw?.line], ['on', 'lost', true, 1]); assert.match(r.error, /nobody caught/);
  const s = await typescript('const p = Promise.reject(new Error("x"));\ntry { await p; } catch (e) { console.log(e instanceof Error && e.message); }'); eq([s.output, s.error], ['x', undefined]);
});
await it('AbortController, timeouts, unknown in a catch', async () => {
  const r = await typescript('const c = new AbortController();\nsetTimeout(() => c.abort(new Error("enough")), 500);\nconst t0 = performance.now();\nawait new Promise<void>(r => c.signal.addEventListener("abort", () => r()));\nconsole.log(performance.now() - t0, c.signal.aborted, c.signal.reason.message);\nconst s = AbortSignal.timeout(200);\nawait new Promise<void>(r => s.addEventListener("abort", () => r(), { once: true }));\ntry { s.throwIfAborted(); } catch (e) { console.log(e instanceof DOMException && e.name); }\nconst any = AbortSignal.any([s, c.signal]); console.log(any.aborted);');
  eq([r.error, r.output], [undefined, '500 true enough\nTimeoutError\ntrue']);
  eq((await typescript('try { null!; } catch (e) { console.log(e.message); }')).errors.map(e => e.code), ['TS18046']);
});
await it('tests: in the file and hidden ones', async () => {
  const code = 'export const add = (a: number, b: number) => a - b;\ntest("adds", () => { expect(add(1, 2)).toBe(3); });\ntest("later", async () => { await expect(Promise.reject(new Error("no"))).rejects.toThrow("no"); });';
  const r = await typescript(code, { tests: 'import { add } from "./main";\ntest("zero", () => expect(add(0, 0)).toBe(0));\ntest("objects", () => { expect({ a: [1] }).toEqual({ a: [1] }); expect(() => { throw new TypeError("q"); }).toThrow(TypeError); expect([1]).not.toContain(2); });\ntest("hangs", () => new Promise<void>(() => {}));' });
  eq(r.tests.map(t => t.ok), [false, true, true, true, false]); eq([r.passed, r.failed, r.ok], [3, 2, false]); assert.match(r.tests[0].why, /expected 3, got -1/); assert.match(r.tests[4].why, /nothing settles/); eq(r.testErrors, []);
  const s = await typescript('export const add = 1;', { tests: 'import { add } from "./main";\ntest("adds", () => expect(add(1)).toBe(1));' }); eq([s.errors.length, s.testErrors.length, s.failed], [0, 1, 1]);
});
await it('tsconfig as the editor\'s file', async () => {
  const files = { 'main.ts': 'const xs: number[] = [1];\nconst x = xs[3];\nconsole.log(x.toFixed());' }, o = { main: 'tsconfig.json', files };
  const a = await typescript('{ "compilerOptions": { "strict": true } }', o); eq([a.errors.length, a.threw.name], [0, 'TypeError']);
  const b = await typescript('{\n  // a comment is fine\n  "compilerOptions": { "strict": true, "noUncheckedIndexedAccess": true, "noEmitOnError": true }\n}', o); eq([b.errors.map(e => e.code), b.threw, b.values], [['TS18048'], null, {}]);
  const c = await typescript('{\n  "compilerOptions": {\n    "strickt": true\n  }\n}', o); eq(c.errors.map(e => [e.code, e.line, e.file]), [['TS5025', 3, 'tsconfig.json']]);
  const d = await typescript('{ "compilerOptions": { "strict": tru } }', o); assert.ok(d.errors.length && !d.ok);
});
await it('expected errors', async () => {
  const code = 'let a: number = "x";'; eq((await typescript(code, { expectErrors: ['TS2322'] })).ok, true); eq((await typescript(code, { expectErrors: 1 })).ok, true); eq((await typescript(code, { expectErrors: true })).ok, true);
  const no = await typescript('let a = 1;', { expectErrors: true }); eq(no.ok, false); eq((await typescript(code, { expectErrors: ['TS1'] })).ok, false);
});
await it('syntax errors stop the run', async () => { const r = await typescript('console.log(1);\nconst = 2;'); eq([r.ok, r.output, r.line], [false, '', 2]); assert.match(r.error, /TS1134|TS1/); });
await it('what it became: targets, commonjs, declarations', async () => {
  const c = 'export const f = async (a?: { b: number }) => a?.b ?? 1;';
  assert.match((await typescript(c, { options: { target: 'ES2017' } })).js, /void 0/); assert.match((await typescript(c, { options: { module: 'CommonJS' } })).js, /exports\.f/);
  const d = await typescript(c, { options: { declaration: true } }); assert.match(d.emitted['main.d.ts'], /Promise<number>/);
  const e = await typescript('enum A { x }\nconsole.log(A.x);', { options: { erasableSyntaxOnly: true } }); eq(e.errors.map(x => x.code), ['TS1294']);
  const n = await typescript('import { f } from "./b.js";\nf();', { options: { module: 'NodeNext' }, files: { 'b.ts': 'export const f = () => console.log("node");', 'package.json': '{"type":"module"}' } }); eq([n.error, n.output], [undefined, 'node']);
  const m = await typescript('import { f } from "./b";\nf();', { options: { module: 'NodeNext' }, files: { 'b.ts': 'export const f = () => console.log("node");', 'package.json': '{"type":"module"}' } }); eq(m.errors.map(x => x.code), ['TS2835']);
});
await it('the page and the network are out of reach; what a step gives is there', async () => {
  const r = await typescript('// @ts-nocheck\nconsole.log(typeof fetch, typeof document, typeof window, typeof process, typeof globalThis.fetch);'); eq(r.output, 'undefined undefined undefined undefined undefined');
  const g = await typescript('const r = await getWeather("Ghent");\nconsole.log(r, Date.now() > 0);', { ambient: 'declare function getWeather(city: string): Promise<string>;', globals: c => ({ getWeather: async city => { await c.sleep(250); return city + ' at ' + c.now(); } }) }); eq([g.error, g.output], [undefined, 'Ghent at 250 true']);
  const q = await typescript('const name = "a", status = 2, event = 3;\nconsole.log(name, status, event);'); eq([q.error, q.output], [undefined, 'a 2 3']);
});
await it('seeded chance is the same twice', async () => { const f = () => typescript('console.log(Math.random(), Math.max(1, 2));', { seed: 4 }); const a = await f(), b = await f(); eq(a.output, b.output); assert.match(a.output, /^0\.\d+ 2$/); });
await it('classes, private names, getters, generators print and run', async () => {
  const r = await typescript('class A { #x = 1; private y = 2; get x() { return this.#x; } static make() { return new A(); } *each() { yield this.#x; yield this.y; } }\nconsole.log([...A.make().each()], A.make(), A, new Map([["a", { b: 1 }]]), new Set([1]), [undefined, null], () => 1, -0, "s", ["s"]);');
  eq([r.error, r.output.replace(/\s+/g, ' ')], [undefined, "[ 1, 2 ] A { y: 2 } [class A] Map(1) { 'a' => { b: 1 } } Set(1) { 1 } [ undefined, null ] [Function: (anonymous)] -0 s [ 's' ]"]);
});
await it('the type under the caret', async () => {
  await loadTypescript(); const code = '/** beats a minute */\nconst bpm = 96;\nbpm;'; const q = typeAt(code, code.length - 2); eq([q.text, q.docs], ['const bpm: 96', 'beats a minute']); eq(typeAt(code, 29).text, 'const bpm: 96'); eq(checkNow('let a = [1];').typeOf, { a: 'number[]' });
});
await it('plain words: no "undefined" where a word should be', async () => {
  const seen = [['let a = { x: 1 }; a.y;', 2339], ['let a = { color: 1 }; a.colour;', 2551], ['const f = (a: number) => a; f("x");', 2345], ['const f = (a: number) => a; f();', 2554], ['type T = { a: number; b: number }; const t: T = { a: 1 };', 2741], ['type T = { a: number }; const t: T = { a: 1, zz: 2 };', 2353],
    ['const a = 1; a = 2;', 2588], ['const t: { readonly a: number } = { a: 1 }; t.a = 2;', 2540], ['class A { private x = 1 }\nnew A().x;', 2341], ['interface I { go(): void }\nclass A implements I {}', 2420], ['class A { x: number }', 2564], ['function f(a: "x" | "y") { return a === "z"; }', 2367], ['let x: "square" | "sine" = "squere";', 2820], ['function k<T>(o: T, k: string) { return o[k]; }', 7053], ['const o = { a: 1 }; const k: string = "a"; o[k];', 7053], ['function f(): number {}', 2355], ['async function f(): number { return 1; }', 1064], ['type A = { a: 1 }; console.log(A);', 2693], ['const a = 1; type B = a;', 2749], ['const n = 1; n();', 2349], ['const s = 1 as string;', 2352], ['console.log(whoo);', 2304], ['let x: string | undefined; const y = (): string | undefined => x; y().length;', 2532], ['let a: any[] = []; let u: unknown = a; u.x;', 18046], ['type W<T> = T[]; let w: W;', 2314], ['const p = async () => 1; if (p()) {}', 2801]];
  for (const [code, want] of seen) { const r = await typescript(code, { run: false }), e = r.errors.find(e => e.code === 'TS' + want); assert.ok(e, `${code} -> ${r.errors.map(e => e.code + ' ' + e.message)}`); assert.ok(e.plain && !/undefined\b(?! )/.test(e.plain.replace('can be undefined', '')), `${want}: ${e.message} -> "${e.plain}"`); }
  eq(plainWords(99999, 'x'), '');
});
await it('small things: inspect and same', async () => { eq(inspect({ a: 'x', f: [1, { b: null }] }), "{ a: 'x', f: [ 1, { b: null } ] }"); eq([same([1, { a: 2 }], [1, { a: 2 }]), same({ a: 1 }, { a: 2 }), same(NaN, NaN)], [true, false, true]); });
await it('quick once warm; several at once wait for each other', async () => {
  const t = performance.now(), rs = await Promise.all([1, 2, 3, 4, 5].map(i => typescript(`const a${i} = ${i};\nconsole.log(a${i});`))); eq(rs.map(r => r.output), ['1', '2', '3', '4', '5']); const each = (performance.now() - t) / 5; assert.ok(each < 700, `${Math.round(each)} ms each`);
});

for (const b of bad) console.error('✗ ' + b);
console.log(`typescript bench: ${n - bad.length} of ${n} ok`);
process.exit(bad.length ? 1 : 0);
