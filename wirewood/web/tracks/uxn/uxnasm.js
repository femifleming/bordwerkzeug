// uxnasm.js: an Uxntal assembler in JavaScript, made to give the same bytes as the real uxnasm
// (Devine Lu Linvega's, the 30 May 2024 version on this Mac). No DOM here, so node can test it.
//
//   assemble(text, { files }) -> { ok, rom: Uint8Array (from |0100 on), labels: Map, lineOf: Int32Array, unused: [names], error, line }
//   files: { 'lib.tal': text } are what ~lib.tal can include
//
// The runes it understands:
//   |0100 |label   absolute padding: "the next byte goes at this address"
//   $10            relative padding: "skip this many bytes"
//   @name &sub     a label (and a sub-label, called name/sub)
//   #12 #1234      a literal: push this byte (LIT 12) or this short (LIT2 1234)
//   ;name          push a label's whole address (LIT2)        =name  just the two bytes
//   .name          push a zero-page address (LIT, one byte)   -name  just the byte
//   ,name          push a distance from here (LIT, one byte)  _name  just the byte
//   !name ?name    jump there (JMI), jump there if the top byte isn't zero (JCI)
//   name           call it (JSI), when it isn't an opcode, hex, or a macro
//   "text          the bytes of the text, as they are
//   ( comment )    ignored, and they nest;  [ ] are ignored too (they're for readers)
//   { ... }        a lambda: an unnamed label at the closing brace (so ?{ skips, { jumps over)
//   %name { ... }  a macro: the words inside are pasted wherever you write name
//   ~file.tal      include: that file's words are read right here, as if they were typed in

export const OPS = ['LIT', 'INC', 'POP', 'NIP', 'SWP', 'ROT', 'DUP', 'OVR', 'EQU', 'NEQ', 'GTH', 'LTH', 'JMP', 'JCN', 'JSR', 'STH',
  'LDZ', 'STZ', 'LDR', 'STR', 'LDA', 'STA', 'DEI', 'DEO', 'ADD', 'SUB', 'MUL', 'DIV', 'AND', 'ORA', 'EOR', 'SFT'];

/** the byte for an opcode word like ADD2k, or -1 */
export function opcode(w) {
  if (w === 'BRK') return 0;
  const i = OPS.indexOf(w.slice(0, 3));
  if (i < 0) return -1;
  let b = i === 0 ? 0x80 : i;
  for (const c of w.slice(3)) {
    if (c === '2') b |= 0x20; else if (c === 'r') b |= 0x40; else if (c === 'k') b |= 0x80; else return -1;
  }
  return b;
}
/** the name of an opcode byte, like ADD2k (what a disassembler shows) */
export function opname(b) {
  if (b === 0) return 'BRK';
  if (b === 0x20) return 'JCI'; if (b === 0x40) return 'JMI'; if (b === 0x60) return 'JSI';
  const i = b & 0x1f;
  let n = OPS[i];
  if (i === 0) return 'LIT' + (b & 0x20 ? '2' : '') + (b & 0x40 ? 'r' : '');
  return n + (b & 0x20 ? '2' : '') + (b & 0x80 ? 'k' : '') + (b & 0x40 ? 'r' : '');
}

const isHex = w => /^[0-9a-f]+$/.test(w);
const RUNES = '|$@&#_,-.:=;?!"~%([])';

class AsmError extends Error { constructor(msg, line) { super(msg); this.line = line; } }

/** splits text into words, skipping comments and collecting macro definitions as they come */
function words(text, line0 = 1) {
  const out = [];
  let i = 0, line = line0;
  const n = text.length;
  while (i < n) {
    const c = text[i];
    if (c <= ' ') { if (c === '\n') line++; i++; continue; }
    let j = i;
    while (j < n && text[j] > ' ') j++;
    const w = text.slice(i, j), at = line;
    i = j;
    if (w[0] === '(') {                                   // a comment: walk to the matching )
      let depth = 1;
      while (i < n && depth > 0) {
        const d = text[i++];
        if (d === '\n') line++;
        else if (d === '(') depth++;
        else if (d === ')') depth--;
      }
      if (depth > 0) throw new AsmError('This comment never closes: every ( needs a ) after it (with spaces around them).', at);
      continue;
    }
    if (w[0] === '%') {                                   // a macro: %name { body }
      while (i < n && text[i] !== '{') { if (text[i] === '\n') line++; i++; }
      if (i >= n) throw new AsmError(`The macro ${w} needs a body in { } after its name.`, at);
      i++;
      let depth = 1, body = '';
      const bodyLine = line;
      while (i < n) {
        const d = text[i++];
        if (d === '\n') line++;
        if (d === '(') {                                  // comments inside a macro are skipped too
          let cd = 1;
          while (i < n && cd > 0) { const e = text[i++]; if (e === '\n') line++; else if (e === '(') cd++; else if (e === ')') cd--; }
          body += ' ';
          continue;
        }
        if (d === '{') depth++;
        else if (d === '}' && --depth === 0) break;
        body += d;
      }
      if (depth > 0) throw new AsmError(`The macro ${w} has a { with no } to close it.`, at);
      out.push({ macro: w.slice(1), body, line: at, bodyLine });
      continue;
    }
    out.push({ w, line: at });
  }
  return out;
}

