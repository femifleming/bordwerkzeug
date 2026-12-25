// lua, the deep chapter, part 2: strings, errors and tests, speed and presets, the capstone library,
// and the chapter's two puzzles.
import { same, steps } from './proto.js';
import { pre, esc } from './lang.js';
import { val, num, has, all, shape, tally, inOrder, stopped, textLines, timed } from './deep.js';
import { swap } from './lessons-deep.js';

const L = String.raw;
const heard = r => r.notes.join(' ') || 'nothing';

// ---------------------------------------------------------------- 12: strings in depth

const trackerCode = L`local names = {"C", "C#", "D", "D#", "E", "F", "F#", "G", "G#", "A", "A#", "B"}
local function name(n)
  return names[n % 12 + 1] .. math.floor(n / 12) - 1
end

local pattern = {
  { note = 60, vel = 127 }, { note = 63, vel = 64 },
  { note = 70, vel = 100 }, { note = 58, vel = 9 },
}

for i, s in ipairs(pattern) do
  print(i .. " " .. name(s.note) .. " " .. s.vel)
  print(string.format("note %d %.3f", s.note, 0.2))
end
`;

const headerCode = L`local header = "tempo=150 root=57 steps=8 gate=0.5"
local set = {}

-- fill set from the header: set.tempo = 150, set.root = 57 ... (numbers, not text)

local beat = 60 / set.tempo / 2            -- an eighth note, in seconds
local arp = {0, 3, 7, 12}
for i = 1, set.steps do
  local n = set.root + arp[(i - 1) % #arp + 1]
  print(string.format("note %d %.3f", n, beat * set.gate))
  print(string.format("rest %.3f", beat * (1 - set.gate)))
end
`;

const midiFn = L`local names = { c = 0, d = 2, e = 4, f = 5, g = 7, a = 9, b = 11 }
local function midi(word)
  local letter, sharp, oct = word:match("^(%a)(#?)(%d)$")
  if not letter or not names[letter] then error("not a note: " .. word, 0) end
  return (tonumber(oct) + 1) * 12 + names[letter] + (sharp == "#" and 1 or 0)
end
`;

const expandCode = midiFn + L`
-- expand("c4*3 e4") gives "c4 c4 c4 e4"
local function expand(score)
  return score
end

local score = expand("c4*3 e4 g4*2 c5")
print(score)
for word in score:gmatch("%S+") do
  print("note " .. midi(word) .. " 0.15")
end
`;

const scoreCode = midiFn + L`local function expand(score)
  return (score:gsub("(%S+)%*(%d+)", function(word, times)
    return (word .. " "):rep(tonumber(times))
  end))
end

local score = [[
# tiny score:  voice @ step length : notes     (- is a rest)
lead @ 0.2 : c5 - g4 a#4*2 - g4 -

bass @ 0.4 : c3*2 d#3 g2
]]

local function play_line(line, number)
  -- 1: a blank line, or one that starts with #: nothing to do, return
  -- 2: local voice, len, body = line:match(...)
  --    no match?  error("line " .. number .. ": expected  voice @ length : notes", 0)
  -- 3: print("at 0"), then for each word of expand(body): a rest for "-", else a note
end

local number = 0
for line in (score .. "\n"):gmatch("(.-)\n") do
  number = number + 1
  play_line(line, number)
end
print(pcall(play_line, "lead 0.2 c5", 9))
`;

const concatCode = L`if jit then jit.off() end         -- measure what norns' plain Lua would do

local function garbage(f)
  collectgarbage("collect")
  collectgarbage("stop")
  local before = collectgarbage("count")      -- kilobytes in use
  local result = f()
  local kb = collectgarbage("count") - before
  collectgarbage("restart")
  return kb, result
end

local function slow(n)            -- "x...x...x..." as one long string
  local s = ""
  for i = 1, n do
    s = s .. (i % 4 == 1 and "x" or ".")
  end
  return s
end

local function fast(n)
  -- the same string: pieces into a table, joined once at the end
  return slow(n)
end

local kb1, a = garbage(function() return slow(4000) end)
local kb2, b = garbage(function() return fast(4000) end)
print(string.format("slow %.0f KB", kb1))
print(string.format("fast %.0f KB", kb2))
print("same " .. tostring(a == b))
print(b:sub(1, 16))
`;

const splitCode = L`local function split(s, sep)
  local out, from = {}, 1
  while true do
    local a, b = s:find(sep, from)        -- where the next separator starts and ends
    if not a then break end
    out[#out + 1] = s:sub(from, a - 1)    -- the piece before it
    from = b + 1
  end
  out[#out + 1] = s:sub(from)             -- what's left
  return out
end

for _, word in ipairs(split("60,64,67", ",")) do
  print("note " .. tonumber(word) .. " 0.15")
end
for _, word in ipairs(split("72.76.79", ".")) do
  print("note " .. tonumber(word) .. " 0.15")
end
print(table.concat(split("kick.01.wav", "."), " | "))
`;

