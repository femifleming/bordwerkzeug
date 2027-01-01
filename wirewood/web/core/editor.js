// The code editor: a <textarea> you type in, laid exactly over a <pre> that shows the same
// text in colour. That's the whole trick (look at it with Inspect Element).
//
//   const ed = editor(el, { value, lang: 'js', onRun })   cmd-Enter runs
//   ed.value / ed.value = '...'   ed.mark(line, message)   ed.clear()
//
// Languages are lists of [regex, class]: the first rule that matches at a spot colours it.
// A track adds its own with addLanguage('orca', rules).
import { rx } from './rx.js';
import { h } from './ww.js';

const langs = {}, opts = {};
/**
 * A language: colour rules, and (optional) what helps you type it:
 *   words    names to offer as you type (Tab takes the one shown)
 *   snippets { trigger: 'text with $ where the cursor lands' }: type the trigger, press Tab
 *   comment  what starts a comment line ('//'), or ['(', ')'] to wrap one
 *   pairs    which brackets and quotes close themselves ('()[]{}""')
 *   word     a regex for one character of a word
 *   balance  false: don't warn about brackets left open
 */
export function addLanguage(name, rules, o = {}) {
  langs[name] = rules.map(([re, cls]) => [rx(re.source, 'y' + re.flags.replace(/[gy]/g, '')), cls]);
  opts[name] = Object.assign({ words: [], snippets: {}, comment: '//', pairs: '()[]{}""', word: /[\w$.]/, balance: true }, opts[name] || {}, o);
}
export function languageOptions(name, o) { opts[name] = Object.assign(opts[name] || {}, o); }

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
  [rx(String.raw`(?<=\s|^): \S+`), 'f'], [rx(String.raw`(?<=\s|^);(?=\s|$)`), 'f'],
  [rx(String.raw`(?<=\s|^)-?\d+(?=\s|$)`), 'n'],
  [rx(String.raw`(?<=\s|^)(?:dup|drop|swap|over|rot|if|else|then|do|loop|begin|until|while|repeat|variable|constant|create|allot|i|j)(?=\s|$)`, 'i'), 'k'],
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
addLanguage('python', [
  [/#.*/, 'c'], [/[rbfRBF]{0,2}"""[\s\S]*?"""|[rbfRBF]{0,2}'''[\s\S]*?'''/, 's'], [/[rbfRBF]{0,2}"(?:\\.|[^"\\\n])*"|[rbfRBF]{0,2}'(?:\\.|[^'\\\n])*'/, 's'],
  [/\b(?:def|class|return|if|elif|else|for|while|in|not|and|or|is|import|from|as|with|try|except|finally|raise|pass|break|continue|lambda|yield|global|nonlocal|assert|del|async|await|match|case)\b/, 'k'],
  [/\b(?:None|True|False|self|cls)\b/, 'v'], [/@[\w.]+/, 'm'], [/\b\d[\d_]*(?:\.\d+)?(?:[eE][+-]?\d+)?\b/, 'n'], [/\b[A-Za-z_]\w*(?=\()/, 'f'], [/[A-Za-z_]\w*/, ''], [/[{}()[\];,.:]/, 'p'],
]);
addLanguage('ts', [
  [/\/\/.*/, 'c'], [/\/\*[\s\S]*?\*\//, 'c'], [/'(?:\\.|[^'\\])*'|"(?:\\.|[^"\\])*"|`(?:\\.|[^`\\])*`/, 's'],
  [/\b(?:let|const|var|function|return|if|else|for|while|of|in|new|true|false|null|undefined|class|this|break|continue|await|async|import|export|from|default|throw|try|catch|finally|switch|case|extends|implements|static|get|set|typeof|instanceof|super|yield)\b/, 'k'],
  [/\b(?:interface|type|enum|readonly|private|public|protected|abstract|declare|namespace|as|is|keyof|infer|satisfies|string|number|boolean|unknown|any|never|void|bigint|symbol|object)\b/, 'm'],
  [/\b\d[\d_]*(?:\.\d+)?\b/, 'n'], [/[A-Za-z_$][\w$]*(?=\s*\()/, 'f'], [/\b[A-Z][\w$]*/, 'v'], [/[A-Za-z_$][\w$]*/, ''], [/[{}()[\];,.<>:?|&=]/, 'p'],
]);
addLanguage('go', [
  [/\/\/.*/, 'c'], [/\/\*[\s\S]*?\*\//, 'c'], [/`[^`]*`|"(?:\\.|[^"\\])*"|'(?:\\.|[^'\\])*'/, 's'],
  [/\b(?:package|import|func|return|var|const|type|struct|interface|map|chan|go|defer|select|switch|case|default|if|else|for|range|break|continue|fallthrough|goto)\b/, 'k'],
  [/\b(?:string|int|int8|int16|int32|int64|uint|uint8|uint16|uint32|uint64|byte|rune|float32|float64|bool|error|any|true|false|nil|iota)\b/, 'm'],
  [/\b(?:0x[0-9a-fA-F]+|\d[\d_]*(?:\.\d+)?)\b/, 'n'], [/[A-Za-z_]\w*(?=\()/, 'f'], [/[A-Za-z_]\w*/, ''], [/[{}()[\];,.:=<\-*&]/, 'p'],
]);
addLanguage('sh', [
  [rx(String.raw`(?<=^|\s)#.*`), 'c'], [/'[^']*'|"(?:\\.|[^"\\])*"/, 's'], [/\$\{[^}]*\}|\$\w+|\$[@*#?$!-]/, 'v'],
  [/\b(?:if|then|else|elif|fi|for|in|do|done|while|until|case|esac|function|return|export|local|exit|set)\b/, 'k'], [rx(String.raw`(?<=^|[|;&]\s*)\w[\w.-]*`), 'f'], [rx(String.raw`(?<=\s)--?[A-Za-z][\w-]*`), 'm'], [/[|&;<>()]+/, 'p'],
]);
addLanguage('sql', [
  [/--.*/, 'c'], [/\/\*[\s\S]*?\*\//, 'c'], [/'(?:''|[^'])*'/, 's'], [/"[^"]*"/, 'v'],
  [/\b(?:select|from|where|and|or|not|null|is|in|like|between|order|by|group|having|limit|offset|join|left|right|inner|outer|cross|on|as|distinct|union|all|except|intersect|insert|into|values|update|set|delete|create|table|index|view|drop|alter|add|column|primary|key|foreign|references|unique|check|default|begin|commit|rollback|transaction|with|recursive|case|when|then|else|end|exists|asc|desc|explain|analyze|query|plan|over|partition|returning|conflict|do|nothing|if|using)\b/i, 'k'],
  [/\b(?:integer|int|bigint|text|real|numeric|boolean|timestamptz|timestamp|date|serial|varchar|jsonb?|blob|uuid)\b/i, 'm'], [/\b\d+(?:\.\d+)?\b/, 'n'], [/\b\w+(?=\()/, 'f'], [/\b\w+/, ''], [/[(),;.*=<>]/, 'p'],
]);
addLanguage('yaml', [
  [rx(String.raw`(?<=^|\s)#.*`), 'c'], [/"(?:\\.|[^"\\])*"|'[^']*'/, 's'], [/[\w./$-]+(?=:(?:\s|$))/, 'f'], [/\b(?:true|false|null|yes|no)\b/, 'k'], [/\$\{\{.*?\}\}|\$\w+|[&*]\w+/, 'v'], [/\b\d+(?:\.\d+)?(?:[a-zA-Z]{1,2})?\b/, 'n'], [/[\w./$-]+/, ''], [/[-:|>[\]{},]/, 'p'],
]);
addLanguage('json', [[/"(?:\\.|[^"\\])*"(?=\s*:)/, 'f'], [/"(?:\\.|[^"\\])*"/, 's'], [/\b(?:true|false|null)\b/, 'k'], [/-?\d+(?:\.\d+)?(?:[eE][+-]?\d+)?/, 'n'], [/[{}[\],:]/, 'p']]);
addLanguage('docker', [[/^\s*#.*/m, 'c'], [/"(?:\\.|[^"\\])*"|'[^']*'/, 's'], [/\b(?:FROM|RUN|CMD|ENTRYPOINT|COPY|ADD|WORKDIR|ENV|ARG|EXPOSE|USER|VOLUME|HEALTHCHECK|LABEL|SHELL|AS)\b/, 'k'], [/\$\{[^}]*\}|\$\w+/, 'v'], [/--?[a-z][\w-]*/, 'm'], [/[\w./:@-]+/, '']]);
addLanguage('text', [], { pairs: '', balance: false, word: /[^\s]/ });

// ---------------------------------------------------------------- what helps you type each language
const tal = ['BRK','INC','POP','NIP','SWP','ROT','DUP','OVR','EQU','NEQ','GTH','LTH','JMP','JCN','JSR','STH','LDZ','STZ','LDR','STR','LDA','STA','DEI','DEO','ADD','SUB','MUL','DIV','AND','ORA','EOR','SFT'];
languageOptions('js', {
  words: ['let', 'const', 'function', 'return', 'if', 'else', 'for', 'while', 'true', 'false', 'null', 'new', 'Math', 'Math.sin', 'Math.cos', 'Math.random', 'Math.floor', 'Math.round', 'Math.abs', 'Math.min', 'Math.max', 'Math.PI', 'Math.pow', 'Math.tanh', 'length', 'push', 'print', 'tone', 'note', 'drum', 'sound', 'mtof', 'document', 'createElement', 'addEventListener', 'textContent', 'console.log'],
  snippets: { for: 'for (let i = 0; i < $; i++) {\n  \n}', fn: 'function $() {\n  \n}', if: 'if ($) {\n  \n}', ife: 'if ($) {\n  \n} else {\n  \n}', arrow: '($) => ' },
  comment: '//', pairs: '()[]{}""\'\'``',
});
languageOptions('python', {
  words: ['def', 'return', 'class', 'import', 'from', 'print', 'range', 'len', 'for', 'while', 'if', 'elif', 'else', 'True', 'False', 'None', 'self', 'append', 'enumerate', 'zip', 'sorted', 'reversed', 'isinstance', 'lambda', 'yield', 'with', 'open', 'try', 'except', 'finally', 'raise', 'assert', 'items', 'values', 'keys', 'join', 'split', 'strip', 'format', '__init__', '__name__', 'dataclass', 'show', 'show.plot', 'show.bars', 'show.matrix', 'show.table', 'show.cells', 'show.film', 'numpy', 'torch'],
  snippets: { def: 'def $():\n    ', for: 'for $ in range():\n    ', if: 'if $:\n    ', class: 'class $:\n    def __init__(self):\n        ', main: 'if __name__ == "__main__":\n    $', try: 'try:\n    $\nexcept ValueError as e:\n    ' },
  comment: '#', pairs: '()[]{}""\'\'', indent: 4, opens: ':',
});
const js = opts.js;
languageOptions('ts', { words: [...js.words, 'interface', 'type', 'readonly', 'string', 'number', 'boolean', 'unknown', 'never', 'keyof', 'Record', 'Partial', 'Pick', 'Omit', 'Promise', 'async', 'await', 'extends', 'implements'], snippets: { ...js.snippets, int: 'interface $ {\n  \n}', type: 'type $ = ' }, comment: '//', pairs: '()[]{}""\'\'``' });
languageOptions('go', { words: ['package', 'import', 'func', 'return', 'range', 'struct', 'interface', 'string', 'error', 'nil', 'append', 'make', 'len', 'fmt', 'fmt.Println', 'fmt.Printf', 'fmt.Sprintf', 'errors.New', 'defer', 'select', 'sync.WaitGroup', 'sync.Mutex'], snippets: { fn: 'func $() {\n\t\n}', for: 'for i := 0; i < $; i++ {\n\t\n}', err: 'if err != nil {\n\treturn $\n}' }, comment: '//', pairs: '()[]{}""``', tab: '\t' });
languageOptions('sh', { comment: '#', pairs: '()[]{}""\'\'', word: /[\w./$-]/, balance: false });
languageOptions('sql', { words: ['SELECT', 'FROM', 'WHERE', 'GROUP BY', 'ORDER BY', 'HAVING', 'LIMIT', 'JOIN', 'LEFT JOIN', 'ON', 'INSERT INTO', 'VALUES', 'UPDATE', 'DELETE FROM', 'CREATE TABLE', 'CREATE INDEX', 'PRIMARY KEY', 'REFERENCES', 'COUNT', 'SUM', 'AVG', 'DISTINCT'], comment: '--', pairs: '()\'\'""' });
languageOptions('yaml', { comment: '#', pairs: '[]{}""\'\'', word: /[\w./-]/, balance: false, opens: ':' });
languageOptions('json', { comment: '//', pairs: '[]{}""' });
languageOptions('docker', { comment: '#', pairs: '[]""', word: /[\w./:-]/, balance: false });
languageOptions('c', {
  words: ['int', 'float', 'double', 'char', 'void', 'unsigned', 'long', 'short', 'const', 'static', 'struct', 'typedef', 'return', 'if', 'else', 'for', 'while', 'switch', 'case', 'break', 'continue', 'sizeof', 'printf', '#include', '#define', 'uint8_t', 'uint16_t', 'uint32_t', 'int16_t', 'int32_t', 'sinf', 'cosf', 'powf', 'fabsf', 'tanhf', 'floorf', 'sound', 'render', 'mtof', 'clampf', 'USE_RENDER', 'SR', 'PI', 'std::', 'auto', 'nullptr'],
  snippets: { for: 'for (int i = 0; i < $; i++) {\n  \n}', if: 'if ($) {\n  \n}', main: 'int main(void)\n{\n  $\n  return 0;\n}', pr: 'printf("$\\n");', inc: '#include "wirewood.h"\n$' },
  comment: '//', pairs: '()[]{}""\'\'',
});
languageOptions('forth', {
  words: ['dup', 'drop', 'swap', 'over', 'rot', 'nip', 'tuck', 'mod', 'emit', 'cr', 'if', 'else', 'then', 'do', 'loop', '+loop', 'begin', 'until', 'while', 'repeat', 'variable', 'constant', 'create', 'allot', 'cells', 'require', 'pebble.fs', 'list:', 'voice', 'every', 'note', 'play', 'bpm', 'ticks'],
  snippets: { def: ': $ ( -- )\n  ;', loop: '$ 0 do\n  i \nloop' },
  comment: '\\', pairs: '()', word: /[^\s]/, balance: false,
});
languageOptions('ps', {
  words: ['moveto', 'lineto', 'rlineto', 'rmoveto', 'curveto', 'stroke', 'fill', 'newpath', 'closepath', 'setgray', 'setrgbcolor', 'setlinewidth', 'def', 'dup', 'exch', 'pop', 'add', 'sub', 'mul', 'div', 'mod', 'repeat', 'for', 'if', 'ifelse', 'showpage', 'findfont', 'scalefont', 'setfont', 'show', 'translate', 'rotate', 'scale', 'gsave', 'grestore', 'sin', 'cos', 'print'],
  snippets: { def: '/$ {\n  \n} def', for: '0 1 $ {\n  \n} for' },
  comment: '%', pairs: '()[]{}', word: /[\w/]/,
});
languageOptions('tal', {
  words: tal.flatMap(o => [o, o + '2', o + 'k', o + '2k', o + 'r', o + '2r', o + '2kr']).concat(['#18', 'DEO', '|0100', '@on-reset', '|00', '@System', '@Console', '@Screen']),
  snippets: { reset: '|0100 @on-reset ( -> )\n  $\n  BRK', print: ';$ print-str' },
  comment: ['(', ')'], pairs: '()[]{}', word: /[^\s()[\]{}]/,
});
languageOptions('asm', { comment: ';', pairs: '()[]', word: /[\w.$#]/, balance: false });


function esc(s) { return s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;'); }

export function paint(text, lang) {
  const rules = langs[lang] || [];
  let out = '', i = 0, plain = '';
  while (i < text.length) {
    let hit = null;
    for (const [re, cls] of rules) { re.lastIndex = i; const m = re.exec(text); if (m && m[0].length) { hit = [m[0], cls]; break; } }
    if (hit && !hit[1]) { plain += hit[0]; i += hit[0].length; }      // a word with no colour, eaten whole
    else if (hit) { out += esc(plain); plain = ''; out += `<span class="t-${hit[1]}">${esc(hit[0])}</span>`; i += hit[0].length; }
    else { plain += text[i]; i++; }
  }
  return out + esc(plain);
}

// ---------------------------------------------------------------- the editor

let charW = 0;
function measure(el) {               // width of one character of the editor's font
  if (charW) return charW;
  const c = document.createElement('canvas').getContext('2d');
  c.font = getComputedStyle(el).font;
  return (charW = c.measureText('0123456789').width / 10 || 8.4);
}
const unitOf = opt => opt.tab || ' '.repeat(opt.indent || 2);      // one step of indent: Python has 4 spaces, Go a tab
const OPEN = { '(': ')', '[': ']', '{': '}' }, CLOSE = { ')': '(', ']': '[', '}': '{' };

/** where the brackets don't add up: [line, message] or null (strings and comments are skipped) */
export function balance(text, lang) {
  const o = opts[lang] || {};
  if (o.balance === false) return null;
  const stack = [];
  let line = 1, i = 0;
  const cm = typeof o.comment === 'string' ? o.comment : null;
  while (i < text.length) {
    const ch = text[i];
    if (ch === '\n') { line++; i++; continue; }
    if (cm && text.startsWith(cm, i) && lang !== 'ps') { while (i < text.length && text[i] !== '\n') i++; continue; }
    if (lang === 'ps' && ch === '(') {                       // a PostScript string: (text), nesting, \ escapes; a % inside is just a %
      let depth = 1, k = i + 1;
      while (k < text.length && depth) { if (text[k] === '\\') k++; else if (text[k] === '(') depth++; else if (text[k] === ')') depth--; else if (text[k] === '\n') line++; k++; }
      if (depth) return [line, 'this ( string is never closed'];
      i = k; continue;
    }
    if (lang === 'ps' && ch === '%') { while (i < text.length && text[i] !== '\n') i++; continue; }
    const cish = o.comment === '//';                              // JavaScript, C, C++ and the languages built on them
    if (cish && text.startsWith('/*', i)) { const e = text.indexOf('*/', i + 2); for (let k = i; k < (e < 0 ? text.length : e + 2); k++) if (text[k] === '\n') line++; i = e < 0 ? text.length : e + 2; continue; }
    if ((ch === '"' || ch === "'" || ch === '`') && cish) {
      let k = i + 1;
      while (k < text.length && text[k] !== ch && !(text[k] === '\n' && ch !== '`')) { if (text[k] === '\\') k++; k++; }
      if (text[k] !== ch) return [line, `this ${ch} isn't closed on its line`];
      i = k + 1; continue;
    }
    if (OPEN[ch]) stack.push([ch, line]);
    else if (CLOSE[ch]) {
      const top = stack.pop();
      if (!top) return [line, `a ${ch} with no ${CLOSE[ch]} before it`];
      if (top[0] !== CLOSE[ch]) return [line, `${ch} closes the ${top[0]} from line ${top[1]}, which wants ${OPEN[top[0]]}`];
    }
    i++;
  }
  if (stack.length) { const [ch, l] = stack[stack.length - 1]; return [l, `this ${ch} is never closed (a ${OPEN[ch]} is missing)`]; }
  return null;
}

/** words to offer for a prefix: the language's, the page's own, and any extra */
function suggest(prefix, lang, text, extra) {
  const o = opts[lang] || {};
  const lower = prefix.toLowerCase();
  const seen = new Set(), out = [];
  const add = (w, kind) => { if (w.length > prefix.length && w.toLowerCase().startsWith(lower) && !seen.has(w)) { seen.add(w); out.push([w, kind]); } };
  for (const t of Object.keys(o.snippets || {})) if (t.toLowerCase().startsWith(lower)) { seen.add('↯' + t); out.push([t, 'snippet']); }
  for (const w of extra || []) add(w, 'word');
  for (const w of o.words || []) add(w, 'word');
  const re = new RegExp(o.word && o.word.source === '[^\\s]' ? '\\S{3,}' : '[A-Za-z_$][\\w$.]{2,}', 'g');
  for (const m of text.matchAll(re)) add(m[0], 'here');
  return out.slice(0, 7);
}

export function editor(el, { value = '', lang = 'js', onRun = null, onChange = null, readOnly = false, wrap = false, words = [] } = {}) {
  const gutter = h('div', { class: 'ed-gutter' });
  const pre = h('pre', { class: 'ed-paint', 'aria-hidden': 'true' });
  const ta = h('textarea', { class: 'ed-text', spellcheck: 'false', autocapitalize: 'off', autocomplete: 'off', autocorrect: 'off', wrap: wrap ? 'soft' : 'off' });
  const marks = h('div', { class: 'ed-marks' });
  const pop = h('div', { class: 'ed-pop' });
  const status = h('div', { class: 'ed-status' });
  const box = h('div', { class: 'ed-outer' },
    h('div', { class: 'ed' + (wrap ? ' wrap' : '') }, gutter, h('div', { class: 'ed-body' }, pre, marks, ta, pop)), status);
  el.replaceChildren(box);
  ta.value = value; ta.readOnly = readOnly;
  let marked = new Map(), choices = [], pick = 0, balanceTimer = 0, warn = null;
  const o = () => opts[lang] || {};
  const unit = () => unitOf(o());

  function refresh() {
    pre.innerHTML = paint(ta.value, lang) + '\n';
    const n = ta.value.split('\n').length;
    let g = '';
    for (let i = 1; i <= n; i++) {
      const bad = marked.has(i) || (warn && warn[0] === i);
      g += `<div class="${bad ? 'bad' : ''}" title="${bad ? esc(marked.get(i) || (warn && warn[1]) || '') : ''}">${i}</div>`;
    }
    gutter.innerHTML = g;
    sync();
  }
  function sync() {
    pre.scrollTop = ta.scrollTop; pre.scrollLeft = ta.scrollLeft; gutter.scrollTop = ta.scrollTop;
    marks.style.transform = `translate(${-ta.scrollLeft}px, ${-ta.scrollTop}px)`;
  }
  const lineH = () => parseFloat(getComputedStyle(ta).lineHeight) || 21;
  const pad = () => parseFloat(getComputedStyle(ta).paddingTop) || 10;
  const padL = () => parseFloat(getComputedStyle(ta).paddingLeft) || 12;
  function where(pos) { const before = ta.value.slice(0, pos); const line = before.split('\n').length; return [line, pos - before.lastIndexOf('\n') - 1]; }

  /** type text in place of from..to (undo keeps working), leaving the cursor `back` characters before its end */
  function put(text, from = ta.selectionStart, to = ta.selectionEnd, back = 0) {
    ta.focus();
    ta.setSelectionRange(from, to);
    if (!document.execCommand || !document.execCommand('insertText', false, text)) {
      ta.setRangeText(text, from, to, 'end'); ta.dispatchEvent(new Event('input'));
    }
    if (back) { const p = ta.selectionStart - back; ta.setSelectionRange(p, p); }
  }
  function lineRange() {                                       // whole lines under the selection
    const v = ta.value, s = ta.selectionStart, e = ta.selectionEnd;
    const a = v.lastIndexOf('\n', s - 1) + 1;
    let b = v.indexOf('\n', e > s && v[e - 1] === '\n' ? e - 1 : e); if (b < 0) b = v.length;
    return [a, b];
  }
  function eachLine(fn) {
    const [a, b] = lineRange(), caret = ta.selectionStart === ta.selectionEnd;
    const lines = ta.value.slice(a, b).split('\n'), out = fn(lines);
    put(out.join('\n'), a, b);
    const end = a + out.join('\n').length;
    if (caret) ta.setSelectionRange(end, end);                  // a cursor stays a cursor (at the end of the line)
    else ta.setSelectionRange(a, end);                           // a selection stays selected, so you can do it again
  }

  // ---- the status line: where you are, and brackets that don't add up
  function showStatus() {
    const [l, c] = where(ta.selectionStart);
    status.replaceChildren(...[h('span', {}, `ln ${l}, col ${c + 1}`), warn ? h('span', { class: 'ed-warn' }, `line ${warn[0]}: ${warn[1]}`) : null,
      h('span', { class: 'ed-keys' }, 'tab completes · ⌘/ comment · ⌘D duplicate · ⌥↑↓ move')].filter(Boolean));
    matchBracket();
  }
  function checkBalance() { warn = balance(ta.value, lang); refresh(); showStatus(); }

  // ---- the bracket next to the cursor and its partner
  let matchEls = [];
  function matchBracket() {
    matchEls.forEach(m => m.remove()); matchEls = [];
    const v = ta.value, p = ta.selectionStart;
    let at = -1;
    if (OPEN[v[p]] || CLOSE[v[p]]) at = p; else if (OPEN[v[p - 1]] || CLOSE[v[p - 1]]) at = p - 1;
    if (at < 0 || ta.selectionStart !== ta.selectionEnd) return;
    const ch = v[at], fwd = !!OPEN[ch], want = fwd ? OPEN[ch] : CLOSE[ch];
    let depth = 0, k = at;
    while (k >= 0 && k < v.length) {
      if (v[k] === ch) depth++; else if (v[k] === want && --depth === 0) break;
      k += fwd ? 1 : -1;
    }
    if (k < 0 || k >= v.length) return;
    const cw = measure(ta), lh = lineH();
    for (const q of [at, k]) {
      const [l, c] = where(q);
      const m = h('div', { class: 'ed-match', style: { left: (padL() + c * cw) + 'px', top: (pad() + (l - 1) * lh) + 'px', width: cw + 'px', height: lh + 'px' } });
      marks.append(m); matchEls.push(m);
    }
  }

  // ---- completions
  function currentWord() {
    const v = ta.value, p = ta.selectionStart, wc = o().word || /[\w$.]/;
    let a = p; while (a > 0 && wc.test(v[a - 1])) a--;
    return [v.slice(a, p), a];
  }
  function closePop() { pop.style.display = 'none'; choices = []; }
  function openPop() {
    if (ta.selectionStart !== ta.selectionEnd) return closePop();
    const [w, a] = currentWord();
    if (w.length < 2) return closePop();
    choices = suggest(w, lang, ta.value.slice(0, a) + ta.value.slice(ta.selectionStart), words);
    if (!choices.length) return closePop();
    pick = 0;
    const [l, c] = where(a), cw = measure(ta), lh = lineH();
    pop.style.left = Math.max(0, padL() + c * cw - ta.scrollLeft) + 'px';
    pop.style.top = (pad() + l * lh - ta.scrollTop + 2) + 'px';
    pop.style.display = 'block';
    drawPop();
  }
  function drawPop() {
    pop.replaceChildren(...choices.map(([w, kind], k) => h('div', { class: 'ed-choice' + (k === pick ? ' on' : ''),
      onmousedown: e => { e.preventDefault(); pick = k; accept(); } }, kind === 'snippet' ? '↯ ' : '', w,
      h('span', { class: 'ed-kind' }, kind === 'snippet' ? 'shape' : kind === 'here' ? 'yours' : ''))));
  }
  function accept() {
    const [w, a] = currentWord(), [text, kind] = choices[pick];
    closePop();
    if (kind === 'snippet') return expand(text, a);
    put(text, a, ta.selectionStart);
  }
  function expand(trigger, a) {                                 // a snippet: keep the indent, land on $
    const ind = (ta.value.slice(ta.value.lastIndexOf('\n', a - 1) + 1, a).match(/^\s*/) || [''])[0];
    let body = o().snippets[trigger].replace(/\n/g, '\n' + ind);
    const at = body.indexOf('$'); body = body.replace('$', '');
    put(body, a, ta.selectionStart, at < 0 ? 0 : body.length - at);
  }

  ta.addEventListener('input', () => {
    marked.clear(); marks.replaceChildren(); matchEls = [];
    refresh(); onChange && onChange(ta.value);
    clearTimeout(balanceTimer); balanceTimer = setTimeout(checkBalance, 500);
    openPop(); showStatus();
  });
  ta.addEventListener('scroll', () => { sync(); closePop(); });
  ta.addEventListener('blur', () => setTimeout(closePop, 150));
  ['click', 'keyup'].forEach(ev => ta.addEventListener(ev, showStatus));

  ta.addEventListener('keydown', e => {
    const cmd = e.metaKey || e.ctrlKey, v = ta.value, s = ta.selectionStart, t = ta.selectionEnd;
    // the completion list has the keys while it's open
    if (pop.style.display === 'block' && choices.length) {
      if (e.key === 'ArrowDown') { e.preventDefault(); pick = (pick + 1) % choices.length; return drawPop(); }
      if (e.key === 'ArrowUp') { e.preventDefault(); pick = (pick + choices.length - 1) % choices.length; return drawPop(); }
      if (e.key === 'Tab') { e.preventDefault(); return accept(); }
      if (e.key === 'Escape') { e.preventDefault(); return closePop(); }
    }
    if (cmd && e.key === 'Enter') { e.preventDefault(); closePop(); onRun && onRun(); return; }
    if (readOnly) return;
    if (cmd && e.key === '/') {                                  // comment / uncomment the lines
      e.preventDefault();
      const c = o().comment || '//';
      return eachLine(lines => {
        const real = lines.filter(x => x.trim());
        if (Array.isArray(c)) {
          const all = real.every(x => x.trim().startsWith(c[0]) && x.trim().endsWith(c[1]));
          return lines.map(x => !x.trim() ? x : all ? x.replace(c[0] + ' ', '').replace(c[0], '').replace(new RegExp(' ?\\' + c[1] + '\\s*$'), '') : x.replace(/^(\s*)/, `$1${c[0]} `) + ` ${c[1]}`);
        }
        const all = real.length && real.every(x => x.trim().startsWith(c));
        return lines.map(x => !x.trim() ? x : all ? x.replace(c + ' ', '').replace(c, '') : x.replace(/^(\s*)/, `$1${c} `));
      });
    }
    if (cmd && (e.key === 'd' || e.key === 'D')) {               // duplicate the line (or the selection)
      e.preventDefault();
      const [a, b] = lineRange(), line = v.slice(a, b);
      const wholeLines = s === a && (t === b || t === b + 1);
      if (s !== t && !wholeLines) return put(v.slice(s, t) + v.slice(s, t), s, t);
      put(line + '\n' + line, a, b); const p = b + 1 + (s - a); ta.setSelectionRange(p, p); return;
    }
    if (e.altKey && (e.key === 'ArrowUp' || e.key === 'ArrowDown')) {   // move lines up or down
      e.preventDefault();
      const [a, b] = lineRange(), up = e.key === 'ArrowUp';
      if (up && a === 0) return; if (!up && b >= v.length) return;
      const block = v.slice(a, b);
      if (up) { const pa = v.lastIndexOf('\n', a - 2) + 1; put(block + '\n' + v.slice(pa, a - 1), pa, b); ta.setSelectionRange(pa + (s - a), pa + (t - a)); }
      else { let nb = v.indexOf('\n', b + 1); if (nb < 0) nb = v.length; const next = v.slice(b + 1, nb); put(next + '\n' + block, a, nb); const sh = next.length + 1; ta.setSelectionRange(s + sh, t + sh); }
      return;
    }
    if ((cmd && e.key === ']') || (cmd && e.key === '[') || (e.key === 'Tab' && s !== t && v.slice(s, t).includes('\n')) || (e.key === 'Tab' && e.shiftKey)) {
      e.preventDefault();                                        // indent / outdent the lines
      const out = (cmd && e.key === '[') || e.shiftKey;
      return eachLine(lines => lines.map(x => out ? x.replace(o().tab === '\t' ? /^(\t| {1,4})/ : new RegExp(`^ {1,${o().indent || 2}}`), '') : unit() + x));
    }
    if (e.key === 'Tab') {
      e.preventDefault();
      const [w, a] = currentWord();
      if (w && (o().snippets || {})[w]) return expand(w, a);      // a snippet's trigger + Tab
      return put(unit());
    }
    if (e.key === 'Enter' && !cmd) {                             // keep the indent; between { } open a line
      e.preventDefault(); closePop();
      const line = v.slice(v.lastIndexOf('\n', s - 1) + 1, s), ind = (line.match(/^\s*/) || [''])[0];
      if (OPEN[v[s - 1]] && v[s] === OPEN[v[s - 1]] && v[s - 1] === '{') return put('\n' + ind + unit() + '\n' + ind, s, t, ind.length + 1);
      return put('\n' + ind + (v[s - 1] === '{' || (o().opens && o().opens.includes(v[s - 1])) ? unit() : ''), s, t);
    }
    if (e.key === 'Backspace' && s === t && s > 0) {             // ( | ) -> delete both
      const pr = v[s - 1], nx = v[s], pairs = o().pairs || '';
      for (let k = 0; k < pairs.length; k += 2) if (pairs[k] === pr && pairs[k + 1] === nx) { e.preventDefault(); return put('', s - 1, s + 1); }
    }
    if (e.key.length === 1 && !cmd && !e.altKey) {
      const pairs = o().pairs || '', k = pairs.indexOf(e.key);
      if (k < 0) return;
      const isOpen = k % 2 === 0, other = isOpen ? pairs[k + 1] : pairs[k - 1], quote = e.key === other;
      // typing a closer that's already there: step over it
      if ((!isOpen || quote) && v[s] === e.key && s === t) { e.preventDefault(); ta.setSelectionRange(s + 1, s + 1); return; }
      if (isOpen) {
        if (s !== t) { e.preventDefault(); put(e.key + v.slice(s, t) + other, s, t); return; }   // wrap the selection
        const next = v[s] || '', prev = v[s - 1] || '';
        if (/[\w$]/.test(next)) return;                          // before a word: just the one
        if (quote && /[\w$\\]/.test(prev)) return;               // it's an apostrophe, or escaped
        e.preventDefault(); put(e.key + other, s, t, 1);
      }
    }
  });
  refresh(); showStatus(); checkBalance();
  return {
    el: box,
    get value() { return ta.value; },
    set value(v) { ta.value = v; marked.clear(); marks.replaceChildren(); refresh(); checkBalance(); },
    set lang(l) { lang = l; refresh(); checkBalance(); },
    focus() { ta.focus(); },
    /** underline a line (1-based) and say why */
    mark(line, msg) {
      marked.set(line, msg || '');
      marks.append(h('div', { class: 'ed-mark', style: { top: (pad() + (line - 1) * lineH()) + 'px', height: lineH() + 'px' }, title: msg || '' }));
      refresh();
    },
    clear() { marked.clear(); marks.replaceChildren(); refresh(); },
    textarea: ta,
  };
}
