// hydra: a small part of GLSL (the language of graphics cards), turned into JavaScript, so that a picture can be worked out and
// measured without a graphics card: in node, in the checks, and on a computer without WebGL.
// Pure: no page. Written for this app; it knows float int bool vec2 vec3 vec4 mat2 sampler2D, functions, if, for,
// swizzles (st.yx, c.rgb = ...) and the usual built-in functions. Like the real thing it refuses to mix whole numbers and
// floats: `x * 2` is an error when x is a float, `x * 2.` is right.
//
//   program(src)            -> { fns, run(w, h, uniforms) -> Float32Array rgba }   (needs void main() and gl_FragColor)
//   functions(src, known)   -> Map name -> { type, params }; throws { message, line } when something is wrong
//
// A texture is { w, h, data } with data in 0..1, four numbers a pixel, first row at y = 0; it is read at the nearest pixel.

const TYPES = ['void', 'float', 'int', 'bool', 'vec2', 'vec3', 'vec4', 'mat2', 'sampler2D'];
const NOTYET = ['mat3', 'mat4', 'ivec2', 'ivec3', 'ivec4', 'bvec2', 'bvec3', 'bvec4', 'struct', 'while', 'do', 'switch', 'discard', 'samplerCube'];
const size = t => (t === 'vec2' ? 2 : t === 'vec3' ? 3 : t === 'vec4' ? 4 : t === 'float' ? 1 : 0);
const vec = n => (n === 1 ? 'float' : 'vec' + n);

export class GlslError extends Error {
  constructor(message, line) { super(message); this.line = line; this.glsl = true; }
}

// ------------------------------------------------------------------ words
function lex(src) {
  const out = [];
  const re = /\s+|\/\/[^\n]*|\/\*[\s\S]*?\*\/|((?:\d+\.\d*|\.\d+)(?:[eE][-+]?\d+)?|\d+[eE][-+]?\d+)|(\d+)|([A-Za-z_]\w*)|(\+\+|--|&&|\|\||[-+*/<>=!]=|[-+*/<>=!?:;,.(){}[\]%])/y;
  let line = 1;
  while (re.lastIndex < src.length) {
    const at = re.lastIndex, m = re.exec(src);
    if (!m) throw new GlslError(`I don't know the sign ${src[at]} here`, line);
    if (m[1]) out.push({ k: 'float', v: m[1], line }); else if (m[2]) out.push({ k: 'int', v: m[2], line });
    else if (m[3]) out.push({ k: 'id', v: m[3], line }); else if (m[4]) out.push({ k: 'op', v: m[4], line });
    line += m[0].split('\n').length - 1;
  }
  out.push({ k: 'end', v: 'the end', line });
  return out;
}

// ------------------------------------------------------------------ the built-in functions
// each: how it works on plain numbers; `n` arguments that may be vectors (all one size, or a float for the rest)
const M = Math;
const EACH = {
  radians: x => x * M.PI / 180, degrees: x => x * 180 / M.PI, sin: M.sin, cos: M.cos, tan: M.tan, asin: M.asin, acos: M.acos,
  exp: M.exp, log: M.log, exp2: x => 2 ** x, log2: M.log2, sqrt: M.sqrt, inversesqrt: x => 1 / M.sqrt(x), abs: M.abs, sign: M.sign,
  floor: M.floor, ceil: M.ceil, fract: x => x - M.floor(x), pow: (x, y) => x ** y,
  mod: (x, y) => x - y * M.floor(x / y), min: (x, y) => (y < x ? y : x), max: (x, y) => (x < y ? y : x),
  clamp: (x, a, b) => M.min(M.max(x, a), b), mix: (a, b, t) => a * (1 - t) + b * t,
  step: (e, x) => (x < e ? 0 : 1), smoothstep: (a, b, x) => { const t = M.min(M.max((x - a) / (b - a), 0), 1); return t * t * (3 - 2 * t); },
};
const ARITY = { pow: 2, mod: 2, min: 2, max: 2, step: 2, clamp: 3, mix: 3, smoothstep: 3 };
const LONE = { mod: [1], min: [1], max: [1], clamp: [1, 2], mix: [2], step: [0], smoothstep: [0, 1] };   // which may be a float beside vectors

