// Go's types as objects. Two identical types are always the same object, so
// "is this the same type" is === everywhere, at run time too.

let nextId = 1;
const table = new Map();

function intern(key, make) {
  let t = table.get(key);
  if (!t) { t = make(); t.id = nextId++; table.set(key, t); }
  return t;
}

// ---- basic types

const basic = (name, f, bits = 0) => ({ k: 'basic', name, bits, id: nextId++, int: !!f.int, uns: !!f.uns, float: !!f.float,
  str: !!f.str, bool: !!f.bool, untyped: !!f.untyped, num: !!(f.int || f.float), rank: f.rank || 0 });

export const T = {
  invalid: basic('invalid type', {}),
  bool: basic('bool', { bool: 1 }),
  int: basic('int', { int: 1 }, 64),
  int8: basic('int8', { int: 1 }, 8),
  int16: basic('int16', { int: 1 }, 16),
  int32: basic('int32', { int: 1 }, 32),
  int64: basic('int64', { int: 1 }, 64),
  uint: basic('uint', { int: 1, uns: 1 }, 64),
  uint8: basic('uint8', { int: 1, uns: 1 }, 8),
  uint16: basic('uint16', { int: 1, uns: 1 }, 16),
  uint32: basic('uint32', { int: 1, uns: 1 }, 32),
  uint64: basic('uint64', { int: 1, uns: 1 }, 64),
  uintptr: basic('uintptr', { int: 1, uns: 1 }, 64),
  float32: basic('float32', { float: 1 }, 32),
  float64: basic('float64', { float: 1 }, 64),
  string: basic('string', { str: 1 }),
  uBool: basic('untyped bool', { bool: 1, untyped: 1 }),
  uInt: basic('untyped int', { int: 1, untyped: 1, rank: 1 }),
  uRune: basic('untyped rune', { int: 1, untyped: 1, rank: 2 }),
  uFloat: basic('untyped float', { float: 1, untyped: 1, rank: 3 }),
  uString: basic('untyped string', { str: 1, untyped: 1 }),
  uNil: basic('untyped nil', { untyped: 1 }),
};

export function defaultType(t) {
  switch (t) {
    case T.uBool: return T.bool;
    case T.uInt: return T.int;
    case T.uRune: return T.int32;
    case T.uFloat: return T.float64;
    case T.uString: return T.string;
    default: return t;
  }
}

// ---- composite types

export const ptr = (e) => intern('*' + e.id, () => ({ k: 'ptr', elem: e }));
export const slice = (e) => intern('[]' + e.id, () => ({ k: 'slice', elem: e }));
export const array = (e, n) => intern(`[${n}]${e.id}`, () => ({ k: 'array', elem: e, len: n }));
export const mapOf = (key, e) => intern(`m${key.id}:${e.id}`, () => ({ k: 'map', key, elem: e }));
export const chan = (e, dir = 'both') => intern(`c${dir}${e.id}`, () => ({ k: 'chan', elem: e, dir }));
export const tuple = (ts) => intern(`(${ts.map((t) => t.id).join(',')})`, () => ({ k: 'tuple', list: ts }));
export const func = (params, results, variadic = false) => intern(
  `f${params.map((t) => t.id).join(',')}${variadic ? '...' : ''}>${results.map((t) => t.id).join(',')}`,
  () => ({ k: 'func', params, results, variadic }),
);

const upper = (n) => /^\p{Lu}/u.test(n);
export const exported = upper;

/** fields: [{ name, type, embedded, tag, pkg }] */
export const struct = (fields) => intern(
  `s{${fields.map((f) => `${f.name}${upper(f.name) ? '' : '@' + (f.pkg ? f.pkg.path : '')}:${f.type.id}${f.embedded ? 'e' : ''}${f.tag ? JSON.stringify(f.tag) : ''}`).join(';')}}`,
  () => ({ k: 'struct', fields }),
);

