# Writing a Wirewood module (track)

Wirewood is an app (web pages in a small native shell) that teaches one person, from nothing, to program sound,
hardware, services and learning machines. Read `web/tracks/signal/track.js` and `bench.js` first: they are the reference pattern.
Then `web/core/app.js` (the lesson runner), `web/core/ww.js` (services) and `web/core/editor.js`.

## Who the learner is

- Knows **HTML and CSS fluently, no programming language**. Wants entry-level teaching that still
  gets real: their own firmware, instruments, VSTs, a tiny OS, esoteric languages.
- JavaScript is the bridge from HTML (`signal`), then Python (`python`), TypeScript, Go, C and the small languages, in
  the order of the route (`web/core/path.js`). A lesson may use only what the stops before it taught.
- Loves esolangs (Orca, Uxntal, Teletype, Shbobo/Fish, Forth), modular synths (Buchla, Serge, Nord
  Modular, Eurorack, Peter Blasser / Ciat-Lonbarde), Hundred Rabbits / xxiivv, Mark Fell, Oval.
  Write with warmth and a little play; it should feel like a toy you go back to, not homework.
- Plain, concrete language. Short paragraphs. Explain every new symbol the first time it appears.
  Relate things to HTML/CSS when it helps ("like `<!-- -->`"). No jargon without a one-line meaning.
  The UI language is lowercase-friendly and calm; no exclamation-mark spam, no emoji except sparingly.

## The user's own projects (reference them: it makes lessons theirs)

- **Sleepcousonique** (`~/sleepcousonique`): their dream-journal patch language for the Teenage
  Engineering **SP-1** (an nRF52840 stem player). C99 engine `engine/scq_core.c` + places in
  `engine/scq_places.c` (each "place" is a `static void run_x(node *n, const float *const in[])`
  filling `n->out[k][i]` for 32-sample blocks), Zephyr firmware in `firmware/` (based on Wakes),
  JUCE editor. Dreams are text: `the voice is sine 3` / `voice -> out` / `fader1 -> voice.pitch`.
  The firmware renders 96-frame blocks at 48 kHz on a 64 MHz Cortex-M4F (1333 cycles a sample).
  A guide `docs/guide/guide.md` + `docs/guide/tinydream/` (a 260-line patch language in C).
  SP-1 serial protocol: `SCQ HELLO`, `SCQ TRY <bytes>` + text (play a dream without saving).
- **SP-1 hardware** (Adafruit guide, Wakes, feldd): nRF52840; codecs CS42L42 (headphones, I2C 0x48)
  and TAS2505 (speaker amp, I2C 0x18) on I2C SCL P1.11 / SDA P1.07; I2S DOUT P1.09, LRCLK P0.11,
  BCLK P0.12; faders on analog pins P0.05, P0.30, P0.04, P0.31; buttons on two **resistor ladders**
  read by the ADC (P0.02: T1..T4, PLAY; P0.03: rocker, volume), powered by P1.10; the •• button on
  P0.27 (active low); 8 LEDs on GPIO (tracks P0.29 P0.26 P1.15 P1.14, play row P1.13 P0.00 P1.12 P0.01);
  battery sense on P0.28 through a divider; charger BQ24232; eMMC ~4 GB on one data line;
  Bluetooth module CYBT-353027 (separate chip). Bootloader owns flash 0x0-0x20000: hold T1+T4 while
  plugging in to flash a .bin (solderless.engineering, Web Serial); never write below 0x20000.
- **Orca Seaflake** on the monome **Teletype** (`~/orcastuffnew/orca-seaflake-teletype`): Orca's grid
  running as Teletype firmware; `>` sends to a Disting EX, `<` to an ER-301; triggers/CV twins.
  **Pilot Sealflake** (`~/orcastuffnew/orca-seaflake/pilot`): a synth that listens to Orca over UDP.
- **The esolang guide** (`web/examples/`, from `~/esolang-guide`, PDF "Small Languages for Sound"):
  `pebble.fs` (a music language grown out of Forth: `list:`, `voice`, `every`, Euclidean `e`, `live`),
  `wav.fs` (WAV writer), `midi.fs`, `song.fs`, `nib.fs` (an 8-bit 16-op VM + two-pass assembler in Forth)
  + `arp.nib`, `score.ps` (a piano roll in PostScript), `bytebeat.ps` (WAV to stdout),
  `bytebeat.tal` / `seven.tal` (Uxntal bytebeat). Use them: run them, take them apart, extend them.
