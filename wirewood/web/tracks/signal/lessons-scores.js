// signal, chapter 3 "scores made of rules": loops that drift, sieves, bounces, a slipping pulse, rules for players,
// and a score that explains itself. The checks run the learner's functions on other values; none needs the rendered
// sound, so tests/signal-scores.test.mjs can run all of them in node.
import { near, equal, isFn, lab, pitched, say } from './checks.js';

/** a starter made from the solution, so the two can't drift apart */
const gap = (src, from, to) => { if (!src.includes(from)) throw new Error('gap: ' + from); return src.replace(from, () => to); };
const gcd = (a, b) => (b ? gcd(b, a % b) : a);
const lcm = l => l.reduce((a, b) => a * b / gcd(a, b), 1);
const need = (r, name) => (isFn(r.got[name]) ? null : `I look for a function <code>${name}</code>.`);
const inSieve = (rules, n) => rules.some(([M, I]) => ((n % M) + M) % M === I);
const upTo = (n, f) => Array.from({ length: n }, (_, i) => i).filter(f);
const list = a => (a && a.length !== undefined && typeof a !== 'string' ? Array.from(a) : null);
/** compare a function's answers with a list of [args, wanted] */
const tries = (r, name, cases, more = '') => {
  const no = need(r, name); if (no) return no;
  for (const [args, want] of cases) {
    const got = r.got[name](...structuredClone(args));
    const ok = Array.isArray(want) ? !!list(got) && equal(list(got), want) : typeof want === 'number' ? typeof got === 'number' && near(got, want, 1e-6) : got === want;
    if (!ok) return `<code>${name}(${args.map(a => JSON.stringify(a)).join(', ')})</code> should give ${say(want)}; yours gives ${say(got)}. ${more}`;
  }
  return true;
};

// ---------------------------------------------------------------- drift

const STEPS = `function steps(bits, n) {
  let out = []
  for (let i = 0; i < n; i++) {
    if (bits >> i & 1) out.push(i)
  }
  return out
}
`;
const STEPS_USE = `
let clave = 0b0001010001001001      // read it from the right
print(steps(clave, 16))
for (let i of steps(clave, 16)) note(72, 0.1, i * 0.12)
for (let i = 0; i < 16; i += 4) drum('kick', i * 0.12)
`;
const ROTATE = `function rotate(bits, n, k) {
  let all = (1 << n) - 1            // n ones
  return (bits << k | bits >> (n - k)) & all
}
`;
const ROTATE_USE = `
let p = 0b01101101                  // five hits in eight steps
for (let turn = 0; turn < 4; turn++) {
  let q = rotate(p, 8, turn)
  print(q.toString(2).padStart(8, '0'), steps(q, 8).length, 'hits')
  for (let i of steps(p, 8)) note(60, 0.08, (turn * 8 + i) * 0.15, 0.5)
  for (let i of steps(q, 8)) note(67, 0.08, (turn * 8 + i) * 0.15, 0.5)
}
`;
const MEET = `function meet(lengths) {
  let all = 1
  for (let n of lengths) {
    let step = all
    while (all % n !== 0) all += step
  }
  return all
}
`;
const MEET_USE = `
print('5 and 7:', meet([5, 7]))
print('4 and 6:', meet([4, 6]))
print('5, 7 and 8:', meet([5, 7, 8]), 'steps')
`;
const LOOPS = `function drift(loops, count) {
  let events = []
  for (let i = 0; i < count; i++) {
    for (let loop of loops) {
      let m = loop[i % loop.length]
      if (m) events.push({ i, m })
    }
  }
  return events
}
`;
const LOOPS_USE = `
let loops = [
  [57, 0, 64, 0, 60],
  [76, 0, 0, 72, 0, 79, 0],
  [45, 0, 0, 0, 0, 0, 52, 0],
]
let events = drift(loops, 70)
for (let { i, m } of events) note(m, 0.2, i * 0.14, 0.4)
print(events.length, 'notes')
`;

const drift = {
  id: 'drift', title: 'loops that drift apart', minutes: 26, bench: 'lab',
  chapter: 'scores made of rules',
  chapterNote: 'Pieces that a rule writes and a list proves: loops of unequal length, sieves, waits that shrink, a pulse that slips, and parts a person can play.',
  blurb: 'a rhythm in one number, turned round, and three short loops that take 280 steps to meet',
  steps: [
    {
      say: `<p>Sixteen steps, each on or off, fit in one number: one <b>bit</b> per step. <code>0b1001</code> is JavaScript's way to write a number in bits,
        and here the one on the right is step 0.</p>
        <p>To ask for bit i, push the number i places to the right with <code>&gt;&gt;</code> and keep the last bit with <code>&amp; 1</code>.</p>`,
      task: 'Write <code>steps(bits, n)</code>: the list of steps from 0 to n − 1 that are on.',
      wants: ['steps'],
      code: gap(STEPS, '    if (bits >> i & 1) out.push(i)', '    // your turn') + STEPS_USE,
      check: lab(r => tries(r, 'steps', [[[0b1001, 4], [0, 3]], [[0b1001, 3], [0]], [[0b10110, 5], [1, 2, 4]], [[0, 8], []]])),
      hints: ['<code>bits &gt;&gt; i &amp; 1</code> is 1 when step i is on, and otherwise 0.', '<code>if (bits &gt;&gt; i &amp; 1) out.push(i)</code>'],
      solution: STEPS + STEPS_USE,
    },
    {
      say: `<p>Two players clap the same pattern, and one of them moves a step further every time round. That is <b>phasing</b>, and it makes a long piece out of
        a very short one.</p>
        <p>Moving on by k is <code>bits &lt;&lt; k</code>. This version loses hits: the last line prints fewer than five.</p>`,
      task: '<b>Bug hunt.</b> Bits that leave at the top must come in again at the bottom. Repair <code>rotate</code>.',
      wants: ['rotate'],
      code: STEPS + ROTATE.replace('(bits << k | bits >> (n - k)) & all', '(bits << k) & all') + ROTATE_USE,
      check: lab(r => tries(r, 'rotate', [[[0b1001, 4, 1], 0b0011], [[0b01101101, 8, 3], 0b01101011], [[0b10000, 5, 2], 0b00010], [[0b101, 3, 0], 0b101]], 'What was at the top should come in at the bottom.')),
      hints: ['The k bits that fall off the top are the number pushed <code>n - k</code> places to the right.', 'Join the two halves with <code>|</code>: <code>(bits &lt;&lt; k | bits &gt;&gt; (n - k)) &amp; all</code>'],
      solution: STEPS + ROTATE + ROTATE_USE,
    },
    {
      say: `<p>Another way to drift: loops of different lengths. Loops of 5 and 7 steps start together and meet again after 35. What you look for is the smallest number
        that all lengths divide, the <b>least common multiple</b>.</p>
        <p><code>a % b</code> is what remains when you divide a by b. It is 0 when b fits exactly.</p>`,
      task: 'Write <code>meet(lengths)</code> for any list. Mind 4 and 6: they meet after 12, not 24.',
      wants: ['meet'],
      code: gap(MEET, `    let step = all
    while (all % n !== 0) all += step`, '    all = all * n      // your turn: this is often too much') + MEET_USE,
      check: lab(r => tries(r, 'meet', [[[[4, 6]], 12], [[[5, 7, 8]], 280], [[[6, 10, 15]], 30], [[[9]], 9]], 'It is the smallest number that every length divides.')),
      hints: ['Go through the lengths one by one. <code>all</code> is where the loops so far meet.', 'Keep adding the old <code>all</code> until n divides it: <code>while (all % n !== 0) all += step</code>'],
      solution: MEET + MEET_USE,
    },
    {
      say: `<p>You have three loops of 16 steps, and the piece is boring after ten seconds. A step lasts 0.2 s.</p>`,
      quiz: { q: 'What gives you the longest time without a repeat for the least new material?', options: ['make them 13, 15 and 16 steps long', 'make them 8, 16 and 32 steps long', 'add a fourth loop of 16', 'write one new loop of 160 steps'], answer: 0,
        why: '13, 15 and 16 share no divisor, so they meet after 3120 steps: more than ten minutes, from fewer notes than you had. What you give up is control. Some of the meetings will be ugly, and you didn\'t write any of them.',
        wrong: { 1: '32 is a multiple of the other two. It all repeats after 6.4 seconds.', 2: 'Thicker, but it still comes back every 3.2 seconds.', 3: 'You decide every note, which is worth something. But it is 160 steps of work for 32 seconds.' } },
    },
    {
      say: `<p>Now the loops themselves. A loop is a list of notes with 0 for silence. At step i a loop is at place <code>i % loop.length</code>.</p>`,
      task: 'Write <code>drift(loops, count)</code>: a list of <code>{ i, m }</code>, one for each note that sounds in steps 0 to count − 1.',
      wants: ['drift'],
      seconds: 12,
      code: gap(LOOPS, `      let m = loop[i % loop.length]
      if (m) events.push({ i, m })`, '      // your turn') + LOOPS_USE,
      check: lab(r => {
        const no = need(r, 'drift'); if (no) return no;
        const e = list(r.got.drift([[60, 0], [70, 71, 0]], 7));
        if (!e) return 'drift should give back a list.';
        const got = e.map(x => x.i + ':' + x.m).sort().join(' '), want = ['0:60', '2:60', '4:60', '6:60', '0:70', '3:70', '6:70', '1:71', '4:71'].sort().join(' ');
        if (got !== want) return `For [60, 0] and [70, 71, 0] over 7 steps I expected ${say(want)} and got ${say(got)}.`;
        return pitched(r.tones).length > 20 ? true : 'The list is right. Leave the lines in that play it.';
      }),
      hints: ['<code>loop[i % loop.length]</code> starts again by itself.', 'Only push when m isn\'t 0.'],
      solution: LOOPS + LOOPS_USE,
    },
  ],
  outro: 'Short loops, long piece. The remainder did all the work, and it can do more: next it chooses the notes too.',
};

