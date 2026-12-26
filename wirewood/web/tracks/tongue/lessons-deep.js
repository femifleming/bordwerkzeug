// tongue, the deep chapter: precedence, scopes, bytecode, errors, testing. The finished pieces are in
// deep.js, the pictures in views.js. Solutions and checks: tests/tongue-deep.test.mjs.
import * as D from './deep.js';
import { fill } from '../../core/fill.js';

const R = String.raw;
const pass = r => r.verdict === true ? true : (r.verdict || r.error || 'Press run first.');
const eq = (label, run, want) => ({ label, run, want });
const ok = (label, run, test) => ({ label, run, test });
const err = (label, run, throws) => ({ label, run, throws });
const js = (say, task, src, lab, ...hints) => ({ say, task, ...fill(src), lab: { deep: true, ...lab }, check: pass, hints });
const quiz = (say, q, options, answer, why, wrong, lab) => ({ say, ...(lab ? { lab: { deep: true, ...lab } } : {}), quiz: { q, options, answer, why, wrong } });
const tree = (title, src) => ({ title, kind: 'tree', from: () => D.parseProgram(src) });
const shape = (f, src) => D.sexp(f.parse(src));
const run = (f, src) => D.perform(src, f.evaluate);
const O = D.OP;
/** the message of the plink error a thunk throws, or what else happened */
const said = f => { try { f(); return 'no error at all'; } catch (e) { return e.plink ? e.message : 'a JavaScript crash: ' + e.message; } };

const PARSE = body => R`function parse(text) {
  const tokens = lex(text)
  let i = 0
  const peek = () => tokens[i]
  const next = () => tokens[i++]
  const num = () => ({ type: 'num', value: Number(next().text) })
` + body + R`
  return expr(0)
}
`;

