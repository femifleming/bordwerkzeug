// keys, the second chapter: at speed. Real lines of every language in the rack, typed at length;
// the typos each tool catches and the ones it lets through; the terminal; rhythm; the editor as a tool.
import { secondsAt } from './rhythm.js';
import { argvOf } from './shell.js';
import { neat } from './bench-deep.js';

const R = String.raw;
const esc = s => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
const pre = code => `<pre>${esc(code)}</pre>`;
const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);

/**
 * A drill step. What it asks for besides the end of the text:
 *   acc      per cent of presses that were right          wpm     words a minute (5 characters to the word)
 *   steady   per cent of gaps near your own beat           clock   seconds allowed
 *   blind    no keyboard picture                           rhythm  show steadiness and slow pairs after the run
 */
export function drill(text, o = {}) {
  const { acc = 90, wpm = 0, steady = 0, clock = 0, blind = false, rhythm = false, fromPairs = null } = o;
  return {
    code: text, solution: text, drill: { clock, blind, rhythm: rhythm || steady > 0 || wpm > 0, fromPairs },
    check: r => !r.done ? 'Type it to the end (click the text first).'
      : r.accuracy < acc ? `${r.accuracy}% right; this one wants ${acc}%. Press "start again" and go slower: a slip costs more time than care does.`
      : clock && r.seconds > clock ? `${r.seconds} s; the clock allows ${clock} s. Don't hurry the letters: get the symbols down cleanly and the time comes.`
      : wpm && r.wpm < wpm ? `${r.wpm} words a minute; this one wants ${wpm}. Go again: the second run at the same text is always quicker.`
      : steady && r.steady < steady ? `Steadiness ${r.steady}%; this one wants ${steady}%. Slow the easy letters down to the pace of the hard keys: one even beat.`
      : true,
  };
}

/** a golf step's check: the right text, in few enough keys */
const golfed = g => r => {
  const got = neat(r.code).split('\n'), want = neat(g.target).split('\n');
  const k = want.findIndex((l, i) => got[i] !== l);
  if (k >= 0) return `Line ${k + 1} should read: <code>${esc(want[k])}</code>`;
  if (got.length > want.length) return 'There are lines left over at the end.';
  return r.keys == null || r.keys <= g.budget ? true : `The text is right, in ${r.keys} keys. It can be done in ${g.par}: press "start over" and let the editor do the typing.`;
};
const golf = (code, g) => ({ code, golf: g, check: golfed(g), solution: g.target + '\n' });

// ------------------------------------------------------------------ the texts

const C_POINTERS = `*p = 0;
p = &x;
*dst++ = *src++;
n->out[0][i] = 0.5f * in[0][i];
voice->phase += voice->step;
if (p->next) p = p->next;`;

const C_BLOCKS = `#include <stdint.h>
#include <math.h>
#include "wirewood.h"
#define BLOCK 96

for (int i = 0; i < BLOCK; i++) {
  out[i] = 0.0f;
}
for (int k = BLOCK - 1; k >= 0; k--) sum += buf[k];`;

const C_HEX = `uint8_t status = 0x90;
uint8_t vel = data & 0x7F;
if ((status & 0xF0) == 0x90 && vel > 0) on = 1;
int16_t s = (int16_t)(x * 32767.0f);
uint16_t word = (uint16_t)((hi << 8) | lo);
DDRB |= (1 << DDB5);
PORTB ^= (1 << PORTB5);`;

export const C_HUNT_GOOD = R`#include <stdio.h>
#include <stdint.h>

typedef struct { uint8_t status, note, vel; } msg;

static int is_note_on(const msg *m)
{
  return (m->status & 0xF0) == 0x90 && m->vel > 0;
}

int main(void)
{
  msg in[3] = {
    {0x90, 60, 0x7F}, {0x90, 64, 0}, {0x80, 60, 0}
  };
  int n = 0;
  for (int i = 0; i < 3; i++) {
    if (is_note_on(&in[i])) n++;
  }
  printf("%d\n", n);
  return 0;
}
`;
export const C_HUNT_BAD = C_HUNT_GOOD.replace('(m->status & 0xF0)', '(m.status & 0xFO)').replace('m->vel > 0', 'm->vel >= 0');

const C_SHAPES = R`#include "wirewood.h"
int main(void)
{
  printf("hello\n");
  return 0;
}`;

const C_FIRMWARE = `NRF_P0->DIRSET = (1UL << 29);
NRF_P0->OUTSET = (1UL << 29);
if (((NRF_P0->IN >> 27) & 1) == 0) pressed = 1;

static void run_gain(node *n, const float *const in[])
{
  for (int i = 0; i < 32; i++) n->out[0][i] = 0.5f * in[0][i];
}`;

const LUA_MARKS = `-- one voice, one root note
local root = 48
local name = "pad " .. root
if root ~= 60 then root = root + 12 end
local function hz(n) return 440 * 2 ^ ((n - 69) / 12) end
print(name .. ": " .. hz(root))`;

const LUA_TABLES = `local steps = { 0, 3, 7, 10 }
for i = 1, #steps do print(i, steps[i]) end
steps[#steps + 1] = 12
local voice = { note = 60, vel = 100 }
for i, n in ipairs(steps) do voice.note = 48 + n end
print(voice.note, #steps)`;

const NORNS_PARAMS = `engine.name = "PolyPerc"

function init()
  params:add_control("cutoff", "cutoff",
    controlspec.new(50, 5000, "exp", 0, 800, "Hz"))
  params:set_action("cutoff", function(x) engine.cutoff(x) end)
end

function enc(n, d)
  if n == 3 then params:delta("cutoff", d) end
  redraw()
end`;

export const LUA_HUNT_GOOD = `local steps = { 60, 62, 64, 67 }
local skip = 64
local line = ""

for i = 1, #steps do
  if steps[i] ~= skip then
    line = line .. steps[i] .. " "
  end
end

print(line)
`;
export const LUA_HUNT_BAD = LUA_HUNT_GOOD.replace('~= skip', '~= skp').replace('line .. steps[i]', 'line + steps[i]').replace('\n  end\n', '\n  }\n');

const NORNS_SCREEN = `function redraw()
  screen.clear()
  screen.level(15)
  screen.move(64, 32)
  screen.text_center("cutoff " .. params:string("cutoff"))
  screen.update()
end

function key(n, z)
  if n == 2 and z == 1 then
    engine.hz(220)
  end
end`;