// ---------------------------------------------------------------- sieve

const CLASS = `function on(n, M, I) {
  return ((n % M) + M) % M === I
}
`;
const CLASS_USE = `
let row = ''
for (let n = -6; n < 7; n++) row += on(n, 3, 0) ? 'x' : '.'
print(row)
print(-6 % 3, -5 % 3, 5 % 3)
`;
const UNION = `function sieve(rules, N) {
  let out = []
  for (let n = 0; n < N; n++) {
    if (rules.some(([M, I]) => on(n, M, I))) out.push(n)
  }
  return out
}
`;
const UNION_USE = `
let s = sieve([[3, 0], [4, 0]], 24)
print(s)
for (let n of s) note(60, 0.1, n * 0.12)
for (let n = 0; n < 24; n += 12) drum('kick', n * 0.12)
`;
const BOTH = `function both(a, b, N) {
  let out = []
  for (let n = 0; n < N; n++) {
    if (on(n, a[0], a[1]) && on(n, b[0], b[1])) out.push(n)
  }
  return out
}
`;
const BOTH_USE = `
print('4,1 and 6,3:', both([4, 1], [6, 3], 48))
print('4,1 and 6,2:', both([4, 1], [6, 2], 48))
`;
const FIND = `function find(list, N) {
  let rules = []
  let left = new Set(list)              // not yet explained
  for (let M = 1; M <= N && left.size; M++) {
    for (let I = 0; I < M; I++) {
      let hits = sieve([[M, I]], N)
      let fits = hits.every(n => list.includes(n))
      if (fits && hits.some(n => left.has(n))) {
        rules.push([M, I])
        hits.forEach(n => left.delete(n))
      }
    }
  }
  return rules
}
`;
const FIND_USE = `
let wanted = [0, 2, 3, 4, 6, 8, 9, 10]
let rules = find(wanted, 12)
print('rules:', rules)
print('back again:', sieve(rules, 12))
`;
const WEAVE = `function weave(when, which, N) {
  let times = sieve(when, N)
  let pitches = sieve(which, 25)
  return times.map((n, i) => {
    return { n, m: 48 + pitches[i % pitches.length] }
  })
}
`;
const WEAVE_USE = `
let events = weave([[8, 0], [8, 3], [5, 1]], [[7, 0], [12, 2], [5, 4]], 60)
print(events.slice(0, 6))
for (let { n, m } of events) note(m, 0.18, n * 0.12, 0.5)
`;
const U34 = upTo(24, n => inSieve([[3, 0], [4, 0]], n));

