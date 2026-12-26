// typescript, chapter 2 (second part): promises, and what to do when things go wrong.
import { T, ask } from './kit.js';

const orderFigure = {
  kind: 'cells', title: 'one thing at a time', frames: [
    { cells: ['print A', '', ''], names: ['running now', 'soon', 'later'], say: 'The program runs from top to bottom. Nothing can come in between.' },
    { cells: ['setTimeout(B, 0)', '', 'B'], names: ['running now', 'soon', 'later'], marks: { 2: 'new' }, say: 'A timer puts B in the queue for later, even with 0 milliseconds.' },
    { cells: ['promise.then(C)', 'C', 'B'], names: ['running now', 'soon', 'later'], marks: { 1: 'new' }, say: 'What comes after a promise goes in another queue: soon.' },
    { cells: ['print D', 'C', 'B'], names: ['running now', 'soon', 'later'], say: 'The program itself isn\'t done yet, so both wait.' },
    { cells: ['C', '', 'B'], names: ['running now', 'soon', 'later'], marks: { 0: 'here' }, say: 'Now the program is done. First everything in "soon", until it is empty.' },
    { cells: ['B', '', ''], names: ['running now', 'soon', 'later'], marks: { 0: 'here' }, say: 'Then one thing from "later". Printed: A D C B.' },
  ],
};

const WEB = `// a pretend server: a file takes as many milliseconds
// as its name has letters, times 100
const wait = (ms: number) =>
  new Promise<void>(done => setTimeout(done, ms));

export let busy = 0;     // how many at this moment
export let most = 0;     // the most at one moment

export async function sizeOf(file: string): Promise<number> {
  busy++;
  most = Math.max(most, busy);
  await wait(file.length * 100);
  busy--;
  return file.length * 1000;
}
`;