const strings = {
  id: 'strings', title: 'strings in depth', minutes: 25, bench: 'lua',
  blurb: 'string.format, patterns with captures and anchors, gsub with a function, a score format, table.concat',
  steps: [
    { say: `<p>Joining with <code>..</code> gets noisy, and gives you no say in how a number looks.
        <code>string.format</code> takes a template with <code>%</code> slots and fills them in order:</p>
        ${pre(L`%d      a whole number            %5d   padded to 5 wide     %02d  padded with zeros
%.3f    a number with 3 decimals
%s      anything, as text         %-6s  padded on the right to 6
%x %X   hexadecimal               %02X  gives 7F
%q      a string in quotes, safe to read back as Lua
%%      a real percent sign`)}
        <p>Every string carries the string functions as methods, so <code>("%02d"):format(7)</code> is the same call.</p>
        <p class="aside">On norns, <code>string.format("%d", 3.5)</code> is an error (3.5 has no whole-number form); LuaJIT
        quietly prints 3. <code>math.floor</code> first, and both agree.</p>`,
      task: 'Print each step the way a tracker shows it: the step number as 2 digits, the note name left-aligned in 3 columns, the velocity as 2 hex digits. The first row is <code>01 C4  7F</code>.',
      code: trackerCode,
      check: r => same(textLines(r), ['01 C4  7F', '02 D#4 40', '03 A#4 64', '04 A#3 09']) ? true
        : `I want <code>01 C4  7F</code>, <code>02 D#4 40</code>, <code>03 A#4 64</code>, <code>04 A#3 09</code>. Your first row is <code>${esc(textLines(r)[0] || '')}</code>.` + stopped(r),
      hints: ['<code>string.format("%02d %-3s %02X", i, name(s.note), s.vel)</code>'],
      solution: swap(trackerCode, L`  print(i .. " " .. name(s.note) .. " " .. s.vel)`, L`  print(string.format("%02d %-3s %02X", i, name(s.note), s.vel))`) },

    { say: `<p>A Lua <b>pattern</b> describes the shape of a piece of text. Letters after <code>%</code> are classes of character:</p>
        ${pre(L`%a  a letter      %d  a digit       %s  a space        %w  a letter or digit
%p  punctuation   %x  a hex digit   capitals mean NOT:  %S is anything but a space
.   any character          [abc]  one of these          [^,]  anything but a comma
+   one or more     *  zero or more     -  as few as possible     ?  optional
( ) capture: "give me this part back"`)}
        <p><code>s:gmatch(pattern)</code> is an iterator (you know how those work now): each turn of the loop gets the
        captures of the next match.</p>
        ${pre(L`for key, value in ("tempo=120 root=57"):gmatch("(%a+)=(%d+)") do
  print(key, value)     -- tempo 120, then root 57
end`)}
        <p>What comes back is always <i>text</i>. <code>tonumber("120")</code> makes a number of it.</p>`,
      task: 'Read the header into <code>set</code> with one gmatch loop. One value has a decimal point, so the second capture needs <code>[%d.]+</code> (digits and dots).',
      code: headerCode,
      check: r => {
        if (!same(r.notes, [57, 60, 64, 69, 57, 60, 64, 69])) return (r.notes.length ? `I heard ${heard(r)}: I want 57 60 64 69 twice.` : 'Nothing yet: <code>set.tempo</code> has to be a number before the sum below it.') + stopped(r);
        const first = r.events[0];
        return Math.abs(first.dur - 0.1) < 1e-6 && Math.abs(r.end - 1.6) < 1e-6 ? true : `The notes are right but the timing isn't: at tempo 150 with gate 0.5 each note lasts 0.100 s. Yours lasts ${first.dur}.`;
      },
      hints: ['<code>for key, value in header:gmatch("(%a+)=([%d.]+)") do</code>', 'Inside: <code>set[key] = tonumber(value)</code>. Square brackets, because the name is in a variable.'],
      solution: swap(headerCode, L`-- fill set from the header: set.tempo = 150, set.root = 57 ... (numbers, not text)`, L`for key, value in header:gmatch("(%a+)=([%d.]+)") do
  set[key] = tonumber(value)
end`) },

    { say: `<p><code>s:gsub(pattern, replacement)</code> gives a copy with every match replaced. The replacement can be</p>
        <p>a string, where <code>%1</code> is the first capture: <code>("c4 e4"):gsub("(%a)(%d)", "%2%1")</code> is <code>4c 4e</code>;<br>
        a table, in which each match is looked up;<br>
        a <b>function</b>, called with the captures: what it returns goes in.</p>
        ${pre(L`print(("c4 e4 g4"):gsub("%d", "5"))                             -- c5 e5 g5   3
print(("kick snare"):gsub("%a+", { kick = "x", snare = "o" }))  -- x o        2`)}
        <p>The extra number is how many replacements were made: gsub returns two values. Catch the first in a local
        (or wrap the call in brackets) so the count doesn't leak.</p>
        <p>Three more things in the editor. <code>*</code> means "repeat" in a pattern, so a real star is
        <code>%*</code>: a <code>%</code> before any punctuation makes it plain. <code>x and 1 or 0</code> is Lua's
        short "if": 1 when x is true, else 0. And <code>table.concat(list, " ")</code> joins a list into one string.</p>`,
      task: 'A shorthand: <code>c4*3</code> means c4 three times. Write <code>expand</code> with one gsub whose replacement is a function, so the score becomes <code>c4 c4 c4 e4 g4 g4 c5</code>.',
      code: expandCode,
      check: r => {
        if (!textLines(r).some(l => l.replace(/\s+/g, ' ') === 'c4 c4 c4 e4 g4 g4 c5')) return `The expanded score should print as <code>c4 c4 c4 e4 g4 g4 c5</code>` + (textLines(r)[0] ? `; I got <code>${esc(textLines(r)[0])}</code>.` : '.') + stopped(r);
        return same(r.notes, [60, 60, 60, 64, 67, 67, 72]) ? true : `I heard ${heard(r)}.` + stopped(r);
      },
      hints: ['The pattern: <code>"(%S+)%*(%d+)"</code> captures the word and the count.', 'The function: put the word into a list <code>tonumber(times)</code> times, and return <code>table.concat(list, " ")</code>.'],
      solution: swap(expandCode, L`local function expand(score)
  return score
end`, L`local function expand(score)
  local out = score:gsub("(%S+)%*(%d+)", function(word, times)
    local copies = {}
    for i = 1, tonumber(times) do copies[i] = word end
    return table.concat(copies, " ")
  end)
  return out
end`) },

    { say: `<p><b>Anchors.</b> <code>^</code> at the start of a pattern means "the match must begin where the text begins";
        <code>$</code> at the end means "and finish where it ends". Without them a pattern is happy with a match
        somewhere in the middle. An anchored pattern with captures takes a whole line apart, or refuses it:</p>
        ${pre(L`local voice, len, body = line:match("^(%a+)%s*@%s*([%d.]+)%s*:%s*(.*)$")`)}
        <p>Read it aloud: start; letters (captured); maybe spaces; an @; maybe spaces; digits and dots (captured);
        maybe spaces; a colon; maybe spaces; everything else (captured); end. If the line hasn't that shape,
        <code>match</code> returns nil: your cue to complain, <i>with the line number</i>.</p>
        <p>The score in the editor sits between <code>[[</code> and <code>]]</code>: a long string, kept as typed,
        line breaks and all. <code>error(message, 0)</code> throws the message bare, without "main.lua:12:" in front:
        it is meant for whoever wrote the score, not the Lua.</p>`,
      task: 'Finish <code>play_line</code>. Blank lines and <code>#</code> comments do nothing; a good line prints <code>at 0</code> (every voice starts together), then a note or a rest for each word; a bad line raises an error that names its line.',
      code: scoreCode,
      check: r => {
        const t = timed(r);
        const want = [[72, 0], [67, 0.4], [70, 0.6], [70, 0.8], [67, 1.2], [48, 0], [48, 0.4], [51, 0.8], [43, 1.2]];
        if (!same(r.notes, want.map(x => x[0]))) return (r.notes.length ? `I heard ${heard(r)}: I want 72 67 70 70 67 from the lead, then 48 48 51 43 from the bass.` : 'Nothing played yet.') + stopped(r);
        if (!t.every((x, i) => Math.abs(x[1] - want[i][1]) < 1e-6)) return 'The notes are right, the times are not. Each voice begins with <code>at 0</code>; <code>-</code> is a rest of the same length as a note.';
        return has(r, /^false\s.*line 9/) ? true : 'Nearly: the last line feeds in a bad line as number 9. It should print <code>false</code> and a message with "line 9" in it.';
      },
      hints: ['Step 1: <code>if line:match("^%s*$") or line:match("^%s*#") then return end</code>', 'Step 3: <code>for word in expand(body):gmatch("%S+") do</code>, then <code>if word == "-" then print("rest " .. len) else print("note " .. midi(word) .. " " .. len) end</code>.'],
      solution: swap(scoreCode, L`  -- 1: a blank line, or one that starts with #: nothing to do, return
  -- 2: local voice, len, body = line:match(...)
  --    no match?  error("line " .. number .. ": expected  voice @ length : notes", 0)
  -- 3: print("at 0"), then for each word of expand(body): a rest for "-", else a note`, L`  if line:match("^%s*$") or line:match("^%s*#") then return end
  local voice, len, body = line:match("^(%a+)%s*@%s*([%d.]+)%s*:%s*(.*)$")
  if not voice then
    error("line " .. number .. ": expected  voice @ length : notes", 0)
  end
  print("at 0")
  for word in expand(body):gmatch("%S+") do
    if word == "-" then
      print("rest " .. len)
    else
      print("note " .. midi(word) .. " " .. len)
    end
  end`) },

    { say: `<p>A string in Lua can never be changed: every <code>..</code> builds a brand-new one. In a loop,
        <code>s = s .. x</code> copies everything so far, again and again. A 4000-character pattern costs about
        8 million bytes of copying, every byte of it thrown away afterwards.</p>
        <p>The cure is in every serious Lua program: put the pieces in a table, and join once with
        <code>table.concat(pieces)</code>.</p>
        <p>Don't take it on trust. <code>garbage(f)</code> in the editor stops the garbage collector, runs f, and
        reports how many kilobytes of new memory it used. (<code>collectgarbage("count")</code> is the memory in use,
        in KB.) Run it once as it is and read the number.</p>
        <p class="aside"><code>jit.off()</code> switches off LuaJIT's compiler, which is clever enough to hide some waste.
        norns runs plain Lua 5.3, with no such help.</p>`,
      task: 'Write <code>fast</code> with a table and one <code>table.concat</code>. Same string, a tiny fraction of the garbage.',
      code: concatCode,
      check: r => {
        if (val(r, 'same') !== 'true') return 'fast(4000) should build exactly the same string as slow(4000).' + stopped(r);
        const s = num(r, 'slow'), f = num(r, 'fast');
        return f < s / 20 ? true : `slow made ${s} KB of garbage and fast made ${f} KB: no saving yet. Put each piece in a table (<code>pieces[i] = ...</code>) and <code>return table.concat(pieces)</code>.`;
      },
      hints: ['<code>local pieces = {}</code>, and in the loop <code>pieces[i] = (i % 4 == 1 and "x" or ".")</code>.', 'After the loop: <code>return table.concat(pieces)</code>.'],
      solution: swap(concatCode, L`  -- the same string: pieces into a table, joined once at the end
  return slow(n)`, L`  local pieces = {}
  for i = 1, n do
    pieces[i] = (i % 4 == 1 and "x" or ".")
  end
  return table.concat(pieces)`) },

    { say: `<p><b>Bug hunt.</b> <code>split(s, sep)</code> cuts a string at every separator. Commas work. Dots don't: the
        second loop stops with an error.</p>
        <p><code>s:find(pattern, from)</code> takes a <i>pattern</i>, and in a pattern <code>.</code> means "any
        character". So the very first character counts as a separator, and so does the next, and every piece is empty.</p>
        <p>This bug is waiting whenever a pattern is built from text you didn't type yourself: a separator, a file
        name, something from the user. Two cures:</p>
        <p><code>s:find(sep, from, true)</code>: a fourth argument of <code>true</code> means "plain text, no pattern".
        The right one here.</p>
        <p>Or escape it, when it has to go inside a bigger pattern: <code>sep:gsub("%p", "%%%0")</code> puts a
        <code>%</code> before every punctuation mark (<code>%0</code> is the whole match, <code>%%</code> a real percent sign).</p>
        <p class="aside"><code>s:sub(i, j)</code> is the piece from position i to j. Negative positions count from the end:
        <code>s:sub(-3)</code> is the last three characters.</p>`,
      task: 'Fix <code>split</code> so it works for any separator. The last line should print <code>kick | 01 | wav</code>.',
      code: splitCode,
      check: r => {
        if (!same(r.notes, [60, 64, 67, 72, 76, 79])) return `I heard ${heard(r)}: I want 60 64 67 from the commas, then 72 76 79 from the dots.` + stopped(r);
        return has(r, /^kick \| 01 \| wav$/) ? true : 'The notes are right. The last line should print <code>kick | 01 | wav</code>.';
      },
      hints: ['<code>local a, b = s:find(sep, from, true)</code>'],
      solution: swap(splitCode, L`s:find(sep, from)   `, L`s:find(sep, from, true)`) },

    { quiz: { q: `What does this print? ${pre(L`print(("hello"):gsub("l", "L"))`)}`,
        options: ['<code>heLLo</code>', '<code>heLLo  2</code>', '<code>heLlo  1</code>'], answer: 1,
        why: 'gsub replaces every match and returns two things: the new string and how many replacements it made. print shows both. Write <code>(s:gsub(...))</code> when you want only the string.',
        wrong: { 0: 'That is the string, but gsub returns a second value and print shows it.', 2: 'gsub replaces all matches unless you give it a limit as a fourth argument.' } } },
  ],
  outro: 'You can read a line of text into data, and write data back as text: half of a language. Sleepcousonique reads its dreams (<code>the voice is sine 3</code>) in C, but with this lesson\'s ideas: a shape per line, the parts captured, and an error that names the line. One thing to remember on any Lua: strings are bytes, so <code>#"ø"</code> is 2. norns\' 5.3 has a <code>utf8</code> library for counting characters; LuaJIT has none.' };

