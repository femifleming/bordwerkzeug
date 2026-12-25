// teletype, the deep chapter: the parts a script-language firmware is made of, each built and measured.
// A parser that refuses bad lines before they can run; time (soft timers, the delay slots, a main loop under
// load); pattern memory and the turtle; interrupts and a queue that survives them; the II bus byte by byte;
// scenes kept in flash, and the last metre from a USB key code to a redrawn row of the screen.
// Facts come from monome's Teletype source (src/teletype.c, src/ops/*.c, libavr32/src/*.c) as it stands in the
// learner's Orca Seaflake fork; the checks compare the learner's functions with fw.js.
import { passes } from './lab.js';
import * as F from './fw.js';

const J = String.raw;
const esc = s => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;');
const show = v => (typeof v === 'string' ? `'${v}'` : v === undefined ? 'nothing' : JSON.stringify(v));
function need(fns, ...names) {
  const miss = names.find(n => fns[n] === undefined);
  return miss ? [{ name: 'your code has <code>' + names.join('</code>, <code>') + '</code>', ok: false, why: `I can't find <code>${miss}</code>. Is it spelled exactly like that?` }] : null;
}
function eq(name, f) {
  let got, want;
  try { [got, want] = f(); } catch (e) { return { name: `<code>${esc(name)}</code>`, ok: false, why: `It broke: ${esc(e.message)}` }; }
  const ok = JSON.stringify(got) === JSON.stringify(want);
  return ok ? { name: `<code>${esc(name)}</code> is ${esc(show(want))}`, ok }
    : { name: `<code>${esc(name)}</code>`, ok, why: `It gave ${esc(show(got))}; it should be ${esc(show(want))}.` };
}
/** a named test from a function that returns true or a reason */
function that(name, f) {
  let v;
  try { v = f(); } catch (e) { v = 'It broke: ' + esc(e.message); }
  return { name, ok: v === true, why: v === true ? '' : v };
}
const cOut = (want, label) => out => {
  const got = out.split('\n'), w = want.split('\n'), k = w.findIndex((l, i) => l !== got[i]);
  return [{ name: label, ok: out === want, why: k < 0 ? 'It printed more than it should.' : `Line ${k + 1} should be <code>${esc(w[k])}</code>; yours printed <code>${esc(got[k] || '(nothing)')}</code>.` }];
};

// ================================================================== 1. the parser

const TABLE_PLAIN = J`const COMMAND_MAX_LENGTH = 16

// the op table. A word's NUMBER is its place in this list: ADD is 0, SUB is 1...
const TABLE = [
  { name: 'ADD', params: 2, returns: true },
  { name: 'SUB', params: 2, returns: true },
  { name: 'MUL', params: 2, returns: true },
  { name: 'EQ', params: 2, returns: true },
  { name: 'N', params: 1, returns: true },
  { name: 'X', params: 0, returns: true, set: true },
  { name: 'Y', params: 0, returns: true, set: true },
  { name: 'I', params: 0, returns: true, set: true },
  { name: 'CV', params: 1, returns: true, set: true },
  { name: 'TR.P', params: 1, returns: false },
]
// the mods (the words that go before a colon) have a table of their own
const MODS = [
  { name: 'IF', params: 1 },
  { name: 'ELSE', params: 0 },
  { name: 'EVERY', params: 1 },
  { name: 'L', params: 2 },
  { name: 'DEL', params: 1 },
]
`;
const WORDS = J`// cut a line into words; ':' and ';' become words of their own
function words(line) {
  return line.toUpperCase().replace(/([:;])/g, ' $1 ').trim().split(/\s+/).filter(w => w !== '')
}
`;
const COMPILE_HEAD = J`// text -> a compiled command: { error, length, separator, data: [{ tag, value }, ...] }
function compile(line) {
  const data = []
  let separator = -1                                  // where the ':' is, or -1
  for (const w of words(line)) {
    if (data.length === COMMAND_MAX_LENGTH) return { error: 'COMMAND TOO LONG' }
    const op = TABLE.findIndex(o => o.name === w)      // its number in the table, or -1
    const mod = MODS.findIndex(m => m.name === w)
    if (/^-?\d+$/.test(w)) data.push({ tag: 'NUMBER', value: Number(w) })
    else if (w === ':') { if (separator === -1) separator = data.length; data.push({ tag: 'PRE_SEP', value: 0 }) }
    else if (w === ';') data.push({ tag: 'SUB_SEP', value: 0 })
`;
const COMPILE_TAIL = J`  }
  return { error: 'OK', length: data.length, separator, data }
}
`;
const COMPILE_TODO = COMPILE_HEAD + J`    // your turn: an op -> push { tag: 'OP', value: op }; a mod -> push { tag: 'MOD', value: mod }
    // anything else: return { error: 'UNKNOWN WORD: ' + w }
` + COMPILE_TAIL;
const COMPILE = COMPILE_HEAD + J`    else if (op >= 0) data.push({ tag: 'OP', value: op })
    else if (mod >= 0) data.push({ tag: 'MOD', value: mod })
    else return { error: 'UNKNOWN WORD: ' + w }
` + COMPILE_TAIL;
const COMPILE_SHOW = J`
print(compile('CV 1 N 7'))
print(compile('IF EQ X 3: TR.P 1').data.map(w => w.tag + ' ' + w.value).join(', '))
print(compile('CV 1 FOO').error)
`;

const VAL_HEAD = J`// count the stack without doing the sums: 'OK', or what is wrong
function validate(c) {
  let depth = 0                                       // how many values would be on the stack now
  let seps = 0
  for (let idx = c.length - 1; idx >= 0; idx--) {
    const w = c.data[idx]
    const first = idx === 0 || c.data[idx - 1].tag === 'PRE_SEP' || c.data[idx - 1].tag === 'SUB_SEP'
    if (w.tag === 'NUMBER') depth++
    else if (w.tag === 'OP') {
      const op = TABLE[w.value]
`;
const VAL_OP_TODO = J`      // 1. not first, and it gives nothing back:   return 'MOVE LEFT: ' + op.name
      // 2. take op.params off depth; below 0:        return 'NOT ENOUGH PARAMS: ' + op.name
      // 3. it gives a value back: depth goes up one
      // 4. first, and it has a set: depth goes down one (it may swallow a value, to write it)
`;
const VAL_OP = J`      if (!first && !op.returns) return 'MOVE LEFT: ' + op.name
      depth = depth - op.params
      if (depth < 0) return 'NOT ENOUGH PARAMS: ' + op.name
      if (op.returns) depth++
      if (first && op.set) depth--
`;
const VAL_SUB = J`    } else if (w.tag === 'SUB_SEP') {
      if (seps > 0) return 'NO SUB SEP IN PRE'
      if (depth > 1) return 'TOO MANY PARAMS'
      depth = 0
    }
  }
  return depth > 1 ? 'TOO MANY PARAMS' : 'OK'
}
`;
const VAL_MOD_HEAD = J`    } else if (w.tag === 'MOD') {
      const mod = MODS[w.value]
`;
const VAL_MOD_TODO = J`      // your turn, in this order:
      //   not the first word of the line (idx isn't 0):   return 'MOD NOT ALLOWED HERE: ' + mod.name
      //   the line has no colon (c.separator is -1):      return 'NEED PRE SEPARATOR: ' + mod.name
      //   fewer values than mod.params:                   return 'NOT ENOUGH PARAMS: ' + mod.name
      //   more:                                           return 'TOO MANY PARAMS: ' + mod.name
`;
const VAL_MOD = J`      if (idx !== 0) return 'MOD NOT ALLOWED HERE: ' + mod.name
      if (c.separator === -1) return 'NEED PRE SEPARATOR: ' + mod.name
      if (depth < mod.params) return 'NOT ENOUGH PARAMS: ' + mod.name
      if (depth > mod.params) return 'TOO MANY PARAMS: ' + mod.name
`;
const VAL_PRE = J`      depth = 0
    } else if (w.tag === 'PRE_SEP') {
      seps++
      if (seps > 1) return 'EXTRA PRE SEPARATOR'
      if (idx === 0 || c.data[0].tag !== 'MOD') return 'BAD PRE SEPARATOR'
      if (depth > 1) return 'TOO MANY PARAMS'
      depth = 0
`;
const CHECK = J`
// what the screen says when you press enter
function check(line) {
  const c = compile(line)
  return c.error !== 'OK' ? c.error : validate(c)
}
`;
const OPS_LINES = ['CV 1 N 7', 'ADD 1', 'ADD 1 2 3', 'ADD 1 TR.P 2', 'X 5', 'X 5 6'];
const MOD_LINES = ['IF EQ X 3: TR.P 1', 'IF X Y', 'L 1: TR.P I', 'IF 1 2: TR.P 1', 'EVERY 2: IF X: TR.P 1'];
const showLines = list => `\nfor (const line of [${list.map(l => `'${l}'`).join(', ')}]) print(line, ' -> ', check(line))\n`;
const VALIDATE_OPS_TODO = VAL_HEAD + VAL_OP_TODO + VAL_SUB;
const VALIDATE_OPS = VAL_HEAD + VAL_OP + VAL_SUB;
const VALIDATE_TODO = VAL_HEAD + VAL_OP + VAL_MOD_HEAD + VAL_MOD_TODO + VAL_PRE + VAL_SUB;
const VALIDATE = VAL_HEAD + VAL_OP + VAL_MOD_HEAD + VAL_MOD + VAL_PRE + VAL_SUB;
const PARSER = TABLE_PLAIN + '\n' + WORDS + '\n' + COMPILE;

const TABLE_RUN = J`const COMMAND_MAX_LENGTH = 16
const vars = { X: 0, Y: 0, I: 0 }
const outputs = { cv: [0, 0, 0, 0], pulses: [] }

// each row now carries its functions. They get the stack s: s.pop() takes an argument off, s.push() gives the answer
const TABLE = [
  { name: 'ADD', params: 2, returns: true, get: s => s.push(s.pop() + s.pop()) },
  { name: 'SUB', params: 2, returns: true, get: s => { const a = s.pop(), b = s.pop(); s.push(a - b) } },
  { name: 'MUL', params: 2, returns: true, get: s => s.push(s.pop() * s.pop()) },
  { name: 'EQ', params: 2, returns: true, get: s => s.push(s.pop() === s.pop() ? 1 : 0) },
  { name: 'N', params: 1, returns: true, get: s => s.push(Math.floor(s.pop() * 16384 / 120)) },
  { name: 'X', params: 0, returns: true, get: s => s.push(vars.X), set: s => { vars.X = s.pop() } },
  { name: 'Y', params: 0, returns: true, get: s => s.push(vars.Y), set: s => { vars.Y = s.pop() } },
  { name: 'I', params: 0, returns: true, get: s => s.push(vars.I), set: s => { vars.I = s.pop() } },
  { name: 'CV', params: 1, returns: true, get: s => s.push(outputs.cv[s.pop() - 1]),
    set: s => { const ch = s.pop(); outputs.cv[ch - 1] = s.pop() } },
  { name: 'TR.P', params: 1, returns: false, get: s => { outputs.pulses.push(s.pop()) } },
]
// a mod gets the stack and the POST command (what comes after the colon), and decides how to run it
const MODS = [
  { name: 'IF', params: 1, func: (s, post) => { if (s.pop() !== 0) process(post) } },
  { name: 'ELSE', params: 0 },
  { name: 'EVERY', params: 1 },
  { name: 'L', params: 2, func: (s, post) => { const a = s.pop(), b = s.pop(); for (let i = a; i <= b; i++) { vars.I = i; process(post) } } },
  { name: 'DEL', params: 1 },
]
`;
const PROCESS_HEAD = J`// the words after the colon, as a command of their own
function postOf(c) {
  return { error: 'OK', length: c.length - c.separator - 1, separator: -1, data: c.data.slice(c.separator + 1) }
}

// run a compiled command. No text, no checks: validate already said yes
function process(c) {
  const end = c.separator === -1 ? c.length : c.separator      // with a mod, only the part before the colon runs here
  let stack = []
  let start = 0
  for (let k = 0; k <= end; k++) {
    if (k < end && c.data[k].tag !== 'SUB_SEP') continue        // walk on to the next ';' (or the end)
    stack = []
    for (let idx = k - 1; idx >= start; idx--) {                // one sub-command, right to left
      const w = c.data[idx]
`;
const PROCESS_TODO = J`      // your turn:
      //   a NUMBER: push w.value
      //   an OP:    op = TABLE[w.value]. If idx === start and it has a set and the stack holds at least
      //             op.params + 1 values: op.set(stack). Otherwise: op.get(stack)
      //   a MOD:    MODS[w.value].func(stack, postOf(c))
`;
const PROCESS_BODY = J`      if (w.tag === 'NUMBER') stack.push(w.value)
      else if (w.tag === 'OP') {
        const op = TABLE[w.value]
        if (idx === start && op.set && stack.length >= op.params + 1) op.set(stack)
        else op.get(stack)
      } else if (w.tag === 'MOD') MODS[w.value].func(stack, postOf(c))
`;
const PROCESS_TAIL = J`    }
    start = k + 1
  }
  return stack.length ? stack.pop() : undefined
}
`;
const PROCESS_SHOW = J`
const scriptOne = ['X ADD X 1', 'IF EQ X 3: CV 1 N 7; TR.P 1', 'L 1 4: TR.P I'].map(compile)     // compiled once...
for (let k = 0; k < 3; k++) for (const c of scriptOne) process(c)                              // ...run as often as you like
print('X is', vars.X, ' CV 1 is', outputs.cv[0], ' pulses:', outputs.pulses.join(' '))
`;
const RUN_LINES = ['ADD 2 3', 'X 5', 'X', 'Y MUL X 2; CV 1 N 7', 'CV 1', 'TR.P 1; TR.P 2', 'IF EQ X 5: TR.P 3', 'IF EQ X 6: TR.P 4', 'L 1 4: CV I MUL I 100', 'SUB 10 3', 'Y'];

const C_VALIDATE_START = J`#include <stdio.h>
#include <stdint.h>
#include <stdbool.h>

#define COMMAND_MAX_LENGTH 16
enum { NUMBER, OP, MOD, PRE_SEP, SUB_SEP };

typedef struct { uint8_t tag; int16_t value; } word_t;        // one word: what it is, and which
typedef struct {
  uint8_t length;
  int8_t separator;
  word_t data[COMMAND_MAX_LENGTH];
  bool comment;
} command_t;                                                  // one compiled line

typedef struct { const char *name; uint8_t params; bool returns; bool set; } op_t;
enum { ADD, MUL, X, CV, TR_P };
static const op_t ops[] = {
  { "ADD", 2, true, false }, { "MUL", 2, true, false }, { "X", 0, true, true },
  { "CV", 1, true, true }, { "TR.P", 1, false, false },
};

// walk right to left, counting the stack. 0 = OK, 1 = NOT ENOUGH PARAMS, 2 = TOO MANY PARAMS
int validate(const command_t *c) {
  int depth = 0;
  for (int idx = c->length - 1; idx >= 0; idx--) {
    const word_t *w = &c->data[idx];
    if (w->tag == NUMBER) depth++;
    else if (w->tag == OP) {
      const op_t *op = &ops[w->value];
      // your turn: take op->params off depth (below 0: return 1); add one if op->returns;
      // take one off if idx == 0 and op->set
    }
  }
  return depth > 1 ? 2 : 0;
}

int main(void) {
  static const command_t lines[] = {
    { 5, -1, { {OP, CV}, {NUMBER, 1}, {OP, MUL}, {OP, X}, {NUMBER, 2} } },     // CV 1 MUL X 2
    { 2, -1, { {OP, ADD}, {NUMBER, 1} } },                                      // ADD 1
    { 4, -1, { {OP, MUL}, {NUMBER, 2}, {NUMBER, 3}, {NUMBER, 4} } },            // MUL 2 3 4
    { 2, -1, { {OP, X}, {NUMBER, 5} } },                                        // X 5
    { 3, -1, { {OP, X}, {NUMBER, 5}, {NUMBER, 6} } },                           // X 5 6
  };
  const char *message[] = { "OK", "NOT ENOUGH PARAMS", "TOO MANY PARAMS" };
  for (int k = 0; k < 5; k++) printf("%s\n", message[validate(&lines[k])]);
  printf("one command: %d bytes\n", (int)sizeof(command_t));
  printf("64 delay slots: %d bytes\n", (int)(64 * sizeof(command_t)));
  return 0;
}
`;
const C_VALIDATE = C_VALIDATE_START.replace(J`      // your turn: take op->params off depth (below 0: return 1); add one if op->returns;
      // take one off if idx == 0 and op->set
`, J`      depth -= op->params;
      if (depth < 0) return 1;
      if (op->returns) depth++;
      if (idx == 0 && op->set) depth--;
`);
const C_VALIDATE_OUT = 'OK\nNOT ENOUGH PARAMS\nTOO MANY PARAMS\nOK\nTOO MANY PARAMS\none command: 68 bytes\n64 delay slots: 4352 bytes\n';

const refChecks = lines => fns => {
  const m = F.machine();
  return lines.map(l => eq(`check('${l}')`, () => [fns.check(l), m.check(l)]));
};

