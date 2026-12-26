// lisp, the deep chapter: macros, closures and tail calls, a garbage collector, an optimiser, the wire.
// The pure parts are in deep.js, the pictures in bench-deep.js. Solutions and checks: tests/lisp-deep.test.mjs.
import * as K from './minnow.js';
import * as D from './deep.js';
import { fill } from '../../core/fill.js';

const R = String.raw, B = '`';
const pass = r => r.verdict === true ? true : (r.verdict || r.error || 'Press run first.');
const eq = (label, run, want) => ({ label, run, want });
const ok = (label, run, test) => ({ label, run, test });
const err = (label, run, throws) => ({ label, run, throws });
const is = (label, run, why) => ok(label, run, v => v === true || why);
/** a coding step: src has ⟪answer¦stub⟫ marks */
const js = (say, task, src, lab, ...hints) => ({ say, task, ...fill(src), lab, check: pass, hints });
const lispStep = (...a) => ({ ...js(...a), lang: 'lisp' });
const quiz = (say, q, options, answer, why, wrong) => ({ say, quiz: { q, options, answer, why, wrong } });
const L = v => D.lisp(v);
const env = more => Object.assign(Object.create(K.STD), more);
/** run f on a fresh arena with three lists in it: one kept, one kept inside it, one dropped */
function filled(n = 8) {
  const A = D.makeArena(n);
  const kept = D.fromList(A, [1, [2, 3], 4]);
  D.fromList(A, [9]);
  A.roots.push(kept);
  return { A, kept };
}
const heavy = ['add', ...Array.from({ length: 10 }, (_, i) => ['sine', 110 * (i + 1)])];
const DEVICE = { major: 1, words: ['sine', 'saw', 'mul', 'add', 'lp', 'knob', 'range'], maxBytes: 256, stack: 16, hz: 64e6, sr: 48000 };
const made = (tree, major = 1) => { const program = K.compile(tree); return { major, program, bytes: K.assemble(program) }; };

