// lua, the deep chapter, part 1: metatables, functions, iterators.
// Same bench as the first chapter: the program prints lines, the checks read them (deep.js has the readers).
import { same } from './proto.js';
import { pre, esc } from './lang.js';
import { val, num, has, shape, inOrder, stopped, textLines } from './deep.js';

const L = String.raw;                                   // Lua source as written: \n stays \n
const c = s => '<code>' + esc(s) + '</code>';
/** the solution is the starter with some parts swapped (throws when a part isn't found, so a typo can't hide) */
export function swap(code, ...pairs) {
  for (let i = 0; i < pairs.length; i += 2) {
    if (!code.includes(pairs[i])) throw new Error('swap: not in the starter: ' + pairs[i]);
    code = code.replace(pairs[i], () => pairs[i + 1]);
  }
  return code;
}
const heard = r => r.notes.join(' ') || 'nothing';

// ---------------------------------------------------------------- 9: metatables

const scaleCode = L`local minor = {0, 2, 3, 5, 7, 8, 10}

local scale = setmetatable({}, {
  __index = function(t, i)
    -- i is a degree: 1, 2, 3 ... with no upper limit
    -- return how many semitones above the root it is
  end
})

for i = 1, 15 do
  print("note " .. 57 + scale[i] .. " 0.12")
end
`;

const pingCode = L`local Seq = {}
Seq.__index = Seq

function Seq.new(notes)
  return setmetatable({ notes = notes, i = 0 }, Seq)
end

function Seq:next()
  self.i = self.i % #self.notes + 1
  return self.notes[self.i]
end

function Seq:play(count, len)
  for k = 1, count do
    print("note " .. self:next() .. " " .. len)
  end
end

-- Ping: a Seq that goes up, then back down
local Ping = {}
Ping.__index = Ping
-- 1: make Ping fall back to Seq for anything it doesn't have

function Ping.new(notes)
  local self = Seq.new(notes)        -- build it the parent's way...
  self.dir = 1
  return setmetatable(self, Ping)    -- ...then say it's a Ping
end

-- 2: function Ping:next() ... end   (turn round at both ends)

Seq.new({48, 55}):play(4, 0.15)
Ping.new({60, 64, 67, 72}):play(8, 0.15)
`;

const noteCode = L`local names = {"C", "C#", "D", "D#", "E", "F", "F#", "G", "G#", "A", "A#", "B"}

local Note = {}
Note.__index = Note

function Note.new(n)
  return setmetatable({ n = n }, Note)
end

function Note:play(len)
  print("note " .. self.n .. " " .. (len or 0.2))
end

-- tostring(note) comes here: 60 should read "C4"
Note.__tostring = function(self)
  return "?"
end

-- note + 4  and  7 + note  both come here
Note.__add = function(a, b)
end

local c = Note.new(60)
local e, g = c + 4, 7 + c
print(tostring(c) .. " " .. tostring(e) .. " " .. tostring(g))
c:play() e:play() g:play()
`;

const sortCode = L`local Note = {}
Note.__index = Note
function Note.new(n) return setmetatable({ n = n }, Note) end

-- 1: Note.__eq = function(a, b) ... end    equal when the numbers are equal
-- 2: Note.__lt = function(a, b) ... end    the lower note is "less"

print("equal " .. tostring(Note.new(60) == Note.new(60)))
print("below " .. tostring(Note.new(60) < Note.new(64)))

local chord = { Note.new(67), Note.new(60), Note.new(72), Note.new(64) }
table.sort(chord)
for _, note in ipairs(chord) do
  print("note " .. note.n .. " 0.15")
end
`;

const callCode = L`local Seq = {}
Seq.__index = Seq

function Seq.new(notes)
  return setmetatable({ notes = notes, i = 0 }, Seq)
end

-- 1: a() gives the next note, wrapping round
-- Seq.__call = function(self) ... end

-- 2: Seq{...} makes one: a metatable for the class table itself
-- setmetatable(Seq, { __call = function(class, notes) ... end })

local a = Seq{60, 63, 67}
local b = Seq{72, 70}
for k = 1, 6 do
  print("note " .. a() .. " 0.12")
  print("note " .. b() .. " 0.12")
end
`;

const strictCode = L`local synth = { cutoff = 800, release = 0.3, octave = 0 }

-- "up an octave, and ring longer"
synth.ocatve = 1
synth.relase = 0.6

for _, n in ipairs({57, 60, 64}) do
  print("note " .. n + 12 * synth.octave .. " " .. synth.release)
end

print("guard " .. tostring(pcall(function() synth.volum = 1 end)))
`;

