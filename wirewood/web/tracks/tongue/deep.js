// tongue, the deep chapter: a whole small language, finished (the lessons build it piece by piece).
// No page, no sound card: node imports this file in tests/tongue-deep.test.mjs.
//
// plink is the made-up music language of the chapter:
//
//     let root = 60                      ; a comment
//     fn up(n) { n + 12 }
//     let i = 0
//     while i < 4 { play(root + i * 2)  i = i + 1 }
//     if root > 50 { play(up(root)) } else { rest() }
//
//   lex(text)                      text -> tokens { kind: 'num' | 'name' | 'op' | 'end', text, line, col }
//   fail(message, token)           throw an error of plink's own (e.plink, e.spot = { line, col })
//   parse(text)                    one expression -> a tree (a Pratt parser: POWER says who binds tighter)
//   sexp(tree)                     a tree written on one line: (+ 1 (* 2 3))
//   parser(tokens)                 the whole grammar: { peek, next, last, pos, expr, statement }
//   parseProgram(text)             a list of statement trees (stops at the first mistake)
//   parseAll(text)                 { trees, errors }: carries on after a mistake (panic mode)
//   GRAMMAR                        the grammar, written down in EBNF
//   scope(parent), homeOf(env, name), evaluate(node, env), perform(text, how)    the tree walker
//   OP, BINOP, compile(program), listing(code), vm(code), fold(tree)             the compiler and the machine
//   best(work, times, clock), race(n)                                            measuring both
//   point(text, line, col, message), report(text), golden(cases, run)            errors and golden tests
//   rng(seed), randomExpr(random, depth), fuzz(seed, count, interpret)           a fuzzer
//   seq, fast, slow, stack, every, mini(text, seq), ticks(pattern, size, count)  patterns: functions of time
//   player(pattern), band(text), carry(old, fresh), bar(band)                    live: swapping and keeping state
//   bf(program, input)                                                           Brainfuck

// ------------------------------------------------------------------ the lexer
const KEYWORDS = ['let', 'fn', 'if', 'else', 'while'];
const isDigit = ch => ch >= '0' && ch <= '9';
const isLetter = ch => (ch >= 'a' && ch <= 'z') || (ch >= 'A' && ch <= 'Z') || ch === '_';

/** an error in plink's own voice, which knows where it happened */
export function fail(message, token) {
  const e = new Error(message);
  e.plink = true;
  if (token && token.line) e.spot = { line: token.line, col: token.col };
  throw e;
}
const found = t => (t.kind === 'end' ? 'the end' : `'${t.text}'`);

export function lex(text) {
  text = String(text);
  const tokens = [];
  let i = 0, line = 1, col = 1;
  while (i < text.length) {
    const ch = text[i];
    if (ch === '\n') { line++; col = 1; i++; continue; }
    if (ch === ' ' || ch === '\t' || ch === '\r') { col++; i++; continue; }
    if (ch === ';') { while (i < text.length && text[i] !== '\n') i++; continue; }
    const start = i;
    let kind = 'op';
    if (isDigit(ch)) {
      kind = 'num';
      while (i < text.length && isDigit(text[i])) i++;
      if (text[i] === '.' && isDigit(text[i + 1] || '')) { i++; while (i < text.length && isDigit(text[i])) i++; }
    } else if (isLetter(ch)) {
      kind = 'name';
      while (i < text.length && (isLetter(text[i]) || isDigit(text[i]))) i++;
    } else if (ch === '=' && text[i + 1] === '=') i += 2;
    else i++;
    tokens.push({ kind, text: text.slice(start, i), line, col });
    col += i - start;
  }
  tokens.push({ kind: 'end', text: 'the end', line, col });
  return tokens;
}

// ------------------------------------------------------------------ the parser (Pratt for expressions, one function per rule for the rest)
/** binding power: the bigger the number, the tighter the operator holds on to its neighbours */
export const POWER = { '==': 5, '<': 5, '>': 5, '+': 10, '-': 10, '*': 20, '/': 20, '%': 20 };
const UNARY = 30;

export const GRAMMAR = `program   = { statement } ;
statement = "let" NAME "=" expr
          | "fn" NAME "(" [ NAME { "," NAME } ] ")" block
          | "if" expr block [ "else" block ]
          | "while" expr block
          | NAME "=" expr
          | block
          | expr ;
block     = "{" { statement } "}" ;
expr      = unary { OPERATOR unary } ;
unary     = "-" unary | call ;
call      = primary { "(" [ expr { "," expr } ] ")" } ;
primary   = NUMBER | NAME | "(" expr ")" ;`;