const macros = {
  id: 'macros', title: 'code that writes code', minutes: 22, bench: 'deep', lang: 'lispjs',
  chapter: 'going deeper', chapterNote: 'macros, memory, speed and the wire',
  blurb: 'quote, quasiquote, and macros that run before the sound does',
  steps: [
    lispStep(`<p>A patch is a list, so a program can build one. <code>'(sine f)</code> is <b>quote</b>: give me this list
      exactly as written, the letter f and all. A backtick is <b>quasiquote</b>: the same, except that wherever there is
      a comma, work that part out and drop the value in.</p>
      <pre>(define f 220)
'(sine f)      ; (sine f)
${B}(sine ,f)     ; (sine 220)</pre>`,
    'Repair <code>fifth</code> so that <code>(fifth 220)</code> gives back two sines, at 220 and 330.',
    R`(define fifth
  (lambda (f)
    ⟪${B}(add (sine ,f) (sine ,(* f 1.5)))¦'(add (sine f) (sine (* f 1.5)))⟫))
(fifth 220)
`, { lisp: true, cases: [
      eq('(fifth 220) writes two sines', f => L(f.out.value), '(add (sine 220) (sine 330))'),
      eq('(fifth 100) works too', f => L(f.run('(fifth 100)')), '(add (sine 100) (sine 150))')] },
    'A backtick in front of the outer list, then a comma before each part that has to be worked out.'),
    js(`<p>Now build the backtick itself. <code>quasi(x, env)</code> walks the list. Something that isn't a list stays.
      <code>['unquote', y]</code> (that is <code>,y</code>) is worked out. <code>['unquote-splicing', y]</code> (that is
      <code>,@y</code>) is worked out too, and its items are poured into the list around it. <code>evaluate</code> is
      given to you.</p>`,
    'Finish <code>quasi</code>.',
    R`function quasi(x, env) {
  if (!Array.isArray(x)) return x
⟪  if (x[0] === 'unquote') return evaluate(x[1], env)
  const out = []
  for (const y of x) {
    if (Array.isArray(y) && y[0] === 'unquote-splicing')
      out.push(...evaluate(y[1], env))
    else out.push(quasi(y, env))
  }
  return out¦  // your turn
  return x⟫
}
`, { kit: ['evaluate'], need: ['quasi'], demo: "(sine ,n) with n = 3", cases: [
      eq('a comma is worked out', f => f.quasi(D.read('(sine ,n)'), env({ n: 3 })), ['sine', 3]),
      eq('also deep inside', f => f.quasi(D.read('(a (b ,(* n 2)))'), env({ n: 3 })), ['a', ['b', 6]]),
      eq(',@ pours a list in', f => f.quasi(D.read('(add ,@more 1)'), env({ more: [4, 5] })), ['add', 4, 5, 1])] },
    'The loop looks at each item <code>y</code>: a splice pushes several things, anything else pushes <code>quasi(y, env)</code>.'),
    js(`<p>A <b>macro</b> is a word that receives its arguments <i>unevaluated</i>, as lists, and returns new code.
      <code>expand</code> rewrites every macro use before anything runs, so the finished sound pays nothing for it.
      Here <code>macros</code> is an object of JavaScript functions. A macro may write another macro use, so what it
      returns is expanded again. Quoted data is left alone.</p>`,
    'Finish <code>expand</code>.',
    R`function expand(x, macros) {
  if (!Array.isArray(x) || x[0] === 'quote') return x
⟪  if (Object.hasOwn(macros, x[0]))
    return expand(macros[x[0]](...x.slice(1)), macros)
  return x.map(y => expand(y, macros))¦  return x   // your turn⟫
}
`, { need: ['expand'], demo: '(twice (saw 55))', cases: [
      eq('a macro use is rewritten', f => f.expand(['twice', 'a'], { twice: a => ['add', a, a] }), ['add', 'a', 'a']),
      eq('also when it sits inside', f => f.expand(['lp', ['twice', 'a'], 300], { twice: a => ['add', a, a] }), ['lp', ['add', 'a', 'a'], 300]),
      eq('a macro that writes a macro', f => f.expand(['four', 'a'], { twice: a => ['add', a, a], four: a => ['twice', ['twice', a]] }),
        ['add', ['add', 'a', 'a'], ['add', 'a', 'a']]),
      eq('quoted data stays', f => f.expand(['quote', ['twice', 'a']], { twice: a => ['add', a, a] }), ['quote', ['twice', 'a']])] },
    'Three cases: not a list (done), first word is a macro (call it with the rest, expand the answer), or an ordinary list (expand each item).'),
    lispStep(`<p>In minnow you write macros with <code>defmacro</code>. <code>(iota 4)</code> is the list 1 2 3 4, and
      <code>map</code> makes one thing from each. A macro that writes a whole bank of oscillators costs you one line.</p>`,
    'Make <code>(harmonics 110 5)</code> write <code>n</code> sines at f, 2f, 3f… each <code>k</code> scaled by 1/k.',
    R`(defmacro harmonics (f n)
  ${B}(add ,@(map (lambda (k) ⟪${B}(mul ,(/ 1 k) (sine ,(* f k)))¦${B}(sine ,f)⟫)
                (iota n))))
(harmonics 110 5)
`, { lisp: true, cases: [
      eq('(harmonics 100 2) expands to two scaled sines', f => L(f.expanded('(harmonics 100 2)')), '(add (mul 1 (sine 100)) (mul 0.5 (sine 200)))'),
      is('the fourth is a quarter as loud, at four times f', f => L(f.expanded('(harmonics 110 4)')).includes('(mul 0.25 (sine 440))'), 'expected (mul 0.25 (sine 440)) in there')] },
    'Inside the lambda, build <code>(mul something (sine something))</code> with a backtick and two commas.'),
    quiz(`<p>Macros paste code, and pasted code can run twice. <code>(next)</code> here counts: it returns 1, then 2, then 3.</p>
      <pre>(defmacro square (x) ${B}(* ,x ,x))
(square (next))</pre>`,
    'What does this give, the first time?', ['1', '2', '4'], 1,
    'The argument is pasted twice, so it runs twice: 1 × 2. A word made with lambda would evaluate it once. Use a macro only when you need the code itself (to repeat it, delay it or bind a name), and make hidden names with <code>gensym</code> so they cannot collide with the caller\'s.',
    { 0: 'That is what a word made with lambda would give. A macro gets the code, not the value.', 2: 'That needs the same value twice. Each pasted copy runs again.' }),
  ],
};