const parser = {
  id: 'parser', title: 'a parser that says no', minutes: 24, bench: 'lab',
  chapter: 'the whole firmware', chapterNote: 'from a line of text to bytes in flash: every part a script-language firmware is made of',
  blurb: 'compile a line once, refuse it before it can run, and say why in words a musician can read',
  steps: [
    {
      say: `<p>Your interpreter from the first chapter reads text every time a script runs, and finds mistakes
        <i>while</i> running. On a module that's backwards twice. A script runs from a trigger, mid-set, with nobody
        looking at the screen: there is no good moment to discover that line 4 was nonsense. And reading text is the
        slow part.</p>
        <p>So the Teletype splits the work in three, and so will your firmware (the names are the real functions in
        <code>src/teletype.c</code>):</p>
        <ul><li><code>parse</code>: text to a <b>compiled command</b>, once, when enter is pressed.</li>
        <li><code>validate</code>: walk the compiled command and <b>refuse</b> it if it could ever go wrong.</li>
        <li><code>process_command</code>: run it. No text, no checks, thousands of times.</li></ul>
        <p>A refusal is a number from a list (an <code>enum</code> called <code>error_t</code>), and
        <code>tele_error()</code> turns it into the words you have seen on the module:
        <code>UNKNOWN WORD</code>, <code>COMMAND TOO LONG</code>, <code>NOT ENOUGH PARAMS</code>,
        <code>TOO MANY PARAMS</code>, <code>MOD NOT ALLOWED HERE</code>, <code>NEED PRE SEPARATOR</code>,
        <code>MOVE LEFT</code>. Thirteen in all. In this lesson you write the machine behind them.</p>`,
      quiz: { q: 'Why refuse a bad line at the enter key instead of when it runs?', options: ['a script runs with nobody watching: a line that can fail must never get into one', 'checking is slower when a script runs', 'the screen is too small for messages at run time'], answer: 0,
        why: 'Both other answers have some truth, but this is the reason. A line that got past the enter key is a promise: it will run, every time, without an error.',
        wrong: { 1: 'True, but speed is the smaller half. Think of a trigger arriving at 3 in the morning.', 2: 'The screen has a whole row for messages. The trouble is who would read it.' } },
    },
    {
      say: `<p>First, <b>compile</b>. Each word becomes a pair: a <b>tag</b> saying what kind of word it is, and a
        <b>value</b>. In C:</p>
        <pre>typedef enum { NUMBER, XNUMBER, BNUMBER, RNUMBER, OP, MOD, PRE_SEP, SUB_SEP } tele_word_t;
typedef struct { tele_word_t tag; int16_t value; } tele_data_t;</pre>
        <p>For a NUMBER the value is the number. For an OP it is the op's <b>place in the op table</b>: the real table
        has 958 rows, and <code>ADD</code> is whichever row it sits in. Running a command later is then
        <code>tele_ops[value]</code>: one step into an array, no spelling compared. <code>PRE_SEP</code> is the colon,
        <code>SUB_SEP</code> the semicolon.</p>
        <p><code>list.findIndex(f)</code> gives the place of the first item <code>f</code> says yes to, or -1. The
        starter has done that for both tables: <code>op</code> and <code>mod</code>.</p>`,
      task: `Finish <code>compile</code>: tag ops and mods, and give back an error for a word in neither table.`,
      code: TABLE_PLAIN + '\n' + WORDS + '\n' + COMPILE_TODO + COMPILE_SHOW,
      probe: fns => need(fns, 'compile') || (() => {
        const m = F.machine();
        return ['CV 1 N 7', 'x 5', 'IF EQ X 3: TR.P 1; TR.P 2', 'L 1 4: CV I N I', 'CV 1 FOO', '-3', 'ADD 1 2 3 4 5 6 7 8 9 10 11 12 13 14 15 16']
          .map(l => eq(`compile('${l}')`, () => [fns.compile(l), m.compile(l)]));
      })(),
      check: passes,
      hints: ['<code>else if (op &gt;= 0) data.push({ tag: \'OP\', value: op })</code>, and the same with <code>mod</code> and <code>\'MOD\'</code>.', 'Last: <code>else return { error: \'UNKNOWN WORD: \' + w }</code>'],
      solution: PARSER + COMPILE_SHOW,
    },
    {
      say: `<p>Now <b>validate</b>: the same right-to-left walk as running, but <i>counting</i> instead of calculating.
        A number would push one value: depth + 1. An op takes its <code>params</code> off and, if it
        <code>returns</code>, puts one back. If depth would ever go below 0, some op ran out of arguments:
        <code>NOT ENOUGH PARAMS</code>. If more than one value is left at the end, something was never used:
        <code>TOO MANY PARAMS</code>.</p>
        <p>Two rules about <b>first position</b> (the first word of a command, or right after a <code>;</code> or
        <code>:</code>). An op that gives nothing back, like <code>TR.P</code>, may only stand there: anywhere else,
        whoever is to its left would wait for a value that never comes. Teletype's message for that is
        <code>MOVE LEFT</code>. And an op with a <code>set</code> may swallow one extra value there, to write it:
        that's <code>X 5</code>.</p>
        <p>The screen shows the message, a colon, and the name of the word that caused it:
        <code>NOT ENOUGH PARAMS: ADD</code>.</p>`,
      task: `Fill in the four rules for an OP in <code>validate</code>.`,
      code: PARSER + '\n' + VALIDATE_OPS_TODO + CHECK + showLines(OPS_LINES),
      probe: fns => need(fns, 'validate', 'check') || refChecks([...OPS_LINES, 'X', 'TR.P 1; TR.P 2', 'CV 1', 'CV 1 2 3', 'X 1; ADD 2', 'N', 'MUL ADD 1 2 SUB 4 3', 'TR.P'])(fns),
      check: passes,
      hints: ['<code>if (!first &amp;&amp; !op.returns) return \'MOVE LEFT: \' + op.name</code>', '<code>depth = depth - op.params</code>, then <code>if (depth &lt; 0) return \'NOT ENOUGH PARAMS: \' + op.name</code>', '<code>if (op.returns) depth++</code> and <code>if (first &amp;&amp; op.set) depth--</code>'],
      solution: PARSER + '\n' + VALIDATE_OPS + CHECK + showLines(OPS_LINES),
    },
    {
      say: `<p>Mods have stricter manners. A mod must be the <b>first word of the line</b>, the line must have a
        <b>colon</b>, and what sits between the mod and the colon must leave <b>exactly</b> as many values as the mod
        takes: <code>IF</code> one, <code>L</code> two, <code>ELSE</code> none.</p>
        <p>That first rule is why <code>EVERY 2: IF X: TR.P 1</code> is refused: mods can't nest, because a command
        has room for one separator position (<code>int8_t separator</code>) and a mod is handed one post command.
        A limit in a struct became a rule of the language. Yours will have rules like that too: decide them, then
        say them clearly in the error.</p>
        <p>The colon's own rules are written for you (one colon only, and only after a mod).</p>`,
      task: `Write the mod's four refusals, in the order the comments give.`,
      code: PARSER + '\n' + VALIDATE_TODO + CHECK + showLines(MOD_LINES),
      probe: fns => need(fns, 'validate', 'check') || refChecks([...MOD_LINES, 'L 1 4: TR.P I', 'ELSE: X 0', 'X IF 1', 'IF: TR.P 1', 'X 1: Y 2', 'IF 1: X 1: Y 2', 'IF 1; X 2: Y 3', 'EVERY 4: TR.P 1; CV 1 N 7', 'DEL 100: TR.P 2', 'ADD 1'])(fns),
      check: passes,
      hints: ['<code>if (idx !== 0) return \'MOD NOT ALLOWED HERE: \' + mod.name</code>', '<code>if (c.separator === -1) return \'NEED PRE SEPARATOR: \' + mod.name</code>', '<code>if (depth &lt; mod.params) return \'NOT ENOUGH PARAMS: \' + mod.name</code>, then the same with <code>&gt;</code> and TOO MANY.'],
      solution: PARSER + '\n' + VALIDATE + CHECK + showLines(MOD_LINES),
    },
    {
      quiz: { q: 'A line passed validate. Which of these can still happen when it runs?', options: ['an op finds too few values on the stack', '<code>DIV 7 X</code> meets an X of 0, or <code>CV 9 0</code> names an output that doesn\'t exist', 'a word turns out not to be in the table'], answer: 1,
        why: 'Validate checks the SHAPE of a line (how many values go where). It can\'t know the VALUES: they come from knobs and variables later. So every op must cope with every value: DIV by 0 gives 0, a pattern number is squeezed into 0 to 3 (normalise_pn). In firmware, an op never fails. That is half of the promise; validate is the other half.',
        wrong: { 0: 'That\'s exactly what the depth count rules out, for every run, forever.', 2: 'Unknown words were refused at compile: the command only holds table numbers.' } },
    },
    {
      say: `<p>The reward. <code>process</code> runs a compiled command and contains <b>no checks at all</b>: it
        trusts validate. The table rows now carry functions that work on the stack directly, the way the C does:</p>
        <pre>static void op_ADD_get(..., command_state_t *cs) {
    cs_push(cs, cs_pop(cs) + cs_pop(cs));
}</pre>
        <p>The get-or-set rule you know from the first chapter is here in its real form. And a mod is a function that
        receives the <b>post command</b> (the words after the colon) and decides how often to run it:
        <code>IF</code> once or never, <code>L</code> in a loop. <code>DEL</code> will park it for later, in the next
        lesson.</p>
        <p>The check hands your <code>process</code> commands that were compiled elsewhere: there is no text in
        them to fall back on.</p>`,
      task: `Write the inner walk of <code>process</code>: numbers, ops (get or set), and mods.`,
      code: TABLE_RUN + '\n' + WORDS + '\n' + COMPILE + '\n' + PROCESS_HEAD + PROCESS_TODO + PROCESS_TAIL + PROCESS_SHOW,
      probe: fns => need(fns, 'process', 'vars', 'outputs') || (() => {
        const m = F.machine();
        let got;
        try {
          Object.assign(fns.vars, { X: 0, Y: 0, I: 0 }); fns.outputs.cv.fill(0); fns.outputs.pulses.length = 0;
          got = RUN_LINES.map(l => fns.process(m.compile(l)));
        } catch (e) { return [{ name: 'the commands run', ok: false, why: 'It broke: ' + esc(e.message) }]; }
        const want = RUN_LINES.map(l => m.process(m.compile(l)));
        const norm = a => a.map(v => (v === undefined ? null : v));
        return [
          eq(RUN_LINES.slice(0, 5).join(' / ') + ' ...: what each leaves', () => [norm(got), norm(want)]),
          eq('the variables afterwards', () => [fns.vars, m.vars]),
          eq('outputs.cv', () => [fns.outputs.cv, m.outputs.cv]),
          eq('outputs.pulses', () => [fns.outputs.pulses, m.outputs.pulses])];
      })(),
      check: passes,
      hints: ['<code>if (w.tag === \'NUMBER\') stack.push(w.value)</code>', '<code>else if (w.tag === \'OP\') { const op = TABLE[w.value]; if (idx === start &amp;&amp; op.set &amp;&amp; stack.length &gt;= op.params + 1) op.set(stack); else op.get(stack) }</code>', '<code>else if (w.tag === \'MOD\') MODS[w.value].func(stack, postOf(c))</code>'],
      solution: TABLE_RUN + '\n' + WORDS + '\n' + COMPILE + '\n' + PROCESS_HEAD + PROCESS_BODY + PROCESS_TAIL + PROCESS_SHOW,
    },
    {
      bench: 'c', lang: 'c',
      say: `<p>The same thing as the module holds it. In C a compiled line is a struct of fixed size, and
        <code>validate</code> takes a pointer to one (<code>c-&gt;length</code> reads a field through a pointer;
        <code>&amp;c-&gt;data[idx]</code> is the address of one word).</p>
        <p>The program prints <code>sizeof(command_t)</code>, and that number runs the whole memory budget. In your
        Orca Seaflake build's map file the scene state is <b>18,624 bytes</b> of the chip's 96 KB of RAM
        (<code>.bss.scene_state 0x48c0</code>): scripts of six commands each, and <b>64 delay slots</b> that each hold
        a whole compiled command.</p>
        <p>(The real <code>tele_data_t</code> uses an enum for the tag; the firmware is built with
        <code>-fshort-enums</code>, which makes that enum one byte, as the <code>uint8_t</code> here is.)</p>`,
      task: `Fill in the op's depth rules in C. Then read the last two lines it prints.`,
      code: C_VALIDATE_START,
      probe: cOut(C_VALIDATE_OUT, 'five verdicts, and the size of a command'),
      check: passes,
      hints: ['<code>depth -= op-&gt;params; if (depth &lt; 0) return 1;</code>', '<code>if (op-&gt;returns) depth++;</code> and <code>if (idx == 0 &amp;&amp; op-&gt;set) depth--;</code>'],
      solution: C_VALIDATE,
    },
  ],
  outro: `Compile once, refuse early, run without checks. Open <code>src/teletype.c</code> in your Seaflake fork and read <code>validate</code> and <code>process_command</code>: you have now written both.`,
};

// ================================================================== 2. time

const TIMERS = J`// libavr32's soft timers: any number of timers from one hardware interrupt.
// timers is a list of { name, ticks, remain }; post(name) queues that timer's event.
// The hardware timer's interrupt calls this once every millisecond.
function processTimers(timers, post) {
  for (const t of timers) {
    t.remain = t.remain - 1
    if (t.remain === 0) {
      t.remain = t.ticks
      post(t.name)
    }
  }
}
`;
const TIMERS_TODO = TIMERS.replace(J`    t.remain = t.remain - 1
    if (t.remain === 0) {
      t.remain = t.ticks
      post(t.name)
    }
`, J`    // count t.remain down by one. At 0: load it again from t.ticks, and post(t.name)
`);
const TIMERS_SHOW = J`
const timers = [
  { name: 'clock', ticks: 10, remain: 10 },      // runs tele_tick: the delays
  { name: 'cv', ticks: 6, remain: 6 },           // moves slewing CVs
  { name: 'screen', ticks: 63, remain: 63 },     // redraws what changed
  { name: 'metro', ticks: 250, remain: 250 },    // M 250
]
const seen = {}
for (let ms = 1; ms <= 1000; ms++) processTimers(timers, name => { seen[name] = (seen[name] || 0) + 1 })
print('events in one second:', seen)
`;
const DELAY_HEAD = J`const DELAY_SIZE = 64
// the delay slots. time 0 means: this slot is empty
const delay = { time: new Array(DELAY_SIZE).fill(0), cmd: new Array(DELAY_SIZE).fill(null), count: 0 }
`;
const DEL_ADD = J`
// DEL ms: cmd -> park cmd in the first empty slot. false when all 64 are taken
function delAdd(ms, cmd) {
  let i = 0
  while (i < DELAY_SIZE && delay.time[i] !== 0) i++
  if (i === DELAY_SIZE) return false
  if (ms < 1) ms = 1
  delay.time[i] = ms
  delay.cmd[i] = cmd
  delay.count = delay.count + 1
  return true
}
`;
const DEL_ADD_TODO = J`
// DEL ms: cmd -> park cmd in the first empty slot. false when all 64 are taken
function delAdd(ms, cmd) {
  let i = 0
  while (i < DELAY_SIZE && delay.time[i] !== 0) i++            // walk to the first empty slot
  // your turn: no slot (i reached DELAY_SIZE)? return false.
  // a time below 1 becomes 1 (0 would mean "empty"). Store the time and the command, count it, return true
}
`;
const DEL_TICK_NAIVE = J`
// called from the clock event, with the milliseconds gone by since last time (10 on the module)
function delTick(elapsed, run) {
  for (let i = 0; i < DELAY_SIZE; i++) {
    if (delay.time[i] === 0) continue
    delay.time[i] = delay.time[i] - elapsed
    if (delay.time[i] <= 0) {
      run(delay.cmd[i])
      delay.time[i] = 0
      delay.count = delay.count - 1
    }
  }
}
`;
const DEL_TICK_TODO = J`
// called from the clock event, with the milliseconds gone by since last time (10 on the module)
function delTick(elapsed, run) {
  for (let i = 0; i < DELAY_SIZE; i++) {
    if (delay.time[i] === 0) continue
    // your turn: take elapsed off this slot's time. At 0 or below: run(delay.cmd[i]),
    // then empty the slot (time 0) and count it out
  }
}
`;
const DEL_TICK = DEL_TICK_NAIVE.replace('      run(delay.cmd[i])\n', '      delay.time[i] = 1          // still taken while its command runs\n      run(delay.cmd[i])\n');
const DEL_SHOW = J`
for (const ms of [25, 100, 5]) delAdd(ms, 'DEL ' + ms)
for (let t = 10; t <= 120; t += 10) delTick(10, cmd => print(cmd, 'ran at', t, 'ms'))
`;
const ECHO_SHOW = J`
// an echo: every time it runs, it parks itself again
let echoes = 0
function echo() {
  echoes = echoes + 1
  delAdd(100, echo)
}
delAdd(100, echo)
for (let t = 10; t <= 1000; t += 10) delTick(10, cmd => cmd())
print('echoes in one second:', echoes, '(should be 10)   slots in use:', delay.count, '(should be 1)')
`;
const LOAD_HEAD = J`
const MAX_EVENTS = 40          // libavr32's queue has 40 places and keeps one empty: 39 events can wait

// run the firmware for ms milliseconds. cost says how long each kind of event keeps the main loop busy
function underLoad(ms, timers, cost) {
  const queue = []
  const stats = { handled: 0, dropped: 0, worstLate: 0 }
  let busyUntil = 0
  for (let t = 1; t <= ms; t++) {
    // the interrupt: always on time, and all it does is post
    processTimers(timers, name => {
      if (queue.length >= MAX_EVENTS - 1) stats.dropped++
      else queue.push({ name, t })
    })
`;
const LOAD_TODO = J`    // the main loop. your turn: while it is free (t >= busyUntil) and something waits (queue.length > 0):
    //   take the first event (queue.shift()), count it in stats.handled,
    //   keep the worst lateness (t - e.t) in stats.worstLate,
    //   and be busy until t + (cost[e.name] || 0)
`;
const LOAD_BODY = J`    while (t >= busyUntil && queue.length > 0) {
      const e = queue.shift()
      stats.handled++
      if (t - e.t > stats.worstLate) stats.worstLate = t - e.t
      busyUntil = t + (cost[e.name] || 0)
    }
`;
const LOAD_TAIL = J`  }
  return stats
}

const fresh = m => [{ name: 'clock', ticks: 10, remain: 10 }, { name: 'metro', ticks: m, remain: m }]
print('M 250, a 2 ms script: ', underLoad(10000, fresh(250), { metro: 2 }))
print('M 25, a 12 ms script: ', underLoad(10000, fresh(25), { metro: 12 }))
print('M 25, a 30 ms script: ', underLoad(10000, fresh(25), { metro: 30 }))
`;
const resetDelay = fns => { fns.delay.time.fill(0); fns.delay.cmd.fill(null); fns.delay.count = 0; };
function echoRun(add, tick, gap) {
  let n = 0;
  const echo = () => { n++; add(gap, echo); };
  add(gap, echo);
  for (let t = 10; t <= 1000; t += 10) tick(10, c => c());
  return n;
}

