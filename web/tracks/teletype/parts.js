// The learner's Teletype-style interpreter, piece by piece (each lesson's finished code).

export const BUDGET = `const FLASH = 512 * 1024   // bytes of program memory on the AT32UC3B0512
const RAM = 96 * 1024      // bytes of working memory

// how much of the chip's flash a firmware of this many bytes fills, in percent
function percentOfFlash(bytes) {
  return bytes / FLASH * 100
}
`;

export const TOKENIZE = `// a line -> its words, in capitals: 'cv 1  n 7' -> ['CV', '1', 'N', '7']
function tokenize(line) {
  return line.trim().toUpperCase().split(/\\s+/).filter(t => t !== '')
}
`;

export const IS_NUMBER = `// '12' and '-3' are numbers; 'ADD' and 'X' aren't
function isNumber(t) {
  return /^-?\\d+$/.test(t)
}
`;

export const SPLIT = `// 'IF X: TR.P 1; TR.P 2' -> { pre: ['IF', 'X'], cmds: [['TR.P', '1'], ['TR.P', '2']] }
function splitLine(line) {
  let pre = null
  let body = line
  const colon = line.indexOf(':')
  if (colon >= 0) {
    pre = tokenize(line.slice(0, colon))
    body = line.slice(colon + 1)
  }
  const cmds = body.split(';').map(tokenize).filter(c => c.length > 0)
  return { pre, cmds }
}
`;

export const READING = TOKENIZE + '\n' + IS_NUMBER + '\n' + SPLIT;

export const EVAL_ADD = `// read a command right to left, keeping a stack of numbers
function evaluate(tokens) {
  const stack = []
  for (let i = tokens.length - 1; i >= 0; i--) {
    const t = tokens[i]
    if (isNumber(t)) {
      stack.push(Number(t))
    } else if (t === 'ADD') {
      const a = stack.pop()
      const b = stack.pop()
      stack.push(a + b)
    }
  }
  return stack.pop()
}
`;

export const OPS_MATH = `// the op table: each word, how many values it takes, and what it does with them
const OPS = {
  ADD: { args: 2, run: (a, b) => a + b },
  SUB: { args: 2, run: (a, b) => a - b },
  MUL: { args: 2, run: (a, b) => a * b },
  DIV: { args: 2, run: (a, b) => (b === 0 ? 0 : Math.trunc(a / b)) },
  MOD: { args: 2, run: (a, b) => (b === 0 ? 0 : a % b) },
  EQ: { args: 2, run: (a, b) => (a === b ? 1 : 0) },
  LT: { args: 2, run: (a, b) => (a < b ? 1 : 0) },
  GT: { args: 2, run: (a, b) => (a > b ? 1 : 0) },
}
`;

export const EVAL_TABLE = `function evaluate(tokens) {
  const stack = []
  for (let i = tokens.length - 1; i >= 0; i--) {
    const t = tokens[i]
    if (isNumber(t)) {
      stack.push(Number(t))
      continue
    }
    const op = OPS[t]
    const args = []
    for (let k = 0; k < op.args; k++) args.push(stack.pop())
    stack.push(op.run(...args))
  }
  return stack.pop()
}
`;

export const EVAL_ERRORS = `function evaluate(tokens) {
  const stack = []
  for (let i = tokens.length - 1; i >= 0; i--) {
    const t = tokens[i]
    if (isNumber(t)) {
      stack.push(Number(t))
      continue
    }
    const op = OPS[t]
    if (!op) return \`I don't know \${t}\`
    if (stack.length < op.args) return \`\${t} needs \${op.args} values\`
    const args = []
    for (let k = 0; k < op.args; k++) args.push(stack.pop())
    stack.push(op.run(...args))
  }
  return stack.pop()
}
`;