const later = {
  id: 'later', title: 'programs that wait', minutes: 34,
  blurb: 'promises, async and await, one after another or all at once',
  steps: [
    {
      say: `<p>JavaScript does one thing at a time. While your code runs, nothing else can: no button, no timer, no sound that needs an answer.
        So whatever takes long (a file, a server, a pause) isn't waited for. You say what should happen afterwards, and go on.</p>
        <p>The things to do afterwards stand in queues. Step through the picture, then run the program. A <b>promise</b> is a value that
        isn't there yet; <code>.then(f)</code> says "when it is there, call f".</p>`,
      task: 'Change only the numbers of milliseconds, so that it prints <code>one two three four</code>.',
      fig: orderFigure,
      code: T`
const say = (word: string) => console.log(word);

setTimeout(say, 0, "four");
setTimeout(say, 200, "two");
setTimeout(say, 100, "three");
say("one");
`,
      ...ask({ out: r => r.printed.join(' ') === 'one two three four' ? true : `It printed: ${r.printed.join(' ')}. The timer with the smallest number goes first.` }),
      hints: ['<code>setTimeout(f, ms, x)</code> calls <code>f(x)</code> after at least ms milliseconds.', '"one" is printed by the program itself, so it always comes before any timer.'],
      solution: T`
const say = (word: string) => console.log(word);

setTimeout(say, 300, "four");
setTimeout(say, 100, "two");
setTimeout(say, 200, "three");
say("one");
`,
    },
    {
      say: `<p>Functions inside functions inside functions get hard to read. With <b>await</b> you write it as if it were waiting:</p>
        <pre>async function play() {
  await wait(500);
  console.log("half a second later");
}</pre>
        <p><code>await</code> pauses <i>this function</i> until the promise has its value. The rest of the program goes on. It is allowed in a
        function marked <code>async</code>, and at the top of a module. An async function always gives back a promise: if you return a
        number, the type is <code>Promise&lt;number></code>.</p>
        <p>You can make a promise yourself: <code>new Promise(done => …)</code>. It is kept when somebody calls <code>done</code>.</p>
        <p>(In this bench the clock jumps: a pause of ten seconds is over at once, and still counts as ten.)</p>`,
      task: 'Write <code>wait(ms)</code>, and then <code>countIn()</code>: it prints 1, 2, 3, 4 with 500 ms after each, and gives back how long it took.',
      code: T`
function wait(ms: number): Promise<void> {
  return new Promise(done => done());
}

async function countIn() {
  const start = Date.now();
  console.log(1);
  await wait(500);
  return Date.now() - start;
}

console.log("took", await countIn());
`,
      ...ask({ values: [['(async () => { const t = Date.now(); await wait(1234); return Date.now() - t; })()', 1234, '<code>done</code> should be called by a timer.', 'the time that wait(1234) takes']],
        out: r => r.printed.slice(0, 4).join() !== '1,2,3,4' ? `It should print 1, 2, 3 and 4. I see: ${r.printed.join(', ')}.` : /2000/.test(r.printed[4] || '') ? true : `Four beats of 500 ms make 2000. The last line says "${r.printed[4]}".` }),
      hints: ['<code>return new Promise(done => setTimeout(done, ms));</code>', 'A loop with an await in it: each turn waits for the one before.'],
      solution: T`
function wait(ms: number): Promise<void> {
  return new Promise(done => setTimeout(done, ms));
}

async function countIn() {
  const start = Date.now();
  for (let beat = 1; beat <= 4; beat++) {
    console.log(beat);
    await wait(500);
  }
  return Date.now() - start;
}

console.log("took", await countIn());
`,
    },
    {
      say: `<p>The commonest mistake with promises is to forget <code>await</code>. Then you hold the promise, not the value.</p>
        <p>In JavaScript that goes wrong without a sound. A promise is an object, and an object counts as true, so
        <code>if (isFree(date))</code> is always yes. TypeScript knows the difference between <code>boolean</code> and
        <code>Promise&lt;boolean></code>, and says so.</p>`,
      task: 'Somebody got booked on a night that was taken. Repair <code>book</code>. What must its return type become?',
      code: T`
const taken = ["2031-05-10"];

async function isFree(date: string) {
  return !taken.includes(date);
}

function book(date: string): string {
  if (isFree(date)) return "booked " + date;
  return "taken, sorry";
}

console.log(book("2031-05-10"));
console.log(book("2031-05-11"));
`,
      ...ask({ values: [['book("2031-05-10")', 'taken, sorry'], ['book("2031-05-11")', 'booked 2031-05-11']],
        types: [['type: Awaited<ReturnType<typeof book>>', 'string', 'In the end, it should still give text.']],
        out: r => r.printed.join() === 'taken, sorry,booked 2031-05-11' ? true : `The calls at the bottom print ${r.printed.join(' and ').slice(0, 80)}. <code>book</code> gives a promise now, so they have to wait as well.` }),
      hints: ['<code>if (await isFree(date))</code> needs <code>async function book</code>.', 'An async function that returns text has the type <code>Promise&lt;string></code>.', 'Waiting spreads: whoever calls an async function needs an <code>await</code> too.'],
      solution: T`
const taken = ["2031-05-10"];

async function isFree(date: string) {
  return !taken.includes(date);
}

async function book(date: string): Promise<string> {
  if (await isFree(date)) return "booked " + date;
  return "taken, sorry";
}

console.log(await book("2031-05-10"));
console.log(await book("2031-05-11"));
`,
    },
    {
      say: `<p>Await in a loop does things <b>one after another</b>. Sometimes that is what you need: the second depends on the first. But
        asking a server for ten sizes, one by one, is waiting ten times for nothing.</p>
        <p>Start them all, and then wait for all: <code>Promise.all(list)</code> takes a list of promises and gives one promise for the list of
        answers, in the same order. The time is that of the slowest one.</p>`,
      task: 'The file <code>web.ts</code> is a pretend server. Make <code>total</code> ask for all sizes at once. It takes 2100 ms now, and 900 is possible.',
      code: T`
import { sizeOf } from "./web";

async function total(files: string[]) {
  let sum = 0;
  for (const file of files) sum += await sizeOf(file);
  return sum;
}

const start = Date.now();
console.log(await total(["rain", "footsteps", "ferry..."]));
console.log(Date.now() - start, "ms");
`,
      ...ask({ ts: { files: { 'web.ts': WEB } }, values: [['total(["a", "bb"])', 3000], ['total([])', 0], ['(async () => { const t = Date.now(); await total(["rain", "footsteps", "ferry..."]); return Date.now() - t; })()', 900, 'Make the list of promises first (with <code>map</code>, without await), and then wait for the whole list.', 'the milliseconds for the three files']] }),
      hints: ['<code>files.map(f => sizeOf(f))</code> starts all of them, and is a list of promises.', '<code>const sizes = await Promise.all(files.map(f => sizeOf(f)));</code> and then a reduce.'],
      solution: T`
import { sizeOf } from "./web";

async function total(files: string[]) {
  const asked = files.map(f => sizeOf(f));
  const sizes = await Promise.all(asked);
  return sizes.reduce((a, b) => a + b, 0);
}

const start = Date.now();
console.log(await total(["rain", "footsteps", "ferry..."]));
console.log(Date.now() - start, "ms");
`,
    },
    {
      say: `<p>A bug hunt. This prints "all 0 done", and only then the files. <code>forEach</code> calls the function for each item and throws away
        what comes back. If that is a promise, nobody waits for it.</p>
        <p>The checker lets it pass, because a function that gives something back may be used where nothing is expected. A linter rule catches it:
        <code>no-misused-promises</code> in typescript-eslint.</p>`,
      task: 'Repair <code>saveAll</code>, so that it is done when everything is saved, in the order of the list, one after another.',
      code: T`
import { sizeOf } from "./web";

const saved: string[] = [];

async function saveAll(files: string[]) {
  files.forEach(async file => {
    const size = await sizeOf(file);
    saved.push(file + " " + size);
  });
  return "all " + saved.length + " done";
}

console.log(await saveAll(["footsteps", "rain"]));
`,
      ...ask({ ts: { files: { 'web.ts': WEB }, probe: { most: '(async () => { const m = await import("./web"); return m.most; })()' } },
        values: [['saved', ['footsteps 9000', 'rain 4000'], 'In the order of the list: "footsteps" takes longer, and still comes first.']], out: r => r.printed[0] !== 'all 2 done' ? `It says "${r.printed[0]}". It should wait until everything is saved.` : r.took !== undefined && r.took < 1300 ? 'They were saved at the same time. The task was: one after another.' : true }),
      hints: ['A plain loop waits: <code>for (const file of files) { … }</code>, with the awaits in it.'],
      solution: T`
import { sizeOf } from "./web";

const saved: string[] = [];

async function saveAll(files: string[]) {
  for (const file of files) {
    const size = await sizeOf(file);
    saved.push(file + " " + size);
  }
  return "all " + saved.length + " done";
}

console.log(await saveAll(["footsteps", "rain"]));
`,
    },
    {
      say: `<p>Between "one by one" and "all at once" is what you need most in practice: <b>a few at a time</b>. With a thousand files, all at once
        means a thousand open connections, and a server that shows you the door.</p>
        <p>A pretty way to do it: start a few workers. Each takes the next file from the list, waits for it, and takes another, until there is
        nothing left. They can't take the same one, because between two awaits nobody interrupts.</p>`,
      task: 'Write <code>few(list, n, work)</code>: it does <code>work</code> on every item, never more than <code>n</code> at a time, and gives the answers in the order of the list.',
      code: T`
import { sizeOf } from "./web";

async function few<A, B>(
  list: A[], n: number, work: (item: A) => Promise<B>,
): Promise<B[]> {
  return Promise.all(list.map(work));
}

const files = ["rain", "footsteps", "tram", "gate", "sea"];
console.log(await few(files, 2, sizeOf));
`,
      ...ask({ ts: { files: { 'web.ts': WEB } },
        values: [
          ['(async () => { let now = 0, most = 0; const out = await few([5, 1, 4, 2, 3, 1], 2, async x => { now++; most = Math.max(most, now); await new Promise<void>(d => setTimeout(d, x * 10)); now--; return x * 2; }); return { out, most }; })()', (v) => JSON.stringify(v.out) !== '[10,2,8,4,6,2]' ? `With [5, 1, 4, 2, 3, 1] and work that doubles, I get ${JSON.stringify(v.out)}. The answers should be in the order of the list: keep the index.` : v.most > 2 ? `There were ${v.most} at work at one moment, and 2 was the limit.` : v.most < 2 ? 'Only one was at work at a time. Two were allowed, and it should use them.' : true, '', 'six jobs, two at a time'],
          ['(async () => { const t = Date.now(); await few([3, 1, 1, 1], 2, x => new Promise<void>(d => setTimeout(d, x * 100))); return Date.now() - t; })()', 300, 'While one long job runs, the other worker should go on with the short ones, and not wait for the pair to be done.', 'jobs of 300, 100, 100 and 100 ms, two at a time,'],
          ['few([] as number[], 3, async x => x)', []],
        ] }),
      hints: ['Outside the workers: <code>const out: B[] = []; let next = 0;</code>', 'A worker: <code>async function worker() { while (next &lt; list.length) { const i = next++; out[i] = await work(list[i]); } }</code>', 'Start n of them and wait for all: make a list of n promises, then <code>await Promise.all(…)</code>.'],
      solution: T`
import { sizeOf } from "./web";

async function few<A, B>(
  list: A[], n: number, work: (item: A) => Promise<B>,
): Promise<B[]> {
  const out: B[] = [];
  let next = 0;
  async function worker() {
    while (next < list.length) {
      const i = next++;
      out[i] = await work(list[i]);
    }
  }
  const workers: Promise<void>[] = [];
  for (let k = 0; k < n; k++) workers.push(worker());
  await Promise.all(workers);
  return out;
}

const files = ["rain", "footsteps", "tram", "gate", "sea"];
console.log(await few(files, 2, sizeOf));
`,
    },
    {
      say: `<p><code>Promise.all</code> has three siblings. They differ in what they do when something fails.</p>
        <ul><li><code>all</code>: every answer, or the first failure.</li>
        <li><code>allSettled</code>: for each one, how it ended. Never fails.</li>
        <li><code>any</code>: the first that succeeds.</li>
        <li><code>race</code>: the first that ends, well or badly.</li></ul>`,
      quiz: {
        q: 'You send a set of 30 photos to an archive. Some may fail, and you want to show which ones, with the reason. Which one?',
        options: ['<code>Promise.all</code>, with a message when it fails', '<code>Promise.race</code>', '<code>Promise.any</code>', '<code>Promise.allSettled</code>'],
        answer: 3, why: 'You get thirty results, each marked "fulfilled" with a value or "rejected" with a reason: a discriminated union, by the way.',
        wrong: { 0: 'You\'d hear about the first failure only, while the other uploads go on out of sight.', 1: 'It ends with the first photo that ends, and you\'d know nothing of the other 29.', 2: 'That is for the opposite case: three servers with the same file, and one answer is enough.' },
      },
    },
  ],
  outro: 'Start together what doesn\'t depend on each other, limit how many, and never let a promise go without a look. What happens when one fails is the next lesson.',
};

