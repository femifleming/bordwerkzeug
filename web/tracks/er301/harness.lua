-- Wirewood's stand-in for the ER-301's Lua side, so a unit file can be run on the Mac.
--
-- The page puts three things in front of this file: CLASSES (the package's C++ classes and their
-- ports, read from the .h files), FILES (the package's Lua files by name) and PKG (its name).
-- Then this builds just enough of the firmware (Base.Class, Unit, the view controls, app.*,
-- connect and tie) to load every unit in toc.lua, mono and stereo, and print what it built:
-- every object, connection, tie, sub-chain (branch), control and view, one per line. Mistakes
-- come out as ERROR lines with the file and line, like the ER-301's own log.
--
-- It follows the firmware (xroot/Unit/init.lua, xroot/boot/globals-setup.lua) but is not it:
-- the emulator is the real test.
local out = {}
local function say(...) out[#out + 1] = table.concat({ ... }, "\t") end
local function fail(msg) error(msg, 0) end

-- ---------------------------------------------------------------- objects with named ports
local Obj = {}
Obj.__index = Obj
local function newObject(class, def, args)
  local o = setmetatable({ class = class, inputs = {}, outputs = {}, params = {}, options = {}, name = "?" }, Obj)
  for _, n in ipairs(def.inputs or {}) do o.inputs[n] = true end
  for _, n in ipairs(def.outputs or {}) do o.outputs[n] = true end
  for _, p in ipairs(def.params or {}) do o.params[p[1]] = { name = p[1], value = p[2], owner = o } end
  for _, p in ipairs(def.options or {}) do o.options[p[1]] = { name = p[1], value = p[2], owner = o } end
  if def.args and (args == nil) then
    fail(class .. "() needs an argument: its constructor in C++ takes one")
  end
  return o
end
function Obj:setName(n) self.name = n end
function Obj:name() return self.name end
function Obj:getInput(n) return self.inputs[n] and { object = self, port = n } or nil end
function Obj:getOutput(n) return self.outputs[n] and { object = self, port = n } or nil end
function Obj:getParameter(n) return self.params[n] end
function Obj:getOption(n) return self.options[n] end
function Obj:hardSet(n, v)
  if not self.params[n] then fail(string.format("%s(%s) has no parameter '%s'", self.class, self.name, tostring(n))) end
  self.params[n].value = v
end
Obj.softSet = Obj.hardSet
function Obj:setGateMode() self.mode = "gate" end
function Obj:setTriggerMode() self.mode = "trigger" end
function Obj:setTriggerOnRiseMode() self.mode = "trigger" end
function Obj:setToggleMode() self.mode = "toggle" end
function Obj:setSample() end
function Obj:follow() end

local STOCK = {
  ParameterAdapter = { inputs = { "In" }, outputs = { "Out" }, params = { { "Out", 0 }, { "Gain", 0 }, { "Bias", 0 }, { "Min", 0 }, { "Max", 0 }, { "Center", 0 } } },
  GainBias = { inputs = { "In" }, outputs = { "Out" }, params = { { "Gain", 1 }, { "Bias", 0 } } },
  ConstantOffset = { inputs = { "In" }, outputs = { "Out" }, params = { { "Offset", 0 } } },
  Constant = { outputs = { "Out" }, params = { { "Value", 0 } } },
  Comparator = { inputs = { "In" }, outputs = { "Out" }, params = { { "Threshold", 0.1 }, { "Hysteresis", 0.05 } }, options = { { "Mode", 1 }, { "State", 0 } } },
  MinMax = { inputs = { "In" }, params = { { "Min", 0 }, { "Max", 0 }, { "Center", 0 } } },
  Multiply = { inputs = { "Left", "Right" }, outputs = { "Out" } },
  Sum = { inputs = { "Left", "Right" }, outputs = { "Out" } },
}
local CORE = {
  SineOscillator = { inputs = { "V/Oct", "Sync", "Fundamental", "Phase", "Feedback" }, outputs = { "Out" }, params = { { "Internal Phase", 0 } } },
}

-- ---------------------------------------------------------------- app
local map = {}
map.__index = map
function map:setSteps(...) self.steps = { ... } return self end
function map:setRounding(r) self.rounding = r return self end
function map:setZero(z) self.zero = z return self end
app = {
  unitNone = "none", unitHertz = "Hz", unitSecs = "s", unitDecibels = "dB", unitPercent = "%", unitCents = "cents",
  octaveScaling = "octave", linearScaling = "linear", SECTION_PLY = 42,
  justifyLeft = 0, justifyCenter = 1, justifyRight = 2,
  LinearDialMap = function(lo, hi) return setmetatable({ min = lo, max = hi }, map) end,
  Graphic = function() return { addChild = function() end } end,
  logError = function(fmt, ...) fail(string.format(fmt, ...)) end,
  logInfo = function() end,
}
for name, def in pairs(STOCK) do
  app[name] = function(...) local o = newObject(name, def, (select("#", ...) > 0) and true or nil); return o end
end

-- ---------------------------------------------------------------- connect and tie (as in xroot/boot/globals-setup.lua)
local current
local function label(o) if o == current then return "self" end return o.name end
function connect(a, ap, b, bp)
  if type(a) ~= "table" or type(b) ~= "table" then fail("connect: one of the two objects is nil (a misspelled name?)") end
  if a == current then
    if not (ap == "In1" or ap == "In2") then fail("connect: a unit's inputs are In1 and In2, not '" .. tostring(ap) .. "'") end
    if ap == "In2" and current.channelCount < 2 then fail("connect: In2 only exists in a stereo chain (check channelCount)") end
  elseif not a.outputs[ap] then
    fail(string.format("connect: %s(%s) has no output called '%s'", a.class, a.name, tostring(ap)))
  end
  if b == current then
    if not (bp == "Out1" or bp == "Out2") then fail("connect: a unit's outputs are Out1 and Out2, not '" .. tostring(bp) .. "'") end
    if bp == "Out2" and current.channelCount < 2 then fail("connect: Out2 only exists in a stereo chain (check channelCount)") end
  elseif not b.inputs[bp] then
    fail(string.format("connect: %s(%s) has no input called '%s'", b.class, b.name, tostring(bp)))
  end
  say("CONNECT", label(a), ap, label(b), bp)
end
function tie(slave, sp, master, mp)
  if type(master) == "string" then say("TIE", label(slave), sp, "expression", master) return end
  if type(slave) ~= "table" or type(master) ~= "table" then fail("tie: one of the two objects is nil (a misspelled name?)") end
  if not (slave.params[sp] or slave.options[sp]) then fail(string.format("tie: %s(%s) has no parameter/option named '%s'", slave.class, slave.name, tostring(sp))) end
  if not (master.params[mp] or master.options[mp]) then fail(string.format("tie: %s(%s) has no parameter/option named '%s'", master.class, master.name, tostring(mp))) end
  say("TIE", label(slave), sp, label(master), mp)
end

-- ---------------------------------------------------------------- Base.Class (hump.class, as the firmware has it)
local function include_helper(to, from, seen)
  if from == nil then return to elseif type(from) ~= "table" then return from elseif seen[from] then return seen[from] end
  seen[from] = to
  for k, v in pairs(from) do k = include_helper({}, k, seen); if to[k] == nil then to[k] = include_helper({}, v, seen) end end
  return to
end
local function include(class, other) return include_helper(class, other, {}) end
local function new(class)
  local inc = class.__includes or {}
  if getmetatable(inc) then inc = { inc } end
  for _, other in ipairs(inc) do include(class, other) end
  class.__index = class
  class.init = class.init or class[1] or function() end
  class.include = class.include or include
  return setmetatable(class, { __call = function(c, ...) local o = setmetatable({}, c); o:init(...); return o end })
end
local Class = setmetatable({ new = new, include = include }, { __call = function(_, ...) return new(...) end })

-- ---------------------------------------------------------------- Unit
local Unit = Class {}
function Unit:init(args)
  if not args.title then fail("Unit.init: title is missing (set args.title before Unit.init)") end
  self.title = args.title
  self.mnemonic = args.mnemonic or "?"
  self.channelCount = args.channelCount
  self.objects, self.branches = {}, {}
  current = self
  say("UNIT", args.file or "?", self.title, self.mnemonic, tostring(self.channelCount))
  self:onLoadGraph(self.channelCount)
  local controls, views = self:onLoadViews(self.objects, self.branches)
  controls = controls or {}
  views = views or { expanded = {}, collapsed = {} }
  for id, c in pairs(controls) do
    local f = {}
    for k, v in pairs(c.args or {}) do
      if type(v) == "number" or type(v) == "string" or type(v) == "boolean" then f[#f + 1] = string.format("%q:%s", k, type(v) == "string" and string.format("%q", v) or tostring(v))
      elseif type(v) == "table" and getmetatable(v) == map then f[#f + 1] = string.format("%q:[%s,%s]", k, tostring(v.min), tostring(v.max))
      elseif type(v) == "table" and v.__branch then f[#f + 1] = string.format("%q:%q", k, "branch:" .. v.name)
      elseif type(v) == "table" and v.class then f[#f + 1] = string.format("%q:%q", k, "object:" .. v.name)
      elseif type(v) == "table" and v.owner then f[#f + 1] = string.format("%q:%q", k, "option:" .. v.owner.name .. "." .. v.name)
      elseif type(v) == "table" then local t = {}; for _, x in ipairs(v) do t[#t + 1] = string.format("%q", tostring(x)) end; f[#f + 1] = string.format("%q:[%s]", k, table.concat(t, ","))
      end
    end
    say("CONTROL", id, c.type or "ViewControl", "{" .. table.concat(f, ",") .. "}")
  end
  for name, list in pairs(views) do
    if type(list) == "table" then
      for _, id in ipairs(list) do
        if not controls[id] then fail(string.format("the %s view lists '%s', but onLoadViews made no control called that", name, tostring(id))) end
      end
      say("VIEW", name, table.concat(list, "\t"))
    end
  end
end
function Unit:addObject(name, o)
  if type(o) ~= "table" or not o.class then fail("addObject('" .. tostring(name) .. "', ...): that isn't an object (did the constructor exist?)") end
  o:setName(name)
  self.objects[name] = o
  say("OBJECT", name, o.class)
  return o
end
function Unit:addMonoBranch(name, inObject, inletName, outObject, outletName)
  if type(inObject) ~= "table" or not inObject.inputs[inletName] then fail(string.format("addMonoBranch('%s'): the object has no input called '%s'", tostring(name), tostring(inletName))) end
  if type(outObject) ~= "table" or not outObject.outputs[outletName] then fail(string.format("addMonoBranch('%s'): the object has no output called '%s'", tostring(name), tostring(outletName))) end
  local b = { __branch = true, name = name }
  self.branches[name] = b
  say("BRANCH", name, inObject.name .. "." .. inletName)
  return b
end
function Unit:onLoadGraph() end
function Unit:onLoadViews() return {}, { expanded = {}, collapsed = {} } end
function Unit:notifyControls() end
function Unit:serialize() return {} end
function Unit:deserialize() end
function Unit:onRemove() end

-- ---------------------------------------------------------------- view controls
local function control(kind, required)
  local C = Class {}
  function C:init(args)
    args = args or {}
    for _, k in ipairs(required) do
      if args[k] == nil then fail(kind .. " {...} needs " .. k .. " = ...") end
    end
    self.type, self.args = kind, args
  end
  return C
end
local GainBias = control("GainBias", { "button", "branch", "gainbias", "range" })
local Gate = control("Gate", { "button", "branch", "comparator" })
local OptionControl = control("OptionControl", { "button", "option", "choices" })
local Fader = control("Fader", { "button", "param" })
local Pitch = control("Pitch", { "button", "branch", "offset" })
local ViewControl = Class {}
function ViewControl:init(args) self.type = "ViewControl"; self.args = type(args) == "table" and args or {} end
function ViewControl:setClassName(n) self.type = n end
function ViewControl:setMainCursorController() end
function ViewControl:setControlGraphic() end
function ViewControl:addSpotDescriptor() end
local Task = control("Task", { "description" })
local MenuHeader = control("MenuHeader", { "description" })

local lib = {}
for name, def in pairs(CLASSES) do
  lib[name] = function(...)
    if def.base == "Graphic" then local g = newObject(name, def, true); g.base = "Graphic"; return g end
    return newObject(name, def, (select("#", ...) > 0) and true or nil)
  end
end
local core = {}
for name, def in pairs(CORE) do core[name] = function() return newObject(name, def) end end

local modules = {
  ["Base.Class"] = Class, ["Unit"] = Unit,
  ["Unit.ViewControl"] = ViewControl, ["Unit.ViewControl.GainBias"] = GainBias, ["Unit.ViewControl.Gate"] = Gate,
  ["Unit.ViewControl.OptionControl"] = OptionControl, ["Unit.ViewControl.Fader"] = Fader, ["Unit.ViewControl.Pitch"] = Pitch,
  ["Unit.MenuControl.Task"] = Task, ["Unit.MenuControl.Header"] = MenuHeader,
  ["Encoder"] = { getMap = function(n) return setmetatable({ name = n, min = 0, max = 1 }, map) end },
  ["Package.Library"] = Class { init = function() end },
  ["core.libcore"] = core,
  [PKG .. ".lib" .. PKG] = lib,
}
local loading = {}
local realRequire = require
function require(name)
  if modules[name] ~= nil then return modules[name] end
  local short = name:match("^" .. PKG .. "%.(.+)$")
  if short and FILES[short .. ".lua"] then
    if loading[name] then fail("require: " .. name .. " requires itself") end
    loading[name] = true
    local chunk, err = loadstring(FILES[short .. ".lua"], "=" .. short .. ".lua")
    if not chunk then fail(err) end
    local v = chunk()
    modules[name] = v == nil and true or v
    loading[name] = nil
    return modules[name]
  end
  if name:match("^" .. PKG .. "%.") then fail("require \"" .. name .. "\": there's no file " .. name:gsub("^" .. PKG .. "%.", "") .. ".lua in the package (and the C++ library is " .. PKG .. ".lib" .. PKG .. ")") end
  if name:match("%.lib") then fail("require \"" .. name .. "\": the package's C++ library is called " .. PKG .. ".lib" .. PKG) end
  fail("require \"" .. name .. "\": Wirewood's stand-in doesn't know that module (the emulator might)")
end

-- ---------------------------------------------------------------- run it
local function try(f, ...)
  local ok, err = pcall(f, ...)
  if not ok then say("ERROR", tostring(err)) end
  return ok
end

local toc
if FILES["toc.lua"] then
  try(function()
    local chunk, err = loadstring(FILES["toc.lua"], "=toc.lua")
    if not chunk then fail(err) end
    toc = chunk()
    if type(toc) ~= "table" then fail("toc.lua: it must return a table: return { title = ..., name = ..., units = { ... } }") end
    if toc.name ~= PKG then fail(string.format("toc.lua: name is '%s', but the package is called '%s' (they must be the same)", tostring(toc.name), PKG)) end
    if type(toc.units) ~= "table" or #toc.units == 0 then fail("toc.lua: units = { ... } lists no units") end
    say("TOCNAME", toc.name, tostring(toc.title))
    for _, u in ipairs(toc.units) do
      if not u.moduleName then fail("toc.lua: a unit has no moduleName") end
      say("TOC", tostring(u.title), u.moduleName, tostring(u.category))
    end
  end)
end
for _, u in ipairs((toc and toc.units) or ONLY or {}) do
  local file = u.moduleName:gsub("%.", "/") .. ".lua"
  local flat = u.moduleName .. ".lua"
  if not FILES[flat] then say("ERROR", "toc.lua lists " .. u.moduleName .. ", but there's no " .. flat .. " in the package")
  else
    for _, ch in ipairs({ 1, 2 }) do
      try(function()
        local U = require(PKG .. "." .. u.moduleName)
        if type(U) ~= "table" then fail(flat .. " must end with: return " .. u.moduleName) end
        U { channelCount = ch, file = flat }
      end)
    end
  end
end
print(table.concat(out, "\n"))
