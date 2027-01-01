// What the two live coding pages share: the editor (a textarea over its own text in colour), the sketches kept with
// the settings, the row of buttons and the choice of what is heard. The page says what running means.
import { D, save, menu } from './app.js';
import { el, clear, toast, motion } from './fx.js';
import { tabs, style, sortable, ordered } from './ui.js';
import { live } from './sound.js';

const esc = (s) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;');
/** shortcut: line by line, so a string or comment over several lines is coloured as code; a tokenizer if that hurts */
export function colour(code, words, comment) {
  const re = new RegExp(`(${comment === '#' ? '#' : '\\/\\/'}.*)|("(?:[^"\\\\]|\\\\.)*"?|'(?:[^'\\\\]|\\\\.)*'?|\`[^\`]*\`?)|(\\b\\d+(?:\\.\\d+)?\\b)|([A-Za-z_]\\w*)`, 'g');
  return code.split('\n').map((l) => {
    let out = '', at = 0;
    for (const m of l.matchAll(re)) {
      const [t, c, s, n, w] = m, cls = c ? 'c' : s ? 's' : n ? 'n' : words.has(w) ? 'k' : '';
      out += esc(l.slice(at, m.index)) + (cls ? `<i class="${cls}">${esc(t)}</i>` : esc(t)); at = m.index + t.length;
    }
    return `<span class="l"><span>${out + esc(l.slice(at))}</span></span>`;
  }).join('\n') + '\n\n';
}

/** run(text, kind: 'line' | 'block' | 'all', the current line or selection) */
function editor({ words, comment, run }) {
  const pre = el('pre', { 'aria-hidden': 'true' }), ta = el('textarea', { spellcheck: 'false', autocapitalize: 'off', autocomplete: 'off', autocorrect: 'off', wrap: 'off', 'aria-label': 'code' });
  const sync = () => { pre.scrollTop = ta.scrollTop; pre.scrollLeft = ta.scrollLeft; };
  const paint = () => { pre.innerHTML = colour(ta.value, words, comment); sync(); };
  const lineAt = (i) => ta.value.slice(0, i).split('\n').length - 1;
  const insert = (s) => document.execCommand('insertText', false, s); // keeps undo
  const pick = (kind) => {
    const l = ta.value.split('\n'), s = ta.selectionStart, e = ta.selectionEnd; let a = lineAt(s), b = lineAt(e);
    const now = s !== e ? ta.value.slice(s, e) : l[a];
    if (kind === 'all') { a = 0; b = l.length - 1; } else if (kind === 'block') { while (a > 0 && l[a - 1].trim()) a--; while (b < l.length - 1 && l[b + 1].trim()) b++; }
    for (let i = a; i <= b; i++) { const n = pre.querySelectorAll('.l')[i]; if (n) { n.classList.remove('ran'); void n.offsetWidth; n.classList.add('ran'); } }
    run(kind === 'line' ? now : l.slice(a, b + 1).join('\n'), kind, now);
  };
  ta.addEventListener('input', paint); ta.addEventListener('scroll', sync);
  ta.addEventListener('keydown', (e) => {
    if (e.key === 'Enter' && (e.ctrlKey || e.metaKey || e.altKey)) { e.preventDefault(); pick(e.shiftKey ? 'all' : e.altKey ? 'block' : 'line'); }
    else if (e.key === 'Tab' && !e.ctrlKey && !e.shiftKey) { e.preventDefault(); insert('  '); }
    else if (e.key === 'Enter' && !e.isComposing) { e.preventDefault(); const l = ta.value.slice(0, ta.selectionStart).split('\n').pop(); insert('\n' + l.match(/^ */)[0] + (/:\s*$/.test(l) ? '  ' : '')); }
    else if (e.key === 'Escape') ta.blur();
  });
  return { box: el('div.code-ed', {}, pre, ta), ta, pick, set: (v) => { ta.value = v; ta.scrollTop = ta.scrollLeft = 0; paint(); } };
}

async function outside(e) {
  const at = { clientX: e.clientX, clientY: e.clientY, currentTarget: e.currentTarget }, b = e.currentTarget;
  const named = () => { b.textContent = live.on ? 'hearing: outside' : 'hearing: the music'; };
  const open = async (id) => { try { await live.open(id); toast('listening to ' + live.name + '. it is not played.'); } catch (x) { toast(x.name === 'NotAllowedError' ? 'no permission: system settings, privacy, microphone, then switch on warteschleife' : 'this input does not open: ' + x.message); } named(); };
  let l = []; try { l = await live.list(); } catch {}
  menu(at, ['listen to', ...(l.some((d) => d.label) ? l.map((d) => [d.label || 'input', live.on && live.name === d.label ? '•' : '', () => open(d.deviceId)]) : [['the input chosen in system settings', '', () => open('')]]), ['the music', live.on ? '' : '•', () => { live.close(); named(); }]]);
}

