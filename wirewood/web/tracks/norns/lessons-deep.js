// norns, the deep chapter: engines, grid and MIDI, clocks, saving, a finished script.
// Every check runs the script on the emulator and reads what came out: notes, grid lights,
// MIDI bytes, files on the pretend card.
import { pre } from '../lua/lang.js';

const L = (...l) => l.join('\n') + '\n';
const problem = r => r.error ? 'The script stopped with a problem: ' + r.error : null;
const snap = (r, i) => (r.snaps || [])[i] || { sounds: [], midi: [], prints: [], grid: [], params: {}, files: {}, frames: 0, texts: [] };
/** engine notes only (MIDI notes also show up in sounds) */
const notes = list => (list || []).filter(s => s.midi === undefined);
const lit = (r, i, x, y) => (snap(r, i).grid[(y - 1) * 16 + x - 1] || 0);
const check = f => r => problem(r) || f(r);
const near = (a, b, t = 1) => Math.abs(a - b) <= t;
const step = (say, task, code, solution, f, hints, more = {}) => ({ say, task, code, solution, check: check(f), hints, ...more });
/** note-ons and note-offs still unmatched in a run of MIDI messages */
const hanging = list => {
  const on = new Set(); let count = 0;
  for (const [s, n, v] of list) {
    if ((s & 0xf0) === 0x90 && v > 0) { if (on.has(n)) count++; on.add(n); }
    else if ((s & 0xf0) === 0x80 || (s & 0xf0) === 0x90) on.delete(n);
  }
  return count + on.size;
};

// ------------------------------------------------------------------ engines
const E1 = L("engine.name = 'PolyPerc'", '', 'function key(n, z)', '  if n == 3 and z == 1 then',
  '    -- shape the sound: release 2, cutoff 400', '    engine.hz(110)', '  end', 'end');
const E1S = E1.replace('    -- shape the sound: release 2, cutoff 400', '    engine.release(2)\n    engine.cutoff(400)');
const E2 = L("engine.name = 'PolyPerc'", '', 'local function pluck()', '  engine.hz(660)', '  engine.release(0.1)', 'end', '',
  'local function pad()', '  engine.hz(110)', '  engine.release(3)', 'end', '',
  'function key(n, z)', '  if z == 0 then return end', '  if n == 2 then pluck() end', '  if n == 3 then pad() end', 'end');
const E2S = E2.replace('  engine.hz(660)\n  engine.release(0.1)', '  engine.release(0.1)\n  engine.hz(660)')
  .replace('  engine.hz(110)\n  engine.release(3)', '  engine.release(3)\n  engine.hz(110)');
const E3 = L("engine.name = 'PolyPerc'", '', '-- OSC strings end in a zero byte and fill', '-- a multiple of 4 bytes',
  'local function pad(s)', '  return s', 'end', '', 'function init()',
  '  local head = pad("/command/hz") .. pad(",f")', '  print(#head)', '  engine.hz(440)', 'end');
const E3S = E3.replace('  return s\n', '  return s .. string.rep("\\0", 4 - #s % 4)\n');

// ------------------------------------------------------------------ grid and MIDI
const G1 = L('local g = grid.connect()', 'local on = {}          -- on[x] is true when step x is on', '',
  'local function draw()', '  g:all(0)', '  for x = 1, 16 do', '    if on[x] then g:led(x, 1, 12) end', '  end',
  '  g:refresh()', 'end', '', 'g.key = function(x, y, z)', '  -- a press on row 1 flips that step', 'end');
const G1S = G1.replace('  -- a press on row 1 flips that step', '  if y == 1 and z == 1 then\n    on[x] = not on[x]\n    draw()\n  end');
const G2 = L("engine.name = 'PolyPerc'", "musicutil = require 'musicutil'", 'local g = grid.connect()', '',
  '-- bottom left is note 48; right is up a semitone,', '-- a row higher is up 5 (like strings in fourths)',
  'local function note_at(x, y)', '  return 48', 'end', '', 'g.key = function(x, y, z)',
  '  engine.hz(musicutil.note_num_to_freq(note_at(x, y)))', 'end');
const G2S = G2.replace('  return 48\n', '  return 48 + (x - 1) + (8 - y) * 5\n')
  .replace('  engine.hz(musicutil.note_num_to_freq(note_at(x, y)))', '  if z == 1 then\n    engine.hz(musicutil.note_num_to_freq(note_at(x, y)))\n  end');