- Plug-ins they've made: faltung (microhouse suite), Partials (additive), ConvoSolution, Quell,
  openprocess (Oval-style), Chloaelis, disting EX ports. ER-301 units. AERIA OS for the Octatrack.

## Files you own

- `web/tracks/<id>/` (track.js + any other .js, and `style.css` if you need styles: set `css:
  'tracks/<id>/style.css'` on the track). Prefix your CSS classes with the track id.
- `tests/<id>.test.mjs`: node tests for your pure logic (interpreters, VMs, assemblers, simulators).
  Keep that logic in its own module with NO DOM use so node can import it (`node tests/<id>.test.mjs`
  exits non-zero on failure). Plain `assert` from `node:assert`.
- Do NOT edit `web/core/*`, `app/*`, `web/css/wirewood.css`, other tracks, or `web/tracks/index.js`.
  If the core is missing something you need, work around it inside your track and say so in your
  final report (what you needed and why).

## The track object (export default)

```js
{ id, name, tagline, glyph, color, ink, order, hp,       // keep the values already in your placeholder
  lang: 'js',                                           // default editor language
  about: '<p>html</p>',                                 // shown on the track page
  css: 'tracks/<id>/style.css',                         // optional
  languages: { mylang: [[/regex/, 'k'], ...] },         // optional extra editor colouring (classes c s k n f p m v)
  benches: { name: (el, ww, ctx) => bench },
  lessons: [ { id, title, blurb, minutes, bench, lang, steps: [...], outro,      // 6 to 18 lessons
               chapter, chapterNote } ],                                       // optional: this lesson opens a new part of the module (a heading on the module's page)
  playground: { bench, lang, file: 'name.ext', starter, about },
  puzzles: [ { id: '<id>-x', title, bench, lang, say, task, code, check, hints, solution } ],  // 3 to 6
  tests: [ { name, run: async ww => true | 'why not' } ],                        // in-app checks
  links: [ ['text', 'https://...'] ],                                            // further reading
}
```

A **step**: `{ say, task, code, lang, bench, check, hints, solution, quiz, keep }`
- `say`: HTML. `task`: HTML, one or two sentences: what to do now.
- `code`: starter text for the editor (omit for a reading-only step; `keep: true` carries the editor over).
- `check(result, ctx)`: return `true` or a short helpful string (shown as "not yet"). `result` is what
  your bench's `run()` returned. Omit `check` and the step can be left at once.
- `solution`: code that passes `check`. **Every step with a check must have a solution**; the
  self-test runs it through your bench and your check, so it must really pass.
- `quiz: { q, options: [...], answer: index, why, wrong: {index: 'why not'} }` for a question step.
- Aim for 3-7 steps per lesson, a few minutes each. Mix reading, doing, and an occasional quiz.