// ---------------------------------------------------------------- 13: errors, modules and tests

const tempoCode = L`local tempo = 120

local function set_tempo(bpm)
  if type(bpm) ~= "number" then
    error("tempo must be a number", 2)
  end
  if bpm < 20 or bpm > 300 then
    error({ kind = "range", min = 20, max = 300, got = bpm })
  end
  tempo = bpm
end

local function safe_tempo(bpm)
  local ok, e = pcall(set_tempo, bpm)
  -- ok: done.
  -- a range error (a table whose kind is "range"): use e.min or e.max instead.
  -- anything else: throw it again with error(e, 0)
end

for _, bpm in ipairs({140, 999, 3}) do
  safe_tempo(bpm)
  print("tempo " .. tempo)
  print(string.format("note 60 %.3f", 30 / tempo))
end
print(pcall(safe_tempo, "fast"))
`;

const traceCode = L`local function pick(scale, degree)
  return scale.notes[degree] + 12       -- scale.notes doesn't exist...
end

local function phrase(scale)
  local a = pick(scale, 1)
  local b = pick(scale, 3)
  return a, b
end

local function script()
  local a, b = phrase({ 57, 60, 64 })
  print("note " .. a .. " 0.2")
  print("note " .. b .. " 0.2")
end

script()            -- run this under xpcall instead, and print the trace
print("still running")
print("note 69 0.3")
`;

const idsCode = L`package.preload["ids"] = function()
  local M = {}
  -- a private local, and M.next() that counts 1, 2, 3 ...
  return M
end

local a = require("ids")
local b = require("ids")
print("first " .. a.next())
print("second " .. b.next())
print("same table " .. tostring(a == b))

package.loaded["ids"] = nil       -- forget it: the next require runs the module again
local c = require("ids")
print("after reload " .. c.next())
print("still the same " .. tostring(a == c))
`;

const sandboxCode = L`local good = [[
for i = 1, 3 do note(57 + i * 3) end
rest()
note(math.max(60, 72))
]]

local evil = [[
note(48)
os.exit()
]]

local function run_user(text)
  local env = {
    -- what a script may use: note(n, len), rest(len), math
  }
  local f, problem = load(text)     -- 1: give load a name ("user"), "t", and env
  -- 2: no f?  print("blocked: " .. problem) and return
  -- 3: call f under pcall; on failure print("blocked: " .. the message)
  f()
end

run_user(good)
run_user(evil)
run_user("note(60")
print("still alive")
`;

const testCode = L`-- the code under test
local function wrap(i, n)          -- step i on a loop of n steps, counting from 1
  return i % n
end

local function transpose(p, by)
  local out = {}
  for i, x in ipairs(p) do out[i] = x + by end
  return out
end

-- the framework
local passed, failed = 0, 0

local function equal(got, want)
  if got ~= want then
    error("got " .. tostring(got) .. ", wanted " .. tostring(want), 2)
  end
end

local function test(name, body)
  -- run body under pcall, count it, and print
  --   "ok   " .. name      or      "FAIL " .. name .. ": " .. the message
end

local function report()
  -- print the two counters like this:  3 passed, 1 failed
end

-- the tests
test("wrap stays inside", function() equal(wrap(2, 4), 2) end)
test("wrap goes round", function() equal(wrap(5, 4), 1) end)
test("wrap keeps the last step", function() equal(wrap(4, 4), 4) end)
test("transpose makes a new table", function()
  local p = {60, 64}
  local q = transpose(p, 12)
  equal(q[2], 76)
  equal(p[2], 64)
end)
report()
`;

const testSolved = swap(testCode, L`  -- run body under pcall, count it, and print
  --   "ok   " .. name      or      "FAIL " .. name .. ": " .. the message`, L`  local ok, e = pcall(body)
  if ok then
    passed = passed + 1
    print("ok   " .. name)
  else
    failed = failed + 1
    print("FAIL " .. name .. ": " .. tostring(e))
  end`, L`  -- print the two counters like this:  3 passed, 1 failed`, L`  print(passed .. " passed, " .. failed .. " failed")`);

const fixCode = swap(testSolved, L`end)
report()
`, L`end)
-- your two new tests go here

report()
print("probe " .. wrap(4, 4) .. " " .. wrap(0, 4) .. " " .. wrap(-1, 4) .. " " .. wrap(9, 4))
`);

