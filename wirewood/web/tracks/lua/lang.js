// Lua in the editor: its colours, the words Tab offers, and a few shapes (snippets).
// Shared by the lua and norns modules (norns adds its own script words).

export const LUA_RULES = [
  [/--\[(=*)\[[\s\S]*?\]\1\]/, 'c'],                 // --[[ a long comment ]]
  [/--.*/, 'c'],                                      // -- a comment to the end of the line
  [/\[(=*)\[[\s\S]*?\]\1\]/, 's'],                    // [[ a long string ]]
  [/'(?:\\.|[^'\\\n])*'|"(?:\\.|[^"\\\n])*"/, 's'],
  [/\b(?:and|break|do|else|elseif|end|false|for|function|goto|if|in|local|nil|not|or|repeat|return|then|true|until|while)\b/, 'k'],
  [/\b(?:0[xX][0-9a-fA-F]+|\d+(?:\.\d+)?(?:[eE][-+]?\d+)?)\b/, 'n'],
  [/\bself\b/, 'v'],
  [/[A-Za-z_][\w]*(?=\s*[({"'])/, 'f'],
  [/\.\.|[{}()[\];,.:#]/, 'p'],
];

const CORE = ['local', 'function', 'return', 'end', 'then', 'elseif', 'else', 'while', 'repeat', 'until', 'break', 'true', 'false', 'nil', 'and', 'not',
  'print', 'pairs', 'ipairs', 'tostring', 'tonumber', 'type', 'require', 'setmetatable', 'getmetatable', 'pcall', 'error', 'select', 'unpack',
  'math.floor', 'math.ceil', 'math.random', 'math.randomseed', 'math.abs', 'math.min', 'math.max', 'math.huge', 'math.pi', 'math.sin', 'math.fmod',
  'string.format', 'string.rep', 'string.sub', 'string.upper', 'string.lower', 'string.byte', 'string.char', 'gmatch', 'match', 'gsub', 'format',
  'table.insert', 'table.remove', 'table.concat', 'table.sort',
  'coroutine.create', 'coroutine.resume', 'coroutine.yield', 'coroutine.status', 'coroutine.wrap', 'package.preload',
  '__index', '__tostring',
  // the deep chapter
  'rawget', 'rawset', 'xpcall', 'debug.traceback', 'collectgarbage', 'load', 'setfenv', 'os.clock', 'package.loaded',
  'string.find', 'string.match', 'string.gmatch', 'string.gsub', 'find', 'sub', 'rep',
  '__newindex', '__call', '__add', '__sub', '__mul', '__eq', '__lt', '__le', '__concat', '__len'];

export const NORNS_WORDS = ['init', 'redraw', 'key', 'enc', 'cleanup',
  'screen.clear', 'screen.level', 'screen.move', 'screen.move_rel', 'screen.line', 'screen.line_rel', 'screen.rect', 'screen.circle', 'screen.arc',
  'screen.stroke', 'screen.fill', 'screen.text', 'screen.text_right', 'screen.text_center', 'screen.pixel', 'screen.update', 'screen.font_size',
  'screen.font_face', 'screen.line_width', 'screen.aa', 'screen.text_extents',
  'clock.run', 'clock.sleep', 'clock.sync', 'clock.cancel', 'clock.get_beats', 'clock.get_tempo', 'clock.get_beat_sec',
  'metro.init', 'params:add_number', 'params:add_control', 'params:add_option', 'params:add_separator', 'params:set', 'params:get',
  'params:delta', 'params:string', 'params:set_action', 'params:bang', 'controlspec.new', 'controlspec.FREQ',
  'engine.name', 'engine.hz', 'engine.amp', 'engine.release', 'engine.cutoff', 'engine.pw', 'engine.pan',
  'util.clamp', 'util.wrap', 'util.round', 'util.linlin', 'musicutil.note_num_to_freq', 'musicutil.generate_scale', 'musicutil.note_num_to_name'];

const SNIPPETS = {
  fn: 'function $()\n  \nend',
  lfn: 'local function $()\n  \nend',
  for: 'for i = 1, $ do\n  \nend',
  fori: 'for i, v in ipairs($) do\n  \nend',
  forp: 'for k, v in pairs($) do\n  \nend',
  if: 'if $ then\n  \nend',
  ife: 'if $ then\n  \nelse\n  \nend',
  while: 'while $ do\n  \nend',
  rep: 'repeat\n  $\nuntil ',
  note: 'print("note " .. $ .. " 0.25")',
};
const NORNS_SNIPPETS = {
  init: 'function init()\n  $\nend',
  redraw: 'function redraw()\n  screen.clear()\n  screen.level(15)\n  $\n  screen.update()\nend',
  key: 'function key(n, z)\n  $\nend',
  enc: 'function enc(n, d)\n  $\nend',
  crun: 'clock.run(function()\n  while true do\n    clock.sync(1/4)\n    $\n  end\nend)',
};

export const LUA_LANG = { rules: LUA_RULES, words: CORE, snippets: SNIPPETS, comment: '--', pairs: '()[]{}""\'\'', word: /[\w.:]/ };
export const NORNS_LANG = { rules: LUA_RULES, words: CORE.concat(NORNS_WORDS), snippets: Object.assign({}, SNIPPETS, NORNS_SNIPPETS), comment: '--', pairs: '()[]{}""\'\'', word: /[\w.:]/ };

/** a <pre> of code for a lesson's text, with < > & made safe */
export const pre = code => '<pre>' + String(code).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;') + '</pre>';
export const esc = s => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