const FORTH_DEFS = `: sq ( n -- n*n ) dup * ;
: cube ( n -- n*n*n ) dup sq * ;
3 cube . cr
variable phase
: step ( -- ) 1 phase +! ;
: beat? ( n -- flag ) phase @ swap mod 0= ;`;

const TAL_RUNES = `|0000 @count $1
|0100 @on-reset ( -> )
  #05 .count STZ
  &loop
    #2a #18 DEO
    .count LDZ #01 SUB DUP .count STZ
    ,&loop JCN
  #0a #18 DEO
  BRK`;

const HEX_RUNS = `68 65 6c 6c 6f 20 75 78 6e 0a
90 3c 7f 80 3c 00
a0 68 18 17 00
#6818 DEO #6918 DEO #0a18 DEO BRK`;

const PS_LINES = `/sq { dup mul } def
/box { newpath moveto 40 0 rlineto 0 40 rlineto -40 0 rlineto closepath stroke } def
72 72 box
0 1 3 { 60 mul 100 add 200 moveto 0 50 rlineto stroke } for
/Helvetica findfont 12 scalefont setfont
72 300 moveto (hello) show
showpage`;

export const TAL_HUNT_GOOD = `|0100 @on-reset ( -> )
  #68 #18 DEO
  #69 #18 DEO
  #0a #18 DEO
  BRK
`;
export const TAL_HUNT_BAD = TAL_HUNT_GOOD.replace('#69 #18', '#69 18').replace('#0a #18 DEO', '#0A #18 DE0');

const TAL_HELLO = `|0100 @on-reset ( -> )
  ;text
  &loop
    LDAk #18 DEO
    INC2 LDAk ,&loop JCN
  POP2 BRK

@text "hello 20 "uxn 0a 00`;

const GIT_DAY = `git status
git add -p
git diff --stat
git commit -m "fix the envelope click"
git log --oneline -n 5
git switch -c fix/clip
git restore --staged notes.txt`;

const SH_PATHS = `cd ~/Documents/Wirewood
ls -la build/
make -j8
./build/synth --seconds 2 > out.raw
clang -O2 -Wall -std=c11 -o synth synth.c -lm
arm-none-eabi-size build/firmware.elf`;

const SH_PIPES = `grep -rn "TODO" src/ | wc -l
git log --oneline | head -n 5
make -j8 2>&1 | tee build.log
make clean && make -j8
xxd -l 32 build/firmware.bin
uxnasm hello.tal hello.rom && uxncli hello.rom`;

const SH_QUOTE_START = `git commit -m fix: don't clip the output\n`;
const SH_QUOTE_GOOD = `git commit -m "fix: don't clip the output"\n`;
const SH_HUNT_BAD = `git commit -m 'don't clip the output'
grep -rn TODO: fix src/ | wc -l
xxd -l 16 my patch.rom
`;
const SH_HUNT_GOOD = `git commit -m "don't clip the output"
grep -rn "TODO: fix" src/ | wc -l
xxd -l 16 "my patch.rom"
`;

const SH_DENSE = `gs -q -dNOPAUSE -dBATCH -sDEVICE=png16m -r72 -sOutputFile=out.png score.ps
git commit -m "v1.2.0: fix clip, add --seconds flag"
find . -name '*.tal' -newer build/hello.rom | xargs wc -l
gforth song.fs -e bye && afplay out.wav`;

const STEADY_TEXT = `for (int i = 0; i < 96; i++) {
  out[i] = gain * sinf(phase);
  phase += step;
}`;

const PAIRS_TEXT = `p->x = (a[i] << 8) | 0x7F;
if (n ~= #t) then t[#t + 1] = n end
|0100 ;text LDAk #18 DEO ,&loop JCN
git log --oneline | head -n 5`;

const C_PROGRAM = `#include "wirewood.h"

static float phase = 0.0f;
static const int steps[4] = { 0, 3, 7, 10 };

float sound(long n)
{
  int k = (n / 12000) % 4;
  float hz = mtof(57 + steps[k]);
  phase += hz / SR;
  if (phase >= 1.0f) phase -= 1.0f;
  return 0.3f * sinf(2.0f * PI * phase);
}`;

const JS_PROGRAM = `const steps = [0, 3, 7, 10, 12, 10, 7, 3]
let phase = 0

function voice(hz) {
  phase += hz / 48000
  if (phase >= 1) phase -= 1
  return Math.sin(2 * Math.PI * phase) * 0.3
}

sound(n => {
  const k = Math.floor(n / 6000) % steps.length
  return voice(mtof(57 + steps[k]))
})`;

const POLYGLOT = `for (int i = 0; i < 96; i++) out[i] = buf[i] * 0.5f;
params:set_action("cutoff", function(x) engine.cutoff(x) end)
: kick 4 every if 36 note then ;
|0100 #68 #18 DEO #0a #18 DEO BRK`;

const RELAY = `git commit -m "fix: don't clip" && make -j8 2>&1 | tee build.log
/box { newpath moveto 40 0 rlineto closepath stroke } def
sound(n => Math.sin(n * 0.05) * 0.3)
CV 1 N 7; TR.P 1
(mul (saw 220) (add 1 (sine 3)) 0.5)`;

// lines the pair drill can choose from: everything typed in this chapter
const CORPUS = [C_POINTERS, C_BLOCKS, C_HEX, C_FIRMWARE, LUA_MARKS, LUA_TABLES, NORNS_PARAMS, NORNS_SCREEN, FORTH_DEFS, TAL_RUNES, HEX_RUNS, PS_LINES,
  TAL_HELLO, GIT_DAY, SH_PATHS, SH_PIPES, SH_DENSE, STEADY_TEXT, PAIRS_TEXT, C_PROGRAM, JS_PROGRAM, POLYGLOT, RELAY].flatMap(t => t.split('\n'));

/** the texts by name, for the tests that run them through the real tools */
export const TEXTS = { C_POINTERS, C_BLOCKS, C_HEX, C_SHAPES, C_FIRMWARE, LUA_MARKS, LUA_TABLES, NORNS_PARAMS, NORNS_SCREEN, FORTH_DEFS, TAL_RUNES, HEX_RUNS, PS_LINES,
  TAL_HELLO, GIT_DAY, SH_PATHS, SH_PIPES, SH_DENSE, STEADY_TEXT, PAIRS_TEXT, C_PROGRAM, JS_PROGRAM, POLYGLOT, RELAY, SH_HUNT_BAD, SH_HUNT_GOOD };

// ------------------------------------------------------------------ the editing jobs (golf)

