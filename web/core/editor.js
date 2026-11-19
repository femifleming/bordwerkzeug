// The code editor: a <textarea> you type in, laid exactly over a <pre> that shows the same
// text in colour. That's the whole trick (look at it with Inspect Element).
//
//   const ed = editor(el, { value, lang: 'js', onRun })   cmd-Enter runs
//   ed.value / ed.value = '...'   ed.mark(line, message)   ed.clear()
//
// Languages are lists of [regex, class]: the first rule that matches at a spot colours it.
// A track adds its own with addLanguage('orca', rules).
import { h } from './ww.js';

const langs = {};
export function addLanguage(name, rules) { langs[name] = rules.map(([re, cls]) => [new RegExp(re.source, 'y' + re.flags.replace(/[gy]/g, '')), cls]); }

addLanguage('js', [
  [/\/\/.*/, 'c'], [/\/\*[\s\S]*?\*\//, 'c'], [/'(?:\\.|[^'\\])*'|"(?:\\.|[^"\\])*"|`(?:\\.|[^`\\])*`/, 's'],
  [/\b(?:let|const|var|function|return|if|else|for|while|of|in|new|true|false|null|undefined|class|this|break|continue|await|async)\b/, 'k'],
  [/\b\d+(?:\.\d+)?\b/, 'n'], [/[A-Za-z_$][\w$]*(?=\s*\()/, 'f'], [/[{}()[\];,.]/, 'p'],
]);
addLanguage('c', [
  [/\/\/.*/, 'c'], [/\/\*[\s\S]*?\*\//, 'c'], [/#\s*\w+.*/, 'm'], [/'(?:\\.|[^'\\])'|"(?:\\.|[^"\\])*"/, 's'],
  [/\b(?:int|long|float|double|char|void|unsigned|signed|short|const|static|struct|typedef|return|if|else|for|while|do|switch|case|break|continue|sizeof|uint8_t|uint16_t|uint32_t|int16_t|int32_t|bool|auto|class|public|private|template|namespace|using|true|false|nullptr)\b/, 'k'],
  [/\b(?:0x[0-9a-fA-F]+|\d+(?:\.\d+)?f?)\b/, 'n'], [/[A-Za-z_]\w*(?=\s*\()/, 'f'], [/[{}()[\];,.]/, 'p'],
]);
addLanguage('forth', [
  [/\\ .*/, 'c'], [/\( [^)]*\)/, 'c'], [/\.?" [^"]*"/, 's'], [/s" [^"]*"/, 's'],
  [/(?:^|(?<=\s)): \S+/, 'f'], [/(?<=\s|^);(?=\s|$)/, 'f'],
  [/(?<=\s|^)-?\d+(?=\s|$)/, 'n'],
  [/(?<=\s|^)(?:dup|drop|swap|over|rot|if|else|then|do|loop|begin|until|while|repeat|variable|constant|create|allot|i|j)(?=\s|$)/i, 'k'],
]);
addLanguage('ps', [
  [/%.*/, 'c'], [/\((?:\\.|[^)\\])*\)/, 's'], [/\/[^\s/{}()[\]]+/, 'f'], [/-?\d+(?:\.\d+)?/, 'n'],
  [/\b(?:def|dup|exch|pop|add|sub|mul|div|mod|repeat|for|if|ifelse|moveto|lineto|stroke|fill|showpage|setgray|setrgbcolor|newpath|closepath|rlineto|rmoveto|show|findfont|scalefont|setfont|index|roll|copy|begin|end|dict|loop|exit)\b/, 'k'],
  [/[{}[\]]/, 'p'],
]);
addLanguage('tal', [
  [/\([^)]*\)/, 'c'], [/[|$][0-9a-fA-F]+/, 'm'], [/[@&][\w\-/]+/, 'f'], [/[;.,:_\-=!?][\w\-/]+/, 'v'], [/#[0-9a-fA-F]+/, 'n'],
  [/\b(?:BRK|INC|POP|NIP|SWP|ROT|DUP|OVR|EQU|NEQ|GTH|LTH|JMP|JCN|JSR|STH|LDZ|STZ|LDR|STR|LDA|STA|DEI|DEO|ADD|SUB|MUL|DIV|AND|ORA|EOR|SFT|LIT)2?k?r?\b/, 'k'],
  [/[[\]{}]/, 'p'],
]);
addLanguage('asm', [
  [/;.*/, 'c'], [/^\s*[\w.]+:/, 'f'], [/#?-?(?:0x[0-9a-fA-F]+|\$[0-9a-fA-F]+|\d+)\b/, 'n'],
  [/\b(?:[A-Za-z]{2,4})\b(?=\s|$)/, 'k'], [/\b[rR]\d\b|\b[A-D]\b/, 'v'],
]);
addLanguage('text', []);

function esc(s) { return s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;'); }

export function paint(text, lang) {
  const rules = langs[lang] || [];
  let out = '', i = 0, plain = '';
  while (i < text.length) {
    let hit = null;
    for (const [re, cls] of rules) { re.lastIndex = i; const m = re.exec(text); if (m && m[0].length) { hit = [m[0], cls]; break; } }
    if (hit) { out += esc(plain); plain = ''; out += `<span class="t-${hit[1]}">${esc(hit[0])}</span>`; i += hit[0].length; }
    else { plain += text[i]; i++; }
  }
  return out + esc(plain);
}

export function editor(el, { value = '', lang = 'js', onRun = null, onChange = null, readOnly = false, wrap = false } = {}) {
  const gutter = h('div', { class: 'ed-gutter' });
  const pre = h('pre', { class: 'ed-paint', 'aria-hidden': 'true' });
  const ta = h('textarea', { class: 'ed-text', spellcheck: 'false', autocapitalize: 'off', autocomplete: 'off', wrap: wrap ? 'soft' : 'off' });
  const marks = h('div', { class: 'ed-marks' });
  const box = h('div', { class: 'ed' + (wrap ? ' wrap' : '') }, gutter, h('div', { class: 'ed-body' }, pre, marks, ta));
  el.replaceChildren(box);
  ta.value = value; ta.readOnly = readOnly;
  let marked = new Map();

  function refresh() {
    pre.innerHTML = paint(ta.value, lang) + '\n';
    const n = ta.value.split('\n').length;
    let g = '';
    for (let i = 1; i <= n; i++) g += `<div class="${marked.has(i) ? 'bad' : ''}" title="${marked.has(i) ? esc(marked.get(i)) : ''}">${i}</div>`;
    gutter.innerHTML = g;
    sync();
  }
  function sync() { pre.scrollTop = ta.scrollTop; pre.scrollLeft = ta.scrollLeft; gutter.scrollTop = ta.scrollTop; marks.style.transform = `translate(${-ta.scrollLeft}px, ${-ta.scrollTop}px)`; }
  ta.addEventListener('input', () => { marked.clear(); marks.replaceChildren(); refresh(); onChange && onChange(ta.value); });
  ta.addEventListener('scroll', sync);
  ta.addEventListener('keydown', e => {
    if ((e.metaKey || e.ctrlKey) && e.key === 'Enter') { e.preventDefault(); onRun && onRun(); return; }
    if (e.key === 'Tab') {                                       // two spaces, not leaving the editor
      e.preventDefault();
      const s = ta.selectionStart, t = ta.selectionEnd;
      ta.setRangeText('  ', s, t, 'end'); ta.dispatchEvent(new Event('input'));
    }
    if (e.key === 'Enter' && !e.metaKey && !e.ctrlKey) {         // keep the indent
      const s = ta.selectionStart, line = ta.value.slice(ta.value.lastIndexOf('\n', s - 1) + 1, s);
      const ind = (line.match(/^\s*/) || [''])[0];
      if (ind) { e.preventDefault(); ta.setRangeText('\n' + ind, s, ta.selectionEnd, 'end'); ta.dispatchEvent(new Event('input')); }
    }
  });
  refresh();
  return {
    el: box,
    get value() { return ta.value; },
    set value(v) { ta.value = v; marked.clear(); marks.replaceChildren(); refresh(); },
    set lang(l) { lang = l; refresh(); },
    focus() { ta.focus(); },
    /** underline a line (1-based) and say why */
    mark(line, msg) {
      marked.set(line, msg || '');
      const lh = parseFloat(getComputedStyle(ta).lineHeight) || 20, pad = parseFloat(getComputedStyle(ta).paddingTop) || 0;
      marks.append(h('div', { class: 'ed-mark', style: { top: (pad + (line - 1) * lh) + 'px', height: lh + 'px' }, title: msg || '' }));
      refresh();
    },
    clear() { marked.clear(); marks.replaceChildren(); refresh(); },
  };
}
