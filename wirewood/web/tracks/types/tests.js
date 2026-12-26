// In-app checks: the things about the bench that depend on the browser engine rather than on the compiler.
import { typescript } from '../../core/benches/typescript.js';
const is = (a, b) => JSON.stringify(a) === JSON.stringify(b) ? true : `${JSON.stringify(a)} instead of ${JSON.stringify(b)}`;
export default [
  { name: 'a crash is found on its line, also after an await and in another file', run: async () => {
    const a = await typescript('type A = 1;\n\nclass Reel {\n  play() {\n    throw new RangeError("no tape");\n  }\n}\nawait null;\nnew Reel().play();', { probe: { x: '1' } });
    const b = await typescript('import { g } from "./b";\nconst go = async () => { await null; g({}); };\nawait go();', { files: { 'b.ts': 'interface B { c?: { d: number } }\nexport function g(b: B) {\n  return b.c!.d;\n}' } });
    return is([a.threw?.name, a.threw?.line, a.line, b.threw?.name, b.threw?.file, b.threw?.line], ['RangeError', 5, 5, 'TypeError', 'b.ts', 3]);
  } },
  { name: 'endless loops, dead promises and lost rejections are noticed', run: async () => {
    const a = await typescript('let i = 0; while (true) i++;', { seconds: 0.3 }), b = await typescript('await new Promise(() => {});'), c = await typescript('async function f() { throw new Error("lost"); }\nf();'), d = await typescript('const f = (): number => f() + 1;\nf();');
    return is([a.dead, b.threw?.name, c.threw?.message, c.threw?.floating, d.threw?.name], ['loop', 'Unsettled', 'lost', true, 'RangeError']);
  } },
  { name: 'the clock jumps, and cancelling works', run: async () => {
    const t = performance.now(), r = await typescript('const s = AbortSignal.timeout(4000), t0 = Date.now();\nawait new Promise<void>(r => s.addEventListener("abort", () => r()));\ntry { s.throwIfAborted(); } catch (e) { console.log(Date.now() - t0, e instanceof DOMException && e.name); }');
    return performance.now() - t > 2000 ? 'it really waited' : is(r.output, '4000 TimeoutError');
  } },
  { name: 'the page is out of reach', run: async () => is((await typescript('// @ts-nocheck\nconsole.log(typeof document, typeof fetch, typeof window, typeof globalThis.localStorage);')).output, 'undefined undefined undefined undefined') },
];
