// chip, the deep chapter, part four: a debugger's view, what speed costs, and the capstone.
import { poke, lost } from './probe.js';
import { distinct } from './wren.js';
import { TABLE, parts, ok } from './lessons-tools.js';

const same = (a, b) => a.length === b.length && Array.from(a).every((v, i) => v === b[i]);
const said = p => (p.length ? p.slice(0, 12).join(' ') : 'nothing');
const stopped = r => (r.error ? 'wren stopped: ' + r.error : null);

// ------------------------------------------------------------------ 7. the debugger's view

const CLIP = tail => `; clip: A = A, but never more than 200
; (the agreement: B comes back as it was)
  LOAD B, 7
  LOAD A, [loud]
  CALL clip
  OUT PRINT, A
  LOAD A, [soft]
  CALL clip
  OUT PRINT, A
  OUT PRINT, B       ; still 7?
  BRK

clip:
  PUSH B
  LOAD B, 200
  CMP A, B
  JC fine            ; smaller than 200: leave it
  LOAD A, B
${tail}
loud:
  DATA 250
soft:
  DATA 100
`;
const PIPE_START = `// a listing, one object per instruction, in the order they run
const loop = [
  { op: 'load', to: 'r1', uses: ['r2'] },
  { op: 'add', to: 'r0', uses: ['r0', 'r1'] },
  { op: 'sub', to: 'r3', uses: ['r3'] },
  { op: 'branch', uses: [], taken: true },
];

// how many cycles does it take?
function cycles(list) {
  let n = 0;
  for (let i = 0; i < list.length; i++) {
    n += 1;
  }
  return n;
}

print(cycles(loop));
`;
const PIPE = PIPE_START.replace(`    n += 1;
`, `    const now = list[i], before = list[i - 1];
    n += 1;
    if (now.taken) n += 2;
    if (before && before.op === 'load' && now.uses.includes(before.to)) n += 1;
`);
const I = (op, to, uses, taken) => Object.assign({ op, to, uses }, taken === undefined ? {} : { taken });
const L = I('load', 'r1', ['r2']), A = I('add', 'r0', ['r0', 'r1']), S = I('sub', 'r3', ['r3']), B = t => I('branch', '', [], t);
const PIPE_TESTS = [
  [[[S, S, S]], 3, 'three subs, nothing in the way'],
  [[[S, B(true), S]], 5, 'a branch that is taken'],
  [[[S, B(false), S]], 3, 'a branch that is not taken'],
  [[[L, A, S]], 4, 'a load, and the add needs it at once'],
  [[[L, S, A]], 3, 'the same three, with the sub in between'],
  [[[L, A, S, B(true), L, A, S, B(true)]], 14, 'twice round the loop'],
];
const CACHE_START = `// how many of these reads have to go to the slow memory?
// addresses: byte addresses, in the order they are read
// slots: how many lines the cache can hold
function misses(addresses, slots) {
  const cache = new Array(slots).fill(-1);  // -1: empty
  let count = 0;
  for (const a of addresses) {
    const line = a >> 5;     // which 32 bytes? (divide by 32)

  }
  return count;
}
`;
const CACHE = CACHE_START.replace(`(divide by 32)

`, `(divide by 32)
    const slot = line % slots;
    if (cache[slot] !== line) {
      count += 1;
      cache[slot] = line;
    }
`);
const every = (n, by, from = 0) => Array.from({ length: n }, (_, i) => from + i * by);
const CACHE_TESTS = [
  [[every(64, 2), 8], 4, 'reading 64 samples (2 bytes each) in a row'],
  [[[...every(64, 2), ...every(64, 2)], 8], 4, 'the same 64 samples, twice'],
  [[every(64, 32), 8], 64, 'reading 64 samples that lie 32 bytes apart'],
  [[every(16, 2).flatMap(a => [a, a + 256]), 8], 32, 'two buffers 256 bytes apart, in turn, 8 slots'],
  [[every(16, 2).flatMap(a => [a, a + 288]), 8], 2, 'two buffers 288 bytes apart, in turn, 8 slots'],
];