const sieveLesson = {
  id: 'sieve', title: 'a sieve for time and pitch', minutes: 32, bench: 'lab',
  blurb: 'rhythms and scales from remainders, and the way back from a list to its rules',
  steps: [
    {
      say: `<p>"Every third step, starting at 0" is a rule with two numbers: M, how far apart, and I, where it starts. All n whose remainder after M is I form a
        <b>residue class</b>. The composer Iannis Xenakis built scales and rhythms out of these and called them sieves.</p>
        <p>One trap: in JavaScript <code>-5 % 3</code> is −2. A remainder takes the sign of what you divide. Below zero the rule should simply go on.</p>`,
      task: 'Write <code>on(n, M, I)</code>, true when n is in the class, also for negative n.',
      wants: ['on'],
      code: gap(CLASS, '((n % M) + M) % M === I', 'n % M === I      // your turn: try -5, 3, 1') + CLASS_USE,
      check: lab(r => tries(r, 'on', [[[6, 3, 0], true], [[7, 3, 0], false], [[-5, 3, 1], true], [[-6, 3, 0], true], [[-1, 4, 3], true], [[-1, 4, 1], false]])),
      hints: ['Add M once and take the remainder again: then it can\'t be negative.', '<code>((n % M) + M) % M === I</code>'],
      solution: CLASS + CLASS_USE,
    },
    {
      say: `<p>One class is a metronome. Put two together and it gets interesting: every third step <b>or</b> every fourth. That is a <b>union</b>.</p>`,
      task: 'Write <code>sieve(rules, N)</code>: all n from 0 to N − 1 that are in at least one rule. A rule is a pair <code>[M, I]</code>. No n twice.',
      wants: ['sieve'],
      code: CLASS + gap(UNION, '    if (rules.some(([M, I]) => on(n, M, I))) out.push(n)', '    // your turn') + UNION_USE,
      check: lab(r => tries(r, 'sieve', [[[[[3, 0], [4, 0]], 24], U34], [[[[5, 2]], 13], [2, 7, 12]], [[[], 5], []]])),
      hints: ['<code>rules.some(rule =&gt; …)</code> is true if it holds for at least one.', '<code>rules.some(([M, I]) =&gt; on(n, M, I))</code>'],
      solution: CLASS + UNION + UNION_USE,
    },
    {
      say: `<p>With <b>and</b> in place of or you get the <b>intersection</b>: only the steps where both rules agree.</p>`,
      task: 'Write <code>both(a, b, N)</code>, and look at the two lists it prints.',
      wants: ['both'],
      code: CLASS + gap(BOTH, '    if (on(n, a[0], a[1]) && on(n, b[0], b[1])) out.push(n)', '    // your turn') + BOTH_USE,
      check: lab(r => tries(r, 'both', [[[[4, 1], [6, 3], 48], [9, 21, 33, 45]], [[[4, 1], [6, 2], 48], []], [[[3, 1], [5, 1], 32], [1, 16, 31]]])),
      hints: ['<code>on(…) &amp;&amp; on(…)</code>'],
      solution: CLASS + BOTH + BOTH_USE,
    },
    {
      say: `<p>[4, 1] and [6, 3] meet every 12 steps. [4, 1] and [6, 2] printed an empty list.</p>`,
      quiz: { q: 'Would they meet if you looked further?', options: ['no: one has only odd numbers and the other only even ones', 'yes, after 4 × 6 = 24 steps', 'yes, but only below zero', 'you can\'t know without a computer'], answer: 0,
        why: '4 and 6 are both even, so stepping by them never changes odd into even. In general two classes meet if their starts differ by a multiple of the largest number that divides both M, here 2. If they meet at all, it is every 12 steps.',
        wrong: { 1: 'The list went to 48 and it was empty all the way.', 2: 'The rule goes on the same way in both directions.', 3: 'Two starts and one common divisor are enough.' } },
    },
    {
      say: `<p>And back: here is a rhythm, find the rules. Try every M from small to large and every I below it. A class <b>fits</b> if all its hits are in the list.
        If it fits and explains something new, keep it.</p>`,
      task: 'In <code>find</code>, fill in <code>fits</code>. As it stands, every class is accepted.',
      wants: ['find'],
      code: CLASS + UNION + gap(FIND, 'hits.every(n => list.includes(n))', 'true        // your turn') + FIND_USE,
      check: lab(r => {
        const no = need(r, 'find'); if (no) return no;
        for (const [l, N] of [[U34, 24], [[0, 2, 3, 4, 6, 8, 9, 10], 12], [[1, 4, 6, 7, 10, 11], 12]]) {
          const rules = list(r.got.find(l.slice(), N));
          if (!rules) return 'find should give back a list of [M, I] pairs.';
          const back = upTo(N, n => inSieve(rules, n));
          if (!equal(back, l)) return `For ${say(l)} your rules are ${say(rules)}, and those give ${say(back)}. A class may only be kept if <b>all</b> its hits are in the list.`;
          if (rules.length >= l.length) return `${rules.length} rules for ${l.length} notes is no shorter than the list. Begin with small M.`;
        }
        return true;
      }),
      hints: ['<code>every</code> is true if something holds for all items; <code>includes</code> asks if a list contains a value.', '<code>hits.every(n =&gt; list.includes(n))</code>'],
      solution: CLASS + UNION + FIND + FIND_USE,
    },
    {
      say: `<p>A sieve doesn't care what it counts. Count steps and it is a rhythm. Count half steps above a low note and it is a scale, often one that doesn't repeat
        at the octave.</p>`,
      task: 'Write <code>weave(when, which, N)</code>: a time sieve over N steps and a pitch sieve over 25 half steps above 48. Event i takes the next pitch, and starts again at the bottom when they run out. Give back <code>{ n, m }</code>.',
      wants: ['weave'],
      seconds: 10,
      code: CLASS + UNION + gap(WEAVE, 'm: 48 + pitches[i % pitches.length]', 'm: 48      // your turn') + WEAVE_USE,
      check: lab(r => {
        const no = need(r, 'weave'); if (no) return no;
        for (const [a, b, N] of [[[[2, 0]], [[12, 0], [12, 7]], 20], [[[3, 0], [4, 0]], [[5, 1]], 24]]) {
          const e = list(r.got.weave(a, b, N)), p = upTo(25, n => inSieve(b, n)), t = upTo(N, n => inSieve(a, n));
          if (!e || !equal(e.map(x => x.n), t)) return `The times should be ${say(t)}; yours are ${say(e && e.map(x => x.n))}.`;
          const m = t.map((_, i) => 48 + p[i % p.length]);
          if (!equal(e.map(x => x.m), m)) return `The notes should be ${say(m)}; yours are ${say(e.map(x => x.m))}.`;
        }
        return pitched(r.tones).length > 10 ? true : 'The list is right. Leave the line in that plays it.';
      }),
      hints: ['<code>pitches[i % pitches.length]</code> goes round.', '48 plus that.'],
      solution: CLASS + UNION + WEAVE + WEAVE_USE,
    },
  ],
  outro: 'Two numbers a rule, and rules you can join. Next, time that isn\'t on a grid.',
};

// ---------------------------------------------------------------- bounce

const WAITS = `function bounce(first, ratio, least) {
  let times = [0]
  let at = 0, wait = first
  while (wait >= least) {
    at += wait
    times.push(at)
    wait *= ratio
  }
  return times
}
`;
const WAITS_USE = `
let times = bounce(0.5, 0.9, 0.01)
print(times.length, 'hits, the last at', times[times.length - 1])
for (let t of times) drum('snare', t, 0.6)
`;
const TOTAL = `function lands(first, ratio) {
  return first / (1 - ratio)
}
`;
const TOTAL_USE = `
print('0.5 s and 0.9 comes to rest at', lands(0.5, 0.9))
let least = 0.0001, at = 0
for (let w = 0.5; w > least; w *= 0.9) at += w
print('adding them up:', at)
`;
const RAMP = `function ramp(from, to, beats) {
  let times = [], at = 0
  for (let i = 0; i < beats; i++) {
    times.push(at)
    let bpm = from + (to - from) * i / (beats - 1)
    at += 60 / bpm
  }
  return times
}
`;
const RAMP_USE = `
let times = ramp(90, 240, 16)
print(times.map(t => t.toFixed(2)).join('  '))
for (let t of times) note(69, 0.08, t)
`;
const FIT = `function fit(first, beats, secs) {
  let low = 0.01, high = 2
  for (let k = 0; k < 50; k++) {
    let ratio = (low + high) / 2
    let sum = 0, wait = first
    for (let i = 0; i < beats; i++) {
      sum += wait
      wait *= ratio
    }
    if (sum > secs) high = ratio
    else low = ratio
  }
  return low
}
`;
const FIT_USE = `
let r = fit(0.6, 16, 5)
print('each wait is the last one times', r)
let at = 0, wait = 0.6
for (let i = 0; i < 16; i++) {
  note(60 + i, 0.1, at, 0.6)
  at += wait
  wait *= r
}
print('arrives at', at)
drum('kick', at)
note(76, 0.6, at)
`;
const geo = (first, ratio, least) => { const t = [0]; let at = 0; for (let w = first; w >= least; w *= ratio) t.push(at += w); return t; };
const rampRef = (a, b, n) => { const t = []; let at = 0; for (let i = 0; i < n; i++) { t.push(at); at += 60 / (a + (b - a) * i / (n - 1)); } return t; };

