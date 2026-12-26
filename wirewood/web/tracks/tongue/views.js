// tongue, the deep chapter: the extra pictures the workshop can draw. A step's lab asks for them with
//   show: [{ title: 'the tree', kind: 'tree' | 'text' | 'steps', from: (f, demo) => value }]
// steps   the stack after each instruction (value: [{ token, stack }], as vmTrace gives)
// tree    a syntax tree as nested boxes (value: a tree, or a list of statement trees)
// text    anything written out: a listing, an error with its ^, a grammar (value: a string)
import { outline } from './deep.js';

function treeEl(h, o, depth = 0) {
  if (depth > 12) return h('div', { class: 'tongue-node leaf' }, h('span', { class: 'tongue-node-label' }, '…'));
  const kids = (o.kids || []).slice(0, 24);
  return h('div', { class: 'tongue-node' + (kids.length ? '' : ' leaf') + (o.leaf ? ' ' + o.leaf : '') },
    h('span', { class: 'tongue-node-label' }, o.label),
    kids.length ? h('div', { class: 'tongue-node-kids' }, kids.map(k => treeEl(h, k, depth + 1))) : null);
}

export function deepView(kind, value, { h, stackView }) {
  if (kind === 'steps') return { el: Array.isArray(value) && value.length ? stackView(value) : h('div', { class: 'tongue-empty' }, 'nothing ran') };
  if (kind === 'tree') {
    if (value === undefined || value === null) return { el: h('div', { class: 'tongue-empty' }, 'no tree yet') };
    return { el: h('div', { class: 'tongue-tree' }, treeEl(h, outline(value))) };
  }
  if (kind === 'text') {
    const text = typeof value === 'string' ? value : value === undefined ? '' : JSON.stringify(value, null, 1);
    return { el: h('pre', { class: 'tongue-text' }, text === '' ? '(nothing)' : text) };
  }
  return { el: h('div', { class: 'tongue-empty' }, 'nothing to draw') };
}