export function parser(tokens, power = POWER) {
  let pos = 0;
  const peek = () => tokens[pos];
  const next = () => { const t = tokens[pos]; if (pos < tokens.length - 1) pos++; return t; };
  const last = () => tokens[Math.max(0, pos - 1)];
  const expect = (text, what) => {
    const t = peek();
    if (t.kind === 'end' || t.text !== text) fail(`I expected ${what || `'${text}'`} here, but found ${found(t)}`, t);
    return next();
  };
  const name = () => {
    const t = peek();
    if (t.kind !== 'name' || KEYWORDS.includes(t.text)) fail(`I expected a name here, but found ${found(t)}`, t);
    return next().text;
  };

  function primary() {
    const t = peek();
    if (t.kind === 'num') { next(); return { type: 'num', value: Number(t.text) }; }
    if (t.kind === 'name' && !KEYWORDS.includes(t.text)) { next(); return { type: 'name', name: t.text, line: t.line, col: t.col }; }
    if (t.text === '(' && t.kind === 'op') { next(); const inner = expr(0); expect(')', "a ')' to close the bracket"); return inner; }
    return fail(`I expected a number or a name here, but found ${found(t)}`, t);
  }
  function unary() {
    const t = peek();
    if (t.kind === 'op' && t.text === '-') { next(); return { type: 'neg', arg: expr(UNARY) }; }
    let left = primary();
    // a call: a bracket straight after, on the same line (so a new line can begin with a bracket)
    while (peek().kind === 'op' && peek().text === '(' && peek().line === last().line) {
      const open = next(), args = [];
      if (peek().text !== ')') {
        args.push(expr(0));
        while (peek().text === ',' && peek().kind === 'op') { next(); args.push(expr(0)); }
      }
      expect(')', "a ')' to close the call");
      left = { type: 'call', callee: left, args, line: open.line, col: open.col };
    }
    return left;
  }
  function expr(min = 0) {
    let left = unary();
    while (peek().kind === 'op' && power[peek().text] > min) {
      const op = next().text;
      const right = expr(power[op]);
      left = { type: 'bin', op, left, right, line: last().line, col: last().col };
    }
    return left;
  }
  function block() {
    expect('{', "a '{' to open a block");
    const body = [];
    while (peek().kind !== 'end' && peek().text !== '}') body.push(statement());
    expect('}', "a '}' to close the block");
    return { type: 'block', body };
  }
  function statement() {
    const t = peek();
    if (t.kind === 'name' && t.text === 'let') {
      next();
      const n = name();
      expect('=', "'=' after the name");
      return { type: 'let', name: n, value: expr(0) };
    }
    if (t.kind === 'name' && t.text === 'fn') {
      next();
      const n = name(), params = [];
      expect('(', "'(' after the function's name");
      if (peek().text !== ')') { params.push(name()); while (peek().text === ',') { next(); params.push(name()); } }
      expect(')', "a ')' after the parameters");
      return { type: 'fn', name: n, params, body: block() };
    }
    if (t.kind === 'name' && t.text === 'if') {
      next();
      const test = expr(0), yes = block();
      let no = null;
      if (peek().kind === 'name' && peek().text === 'else') { next(); no = block(); }
      return { type: 'if', test, yes, no };
    }
    if (t.kind === 'name' && t.text === 'while') { next(); const test = expr(0); return { type: 'while', test, body: block() }; }
    if (t.kind === 'op' && t.text === '{') return block();
    if (t.kind === 'name' && !KEYWORDS.includes(t.text) && tokens[pos + 1] && tokens[pos + 1].kind === 'op' && tokens[pos + 1].text === '=') {
      next(); next();
      return { type: 'set', name: t.text, value: expr(0), line: t.line, col: t.col };
    }
    return expr(0);
  }
  return { peek, next, last, pos: () => pos, expr, statement, block };
}

/** one expression (lesson 8) */
export function parse(text) {
  const p = parser(lex(text));
  const tree = p.expr(0);
  if (p.peek().kind !== 'end') fail(`I expected the end here, but found ${found(p.peek())}`, p.peek());
  return tree;
}
/** a whole program; the first mistake stops it */
export function parseProgram(text) {
  const p = parser(lex(text));
  const trees = [];
  while (p.peek().kind !== 'end') trees.push(p.statement());
  return trees;
}
/** a whole program; a mistake is written down, the rest of its line is skipped, and reading goes on (panic mode) */
export function parseAll(text) {
  const p = parser(lex(text));
  const trees = [], errors = [];
  while (p.peek().kind !== 'end') {
    try { trees.push(p.statement()); }
    catch (e) {
      if (!e.plink) throw e;
      errors.push(e);
      if (errors.length >= 20) break;                       // nobody reads more than twenty
      const line = e.spot ? e.spot.line : p.peek().line;
      while (p.peek().kind !== 'end' && p.peek().line <= line) p.next();
    }
  }
  return { trees, errors };
}

