// The lua bench's pure half (no DOM: node tests import it).
//
// Your Lua prints lines; the bench turns some of them into sound:
//   note 60 0.25     a MIDI note for 0.25 s (the next thing starts after it)
//   rest 0.25        silence
//   hit kick 0.25    a drum (kick, snare, hat); without a length it doesn't move time on
//   hz 440 0.5       a frequency instead of a MIDI note
//   at 1.5           jump the write head to 1.5 s (a scheduler uses this to play voices together)
// Everything else is just text in the console.

export function parseOutput(stdout) {
  const lines = String(stdout || '').split('\n').map(l => l.replace(/\r$/, '')).filter(l => l.trim() !== '');
  const events = [], text = [];
  let at = 0;
  const num = (x, d) => { const v = x === undefined ? d : Number(x); return Number.isFinite(v) ? v : NaN; };
  for (const raw of lines) {
    const w = raw.trim().split(/\s+/), cmd = w[0];
    if (cmd === 'note' && w.length >= 2 && w.length <= 3) {
      const midi = num(w[1]), dur = num(w[2], 0.25);
      if (Number.isFinite(midi) && dur >= 0) { events.push({ kind: 'note', midi: Math.round(midi), dur, at }); at += dur; continue; }
    } else if (cmd === 'rest' && w.length <= 2) {
      const dur = num(w[1], 0.25);
      if (dur >= 0) { events.push({ kind: 'rest', dur, at }); at += dur; continue; }
    } else if (cmd === 'hit' && w.length >= 2 && w.length <= 3 && /^(kick|snare|hat)$/.test(w[1])) {
      const dur = num(w[2], 0);
      if (dur >= 0) { events.push({ kind: 'hit', drum: w[1], dur, at }); at += dur; continue; }
    } else if (cmd === 'hz' && w.length >= 2 && w.length <= 3) {
      const hz = num(w[1]), dur = num(w[2], 0.25);
      if (hz > 0 && dur >= 0) { events.push({ kind: 'hz', hz, dur, at }); at += dur; continue; }
    } else if (cmd === 'at' && w.length === 2) {
      const t = num(w[1]);
      if (t >= 0) { at = t; continue; }
    }
    text.push(raw);
  }
  const sounding = events.filter(e => e.kind !== 'rest');
  return {
    printed: lines.map(l => l.trim()), text, events,
    notes: events.filter(e => e.kind === 'note').map(e => e.midi),
    hits: events.filter(e => e.kind === 'hit'),
    rests: events.filter(e => e.kind === 'rest').length,
    end: Math.max(0, ...events.map(e => e.at + e.dur)),
    sounding: sounding.length,
  };
}