const G3 = L("engine.name = 'PolyPerc'", "musicutil = require 'musicutil'", 'local m = midi.connect(1)', '',
  'm.event = function(data)', '  local msg = midi.to_msg(data)', '  -- only note_on should sound, louder when hit harder',
  '  engine.hz(musicutil.note_num_to_freq(msg.note))', 'end');
const G3S = G3.replace('  engine.hz(musicutil.note_num_to_freq(msg.note))', '  if msg.type == "note_on" then\n    engine.amp(msg.vel / 127)\n    engine.hz(musicutil.note_num_to_freq(msg.note))\n  end');
const G4 = L('local m = midi.connect(1)', 'local scale = { 60, 63, 67, 70 }', '', 'function init()',
  '  clock.run(function()', '    local i = 1', '    while true do', '      clock.sync(1/2)', '      local note = scale[i]',
  '      m:note_on(note, 90)', '      i = i % #scale + 1', '    end', '  end)', 'end');
const G4S = G4.replace('      m:note_on(note, 90)\n', '      m:note_on(note, 90)\n      clock.sync(1/4)\n      m:note_off(note)\n');

// ------------------------------------------------------------------ clocks
const C1 = L("engine.name = 'PolyPerc'", '', 'function init()', '  clock.run(function()', '    while true do',
  '      clock.sleep(60 / 90 / 2)     -- an eighth note at 90 BPM', '      engine.hz(220)', '    end', '  end)', 'end');
const C1S = C1.replace('clock.sleep(60 / 90 / 2)     -- an eighth note at 90 BPM', 'clock.sync(1/2)');
const C2 = L("engine.name = 'PolyPerc'", '', 'local function hit(hz)', '  engine.hz(hz)',
  '  -- where in the beat are we? 0.00 is on it', '  print(string.format("%.2f", clock.get_beats() % 1))', 'end', '',
  'function init()', '  clock.run(function()', '    while true do', '      clock.sync(1)', '      hit(220)',
  '      clock.sync(1/2)          -- straight: swing it', '      hit(330)', '    end', '  end)', 'end');
const C2S = C2.replace('clock.sync(1/2)          -- straight: swing it', 'clock.sync(1, 2/3)');
const C3 = L("engine.name = 'PolyPerc'", 'local notes = { 220, 275, 330, 440 }', 'local pos, id = 1, nil', '',
  'local function play()', '  while true do', '    clock.sync(1/2)', '    engine.hz(notes[pos])',
  '    pos = pos % #notes + 1', '  end', 'end', '', 'function clock.transport.start()', '  id = clock.run(play)', 'end', '',
  'function clock.transport.stop()', 'end', '', '-- K2 and K3 stand in for a DAW or drum machine',
  'function key(n, z)', '  if z == 0 then return end', '  if n == 2 then clock.internal.start() end',
  '  if n == 3 then clock.internal.stop() end', 'end');
const C3S = C3.replace('function clock.transport.start()\n  id = clock.run(play)', 'function clock.transport.start()\n  if id then clock.cancel(id) end\n  pos = 1\n  id = clock.run(play)')
  .replace('function clock.transport.stop()\n', 'function clock.transport.stop()\n  if id then clock.cancel(id) end\n  id = nil\n');

// ------------------------------------------------------------------ saving
const P1 = L('function init()', '  params:add_number("root", "root note", 24, 72, 48)', 'end', '',
  'function enc(n, d)', '  if n == 3 then params:delta("root", d) end', 'end', '', 'function key(n, z)',
  '  if z == 0 then return end', '  -- K2 saves preset 1, K3 loads it', 'end');
const P1S = P1.replace('  -- K2 saves preset 1, K3 loads it', '  if n == 2 then params:write(1) end\n  if n == 3 then params:read(1) end');
const P2 = L("engine.name = 'PolyPerc'", '', 'function init()', '  params:add_control("cutoff", "cutoff",',
  '    controlspec.new(50, 5000, "exp", 0, 300, "Hz"))', '  params:set_action("cutoff",', '    function(x) engine.cutoff(x) end)',
  '  -- the engine has not heard the value yet', 'end', '', 'function key(n, z)', '  if n == 3 and z == 1 then engine.hz(110) end', 'end');