const closures = {
  id: 'closures', title: 'closures and tail calls', minutes: 20, bench: 'deep', lang: 'lispjs',
  blurb: 'words that remember, and loops that do not eat the stack',
  steps: [
    lispStep(`<p>A <code>lambda</code> keeps hold of the room it was made in. That pair, code plus room, is a
      <b>closure</b>. <code>set!</code> changes a name that already exists. Together they make a word with a private
      memory, like a step counter in a sequencer.</p>`,
    'Make each call to <code>(make-counter)</code> return a new counter with its own count.',
    R`⟪(define make-counter
  (lambda ()
    (define n 0)
    (lambda () (set! n (+ n 1)))))¦(define n 0)
(define make-counter
  (lambda ()
    (lambda () (set! n (+ n 1)))))⟫
(define a (make-counter))
(define b (make-counter))
`, { lisp: true, cases: [
      eq('a counts up', f => f.run('(a) (a) (a)'), 3),
      eq('b does not see what a counted', f => f.run('(a) (a) (b)'), 1)] },
    'Move <code>(define n 0)</code> inside the outer lambda. Each call makes a new room.'),
    js(`<p>Bug hunt. A call makes a new room for the arguments. That room has to sit inside another one, and the
      evaluator below picks the wrong one: a word sees the names of whoever <i>calls</i> it (<b>dynamic scope</b>).
      A closure must see the names where it was <i>written</i> (<b>lexical scope</b>).
      <code>f</code> is <code>{ params, body, env }</code>.</p>`,
    'Repair one line of <code>apply</code>.',
    R`function apply(f, args, callerEnv) {
  const room = Object.create(⟪f.env¦callerEnv⟫)
  f.params.forEach((p, i) => room[p] = args[i])
  return evaluate(f.body, room)
}
`, { kit: ['evaluate'], need: ['apply'], cases: [
      eq('k comes from where the word was written', f => f.apply({ params: ['x'], body: ['+', 'x', 'k'], env: env({ k: 10 }) }, [1], env({ k: 999 })), 11)] },
    'Which room should <code>k</code> be looked up in? The closure carries it.'),
    quiz(`<p>A call is in <b>tail position</b> when its answer is the answer: nothing is left to do afterwards, so the
      caller's room can be dropped before the call. minnow's evaluator does this with a loop, and then a word that calls
      itself can run a sequence for hours in constant stack.</p>
      <pre>(define sum (lambda (n)
  (if (= n 0) 0 (+ n (sum (- n 1))))))</pre>`,
    'Is the call to <code>sum</code> a tail call?',
    ['yes, it is the last thing written on the line', 'no, the <code>+</code> still has to happen after it', 'yes, because it is inside an <code>if</code>'], 1,
    'The addition waits for the answer, so every level keeps its n. Pass the total along as an argument, <code>(sum (- n 1) (+ total n))</code>, and it becomes a tail call.',
    { 0: 'Position in the text does not matter. What matters is what is still waiting.', 2: 'A branch of if can be a tail position, but here the branch is the +, and sum is inside it.' }),
    js(`<p>C does not promise to remove tail calls, and JavaScript engines differ. A <b>trampoline</b> gets the same
      effect anywhere: instead of calling, a function returns a small function that <i>would</i> make the call, and one
      loop keeps running those until a plain value comes out.</p>`,
    'Write <code>trampoline</code>, and make <code>isEven</code> and <code>isOdd</code> return the next step instead of calling it.',
    R`function trampoline(f, ...args) {
  let r = f(...args)
  ⟪while (typeof r === 'function') r = r()¦// your turn⟫
  return r
}
function isEven(n) {
  if (n === 0) return true
  return ⟪() => isOdd(n - 1)¦isOdd(n - 1)⟫
}
function isOdd(n) {
  if (n === 0) return false
  return ⟪() => isEven(n - 1)¦isEven(n - 1)⟫
}
`, { need: ['trampoline', 'isEven', 'isOdd'], cases: [
      is('isEven(4) hands back a step, it does not recurse', f => typeof f.isEven(4) === 'function', 'it gave a finished answer, so it called straight through'),
      eq('the trampoline finishes it', f => f.trampoline(f.isEven, 100000), true),
      eq('odd numbers', f => f.trampoline(f.isEven, 7), false)] },
    'A step is <code>() =&gt; isOdd(n - 1)</code>. The loop: while r is a function, call it.'),
  ],
};