const precedence = {
  id: 'precedence', title: 'who binds tighter', minutes: 22, bench: 'lab', lang: 'tongue',
  chapter: 'a real language', chapterNote: 'grammar, scopes, bytecode, errors, tests',
  blurb: 'a Pratt parser turns flat text into the right tree',
  steps: [
    quiz(`<p>From here you build <b>plink</b>, a small made-up language with <code>let</code>, <code>fn</code>,
      <code>if</code> and <code>while</code>. A list of tokens is flat. A program is a <b>tree</b>: the thing that must be
      worked out first sits lowest. Look at the two trees.</p>`,
    'Which operator sits at the top of the tree for <code>1 + 2 * 3</code>?', ['<code>*</code>', '<code>+</code>', 'the <code>1</code>'], 1,
    'The <code>+</code> needs the product first, so <code>*</code> hangs under it. Top of the tree means done last.',
    { 0: 'The top is done last. What has to be finished before the other can start?' },
    { show: [tree('1 + 2 * 3', '1 + 2 * 3'), tree('(1 + 2) * 3', '(1 + 2) * 3')] }),
    js(`<p>Give each operator a number, its <b>binding power</b>: <code>POWER['+']</code> is 10, <code>POWER['*']</code>
      is 20. <code>expr(min)</code> reads one number, then keeps taking operators that are <i>stronger</i> than
      <code>min</code>. The right side is read by calling <code>expr</code> with that operator's power. This is a
      <b>Pratt parser</b>. A node is <code>{ type: 'bin', op, left, right }</code>.</p>`,
    'Write the loop inside <code>expr</code>.',
    PARSE(R`  function expr(min) {
    let left = num()
⟪    while (POWER[peek().text] > min) {
      const op = next().text
      const right = expr(POWER[op])
      left = { type: 'bin', op, left, right }
    }¦    // your turn⟫
    return left
  }`), { kit: ['lex', 'POWER'], need: ['parse'], show: [{ title: 'your tree for 1 + 2 * 3 - 4', kind: 'tree', from: f => f.parse('1 + 2 * 3 - 4') }], cases: [
      eq('1 + 2 * 3', f => shape(f, '1 + 2 * 3'), '(+ 1 (* 2 3))'),
      eq('2 * 3 + 1', f => shape(f, '2 * 3 + 1'), '(+ (* 2 3) 1)'),
      eq('1 - 2 - 3 groups from the left', f => shape(f, '1 - 2 - 3'), '(- (- 1 2) 3)')] },
    '<code>while (POWER[peek().text] &gt; min)</code>: take the operator, read the right side, wrap <code>left</code> in a new node.'),
    js(`<p>Some things <i>start</i> an expression. A bracket starts a whole new one, with <code>min</code> back at 0. A
      minus in front (<b>unary</b> minus) takes one operand and binds tighter than <code>*</code>, so give it 30.
      The node is <code>{ type: 'neg', arg }</code>.</p>`,
    'Write <code>atom</code>: a number, a bracketed expression, or a minus.',
    PARSE(R`  function atom() {
⟪    if (peek().text === '(') {
      next()
      const inner = expr(0)
      next()                 // the )
      return inner
    }
    if (peek().text === '-') {
      next()
      return { type: 'neg', arg: expr(30) }
    }¦    // brackets and minus: your turn⟫
    return num()
  }
  function expr(min) {
    let left = atom()
    while (POWER[peek().text] > min) {
      const op = next().text
      left = { type: 'bin', op, left, right: expr(POWER[op]) }
    }
    return left
  }`), { kit: ['lex', 'POWER'], need: ['parse'], cases: [
      eq('(1 + 2) * 3', f => shape(f, '(1 + 2) * 3'), '(* (+ 1 2) 3)'),
      eq('-2 * 3', f => shape(f, '-2 * 3'), '(* (neg 2) 3)'),
      eq('2 - -(1 + 1)', f => shape(f, '2 - -(1 + 1)'), '(- 2 (neg (+ 1 1)))')] },
    'Both cases consume their first token, then call <code>expr</code>.'),
    js(`<p>Bug hunt. This parser gets <code>1 + 2 * 3</code> right and subtraction wrong: <code>8 - 4 - 2</code> comes out as 6.
      Small parsers often fail this way, because the obvious test passes.</p>`,
    'One character is wrong. Repair it.',
    PARSE(R`  function expr(min) {
    let left = num()
    while (POWER[peek().text] ⟪>¦>=⟫ min) {
      const op = next().text
      left = { type: 'bin', op, left, right: expr(POWER[op]) }
    }
    return left
  }`), { kit: ['lex', 'POWER'], need: ['parse'], cases: [
      eq('8 - 4 - 2 is (8 - 4) - 2', f => shape(f, '8 - 4 - 2'), '(- (- 8 4) 2)'),
      eq('still right: 1 + 2 * 3', f => shape(f, '1 + 2 * 3'), '(+ 1 (* 2 3))')] },
    'Should an operator of <i>equal</i> strength be taken by the inner call, or left for the outer loop?'),
    quiz(`<p>Write the rules down before the parser grows. This notation is <b>EBNF</b>: <code>{ x }</code> means zero or
      more, <code>[ x ]</code> means optional, <code>|</code> means or.</p>`,
    'According to this grammar, what may follow <code>let</code> NAME?', ['only a number', '<code>=</code> and then any expression', 'a block'], 1,
    'The rule reads "let" NAME "=" expr. One function for each rule, plus the Pratt loop for expressions, is how this whole language is parsed.',
    { 0: 'Look at what expr can be.' },
    { show: [{ title: 'plink, written down', kind: 'text', from: () => D.GRAMMAR }] }),
  ],
};