const bounceLesson = {
  id: 'bounce', title: 'a ball and a brake', minutes: 26, bench: 'lab',
  blurb: 'waits that shrink by a ratio, tempo that changes, and arriving on time',
  steps: [
    {
      say: `<p>Drop a ball. Every bounce takes a little less time than the last, always by the same factor. Multiply each wait by a <b>ratio</b> under 1 and you
        hear a ball at once, whatever sound you give it.</p>`,
      task: 'Write <code>bounce(first, ratio, least)</code>: the times of the hits. The first is at 0, the next after <code>first</code> seconds, and it stops when a wait falls below <code>least</code>.',
      wants: ['bounce'],
      code: gap(WAITS, `    at += wait
    times.push(at)
    wait *= ratio`, '    // your turn\n    break') + WAITS_USE,
      check: lab(r => tries(r, 'bounce', [[[1, 0.5, 0.1], geo(1, 0.5, 0.1)], [[0.4, 0.8, 0.05], geo(0.4, 0.8, 0.05)]])),
      hints: ['Three things in the loop: move <code>at</code> on by the wait, write it down, make the wait shorter.', 'Take the <code>break</code> out.'],
      solution: WAITS + WAITS_USE,
    },
    {
      say: `<p>In theory the ball bounces for ever, and yet it is still after 5 seconds. Endlessly many waits, one finite sum. For a ratio r under 1 it is first / (1 − r).</p>`,
      task: 'Write <code>lands(first, ratio)</code>, the moment it comes to rest, and compare with the adding up.',
      wants: ['lands'],
      code: gap(TOTAL, 'first / (1 - ratio)', 'first      // your turn') + TOTAL_USE,
      check: lab(r => tries(r, 'lands', [[[0.5, 0.9], 5], [[1, 0.5], 2], [[0.3, 0.7], 1]])),
      hints: ['Brackets: <code>first / (1 - ratio)</code>'],
      solution: TOTAL + TOTAL_USE,
    },
    {
      say: `<p>Turn it round: you want the ball to come to rest exactly on the first beat of a bar, 4 seconds from now, and it should start with a wait of 0.5 s.</p>`,
      quiz: { q: 'Which ratio?', options: ['0.875', '0.8', '0.125', '1.125'], answer: 0,
        why: '0.5 / (1 − r) = 4, so 1 − r = 0.125 and r = 0.875.',
        wrong: { 1: 'That lands after 2.5 seconds.', 2: 'That is 1 − r. With this ratio it is over in 0.57 seconds.', 3: 'Over 1 the waits grow, and it never comes to rest.' } },
    },
    {
      say: `<p>Now a tempo that goes from 90 to 240 beats a minute over 16 beats. At bpm beats a minute a beat lasts 60 / bpm seconds. This version sounds
        wrong: look at the times. They run up to 4 seconds or so and end up barely moving.</p>`,
      task: '<b>Bug hunt.</b> Each time is worked out as if the whole piece so far had been at the present tempo. Repair <code>ramp</code>.',
      wants: ['ramp'],
      code: `function ramp(from, to, beats) {
  let times = []
  for (let i = 0; i < beats; i++) {
    let bpm = from + (to - from) * i / (beats - 1)
    times.push(i * 60 / bpm)
  }
  return times
}
` + RAMP_USE,
      check: lab(r => tries(r, 'ramp', [[[60, 120, 5], rampRef(60, 120, 5)], [[100, 100, 4], [0, 0.6, 1.2, 1.8]], [[200, 80, 9], rampRef(200, 80, 9)]], 'Each beat starts where the last one ended.')),
      hints: ['Keep a running time, <code>let at = 0</code>, like the ball did.', 'Push <code>at</code> first, then <code>at += 60 / bpm</code>.'],
      solution: RAMP + RAMP_USE,
    },
    {
      say: `<p>Two ways to get from 60 to 240: add the same number of beats a minute each time, or multiply by the same ratio each time.</p>`,
      quiz: { q: 'You want it to feel evenly faster all the way. Which do you try first, and what does it cost?', options: ['the ratio; in return the tempos in between are odd numbers no metronome shows', 'adding; it is a straight line, so it is even', 'the ratio; in return you can\'t know when it ends', 'adding; the ratio never reaches 240'], answer: 0,
        why: 'As with pitch, we compare tempos by ratio. 60 to 80 is a big change and 220 to 240 is hardly one, though both add 20. For a player with a click track, round steps may still be the better choice.',
        wrong: { 1: 'Straight in beats a minute. It feels as if it rushes at first and then stalls.', 2: 'You can: it is a sum, and in a moment you\'ll choose the end yourself.', 3: '15 steps of the ratio 1.0968 get you there.' } },
    },
    {
      say: `<p>The hard one: 16 waits, the first is 0.6 s, and together they must last exactly 5 seconds. Which ratio? There is no neat formula, but there is a
        neat way: guess in the middle, see if it is too long, and throw half of the range away. Fifty times. That is <b>bisection</b>.</p>`,
      task: 'In <code>fit</code>, add up the waits for this ratio in <code>sum</code>.',
      wants: ['fit'],
      code: gap(FIT, `    for (let i = 0; i < beats; i++) {
      sum += wait
      wait *= ratio
    }`, '    // your turn: add up all the waits') + FIT_USE,
      check: lab(r => {
        const no = need(r, 'fit'); if (no) return no;
        for (const [first, beats, secs] of [[0.6, 16, 5], [0.5, 8, 4], [0.2, 10, 6]]) {
          const q = r.got.fit(first, beats, secs); let sum = 0, w = first;
          for (let i = 0; i < beats; i++) { sum += w; w *= q; }
          if (!near(sum, secs, 1e-3)) return `${beats} waits from ${first} s with your ratio ${say(q)} last ${sum.toFixed(3)} s, and I wanted ${secs}.`;
        }
        return true;
      }),
      hints: ['A loop of <code>beats</code> turns: add the wait, then multiply it by the ratio.', '<code>sum += wait</code>, <code>wait *= ratio</code>'],
      solution: FIT + FIT_USE,
    },
  ],
  outro: 'You can speed up, slow down and still arrive on the beat. The next pulse has no plan at all, only a neighbour.',
};

// ---------------------------------------------------------------- slip