/** methods: [{ name, sig, pkg }]; embeds: [type | { terms: [{ tilde, type }] }] */
export const iface = (methods, embeds = []) => {
  const ms = methods.slice().sort((a, b) => (a.name < b.name ? -1 : 1));
  const key = `i{${ms.map((m) => `${m.name}:${m.sig.id}`).join(';')}|${embeds.map((e) => (e.terms ? e.terms.map((t) => (t.tilde ? '~' : '') + t.type.id).join('/') : e.id)).join('&')}}`;
  return intern(key, () => ({ k: 'iface', methods: ms, embeds, set: null }));
};

export const any = iface([]);
any.isAny = true;

/** A new defined type. `under` is filled in later, or worked out by `resolve`. */
export function named(name, pkg, resolve = null) {
  return { k: 'named', id: nextId++, name, pkg, u: null, resolve, methods: new Map(), origin: null, targs: null, tparams: null };
}
export function tparam(name, constraint) {
  return { k: 'tparam', id: nextId++, name, constraint };
}

export function under(t) {
  let n = 0;
  while (t.k === 'named') {
    if (!t.u) { if (!t.resolve) return T.invalid; const r = t.resolve; t.resolve = null; r(t); if (!t.u) return T.invalid; }
    t = t.u;
    if (++n > 100) return T.invalid;
  }
  if (t.k === 'tparam') return under(t.constraint);
  return t;
}

// ---- interfaces and their type sets

/** { methods: Map(name -> { name, sig, pkg }), terms: null | [...], comparable } */
export function typeSet(it) {
  if (it.set) return it.set;
  const set = { methods: new Map(), terms: null, comparable: !!it.isComparable };
  it.set = set; // a cycle sees the unfinished one
  for (const m of it.methods) set.methods.set(m.name, m);
  const meet = (terms) => {
    if (!set.terms) { set.terms = terms; return; }
    const out = [];
    for (const a of set.terms) {
      for (const b of terms) {
        if (a.type === b.type) out.push({ tilde: a.tilde && b.tilde, type: a.type });
        else if (a.tilde && under(b.type) === under(a.type) && !b.tilde) out.push(b);
        else if (b.tilde && under(a.type) === under(b.type) && !a.tilde) out.push(a);
      }
    }
    set.terms = out;
  };
  for (const e of it.embeds) {
    if (e.terms) {
      const terms = [];
      let all = false;
      for (const t of e.terms) {
        const u = under(t.type);
        if (u.k === 'iface' && t.type.k !== 'tparam') { const s = typeSet(u); if (s.terms) terms.push(...s.terms); else all = true; } else terms.push(t);
      }
      if (!all) meet(terms);
    } else {
      const s = typeSet(under(e));
      for (const [n, m] of s.methods) set.methods.set(n, m);
      if (s.terms) meet(s.terms);
      if (s.comparable) set.comparable = true;
    }
  }
  return set;
}

export const isIface = (t) => t.k !== 'tparam' && under(t).k === 'iface';
/** An interface that may only be used as a constraint. */
export function onlyConstraint(t) {
  if (t.k === 'tparam') return false;
  const u = under(t);
  if (u.k !== 'iface') return false;
  const s = typeSet(u);
  return !!s.terms || s.comparable;
}

/** Does `pred` hold for t, or for each type t can stand for? */
export function all(t, pred) {
  if (t.k === 'tparam') {
    const s = typeSet(under(t.constraint));
    return !!s.terms && s.terms.length > 0 && s.terms.every((x) => all(x.type, pred));
  }
  return pred(under(t));
}
/** The one underlying type shared by everything t can be, or null. */
export function core(t) {
  if (t.k !== 'tparam') return under(t);
  const s = typeSet(under(t.constraint));
  if (!s.terms || !s.terms.length) return null;
  const u = under(s.terms[0].type);
  return s.terms.every((x) => under(x.type) === u) ? u : null;
}

