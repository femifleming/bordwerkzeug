// iron, the second chapter (part two): undefined behaviour and the tools that catch bugs, many files and the
// linker, fixed point. The sanitizers, the linker and the chip's linker are the real ones (real.js).
// The debugger session and the fault frame in `bugs` were recorded with lldb on a Cortex-M4 in QEMU, from the C shown.
import { ran, passed, clean, parseProbes } from './lab.js';
import { T } from './lessons-deep.js';

const C = String.raw;
const chip = r => (r.chip ? null : (ran(r) || 'The chip\'s compiler didn\'t answer.'));

// ------------------------------------------------------------------ bugs

const UP_START = C`#include <stdint.h>

/* the next number, but never past the top:
   at 2147483647 it should stay where it is */
int32_t count_up(int32_t n)
{
    if (n + 1 < n) return n;   /* did it wrap? */
    return n + 1;
}
`;
const UP_DONE = C`#include <stdint.h>

/* the next number, but never past the top:
   at 2147483647 it should stay where it is */
int32_t count_up(int32_t n)
{
    if (n == INT32_MAX) return n;   /* ask first */
    return n + 1;
}
`;
const UP_TEST = T(C`    int32_t (*volatile up)(int32_t) = count_up;
    T(up(5) == 6 && up(-1) == 0, "count_up(5) is 6, count_up(-1) is 0");
    T(up(INT32_MAX - 1) == INT32_MAX, "count_up(2147483646) is 2147483647");
    T(up(INT32_MAX) == INT32_MAX, "count_up(2147483647) stays there (it gave %d)", (int)up(INT32_MAX));`);

const SAN_START = C`#include <stdint.h>
#include <stdlib.h>
#include <string.h>
#include <math.h>

/* how many samples is this many minutes at 48 kHz? */
uint32_t song_samples(int minutes)
{
    return 60 * 48000 * minutes;
}

/* a mask for one of 32 voices, 0 to 31 */
uint32_t voice_bit(int n)
{
    return 1 << n;
}

/* the loudest sample in a block of n */
float loudest(const float *x, int n)
{
    float top = 0;
    for (int i = 0; i <= n; i++) {
        if (fabsf(x[i]) > top) top = fabsf(x[i]);
    }
    return top;
}

/* a copy of a name; whoever asked must free it */
char *copy_name(const char *name)
{
    char *mine = malloc(strlen(name));
    if (mine) strcpy(mine, name);
    return mine;
}
`;
const SAN_DONE = C`#include <stdint.h>
#include <stdlib.h>
#include <string.h>
#include <math.h>

/* how many samples is this many minutes at 48 kHz? */
uint32_t song_samples(int minutes)
{
    return 60u * 48000u * (uint32_t)minutes;
}

/* a mask for one of 32 voices, 0 to 31 */
uint32_t voice_bit(int n)
{
    return 1u << n;
}

/* the loudest sample in a block of n */
float loudest(const float *x, int n)
{
    float top = 0;
    for (int i = 0; i < n; i++) {
        if (fabsf(x[i]) > top) top = fabsf(x[i]);
    }
    return top;
}

/* a copy of a name; whoever asked must free it */
char *copy_name(const char *name)
{
    /* strlen doesn't count the 0 at the end */
    char *mine = malloc(strlen(name) + 1);
    if (mine) strcpy(mine, name);
    return mine;
}
`;
const SAN_TEST = T(C`    T(song_samples(3) == 8640000u, "3 minutes is 8,640,000 samples");
    T(song_samples(1440) == 4147200000u, "a day, 1440 minutes, is 4,147,200,000");
    T(voice_bit(0) == 1u && voice_bit(5) == 32u, "voice_bit(0) is 1, voice_bit(5) is 32");
    T(voice_bit(31) == 0x80000000u, "voice_bit(31) is 0x80000000");
    float *x = calloc(96, sizeof *x);
    x[40] = -0.7f;
    T(loudest(x, 96) == 0.7f, "the loudest of 96 samples is 0.7");
    free(x);
    char *s = copy_name("tremolo");
    T(s && strcmp(s, "tremolo") == 0, "copy_name(\"tremolo\") says tremolo");
    free(s);`);

