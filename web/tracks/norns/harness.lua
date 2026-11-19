-- harness.lua: a tiny matron, in Lua, for the norns bench.
--
-- Run as:  luajit harness.lua script.lua
-- It gives the script norns-style globals (screen, clock, metro, params, engine, util, musicutil),
-- loads it, calls init() and redraw(), then reads event lines from stdin:
--   key n z      enc n d      tick ms      redraw      param id value      sync n      quit
-- and prints lines the page reads: draw commands (clear, level 15, move x y, line x y, rect x y w h,
-- circle x y r, stroke, fill, text s, update), sounds (engine hz 440), print <text>, error <text>,
-- pdef / pval (params), sync n. Time is virtual: it only moves on "tick", so checks are exact.

local out = io.stdout
out:setvbuf("full")
local function emit(s) out:write(s, "\n") end
local function num(x) return tostring(tonumber(x) or 0) end
local real_print = print

print = function(...)
  local t = {}
  for i = 1, select("#", ...) do t[i] = tostring((select(i, ...))) end
  for line in (table.concat(t, "\t") .. "\n"):gmatch("([^\n]*)\n") do emit("print " .. line) end
end

-- ---------------------------------------------------------------- screen
screen = {}
local function txt(s) return (tostring(s):gsub("[\r\n]", " ")) end
function screen.clear() emit("clear") end
function screen.level(l) emit("level " .. num(l)) end
function screen.move(x, y) emit("move " .. num(x) .. " " .. num(y)) end
function screen.move_rel(x, y) emit("move_rel " .. num(x) .. " " .. num(y)) end
function screen.line(x, y) emit("line " .. num(x) .. " " .. num(y)) end
function screen.line_rel(x, y) emit("line_rel " .. num(x) .. " " .. num(y)) end
function screen.rect(x, y, w, h) emit("rect " .. num(x) .. " " .. num(y) .. " " .. num(w) .. " " .. num(h)) end
function screen.circle(x, y, r) emit("circle " .. num(x) .. " " .. num(y) .. " " .. num(r)) end
function screen.arc(x, y, r, a1, a2) emit("arc " .. num(x) .. " " .. num(y) .. " " .. num(r) .. " " .. num(a1) .. " " .. num(a2)) end
function screen.pixel(x, y) emit("rect " .. num(math.floor(x)) .. " " .. num(math.floor(y)) .. " 1 1") end
function screen.stroke() emit("stroke") end
function screen.fill() emit("fill") end
function screen.close() emit("close") end
function screen.text(s) emit("text " .. txt(s)) end
function screen.text_right(s) emit("text_right " .. txt(s)) end
function screen.text_center(s) emit("text_center " .. txt(s)) end
function screen.text_extents(s) local n = #tostring(s) return math.max(0, n * 4 - 1), 5 end
function screen.font_size(n) emit("font_size " .. num(n)) end
function screen.font_face(n) end
function screen.aa(n) end
function screen.line_width(w) emit("line_width " .. num(w)) end
function screen.update() emit("update") end
function screen.ping() end

-- ---------------------------------------------------------------- engine (PolyPerc-like: the page plays it)
engine = setmetatable({ name = nil }, { __index = function(t, k)
  return function(...)
    local a = {}
    for i = 1, select("#", ...) do a[i] = tostring((select(i, ...))) end
    emit("engine " .. k .. " " .. table.concat(a, " "))
  end
end })

-- ---------------------------------------------------------------- util, musicutil, controlspec
util = {}
function util.clamp(x, lo, hi) return math.min(math.max(x, lo), hi) end
function util.wrap(n, lo, hi) local r = hi - lo + 1; return ((n - lo) % r) + lo end
function util.round(x, q) q = q or 1; return math.floor(x / q + 0.5) * q end
function util.linlin(a, b, c, d, x) if x <= a then return c elseif x >= b then return d end return (x - a) / (b - a) * (d - c) + c end


musicutil = {}
local SCALES = { major = {0, 2, 4, 5, 7, 9, 11, 12}, ionian = {0, 2, 4, 5, 7, 9, 11, 12}, ["natural minor"] = {0, 2, 3, 5, 7, 8, 10, 12},
  minor = {0, 2, 3, 5, 7, 8, 10, 12}, aeolian = {0, 2, 3, 5, 7, 8, 10, 12}, dorian = {0, 2, 3, 5, 7, 9, 10, 12},
  ["major pentatonic"] = {0, 2, 4, 7, 9, 12}, ["minor pentatonic"] = {0, 3, 5, 7, 10, 12} }
function musicutil.note_num_to_freq(n) return 440 * 2 ^ ((n - 69) / 12) end
function musicutil.generate_scale(root, kind, octaves)
  local iv = SCALES[string.lower(kind or "major")] or SCALES.major
  octaves = octaves or 1
  local per, out = #iv - 1, {}
  for i = 1, octaves * #iv - (octaves - 1) do
    out[i] = root + math.floor((i - 1) / per) * 12 + iv[(i - 1) % per + 1]
  end
  return out