const P2S = P2.replace('  -- the engine has not heard the value yet', '  params:bang()');
const PAT = ['local g = grid.connect()', 'local steps = {}       -- steps[x] = true or false', '',
  'local function draw()', '  g:all(0)', '  for x = 1, 16 do', '    if steps[x] then g:led(x, 1, 12) end', '  end', '  g:refresh()', 'end', '',
  'g.key = function(x, y, z)', '  if y == 1 and z == 1 then', '    steps[x] = not steps[x]', '    draw()', '  end', 'end', ''];
const P3 = L(...PAT, 'local function file()', '  return norns.state.data .. "pattern.data"', 'end', '',
  'function init()', '  -- load the saved pattern, if there is one, and draw', 'end', '',
  'function cleanup()', '  -- save the pattern', 'end');
const P3S = P3.replace('  -- load the saved pattern, if there is one, and draw', '  if util.file_exists(file()) then\n    steps = tab.load(file())\n  end\n  draw()')
  .replace('  -- save the pattern', '  util.make_dir(norns.state.data)\n  tab.save(steps, file())');

// ------------------------------------------------------------------ a finished script
const LIBT = L('local Seq = {}', 'Seq.__index = Seq', '', 'function Seq.new(length)',
  '  return setmetatable({ length = length, pos = 0,', '    on = {} }, Seq)', 'end', '',
  'function Seq:toggle(x)', '  self.on[x] = not self.on[x]', 'end', '', '-- move to the next step (1 to length, then 1 again)',
  '-- and say whether that step is on, as true or false', 'function Seq:advance()', 'end', '', 'return Seq');
const LIBS = LIBT.replace('function Seq:advance()\n', 'function Seq:advance()\n  self.pos = self.pos % self.length + 1\n  return self.on[self.pos] == true\n');
const LIBMAIN = L("local Seq = include('lib/seq')", 'local s = Seq.new(4)', 's:toggle(1)', 's:toggle(3)', 's:toggle(4)', 's:toggle(4)',
  'local out = {}', 'for i = 1, 6 do out[i] = tostring(s:advance()) end', 'print(table.concat(out, " "))');
const D1 = L('local g = grid.connect()', 'local count = 0', 'local dirty = true', '', 'g.key = function(x, y, z)',
  '  if z == 1 then', '    count = count + 1', '  end', 'end', '', 'function redraw()', '  screen.clear()', '  screen.move(10, 32)',
  '  screen.text("presses " .. count)', '  screen.update()', 'end', '', 'function init()', '  -- 15 times a second, redraw if something changed',
  '  local m = metro.init(function()', '    redraw()', '  end, 1/15)', '  m:start()', 'end');
const D1S = D1.replace('    count = count + 1\n', '    count = count + 1\n    dirty = true\n')
  .replace('  local m = metro.init(function()\n    redraw()\n', '  local m = metro.init(function()\n    if dirty then\n      redraw()\n      dirty = false\n    end\n');
const N1 = L('local m = midi.connect(1)', 'local held = nil       -- the note that is sounding', '', 'local function release()',
  '  if held then', '    m:note_off(held)', '    held = nil', '  end', 'end', '', 'function init()', '  clock.run(function()',
  '    local n = 60', '    while true do', '      clock.sync(1)', '      release()', '      m:note_on(n, 90)', '      held = n',
  '      n = n == 72 and 60 or n + 1', '    end', '  end)', 'end', '', 'function cleanup()', 'end');
const N1S = N1.replace('function cleanup()\n', 'function cleanup()\n  release()\n');
const CAP = L("engine.name = 'PolyPerc'", "musicutil = require 'musicutil'", 'local g = grid.connect()', 'local m = midi.connect(1)', '',
  'local steps = {}       -- steps[x] = true or false', 'local pos, id, held = 0, nil, nil', '',
  'local function file()', '  return norns.state.data .. "pattern.data"', 'end', '',
  'local function draw()', '  -- steps at level 8, the playing step at 15', 'end', '',
  'local function release()', '  if held then m:note_off(held) held = nil end', 'end', '',
  'local function play()', '  while true do', '    clock.sync(1/4)', '    -- release, move on 1..16; if the step is on,',
  '    -- sound params:get("root") on engine and MIDI', '    draw()', '  end', 'end', '',
  'g.key = function(x, y, z)', '  -- row 1 flips steps', 'end', '',
  'function key(n, z)', '  -- K2 starts, K2 again stops (and releases)', 'end', '',
  'function init()', '  params:add_number("root", "root note", 24, 72, 48)', '  -- load the pattern', 'end', '',
  'function cleanup()', '  -- release, save the pattern', 'end');