const G_SHAPES = {
  target: C_SHAPES, par: 17, budget: 24,
  keys: [['inc tab', 'the #include line'], ['main tab', 'a whole main, cursor inside'], ['pr tab', 'a printf, cursor between the quotes'], ['for tab', 'a loop, cursor on the count']],
  demo: ['inc', { k: 'Tab' }, 'main', { k: 'Tab' }, 'pr', { k: 'Tab' }, 'hello'],
};
const G_LOOP_START = `\nnote(60, 0.2, t)\nt = t + 0.25\n`;
const G_LOOP = {
  target: `for (let i = 0; i < 4; i++) {\n  note(60, 0.2, t)\n  t = t + 0.25\n}`, par: 11, budget: 18,
  keys: [['for tab', 'the loop, cursor on the count'], ['⇧↓', 'stretch the selection down a line'], ['⌥↑ ⌥↓', 'carry the selected lines up or down'], ['tab', 'with lines selected: push them in'], ['⇧tab', 'pull them back out']],
  demo: [{ at: '\nnote' }, 'for', { k: 'Tab' }, '4', { select: 'note(60, 0.2, t)\nt', keys: 4 }, { k: 'ArrowUp', alt: true }, { k: 'Tab' }],
};
const G_WRAP_START = R`out[i] = left + right * 0.5f;
printf("%f\n", out[i]);
printf("%f\n", left);
`;
const G_WRAP = {
  target: R`out[i] = (left + right) * 0.5f;
// printf("%f\n", out[i]);
// printf("%f\n", left);`, par: 2, budget: 10,
  keys: [['(', 'with text selected: brackets go round it'], ['"', 'the same, with quotes'], ['⌘/', 'comment the lines (again: uncomment)'], ['⌥← ⌥→', 'the Mac: jump a word'], ['⌘← ⌘→', 'the Mac: jump to the line\'s ends'], ['⇧ + those', 'the Mac: select as you go'], ['⌥⌫', 'the Mac: delete a word']],
  demo: [{ select: 'left + right' }, '(', { select: 'printf("%f\\n", out[i]);\nprintf' }, { k: '/', cmd: true }],
};

// ------------------------------------------------------------------ the lessons

