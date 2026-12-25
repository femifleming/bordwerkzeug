// lua: Lua from zero, the norns way. Every program prints lines; the bench plays the ones that
// look like `note 60 0.25`, `rest 0.25`, `hit kick 0.25` and draws them as a piano roll.
// Checks read what was printed (never the audio). LuaJIT 2.1 runs it on the Mac.
import { luaBench } from './bench.js';
import { runLua, parseOutput, parseLuaError, same, steps, evenly } from './proto.js';
import { LUA_LANG, pre } from './lang.js';
import { deepLessons1 } from './lessons-deep.js';
import { deepLessons2, deepPuzzles } from './lessons-deep2.js';
import { tally, num } from './deep.js';

const code = r => r.code || '';
const intervals = n => n.map(x => x - n[0]);
const ran = r => r.ok ? true : 'It stopped with a problem: the console says which line.';

export default {
  id: 'lua', name: 'lua', tagline: 'Lua from zero, the norns way', glyph: 'Lua', color: '#3b4fa8', ink: '#eef1ff', order: 9.7, hp: 8,
  lang: 'lua',
  languages: { lua: LUA_LANG },
  css: 'tracks/lua/style.css',
  about: `<p><b>Lua</b> (Portuguese for "moon") is a small language from Rio, made in 1993 to live <i>inside</i> other
    programs. That's why a <b>norns</b> runs it: a C program owns the screen, knobs and sound, and hands your Lua
    script each key press and each tick of the clock.</p>
    <p>Here every program makes music by printing lines: <code>note 60 0.25</code> plays middle C for a quarter
    of a second, <code>hit kick 0.25</code> a drum, <code>rest 0.25</code> nothing. You'll go from one note to
    lists of notes, scales, a sequencer that wraps round (Lua counts from 1), a Euclidean rhythm, a little
    arpeggiator object and coroutines, which are exactly how norns keeps time. Then the <a href="#/track/norns">norns</a>
    module puts it on a screen with keys and encoders.</p>
    <p>The second chapter, <b>fluent lua</b>, goes on to the whole language: metatables in depth, varargs and
    closures, iterators and generators, string patterns, errors, sandboxes and tests, garbage and speed, presets as
    text. It ends with a small pattern library of your own, with its tests.</p>
    <p class="aside">This Mac runs LuaJIT (Lua 5.1 plus a little 5.2); norns runs Lua 5.3. Everything here works in both,
    and where they differ the lesson says so.</p>`,
  benches: { lua: luaBench },

  lessons: [
    // ------------------------------------------------------------------ 1
    { id: 'hello', title: 'hello, moon', minutes: 10, bench: 'lua',
      blurb: 'print, notes, local names and joining text with ..',
      steps: [
        { say: `<p>A Lua program is a list of instructions, run top to bottom. The first one everyone writes:</p>
            ${pre('print("hello, moon")')}<p><code>print</code> is a function (an instruction with a name). The round
            brackets hold what you give it; the quotes say "this is text".</p>`,
          task: 'Press <b>▶ run</b> (or ⌘↩).',
          code: 'print("hello, moon")\n',
          check: r => r.ok && r.printed.length ? true : 'Run it: the console should say hello.',
          solution: 'print("hello, moon")\n' },
        { say: `<p>This bench listens to what you print. A line that starts with <code>note</code> plays a note:</p>
            ${pre('print("note 60 0.5")   -- middle C for half a second\nprint("rest 0.25")     -- a gap\nprint("note 67 0.5")   -- G')}
            <p>60 is a MIDI note number: middle C. Each number up is one piano key. Each line starts when the one
            before ends. <code>--</code> starts a <b>comment</b>: Lua skips the rest of the line, like <code>&lt;!-- --&gt;</code>.</p>`,
          task: 'Play a little tune: at least four notes and one rest.',
          code: 'print("note 60 0.5")\n',
          check: r => r.notes.length >= 4 && r.rests >= 1 ? true : `I heard ${r.notes.length} notes and ${r.rests} rests: I want four notes and a rest.`,
          hints: ['Copy the line and change the number: 64, 67, 72. Put <code>print("rest 0.25")</code> somewhere.'],
          solution: 'print("note 60 0.25")\nprint("note 64 0.25")\nprint("note 67 0.25")\nprint("rest 0.25")\nprint("note 72 0.5")\n' },
        { say: `<p>A <b>variable</b> is a name for a value. Make one with <code>local</code>:</p>
            ${pre('local root = 60\nprint("note " .. root .. " 0.25")\nprint("note " .. root + 4 .. " 0.25")')}
            <p><code>..</code> (two dots) joins text: <code>"note " .. 60 .. " 0.25"</code> becomes <code>note 60 0.25</code>.
            Maths happens before joining, so <code>root + 4</code> is worked out first.</p>
            <p class="aside"><code>local</code> means "this name belongs here". Without it a name is global, seen everywhere,
            which gets messy fast. Always write <code>local</code> (norns scripts do).</p>`,
          task: 'With <code>local root</code>, play root, root + 4, root + 7 and root + 12 (a major arpeggio). Then change root to 57 and run again.',
          code: 'local root = 60\nprint("note " .. root .. " 0.25")\n',
          check: r => !/local\s+root/.test(code(r)) ? 'Keep <code>local root = ...</code>.' : same(intervals(r.notes.slice(0, 4)), [0, 4, 7, 12]) ? true : `I heard ${r.notes.join(' ') || 'nothing'}: I want root, +4, +7, +12.`,
          solution: 'local root = 57\nprint("note " .. root .. " 0.25")\nprint("note " .. root + 4 .. " 0.25")\nprint("note " .. root + 7 .. " 0.25")\nprint("note " .. root + 12 .. " 0.5")\n' },
        { say: `<p>Numbers: <code>+ - * /</code> as usual, <code>%</code> is the remainder (<code>14 % 12</code> is 2),
            and <code>/</code> always divides fully: <code>7 / 2</code> is 3.5. For a whole number use
            <code>math.floor(7 / 2)</code>, which is 3.</p>
            <p class="aside">Here's where norns differs: Lua 5.3 prints <code>6 / 2</code> as <code>3.0</code>, LuaJIT as
            <code>3</code>. 5.3 also has <code>//</code> for whole-number division, LuaJIT doesn't. <code>math.floor</code>
            works in both, so use that.</p>`,
          task: '<code>local low, high = 48, 67</code> makes two names at once. Play low, the note halfway between (a whole number), then high.',
          code: 'local low, high = 48, 67\n',
          check: r => same(r.notes.slice(0, 3), [48, 57, 67]) ? true : `I heard ${r.notes.join(' ') || 'nothing'}: halfway is (48 + 67) / 2 = 57.5, floored to 57.`,
          hints: ['<code>math.floor((low + high) / 2)</code>'],
          solution: 'local low, high = 48, 67\nprint("note " .. low .. " 0.3")\nprint("note " .. math.floor((low + high) / 2) .. " 0.3")\nprint("note " .. high .. " 0.6")\n' },
        { quiz: { q: 'What does this print? <pre>local n = 60\nprint("note " .. n + 7 .. " 1")</pre>',
            options: ['note 607 1', 'note 67 1', 'an error'], answer: 1,
            why: 'Maths before joining: n + 7 is 67, then the three pieces are joined.', wrong: { 0: 'That would need "60" .. 7: here + comes first.' } } },
      ],
      outro: 'You can print, name things, do sums and join text. That is most of every norns script\'s redraw already.' },

    // ------------------------------------------------------------------ 2
    { id: 'loops', title: 'again and again', minutes: 12, bench: 'lua',
      blurb: 'for, while, repeat and if: counting from 1',
      steps: [
        { say: `<p>A <b>for loop</b> repeats what's between <code>do</code> and <code>end</code>:</p>
            ${pre('for i = 1, 8 do\n  print("note " .. 59 + i .. " 0.15")\nend')}
            <p><code>i</code> counts 1, 2, 3 … 8: <b>both ends included</b>. (JavaScript's loops usually start at 0;
            Lua's start at 1.) <code>do … end</code> wraps the body like an opening and closing tag.</p>`,
          task: 'Make eight notes that climb <b>two</b> keys at a time from 60 (a whole-tone scale).',
          code: 'for i = 1, 8 do\n  print("note " .. 59 + i .. " 0.15")\nend\n',
          check: r => r.notes.length === 8 && r.notes[0] === 60 && r.notes.every((n, k) => !k || n - r.notes[k - 1] === 2) ? true : `I heard ${r.notes.join(' ')}: I want 60 62 64 … 74.`,
          hints: ['<code>58 + i * 2</code> gives 60, 62, 64…'],
          solution: 'for i = 1, 8 do\n  print("note " .. 58 + i * 2 .. " 0.15")\nend\n' },
        { say: `<p>A third number is the step: <code>for i = 8, 1, -1 do</code> counts down 8, 7 … 1.</p>
            <p><code>if</code> chooses. <code>==</code> asks "equal?" (one <code>=</code> gives a value), <code>~=</code> is "not equal":</p>
            ${pre('for i = 1, 16 do\n  if (i - 1) % 4 == 0 then\n    print("hit kick 0.125")\n  elseif (i - 1) % 4 == 2 then\n    print("hit hat 0.125")\n  else\n    print("rest 0.125")\n  end\nend')}
            <p>Why <code>i - 1</code>? Steps count from 1, but "every fourth step" means 1, 5, 9, 13: subtract one and those
            become 0, 4, 8, 12, which <code>% 4</code> turns into 0. You'll do this a lot on norns.</p>`,
          task: 'Four on the floor: a kick on steps 1, 5, 9, 13, a hat on 3, 7, 11, 15, and a snare on 5 and 13 too (put <code>hit snare</code> with no length before the kick, so they sound together).',
          code: 'for i = 1, 16 do\n  if (i - 1) % 4 == 0 then\n    print("hit kick 0.125")\n  else\n    print("rest 0.125")\n  end\nend\n',
          check: r => {
            const k = steps(r, 'kick', 0.125).join(), h = steps(r, 'hat', 0.125).join(), s = steps(r, 'snare', 0.125).join();
            if (k !== '1,5,9,13') return 'Kicks on steps 1, 5, 9 and 13. I got ' + (k || 'none') + '.';
            if (h !== '3,7,11,15') return 'Hats on 3, 7, 11 and 15: (i - 1) % 4 == 2. I got ' + (h || 'none') + '.';
            return s === '5,13' ? true : 'Snares on 5 and 13 only: (i - 1) % 8 == 4, printed as hit snare (no length) just before the kick. I got ' + (s || 'none') + '.';
          },
          hints: ['Inside the kick branch: <code>if (i - 1) % 8 == 4 then print("hit snare") end</code> before the kick line.'],
          solution: 'for i = 1, 16 do\n  if (i - 1) % 4 == 0 then\n    if (i - 1) % 8 == 4 then\n      print("hit snare")\n    end\n    print("hit kick 0.125")\n  elseif (i - 1) % 4 == 2 then\n    print("hit hat 0.125")\n  else\n    print("rest 0.125")\n  end\nend\n' },
        { say: `<p><code>while</code> repeats as long as something is true. A bouncing ball: each bounce comes sooner.</p>
            ${pre('local gap = 0.4\nwhile gap > 0.03 do\n  print("hit snare " .. gap)\n  gap = gap * 0.7\nend')}
            <p><code>gap = gap * 0.7</code> changes the variable: no <code>local</code> the second time, it already exists.
            If the condition never turned false, the loop would never end (the bench stops it after 5 seconds).</p>
            <p><code>repeat … until done</code> is the same idea turned round: it always runs once, then checks.</p>`,
          task: 'Make the ball bounce: at least six hits, each gap shorter than the one before.',
          code: 'local gap = 0.4\n',
          check: r => {
            const g = r.hits.map(e => e.dur);
            if (g.length < 6) return `${g.length} bounces: I want six or more.`;
            return g.every((x, k) => !k || x < g[k - 1]) ? true : 'Each gap should be shorter than the last: multiply it by something below 1.';
          },
          solution: 'local gap = 0.4\nwhile gap > 0.03 do\n  print("hit snare " .. gap)\n  gap = gap * 0.7\nend\n' },
        { quiz: { q: 'What does this print? <pre>for i = 1, 3 do\n  print(i)\nend</pre>', options: ['0 1 2', '1 2 3', '1 2'], answer: 1,
            why: 'Both ends are included: 1, 2, 3. (In JavaScript the usual loop would give 0 1 2.)' } },
      ],
      outro: 'Counting from 1 feels odd for a day, then it\'s simply how norns scripts count steps.' },

    // ------------------------------------------------------------------ 3
    { id: 'lists', title: 'tables as lists', minutes: 12, bench: 'lua',
      blurb: 'notes in a table, #, ipairs, scales, and a sequencer that wraps',
      steps: [
        { say: `<p>Lua has one way to hold many things: the <b>table</b>. Written as a list:</p>
            ${pre('local tune = {60, 62, 64, 67, 64, 62}\nprint(tune[1])   -- 60: the FIRST one is [1]\nprint(#tune)     -- 6: # gives the length')}
            <p>Square brackets pick one item by its position. Lua starts at <b>1</b>, so <code>tune[#tune]</code> is the last.</p>`,
          task: 'Play the whole tune with <code>for i = 1, #tune do</code> and <code>tune[i]</code>.',
          code: 'local tune = {60, 62, 64, 67, 64, 62}\n',
          check: r => !/#tune/.test(code(r)) ? 'Use <code>#tune</code> in the loop, so it works for any length.' : same(r.notes, [60, 62, 64, 67, 64, 62]) ? true : `I heard ${r.notes.join(' ') || 'nothing'}.`,
          solution: 'local tune = {60, 62, 64, 67, 64, 62}\nfor i = 1, #tune do\n  print("note " .. tune[i] .. " 0.2")\nend\n' },
        { say: `<p><code>ipairs</code> walks a list for you, giving the position and the item each time:</p>
            ${pre('for i, n in ipairs(tune) do\n  print("note " .. n .. " 0.2")\nend')}
            <p>A <b>scale</b> is a list of steps above a root. Build a new table with <code>table.insert</code>:</p>
            ${pre('local major = {0, 2, 4, 5, 7, 9, 11}\nlocal scale = {}\nfor i, step in ipairs(major) do\n  table.insert(scale, 60 + step)\nend')}`,
          task: 'Build the minor pentatonic scale <code>{0, 3, 5, 7, 10}</code> on root 57 into a table called <code>scale</code>, then play it with ipairs.',
          code: 'local minorpent = {0, 3, 5, 7, 10}\nlocal scale = {}\n',
          check: r => same(r.notes, [57, 60, 62, 64, 67]) ? true : `I heard ${r.notes.join(' ') || 'nothing'}: I want 57 60 62 64 67.`,
          solution: 'local minorpent = {0, 3, 5, 7, 10}\nlocal scale = {}\nfor i, step in ipairs(minorpent) do\n  table.insert(scale, 57 + step)\nend\nfor i, n in ipairs(scale) do\n  print("note " .. n .. " 0.2")\nend\n' },
        { say: `<p>A <b>sequencer</b> is a list and a position that goes round and round. In Lua the wrap is:</p>
            ${pre('step = step % #seq + 1')}
            <p>With 5 notes: 1→2, 2→3 … 4→5, and 5 % 5 + 1 = 1, back to the start. That one line is in almost every
            norns sequencer. A 5-note loop over 16 steps drifts against the beat: a polymeter.</p>`,
          task: 'Play 16 steps of <code>seq</code>, moving <code>step</code> on with the wrap each time.',
          code: 'local seq = {48, 55, 60, 63, 58}\nlocal step = 1\nfor i = 1, 16 do\n  -- play seq[step], then move step on\nend\n',
          check: r => r.notes.length === 16 && r.notes.every((n, k) => n === [48, 55, 60, 63, 58][k % 5]) ? true : `I heard ${r.notes.join(' ')}: I want 48 55 60 63 58 48 55 … (16 notes).`,
          hints: ['Two lines in the loop: <code>print("note " .. seq[step] .. " 0.125")</code>, then <code>step = step % #seq + 1</code>.'],
          solution: 'local seq = {48, 55, 60, 63, 58}\nlocal step = 1\nfor i = 1, 16 do\n  print("note " .. seq[step] .. " 0.125")\n  step = step % #seq + 1\nend\n' },
        { quiz: { q: 'What does this print? <pre>local t = {10, 20, 30}\nprint(t[0], t[3], #t)</pre>', options: ['10 30 3', 'nil 30 3', '10 20 3'], answer: 1,
            why: 'There is no t[0] in a list that starts at 1, so it\'s nil (Lua\'s "nothing"). t[3] is the last, 30.' } },
      ],
      outro: 'Lists, scales and the wrap: the whole of a step sequencer\'s data.' },

    // ------------------------------------------------------------------ 4
    { id: 'records', title: 'tables as records', minutes: 10, bench: 'lua',
      blurb: 'named fields, a pattern of step records, pairs',
      steps: [
        { say: `<p>The same table can hold <b>named</b> things, like CSS properties on a rule:</p>
            ${pre('local bass = { note = 36, len = 0.5, name = "bass" }\nprint(bass.note)     -- 36\nbass.note = 38       -- change it\nbass.loud = true     -- add a new field any time')}
            <p>A list of records is a pattern: each step knows its note and whether it's on. <code>true</code> and
            <code>false</code> are values; <code>nil</code> means "not there at all".</p>
            ${pre('local pattern = {\n  { note = 60, on = true },\n  { note = 63, on = false },\n}\nfor i, s in ipairs(pattern) do\n  if s.on then print("note " .. s.note .. " 0.2") else print("rest 0.2") end\nend')}`,
          task: 'Change the <b>data</b> only (not the loop) so steps 3 and 6 are silent.',
          code: 'local pattern = {\n  { note = 60, on = true },\n  { note = 63, on = true },\n  { note = 67, on = true },\n  { note = 70, on = true },\n  { note = 67, on = true },\n  { note = 63, on = true },\n  { note = 65, on = true },\n  { note = 72, on = true },\n}\nfor i, s in ipairs(pattern) do\n  if s.on then\n    print("note " .. s.note .. " 0.2")\n  else\n    print("rest 0.2")\n  end\nend\n',
          check: r => { const k = r.events.map(e => e.kind === 'rest' ? '.' : 'x').join(''); return k === 'xx.xx.xx' ? true : `I got ${k} (x is a note, . a rest): I want xx.xx.xx.`; },
          solution: 'local pattern = {\n  { note = 60, on = true },\n  { note = 63, on = true },\n  { note = 67, on = false },\n  { note = 70, on = true },\n  { note = 67, on = true },\n  { note = 63, on = false },\n  { note = 65, on = true },\n  { note = 72, on = true },\n}\nfor i, s in ipairs(pattern) do\n  if s.on then\n    print("note " .. s.note .. " 0.2")\n  else\n    print("rest 0.2")\n  end\nend\n' },
        { say: `<p><code>pairs</code> walks <i>every</i> field of a table, names and all:</p>
            ${pre('for k, v in pairs(bass) do\n  print(k, v)\nend')}
            <p>The order is <b>not</b> guaranteed (use <code>ipairs</code> when order matters). A comma in <code>print</code>
            puts a tab between things.</p>`,
          task: 'Make a record <code>synth</code> with at least three fields (a name, a cutoff, a release…) and print them all with pairs.',
          code: 'local synth = { name = "PolyPerc" }\n',
          check: r => !/pairs\s*\(/.test(code(r)) ? 'Use <code>for k, v in pairs(synth) do</code>.' : r.text.filter(l => /\t/.test(l)).length >= 3 ? true : 'Three or more fields, each printed as name, value.',
          solution: 'local synth = { name = "PolyPerc", cutoff = 800, release = 0.5 }\nfor k, v in pairs(synth) do\n  print(k, v)\nend\n' },
        { quiz: { q: 'What does this print? <pre>local a = {1, 2}\nlocal b = a\nb[1] = 99\nprint(a[1])</pre>', options: ['1', '99', 'nil'], answer: 1,
            why: 'b = a doesn\'t copy: both names point at the same table. Change it through one, and the other sees it. (That\'s how norns\' params table is shared by the whole script.)' } },
      ],
      outro: 'Records are how norns scripts keep state: a table of steps, a table of voices, one table for the whole song.' },

    // ------------------------------------------------------------------ 5
    { id: 'functions', title: 'functions and closures', minutes: 14, bench: 'lua',
      blurb: 'your own words, return, a Euclidean rhythm, and functions that remember',
      steps: [
        { say: `<p>A <b>function</b> is a named recipe. It takes values in brackets and can give one back with <code>return</code>:</p>
            ${pre('local function play(n, len)\n  len = len or 0.2          -- "or": a default when len is nil\n  print("note " .. n .. " " .. len)\nend\n\nplay(60)\nplay(67, 0.5)')}`,
          task: 'Write <code>chord(root)</code> that plays root, root + 4, root + 7 (0.15 each), and call it for 60, 65, 67, 60: the oldest progression there is.',
          code: 'local function play(n, len)\n  len = len or 0.15\n  print("note " .. n .. " " .. len)\nend\n\n',
          check: r => same(r.notes, [60, 64, 67, 65, 69, 72, 67, 71, 74, 60, 64, 67]) ? true : `I heard ${r.notes.join(' ') || 'nothing'}.`,
          solution: 'local function play(n, len)\n  len = len or 0.15\n  print("note " .. n .. " " .. len)\nend\n\nlocal function chord(root)\n  play(root)\n  play(root + 4)\n  play(root + 7)\nend\n\nchord(60)\nchord(65)\nchord(67)\nchord(60)\n' },
        { say: `<p>A <b>Euclidean rhythm</b> spreads k hits over n steps as evenly as possible: 3 in 8 is the
            tresillo, 5 in 8 the cinquillo. (Godfried Toussaint showed that many of the world's rhythms are these.)
            One line does it, counting from 1:</p>
            ${pre('local function euclid(k, n)\n  local pattern = {}\n  for i = 1, n do\n    pattern[i] = ((i - 1) * k) % n < k\n  end\n  return pattern\nend')}
            <p><code>a &lt; b</code> is itself a value: <code>true</code> or <code>false</code>. So each step stores whether it hits.</p>`,
          task: 'Play <code>euclid(5, 8)</code>: <code>hit kick 0.125</code> on true steps, <code>rest 0.125</code> on the others. Then print the pattern as one string of <code>x</code> and <code>.</code>.',
          code: 'local function euclid(k, n)\n  local pattern = {}\n  for i = 1, n do\n    pattern[i] = ((i - 1) * k) % n < k\n  end\n  return pattern\nend\n\nlocal p = euclid(5, 8)\nlocal shape = ""\n',
          check: r => {
            const k = r.events.slice(0, 8).map(e => e.kind === 'hit');
            if (r.events.length < 8 || k.filter(Boolean).length !== 5 || !evenly(k)) return 'Eight steps with five kicks spread evenly.';
            return r.text.some(l => /^[x.]{8}$/.test(l.trim()) && (l.match(/x/g) || []).length === 5) ? true : 'Now print the shape: shape = shape .. "x" (or ".") in the loop, then print(shape).';
          },
          solution: 'local function euclid(k, n)\n  local pattern = {}\n  for i = 1, n do\n    pattern[i] = ((i - 1) * k) % n < k\n  end\n  return pattern\nend\n\nlocal p = euclid(5, 8)\nlocal shape = ""\nfor i, hit in ipairs(p) do\n  if hit then\n    print("hit kick 0.125")\n    shape = shape .. "x"\n  else\n    print("rest 0.125")\n    shape = shape .. "."\n  end\nend\nprint(shape)\n' },
        { say: `<p>A function can make and return another function, and the new one <b>remembers</b> the variables
            around it. That's a <b>closure</b>:</p>
            ${pre('local function sequence(notes)\n  local step = 0\n  return function()\n    step = step % #notes + 1\n    return notes[step]\n  end\nend\n\nlocal nextnote = sequence({60, 63, 67})\nprint(nextnote(), nextnote(), nextnote(), nextnote())   -- 60 63 67 60')}
            <p>Each call to <code>sequence</code> makes a fresh <code>step</code> that only its function can see.</p>`,
          task: 'Make two sequences of different lengths, <code>a</code> (3 notes) and <code>b</code> (4 notes), and play them alternately for 12 rounds: a, b, a, b…',
          code: 'local function sequence(notes)\n  local step = 0\n  return function()\n    step = step % #notes + 1\n    return notes[step]\n  end\nend\n\n',
          check: r => {
            const n = r.notes; if (n.length < 24) return `${n.length} notes: I want 24 (12 rounds of a then b).`;
            const a = n.filter((_, i) => i % 2 === 0), b = n.filter((_, i) => i % 2 === 1);
            const loops = (s, len) => s.every((x, i) => x === s[i % len]);
            return loops(a, 3) && loops(b, 4) && !loops(a, 1) ? true : 'The even notes should repeat every 3, the odd ones every 4.';
          },
          solution: 'local function sequence(notes)\n  local step = 0\n  return function()\n    step = step % #notes + 1\n    return notes[step]\n  end\nend\n\nlocal a = sequence({60, 63, 67})\nlocal b = sequence({48, 51, 55, 58})\nfor i = 1, 12 do\n  print("note " .. a() .. " 0.12")\n  print("note " .. b() .. " 0.12")\nend\n' },
      ],
      outro: 'euclid() and sequence() are real tools: you\'ll use both on the norns screen.' },

    // ------------------------------------------------------------------ 6
    { id: 'objects', title: 'an arpeggiator object', minutes: 14, bench: 'lua',
      blurb: 'functions in tables, the colon and self, a little class with a metatable',
      steps: [
        { say: `<p>A table can hold functions too. A function that works on its own table is a <b>method</b>; Lua passes
            the table in as <code>self</code> when you call with a colon:</p>
            ${pre('local arp = { notes = {60, 64, 67}, i = 0 }\n\nfunction arp:next()            -- the same as  function arp.next(self)\n  self.i = self.i % #self.notes + 1\n  return self.notes[self.i]\nend\n\nprint(arp:next())              -- the same as  arp.next(arp)')}
            <p>On norns you'll write <code>params:add_number(...)</code> and <code>my_metro:start()</code>: same colon.</p>`,
          task: 'Add a method <code>arp:play(len)</code> that prints a note line for <code>self:next()</code>, and call it 8 times.',
          code: 'local arp = { notes = {60, 64, 67}, i = 0 }\n\nfunction arp:next()\n  self.i = self.i % #self.notes + 1\n  return self.notes[self.i]\nend\n\n',
          check: r => !/:play\s*\(/.test(code(r)) ? 'Make it a method: <code>function arp:play(len)</code>, called as <code>arp:play(0.15)</code>.' : same(r.notes, [60, 64, 67, 60, 64, 67, 60, 64]) ? true : `I heard ${r.notes.join(' ')}.`,
          solution: 'local arp = { notes = {60, 64, 67}, i = 0 }\n\nfunction arp:next()\n  self.i = self.i % #self.notes + 1\n  return self.notes[self.i]\nend\n\nfunction arp:play(len)\n  print("note " .. self:next() .. " " .. len)\nend\n\nfor k = 1, 8 do\n  arp:play(0.15)\nend\n' },
        { say: `<p>To make many arpeggiators, write the methods once in a <b>class</b> table and let each new table
            borrow them. <code>setmetatable(t, Arp)</code> with <code>Arp.__index = Arp</code> says: "when t has no such key,
            look in Arp". A bit like CSS: the rule lives in one place, every element inherits it.</p>
            ${pre('local Arp = {}\nArp.__index = Arp\n\nfunction Arp.new(notes, mode)\n  local self = setmetatable({}, Arp)\n  self.notes, self.mode, self.i = notes, mode or "up", 0\n  return self\nend')}`,
          task: 'Finish the <code>"down"</code> mode in <code>Arp:next</code> (count i down, and wrap from 1 back to the end). The test below should play 67 64 60 67 64 60.',
          code: 'local Arp = {}\nArp.__index = Arp\n\nfunction Arp.new(notes, mode)\n  local self = setmetatable({}, Arp)\n  self.notes, self.mode, self.i = notes, mode or "up", 0\n  return self\nend\n\nfunction Arp:next()\n  if self.mode == "up" then\n    self.i = self.i % #self.notes + 1\n  else\n    -- down: your two lines here\n  end\n  return self.notes[self.i]\nend\n\nlocal a = Arp.new({60, 64, 67}, "down")\nfor k = 1, 6 do\n  print("note " .. a:next() .. " 0.15")\nend\n',
          check: r => same(r.notes, [67, 64, 60, 67, 64, 60]) ? true : r.ok ? `I heard ${r.notes.join(' ')}: I want 67 64 60 67 64 60.` : ran(r),
          hints: ['<code>self.i = self.i - 1</code>, then <code>if self.i &lt; 1 then self.i = #self.notes end</code>.'],
          solution: 'local Arp = {}\nArp.__index = Arp\n\nfunction Arp.new(notes, mode)\n  local self = setmetatable({}, Arp)\n  self.notes, self.mode, self.i = notes, mode or "up", 0\n  return self\nend\n\nfunction Arp:next()\n  if self.mode == "up" then\n    self.i = self.i % #self.notes + 1\n  else\n    self.i = self.i - 1\n    if self.i < 1 then self.i = #self.notes end\n  end\n  return self.notes[self.i]\nend\n\nlocal a = Arp.new({60, 64, 67}, "down")\nfor k = 1, 6 do\n  print("note " .. a:next() .. " 0.15")\nend\n' },
        { quiz: { q: 'Which call hands the arp to its method as <code>self</code>?', options: ['<code>a.next()</code>', '<code>a:next()</code>', '<code>Arp.next()</code>'], answer: 1,
            why: 'The colon passes a in as self. a.next() would leave self as nil: "attempt to index local \'self\'".' } },
      ],
      outro: 'A class with a metatable is all the "object" machinery Lua has, and all norns needs.' },

    // ------------------------------------------------------------------ 7
    { id: 'modules', title: 'modules, text and mistakes', minutes: 12, bench: 'lua',
      blurb: 'require, string patterns, pcall',
      steps: [
        { say: `<p>A <b>module</b> is a file that returns a table of useful things. On norns:
            <code>local musicutil = require 'musicutil'</code> (a call with one string can drop its brackets).</p>
            <p>Here there's only one file, so we register the module in <code>package.preload</code>, the first place
            <code>require</code> looks. The inside is exactly what a module file holds:</p>
            ${pre('package.preload["scales"] = function()\n  local M = {}\n  M.major = {0, 2, 4, 5, 7, 9, 11}\n  function M.build(root, steps) ... end\n  return M\nend\nlocal scales = require("scales")')}`,
          task: 'Add <code>M.minor = {0, 2, 3, 5, 7, 8, 10}</code> to the module and play <code>scales.build(57, scales.minor)</code>.',
          code: 'package.preload["scales"] = function()\n  local M = {}\n  M.major = {0, 2, 4, 5, 7, 9, 11}\n  function M.build(root, steps)\n    local out = {}\n    for i, s in ipairs(steps) do out[i] = root + s end\n    return out\n  end\n  return M\nend\n\nlocal scales = require("scales")\nfor i, n in ipairs(scales.build(60, scales.major)) do\n  print("note " .. n .. " 0.15")\nend\n',
          check: r => same(r.notes, [57, 59, 60, 62, 64, 65, 67]) ? true : `I heard ${r.notes.join(' ')}: I want A minor, 57 59 60 62 64 65 67.`,
          solution: 'package.preload["scales"] = function()\n  local M = {}\n  M.major = {0, 2, 4, 5, 7, 9, 11}\n  M.minor = {0, 2, 3, 5, 7, 8, 10}\n  function M.build(root, steps)\n    local out = {}\n    for i, s in ipairs(steps) do out[i] = root + s end\n    return out\n  end\n  return M\nend\n\nlocal scales = require("scales")\nfor i, n in ipairs(scales.build(57, scales.minor)) do\n  print("note " .. n .. " 0.15")\nend\n' },
        { say: `<p>Text has methods too. <code>score:gmatch("%S+")</code> walks every word: <code>%S</code> means "not a space",
            <code>+</code> "one or more". (Lua patterns are a small cousin of regular expressions.)
            <code>word:match("^(%a)(#?)(%d)$")</code> pulls out a letter, an optional #, and a digit.
            <code>tonumber</code> turns text into a number.</p>
            <p><code>error("…")</code> stops with a message; <code>pcall(f, x)</code> runs f safely and gives back
            <code>ok</code> plus the result or the error:</p>
            ${pre('local ok, n = pcall(parse, "zz")\nif ok then ... else print("skipped: " .. n) end')}`,
          task: 'Play the score: each word becomes a note through <code>parse</code>; a word that isn\'t a note becomes a rest (use pcall), and print what was skipped.',
          code: 'local names = { c = 0, d = 2, e = 4, f = 5, g = 7, a = 9, b = 11 }\n\nlocal function parse(word)\n  local letter, sharp, oct = word:match("^(%a)(#?)(%d)$")\n  if not letter or not names[letter] then\n    error("not a note: " .. word)\n  end\n  local n = (tonumber(oct) + 1) * 12 + names[letter]\n  if sharp == "#" then n = n + 1 end\n  return n\nend\n\nlocal score = "c4 e4 g4 zz a#4 c5"\nfor word in score:gmatch("%S+") do\n  print("note " .. parse(word) .. " 0.2")\nend\n',
          check: r => {
            const k = r.events.map(e => e.kind === 'rest' ? '.' : e.midi).join(' ');
            if (k !== '60 64 67 . 70 72') return `I got ${k || 'nothing'}: I want 60 64 67, a rest, 70 72.` + (r.ok ? '' : ' (It stopped at the bad word: wrap parse in pcall.)');
            return r.text.some(l => /zz/.test(l)) ? true : 'Also print the skipped word\'s message.';
          },
          solution: 'local names = { c = 0, d = 2, e = 4, f = 5, g = 7, a = 9, b = 11 }\n\nlocal function parse(word)\n  local letter, sharp, oct = word:match("^(%a)(#?)(%d)$")\n  if not letter or not names[letter] then\n    error("not a note: " .. word)\n  end\n  local n = (tonumber(oct) + 1) * 12 + names[letter]\n  if sharp == "#" then n = n + 1 end\n  return n\nend\n\nlocal score = "c4 e4 g4 zz a#4 c5"\nfor word in score:gmatch("%S+") do\n  local ok, n = pcall(parse, word)\n  if ok then\n    print("note " .. n .. " 0.2")\n  else\n    print("rest 0.2")\n    print("skipped: " .. n)\n  end\nend\n' },
      ],
      outro: 'A score you can type as text: the start of every live-coding language.' },

    // ------------------------------------------------------------------ 8
    { id: 'coroutines', title: 'coroutines: how norns keeps time', minutes: 15, bench: 'lua',
      blurb: 'functions that pause; build clock.run and clock.sleep yourself',
      steps: [
        { say: `<p>A <b>coroutine</b> is a function that can pause in the middle (<code>coroutine.yield</code>) and carry on
            later from exactly there (<code>coroutine.resume</code>). Its local variables wait for it.</p>
            ${pre('local co = coroutine.create(function()\n  print("note 60 0.2")\n  coroutine.yield()\n  print("note 64 0.2")\nend)\n\ncoroutine.resume(co)     -- plays 60, stops at yield\nprint("rest 0.4")\ncoroutine.resume(co)     -- carries on: plays 64')}`,
          task: 'Give the coroutine two more yields and notes (67, then 72), and resume it enough times, with a rest between each resume.',
          code: 'local co = coroutine.create(function()\n  print("note 60 0.2")\n  coroutine.yield()\n  print("note 64 0.2")\nend)\n\ncoroutine.resume(co)\nprint("rest 0.4")\ncoroutine.resume(co)\n',
          check: r => !same(r.notes, [60, 64, 67, 72]) ? `I heard ${r.notes.join(' ')}: I want 60 64 67 72.` : (code(r).match(/coroutine\.yield/g) || []).length >= 3 && r.rests >= 3 ? true : 'Three yields in the coroutine, and a rest between resumes.',
          solution: 'local co = coroutine.create(function()\n  print("note 60 0.2")\n  coroutine.yield()\n  print("note 64 0.2")\n  coroutine.yield()\n  print("note 67 0.2")\n  coroutine.yield()\n  print("note 72 0.4")\nend)\n\ncoroutine.resume(co)\nprint("rest 0.4")\ncoroutine.resume(co)\nprint("rest 0.4")\ncoroutine.resume(co)\nprint("rest 0.4")\ncoroutine.resume(co)\n' },
        { say: `<p>yield can hand a value out to whoever resumed. That's the whole trick behind norns' clock. This is
            real norns source (<code>lua/core/clock.lua</code>):</p>
            ${pre('clock.sleep = function(...)\n  return coroutine.yield(SCHEDULE_SLEEP, ...)\nend')}
            <p>Your script's clock says "wake me in 0.25 s" and pauses; matron (in C) keeps a list of sleepers and
            resumes each one when its time comes. Below is that scheduler in a dozen lines of Lua: <code>run</code> is
            <code>clock.run</code>, <code>sleep</code> is <code>clock.sleep</code>, and the loop always wakes the voice due
            first. <code>at</code> lines tell the bench where in time each voice is. <code>while true do</code> is fine
            here: the voice pauses at every sleep.</p>`,
          task: 'Add a second voice: a hat every 0.125 s, against the bass every 0.5 s.',
          code: 'local voices = {}\nlocal function run(f) table.insert(voices, { co = coroutine.create(f), wake = 0 }) end\nlocal function sleep(s) coroutine.yield(s) end\n\n-- the voices\nrun(function()\n  while true do\n    print("note 36 0.4")\n    sleep(0.5)\n  end\nend)\n\n-- the scheduler: wake whoever is due first, for 2 seconds\nlocal now = 0\nwhile true do\n  local soonest = voices[1]\n  for _, v in ipairs(voices) do\n    if v.wake < soonest.wake then soonest = v end\n  end\n  now = soonest.wake\n  if now >= 2 then break end\n  print("at " .. now)\n  local ok, wait = coroutine.resume(soonest.co)\n  if not ok then error(wait) end\n  soonest.wake = now + (wait or 1)\nend\n',
          check: r => {
            const hats = r.hits.filter(e => e.drum === 'hat').map(e => e.at), bass = r.events.filter(e => e.kind === 'note').map(e => e.at);
            if (bass.length < 4) return 'Keep the bass voice.';
            if (hats.length < 12) return `${hats.length} hats: I want one every 0.125 s for 2 seconds (16).`;
            return hats.every((t, i) => !i || Math.abs(t - hats[i - 1] - 0.125) < 1e-6) ? true : 'The hats should be 0.125 s apart.';
          },
          hints: ['Copy the run(function() … end) block: print <code>"hit hat"</code> and <code>sleep(0.125)</code>.'],
          solution: 'local voices = {}\nlocal function run(f) table.insert(voices, { co = coroutine.create(f), wake = 0 }) end\nlocal function sleep(s) coroutine.yield(s) end\n\n-- the voices\nrun(function()\n  while true do\n    print("note 36 0.4")\n    sleep(0.5)\n  end\nend)\n\nrun(function()\n  while true do\n    print("hit hat")\n    sleep(0.125)\n  end\nend)\n\n-- the scheduler: wake whoever is due first, for 2 seconds\nlocal now = 0\nwhile true do\n  local soonest = voices[1]\n  for _, v in ipairs(voices) do\n    if v.wake < soonest.wake then soonest = v end\n  end\n  now = soonest.wake\n  if now >= 2 then break end\n  print("at " .. now)\n  local ok, wait = coroutine.resume(soonest.co)\n  if not ok then error(wait) end\n  soonest.wake = now + (wait or 1)\nend\n' },
        { quiz: { q: 'On norns, why doesn\'t <code>while true do … clock.sync(1/4) … end</code> freeze the whole instrument?',
            options: ['norns stops loops after a second', 'clock.sync yields: the coroutine pauses, and matron goes on with keys, screen and other clocks', 'Lua runs every loop on its own processor core'], answer: 1,
            why: 'Exactly what your scheduler does: each voice pauses at its sleep, and the loop resumes someone else.' } },
      ],
      outro: 'You built clock.run and clock.sleep. Next, the <a href="#/track/norns">norns</a> module puts your Lua on a screen with keys and encoders.' },

    // ------------------------------------------------------------------ 9 to 14: the deep chapter (lessons-deep.js, lessons-deep2.js)
    ...deepLessons1, ...deepLessons2,
  ],

  playground: { bench: 'lua', lang: 'lua', file: 'sketch.lua',
    about: '<p>A Lua scratchpad. Print <code>note 60 0.25</code>, <code>rest 0.25</code>, <code>hit kick 0.25</code>, <code>hz 440 0.5</code> or <code>at 1.5</code> and the bench plays it; anything else is just printed. Save your sketches below.</p>',
    starter: `-- a euclidean groove with an arpeggio over it
local function euclid(k, n)
  local p = {}
  for i = 1, n do p[i] = ((i - 1) * k) % n < k end
  return p
end

local scale = {57, 60, 62, 64, 67, 69, 72}
local kick = euclid(3, 8)
for bar = 1, 4 do
  for i = 1, 8 do
    print("at " .. ((bar - 1) * 8 + i - 1) * 0.125)
    if kick[i] then print("hit kick") end
    if i % 2 == 0 then print("hit hat") end
    print("note " .. scale[(i * bar) % #scale + 1] .. " 0.1")
  end
end
` },

  puzzles: [
    { id: 'lua-backwards', title: 'play it backwards', bench: 'lua', lang: 'lua',
      say: '<p>A tune in a table. Play it last note first, with a loop that counts down.</p>',
      task: 'Play <code>tune</code> in reverse.',
      code: 'local tune = {60, 62, 64, 67, 69, 72}\n',
      check: r => same(r.notes, [72, 69, 67, 64, 62, 60]) ? true : `I heard ${r.notes.join(' ') || 'nothing'}.`,
      hints: ['<code>for i = #tune, 1, -1 do</code>'],
      solution: 'local tune = {60, 62, 64, 67, 69, 72}\nfor i = #tune, 1, -1 do\n  print("note " .. tune[i] .. " 0.2")\nend\n' },
    { id: 'lua-euclid', title: 'seven in sixteen', bench: 'lua', lang: 'lua',
      say: '<p>Write <code>euclid(k, n)</code> from memory and play 7 hits spread over 16 steps (hats, 0.125 each, rests between).</p>',
      task: 'Sixteen steps, seven hats, as even as possible.',
      code: 'local function euclid(k, n)\nend\n',
      check: r => { const p = r.events.slice(0, 16).map(e => e.kind === 'hit'); return r.events.length >= 16 && p.filter(Boolean).length === 7 && evenly(p) ? true : 'Sixteen steps (hit hat 0.125 or rest 0.125), seven of them hats, spread evenly.'; },
      solution: 'local function euclid(k, n)\n  local p = {}\n  for i = 1, n do p[i] = ((i - 1) * k) % n < k end\n  return p\nend\nfor _, hit in ipairs(euclid(7, 16)) do\n  if hit then print("hit hat 0.125") else print("rest 0.125") end\nend\n' },
    { id: 'lua-transpose', title: 'a copy, not the same', bench: 'lua', lang: 'lua',
      say: '<p>Write <code>transpose(t, n)</code> that gives back a <b>new</b> table, every note n higher, leaving the original alone. Then play the original, then the copy.</p>',
      task: 'Play 60 64 67 then 65 69 72, using transpose(tune, 5).',
      code: 'local tune = {60, 64, 67}\n',
      check: r => same(r.notes, [60, 64, 67, 65, 69, 72]) ? true : `I heard ${r.notes.join(' ')}: if the original changed too, you edited it instead of making a new table.`,
      solution: 'local tune = {60, 64, 67}\nlocal function transpose(t, n)\n  local out = {}\n  for i, x in ipairs(t) do out[i] = x + n end\n  return out\nend\nlocal up = transpose(tune, 5)\nfor _, x in ipairs(tune) do print("note " .. x .. " 0.2") end\nfor _, x in ipairs(up) do print("note " .. x .. " 0.2") end\n' },
    { id: 'lua-pingpong', title: 'ping-pong', bench: 'lua', lang: 'lua',
      say: '<p>An arpeggiator mode everyone wants: up then down without repeating the ends. For {60, 64, 67, 72}: 60 64 67 72 67 64, and round again.</p>',
      task: 'Play 12 notes of ping-pong over the chord.',
      code: 'local chord = {60, 64, 67, 72}\n',
      check: r => same(r.notes, [60, 64, 67, 72, 67, 64, 60, 64, 67, 72, 67, 64]) ? true : `I heard ${r.notes.join(' ')}.`,
      hints: ['Make the path once: {1, 2, 3, 4, 3, 2}, then wrap through it.'],
      solution: 'local chord = {60, 64, 67, 72}\nlocal path = {}\nfor i = 1, #chord do table.insert(path, i) end\nfor i = #chord - 1, 2, -1 do table.insert(path, i) end\nlocal step = 1\nfor k = 1, 12 do\n  print("note " .. chord[path[step]] .. " 0.15")\n  step = step % #path + 1\nend\n' },
    ...deepPuzzles,
  ],

  tests: [
    { name: 'LuaJIT runs and the bench reads note lines', run: async ww => {
      const r = await runLua(ww.api, 'print("note 60 0.5")\nprint("rest 0.25")\nprint("hit kick")\nprint("hi")');
      return r.ok && same(r.notes, [60]) && r.rests === 1 && r.hits.length === 1 && r.text[0] === 'hi' ? true : JSON.stringify(r).slice(0, 300);
    } },
    { name: 'errors point at the line, kindly', run: async ww => {
      const r = await runLua(ww.api, 'local x = 1\nprnt(x)\n');
      return !r.ok && r.line === 2 && /no function called "prnt"/.test(r.error) ? true : r.line + ': ' + r.error;
    } },
    { name: 'parsing is pure', run: async () => {
      const p = parseOutput('at 1\nnote 60 0.5\nnote 62\nfoo bar');
      const e = parseLuaError("luajit: main.lua:7: 'end' expected (to close 'for' at line 3) near '<eof>'");
      return p.events[0].at === 1 && p.events[1].at === 1.5 && p.text.length === 1 && e.line === 7 && /line 3/.test(e.friendly) ? true : JSON.stringify([p, e]);
    } },
    // what the deep chapter leans on in this LuaJIT
    { name: 'load takes an environment, and a sandboxed script cannot reach os', run: async ww => {
      const r = await runLua(ww.api, 'local f = load("note(60) os.exit()", "user", "t", { note = function(n) print("note " .. n .. " 0.1") end })\nprint(pcall(f))\nprint("1 passed, 0 failed")');
      const t = tally(r);
      return r.ok && same(r.notes, [60]) && r.text.some(l => /^false\s.*'os'/.test(l)) && t && t.passed === 1 ? true : JSON.stringify(r).slice(0, 300);
    } },
    { name: 'the garbage meter reads a table per tick', run: async ww => {
      const r = await runLua(ww.api, 'if jit then jit.off() end\ncollectgarbage("collect") collectgarbage("stop")\nlocal a = collectgarbage("count")\nlocal keep\nfor i = 1, 10000 do keep = { note = i, vel = 100, len = 0.1 } end\nprint(string.format("garbage %.0f KB", collectgarbage("count") - a))');
      const kb = num(r, 'garbage');
      return r.ok && kb > 500 && kb < 5000 ? true : 'garbage ' + kb + ' KB | ' + (r.error || r.output);
    } },
  ],

  links: [['Programming in Lua (first edition, free)', 'https://www.lua.org/pil/contents.html'], ['Lua 5.3 manual (what norns runs)', 'https://www.lua.org/manual/5.3/'],
    ['norns studies: many tomorrows', 'https://monome.org/docs/norns/studies/'], ['LuaJIT', 'https://luajit.org/']],
};
