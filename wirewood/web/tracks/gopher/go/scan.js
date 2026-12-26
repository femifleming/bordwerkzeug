// The scanner: Go source text in, tokens out.
//
// Go's grammar ends statements with semicolons, yet nobody types them: the
// scanner adds one at the end of a line when the last token could end a
// statement. That rule is the reason an opening brace has to stay on the line
// it belongs to, and it lives here.
//
// A position is one number: file * 1e8 + line * 1e3 + column (column capped).

export const KEYWORDS = new Set(['break', 'case', 'chan', 'const', 'continue', 'default', 'defer', 'else',
  'fallthrough', 'for', 'func', 'go', 'goto', 'if', 'import', 'interface', 'map', 'package', 'range',
  'return', 'select', 'struct', 'switch', 'type', 'var']);

export const mkpos = (file, line, col) => file * 1e8 + line * 1e3 + Math.min(col, 999);
export const posFile = (p) => Math.floor(p / 1e8);
export const posLine = (p) => Math.floor((p % 1e8) / 1e3);
export const posCol = (p) => p % 1e3;

const enc = new TextEncoder();
const dec = new TextDecoder('utf-8');

/** A JS string to a "byte string": one character for each UTF-8 byte. */
export function toBytes(s) {
  let plain = true;
  for (let i = 0; i < s.length; i++) if (s.charCodeAt(i) > 127) { plain = false; break; }
  if (plain) return s;
  const b = enc.encode(s);
  let out = '';
  for (let i = 0; i < b.length; i++) out += String.fromCharCode(b[i]);
  return out;
}

/** And back again, for showing. Bytes that are not UTF-8 come out as U+FFFD. */
export function fromBytes(s) {
  let plain = true;
  for (let i = 0; i < s.length; i++) if (s.charCodeAt(i) > 127) { plain = false; break; }
  if (plain) return s;
  const b = new Uint8Array(s.length);
  for (let i = 0; i < s.length; i++) b[i] = s.charCodeAt(i);
  return dec.decode(b);
}

/** One rune (a code point) as a byte string. */
export function runeBytes(r) {
  r = Number(r);
  if (!(r >= 0 && r <= 0x10ffff) || (r >= 0xd800 && r <= 0xdfff)) r = 0xfffd;
  if (r < 0x80) return String.fromCharCode(r);
  if (r < 0x800) return String.fromCharCode(0xc0 | (r >> 6), 0x80 | (r & 63));
  if (r < 0x10000) return String.fromCharCode(0xe0 | (r >> 12), 0x80 | ((r >> 6) & 63), 0x80 | (r & 63));
  return String.fromCharCode(0xf0 | (r >> 18), 0x80 | ((r >> 12) & 63), 0x80 | ((r >> 6) & 63), 0x80 | (r & 63));
}

const OPS = ['<<=', '>>=', '&^=', '...', '&&', '||', '<-', '++', '--', '==', '!=', '<=', '>=', ':=', '+=', '-=',
  '*=', '/=', '%=', '&=', '|=', '^=', '<<', '>>', '&^', '+', '-', '*', '/', '%', '&', '|', '^', '<', '>', '=',
  '!', '(', ')', '[', ']', '{', '}', ',', ';', '.', ':', '~'];
const BY_FIRST = {};
for (const o of OPS) (BY_FIRST[o[0]] = BY_FIRST[o[0]] || []).push(o);

const isLetter = (c) => (c >= 'a' && c <= 'z') || (c >= 'A' && c <= 'Z') || c === '_' || (c > '\x7f' && /\p{L}/u.test(c));
const isDigit = (c) => c >= '0' && c <= '9';

