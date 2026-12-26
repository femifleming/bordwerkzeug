// typescript, chapter 2 (third part): files, packages, versions, settings.
import { T, ask, esc } from './kit.js';

const json = (r, name) => { try { return [JSON.parse(r.code)]; } catch (e) { return [null, `This isn't JSON yet: ${esc(String(e.message || e).split('\n')[0])}. Names and text need double quotes, and there is no comma after the last one.`]; } };
const setup = r => { const e = (r.errors || []).find(e => e.file === 'tsconfig.json'); return e ? `In tsconfig.json, line ${e.line}: ${esc(e.plain || e.message)}` : ''; };
const found = (r, codes) => codes.filter(c => !(r.errors || []).some(e => e.code === c));

const TEMPO = {
  'node_modules/tiny-tempo/package.json': '{\n  "name": "tiny-tempo",\n  "version": "1.4.2",\n  "type": "module",\n  "main": "index.js",\n  "types": "index.d.ts"\n}\n',
  'node_modules/tiny-tempo/index.d.ts': '/** how long one beat lasts, in milliseconds */\nexport declare function beatMs(bpm: number): number;\n\nexport interface Swing {\n  /** 0.5 is straight, 0.67 is a shuffle */\n  amount: number;\n}\n/** when the 8th notes of one beat begin, in milliseconds */\nexport default function eighths(bpm: number, swing?: Swing): number[];\n',
  'node_modules/tiny-tempo/index.js': 'export function beatMs(bpm) { return 60000 / bpm; }\nexport default function eighths(bpm, swing) {\n  return [0, Math.round(beatMs(bpm) * (swing ? swing.amount : 0.5))];\n}\n',
};

