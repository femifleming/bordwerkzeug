// The TypeScript bench, shared by every module that teaches with TypeScript (or modern JavaScript): the real compiler
// (web/vendor/typescript, 5.9) checks the learner's code, turns it into JavaScript and runs that right here, in the page.
//
//   benches: { ts: typescriptBench({ strict: true, options: {}, files: {}, seconds: 3 }) }      steps: bench: 'ts', lang: 'ts'
//   const r = await typescript(code, { probe: { a: 'add(1, 2)' } })                             the same, without a page
//   const n = await checkTypescript(track)                         (node tests) every step's solution through its own check,
//                                                                  and whether the starting code already passes
//
// A step may add  ts: {
//   files: { 'notes.ts': '…', 'node_modules/tiny/index.d.ts': '…', 'data.json': '…' },   more files (tabs, read only)
//   main: 'main.ts',            the name of the editor's file; 'tsconfig.json' lets the learner edit the options themselves
//   entry: 'main.ts',           the file that runs (the editor's file, or main.ts when that isn't a program)
//   strict: true,               off only when you say so
//   options: { target: 'ES5' }, compiler options, written as in tsconfig.json (noEmitOnError: true means errors stop the run)
//   probe: { m: 'mean([1, 2])' },    expressions worked out in the entry file's scope after it ran -> r.values.m (or r.probeErrors.m);
//                               a promise is waited for. Written in TypeScript; they may use what the file imports.
//   types: { t: 'mean(1)', p: 'type: Pick2<Song, "id">' },   the static type of an expression or a type -> r.typeOf.t. Three
//                               helpers work in there: Equal<A, B> (identical), Same<A, B> (each fits the other), IsAny<A>
//   tests: 'import { add } from "./main"; test("adds", () => …)' or { 'more.test.ts': '…' },   hidden tests, run after the program
//   expectErrors: true | 2 | ['TS2322'],   the errors are the lesson: they show, but the run counts as ok when they match
//   globals: { fetch: async url => … } or clock => ({ … }), ambient: 'declare function fetch(url: string): Promise<…>;',
//   clock: 'virtual' | 'real',  virtual (the default): a timer never makes you wait. The clock jumps to the next one, so
//                               setTimeout(f, 5000) runs at once, in the right order, and Date.now() says 5000 later
//   until: 120000,              virtual milliseconds after which a program that never ends is stopped
//   seed: 1,                    makes Math.random the same on every run
//   show: 'js',                 open the panel with the JavaScript it became
//   run: false,                 check only
//   seconds: 3 }                real seconds of work before an endless loop is stopped
//
// run() answers { ok, output, printed: [lines], error, line, lines, errors: [{ code: 'TS2322', message, plain, line, col, file }],
//   values, probeErrors, typeOf: { name: 'type' } (top-level names, and what `types` asked for), typeErrors, js, emitted: { 'main.js': … },
//   tests: [{ name, ok, why }], passed, failed, testErrors, threw: { name, message, line, file } | null, timedOut, ms, version }.
// In the program: console, setTimeout and friends, AbortController, structuredClone, URL, TextEncoder, and test / expect.
// No network, no page. Call the learner's functions through `probe`, not from a check.

// ---------------------------------------------------------------- the compiler, fetched once, when first needed

let loading = null, ts = null, lib = null, service = null;
export function loadTypescript() {
  return loading || (loading = (async () => {
    const at = new URL('../../vendor/typescript/', import.meta.url);
    const text = at.protocol === 'file:' ? import('node:fs').then(fs => fs.readFileSync(new URL('lib.json', at), 'utf8')) : fetch(new URL('lib.json', at)).then(r => r.text());
    const m = await import(new URL('typescript.mjs', at).href);
    lib = JSON.parse(await text); ts = m.default; service = makeService();
    return ts;
  })().catch(e => { loading = null; throw e; }));
}

const ENV = `
interface Console { log(...what: unknown[]): void; info(...what: unknown[]): void; warn(...what: unknown[]): void; error(...what: unknown[]): void; debug(...what: unknown[]): void; table(rows: unknown): void }
declare var console: Console;
declare function setTimeout<A extends unknown[]>(run: (...args: A) => void, ms?: number, ...args: A): number;
declare function setInterval<A extends unknown[]>(run: (...args: A) => void, ms?: number, ...args: A): number;
declare function clearTimeout(id: number | undefined): void;
declare function clearInterval(id: number | undefined): void;
declare function queueMicrotask(run: () => void): void;
declare function structuredClone<T>(value: T): T;
declare var performance: { now(): number };
interface AbortSignal {
  readonly aborted: boolean; readonly reason: any; throwIfAborted(): void;
  addEventListener(type: 'abort', run: () => void, options?: { once?: boolean; signal?: AbortSignal }): void;
  removeEventListener(type: 'abort', run: () => void): void;
}
declare var AbortSignal: { prototype: AbortSignal; abort(reason?: any): AbortSignal; timeout(ms: number): AbortSignal; any(signals: AbortSignal[]): AbortSignal };
interface AbortController { readonly signal: AbortSignal; abort(reason?: any): void }
declare var AbortController: { prototype: AbortController; new (): AbortController };
interface DOMException extends Error { readonly name: string; readonly message: string }
declare var DOMException: { prototype: DOMException; new (message?: string, name?: string): DOMException };
interface URLSearchParams extends Iterable<[string, string]> { get(name: string): string | null; getAll(name: string): string[]; has(name: string): boolean; set(name: string, value: string): void; append(name: string, value: string): void; delete(name: string): void; toString(): string }
declare var URLSearchParams: { prototype: URLSearchParams; new (init?: string | Record<string, string> | [string, string][]): URLSearchParams };
interface URL { href: string; readonly origin: string; protocol: string; host: string; hostname: string; port: string; pathname: string; search: string; hash: string; readonly searchParams: URLSearchParams; toString(): string }
declare var URL: { prototype: URL; new (url: string, base?: string | URL): URL };
interface TextEncoder { encode(text?: string): Uint8Array }
declare var TextEncoder: { prototype: TextEncoder; new (): TextEncoder };
interface TextDecoder { decode(bytes?: Uint8Array): string }
declare var TextDecoder: { prototype: TextDecoder; new (label?: string): TextDecoder };
interface ImportMeta { readonly url: string }
interface Matchers<R> {
  toBe(want: unknown): R; toEqual(want: unknown): R; toBeCloseTo(want: number, digits?: number): R; toContain(item: unknown): R; toHaveLength(n: number): R;
  toMatch(what: RegExp | string): R; toThrow(what?: RegExp | string | (new (...args: any[]) => Error)): R; toBeInstanceOf(what: Function): R;
  toBeGreaterThan(n: number): R; toBeLessThan(n: number): R; toBeDefined(): R; toBeUndefined(): R; toBeNull(): R; toBeTruthy(): R; toBeFalsy(): R;
}
interface Expectation extends Matchers<void> { not: Matchers<void>; resolves: Matchers<Promise<void>> & { not: Matchers<Promise<void>> }; rejects: Matchers<Promise<void>> & { not: Matchers<Promise<void>> } }
declare function test(name: string, run: () => void | Promise<void>): void;
declare function expect(value: unknown): Expectation;
`;
const AUX = `
type __Any<A> = 0 extends 1 & A ? true : false;
type __Equal<A, B> = (<T>() => T extends A ? 1 : 2) extends (<T>() => T extends B ? 1 : 2) ? true : false;
type __Same<A, B> = __Any<A> extends __Any<B> ? [A] extends [B] ? [B] extends [A] ? true : false : false : false;
`;

// ---------------------------------------------------------------- one language service, kept warm: only what changed is read again