export const VARS = `// the eight variables, with Teletype's starting values
const vars = { A: 1, B: 2, C: 3, D: 4, X: 0, Y: 0, Z: 0, T: 0 }

// each becomes an op: read it with no values, or write it (when it comes first, with one value after it)
for (const name of Object.keys(vars)) {
  OPS[name] = { args: 0, run: () => vars[name], write: v => { vars[name] = v } }
}
`;

export const EVAL_SET = `function evaluate(tokens) {
  const stack = []
  for (let i = tokens.length - 1; i >= 0; i--) {
    const t = tokens[i]
    if (isNumber(t)) {
      stack.push(Number(t))
      continue
    }
    const op = OPS[t]
    if (!op) return \`I don't know \${t}\`
    // first in the command, and one more value than it reads: write instead of read
    if (i === 0 && op.write && stack.length >= op.args + 1) {
      const args = []
      for (let k = 0; k < op.args + 1; k++) args.push(stack.pop())
      op.write(...args)
      continue
    }
    if (stack.length < op.args) return \`\${t} needs \${op.args} values\`
    const args = []
    for (let k = 0; k < op.args; k++) args.push(stack.pop())
    const result = op.run(...args)
    if (result !== undefined) stack.push(result)
  }
  return stack.pop()
}
`;

export const OUTPUTS = `let now = 0                                    // the time in milliseconds (the main loop moves it)
const outputs = { cv: [0, 0, 0, 0], tr: [0, 0, 0, 0], pulses: [] }

OPS.N = { args: 1, run: n => Math.floor(n * 16384 / 120) }    // semitones -> CV: N 12 is one volt
OPS.V = { args: 1, run: v => Math.floor(v * 1638.4) }         // volts -> CV

// CV 1 reads output 1; CV 1 955 sets it (kept between 0 and 16383, which is 10 V)
OPS.CV = {
  args: 1,
  run: ch => outputs.cv[ch - 1],
  write: (ch, value) => { outputs.cv[ch - 1] = Math.max(0, Math.min(16383, value)) },
}

// TR.P 1: a pulse on trigger output 1 (gives nothing back)
OPS['TR.P'] = {
  args: 1,
  run: ch => {
    outputs.tr[ch - 1] = 1
    outputs.pulses.push({ t: now, ch })
  },
}
`;

export const SCENE = `// a scene: '#1', '#M', '#I' headings, each followed by its script's lines
let scripts = {}
function loadScene(text) {
  scripts = {}
  let name = null
  for (const line of text.split('\\n')) {
    const head = line.trim().match(/^#([1-8MI])$/i)
    if (head) {
      name = head[1].toUpperCase()
      scripts[name] = []
    } else if (name && line.trim() !== '') {
      scripts[name].push(line)
    }
  }
  now = 0
  metro.ms = 1000
  metro.next = 1000
  queue.length = 0
  outputs.pulses = []
}
`;

export const RUNLINE = `// run each command of a line (no PRE yet)
function runLine(line) {
  const { cmds } = splitLine(line)
  for (const c of cmds) evaluate(c)
}
`;

export const METRO_OP = `const metro = { ms: 1000, next: 1000 }
const queue = []                                // events waiting: { t, type: 'trigger', n }

// M reads or sets the metronome's period (25 ms at the least)
OPS.M = {
  args: 0,
  run: () => metro.ms,
  write: ms => {
    metro.ms = Math.max(25, ms)
    metro.next = now + metro.ms
  },
}
`;

export const HANDLE = `function runScript(name) {
  for (const line of scripts[name] || []) runLine(line)
}

// an event arrives: run the script it asks for
function handle(e) {
  if (e.type === 'trigger') runScript(String(e.n))
  if (e.type === 'metro') runScript('M')
}
`;

export const TICK = `// the main loop: called once every millisecond
function tick() {
  now = now + 1
  while (queue.length > 0 && queue[0].t <= now) handle(queue.shift())
  if (now >= metro.next) {
    metro.next = now + metro.ms
    handle({ type: 'metro' })
  }
}
`;