/** a tree on one line, the way parser people write them: (+ 1 (* 2 3)) */
export function sexp(node) {
  if (Array.isArray(node)) return node.map(sexp).join('\n');
  if (node === null || node === undefined) return '()';
  if (typeof node !== 'object') return String(node);
  switch (node.type) {
    case 'num': return String(node.value);
    case 'name': return String(node.name);
    case 'neg': return `(neg ${sexp(node.arg)})`;
    case 'bin': return `(${node.op} ${sexp(node.left)} ${sexp(node.right)})`;
    case 'call': return `(call ${[node.callee, ...(node.args || [])].map(sexp).join(' ')})`;
    case 'let': return `(let ${node.name} ${sexp(node.value)})`;
    case 'set': return `(set ${node.name} ${sexp(node.value)})`;
    case 'if': return `(if ${sexp(node.test)} ${sexp(node.yes)}${node.no ? ' ' + sexp(node.no) : ''})`;
    case 'while': return `(while ${sexp(node.test)} ${sexp(node.body)})`;
    case 'fn': return `(fn ${node.name} (${(node.params || []).join(' ')}) ${sexp(node.body)})`;
    case 'block': return `(block${(node.body || []).map(s => ' ' + sexp(s)).join('')})`;
    default: return '(?)';
  }
}
/** what a node's box says, and the nodes inside it (for the picture of a tree) */
export function outline(node) {
  if (Array.isArray(node)) return { label: 'program', kids: node.map(outline) };
  if (node === null || node === undefined || typeof node !== 'object') return { label: String(node), kids: [] };
  switch (node.type) {
    case 'num': return { label: String(node.value), kids: [], leaf: 'num' };
    case 'name': return { label: String(node.name), kids: [], leaf: 'name' };
    case 'neg': return { label: 'neg', kids: [outline(node.arg)] };
    case 'bin': return { label: node.op, kids: [outline(node.left), outline(node.right)] };
    case 'call': return { label: 'call', kids: [node.callee, ...(node.args || [])].map(outline) };
    case 'let': return { label: 'let ' + node.name, kids: [outline(node.value)] };
    case 'set': return { label: node.name + ' =', kids: [outline(node.value)] };
    case 'if': return { label: 'if', kids: [node.test, node.yes, ...(node.no ? [node.no] : [])].map(outline) };
    case 'while': return { label: 'while', kids: [outline(node.test), outline(node.body)] };
    case 'fn': return { label: `fn ${node.name}(${(node.params || []).join(', ')})`, kids: [outline(node.body)] };
    case 'block': return { label: '{ }', kids: (node.body || []).map(outline) };
    default: return { label: '?', kids: [] };
  }
}

// ------------------------------------------------------------------ the tree walker
/** a scope: the names that live here, and the scope outside it (null at the very top) */
export function scope(parent = null) { return { vars: Object.create(null), parent }; }
/** the scope a name lives in, looking outwards */
export function homeOf(env, name, where) {
  for (let e = env; e; e = e.parent) if (name in e.vars) return e;
  return fail(`nothing called '${name}' lives here`, where);
}