A **bench** is the device on the right: an emulator, a synth, a board diagram, a sim.
```js
(el, ww, ctx) => ({
  run: async (code, step) => ({ ok, output: 'text for the console', error: 'message', line: 3, ...anything your checks read }),
  stop(), destroy(),                       // stop sound/timers
  step(step, i),                           // optional: called when a step is shown
  ownsEditor: true, load(code), code(),    // optional: the bench IS the editor (e.g. the Orca grid)
})
```
For interactive benches with no code (sliders, a circuit), call `ctx.report(stateObject)` when the
learner changes something; the step's `check(state)` is then called and passes the step when true.
Return `line` (1-based) on errors to mark the editor line (and `lines: [[n, msg]]` marks several: don't use the name `lines` for anything else).

## Services (`ww`)

`ww.h(tag, attrs, ...children)` builds elements (`style` may hold `--vars`). `ww.audio`: `.tone(freq,
seconds, {when, type, gain})`, `.hit('kick'|'snare'|'hat', {when})`, `.play(Float32Array, sampleRate)`,
`.playWav(base64)`, `.decodeWav(b64)`, `.now`, `.ctx` (an AudioContext at 48 kHz), `.out` (master gain
node), `.stopAll()`, `.muted` (true in the self-test: never fail a check because audio is muted).
`ww.scope(canvas, samples|null)`, `ww.mtof(n)`, `ww.toast(text)`, `ww.celebrate(el)`.
No AudioWorklet (the app's custom scheme isn't a secure context): schedule nodes, or compute buffers.

`ww.api(name, args)` asks the Mac (returns a Promise of an object):
- `c.run {code, lang: 'c'|'cpp', mode: 'main'|'audio', seconds, stdin}` -> `{ok, stage: 'compile'|'run',
  errors (compiler text), stdout, stderr, wav (base64)}`. Include `"wirewood.h"` (web/examples/c/wirewood.h):
  in audio mode write `float sound(long n)` (or `#define USE_RENDER` + `void render(float *out, long frames)`).
  Parse clang errors (`main.c:LINE:COL: error: ...`) into `line` for the editor.
- `c.run` also takes `includes: ['tracks/<id>/sim']`: extra header folders inside web/ (e.g. a mock Arduino.h).
- `mcu.size {code, target: 'avr' | 'm7' | 'm4', lang: 'c' | 'cpp'}` -> `{ok, errors, size, asm}`: compiles C for a real chip (avr-gcc for the
  ATmega328P of an Arduino Uno; arm-none-eabi-gcc for Cortex-M7 (Teensy 4, Daisy) or Cortex-M4F (the SP-1)) and returns
  the section sizes and the start of the disassembly: real flash/RAM numbers and real assembly of the learner's code.
- `arduino.cores`, `arduino.boards` (JSON of what's plugged in), `arduino.build {code, fqbn: 'arduino:avr:uno', upload: false,
  port}`: arduino-cli from the Arduino IDE (only the arduino:avr core is installed: Uno, Nano, Mega). Compiling is fine in
  a check; uploading needs a board, so never in a check.
- `lua.run {code, seconds, stdin}` -> `{ok, stdout, stderr, timedOut}`: LuaJIT 2.1 (Lua 5.1 + some 5.2; norns is 5.3: no `//`,
  no utf8 library, `goto` works in LuaJIT). Errors look like `main.lua:LINE: message`.
- `lua.start {code, harness: 'tracks/<id>/harness.lua', wait}` -> `{id, out, err, alive}`: a Lua program that keeps running
  (luajit harness.lua script.lua; the harness reads event lines from stdin and prints lines the page reads).
  `lua.send {id, lines: ['enc 1 1', 'key 2 1', 'tick'], wait: 15}` -> `{out, err, alive}`; `lua.stop {id}`. Sessions idle for
  2 minutes are ended; always lua.stop in your bench's stop()/destroy(). This is how norns works (matron calls the script).