const metatables = {
  id: 'metatables', title: 'metatables: tables with manners', minutes: 25, bench: 'lua',
  chapter: 'fluent lua', chapterNote: 'the whole language, measured: enough to write a norns library of your own',
  blurb: '__index chains and inheritance, operators for your own types, __call, __newindex',
  steps: [
    { say: `<p>In the arpeggiator lesson one line did the magic: <code>Arp.__index = Arp</code>. Time to open it up.</p>
        <p>A <b>metatable</b> is an ordinary table that you attach to another one with <code>setmetatable(t, mt)</code>.
        Lua looks in it at certain moments, for fields with fixed names that start with two underscores: the
        <b>metamethods</b>. <code>__index</code> is asked when you read a key that <i>isn't there</i>. It can be a table
        ("look in here instead") or a function: Lua calls it with the table and the missing key, and uses what it returns.</p>
        ${pre(L`local t = setmetatable({}, {
  __index = function(tbl, key)
    return key * 2
  end
})
print(t[21])           -- 42: made up on the spot
print(rawget(t, 21))   -- nil: rawget looks without asking the metatable`)}
        <p>Only missing keys go this way. A key that exists is simply read, at full speed.</p>`,
      task: 'A scale that never ends: finish <code>__index</code> so <code>scale[8]</code> is <code>scale[1]</code> an octave up, and <code>scale[15]</code> two octaves up. The loop plays 15 degrees of A minor.',
      code: scaleCode,
      check: r => same(r.notes, [0, 2, 3, 5, 7, 8, 10, 12, 14, 15, 17, 19, 20, 22, 24].map(x => 57 + x)) ? true
        : `I heard ${heard(r)}: I want 57 59 60 62 64 65 67, then the same an octave up, then 81.` + stopped(r),
      hints: ['The octave is <code>math.floor((i - 1) / #minor)</code>.', 'The degree inside the octave is <code>minor[(i - 1) % #minor + 1]</code>: the same <code>i - 1</code> trick as the sequencer wrap. Return that plus 12 times the octave.'],
      solution: swap(scaleCode, L`    -- i is a degree: 1, 2, 3 ... with no upper limit
    -- return how many semitones above the root it is`, L`    local octave = math.floor((i - 1) / #minor)
    return minor[(i - 1) % #minor + 1] + 12 * octave`) },

    { say: `<p><code>__index</code> can point at a table whose <i>own</i> metatable has an <code>__index</code>. That makes a
        chain, and a chain is all that <b>inheritance</b> is:</p>
        ${pre('a ping (the instance)  ->  Ping (its class)  ->  Seq (the parent class)')}
        <p>Ask the instance for <code>play</code>: not there. Ask Ping: not there. Ask Seq: found. It's the cascade
        again: an element's own style, then its class, then what it inherits.</p>
        <p>A child class <b>overrides</b> a method by having its own: the lookup stops at the first one found. Inside
        it, the parent's version is still there by name: <code>Seq.next(self)</code> (a dot, and self passed by hand).</p>`,
      task: 'Two things are missing. Give <code>Ping</code> a metatable that falls back to <code>Seq</code>, then write <code>Ping:next()</code> so it walks up and back down: 60 64 67 72 67 64 60 64.',
      code: pingCode,
      check: r => {
        if (!r.ok && r.notes.length <= 4) return 'Ping has no <code>play</code> yet, and nowhere to look for one: <code>setmetatable(Ping, { __index = Seq })</code>.';
        const ping = r.notes.slice(4);
        if (same(ping, [60, 64, 67, 72, 60, 64, 67, 72])) return 'Ping inherits <code>play</code> and <code>next</code> now. Next, give it its own <code>Ping:next()</code> that turns round at the ends.';
        return same(r.notes, [48, 55, 48, 55, 60, 64, 67, 72, 67, 64, 60, 64]) ? true : `I heard ${heard(r)}: I want 48 55 48 55 from the Seq, then 60 64 67 72 67 64 60 64 from the Ping.` + stopped(r);
      },
      hints: ['Move by <code>self.dir</code>: <code>self.i = self.i + self.dir</code>.', 'Then turn round: <code>if self.i &gt;= #self.notes then self.dir = -1 end</code> and <code>if self.i &lt;= 1 then self.dir = 1 end</code>.'],
      solution: swap(pingCode, `-- 1: make Ping fall back to Seq for anything it doesn't have`, `setmetatable(Ping, { __index = Seq })`,
        `-- 2: function Ping:next() ... end   (turn round at both ends)`, L`function Ping:next()
  self.i = self.i + self.dir
  if self.i >= #self.notes then self.dir = -1 end
  if self.i <= 1 then self.dir = 1 end
  return self.notes[self.i]
end`) },

    { say: `<p>Metamethods answer <b>operators</b> too. <code>a + b</code> on two tables is an error, unless a metatable has
        <code>__add</code>. <code>tostring(x)</code> asks <code>__tostring</code>. With these, a table becomes a new
        <i>kind of value</i>: here a <code>Note</code> that knows its name and can be added to.</p>
        <p>Lua calls <code>__add(a, b)</code> with the two sides in the order they were written. For
        <code>7 + c</code> the <i>number</i> arrives first. So check with <code>type(a) == "number"</code> and swap:
        <code>a, b = b, a</code> exchanges two names in one go.</p>
        <p class="aside">The others: <code>__sub __mul __div __mod __pow __unm</code> (minus sign) and <code>__concat</code> for
        <code>..</code>. On norns (Lua 5.3) there is also <code>__idiv</code> for <code>//</code>, and <code>math.floor</code>
        gives a true whole number there, so the name reads <code>C4</code> and not <code>C4.0</code>.</p>`,
      task: 'Finish <code>__tostring</code> (the name from <code>names</code>, then the octave: 60 is C4) and <code>__add</code> (a new Note, with the number on either side). It should print <code>C4 E4 G4</code> and play them.',
      code: noteCode,
      check: r => {
        if (!has(r, /^C4 E4 G4$/)) return `I want the line <code>C4 E4 G4</code>` + (textLines(r)[0] ? `; I got <code>${esc(textLines(r)[0])}</code>.` : '.') + stopped(r);
        return same(r.notes, [60, 64, 67]) ? true : `The names are right. I heard ${heard(r)}: I want 60 64 67.`;
      },
      hints: ['The name: <code>names[self.n % 12 + 1] .. math.floor(self.n / 12) - 1</code>.', 'The sum: swap if the number came first, then <code>return Note.new(a.n + b)</code>.'],
      solution: swap(noteCode, L`  return "?"`, L`  return names[self.n % 12 + 1] .. math.floor(self.n / 12) - 1`,
        L`Note.__add = function(a, b)
end`, L`Note.__add = function(a, b)
  if type(a) == "number" then a, b = b, a end   -- 7 + note: the number came first
  return Note.new(a.n + b)
end`) },

    { say: `<p><code>==</code> on two tables asks "are these the very same table?". Two Notes made separately are two tables,
        so it says false, even when both hold 60. <code>__eq</code> lets you decide what equal means.
        <code>__lt</code> answers <code>&lt;</code> (and <code>&gt;</code>, by swapping the sides); <code>__le</code>
        answers <code>&lt;=</code>.</p>
        <p><code>table.sort</code> compares with <code>&lt;</code>. So the moment <code>__lt</code> exists, a list of Notes sorts.</p>
        <p class="aside">Two rules that catch people. <code>__eq</code> is only asked when <i>both</i> sides are tables:
        <code>note == 60</code> is plain false, no call. And in Lua 5.1 and LuaJIT both sides must share the same
        <code>__eq</code> function (the same class); norns' 5.3 is more relaxed. Define <code>__le</code> as well when you
        want <code>&lt;=</code>: newer Luas no longer guess it from <code>__lt</code>.</p>`,
      task: 'Add <code>__eq</code> and <code>__lt</code> to Note. The two questions should print <code>true</code>, and the chord should play lowest note first.',
      code: sortCode,
      check: r => {
        if (val(r, 'equal') !== 'true') return 'Two Notes holding 60 should be equal: <code>Note.__eq = function(a, b) return a.n == b.n end</code>.';
        if (val(r, 'below') !== 'true') return 'Now <code>__lt</code>: 60 is below 64.' + stopped(r);
        return same(r.notes, [60, 64, 67, 72]) ? true : `I heard ${heard(r)}: sorted, the chord is 60 64 67 72.` + stopped(r);
      },
      solution: swap(sortCode, L`-- 1: Note.__eq = function(a, b) ... end    equal when the numbers are equal
-- 2: Note.__lt = function(a, b) ... end    the lower note is "less"`, L`Note.__eq = function(a, b) return a.n == b.n end
Note.__lt = function(a, b) return a.n < b.n end
Note.__le = function(a, b) return a.n <= b.n end`) },

    { say: `<p><code>__call</code> runs when a table is <i>called</i> like a function. Lua passes the table itself first,
        then the arguments. Two classic uses:</p>
        <p>A class you can call to make an instance: <code>Seq{60, 63}</code> instead of <code>Seq.new({60, 63})</code>.
        (A call with one table can drop its round brackets, like <code>require 'musicutil'</code> does with a string.)</p>
        <p>An object that does its one main job when called. norns' <b>sequins</b> library is exactly this:
        <code>s = sequins{60, 64, 67}</code>, then every <code>s()</code> is the next value.</p>
        <p>Mind which metatable is which: <code>Seq</code> is the metatable of every sequence, so
        <code>Seq.__call</code> answers <code>a()</code>. The class table <code>Seq</code> needs a metatable of its own to
        answer <code>Seq{...}</code>.</p>`,
      task: 'Write both <code>__call</code>s. Two sequences of different lengths then play in turn.',
      code: callCode,
      check: r => same(r.notes, [60, 72, 63, 70, 67, 72, 60, 70, 63, 72, 67, 70]) ? true
        : (r.notes.length ? `I heard ${heard(r)}: a goes 60 63 67 round and round, b goes 72 70.` : 'Nothing played yet: <code>Seq{...}</code> needs <code>setmetatable(Seq, { __call = function(class, notes) return class.new(notes) end })</code>.') + stopped(r),
      hints: ['<code>Seq.__call = function(self) self.i = self.i % #self.notes + 1 return self.notes[self.i] end</code>'],
      solution: swap(callCode, `-- Seq.__call = function(self) ... end`, L`Seq.__call = function(self)
  self.i = self.i % #self.notes + 1
  return self.notes[self.i]
end`, `-- setmetatable(Seq, { __call = function(class, notes) ... end })`, L`setmetatable(Seq, { __call = function(class, notes)
  return class.new(notes)
end })`) },

    { say: `<p><b>Bug hunt.</b> This script should play its three notes an octave up and ringing longer. It runs without a
        word of complaint, and nothing changes.</p>
        <p><code>__newindex</code> is the mirror of <code>__index</code>: it is asked when you <i>write</i> a key that
        isn't there yet. Give it a function that refuses, and a misspelt setting becomes a loud error instead of a
        silent new field:</p>
        ${pre(L`setmetatable(synth, {
  __newindex = function(t, key, value)
    error("no such setting: " .. tostring(key), 2)
  end
})`)}
        <p>The <code>2</code> tells <code>error</code> to blame the line that did the writing, not this one.
        This is "strict mode"; the Lua distribution has long shipped a <code>strict.lua</code> that guards the global
        table the same way, so a misspelt global can't hide.</p>
        <p class="aside"><code>__newindex</code> only sees <i>new</i> keys. To watch every write, keep the real data in a
        second, hidden table and leave the visible one empty: a <b>proxy</b>. <code>rawset(t, k, v)</code> writes
        without asking anyone.</p>`,
      task: 'Put the guard on <code>synth</code> (after it is made, before the writes). Run: the error names a line. Fix what it finds, run again, until the notes are 69 72 76 and ring for 0.6.',
      code: strictCode,
      check: r => {
        if (val(r, 'guard') !== 'false') return r.ok ? 'It still runs happily: the last line prints <code>guard true</code>, so a misspelt setting is still accepted. Add the <code>__newindex</code> guard.' : 'The guard works: it stopped at a typo. Fix that line and run again.';
        const d = r.events.filter(e => e.kind === 'note').map(e => e.dur);
        return same(r.notes, [69, 72, 76]) && d.every(x => Math.abs(x - 0.6) < 1e-9) ? true : `I heard ${heard(r)}: I want 69 72 76, each 0.6 long.`;
      },
      hints: ['Two settings are misspelt: <code>ocatve</code> and <code>relase</code>. The guard finds them one run at a time.'],
      solution: L`local synth = { cutoff = 800, release = 0.3, octave = 0 }
setmetatable(synth, {
  __newindex = function(t, key, value)
    error("no such setting: " .. tostring(key), 2)
  end
})

-- "up an octave, and ring longer"
synth.octave = 1
synth.release = 0.6

for _, n in ipairs({57, 60, 64}) do
  print("note " .. n + 12 * synth.octave .. " " .. synth.release)
end

print("guard " .. tostring(pcall(function() synth.volum = 1 end)))
` },

    { quiz: { q: `What does this print? ${pre(L`local t = setmetatable({ a = 1 }, {
  __index = function(t, k) return 99 end
})
print(t.a, t.b, rawget(t, "b"))`)}`,
        options: ['<code>1  99  nil</code>', '<code>99  99  99</code>', '<code>1  99  99</code>'], answer: 0,
        why: '__index is only asked for missing keys, so t.a is the real 1. t.b is made up on the spot (99) but never stored, so rawget, which skips the metatable, finds nothing.',
        wrong: { 1: 'A key that exists is read directly: __index never hears about t.a.', 2: 'The function returned 99 but did not store it. rawget looks only at what is really in the table.' } } },
  ],
  outro: 'A type with operators, a class chain, a callable object and a strict table: the four shapes Lua libraries are made of. One difference to carry to norns: its Lua 5.3 lets <code>__len</code> answer <code>#</code> on a table; LuaJIT and 5.1 ignore it, which is why libraries also offer a <code>:len()</code> method.' };