end
local NAMES = {"C", "C#", "D", "D#", "E", "F", "F#", "G", "G#", "A", "A#", "B"}
function musicutil.note_num_to_name(n, oct) return NAMES[n % 12 + 1] .. (oct and tostring(math.floor(n / 12) - 1) or "") end

controlspec = {}
function controlspec.new(min, max, warp, step, default, units, quantum, wrap)
  return { minval = min or 0, maxval = max or 1, warp = warp or "lin", step = step or 0, default = default or min or 0,
    units = units or "", quantum = quantum or 0.01, wrap = wrap or false }
end
function controlspec.def(a) return controlspec.new(a.min, a.max, a.warp, a.step, a.default, a.units, a.quantum, a.wrap) end
controlspec.FREQ = controlspec.new(20, 20000, "exp", 0, 440, "Hz")
controlspec.AMP = controlspec.new(0, 1, "lin", 0, 0, "")
controlspec.UNIPOLAR = controlspec.new(0, 1, "lin", 0, 0, "")
controlspec.BIPOLAR = controlspec.new(-1, 1, "lin", 0, 0, "")
local function map(s, raw)
  local v
  if s.warp == "exp" and s.minval > 0 then v = s.minval * (s.maxval / s.minval) ^ raw else v = s.minval + raw * (s.maxval - s.minval) end
  if s.step > 0 then v = math.floor(v / s.step + 0.5) * s.step end
  return v
end
local function unmap(s, v)
  if s.warp == "exp" and s.minval > 0 then return math.log(v / s.minval) / math.log(s.maxval / s.minval) end
  return (v - s.minval) / (s.maxval - s.minval)
end

package.preload["musicutil"] = function() return musicutil end
package.preload["util"] = function() return util end
package.preload["controlspec"] = function() return controlspec end

-- ---------------------------------------------------------------- params (a simple PARAMETERS menu)
params = { list = {}, by = {} }
local tempo = 90                       -- norns' default clock tempo
local function show(p)
  if p.kind == "option" then return tostring(p.options[p.value]) end
  if p.formatter then local ok, s = pcall(p.formatter, p) if ok then return tostring(s) end end
  if p.kind == "control" then
    local v = p.value
    local s = (math.abs(v) >= 100 or v == math.floor(v)) and string.format("%d", math.floor(v + 0.5)) or string.format("%.2f", v)
    return s .. (p.spec.units ~= "" and (" " .. p.spec.units) or "")
  end
  return tostring(p.value)
end
local function announce(p) emit("pval\t" .. p.id .. "\t" .. show(p)) end
local function addp(p)
  p.name = p.name or p.id
  table.insert(params.list, p); params.by[p.id] = p
  emit("pdef\t" .. p.id .. "\t" .. p.name .. "\t" .. p.kind)
  announce(p)
end
function params:add_number(id, name, min, max, default, formatter, wrap)
  addp({ id = id, name = name, kind = "number", min = min or 0, max = max or 100, value = default or min or 0, formatter = formatter, wrap = wrap })