let WORK = 0, LIMIT = 2e6, DEPTH = 0;
const describe = v => (typeof v === 'number' ? String(v) : typeof v === 'function' || (v && v.params) ? 'a function' : 'nothing');
function arith(op, a, b, node) {
  if (typeof a !== 'number' || typeof b !== 'number') fail(`'${op}' wants two numbers, but got ${describe(a)} and ${describe(b)}`, node);
  switch (op) {
    case '+': return a + b;
    case '-': return a - b;
    case '*': return a * b;
    case '/': if (b === 0) fail("I can't divide by zero", node); return a / b;
    case '%': if (b === 0) fail("I can't divide by zero", node); return a % b;
    case '<': return a < b ? 1 : 0;
    case '>': return a > b ? 1 : 0;
    case '==': return a === b ? 1 : 0;
    default: return fail(`I don't know the operator '${op}'`, node);
  }
}
function ev(node, env, hooks) {
  if (++WORK > LIMIT) fail('this program never ends');
  switch (node.type) {
    case 'num': return node.value;
    case 'name': return homeOf(env, node.name, node).vars[node.name];
    case 'neg': { const v = ev(node.arg, env, hooks); if (typeof v !== 'number') fail(`'-' wants a number, but got ${describe(v)}`, node); return -v; }
    case 'bin': return arith(node.op, ev(node.left, env, hooks), ev(node.right, env, hooks), node);
    case 'let': return (env.vars[node.name] = ev(node.value, env, hooks));
    case 'set': { const v = ev(node.value, env, hooks); homeOf(env, node.name, node).vars[node.name] = v; return v; }
    case 'block': { const inner = scope(env); let v = 0; for (const s of node.body) v = ev(s, inner, hooks); return v; }
    case 'if': {
      if (ev(node.test, env, hooks) !== 0) return ev(node.yes, env, hooks);
      return node.no ? ev(node.no, env, hooks) : 0;
    }
    case 'while': { while (ev(node.test, env, hooks) !== 0) ev(node.body, env, hooks); return 0; }
    case 'fn': env.vars[node.name] = { params: node.params, body: node.body, env, name: node.name }; return 0;
    case 'call': {
      const f = ev(node.callee, env, hooks);
      const args = node.args.map(a => ev(a, env, hooks));
      if (typeof f === 'function') return f(...args);
      if (hooks && hooks.call) return hooks.call(f, args, (n, e) => ev(n, e, hooks));
      if (!f || !Array.isArray(f.params)) fail(`I can't call ${describe(f)}: it isn't a function`, node);
      if (++DEPTH > 200) fail('a function is calling itself without end', node);
      const inner = scope(f.env);
      f.params.forEach((p, i) => { inner.vars[p] = args[i] === undefined ? 0 : args[i]; });
      const v = ev(f.body, inner, hooks);
      DEPTH--;
      return v;
    }
    default: return fail("I don't know how to run this");
  }
}
export function evaluate(node, env = scope(null)) { WORK = 0; DEPTH = 0; return ev(node, env, null); }

/** the built-ins every plink program starts with */
export function world(notes) {
  const env = scope(null);
  env.vars.play = n => {
    if (typeof n !== 'number' || n !== n) fail('play wants a number');
    if (notes.length >= 4000) fail('that is a great many notes: is a loop running away?');
    notes.push(n);
    return n;
  };
  env.vars.rest = () => { notes.push(null); return 0; };
  return env;
}
/**
 * Runs a plink program and gives back the notes it played. `how` is either your own
 * evaluate(node, env), or { call(f, args, evaluate) } to stand in for the calling of functions.
 */
export function perform(text, how) {
  const notes = [];
  const env = world(notes);
  const run = typeof how === 'function' ? how : (node, e) => ev(node, e, how || null);
  WORK = 0; DEPTH = 0;
  for (const s of parseProgram(text)) run(s, env);
  return notes;
}

// ------------------------------------------------------------------ the compiler and the virtual machine
export const OP = { push: 1, add: 2, sub: 3, mul: 4, div: 5, mod: 6, neg: 7, less: 8, more: 9, same: 10,
  load: 11, store: 12, jump: 13, jumpz: 14, play: 15, pop: 16, rest: 17 };
export const BINOP = { '+': OP.add, '-': OP.sub, '*': OP.mul, '/': OP.div, '%': OP.mod, '<': OP.less, '>': OP.more, '==': OP.same };
const OPNAME = Object.fromEntries(Object.entries(OP).map(([k, v]) => [v, k]));
const WIDE = new Set([OP.push, OP.load, OP.store, OP.jump, OP.jumpz]);      // these carry one number after them

/** bytecode as a list you can read: address, instruction, its number */
export function listing(code) {
  if (!Array.isArray(code)) return 'not a list of numbers';
  const out = [];
  for (let i = 0; i < code.length;) {
    const op = code[i], n = OPNAME[op];
    if (!n) { out.push(String(i).padStart(3) + '  ?? ' + op); i++; continue; }
    if (WIDE.has(op)) { out.push(String(i).padStart(3) + '  ' + n + ' ' + code[i + 1]); i += 2; }
    else { out.push(String(i).padStart(3) + '  ' + n); i++; }
  }
  return out.join('\n');
}

/** a tree with the sums it can already do, done (constant folding) */
export function fold(node) {
  if (Array.isArray(node)) return node.map(fold);
  if (!node || typeof node !== 'object') return node;
  const out = { ...node };
  for (const k of ['left', 'right', 'arg', 'value', 'test', 'yes', 'no', 'body', 'callee']) if (out[k] && typeof out[k] === 'object') out[k] = fold(out[k]);
  if (Array.isArray(out.args)) out.args = out.args.map(fold);
  if (out.type === 'neg' && out.arg.type === 'num') return { type: 'num', value: -out.arg.value };
  if (out.type === 'bin' && out.left.type === 'num' && out.right.type === 'num') {
    if ((out.op === '/' || out.op === '%') && out.right.value === 0) return out;      // leave the mistake for run time to report
    return { type: 'num', value: arith(out.op, out.left.value, out.right.value) };
  }
  return out;
}

