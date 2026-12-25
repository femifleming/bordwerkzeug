// node tests/lua-deep.test.mjs : the lua module's deep chapter. The readers in deep.js, the shape of
// the new lessons, and (when LuaJIT is here) wrong answers that must be refused and other right
// answers that must be accepted. Every solution against its own check is lua.test.mjs's job.
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { parseOutput, parseLuaError, runLua } from '../web/tracks/lua/proto.js';
import { textLines, val, num, has, all, shape, tally, inOrder, stopped, timed } from '../web/tracks/lua/deep.js';
import { swap, deepLessons1 } from '../web/tracks/lua/lessons-deep.js';
import { deepLessons2, deepPuzzles } from '../web/tracks/lua/lessons-deep2.js';
import track from '../web/tracks/lua/track.js';

const LUAJIT = ['/opt/homebrew/bin/luajit', '/usr/local/bin/luajit', '/usr/bin/luajit'].find(p => fs.existsSync(p));

async function api(name, a) {
  assert.equal(name, 'lua.run');
  const d = fs.mkdtempSync(path.join(os.tmpdir(), 'ww-luadeep-'));
  try {
    fs.writeFileSync(path.join(d, 'main.lua'), a.code);
    const r = spawnSync(LUAJIT, ['main.lua'], { cwd: d, input: a.stdin || '', encoding: 'utf8', timeout: (a.seconds || 5) * 1000 });
    const timedOut = !!(r.error && r.error.code === 'ETIMEDOUT');
    return { ok: r.status === 0 && !timedOut, stdout: r.stdout || '', stderr: r.stderr || '', timedOut };
  } finally { fs.rmSync(d, { recursive: true, force: true }); }
}

let n = 0;
const t = (name, f) => { f(); n++; };

// ---------------------------------------------------------------- the readers

t('readers', () => {
  const r = parseOutput('calls 4\nnote 60 0.2\nrest 0.1\nhit kick\nhz 440.2 0.5\n  slow 7978 KB\nsame true\nFAIL a: main.lua:3: got 0, wanted 4\nok   b\n1 passed, 1 failed\ndone');
  assert.deepEqual(textLines(r).slice(0, 2), ['calls 4', 'slow 7978 KB']);
  assert.equal(val(r, 'calls'), '4'); assert.equal(num(r, 'calls'), 4);
  assert.equal(num(r, 'slow'), 7978); assert.equal(val(r, 'same'), 'true');
  assert.equal(val(r, 'call'), undefined, 'a key is a whole word'); assert.ok(Number.isNaN(num(r, 'nope')));
  assert.equal(val(r, 'done'), '', 'a line that is only the key');
  assert.ok(has(r, /^FAIL a: .*got 0, wanted 4/)); assert.equal(all(r, /^(ok|FAIL)\s/).length, 2);
  assert.equal(shape(r), '60 . kick 440');
  assert.deepEqual(tally(r), { passed: 1, failed: 1 });
  assert.equal(tally(parseOutput('3 passed, 0 failed\nthen more\n5 passed, 2 failed')).passed, 5, 'the last report counts');
  assert.equal(tally(parseOutput('nothing here')), null);
  assert.ok(inOrder(r, ['calls 4', 'same true', 'done'])); assert.ok(!inOrder(r, ['same true', 'calls 4']));
  assert.equal(stopped({ ok: true }), ''); assert.match(stopped({ ok: false }), /stopped/);
  assert.deepEqual(timed(parseOutput('at 0.5\nnote 60 0.2\nnote 62 0.2\nat 0\nnote 48 1')), [[60, 0.5], [62, 0.7], [48, 0]]);
  assert.deepEqual(textLines({}), []); assert.equal(shape({}), ''); assert.equal(tally({}), null);
});

t('swap', () => {
  assert.equal(swap('a b c', 'b', 'X'), 'a X c');
  assert.equal(swap('a b c', 'a', '$&', 'c', '$1'), '$& b $1', 'no $ patterns');
  assert.throws(() => swap('a b c', 'z', 'X'), /not in the starter/);
});

