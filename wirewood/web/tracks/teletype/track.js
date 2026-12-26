// teletype: build firmware like the Teletype's. You write a Teletype-style interpreter in JavaScript
// (tokenizer, a right-to-left stack evaluator, an op table, variables, outputs, a main loop with
// triggers and a metronome, PRE), then the evaluator in C, then follow your own Orca Seaflake port
// from C source to a .hex on the module. The bench tests your functions against a reference
// interpreter (tt.js) and draws a faceplate from your interpreter's state.
import { deepLessons, deepPuzzles, DEEP_NAMES, deepTests } from './lessons-deep.js';
import { cBench, passes } from './lab.js';
import { ttLab } from './bench.js';
import { simulate, compileLine, N as refN } from './tt.js';
import * as P from './parts.js';

const NAMES = [...DEEP_NAMES, 'FLASH', 'RAM', 'percentOfFlash', 'tokenize', 'isNumber', 'splitLine', 'evaluate', 'OPS', 'vars', 'now', 'outputs',
  'scripts', 'loadScene', 'runLine', 'runScript', 'handle', 'tick', 'metro', 'queue', 'everyCount', 'parseHexLine', 'checksum'];

// ------------------------------------------------------------------ test helpers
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
    : { name: `<code>${esc(name)}</code>`, ok, why: `It gave ${esc(show(got))}, but the reference gives ${esc(show(want))}.` };
}
/** what the reference interpreter prints for one live line */
const refValue = line => simulate(line, { ms: 0 }).prints.map(p => p.value)[0];
const refSplit = line => { const c = compileLine(line); return { pre: c.pre ? [c.pre.name, ...c.pre.args] : null, cmds: c.cmds }; };
/** run a scene on their machine for ms milliseconds, with triggers, and compare the pulses with the reference */
function scene(fns, text, ms, triggers, label) {
  const ref = simulate(text, { ms, triggers }).tr.filter(e => e.v).map(e => ({ t: e.t, ch: e.ch }));
  let mine;
  try {
    fns.loadScene(text); fns.runScript('I');
    for (const [t, n] of triggers) fns.queue.push({ t, type: 'trigger', n });
    for (let k = 0; k < ms; k++) fns.tick();
    mine = fns.outputs.pulses.map(p => ({ t: p.t, ch: p.ch }));
  } catch (e) { return { name: label, ok: false, why: 'Your code broke: ' + esc(e.message) }; }
  const k = ref.findIndex((p, i) => !mine[i] || mine[i].t !== p.t || mine[i].ch !== p.ch);
  const ok = k < 0 && mine.length === ref.length;
  const at = k < 0 ? ref.length : k;
  const why = ok ? '' : ref[at] ? `Pulse ${at + 1} should be TR ${ref[at].ch} at ${ref[at].t} ms; yours ${mine[at] ? `was TR ${mine[at].ch} at ${mine[at].t} ms` : 'never came'}.` : `Yours made ${mine.length} pulses; the reference makes ${ref.length}. The extra one: TR ${mine[at].ch} at ${mine[at].t} ms.`;
  return { name: label + ` (${ref.length} pulses)`, ok, why };
}
/** a reference Intel HEX parse, to compare with */
function hexRef(line) {
  const b = k => parseInt(line.slice(1 + k * 2, 3 + k * 2), 16);
  const count = b(0), data = [];
  for (let k = 0; k < count; k++) data.push(b(4 + k));
  let sum = 0; for (let k = 0; k < count + 5; k++) sum += b(k);
  return { count, address: b(1) * 256 + b(2), type: b(3), data, ok: line[0] === ':' && sum % 256 === 0 };
}
const HEX_LINES = [':0200000480007A', ':10000000481FD70380002028E08F10000000000068', ':04000005800000086F', ':00000001FF', ':0200000480007B'];

const LIVE = '#I\nM 200\n\n#M\nX MOD ADD X 1 8\nCV 1 N MUL X 2\nTR.P 1\n\n#1\nM 100\n\n#2\nM 400\n';
const EVERY_ONLY = P.PRE.replace(/  } else if \(name === 'L'\) \{[\s\S]*?\n  }\n}/, '  }\n}').replace(/\nOPS\.I = [\s\S]*$/, '\n');

