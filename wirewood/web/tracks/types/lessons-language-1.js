// typescript, chapter 1 (first part): what a checker is for, objects and lists, naming a shape.
import { T, ask, esc } from './kit.js';

const check = {
  id: 'check', title: 'a second pair of eyes', minutes: 20,
  blurb: 'what a type checker is for, how to read what it says, and how little you have to write',
  steps: [
    {
      say: `<p>You know some JavaScript from making sound with it. The language is the same here, without the sound: a file called
        <code>main.ts</code>, and <code>console.log(…)</code> where you had <code>print</code>. (<code>print</code> was ours;
        <code>console.log</code> is what JavaScript has everywhere.)</p>
        <p><code>const</code> is new. It makes a name like <code>let</code> does, but the name keeps its first value: nobody can put
        something else in it later. Most names never change, so most lines start with <code>const</code>.</p>
        <p>The program below reads a tempo from a text field and speeds it up by 4. Text fields always hold text, so
        <code>"96"</code> has quotes. Run it.</p>`,
      task: 'It should say 100. Turn the text into a number with <code>Number(field)</code>.',
      code: T`
const field = "96";        // what someone typed
const tempo = field;
const faster = tempo + 4;
console.log(faster);
`,
      ...ask({ values: [['faster', 100, 'Between text and a number, <code>+</code> glues. <code>const tempo = Number(field);</code> makes a number first.']] }),
      hints: ['<code>+</code> adds two numbers, but glues as soon as one side is text: "96" and 4 become "964".', 'Change the second line to <code>const tempo = Number(field);</code>'],
      solution: T`
const field = "96";        // what someone typed
const tempo = Number(field);
const faster = tempo + 4;
console.log(faster);
`,
    },
    {
      say: `<p>JavaScript said nothing about <code>"964"</code>. It never does: it takes what it gets and goes on, and you find out
        later, from a wrong number on a page.</p>
        <p>TypeScript is JavaScript plus a reader who checks your code <b>before it runs</b>. For that it wants to know what each
        thing is. You say so with a colon: <code>tempo: number</code> means "tempo is a number". That is called a
        <b>type annotation</b>, and <code>number</code>, <code>string</code> (text) and <code>boolean</code> (true or false) are types.</p>
        <p>On the right, the bench lists the problems it found without running anything. Each has a line, a code such as
        <code>TS2345</code> (you can search for it), the compiler's own sentence, and under it the same in plainer words.</p>`,
      task: 'Two calls hand over text. Repair both, so that the checker is content and the program says 0.625 and 0.5.',
      code: T`
function beat(tempo: number) {
  return 60 / tempo;       // seconds in one beat
}
console.log(beat("96"));
console.log(beat("fast"));   // meant: 120
`,
      ...ask({ out: r => /0\.625/.test(r.printed[0] || '') && /^0\.5$/.test((r.printed[1] || '').trim()) ? true : `It says <code>${esc(r.output || 'nothing')}</code>. The first line should be 0.625 (that is 96), the second 0.5 (that is 120).` }),
      hints: ['A number is written without quotes: <code>beat(96)</code>.', 'Notice what happened before: 60 / "96" works by luck, because / turns text into a number. 60 / "fast" gives NaN, "not a number", and carries on.'],
      solution: T`
function beat(tempo: number) {
  return 60 / tempo;       // seconds in one beat
}
console.log(beat(96));
console.log(beat(120));   // meant: 120
`,
    },
    {
      say: `<p>You don't have to write a type everywhere. After <code>const tempo = 96</code> the checker can see that it is a number.
        Working a type out by itself is called <b>inference</b>. Put your cursor on any name below: the line at the top right
        says what the compiler knows about it.</p>
        <p>There is one place where it can't know: the things a function takes. Anybody could call it with anything. So the rule
        of thumb is: <b>write types on parameters, let the rest be worked out</b>.</p>`,
      task: 'Give the three parameters a type. Leave everything else as it is, and look at what the checker works out for <code>seconds</code>.',
      code: T`
function seconds(bars, tempo, perBar) {
  const beats = bars * perBar;
  return beats * 60 / tempo;
}

const intro = seconds(8, 120, 4);
const label = "intro: " + intro + " s";
console.log(label);
`,
      ...ask({ values: [['seconds(8, 120, 4)', 16], ['seconds(1, 60, 3)', 3]],
        types: [['Equal<typeof seconds, (a: number, b: number, c: number) => number>', 'true', 'All three parameters are numbers, and a number comes out. Is one of them something else, or left to <code>any</code>?']] }),
      hints: ['Each one gets its own: <code>bars: number, tempo: number, perBar: number</code>.'],
      solution: T`
function seconds(
  bars: number, tempo: number, perBar: number,
) {
  const beats = bars * perBar;
  return beats * 60 / tempo;
}

const intro = seconds(8, 120, 4);
const label = "intro: " + intro + " s";
console.log(label);
`,
    },
    {
      say: `<p>An error appears where two things disagree. That isn't always where the mistake is.</p>
        <p>Below, the checker underlines the last line. The last line is fine. Read the message: it says what was wanted
        (<code>number[]</code>, a list of numbers) and what it got (<code>(string | number)[]</code>, a list in which each thing is
        text <i>or</i> a number). So where does the text come from?</p>
        <p>This is most of the skill of reading type errors: take the two types in the message, find the piece that differs, and walk
        back to where that piece was born.</p>`,
      task: 'Find the real mistake and repair it there. The three recordings together last 639 seconds.',
      code: T`
function sum(list: number[]) {
  let total = 0;
  for (const n of list) total = total + n;
  return total;
}

const lengths = [212, "187", 240];
const all = sum(lengths);
console.log(all);
`,
      ...ask({ values: [['all', 639, 'Without the checker this said "212187240": the text turned every + after it into glue.'], ['sum([1, 2])', 3, 'Leave <code>sum</code> alone: it is right.']] }),
      hints: ['Rest your cursor on <code>lengths</code>. Why does the checker think there is text in it?', '<code>for (const n of list)</code> is new: it hands you the items of a list one at a time, without counting.'],
      solution: T`
function sum(list: number[]) {
  let total = 0;
  for (const n of list) total = total + n;
  return total;
}

const lengths = [212, 187, 240];
const all = sum(lengths);
console.log(all);
`,
    },
    {
      say: `<p>What does the computer run in the end? Run this and look at "the JavaScript it became", on the right. The types are
        gone. Nothing else changed.</p>
        <p>That is the whole arrangement: the types are for you and the checker, and they are <b>erased</b> before the program runs.
        They cost nothing at run time, and they can do nothing at run time.</p>
        <p class="aside">It also explains why the bench runs a program with type errors in it. The compiler can still erase the types.
        It has told you what it thinks; the rest is up to you.</p>`,
      code: T`
type Seconds = number;

function asMinutes(s: Seconds): string {
  const m = Math.floor(s / 60);
  return m + " min " + (s - m * 60) + " s";
}
console.log(asMinutes(187));
`,
      ts: { show: 'js' },
      quiz: {
        q: 'A function says <code>play(volume: number)</code>. While the program runs, a settings file from another program hands it the text <code>"0.8"</code>. What does TypeScript do?',
        options: ['It stops the program with a type error', 'It turns "0.8" into 0.8', 'Nothing: by then there are no types', 'It skips the call'],
        answer: 2, why: 'Right. The checker reads code, not data. Whatever comes in from outside while the program runs has to be looked at by code of your own. The last lessons of this module build exactly that.',
        wrong: { 0: 'That would need the types to be there while it runs, and they were erased. The program goes on with the text.', 1: 'TypeScript never changes a value. It has no part in the running program.', 3: 'The call happens like any other.' },
      },
    },
    {
      say: `<p>So what do you get, and what does it cost? A checker finds typos in names, forgotten cases, text where a number belongs,
        and every place that has to change when you change one thing. It doesn't know whether your sums are right.</p>
        <p>The price is some writing, and sometimes an argument with a tool that can't see what you can see.</p>`,
      quiz: {
        q: 'You have a program of a few hundred lines. Where are written types worth the most?',
        options: ['On every const and let, so that nothing is left to guess', 'Nowhere: if it runs, the types must have been right', 'On what functions take, and on the shapes of data that travel between parts', 'Only in the parts that have had bugs'],
        answer: 2, why: 'The borders are where two pieces of code make promises to each other. Inside a function the checker works things out from there, and an annotation that repeats what it already knows only gets in the way of reading.',
        wrong: { 0: '<code>const tempo: number = 96</code> says the same thing twice. When most lines do that, the few that matter are hard to find.', 1: 'You saw 60 / "96" run and be right by luck. Running once shows one path with one set of values.', 3: 'The checker is most useful before the bug. And without types on the borders it can\'t see much of what goes on inside either.' },
      },
    },
  ],
  outro: 'You can read a type error, and you know what the checker can and can\'t see. Next: things with several properties, and lists of them.',
};