const PULSE = `function pulse(secs, push, dt) {
  let a = 0, b = 0, times = []
  for (let t = 0; t < secs; t += dt) {
    let was = Math.floor(a)
    let goA = 1.3 + push * Math.sin(2 * Math.PI * b)
    let goB = 2.1 + push * Math.sin(2 * Math.PI * a)
    a += goA * dt
    b += goB * dt
    if (Math.floor(a) > was) times.push(t + dt)
  }
  return times
}
`;
const PULSE_USE = `
let times = pulse(10, 0.6, 0.001)
let waits = times.slice(1).map((t, i) => t - times[i])
print(waits.map(w => w.toFixed(2)).join('  '))
for (let t of times) note(57, 0.12, t)
`;
const COMPARE = `
for (let dt of [0.002, 0.001, 0.0005]) {
  let times = pulse(10, 0.6, dt)
  let last = times[times.length - 1]
  print('dt', dt, ':', times.length, 'beats, the last at', last)
}
for (let t of pulse(10, 0.6, 0.001)) note(57, 0.12, t)
`;
const NEIGH = `function neighbours(times) {
  let out = []
  for (let i = 2; i < times.length; i++) {
    out.push((times[i] - times[i - 1]) / (times[i - 1] - times[i - 2]))
  }
  return out
}
`;
const NEIGH_USE = `
let even = neighbours([0, 0.5, 1, 1.5])
print('a metronome:', even)
for (let push of [0.1, 0.4, 0.8]) {
  let q = neighbours(pulse(30, push, 0.001))
  let low = Math.min(...q).toFixed(2), high = Math.max(...q).toFixed(2)
  print('push', push, 'from', low, 'to', high)
}
for (let t of pulse(12, 0.8, 0.001)) note(57, 0.12, t, 0.7)
`;
const pulseOk = r => {
  const no = need(r, 'pulse'); if (no) return no;
  const f = r.got.pulse, w = t => t.slice(1).map((x, i) => x - t[i]);
  const calm = list(f(10, 0, 0.001));
  if (!calm || calm.length !== 13 && calm.length !== 12) return `With push 0 the beat should be steady, 13 beats in 10 seconds; I count ${calm ? calm.length : 'none'}.`;
  if (w(calm).some(x => !near(x, 1 / 1.3, 0.003))) return 'With push 0 every wait should be 1 / 1.3, about 0.77 s.';
  const one = list(f(10, 0.6, 0.001)), two = list(f(10, 0.6, 0.0005)), x = w(one);
  if (!x.length || Math.max(...x) - Math.min(...x) < 0.1) return 'With push 0.6 the waits hardly differ. Each speed should change with the sine of the other wave\'s place.';
  if (Math.min(...x) < 1 / 1.9 - 0.01 || Math.max(...x) > 1 / 0.7 + 0.01) return 'The waits go too far: a speed of 1.3 with a push of 0.6 stays between 0.7 and 1.9.';
  if (one.length !== two.length || one.some((t, i) => !near(t, two[i], 0.02))) return `With steps of 1 ms the last beat is at ${one.at(-1).toFixed(2)} s, with steps of half a ms at ${two.at(-1).toFixed(2)} s. The rhythm may not depend on how finely you calculate: everything that moves must be multiplied by <code>dt</code>.`;
  return true;
};

const slip = {
  id: 'slip', title: 'a pulse that slips', minutes: 26, bench: 'lab',
  blurb: 'two slow waves that push each other: uneven, never random, the same every time',
  steps: [
    {
      say: `<p>Take two slow waves. One goes round 1.3 times a second, the other 2.1 times, and there is a beat each time the first one completes a turn. Alone that is a
        metronome.</p>
        <p>Now let each push the other: how fast a goes depends on where b is, and the other way round. Two <b>coupled oscillators</b>. Fireflies and heart cells do something like it.</p>
        <p>The program goes forward in small steps of <code>dt</code> seconds. A speed times dt is how far you get in that step.</p>`,
      task: 'Give both speeds their push: <code>push</code> times the sine of the <b>other</b> wave\'s place (2π for each turn).',
      wants: ['pulse'], seconds: 11,
      code: gap(gap(PULSE, '1.3 + push * Math.sin(2 * Math.PI * b)', '1.3      // your turn'), '2.1 + push * Math.sin(2 * Math.PI * a)', '2.1      // and here') + PULSE_USE,
      check: lab(pulseOk),
      hints: ['<code>Math.sin(2 * Math.PI * b)</code> swings between −1 and 1 as b goes round.', '<code>let goA = 1.3 + push * Math.sin(2 * Math.PI * b)</code>, and goB with a.'],
      solution: PULSE + PULSE_USE,
    },
    {
      say: `<p>Somebody tuned the push by ear and wrote it into the step directly. It sounds fine at 1 ms. Then the program moves to another machine, the step becomes half a millisecond, and
        the piece is different.</p>`,
      task: '<b>Bug hunt.</b> Run it and compare the three lines. Repair <code>pulse</code> so that dt no longer matters.',
      wants: ['pulse'], seconds: 11,
      code: `function pulse(secs, push, dt) {
  let a = 0, b = 0, times = []
  for (let t = 0; t < secs; t += dt) {
    let was = Math.floor(a)
    let toA = push / 1000 * Math.sin(2 * Math.PI * b)
    let toB = push / 1000 * Math.sin(2 * Math.PI * a)
    a += 1.3 * dt + toA
    b += 2.1 * dt + toB
    if (Math.floor(a) > was) times.push(t + dt)
  }
  return times
}
` + COMPARE,
      check: lab(pulseOk),
      hints: ['<code>/ 1000</code> is dt in disguise, and only when dt is 0.001.', 'Write <code>push * dt * Math.sin(…)</code> in both lines.'],
      solution: PULSE + COMPARE,
    },
    {
      say: `<p>A listener says: "Nice, but that is random timing, isn't it?"</p>`,
      quiz: { q: 'What is the difference that you can hear or show?', options: ['each wait follows from the state just before, so it leans and recovers, and every run is the same', 'none: with enough push it becomes random', 'random timing would be louder', 'random timing repeats after a while, and this doesn\'t'], answer: 0,
        why: 'There is no dice in it. The waits run in shapes, longer, longer, shorter, because the two waves carry their history along. Dice that you throw anew for every beat have no memory.',
        wrong: { 1: 'It gets less even, and it stays a rule: run it twice and compare.', 2: 'Loudness has nothing to do with it.', 3: 'Dice without a seed don\'t repeat either.' } },
    },
    {
      say: `<p>How uneven is it? Compare each wait with the one before: 1 is a steady beat, 2 is twice as long. If every ratio were 1, 2 or 1/2 you could write it down in plain notes.
        Between those lie the rhythms that slip.</p>`,
      task: 'Write <code>neighbours(times)</code>: for each beat from the third on, its wait divided by the wait before it.',
      wants: ['neighbours'], seconds: 13,
      code: PULSE + gap(NEIGH, '    out.push((times[i] - times[i - 1]) / (times[i - 1] - times[i - 2]))', '    // your turn') + NEIGH_USE,
      check: lab(r => tries(r, 'neighbours', [[[[0, 1, 3, 4]], [2, 0.5]], [[[1, 1.5, 2, 3.5]], [1, 3]], [[[0, 1]], []]])),
      hints: ['The wait before beat i is <code>times[i] - times[i - 1]</code>.', 'Divide it by <code>times[i - 1] - times[i - 2]</code>, with brackets round both.'],
      solution: PULSE + NEIGH + NEIGH_USE,
    },
    {
      say: `<p>You want a drummer to play along with this pulse at a concert.</p>`,
      quiz: { q: 'What do you hand over?', options: ['a click or a light from the program, and a push small enough to follow', 'the printed times in seconds, to three decimals', 'the formula', 'a score rounded to sixteenth notes'], answer: 0,
        why: 'People follow a pulse they can feel coming. A light push leaves the waits close to each other, so the next beat can be guessed. More push is livelier and harder to join.',
        wrong: { 1: 'Nobody can count milliseconds while playing.', 2: 'Right, exact, and of no use to two hands.', 3: 'Playable, but what slipped is just what the rounding removes.' } },
    },
  ],
  outro: 'You wrote a pulse that leans without a single dice. Next, the people who have to play it.',
};