const time = {
  id: 'time', title: 'time inside firmware', minutes: 24, bench: 'lab',
  blurb: 'soft timers, the 64 delay slots, and what happens when a script takes too long',
  steps: [
    {
      say: `<p>The chip has one hardware timer set to interrupt <b>once a millisecond</b>. Its handler, in libavr32's
        <code>init_teletype.c</code>, is five lines: count a tick, call <code>process_timers()</code>.</p>
        <p>Everything else is <b>soft timers</b>: a list of count-downs that the one real timer moves. Each has
        <code>ticks</code> (its period) and <code>ticksRemain</code>. The Teletype's <code>main.c</code> starts these,
        among others:</p>
        <pre>timer_add(&amp;clockTimer, RATE_CLOCK, ...);    // 10 ms: runs tele_tick, the delays
timer_add(&amp;cvTimer, RATE_CV, ...);          //  6 ms: moves slewing CVs
timer_add(&amp;keyTimer, 71, ...);
timer_add(&amp;adcTimer, 61, ...);              // reads the knob and the IN jack
timer_add(&amp;refreshTimer, 63, ...);          // redraws the screen</pre>
        <p>and the metronome is one more, with <code>ticks</code> set from <code>M</code>. When a count-down reaches
        0 its callback runs, <i>inside the interrupt</i>, and nearly every callback is one line: post an event.</p>`,
      quiz: { q: 'The screen timer fires 15 times a second (every 63 ms). Why not redraw inside the timer callback?', options: ['the callback runs inside the interrupt: while it draws, the next millisecond tick (and every trigger) would have to wait', 'the screen can\'t be reached from a callback', 'it would use too much flash'], answer: 0,
        why: 'Drawing takes far longer than a millisecond. The callback posts kEventScreenRefresh and returns; the main loop draws when it gets there. Time stays honest because the interrupt does almost nothing.' },
    },
    {
      say: `<p>Write the heart of it. For each timer: one off <code>remain</code>; at zero, reload from
        <code>ticks</code> and post. That's the whole of <code>process_timers</code>.</p>
        <p>Notice what "reload from ticks" means for <code>M</code>. Setting M only changes <code>ticks</code>
        (<code>metroTimer.ticks = metro_time</code>): the count in progress runs out first. That's why
        <code>M.RESET</code> exists. Your version will behave the same without trying.</p>`,
      task: `Finish <code>processTimers</code>.`,
      code: TIMERS_TODO + TIMERS_SHOW,
      probe: fns => need(fns, 'processTimers') || (() => {
        const mk = () => [{ name: 'clock', ticks: 10, remain: 10 }, { name: 'cv', ticks: 6, remain: 6 }, { name: 'metro', ticks: 250, remain: 250 }];
        const log = f => { const ts = mk(), out = []; for (let t = 1; t <= 1200; t++) { if (t === 300) ts[2].ticks = 100; f(ts, n => out.push(t + ' ' + n)); } return out; };
        const count = (l, n) => l.filter(x => x.endsWith(' ' + n)).length;
        let mine; try { mine = log(fns.processTimers); } catch (e) { return [{ name: 'it runs', ok: false, why: 'It broke: ' + esc(e.message) }]; }
        const ref = log(F.processTimers);
        return [
          eq('clock events in 1200 ms', () => [count(mine, 'clock'), count(ref, 'clock')]),
          eq('cv events in 1200 ms', () => [count(mine, 'cv'), count(ref, 'cv')]),
          eq('metro times, with M set from 250 to 100 at 300 ms', () => [mine.filter(x => x.endsWith('metro')).map(x => parseInt(x, 10)), ref.filter(x => x.endsWith('metro')).map(x => parseInt(x, 10))]),
          eq('every event, in order', () => [mine.join(','), ref.join(',')])];
      })(),
      check: passes,
      hints: ['<code>t.remain = t.remain - 1</code>', '<code>if (t.remain === 0) { t.remain = t.ticks; post(t.name) }</code>'],
      solution: TIMERS + TIMERS_SHOW,
    },
    {
      say: `<p><code>DEL 250: TR.P 2</code> has to remember a command for later. No malloc, so: a fixed table of
        <code>DELAY_SIZE</code> = 64 <b>slots</b>. Each holds a time and a whole compiled command (the 68 bytes you
        measured). The firmware's convention: <b>time 0 means the slot is empty</b>, so no separate "in use" flag.</p>
        <p>Delays don't get a timer each. The 10 ms clock event calls <code>tele_tick(ss, 10)</code>, which walks
        all 64 slots and takes 10 off every one that is counting. So a delay is counted in <b>steps of 10 ms</b>:
        run this and see when <code>DEL 25</code> really fires.</p>
        <p>And when all 64 are taken? <code>delay_common_add</code> returns false and the command is dropped,
        silently. A full table is a decision you make in advance, not a crash.</p>`,
      task: `Finish <code>delAdd</code> and <code>delTick</code>.`,
      code: DELAY_HEAD + DEL_ADD_TODO + DEL_TICK_TODO + DEL_SHOW,
      probe: fns => need(fns, 'delAdd', 'delTick', 'delay') || (() => {
        const fire = (add, tick) => { const out = []; [[25, 'a'], [100, 'b'], [5, 'c'], [0, 'd']].forEach(([ms, c]) => add(ms, c)); for (let t = 10; t <= 120; t += 10) tick(10, c => out.push(c + '@' + t)); return out; };
        const ref = F.delays();
        const tests = [];
        tests.push(eq('DEL 25, 100, 5 and 0: when each runs', () => { resetDelay(fns); return [fire(fns.delAdd, fns.delTick), fire(ref.add, ref.tick)]; }));
        tests.push(eq('slots in use afterwards', () => [fns.delay.count, 0]));
        tests.push(that('64 delays fit, the 65th is refused', () => {
          resetDelay(fns);
          for (let k = 0; k < 64; k++) if (fns.delAdd(50, k) !== true) return `delAdd gave ${show(fns.delAdd(50, k))} for delay number ${k + 1}; it should be true.`;
          const v = fns.delAdd(50, 'x');
          return v === false ? true : `The 65th delAdd gave ${show(v)}; with every slot taken it should give false.`;
        }));
        tests.push(eq('and all 64 run, in slot order', () => { const out = []; for (let t = 10; t <= 50; t += 10) fns.delTick(10, c => out.push(c)); return [out, Array.from({ length: 64 }, (_, k) => k)]; }));
        return tests;
      })(),
      check: passes,
      hints: ['delAdd: <code>if (i === DELAY_SIZE) return false</code>, <code>if (ms &lt; 1) ms = 1</code>, then <code>delay.time[i] = ms; delay.cmd[i] = cmd; delay.count = delay.count + 1; return true</code>', 'delTick: <code>delay.time[i] = delay.time[i] - elapsed</code>, then <code>if (delay.time[i] &lt;= 0) { run(delay.cmd[i]); delay.time[i] = 0; delay.count = delay.count - 1 }</code>'],
      solution: DELAY_HEAD + DEL_ADD + DEL_TICK_NAIVE + DEL_SHOW,
    },
    {
      say: `<p><b>A bug hunt</b>, and a real one: it is issue #80 in the Teletype's history. Here is your delay table
        from the last step, and an <b>echo</b>: a delayed command that parks itself again each time it runs (on the
        module: <code>DEL 100: SCRIPT 1</code> inside script 1).</p>
        <p>It should echo ten times in a second. It echoes <b>once</b>, and the count of slots in use ends up wrong
        too. Change the 100 to 95 and it works. Why would 5 ms matter?</p>
        <p>Follow one slot through <code>delTick</code> by hand: what does its <code>time</code> say at the moment
        <code>run</code> is called, and what does <code>delAdd</code>, called from inside that run, make of it?</p>`,
      task: `Fix <code>delTick</code> so the echo keeps going (with 100 and with 95).`,
      code: DELAY_HEAD + DEL_ADD + DEL_TICK_NAIVE + ECHO_SHOW,
      probe: fns => need(fns, 'delAdd', 'delTick', 'delay') || [100, 95, 250].map(gap => that(`an echo of ${gap} ms keeps going for a second`, () => {
        resetDelay(fns);
        const n = echoRun(fns.delAdd, fns.delTick, gap), want = Math.floor(1000 / (Math.ceil(gap / 10) * 10));
        if (n < want || n > want + 1) return `It echoed ${n} time${n === 1 ? '' : 's'}; it should be ${want}.`;
        const used = fns.delay.time.filter(x => x !== 0).length;
        return fns.delay.count === used && used === 1 ? true : `It echoed, but afterwards delay.count is ${fns.delay.count} and ${used} slot${used === 1 ? ' is' : 's are'} really in use: both should be 1.`;
      })),
      check: passes,
      hints: ['100 is a multiple of 10, so the slot\'s time lands on exactly 0: and 0 means "empty". 95 goes to -5, which doesn\'t.', 'While the command runs, <code>delAdd</code> sees the slot as free and parks the new delay there. Then <code>delTick</code> carries on and wipes it: <code>delay.time[i] = 0</code>.', 'The Teletype\'s fix: mark the slot taken before running. <code>delay.time[i] = 1</code> just above <code>run(delay.cmd[i])</code>.'],
      solution: DELAY_HEAD + DEL_ADD + DEL_TICK + ECHO_SHOW,
    },
    {
      say: `<p>Now the question every firmware has to answer: <b>what if a script takes too long?</b></p>
        <p>The main loop takes one event, runs its handler <b>to the end</b>, then takes the next. Nothing interrupts
        a script except interrupts, and those only post. So while a long script runs, events pile up in the queue,
        which has room for 39. After that <code>event_post</code> returns false and the event is gone: a metro beat,
        or a clock tick (and then every <code>DEL</code> runs late).</p>
        <p>Build it and measure. <code>cost</code> says how many milliseconds a kind of event keeps the loop busy.
        A script full of II messages in a loop can cost tens of milliseconds, as you'll measure two lessons on.</p>`,
      task: `Write the main loop inside <code>underLoad</code>, then read the three results.`,
      code: TIMERS + LOAD_HEAD + LOAD_TODO + LOAD_TAIL,
      probe: fns => need(fns, 'underLoad') || [[250, 2], [25, 12], [25, 30], [50, 49]].map(([m, c]) =>
        eq(`underLoad(10000, M ${m} and the clock, a ${c} ms script)`, () => [
          fns.underLoad(10000, [{ name: 'clock', ticks: 10, remain: 10 }, { name: 'metro', ticks: m, remain: m }], { metro: c }),
          F.underLoad(10000, [{ name: 'clock', ticks: 10 }, { name: 'metro', ticks: m }], { metro: c })])),
      check: passes,
      hints: ['<code>while (t &gt;= busyUntil &amp;&amp; queue.length &gt; 0) {</code> ... <code>}</code>', 'Inside: <code>const e = queue.shift()</code>, <code>stats.handled++</code>, <code>if (t - e.t &gt; stats.worstLate) stats.worstLate = t - e.t</code>, <code>busyUntil = t + (cost[e.name] || 0)</code>'],
      solution: TIMERS + LOAD_HEAD + LOAD_BODY + LOAD_TAIL,
    },
    {
      say: `<p>Read your three results again. A 12 ms script on a 25 ms metro: nothing dropped, and nothing more than
        <b>7 ms</b> late. A 30 ms script on a 25 ms metro: <b>132 events dropped</b> in ten seconds, and one handled
        <b>345 ms</b> after it was due. A queue soaks up a burst. It cannot soak up a script that always takes longer
        than the gap between its triggers: that only fills the queue and then loses things.</p>
        <p>One more measured truth from the bug hunt: your fixed echo's gaps are 90 and 100 ms by turns. A delay
        parked from inside <code>delTick</code> can land in a slot the loop has yet to visit, and be counted down in
        the same pass. The module's loop has the same shape. Tick-counted time is honest to one tick, no better.</p>`,
      quiz: { q: 'M has 1 ms resolution; DEL has 10. Why doesn\'t the firmware just count delays every millisecond?', options: ['64 slots walked a thousand times a second, from an event posted every millisecond: the queue and the main loop would do little else', 'delays can\'t be shorter than 10 ms', 'the timer interrupt can\'t fire that often'], answer: 0,
        why: 'It could, and it would cost. The metro is ONE count-down, moved inside the interrupt, so it gets the full 1 ms. The delays are 64 count-downs moved in the main loop, so they get a slower clock. Precision is paid for in events; you choose where to spend.',
        wrong: { 1: 'DEL 1 is allowed (anything below 1 becomes 1). It just fires at the next 10 ms tick.', 2: 'It fires every millisecond already: that\'s what moves the soft timers.' } },
    },
  ],
  outro: `One hardware timer, a list of count-downs, 64 slots and a loop that finishes what it starts. In your fork, <code>seaflakeTimer_callback</code> is checked every millisecond and posts only when a frame is due: the same trade, made by you.`,
};

// ================================================================== 3. patterns

const PAT_HEAD = J`const PATTERN_LENGTH = 64

// one pattern as the firmware keeps it (scene_pattern_t): a play head, a length, a loop, and 64 values
function newPattern(values) {
  const val = new Array(PATTERN_LENGTH).fill(0)
  values.forEach((v, i) => { val[i] = v })
  return { idx: 0, len: values.length, wrap: 1, start: 0, end: 63, val }
}
`;
const NORM = J`
// make any index safe: negative ones count back from the end, too-big ones stop at 63
function normIdx(p, i) {
  if (i < 0) i = i < -p.len ? 0 : p.len + i
  if (i >= PATTERN_LENGTH) i = PATTERN_LENGTH - 1
  return i
}
`;
const NORM_TODO = J`
// make any index safe: negative ones count back from the end, too-big ones stop at 63
function normIdx(p, i) {
  // below 0: if it is below -p.len it becomes 0, otherwise p.len + i
  // 64 or more: 63
  return i
}
`;
const PGET = J`
function pGet(p, i) { return p.val[normIdx(p, i)] }           // P i
function pSet(p, i, v) { p.val[normIdx(p, i)] = v }           // P i v
`;
const PGET_SHOW = J`
const p = newPattern([0, 3, 7, 10, 12])
print('P 1:', pGet(p, 1), '  P -1:', pGet(p, -1), '  P -99:', pGet(p, -99), '  P 500:', pGet(p, 500))
`;
const PNEXT = J`
// P.NEXT: move the play head, THEN read
function pNext(p) {
  if (p.idx === p.len - 1 || p.idx === p.end) {
    if (p.wrap) p.idx = p.start
  } else {
    p.idx = p.idx + 1
  }
  if (p.idx > p.len || p.idx < 0 || p.idx >= PATTERN_LENGTH) p.idx = 0
  return p.val[p.idx]
}
`;
const PNEXT_TODO = J`
// P.NEXT: move the play head, THEN read
function pNext(p) {
  // 1. is the head at the last step (p.len - 1) or at p.end? then: if (p.wrap) it jumps to p.start (else it stays).
  //    anywhere else: it moves on by one
  // 2. a head that is now out of range (above p.len, below 0, or 64 and more) goes to 0
  return p.val[p.idx]
}
`;
const PNEXT_SHOW = J`
const p = newPattern([0, 3, 7, 10, 12])
const hear = n => { const out = []; for (let k = 0; k < n; k++) out.push(pNext(p)); return out.join(' ') }
print('plain:           ', hear(8))
p.start = 1; p.end = 3
print('start 1, end 3:  ', hear(8))
p.wrap = 0
print('wrap off:        ', hear(4))
`;
const MEM_HEAD = J`const P_WORDS = 5 + 64            // one pattern: idx, len, wrap, start, end, then 64 values. 69 words of 16 bits
const IDX = 0, LEN = 1, WRAP = 2, START = 3, END = 4, VAL = 5
const mem = new Int16Array(4 * P_WORDS)      // all four patterns in one row of memory
`;
const ADDR = J`
// where a field of pattern pn lives. For VAL, i picks which of the 64 values
function addr(pn, field, i = 0) {
  return pn * P_WORDS + field + i
}
`;
const ADDR_TODO = J`
// where a field of pattern pn lives. For VAL, i picks which of the 64 values
function addr(pn, field, i = 0) {
  return 0
}
`;
const MEM_REST = J`function peek(a) { return mem[a] }
function poke(a, v) { mem[a] = v }

// the tracker screen is this memory, drawn: four columns, a row per index
function tracker(rows) {
  let text = ''
  for (let y = 0; y < rows; y++) {
    text += [0, 1, 2, 3].map(pn => String(peek(addr(pn, VAL, y))).padStart(7)).join('') + '\n'
  }
  return text
}
`;
const MEM_SHOW = J`
poke(addr(0, LEN), 4); [0, 3, 7, 10].forEach((v, y) => poke(addr(0, VAL, y), v))
poke(addr(2, LEN), 2); poke(addr(2, VAL, 0), 1638); poke(addr(2, VAL, 1), -1638)
print(tracker(4))
print('pattern 2 begins at word', addr(2, IDX), ' the whole table is', mem.length * 2, 'bytes')
`;
const TURTLE_HEAD = J`
// the turtle: a cursor that walks the pattern table. x is the pattern (0 to 3), y the index (0 to 63)
const turtle = { x: 0, y: 0, mode: 'BUMP', fence: { x1: 0, y1: 0, x2: 3, y2: 63 } }

// a remainder that is never negative: mod(-1, 4) is 3 (JavaScript's % would say -1)
function mod(a, n) { return ((a % n) + n) % n }
`;
const TURTLE_MOVE = J`
// @MOVE dx dy. BUMP stops at the fence; WRAP comes back in at the other side
function turtleMove(t, dx, dy) {
  const f = t.fence
  const w = f.x2 - f.x1 + 1
  const h = f.y2 - f.y1 + 1
  if (t.mode === 'WRAP') {
    t.x = f.x1 + mod(t.x + dx - f.x1, w)
    t.y = f.y1 + mod(t.y + dy - f.y1, h)
  } else {
    t.x = Math.max(f.x1, Math.min(f.x2, t.x + dx))
    t.y = Math.max(f.y1, Math.min(f.y2, t.y + dy))
  }
  return t
}
`;
const TURTLE_MOVE_TODO = J`
// @MOVE dx dy. BUMP stops at the fence; WRAP comes back in at the other side
function turtleMove(t, dx, dy) {
  const f = t.fence
  const w = f.x2 - f.x1 + 1                 // how many columns the fence holds
  const h = f.y2 - f.y1 + 1                 // and how many rows
  // your turn.
  // WRAP (t.mode === 'WRAP'): t.x = f.x1 + mod(t.x + dx - f.x1, w), and y the same with f.y1 and h
  // otherwise (BUMP): t.x = t.x + dx, kept between f.x1 and f.x2 with Math.max and Math.min; y the same
  return t
}
`;
const TURTLE_REST = J`
function turtleGet(t) { return peek(addr(t.x, VAL, t.y)) }        // @
function turtleSet(t, v) { poke(addr(t.x, VAL, t.y), v) }         // @ v
`;
const TURTLE_SHOW = J`
turtle.fence = { x1: 0, y1: 0, x2: 3, y2: 3 }
turtle.mode = 'WRAP'
for (let k = 1; k <= 10; k++) { turtleSet(turtle, k); turtleMove(turtle, 1, 1) }      // a diagonal, round and round
print(tracker(4))
`;
const C_PNEXT_START = J`#include <stdio.h>
#include <stdint.h>

#define PATTERN_LENGTH 64
#define PATTERN_COUNT 4

typedef struct {
  int16_t idx;
  uint16_t len;
  uint16_t wrap;
  int16_t start;
  int16_t end;
  int16_t val[PATTERN_LENGTH];
} pattern_t;

static pattern_t patterns[PATTERN_COUNT];      // all of pattern memory: fixed, there from power-on

// P.NEXT: move the play head (obeying len, start, end and wrap), then read
int16_t p_next(pattern_t *p) {
  int16_t len = (int16_t)p->len;
  // your turn. at len - 1 or at p->end: if (p->wrap) p->idx = p->start;  otherwise: p->idx++;
  // then a head that is out of range (above len, below 0, PATTERN_LENGTH or more) goes to 0

  return p->val[p->idx];
}

int main(void) {
  pattern_t *p = &patterns[0];
  int16_t notes[] = { 0, 3, 7, 10, 12 };
  for (int i = 0; i < 5; i++) p->val[i] = notes[i];
  p->len = 5; p->wrap = 1; p->start = 0; p->end = 63;

  for (int k = 0; k < 8; k++) printf("%d ", p_next(p));
  printf("\n");
  p->start = 1; p->end = 3;
  for (int k = 0; k < 8; k++) printf("%d ", p_next(p));
  printf("\n");
  p->wrap = 0;
  for (int k = 0; k < 4; k++) printf("%d ", p_next(p));
  printf("\n");
  printf("pattern memory: %d bytes\n", (int)sizeof(patterns));
  return 0;
}
`;
const C_PNEXT = C_PNEXT_START.replace(J`  // your turn. at len - 1 or at p->end: if (p->wrap) p->idx = p->start;  otherwise: p->idx++;
  // then a head that is out of range (above len, below 0, PATTERN_LENGTH or more) goes to 0

`, J`  if (p->idx == len - 1 || p->idx == p->end) {
    if (p->wrap) p->idx = p->start;
  } else {
    p->idx++;
  }
  if (p->idx > len || p->idx < 0 || p->idx >= PATTERN_LENGTH) p->idx = 0;
`);
function pNextOut() {
  const p = F.newPattern([0, 3, 7, 10, 12]);
  const run = n => { let s = ''; for (let k = 0; k < n; k++) s += F.pNext(p) + ' '; return s + '\n'; };
  let out = run(8);
  p.start = 1; p.end = 3; out += run(8);
  p.wrap = 0; out += run(4);
  return out + 'pattern memory: 552 bytes\n';
}
const PAT_CASES = [
  { vals: [0, 3, 7, 10, 12] }, { vals: [0, 3, 7, 10, 12], start: 1, end: 3 }, { vals: [0, 3, 7, 10, 12], start: 1, end: 3, wrap: 0 },
  { vals: [5, 6, 7], wrap: 0 }, { vals: [] }, { vals: [1, 2, 3, 4], idx: 9 }, { vals: [1, 2, 3, 4, 5, 6], start: 4, end: 1 },
];
const patOf = (c, make) => Object.assign(make(c.vals), c.start !== undefined ? { start: c.start } : {}, c.end !== undefined ? { end: c.end } : {}, c.wrap !== undefined ? { wrap: c.wrap } : {}, c.idx !== undefined ? { idx: c.idx } : {});
const patName = c => `[${c.vals.join(' ')}]` + ['start', 'end', 'wrap', 'idx'].filter(k => c[k] !== undefined).map(k => ` ${k} ${c[k]}`).join('');