export default {
  id: 'teletype', name: 'teletype', tagline: 'build firmware like the Teletype\'s', glyph: 'TT', color: '#2d2d2b', ink: '#ebebeb', order: 5, hp: 8,
  lang: 'js',
  css: 'tracks/teletype/style.css',
  about: `<p>You already speak Teletype. Here you build what's underneath: the <b>interpreter</b> that reads
    <code>CV 1 N 7</code> and turns it into a voltage, and the <b>firmware</b> around it, a main loop answering
    triggers and a metronome. You write it in JavaScript first (a tokenizer, a right-to-left stack, an op table,
    variables, outputs, events, PRE), with a faceplate on the bench drawn from <i>your</i> interpreter.</p>
    <p>Then the real thing: the evaluator in C with fixed arrays, and the road your own <b>Orca Seaflake</b> port
    takes from C source to a <code>.hex</code> on the module: the AVR32 toolchain in Docker, the linker script,
    Intel HEX, and flashing over DFU without bricking anything. No programming needed to start.</p>`,
  benches: {
    lab: ttLab(NAMES),
    machine: ttLab(NAMES, { always: true, title: 'your teletype' }),
    c: cBench,
  },

  lessons: [
    // ---------------------------------------------------------------- 1
    {
      id: 'firmware', title: 'what firmware is', minutes: 10, bench: 'lab',
      blurb: 'no operating system, one main loop, and a very small chip',
      steps: [
        {
          say: `<p>Your Mac runs an operating system that juggles hundreds of programs. A Eurorack module runs
            <b>one</b> program, from power-on until power-off, straight on its chip: that program is the
            <b>firmware</b>.</p>
            <p>The Teletype's chip is an <b>AT32UC3B0512</b>, a 32-bit AVR32 microcontroller: <b>512 KB</b> of
            <b>flash</b> (where the program lives, kept with the power off) and <b>96 KB</b> of <b>RAM</b> (working memory,
            wiped at power-off). Your Mac has about a hundred thousand times more of both.</p>
            <p>The firmware's shape is always the same: set everything up, then loop forever:</p>
            <pre>int main(void) {
    initialize_module();
    while (true) {
        check_events();      // a key, a trigger, a timer tick? handle it
    }
}</pre>
            <p>That's the real <code>main()</code> in your Orca Seaflake's <code>module/main.c</code>, trimmed.
            Things that can't wait (a trigger at a jack, the 1 ms timer) <b>interrupt</b> the loop: the chip stops what it's
            doing, runs a tiny handler that adds an <b>event</b> to a queue, and goes back. The loop handles the queue.</p>`,
        },
        {
          say: `<p>Time to write some JavaScript (no programming needed: here's all you need). A <b>constant</b> names a
            number: <code>const FLASH = 512 * 1024</code> (a KB is 1024 bytes; <code>*</code> multiplies). A
            <b>function</b> is a named recipe: it takes values in its brackets and hands one back with <code>return</code>.</p>
            <p>Your Orca Seaflake's <code>.hex</code> holds a firmware of 262,286 bytes. How full is the chip?</p>`,
          task: `Make <code>percentOfFlash(bytes)</code> return how many percent of the flash that is (bytes ÷ FLASH × 100; <code>/</code> divides).`,
          code: `const FLASH = 512 * 1024   // bytes of program memory on the AT32UC3B0512\nconst RAM = 96 * 1024      // bytes of working memory\n\n// how much of the chip's flash a firmware of this many bytes fills, in percent\nfunction percentOfFlash(bytes) {\n  return 0\n}\n\nprint(percentOfFlash(262286))\n`,
          probe: fns => need(fns, 'percentOfFlash') || [
            eq('percentOfFlash(524288)', () => [fns.percentOfFlash(524288), 100]),
            eq('percentOfFlash(262286), to 2 places', () => [Math.round(fns.percentOfFlash(262286) * 100) / 100, 50.03]),
            eq('percentOfFlash(0)', () => [fns.percentOfFlash(0), 0])],
          check: passes,
          solution: P.BUDGET + '\nprint(percentOfFlash(262286))\n',
        },
        {
          quiz: { q: 'Your Seaflake port uses about 85 KB of the 96 KB RAM. What lives in RAM?', options: ['the program\'s instructions', 'what changes while it runs: the grid, locks, notes waiting to end', 'nothing, it\'s for later'], answer: 1,
            why: 'Instructions and constant tables sit in flash; everything that changes (the 80 × 40 grid, the lock bits, the note queue) needs RAM. That\'s why there was no room left for another screensaver dream.' },
        },
        {
          quiz: { q: 'A trigger arrives while the firmware is drawing the screen. What happens?', options: ['it\'s lost', 'an interrupt notes it as an event; the main loop handles it a moment later', 'the screen drawing is thrown away'], answer: 1,
            why: 'Interrupt handlers are kept tiny on purpose: note it, queue it, return. The heavy work happens in the loop.' },
        },
      ],
      outro: `One program, a loop, a queue of events, and a chip with less memory than a photo. That's firmware.`,
    },

    // ---------------------------------------------------------------- 2
    {
      id: 'tokens', title: 'a tokenizer', minutes: 14, bench: 'lab',
      blurb: 'turning a line of text into words: split, numbers, PRE and ;',
      steps: [
        {
          say: `<p>Before a line can run, it has to be cut into <b>tokens</b>: words. <code>cv 1  n 7</code> becomes the list
            <code>['CV', '1', 'N', '7']</code>.</p>
            <p>Strings have tools you chain with dots: <code>.trim()</code> drops spaces at both ends, <code>.toUpperCase()</code>
            makes capitals, <code>.split(/\\s+/)</code> cuts at every run of spaces. (<code>/\\s+/</code> is a <b>regular
            expression</b>, a tiny pattern language: <code>\\s</code> is a space, <code>+</code> means one or more.)
            <code>.filter(t =&gt; t !== '')</code> keeps only the words that aren't empty; <code>t =&gt; ...</code> is a
            small function written in place.</p>`,
          task: `Write <code>tokenize(line)</code> by chaining those four.`,
          code: `// a line -> its words, in capitals: 'cv 1  n 7' -> ['CV', '1', 'N', '7']\nfunction tokenize(line) {\n  return []\n}\n\nprint(tokenize('cv 1  n 7'))\n`,
          probe: fns => need(fns, 'tokenize') || [
            eq("tokenize('cv 1  n 7')", () => [fns.tokenize('cv 1  n 7'), ['CV', '1', 'N', '7']]),
            eq("tokenize('  TR.P 1 ')", () => [fns.tokenize('  TR.P 1 '), ['TR.P', '1']]),
            eq("tokenize('')", () => [fns.tokenize(''), []])],
          check: passes,
          hints: ['<code>return line.trim().toUpperCase().split(/\\s+/).filter(t =&gt; t !== \'\')</code>'],
          solution: P.TOKENIZE + `\nprint(tokenize('cv 1  n 7'))\n`,
        },
        {
          say: `<p>The evaluator has to tell numbers from words. Another regular expression: <code>/^-?\\d+$/</code> means
            "from the start (<code>^</code>), maybe a minus (<code>-?</code>), one or more digits (<code>\\d+</code>), then
            the end (<code>$</code>)". <code>.test(t)</code> answers true or false.</p>
            <p>The real Teletype does this once, when you press enter, and stores each word with a <b>tag</b> (NUMBER,
            OP, MOD, SUB_SEP...), so running a script never has to read text again.</p>`,
          task: `Write <code>isNumber(t)</code>.`,
          code: P.TOKENIZE + `\n// '12' and '-3' are numbers; 'ADD' and 'X' aren't\nfunction isNumber(t) {\n  return false\n}\n\nprint(isNumber('12'), isNumber('ADD'))\n`,
          probe: fns => need(fns, 'isNumber') || [['12', true], ['-3', true], ['0', true], ['ADD', false], ['X', false], ['1.5', false], ['-', false]].map(([t, w]) => eq(`isNumber('${t}')`, () => [fns.isNumber(t), w])),
          check: passes,
          hints: ['<code>return /^-?\\d+$/.test(t)</code>'],
          solution: P.TOKENIZE + '\n' + P.IS_NUMBER + `\nprint(isNumber('12'), isNumber('ADD'))\n`,
        },
        {
          say: `<p>Two separators to find before tokenizing: the <b>colon</b> splits a PRE from its commands
            (<code>IF X: TR.P 1</code>), and <b>semicolons</b> split commands (<code>X 1; Y 2</code>).</p>
            <p><code>line.indexOf(':')</code> is where the colon is (or -1); <code>line.slice(a, b)</code> cuts a piece out.
            <code>.map(tokenize)</code> runs tokenize on every piece of a list. The answer is an <b>object</b>, a bundle
            of named values: <code>{ pre, cmds }</code>.</p>`,
          task: `Finish <code>splitLine</code>: when there's a colon, the part before it is the PRE and the rest is the body.`,
          code: P.TOKENIZE + '\n' + P.IS_NUMBER + `\n// 'IF X: TR.P 1; TR.P 2' -> { pre: ['IF', 'X'], cmds: [['TR.P', '1'], ['TR.P', '2']] }\nfunction splitLine(line) {\n  let pre = null\n  let body = line\n  const colon = line.indexOf(':')\n  if (colon >= 0) {\n    // pre: the words before the colon; body: what comes after it\n  }\n  const cmds = body.split(';').map(tokenize).filter(c => c.length > 0)\n  return { pre, cmds }\n}\n\nprint(splitLine('IF X: TR.P 1; TR.P 2'))\n`,
          probe: fns => need(fns, 'splitLine') || ['TR.P 1', 'X 1; Y 2', 'IF EQ X 0: TR.P 1', 'every 4: tr.p 2; tr.p 3', 'L 1 4: TR.P I'].map(l => eq(`splitLine('${l}')`, () => [fns.splitLine(l), refSplit(l)])),
          check: passes,
          hints: ['<code>pre = tokenize(line.slice(0, colon))</code>', '<code>body = line.slice(colon + 1)</code>'],
          solution: P.READING + `\nprint(splitLine('IF X: TR.P 1; TR.P 2'))\n`,
        },
      ],
      outro: `Text in, tokens out. Every language you'll ever use starts with a step like this one.`,
    },

    // ---------------------------------------------------------------- 3
    {
      id: 'stack', title: 'prefix with a stack', minutes: 16, bench: 'lab',
      blurb: 'read right to left, push numbers, let ops pop their arguments',
      steps: [
        {
          say: `<p>How does <code>MUL ADD 1 2 4</code> become 12 with no brackets? Read it <b>from the right</b>, keeping a
            <b>stack</b> (a pile) of numbers. A number goes on top of the pile (<code>push</code>). An operator takes
            (<code>pop</code>) as many as it needs off the top, and pushes its answer.</p>
            <pre>4        pile: 4
2        pile: 4 2
1        pile: 4 2 1
ADD      pops 1 and 2, pushes 3      pile: 4 3
MUL      pops 3 and 4, pushes 12     pile: 12</pre>
            <p>This loop counts <i>down</i>: <code>for (let i = tokens.length - 1; i &gt;= 0; i--)</code>.</p>`,
          task: `Finish <code>evaluate</code> for numbers and ADD: push numbers (<code>Number(t)</code> turns '3' into 3), and for ADD pop two and push their sum.`,
          code: P.READING + `\n// read a command right to left, keeping a stack of numbers\nfunction evaluate(tokens) {\n  const stack = []\n  for (let i = tokens.length - 1; i >= 0; i--) {\n    const t = tokens[i]\n    if (isNumber(t)) {\n      // push it\n    } else if (t === 'ADD') {\n      // pop two, push the sum\n    }\n  }\n  return stack.pop()\n}\n\nprint(evaluate(tokenize('ADD 1 ADD 2 3')))\n`,
          probe: fns => need(fns, 'evaluate') || ['7', 'ADD 2 3', 'ADD 1 ADD 2 3', 'ADD ADD 1 2 ADD 3 4'].map(l => eq(`evaluate(tokenize('${l}'))`, () => [fns.evaluate(fns.tokenize(l)), refValue(l)])),
          check: passes,
          hints: ['<code>stack.push(Number(t))</code>', '<code>const a = stack.pop()</code>, <code>const b = stack.pop()</code>, <code>stack.push(a + b)</code>'],
          solution: P.READING + '\n' + P.EVAL_ADD + `\nprint(evaluate(tokenize('ADD 1 ADD 2 3')))\n`,
        },
        {
          say: `<p>One <code>if</code> per operator won't scale to Teletype's hundreds. Instead, an <b>op table</b>: an object
            from each word to how many values it takes (<code>args</code>) and a function that does the work
            (<code>run</code>). The real Teletype has exactly this, in C:</p>
            <pre>const tele_op_t op_ADD = MAKE_GET_OP(ADD, op_ADD_get, 2, true);
static void op_ADD_get(..., command_state_t *cs) {
    cs_push(cs, cs_pop(cs) + cs_pop(cs));
}</pre>
            <p>In the loop: look the word up (<code>OPS[t]</code>), pop <code>op.args</code> values into a list, and push
            <code>op.run(...args)</code> (the <code>...</code> spreads the list into the brackets). The first value popped is
            the leftmost argument: in <code>SUB 10 3</code>, a is 10.</p>`,
          task: `Finish <code>evaluate</code> with the table.`,
          code: P.READING + '\n' + P.OPS_MATH + `\nfunction evaluate(tokens) {\n  const stack = []\n  for (let i = tokens.length - 1; i >= 0; i--) {\n    const t = tokens[i]\n    if (isNumber(t)) {\n      stack.push(Number(t))\n      continue\n    }\n    const op = OPS[t]\n    const args = []\n    // pop op.args values into args, then push op.run(...args)\n  }\n  return stack.pop()\n}\n\nprint(evaluate(tokenize('MUL ADD 1 2 4')))\n`,
          probe: fns => need(fns, 'evaluate', 'OPS') || ['MUL ADD 1 2 4', 'SUB 10 MUL 2 3', 'SUB 3 10', 'DIV 7 2', 'MOD 7 3', 'EQ 3 3', 'LT 4 2', 'GT 4 2'].map(l => eq(`evaluate(tokenize('${l}'))`, () => [fns.evaluate(fns.tokenize(l)), refValue(l)])),
          check: passes,
          hints: ['<code>for (let k = 0; k &lt; op.args; k++) args.push(stack.pop())</code>', '<code>stack.push(op.run(...args))</code>'],
          solution: P.READING + '\n' + P.OPS_MATH + '\n' + P.EVAL_TABLE + `\nprint(evaluate(tokenize('MUL ADD 1 2 4')))\n`,
        },
        {
          say: `<p>Mistakes: a word that isn't in the table, or an op without enough values (<code>ADD 1</code>). Return a
            message instead of a number, so the screen can show it. The real Teletype checks this before it ever runs a line
            (it says <i>NOT ENOUGH PARAMS</i>), by walking the line and counting the stack: the same walk, without doing the
            sums.</p><p>A <b>template string</b>, in backticks, fills in values: <code>\`I don't know \${t}\`</code>.</p>`,
          task: `Return a message for an unknown word and for too few values.`,
          code: P.READING + '\n' + P.OPS_MATH + '\n' + P.EVAL_TABLE.replace('    const op = OPS[t]\n', '    const op = OPS[t]\n    // no op? not enough values? return a message\n') + `\nprint(evaluate(tokenize('ADD 1')))\n`,
          probe: fns => need(fns, 'evaluate') || [
            { name: '<code>ADD 1</code> gives a message', ok: (() => { try { return typeof fns.evaluate(['ADD', '1']) === 'string'; } catch (e) { return false; } })(), why: 'With one value on the stack, ADD should return a message (a string).' },
            { name: '<code>FOO 2</code> gives a message', ok: (() => { try { return typeof fns.evaluate(['FOO', '2']) === 'string'; } catch (e) { return false; } })(), why: 'FOO isn\'t in OPS: return a message.' },
            eq('evaluate(tokenize(\'ADD 2 3\')) still works', () => [fns.evaluate(['ADD', '2', '3']), 5])],
          check: passes,
          hints: ['<code>if (!op) return \`I don\'t know \${t}\`</code>', '<code>if (stack.length &lt; op.args) return \`\${t} needs \${op.args} values\`</code>'],
          solution: P.READING + '\n' + P.OPS_MATH + '\n' + P.EVAL_ERRORS + `\nprint(evaluate(tokenize('ADD 1')))\n`,
        },
        {
          quiz: { q: 'Right to left, <code>SUB 10 3</code>: 3 is pushed, then 10. SUB pops a, then b. What are they?', options: ['a = 3, b = 10', 'a = 10, b = 3'], answer: 1,
            why: 'The last value pushed comes off first: 10 was pushed last, so a = 10, and SUB gives 10 - 3 = 7. Prefix order survives the trip.' },
        },
      ],
      outro: `A loop, a pile and a table: that's the whole Teletype language engine. Everything else is more rows in the table.`,
    },

    // ---------------------------------------------------------------- 4
    {
      id: 'variables', title: 'variables: get and set', minutes: 12, bench: 'lab',
      blurb: 'one rule decides whether X reads or writes',
      steps: [
        {
          say: `<p><code>X</code> reads a variable; <code>X 5</code> writes it. How does the evaluator know? Teletype's rule
            (from <code>process_command</code> in its <code>src/teletype.c</code>):</p>
            <pre>// if we're in the first command position, and there is a set fn
// pointer and we have enough params, then run set, else run get
if (idx == sub_start &amp;&amp; op-&gt;set != NULL &amp;&amp;
    cs_stack_size(&amp;cs) &gt;= op-&gt;params + 1)
    op-&gt;set(...);
else
    op-&gt;get(...);</pre>
            <p>So each variable becomes a table entry with a <code>run</code> (read) and a <code>write</code>. The starter makes
            all eight with a loop. Your part is the rule, in <code>evaluate</code>.</p>`,
          task: `Add the setter rule: when <code>i === 0</code>, the op has a <code>write</code>, and the stack holds at least <code>op.args + 1</code> values, pop that many and call <code>op.write(...)</code>.`,
          code: P.READING + '\n' + P.OPS_MATH + '\n' + P.VARS + '\n' + P.EVAL_SET.replace(`    // first in the command, and one more value than it reads: write instead of read
    if (i === 0 && op.write && stack.length >= op.args + 1) {
      const args = []
      for (let k = 0; k < op.args + 1; k++) args.push(stack.pop())
      op.write(...args)
      continue
    }
`, `    // first in the command, and one more value than it reads: write instead of read
`) + `\nfor (const line of ['X 5', 'X ADD X 1', 'X']) print(line, '->', evaluate(tokenize(line)))\n`,
          probe: fns => {
            const miss = need(fns, 'evaluate', 'vars'); if (miss) return miss;
            const lines = ['X 5', 'X', 'X ADD X 1', 'X', 'ADD A B', 'Y MUL X 2', 'Y', 'T SUB D C', 'T'];
            const want = simulate(lines.join('\n'), { ms: 0 }).prints.map(p => p.value);
            let got;
            try { got = lines.map(l => fns.evaluate(fns.tokenize(l))).filter(v => v !== undefined); } catch (e) { return [{ name: 'the lines run', ok: false, why: esc(e.message) }]; }
            return [eq(lines.join(' / ') + ': the values shown', () => [got, want])];
          },
          check: passes,
          hints: ['<code>if (i === 0 &amp;&amp; op.write &amp;&amp; stack.length &gt;= op.args + 1) {</code> pop <code>op.args + 1</code> values into a list, <code>op.write(...args)</code>, <code>continue</code> <code>}</code>'],
          solution: P.READING + '\n' + P.OPS_MATH + '\n' + P.VARS + '\n' + P.EVAL_SET + `\nfor (const line of ['X 5', 'X ADD X 1', 'X']) print(line, '->', evaluate(tokenize(line)))\n`,
        },
        {
          quiz: { q: 'With that rule, what does <code>ADD X 5</code> do to X?', options: ['sets X to 5', 'nothing: X isn\'t first, so it\'s read', 'an error'], answer: 1,
            why: 'Only the first word of a command can write. ADD X 5 reads X, adds 5, and leaves the answer.' },
        },
        {
          say: `<p>In C, the Teletype keeps its variables in one struct, <code>scene_state_t</code>, and every op function gets a
            pointer to it: <code>ss-&gt;variables.x</code>. Fixed fields, decided when the firmware is compiled, never more and
            never fewer: no object that can grow, like your <code>vars</code>.</p>
            <p>One more firmware detail: Teletype numbers are <b>16-bit</b> (<code>int16_t</code>), from -32768 to 32767.
            <code>ADD 32767 1</code> wraps round to -32768. Your JavaScript numbers don't; the reference interpreter
            here does.</p>`,
        },
      ],
      outro: `Read or write, decided by position and a count. One line of logic gives every variable and every setting its two faces.`,
    },

    // ---------------------------------------------------------------- 5
    {
      id: 'outputs', title: 'outputs: TR and CV', minutes: 14, bench: 'lab',
      blurb: 'ops that touch the hardware: a DAC for CV, a pin for TR',
      steps: [
        {
          say: `<p>Now the ops that leave the chip. On the module, <code>CV 1 955</code> ends in a call to
            <code>dac_set_value(0, 955)</code> (in <code>libavr32/src/dac.c</code>): it sends the number over a little serial
            bus (SPI) to a <b>DAC</b>, a digital-to-analog converter, which makes the voltage: 0 to 16383 for 0 to 10 V.
            <code>TR.P 1</code> sets a chip pin high and starts a timer to set it low again.</p>
            <p>Here, "hardware" is an object, <code>outputs</code>, and the faceplate on the bench draws it. Two pieces are
            written: <code>N</code> (semitones to CV, so <code>N 12</code> is 1638, one volt: 1 V per octave) and
            <code>V</code>. An op that has nothing to give back returns nothing, and evaluate pushes only real answers:
            <code>if (result !== undefined) stack.push(result)</code>.</p>`,
          task: `Write the table entries <code>OPS.CV</code> (read with 1 value, write with 2) and <code>OPS['TR.P']</code> (record a pulse).`,
          code: P.READING + '\n' + P.OPS_MATH + '\n' + P.VARS + '\n' + P.EVAL_SET + `\nlet now = 0                                    // the time in milliseconds (the main loop moves it)\nconst outputs = { cv: [0, 0, 0, 0], tr: [0, 0, 0, 0], pulses: [] }\n\nOPS.N = { args: 1, run: n => Math.floor(n * 16384 / 120) }    // semitones -> CV: N 12 is one volt\nOPS.V = { args: 1, run: v => Math.floor(v * 1638.4) }         // volts -> CV\n\n// CV 1 reads output 1; CV 1 955 sets it (kept between 0 and 16383, which is 10 V)\nOPS.CV = {\n  args: 1,\n  run: ch => 0,\n  write: (ch, value) => { },\n}\n\n// TR.P 1: a pulse on trigger output 1 (gives nothing back)\nOPS['TR.P'] = {\n  args: 1,\n  run: ch => {\n    // set outputs.tr[ch - 1] to 1, and push { t: now, ch } onto outputs.pulses\n  },\n}\n\nfor (const line of ['CV 1 N 7', 'CV 2 V 5', 'TR.P 1']) evaluate(tokenize(line))\n`,
          plate: true,
          probe: fns => {
            const miss = need(fns, 'evaluate', 'outputs'); if (miss) return miss;
            const lines = ['CV 1 N 7', 'CV 2 V 5', 'CV 3 V 12', 'CV 4 -5', 'TR.P 2', 'TR.P 4'];
            const ref = simulate(lines.join('\n') + '\nCV 1', { ms: 0 });
            try { fns.outputs.pulses.length = 0; } catch (e) {}
            let last;
            try { lines.forEach(l => fns.evaluate(fns.tokenize(l))); last = fns.evaluate(fns.tokenize('CV 1')); } catch (e) { return [{ name: 'the lines run', ok: false, why: esc(e.message) }]; }
            const want = ref.final.cv.map(Math.round);
            return [eq(lines.slice(0, 4).join(' / ') + ': outputs.cv', () => [fns.outputs.cv, want]),
              eq('CV 1 reads back', () => [last, refN(7)]),
              eq('TR.P 2 and TR.P 4: the pulses\' outputs', () => [fns.outputs.pulses.map(p => p.ch), ref.tr.filter(e => e.v).map(e => e.ch)])];
          },
          check: passes,
          hints: ['CV: <code>run: ch =&gt; outputs.cv[ch - 1]</code> and <code>write: (ch, value) =&gt; { outputs.cv[ch - 1] = Math.max(0, Math.min(16383, value)) }</code>', 'TR.P: <code>outputs.tr[ch - 1] = 1</code> and <code>outputs.pulses.push({ t: now, ch })</code>'],
          solution: P.READING + '\n' + P.OPS_MATH + '\n' + P.VARS + '\n' + P.EVAL_SET + '\n' + P.OUTPUTS + `\nfor (const line of ['CV 1 N 7', 'CV 2 V 5', 'TR.P 1']) evaluate(tokenize(line))\n`,
        },
        {
          quiz: { q: 'Why is <code>N 12</code> 1638?', options: ['16384 ÷ 10 volts = 1638 per volt, and 12 semitones is one volt (an octave)', 'it\'s MIDI note 12', 'by chance'], answer: 0,
            why: 'The DAC spans 10 V in 16384 steps; at 1 V per octave a semitone is 1638 ÷ 12 ≈ 136.5 steps. Teletype keeps that as a table so it\'s exact and fast.' },
        },
      ],
      outro: `An op is just a function; some of them happen to move a voltage. That's where software meets the jack.`,
    },

    // ---------------------------------------------------------------- 6
    {
      id: 'events', title: 'scripts, triggers and the metro', minutes: 18, bench: 'lab',
      blurb: 'a main loop: events in a queue, a clock that ticks every millisecond',
      steps: [
        {
          say: `<p>A scene is scripts under headings (<code>#1</code>, <code>#M</code>, <code>#I</code>), and
            <code>loadScene</code> (written for you) files each line under its script. Running a script is running its
            lines. Something <b>happens</b> (a trigger at input 2, a metronome tick) and the firmware answers by running a
            script: that something is an <b>event</b>, an object like <code>{ type: 'trigger', n: 2 }</code>.</p>
            <p>Teletype's main loop does exactly this: <code>event_next(&amp;e)</code>, then
            <code>app_event_handlers[e.type](e.data)</code>, a table of functions, one per kind of event.</p>`,
          task: `Write <code>runScript(name)</code> (run each of its lines) and <code>handle(e)</code> (a trigger runs script n; a metro event runs 'M').`,
          code: P.CORE + '\n' + P.RUNLINE + `\nfunction runScript(name) {\n  // for each line of scripts[name] (or of [] if there's no such script): runLine(line)\n}\n\n// an event arrives: run the script it asks for\nfunction handle(e) {\n\n}\n\nloadScene('#1\\nTR.P 1\\n#2\\nTR.P 2\\nTR.P 3')\nhandle({ type: 'trigger', n: 2 })\nprint(outputs.pulses)\n`,
          plate: true,
          probe: fns => {
            const miss = need(fns, 'runScript', 'handle', 'loadScene'); if (miss) return miss;
            const chs = () => fns.outputs.pulses.map(p => p.ch);
            return [
              eq("loadScene, then handle({ type: 'trigger', n: 2 })", () => { fns.loadScene('#1\nTR.P 1\n#2\nTR.P 2\nTR.P 3\n#M\nTR.P 4'); fns.handle({ type: 'trigger', n: 2 }); return [chs(), [2, 3]]; }),
              eq('then a trigger into input 1', () => { fns.handle({ type: 'trigger', n: 1 }); return [chs(), [2, 3, 1]]; }),
              eq("then { type: 'metro' }", () => { fns.handle({ type: 'metro' }); return [chs(), [2, 3, 1, 4]]; }),
              eq('a trigger with no script does nothing', () => { fns.handle({ type: 'trigger', n: 7 }); return [chs(), [2, 3, 1, 4]]; })];
          },
          check: passes,
          hints: ['<code>for (const line of scripts[name] || []) runLine(line)</code>', '<code>if (e.type === \'trigger\') runScript(String(e.n))</code> (the script names are text), and the same for metro.'],
          solution: P.CORE + '\n' + P.RUNLINE + '\n' + P.HANDLE + `\nloadScene('#1\\nTR.P 1\\n#2\\nTR.P 2\\nTR.P 3')\nhandle({ type: 'trigger', n: 2 })\nprint(outputs.pulses)\n`,
        },
        {
          say: `<p>Now time. On the module a hardware timer interrupts every millisecond; here the bench calls your
            <code>tick()</code> every millisecond. Each tick: move <code>now</code> on by one, handle every queued event
            that's due (<code>queue[0].t &lt;= now</code>; <code>queue.shift()</code> takes the first one off the queue), and
            if the metronome is due, set its next time and handle a metro event. <code>while</code> repeats as long as its
            question is true.</p>
            <p>The bench checks your loop against the reference over whole seconds, pulse by pulse, then runs a scene on
            your faceplate in real time: press its trigger inputs (1 speeds up, 2 slows down).</p>`,
          task: `Write <code>tick()</code>.`,
          code: P.CORE + '\n' + P.RUNLINE + '\n' + P.HANDLE + `\n// the main loop: called once every millisecond\nfunction tick() {\n  now = now + 1\n  // handle the queued events that are due\n  // the metronome: if now >= metro.next, move metro.next on by metro.ms and handle a metro event\n}\n`,
          live: { scene: LIVE },
          probe: fns => need(fns, 'tick', 'queue', 'metro') || [
            scene(fns, '#I\nM 250\n#M\nTR.P 1\n#1\nTR.P 2', 1000, [[100, 1], [600, 1]], 'a metro and two triggers'),
            scene(fns, '#I\nM 100\n#M\nTR.P 1\n#1\nM 300\n#2\nTR.P 3', 1500, [[450, 1], [700, 2]], 'a trigger that changes the metro')],
          check: passes,
          hints: ['<code>while (queue.length &gt; 0 &amp;&amp; queue[0].t &lt;= now) handle(queue.shift())</code>', '<code>if (now &gt;= metro.next) { metro.next = now + metro.ms; handle({ type: \'metro\' }) }</code>'],
          solution: P.MACHINE,
        },
        {
          say: `<p>That's a real firmware architecture, in miniature. Your Orca Seaflake's version: <code>sf_ms(now)</code>
            runs every millisecond from the timer, decides whether a frame is due, ends notes whose time is up; key presses
            and triggers arrive as events; <code>check_events()</code> in the main loop hands each to its handler.</p>`,
          quiz: { q: 'Why queue a trigger as an event instead of running its script right inside the interrupt?', options: ['a script can take a while, and an interrupt handler must be quick, or the next interrupt (the timer!) is late', 'interrupts can\'t read numbers', 'it sounds better'], answer: 0,
            why: 'Interrupts stay short; the work happens in the loop, in order. Timing stays honest.' },
        },
      ],
      outro: `Events, a queue, a clock: you've built the skeleton of every module's firmware.`,
    },

    // ---------------------------------------------------------------- 7
    {
      id: 'pre', title: 'PRE: IF, EVERY and L', minutes: 16, bench: 'lab',
      blurb: 'the part before the colon decides whether, how often, how many',
      steps: [
        {
          say: `<p>A PRE (Teletype's source calls them <b>mods</b>) gets the line's commands and decides what to do with them.
            In the real firmware each mod is a function that receives the "post command" and may run it, once, many times,
            or not at all: <code>tele_mods[word_value]-&gt;func(ss, es, &amp;cs, &amp;post_command)</code>.</p>
            <p>Your <code>runLine</code> grows: split the line; with no PRE, run the commands; with <code>IF</code>,
            run them when the PRE's value isn't 0. (<code>run</code> is a small function inside runLine that runs the
            commands, so each PRE can call it when it wants.)</p>`,
          task: `Write the IF branch: <code>if (evaluate(args) !== 0) run()</code>.`,
          code: P.CORE + `\n// a line with a PRE: decide whether (or how often) to run its commands\nfunction runLine(line) {\n  const { pre, cmds } = splitLine(line)\n  const run = () => { for (const c of cmds) evaluate(c) }\n  if (pre === null) return run()\n  const name = pre[0]\n  const args = pre.slice(1)\n  if (name === 'IF') {\n    // run() when the value of args isn't 0\n  }\n}\n\n` + P.HANDLE + '\n' + P.TICK,
          probe: fns => need(fns, 'runLine', 'tick') || [scene(fns, '#I\nM 100\n#M\nX ADD X 1\nIF EQ MOD X 3 0: TR.P 2\nTR.P 1', 1000, [], 'IF EQ MOD X 3 0: TR.P 2')],
          check: passes,
          solution: P.CORE + `\n// a line with a PRE: decide whether (or how often) to run its commands\nfunction runLine(line) {\n  const { pre, cmds } = splitLine(line)\n  const run = () => { for (const c of cmds) evaluate(c) }\n  if (pre === null) return run()\n  const name = pre[0]\n  const args = pre.slice(1)\n  if (name === 'IF') {\n    if (evaluate(args) !== 0) run()\n  }\n}\n\n` + P.HANDLE + '\n' + P.TICK,
        },
        {
          say: `<p><code>EVERY n</code> needs memory: how many times this line has come round. An object
            <code>everyCount</code>, keyed by the line's text, keeps a counter per line. Each visit: add one; when it reaches n,
            reset it to 0 and run. (The real one keeps the counter in the script's state, per line number.)</p>`,
          task: `Add the EVERY branch (<code>} else if (name === 'EVERY') {</code> ...).`,
          code: P.CORE + `\nconst everyCount = {}\n\nfunction runLine(line) {\n  const { pre, cmds } = splitLine(line)\n  const run = () => { for (const c of cmds) evaluate(c) }\n  if (pre === null) return run()\n  const name = pre[0]\n  const args = pre.slice(1)\n  if (name === 'IF') {\n    if (evaluate(args) !== 0) run()\n  }\n  // else if EVERY: count this line's visits in everyCount[line]; on the nth, reset and run\n}\n\n` + P.HANDLE + '\n' + P.TICK,
          probe: fns => need(fns, 'runLine', 'tick') || [scene(fns, '#I\nM 100\n#M\nTR.P 1\nEVERY 4: TR.P 2\nEVERY 3: TR.P 3', 1300, [], 'EVERY 4 and EVERY 3')],
          check: passes,
          hints: ['<code>everyCount[line] = (everyCount[line] || 0) + 1</code>', '<code>if (everyCount[line] &gt;= evaluate(args)) { everyCount[line] = 0; run() }</code>'],
          solution: P.CORE + '\n' + EVERY_ONLY + P.HANDLE + '\n' + P.TICK,
        },
        {
          say: `<p><code>L 1 4: TR.P I</code> runs its commands four times with the variable <code>I</code> counting 1, 2, 3,
            4: a <code>for</code> loop, setting <code>vars.I</code> each time round before <code>run()</code>. (Here L takes two
            plain numbers; the real one takes any values.) <code>I</code> joins the op table at the end.</p>`,
          task: `Add the L branch.`,
          code: P.CORE + '\n' + P.PRE.replace(`  } else if (name === 'L') {
    const from = Number(args[0])
    const to = Number(args[1])
    for (let i = from; i <= to; i++) {
      vars.I = i
      run()
    }
  }`, `  }
  // else if L: from Number(args[0]) to Number(args[1]), set vars.I and run()`) + '\n' + P.HANDLE + '\n' + P.TICK,
          probe: fns => need(fns, 'runLine', 'tick') || [scene(fns, '#1\nL 1 4: TR.P I\n#2\nL 2 3: CV I 5; TR.P I', 600, [[100, 1], [300, 2]], 'L 1 4: TR.P I, then L 2 3')],
          check: passes,
          hints: ['<code>} else if (name === \'L\') { for (let i = Number(args[0]); i &lt;= Number(args[1]); i++) { vars.I = i; run() } }</code>'],
          solution: P.CORE + '\n' + P.PRE + '\n' + P.HANDLE + '\n' + P.TICK,
        },
      ],
      outro: `IF, EVERY and L: three functions that receive a command and choose how to run it. That's what "mod" means in Teletype's source.`,
    },

    // ---------------------------------------------------------------- 8
    {
      id: 'inc', title: 'the evaluator in C', minutes: 18, bench: 'c', lang: 'c',
      blurb: 'fixed arrays, no malloc: the stack machine as firmware writes it',
      steps: [
        {
          say: `<p>The Teletype's interpreter is C, and firmware C has house rules:</p>
            <ul><li><b>No malloc</b>: no asking for memory while running. Every array has a size fixed when compiling
            (<code>int16_t stack[16]</code>), so the firmware can never run out halfway through a beat.</li>
            <li><b>Know your sizes</b>: <code>int16_t</code> is exactly 16 bits, on every chip.</li>
            <li><b>No printf on the module</b>: it's huge. Your Seaflake port removed it (and replaced Teletype's 64 KB
            Ragel token matcher with a table) to fit in flash.</li></ul>
            <p>C words you'll meet: <code>strtok</code> cuts a string at spaces, <code>atoi</code> turns "12" into 12,
            <code>strcmp(a, b) == 0</code> means two strings are the same, <code>stack[top++] = v</code> pushes (store, then
            move the top up) and <code>stack[--top]</code> pops.</p>`,
        },
        {
          say: `<p>The tokens are cut for you. Your part is the loop body: a number is pushed; ADD, SUB or MUL pops two and
            pushes the answer. Same algorithm as your JavaScript, in a language with no safety nets: popping an empty stack
            here reads garbage instead of giving <code>undefined</code>.</p>`,
          task: `Fill in the loop in <code>eval</code>. Run compiles it with clang on this Mac and runs it.`,
          code: P.C_EVAL_START,
          probe: out => {
            const want = ['ADD 2 3', 'MUL ADD 1 2 4', 'SUB 10 MUL 2 3', 'ADD 1 ADD 1 ADD 1 1'].map(l => `${l} = ${refValue(l)}`).join('\n') + '\n';
            const got = out.split('\n'), w = want.split('\n'), k = w.findIndex((l, i) => l !== got[i]);
            return [{ name: 'the four lines, as the reference interpreter evaluates them', ok: out === want, why: k < 0 ? '' : `Line ${k + 1} should be <code>${esc(w[k])}</code>; yours printed <code>${esc(got[k] || '(nothing)')}</code>.` }];
          },
          check: passes,
          hints: ['<code>if ((t[0] &gt;= \'0\' &amp;&amp; t[0] &lt;= \'9\') || (t[0] == \'-\' &amp;&amp; t[1] != 0)) { stack[top++] = atoi(t); continue; }</code>', '<code>int16_t a = stack[--top]; int16_t b = stack[--top];</code> then <code>if (strcmp(t, "ADD") == 0) stack[top++] = a + b;</code> and so on.'],
          solution: P.C_EVAL,
        },
        {
          quiz: { q: 'Why <code>int16_t stack[16]</code> and not a list that grows?', options: ['C has no lists', 'memory is fixed when compiling, so the firmware can never run out of it while playing', 'it\'s faster to type'], answer: 1,
            why: 'A module has to keep playing. Fixed sizes make running out of memory impossible instead of rare: a line is just limited to 16 words.' },
        },
      ],
      outro: `The same evaluator, in the language the module speaks. From here it's tools: compiling for the chip, and getting it there.`,
    },

    // ---------------------------------------------------------------- 9
    {
      id: 'flash', title: 'cross-compiling and flashing', minutes: 18, bench: 'lab',
      blurb: 'a toolchain in Docker, a linker script, a .hex, and DFU',
      steps: [
        {
          say: `<p>clang on your Mac makes programs for your Mac's chip. The Teletype's AVR32 speaks a different machine
            language, so it needs its own <b>toolchain</b>: a compiler (<code>avr32-gcc</code>), an assembler, a
            <b>linker</b> and <code>objcopy</code>. Making a program for a chip other than the one you're on is
            <b>cross-compiling</b>.</p>
            <p>That toolchain is old and only built for Linux on Intel, so your repo builds inside <b>Docker</b> (a sealed
            little Linux machine) using the community image <code>dewb/monome-build</code>:</p>
            <pre>docker run --rm --platform linux/amd64 --entrypoint /bin/bash \\
  -v "$PWD":/target dewb/monome-build \\
  -c 'export PATH=/avr32-tools/bin:$PATH; cd /target/module &amp;&amp; make'</pre>
            <p>(From <code>~/orcastuffnew/orca-seaflake-teletype/README.md</code>. Docker is installed on this Mac. Clear the
            Mac-built <code>.o</code> files out of <code>src/</code> first, or the AVR link picks them up.)</p>`,
        },
        {
          say: `<p>The <b>linker</b> glues the compiled pieces into one program and decides where every byte lives in the
            chip's memory. It follows a <b>linker script</b>; yours is <code>module/seaflake.lds</code>:</p>
            <pre>MEMORY
{
  FLASH (rxai!w) : ORIGIN = 0x80000000, LENGTH = 0x00080000
  INTRAM (wxa!ri) : ORIGIN = 0x00000004, LENGTH = 0x00017FFC
  USERPAGE : ORIGIN = 0x80800000, LENGTH = 0x00000200
}</pre>
            <p>Flash starts at address 0x80000000 and is 0x80000 bytes (512 KB); RAM is about 0x18000 (96 KB). Numbers starting
            <code>0x</code> are <b>hexadecimal</b>, base 16. Your port added its own sections: <code>.flash_sf</code> holds
            the 32 patches and 8 songs (<code>module/sf_flash.c</code> puts a variable there with
            <code>__attribute__((__section__(".flash_sf")))</code>), and <code>.sf_config</code>, a 32-byte ports block at
            0x80044C00 that the flasher patches before flashing.</p>`,
          quiz: { q: 'Why give the saved patches their own section in flash?', options: ['so they sit at a known address that a new firmware build doesn\'t move or overwrite', 'to make them louder', 'flash is faster than RAM'], answer: 0,
            why: 'Code changes size from build to build; the patches mustn\'t move with it. A fixed section keeps them where the firmware (and the flasher) expects them.' },
        },
        {
          say: `<p><code>objcopy</code> writes the program out as an <b>Intel HEX</b> file: text, one record per line, that
            <code>dfu-programmer</code> sends to the chip. Every line is a colon and pairs of hex digits:</p>
            <pre>:10 0000 00 481FD70380002028E08F100000000000 68
 │  │    │  │                                │
 │  │    │  data (0x10 = 16 bytes)            checksum
 │  │    type: 00 data, 01 end, 04 upper address
 │  address (where the data goes)
 count</pre>
            <p>The <b>checksum</b> makes all the bytes of the line add up to a multiple of 256, so a damaged line is caught.
            <code>parseInt('1F', 16)</code> reads hex; <code>line.slice(a, b)</code> cuts out a piece; <code>%</code> is the
            remainder. The <code>byte(k)</code> helper reads the k-th byte after the colon.</p>`,
          task: `Finish <code>parseHexLine</code>: the address (two bytes, high first), the type, the data bytes, and <code>ok</code> when the sum of all bytes (count + 5 of them, checksum included) is a multiple of 256.`,
          code: `// one line of an Intel HEX file: ':' count address type data... checksum, all in hex\nfunction parseHexLine(line) {\n  const byte = k => parseInt(line.slice(1 + k * 2, 3 + k * 2), 16)    // the k-th byte after the ':'\n  const count = byte(0)\n  const address = 0\n  const type = 0\n  const data = []\n  // push the count data bytes (they start at byte 4)\n  let sum = 0\n  // add up all count + 5 bytes\n  return { count, address, type, data, ok: line[0] === ':' && sum % 256 === 0 }\n}\n\nprint(parseHexLine(':0200000480007A'))\n`,
          probe: fns => need(fns, 'parseHexLine') || HEX_LINES.map(l => eq(`parseHexLine('${l}')`, () => [fns.parseHexLine(l), hexRef(l)])),
          check: passes,
          hints: ['<code>const address = byte(1) * 256 + byte(2)</code> and <code>const type = byte(3)</code>', '<code>for (let k = 0; k &lt; count; k++) data.push(byte(4 + k))</code>; <code>for (let k = 0; k &lt; count + 5; k++) sum += byte(k)</code>'],
          solution: P.HEX + `\nprint(parseHexLine(':0200000480007A'))\n`,
        },
        {
          say: `<p>The first line of your hex, <code>:0200000480007A</code>, is a type 04 record: "the upper half of every
            address from here on is 0x8000". So the data lands at 0x80000000: the start of flash, as the linker script said.</p>
            <p><b>Flashing safely</b>: the Teletype has a <b>bootloader</b>, a tiny program in a protected corner of flash.
            Hold the front button while powering on and it starts instead of the firmware, appearing on USB as an Atmel DFU
            device (03eb:2ff6). Then:</p>
            <pre>dfu-programmer at32uc3b0512 erase
dfu-programmer at32uc3b0512 flash orca-seaflake-teletype.hex --suppress-bootloader-mem
dfu-programmer at32uc3b0512 start</pre>
            <p><code>--suppress-bootloader-mem</code> leaves the bootloader alone, so a failed flash is never fatal. Back up
            scenes first (WRITE TO USB), and keep monome's stock <code>teletype.hex</code> to go back.</p>`,
          quiz: { q: 'Halfway through flashing, the cable comes out. What now?', options: ['the module is bricked for good', 'hold the button, power on, and flash again: the bootloader is untouched', 'flash the bootloader'], answer: 1,
            why: 'That\'s the whole point of a protected bootloader. Your flasher in Orca Seaflake TT reads the module back over DFU before it writes, too.' },
        },
      ],
      outro: `Source, cross-compiler, linker script, .hex, bootloader: the road from your text editor to a module in a case. You've walked all of it.`,
    },
    ...deepLessons,
  ],

  playground: { bench: 'machine', lang: 'js', file: 'my-teletype.js',
    about: `<p>Your whole interpreter in one file, running on the faceplate: the bench calls your <code>tick()</code> every
      millisecond. Edit the scene at the bottom, press the trigger inputs, add ops to <code>OPS</code> (RAND?
      <code>TR.TIME</code>? <code>P.NEXT</code>?).</p>`,
    starter: P.CORE + '\n' + P.PRE + '\n' + P.HANDLE + '\n' + P.TICK + `\nloadScene(\`${LIVE}\`)\nrunScript('I')\n` },

  puzzles: [
    ...deepPuzzles,
    { id: 'tt-rand', title: 'add RAND', bench: 'lab', lang: 'js',
      say: '<p>Give your interpreter <code>RAND n</code>: a random whole number from 0 to n, both included. <code>Math.random()</code> gives a fraction from 0 up to (not including) 1.</p>',
      task: 'Add <code>OPS.RAND</code>.',
      code: P.READING + '\n' + P.OPS_MATH + '\n' + P.VARS + '\n' + P.EVAL_SET + `\nOPS.RAND = { args: 1, run: n => 0 }\n`,
      probe: fns => {
        const miss = need(fns, 'evaluate'); if (miss) return miss;
        const seen = new Set(); for (let i = 0; i < 400; i++) seen.add(fns.evaluate(['RAND', '5']));
        return [{ name: 'RAND 5 gives every number from 0 to 5', ok: [0, 1, 2, 3, 4, 5].every(v => seen.has(v)), why: `In 400 tries it gave ${[...seen].sort().join(', ')}.` },
          { name: 'and nothing else', ok: [...seen].every(v => Number.isInteger(v) && v >= 0 && v <= 5), why: `It gave ${[...seen].join(', ')}.` }];
      },
      check: passes,
      hints: ['<code>Math.floor(Math.random() * (n + 1))</code>'],
      solution: P.READING + '\n' + P.OPS_MATH + '\n' + P.VARS + '\n' + P.EVAL_SET + `\nOPS.RAND = { args: 1, run: n => Math.floor(Math.random() * (n + 1)) }\n` },
    { id: 'tt-else', title: 'add ELSE', bench: 'lab', lang: 'js',
      say: '<p>Give runLine <code>ELSE:</code>, which runs when the last IF didn\'t. Keep a variable that IF sets.</p>',
      task: 'Add ELSE to runLine.',
      code: P.CORE + '\n' + P.PRE + '\n' + P.HANDLE + '\n' + P.TICK,
      probe: fns => need(fns, 'runLine', 'tick') || [scene(fns, '#I\nM 100\n#M\nX ADD X 1\nIF EQ MOD X 2 0: TR.P 1\nELSE: TR.P 2', 1000, [], 'IF / ELSE alternating')],
      check: passes,
      hints: ['A <code>let lastIf = false</code> outside runLine; IF sets it to whether it ran; ELSE runs when it\'s false.'],
      solution: P.CORE + '\n' + P.PRE.replace("  if (name === 'IF') {\n    if (evaluate(args) !== 0) run()\n  }", "  if (name === 'IF') {\n    lastIf = evaluate(args) !== 0\n    if (lastIf) run()\n  } else if (name === 'ELSE') {\n    if (!lastIf) run()\n    lastIf = true\n  }").replace('const everyCount = {}', 'const everyCount = {}\nlet lastIf = false') + '\n' + P.HANDLE + '\n' + P.TICK },
    { id: 'tt-div', title: 'DIV in C', bench: 'c', lang: 'c',
      say: '<p>Add <code>DIV</code> to the C evaluator, and make division by zero give 0 (like Teletype) instead of crashing the chip.</p>',
      task: 'A new line in the loop: DIV, with b == 0 giving 0.',
      code: P.C_EVAL.replace('{ "ADD 2 3", "MUL ADD 1 2 4", "SUB 10 MUL 2 3", "ADD 1 ADD 1 ADD 1 1" }', '{ "DIV 7 2", "DIV 10 0", "ADD 1 DIV 9 3", "DIV MUL 4 5 2" }'),
      probe: out => {
        const want = ['DIV 7 2', 'DIV 10 0', 'ADD 1 DIV 9 3', 'DIV MUL 4 5 2'].map(l => `${l} = ${refValue(l)}`).join('\n') + '\n';
        return [{ name: 'the four lines', ok: out === want, why: `Expected:<pre>${esc(want)}</pre>` }];
      },
      check: passes,
      hints: ['<code>else if (strcmp(t, "DIV") == 0) stack[top++] = b == 0 ? 0 : a / b;</code>'],
      solution: P.C_EVAL.replace('{ "ADD 2 3", "MUL ADD 1 2 4", "SUB 10 MUL 2 3", "ADD 1 ADD 1 ADD 1 1" }', '{ "DIV 7 2", "DIV 10 0", "ADD 1 DIV 9 3", "DIV MUL 4 5 2" }')
        .replace('    else if (strcmp(t, "MUL") == 0) stack[top++] = a * b;\n', '    else if (strcmp(t, "MUL") == 0) stack[top++] = a * b;\n    else if (strcmp(t, "DIV") == 0) stack[top++] = b == 0 ? 0 : a / b;\n') },
    { id: 'tt-hexsum', title: 'make a hex line whole', bench: 'lab', lang: 'js',
      say: '<p>Write <code>checksum(line)</code>: given a hex line <i>without</i> its last two digits, give the two hex digits (capitals) that make it valid.</p>',
      task: '<code>checksum(\':0200000480\' + \'00\')</code> should be <code>\'7A\'</code>.',
      code: `function checksum(line) {\n\n}\n\nprint(checksum(':0200000480' + '00'))\n`,
      probe: fns => need(fns, 'checksum') || HEX_LINES.slice(0, 4).map(l => eq(`checksum('${l.slice(0, -2)}')`, () => [fns.checksum(l.slice(0, -2)), l.slice(-2)])),
      check: passes,
      hints: ['Add up the bytes (pairs of hex digits after the colon); the checksum is <code>(256 - sum % 256) % 256</code>.', 'Then <code>.toString(16).toUpperCase().padStart(2, \'0\')</code>.'],
      solution: `function checksum(line) {\n  let sum = 0\n  for (let k = 1; k < line.length; k += 2) sum += parseInt(line.slice(k, k + 2), 16)\n  return ((256 - sum % 256) % 256).toString(16).toUpperCase().padStart(2, '0')\n}\n\nprint(checksum(':0200000480' + '00'))\n` },
  ],

  tests: [ ...deepTests,
    { name: 'the reference interpreter reads prefix and runs scripts', run: async () => {
      const r = simulate('MUL ADD 1 2 4\n#1\nCV 1 N 7\nTR.P 1', { triggers: [[0, 1]], ms: 200 });
      return r.ok && r.prints[0].value === 12 && r.notes[0].semis === 7 ? true : JSON.stringify(r).slice(0, 200);
    } },
    { name: 'a whole learner machine matches the reference', run: async ww => {
      const el = document.createElement('div'); document.body.append(el);
      const b = ttLab(NAMES)(el, ww, {});
      const r = await b.run(P.CORE + '\n' + P.PRE + '\n' + P.HANDLE + '\n' + P.TICK, { probe: fns => [scene(fns, '#I\nM 100\n#M\nTR.P 1\nEVERY 2: TR.P 2\n#1\nL 1 4: TR.P I', 800, [[250, 1]], 'x')] });
      b.destroy(); el.remove();
      return r.ok && !r.fail ? true : r.fail || r.error;
    } },
    { name: 'the faceplate draws the learner\'s outputs', run: async ww => {
      const el = document.createElement('div'); document.body.append(el);
      const b = ttLab(NAMES)(el, ww, {});
      await b.run(P.READING + '\n' + P.OPS_MATH + '\n' + P.VARS + '\n' + P.EVAL_SET + '\n' + P.OUTPUTS + '\nevaluate(tokenize("CV 2 V 5"))\n', { plate: true });
      const shown = el.querySelectorAll('.tt-out.cv b')[1].textContent; b.destroy(); el.remove();
      return shown === '5.00 V' ? true : shown;
    } },
  ],

  links: [
    ['Teletype source code (monome)', 'https://github.com/monome/teletype'],
    ['libavr32 (monome\'s module library)', 'https://github.com/monome/libavr32'],
    ['dfu-programmer', 'https://github.com/dfu-programmer/dfu-programmer'],
    ['Intel HEX format', 'https://en.wikipedia.org/wiki/Intel_HEX'],
  ],
};