/** trees -> bytecode. Names become slot numbers here, so the machine never sees a name. */
export function compile(program) {
  const code = [];
  let names = { table: Object.create(null), outer: null }, count = 0;
  const emit = (...parts) => { code.push(...parts); };
  const slotOf = (n, where) => {
    for (let s = names; s; s = s.outer) if (n in s.table) return s.table[n];
    return fail(`nothing called '${n}' lives here`, where);
  };
  function expr(node) {
    switch (node.type) {
      case 'num': emit(OP.push, node.value); break;
      case 'name': emit(OP.load, slotOf(node.name, node)); break;
      case 'neg': expr(node.arg); emit(OP.neg); break;
      case 'bin': expr(node.left); expr(node.right); emit(BINOP[node.op]); break;
      case 'call':
        if (node.callee.type === 'name' && node.callee.name === 'play' && node.args.length === 1) { expr(node.args[0]); emit(OP.play); }
        else if (node.callee.type === 'name' && node.callee.name === 'rest') emit(OP.rest);
        else fail("functions of your own don't compile yet: they need call frames", node);
        break;
      default: fail("this can't be used as a value");
    }
  }
  function stmt(node) {
    switch (node.type) {
      case 'let': expr(node.value); names.table[node.name] = count++; emit(OP.store, names.table[node.name]); break;
      case 'set': expr(node.value); emit(OP.store, slotOf(node.name, node)); break;
      case 'block': names = { table: Object.create(null), outer: names }; node.body.forEach(stmt); names = names.outer; break;
      case 'if': {
        expr(node.test);
        emit(OP.jumpz, 0);
        const hole = code.length - 1;
        stmt(node.yes);
        if (node.no) {
          emit(OP.jump, 0);
          const hole2 = code.length - 1;
          code[hole] = code.length;
          stmt(node.no);
          code[hole2] = code.length;
        } else code[hole] = code.length;
        break;
      }
      case 'while': {
        const top = code.length;
        expr(node.test);
        emit(OP.jumpz, 0);
        const hole = code.length - 1;
        stmt(node.body);
        emit(OP.jump, top);
        code[hole] = code.length;
        break;
      }
      case 'fn': fail("functions of your own don't compile yet: they need call frames"); break;
      default: expr(node); emit(OP.pop);
    }
  }
  (Array.isArray(program) ? program : [program]).forEach(stmt);
  return code;
}

/** the machine: a list of numbers, a pointer into it, a stack and numbered slots */
export function vm(code, limit = 2e6, watch = null) {
  const stack = [], slots = [], notes = [];
  let ip = 0, steps = 0;
  const n = code.length;
  while (ip < n) {
    if (++steps > limit) fail('this program never ends');
    const at = ip, op = code[ip++];
    switch (op) {
      case OP.push: stack.push(code[ip++]); break;
      case OP.add: { const b = stack.pop(); stack.push(stack.pop() + b); break; }
      case OP.sub: { const b = stack.pop(); stack.push(stack.pop() - b); break; }
      case OP.mul: { const b = stack.pop(); stack.push(stack.pop() * b); break; }
      case OP.div: { const b = stack.pop(); if (b === 0) fail("I can't divide by zero"); stack.push(stack.pop() / b); break; }
      case OP.mod: { const b = stack.pop(); if (b === 0) fail("I can't divide by zero"); stack.push(stack.pop() % b); break; }
      case OP.neg: stack.push(-stack.pop()); break;
      case OP.less: { const b = stack.pop(); stack.push(stack.pop() < b ? 1 : 0); break; }
      case OP.more: { const b = stack.pop(); stack.push(stack.pop() > b ? 1 : 0); break; }
      case OP.same: { const b = stack.pop(); stack.push(stack.pop() === b ? 1 : 0); break; }
      case OP.load: stack.push(slots[code[ip++]]); break;
      case OP.store: slots[code[ip++]] = stack.pop(); break;
      case OP.jump: ip = code[ip]; break;
      case OP.jumpz: { const to = code[ip++]; if (stack.pop() === 0) ip = to; break; }
      case OP.play: {
        const v = stack[stack.length - 1];
        if (typeof v !== 'number' || v !== v) fail('play wants a number');
        if (notes.length >= 4000) fail('that is a great many notes: is a loop running away?');
        notes.push(v);
        break;
      }
      case OP.rest: notes.push(null); stack.push(0); break;
      case OP.pop: stack.pop(); break;
      default: fail(`I don't know instruction ${op} (at ${ip - 1})`);
    }
    if (watch) watch(at, stack);
  }
  return { notes, stack, slots, steps };
}
/** for the picture: each instruction as it runs, and the stack after it */
export function vmTrace(code, most = 40) {
  const out = [];
  try {
    vm(code, 2e6, (at, stack) => {
      if (out.length < most) out.push({ token: OPNAME[code[at]] + (WIDE.has(code[at]) ? ' ' + code[at + 1] : ''), stack: stack.slice() });
    });
  } catch (e) { out.push({ token: '!', stack: null, error: String(e.message) }); }
  return out;
}

