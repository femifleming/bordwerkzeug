// fork: firmware you didn't write. Reading Mutable's code, adding a mode to a fork, the toolchain and the flash
// budget (real arm-none-eabi-gcc), the audio bootloader, ESP32 alt firmware (the Wingie2), patching a closed OS
// the respectful way (AERIA / octabam), licences and credit. Built from the learner's own forks:
// ~/cirrostratus (Monsoon + Stages), ~/wingie-alt, ~/octa/aeria.
import * as L from './logic.js';
import deepLessons, { puzzles as deepPuzzles } from './lessons-deep.js';
import { moth2Bench, repoBench, callbackBench, sizeBench, modemBench, wingieBench, hexBench } from './benches.js';

// ---------------------------------------------------------------- little helpers the checks share
const said = (r, x) => (r.answers || []).some(a => String(a).trim().toLowerCase() === String(x).toLowerCase());
const compiled = r => r.ok ? null : (r.error ? 'It didn\'t compile: ' + r.error : 'It didn\'t compile.');
const fn = (r, name) => (r.fns || []).find(f => f.name === name);
const ran = r => r.ok ? null : (r.error || 'It didn\'t run.');

// ---------------------------------------------------------------- the callback lessons' starters
const THRU = `// The codec calls this every 32 samples, like FillBuffer.
//   c       the controls right now: c.knob goes from 0 to 1
//   input   32 numbers from the input jack (-1 to 1)
//   output  32 numbers you fill for the output jack
//   n       how many (32)
function process(c, input, output, n) {
  for (let i = 0; i < n; i++) {
    output[i] = 0
  }
}
`;
const THRU_OK = THRU.replace('output[i] = 0', 'output[i] = input[i]');
const GAIN_OK = THRU.replace('output[i] = 0', 'output[i] = input[i] * c.knob');
const RING_BAD = `// a ring modulator: the input times a 440 Hz sine
function process(c, input, output, n) {
  let phase = 0
  for (let i = 0; i < n; i++) {
    output[i] = input[i] * Math.sin(phase)
    phase += 2 * Math.PI * 440 / SR
  }
}
`;
const RING_OK = `// a ring modulator: the input times a 440 Hz sine
let phase = 0

function process(c, input, output, n) {
  for (let i = 0; i < n; i++) {
    output[i] = input[i] * Math.sin(phase)
    phase += 2 * Math.PI * 440 / SR
  }
}
`;
const STOCK_MODES = `// the "stock firmware": three modes, numbered from 0 by where they sit in the list
let phase = 0

const modes = [
  { name: 'DRY', process(c, input, output, n) {
      for (let i = 0; i < n; i++) output[i] = input[i]
  } },
  { name: 'RING', process(c, input, output, n) {
      for (let i = 0; i < n; i++) {
        output[i] = input[i] * (1 - c.knob + c.knob * Math.sin(phase))
        phase += 2 * Math.PI * 440 / SR
      }
  } },
  { name: 'FOLD', process(c, input, output, n) {
      const drive = 1 + 6 * c.knob
      for (let i = 0; i < n; i++) output[i] = 0.7 * Math.sin(input[i] * drive)
  } },
]

// the engine: whatever c.mode says, that mode's process runs
function process(c, input, output, n) {
  modes[c.mode].process(c, input, output, n)
}
`;
const CRUSH = `  { name: 'CRUSH', process(c, input, output, n) {
      const steps = 2 + Math.round((1 - c.knob) * 30)
      for (let i = 0; i < n; i++) output[i] = Math.round(input[i] * steps) / steps
  } },
]`;
const WITH_CRUSH = STOCK_MODES.replace('  } },\n]\n', '  } },\n' + CRUSH + '\n');
const FOLD_OLD = `      const drive = 1 + 6 * c.knob
      for (let i = 0; i < n; i++) output[i] = 0.7 * Math.sin(input[i] * drive)`;
const FOLD_NEW = `      const drive = 1 + 6 * c.knob
      for (let i = 0; i < n; i++) output[i] = 0.7 * Math.sin(input[i] * drive + c.extra * 0.8)`;

/** render the stock modes once, for comparing (bit for bit) */
const freshFns = code => L.runJS(code, { print() {}, answer() {}, SR: L.SR, BLOCK: L.BLOCK }, ['process', 'modes']).fns;
const stockFns = () => freshFns(STOCK_MODES);
/** render the learner's code from a fresh start (so one render's phase doesn't leak into the next) */
const renderFresh = (r, scene) => L.render(freshFns(r.code), scene);
const STOCK_SCENE = mode => ({ knob: (b, nb) => b / (nb - 1), mode, extra: 0, seconds: 0.5 });

// ---------------------------------------------------------------- the size lessons' C
const GAIN_C = `// one block of a gain stage, like a mode's Process: 32 samples
#define BLOCK 32

void gain(const float *in, float *out, float g) {
  for (int i = 0; i < BLOCK; i++) {
    out[i] = in[i] * g;
  }
}
`;
const GAIN_GG = GAIN_C.replace('out[i] = in[i] * g;', 'out[i] = in[i] * g * g;');
const GAIN_GG_OK = `// one block of a gain stage, like a mode's Process: 32 samples
#define BLOCK 32

void gain(const float *in, float *out, float g) {
  float gg = g * g;
  for (int i = 0; i < BLOCK; i++) {
    out[i] = in[i] * gg;
  }
}
`;
const SECTIONS_C = `#define BLOCK 32

static float curve[64] = { 0.0f, 0.1f, 0.3f, 0.6f };
static int at;

float shape(float x) {
  int i = (int)(x * 63.0f) & 63;
  at = (at + 1) & 511;
  curve[i] += 0.001f * (x - curve[i]);
  return curve[i];
}
`;
const SECTIONS_OK = `#define BLOCK 32

static float curve[64] = { 0.0f, 0.1f, 0.3f, 0.6f };   // starts with values: .data
static float history[512];                              // starts at zero: .bss
static int at;

float shape(float x) {
  int i = (int)(x * 63.0f) & 63;
  history[at] = x;
  at = (at + 1) & 511;
  curve[i] += 0.001f * (x - curve[i]);
  return curve[i] + history[(at + 256) & 511];
}
`;
const FIRMWARE_FLAGS = `#pragma GCC optimize ("O2", "unroll-loops")    // what stmlib's makefile asks for: -O2 -funroll-loops\n`;
const GAIN_O2 = FIRMWARE_FLAGS + GAIN_C;
const GAIN_32 = FIRMWARE_FLAGS + GAIN_C.replace('  for (int i', '  #pragma GCC unroll 32\n  for (int i');
const THREE = hot => `#pragma GCC optimize ("O2", "${hot ? 'no-unroll-loops' : 'unroll-loops'}")
#define BLOCK 32
#define HOT_LOOP${hot ? ' _Pragma("GCC unroll 8")' : ''}

static float table[256];

// runs once, when the mode starts: cold
void init_table(void) {
  for (int i = 0; i < 256; i++) table[i] = i / 255.0f;
}

// runs once a block: lukewarm
float peak(const float *in) {
  float p = 0;
  for (int i = 0; i < BLOCK; i++) {
    float a = in[i] < 0 ? -in[i] : in[i];
    if (a > p) p = a;
  }
  return p;
}

// runs for every sample: hot
void gain(const float *in, float *out, float g) {
  HOT_LOOP
  for (int i = 0; i < BLOCK; i++) out[i] = in[i] * table[(int)(g * 255.0f) & 255];
}
`;
const DELAY_BIG = `// a one-second echo at 48 kHz, in floats
#define LENGTH 48000

static float line[LENGTH];
static int w;

float delay(float x) {
  float y = line[w];
  line[w] = x;
  if (++w == LENGTH) w = 0;
  return y;
}
`;
const DELAY_OK = `// a short echo, in 16-bit whole numbers
#include <stdint.h>
#define LENGTH 512

static int16_t line[LENGTH];
static int w;

float delay(float x) {
  float y = line[w] / 32768.0f;
  line[w] = (int16_t)(x * 32767.0f);
  if (++w == LENGTH) w = 0;
  return y;
}
`;

// ---------------------------------------------------------------- the modem lesson's JS
const CRC_START = `// CRC-32, one bit at a time (stmlib does the same with a 256-entry table)
//   ^     XOR: flip the bits where the other number has a 1
//   >>>   shift right, bringing in zeros
//   & 1   keep only the lowest bit
function crc32(bytes) {
  let c = 0xFFFFFFFF
  for (const b of bytes) {
    c = c ^ b
    for (let k = 0; k < 8; k++) {
      // your turn: if the lowest bit of c is 1, c = 0xEDB88320 ^ (c >>> 1)
      //            otherwise                     c = c >>> 1
    }
  }
  return (c ^ 0xFFFFFFFF) >>> 0
}

const nine = [...'123456789'].map(ch => ch.charCodeAt(0))
print(crc32(nine).toString(16))    // everyone's CRC-32 of "123456789" is cbf43926
`;
const CRC_FN = `function crc32(bytes) {
  let c = 0xFFFFFFFF
  for (const b of bytes) {
    c = c ^ b
    for (let k = 0; k < 8; k++) {
      if (c & 1) c = 0xEDB88320 ^ (c >>> 1)
      else c = c >>> 1
    }
  }
  return (c ^ 0xFFFFFFFF) >>> 0
}
`;
const CRC_OK = `// CRC-32, one bit at a time (stmlib does the same with a 256-entry table)
//   ^     XOR: flip the bits where the other number has a 1
//   >>>   shift right, bringing in zeros
//   & 1   keep only the lowest bit
` + CRC_FN + `
const nine = [...'123456789'].map(ch => ch.charCodeAt(0))
print(crc32(nine).toString(16))    // everyone's CRC-32 of "123456789" is cbf43926
`;
const BOOT_TAIL = `
// four packets of your firmware, as they come down the cable
const clean = [0, 1, 2, 3].map(k => packet(firmware.slice(k * 256, k * 256 + 256)))
// the same, but a phone notification flipped one bit in the third packet
const noisy = clean.slice()
noisy[2] = damage(clean[2], 100)

bootload(clean, accept)
bootload(noisy, accept)
`;
const BOOT_START = CRC_FN + `
// the bootloader asks: is this packet whole? data is 256 bytes, crc the 4 bytes after it (high byte first)
function accept(data, crc) {
  const sent = crc[0] * 16777216 + crc[1] * 65536 + crc[2] * 256 + crc[3]
  // your turn: true when crc32(data) is the same as sent
  return true
}
` + BOOT_TAIL;
const BOOT_OK = BOOT_START.replace('  // your turn: true when crc32(data) is the same as sent\n  return true\n}', '  return crc32(data) === sent\n}');

