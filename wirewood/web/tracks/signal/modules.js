// signal: a small loader for JavaScript modules, so a lesson can have several files in one editor.
// A line `// file: scales.js` starts a file; the program begins in main.js, or in the last file if
// there is no main.js. Pure: no page, no network, node tests it (tests/signal-deep.test.mjs).
//
//   splitFiles(code)     null when there is no `// file:` line, else [{ name, line, code }]
//   parseModule(code)    { code, imports, exports, star }: the import and export words taken out,
//                        every line still where it was
//   plan(files)          the files in the order they have to run, each with its parsed self
//
// Two things differ from the real thing, and lessons must not claim otherwise: an imported name is a
// copy taken when the file starts (a real one follows later changes), and files that import each other in a
// circle are refused here (a real page allows it, and it often goes wrong there).

const kind = message => { const e = new SyntaxError(message); e.lab = true; e.kind = true; return e; };
const ID = '[A-Za-z_$][\\w$]*';

export function splitFiles(code) {
  const out = [];
  let cur = null;
  code.split('\n').forEach((text, i) => {
    const m = /^\/\/ file:\s*(\S+)\s*$/.exec(text);
    if (m) { cur = { name: m[1].replace(/^\.\//, ''), line: i + 1, lines: [] }; out.push(cur); } else if (cur) cur.lines.push(text);
  });
  if (!out.length) return null;
  const seen = new Set();
  for (const f of out) {
    if (seen.has(f.name)) throw kind('there are two files called ' + f.name + ': give one of them another name');
    seen.add(f.name); f.code = f.lines.join('\n'); delete f.lines;
  }
  return out;
}

/** the same text with the insides of strings and comments blanked, so words in them are not mistaken for code */
export function mask(code) {
  let out = '', i = 0;
  const n = code.length, blank = s => s.replace(/[^\n]/g, ' ');
  while (i < n) {
    const c = code[i], d = code[i + 1];
    let j = i + 1;
    if (c === '/' && d === '/') { j = code.indexOf('\n', i); if (j < 0) j = n; out += blank(code.slice(i, j)); }
    else if (c === '/' && d === '*') { j = code.indexOf('*/', i + 2); j = j < 0 ? n : j + 2; out += blank(code.slice(i, j)); }
    else if (c === '"' || c === "'" || c === '`') {
      while (j < n && code[j] !== c) { if (code[j] === '\\') j++; j++; }
      j = Math.min(n, j + 1); out += blank(code.slice(i, j));
    } else out += c;
    i = j;
  }
  return out;
}

const list = text => text.split(',').map(s => s.trim()).filter(Boolean).map(s => {
  const m = new RegExp('^(' + ID + ')(?:\\s+as\\s+(' + ID + '))?$').exec(s);
  if (!m) throw kind('I can\'t read "' + s + '" between the { } of an import or export: write names with commas, like { scale, pick as choose }');
  return [m[1], m[2] || m[1]];
});

export function parseModule(code) {
  const flat = mask(code), imports = [], exports = [], star = [];
  let out = '', from = 0, depth = 0, at = 0;
  const starts = /^[ \t]*(import|export)\b(?!\s*[(.])/gm;
  const cut = (a, b, put = '') => { out += code.slice(from, a) + put + code.slice(a, b).replace(/[^\n]/g, ''); from = b; };
  for (let m; (m = starts.exec(flat));) {
    for (; at < m.index; at++) { if (flat[at] === '{') depth++; else if (flat[at] === '}') depth--; }
    const a = m.index + m[0].length - m[1].length, rest = code.slice(a);
    if (depth !== 0) throw kind('"' + m[1] + '" only works at the top of a file, not inside { }');
    let x;
    if (m[1] === 'import') {
      if ((x = /^import\s*(['"])(.+?)\1[ \t]*;?/.exec(rest))) imports.push({ from: x[2], names: [] });
      else if ((x = new RegExp('^import\\s*(?:(' + ID + ')\\s*,?\\s*)?(?:\\{([^}]*)\\}|\\*\\s*as\\s+(' + ID + '))?\\s*from\\s*([\'"])(.+?)\\4[ \\t]*;?').exec(rest))) {
        const names = x[2] ? list(x[2]) : [];
        if (x[1]) names.push(['default', x[1]]);
        imports.push({ from: x[5], names, all: x[3] });
      } else throw kind('I can\'t read this import. It looks like: import { scale } from \'./scales.js\'');
      cut(a, a + x[0].length);
    } else if ((x = /^export\s*\{([^}]*)\}\s*from\s*(['"])(.+?)\2[ \t]*;?/.exec(rest))) {
      const id = '__re' + imports.length;
      imports.push({ from: x[3], names: [], all: id });
      for (const [theirs, ours] of list(x[1])) exports.push([ours, id + '.' + theirs]);
      cut(a, a + x[0].length);
    } else if ((x = /^export\s*\*\s*from\s*(['"])(.+?)\1[ \t]*;?/.exec(rest))) {
      const id = '__re' + imports.length;
      imports.push({ from: x[2], names: [], all: id }); star.push(id);
      cut(a, a + x[0].length);
    } else if ((x = /^export\s*\{([^}]*)\}[ \t]*;?/.exec(rest))) {
      for (const [ours, out] of list(x[1])) exports.push([out, ours]);
      cut(a, a + x[0].length);
    } else if ((x = new RegExp('^export\\s+default\\s+(?=(?:async\\s+)?(?:function\\b\\s*\\*?|class\\b)\\s*(' + ID + ')?)').exec(rest)) && x[1] && x[1] !== 'extends') {
      exports.push(['default', x[1]]); cut(a, a + x[0].length);
    } else if ((x = /^export\s+default\s+/.exec(rest))) { exports.push(['default', '__default']); cut(a, a + x[0].length, 'const __default = '); }
    else if ((x = new RegExp('^export\\s+(?=(?:const|let|var|class|(?:async\\s+)?function\\b\\s*\\*?)\\s*(' + ID + '))').exec(rest))) { exports.push([x[1], x[1]]); cut(a, a + x[0].length); }
    else throw kind('I can\'t read this export. Write it in front of a const, a function or a class, or list names: export { scale, pick }');
  }
  return { code: out + code.slice(from), imports, exports, star };
}

/** which file an import means; the errors a page would give, said more kindly */
function resolve(spec, names, who) {
  if (!/^\.{0,2}\//.test(spec)) throw kind(`${who} imports '${spec}', but the name of a file has to start with ./ : write './${spec}'`);
  const name = spec.replace(/^(\.{0,2}\/)+/, '');
  if (names.has(name)) return name;
  if (names.has(name + '.js')) throw kind(`${who} imports '${spec}': write the ending too, './${name}.js'`);
  throw kind(`${who} imports '${spec}', but there is no file with that name here (there is ${[...names].join(', ')})`);
}

export function plan(files) {
  const names = new Map(files.map(f => [f.name, f])), entry = names.has('main.js') ? 'main.js' : files[files.length - 1].name;
  const order = [], state = new Map();
  const visit = (name, path) => {
    if (state.get(name) === 2) return;
    if (state.get(name) === 1) throw kind('these files import each other in a circle, so none of them can go first: ' + [...path.slice(path.indexOf(name)), name].join(' → '));
    state.set(name, 1);
    const f = names.get(name), m = parseModule(f.code);
    for (const im of m.imports) { im.name = resolve(im.from, names, name); visit(im.name, [...path, name]); }
    state.set(name, 2);
    order.push({ ...f, ...m });
  };
  visit(entry, []);
  // every name asked for has to be there
  const has = new Map(order.map(f => [f.name, new Set(f.exports.map(e => e[0]))]));
  for (const f of order) for (const im of f.imports) {
    const star = order.find(o => o.name === im.name).star.length;
    for (const [theirs] of im.names) if (!star && !has.get(im.name).has(theirs)) {
      const there = [...has.get(im.name)].join(', ');
      throw kind(`${f.name} asks ${im.name} for ${theirs === 'default' ? 'a default export' : '"' + theirs + '"'}, but ${im.name} doesn't export that (${there ? 'it exports ' + there : 'it exports nothing: is the word export missing?'})`);
    }
  }
  return { entry, order };
}

/** the first bracket that never closes, as { mark, line }, or one that closes nothing; null when they all match */
export function unclosed(code) {
  const flat = mask(code), open = [], pair = { ')': '(', ']': '[', '}': '{' };
  let line = 1;
  for (const c of flat) {
    if (c === '\n') line++;
    else if ('([{'.includes(c)) open.push({ mark: c, line });
    else if (pair[c]) {
      if (!open.length) return { mark: c, line, extra: true };
      const last = open.pop();
      if (last.mark !== pair[c]) return { ...last, met: c, at: line };
    }
  }
  return open.length ? open.pop() : null;
}
/** a syntax error, with the bracket to blame when there is one */
export function blame(e, code) {
  if (!(e instanceof SyntaxError) || e.kind) return e;
  const u = unclosed(code);
  if (!u) return e;
  const x = kind(u.extra ? `there is a ${u.mark} on line ${u.line} that closes nothing: one too many, or its partner is missing`
    : u.met ? `the ${u.mark} on line ${u.line} is still open when a ${u.met} arrives on line ${u.at}: brackets close in the opposite order they opened`
      : `the code stops in the middle: the ${u.mark} on line ${u.line} never gets its partner`);
  x.at = u.at || u.line;
  return x;
}