const lists = {
  id: 'lists', title: 'objects, and lists of them', minutes: 28,
  blurb: 'the JavaScript everyone writes: objects, methods, map, filter, reduce, and copying with ...',
  steps: [
    {
      say: `<p>A recording has a file name, a length and a place. In CSS you'd put things that belong together between braces, name,
        colon, value. JavaScript does the same, with commas, and calls it an <b>object</b>:</p>
        <pre>const take = { file: "rain.wav", seconds: 42 };
console.log(take.file);      // rain.wav
take.seconds = 45;           // change one thing</pre>
        <p>The names inside are <b>properties</b>, and a dot gets you to one. (<code>const</code> holds on to the object, but what is
        inside it may still change.)</p>
        <p>One more piece of comfort: text between backticks can have values in it, with <code>\${ }</code>.
        <code>\`\${take.file} lasts \${take.seconds} s\`</code> is easier to read than a row of plusses.</p>`,
      task: 'Make an object <code>gig</code> with a <code>city</code>, a <code>fee</code> (a number) and <code>doors</code> (text, such as "20:30"), and a text <code>line</code> about it that names the city and the fee.',
      code: T`
const gig = {
  city: "Ghent",
};

const line = ` + '`we play in ${gig.city}`' + T`;
console.log(line);
`,
      ...ask({ values: [['gig.city', v => typeof v === 'string' && v ? true : 'gig.city should be a piece of text.'], ['gig.fee', v => typeof v === 'number' ? true : `gig.fee is ${v === undefined ? 'missing' : 'not a number'}. Add <code>fee: 300,</code> on a line of its own.`], ['gig.doors', v => typeof v === 'string' ? true : 'gig.doors should be text, with quotes, such as "20:30".'],
        ['[line, String(gig.fee), gig.city]', ([l, f, c]) => String(l).includes(f) && String(l).includes(c) ? true : `The line says "${esc(l)}". Put the city and the fee in it, with <code>\${gig.fee}</code>.`]] }),
      hints: ['Properties are separated by commas: <code>city: "Ghent", fee: 300, doors: "20:30"</code>', 'In the line: <code>${gig.fee}</code>, between backticks (`), not quotes.'],
      solution: T`
const gig = {
  city: "Ghent",
  fee: 300,
  doors: "20:30",
};

const line = ` + '`${gig.city} for ${gig.fee}, at ${gig.doors}`' + T`;
console.log(line);
`,
    },
    {
      say: `<p>A property can also be a function. Then it is called a <b>method</b>, and you have used many: <code>console.log</code> is the
        method <code>log</code> of the object <code>console</code>.</p>
        <pre>const reel = {
  seconds: 90,
  minutes() { return this.seconds / 60; },
};
reel.minutes();     // 1.5</pre>
        <p><code>this</code> means "the object I was called on", the thing before the dot. The checker knows what is on an object: type
        <code>reel.</code> with a name it doesn't have, and it tells you.</p>`,
      task: 'Finish the two methods of <code>tape</code>. <code>left()</code> gives the seconds that are still free, and <code>record(s)</code> uses up <code>s</code> of them, but never goes past the end.',
      code: T`
const tape = {
  length: 60,
  used: 0,
  left() {
    return 0;
  },
  record(s: number) {
    this.used = this.used + s;
  },
};

tape.record(45);
tape.record(45);
console.log(tape.used, tape.left());
`,
      ...ask({ values: [['tape.used', 60, 'The second recording of 45 doesn\'t fit: only 15 seconds were free. <code>Math.min(a, b)</code> gives the smaller of two.'], ['tape.left()', 0], ['(tape.used = 10, tape.left())', 50, 'Work it out from <code>this.length</code> and <code>this.used</code>.', 'left(), with 10 seconds used,']] }),
      hints: ['<code>return this.length - this.used;</code>', 'In record: <code>this.used = Math.min(this.length, this.used + s);</code>'],
      solution: T`
const tape = {
  length: 60,
  used: 0,
  left() {
    return this.length - this.used;
  },
  record(s: number) {
    this.used = Math.min(this.length, this.used + s);
  },
};

tape.record(45);
tape.record(45);
console.log(tape.used, tape.left());
`,
    },
    {
      say: `<p>Most data is a list of objects. Three questions come back all the time, and arrays have a method for each. The first:
        <b>make a new list by doing the same to every item</b>.</p>
        <pre>[1, 2, 3].map(n => n * 10)     // [10, 20, 30]</pre>
        <p><code>n => n * 10</code> is an <b>arrow function</b>: a small function without a name. Left of the arrow what goes in, right of
        it what comes out. <code>map</code> calls it once for each item and collects the answers. The old list stays as it was.</p>
        <p>Rest your cursor on <code>s</code> in the example line below: you never said what it is, and the checker knows.</p>`,
      task: 'Make <code>titles</code>, the list of titles, and <code>lines</code>, a list of texts like <code>"low tide (212 s)"</code>.',
      code: T`
const songs = [
  { title: "low tide", seconds: 212 },
  { title: "ferry", seconds: 187 },
  { title: "pylons", seconds: 340 },
];

const lengths = songs.map(s => s.seconds);
const titles = [];
const lines = [];
console.log(lengths, titles, lines);
`,
      ...ask({ values: [['titles', ['low tide', 'ferry', 'pylons'], 'Do what <code>lengths</code> does, with another property.'], ['lines', ['low tide (212 s)', 'ferry (187 s)', 'pylons (340 s)'], 'The part after the arrow can be a text in backticks.']] }),
      hints: ['<code>const titles = songs.map(s => s.title);</code>', '<code>songs.map(s => `${s.title} (${s.seconds} s)`)</code>'],
      solution: T`
const songs = [
  { title: "low tide", seconds: 212 },
  { title: "ferry", seconds: 187 },
  { title: "pylons", seconds: 340 },
];

const lengths = songs.map(s => s.seconds);
const titles = songs.map(s => s.title);
const lines = songs.map(s => ` + '`${s.title} (${s.seconds} s)`' + T`);
console.log(lengths, titles, lines);
`,
    },
    {
      say: `<p>The second question: <b>which ones?</b> <code>filter</code> takes a function that answers yes or no
        (<code>true</code> or <code>false</code>) and keeps the items that got a yes.</p>
        <pre>[3, 8, 5].filter(n => n > 4)        // [8, 5]</pre>
        <p>The third: <b>what do they add up to?</b> <code>reduce</code> walks through the list carrying one value along.</p>
        <pre>[3, 8, 5].reduce((sum, n) => sum + n, 0)     // 16</pre>
        <p>The function gets what it carries and the next item, and gives back what to carry on. The <code>0</code> at the end is what
        it starts with. Any of these can be chained with dots, and read from top to bottom like a recipe.</p>`,
      task: 'Work out <code>longOnes</code> (the titles of the songs over 200 seconds) and <code>total</code> (the seconds of all songs together).',
      code: T`
const songs = [
  { title: "low tide", seconds: 212 },
  { title: "ferry", seconds: 187 },
  { title: "pylons", seconds: 340 },
];

const longOnes = songs
  .map(s => s.title);
const total = songs.reduce((sum, s) => sum, 0);
console.log(longOnes, total);
`,
      ...ask({ values: [['longOnes', ['low tide', 'pylons'], 'Filter first, while the items still have their seconds; take the titles after.'], ['total', 739, 'What should be carried on after each song?']] }),
      hints: ['<code>songs.filter(s => s.seconds > 200).map(s => s.title)</code>', '<code>(sum, s) => sum + s.seconds</code>', 'A for loop does all this too, and is often the clearer choice when several things happen per item.'],
      solution: T`
const songs = [
  { title: "low tide", seconds: 212 },
  { title: "ferry", seconds: 187 },
  { title: "pylons", seconds: 340 },
];

const longOnes = songs
  .filter(s => s.seconds > 200)
  .map(s => s.title);
const total = songs.reduce((sum, s) => sum + s.seconds, 0);
console.log(longOnes, total);
`,
    },
    {
      say: `<p>Two short ways of writing you will see on every page of modern JavaScript.</p>
        <p><b>Destructuring</b> takes things out: <code>const { title, seconds } = song;</code> makes two names from two properties.
        With a list it goes by place: <code>const [first, second] = songs;</code>. It also works right in a function's
        brackets.</p>
        <p><b>Spread</b>, three dots, pours things in: <code>[...songs, extra]</code> is a new list with everything from
        <code>songs</code> and one more. <code>{ ...song, seconds: 200 }</code> is a new object, the same as <code>song</code> except for the
        seconds. What comes later wins, as in a stylesheet.</p>`,
      task: 'Write <code>longer(song, extra)</code>, which gives back a <b>new</b> song that lasts <code>extra</code> seconds more, and <code>set</code>, a new list: all of <code>songs</code>, then <code>encore</code>.',
      code: T`
// a name for the shape
type Song = { title: string; seconds: number };

const songs: Song[] = [
  { title: "ferry", seconds: 187 },
  { title: "pylons", seconds: 340 },
];
const encore = { title: "low tide", seconds: 212 };

function longer(song: Song, extra: number) {
  const { seconds } = song;
  return song;
}

const set = songs;
console.log(longer(encore, 60), set.length);
`,
      ...ask({ values: [['longer({ title: "a", seconds: 10 }, 5)', { title: 'a', seconds: 15 }], ['(() => { const s = { title: "a", seconds: 10 }; longer(s, 5); return s.seconds; })()', 10, 'The song that went in was changed. Make a new object with <code>{ ...song, seconds: … }</code>.', 'the old song\'s seconds, afterwards,'], ['set.map(s => s.title)', ['ferry', 'pylons', 'low tide']], ['songs.length', 2, 'The old list should stay as it was.']] }),
      hints: ['<code>return { ...song, seconds: seconds + extra };</code>', '<code>const set = [...songs, encore];</code>'],
      solution: T`
// a name for the shape
type Song = { title: string; seconds: number };

const songs: Song[] = [
  { title: "ferry", seconds: 187 },
  { title: "pylons", seconds: 340 },
];
const encore = { title: "low tide", seconds: 212 };

function longer(song: Song, extra: number) {
  const { seconds } = song;
  return { ...song, seconds: seconds + extra };
}

const set = [...songs, encore];
console.log(longer(encore, 60), set.length);
`,
    },
    {
      say: `<p>A bug hunt, and a famous one. Someone saves a preset under a new name, makes it louder, and the old preset is louder
        too.</p>
        <p>A name doesn't hold an object. It holds a way to get to it, like a link to a page. <code>const b = a</code> copies the link,
        and both lead to the same object. (Numbers and text don't have this: there is nothing inside them to change.)</p>
        <p>Spread makes a new object, but only one layer deep: an object <i>inside</i> it is still the shared one.</p>`,
      task: 'Repair <code>variation</code> so that nothing in <code>soft</code> changes. The types are right already: the checker can\'t see this one.',
      code: T`
const soft = {
  name: "soft",
  gain: 0.3,
  filter: { cutoff: 400, q: 0.7 },
};

function variation(p: typeof soft, name: string) {
  const copy = p;
  copy.name = name;
  copy.gain = copy.gain * 2;
  copy.filter.cutoff = 1200;
  return copy;
}

const loud = variation(soft, "loud");
console.log(soft);
console.log(loud);
`,
      ...ask({ values: [['soft', { name: 'soft', gain: 0.3, filter: { cutoff: 400, q: 0.7 } }, 'Is there still an object that both presets share? Look at the one inside.'], ['loud', { name: 'loud', gain: 0.6, filter: { cutoff: 1200, q: 0.7 } }]] }),
      hints: ['<code>const copy = { ...p };</code> repairs the name and the gain, not the filter.', 'Copy both layers: <code>{ ...p, filter: { ...p.filter } }</code>. Or <code>structuredClone(p)</code>, which copies all the way down.', '<code>typeof soft</code> after a colon means "the type that soft has".'],
      solution: T`
const soft = {
  name: "soft",
  gain: 0.3,
  filter: { cutoff: 400, q: 0.7 },
};

function variation(p: typeof soft, name: string) {
  const copy = { ...p, filter: { ...p.filter } };
  copy.name = name;
  copy.gain = copy.gain * 2;
  copy.filter.cutoff = 1200;
  return copy;
}

const loud = variation(soft, "loud");
console.log(soft);
console.log(loud);
`,
    },
    {
      say: `<p>Changing things in place or making new ones: both are used, and it's worth knowing what you pay for each.</p>`,
      quiz: {
        q: 'A drum machine keeps its pattern in an object. You want undo: every edit can be taken back. Which way of editing makes that easy?',
        options: ['Change the pattern in place, and write down what you did in words', 'Each edit makes a new pattern with spread, and the old ones go in a list', 'Before every edit, copy the whole program', 'Keep one pattern and set it back to empty on undo'],
        answer: 1, why: 'If an edit never touches the old pattern, the old pattern is the undo. The parts that didn\'t change are shared between versions, so it costs less than it seems. For a list of a million samples that changes 48,000 times a second you\'d choose differently: there, change in place.',
        wrong: { 0: 'It can be done, but then every kind of edit needs its own way back, and each one can be wrong.', 2: 'That works too, and copies a great deal that never changes.', 3: 'Then undo loses everything instead of one thing.' },
      },
    },
  ],
  outro: 'Objects, methods, map, filter, reduce, destructuring, spread: with these you can read most JavaScript. Next, giving the shapes names, and saying exactly what may be missing.',
};