/** Scan one file. Returns { toks, errs: [[pos, message]] }. */
export function scan(src, file = 0) {
  const toks = [];
  const errs = [];
  let i = 0;
  let line = 1;
  let start = 0; // where the line starts
  let ends = false; // could the last token end a statement?
  const at = (j) => mkpos(file, line, j - start + 1);
  const push = (k, v, j, extra) => {
    toks.push({ k, v, p: at(j), ...(extra || {}) });
    ends = k === 'name' || k === 'lit'
      || (k === 'kw' && (v === 'break' || v === 'continue' || v === 'fallthrough' || v === 'return'))
      || (k === 'op' && (v === '++' || v === '--' || v === ')' || v === ']' || v === '}'));
  };
  const semi = (why, j) => { toks.push({ k: 'semi', v: why, p: at(j) }); ends = false; };

  // one escape inside '…' or "…"; gives { r: rune } or { b: byte }
  const escape = (quote) => {
    const c = src[i];
    const simple = { a: 7, b: 8, f: 12, n: 10, r: 13, t: 9, v: 11, '\\': 92 };
    if (c === quote) { i++; return { r: quote.charCodeAt(0) }; }
    if (c in simple) { i++; return { r: simple[c] }; }
    let n = 0;
    let base = 16;
    if (c === 'x') { n = 2; i++; } else if (c === 'u') { n = 4; i++; } else if (c === 'U') { n = 8; i++; } else if (c >= '0' && c <= '7') { n = 3; base = 8; } else {
      errs.push([at(i), 'unknown escape']);
      i++;
      return { r: 0xfffd };
    }
    const digits = src.slice(i, i + n);
    if (!(base === 16 ? /^[0-9a-fA-F]+$/ : /^[0-7]+$/).test(digits) || digits.length < n) {
      errs.push([at(i), 'invalid character in escape sequence']);
      return { r: 0xfffd };
    }
    i += n;
    const v = parseInt(digits, base);
    if (c === 'u' || c === 'U') {
      if (v > 0x10ffff || (v >= 0xd800 && v < 0xe000)) errs.push([at(i), 'escape is invalid Unicode code point']);
      return { r: v };
    }
    if (v > 255) errs.push([at(i), `octal escape value ${v} > 255`]);
    return { b: v & 255 };
  };

  while (i < src.length) {
    const c = src[i];
    if (c === '\n') {
      if (ends) semi('newline', i);
      i++; line++; start = i;
      continue;
    }
    if (c === ' ' || c === '\t' || c === '\r') { i++; continue; }
    if (c === '/' && src[i + 1] === '/') {
      while (i < src.length && src[i] !== '\n') i++;
      continue;
    }
    if (c === '/' && src[i + 1] === '*') {
      const p = at(i);
      const j = i;
      const end = src.indexOf('*/', i + 2);
      if (end < 0) { errs.push([p, 'comment not terminated']); i = src.length; continue; }
      const text = src.slice(i, end + 2);
      const nl = text.split('\n').length - 1;
      if (nl && ends) semi('newline', j);
      i = end + 2;
      if (nl) { line += nl; start = j + text.lastIndexOf('\n') + 1; }
      continue;
    }
    if (isLetter(c)) {
      const j = i;
      while (i < src.length && (isLetter(src[i]) || isDigit(src[i]))) i++;
      const w = src.slice(j, i);
      push(KEYWORDS.has(w) ? 'kw' : 'name', w, j);
      continue;
    }
    if (isDigit(c) || (c === '.' && isDigit(src[i + 1] || ''))) {
      const j = i;
      const m = /^(0[xX][0-9a-fA-F_]+|0[bB][01_]+|0[oO][0-7_]+|(?:[0-9][0-9_]*)?(?:\.[0-9_]*)?(?:[eE][+-]?[0-9]+)?)(i?)/.exec(src.slice(i, i + 400));
      const text = m[1];
      i += m[0].length;
      const isFloat = !/^0[xXbBoO]/.test(text) && /[.eE]/.test(text);
      if (/^0[xXbBoO]$/.test(src.slice(j, j + 2)) && text.length <= 2) errs.push([at(j), 'number has no digits']);
      if (isDigit(src[i] || '')) { errs.push([at(i), `invalid digit '${src[i]}' in ${/^0[bB]/.test(text) ? 'binary' : 'octal'} literal`]); while (isDigit(src[i] || '')) i++; }
      const clean = text.replace(/_/g, '');
      let val;
      if (isFloat) val = Number(clean);
      else if (/^0[0-9]+$/.test(clean)) {
        if (/[89]/.test(clean)) { errs.push([at(j), `invalid digit '${/[89]/.exec(clean)[0]}' in octal literal`]); val = 0n; } else val = BigInt('0o' + clean.slice(1));
      } else { try { val = BigInt(clean.toLowerCase()); } catch { val = 0n; } }
      push('lit', src.slice(j, i), j, { kind: m[2] ? 'imag' : isFloat ? 'float' : 'int', val });
      continue;
    }
    if (c === '"') {
      const j = i;
      const p = at(j);
      i++;
      let out = '';
      let run = i;
      let bad = false;
      for (;;) {
        const d = src[i];
        if (d === undefined || d === '\n') { errs.push([p, d === undefined ? 'string not terminated' : 'newline in string']); bad = true; break; }
        if (d === '"') { out += toBytes(src.slice(run, i)); i++; break; }
        if (d === '\\') {
          out += toBytes(src.slice(run, i));
          i++;
          const e = escape('"');
          out += 'b' in e ? String.fromCharCode(e.b) : runeBytes(e.r);
          run = i;
          continue;
        }
        i++;
      }
      if (bad) out += toBytes(src.slice(run, i));
      push('lit', src.slice(j, i), j, { kind: 'string', val: out });
      continue;
    }
    if (c === '`') {
      const j = i;
      const p = at(j);
      const end = src.indexOf('`', i + 1);
      if (end < 0) { errs.push([p, 'string not terminated']); i = src.length; continue; }
      const text = src.slice(i + 1, end);
      const nl = text.split('\n').length - 1;
      push('lit', src.slice(j, end + 1), j, { kind: 'string', val: toBytes(text.replace(/\r/g, '')) });
      i = end + 1;
      if (nl) { line += nl; start = j + 1 + text.lastIndexOf('\n') + 1; }
      continue;
    }
    if (c === "'") {
      const j = i;
      const p = at(j);
      i++;
      let val = 0;
      let n = 0;
      let bad = false;
      for (;;) {
        const d = src[i];
        if (d === undefined || d === '\n') { errs.push([p, n || d === undefined ? 'rune literal not terminated' : 'newline in rune literal']); bad = true; break; }
        if (d === "'") {
          if (n === 0) { errs.push([p, 'empty rune literal or unescaped \' in rune literal']); bad = true; }
          i++;
          break;
        }
        if (d === '\\') { i++; const e = escape("'"); val = 'b' in e ? e.b : e.r; n++; continue; }
        val = src.codePointAt(i);
        i += val > 0xffff ? 2 : 1;
        n++;
      }
      if (n > 1 && !bad) errs.push([p, 'more than one character in rune literal']);
      push('lit', src.slice(j, i), j, { kind: 'rune', val: BigInt(val) });
      continue;
    }
    const op = (BY_FIRST[c] || []).find((o) => src.startsWith(o, i));
    if (op) {
      if (op === ';') semi('semicolon', i);
      else push('op', op, i);
      i += op.length;
      continue;
    }
    const cp = src.codePointAt(i);
    const hex = cp.toString(16).toUpperCase().padStart(4, '0');
    errs.push([at(i), /[“”‘’]/.test(c)
      ? `invalid character U+${hex} '${String.fromCodePoint(cp)}'`
      : `invalid character U+${hex}${cp > 32 ? ` '${String.fromCodePoint(cp)}'` : ''}`]);
    i += cp > 0xffff ? 2 : 1;
  }
  if (ends) semi('EOF', i);
  toks.push({ k: 'eof', v: 'EOF', p: at(i) });
  return { toks, errs };
}