const WALK = (cases) => R`const MATH = { '+': (a, b) => a + b, '-': (a, b) => a - b,
  '*': (a, b) => a * b, '<': (a, b) => a < b ? 1 : 0 }

function evaluate(node, env) {
  switch (node.type) {
    case 'num': return node.value
    case 'name': return homeOf(env, node.name).vars[node.name]
    case 'bin': return MATH[node.op](
      evaluate(node.left, env), evaluate(node.right, env))
` + cases + R`
  }
}
`;
const LET = R`    case 'let':
      return env.vars[node.name] = evaluate(node.value, env)
`;
const CALL = R`    case 'call': {
      const f = evaluate(node.callee, env)
      const args = node.args.map(a => evaluate(a, env))
      if (typeof f === 'function') return f(...args)
`;
const BLOCKS = R`    case 'block': {
      const inner = scope(env)
      let v = 0
      for (const s of node.body) v = evaluate(s, inner)
      return v
    }
    case 'set': return homeOf(env, node.name).vars[node.name]
      = evaluate(node.value, env)
`;

const scopes = {
  id: 'scopes', title: 'names, scopes and functions', minutes: 22, bench: 'lab', lang: 'tongue',
  blurb: 'walk the tree; give every name a home',
  steps: [
    js(`<p>A <b>scope</b> is a set of names plus the scope around it: <code>{ vars, parent }</code>.
      <code>scope(env)</code> makes a new one inside <code>env</code>, and <code>homeOf(env, name)</code> walks outwards to
      find where a name lives. A <code>{ block }</code> gets its own scope, so its names vanish when it ends.</p>`,
    'Write the <code>let</code> and <code>block</code> cases.',
    WALK(R`⟪` + LET + R`    case 'block': {
      const inner = scope(env)
      let v = 0
      for (const s of node.body) v = evaluate(s, inner)
      return v
    }¦    // let and block: your turn⟫
    case 'call': return evaluate(node.callee, env)(
      ...node.args.map(a => evaluate(a, env)))`),
    { kit: ['scope', 'homeOf'], need: ['evaluate'], cases: [
      eq('a name holds a value', f => run(f, 'let root = 60  play(root + 4)'), [64]),
      eq('an inner name hides the outer one, then is gone', f => run(f, 'let x = 60 { let x = 72 play(x) } play(x)'), [72, 60])] },
    '<code>let</code> writes into <code>env.vars</code>. A block runs each statement in <code>scope(env)</code>.'),
    js(`<p><code>if</code> and <code>while</code> are the first nodes where the walker <i>chooses</i> which children to
      visit. In plink 0 is false and anything else is true. An <code>if</code> has <code>test</code>, <code>yes</code> and
      maybe <code>no</code>; a <code>while</code> has <code>test</code> and <code>body</code>.</p>`,
    'Write <code>if</code> and <code>while</code>.',
    WALK(LET + BLOCKS + R`⟪    case 'if':
      if (evaluate(node.test, env) !== 0)
        return evaluate(node.yes, env)
      return node.no ? evaluate(node.no, env) : 0
    case 'while':
      while (evaluate(node.test, env) !== 0)
        evaluate(node.body, env)
      return 0¦    // if and while: your turn⟫
    case 'call': return evaluate(node.callee, env)(
      ...node.args.map(a => evaluate(a, env)))`),
    { kit: ['scope', 'homeOf'], need: ['evaluate'], cases: [
      eq('a loop plays a run', f => run(f, 'let i = 0 while i < 4 { play(60 + i) i = i + 1 }'), [60, 61, 62, 63]),
      eq('only one branch runs', f => run(f, 'if 0 { play(1) } else { play(2) }'), [2]),
      eq('an if without else', f => run(f, 'if 0 { play(1) } play(3)'), [3])] },
    'Never evaluate both branches.'),
    js(`<p>A function value keeps the scope where it was written: <code>{ params, body, env }</code>. That is a
      <b>closure</b>. Bug hunt: this walker lets a function see the names of whoever happens to call it.</p>`,
    'Repair the call so that names are looked up where the function was written.',
    WALK(LET + BLOCKS + R`    case 'fn':
      env.vars[node.name] = { params: node.params, body: node.body, env }
      return 0
` + CALL + R`      const inner = scope(⟪f.env¦env⟫)
      f.params.forEach((p, i) => inner.vars[p] = args[i])
      return evaluate(f.body, inner)
    }`), { kit: ['scope', 'homeOf'], need: ['evaluate'], cases: [
      eq('up(60) with its own step', f => run(f, 'let k = 1 fn up(n) { n + k } fn g() { let k = 100 up(60) } play(g())'), [61]),
      eq('functions still work', f => run(f, 'fn oct(n) { n + 12 } play(oct(60))'), [72])] },
    'The closure carries the right scope with it.'),
    quiz(`<p>Looking a name up by walking outwards is simple, and it happens again every time the line runs.</p>`,
    'A loop reads a global from inside three nested blocks, a million times. What would a faster language do?',
    ['search from the inside out each time, but with shorter names', 'work out once, before running, which slot each name means', 'copy every global into each block'], 1,
    'With lexical scope the home of a name can be read off the text, so a compiler turns names into slot numbers. That is the next lesson.',
    { 0: 'The cost is walking the chain, not reading the letters.', 2: 'Copies go stale when the global changes.' }),
  ],
};

