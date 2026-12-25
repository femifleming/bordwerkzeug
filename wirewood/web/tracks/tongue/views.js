// tongue, the deep chapter: the extra pictures the workshop can draw. A step's lab asks for them with
//   show: [{ title: 'the tree', kind: 'tree' | 'text' | 'events' | 'race', from: (f, demo) => value }]
// steps   the stack after each instruction (value: [{ token, stack }], as vmTrace gives)
// tree    a syntax tree as nested boxes (value: a tree, or a list of statement trees)
// text    anything written out: a listing, an error with its ^, a grammar (value: a string)
// events  a pattern's events on a time line, in cycles (value: [events] or { events, span: [0, 2], marks: [[time, 'label']] })
// race    two bars: the tree walker against the machine (value: what race( ) gives back)
import { outline } from './deep.js';

const num = v => (typeof v === 'number' && isFinite(v) ? (Math.abs(v) >= 100 ? v.toFixed(0) : Math.abs(v) >= 10 ? v.toFixed(1) : v.toFixed(2)) : '?');

function treeEl(h, o, depth = 0) {
  if (depth > 12) return h('div', { class: 'tongue-node leaf' }, h('span', { class: 'tongue-node-label' }, '…'));
  const kids = (o.kids || []).slice(0, 24);
  return h('div', { class: 'tongue-node' + (kids.length ? '' : ' leaf') + (o.leaf ? ' ' + o.leaf : '') },
    h('span', { class: 'tongue-node-label' }, o.label),
    kids.length ? h('div', { class: 'tongue-node-kids' }, kids.map(k => treeEl(h, k, depth + 1))) : null);
}

export function deepView(kind, value, { h, audio, mtof, later, stackView }) {
  if (kind === 'steps') return { el: Array.isArray(value) && value.length ? stackView(value) : h('div', { class: 'tongue-empty' }, 'nothing ran') };
  if (kind === 'tree') {
    if (value === undefined || value === null) return { el: h('div', { class: 'tongue-empty' }, 'no tree yet') };
    return { el: h('div', { class: 'tongue-tree' }, treeEl(h, outline(value))) };
  }
  if (kind === 'text') {
    const text = typeof value === 'string' ? value : value === undefined ? '' : JSON.stringify(value, null, 1);
    return { el: h('pre', { class: 'tongue-text' }, text === '' ? '(nothing)' : text) };
  }
  if (kind === 'race') {
    const r = value || {};
    const top = Math.max(r.tree || 0, r.vm || 0, 0.001);
    const row = (name, ms, work, what) => h('div', { class: 'tongue-race-row' },
      h('span', { class: 'tongue-race-name' }, name),
      h('span', { class: 'tongue-race-bar' }, h('i', { style: { width: Math.max(1, (ms || 0) / top * 100) + '%' } })),
      h('span', { class: 'tongue-race-ms' }, num(ms) + ' ms'),
      h('small', {}, (work || 0).toLocaleString('en') + ' ' + what));
    const ratio = r.vm > 0 && r.tree > 0 ? r.tree / r.vm : 0;
    return { el: h('div', { class: 'tongue-race' },
      row('tree walker', r.tree, r.visits, 'nodes visited'),
      row('machine', r.vm, r.steps, 'instructions'),
      h('div', { class: 'tongue-under' }, h('span', {}, `the loop went round ${(r.n || 0).toLocaleString('en')} times; `
        + (r.agree ? 'both played ' + r.note : 'they disagree')
        + (ratio ? `; just now the machine was ${ratio >= 1 ? num(ratio) + ' times quicker' : num(1 / ratio) + ' times slower'}` : '')))) };
  }
  if (kind === 'events') {
    const v = Array.isArray(value) ? { events: value } : (value || {});
    const events = (v.events || []).filter(e => e && typeof e.start === 'number' && isFinite(e.start));
    const b = v.span ? v.span[0] : 0;
    const e = v.span ? v.span[1] : Math.max(1, Math.ceil(Math.max(0, ...events.map(x => (typeof x.end === 'number' ? x.end : x.start)))));
    const vals = events.map(x => x.value).filter(x => typeof x === 'number' && isFinite(x));
    const lo = Math.min(...vals, 127), hi = Math.max(...vals, lo + 1);
    const pct = t => (t - b) / (e - b) * 100;
    const kids = [];
    for (let c = Math.ceil(b); c <= e; c++) kids.push(h('i', { class: 'bar', style: { left: pct(c) + '%' } }), c < e ? h('small', { style: { left: pct(c) + '%' } }, String(c)) : null);
    for (const [t, label] of v.marks || []) kids.push(h('i', { class: 'mark', style: { left: pct(t) + '%' } }), h('small', { class: 'mark', style: { left: pct(t) + '%' } }, label));
    const els = events.map(x => {
      const end = typeof x.end === 'number' && x.end > x.start ? x.end : x.start + (e - b) / 64;
      const y = typeof x.value === 'number' ? 14 + (1 - (x.value - lo) / (hi - lo)) * 70 : 50;
      const el = h('b', { title: `${+x.start.toFixed(3)}: ${x.value}`, style: { left: pct(x.start) + '%', width: `calc(${Math.max(0.6, pct(end) - pct(x.start))}% - 2px)`, top: y + 'px' } });
      kids.push(el);
      return el;
    });
    const cycle = v.seconds || 1.4;
    const play = () => {
      if (!audio || audio.muted) return;
      const t0 = audio.now + 0.05;
      events.forEach((x, i) => {
        if (typeof x.value !== 'number' || !(x.value > 0 && x.value < 128)) return;
        const at = (x.start - b) * cycle, len = Math.max(0.06, ((typeof x.end === 'number' ? x.end : x.start + 0.1) - x.start) * cycle * 0.9);
        audio.tone(mtof(x.value), Math.min(len, 0.5), { when: t0 + at, gain: 0.2 });
        later(() => els[i].classList.add('on'), 0.05 + at);
        later(() => els[i].classList.remove('on'), 0.05 + at + Math.min(len, 0.5));
      });
    };
    const el = h('div', {}, h('div', { class: 'tongue-events' }, kids),
      h('div', { class: 'tongue-under' }, h('button', { class: 'btn ghost small', onclick: play }, '▶ hear it'),
        h('span', {}, events.length + (events.length === 1 ? ' event' : ' events') + `, cycles ${+b.toFixed(2)} to ${+e.toFixed(2)}` + (v.note ? '; ' + v.note : ''))));
    return { el, play };
  }
  return { el: h('div', { class: 'tongue-empty' }, 'nothing to draw') };
}