const debug = {
  id: 'debug', title: 'the debugger\'s view, and what speed costs', minutes: 35, bench: 'wren',
  blurb: 'reading a crash in assembly, then pipelines and caches in small models',
  steps: [
    {
      say: `<p>Some day a program will stop, and your debugger will show assembly in place of your C. Then you want to be able to read it. The commands
        are few. <b>lldb</b> and <b>gdb</b> share most of them:</p>
        <ul><li><code>b scale</code>: stop at the function scale. <code>run</code> starts.</li>
        <li><code>disassemble</code>: show the instructions. An arrow marks the next one.</li>
        <li><code>si</code>: do one instruction. <code>ni</code>: the same, but a call counts as one.</li>
        <li><code>register read</code> (in gdb <code>info registers</code>): the registers.</li></ul>
        <p>This listing comes from lldb, on a Mac with an ARM chip. The C was <code>y = sample * gain; return y / 256;</code>.
        That is 64-bit ARM: the same family as Thumb, with registers called x0 (64 bits) or w0 (its lower 32).</p>
        <pre>scale:
    &lt;+0>:  mul    w8, w1, w0
    &lt;+4>:  add    w9, w8, #0xff
    &lt;+8>:  cmp    w8, #0x0
    &lt;+12>: csel   w8, w9, w8, lt
->  &lt;+16>: asr    w0, w8, #8
    &lt;+20>: ret</pre>
        <p><code>csel</code> chooses: w9 if the comparison said "less than", otherwise w8.</p>`,
      quiz: {
        q: 'The function was called with sample = 100 and gain = 128. You are at the arrow and type si once. What is in w0?',
        options: ['100: w0 still holds the first parameter', '50', '12800'], answer: 1,
        why: 'Yes: 100 × 128 = 12800, which isn\'t below 0, so w8 stays 12800, and shifted 8 places that is 50. The odd pair in the middle is there for negative numbers: C rounds a division towards 0 and a shift rounds down, so the compiler adds 255 first.',
        wrong: { 0: 'It was 100 until now. But this line writes w0, and si carries out the line at the arrow.', 2: 'That is w8, before the shift. asr #8 divides it by 256.' },
      },
    },
    {
      say: `<p>Now a crash. The debugger says <b>EXC_BAD_ACCESS, address 0xa</b>, inside <code>play</code>:</p>
        <pre>struct voice { int level; int note; int16_t *table; };

int play(struct voice *v, int phase) {
  return v->table[phase] * v->level;
}</pre>
        <pre>    &lt;+0>:  ldr    x8, [x0, #0x8]
->  &lt;+4>:  ldrsh  w8, [x8, w1, sxtw #1]
    &lt;+8>:  ldr    w9, [x0]
    &lt;+12>: mul    w0, w9, w8
    &lt;+16>: ret

x0 = 0x00000001053f96b0
x1 = 0x0000000000000005
x8 = 0x0000000000000000</pre>
        <p>Read the arrow line as: load 16 bits from address x8 + w1 × 2. And the line before it: load x8 from 8 bytes past
        x0. The struct begins with two ints, 4 bytes each.</p>`,
      quiz: {
        q: 'What went wrong?',
        options: ['v is NULL: the voice was never made', 'phase is outside the table', 'v is fine, but v->table is NULL: the table was never set'], answer: 2,
        why: 'Yes. x0 is a sensible address, and the first load worked. What it loaded, the pointer at offset 8, was 0. Then 0 + 5 × 2 = 10 = 0xa, and nobody may read there. A crash at a very small address is nearly always a NULL pointer plus an offset.',
        wrong: { 0: 'x0 holds v, and it isn\'t 0. Besides, the line at +0 would have crashed first, at address 0x8.', 1: 'phase is 5, in x1. Look at what it is added to.' },
      },
    },
    {
      say: `<p>Sometimes the crash is far from the mistake. <code>clip</code> works for the loud sample. For the soft one wren ends up in a place where no
        code of yours is.</p>
        <p>Use step like a debugger's <code>si</code>. Watch sp: when RET runs, the byte on top of the stack must be the one CALL put
        there.</p>`,
      task: `Repair <code>clip</code> so the program prints 200 100 7.`,
      code: CLIP(`  POP B
fine:
  RET
`),
      check: r => {
        if (r.error || r.prints.length !== 3) return `${r.error ? 'wren stopped: ' + r.error : `It printed ${said(r.prints)}.`} Follow the soft sample through clip: how many PUSHes, how many POPs?`;
        for (const [l, s] of [[250, 100], [10, 220], [200, 199], [0, 255]]) {
          const t = poke(r, { loud: l, soft: s }), want = [Math.min(l, 200), Math.min(s, 200), 7];
          if (t.lost) return lost(t.lost);
          if (!same(t.prints, want)) return `With ${l} and ${s} it should print ${want.join(' ')}, and it printed ${said(t.prints)}.`;
        }
        return true;
      },
      hints: ['When A is small, JC jumps to <code>fine</code>. Which line does it jump over?', 'Both ways out must go past the POP: put <code>fine:</code> above it.'],
      solution: CLIP(`fine:
  POP B
  RET
`),
    },
    {
      say: `<p>On wren you could count cycles with a pencil. Bigger chips work on several instructions at once, like a row of people doing
        the dishes: one is fetched while the one before is decoded and the one before that is carried out. That is a
        <b>pipeline</b>. A Cortex-M4 has three such stages.</p>
        <p>It is quick as long as nothing gets in the way. Two things do. A <b>taken branch</b>: what had been fetched is thrown away. (Arm's
        manual for the M4 gives 1 to 3 extra cycles.) And a <b>stall</b>: an instruction needs a value that the load just before it is still
        fetching.</p>`,
      task: `Finish the model of a made-up chip: 1 cycle for each instruction, <b>2 more</b> for a taken branch, and <b>1 more</b> if an
        instruction uses the register that the <b>load right before it</b> is loading.`,
      bench: 'tools', lang: 'js', show: 'calls', call: 'cycles', calls: PIPE_TESTS,
      code: PIPE_START, check: ok,
      hints: ['<code>list[i].taken</code> is true for a taken branch, and otherwise false or missing.', 'The one before is <code>list[i - 1]</code>, which doesn\'t exist when i is 0. Check that its op is <code>\'load\'</code> and that <code>list[i].uses.includes(...)</code> its <code>to</code>.'],
      solution: PIPE,
    },
    {
      say: `<p>Look at the fifth example: the same three instructions in another order, one cycle fewer. Compilers shuffle lines for this, and it's
        one reason why their listings look jumbled.</p>
        <p>The other thing in the way is memory. On a fast chip main memory is slow, so there is a small quick copy in between, the
        <b>cache</b>. It never fetches one byte. It fetches a whole <b>line</b>, 32 bytes on a Cortex-M7, and hopes you want the neighbours
        too. If the line is there, that is a <b>hit</b>; if not, a <b>miss</b>, and you wait.</p>
        <p>In the simplest cache each line has only one place it can go: slot = line number % number of slots. Whatever was there is pushed
        out.</p>`,
      task: `Count the misses. For each address: find its slot, and if that slot doesn't hold this line, count one and put it there.`,
      bench: 'tools', lang: 'js', show: 'calls', call: 'misses', calls: CACHE_TESTS,
      code: CACHE_START, check: ok,
      hints: ['<code>const slot = line % slots;</code>', 'Compare <code>cache[slot]</code> with <code>line</code>. If they differ: count, and <code>cache[slot] = line</code>.'],
      solution: CACHE,
    },
    {
      say: `<p>Read the results again. 64 samples in a row: 4 misses. 64 samples spread out: 64. And two buffers exactly 256 bytes apart keep
        throwing each other out, although the cache is nearly empty. Same number of reads, very different time.</p>
        <p>A small Cortex-M4 has no such cache for its RAM, and there it hardly matters. On a Cortex-M7 with a big, slow external
        memory it matters a great deal.</p>`,
      quiz: {
        q: 'A delay on a Cortex-M7 keeps ten seconds of sound in slow external memory, and reads 8 taps far apart. The program works out one output sample at a time: 8 taps, then the next sample. It is too slow. What do you try first?',
        options: ['work in blocks: read 32 samples in a row from tap one, then 32 from tap two, and add them up', 'rewrite the inner loop in assembly', 'put the eight taps exactly 4096 samples apart, so the addresses are round numbers'], answer: 0,
        why: 'Yes. Each line that is fetched is then used to the end while it is there. Nothing about the sound changes, only the order of the work. Measure before and after.',
        wrong: { 1: 'The processor isn\'t slow here, it is waiting. Hand-written assembly waits just as long.', 2: 'Round distances are the bad case: the taps then want the same slots, like the two buffers 256 bytes apart.' },
      },
    },
  ],
  outro: 'A crash can be read, and "slow" has reasons that can be counted. These were models: a real chip\'s manual has the exact numbers, and a timer has the last word.',
};