const modules = {
  id: 'modules', title: 'files and packages', minutes: 32,
  blurb: 'import and export, package.json, what a version number promises, and the lock file',
  steps: [
    {
      say: `<p>A program of any size is many files. Each file is a <b>module</b>: what you write in it belongs to that file, until you say
        <code>export</code>. Another file asks for it by name:</p>
        <pre>import { toMidi } from "./notes";</pre>
        <p><code>./</code> means "next to this file". What you don't export is nobody's business, so you can change it later
        without breaking anything. (You may see <code>./notes.js</code> or <code>./notes.ts</code> too: whether the ending is needed depends
        on the tool that loads the files.)</p>`,
      task: 'This is <code>notes.ts</code>. Look in the tab <code>main.ts</code> at what it needs, and export exactly that. The table stays private.',
      code: T`
const names = ["C", "D", "E", "F", "G", "A", "B"];
const steps = [0, 2, 4, 5, 7, 9, 11];

function toMidi(note: string): number {
  const i = names.indexOf(note[0]);
  const octave = Number(note.slice(1));
  return 12 * (octave + 1) + steps[i];
}

type Pitch = { note: string; midi: number };
`,
      ...ask({ ts: { main: 'notes.ts', entry: 'main.ts', files: { 'main.ts': 'import { toMidi } from "./notes";\nimport type { Pitch } from "./notes";\n\nconst tune: Pitch[] = ["E4", "G4", "C5"].map(note => ({\n  note, midi: toMidi(note),\n}));\nconsole.log(tune.map(p => p.midi));\n' } },
        values: [['(async () => Object.keys(await import("./notes")).sort())()', v => v.join() === 'toMidi' ? true : `The file gives away: ${v.join(', ') || 'nothing'}. Only <code>toMidi</code> (and the type) are needed.`]],
        out: r => /64/.test(r.output) ? true : 'main.ts should print 64, 67 and 72.' }),
      hints: ['Put <code>export</code> in front of <code>function</code> and of <code>type</code>.', '<code>import type</code> says: only for the checker. It disappears from the JavaScript.'],
      solution: T`
const names = ["C", "D", "E", "F", "G", "A", "B"];
const steps = [0, 2, 4, 5, 7, 9, 11];

export function toMidi(note: string): number {
  const i = names.indexOf(note[0]);
  const octave = Number(note.slice(1));
  return 12 * (octave + 1) + steps[i];
}

export type Pitch = { note: string; midi: number };
`,
    },
    {
      say: `<p>Code that somebody else wrote comes in <b>packages</b>. <code>npm install tiny-tempo</code> gets one from the public shelf, the
        <i>registry</i>, and puts it in the folder <code>node_modules</code>. You import it by its name, without <code>./</code>. (This one is made up, for
        this lesson.)</p>
        <p>A package written in JavaScript can bring its types in a <code>.d.ts</code> file: only declarations, no code. If it doesn't, look
        for a second package with the same name after <code>@types/</code>.</p>
        <p>One thing in a module may be its <b>default</b> export. It is imported without braces, and you choose the name.</p>`,
      task: 'Read <code>index.d.ts</code> in the tabs. Then print the length of a beat at 120, and the two 8th notes at 120 with a swing of 0.67.',
      code: T`
// import … from "tiny-tempo";

console.log("beat", 0);
console.log("eighths", []);
`,
      ...ask({ ts: { files: TEMPO }, out: r => !/^beat 500$/m.test(r.output) ? `The first line should be "beat 500". I see "${esc(r.printed[0] || '')}".` : /eighths \[\s*0, 335\s*\]/.test(r.output) ? true : `The second line should have 0 and 335 in it. I see "${esc(r.printed[1] || '')}".` }),
      hints: ['Both in one line: <code>import eighths, { beatMs } from "tiny-tempo";</code>', 'The swing is an object: <code>eighths(120, { amount: 0.67 })</code>'],
      solution: T`
import eighths, { beatMs } from "tiny-tempo";

console.log("beat", beatMs(120));
console.log("eighths", eighths(120, { amount: 0.67 }));
`,
    },
    {
      say: `<p>Every project has a <code>package.json</code>: its name, what it needs, and the commands that go with it.</p>
        <ul><li><code>"type": "module"</code>: files here use import and export.</li>
        <li><code>"scripts"</code>: <code>npm run check</code> runs the one called "check".</li>
        <li><code>"dependencies"</code>: needed when the program runs.</li>
        <li><code>"devDependencies"</code>: needed only by those who work on it, such as the compiler and the linter. Whoever installs your
        package doesn't get these.</li>
        <li><code>"private": true</code>: npm refuses to publish it. Good for everything that isn't meant for the shelf.</li></ul>`,
      task: 'Put this file in order: TypeScript is a tool for the makers, <code>tiny-tempo</code> is used by the program, add a script <code>check</code> that runs <code>tsc --noEmit</code>, and make sure it can\'t be published by accident.',
      lang: 'json',
      code: T`
{
  "name": "tape-count",
  "version": "0.1.0",
  "type": "module",
  "scripts": {
    "start": "node main.js"
  },
  "dependencies": {
    "typescript": "^5.9.0"
  },
  "devDependencies": {
    "tiny-tempo": "^1.4.0"
  }
}
`,
      ts: { main: 'package.json', run: false, files: { 'main.ts': 'import { beatMs } from "tiny-tempo";\nconsole.log(beatMs(96));\n', ...TEMPO } },
      check(r) {
        const [p, why] = json(r); if (!p) return why;
        const d = p.dependencies || {}, v = p.devDependencies || {};
        if (d.typescript || !v.typescript) return 'TypeScript is needed to make the program, not to run it: it goes under <code>devDependencies</code>.';
        if (!d['tiny-tempo'] || v['tiny-tempo']) return '<code>main.ts</code> imports tiny-tempo, so the running program needs it: under <code>dependencies</code>.';
        const c = (p.scripts || {}).check;
        if (!c) return 'There is no script called <code>check</code> yet.';
        if (!/\btsc\b.*--noEmit\b/.test(c)) return `The script "check" runs <code>${esc(c)}</code>. It should be <code>tsc --noEmit</code>.`;
        if (p.private !== true) return 'It can still be published. <code>"private": true</code>, without quotes around true.';
        return p.scripts.start && p.name && p.type === 'module' ? true : 'Something that was fine has disappeared: keep the name, the type and the start script.';
      },
      hints: ['Swap the two names under dependencies and devDependencies.', 'In <code>scripts</code>, a comma after the start line, then <code>"check": "tsc --noEmit"</code>. <code>--noEmit</code> means: only check, write no files.'],
      solution: T`
{
  "name": "tape-count",
  "version": "0.1.0",
  "private": true,
  "type": "module",
  "scripts": {
    "start": "node main.js",
    "check": "tsc --noEmit"
  },
  "dependencies": {
    "tiny-tempo": "^1.4.0"
  },
  "devDependencies": {
    "typescript": "^5.9.0"
  }
}
`,
    },
    {
      say: `<p>A version has three numbers, and they are a promise, called <b>semver</b>: <code>2.4.1</code> is <i>major</i>, <i>minor</i>,
        <i>patch</i>. A patch repairs, a minor adds, a major may break what you have.</p>
        <p>In package.json you give a range:</p>
        <ul><li><code>^2.4.1</code>: that or newer, as long as the first number that isn't 0 stays the same. So up to 3.0.0, but
        <code>^0.4.1</code> only up to 0.5.0: below 1, every minor may break things.</li>
        <li><code>~2.4.1</code>: that or newer, up to 2.5.0.</li>
        <li><code>2.4.1</code>: only that.</li></ul>`,
      task: 'Write <code>fits(version, range)</code> for these three kinds. Compare numbers, not text: 1.10.0 is newer than 1.9.0.',
      code: T`
type V = [major: number, minor: number, patch: number];
const parse = (s: string) => s.split(".").map(Number) as V;

function fits(version: string, range: string): boolean {
  return version === range;
}

for (const v of ["2.4.0", "2.4.9", "2.10.0", "3.0.0"]) {
  console.log(v, fits(v, "^2.4.1"), fits(v, "~2.4.1"));
}
`,
      ...ask({ values: [
        ['["2.4.0", "2.4.1", "2.4.9", "2.10.0", "3.0.0", "1.9.9"].map(v => fits(v, "^2.4.1"))', [false, true, true, true, false, false], '', '2.4.0, 2.4.1, 2.4.9, 2.10.0, 3.0.0 and 1.9.9 against ^2.4.1'],
        ['["2.4.0", "2.4.1", "2.4.12", "2.5.0", "3.4.1"].map(v => fits(v, "~2.4.1"))', [false, true, true, false, false], '', '2.4.0, 2.4.1, 2.4.12, 2.5.0 and 3.4.1 against ~2.4.1'],
        ['["0.4.0", "0.4.1", "0.4.7", "0.5.0", "1.0.0"].map(v => fits(v, "^0.4.1"))', [false, true, true, false, false], 'Below 1.0.0, the minor has to stay the same.', '0.4.0, 0.4.1, 0.4.7, 0.5.0 and 1.0.0 against ^0.4.1'],
        ['["0.0.3", "0.0.4"].map(v => fits(v, "^0.0.3"))', [true, false], 'The first number that isn\'t 0 is the patch here, so nothing may change.', '0.0.3 and 0.0.4 against ^0.0.3'],
        ['["1.2.3", "1.2.4"].map(v => fits(v, "1.2.3"))', [true, false], '', '1.2.3 and 1.2.4 against 1.2.3']] }),
      hints: ['First a function <code>atLeast(a: V, b: V)</code>: look at the first number that differs. All the same? Then yes.', 'Cut the sign off with <code>range.slice(1)</code>. For ~, major and minor must be equal.', 'For ^: find the first place that isn\'t 0 in the range. Everything up to and including that place must be equal.'],
      solution: T`
type V = [major: number, minor: number, patch: number];
const parse = (s: string) => s.split(".").map(Number) as V;

function atLeast(a: V, b: V) {
  for (let i = 0; i < 3; i++) {
    if (a[i] !== b[i]) return a[i] > b[i];
  }
  return true;
}

function fits(version: string, range: string): boolean {
  const sign = range[0];
  if (sign !== "^" && sign !== "~")
    return version === range;
  const v = parse(version), r = parse(range.slice(1));
  let keep = 2;                       // ~ keeps two places
  if (sign === "^") {
    const first = r.findIndex(n => n > 0);
    keep = first < 0 ? 3 : first + 1;
  }
  for (let i = 0; i < keep; i++)
    if (v[i] !== r[i]) return false;
  return atLeast(v, r);
}

for (const v of ["2.4.0", "2.4.9", "2.10.0", "3.0.0"]) {
  console.log(v, fits(v, "^2.4.1"), fits(v, "~2.4.1"));
}
`,
    },
    {
      say: `<p>A range leaves room. Install today and you get 1.4.2; a friend installs next month and gets 1.5.0, with a new bug in it. "It works
        here" is then true for one of you.</p>
        <p>So npm writes down what it really took, for every package and the packages those need, in <code>package-lock.json</code>. Put that
        file in git. As long as the lock fits the range, the same versions come back.</p>
        <p><code>npm ci</code> is the strict one, for a machine that builds and tests: it takes exactly the lock, and stops when lock and
        package.json don't agree.</p>`,
      task: 'Write <code>choose(range, shelf, locked)</code>. If the locked version fits, take that. Otherwise take the newest on the shelf that fits. If nothing does, <code>undefined</code>.',
      code: T`
import { fits, newer } from "./semver";

function choose(
  range: string, shelf: string[], locked?: string,
): string | undefined {
  return shelf[0];
}

const shelf = [
  "1.4.0", "1.4.2", "2.0.0", "1.10.0", "1.9.3",
];
console.log("today", choose("^1.4.0", shelf));
console.log("locked", choose("^1.4.0", shelf, "1.4.2"));
`,
      ...ask({ ts: { files: { 'semver.ts': SEMVER() } }, values: [
        ['choose("^1.4.0", shelf)', '1.10.0', 'The newest that fits. <code>newer(a, b)</code> compares as numbers.'], ['choose("^1.4.0", shelf, "1.4.2")', '1.4.2', 'The lock fits, so it wins, even if there is something newer.'],
        ['choose("^2.0.0", shelf, "1.4.2")', '2.0.0', 'Somebody raised the range: the old lock doesn\'t fit any more.'], ['choose("^3.0.0", shelf, "1.4.2")', undefined], ['choose("~1.4.0", shelf)', '1.4.2']] }),
      hints: ['Start with the lock: <code>if (locked &amp;&amp; fits(locked, range)) return locked;</code>', 'Then filter the shelf, and keep the newest with a loop or a reduce.'],
      solution: T`
import { fits, newer } from "./semver";

function choose(
  range: string, shelf: string[], locked?: string,
): string | undefined {
  if (locked && fits(locked, range)) return locked;
  let best: string | undefined;
  for (const v of shelf) {
    if (!fits(v, range)) continue;
    if (!best || newer(v, best)) best = v;
  }
  return best;
}

const shelf = [
  "1.4.0", "1.4.2", "2.0.0", "1.10.0", "1.9.3",
];
console.log("today", choose("^1.4.0", shelf));
console.log("locked", choose("^1.4.0", shelf, "1.4.2"));
`,
    },
    {
      say: `<p>You will run into two kinds of modules. JavaScript had none of its own for twenty years, so Node made one:
        <code>require("x")</code> and <code>module.exports</code>, called <b>CommonJS</b>. Later the language got <code>import</code> and
        <code>export</code>, called <b>ES modules</b>. New code uses those; a great many packages still are the old kind.</p>
        <p>The settings of this step make the compiler write CommonJS. Run it, and compare the two on the right.</p>
        <p>In Node, <code>.mjs</code> is always an ES module and <code>.cjs</code> always CommonJS; for <code>.js</code> the
        <code>"type"</code> in package.json decides. An ES module can import a CommonJS one. The other way around, <code>require</code> of an
        ES module works in recent versions (from 20.19 and 22.12), if that module has no <code>await</code> at its top.</p>`,
      code: T`
import { beatMs } from "tiny-tempo";

export const bar = (bpm: number) => 4 * beatMs(bpm);
console.log(bar(120));
`,
      ts: { files: TEMPO, options: { module: 'CommonJS' }, show: 'js' },
      quiz: {
        q: 'Node says: <code>Cannot use import statement outside a module</code>. What is going on?',
        options: ['The package isn\'t installed', 'The file is read as CommonJS: package.json has <code>"type": "commonjs"</code>, or the file ends in .cjs', 'import only works in browsers', 'The file imports something that isn\'t exported'],
        answer: 1, why: 'The words are right, and the file is being read by the old rules. Set <code>"type": "module"</code>, or call the file .mjs.',
        wrong: { 0: 'Then it would say that it cannot find the package.', 2: 'Node has had it for years. It just has to know which rules the file follows.', 3: 'Then it would name the thing that isn\'t exported.' },
      },
    },
    {
      say: `<p>There is a package for everything. Each one is also code by strangers that runs with your rights, brings packages of its own, and
        may stop being looked after.</p>`,
      quiz: {
        q: 'You need to pad numbers with zeros ("7" to "007"). There is a package for it. What do you do?',
        options: ['Install it: never write what exists', 'Copy its source into the project and forget where it came from', 'Use what the language has: <code>String(7).padStart(3, "0")</code>', 'Install it, and pin the exact version, so nothing can happen'],
        answer: 2, why: 'First the language, then the platform, then a package. For things that are hard to get right (time zones, encryption, a file format) a well-kept package is the better choice.',
        wrong: { 0: 'For one line, you take on an update to follow and a stranger to trust, for years.', 1: 'Copying can be fair, if the licence allows it. But then write down where it came from.', 3: 'Pinning helps against surprises. You still have the package.' },
      },
    },
  ],
  outro: 'A file exports what others need, package.json says what the project needs, and the lock says what it got. One file is left: the settings of the checker.',
};