const patterns = {
  id: 'patterns', title: 'patterns: memory with a play head', minutes: 22, bench: 'lab',
  blurb: 'index, start, end and wrap; the tracker as plain memory; a turtle that walks it',
  steps: [
    {
      say: `<p>Scripts are the firmware's program. <b>Patterns</b> are its memory: four lists of 64 numbers that
        scripts read and write. Each pattern is one small struct:</p>
        <pre>typedef struct {
    int16_t idx;      // the play head
    uint16_t len;
    uint16_t wrap;
    int16_t start;
    int16_t end;
    int16_t val[PATTERN_LENGTH];     // 64 values
} scene_pattern_t;</pre>
        <p>You know <code>P 2</code> and <code>P -1</code> as a player. As the builder, look at what <code>P</code>
        must survive: the index is any 16-bit number a script cares to compute. An op can never fail (last lesson),
        so there is a <b>normalise</b> step in front of every array access. The real rule
        (<code>normalise_idx</code> in <code>src/ops/patterns.c</code>): a negative index counts back from the
        length, anything further back than the start becomes 0, anything past the array becomes 63.</p>`,
      task: `Write <code>normIdx</code>.`,
      code: PAT_HEAD + NORM_TODO + PGET + PGET_SHOW,
      probe: fns => need(fns, 'normIdx', 'pGet', 'pSet', 'newPattern') || (() => {
        const p = fns.newPattern([0, 3, 7, 10, 12]), r = F.newPattern([0, 3, 7, 10, 12]);
        return [
          ...[0, 4, -1, -5, -6, -99, 5, 63, 64, 500].map(i => eq(`normIdx(p, ${i}) with 5 values`, () => [fns.normIdx(p, i), F.normIdx(r, i)])),
          eq('pSet(p, -1, 99) writes the last of the five', () => { fns.pSet(p, -1, 99); return [p.val.slice(0, 5), [0, 3, 7, 10, 99]]; }),
          eq('pSet(p, 1000, 7) writes slot 63, not past the array', () => { fns.pSet(p, 1000, 7); return [[p.val.length, p.val[63]], [64, 7]]; })];
      })(),
      check: passes,
      hints: ['<code>if (i &lt; 0) i = i &lt; -p.len ? 0 : p.len + i</code>', '<code>if (i &gt;= PATTERN_LENGTH) i = PATTERN_LENGTH - 1</code>'],
      solution: PAT_HEAD + NORM + PGET + PGET_SHOW,
    },
    {
      say: `<p><code>P.NEXT</code> is a sequencer in one op, and all of its behaviour is four fields. The real rule
        (<code>p_next_inc_i</code>), in order:</p>
        <ul><li>If the head is at the last step (<code>len - 1</code>) <b>or</b> at <code>end</code>: with
        <code>wrap</code> on it jumps to <code>start</code>; with wrap off it stays put.</li>
        <li>Otherwise it moves on by one.</li>
        <li>Then a head that ended up out of range goes to 0.</li></ul>
        <p>Only then is the value read. So on a fresh pattern the first <code>P.NEXT</code> gives step 1, not step 0:
        the quirk every Teletype player has met, and now you can see it is one line's worth of order.</p>`,
      task: `Write <code>pNext</code>. The three printed lines should loop, loop inside 1 to 3, then stick.`,
      code: PAT_HEAD + NORM + PGET + PNEXT_TODO + PNEXT_SHOW,
      probe: fns => need(fns, 'pNext', 'newPattern') || PAT_CASES.map(c => eq(`ten P.NEXTs on ${patName(c)}`, () => {
        const a = patOf(c, fns.newPattern), b = patOf(c, F.newPattern), x = [], y = [];
        for (let k = 0; k < 10; k++) { x.push(fns.pNext(a)); y.push(F.pNext(b)); }
        return [x, y];
      })),
      check: passes,
      hints: ['<code>if (p.idx === p.len - 1 || p.idx === p.end) { if (p.wrap) p.idx = p.start } else { p.idx = p.idx + 1 }</code>', '<code>if (p.idx &gt; p.len || p.idx &lt; 0 || p.idx &gt;= PATTERN_LENGTH) p.idx = 0</code>'],
      solution: PAT_HEAD + NORM + PGET + PNEXT + PNEXT_SHOW,
    },
    {
      say: `<p>A JavaScript object can live anywhere. A C struct is <b>bytes in a row</b>, and four patterns are four
        structs in a row: 5 + 64 = 69 words of 16 bits each, 138 bytes, times four. Finding a field is arithmetic:
        which pattern, times the size of one, plus where the field sits inside.</p>
        <p>That arithmetic is all the compiler does when C says <code>ss-&gt;patterns[2].val[7]</code>. The
        Teletype even uses it on purpose: its plain variables share one pair of functions,
        <code>op_peek_i16</code> and <code>op_poke_i16</code>, and each op's table row carries the <b>offset</b> of
        its variable inside the scene state (<code>offsetof(scene_state_t, v)</code>).</p>
        <p>The <b>tracker</b> screen is this memory drawn as text: four columns, a row per index. No second copy,
        nothing to keep in step. <code>Int16Array</code> is JavaScript's version of a row of 16-bit words.</p>`,
      task: `Write <code>addr</code>: which word of <code>mem</code> holds a field of pattern <code>pn</code>.`,
      code: MEM_HEAD + ADDR_TODO + MEM_REST + MEM_SHOW,
      probe: fns => need(fns, 'addr', 'mem', 'tracker') || [
        eq('addr(0, IDX)', () => [fns.addr(0, 0), F.addr(0, 0)]),
        eq('addr(1, LEN)', () => [fns.addr(1, 1), F.addr(1, 1)]),
        eq('addr(2, END)', () => [fns.addr(2, 4), F.addr(2, 4)]),
        eq('addr(0, VAL, 7)', () => [fns.addr(0, 5, 7), F.addr(0, 5, 7)]),
        eq('addr(3, VAL, 63): the last word of all', () => [fns.addr(3, 5, 63), 275]),
        eq('the starter\'s pokes landed: pattern 2\'s length and second value', () => [[fns.mem[F.addr(2, 1)], fns.mem[F.addr(2, 5, 1)]], [2, -1638]]),
        eq('tracker(2)', () => [fns.tracker(2), '      0      0   1638      0\n      3      0  -1638      0\n'])],
      check: passes,
      hints: ['One pattern is <code>P_WORDS</code> words long, so pattern pn begins at <code>pn * P_WORDS</code>.', '<code>return pn * P_WORDS + field + i</code>'],
      solution: MEM_HEAD + ADDR + MEM_REST + MEM_SHOW,
    },
    {
      say: `<p>Once memory is a table, an index doesn't have to be one number. The Teletype's <b>turtle</b>
        (the <code>@</code> ops) is a cursor with an x and a y on the 4 by 64 pattern table: <code>@MOVE 1 0</code>
        steps a column right, <code>@</code> reads or writes what's under it.</p>
        <p>It lives inside a <b>fence</b> (a rectangle, by default the whole table), and its <b>mode</b> says what the
        fence does. <code>BUMP</code> (the default): stop at the edge. <code>WRAP</code>: come back in at the other
        side. There's a third, <code>BOUNCE</code>, that turns the turtle round.</p>
        <p>(The real turtle keeps its position in <b>fixed point</b>: <code>Q_BITS 9</code>, so 1.0 is 512. That lets
        <code>@SPEED</code> move it a fraction of a cell per step without floating-point numbers, which this chip has
        no hardware for. Whole steps, as here, give the same cells.)</p>`,
      task: `Write the two modes in <code>turtleMove</code>. The printed table should show a diagonal that wraps.`,
      code: MEM_HEAD + ADDR + MEM_REST + TURTLE_HEAD + TURTLE_MOVE_TODO + TURTLE_REST + TURTLE_SHOW,
      probe: fns => need(fns, 'turtleMove', 'turtleSet', 'turtleGet', 'mem') || (() => {
        const walk = (move, mode, fence, moves) => { const t = { x: fence.x1, y: fence.y1, mode, fence: { ...fence } }; return moves.map(([dx, dy]) => { move(t, dx, dy); return t.x + ',' + t.y; }); };
        const moves = [[1, 0], [1, 1], [5, 0], [0, 70], [-9, -3], [0, -200], [2, 2], [-1, 0], [3, 3]];
        const whole = { x1: 0, y1: 0, x2: 3, y2: 63 }, small = { x1: 1, y1: 2, x2: 2, y2: 5 };
        return [
          eq('BUMP on the whole table: where nine moves end up', () => [walk(fns.turtleMove, 'BUMP', whole, moves), walk(F.turtleMove, 'BUMP', whole, moves)]),
          eq('WRAP on the whole table', () => [walk(fns.turtleMove, 'WRAP', whole, moves), walk(F.turtleMove, 'WRAP', whole, moves)]),
          eq('BUMP inside a fence from 1,2 to 2,5', () => [walk(fns.turtleMove, 'BUMP', small, moves), walk(F.turtleMove, 'BUMP', small, moves)]),
          eq('WRAP inside that fence', () => [walk(fns.turtleMove, 'WRAP', small, moves), walk(F.turtleMove, 'WRAP', small, moves)]),
          eq('@ writes the word under the turtle', () => { fns.turtleSet({ x: 3, y: 9 }, 321); return [[fns.mem[F.addr(3, 5, 9)], fns.turtleGet({ x: 3, y: 9 })], [321, 321]]; })];
      })(),
      check: passes,
      hints: ['WRAP: <code>t.x = f.x1 + mod(t.x + dx - f.x1, w)</code> and <code>t.y = f.y1 + mod(t.y + dy - f.y1, h)</code>', 'BUMP: <code>t.x = Math.max(f.x1, Math.min(f.x2, t.x + dx))</code>, and y with <code>f.y1</code>, <code>f.y2</code>.'],
      solution: MEM_HEAD + ADDR + MEM_REST + TURTLE_HEAD + TURTLE_MOVE + TURTLE_REST + TURTLE_SHOW,
    },
    {
      quiz: { q: 'A script runs <code>P.NEXT</code> while the tracker is on screen. How does the screen find out the play head moved?', options: ['the op draws the tracker itself', 'the op sets a "dirty" flag (<code>tele_pattern_updated()</code>); the screen\'s own 63 ms timer redraws if the flag is up', 'the screen redraws everything 15 times a second regardless'], answer: 1,
        why: 'The op must stay fast and must not know about screens. It raises a flag and returns. The redraw happens later, once, however many times the flag was raised in between. You\'ll build exactly this flag in the last lesson.',
        wrong: { 0: 'Then a metro script at M 25 would draw the tracker 40 times a second, inside the script.', 2: 'A full redraw is 4096 bytes to the display each time. The firmware sends only what changed.' } },
    },
    {
      bench: 'c', lang: 'c',
      say: `<p>And in the module's language. <code>patterns</code> here is the real thing in miniature: a
        <code>static</code> array of structs, its size fixed when compiling, there from power-on to power-off.
        <code>p-&gt;idx</code> reads a field through a pointer, as before.</p>
        <p>One C trap is waiting in this exact function: <code>len</code> is <code>uint16_t</code> (it can't be
        negative), and with a length of 0, <code>len - 1</code> in unsigned 16-bit arithmetic would be 65535. The
        starter copies it into a signed <code>int16_t</code> first, as the firmware's own code does.</p>`,
      task: `Write <code>p_next</code> in C. The last line tells you what four patterns cost in RAM.`,
      code: C_PNEXT_START,
      probe: cOut(pNextOut(), 'three runs of P.NEXT, and the size of pattern memory'),
      check: passes,
      hints: ['<code>if (p-&gt;idx == len - 1 || p-&gt;idx == p-&gt;end) { if (p-&gt;wrap) p-&gt;idx = p-&gt;start; } else { p-&gt;idx++; }</code>', '<code>if (p-&gt;idx &gt; len || p-&gt;idx &lt; 0 || p-&gt;idx &gt;= PATTERN_LENGTH) p-&gt;idx = 0;</code>'],
      solution: C_PNEXT,
    },
  ],
  outro: `552 bytes, five fields and a rule for the edges: that's a tracker. Your Seaflake's 80 by 40 grid is the same idea with more cells, and <code>src/turtle.c</code> is forty lines you can now read.`,
};

// ================================================================== 4. interrupts

const CHIP = J`// ---- a pretend chip. An interrupt can strike wherever the code says irqPoint()
const chip = { enabled: true, strike: null }
function irqPoint() { if (chip.strike) chip.strike() }
function irqsPause() { const was = chip.enabled; chip.enabled = false; return was }
function irqsResume(was) { chip.enabled = was }
`;
const RING_HEAD = J`const MAX_EVENTS = 40
const sysEvents = new Array(MAX_EVENTS).fill(null)
let putIdx = 0        // where the newest event was put
let getIdx = 0        // where the last one was taken
`;
const RING = J`
// add an event; false when the queue is full
function eventPost(e) {
  let next = putIdx + 1
  if (next === MAX_EVENTS) next = 0                 // round the corner
  if (next === getIdx) return false
  putIdx = next
  sysEvents[putIdx] = e
  return true
}

// take the oldest event; null when there is none
function eventNext() {
  if (getIdx === putIdx) return null
  getIdx = getIdx + 1
  if (getIdx === MAX_EVENTS) getIdx = 0
  return sysEvents[getIdx]
}
`;
const RING_TODO = J`
// add an event; false when the queue is full
function eventPost(e) {
  let next = putIdx + 1
  if (next === MAX_EVENTS) next = 0                 // round the corner
  // your turn: if next has caught up with getIdx, the queue is full: return false.
  // otherwise move putIdx to next, store e there, and return true
}

// take the oldest event; null when there is none
function eventNext() {
  // your turn: it is empty when getIdx equals putIdx.
  // otherwise move getIdx on by one (round the corner, like above) and return what is there
}
`;
const RING_SHOW = J`
let kept = 0
for (let k = 1; k <= 45; k++) if (eventPost(k)) kept++
print('posted 45, kept', kept)
print('first out:', eventNext(), eventNext(), eventNext())
`;
const RACE_HEAD = J`
const SIZE = 40
const buf = new Array(SIZE).fill(null)
let head = 0, tail = 0, count = 0

// called by the trigger interrupt
function eventPost(e) {
  if (count === SIZE) return false
  buf[tail] = e
  tail = (tail + 1) % SIZE
  count = count + 1
  return true
}
`;
const RACE_NEXT_BAD = J`
// called by the main loop
function eventNext() {
  if (count === 0) return null
  const e = buf[head]
  head = (head + 1) % SIZE
  const c = count           // "count = count - 1" is three steps for a chip: load...
  irqPoint()                //    (an interrupt can land between them)
  count = c - 1             // ...subtract, store
  return e
}
`;
const RACE_NEXT = J`
// called by the main loop
function eventNext() {
  if (count === 0) return null
  const e = buf[head]
  head = (head + 1) % SIZE
  const was = irqsPause()   // a critical section: nothing can land in here
  const c = count
  irqPoint()
  count = c - 1
  irqsResume(was)
  return e
}
`;
const RACE_RIG = J`
// ---- the test rig: 2000 triggers, striking by a dice that falls the same way every run
let seed = 7
function dice() { seed = (seed * 16807) % 2147483647; return seed / 2147483647 }
let sent = 0, got = 0
chip.strike = () => {
  if (chip.enabled && sent < 2000 && dice() < 0.35) {
    chip.enabled = false                       // a handler runs with interrupts off
    if (eventPost(sent)) sent++
    chip.enabled = true
  }
}
for (let k = 0; k < 20000; k++) { if (eventNext() !== null) got++; irqPoint() }
chip.strike = null
print('triggers posted:', sent, '  handled:', got, '  lost:', sent - got)
`;
const CO_HEAD = J`
const queue = []                                       // the event queue (short form: 39 fit, as before)
function eventPost(e) { if (queue.length >= 39) return false; queue.push(e); return true }

const pending = [0, 0, 0, 0, 0, 0, 0, 0]               // edges counted on each trigger input, not handled yet
const waiting = [false, false, false, false, false, false, false, false]     // is an event for this input in the queue?
`;
const CO_BAD = J`
// the interrupt for trigger input n. As it stands: one event per edge, so a burst overflows the queue
function isrTrigger(n) {
  eventPost({ type: 'trigger', n })
  // your turn (replace the line above): count the edge in pending[n]. If no event is waiting for n, post one,
  // and keep what eventPost answered in waiting[n]: after a failed post, the next edge tries again
}

// the main loop took a trigger event for input n off the queue
function handleTrigger(n, runScript) {
  // your turn: put interrupts on hold around the three lines below, set waiting[n] back to false in there too,
  // and then run the script k times, not once
  const k = pending[n]
  irqPoint()
  pending[n] = 0
  runScript(n)
}
`;
const CO_GOOD = J`
// the interrupt for trigger input n: count the edge; one event at most per input waits in the queue
function isrTrigger(n) {
  pending[n] = pending[n] + 1
  if (!waiting[n]) waiting[n] = eventPost({ type: 'trigger', n })
}

// the main loop took a trigger event for input n off the queue
function handleTrigger(n, runScript) {
  const was = irqsPause()
  const k = pending[n]
  irqPoint()
  pending[n] = 0
  waiting[n] = false
  irqsResume(was)
  for (let i = 0; i < k; i++) runScript(n)
}
`;
const CO_SHOW = J`
// a burst: 200 edges on input 3 while the main loop is busy with something long
for (let k = 0; k < 200; k++) isrTrigger(3)
print('events waiting after the burst:', queue.length)
let runs = 0
while (queue.length > 0) handleTrigger(queue.shift().n, () => { runs++ })
print('script 3 ran', runs, 'times for 200 edges')
`;
const C_RING_START = J`#include <stdio.h>
#include <stdint.h>
#include <stdbool.h>

#define MAX_EVENTS 40
typedef struct { uint8_t type; int32_t data; } event_t;

// volatile: an interrupt changes these behind the main loop's back, so read them from memory every time
static volatile int putIdx = 0;
static volatile int getIdx = 0;
static volatile event_t sysEvents[MAX_EVENTS];

// on the chip these two switch interrupts off and back to how they were. On your Mac there are none
static uint8_t irqs_pause(void) { return 1; }
static void irqs_resume(uint8_t flags) { (void)flags; }

bool event_post(const event_t *e) {
  uint8_t flags = irqs_pause();
  bool ok = false;
  int next = putIdx + 1;
  if (next == MAX_EVENTS) next = 0;
  // your turn: if next isn't getIdx: move putIdx to next, copy e->type and e->data
  // into sysEvents[putIdx], and set ok
  irqs_resume(flags);
  return ok;
}

bool event_next(event_t *e) {
  uint8_t flags = irqs_pause();
  bool ok = false;
  // your turn: if getIdx isn't putIdx: move getIdx on by one (round the corner),
  // copy sysEvents[getIdx] into e->type and e->data, and set ok
  irqs_resume(flags);
  return ok;
}

int main(void) {
  int kept = 0;
  for (int k = 1; k <= 45; k++) { event_t e = { 1, k }; if (event_post(&e)) kept++; }
  printf("posted 45, kept %d\n", kept);
  event_t e;
  long sum = 0;
  for (int k = 0; k < 10; k++) if (event_next(&e)) sum += e.data;
  printf("first ten add up to %ld\n", sum);
  for (int k = 100; k < 110; k++) { event_t n = { 2, k }; event_post(&n); }      // these go round the corner
  int count = 0, last = 0;
  while (event_next(&e)) { count++; last = e.data; }
  printf("then %d more came out, the last was %d\n", count, last);
  printf("one event: %d bytes, the queue: %d bytes\n", (int)sizeof(event_t), (int)sizeof(sysEvents));
  return 0;
}
`;
const C_RING = C_RING_START.replace(J`  // your turn: if next isn't getIdx: move putIdx to next, copy e->type and e->data
  // into sysEvents[putIdx], and set ok
`, J`  if (next != getIdx) {
    putIdx = next;
    sysEvents[putIdx].type = e->type;
    sysEvents[putIdx].data = e->data;
    ok = true;
  }
`).replace(J`  // your turn: if getIdx isn't putIdx: move getIdx on by one (round the corner),
  // copy sysEvents[getIdx] into e->type and e->data, and set ok
`, J`  if (getIdx != putIdx) {
    int next = getIdx + 1;
    if (next == MAX_EVENTS) next = 0;
    getIdx = next;
    e->type = sysEvents[getIdx].type;
    e->data = sysEvents[getIdx].data;
    ok = true;
  }
`);
const C_RING_OUT = 'posted 45, kept 39\nfirst ten add up to 55\nthen 39 more came out, the last was 109\none event: 8 bytes, the queue: 320 bytes\n';

