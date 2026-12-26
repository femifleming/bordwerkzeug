// typescript, chapter 1 (second part): either-or types, what a function promises, classes.
import { T, ask, esc } from './kit.js';

const unions = {
  id: 'unions', title: 'one or the other', minutes: 32,
  blurb: 'unions, narrowing, and making the impossible impossible to write down',
  steps: [
    {
      say: `<p>An oscillator can be a sine, a square or a saw. If you type that as <code>string</code>, then "squre" is fine too, and so is
        "banana".</p>
        <p>A piece of text can be a type by itself: <code>"sine"</code> as a type means "exactly this text". That is a <b>literal
        type</b>. And <code>|</code> between types means "or":</p>
        <pre>type Side = "left" | "right";</pre>
        <p>That is a <b>union</b>. The words are ordinary text when the program runs; the checker just knows which ones there are.</p>`,
      task: 'Write a type <code>Wave</code> with the words sine, square, saw and noise, and use it for the parameter. Then repair what the checker finds.',
      code: T`
function harmonics(wave: string) {
  if (wave === "sine") return "only the first";
  if (wave === "square") return "the odd ones";
  if (wave === "saw") return "all of them";
  return "none: it is noise";
}

console.log(harmonics("saw"));
console.log(harmonics("squre"));
`,
      ...ask({ values: [['harmonics("square")', 'the odd ones']],
        types: [['type: Equal<Wave, "sine" | "square" | "saw" | "noise">', 'true', '<code>Wave</code> should be exactly the four words, with <code>|</code> between them.'], ['type: Equal<Parameters<typeof harmonics>[0], Wave>', 'true', 'Now give the parameter that type: <code>wave: Wave</code>.']],
        out: r => r.printed[1] === 'the odd ones' ? true : `The last line says "${esc(r.printed[1] || '')}". It was meant to be about the square wave.` }),
      hints: ['<code>type Wave = "sine" | "square" | "saw" | "noise";</code>', '<code>===</code> asks "are these the same?". Leave it as it is: with the right types the checker watches these comparisons too.'],
      solution: T`
type Wave = "sine" | "square" | "saw" | "noise";

function harmonics(wave: Wave) {
  if (wave === "sine") return "only the first";
  if (wave === "square") return "the odd ones";
  if (wave === "saw") return "all of them";
  return "none: it is noise";
}

console.log(harmonics("saw"));
console.log(harmonics("square"));
`,
    },
    {
      say: `<p>A union can join any types. Say a length may be given in seconds (<code>90</code>) or as text (<code>"1:30"</code>):
        <code>number | string</code>.</p>
        <p>Inside the function you may only do what works for <b>both</b>, until you find out which it is. <code>typeof t</code> asks,
        and answers with a word: <code>"number"</code>, <code>"string"</code>, <code>"boolean"</code>, <code>"object"</code>,
        <code>"undefined"</code>, <code>"function"</code>.</p>
        <p>The checker follows your questions. After <code>if (typeof t === "number") return …</code> it knows that below that line
        <code>t</code> must be text. This is called <b>narrowing</b>. Put your cursor on <code>t</code> in different places and watch the type
        change.</p>`,
      task: 'Finish <code>toSeconds</code>: a number comes back as it is, and "1:30" becomes 90.',
      code: T`
function toSeconds(t: number | string): number {
  const [minutes, seconds] = t.split(":");
  return Number(minutes) * 60 + Number(seconds);
}

console.log(toSeconds("1:30"), toSeconds(45));
`,
      ...ask({ values: [['toSeconds("1:30")', 90], ['toSeconds(45)', 45], ['toSeconds("10:05")', 605], ['toSeconds(0)', 0, 'Zero is a number too. Ask with <code>typeof</code>, not with <code>if (t)</code>.']],
        types: [['Equal<Parameters<typeof toSeconds>[0], number | string>', 'true', 'It should still take both.']] }),
      hints: ['First deal with numbers and be done: <code>if (typeof t === "number") return t;</code>', '<code>"1:30".split(":")</code> cuts a text at every colon and gives <code>["1", "30"]</code>.'],
      solution: T`
function toSeconds(t: number | string): number {
  if (typeof t === "number") return t;
  const [minutes, seconds] = t.split(":");
  return Number(minutes) * 60 + Number(seconds);
}

console.log(toSeconds("1:30"), toSeconds(45));
`,
    },
    {
      say: `<p>The union you'll meet most is "something, or nothing". <code>list.find(…)</code> gives the first item that gets a yes, or
        <code>undefined</code> when none does. So its type is <code>Song | undefined</code>, and the checker makes you deal with the second
        half. (There is also <code>null</code>: a nothing that somebody put there on purpose.)</p>
        <p>There are two short ways to say "or else", and one is a trap:</p>
        <ul><li><code>a || b</code> takes b when a is <b>anything that counts as false</b>: undefined, null, but also <code>0</code>,
        <code>""</code> and <code>NaN</code>.</li>
        <li><code>a ?? b</code> takes b only when a is undefined or null.</li></ul>`,
      task: 'A muted channel (volume 0) comes out at 0.8, and a channel that doesn\'t exist crashes. Repair both: a missing channel gives 0.',
      code: T`
type Channel = { name: string; volume?: number };
const mixer: Channel[] = [
  { name: "kick", volume: 0.9 },
  { name: "hiss", volume: 0 },
  { name: "bass" },              // never set: 0.8 is usual
];

function level(name: string) {
  const channel = mixer.find(c => c.name === name);
  return channel.volume || 0.8;
}

console.log(level("kick"), level("hiss"), level("bass"));
`,
      ...ask({ values: [['level("kick")', 0.9], ['level("hiss")', 0, 'It was set to 0 on purpose. <code>||</code> can\'t tell 0 from nothing.'], ['level("bass")', 0.8], ['level("choir")', 0, 'There is no channel with that name, so <code>find</code> gave undefined.']] }),
      hints: ['Early return: <code>if (!channel) return 0;</code>. Below that line the channel is there, and the checker knows.', 'Then <code>return channel.volume ?? 0.8;</code>'],
      solution: T`
type Channel = { name: string; volume?: number };
const mixer: Channel[] = [
  { name: "kick", volume: 0.9 },
  { name: "hiss", volume: 0 },
  { name: "bass" },              // never set: 0.8 is usual
];

function level(name: string) {
  const channel = mixer.find(c => c.name === name);
  if (!channel) return 0;
  return channel.volume ?? 0.8;
}

console.log(level("kick"), level("hiss"), level("bass"));
`,
    },
    {
      say: `<p>Now the pattern that carries most good TypeScript. A score is a list of events: notes, rests, chords. Each kind has its own
        properties. Give every kind one property they share, with a different literal in it:</p>
        <pre>type Note = {
  kind: "note"; pitch: number; beats: number;
};
type Rest = { kind: "rest"; beats: number };</pre>
        <p><code>Note | Rest</code> is a <b>discriminated union</b>: look at <code>kind</code> and you know which one you hold, and so does the
        checker. <code>switch</code> is the usual way to look:</p>
        <pre>switch (e.kind) {
  case "note": return e.pitch;    // a Note
  case "rest": return "silence";  // a Rest
}</pre>`,
      task: 'Add a kind <code>"chord"</code> with <code>pitches</code> (a list of numbers) and <code>beats</code>, and make <code>show</code> handle it: "60+64+67 for 2".',
      code: T`
type Note = { kind: "note"; pitch: number; beats: number };
type Rest = { kind: "rest"; beats: number };
type Event = Note | Rest;

function show(e: Event): string {
  switch (e.kind) {
    case "note": return e.pitch + " for " + e.beats;
    case "rest": return "silence for " + e.beats;
  }
}

const score: Event[] = [
  { kind: "note", pitch: 72, beats: 1 },
  { kind: "rest", beats: 1 },
  { kind: "chord", pitches: [60, 64, 67], beats: 2 },
];
console.log(score.map(show).join("\n"));
`,
      ...ask({ values: [['show({ kind: "chord", pitches: [60, 64, 67], beats: 2 })', '60+64+67 for 2', '<code>pitches.join("+")</code> makes one text of a list.'], ['show({ kind: "note", pitch: 72, beats: 1 })', '72 for 1'], ['show({ kind: "rest", beats: 3 })', 'silence for 3']],
        types: [['type: { kind: "chord"; pitches: number[]; beats: number } extends Event ? true : false', 'true', 'A chord should be one of the events.'], ['type: { kind: "chord"; beats: number } extends Event ? false : true', 'true', 'A chord without pitches should not be allowed.'], ['type: { kind: "rest"; beats: number } extends Event ? true : false', 'true', 'A rest should still need nothing but its beats.']] }),
      hints: ['<code>type Chord = { kind: "chord"; pitches: number[]; beats: number };</code>, and add it to the union.', 'As soon as it is in the union, look at what the checker says about <code>show</code>: a way through has no return.'],
      solution: T`
type Note = { kind: "note"; pitch: number; beats: number };
type Rest = { kind: "rest"; beats: number };
type Chord = {
  kind: "chord"; pitches: number[]; beats: number;
};
type Event = Note | Rest | Chord;

function show(e: Event): string {
  switch (e.kind) {
    case "note": return e.pitch + " for " + e.beats;
    case "rest": return "silence for " + e.beats;
    case "chord":
      return e.pitches.join("+") + " for " + e.beats;
  }
}

const score: Event[] = [
  { kind: "note", pitch: 72, beats: 1 },
  { kind: "rest", beats: 1 },
  { kind: "chord", pitches: [60, 64, 67], beats: 2 },
];
console.log(score.map(show).join("\n"));
`,
    },
    {
      say: `<p>You added a kind, and the checker showed you the place that didn't know it yet. That only happened because
        <code>show</code> promised to return a string. In a function that returns nothing, a forgotten kind would pass in silence.</p>
        <p>There is a type for "this can't happen": <code>never</code>. Nothing fits in it. So if you hand what is left over, after all
        the cases, to a function that takes <code>never</code>, the checker is content exactly when nothing is left over:</p>
        <pre>function missed(x: never): never {
  throw new Error("missed one");
}</pre>
        <p>(<code>throw</code> stops the program with an error. In the program, <code>JSON.stringify</code> writes the value out as text.)
        This is an
        <b>exhaustiveness check</b>. Add a kind next year, and every switch in the program that ends this way lights up.</p>`,
      task: 'Somebody added "slide" to the union, and the count is wrong: 3 beats instead of 7. Put <code>missed(e)</code> in the <code>default</code> case, see what lights up, and repair it.',
      code: T`
type Event =
  | { kind: "note"; pitch: number; beats: number }
  | { kind: "rest"; beats: number }
  | { kind: "slide"; from: number; to: number;
      beats: number };

function missed(x: never): never {
  throw new Error("missed: " + JSON.stringify(x));
}

function count(score: Event[]) {
  let beats = 0;
  for (const e of score) {
    switch (e.kind) {
      case "note": beats += e.beats; break;
      case "rest": beats += e.beats; break;
      default:
    }
  }
  return beats;
}

console.log(count([
  { kind: "note", pitch: 60, beats: 1 },
  { kind: "slide", from: 60, to: 72, beats: 4 },
  { kind: "rest", beats: 2 },
]));
`,
      ...ask({ values: [['count([{ kind: "note", pitch: 60, beats: 1 }, { kind: "slide", from: 60, to: 72, beats: 4 }, { kind: "rest", beats: 2 }])', 7, 'The slide\'s 4 beats aren\'t counted yet.', 'count of 1 + 4 + 2 beats'],
        ['(() => { try { count([{ kind: "gong", beats: 1 }]); return "nothing"; } catch (e) { return "an error"; } })()', 'an error', 'The count is right now. Also put <code>missed(e);</code> after <code>default:</code>, for the kind that comes next year.', 'a kind nobody knows']] }),
      hints: ['<code>default: missed(e);</code> and read the message: it names the kind that is left over.', '<code>beats += e.beats</code> is short for <code>beats = beats + e.beats</code>. <code>break</code> ends a case; without it the program would run on into the next one.'],
      solution: T`
type Event =
  | { kind: "note"; pitch: number; beats: number }
  | { kind: "rest"; beats: number }
  | { kind: "slide"; from: number; to: number;
      beats: number };

function missed(x: never): never {
  throw new Error("missed: " + JSON.stringify(x));
}

function count(score: Event[]) {
  let beats = 0;
  for (const e of score) {
    switch (e.kind) {
      case "note": beats += e.beats; break;
      case "rest": beats += e.beats; break;
      case "slide": beats += e.beats; break;
      default: missed(e);
    }
  }
  return beats;
}

console.log(count([
  { kind: "note", pitch: 60, beats: 1 },
  { kind: "slide", from: 60, to: 72, beats: 4 },
  { kind: "rest", beats: 2 },
]));
`,
    },
    {
      say: `<p>The same pattern does something better than describing: it can make nonsense impossible to write down.</p>
        <p>Below, an upload is one object with four optional things in it. Nothing stops it from being busy <i>and</i> failed, or done
        without an address. Every function that uses it has to wonder. As a union, each state has what belongs to it and nothing
        else.</p>`,
      task: 'Make <code>Upload</code> a union with a property <code>state</code>: "waiting" (nothing more), "busy" with <code>percent</code>, "done" with <code>url</code>, "failed" with <code>why</code>. Then rewrite <code>line</code>. The texts stay the same.',
      code: T`
type Upload = {
  busy: boolean;
  percent?: number;
  url?: string;
  why?: string;
};

function line(u: Upload): string {
  if (u.why) return "failed: " + u.why;
  if (u.url) return "done: " + u.url;
  if (u.busy) return "busy, " + u.percent + "%";
  return "waiting";
}

console.log(line({ busy: true, why: "no disk", url: "a" }));
`,
      ...ask({ values: [['line({ state: "waiting" })', 'waiting'], ['line({ state: "busy", percent: 0 })', 'busy, 0%'], ['line({ state: "done", url: "/rain" })', 'done: /rain'], ['line({ state: "failed", why: "" })', 'failed: ', 'Look at <code>state</code>, not at whether there is a text.']],
        types: [['type: { state: "waiting" } extends Upload ? { state: "busy"; percent: number } extends Upload ? { state: "done"; url: string } extends Upload ? { state: "failed"; why: string } extends Upload ? true : false : false : false : false', 'true', 'One of the four states isn\'t in <code>Upload</code> yet, or its property has another name or type.'],
          ['type: { state: "done" } extends Upload ? false : true', 'true', '"done" without a <code>url</code> is still allowed. In its own state the property isn\'t optional.'], ['type: "percent" extends keyof Upload ? false : true', 'true', 'Every state still has a <code>percent</code>. Give each state its own object type, with <code>|</code> between them.']] }),
      hints: ['Start with <code>type Upload =</code> and then <code>| { state: "waiting" }</code> and <code>| { state: "busy"; percent: number }</code>, one per line.', 'In <code>line</code>: a <code>switch (u.state)</code> with four cases. Change the example at the bottom too.'],
      solution: T`
type Upload =
  | { state: "waiting" }
  | { state: "busy"; percent: number }
  | { state: "done"; url: string }
  | { state: "failed"; why: string };

function line(u: Upload): string {
  switch (u.state) {
    case "waiting": return "waiting";
    case "busy": return "busy, " + u.percent + "%";
    case "done": return "done: " + u.url;
    case "failed": return "failed: " + u.why;
  }
}

console.log(line({ state: "failed", why: "no space" }));
`,
    },
    {
      say: `<p>Unions are cheap, so it's tempting to use them for every list of words. One question sorts it out: <b>who decides what the
        words are, and when?</b></p>`,
      quiz: {
        q: 'Which of these should stay a plain <code>string</code>?',
        options: ['The state of a tape machine: stopped, playing, recording', 'The name of a filter type your synth supports', 'The city of a gig', 'The channel layout: mono, stereo, quad'],
        answer: 2, why: 'People add cities while the program runs. A union is fixed when the code is written: it suits words that the code itself has to know, because there is an <code>if</code> or a <code>case</code> for each.',
        wrong: { 0: 'These three are in the code: every button does something different for each. A union catches the forgotten one.', 1: 'Each type has its own formula in your code. A name without a formula should be an error.', 3: 'The number of layouts is small, and the code does something different for each.' },
      },
    },
  ],
  outro: 'Unions, narrowing and never: from here on, the checker helps you think about the cases. Next, what a function promises, and the types that promise nothing.',
};