const CAPS = CAP.replace('  -- steps at level 8, the playing step at 15\n', '  g:all(0)\n  for x = 1, 16 do\n    if steps[x] then g:led(x, 1, 8) end\n  end\n  if id and pos > 0 then g:led(pos, 1, 15) end\n  g:refresh()\n')
  .replace('    -- release, move on 1..16; if the step is on,\n    -- sound params:get("root") on engine and MIDI\n',
    '    release()\n    pos = pos % 16 + 1\n    if steps[pos] then\n      local note = params:get("root")\n      engine.hz(musicutil.note_num_to_freq(note))\n      m:note_on(note, 90)\n      held = note\n    end\n')
  .replace('  -- row 1 flips steps', '  if y == 1 and z == 1 then\n    steps[x] = not steps[x]\n    draw()\n  end')
  .replace('  -- K2 starts, K2 again stops (and releases)', '  if n == 2 and z == 1 then\n    if id then\n      clock.cancel(id)\n      id = nil\n      release()\n    else\n      pos = 0\n      id = clock.run(play)\n    end\n    draw()\n  end')
  .replace('  -- load the pattern', '  if util.file_exists(file()) then\n    steps = tab.load(file())\n  end\n  draw()')
  .replace('  -- release, save the pattern', '  release()\n  util.make_dir(norns.state.data)\n  tab.save(steps, file())');