const MACHINE = body => R`function vm(code) {
  const stack = [], slots = [], notes = []
  let ip = 0
  while (ip < code.length) {
    const op = code[ip++]
    if (op === OP.push) stack.push(code[ip++])
    else if (op === OP.load) stack.push(slots[code[ip++]])
    else if (op === OP.store) slots[code[ip++]] = stack.pop()
    else if (op === OP.pop) stack.pop()
    else if (op === OP.play) notes.push(stack[stack.length - 1])
` + body + R`
  }
  return { notes, stack }
}
`;
const BYTES = 'let i = 0 while i < 3 { play(60 + i * 2) i = i + 1 }';

const bytecode = {
  id: 'bytecode', title: 'compile it', minutes: 24, bench: 'lab', lang: 'tongue',
  blurb: 'a tree becomes a flat list of numbers, and a small machine runs it',
  steps: [
    js(`<p>A walker chases pointers and looks at <code>node.type</code> for every node, every time. A <b>compiler</b> walks
      the tree once and writes a flat list of instructions, <b>bytecode</b>. A <b>virtual machine</b> runs the list with a
      stack. <code>OP.push</code> is followed by its number; <code>OP.add</code> takes two values and leaves one.</p>`,
    'Give the machine <code>add</code>, <code>sub</code> and <code>mul</code>. Mind which value comes off first.',
    MACHINE(R`⟪    else {
      const b = stack.pop(), a = stack.pop()
      if (op === OP.add) stack.push(a + b)
      if (op === OP.sub) stack.push(a - b)
      if (op === OP.mul) stack.push(a * b)
    }¦    // add, sub, mul: your turn⟫`), { kit: ['OP'], need: ['vm'], cases: [
      eq('push 10, push 3, sub, play', f => f.vm([O.push, 10, O.push, 3, O.sub, O.play]).notes, [7]),
      eq('2 * 3 + 1', f => f.vm([O.push, 2, O.push, 3, O.mul, O.push, 1, O.add, O.play]).notes, [7])] },
    'The first pop is the right-hand side.'),
    js(`<p>Compiling an expression is a walk that visits both children <i>before</i> the parent, so their values are
      already on the stack. <code>BINOP['+']</code> is the instruction for <code>+</code>.</p>`,
    'Write <code>compile(node)</code> for <code>num</code> and <code>bin</code>. It returns a list.',
    R`function compile(node) {
⟪  if (node.type === 'num') return [OP.push, node.value]
  return [...compile(node.left), ...compile(node.right),
    BINOP[node.op]]¦  return []   // your turn⟫
}
`, { kit: ['OP', 'BINOP'], need: ['compile'], show: [{ title: 'the stack while (2 + 3) * 4 runs', kind: 'steps', from: f => D.vmTrace(f.compile(D.parse('(2 + 3) * 4'))) }], cases: [
      eq('2 + 3', f => f.compile(D.parse('2 + 3')), [O.push, 2, O.push, 3, O.add]),
      eq('(8 - 2) * (1 + 1) runs to 12', f => D.vm([...f.compile(D.parse('(8 - 2) * (1 + 1)')), O.play]).notes, [12])] },
    'Left code, then right code, then the instruction.'),
    js(`<p>A loop is two <b>jumps</b>. <code>jumpz to</code> pops a value and jumps if it is 0; <code>jump to</code>
      always jumps. Addresses count from the start of the whole program, so a loop needs to know where it will sit
      (<code>start</code>):</p><pre>start: test
       jumpz end
       body
       jump start
end:</pre>`,
    'Return the code for a while loop.',
    R`function loop(test, body, start) {
⟪  const end = start + test.length + 2 + body.length + 2
  return [...test, OP.jumpz, end, ...body, OP.jump, start]¦  return [...test, ...body]   // runs once, always⟫
}
`, { kit: ['OP'], need: ['loop'], show: [{ title: 'the listing of ' + BYTES, kind: 'text', from: () => D.listing(D.compile(D.parseProgram(BYTES))) }], cases: [
      eq('plays 60, 61, 62 after two instructions of setup', f => {
        const setup = [O.push, 0, O.store, 0];
        const test = [O.load, 0, O.push, 3, O.less];
        const body = [O.push, 60, O.load, 0, O.add, O.play, O.pop, O.load, 0, O.push, 1, O.add, O.store, 0];
        return D.vm([...setup, ...f.loop(test, body, setup.length)], 500).notes; }, [60, 61, 62]),
      eq('a false test skips the body', f => D.vm([...f.loop([O.push, 0], [O.rest], 0)], 50).notes, [])] },
    'Each jump takes two numbers: the instruction and the address.'),
    js(`<p>The compiler can also do sums in advance. <code>fold</code> replaces a <code>bin</code> node whose two sides are
      numbers with one number. Fold the children first, so it works all the way up. <code>x / 0</code> must be left
      alone: the error belongs to run time.</p>`,
    'Write <code>fold</code>.',
    R`const MATH = { '+': (a, b) => a + b, '-': (a, b) => a - b,
  '*': (a, b) => a * b, '/': (a, b) => a / b }

function fold(node) {
  if (node.type !== 'bin') return node
⟪  const left = fold(node.left), right = fold(node.right)
  const known = left.type === 'num' && right.type === 'num'
  if (known && !(node.op === '/' && right.value === 0))
    return { type: 'num', value: MATH[node.op](left.value, right.value) }
  return { ...node, left, right }¦  return node   // your turn⟫
}
`, { need: ['fold'], cases: [
      eq('2 * 3 + 4 is one number', f => D.sexp(f.fold(D.parse('2 * 3 + 4'))), '10'),
      eq('x + 2 * 3 keeps x', f => D.sexp(f.fold(D.parse('x + 2 * 3'))), '(+ x 6)'),
      eq('1 / 0 stays', f => D.sexp(f.fold(D.parse('1 / 0'))), '(/ 1 0)')] },
    'Recurse first, then check whether both results are numbers.'),
    quiz(`<p>Bytecode costs a second program to keep in step with the first.</p>`,
    'When is a plain tree walker the better choice?',
    ['a patch of twenty lines run once when you press enter', 'a filter computed for every audio sample', 'a game loop running for hours'], 0,
    'If the program runs briefly, speed does not repay the extra compiler, and the walker gives clearer errors. Measure before you compile. A good check for a compiler is that it plays the same notes as the walker.',
    { 1: 'That runs tens of thousands of times a second, where per-node overhead adds up.', 2: 'Long-running hot loops are where bytecode pays.' }),
  ],
};