const functions = {
  id: 'functions', title: 'what a function promises', minutes: 28,
  blurb: 'functions as values, overloads, unknown against any, and why "as" can lie',
  steps: [
    {
      say: `<p>You have been handing functions to <code>map</code> and <code>filter</code>. So a function is a value, and it has a type. It
        looks like an arrow function without its insides:</p>
        <pre>type Shape = (t: number) => number;</pre>
        <p>"Takes a number, gives a number." The names in the brackets are only there to be read. When a function gives back nothing
        worth having, the type after the arrow is <code>void</code>.</p>
        <p>If you hand over an arrow function where such a type is wanted, you needn't annotate its parameters: the checker fills them in
        from the place where it goes.</p>`,
      task: 'Write <code>render(length, shape)</code>: a list of <code>length</code> numbers, where number i is <code>shape(i / length)</code>. Give both parameters a type.',
      code: T`
function render(length, shape) {
  const out: number[] = [];
  return out;
}

const saw = render(4, t => 2 * t - 1);
const square = render(4, t => (t < 0.5 ? 1 : -1));
console.log(saw, square);
`,
      ...ask({ values: [['render(4, t => 2 * t - 1)', [-1, -0.5, 0, 0.5]], ['render(2, t => t < 0.5 ? 1 : -1)', [1, -1]], ['render(0, t => t)', []]],
        types: [['Equal<typeof render, (length: number, shape: (t: number) => number) => number[]>', 'true', 'The first is a number, the second a function from number to number.']] }),
      hints: ['<code>length: number, shape: (t: number) => number</code>', '<code>for (let i = 0; i &lt; length; i++) out.push(shape(i / length));</code>', '<code>a ? b : c</code> is a small if: b when a is true, otherwise c.'],
      solution: T`
type Shape = (t: number) => number;

function render(length: number, shape: Shape) {
  const out: number[] = [];
  for (let i = 0; i < length; i++) {
    out.push(shape(i / length));
  }
  return out;
}

const saw = render(4, t => 2 * t - 1);
const square = render(4, t => (t < 0.5 ? 1 : -1));
console.log(saw, square);
`,
    },
    {
      say: `<p>Three ways to be flexible about what comes in:</p>
        <ul><li><code>gain = 1</code>, a <b>default</b>: used when nothing is given. The type is worked out from it.</li>
        <li><code>name?: string</code>, optional: it may be left out, and then it is undefined.</li>
        <li><code>...levels: number[]</code>, a <b>rest parameter</b>: however many come, they arrive as one list.</li></ul>
        <p>When a function has more than two or three parameters, or several of the same type in a row, take one object with names instead.
        <code>fade(2, 0.5, true)</code> tells a reader nothing; <code>fade({ seconds: 2, to: 0.5 })</code> does.</p>`,
      task: 'Write <code>mix(gain, ...levels)</code>: the sum of the levels, times the gain, never above 1. And <code>fade</code>, which takes one object: <code>seconds</code>, <code>to</code> (0 when left out) and gives the text "fade to 0 in 2 s".',
      code: T`
function mix(gain: number) {
  return gain;
}

function fade(o: { seconds: number }) {
  return "fade";
}

console.log(mix(0.5, 0.4, 0.8, 0.4));
console.log(fade({ seconds: 2 }));
console.log(fade({ seconds: 3, to: 0.5 }));
`,
      ...ask({ values: [['mix(0.5, 0.4, 0.8, 0.4)', 0.8], ['mix(1, 0.9, 0.9)', 1, 'Never above 1: <code>Math.min(1, …)</code>.'], ['mix(1)', 0], ['fade({ seconds: 2 })', 'fade to 0 in 2 s'], ['fade({ seconds: 3, to: 0.5 })', 'fade to 0.5 in 3 s'], ['fade({ seconds: 1, to: 0 })', 'fade to 0 in 1 s']],
        types: [['type: Equal<Parameters<typeof mix>, [gain: number, ...levels: number[]]>', 'true', '<code>mix</code> should take a gain, and then any number of numbers.'], ['type: { seconds: number } extends Parameters<typeof fade>[0] ? {} extends Parameters<typeof fade>[0] ? false : true : false', 'true', 'In <code>fade</code>, <code>to</code> may be left out and <code>seconds</code> may not.']] }),
      hints: ['<code>function mix(gain: number, ...levels: number[])</code>, and then reduce.', 'Destructure in the brackets: <code>function fade({ seconds, to = 0 }: { seconds: number; to?: number })</code>'],
      solution: T`
function mix(gain: number, ...levels: number[]) {
  const sum = levels.reduce((a, b) => a + b, 0);
  return Math.min(1, sum * gain);
}

type Fade = { seconds: number; to?: number };
function fade({ seconds, to = 0 }: Fade) {
  return ` + '`fade to ${to} in ${seconds} s`' + T`;
}

console.log(mix(0.5, 0.4, 0.8, 0.4));
console.log(fade({ seconds: 2 }));
console.log(fade({ seconds: 3, to: 0.5 }));
`,
    },
    {
      say: `<p>Here is a function that goes both ways: give it a note number and it says the name, give it a name and it says the number. It
        works. But its answer is <code>string | number</code>, so everybody who calls it has to ask which one came back, even though they know
        what they put in.</p>
        <p><b>Overloads</b> say it properly: write the heads of the function first, one per way of calling it, and then the one that does the
        work. Callers see only the heads.</p>
        <pre>function twice(x: number): number;
function twice(x: string): string;
function twice(x: number | string) { … }</pre>
        <p>Use them seldom. The checker doesn't check that the insides keep each promise, and two functions with clear names are often better.
        In a library with one well known name they earn their place.</p>`,
      task: 'Put two heads above <code>note</code>, so that the two lines at the bottom are fine. The function itself is right.',
      code: T`
const names = ["C", "C#", "D", "D#", "E", "F",
  "F#", "G", "G#", "A", "A#", "B"];

function note(x: number | string) {
  if (typeof x === "number") {
    return names[x % 12] + (Math.floor(x / 12) - 1);
  }
  const octave = Number(x.slice(-1));
  return names.indexOf(x.slice(0, -1)) + 12 * (octave + 1);
}

console.log(note(69).toLowerCase());
console.log(note("A4") + 12);
`,
      ...ask({ values: [['note(69)', 'A4'], ['note("C4")', 60]],
        types: [['note(60)', 'string', 'A number goes in, a <code>string</code> comes out: that is the first head.'], ['note("A4")', 'number', 'A string goes in, a <code>number</code> comes out: that is the second head.']] }),
      hints: ['<code>function note(x: number): string;</code> with a semicolon and no braces.', 'And <code>function note(x: string): number;</code> under it, right above the function.'],
      solution: T`
const names = ["C", "C#", "D", "D#", "E", "F",
  "F#", "G", "G#", "A", "A#", "B"];

function note(x: number): string;
function note(x: string): number;
function note(x: number | string) {
  if (typeof x === "number") {
    return names[x % 12] + (Math.floor(x / 12) - 1);
  }
  const octave = Number(x.slice(-1));
  return names.indexOf(x.slice(0, -1)) + 12 * (octave + 1);
}

console.log(note(69).toLowerCase());
console.log(note("A4") + 12);
`,
    },
    {
      say: `<p>Two types can hold anything at all, and they are opposites.</p>
        <p><code>any</code> means "stop checking". You may do everything with it, and whatever you take out of it is <code>any</code> too, so
        it spreads. It switches the checker off, one name at a time.</p>
        <p><code>unknown</code> means "I don't know yet". You may do nothing with it until you have found out what it is. It keeps the
        checker on.</p>
        <p>When you really don't know what is coming, <code>unknown</code> is the honest one.</p>`,
      task: 'The checker says nothing, and the program crashes. Change <code>any</code> to <code>unknown</code> and let it lead you: a list says how many there are, text is measured, a number is itself, and anything else counts as 0.',
      code: T`
function size(x: any): number {
  return x.length.valueOf();
}

console.log(size([1, 2, 3]));
console.log(size("rain"));
console.log(size(7));
console.log(size(null));
`,
      ...ask({ values: [['size([1, 2, 3])', 3], ['size("rain")', 4], ['size(7)', 7], ['size(null)', 0], ['size(undefined)', 0], ['size({ length: "x" })', 0, 'An object that isn\'t a list counts as 0.'], ['size([])', 0]],
        types: [['Equal<Parameters<typeof size>[0], unknown>', 'true', 'The parameter should be <code>unknown</code>.']] }),
      hints: ['<code>Array.isArray(x)</code> asks whether something is a list; <code>typeof</code> does the rest.', 'One question per line, each with its own return: <code>if (typeof x === "string") return x.length;</code>'],
      solution: T`
function size(x: unknown): number {
  if (Array.isArray(x)) return x.length;
  if (typeof x === "string") return x.length;
  if (typeof x === "number") return x;
  return 0;
}

console.log(size([1, 2, 3]));
console.log(size("rain"));
console.log(size(7));
console.log(size(null));
`,
    },
    {
      say: `<p><code>x as Song</code> tells the checker "believe me, this is a Song". It is called a <b>type assertion</b>, and nobody checks
        it: not the compiler, and not the program when it runs. <code>x!</code> is its little brother: "believe me, this is not
        undefined".</p>
        <p>If you are wrong, nothing happens at that line. The crash comes later and somewhere else, in code that did nothing wrong. That
        is what makes these bugs slow to find.</p>
        <p>There is an honest version. A function whose return type is <code>x is Song</code> is a <b>type guard</b>: it answers true or false,
        and on true the checker narrows. You still have to write the test, and it should be as strict as the type.</p>`,
      task: 'The crash is in <code>shout</code>, and the lie is in <code>load</code>. Finish the guard <code>isSong</code> and use it in <code>load</code>: anything that isn\'t a song gives <code>undefined</code>.',
      code: T`
type Song = { title: string; bpm: number };

function isSong(x: unknown): x is Song {
  return typeof x === "object";
}

function load(text: string): Song | undefined {
  return JSON.parse(text) as Song;
}

function shout(song: Song | undefined) {
  if (!song) return "no song";
  return song.title.toUpperCase();
}

console.log(shout(load('{ "title": "ferry", "bpm": 96 }')));
console.log(shout(load('{ "name": "ferry" }')));
`,
      ...ask({ values: [['load(\'{ "title": "ferry", "bpm": 96 }\')', { title: 'ferry', bpm: 96 }], ['load(\'{ "name": "ferry" }\')', undefined, 'It has no title, so it isn\'t a song.'], ['load(\'{ "title": "ferry", "bpm": "fast" }\')', undefined, 'Its bpm is text. The type promises a number, so the guard has to look.'], ['load("null")', undefined, '<code>typeof null</code> is <code>"object"</code>, an old mistake of JavaScript that can\'t be taken back. Ask for <code>x !== null</code> too.'], ['load("12")', undefined], ['load(\'{ "title": 5, "bpm": 5 }\')', undefined]] }),
      hints: ['JSON is a way to write data as text, and <code>JSON.parse</code> reads it. Its answer is <code>any</code>: that is why the lie went unnoticed.', '<code>typeof x === "object" &amp;&amp; x !== null &amp;&amp; "title" in x &amp;&amp; typeof x.title === "string"</code>, and the same for bpm. <code>&amp;&amp;</code> means "and also"; <code>"title" in x</code> asks whether there is such a property.', 'In load: <code>const x: unknown = JSON.parse(text); return isSong(x) ? x : undefined;</code>'],
      solution: T`
type Song = { title: string; bpm: number };

function isSong(x: unknown): x is Song {
  return typeof x === "object" && x !== null
    && "title" in x && typeof x.title === "string"
    && "bpm" in x && typeof x.bpm === "number";
}

function load(text: string): Song | undefined {
  const x: unknown = JSON.parse(text);
  return isSong(x) ? x : undefined;
}

function shout(song: Song | undefined) {
  if (!song) return "no song";
  return song.title.toUpperCase();
}

console.log(shout(load('{ "title": "ferry", "bpm": 96 }')));
console.log(shout(load('{ "name": "ferry" }')));
`,
    },
    {
      say: `<p>Assertions aren't forbidden. Sometimes you do know more than the checker can. The question is what you know it from.</p>`,
      quiz: {
        q: 'Which of these is a fair use of <code>as</code> or <code>!</code>?',
        options: ['The line above put the key into the map, so <code>map.get(key)!</code> is there', 'A server\'s documentation says it always sends a title: <code>reply as Song</code>', 'The checker complains about a property, and <code>as any</code> makes it stop', 'A user typed something that ought to be a number: <code>field.value as number</code>'],
        answer: 0, why: 'You can see the proof from where you stand, and it can\'t change behind your back. Some teams still write an <code>if</code> with a <code>throw</code> there, so that the proof is checked too. It costs one line.',
        wrong: { 1: 'Documentation is a promise by somebody else. Look at what actually came in, once, where it comes in.', 2: 'The complaint was information. Silencing it moves the surprise to later.', 3: '<code>as</code> changes nothing at run time: it would still be text. And here the checker refuses, because text and numbers have nothing in common.' },
      },
    },
  ],
  outro: 'Annotate the borders, use unknown for what you don\'t know, and treat every "as" as a promise you have to keep yourself. Next: classes.',
};