const errors = {
  id: 'errors', title: 'errors, modules and tests', minutes: 25, bench: 'lua',
  blurb: 'errors that carry facts, xpcall and tracebacks, what require remembers, a sandbox, a test framework in twenty lines',
  steps: [
    { say: `<p><code>error</code> can throw <i>any</i> value, not only text. A table carries facts the catcher can act on,
        and <code>pcall</code> hands back exactly what was thrown:</p>
        ${pre(L`error({ kind = "range", min = 20, max = 300, got = bpm })`)}
        <p>The pattern for catching: look at what you got, deal with the kind you understand, and <b>throw the rest
        again</b>. Swallowing errors you don't understand is how bugs go silent.</p>
        <p>With a text message, a second argument says whom to blame. <code>error("msg")</code> names the line that
        threw; <code>error("msg", 2)</code> names the line that <i>called</i> the function (it was the caller's
        mistake); <code>error(x, 0)</code> adds no position at all.</p>`,
      task: 'Finish <code>safe_tempo</code>. A tempo out of range becomes the nearest limit (999 becomes 300, 3 becomes 20). Any other error is thrown again, so the last line prints <code>false</code> and its message.',
      code: tempoCode,
      check: r => {
        if (!inOrder(r, ['tempo 140', 'tempo 300', 'tempo 20'])) return `I want <code>tempo 140</code>, <code>tempo 300</code>, <code>tempo 20</code>. I got ${esc(all(r, /^tempo /).join(', ') || 'nothing')}.` + stopped(r);
        return has(r, /^false\s.*tempo must be a number/) ? true : 'The clamping works. But the last line asked for tempo "fast" and nobody complained: an error that is not a range error must be thrown again with <code>error(e, 0)</code>.';
      },
      hints: ['<code>if ok then return end</code>', '<code>if type(e) == "table" and e.kind == "range" then set_tempo(math.max(e.min, math.min(e.max, e.got))) else error(e, 0) end</code>'],
      solution: swap(tempoCode, L`  -- ok: done.
  -- a range error (a table whose kind is "range"): use e.min or e.max instead.
  -- anything else: throw it again with error(e, 0)`, L`  if ok then return end
  if type(e) == "table" and e.kind == "range" then
    set_tempo(math.max(e.min, math.min(e.max, e.got)))
  else
    error(e, 0)
  end`) },

    { say: `<p><code>pcall</code> tells you <i>what</i> went wrong. By the time it returns, though, the trail of who called
        whom is gone. <code>xpcall(f, handler)</code> calls your handler at the moment of the error, while the trail
        still exists, and <code>debug.traceback</code> is a ready-made handler that writes the trail down:</p>
        ${pre(L`local ok, trace = xpcall(risky, debug.traceback)
if not ok then print(trace) end`)}
        <p>Read a traceback from the top: first the error and its line, then one line per caller, innermost first.
        The bug is usually not on the first line but two or three down, where a wrong value was passed in.</p>
        <p>norns runs your script's functions protected like this. That is why a mistake in <code>key()</code> prints
        an error with a "stack traceback" in maiden, and the instrument carries on.</p>
        <p class="aside">LuaJIT and Lua 5.3 let you pass arguments along: <code>xpcall(f, handler, a, b)</code>. Plain Lua 5.1
        doesn't; there you wrap the call: <code>xpcall(function() return f(a, b) end, handler)</code>.</p>`,
      task: 'This "script" fails three calls deep and takes the whole program with it. Run <code>script</code> under xpcall with <code>debug.traceback</code>, print the trace, and let the last two lines carry on. Then read the trace: which line passed in the wrong thing?',
      code: traceCode,
      check: r => {
        if (!has(r, /^still running$/) || !same(r.notes, [69])) return 'The program still dies inside <code>script()</code>: the last note (69) never plays.' + stopped(r);
        if (!has(r, /stack traceback/)) return 'It survives now. Print the trace too: with <code>debug.traceback</code> as the handler, the second value xpcall returns is the whole trail.';
        return all(r, /main\.lua:\d+/).length >= 4 ? true : 'I expected the error line and at least three callers in the trace.';
      },
      hints: ['<code>local ok, trace = xpcall(script, debug.traceback)</code>, then <code>if not ok then print(trace) end</code>.', 'Reading it: line 2 is where it broke. Line 12 is where the mistake was made: a plain list was passed in, where <code>pick</code> wanted a table with a <code>notes</code> field.'],
      solution: swap(traceCode, L`script()            -- run this under xpcall instead, and print the trace`, L`local ok, trace = xpcall(script, debug.traceback)
if not ok then print(trace) end`) },

    { say: `<p>A module is run <b>once</b>. <code>require</code> keeps what it returned in the table
        <code>package.loaded</code>, and hands that same table to everyone who asks again. So a module's locals are
        private, lasting state, shared by the whole program.</p>
        <p>That is good (one clock, one set of ids) and now and then surprising: you edit a library, run again, and
        nothing changes, because the old one is still in the cache. On norns a script's own files are usually loaded
        with <code>include("lib/name")</code>, which runs the file fresh every time; <code>require</code> is for
        libraries that should exist once.</p>
        <p>Module manners: every name <code>local</code>; one table returned; nothing put into globals.</p>`,
      task: 'Write the module: a private counter, and <code>M.next()</code> that returns 1, 2, 3 … The lines below it show what the cache does.',
      code: idsCode,
      check: r => inOrder(r, ['first 1', 'second 2', 'same table true', 'after reload 1', 'still the same false']) ? true
        : `I want: first 1, second 2 (the same module, so the count goes on), same table true, then after the reload 1 again and false. I got ${esc(textLines(r).join(', ') || 'nothing')}.` + stopped(r),
      hints: ['<code>local last = 0</code>', '<code>function M.next() last = last + 1 return last end</code>'],
      solution: swap(idsCode, L`  -- a private local, and M.next() that counts 1, 2, 3 ...`, L`  local last = 0
  function M.next()
    last = last + 1
    return last
  end`) },

    { say: `<p>Where do globals live? In a table. <code>print</code> is just the field "print" of a table called the
        <b>environment</b>; <code>_G</code> is a name for the usual one. And a piece of code can be given a
        <i>different</i> table. That is a <b>sandbox</b>: the code reaches only what you put in.</p>
        <p><code>load(text, name, "t", env)</code> compiles text into a function whose globals are the fields of
        <code>env</code>. (<code>"t"</code> means "text only".) If the text doesn't parse, it returns nil and a message.</p>
        <p class="aside">Underneath, the Luas differ. In 5.1 every function carries an environment you can swap with
        <code>setfenv(f, env)</code>, and text is compiled with <code>loadstring</code>. From 5.2 on, a chunk's globals
        are fields of a hidden local called <code>_ENV</code>, and <code>setfenv</code> is gone. <code>load</code> with
        four arguments works in LuaJIT and on norns alike.</p>
        <p class="aside">A sandbox is not a cage. Handing over <code>math</code> itself lets a script overwrite
        <code>math.floor</code> for everyone (careful hosts pass copies); strings bring their methods with them whatever
        the environment; and nothing here stops <code>while true do end</code>: that takes a time limit from outside,
        like this bench's five seconds.</p>`,
      task: 'Finish <code>run_user</code>: each script runs in an environment holding only <code>note</code>, <code>rest</code> and <code>math</code>. Whatever goes wrong is printed as <code>blocked: …</code>, and the program lives to print its last line.',
      code: sandboxCode,
      check: r => {
        if (shape(r) !== '60 63 66 . 72 48') return `I got <code>${shape(r) || 'nothing'}</code>: the good script plays 60 63 66, a rest, 72; the evil one gets as far as its 48.` + (has(r, /^still alive$/) ? '' : ' (If it ended without a word, <code>os.exit()</code> got through: the script could still see the real globals.)') + stopped(r);
        const b = all(r, /^blocked: /);
        if (b.length !== 2) return `I want two <code>blocked:</code> lines (the script that reaches for <code>os</code>, and the one that doesn't parse). I see ${b.length}.` + stopped(r);
        return has(r, /^still alive$/) ? true : 'The last line should still print <code>still alive</code>.';
      },
      hints: ['The environment: <code>note = function(n, len) print("note " .. n .. " " .. (len or 0.15)) end</code>, the same for <code>rest</code>, and <code>math = math</code>.', '<code>local f, problem = load(text, "user", "t", env)</code>, then <code>if not f then print("blocked: " .. problem) return end</code>.', '<code>local ok, e = pcall(f)</code>, then <code>if not ok then print("blocked: " .. tostring(e)) end</code>.'],
      solution: swap(sandboxCode, L`    -- what a script may use: note(n, len), rest(len), math
  }
  local f, problem = load(text)     -- 1: give load a name ("user"), "t", and env
  -- 2: no f?  print("blocked: " .. problem) and return
  -- 3: call f under pcall; on failure print("blocked: " .. the message)
  f()`, L`    note = function(n, len) print("note " .. n .. " " .. (len or 0.15)) end,
    rest = function(len) print("rest " .. (len or 0.15)) end,
    math = math,
  }
  local f, problem = load(text, "user", "t", env)
  if not f then
    print("blocked: " .. problem)
    return
  end
  local ok, e = pcall(f)
  if not ok then print("blocked: " .. tostring(e)) end`) },

    { say: `<p>A <b>test</b> is a small program that checks another one, and says so. With <code>pcall</code> you can
        write a whole test framework in twenty lines: run each test protected, count, report, and never let one
        failure stop the rest.</p>
        ${pre(L`test("wrap goes round", function()
  equal(wrap(5, 4), 1)
end)`)}
        <p><code>equal</code> throws when the two values differ. Its <code>2</code> makes the message carry the line
        of the <i>test</i> that called it, which is where you'll want to look. <code>test</code> catches.</p>
        <p>Every test here is an example you can read: what goes in, what should come out. That makes a test file
        the most honest documentation a library has.</p>`,
      task: 'Finish <code>test</code> and <code>report</code>. Four tests run. Three pass and one fails: there is a real bug in <code>wrap</code>. Leave it for the next step.',
      code: testCode,
      check: r => {
        const t = tally(r);
        if (!t) return 'I\'m looking for a last line like <code>3 passed, 1 failed</code>.' + stopped(r);
        if (t.passed !== 3 || t.failed !== 1) return `It says ${t.passed} passed, ${t.failed} failed: with the bug still in <code>wrap</code> it should be 3 and 1. (Is each test run with <code>pcall(body)</code> and counted once?)`;
        if (all(r, /^ok\s/).length !== 3) return 'Print <code>"ok   " .. name</code> for each test that passes.';
        return has(r, /^FAIL wrap keeps the last step: .*got 0, wanted 4/) ? true : 'The failing test should print <code>FAIL</code>, its name, a colon and the message pcall gave you.';
      },
      hints: ['<code>local ok, e = pcall(body)</code>', 'If ok: add one to <code>passed</code> and print <code>"ok   " .. name</code>. Otherwise add one to <code>failed</code> and print <code>"FAIL " .. name .. ": " .. tostring(e)</code>.', 'report: <code>print(passed .. " passed, " .. failed .. " failed")</code>'],
      solution: testSolved },

    { say: `<p><b>Bug hunt</b>, the grown-up way. The failing test has already told you the function, the input, what came
        out and what should have: <code>wrap(4, 4)</code> gave 0, wanted 4.</p>
        <p>Before you fix it, write the tests you <i>don't</i> have. An encoder turned to the left asks for step 0, or
        step −1: on a loop of 4 those should be 4 and 3. A test first, then the fix, then every test green: that
        order means the bug can never quietly come back.</p>
        <p>You have met the cure: <code>(i - 1) % n + 1</code>. It leans on a kindness of Lua's: <code>%</code> always
        lands between 0 and n − 1, even for negative numbers (<code>-1 % 4</code> is 3). In C and JavaScript it
        doesn't, and the wrap needs an extra line.</p>`,
      task: 'Add a test for <code>wrap(0, 4)</code> and one for <code>wrap(-1, 4)</code>, then fix <code>wrap</code> until the report says 0 failed.',
      code: fixCode,
      check: r => {
        const t = tally(r);
        if (!t) return 'Keep the report line.' + stopped(r);
        if (val(r, 'probe') !== '4 4 3 1') return `wrap isn't right yet: the probe line reads ${val(r, 'probe') || 'nothing'} and should read 4 4 3 1 (for wrap of 4, 0, -1 and 9 on a loop of 4).`;
        if (t.failed) return `wrap is fixed, but ${t.failed} test${t.failed > 1 ? 's' : ''} still fail: read the FAIL line.`;
        return t.passed >= 6 ? true : `All green, with ${t.passed} tests. Add the two new ones (step 0 and step -1) so this bug stays fixed.`;
      },
      hints: ['<code>test("wrap from zero", function() equal(wrap(0, 4), 4) end)</code>', 'The fix: <code>return (i - 1) % n + 1</code>'],
      solution: swap(fixCode, L`  return i % n`, L`  return (i - 1) % n + 1`, L`-- your two new tests go here`, L`test("wrap from zero", function() equal(wrap(0, 4), 4) end)
test("wrap from below zero", function() equal(wrap(-1, 4), 3) end)`) },

    { quiz: { q: 'A broken word in a score should be skipped, not stop the music. Which line really protects the call to <code>parse</code>?',
        options: ['<code>local ok, n = pcall(parse(word))</code>', '<code>local ok, n = pcall(parse, word)</code>', '<code>local ok, n = pcall(parse)(word)</code>'], answer: 1,
        why: 'pcall has to do the calling itself: give it the function and the arguments separately.',
        wrong: { 0: 'This runs parse(word) first, outside any protection, and then asks pcall to call whatever came back.', 2: 'This calls parse with no word at all, then tries to call pcall\'s result (a boolean).' } } },
  ],
  outro: 'Errors with facts in them, a trace when you need the trail, a sandbox for other people\'s code, and tests. Few norns scripts ship a test file, which is a good reason for yours to: a library with tests is one you can change without fear. This app does it too: every lesson\'s solution is run against its own check before a release.' };