function SEMVER() {
  return `type V = [number, number, number];
const parse = (s: string) => s.split(".").map(Number) as V;

/** is a newer than b? */
export function newer(a: string, b: string): boolean {
  const x = parse(a), y = parse(b);
  for (let i = 0; i < 3; i++) if (x[i] !== y[i]) return x[i] > y[i];
  return false;
}

/** your function from the last step */
export function fits(version: string, range: string): boolean {
  const sign = range[0];
  if (sign !== "^" && sign !== "~")
    return version === range;
  const v = parse(version), r = parse(range.slice(1));
  const first = r.findIndex(n => n > 0);
  const keep = sign === "~" ? 2 : first < 0 ? 3 : first + 1;
  for (let i = 0; i < keep; i++)
    if (v[i] !== r[i]) return false;
  return !newer(range.slice(1), version);
}
`;
}

const LOOSE = `interface Song { title: string; key?: string }

const songs: Song[] = [
  { title: "ferry", key: "Dm" },
  { title: "salt" },
];

function minor(song) {
  return song.kye.endsWith("m");
}

for (const s of songs) {
  console.log(s.title, s.key.toLowerCase());
}
`;
const CORNERS = `type Mode = "play" | "record" | "stop";

const takes = ["rain.wav", "ferry.wav"];
const third = takes[2];
console.log(third.toUpperCase());

function lamp(mode: Mode) {
  let colour = "grey";
  switch (mode) {
    case "record": colour = "red";
    case "play": colour = "green"; break;
  }
  return colour;
}

class Take {
  describe() { return "a take"; }
}
class Loop extends Take {
  describe() { return "a loop"; }
}

console.log(lamp("record"), new Loop().describe());
`;