const memory = {
  id: 'memory', title: 'memory on a chip', minutes: 26, bench: 'deep', lang: 'lispjs',
  blurb: 'a stack known in advance, a fixed arena, and your own garbage collector',
  steps: [
    js(`<p>A chip has a few kilobytes and no one to ask for more. A flat program's stack can be measured before the
      first sample: <code>num</code> pushes one value, and <code>[word, n]</code> takes <code>n</code> and pushes one.</p>`,
    'Return the deepest the stack gets. Throw an error containing <code>underflow</code> if an op takes more than is there.',
    R`function stackNeed(program) {
  let depth = 0, most = 0
  for (const [word, n] of program) {
⟪    if (word !== 'num' && n > depth)
      throw new Error('stack underflow at ' + word)
    depth += word === 'num' ? 1 : 1 - n
    most = Math.max(most, depth)¦    // your turn⟫
  }
  return most
}
`, { need: ['stackNeed'], show: () => [{ title: 'the stack while (add (sine 220) (mul 0.5 (saw 55))) runs', program: K.compile(D.read('(add (sine 220) (mul 0.5 (saw 55)))')),
      heights: D.stackHeights(K.compile(D.read('(add (sine 220) (mul 0.5 (saw 55)))'))) }], cases: [
      eq('(add (sine 220) (mul 0.5 (saw 55)))', f => f.stackNeed(K.compile(D.read('(add (sine 220) (mul 0.5 (saw 55)))'))), 3),
      eq('ten sines added at once', f => f.stackNeed(K.compile(heavy)), 10),
      err('a broken program is refused', f => f.stackNeed([['num', 1], ['add', 2]]), 'underflow')] },
    'For a <code>num</code> the change is +1; otherwise it is <code>1 - n</code>.'),
    js(`<p>Lists need <b>cells</b>. The arena is a fixed block of them, each holding two values: <code>car</code>, the
      first item, and <code>cdr</code>, the rest. A positive value is a number, 0 is the empty list, and -3 means
      "cell 3". Free cells are chained through <code>cdr</code>, starting at <code>A.free</code>.
      <code>cons(A, a, d)</code> takes the first free cell and fills it.</p>`,
    'Write <code>cons</code>. It returns the cell as a negative number.',
    R`function cons(A, a, d) {
  if (A.free === 0) throw new Error('out of cells')
  const i = A.free
⟪  A.free = A.cdr[i]
  A.car[i] = a
  A.cdr[i] = d¦  // your turn⟫
  return -i
}
`, { need: ['cons'], show: f => { const A = D.makeArena(8); let l = 0; for (const x of [3, 2, 1]) l = f.cons(A, x, l); A.roots.push(l); return [{ title: 'the arena after building (1 2 3)', cells: A }]; },
      cases: [
      eq('a list of two comes back', f => { const A = D.makeArena(4); return D.toList(A, f.cons(A, 1, f.cons(A, 2, 0))); }, [1, 2]),
      eq('two cells are no longer free', f => { const A = D.makeArena(4); f.cons(A, 1, f.cons(A, 2, 0)); return D.freeCount(A); }, 2),
      err('a full arena stops', f => { const A = D.makeArena(1); f.cons(A, 1, 0); f.cons(A, 2, 0); }, 'out of cells')] },
    'Read the next free cell from <code>A.cdr[i]</code> <i>before</i> you overwrite it.'),
    js(`<p>Nobody says when a list is finished with. A <b>mark and sweep</b> collector works it out: starting from the
      <b>roots</b> (the values the program can still name), mark every cell you can reach. What stays unmarked is
      garbage. A list can loop back on itself, so a marked cell is not visited again.</p>`,
    'Write <code>mark(A, v)</code>: set <code>A.mark[i] = 1</code> for the cell and everything reachable from it.',
    R`function mark(A, v) {
  if (v >= 0) return           // a number, or the empty list
  const i = -v
⟪  if (A.mark[i]) return
  A.mark[i] = 1
  mark(A, A.car[i])
  mark(A, A.cdr[i])¦  A.mark[i] = 1
  // is that everything it can reach?⟫
}
`, { need: ['mark'], cases: [
      eq('the kept list and the list inside it: 5 cells', f => { const { A, kept } = filled(); f.mark(A, kept); return A.mark.reduce((s, x) => s + x, 0); }, 5),
      eq('a cell that points at itself', f => { const A = D.makeArena(2); const c = D.cons(A, 0, 0); A.cdr[-c] = c; f.mark(A, c); return A.mark[-c]; }, 1)] },
    'Follow both <code>car</code> and <code>cdr</code>, and return early when already marked.'),
    js(`<p>The <b>sweep</b> walks every cell once. A marked cell is kept and its mark cleared for next time. An
      unmarked one goes onto a new free chain.</p>`,
    'Write <code>sweep</code>, then <code>collect</code>: mark from every root, then sweep.',
    R`function sweep(A) {
  A.free = 0
  for (let i = A.n; i >= 1; i--) {
⟪    if (A.mark[i]) A.mark[i] = 0
    else { A.car[i] = 0; A.cdr[i] = A.free; A.free = i }¦    // your turn⟫
  }
}
function collect(A) {
  ⟪for (const r of A.roots) mark(A, r)
  sweep(A)¦// your turn⟫
}
`, { kit: ['mark'], need: ['sweep', 'collect'], show: f => { const { A } = filled(); f.collect(A); return [{ title: 'after collecting', cells: A }]; }, cases: [
      eq('the dropped cell is free again: 3 of 8', f => { const { A } = filled(); f.collect(A); return D.freeCount(A); }, 3),
      eq('the kept list is untouched', f => { const { A, kept } = filled(); f.collect(A); return D.toList(A, kept); }, [1, [2, 3], 4]),
      eq('with no roots, a second collection frees all', f => { const { A } = filled(); f.collect(A); A.roots.length = 0; f.collect(A); return D.freeCount(A); }, 8)] },
    'In <code>sweep</code>: marked means unmark; otherwise point its <code>cdr</code> at <code>A.free</code> and make it the new <code>A.free</code>.'),
    js(`<p>Bug hunt, the classic one. <code>alloc</code> collects when the arena is full. <code>pair</code> makes the
      tail first, then the head. If the second <code>alloc</code> collects, no root points at the tail yet, so it is
      swept and handed out again. This fails only when the arena happens to be full at that moment, which is why it can
      hide for weeks. A stress test that collects on <i>every</i> allocation finds it at once.</p>`,
    'Keep the tail alive while the head is being made, and leave <code>A.roots</code> as you found it.',
    R`function pair(A, x, y) {
  const tail = alloc(A, y, 0)
⟪  A.roots.push(tail)
  const head = alloc(A, x, tail)
  A.roots.pop()¦  const head = alloc(A, x, tail)⟫
  return head
}
`, { kit: ['alloc'], need: ['pair'], cases: [
      eq('with one free cell left, (1 2) survives', f => { const A = D.makeArena(4); for (let i = 0; i < 3; i++) D.cons(A, 9, 0); return D.toList(A, f.pair(A, 1, 2)); }, [1, 2]),
      eq('A.roots is left as it was', f => { const A = D.makeArena(4); f.pair(A, 1, 2); return A.roots.length; }, 0)] },
    'Push the tail onto <code>A.roots</code> before the second alloc and pop it after.'),
  ],
};