// ---------------------------------------------------------------- 10: functions in depth

const whereCode = L`local function where(beat)
  local bar, step
  -- 16 steps in a bar. beat 1 is bar 1 step 1; beat 17 is bar 2 step 1
  return bar, step
end

for _, beat in ipairs({1, 16, 17, 40}) do
  local bar, step = where(beat)
  print("beat " .. beat .. " is " .. tostring(bar) .. "." .. tostring(step))
end
`;

const chordCode = L`local unpack = table.unpack or unpack    -- norns (5.3) keeps it in table

local function play(n, len)
  print("note " .. n .. " " .. (len or 0.15))
end

-- chord(root, ...): play the root, then root + each interval given
local function chord(root, ...)
end

local min7 = {3, 7, 10}
chord(60, 4, 7)             -- C major
chord(57, unpack(min7))     -- A minor 7, spread out of a table
chord(55)                   -- just a G
`;

const holesCode = L`-- line(...): a phrase, where nil means "rest here"
local function line(...)
  for i, n in ipairs({...}) do
    if n then
      print("note " .. n .. " 0.15")
    else
      print("rest 0.15")
    end
  end
end

line(60, nil, 64, nil, nil)
line(67, 72)
`;

const memoCode = L`local calls = 0
local function mtof(n)               -- MIDI note to Hz (pretend it's slow)
  calls = calls + 1
  return 440 * 2 ^ ((n - 69) / 12)
end

-- memoize(f): a function that gives f's answers,
-- but calls f only once for each different argument
local function memoize(f)
  return f
end

local fast = memoize(mtof)
local riff = {57, 60, 64, 60, 57, 60, 64, 67}
for bar = 1, 4 do
  for _, n in ipairs(riff) do
    print("hz " .. fast(n) .. " 0.08")
  end
end
print("calls " .. calls)
`;