// ---------------------------------------------------------------- the Wingie lesson's JS
const W_HEAD = `// a personality, as in wingie-alt's engine/personality.h
//   control(ui)  every 2 ms (here: every block): read the keys and faders
//   audio(...)   every 64 samples: fill outL and outR
// ui.keyDown[side][k] is true just after key k on that side (0 left, 1 right) went down.
// bell() is one ringing resonator: .strike(hz) hits it, .next() gives its next sample.
`;
const W_LEFT = W_HEAD + `const left = bell()

const personality = {
  name: 'my first',
  control(ui) {
    for (let k = 0; k < 12; k++) {
      if (ui.keyDown[0][k]) {
        // your turn: strike the left bell at the stock pitch for this key
      }
    }
  },
  audio(inL, inR, outL, outR, n) {
    for (let i = 0; i < n; i++) {
      const s = left.next()
      outL[i] = s
      outR[i] = s
    }
  },
}
`;
const W_LEFT_OK = W_LEFT.replace('        // your turn: strike the left bell at the stock pitch for this key', '        left.strike(mtof(sideNote(0, k, ui.oct[0])))');
const W_BOTH = W_HEAD + `const bells = [bell(), bell()]

const personality = {
  name: 'two sides',
  control(ui) {
    for (let side = 0; side < 2; side++) {
      for (let k = 0; k < 12; k++) {
        if (ui.keyDown[side][k]) bells[side].strike(mtof(sideNote(side, k, ui.oct[side])))
      }
    }
  },
  audio(inL, inR, outL, outR, n) {
    for (let i = 0; i < n; i++) {
      outL[i] = bells[0].next()
      outR[i] = bells[1].next()
    }
  },
}
`;
const W_VOL = W_BOTH.replace("name: 'two sides',", "name: 'two sides',\n  volume: 0.7,").replace('  control(ui) {\n', '  control(ui) {\n    // your turn: copy the VOLUME fader (ui.fader[2]) into this.volume\n\n');
const W_VOL_OK = W_BOTH.replace("name: 'two sides',", "name: 'two sides',\n  volume: 0.7,")
  .replace('  control(ui) {\n', '  control(ui) {\n    this.volume = ui.fader[2]\n')
  .replace('outL[i] = bells[0].next()', 'outL[i] = bells[0].next() * this.volume').replace('outR[i] = bells[1].next()', 'outR[i] = bells[1].next() * this.volume');
const W_LED = W_VOL_OK.replace("  volume: 0.7,", "  volume: 0.7,\n  flashUntil: [0, 0],")
  .replace('        if (ui.keyDown[side][k]) bells[side].strike(mtof(sideNote(side, k, ui.oct[side])))\n      }\n',
    '        if (ui.keyDown[side][k]) bells[side].strike(mtof(sideNote(side, k, ui.oct[side])))\n      }\n      // your turn: when a key went down, flash this side\'s LED white for 60 ms\n      ui.led[side] = \'white\'\n      ui.ledOn[side] = false\n');
const W_LED_OK = W_VOL_OK.replace("  volume: 0.7,", "  volume: 0.7,\n  flashUntil: [0, 0],")
  .replace('        if (ui.keyDown[side][k]) bells[side].strike(mtof(sideNote(side, k, ui.oct[side])))\n      }\n',
    '        if (ui.keyDown[side][k]) {\n          bells[side].strike(mtof(sideNote(side, k, ui.oct[side])))\n          this.flashUntil[side] = ui.ms + 60\n        }\n      }\n      ui.led[side] = \'white\'\n      ui.ledOn[side] = ui.ms < this.flashUntil[side]\n');
const W_SCRIPT = { seconds: 2, keys: [[0.1, 0, 0, 0.25], [0.6, 0, 7, 0.25], [1.1, 1, 4, 0.25]] };
const W_FADE = { seconds: 2, keys: [[0.1, 0, 0, 0.25], [0.6, 1, 4, 0.25], [1.2, 0, 7, 0.25]], faders: [[1.0, 2, 0]] };
const hzNear = (got, midi) => got && Math.abs(12 * Math.log2(got / L.mtof(midi))) < 0.3;

// ---------------------------------------------------------------- the hex lesson's JS
const HEX_FIX = `function fixChecksum(img) {
  let sum = 0
  for (let i = 0; i < img.length - 4; i++) sum = (sum + img[i]) >>> 0
  const at = img.length - 4
  img[at] = sum >>> 24
  img[at + 1] = (sum >>> 16) & 255
  img[at + 2] = (sum >>> 8) & 255
  img[at + 3] = sum & 255
}
`;
const HEX_FIX_START = `// the last 4 bytes are a checksum: every byte before them added up, kept to 32 bits,
// stored high byte first. Write it again after a patch.
function fixChecksum(img) {
  let sum = 0
  // your turn: add up img[0] .. img[img.length - 5]; ">>> 0" keeps it a 32-bit number
  const at = img.length - 4
  img[at] = sum >>> 24
  img[at + 1] = (sum >>> 16) & 255
  img[at + 2] = (sum >>> 8) & 255
  img[at + 3] = sum & 255
}

let img = load()
const t = 0x300
poke(img, t + 2, [0x03, 0xE7], [0x01, 0x2C])    // max tempo: 300 -> 999
fixChecksum(img)
flash(img)
`;
const HEX_FIX_OK = HEX_FIX_START.replace('  // your turn: add up img[0] .. img[img.length - 5]; ">>> 0" keeps it a 32-bit number\n', '  for (let i = 0; i < img.length - 4; i++) sum = (sum + img[i]) >>> 0\n');
const bytesOf = s => `[...'${s}'].map(ch => ch.charCodeAt(0))`;
const HEX_NAME = name => HEX_FIX + `
let img = load()
const at = find(img, 'REVERB')
poke(img, at, ${bytesOf(name)}, ${bytesOf('REVERB')})
fixChecksum(img)
flash(img)
`;
const CAVE_START = `// a cave: the first run of at least size zero bytes that starts on a multiple of 16
// (gives back its address, or -1 when there isn't one)
function findCave(img, size) {
  for (let start = 0; start + size <= img.length; start += 16) {
    // your turn: are img[start] .. img[start + size - 1] all zero? then return start
  }
  return -1
}

let img = load()
print(findCave(img, 64).toString(16))
`;
const CAVE_FN = `function findCave(img, size) {
  for (let start = 0; start + size <= img.length; start += 16) {
    let empty = true
    for (let k = 0; k < size; k++) {
      if (img[start + k] !== 0) { empty = false; break }
    }
    if (empty) return start
  }
  return -1
}
`;
const CAVE_OK = `// a cave: the first run of at least size zero bytes that starts on a multiple of 16
// (gives back its address, or -1 when there isn't one)
` + CAVE_FN + `
let img = load()
print(findCave(img, 64).toString(16))
`;

function caveProbe(f) {
  if (typeof f !== 'function') return 'Keep a function called findCave(img, size).';
  const m = L.mothImage();
  const tries = [[m, 64], [m, 16], [m, 200], [Uint8Array.from([1, 0, 0, 0, ...Array(60).fill(0)]), 16], [new Uint8Array(48), 32], [Uint8Array.from([...Array(16).fill(5), ...Array(15).fill(0), 9, ...Array(32).fill(0)]), 16]];
  for (const [img, size] of tries) {
    let got; try { got = f(img, size); } catch (e) { return 'findCave broke: ' + L.friendly(e); }
    const want = L.findCaveRef(img, size);
    if (got !== want) return `findCave(${img === m ? 'the Moth' : 'a ' + img.length + '-byte test'}, ${size}) gave ${got}, it should be ${want}${want >= 0 ? ' (0x' + want.toString(16) + ')' : ''}.`;
  }
  return true;
}

// ---------------------------------------------------------------- the track