// ------------------------------------------------------------------ 8. the capstone

const HANDLER = `tick:
  PUSH A
  PUSH B
  LOAD A, [phase]    ; phase = phase + step, 16 bits
  LOAD B, [step]
  ADD A, B
  STORE A, [phase]
  LOAD A, [phase+1]
  LOAD B, [step+1]
  ADC A, B
  STORE A, [phase+1]
  SHL A              ; the top bit goes to the carry
  LOAD A, [vol]      ; high half: as loud as vol
  JC send
  LOAD A, 0          ; low half: 0
send:
  OUT RAW, A
  POP B
  POP A
  RETI
`;
const VARS = `
phase:
  DATA 0, 0
step:
  DATA $0a, $07      ; 220 Hz
vol:
  DATA 200
`;
const VOICE = handler => `; a voice that plays on its own
  OUT VEC, tick
  OUT TIMER, 125
  EI
main:                ; main counts on the lights
  INC A
  OUT LEDS, A
  WAIT
  JMP main

${handler}${VARS}`;
const TUNE = main => `; a tune in 256 bytes
  OUT VEC, tick
  OUT TIMER, 125
  EI
start:
${main}
${HANDLER}${VARS}
tune:                ; steps, low byte first, 0 ends it
  DATA $0a, $07      ; A  220 Hz
  DATA $5e, $08      ; C  262
  DATA $8b, $0a      ; E  330
  DATA $8d, $0c      ; G  392
  DATA $14, $0e      ; A  440
  DATA 0, 0
`;
const TUNE_START = TUNE(`  LOAD C, tune       ; C points at the note
note:
  LOAD A, [C]
  INC C
  LOAD B, [C]
  INC C
  ; is it the end (both 0)? then go to start
  ; store the pitch without tearing it
  ; vol = 255, then let it die away, slowly enough to hear

  JMP note
`);
const TUNE_DONE = TUNE(`  LOAD C, tune       ; C points at the note
note:
  LOAD A, [C]
  INC C
  LOAD B, [C]
  INC C
  LOAD D, A          ; both bytes 0: from the top
  OR D, B
  JZ start
  DI                 ; two bytes, one piece
  STORE A, [step]
  STORE B, [step+1]
  EI
  LOAD A, 255
fade:
  STORE A, [vol]
  LOAD D, 60         ; hold each level for 60 ticks
hold:
  WAIT
  DEC D
  JNZ hold
  LOAD B, A          ; take off an eighth
  SHR B
  SHR B
  SHR B
  SUB A, B
  CMP A, 8
  JNC fade
  JMP note
`);

