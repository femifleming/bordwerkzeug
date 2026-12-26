// The route: every part of every module, in the order that never asks for something you haven't met. A stop is one
// module, or some of its chapters: 'signal:1' is signal's first chapter, 'signal:2-' everything after it, 'python' all
// of it. (A chapter starts at a lesson with a `chapter`; the lessons before the first one are chapter 1.)
// `needs` says which stops a stop leans on; the test in tests/path.test.mjs checks that they all come earlier.
// Nothing is locked: the route is a suggestion with reasons.
export const STAGES = [
  { id: 'steps', name: 'first steps', note: 'your hands, the terminal, a first language, and a safe place to keep work',
    stops: [['keys:1'], ['shell', 'keys:1'], ['signal:1', 'keys:1'], ['ship:1', 'shell', 'signal:1']] },
  { id: 'programmer', name: 'the programmer', note: 'the languages the work is done in, and how to think in them',
    stops: [['python', 'shell', 'signal:1'], ['types', 'signal:1', 'ship:1'], ['signal:2-', 'signal:1'], ['ship:2', 'ship:1'], ['algo', 'python'], ['gopher', 'python', 'types']] },
  { id: 'machine', name: 'the machine', note: 'voltages, gates, C, chips: what the code runs on',
    stops: [['circuit:1', 'signal:1'], ['cmos:1', 'circuit:1'], ['iron:1', 'signal:1', 'shell'], ['chip:1', 'iron:1'], ['stack:1', 'signal:1'], ['circuit:2-', 'circuit:1'], ['cmos:2-', 'cmos:1', 'circuit:2-'],
      ['iron:2-', 'iron:1'], ['chip:2-', 'chip:1', 'stack:1', 'iron:2-'], ['boards:1', 'circuit:1', 'iron:1'], ['boards:2-', 'boards:1', 'iron:2-', 'circuit:2-']] },
  { id: 'small', name: 'small languages', note: 'four ways to write a program, and how to make a fifth',
    stops: [['lua', 'signal:1', 'iron:1'], ['stack:2-', 'stack:1', 'iron:2-'], ['uxn', 'stack:1', 'chip:1'], ['paper', 'stack:1'], ['pixels', 'iron:1'], ['hydra', 'signal:2-'], ['tongue', 'signal:2-', 'algo', 'stack:1'], ['lisp', 'algo', 'tongue'], ['keys:2-', 'iron:1', 'lua', 'stack:1']] },
  { id: 'sound', name: 'maths and sound', note: 'vectors, chance and slopes, then what they do to a waveform',
    stops: [['maths', 'python'], ['spectra', 'signal:2-', 'maths'], ['bodies', 'signal:2-', 'spectra'], ['supercollider', 'signal:2-', 'spectra'], ['acoustics', 'signal:2-', 'maths', 'spectra'], ['speakers', 'circuit:2-', 'acoustics'], ['amps', 'circuit:2-', 'spectra', 'speakers'], ['hifi', 'amps', 'speakers', 'acoustics'], ['space', 'signal:2-', 'maths'], ['radio', 'spectra', 'algo']] },
  { id: 'instruments', name: 'instruments', note: 'grids, scripts, plug-ins and firmware of your own',
    stops: [['orca', 'signal:2-', 'iron:2-'], ['teletype', 'iron:2-', 'stack:1', 'orca'], ['norns', 'lua', 'iron:1'], ['plug', 'iron:2-', 'spectra'], ['er301', 'lua', 'iron:2-', 'spectra'], ['fork', 'iron:2-', 'chip:1', 'boards:1', 'ship:2'], ['ship:3-', 'ship:2', 'iron:2-', 'plug']] },
  { id: 'learning', name: 'learning machines', note: 'from a fitted line to a language model you trained yourself',
    stops: [['learn', 'python', 'maths', 'algo'], ['neural', 'learn', 'spectra'], ['llm', 'learn', 'maths']] },
  { id: 'services', name: 'services', note: 'programs that answer other programs, and the ground they stand on',
    stops: [['api', 'python', 'types'], ['base', 'api', 'algo', 'gopher'], ['infra', 'shell', 'base', 'ship:2']] },
  { id: 'systems', name: 'AI systems', note: 'agents, serving, and knowing whether any of it is good or safe',
    stops: [['agents', 'llm', 'api', 'types'], ['serve', 'llm', 'infra'], ['evals', 'llm', 'agents', 'base']] },
  { id: 'work', name: 'the work', note: 'showing it, and getting the job',
    stops: [['work', 'ship:2', 'algo', 'evals', 'infra']] },
];