// ---------------------------------------------------------------- voices

const LADDER = `function ladder(chord, low, high) {
  let out = []
  for (let m = low; m <= high; m++) {
    if (chord.includes(m % 12)) out.push(m)
  }
  return out
}
`;
const LADDER_USE = `
let aMinor = [9, 0, 4]                 // A, C, E
print(ladder(aMinor, 57, 72))
ladder(aMinor, 45, 81).forEach((m, i) => note(m, 0.15, i * 0.12))
`;
const SECOND = `function second(m, chord) {
  let below = ladder(chord, m - 15, m - 3)
  return below[below.length - 1]
}
`;
const SECOND_USE = `
let tune = [72, 71, 69, 76, 74, 72]
let am = [9, 0, 4], e = [4, 8, 11], dm = [2, 5, 9]
let chords = [am, e, am, am, dm, am]
tune.forEach((m, i) => {
  let under = second(m, chords[i])
  print(m, 'with', under)
  note(m, 0.4, i * 0.45, 0.6)
  note(under, 0.4, i * 0.45, 0.4)
})
`;
const MIRROR = `function mirror(line, axis) {
  return line.map(m => 2 * axis - m)
}
`;
const MIRROR_USE = `
let line = [60, 64, 67, 65, 62]
let other = mirror(line, 60)
print(line, other)
line.forEach((m, i) => note(m, 0.3, i * 0.35, 0.6))
other.forEach((m, i) => note(m, 0.3, i * 0.35, 0.6))
`;
const JUDGE = `function judge(part, can) {
  let said = []
  part.forEach(({ m }, i) => {
    if (m < can.low || m > can.high) said.push(i + ' range')
    let leap = i > 0 ? Math.abs(m - part[i - 1].m) : 0
    if (leap > can.leap) said.push(i + ' leap')
  })
  return said
}
`;
const JUDGE_USE = `
let flute = { low: 60, high: 96, leap: 12 }
let part = [60, 64, 79, 77, 57, 60].map(m => ({ m }))
print(judge(part, flute))
part.forEach(({ m }, i) => note(m, 0.25, i * 0.3))
`;
const BREATH = `function longest(part) {
  let most = 0, start = 0, end = 0
  for (let { at, dur } of part) {
    if (at - end >= 0.3) start = at      // time to breathe
    end = at + dur
    most = Math.max(most, end - start)
  }
  return most
}
`;
const BREATH_USE = `
let part = [
  { at: 0, dur: 2, m: 72 }, { at: 2, dur: 1.5, m: 74 },
  { at: 4, dur: 1, m: 76 }, { at: 5, dur: 2, m: 72 },
]
print('longest breath:', longest(part), 's')
for (let { at, dur, m } of part) note(m, dur, at, 0.5)
`;
const REPAIR = `function repair(line, can) {
  let before = null
  return line.map(m => {
    let choices = []
    for (let k = -5; k <= 5; k++) choices.push(m + 12 * k)
    choices = choices.filter(c => c >= can.low && c <= can.high)
    let near = before === null ? m : before
    choices.sort((a, b) => Math.abs(a - near) - Math.abs(b - near))
    before = choices[0]
    return before
  })
}
`;
const REPAIR_USE = `
let voice = { low: 55, high: 76, leap: 9 }
let line = [60, 79, 53, 88, 64, 41]
let sung = repair(line, voice)
print(line)
print(sung)
sung.forEach((m, i) => note(m, 0.3, i * 0.35))
`;