function raceTests(fns) {
  let r;
  try { r = F.raceRun(fns.chip, k => fns.eventPost(k), () => fns.eventNext()); }
  catch (e) { return [{ name: '2000 triggers through your queue', ok: false, why: 'It broke: ' + esc(e.message) }]; }
  const lost = r.posted.length - r.got.length;
  const order = r.got.every((v, i) => v === r.posted[i]);
  return [
    that(`${r.posted.length} triggers posted by interrupts: every one comes out`, () => (lost === 0 ? true : lost > 0 ? `${lost} never came out: posted ${r.posted.length}, handled ${r.got.length}.` : `More came out (${r.got.length}) than went in (${r.posted.length}): some event was handed out twice.`)),
    that('and in the order they went in', () => (order && lost === 0 ? true : 'They came out in a different order from the one they went in.')),
    that('the irqPoint() line is still in eventNext', () => (r.inside >= r.got.length ? true : 'Keep the <code>irqPoint()</code> line where it is: taking it out doesn\'t take the interrupt out of a real chip.')),
    that('interrupts are held off only for a moment', () => (r.longest <= 3 ? true : `Interrupts were off across ${r.longest} places where one wanted to strike. Pause round the count only, and resume straight after.`))];
}
function coTests(fns) {
  const reset = () => { fns.queue.length = 0; fns.pending.fill(0); fns.waiting.fill(false); fns.chip.enabled = true; fns.chip.strike = null; };
  const drain = runs => { let guard = 0; while (fns.queue.length > 0 && guard++ < 1000) { const e = fns.queue.shift(); if (e.type === 'trigger') fns.handleTrigger(e.n, n => { runs[n] = (runs[n] || 0) + 1; }); } };
  return [
    that('a burst of 200 edges on input 3 and 5 on input 1: two events wait, not 205', () => {
      reset(); for (let k = 0; k < 200; k++) fns.isrTrigger(3); for (let k = 0; k < 5; k++) fns.isrTrigger(1);
      return fns.queue.length <= 2 ? true : `${fns.queue.length} events are waiting. One per input is enough: the count is in pending.`;
    }),
    that('and then script 3 runs 200 times, script 1 five', () => {
      const runs = {}; drain(runs);
      return runs[3] === 200 && runs[1] === 5 ? true : `Script 3 ran ${runs[3] || 0} times (200 edges) and script 1 ran ${runs[1] || 0} (5 edges).`;
    }),
    that('edges that arrive while the queue is full are still counted, and handled once there is room', () => {
      reset(); for (let k = 0; k < 39; k++) fns.queue.push({ type: 'clock' });
      for (let k = 0; k < 3; k++) fns.isrTrigger(2);
      fns.queue.splice(0, 5); fns.isrTrigger(2);
      const runs = {}; drain(runs);
      return runs[2] === 4 ? true : `Four edges came in on input 2 (three while the queue was full); script 2 ran ${runs[2] || 0} time${runs[2] === 1 ? '' : 's'}. If the post failed, waiting[2] must stay false so the next edge tries again.`;
    }),
    that('an edge that lands while the count is being taken is not lost', () => {
      reset();
      const rand = F.rng(11); let edges = 0; const runs = {};
      const strike = () => { if (fns.chip.enabled && edges < 400 && rand() < 0.5) { fns.chip.enabled = false; fns.isrTrigger(4); edges++; fns.chip.enabled = true; } };
      fns.chip.strike = strike;
      for (let guard = 0; guard < 5000 && (edges < 400 || fns.queue.length > 0); guard++) { strike(); drain(runs); }
      fns.chip.strike = null;
      return runs[4] === edges ? true : `${edges} edges came in on input 4 while the handler was at work; the script ran ${runs[4] || 0} times. Reading pending and setting it to 0 must happen with interrupts paused.`;
    })];
}

const interrupts = {
  id: 'interrupts', title: 'interrupts and safety', minutes: 24, bench: 'lab',
  blurb: 'a ring buffer between two worlds, a race you can watch, and a trigger input that never loses count',
  steps: [
    {
      say: `<p>An <b>interrupt</b> is the chip dropping what it's doing, between two instructions, to run a handler,
        and then picking up exactly where it was. The Teletype has three handlers that matter, all in libavr32's
        <code>init_teletype.c</code>:</p>
        <ul><li><code>irq_tc</code>: the 1 ms timer, which runs the soft timers you wrote.</li>
        <li><code>irq_port0_line0</code>: pins PA00 to PA07, the <b>eight trigger inputs</b>. For each pin whose flag
        is up it posts <code>{ kEventTrigger, pin }</code> and clears the flag.</li>
        <li><code>irq_port0_line1</code>: the front button.</li></ul>
        <p>The main loop and the handlers are two worlds that meet in one place: the <b>event queue</b>. A handler
        puts events in; the main loop takes them out. In libavr32 that queue is a <b>ring buffer</b>: a fixed array
        of 40 events and two indexes chasing each other round it.</p>`,
      quiz: { q: 'A handler may be running "in the middle" of any line of the main loop. What follows?', options: ['any data both of them touch can be seen half-changed, unless the code makes that impossible', 'nothing: handlers are too short to matter', 'the main loop has to be written in assembly'], answer: 0,
        why: 'That\'s the whole subject of this lesson. Short handlers keep TIME honest; they do nothing for DATA. A handler one line long can still land between the two halves of someone else\'s update.' },
    },
    {
      say: `<p>The ring buffer, as <code>libavr32/src/events.c</code> does it. Two indexes: <code>putIdx</code>,
        where the newest event went, and <code>getIdx</code>, where the last one was taken. Both only ever move
        forward, and step from 39 back to 0.</p>
        <p><b>Empty</b> is when they're equal. So <b>full</b> has to look different: the queue refuses a post that
        would make <code>putIdx</code> catch up with <code>getIdx</code>. One place always stays unused, which is
        why 40 places hold 39 events. No counter, no "is it full" flag: two numbers say everything.</p>`,
      task: `Finish <code>eventPost</code> and <code>eventNext</code>.`,
      code: RING_HEAD + RING_TODO + RING_SHOW,
      probe: fns => need(fns, 'eventPost', 'eventNext') || [
        that('45 posts: 39 are kept, then it says false', () => {
          for (let g = 0; g < 100 && fns.eventNext() !== null; g++);
          const ans = []; for (let k = 1; k <= 45; k++) ans.push(fns.eventPost(k));
          const kept = ans.filter(v => v === true).length;
          return kept === 39 && ans.slice(39).every(v => v === false) ? true : `${kept} posts answered true, and the rest answered ${show(ans[44])}. 39 should be true and the last 6 false.`;
        }),
        eq('they come out oldest first, then null', () => { const out = []; for (let k = 0; k < 40; k++) out.push(fns.eventNext()); return [out, [...Array.from({ length: 39 }, (_, k) => k + 1), null]]; }),
        that('3000 events through 40 places, round and round', () => {
          const ref = F.ring(); let n = 0;
          for (let round = 0; round < 1000; round++) {
            for (let k = 0; k < 3; k++) { const a = fns.eventPost(n), b = ref.post(n); if (a !== b) return `Post number ${n + 1} answered ${show(a)}; it should be ${show(b)}.`; n++; }
            for (let k = 0; k < (round % 5 === 0 ? 5 : 2); k++) { const a = fns.eventNext(), b = ref.next(); if (a !== b) return `After ${n} posts a take gave ${show(a)}; it should be ${show(b)}.`; }
          }
          return true;
        })],
      check: passes,
      hints: ['eventPost: <code>if (next === getIdx) return false</code>, then <code>putIdx = next; sysEvents[putIdx] = e; return true</code>', 'eventNext: <code>if (getIdx === putIdx) return null</code>, then <code>getIdx = getIdx + 1; if (getIdx === MAX_EVENTS) getIdx = 0; return sysEvents[getIdx]</code>'],
      solution: RING_HEAD + RING + RING_SHOW,
    },
    {
      say: `<p><b>A bug hunt.</b> Somebody wrote the queue the "obvious" way, with a <code>count</code> of how many
        events are in it. It passes every test you'd write at a desk. Under real triggers it loses some.</p>
        <p>JavaScript has no interrupts, so this page has a pretend chip: <code>irqPoint()</code> marks a place where
        an interrupt may strike, and the rig at the bottom rolls a (repeatable) dice there. The one marked gap is the
        famous one. <code>count = count - 1</code> looks like one step; for a chip it is <b>load, subtract, store</b>.
        If the trigger interrupt lands after the load, it adds one to <code>count</code>, and then the main loop
        stores its stale answer on top.</p>
        <p>That's a <b>race condition</b>. The cure is a <b>critical section</b>: <code>irqsPause()</code> holds
        interrupts off and hands back how things were; <code>irqsResume(was)</code> puts that back. A held-off
        interrupt isn't lost: it strikes the moment you resume. Keep the section as short as you can.</p>`,
      task: `Run it and read the last line. Then make <code>eventNext</code> safe (leave the <code>irqPoint()</code> line in: it is the hardware).`,
      code: CHIP + RACE_HEAD + RACE_NEXT_BAD + RACE_RIG,
      probe: fns => need(fns, 'eventPost', 'eventNext', 'chip') || raceTests(fns),
      check: passes,
      hints: ['The three lines <code>const c = count</code>, <code>irqPoint()</code>, <code>count = c - 1</code> must run with nothing able to land between them.', '<code>const was = irqsPause()</code> above them and <code>irqsResume(was)</code> below.', 'Why hand back <code>was</code> instead of just switching interrupts on? Because this function might be called by code that already had them off. Putting things back as they were is the rule.'],
      solution: CHIP + RACE_HEAD + RACE_NEXT + RACE_RIG,
    },
    {
      say: `<p>C has a word that belongs here: <code>volatile</code>. The queue in <code>events.c</code> begins:</p>
        <pre>volatile static int putIdx = 0;
volatile static int getIdx = 0;
volatile static event_t sysEvents[ MAX_EVENTS ];</pre>
        <p>A C compiler optimises on the belief that memory only changes when the code in front of it changes it.
        So in <code>while (getIdx == putIdx) { }</code> it may read both once, see they're equal, and loop for ever
        without looking again. <code>volatile</code> says: <i>something you can't see changes this; read it from
        memory every single time.</i></p>
        <p>Every variable shared between a handler and the main loop needs it.</p>`,
      quiz: { q: 'Would making <code>count</code> volatile have fixed the race in the last step?', options: ['yes: volatile makes updates safe', 'no: volatile makes each READ and each WRITE honest, but load-subtract-store is still three steps with gaps between them', 'yes, but only on 32-bit chips'], answer: 1,
        why: 'Two different problems, and you need both cures. volatile stops the compiler from skipping reads and writes. A critical section stops an interrupt from landing between them. That\'s why event_post and event_next in libavr32 have volatile indexes AND irqs_pause() around their bodies.',
        wrong: { 0: 'It\'s the most common wrong belief about volatile. The compiler now loads count every time, and an interrupt can still land right after the load.' } },
    },
    {
      say: `<p>Last problem: a <b>burst</b>. A fast clock into trigger input 3 while a long script runs. The stock
        handler posts one event per edge, the queue holds 39, and edge 40 onward is gone. For a clock divider,
        a lost edge is a wrong beat for the rest of the set.</p>
        <p>The professional answer is to stop using the queue as a counter. The handler <b>counts</b> the edge in
        <code>pending[n]</code> and makes sure <b>one</b> event for that input is waiting. However long the main loop
        is away, it comes back to one event and an exact count. This is called <b>coalescing</b>.</p>
        <p>Two traps, both in the checks. If the queue was full when the handler tried to post, it must try again on
        the next edge (so remember whether the post worked). And reading the count and setting it back to 0 is a
        read-then-write that a new edge can land inside: you know what that needs.</p>`,
      task: `Rewrite <code>isrTrigger</code> and <code>handleTrigger</code> so no edge is ever lost.`,
      code: CHIP + CO_HEAD + CO_BAD + CO_SHOW,
      probe: fns => need(fns, 'isrTrigger', 'handleTrigger', 'pending', 'waiting', 'queue', 'chip') || coTests(fns),
      check: passes,
      hints: ['isrTrigger: <code>pending[n] = pending[n] + 1</code>, then <code>if (!waiting[n]) waiting[n] = eventPost({ type: \'trigger\', n })</code>', 'handleTrigger: <code>const was = irqsPause()</code>, the three lines, <code>waiting[n] = false</code>, <code>irqsResume(was)</code>.', 'Then <code>for (let i = 0; i &lt; k; i++) runScript(n)</code>, outside the critical section: a script must never run with interrupts off.'],
      solution: CHIP + CO_HEAD + CO_GOOD + CO_SHOW,
    },
    {
      bench: 'c', lang: 'c',
      say: `<p>The ring buffer as it sits in the module. Three things to notice in the C: the
        <code>volatile</code> on everything shared; <code>irqs_pause()</code> and <code>irqs_resume(flags)</code>
        round each body (stand-ins here, since your Mac has no interrupts to switch off); and events copied field by
        field through a pointer, <code>e-&gt;type</code>.</p>
        <p>libavr32 pauses in <i>both</i> functions, though you made the JavaScript ring work with no pause at all.
        The no-pause trick holds only while exactly one side writes each index. On the module, <code>event_post</code>
        is called from the timer interrupt, from the trigger interrupt (a different priority, so one can cut into
        the other) and from ordinary code. Three writers of <code>putIdx</code>: pause.</p>`,
      task: `Fill in both functions. The program posts 45, takes 10, posts 10 more round the corner, and drains.`,
      code: C_RING_START,
      probe: cOut(C_RING_OUT, 'the queue keeps 39, hands them back in order, and goes round the corner'),
      check: passes,
      hints: ['post: <code>if (next != getIdx) { putIdx = next; sysEvents[putIdx].type = e-&gt;type; sysEvents[putIdx].data = e-&gt;data; ok = true; }</code>', 'next: <code>if (getIdx != putIdx) { int next = getIdx + 1; if (next == MAX_EVENTS) next = 0; getIdx = next; e-&gt;type = sysEvents[getIdx].type; e-&gt;data = sysEvents[getIdx].data; ok = true; }</code>'],
      solution: C_RING,
    },
  ],
  outro: `Short handlers, one queue, volatile on what's shared, a pause round every read-then-write. The comment at the top of <code>events.c</code> says it in a line: "disables interrupts around queue manipulation".`,
};

// ================================================================== 5. the II bus

const II_HEAD = J`const JF = 0x70, ER301 = 0x31, EX = 0x41        // II addresses, from libavr32's ii.h
`;
const ADDRB = J`
// the first byte of every message: the address moved up one place, and a last bit: 0 = write, 1 = read
function addrByte(addr, read) {
  return (addr << 1) | (read ? 1 : 0)
}
`;
const ADDRB_TODO = J`
// the first byte of every message: the address moved up one place, and a last bit: 0 = write, 1 = read
function addrByte(addr, read) {
  return 0
}
`;
const ADDRB_SHOW = J`
const hx = b => b.toString(16).toUpperCase().padStart(2, '0')
print('Just Friends, write:', hx(addrByte(JF, false)), '  read:', hx(addrByte(JF, true)))
print('ER-301:', hx(addrByte(ER301, false)), '  Disting EX:', hx(addrByte(EX, false)))
`;
const JFM_HEAD = J`const JF_TR = 1, JF_NOTE = 9                    // Just Friends' command numbers
`;
const BE16 = J`
// a 16-bit value as two bytes, the high one first ("big-endian")
function be16(v) {
  return [(v >> 8) & 0xFF, v & 0xFF]
}
`;
const BE16_TODO = J`
// a 16-bit value as two bytes, the high one first ("big-endian")
function be16(v) {
  return [0, 0]
}
`;
const JFM = J`
// JF.NOTE pitch velocity
function jfNote(pitch, velocity) {
  return { addr: JF, data: [JF_NOTE, ...be16(pitch), ...be16(velocity)] }
}
// JF.TR channel state
function jfTr(channel, state) {
  return { addr: JF, data: [JF_TR, channel, state] }
}
`;
const JFM_TODO = J`
// JF.NOTE pitch velocity: the command, then pitch and velocity as two bytes each
function jfNote(pitch, velocity) {
  return { addr: JF, data: [JF_NOTE] }
}
// JF.TR channel state: the command, then one byte each
function jfTr(channel, state) {
  return { addr: JF, data: [JF_TR] }
}
`;
const HEXF = J`
const hex = f => f === null ? 'nothing sent' : f.addr.toString(16) + ': ' + f.data.map(b => b.toString(16).padStart(2, '0')).join(' ')
`;
const JFM_SHOW = J`print(hex(jfNote(955, 8192)))          // JF.NOTE N 7 V 5
print(hex(jfNote(-1638, 16383)))       // an octave down, as loud as it goes
print(hex(jfTr(3, 1)))                 // JF.TR 3 1
`;
const SC_HEAD = J`const TO_TR_PULSE = 0x05, TO_CV = 0x10          // the TELEX output commands, which the ER-301 speaks too
const EX_PARAM = 0x46                           // Disting EX: set a parameter
`;
const SC = J`
// SC.CV output value. Outputs 1-100 are the first ER-301 (0x31), 101-200 the second, 201-300 the third
function scCv(output, value) {
  const o = output - 1                          // on the wire, ports count from 0
  if (o < 0 || o > 299) return null             // no such output: send nothing
  return { addr: ER301 + Math.floor(o / 100), data: [TO_CV, o % 100, ...be16(value)] }
}
// SC.TR.P output
function scTrPulse(output) {
  const o = output - 1
  if (o < 0 || o > 299) return null
  return { addr: ER301 + Math.floor(o / 100), data: [TO_TR_PULSE, o % 100] }
}
// EX.P parameter value
function exParam(param, value) {
  return { addr: EX, data: [EX_PARAM, param, ...be16(value)] }
}
`;
const SC_TODO = J`
// SC.CV output value. Outputs 1-100 are the first ER-301 (0x31), 101-200 the second, 201-300 the third
function scCv(output, value) {
  const o = output - 1                          // on the wire, ports count from 0
  if (o < 0 || o > 299) return null             // no such output: send nothing
  // your turn: addr is ER301 plus which unit (Math.floor(o / 100));
  // data is TO_CV, the port (o % 100), then the value's two bytes
}
// SC.TR.P output: the same address and port, the command TO_TR_PULSE, and no value
function scTrPulse(output) {

}
// EX.P parameter value: to EX, with EX_PARAM, the parameter number, then the value's two bytes
function exParam(param, value) {

}
`;
const SC_SHOW = J`print(hex(scCv(1, 8192)))              // SC.CV 1 V 5
print(hex(scCv(101, -1)))              // the second ER-301's first port
print(hex(scTrPulse(7)))               // SC.TR.P 7
print(hex(scCv(301, 0)))
print(hex(exParam(7, -100)))           // EX.P 7 -100
`;
const S16 = J`
// two bytes back into a number that may be negative
function s16(hi, lo) {
  const v = (hi << 8) | lo
  return v > 32767 ? v - 65536 : v
}
`;
const S16_BAD = J`
// two bytes back into a number that may be negative
function s16(hi, lo) {
  return (hi << 8) | lo            // not yet right: F9 9A should come back as -1638
}
`;
const DECODE = J`
// a frame back into the line that sent it
function decode(f) {
  const d = f.data
  if (f.addr === JF && d[0] === JF_NOTE) return 'JF.NOTE ' + s16(d[1], d[2]) + ' ' + s16(d[3], d[4])
  if (f.addr === JF && d[0] === JF_TR) return 'JF.TR ' + d[1] + ' ' + d[2]
  if (f.addr >= ER301 && f.addr <= ER301 + 2) {
    const output = (f.addr - ER301) * 100 + d[1] + 1
    if (d[0] === TO_CV) return 'SC.CV ' + output + ' ' + s16(d[2], d[3])
    if (d[0] === TO_TR_PULSE) return 'SC.TR.P ' + output
  }
  if (f.addr === EX && d[0] === EX_PARAM) return 'EX.P ' + d[1] + ' ' + s16(d[2], d[3])
  return '?'
}
`;
const DECODE_TODO = J`
// a frame back into the line that sent it
function decode(f) {
  const d = f.data
  if (f.addr === JF && d[0] === JF_NOTE) return 'JF.NOTE ' + s16(d[1], d[2]) + ' ' + s16(d[3], d[4])
  // your turn, the same way:
  //   'JF.TR channel state'
  //   'SC.CV output value' and 'SC.TR.P output' for addresses ER301 to ER301 + 2,
  //        where output = (f.addr - ER301) * 100 + port + 1
  //   'EX.P parameter value'
  return '?'
}
`;
const DECODE_SHOW = J`
const trace = [jfNote(955, 8192), jfNote(-1638, 16383), jfTr(3, 1), scCv(101, -1), scTrPulse(7), exParam(7, -100)]
for (const f of trace) print(hex(f).padEnd(22), decode(f))
`;
const WIRE = J`
// milliseconds a list of frames takes on the wire at 100 kHz (100 bits a millisecond)
function wireMs(frames) {
  let bits = 0
  for (const f of frames) bits += 1 + (1 + f.data.length) * 9 + 1
  return bits / 100
}
`;
const WIRE_TODO = J`
// milliseconds a list of frames takes on the wire at 100 kHz (100 bits a millisecond)
function wireMs(frames) {
  let bits = 0
  // your turn: for each frame: 1 (start) + 9 for the address byte and for each data byte + 1 (stop)
  return bits / 100
}
`;
const WIRE_SHOW = J`
// EX.NOTE sends three messages: note off (3 bytes), pitch (5 bytes), note on with velocity (5 bytes)
const exNote = [{ addr: EX, data: [0x6A, 1, 55] }, { addr: EX, data: [0x68, 1, 55, 0x03, 0xBB] }, { addr: EX, data: [0x69, 1, 55, 0x20, 0x00] }]
print('SC.TR.P 1:', wireMs([scTrPulse(1)]), 'ms')
print('JF.NOTE:  ', wireMs([jfNote(955, 8192)]), 'ms')
print('EX.NOTE:  ', wireMs(exNote), 'ms')
const eight = []
for (let k = 0; k < 8; k++) eight.push(...exNote)
print('L 1 8: EX.NOTE ... keeps the main loop for', wireMs(eight), 'ms')
`;
const II_ENC = II_HEAD + JFM_HEAD + SC_HEAD + BE16 + JFM + SC + HEXF;
const iiFrames = [[955, 8192], [-1638, 16383], [0, 0], [-1, 1], [32767, -32768]];