/** the pulse wave taken apart: one entry a cycle of the wave, [its length in samples, its height] */
export function waves(v) {
  const up = [];
  for (let i = 1; i < v.length; i++) if (v[i] && !v[i - 1]) up.push(i);
  return up.slice(1).map((e, i) => [e - up[i], Math.max(...v.slice(up[i], e))]);
}
/** pitches that last: frequencies (Hz) in the order they come */
export function pitches(v) {
  const w = waves(v), out = [];
  for (let i = 0; i + 8 <= w.length; i += 4) {
    const f = 8000 * 8 / w.slice(i, i + 8).reduce((a, [n]) => a + n, 0), g = w.slice(i, i + 8).map(x => x[0]);
    if (Math.max(...g) - Math.min(...g) > 1) continue;                 // a change of note in the middle
    if (!out.length || Math.abs(Math.log2(f / out[out.length - 1])) > 0.04) out.push(f);
  }
  return out;
}

const SONG0 = `
const SONG = \`
  LOAD D, 14        ; the step is the pitch
  LOAD C, 6         ; the length: 6 x 256 samples
  CALL play
  LOAD D, 17
  LOAD C, 6
  CALL play
  LOAD D, 21
  LOAD C, 12
  CALL play
  BRK
play:
  LOAD B, 0
more:
  ADD A, D
  OUT DAC, A
  DEC B
  JNZ more
  DEC C
  JNZ play
  RET
\`;
`;
const SONG1 = `
const SONG = \`
  LOAD D, 14
  LOAD C, 4
  CALL play
  LOAD D, 17
  LOAD C, 4
  CALL play
  LOAD D, 21
  LOAD C, 4
  CALL play
  LOAD D, 25
  LOAD C, 8
  CALL play
  LOAD D, 21
  LOAD C, 4
  CALL play
  LOAD D, 14
  LOAD C, 12
  CALL play
  BRK
play:
  LOAD B, 0
more:
  ADD A, D
  OUT DAC, A
  DEC B
  JNZ more
  DEC C
  JNZ play
  RET
\`;
`;
const ENC_REG = String.raw`
// 'LOAD A, 5' -> [1, 0, 5]; 'ADD A, D' -> [8, 0x03]
function encode(line) {
  const [name, ...args] = words(line);
  if (name === 'ADD' && args[1] in REG) {
    return [0x08, REG[args[0]] * 16 + REG[args[1]]];
  }
  return [OPS[name], ...args.map(value)];
}
`;
const ASM_LEN = String.raw`
// a whole program -> its bytes, in two passes
function assemble(text) {
  labels = {};
  const lines = text.split('\n').map(words).filter(w => w.length);
  let at = 0;
  for (const w of lines) {
    if (w[0].endsWith(':')) labels[w[0].slice(0, -1)] = at;
    else at += encode(w.join(' ')).length;
  }
  const bytes = [];
  for (const w of lines) {
    if (!w[0].endsWith(':')) bytes.push(...encode(w.join(' ')));
  }
  return bytes;
}
`;
const ASM_WORDS = ASM_LEN.replace("encode(w.join(' ')).length", 'w.length');
const RUN_SND = parts.RUN.replace('prints: [], halted', 'prints: [], samples: [], halted').replace('n < 100000', 'n < 400000');
const MACHINE = (rest, tail) => parts.STEP(parts.REST + rest, tail) + RUN_SND;
const OWN = (song, enc, asm, rest, tail) => song.trimStart() + '\n' + TABLE() + parts.VALUE2 + enc + asm + '\n' + MACHINE(rest, tail);
const FULL = song => OWN(song, ENC_REG, ASM_LEN, '    case 0x08: { const a = x >> 4, b = x & 15;           // ADD r, s\n      r[a] = flags(m, r[a] + r[b]); m.pc += 2; break; }\n', '      if (x === 0) m.samples.push(r[y]);\n');
/** the notes of a saw song: [step, samples] for each stretch with the same step */
export function sawNotes(s) {
  const out = [];
  for (let i = 1; i < s.length; i++) {
    const d = (s[i] - s[i - 1]) & 255, last = out[out.length - 1];
    if (last && last[0] === d) last[1]++; else out.push([d, 1]);
  }
  return out.filter(n => n[1] >= 100);
}