export const isInt = (t) => all(t, (u) => u.k === 'basic' && u.int);
export const isUnsigned = (t) => all(t, (u) => u.k === 'basic' && u.uns);
export const isFloat = (t) => all(t, (u) => u.k === 'basic' && u.float);
export const isNum = (t) => all(t, (u) => u.k === 'basic' && u.num);
export const isStr = (t) => all(t, (u) => u.k === 'basic' && u.str);
export const isBool = (t) => all(t, (u) => u.k === 'basic' && u.bool);
export const isUntyped = (t) => t.k === 'basic' && t.untyped;
export const isOrdered = (t) => all(t, (u) => u.k === 'basic' && (u.num || u.str));
export const hasNil = (t) => all(t, (u) => ['ptr', 'slice', 'map', 'chan', 'func', 'iface'].includes(u.k) || u === T.uNil);

/** Can values of t be compared with ==? `strict` refuses interfaces. */
export function comparable(t, strict = false) {
  if (t.k === 'tparam') {
    const s = typeSet(under(t.constraint));
    return s.comparable || (!!s.terms && s.terms.every((x) => comparable(x.type, strict)));
  }
  const u = under(t);
  switch (u.k) {
    case 'basic': return u !== T.uNil;
    case 'ptr': case 'chan': return true;
    case 'iface': return !strict;
    case 'struct': return u.fields.every((f) => comparable(f.type, strict));
    case 'array': return comparable(u.elem, strict);
    default: return false;
  }
}

// ---- names for types

/** How a type is written. `cur` is the package whose names need no prefix. */
export function str(t, cur = null, runtime = false) {
  const s = (x) => str(x, cur, runtime);
  switch (t.k) {
    case 'basic':
      if (!runtime && str.alias) { if (t === T.uint8 && str.alias.byte) return 'byte'; if (t === T.int32 && str.alias.rune) return 'rune'; }
      return t.name;
    case 'ptr': return '*' + s(t.elem);
    case 'slice': return '[]' + s(t.elem);
    case 'array': return `[${t.len}]${s(t.elem)}`;
    case 'map': return `map[${s(t.key)}]${s(t.elem)}`;
    case 'chan': return `${t.dir === 'recv' ? '<-chan' : t.dir === 'send' ? 'chan<-' : 'chan'} ${t.dir !== 'send' && t.elem.k === 'chan' && t.elem.dir === 'recv' ? `(${s(t.elem)})` : s(t.elem)}`;
    case 'func': return 'func' + sigStr(t, cur, runtime);
    case 'tuple': return `(${t.list.map(s).join(', ')})`;
    case 'struct': {
      if (!t.fields.length) return runtime ? 'struct {}' : 'struct{}';
      const fs = t.fields.map((f) => (f.embedded ? '' : f.name + ' ') + s(f.type) + (f.tag ? ' ' + JSON.stringify(f.tag) : '')).join('; ');
      return runtime ? `struct { ${fs} }` : `struct{${fs}}`;
    }
    case 'iface': {
      if (t.isComparable) return 'comparable';
      if (!t.methods.length && !t.embeds.length) return runtime ? 'interface {}' : 'any';
      const parts = t.methods.map((m) => m.name + sigStr(m.sig, cur, runtime))
        .concat(t.embeds.map((e) => (e.terms ? termsStr(e.terms, cur) : s(e))));
      if (!t.methods.length && t.embeds.length === 1 && t.embeds[0].terms && !runtime) return parts[0];
      return runtime ? `interface { ${parts.join('; ')} }` : `interface{${parts.join('; ')}}`;
    }
    case 'named': {
      const args = t.targs ? `[${t.targs.map((a) => str(a, runtime ? null : cur, runtime)).join(',')}]` : '';
      return (t.pkg && t.pkg !== cur ? t.pkg.name + '.' : '') + t.name + args;
    }
    case 'tparam': return t.name;
    default: return '?';
  }
}
export const termsStr = (terms, cur) => terms.map((x) => (x.tilde ? '~' : '') + str(x.type, cur)).join(' | ');
export function sigStr(t, cur = null, runtime = false) {
  const n = t.params.length;
  const ps = t.params.map((p, i) => (t.variadic && i === n - 1 ? '...' + str(p.elem, cur, runtime) : str(p, cur, runtime))).join(', ');
  const r = t.results;
  return `(${ps})${!r.length ? '' : r.length === 1 ? ' ' + str(r[0], cur, runtime) : ` (${r.map((x) => str(x, cur, runtime)).join(', ')})`}`;
}