export default [
  { id: 'engines', title: 'engines: the other side of the wire', minutes: 20, bench: 'norns',
    chapter: 'instruments that hold up', chapterNote: 'engines, hands, time, memory and a finished script',
    blurb: 'commands, their order, the message that carries them',
    steps: [
      step(`<p>Lua on norns does not make sound. A separate program, <b>SuperCollider</b>, does. It loads one
        <b>engine</b> at a time, and an engine offers <b>commands</b> your script may call. PolyPerc's include
        <code>hz</code> (play a note), <code>release</code> (seconds) and <code>cutoff</code> (the filter, in Hz).</p>`,
        'Make K3 a long dull note: set release to 2 and cutoff to 400 before <code>hz</code>.', E1, E1S,
        r => { const n = notes(snap(r, 1).sounds)[0];
          if (!n) return 'K3 played nothing: keep engine.hz(110).';
          return n.release === 2 && n.cutoff === 400 ? true : `The note went out with release ${n.release} and cutoff ${n.cutoff}.`; },
        ['<code>engine.release(2)</code> and <code>engine.cutoff(400)</code>.'], { events: [['key 3 1', 'key 3 0']] }),
      step(`<p><b>Bug hunt.</b> K2 should be a short pluck and K3 a long pad. Press K3, then K2, then K3, and the
        lengths come out wrong. PolyPerc reads its settings <em>at the moment a note starts</em>.</p>`,
        'Fix both functions so each note gets its own length.', E2, E2S,
        r => { const a = notes(snap(r, 1).sounds)[0], b = notes(snap(r, 2).sounds)[0], c = notes(snap(r, 3).sounds)[0];
          if (!a || !b || !c) return 'Each key press should play one note.';
          return a.release === 3 && b.release === 0.1 && c.release === 3 ? true
            : `Pad, pluck, pad went out with release ${a.release}, ${b.release}, ${c.release}.`; },
        ['A command that arrives after <code>hz</code> only changes the next note.'],
        { events: [['key 3 1', 'key 3 0'], ['key 2 1', 'key 2 0'], ['key 3 1', 'key 3 0']] }),
      step(`<p>How does a call cross to the other program? As an <b>OSC message</b>, a small packet: a path
        (<code>/command/hz</code>), a type string (<code>,f</code> means one float), then the float as 4 bytes.
        Each string ends with at least one zero byte and is padded to a multiple of 4. Open the wire list
        under the screen to see the real bytes.</p>`,
        'Write <code>pad</code>. The script prints the length of path plus types: with the 4 bytes of the float it should equal the message on the wire.', E3, E3S,
        r => { const said = +r.prints[0], m = (r.osc || [])[0];
          if (!m) return 'No message went out: keep engine.hz(440).';
          return said + 4 === m.bytes.length ? true : `You printed ${r.prints[0]}; the message on the wire is ${m.bytes.length} bytes, 4 of them the float.`; },
        ['<code>s .. string.rep("\\0", 4 - #s % 4)</code>. A string of length 4 still needs its zero, so it grows to 8.']),
      { say: `<p>On a real norns an engine is a SuperCollider class that extends <code>CroneEngine</code> and lists its
        commands with <code>addCommand(name, types, function)</code>. A script can carry its own engine file in its
        <code>lib</code> folder; norns needs a restart to notice a new one. This emulator only has a PolyPerc-like
        voice.</p>`,
        quiz: { q: 'Your script wants a filter that sweeps smoothly, 48 000 values a second. Where does that code belong?',
          options: ['in a Lua metro running as fast as it can', 'in the engine, with Lua only sending the sweep\'s settings', 'in redraw()'], answer: 1,
          why: 'Audio-rate work lives on the audio side. Lua sends a few messages; the engine does the sample-by-sample work.',
          wrong: { 0: 'Each step would be a separate message from a script that also draws and reads keys. You would hear stairs.', 2: 'redraw draws the screen. It runs a few times a second at most.' } } },
    ],
    outro: 'The script decides, the engine sounds, a message goes between them.' },

  { id: 'grid-midi', title: 'grid and MIDI: other hands', minutes: 20, bench: 'norns',
    blurb: 'lights and presses, notes in, notes out, and the note that never stops',
    steps: [
      step(`<p>A <b>grid</b> is a box of 128 buttons that light up. <code>grid.connect()</code> gives you a handle;
        its <code>key</code> function hears presses (x, y, and z: 1 down, 0 up). Lights are yours to set with
        <code>g:led(x, y, level)</code>, 0 to 15, and nothing shows until <code>g:refresh()</code>. Click the grid
        under the screen.</p>`,
        'Make a press on row 1 switch that step on or off.', G1, G1S,
        r => { if (!lit(r, 1, 3, 1)) return 'I pressed step 3 and let go: it should be lit.';
          if (lit(r, 1, 3, 2) || lit(r, 1, 5, 2)) return 'Only row 1 holds steps.';
          return lit(r, 2, 3, 1) ? 'A second press on step 3 should switch it off.' : true; },
        ['Act only when <code>z == 1</code> and <code>y == 1</code>, or the release flips it back.'],
        { events: [['gkey 3 1 1', 'gkey 3 1 0'], ['gkey 3 1 1', 'gkey 3 1 0', 'gkey 5 2 1', 'gkey 5 2 0']] }),
      step(`<p>A grid can be an instrument. Give each button a note from its position, and decide what a release
        does.</p>`,
        'Bottom left (x 1, y 8) is note 48. One button right adds 1; one row up adds 5. Play on press only.', G2, G2S,
        r => { const n = notes(r.sounds);
          if (n.length !== 2) return `Two buttons were pressed and released; I heard ${n.length} notes.`;
          const want = [130.81, 185]; 
          return near(n[0].hz, want[0]) && near(n[1].hz, want[1]) ? true : `I heard ${n[0].hz.toFixed(0)} and ${n[1].hz.toFixed(0)} Hz, wanted 131 and 185.`; },
        ['y counts from the top, so rows above the bottom are <code>8 - y</code>.'],
        { events: [['gkey 1 8 1', 'gkey 1 8 0', 'gkey 2 7 1', 'gkey 2 7 0']] }),
      step(`<p>MIDI arrives as raw bytes; <code>midi.to_msg</code> turns them into a table with a
        <code>type</code>, <code>note</code> and <code>vel</code>. Keyboards send a message when a key goes down
        <em>and</em> when it comes up. <b>Bug hunt:</b> this script plays twice per key.</p>`,
        'Sound only <code>note_on</code>, and set <code>engine.amp</code> from the velocity (vel / 127).', G3, G3S,
        r => { const n = notes(r.sounds);
          if (n.length !== 2) return `Two keys were played (with releases and a knob turn); I heard ${n.length} notes.`;
          return n[0].amp < n[1].amp ? true : `The soft key (vel 30) had amp ${n[0].amp}, the hard one (vel 120) ${n[1].amp}.`; },
        ['<code>if msg.type == "note_on" then</code>. to_msg already calls a note_on with velocity 0 a note_off.'],
        { events: [['midiin 144 60 30', 'midiin 144 60 0', 'midiin 176 1 64', 'midiin 144 67 120', 'midiin 128 67 0']] }),
      step(`<p>Sending is the reverse: <code>m:note_on(note, vel)</code> and <code>m:note_off(note)</code>. A synth
        holds a note until it is told to stop. A missing note_off is a <b>hanging note</b>, and you find it by
        reading the wire: an on with no off.</p>`,
        'Let each note last a quarter beat, then send its note_off.', G4, G4S,
        r => { const w = r.midi || [], on = w.filter(b => (b[0] & 0xf0) === 0x90 && b[2] > 0).length;
          if (on < 4) return `Only ${on} notes in two seconds; keep one every half beat.`;
          const h = hanging(w);
          return h <= 1 ? true : `${on} note_ons on the wire and ${h} of them never got an off.`; },
        ['After note_on: <code>clock.sync(1/4)</code>, then <code>m:note_off(note)</code>.'], { events: [['tick 2000']] }),
    ],
    outro: 'Every on needs an off, and every light needs a refresh.' },

  { id: 'tempo', title: 'clocks that stay together', minutes: 20, bench: 'norns',
    blurb: 'sleep against sync, swing, start and stop from outside',
    steps: [
      step(`<p><code>clock.sleep(s)</code> waits a number of <b>seconds</b>. <code>clock.sync(b)</code> waits for the
        next multiple of b <b>beats</b> of the shared clock. <b>Bug hunt:</b> this script was right at 90 BPM.
        The check turns the tempo to 180.</p>`,
        'Make it play eighth notes at whatever the tempo is.', C1, C1S,
        r => { const n = notes(snap(r, 2).sounds).length;
          return n >= 11 && n <= 13 ? true : `At 180 BPM two seconds hold 12 eighths; I heard ${n}.`; },
        ['An eighth note is half a beat: <code>clock.sync(1/2)</code>.'], { events: [['param clock_tempo 180'], ['tick 2000']] }),
      step(`<p><b>Swing</b> plays the second eighth of each beat late. A second argument moves the target:
        <code>clock.sync(1, 2/3)</code> waits for the point two thirds of the way through a beat. The script
        prints where in the beat each note lands.</p>`,
        'Swing it: the second note should land at 0.67 of the beat.', C2, C2S,
        r => { const p = r.prints.slice(0, 6);
          return p.length >= 4 && p.every((v, i) => v === (i % 2 ? '0.67' : '0.00')) ? true : `The notes landed at ${p.join(', ') || 'nothing yet'}.`; },
        ['Only the second sync changes.'], { events: [['tick 3000']] }),
      step(`<p>A DAW or drum machine can tell norns to start and stop. norns then calls
        <code>clock.transport.start</code> and <code>clock.transport.stop</code>. <b>Bug hunt:</b> stop does nothing,
        and a second start stacks a second sequencer on the first.</p>`,
        'Stop must silence it. Start must give exactly one sequencer, from the first note.', C3, C3S,
        r => { const a = notes(snap(r, 1).sounds), b = notes(snap(r, 2).sounds), c = notes(snap(r, 3).sounds);
          if (a.length < 2) return 'After K2 nothing played.';
          if (b.length > a.length + 1) return `After a second start: ${b.length} notes where one sequencer gives ${a.length}.`;
          if (c.length) return `After stop I still heard ${c.length} notes.`;
          return near(b[0] && b[0].hz, 220) ? true : 'A start should begin again at the first note (220 Hz).'; },
        ['Cancel the old id before making a new one, and set <code>pos = 1</code>.'],
        { events: [['key 2 1', 'key 2 0', 'tick 2000'], ['key 2 1', 'key 2 0', 'tick 2000'], ['key 3 1', 'key 3 0', 'tick 1000']] }),
      { say: `<p>Both calls have their place.</p>`,
        quiz: { q: 'Which job is <code>clock.sleep</code> right for, and <code>clock.sync</code> wrong for?',
          options: ['a bass line that follows the DAW', 'noticing that K1 has been held for one second', 'an arpeggio in triplets'], answer: 1,
          why: 'A hold time is about fingers, measured in seconds. It should not get shorter when the music speeds up.',
          wrong: { 0: 'Following the DAW is exactly what beats and sync are for.', 2: 'Triplets are a division of the beat: clock.sync(1/3).' } } },
    ],
    outro: 'Seconds for people, beats for music.' },

  { id: 'memory', title: 'saving: presets and patterns', minutes: 20, bench: 'norns',
    blurb: 'params:write and read, bang, your own files, cleanup',
    steps: [
      step(`<p>norns can write every param to a <b>preset</b> file (a PSET) and read it back.
        <code>params:write(1)</code> saves number 1; <code>params:read(1)</code> loads it and runs each action.
        Files appear under the screen.</p>`,
        'K2 saves preset 1, K3 loads it.', P1, P1S,
        r => { if (!Object.keys(snap(r, 2).files).some(f => f.endsWith('.pset'))) return 'After K2 there is no .pset file.';
          const v = snap(r, 4).params.root;
          return v && v.text === '55' ? true : `Saved at 55, turned to 60, loaded: root is ${v && v.text}.`; },
        ['<code>params:write(1)</code> and <code>params:read(1)</code>.'],
        { events: [['enc 3 7'], ['key 2 1', 'key 2 0'], ['enc 3 5'], ['key 3 1', 'key 3 0']] }),
      step(`<p><b>Bug hunt.</b> The menu says cutoff 300, but the first note is brighter. Adding a param stores a
        value; its action only runs when the value changes, or when you <code>bang</code> it.</p>`,
        'Make the engine hear every param at the end of init.', P2, P2S,
        r => { const n = notes(r.sounds)[0];
          if (!n) return 'K3 played nothing.';
          return n.cutoff === 300 ? true : `The note went out with cutoff ${n.cutoff}; the param says 300.`; },
        ['<code>params:bang()</code>.'], { events: [['key 3 1', 'key 3 0']] }),
      step(`<p>A pattern of steps is not a param, so no PSET holds it. Write it yourself:
        <code>tab.save(table, path)</code> and <code>tab.load(path)</code>, in your script's own folder,
        <code>norns.state.data</code>. norns calls <code>cleanup()</code> when you leave the script.</p>`,
        'Save in cleanup, load in init. The check taps two steps, restarts the script and looks at the grid.', P3, P3S,
        r => { if (!lit(r, 1, 2, 1) || !lit(r, 1, 7, 1)) return 'Steps 2 and 7 should light when pressed.';
          return lit(r, 2, 2, 1) && lit(r, 2, 7, 1) && !lit(r, 2, 3, 1) ? true : 'After the restart the grid does not show steps 2 and 7.'; },
        ['Check <code>util.file_exists</code> before loading, and call <code>draw()</code> after.'],
        { events: [['gkey 2 1 1', 'gkey 2 1 0', 'gkey 7 1 1', 'gkey 7 1 0'], ['restart']] }),
      { say: `<p>Saving in cleanup is convenient, and it has a way of failing: cleanup only runs if the script is
        left in an orderly way.</p>`,
        quiz: { q: 'A player loses power mid-set. What happens to a pattern saved only in cleanup?',
          options: ['it is safe: the grid remembers it', 'the edits since the script started are lost', 'norns saves every table by itself'], answer: 1,
          why: 'cleanup never ran. If edits are precious, also save on a key press or a while after the last change.',
          wrong: { 0: 'The grid only holds lights. It has no idea what they mean.', 2: 'Nothing saves your tables unless your code does.' } } },
    ],
    outro: 'Params for settings, your own file for the rest.' },

  { id: 'finished', title: 'a script you could give away', minutes: 35, bench: 'norns',
    blurb: 'a library, a calm screen, a clean exit, the whole instrument',
    steps: [
      step(`<p>When a script grows, move a part into <code>lib/</code> and fetch it with
        <code>include('lib/seq')</code>. The file ends by returning a table. The editor holds that library; a small
        test script uses it.</p>`,
        'Write <code>Seq:advance</code>: move on one step (wrapping) and return true or false.', LIBT, LIBS,
        r => r.prints[0] === 'true false true false true false' ? true : `The test printed "${r.prints[0] || 'nothing'}"; wanted "true false true false true false".`,
        ['<code>self.pos = self.pos % self.length + 1</code>, then <code>return self.on[self.pos] == true</code>.'],
        { as: 'lib/seq.lua', main: LIBMAIN }),
      step(`<p>Drawing on every event wastes time, and drawing on a timer wastes it when nothing changed. The usual
        cure is a <b>dirty flag</b>: events set it, a timer redraws only when it is set.</p>`,
        'Redraw only when dirty, and mark dirty on each press.', D1, D1S,
        r => { const a = snap(r, 1).frames, b = snap(r, 2).frames, c = snap(r, 3).frames;
          if (b - a > 1) return `Nothing changed for a second and the screen was redrawn ${b - a} times.`;
          return snap(r, 3).texts.includes('presses 1') && c > b ? true : 'After a press the screen should say presses 1.'; },
        ['<code>if dirty then redraw() dirty = false end</code>.'],
        { events: [['tick 200'], ['tick 1000'], ['gkey 1 1 1', 'gkey 1 1 0', 'tick 200']] }),
      step(`<p><b>Bug hunt.</b> Leave this script for another one while it plays and the synth keeps droning. The next
        script cannot know which note you left on.</p>`,
        'Make <code>cleanup</code> leave nothing sounding.', N1, N1S,
        r => { const w = snap(r, 1).midi.concat(snap(r, 2).midi), h = hanging(w);
          return !h ? true : 'After leaving the script a note was still on when the next one began.'; },
        ['There is already a function that sends the off.'], { events: [['tick 1500'], ['restart']] }),
      step(`<p><b>Capstone.</b> A 16-step sequencer you could hand to someone: grid steps and playhead, engine and
        MIDI out, K2 to start and stop, a root note param, and a pattern that survives a restart.</p>`,
        'Fill the five gaps. The check taps steps 1 and 3, runs it, stops it and restarts the script.', CAP, CAPS,
        r => { const off = snap(r, 1), run = snap(r, 2), stop = snap(r, 3), again = snap(r, 4);
          if (!lit(r, 1, 1, 1) || !lit(r, 1, 3, 1)) return 'Pressed steps 1 and 3 should light.';
          if (off.sounds.length) return 'Nothing should play before K2.';
          const n = notes(run.sounds);
          if (!n.length) return 'After K2 I heard nothing from the engine.';
          if (!near(n[0].hz, 130.81)) return `The first note was ${n[0].hz.toFixed(0)} Hz; root 48 is 131 Hz.`;
          if (n.length < 2 || n.length > 4) return `In one pass and a bit I heard ${n.length} notes for two lit steps.`;
          const on = run.midi.filter(b => (b[0] & 0xf0) === 0x90 && b[2] > 0);
          if (on.length !== n.length) return `${n.length} engine notes but ${on.length} MIDI notes.`;
          if (hanging(run.midi.concat(stop.midi))) return 'A MIDI note was left on after stopping.';
          if (notes(stop.sounds).length) return 'It kept playing after the second K2.';
          return lit(r, 4, 1, 1) && lit(r, 4, 3, 1) ? true : 'After a restart steps 1 and 3 should still be lit.'; },
        ['Build it in the order you know: g.key and draw, then key, then play, then init and cleanup.'],
        { events: [['gkey 1 1 1', 'gkey 1 1 0', 'gkey 3 1 1', 'gkey 3 1 0'], ['key 2 1', 'key 2 0', 'tick 3000'], ['key 2 1', 'key 2 0', 'tick 1000'], ['restart']] }),
      { say: `${pre('-- step song\n-- 16 steps on a grid\n--\n-- K2 start / stop\n-- grid row 1: steps')}
        <p>norns shows the comment lines at the top of a script in its SELECT screen, so that is your manual's
        first page.</p>`,
        quiz: { q: 'A friend installs it and has no grid. What is the kindest fix?',
          options: ['say "grid required" and nothing else', 'let E2 pick a step and K3 toggle it, with the steps drawn on screen', 'remove the grid code'], answer: 1,
          why: 'The keys, encoders and screen are on every norns. A grid then becomes a faster way in instead of the only way.',
          wrong: { 0: 'Honest in a README, but the script still does nothing for them.', 2: 'Now grid owners have lost the good version.' } } },
    ],
    outro: 'It plays, it saves, it leaves cleanly, and someone else can read it. That is a finished script.' },
];