const whole = {
  id: 'whole', title: 'an instrument in 256 bytes', minutes: 45, bench: 'wren',
  blurb: 'a voice, a tune and an envelope on wren, then your own song on your own machine',
  steps: [
    {
      say: `<p>The last one, and you build it from parts you have made: a voice that runs from the timer, a volume that dies away, a tune in a
        table. wren has 256 bytes for all of it, and the stack lives in there too.</p>
        <p>Before you write, plan. The handler's cost comes back 8000 times a second, so that is where time matters. Bytes you count once.</p>`,
      quiz: {
        q: 'The volume has to fall about 25 times in each note. Where do you work it out?',
        options: ['in the handler, on every tick: then it is always exact', 'in main: it counts ticks with WAIT and stores a new volume now and then; the handler only reads it', 'nowhere: a table with 2000 volumes for every note'], answer: 1,
        why: 'Yes. What must be on time goes in the handler, everything else in main. This split is in nearly every synth: audio rate here, control rate there. And vol is a single byte, so it can\'t be torn.',
        wrong: { 0: 'It would work, but the handler would do 8000 times a second what is needed perhaps 130 times.', 2: '2000 bytes, and there are 256 in all.' },
      },
    },
    {
      say: `<p>First the voice. Variables are in memory: <code>phase</code> and <code>step</code> have two bytes each, <code>vol</code> has one.
        The wave is a <b>square</b> as loud as <code>vol</code>: while the top bit of the phase is 1, send <code>vol</code>, otherwise
        send 0. Then the volume needs no multiplying.</p>
        <p>Main is counting on the lights. It uses A, and it doesn't know about you.</p>`,
      task: `Write the handler. It should give a 220 Hz square, 200 high, and main should count on undisturbed.`,
      code: VOICE(`tick:
  ; save what you use
  ; phase = phase + step (16 bits)
  ; send vol if the top bit of phase is 1, else 0
  RETI
`),
      check: r => {
        if (stopped(r)) return stopped(r);
        const v = r.raw && r.raw.v;
        if (!v || v.length < 4000) return 'Nothing much reaches RAW yet. Each tick should write one byte there.';
        const tidy = r.ledLog.findIndex((x, i) => x !== ((i + 1) & 255));
        if (tidy >= 0) return `Main lost count at ${tidy + 1}. Which registers does the handler use, and are they all put back?`;
        if (r.irq.missed) return `${r.irq.missed} ticks were missed: the handler takes ${r.irq.isrMax} cycles.`;
        for (const [st, vol, hz] of [[0x070a, 200, 220], [0x0e14, 90, 440]]) {
          const t = poke(r, { step: [st & 255, st >> 8], vol }, { seconds: 1 });
          if (t.lost) return lost(t.lost);
          if (t.error || !t.raw) return 'With another step or volume it stopped working: ' + (t.error || 'no sound');
          const bad = Array.from(t.raw.v).find(x => x !== 0 && x !== vol);
          if (bad !== undefined) return `With vol = ${vol} it sent ${bad}. Only 0 and vol should come out.`;
          const w = waves(Array.from(t.raw.v)), f = w.length ? 8000 * w.length / w.reduce((a, [n]) => a + n, 0) : 0;
          if (Math.abs(f - hz) > hz * 0.01) return `With step $${st.toString(16).padStart(4, '0')} it plays ${f.toFixed(1)} Hz, and it should be ${hz}. Is the carry added to the high byte?`;
        }
        return true;
      },
      hints: ['PUSH A and PUSH B, then the 16-bit add you wrote for the two voices: LOAD both low bytes, ADD, STORE, then the high ones with ADC.', '<code>SHL A</code> moves the top bit of the high byte into the carry. LOAD doesn\'t change the carry, so you can load vol and then <code>JC send</code>.'],
      solution: VOICE(HANDLER),
    },
    {
      say: `<p>Now main plays the tune. The table holds a 16-bit step for each note, low byte first, and two zeros at the end.</p>
        <p>For every note: store the step (you know what can go wrong there), set the volume to 255, and let it fall. Your fade from earlier will do: take off an
        eighth, again and again. Between two steps of the fade, WAIT a number of ticks. There are 8000 in a second.</p>`,
      task: `Finish the tune: at least 4 different pitches, each one starting loud and dying away, and no missed ticks. The notes are yours to
        change.`,
      code: TUNE_START, seconds: 4,
      check: r => {
        if (stopped(r)) return stopped(r);
        const v = r.raw && Array.from(r.raw.v);
        if (!v || v.length < 8000) return 'Hardly anything reaches RAW. Does the timer still run?';
        if (r.irq.missed) return `${r.irq.missed} ticks were missed. Is the door shut (DI) for too long?`;
        const p = pitches(v), n = new Set(p.map(f => Math.round(12 * Math.log2(f / 55)))).size;
        if (n < 4) return `I hear ${n} different pitch${n === 1 ? '' : 'es'} that last${n === 1 ? 's' : ''}${p.length ? ' (' + p.slice(0, 6).map(f => Math.round(f) + ' Hz').join(', ') + ')' : ''}, in ${r.raw.t ? 'four seconds' : 'the recording'}. ${p.length > 1 ? 'Is each note held long enough, and does the next one come within a second?' : 'Does main store the step, and wait long enough for you to hear it?'}`;
        const h = waves(v).map(w => w[1]);
        let falls = 0, rises = 0;
        for (let i = 1; i < h.length; i++) { if (h[i] < h[i - 1]) falls++; if (h[i] > h[i - 1] + 40) rises++; }
        if (rises < 3) return 'The notes don\'t start loud again. Set vol back to 255 at the start of each one.';
        return falls >= rises * 4 ? true : 'The volume should come down in small steps during each note.';
      },
      hints: ['The end: copy A to D, <code>OR D, B</code>, <code>JZ start</code>.', 'The step: <code>DI</code>, two STOREs, <code>EI</code>.',
        'The fade: A = 255. Store it in vol. Then D = 60 and a loop with WAIT and DEC D. Then an eighth of A into B with three SHRs, <code>SUB A, B</code>, and back until A is below 8.'],
      solution: TUNE_DONE,
    },
    {
      say: `<p>And now without wren. Here are your assembler and your machine from before, with a song at the top. The song wants two things
        your tools can't do yet.</p>
        <p><code>OUT DAC, A</code> must keep the byte: <code>m.samples.push(...)</code>. DAC is port 0.</p>
        <p>And there's <code>ADD A, D</code>, with <b>two registers</b>. That is another instruction with the same name:
        byte <code>0x08</code>, and then one byte with both registers in it, the first in the upper four bits. ADD A, D is
        <code>08 03</code>. So: 3 words, but only 2 bytes. Mind the first pass.</p>`,
      task: `Teach your tools both, until the song comes out as on wren, sample for sample.`,
      bench: 'tools', lang: 'js', show: 'play',
      code: OWN(SONG0, parts.ENC, ASM_WORDS, '', ''), check: ok,
      hints: ['In <code>encode</code>: if the name is ADD and <code>args[1] in REG</code>, give back <code>[0x08, REG[args[0]] * 16 + REG[args[1]]]</code>.', 'In pass one, count <code>encode(w.join(\' \')).length</code> instead of <code>w.length</code>. A label that isn\'t known yet gives a wrong value there, but the right size.',
        'In <code>step</code>: <code>case 0x08</code>, with <code>x >> 4</code> and <code>x & 15</code> for the two registers, and pc goes on by 2. In OUT: <code>if (x === 0) m.samples.push(r[y]);</code>'],
      solution: FULL(SONG0),
    },
    {
      say: `<p>It's your machine now, so write your own song for it. The pitch in Hz is D × 8000 ÷ 256, so D = 14 is about an A.
        Every 1 in C is 256 samples, 0.032 seconds.</p>
        <p>You may change <code>play</code> too, or add an instruction, as long as wren knows it as well. That way I can compare.</p>`,
      task: `Write a song with at least 6 notes and 4 different pitches, that ends within 4 seconds.`,
      bench: 'tools', lang: 'js', show: 'play',
      code: FULL(SONG0),
      check: r => {
        const v = ok(r);
        if (v !== true) return v;
        const n = sawNotes(r.rows[0].samples), k = new Set(n.map(x => x[0])).size;
        return n.length >= 6 && k >= 4 ? true : `I count ${n.length} notes and ${k} different pitches. (A note that is the same as the one before counts as one long one.)`;
      },
      hints: ['Three lines make a note: D, C, CALL play. Copy them and change the numbers.', '14, 17, 21, 25 climbs in even steps you could call thirds. 28 is an octave above 14.'],
      solution: FULL(SONG1),
    },
    {
      say: `<p>That's the whole way from a letter in your editor to a sound: text, bytes, a machine, samples. You wrote each of them. Real tools are
        bigger, and there's nothing in them of a different kind.</p>`,
      quiz: {
        q: 'You are writing the firmware for a small synth in C. When do you reach for assembly?',
        options: ['for the whole audio part, because the compiler can\'t be trusted with timing', 'never: compilers are always better now', 'when I have measured that one small loop is too slow, have read the listing, and the C can\'t be written so the compiler gets it right'], answer: 2,
        why: 'Yes. Reading it is something you will do often, writing it seldom. The rest stays in C, where you can still change it in a year.',
        wrong: { 0: 'You have seen the listings: most of the time the compiler wrote what you would have written, and it doesn\'t forget a POP.', 1: 'Nearly always good, not always. Start-up code, switching between tasks and an instruction C has no word for are still written by hand.' },
      },
    },
  ],
  outro: 'You have been all the way down, and the ground is a table of bytes. Everything above it (C, Forth, a synth) is somebody\'s agreement about how to use them.',
};

export const endLessons = [debug, whole];