// ---- fields and methods

/**
 * Find a field or method by name, through embedded fields.
 * Returns null, { ambiguous }, or
 * { field, path } / { method, path, recv, ptrRecv, viaPtr }, where path is the
 * list of embedded fields walked through first.
 */
export function lookup(t, name, pkg) {
  let isPtr = false;
  let start = t;
  if (t.k === 'named' && under(t).k === 'ptr') {
    // a defined pointer type has fields but no methods
    const r = lookup(under(t).elem, name, pkg);
    return r && r.method ? null : r;
  }
  if (t.k === 'ptr') { start = t.elem; isPtr = true; if (isIface(start) || start.k === 'tparam') return null; }
  const mine = (n, p) => n === name && (upper(n) || !pkg || !p || p.path === pkg.path);
  let level = [{ t: start, path: [], ind: isPtr }];
  const seen = new Set();
  while (level.length) {
    let found = null;
    let count = 0;
    const next = [];
    for (const e of level) {
      const tt = e.t;
      if (tt.k === 'named') {
        if (seen.has(tt)) continue;
        seen.add(tt);
        const u0 = under(tt); // makes sure the type is worked out
        const m = tt.methods.get(name);
        if (m && mine(name, tt.pkg)) { count++; found = { method: m, path: e.path, recv: tt, ptrRecv: m.ptr, viaPtr: e.ind }; continue; }
        if (u0 === T.invalid) continue;
      }
      const u = tt.k === 'tparam' ? under(tt.constraint) : under(tt);
      if (u.k === 'struct') {
        for (const f of u.fields) {
          if (mine(f.name, f.pkg)) { count++; found = { field: f, path: e.path, owner: tt, viaPtr: e.ind }; continue; }
          if (f.embedded) {
            const p = f.type.k === 'ptr';
            next.push({ t: p ? f.type.elem : f.type, path: [...e.path, f], ind: e.ind || p });
          }
        }
      } else if (u.k === 'iface') {
        const m = typeSet(u).methods.get(name);
        if (m && mine(name, m.pkg)) { count++; found = { method: m, path: e.path, recv: tt, iface: true, viaPtr: e.ind }; }
      }
    }
    if (count === 1) return found;
    if (count > 1) return { ambiguous: true };
    level = next;
  }
  return null;
}

/** Every method callable on a value of type t kept in an interface: Map name -> lookup result. */
export function methodSet(t, pkg = null) {
  const names = new Set();
  const seen = new Set();
  const walk = (x) => {
    if (x.k === 'ptr') x = x.elem;
    if (seen.has(x)) return;
    seen.add(x);
    const u = under(x);
    if (x.k === 'named') for (const n of x.methods.keys()) names.add(n);
    if (u.k === 'iface') for (const n of typeSet(u).methods.keys()) names.add(n);
    if (u.k === 'struct') for (const f of u.fields) if (f.embedded) walk(f.type);
  };
  walk(t);
  const out = new Map();
  for (const n of names) {
    const r = lookup(t, n, pkg);
    if (r && r.method && (!r.ptrRecv || t.k === 'ptr' || r.viaPtr)) out.set(n, r);
  }
  return out;
}

// ---- generics: replacing type parameters, and guessing them