/** a track's chapters: [{ n: 1, name, note, lessons: [...] }] */
export function chapters(t) {
  const out = [];
  for (const l of t.lessons || []) {
    if (!out.length || l.chapter) out.push({ n: out.length + 1, name: l.chapter || '', note: l.chapterNote || '', lessons: [] });
    out[out.length - 1].lessons.push(l);
  }
  return out;
}
const parse = key => { const [id, part] = key.split(':'); const m = /^(\d+)(-?)$/.exec(part || '1-'); return { id, from: +m[1], to: m[2] ? Infinity : +m[1], whole: !part }; };

/**
 * the route laid over the loaded tracks: [{ ...stage, stops: [{ key, id, track, part, name, lessons, needs: [stop] }] }].
 * Stops whose module isn't loaded, or has no such chapter yet, are left out; lessons no stop covers get one at the end
 * of their module's last stop, so nothing is ever hidden.
 */
export function route(tracks) {
  const by = Object.fromEntries(tracks.map(t => [t.id, t])), all = {}, seen = new Set();
  const stages = STAGES.map((s, n) => ({ ...s, n: n + 1, stops: s.stops.map(([key, ...needs]) => {
    const p = parse(key), t = by[p.id]; if (!t) return null;
    const ch = chapters(t).filter(c => c.n >= p.from && c.n <= p.to), lessons = ch.flatMap(c => c.lessons);
    if (!lessons.length && !(t.broken && p.from === 1)) return null;
    lessons.forEach(l => seen.add(t.id + '/' + l.id));
    return (all[key] = { key, id: t.id, track: t, whole: p.whole, part: p.whole || p.from === 1 && chapters(t).length === ch.length ? '' : ch[0] ? ch[0].name || 'first part' : '', chapters: ch, lessons, needs, stage: n + 1 });
  }).filter(Boolean) }));
  for (const t of tracks) {
    const left = (t.lessons || []).filter(l => !seen.has(t.id + '/' + l.id)); if (!left.length) continue;
    const mine = Object.values(all).filter(s => s.id === t.id).pop();
    if (mine) mine.lessons.push(...left);
    else stages[stages.length - 1].stops.push(all[t.id] = { key: t.id, id: t.id, track: t, whole: true, part: '', chapters: chapters(t), lessons: left, needs: [], stage: stages.length });
  }
  for (const s of Object.values(all)) s.needs = s.needs.map(k => all[k]).filter(Boolean);
  return stages.filter(s => s.stops.length);
}
/** every stop in order */
export const stopsOf = stages => stages.flatMap(s => s.stops);
/** the problems with the route itself: a need that comes later or doesn't exist, a chapter left out or named twice */
export function faults(tracks) {
  const out = [], at = new Map(), cover = new Map();
  for (const s of STAGES) for (const [key, ...needs] of s.stops) {
    for (const n of needs) if (!at.has(n)) out.push(`${key} needs ${n}, which doesn't come before it`);
    if (at.has(key)) out.push(`${key} is on the route twice`);
    at.set(key, true);
    const p = parse(key), t = tracks.find(x => x.id === p.id); if (!t) { out.push(`${key}: no such module`); continue; }
    const ch = chapters(t).filter(c => c.n >= p.from && c.n <= p.to); if (!ch.length) out.push(`${key}: the module has no such chapter`);
    for (const c of ch) { const k = `${t.id}:${c.n}`; if (cover.has(k)) out.push(`${k} is covered twice`); cover.set(k, key); }
  }
  for (const t of tracks) for (const c of chapters(t)) if (!cover.has(`${t.id}:${c.n}`)) out.push(`${t.id}:${c.n} isn't on the route`);
  return out;
}