// ---------------------------------------------------------------- 14: speed, presets, and the capstone library

const garbageCode = L`if jit then jit.off() end          -- LuaJIT can hide garbage; norns' plain Lua can't

local function garbage(f, times)
  collectgarbage("collect")
  collectgarbage("stop")
  local before = collectgarbage("count")      -- kilobytes in use
  for i = 1, times do f(i) end
  local kb = collectgarbage("count") - before
  collectgarbage("restart")
  return kb
end

local scale = {57, 60, 62, 64, 67}
local total = 0
local function send(ev)            -- stands in for the synth
  total = total + ev.note
end

-- every tick builds a new event table, uses it once, and drops it
local function tick(i)
  local ev = { note = scale[i % #scale + 1], vel = 100, len = 0.1 }
  send(ev)
end

print(string.format("garbage %.0f KB", garbage(tick, 10000)))
print("total " .. total)
`;

const lookupCode = L`if jit then jit.off() end

-- count every global read f makes, by running it in an environment that counts
local function lookups(f, ...)
  local n = 0
  local env = setmetatable({}, { __index = function(_, k) n = n + 1 return _G[k] end })
  setfenv(f, env)                  -- Lua 5.1 and LuaJIT only
  f(...)
  setfenv(f, _G)
  return n
end

local function ms(f, ...)
  local t = os.clock()             -- seconds of processor time used so far
  for k = 1, 100 do f(...) end
  return (os.clock() - t) * 1000
end

-- a slow wave turned into semitones, added up over many steps
local function lfo(steps)
  local sum = 0
  for i = 1, steps do
    sum = sum + math.floor(math.sin(i / 16) * 12 + 0.5)
  end
  return sum
end

print("answer " .. lfo(10000))
print("lookups " .. lookups(lfo, 10000))
print(string.format("time %.1f ms", ms(lfo, 10000)))
`;

const serialCode = L`local function serialize(v)
  local kind = type(v)
  if kind == "number" then
    return string.format("%.17g", v)
  elseif kind == "string" then
    return string.format("%q", v)
  elseif kind == "boolean" then
    return tostring(v)
  elseif kind == "table" then
    local parts = {}
    -- 1: the list part, in order:      parts[#parts + 1] = serialize(item)
    -- 2: the named fields (string keys), sorted by key:
    --      parts[#parts + 1] = "[" .. serialize(key) .. "]=" .. serialize(value)
    return "{" .. table.concat(parts, ",") .. "}"
  end
  error("can't serialize a " .. kind, 2)
end

local preset = {
  name = 'dusk "A"', cutoff = 800, gate = 0.1, loop = true,
  steps = { 60, 63, 67, 70 },
  fx = { delay = { time = 0.375, feedback = 0.4 } },
}

local text = serialize(preset)
print(text)

-- read it back, and play from the copy
local copy = load("return " .. text)()
print("name " .. tostring(copy.name))
print("delay " .. tostring(copy.fx and copy.fx.delay.time))
for _, n in ipairs(copy.steps or {}) do
  print(string.format("note %d %.2f", n, copy.gate * 2))
end
`;

const presetCode = L`local defaults = { name = "untitled", cutoff = 1200, gate = 0.1, steps = { 60 } }

-- load_preset(text): a preset table, or nil and a message
local function load_preset(text)
  local f = load("return " .. text)
  return f()
end

local function show(text)
  local p, problem = load_preset(text)
  if p then
    print("ok " .. p.name .. " " .. p.cutoff .. " " .. #p.steps)
  else
    print("refused " .. tostring(problem))
  end
end

show('{["name"]="dusk",["cutoff"]=800,["steps"]={60,63,67}}')
show('{["name"]="old one"}')             -- saved before cutoff and steps existed
show('{["name"]="broken",')              -- cut off half way
show('{["name"]=os.exit()}')             -- not a preset at all
show('42')                               -- not a table
print("done")
`;

const frame = L`
-- the tests -------------------------------------------------------
local pat = require("pat")
local passed, failed = 0, 0
local function equal(got, want)
  if got ~= want then error("got " .. tostring(got) .. ", wanted " .. tostring(want), 2) end
end
local function test(name, body)
  local ok, e = pcall(body)
  if ok then passed = passed + 1 else failed = failed + 1 end
  print((ok and "ok   " or "FAIL ") .. name .. (ok and "" or ": " .. tostring(e)))
end

local p = pat.new{60, 64, 67}
test("tostring", function() equal(tostring(p), "60 64 67") end)
test("equal by value", function() equal(p, pat.new{60, 64, 67}) end)
test("not equal", function() equal(p == pat.new{60, 64}, false) end)
test("add", function() equal(p + 12, pat.new{72, 76, 79}) equal(12 + p, p + 12) end)
test("add leaves p alone", function() local q = p + 1 equal(tostring(p), "60 64 67") end)
test("concat", function() equal(p .. pat.new{72}, pat.new{60, 64, 67, 72}) end)
test("rev", function() equal(p:rev(), pat.new{67, 64, 60}) equal(p:rev():rev(), p) end)
`;

const lib1Head = L`-- pat: a tiny pattern library -------------------------------------
package.preload["pat"] = function()
  local Pat = {}
  Pat.__index = Pat

  -- Pat.new{60, 64, 67}: a pattern with its own copy of the list
  function Pat.new(list)
    local self = setmetatable({}, Pat)
    for i, x in ipairs(list or {}) do self[i] = x end
    return self
  end

  function Pat:len() return #self end
`;

