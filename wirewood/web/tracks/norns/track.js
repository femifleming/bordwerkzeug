// norns: build an instrument OS like monome's norns. Real norns-style Lua scripts run on an
// emulator (harness.lua is a tiny matron in Lua; the page sends it keys, encoders and clock ticks),
// then you write a little matron yourself in C that embeds Lua, and look at the Linux system below.
import { nornsBench, matronBench } from './bench.js';
import { Session, runScript } from './session.js';
import { stats, rowLit, diff } from './oled.js';
import { NORNS_LANG, pre } from '../lua/lang.js';
import deep from './lessons-deep.js';

const code = r => r.code || '';
const snap = (r, i) => (r.snaps || [])[i] || { texts: [], sounds: [], screen: new Uint8Array(8192), params: {} };
const has = (r, i, re) => snap(r, i).texts.some(t => re.test(t));
const problem = r => r.error ? 'The script stopped with a problem: ' + r.error : null;

const DEMO = `-- a demo: E2 spins, K2 plays a note
engine.name = 'PolyPerc'
local a, speed = 0, 2
function init()
  clock.run(function()
    while true do
      clock.sleep(1/20)
      a = a + speed / 40
      redraw()
    end
  end)
end
function enc(n, d) if n == 2 then speed = util.clamp(speed + d, -10, 10) end end
function key(n, z) if n == 2 and z == 1 then engine.hz(220 * (1 + math.floor(math.random() * 4) / 2)) end end
function redraw()
  screen.clear()
  for i = 0, 5 do
    local r = 8 + i * 4
    screen.level(15 - i * 2)
    screen.circle(96 + math.cos(a * (1 + i / 3)) * r * 0.6, 32 + math.sin(a * (1 + i / 3)) * r * 0.6, 2)
    screen.fill()
  end
  screen.level(15)
  screen.move(4, 14)
  screen.text("norns")
  screen.level(4)
  screen.move(4, 58)
  screen.text("E2 spin  K2 note")
  screen.update()
end
`;

const SEQ = `engine.name = 'PolyPerc'
musicutil = require 'musicutil'

local steps = {60, 63, 67, 70, 72, 70, 67, 63}
local pos = 1

function init()
  -- your metro or clock here
end

function redraw()
  screen.clear()
  for i = 1, 8 do
    screen.level(i == pos and 15 or 3)
    screen.rect(4 + (i - 1) * 15, 20, 12, 24)
    screen.fill()
  end
  screen.update()
end
`;