const pipeCode = L`local function transpose(n)          -- makes a transformer
  return function(p)
    local out = {}
    for i, x in ipairs(p) do out[i] = x + n end
    return out
  end
end

local function reverse(p)
  local out = {}
  for i = #p, 1, -1 do out[#out + 1] = p[i] end
  return out
end

local function first(n)               -- makes a transformer: keep the first n notes
  return function(p)
    local out = {}
    for i = 1, math.min(n, #p) do out[i] = p[i] end
    return out
  end
end

-- pipe(...): one transformer out of many, applied left to right
local function pipe(...)
end

local tune = {60, 63, 67, 70, 72}
local twist = pipe(first(3), reverse, transpose(12))
for _, n in ipairs(twist(tune)) do
  print("note " .. n .. " 0.1")
end
for _, n in ipairs(tune) do           -- the original is untouched
  print("note " .. n .. " 0.2")
end
`;

const functionsDeep = {
  id: 'varargs', title: 'functions, all the way down', minutes: 22, bench: 'lua',
  blurb: 'several results, any number of arguments, select and unpack, upvalues, memoising, functions that build functions',
  steps: [
    { say: `<p>A function can give back <b>several values</b>: <code>return bar, step</code>. Catch them with several
        names: <code>local bar, step = where(17)</code>. Too many values and the extras are dropped; too few and the
        spare names are nil. Lua's own functions do it all the time: <code>pcall</code> returns ok <i>and</i> the
        result, <code>s:find("x")</code> returns where the match starts <i>and</i> ends.</p>
        <p>One rule to learn by heart. A call gives <i>all</i> its values only when it is the <b>last thing in a
        list</b>. Anywhere else it is cut down to one, and so is a call wrapped in round brackets:</p>
        ${pre(L`local function two() return 1, 2 end
print(two())         -- 1   2
print(two(), "x")    -- 1   x     not last: cut to one
print((two()))       -- 1         brackets: cut to one`)}`,
      task: 'Finish <code>where</code>: it returns the bar and the step inside it, both counting from 1, sixteen steps to a bar.',
      code: whereCode,
      check: r => inOrder(r, ['beat 1 is 1.1', 'beat 16 is 1.16', 'beat 17 is 2.1', 'beat 40 is 3.8']) ? true
        : `I want 1.1, 1.16, 2.1 and 3.8. I got: ${esc(textLines(r).map(l => l.replace(/^beat \d+ is /, '')).join(', ') || 'nothing')}.` + stopped(r),
      hints: ['<code>local bar = math.floor((beat - 1) / 16) + 1</code>', '<code>local step = (beat - 1) % 16 + 1</code>'],
      solution: swap(whereCode, L`  local bar, step
  -- 16 steps in a bar. beat 1 is bar 1 step 1; beat 17 is bar 2 step 1`, L`  local bar = math.floor((beat - 1) / 16) + 1
  local step = (beat - 1) % 16 + 1`) },

    { say: `<p>Three dots in the parameter list take <b>any number of arguments</b>. Inside the function,
        <code>...</code> stands for all of them: collect them in a table with <code>{...}</code>, or hand them straight
        on with <code>f(...)</code>.</p>
        <p><code>unpack(t)</code> goes the other way: it spreads a list out into separate values, so a table can
        become an argument list.</p>
        ${pre(L`local function loudest(...)
  local best = 0
  for _, v in ipairs({...}) do
    if v > best then best = v end
  end
  return best
end
print(loudest(40, 127, 90))            -- 127
print(loudest(unpack({10, 20})))       -- 20`)}
        <p class="aside">Here norns differs: Lua 5.3 moved <code>unpack</code> to <code>table.unpack</code>. The first line
        of the editor, <code>local unpack = table.unpack or unpack</code>, works in both.</p>`,
      task: 'Write <code>chord(root, ...)</code>: it plays the root, then the root plus each interval it was given.',
      code: chordCode,
      check: r => same(r.notes, [60, 64, 67, 57, 60, 64, 67, 55]) ? true : `I heard ${heard(r)}: I want 60 64 67, then 57 60 64 67, then 55.` + stopped(r),
      hints: ['<code>play(root)</code>, then <code>for _, interval in ipairs({...}) do play(root + interval) end</code>.'],
      solution: swap(chordCode, L`local function chord(root, ...)
end`, L`local function chord(root, ...)
  play(root)
  for _, interval in ipairs({...}) do
    play(root + interval)
  end
end`) },

    { say: `<p><b>Bug hunt.</b> <code>line(60, nil, 64, nil, nil)</code> should be note, rest, note, rest, rest. It plays one
        note and gives up.</p>
        <p><code>ipairs</code> walks 1, 2, 3 … and stops at the first nil. And <code>#</code> won't save you: for a
        list with holes, Lua only promises <i>some</i> place where a value is followed by nil, not the true end.
        (Here <code>#{...}</code> happens to say 3. There were 5 arguments.)</p>
        <p>The exact tools are these. <code>select("#", ...)</code> counts every argument, nils and all.
        <code>select(i, ...)</code> gives the arguments from the i-th onwards; round brackets keep just the first:
        <code>(select(i, ...))</code>.</p>
        <p class="aside">Lua 5.3 has <code>table.pack(...)</code>, which builds <code>{...}</code> with the true count in a
        field <code>n</code>. In LuaJIT, write it yourself: <code>{ n = select("#", ...), ... }</code>.</p>`,
      task: 'Fix <code>line</code> so that every argument is played, including the rests at the end.',
      code: holesCode,
      check: r => shape(r) === '60 . 64 . . 67 72' ? true : `I got <code>${shape(r) || 'nothing'}</code> (a dot is a rest): I want <code>60 . 64 . . 67 72</code>.` + stopped(r),
      hints: ['<code>for i = 1, select("#", ...) do</code>', 'Inside: <code>local n = (select(i, ...))</code>'],
      solution: swap(holesCode, L`  for i, n in ipairs({...}) do`, L`  for i = 1, select("#", ...) do
    local n = (select(i, ...))`) },

    { say: `<p>When a function uses a local from outside itself, that local is called an <b>upvalue</b>. It stays alive as
        long as any function still uses it, and functions made in the same place <i>share</i> it:</p>
        ${pre(L`local function counter()
  local n = 0
  local function bump() n = n + 1 end
  local function read() return n end
  return bump, read
end
local bump, read = counter()
bump() bump()
print(read())    -- 2: both functions see the same n`)}
        <p>That is private state without any object. A famous use is <b>memoising</b>: wrap a slow function so each
        answer is worked out once, then remembered in a table only the wrapper can see.</p>
        <p><code>2 ^ x</code> is "2 to the power x": the line in <code>mtof</code> is the standard formula for a MIDI
        note's frequency (69 is the A at 440 Hz, and 12 notes double it).</p>`,
      task: 'The riff has 4 different notes but asks for a frequency 32 times. Write <code>memoize</code> so <code>mtof</code> really runs only 4 times.',
      code: memoCode,
      check: r => {
        const hz = r.events.filter(e => e.kind === 'hz');
        if (hz.length !== 32 || Math.abs(hz[0].hz - 220) > 0.01 || Math.abs(hz[7].hz - 391.995) > 0.01) return 'Keep the 32 <code>hz</code> lines, with the same frequencies as before.' + stopped(r);
        const n = num(r, 'calls');
        return n === 4 ? true : `mtof ran ${n} times: with a cache it runs 4 times, once for each different note.`;
      },
      hints: ['Inside memoize: <code>local cache = {}</code>, then return a new function of <code>x</code>.', 'That function: look in <code>cache[x]</code>; if it is nil, work it out with <code>f(x)</code> and store it; return it.'],
      solution: swap(memoCode, L`local function memoize(f)
  return f
end`, L`local function memoize(f)
  local cache = {}
  return function(x)
    local v = cache[x]
    if v == nil then
      v = f(x)
      cache[x] = v
    end
    return v
  end
end`) },

    { say: `<p>Functions are values, so a function can take functions and return one. A <b>pattern transformer</b> takes a
        list of notes and returns a new list. <code>transpose(12)</code> below doesn't transpose anything yet: it
        <i>makes</i> a transformer that will.</p>
        <p><code>pipe(f, g, h)</code> should glue any number of transformers into one, which feeds a pattern through f,
        then g, then h. Small pieces that snap together: live-coding languages are built from exactly this.</p>
        <p>Two details. <code>out[#out + 1] = x</code> appends (it is what most Lua code writes instead of
        <code>table.insert</code>). And <code>...</code> can't be used inside an inner function, because it belongs to
        the outer one: save it first with <code>local fs = {...}</code>.</p>`,
      task: 'Write <code>pipe</code>. Out should come the tune\'s first three notes, backwards, an octave up (79 75 72); then the untouched original plays.',
      code: pipeCode,
      check: r => same(r.notes, [79, 75, 72, 60, 63, 67, 70, 72]) ? true
        : (same(r.notes.slice(0, 3), [84, 82, 79]) ? 'I heard 84 82 79: that is the pipe run from right to left (transpose, reverse, then first). The first function given goes first.' : `I heard ${heard(r)}: I want 79 75 72, then the original 60 63 67 70 72.`) + stopped(r),
      hints: ['<code>local fs = {...}</code>, then <code>return function(p) ... end</code>.', 'Inside: <code>for _, f in ipairs(fs) do p = f(p) end</code>, then <code>return p</code>.'],
      solution: swap(pipeCode, L`local function pipe(...)
end`, L`local function pipe(...)
  local fs = {...}
  return function(p)
    for _, f in ipairs(fs) do p = f(p) end
    return p
  end
end`) },

    { quiz: { q: `<code>two()</code> returns <code>1, 2</code>. How many items does this table hold? ${pre('local t = { two(), two(), two() }')}`,
        options: ['3', '4', '6'], answer: 1,
        why: 'Only the last call in a list keeps all its values: 1, 1, 1, 2. Remember this on the day <code>string.gsub</code> (which returns two things) slips a mysterious number into your table.',
        wrong: { 0: 'The last call is not cut down: it adds both of its values.', 2: 'The first two calls are not last in the list, so each is cut to one value.' } } },
  ],
  outro: 'Several results, varargs and closures are how Lua libraries stay small. On norns, <code>clock.run(f, ...)</code> hands its extra arguments on to your function with exactly those three dots.' };