// ------------------------------------------------------------------ measuring
const realClock = () => (typeof performance !== 'undefined' && performance.now ? performance.now() : Date.now());
/** the quickest of several goes: noise only ever makes a run slower, so the smallest time is the truest */
export function best(work, times = 3, clock = realClock) {
  let least = Infinity;
  for (let k = 0; k < times; k++) {
    const t0 = clock();
    work();
    const t = clock() - t0;
    if (t < least) least = t;
  }
  return least;
}
export const RACE = n => `let i = 0\nlet sum = 0\nwhile i < ${n} {\n  sum = sum + i * 3 % 7\n  i = i + 1\n}\nplay(48 + sum % 24)`;
/** the same loop on the tree walker and on the machine, timed with your best( ) */
export function race(n = 100000, bestFn = best, clock = realClock) {
  const program = parseProgram(RACE(n));
  const code = compile(program);
  let a = null, b = null, visits = 0;
  const keep = LIMIT;
  LIMIT = Infinity;
  let tree, machine;
  try {
    tree = bestFn(() => { const notes = []; const env = world(notes); WORK = 0; for (const s of program) ev(s, env, null); visits = WORK; a = notes; }, 3, clock);
    machine = bestFn(() => { b = vm(code, Infinity); }, 3, clock);
  } finally { LIMIT = keep; }
  return { n, tree, vm: machine, visits, steps: b ? b.steps : 0, agree: !!a && !!b && a.join() === b.notes.join(), note: a ? a[0] : undefined };
}

// ------------------------------------------------------------------ errors that help
/** three lines: what and where, the line itself, and a ^ under the spot */
export function point(text, line, col, message) {
  const src = String(text).split('\n')[line - 1] || '';
  return `line ${line}, column ${col}: ${message}\n  ${src}\n  ${' '.repeat(Math.max(0, col - 1))}^`;
}
/** what a program says for itself: its notes, or every mistake, pointed at */
export function report(text, how) {
  const { errors } = parseAll(text);
  if (errors.length) return errors.map(e => (e.spot ? point(text, e.spot.line, e.spot.col, e.message) : e.message)).join('\n');
  try {
    const notes = perform(text, how);
    return 'notes: ' + (notes.length ? notes.map(n => (n === null ? '.' : n)).join(' ') : '(none)');
  } catch (e) {
    if (!e.plink) throw e;
    return e.spot ? point(text, e.spot.line, e.spot.col, e.message) : e.message;
  }
}
/** golden tests: run each program, compare what it says with what it said when you last looked. Gives back the ones that changed. */
export function golden(cases, run = report) {
  const changed = [];
  for (const c of cases) {
    const got = run(c.program);
    if (got !== c.expect) changed.push({ program: c.program, expect: c.expect, got });
  }
  return changed;
}

/** random numbers from 0 up to (not including) 1 that come out the same for the same seed (mulberry32) */
export function rng(seed = 1) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6D2B79F5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
const FUZZ_OPS = ['+', '-', '*', '/', '%', '<', '>', '=='];
/** the grammar run backwards: instead of reading an expression, write a random one */
export function randomExpr(random, depth = 3) {
  const pick = list => list[Math.floor(random() * list.length)];
  const roll = depth <= 0 ? random() * 0.3 : random();
  if (roll < 0.2) return pick(['0', '1', '2', '7', '60']);
  if (roll < 0.3) return pick(['x', 'up', 'play']);
  if (roll < 0.6) return randomExpr(random, depth - 1) + ' ' + pick(FUZZ_OPS) + ' ' + randomExpr(random, depth - 1);
  if (roll < 0.7) return '-' + randomExpr(random, depth - 1);
  if (roll < 0.8) return '(' + randomExpr(random, depth - 1) + ')';
  return randomExpr(random, depth - 1) + '(' + randomExpr(random, depth - 1) + ')';
}
export const FUZZ_TOP = 'let x = 5\nfn up(n) { n + 12 }\n';
/** `count` random programs through an interpreter. A crash is any error that isn't one of plink's own. */
export function fuzz(seed, count, interpret = perform, make = randomExpr) {
  const random = rng(seed);
  const crashes = [];
  for (let n = 0; n < count; n++) {
    const program = FUZZ_TOP + make(random, 3);
    try { interpret(program); }
    catch (e) { if (!e || !e.plink) crashes.push({ program, message: String(e && e.message || e) }); }
  }
  return crashes;
}