const lib1Todo = L`
  -- tostring(p): "60 64 67"
  Pat.__tostring = function(self)
    return "?"
  end

  -- p == q: the same notes in the same order
  Pat.__eq = function(a, b)
    return false
  end

  -- p + 12 and 12 + p: a NEW pattern, every note moved
  Pat.__add = function(a, b)
  end

  -- p .. q: a NEW pattern, p's notes then q's
  Pat.__concat = function(a, b)
  end

  -- p:rev(): a NEW pattern, backwards
  function Pat:rev()
  end
`;

const lib1Done = L`
  -- tostring(p): "60 64 67"
  Pat.__tostring = function(self)
    return table.concat(self, " ")
  end

  -- p == q: the same notes in the same order
  Pat.__eq = function(a, b)
    if #a ~= #b then return false end
    for i = 1, #a do
      if a[i] ~= b[i] then return false end
    end
    return true
  end

  -- p + 12 and 12 + p: a NEW pattern, every note moved
  Pat.__add = function(a, b)
    if type(a) == "number" then a, b = b, a end
    local out = Pat.new()
    for i, x in ipairs(a) do out[i] = x + b end
    return out
  end

  -- p .. q: a NEW pattern, p's notes then q's
  Pat.__concat = function(a, b)
    local out = Pat.new(a)
    for _, x in ipairs(b) do out[#out + 1] = x end
    return out
  end

  -- p:rev(): a NEW pattern, backwards
  function Pat:rev()
    local out = Pat.new()
    for i = #self, 1, -1 do out[#out + 1] = self[i] end
    return out
  end
`;

const libEnd = L`
  return Pat
end
`;

const piece1 = L`print(passed .. " passed, " .. failed .. " failed")

-- a piece made with it: change this to anything you like
local piece = p .. (p + 12):rev() .. p + 7
for _, n in ipairs(piece) do
  print("note " .. n .. " 0.12")
end
`;

const lib2Todo = L`
  -- pat{60, 64}: calling the class makes a pattern (give Pat its own metatable)

  -- p(): the next note, round and round (keep the place in self.at)
  Pat.__call = function(self)
  end

  -- p:cycle(n): an iterator that gives n notes, going round as often as needed
  function Pat:cycle(n)
  end

  -- Pat.parse("60 64 67"): a pattern from text.
  -- a word that isn't a number: error("pat.parse: not a note: " .. word, 2)
  function Pat.parse(text)
  end
`;

const lib2Done = L`
  -- pat{60, 64}: calling the class makes a pattern (give Pat its own metatable)
  setmetatable(Pat, { __call = function(class, list) return class.new(list) end })

  -- p(): the next note, round and round (keep the place in self.at)
  Pat.__call = function(self)
    self.at = (self.at or 0) % #self + 1
    return self[self.at]
  end

  -- p:cycle(n): an iterator that gives n notes, going round as often as needed
  function Pat:cycle(n)
    local i = 0
    return function()
      i = i + 1
      if i <= n then return self[(i - 1) % #self + 1] end
    end
  end

  -- Pat.parse("60 64 67"): a pattern from text.
  -- a word that isn't a number: error("pat.parse: not a note: " .. word, 2)
  function Pat.parse(text)
    local out = Pat.new()
    for word in text:gmatch("%S+") do
      local n = tonumber(word)
      if not n then error("pat.parse: not a note: " .. word, 2) end
      out[#out + 1] = n
    end
    return out
  end
`;

const tests2 = L`test("call the class", function() equal(pat{60, 64}, pat.new{60, 64}) end)
test("call the pattern", function()
  local q, got = pat.new{1, 2, 3}, {}
  for i = 1, 4 do got[i] = q() end
  equal(table.concat(got, " "), "1 2 3 1")
end)
test("cycle", function()
  local got = {}
  for n in p:cycle(7) do got[#got + 1] = n end
  equal(table.concat(got, " "), "60 64 67 60 64 67 60")
end)
test("parse round trip", function() equal(pat.parse(tostring(p)), p) end)
test("parse complains", function()
  local ok, e = pcall(pat.parse, "60 sixty 67")
  equal(ok, false)
  equal(tostring(e):match("sixty"), "sixty")
end)
print(passed .. " passed, " .. failed .. " failed")

-- your piece: anything at all, as long as pat makes it
local bass = pat.parse("45 45 52 48")
for n in (bass .. bass + 3):cycle(16) do
  print("note " .. n .. " 0.12")
end
`;

const cap1Code = lib1Head + lib1Todo + libEnd + frame + piece1;
const cap1Solved = lib1Head + lib1Done + libEnd + frame + piece1;
const cap2Code = lib1Head + lib1Done + lib2Todo + libEnd + frame + tests2;
const cap2Solved = lib1Head + lib1Done + lib2Done + libEnd + frame + tests2;