const ii = {
  id: 'ii', title: 'talking to other modules: the II bus', minutes: 22, bench: 'lab',
  blurb: 'I2C from the leader\'s side: an address, a command, values high byte first, and the bytes read back',
  steps: [
    {
      say: `<p>The ribbon between your Teletype and its neighbours carries <b>I2C</b> (monome calls its use of it
        <b>II</b>): two signal wires, <b>SDA</b> for data and <b>SCL</b> for the clock, shared by every module on the
        bus. One module is the <b>leader</b>: it alone makes the clock and starts every message. The Teletype is the
        leader. The rest are <b>followers</b>, each with a 7-bit <b>address</b> (from libavr32's <code>ii.h</code>):
        Just Friends <code>0x70</code>, the ER-301 <code>0x31</code> to <code>0x33</code>, the Disting EX
        <code>0x41</code> to <code>0x44</code>.</p>
        <p>A message on the wire: a <b>start</b> signal; one byte holding the address and, as its lowest bit, the
        direction (0 = I'm writing to you, 1 = I want to read); then the data bytes; then <b>stop</b>. After every
        byte the receiver pulls SDA low for one clock beat: the <b>ACK</b>, "got it". A follower that isn't there
        can't ACK its address, which is how your Seaflake's device scan knows who's on the bus.</p>
        <p>Two new symbols. <code>a &lt;&lt; 1</code> moves a number's bits one place left (doubling it), making room
        at the bottom. <code>a | b</code> switches on, in a, the bits that are on in b.</p>`,
      task: `Write <code>addrByte</code>: the address moved up one place, with the read bit at the bottom.`,
      code: II_HEAD + ADDRB_TODO + ADDRB_SHOW,
      probe: fns => need(fns, 'addrByte') || [[0x70, false], [0x70, true], [0x31, false], [0x41, false], [0x44, true], [0x60, false]].map(([a, r]) =>
        eq(`addrByte(0x${a.toString(16)}, ${r})`, () => [fns.addrByte(a, r), F.addrByte(a, r)])),
      check: passes,
      hints: ['<code>return (addr &lt;&lt; 1) | (read ? 1 : 0)</code>'],
      solution: II_HEAD + ADDRB + ADDRB_SHOW,
    },
    {
      say: `<p>After the address, the first data byte is a <b>command number</b> the follower defined, and the rest
        are its arguments. For Just Friends (from <code>ii.h</code>): <code>JF_TR</code> is 1, <code>JF_NOTE</code>
        is 9. Here is the whole of <code>JF.NOTE</code> in the Teletype's source:</p>
        <pre>int16_t a = cs_pop(cs);
int16_t b = cs_pop(cs);
uint8_t d[] = { JF_NOTE, a &gt;&gt; 8, a &amp; 0xff, b &gt;&gt; 8, b &amp; 0xff };
tele_ii_tx(unit, d, 5);</pre>
        <p>A wire carries bytes; Teletype values are 16 bits. So each value is cut in two: <code>v &gt;&gt; 8</code>
        slides the top half down, <code>v &amp; 0xFF</code> keeps only the bottom eight bits. II sends the <b>high
        byte first</b>: big-endian. Both ends must agree, and that agreement is the entire protocol.</p>
        <p>(In JavaScript add <code>&amp; 0xFF</code> to the high half too: its numbers are wider than 16 bits, and a
        negative one would bring its extra bits along.)</p>`,
      task: `Write <code>be16</code>, then finish <code>jfNote</code> and <code>jfTr</code>.`,
      code: II_HEAD + JFM_HEAD + BE16_TODO + JFM_TODO + HEXF + JFM_SHOW,
      probe: fns => need(fns, 'be16', 'jfNote', 'jfTr') || [
        ...[955, 8192, -1638, 0, -1, 32767, -32768].map(v => eq(`be16(${v})`, () => [fns.be16(v), F.be16(v)])),
        ...iiFrames.slice(0, 3).map(([p, v]) => eq(`jfNote(${p}, ${v})`, () => [fns.jfNote(p, v), F.jfNote(p, v)])),
        eq('jfTr(3, 1)', () => [fns.jfTr(3, 1), F.jfTr(3, 1)]),
        eq('jfTr(0, 0): every channel off', () => [fns.jfTr(0, 0), F.jfTr(0, 0)])],
      check: passes,
      hints: ['<code>return [(v &gt;&gt; 8) &amp; 0xFF, v &amp; 0xFF]</code>', 'jfNote: <code>data: [JF_NOTE, ...be16(pitch), ...be16(velocity)]</code> (the three dots unpack a list into the list around it).', 'jfTr: <code>data: [JF_TR, channel, state]</code>'],
      solution: II_HEAD + JFM_HEAD + BE16 + JFM + HEXF + JFM_SHOW,
    },
    {
      say: `<p>Different followers, same grammar. The <b>ER-301</b> borrowed the command set of the TELEX expanders:
        <code>TO_CV</code> is <code>0x10</code>, <code>TO_TR_PULSE</code> is <code>0x05</code>, and a message is
        command, <b>port</b>, then a value if there is one. The Teletype's <code>SC.CV 101 ...</code> picks the
        follower from the number itself (<code>ERSend</code> in <code>src/ops/er301.c</code>): ports 1 to 100 go to
        <code>0x31</code>, 101 to 200 to <code>0x32</code>, 201 to 300 to <code>0x33</code>.</p>
        <p>The <b>Disting EX</b> has its own numbers: <code>0x46</code> sets a parameter (number, then value).</p>
        <p>Your Orca Seaflake's <code>&lt;</code> and <code>&gt;</code> operators end in exactly these bytes.</p>`,
      task: `Finish <code>scCv</code>, <code>scTrPulse</code> and <code>exParam</code>.`,
      code: II_HEAD + JFM_HEAD + SC_HEAD + BE16 + JFM + SC_TODO + HEXF + SC_SHOW,
      probe: fns => need(fns, 'scCv', 'scTrPulse', 'exParam') || [
        ...[[1, 8192], [100, 0], [101, -1], [250, 16383], [300, -8192], [0, 5], [301, 5]].map(([o, v]) => eq(`scCv(${o}, ${v})`, () => [fns.scCv(o, v) ?? null, F.scCv(o, v)])),
        ...[1, 7, 164, 300, 999].map(o => eq(`scTrPulse(${o})`, () => [fns.scTrPulse(o) ?? null, F.scTrPulse(o)])),
        ...[[7, -100], [0, 0], [31, 32767]].map(([p, v]) => eq(`exParam(${p}, ${v})`, () => [fns.exParam(p, v), F.exParam(p, v)]))],
      check: passes,
      hints: ['scCv: <code>return { addr: ER301 + Math.floor(o / 100), data: [TO_CV, o % 100, ...be16(value)] }</code>', 'scTrPulse: the same two first lines as scCv, then <code>data: [TO_TR_PULSE, o % 100]</code>', 'exParam: <code>return { addr: EX, data: [EX_PARAM, param, ...be16(value)] }</code>'],
      solution: II_ENC + SC_SHOW,
    },
    {
      say: `<p>Now sit at the other end of the wire. A follower's firmware (your Sleepcousonique SP-1, if you gave it
        an II jack, or an ER-301 unit) receives bytes and has to turn them back into meaning. So does anyone
        debugging with a logic analyser, which is how II bugs are really found.</p>
        <p>The dangerous step is the 16-bit value. <code>(hi &lt;&lt; 8) | lo</code> gives a number from 0 to 65535,
        and <code>F9 9A</code> comes out as 63898. But those 16 bits <i>meant</i> -1638: the top bit is the sign. In C
        the firmware stores the result in an <code>int16_t</code> and the type does it. In JavaScript you say it
        yourself: above 32767, subtract 65536.</p>`,
      task: `Fix <code>s16</code>, then finish <code>decode</code>.`,
      code: II_ENC + S16_BAD + DECODE_TODO + DECODE_SHOW,
      probe: fns => need(fns, 's16', 'decode') || (() => {
        const frames = [F.jfNote(955, 8192), F.jfNote(-1638, 16383), F.jfTr(3, 1), F.scCv(1, 8192), F.scCv(101, -1), F.scCv(300, -8192), F.scTrPulse(7), F.scTrPulse(164), F.exParam(7, -100), { addr: 0x50, data: [1, 2] }];
        const rand = F.rng(5);
        return [
          ...[[0xf9, 0x9a], [0x03, 0xbb], [0xff, 0xff], [0x80, 0x00], [0x7f, 0xff], [0, 0]].map(([h, l]) => eq(`s16(0x${h.toString(16)}, 0x${l.toString(16)})`, () => [fns.s16(h, l), F.s16(h, l)])),
          ...frames.map(f => eq(`decode(${f.addr.toString(16)}: ${f.data.map(b => b.toString(16).padStart(2, '0')).join(' ')})`, () => [fns.decode(f), F.decode(f)])),
          that('200 random values go out through be16 and come back through s16 unchanged', () => {
            for (let k = 0; k < 200; k++) { const v = Math.floor(rand() * 65536) - 32768, [h, l] = F.be16(v), back = fns.s16(h, l); if (back !== v) return `${v} went out as ${h.toString(16)} ${l.toString(16)} and came back as ${back}.`; }
            return true;
          })];
      })(),
      check: passes,
      hints: ['s16: <code>const v = (hi &lt;&lt; 8) | lo</code>, then <code>return v &gt; 32767 ? v - 65536 : v</code>', '<code>if (f.addr === JF &amp;&amp; d[0] === JF_TR) return \'JF.TR \' + d[1] + \' \' + d[2]</code>', 'ER-301: inside <code>if (f.addr &gt;= ER301 &amp;&amp; f.addr &lt;= ER301 + 2) { ... }</code> work out <code>output</code>, then test <code>d[0]</code> against TO_CV and TO_TR_PULSE.', '<code>if (f.addr === EX &amp;&amp; d[0] === EX_PARAM) return \'EX.P \' + d[1] + \' \' + s16(d[2], d[3])</code>'],
      solution: II_ENC + S16 + DECODE + DECODE_SHOW,
    },
    {
      say: `<p>Bytes take time. The Teletype runs its bus at <b>100 kHz</b> (<code>#define TWI_SPEED 100000</code> in
        its board config): 100 bits a millisecond. Every byte costs <b>9</b> clock beats, eight bits and the ACK,
        and a message adds a start and a stop.</p>
        <p>Here is why that matters. <code>tele_ii_tx</code> doesn't hand the bytes to someone and come back: the
        driver underneath (<code>twi_master_write</code>) sits in the op until the last ACK. II time is
        <b>main-loop time</b>. This is the <code>cost</code> you fed your scheduler two lessons ago, and now you can
        work it out for a real script.</p>`,
      task: `Write <code>wireMs</code>, and read what eight <code>EX.NOTE</code>s in a loop cost.`,
      code: II_ENC + WIRE_TODO + WIRE_SHOW,
      probe: fns => need(fns, 'wireMs') || (() => {
        const exNote = [{ addr: 0x41, data: [0x6a, 1, 55] }, { addr: 0x41, data: [0x68, 1, 55, 3, 0xbb] }, { addr: 0x41, data: [0x69, 1, 55, 0x20, 0] }];
        const eight = []; for (let k = 0; k < 8; k++) eight.push(...exNote);
        return [
          eq('wireMs of one SC.TR.P (2 data bytes)', () => [fns.wireMs([F.scTrPulse(1)]), F.wireMs([F.scTrPulse(1)])]),
          eq('wireMs of one JF.NOTE (5 data bytes)', () => [fns.wireMs([F.jfNote(955, 8192)]), F.wireMs([F.jfNote(955, 8192)])]),
          eq('wireMs of EX.NOTE\'s three messages', () => [fns.wireMs(exNote), 1.5]),
          eq('wireMs of eight EX.NOTEs', () => [fns.wireMs(eight), 12]),
          eq('wireMs of nothing', () => [fns.wireMs([]), 0])];
      })(),
      check: passes,
      hints: ['<code>for (const f of frames) bits += 1 + (1 + f.data.length) * 9 + 1</code>'],
      solution: II_ENC + WIRE + WIRE_SHOW,
    },
    {
      say: `<p>Reading works the same way round, twice. <code>JF.SPEED</code> or a TELEX input: the leader
        <b>writes</b> one byte saying which value it wants, then starts a <b>read</b> to the same address and clocks
        two bytes out of the follower (<code>tele_ii_tx</code> then <code>tele_ii_rx</code> in
        <code>ReceiveValue</code>), high byte first.</p>`,
      quiz: { q: 'A follower has news (say an ER-301 unit wants to tell the Teletype a value changed). Can it just send?', options: ['yes, any module may start a message', 'no: only the leader makes the clock, so a follower speaks only when asked. The Teletype has to poll', 'yes, but only at 100 kHz'], answer: 1,
        why: 'One leader, one clock. That keeps the bus simple (nobody talks over anybody) and it is why every "read" op in Teletype is a question the script asks, and costs a write plus a read of main-loop time. If you design a module that must speak first, I2C is the wrong wire: that\'s what a trigger jack, or MIDI, is for.',
        wrong: { 0: 'I2C does allow several leaders in theory. The II bus is built on there being exactly one, and two leaders that both start talking is how buses lock up.' } },
    },
  ],
  outro: `An address, a command, values high byte first, an ACK after every byte. Open <code>src/ops/justfriends.c</code> and <code>src/ops/disting.c</code> in your fork: every op in them is a three-line version of what you just wrote.`,
};

// ================================================================== 6. scenes, flash, keys, screen