export const deepLessons = [
  {
    id: 'c-hands', title: 'C under the fingers', minutes: 16, bench: 'drill', blurb: '-> *p &x #include 0x7F and the loop every firmware file is made of',
    chapter: 'at speed', chapterNote: 'every language in the rack, at length and without looking; then the editor as a tool',
    steps: [
      { say: `<p>The first chapter found the keys. This one makes them yours: whole lines of the languages in the rack, long enough
          that your hands have to keep going while your head is somewhere else.</p>
          <p>C has three marks for pointers, and your right hand types all of them:</p>
          <ul><li><code>*p</code> "the thing p points at": <kbd>shift</kbd> + <kbd>8</kbd>, right middle finger</li>
          <li><code>&amp;x</code> "where x lives": <kbd>shift</kbd> + <kbd>7</kbd>, right index</li>
          <li><code>p-&gt;x</code> "field x of the thing p points at" (short for <code>(*p).x</code>): <kbd>-</kbd> with the right pinky, then
          <kbd>shift</kbd> + <kbd>.</kbd> with the right ring finger</li></ul>
          <p>The left pinky holds shift for all three. The fourth line is the shape of a line from Sleepcousonique's places.</p>`,
        task: 'Type the six lines. 90% right or better.', ...drill(C_POINTERS) },
      { say: `<p><code>#</code> is <kbd>shift</kbd> + <kbd>3</kbd>: left middle finger, right shift. <code>#include &lt;stdint.h&gt;</code> asks for
          a header that came with the compiler (angle brackets: <kbd>shift</kbd> + <kbd>,</kbd> and <kbd>shift</kbd> + <kbd>.</kbd>);
          quotes ask for one of your own, next to your file. <code>#define</code> gives a number a name.</p>
          <p>Then the loop. You will type <code>for (int i = 0; i &lt; n; i++)</code> more often than your own name, so
          practise it as one phrase until it is one movement.</p>`,
        task: 'Type it. The empty line is one press of return.', ...drill(C_BLOCKS) },
      { say: `<p>Hex numbers start with <code>0x</code>. Firmware is full of them because one hex digit is exactly four bits:
          <code>0x7F</code> is 0111 1111, the largest value a MIDI data byte can carry (127). <code>0x90</code> is "note on, channel 1",
          and <code>status &amp; 0xF0</code> keeps the top four bits, the ones that say what kind of message it is.</p>
          <p>A <b>cast</b> is a type in round brackets in front of a value: <code>(int16_t)(x * 32767.0f)</code> turns a float between
          -1 and 1 into a 16-bit sample.</p>
          <p>The last two lines are an Arduino Uno's LED the long way round: <code>DDRB</code> and <code>PORTB</code> are registers of its
          ATmega328P, and bit 5 of port B is the pin marked 13.</p>`,
        task: 'Type the seven lines.', ...drill(C_HEX) },
      { bench: null, say: `<p>Fast hands make fast typos. Some of them the compiler throws straight back at you. The dangerous ones compile.</p>`,
        quiz: { q: 'Four slips of the finger. Which one does clang <b>build anyway</b>?',
          options: ['<code>if (vel = 0)</code> &nbsp; (one = short)', '<code>m.status</code> &nbsp; (m is a pointer: it wanted -&gt;)', '<code>0xFO</code> &nbsp; (a letter O for a zero)', '<code>n++</code> &nbsp; (the ; is missing)'],
          answer: 0,
          why: 'A single <code>=</code> is legal C: it stores 0 in vel, and the if sees 0, so it never runs. clang mutters a warning ("using the result of an assignment as a condition") and builds it. Warnings are where the typos that compile are hiding: read them.',
          wrong: { 1: 'clang stops, and even offers the fix: "did you mean to use \'->\'?"', 2: 'clang stops: "invalid suffix \'O\' on integer constant". Hex digits end at F.', 3: 'clang stops: "expected \';\' after expression", with an arrow at the spot.' } } },
      { bench: 'proof', lang: 'c', proof: { want: '1\n' },
        say: `<p>A bug hunt. This program counts the note-ons in three MIDI messages. There is exactly one: the second message is a note-on
          with velocity 0, which MIDI treats as a note-off.</p>
          <p>Somebody typed it in a hurry and left <b>three slips</b>. clang will name two of them, one at a time, with a line number.
          The third one compiles.</p>`,
        task: 'Run it, read what clang says, fix one slip, run again. It should print <code>1</code>.',
        code: C_HUNT_BAD,
        check: r => r.ok && String(r.stdout).trim() === '1' ? true : r.ok ? `It builds now, and prints ${String(r.stdout).trim() || 'nothing'}. One slip is left, and the compiler is happy with it: look at the comparison.` : 'clang stopped: the console under the editor says which line.',
        hints: ['<code>m</code> is a pointer (the star in <code>const msg *m</code>), so its fields are reached with <code>-&gt;</code>.', 'Hex digits are 0 to 9 and A to F. Look closely at the last character of <code>0xFO</code>.', 'A velocity is never below zero, so <code>&gt;= 0</code> is always true. The test should be "above zero".'],
        solution: C_HUNT_GOOD },
      { bench: 'golf', lang: 'c',
        say: `<p>Now the opposite of typing: not typing. In a C editor, four short words are <b>shapes</b>: type the word, press
          <kbd>tab</kbd>, and the editor writes the rest and leaves the cursor where the next thing goes.</p>
          <p>The bench counts every key you press. By hand this little program is about 70 keys.</p>`,
        task: 'In the empty editor: <code>inc</code> <kbd>tab</kbd>, <code>main</code> <kbd>tab</kbd>, <code>pr</code> <kbd>tab</kbd>, then type <code>hello</code>. Run to check.',
        hints: ['If you typed something else first, press "start over" on the bench: the count starts again too.', 'After <code>pr</code> <kbd>tab</kbd> the cursor already sits between the quotes, in front of the \\n.'],
        ...golf('', G_SHAPES) },
      { say: `<p>Real firmware, at pace. The first three lines are the SP-1's chip talking to its own pins: <code>NRF_P0</code> is port 0 of the
          nRF52840, <code>DIRSET</code> makes a pin an output, <code>OUTSET</code> drives it high, <code>IN</code> reads the pins.
          P0.29 is one of the track LEDs; P0.27 is the •• button, which reads 0 while it is held.</p>
          <p>Then a whole place in the shape Sleepcousonique's engine uses: 32 samples in, 32 out.</p>
          <p>This step asks for speed as well: <b>18 words a minute</b>, 92% right. After the run the bench shows your steadiness and your
          slowest pairs of keys; the last lesson of this chapter is about those.</p>`,
        task: 'Type it at 18 words a minute or better.', ...drill(C_FIRMWARE, { acc: 92, wpm: 18 }) },
    ],
    outro: 'Open <code>engine/scq_places.c</code> in Sleepcousonique, or any file of the iron module: every line is made of the marks you just typed.',
  },
  {
    id: 'lua-hands', title: 'Lua and norns lines', minutes: 14, bench: 'drill', blurb: 'local, function ... end, ~= .. #t t[i], and the colon in params:add_control',
    steps: [
      { say: `<p>Lua ends nothing with a semicolon and wraps nothing in curly brackets: a block is closed by the word <code>end</code>.
          So Lua is mostly letters, which is fast, with three marks to get into your fingers:</p>
          <ul><li><code>~=</code> is "not equal" (C and JavaScript write <code>!=</code>). <code>~</code> is <kbd>shift</kbd> + the key left
          of <kbd>1</kbd>: left pinky, right shift. Then <kbd>=</kbd> with the right pinky.</li>
          <li><code>..</code> joins two pieces of text: right ring finger, twice.</li>
          <li><code>--</code> starts a comment: right pinky, twice.</li></ul>`,
        task: 'Type the six lines.', ...drill(LUA_MARKS) },
      { say: `<p><code>{ }</code> makes a <b>table</b>: Lua's one container, a list and a record at once. <code>#t</code> is how many things
          are in it (<kbd>shift</kbd> + <kbd>3</kbd> again). <code>t[i]</code> counts from <b>1</b>: the first step is
          <code>steps[1]</code>, the last is <code>steps[#steps]</code>. A named field is <code>voice.note</code>.</p>`,
        task: 'Type the six lines.', ...drill(LUA_TABLES) },
      { say: `<p>A norns script. Watch the one mark that changes meaning: <code>params:add_control(...)</code> takes a <b>colon</b>,
          <code>engine.cutoff(x)</code> and <code>controlspec.new(...)</code> take a <b>dot</b>. The colon is <kbd>shift</kbd> + <kbd>;</kbd>,
          right under your right pinky, so it costs almost nothing once shift is automatic.</p>`,
        task: 'Type the script. Indents are typed for you, as in the editor.', ...drill(NORNS_PARAMS) },
      { bench: null, say: `<p>That colon is the Lua typo that hurts most, because the wrong version is still Lua.</p>`,
        quiz: { q: '<code>params:delta("cutoff", d)</code> is short for which of these?',
          options: ['<code>params.delta(params, "cutoff", d)</code>', '<code>params.delta("cutoff", d)</code>', '<code>delta(params, "cutoff", d)</code>', '<code>params["cutoff"]:delta(d)</code>'],
          answer: 0,
          why: 'The colon hands the table itself over as the first argument (the function calls it <code>self</code>). So if you slip and type a dot, the function gets "cutoff" where it expected the param set, and the error turns up inside norns\' own code, lines away from your typo. When an error mentions <code>self</code> and nil, look for a dot that should be a colon.',
          wrong: { 1: 'That is the slip itself: with a dot, nothing is handed over in front, and "cutoff" lands where the param set should be.', 2: 'There is no loose function called delta: it lives in the table, and the colon fetches it from there.', 3: 'The param set has no field called cutoff (it keeps its params in a list of its own), so this is nil, and calling anything on nil is an error.' } } },
      { bench: 'proof', lang: 'lua', proof: { want: '60 62 67 \n' },
        say: `<p>A bug hunt in Lua. This should print the steps, leaving out 64. It has <b>three slips</b>, each a habit carried over from
          another language or a finger that fell short.</p>
          <p>Lua stops at the first one it meets, so you'll see them one at a time. The last one runs without a word: in Lua a
          misspelt name is not an error, it is simply <code>nil</code>.</p>`,
        task: 'Run it, read the complaint, fix one slip, run again. It should print <code>60 62 67</code>.',
        code: LUA_HUNT_BAD,
        check: r => r.ok && String(r.stdout).trim() === '60 62 67' ? true : r.ok ? `It runs now, and prints "${String(r.stdout).trim()}". Nothing is skipped: is the name after ~= spelt the way it was declared?` : 'Lua stopped: the console under the editor says which line.',
        hints: ['Lua closes an <code>if</code> with the word <code>end</code>, not with a curly bracket.', 'Text is joined with <code>..</code>; a <code>+</code> tries to do arithmetic on it.', '<code>skp</code> was never declared, so it is nil, and no step is equal to nil. It should be <code>skip</code>.'],
        solution: LUA_HUNT_GOOD },
      { say: `<p>The other half of a norns script: draw the screen, answer a key. Thirteen lines without stopping, and this time the bar is
          speed too: <b>18 words a minute</b>, 92% right.</p>
          <p>Notice how little your right pinky has to do here compared with C. That is Lua.</p>`,
        task: 'Type it at 18 words a minute or better.', ...drill(NORNS_SCREEN, { acc: 92, wpm: 18 }) },
    ],
    outro: 'These are the lines of the norns module\'s scripts, and of every script in the norns community library. You can type one from a screenshot now.',
  },
  {
    id: 'stack-hands', title: 'stack languages at length', minutes: 16, bench: 'drill', blurb: 'Forth definitions, Uxntal\'s runes, PostScript, and hex bytes in runs',
    steps: [
      { say: `<p>Forth has one rule of punctuation: <b>the space</b>. <code>:</code> starts a definition and <code>;</code> ends it, and each
          is a word of its own, so each needs a space on both sides. So does the <code>(</code> of a stack comment like
          <code>( n -- n*n )</code>.</p>
          <p>Your thumb is doing a third of the work here. Let it keep time.</p>`,
        task: 'Type the six lines.', ...drill(FORTH_DEFS) },
      { say: `<p>Uxntal glues a one-character <b>rune</b> to the front of a word to say what kind of thing it is:</p>
          <ul><li><code>|0100</code> put what follows at this address &nbsp; <code>$1</code> leave one byte free</li>
          <li><code>@count</code> a label &nbsp; <code>&amp;loop</code> a label inside the last @ label</li>
          <li><code>#2a</code> push this number &nbsp; <code>.count</code> push a zero-page address</li>
          <li><code>,&amp;loop</code> push the short distance to a label (for a jump)</li></ul>
          <p>Seven runes: four on the number row, two at the bottom right, and <code>|</code> is <kbd>shift</kbd> + <kbd>\\</kbd>,
          far right. This program prints five stars and a line end.</p>`,
        task: 'Type the program.', ...drill(TAL_RUNES) },
      { say: `<p>Hex in runs: bytes as pairs of digits with a space between. Think <i>two keys, thumb</i>, like a waltz. The letters
          <code>a</code> to <code>f</code> are all left hand; in Uxntal they are <b>always lowercase</b>.</p>
          <ul><li>line 1: the bytes of the text "hello uxn" and a line end (0a)</li>
          <li>line 2: MIDI, note on then note off: middle C is 3c, full velocity is 7f</li>
          <li>line 3: a whole uxn program as raw bytes: a0 is LIT2, 17 is DEO, 00 is BRK</li>
          <li>line 4: Uxntal lets you push two bytes at once: <code>#6818</code> is <code>#68 #18</code></li></ul>`,
        task: 'Type the four lines.', ...drill(HEX_RUNS) },
      { bench: null, say: `<p>uxnasm is strict about the shape of a number, and the one mistake it does not catch is the worst.</p>`,
        quiz: { q: 'Four ways to type "print a line end". Which one assembles <b>and</b> works?',
          options: ['<code>#0a #18 DEO</code>', '<code>#0A #18 DEO</code>', '<code>#0a 18 DEO</code>', '<code>0x0a #18 DEO</code>'],
          answer: 0,
          why: 'A <code>#</code>, two lowercase hex digits, a space. The one to fear is the third: without its <code>#</code>, <code>18</code> is not a number to push but a raw byte dropped into the program, and byte 18 happens to be the instruction ADD. It assembles without a word and prints nothing.',
          wrong: { 1: 'uxnasm stops: "Hexadecimal invalid: #0A". Capitals are for instructions, lowercase for numbers.', 2: 'It assembles: that is the trouble. A bare <code>18</code> is the byte for ADD, so the port number never reaches the stack and nothing is printed.', 3: 'uxnasm stops: "Label unknown: 0x0a". <code>0x</code> belongs to C; here the rune is <code>#</code>.' } } },
      { say: `<p>PostScript reads backwards from C: the numbers first, then the word that uses them. Three marks:</p>
          <ul><li><code>/sq</code> a slash in front means "the name itself", not "run it" (right pinky, bottom row)</li>
          <li><code>{ }</code> a procedure: code kept for later (<kbd>shift</kbd> + the bracket keys, right pinky)</li>
          <li><code>(hello)</code> round brackets are text here, not a call</li></ul>
          <p><code>/name { ... } def</code> is PostScript's whole way of defining anything.</p>`,
        task: 'Type the seven lines.', ...drill(PS_LINES) },
      { bench: 'proof', lang: 'tal', proof: { want: 'hi\n' },
        say: `<p>A bug hunt in Uxntal. This should print <code>hi</code> and a line end: three characters, each pushed and sent to the console
          (port 18). It has <b>three slips</b>. uxnasm names two of them. The third assembles, and one letter quietly goes missing.</p>`,
        task: 'Run it, fix what uxnasm names, then find the one it doesn\'t. It should print <code>hi</code>.',
        code: TAL_HUNT_BAD,
        check: r => r.ok && r.stdout === 'hi\n' ? true : r.ok ? `It assembles, and prints ${JSON.stringify(r.stdout)}. A letter is lost: which line pushes its port number without a #?` : 'uxnasm stopped: the console under the editor says which line.',
        hints: ['Numbers in Uxntal are lowercase: <code>#0a</code>.', 'DEO ends in the letter O. The slip has a zero there, and uxnasm takes any word it doesn\'t know for a label.', 'On the line for 69, the 18 has lost its <code>#</code>: it became the instruction ADD.'],
        solution: TAL_HUNT_GOOD },
      { say: `<p>The classic Uxntal hello, start to finish. <code>;text</code> pushes the full address of the label, <code>LDAk</code> reads
          the byte there and keeps the address, and the loop goes round until it reads the 00 at the end. <code>"hello</code> is raw
          text; the bare <code>20</code>, <code>0a</code> and <code>00</code> after it are raw bytes: a space, a line end, the stop.</p>
          <p>Speed counts here: <b>16 words a minute</b>, 92% right. Runes are slow keys; that is why the bar is lower.</p>`,
        task: 'Type the program at 16 words a minute or better.', ...drill(TAL_HELLO, { acc: 92, wpm: 16 }) },
    ],
    outro: 'pebble.fs, seven.tal and score.ps from your esolang guide are made of exactly these lines. Try typing one of them out whole: it is the best way to read a program.',
  },
  {
    id: 'terminal', title: 'the terminal', minutes: 16, bench: 'drill', blurb: 'git and build commands as you really type them: flags, paths, pipes, quotes',
    steps: [
      { say: `<p>In a terminal there is no editor to catch you: return runs the line as it stands. Two keys do most of the work,
          both under the right pinky: <kbd>-</kbd> starts a flag, and <kbd>/</kbd> separates folders.</p>
          <p>A one-letter flag takes one dash (<code>-p</code>, <code>-m</code>, <code>-n 5</code>); a word takes two
          (<code>--stat</code>, <code>--oneline</code>). Here is a working day of git.</p>`,
        task: 'Type the seven commands.', ...drill(GIT_DAY) },
      { say: `<p>Paths and builds. <code>~</code> is your home folder (<kbd>shift</kbd> + the key left of 1), <code>./</code> means "in this
          folder", and a trailing <code>/</code> says "a folder". <code>make -j8</code> runs eight jobs at once;
          <code>-O2 -Wall -std=c11 -o synth</code> is a real clang line, and the last command prints how much flash and RAM a
          firmware takes.</p>`,
        task: 'Type the six lines. Capital O, not zero, in -O2.', ...drill(SH_PATHS) },
      { say: `<p>The marks that join programs together:</p>
          <ul><li><code>|</code> (<kbd>shift</kbd> + <kbd>\\</kbd>, right pinky) sends one program's output into the next</li>
          <li><code>&amp;&amp;</code> runs the second only if the first worked</li>
          <li><code>&gt;</code> writes output to a file; <code>2&gt;&amp;1</code> sends the errors (stream 2) wherever the output (stream 1) goes</li></ul>
          <p><code>2&gt;&amp;1</code> is four keys with no space between them, and three of them need shift. It is worth a few repeats on its own.</p>`,
        task: 'Type the six lines.', ...drill(SH_PIPES) },
      { bench: 'argv', lang: 'keys-sh',
        say: `<p>Before any program runs, the shell cuts your line into words at the spaces and hands the program a <b>list</b>. git never
          sees your line: it sees the list. Quotes are how you say "these words are one item".</p>
          <p>The line in the editor wants to commit with the message <i>fix: don't clip the output</i>. Run it as it is first, and
          look at the bench.</p>`,
        task: 'Make the whole message arrive as <b>one</b> argument after <code>-m</code>.',
        code: SH_QUOTE_START,
        check: r => { const a = argvOf(r.cmds, 1); return !a ? 'The shell can\'t finish reading that line yet: a quote is still open.'
          : same(a, ['git', 'commit', '-m', "fix: don't clip the output"]) ? true : `git would get ${a.length} items; it should get 4, the last one being the whole message.`; },
        hints: ['The apostrophe in <i>don\'t</i> is a quote mark to the shell. It opens a quote that nothing closes.', 'Inside double quotes an apostrophe is just a character: <code>"fix: don\'t clip the output"</code>.'],
        solution: SH_QUOTE_GOOD },
      { bench: null, say: `<p>Quotes also switch off the shell's own cleverness. Outside quotes, <code>*</code> is a pattern, and zsh replaces it
          with the file names that match <b>before</b> the program starts.</p>`,
        quiz: { q: 'You want <code>find</code> to look through every folder for files ending in .tal. Which line gives find the pattern itself?',
          options: ['<code>find . -name \'*.tal\'</code>', '<code>find . -name *.tal</code>', '<code>find . -name "*.tal</code>', '<code>find . -name \'*.tal"</code>'],
          answer: 0,
          why: 'In single quotes nothing is special: find receives the five characters <code>*.tal</code> and does the matching itself, in every folder. Double quotes would do here too; single quotes are the habit to have, because inside them even <code>$</code> is left alone.',
          wrong: { 1: 'zsh expands the star first. With .tal files in this folder, find gets their names instead of the pattern; with none, zsh stops with "no matches found" and find never runs.', 2: 'The quote is never closed, so the shell waits for more with a <code>dquote&gt;</code> prompt.', 3: 'A quote is closed by the same mark that opened it. This one is still open.' } } },
      { bench: 'argv', lang: 'keys-sh',
        say: `<p>A bug hunt: three command lines, each with a quoting slip.</p>
          <ol><li>a commit message with an apostrophe in it</li>
          <li>a search for the phrase <i>TODO: fix</i> in <code>src/</code>, counted</li>
          <li>the first 16 bytes of a file whose name has a space in it: <i>my patch.rom</i></li></ol>
          <p>The bench shows what each program would really be handed.</p>`,
        task: 'Fix all three so each program gets the list it should.',
        code: SH_HUNT_BAD,
        check: r => {
          const a = argvOf(r.cmds, 1), b = argvOf(r.cmds, 2), b2 = argvOf(r.cmds, 2, 1), c = argvOf(r.cmds, 3);
          if ((r.cmds || []).length !== 3) return 'Keep the three lines, one command on each.';
          if (!same(a, ['git', 'commit', '-m', "don't clip the output"])) return 'Line 1: git should get 4 items, the last being <i>don\'t clip the output</i>.';
          if (!same(b, ['grep', '-rn', 'TODO: fix', 'src/']) || !same(b2, ['wc', '-l'])) return 'Line 2: grep should get the phrase <i>TODO: fix</i> as one item, then <code>src/</code>. As typed, it would search for "TODO:" in a file called fix.';
          if (!same(c, ['xxd', '-l', '16', 'my patch.rom'])) return 'Line 3: xxd should get one file name, <i>my patch.rom</i>, not two.';
          return true; },
        hints: ['Line 1: single quotes can\'t hold an apostrophe. Use double quotes round the message.', 'Line 2: put the phrase in quotes.', 'Line 3: quote the name, or put a backslash before the space: <code>my\\ patch.rom</code>.'],
        solution: SH_HUNT_GOOD },
      { say: `<p>The densest lines you'll meet: a Ghostscript render, a tagged commit, a find piped into a count, and gforth making a WAV
          and playing it. Almost every other key is punctuation, so this step asks for <b>95% right</b>: in a terminal a wrong key is a
          wrong command.</p>`,
        task: 'Type the four lines with 95% right or better.', ...drill(SH_DENSE, { acc: 95, rhythm: true }) },
    ],
    outro: 'The ship module runs these commands for real. From here on you can type them without watching your hands, which leaves your eyes free for what they print.',
  },
  {
    id: 'flow', title: 'endurance and rhythm', minutes: 20, bench: 'drill', blurb: 'steadiness, your slowest pairs of keys, a whole program blind, and editing in a handful of keys',
    steps: [
      { say: `<p>Speed is not fast fingers. It is the absence of stalls. Watch a quick typist and you'll hear an even patter; watch a slow
          one and you'll hear bursts and gaps.</p>
          <p>So the bench now measures <b>steadiness</b>: it takes the time between each right key and the next (a <i>gap</i>), finds your
          middle gap (your beat), and counts what share of the gaps fall between half and double that beat. 100% is a metronome.</p>
          <p>The way to raise it feels wrong at first: <b>slow the letters down</b> to the pace of the brackets.</p>`,
        task: 'Type the loop at one even pace. 60% steadiness or better, 90% right.', ...drill(STEADY_TEXT, { steady: 60 }) },
      { bench: null, say: `<p>Why the <i>middle</i> gap (the median) and not the average?</p>`,
        quiz: { q: 'A run of 100 keys, 200 ms apart, with one 6-second stop to think in the middle. Which number hardly moves because of the stop?',
          options: ['the median gap', 'the average gap', 'words a minute', 'the longest gap'],
          answer: 0,
          why: 'The median is still 200 ms: one odd gap among a hundred can\'t shift the middle. The average jumps from 200 to about 259 ms, and the speed drops with it. Measures built on a median shrug off the rare disaster and show the habit, which is why steadiness is counted against it: a stop to think costs you one gap, not the run.',
          wrong: { 1: 'It moves a lot: 6 seconds shared out over 99 gaps adds about 59 ms to every one of them.', 2: 'It falls: the run takes 6 seconds longer for the same characters.', 3: 'That <i>is</i> the stop.' } } },
      { say: `<p>Where does the time go? Not into single keys: into <b>pairs</b>. Two keys in a row are called a <i>bigram</i>, and each has
          its own cost: <code>th</code> rolls off two hands, <code>-&gt;</code> is one hand reaching twice with a shift in between.</p>
          <p>The bench has been timing every pair you've typed in this chapter. This text is chosen from the chapter's lines for
          <b>your</b> slowest pairs (they're listed under the keyboard; the module's page keeps the full table). Practising only what is slow is
          how musicians do it: the hard bar, alone, slowly.</p>`,
        task: 'Type it. No speed bar here: make the slow pairs smooth. 90% right.', ...drill(PAIRS_TEXT, { rhythm: true, fromPairs: CORPUS }) },
      { say: `<p>A whole program, and the picture of the keyboard is gone. This is a real one: paste it into the iron module's
          playground and it plays a four-note arpeggio.</p>
          <p>Thirteen lines. Don't look down. If you lose a key, feel for the bumps on F and J and start the reach again from home.</p>`,
        task: 'Type the program blind: 92% right, 60% steadiness.', ...drill(C_PROGRAM, { acc: 92, steady: 60, blind: true }) },
      { bench: 'golf', lang: 'js',
        say: `<p>The other half of speed is editing. Two lines exist; they should be inside a loop. Retyping is 60 keys. The editor's way:</p>
          <ol><li>on the empty first line: <code>for</code> <kbd>tab</kbd> and the count, <code>4</code></li>
          <li><kbd>↓</kbd> three times to the note line, <kbd>⇧↓</kbd> to stretch the selection onto the next line</li>
          <li><kbd>⌥↑</kbd> carries both lines up, into the loop</li>
          <li><kbd>tab</kbd> pushes the selected lines in</li></ol>
          <p>An empty line left behind doesn't count against you.</p>`,
        task: 'Put the two lines inside a loop of 4, in 18 keys or fewer.',
        hints: ['Click the empty first line before you start. Clicks are free.', 'With lines selected, <kbd>tab</kbd> indents them instead of typing spaces, and <kbd>⇧tab</kbd> takes it back.'],
        ...golf(G_LOOP_START, G_LOOP) },
      { bench: 'golf', lang: 'c',
        say: `<p>Two more moves that save the most. <b>Select, then type a bracket</b>: the editor puts the pair round the selection
          (quotes too). And <kbd>⌘/</kbd> comments every line the selection touches, in the mark of the language you're in:
          <code>//</code> here and in JavaScript, <code>\\</code> in Forth, <code>%</code> in PostScript, and in Uxntal it wraps the line in
          <code>( )</code>.</p>
          <p>To select without the mouse, use the Mac's own text keys, which work in every text box on your machine:
          <kbd>⌥←</kbd> <kbd>⌥→</kbd> jump a word, <kbd>⌘←</kbd> <kbd>⌘→</kbd> jump to the ends of the line, and holding
          <kbd>⇧</kbd> selects as you go. <kbd>⌥⌫</kbd> deletes a whole word.</p>
          <p>The mix below is wrong (only the right channel is halved), and two debug prints should be silenced, not deleted.</p>`,
        task: 'Bracket <code>left + right</code>, and comment out both printf lines, in 10 keys or fewer.',
        hints: ['Select <code>left + right</code> (drag, or double-click and shift-click), then press <kbd>(</kbd>.', 'Select from anywhere on line 2 to anywhere on line 3, then <kbd>⌘/</kbd>.'],
        ...golf(G_WRAP_START, G_WRAP) },
      { say: `<p>The long run. A whole JavaScript instrument, blind, against the clock, with all three measures at once:
          <b>22 words a minute, 95% right, 65% steady</b>.</p>
          <p>That is a working pace, not a ceiling. The bench names the pace you reach: <i>working pace</i> from 15, <i>fluent</i> from 25,
          <i>at speed</i> from 40. Come back to this step whenever you like; it is the chapter's measuring stick.</p>`,
        task: 'Type the program blind, inside the clock.', ...drill(JS_PROGRAM, { acc: 95, steady: 65, blind: true, clock: secondsAt(JS_PROGRAM, 22) }) },
    ],
    outro: 'That was every language in the rack. The warm-up on the rack keeps choosing real lines for your weak keys, and this module\'s page shows your slowest pairs: a minute a day keeps all of it.',
  },
];