const BYTES_START = C`#include <stdint.h>
#include <string.h>

/* four bytes, lowest first, as a WAV header has them */
uint32_t u32_le(const uint8_t *p)
{
    return *(const uint32_t *)p;
}

/* two bytes, highest first, signed */
int16_t s16_be(const uint8_t *p)
{
    return *(const int16_t *)p;
}
`;
const BYTES_DONE = C`#include <stdint.h>
#include <string.h>

/* four bytes, lowest first, as a WAV header has them */
uint32_t u32_le(const uint8_t *p)
{
    return (uint32_t)p[0]
         | (uint32_t)p[1] << 8
         | (uint32_t)p[2] << 16
         | (uint32_t)p[3] << 24;
}

/* two bytes, highest first, signed */
int16_t s16_be(const uint8_t *p)
{
    return (int16_t)(p[0] << 8 | p[1]);
}
`;
const BYTES_TEST = T(C`    static const uint8_t wav[] = { 0x01, 0x80, 0xBB, 0x00, 0x00, 0x00, 0xEE, 0x02, 0x80, 0xFF, 0x38, 0x00 };
    volatile int one = 1;
    T(u32_le(wav + one) == 48000u, "80 BB 00 00, lowest first, is 48000 (it gave %u)", (unsigned)u32_le(wav + one));
    T(u32_le(wav + 5 * one) == 0x8002EE00u, "00 EE 02 80 is 0x8002EE00 (it gave 0x%08X)", (unsigned)u32_le(wav + 5 * one));
    T(s16_be(wav + 9 * one) == -200, "FF 38, highest first, is -200 (it gave %d)", s16_be(wav + 9 * one));
    T(s16_be(wav + 6 * one) == (int16_t)0xEE02, "EE 02 is -4606 (it gave %d)", s16_be(wav + 6 * one));
    T(s16_be(wav + 7 * one) == 0x0280, "02 80 is 640 (it gave %d)", s16_be(wav + 7 * one));`);

const ASSERT_START = C`#include <assert.h>
#include <stdint.h>

#ifndef BLOCK
#define BLOCK 96        /* frames in one block */
#endif

/* 1. the engine makes 32 frames at a time, so BLOCK has to
      be a multiple of 32. Make any other BLOCK fail to build */


/* 2. a fade counts down. This is wrong in the release */
static int fade_left = 10;

static int fade_step(void)
{
    fade_left = fade_left - 1;
    return fade_left;
}

int next_block(void)
{
    assert(fade_step() >= 0);
    return fade_left;
}
`;
const ASSERT_DONE = C`#include <assert.h>
#include <stdint.h>

#ifndef BLOCK
#define BLOCK 96        /* frames in one block */
#endif

/* 1. the engine makes 32 frames at a time, so BLOCK has to
      be a multiple of 32. Make any other BLOCK fail to build */
_Static_assert(BLOCK % 32 == 0, "BLOCK: a multiple of 32");

/* 2. a fade counts down. This is wrong in the release */
static int fade_left = 10;

static int fade_step(void)
{
    fade_left = fade_left - 1;
    return fade_left;
}

int next_block(void)
{
    int left = fade_step();     /* the work, always done */
    assert(left >= 0);          /* the check, sometimes */
    return fade_left;
}
`;
const ASSERT_TEST = T(C`    T(next_block() == 9 && next_block() == 8, "two blocks take the fade from 10 to 8 (fade_left is %d)", fade_left);`);
const VARIANTS = [{ name: 'as you wrote it', flags: [] }, { name: 'a block of 64', flags: ['-DBLOCK=64'] }, { name: 'a block of 100', flags: ['-DBLOCK=100'] },
  { name: 'the release', flags: ['-DNDEBUG'] }];