const SRC = 'let a = 60\nplay(a + )\nplay(a)';
const errors = {
  id: 'errors', title: 'errors that help', minutes: 18, bench: 'lab', lang: 'tongue',
  blurb: 'say what and where, then keep reading',
  steps: [
    js(`<p>A good error says <b>where</b> and <b>what</b>, and shows the line with a <code>^</code> under the spot. Your
      lexer already stamps every token with a line and a column, both counting from 1.</p>`,
    'Return three lines: <code>line L, column C: message</code>, then the source line, then the <code>^</code>, the last two indented by two spaces.',
    R`function point(text, line, col, message) {
⟪  const src = text.split('\n')[line - 1]
  const caret = ' '.repeat(col - 1) + '^'
  return 'line ' + line + ', column ' + col + ': ' + message +
    '\n  ' + src + '\n  ' + caret¦  return message   // your turn⟫
}
`, { need: ['point'], show: [{ title: 'what it prints', kind: 'text', from: f => f.point(SRC, 2, 10, "I expected a number or a name here, but found ')'") }], cases: [
      eq('line 2, column 10', f => f.point(SRC, 2, 10, 'oh'), D.point(SRC, 2, 10, 'oh'))] },
    '<code>text.split(\'\\n\')[line - 1]</code> is the line, and <code>\' \'.repeat(col - 1)</code> moves the caret.'),
    js(`<p>When the parser needs a particular token and finds another, name both. <code>fail(message, token)</code> throws
      plink's own error and remembers the token's position. At the end of the file say <code>the end</code>.</p>`,
    'Write <code>expect(token, want)</code>: return the token if its text is <code>want</code>, otherwise fail with a message containing what you wanted and what you found.',
    R`function expect(token, want) {
⟪  if (token.text !== want)
    fail('I expected ' + want + ', but found ' + token.text, token)¦  // your turn⟫
  return token
}
`, { kit: ['fail'], need: ['expect'], cases: [
      eq('the right token passes through', f => f.expect({ text: ')', line: 1, col: 1 }, ')').text, ')'),
      ok('the message names both', f => said(() => f.expect({ kind: 'op', text: '}', line: 1, col: 9 }, ')')), m => (m.includes(')') && m.includes('}') && !m.startsWith('a JavaScript') && m !== 'no error at all') || 'it said: ' + m),
      ok('it keeps the position', f => { try { f.expect({ text: 'x', line: 3, col: 5 }, ')'); } catch (e) { return e.spot; } return null; }, s => (!!s && s.line === 3 && s.col === 5) || 'pass the token to fail')] },
    '<code>fail</code> takes the message and the token.'),
    js(`<p>Stopping at the first mistake makes people fix one thing per run. <b>Panic mode</b> writes the error down,
      throws away the rest of that line, and carries on. <code>p = parser(lex(text))</code> has
      <code>p.statement()</code>, <code>p.peek()</code> and <code>p.next()</code>.</p>`,
    'In the <code>catch</code>, keep the error and skip past its line (<code>e.spot.line</code>).',
    R`function recover(text) {
  const p = parser(lex(text))
  const trees = [], errors = []
  while (p.peek().kind !== 'end') {
    try { trees.push(p.statement()) }
    catch (e) {
      if (!e.plink) throw e
⟪      errors.push(e)
      while (p.peek().kind !== 'end' && p.peek().line <= e.spot.line)
        p.next()¦      // your turn
      throw e⟫
    }
  }
  return { trees, errors }
}
`, { kit: ['lex', 'parser'], need: ['recover'], cases: [
      eq('two mistakes, on lines 1 and 3', f => f.recover('let = 1\nplay(2)\nplay( *').errors.map(e => e.spot.line), [1, 3]),
      eq('the good line between is still read', f => f.recover('let = 1\nplay(2)\nplay( *').trees.length, 1)] },
    'Push <code>e</code>, then call <code>p.next()</code> while the next token is on that line or earlier.'),
    quiz(`<p>Skipping to the next line is a guess about where things make sense again.</p>`,
    'After one missing <code>}</code>, a compiler prints forty errors. What happened?',
    ['the file has forty separate mistakes', 'recovery resumed in the wrong place and read good code as bad', 'the lexer lost count of lines'], 1,
    'Errors after the first may be echoes. That is why many tools cap the list, and why people fix the top one first.',
    { 0: 'Possible, but think about what one missing bracket does to everything after it.' }),
  ],
};