t('an error with no position keeps its own message', () => {
  const bare = parseLuaError("/opt/homebrew/bin/luajit: not a note: zz\nstack traceback:\n\t[C]: in function 'error'\n\tmain.lua:4: in function 'midi'\n\tmain.lua:12: in main chunk");
  assert.equal(bare.message, 'not a note: zz'); assert.equal(bare.line, 4);
  const chunk = parseLuaError("luajit: [string \"user\"]:2: attempt to index global 'os' (a nil value)\nstack traceback:\n\tmain.lua:19: in function 'run_user'");
  assert.match(chunk.message, /^attempt to index global 'os'/); assert.equal(chunk.line, 19);
  const plain = parseLuaError("/usr/local/bin/luajit: main.lua:7: attempt to call global 'prnt' (a nil value)\nstack traceback:\n\tmain.lua:7: in main chunk");
  assert.equal(plain.line, 7); assert.match(plain.friendly, /prnt/);
});

// ---------------------------------------------------------------- the chapter's shape

const deep = [...deepLessons1, ...deepLessons2];
t('shape of the chapter', () => {
  assert.equal(deep.length, 6);
  assert.deepEqual(deep.map(l => l.id), ['metatables', 'varargs', 'iterators', 'strings', 'errors', 'library']);
  // the first chapter is where it was, and the new lessons follow it
  assert.deepEqual(track.lessons.map(l => l.id), ['hello', 'loops', 'lists', 'records', 'functions', 'objects', 'modules', 'coroutines', ...deep.map(l => l.id)]);
  assert.equal(new Set(track.lessons.map(l => l.id)).size, track.lessons.length, 'lesson ids are unique');
  assert.ok(deep[0].chapter && deep[0].chapterNote, 'the first new lesson opens the chapter');
  assert.ok(deep.slice(1).every(l => !l.chapter));
  for (const l of deep) {
    assert.ok(l.steps.length >= 4 && l.steps.length <= 7, `${l.id}: ${l.steps.length} steps`);
    assert.ok(l.title && l.blurb && l.outro && l.minutes && l.bench === 'lua', l.id);
    assert.ok(l.steps.some(s => s.quiz), l.id + ' has a quiz');
    assert.ok(l.steps.some(s => /Bug hunt/i.test(s.say || '')), l.id + ' has a bug hunt');
    for (const [i, s] of l.steps.entries()) {
      const where = `${l.id} step ${i + 1}`;
      if (s.quiz) { assert.ok(s.quiz.options[s.quiz.answer] && s.quiz.why, where); assert.ok(!(s.quiz.answer in (s.quiz.wrong || {})), where + ': the right answer has no "wrong" text'); continue; }
      assert.ok(s.say && s.task && s.check && s.solution !== undefined && s.code !== undefined, where + ' has say, task, code, check, solution');
      assert.notEqual(s.code, s.solution, where);
      assert.ok(!/\/Users\/|\/opt\/homebrew/.test(s.say + s.task + s.code + s.solution), where + ': no paths');
      assert.ok(!/\/\/|\butf8\.|\btable\.pack\(/.test(s.solution.replace(/--.*$/gm, '').replace(/"[^"\n]*"/g, '""')), where + ': nothing LuaJIT lacks');
    }
  }
  assert.deepEqual(deepPuzzles.map(p => p.id), ['lua-ratios', 'lua-drumgrid']);
  assert.deepEqual(track.puzzles.map(p => p.id), ['lua-backwards', 'lua-euclid', 'lua-transpose', 'lua-pingpong', 'lua-ratios', 'lua-drumgrid']);
  const stepsNow = track.lessons.reduce((a, l) => a + l.steps.length, 0);
  assert.equal(stepsNow, 27 + deep.reduce((a, l) => a + l.steps.length, 0));
});

if (!LUAJIT) { console.log(`lua-deep: ${n} pure tests; no luajit: skipped the wrong and alternative answers`); process.exit(0); }

// ---------------------------------------------------------------- wrong answers are refused, other right answers accepted

const step = (id, k) => deep.find(l => l.id === id).steps[k - 1];
const puzzle = id => deepPuzzles.find(p => p.id === id);
let ran = 0;
async function verdict(s, code) { ran++; const r = await runLua(api, code); return [await s.check(r, {}), r]; }
async function refuses(s, code, re, why) { const [v] = await verdict(s, code); assert.notEqual(v, true, why + ': was accepted'); if (re) assert.match(String(v), re, why); }
async function accepts(s, code, why) { const [v, r] = await verdict(s, code); assert.equal(v, true, `${why}: ${v} | ${r.error || ''} | ${String(r.output).slice(0, 300)}`); }

// metatables
{
  const s = step('metatables', 2);
  await refuses(s, swap(s.code, `-- 1: make Ping fall back to Seq for anything it doesn't have`, 'setmetatable(Ping, { __index = Seq })'), /inherits/, 'chain without the override');
  const add = step('metatables', 3);
  await refuses(add, swap(add.solution, 'if type(a) == "number" then a, b = b, a end', ''), /C4 E4 G4/, '__add that forgets 7 + note');
  const strict = step('metatables', 6);
  await refuses(strict, swap(strict.code, 'synth.ocatve', 'synth.octave', 'synth.relase', 'synth.release'), /guard true/, 'typos fixed by eye, no guard');
  await refuses(strict, swap(strict.solution, 'synth.octave = 1', 'synth.ocatve = 1'), /stopped at a typo/, 'guard on, typo still there');
  const sort = step('metatables', 4);
  await accepts(sort, swap(sort.solution, 'Note.__le = function(a, b) return a.n <= b.n end', ''), '__eq and __lt are enough');
}
// functions
{
  const holes = step('varargs', 3);
  await refuses(holes, swap(holes.code, 'for i, n in ipairs({...}) do', 'local t = {...}\n  for i = 1, #t do\n    local n = t[i]'), /60 \. 64/, '# on a list with holes');
  await accepts(holes, swap(holes.code, 'for i, n in ipairs({...}) do', 'local t = { n = select("#", ...), ... }\n  for i = 1, t.n do\n    local n = t[i]'), 'a hand-made table.pack');
  const pipe = step('varargs', 5);
  await refuses(pipe, swap(pipe.solution, 'for _, f in ipairs(fs) do p = f(p) end', 'for i = #fs, 1, -1 do p = fs[i](p) end'), /right to left/, 'pipe applied right to left');
  const memo = step('varargs', 4);
  await accepts(memo, swap(memo.solution, 'local v = cache[x]\n    if v == nil then\n      v = f(x)\n      cache[x] = v\n    end\n    return v', 'if cache[x] == nil then cache[x] = f(x) end\n    return cache[x]'), 'a shorter memoize');
}
// iterators
{
  const back = step('iterators', 1);
  await refuses(back, swap(back.solution, 'return prev, t, #t + 1', 'return prev, t, #t'), /I heard/, 'starting on the last item skips it');
  const rm = step('iterators', 5);
  await accepts(rm, swap(rm.code, L`for i, n in ipairs(tune) do
  if not in_c_major[n % 12] then
    table.remove(tune, i)
  end
end`, L`local keep = {}
for _, n in ipairs(tune) do
  if in_c_major[n % 12] then keep[#keep + 1] = n end
end
tune = keep`), 'building a new list');
  const seq = step('iterators', 4);
  await accepts(seq, swap(seq.code, '  -- if v is itself an S, what we want is ITS next value\n  return v', '  while getmetatable(v) == S do v = v() end\n  return v'), 'a loop instead of an early return');
}
// strings
{
  const split = step('strings', 6);
  await accepts(split, swap(split.code, 'local out, from = {}, 1', 'sep = sep:gsub("%p", "%%%0")\n  local out, from = {}, 1'), 'escaping the separator');
  const ex = step('strings', 3);
  await accepts(ex, swap(ex.code, 'local function expand(score)\n  return score\nend', 'local function expand(score)\n  return (score:gsub("(%S+)%*(%d+)", function(w, k) return (w .. " "):rep(tonumber(k)) end))\nend'), 'expand with rep');
  await refuses(ex, swap(ex.code, 'local function expand(score)\n  return score\nend', 'local function expand(score)\n  return (score:gsub("(%S+)*(%d+)", "%1 %1"))\nend'), null, 'an unescaped star');
  const score = step('strings', 4);
  await refuses(score, swap(score.solution, '  print("at 0")\n', ''), /times/, 'voices one after the other');
  await refuses(score, swap(score.solution, L`  if not voice then
    error("line " .. number .. ": expected  voice @ length : notes", 0)
  end`, '  if not voice then return end'), /line 9/, 'a bad line swallowed');
  const fmt = step('strings', 1);
  await refuses(fmt, swap(fmt.solution, '%02d %-3s %02X', '%02d %s %x'), /01 C4/, 'no padding');
}
// errors
{
  const tempo = step('errors', 1);
  await refuses(tempo, swap(tempo.solution, 'error(e, 0)', 'tempo = 120'), /thrown again/, 'every error swallowed');
  const box = step('errors', 4);
  await refuses(box, swap(box.solution, 'load(text, "user", "t", env)', 'load(text)'), null, 'no environment given');
  await refuses(box, swap(box.solution, 'math = math,', 'math = math, os = os,'), null, 'os let in');
  const tests = step('errors', 5);
  await refuses(tests, swap(tests.solution, 'local ok, e = pcall(body)', 'local ok, e = true, body()'), null, 'tests run unprotected');
  const fix = step('errors', 6);
  await refuses(fix, swap(fix.code, 'return i % n', 'return (i - 1) % n + 1'), /two new ones/, 'fixed, no new tests');
  await refuses(fix, swap(fix.code, 'return i % n', 'if i == n then return n end return i % n'), /probe/, 'a patch for the one failing case');
}
// speed and presets
{
  const g = step('library', 1);
  await refuses(g, swap(g.solution, 'ev.note = scale[i % #scale + 1]', 'ev.note = 60'), /620000/, 'wrong notes sent');
  const ser = step('library', 3);
  const [v] = await verdict(ser, swap(ser.solution, 'table.sort(keys)', ''));
  assert.ok(v === true || /sort the keys/.test(v), 'unsorted keys round-trip, and are asked to sort: ' + v);
  await refuses(ser, swap(ser.solution, L`    for _, item in ipairs(v) do
      parts[#parts + 1] = serialize(item)
    end`, ''), /isn't whole/, 'the list part forgotten');
  const pre = step('library', 4);
  await refuses(pre, swap(pre.solution, 'return setmetatable(p, { __index = defaults })', 'return p'), null, 'no defaults');
  await refuses(pre, swap(pre.solution, '"preset", "t", {})', '"preset", "t")'), /done/, 'a preset that can call os.exit');
  await refuses(pre, swap(pre.solution, '  if type(p) ~= "table" then return nil, "not a table" end\n', ''), null, '42 taken for a preset');
}
// the capstone, written another way
{
  const cap = step('library', 5);
  await accepts(cap, swap(cap.solution, L`    if #a ~= #b then return false end
    for i = 1, #a do
      if a[i] ~= b[i] then return false end
    end
    return true`, L`    return table.concat(a, " ") == table.concat(b, " ")`), '__eq by comparing the text');
  await refuses(cap, swap(cap.solution, L`    local out = Pat.new()
    for i, x in ipairs(a) do out[i] = x + b end
    return out`, L`    for i, x in ipairs(a) do a[i] = x + b end
    return a`), /failed/, '__add that changes its pattern');
  const cap2 = step('library', 6);
  await accepts(cap2, swap(cap2.solution, L`    local i = 0
    return function()
      i = i + 1
      if i <= n then return self[(i - 1) % #self + 1] end
    end`, L`    return coroutine.wrap(function()
      for i = 1, n do coroutine.yield(self[(i - 1) % #self + 1]) end
    end)`), 'cycle as a generator');
  await refuses(cap2, swap(cap2.solution, 'for n in (bass .. bass + 3):cycle(16) do', 'for n in bass:cycle(4) do'), /16/, 'a piece of four notes');
}
// puzzles
{
  const ra = puzzle('lua-ratios');
  await refuses(ra, swap(ra.solution, 'r = (r * fifth):fold()', 'r = r * fifth'), /9\/8|1\/1/, 'no folding');
  const grid = puzzle('lua-drumgrid');
  await refuses(grid, swap(grid.solution, 'print("at " .. (p - 1) * 0.125)', 'print("at " .. p * 0.125)'), /Kicks/, 'one step late');
  await accepts(grid, grid.code + L`for line in grid:gmatch("[^\n]+") do
  local name, row = line:match("^(%a+):%s*(%S+)$")
  for i = 1, #row do
    if row:sub(i, i) == "x" then
      print("at " .. (i - 1) * 0.125)
      print("hit " .. name)
    end
  end
end
`, 'the grid read with sub');
}

console.log(`lua-deep: ${n} pure tests, ${ran} wrong and alternative answers judged as they should be`);

function L(strings, ...v) { return String.raw(strings, ...v); }