const R = {      // what the made-up JavaScript calls
  atan: (y, x) => (x === undefined ? M.atan(y) : M.atan2(y, x)),
  dot: (a, b) => { let s = 0; for (let i = 0; i < a.length; i++) s += a[i] * b[i]; return s; },
  length: a => (typeof a === 'number' ? M.abs(a) : a.length === 2 ? M.sqrt(a[0] * a[0] + a[1] * a[1]) : M.sqrt(R.dot(a, a))),
  distance: (a, b) => (typeof a === 'number' ? M.abs(a - b) : R.length(a.map((x, i) => x - b[i]))),
  normalize: a => { const l = R.length(a); return a.map(x => x / l); },
  cross: (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]],
  mv: (m, v) => [m[0] * v[0] + m[2] * v[1], m[1] * v[0] + m[3] * v[1]],
  vm: (v, m) => [v[0] * m[0] + v[1] * m[1], v[0] * m[2] + v[1] * m[3]],
  mm: (a, b) => [a[0] * b[0] + a[2] * b[1], a[1] * b[0] + a[3] * b[1], a[0] * b[2] + a[2] * b[3], a[1] * b[2] + a[3] * b[3]],
  texture2D: (t, p) => {
    if (!t) return [0, 0, 0, 0];
    const x = M.min(t.w - 1, M.max(0, M.floor(p[0] * t.w))) || 0, y = M.min(t.h - 1, M.max(0, M.floor(p[1] * t.h))) || 0, i = (y * t.w + x) * 4, d = t.data;
    return [d[i], d[i + 1], d[i + 2], d[i + 3]];
  },
};
const OPS = { '+': 'add', '-': 'sub', '*': 'mul', '/': 'div' };
for (const [op, name] of Object.entries(OPS)) for (const n of [2, 3, 4]) {
  const list = f => '[' + [...Array(n).keys()].map(f).join(',') + ']';
  R[name + n + 'vv'] = new Function('a', 'b', 'return ' + list(i => `a[${i}]${op}b[${i}]`));
  R[name + n + 'vs'] = new Function('a', 'b', 'return ' + list(i => `a[${i}]${op}b`));
  R[name + n + 'sv'] = new Function('a', 'b', 'return ' + list(i => `a${op}b[${i}]`));
}
R.each = (f, n, ...a) => { const o = new Array(n); for (let i = 0; i < n; i++) o[i] = f(...a.map(x => (typeof x === 'number' ? x : x[i]))); return o; };
for (const [name, f] of Object.entries(EACH)) {
  R[name] = f;
  R[name + 'V'] = (ARITY[name] || 1) === 1 ? a => { const o = new Array(a.length); for (let i = 0; i < a.length; i++) o[i] = f(a[i]); return o; }
    : (a, b, c) => {
      const n = a.length || b.length || c.length, o = new Array(n);
      for (let i = 0; i < n; i++) o[i] = f(typeof a === 'number' ? a : a[i], typeof b === 'number' ? b : b[i], typeof c === 'number' || c === undefined ? c : c[i]);
      return o;
    };
}