export function assemble(text, { files = null } = {}) {
  const mem = new Uint8Array(0x10000);
  const lineOf = new Int32Array(0x10000);
  const labels = new Map(), macros = new Map(), refs = [];
  let ptr = 0, end = 0x100, scope = 'on-reset', lambdaCount = 0;
  const lambdaStack = [];
  let line = 1, depth = 0, pinned = 0, including = 0;

  const fail = msg => { throw new AsmError(msg, line); };
  const byte = b => {
    if (ptr < 0x100) fail(`This would write a byte into the zero page (below |0100). Only labels and padding live there: put |0100 before your program.`);
    if (ptr < end && ptr !== end && wrote[ptr]) fail(`This writes over bytes that are already there (padding went backwards with |).`);
    mem[ptr] = b & 0xff; lineOf[ptr] = line; wrote[ptr] = 1;
    ptr = (ptr + 1) & 0xffff;
    if (ptr > end) end = ptr;
  };
  const wrote = new Uint8Array(0x10000);
  const short = v => { byte(v >> 8); byte(v); };

  const lambdaName = id => 'λ' + (id >> 4).toString(16) + (id & 15).toString(16);
  const refName = name => {
    if (name[0] === '{') { lambdaStack.push(lambdaCount); return lambdaName(lambdaCount++); }
    if (name[0] === '&' || name[0] === '/') return scope + '/' + name.slice(1);
    return name;
  };
  const ref = (name, rune, addr) => {
    if (!name) fail(`The rune ${rune === ' ' ? '' : rune} needs a label name right after it, with no space.`);
    refs.push({ name: refName(name), rune, addr, line });
  };
  const makeLabel = (name, isScope) => {
    const shown = isScope ? '@' + name : '&' + name;
    if (!name) fail(`${shown}: a label needs a name.`);
    const full = isScope ? name : scope + '/' + name;
    if (isScope && (isHex(name) || opcode(name) >= 0)) fail(`${shown} can't be a label name: it reads as ${isHex(name) ? 'a hex number' : 'an opcode'}. Try another word.`);
    if (RUNES.includes(name[0]) && isScope) fail(`${shown}: a label name can't start with a rune character.`);
    if (labels.has(full)) fail(`There are two labels called ${full}. Each name can only be used once.`);
    labels.set(full, { addr: ptr, line, used: false });
    if (isScope) scope = name;
  };

  function parse(tok) {
    const w = tok.w;
    line = pinned || tok.line;
    if (w.length > 63) fail('This word is too long (63 characters at most).');
    const rest = w.slice(1);
    switch (w[0]) {
      case '@': return makeLabel(rest, true);
      case '&': return makeLabel(rest, false);
      case '#': {
        if (!isHex(rest)) fail(`${w}: after # comes hex, written with 0-9 and lowercase a-f (like #0a or #ff).`);
        if (rest.length === 2) { byte(0x80); byte(parseInt(rest, 16)); return; }
        if (rest.length === 4) { byte(0xa0); short(parseInt(rest, 16)); return; }
        return fail(`${w}: write a byte as two hex digits (#0${rest.slice(-1)}) or a short as four (#00${rest.padStart(2, '0').slice(-2)}).`);
      }
      case '_': ref(rest, '_', ptr); return byte(0xff);
      case ',': ref(rest, ',', ptr + 1); byte(0x80); return byte(0xff);
      case '-': ref(rest, '-', ptr); return byte(0xff);
      case '.': ref(rest, '.', ptr + 1); byte(0x80); return byte(0xff);
      case ':': case '=': ref(rest, '=', ptr); return short(0xffff);
      case ';': ref(rest, ';', ptr + 1); byte(0xa0); return short(0xffff);
      case '?': ref(rest, '?', ptr + 1); byte(0x20); return short(0xffff);
      case '!': ref(rest, '!', ptr + 1); byte(0x40); return short(0xffff);
      case '"': for (const ch of new TextEncoder().encode(rest)) byte(ch); return;
      case '~': {
        if (!files) return fail(`${w}: including other files (~) isn't possible here: put everything in this one file.`);
        if (files[rest] === undefined) return fail(`${w}: there is no file called ${rest} to include. The files here: ${Object.keys(files).join(', ') || 'none'}.`);
        if (++including > 8) fail(`${w}: this file includes itself, round and round.`);
        const was = pinned; pinned = pinned || tok.line;                 // a mistake inside the file is shown on the ~ line
        feed(words(files[rest]));
        pinned = was; including--;
        return;
      }
      case '$': case '|': {
        let n;
        if (isHex(rest)) n = parseInt(rest, 16);
        else if (labels.has(refName(rest))) n = labels.get(refName(rest)).addr;
        else return fail(`${w}: padding needs a hex number (like |0100 or $2).`);
        ptr = w[0] === '$' ? (ptr + n) & 0xffff : n & 0xffff;
        return;
      }
      case '[': case ']': if (w.length === 1) return;
    }
    if (isHex(w) && w.length !== 2 && w.length !== 4 && opcode(w.toUpperCase()) >= 0) fail(`"${w}": opcodes are written in CAPITALS (${w.toUpperCase()}).`);
    if (isHex(w)) {
      if (w.length === 2) return byte(parseInt(w, 16));
      if (w.length === 4) return short(parseInt(w, 16));
      return fail(`${w}: raw hex is two digits (a byte) or four (a short).`);
    }
    const op = opcode(w);
    if (op >= 0) return byte(op);
    if (w === '}') {
      if (!lambdaStack.length) fail('This } has no { before it.');
      labels.set(lambdaName(lambdaStack.pop()), { addr: ptr, line, used: true });
      return;
    }
    if (macros.has(w)) {
      if (++depth > 64) fail(`The macro ${w} calls itself forever.`);
      const m = macros.get(w);
      for (const t of words(m.body, m.bodyLine)) { if (t.macro) fail('A macro can\'t define another macro.'); parse(t); }
      depth--;
      line = pinned || tok.line;
      return;
    }
    ref(w, ' ', ptr + 1); byte(0x60); short(0xffff);
  }
  function feed(toks) {
    for (const tok of toks) {
      if (tok.macro !== undefined) {
        line = pinned || tok.line;
        const name = tok.macro;
        if (!name || isHex(name) || opcode(name) >= 0) fail(`%${name} can't be a macro name.`);
        if (macros.has(name)) fail(`There are two macros called ${name}.`);
        macros.set(name, tok);
        continue;
      }
      parse(tok);
    }
  }

  try {
    feed(words(text));
    if (lambdaStack.length) { line = refs.length ? refs[refs.length - 1].line : line; fail('A { never closes: every { needs a } after it.'); }
    for (const r of refs) {
      line = r.line;
      const l = labels.get(r.name);
      if (!l) {
        const tail = r.name.includes('/') ? r.name.slice(r.name.lastIndexOf('/')) : '/' + r.name;
        const near = [...labels.keys()].find(k => !k.startsWith('λ') && (k.toLowerCase() === r.name.toLowerCase() || k.endsWith(tail)));
        const op = opcode(r.name.toUpperCase()) >= 0 && r.rune === ' ';
        fail(op ? `I don't know "${r.name}": opcodes are written in CAPITALS (${r.name.toUpperCase()}).`
          : `I don't know the label "${r.name}".` + (near ? ` Did you mean ${near}?` : ' Is it spelled the same where you made it with @ or &?'));
      }
      l.used = true;
      const a = l.addr;
      switch (r.rune) {
        case '_': case ',': {
          const rel = a - r.addr - 2;
          if (rel < -128 || rel > 127) fail(`${r.name} is too far away for , or _ (128 bytes at most): use ; and JMP2 or ! instead.`);
          mem[r.addr] = rel & 0xff; break;
        }
        case '-': case '.': mem[r.addr] = a & 0xff; break;
        case '=': case ';': mem[r.addr] = a >> 8; mem[r.addr + 1] = a & 0xff; break;
        default: { const rel = (a - r.addr - 2) & 0xffff; mem[r.addr] = rel >> 8; mem[r.addr + 1] = rel & 0xff; }
      }
    }
  } catch (e) {
    if (!(e instanceof AsmError)) throw e;
    return { ok: false, error: e.message, line: e.line, labels };
  }
  let last = end - 1;
  while (last >= 0x100 && mem[last] === 0) last--;
  const rom = mem.slice(0x100, last + 1);
  const named = new Map([...labels].filter(([k]) => !k.startsWith('λ')).map(([k, v]) => [k, v.addr]));
  // what uxnasm lists as "-- Unused label": never referred to, and not starting with a capital (devices and enums do, so they stay quiet)
  const unused = [...labels].filter(([k, v]) => !k.startsWith('λ') && !v.used && !(k[0] >= 'A' && k[0] <= 'Z')).map(([k]) => k);
  return { ok: true, rom, labels: named, lineOf, size: rom.length, unused };
}
