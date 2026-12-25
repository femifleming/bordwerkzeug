-- harness.lua: a tiny matron, in Lua, for the norns bench.
--
-- Run as:  luajit harness.lua script.lua
-- It gives the script norns-style globals (screen, clock, metro, params, engine, util, musicutil, softcut,
-- grid, midi, osc, poll, tab, norns.state), loads it, calls init() and redraw(), then reads event lines
-- from stdin:
--   key n z      enc n d      tick ms      redraw      param id value      sync n      quit
--   gkey x y z   (a grid key)          midiin b1 b2 b3   (bytes from a MIDI device)
--   oscin /path a b c   (an OSC message from outside)    adc level [hz]   (the input jack: steady, or a sine)
--   probe ch seconds   (what a softcut buffer holds there)    restart   (cleanup, then load the script again)
-- and prints lines the page reads: draw commands (clear, level 15, move x y, line x y, rect x y w h,
-- circle x y r, stroke, fill, text s, update), sounds (engine hz 440), print <text>, error <text>,
-- pdef / pval (params), sync n, grid <128 hex levels>, midiw / oscw (bytes on the wire), cut / cutbuf (softcut),
-- file / filerm (the pretend SD card). Time is virtual: it only moves on "tick", so checks are exact.
--
-- What is simplified, compared with a real norns:
--   softcut   two buffers and six voices at 48 kHz with the real head logic (two sub-heads that crossfade at
--             the loop point, new = old * pre + in * rec), but linear interpolation, simple fade curves,
--             instant slews and no filters; no sound files.
--   clock     internal and MIDI sources; with MIDI clock the beat moves on the pulses themselves.
--   files     everything under /home/we/ lives in memory and is gone when the session ends.

local out = io.stdout
out:setvbuf("full")
local function emit(s) out:write(s, "\n") end
local function num(x) return tostring(tonumber(x) or 0) end
local real_print = print
local ffi = require("ffi")
local unpack = unpack or table.unpack
table.unpack = table.unpack or unpack          -- norns is Lua 5.3, where unpack lives in table

print = function(...)
  local t = {}
  for i = 1, select("#", ...) do t[i] = tostring((select(i, ...))) end
  for line in (table.concat(t, "\t") .. "\n"):gmatch("([^\n]*)\n") do emit("print " .. line) end
end