export const deepPuzzles = [
  { id: 'keys-polyglot', title: 'polyglot sprint', bench: 'drill',
    say: '<p>Four lines, four languages: C, norns Lua, pebble, Uxntal. The clock is set for 25 words a minute.</p>',
    task: 'Type all four inside the clock, 92% right or better.', ...drill(POLYGLOT, { acc: 92, clock: secondsAt(POLYGLOT, 25), rhythm: true }) },
  { id: 'keys-relay', title: 'five-language relay', bench: 'drill',
    say: '<p>The shell hands over to PostScript, then JavaScript, Teletype and the Lisp of the lisp module. Each has its own punctuation; the clock doesn\'t care. It is set for 25 words a minute.</p>',
    task: 'Type all five inside the clock, 92% right or better.', ...drill(RELAY, { acc: 92, clock: secondsAt(RELAY, 25), rhythm: true }) },
];

// ------------------------------------------------------------------ checks that run inside the app (the real editor, the real tools)

/** how many keys a golf demo presses (a selection made with keys says how many) */
export const demoKeys = demo => demo.reduce((n, d) => n + (typeof d === 'string' ? d.length : d.k ? 1 : d.keys || 0), 0);

/** play a golf demo into a real editor: { text, keys } */
async function replay(step) {
  const { editor } = await import('../../core/editor.js');
  const el = document.createElement('div'); el.className = 'offscreen'; document.body.append(el);
  try {
    const ed = editor(el, { value: step.code, lang: step.lang });
    const ta = ed.textarea; ta.focus(); ta.setSelectionRange(0, 0);
    let keys = 0;
    const key = (k, m = {}) => {
      keys++;
      const e = new KeyboardEvent('keydown', { key: k, bubbles: true, cancelable: true, metaKey: !!m.cmd, altKey: !!m.alt, shiftKey: !!m.shift });
      ta.dispatchEvent(e);
      if (!e.defaultPrevented && k.length === 1 && !m.cmd && !m.alt) {
        const s = ta.selectionStart, t = ta.selectionEnd;
        if (!document.execCommand || !document.execCommand('insertText', false, k)) { ta.setRangeText(k, s, t, 'end'); ta.dispatchEvent(new Event('input')); }
      }
    };
    for (const d of step.golf.demo) {
      if (typeof d === 'string') { for (const ch of d) key(ch); continue; }
      if (d.k) { key(d.k, d); continue; }
      const what = d.select != null ? d.select : d.at, p = ta.value.indexOf(what);
      if (p < 0) throw new Error('the demo looked for ' + JSON.stringify(what) + ' and it is not there');
      ta.setSelectionRange(p, d.select != null ? p + what.length : p);
      keys += d.keys || 0;
    }
    return { text: ta.value, keys };
  } finally { el.remove(); }
}