/** the page: whatever is in `node` already (its canvas) stays behind. open(sketch) is called when another sketch is on. */
export function bench(node, { key, examples, words, comment, run, open, more = [] }) {
  style('code'); node.classList.add('code'); node.classList.toggle('moving', motion());
  const my = () => {
    const m = D().set[key] ||= {}; if (!m.list?.length) m.list = [{ id: 's1', name: examples[0].name, code: examples[0].code }];
    if (!m.list.some((x) => x.id === m.on)) m.on = m.list[0].id; return m;
  };
  const cur = () => my().list.find((x) => x.id === my().on);
  const sketches = el('div.code-bar'), tools = el('div.code-bar'), err = el('div.code-err', { role: 'status' }), status = el('div.code-status');
  const say = (t) => { err.textContent = t || ''; err.title = t || ''; };
  const ed = editor({ words: new Set(words), comment, run: (text, kind, line) => { delete cur().unread; save(); run(text, kind, line); } });
  ed.ta.addEventListener('input', () => { cur().code = ed.ta.value; save(); });

  const show = () => { tabs(sketches, 'code-' + key, my().list.map((s) => ({ id: s.id, name: s.name })), my().on, (id) => { if (id !== my().on) turn(id); }); };
  const turn = (id) => { my().on = id; save(); say(''); ed.set(cur().code); show(); open?.(cur()); };
  const free = (name) => { let n = name, i = 2; while (my().list.some((s) => s.name === n)) n = `${name} ${i++}`; return n; };
  const add = (name, code, more = {}) => { const id = Date.now().toString(36) + my().list.length; my().list.push({ id, name: free(name), code, ...more }); turn(id); };
  /** a line to type into, in place of the button */
  const ask = (button, value, hint, done) => {
    const i = el('input.name', { value, placeholder: hint, 'aria-label': hint, spellcheck: 'false' }); let end = false;
    const stop = (ok) => { if (end) return; end = true; i.replaceWith(button); if (ok && i.value.trim()) done(i.value.trim()); };
    i.addEventListener('keydown', (e) => { if (e.key === 'Enter') stop(true); else if (e.key === 'Escape') stop(false); }); i.addEventListener('blur', () => stop(false));
    button.replaceWith(i); i.focus(); i.select();
  };
  let sure = 0;
  const items = [
    { id: 'run', name: 'run all', title: 'shift + ctrl + enter', fn: () => ed.pick('all') },
    { id: 'examples', name: 'examples', fn: (e) => menu(e, ['examples', ...examples.map((x) => [x.name, '', () => { const have = my().list.find((s) => s.code === x.code); if (have) turn(have.id); else add(x.name, x.code); }])]) },
    { id: 'new', name: 'new', title: 'an empty sketch', fn: () => add('sketch', '') },
    { id: 'name', name: 'rename', fn: (e) => ask(e.currentTarget, cur().name, 'name', (v) => { cur().name = v.slice(0, 40); save(); show(); }) },
    { id: 'delete', name: 'delete', title: 'this sketch', fn: (e) => {
      const b = e.currentTarget; if (Date.now() > sure) { sure = Date.now() + 3000; b.textContent = 'really delete?'; setTimeout(() => { b.textContent = 'delete'; }, 3000); return; }
      sure = 0; b.textContent = 'delete'; my().list = my().list.filter((s) => s.id !== my().on); turn(my().list[0].id); } },
    { id: 'hide', name: 'hide code', title: 'ctrl + shift + h', fn: () => hide() },
    { id: 'hear', name: live.on ? 'hearing: outside' : 'hearing: the music', title: 'what drives the picture', fn: outside },
    ...more,
  ];
  tools.append(...ordered('code-tools-' + key, items).map((x) => el('button.tab', { text: x.name, title: x.title || '', 'data-id': x.id, onclick: x.fn }))); sortable('code-tools-' + key, tools);

  const hide = () => { node.classList.toggle('nocode'); if (!node.classList.contains('nocode')) ed.ta.focus(); };
  addEventListener('keydown', (e) => { if (node.classList.contains('on') && e.ctrlKey && e.shiftKey && e.code === 'KeyH') { e.preventDefault(); hide(); } });
  node.append(el('div.code-ui', {}, sketches, tools, ed.box, err, status, el('button.tab.code-show', { text: 'show code', onclick: () => hide() })));

  const api = { ed, say, status, add, cur, ask, show, start: () => turn(my().on) };
  return api;
}
