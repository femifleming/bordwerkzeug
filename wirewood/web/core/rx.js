// Regular expressions that look behind, (?<=...) and (?<!...), on a Mac older than 13.3: its web view can't read them, and one
// such literal stops the whole page. rx(source, flags) is the plain RegExp where that works, and Old where it doesn't.
// shortcut: Old keeps the lookbehinds a pattern starts with and drops the ones in its middle (it matches a little too much there)
const group = (s, i) => {   // the index just past the group that opens at i
  let depth = 0, cls = false;
  for (; i < s.length; i++) {
    if (s[i] === '\\') i++;
    else if (cls) cls = s[i] !== ']';
    else if (s[i] === '[') cls = true;
    else if (s[i] === '(') depth++;
    else if (s[i] === ')' && !--depth) return i + 1;
  }
  throw new SyntaxError('a group that never closes: ' + s);
};

export class Old extends RegExp {
  constructor(src, flags = src.flags || '') {
    const full = src instanceof RegExp ? src.source : src, checks = [], own = flags.replace(/[gy]/g, '');
    let s = full, b = '', m;
    while ((m = s.match(/^(?:\\b)*(?=\(\?<[=!])/))) {
      const end = group(s, m[0].length), inner = s.slice(m[0].length + 4, end - 1);
      checks.push([s[m[0].length + 3] === '=', new RegExp(`(?:${inner})(?![\\s\\S])`, own)]);
      b += m[0]; s = s.slice(end);
    }
    s = b + s;
    while ((m = s.match(/\(\?<[=!]/))) s = s.slice(0, m.index) + s.slice(group(s, m.index));
    super(s, flags);
    this.full = full; this.checks = checks; this.find = new RegExp(s, this.sticky ? flags : own + 'g');
  }
  get source() { return this.full ?? super.source; }
  exec(text) {
    text = String(text);
    const keeps = this.global || this.sticky, f = this.find;
    f.lastIndex = keeps ? this.lastIndex : 0;
    for (let m; (m = f.exec(text));) {
      const end = f.lastIndex, before = text.slice(Math.max(0, m.index - 64), m.index);
      if (this.checks.every(([want, re]) => re.test(before) === want)) { if (keeps) this.lastIndex = end; return m; }
      if (this.sticky) break;
      f.lastIndex = m.index + (text.codePointAt(m.index) > 0xffff ? 2 : 1);
    }
    if (keeps) this.lastIndex = 0;
    return null;
  }
}

let behind = true;
try { new RegExp('(?<=a)b'); } catch { behind = false; }
export const rx = (src, flags = '') => (behind && !globalThis.RX_OLD ? new RegExp(src, flags) : new Old(src, flags));   // RX_OLD: the tests ask for the old one

// the same Macs (before 12.3) also lack these; everything that uses them runs after this module
Object.hasOwn ??= (o, k) => Object.prototype.hasOwnProperty.call(o, k);
for (const C of [Array, String, Object.getPrototypeOf(Uint8Array)]) {
  if (!C.prototype.at) Object.defineProperty(C.prototype, 'at', { configurable: true, writable: true, value(i) { i = Math.trunc(i) || 0; return this[i < 0 ? this.length + i : i]; } });
}
// shortcut: plain data, arrays, typed arrays, maps, sets and dates, with no loops back: what the lessons copy
globalThis.structuredClone ??= function copy(v) {
  if (typeof v !== 'object' || v === null) return v;
  if (Array.isArray(v)) return v.map(copy);
  if (ArrayBuffer.isView(v) || v instanceof ArrayBuffer) return v.slice();
  if (v instanceof Date) return new Date(v);
  if (v instanceof Map) return new Map([...v].map(copy));
  if (v instanceof Set) return new Set([...v].map(copy));
  return Object.fromEntries(Object.entries(v).map(([k, x]) => [k, copy(x)]));
};