const voices = {
  id: 'voices', title: 'rules a player can live with', minutes: 32, bench: 'lab',
  blurb: 'a second voice from the chord, a mirror, and a judge for range, leaps and breath',
  steps: [
    {
      say: `<p>A chord is a set of note names, and the names repeat every 12 numbers. <code>m % 12</code> gives the name of note m: 0 is C, 9 is A.</p>`,
      task: 'Write <code>ladder(chord, low, high)</code>: every note from low up to and including high whose name is in the chord.',
      wants: ['ladder'],
      code: gap(LADDER, '    if (chord.includes(m % 12)) out.push(m)', '    // your turn') + LADDER_USE,
      check: lab(r => tries(r, 'ladder', [[[[0, 4, 7], 60, 72], [60, 64, 67, 72]], [[[2, 5, 9], 50, 60], [50, 53, 57]]])),
      hints: ['<code>chord.includes(m % 12)</code>'],
      solution: LADDER + LADDER_USE,
    },
    {
      say: `<p>A second voice under a melody: take a note from the chord of the moment, close to the melody but not on top of it. Three half steps is the smallest distance here,
        a minor third.</p>`,
      task: 'Write <code>second(m, chord)</code>: the highest chord note that is at least 3 below m.',
      wants: ['second'],
      code: LADDER + gap(SECOND, `  let below = ladder(chord, m - 15, m - 3)
  return below[below.length - 1]`, '  return m - 4      // your turn: this ignores the chord') + SECOND_USE,
      check: lab(r => tries(r, 'second', [[[72, [9, 0, 4]], 69], [[71, [4, 8, 11]], 68], [[74, [2, 5, 9]], 69], [[60, [0]], 48]])),
      hints: ['A ladder that ends at <code>m - 3</code>, and an octave long at least, holds the answer.', 'It is the last one: <code>below[below.length - 1]</code>'],
      solution: LADDER + SECOND + SECOND_USE,
    },
    {
      say: `<p>Old and still good: turn a line upside down. What went 4 up now goes 4 down. The <b>axis</b> is the note that stays where it is. If m is 4 above it, the mirrored note is 4 below.</p>`,
      task: 'Write <code>mirror(line, axis)</code>.',
      wants: ['mirror'],
      code: gap(MIRROR, 'line.map(m => 2 * axis - m)', 'line.map(m => m)      // your turn') + MIRROR_USE,
      check: lab(r => tries(r, 'mirror', [[[[60, 64, 67], 60], [60, 56, 53]], [[[70, 62], 66], [62, 70]]])),
      hints: ['How far is m above the axis? <code>m - axis</code>. Go as far down from the axis.', '<code>axis - (m - axis)</code>, or <code>2 * axis - m</code>'],
      solution: MIRROR + MIRROR_USE,
    },
    {
      say: `<p>A program writes notes without asking who can play them. So write down what a player can do, and let a <b>judge</b> read the part first. It should say which note is wrong and
        why, or nobody can repair it.</p>`,
      task: 'Finish <code>judge(part, can)</code>. For note i say <code>\'i range\'</code> if it is outside low and high (both still allowed), and <code>\'i leap\'</code> if it is more than <code>can.leap</code> from the note before.',
      wants: ['judge'],
      code: gap(JUDGE, `    let leap = i > 0 ? Math.abs(m - part[i - 1].m) : 0
    if (leap > can.leap) said.push(i + ' leap')`, '    // your turn: the leap') + JUDGE_USE,
      check: lab(r => {
        const no = need(r, 'judge'); if (no) return no;
        const can = { low: 50, high: 70, leap: 7 };
        for (const [l, want] of [[[50, 57, 70], ['2 leap']], [[60, 49, 56], ['1 range', '1 leap']], [[71, 70], ['0 range']], [[60, 67, 60], []]]) {
          const got = list(r.got.judge(l.map(m => ({ m })), can));
          if (!got || !equal(got.map(String).sort(), want.slice().sort())) return `For ${say(l)} with low 50, high 70, leap 7 I expected ${say(want)} and got ${say(got)}.`;
        }
        return true;
      }),
      hints: ['The first note has no note before it.', '<code>Math.abs(m - part[i - 1].m) &gt; can.leap</code>, down as well as up.'],
      solution: JUDGE + JUDGE_USE,
    },
    {
      say: `<p>Breath. A singer needs a gap of about 0.3 s to take one. This function should give the longest stretch without such a gap. For the part below it says 7 seconds, though there is half a second
        of rest in the middle.</p>`,
      task: '<b>Bug hunt.</b> The gap is measured from the wrong moment. Repair <code>longest</code>.',
      wants: ['longest'],
      code: BREATH.replace('at - end >= 0.3', 'end - at >= 0.3') + BREATH_USE,
      check: lab(r => tries(r, 'longest', [
        [[[{ at: 0, dur: 2 }, { at: 2, dur: 1.5 }, { at: 4, dur: 1 }, { at: 5, dur: 2 }]], 3.5],
        [[[{ at: 1, dur: 1 }, { at: 2.1, dur: 1 }]], 2.1],
        [[[{ at: 0, dur: 1 }, { at: 1.5, dur: 1 }, { at: 3, dur: 3 }]], 3]], 'A rest is the time from the end of one note to the start of the next.')),
      hints: ['What is the sign of <code>end - at</code> when there is a rest?', '<code>at - end &gt;= 0.3</code>'],
      solution: BREATH + BREATH_USE,
    },
    {
      say: `<p>The judge found notes out of range and leaps that are too wide. Moving a note by octaves keeps its name, and among the octaves that are in range you can choose the one nearest to the note before.</p>`,
      task: 'In <code>repair</code>, keep only the choices from <code>can.low</code> to <code>can.high</code>, and sort them so that the one closest to <code>near</code> comes first.',
      wants: ['repair'],
      code: gap(REPAIR, `    choices = choices.filter(c => c >= can.low && c <= can.high)
`, '    // your turn: keep those in range\n').replace('    choices.sort((a, b) => Math.abs(a - near) - Math.abs(b - near))\n', '    // your turn: the closest to near first\n') + REPAIR_USE,
      check: lab(r => tries(r, 'repair', [[[[60, 79, 53, 88, 64, 41], { low: 55, high: 76 }], [60, 55, 65, 64, 64, 65]], [[[72, 61, 84], { low: 60, high: 75 }], [72, 73, 72]]])),
      hints: ['<code>choices.filter(c =&gt; c &gt;= can.low &amp;&amp; c &lt;= can.high)</code>', 'Sort by distance: <code>(a, b) =&gt; Math.abs(a - near) - Math.abs(b - near)</code>'],
      solution: REPAIR + REPAIR_USE,
    },
    {
      say: `<p>Your melody climbs in one long line over three octaves. The singer has less than two.</p>`,
      quiz: { q: 'The repair folds it into range. What is lost, and what else could you do?', options: ['the long climb; you could give the top to another voice', 'nothing: the note names are the same', 'the rhythm; you could slow it down', 'the harmony; you could change the chords'], answer: 0,
        why: 'Every fold turns the climb round. The names and the chords stay and the shape doesn\'t. If the shape is the piece, split the line over two players or compress the intervals.',
        wrong: { 1: 'The names stay, but a listener follows the shape first.', 2: 'The times are untouched.', 3: 'Octaves leave the names of the chord alone.' } },
    },
  ],
  outro: 'Rules for notes, and rules for people. Now a whole score, which can say why each note is there.',
};

// ---------------------------------------------------------------- machine

const MERGE = `function merge(voices) {
  return voices
    .flatMap(v => v.events.map(e => ({ ...e, who: v.name })))
    .sort((a, b) => a.at - b.at)
}
`;
const MERGE_USE = `
let voices = [
  { name: 'low', events: [{ at: 0, m: 45 }, { at: 1, m: 52 }] },
  { name: 'high', events: [{ at: 0.5, m: 72 }, { at: 0.75, m: 76 }] },
]
for (let e of merge(voices)) {
  print(e.at, e.who, e.m)
  note(e.m, 0.2, e.at)
}
`;
const TELL = `function tell(voice) {
  let ms = voice.events.map(e => e.m)
  let wrong = voice.events.filter(e => !voice.rule(e)).length
  return voice.name + ': ' + ms.length + ' notes from '
    + Math.min(...ms) + ' to ' + Math.max(...ms) + ', '
    + wrong + ' break the rule'
}
`;
const TELL_USE = `
let low = {
  name: 'low',
  rule: e => e.i % 4 === 0,          // every fourth step
  events: [0, 4, 8, 13].map(i => ({ i, at: i * 0.2, m: 45 + i })),
}
print(tell(low))
for (let e of low.events) note(e.m, 0.2, e.at)
`;
const MACHINE_START = `
let gap = 0.15
let N = 120                          // steps
let voices = [
  { name: 'low', rule: e => e.i % 8 === 0, events: [] },
]
for (let i = 0; i < N; i++) {
  if (i % 8 === 0) {
    voices[0].events.push({ i, at: i * gap, dur: 0.6, m: 45 })
  }
}
// your turn: two more voices, each with a rule of its own

for (let v of voices) print(tell(v))
for (let e of merge(voices)) note(e.m, e.dur, e.at, 0.3)
`;
const MACHINE = `
let gap = 0.15
let N = 120                          // steps
let on = (n, M, I) => n % M === I
let scale = [0, 3, 5, 7, 10]
let rules = [
  { name: 'low', base: 45, dur: 0.6, rule: e => on(e.i, 8, 0) },
  { name: 'middle', base: 57, dur: 0.2,
    rule: e => on(e.i, 5, 0) || on(e.i, 7, 3) },
  { name: 'high', base: 72, dur: 0.15,
    rule: e => on(e.i, 3, 1) && e.i > 40 },
]
let voices = rules.map(v => {
  let events = []
  for (let i = 0; i < N; i++) {
    if (!v.rule({ i })) continue
    let m = v.base + scale[events.length % 5]
    events.push({ i, at: i * gap, dur: v.dur, m })
  }
  return { ...v, events }
})

for (let v of voices) print(tell(v))
for (let e of merge(voices)) note(e.m, e.dur, e.at, 0.3)
`;