// ------------------------------------------------------------------ reading and writing out
function translate(src, known = new Map()) {
  const T = lex(src);
  let i = 0;
  const fns = new Map(known), globals = new Map(), scopes = [globals], js = [];
  let fn = null;
  const bad = (msg, t = T[i]) => { throw new GlslError(msg, t.line); };
  const is = v => T[i].v === v && T[i].k !== 'end';
  const eat = v => (is(v) ? T[i++] : null);
  const need = (v, why = '') => eat(v) || bad(`I expected ${v} ${why}but found ${T[i].v}`);
  const find = name => { for (let s = scopes.length - 1; s >= 0; s--) if (scopes[s].has(name)) return scopes[s].get(name); return null; };
  const isType = () => T[i].k === 'id' && TYPES.includes(T[i].v);
  const declare = (name, type, t, extra = {}) => {
    if (scopes[scopes.length - 1].has(name)) bad(`${name} is already the name of something here`, t);
    scopes[scopes.length - 1].set(name, { type, ...extra });
  };

  function want(e, type, what, t) {
    if (e.type === type) return e.js;
    bad(`${what} should be a ${type}, and this is ${e.type === 'int' ? 'an int (a whole number)' : 'a ' + e.type}${type === 'float' && e.type === 'int' ? ': write 2. and not 2' : ''}`, t);
  }
  const copy = (e, node) => (e.name && size(e.type) > 1 || e.name && e.type === 'mat2' ? node + '.slice()' : node);

  function primary() {
    const t = T[i++];
    if (t.k === 'float') return { type: 'float', js: String(parseFloat(t.v)) };
    if (t.k === 'int') return { type: 'int', js: String(parseInt(t.v, 10)) };
    if (t.v === '(') { const e = expr(); need(')', 'to close the bracket '); return { type: e.type, js: `(${e.js})` }; }
    if (t.k !== 'id') { i--; bad(t.k === 'end' ? 'the code stops in the middle' : `I didn't expect ${t.v} here`); }
    if (t.v === 'true' || t.v === 'false') return { type: 'bool', js: t.v };
    if (NOTYET.includes(t.v)) bad(`${t.v} is real GLSL, but this small version doesn't know it`, t);
    if (is('(')) return call(t);
    const v = find(t.v);
    if (!v) bad(`nothing here is called ${t.v}`, t);
    return { type: v.type, js: '$' + t.v, name: t.v, fixed: v.fixed };
  }

  function call(t) {
    need('(');
    const args = [];
    if (!is(')')) do { const at = T[i]; args.push({ ...expr(), at }); } while (eat(','));
    need(')', 'after the arguments ');
    const f = t.v, a = args, types = a.map(x => x.type), js = a.map(x => x.js);
    if (/^vec[234]$/.test(f)) {
      const n = size(f);
      if (a.length === 1 && ['float', 'int'].includes(types[0])) return { type: f, js: `(q=>[${Array(n).fill('q').join(',')}])(${js[0]})` };
      const parts = a.map(x => (['float', 'int', 'bool'].includes(x.type) ? 1 : size(x.type)) || bad(`a ${x.type} can't go in a ${f}`, x.at)), total = parts.reduce((p, q) => p + q, 0);
      if (total < n) bad(`${f} needs ${n} numbers and got ${total}`, t);
      if (a.length === 1) return { type: f, js: `${js[0]}.slice(0,${n})` };
      if (total - parts[parts.length - 1] >= n) bad(`${f} takes ${n} numbers and got ${total}`, t);
      return { type: f, js: total > n ? `[${js.map((x, k) => (parts[k] > 1 ? '...' + x : x)).join(',')}].slice(0,${n})` : `[${js.map((x, k) => (parts[k] > 1 ? '...' + x : x)).join(',')}]` };
    }
    if (f === 'mat2') {
      if (a.length === 4) { a.forEach(x => want(x, 'float', 'every number of a mat2', x.at)); return { type: 'mat2', js: `[${js.join(',')}]` }; }
      if (a.length === 2 && types.every(x => x === 'vec2')) return { type: 'mat2', js: `[...${js[0]},...${js[1]}]` };
      bad('mat2 takes four floats or two vec2', t);
    }
    if (f === 'float' || f === 'int') {
      if (a.length !== 1 || !['float', 'int', 'bool'].includes(types[0])) bad(`${f}( ) takes one number`, t);
      return { type: f, js: f === 'int' ? `Math.trunc(${js[0]})` : `(+${js[0]})` };
    }
    if (fns.has(f)) {
      const d = fns.get(f);
      if (a.length !== d.params.length) bad(`${f} takes ${d.params.length} argument${d.params.length === 1 ? '' : 's'} and got ${a.length}`, t);
      a.forEach((x, k) => want(x, d.params[k].type, `${f}'s ${d.params[k].name}`, x.at));
      return { type: d.type, js: `$f_${f}(${js.join(',')})` };
    }
    const n = ARITY[f] || 1;
    if (EACH[f]) {
      if (a.length !== n) bad(`${f} takes ${n} argument${n === 1 ? '' : 's'} and got ${a.length}`, t);
      const big = Math.max(...types.map(size));
      a.forEach((x, k) => {
        if (size(x.type) === big || (size(x.type) === 1 && (LONE[f] || []).includes(k))) return;
        if (x.type === 'int') want(x, 'float', `${f}'s number`, x.at);
        bad(size(x.type) ? `${f} got sizes that don't fit: ${types.join(', ')}` : `${f} can't work on a ${x.type}`, x.at);
      });
      return { type: vec(big), js: big > 1 ? `R.${f}V(${js.join(',')})` : `R.${f}(${js.join(',')})` };
    }
    const same = k => a.length === k && types.every(x => size(x) && x === types[0]) || bad(`${f} takes ${k === 1 ? 'one vector' : 'two of the same size'}, and got ${types.join(', ') || 'nothing'}`, t);
    if (f === 'atan') { if (a.length < 1 || a.length > 2 || types.some(x => x !== 'float')) bad(`atan takes one or two floats, and got ${types.join(', ')}`, t); return { type: 'float', js: `R.atan(${js.join(',')})` }; }
    if (f === 'dot' || f === 'distance') { same(2); return { type: 'float', js: types[0] === 'float' && f === 'dot' ? `(${js[0]}*${js[1]})` : `R.${f}(${js.join(',')})` }; }
    if (f === 'length') { same(1); return { type: 'float', js: `R.length(${js[0]})` }; }
    if (f === 'normalize') { same(1); return { type: types[0], js: `R.normalize(${js[0]})` }; }
    if (f === 'cross') { if (types.join() !== 'vec3,vec3') bad('cross takes two vec3', t); return { type: 'vec3', js: `R.cross(${js.join(',')})` }; }
    if (f === 'texture2D') { if (types.join() !== 'sampler2D,vec2') bad('texture2D takes a texture and a vec2', t); return { type: 'vec4', js: `R.texture2D(${js.join(',')})` }; }
    return bad(`there is no function called ${f} here`, t);
  }

  function postfix() {
    let e = primary();
    for (;;) {
      if (is('.')) {
        const dot = T[i++], t = T[i++], n = size(e.type);
        if (t.k !== 'id' || n < 2) bad(`${e.type === 'int' ? 'a whole number' : 'a ' + e.type} has no parts to take with a dot`, dot);
        const set = ['xyzw', 'rgba', 'stpq'].find(s => [...t.v].every(c => s.includes(c)));
        if (!set || t.v.length > 4) bad(`.${t.v} is not a part of a ${e.type}: use letters from xyzw or from rgba`, t);
        const idx = [...t.v].map(c => set.indexOf(c));
        if (idx.some(k => k >= n)) bad(`a ${e.type} has only ${n} parts, so there is no .${t.v}`, t);
        e = { type: vec(idx.length), base: e.name && !e.idx ? e.js : null, root: e.name, idx, fixed: e.fixed,
          js: idx.length === 1 ? `${e.js}[${idx[0]}]` : e.name ? `[${idx.map(k => `${e.js}[${k}]`).join(',')}]` : `(q=>[${idx.map(k => `q[${k}]`).join(',')}])(${e.js})` };
      } else if (is('[')) bad('square brackets are real GLSL, but this small version only knows .x .y .z .w');
      else if (is('++') || is('--')) { const t = T[i++]; e = assign(e, t.v[0] + '=', { type: e.type, js: '1' }, t); } else return e;
    }
  }
  function unary() {
    const t = T[i];
    if (eat('-')) { const e = unary(), n = size(e.type); if (!n && e.type !== 'int') bad(`I can't put a minus in front of a ${e.type}`, t); return { type: e.type, js: n > 1 ? `R.mul${n}vs(${e.js},-1)` : `(-${e.js})` }; }
    if (eat('+')) return unary();
    if (eat('!')) return { type: 'bool', js: `(!${want(unary(), 'bool', 'what follows !', t)})` };
    return postfix();
  }
  function arith(op, a, b, t) {
    const x = size(a.type), y = size(b.type);
    if (a.type === 'int' && b.type === 'int') return { type: 'int', js: op === '/' ? `Math.trunc(${a.js}/${b.js})` : `(${a.js}${op}${b.js})` };
    if (a.type === 'int' || b.type === 'int') { const n = a.type === 'int' ? a : b; bad(`${a.type} ${op} ${b.type}: GLSL won't mix a whole number with a float. Write ${/^\d+$/.test(n.js) ? n.js + '. and not ' + n.js : 'float( ) around the whole number'}`, t); }
    if (op === '*' && (a.type === 'mat2' || b.type === 'mat2')) {
      if (a.type === 'mat2' && b.type === 'vec2') return { type: 'vec2', js: `R.mv(${a.js},${b.js})` };
      if (a.type === 'vec2' && b.type === 'mat2') return { type: 'vec2', js: `R.vm(${a.js},${b.js})` };
      if (a.type === b.type) return { type: 'mat2', js: `R.mm(${a.js},${b.js})` };
    }
    if (!x || !y || (x !== y && x > 1 && y > 1)) bad(`I can't work out ${a.type} ${op} ${b.type}`, t);
    if (x === 1 && y === 1) return { type: 'float', js: `(${a.js}${op}${b.js})` };
    const n = Math.max(x, y);
    return { type: vec(n), js: `R.${OPS[op]}${n}${x === 1 ? 's' : 'v'}${y === 1 ? 's' : 'v'}(${a.js},${b.js})` };
  }
  const level = (ops, next, make) => () => { let e = next(); while (T[i].k === 'op' && ops.includes(T[i].v)) { const t = T[i++]; e = make(t.v, e, next(), t); } return e; };
  const mul = level(['*', '/'], unary, arith), sum = level(['+', '-'], mul, arith);
  const rel = level(['<', '>', '<=', '>='], sum, (op, a, b, t) => {
    if (a.type !== b.type || !['float', 'int'].includes(a.type)) bad(`I can't compare ${a.type} ${op} ${b.type}${[a.type, b.type].includes('int') ? ': write 2. and not 2' : ''}`, t);
    return { type: 'bool', js: `(${a.js}${op}${b.js})` };
  });
  const eq = level(['==', '!='], rel, (op, a, b, t) => {
    if (a.type !== b.type || size(a.type) > 1) bad(`I can't compare ${a.type} ${op} ${b.type}`, t);
    return { type: 'bool', js: `(${a.js}${op}=${b.js})` };
  });
  const logic = (op, a, b, t) => ({ type: 'bool', js: `(${want(a, 'bool', 'the left side of ' + op, t)}${op}${want(b, 'bool', 'the right side of ' + op, t)})` });
  const and = level(['&&'], eq, logic), or = level(['||'], and, logic);
  function assign(l, op, r, t) {
    if (!l.name && !l.root) bad('only a name (or a part of one, like st.x) can be given a value', t);
    if (l.fixed) bad(`${l.name || l.root} is ${l.fixed}, so it can't be changed`, t);
    if (l.idx && (!l.base || new Set(l.idx).size < l.idx.length)) bad('I can\'t give a value to these parts', t);
    const v = op === '=' ? r : arith(op[0], { type: l.type, js: l.js }, r, t);
    want(v, l.type, l.name || l.root, t);
    if (!l.idx) return { type: l.type, js: `(${l.js}=${op === '=' ? copy(r, v.js) : v.js})` };
    if (fn) fn.poked.add(l.root);
    return { type: l.type, js: l.idx.length === 1 ? `(${l.base}[${l.idx[0]}]=${v.js})` : `(q=>(${l.idx.map((k, j) => `${l.base}[${k}]=q[${j}]`).join(',')},q))(${v.js})` };
  }
  function expr() {
    const e = or(), t = T[i];
    if (eat('?')) {
      const a = expr(); need(':', 'in a ? b : c '); const b = expr();
      if (a.type !== b.type) bad(`the two sides of ? : must be the same kind; these are ${a.type} and ${b.type}`, t);
      return { type: a.type, js: `(${want(e, 'bool', 'the question before ?', t)}?${copy(a, a.js)}:${copy(b, b.js)})` };
    }
    if (T[i].k === 'op' && ['=', '+=', '-=', '*=', '/='].includes(T[i].v)) { i++; return assign(e, t.v, expr(), t); }
    if (is('%')) bad('GLSL here has no %: use mod(x, 2.)');
    return e;
  }

  function vars(fixed) {
    const type = T[i++].v, out = [];
    if (type === 'void') bad('void is only for functions', T[i - 1]);
    do {
      const t = T[i++];
      if (t.k !== 'id' || TYPES.includes(t.v)) bad(`I expected a name after ${type}`, t);
      let v = size(type) > 1 ? `[${Array(size(type)).fill(0).join(',')}]` : type === 'mat2' ? '[0,0,0,0]' : type === 'bool' ? 'false' : '0';
      if (eat('=')) { const e = expr(); want(e, type, t.v, t); v = copy(e, e.js); }
      declare(t.v, type, t, { fixed });
      out.push(`$${t.v}=${v}`);
    } while (eat(','));
    need(';', 'at the end of the line ');
    return `let ${out.join(',')};`;
  }
  function block() {
    if (!eat('{')) return statement();
    scopes.push(new Map());
    let s = '';
    while (!is('}')) { if (T[i].k === 'end') bad('a { is never closed with }'); s += statement(); }
    i++; scopes.pop();
    return `{${s}}`;
  }
  function statement() {
    const t = T[i];
    if (is('{')) return block();
    if (eat(';')) return '';
    if (is('const')) { i++; return vars('a constant'); }
    if (isType() && T[i + 1].k === 'id') return vars();
    if (NOTYET.includes(t.v)) bad(`${t.v} is real GLSL, but this small version doesn't know it`);
    if (eat('if')) { need('('); const c = want(expr(), 'bool', 'the question of an if', t); need(')'); const a = block(); return `if(${c})${a || ';'}${eat('else') ? ' else ' + (block() || ';') : ''}`; }
    if (eat('for')) {
      need('('); scopes.push(new Map());
      const a = isType() ? vars() : statement(), c = want(expr(), 'bool', 'the middle of a for', t); need(';'); const n = expr(); need(')'); const b = block(); scopes.pop();
      return `{${a}for(let $n=0;${c};${n.js}){if(++$n>4096)throw new Error('a for loop in the GLSL never ends');${b}}}`;
    }
    if (eat('break')) { need(';'); return 'break;'; }
    if (eat('continue')) { need(';'); return 'continue;'; }
    if (eat('return')) {
      fn.returned = true;
      if (eat(';')) { if (fn.type !== 'void') bad(`this function must give back a ${fn.type}`, t); return 'return;'; }
      const e = expr(); need(';', 'after return ');
      if (fn.type === 'void') bad('a void function gives nothing back', t);
      return `return ${want(e, fn.type, 'what the function gives back', t)};`;
    }
    const e = expr(); need(';', 'at the end of the line ');
    return e.js + ';';
  }

  while (T[i].k !== 'end') {
    if (eat('precision')) { i += 2; need(';'); continue; }
    if (is('uniform') || is('varying')) {
      const kind = T[i++].v, type = T[i++].v, t = T[i++]; need(';');
      declare(t.v, type, t, { fixed: `a ${kind}`, uniform: true }); js.push(`let $${t.v};`); continue;
    }
    if (is('const')) { i++; js.push(vars('a constant')); continue; }
    if (!isType()) bad(NOTYET.includes(T[i].v) ? `${T[i].v} is real GLSL, but this small version doesn't know it` : `I expected a function or a value here and found ${T[i].v}`);
    if (T[i + 2] && T[i + 2].v !== '(') { js.push(vars()); continue; }
    const type = T[i++].v, name = T[i++], params = [];
    need('(');
    if (!is(')')) do {
      if (!isType()) bad(`I expected a type such as float before ${T[i].v}`);
      const p = { type: T[i++].v }, t = T[i++]; p.name = t.v; p.t = t;
      if (p.type !== 'void') params.push(p);
    } while (eat(','));
    need(')');
    if (fns.has(name.v)) bad(`there are two functions called ${name.v}`, name);
    fn = { type, params, poked: new Set(), returned: false };
    fns.set(name.v, fn);
    scopes.push(new Map()); params.forEach(p => declare(p.name, p.type, p.t));
    if (!is('{')) bad(`${name.v} needs its lines between { and }`);
    const body = block();
    if (type !== 'void' && !fn.returned) bad(`${name.v} never says return, and it must give back a ${type}`, name);
    scopes.pop();
    js.push(`function $f_${name.v}(${params.map(p => '$' + p.name).join(',')}){${params.filter(p => fn.poked.has(p.name)).map(p => `$${p.name}=$${p.name}.slice();`).join('')}${body}}`);
    fn = null;
  }
  return { fns, js: js.join('\n'), uniforms: [...globals].filter(([, v]) => v.uniform).map(([k]) => k) };
}

export const functions = (src, known) => translate(src, known).fns;

export function program(src) {
  const { fns, js, uniforms } = translate('vec4 gl_FragCoord;vec4 gl_FragColor;' + src);
  const make = new Function('R', `${js}
return (w, h, U, out) => {
  ${uniforms.map(u => `$${u} = U.${u};`).join('\n  ')}
  let i = 0;
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    $gl_FragCoord = [x + 0.5, y + 0.5, 0, 1];
    $f_main();
    out[i++] = $gl_FragColor[0]; out[i++] = $gl_FragColor[1]; out[i++] = $gl_FragColor[2]; out[i++] = $gl_FragColor[3];
  }
  return out;
}`);
  const run = make(R);
  return { fns, uniforms, js, run: (w, h, U = {}, out = new Float32Array(w * h * 4)) => run(w, h, U, out) };
}