const CASES = [{ program: 'play(60)', expect: 'notes: 60' }, { program: 'play(60 + 2)', expect: 'notes: 64' }];
const testing = {
  id: 'testing', title: 'proving it holds', minutes: 24, bench: 'lab', lang: 'tongue',
  blurb: 'capstone: golden tests, fuzzing, no crashes',
  steps: [
    js(`<p>A <b>golden test</b> is a program and the output it gave when you last looked and agreed. After a change, run
      them all: what differs is either a bug or a decision. <code>report(program)</code> gives a program's output as
      text.</p>`,
    'Return the changed cases as <code>{ program, expect, got }</code>.',
    R`function golden(cases, run) {
  const changed = []
  for (const c of cases) {
⟪    const got = run(c.program)
    if (got !== c.expect)
      changed.push({ program: c.program, expect: c.expect, got })¦    // your turn⟫
  }
  return changed
}
`, { need: ['golden'], cases: [eq('one of these two has changed', f => f.golden(CASES, D.report), [{ program: 'play(60 + 2)', expect: 'notes: 64', got: 'notes: 62' }])] },
    'Run it, compare, collect.'),
    js(`<p>A <b>fuzzer</b> makes programs nobody would write. <code>randomExpr(random, depth)</code> runs the grammar
      backwards, and <code>rng(seed)</code> gives the same "random" numbers for the same seed, so a failure can be
      replayed. Errors with <code>e.plink</code> are fine. Anything else is a crash in <i>your</i> code.</p>`,
    'Run <code>count</code> programs and return the crashing ones. Put <code>FUZZ_TOP</code> before each: it defines <code>x</code> and <code>up</code>.',
    R`function fuzz(seed, count, interpret) {
  const random = rng(seed)
  const crashes = []
  for (let n = 0; n < count; n++) {
⟪    const program = FUZZ_TOP + randomExpr(random, 3)
    try { interpret(program) }
    catch (e) { if (!e.plink) crashes.push(program) }¦    // your turn⟫
  }
  return crashes
}
`, { kit: ['rng', 'randomExpr', 'FUZZ_TOP'], need: ['fuzz'], cases: [
      eq('plink errors are not crashes', f => f.fuzz(1, 30, () => D.fail('no')).length, 0),
      eq('other errors are', f => f.fuzz(1, 30, () => { throw new TypeError('boom'); }).length, 30),
      ok('the same seed gives the same programs', f => { const all = () => { const got = []; f.fuzz(7, 5, p => got.push(p)); return got; }; const a = all(); return [a.length, a.join() === all().join(), new Set(a).size > 1]; },
        ([n, same, varied]) => (n === 5 && same && varied) || 'expected 5 different programs, repeatable')] },
    '<code>try { interpret(program) } catch (e) { … }</code>'),
    js(`<p>Bug hunt, found by fuzzing. <code>call</code> runs one plink function. This one trusts its input:
      <code>x(2)</code> crashes inside JavaScript, and a function that calls itself overflows the real stack.
      <code>evaluate(node, scope)</code> is handed to you.</p>`,
    'Refuse anything that is not a function, and stop after 200 calls deep. Both with <code>fail</code>.',
    R`let depth = 0
function call(f, args, evaluate) {
⟪  if (!f || !f.params) fail('that is not a function')
  if (depth >= 200) fail('a function calls itself without end')¦  // your turn⟫
  const inner = scope(f.env)
  f.params.forEach((p, i) => inner.vars[p] = args[i] ?? 0)
⟪  depth++
  try { return evaluate(f.body, inner) }
  finally { depth-- }¦  return evaluate(f.body, inner)⟫
}
`, { kit: ['fail', 'scope'], need: ['call'], cases: [
      ok('x(2) is a plink error', f => said(() => D.perform('let x = 5 x(2)', { call: f.call })), m => !/^(a JavaScript|no error)/.test(m) || m),
      ok('endless recursion is a plink error', f => said(() => D.perform('fn f() { f() } f()', { call: f.call })), m => !/^(a JavaScript|no error)/.test(m) || m),
      eq('after that, calls still work', f => { said(() => D.perform('fn f() { f() } f()', { call: f.call })); return D.perform('fn up(n) { n + 12 } play(up(60))', { call: f.call }); }, [72]),
      eq('300 fuzzed programs, no crash', f => D.fuzz(3, 300, p => D.perform(p, { call: f.call })).length, 0)] },
    'Count depth up before and down after, with <code>finally</code> so an error cannot leave it high.'),
    js(`<p>The capstone: the one function a person actually meets. It must never throw for a bad program. First every
      parse error from <code>parseAll</code>, pointed at; otherwise run it; a run-time error is pointed at too if it has
      a <code>spot</code>. A JavaScript error is your bug, so let it through.</p>`,
    'Write <code>report</code>. Good output is <code>notes: 60 62</code>, and errors use <code>point</code>, joined by newlines.',
    R`function report(text) {
⟪  const tell = e => e.spot
    ? point(text, e.spot.line, e.spot.col, e.message) : e.message
  const { errors } = parseAll(text)
  if (errors.length) return errors.map(tell).join('\n')
  try { return 'notes: ' + perform(text).join(' ') }
  catch (e) {
    if (!e.plink) throw e
    return tell(e)
  }¦  return 'notes: ' + perform(text).join(' ')⟫
}
`, { kit: ['parseAll', 'perform', 'point'], need: ['report'], show: [{ title: 'a program with two mistakes', kind: 'text', from: f => f.report('let = 1\nplay(2 +)') }], cases: [
      eq('a good program', f => f.report('play(60) play(62)'), 'notes: 60 62'),
      eq('two parse errors, both shown', f => f.report('let = 1\nplay( *'), D.report('let = 1\nplay( *')),
      eq('a run-time error, pointed at', f => f.report('play(1 / 0)'), D.report('play(1 / 0)'))] },
    'A small <code>tell(e)</code> helper serves both kinds of error.'),
    quiz(`<p>You now have golden tests and a fuzzer.</p>`,
    'Your compiler gives a wrong note but never crashes. Which finds it?',
    ['the fuzzer as written', 'running the same programs on the walker and the compiler and comparing', 'reading the grammar'], 1,
    'A crash fuzzer only knows that something blew up. To catch wrong answers it needs a second opinion: two implementations that must agree (differential testing), or recorded outputs.',
    { 0: 'It only records crashes, and a wrong note is not one.' }),
  ],
};