export default {
  id: 'fork', name: 'fork', tagline: 'firmware you didn\'t write: Mutable, ESP32, patching an OS', glyph: '⑂', color: '#e8d27a', ink: '#0d0d0d', order: 17, hp: 10,
  lang: 'js',
  css: 'tracks/fork/style.css',
  about: `<p>A <b>fork</b> is a copy of someone else's project that you take in your own direction: the road splits, and
    both roads go on. You've already forked a lot. <b>Cirrostratus</b> is Mutable Instruments' Clouds, by way of Tom Burns'
    Monsoon port; <b>Cirrostratus Stages</b> is Mutable's Stages, by way of qiemem and BRIBESTAGES; <b>wingie-alt</b> keeps
    Meng Qi's Wingie2 hardware layer and swaps the sound; <b>AERIA</b> patches the Octatrack's closed OS through octabam.</p>
    <p>This module is how that's done, and done kindly: finding your way round a big codebase, the audio callback, adding a
    mode without breaking anyone's saved settings, the toolchain and a nearly full flash (compiled for real, for a
    Cortex-M4F), the audio bootloader that turns firmware into a sound, ESP32 instrument firmware, patching a binary with a
    checksum, and licences and credit. Nothing here ever flashes a real module.</p>`,
  benches: { repo: repoBench, callback: callbackBench, size: sizeBench, modem: modemBench, wingie: wingieBench, hex: hexBench, moth2: moth2Bench },

  lessons: [
    // ================================================================ 1
    {
      id: 'map', chapter: 'with the source', chapterNote: 'mutable\'s code and your forks of it', title: 'a city you didn\'t build', minutes: 12, bench: 'repo',
      blurb: 'reading a big codebase: where main is, the audio callback, how Mutable\'s code keeps its modes',
      steps: [
        {
          say: `<p>Clouds' code is tens of thousands of lines by someone else. Nobody reads that top to bottom. You read it
            like a city: you ask a question ("where does the sound happen?") and walk straight there.</p>
            <p>The bench holds excerpts of your forks. Three words walk the city, all real tools you'll meet in Terminal:</p>
            <ul><li><code>ls('folder')</code> lists what's in a folder ("list")</li>
            <li><code>cat('file')</code> shows a file with line numbers ("concatenate": it can glue files, it mostly shows one)</li>
            <li><code>grep('text')</code> finds every line containing the text, in every file (from "global regular expression print")</li></ul>`,
          task: 'Run it, then add a line that lists <code>cirrostratus-monsoon/monsoon</code>.',
          code: `ls('')\nls('cirrostratus-monsoon')\n`,
          check: r => ran(r) || ((r.lss || []).some(p => /^cirrostratus-monsoon\/monsoon\/?$/.test(p)) ? true : 'Add ls(\'cirrostratus-monsoon/monsoon\').'),
          solution: `ls('')\nls('cirrostratus-monsoon')\nls('cirrostratus-monsoon/monsoon')\n`,
        },
        {
          say: `<p>Every C and C++ program starts in a function called <code>main</code>. When the chip powers on, a little
            startup code sets up memory and then calls it. So <code>main</code> is the front door.</p>
            <p><code>grep('int main')</code> finds it (<code>int</code> because main officially gives back a whole number).
            <code>answer(...)</code> hands your answer to the check.</p>`,
          task: 'Find the Monsoon\'s main, then <code>answer(\'the/file/path\')</code> with the file it\'s in.',
          code: `grep('int main')\n// answer('...')\n`,
          check: r => ran(r) || (said(r, 'cirrostratus-monsoon/monsoon/monsoon.cc') ? true : 'The answer is the path before the first colon on the Monsoon\'s line, in quotes.'),
          hints: ['grep prints <code>file:line: text</code>. Copy the file part.'],
          solution: `grep('int main')\nanswer('cirrostratus-monsoon/monsoon/monsoon.cc')\n`,
        },
        {
          say: `<p>Look at <code>main</code>'s loop: <code>while (1) { ui.DoEvents(); engine.Prepare(); }</code>. That's the
            panel and slow chores, forever. No sound!</p>
            <p>The sound comes from an <b>interrupt</b>. The codec chip (a WM8731: it turns numbers into voltages and back)
            fills memory by itself through <b>DMA</b> ("direct memory access": copying without the processor's help), and every
            32 samples the chip interrupts whatever <code>main</code> was doing to call one function. That function is the
            <b>audio callback</b>.</p>
            <p><code>codec.Start(kBlockSize, &amp;FillBuffer)</code> is where it's handed over. <code>&amp;</code> in front of a
            function's name means "the function itself, don't call it now": like giving <code>addEventListener</code> a
            function in JavaScript.</p>`,
          task: 'Open <code>cirrostratus-monsoon/monsoon/monsoon.cc</code> with cat, find <code>codec.Start</code>, and answer the callback\'s name.',
          code: `cat('cirrostratus-monsoon/monsoon/monsoon.cc')\n`,
          check: r => ran(r) || (said(r, 'FillBuffer') ? true : 'answer(\'...\') with the name after the &amp; in codec.Start.'),
          solution: `cat('cirrostratus-monsoon/monsoon/monsoon.cc')\nanswer('FillBuffer')\n`,
        },
        {
          say: `<p>FillBuffer calls <code>engine.Process</code>, which calls the current mode. How are 30 modes kept? Open
            <code>monsoon/dsp/mode.h</code>: a <b>class</b> <code>Mode</code> (a recipe for an object) whose functions are
            <code>virtual ... = 0</code>, which means "every mode must write its own". SPRING writes its <code>Process</code>,
            HALL writes its own, and the engine just calls "the current mode's Process".</p>
            <p><code>engine.cc</code> keeps them in a table, <code>kModes</code>: a list of pointers (addresses) to one object
            per mode. <code>engine.h</code> gives each position a name in an <code>enum</code> (a list of names that stand for
            0, 1, 2...).</p>`,
          task: 'Use grep to find <code>MODE_POLISH</code>, and answer how many modes there are (the comments number them from 1).',
          code: `grep('MODE_POLISH')\n`,
          check: r => ran(r) || (said(r, 30) ? true : 'POLISH is the last mode; its comment says its number.'),
          solution: `grep('MODE_POLISH')\nanswer(30)\n`,
        },
        {
          say: `<p>Stages, from the same company, organises its modes another way: an <code>enum MultiMode</code> and, in
            <code>main</code>, a <code>switch</code> (pick one branch by a number, like a row of <code>if</code>s) that hands
            <code>io_buffer.Process</code> a different function for each mode. Your mode is <code>ProcessDobbel</code>.</p>
            <p>Notice the numbers in <code>modes.h</code> aren't in list order: 0, 5, 2, 3, 1, 4, 6. The list got rearranged,
            the numbers never changed, because settings saved in a module remember the number. Your mode took the next free
            one.</p>`,
          task: 'Find <code>MULTI_MODE_DOBBEL</code> and answer its number.',
          code: `grep('MULTI_MODE_DOBBEL')\n`,
          check: r => ran(r) || (said(r, 6) ? true : 'It\'s on the line in modes.h with "= ".'),
          solution: `grep('MULTI_MODE_DOBBEL')\nanswer(6)\n`,
        },
        {
          quiz: { q: 'A new mode needs a 5 ms FFT now and then. Where does that work go?',
            options: ['in the mode\'s Process, inside FillBuffer', 'in the mode\'s Prepare, which main\'s loop calls', 'in SysTick_Handler, with the panel'], answer: 1,
            why: 'Yes. FillBuffer has 32 samples at 48 kHz to finish: 0.67 ms, every time. Slow work goes in Prepare (mode.h: "heavy, non-real-time work (FFTs, rebuilding tables)") and the callback picks up the result.',
            wrong: { 0: 'FillBuffer must finish within 0.67 ms (32 samples at 48 kHz), every time, or you hear it.', 2: 'SysTick polls the panel a thousand times a second: it has to be quick too.' } },
        },
      ],
      outro: `main, the interrupt, the callback, the mode table: that's the map of almost every Mutable module, and of most audio firmware.`,
    },

    // ================================================================ 2
    {
      id: 'callback', title: 'the audio callback', minutes: 14, bench: 'callback',
      blurb: 'process(c, input, output, n): 32 samples at a time, on time, every time',
      steps: [
        {
          say: `<p>Here is a mode's <code>Process</code>, written in JavaScript so you can play with it. The bench calls it the
            way FillBuffer does: 1500 times for one second of sound, 32 samples each time.</p>
            <p><code>input</code> and <code>output</code> are <b>Float32Arrays</b>: lists made only for numbers, like the
            float buffers in the firmware. Right now the output is all zeros: silence.</p>
            <p>Cirrostratus promises "fully dry is bit-transparent": with the effect off, every output number is exactly the
            input number. That's the first thing to get right in any fork.</p>`,
          task: 'Make the output a copy of the input (and listen).',
          code: THRU, scene: L.SCENES.still,
          check: r => ran(r) || (L.same(r.res.out, r.res.input) ? true : 'Every output[i] should be exactly input[i].'),
          hints: ['<code>output[i] = input[i]</code>'],
          solution: THRU_OK,
        },
        {
          say: `<p><code>c</code> holds the controls, read once per block (FillBuffer's <code>cv_scaler.Read(&amp;controls)</code>).
            In this run the KNOB sweeps from 0 to 1 across the second, so a volume control should fade the notes in.</p>`,
          task: 'Make it a volume control: the input times <code>c.knob</code>.',
          code: THRU_OK, scene: L.SCENES.sweep,
          check: r => {
            const e = ran(r); if (e) return e;
            const { out, input, blocks } = r.res;
            for (let b = 0; b < blocks; b++) { const k = b / (blocks - 1); for (let i = b * 32; i < b * 32 + 32 && i < out.length; i++) if (Math.abs(out[i] - input[i] * k) > 1e-6) return `At sample ${i} the knob was ${k.toFixed(2)}: the output should be the input times that.`; }
            return true;
          },
          solution: GAIN_OK,
        },
        {
          say: `<p>Now a ring modulator: the input times a 440 Hz sine. <code>phase</code> is where the sine is: it moves on a
            little every sample (<code>2 * Math.PI * 440 / SR</code>, where <code>SR</code> is 48000, the sample rate).</p>
            <p>Run it and look at the close-up. The sine starts again from zero at every block line: 1500 restarts a second,
            a buzz at 1500 Hz on top of everything. The cause: <code>let phase = 0</code> is <i>inside</i> process, so each call
            makes a new one.</p>
            <p>A callback forgets everything between calls, unless it's kept outside. In C++ that's a member of the mode's
            object; here, a variable above the function.</p>`,
          task: 'Move <code>let phase = 0</code> above the function, so the sine carries on across blocks.',
          code: RING_BAD, scene: L.SCENES.still,
          check: r => {
            const e = ran(r); if (e) return e;
            const { out, input } = r.res, w = 2 * Math.PI * 440 / L.SR;
            for (let i = 0; i < out.length; i++) if (Math.abs(out[i] - input[i] * Math.sin(w * i)) > 2e-3) return i < 64 ? 'The output should be the input times the sine.' : `At sample ${i} (block ${Math.floor(i / 32)}) the sine started over: phase has to live outside process.`;
            return true;
          },
          hints: ['Cut the line <code>let phase = 0</code> and paste it at the very top, before <code>function process</code>.'],
          solution: RING_OK,
        },
        {
          quiz: { q: 'The Monsoon\'s chip runs at 168 MHz (168 million cycles a second). At 48,000 samples a second, in blocks of 32, how many cycles does one FillBuffer get?',
            options: ['3,500', '112,000', '5,376,000'], answer: 1,
            why: '168,000,000 / 48,000 = 3,500 cycles per sample, times 32 = 112,000 a block: the number in the comment above kShedCycles in monsoon.cc. Stages has 72 MHz at 31,250 samples a second: 2,304 cycles a sample.',
            wrong: { 0: 'That\'s per sample. A block is 32 samples.', 2: 'That\'s more than a whole block at a time: 168,000,000 / 48,000 × 32.' } },
        },
        {
          say: `<p>FillBuffer times itself: <code>DWT-&gt;CYCCNT</code> is a counter in the chip that goes up by one every
            cycle. If a block took more than 98% of its 112,000, the engine skips the mode for the next block ("sheds" it)
            so the panel stays alive.</p>
            <p>Your changelog has the lesson in it. 1.5.1: "a block that ran a little long used to skip the mode for the next
            block (a click); now only a real overrun does, and it ramps down and back in." A fork's fixes are often like
            that: the same idea, tuned.</p>
            <p>Things that never go in a callback: waiting for anything, printing, <code>malloc</code> (asking for memory
            while running: the Monsoon has "no malloc anywhere", two big blocks carved up at start), and writing flash,
            which stops the chip while it writes.</p>`,
          quiz: { q: 'Which of these is fine inside process()?', options: ['reading c.knob and multiplying', 'saving the settings to flash', 'printing the level over USB'], answer: 0,
            why: 'Right: plain arithmetic on numbers already in memory. Saving and printing happen in main\'s loop, which the callback can leave a note for.' },
        },
      ],
      outro: `State outside, work inside, finish on time: every callback you'll ever write, from Clouds to the Daisy to a VST.`,
    },

    // ================================================================ 3
    {
      id: 'modes', title: 'a new mode, nothing broken', minutes: 14, bench: 'callback',
      blurb: 'adding a mode and a parameter to a fork without changing what was there',
      steps: [
        {
          say: `<p>Here's a tiny "stock firmware" with three modes in a list, and an engine that runs
            <code>modes[c.mode]</code>. The modes are objects: <code>{ name: 'DRY', process(...) { } }</code> is a name and a
            function kept together, like Mutable's mode classes.</p>
            <p>This run plays mode 2, FOLD (lists count from 0). Move the MODE and KNOB sliders under the scope to hear the
            others.</p>`,
          task: 'Run it.',
          code: STOCK_MODES, scene: STOCK_SCENE(2),
          check: r => ran(r) || (!L.same(r.res.out, r.res.input) ? true : 'Mode 2 should change the sound.'),
          solution: STOCK_MODES,
        },
        {
          say: `<p>The Monsoon stores your save slots with a header, and in it: <code>uint8_t mode;</code> (a number from 0 to
            255). The slot says "mode 2", not "FOLD". So a mode's number is a promise.</p>
            <p>A new mode goes at the <b>end</b>: every old one keeps its number, every saved slot still loads the right
            sound. Stages did exactly that: <code>MULTI_MODE_DOBBEL = 6</code>, after the six that were there.</p>`,
          task: 'Add a fourth mode at the end of the list, with its own name and its own sound (a bit crusher? a clipper?).',
          code: STOCK_MODES, scene: STOCK_SCENE(3),
          check: r => {
            const e = ran(r); if (e) return e;
            const m = r.fns.modes;
            if (!Array.isArray(m) || m.length < 4) return 'The list needs a fourth mode: add { name: ..., process(c, input, output, n) { ... } } before the closing ].';
            const stock = stockFns();
            for (let k = 0; k < 3; k++) {
              if (m[k].name !== stock.modes[k].name) return `Mode ${k} used to be ${stock.modes[k].name}: put the new one at the end.`;
              const a = renderFresh(r, STOCK_SCENE(k)), b = L.render(stockFns(), STOCK_SCENE(k));
              if (a.error) return a.error;
              if (!L.same(a.out, b.out)) return `Mode ${k} (${m[k].name}) doesn't sound exactly as it did: leave the old modes alone.`;
            }
            const mine = renderFresh(r, STOCK_SCENE(3));
            if (mine.error) return mine.error;
            if (!m[3].name) return 'Give the new mode a name.';
            if (L.rms(mine.out) < 0.01) return 'The new mode is silent.';
            return !L.same(mine.out, mine.input) ? true : 'The new mode sounds exactly like DRY: make it do something.';
          },
          hints: ['Copy the FOLD entry, paste it after it (before <code>]</code>), rename it, change its sound.', 'A crusher: <code>output[i] = Math.round(input[i] * 4) / 4</code>'],
          solution: WITH_CRUSH,
        },
        {
          quiz: { q: 'Someone\'s 1.0 slot says mode 2 (FOLD). Version 1.1 puts CRUSH at the start of the list instead of the end. What plays when they load the slot?',
            options: ['FOLD', 'RING', 'CRUSH'], answer: 1,
            why: 'Everything shifted up one: position 2 is now RING. That\'s why Cirrostratus 1.5.0, retiring GRAINS, gave its number to SPRING and kept "every other mode\'s number", so "settings, calibration and slots carry over".' },
        },
        {
          say: `<p>A new <b>parameter</b> has the same promise. Cirrostratus 1.1 gave every mode three extra knobs, and the rule
            was: "BAL at noon and FBK/RVB at zero give the 1.0 sound".</p>
            <p>Give FOLD a new control, <code>c.extra</code> (0 to 1), that pushes the fold off-centre for a rougher sound,
            where <code>c.extra</code> at 0 changes nothing. Adding <code>c.extra * 0.8</code> inside the
            <code>Math.sin( )</code> does that: anything plus 0 is itself, to the last bit.</p>`,
          task: 'Use <code>c.extra</code> in FOLD so that 0 is the old sound and 1 is a new one.',
          code: STOCK_MODES, scene: { knob: 0.6, mode: 2, extra: 1, seconds: 0.5 },
          check: r => {
            const e = ran(r); if (e) return e;
            const old = L.render(stockFns(), { knob: 0.6, mode: 2, extra: 0, seconds: 0.5 });
            const at0 = renderFresh(r, { knob: 0.6, mode: 2, extra: 0, seconds: 0.5 }), at1 = renderFresh(r, { knob: 0.6, mode: 2, extra: 1, seconds: 0.5 });
            if (at0.error || at1.error) return at0.error || at1.error;
            if (!L.same(at0.out, old.out)) return 'With c.extra at 0, FOLD must sound exactly like before.';
            if (L.maxDiff(at1.out, old.out) < 0.01) return 'With c.extra at 1, FOLD should sound different: use c.extra in its loop.';
            for (let k of [0, 1]) if (!L.same(renderFresh(r, STOCK_SCENE(k)).out, L.render(stockFns(), STOCK_SCENE(k)).out)) return `Leave mode ${k} as it was.`;
            return true;
          },
          hints: ['In FOLD: <code>Math.sin(input[i] * drive + c.extra * 0.8)</code>'],
          solution: STOCK_MODES.replace(FOLD_OLD, FOLD_NEW),
        },
        {
          say: `<p>What you just did by hand is a <b>regression test</b>: render the old thing, render the new thing, compare
            every sample. ("Regression": slipping back.) Your forks run thousands of them: Stages 1.3.3 had 713 checks on the
            computer and "every flavour compared with 1.3.2"; the Monsoon checks "every mode and option" on an emulated
            STM32F405 against the same run on the Mac.</p>
            <p>That's the deal with a fork: you can change anything, and you can prove what you didn't change.</p>`,
        },
      ],
      outro: `New things at the end, old numbers kept, zero means "as before", and a test that proves it.`,
    },

    // ================================================================ 4
    {
      id: 'toolchain', title: 'make, gcc and the map', minutes: 16, bench: 'size', lang: 'c',
      blurb: 'from .cc to .bin: the toolchain, real Cortex-M4F code, sections, the linker script',
      steps: [
        {
          say: `<p><code>make -f monsoon/makefile</code> builds the Monsoon firmware. <b>make</b> reads a <b>makefile</b>: recipes
            of the form "to make this file from those files, run this command", and it only reruns the ones whose inputs
            changed. Mutable's <code>stmlib/makefile.inc</code> holds the recipes every module shares:</p>
            <ol><li>each <code>.cc</code> → an <code>.o</code> (object file: machine code with holes) by
            <b>arm-none-eabi-gcc</b>: gcc for ARM chips, with <i>none</i> (no operating system underneath) and the
            <i>eabi</i> (the agreed way ARM functions hand each other numbers)</li>
            <li>all the <code>.o</code>s → one <code>.elf</code> by the <b>linker</b>, which fills the holes and decides
            where every byte lives, following a <b>linker script</b> (<code>monsoon.ld</code>)</li>
            <li><code>.elf</code> → <code>.bin</code> by <b>objcopy</b>: just the bytes for flash, nothing else.</li></ol>
            <p>The flags say which chip: <code>-mcpu=cortex-m4 -mthumb -mfloat-abi=hard -mfpu=fpv4-sp-d16</code>: a Cortex-M4,
            Thumb instructions (the compact kind), and floats done by the chip's floating-point unit.</p>`,
          quiz: { q: 'You change one mode\'s .cc file and run make again. What gets compiled?',
            options: ['every file in the firmware', 'that one .cc into its .o, then the link and the .bin again', 'nothing until you delete the build folder'], answer: 1,
            why: 'make compares file times: only the changed source is recompiled, then everything that depends on it (the .elf, the .bin) is remade.' },
        },
        {
          say: `<p>This bench compiles C with the real <code>arm-none-eabi-gcc</code> on this Mac, for a Cortex-M4F (the chip in
            both the Monsoon and Stages), and shows what came out.</p>
            <p>A few C words: <code>#define BLOCK 32</code> makes BLOCK a name for 32 before compiling.
            <code>const float *in</code> is "where a list of floats starts, and I'll only read it" (the <code>*</code> means
            "the address of"). <code>void</code>: the function gives nothing back.</p>`,
          task: 'Compile it. Look at the bytes, and at the instructions underneath.',
          code: GAIN_C,
          check: r => compiled(r) || (fn(r, 'gain') ? true : 'There should be a function called gain.'),
          solution: GAIN_C,
        },
        {
          say: `<p>Those are the chip's own instructions. <code>vldmia</code> loads a float, <code>vmul.f32</code> multiplies two
            floats, <code>vstmia</code> stores one, <code>cmp</code> compares, <code>bne</code> jumps back if not equal: the loop.
            The <code>s0</code>, <code>s15</code> are registers: the chip's own little number boxes.</p>
            <p>Now try <code>in[i] * g * g</code> (gain squared feels more natural on a knob). Run it and count the
            <code>vmul</code>s inside the loop: two. gcc won't move <code>g * g</code> out of the loop by itself, because for
            floats <code>(x * g) * g</code> and <code>x * (g * g)</code> can differ in the last bit, and it mustn't change
            your results.</p>`,
          task: 'Work out <code>float gg = g * g;</code> once, before the loop, and use it inside: one multiply per sample.',
          code: GAIN_GG,
          check: r => {
            const e = compiled(r); if (e) return e;
            const body = L.loopBody(r.asm, 'gain');
            if (!body.length) return 'gain should still have its loop.';
            const muls = body.filter(x => /^vmul/.test(x.op)).length;
            if (!/g\s*\*\s*g/.test(r.code)) return 'Keep the gain squared: g * g.';
            return muls === 1 ? true : `There are ${muls} vmul in the loop: work out g * g before it.`;
          },
          hints: ['<code>float gg = g * g;</code> on the line before <code>for</code>, then <code>out[i] = in[i] * gg;</code>'],
          solution: GAIN_GG_OK,
        },
        {
          say: `<p>The linker script says where flash and RAM are. From <code>monsoon.ld</code>:</p>
            <pre>RAM (xrw)    : ORIGIN = 0x20000000, LENGTH = 128K
CCMRAM (xrw) : ORIGIN = 0x10000000, LENGTH = 64K
FLASH (rx)   : ORIGIN = 0x08008000, LENGTH = 480K</pre>
            <p><code>0x</code> numbers are hexadecimal (base 16). The STM32F405's flash really starts at 0x08000000, but the
            firmware starts 0x8000 bytes (32 KB) later. CCM ("core-coupled memory") is fast RAM only the processor can reach.
            Stages' script says FLASH 224K from 0x08008000, and RAM 32K.</p>`,
          quiz: { q: 'Why does the Monsoon firmware start at 0x08008000 and not at the start of flash?',
            options: ['the first 32 KB hold the bootloader, which a firmware update must never overwrite', 'flash at 0x08000000 is slower', 'to leave room for the save slots'], answer: 0,
            why: 'Yes: the bootloader lives there, and "flash" in the makefile writes "just the application (keeps the bootloader, settings and save slots)". The save slots are at the other end, in sectors 8 to 11.' },
        },
        {
          say: `<p>The linker sorts everything into <b>sections</b>:</p>
            <ul><li><code>.text</code>: code, and constants that never change. Flash only.</li>
            <li><code>.data</code>: variables that start with a value. The values are kept in flash and copied into RAM at
            power-on, so they cost <i>both</i>.</li>
            <li><code>.bss</code>: variables that start at zero. RAM only (the startup code zeroes it).</li></ul>
            <p><code>static float curve[64] = { 0.0f, 0.1f, 0.3f, 0.6f };</code> starts with values and is changed while
            running: .data.</p>`,
          task: 'Add a <code>static float history[512];</code> that shape() writes the input into (at <code>at</code>) and reads back: watch .bss appear.',
          code: SECTIONS_C,
          check: r => {
            const e = compiled(r); if (e) return e;
            if (r.data < 256) return 'Keep curve: it\'s the .data part.';
            return r.bss >= 2048 ? true : `.bss is ${r.bss} bytes. A history of 512 floats is 2048: write into it and read from it, or gcc throws it away as unused.`;
          },
          hints: ['<code>history[at] = x;</code> before the line that moves <code>at</code> on, and <code>return curve[i] + history[(at + 256) &amp; 511];</code>'],
          solution: SECTIONS_OK,
        },
      ],
      outro: `Source → .o → .elf → .bin, laid out by a linker script into .text, .data and .bss. Now you can read a firmware's map.`,
    },

    // ================================================================ 5
    {
      id: 'budget', title: 'when flash is nearly full', minutes: 16, bench: 'size', lang: 'c',
      blurb: 'loop unrolling, the no-unroll pragma, and fitting into Stages\' 1,184 free bytes of RAM',
      steps: [
        {
          say: `<p>Stages 1.3.3, measured with <code>arm-none-eabi-size</code>: 221,024 bytes of code and 416 of data, in 229,376
            (224 KB). <b>7,936 bytes free.</b> The biggest single thing is the wave bank, <code>kBankData</code>: 68,958 bytes of
            band-limited waves.</p>
            <p>Mutable's makefile compiles with <code>-O2 -funroll-loops</code>. <b>Unrolling</b>: instead of going round a
            32-step loop 32 times (a compare and a jump every time), the compiler writes the body out several times in a row and
            goes round fewer times. Fewer jumps, more bytes.</p>
            <p>This bench builds small on its own (<code>-Os</code>), so the first line asks for the firmware's settings for
            this file: <code>#pragma</code> is an instruction to the compiler.</p>`,
          task: 'Run it with the firmware\'s flags and compare gain\'s size with the last lesson\'s (22 bytes).',
          code: GAIN_O2,
          check: r => compiled(r) || ((fn(r, 'gain') || {}).size >= 80 ? true : 'Keep the #pragma line at the top: gain should grow.'),
          solution: GAIN_O2,
        },
        {
          say: `<p><code>#pragma GCC unroll 32</code> right before a loop asks for it written out completely: 32 loads, 32
            multiplies, 32 stores, no loop at all.</p>`,
          task: 'Add <code>#pragma GCC unroll 32</code> on the line before the <code>for</code>, and look at the asm.',
          code: GAIN_O2,
          check: r => {
            const e = compiled(r); if (e) return e;
            const g = fn(r, 'gain');
            return g && g.size >= 250 ? true : 'Put #pragma GCC unroll 32 on its own line right before the for.';
          },
          solution: GAIN_32,
        },
        {
          say: `<p>Stages 1.3.3 needed the space. Your commit says it: "Flash: unrolling off in dobbel.cc except short hot loops
            (7.9 KB free)". At the top of <code>dobbel.cc</code>:</p>
            <pre>#pragma GCC optimize ("no-unroll-loops")
#define HOT_LOOP _Pragma("GCC unroll 8")</pre>
            <p>No unrolling for the whole file, and <code>HOT_LOOP</code> (the same pragma, written so it fits in a
            <code>#define</code>) marks only the per-sample loops that earn it.</p>
            <p>Here: <code>init_table</code> runs once, <code>peak</code> once a block, <code>gain</code> on every sample.</p>`,
          task: 'Turn unrolling off for the file and make <code>HOT_LOOP</code> unroll 8: only gain stays unrolled.',
          code: THREE(false),
          check: r => {
            const e = compiled(r); if (e) return e;
            const g = fn(r, 'gain'), p = fn(r, 'peak'), t = fn(r, 'init_table');
            if (!g || !p || !t) return 'Keep the three functions.';
            if (g.size < 120) return `gain is ${g.size} bytes: HOT_LOOP should still unroll it (#define HOT_LOOP _Pragma("GCC unroll 8")).`;
            if (p.size > 120 || t.size > 100) return `peak is ${p.size} and init_table ${t.size} bytes: use "no-unroll-loops" in the first line.`;
            return true;
          },
          hints: ['First line: <code>#pragma GCC optimize ("O2", "no-unroll-loops")</code>', '<code>#define HOT_LOOP _Pragma("GCC unroll 8")</code>'],
          solution: THREE(true),
        },
        {
          quiz: { q: 'Is the unrolled version always faster?',
            options: ['yes: fewer jumps is always faster', 'no: measure. Big code has to come out of flash, which is slower than the chip', 'only on the Monsoon'], answer: 1,
            why: 'The same comment in dobbel.cc: "The wave-bank, additive, Gendy, rider, echo and lo-fi loops measured as fast or faster rolled." And the README: "from flash it needs more than one [cycle] per instruction". Your bench (tools/bench/run.sh on QEMU) is how you know.' },
        },
        {
          say: `<p>RAM is the other budget. Stages has 32 KB and uses 31,584 bytes: <b>1,184 free</b>. (Your mode lives in the
            memory the normal Stages engines use; "they rest while it runs".)</p>
            <p>A one-second echo in floats is 48,000 × 4 bytes = 192,000: run it and watch the RAM meter. Floats aren't the
            only way to keep sound: <code>int16_t</code> is a whole number from −32,768 to 32,767 in 2 bytes, the CD's
            format. The Monsoon's buffer quality setting does exactly this, "16- or 8-bit, for up to 6× longer buffers".</p>`,
          task: 'Make the echo fit Stages\' free RAM: an <code>int16_t</code> line of 512 samples (<code>#include &lt;stdint.h&gt;</code> brings int16_t).',
          code: DELAY_BIG,
          check: r => {
            const e = compiled(r); if (e) return e;
            if (!/int16_t/.test(r.code)) return 'Use int16_t for the samples.';
            if (r.bss < 1024) return `.bss is ${r.bss} bytes: keep a 512-sample line.`;
            return r.fits.ram ? true : `.bss is ${r.bss} bytes; Stages has 1,184 free.`;
          },
          hints: ['<code>static int16_t line[LENGTH];</code> with <code>#define LENGTH 512</code>', 'Reading: <code>line[w] / 32768.0f</code>; writing: <code>(int16_t)(x * 32767.0f)</code>'],
          solution: DELAY_OK,
        },
      ],
      outro: `Measure, then spend bytes only where the chip spends its time. That's how six oscillators fit in Stages.`,
    },

    // ================================================================ 6
    {
      id: 'update', title: 'a firmware you can hear', minutes: 16, bench: 'modem',
      blurb: 'the audio bootloader: bytes → packets → CRC → a sound; and ST-Link for when sound won\'t do',
      steps: [
        {
          say: `<p>The Monsoon has no USB socket. So how does <code>cirrostratus.wav</code> become firmware?</p>
            <p>The first 32 KB of flash hold a <b>bootloader</b> (Mutable's, by Émilie Gillet). At power-on it looks at one
            button: <code>switches.pressed_immediate(2)</code>, FREEZE. Not held: it jumps to the firmware at 0x08008000. Held:
            it listens to IN L, and the WAV you play is the firmware, turned into sound. (On Stages: button 6, segment 6's CV
            input.)</p>
            <p><code>firmware</code> here is a pretend firmware's bytes. <code>qpsk(bytes)</code> makes the sound,
            <code>play</code> plays it.</p>`,
          task: 'Run it: the first 64 bytes of a firmware, as sound. Then try 512.',
          code: `hex(firmware, 0, 16)\nplay(qpsk(firmware.slice(0, 64)))\n`,
          check: r => ran(r) || ((r.plays || []).length ? true : 'play(qpsk(...)) should play something.'),
          solution: `hex(firmware, 0, 16)\nplay(qpsk(firmware.slice(0, 512)))\n`,
        },
        {
          say: `<p>(Those first bytes are an ARM habit: the top of RAM, <code>00 00 02 20</code> = 0x20020000 written low byte
            first, then the address to start running.)</p>
            <p>The sound is <b>QPSK</b>, "quadrature phase-shift keying". A 6 kHz tone plays all the time; every cycle of it, its
            <b>phase</b> (where in its swing it starts) jumps to one of four positions. Four positions carry 2 bits: a
            <b>symbol</b>. So each byte is four symbols, highest bits first (Mutable's encoder does exactly this).</p>
            <p><code>b &gt;&gt; 6</code> shifts the bits of b six places to the right; <code>&amp; 3</code> keeps only the last two
            bits (3 is <code>11</code> in binary). 0xB4 is <code>10 11 01 00</code>: symbols 2, 3, 1, 0.</p>`,
          task: 'Finish <code>symbols(b)</code>: the four 2-bit symbols of a byte, highest first.',
          code: `function symbols(b) {\n  return [(b >> 6) & 3]    // your turn: three more\n}\n\nprint(symbols(0xB4))\n`,
          check: r => {
            const e = ran(r); if (e) return e;
            const f = r.fns.symbols; if (typeof f !== 'function') return 'Keep function symbols(b).';
            for (let b = 0; b < 256; b++) { const got = f(b), want = L.symbolsOf(b); if (!Array.isArray(got) || got.join() !== want.join()) return `symbols(0x${L.hex2(b)}) gave ${JSON.stringify(got)}; it should be [${want}].`; }
            return true;
          },
          hints: ['<code>[(b &gt;&gt; 6) &amp; 3, (b &gt;&gt; 4) &amp; 3, (b &gt;&gt; 2) &amp; 3, b &amp; 3]</code>'],
          solution: `function symbols(b) {\n  return [(b >> 6) & 3, (b >> 4) & 3, (b >> 2) & 3, b & 3]\n}\n\nprint(symbols(0xB4))\n`,
        },
        {
          say: `<p>Sound through a headphone cable gets hurt: a notification, a crackle. So the firmware goes in <b>packets</b>
            of 256 bytes, each followed by a <b>CRC-32</b>: a 4-byte fingerprint of the packet. Change one bit anywhere and the
            fingerprint comes out completely different.</p>
            <p>The bootloader computes the fingerprint of what arrived and compares it with the 4 bytes that came after
            (<code>packet_decoder.cc</code>: <code>crc == expected_crc</code>). The polynomial <code>0xEDB88320</code> is the
            one zlib, PNG and Ethernet all use.</p>`,
          task: 'Fill in the inner loop of crc32.',
          code: CRC_START,
          check: r => {
            const e = ran(r); if (e) return e;
            const f = r.fns.crc32; if (typeof f !== 'function') return 'Keep function crc32(bytes).';
            const nine = [...'123456789'].map(c => c.charCodeAt(0));
            if (f(nine) !== 0xCBF43926) return `crc32 of "123456789" came out ${(f(nine) >>> 0).toString(16)}; it should be cbf43926.`;
            const fw = Array.from(L.toyFirmware());
            for (const [a, b] of [[0, 256], [256, 512], [7, 300]]) if (f(fw.slice(a, b)) !== L.crc32(fw.slice(a, b))) return 'It works for "123456789" but not on firmware bytes: check the >>> 0 at the end.';
            return true;
          },
          hints: ['<code>if (c &amp; 1) c = 0xEDB88320 ^ (c &gt;&gt;&gt; 1)</code>', 'and on the next line <code>else c = c &gt;&gt;&gt; 1</code>'],
          solution: CRC_OK,
        },
        {
          say: `<p>Now be the bootloader. <code>accept(data, crc)</code> says yes or no to each packet; <code>bootload</code> feeds
            it four packets twice: once clean, once with one bit flipped in the third.</p>
            <p>When a packet fails, the real one stops, blinks its lights red, and waits for a button press so you can play the
            file again from the start. Nothing bad has been written: that's why your Stages README can say "the updater can't
            be damaged by a failed attempt".</p>`,
          task: 'Make accept say yes only when the CRC matches.',
          code: BOOT_START,
          check: r => {
            const e = ran(r); if (e) return e;
            const b = r.boots || [];
            if (b.length < 2) return 'Keep both bootload lines.';
            if (b[0].bad || b[0].good !== 4) return 'The clean packets should all be accepted.';
            return b[1].bad && b[1].good === 2 ? true : 'The damaged third packet got through: compare crc32(data) with sent.';
          },
          hints: ['<code>return crc32(data) === sent</code>'],
          solution: BOOT_OK,
        },
        {
          say: `<p>When sound won't do (a blank chip, a broken bootloader), there's a cable straight into the chip.
            <b>SWD</b> ("serial wire debug") is two wires on the board; an <b>ST-Link</b> is the USB dongle that speaks it, and
            <b>OpenOCD</b> the program on the Mac. Your makefile's <code>flash</code> target:</p>
            <pre>openocd -f interface/stlink.cfg -f target/stm32f4x.cfg \\
  -c "program cirrostratus.bin 0x08008000 verify reset exit"</pre>
            <p>That writes only the application (bootloader, settings and save slots kept). <code>flash_all</code> writes the
            bootloader and the app from 0x08000000, for a blank chip, and wipes the settings.</p>
            <p>The other road you know from the Teletype is <b>DFU</b> ("device firmware upgrade"), firmware over a USB socket.
            Same idea every time: a small protected piece that can always take a new firmware.</p>`,
          quiz: { q: 'Halfway through the WAV, a phone notification plays over it. What now?',
            options: ['the module is bricked', 'the lights blink red: press the button and play the file again from the start', 'open it up and use an ST-Link'], answer: 1,
            why: 'A CRC fails, the bootloader stops and waits. It never writes over itself, so it\'s always there for another go. (Turn notifications off before you start.)' },
        },
      ],
      outro: `Firmware as sound, checked 256 bytes at a time, written by a bootloader that never touches itself. A lovely piece of design.`,
    },

    // ================================================================ 7
    {
      id: 'wingie', chapter: 'other machines', chapterNote: 'esp32, a closed os, licences', title: 'ESP32: the Wingie\'s other personalities', minutes: 16, bench: 'wingie',
      blurb: 'Arduino-ESP32 and FreeRTOS tasks, I2S, and what an alt firmware actually changes',
      steps: [
        {
          say: `<p>The Wingie2 (Meng Qi) runs on an <b>ESP32</b>: two processor cores at 240 MHz. Its sound comes out of an AC101
            codec over <b>I2S</b> (three wires for samples: a bit clock, a left/right clock, data; on the Wingie, GPIO 27, 26,
            25 out and 35 in). The stock firmware is open source under the GPLv3, with its sound written in Faust.</p>
            <p>Your <code>wingie-alt</code> is built with <b>Arduino-ESP32</b>: <code>setup()</code> runs once,
            <code>loop()</code> runs forever. But look at its <code>setup()</code>: it starts two <b>FreeRTOS tasks</b>.
            FreeRTOS is a tiny operating system inside the ESP32's software (Espressif's own framework, <b>ESP-IDF</b>, is built
            on it, and Arduino-ESP32 on ESP-IDF; wingie-alt calls ESP-IDF's <code>i2s_read</code> and
            <code>i2s_write</code> directly).</p>
            <pre>xTaskCreatePinnedToCore(audioTask, "audio", 6144, nullptr, 24, nullptr, 0);
xTaskCreatePinnedToCore(controlTask, "control", 12288, nullptr, 1, nullptr, 1);</pre>
            <p>Audio on core 0 at priority 24 (high), the panel on core 1 at priority 1.</p>`,
          quiz: { q: 'Why give audio a core of its own?', options: ['so reading the keys over I2C can never make the sound miss a block', 'so it runs at twice the clock speed', 'because I2S only works on core 0'], answer: 0,
            why: 'Yes: the key expanders and codec setup talk over I2C and can wait. The audio task waits only for i2s_read, so it\'s always on time: 64 samples at 44.1 kHz, every 1.45 ms.' },
        },
        {
          say: `<p>wingie-alt's trick: the hardware layer (pins, codec, I2S, keys, LEDs: "taken unchanged from the stock Wingie2
            firmware") calls one <b>personality</b>, and each of the eight firmwares is just a different personality, picked
            when building with <code>-DWA_FW=1..8</code>.</p>
            <p>A personality has <code>control(ui)</code> and <code>audio(inL, inR, outL, outR, n)</code>. Here it's a
            JavaScript object. The stock keys: <code>sideNote(side, key, oct)</code> is <code>48 + key + oct × 12</code>, plus
            12 on the right side: the left starts at C3 (MIDI 48). <code>mtof</code> turns a MIDI note into hertz.</p>`,
          task: 'When a left key goes down, strike the left bell at <code>mtof(sideNote(0, k, ui.oct[0]))</code>. Then click the pretend Wingie\'s keys.',
          code: W_LEFT, script: { seconds: 1.6, keys: [[0.1, 0, 0, 0.25], [0.6, 0, 7, 0.25], [1.1, 0, 4, 0.25]] },
          check: r => {
            const e = ran(r); if (e) return e;
            const p = r.pitches.filter(x => x.side === 0);
            for (const x of p) if (!hzNear(x.hz, L.sideNote(0, x.key, 0))) return `Left key ${x.key} should ring at ${Math.round(L.mtof(L.sideNote(0, x.key, 0)))} Hz; I hear ${Math.round(x.hz) || 'nothing'}.`;
            return true;
          },
          hints: ['<code>left.strike(mtof(sideNote(0, k, ui.oct[0])))</code>'],
          solution: W_LEFT_OK,
        },
        {
          say: `<p>Both sides now, each with its own bell, left out of the left speaker, right out of the right. The
            parameters cross from control to audio as plain numbers (the bells' pitches); the comment in
            <code>personality.h</code> says why that's safe: "plain 32-bit floats/ints (atomic on the ESP32)": a 32-bit number
            is written in one go, so audio never reads half of one.</p>
            <p>Add a VOLUME. control copies <code>ui.fader[2]</code> into <code>this.volume</code> (<code>this</code> is the
            personality object itself) and audio multiplies by it. In this run the fader drops to 0 at one second.</p>`,
          task: 'Copy the fader in control, and use <code>this.volume</code> on both outputs in audio.',
          code: W_VOL, script: W_FADE,
          check: r => {
            const e = ran(r); if (e) return e;
            const { outL, outR } = r.res, sr = L.WSR;
            if (L.rms(outR, Math.round(0.62 * sr), Math.round(0.9 * sr)) < 0.01) return 'The right key at 0.6 s should ring out of the right side.';
            const after = Math.max(L.rms(outL, Math.round(1.25 * sr), Math.round(1.6 * sr)), L.rms(outR, Math.round(1.25 * sr), Math.round(1.6 * sr)));
            return after < 0.001 ? true : 'After the fader goes to 0 (at 1 s), it should be silent.';
          },
          hints: ['In control: <code>this.volume = ui.fader[2]</code>', 'In audio: <code>outL[i] = bells[0].next() * this.volume</code>, and the same for outR.'],
          solution: W_VOL_OK,
        },
        {
          say: `<p>A Wingie hardware fact from your notes: its LEDs are RGB with red always lit, so they can only show red,
            purple, yellow or white, and "off" looks red. wingie-alt's colour code says so: <code>if (!on) return 0;</code>,
            red.</p>`,
          task: 'Flash a side\'s LED white for 60 ms when one of its keys goes down (<code>ui.ms</code> is the time in milliseconds).',
          code: W_LED, script: W_SCRIPT,
          check: r => {
            const e = ran(r); if (e) return e;
            const l = r.leds || [];
            const white = s => l.filter(x => x.led[s] === 'white');
            if (!white(0).length || !white(1).length) return 'Each side\'s LED should go white after its key.';
            if (l[l.length - 1].led.some(c => c !== 'red')) return 'After the flash the LED should go back to "off" (red).';
            const first = white(0)[0].at;
            return Math.abs(first - 0.1) < 0.01 ? true : 'The left LED should light when the first key goes down, at 0.1 s.';
          },
          hints: ['When a key goes down: <code>this.flashUntil[side] = ui.ms + 60</code>', 'Then <code>ui.ledOn[side] = ui.ms &lt; this.flashUntil[side]</code>'],
          solution: W_LED_OK,
        },
        {
          say: `<p>Building and flashing, from <code>tools/build.sh</code> and <code>tools/flash.sh</code>:</p>
            <pre>arduino-cli compile --fqbn esp32:esp32:esp32:... \\
  --build-property "compiler.cpp.extra_flags=-DWA_FW=8 ..." firmware/WingieAlt
esptool --chip esp32 merge_bin -o dist/wingie-alt-8-fish.bin ... \\
  0x1000 bootloader  0x8000 partitions  0xe000 boot_app0  0x10000 the app
esptool --chip esp32 --port /dev/cu.usbserial-... --baud 460800 write_flash ... 0x0 image.bin</pre>
            <p>One merged image, written at address 0. 460800 baud because "921600 is unreliable on the Wingie's CH340" (its
            USB-to-serial chip). The ESP32's very first bootloader is in ROM, which can't be written, so a bad flash can always
            be flashed again.</p>
            <p>Your eight are built and host-tested (382 checks); putting one on your Wingie is the hands-on step left.</p>`,
          quiz: { q: 'What did wingie-alt change, compared with the stock Wingie2 firmware?',
            options: ['the pins and the codec setup', 'the personality: the sound and what the panel does', 'the ESP32\'s ROM bootloader'], answer: 1,
            why: 'That\'s an alt firmware: same hardware layer, new instrument. The pins, codec setup and I2S settings are copied unchanged, and credited.' },
        },
      ],
      outro: `Two tasks, two cores, one personality: that's most ESP32 instruments, and it's how the Wingie got eight new lives.`,
    },

    // ================================================================ 8
    {
      id: 'patch', title: 'patching a closed binary', minutes: 18, bench: 'hex',
      blurb: 'hex, strings, big-endian tables, poke with expect, checksums, caves: on a made-up OS',
      steps: [
        {
          say: `<p>Some firmware has no source you can read: the Octatrack's OS is Elektron's, closed. Then you change the
            <b>binary</b>, the bytes themselves.</p>
            <p>We'll practise on <b>MOTH OS</b>, a 1 KB image for a pretend sampler. It's made up here, nobody's real firmware.
            Each byte is shown as two <b>hex</b> digits, 00 to ff (0 to 255); the address on the left is where the row starts,
            in hex too. <code>load()</code> gives you a fresh copy every time: the original is never touched.</p>`,
          task: 'Look at the first 32 bytes. The first four spell the OS\'s name in ASCII (letters as numbers): a "magic number".',
          code: `let img = load()\nhex(img, 0, 32)\n`,
          check: r => ran(r) || (/4d 4f 54 48/.test(r.output) ? true : 'hex(img, 0, 32) should show the first row.'),
          solution: `let img = load()\nhex(img, 0, 32)\n`,
        },
        {
          say: `<p>Text is the easiest thing to find in a binary. <code>find(img, 'DELAY')</code> gives the address where those
            letters are (or −1). <code>.toString(16)</code> writes a number in hex.</p>
            <p>Each name ends with a <code>00</code> byte, a <b>NUL</b>: that's how C knows where a string stops.</p>`,
          task: 'Find where <code>REVERB</code> is, look at the bytes around it, and <code>answer</code> its address.',
          code: `let img = load()\nconst at = find(img, 'DELAY')\nprint(at.toString(16))\nhex(img, at, 32)\n`,
          check: r => ran(r) || (said(r, L.findText(L.mothImage(), 'REVERB')) ? true : 'answer(find(img, \'REVERB\'))'),
          solution: `let img = load()\nconst at = find(img, 'REVERB')\nprint(at.toString(16))\nhex(img, at, 32)\nanswer(at)\n`,
        },
        {
          say: `<p>Numbers bigger than 255 take several bytes. The Octatrack's ColdFire chip is <b>big-endian</b>: the high byte
            comes first. 300 is 0x012C, stored <code>01 2c</code>; reading it back is <code>0x01 × 256 + 0x2c</code>. (ARM chips
            are the other way, little-endian, as you saw in the firmware's first bytes.)</p>
            <p>The Moth's header says its tempo table is at 0x300: three 2-byte numbers, the lowest tempo, the highest, the
            starting tempo.</p>`,
          task: 'Read the highest tempo (the second number, at 0x302) and answer it.',
          code: `let img = load()\nconst t = 0x300\nhex(img, t, 16)\n`,
          check: r => ran(r) || (said(r, 300) ? true : 'img[t + 2] * 256 + img[t + 3]'),
          solution: `let img = load()\nconst t = 0x300\nhex(img, t, 16)\nanswer(img[t + 2] * 256 + img[t + 3])\n`,
        },
        {
          say: `<p>octabam never writes a byte without saying first what it expects to find there. From its MODULES.md: "expect is
            the stock bytes at site, asserted before anything is written. A Poke is a plain asserted rewrite." If the bytes
            aren't what you expect (another OS version, someone else's patch), it stops and writes nothing.</p>
            <p><code>poke(img, address, newBytes, expect)</code> does the same here. 999 is 0x03E7.</p>`,
          task: 'Run it: raise the top tempo to 999 and flash the pretend Moth. Read what it says.',
          code: `let img = load()\nconst t = 0x300\npoke(img, t + 2, [0x03, 0xE7], [0x01, 0x2C])    // 300 -> 999\nflash(img)\n`,
          check: r => ran(r) || ((r.boots || []).some(b => b.code === -4) ? true : 'flash(img) after the poke: the Moth should refuse it.'),
          solution: `let img = load()\nconst t = 0x300\npoke(img, t + 2, [0x03, 0xE7], [0x01, 0x2C])    // 300 -> 999\nflash(img)\n`,
        },
        {
          say: `<p>ERROR -4: CHECKSUM, the same code the Octatrack's updater uses. The last 4 bytes are every byte before them
            added up (kept to 32 bits), big-endian. You changed two bytes, so the sum is wrong, so the OS thinks the file is
            damaged. That's what a checksum is for: catching damage, not stopping you. (octabam's notes on the real OS: "No
            cryptographic signature in any layer".)</p>
            <p><code>&gt;&gt;&gt; 0</code> keeps a number as a 32-bit whole number; <code>sum &gt;&gt;&gt; 24</code> is its top
            byte.</p>`,
          task: 'Finish fixChecksum, so the patched Moth boots with a top tempo of 999.',
          code: HEX_FIX_START,
          check: r => {
            const e = ran(r); if (e) return e;
            const b = (r.boots || []).slice(-1)[0];
            if (!b) return 'flash(img) at the end.';
            if (!b.ok) return 'The Moth still says: ' + b.screen.split('\n')[0];
            if (b.tempo.max !== 999) return 'The top tempo should be 999.';
            const d = L.diffBytes(r.original, r.flashed.slice(-1)[0]);
            if (d.some(i => ![0x302, 0x303, 0x3fc, 0x3fd, 0x3fe, 0x3ff].includes(i))) return 'Only the tempo and the checksum should change.';
            return (r.pokes || []).length ? true : 'Use poke with expect for the patch.';
          },
          hints: ['<code>for (let i = 0; i &lt; img.length - 4; i++) sum = (sum + img[i]) &gt;&gt;&gt; 0</code>'],
          solution: HEX_FIX_OK,
        },
        {
          say: `<p>Renaming is where binaries bite. The names are packed one after another, each ended by a NUL. Run this:
            <code>SHIMMER</code> has 7 letters, <code>REVERB</code> 6, so the seventh letter lands on REVERB's NUL, and the
            Moth reads "SHIMMERLOOPER" as one name. Writing past the end of something is the classic binary-patching
            accident.</p>
            <p>(<code>[...'REVERB'].map(ch =&gt; ch.charCodeAt(0))</code> turns text into its bytes.)</p>`,
          task: 'Rename REVERB to a name of exactly six letters (CHORUS? BLOOMS? SMEARS?) so the Moth shows six effects.',
          code: HEX_NAME('SHIMMER'),
          check: r => {
            const e = ran(r); if (e) return e;
            const b = (r.boots || []).slice(-1)[0];
            if (!b || !b.ok) return b ? 'The Moth says: ' + b.screen.split('\n')[0] : 'flash(img) at the end.';
            const n = b.names, want = L.MOTH.names;
            if (n.length !== 6) return `The Moth sees ${n.length} effects: ${n.join(', ')}. Keep the name the same length.`;
            if (n[4] === 'REVERB') return 'REVERB is still there: give it a new six-letter name.';
            if (!/^[A-Z0-9 ]{6}$/.test(n[4])) return 'Use six capital letters.';
            return n.every((x, i) => i === 4 || x === want[i]) ? true : 'Only REVERB should change.';
          },
          hints: ['Change \'SHIMMER\' to \'CHORUS\' in the poke line.'],
          solution: HEX_NAME('CHORUS'),
        },
        {
          say: `<p>Bigger changes need new code, and new code needs room. octabam plants it in a <b>cave</b>: "a few hundred
            bytes planted in one of the OS image's free zero runs, hooked by a jsr". Then a <b>detour</b>: one stock
            instruction is replaced by a <code>jsr</code> (jump to subroutine) into the cave, and "the cave replays what it
            displaced before its own work", so the OS carries on as if nothing happened.</p>
            <p>The Moth has zero runs too (the dim <code>00</code>s).</p>`,
          task: 'Finish <code>findCave(img, size)</code>: the first address, a multiple of 16, where <code>size</code> zero bytes in a row begin.',
          code: CAVE_START,
          check: r => ran(r) || caveProbe(r.fns.findCave),
          hints: ['Inside: <code>let empty = true</code>, then a loop over k from 0 to size that sets it false (and breaks) on a non-zero byte; after it, <code>if (empty) return start</code>.'],
          solution: CAVE_OK,
        },
      ],
      outro: `Look, find, expect, poke, re-checksum, keep the original. Every respectful binary patch is those six moves.`,
    },

    // ================================================================ 9
    {
      id: 'respect', title: 'AERIA, licences and credit', minutes: 14, bench: 'repo',
      blurb: 'how octabam patches the Octatrack, testing on the real thing, MIT and GPL, and who to thank',
      steps: [
        {
          say: `<p>You've walked both roads with the Octatrack. First a whole OS of your own (<code>~/octa/aeria-os</code>:
            ColdFire C and DSP56300 assembly), which ran on the unit in November. Then AERIA as mods on Elektron's OS 1.40C
            through <b>octabam</b>, Sam Banks' community remixer (itself a fork of Maxolydian's octamax).</p>
            <p>octabam's whole method fits in its docs: each change is a <b>module</b> that declares what memory, hooks and ids it
            claims; the build refuses two modules that claim the same bytes; every write asserts what it expects first.</p>`,
          task: 'grep the octabam docs for <code>expect</code>, and answer the name of the thing that is "a plain asserted rewrite".',
          code: `grep('expect', 'octa')\ngrep('asserted rewrite', 'octa')\n`,
          check: r => ran(r) || (said(r, 'Poke') ? true : 'It\'s the word before "is a plain asserted rewrite".'),
          solution: `grep('expect', 'octa')\ngrep('asserted rewrite', 'octa')\nanswer('Poke')\n`,
        },
        {
          say: `<p>octabam runs every change in an emulator ("the port": the ColdFire, both DSP cores, the card, the panel).
            AERIA03 passed every gate there. On your unit, its screens stayed stock.</p>
            <p>The cause: variables in <code>.bss</code> start at zero only if something zeroes them. The emulator booted with
            zeroed RAM; the real Octatrack left that memory as the boot left it. AERIA03B moved those variables to
            <code>.data</code> (a starting value written in the image), added a gate that checks for it, and gave the emulator a
            "poison RAM" option that fills memory with junk, so the emulator can't be that kind again.</p>`,
          quiz: { q: 'What\'s the lesson of AERIA03?', options: ['emulators are useless', 'test on the hardware, and when it finds something, teach the emulator to find it too', 'never use .data'], answer: 1,
            why: 'Both halves: the unit is the truth, and every surprise it shows becomes a gate, so it can\'t come back.' },
        },
        {
          say: `<p>Being respectful to a closed OS:</p>
            <ul><li><b>Keep the original.</b> The stock .syx stays on hand; before flashing AERIA you backed up battery RAM and the
            NOR flash. octabam: "You can always go back to the stock OS".</li>
            <li><b>Never share Elektron's bytes.</b> "A built .bin or .syx contains Elektron's OS, so never share one: share
            the repository and let everyone build their own."</li>
            <li><b>Don't break what you didn't change.</b> The same promise as your Mutable forks.</li></ul>`,
          quiz: { q: 'A friend with an Octatrack asks for your AERIA12 .bin. What do you send?',
            options: ['the .bin, it\'s your work', 'the remix (your octabam branch), so they build it from their own copy of OS 1.40C', 'a .syx instead, that\'s allowed'], answer: 1,
            why: 'The image is mostly Elektron\'s OS with your modules inside. The modules are yours to share; the OS bytes aren\'t.' },
        },
        {
          say: `<p>Open source comes with a <b>licence</b>: the terms you got it on.</p>
            <ul><li><b>MIT</b> (Mutable's code, Cirrostratus, octabam): do almost anything, sell it even, as long as the copyright
            notice and the licence text stay in every copy.</li>
            <li><b>GPL v3</b> (the stock Wingie2 firmware): if you give anyone the program, you must also give them its source,
            under the same GPL. A fork of GPL code is GPL ("copyleft").</li></ul>`,
          task: 'Read the two licences with cat and answer the licence wingie-alt has to use.',
          code: `cat('wingie-alt/LICENSE', 1, 3)\ncat('cirrostratus-stages/LICENSE', 1, 6)\n`,
          check: r => ran(r) || ((r.answers || []).some(a => /gpl/i.test(String(a))) ? true : 'answer(\'GPL v3\'): the first lines say which.'),
          solution: `cat('wingie-alt/LICENSE', 1, 3)\ncat('cirrostratus-stages/LICENSE', 1, 6)\nanswer('GPL v3')\n`,
        },
        {
          say: `<p>Credit goes all the way up the fork. Cirrostratus Stages' LICENSE names four layers: Émilie Gillet (Mutable
            Instruments), joeSeggiola and qiemem, Bribery (BRIBESTAGES), and you. Each one kept the last one's notice and added a
            line.</p>`,
          task: 'Print a credits block for Cirrostratus Stages, one line per layer, everyone named.',
          code: `const credits = [\n  'Mutable Instruments / Emilie Gillet: Stages, stmlib, the audio bootloader (MIT)',\n]\nfor (const line of credits) print(line)\n`,
          check: r => {
            const e = ran(r); if (e) return e;
            const t = r.output || '';
            for (const who of ['Gillet', 'qiemem', 'Bribery']) if (!t.includes(who)) return `Missing someone: ${who}.`;
            return true;
          },
          solution: `const credits = [\n  'Mutable Instruments / Emilie Gillet: Stages, stmlib, the audio bootloader (MIT)',\n  'qiemem (and joeSeggiola): the bipolar multi-mode firmware (MIT)',\n  'Bribery: BRIBESTAGES, linking, Follow and Sync LFO segments (MIT)',\n  'femifleming: the Cirrostratus Stages mode (MIT)',\n]\nfor (const line of credits) print(line)\n`,
        },
        {
          quiz: { q: 'You change wingie-alt and give a friend the .bin for their Wingie. What do you owe them?',
            options: ['nothing', 'the source of what you gave them, under the GPL v3', 'a share of any money'], answer: 1,
            why: 'That\'s the GPL\'s one big ask, and the reason you could start from Meng Qi\'s code at all: it was shared the same way.' },
        },
      ],
      outro: `Fork, change, prove what you kept, credit who came before, share on the same terms. That's the whole craft.`,
    },
    ...deepLessons,
  ],

  playground: { bench: 'callback', lang: 'js', file: 'my-modes.js',
    about: `<p>Your own little firmware: a mode table and an engine. Add modes at the end, play with KNOB and MODE under the
      scope (each move plays again), and keep the old modes' numbers. <code>process(c, input, output, n)</code> runs every 32
      samples; <code>c.knob</code>, <code>c.mode</code> and <code>c.extra</code> are the controls.</p>`,
    starter: WITH_CRUSH },

  puzzles: [
    { id: 'fork-bypass', title: 'a crusher that can vanish', bench: 'callback', lang: 'js', scene: { knob: 1, mode: 0, seconds: 0.5 },
      say: '<p>A crusher where KNOB at 0 is bit-transparent (exactly the input, every sample) and KNOB at 1 is very crushed. A fork\'s new effect should be able to disappear.</p>',
      task: 'Write process so knob 0 is the input exactly and knob 1 is crushed.',
      code: `function process(c, input, output, n) {\n  const steps = 2 + (1 - c.knob) * 100\n  for (let i = 0; i < n; i++) output[i] = Math.round(input[i] * steps) / steps\n}\n`,
      check: r => {
        const e = ran(r); if (e) return e;
        const a = renderFresh(r, { knob: 0, mode: 0, seconds: 0.5 }), b = renderFresh(r, { knob: 1, mode: 0, seconds: 0.5 });
        if (!L.same(a.out, a.input)) return 'At knob 0 the output must be exactly the input.';
        return L.maxDiff(b.out, b.input) > 0.05 ? true : 'At knob 1 it should be clearly crushed.';
      },
      hints: ['<code>if (c.knob === 0) { output[i] = input[i] } else { ... }</code>'],
      solution: `function process(c, input, output, n) {\n  const steps = 2 + (1 - c.knob) * 100\n  for (let i = 0; i < n; i++) {\n    if (c.knob === 0) output[i] = input[i]\n    else output[i] = Math.round(input[i] * steps) / steps\n  }\n}\n` },
    { id: 'fork-fit', title: 'fit in 320 bytes', bench: 'size', lang: 'c', budget: 'tiny',
      say: '<p>A pretend module has 320 bytes of flash left. These three functions, all unrolled, don\'t fit. Keep <code>gain</code> unrolled (it runs every sample) and make the whole file fit.</p>',
      task: 'Make it fit, with gain still unrolled.',
      code: THREE(false),
      check: r => {
        const e = compiled(r); if (e) return e;
        const g = fn(r, 'gain');
        if (!g || g.size < 120) return 'gain should stay unrolled (HOT_LOOP).';
        return r.fits.flash ? true : `${r.flash} bytes: 320 is the limit.`;
      },
      hints: ['The dobbel.cc trick: no-unroll-loops for the file, HOT_LOOP for gain.'],
      solution: THREE(true) },
    { id: 'fork-table', title: 'CRC with a table', bench: 'modem', lang: 'js',
      say: '<p>stmlib\'s crc32 doesn\'t go bit by bit: it uses a table of 256 numbers, worked out once, so each byte is one lookup. The table entry for n is what the bit-by-bit loop makes from n in 8 steps.</p>',
      task: 'Build the table, then make crc32 use it: <code>c = table[(c ^ b) &amp; 255] ^ (c &gt;&gt;&gt; 8)</code>.',
      code: `const table = []\nfor (let n = 0; n < 256; n++) {\n  let c = n\n  // your turn: 8 steps, as in the bit-by-bit crc32\n  table.push(c >>> 0)\n}\n\nfunction crc32(bytes) {\n  let c = 0xFFFFFFFF\n  for (const b of bytes) {\n    // your turn: one lookup per byte\n  }\n  return (c ^ 0xFFFFFFFF) >>> 0\n}\n\nprint(crc32([...'123456789'].map(ch => ch.charCodeAt(0))).toString(16))\n`,
      check: r => {
        const e = ran(r); if (e) return e;
        const f = r.fns.crc32; if (typeof f !== 'function') return 'Keep function crc32.';
        const fw = Array.from(L.toyFirmware());
        for (const s of [[...'123456789'].map(c => c.charCodeAt(0)), fw.slice(0, 256), fw.slice(100, 777), []]) if (f(s) !== L.crc32(s)) return `crc32 of a ${s.length}-byte list is ${(f(s) >>> 0).toString(16)}, should be ${L.crc32(s).toString(16)}.`;
        return /table\[/.test(r.code) ? true : 'Use the table inside crc32.';
      },
      hints: ['Table: <code>for (let k = 0; k &lt; 8; k++) c = c &amp; 1 ? 0xEDB88320 ^ (c &gt;&gt;&gt; 1) : c &gt;&gt;&gt; 1</code>', 'crc32: <code>c = table[(c ^ b) &amp; 255] ^ (c &gt;&gt;&gt; 8)</code>'],
      solution: `const table = []\nfor (let n = 0; n < 256; n++) {\n  let c = n\n  for (let k = 0; k < 8; k++) c = c & 1 ? 0xEDB88320 ^ (c >>> 1) : c >>> 1\n  table.push(c >>> 0)\n}\n\nfunction crc32(bytes) {\n  let c = 0xFFFFFFFF\n  for (const b of bytes) {\n    c = table[(c ^ b) & 255] ^ (c >>> 8)\n  }\n  return (c ^ 0xFFFFFFFF) >>> 0\n}\n\nprint(crc32([...'123456789'].map(ch => ch.charCodeAt(0))).toString(16))\n` },
    { id: 'fork-version', title: 'MOTH OS 1.03', bench: 'hex', lang: 'js',
      say: '<p>The Moth\'s version is two bytes at 0x04: <code>01 02</code> means 1.02. Make it say 1.03, with poke and expect, fix the checksum, and flash it.</p>',
      task: 'Flash a Moth that boots as 1.03 (nothing else changed).',
      code: HEX_FIX + `\nlet img = load()\nhex(img, 0, 16)\n`,
      check: r => {
        const e = ran(r); if (e) return e;
        const b = (r.boots || []).slice(-1)[0];
        if (!b) return 'flash(img) at the end.';
        if (!b.ok) return 'The Moth says: ' + b.screen.split('\n')[0];
        if (b.version !== '1.03') return `It boots as ${b.version}.`;
        const d = L.diffBytes(r.original, r.flashed.slice(-1)[0]);
        if (d.some(i => i !== 5 && i < 0x3fc)) return 'Only the version byte and the checksum should change.';
        return (r.pokes || []).length ? true : 'Use poke with expect.';
      },
      hints: ['<code>poke(img, 0x05, [0x03], [0x02])</code>'],
      solution: HEX_FIX + `\nlet img = load()\npoke(img, 0x05, [0x03], [0x02])\nfixChecksum(img)\nflash(img)\n` },
    { id: 'fork-detour', title: 'a detour into a cave', bench: 'hex', lang: 'js',
      say: `<p>Plant a detour. At 0x40 the Moth's code returns: <code>4e 75</code> is <code>rts</code> on 68k chips, the family the
        Octatrack's ColdFire belongs to. Send it into the cave at 0x1d0 instead:</p>
        <ul><li>in the cave, your new work (here <code>4e 71</code>, <code>nop</code>: "do nothing"), then the <code>4e 75</code>
        you displaced, replayed</li>
        <li>at 0x40, a branch to the cave: <code>60 00 01 8e</code> (<code>bra</code> with a 16-bit distance, 0x018e, counted
        from 0x42: 0x42 + 0x18e = 0x1d0). It covers 4 bytes, so its expect is the 4 bytes there now.</li></ul>`,
      task: 'Cave at 0x1d0 = 4e 71 4e 75; 0x40 = 60 00 01 8e; checksum; flash.',
      code: HEX_FIX + `\nlet img = load()\nhex(img, 0x40, 16)\nhex(img, 0x1d0, 16)\n`,
      check: r => {
        const e = ran(r); if (e) return e;
        const b = (r.boots || []).slice(-1)[0];
        if (!b) return 'flash(img) at the end.';
        if (!b.ok) return 'The Moth says: ' + b.screen.split('\n')[0];
        const img = r.flashed.slice(-1)[0];
        const at = (a, n) => Array.from(img.slice(a, a + n)).map(L.hex2).join(' ');
        if (at(0x1d0, 4) !== '4e 71 4e 75') return `The cave at 0x1d0 holds ${at(0x1d0, 4)}; it should be 4e 71 4e 75.`;
        if (at(0x40, 4) !== '60 00 01 8e') return `0x40 holds ${at(0x40, 4)}; it should be 60 00 01 8e.`;
        return (r.pokes || []).length >= 2 ? true : 'Use poke with expect for both writes.';
      },
      hints: ['The cave expects zeros: <code>poke(img, 0x1d0, [0x4e, 0x71, 0x4e, 0x75], [0, 0, 0, 0])</code>', 'For 0x40, expect whatever <code>hex(img, 0x40, 4)</code> shows: <code>Array.from(img.slice(0x40, 0x44))</code> reads it.'],
      solution: HEX_FIX + `\nlet img = load()\npoke(img, 0x1d0, [0x4e, 0x71, 0x4e, 0x75], [0, 0, 0, 0])\npoke(img, 0x40, [0x60, 0x00, 0x01, 0x8e], Array.from(img.slice(0x40, 0x44)))\nfixChecksum(img)\nflash(img)\n` },
    { id: 'fork-fifth', title: 'a Wingie in fifths', bench: 'wingie', lang: 'js', script: W_SCRIPT,
      say: '<p>An alt personality idea: the right side plays a fifth (7 semitones) above the left instead of an octave (12). Same keys, new instrument.</p>',
      task: 'Make right key k ring at MIDI 48 + 7 + k (with the octave switch at 0).',
      code: W_BOTH,
      check: r => {
        const e = ran(r); if (e) return e;
        for (const x of r.pitches) { const want = 48 + x.key + (x.side ? 7 : 0); if (!hzNear(x.hz, want)) return `${x.side ? 'Right' : 'Left'} key ${x.key} should be ${Math.round(L.mtof(want))} Hz; I hear ${Math.round(x.hz) || 'nothing'}.`; }
        return true;
      },
      hints: ['<code>sideNote(side, k, oct)</code> adds 12 on the right: subtract 5 there, or write your own: <code>48 + k + ui.oct[side] * 12 + (side ? 7 : 0)</code>.'],
      solution: W_BOTH.replace('mtof(sideNote(side, k, ui.oct[side]))', 'mtof(48 + k + ui.oct[side] * 12 + (side ? 7 : 0))') },
    ...deepPuzzles,
  ],

  tests: [
    { name: 'CRC-32 and the QPSK sound round-trip', run: async () => {
      if (L.crc32('123456789') !== 0xCBF43926) return 'crc32 is wrong';
      const p = L.packetBytes(L.toyFirmware().slice(0, 256));
      const back = L.deqpsk(L.qpsk(p.wire));
      return back.length === p.wire.length && back.every((b, i) => b === p.wire[i]) ? true : 'qpsk did not decode';
    } },
    { name: 'MOTH OS boots, and refuses a bad checksum', run: async () => {
      const m = L.mothImage();
      if (!L.bootMoth(m).ok) return L.bootMoth(m).screen;
      m[0x302] = 3; m[0x303] = 0xe7;
      return L.bootMoth(m).code === -4 ? true : 'a patched image without a new checksum booted';
    } },
    { name: 'the callback sim passes audio through, block by block', run: async () => {
      const r = L.runJS(THRU_OK, {}, ['process']);
      const out = L.render(r.fns, L.SCENES.still);
      return out.blocks === 1500 && L.same(out.out, out.input) ? true : 'pass-through changed the sound';
    } },
    { name: 'the stock modes render the same twice (bit for bit)', run: async () => {
      const a = L.render(stockFns(), STOCK_SCENE(1)), b = L.render(stockFns(), STOCK_SCENE(1));
      return L.same(a.out, b.out) ? true : 'renders differ';
    } },
    { name: 'mcu.size compiles for the Cortex-M4F', run: async ww => {
      const r = await ww.api('mcu.size', { code: GAIN_C, target: 'm4', lang: 'c' });
      if (!r || !r.ok) return 'mcu.size: ' + ((r && (r.errors || r.error)) || 'no answer');
      const s = L.parseSections(r.size);
      return s.fns.some(f => f.name === 'gain' && f.size > 0) ? true : 'no gain in ' + r.size;
    } },
  ],

  links: [
    ['Mutable Instruments\' eurorack code (Clouds, Stages, stmlib, the bootloaders)', 'https://github.com/pichenettes/eurorack'],
    ['Monsoon (Jak Plugg)', 'https://github.com/jakplugg/Monsoon'],
    ['BRIBESTAGES', 'https://github.com/thisisbribery/bribestages'],
    ['octabam', 'https://github.com/sambanks/octabam'],
    ['Arduino-ESP32 documentation', 'https://docs.espressif.com/projects/arduino-esp32/en/latest/'],
    ['ESP-IDF: I2S', 'https://docs.espressif.com/projects/esp-idf/en/latest/esp32/api-reference/peripherals/i2s.html'],
    ['OpenOCD', 'https://openocd.org/'],
    ['choose a licence: MIT, GPL and the rest', 'https://choosealicense.com/licenses/'],
  ],
};