// ---------------------------------------------------------------- 11: iterators and generators

const backCode = L`local tune = {60, 62, 64, 67, 69}

local function prev(t, i)
  -- one step down: return i and t[i], or nothing once past the start
end

local function backwards(t)
  return prev, t, 0           -- where should a backwards walk start?
end

for i, n in backwards(tune) do
  print("step " .. i)
  print("note " .. n .. " 0.15")
end
`;

const sortedCode = L`local synth = { release = 0.5, cutoff = 800, name = "PolyPerc", attack = 0.01 }

-- sorted_pairs(t): like pairs, but in alphabetical order of key
local function sorted_pairs(t)
  local keys = {}
  -- 1: put every key of t into keys, then table.sort(keys)
  local i = 0
  return function()
    -- 2: move i on; return the key and its value (nothing at the end)
  end
end

for k, v in sorted_pairs(synth) do
  print(k .. " = " .. tostring(v))
end
`;

const leavesCode = L`local phrase = {60, {64, 67}, 72, {{76, 79}, 84}, 72}

local function leaves(tree)
  local function visit(t)
    for _, x in ipairs(t) do
      -- a table: visit it.  anything else: yield it.
    end
  end
  return coroutine.wrap(function() visit(tree) end)
end

for n in leaves(phrase) do
  print("note " .. n .. " 0.12")
end
`;