const FL16 = J`
// Fletcher-16: two running sums, each kept below 255. The second is what notices the ORDER of the bytes
function fletcher16(bytes) {
  let a = 0, b = 0
  for (const x of bytes) {
    a = (a + x) % 255
    b = (b + a) % 255
  }
  return (b << 8) | a
}
`;
const FL16_TODO = J`
// Fletcher-16: two running sums, each kept below 255. The second is what notices the ORDER of the bytes
function fletcher16(bytes) {
  let a = 0, b = 0
  for (const x of bytes) {
    // your turn: a takes x in; then b takes a in; each with % 255
  }
  return (b << 8) | a
}
`;
const FL16_SHOW = J`
const plain = bytes => bytes.reduce((sum, x) => (sum + x) % 256, 0)
print('plain sum:  ', plain([1, 2, 3]), plain([3, 2, 1]), '  <- the same: it cannot see two bytes swapped')
print('fletcher16: ', fletcher16([1, 2, 3]), fletcher16([3, 2, 1]))
print('the textbook test, "abcde":', fletcher16([97, 98, 99, 100, 101]).toString(16), '(should be c8f0)')
`;
const IMG_HEAD = J`const VERSION = 2

// a scene, small: one script's lines and one pattern
const scene = {
  lines: ['CV 1 N P.NEXT', 'TR.P 1'],
  pattern: { idx: 0, len: 5, wrap: 1, start: 0, end: 63, val: [0, 3, 7, 10, -12] },
}
`;
const IMG_PACK = J`
// the body: how many lines; each line as its length and its characters; then the pattern
function body(s) {
  const out = [s.lines.length]
  for (const l of s.lines) { out.push(l.length); for (const ch of l) out.push(ch.charCodeAt(0)) }
  const p = s.pattern
  out.push(p.len, p.wrap, p.start, p.end)
  for (let i = 0; i < p.len; i++) out.push((p.val[i] >> 8) & 0xFF, p.val[i] & 0xFF)
  return out
}

// the image that goes into flash: 'T' 'T', the version, the body's length, the body, then a checksum of all that
function pack(s) {
  const b = body(s)
  const img = [0x54, 0x54, VERSION, b.length >> 8, b.length & 0xFF, ...b]
  const sum = fletcher16(img)
  return [...img, sum >> 8, sum & 0xFF]
}
`;
const CHECKIMG = J`
// look before you load: 'OK', or why not
function checkImage(img) {
  if (img.length < 7 || img[0] !== 0x54 || img[1] !== 0x54) return 'NOT A SCENE'
  if (img[2] > VERSION) return 'NEWER FORMAT'
  const len = img[3] * 256 + img[4]
  if (5 + len + 2 > img.length) return 'CUT SHORT'
  const sum = img[5 + len] * 256 + img[5 + len + 1]
  if (fletcher16(img.slice(0, 5 + len)) !== sum) return 'DAMAGED'
  return 'OK'
}
`;
const CHECKIMG_TODO = J`
// look before you load: 'OK', or why not
function checkImage(img) {
  // your turn, in this order:
  //   'NOT A SCENE'    fewer than 7 bytes, or the first two aren't 0x54 0x54
  //   'NEWER FORMAT'   img[2] is above VERSION
  //   'CUT SHORT'      len is img[3] * 256 + img[4], and 5 + len + 2 bytes are needed: more than there are
  //   'DAMAGED'        fletcher16(img.slice(0, 5 + len)) isn't the two bytes that follow (high byte first)
  return 'OK'
}
`;
const CHECKIMG_SHOW = J`
const img = pack(scene)
print(img.length, 'bytes:', img.map(b => b.toString(16).padStart(2, '0')).join(' '))
print('as saved:            ', checkImage(img))
print('fresh, erased flash: ', checkImage(new Array(64).fill(0xFF)))
const hit = [...img]; hit[20] = hit[20] ^ 4            // one bit flipped by a bad day
print('one bit flipped:     ', checkImage(hit))
print('power cut mid-write: ', checkImage(img.slice(0, 30)))
`;
const S16_SMALL = J`
function s16(hi, lo) { const v = (hi << 8) | lo; return v > 32767 ? v - 65536 : v }
`;
const UNPACK_HEAD = J`
// an image back into a scene
function unpack(img) {
  const status = checkImage(img)
  if (status !== 'OK') return { status }
  const version = img[2]
  let at = 5
  const take = () => img[at++]                       // the next byte
  const lines = []
  for (let n = take(); n > 0; n--) {
    let text = ''
    for (let k = take(); k > 0; k--) text += String.fromCharCode(take())
    lines.push(text)
  }
`;
const UNPACK_BAD = J`  const pattern = { idx: 0, len: take(), wrap: take(), start: take(), end: take(), val: [] }
`;
const UNPACK_GOOD = J`  const pattern = { idx: 0, len: take(), wrap: take(), start: take(), end: version >= 2 ? take() : 63, val: [] }
`;
const UNPACK_TAIL = J`  for (let i = 0; i < pattern.len; i++) pattern.val.push(s16(take(), take()))
  return { status, scene: { lines, pattern } }
}
`;
const OLD_IMG = F.pack({ lines: ['CV 1 N P.NEXT', 'TR.P 1'], pattern: F.newPattern([0, 3, 7, 10, -12]) }, 1);
const UNPACK_SHOW = `
// saved by last year's firmware, version 1: its patterns had no "end" yet
const OLD = [${OLD_IMG.join(', ')}]
const old = unpack(OLD)
print('the old scene: ', old.status, old.scene ? old.scene.lines : '')
print('  its pattern: ', old.scene ? old.scene.pattern.val.join(' ') : '', ' (should be 0 3 7 10 -12)   end:', old.scene ? old.scene.pattern.end : '')
const now = unpack(pack(scene))
print('a new scene:   ', now.status, now.scene.pattern.val.join(' '), '  end:', now.scene.pattern.end)
`;
const FLASH_HEAD = J`const PAGE = 512
const mem = new Uint8Array(8 * PAGE).fill(0xFF)          // 8 pages of flash, fresh: every bit is a 1
const erases = [0, 0, 0, 0, 0, 0, 0, 0]                   // how often each page has been erased: its wear
function readPage(p) { return Array.from(mem.subarray(p * PAGE, (p + 1) * PAGE)) }
function erasePage(p) { mem.fill(0xFF, p * PAGE, (p + 1) * PAGE); erases[p]++ }
function program(p, bytes) { bytes.forEach((b, i) => { mem[p * PAGE + i] &= b }) }      // can only turn 1s into 0s
`;
const WRITEPAGE_HEAD = J`
// put bytes at the start of page p, wearing the flash as little as possible
function writePage(p, bytes) {
  const old = readPage(p)
  const want = old.map((b, i) => (i < bytes.length ? bytes[i] : b))       // the page as it should become
`;
const WRITEPAGE_TODO = J`  // your turn. list.every(f) is true when f says yes for every item: want.every((b, i) => b === old[i])
  //   the page already holds exactly this:                        return 'same'  (and touch nothing)
  //   only 1s turn into 0s, (old[i] & b) === b for every byte:    program(p, want); return 'programmed'
  //   anything else needs the eraser, as below
  erasePage(p)
  program(p, want)
  return 'erased'
}
`;
const WRITEPAGE_BODY = J`  if (want.every((b, i) => b === old[i])) return 'same'
  if (want.every((b, i) => (old[i] & b) === b)) { program(p, want); return 'programmed' }
  erasePage(p)
  program(p, want)
  return 'erased'
}
`;
const WRITEPAGE_SHOW = J`
// a day on stage: the "last scene" byte is saved every time a scene loads. 200 loads, mostly the same few scenes
for (let k = 0; k < 200; k++) writePage(0, [k % 50 === 0 ? k / 50 : 0])
print('200 saves of the last-scene byte cost', erases[0], 'erases')
// and a counter that counts by clearing one more bit each time: no eraser at all
for (let k = 1; k <= 8; k++) writePage(1, [0xFF >> k])
print('8 steps of a bit-by-bit counter cost', erases[1], 'erases')
`;
const CAP_HEAD = J`const rows = ['', '', '', '', '', '', '', '']                  // the screen: 8 rows of text, each 128 x 8 pixels
const dirty = [false, false, false, false, false, false, false, false]      // which rows changed since the last redraw
let line = ''                                                  // the line being typed
let old = [0, 0, 0, 0, 0, 0, 0, 0]                              // the keyboard report before this one
const script = []                                              // the lines that were accepted
let sent = 0                                                   // bytes sent to the display so far

// a stand-in for compile + validate from the first lesson of this chapter
function check(text) {
  const known = ['ADD', 'SUB', 'MUL', 'N', 'X', 'Y', 'CV', 'TR.P', 'M']
  const bad = text.split(' ').find(w => w !== '' && !known.includes(w) && !/^-?\d+$/.test(w))
  return text.trim() === '' ? 'NOTHING THERE' : bad ? 'UNKNOWN WORD: ' + bad : 'OK'
}
`;
const HID_TODO = J`
// a USB key code -> the character it types ('' when it isn't one)
function hidToChar(code) {
  // your turn:
  //   0x04 to 0x1D are the letters a to z: the Teletype types capitals, String.fromCharCode(code + 0x3D)
  //   0x1E to 0x26 are 1 to 9: String.fromCharCode(code + 0x13).  0x27 is '0'
  //   0x2C is the space bar, 0x37 the full stop
  return ''
}

// a report from the keyboard: 8 bytes. [0] the modifier keys, [1] nothing, [2] to [7] up to six keys held down
function hidReport(report) {
  for (const code of report.slice(2)) {
    if (code === 0 || old.slice(2).includes(code)) continue       // no key, or one still held from last time
    // your turn. a new key went down:
    //   0x28 (enter):      msg = check(line). If it is 'OK', script.push(line). rows[6] = msg, line = ''.
    //                      Rows 6 and 7 are dirty
    //   0x2A (backspace):  line = line.slice(0, -1). Row 7 is dirty
    //   anything else:     if hidToChar(code) gives a character, add it to line. Row 7 is dirty
  }
  rows[7] = '> ' + line
  old = report
}

// the screen timer, every 63 ms: send only the rows that changed. A row is 128 x 8 pixels at 4 bits: 512 bytes
function refresh() {
  for (let r = 0; r < 8; r++) {
    // your turn: a dirty row: clear its flag and add 512 to sent. A clean row: nothing
  }
}
`;
const HID_DONE = J`
// a USB key code -> the character it types ('' when it isn't one)
function hidToChar(code) {
  if (code >= 0x04 && code <= 0x1D) return String.fromCharCode(code + 0x3D)
  if (code >= 0x1E && code <= 0x26) return String.fromCharCode(code + 0x13)
  if (code === 0x27) return '0'
  if (code === 0x2C) return ' '
  if (code === 0x37) return '.'
  return ''
}

// a report from the keyboard: 8 bytes. [0] the modifier keys, [1] nothing, [2] to [7] up to six keys held down
function hidReport(report) {
  for (const code of report.slice(2)) {
    if (code === 0 || old.slice(2).includes(code)) continue       // no key, or one still held from last time
    if (code === 0x28) {
      const msg = check(line)
      if (msg === 'OK') script.push(line)
      rows[6] = msg
      line = ''
      dirty[6] = true
      dirty[7] = true
    } else if (code === 0x2A) {
      line = line.slice(0, -1)
      dirty[7] = true
    } else if (hidToChar(code) !== '') {
      line = line + hidToChar(code)
      dirty[7] = true
    }
  }
  rows[7] = '> ' + line
  old = report
}

// the screen timer, every 63 ms: send only the rows that changed. A row is 128 x 8 pixels at 4 bits: 512 bytes
function refresh() {
  for (let r = 0; r < 8; r++) {
    if (!dirty[r]) continue
    dirty[r] = false
    sent = sent + 512
  }
}
`;
const CAP_TAIL = J`
// ---- the bench plays the USB keyboard: click the dark screen above the tests and type a line, then enter
function key(e) {
  const k = e.key.toUpperCase()
  let code = 0
  if (k.length === 1 && k >= 'A' && k <= 'Z') code = k.charCodeAt(0) - 0x3D
  else if (k.length === 1 && k >= '1' && k <= '9') code = k.charCodeAt(0) - 0x13
  else if (k === '0') code = 0x27
  else if (k === ' ') code = 0x2C
  else if (k === '.') code = 0x37
  else if (k === 'ENTER') code = 0x28
  else if (k === 'BACKSPACE') code = 0x2A
  hidReport([0, 0, code, 0, 0, 0, 0, 0]); refresh()             // key down
  hidReport([0, 0, 0, 0, 0, 0, 0, 0]); refresh()                // key up
}
function draw(el) {
  el.innerHTML = rows.map(r => '<div>' + (r || '&nbsp;') + '</div>').join('') +
    '<div class="tt-sent">' + sent + ' bytes sent to the display · ' + script.length + ' line' + (script.length === 1 ? '' : 's') + ' in the script</div>'
}
`;
function capTests(fns) {
  const feed = text => { for (const r of F.typeReports(text)) { fns.hidReport(r); fns.refresh(); } };
  const clear = () => { fns.hidReport([0, 0, 0, 0, 0, 0, 0, 0]); feed('\n'); fns.script.length = 0; fns.refresh(); };
  return [
    ...[[0x04, 'A'], [0x1d, 'Z'], [0x17, 'T'], [0x1e, '1'], [0x26, '9'], [0x27, '0'], [0x2c, ' '], [0x37, '.'], [0x29, '']].map(([c, w]) => eq(`hidToChar(0x${c.toString(16)})`, () => [fns.hidToChar(c), w])),
    that('typing CV 1 N 7 and enter puts that line in the script', () => {
      clear(); feed('CV 1 N 7\n');
      return JSON.stringify(fns.script) === '["CV 1 N 7"]' ? true : `The script holds ${esc(JSON.stringify(fns.script))}; it should hold ["CV 1 N 7"].`;
    }),
    eq('row 6 says OK and row 7 is ready for the next line', () => [[fns.rows[6], fns.rows[7]], ['OK', '> ']]),
    that('a key that stays down across reports types once', () => {
      clear();
      [[0, 0, 0x04, 0, 0, 0, 0, 0], [0, 0, 0x04, 0, 0, 0, 0, 0], [0, 0, 0x04, 0x05, 0, 0, 0, 0], [0, 0, 0x05, 0, 0, 0, 0, 0], [0, 0, 0, 0, 0, 0, 0, 0]].forEach(r => { fns.hidReport(r); fns.refresh(); });
      return fns.rows[7] === '> AB' ? true : `A held, then B added, then both let go: row 7 shows "${esc(fns.rows[7])}"; it should be "> AB".`;
    }),
    that('backspace takes one character back', () => { clear(); feed('TR.PP\b 2'); return fns.rows[7] === '> TR.P 2' ? true : `After TR.PP, backspace, space, 2: row 7 shows "${esc(fns.rows[7])}"; it should be "> TR.P 2".`; }),
    that('a line with an unknown word is refused, with the word on row 6', () => {
      clear(); feed('FOO 1\n');
      return fns.script.length === 0 && /^UNKNOWN WORD: FOO/.test(fns.rows[6]) ? true : `After FOO 1 and enter: the script has ${fns.script.length} line${fns.script.length === 1 ? '' : 's'} and row 6 says "${esc(fns.rows[6])}".`;
    }),
    that('only the rows that changed are sent', () => {
      clear(); const before = fns.sent; feed('CV 1 N 7\n'); const cost = fns.sent - before;
      if (cost <= 0) return 'Nothing was sent to the display: refresh should add 512 for each dirty row.';
      if (cost % 512 !== 0) return `${cost} bytes were sent, which isn't a whole number of 512-byte rows.`;
      return cost <= 16 * 512 ? true : `Typing nine keys sent ${cost} bytes. Whole-screen redraws would be 18 x 4096 = 73,728; one row per key press and two at enter is 5,120. Mark a row dirty only when it changes.`;
    }),
    that('and after a refresh nothing is dirty', () => (fns.dirty.every(d => !d) ? true : 'A dirty flag is still up after refresh: clear each one as you send its row.'))];
}