end
function params:add_option(id, name, options, default)
  addp({ id = id, name = name, kind = "option", options = options, min = 1, max = #options, value = default or 1 })
end
function params:add_control(id, name, spec, formatter)
  spec = spec or controlspec.UNIPOLAR
  local p = { id = id, name = name, kind = "control", spec = spec, formatter = formatter }
  p.raw = unmap(spec, spec.default); p.value = map(spec, p.raw)
  addp(p)
end
function params:add_separator(name) emit("pdef\t_sep" .. #params.list .. "\t" .. tostring(name or "") .. "\tseparator") end
function params:add(a)
  if a.type == "number" then self:add_number(a.id, a.name, a.min, a.max, a.default, a.formatter, a.wrap)
  elseif a.type == "option" then self:add_option(a.id, a.name, a.options, a.default)
  elseif a.type == "control" then self:add_control(a.id, a.name, a.controlspec, a.formatter)
  elseif a.type == "separator" then self:add_separator(a.name) end
  if a.action then self:set_action(a.id, a.action) end
end
local function lookup(id)
  local p = params.by[id]
  if not p then error("there's no param called '" .. tostring(id) .. "' (add it first)", 3) end
  return p
end
function params:get(id)
  if id == "clock_tempo" then return tempo end
  return lookup(id).value
end
function params:string(id) return show(lookup(id)) end
function params:set_action(id, f) lookup(id).action = f end
function params:set(id, v, silent)
  if id == "clock_tempo" then tempo = v return end
  local p = lookup(id)
  if p.kind == "control" then
    p.raw = math.min(1, math.max(0, unmap(p.spec, v))); p.value = map(p.spec, p.raw)
  else
    v = math.floor(v + 0.5)
    if p.wrap then v = (v - p.min) % (p.max - p.min + 1) + p.min end
    p.value = math.min(p.max, math.max(p.min, v))
  end
  announce(p)
  if p.action and not silent then p.action(p.value) end
end
function params:delta(id, d)
  local p = lookup(id)
  if p.kind == "control" then
    p.raw = math.min(1, math.max(0, p.raw + d * p.spec.quantum)); p.value = map(p.spec, p.raw)
    announce(p)
    if p.action then p.action(p.value) end
  else self:set(id, p.value + d) end
end
function params:bang() for _, p in ipairs(self.list) do if p.action then p.action(p.value) end end end
function params:default() end
function params:read() end
function params:write() end

-- ---------------------------------------------------------------- clock (coroutines) and metro
local now_s = 0                    -- virtual time, in seconds
local sleepers = {}                -- id -> { co, wake }
local next_id = 1
clock = {}
local function resume(id, ...)
  local s = sleepers[id]
  if not s then return end
  local ok, mode, value = coroutine.resume(s.co, ...)
  if not ok then sleepers[id] = nil; error(mode, 0) end
  if coroutine.status(s.co) == "dead" then sleepers[id] = nil return end
  if mode == "sleep" then s.wake = now_s + math.max(0, tonumber(value) or 0)
  elseif mode == "sync" then
    local q = math.max(1e-6, tonumber(value) or 1)
    local beat = now_s * tempo / 60
    s.wake = (math.floor(beat / q + 1e-9) + 1) * q * 60 / tempo
  else s.wake = now_s end
end
function clock.run(f, ...)
  local id = next_id; next_id = next_id + 1
  sleepers[id] = { co = coroutine.create(f), wake = now_s }
  resume(id, ...)
  return id
end
function clock.sleep(s) return coroutine.yield("sleep", s) end
function clock.sync(b) return coroutine.yield("sync", b) end
function clock.cancel(id) sleepers[id] = nil end
function clock.get_beats() return now_s * tempo / 60 end
function clock.get_tempo() return tempo end
function clock.get_beat_sec() return 60 / tempo end
clock.internal = { set_tempo = function(b) tempo = b end }

metro = {}
local metros = {}
function metro.init(arg, time, count)
  local m = { time = time or 1, count = count or -1, running = false, stage = 0, next = 0 }
  if type(arg) == "table" then m.event = arg.event; m.time = arg.time or m.time; m.count = arg.count or m.count else m.event = arg end
  function m:start(t, c, stage)
    if t then self.time = t end
    if c then self.count = c end
    self.stage = (stage or 1) - 1; self.running = true; self.next = now_s + self.time
    metros[self] = true
  end
  function m:stop() self.running = false; metros[self] = nil end
  return m
end

midi = { connect = function() return {
  note_on = function(self, n, v, ch) emit("midi note_on " .. num(n) .. " " .. num(v or 100)) end,
  note_off = function(self, n) emit("midi note_off " .. num(n)) end,
  cc = function() end, event = nil } end }

-- ---------------------------------------------------------------- running the script
local function report(err)
  local msg = tostring(err):gsub("\n.*", "")
  emit("error " .. msg)
end
local function call(f, ...) if type(f) == "function" then local ok, e = xpcall(f, debug.traceback, ...) if not ok then report(e) end end end
local function call_global(name, ...) local f = rawget(_G, name) if type(f) == "function" then call(f, ...) end end

local function advance(ms)
  local target = now_s + ms / 1000
  for guard = 1, 20000 do
    local best, bt = nil, target + 1
    for id, s in pairs(sleepers) do if s.wake <= target and s.wake < bt then best, bt = { "clock", id }, s.wake end end
    for m in pairs(metros) do if m.running and m.next <= target and m.next < bt then best, bt = { "metro", m }, m.next end end
    if not best then break end
    now_s = math.max(now_s, bt)
    if best[1] == "clock" then
      local ok, e = pcall(resume, best[2])
      if not ok then report(e) end
    else
      local m = best[2]
      m.stage = m.stage + 1; m.next = m.next + math.max(0.001, m.time)
      if m.count > 0 and m.stage >= m.count then m:stop() end
      call(m.event, m.stage)
    end
    if guard == 20000 then report("a clock or metro ran 20000 times in one tick: does it sleep for 0 seconds?"); sleepers = {}; metros = {} end
  end
  now_s = target
end

local chunk, err = loadfile(arg[1] or "script.lua")
if not chunk then report(err); out:flush() else
  local ok, e = xpcall(chunk, debug.traceback)
  if not ok then report(e) end
  if engine.name then emit("engine_name " .. tostring(engine.name)) end
  call_global("init")
  call_global("redraw")
  emit("ready")
end
out:flush()

for line in io.lines() do
  local w = {}
  for x in line:gmatch("%S+") do w[#w + 1] = x end
  local c = w[1]
  if c == "key" then call_global("key", tonumber(w[2]), tonumber(w[3]))
  elseif c == "enc" then call_global("enc", tonumber(w[2]), tonumber(w[3]))
  elseif c == "tick" then advance(tonumber(w[2]) or 0)
  elseif c == "redraw" then call_global("redraw")
  elseif c == "param" then local ok, e = pcall(params.set, params, w[2], tonumber(w[3])) if not ok then report(e) end
  elseif c == "sync" then emit("sync " .. tostring(w[2]))
  elseif c == "quit" then call_global("cleanup") out:flush() break end
  out:flush()
end