/** LuaJIT's error text -> { line, message, friendly } (file is main.lua for lua.run, script.lua for norns) */
export function parseLuaError(stderr, file = 'main.lua') {
  const s = String(stderr || '').replace(/^(?:\S*\/)?luajit: /m, '');
  const first = s.split('\n').find(l => l.trim() && !/^stack traceback/.test(l)) || s.trim();
  const re = new RegExp(file.replace('.', '\\.') + ':(\\d+): (.*)');
  // the message is the first line. When that line has no position (error(msg, 0), or an error inside a
  // chunk made by load), only the LINE is taken from the traceback: where in the file it came from.
  const here = first.match(re), m = here || s.match(re);
  const message = here ? here[2] : first.replace(/^\[string "[^"]*"\]:\d+: /, '');
  return { line: m ? +m[1] : undefined, message, friendly: friendlyLua(message, m ? +m[1] : 0) };
}

export function friendlyLua(msg, line = 0) {
  const m = String(msg || '');
  let x;
  const at = line ? `line ${line}: ` : '';
  if ((x = m.match(/attempt to call (?:global|local|field|upvalue|method) '([^']+)' \(a nil value\)/))) return at + `there's no function called "${x[1]}" here. Check the spelling (Lua cares about capitals: print, not Print), and that it's made above the line that uses it.`;
  if ((x = m.match(/attempt to call (?:global|local|field|upvalue) '([^']+)' \(a (\w+) value\)/))) return at + `"${x[1]}" is a ${x[2]}, not a function, so it can't be called with ( ).`;
  if (/attempt to call a nil value/.test(m)) return at + `something you called with ( ) doesn't exist (it's nil). A misspelt function name?`;
  if ((x = m.match(/attempt to (?:perform arithmetic on|concatenate|get length of|compare) (?:global|local|field|upvalue) '([^']+)' \(a nil value\)/))) return at + `"${x[1]}" is nil here: it has no value yet. Did you give it one (local ${x[1]} = ...) and spell it the same?`;
  if (/attempt to concatenate .*a table value/.test(m)) return at + `.. joins text and numbers, not tables. Print one item (t[1]) or join them with table.concat(t, " ").`;
  if (/attempt to concatenate .*a (nil|boolean) value/.test(m)) return at + `.. can only join text and numbers; one side here is ${m.match(/a (nil|boolean) value/)[1]}. tostring(x) turns anything into text.`;
  if (/attempt to perform arithmetic on .*a nil value/.test(m)) return at + `some maths here uses a nil (a value that doesn't exist). A list index past the end? A field name spelt differently?`;
  if (/attempt to perform arithmetic on .*a string value/.test(m)) return at + `that's text, not a number: tonumber("60") turns text into a number.`;
  if ((x = m.match(/attempt to index (?:global|local|field|upvalue) '([^']+)' \(a nil value\)/))) return at + `"${x[1]}" is nil, so there's nothing to look inside with . or [ ]. ${x[1] === 'self' ? 'Calling a method? Use a colon: thing:method(), not thing.method().' : 'Is it made, and spelt the same?'}`;
  if (/attempt to index .*a (nil|number) value/.test(m)) return at + `you looked inside something (with . or [ ]) that isn't a table.`;
  if (/attempt to compare (\w+) with (\w+)/.test(m)) return at + `< and > can't compare these (${m.match(/compare (.*)/)[1]}). Is one of them nil?`;
  if ((x = m.match(/'end' expected \(to close '(\w+)' at line (\d+)\)/))) return at + `the ${x[1]} on line ${x[2]} never got its end. Every function, if, for and while needs an end (like a closing tag).`;
  if (/'end' expected/.test(m)) return at + `an end is missing: every function, if, for and while needs one.`;
  if (/'<eof>' expected near 'end'/.test(m)) return at + `one end too many: count them against your functions, ifs and loops.`;
  if (/'then' expected near '!'/.test(m) || /unexpected symbol near '!'/.test(m)) return at + `Lua writes "not equal" as ~= (not !=), and "not" as the word not.`;
  if (/unexpected symbol near '\/'/.test(m) || /near '\/\/'/.test(m)) return at + `comments in Lua start with -- (not //). And whole-number division here is math.floor(a / b): // only exists in Lua 5.3 (norns), not in LuaJIT.`;
  if (/'then' expected/.test(m)) return at + `an if needs then:  if x > 3 then ... end`;
  if (/'do' expected/.test(m)) return at + `for and while need do:  for i = 1, 8 do ... end`;
  if (/'=' expected/.test(m)) return at + `Lua expected an = here. Two words where one name was meant? Or a stray word on its own?`;
  if (/unfinished string/.test(m)) return at + `a string's closing quote is missing.`;
  if (/malformed number/.test(m)) return at + `this number is written oddly. Joining a number to text? Put spaces round the dots: n .. " 1"`;
  if ((x = m.match(/'([)}\]])' expected/))) return at + `a ${x[1]} is missing: count the brackets.`;
  if (/unexpected symbol/.test(m)) return at + `Lua can't read this line: ${m}`;
  if (/stack overflow/.test(m)) return at + `a function kept calling itself and never stopped.`;
  if ((x = m.match(/bad argument #(\d+) to '([^']+)' \((.*)\)/))) return at + `the ${['', 'first', 'second', 'third', 'fourth'][+x[1]] || '#' + x[1]} thing you gave ${x[2]} isn't right: ${x[3]}.`;
  if (/table index is nil/.test(m)) return at + `you used nil as a key in a table (t[nil] = ...).`;
  return at + m;
}

/** run Lua through the Mac (api = ww.api) and give back what the checks read */
export async function runLua(api, code, { stdin, seconds = 5 } = {}) {
  const t0 = Date.now();
  const r = await api('lua.run', { code, stdin, seconds });
  const ms = Date.now() - t0;
  if (!r || r.ok === undefined) return { ok: false, error: 'the Mac didn\'t answer', code };
  if (r.errors && r.stdout === undefined) return { ok: false, error: r.errors, code };
  const p = parseOutput(r.stdout || '');
  const res = { ok: !!r.ok, code, stdout: r.stdout || '', stderr: r.stderr || '', ms, ...p };
  let out = (r.stdout || '').slice(0, 6000).replace(/\n+$/, '');
  if (r.timedOut) res.error = `it ran ${seconds} seconds without finishing: is there a while loop whose condition never turns false?`;
  else if (!r.ok) {
    const e = parseLuaError(r.stderr, 'main.lua');
    res.error = e.friendly; res.line = e.line; res.message = e.message;
    out += (out ? '\n' : '') + String(r.stderr || '').replace(/^(?:\S*\/)?luajit: /, '').split('\n')[0];
  }
  res.output = out;
  return res;
}

// ---- helpers the checks share
export const same = (a, b) => a.length === b.length && a.every((x, i) => x === b[i]);
export const steps = (r, kind, len) => r.events.filter(e => e.kind === kind || e.drum === kind).map(e => Math.round(e.at / len) + 1);
/** is a list of booleans maximally even (a Euclidean rhythm, any rotation)? */
export function evenly(pattern) {
  const n = pattern.length, on = [];
  pattern.forEach((x, i) => x && on.push(i));
  if (on.length < 2) return true;
  const gaps = on.map((p, i) => ((on[(i + 1) % on.length] - p) + n) % n || n);
  return Math.max(...gaps) - Math.min(...gaps) <= 1;
}
