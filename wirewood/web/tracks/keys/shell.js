// What the shell does to a line before any program sees it. No page in here (node tests it).
//
// You type one line; the shell (zsh on a Mac) cuts it into words, takes the quotes off, and starts
// each program with a list of arguments (argv). A program never sees your quotes or your spaces:
// it sees the list. Most terminal typos are a list that isn't the one you meant.
//
// This reads the part of the POSIX shell grammar a command line is usually made of:
//   words split on spaces and tabs          'single quotes': everything inside is kept as typed
//   "double quotes": \ only escapes $ ` " \  a \ outside quotes keeps the next character
//   | pipes, && || ; & between commands      > >> < and 2> 2>&1 (a number glued in front names the stream)
//   # at the start of a word begins a comment
// It does not expand anything. It marks the words the shell WOULD change first:
//   'glob' (* ? [..] outside quotes), 'var' ($NAME, also inside double quotes), 'home' (a leading ~), 'cmd' ($(...) or `...`).

const OPS = ['||', '&&', '>>', '>&', '<&', '|', '&', ';', '>', '<'];
const JOINS = new Set(['|', '||', '&&', ';', '&']);

/** one line -> { ok, error, stages: [{ argv, words: [{ text, expands }], redirects: [{ fd, op, target }] }], joins: [...] } */
export function parseLine(src) {
  const s = String(src);
  const tokens = [];                                   // { op } or { text, expands, digits }
  let i = 0;
  const fail = error => ({ ok: false, error, stages: [], joins: [] });
  while (i < s.length) {
    const ch = s[i];
    if (ch === ' ' || ch === '\t') { i++; continue; }
    if (ch === '#') break;                              // a comment: the rest of the line
    const op = OPS.find(o => s.startsWith(o, i));
    if (op) { tokens.push({ op }); i += op.length; continue; }
    // a word
    let text = '', expands = null, bare = true, start = i;
    const mark = kind => { if (!expands) expands = kind; };
    while (i < s.length) {
      const c = s[i];
      if (c === ' ' || c === '\t') break;
      if (OPS.some(o => s.startsWith(o, i))) break;
      if (c === '\\') {
        if (i + 1 >= s.length) return fail('a \\ at the very end: the shell waits for the next line');
        text += s[i + 1]; i += 2; bare = false; continue;
      }
      if (c === "'") {
        const e = s.indexOf("'", i + 1);
        if (e < 0) return fail("a ' is opened and never closed: the shell would wait for more (quote>)");
        text += s.slice(i + 1, e); i = e + 1; bare = false; continue;
      }
      if (c === '"') {
        let k = i + 1, closed = false;
        while (k < s.length) {
          const d = s[k];
          if (d === '"') { closed = true; break; }
          if (d === '\\' && k + 1 < s.length && '$`"\\'.includes(s[k + 1])) { text += s[k + 1]; k += 2; continue; }
          if (d === '$' && /[A-Za-z_{(0-9?!#@*]/.test(s[k + 1] || '')) mark(s[k + 1] === '(' ? 'cmd' : 'var');
          if (d === '`') mark('cmd');
          text += d; k++;
        }
        if (!closed) return fail('a " is opened and never closed: the shell would wait for more (dquote>)');
        i = k + 1; bare = false; continue;
      }
      if (c === '$' && s[i + 1] === '(') {             // $( ... ): another command's output, pasted in
        let depth = 0, k = i + 1;
        for (; k < s.length; k++) { if (s[k] === '(') depth++; else if (s[k] === ')' && --depth === 0) break; }
        if (k >= s.length) return fail('a $( is opened and never closed');
        text += s.slice(i, k + 1); i = k + 1; mark('cmd'); continue;
      }
      if (c === '`') {
        const e = s.indexOf('`', i + 1);
        if (e < 0) return fail('a ` is opened and never closed');
        text += s.slice(i, e + 1); i = e + 1; mark('cmd'); continue;
      }
      if (c === '$' && /[A-Za-z_{0-9?!#@*]/.test(s[i + 1] || '')) mark('var');
      if (c === '*' || c === '?') mark('glob');
      if (c === '[' && /^\[[^\s\]]+\]/.test(s.slice(i))) mark('glob');
      if (c === '~' && i === start && /^(\/|\s|$)/.test(s.slice(i + 1))) mark('home');
      text += c; i++;
    }
    tokens.push({ text, expands, digits: bare && /^\d+$/.test(text) && (s[i] === '>' || s[i] === '<') });
  }

  const stages = [], joins = [];
  let cur = null;
  const open = () => cur || (cur = { argv: [], words: [], redirects: [] });
  for (let k = 0; k < tokens.length; k++) {
    const t = tokens[k];
    if (t.op && JOINS.has(t.op)) {
      if (!cur || (!cur.argv.length && !cur.redirects.length)) return fail(`a ${t.op} with no command before it`);
      stages.push(cur); joins.push(t.op); cur = null; continue;
    }
    if (t.op) {                                         // a redirect: > >> < >& <&
      const fd = t.op[0] === '<' ? 0 : 1, target = tokens[k + 1];
      if (!target || target.op) return fail(`${t.op} wants a file name after it`);
      open().redirects.push({ fd, op: t.op, target: target.text }); k++; continue;
    }
    if (t.digits) {                                     // 2> : the number names the stream
      const op = tokens[k + 1], target = tokens[k + 2];
      if (!target || target.op) return fail(`${t.text}${op.op} wants a file name after it`);
      open().redirects.push({ fd: +t.text, op: op.op, target: target.text }); k += 2; continue;
    }
    open().argv.push(t.text); cur.words.push({ text: t.text, expands: t.expands });
  }
  if (cur) stages.push(cur);
  else if (joins.length && ['|', '||', '&&'].includes(joins[joins.length - 1])) return fail(`a ${joins[joins.length - 1]} with no command after it`);
  return { ok: true, stages, joins };
}

/** several lines, one command line each (blank lines and # lines are skipped): [{ line, src, ok, error, stages, joins }] */
export function parseScript(text) {
  const out = [];
  String(text).split('\n').forEach((src, k) => {
    if (!src.trim() || /^\s*#/.test(src)) return;
    out.push(Object.assign({ line: k + 1, src }, parseLine(src)));
  });
  return out;
}

/** the arguments of the first command on line `n` (1-based among the command lines), or null */
export function argvOf(cmds, n = 1, stage = 0) {
  const c = (cmds || [])[n - 1];
  return c && c.ok && c.stages[stage] ? c.stages[stage].argv : null;
}