/** `env` maps a type parameter to a type. `inst(origin, targs)` makes an instance. */
export function subst(t, env, inst) {
  if (!env.size) return t;
  const s = (x) => subst(x, env, inst);
  switch (t.k) {
    case 'tparam': return env.get(t) || t;
    case 'ptr': return ptr(s(t.elem));
    case 'slice': return slice(s(t.elem));
    case 'array': return array(s(t.elem), t.len);
    case 'map': return mapOf(s(t.key), s(t.elem));
    case 'chan': return chan(s(t.elem), t.dir);
    case 'tuple': return tuple(t.list.map(s));
    case 'func': return func(t.params.map(s), t.results.map(s), t.variadic);
    case 'struct': return struct(t.fields.map((f) => ({ ...f, type: s(f.type) })));
    case 'iface':
      if (!t.methods.length && !t.embeds.length) return t;
      if (t.isComparable) return t;
      return iface(t.methods.map((m) => ({ ...m, sig: s(m.sig) })),
        t.embeds.map((e) => (e.terms ? { terms: e.terms.map((x) => ({ tilde: x.tilde, type: s(x.type) })) } : s(e))));
    case 'named': return t.targs ? inst(t.origin, t.targs.map(s)) : t;
    default: return t;
  }
}

/** Does t mention any of these type parameters? */
export function mentions(t, set) {
  switch (t.k) {
    case 'tparam': return set.has(t);
    case 'ptr': case 'slice': case 'array': case 'chan': return mentions(t.elem, set);
    case 'map': return mentions(t.key, set) || mentions(t.elem, set);
    case 'tuple': return t.list.some((x) => mentions(x, set));
    case 'func': return t.params.some((x) => mentions(x, set)) || t.results.some((x) => mentions(x, set));
    case 'struct': return t.fields.some((f) => mentions(f.type, set));
    case 'iface': return t.methods.some((m) => mentions(m.sig, set)) || t.embeds.some((e) => (e.terms ? e.terms.some((x) => mentions(x.type, set)) : mentions(e, set)));
    case 'named': return !!t.targs && t.targs.some((x) => mentions(x, set));
    default: return false;
  }
}

/** Match a parameter type against an argument type, filling `env`. */
export function unify(p, a, set, env) {
  if (p === a && !mentions(p, set)) return true;
  if (p.k === 'tparam' && set.has(p)) {
    const had = env.get(p);
    if (!had) { env.set(p, a); return true; }
    if (had === a) return true;
    // a defined type wins over the bare type it is built on
    if (had.k !== 'named' && a.k === 'named' && under(a) === had) { env.set(p, a); return true; }
    if (had.k === 'named' && a.k !== 'named' && under(had) === a) return true;
    if (had.k === 'chan' && a.k === 'chan' && had.elem === a.elem) { if (had.dir === 'both') env.set(p, a); return had.dir === 'both' || a.dir === 'both'; }
    return unify(had, a, set, env);
  }
  if (p.k !== 'named' && a.k === 'named' && p.k !== 'basic') return unify(p, under(a), set, env);
  if (p.k !== a.k) return false;
  switch (p.k) {
    case 'ptr': case 'slice': return unify(p.elem, a.elem, set, env);
    case 'array': return p.len === a.len && unify(p.elem, a.elem, set, env);
    case 'chan': return (p.dir === a.dir || a.dir === 'both') && unify(p.elem, a.elem, set, env);
    case 'map': return unify(p.key, a.key, set, env) && unify(p.elem, a.elem, set, env);
    case 'func': return p.params.length === a.params.length && p.results.length === a.results.length && p.variadic === a.variadic
      && p.params.every((x, i) => unify(x, a.params[i], set, env)) && p.results.every((x, i) => unify(x, a.results[i], set, env));
    case 'struct': return p.fields.length === a.fields.length && p.fields.every((f, i) => f.name === a.fields[i].name && unify(f.type, a.fields[i].type, set, env));
    case 'named': return !!p.targs && !!a.targs && p.origin === a.origin && p.targs.every((x, i) => unify(x, a.targs[i], set, env));
    default: return false;
  }
}

export { sigStr as signature };