const machine = {
  id: 'machine', title: 'capstone: a score that explains itself', minutes: 40, bench: 'lab',
  blurb: 'three voices, a rule for each, and a text that the score writes about itself',
  steps: [
    {
      say: `<p>Everything from this chapter in one piece: some voices, a rule for each, and a program that proves the rules were kept.</p>
        <p>First, one list out of many. Each voice has a name and its own events. For a score you want them all in order of time, and each should still know who plays it.</p>`,
      task: 'Write <code>merge(voices)</code>: copies of all events, with <code>who</code> set to the voice\'s name, sorted by <code>at</code>. Leave the voices themselves as they are.',
      wants: ['merge'],
      code: gap(MERGE, `  return voices
    .flatMap(v => v.events.map(e => ({ ...e, who: v.name })))
    .sort((a, b) => a.at - b.at)`, '  return voices[0].events      // your turn') + MERGE_USE,
      check: lab(r => {
        const no = need(r, 'merge'); if (no) return no;
        const v = [{ name: 'a', events: [{ at: 0, m: 1 }, { at: 10, m: 2 }] }, { name: 'b', events: [{ at: 9, m: 3 }, { at: 2, m: 4 }] }];
        const got = list(r.got.merge(v));
        const text = got && got.map(e => e.at + ' ' + e.who + ' ' + e.m).join(', ');
        if (text !== '0 a 1, 2 b 4, 9 b 3, 10 a 2') return `I expected 0 a 1, 2 b 4, 9 b 3, 10 a 2 and got ${say(text)}.`;
        return v[1].events[0].at === 9 && !('who' in v[0].events[0]) ? true : 'The list is right, but the voices themselves were changed. Copy each event: <code>{ ...e, who: v.name }</code>.';
      }),
      hints: ['<code>flatMap</code> makes one list out of the lists of all voices.', '<code>{ ...e, who: v.name }</code> is a copy with one thing added.', '<code>.sort((a, b) =&gt; a.at - b.at)</code>'],
      solution: MERGE + MERGE_USE,
    },
    {
      say: `<p>Then a voice that describes itself. The rule is a function: it gets an event and says true or false. So the text can count for itself how many notes break the rule.</p>`,
      task: 'Finish <code>tell(voice)</code>, so that it gives a line such as <code>low: 4 notes from 45 to 58, 1 break the rule</code>.',
      wants: ['tell'],
      code: gap(TELL, 'voice.events.filter(e => !voice.rule(e)).length', '0      // your turn: count them') + TELL_USE,
      check: lab(r => {
        const no = need(r, 'tell'); if (no) return no;
        for (const [ms, bad] of [[[60, 61, 63, 70], 2], [[50, 52], 0]]) {
          const got = String(r.got.tell({ name: 'x', rule: e => e.m % 2 === 0, events: ms.map(m => ({ m })) })), n = (got.match(/\d+/g) || []).map(Number);
          if (!equal(n, [ms.length, Math.min(...ms), Math.max(...ms), bad])) return `Notes ${ms.join(', ')} with the rule "even": the numbers should be ${ms.length}, ${Math.min(...ms)}, ${Math.max(...ms)} and ${bad}. Yours says ${say(got)}.`;
        }
        return true;
      }),
      hints: ['Keep the events for which the rule is false, and take the length.', '<code>voice.events.filter(e =&gt; !voice.rule(e)).length</code>'],
      solution: TELL + TELL_USE,
    },
    {
      say: `<p>You could also type the text by hand: "low: every eighth step, 15 notes".</p>`,
      quiz: { q: 'Why let the program write it?', options: ['if you change the piece, a counted text stays true and a typed one doesn\'t', 'it runs faster', 'a typed text can\'t name the rule', 'the program knows why you chose the rule'], answer: 0,
        why: 'What is counted from the events can\'t disagree with them. The one thing it can\'t say is why you wanted it so. That sentence is yours to write.',
        wrong: { 1: 'It is a little slower, and that doesn\'t matter.', 2: 'It can, and often in better words.', 3: 'It only knows what you told it: true or false.' } },
    },
    {
      say: `<p>Your piece. The example has one voice; I want a score with at least three.</p>
        <ul><li><code>voices</code>: a list of <code>{ name, rule, events }</code>, each event with <code>at</code> (seconds) and <code>m</code></li>
        <li>each voice has 8 notes or more, and all of them keep its rule</li>
        <li>each rule means something: it says no to at least one note of another voice</li>
        <li>12 to 28 seconds, everything in it is played, the same on every run</li>
        <li>no leap of more than 12 half steps inside a voice</li></ul>
        <p>Sieves, drifting loops, bounces, a slipping pulse: take what you like. Rules may look at anything you put in the event.</p>`,
      task: 'Add your voices, listen, and change the rules until you like it.',
      wants: ['voices', 'tell', 'merge'], seconds: 30,
      code: MERGE + TELL + MACHINE_START,
      check: lab(async r => {
        const v = list(r.got.voices);
        if (!v) return 'I look for a list called <code>voices</code>.';
        if (v.length < 3) return `There ${v.length === 1 ? 'is 1 voice' : `are ${v.length} voices`}; I want at least three.`;
        for (const x of v) {
          if (!isFn(x.rule) || !Array.isArray(x.events)) return 'Each voice needs a <code>rule</code> that is a function, and a list of <code>events</code>.';
          if (x.events.length < 8) return `${say(x.name)} has ${x.events.length} notes; at least 8, please.`;
          if (x.events.some(e => !Number.isFinite(e.at) || !Number.isFinite(e.m))) return `An event of ${say(x.name)} has no <code>at</code> or no <code>m</code>.`;
          const bad = x.events.find(e => !x.rule(e));
          if (bad) return `${say(x.name)} breaks its own rule at ${(+bad.at).toFixed(2)} s: ${say(bad)}.`;
          const others = v.filter(o => o !== x).flatMap(o => o.events);
          if (others.every(e => x.rule(e))) return `The rule of ${say(x.name)} says yes to every note of the other voices too, so it doesn't tell us much. Make it stricter.`;
          const t = x.events.slice().sort((a, b) => a.at - b.at), i = t.findIndex((e, k) => k && Math.abs(e.m - t[k - 1].m) > 12);
          if (i > 0) return `${say(x.name)} leaps from ${t[i - 1].m} to ${t[i].m} at ${t[i].at.toFixed(2)} s. 12 is the most.`;
        }
        const all = v.flatMap(x => x.events), end = Math.max(...all.map(e => e.at));
        if (end < 12 || end > 28) return `The last note starts at ${end.toFixed(1)} s; I asked for something between 12 and 28.`;
        const key = (at, m) => at.toFixed(3) + ' ' + Math.round(m * 10), heard = new Set(pitched(r.tones).map(t => key(t.at, 69 + 12 * Math.log2(t.freq / 440))));
        const lost = all.find(e => !heard.has(key(e.at, e.m)));
        if (lost) return `The note ${lost.m} at ${lost.at.toFixed(2)} s is in the score but isn't played.`;
        if (r.rerun) {
          const again = await r.rerun(), t = l => pitched(l.tones).map(x => x.at.toFixed(3) + ':' + x.freq.toFixed(2)).join();
          if (t(again) !== t(r)) return 'I ran it twice and got two different scores. A <code>Math.random</code> somewhere?';
        }
        return true;
      }),
      hints: ['Write the rule first and let it make the notes: go through all steps i and push an event when <code>rule({ i })</code> is true.', 'Two easy rules: <code>e =&gt; e.i % 5 === 0</code> and <code>e =&gt; e.i % 3 === 1 &amp;&amp; e.i &gt; 40</code>.', 'Notes from a short scale stay within an octave: <code>base + scale[events.length % 5]</code>.'],
      solution: MERGE + TELL + MACHINE,
    },
  ],
  outro: 'A score, its rules and the proof in one file. Change one number and all of it follows.',
};

export const scoreLessons = [drift, sieveLesson, bounceLesson, slip, voices, machine];