const failing = {
  id: 'failing', title: 'when it goes wrong', minutes: 32,
  blurb: 'throw and catch, errors with a reason, timeouts, cancelling and trying again',
  steps: [
    {
      say: `<p><code>throw</code> stops the function, and the one that called it, and so on upwards, until somebody catches it:</p>
        <pre>try { risky(); }
catch (e) { console.log("no luck"); }
finally { cleanUp(); }   // always runs</pre>
        <p>With <code>await</code> in the <code>try</code>, a promise that fails (it is <b>rejected</b>) is caught in the same way.</p>
        <p>What type is <code>e</code>? <code>unknown</code>: in JavaScript anything can be thrown, also a piece of text. So first ask:
        <code>e instanceof Error</code> means "was it made by the class Error, or one below it".</p>`,
      task: 'Write <code>reason(e)</code>: the message of an Error, a text as it is, and "something went wrong" for the rest. And make sure the light goes off, whatever happens.',
      code: T`
let light = "off";

function reason(e: unknown): string {
  return "?";
}

function record(job: () => void): string {
  light = "on";
  try {
    job();
  } catch (e) {
    return "stopped: " + reason(e);
  }
  light = "off";
  return "fine";
}

const r = record(() => { throw new Error("disk full"); });
console.log(r, "/ light", light);
`,
      ...ask({ values: [['reason(new Error("disk full"))', 'disk full'], ['reason(new RangeError("too far"))', 'too far'], ['reason("just text")', 'just text'], ['reason(null)', 'something went wrong'], ['reason({ code: 5 })', 'something went wrong'], ['[record(() => { throw "x"; }), light]', ['stopped: x', 'off'], 'After a failure the light is still on: the <code>return</code> in the catch leaves before that line.', 'a failed recording, and the light,'], ['[record(() => {}), light]', ['fine', 'off'], '', 'a good recording, and the light,']] }),
      hints: ['<code>if (e instanceof Error) return e.message;</code>, then ask for text with typeof.', 'Put <code>light = "off";</code> in a <code>finally { }</code>. It runs even after a return.'],
      solution: T`
let light = "off";

function reason(e: unknown): string {
  if (e instanceof Error) return e.message;
  if (typeof e === "string") return e;
  return "something went wrong";
}

function record(job: () => void): string {
  light = "on";
  try {
    job();
    return "fine";
  } catch (e) {
    return "stopped: " + reason(e);
  } finally {
    light = "off";
  }
}

const r = record(() => { throw new Error("disk full"); });
console.log(r, "/ light", light);
`,
    },
    {
      say: `<p>A message is for people. If the program has to decide something, give the error a class of its own, with the facts in
        properties:</p>
        <pre>class NotFound extends Error {
  constructor(readonly file: string) {
    super("there is no " + file);
  }
}</pre>
        <p><code>super(…)</code> hands the message to Error. Now a catch can ask <code>e instanceof NotFound</code> and use
        <code>e.file</code>.</p>
        <p>And the rule that goes with it: <b>catch what you can deal with, and throw the rest again</b>. An empty catch hides every mistake you'll
        make next year, your typos too.</p>`,
      task: '<code>open</code> gives a fresh project when the file isn\'t there. But it also does that when the file is damaged, and then the work gets overwritten. Let only NotFound be caught.',
      code: T`
class NotFound extends Error {
  constructor(readonly file: string) {
    super("there is no " + file);
  }
}

const disk: Record<string, string> = {
  "salt.json": '{ "tracks": 8 }',
  "ferry.json": '{ "tracks": ',
};

function read(file: string): { tracks: number } {
  if (!(file in disk)) throw new NotFound(file);
  return JSON.parse(disk[file]);
}

function open(file: string) {
  try {
    return read(file);
  } catch (e) {
    return { tracks: 0 };
  }
}

console.log(open("salt.json"), open("new.json"));
`,
      ...ask({ values: [['open("salt.json")', { tracks: 8 }], ['open("new.json")', { tracks: 0 }], ['(() => { try { return open("ferry.json"); } catch (e) { return (e as Error).name; } })()', 'SyntaxError', 'The damaged file should still be an error, for somebody higher up to show.', 'opening the damaged ferry.json']] }),
      hints: ['<code>if (e instanceof NotFound) return { tracks: 0 };</code>', 'And under it: <code>throw e;</code>', '<code>Record&lt;string, string></code> is an object with any names, where every value is text.'],
      solution: T`
class NotFound extends Error {
  constructor(readonly file: string) {
    super("there is no " + file);
  }
}

const disk: Record<string, string> = {
  "salt.json": '{ "tracks": 8 }',
  "ferry.json": '{ "tracks": ',
};

function read(file: string): { tracks: number } {
  if (!(file in disk)) throw new NotFound(file);
  return JSON.parse(disk[file]);
}

function open(file: string) {
  try {
    return read(file);
  } catch (e) {
    if (e instanceof NotFound) return { tracks: 0 };
    throw e;
  }
}

console.log(open("salt.json"), open("new.json"));
`,
    },
    {
      say: `<p>The worst failure is the one that never comes: a server that doesn't answer. So everything that goes over a network needs a limit.</p>
        <p><code>Promise.race</code> ends with whichever ends first. Let the work race against a timer that fails:</p>
        <pre>new Promise&lt;never>((_, fail) => …)</pre>
        <p>The function you give to <code>new Promise</code> gets two functions: the first keeps the promise, the second breaks it.
        <code>_</code> is just a name for something you don't use. And <code>Promise&lt;never></code>: it will never have a value.</p>`,
      task: 'Write <code>within(ms, work)</code>: the answer of <code>work</code> if it comes in time, otherwise an error "too slow".',
      code: T`
const wait = (ms: number) =>
  new Promise<void>(done => setTimeout(done, ms));

async function within<A>(ms: number, work: Promise<A>) {
  return work;
}

async function ask(ms: number) {
  await wait(ms);
  return "42 files";
}

console.log(await within(1000, ask(300)));
try {
  console.log(await within(1000, ask(5000)));
} catch (e) {
  console.log(String(e));
}
`,
      ...ask({ values: [['within(1000, ask(300))', '42 files'], ['(async () => { const t = Date.now(); try { return await within(1000, ask(5000)); } catch (e) { return [(e as Error).message, Date.now() - t]; } })()', ['too slow', 1000], '', 'a limit of 1000 ms on work of 5000 ms'], ['(async () => { try { return await within(1000, Promise.reject(new Error("no such server"))); } catch (e) { return (e as Error).message; } })()', 'no such server', 'If the work fails by itself, that error should come through.', 'work that fails by itself']],
        types: [['within(1, Promise.resolve(5))', 'Promise<number>', 'The type of the answer should come through.']] }),
      hints: ['<code>const limit = new Promise&lt;never>((_, fail) => setTimeout(() => fail(new Error("too slow")), ms));</code>', '<code>return Promise.race([work, limit]);</code>'],
      solution: T`
const wait = (ms: number) =>
  new Promise<void>(done => setTimeout(done, ms));

async function within<A>(ms: number, work: Promise<A>) {
  const limit = new Promise<never>((_, fail) => {
    setTimeout(() => fail(new Error("too slow")), ms);
  });
  return Promise.race([work, limit]);
}

async function ask(ms: number) {
  await wait(ms);
  return "42 files";
}

console.log(await within(1000, ask(300)));
try {
  console.log(await within(1000, ask(5000)));
} catch (e) {
  console.log(String(e));
}
`,
    },
    {
      say: `<p>In the last step, you stopped listening. The work itself went on: nobody told it. A promise can't be cancelled, so you have to pass a
        message along. That is what <code>AbortController</code> is for:</p>
        <pre>const c = new AbortController();
render(c.signal);     // the ear
c.abort();            // the button</pre>
        <p>The one with the work looks at the signal now and then. <code>signal.throwIfAborted()</code> stops it with an error when the button
        was pressed. <code>fetch</code>, which gets things from the web, takes a signal too, and so do many functions in Node.
        <code>AbortSignal.timeout(ms)</code> is a signal that goes off by itself.</p>`,
      task: 'This render can\'t be stopped: it does all ten blocks while the button was pressed after 250 ms. Make it listen, before every block.',
      code: T`
const wait = (ms: number) =>
  new Promise<void>(done => setTimeout(done, ms));

let blocks = 0;
async function render(signal: AbortSignal) {
  for (let i = 0; i < 10; i++) {
    await wait(100);
    blocks++;
  }
  return "done";
}

const c = new AbortController();
setTimeout(() => c.abort(), 250);
try {
  console.log(await render(c.signal));
} catch (e) {
  console.log("stopped after", blocks);
}
`,
      ...ask({ values: [['blocks', n => n === 3 || n === 2 ? true : `${n} blocks were made. The button was pressed during the third, so there should be no more than 3.`], ['render(new AbortController().signal)', 'done', 'When nobody presses the button, it should finish.'], ['(async () => { const c = new AbortController(); c.abort(); const b = blocks; try { await render(c.signal); return "it went on"; } catch (e) { return blocks - b; } })()', 0, 'If the button was pressed before it began, it shouldn\'t make a single block. Look at the signal at the start of each turn.', 'the blocks made with a signal that was already off']] }),
      hints: ['One line at the top of the loop: <code>signal.throwIfAborted();</code>'],
      solution: T`
const wait = (ms: number) =>
  new Promise<void>(done => setTimeout(done, ms));

let blocks = 0;
async function render(signal: AbortSignal) {
  for (let i = 0; i < 10; i++) {
    signal.throwIfAborted();
    await wait(100);
    blocks++;
  }
  return "done";
}

const c = new AbortController();
setTimeout(() => c.abort(), 250);
try {
  console.log(await render(c.signal));
} catch (e) {
  console.log("stopped after", blocks);
}
`,
    },
    {
      say: `<p>Networks hiccup. Often a second try works. But if everybody tries again at once, a server that was struggling goes down for good. So wait
        longer after each failure: 100 ms, 200, 400. That is called <b>exponential backoff</b>. (Real programs also add a little chance to each
        pause, so that a thousand clients don't return at the same moment.)</p>`,
      task: 'Write <code>retry(work, tries)</code>: call <code>work</code> until it succeeds, at most <code>tries</code> times, with pauses of 100, 200, 400… ms between. If the last try fails too, throw that error.',
      code: T`
const wait = (ms: number) =>
  new Promise<void>(done => setTimeout(done, ms));

async function retry<A>(
  work: () => Promise<A>, tries: number,
): Promise<A> {
  return work();
}

let calls = 0;
async function shaky() {
  calls++;
  if (calls < 3) throw new Error("no luck");
  return "sent";
}

console.log(await retry(shaky, 5), "after", calls);
`,
      ...ask({ values: [
        ['(async () => { let n = 0; const t = Date.now(); const x = await retry(async () => { if (++n < 4) throw new Error("no"); return "ok"; }, 5); return [x, n, Date.now() - t]; })()', ['ok', 4, 700], 'That is [answer, calls, milliseconds]: the pauses are 100, 200 and 400.', 'work that succeeds at the 4th try'],
        ['(async () => { let n = 0; const t = Date.now(); try { return await retry(async () => { throw new Error("no " + ++n); }, 3); } catch (e) { return [(e as Error).message, n, Date.now() - t]; } })()', ['no 3', 3, 300], 'That is [the error, calls, milliseconds]. After the last try there is nothing left to wait for.', 'work that never succeeds, with 3 tries'],
        ['(async () => { let n = 0; await retry(async () => { n++; }, 3); return n; })()', 1, 'When it works the first time, once is enough.', 'the calls for work that succeeds at once']] }),
      hints: ['<code>for (let i = 1; ; i++) { try { return await work(); } catch (e) { … } }</code>. The <code>await</code> after return matters: without it, the error would come after you have left the try.', 'In the catch: <code>if (i >= tries) throw e;</code>, then the pause.', 'The pause: <code>100 * 2 ** (i - 1)</code>. <code>**</code> is "to the power of".'],
      solution: T`
const wait = (ms: number) =>
  new Promise<void>(done => setTimeout(done, ms));

async function retry<A>(
  work: () => Promise<A>, tries: number,
): Promise<A> {
  for (let i = 1; ; i++) {
    try {
      return await work();
    } catch (e) {
      if (i >= tries) throw e;
      await wait(100 * 2 ** (i - 1));
    }
  }
}

let calls = 0;
async function shaky() {
  calls++;
  if (calls < 3) throw new Error("no luck");
  return "sent";
}

console.log(await retry(shaky, 5), "after", calls);
`,
    },
    {
      say: `<p>Trying again isn't always kind, and not always safe. Think about what may have happened before the answer got lost.</p>`,
      quiz: {
        q: 'Which failure should <b>not</b> simply be tried again?',
        options: ['Asking for a weather report timed out', '"Pay 300 euros" timed out', 'The server said it is busy and to come back in two seconds', 'Reading a file list, and the connection dropped halfway'],
        answer: 1, why: 'Perhaps the payment went through and only the answer got lost. Then a second try pays twice. Such a request needs a number of its own, so that the server can see it is the same one.',
        wrong: { 0: 'Asking for a report changes nothing on the other side, so asking twice does no harm.', 2: 'It even tells you when. Wait at least that long.', 3: 'Reading can be done twice without changing anything.' },
      },
    },
  ],
  outro: 'Limits, a way to stop, and a few patient tries: that is what makes a program that talks to others dependable. Next: how a project is put together.',
};

export default [later, failing];