const COSTLY = '(mul (knob 2) (sine (range 110 880 (mul 0.5 (knob 1)))))';
const optimiser = {
  id: 'optimise', title: 'less work per sample', minutes: 24, bench: 'deep', lang: 'lispjs',
  blurb: 'folding, sharing, and two speeds: audio and control',
  steps: [
    js(`<p>At 48 kHz every op runs 48000 times a second. The cheapest one is the one worked out once, beforehand.
      <b>Constant folding</b>: if a <code>mul</code>, <code>add</code> or <code>range</code> has only numbers inside,
      replace the list with its value. <code>OPS[word](args)</code> computes it. Oscillators have memory, so they are
      never folded.</p>`,
    'Write <code>fold</code>, working from the inside out.',
    R`function fold(x) {
  if (!Array.isArray(x)) return x
  const [word, ...rest] = x
  const args = rest.map(fold)
  const pure = ['mul', 'add', 'range'].includes(word)
⟪  if (pure && args.every(a => typeof a === 'number'))
    return OPS[word](args)¦  // your turn⟫
  return [word, ...args]
}
`, { kit: ['OPS'], need: ['fold'], cases: [
      eq('numbers inside are worked out', f => f.fold(D.read('(mul (add 1 1) (sine (mul 110 2)))')), ['mul', 2, ['sine', 220]]),
      eq('a sine of a number stays a sine', f => f.fold(['sine', 3]), ['sine', 3])] },
    'Fold only when <code>pure</code> is true and every arg is a number.'),
    js(`<p>If a patch uses <code>(sine 3)</code> twice, compute it once and use the answer twice. <code>share</code>
      turns the tree into a <b>graph</b>: a list of nodes, each different thing only once, pointing at earlier nodes by
      number. Bug hunt: two <code>(noise)</code>s are written the same and are meant to differ, and this one merges
      them into one.</p>`,
    'Keep every <code>noise</code> as its own node while other equal things still merge.',
    R`function share(tree) {
  const nodes = [], seen = new Map()
  function visit(x) {
    let key, node
    if (typeof x === 'number') {
      key = 'num ' + x; node = { op: 'num', value: x, args: [] }
    } else {
      const args = x.slice(1).map(visit)
      key = x[0] + ' ' + args.join(',')
      ⟪if (x[0] === 'noise') key += ' #' + nodes.length¦// something is missing here⟫
      node = { op: x[0], args }
    }
    if (seen.has(key)) return seen.get(key)
    nodes.push(node)
    seen.set(key, nodes.length - 1)
    return nodes.length - 1
  }
  visit(tree)
  return nodes
}
`, { need: ['share'], show: f => [{ title: '(add (mul (sine 3) (noise)) (mul (sine 3) (noise)))', nodes: f.share(D.read('(add (mul (sine 3) (noise)) (mul (sine 3) (noise)))')) }], cases: [
      eq('one sine for two uses', f => f.share(D.read('(add (sine 3) (sine 3))')).filter(n => n.op === 'sine').length, 1),
      eq('two noises stay two', f => f.share(D.read('(add (noise) (noise))')).filter(n => n.op === 'noise').length, 2)] },
    'Give a noise node a key no other node can have, for instance by adding the current node count to it.'),
    js(`<p>A knob moves far more slowly than sound. So run the part that depends only on knobs once per <b>block</b>
      of 32 samples (<b>control rate</b>), and only the rest every sample (<b>audio rate</b>). A node with numbers only
      is <code>const</code>.</p>`,
    'Give each node its rate. An oscillator or filter is always audio. <code>knob</code> is control. A <code>mul</code>, <code>add</code> or <code>range</code> is as fast as its fastest input.',
    R`function rates(nodes) {
  const r = []
  for (const node of nodes) {
    const inside = node.args.map(a => r[a])
    const pure = ['mul', 'add', 'range'].includes(node.op)
⟪    if (node.op === 'num') r.push('const')
    else if (node.op === 'knob') r.push('control')
    else if (!pure || inside.includes('audio')) r.push('audio')
    else r.push(inside.includes('control') ? 'control' : 'const')¦    r.push('audio')   // your turn⟫
  }
  return r
}
`, { need: ['rates'], show: f => { const n = D.share(D.read(COSTLY)); return [{ title: COSTLY, nodes: n, rates: f.rates(n) }]; }, cases: [
      eq('two knobs, a range, a sine, a volume', f => f.rates(D.share(D.read('(mul (knob 2) (sine (range 110 880 (knob 1))))'))),
        ['const', 'control', 'const', 'const', 'const', 'control', 'control', 'audio', 'audio']),
      eq('numbers only', f => f.rates(D.share(['add', 1, 2])), ['const', 'const', 'const'])] },
    'Check <code>num</code>, then <code>knob</code>, then anything that must be audio; what is left follows its inputs.'),
    js(`<p>Now run it. <code>step(nodes, id, vals, state)</code> computes one node. For each block: all control nodes
      once, then for every sample the audio nodes, and write the last node's value to <code>out</code>. The constants
      are already in <code>vals</code>.</p>`,
    'Write <code>runBlock</code>. The check counts how many steps you take per sample.',
    R`function runBlock(nodes, rate, vals, state, out, start, block) {
⟪  for (let id = 0; id < nodes.length; id++)
    if (rate[id] === 'control') step(nodes, id, vals, state)
  for (let s = 0; s < block; s++) {
    for (let id = 0; id < nodes.length; id++)
      if (rate[id] === 'audio') step(nodes, id, vals, state)
    out[start + s] = vals[nodes.length - 1]
  }¦  for (let s = 0; s < block; s++) {
    for (let id = 0; id < nodes.length; id++)
      step(nodes, id, vals, state)     // everything, always
    out[start + s] = vals[nodes.length - 1]
  }⟫
}
`, { kit: ['step'], need: ['runBlock'], cases: [
      ok('the same samples as running everything', f => { const n = D.share(D.read(COSTLY)), a = D.renderBlocks(f.runBlock, n, D.rates(n), 0.05).samples; return K.sameSound(a, D.renderGraph(n, 0.05).samples.subarray(0, a.length), 1e-6); }, v => v),
      ok('control nodes run once a block', f => { const n = D.share(D.read(COSTLY)), r = D.rates(n); return [D.renderBlocks(f.runBlock, n, r, 0.05).work, D.costPerSample(n, r)]; },
        ([got, want]) => Math.abs(got - want) < 1e-9 || `about ${got.toFixed(2)} steps a sample; with two rates it is ${want.toFixed(2)}`)] },
    'Three loops: control nodes once, then for each sample the audio nodes and one write.'),
    quiz(`<p>Control rate has a price. A knob read once every 32 samples moves in steps, 1500 times a second at 48 kHz.</p>`,
    'You turn a volume knob fast and hear a gritty zip. What is the sensible repair?',
    ['run the whole patch at audio rate', 'slide from the old value to the new one across the block', 'read the knob less often'], 1,
    'A short ramp (or a smoothing filter) on the few values that can be heard stepping costs one add per sample. Keep the control rate for the rest.',
    { 0: 'It works, and it throws away the saving. The knob\'s own readings still arrive in steps on real hardware.', 2: 'Fewer readings make bigger steps.' }),
  ],
};