const now = { files: {}, options: {} }, seen = new Map();
const plainName = f => f.replace(/^\/+/, '');
function textOf(f) { const n = plainName(f); return n in now.files ? now.files[n] : n.replace(/^lib\//, '') in lib ? lib[n.replace(/^lib\//, '')] : undefined; }
function version(f) {
  const t = textOf(f), s = seen.get(f);
  if (s && s.text === t) return String(s.v);
  const v = s ? s.v + 1 : 1; seen.set(f, { text: t, v }); return String(v);
}
function makeService() {
  const isDir = d => { const n = plainName(d).replace(/\/$/, ''); return !n || Object.keys(now.files).some(f => f.startsWith(n + '/')); };
  return ts.createLanguageService({
    getCompilationSettings: () => now.options,
    getScriptFileNames: () => Object.keys(now.files).filter(f => /\.(ts|tsx|mts|cts)$/.test(f) && !f.startsWith('node_modules/')).map(f => '/' + f),
    getScriptVersion: version,
    getScriptSnapshot: f => { const t = textOf(f); return t === undefined ? undefined : ts.ScriptSnapshot.fromString(t); },
    getCurrentDirectory: () => '/', getDefaultLibFileName: o => '/lib/' + ts.getDefaultLibFileName(o), useCaseSensitiveFileNames: () => true, getNewLine: () => '\n',
    fileExists: f => textOf(f) !== undefined, readFile: textOf, directoryExists: isDir,
    getDirectories: d => { const n = plainName(d).replace(/\/?$/, '/').replace(/^\//, ''); return [...new Set(Object.keys(now.files).filter(f => f.startsWith(n) && f.slice(n.length).includes('/')).map(f => f.slice(n.length).split('/')[0]))]; },
  });
}

/** options written as in tsconfig.json -> the compiler's own, and what was wrong with them */
function settings(o, file) {
  const problems = [], base = { target: 'ES2022', lib: ['ES2022'], module: 'ESNext', moduleResolution: 'Bundler', moduleDetection: 'force', strict: o.strict !== false, types: [], skipLibCheck: true, resolveJsonModule: true };
  let own = { ...(o.options || {}) };
  if (file !== undefined) {
    const j = ts.parseConfigFileTextToJson('/tsconfig.json', file);
    if (j.error) problems.push(tidy(j.error, 'tsconfig.json', file));
    else own = { ...own, ...((j.config || {}).compilerOptions || {}) };
    if (own.strict === undefined && o.strict === undefined) base.strict = false;             // as tsc does: strict is off until the file asks for it
  }
  if (own.lib) { const l = [].concat(own.lib).filter(x => !/^dom/i.test(x)); own.lib = l.length ? l : base.lib; }
  if (/^es(3|5|6|20\d\d)$/i.test(own.target || '') && !own.lib) own.lib = ['ES2022'];
  if (/^node/i.test(own.module || '') || own.module && !own.moduleResolution && !/^(es|preserve)/i.test(own.module)) delete base.moduleResolution, own.moduleResolution = own.moduleResolution || (/^node/i.test(own.module) ? undefined : 'Node10');
  if (/^node$|^node10$/i.test(own.moduleResolution || '')) own.ignoreDeprecations = '5.0';
  const c = ts.convertCompilerOptionsFromJson({ ...base, ...own }, '/');
  for (const e of c.errors) {
    const m = ts.flattenDiagnosticMessageText(e.messageText, '\n'), name = (/'([^']+)'/.exec(m) || [])[1] || '', at = file ? file.split('\n').findIndex(l => l.includes('"' + name)) : -1;
    problems.push({ code: 'TS' + e.code, message: m, plain: plainWords(e.code, m), line: at + 1 || 1, col: 1, file: 'tsconfig.json' });
  }
  delete c.options.noEmit; delete c.options.outDir; delete c.options.rootDir; delete c.options.configFilePath; delete c.options.incremental; delete c.options.tsBuildInfoFile; delete c.options.composite; delete c.options.noLib;
  if (c.options.isolatedDeclarations && !c.options.declaration) c.options.declaration = true;
  return { options: c.options, problems };
}

// ---------------------------------------------------------------- the errors, with a plainer second line

const Q = m => [...m.matchAll(/'((?:[^']|'(?=\w))*)'/g)].map(x => x[1]);
const A = t => /^(string|number|boolean|bigint|symbol)$/.test(t) ? 'a ' + t : t;
const PLAIN = {
  2322: q => `This place wants ${A(q[1])}, and it was given ${A(q[0])}.`,
  2345: q => `The function wants ${A(q[1])} here, and it was handed ${A(q[0])}.`,
  2339: q => `There is no .${q[0]} on ${q[1]}. Is it spelled right? If only some of the shapes have it, check which one you have first.`,
  2551: q => `There is no .${q[0]}, but there is a .${q[2]}: a typo?`,
  2304: q => `Nothing here is called ${q[0]}: check the spelling, or import it.`,
  2552: q => `Nothing here is called ${q[0]}. There is a ${q[1]}, though: a typo?`,
  2531: () => 'This can be null. Ask first (an if, or ?.) and use it after.',
  2532: () => 'This can be undefined. Ask first (an if, or ?.) and use it after.',
  18047: q => `${q[0]} can be null. Ask first (an if, or ?.) and use it after.`,
  18048: q => `${q[0]} can be undefined. Ask first (an if, or ?.) and use it after.`,
  18046: q => `Nobody knows yet what ${q[0]} is. Find out (typeof, Array.isArray, instanceof) before you use it.`,
  2571: () => 'Nobody knows yet what this is. Find out (typeof, instanceof) before you use it.',
  7006: q => `${q[0]} has no type, and there is nothing to work it out from. Write one: ${q[0]}: number, say.`,
  7031: q => `${q[0]} has no type, and there is nothing to work it out from.`,
  7005: q => `${q[0]} has no type, and there is nothing to work it out from.`,
  7034: q => `${q[0]} starts with nothing in it, so its type can't be worked out. Write one.`,
  7053: q => `A key of type ${q[0]} might not be one of this object's keys. Narrow the key (keyof), or use a Record or a Map.`,
  2741: q => `${q[0]} is missing: ${q[2]} says it must be there. Add it, or make it optional with ?.`,
  2739: () => 'Some of the properties that must be there are missing.',
  2740: () => 'Some of the properties that must be there are missing.',
  2353: q => `${q[0]} isn't part of ${q[1]}. A typo, or a property the type should have?`,
  2561: q => `${q[0]} isn't part of ${q[1]}: a typo?`,
  2554: (q, m) => `The function wants ${/Expected (.+?) arguments/.exec(m)?.[1]} things in its brackets and got ${/got (\d+)/.exec(m)?.[1]}.`,
  2555: () => 'The function wants more things in its brackets.',
  2769: () => 'The function can be called in several ways, and this is none of them. The lines above say why for each.',
  2540: q => `${q[0]} is readonly: it can be read, not written. Make a new object instead.`,
  2542: () => 'This is readonly: it can be read, not written. Make a new one instead.',
  2588: q => `${q[0]} was made with const, so it keeps its value. Use let if it must change.`,
  2307: q => `There is no file or package called ${q[0]} here (or it has no types).`,
  2305: q => `${q[0].replace(/"/g, '')} has no export called ${q[1]}. Is there an export in front of it?`,
  2724: q => `That file has no export called ${q[1]}: a typo?`,
  2459: q => `${q[1]} is in that file but not exported: put export in front of it.`,
  7016: q => `${q[0]} is there, but nothing says what types it has.`,
  2355: () => 'The type promises something back, and the function never returns anything.',
  2366: () => 'On some way through, this function reaches its end without returning anything.',
  7030: () => 'Some ways through return something and others don\'t.',
  2367: q => `These two can never be equal: one is ${q[0]}, the other ${q[1]}. So this is always the same answer.`,
  2678: q => `This case can never happen: ${q[0]} isn't one of the possibilities.`,
  2365: (q) => `${q[0]} doesn't work between ${q[1]} and ${q[2]}.`,
  2362: () => 'Arithmetic needs a number on the left.',
  2363: () => 'Arithmetic needs a number on the right.',
  2341: q => `${q[0]} is private: only code inside ${q[1]} may touch it.`,
  2445: q => `${q[0]} is protected: only ${q[1]} and the classes that extend it may touch it.`,
  18013: q => `${q[0]} is private to its class, in the running JavaScript too.`,
  2420: q => `${q[0]} says it implements ${q[1]}, but doesn't have everything ${q[1]} asks for.`,
  2416: q => `${q[0]} is here, but its type isn't the one that was promised.`,
  2564: q => `${q[0]} would be undefined at first. Give it a value here or in the constructor.`,
  2511: () => 'An abstract class is only a pattern: make one of the classes that extend it.',
  2515: q => `${q[0]} must fill in ${q[1]}, which the abstract class left open.`,
  2344: q => `${q[0]} isn't allowed in that slot: it has to fit ${q[1]}.`,
  2536: q => `${q[0]} might not be a key of ${q[1]}. Say that it is: K extends keyof T.`,
  2314: q => `${q[0]} is a type with a slot to fill: ${q[0]}, with something between its < >.`,
  2558: () => 'The number of types between < > is wrong.',
  2693: q => `${q[0]} is only a type. Types are gone when the program runs, so it can't be used as a value.`,
  2749: q => `${q[0]} is a value, not a type. For its type write typeof ${q[0]}.`,
  1484: q => `${q[0]} is only a type: write import type (or type ${q[0]} inside the braces).`,
  1361: q => `${q[0]} came in with import type, so there is no value to use.`,
  2578: () => 'The line under // @ts-expect-error has no error any more: take the comment away.',
  6133: q => `${q[0]} is never used.`, 6196: q => `${q[0]} is never used.`, 6192: () => 'None of these imports are used.',
  1308: () => 'await only works inside an async function (or at the top of a module).',
  1064: () => 'An async function always gives back a promise: write Promise<…> around the type.',
  2349: () => 'This isn\'t a function, so it can\'t be called with ( ).',
  2352: q => `as is for types that overlap, and ${q[0]} and ${q[1]} don't. This is almost surely a mistake.`,
  2488: () => 'This can\'t be walked through with for of or … .',
  2451: q => `${q[0]} is made twice.`, 2300: q => `${q[0]} is made twice.`,
  2683: () => 'Inside a plain function, this could be anything. Use an arrow function or a method.',
  2377: () => 'A class that extends another must call super() in its constructor.',
  17009: () => 'super() comes first, then this.',
  1294: () => 'This syntax makes JavaScript of its own (it isn\'t only a type), and erasableSyntaxOnly forbids that.',
  7027: () => 'The program can never get here.', 7029: () => 'This case runs on into the next one: a break is missing.',
  2774: () => 'This asks whether the function exists, not what it answers: call it with ( ).',
  2801: () => 'This asks whether there is a promise (always yes), not what is in it: await it.',
  4114: () => 'This replaces something from the class above: say so with override.',
  4104: () => 'A readonly list can\'t go where a list that may be changed is wanted.',
  2559: q => `${q[0]} has nothing in common with ${q[1]}.`,
  2820: q => `${q[0]} isn't one of the allowed words. Did you mean ${q[2]}?`,
  2375: () => 'With exactOptionalPropertyTypes, a ? means "may be missing", not "may be undefined".',
  2589: () => 'A type keeps unfolding itself: it needs a case where it stops.',
  2456: q => `${q[0]} is defined by itself.`,
  2454: q => `${q[0]} is used before anything was put in it.`,
  2448: q => `${q[0]} is used above the line that makes it.`,
  1005: q => `Something is missing just before here: a ${q[0]}.`,
  1109: () => 'Something should stand here, and nothing does.', 1128: () => 'This can\'t start a line here: is there a bracket too many, or too few, above?',
  1002: () => 'A quote is never closed.', 1160: () => 'A ` is never closed.', 1003: () => 'A name should stand here.', 1434: () => 'Two words side by side that mean nothing together.', 1155: () => 'A const needs its value at once.',
  5023: q => `There is no compiler option called ${q[0]}.`, 5024: q => `${q[0]} wants another kind of value.`, 5025: q => `There is no option ${q[0]}: did you mean ${q[1]}?`,
};
export function plainWords(code, message) { const f = PLAIN[code]; if (!f) return ''; try { const s = f(Q(message.split('\n')[0]), message); return /undefined \.|\bundefined$/.test(s) ? '' : s; } catch (e) { return ''; } }
function tidy(d, file, text) {
  const message = ts.flattenDiagnosticMessageText(d.messageText, '\n'), name = d.file ? plainName(d.file.fileName) : file || '';
  let line = 1, col = 1;
  if (d.start != null) { const p = d.file ? d.file.getLineAndCharacterOfPosition(d.start) : ts.getLineAndCharacterOfPosition(ts.createSourceFile('x', text || '', 9), d.start); line = p.line + 1; col = p.character + 1; }
  return { code: 'TS' + d.code, message, plain: plainWords(d.code, message), line, col, file: name };
}

// ---------------------------------------------------------------- checking

const HIDDEN = /^__|\.hidden\./;
const flags = open => ts.TypeFormatFlags.NoTruncation | (open ? ts.TypeFormatFlags.InTypeAlias : 0) | ts.TypeFormatFlags.UseSingleQuotesForStringLiteralType | ts.TypeFormatFlags.WriteArrowStyleSignature;

/** sets the files and options the service looks at; gives back the names that matter */
function place(code, o) {
  const main = o.main || 'main.ts', files = { ...(o.files || {}) };
  if (code != null) files[main] = code;
  const entry = o.entry || (/\.[mc]?[tj]s$/.test(main) ? main : 'main.ts');
  const hidden = typeof o.tests === 'string' ? { 'main.hidden.ts': o.tests } : Object.fromEntries(Object.entries(o.tests || {}).map(([n, t]) => [n.replace(/(\.test)?\.ts$/, '.hidden.ts'), t]));
  const s = settings(o, files['tsconfig.json']);
  now.files = { ...files, ...hidden, '__env.d.ts': ENV + (o.ambient || '') };
  now.options = s.options;
  return { main, entry, files, hidden, problems: s.problems };
}
function diagnose(names) {
  const out = []; let syntax = false;
  for (const n of names) {
    const f = '/' + n, a = service.getSyntacticDiagnostics(f); if (a.length) syntax = true;
    for (const d of a.length ? a : service.getSemanticDiagnostics(f)) if (d.category === ts.DiagnosticCategory.Error) out.push(tidy(d, n));
    if (!a.length) for (const d of service.getSuggestionDiagnostics(f)) if (d.category === ts.DiagnosticCategory.Error) out.push(tidy(d, n));
    if (!a.length && now.options.declaration) for (const d of service.getEmitOutput(f).emitSkipped ? service.getProgram().getDeclarationDiagnostics(service.getProgram().getSourceFile(f)) : []) out.push(tidy(d, n));
  }
  return { errors: out.sort((a, b) => a.file === b.file ? a.line - b.line || a.col - b.col : 0), syntax };
}
/** the types of a file's top-level names */
function inferred(name) {
  const p = service.getProgram(), sf = p && p.getSourceFile('/' + name), c = p && p.getTypeChecker(), out = {};
  if (!sf) return out;
  const say = (n, t, open) => { out[n] = c.typeToString(t, undefined, flags(open)); };
  const bind = b => { if (ts.isIdentifier(b.name)) say(b.name.text, c.getTypeAtLocation(b.name)); else for (const e of b.name.elements) if (e.name) bind(e); };
  for (const s of sf.statements) {
    if (ts.isVariableStatement(s)) s.declarationList.declarations.forEach(bind);
    else if (ts.isFunctionDeclaration(s) && s.name) { const sym = c.getSymbolAtLocation(s.name); if (sym) say(s.name.text, c.getTypeOfSymbolAtLocation(sym, s.name)); }
    else if (ts.isTypeAliasDeclaration(s) && !s.typeParameters) say(s.name.text, c.getTypeAtLocation(s.name), true);
  }
  return out;
}
/** the static types a step asked for, worked out in a copy of the entry file */
function asked(want, entry) {
  const names = Object.keys(want || {}), typeOf = {}, typeErrors = {}; if (!names.length) return { typeOf, typeErrors };
  const own = now.files[entry] || '', parses = t => !ts.createSourceFile('x.ts', t, 9).parseDiagnostics.length, spans = {};
  let text = own + '\n' + AUX + ['Equal', 'Same'].map(n => new RegExp(`type\\s+${n}\\b`).test(own) ? '' : `type ${n}<A, B> = __${n}<A, B>;\n`).join('') + (/type\s+IsAny\b/.test(own) ? '' : 'type IsAny<A> = __Any<A>;\n');
  names.forEach((n, i) => {
    const m = /^(type|value):\s*([\s\S]*)$/.exec(want[n]), x = m ? m[2] : want[n]; spans[n] = {};
    if (m?.[1] !== 'type' && parses(`async () => (${x}\n)`)) { spans[n].value = text.length; text += `const __v${i} = (${x}\n);\n`; spans[n].valueEnd = text.length; }
    if (m?.[1] !== 'value' && parses(`type A = ${x};`)) { spans[n].type = text.length; text += `type __t${i} = ${x};\n`; spans[n].typeEnd = text.length; }
  });
  const file = entry.replace(/[^/]*$/, '__types.ts'); now.files = { ...now.files, [file]: text };
  const all = [...service.getSyntacticDiagnostics('/' + file), ...service.getSemanticDiagnostics('/' + file)].filter(d => d.category === ts.DiagnosticCategory.Error);
  const p = service.getProgram(), sf = p.getSourceFile('/' + file), c = p.getTypeChecker(), by = {};
  for (const s of sf.statements) if (s.pos >= own.length) { if (ts.isVariableStatement(s)) by[s.declarationList.declarations[0].name.text] = s.declarationList.declarations[0].name; else if (ts.isTypeAliasDeclaration(s)) by[s.name.text] = s.name; }
  names.forEach((n, i) => {
    const s = spans[n], bad = k => all.find(d => d.start >= s[k] && d.start < s[k + 'End']);
    const kind = s.value !== undefined && !bad('value') ? 'value' : s.type !== undefined && !bad('type') ? 'type' : null, node = kind && by[(kind === 'value' ? '__v' : '__t') + i];
    if (node) typeOf[n] = c.typeToString(c.getTypeAtLocation(node), undefined, flags(kind === 'type'));
    else { const d = s.value !== undefined && bad('value') || s.type !== undefined && bad('type'); typeErrors[n] = d ? ts.flattenDiagnosticMessageText(d.messageText, '\n') : 'this isn\'t an expression or a type'; }
  });
  const { [file]: _, ...rest } = now.files; now.files = rest;
  return { typeOf, typeErrors };
}

/** checks without running: { errors, typeOf } (needs loadTypescript() first) */
export function checkNow(code, o = {}) {
  const p = place(code, o), names = Object.keys(p.files).filter(f => /\.[mc]?tsx?$/.test(f) && !f.startsWith('node_modules/'));
  const d = p.problems.some(x => x.code === 'TS1005') ? { errors: [], syntax: false } : diagnose(names);
  return { ...p, errors: [...p.problems, ...d.errors], syntax: d.syntax, typeOf: inferred(p.entry) };
}
/** what an editor shows when you rest on a name: { text, docs, start, length } or null */
export function typeAt(code, pos, o = {}) {
  const p = place(code, o); if (!/\.[mc]?ts$/.test(p.main)) return null;
  const q = service.getQuickInfoAtPosition('/' + p.main, pos) || (pos > 0 && /\W|^$/.test(code[pos] || '') ? service.getQuickInfoAtPosition('/' + p.main, pos - 1) : null);
  return q ? { text: ts.displayPartsToString(q.displayParts), docs: ts.displayPartsToString(q.documentation), start: q.textSpan.start, length: q.textSpan.length } : null;
}

// ---------------------------------------------------------------- from TypeScript to something that runs here

class Stopped extends Error { constructor(m) { super(m); this.name = 'Stopped'; } }

/** every loop and function counts, so an endless one can be stopped; import() and import.meta go through the bench */
function guard(context) {
  const f = context.factory, tick = () => f.createExpressionStatement(f.createCallExpression(f.createIdentifier('__tick'), undefined, []));
  const block = b => ts.isBlock(b) ? f.updateBlock(b, [tick(), ...b.statements]) : f.createBlock([tick(), b]);
  const body = b => { let i = 0; while (i < b.statements.length && ts.isExpressionStatement(b.statements[i]) && ts.isStringLiteral(b.statements[i].expression)) i++; return f.updateBlock(b, [...b.statements.slice(0, i), tick(), ...b.statements.slice(i)]); };
  const visit = n => {
    n = ts.visitEachChild(n, visit, context);
    if (ts.isWhileStatement(n)) return f.updateWhileStatement(n, n.expression, block(n.statement));
    if (ts.isDoStatement(n)) return f.updateDoStatement(n, block(n.statement), n.expression);
    if (ts.isForStatement(n)) return f.updateForStatement(n, n.initializer, n.condition, n.incrementor, block(n.statement));
    if (ts.isForOfStatement(n)) return f.updateForOfStatement(n, n.awaitModifier, n.initializer, n.expression, block(n.statement));
    if (ts.isForInStatement(n)) return f.updateForInStatement(n, n.initializer, n.expression, block(n.statement));
    if (ts.isFunctionDeclaration(n) && n.body) return f.updateFunctionDeclaration(n, n.modifiers, n.asteriskToken, n.name, n.typeParameters, n.parameters, n.type, body(n.body));
    if (ts.isFunctionExpression(n)) return f.updateFunctionExpression(n, n.modifiers, n.asteriskToken, n.name, n.typeParameters, n.parameters, n.type, body(n.body));
    if (ts.isArrowFunction(n) && ts.isBlock(n.body)) return f.updateArrowFunction(n, n.modifiers, n.typeParameters, n.parameters, n.type, n.equalsGreaterThanToken, body(n.body));
    if (ts.isMethodDeclaration(n) && n.body) return f.updateMethodDeclaration(n, n.modifiers, n.asteriskToken, n.name, n.questionToken, n.typeParameters, n.parameters, n.type, body(n.body));
    if (ts.isCallExpression(n) && n.expression.kind === ts.SyntaxKind.ImportKeyword) return f.updateCallExpression(n, f.createIdentifier('__import'), undefined, n.arguments);
    if (ts.isMetaProperty(n) && n.keywordToken === ts.SyntaxKind.ImportKeyword) return f.createIdentifier('__meta');
    return n;
  };
  return sf => ts.visitNode(sf, visit);
}
const B64 = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/';
/** a source map's mappings: for each line of JavaScript, [column, line, column] */
function decodeMap(map) {
  let sl = 0, sc = 0;
  return JSON.parse(map).mappings.split(';').map(l => { let c = 0; return !l ? [] : l.split(',').map(s => {
    const v = []; let x = 0, sh = 0; for (const ch of s) { const d = B64.indexOf(ch); x |= (d & 31) << sh; if (d & 32) sh += 5; else { v.push(x & 1 ? -(x >> 1) : x >> 1); x = 0; sh = 0; } }
    c += v[0]; if (v.length > 1) { sl += v[2]; sc += v[3]; } return [c, sl + 1, sc + 1]; }); });
}
const dirOf = f => f.includes('/') ? f.replace(/\/[^/]*$/, '') : '';
const joined = (d, s) => { const out = d ? d.split('/') : []; for (const p of s.split('/')) if (p === '..') out.pop(); else if (p && p !== '.') out.push(p); return out.join('/'); };
/** which file an import means, or null */
function resolve(spec, from, files) {
  const has = b => [b, b + '.ts', b + '.tsx', b + '.mts', b + '.js', b + '.json', b.replace(/\.([mc]?)js$/, '.$1ts'), b + '/index.ts', b + '/index.js'].find(f => f in files && !/\.d\.[mc]?ts$/.test(f));
  if (/^[./]/.test(spec)) return has(joined(dirOf(from), spec)) || null;
  const parts = spec.split('/'), pkg = 'node_modules/' + parts.splice(0, spec[0] === '@' ? 2 : 1).join('/');
  if (parts.length) return has(pkg + '/' + parts.join('/')) || null;
  let main = ''; try { const j = JSON.parse(files[pkg + '/package.json']), e = j.exports && (j.exports['.'] || j.exports); main = typeof e === 'string' ? e : e && (e.import || e.default) || j.module || j.main || ''; } catch (e) {}
  return main && has(joined(pkg, main)) || has(pkg + '/index') || null;
}

// ---- a clock of its own: timers in order, with no waiting
const turn = typeof setImmediate === 'function' ? () => new Promise(r => setImmediate(r)) : (() => {
  let ch = null; const q = [];
  return () => new Promise(r => { if (!ch) { ch = new MessageChannel(); ch.port1.onmessage = () => q.shift()(); } q.push(r); ch.port2.postMessage(0); });
})();
const realTimeout = globalThis.setTimeout.bind(globalThis), BaseDate = Date, START = BaseDate.UTC(2030, 0, 1, 12);
class Clock {
  constructor(o) { this.o = o; this.real = o.clock === 'real'; this.t = 0; this.t0 = performance.now(); this.timers = []; this.id = 0; this.looks = 0; }
  get now() { if (this.real) return performance.now() - this.t0; if (++this.looks > 1000) this.t++; return this.t; }       // a busy wait on the clock does end
  set(run, ms, args, every) { const id = ++this.id, d = Math.max(every ? 1 : 0, +ms || 0); this.timers.push({ id, at: (this.real ? performance.now() - this.t0 : this.t) + d, run, args, every: every ? d : 0 }); return id; }
  clear(id) { this.timers = this.timers.filter(t => t.id !== id); }
  async next() {                                   // fires the earliest timer; false when there are none
    const t = this.timers.reduce((a, b) => !a || b.at < a.at || (b.at === a.at && b.id < a.id) ? b : a, null); if (!t) return false;
    if (this.real) { const wait = t.at - (performance.now() - this.t0); if (wait > 0) { await new Promise(r => realTimeout(r, wait)); if (!this.timers.includes(t)) return true; } }
    else { this.t = Math.max(this.t, t.at); this.looks = 0; }
    if (t.every) { t.at += t.every; } else this.clear(t.id);
    t.run(...t.args); return true;
  }
}

// ---- printing values the way Node does, near enough
export function inspect(v, depth = 0, seenBy = []) {
  if (typeof v === 'string') return depth ? (v.includes("'") && !v.includes('"') ? JSON.stringify(v) : "'" + v.replace(/\\/g, '\\\\').replace(/'/g, "\\'").replace(/\n/g, '\\n') + "'") : v;
  if (typeof v === 'bigint') return v + 'n';
  if (Object.is(v, -0)) return '-0';
  if (v === null || typeof v !== 'object' && typeof v !== 'function') return String(v);
  if (typeof v === 'function') return /^class\b/.test(Function.prototype.toString.call(v)) ? `[class ${v.name || '(anonymous)'}]` : `[Function: ${v.name || '(anonymous)'}]`;
  if (seenBy.includes(v)) return '[Circular]';
  if (v instanceof Error) { const more = Object.keys(v).filter(k => k !== 'stack'); const cause = v.cause !== undefined ? ` { [cause]: ${inspect(v.cause, depth + 1, [...seenBy, v])} }` : more.length ? ' ' + inspect(Object.fromEntries(more.map(k => [k, v[k]])), depth + 1, [...seenBy, v]) : ''; return (depth ? `[${v.name}: ${v.message}]` : `${v.name}: ${v.message}`) + cause; }
  if (v instanceof BaseDate) return isNaN(v) ? 'Invalid Date' : v.toISOString();
  if (v instanceof RegExp) return String(v);
  if (v instanceof Promise) return 'Promise { … }';
  const deep = depth > 3, more = [...seenBy, v], sub = x => inspect(x, depth + 1, more), cls = v.constructor && v.constructor !== Object && v.constructor !== Array ? v.constructor.name : '';
  let open = '{', close = '}', items, head = Object.getPrototypeOf(v) === null ? '[Object: null prototype] ' : cls ? cls + ' ' : '';
  if (Array.isArray(v) || ArrayBuffer.isView(v)) { if (deep) return '[Array]'; open = '['; close = ']'; head = cls ? `${cls}(${v.length}) ` : ''; items = []; for (let i = 0; i < Math.min(v.length, 100); i++) items.push(i in v ? sub(v[i]) : '<empty>'); if (v.length > 100) items.push(`… ${v.length - 100} more`); }
  else if (deep) return `[${cls || 'Object'}]`;
  else if (v instanceof Map) { head = `Map(${v.size}) `; items = [...v].map(([k, x]) => `${sub(k)} => ${sub(x)}`); }
  else if (v instanceof Set) { head = `Set(${v.size}) `; items = [...v].map(sub); }
  else items = Reflect.ownKeys(v).filter(k => Object.prototype.propertyIsEnumerable.call(v, k)).map(k => { const d = Object.getOwnPropertyDescriptor(v, k); return `${typeof k === 'symbol' ? `[${String(k)}]` : /^[A-Za-z_$][\w$]*$/.test(k) ? k : "'" + k + "'"}: ${d.get ? '[Getter]' : sub(v[k])}`; });
  if (!items.length) return head + open + close;
  const one = `${head}${open} ${items.join(', ')} ${close}`;
  return one.length <= 72 && !one.includes('\n') ? one : `${head}${open}\n${items.map(i => '  ' + i.replace(/\n/g, '\n  ')).join(',\n')}\n${close}`;
}

// ---- test and expect
export function same(a, b) {
  if (Object.is(a, b)) return true;
  if (typeof a !== 'object' || typeof b !== 'object' || !a || !b) return false;
  if (Array.isArray(a) !== Array.isArray(b)) return false;
  if (a instanceof BaseDate && b instanceof BaseDate) return +a === +b;
  if (a instanceof Error && b instanceof Error) return a.name === b.name && a.message === b.message;
  if (a instanceof Map && b instanceof Map) return a.size === b.size && [...a].every(([k, v]) => b.has(k) && same(v, b.get(k)));
  if (a instanceof Set && b instanceof Set) return a.size === b.size && [...a].every(v => b.has(v) || [...b].some(w => same(v, w)));
  const ka = Object.keys(a).filter(k => a[k] !== undefined), kb = Object.keys(b).filter(k => b[k] !== undefined);
  return ka.length === kb.length && ka.every(k => same(a[k], b[k]));
}
class ExpectError extends Error { constructor(m) { super(m); this.name = 'ExpectError'; } }
function expecting(value) {
  const i = x => inspect(x, 1);
  const threw = v => { if (typeof v !== 'function') throw new ExpectError(`toThrow wants a function to call: expect(() => …), and got ${i(v)}`); try { v(); } catch (e) { return { e }; } return null; };
  const fits = (e, w) => w === undefined ? true : typeof w === 'function' ? e instanceof w : w instanceof RegExp ? w.test(e && e.message) : String(e && e.message).includes(w);
  const M = {
    toBe: (v, w) => [Object.is(v, w), `${i(w)}${same(v, w) && !Object.is(v, w) ? ' itself, not one that looks the same (toEqual compares what is inside)' : ''}`],
    toEqual: (v, w) => [same(v, w), i(w)], toBeCloseTo: (v, w, d = 2) => [Math.abs(v - w) < 10 ** -d / 2, `about ${w}`],
    toContain: (v, w) => [typeof v === 'string' ? v.includes(w) : [...v].includes(w), `something with ${i(w)} in it`], toHaveLength: (v, n) => [v != null && v.length === n, `a length of ${n}`],
    toMatch: (v, w) => [w instanceof RegExp ? w.test(v) : String(v).includes(w), `something like ${i(w)}`], toBeInstanceOf: (v, w) => [v instanceof w, `a ${w.name}`],
    toBeGreaterThan: (v, n) => [v > n, `more than ${n}`], toBeLessThan: (v, n) => [v < n, `less than ${n}`], toBeDefined: v => [v !== undefined, 'something'], toBeUndefined: v => [v === undefined, 'undefined'],
    toBeNull: v => [v === null, 'null'], toBeTruthy: v => [!!v, 'something that counts as true'], toBeFalsy: v => [!v, 'something that counts as false'],
    toThrow: (v, w, _, rejected) => { const t = rejected ? { e: v } : threw(v); return [!!t && fits(t.e, w), w === undefined ? 'an error' : `an error like ${typeof w === 'function' ? w.name : i(w)}`, t ? i(t.e) : 'no error at all']; },
  };
  const judge = (k, not, v, a, rejected) => { const [ok, want, got] = M[k](v, a[0], a[1], rejected); if (ok === not) throw new ExpectError(`expected ${not ? 'anything but ' : ''}${want}, got ${got || i(v)}`); };
  const plain = not => Object.fromEntries(Object.keys(M).map(k => [k, (...a) => judge(k, not, value, a)]));
  const later = (want, not) => Object.fromEntries(Object.keys(M).map(k => [k, async (...a) => {
    let v, bad = false; try { v = await (typeof value === 'function' ? value() : value); } catch (e) { bad = true; v = e; }
    if (bad !== (want === 'rejects')) throw new ExpectError(bad ? `expected the promise to be kept, but it was rejected with ${i(v)}` : `expected the promise to be rejected, but it was kept with ${i(v)}`);
    judge(k, not, v, a, bad); }]));
  return { ...plain(false), not: plain(true), resolves: { ...later('resolves', false), not: later('resolves', true) }, rejects: { ...later('rejects', false), not: later('rejects', true) } };
}

// ---- promises that were rejected while nobody listened
let live = null, watching = false;
function watch() {
  if (watching) return; watching = true;
  const saw = reason => { if (reason instanceof Stopped) return true; if (!live) return false; live(reason); return true; };
  if (typeof process === 'object' && process.on && typeof window === 'undefined') process.on('unhandledRejection', r => { if (!saw(r)) throw r; });
  else if (globalThis.addEventListener) globalThis.addEventListener('unhandledrejection', e => { if (saw(e.reason)) { e.preventDefault(); e.stopImmediatePropagation(); } }, true);
}

const GONE = ['window', 'self', 'document', 'location', 'navigator', 'localStorage', 'sessionStorage', 'indexedDB', 'fetch', 'XMLHttpRequest', 'WebSocket', 'EventSource', 'Worker', 'alert', 'confirm', 'prompt', 'process', 'Buffer', 'webkit', 'WW_API', 'top', 'parent', 'history', 'name', 'status', 'event', 'setImmediate'];
let runs = 0;
const FAR = 5000;                 // every file starts this many lines further on, so that a line alone says which file it was

async function execute(entry, hidden, files, o, stop) {
  watch();
  const maps = {}, tag = 'ww' + ++runs + '/', tests = [], printed = [], limit = (o.seconds || 3) * 1000, clock = new Clock(o), done = {};
  let ticks = 0, deadline = performance.now() + limit, dead = null, over = false, probes = {}, threw = null;
  const kill = why => { dead = dead || new Stopped(why); return dead; };
  const tick = () => {
    if (over) return;
    if (dead) throw dead;
    if (++ticks > 4e7) throw kill('loop');
    if ((ticks & 1023) === 0 && performance.now() > deadline) throw kill('loop');
  };
  stop.now = () => kill('stopped');
  const print = (...a) => { if (printed.length < 2000) printed.push(...a.map(x => inspect(x)).join(' ').split('\n')); else if (printed.length === 2000) printed.push('… and more: only the first 2000 lines are kept'); };
  const table = v => { const rows = v && typeof v === 'object' ? Object.entries(v) : null; if (!rows || !rows.length) return print(v); const cols = [...new Set(rows.flatMap(([, r]) => r && typeof r === 'object' ? Object.keys(r) : ['value']))], all = [['', ...cols], ...rows.map(([k, r]) => [k, ...cols.map(c => r && typeof r === 'object' ? c in r ? inspect(r[c], 1) : '' : inspect(r, 1))])], w = all[0].map((_, i) => Math.max(...all.map(r => r[i].length))); print(all.map(r => r.map((c, i) => c.padEnd(w[i])).join('  ').trimEnd()).join('\n')); };
  const FakeDate = clock.real ? BaseDate : class Date extends BaseDate { constructor(...a) { if (a.length) super(...a); else super(START + clock.now); } static now() { return START + Math.round(clock.now); } };
  const Signal = globalThis.AbortSignal && new Proxy(globalThis.AbortSignal, { get: (t, k) => k === 'timeout' ? ms => { const c = new AbortController(); clock.set(() => c.abort(new DOMException('The operation was aborted due to timeout', 'TimeoutError')), ms, []); return c.signal; } : typeof t[k] === 'function' && k !== 'prototype' ? t[k].bind(t) : t[k] });
  let seed = (o.seed || 0) >>> 0; const math = o.seed == null ? Math : Object.create(Math, { random: { value: () => { seed = seed + 0x6D2B79F5 >>> 0; let t = seed; t = Math.imul(t ^ t >>> 15, t | 1); t ^= t + Math.imul(t ^ t >>> 7, t | 61); return ((t ^ t >>> 14) >>> 0) / 4294967296; } } });
  const extra = typeof o.globals === 'function' ? o.globals({ now: () => clock.t, setTimeout: (f, ms, ...a) => clock.set(f, ms, a), clearTimeout: id => clock.clear(id), sleep: ms => new Promise(r => clock.set(r, ms, [])), print }) : o.globals || {};
  const G = {
    console: { log: print, info: print, debug: print, warn: print, error: print, table }, setTimeout: (f, ms, ...a) => clock.set(f, ms, a), setInterval: (f, ms, ...a) => clock.set(f, ms, a, true),
    clearTimeout: id => clock.clear(id), clearInterval: id => clock.clear(id), performance: { now: () => clock.now }, Date: FakeDate, AbortSignal: Signal, Math: math,
    test: (name, run) => { tests.push({ name: String(name), run }); }, expect: expecting, ...extra,
  };
  const sandbox = Object.assign(Object.create(null), { Object, Array, JSON, Math: math, Promise, Map, Set, Error, Number, String, Boolean, Symbol }, G); G.globalThis = sandbox;
  const outer = ['exports', 'require', 'module', '__tick', '__import', '__meta', '__probe', ...new Set([...Object.keys(G), ...GONE])];
  const need = (spec, from) => { const f = resolve(spec, from, files); if (!f) throw Object.assign(new Error(`Cannot find module '${spec}' imported from ${from}`), { code: 'ERR_MODULE_NOT_FOUND' }); return f; };
  function load(name) {
    if (done[name]) return done[name].ready;
    const m = done[name] = { exports: {}, ready: null };
    return m.ready = (async () => {
      if (/\.json$/.test(name)) { const j = JSON.parse(files[name]); m.exports = { __esModule: true, default: j, ...j }; return m; }
      const first = name === entry && o.probe ? `__probe({ ${Object.entries(o.probe).map(([k, e]) => `${JSON.stringify(k)}: async () => (${e.replace(/\s*\n\s*/g, ' ')})`).join(', ')} }); ` : '', source = files[name];
      const out = ts.transpileModule(first + source, { fileName: '/' + name.replace(/\.js$/, '.ts'), transformers: { before: [guard] }, compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.CommonJS, esModuleInterop: true, sourceMap: true, experimentalDecorators: !!now.options.experimentalDecorators, verbatimModuleSyntax: false } });
      const base = FAR * Object.keys(maps).length; maps[tag + name] = { rows: decodeMap(out.sourceMapText), first: first.length, base, name };
      for (const i of ts.preProcessFile(source).importedFiles) { const f = resolve(i.fileName, name, files); if (f && new RegExp(`require\\((["'])${i.fileName.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\1\\)`).test(out.outputText)) { const d = done[f]; if (!d || d.over) await load(f); else if (!cycle(f, name)) await d.ready; } }
      const js = out.outputText.replace(/\/\/# sourceMappingURL.*\s*$/, ''), run = (0, eval)(`${'\n'.repeat(base)}(function (${outer.join(', ')}) { "use strict"; return (async () => { ${js}\n})(); })\n//# sourceURL=${tag}${name}`);
      const module = { exports: m.exports }, given = { exports: m.exports, module, __tick: tick, __meta: { url: 'file:///' + name }, __probe: p => { probes = p; }, __import: async s => { const d = await load(need(String(s), name)); return d.exports; }, require: s => done[need(s, name)].exports, ...G };
      await run(...outer.map(k => given[k]));
      m.exports = module.exports; m.over = true; return m;
    })();
  }
  const deps = f => ts.preProcessFile(files[f] || '').importedFiles.map(i => resolve(i.fileName, f, files)).filter(Boolean);
  const cycle = (from, to, past = new Set()) => from === to || !past.has(from) && (past.add(from), deps(from).some(d => cycle(d, to, past)));

  /** where in the learner's files an error was made */
  const where = e => {
    const back = (map, at, col) => {
      const row = map.rows[at - 1 - map.base] || []; let best = row[0]; for (const p of row) if (p[0] <= col - 1) best = p;
      return best && { line: best[1], file: map.name, col: best[1] === 1 ? Math.max(1, best[2] - map.first) : best[2] };
    };
    for (const l of String(e && e.stack || '').split('\n')) { const m = /(ww\d+\/[^:)\s]+):(\d+):(\d+)/.exec(l), w = m && maps[m[1]] && back(maps[m[1]], +m[2], +m[3]); if (w) return w; }
    if (e instanceof Error && e.line && !e.sourceURL) { const map = Object.values(maps).find(m => e.line > m.base && e.line <= m.base + FAR); return map && back(map, e.line, e.column || 1) || {}; }      // WebKit: a line, no name
    return {};
  };
  const fault = (e, floating) => { if (threw || e instanceof Stopped) return; threw = { name: e && e.name || typeof e, message: e instanceof Error || e && e.message ? String(e.message) : inspect(e, 1), floating: !!floating, ...where(e) }; };
  live = r => fault(r, true);
  /** lets the program live until `p` is settled (and, with all, until its timers are done) */
  const drive = async (p, all) => {
    let settled = false, idle = 0; p.then(() => { settled = true; }, () => { settled = true; });
    while (true) {
      await turn();
      if (dead) return 'dead';
      if (performance.now() > deadline && !clock.real) { kill('loop'); return 'dead'; }
      if (settled && (!all || threw && !clock.real)) return 'done';
      if (clock.t > (o.until || 120000) || clock.real && performance.now() > deadline) { kill('until'); return 'dead'; }
      let fired; try { fired = await clock.next(); } catch (e) { if (e instanceof Stopped) return 'dead'; fault(e); fired = true; }
      if (!fired) { if (settled) return 'done'; if (++idle > 20) { await new Promise(r => realTimeout(r, 1)); if (idle > 40) return 'stuck'; } } else idle = 0;
    }
  };
  const guarded = async (p, all) => { let r; p.catch(() => {}); const how = await drive(p, all); if (how === 'done') try { r = { v: await p }; } catch (e) { r = { e }; } return { how, ...r }; };

  const res = { values: {}, probeErrors: {}, tests: [] };
  const main = await guarded(load(entry), true);
  if (main.e !== undefined) fault(main.e);
  if (main.how === 'stuck') threw = { name: 'Unsettled', message: 'it is waiting for a promise that nothing will ever settle', ...{} };
  if (!dead && !threw) for (const f of hidden) { const t = await guarded(load(f), false); if (t.e !== undefined) { fault(t.e); break; } }
  if (!dead) for (const t of tests) {
    clock.timers = []; const keep = threw; threw = null; deadline = performance.now() + limit;
    const r = await guarded((async () => t.run())(), false); await turn();
    const why = dead ? 'it never ended' : r.how === 'stuck' ? 'it waits for a promise that nothing settles' : r.e !== undefined ? (r.e instanceof ExpectError ? r.e.message : inspect(r.e)) : threw ? `${threw.name}: ${threw.message}` : '';
    res.tests.push({ name: t.name, ok: !why, why, ...(r.e !== undefined ? { line: where(r.e).line } : {}) }); threw = keep;
    if (dead) { if (dead.message === 'stopped') break; dead = null; ticks = 0; }
  }
  if (!dead || dead.message !== 'stopped') {
    const was = dead, keep = threw;
    for (const k of Object.keys(o.probe || {})) {
      dead = null; ticks = 0; deadline = performance.now() + limit; clock.timers = [];
      if (!probes[k]) { res.probeErrors[k] = 'the program never started'; continue; }
      const r = await guarded(probes[k](), false);
      if (r.how === 'done' && !('e' in r)) res.values[k] = r.v; else res.probeErrors[k] = r.how === 'dead' ? 'it never ended' : r.how === 'stuck' ? 'it waits for a promise that nothing settles' : `${r.e && r.e.name || 'Error'}: ${r.e && r.e.message || inspect(r.e, 1)}`;
    }
    dead = was; threw = keep;
  }
  await turn(); over = !dead; live = null; clock.timers = [];
  return { ...res, printed, threw, dead: dead && dead.message, clock: clock.t };
}

// ---------------------------------------------------------------- all of it

let line = Promise.resolve();
/** check, translate and run; one at a time */
export function typescript(code, o = {}, stop = {}) { const p = line.then(() => whole(code, o, stop)); line = p.catch(() => {}); return p; }

const TELL = {
  TypeError: 'A value wasn\'t what the code needed it to be: undefined, or not a function.', ReferenceError: 'A name was used that isn\'t there, or not there yet.', RangeError: 'Too deep or too big: a function that keeps calling itself needs a case where it stops.',
  Unsettled: 'Somewhere an await is waiting for a resolve() that is never called.',
};
async function whole(code, o, stop) {
  await loadTypescript();
  const t0 = performance.now(), c = checkNow(code, o), { main, entry, files, hidden } = c, errors = c.errors;
  const r = { ok: true, output: '', printed: [], error: undefined, errors, values: {}, probeErrors: {}, typeOf: c.typeOf, typeErrors: {}, js: '', emitted: {}, tests: [], passed: 0, failed: 0, testErrors: [], threw: null, timedOut: false, version: ts.version, code };
  r.inferred = { ...c.typeOf };
  if (!c.syntax) {
    for (const f of Object.keys(files)) if (/\.[mc]?ts$/.test(f) && !/\.d\.[mc]?ts$/.test(f) && !f.startsWith('node_modules/')) for (const e of service.getEmitOutput('/' + f, false, true).outputFiles) if (!/\.map$/.test(e.name)) r.emitted[plainName(e.name)] = e.text;
    r.js = r.emitted[entry.replace(/\.([mc]?)ts$/, '.$1js')] || '';
    if (Object.keys(hidden).length) r.testErrors = diagnose(Object.keys(hidden)).errors;
    const a = asked(o.types, entry); Object.assign(r.typeOf, a.typeOf); r.typeErrors = a.typeErrors;
  }
  r.ms = { check: performance.now() - t0 };
  const want = o.expectErrors, codes = errors.map(e => e.code);
  const fine = want === undefined || want === false ? !errors.length : want === true ? errors.length > 0 && !c.syntax : typeof want === 'number' ? errors.length === want : want.length === codes.length && [...want].sort().join() === [...codes].sort().join();
  const blocked = c.syntax || !(entry in files) || now.options.noEmitOnError && errors.length;
  if (!blocked && o.run !== false) {
    const t1 = performance.now(), x = await execute(entry, Object.keys(hidden), now.files, o, stop); r.ms.run = performance.now() - t1; r.took = x.clock;
    Object.assign(r, { printed: x.printed, values: x.values, probeErrors: x.probeErrors, tests: x.tests, threw: x.threw }); r.passed = x.tests.filter(t => t.ok).length; r.failed = x.tests.length - r.passed;
    r.output = x.printed.join('\n'); r.timedOut = !!x.dead && x.dead !== 'stopped'; r.stopped = x.dead === 'stopped'; r.dead = x.dead;
  }
  const say = [];
  if (errors.length && !fine || c.syntax) { const e = errors[0]; say.push(`${e.file}:${e.line}:${e.col} ${e.code}: ${e.message}${e.plain ? '\n  ' + e.plain : ''}${errors.length > 1 ? `\n  (and ${errors.length - 1} more)` : ''}`); if (e.file === main) r.line = e.line; }
  else if (!fine) say.push(typeof want === 'number' ? `this step expects ${want} type error${want === 1 ? '' : 's'}, and there ${errors.length === 1 ? 'is 1' : 'are ' + errors.length}` : 'this step expects type errors, and there are other ones, or none');
  if (r.threw) { const t = r.threw, at = t.line ? ` (${t.file && t.file !== main ? t.file + ' ' : ''}line ${t.line})` : ''; say.push(`${t.floating ? 'a promise was rejected and nobody caught it: ' : ''}${t.name === 'Unsettled' ? '' : t.name + ': '}${t.message}${at}${TELL[t.name] ? '\n  ' + TELL[t.name] : ''}`); if (t.line && t.file === main && r.line === undefined) r.line = t.line; }
  if (r.dead === 'loop') say.push('it was still running when its time was up, so it was stopped: is there a loop that never ends?');
  if (r.dead === 'until') say.push('it never finished by itself, so it was stopped: is there a setInterval that nobody clears, or a loop that always waits again?');
  if (r.dead === 'stopped') say.push('stopped');
  if (r.failed) say.push(`${r.failed} of ${r.tests.length} tests failed`);
  if (blocked && !errors.length) say.push(`there is no ${entry} to run`);
  if (say.length) { r.ok = false; r.error = say.join('\n'); }
  const mine = new Map(); for (const e of errors) if (e.file === main) mine.set(e.line, (mine.has(e.line) ? mine.get(e.line) + '\n' : '') + `${e.code}: ${e.message}`);
  r.lines = [...mine];
  return r;
}

// ---------------------------------------------------------------- the bench: the type under the caret, the problems, the tests, the types, the JavaScript

const CSS = `
.tsb-h { display: flex; justify-content: space-between; padding: 9px 14px 5px; font: 400 10.5px var(--mono); color: var(--dim); }
.tsb-caret { padding: 0 14px 10px; min-height: 48px; border-bottom: 1px solid var(--rule); font: 400 12.5px/1.5 var(--mono); white-space: pre-wrap; overflow-wrap: anywhere; } .tsb-caret small { display: block; color: var(--faint); font: 400 11px var(--mono); }
.tsb-errs { border-bottom: 1px solid var(--rule); padding-bottom: 6px; } .tsb-err { display: grid; grid-template-columns: 62px minmax(0, 1fr); gap: 0 10px; padding: 5px 14px 7px; cursor: pointer; } .tsb-err:hover { background: var(--veil); }
.tsb-err b { font: 400 11px/19px var(--mono); color: var(--bad); } .tsb-err.fine b { color: var(--orange); } .tsb-err code { display: block; padding: 0; background: none; font: 400 12px/19px var(--mono); white-space: pre-wrap; overflow-wrap: anywhere; } .tsb-err code i { font-style: normal; color: var(--dim); } .tsb-err p { margin: 2px 0 0; font: 400 13px/1.45 var(--sans); color: var(--text); }
.tsb-types { width: 100%; border-collapse: collapse; font: 400 12px/1.5 var(--mono); } .tsb-types td { padding: 3px 14px 3px 0; vertical-align: top; border-bottom: 1px solid var(--rule); overflow-wrap: anywhere; } .tsb-types td:first-child { padding-left: 14px; width: 1%; white-space: nowrap; color: var(--dim); }
.tsb-js { margin: 0; padding: 4px 14px 12px; overflow: auto; font: 400 12px/1.5 var(--mono); border-bottom: 1px solid var(--rule); } .tsb-more { background: none; border: 0; padding: 0; color: var(--dim); font: inherit; cursor: pointer; } .tsb-more:hover { color: var(--orange); }
.tsb-note { padding: 14px; font: 400 11px var(--mono); color: var(--orange); }
`;
export function typescriptBench(base = {}) {
  return (el, ww, ctx) => {
    const { h } = ww;
    if (!document.getElementById('tsb-css')) document.head.append(h('style', { id: 'tsb-css' }, CSS));
    const tabs = h('div', { class: 'py-tabs' }), file = h('pre', { class: 'py-file' }), caret = h('div', { class: 'tsb-caret' }), caretBox = h('div', {}, h('div', { class: 'tsb-h' }, 'the type under your cursor'), caret);
    const errs = h('div', {}), tests = h('div', {}), figs = h('div', {}), types = h('div', {}), js = h('div', {}), note = h('div', { class: 'tsb-note' }), foot = h('div', { class: 'py-foot' });
    el.replaceChildren(h('div', { class: 'py' }, tabs, file, note, caretBox, errs, tests, figs, types, js, h('div', { class: 'py-stage' }), foot));
    let step = {}, open = null, showJs = false, emitted = {}, timer = 0, halt = {}, gone = false, stopFig = null, painter = null;
    const opts = () => stepOptions(step, base);
    const box = () => { const l = el.closest('.lesson'), t = l && l.querySelector('.ed-text'); return t || null; };
    const coloured = (tag, cls, text, lang = 'ts') => painter ? h(tag, { class: cls, html: painter(text, lang) }) : h(tag, { class: cls }, text);
    const paintTabs = () => {
      const files = opts().files, names = Object.keys(files);
      tabs.style.display = names.length ? '' : 'none';
      tabs.replaceChildren(h('span', {}, 'also here'), ...names.map(n => h('button', { class: 'btn ghost small' + (n === open ? ' on' : ''), onclick: () => { open = open === n ? null : n; paintTabs(); } }, n.replace(/^node_modules\//, '…/'))));
      file.style.display = open ? '' : 'none';
      if (open) { if (painter) file.innerHTML = painter(files[open], /json$/.test(open) ? 'json' : 'ts'); else file.textContent = files[open]; }
    };
    const goTo = e => { const t = box(), main = opts().main || 'main.ts'; if (e.file !== main) { open = e.file; return paintTabs(); } if (!t) return; const at = t.value.split('\n').slice(0, e.line - 1).join('\n').length + (e.line > 1 ? 1 : 0) + e.col - 1; t.focus(); t.setSelectionRange(at, at); under(); };
    const paintErrs = list => {
      const fine = !!opts().expectErrors, main = opts().main || 'main.ts';
      errs.replaceChildren(...(list.length ? [h('div', { class: 'tsb-errs' }, h('div', { class: 'tsb-h' }, h('span', {}, list.length === 1 ? '1 problem' : list.length + ' problems'), h('span', {}, 'found without running it')), list.slice(0, 12).map(e =>
        h('div', { class: 'tsb-err' + (fine ? ' fine' : ''), onclick: () => goTo(e) }, h('b', {}, e.file === main ? 'line ' + e.line : `${e.file.split('/').pop()}:${e.line}`), h('div', {}, h('code', {}, h('i', {}, e.code + ' '), e.message), e.plain ? h('p', {}, e.plain) : null))))] : []));
    };
    const paintTypes = t => {
      const rows = Object.entries(t).slice(0, 16);
      types.replaceChildren(...(rows.length ? [h('div', { class: 'tsb-h' }, h('span', {}, 'what the compiler knows')), h('table', { class: 'tsb-types' }, rows.map(([n, v]) => h('tr', {}, h('td', {}, n), coloured('td', '', v.length > 400 ? v.slice(0, 400) + ' …' : v))))] : []));
    };
    const paintJs = () => {
      const list = Object.entries(emitted);
      js.replaceChildren(...(list.length ? [h('div', { class: 'tsb-h' }, h('button', { class: 'tsb-more', onclick: () => { showJs = !showJs; paintJs(); } }, (showJs ? '− ' : '+ ') + 'the JavaScript it became')), ...(showJs ? list.flatMap(([n, t]) => [list.length > 1 ? h('div', { class: 'tsb-h' }, n) : null, coloured('pre', 'tsb-js', t.trimEnd() || '(nothing: it was all types)')]) : [])] : []));
    };
    const under = () => {
      const t = box(); if (!ts || !t || gone) return;
      let q = null; try { q = typeAt(t.value, t.selectionStart, opts()); } catch (e) {}
      caret.replaceChildren(...(q ? [coloured('span', '', q.text), q.docs ? h('small', {}, q.docs.split('\n')[0]) : null].filter(Boolean) : [h('small', {}, 'put the cursor on a name')]));
    };
    const look = () => { const t = box(); if (!ts || !t || gone) return; try { const c = checkNow(t.value, opts()); paintErrs(c.errors); paintTypes(c.typeOf); } catch (e) {} under(); };
    const later = ms => { clearTimeout(timer); timer = setTimeout(look, ms); };
    const onCaret = e => { if (e.target === box()) { clearTimeout(timer); timer = setTimeout(e.type === 'input' ? look : under, e.type === 'input' ? 350 : 60); } };
    const ROOT = document; for (const k of ['input', 'click', 'keyup']) ROOT.addEventListener(k, onCaret, true);
    const wake = async () => {
      if (ts) { note.style.display = 'none'; return; }
      note.style.display = ''; note.textContent = 'fetching the TypeScript compiler, once…';
      try { await loadTypescript(); note.style.display = 'none'; } catch (e) { note.textContent = 'the compiler didn\'t load: ' + e; }
    };
    import('../editor.js').then(m => { painter = m.paint; }, () => {});
    return {
      page: true,
      step(s) {
        step = s || {}; open = null; showJs = opts().show === 'js'; emitted = {}; stopFig && stopFig(); stopFig = null; figs.replaceChildren(); [errs, tests, types, js].forEach(x => x.replaceChildren()); foot.textContent = '';
        caretBox.style.display = s && s.code !== undefined || s && s.keep ? '' : 'none'; caret.replaceChildren(h('small', {}, 'put the cursor on a name')); paintTabs();
        if (step.fig) { if (typeof step.fig === 'function') { const f = step.fig(figs, ww, ctx); stopFig = typeof f === 'function' ? f : f && f.stop ? () => f.stop() : null; } else import('../fig.js').then(m => { if (gone) return; const f = m.figure(figs, step.fig); stopFig = () => f.stop(); }); }
        if (!globalThis.WIREWOOD_TEST || globalThis.WIREWOOD_SHOT) wake().then(() => later(0));
      },
      async run(code, s) {
        step = s || step; halt = {}; clearTimeout(timer); await wake();
        const r = await typescript(code, opts(), halt);
        if (!el.isConnected) return r;
        paintErrs(r.errors); paintTypes(r.typeOf === r.inferred ? r.typeOf : r.inferred); emitted = r.emitted; paintJs(); under();
        tests.replaceChildren(...(r.tests.length ? [h('div', { class: 'py-tests' }, r.tests.map(t => h('div', { class: t.ok ? 'ok' : 'no' }, h('i'), h('span', {}, t.name), t.ok ? null : h('small', {}, t.why))))] : []));
        foot.textContent = `TypeScript ${r.version}  checked in ${Math.round(r.ms.check)} ms${r.ms.run != null ? `, ran in ${Math.round(r.ms.run)} ms` : ''}${r.took ? ` (${(r.took / 1000).toFixed(2)} s on its own clock)` : ''}`;
        return r;
      },
      stop() { halt.now && halt.now(); },
      destroy() { gone = true; clearTimeout(timer); halt.now && halt.now(); stopFig && stopFig(); for (const k of ['input', 'click', 'keyup']) ROOT.removeEventListener(k, onCaret, true); },
    };
  };
}

// ---------------------------------------------------------------- for node tests

/** the options a step runs with, as the bench puts them together */
export const stepOptions = (step, base = {}) => { const s = step.ts || {}; return { ...base, ...s, files: { ...(base.files || {}), ...(s.files || {}) }, options: { ...(base.options || {}), ...(s.options || {}) } }; };
/** runs every solution on the named benches through its check: { ok, bad: ['lesson step 2: why'], easy: [steps the starting code already passes], slow } */
export async function checkTypescript(track, { benches = ['ts'], base = {}, only = '' } = {}) {
  const jobs = [], out = { ok: 0, bad: [], easy: [], slow: [] };
  for (const l of track.lessons || []) (l.steps || []).forEach((s, i, all) => { let from = s; for (let j = i; from.keep && from.code === undefined && j > 0;) from = all[--j]; jobs.push([`${l.id} step ${i + 1}`, s, s.bench ?? l.bench, s.code ?? (s.keep ? from.solution : undefined)]); });
  for (const p of track.puzzles || []) jobs.push([`puzzle ${p.id}`, p, p.bench, p.code]);
  for (const [name, s, bench, code] of jobs) {
    if (!benches.includes(bench) || !s.check || !name.includes(only)) continue;
    if (s.solution === undefined) { out.bad.push(`${name}: it has a check and no solution`); continue; }
    const judge = async c => { const r = await typescript(c, stepOptions(s, base)); let v; try { v = await s.check(r, { code: c, lesson: {}, track }); } catch (e) { v = 'the check broke: ' + (e.stack || e); } return { r, v }; };
    const t = performance.now(), a = await judge(s.solution), ms = performance.now() - t; if (ms > 1500) out.slow.push(`${name}: ${Math.round(ms)} ms`);
    if (a.v === true) out.ok++; else out.bad.push(`${name}: ${a.v}${a.r.error ? ' | ' + a.r.error : ''}`);
    if (code !== undefined) { const b = await judge(code); if (b.v === true) out.easy.push(name); else if (/^the check broke/.test(b.v)) out.bad.push(`${name}: on the starting code, ${b.v}`); else if (typeof b.v !== 'string') out.bad.push(`${name}: on the starting code, the check says ${b.v}, not a sentence`); }
  }
  return out;
}