export const deepTests = [
  { name: 'the golf steps can be done in their par, in the real editor', run: async () => {
    for (const l of deepLessons) for (const [i, s] of l.steps.entries()) {
      if (!s.golf) continue;
      const r = await replay(s);
      if (neat(r.text) !== neat(s.golf.target)) return `${l.id} step ${i + 1}: the demo made ${JSON.stringify(r.text)}`;
      if (r.keys !== s.golf.par) return `${l.id} step ${i + 1}: the demo took ${r.keys} keys, par says ${s.golf.par}`;
      const v = s.check({ code: r.text, keys: r.keys });
      if (v !== true) return `${l.id} step ${i + 1}: ${v}`;
    }
    return true;
  } },
  { name: 'the bug hunts start broken, and the tools say so', run: async ww => {
    const { runTool } = await import('./bench-deep.js');
    const tools = await ww.api('tools');
    const said = [];
    for (const [lang, bad, line, has, tool] of [['c', C_HUNT_BAD, 8, "'->'", 'clang'], ['lua', LUA_HUNT_BAD, 8, "'}'", 'lua'], ['tal', TAL_HUNT_BAD, 4, '#0A', 'uxn']]) {
      if (tools && tools[tool] === false) { said.push(tool + ' missing'); continue; }
      const r = await runTool(ww.api, lang, bad);
      if (r.ok || r.line !== line || !String(r.said).includes(has)) return `${lang}: expected a complaint about ${has} on line ${line}, got ${JSON.stringify(r).slice(0, 300)}`;
    }
    return true;
  } },
  { name: 'a drill step reports rhythm, a clock and slow pairs', run: async ww => {
    const { drillBench } = await import('./bench.js');
    const el = document.createElement('div'), b = drillBench(el, ww, {});
    const s = deepPuzzles[0];
    b.step(s, 0); b.load(s.solution);
    const r = await b.run(s.solution, s);
    b.destroy();
    return r.done && r.steady === 100 && r.slow.length === 3 && s.check(r) === true && !!el.querySelector('.keys-clock').textContent ? true : JSON.stringify(r);
  } },
  { name: 'typing a drill to the end shows rhythm, and says why a careless run is not yet', run: async ww => {
    const { drillBench } = await import('./bench.js');
    const el = document.createElement('div'); el.className = 'offscreen'; document.body.append(el);
    const before = ww.progress.data.keys, got = [];
    try {
      const b = drillBench(el, ww, { report: r => got.push(r) }), s = drill('p->x;', { rhythm: true });
      b.step(s, 0); b.load(s.code);
      const target = el.querySelector('.keys-target');
      for (const ch of 'p-q>x;') target.dispatchEvent(new KeyboardEvent('keydown', { key: ch, bubbles: true, cancelable: true }));
      b.destroy();
      const text = el.querySelector('.keys-summary').textContent, pairs = (ww.progress.data.keys || {}).pairs || {};
      return got.length === 1 && got[0].accuracy === 83.3 && /steadiness/.test(text) && /not yet: 83.3% right/.test(text) && !/\[object/.test(text) && !!pairs['->']
        ? true : JSON.stringify([got, text, Object.keys(pairs)]);
    } finally { ww.progress.data.keys = before; el.remove(); }
  } },
  { name: 'the argv bench draws one box an argument', run: async ww => {
    const { argvBench } = await import('./bench-deep.js');
    const el = document.createElement('div'), b = argvBench(el, ww);
    const r = await b.run('make -j8 2>&1 | tee build.log\nfind . -name *.tal\n');
    const boxes = [...el.querySelectorAll('.keys-arg')].map(x => x.textContent);
    return r.ok && same(boxes, ['0make', '1-j8', '0tee', '1build.log', '0find', '1.', '2-name', '3*.tal']) && el.querySelectorAll('.keys-arg.exp').length === 1 && !/\[object/.test(el.textContent) && /stream 2 goes wherever stream 1 goes/.test(el.textContent)
      ? true : JSON.stringify([boxes, el.textContent]);
  } },
];