const wire = {
  id: 'ship', title: 'onto the device', minutes: 26, bench: 'deep', lang: 'lispjs',
  blurb: 'capstone: frames, checksums, and refusing a patch that cannot run',
  steps: [
    js(`<p>Bytes on a cable get lost or bent. A <b>CRC</b> is a short number computed from the whole message; the
      receiver computes it again and compares. This one is CRC-16/CCITT-FALSE: start at 0xFFFF, mix each byte into the
      top, then shift eight times, mixing in 0x1021 whenever a 1 falls off.</p>`,
    'Write the eight shifts. Keep the value to 16 bits.',
    R`function crc16(bytes) {
  let crc = 0xFFFF
  for (const b of bytes) {
    crc ^= b << 8
    for (let i = 0; i < 8; i++) {
⟪      const out = crc & 0x8000
      crc = (crc << 1) & 0xFFFF
      if (out) crc ^= 0x1021¦      // your turn⟫
    }
  }
  return crc
}
`, { need: ['crc16'], cases: [
      eq('the standard test: "123456789" gives 0x29B1', f => f.crc16(D.ascii('123456789')), 0x29B1),
      eq('no bytes leaves the start value', f => f.crc16([]), 0xFFFF)] },
    'Look at bit 0x8000 before shifting.'),
    js(`<p>A <b>frame</b> is: a sync byte 0xA5, a type, the length (low byte, high byte), the bytes, the CRC of
      everything after the sync (low, high). The device reads it one byte at a time. Bug hunt: this receiver believes
      whatever it is told. A damaged length makes it wait for 60000 bytes, and a damaged body is accepted.</p>`,
    'Refuse a length over <code>max</code> and a wrong CRC, returning <code>{ error: … }</code>, and be ready for the next frame.',
    R`function receiver(max) {
  let got = []
  return {
    feed(b) {
      if (got.length === 0 && b !== SYNC) return
      got.push(b)
      if (got.length < 4) return
      const len = got[2] + got[3] * 256
⟪      if (len > max) { got = []; return { error: 'too long' } }
¦⟫      if (got.length < len + 6) return
      const frame = got
      got = []
      const sent = frame[len + 4] + frame[len + 5] * 256
⟪      if (sent !== crc16(frame.slice(1, len + 4)))
        return { error: 'checksum' }
¦⟫      return { type: frame[1], payload: frame.slice(4, len + 4) }
    },
  }
}
`, { kit: ['crc16', 'SYNC'], need: ['receiver'], show: () => [{ title: 'one frame', bytes: D.frame(3, [1, 2, 3]), roles: D.frameRoles(D.frame(3, [1, 2, 3])) }], cases: [
      eq('a good frame arrives', f => D.feedAll(f.receiver(64), D.frame(3, [1, 2, 3])), [{ type: 3, payload: [1, 2, 3] }]),
      eq('a flipped bit is caught', f => { const w = D.frame(3, [1, 2, 3]); w[5] ^= 1; return D.feedAll(f.receiver(64), w); }, [{ error: 'checksum' }]),
      eq('a silly length is refused, then the next frame works', f => D.feedAll(f.receiver(64), [D.SYNC, 3, 0x60, 0xEA, ...D.frame(1)]), [{ error: 'too long' }, { type: 1, payload: [] }])] },
    'Two checks: one as soon as the length is known, one when the last byte arrives.'),
    js(`<p>A device should say no <i>before</i> it plays, with a reason. <code>cost(program)</code> estimates cycles
      from a rough price list (the numbers are estimates; on a real chip you count with its cycle counter). At 64 MHz and
      48 kHz there are 1333 cycles a sample, and you keep 30% spare.</p>`,
    'Return <code>"version"</code>, <code>"word"</code>, <code>"size"</code>, <code>"stack"</code>, <code>"budget"</code> or <code>"ok"</code>, checked in that order.',
    R`function admit(device, patch) {
  if (device.major !== patch.major) return 'version'
  for (const [word] of patch.program)
    if (word !== 'num' && !device.words.includes(word))
      return 'word'
⟪  if (patch.bytes.length > device.maxBytes) return 'size'
  if (stackNeed(patch.program) > device.stack) return 'stack'
  const perSample = device.hz / device.sr
  if (cost(patch.program) > perSample * 0.7) return 'budget'¦  // size, stack and budget: your turn⟫
  return 'ok'
}
`, { kit: ['stackNeed', 'cost'], need: ['admit'], cases: [
      eq('a small patch', f => f.admit(DEVICE, made(['sine', 220])), 'ok'),
      eq('made for protocol 2', f => f.admit(DEVICE, made(['sine', 220], 2)), 'version'),
      eq('too many bytes', f => f.admit({ ...DEVICE, maxBytes: 4 }, made(['sine', 220])), 'size'),
      eq('too deep', f => f.admit({ ...DEVICE, stack: 4 }, made(heavy)), 'stack'),
      eq('ten sines are too slow', f => f.admit(DEVICE, made(heavy)), 'budget')] },
    '<code>stackNeed</code> and <code>cost</code> both take <code>patch.program</code>.'),
    js(`<p>The whole road, from a tree to bytes on the wire: fold, simplify (times 1 and plus 0 vanish), compile,
      assemble, ask <code>admit</code>, frame. Every piece is given to you.</p>`,
    'Write <code>ship(tree, device)</code>: return <code>{ ok: true, wire }</code>, or <code>{ ok: false, why }</code>.',
    R`function ship(tree, device) {
⟪  const program = compile(simplify(fold(tree)))
  const bytes = assemble(program)
  const why = admit(device, { major: 1, program, bytes })
  if (why !== 'ok') return { ok: false, why }
  return { ok: true, wire: frame(TYPES.patch, bytes) }¦  // your turn
  return { ok: false, why: 'not written yet' }⟫
}
`, { kit: ['fold', 'simplify', 'compile', 'assemble', 'admit', 'frame', 'TYPES'], need: ['ship'],
      show: f => { const r = f.ship(D.read('(mul 1 (sine (mul 2 110)))'), DEVICE); return r && r.wire ? [{ title: 'what goes down the cable', bytes: r.wire, roles: D.frameRoles(r.wire) }] : []; }, cases: [
      eq('the optimised bytes arrive whole', f => D.feedAll(D.receiver(), f.ship(D.read('(mul 1 (sine (mul 2 110)))'), DEVICE).wire)[0].payload, K.bytesOf('(sine 220)')),
      eq('a heavy patch is refused', f => f.ship(heavy, DEVICE), { ok: false, why: 'budget' }),
      eq('a word the device lacks', f => f.ship(['noise'], DEVICE), { ok: false, why: 'word' })] },
    'Five lines: program, bytes, why, a refusal, a frame.'),
    quiz(`<p>Your protocol works on the bench. A CRC catches accidents, and a version number stops an old device from
      guessing at new bytes. A real instrument also keeps playing the old patch until the new one is whole and admitted,
      and never allocates or collects inside the audio interrupt.</p>`,
    'What does the CRC not protect against?',
    ['one flipped bit', 'a short burst of noise on the cable', 'someone who sends a harmful patch on purpose, with a correct CRC'], 2,
    'Anyone can compute a CRC. The device still has to check every opcode, length and stack depth, as though the sender were careless or hostile.',
    { 0: 'A CRC catches every single flipped bit.', 1: 'This CRC catches every burst up to 16 bits long.' }),
  ],
};

export const DEEP_LESSONS = [macros, closures, memory, optimiser, wire];

export const DEEP_PUZZLES = [
  { id: 'lisp-round', title: 'round and round', bench: 'deep', lang: 'lispjs',
    say: '<p>This collector hangs on some programs and works on all the others.</p>',
    task: 'Find which lists make <code>mark</code> run forever, and repair it.',
    ...fill(R`function mark(A, v) {
  while (v < 0) {
    const i = -v
    ⟪if (A.mark[i]) return
    ¦⟫A.mark[i] = 1
    mark(A, A.car[i])
    v = A.cdr[i]
  }
}
`), lab: { need: ['mark'], cases: [eq('a list whose tail is itself', f => { const A = D.makeArena(3); const b = D.cons(A, 2, 0), a = D.cons(A, 1, b); A.cdr[-b] = a; f.mark(A, a); return A.mark[1] + A.mark[2]; }, 2)] },
    check: pass, hints: ['A cell already marked has already been followed.'] },
];