const shapes = {
  id: 'shapes', title: 'naming a shape', minutes: 28,
  blurb: 'type aliases and interfaces, what may be missing, what may not change, and why anything that fits is welcome',
  steps: [
    {
      say: `<p>In the last lesson one line gave a shape a name:</p>
        <pre>type Song = { title: string; seconds: number };</pre>
        <p>That is a <b>type alias</b>. It makes no object and leaves nothing behind in the JavaScript: it's a word for "anything with a
        title that is text and seconds that are a number". Type names start with a capital, so you can tell them from values. Between
        the properties go semicolons, or just new lines.</p>
        <p>A list of songs is <code>Song[]</code>.</p>`,
      task: 'Name the shape: write a type <code>Take</code> for these recordings, and use it for the parameter of <code>report</code>.',
      code: T`
const takes = [
  { file: "rain.wav", seconds: 42, stereo: true },
  { file: "lift.wav", seconds: 18, stereo: false },
];

function report(list) {
  return list
    .filter(t => t.stereo)
    .map(t => t.file + ": " + t.seconds + " s");
}
console.log(report(takes));
`,
      ...ask({ values: [['report(takes)', ['rain.wav: 42 s']]],
        types: [['type: Equal<Take, { file: string; seconds: number; stereo: boolean }>', 'true', '<code>Take</code> should have a file (text), seconds (a number) and stereo (true or false, which is called <code>boolean</code>), and nothing else.'], ['Equal<Parameters<typeof report>[0], Take[]>', 'true', '<code>report</code> takes a list of takes: <code>list: Take[]</code>.']] }),
      hints: ['<code>type Take = { file: string; seconds: number; stereo: boolean };</code>', 'With the parameter typed, the checker works out <code>t</code> in both arrow functions by itself.'],
      solution: T`
type Take = {
  file: string; seconds: number; stereo: boolean;
};

const takes = [
  { file: "rain.wav", seconds: 42, stereo: true },
  { file: "lift.wav", seconds: 18, stereo: false },
];

function report(list: Take[]) {
  return list
    .filter(t => t.stereo)
    .map(t => t.file + ": " + t.seconds + " s");
}
console.log(report(takes));
`,
    },
    {
      say: `<p>Some things may be missing. A question mark after the name says so: <code>place?: string</code> means "text, if it is there at
        all". Such a property is <b>optional</b>. Ask for one that isn't there and you get <code>undefined</code>, JavaScript's word for
        "nothing here".</p>
        <p>From then on the checker won't let you use it as if it were always there. Two small signs help:</p>
        <ul><li><code>take.place ?? "unknown"</code>: the thing on the left, or, if that's nothing, the one on the right.</li>
        <li><code>take.place?.length</code>: go on past the dot only if there is something to go on from.</li></ul>`,
      task: 'Not every take has a place. Make <code>place</code> optional, then repair <code>label</code> so that a take without one says "unknown", in small letters like the others.',
      code: T`
type Take = {
  file: string;
  place: string;
};

function label(t: Take) {
  return t.file + ", " + t.place.toLowerCase();
}

console.log(label({ file: "rain.wav", place: "Ostend" }));
console.log(label({ file: "hum.wav" }));
`,
      ...ask({ values: [['label({ file: "a.wav", place: "Ostend" })', 'a.wav, ostend'], ['label({ file: "a.wav" })', 'a.wav, unknown']],
        types: [['type: {} extends Pick<Take, "place"> ? true : false', 'true', '<code>place</code> still has to be there in every take. Put a <code>?</code> after its name in the type.'], ['type: Equal<NonNullable<Take["place"]>, string>', 'true', 'When there is a place, it should still be text.']] }),
      hints: ['First the type: <code>place?: string;</code>. Then see what the checker says about <code>label</code>.', '<code>(t.place ?? "unknown").toLowerCase()</code>, or <code>t.place?.toLowerCase() ?? "unknown"</code>'],
      solution: T`
type Take = {
  file: string;
  place?: string;
};

function label(t: Take) {
  const place = t.place ?? "unknown";
  return t.file + ", " + place.toLowerCase();
}

console.log(label({ file: "rain.wav", place: "Ostend" }));
console.log(label({ file: "hum.wav" }));
`,
    },
    {
      say: `<p>There is a second way to name the shape of an object, and you'll meet it in every library:</p>
        <pre>interface Booking { city: string; date: string }
interface Gig extends Booking { fee: number }</pre>
        <p><code>extends</code> means "everything that has, and this". With <code>type</code> you'd write
        <code>type Gig = Booking &amp; { fee: number }</code>; the <code>&amp;</code> says "both at once".</p>
        <p>For objects the two do the same job. An interface gives slightly clearer messages when shapes build on each other, and two
        interfaces with the same name melt into one, which libraries use on purpose. A <code>type</code> can name anything, not only objects.
        Pick one habit per project and don't lose sleep over it.</p>`,
      task: 'Write the interface <code>Exhibition</code>: a booking that also has <code>days</code> (a number) and maybe a <code>room</code> (text). Then make <code>total</code> count the days.',
      code: T`
interface Booking {
  city: string;
  date: string;
}

const shows: Exhibition[] = [
  { city: "Aarhus", date: "2031-03-02", days: 40 },
  { city: "Oslo", date: "2031-05-10", days: 12, room: "B" },
];

const total = 0;
console.log(total);
`,
      ...ask({ values: [['total', 52, '<code>shows.reduce((sum, s) => sum + s.days, 0)</code>, or a loop.']],
        types: [['type: Equal<{ [K in keyof Exhibition]: Exhibition[K] }, { city: string; date: string; days: number; room?: string }>', 'true', '<code>Exhibition</code> should have everything a booking has, plus <code>days</code> and an optional <code>room</code>.']] }),
      hints: ['<code>interface Exhibition extends Booking { days: number; room?: string }</code>', 'Then <code>shows.reduce(…)</code> as in the last lesson.'],
      solution: T`
interface Booking {
  city: string;
  date: string;
}
interface Exhibition extends Booking {
  days: number;
  room?: string;
}

const shows: Exhibition[] = [
  { city: "Aarhus", date: "2031-03-02", days: 40 },
  { city: "Oslo", date: "2031-05-10", days: 12, room: "B" },
];

const total = shows.reduce((sum, s) => sum + s.days, 0);
console.log(total);
`,
    },
    {
      say: `<p>A type can also promise what a function <i>won't</i> do. <code>readonly</code> in front of a property says "look, don't
        change", and <code>readonly number[]</code> is a list you may read but not push to or sort.</p>
        <p>That last one matters, because <code>sort()</code> sorts the list itself, in place, for everyone who holds it. And it has a
        second surprise: without help it sorts numbers <b>as text</b>, so 100 comes before 84. You help it with a function that says which
        of two comes first: <code>(a, b) => a - b</code> gives less than zero when a is smaller.</p>
        <p class="aside"><code>readonly</code> is erased like every type. It stops you while you write, not the program while it runs.</p>`,
      task: 'Two bugs in <code>median</code> (the middle one when they stand in order): it shuffles its caller\'s list, and it sorts as text. Say <code>readonly</code> in the parameter and repair what the checker then finds, and what it can\'t.',
      code: T`
function median(list: number[]) {
  const sorted = list.sort();
  return sorted[Math.floor(sorted.length / 2)];
}

const tempos = [100, 84, 126, 96, 9];
console.log(median(tempos));   // should be 96
console.log(tempos);           // should be as it was
`,
      ...ask({ values: [['median([100, 84, 126, 96, 9])', 96, 'In order they are 9, 84, 96, 100, 126. Is it still sorting as text?'], ['median([5])', 5], ['tempos', [100, 84, 126, 96, 9], 'The caller\'s list was put in another order. Sort a copy: <code>[...list]</code>.']],
        types: [['Equal<Parameters<typeof median>[0], readonly number[]>', 'true', 'It works. Now say so in the type, so that nobody breaks it later: <code>list: readonly number[]</code>.']] }),
      hints: ['After <code>list: readonly number[]</code> the checker says there is no sort on it. Good: that was the first bug.', '<code>const sorted = [...list].sort((a, b) => a - b);</code>'],
      solution: T`
function median(list: readonly number[]) {
  const sorted = [...list].sort((a, b) => a - b);
  return sorted[Math.floor(sorted.length / 2)];
}

const tempos = [100, 84, 126, 96, 9];
console.log(median(tempos));   // should be 96
console.log(tempos);           // should be as it was
`,
    },
    {
      say: `<p>In many languages a thing has to say that it is a Song before it may go where a Song is wanted. TypeScript only looks at the
        shape: if it has what is asked for, with the right types, it fits. More than that is fine too. This is called <b>structural
        typing</b>.</p>
        <p>So ask for as little as you need. A function that adds up lengths doesn't need songs; it needs things that have a length. Written
        that way it takes songs, takes and silences, and anything you think of next year.</p>`,
      task: 'Change the type of the parameter (only that) so that <code>total</code> takes all three lists.',
      code: T`
type Song = { title: string; seconds: number };
type Take = {
  file: string; seconds: number; stereo: boolean;
};

const songs: Song[] = [{ title: "ferry", seconds: 187 }];
const takes: Take[] = [
  { file: "rain.wav", seconds: 42, stereo: true },
];
const gaps = [{ seconds: 4 }, { seconds: 6 }];

function total(things: Song[]) {
  return things.reduce((sum, t) => sum + t.seconds, 0);
}

console.log(total(songs), total(takes), total(gaps));
`,
      ...ask({ values: [['[total(songs), total(takes), total(gaps)]', [187, 42, 10]]],
        types: [['type: Song[] extends Parameters<typeof total>[0] ? Take[] extends Parameters<typeof total>[0] ? true : false : false', 'true', 'It should take songs and takes.'], ['type: { title: string }[] extends Parameters<typeof total>[0] ? false : true', 'true', 'Now it takes anything, even things without <code>seconds</code>. Ask for exactly what you use.']] }),
      hints: ['What does the function use? Only <code>seconds</code>.', '<code>things: { seconds: number }[]</code>'],
      solution: T`
type Song = { title: string; seconds: number };
type Take = {
  file: string; seconds: number; stereo: boolean;
};

const songs: Song[] = [{ title: "ferry", seconds: 187 }];
const takes: Take[] = [
  { file: "rain.wav", seconds: 42, stereo: true },
];
const gaps = [{ seconds: 4 }, { seconds: 6 }];

function total(things: { seconds: number }[]) {
  return things.reduce((sum, t) => sum + t.seconds, 0);
}

console.log(total(songs), total(takes), total(gaps));
`,
    },
    {
      say: `<p>One exception, and it is there for your typos. When you write an object right where a shape is wanted, a property the shape
        doesn't know is an error. Nobody writes <code>volum: 0.5</code> on purpose.</p>
        <p>But an object that comes along under a name may have extra properties, that's structural typing again. So the same typo slips
        through if the object is made first and handed over later. With an optional property, there isn't even something missing to
        complain about.</p>
        <p>The cure is to say what the object is where you make it: <code>const quiet: Options = { … }</code>.</p>`,
      task: 'The quiet one plays at full volume. Annotate <code>quiet</code>, read what the checker finds, and repair it.',
      code: T`
type Options = { volume?: number; loop?: boolean };

function play(file: string, o: Options) {
  return file + " at " + (o.volume ?? 1);
}

const quiet = { volum: 0.2, loop: true };
console.log(play("rain.wav", quiet));
`,
      ...ask({ values: [['play("rain.wav", quiet)', 'rain.wav at 0.2', 'Look closely at the name of the property.'], ['play("a.wav", {})', 'a.wav at 1', 'Leave <code>play</code> as it is.']],
        types: [['Equal<typeof quiet, Options>', 'true', 'The typo is gone. Now annotate <code>quiet: Options</code>, so that the checker catches the next one.']] }),
      hints: ['<code>const quiet: Options = { volum: 0.2, loop: true };</code> and look at the message.'],
      solution: T`
type Options = { volume?: number; loop?: boolean };

function play(file: string, o: Options) {
  return file + " at " + (o.volume ?? 1);
}

const quiet: Options = { volume: 0.2, loop: true };
console.log(play("rain.wav", quiet));
`,
    },
    {
      say: `<p>A type is a small decision about the world. Here is one to make.</p>`,
      quiz: {
        q: 'A gig list. For some gigs the fee isn\'t known yet, and some are played for free. How do you write the fee?',
        options: ['<code>fee: number</code>, with 0 when it isn\'t known yet', '<code>fee: number</code>, with -1 when it isn\'t known yet', '<code>fee: string</code>, so that it can say "?"', '<code>fee?: number</code>, and 0 only for a gig played for free'],
        answer: 3, why: 'Two different facts get two different values, and the checker makes every piece of code that adds up fees think about the unknown ones.',
        wrong: { 0: 'Then "unknown" and "free" are the same, and nobody can tell them apart afterwards.', 1: 'It works until somebody adds the fees up. A number that isn\'t a number is a trap the checker can\'t see.', 2: 'Then every sum has to turn text into numbers first, and "300 euro" fits as well.' },
      },
    },
  ],
  outro: 'You can say what a thing has, what may be missing and what stays as it is. Next: values that can be one thing or another.',
};

export default [check, lists, shapes];
