// typescript, chapter 2 (first part): generics, and types that are made out of other types.
import { T, ask } from './kit.js';

const generics = {
  id: 'generics', title: 'a gap to fill in later', minutes: 30,
  chapter: 'types that do work', chapterNote: 'types with gaps in them, programs that wait, projects with settings, and data from outside that nobody can trust yet',
  blurb: 'generics: one function for every type, without letting go of the type',
  steps: [
    {
      say: `<p>Here is a small useful function: the last item of a list. It works for any list. But what type does it give back? With
        <code>any</code> it works and tells you nothing: the title of the last song could be misspelled and nobody would know.</p>
        <p>What you want to say is: "whatever is in the list, that is what comes out". For that, a type needs a gap with a name:</p>
        <pre>function first&lt;T>(list: T[]): T { … }</pre>
        <p><code>&lt;T></code> after the name announces the gap. After that, <code>T</code> can be used like a type. This is a
        <b>generic</b> function. You call it as always, and the checker fills in the gap from what you hand it: with a list of
        numbers, T is <code>number</code>.</p>`,
      task: 'Make <code>last</code> generic, so that the checker finds the typo at the bottom. An empty list has no last item: let the return type say so.',
      code: T`
function last(list: any[]): any {
  return list[list.length - 1];
}

const songs = [
  { title: "ferry", bpm: 96 },
  { title: "salt", bpm: 120 },
];
console.log(last(songs)?.titel);
console.log(last([3, 5, 8]));
`,
      ...ask({ values: [['last([3, 5, 8])', 8], ['last([])', undefined]],
        types: [['last([1, 2])', 'number | undefined', 'The last of a list of numbers should be <code>number | undefined</code>: write <code>T | undefined</code> as the return type.'], ['last(["a"])', 'string | undefined', 'With a list of text, text should come out.']],
        out: r => r.printed[0] === 'salt' ? true : 'The first line should print the title of the last song.' }),
      hints: ['<code>function last&lt;T>(list: T[]): T | undefined</code>', '<code>?.</code> goes on only when there is something: <code>last(songs)?.title</code> is undefined for an empty list, and not a crash.'],
      solution: T`
function last<T>(list: T[]): T | undefined {
  return list[list.length - 1];
}

const songs = [
  { title: "ferry", bpm: 96 },
  { title: "salt", bpm: 120 },
];
console.log(last(songs)?.title);
console.log(last([3, 5, 8]));
`,
    },
    {
      say: `<p>There may be more than one gap. <code>map</code> is the best known example: it turns a list of A into a list of B, and the function
        you hand it says what B is.</p>
        <p>One more thing for this step: <code>[string, number]</code> is a <b>tuple</b>, a list with a fixed length where each place has its own
        type. Different from <code>(string | number)[]</code>, where any place can be either.</p>`,
      task: 'Write <code>pairs(a, b)</code>, which zips two lists together: <code>pairs(["C", "D"], [60, 62])</code> gives <code>[["C", 60], ["D", 62]]</code>. It stops at the shorter one. The type of the result should know which is which.',
      code: T`
function pairs(a, b) {
  return a.map((x, i) => [x, b[i]]);
}

for (const [name, midi] of pairs(["C", "D"], [60, 62])) {
  console.log(name.toLowerCase(), midi + 12);
}
`,
      ...ask({ values: [['pairs(["C", "D"], [60, 62])', [['C', 60], ['D', 62]]], ['pairs([1, 2, 3], ["a"])', [[1, 'a']], 'The second list is shorter here, and it should stop there.'], ['pairs(["a"], [1, 2, 3])', [['a', 1]]]],
        types: [['pairs(["C"], [60])', '[string, number][]', 'The result should be a list of tuples: <code>[A, B][]</code>.'], ['pairs([true], ["x"])', '[boolean, string][]', 'It should work for any two types.']] }),
      hints: ['<code>function pairs&lt;A, B>(a: A[], b: B[]): [A, B][]</code>', 'A loop is easiest: <code>const out: [A, B][] = [];</code>, then push <code>[a[i], b[i]]</code> while i is below <code>Math.min(a.length, b.length)</code>.'],
      solution: T`
function pairs<A, B>(a: A[], b: B[]): [A, B][] {
  const out: [A, B][] = [];
  const n = Math.min(a.length, b.length);
  for (let i = 0; i < n; i++) out.push([a[i], b[i]]);
  return out;
}

for (const [name, midi] of pairs(["C", "D"], [60, 62])) {
  console.log(name.toLowerCase(), midi + 12);
}
`,
    },
    {
      say: `<p>Types and classes can have gaps too. You have used one from the start: <code>number[]</code> is short for
        <code>Array&lt;number></code>. Two more that come with JavaScript:</p>
        <ul><li><code>Map&lt;K, V></code>: finds a V by its K. <code>m.set(k, v)</code>, <code>m.get(k)</code>, <code>m.has(k)</code>.</li>
        <li><code>Set&lt;T></code>: things that are in it or not, never twice.</li></ul>
        <p>An empty one can't be inferred from anything, so there you fill the gap yourself: <code>new Map&lt;string, number>()</code>.</p>`,
      task: 'An editor needs undo. Write a class <code>History&lt;T></code>: it starts with a value, <code>set(v)</code> changes it, <code>undo()</code> goes one back (and does nothing at the start), <code>now</code> is the current value.',
      code: T`
class History {
  constructor(public now) {}
}

const tempo = new History(96);
tempo.set(120);
tempo.set(130);
tempo.undo();
console.log(tempo.now);

const title = new History("untitled");
title.set("salt");
console.log(title.now.toUpperCase());
`,
      ...ask({ values: [['(() => { const h = new History("a"); h.set("b"); h.set("c"); const out = [h.now]; for (let i = 0; i < 4; i++) { h.undo(); out.push(h.now); } return out; })()', ['c', 'b', 'a', 'a', 'a'], '', 'a, then set b, set c, and undo four times'], ['(() => { const h = new History(1); h.set(2); h.undo(); h.set(3); h.undo(); return h.now; })()', 1, '', 'set 2, undo, set 3, undo'], ['(() => { const h = new History<number | null>(1); h.set(null); h.set(0); h.undo(); const a = h.now; h.undo(); return [a, h.now]; })()', [null, 1], 'Null and 0 are values like any other.', 'a history of 1, null, 0, undone twice']],
        types: [['new History(96).now', 'number', 'A history that starts with a number should have a number in <code>now</code>.'], ['type: Parameters<History<string>["set"]>[0]', 'string', 'In a <code>History&lt;string></code>, <code>set</code> should take text only.']] }),
      hints: ['<code>class History&lt;T> { constructor(public now: T) {} … }</code>. The T is known everywhere inside the class.', 'Keep the old values in a private list: <code>#past: T[] = [];</code>. <code>set</code> pushes the current one on it first.', '<code>pop()</code> takes the last item off a list. On an empty one it gives undefined, so ask for <code>this.#past.length</code> first.'],
      solution: T`
class History<T> {
  #past: T[] = [];
  constructor(public now: T) {}
  set(v: T) {
    this.#past.push(this.now);
    this.now = v;
  }
  undo() {
    if (this.#past.length === 0) return;
    this.now = this.#past.pop() as T;
  }
}

const tempo = new History(96);
tempo.set(120);
tempo.set(130);
tempo.undo();
console.log(tempo.now);

const title = new History("untitled");
title.set("salt");
console.log(title.now.toUpperCase());
`,
    },
    {
      say: `<p>"Any type" is sometimes too wide. The longest recording: that works for anything that has a length, whatever else it is.
        So put a condition on the gap:</p>
        <pre>&lt;T extends { seconds: number }></pre>
        <p>Read <code>extends</code> here as "that fits in". It is a <b>constraint</b>. Inside the function you may use
        <code>.seconds</code>, and what comes out is still the whole thing that went in, not just the part you asked for.</p>`,
      task: 'Finish <code>longest</code>. At the moment it forgets everything but the seconds, and so the title is lost.',
      code: T`
type Timed = { seconds: number };

function longest(list: Timed[]): Timed | undefined {
  let best = list[0];
  for (const x of list) {
    if (x.seconds > best.seconds) best = x;
  }
  return best;
}

const songs = [
  { title: "ferry", seconds: 210 },
  { title: "salt", seconds: 340 },
];
const tapes = [{ seconds: 60, place: "attic" }];

console.log(longest(songs)?.title);
console.log(longest(tapes)?.place);
`,
      ...ask({ values: [['longest([{ seconds: 1, n: "a" }, { seconds: 3, n: "b" }, { seconds: 2, n: "c" }])', { seconds: 3, n: 'b' }], ['longest([])', undefined]],
        types: [['longest([{ seconds: 1, n: "a" }])!.n', 'string', 'What goes in should come out whole, with its other properties.'], ['type: Parameters<typeof longest>[0]', (t, bad) => /any/.test(String(t)) ? 'The parameter became <code>any</code>, so nothing is checked.' : true]] }),
      hints: ['<code>function longest&lt;T extends Timed>(list: T[]): T | undefined</code>. The insides can stay.'],
      solution: T`
type Timed = { seconds: number };

function longest<T extends Timed>(
  list: T[],
): T | undefined {
  let best = list[0];
  for (const x of list) {
    if (x.seconds > best.seconds) best = x;
  }
  return best;
}

const songs = [
  { title: "ferry", seconds: 210 },
  { title: "salt", seconds: 340 },
];
const tapes = [{ seconds: 60, place: "attic" }];

console.log(longest(songs)?.title);
console.log(longest(tapes)?.place);
`,
    },
    {
      say: `<p>Put it together in a function you'll use in every project. Group a list by something: gigs by city, files by folder, notes by
        channel. The caller says by what, with a function.</p>
        <p>Two gaps: the type of the items, and the type of the thing you group by.</p>`,
      task: 'Write <code>groupBy(list, key)</code>. It gives a <code>Map</code> from each key to the list of items that have it, in the order they came.',
      code: T`
const gigs = [
  { city: "Porto", fee: 300 },
  { city: "Gent", fee: 250 },
  { city: "Porto", fee: 400 },
];

const byCity = groupBy(gigs, g => g.city);
for (const [city, list] of byCity) {
  console.log(city, list.map(g => g.fee));
}
`,
      ...ask({ values: [['groupBy([1, 2, 3, 4], n => n % 2 === 0)', new Map([[false, [1, 3]], [true, [2, 4]]])], ['groupBy([] as string[], s => s.length)', new Map()], ['[...groupBy(["kick", "hat", "snare", "clap"], s => s.length).keys()]', [4, 3, 5], 'The keys should come in the order they were first seen.']],
        types: [['groupBy([{ city: "Porto", fee: 1 }], g => g.city)', 'Map<string, { city: string; fee: number; }[]>', 'Write the type out: <code>Map&lt;K, T[]></code>, with a <code>key: (item: T) => K</code>.'], ['groupBy(["a"], s => s.length)', 'Map<number, string[]>', 'The type of the key should come from the function.']] }),
      hints: ['<code>function groupBy&lt;T, K>(list: T[], key: (item: T) => K): Map&lt;K, T[]></code>', 'For each item: look up its list. If there is one, push; if not, <code>set(k, [item])</code>.'],
      solution: T`
const gigs = [
  { city: "Porto", fee: 300 },
  { city: "Gent", fee: 250 },
  { city: "Porto", fee: 400 },
];

function groupBy<T, K>(list: T[], key: (item: T) => K) {
  const out = new Map<K, T[]>();
  for (const item of list) {
    const k = key(item);
    const group = out.get(k);
    if (group) group.push(item);
    else out.set(k, [item]);
  }
  return out;
}

const byCity = groupBy(gigs, g => g.city);
for (const [city, list] of byCity) {
  console.log(city, list.map(g => g.fee));
}
`,
    },
    {
      say: `<p>A gap is worth having when it <b>connects</b> two places: what goes in with what comes out, or two things that go in. A gap used
        once connects nothing.</p>`,
      quiz: {
        q: 'Which of these has a type parameter it doesn\'t need?',
        options: ['<code>function pick&lt;T>(list: T[], i: number): T</code>', '<code>function count&lt;T>(list: T[]): number</code>', '<code>function same&lt;T>(a: T, b: T): boolean</code>', '<code>class Box&lt;T> { constructor(public inside: T) {} }</code>'],
        answer: 1, why: 'T appears once, so it carries nothing from one place to another. <code>list: unknown[]</code> says the same with less to read. Counting how often the letter appears is a good quick test.',
        wrong: { 0: 'Here T carries the type of the items to the result.', 2: 'Here T asks that a and b are of the same kind.', 3: 'The class remembers T: what you put in is what you get when you read <code>inside</code>.' },
      },
    },
  ],
  outro: 'A gap that connects two places: that is all generics are. Next, types that are worked out from other types.',
};