local now_s = 0                    -- virtual time, in seconds
local call, report                 -- (defined near the end: run a script function, catch its errors)
local pending = {}                 -- answers that arrive "later", as events (softcut renders, positions)
local function later(f) pending[#pending + 1] = f end

-- ---------------------------------------------------------------- bytes: hex, OSC, string.pack
local function hex(s) return (s:gsub(".", function(c) return string.format("%02x", c:byte()) end)) end
local function be32(n)
  n = n % 4294967296
  return string.char(math.floor(n / 16777216) % 256, math.floor(n / 65536) % 256, math.floor(n / 256) % 256, n % 256)
end
local function fbytes(x, ctype, size, big)
  local b = ffi.new(ctype .. "[1]", x)
  local p, t = ffi.cast("uint8_t*", b), {}
  for i = 0, size - 1 do t[i + 1] = string.char(p[big and (size - 1 - i) or i]) end
  return table.concat(t)
end
local function funbytes(s, pos, ctype, size, big)
  local b = ffi.new(ctype .. "[1]")
  local p = ffi.cast("uint8_t*", b)
  for i = 0, size - 1 do p[big and (size - 1 - i) or i] = s:byte(pos + i) or 0 end
  return tonumber(b[0])
end
local function pad4(s) return s .. string.rep("\0", 4 - #s % 4) end
-- an OSC message: the address, the type tags, then each argument, every part padded to four bytes
local function osc_encode(path, args, types)
  local tags, body = ",", {}
  for i = 1, (args and (args.n or #args) or 0) do
    local a, t = args[i], types and types:sub(i, i) or nil
    if type(a) == "number" then
      if t == "i" then tags = tags .. "i"; body[#body + 1] = be32(math.floor(a + 0.5))
      else tags = tags .. "f"; body[#body + 1] = fbytes(a, "float", 4, true) end
    elseif type(a) == "string" then tags = tags .. "s"; body[#body + 1] = pad4(a)
    elseif a == true then tags = tags .. "T"
    elseif a == false then tags = tags .. "F"
    else tags = tags .. "N" end
  end
  return pad4(path) .. pad4(tags) .. table.concat(body)
end

-- Lua 5.3's string.pack / string.unpack, for the formats byte work needs (LuaJIT is 5.1 and has none):
-- < > = (byte order), b B h H i[n] I[n] l L j J (whole numbers), f d (floats), z (a string and its zero),
-- s[n] (a string with its length in front), x (one zero byte)
if not string.pack then
  local function items(fmt)
    local list, big, i = {}, false, 1
    while i <= #fmt do
      local c = fmt:sub(i, i); i = i + 1
      if c == "<" or c == "=" then big = false
      elseif c == ">" then big = true
      elseif c == " " or c == "!" then
      else
        local n = fmt:match("^%d+", i)
        if n then i = i + #n end
        local size = tonumber(n)
        if c == "b" or c == "B" then size = 1 elseif c == "h" or c == "H" then size = 2
        elseif c == "l" or c == "L" or c == "j" or c == "J" then size = 8
        elseif c == "i" or c == "I" then size = size or 4
        elseif c == "f" then size = 4 elseif c == "d" or c == "n" then size = 8
        elseif c == "s" then size = size or 8
        elseif c == "z" or c == "x" then size = 0
        else error("invalid format option '" .. c .. "'", 3) end
        list[#list + 1] = { c = c, size = size, big = big }
      end
    end
    return list
  end
  local function int_out(v, size, big)
    v = math.floor(v)
    local t = {}
    for k = 1, size do t[k] = string.char(v % 256); v = math.floor(v / 256) end
    local s = table.concat(t)
    return big and s:reverse() or s
  end
  local function int_in(s, pos, size, big, signed)
    local v = 0
    for k = 0, size - 1 do
      local b = s:byte(big and (pos + k) or (pos + size - 1 - k))
      if not b then error("data string too short", 3) end
      v = v * 256 + b
    end
    if signed and v >= 2 ^ (size * 8 - 1) then v = v - 2 ^ (size * 8) end
    return v
  end
  function string.pack(fmt, ...)
    local parts, a = {}, 0
    for _, it in ipairs(items(fmt)) do
      local c = it.c
      if c == "x" then parts[#parts + 1] = "\0"
      else
        a = a + 1
        local v = (select(a, ...))
        if v == nil then error("bad argument #" .. (a + 1) .. " to 'pack' (no value)", 2) end
        if c == "f" then parts[#parts + 1] = fbytes(v, "float", 4, it.big)
        elseif c == "d" or c == "n" then parts[#parts + 1] = fbytes(v, "double", 8, it.big)
        elseif c == "z" then parts[#parts + 1] = tostring(v) .. "\0"
        elseif c == "s" then parts[#parts + 1] = int_out(#v, it.size, it.big) .. v
        else parts[#parts + 1] = int_out(v, it.size, it.big) end
      end
    end
    return table.concat(parts)
  end
  function string.unpack(fmt, s, pos)
    pos = pos or 1
    local res = {}
    for _, it in ipairs(items(fmt)) do
      local c = it.c
      if c == "x" then pos = pos + 1
      elseif c == "f" then res[#res + 1] = funbytes(s, pos, "float", 4, it.big); pos = pos + 4
      elseif c == "d" or c == "n" then res[#res + 1] = funbytes(s, pos, "double", 8, it.big); pos = pos + 8
      elseif c == "z" then
        local e = s:find("\0", pos, true)
        if not e then error("unfinished string for format 'z'", 2) end
        res[#res + 1] = s:sub(pos, e - 1); pos = e + 1
      elseif c == "s" then
        local n = int_in(s, pos, it.size, it.big, false); pos = pos + it.size
        res[#res + 1] = s:sub(pos, pos + n - 1); pos = pos + n
      else
        res[#res + 1] = int_in(s, pos, it.size, it.big, c == c:lower()); pos = pos + it.size
      end
    end
    res[#res + 1] = pos
    return unpack(res)
  end
  string.packsize = function(fmt) local n = 0 for _, it in ipairs(items(fmt)) do n = n + (it.c == "x" and 1 or it.size) end return n end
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
-- Each command also goes out the way matron sends it: an OSC message /command/<name> to SuperCollider
-- (port 57120). PolyPerc's commands all take one float, so numbers go as floats here.
local wire_engine = true
engine = setmetatable({ name = nil }, { __index = function(t, k)
  if k == "name" or k == "names" or k == "commands" or k == "is_loading" then return nil end
  return function(...)
    local a, n = {}, select("#", ...)
    for i = 1, n do a[i] = tostring((select(i, ...))) end
    emit("engine " .. k .. " " .. table.concat(a, " "))
    if wire_engine then emit("oscw > 127.0.0.1 57120 " .. hex(osc_encode("/command/" .. k, { n = n, ... }))) end
  end
end })

-- ---------------------------------------------------------------- util, musicutil, controlspec
util = {}
function util.clamp(x, lo, hi) return math.min(math.max(x, lo), hi) end
function util.wrap(n, lo, hi) local r = hi - lo + 1; return ((n - lo) % r) + lo end
function util.round(x, q) if q == 0 then return x end q = q or 1; return math.floor(x / q + 0.5) * q end
function util.round_up(x, q) if q == 0 then return x end q = q or 1; return math.ceil(x / q) * q end
function util.linlin(a, b, c, d, x) if x <= a then return c elseif x >= b then return d end return (x - a) / (b - a) * (d - c) + c end
function util.linexp(a, b, c, d, x) if x <= a then return c elseif x >= b then return d end return (d / c) ^ ((x - a) / (b - a)) * c end
function util.explin(a, b, c, d, x) if x <= a then return c elseif x >= b then return d end return math.log(x / a) / math.log(b / a) * (d - c) + c end
function util.dbamp(db) if db < -80 then return 0 end return 10 ^ (db * 0.05) end
function util.time() return 1700000000 + now_s end                 -- seconds, with a fraction (virtual here)
function util.string_starts(s, start) return s ~= nil and string.sub(s, 1, #start) == start end
function util.s_to_hms(s) local m = math.floor(s / 60) local h = math.floor(m / 60) return h .. ":" .. string.format("%02d", m % 60) .. ":" .. string.format("%02d", s % 60) end

musicutil = {}
local SCALES = { major = {0, 2, 4, 5, 7, 9, 11, 12}, ionian = {0, 2, 4, 5, 7, 9, 11, 12}, ["natural minor"] = {0, 2, 3, 5, 7, 8, 10, 12},
  minor = {0, 2, 3, 5, 7, 8, 10, 12}, aeolian = {0, 2, 3, 5, 7, 8, 10, 12}, dorian = {0, 2, 3, 5, 7, 9, 10, 12},
  ["major pentatonic"] = {0, 2, 4, 7, 9, 12}, ["minor pentatonic"] = {0, 3, 5, 7, 10, 12} }
function musicutil.note_num_to_freq(n) return 440 * 2 ^ ((n - 69) / 12) end
function musicutil.freq_to_note_num(f) return util.clamp(math.floor(12 * math.log(f / 440.0) / math.log(2) + 69.5), 0, 127) end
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
controlspec.LOFREQ = controlspec.new(0.1, 100, "exp", 0, 6, "Hz")
controlspec.MIDFREQ = controlspec.new(25, 4200, "exp", 0, 440, "Hz")
controlspec.WIDEFREQ = controlspec.new(0.1, 20000, "exp", 0, 440, "Hz")
controlspec.RQ = controlspec.new(0.001, 2, "exp", 0, 0.707, "")
controlspec.AMP = controlspec.new(0, 1, "lin", 0, 0, "")
controlspec.UNIPOLAR = controlspec.new(0, 1, "lin", 0, 0, "")
controlspec.BIPOLAR = controlspec.new(-1, 1, "lin", 0, 0, "")
controlspec.PAN = controlspec.new(-1, 1, "lin", 0, 0, "")
controlspec.RATE = controlspec.new(0.125, 8, "exp", 0, 1, "")
controlspec.DELAY = controlspec.new(0.0001, 1, "exp", 0, 0.3, "secs")
controlspec.MIDI = controlspec.new(0, 127, "lin", 1, 64, "", 1 / 127)
controlspec.MIDINOTE = controlspec.new(0, 127, "lin", 1, 60, "", 1 / 127)
controlspec.MIDIVELOCITY = controlspec.new(1, 127, "lin", 1, 64, "", 1 / 126)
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

-- lib/formatters: how a param's value is shown (each takes the param)
local formatters = {}
function formatters.format_freq_raw(freq)
  if freq < 0.1 then return util.round(freq, 0.001) .. " Hz"
  elseif freq < 100 then return util.round(freq, 0.01) .. " Hz"
  elseif util.round(freq, 1) < 1000 then return util.round(freq, 1) .. " Hz"
  else return util.round(freq / 1000, 0.01) .. " kHz" end
end
function formatters.format_freq(param) return formatters.format_freq_raw(param:get()) end
function formatters.round(precision) return function(param) return util.round(param:get(), precision) .. " " .. ((param.controlspec and param.controlspec.units) or "") end end
function formatters.default(param) return formatters.round(0.01)(param) end
function formatters.percentage(param) return util.round(param:get() * 100) .. " %" end
function formatters.unipolar_as_percentage(param) return util.round(param:get() * 100) .. " %" end
function formatters.bipolar_as_percentage(param) return util.round(param:get() * 100) .. " %" end
function formatters.secs_as_ms(param) return util.round(param:get() * 1000) .. " ms" end

package.preload["musicutil"] = function() return musicutil end
package.preload["util"] = function() return util end
package.preload["controlspec"] = function() return controlspec end
package.preload["core/controlspec"] = function() return controlspec end
package.preload["formatters"] = function() return formatters end

-- ---------------------------------------------------------------- the pretend SD card: /home/we/... in memory
local NAME = "wirewood"                                 -- the script's name: its folder in dust/code and dust/data
local vfs, vdirs = {}, {}
_path = { home = "/home/we", dust = "/home/we/dust/" }
_path.code = _path.dust .. "code/"; _path.audio = _path.dust .. "audio/"; _path.tape = _path.audio .. "tape/"; _path.data = _path.dust .. "data/"
norns = { state = {}, none = function() end, is_norns = true }
local function set_state()
  local path = _path.code .. NAME
  norns.state.name = NAME; norns.state.shortname = NAME:match("([^/]+)$")
  norns.state.path = path .. "/"; norns.state.lib = path .. "/lib/"; norns.state.data = _path.data .. NAME .. "/"
  norns.state.pset_last = 1
  vdirs[norns.state.data] = true
end
set_state()
local function is_card(p) return type(p) == "string" and p:sub(1, 9) == "/home/we/" end
local function esc(s) return (s:gsub("\\", "\\\\"):gsub("\n", "\\n"):gsub("\t", "\\t"):gsub("\r", "")) end
local function card_write(p, text)
  vfs[p] = text
  emit("file\t" .. p .. "\t" .. esc(text:sub(1, 6000)))
end
local function card_remove(p) if vfs[p] then vfs[p] = nil; emit("filerm\t" .. p) end end
local real_open, real_lines, real_loadfile, real_remove, real_rename = io.open, io.lines, loadfile, os.remove, os.rename
local File = {}
File.__index = File
function File:write(...)
  if not self.w then return nil, "the file is open for reading" end
  for i = 1, select("#", ...) do self.buf[#self.buf + 1] = tostring((select(i, ...))) end
  card_write(self.path, table.concat(self.buf))
  return self
end
function File:read(fmt)
  fmt = fmt or "l"
  local s, pos = self.text, self.pos
  if type(fmt) == "number" then
    if pos > #s then return nil end
    self.pos = pos + fmt; return s:sub(pos, pos + fmt - 1)
  end
  fmt = fmt:gsub("^%*", "")
  if fmt:sub(1, 1) == "a" then self.pos = #s + 1; return s:sub(pos) end
  if pos > #s then return nil end
  local e = s:find("\n", pos, true)
  local line = s:sub(pos, (e or #s + 1) - 1)
  self.pos = (e or #s) + 1
  if fmt:sub(1, 1) == "n" then return tonumber(line) end
  return fmt:sub(1, 1) == "L" and e and (line .. "\n") or line
end
function File:lines() return function() return self:read("l") end end
function File:close() self.closed = true; return true end
function File:flush() return self end
function File:seek() return 0 end
io.open = function(p, mode)
  if not is_card(p) then return real_open(p, mode) end
  mode = mode or "r"
  if mode:find("r", 1, true) and not mode:find("+", 1, true) then
    if not vfs[p] then return nil, p .. ": No such file or directory", 2 end
    return setmetatable({ path = p, text = vfs[p], pos = 1 }, File)
  end
  local f = setmetatable({ path = p, w = true, buf = {}, text = "", pos = 1 }, File)
  if mode:find("a", 1, true) and vfs[p] then f.buf[1] = vfs[p] end
  card_write(p, table.concat(f.buf))
  return f
end
io.lines = function(p, ...)
  if not is_card(p) then return real_lines(p, ...) end
  local f = assert(io.open(p, "r"))
  return f:lines()
end
loadfile = function(p, ...)
  if not is_card(p) then return real_loadfile(p, ...) end
  if not vfs[p] then return nil, "cannot open " .. p end
  return loadstring(vfs[p], "@" .. p:gsub("^" .. _path.code:gsub("%p", "%%%0") .. "[^/]+/", ""))
end
dofile = function(p)
  local f, e = loadfile(p)
  if not f then error(e, 2) end
  return f()
end
os.remove = function(p) if is_card(p) then if vfs[p] then card_remove(p) return true end return nil, p .. ": No such file or directory" end return real_remove(p) end
os.rename = function(a, b)
  if is_card(a) and is_card(b) then
    if not vfs[a] then return nil, a .. ": No such file or directory" end
    local t = vfs[a]; card_remove(a); card_write(b, t); return true
  end
  return real_rename(a, b)
end
function util.file_exists(p)
  if not is_card(p) then local f = real_open(p, "r") if f then f:close() return true end return false end
  if vfs[p] or vdirs[p] or vdirs[p .. "/"] then return true end
  local dir = p:sub(-1) == "/" and p or p .. "/"
  for k in pairs(vfs) do if k:sub(1, #dir) == dir then return true end end
  return false
end
function util.make_dir(p) if is_card(p) then vdirs[p:sub(-1) == "/" and p or p .. "/"] = true end end
function util.scandir(dir)
  local seen, list = {}, {}
  dir = dir:sub(-1) == "/" and dir or dir .. "/"
  for k in pairs(vfs) do
    if k:sub(1, #dir) == dir then
      local rest = k:sub(#dir + 1)
      local name = rest:match("^[^/]+/") or rest
      if not seen[name] then seen[name] = true; list[#list + 1] = name end
    end
  end
  table.sort(list)
  return list
end

-- include('lib/thing'): run a file of this script (or of another script in dust/code) and give back what it returns
function include(file)
  for _, dir in ipairs({ norns.state.path, _path.code }) do
    local p = dir .. file .. ".lua"
    if vfs[p] then return dofile(p) end
  end
  error("MISSING INCLUDE: " .. tostring(file), 2)
end
table.insert(package.loaders or package.searchers, 2, function(name)
  for _, p in ipairs({ _path.code .. name .. ".lua", norns.state.path .. name .. ".lua" }) do
    if vfs[p] then return function() return dofile(p) end end
  end
  return "\n\tno file '" .. _path.code .. name .. ".lua' (on the pretend card)"
end)

-- ---------------------------------------------------------------- tab (lib/tabutil)
tab = {}
function tab.print(t) for k, v in pairs(t) do print(tostring(k) .. "\t" .. tostring(v)) end end
function tab.count(t) local c = 0 for _ in pairs(t) do c = c + 1 end return c end
function tab.contains(t, e) for _, v in pairs(t) do if v == e then return true end end return false end
function tab.key(t, e) for k, v in pairs(t) do if v == e then return k end end return nil end
function tab.invert(t) local r = {} for k, v in pairs(t) do r[v] = k end return r end
function tab.sort(t) local keys = {} for k in pairs(t) do keys[#keys + 1] = k end table.sort(keys) return keys end
-- tab.save writes a table as a Lua file: a list of tables, where a table inside a table is written as {its number}
function tab.save(tbl, filename)
  local file, err = io.open(filename, "wb")
  if not file then return err end
  local tables, index = { tbl }, { [tbl] = 1 }
  local function ref(t) if not index[t] then tables[#tables + 1] = t; index[t] = #tables end return "{" .. index[t] .. "}" end
  local function value(v)
    local ty = type(v)
    if ty == "table" then return ref(v) elseif ty == "string" then return string.format("%q", v)
    elseif ty == "number" or ty == "boolean" then return tostring(v) end
    return nil                                            -- functions, coroutines: not saved
  end
  local lines = { "return {" }
  local i = 1
  while i <= #tables do
    local t, listed = tables[i], {}
    lines[#lines + 1] = "-- Table: {" .. i .. "}"
    lines[#lines + 1] = "{"
    for k, v in ipairs(t) do listed[k] = true; local s = value(v) if s then lines[#lines + 1] = "   " .. s .. "," end end
    for k, v in pairs(t) do
      if not listed[k] then
        local key = type(k) == "table" and ("[" .. ref(k) .. "]=") or (value(k) and ("[" .. value(k) .. "]=")) or nil
        local s = value(v)
        if key and s then lines[#lines + 1] = "   " .. key .. s .. "," end
      end
    end
    lines[#lines + 1] = "},"
    i = i + 1
  end
  lines[#lines + 1] = "}"
  file:write(table.concat(lines, "\n"))
  file:close()
end
function tab.load(sfile)
  local f, err = loadfile(sfile)
  if not f then return nil, err end
  local tables = f()
  if tables == nil then return nil end
  for idx = 1, #tables do
    local relink = {}
    for k, v in pairs(tables[idx]) do
      if type(v) == "table" then tables[idx][k] = tables[v[1]] end
      if type(k) == "table" and tables[k[1]] then relink[#relink + 1] = { k, tables[k[1]] } end
    end
    for _, v in ipairs(relink) do tables[idx][v[2]], tables[idx][v[1]] = tables[idx][v[1]], nil end
  end
  return tables[1]
end
package.preload["tabutil"] = function() return tab end

-- ---------------------------------------------------------------- params (a simple PARAMETERS menu)
params = { list = {}, by = {}, name = NAME }
local tempo = 90                       -- norns' default clock tempo
local source = 1                       -- clock source: 1 internal, 2 midi (3 link and 4 crow aren't simulated)
local SOURCES = { "internal", "midi", "link", "crow" }
local set_source                       -- (defined with the clock)
local Param = {}
Param.__index = Param
function Param:get() return self.value end
function Param:get_raw() return self.raw end
function Param:string() return params:string(self.id) end
local function show(p)
  if p.kind == "option" then return tostring(p.options[p.value]) end
  if p.formatter then local ok, s = pcall(p.formatter, p) if ok then return tostring(s) end end
  if p.kind == "control" then
    local v = p.value
    local s = (math.abs(v) >= 100 or v == math.floor(v)) and string.format("%d", math.floor(v + 0.5)) or string.format("%.2f", v)
    return s .. (p.spec.units ~= "" and (" " .. p.spec.units) or "")
  end
  if p.kind == "binary" then return p.value == 1 and "on" or "off" end
  if p.kind == "trigger" then return "" end
  return tostring(p.value)
end
local function announce(p) emit("pval\t" .. p.id .. "\t" .. show(p)) end
local function addp(p)
  p.name = p.name or p.id
  setmetatable(p, Param)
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
  local p = { id = id, name = name, kind = "control", spec = spec, controlspec = spec, formatter = formatter }
  p.raw = unmap(spec, spec.default); p.value = map(spec, p.raw)
  addp(p)
end
function params:add_binary(id, name, behavior, default)
  addp({ id = id, name = name, kind = "binary", behavior = behavior or "trigger", min = 0, max = 1, value = default or 0 })
end
function params:add_trigger(id, name) addp({ id = id, name = name, kind = "trigger", min = 0, max = 0, value = 0 }) end
function params:add_text(id, name, text) addp({ id = id, name = name, kind = "text", value = text or "" }) end
function params:add_separator(id, name) emit("pdef\t_sep" .. #params.list .. "\t" .. tostring(name or id or "") .. "\tseparator") end
function params:add_group(id, name, n) emit("pdef\t_sep" .. #params.list .. "\t" .. tostring(type(name) == "string" and name or id or "group") .. "\tseparator") end
function params:add(a)
  if a.type == "number" then self:add_number(a.id, a.name, a.min, a.max, a.default, a.formatter, a.wrap)
  elseif a.type == "option" then self:add_option(a.id, a.name, a.options, a.default)
  elseif a.type == "control" then self:add_control(a.id, a.name, a.controlspec, a.formatter)
  elseif a.type == "binary" then self:add_binary(a.id, a.name, a.behavior, a.default)
  elseif a.type == "trigger" then self:add_trigger(a.id, a.name)
  elseif a.type == "text" then self:add_text(a.id, a.name, a.text)
  elseif a.type == "separator" then self:add_separator(a.id, a.name)
  elseif a.type == "group" then self:add_group(a.id, a.name, a.n) end
  if a.action and a.id and self.by[a.id] then self:set_action(a.id, a.action) end
end
local function lookup(id)
  local p = params.by[id]
  if not p then error("there's no param called '" .. tostring(id) .. "' (add it first)", 3) end
  return p
end
function params:lookup_param(id) return lookup(id) end
function params:get(id)
  if id == "clock_tempo" then return tempo end
  if id == "clock_source" then return source end
  return lookup(id).value
end
function params:get_raw(id) return lookup(id).raw end
function params:string(id)
  if id == "clock_tempo" then return tostring(tempo) end
  if id == "clock_source" then return SOURCES[source] end
  return show(lookup(id))
end
function params:set_action(id, f) if id == "clock_tempo" or id == "clock_source" then return end lookup(id).action = f end
function params:set_save(id, state) if self.by[id] then self.by[id].nosave = not state end end
function params:hide(id) end
function params:show(id) end
-- like norns: the action runs only when the value really changes (params:bang() runs them all)
function params:set(id, v, silent)
  if id == "clock_tempo" then tempo = math.max(1, tonumber(v) or tempo) return end
  if id == "clock_source" then set_source(v) return end
  local p = lookup(id)
  local before = p.value
  if p.kind == "control" then
    p.raw = math.min(1, math.max(0, unmap(p.spec, v))); p.value = map(p.spec, p.raw)
  elseif p.kind == "text" then p.value = tostring(v)
  elseif p.kind == "trigger" then
    if p.action and not silent then p.action(p.value) end
    return
  else
    v = math.floor((tonumber(v) or 0) + 0.5)
    if p.wrap then v = (v - p.min) % (p.max - p.min + 1) + p.min end
    p.value = math.min(p.max, math.max(p.min, v))
  end
  announce(p)
  if p.action and not silent and p.value ~= before then p.action(p.value) end
end
function params:set_raw(id, raw, silent)
  local p = lookup(id)
  if p.kind ~= "control" then return end
  local before = p.value
  p.raw = math.min(1, math.max(0, raw)); p.value = map(p.spec, p.raw)
  announce(p)
  if p.action and not silent and p.value ~= before then p.action(p.value) end
end
function params:delta(id, d)
  if id == "clock_tempo" then tempo = math.max(1, tempo + d) return end
  local p = lookup(id)
  if p.kind == "control" then self:set_raw(id, p.raw + d * p.spec.quantum)
  elseif p.kind == "trigger" then if d > 0 and p.action then p.action(p.value) end
  elseif p.kind == "text" then
  else self:set(id, p.value + d) end
end
function params:bang(id)
  if id then local p = self.by[id] if p and p.action then p.action(p.value) end return end
  for _, p in ipairs(self.list) do if p.action and p.kind ~= "trigger" then p.action(p.value) end end
end
-- PSETs: a preset is a text file in the script's data folder, one line per param:  "id": value
local function lua53(v)                                  -- numbers the way norns' Lua 5.3 prints them
  if type(v) ~= "number" then return tostring(v) end
  if v == math.floor(v) and math.abs(v) < 1e15 then return string.format("%.1f", v) end
  return string.format("%.14g", v)
end
local function pset_file(n)
  if type(n) == "number" then return norns.state.data .. norns.state.shortname .. "-" .. string.format("%02d", n) .. ".pset", string.format("%02d", n) end
  return n, nil
end
function params:write(filename, name)
  local path, number = pset_file(filename or 1)
  local lines = {}
  if name then lines[#lines + 1] = "-- " .. name end
  for _, p in ipairs(self.list) do
    if p.kind ~= "trigger" and not p.nosave then
      lines[#lines + 1] = string.format('"%s": %s', p.id, p.kind == "control" and lua53(p.value) or tostring(p.value))
    end
  end
  local fd = io.open(path, "w+")
  if not fd then print("pset: BAD FILENAME") return end
  fd:write(table.concat(lines, "\n") .. "\n"); fd:close()
  if self.action_write ~= nil then self.action_write(path, name, number) end
end
function params:read(filename, silent)
  local path, number = pset_file(filename or norns.state.pset_last)
  if not (is_card(path) and vfs[path]) then return end       -- norns prints "pset :: <file> not read." in maiden
  local done = {}
  for line in io.lines(path) do
    if line:sub(1, 2) == "--" then params.name = line:sub(4)
    else
      local id, value = line:match('"(.-)"%s*:%s*(.*)')
      local p = id and self.by[id]
      if p and not done[id] then
        done[id] = true
        if p.kind == "text" then self:set(id, value, silent)
        elseif tonumber(value) ~= nil and not (p.kind == "binary" and p.behavior == "trigger") then self:set(id, tonumber(value), silent) end
      end
    end
  end
  if self.action_read ~= nil then self.action_read(path, silent, number) end
end
function params:delete(filename, name, number)
  local path = pset_file(filename)
  if is_card(path) then card_remove(path) end
  if self.action_delete ~= nil then self.action_delete(path, name, number) end
end
function params:default() self:read() self:bang() end
function params:clear() self.list = {}; self.by = {}; self.action_write = nil; self.action_read = nil; self.action_delete = nil; emit("reset") end

-- ---------------------------------------------------------------- clock (coroutines) and metro
local beat = 0                     -- the clock's position, in beats: it moves with time (internal) or with MIDI pulses
local sleepers = {}                -- id -> { co, wake (seconds) } or { co, wake_beat }
local next_id = 1
local EPS = 1e-9
clock = { transport = {} }
local function move_time(to)
  if to > now_s then
    if source == 1 then beat = beat + (to - now_s) * tempo / 60 end
    now_s = to
  end
end
local function resume(id, ...)
  local s = sleepers[id]
  if not s then return end
  local ok, mode, value, offset = coroutine.resume(s.co, ...)
  if not ok then sleepers[id] = nil; error(mode, 0) end
  if coroutine.status(s.co) == "dead" then sleepers[id] = nil return end
  s.wake, s.wake_beat = nil, nil
  if mode == "sleep" then s.wake = now_s + math.max(0, tonumber(value) or 0)
  elseif mode == "sync" then
    local q, off = math.max(1e-6, tonumber(value) or 1), tonumber(offset) or 0
    s.wake_beat = (math.floor((beat - off) / q + EPS) + 1) * q + off
  else s.wake = now_s end
end
local function wake_time(s)                              -- when (in seconds) this sleeper is due; nil = it waits for pulses
  if s.wake then return s.wake end
  if s.wake_beat and source == 1 then return now_s + math.max(0, s.wake_beat - beat) * 60 / tempo end
  return nil
end
function clock.run(f, ...)
  local id = next_id; next_id = next_id + 1
  sleepers[id] = { co = coroutine.create(f), wake = now_s }
  resume(id, ...)
  return id
end
function clock.sleep(s) return coroutine.yield("sleep", s) end
function clock.sync(b, offset) return coroutine.yield("sync", b, offset) end
function clock.cancel(id) sleepers[id] = nil end
function clock.get_beats() return beat end
local ext = { counter = 0, last = nil, durs = {}, tempo = nil }    -- the MIDI clock follower
function clock.get_tempo() if source == 2 and ext.tempo then return ext.tempo end return tempo end
function clock.get_beat_sec() return 60 / clock.get_tempo() end
function clock.set_source(s) set_source(type(s) == "number" and s or (tab.key(SOURCES, s) or 1)) end
clock.internal = {
  set_tempo = function(b) tempo = b end,
  start = function() if clock.transport.start then call(clock.transport.start) end end,
  stop = function() if clock.transport.stop then call(clock.transport.stop) end end,
}
set_source = function(v)
  v = math.floor(tonumber(v) or 1)
  if v < 1 or v > 4 then v = 1 end
  source = v
  ext.counter = 0; ext.last = nil; ext.durs = {}; ext.tempo = nil
end
-- one byte of MIDI real-time, the way matron's clock_midi.cc treats it: 0xFA start (the next pulse is beat 0),
-- 0xF8 a pulse (24 to a beat; the tempo is the mean of the last 24 gaps), 0xFC stop
local function midi_clock(b)
  if source ~= 2 then return end
  if b == 0xFA then ext.counter = -1
  elseif b == 0xFC then if clock.transport.stop then call(clock.transport.stop) end
  elseif b == 0xF8 then
    if not ext.last then ext.last = now_s return end
    local gap = now_s - ext.last
    ext.last = now_s
    if gap * 24 > 4 then return end                      -- more than 4 s a beat: the clock had stopped
    ext.durs[#ext.durs + 1] = gap
    if #ext.durs > 24 then table.remove(ext.durs, 1) end
    local sum = 0
    for _, d in ipairs(ext.durs) do sum = sum + d end
    if sum > 0 then ext.tempo = 60 / (sum / #ext.durs * 24) end
    ext.counter = ext.counter + 1
    beat = ext.counter / 24
    if ext.counter == 0 and clock.transport.start then call(clock.transport.start) end
    for guard = 1, 1000 do                               -- wake whoever was waiting for this beat
      local best, bb
      for id, s in pairs(sleepers) do if s.wake_beat and s.wake_beat <= beat + EPS and (not bb or s.wake_beat < bb) then best, bb = id, s.wake_beat end end
      if not best then break end
      local ok, e = pcall(resume, best)
      if not ok then report(e) end
    end
  end
end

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

-- ---------------------------------------------------------------- softcut: two buffers, six voices, at 48 kHz
local SR, FRAMES = 48000, 16777216
ffi.cdef("void *calloc(size_t n, size_t size); void free(void *p);")
local cutbuf = {}                                        -- [1], [2]: float arrays, made when first touched
local function buf(ch)
  if not cutbuf[ch] then cutbuf[ch] = ffi.gc(ffi.cast("float*", ffi.C.calloc(FRAMES, 4)), ffi.C.free) end
  return cutbuf[ch]
end
local cut = { voices = {}, used = false, polling = false, phase_cb = nil, render_cb = nil, pos_cb = nil,
  adc = { level = 0, hz = 0 }, adc_cut = 1, master = 1, t = 0, peak = 0, in_peak = 0, dirty = { false, false }, hi = { 0, 0 } }
local HALF_PI = math.pi / 2
local function new_head() return { phase = 0, fade = 0, state = 0, active = false, w = 0, acc = 0, dir = 1 } end   -- state: 0 stopped, 1 playing, 2 fading in, 3 fading out
local function new_voice(i)
  return { enable = 0, buffer = (i - 1) % 2 + 1, level = 0, pan = 0, rate = 1, ls = (i - 1) * 2, le = (i - 1) * 2 + 1, loop = 1,
    fade = 0.01, rec_level = 0, pre_level = 0, rec = 0, play = 0, inl = { 0, 0 }, fb = { 0, 0, 0, 0, 0, 0 },
    quant = 1, qoff = 0, qphase = nil, out = 0, heads = { new_head(), new_head() }, act = 1, queued = nil }
end
local function cut_reset() for i = 1, 6 do cut.voices[i] = new_voice(i) end cut.phase_cb = nil; cut.polling = false end
cut_reset()
local function head_set_phase(h, ph) h.phase = ph; h.w = math.floor(ph) % FRAMES; h.acc = 0 end
local function cut_to(v, ph)                            -- softcut's cutToPhase: the other sub-head fades in at ph, this one fades out
  local a = v.heads[v.act]
  if a.state == 2 or a.state == 3 then return end
  local nact = 3 - v.act
  local n = v.heads[nact]
  if a.state ~= 0 then a.state = 3 end
  n.state = 2; head_set_phase(n, ph)
  a.active = false; n.active = true; v.act = nact
end
local function cut_pos(v, sec)
  local a = v.heads[v.act]
  if a.state == 2 or a.state == 3 then v.queued = sec * SR else cut_to(v, sec * SR) end
end
local function set_flags(v, play, rec)                  -- a voice with neither play nor rec set stands still
  local was, will = (v.play == 1 or v.rec == 1), (play == 1 or rec == 1)
  if was and not will then for k = 1, 2 do v.heads[k].state = 0; v.heads[k].fade = 0 end
  elseif will and not was then local a = v.heads[v.act]; a.state = 1; a.fade = 1; a.active = true end
  v.play, v.rec = play, rec
end
local function vq(v)                                    -- the phase the poll reports: seconds, floored to the quantum
  local ph = v.heads[v.act].phase
  if v.quant == 0 then return ph / SR end
  return math.floor((ph + v.qoff * SR) / (SR * v.quant)) * v.quant
end
-- run every moving voice up to time `to` (seconds), sample by sample
local function cut_run(to)
  local target = math.floor(to * SR + 0.5)
  if not cut.used then cut.t = target return end
  local voices, adc = cut.voices, cut.adc
  local moving = false
  for i = 1, 6 do local v = voices[i] if v.enable == 1 and (v.play == 1 or v.rec == 1) then moving = true end end
  if not moving then cut.t = target; cut.peak = 0 return end
  local sin, floor, abs = math.sin, math.floor, math.abs
  local adc_gain, w_adc = adc.level * cut.adc_cut, 2 * math.pi * adc.hz / SR
  local peak = 0
  local t = cut.t
  while t < target do
    local block_end = math.min(target, t + 48)          -- a millisecond at a time, then look at the phase polls
    for n = t, block_end - 1 do
      local x = adc.hz > 0 and adc_gain * sin(w_adc * n) or adc_gain
      local mix = 0
      for i = 1, 6 do
        local v = voices[i]
        if v.enable == 1 and (v.play == 1 or v.rec == 1) then
          local b = buf(v.buffer)
          local inp = x * (v.inl[1] + v.inl[2])
          for j = 1, 6 do if v.fb[j] ~= 0 then inp = inp + voices[j].out * v.fb[j] end end
          local rate, y = v.rate, 0
          local arate = abs(rate)
          local finc = arate / math.max(1, v.fade * SR)
          if finc > 1 then finc = 1 end
          local start, endp = v.ls * SR, v.le * SR
          for k = 1, 2 do
            local h = v.heads[k]
            if h.state ~= 0 then
              if v.play == 1 then                       -- read (linear interpolation; softcut's is cubic)
                local p0 = floor(h.phase)
                local fr = h.phase - p0
                local i0 = p0 % FRAMES
                local s0, s1 = b[i0], b[(i0 + 1) % FRAMES]
                y = y + (s0 + (s1 - s0) * fr) * sin(h.fade * HALF_PI)
              end
              if v.rec == 1 then                        -- write: new = old * pre + in * rec, both bent by the fade
                local window = 1 - 8 * h.fade
                if window < 0 then window = 0 end
                local pre = v.pre_level + (1 - v.pre_level) * window
                local rec = v.rec_level * sin(h.fade * HALF_PI)
                h.acc = h.acc + arate
                while h.acc >= 1 do
                  b[h.w] = b[h.w] * pre + inp * rec
                  h.w = (h.w + (rate < 0 and -1 or 1)) % FRAMES
                  h.acc = h.acc - 1
                end
              end
              local p = h.phase + rate                  -- move, and ask for a jump at the loop's edge
              if h.active and (p > endp or p < start) then
                if v.loop == 1 then v.queued = rate >= 0 and start or endp else h.state = 3 end
              end
              h.phase = p
            end
          end
          for k = 1, 2 do                               -- fades
            local h = v.heads[k]
            if h.state == 2 then h.fade = h.fade + finc; if h.fade >= 1 then h.fade = 1; h.state = 1 end
            elseif h.state == 3 then h.fade = h.fade - finc; if h.fade <= 0 then h.fade = 0; h.state = 0 end end
          end
          if v.queued then
            local a = v.heads[v.act]
            if a.state ~= 2 and a.state ~= 3 then cut_to(v, v.queued); v.queued = nil end
          end
          v.out = y
          mix = mix + y * v.level
          if v.rec == 1 then cut.dirty[v.buffer] = true end
        end
      end
      mix = abs(mix * cut.master)
      if mix > peak then peak = mix end
    end
    t = block_end
    cut.t = t
    if cut.polling and cut.phase_cb then
      for i = 1, 6 do
        local v = voices[i]
        if v.enable == 1 and (v.play == 1 or v.rec == 1) then
          local q = vq(v)
          if q ~= v.qphase then
            v.qphase = q
            move_time(t / SR)
            call(cut.phase_cb, i, q)
          end
        end
      end
    end
  end
  cut.peak = peak
  for ch = 1, 2 do if cut.dirty[ch] then for i = 1, 6 do local v = voices[i] if v.buffer == ch and v.rec == 1 then cut.hi[ch] = math.max(cut.hi[ch], v.le + v.fade + 0.5, v.ls + 1) end end end end
end
local function V(i)
  cut.used = true
  local v = cut.voices[i]
  if not v then error("softcut has six voices (1 to 6): there's no voice " .. tostring(i), 3) end
  return v
end
local function frames(sec) return math.max(0, math.min(FRAMES - 1, math.floor((tonumber(sec) or 0) * SR + 0.5))) end
local function clear_region(ch, start, dur, preserve)
  local b, a = buf(ch), frames(start)
  local n = (dur == nil or dur < 0) and (FRAMES - a) or math.min(FRAMES - a, frames(dur))
  preserve = preserve or 0
  if preserve == 0 then ffi.fill(b + a, n * 4) else for k = a, a + n - 1 do b[k] = b[k] * preserve end end
  cut.dirty[ch] = true
end
softcut = { VOICE_COUNT = 6, BUFFER_SIZE = FRAMES / SR }
function softcut.enable(i, state) V(i).enable = state == 1 and 1 or 0 end
function softcut.buffer(i, b) if b ~= 1 and b ~= 2 then error("softcut has two buffers: 1 and 2", 2) end V(i).buffer = b end
function softcut.level(i, amp) V(i).level = amp end
function softcut.pan(i, pos) V(i).pan = pos end
function softcut.level_input_cut(ch, i, amp) if ch ~= 1 and ch ~= 2 then error("the input has two channels: 1 (left) and 2 (right)", 2) end V(i).inl[ch] = amp end
function softcut.level_cut_cut(src, dst, amp) V(src); V(dst).fb[src] = amp end
function softcut.play(i, state) local v = V(i) set_flags(v, state == 1 and 1 or 0, v.rec) end
function softcut.rec(i, state) local v = V(i) set_flags(v, v.play, state == 1 and 1 or 0) end
function softcut.rate(i, rate) V(i).rate = rate end
function softcut.loop_start(i, pos) local v = V(i) v.ls = pos; v.queued = nil end
function softcut.loop_end(i, pos) local v = V(i) v.le = pos; v.queued = nil end
function softcut.loop(i, state) V(i).loop = state == 1 and 1 or 0 end
function softcut.fade_time(i, t) V(i).fade = math.max(0, t) end
function softcut.rec_level(i, amp) V(i).rec_level = amp end
function softcut.pre_level(i, amp) V(i).pre_level = amp end
function softcut.position(i, pos) cut_pos(V(i), pos) end
function softcut.voice_sync(dst, src, offset) cut_pos(V(dst), V(src).heads[V(src).act].phase / SR + (offset or 0)) end
function softcut.phase_quant(i, q) V(i).quant = math.max(0, q) end
function softcut.phase_offset(i, off) V(i).qoff = off end
function softcut.event_phase(f) cut.phase_cb = f end
function softcut.poll_start_phase() cut.used = true; cut.polling = true end
function softcut.poll_stop_phase() cut.polling = false end
function softcut.buffer_clear() cut.used = true; for ch = 1, 2 do cutbuf[ch] = nil; cut.dirty[ch] = true end end
function softcut.buffer_clear_channel(ch) cut.used = true; cutbuf[ch] = nil; cut.dirty[ch] = true end
function softcut.buffer_clear_region(start, dur, fade_time, preserve) cut.used = true; clear_region(1, start, dur, preserve); clear_region(2, start, dur, preserve) end
function softcut.buffer_clear_region_channel(ch, start, dur, fade_time, preserve) cut.used = true; clear_region(ch, start, dur, preserve) end
function softcut.buffer_copy_mono(src_ch, dst_ch, start_src, start_dst, dur, fade_time, preserve, reverse)
  cut.used = true
  local s, d, a, z = buf(src_ch), buf(dst_ch), frames(start_src), frames(start_dst)
  local n = math.min(frames(dur or 1), FRAMES - a, FRAMES - z)
  local tmp = ffi.new("float[?]", n)
  ffi.copy(tmp, s + a, n * 4)
  preserve = preserve or 0
  for k = 0, n - 1 do d[z + k] = d[z + k] * preserve + tmp[(reverse and reverse ~= 0) and (n - 1 - k) or k] end
  cut.dirty[dst_ch] = true
end
function softcut.buffer_copy_stereo(start_src, start_dst, dur, fade_time, preserve, reverse)
  softcut.buffer_copy_mono(1, 1, start_src, start_dst, dur, fade_time, preserve, reverse)
  softcut.buffer_copy_mono(2, 2, start_src, start_dst, dur, fade_time, preserve, reverse)
end
local function no_files() print("(the emulator has no sound files: record from the input jack instead)") end
softcut.buffer_read_mono, softcut.buffer_read_stereo = no_files, no_files
function softcut.buffer_write_mono(file, start, dur, ch) if is_card(file) then card_write(file, string.format("(a sound file: %.2f s of buffer %d)", dur or 0, ch or 1)) end end
function softcut.buffer_write_stereo(file, start, dur) if is_card(file) then card_write(file, string.format("(a stereo sound file: %.2f s)", dur or 0)) end end
function softcut.event_render(f) cut.render_cb = f end
-- like crone: at most `samples` values; when the region holds more frames than that, each value is the
-- loudest frame (sign kept) of its slice
local function render(ch, start, dur, samples)
  local b, a = buf(ch), frames(start)
  local n = (dur == nil or dur < 0) and (FRAMES - a) or math.max(1, math.min(FRAMES - a, frames(dur)))
  samples = math.max(1, math.min(math.floor(samples or 128), n))
  local window, t = n / SR / samples, {}
  if n <= samples then for m = 1, samples do t[m] = b[a + m - 1] end
  else
    for m = 1, samples do
      local w0, w1 = a + math.floor((m - 1) * window * SR), a + math.floor(m * window * SR)
      local stride = math.max(1, math.floor((w1 - w0) / 256))
      local pk = 0
      for w = w0, w1 - 1, stride do if math.abs(b[w]) > math.abs(pk) then pk = b[w] end end
      t[m] = pk
    end
  end
  return window, t
end
function softcut.render_buffer(ch, start, dur, samples)
  cut.used = true
  if ch ~= 1 and ch ~= 2 then error("softcut has two buffers: 1 and 2", 2) end
  later(function()
    local window, t = render(ch, start or 0, dur or 1, samples or 128)
    if cut.render_cb then cut.render_cb(ch, start or 0, window, t) end
  end)
end
function softcut.event_position(f) cut.pos_cb = f end
function softcut.query_position(i) local v = V(i) later(function() if cut.pos_cb then cut.pos_cb(i, v.heads[v.act].phase / SR) end end) end
function softcut.reset() cut.used = true; cut_reset() end
for _, name in ipairs({ "rec_offset", "level_slew_time", "pan_slew_time", "recpre_slew_time", "rate_slew_time",
  "pre_filter_fc", "pre_filter_fc_mod", "pre_filter_rq", "pre_filter_lp", "pre_filter_hp", "pre_filter_bp", "pre_filter_br", "pre_filter_dry",
  "post_filter_fc", "post_filter_rq", "post_filter_lp", "post_filter_hp", "post_filter_bp", "post_filter_br", "post_filter_dry",
  "filter_fc", "filter_fc_mod", "filter_rq", "filter_lp", "filter_hp", "filter_bp", "filter_br", "filter_dry" }) do
  softcut[name] = function(i) V(i) end                   -- real calls, taken and not simulated (no slews, no filters)
end
audio = {}
function audio.level_adc_cut(l) cut.adc_cut = l end
function audio.level_cut(l) cut.master = l end
for _, name in ipairs({ "level_eng_cut", "level_tape_cut", "level_cut_rev", "level_adc", "level_dac", "level_eng", "level_monitor", "level_tape",
  "rev_on", "rev_off", "comp_on", "comp_off", "monitor_mono", "monitor_stereo" }) do audio[name] = function() end end
-- what the page draws: each enabled voice, and a 96-point picture of each buffer that changed
local function cut_report()
  if not cut.used then return end
  local parts, far = {}, 2
  for i = 1, 6 do
    local v = cut.voices[i]
    if v.enable == 1 then
      parts[#parts + 1] = string.format("%d %d %.4f %.4f %.4f %.3f %d %d %.3f %.3f %.3f %.4f %.4f", i, v.buffer, v.heads[v.act].phase / SR, v.ls, v.le,
        v.rate, v.play, v.rec, v.level, v.rec_level, v.pre_level, v.fade, math.abs(v.out))
      far = math.max(far, v.le + 0.5)
    end
  end
  emit("cut " .. string.format("%.4f %.4f ", cut.peak, math.abs(cut.adc.level)) .. table.concat(parts, " | "))
  for ch = 1, 2 do
    if cut.dirty[ch] then
      cut.dirty[ch] = false
      local span = math.min(60, math.ceil(math.max(far, cut.hi[ch])))
      local t = {}
      if cutbuf[ch] then
        local _, pts = render(ch, 0, span, 96)
        for m = 1, 96 do t[m] = string.format("%02x", math.min(255, math.floor(math.abs(pts[m] or 0) * 255 + 0.5))) end
      else for m = 1, 96 do t[m] = "00" end end
      emit("cutbuf " .. ch .. " " .. span .. " " .. table.concat(t))
    end
  end
end

-- ---------------------------------------------------------------- poll: numbers coming back from the audio side
poll = {}
local polls, poll_ids = {}, { "amp_in_l", "amp_in_r", "amp_out_l", "amp_out_r" }
local Poll = {}
Poll.__index = function(p, k) if k == "time" then return rawget(p, "_time") end return Poll[k] end
Poll.__newindex = function(p, k, v) if k == "time" then rawset(p, "_time", math.max(0.001, tonumber(v) or 0.1)) else rawset(p, k, v) end end
function Poll:start()
  if not self.running then emit("oscw > 127.0.0.1 57120 " .. hex(osc_encode("/poll/start", { self.id }, "i"))) end
  rawset(self, "running", true); rawset(self, "next", now_s + self._time)
end
function Poll:stop()
  if self.running then emit("oscw > 127.0.0.1 57120 " .. hex(osc_encode("/poll/stop", { self.id }, "i"))) end
  rawset(self, "running", false)
end
function Poll:value()
  if self.name == "amp_in_l" or self.name == "amp_in_r" then return math.abs(cut.adc.level) end
  return cut.peak
end
function Poll:update(cb) if type(cb) == "function" then rawset(self, "callback", cb) end local p = self later(function() if p.callback then p.callback(p:value()) end end) end
for i, name in ipairs(poll_ids) do polls[name] = setmetatable({ id = i - 1, name = name, _time = 0.1, running = false }, Poll) end
function poll.set(name, callback)
  local p = polls[name]
  if p and callback then rawset(p, "callback", callback) end
  return p
end
function poll.list_names() for _, n in ipairs(poll_ids) do print(n) end end
function poll.clear_all() for _, p in pairs(polls) do rawset(p, "running", false); rawset(p, "callback", nil) end end

-- ---------------------------------------------------------------- grid: one 16x8 monome grid on port 1
local function wrap_method(name) return function(self, ...) if self.device then self.device[name](self.device, ...) end end end
local function whole(v, what, fn)
  if type(v) ~= "number" then error("bad argument " .. what .. " to '" .. fn .. "' (number expected, got " .. (v == nil and "no value" or type(v)) .. ")", 4) end
  if v ~= math.floor(v) then error("bad argument " .. what .. " to '" .. fn .. "' (number has no integer representation)", 4) end
  return v
end
local Grid = { devices = {}, vports = {} }
local gdev = { id = 1, serial = "m0000001", name = "monome 128 m0000001", cols = 16, rows = 8, port = 1, leds = {}, on = false }
for i = 1, 128 do gdev.leds[i] = 0 end
function gdev:led(x, y, val, rel)
  whole(x, "#2", "grid_set_led"); whole(y, "#3", "grid_set_led"); whole(val, "#4", "grid_set_led")
  if x < 1 or x > 16 or y < 1 or y > 8 then return end      -- off the edge: nothing lights
  local k = (y - 1) * 16 + x
  self.leds[k] = math.max(0, math.min(15, rel and (self.leds[k] + val) or val))
end
function gdev:all(val, rel) whole(val, "#2", "grid_all_led") for k = 1, 128 do self.leds[k] = math.max(0, math.min(15, rel and (self.leds[k] + val) or val)) end end
function gdev:refresh()
  local t = {}
  for k = 1, 128 do t[k] = string.format("%x", self.leds[k]) end
  emit("grid " .. table.concat(t))
end
function gdev:rotation(val) end
function gdev:intensity(i) end
function gdev:tilt_enable(id, val) end
Grid.devices[1] = gdev
for i = 1, 4 do
  Grid.vports[i] = { name = i == 1 and gdev.name or "none", device = i == 1 and gdev or nil, key = nil, tilt = nil,
    led = wrap_method("led"), all = wrap_method("all"), refresh = wrap_method("refresh"), rotation = wrap_method("rotation"),
    intensity = wrap_method("intensity"), tilt_enable = wrap_method("tilt_enable"), cols = i == 1 and 16 or 0, rows = i == 1 and 8 or 0 }
end
function Grid.connect(n)
  n = n or 1
  if n == 1 and not gdev.on then gdev.on = true; emit("gridon") end
  return Grid.vports[n]
end
function Grid.add(dev) end
function Grid.remove(dev) end
function Grid.cleanup()
  for i = 1, 4 do Grid.vports[i].key = nil; Grid.vports[i].tilt = nil end
  gdev.key = nil
  if gdev.on then gdev:all(0); gdev:refresh() end
end
grid = Grid

-- ---------------------------------------------------------------- midi: one device on port 1
local Midi = { devices = {}, vports = {} }
local to_data = {
  note_on = function(m) return { 0x90 + (m.ch or 1) - 1, m.note, m.vel or 100 } end,
  note_off = function(m) return { 0x80 + (m.ch or 1) - 1, m.note, m.vel or 100 } end,
  cc = function(m) return { 0xb0 + (m.ch or 1) - 1, m.cc, m.val } end,
  pitchbend = function(m) return { 0xe0 + (m.ch or 1) - 1, m.val % 128, math.floor(m.val / 128) % 128 } end,
  key_pressure = function(m) return { 0xa0 + (m.ch or 1) - 1, m.note, m.val } end,
  channel_pressure = function(m) return { 0xd0 + (m.ch or 1) - 1, m.val } end,
  program_change = function(m) return { 0xc0 + (m.ch or 1) - 1, m.val } end,
  start = function() return { 0xfa } end, stop = function() return { 0xfc } end, continue = function() return { 0xfb } end,
  clock = function() return { 0xf8 } end,
  song_position = function(m) return { 0xf2, m.lsb, m.msb } end, song_select = function(m) return { 0xf3, m.val } end,
}
function Midi.to_data(msg)
  if msg.type and to_data[msg.type] then return to_data[msg.type](msg) end
  error("failed to serialize midi message", 2)
end
function Midi.to_msg(data)
  local s = data[1] or 0
  local kind, ch = s - s % 16, s % 16 + 1
  if kind == 0x90 then return { type = data[3] > 0 and "note_on" or "note_off", note = data[2], vel = data[3], ch = ch }
  elseif kind == 0x80 then return { type = "note_off", note = data[2], vel = data[3], ch = ch }
  elseif kind == 0xb0 then return { type = "cc", cc = data[2], val = data[3], ch = ch }
  elseif kind == 0xe0 then return { type = "pitchbend", val = data[2] + data[3] * 128, ch = ch }
  elseif kind == 0xa0 then return { type = "key_pressure", note = data[2], val = data[3], ch = ch }
  elseif kind == 0xd0 then return { type = "channel_pressure", val = data[2], ch = ch }
  elseif kind == 0xc0 then return { type = "program_change", val = data[2], ch = ch }
  elseif s == 0xfa then return { type = "start" } elseif s == 0xfc then return { type = "stop" }
  elseif s == 0xfb then return { type = "continue" } elseif s == 0xf8 then return { type = "clock" }
  elseif s == 0xf2 then return { type = "song_position", lsb = data[2], msb = data[3] }
  elseif s == 0xf3 then return { type = "song_select", val = data[2] }
  elseif s == 0xfe then return {}
  elseif s == 0xf0 then return { type = "sysex", raw = data } end
  return { type = "other", raw = data }
end
local mdev = { id = 1, name = "wirewood midi", port = 1, event = nil }
function mdev:send(data)
  if data.type then data = Midi.to_data(data) end
  local t = {}
  for i = 1, #data do
    local b = data[i]
    if type(b) ~= "number" or b ~= math.floor(b) or b < 0 or b > 255 then error("a MIDI byte must be a whole number from 0 to 255, got " .. tostring(b), 3) end
    t[i] = tostring(b)
  end
  if #t == 0 then return end
  emit("midiw > 1 " .. table.concat(t, " "))
  local kind = data[1] - data[1] % 16
  if kind == 0x90 and (data[3] or 0) > 0 then emit("midi note_on " .. num(data[2]) .. " " .. num(data[3]))
  elseif kind == 0x80 or kind == 0x90 then emit("midi note_off " .. num(data[2])) end
end
function mdev:note_on(note, vel, ch) self:send({ type = "note_on", note = note, vel = vel, ch = ch or 1 }) end
function mdev:note_off(note, vel, ch) self:send({ type = "note_off", note = note, vel = vel or 100, ch = ch or 1 }) end
function mdev:cc(cc, val, ch) self:send({ type = "cc", cc = cc, val = val, ch = ch or 1 }) end
function mdev:pitchbend(val, ch) self:send({ type = "pitchbend", val = val, ch = ch or 1 }) end
function mdev:key_pressure(note, val, ch) self:send({ type = "key_pressure", note = note, val = val, ch = ch or 1 }) end
function mdev:channel_pressure(val, ch) self:send({ type = "channel_pressure", val = val, ch = ch or 1 }) end
function mdev:program_change(val, ch) self:send({ type = "program_change", val = val, ch = ch or 1 }) end
function mdev:start() self:send({ type = "start" }) end
function mdev:stop() self:send({ type = "stop" }) end
function mdev:continue() self:send({ type = "continue" }) end
function mdev:clock() self:send({ type = "clock" }) end
function mdev:song_position(lsb, msb) self:send({ type = "song_position", lsb = lsb, msb = msb }) end
function mdev:song_select(val) self:send({ type = "song_select", val = val }) end
Midi.devices[1] = mdev
for i = 1, 16 do
  local vp = { name = i == 1 and mdev.name or "none", device = i == 1 and mdev or nil, connected = i == 1, event = nil,
    send = function(self, ...) if self.device then self.device:send(...) end end }
  for _, m in ipairs({ "note_on", "note_off", "cc", "pitchbend", "key_pressure", "channel_pressure", "program_change", "start", "stop", "continue", "clock", "song_position", "song_select" }) do vp[m] = wrap_method(m) end
  Midi.vports[i] = vp
end
function Midi.connect(n) return Midi.vports[n or 1] end
function Midi.add(dev) end
function Midi.remove(dev) end
function Midi.cleanup() for i = 1, 16 do Midi.vports[i].event = nil end mdev.event = nil end
midi = Midi

-- ---------------------------------------------------------------- osc: messages to and from the outside
osc = { event = nil }
function osc.send(to, path, args)
  if type(to) ~= "table" or #to ~= 2 then error("bad argument #1 to 'osc_send' (address should be a table in the form {host, port})", 2) end
  if type(path) ~= "string" then error("bad argument #2 to 'osc_send' (string expected, got " .. type(path) .. ")", 2) end
  if args ~= nil and type(args) ~= "table" then error("bad argument #3 to 'osc_send' (table expected, got " .. type(args) .. ")", 2) end
  for i = 1, args and #args or 0 do
    local ty = type(args[i])
    if ty ~= "number" and ty ~= "string" and ty ~= "boolean" then error("invalid osc argument type " .. ty, 2) end
  end
  emit("oscw > " .. tostring(to[1]) .. " " .. tostring(to[2]) .. " " .. hex(osc_encode(path, args)))   -- matron sends every Lua number as a float
end
function osc.cleanup() osc.event = nil end

-- ---------------------------------------------------------------- lib/lattice and lib/sequins (the emulator's own, small versions)
-- lattice: one fast clock (ppqn pulses a quarter note, 96 by default) and sprockets that count its pulses.
-- A division is a fraction of a whole note: 1/4 fires every beat, 1/16 four times a beat.
package.preload["lattice"] = function()
  local Lattice, Sprocket = {}, {}
  Lattice.__index = Lattice; Sprocket.__index = Sprocket
  function Lattice:new(args)
    args = args or {}
    local l = setmetatable({}, Lattice)
    l.auto = args.auto == nil and true or args.auto
    l.ppqn = args.ppqn or 96
    l.enabled, l.transport, l.superclock_id, l.sprockets, l.counter = false, 0, nil, {}, 100
    return l
  end
  function Lattice:start()
    self.enabled = true
    if self.auto and self.superclock_id == nil then
      self.superclock_id = clock.run(function() while true do self:pulse() clock.sync(1 / self.ppqn) end end)
    end
  end
  function Lattice:stop() self.enabled = false end
  function Lattice:toggle() self.enabled = not self.enabled end
  function Lattice:destroy()
    self:stop()
    if self.superclock_id ~= nil then clock.cancel(self.superclock_id) end
    self.sprockets = {}
  end
  function Lattice:pulse()
    if not self.enabled then return end
    local ppc = self.ppqn * 4
    local ids = {}
    for id in pairs(self.sprockets) do ids[#ids + 1] = id end
    table.sort(ids, function(a, b) local x, y = self.sprockets[a], self.sprockets[b] if x.order ~= y.order then return x.order < y.order end return a < b end)
    for _, id in ipairs(ids) do
      local s = self.sprockets[id]
      if s.enabled then
        s.phase = s.phase + 1
        local swing = s.downbeat and (2 * s.swing / 100) or 1
        if s.phase > s.division * ppc * swing then
          s.phase = s.phase - s.division * ppc
          if s.delay_new ~= nil then
            s.phase = s.phase - s.division * ppc * (1 - (s.delay - s.delay_new))
            s.delay = s.delay_new; s.delay_new = nil
          end
          s.action(self.transport)
          s.downbeat = not s.downbeat
        end
      elseif s.flag then self.sprockets[id] = nil end
    end
    self.transport = self.transport + 1
  end
  function Lattice:new_sprocket(args)
    args = args or {}
    self.counter = self.counter + 1
    local s = setmetatable({}, Sprocket)
    s.id = self.counter
    s.order = util.clamp(args.order or 3, 1, 5)
    s.action = args.action or function() end
    s.division = args.division or 1 / 4
    s.enabled = args.enabled == nil and true or args.enabled
    s.swing = util.clamp(args.swing or 50, 0, 100)
    s.delay = util.clamp(args.delay or 0, 0, 1)
    s.phase = s.division * self.ppqn * 4 * (1 - s.delay)
    s.downbeat, s.flag = false, false
    self.sprockets[s.id] = s
    return s
  end
  function Lattice:new_pattern(args) return self:new_sprocket(args) end
  function Sprocket:start() self.enabled = true end
  function Sprocket:stop() self.enabled = false end
  function Sprocket:toggle() self.enabled = not self.enabled end
  function Sprocket:destroy() self.enabled = false; self.flag = true end
  function Sprocket:set_division(n) self.division = n end
  function Sprocket:set_action(fn) self.action = fn end
  function Sprocket:set_swing(swing) self.swing = util.clamp(swing, 0, 100) end
  function Sprocket:set_delay(delay) self.delay_new = util.clamp(delay, 0, 1) end
  return Lattice
end
-- sequins: a table you call to get its next value; a sequins inside a sequins gives one value per visit.
-- Here: s{...}, seq(), :step(n), :select(i), :peek(), :reset(), :settable(t). (norns' has more: every, count, times.)
package.preload["sequins"] = function()
  local S = {}
  S.__index = S
  local function is(x) return getmetatable(x) == S end
  function S.new(t)
    if type(t) == "string" then local c = {} for ch in t:gmatch(".") do c[#c + 1] = ch end t = c end
    return setmetatable({ data = t, length = #t, ix = 1, qix = 1, n = 1 }, S)
  end
  function S.next(s)
    local step = is(s.n) and S.next(s.n) or s.n
    local newix = ((s.qix or (s.ix + step)) - 1) % s.length + 1
    s.ix = newix; s.qix = nil
    local v = s.data[newix]
    if is(v) then return S.next(v) end
    return v
  end
  S.__call = function(self) return S.next(self) end
  S.__len = function(self) return self.length end
  function S:step(n) self.n = n return self end
  function S:select(ix) self.qix = ix return self end
  function S:peek() return self.data[self.ix] end
  function S:reset() self.qix = 1 for _, v in ipairs(self.data) do if is(v) then v:reset() end end return self end
  function S:settable(t)
    if is(t) then t = t.data end
    self.data = t; self.length = #t
    self.ix = (self.ix - 1) % self.length + 1
    return self
  end
  return setmetatable(S, { __call = function(_, t) return S.new(t) end })
end

-- ---------------------------------------------------------------- running the script
report = function(err)
  local msg = tostring(err):gsub("\n.*", "")
  emit("error " .. msg)
end
call = function(f, ...) if type(f) == "function" then local ok, e = xpcall(f, debug.traceback, ...) if not ok then report(e) end end end
local function call_global(name, ...) local f = rawget(_G, name) if type(f) == "function" then call(f, ...) end end
local function flush()
  for guard = 1, 1000 do
    local f = table.remove(pending, 1)
    if not f then break end
    call(f)
  end
end

-- K1 the way norns' menu treats it: a quick tap belongs to the system (it opens the menu); held for
-- a quarter of a second, the script gets key(1, 1), and key(1, 0) when it's let go
local k1 = { pending = false, fire = nil, held = false }
local function press(n, z)
  if n ~= 1 then call_global("key", n, z) return end
  if z == 1 then k1.pending = true; k1.fire = now_s + 0.25
  elseif k1.pending then k1.pending = false; k1.fire = nil; emit("k1 tap")
  elseif k1.held then k1.held = false; call_global("key", 1, 0) end
end

local function advance(ms)
  local target = now_s + ms / 1000
  for guard = 1, 20000 do
    local best, bt = nil, target + 1
    for id, s in pairs(sleepers) do
      local w = wake_time(s)
      if w and w <= target + EPS and w < bt then best, bt = { "clock", id }, w end
    end
    for m in pairs(metros) do if m.running and m.next <= target + EPS and m.next < bt then best, bt = { "metro", m }, m.next end end
    for _, p in pairs(polls) do if p.running and p.callback and p.next <= target + EPS and p.next < bt then best, bt = { "poll", p }, p.next end end
    if k1.pending and k1.fire <= target + EPS and k1.fire < bt then best, bt = { "k1" }, k1.fire end
    if not best then break end
    bt = math.min(math.max(now_s, bt), target)
    cut_run(bt)
    move_time(bt)
    if best[1] == "clock" then
      local s = sleepers[best[2]]
      if s and s.wake_beat and math.abs(beat - s.wake_beat) < 1e-6 then beat = s.wake_beat end
      local ok, e = pcall(resume, best[2])
      if not ok then report(e) end
    elseif best[1] == "metro" then
      local m = best[2]
      m.stage = m.stage + 1; m.next = m.next + math.max(0.001, m.time)
      if m.count > 0 and m.stage >= m.count then m:stop() end
      call(m.event, m.stage)
    elseif best[1] == "poll" then
      local p = best[2]
      rawset(p, "next", p.next + p._time)
      local v = p:value()
      emit("oscw < 127.0.0.1 8888 " .. hex(osc_encode("/poll/value", { p.id, v }, "if")))
      call(p.callback, v)
    else
      k1.pending = false; k1.fire = nil; k1.held = true
      call_global("key", 1, 1)
    end
    flush()
    if guard == 20000 then report("a clock or metro ran 20000 times in one tick: does it sleep for 0 seconds?"); sleepers = {}; metros = {} end
  end
  cut_run(target)
  move_time(target)
  flush()
end

-- the program: what the editor holds, plus (for lessons with more than one file) a trailer the page adds:
--   --@@wirewood as=lib/gears.lua name=myscript     the editor's text is that file ("as=main": it is the script)
--   --@@file main.lua                               other files follow, each under its own line
local program = { as = "main", files = {} }
do
  local f = io.open(arg[1] or "script.lua", "rb")
  local text = f and f:read("*a") or ""
  if f then f:close() end
  local at = text:find("\n--@@wirewood ", 1, true)
  program.code = at and text:sub(1, at) or text
  if at then
    local path
    for line in (text:sub(at + 1) .. "\n"):gmatch("([^\n]*)\n") do
      if line:sub(1, 14) == "--@@wirewood " then
        program.as = line:match("as=(%S+)") or "main"
        NAME = line:match("name=(%S+)") or NAME
      elseif line:sub(1, 10) == "--@@file " then path = line:sub(11):gsub("%s+$", ""); program.files[path] = {}
      elseif path then table.insert(program.files[path], line) end
    end
    for p, lines in pairs(program.files) do program.files[p] = table.concat(lines, "\n") end
  end
end
local base_globals = {}
for k in pairs(_G) do base_globals[k] = true end

local function boot()
  set_state(); params.name = NAME
  local chunk, err
  for p, text in pairs(program.files) do if p ~= "main.lua" then vfs[norns.state.path .. p] = text end end
  if program.as == "main" then chunk, err = loadstring(program.code, "@script.lua")
  else
    vfs[norns.state.path .. program.as] = program.code
    chunk, err = loadstring(program.files["main.lua"] or "", "@main.lua")
  end
  if not chunk then report(err) return end
  local ok, e = xpcall(chunk, debug.traceback)
  if not ok then report(e) end
  if engine.name then emit("engine_name " .. tostring(engine.name)) end
  call_global("init")
  flush()
  call_global("redraw")
  flush()
  cut_report()
  emit("ready")
end
-- files the editor stands for are loaded under the name script.lua, so errors point at the editor's lines
do
  local plain_loadfile = loadfile
  loadfile = function(p, ...)
    if program.as ~= "main" and p == norns.state.path .. program.as and vfs[p] then return loadstring(vfs[p], "@script.lua") end
    return plain_loadfile(p, ...)
  end
end

-- what norns does between two scripts: cleanup(), then everything the script made is cleared (not the card,
-- and not what softcut's buffers hold)
local function restart()
  local c = rawget(_G, "cleanup")
  if type(c) == "function" then local ok, e = pcall(c) if not ok then print("### cleanup failed with error: " .. tostring(e)) end end
  for k in pairs(_G) do if not base_globals[k] then rawset(_G, k, nil) end end
  for k in pairs(package.loaded) do if not package.preload[k] and (vfs[_path.code .. k .. ".lua"] or vfs[norns.state.path .. k .. ".lua"]) then package.loaded[k] = nil end end
  package.loaded["lattice"] = nil; package.loaded["sequins"] = nil
  sleepers = {}; metros = {}; pending = {}
  grid.cleanup(); midi.cleanup(); osc.cleanup(); poll.clear_all()
  rawset(engine, "name", nil)
  cut_reset()
  cut.render_cb = nil; cut.pos_cb = nil
  clock.transport = {}
  k1.pending = false; k1.fire = nil; k1.held = false
  params:clear()
  emit("clear"); emit("update")
  boot()
end

boot()
out:flush()

for line in io.lines() do
  local w = {}
  for x in line:gmatch("%S+") do w[#w + 1] = x end
  local c = w[1]
  if c == "key" then press(tonumber(w[2]), tonumber(w[3]))
  elseif c == "enc" then call_global("enc", tonumber(w[2]), tonumber(w[3]))
  elseif c == "tick" then advance(tonumber(w[2]) or 0) cut_report()
  elseif c == "redraw" then call_global("redraw")
  elseif c == "param" then local ok, e = pcall(params.set, params, w[2], tonumber(w[3])) if not ok then report(e) end
  elseif c == "gkey" then
    local x, y, z = tonumber(w[2]), tonumber(w[3]), tonumber(w[4])
    if gdev.key then call(gdev.key, x, y, z) end
    if Grid.vports[1].key then call(Grid.vports[1].key, x, y, z) end
  elseif c == "midiin" then
    local data = {}
    for i = 2, #w do data[#data + 1] = tonumber(w[i]) end
    if #data > 0 then
      emit("midiw < 1 " .. table.concat(data, " "))
      midi_clock(data[1])
      if mdev.event then call(mdev.event, data) end
      if Midi.vports[1].event then call(Midi.vports[1].event, data) end
    end
  elseif c == "oscin" then
    local path, args, types = w[2] or "/", {}, ""
    for i = 3, #w do
      local n = tonumber(w[i])
      if n then args[#args + 1] = n; types = types .. (w[i]:find("[.eE]") and "f" or "i")
      else args[#args + 1] = w[i]; types = types .. "s" end
    end
    emit("oscw < 192.168.1.20 10111 " .. hex(osc_encode(path, args, types)))
    if osc.event then call(osc.event, path, args, { "192.168.1.20", 9000 }) end
    if path:sub(1, 7) == "/remote" then                   -- norns' own: /remote/key n z and /remote/enc n d play the hardware
      local cmd, n, val = path:sub(1, 11), args[1], args[2]
      if #args < 2 then n, val = tonumber(path:sub(13)), args[1] end
      if cmd == "/remote/key" and n and val then press(n, val) elseif cmd == "/remote/enc" and n and val then call_global("enc", n, val) end
    end
  elseif c == "adc" then cut.adc.level = tonumber(w[2]) or 0; cut.adc.hz = tonumber(w[3]) or 0
  elseif c == "probe" then
    local ch, t = tonumber(w[2]) or 1, tonumber(w[3]) or 0
    local v = cutbuf[ch] and cutbuf[ch][frames(t)] or 0
    emit(string.format("probe %d %s %.6f", ch, tostring(t), v))
  elseif c == "restart" then restart()
  elseif c == "sync" then cut_report() emit("sync " .. tostring(w[2]))
  elseif c == "quit" then call_global("cleanup") out:flush() break end
  flush()
  out:flush()
end