const seqCode = L`local S = {}
S.__index = S

setmetatable(S, { __call = function(class, items)
  return setmetatable({ items = items, i = 0 }, class)
end })

S.__call = function(self)
  self.i = self.i % #self.items + 1
  local v = self.items[self.i]
  -- if v is itself an S, what we want is ITS next value
  return v
end

local melody = S{60, 62, S{67, 72}}
local length = S{0.1, 0.1, 0.2}
for k = 1, 12 do
  print("note " .. melody() .. " " .. length())
end
`;

const removeCode = L`local in_c_major = { [0] = true, [2] = true, [4] = true, [5] = true, [7] = true, [9] = true, [11] = true }
local tune = {60, 61, 63, 64, 66, 68, 67, 72}

-- throw out every note that isn't in C major
for i, n in ipairs(tune) do
  if not in_c_major[n % 12] then
    table.remove(tune, i)
  end
end

for _, n in ipairs(tune) do
  print("note " .. n .. " 0.15")
end
`;

const iterators = {
  id: 'iterators', title: 'iterators and generators', minutes: 22, bench: 'lua',
  blurb: 'what for ... in really does, your own pairs, coroutines as generators, a nested sequence like sequins',
  steps: [
    { say: `<p><code>for i, n in ipairs(tune) do</code> looks like special syntax. It isn't. <code>ipairs(tune)</code> is an
        ordinary call that returns three things: a function, the table, and 0. The <code>for</code> then keeps calling
        that function with the table and the last index, until the first result is nil:</p>
        ${pre(L`for i, n in ipairs(tune) do ... end
-- is the same as
local f, t, i = ipairs(tune)
while true do
  local n
  i, n = f(t, i)
  if i == nil then break end
  ...
end`)}
        <p>So you can hand <code>for</code> a function of your own. This one is <b>stateless</b>: all it needs comes in
        as arguments, so a loop costs nothing extra.</p>
        ${pre(L`local function nextup(t, i)
  i = i + 1
  if t[i] ~= nil then return i, t[i] end
end                 -- falling off the end returns nothing: the loop stops

for i, n in nextup, tune, 0 do ... end`)}`,
      task: 'Finish <code>prev</code> and <code>backwards</code>, so the loop walks the tune from its last note to its first.',
      code: backCode,
      check: r => {
        if (!same(r.notes, [69, 67, 64, 62, 60])) return (r.notes.length ? `I heard ${heard(r)}: I want 69 67 64 62 60.` : 'Nothing played: <code>prev</code> has to return <code>i, t[i]</code> while i is 1 or more.') + stopped(r);
        return inOrder(r, ['step 5', 'step 4', 'step 3', 'step 2', 'step 1']) ? true : 'The notes are right; the positions should count 5, 4, 3, 2, 1.';
      },
      hints: ['In <code>prev</code>: <code>i = i - 1</code>, then <code>if i &gt;= 1 then return i, t[i] end</code>.', 'A backwards walk starts one past the end: <code>return prev, t, #t + 1</code>.'],
      solution: swap(backCode, L`  -- one step down: return i and t[i], or nothing once past the start`, L`  i = i - 1
  if i >= 1 then return i, t[i] end`, L`  return prev, t, 0           -- where should a backwards walk start?`, L`  return prev, t, #t + 1`) },

    { say: `<p>A <b>stateful</b> iterator keeps its place in upvalues: a closure, like <code>sequence()</code> from the
        closures lesson. <code>for</code> only needs the function; the other two values can be left out.</p>
        <p>A real need for one: <code>pairs</code> hands out a record's fields in no particular order. Print a synth's
        settings, or save a preset, and you want them sorted, the same every time. So: collect the keys, sort them,
        then give out one per call.</p>
        <p class="aside">The trade: each <code>sorted_pairs(t)</code> makes a table and a closure. Fine when saving a preset;
        wasteful sixty times a second in a redraw. norns keeps the first half of this as a tool: <code>tab.sort(t)</code>
        returns a table's keys, sorted.</p>`,
      task: 'Finish <code>sorted_pairs</code>: the settings should print in alphabetical order.',
      code: sortedCode,
      check: r => same(textLines(r), ['attack = 0.01', 'cutoff = 800', 'name = PolyPerc', 'release = 0.5']) ? true
        : (textLines(r).length ? `I got ${esc(textLines(r).map(l => l.split(' ')[0]).join(', '))}: I want attack, cutoff, name, release, each as <code>key = value</code>.` : 'Nothing printed: the function you return has to give back a key and its value.') + stopped(r),
      hints: ['Collect: <code>for k in pairs(t) do keys[#keys + 1] = k end</code>, then <code>table.sort(keys)</code>.', 'Hand out: <code>i = i + 1</code>, <code>local k = keys[i]</code>, <code>if k ~= nil then return k, t[k] end</code>.'],
      solution: swap(sortedCode, L`  -- 1: put every key of t into keys, then table.sort(keys)`, L`  for k in pairs(t) do keys[#keys + 1] = k end
  table.sort(keys)`, L`    -- 2: move i on; return the key and its value (nothing at the end)`, L`    i = i + 1
    local k = keys[i]
    if k ~= nil then return k, t[k] end`) },

    { say: `<p>Some walks are awkward to write as "give me the next one": anything nested, anything recursive. A
        <b>generator</b> turns the job inside out. Write the walk as a plain loop that <i>yields</i> each value, and let
        a coroutine hold your place.</p>
        <p><code>coroutine.wrap(f)</code> makes the coroutine and hands back a function. Each call resumes it and
        returns what it yielded. When f finishes, the call returns nothing, which is just what <code>for</code> needs to stop.</p>
        ${pre(L`local function count(n)
  return coroutine.wrap(function()
    for i = 1, n do coroutine.yield(i) end
  end)
end
for i in count(3) do print(i) end     -- 1 2 3`)}
        <p>It is the clock lesson's machinery again: there the scheduler did the resuming, here <code>for</code> does.</p>`,
      task: 'A phrase with phrases inside it. Finish <code>visit</code> so that <code>leaves(phrase)</code> gives every note, however deep. <code>type(x) == "table"</code> tells you when to go deeper.',
      code: leavesCode,
      check: r => same(r.notes, [60, 64, 67, 72, 76, 79, 84, 72]) ? true : (r.notes.length ? `I heard ${heard(r)}: I want 60 64 67 72 76 79 84 72.` : 'Nothing played yet: <code>coroutine.yield(x)</code> hands a note out to the for loop.') + stopped(r),
      hints: ['<code>if type(x) == "table" then visit(x) else coroutine.yield(x) end</code>'],
      solution: swap(leavesCode, L`      -- a table: visit it.  anything else: yield it.`, L`      if type(x) == "table" then
        visit(x)
      else
        coroutine.yield(x)
      end`) },

    { say: `<p>norns has a small library called <b>sequins</b>. <code>sequins{60, 64, 67}</code> makes a sequence; calling
        it gives the next value, for ever; and a sequins <i>inside</i> a sequins moves on one step each time the outer
        one reaches it:</p>
        ${pre('S{60, 62, S{67, 72}}    gives    60 62 67   60 62 72   60 62 67 ...')}
        <p>You own every part of that already: a class, <code>__call</code> for "next", and one question, "is this
        value one of us?", which is <code>getmetatable(v) == S</code>. (The real sequins asks it in those very words.)</p>
        <p>Because the inner call goes through the same function, nesting works to any depth for free.</p>`,
      task: 'One line is missing in <code>S.__call</code>. With it, the melody plays 60 62 67, 60 62 72, and round again.',
      code: seqCode,
      check: r => same(r.notes, [60, 62, 67, 60, 62, 72, 60, 62, 67, 60, 62, 72]) ? true : `I heard ${heard(r)}: I want 60 62 67 60 62 72, twice.` + stopped(r),
      hints: ['<code>if getmetatable(v) == S then return v() end</code>'],
      solution: swap(seqCode, L`  -- if v is itself an S, what we want is ITS next value`, L`  if getmetatable(v) == S then return v() end`) },

    { say: `<p><b>Bug hunt.</b> This should throw out every note that isn't in C major. Wrong notes survive.</p>
        <p>First, new syntax on line 1: <code>{ [0] = true, [2] = true }</code>. Square brackets in a table let
        <i>any</i> value be a key, here the numbers 0 to 11. A table of <code>thing = true</code> is a <b>set</b>:
        "is it in?" is one lookup.</p>
        <p>The bug: <code>table.remove(tune, i)</code> slides everything after i down by one. The item that was next
        is now sitting <i>at</i> i, and the loop moves on to i + 1. It is never looked at.</p>
        <p>Two honest fixes: walk backwards (<code>for i = #tune, 1, -1 do</code>), so the sliding happens behind you;
        or build a new list of the keepers. The same trap waits in every list of voices and running clocks.</p>
        <p class="aside">With <code>pairs</code> the rule is: you may change or clear (set to nil) the field you were just
        given, but never <i>add</i> new keys during the walk.</p>`,
      task: 'Fix the loop so that only 60 64 67 72 are left.',
      code: removeCode,
      check: r => same(r.notes, [60, 64, 67, 72]) ? true : `I heard ${heard(r)}: I want 60 64 67 72.` + (r.notes.includes(63) ? ' 63 came right after a removed note, so it was skipped.' : '') + stopped(r),
      hints: ['<code>for i = #tune, 1, -1 do</code> and test <code>tune[i]</code>.'],
      solution: swap(removeCode, L`for i, n in ipairs(tune) do
  if not in_c_major[n % 12] then`, L`for i = #tune, 1, -1 do
  if not in_c_major[tune[i] % 12] then`) },

    { quiz: { q: `How many times does this loop run? ${pre(L`for i, v in ipairs({10, 20, nil, 40}) do
  print(v)
end`)}`,
        options: ['4 times', '2 times', '3 times'], answer: 1,
        why: 'ipairs stops at the first nil: 10, 20, and out. That is why a rest in a list of notes should be a real value, like <code>false</code> or <code>"-"</code>, and never nil.',
        wrong: { 0: 'ipairs never sees past a nil, so 40 is not reached.', 2: 'The nil itself is not visited: it is the signal to stop.' } } },
  ],
  outro: 'Lua\'s own <code>string.gmatch</code> and <code>io.lines</code> are iterators built just like yours. And <code>lua/lib/sequins.lua</code> in the norns source is the real thing: a few hundred lines, and you now know every construct in it.' };

export const deepLessons1 = [metatables, functionsDeep, iterators];
