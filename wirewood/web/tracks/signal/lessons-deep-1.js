// signal, chapter 2 "going deep", first half: objects, functions as values, things that never end, waiting.
// The learner has done chapter 1, the terminal, python and typescript. The bench is the lab (lab.js).
import { equal, isFn, lab, midi, near, pitched, say, take } from './checks.js';

export const deep1 = [
  // ---------------------------------------------------------------- objects
  {
    id: 'objects', title: 'a voice is an object', minutes: 26, bench: 'lab',
    chapter: 'going deep', chapterNote: 'JavaScript the way it is written for a living: objects, time, the audio thread, a page that answers',
    blurb: 'methods, this, classes, copies that aren\'t copies, and a bank of voices',
    steps: [
      {
        say: `<p>In chapter 1 you kept values in an object: <code>{ a: 60, s: 62 }</code>. A value can also be a
          function. A function that lives in an object is a <b>method</b>, and you call it with a dot.</p>
          <pre>let lead = {\n  loud: 0.8,\n  play(m, at) {\n    note(m, 0.2, at, this.loud)\n  },\n}\nlead.play(60, 0)</pre>
          <p><code>this</code> means "the object before the dot". In <code>lead.play(60, 0)</code> that is
          <code>lead</code>, so <code>this.loud</code> is 0.8. It is what Python calls <code>self</code>, only here
          nobody writes it between the brackets.</p>
          <p class="aside">The right side is new too. This is the lab: it works out the whole sound first, draws and
          measures it, then plays it.</p>`,
        task: `The program calls <code>lead.up()</code>, which doesn't exist yet. Write it: it adds 12 to
          <code>this.shift</code>. Then let <code>play</code> use the shift.`,
        code: `let lead = {\n  loud: 0.8,\n  shift: 0,\n  play(m, at) {\n    note(m, 0.2, at, this.loud)\n  },\n  // your turn: up() { ... },\n}\n\nlead.play(60, 0)\nlead.up()\nlead.play(60, 0.5)\nlead.up()\nlead.play(60, 1)\n`,
        wants: ['lead'],
        check: lab(r => {
          const n = pitched(r.tones).map(midi);
          if (n.length < 3) return `I heard ${n.length} notes; keep the three calls to lead.play.`;
          if (n[1] === n[0]) return 'up() is there, but the second note is as high as the first: play has to add this.shift to m.';
          if (n.slice(0, 3).join() !== '60,72,84') return `I heard ${n.join(' ')}; each up() should lift what comes after it by 12: 60 72 84.`;
          const L = r.got.lead, a = r.replay(() => L.play(40, 0)), b = r.replay(() => { L.up(); L.play(40, 0); });
          return a.length && b.length && midi(b[0]) - midi(a[0]) === 12 ? true : 'When I call up() once more the next note should be 12 higher again.';
        }),
        hints: ['A method in an object looks like <code>up() { this.shift = this.shift + 12 },</code> with a comma after it.', 'In <code>play</code>, the first thing <code>note</code> gets becomes <code>m + this.shift</code>.'],
        solution: `let lead = {\n  loud: 0.8,\n  shift: 0,\n  play(m, at) {\n    note(m + this.shift, 0.2, at, this.loud)\n  },\n  up() {\n    this.shift = this.shift + 12\n  },\n}\n\nlead.play(60, 0)\nlead.up()\nlead.play(60, 0.5)\nlead.up()\nlead.play(60, 1)\n`,
      },
      {
        say: `<p>One voice is easy to write by hand. For ten of them you want a mould. That is a <b>class</b>:</p>
          <pre>class Voice {\n  constructor(secs, loud) {\n    this.secs = secs\n    this.loud = loud\n  }\n}\nlet bass = new Voice(0.6, 0.9)</pre>
          <p><code>new Voice(0.6, 0.9)</code> makes an empty object, runs <code>constructor</code> with
          <code>this</code> set to it, and gives it back. (Python's <code>__init__</code>.) Methods go below the constructor, without
          commas between them. Every voice has its own <code>secs</code> and <code>loud</code>; the methods are shared.</p>`,
        task: `Write <code>play</code>: one note with this voice's own length and loudness, and one more on its
          <code>count</code>.`,
        code: `class Voice {\n  constructor(secs, loud) {\n    this.secs = secs\n    this.loud = loud\n    this.count = 0\n  }\n  play(m, at) {\n    // your turn\n  }\n}\n\nlet bass = new Voice(0.6, 0.9)\nlet lead = new Voice(0.1, 0.4)\n\nfor (let i = 0; i < 8; i++) {\n  lead.play(72 + (i % 3) * 4, i * 0.25)\n  if (i % 4 === 0) bass.play(36, i * 0.25)\n}\nprint('lead', lead.count, 'bass', bass.count)\n`,
        wants: ['Voice'],
        check: lab(r => {
          const a = new r.got.Voice(0.33, 0.5), b = new r.got.Voice(1, 1), t = r.replay(() => a.play(50, 0.25));
          if (!t.length) return 'play makes no note yet: call <code>note( )</code> in it.';
          if (midi(t[0]) !== 50 || !near(t[0].at, 0.25, 1e-6)) return 'play(50, 0.25) should play note 50 at 0.25: hand m and at on to note.';
          if (!near(t[0].dur, 0.33, 1e-6)) return `A voice made with new Voice(0.33, 0.5) played for ${t[0].dur} s: its length is in <code>this.secs</code>.`;
          if (!near(t[0].loud, 0.5, 1e-6)) return `A voice made with new Voice(0.33, 0.5) played at loudness ${t[0].loud}: use <code>this.loud</code>.`;
          if (a.count !== 1) return `After one note its count is ${say(a.count)}; it should be 1.`;
          return b.count === 0 ? true : 'Another voice\'s count went up too: count on <code>this</code>, not on a name they share.';
        }),
        hints: ['<code>note(m, seconds, at, loud)</code>: the voice knows two of those four.', '<code>this.count = this.count + 1</code>, or shorter <code>this.count++</code>.'],
        solution: `class Voice {\n  constructor(secs, loud) {\n    this.secs = secs\n    this.loud = loud\n    this.count = 0\n  }\n  play(m, at) {\n    note(m, this.secs, at, this.loud)\n    this.count++\n  }\n}\n\nlet bass = new Voice(0.6, 0.9)\nlet lead = new Voice(0.1, 0.4)\n\nfor (let i = 0; i < 8; i++) {\n  lead.play(72 + (i % 3) * 4, i * 0.25)\n  if (i % 4 === 0) bass.play(36, i * 0.25)\n}\nprint('lead', lead.count, 'bass', bass.count)\n`,
      },
      {
        say: `<p>A bug hunt. <code>let chorus = verse</code> does not copy anything. An object lives in one place, and a
          name only says where. Now two names point at the same place, so a change through one shows through the other.
          Lists work the same way.</p>
          <p>Two ways to really copy:</p>
          <pre>let a = { ...verse }            // one level deep\nlet b = structuredClone(verse)  // all the way down</pre>
          <p>The three dots, <b>spread</b>, unpack one object into another. But a list inside it is again only a
          "where", so <code>a.notes</code> is still the verse's own list. <code>structuredClone</code> copies the
          inside too. It is for data: it refuses functions.</p>`,
        task: `The verse should keep its three notes at 0.9. The chorus has four at 0.4. Fix the copy.`,
        code: `let verse = { loud: 0.9, notes: [60, 63, 67] }\n\nlet chorus = verse\nchorus.loud = 0.4\nchorus.notes.push(72)\n\nfunction playPart(part, at) {\n  for (let i = 0; i < part.notes.length; i++) {\n    note(part.notes[i], 0.2, at + i * 0.2, part.loud)\n  }\n}\n\nplayPart(verse, 0)\nplayPart(chorus, 1)\nprint('verse', verse)\nprint('chorus', chorus)\n`,
        wants: ['verse', 'chorus'],
        check: lab(r => {
          const { verse: v, chorus: c } = r.got;
          if (!v || !c || !v.notes || !c.notes) return 'Keep both names, verse and chorus, each with its loud and its notes.';
          if (c.loud !== 0.4 || c.notes.length !== 4) return 'The chorus should still end up with four notes at 0.4.';
          if (v.loud !== 0.9) return `The verse's loudness became ${v.loud}: chorus and verse are still one object with two names.`;
          return v.notes.length === 3 && v.notes.join() === '60,63,67' ? true : `The loudness is right, but the verse has ${v.notes.length} notes. The object was copied; the list inside it was not.`;
        }),
        hints: ['Only the line <code>let chorus = verse</code> has to change.', '<code>structuredClone(verse)</code>, or by hand: <code>{ ...verse, notes: [...verse.notes] }</code>.'],
        solution: `let verse = { loud: 0.9, notes: [60, 63, 67] }\n\nlet chorus = structuredClone(verse)\nchorus.loud = 0.4\nchorus.notes.push(72)\n\nfunction playPart(part, at) {\n  for (let i = 0; i < part.notes.length; i++) {\n    note(part.notes[i], 0.2, at + i * 0.2, part.loud)\n  }\n}\n\nplayPart(verse, 0)\nplayPart(chorus, 1)\nprint('verse', verse)\nprint('chorus', chorus)\n`,
      },
      {
        say: `<p>Another hunt, and the one everybody meets. <code>setTimeout(f, 500)</code> calls <code>f</code> once, 500
          milliseconds from now. The bells below should ring one after the other. Run it and read the error.</p>
          <p><code>this</code> is not decided where a method is written. It is decided at each call, by what stands before the
          dot. <code>setTimeout(this.ring, ms)</code> hands over the bare function. When the timer calls it there is no dot,
          so <code>this</code> is <code>undefined</code>.</p>
          <p>The cure is to hand over a small arrow function that makes the call, dot and all. An arrow has no
          <code>this</code> of its own; it uses the one around it.</p>
          <pre>button.onclick = () => bell.ring()</pre>`,
        task: `Repair <code>later</code> so all three bells ring.`,
        code: `class Bell {\n  constructor(m) {\n    this.m = m\n  }\n  ring() {\n    note(this.m, 0.6)\n  }\n  later(ms) {\n    setTimeout(this.ring, ms)\n  }\n}\n\nnew Bell(76).later(200)\nnew Bell(72).later(700)\nnew Bell(67).later(1200)\n`,
        check: lab(r => {
          const n = pitched(r.tones);
          if (n.length !== 3) return `${n.length} bells rang; I expected three.`;
          if (n.map(midi).join() !== '76,72,67') return `They rang ${n.map(midi).join(' ')}; each bell should use its own m: 76 72 67.`;
          return n.every((t, i) => near(t.at, [0.2, 0.7, 1.2][i], 0.08)) ? true : 'All three ring, but not at 0.2, 0.7 and 1.2 seconds: is the call made by the timer, or right away? <code>this.ring()</code> with brackets calls it now.';
        }),
        hints: ['<code>setTimeout(() => …, ms)</code>: what goes on the dots is a normal call with a dot in it.'],
        solution: `class Bell {\n  constructor(m) {\n    this.m = m\n  }\n  ring() {\n    note(this.m, 0.6)\n  }\n  later(ms) {\n    setTimeout(() => this.ring(), ms)\n  }\n}\n\nnew Bell(76).later(200)\nnew Bell(72).later(700)\nnew Bell(67).later(1200)\n`,
      },
      {
        say: `<p>A class can start from another one. <code>class Echo extends Voice</code> says: an Echo is a Voice, with
          something added or changed.</p>
          <ul><li><code>super(secs, loud)</code> runs Voice's constructor. It has to come before the first <code>this</code>.</li>
          <li><code>super.play(m, at)</code> calls Voice's <code>play</code> from inside your own.</li></ul>
          <p>One more small thing: in <code>play(m, at, loud = this.loud)</code> the part after <code>=</code> is used when
          nobody hands in a loudness.</p>`,
        task: `Write Echo's <code>play</code>: the note itself, then <code>this.times</code> repeats, each
          <code>this.gap</code> seconds later and half as loud as the one before.`,
        code: `class Voice {\n  constructor(secs, loud) {\n    this.secs = secs\n    this.loud = loud\n  }\n  play(m, at, loud = this.loud) {\n    note(m, this.secs, at, loud)\n  }\n}\n\nclass Echo extends Voice {\n  constructor(secs, loud, times, gap) {\n    super(secs, loud)\n    this.times = times\n    this.gap = gap\n  }\n  play(m, at) {\n    super.play(m, at)\n    // your turn: the repeats\n  }\n}\n\nlet dub = new Echo(0.1, 0.9, 4, 0.2)\ndub.play(67, 0)\ndub.play(63, 1.5)\n`,
        wants: ['Echo', 'Voice'],
        check: lab(r => {
          const { Echo, Voice } = r.got, e = new Echo(0.1, 0.8, 3, 0.25), t = pitched(r.replay(() => e.play(50, 1)));
          if (!(e instanceof Voice)) return 'Keep <code>extends Voice</code>.';
          if (t.length !== 4) return `new Echo(0.1, 0.8, 3, 0.25) played ${t.length} notes; one note and three repeats make 4.`;
          if (t.some(x => midi(x) !== 50)) return 'The repeats should be the same note.';
          const at = t.map(x => +x.at.toFixed(3));
          if (!equal(at, [1, 1.25, 1.5, 1.75], 1e-3)) return `They sound at ${at.join(', ')}; with a gap of 0.25 from 1 I expect 1, 1.25, 1.5, 1.75.`;
          const l = t.map(x => +x.loud.toFixed(4));
          return equal(l, [0.8, 0.4, 0.2, 0.1], 1e-3) ? true : `Their loudness is ${l.join(', ')}; each should be half the one before: 0.8, 0.4, 0.2, 0.1.`;
        }),
        hints: ['Keep a <code>let loud = this.loud</code> and halve it each time round a loop from 1 to <code>this.times</code>.', 'Inside the loop: <code>super.play(m, at + i * this.gap, loud)</code>.'],
        solution: `class Voice {\n  constructor(secs, loud) {\n    this.secs = secs\n    this.loud = loud\n  }\n  play(m, at, loud = this.loud) {\n    note(m, this.secs, at, loud)\n  }\n}\n\nclass Echo extends Voice {\n  constructor(secs, loud, times, gap) {\n    super(secs, loud)\n    this.times = times\n    this.gap = gap\n  }\n  play(m, at) {\n    super.play(m, at)\n    let loud = this.loud\n    for (let i = 1; i <= this.times; i++) {\n      loud = loud / 2\n      super.play(m, at + i * this.gap, loud)\n    }\n  }\n}\n\nlet dub = new Echo(0.1, 0.9, 4, 0.2)\ndub.play(67, 0)\ndub.play(63, 1.5)\n`,
      },
      {
        say: `<p>A synth with four voices gets a fifth note. Which voice plays it? If one is free, that one. If none is, the
          usual answer is to <b>steal</b> the voice that would have finished first.</p>
          <p>The bank below keeps a list: until what time is each voice busy? Nobody outside should touch that list, so its name starts
          with <code>#</code>. A <code>#name</code> is <b>private</b>: outside the class it can't be read or written, and
          the program won't even start if you try. (TypeScript's <code>private</code> is a rule for the checker; this one
          holds while the program runs.) <code>new Array(size).fill(0)</code> makes a list of <code>size</code> zeros.</p>
          <p><code>{ voice, stolen }</code> is short for <code>{ voice: voice, stolen: stolen }</code>.</p>`,
        task: `Write <code>take(at, secs)</code>: find the voice with the smallest "until", write down that it is now busy until
          <code>at + secs</code>, and give back <code>{ voice, stolen }</code>. <code>voice</code> is its number;
          <code>stolen</code> is true when it was still busy at <code>at</code>.`,
        code: `class Bank {\n  #until\n  constructor(size) {\n    this.#until = new Array(size).fill(0)\n  }\n  take(at, secs) {\n    let voice = 0\n    let stolen = false\n    // your turn\n    return { voice, stolen }\n  }\n}\n\nlet bank = new Bank(3)\nlet notes = [60, 64, 67, 71, 74, 60, 55, 48]\nfor (let i = 0; i < notes.length; i++) {\n  let at = i * 0.25\n  let got = bank.take(at, 0.9)\n  print(at, 'voice', got.voice, got.stolen ? 'stolen' : 'free')\n  note(notes[i], 0.25, at, 0.6)\n}\n`,
        wants: ['Bank'],
        check: lab(r => {
          for (const [size, plays] of [[3, [[0, 1], [0.1, 0.2], [0.2, 2], [0.35, 1], [0.4, 1], [0.5, 1]]], [2, [[0, 5], [1, 1], [1.5, 0.1], [1.7, 1], [9, 1]]]]) {
            const b = new r.got.Bank(size), until = new Array(size).fill(0);
            for (const [at, secs] of plays) {
              const g = b.take(at, secs), low = Math.min(...until);
              if (!g || !Number.isInteger(g.voice) || g.voice < 0 || g.voice >= size) return `take gave back ${say(g)}; voice should be a number from 0 to ${size - 1}.`;
              if (until[g.voice] !== low) return `At ${at} s the voices are busy until ${until.join(', ')}. You took voice ${g.voice}; the one that is free soonest has the smallest of those.`;
              if (!!g.stolen !== low > at) return `At ${at} s voice ${g.voice} was busy until ${low}, so stolen should be ${low > at}.`;
              until[g.voice] = at + secs;
            }
          }
          return true;
        }),
        hints: ['Walk through the list with a loop, and each time <code>this.#until[i] &lt; this.#until[voice]</code>, make <code>voice</code> that <code>i</code>.',
          'Decide <code>stolen = this.#until[voice] > at</code> before you write the new time into the list.'],
        solution: `class Bank {\n  #until\n  constructor(size) {\n    this.#until = new Array(size).fill(0)\n  }\n  take(at, secs) {\n    let voice = 0\n    for (let i = 1; i < this.#until.length; i++) {\n      if (this.#until[i] < this.#until[voice]) voice = i\n    }\n    let stolen = this.#until[voice] > at\n    this.#until[voice] = at + secs\n    return { voice, stolen }\n  }\n}\n\nlet bank = new Bank(3)\nlet notes = [60, 64, 67, 71, 74, 60, 55, 48]\nfor (let i = 0; i < notes.length; i++) {\n  let at = i * 0.25\n  let got = bank.take(at, 0.9)\n  print(at, 'voice', got.voice, got.stolen ? 'stolen' : 'free')\n  note(notes[i], 0.25, at, 0.6)\n}\n`,
      },
      {
        say: `<p><code>extends</code> feels like the tool for everything once you know it. It is good for one kind of difference.
          With two kinds, it starts to hurt.</p>`,
        quiz: { q: `Your synth needs voices with an echo, voices with a detune, voices with a filter, and any mix of those. What will you still
          like in a year?`,
          options: ['<code>EchoVoice</code>, <code>DetuneVoice</code>, <code>EchoDetuneVoice</code>… each extending the one before',
            'one <code>Voice</code> that holds a list of effects, and hands its notes through each of them',
            'one <code>Voice</code> with <code>hasEcho</code>, <code>hasDetune</code>, <code>hasFilter</code> and an <code>if</code> for each in <code>play</code>'], answer: 1,
          why: 'Yes. The voice has effects instead of being one. That is called composition. A new effect is one new small class, and any mix is just a different list.',
          wrong: { 0: 'With three effects that is already seven classes, and each new effect doubles them. A class has one parent, so mixes need a class of their own.',
            2: 'It works for three. But every new effect means opening the same method again, and the order of the effects is frozen in the code.' } },
      },
    ],
    outro: `Objects hold what belongs together, and <code>this</code> is whatever stands before the dot. That one sentence solves most of the surprises.`,
  },

  // ---------------------------------------------------------------- functions as values
  {
    id: 'functions', title: 'functions that make functions', minutes: 26, bench: 'lab',
    blurb: 'closures, map, filter and reduce, changing in place or not, and a small pattern library',
    steps: [
      {
        say: `<p>A name made inside a function lives only there. So this looks impossible:</p>
          <pre>function counter() {\n  let n = 0\n  return () => {\n    n = n + 1\n    return n\n  }\n}\nlet c = counter()\nprint(c(), c(), c())    // 1 2 3</pre>
          <p><code>counter</code> has long finished, yet <code>n</code> is still there. The function it gave back keeps hold of
          the names around it. A function together with those names is a <b>closure</b>. Every call of <code>counter</code>
          makes a new <code>n</code>, so two counters don't disturb each other.</p>`,
        task: `Here two arpeggios share one position and trip over each other. Move the position so that each arp has its
          own.`,
        code: `let i = 0\n\nfunction makeArp(notes) {\n  return () => {\n    let m = notes[i % notes.length]\n    i = i + 1\n    return m\n  }\n}\n\nlet low = makeArp([48, 55, 60])\nlet high = makeArp([72, 75, 79, 84])\n\nfor (let k = 0; k < 12; k++) {\n  note(low(), 0.15, k * 0.2)\n  note(high(), 0.15, k * 0.2 + 0.1, 0.5)\n}\n`,
        wants: ['makeArp'],
        check: lab(r => {
          const a = r.got.makeArp([1, 2, 3]), b = r.got.makeArp([10, 20]);
          if (!isFn(a)) return 'makeArp should give back a function.';
          const got = [a(), b(), a(), b(), a(), a(), b()];
          return got.join() === '1,10,2,20,3,1,10' ? true
            : `I made one arp from [1, 2, 3] and one from [10, 20] and asked them in turn. I got ${got.join(' ')} and hoped for 1 10 2 20 3 1 10. Where is their <code>i</code> made?`;
        }),
        hints: ['The line <code>let i = 0</code> has to run once for every arp. What runs once for every arp?'],
        solution: `function makeArp(notes) {\n  let i = 0\n  return () => {\n    let m = notes[i % notes.length]\n    i = i + 1\n    return m\n  }\n}\n\nlet low = makeArp([48, 55, 60])\nlet high = makeArp([72, 75, 79, 84])\n\nfor (let k = 0; k < 12; k++) {\n  note(low(), 0.15, k * 0.2)\n  note(high(), 0.15, k * 0.2 + 0.1, 0.5)\n}\n`,
      },
      {
        say: `<p>In older code you will see <code>var</code> where you write <code>let</code>. A <code>var</code> ignores the
          curly brackets: it belongs to the whole function. In a loop that means there is one <code>i</code> for all the rounds,
          and every closure made in the loop holds that same one.</p>
          <p>Four pads are made below, each meant to have its own note. Run it: what do you hear, and what is
          <code>i</code> by the time the pads are played?</p>`,
        task: `Repair it so the pads play 60, 63, 66 and 69.`,
        code: `var pads = []\nfor (var i = 0; i < 4; i++) {\n  pads.push(at => note(60 + i * 3, 0.2, at))\n}\n\npads.forEach((pad, k) => pad(k * 0.3))\n`,
        wants: ['pads'],
        check: lab(r => {
          const n = pitched(r.tones).map(midi);
          if (n.length !== 4) return `${n.length} notes; keep four pads.`;
          if (new Set(n).size === 1) return `All four play ${n[0]}: they share one <code>i</code>, and it is 4 when the loop is over.`;
          return n.join() === '60,63,66,69' ? true : `I heard ${n.join(' ')}; I want 60 63 66 69.`;
        }),
        hints: ['With <code>let</code>, each time round the loop gets an <code>i</code> of its own.'],
        solution: `let pads = []\nfor (let i = 0; i < 4; i++) {\n  pads.push(at => note(60 + i * 3, 0.2, at))\n}\n\npads.forEach((pad, k) => pad(k * 0.3))\n`,
      },
      {
        say: `<p>Lists have methods that take a function. Two you will use every day:</p>
          <pre>[60, 64, 67].map(m => m + 12)     // [72, 76, 79]\n[60, 64, 67].filter(m => m > 62)  // [64, 67]</pre>
          <p><b>map</b> makes a new list by doing the same to every item. <b>filter</b> makes a new list of the items for which
          the answer is true. The old list stays as it was, and because each gives back a list you can put a dot after it and go on.
          (They are Python's list comprehensions with other punctuation.)</p>
          <p><code>list.includes(x)</code> asks whether <code>x</code> is in the list.</p>`,
        task: `Make <code>clean</code>: only the notes of <code>found</code> that are in the major scale (look at
          <code>m % 12</code>), each an octave lower.`,
        code: `let found = [60, 61, 64, 66, 67, 70, 72]\nlet major = [0, 2, 4, 5, 7, 9, 11]\n\nlet clean = found\n\nclean.forEach((m, i) => note(m, 0.2, i * 0.25))\nprint(clean)\nprint(found)\n`,
        wants: ['found', 'clean'],
        check: lab(r => {
          const { clean, found } = r.got;
          if (!Array.isArray(clean)) return 'clean should be a list.';
          if (found.join() !== '60,61,64,66,67,70,72') return 'The list <code>found</code> itself was changed. map and filter leave it alone; use what they give back.';
          if (clean.join() === '60,64,67,72') return 'The right notes. Now each an octave lower: a map after the filter.';
          if (clean.join() === found.map(m => m - 12).join()) return 'An octave lower, but the notes outside the scale are still there: filter first.';
          return clean.join() === '48,52,55,60' ? true : `clean is ${say(clean)}. From found, 60 64 67 and 72 are in the scale; an octave down that is 48 52 55 60.`;
        }),
        hints: ['<code>found.filter(m => major.includes(m % 12))</code> keeps the notes in the scale.', 'Put <code>.map(m => m - 12)</code> right behind it.'],
        solution: `let found = [60, 61, 64, 66, 67, 70, 72]\nlet major = [0, 2, 4, 5, 7, 9, 11]\n\nlet clean = found\n  .filter(m => major.includes(m % 12))\n  .map(m => m - 12)\n\nclean.forEach((m, i) => note(m, 0.2, i * 0.25))\nprint(clean)\nprint(found)\n`,
      },
      {
        say: `<p><b>reduce</b> turns a whole list into one value by carrying something along.</p>
          <pre>[2, 5, 1].reduce((sum, x) => sum + x, 0)   // 8</pre>
          <p>It starts with the <code>0</code> at the end. For each item it calls your function with what it carries and the item; what you give
          back is carried on. So <code>sum</code> goes 0, 2, 7, 8. The start value matters: without it, an empty list is an
          error.</p>`,
        task: `Write <code>total(tune)</code>, the length of a tune in seconds, so the second time starts exactly where the first
          one ends. An empty tune lasts 0.`,
        code: `let tune = [\n  { m: 67, secs: 0.4 },\n  { m: 63, secs: 0.2 },\n  { m: 65, secs: 0.2 },\n  { m: 60, secs: 0.6 },\n]\n\nfunction total(tune) {\n  return 0\n}\n\nfunction playTune(tune, at) {\n  for (let n of tune) {\n    note(n.m, n.secs * 0.9, at)\n    at = at + n.secs\n  }\n}\n\nplayTune(tune, 0)\nplayTune(tune, total(tune))\nprint(total(tune))\n`,
        wants: ['total'],
        check: lab(r => {
          const f = r.got.total, a = f([{ m: 1, secs: 0.5 }, { m: 2, secs: 0.25 }, { m: 3, secs: 1 }]);
          if (typeof a !== 'number' || a !== a) return `For notes of 0.5, 0.25 and 1 s it gave ${say(String(a))}. What you carry is a number, the item is an object: add its <code>.secs</code>.`;
          if (!near(a, 1.75, 1e-9)) return `Notes of 0.5, 0.25 and 1 s make 1.75; total said ${a}.`;
          let e; try { e = f([]); } catch (x) { return 'An empty tune stops it: give reduce its start value, the <code>, 0</code> at the end.'; }
          return e === 0 ? true : `An empty tune should last 0; it says ${say(e)}.`;
        }),
        hints: ['<code>tune.reduce((sum, n) => …, 0)</code>', 'A loop that adds up is a right answer too; reduce is that loop, packed.'],
        solution: `let tune = [\n  { m: 67, secs: 0.4 },\n  { m: 63, secs: 0.2 },\n  { m: 65, secs: 0.2 },\n  { m: 60, secs: 0.6 },\n]\n\nfunction total(tune) {\n  return tune.reduce((sum, n) => sum + n.secs, 0)\n}\n\nfunction playTune(tune, at) {\n  for (let n of tune) {\n    note(n.m, n.secs * 0.9, at)\n    at = at + n.secs\n  }\n}\n\nplayTune(tune, 0)\nplayTune(tune, total(tune))\nprint(total(tune))\n`,
      },
      {
        say: `<p>A hunt with two bugs in one word. Run it and compare the two printed lists with what you would expect.</p>
          <p>First, <code>sort()</code> without instructions compares items as text, and as text "100" comes before "48". Hand it a
          function that compares two items: a negative answer means <code>a</code> goes first.</p>
          <pre>list.sort((a, b) => a - b)</pre>
          <p>Second, some list methods work <b>in place</b>: they change the list itself. <code>sort</code>, <code>reverse</code>,
          <code>push</code> and <code>splice</code> do. <code>map</code>, <code>filter</code> and <code>slice</code> give you a new one.
          <code>[...list]</code> spreads a list into a fresh copy, and it is safe to sort that.</p>`,
        task: `Repair <code>ladder</code>: it gives back the notes from low to high, and leaves the list it was given alone.`,
        code: `let take = [84, 100, 60, 72, 48]\n\nfunction ladder(list) {\n  return list.sort()\n}\n\nlet up = ladder(take)\nprint('up  ', up)\nprint('take', take)\nup.forEach((m, i) => note(m, 0.2, i * 0.2))\ntake.forEach((m, i) => note(m, 0.2, 1.5 + i * 0.2))\n`,
        wants: ['ladder'],
        check: lab(r => {
          const mine = [100, 9, 55, 72, 108, 48], up = r.got.ladder(mine);
          if (!Array.isArray(up)) return 'ladder should give back a list.';
          if (up.join() !== '9,48,55,72,100,108') return `ladder([100, 9, 55, 72, 108, 48]) gave ${say(up)}: ${up.join() === [...up].sort().join() ? 'that is the order of the dictionary, not of numbers' : 'that is not low to high'}.`;
          return mine.join() === '100,9,55,72,108,48' ? true : 'The order is right, but the list I handed in was changed too. Sort a copy.';
        }),
        hints: ['<code>[...list]</code> is a copy.', '<code>[...list].sort((a, b) => a - b)</code>. Recent browsers also have <code>list.toSorted((a, b) => a - b)</code>, which copies by itself.'],
        solution: `let take = [84, 100, 60, 72, 48]\n\nfunction ladder(list) {\n  return [...list].sort((a, b) => a - b)\n}\n\nlet up = ladder(take)\nprint('up  ', up)\nprint('take', take)\nup.forEach((m, i) => note(m, 0.2, i * 0.2))\ntake.forEach((m, i) => note(m, 0.2, 1.5 + i * 0.2))\n`,
      },
      {
        say: `<p>Now a library. Every tool in it is a function that takes a pattern and gives a new pattern, so they fit on each other
          like cables.</p>
          <pre>const transpose = k => list => list.map(m => m + k)</pre>
          <p>Read the two arrows slowly: give it <code>k</code> and you get back a function that waits for a list.
          <code>const</code> is <code>let</code> for a name that will never get another value.</p>
          <p><code>pipe(...steps)</code> gathers however many functions you hand in into one list, and gives back a function that sends a
          pattern through all of them. <code>list.slice(2)</code> is the list from position 2 on, <code>list.slice(0, 2)</code> the part before it.</p>`,
        task: `Write two tools. <code>rotate(k)</code> moves the first <code>k</code> items to the end (any <code>k</code> from 0 up, also
          longer than the list). <code>everyNth(n, change)</code> changes items 0, n, 2n… and leaves the rest.`,
        code: `const transpose = k => list => list.map(m => m + k)\nconst reverse = list => [...list].reverse()\n\nconst rotate = k => list => list            // your turn\nconst everyNth = (n, change) => list => list // and here\n\nconst pipe = (...steps) => list =>\n  steps.reduce((l, step) => step(l), list)\n\nlet riff = [60, 63, 65, 67, 70, 72]\nlet twist = pipe(\n  rotate(2),\n  everyNth(3, m => m + 12),\n  transpose(-5),\n)\n\nlet line = [...riff, ...twist(riff), ...reverse(riff)]\nline.forEach((m, i) => note(m, 0.14, i * 0.15))\nprint(twist(riff))\n`,
        wants: ['rotate', 'everyNth'],
        check: lab(r => {
          const { rotate, everyNth } = r.got, a = [1, 2, 3, 4];
          for (const [k, want] of [[1, '2,3,4,1'], [3, '4,1,2,3'], [0, '1,2,3,4'], [6, '3,4,1,2']]) {
            const f = rotate(k), g = isFn(f) && f(a);
            if (!Array.isArray(g)) return `rotate(${k}) should give back a function, and that function a list.`;
            if (g.join() !== want) return `rotate(${k}) of 1 2 3 4 gave ${g.join(' ')}; I expected ${want.replace(/,/g, ' ')}.${k > 4 ? ' With 6 steps round a list of 4 you end up 2 further: <code>%</code>.' : ''}`;
          }
          const g = everyNth(3, x => x * 10)([1, 2, 3, 4, 5, 6, 7]);
          if (!Array.isArray(g) || g.join() !== '10,2,3,40,5,6,70') return `everyNth(3, x => x * 10) of 1 to 7 gave ${say(g)}; I expected 10 2 3 40 5 6 70.`;
          if (rotate(2)([]).length !== 0) return 'rotate of an empty list should be an empty list.';
          return a.join() === '1,2,3,4' ? true : 'Your tools changed the list they were given: build a new one.';
        }),
        hints: ['rotate: with <code>let n = k % list.length</code>, the answer is <code>[...list.slice(n), ...list.slice(0, n)]</code>. An arrow with several lines needs <code>{ }</code> and <code>return</code>.',
          'map also hands your function the position: <code>list.map((m, i) => i % n === 0 ? change(m) : m)</code>.'],
        solution: `const transpose = k => list => list.map(m => m + k)\nconst reverse = list => [...list].reverse()\n\nconst rotate = k => list => {\n  let n = k % list.length\n  return [...list.slice(n), ...list.slice(0, n)]\n}\nconst everyNth = (n, change) => list =>\n  list.map((m, i) => i % n === 0 ? change(m) : m)\n\nconst pipe = (...steps) => list =>\n  steps.reduce((l, step) => step(l), list)\n\nlet riff = [60, 63, 65, 67, 70, 72]\nlet twist = pipe(\n  rotate(2),\n  everyNth(3, m => m + 12),\n  transpose(-5),\n)\n\nlet line = [...riff, ...twist(riff), ...reverse(riff)]\nline.forEach((m, i) => note(m, 0.14, i * 0.15))\nprint(twist(riff))\n`,
      },
      {
        say: `<p>These chains read well, and each link builds a whole new list. For a pattern of sixteen notes nobody will ever notice. It is worth
          knowing where it does matter.</p>`,
        quiz: { q: 'In which place would you write a plain <code>for</code> loop instead of <code>list.filter(…).map(…)</code>?',
          options: ['turning the names in a track list into menu items, once, when the page opens',
            'mixing 128 samples, 375 times a second, for as long as the music plays',
            'transposing a 64-step pattern each time a button is clicked'], answer: 1,
          why: 'Yes. There every link would leave a new list behind 375 times a second, and tidying those up takes time the sound doesn\'t have. You will measure that in the audio thread lesson.',
          wrong: { 0: 'Once, for a few dozen items: choose what reads best.', 2: 'Sixty-four small steps for a click is nothing. Clear code wins here.' } },
      },
    ],
    outro: `Functions are values: you can keep them, hand them over and build them on the spot. Most libraries you will meet are made of this.`,
  },

  // ---------------------------------------------------------------- iterators, generators, modules
  {
    id: 'endless', title: 'lists that never end', minutes: 26, bench: 'lab',
    blurb: 'iterators, generators that make notes only when asked, and code in several files',
    steps: [
      {
        say: `<p><code>for (let x of thing)</code> works on lists, on text, and on anything that keeps to one agreement:</p>
          <ul><li><code>thing</code> has a method named <code>[Symbol.iterator]</code>. It gives back an <b>iterator</b>. The square
          brackets in the object mean "the name is what this works out to"; <code>Symbol.iterator</code> is a special name
          nobody can use by accident.</li>
          <li>The iterator has a method <code>next()</code>. Each call gives <code>{ value, done }</code>. When <code>done</code> is true the
          loop stops.</li></ul>
          <p>So a "list" can work out its items one at a time, without ever storing them.</p>`,
        task: `Finish <code>next()</code> so that <code>climb(60, 72, 4)</code> gives 60, 64, 68, 72.`,
        code: `function climb(from, to, step) {\n  return {\n    [Symbol.iterator]() {\n      let m = from\n      return {\n        next() {\n          // your turn: past the end? then done.\n          // else give m, and move m on\n          return { value: undefined, done: true }\n        },\n      }\n    },\n  }\n}\n\nlet at = 0\nfor (let m of climb(60, 72, 4)) {\n  note(m, 0.2, at)\n  at = at + 0.25\n}\n`,
        wants: ['climb'],
        check: lab(r => {
          const c = r.got.climb, a = take(c(60, 72, 4), 50);
          if (!a.length) return 'It is done before it has begun: give <code>{ value: …, done: false }</code> while m is not past the end.';
          if (a.length >= 50) return 'It never says done. Compare m with <code>to</code>.';
          if (a[0] !== 60) return `It starts at ${say(a[0])}, not at 60: remember m before you move it on.`;
          if (a.join() !== '60,64,68,72') return `climb(60, 72, 4) gave ${a.join(' ')}; I expected 60 64 68 72.`;
          const b = take(c(10, 15, 2), 50).join();
          if (b !== '10,12,14') return `climb(10, 15, 2) gave ${b.replace(/,/g, ' ')}; it should stop at 14, the last one that isn't past 15.`;
          const x = c(1, 3, 1);
          return take(x, 9).join() === take(x, 9).join() ? true : 'Walking the same climb twice should give the same notes: <code>let m = from</code> belongs inside [Symbol.iterator]().';
        }),
        hints: ['<code>if (m > to) return { value: undefined, done: true }</code>', 'Then: <code>let value = m</code>, <code>m = m + step</code>, <code>return { value, done: false }</code>.'],
        solution: `function climb(from, to, step) {\n  return {\n    [Symbol.iterator]() {\n      let m = from\n      return {\n        next() {\n          if (m > to) return { value: undefined, done: true }\n          let value = m\n          m = m + step\n          return { value, done: false }\n        },\n      }\n    },\n  }\n}\n\nlet at = 0\nfor (let m of climb(60, 72, 4)) {\n  note(m, 0.2, at)\n  at = at + 0.25\n}\n`,
      },
      {
        say: `<p>That was a lot of brackets for a small idea. A <b>generator</b> writes them for you. Put a star behind
          <code>function</code> and use <code>yield</code>:</p>
          <pre>function* climb(from, to, step) {\n  for (let m = from; m <= to; m += step) {\n    yield m\n  }\n}</pre>
          <p><code>yield</code> hands over a value and <b>pauses</b> right there. At the next ask the function goes on from that line, with all
          its names as they were. (Python has the same word.) Because it pauses, it may run for ever: <code>while (true)</code> is
          fine as long as there is a <code>yield</code> inside.</p>
          <p>Take only as many as you need. <code>[...arp(notes)]</code> on an endless one would never come back.</p>`,
        task: `Make <code>arp(notes)</code> endless: the notes, then the same notes 12 higher, then as written again, and so on.`,
        code: `function* arp(notes) {\n  for (let m of notes) {\n    yield m\n  }\n}\n\nfunction take(source, n) {\n  let out = []\n  for (let x of source) {\n    if (out.length >= n) break      // leave the loop\n    out.push(x)\n  }\n  return out\n}\n\nlet line = take(arp([57, 60, 64]), 18)\nline.forEach((m, i) => note(m, 0.14, i * 0.15))\nprint(line)\n`,
        wants: ['arp'],
        check: lab(r => {
          const g = take(r.got.arp([1, 5]), 9);
          if (g.length < 9) return `It ran dry after ${g.length} notes: put the work inside <code>while (true) { }</code>.`;
          if (g.join() === '1,5,1,5,1,5,1,5,1') return 'It never ends, good. Every second round should be 12 higher.';
          return g.join() === '1,5,13,17,1,5,13,17,1' ? true : `arp([1, 5]) gave ${g.join(' ')}; I expected 1 5 13 17 1 5 13 17 1.`;
        }),
        hints: ['Inside <code>while (true) {</code> … <code>}</code> put two loops: one yields <code>m</code>, the next <code>m + 12</code>.'],
        solution: `function* arp(notes) {\n  while (true) {\n    for (let m of notes) {\n      yield m\n    }\n    for (let m of notes) {\n      yield m + 12\n    }\n  }\n}\n\nfunction take(source, n) {\n  let out = []\n  for (let x of source) {\n    if (out.length >= n) break      // leave the loop\n    out.push(x)\n  }\n  return out\n}\n\nlet line = take(arp([57, 60, 64]), 18)\nline.forEach((m, i) => note(m, 0.14, i * 0.15))\nprint(line)\n`,
      },
      {
        say: `<p>A generator can take another one as its source and pass on what it likes. Chain a few and you have a pipeline in
          which nothing happens until the far end asks for a value. That is called <b>lazy</b>, and it is a compliment.</p>
          <p>The built-in <code>filter</code> can't do this: it wants the whole list first, and here there is no whole.</p>`,
        task: `Write <code>only(source, ok)</code>: a generator that passes on the values for which <code>ok(value)</code> is true. The
          rhythm below asks it for steps that are a multiple of 3 or of 7.`,
        code: `function* numbers() {\n  for (let n = 0; ; n++) {          // no middle part: for ever\n    if (n > 9999) throw new Error('nobody needs that many')\n    yield n\n  }\n}\n\nfunction* only(source, ok) {\n  // your turn\n}\n\nlet hits = only(numbers(), n => n % 3 === 0 || n % 7 === 0)\nlet played = 0\nfor (let n of hits) {\n  drum(n % 7 === 0 ? 'kick' : 'hat', n * 0.1)\n  played++\n  if (played === 14) break\n}\nprint(played, 'hits')\n`,
        wants: ['only'],
        check: lab(r => {
          let asked = 0;
          function* source() { for (let n = 1; n < 5000; n++) { asked++; yield n; } }
          const g = take(r.got.only(source(), n => n % 5 === 0), 4);
          if (!g.length) return 'only() passes nothing on yet: loop over <code>source</code> and yield the values that are ok.';
          if (g.join() !== '5,10,15,20') return `From 1, 2, 3… with a test for multiples of 5 I got ${g.join(' ')}; I expected 5 10 15 20.`;
          if (asked > 25) return `It works, but it asked its source for ${asked} values to give me four. Yield each good one as soon as you meet it.`;
          return r.tones.length === 14 ? true : `The rhythm has ${r.tones.length} hits; it should have 14.`;
        }),
        hints: ['<code>for (let x of source) {</code> then an <code>if</code> with <code>ok(x)</code>, and a <code>yield x</code> in it.'],
        solution: `function* numbers() {\n  for (let n = 0; ; n++) {          // no middle part: for ever\n    if (n > 9999) throw new Error('nobody needs that many')\n    yield n\n  }\n}\n\nfunction* only(source, ok) {\n  for (let x of source) {\n    if (ok(x)) yield x\n  }\n}\n\nlet hits = only(numbers(), n => n % 3 === 0 || n % 7 === 0)\nlet played = 0\nfor (let n of hits) {\n  drum(n % 7 === 0 ? 'kick' : 'hat', n * 0.1)\n  played++\n  if (played === 14) break\n}\nprint(played, 'hits')\n`,
      },
      {
        say: `<p>A bug without an error message. The riff should be played by the lead and, two octaves lower, by the bass. Run it: no bass.</p>
          <p>Calling <code>riff()</code> gives one walk through the notes. A walk goes forward only, and when it is over it stays over. The
          second loop asks a generator that is already done, gets nothing, and quietly does nothing.</p>`,
        task: `Let both parts play all four notes.`,
        code: `function* riff() {\n  yield 72\n  yield 75\n  yield 79\n  yield 77\n}\n\nlet tune = riff()\n\nlet at = 0\nfor (let m of tune) {\n  note(m, 0.2, at, 0.6)\n  at = at + 0.25\n}\n\nat = 0\nfor (let m of tune) {\n  note(m - 24, 0.24, at)\n  at = at + 0.25\n}\n`,
        check: lab(r => {
          const n = pitched(r.tones), low = n.filter(t => midi(t) < 60).map(midi), high = n.filter(t => midi(t) >= 60).map(midi);
          if (!low.length) return `The lead has ${high.length} notes and the bass none: its loop asks a walk that is already over.`;
          if (high.join() !== '72,75,79,77') return `The lead plays ${high.join(' ')}; it should keep 72 75 79 77.`;
          return low.join() === '48,51,55,53' ? true : `The bass plays ${low.join(' ')}; I expected 48 51 55 53.`;
        }),
        hints: ['Either start a new walk for the bass, <code>riff()</code>, or keep the notes in a real list: <code>[...riff()]</code>. This one ends, so that is safe.'],
        solution: `function* riff() {\n  yield 72\n  yield 75\n  yield 79\n  yield 77\n}\n\nlet tune = [...riff()]\n\nlet at = 0\nfor (let m of tune) {\n  note(m, 0.2, at, 0.6)\n  at = at + 0.25\n}\n\nat = 0\nfor (let m of tune) {\n  note(m - 24, 0.24, at)\n  at = at + 0.25\n}\n`,
      },
      {
        say: `<p>Real programs live in several files. In JavaScript each file is a <b>module</b>: its names are its own, and it says what
          others may use.</p>
          <pre>// in scales.js\nexport const minor = [0, 2, 3, 5, 7, 8, 10]\n\n// in main.js\nimport { minor } from './scales.js'</pre>
          <p>The names between the <code>{ }</code> have to be the exported ones. <code>'./scales.js'</code> means "next to me": the
          <code>./</code> and the ending are part of it. Imports always stand at the top.</p>
          <p>In this lab one editor holds all the files. A line like <code>// file: scales.js</code> starts a new one, and
          <code>main.js</code> is where the program begins.</p>`,
        task: `Make the two files work together: export <code>degree</code>, and import it in main.js. <code>steps</code> can stay
          private.`,
        code: `// file: scales.js\nconst steps = [0, 2, 3, 5, 7, 8, 10]\n\n// the note on the nth place of the scale, any octave\nfunction degree(root, n) {\n  let octave = Math.floor(n / steps.length)\n  return root + octave * 12 + steps[n - octave * steps.length]\n}\n\n// file: main.js\n\nfor (let i = 0; i < 12; i++) {\n  note(degree(57, i - 2), 0.18, i * 0.2)\n}\n`,
        check: lab(r => {
          const s = r.files['scales.js'];
          if (!s || !isFn(s.degree)) return 'scales.js doesn\'t export degree yet.';
          const n = pitched(r.tones);
          if (n.length !== 12) return `${n.length} notes; the loop in main.js should play twelve.`;
          return s.degree(60, 7) === 72 && midi(n[0]) === 53 ? true : 'degree itself was fine: put it back as it was, with only export in front.';
        }),
        hints: ['<code>export function degree(root, n) {</code>', 'At the top of main.js: <code>import { degree } from \'./scales.js\'</code>'],
        solution: `// file: scales.js\nconst steps = [0, 2, 3, 5, 7, 8, 10]\n\n// the note on the nth place of the scale, any octave\nexport function degree(root, n) {\n  let octave = Math.floor(n / steps.length)\n  return root + octave * 12 + steps[n - octave * steps.length]\n}\n\n// file: main.js\nimport { degree } from './scales.js'\n\nfor (let i = 0; i < 12; i++) {\n  note(degree(57, i - 2), 0.18, i * 0.2)\n}\n`,
      },
      {
        say: `<p><code>Math.random()</code> can't be told to do the same again. A <b>seeded</b> dice can: from the same starting number it
          always rolls the same row. That is how a generative piece can be played twice. This one is a <i>linear congruential
          generator</i>: multiply, add, keep the remainder. Its constants are well known and printed in the book Numerical Recipes. Fine for
          music, never for passwords.</p>
          <p>A module runs once, however many files import it, so everybody who imports dice.js shares one <code>seed</code>. And an imported
          name is <b>read-only</b>: only the file that made it may change it. Run this and see what happens to a file that tries.</p>`,
        task: `Give dice.js an exported function <code>setSeed(n)</code> and let main.js use that, so the piece is the same every time.`,
        code: `// file: dice.js\nexport let seed = 1\n\nexport function roll() {\n  seed = (seed * 1664525 + 1013904223) % 4294967296\n  return seed / 4294967296            // from 0 to 1\n}\n\n// file: main.js\nimport { seed, roll } from './dice.js'\n\nseed = 42\n\nconst scale = [57, 60, 62, 64, 67, 69]\nfor (let i = 0; i < 12; i++) {\n  let m = scale[Math.floor(roll() * scale.length)]\n  note(m, 0.15, i * 0.18)\n}\n`,
        check: lab(r => {
          const d = r.files['dice.js'];
          if (!d || !isFn(d.setSeed)) return 'dice.js should export a function called setSeed.';
          const row = n => { d.setSeed(n); return Array.from({ length: 6 }, () => d.roll()); };
          const a = row(7), b = row(7), c = row(8);
          if (a.join() !== b.join()) return 'I set the seed to 7 twice and got two different rows. setSeed has to put its number into <code>seed</code>.';
          if (a.join() === c.join()) return 'Seed 7 and seed 8 roll the same row: is the number that comes in used?';
          if (a.some(x => !(x >= 0 && x < 1))) return 'roll should stay between 0 and 1.';
          return pitched(r.tones).length >= 12 ? true : 'Keep the twelve notes in main.js.';
        }),
        hints: ['In dice.js: <code>export function setSeed(n) { seed = n }</code>. Inside its own file the name may change.', 'In main.js import <code>{ setSeed, roll }</code> and write <code>setSeed(42)</code>.'],
        solution: `// file: dice.js\nlet seed = 1\n\nexport function setSeed(n) {\n  seed = n\n}\nexport function roll() {\n  seed = (seed * 1664525 + 1013904223) % 4294967296\n  return seed / 4294967296            // from 0 to 1\n}\n\n// file: main.js\nimport { setSeed, roll } from './dice.js'\n\nsetSeed(42)\n\nconst scale = [57, 60, 62, 64, 67, 69]\nfor (let i = 0; i < 12; i++) {\n  let m = scale[Math.floor(roll() * scale.length)]\n  note(m, 0.15, i * 0.18)\n}\n`,
      },
      {
        say: `<p>Files grow links between them, and one day two of them need each other. <code>synth.js</code> imports <code>MAX</code> from
          <code>seq.js</code>, and <code>seq.js</code> imports <code>play</code> from <code>synth.js</code>. That is a <b>circular import</b>.
          One of them has to run first, before the other has made its names, and the browser says:</p>
          <pre>ReferenceError: Cannot access 'MAX' before initialization</pre>`,
        quiz: { q: 'What is the repair that lasts?',
          options: ['import the two files in the other order', 'put <code>MAX</code> in a third file, which imports neither, and let both import that', 'write <code>var MAX</code> instead of <code>const MAX</code>', 'put both files together in one'], answer: 1,
          why: 'Yes. Now every arrow points one way, and there is always a file that can go first. The circle was telling you that MAX belonged to neither of them.',
          wrong: { 0: 'That can help today: it only decides who goes first. The next import somewhere else can turn it round again.', 2: 'The error goes away, and MAX is <code>undefined</code> while the other file starts. A loud mistake became a silent one.', 3: 'It works, and it is how files of five thousand lines are born.' } },
      },
    ],
    outro: `A generator makes things when asked; a module shows only what it wants to. Both keep the inside inside.`,
  },

  // ---------------------------------------------------------------- waiting
  {
    id: 'waiting', title: 'waiting without stopping', minutes: 26, bench: 'lab',
    blurb: 'the event loop, promises, async and await, loading samples, and what to do when a file isn\'t there',
    steps: [
      {
        say: `<p>JavaScript on a page does one thing at a time. While your code runs, nothing else does: no clicks, no drawing, no
          timers. When it is finished, the page looks at what is waiting and takes the next thing. That round is called the
          <b>event loop</b>.</p>
          <p>So <code>setTimeout(f, 100)</code> doesn't promise "in 100 ms". It says "not before 100 ms, and then when there is
          time". In this lab <code>busy(300)</code> stands for work that keeps the page occupied for 300 ms.</p>`,
        quiz: { q: `What happens here?<pre>setTimeout(() => print('timer'), 100)\nbusy(300)\nprint('done')</pre>`,
          options: ['<code>timer</code> after 100 ms, then <code>done</code> after 300', '<code>done</code> after 300 ms, then <code>timer</code> right behind it', '<code>done</code> at once, <code>timer</code> after 100 ms'], answer: 1,
          why: 'Yes. The timer was due at 100 ms, but nobody could look at it before the code was done. Long work makes every timer late, which will matter a lot for rhythm.',
          wrong: { 0: 'For that, the timer would have to break into code that is still running. That never happens.', 2: 'busy doesn\'t wait in the background: it holds everything up, and <code>print(\'done\')</code> comes after it.' } },
      },
      {
        say: `<p>A <b>promise</b> is an object that stands for an answer that isn't there yet. You make one with a function that gets
          <code>resolve</code>; calling <code>resolve</code> means "here it is".</p>
          <pre>new Promise(resolve => setTimeout(resolve, 500))</pre>
          <p>In front of a promise you may write <code>await</code>: go on with the next line when it is ready. The page stays free in the meantime.
          You may use <code>await</code> at the top of a module, and inside a function marked <code>async</code>. An async function always gives
          back a promise itself.</p>`,
        task: `Write <code>wait(ms)</code>, so the three notes come half a second apart.`,
        code: `function wait(ms) {\n  // your turn: give back a promise\n}\n\nasync function call(m) {\n  note(m, 0.4)\n  await wait(500)\n}\n\nawait call(67)\nawait call(63)\nawait call(60)\nprint('done at', ctx.currentTime.toFixed(2), 's')\n`,
        wants: ['wait'],
        check: lab(r => {
          const n = pitched(r.tones);
          if (n.length !== 3) return `${n.length} notes; keep the three calls.`;
          if (n[2].at < 0.1) return 'All three came at once: wait gives nothing back yet, so there is nothing to await.';
          const at = n.map(t => t.at.toFixed(2)).join(', ');
          if (!n.every((t, i) => near(t.at, i * 0.5, 0.13))) return `The notes came at ${at} s; I expected about 0, 0.5 and 1.`;
          const p = r.got.wait(100);
          return p && isFn(p.then) ? true : 'wait should give back a promise.';
        }),
        hints: ['<code>return new Promise(resolve => …)</code>, and a timer calls <code>resolve</code>.'],
        solution: `function wait(ms) {\n  return new Promise(resolve => setTimeout(resolve, ms))\n}\n\nasync function call(m) {\n  note(m, 0.4)\n  await wait(500)\n}\n\nawait call(67)\nawait call(63)\nawait call(60)\nprint('done at', ctx.currentTime.toFixed(2), 's')\n`,
      },
      {
        say: `<p>Two kinds of things wait for their turn. What follows a promise (after an <code>await</code>, or in
          <code>.then(f)</code>, which means "call f when it is ready") waits in a short queue that is emptied as soon as the running code
          is done. Timers wait in another, and only come after that. <code>Promise.resolve()</code> is a promise that is ready at once.</p>`,
        quiz: { q: `In what order does this print?<pre>print('one')\nsetTimeout(() => print('two'), 0)\nPromise.resolve().then(() => print('three'))\nprint('four')</pre>`,
          options: ['one two three four', 'one four two three', 'one four three two', 'one three four two'], answer: 2,
          why: 'Yes. First the running code to its end, then the promise queue, then the timer, even with 0 milliseconds.',
          wrong: { 0: 'Neither the timer nor the promise can break into the running code, so <code>four</code> comes earlier.', 1: 'Almost. The promise queue is emptied before the page looks at timers.', 3: 'Ready or not, what comes after a promise waits until the running code is done.' } },
      },
      {
        say: `<p>Now a real sample. Getting one onto a page takes three waits:</p>
          <pre>let response = await fetch('kick.wav')\nlet bytes = await response.arrayBuffer()\nlet sound = await ctx.decodeAudioData(bytes)</pre>
          <p><code>fetch</code> asks a server for a file. <code>arrayBuffer()</code> waits for all of its bytes.
          <code>ctx</code> is the page's <b>audio context</b>, the sound engine of the browser; it decodes the file into samples. To play it, make a source, plug it into the speakers and
          start it:</p>
          <pre>let source = ctx.createBufferSource()\nsource.buffer = sound\nsource.connect(ctx.destination)\nsource.start(ctx.currentTime)</pre>
          <p>The lab has a pretend server with <code>kick.wav</code>, <code>snare.wav</code> and <code>hat.wav</code>. Each answer takes 80 ms.</p>`,
        task: `Finish <code>load(name)</code> so it gives back the decoded sound.`,
        code: `async function load(name) {\n  let response = await fetch(name)\n  // your turn: the bytes, then the sound\n}\n\nfunction hit(sound, at) {\n  let source = ctx.createBufferSource()\n  source.buffer = sound\n  source.connect(ctx.destination)\n  source.start(at)\n}\n\nlet kick = await load('kick.wav')\nprint(kick)\nlet now = ctx.currentTime\nfor (let i = 0; i < 4; i++) {\n  hit(kick, now + i * 0.4)\n}\n`,
        wants: ['kick'],
        check: lab(r => {
          const k = r.got.kick;
          if (k && isFn(k.then)) return 'kick is a promise, not a sound yet: an <code>await</code> is missing.';
          if (!k || !(k.duration > 0)) return 'load gives back nothing to play yet: it has to <code>return</code> the decoded sound.';
          const b = r.starts.filter(s => s.kind === 'buffer' && s.dur > 0);
          return b.length >= 4 && r.samples ? true : `${b.length} hits; the loop should play four.`;
        }),
        hints: ['Two lines and a return. Each of the two starts with <code>await</code> on the right side of its <code>=</code>.'],
        solution: `async function load(name) {\n  let response = await fetch(name)\n  let bytes = await response.arrayBuffer()\n  return await ctx.decodeAudioData(bytes)\n}\n\nfunction hit(sound, at) {\n  let source = ctx.createBufferSource()\n  source.buffer = sound\n  source.connect(ctx.destination)\n  source.start(at)\n}\n\nlet kick = await load('kick.wav')\nprint(kick)\nlet now = ctx.currentTime\nfor (let i = 0; i < 4; i++) {\n  hit(kick, now + i * 0.4)\n}\n`,
      },
      {
        say: `<p>Three files of 80 ms each, one after the other, take 240 ms. But they don't need each other, so why queue? Ask for all of them
          first, then wait once:</p>
          <pre>let [a, b] = await Promise.all([load('a.wav'), load('b.wav')])</pre>
          <p>Each <code>load( )</code> without <code>await</code> starts working and hands you its promise. <code>Promise.all</code> makes one promise
          out of a list of them: it is ready when all are, and gives the answers in the same order. If one fails, the whole fails.
          <code>let [a, b] = list</code> takes a list apart into names.</p>`,
        task: `Load the kit in one go. The first hit should sound before 0.15 s.`,
        code: `async function load(name) {\n  let response = await fetch(name)\n  return ctx.decodeAudioData(await response.arrayBuffer())\n}\nfunction hit(sound, at) {\n  let source = ctx.createBufferSource()\n  source.buffer = sound\n  source.connect(ctx.destination)\n  source.start(at)\n}\n\nlet kick = await load('kick.wav')\nlet snare = await load('snare.wav')\nlet hat = await load('hat.wav')\n\nlet now = ctx.currentTime\nprint('ready after', Math.round(now * 1000), 'ms')\nfor (let i = 0; i < 8; i++) {\n  hit(hat, now + i * 0.2)\n  if (i % 4 === 0) hit(kick, now + i * 0.2)\n  if (i % 4 === 2) hit(snare, now + i * 0.2)\n}\n`,
        check: lab(r => {
          const got = new Set(r.fetched), lens = new Set(r.starts.filter(s => s.kind === 'buffer').map(s => s.dur.toFixed(2)));
          for (const f of ['kick.wav', 'snare.wav', 'hat.wav']) if (!got.has(f)) return `${f} was never fetched.`;
          if (lens.size < 3) return 'All three sounds should be heard.';
          const first = Math.min(...r.starts.map(s => s.at));
          return first < 0.15 ? true : `The first hit came after ${Math.round(first * 1000)} ms: the files still wait for each other. Every <code>await</code> on its own line is a queue.`;
        }),
        hints: ['One await, in front of <code>Promise.all([ … ])</code>, with three calls of load in the list.', '<code>let names = [\'kick.wav\', …]</code> and <code>Promise.all(names.map(load))</code> does the same for a longer list.'],
        solution: `async function load(name) {\n  let response = await fetch(name)\n  return ctx.decodeAudioData(await response.arrayBuffer())\n}\nfunction hit(sound, at) {\n  let source = ctx.createBufferSource()\n  source.buffer = sound\n  source.connect(ctx.destination)\n  source.start(at)\n}\n\nlet [kick, snare, hat] = await Promise.all([\n  load('kick.wav'),\n  load('snare.wav'),\n  load('hat.wav'),\n])\n\nlet now = ctx.currentTime\nprint('ready after', Math.round(now * 1000), 'ms')\nfor (let i = 0; i < 8; i++) {\n  hit(hat, now + i * 0.2)\n  if (i % 4 === 0) hit(kick, now + i * 0.2)\n  if (i % 4 === 2) hit(snare, now + i * 0.2)\n}\n`,
      },
      {
        say: `<p>There is no <code>clap.wav</code>. Run this and look at the error: it complains about decoding, and that is not what went wrong.</p>
          <p><code>fetch</code> only fails when there is no answer at all. A server that says "404, not found" did answer, and what you decode
          is its error page. So look first: <code>response.ok</code> is true when the file is really there. If it isn't, stop with a message that
          names the file:</p>
          <pre>throw new Error('no ' + name + ' (' + response.status + ')')</pre>
          <p><code>throw</code> is Python's <code>raise</code>. Whoever called can catch it, and an <code>await</code> passes it on like a normal error:</p>
          <pre>try {\n  // something that may fail\n} catch (e) {\n  // here if it did; e.message says why\n}</pre>`,
        task: `Make <code>load</code> throw an error with the file's name in it. Then catch it below: print the message and use
          <code>snare.wav</code> instead.`,
        code: `async function load(name) {\n  let response = await fetch(name)\n  return ctx.decodeAudioData(await response.arrayBuffer())\n}\n\nlet clap = await load('clap.wav')\n\nfor (let i = 0; i < 4; i++) {\n  let source = ctx.createBufferSource()\n  source.buffer = clap\n  source.connect(ctx.destination)\n  source.start(ctx.currentTime + i * 0.4)\n}\n`,
        check: lab(r => {
          if (!r.fetched.includes('clap.wav')) return 'Keep asking for clap.wav first; the snare is for when it isn\'t there.';
          if (!r.starts.some(s => s.kind === 'buffer' && near(s.dur, 0.18, 0.01))) return 'No snare was played in its place.';
          return /clap/.test(r.output) ? true : 'It plays. But the console doesn\'t say which file was missing: put the name in the error, and print <code>e.message</code> where you catch it.';
        }),
        hints: ['In load, right after the fetch: <code>if (!response.ok) throw new Error(…)</code>. The <code>!</code> means "not".', 'Make <code>let clap</code> before the <code>try</code>, or it only exists between its brackets. Then <code>clap = await load(…)</code> in the try and in the catch.'],
        solution: `async function load(name) {\n  let response = await fetch(name)\n  if (!response.ok) {\n    throw new Error('no ' + name + ' (' + response.status + ')')\n  }\n  return ctx.decodeAudioData(await response.arrayBuffer())\n}\n\nlet clap\ntry {\n  clap = await load('clap.wav')\n} catch (e) {\n  print(e.message)\n  clap = await load('snare.wav')\n}\n\nfor (let i = 0; i < 4; i++) {\n  let source = ctx.createBufferSource()\n  source.buffer = clap\n  source.connect(ctx.destination)\n  source.start(ctx.currentTime + i * 0.4)\n}\n`,
      },
      {
        say: `<p>The last hunt of this lesson looks innocent. The kit is loaded in a <code>forEach</code> with an async function, and the program says the kit is
          empty.</p>
          <p><code>forEach</code> calls your function for each name and throws away what comes back. What came back were three promises. Nobody awaits them,
          so the next line runs at once, with nothing loaded.</p>`,
        task: `Repair it so the kit has its three sounds before the first hit.`,
        code: `async function load(name) {\n  let response = await fetch(name)\n  if (!response.ok) throw new Error('no ' + name)\n  return ctx.decodeAudioData(await response.arrayBuffer())\n}\n\nlet names = ['kick.wav', 'hat.wav', 'snare.wav']\nlet kit = {}\n\nnames.forEach(async name => {\n  kit[name] = await load(name)\n})\n\nprint('loaded:', Object.keys(kit).length)   // how many names\n\nlet now = ctx.currentTime\nObject.values(kit).forEach((sound, i) => {   // the sounds\n  let source = ctx.createBufferSource()\n  source.buffer = sound\n  source.connect(ctx.destination)\n  source.start(now + i * 0.3)\n})\n`,
        wants: ['kit'],
        check: lab(r => {
          const n = r.starts.filter(s => s.kind === 'buffer' && s.dur > 0).length;
          if (Object.keys(r.got.kit || {}).length < 3) return 'The kit still ends up without its three sounds.';
          return n >= 3 ? true : `${n} sounds were played: when the hits are scheduled the kit is still empty.`;
        }),
        hints: ['A plain <code>for (let name of names) { … }</code> does wait at an <code>await</code> inside it.', 'Or all at once: <code>await Promise.all(names.map(async name => { … }))</code>. map keeps the promises that forEach throws away.'],
        solution: `async function load(name) {\n  let response = await fetch(name)\n  if (!response.ok) throw new Error('no ' + name)\n  return ctx.decodeAudioData(await response.arrayBuffer())\n}\n\nlet names = ['kick.wav', 'hat.wav', 'snare.wav']\nlet kit = {}\n\nawait Promise.all(names.map(async name => {\n  kit[name] = await load(name)\n}))\n\nprint('loaded:', Object.keys(kit).length)   // how many names\n\nlet now = ctx.currentTime\nObject.values(kit).forEach((sound, i) => {   // the sounds\n  let source = ctx.createBufferSource()\n  source.buffer = sound\n  source.connect(ctx.destination)\n  source.start(now + i * 0.3)\n})\n`,
      },
    ],
    outro: `Start what can start together, await what you need, and let an error say which file it was about.`,
  },
];