export const CORE = READING + '\n' + OPS_MATH + '\n' + VARS + '\n' + EVAL_SET + '\n' + OUTPUTS + '\n' + METRO_OP + '\n' + SCENE;
export const MACHINE = CORE + '\n' + RUNLINE + '\n' + HANDLE + '\n' + TICK;

export const PRE = `const everyCount = {}

// a line with a PRE: decide whether (or how often) to run its commands
function runLine(line) {
  const { pre, cmds } = splitLine(line)
  const run = () => { for (const c of cmds) evaluate(c) }
  if (pre === null) return run()
  const name = pre[0]
  const args = pre.slice(1)
  if (name === 'IF') {
    if (evaluate(args) !== 0) run()
  } else if (name === 'EVERY') {
    everyCount[line] = (everyCount[line] || 0) + 1
    if (everyCount[line] >= evaluate(args)) {
      everyCount[line] = 0
      run()
    }
  } else if (name === 'L') {
    const from = Number(args[0])
    const to = Number(args[1])
    for (let i = from; i <= to; i++) {
      vars.I = i
      run()
    }
  }
}
OPS.I = { args: 0, run: () => vars.I, write: v => { vars.I = v } }
vars.I = 0
`;

// the C lesson
export const C_EVAL_START = `#include <stdio.h>
#include <stdlib.h>
#include <string.h>
#include <stdint.h>

#define MAX_TOKENS 16

// evaluate one prefix command: right to left, with a stack of fixed size
int16_t eval(char *line) {
  char *tok[MAX_TOKENS];
  int n = 0;
  for (char *t = strtok(line, " "); t != NULL && n < MAX_TOKENS; t = strtok(NULL, " ")) tok[n++] = t;

  int16_t stack[MAX_TOKENS];
  int top = 0;                                  // how many values are on the stack
  for (int i = n - 1; i >= 0; i--) {
    char *t = tok[i];
    // a number: stack[top++] = atoi(t);
    // ADD, SUB or MUL: pop two (a = stack[--top], then b), push the result
  }
  return top > 0 ? stack[top - 1] : 0;
}

int main(void) {
  const char *lines[] = { "ADD 2 3", "MUL ADD 1 2 4", "SUB 10 MUL 2 3", "ADD 1 ADD 1 ADD 1 1" };
  for (int k = 0; k < 4; k++) {
    char buf[64];
    strcpy(buf, lines[k]);                      // strtok writes into the string, so work on a copy
    printf("%s = %d\\n", lines[k], eval(buf));
  }
  return 0;
}
`;
export const C_EVAL = C_EVAL_START.replace(`    // a number: stack[top++] = atoi(t);
    // ADD, SUB or MUL: pop two (a = stack[--top], then b), push the result
`, `    if ((t[0] >= '0' && t[0] <= '9') || (t[0] == '-' && t[1] != 0)) {
      stack[top++] = atoi(t);
      continue;
    }
    int16_t a = stack[--top];
    int16_t b = stack[--top];
    if (strcmp(t, "ADD") == 0) stack[top++] = a + b;
    else if (strcmp(t, "SUB") == 0) stack[top++] = a - b;
    else if (strcmp(t, "MUL") == 0) stack[top++] = a * b;
`);

export const HEX = `// one line of an Intel HEX file: ':' count address type data... checksum, all in hex
function parseHexLine(line) {
  const byte = k => parseInt(line.slice(1 + k * 2, 3 + k * 2), 16)    // the k-th byte after the ':'
  const count = byte(0)
  const address = byte(1) * 256 + byte(2)
  const type = byte(3)
  const data = []
  for (let k = 0; k < count; k++) data.push(byte(4 + k))
  let sum = 0
  for (let k = 0; k < count + 5; k++) sum += byte(k)
  return { count, address, type, data, ok: line[0] === ':' && sum % 256 === 0 }
}
`;