const TRACK = {
  id: 'norns', name: 'norns', tagline: 'build an instrument OS like norns', glyph: '◐', color: '#6f9c8e', ink: '#0c1a15', order: 9.8, hp: 8,
  lang: 'norns',
  languages: { norns: NORNS_LANG },
  css: 'tracks/norns/style.css',
  about: `<p><b>norns</b> (by monome) is a small box with a 128×64 screen, three keys and three encoders, a sound card
    and a little Linux computer inside. People write <b>scripts</b> in Lua, and each script becomes a different
    instrument. It is a good model of an <b>instrument OS</b>: layers from hardware to drivers to a system that
    runs your code.</p>
    <p>Here you write real norns-style scripts on an emulator (screen, keys, encoders, clocks, params, a
    PolyPerc-like voice), then build the heart of it yourself: a tiny <b>matron</b> in C that embeds Lua, owns
    the screen and feeds the script events. Last, the Linux underneath (boot, services, SPI, GPIO, JACK) and a
    sketch of your own OS. Learn <a href="#/track/lua">lua</a> first if Lua is new.</p>`,
  benches: { norns: nornsBench, matron: matronBench },

  lessons: [
    // ------------------------------------------------------------------ 1
    { id: 'layers', title: 'what an instrument OS is', minutes: 12, bench: 'norns',
      chapter: 'from script to system', chapterNote: 'a first script, then the layers under it',
      blurb: 'hardware, drivers, system, app, script: norns and its cousins',
      steps: [
        { demo: DEMO,
          say: `<p>The bench is a norns emulator, already running a little script: <b>drag E2</b> (or scroll on it), <b>press K2</b>.</p>
            <p>The real <b>norns</b>: a Raspberry Pi <b>Compute Module</b> (CM3, CM3+ since 2021: four cores at 1.2 GHz,
            1 GB of RAM), a <b>128×64 OLED</b> with 16 levels of white, <b>3 keys</b>, <b>3 endless encoders</b>,
            a <b>CS4270</b> audio codec (stereo in and out, 48 kHz), a battery and wifi. The DIY <b>shield</b> is the same
            idea on a plain Raspberry Pi.</p>
            <p>None of that plays music by itself. Software turns it into an instrument, in layers.</p>` },
        { say: `<p>norns' layers, bottom to top:</p>
            <table><tr><td><b>hardware</b></td><td>Pi module, OLED, keys, encoders, codec</td></tr>
            <tr><td><b>Linux kernel + drivers</b></td><td>the codec as a sound card; keys and encoders as input devices; the SPI bus for the OLED</td></tr>
            <tr><td><b>system services</b></td><td>JACK (audio routing), SuperCollider, maiden, started at boot</td></tr>
            <tr><td><b>matron</b> (C)</td><td>owns screen, keys, encoders, MIDI, grid, clocks; runs the Lua script</td></tr>
            <tr><td><b>crone</b> (C++)</td><td>the audio side: mixing, reverb, compressor, <b>softcut</b> (the looping sampler)</td></tr>
            <tr><td><b>engines</b> (SuperCollider)</td><td>the synth a script asks for: <code>engine.name = 'PolyPerc'</code></td></tr>
            <tr><td><b>your script</b> (Lua)</td><td><code>init</code>, <code>redraw</code>, <code>key</code>, <code>enc</code>…</td></tr>
            <tr><td><b>maiden</b></td><td>the editor: a web page served by the norns, opened from your laptop</td></tr></table>
            <p class="aside">In recent norns source, matron and crone are built into one program called <code>norns</code>;
            for years they were two programs. Either way: C at the bottom, Lua on top.</p>`,
          quiz: { q: 'You press K2. Which layer calls your script\'s <code>key(2, 1)</code>?', options: ['crone', 'matron', 'maiden', 'SuperCollider'], answer: 1,
            why: 'matron reads the key from Linux, then calls the Lua function key with n = 2, z = 1. You\'ll write that call yourself in C later.' } },
        { say: `<p>Other instruments stack the same layers differently:</p>
            <table><tr><td><b>norns</b></td><td>Linux + C (matron) + Lua scripts + SuperCollider engines</td></tr>
            <tr><td><b>your SP-1 / Sleepcousonique</b></td><td>Zephyr, a small real-time OS (RTOS) on an nRF52840; your C engine renders 96-frame blocks; dreams are text the engine reads</td></tr>
            <tr><td><b>Teletype</b></td><td>bare metal: no OS at all, one main loop plus timer interrupts, and an interpreter (see <a href="#/track/teletype">teletype</a>)</td></tr>
            <tr><td><b>uxn / Varvara</b></td><td>a tiny virtual machine: the "OS" is the emulator, programs are ROMs (see <a href="#/track/uxn">uxn</a>)</td></tr>
            <tr><td><b>Organelle-style</b></td><td>Linux on a small ARM board running Pure Data; each patch is an instrument, a system patch handles screen and knobs</td></tr></table>
            <p>The pattern: something low-level owns the hardware and the time; something high-level and easy to change
            describes the instrument. Lua on norns, text dreams on the SP-1, Teletype scripts, uxn ROMs, Pd patches.</p>`,
          quiz: { q: 'What do norns scripts and Sleepcousonique dreams have in common?', options: ['both are compiled to machine code', 'both are a high-level layer the low-level system reads and runs, so the instrument can change without new firmware', 'both need Linux'], answer: 1,
            why: 'That split is the core idea of an instrument OS: a stable bottom, a playful top.' } },
      ],
      outro: 'Next: write a norns script, the top layer.' },

    // ------------------------------------------------------------------ 2
    { id: 'script', title: 'a script: init and redraw', minutes: 12, bench: 'norns',
      blurb: 'the shape of a norns script, and drawing on the 128x64 screen',
      steps: [
        { say: `<p>A norns script is a Lua file with functions norns calls at the right moment:</p>
            ${pre('function init()       -- once, when the script loads\nend\n\nfunction redraw()     -- draw the screen\n  screen.clear()\n  screen.level(15)    -- brightness 0..15\n  screen.move(10, 30) -- x 0..127, y 0..63 (y grows downwards)\n  screen.text("hello")\n  screen.update()     -- show it\nend')}
            <p>Drawing happens off screen; <code>screen.update()</code> shows it all at once. The text sits on the
            line at y = 30, like letters on ruled paper.</p>
            <p class="aside">The emulator calls redraw once after init, as norns does when it hands the screen to a new script.
            Its font is a simple 3×5 pixel font; norns' own fonts look a little different.</p>`,
          task: 'Change the text to your own words, and add a second line lower down at level 4 (dim).',
          code: 'function init()\nend\n\nfunction redraw()\n  screen.clear()\n  screen.level(15)\n  screen.move(10, 30)\n  screen.text("hello")\n  screen.update()\nend\n',
          check: r => problem(r) || (snap(r, 0).texts.length >= 2 && stats(r.screen).levels >= 2 ? true : 'Two texts on screen, at two different levels.'),
          solution: 'function init()\nend\n\nfunction redraw()\n  screen.clear()\n  screen.level(15)\n  screen.move(10, 30)\n  screen.text("sleep cousin")\n  screen.level(4)\n  screen.move(10, 50)\n  screen.text("an instrument")\n  screen.update()\nend\n' },
        { say: `<p>Shapes are <b>paths</b>: describe, then <code>screen.stroke()</code> (outline) or <code>screen.fill()</code>
            (solid), in the level set just before.</p>
            ${pre('screen.rect(0, 0, 128, 64)   -- x, y, width, height\nscreen.stroke()\nscreen.move(0, 63)\nscreen.line(127, 0)          -- a line from the move to here\nscreen.stroke()\nscreen.circle(64, 32, 10)\nscreen.fill()')}`,
          task: 'Draw a frame round the whole screen (stroke) at level 3, and a filled bar (a rect, filled) at level 15 inside it, like a level meter.',
          code: 'function redraw()\n  screen.clear()\n  screen.update()\nend\n',
          check: r => problem(r) || (snap(r, 0).rects < 2 ? 'Two rects: one stroked frame, one filled bar.' : !/stroke\s*\(/.test(code(r)) || !/fill\s*\(/.test(code(r)) ? 'Use both screen.stroke() and screen.fill().' : rowLit(r.screen, 0) >= 100 && stats(r.screen).levels >= 2 ? true : 'The frame should go round the edge of the screen (0, 0, 128, 64), in a different level from the bar.'),
          solution: 'function redraw()\n  screen.clear()\n  screen.level(3)\n  screen.rect(0, 0, 128, 64)\n  screen.stroke()\n  screen.level(15)\n  screen.rect(10, 28, 80, 8)\n  screen.fill()\n  screen.update()\nend\n' },
        { quiz: { q: 'A script draws text but forgets <code>screen.update()</code>. What shows?', options: ['the text', 'nothing new: the drawing never leaves the off-screen buffer', 'an error'], answer: 1,
            why: 'matron draws into a buffer and only sends it to the OLED on update. That stops half-drawn frames flickering.' } },
      ],
      outro: 'init and redraw are the skeleton. Next, the hands: keys and encoders.' },

    // ------------------------------------------------------------------ 3
    { id: 'hands', title: 'keys and encoders', minutes: 12, bench: 'norns',
      blurb: 'key(n, z), enc(n, d), util.clamp, and a sound',
      steps: [
        { say: `<p>When you turn an encoder, norns calls <code>enc(n, d)</code>: <code>n</code> is which one (1-3),
            <code>d</code> how far and which way (+1 a click right, -1 left, more when you spin fast).
            Change your state, then call <code>redraw()</code>:</p>
            ${pre('function enc(n, d)\n  if n == 2 then\n    note = util.clamp(note + d, 36, 84)   -- keep it between 36 and 84\n    redraw()\n  end\nend')}`,
          task: 'Add <code>enc</code> so E2 changes <code>note</code>. The check turns E2 three clicks: the screen should say 63.',
          code: 'local note = 60\n\nfunction redraw()\n  screen.clear()\n  screen.level(15)\n  screen.move(10, 32)\n  screen.text("note " .. note)\n  screen.update()\nend\n',
          events: [['enc 2 3']],
          check: r => problem(r) || (!has(r, 0, /60/) ? 'At the start the screen should say note 60.' : has(r, 1, /\b63\b/) ? true : 'After three clicks of E2 the screen should say 63. Did you call redraw() after changing note?'),
          solution: 'local note = 60\n\nfunction enc(n, d)\n  if n == 2 then\n    note = util.clamp(note + d, 36, 84)\n    redraw()\n  end\nend\n\nfunction redraw()\n  screen.clear()\n  screen.level(15)\n  screen.move(10, 32)\n  screen.text("note " .. note)\n  screen.update()\nend\n' },
        { say: `<p>Keys call <code>key(n, z)</code>: <code>z</code> is 1 when pressed, 0 when let go. Sound comes from an
            <b>engine</b>: name it at the top of the script, then send it commands. PolyPerc (a pulse wave through a
            filter, with a short decay) plays a note on <code>engine.hz(freq)</code>:</p>
            ${pre("engine.name = 'PolyPerc'\nmusicutil = require 'musicutil'\n...\nengine.hz(musicutil.note_num_to_freq(note))")}
            <p class="aside">On a real norns K1 is mostly the system's (a quick press opens the menu), so scripts use K2 and K3.</p>`,
          task: 'Make K3 play <code>note</code> when pressed (z == 1), not when released. Try it: E2, then K3.',
          code: "engine.name = 'PolyPerc'\nmusicutil = require 'musicutil'\nlocal note = 60\n\nfunction enc(n, d)\n  if n == 2 then\n    note = util.clamp(note + d, 36, 84)\n    redraw()\n  end\nend\n\nfunction redraw()\n  screen.clear()\n  screen.level(15)\n  screen.move(10, 32)\n  screen.text(\"note \" .. musicutil.note_num_to_name(note, true))\n  screen.update()\nend\n",
          events: [['key 3 1'], ['key 3 0'], ['enc 2 7', 'key 3 1', 'key 3 0']],
          check: r => {
            if (problem(r)) return problem(r);
            const a = snap(r, 1).sounds, b = snap(r, 2).sounds, c = snap(r, 3).sounds;
            if (a.length !== 1) return 'Pressing K3 should play exactly one note.';
            if (b.length) return 'Letting go (z == 0) should be silent.';
            if (Math.abs(a[0].hz - 261.63) > 1) return 'The first note should be note 60 (261.6 Hz): use musicutil.note_num_to_freq(note).';
            return c.length === 1 && Math.abs(c[0].hz - 392) < 1 ? true : 'After E2 +7, K3 should play G (392 Hz).';
          },
          solution: "engine.name = 'PolyPerc'\nmusicutil = require 'musicutil'\nlocal note = 60\n\nfunction key(n, z)\n  if n == 3 and z == 1 then\n    engine.hz(musicutil.note_num_to_freq(note))\n  end\nend\n\nfunction enc(n, d)\n  if n == 2 then\n    note = util.clamp(note + d, 36, 84)\n    redraw()\n  end\nend\n\nfunction redraw()\n  screen.clear()\n  screen.level(15)\n  screen.move(10, 32)\n  screen.text(\"note \" .. musicutil.note_num_to_name(note, true))\n  screen.update()\nend\n" },
      ],
      outro: 'State, events, redraw: the loop every norns script lives in.' },

    // ------------------------------------------------------------------ 4
    { id: 'time', title: 'a sequencer: metros and clocks', minutes: 15, bench: 'norns',
      blurb: 'metro.init, clock.run with clock.sync, starting and stopping',
      steps: [
        { say: `<p>A <b>metro</b> calls a function again and again at a fixed time:</p>
            ${pre('local m = metro.init(tick, 0.25)   -- every 0.25 seconds\nm:start()')}
            <p>Write <code>tick</code> to play the current step, move <code>pos</code> on with the wrap
            (<code>pos % #steps + 1</code>, from the <a href="#/learn/lua/lists">lua module</a>) and redraw.
            The screen already draws the steps; the bright one is <code>pos</code>.</p>`,
          task: 'In init, start a metro every 0.25 s that plays the step and moves on. The check lets one second pass: four notes.',
          code: SEQ, events: [['tick 1000']],
          check: r => { if (problem(r)) return problem(r); const n = snap(r, 1).sounds.length; return n >= 4 && n <= 5 ? true : `In one second I heard ${n} notes; at 0.25 s that's 4.`; },
          hints: ['<code>local function tick()</code> above init: <code>engine.hz(musicutil.note_num_to_freq(steps[pos]))</code>, <code>pos = pos % #steps + 1</code>, <code>redraw()</code>.'],
          solution: SEQ.replace('  -- your metro or clock here\n', '  local m = metro.init(function()\n    engine.hz(musicutil.note_num_to_freq(steps[pos]))\n    pos = pos % #steps + 1\n    redraw()\n  end, 0.25)\n  m:start()\n') },
        { say: `<p>norns' <b>clock</b> is coroutines (you built one in the <a href="#/learn/lua/coroutines">lua module</a>).
            <code>clock.sync(1/4)</code> waits for the next quarter of a beat of the global tempo (90 BPM by default),
            so every script and MIDI device stays in step:</p>
            ${pre('clock.run(function()\n  while true do\n    clock.sync(1/4)\n    -- play a step\n  end\nend)')}
            <p>Several clocks run side by side, each its own coroutine.</p>`,
          task: 'Use clock.run instead of the metro (sync 1/4), and add a second clock: a bass note an octave below steps[1] every whole beat (sync 1).',
          code: SEQ, events: [['tick 2000']],
          check: r => {
            if (problem(r)) return problem(r);
            if (!/clock\.run/.test(code(r))) return 'Use clock.run.';
            const s = snap(r, 1).sounds, bass = s.filter(x => Math.abs(x.hz - 130.81) < 1).length, high = s.length - bass;
            return high >= 11 && high <= 13 && bass >= 2 && bass <= 4 ? true : `In 2 s I heard ${high} steps and ${bass} bass notes; at 90 BPM: about 12 and 3.`;
          },
          solution: SEQ.replace('  -- your metro or clock here\n', '  clock.run(function()\n    while true do\n      clock.sync(1/4)\n      engine.hz(musicutil.note_num_to_freq(steps[pos]))\n      pos = pos % #steps + 1\n      redraw()\n    end\n  end)\n  clock.run(function()\n    while true do\n      clock.sync(1)\n      engine.hz(musicutil.note_num_to_freq(steps[1] - 12))\n    end\n  end)\n') },
        { say: `<p><code>clock.run</code> gives back an id; <code>clock.cancel(id)</code> stops that clock.</p>`,
          task: 'Make K3 start and stop the sequencer: keep the id in a variable; nil means stopped.',
          code: SEQ.replace('  -- your metro or clock here\n', '  -- start the sequencer here, or leave it stopped\n'),
          events: [['key 3 1', 'key 3 0', 'tick 1000'], ['key 3 1', 'key 3 0', 'tick 1000']],
          check: r => { if (problem(r)) return problem(r); const a = snap(r, 1).sounds.length, b = snap(r, 2).sounds.length; return a >= 4 && b === 0 ? true : `Running: ${a} notes in a second (want about 6), stopped: ${b} (want 0).`; },
          solution: SEQ.replace('  -- your metro or clock here\n', '').replace('function redraw()', 'local seq = nil\n\nfunction key(n, z)\n  if n == 3 and z == 1 then\n    if seq then\n      clock.cancel(seq)\n      seq = nil\n    else\n      seq = clock.run(function()\n        while true do\n          clock.sync(1/4)\n          engine.hz(musicutil.note_num_to_freq(steps[pos]))\n          pos = pos % #steps + 1\n          redraw()\n        end\n      end)\n    end\n  end\nend\n\nfunction redraw()') },
      ],
      outro: 'A sequencer on a screen, in time with everything else. That is most norns scripts.' },

    // ------------------------------------------------------------------ 5
    { id: 'params', title: 'params: the knobs everyone shares', minutes: 12, bench: 'norns',
      blurb: 'params:add_number, add_control, actions, delta',
      steps: [
        { say: `<p><b>params</b> are a script's settings with names. norns lists them in its PARAMETERS menu, saves them
            in presets (PSETs), and lets MIDI map to them. The bench lists them under the screen.</p>
            ${pre('params:add_number("root", "root note", 24, 72, 48)   -- id, name, min, max, default\nparams:get("root")\nparams:delta("root", d)      -- turn it by d, clamped')}`,
          task: 'In init, add a <code>root</code> number param (24 to 72, default 48), show it on screen, and make E3 change it with params:delta (then redraw).',
          code: 'function init()\nend\n\nfunction redraw()\n  screen.clear()\n  screen.level(15)\n  screen.move(10, 32)\n  screen.text("root ?")\n  screen.update()\nend\n',
          events: [['enc 3 5']],
          check: r => { if (problem(r)) return problem(r); const p = snap(r, 1).params.root; if (!p) return 'Add a param with the id root.'; return p.text === '53' && has(r, 1, /53/) ? true : `After E3 +5 the param says ${p.text} and the screen ${snap(r, 1).texts.join(' ')}: want 53 on both.`; },
          solution: 'function init()\n  params:add_number("root", "root note", 24, 72, 48)\nend\n\nfunction enc(n, d)\n  if n == 3 then\n    params:delta("root", d)\n    redraw()\n  end\nend\n\nfunction redraw()\n  screen.clear()\n  screen.level(15)\n  screen.move(10, 32)\n  screen.text("root " .. params:get("root"))\n  screen.update()\nend\n' },
        { say: `<p>A <b>control</b> param has a <code>controlspec</code>: a range and a curve. Frequencies want an
            exponential curve, so each click moves the same musical amount. An <b>action</b> runs whenever it changes,
            so the engine always hears the newest value:</p>
            ${pre('params:add_control("cutoff", "cutoff",\n  controlspec.new(50, 5000, "exp", 0, 800, "Hz"))\nparams:set_action("cutoff", function(x) engine.cutoff(x) end)')}`,
          task: 'Add the cutoff control with its action, and make E2 turn it (params:delta). Play with K3 and hear it.',
          code: "engine.name = 'PolyPerc'\n\nfunction init()\nend\n\nfunction key(n, z)\n  if n == 3 and z == 1 then engine.hz(110) end\nend\n\nfunction redraw()\n  screen.clear()\n  screen.level(15)\n  screen.move(10, 32)\n  screen.text(\"E2 cutoff  K3 play\")\n  screen.update()\nend\n",
          events: [['enc 2 20']],
          check: r => { if (problem(r)) return problem(r); const p = snap(r, 1).params.cutoff; if (!p) return 'Add a control param with the id cutoff.'; const c = r.engineState.cutoff; return c > 900 && c < 5000 ? true : 'After E2 +20 the engine\'s cutoff should have risen above 800 Hz: is the action set, and does E2 call params:delta?'; },
          solution: "engine.name = 'PolyPerc'\n\nfunction init()\n  params:add_control(\"cutoff\", \"cutoff\", controlspec.new(50, 5000, \"exp\", 0, 800, \"Hz\"))\n  params:set_action(\"cutoff\", function(x) engine.cutoff(x) end)\n  params:bang()\nend\n\nfunction enc(n, d)\n  if n == 2 then params:delta(\"cutoff\", d) end\nend\n\nfunction key(n, z)\n  if n == 3 and z == 1 then engine.hz(110) end\nend\n\nfunction redraw()\n  screen.clear()\n  screen.level(15)\n  screen.move(10, 32)\n  screen.text(\"E2 cutoff  K3 play\")\n  screen.update()\nend\n" },
      ],
      outro: 'The emulator\'s params are a simplified copy of norns\' own (no PSET files here), but the calls are the real ones.' },

    // ------------------------------------------------------------------ 6
    { id: 'matron', title: 'build matron: C that runs Lua',
      chapter: 'under the script', chapterNote: 'matron, Linux, and a design of your own', minutes: 20, bench: 'matron', lang: 'c',
      blurb: 'a lua_State, C functions Lua can call, and an event loop calling the script',
      steps: [
        { say: `<p>Time to build the layer under the script. matron is a C program that <b>embeds</b> Lua: Lua is a
            library, and C makes a Lua world (a <code>lua_State</code>), loads the script into it, and calls it.
            This is how real matron starts (<code>matron/src/weaver.cc</code>):</p>
            ${pre('lvm = luaL_newstate();\nluaL_openlibs(lvm);')}
            <p><code>luaL_openlibs</code> loads Lua's standard library: <code>print</code>, <code>string</code>, <code>math</code>…
            Without it, the world is empty. (<code>#include</code> brings in Lua's headers; <code>*</code> after a type
            means a pointer: a handle to the Lua world.)</p>`,
          task: 'Run it: it fails, because print doesn\'t exist yet. Add <code>luaL_openlibs(L);</code> after the state is made.',
          code: '#include <stdio.h>\n#include <lua.h>\n#include <lauxlib.h>\n#include <lualib.h>\n\nint main(void)\n{\n  lua_State *L = luaL_newstate();      // a fresh Lua world\n\n  if (luaL_dostring(L, "print(\'hello from Lua, inside C\')")) {\n    printf("lua error: %s\\n", lua_tostring(L, -1));\n  }\n  lua_close(L);\n  return 0;\n}\n',
          check: r => r.stage === 'compile' ? 'It didn\'t compile yet: the console says why.' : r.text.some(l => l.trim() === 'hello from Lua, inside C') ? true : 'I want to see Lua\'s own print: "hello from Lua, inside C".',
          solution: '#include <stdio.h>\n#include <lua.h>\n#include <lauxlib.h>\n#include <lualib.h>\n\nint main(void)\n{\n  lua_State *L = luaL_newstate();      // a fresh Lua world\n  luaL_openlibs(L);                    // with print, string, math...\n\n  if (luaL_dostring(L, "print(\'hello from Lua, inside C\')")) {\n    printf("lua error: %s\\n", lua_tostring(L, -1));\n  }\n  lua_close(L);\n  return 0;\n}\n' },
        { say: `<p>Now the screen. C keeps the framebuffer (128×64 levels) and gives Lua a function to draw into it.
            A C function Lua can call takes the <code>lua_State</code>, reads its arguments with
            <code>luaL_checkinteger(L, 1)</code> (the first), <code>(L, 2)</code>…, and returns how many results it pushed.
            <code>lua_register(L, "pixel", l_pixel)</code> makes it a global in Lua.</p>
            <p><code>show()</code> prints the frame as text; the bench draws it on the OLED.</p>`,
          task: 'Register <code>l_pixel</code> as <code>pixel</code>, so the script\'s line across y = 32 appears.',
          code: '#include <stdio.h>\n#include <lua.h>\n#include <lauxlib.h>\n#include <lualib.h>\n\nstatic unsigned char fb[64][128];      // the screen: 64 rows of 128 levels (0..15)\n\nstatic void show(void)                 // print the frame: the bench draws it\n{\n  printf("frame\\n");\n  for (int y = 0; y < 64; y++) {\n    for (int x = 0; x < 128; x++) putchar("0123456789abcdef"[fb[y][x] & 15]);\n    putchar(\'\\n\');\n  }\n}\n\n// pixel(x, y, level), called from Lua\nstatic int l_pixel(lua_State *L)\n{\n  int x = luaL_checkinteger(L, 1), y = luaL_checkinteger(L, 2), level = luaL_checkinteger(L, 3);\n  if (x >= 0 && x < 128 && y >= 0 && y < 64) fb[y][x] = level & 15;\n  return 0;                             // no results for Lua\n}\n\nconst char *script =\n  "for x = 0, 127 do pixel(x, 32, 15) end\\n"\n  "for x = 0, 127, 4 do pixel(x, 20, 4) end\\n";\n\nint main(void)\n{\n  lua_State *L = luaL_newstate();\n  luaL_openlibs(L);\n  // register pixel here\n\n  if (luaL_dostring(L, script)) printf("lua error: %s\\n", lua_tostring(L, -1));\n  show();\n  lua_close(L);\n  return 0;\n}\n',
          check: r => r.stage === 'compile' ? 'It didn\'t compile yet: the console says why.' : !r.frames.length ? 'No frame came out: keep show().' : rowLit(r.frames[0], 32) >= 120 ? true : 'Row 32 is dark: ' + (/lua error/.test(r.stdout) ? r.text[0] : 'is pixel registered?'),
          solution: null },
        { say: `<p>The last piece is the heart of matron: an <b>event queue</b> and a loop that takes one event at a
            time and calls the script. Real matron (<code>weaver.cc</code>) does this for every encoder turn:</p>
            ${pre('void w_handle_enc(const int n, const int delta) {\n    lua_getglobal(lvm, "_norns");\n    lua_getfield(lvm, -1, "enc");\n    lua_remove(lvm, -2);\n    lua_pushinteger(lvm, n);\n    lua_pushinteger(lvm, delta);\n    l_report(lvm, l_docall(lvm, 2, 0));\n}')}
            <p>Lua and C talk through a <b>stack</b>: push the function, push the arguments, then call with
            <code>lua_pcall(L, 2, 0, 0)</code> (2 arguments, 0 results; a non-zero answer means the script failed, and the
            message is on top of the stack). Here the queue is filled by hand; on norns, threads reading the keys and
            encoders fill it.</p>`,
          task: 'Write <code>handle_enc</code>: get the global <code>enc</code>, push n and d, pcall it. Then the loop redraws and shows each frame.',
          code: null,
          check: r => {
            if (r.stage === 'compile') return 'It didn\'t compile yet: the console says why.';
            if (!/lua_pushinteger/.test(code(r))) return 'Push n and d with lua_pushinteger.';
            if (r.frames.length < 3) return `${r.frames.length} frames: one per event, please (the loop calls show after each).`;
            return diff(r.frames[0], r.frames[r.frames.length - 1]) > 0 ? true : 'The frames are all the same: does enc reach the script? ' + (r.text[0] || '');
          },
          solution: null },
      ],
      outro: 'That is matron in miniature: a Lua world, C functions for the hardware, an event queue, a loop. The real one adds threads for the keys, encoders, MIDI, grid, OSC and clocks, all feeding the same queue.' },

    // ------------------------------------------------------------------ 7
    { id: 'system', title: 'the system underneath', minutes: 15, bench: null,
      blurb: 'boot, systemd, SPI and GPIO, JACK, the SD card image',
      steps: [
        { say: `<p><b>Booting.</b> The Pi's firmware loads the Linux kernel and a <b>device tree</b>: a description of what's
            wired where. Overlays add norns' parts (from monome's hardware notes for the original norns):</p>
            <table><tr><td>codec</td><td><code>dtoverlay=monome</code>: the CS4270 as an ALSA sound card, on the I²S pins GPIO 18-21</td></tr>
            <tr><td>OLED</td><td>SPI0 (MOSI GPIO10, SCK GPIO11, CE0 GPIO8) plus RESET GPIO6 and DC GPIO5; an SSD1322 controller</td></tr>
            <tr><td>keys, encoders</td><td>GPIO pins turned into Linux input devices: <code>/dev/input/by-path/platform-keys-event</code>, <code>…knob1-event</code></td></tr></table>
            <p>So matron doesn't poke pins: it reads input events from Linux, and sends pixels to the OLED over SPI
            (today's matron has its own SSD1322 driver, <code>hardware/screen/ssd1322.cc</code>).</p>`,
          quiz: { q: 'How does matron learn that E2 turned?', options: ['it reads GPIO 32 and 33 itself in a loop', 'Linux turns the encoder pins into an input device; matron reads its events', 'SuperCollider tells it'], answer: 1,
            why: 'The device tree tells the kernel "these pins are a rotary encoder"; the kernel does the debouncing and counting, matron reads /dev/input.' } },
        { say: `<p><b>Services.</b> <b>systemd</b> starts programs at boot from small text files called units. These are
            norns' own (from its repository):</p>
            ${pre('# norns-jack.service\n[Service]\nExecStart=/usr/bin/jackd -R -P 95 -d alsa -d hw:sndrpimonome -r 48000 -n 3 -p 128 -S -s\n\n# norns-main.service\n[Unit]\nAfter=norns-jack.service norns-sclang.service\nRequires=norns-jack.service\n[Service]\nRestart=always\nExecStart=/home/we/norns/build/ws-wrapper/ws-wrapper ws://*:5555 /home/we/norns/build/norns/norns')}
            <p>JACK first (audio), then SuperCollider (sclang), then matron + crone; maiden serves the editor; a target,
            <code>norns.target</code>, ties them together. <code>Restart=always</code> brings matron back if it crashes.
            <code>-p 128 -r 48000</code>: JACK moves audio in blocks of 128 frames, 2.7 ms each.
            <code>ws-wrapper</code> lets maiden talk to matron's Lua prompt over a websocket.</p>`,
          quiz: { q: 'Your own tiny matron should start after audio is up and come back if it crashes. Which lines?', options: ['After=norns-jack.service and Restart=always', 'WantedBy=jack and Restart=never', 'ExecStart=jackd'], answer: 0,
            why: 'After= orders the start; Restart=always is the safety net. Add WantedBy=your.target under [Install] to start it at boot.' } },
        { say: `<p><b>The image.</b> norns ships as a disk image: Raspberry Pi OS (Debian) with JACK, SuperCollider, the
            built norns programs, the units above, and the user <code>we</code>, with scripts in <code>~/dust</code>.
            Updates replace the norns programs and Lua files, not the whole system.</p>
            <p>To make your own instrument OS:</p>
            <ul><li><b>Raspberry Pi OS Lite</b>: the easy road. Install packages, copy your program and its unit files,
            enable the target, save the card as an image.</li>
            <li><b>Buildroot</b>: build a tiny Linux from source with only what you need; boots in seconds, harder to change.</li>
            <li>No Linux: a microcontroller with an RTOS (Zephyr on your SP-1) or bare metal (Teletype). Faster to boot,
            no SuperCollider, no wifi editor, everything yours.</li></ul>`,
          quiz: { q: 'Which layer would you change to make norns boot faster with fewer features?', options: ['the Lua script', 'the system image (e.g. Buildroot instead of a full Raspberry Pi OS)', 'the encoders'], answer: 1,
            why: 'Boot time lives in the system layer: fewer services, a smaller image.' } },
      ],
      outro: 'Hardware, drivers, services, matron, script: you have now touched every layer.' },

    // ------------------------------------------------------------------ 8
    { id: 'yours', title: 'sketch your own instrument OS', minutes: 20, bench: 'norns',
      blurb: 'name it, layer it, give it a script API, and write a script for it',
      steps: [
        { say: `<p>Design your own. Answer these in a comment block (a real design doc starts like this):</p>
            <ul><li><b>name</b> and what it's for (a dream sampler? a drone box?)</li>
            <li><b>hardware</b>: which board, which screen, which controls</li>
            <li><b>layers</b>: OS or none, what owns time, what owns sound</li>
            <li><b>script API</b>: the four or five functions a script gets</li></ul>
            <p>An OS's API is a layer too: a friendlier set of words over the ones below. Build yours on top of the
            emulator's: a table of functions that use <code>screen</code> and <code>engine</code> inside, then a script that
            only uses your table.</p>`,
          task: 'Fill in the design comment, give your OS at least three API functions, and write a redraw that only uses them.',
          code: "--[[ my instrument OS\nname:\nfor:\nhardware:\nlayers:\nscript API:\n]]\nengine.name = 'PolyPerc'\n\nlocal os = {}            -- your API\n\nfunction os.dot(x, y, bright)\n  screen.level(bright)\n  screen.rect(x, y, 2, 2)\n  screen.fill()\nend\n\n-- the script, using only os.*\nfunction redraw()\n  screen.clear()\n  os.dot(10, 10, 15)\n  screen.update()\nend\n",
          check: r => {
            if (problem(r)) return problem(r);
            const n = (code(r).match(/function\s+os[.:]\w+/g) || []).length;
            if (n < 3) return `${n} API function${n === 1 ? '' : 's'} in your os table: give it at least three.`;
            if (/name:\s*\n/.test(code(r))) return 'Fill in the design comment (name, for, hardware, layers, script API).';
            return stats(r.screen).lit > 30 ? true : 'Draw something with your API so the screen shows it.';
          },
          solution: "--[[ my instrument OS\nname: lullaby\nfor: a bedside drone box that draws slow weather\nhardware: Pi Zero 2, a 128x64 OLED, two encoders, one key\nlayers: Raspberry Pi OS Lite, a C host owning screen + clock, Lua scripts on top\nscript API: os.clear, os.dot, os.say, os.show, os.tone\n]]\nengine.name = 'PolyPerc'\n\nlocal os = {}\n\nfunction os.clear() screen.clear() end\nfunction os.dot(x, y, bright)\n  screen.level(bright)\n  screen.rect(x, y, 2, 2)\n  screen.fill()\nend\nfunction os.say(x, y, words)\n  screen.level(15)\n  screen.move(x, y)\n  screen.text(words)\nend\nfunction os.show() screen.update() end\nfunction os.tone(hz) engine.hz(hz) end\n\nfunction key(n, z) if z == 1 then os.tone(110 * n) end end\n\nfunction redraw()\n  os.clear()\n  for i = 0, 40 do\n    os.dot((i * 37) % 128, (i * 13) % 50 + 12, i % 15 + 1)\n  end\n  os.say(4, 8, \"lullaby\")\n  os.show()\nend\n" },
      ],
      outro: 'You designed an instrument OS and wrote its first script. Take it to a Pi, or to the SP-1: the layers are the same.' },

    ...deep,
  ],

  playground: { bench: 'norns', lang: 'norns', file: 'mine.lua',
    about: '<p>A norns-script playground on the emulator. Run, then play it with K1-K3 and E1-E3. Save your scripts below; they are plain Lua files, close to what you\'d copy into <code>~/dust/code</code> on a norns.</p>',
    starter: `-- euclidean sequencer: E2 hits, E3 steps, K3 start/stop
engine.name = 'PolyPerc'
musicutil = require 'musicutil'

local k, n, pos, playing = 3, 8, 1, nil
local scale = musicutil.generate_scale(48, 'minor pentatonic', 2)

local function hit(i) return ((i - 1) * k) % n < k end

function init()
  params:add_control("cutoff", "cutoff", controlspec.new(50, 5000, "exp", 0, 900, "Hz"))
  params:set_action("cutoff", function(x) engine.cutoff(x) end)
  params:bang()
  playing = clock.run(play)
end

function play()
  while true do
    clock.sync(1/4)
    if hit(pos) then engine.hz(musicutil.note_num_to_freq(scale[math.random(#scale)])) end
    pos = pos % n + 1
    redraw()
  end
end

function key(i, z)
  if i == 3 and z == 1 then
    if playing then clock.cancel(playing); playing = nil else playing = clock.run(play) end
  end
end

function enc(i, d)
  if i == 1 then params:delta("cutoff", d) end
  if i == 2 then k = util.clamp(k + d, 1, n) end
  if i == 3 then n = util.clamp(n + d, 2, 16); k = math.min(k, n); pos = 1 end
  redraw()
end

function redraw()
  screen.clear()
  local w = math.floor(120 / n)
  for i = 1, n do
    screen.level(i == pos and 15 or (hit(i) and 6 or 1))
    screen.rect(4 + (i - 1) * w, 24, w - 2, 16)
    if hit(i) then screen.fill() else screen.stroke() end
  end
  screen.level(4)
  screen.move(4, 60)
  screen.text(k .. " in " .. n .. (playing and "" or "  stopped"))
  screen.update()
end
` },

  puzzles: [
    { id: 'norns-meter', title: 'a level meter', bench: 'norns', lang: 'norns',
      say: '<p>A bar whose width follows a value from 0 to 100, turned with E2.</p>',
      task: 'Draw a filled bar as wide as <code>level</code> pixels; E2 changes level (clamped 0 to 100).',
      code: 'local level = 20\n\nfunction redraw()\n  screen.clear()\n  screen.update()\nend\n',
      events: [['enc 2 30']],
      check: r => { if (problem(r)) return problem(r); const a = stats(snap(r, 0).screen).lit, b = stats(snap(r, 1).screen).lit; return a > 0 && b > a * 1.8 ? true : 'The bar should grow when E2 turns up 30 (from 20 to 50 wide).'; },
      solution: 'local level = 20\n\nfunction enc(n, d)\n  if n == 2 then level = util.clamp(level + d, 0, 100) redraw() end\nend\n\nfunction redraw()\n  screen.clear()\n  screen.level(15)\n  screen.rect(10, 28, level, 8)\n  screen.fill()\n  screen.update()\nend\n' },
    { id: 'norns-pages', title: 'two pages', bench: 'norns', lang: 'norns',
      say: '<p>Many scripts have pages. K2 flips between a page that says PLAY and one that says EDIT.</p>',
      task: 'Start on PLAY; each K2 press flips the page.',
      code: 'local page = 1\n\nfunction redraw()\n  screen.clear()\n  screen.update()\nend\n',
      events: [['key 2 1', 'key 2 0'], ['key 2 1', 'key 2 0']],
      check: r => { if (problem(r)) return problem(r); return has(r, 0, /play/i) && has(r, 1, /edit/i) && has(r, 2, /play/i) ? true : 'PLAY, then EDIT after one K2, then PLAY again.'; },
      solution: 'local page = 1\n\nfunction key(n, z)\n  if n == 2 and z == 1 then\n    page = page % 2 + 1\n    redraw()\n  end\nend\n\nfunction redraw()\n  screen.clear()\n  screen.level(15)\n  screen.move(10, 32)\n  screen.text(page == 1 and "PLAY" or "EDIT")\n  screen.update()\nend\n' },
    { id: 'norns-three', title: 'three against four', bench: 'norns', lang: 'norns',
      say: '<p>Two clocks in one bar: one plays 3 notes per beat, the other 4.</p>',
      task: 'Two clocks: clock.sync(1/3) playing 330 Hz and clock.sync(1/4) playing 220 Hz.',
      code: "engine.name = 'PolyPerc'\n\nfunction init()\nend\n",
      events: [['tick 2000']],
      check: r => { if (problem(r)) return problem(r); const s = snap(r, 1).sounds, a = s.filter(x => x.hz === 330).length, b = s.filter(x => x.hz === 220).length; return a >= 8 && a <= 10 && b >= 11 && b <= 13 ? true : `In 2 s at 90 BPM: ${a} threes (want 9) and ${b} fours (want 12).`; },
      solution: "engine.name = 'PolyPerc'\n\nfunction init()\n  clock.run(function() while true do clock.sync(1/3) engine.hz(330) end end)\n  clock.run(function() while true do clock.sync(1/4) engine.hz(220) end end)\nend\n" },
  ],

  tests: [
    { name: 'a script starts, draws and answers an encoder', run: async ww => {
      const s = new Session(ww.api);
      const r = await runScript(s, 'local x = 1\nfunction enc(n, d) x = x + d redraw() end\nfunction redraw() screen.clear() screen.move(0, 10) screen.text("x" .. x) screen.update() end', { events: [['enc 1 4']] });
      await s.stop();
      return r.ok && r.snaps[0].texts[0] === 'x1' && r.snaps[1].texts[0] === 'x5' ? true : JSON.stringify({ e: r.error, t: (r.snaps || []).map(x => x.texts) });
    } },
    { name: 'errors in a script point at its line', run: async ww => {
      const s = new Session(ww.api);
      const r = await runScript(s, 'function init()\n  nothere()\nend');
      await s.stop();
      return r.line === 2 && /nothere/.test(r.error) ? true : r.line + ' ' + r.error;
    } },
  ],

  links: [['norns docs', 'https://monome.org/docs/norns/'], ['norns studies', 'https://monome.org/docs/norns/studies/'], ['norns source (matron, crone)', 'https://github.com/monome/norns'],
    ['norns-image (systemd units, hardware notes)', 'https://github.com/monome/norns-image'], ['Lua C API (5.1)', 'https://www.lua.org/manual/5.1/manual.html#3'], ['Buildroot', 'https://buildroot.org/']],
};

// ---- the matron lesson's C, kept here so starter and solution share their parts
const HEAD = '#include <stdio.h>\n#include <lua.h>\n#include <lauxlib.h>\n#include <lualib.h>\n\nstatic unsigned char fb[64][128];      // the screen: 64 rows of 128 levels (0..15)\n\nstatic void show(void)                 // print the frame: the bench draws it\n{\n  printf("frame\\n");\n  for (int y = 0; y < 64; y++) {\n    for (int x = 0; x < 128; x++) putchar("0123456789abcdef"[fb[y][x] & 15]);\n    putchar(\'\\n\');\n  }\n}\n\nstatic int l_pixel(lua_State *L)       // pixel(x, y, level)\n{\n  int x = luaL_checkinteger(L, 1), y = luaL_checkinteger(L, 2), level = luaL_checkinteger(L, 3);\n  if (x >= 0 && x < 128 && y >= 0 && y < 64) fb[y][x] = level & 15;\n  return 0;\n}\n\nstatic int l_clear(lua_State *L)       // clear()\n{\n  for (int y = 0; y < 64; y++) for (int x = 0; x < 128; x++) fb[y][x] = 0;\n  return 0;\n}\n\n';
const SCRIPT = 'const char *script =\n  "local x = 20\\n"\n  "function enc(n, d) x = x + d * 8 end\\n"\n  "function redraw()\\n"\n  "  clear()\\n"\n  "  for y = 0, 63 do pixel(x, y, 15) pixel(x + 1, y, 6) end\\n"\n  "end\\n";\n\n';
const QUEUE = 'enum { KEY, ENC };\ntypedef struct { int type, n, v; } event;\nstatic event queue[16];\nstatic int head = 0, tail = 0;\nstatic void push(int type, int n, int v) { queue[tail++ % 16] = (event){ type, n, v }; }\n\nstatic void call_redraw(lua_State *L)\n{\n  lua_getglobal(L, "redraw");\n  if (lua_pcall(L, 0, 0, 0)) printf("lua error: %s\\n", lua_tostring(L, -1));\n}\n\n';
const HANDLE_TODO = 'static void handle_enc(lua_State *L, int n, int d)\n{\n  // get the global enc, push n and d, call it with lua_pcall(L, 2, 0, 0)\n}\n\n';
const HANDLE = 'static void handle_enc(lua_State *L, int n, int d)\n{\n  lua_getglobal(L, "enc");\n  lua_pushinteger(L, n);\n  lua_pushinteger(L, d);\n  if (lua_pcall(L, 2, 0, 0)) printf("lua error: %s\\n", lua_tostring(L, -1));\n}\n\n';
const MAIN = 'int main(void)\n{\n  lua_State *L = luaL_newstate();\n  luaL_openlibs(L);\n  lua_register(L, "pixel", l_pixel);\n  lua_register(L, "clear", l_clear);\n  if (luaL_dostring(L, script)) printf("lua error: %s\\n", lua_tostring(L, -1));\n\n  // pretend someone turns E2 three times, one click each\n  push(ENC, 2, 1); push(ENC, 2, 1); push(ENC, 2, 1);\n\n  call_redraw(L); show();\n  while (head < tail) {                 // the event loop: one event at a time\n    event e = queue[head++ % 16];\n    if (e.type == ENC) handle_enc(L, e.n, e.v);\n    call_redraw(L);\n    show();\n  }\n  lua_close(L);\n  return 0;\n}\n';
{
  const steps = TRACK.lessons.find(l => l.id === 'matron').steps;
  const s2 = steps[1];
  s2.solution = s2.code.replace('  // register pixel here\n', '  lua_register(L, "pixel", l_pixel);\n');
  steps[2].code = HEAD + SCRIPT + QUEUE + HANDLE_TODO + MAIN;
  steps[2].solution = HEAD + SCRIPT + QUEUE + HANDLE + MAIN;
}
export default TRACK;