const scenes = {
  id: 'scenes', title: 'keeping scenes, and the last metre', minutes: 28, bench: 'lab',
  blurb: 'a checksum, a version byte, flash that wears, loading last year\'s format; then keys in and pixels out',
  steps: [
    {
      say: `<p>Power off, power on, and the scene is still there. That's <b>flash</b>, and flash has three rules
        that shape every firmware:</p>
        <ul><li>An erased byte is <code>0xFF</code>: all bits 1. <b>Writing can only turn 1s into 0s.</b></li>
        <li>To get a 1 back you erase, and you can only erase a whole <b>page</b>: 512 bytes on the Teletype's
        AT32UC3B0512.</li>
        <li>Erasing wears a page out. Atmel's datasheet promises 100,000 cycles.</li></ul>
        <p>The Teletype keeps its 32 scenes in a linker section of their own, <code>.flash_nvram</code>, at the top
        of flash. Your Seaflake build's map file says that section is <code>0x30730</code> = 198,448 bytes: about
        <b>6.2 KB a scene</b>, most of it compiled commands at 68 bytes each.</p>
        <p>And the stock firmware stores them as <b>the raw C structs</b>, with one byte (<code>FIRSTRUN_KEY</code>,
        0x22) to say "this flash has been set up". No version, no checksum.</p>`,
      quiz: { q: 'What does "raw structs, no version" cost?', options: ['nothing: it is the fastest way', 'a firmware that changes a struct reads the old scenes as nonsense, with no way to tell. So updates say: back up your scenes to USB first', 'scenes take more room'], answer: 1,
        why: 'It IS the fastest and smallest way, and for years it was fine. The price is paid on update day. Your own sf_flash.c already does better for the Seaflake patches: a magic number in the header, and a length and a 16-bit sum on every patch. In this lesson you build that properly.',
        wrong: { 0: 'Fast, yes. But think about the day the struct gains a field.', 2: 'Raw structs are compact enough. The trouble is telling a good one from garbage.' } },
    },
    {
      say: `<p>First tool: a <b>checksum</b>, a small number worked out from all the bytes and stored next to them.
        Load, work it out again, compare: if they differ, something changed.</p>
        <p>You met the simplest kind in Intel HEX: add the bytes up. Its weakness shows in the first printed line:
        <code>1 2 3</code> and <code>3 2 1</code> add up the same. A plain sum is blind to bytes that swapped places
        or shifted along, and a shifted read is the most likely fault you'll ever have.</p>
        <p><b>Fletcher-16</b> fixes that with a second running sum. <code>a</code> adds up the bytes;
        <code>b</code> adds up every value <code>a</code> passes through. A byte that arrives early is counted into
        <code>b</code> more times than one that arrives late, so order shows. Two additions per byte, no table:
        made for small chips. (A CRC catches more and costs more; for a few hundred bytes of scene, Fletcher is a
        fair trade.)</p>`,
      task: `Write the two lines inside the loop.`,
      code: FL16_TODO + FL16_SHOW,
      probe: fns => need(fns, 'fletcher16') || [
        ...[['abcde', 0xc8f0], ['abcdef', 0x2057], ['abcdefgh', 0x0627]].map(([s, w]) => eq(`fletcher16 of "${s}", in hex`, () => [fns.fletcher16([...s].map(c => c.charCodeAt(0))).toString(16), w.toString(16)])),
        eq('fletcher16([])', () => [fns.fletcher16([]), 0]),
        that('it tells 1 2 3 from 3 2 1', () => (fns.fletcher16([1, 2, 3]) !== fns.fletcher16([3, 2, 1]) ? true : 'Both orders give the same number: b must add up a, not x.')),
        eq('200 bytes of 0xFF', () => [fns.fletcher16(new Array(200).fill(255)), F.fletcher16(new Array(200).fill(255))])],
      check: passes,
      hints: ['<code>a = (a + x) % 255</code>', '<code>b = (b + a) % 255</code>'],
      solution: FL16 + FL16_SHOW,
    },
    {
      say: `<p>Now a format with a spine. <code>pack</code> (written for you) lays a scene out as:</p>
        <pre>54 54      "TT": a magic number. This is one of ours
02         the format's version
00 28      how long the body is
...        the body: the script's lines as text, then the pattern
xx xx      Fletcher-16 of everything before</pre>
        <p>Each part answers one question a loader must ask <b>before it believes a single byte</b>. Is this a
        scene at all, or erased flash, or someone else's data? Is it a format I know? Is it all here, or did the
        power go halfway through the write? Is it what was written?</p>
        <p>Order matters: check the length before using it to find the checksum, or a damaged length sends you
        reading past the end of the array. In C that isn't <code>undefined</code>: it's whatever is next in memory.</p>`,
      task: `Write <code>checkImage</code>: the four refusals, in order.`,
      code: IMG_HEAD + FL16 + IMG_PACK + CHECKIMG_TODO + CHECKIMG_SHOW,
      probe: fns => need(fns, 'checkImage', 'pack') || (() => {
        const sc = { lines: ['CV 1 N P.NEXT', 'TR.P 1'], pattern: F.newPattern([0, 3, 7, 10, -12]) };
        const img = F.pack(sc), v3 = F.pack(sc, 3);
        const extra = [...img, 0xff, 0xff, 0xff];
        return [
          eq('a good image', () => [fns.checkImage(img), 'OK']),
          eq('a good image with erased flash after it', () => [fns.checkImage(extra), 'OK']),
          eq('64 bytes of erased flash (0xFF)', () => [fns.checkImage(new Array(64).fill(0xff)), 'NOT A SCENE']),
          eq('64 zeros', () => [fns.checkImage(new Array(64).fill(0)), 'NOT A SCENE']),
          eq('three bytes', () => [fns.checkImage([0x54, 0x54, 2]), 'NOT A SCENE']),
          eq('a version 3 image', () => [fns.checkImage(v3), 'NEWER FORMAT']),
          eq('the first 30 bytes only', () => [fns.checkImage(img.slice(0, 30)), 'CUT SHORT']),
          eq('all but the last byte', () => [fns.checkImage(img.slice(0, -1)), 'CUT SHORT']),
          eq('two bytes of the body swapped', () => { const x = [...img]; [x[8], x[9]] = [x[9], x[8]]; return [fns.checkImage(x), 'DAMAGED']; }),
          that(`every one of the ${img.length * 8} possible single-bit flips is refused`, () => {
            for (let i = 0; i < img.length * 8; i++) { const x = [...img]; x[i >> 3] ^= 1 << (i & 7); if (fns.checkImage(x) === 'OK') return `Flipping bit ${i & 7} of byte ${i >> 3} still gave OK.`; }
            return true;
          })];
      })(),
      check: passes,
      hints: ['<code>if (img.length &lt; 7 || img[0] !== 0x54 || img[1] !== 0x54) return \'NOT A SCENE\'</code>', '<code>if (img[2] &gt; VERSION) return \'NEWER FORMAT\'</code>', '<code>const len = img[3] * 256 + img[4]</code>, then <code>if (5 + len + 2 &gt; img.length) return \'CUT SHORT\'</code>', '<code>const sum = img[5 + len] * 256 + img[5 + len + 1]</code>, then <code>if (fletcher16(img.slice(0, 5 + len)) !== sum) return \'DAMAGED\'</code>'],
      solution: IMG_HEAD + FL16 + IMG_PACK + CHECKIMG + CHECKIMG_SHOW,
    },
    {
      say: `<p><b>A bug hunt</b>, on update day. Version 1 of this format stored a pattern as
        <code>len, wrap, start</code> and then the values. Version 2 (today's) added <code>end</code> after
        <code>start</code>. Below is a scene saved by the old firmware, and today's <code>unpack</code>.</p>
        <p>Run it. The old image passes <code>checkImage</code>: right magic, a version we know, right length, right
        checksum. Nothing is damaged. And still the pattern comes out as garbage, because the loader reads it with
        today's map: it takes the first value's high byte for <code>end</code>, and every value after is off by one
        byte.</p>
        <p>This is what the version byte is <i>for</i>. A checksum tells you the bytes are the ones that were
        written. Only the version tells you <b>what they mean</b>.</p>`,
      task: `Make <code>unpack</code> read both versions. An old pattern had no end: give it the firmware's default, 63.`,
      code: IMG_HEAD + FL16 + IMG_PACK + CHECKIMG + S16_SMALL + UNPACK_HEAD + UNPACK_BAD + UNPACK_TAIL + UNPACK_SHOW,
      probe: fns => need(fns, 'unpack', 'checkImage') || (() => {
        const sc = { lines: ['CV 1 N P.NEXT', 'TR.P 1'], pattern: F.newPattern([0, 3, 7, 10, -12]) };
        const sc2 = { lines: ['X ADD X 1'], pattern: Object.assign(F.newPattern([1638, -1638, 7]), { start: 1, end: 2, wrap: 0 }) };
        const pat = r => r && r.scene ? [r.scene.pattern.len, r.scene.pattern.wrap, r.scene.pattern.start, r.scene.pattern.end, r.scene.pattern.val.slice(0, r.scene.pattern.len)] : null;
        return [
          eq('the version 1 scene: its pattern (len, wrap, start, end, values)', () => [pat(fns.unpack(F.pack(sc, 1))), [5, 1, 0, 63, [0, 3, 7, 10, -12]]]),
          eq('and its lines', () => [fns.unpack(F.pack(sc, 1)).scene.lines, sc.lines]),
          eq('a version 2 scene still loads, with its own end', () => [pat(fns.unpack(F.pack(sc2))), [3, 0, 1, 2, [1638, -1638, 7]]]),
          eq('another version 1 scene', () => [pat(fns.unpack(F.pack(sc2, 1))), [3, 0, 1, 63, [1638, -1638, 7]]]),
          that('a version 3 image is refused, and no scene comes back', () => { const r = fns.unpack(F.pack(sc, 3)); return r.status === 'NEWER FORMAT' && r.scene === undefined ? true : `It gave status ${show(r.status)}${r.scene ? ' and a scene' : ''}; it should give 'NEWER FORMAT' and nothing else.`; })];
      })(),
      check: passes,
      hints: ['The loader already knows which version it is reading: <code>const version = img[2]</code>.', 'Only take an end byte when there is one: <code>end: version &gt;= 2 ? take() : 63</code>'],
      solution: IMG_HEAD + FL16 + IMG_PACK + CHECKIMG + S16_SMALL + UNPACK_HEAD + UNPACK_GOOD + UNPACK_TAIL + UNPACK_SHOW,
    },
    {
      say: `<p>Now wear. The driver the Teletype uses, <code>flashc_memcpy(dst, src, n, true)</code>, does the safe
        slow thing for every page it touches: read the page into RAM, change the bytes, <b>erase</b>, write it all
        back. Simple, and every call spends one of the page's 100,000 lives, even to write a value that was
        already there.</p>
        <p>Two cheap habits change that. <b>Don't write what's already there.</b> And use rule one of flash:
        going from 1 to 0 needs no eraser, so if the new bytes only clear bits (<code>(old &amp; new) === new</code>
        for every byte), just program over the top.</p>
        <p>The second habit makes tricks possible: a counter that clears one more bit per count gets 4096 counts out
        of a 512-byte page before it needs a single erase.</p>`,
      task: `Add the two habits to <code>writePage</code>, above the eraser.`,
      code: FLASH_HEAD + WRITEPAGE_HEAD + WRITEPAGE_TODO + WRITEPAGE_SHOW,
      probe: fns => need(fns, 'writePage', 'readPage', 'mem', 'erases') || (() => {
        const rand = F.rng(3), ref = F.flash(8);
        fns.mem.fill(0xff); fns.erases.fill(0);
        let cur = [0xff, 0xff, 0xff, 0xff];
        for (let k = 0; k < 300; k++) {
          const p = Math.floor(rand() * 2), kind = rand();
          let bytes;
          if (kind < 0.5) bytes = [...cur];
          else if (kind < 0.8) bytes = cur.map(b => b & ~(1 << Math.floor(rand() * 8)) & 0xff);
          else bytes = cur.map(() => Math.floor(rand() * 256));
          cur = bytes;
          let how;
          try { how = fns.writePage(p, bytes); } catch (e) { return [{ name: 'a day of writes', ok: false, why: 'It broke: ' + esc(e.message) }]; }
          const want = F.writePage(ref, p, bytes);
          const back = fns.readPage(p).slice(0, 4);
          if (JSON.stringify(back) !== JSON.stringify(bytes)) return [{ name: 'what was written can be read back', ok: false, why: `Write ${k + 1} put ${esc(JSON.stringify(bytes))} on page ${p}, but reading it back gives ${esc(JSON.stringify(back))}. (Programming without erasing only works when no bit has to go from 0 to 1.)` }];
          if (how !== want) return [{ name: 'each write says how it was done', ok: false, why: `Write ${k + 1} (page ${p}: ${esc(JSON.stringify(ref.read(p).slice(0, 4)))} was wanted) answered ${show(how)}; the least wear is ${show(want)}.` }];
        }
        return [
          { name: '300 writes: every one reads back right, and each was done the cheapest way', ok: true },
          eq('erases of pages 0 and 1', () => [fns.erases.slice(0, 2), ref.erases.slice(0, 2)]),
          eq('the pages no write touched were never erased', () => [fns.erases.slice(2), [0, 0, 0, 0, 0, 0]])];
      })(),
      check: passes,
      hints: ['<code>if (want.every((b, i) =&gt; b === old[i])) return \'same\'</code>', '<code>if (want.every((b, i) =&gt; (old[i] &amp; b) === b)) { program(p, want); return \'programmed\' }</code>'],
      solution: FLASH_HEAD + WRITEPAGE_HEAD + WRITEPAGE_BODY + WRITEPAGE_SHOW,
    },
    {
      quiz: { q: 'Your format stores script lines as text. The Teletype stores them compiled: op NUMBERS, 68 bytes a line. You add an op in the middle of your table. What happens to saved scenes in each design?', options: ['both are fine', 'text: fine, it is compiled again on load. Compiled: every op number after the new one now points at the wrong row, and the checksum still passes', 'text breaks; compiled is fine'], answer: 1,
        why: 'Stored op numbers make the table\'s ORDER part of the file format. The real firmware generates its numbering from the table (utils/op_enums.py writes op_enum.h), so its order is something to guard. Text costs parse time at load and can be bigger or smaller; in return, old scenes keep meaning what they said. Neither is wrong. It is a choice, and now you know what each one charges.',
        wrong: { 0: 'Follow one stored number, say 9, through a table that just grew a row at position 4.', 2: 'Text carries names, and names don\'t move when the table does.' } },
    },
    {
      screen: true,
      say: `<p>The capstone's last metre: a key goes down, a row of the screen changes.</p>
        <p><b>Keys.</b> A USB keyboard doesn't send letters. Every few milliseconds it sends an 8-byte
        <b>HID report</b>: the modifier keys, a spare byte, then the codes of up to six keys <i>held down right
        now</i>. A key press is a code that is in this report and wasn't in the last one (the starter does that
        comparison; the firmware's is <code>frame_compare</code>). The codes aren't ASCII: <code>a</code> is
        <code>0x04</code>. libavr32's <code>hid_to_ascii</code> adds <code>0x3D</code> to a letter, landing on
        capitals, which is why the Teletype only ever types capitals.</p>
        <p><b>Pixels.</b> The OLED is 128 by 64 pixels at 4 bits each, two pixels a byte: 4096 bytes for a full
        screen. The firmware cuts it into eight <b>regions</b> of 128 by 8 (<code>region line[8]</code>), each with a
        <b>dirty</b> flag. Whoever changes a row raises its flag; the 63 ms screen timer sends the flagged rows and
        nothing else. In live mode the line you type is row 7 and the message is row 6, as here.</p>
        <p>When your tests pass, click the dark screen and type: your firmware, end to end.</p>`,
      task: `Write <code>hidToChar</code>, the three kinds of key in <code>hidReport</code>, and <code>refresh</code>.`,
      code: CAP_HEAD + HID_TODO + CAP_TAIL,
      probe: fns => need(fns, 'hidToChar', 'hidReport', 'refresh', 'rows', 'dirty', 'script') || capTests(fns),
      check: passes,
      hints: ['hidToChar: <code>if (code &gt;= 0x04 &amp;&amp; code &lt;= 0x1D) return String.fromCharCode(code + 0x3D)</code>; digits the same with <code>0x1E</code>, <code>0x26</code> and <code>+ 0x13</code>; then <code>0x27</code>, <code>0x2C</code> and <code>0x37</code> one by one.', 'enter: <code>if (code === 0x28) { const msg = check(line); if (msg === \'OK\') script.push(line); rows[6] = msg; line = \'\'; dirty[6] = true; dirty[7] = true }</code>', 'backspace: <code>else if (code === 0x2A) { line = line.slice(0, -1); dirty[7] = true }</code>; a character: <code>else if (hidToChar(code) !== \'\') { line = line + hidToChar(code); dirty[7] = true }</code>', 'refresh: <code>if (!dirty[r]) continue</code>, then <code>dirty[r] = false; sent = sent + 512</code>'],
      solution: CAP_HEAD + HID_DONE + CAP_TAIL,
    },
  ],
  outro: `A key code in, a compiled line, a script, a delay slot, a queue that survives interrupts, bytes on the II bus, an image in flash that knows its own version, one dirty row sent to the screen. That is a script-language firmware, and you have written every part of it. The next one can be yours from the first line: pick a chip, pick a table of words, and start with <code>validate</code>.`,
};

export const deepLessons = [parser, time, patterns, interrupts, ii, scenes];

// ================================================================== puzzles

const DEPTH_START = PARSER + J`
// the most values the stack ever holds while this (valid) line runs
function maxDepth(line) {
  const c = compile(line)
  let depth = 0
  let most = 0

  return most
}

for (const line of ['ADD 1 ADD 2 ADD 3 4', 'ADD ADD 1 2 ADD 3 4', 'ADD ADD ADD ADD 1 2 3 4 5']) print(line, ' -> ', maxDepth(line))
`;
const DEPTH_DONE = DEPTH_START.replace(J`  let most = 0

  return most`, J`  let most = 0
  for (let idx = c.length - 1; idx >= 0; idx--) {
    const w = c.data[idx]
    if (w.tag === 'NUMBER') depth++
    else if (w.tag === 'OP') depth = depth - TABLE[w.value].params + (TABLE[w.value].returns ? 1 : 0)
    else depth = 0
    if (depth > most) most = depth
  }
  return most`);
const SNIFF_START = II_HEAD + JFM_HEAD + SC_HEAD + S16 + J`
// one message as a logic analyser shows it: every byte on the wire, the address byte first
function sniff(bytes) {
  return '?'
}

for (const bytes of [[0xE0, 0x09, 0x03, 0xBB, 0x20, 0x00], [0x62, 0x05, 0x06], [0x64, 0x10, 0x00, 0xFF, 0xFF], [0x82, 0x46, 0x07, 0xFF, 0x9C], [0xE1]]) {
  print(bytes.map(b => b.toString(16).padStart(2, '0')).join(' ').padEnd(20), sniff(bytes))
}
`;
const SNIFF_DONE = II_HEAD + JFM_HEAD + SC_HEAD + S16 + DECODE + J`
// one message as a logic analyser shows it: every byte on the wire, the address byte first
function sniff(bytes) {
  if (bytes[0] & 1) return 'READ'
  return decode({ addr: bytes[0] >> 1, data: bytes.slice(1) })
}

for (const bytes of [[0xE0, 0x09, 0x03, 0xBB, 0x20, 0x00], [0x62, 0x05, 0x06], [0x64, 0x10, 0x00, 0xFF, 0xFF], [0x82, 0x46, 0x07, 0xFF, 0x9C], [0xE1]]) {
  print(bytes.map(b => b.toString(16).padStart(2, '0')).join(' ').padEnd(20), sniff(bytes))
}
`;

export const deepPuzzles = [
  { id: 'tt-depth', title: 'how deep does the stack go?', bench: 'lab', lang: 'js',
    say: `<p>The firmware's value stack has 16 places (<code>STACK_SIZE</code>) and a command has at most 16 words
      (<code>COMMAND_MAX_LENGTH</code>). Is that always enough? Find out how deep a line really goes.</p>
      <p>Write <code>maxDepth(line)</code>: walk the compiled command right to left the way <code>validate</code>
      does, and give back the <b>largest</b> number of values the stack holds at any moment. A separator empties the
      stack. (Ignore the set rule: it only ever lowers the count.)</p>`,
    task: '<code>ADD ADD 1 2 ADD 3 4</code> reaches 3. A line of 16 words can never need more than 16 places: can you see why from your loop?',
    code: DEPTH_START,
    probe: fns => need(fns, 'maxDepth') || (() => {
      const m = F.machine();
      return ['ADD 1 ADD 2 ADD 3 4', 'ADD ADD 1 2 ADD 3 4', 'ADD ADD ADD ADD 1 2 3 4 5', 'CV 1 N 7', 'X', 'TR.P 1; ADD ADD 1 2 3', 'IF EQ X 3: CV 1 MUL 2 ADD 3 4', 'ADD 1 ADD 2 ADD 3 ADD 4 ADD 5 ADD 6 ADD 7 8', 'ADD ADD ADD ADD ADD ADD ADD 1 2 3 4 5 6 7 8']
        .map(l => eq(`maxDepth('${l}')`, () => [fns.maxDepth(l), m.maxDepth(l)]));
    })(),
    check: passes,
    hints: ['A number: <code>depth++</code>. An op: <code>depth = depth - op.params + (op.returns ? 1 : 0)</code>. A mod or a separator: <code>depth = 0</code>.', 'After each word: <code>if (depth &gt; most) most = depth</code>.', 'Why 16 is enough: only a number makes the stack grow past where it was, and a line has at most 16 words.'],
    solution: DEPTH_DONE },
  { id: 'tt-sniff', title: 'read the wire', bench: 'lab', lang: 'js',
    say: `<p>A logic analyser on the II bus shows you raw bytes, the <b>address byte</b> first: the 7-bit address
      moved up one place, with the read bit at the bottom. Turn a captured message back into the Teletype line that
      sent it.</p>
      <p>Write <code>sniff(bytes)</code>. If the read bit is set, answer <code>'READ'</code>. Otherwise find the
      address (<code>bytes[0] &gt;&gt; 1</code>) and decode the rest: <code>JF.NOTE pitch velocity</code>,
      <code>JF.TR channel state</code>, <code>SC.CV output value</code>, <code>SC.TR.P output</code>,
      <code>EX.P parameter value</code>. Anything else: <code>'?'</code>.</p>`,
    task: 'The five captures in the starter should read: <code>JF.NOTE 955 8192</code>, <code>SC.TR.P 7</code>, <code>SC.CV 101 -1</code>, <code>EX.P 7 -100</code>, <code>READ</code>.',
    code: SNIFF_START,
    probe: fns => need(fns, 'sniff') || [[0xe0, 0x09, 0x03, 0xbb, 0x20, 0x00], [0xe0, 0x09, 0xf9, 0x9a, 0x3f, 0xff], [0xe0, 0x01, 0x03, 0x01], [0x62, 0x05, 0x06], [0x62, 0x10, 0x00, 0x20, 0x00], [0x64, 0x10, 0x00, 0xff, 0xff], [0x66, 0x05, 0x63], [0x82, 0x46, 0x07, 0xff, 0x9c], [0xe1], [0x40, 0x01, 0x02]]
      .map(b => eq(`sniff(${b.map(x => x.toString(16).padStart(2, '0')).join(' ')})`, () => [fns.sniff(b), F.sniff(b)])),
    check: passes,
    hints: ['<code>if (bytes[0] &amp; 1) return \'READ\'</code>', 'The address is <code>bytes[0] &gt;&gt; 1</code>; the message is <code>bytes.slice(1)</code>, and its first byte is the command.', 'For the ER-301 (addresses 0x31 to 0x33): <code>output = (addr - ER301) * 100 + port + 1</code>. Use <code>s16</code> for every 16-bit value.'],
    solution: SNIFF_DONE },
];

/** the names the deep chapter's code defines, for the lab to find */
export const DEEP_NAMES = ['TABLE', 'MODS', 'words', 'compile', 'validate', 'check', 'process', 'postOf', 'maxDepth',
  'processTimers', 'delay', 'delAdd', 'delTick', 'underLoad',
  'newPattern', 'normIdx', 'pGet', 'pSet', 'pNext', 'addr', 'peek', 'poke', 'mem', 'tracker', 'turtle', 'turtleMove', 'turtleGet', 'turtleSet',
  'chip', 'irqPoint', 'irqsPause', 'irqsResume', 'eventPost', 'eventNext', 'pending', 'waiting', 'isrTrigger', 'handleTrigger',
  'addrByte', 'be16', 'jfNote', 'jfTr', 'scCv', 'scTrPulse', 'exParam', 's16', 'decode', 'wireMs', 'sniff',
  'fletcher16', 'pack', 'checkImage', 'unpack', 'erases', 'readPage', 'writePage',
  'hidToChar', 'hidReport', 'refresh', 'rows', 'dirty', 'script', 'sent', 'key', 'draw'];

export const deepTests = [
  { name: 'the reference validate refuses what the Teletype refuses', run: async () => {
    const m = F.machine();
    const got = ['CV 1 N 7', 'ADD 1', 'ADD 1 2 3', 'ADD 1 TR.P 2', 'EVERY 2: IF X: TR.P 1', 'IF X Y'].map(m.check);
    const want = ['OK', 'NOT ENOUGH PARAMS: ADD', 'TOO MANY PARAMS', 'MOVE LEFT: TR.P', 'MOD NOT ALLOWED HERE: IF', 'NEED PRE SEPARATOR: IF'];
    return JSON.stringify(got) === JSON.stringify(want) ? true : JSON.stringify(got);
  } },
  { name: 'a scene image survives the trip and refuses damage', run: async () => {
    const img = F.pack({ lines: ['TR.P 1'], pattern: F.newPattern([1, -2, 3]) });
    const back = F.unpack(img), hit = [...img]; hit[9] ^= 1;
    return back.status === 'OK' && back.scene.pattern.val[1] === -2 && F.checkImage(hit) === 'DAMAGED' ? true : JSON.stringify([back.status, F.checkImage(hit)]);
  } },
];