const WHO_START = C`#include <stdint.h>
#include <stddef.h>

/* the firmware's functions, from its symbol table */
struct sym { uint32_t addr; const char *name; };
static const struct sym SYMS[] = {
    { 0x1C, "quiet" },      { 0x2C, "loud" },
    { 0x3C, "fill" },       { 0x5E, "render" },
    { 0x80, "set_mode" },   { 0x90, "main" },
    { 0xA4, "hard_fault" }, { 0xAE, "reset" },
    { 0xF0, "keep" },       { 0x10C, NULL },  /* the end */
};

/* the function that holds this address, or "?" */
const char *who(uint32_t addr)
{
    return "?";
}

/* what the processor pushed when it faulted:
   r0 r1 r2 r3 r12 lr pc xpsr */
enum { R0, R1, R2, R3, R12, LR, PC, XPSR };

/* where it went wrong: the function pc is in or,
   when pc is nowhere, the one that made the call */
const char *blame(const uint32_t *frame)
{
    return "?";
}
`;
const WHO_DONE = WHO_START.replace(`{
    return "?";
}

/* what`, `{
    const char *name = "?";
    if (addr < SYMS[0].addr) return "?";
    for (int i = 0; SYMS[i].name; i++) {
        if (addr >= SYMS[i].addr && addr < SYMS[i + 1].addr)
            name = SYMS[i].name;
    }
    return name;
}

/* what`).replace(`{
    return "?";
}
`, `{
    const char *at = who(frame[PC]);
    if (at[0] != '?') return at;
    return who(frame[LR]);
}
`);
const WHO_TEST = T(C`    const char *(*volatile w)(uint32_t) = who;
    T(!strcmp(w(0x5E), "render"), "who(0x5E), render's first byte: render (it said %s)", w(0x5E));
    T(!strcmp(w(0x7E), "render"), "who(0x7E), just before set_mode: still render (it said %s)", w(0x7E));
    T(!strcmp(w(0x10A), "keep"), "who(0x10A), inside the last function: keep (it said %s)", w(0x10A));
    T(!strcmp(w(0x0), "?") && !strcmp(w(0x10C), "?") && !strcmp(w(0x20000000), "?"), "0x0, 0x10C and 0x20000000 hold no function: ?");
    static const uint32_t real[8] = { 0x00000002, 0x00000020, 0x00000320, 0, 0, 0x0000008B, 0x00000000, 0x00000000 };
    T(!strcmp(blame(real), "set_mode"), "the recorded crash: set_mode made the call (it said %s)", blame(real));
    static const uint32_t other[8] = { 0x20000040, 32, 3200, 32, 0, 0x00000069, 0x00000050, 0x01000000 };
    T(!strcmp(blame(other), "fill"), "a crash with pc in fill: fill (it said %s)", blame(other));`);