const library = {
  id: 'library', title: 'speed, presets and a library of your own', minutes: 35, bench: 'lua',
  blurb: 'garbage in a clock loop, locals against globals (measured), a table to text and back, then the capstone: a pattern library with tests',
  steps: [
    { say: `<p>Lua tidies up after you. Tables, strings and closures that nothing points at any more are found and freed by
        the <b>garbage collector</b> (GC). You never free memory by hand.</p>
        <p>The price: collecting takes time, in small bursts, at moments you don't choose. In a sequencer's clock
        those bursts are <b>jitter</b>, a tick that lands late. (On norns the sound itself is made by another program,
        so the audio won't crackle. Your <i>timing</i> will wobble.)</p>
        <p>So in code that runs on every tick, make as little garbage as you can. What makes it: a table written
        with <code>{ }</code>, a string built with <code>..</code> or <code>string.format</code>, a
        <code>function() … end</code>, a <code>{...}</code>. First, measure.</p>`,
      task: 'Run it: 10000 ticks leave about 1500 KB behind, a fresh table every tick. Change <code>tick</code> so it makes less than 5 KB, with the same <code>total</code>. (One table, made once, outside the function.)',
      code: garbageCode,
      check: r => {
        if (num(r, 'total') !== 620000) return `total should stay 620000 (it is ${val(r, 'total') || 'missing'}): the same notes must still be sent.` + stopped(r);
        const kb = num(r, 'garbage');
        return kb < 5 ? true : `Still ${kb} KB of garbage for 10000 ticks: a table is being made on every tick. Make <code>ev</code> once, above <code>tick</code>, and only set <code>ev.note</code> inside.`;
      },
      hints: ['Above tick: <code>local ev = { note = 0, vel = 100, len = 0.1 }</code>', 'Inside tick: <code>ev.note = scale[i % #scale + 1]</code>, then <code>send(ev)</code>.'],
      solution: swap(garbageCode, L`local function tick(i)
  local ev = { note = scale[i % #scale + 1], vel = 100, len = 0.1 }
  send(ev)
end`, L`local ev = { note = 0, vel = 100, len = 0.1 }
local function tick(i)
  ev.note = scale[i % #scale + 1]
  send(ev)
end`) },

    { say: `<p>That trick has a price, and you should know when you're paying it: one shared table is only safe if nobody
        <i>keeps</i> it. Had <code>send</code> stored each event in a list, every entry would be the same table,
        showing the last note. Reuse what is used and forgotten; make new what is kept.</p>
        <p>Now the other classic. A <b>local</b> lives in a numbered slot: reading it is as cheap as anything in Lua.
        A <b>global</b> is a field of the environment table: every use is a lookup by name.
        <code>math.sin(x)</code> is two lookups, <code>math</code> among the globals, then <code>sin</code> inside it.
        That is why so many Lua libraries open with lines like <code>local floor = math.floor</code>.</p>
        <p><code>lookups(f)</code> in the editor counts f's global reads exactly: it runs f in an environment whose
        <code>__index</code> counts (a metatable and a sandbox, working together). <code>ms(f)</code> times it.</p>
        <p class="aside">The time moves by about a tenth on this Mac: LuaJIT is quick at lookups even with its compiler off.
        The count is exact, though, and in a loop that runs thousands of times a second it's a habit worth having.</p>`,
      task: 'Run it: 20000 global lookups for 10000 steps. Bring that to 0 without changing the answer: put the two math functions in locals above <code>lfo</code>.',
      code: lookupCode,
      check: r => {
        if (num(r, 'answer') !== 385) return `The answer should stay 385 (it is ${val(r, 'answer') || 'missing'}).` + stopped(r);
        const n = num(r, 'lookups');
        return n === 0 ? true : `Still ${n} global lookups. <code>local sin, floor = math.sin, math.floor</code> above the function, then use <code>sin</code> and <code>floor</code> inside it.`;
      },
      hints: ['<code>local sin, floor = math.sin, math.floor</code>', 'In the loop: <code>sum = sum + floor(sin(i / 16) * 12 + 0.5)</code>'],
      solution: swap(lookupCode, L`local function lfo(steps)`, L`local sin, floor = math.sin, math.floor
local function lfo(steps)`, L`math.floor(math.sin(i / 16) * 12 + 0.5)`, L`floor(sin(i / 16) * 12 + 0.5)`) },

    { say: `<p>A <b>preset</b> is a table you want back tomorrow. Tables live in memory; files hold text.
        <b>Serialising</b> is writing a value as text that can be read back. In Lua the neatest text is Lua itself:
        write the table the way you would type it, and reading it back is just running it.</p>
        ${pre(L`{["cutoff"]=800,["name"]="dusk",["steps"]={60,63,67}}`)}
        <p>The rules, one per type. A number: <code>%.17g</code>, enough digits that no value changes on the way
        there and back. A string: <code>%q</code>, which adds the quotes and escapes anything awkward inside. A
        table: curly brackets, the list part first, then each named field with its key in square brackets, keys
        <b>sorted</b>, so the same preset always gives the same text. A table inside a table? Call yourself:
        that's <b>recursion</b>.</p>
        <p class="aside">This writer has limits: a table that contains itself would never finish, and functions can't be
        written at all. norns' own <code>tab.save</code> and <code>tab.load</code> work the same way at heart: the file
        begins with <code>return {</code> and loading it means running it.</p>`,
      task: 'Write the table part of <code>serialize</code>. The lines below it read the text back and play from the copy.',
      code: serialCode,
      check: r => {
        const text = textLines(r)[0] || '';
        if (val(r, 'name') !== 'dusk "A"' || val(r, 'delay') !== '0.375' || !same(r.notes, [60, 63, 67, 70])) return `The copy isn't whole yet: I want name dusk "A", delay 0.375 and the notes 60 63 67 70 back. The text was <code>${esc(text.slice(0, 90))}</code>.` + stopped(r);
        if (Math.abs(r.events[0].dur - 0.2) > 1e-9) return 'gate should come back as 0.1 exactly.';
        return /^\{\["cutoff"\]=800,\["fx"\]=\{\["delay"\]=\{\["feedback"\]=/.test(text) && /\["steps"\]=\{60,63,67,70\}\}$/.test(text) ? true
          : 'It round-trips. Now sort the keys (collect them, <code>table.sort</code>), so the text starts <code>{["cutoff"]=800,["fx"]=</code> and is the same on every run.';
      },
      hints: ['The list part: <code>for _, item in ipairs(v) do parts[#parts + 1] = serialize(item) end</code>', 'The keys: <code>for k in pairs(v) do if type(k) == "string" then keys[#keys + 1] = k end end</code>, then <code>table.sort(keys)</code>.', 'Then <code>for _, k in ipairs(keys) do parts[#parts + 1] = "[" .. serialize(k) .. "]=" .. serialize(v[k]) end</code>.'],
      solution: swap(serialCode, L`    -- 1: the list part, in order:      parts[#parts + 1] = serialize(item)
    -- 2: the named fields (string keys), sorted by key:
    --      parts[#parts + 1] = "[" .. serialize(key) .. "]=" .. serialize(value)`, L`    for _, item in ipairs(v) do
      parts[#parts + 1] = serialize(item)
    end
    local keys = {}
    for k in pairs(v) do
      if type(k) == "string" then keys[#keys + 1] = k end
    end
    table.sort(keys)
    for _, k in ipairs(keys) do
      parts[#parts + 1] = "[" .. serialize(k) .. "]=" .. serialize(v[k])
    end`) },

    { say: `<p><b>Bug hunt</b>, of the kind that matters. The loader in the editor is two lines, and it works for the first
        preset. Each of the other four texts finds a different hole in it.</p>
        <p>Reading a preset means <i>running</i> text from a file: a preset someone sends you is a program. Three
        guards, and you own all three already:</p>
        <p><b>An empty environment.</b> <code>load(text, "preset", "t", {})</code>: the text can build tables, and can
        call nothing.</p>
        <p><b>pcall and the nil check.</b> A file cut off half way is a message, not a crash.</p>
        <p><b>Defaults through <code>__index</code>.</b> A preset saved before a setting existed still works:
        what it lacks is looked up in <code>defaults</code>.</p>
        <p class="aside">Defaults by <code>__index</code> are shared, not copied. The old preset's <code>p.steps</code>
        <i>is</i> <code>defaults.steps</code>: writing <code>p.steps[1] = 62</code> would change the default for
        everyone. Read through them; copy before you edit.</p>`,
      task: 'Rewrite <code>load_preset</code> with all three guards. It returns the table, or nil and a message. Five texts are tried: two are fine, three must be refused, and <code>done</code> must print.',
      code: presetCode,
      check: r => {
        if (!inOrder(r, ['ok dusk 800 3', 'ok old one 1200 1'])) return 'The first two should print <code>ok dusk 800 3</code> and <code>ok old one 1200 1</code> (the old one borrows cutoff and steps from <code>defaults</code>: <code>setmetatable(p, { __index = defaults })</code>).' + stopped(r);
        const refused = all(r, /^refused /).length;
        if (!has(r, /^done$/)) return 'It never reached <code>done</code>.' + (r.ok ? ' It ended without a word: <code>os.exit()</code> got through, so the environment is not empty yet.' : stopped(r));
        return refused === 3 ? true : `${refused} of the three bad texts were refused. The broken one makes <code>load</code> return nil and a message; the <code>os</code> one fails inside <code>pcall(f)</code>; <code>42</code> isn't a table.`;
      },
      hints: ['<code>local f, problem = load("return " .. text, "preset", "t", {})</code>, then <code>if not f then return nil, problem end</code>.', '<code>local ok, p = pcall(f)</code>, then <code>if not ok then return nil, p end</code>.', '<code>if type(p) ~= "table" then return nil, "not a table" end</code>, and last <code>return setmetatable(p, { __index = defaults })</code>.'],
      solution: swap(presetCode, L`  local f = load("return " .. text)
  return f()`, L`  local f, problem = load("return " .. text, "preset", "t", {})
  if not f then return nil, problem end
  local ok, p = pcall(f)
  if not ok then return nil, p end
  if type(p) ~= "table" then return nil, "not a table" end
  return setmetatable(p, { __index = defaults })`) },

    { say: `<p><b>The capstone.</b> A small pattern library, <code>pat</code>, built the way a real one is: a module, a
        type with metamethods, and its tests beside it.</p>
        <p>The tests are written. The library is a skeleton. A pattern keeps its notes in its own list part
        (<code>self[1]</code>, <code>self[2]</code> …), so <code>#p</code>, <code>ipairs(p)</code> and
        <code>table.concat(p, " ")</code> all work on it directly.</p>
        <p>Work the way the tests are ordered: <code>__tostring</code> first (every failure message uses it), then
        <code>__eq</code> (every later test compares with it), then the rest. Run after each one and watch a FAIL
        turn to ok. Nothing may change the pattern it was given: each operator returns a <b>new</b> one.</p>`,
      task: 'Fill in the five empty parts of the library until the report says <code>7 passed, 0 failed</code>. Then the piece at the bottom plays: change it if you like.',
      code: cap1Code,
      check: r => {
        const t = tally(r);
        if (!t) return 'I\'m looking for the report line (<code>7 passed, 0 failed</code>).' + stopped(r);
        if (t.failed) return `${t.passed} passed, ${t.failed} failed. The first FAIL line says what it got and what it wanted: <code>${esc((all(r, /^FAIL /)[0] || '').slice(0, 110))}</code>`;
        if (t.passed < 7) return 'Keep all seven tests.';
        return r.notes.length >= 8 ? true : 'All green. Now let the piece at the bottom play at least 8 notes.' + stopped(r);
      },
      hints: ['<code>__tostring</code>: <code>return table.concat(self, " ")</code>. <code>__eq</code>: different lengths are unequal; otherwise compare <code>a[i]</code> with <code>b[i]</code> in a loop.', '<code>__add</code>: swap if the number came first, then <code>local out = Pat.new()</code> and <code>out[i] = x + b</code> for each note of a.', '<code>__concat</code>: <code>local out = Pat.new(a)</code> copies a; then append each note of b. <code>rev</code>: a new pattern filled by a loop from <code>#self</code> down to 1.'],
      solution: cap1Solved },

    { say: `<p>The second half gives <code>pat</code> motion and memory. The editor holds the finished first half (paste
        your own over it if you like) and four new empty parts:</p>
        <p><code>pat{60, 64}</code>: calling the class makes a pattern. <code>p()</code>: the next note, round and
        round, as sequins does. <code>p:cycle(n)</code>: an iterator for <code>for</code>, a closure that counts to n.
        <code>pat.parse("60 64 67")</code>: a pattern from text, the opposite of <code>tostring</code>, with an error
        that names the bad word.</p>
        <p>The test called "parse round trip" is one line and says a great deal: write it out, read it back, get the
        same thing. Serialisers are tested exactly so.</p>
        <p>At the very bottom is a piece. It is yours: the check only wants every test green and at least 16 notes.</p>`,
      task: 'Fill in the four parts until all 12 tests pass, then make the piece at the bottom your own.',
      code: cap2Code,
      check: r => {
        const t = tally(r);
        if (!t) return 'I\'m looking for the report line (<code>12 passed, 0 failed</code>).' + stopped(r);
        if (t.failed) return `${t.passed} passed, ${t.failed} failed. The first FAIL: <code>${esc((all(r, /^FAIL /)[0] || '').slice(0, 110))}</code>`;
        if (t.passed < 12) return 'Keep all twelve tests (add more if you like).';
        return r.notes.length >= 16 ? true : `All green. The piece plays ${r.notes.length} notes: give it at least 16.` + stopped(r);
      },
      hints: ['The class: <code>setmetatable(Pat, { __call = function(class, list) return class.new(list) end })</code>. The pattern: <code>self.at = (self.at or 0) % #self + 1</code>, then <code>return self[self.at]</code>.', 'cycle: <code>local i = 0</code>, then return a function that adds 1 to i and, while <code>i &lt;= n</code>, returns <code>self[(i - 1) % #self + 1]</code>.', 'parse: a new pattern; <code>for word in text:gmatch("%S+") do</code>; <code>tonumber(word)</code> is nil for a bad word.'],
      solution: cap2Solved },

    { quiz: { q: 'Your sequencer\'s tick runs many times a beat, and every few seconds a note lands late. Which do you reach for first?',
        options: ['Call <code>collectgarbage()</code> at the start of every tick, so there is never much to collect.',
          'Measure what one tick allocates, then reuse tables and build strings ahead of time until it allocates nothing.',
          'Switch the collector off with <code>collectgarbage("stop")</code>.'], answer: 1,
        why: 'Measure, then remove the cause: a tick that makes no garbage gives the collector nothing to do. It costs you some care about shared tables, and nothing else.',
        wrong: { 0: 'A full collection is the most expensive thing the collector can do: it visits every live object. Every tick would now carry the pause you were trying to avoid.', 2: 'With the collector stopped, memory only grows. The stutter goes; some minutes later, so does the script.' } } },
  ],
  outro: 'That is a library: a module, a type with operators, an iterator, text in and out, and tests that say it works. Move what sits inside <code>package.preload["pat"] = function() … end</code> into a file <code>lib/pat.lua</code> (it already ends with <code>return Pat</code>) and a norns script can say <code>local pat = include("lib/pat")</code>; nothing in it needs changing for Lua 5.3. Then go reading: norns\' <code>sequins.lua</code> and <code>tabutil.lua</code>, and the ER-301 units in the <a href="#/track/er301">er301</a> module, which are Lua classes built on this same metatable machinery.' };

export const deepLessons2 = [strings, errors, library];

// ---------------------------------------------------------------- the chapter's puzzles

const ratioCode = L`local function gcd(a, b)            -- greatest common divisor (Euclid again)
  while b ~= 0 do a, b = b, a % b end
  return a
end

local Ratio = {}
Ratio.__index = Ratio

function Ratio.new(num, den)        -- always stored in lowest terms: 6/4 becomes 3/2
  local g = gcd(num, den)
  return setmetatable({ num = num / g, den = den / g }, Ratio)
end

-- yours: Ratio.__mul, Ratio.__tostring and Ratio:fold()

local fifth = Ratio.new(3, 2)
local r = Ratio.new(1, 1)
for i = 1, 5 do
  print(tostring(r))
  print("hz " .. 220 * r.num / r.den .. " 0.3")
  r = (r * fifth):fold()
end
`;

const gridCode = L`local grid = [[
kick:  x...x...x..x..x.
snare: ....x.......x...
hat:   ..x...x...x...xx
]]

-- one step is 0.125 s. for a hit at position p:  at (p - 1) * 0.125, then hit <name>
`;

export const deepPuzzles = [
  { id: 'lua-ratios', title: 'a stack of fifths', bench: 'lua', lang: 'lua',
    say: `<p>Just intonation tunes in whole-number ratios. A fifth is 3/2. Two fifths are 3/2 × 3/2 = 9/4, which is more
      than an octave (2/1), so it is <b>folded</b> back by halving: 9/8. Keep stacking and you get the Pythagorean scale.</p>
      <p>Make <code>Ratio</code> a real type: <code>*</code> multiplies two ratios, <code>tostring</code> gives
      <code>3/2</code>, and <code>:fold()</code> halves or doubles until the ratio is at least 1 and less than 2.</p>`,
    task: 'Stack four fifths on 1/1, folding each time. It should print 1/1, 3/2, 9/8, 27/16, 81/64 and play each one above 220 Hz.',
    code: ratioCode,
    check: r => {
      if (!same(textLines(r).slice(0, 5), ['1/1', '3/2', '9/8', '27/16', '81/64'])) return `I want 1/1, 3/2, 9/8, 27/16, 81/64. I got ${esc(textLines(r).slice(0, 5).join(', ') || 'nothing')}.` + stopped(r);
      const hz = r.events.filter(e => e.kind === 'hz').map(e => e.hz), want = [220, 330, 247.5, 371.25, 278.4375];
      return hz.length === 5 && hz.every((x, i) => Math.abs(x - want[i]) < 0.01) ? true : 'The names are right; the five <code>hz</code> lines should be 220, 330, 247.5, 371.25 and 278.4375.';
    },
    hints: ['<code>Ratio.__mul = function(a, b) return Ratio.new(a.num * b.num, a.den * b.den) end</code>: <code>new</code> does the reducing.', '<code>Ratio.__tostring = function(self) return string.format("%d/%d", self.num, self.den) end</code>', 'fold: while <code>num &gt;= 2 * den</code>, make a new Ratio with den doubled; while <code>num &lt; den</code>, with num doubled.'],
    solution: swap(ratioCode, L`-- yours: Ratio.__mul, Ratio.__tostring and Ratio:fold()`, L`Ratio.__mul = function(a, b)
  return Ratio.new(a.num * b.num, a.den * b.den)
end

Ratio.__tostring = function(self)
  return string.format("%d/%d", self.num, self.den)
end

function Ratio:fold()
  local r = self
  while r.num >= 2 * r.den do r = Ratio.new(r.num, r.den * 2) end
  while r.num < r.den do r = Ratio.new(r.num * 2, r.den) end
  return r
end`) },

  { id: 'lua-drumgrid', title: 'a drum machine in text', bench: 'lua', lang: 'lua',
    say: `<p>Three rows of sixteen steps: <code>x</code> hits, <code>.</code> doesn't. Read the grid with patterns and play
      all three rows together.</p>
      <p>One new trick: an <i>empty</i> pair of brackets in a pattern captures a <b>position</b> instead of text.
      <code>row:gmatch("()x")</code> gives the place of every x: 1, 5, 9 …</p>`,
    task: 'Play the grid: for every x, print <code>at</code> with its time, then <code>hit</code> with the row\'s name.',
    code: gridCode,
    check: r => {
      const k = steps(r, 'kick', 0.125).join(), s = steps(r, 'snare', 0.125).join(), h = steps(r, 'hat', 0.125).join();
      if (k !== '1,5,9,12,15') return 'Kicks belong on steps 1, 5, 9, 12 and 15. I got ' + (k || 'none') + '.' + stopped(r);
      if (s !== '5,13') return 'Snares on 5 and 13. I got ' + (s || 'none') + '.';
      return h === '3,7,11,15,16' ? true : 'Hats on 3, 7, 11, 15 and 16. I got ' + (h || 'none') + '.';
    },
    hints: ['The rows: <code>for name, row in grid:gmatch("(%a+):%s*([x.]+)") do</code>', 'The hits: <code>for p in row:gmatch("()x") do print("at " .. (p - 1) * 0.125) print("hit " .. name) end</code>'],
    solution: gridCode + L`for name, row in grid:gmatch("(%a+):%s*([x.]+)") do
  for p in row:gmatch("()x") do
    print("at " .. (p - 1) * 0.125)
    print("hit " .. name)
  end
end
` },
];