// ------------------------------------------------------------------ patterns: functions of time
// A pattern is a function (begin, end) => events. Time is counted in cycles (bars); an event is
// { start, end, value }, and a pattern answers with the events that START in [begin, end).
const NOTE = { c: 60, d: 62, e: 64, f: 65, g: 67, a: 69, b: 71 };
function pitchOf(word) {
  let p = NOTE[word[0]];
  for (const ch of word.slice(1)) { if (ch === "'") p += 12; else if (ch === ',') p -= 12; else return undefined; }
  return p;
}
/** the items share each cycle equally; null is a rest; an item that is itself a pattern is squeezed into its share */
export function seq(items) {
  return (begin, end) => {
    const out = [], n = items.length;
    for (let cycle = Math.floor(begin); cycle < end; cycle++) {
      for (let i = 0; i < n; i++) {
        const item = items[i];
        if (item === null || item === undefined) continue;
        if (typeof item === 'function') {
          for (const ev of item(cycle, cycle + 1)) {
            const start = cycle + (i + (ev.start - cycle)) / n;
            if (start >= begin && start < end) out.push({ start, end: cycle + (i + (ev.end - cycle)) / n, value: ev.value });
          }
        } else {
          const start = cycle + i / n;
          if (start >= begin && start < end) out.push({ start, end: cycle + (i + 1) / n, value: item });
        }
      }
    }
    return out;
  };
}
export function fast(n, pattern) {
  return (begin, end) => pattern(begin * n, end * n).map(ev => ({ start: ev.start / n, end: ev.end / n, value: ev.value }));
}
export function slow(n, pattern) { return fast(1 / n, pattern); }
export function stack(patterns) {
  return (begin, end) => { const out = []; for (const p of patterns) out.push(...p(begin, end)); return out; };
}
/** every n-th cycle (0, n, 2n...) plays change(pattern) instead */
export function every(n, change, pattern) {
  const changed = change(pattern);
  return (begin, end) => {
    const out = [];
    for (let cycle = Math.floor(begin); cycle < end; cycle++) {
      const which = cycle % n === 0 ? changed : pattern;
      out.push(...which(Math.max(begin, cycle), Math.min(end, cycle + 1)));
    }
    return out;
  };
}
/** the little notation: "c e [g g] ." is four steps, the third split in two. Built with the seq you hand it. */
export function mini(text, seqFn = seq) {
  const words = String(text).replace(/\[/g, ' [ ').replace(/\]/g, ' ] ').split(/\s+/).filter(w => w !== '');
  let pos = 0;
  function group(closer) {
    const items = [];
    while (pos < words.length && words[pos] !== ']') {
      const w = words[pos++];
      if (w === '[') { items.push(group(true)); continue; }
      if (w === '.' || w === '~') { items.push(null); continue; }
      const p = /^-?\d+(\.\d+)?$/.test(w) ? Number(w) : pitchOf(w);
      if (p === undefined) fail(`nothing called '${w}' lives in this pattern`);
      items.push(p);
    }
    if (closer) { if (words[pos] !== ']') fail('a [ is missing its ]'); pos++; }
    else if (pos < words.length) fail('a ] has no [ before it');
    if (!items.length) fail('an empty pattern has nothing to play');
    return seqFn(items);
  }
  return group(false);
}
/** what a player does: ask about one small window after another */
export function ticks(pattern, size, count, from = 0) {
  const out = [];
  let now = from;
  for (let k = 0; k < count; k++) { out.push(...pattern(now, now + size)); now += size; }
  return out;
}
/** events in the order they sound, as plain text: "0 c | 0.25 e" (for checks and golden tests) */
export function timeline(events) {
  return [...events].sort((a, b) => a.start - b.start || a.value - b.value).map(e => +e.start.toFixed(4) + ':' + e.value).join(' ');
}