const mapped = {
  id: 'mapped', title: 'types made of types', minutes: 32,
  blurb: 'keyof, indexed access, and building Partial, Pick and ReturnType yourself',
  steps: [
    {
      say: `<p>Write a thing down once. If the settings of a synth are in an object, their names are already there. Then why type them again in
        a union that somebody will forget to update?</p>
        <ul><li><code>typeof defaults</code>, in a place where a type is wanted, is the type the checker worked out for that value.</li>
        <li><code>keyof X</code> is the union of the names of its properties.</li></ul>
        <p>So <code>keyof typeof defaults</code> is every name in it, and it stays right when you add one.</p>`,
      task: 'Remove the hand-written list of names: make <code>Setting</code> follow <code>defaults</code>. The last line should then be fine.',
      code: T`
const defaults = { cutoff: 800, resonance: 0.2, drive: 0 };

type Setting = "cutoff" | "resonance";

function reset(name: Setting) {
  return name + " back to " + defaults[name];
}

console.log(reset("cutoff"));
console.log(reset("drive"));
`,
      ...ask({ types: [['type: Setting', t => /cutoff/.test(t) && /drive/.test(t) && /resonance/.test(t) ? true : 'All three names should be in <code>Setting</code>.'], ['type: Equal<Setting, keyof typeof defaults>', 'true', 'It should be exactly the names in <code>defaults</code>.']],
        out: r => r.printed[1] === 'drive back to 0' ? true : 'The last line should print "drive back to 0".' }),
      hints: ['<code>type Setting = keyof typeof defaults;</code>', 'Add a setting to <code>defaults</code> and put your cursor on <code>Setting</code>.'],
      solution: T`
const defaults = { cutoff: 800, resonance: 0.2, drive: 0 };

type Setting = keyof typeof defaults;

function reset(name: Setting) {
  return name + " back to " + defaults[name];
}

console.log(reset("cutoff"));
console.log(reset("drive"));
`,
    },
    {
      say: `<p><code>Song["title"]</code> is the type of that property: you index a type the way you index an object. It works with a gap as
        well: <code>T[K]</code> is "the type of property K in T".</p>
        <p>With a constraint, <code>K extends keyof T</code>, a function can promise something precise: give me a list and the name of a
        property, and I give you a list of exactly what is in there.</p>`,
      task: 'Write <code>pluck(list, key)</code>. A name that isn\'t there should be an error, and the result should have the type of that property.',
      code: T`
const songs = [
  { title: "ferry", bpm: 96 },
  { title: "salt", bpm: 120 },
];

function pluck(list: any[], key: string): any[] {
  return [];
}

const bpms = pluck(songs, "bpm");
console.log(Math.max(...bpms));
const titles = pluck(songs, "title");
console.log(titles.map(t => t.toUpperCase()));
`,
      ...ask({ values: [['pluck([{ a: 1, b: "x" }, { a: 2, b: "y" }], "b")', ['x', 'y']]],
        types: [['pluck([{ a: 1, b: "x" }], "a")', 'number[]', 'The result should be a list of <code>T[K]</code>.'], ['type: Equal<Parameters<typeof pluck<{ a: number; b: string }, "a">>[1], "a">', 'true', 'The key should be one of the names: <code>K extends keyof T</code>.'], ['pluck([{ a: 1 }], "zz")', (t, bad) => bad ? true : 'A name that isn\'t there is still accepted.']] }),
      hints: ['<code>function pluck&lt;T, K extends keyof T>(list: T[], key: K): T[K][]</code>', '<code>return list.map(x => x[key]);</code>'],
      solution: T`
const songs = [
  { title: "ferry", bpm: 96 },
  { title: "salt", bpm: 120 },
];

function pluck<T, K extends keyof T>(
  list: T[], key: K,
): T[K][] {
  return list.map(x => x[key]);
}

const bpms = pluck(songs, "bpm");
console.log(Math.max(...bpms));
const titles = pluck(songs, "title");
console.log(titles.map(t => t.toUpperCase()));
`,
    },
    {
      say: `<p>An <code>update</code> function takes a song and <i>some</i> of its properties. Must you write a second type with question marks
        everywhere? No: a <b>mapped type</b> goes over the names of a type and makes a new property for each.</p>
        <pre>type Copy&lt;T> = { [K in keyof T]: T[K] };</pre>
        <p>"For every K in the names of T: a property K, of the type it had." That one changes nothing. But you can put
        <code>?</code> or <code>readonly</code> at it, or change what is after the colon.</p>
        <p>TypeScript comes with the usual ones: <code>Partial&lt;T></code>, <code>Required&lt;T></code>, <code>Readonly&lt;T></code>. Build two yourself, and
        they stop being magic.</p>`,
      task: 'Build <code>Some&lt;T></code> (every property optional, what the library calls Partial) and <code>Flags&lt;T></code> (the same names, every one a boolean).',
      code: T`
type Song = { title: string; bpm: number; key: string };

type Some<T> = T;
type Flags<T> = T;

function update(song: Song, change: Some<Song>): Song {
  return { ...song, ...change };
}

const a: Song = { title: "salt", bpm: 120, key: "Dm" };
const shown: Flags<Song> = {
  title: true, bpm: true, key: false,
};
console.log(update(a, { bpm: 124 }), shown.key);
`,
      ...ask({ values: [['update(a, { key: "Em" }).key', 'Em']],
        types: [['type: Equal<Some<{ a: string; b: number }>, { a?: string; b?: number }>', 'true', '<code>Some</code>: every property as it was, with a <code>?</code> before the colon.'], ['type: Equal<Flags<{ a: string; b: number }>, { a: boolean; b: boolean }>', 'true', '<code>Flags</code>: the same names, and <code>boolean</code> after the colon.']] }),
      hints: ['<code>type Some&lt;T> = { [K in keyof T]?: T[K] };</code>', 'For Flags, forget what the type was: <code>[K in keyof T]: boolean</code>'],
      solution: T`
type Song = { title: string; bpm: number; key: string };

type Some<T> = { [K in keyof T]?: T[K] };
type Flags<T> = { [K in keyof T]: boolean };

function update(song: Song, change: Some<Song>): Song {
  return { ...song, ...change };
}

const a: Song = { title: "salt", bpm: 120, key: "Dm" };
const shown: Flags<Song> = {
  title: true, bpm: true, key: false,
};
console.log(update(a, { bpm: 124 }), shown.key);
`,
    },
    {
      say: `<p>The names don't have to be all of <code>keyof T</code>. Any union of names will do after <code>in</code>. That gives
        <code>Pick&lt;T, K></code>: only these properties.</p>
        <p>For the opposite, <code>Omit</code>, you have to take names out of a union. TypeScript has <code>Exclude&lt;A, B></code>: what is in A
        and not in B. (You build that one in the next step.)</p>
        <p>What is it for? One type for a thing as it is stored, and others that follow from it: the form without the id, the row in a list
        with two of its ten properties.</p>`,
      task: 'Build <code>Only&lt;T, K></code> (Pick) and <code>Without&lt;T, K></code> (Omit). Then give <code>NewSong</code> its real type: a Song without id and added.',
      code: T`
type Song = {
  id: number; added: string; title: string; bpm: number;
};

type Only<T, K> = T;
type Without<T, K> = T;

type NewSong = Song;

let next = 1;
function add(s: NewSong): Song {
  return { ...s, id: next++, added: "2031-05-01" };
}
console.log(add({ title: "ferry", bpm: 96 }));
`,
      ...ask({ values: [['add({ title: "x", bpm: 1 }).title', 'x']],
        types: [['type: Equal<Only<{ a: 1; b: 2; c: 3 }, "a" | "c">, { a: 1; c: 3 }>', 'true', '<code>Only</code> should keep the names in K, with their own types.'], ['type: Same<Without<{ a: 1; b: 2; c: 3 }, "a">, { b: 2; c: 3 }>', 'true', '<code>Without</code> should keep all names but those in K.'], ['type: Same<NewSong, { title: string; bpm: number }>', 'true', '<code>NewSong</code> should have just a title and a bpm.']] }),
      hints: ['<code>type Only&lt;T, K extends keyof T> = { [P in K]: T[P] };</code>. The constraint is needed: without it, the checker can\'t know that K holds names of T.', '<code>type Without&lt;T, K extends keyof T> = Only&lt;T, Exclude&lt;keyof T, K>>;</code>', '<code>type NewSong = Without&lt;Song, "id" | "added">;</code>'],
      solution: T`
type Song = {
  id: number; added: string; title: string; bpm: number;
};

type Only<T, K extends keyof T> = { [P in K]: T[P] };
type Without<T, K extends keyof T> =
  Only<T, Exclude<keyof T, K>>;

type NewSong = Without<Song, "id" | "added">;

let next = 1;
function add(s: NewSong): Song {
  return { ...s, id: next++, added: "2031-05-01" };
}
console.log(add({ title: "ferry", bpm: 96 }));
`,
    },
    {
      say: `<p>Types can choose. <code>A extends B ? X : Y</code> is a <b>conditional type</b>: when A fits in B it is X, otherwise Y. And
        with <code>infer</code> you can catch a part of what you are looking at:</p>
        <pre>type Item&lt;T> =
  T extends (infer E)[] ? E : never;
// Item&lt;string[]> is string</pre>
        <p>"If T is a list of something, call that something E, and give me E."</p>
        <p>If you hand it a union, it asks the question for each member and joins the answers. A member that gives <code>never</code>
        disappears, and that is the whole trick of <code>Exclude</code>.</p>`,
      task: 'Build <code>Drop&lt;A, B></code> (Exclude), and <code>Result&lt;F></code> (ReturnType): what a function gives back.',
      code: T`
type Drop<A, B> = A;
type Result<F> = unknown;

type Key = "id" | "title" | "bpm";
const k: Drop<Key, "id"> = "title";

function analyse(file: string) {
  return { file, peak: 0.8, loud: true };
}
type Report = Result<typeof analyse>;

const r: Report = analyse("rain.wav");
console.log(k, r.peak);
`,
      ...ask({ types: [['type: Equal<Drop<"a" | "b" | "c", "a" | "c">, "b">', 'true', '<code>Drop&lt;"a" | "b" | "c", "a" | "c"></code> should be <code>"b"</code>.'], ['type: Equal<Result<() => string>, string>', 'true', '<code>Result</code> of a function that gives text should be <code>string</code>.'], ['type: Equal<Result<(a: number, b: string) => { x: 1 }>, { x: 1 }>', 'true', '<code>Result</code> should work whatever the parameters are.'], ['type: Equal<Report, { file: string; peak: number; loud: boolean }>', 'true', '<code>Report</code> should be what <code>analyse</code> gives back.']] }),
      hints: ['<code>type Drop&lt;A, B> = A extends B ? never : A;</code>', 'Catch the part after the arrow: <code>F extends (...args: any[]) => infer R ? R : never</code>. This is one of the few good places for <code>any</code>: "whatever the parameters are".'],
      solution: T`
type Drop<A, B> = A extends B ? never : A;
type Result<F> =
  F extends (...args: any[]) => infer R ? R : never;

type Key = "id" | "title" | "bpm";
const k: Drop<Key, "id"> = "title";

function analyse(file: string) {
  return { file, peak: 0.8, loud: true };
}
type Report = Result<typeof analyse>;

const r: Report = analyse("rain.wav");
console.log(k, r.peak);
`,
    },
    {
      say: `<p>Text types can be put together as well, with the same backticks as text:</p>
        <pre>type Side = "left" | "right";
type Fader = ` + '`fader-${Side}`' + `;
// "fader-left" | "fader-right"</pre>
        <p>With a union in the gap you get every combination. And in a mapped type, <code>as</code> gives each property a new name.
        <code>Capitalize</code> comes with TypeScript and makes the first letter a capital.</p>`,
      task: 'Make <code>Listeners&lt;T></code>: for a type with <code>volume: number</code> it has <code>onVolume: (value: number) => void</code>, and so on for every property.',
      code: T`
type Settings = { volume: number; name: string };

type Listeners<T> = {
  [K in keyof T]: T[K];
};

const on: Listeners<Settings> = {
  onVolume: v => console.log("volume", v.toFixed(2)),
  onName: n => console.log("name", n.toUpperCase()),
};
on.onVolume(0.5);
on.onName("salt");
`,
      ...ask({ types: [['type: Same<Listeners<{ gain: number }>, { onGain: (value: number) => void }>', 'true', '<code>Listeners&lt;{ gain: number }></code> should be <code>{ onGain: (value: number) => void }</code>.'], ['type: Same<Listeners<{ a: string; b: boolean }>, { onA: (value: string) => void; onB: (value: boolean) => void }>', 'true', 'Each function should take the type of its own property.']],
        out: r => r.printed.join() === 'volume 0.50,name SALT' ? true : 'It should print "volume 0.50" and "name SALT".' }),
      hints: ['The value first: <code>(value: T[K]) => void</code>', 'The name: ' + '<code>[K in keyof T as `on${Capitalize&lt;K &amp; string>}`]</code>' + '. <code>K &amp; string</code> means "K, as far as it is text": names of properties can also be numbers or symbols.'],
      solution: T`
type Settings = { volume: number; name: string };

type Listeners<T> = {
  [K in keyof T as ` + '`on${Capitalize<K & string>}`' + T`]:
    (value: T[K]) => void;
};

const on: Listeners<Settings> = {
  onVolume: v => console.log("volume", v.toFixed(2)),
  onName: n => console.log("name", n.toUpperCase()),
};
on.onVolume(0.5);
on.onName("salt");
`,
    },
    {
      say: `<p>You can compute a great deal in types, up to parsers and chess. Each of those costs the next reader something, and the checker's
        error messages get longer and stranger.</p>`,
      quiz: {
        q: 'Where does a clever type pay for itself?',
        options: ['In a program with two kinds of settings, to save typing six lines', 'In a function used in eighty places, where it stops a mistake in each of them', 'Wherever the checker complains, to make it stop', 'In every type, so that nothing is written twice'],
        answer: 1, why: 'One hard line, written and tested once, and eighty callers with good suggestions and early errors. That is why this lives mostly in libraries and at the centre of a project.',
        wrong: { 0: 'Six plain lines are read in five seconds. A mapped type with a renaming is not.', 2: 'First find out what the complaint is about. Often the design is trying to tell you something.', 3: 'Some repetition is honest: two things that are equal today may have to differ tomorrow.' },
      },
    },
  ],
  outro: 'keyof, T[K], mapped, conditional: four tools, and the whole shelf of utility types is made of them. In your own code, use the ready-made Partial, Pick, Omit, Exclude and ReturnType. Now for programs that have to wait.',
};

export default [generics, mapped];
