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
--
-- The deep chapter added: parameters and options with the firmware's own methods (value, target,
-- hardSet, set, enableSerialization), Unit:serialize / deserialize / getPresetVersion as in
-- xroot/Unit/init.lua and xroot/Persist/init.lua, onShowMenu, a check for objects wired in a
-- loop, and TEST: a few lines of Lua a lesson step runs against the loaded unit (make, report).
-- The ER-301 runs Lua 5.4; this is LuaJIT (5.1): no // and no table.unpack here.
local out = {}
local quiet = false
local function say(kind, ...) if quiet and kind ~= "RESULT" and kind ~= "ERROR" then return end out[#out + 1] = table.concat({ kind, ... }, "\t") end
local function fail(msg) error(msg, 0) end

-- ---------------------------------------------------------------- objects with named ports
-- a parameter (od::Parameter) and an option (od::Option), as Lua sees them through SWIG
local Param = {}
Param.__index = Param
function Param:value() return self.v end
function Param:target() return self.v end
function Param:hardSet(x) self.v = x end
function Param:softSet(x) self.v = x end
function Param:deserialize(x) self.v = x end
function Param:enableSerialization() self.saved = true end
function Param:disableSerialization() self.saved = false end
function Param:isSerializationNeeded() return self.saved == true end
local Opt = {}
Opt.__index = Opt
function Opt:value() return self.v end
function Opt:set(x) self.v = x end
function Opt:enableSerialization() self.saved = true end
function Opt:isSerializationNeeded() return self.saved == true end

local Obj = {}
local calls = {}
local FIELDS = { mode = true, owner = true, widget = true, saved = true, v = true, base = true, class = true, name = true, mine = true, set = true, type = true, args = true }
Obj.__index = function(o, k)
  if Obj[k] ~= nil then return Obj[k] end
  -- a method of your own C++ class (setSample, follow, setSeed ...): taken on trust, and noted
  if rawget(o, "mine") and type(k) == "string" and k:match("^[a-z]%w*$") and not FIELDS[k] then
    return function(self, ...)
      local a = {}
      for i = 1, select("#", ...) do a[#a + 1] = tostring((select(i, ...))) end
      calls[#calls + 1] = { self.name, k, table.concat(a, " ") }
    end
  end
end
local function newObject(class, def, args, mine)
  local o = setmetatable({ class = class, inputs = {}, outputs = {}, params = {}, options = {}, name = "?", mine = mine }, Obj)
  for _, n in ipairs(def.inputs or {}) do o.inputs[n] = true end
  for _, n in ipairs(def.outputs or {}) do o.outputs[n] = true end
  for _, p in ipairs(def.params or {}) do o.params[p[1]] = setmetatable({ name = p[1], v = p[2], owner = o }, Param) end
  for _, p in ipairs(def.options or {}) do o.options[p[1]] = setmetatable({ name = p[1], v = p[2], owner = o }, Opt) end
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
  self.params[n].v = v
end
Obj.softSet = Obj.hardSet
function Obj:deserializeParameter(n, v) if self.params[n] then self.params[n].v = v return true end return false end
Obj.deserialize = Obj.deserializeParameter
function Obj:setOptionValue(n, v) if self.options[n] then self.options[n].v = v return true end return false end
function Obj:getOptionValue(n) return self.options[n] and self.options[n].v or 0 end
function Obj:hasParametersToSerialize() for _, p in pairs(self.params) do if p.saved then return true end end return false end
function Obj:hasOptionsToSerialize() for _, p in pairs(self.options) do if p.saved then return true end end return false end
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
-- anything drawn (app.Graphic, app.Label, app.SubButton ...): every method is taken and does nothing
local Widget = {}
Widget.__index = function(w, k) return function() return w end end
local function widget() return setmetatable({ widget = true }, Widget) end
app = setmetatable({
  unitNone = "none", unitHertz = "Hz", unitSecs = "s", unitDecibels = "dB", unitPercent = "%", unitCents = "cents",
  octaveScaling = "octave", linearScaling = "linear", SECTION_PLY = 42,
  justifyLeft = 0, justifyCenter = 1, justifyRight = 2,
  FIRMWARE_VERSION = "0.7.0-stolmine.9.7.0",
  LinearDialMap = function(lo, hi)
    if type(lo) == "table" then return setmetatable({ min = lo.min, max = lo.max, name = lo.name }, map) end
    return setmetatable({ min = lo, max = hi }, map)
  end,
  Graphic = widget,
  logError = function(fmt, ...) fail(string.format(fmt, ...)) end,
  logInfo = function() end,
}, { __index = function(t, k)
  if type(k) ~= "string" then return nil end
  if k:match("^unit") or k:match("Scaling$") or k:match("^justify") then return k end
  if k:match("^[A-Z0-9_]+$") then return 0 end                 -- a layout constant (GRID5_LINE1 ...)
  if k:match("^[A-Z]") then return widget end                   -- something drawn
  return function() return 0 end
end })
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
  if a ~= current and b ~= current and current then current.edges[#current.edges + 1] = { a, b } end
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
  self.version = args.version or 1          -- as in xroot/Unit/init.lua
  self.aliases = args.aliases or {}
  self.objects, self.branches, self.edges = {}, {}, {}
  current = self
  say("UNIT", args.file or "?", self.title, self.mnemonic, tostring(self.channelCount))
  say("VERSION", tostring(self.version))
  self:onLoadGraph(self.channelCount)
  -- the firmware sorts the objects so each runs after the ones feeding it; a loop can't be sorted
  do
    local left, n = {}, 0
    for _, o in pairs(self.objects) do left[o] = true; n = n + 1 end
    local moved = true
    while moved and n > 0 do
      moved = false
      for o in pairs(left) do
        local waits = false
        for _, e in ipairs(self.edges) do if e[2] == o and left[e[1]] and e[1] ~= o then waits = true end end
        if not waits then
          local own = false
          for _, e in ipairs(self.edges) do if e[1] == o and e[2] == o then own = true end end
          if not own then left[o] = nil; n = n - 1; moved = true end
        end
      end
    end
    if n > 0 then
      local names = {}
      for o in pairs(left) do names[#names + 1] = o.name end
      table.sort(names)
      fail("Unit.init: Failed to compile the graph. Uncompiled objects: " .. table.concat(names, ", ") .. " (they are wired in a loop)")
    end
  end
  for name, o in pairs(self.objects) do if o.mode then say("MODE", name, o.mode) end end
  local controls, views = self:onLoadViews(self.objects, self.branches)
  controls = controls or {}
  views = views or { expanded = {}, collapsed = {} }
  self.controls = controls
  for id, c in pairs(controls) do c.id = id; c.parent = self end
  if self.onShowMenu ~= Unit.onShowMenu then
    local items, order = self:onShowMenu(self.objects, self.branches)
    self.menu = items or {}
    for id, c in pairs(self.menu) do
      local f = {}
      for k, v in pairs(c.args or {}) do
        if type(v) == "string" then f[#f + 1] = string.format("%q:%q", k, v)
        elseif type(v) == "table" and v.owner then f[#f + 1] = string.format("%q:%q", k, "option:" .. v.owner.name .. "." .. v.name)
        elseif type(v) == "table" and #v > 0 then local t = {}; for _, x in ipairs(v) do t[#t + 1] = string.format("%q", tostring(x)) end; f[#f + 1] = string.format("%q:[%s]", k, table.concat(t, ","))
        end
      end
      say("MENU", id, c.type or "?", "{" .. table.concat(f, ",") .. "}")
    end
    for _, id in ipairs(order or {}) do
      if not self.menu[id] then fail(string.format("the menu lists '%s', but onShowMenu made no control called that", tostring(id))) end
    end
    say("MENUORDER", table.concat(order or {}, "\t"))
  end
  for id, c in pairs(controls) do
    local f = {}
    for k, v in pairs(c.args or {}) do
      if type(v) == "number" or type(v) == "string" or type(v) == "boolean" then f[#f + 1] = string.format("%q:%s", k, type(v) == "string" and string.format("%q", v) or tostring(v))
      elseif type(v) == "table" and getmetatable(v) == map then
        f[#f + 1] = string.format("%q:[%s,%s]", k, tostring(v.min), tostring(v.max))
        if v.name then f[#f + 1] = string.format("%q:%q", k .. "Name", v.name) end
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
function Unit:onShowMenu() end
function Unit:notifyControls() end
function Unit:onRemove() end
-- what a preset holds (xroot/Unit/init.lua, xroot/Persist/init.lua): the unit's version, every
-- parameter and option that asked to be saved (enableSerialization), and what each control adds
function Unit:serialize()
  local t = { unitVersion = self.version, firmwareVersion = app.FIRMWARE_VERSION, objects = {}, controls = {}, branches = {} }
  for name, o in pairs(self.objects) do
    local params, options
    for pn, p in pairs(o.params) do if p.saved then params = params or {}; params[pn] = p.v end end
    for on, p in pairs(o.options) do if p.saved then options = options or {}; options[on] = p.v end end
    if params or options then t.objects[name] = { params = params, options = options } end
  end
  for id, c in pairs(self.controls or {}) do
    if type(c.serialize) == "function" then
      local d = c:serialize()
      if type(d) == "table" and next(d) ~= nil then t.controls[id] = d end
    end
  end
  return t
end
function Unit:deserialize(t)
  if type(t) ~= "table" then fail("deserialize: a preset is a table") end
  for oname, data in pairs(t.objects or {}) do
    local o = self.objects[oname]
    if not o and self.aliases[oname] then
      for _, other in ipairs(self.aliases[oname]) do o = o or self.objects[other] end
    end
    if o then
      for k, v in pairs(data.params or {}) do o:deserializeParameter(k, v) end
      for k, v in pairs(data.options or {}) do o:setOptionValue(k, v) end
    end
  end
  for id, d in pairs(t.controls or {}) do
    local c = self.controls and self.controls[id]
    if c and type(c.deserialize) == "function" then c:deserialize(d) end
  end
end
function Unit:getPresetVersion(t)
  if type(t) == "table" and type(t.unitVersion) == "number" then return t.unitVersion end
  return 0
end

-- ---------------------------------------------------------------- view controls
local function control(kind, required, after)
  local C = Class {}
  function C:init(args)
    args = args or {}
    for _, k in ipairs(required) do
      if args[k] == nil then fail(kind .. " {...} needs " .. k .. " = ...") end
    end
    self.type, self.args = kind, args
    if after then after(self, args) end
  end
  function C:serialize() return {} end
  function C:deserialize() end
  return C
end
local function has(o, what, kind) return type(o) == "table" and o.params and o.params[what] or fail(string.format("%s.init: %s does not have a %s parameter.", kind, type(o) == "table" and o.name or tostring(o), what)) end
-- a GainBias control saves its fader (Bias) and its sub-chain's amount (Gain) in presets by itself
local GainBias = control("GainBias", { "button", "branch", "gainbias", "range" }, function(self, a)
  has(a.gainbias, "Gain", "GainBias"):enableSerialization()
  local bias = has(a.gainbias, "Bias", "GainBias")
  bias:enableSerialization()
  if a.initialBias then bias:hardSet(a.initialBias) end
  if a.initialGain then a.gainbias.params.Gain:hardSet(a.initialGain) end
  self.branch = a.branch
end)
local Gate = control("Gate", { "button", "branch", "comparator" })
local function optionAfter(self, a)
  if type(a.option) ~= "table" or not a.option.set then fail("OptionControl {...}: option = objects.NAME:getOption(\"...\") found no such option") end
  a.option:enableSerialization()
  self.option, self.choices = a.option, a.choices
end
local OptionControl = control("OptionControl", { "button", "option", "choices" }, optionAfter)
function OptionControl:subReleased(i, shifted) if shifted then return false end self.option:set(i) return true end
local Fader = control("Fader", { "button", "param" }, function(self, a) if type(a.param) == "table" and a.param.enableSerialization then a.param:enableSerialization() end end)
local Pitch = control("Pitch", { "button", "branch", "offset" }, function(self, a)
  if a.description == nil then fail("Pitch {...} needs description = ...") end
  if a.range == nil then fail("Pitch {...} needs range = ...") end
  local p = type(a.offset) == "table" and a.offset.params and (a.offset.params.Offset or a.offset.params.Bias) or fail("Pitch.init: the offset object has no Offset parameter (use app.ConstantOffset())")
  p:enableSerialization()
  self.branch = a.branch
end)
local ViewControl = Class {}
function ViewControl:init(args) self.type = "ViewControl"; self.args = type(args) == "table" and args or {}; if type(args) == "string" then self.instanceName = args end end
function ViewControl:setClassName(n) self.type = n end
function ViewControl:setInstanceName(n) self.instanceName = n end
function ViewControl:setMainCursorController() end
function ViewControl:setControlGraphic(g) self.controlGraphic = g end
function ViewControl:addSpotDescriptor(d) self.spots = (self.spots or 0) + 1 end
function ViewControl:serialize() return {} end
function ViewControl:deserialize() end
function ViewControl:getBranch() return self.branch end
function ViewControl:onCursorEnter() end
function ViewControl:onCursorLeave() end
function ViewControl:subReleased() return false end
function ViewControl:encoder() return false end
local Task = control("Task", { "description" })
local MenuHeader = control("MenuHeader", { "description" })
local MenuOption = control("OptionControl", { "description", "option", "choices" }, optionAfter)

-- the firmware's named dial maps (xroot/Encoder.lua), with the range each covers
MAPS = {
  ["default"] = { -1, 1 }, ["[-1,1]"] = { -1, 1 }, ["[0,1]"] = { 0, 1 }, ["unit"] = { 0, 1 }, ["percent"] = { 0, 100 },
  ["speed"] = { -3, 3 }, ["cents"] = { -3600, 3600 }, ["feedback"] = { -36, 0 }, ["volume"] = { -60, 12 }, ["decibel36"] = { -36, 36 },
  ["gain36dB"] = { 0, 36 }, ["[0,0.25]"] = { 0, 0.25 }, ["[0,2]"] = { 0, 2 }, ["[0,10]"] = { 0, 10 }, ["[0,0.1]"] = { 0, 0.1 },
  ["[0,36]"] = { 0, 36 }, ["[-20,20]"] = { -20, 20 }, ["[-10,10]"] = { -10, 10 }, ["[-5,5]"] = { -5, 5 }, ["gain"] = { -10, 10 },
  ["freqGain"] = { -10000, 10000 }, ["bias"] = { -5, 5 }, ["clockFreq"] = { 0, 64 }, ["oscFreq"] = { 0, 28160 }, ["filterFreq"] = { 0, 14080 },
  ["slewTimes"] = { 0, 1000 }, ["timeFactors"] = { 0.0625, 16 }, ["speedFactors"] = { -16, 16 }, ["rate"] = { 0, 10000 }, ["ADSR"] = { 0, 99 },
  ["tempo"] = { 1, 501 }, ["int[0,99]"] = { 0, 99 }, ["int[0,100]"] = { 0, 100 }, ["int[1,100]"] = { 1, 100 }, ["int[1,256]"] = { 1, 256 },
  ["int[0,256]"] = { 0, 256 }, ["int[1,32]"] = { 1, 32 }, ["int[-32,32]"] = { -32, 32 }, ["int[-4,4]"] = { -4, 4 }, ["[1,32]"] = { 1, 32 }, ["int[0,32]"] = { 0, 32 },
}
local lib = {}
for name, def in pairs(CLASSES) do
  lib[name] = function(...)
    if def.base == "Graphic" then local g = newObject(name, def, true, true); g.base = "Graphic"; return g end
    return newObject(name, def, (select("#", ...) > 0) and true or nil, true)
  end
end
local core = {}
for name, def in pairs(CORE) do core[name] = function() return newObject(name, def) end end

local modules = {
  ["Base.Class"] = Class, ["Unit"] = Unit,
  ["Unit.ViewControl"] = ViewControl, ["Unit.ViewControl.GainBias"] = GainBias, ["Unit.ViewControl.Gate"] = Gate,
  ["Unit.ViewControl.OptionControl"] = OptionControl, ["Unit.ViewControl.Fader"] = Fader, ["Unit.ViewControl.Pitch"] = Pitch,
  ["Unit.MenuControl.Task"] = Task, ["Unit.MenuControl.Header"] = MenuHeader,
  ["Encoder"] = { getMap = function(n)
    local r = MAPS[n]
    if not r then fail("Encoder.getMap(\"" .. tostring(n) .. "\"): the firmware has no dial map called that (xroot/Encoder.lua lists them: \"[0,1]\", \"[-1,1]\", \"oscFreq\", \"filterFreq\", \"cents\", \"volume\" ...)") end
    return setmetatable({ name = n, min = r[1], max = r[2] }, map)
  end },
  ["Unit.MenuControl.OptionControl"] = MenuOption,
  ["Persist.Serialization"] = { get = function(path, t)
    for key in tostring(path):gmatch("[^/]+") do
      if type(t) ~= "table" then return nil end
      t = t[key]
      if t == nil then return nil end
    end
    return t
  end },
  ["Utils"] = {
    split = function(s, sep) local t = {}; for w in tostring(s):gmatch("[^" .. (sep or " ") .. "]+") do t[#t + 1] = w end; return t end,
    shallowCopy = function(t) local c = {}; for k, v in pairs(t) do c[k] = v end; return c end,
  },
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
for _, c in ipairs(calls) do say("CALL", c[1], c[2], c[3]) end
-- a lesson step's own test: a few lines of Lua run against the unit (make a unit, press its
-- buttons, save it and load it into another), reporting what it finds
if TEST then
  quiet = true
  local first = ((toc and toc.units) or ONLY or {})[1]
  local env = setmetatable({
    make = function(channels)
      local U = require(PKG .. "." .. first.moduleName)
      return U { channelCount = channels or 1, file = first.moduleName .. ".lua" }
    end,
    report = function(key, value) say("RESULT", tostring(key), tostring(value)) end,
  }, { __index = _G })
  try(function()
    local chunk, err = loadstring(TEST, "=test")
    if not chunk then fail(err) end
    setfenv(chunk, env)
    chunk()
  end)
end
print(table.concat(out, "\n"))