// ------------------------------------------------------------------ live: swapping code while it plays
/** a clock and a pattern. swap( ) changes the pattern at the next bar line; the clock never stops. */
export function player(pattern) {
  let now = 0, waiting = null;
  return {
    tick(size) {
      const end = now + size, bar = Math.ceil(now);
      let events;
      if (waiting && bar <= end) {
        events = pattern(now, bar);
        pattern = waiting; waiting = null;
        events.push(...pattern(bar, end));
      } else events = pattern(now, end);
      now = end;
      return events;
    },
    swap(next) { waiting = next; },
    now: () => now,
  };
}
/** "the bass is climber 48": a band of named voices, each with a nature and a state of its own */
export function band(text) {
  const voices = {};
  String(text).split('\n').forEach((raw, k) => {
    const words = raw.split(';')[0].split(' ').filter(w => w !== '');
    if (!words.length) return;
    if (words[0] !== 'the' || words[2] !== 'is' || words.length < 5) fail("a voice is written: the NAME is KIND NUMBER", { line: k + 1, col: 1 });
    if (words[3] !== 'climber' && words[3] !== 'pulse') fail(`nothing called '${words[3]}' lives here`, { line: k + 1, col: 1 });
    if (isNaN(Number(words[4]))) fail(`'${words[4]}' isn't a number`, { line: k + 1, col: 1 });
    voices[words[1]] = { kind: words[3], nature: Number(words[4]), state: { step: 0 } };
  });
  return voices;
}
/** a voice that is still there after the edit (same name, kind and nature) keeps its state */
export function carry(old, fresh) {
  for (const name of Object.keys(fresh)) {
    const was = old && old[name];
    if (was && was.kind === fresh[name].kind && was.nature === fresh[name].nature) fresh[name].state = was.state;
  }
  return fresh;
}
/** one bar of a band: a climber plays its nature plus its step and climbs (0..7); a pulse stays put */
export function bar(voices) {
  const out = [];
  for (const name of Object.keys(voices)) {
    const v = voices[name];
    out.push(v.kind === 'climber' ? v.nature + v.state.step : v.nature);
    v.state.step = (v.state.step + 1) % 8;
  }
  return out;
}

// ------------------------------------------------------------------ a classic: Brainfuck (Urban Müller, 1993)
export function bf(program, input = [], limit = 200000) {
  program = String(program);
  const tape = new Array(30000).fill(0), out = [], partner = {}, open = [], feed = [...input];
  for (let i = 0; i < program.length; i++) {
    if (program[i] === '[') open.push(i);
    if (program[i] === ']') {
      if (!open.length) fail('a ] has no [ before it', { line: 1, col: i + 1 });
      const j = open.pop(); partner[i] = j; partner[j] = i;
    }
  }
  if (open.length) fail('a [ is missing its ]', { line: 1, col: open[0] + 1 });
  let p = 0, ip = 0, steps = 0;
  while (ip < program.length) {
    if (++steps > limit) fail('this program never ends');
    const c = program[ip];
    if (c === '>') { if (++p >= tape.length) fail('the tape has run out on the right'); }
    else if (c === '<') { if (--p < 0) fail('the tape has run out on the left'); }
    else if (c === '+') tape[p] = (tape[p] + 1) % 256;
    else if (c === '-') tape[p] = (tape[p] + 255) % 256;
    else if (c === '.') out.push(tape[p]);
    else if (c === ',') tape[p] = feed.length ? feed.shift() & 255 : 0;
    else if (c === '[' && tape[p] === 0) ip = partner[ip];
    else if (c === ']' && tape[p] !== 0) ip = partner[ip];
    ip++;
  }
  return out;
}
export const HELLO_BF = '++++++++[>++++[>++>+++>+++>+<<<<-]>+>+>->>+[<]<-]>>.>---.+++++++..+++.>>.<-.<.+++.------.--------.>>+.>++.';
export const SCALE_BF = '++++++++[>++++++++<-]>----.++.++.+.++.++.++.+.';

// ------------------------------------------------------------------ for the capstone: a language reviewed by machine
/** random programs made from a language's own marks (and a few it has never seen) */
export function soup(marks, seed = 1, count = 200) {
  const random = rng(seed), out = [];
  const pool = [...marks, ...marks, '', ' ', '\n', '?', '(', ']', '-1', '999999', 'zzz'];
  for (let n = 0; n < count; n++) {
    const words = [], size = Math.floor(random() * 9);
    for (let k = 0; k < size; k++) words.push(pool[Math.floor(random() * pool.length)]);
    out.push(words.join(random() < 0.8 ? ' ' : '\n'));
  }
  return out;
}

export const DEEP_KIT = { lex, fail, POWER, parse, sexp, parser, parseProgram, parseAll, GRAMMAR, scope, homeOf, evaluate, perform, world,
  OP, BINOP, compile, listing, vm, vmTrace, fold, best, race, point, report, golden, rng, randomExpr, fuzz, seq, fast, slow, stack, every, mini, ticks, timeline,
  player, band, carry, bar, bf, soup };
/** more names the bench looks for in your code */
export const DEEP_COLLECT = ['lex', 'POWER', 'parse', 'parseAll', 'homeOf', 'evaluate', 'compile', 'vm', 'fold', 'best', 'point', 'golden', 'GOLDEN',
  'randomExpr', 'fuzz', 'call', 'interpret', 'seq', 'fast', 'slow', 'stack', 'every', 'player', 'reload', 'bf'];