const classes = {
  id: 'classes', title: 'classes, and when not', minutes: 26,
  blurb: 'things that keep a state, what stays private, implements, and the plain function you may need instead',
  steps: [
    {
      say: `<p>In <i>objects, and lists of them</i> you made one tape with two methods. What if you need five? A <b>class</b> is the mould:</p>
        <pre>class Tape {
  used = 0;          // a field, and its start
  constructor(length: number) { … }
  left() { … }       // a method
}
const a = new Tape(60);</pre>
        <p><code>new</code> makes one, called an <b>instance</b>, and hands its arguments to the <b>constructor</b>, which runs once. Inside,
        <code>this</code> is the instance you are working on. Each has its own fields; the methods are shared.</p>
        <p>In TypeScript a class is also a type: <code>const t: Tape</code> means anything shaped like one.</p>`,
      task: 'Write the class <code>Counter</code>. It starts at the number it is given (0 when left out), <code>tick()</code> adds one and gives back the new count, <code>reset()</code> goes back to where it started.',
      code: T`
class Counter {
  count = 0;
}

const bars = new Counter(1);
bars.tick();
bars.tick();
const beats = new Counter();
beats.tick();
console.log(bars.count, beats.count);
bars.reset();
console.log(bars.count);
`,
      ...ask({ values: [['(() => { const c = new Counter(5); return [c.tick(), c.tick(), c.count]; })()', [6, 7, 7], '', 'a counter from 5: tick, tick, count'], ['(() => { const c = new Counter(5); c.tick(); c.reset(); return c.count; })()', 5, 'After a reset it should be back where it <i>started</i>. Keep the start in a field.', 'the count after a reset'], ['(() => { const a = new Counter(), b = new Counter(); a.tick(); return [a.count, b.count]; })()', [1, 0], 'Each instance should have its own count.', 'two counters, one ticked,']],
        types: [['new Counter().tick()', 'number', '<code>tick()</code> should give back the new count.']] }),
      hints: ['Two fields: <code>start: number;</code> and <code>count: number;</code>, both filled in the constructor.', '<code>constructor(start = 0) { this.start = start; this.count = start; }</code>', '<code>tick() { this.count += 1; return this.count; }</code>'],
      solution: T`
class Counter {
  start: number;
  count: number;
  constructor(start = 0) {
    this.start = start;
    this.count = start;
  }
  tick() {
    this.count += 1;
    return this.count;
  }
  reset() {
    this.count = this.start;
  }
}

const bars = new Counter(1);
bars.tick();
bars.tick();
const beats = new Counter();
beats.tick();
console.log(bars.count, beats.count);
bars.reset();
console.log(bars.count);
`,
    },
    {
      say: `<p>The point of a class is that it can keep something true. A fader is always between 0 and 1, whatever anybody does to it. That only
        works if nobody can reach around it.</p>
        <ul><li><code>private level</code>: the checker forbids it outside the class. It is a type, so it is erased.</li>
        <li><code>#level</code>: JavaScript's own private field. The running program forbids it too.</li>
        <li><code>readonly name</code>: set once, in the constructor.</li></ul>
        <p>And <code>get</code> makes a method that reads like a property: <code>get db() { … }</code> is asked for as
        <code>fader.db</code>, without brackets.</p>`,
      task: 'Make a <code>Fader</code> that can\'t be broken: <code>set(v)</code> keeps the value between 0 and 1, <code>value</code> can be read and not written, and the field itself is private.',
      code: T`
class Fader {
  value = 0.5;
  set(v: number) {
    this.value = v;
  }
}

const f = new Fader();
f.set(1.7);
console.log(f.value);     // 1
f.set(-3);
console.log(f.value);     // 0
`,
      ...ask({ values: [['(() => { const f = new Fader(); const out = [f.value]; for (const v of [1.7, -3, 0.25]) { f.set(v); out.push(f.value); } return out; })()', [0.5, 1, 0, 0.25], '<code>Math.min(1, Math.max(0, v))</code> keeps v between 0 and 1.', 'a new fader, then set(1.7), set(-3), set(0.25)']],
        types: [['type: Equal<{ [K in "value"]: Fader[K] }, { readonly value: number }> extends true ? true : Equal<Pick<Fader, "value">, { readonly value: number }>', 'true', 'Anybody can still write <code>f.value = 9</code>. Keep the number in a private field, and give <code>value</code> a <code>get</code> and nothing else.'],
          ['type: Exclude<keyof Fader, "value" | "set"> extends never ? true : false', 'true', 'There is something else on the outside of the fader. Make the field private.']] }),
      hints: ['<code>#v = 0.5;</code> as the field, and <code>get value() { return this.#v; }</code>', 'A getter without a matching <code>set value(…)</code> is readonly by itself.'],
      solution: T`
class Fader {
  #v = 0.5;
  get value() {
    return this.#v;
  }
  set(v: number) {
    this.#v = Math.min(1, Math.max(0, v));
  }
}

const f = new Fader();
f.set(1.7);
console.log(f.value);     // 1
f.set(-3);
console.log(f.value);     // 0
`,
    },
    {
      say: `<p>A mixer doesn't care what makes the sound. It wants things it can ask for a sample. Say that with an interface, and let
        classes promise to keep to it with <code>implements</code>:</p>
        <pre>interface Source { at(t: number): number }
class Hum implements Source { … }</pre>
        <p><code>implements</code> adds nothing to the class. It asks the checker to complain <i>here</i>, in the class, when something is missing.
        Because types are about shape, an object with an <code>at</code> would be welcome in the mixer without saying anything.</p>`,
      task: 'Write <code>Square</code> (its <code>at(t)</code> is 1 in the first half of each cycle, -1 in the second), and make <code>Mixer</code> add its sources up, divided by how many there are.',
      code: T`
interface Source { at(t: number): number }   // t in seconds

class Constant implements Source {
  constructor(readonly level: number) {}
  at() { return this.level; }
}

class Square implements Source {
  constructor(readonly hz: number) {}
}

class Mixer implements Source {
  constructor(readonly sources: Source[]) {}
  at(t: number) { return 0; }
}

const m = new Mixer([new Square(2), new Constant(0.5)]);
console.log(m.at(0), m.at(0.3));
`,
      ...ask({ values: [['[0, 0.1, 0.3, 0.5, 0.8].map(t => new Square(2).at(t))', [1, 1, -1, 1, -1], 'At 2 Hz a cycle lasts half a second. <code>(t * this.hz) % 1</code> says how far into its cycle it is, from 0 to 1.', 'a 2 Hz square at 0, 0.1, 0.3, 0.5, 0.8'], ['new Mixer([new Constant(1), new Constant(0.5)]).at(0)', 0.75], ['new Mixer([new Mixer([new Square(1)]), { at: t => t }]).at(0.5)', -0.25, 'A mixer is a source too, so mixers can sit in mixers.', 'a mixer in a mixer'], ['new Mixer([]).at(0)', 0, 'With no sources it should be silent, and 0 / 0 is NaN.']] }),
      hints: ['<code>constructor(readonly level: number) {}</code> is a shortcut of TypeScript: it makes the field and fills it.', '<code>return (t * this.hz) % 1 &lt; 0.5 ? 1 : -1;</code>', '<code>if (this.sources.length === 0) return 0;</code>, then a reduce over <code>s.at(t)</code>.'],
      solution: T`
interface Source { at(t: number): number }   // t in seconds

class Constant implements Source {
  constructor(readonly level: number) {}
  at() { return this.level; }
}

class Square implements Source {
  constructor(readonly hz: number) {}
  at(t: number) { return (t * this.hz) % 1 < 0.5 ? 1 : -1; }
}

class Mixer implements Source {
  constructor(readonly sources: Source[]) {}
  at(t: number) {
    if (this.sources.length === 0) return 0;
    const all = this.sources.map(s => s.at(t));
    const sum = all.reduce((a, b) => a + b, 0);
    return sum / this.sources.length;
  }
}

const m = new Mixer([new Square(2), new Constant(0.5)]);
console.log(m.at(0), m.at(0.3));
`,
    },
    {
      say: `<p>A bug hunt that every JavaScript programmer has been through. A metronome gets a function to call on each beat, and it calls it.
        The program dies: <code>this</code> is undefined.</p>
        <p><code>this</code> is decided by <b>how a function is called</b>, not by where it was written. <code>log.add("x")</code> has a thing before
        the dot. But <code>beat(log.add)</code> hands over the bare function; the dot stays behind, and later it is called with nothing in
        front of it.</p>
        <p>The checker doesn't catch this one by itself. A linter can: typescript-eslint has a rule for it called
        <code>unbound-method</code>.</p>`,
      task: 'Repair the last call, so that the log fills up. Leave the class and <code>beat</code> as they are.',
      code: T`
class Log {
  lines: string[] = [];
  add(text: string) {
    this.lines.push(text);
  }
}

type OnBeat = (text: string) => void;
function beat(times: number, onBeat: OnBeat) {
  for (let i = 1; i <= times; i++) onBeat("beat " + i);
}

const log = new Log();
beat(3, log.add);
console.log(log.lines);
`,
      ...ask({ values: [['log.lines', ['beat 1', 'beat 2', 'beat 3']]] }),
      hints: ['Hand over a small function that does have the dot in it.', '<code>beat(3, text => log.add(text));</code>'],
      solution: T`
class Log {
  lines: string[] = [];
  add(text: string) {
    this.lines.push(text);
  }
}

type OnBeat = (text: string) => void;
function beat(times: number, onBeat: OnBeat) {
  for (let i = 1; i <= times; i++) onBeat("beat " + i);
}

const log = new Log();
beat(3, text => log.add(text));
console.log(log.lines);
`,
    },
    {
      say: `<p>A class can <b>extend</b> another: it gets everything the other has, and adds or replaces. <code>super</code> is the one above.</p>
        <pre>class Loud extends Constant {
  override at() { return super.at() * 2; }
}</pre>
        <p>It looks like a good way to share code, and it ties the two together for good: change the one above, and everything below changes,
        also in ways nobody meant. You'll need to read it, because libraries use it. In your own code, first try <b>composition</b>: a thing
        that <i>has</i> another thing, as the mixer has sources.</p>`,
      task: 'Someone wants quieter, delayed, and quieter delayed sources, and is about to write three subclasses. Write two small classes that wrap any <code>Source</code> instead: <code>Gain(source, amount)</code> and <code>Delay(source, seconds)</code> (silent until then).',
      code: T`
interface Source { at(t: number): number }

const ramp: Source = { at: t => t };

const soft = new Gain(ramp, 0.5);
const late = new Delay(ramp, 2);
const both = new Gain(new Delay(ramp, 2), 0.5);
console.log(soft.at(4), late.at(4), late.at(1), both.at(4));
`,
      ...ask({ values: [['new Gain({ at: t => t }, 0.5).at(4)', 2], ['new Delay({ at: t => t }, 2).at(5)', 3, 'At 5 seconds you hear what the source did 2 seconds earlier.'], ['new Delay({ at: () => 1 }, 2).at(1)', 0, 'Before its time has come, a delayed source is silent.'], ['new Delay({ at: () => 1 }, 2).at(2)', 1], ['new Gain(new Delay({ at: t => t }, 2), 0.5).at(4)', 1]],
        types: [['type: Gain extends Source ? Delay extends Source ? true : false : false', 'true', 'Both should be sources themselves, so that they can wrap each other.']] }),
      hints: ['<code>class Gain implements Source { constructor(readonly source: Source, readonly amount: number) {} … }</code>', 'Classes, like const, have to be made above the line that uses them.', '<code>at(t: number) { return t &lt; this.seconds ? 0 : this.source.at(t - this.seconds); }</code>'],
      solution: T`
interface Source { at(t: number): number }

class Gain implements Source {
  constructor(
    readonly source: Source,
    readonly amount: number,
  ) {}
  at(t: number) { return this.source.at(t) * this.amount; }
}
class Delay implements Source {
  constructor(
    readonly source: Source,
    readonly wait: number,
  ) {}
  at(t: number) {
    if (t < this.wait) return 0;
    return this.source.at(t - this.wait);
  }
}

const ramp: Source = { at: t => t };

const soft = new Gain(ramp, 0.5);
const late = new Delay(ramp, 2);
const both = new Gain(new Delay(ramp, 2), 0.5);
console.log(soft.at(4), late.at(4), late.at(1), both.at(4));
`,
    },
    {
      say: `<p>Coming from other languages, people put everything in classes. In JavaScript a file can hold functions and values by itself, so
        a class has to earn its place.</p>`,
      quiz: {
        q: 'Which of these should be a class?',
        options: ['A set of functions that turn seconds into beats and back', 'The settings of a program: a name, a folder, a sample rate', 'A recording session: it opens a file, counts what was written, and must never write after it is closed', 'One function that needs two numbers to do its work'],
        answer: 2, why: 'It has a state that changes, and a rule about that state which must stay true. That is what fields, methods and private are for.',
        wrong: { 0: 'There is no state: plain exported functions in one file are shorter, and easier to test.', 1: 'That is data. A type and an object are enough, and they can be copied with spread and written out as JSON.', 3: 'A class with a constructor and one method is a function that you have to call in two steps.' },
      },
    },
  ],
  outro: 'Classes for things that change and have a rule to keep, functions and plain objects for the rest. That was the language. The second half is about types that do work for you, and about programs that wait.',
};

export default [unions, functions, classes];