- `c.run` with `lua: true` compiles and links C that embeds Lua (`#include <lua.h>`, `<lauxlib.h>`, `<lualib.h>`; LuaJIT's C API).
- `forth.run {code, seconds}` -> `{ok, stdout, stderr, wav, midi}`: gforth with pebble.fs, wav.fs, midi.fs,
  nib.fs, arp.nib, song.fs in the working folder (`require pebble.fs` works; a program that writes out.wav
  gets it back as `wav`).
- `ps.run {code, as: 'png'|'stdout'}` -> `{ok, png (base64) | stdout (base64), stderr}`: Ghostscript.
- `uxn.run {code, emu: false|true}` -> `{ok, stage, errors, assembler, stdout (base64), text, rom (base64)}`:
  uxnasm then uxncli; `emu: true` opens the real uxnemu window instead.
- `sp1.ports`, `sp1.hello`, `sp1.try {text}`: the SP-1 over USB (needs a unit plugged in; never in checks).
- `plugin.build {name, kind: 'effect'|'synth', process: 'C++ body', members: 'C++ member lines', params:
  [[id, name, min, max, default]]}` -> `{job, folder}`; poll `plugin.status {job}` -> `{done, built, log}`.
  The body runs inside processBlock with `left`, `right`, `n`, `sr`, `p("id")`, and for a synth `hz`,
  `gate`, `velocity`, `note`. Takes minutes the first time; never in a check.
- The ER-301 (stolmine firmware trees in `~/chloe/ER301`, read only; `WIREWOOD_ER301` overrides):
  `er301.tools` -> `{build, emu, hw, asm, why, hwWhy}`; `er301.build {name, version, files: {path: text},
  target: 'emu'|'hw'}` -> `{ok, log, errors, pkg, contents}` (+ `imports`, `asm`, `neon` for 'hw': feed them to
  the er301 module's `hwChecks`), built in ~/Library/Caches/Wirewood/er301/<name>, sources kept in
  ~/Documents/Wirewood/er301/<name> (not by test runs); `er301.emu {name, version, units, source, frames, lua}`
  -> `{ok, loaded, chain, png, errors, log}` (the headless emulator, a fresh sandbox each time, a few seconds);
  `er301.asm {code, makes, opt}` -> `{asm, imports}` (process() for the Cortex-A8); `er301.card {name, version, send}`.
  Builds and emulator runs take seconds, so checks may use them.
- `file.save {name, text}`, `file.load`, `file.list`, `tools`, `log {text}` (prints to the terminal).

## The route (`web/core/path.js`)

The home page is one ordered route of **stops**. A stop is a module or some of its chapters (`signal:1` is the lessons before
the first `chapter`, `signal:2-` the rest), with the stops it leans on. `node tests/path.test.mjs` checks that every chapter of
every module is on it once and that nothing leans on something later. A new module needs a line there and its id in
`web/tracks/index.js`.

## Shared tools: Python, figures, motion

- **Python** (`web/core/benches/python.js`): `benches: { python: pythonBench({ need: [], files: {}, seconds: 10 }) }`, steps with
  `bench: 'python', lang: 'python'`. It runs the learner's program with the computer's own Python 3 (`ww.api('py.run', { code, files,
  main, need, args, stdin, seconds })`). A step adds `py: { files, need: ['numpy'|'torch'|'pandas'], pytest: true, tests, probe, setup, stdin,
  args, seconds }`. `probe: { m: 'mean([1, 2, 3])' }` is worked out in the program after it ran: the check reads `r.values.m` (or
  `r.errors.m`). Also `r.stdout`, `r.output`, `r.errorType`, `r.tests`, `r.passed`, `r.failed`, `r.figs`, `r.timedOut`. The header of the
  file lists it all. A computer without Python, or without a package, gets `r.missing`: the learner is told what to install and may go on.
- **`import show`** in the learner's (or a file's) Python draws in the bench: `plot dots bars lines matrix table cells tree graph tokens`,
  and `show.film('title')` for frames with a sentence each (`web/core/benches/py/show.py`). **`import pytest`** is a small stand-in with
  the same habits (`web/core/benches/py/pytest.py`); the program runs with nothing but the standard library and what the step needs.
- **Figures** (`web/core/fig.js`): `figure(host, { kind: 'plot'|'matrix'|'table'|'cells'|'tree'|'graph'|'tokens', title, …, frames })` and
  `sliders(host, controls, draw)`. Any Python step can open with one (`fig: { … }`), and `figureBench()` is a bench that is only
  figures, for steps with no code (`fig: (el, ww, ctx) => …` may call `ctx.report(state)`, which goes to the step's `check`).
- **Motion** (`web/core/motion.js`): `scramble typewriter grow rise blockwipe countTo crosshair`. Short, mechanical, and off under
  reduced motion, in tests and in photos. Don't write other animation where one of these will do.
- **Go**: `ww.api('go.run', { files, test, stdin, seconds })` when Go is installed (`{ missing: ['go'] }` when it isn't).
- **TypeScript**: the real compiler is in `web/vendor/typescript/` (`typescript.mjs`, `lib.json`), loaded only when needed.
- Editor languages: `js ts python go sh sql yaml json docker c forth ps tal asm text`.
- In node, `tests/py.mjs` runs a module's Python steps as the app does: `await checkPython(track)`.

## The look

Hairlines, one orange for the one thing that matters, warm greys, small lower-case labels, one huge thing at most.
Square corners only: nothing rounded, slanted, rotated, glowing or shadowed. A picture explains or it isn't there. Colours come from
the variables in `web/css/themes.css` (`--field-a --field-b --field-c --text --dim --faint --rule --orange --on-orange --signal --good --bad --on-bad --blue`,
and `--fig-0` to `--fig-7` for a figure's lines).

There are five sets of colours, each dark and light, so:
- `--orange` is a ground or a mark, with `--on-orange` for the words on it. Words in the signal colour are `--signal`.
- Your bench is a device: it keeps a dark ground in every set, so its own fixed colours are safe there. A bench made only of
  the variables and `fig.js` can follow the page instead: return `page: true` with its other functions.
- Everything outside the bench (lesson text, the intro, notes, your classes in them) is on the page's ground, which can be light: only variables there.
- `Wirewood --selftest colours:<id>` measures every word of every step in all ten looks (4.5:1 on the page, 3:1 in a device).
  A photograph in another set: `make shot PAGE='#/learn/<id>/<lesson>?scheme=sand&theme=light'`.

## Testing (do all of these before you report)

```sh
# from the wirewood folder
node tests/<id>.test.mjs                                          # your pure logic
WIREWOOD_WEB=$PWD/web build/Wirewood.app/Contents/MacOS/Wirewood --selftest <id>   # every solution passes its check
WIREWOOD_WEB=$PWD/web build/Wirewood.app/Contents/MacOS/Wirewood --shot /tmp/x.png '#/learn/<id>/<lesson>'
```
To photograph a later step after running its solution: `'#/learn/<id>/<lesson>?step=3&solve&run'` (test runs
never save progress or editor text).
Use the built app as is (it reads your pages from web/ through WIREWOOD_WEB); don't run `make`, and
don't touch build/. Put screenshots in your own scratch folder, look at them (Read the PNG) for at least
the track page, two lessons and the playground, and fix what looks wrong (overflow, unreadable text,
empty benches). The self-test must say `selftest: all good` for your tracks. Never commit or push; the
lead merges. Don't plug into or open serial ports, and don't start plug-in builds in the self-test.

## Report back

A short list: lessons (titles), puzzles, what each bench does, test results (counts), anything you
couldn't do, and any core change you'd ask for.

## Going deep: the second chapter of a module (0.4.0)

Each module's first lessons take the learner from nothing to a first real thing. The **deep chapter** takes them
from there to the point where they could do the work alone: read other people's code in the subject, find their
own bugs, choose between approaches and say why, and build something of their own without a lesson holding
their hand. The learner asked for it in these words: "by the time im done with each lesson i am an expert and
extremely proficient in that subject."

- The first new lesson carries `chapter: 'going deep'` (or a better two or three words) and a `chapterNote`
  (one short line). Lessons before it are untouched: never renumber, rename or remove an existing lesson id
  (progress is saved by id).
- Put new lessons in their own file (`web/tracks/<id>/lessons-deep.js`, more files if it grows) and add them to
  `lessons` in track.js with a spread; same for new puzzles. New pure logic goes in its own DOM-free module
  with a node test `tests/<id>-deep.test.mjs` (or added to the existing test file).
- Same voice as the first chapter: plain, concrete, warm, short paragraphs, every new symbol explained once.
  Deep does not mean dense. It means: the real technique, the real numbers, the failure you will actually meet
  and how to see it, then the learner does it. One idea per step. One new idea at a time.
- What makes a lesson expert-level here: (1) it teaches a technique professionals use, by name, with the reason
  it exists; (2) the learner writes or completes the working core themselves, and the check measures the result
  (a number, a spectrum, a decoded byte, a passing test), not the text of the code; (3) at least one step is a
  bug hunt or a "which of these and why" quiz with real trade-offs; (4) it ends by pointing at the learner's own
  projects or a real codebase where this exact thing lives. Prefer measured truths over hand-waving: if you
  say a filter is 12 dB per octave, a step should measure it.
- A capstone is welcome as the last lesson: a small whole thing built from the chapter's parts, with a check
  loose enough to allow the learner's own choices.
- Keep to what the benches and `ww.api` can already run. Reuse the module's benches; add a bench only when the
  new material truly needs one. Checks must stay fast (a few seconds) and must not need hardware, the network,
  a plug-in build, or sound coming out of the speakers.
- Node tests run in CI on Linux with no tools on the PATH: anything that needs clang, gforth, gs, luajit, uxnasm
  or the ARM/AVR compilers must be skipped (with a printed note) when the tool isn't found, the way the existing
  tests do it.
- Several writers work in this folder at the same time, one module each. Run only your own node test and