export const bugs = {
  id: 'bugs', title: 'bugs, and the tools that catch them', minutes: 32, bench: 'lab',
  blurb: 'undefined behaviour, the sanitizers, bytes into numbers, asserts, a debugger session, and a crash read from its stack',
  steps: [
    {
      chip: true, harness: UP_TEST,
      say: `<p>This function guards against running off the top of its type. The guard reads well: "if n + 1 came out
        smaller than n, it wrapped". Run it, and look at the assembly. The guard is gone. There is no compare in there at all.</p>
        <p>The C standard says a <b>signed</b> number that grows past its largest value is <b>undefined behaviour</b>, UB for
        short. That doesn't mean "you get some odd number". It means the standard puts no limit on what the program does,
        so a compiler may assume it <i>never happens</i>. If it never happens, <code>n + 1 &lt; n</code> is always
        false, and code behind a test that is always false can go.</p>
        <p>The compiler isn't being spiteful. The same assumption lets it speed up loops that count with an <code>int</code>.
        The price is yours: <b>test before you do the thing, never after</b>.</p>
        <p>Unsigned numbers are different. They wrap, by the standard, on every machine. Go does the same for all its
        integers, and Python never runs out at all, which is why this rule feels strange coming from there.</p>`,
      task: `Make the guard survive: ask whether <code>n</code> is at the top before adding. <code>INT32_MAX</code> from <code>stdint.h</code> is 2147483647.`,
      code: UP_START, check: passed,
      hints: ['The question "is there room for one more?" needs no adding.', 'if (n == INT32_MAX) return n;'],
      solution: UP_DONE,
    },
    {
      san: 'address,undefined', harness: SAN_TEST,
      say: `<h3>a bug hunt with instruments</h3>
        <p>Four functions, four bugs. On an ordinary build they may well give every right answer, and that is
        what makes them dangerous: nobody looks.</p>
        <p>clang can build a program that <b>watches itself</b>. Two flags:</p>
        <pre>clang -g -fsanitize=address,undefined main.c</pre>
        <p><b>AddressSanitizer</b> puts poisoned memory around each array and each piece from <code>malloc</code>, and
        checks every read and write. It stops at the first bad one. <b>UBSan</b> checks arithmetic, shifts and pointers,
        prints <code>runtime error</code> with the line, and lets the program go on. <code>-g</code> keeps the line numbers.</p>
        <p>Your code is built that way now. Fix what it reports and run again: ASan shows one bug at a time, so expect a few rounds.</p>
        <p>They see only what <i>happens</i>. A path your test doesn't walk isn't checked. That is why they belong
        with tests, and why "it ran clean" is worth as much as the test is.</p>`,
      task: `Get all six tests to pass and the sanitizers to say nothing.`,
      code: SAN_START, check: clean,
      hints: ['60 * 48000 * minutes is worked out in int, before it becomes a uint32_t. Make the numbers unsigned: 60u.', '1 is a signed int, and bit 31 is its sign. Write 1u << n.', 'loudest looks at x[n], which isn\'t there.', 'Text in C ends with a zero byte. strlen doesn\'t count it, strcpy does copy it: malloc(strlen(name) + 1).'],
      solution: SAN_DONE,
    },
    {
      quiz: { q: 'Which way of using the sanitizers fits a firmware project?',
        options: ['Leave them on in the firmware you ship, so that bugs on stage are caught',
          'Build the parts that don\'t touch hardware for your computer, with the sanitizers on, and run their tests at every change',
          'Run them once, before the release: they are too slow for every day'], answer: 1,
        why: 'Yes. AddressSanitizer needs a runtime library and a shadow copy of memory that a chip with 256 KB can\'t give, and the program runs about twice as slowly. On a computer that cost is nothing for a test. The condition is that your logic can be compiled without the hardware, which is a reason to write it that way.',
        wrong: { 0: 'The chip has no room for it: the shadow memory and the runtime library alone are more than it has. Real-time audio can\'t pay the slowdown either.', 2: 'A test like the last one takes a blink. The later a bug is found, the more code was built on top of it.' } },
    },
    {
      san: 'address,undefined', harness: BYTES_TEST,
      say: `<p>Bytes arrive: a file, USB, a wire. You want the number they spell. The tempting line is a <b>cast</b>, a
        change of a pointer's type: "these four bytes are a <code>uint32_t</code>, just read it". Three things are wrong with it.</p>
        <ul><li><b>Alignment.</b> A <code>uint32_t *</code> must hold an address that is a multiple of 4. This one often isn't.
        The SP-1's Cortex-M4 can do some misaligned loads and faults on others (a float load, for one), so it works until the
        compiler picks another instruction.</li>
        <li><b>Aliasing.</b> C lets the compiler assume that memory made as one type isn't read as another. Reading
        through <code>uint8_t *</code> is the exception; the other way round isn't allowed.</li>
        <li><b>Byte order.</b> <code>48000</code> is <code>0x0000BB80</code>. Your computer and the SP-1 store the lowest byte
        first, <code>80 BB 00 00</code>: <b>little-endian</b>. Many wires send the highest first: <b>big-endian</b>.</li></ul>
        <p>Building the number with shifts has none of these problems, says the byte order out loud, and compilers turn it back into one
        load where that is safe. When only the type changes, a float's bits for instance, use <code>memcpy(&amp;bits, &amp;f, 4)</code>.</p>`,
      task: `Rewrite both functions with <code>p[0]</code>, <code>p[1]</code> and shifts. Mind the top byte: a <code>uint8_t</code> becomes a signed <code>int</code> before it is shifted.`,
      code: BYTES_START, check: clean,
      hints: ['u32_le: p[0] | p[1] << 8 | p[2] << 16 | p[3] << 24, then see what UBSan says about the last one.', 'Put (uint32_t) in front of each p[...], so the shift happens in 32 unsigned bits.', 's16_be: return (int16_t)(p[0] << 8 | p[1]);'],
      solution: BYTES_DONE,
    },
    {
      variants: VARIANTS, harness: ASSERT_TEST,
      say: `<p>The best bug report is the one you write yourself, before the bug. C has two.</p>
        <p><code>_Static_assert(condition, "why");</code> is checked by the <b>compiler</b>. False, and the program doesn't
        build. It costs nothing on the chip. Sleepcousonique guards its block size this way (Zephyr's name for it is <code>BUILD_ASSERT</code>).</p>
        <p><code>assert(condition)</code> from <code>assert.h</code> is checked while <b>running</b>. False, and the program
        prints the line and stops. It is for things that can't be wrong unless <i>you</i> made a mistake: a null
        block, an index past the end. Never use it for a bad MIDI byte or a missing file, which will happen.</p>
        <p>Then the trap. A release is often built with <code>-DNDEBUG</code> (<code>-D</code> defines a name, as
        <code>#define</code> would), and that makes every <code>assert(...)</code> vanish, <i>with whatever was inside it</i>.</p>
        <p>The bench builds your file four times, with the flags it shows.</p>`,
      task: `Add the static assert, so that a block of 64 builds and a block of 100 doesn't. Then make <code>next_block</code> do its work in the release too.`,
      code: ASSERT_START,
      check: r => {
        const p = passed(r); if (p !== true) return p;
        const [, ok64, bad100, rel] = r.variants;
        if (!ok64.built) return 'A block of 64 should build: 64 is twice 32.';
        if (bad100.built) return 'A block of 100 still builds. Put a _Static_assert at the top level of the file: BLOCK % 32 is what is left over after dividing by 32.';
        if (!rel.built) return 'The release doesn\'t build: ' + (rel.first.msg || 'see the bench') + '.';
        const t = parseProbes(rel.out).tests;
        return t.length && t.every(x => x.ok) ? true : 'In the release the fade doesn\'t move: with NDEBUG the whole assert is gone, and fade_step() went with it. Call it on a line of its own.';
      },
      hints: ['_Static_assert(BLOCK % 32 == 0, "BLOCK: a multiple of 32");', 'int left = fade_step();  and on the next line  assert(left >= 0);'],
      solution: ASSERT_DONE,
    },
    {
      say: `<p>Sometimes no tool points at the line, and you need to look inside a running program. That is a
        <b>debugger</b>: here <code>lldb</code>, connected to a Cortex-M4. (<code>gdb</code>, common in firmware work, has the same ideas and nearly the same words.)</p>
        <p>The trouble: <code>gain</code> is set to 256 and never written again, yet the synth is far too loud.
        A <b>breakpoint</b> stops at a function; <code>p</code> prints. Then the best trick there is, a <b>watchpoint</b>: the
        chip itself watches an address and stops at whoever writes it.</p>
        <pre>(lldb) breakpoint set --name render
(lldb) continue
  stop reason = breakpoint 1.1
(lldb) p syn.gain
(int16_t) 256
(lldb) watchpoint set variable syn.gain
(lldb) continue
  Watchpoint 1 hit:
  old value: 256
  new value: 3200
(lldb) bt
  frame #0: fill(out=0x20000000, n=32) at synth.c:12
  frame #1: render(s=0x20000000) at synth.c:19
  frame #2: main at synth.c:35
(lldb) frame variable
(int16_t *) out = 0x20000000
(int) n = 32
(int) i = 32</pre>
        <p><code>bt</code> is the <b>backtrace</b>: who called whom, the newest on top. <code>frame variable</code> shows the
        locals of the top one. A stop costs you the sound, so debuggers suit logic; for timing you count
        cycles or toggle a pin.</p>`,
      quiz: { q: 'In this program <code>struct synth</code> is <code>int16_t block[32]</code> followed by <code>int16_t gain</code>. What does the session tell you?',
        options: ['render multiplies gain by the wrong number: it is the function that uses it',
          'fill takes one step too many: with i = 32 it writes past block, and gain is the next thing in memory',
          'the breakpoint changed the timing, and the number is noise'], answer: 1,
        why: 'Yes. i equals n, so the loop says <= where it should say <. 3200 is even its fingerprint: 32 x 100, what fill puts there. ASan doesn\'t catch this one, because both fields are inside one struct.',
        wrong: { 0: 'render only reads gain. The watchpoint stopped at the writer, and the top line of bt names it: fill.', 2: 'A watchpoint reports a real write, with the line that did it. Look at i and n.' } },
    },
    {
      harness: WHO_TEST,
      say: `<p>And when the program is already dead? On a bad access the Cortex-M4 pushes eight words on the stack
        and jumps to a <b>fault handler</b>. <code>pc</code>, the address of the instruction that failed, is the seventh;
        <code>lr</code>, where the running function would return to, the sixth. Also at
        <code>0xE000ED28</code> is CFSR, a register whose bits say what kind of fault.</p>
        <p>This is what the same program left behind when it called <code>set_mode(2)</code>, a mode with no function in the table:</p>
        <pre>r0  00000002     r12 00000000
r1  00000020     lr  0000008B
r2  00000320     pc  00000000
r3  00000000     CFSR 00020000</pre>
        <p><code>pc</code> is 0: the processor jumped through an empty pointer. CFSR's bit 17, INVSTATE, says the same in the
        chip's words. No function lives at 0, so ask <code>lr</code>: 0x8B. (Its lowest bit is always 1 on this kind of
        chip and isn't part of the address.) Even <code>r0</code> talks: it is the argument, mode 2.</p>
        <p>To turn an address into a name you need the program's <b>symbol table</b>, sorted by address; <code>arm-none-eabi-nm -n</code>
        prints it. The function you want is the last one that starts at or before the address. Sleepcousonique's fault handler keeps the
        pc across a restart for this reason. Keep the <code>.elf</code> file of every firmware you give away, or the number means nothing.</p>`,
      task: `Write <code>who</code> and <code>blame</code>.`,
      code: WHO_START, check: passed,
      hints: ['In who: walk i up while SYMS[i].name isn\'t NULL. The address is in function i when it is at or past SYMS[i].addr and before SYMS[i + 1].addr.', 'After the loop, or when nothing matched, return "?".', 'In blame: const char *at = who(frame[PC]); if at[0] is \'?\', return who(frame[LR]).'],
      solution: WHO_DONE,
    },
  ],
  outro: `Ask before you overflow, let the machine watch your tests, write down what must be true, and when it breaks, read what it left you. The addresses in a crash came from the linker, and that is the next lesson.`,
};

export const deepLessons2 = [bugs];