const tsconfig = {
  id: 'tsconfig', title: 'the checker\'s settings', minutes: 30,
  blurb: 'tsconfig.json option by option, what gets built, and who checks what',
  steps: [
    {
      say: `<p>The settings live in <code>tsconfig.json</code>, next to package.json. The command <code>tsc</code> reads it. In this lesson that file
        is in your editor, and the program is in the other tab.</p>
        <p>Run it first. The checker finds nothing, and the program crashes. That is because one option is missing, the most important of them all:
        <code>"strict": true</code>. It is a bundle: undefined and null have to be dealt with, and a parameter whose type can't be worked out is an
        error instead of a silent <code>any</code>.</p>`,
      task: 'Turn on <code>strict</code>, so that the checker finds what is wrong in <code>main.ts</code>. (You don\'t have to repair it.)',
      lang: 'json',
      code: T`
{
  "compilerOptions": {
    "target": "ES2022"
  }
}
`,
      ts: { main: 'tsconfig.json', entry: 'main.ts', files: { 'main.ts': LOOSE }, expectErrors: true },
      check(r) {
        const s = setup(r); if (s) return s;
        const m = found(r, ['TS7006', 'TS18048']);
        return !m.length ? true : m.length === 2 ? 'The checker still finds nothing in <code>main.ts</code>. The options go inside <code>compilerOptions</code>.' : 'It finds one of the two problems. <code>strict</code> finds both.';
      },
      hints: ['A comma after the first option, and then <code>"strict": true</code>, without quotes around true.'],
      solution: T`
{
  "compilerOptions": {
    "target": "ES2022",
    "strict": true
  }
}
`,
    },
    {
      say: `<p>Some useful options aren't in the bundle, mostly because they would have lit up too many old projects. In a new one they cost little:</p>
        <ul><li><code>noUncheckedIndexedAccess</code>: <code>list[2]</code> may be undefined. It is, more often than you'd think.</li>
        <li><code>noFallthroughCasesInSwitch</code>: a case without <code>break</code> runs into the next.</li>
        <li><code>noImplicitOverride</code>: a method that replaces one from the class above has to say <code>override</code>.</li>
        <li><code>noUnusedLocals</code>: a variable that nobody reads. Many people leave this one to the linter.</li></ul>`,
      task: '<code>main.ts</code> has three problems that <code>strict</code> doesn\'t see. Look for them yourself first, then turn on what finds them.',
      lang: 'json',
      code: T`
{
  "compilerOptions": {
    "target": "ES2022",
    "strict": true
  }
}
`,
      ts: { main: 'tsconfig.json', entry: 'main.ts', files: { 'main.ts': CORNERS }, expectErrors: true },
      check(r) {
        const s = setup(r); if (s) return s;
        const m = found(r, ['TS18048', 'TS7029', 'TS4114']);
        if (!m.length) return true;
        return `${3 - m.length} of the 3 are found. Still hidden: ${m.map(c => ({ TS18048: 'a place in a list that may be empty (line 5)', TS7029: 'a red lamp that turns green (line 10)', TS4114: 'a method that quietly replaces another (line 20)' })[c]).join('; ')}.`;
      },
      hints: ['The first three of the list, each with <code>true</code>.'],
      solution: T`
{
  "compilerOptions": {
    "target": "ES2022",
    "strict": true,
    "noUncheckedIndexedAccess": true,
    "noFallthroughCasesInSwitch": true,
    "noImplicitOverride": true
  }
}
`,
    },
    {
      say: `<p>Other options are about what comes out:</p>
        <ul><li><code>target</code>: how modern the JavaScript may be. With an older one, the compiler rewrites newer syntax. It doesn't add
        functions that are missing there.</li>
        <li><code>module</code>: import and export, or require.</li>
        <li><code>declaration</code>: also write a <code>.d.ts</code> with the types, for a package that others will use.</li>
        <li><code>sourceMap</code>: a file that lets errors point at your TypeScript lines.</li>
        <li><code>outDir</code>: where it all goes, usually <code>dist</code>.</li>
        <li><code>noEmit</code>: write nothing, only check. For when another tool makes the JavaScript.</li></ul>`,
      task: 'This package must run in a browser that knows ES2019, and that is from before <code>?.</code> and <code>??</code>. And it needs a <code>.d.ts</code>. Set it up, and look at what comes out.',
      lang: 'json',
      code: T`
{
  "compilerOptions": {
    "strict": true,
    "target": "ES2022",
    "module": "ESNext"
  }
}
`,
      ts: { main: 'tsconfig.json', entry: 'main.ts', show: 'js', files: { 'main.ts': 'export interface Take { file: string; place?: { city: string } }\n\nexport function city(t: Take): string {\n  return t.place?.city ?? "unknown";\n}\nconsole.log(city({ file: "rain.wav" }));\n' } },
      check(r) {
        const s = setup(r); if (s) return s; if ((r.errors || []).length) return 'The checker has a problem now that wasn\'t there: ' + esc(r.errors[0].plain || r.errors[0].message);
        const js = r.emitted['main.js'] || r.js || '', dts = Object.keys(r.emitted).find(f => f.endsWith('.d.ts'));
        if (/\?\.|\?\?/.test(js)) return 'In the JavaScript there is still a <code>?.</code> or <code>??</code>. An older <code>target</code> has it rewritten.';
        if (!dts) return 'The JavaScript is right. There is no <code>.d.ts</code> yet: that option is called <code>declaration</code>.';
        return /export/.test(js) ? true : 'The browser wants import and export: leave <code>module</code> as it was.';
      },
      hints: ['<code>"target": "ES2019"</code> and <code>"declaration": true</code>'],
      solution: T`
{
  "compilerOptions": {
    "strict": true,
    "target": "ES2019",
    "module": "ESNext",
    "declaration": true
  }
}
`,
    },
    {
      say: `<p>Types are erased, and what is left is JavaScript. That is almost the whole truth. A few old things in TypeScript <i>make</i> code: an
        <code>enum</code>, a <code>namespace</code> with code in it, and the shortcut <code>constructor(readonly hz: number)</code>.</p>
        <p>Recent versions of Node run a <code>.ts</code> file directly: they replace the types with spaces, check nothing, and refuse
        the things that make code. The option <code>erasableSyntaxOnly</code> makes the checker refuse them too.</p>
        <p>Instead of an enum: an object that is frozen for the checker with <code>as const</code> ("exactly these values, readonly"), and a type
        that follows from it. Look at the JavaScript of both.</p>`,
      task: 'Rewrite this without <code>enum</code> and without the constructor shortcut. The last lines stay as they are.',
      code: T`
enum Wave { Sine = "sine", Saw = "saw" }

class Osc {
  constructor(readonly wave: Wave, readonly hz: number) {}
}

const a = new Osc(Wave.Saw, 110);
const b = new Osc("sine", 220);
console.log(a.wave, a.hz, b.wave);
`,
      ...ask({ ts: { options: { erasableSyntaxOnly: true }, show: 'js' }, values: [['[a.wave, a.hz, b.wave]', ['saw', 110, 'sine']]],
        types: [['type: Equal<`${Wave}`, "sine" | "saw">', 'true', 'The type <code>Wave</code> should be "sine" or "saw", and nothing else.'], ['new Osc("squre", 1)', (t, bad) => bad ? true : 'An oscillator with the wave "squre" is allowed. Give the parameter the type <code>Wave</code>.']] }),
      hints: ['<code>const Wave = { Sine: "sine", Saw: "saw" } as const;</code>', 'A type may have the same name as a value: <code>type Wave = (typeof Wave)[keyof typeof Wave];</code>, "the type of everything in it".', 'The class: two fields, <code>readonly wave: Wave;</code> and <code>readonly hz: number;</code>, filled in the constructor.'],
      solution: T`
const Wave = { Sine: "sine", Saw: "saw" } as const;
type Wave = (typeof Wave)[keyof typeof Wave];

class Osc {
  readonly wave: Wave;
  readonly hz: number;
  constructor(wave: Wave, hz: number) {
    this.wave = wave;
    this.hz = hz;
  }
}

const a = new Osc(Wave.Saw, 110);
const b = new Osc("sine", 220);
console.log(a.wave, a.hz, b.wave);
`,
    },
    {
      say: `<p>In a real project, several tools look at the same files, and each does one thing:</p>
        <ul><li><b>tsc</b> checks the types.</li>
        <li>A <b>bundler</b> (Vite, esbuild) makes the JavaScript, fast. It strips the types and <b>doesn't check them</b>.</li>
        <li>A <b>linter</b> (ESLint, with typescript-eslint) looks for habits that go wrong: a promise nobody waits for, a method without its
        dot.</li>
        <li>A <b>formatter</b> (Prettier) puts the spaces.</li></ul>
        <p>A linter turns code into a tree and walks through it. Write a rule yourself: a call of an async function whose promise isn't
        awaited.</p>`,
      task: 'Write <code>floating(node)</code>: the lines of all calls to an async function that stand loose, so not inside an <code>await</code>. The tree is a union, as you know them.',
      code: T`
type Node =
  | { kind: "call"; name: string; line: number }
  | { kind: "await"; of: Node }
  | { kind: "block"; body: Node[] };

const isAsync = new Set(["save", "send"]);

function floating(node: Node): number[] {
  return [];
}

const program: Node = { kind: "block", body: [
  { kind: "call", name: "print", line: 1 },
  { kind: "call", name: "save", line: 2 },
  { kind: "await",
    of: { kind: "call", name: "send", line: 3 } },
  { kind: "block", body: [
    { kind: "call", name: "send", line: 5 },
  ] },
] };
console.log("nobody waits on lines", floating(program));
`,
      ...ask({ values: [['floating(program)', [2, 5]], ['floating({ kind: "await", of: { kind: "call", name: "save", line: 1 } })', []], ['floating({ kind: "call", name: "print", line: 9 })', [], 'print isn\'t async.'], ['floating({ kind: "await", of: { kind: "block", body: [{ kind: "call", name: "save", line: 4 }] } })', [4], 'An await waits for what is directly in it. A block inside has to be walked through as well.', 'an await around a block with a loose save']] }),
      hints: ['A <code>switch (node.kind)</code>, and for a block: the answers of all its parts. <code>node.body.flatMap(floating)</code> is a map that joins the lists.', 'For an await: if there is a call directly in it, nothing is wrong. Otherwise go on with <code>floating(node.of)</code>.'],
      solution: T`
type Node =
  | { kind: "call"; name: string; line: number }
  | { kind: "await"; of: Node }
  | { kind: "block"; body: Node[] };

const isAsync = new Set(["save", "send"]);

function floating(node: Node): number[] {
  switch (node.kind) {
    case "call":
      return isAsync.has(node.name) ? [node.line] : [];
    case "await":
      if (node.of.kind === "call") return [];
      return floating(node.of);
    case "block": return node.body.flatMap(floating);
  }
}

const program: Node = { kind: "block", body: [
  { kind: "call", name: "print", line: 1 },
  { kind: "call", name: "save", line: 2 },
  { kind: "await",
    of: { kind: "call", name: "send", line: 3 } },
  { kind: "block", body: [
    { kind: "call", name: "send", line: 5 },
  ] },
] };
console.log("nobody waits on lines", floating(program));
`,
    },
    {
      say: `<p>The real rule is called <code>no-floating-promises</code>. It asks the TypeScript checker which calls give a promise, so it doesn't
        need a list of names.</p>`,
      quiz: {
        q: 'You get an old JavaScript project of 200 files that works, and you want types in it. How?',
        options: ['Rename everything to .ts, and write <code>any</code> until it is quiet', 'Rewrite it from scratch, with types from the start', 'Turn on <code>allowJs</code>, so both kinds live side by side, and move one file at a time, starting with those the others depend on', 'Leave <code>strict</code> off for good, so there are fewer complaints'],
        answer: 2, why: 'The program keeps working all the time, and every file you move gives something back at once. The ones everybody imports first, because their types help everywhere.',
        wrong: { 0: 'Then you have TypeScript that checks nothing, and nobody dares to touch the any\'s later.', 1: 'Months without anything that works, and all the old bugs were there for a reason you\'ll find out again.', 3: 'Without strict you miss the undefined errors, which are most of what you came for. Switch it on, file by file if you have to.' },
      },
    },
  ],
  outro: 'strict and a few extras, one tool to check, another to build. All of this stops at the edge of your program, though. Beyond it, nothing has a type.',
};

export default [modules, tsconfig];