export const DEEP_LESSONS = [precedence, scopes, bytecode, errors, testing];

export const DEEP_PUZZLES = [
  { id: 'tongue-power', title: 'towers', bench: 'lab', lang: 'tongue',
    say: '<p>Add <code>^</code> (to the power of), with strength 25. Unlike the others it groups from the <b>right</b>: <code>2 ^ 3 ^ 2</code> is 2 to the ninth.</p>',
    task: 'Make <code>^</code> group from the right without changing the rest.',
    ...fill(PARSE(R`  const P = { ...POWER, '^': 25 }
  function expr(min) {
    let left = num()
    while (P[peek().text] > min) {
      const op = next().text
      const right = expr(⟪op === '^' ? P[op] - 1 : P[op]¦P[op]⟫)
      left = { type: 'bin', op, left, right }
    }
    return left
  }`)), lab: { deep: true, kit: ['lex', 'POWER'], need: ['parse'], cases: [
      eq('2 ^ 3 ^ 2', f => shape(f, '2 ^ 3 ^ 2'), '(^ 2 (^ 3 2))'), eq('1 - 2 - 3', f => shape(f, '1 - 2 - 3'), '(- (- 1 2) 3)')] },
    check: pass, hints: ['Let the inner call also take an operator of equal strength, only for <code>^</code>.'] },
];
