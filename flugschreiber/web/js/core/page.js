// Turns the HTML of a web page into plain text a person can read: headings, list items and table rows on their own
// lines, without the menus, banners and footers around them. No DOM: a small tolerant reader that goes through the
// page once, so a page of a few megabytes stays quick and runs the same in node.

const NAMED = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ', ensp: ' ', emsp: ' ', thinsp: ' ', hairsp: ' ', shy: '', zwnj: '', zwj: '', zwsp: '', lrm: '', rlm: '',
  ndash: '–', mdash: '—', horbar: '―', lsquo: '‘', rsquo: '’', sbquo: '‚', ldquo: '“', rdquo: '”', bdquo: '„', laquo: '«', raquo: '»', lsaquo: '‹', rsaquo: '›',
  hellip: '…', bull: '•', middot: '·', copy: '©', reg: '®', trade: '™', deg: '°', euro: '€', pound: '£', yen: '¥', cent: '¢', curren: '¤', sect: '§', para: '¶',
  times: '×', divide: '÷', plusmn: '±', minus: '−', frac12: '½', frac14: '¼', frac34: '¾', sup1: '¹', sup2: '²', sup3: '³', ordf: 'ª', ordm: 'º', micro: 'µ', not: '¬',
  iexcl: '¡', iquest: '¿', larr: '←', rarr: '→', uarr: '↑', darr: '↓', harr: '↔', check: '✓', dagger: '†', Dagger: '‡', prime: '′', Prime: '″', permil: '‰', infin: '∞', asymp: '≈', ne: '≠', le: '≤', ge: '≥',
  szlig: 'ß', oslash: 'ø', Oslash: 'Ø', aelig: 'æ', AElig: 'Æ', oelig: 'œ', OElig: 'Œ', eth: 'ð', ETH: 'Ð', thorn: 'þ', THORN: 'Þ', lstrok: 'ł', Lstrok: 'Ł', inodot: 'ı',
  colon: ':', comma: ',', period: '.', lpar: '(', rpar: ')', excl: '!', quest: '?', sol: '/', num: '#', dollar: '$', percnt: '%', ast: '*', plus: '+', equals: '=', commat: '@', lowbar: '_', hyphen: '‐', dash: '‐', semi: ';', NewLine: '\n', Tab: ' ' };
const ACCENTS = { grave: '\u0300', acute: '\u0301', circ: '\u0302', tilde: '\u0303', uml: '\u0308', ring: '\u030A', cedil: '\u0327', caron: '\u030C', breve: '\u0306', macr: '\u0304', ogon: '\u0328', dot: '\u0307', dblac: '\u030B' };
// numbers 128 to 159 mean the Windows letters, as in every browser
const WIN = { 128: '€', 130: '‚', 131: 'ƒ', 132: '„', 133: '…', 134: '†', 135: '‡', 136: 'ˆ', 137: '‰', 138: 'Š', 139: '‹', 140: 'Œ', 142: 'Ž', 145: '‘', 146: '’', 147: '“', 148: '”', 149: '•', 150: '–', 151: '—', 152: '˜', 153: '™', 154: 'š', 155: '›', 156: 'œ', 158: 'ž', 159: 'Ÿ' };

export function decodeEntities(s) {
  if (!s.includes('&')) return s;
  return s.replace(/&(?:#(\d{1,7})|#[xX]([0-9a-fA-F]{1,6})|([A-Za-z][A-Za-z0-9]{1,24}));?/g, (all, dec, hex, name) => {
    if (name) {
      if (Object.hasOwn(NAMED, name)) return all.endsWith(';') || /^(amp|lt|gt|quot|nbsp|copy|reg)$/.test(name) ? NAMED[name] : all;
      const m = /^([A-Za-z])(grave|acute|circ|tilde|uml|ring|cedil|caron|breve|macr|ogon|dot|dblac)$/.exec(name);
      return m && all.endsWith(';') ? (m[1] + ACCENTS[m[2]]).normalize('NFC') : all;
    }
    const n = dec ? parseInt(dec, 10) : parseInt(hex, 16);
    if (WIN[n]) return WIN[n];
    if (!n || n > 0x10ffff || (n >= 0xd800 && n < 0xe000)) return '';
    return n === 160 ? ' ' : String.fromCodePoint(n);
  });
}

// ---- reading the tags into a light tree ----------------------------------------------------------------------
const VOID = new Set(['area', 'base', 'br', 'col', 'embed', 'hr', 'img', 'input', 'link', 'meta', 'param', 'source', 'track', 'wbr']);
const RAW = new Set(['script', 'style', 'textarea', 'title', 'xmp', 'iframe', 'noembed', 'noframes']);
const SKIP = new Set(['script', 'style', 'noscript', 'template', 'svg', 'math', 'iframe', 'object', 'embed', 'canvas', 'audio', 'video', 'picture', 'map', 'head', 'title', 'nav', 'footer', 'select', 'datalist', 'option', 'optgroup',
  'textarea', 'input', 'progress', 'meter', 'del', 's', 'strike', 'noembed', 'noframes', 'dialog']);
const BLOCK = new Set(['address', 'article', 'aside', 'blockquote', 'body', 'caption', 'center', 'dd', 'details', 'div', 'dl', 'dt', 'fieldset', 'figcaption', 'figure', 'form', 'h1', 'h2', 'h3', 'h4', 'h5', 'h6', 'header', 'hgroup', 'hr',
  'html', 'legend', 'li', 'main', 'menu', 'ol', 'p', 'pre', 'section', 'summary', 'table', 'tbody', 'td', 'tfoot', 'th', 'thead', 'tr', 'ul', 'button', 'label']);
// a new one of these ends an open one of those, as browsers do when the closing tag is left out
const ENDS = { li: ['li'], dt: ['dt', 'dd'], dd: ['dt', 'dd'], tr: ['tr', 'td', 'th'], td: ['td', 'th'], th: ['td', 'th'], tbody: ['tr', 'td', 'th', 'thead', 'tbody'], tfoot: ['tr', 'td', 'th', 'tbody'], option: ['option'] };
const SCOPE = { li: ['ul', 'ol', 'menu'], dt: ['dl'], dd: ['dl'], tr: ['table'], td: ['table', 'tr'], th: ['table', 'tr'], tbody: ['table'], tfoot: ['table'], option: ['select', 'datalist'] };
const ENDS_P = new Set(['address', 'article', 'aside', 'blockquote', 'div', 'dl', 'fieldset', 'figure', 'footer', 'form', 'h1', 'h2', 'h3', 'h4', 'h5', 'h6', 'header', 'hr', 'main', 'nav', 'ol', 'p', 'pre', 'section', 'table', 'ul']);

const ATTR = /[\s/]*([^\s=>/"']+)(?:\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s"'>]+)))?|["'=]/y;
function attributes(src) {
  const out = {};
  ATTR.lastIndex = 0;
  for (let n = 0, m; n < 200 && ATTR.lastIndex < src.length && (m = ATTR.exec(src)); n++) {
    if (m[1]) { const k = m[1].toLowerCase(); if (!Object.hasOwn(out, k)) out[k] = m[2] ?? m[3] ?? m[4] ?? ''; }
  }
  return out;
}

function parse(html) {
  const root = { tag: '#root', at: {}, kids: [], up: null };
  let cur = root, i = 0;
  const open = {};                                   // how many of each tag are open, so a stray end tag costs nothing
  const lastQuote = { '"': html.lastIndexOf('"'), "'": html.lastIndexOf("'") };
  const lastGt = html.lastIndexOf('>'), lastComment = html.lastIndexOf('-->');
  const text = (s) => { if (s) cur.kids.push(s); };
  const pop = () => { open[cur.tag]--; cur = cur.up; };
  const closeTo = (tag) => { while (cur !== root) { const t = cur.tag; pop(); if (t === tag) return; } };
  while (i < html.length) {
    const lt = html.indexOf('<', i);
    if (lt < 0) { text(html.slice(i)); break; }
    if (lt > i) text(html.slice(i, lt));
    const c = html.charCodeAt(lt + 1);
    if (html.startsWith('<!--', lt)) { const e = lt + 2 <= lastComment ? html.indexOf('-->', lt + 2) : -1; i = e < 0 ? lt + 4 : e + 3; continue; }
    if (c === 33 || c === 63) { if (lt > lastGt) break; i = html.indexOf('>', lt) + 1; continue; }        // <!doctype, <?xml
    const end = c === 47;
    const first = html.charCodeAt(end ? lt + 2 : lt + 1) | 32;
    if (first < 97 || first > 122) { text('<'); i = lt + 1; continue; }                                   // "< 500 words"
    if (lt > lastGt) break;
    let j = lt + 1;
    for (;;) {                                                                                            // the end of the tag; a > inside quotes is not it
      const ch = html[j];
      if (ch === undefined) { j = html.indexOf('>', lt); break; }
      if (ch === '>') break;
      if ((ch === '"' || ch === "'") && html[j - 1].trim() !== '' && html[j - 1] !== '=') { j++; continue; }
      if (ch === '"' || ch === "'") { if (j >= lastQuote[ch]) { j = html.indexOf('>', lt); break; } j = html.indexOf(ch, j + 1) + 1; continue; }
      j++;
    }
    const inner = html.slice(lt + (end ? 2 : 1), j);
    const tag = /^[a-zA-Z][^\s/>]*/.exec(inner)[0].toLowerCase();
    i = j + 1;
    if (end) {
      if (open[tag] > 0) closeTo(tag);
      else if (tag === 'p' || tag === 'br') cur.kids.push({ tag: 'br', at: {}, kids: [], up: cur });
      continue;
    }
    if (ENDS_P.has(tag) && open.p > 0 && cur.tag === 'p') pop();
    if (ENDS[tag]) {
      let n = cur, hit = null;
      for (let k = 0; n !== root && k < 40 && !SCOPE[tag].includes(n.tag); k++, n = n.up) if (ENDS[tag].includes(n.tag)) hit = n;
      if (hit) while (cur !== hit.up) pop();
    }
    const node = { tag, at: inner.length > tag.length ? attributes(inner.slice(tag.length)) : {}, kids: [], up: cur };
    cur.kids.push(node);
    if (RAW.has(tag)) {
      const re = new RegExp(`</${tag}(?=[\\s>/])`, 'gi'); re.lastIndex = i;
      const m = re.exec(html);
      const stop = m ? m.index : tag === 'title' || tag === 'textarea' ? i : html.length;
      node.kids.push(html.slice(i, stop));
      const gt = m ? html.indexOf('>', stop) : -1;
      i = m ? (gt < 0 ? html.length : gt + 1) : stop;
      continue;
    }
    if (VOID.has(tag) || (inner.endsWith('/') && (tag === 'svg' || tag === 'path' || tag === 'use'))) continue;
    open[tag] = (open[tag] || 0) + 1;
    cur = node;
  }
  return root;
}

// every node once, children first or parents first, without recursion: broken pages can be thousands of levels deep
function walk(root, enter) {
  const stack = [root];
  while (stack.length) {
    const n = stack.pop();
    if (typeof n === 'string') continue;
    if (enter(n) === false) continue;
    for (let k = n.kids.length - 1; k >= 0; k--) stack.push(n.kids[k]);
  }
}
const nodesIn = (root) => { const all = []; walk(root, (n) => { all.push(n); }); return all; };

// the words of a node on one line
function inline(node, max = 4000) {
  let s = '';
  const stack = [node];
  while (stack.length && s.length < max) {
    const n = stack.pop();
    if (typeof n === 'string') { s += n; continue; }
    if (n !== node && (n.tag === 'script' || n.tag === 'style' || n.tag === 'svg' || n.tag === 'noscript')) continue;
    if (BLOCK.has(n.tag) || n.tag === 'br') s += ' ';
    for (let k = n.kids.length - 1; k >= 0; k--) stack.push(n.kids[k]);
  }
  return decodeEntities(s).replace(/\s+/g, ' ').trim();
}

// ---- what is not the page itself ------------------------------------------------------------------------------
const CHROME = /(^|[\s_-])(cookies?|cookiebar|cookie-?(banner|consent|notice|law|bar|popup)|consent|gdpr|ccpa|onetrust|cookiebot|cky|iubenda|cmplz|skip-?(link|to|nav)|skiplink|breadcrumbs?|breadcrumb|share|sharing|social|social-?(share|links|media|icons)|addtoany|a2a_kit|addthis|sharedaddy|nav|navbar|navigation|main-?menu|site-?menu|mobile-?menu|menu-?(item|toggle|main|primary|mobile|overlay)|offcanvas|off-canvas|sr-only|screen-reader-text|visually-hidden|site-?footer|colophon|newsletter|mailing-?list|mc_embed_signup|search-?form|searchform|pagination|pager|related|related-?(posts|content|news|items)|jp-relatedposts|recent-?posts|comments?-?(area|list|form)|popup|modal-?newsletter|language-?switcher|lang-?switch)(?=$|[\s_-])/i;
const ROLES = new Set(['navigation', 'contentinfo', 'search', 'menu', 'menubar', 'dialog', 'alertdialog', 'banner']);

function measure(root) {
  const all = nodesIn(root);
  for (let k = all.length - 1; k >= 0; k--) {          // children come after their parents, so backwards adds up
    const n = all[k];
    n.len = 0; n.links = 0; n.core = n.tag === 'main' || n.tag === 'article' || n.tag === 'h1';
    if (SKIP.has(n.tag) && n.tag !== 'nav' && n.tag !== 'footer') continue;
    for (const c of n.kids) {
      if (typeof c === 'string') { n.len += c.trim().length; continue; }
      n.len += c.len; n.links += c.tag === 'a' ? c.len : c.links; n.core ||= c.core;
    }
  }
  return all;
}

function isChrome(n, total) {
  const { tag, at } = n;
  if (tag === 'body' || tag === 'html' || tag === 'main' || tag === '#root') return false;
  if (tag === 'footer') return n.len < total * 0.5 && !(n.up && n.up.tag === 'blockquote');
  if (tag === 'nav') return !(n.core && n.len > total * 0.5);
  if (at['aria-hidden'] === 'true' && n.len <= 40) return true;
  if (at.role && ROLES.has(at.role.toLowerCase()) && !(n.core && n.len > 200) && n.len < total * 0.5) return true;
  if (tag === 'header' && n.links > n.len * 0.5 && !n.core) return true;
  const names = (at.class || '') + ' ' + (at.id || '');
  if (names.length > 1 && !n.core && n.len < Math.max(400, total * 0.3) && CHROME.test(names.length > 600 ? names.slice(0, 600) : names)) return !dateInside(n);
  // a list that is nothing but links, inside the head of the page
  if ((tag === 'ul' || tag === 'ol') && n.links >= n.len * 0.9 && n.len && inHeader(n)) return true;
  return false;
}
function inHeader(n) { for (let p = n.up, k = 0; p && k < 30; p = p.up, k++) { if (p.tag === 'main' || p.tag === 'article') return false; if (p.tag === 'header') return true; } return false; }
// a box with a class like "share" or "nav" that holds the word deadline is worth keeping, unless it is a list of other calls
function dateInside(n) { return n.len < 1500 && n.links < n.len * 0.5 && /\bdeadline\b/i.test(inline(n)) && !/related|recent/i.test((n.at.class || '') + (n.at.id || '')); }

// addresses some sites scramble against robots (the page itself unscrambles them for every reader)
function unscramble(hex) {
  if (!/^([0-9a-f]{2}){4,120}$/i.test(hex || '')) return '';
  const key = parseInt(hex.slice(0, 2), 16);
  let s = '';
  for (let i = 2; i < hex.length; i += 2) s += String.fromCharCode(parseInt(hex.slice(i, i + 2), 16) ^ key);
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(s) ? s : '';
}
const mailOf = (href) => { const m = /^\s*mailto:([^?\s]+@[^?\s]+)/i.exec(href || ''); if (!m) return ''; try { return decodeURIComponent(m[1]); } catch (e) { return m[1]; } };

// ---- the text --------------------------------------------------------------------------------------------------
function render(root, strict, total) {
  const lines = [];
  let line = '';
  const flushTo = (out) => { const t = decodeEntities(line).replace(/[\s\u00a0\u200b\u200e\u200f\u2060\ufeff]+/g, ' ').trim(); if (t) out.push(t); line = ''; };
  const emit = (node, out) => {
    // [node or string, phase]: phase 1 = after the children
    const stack = [[node, 0, null]];
    while (stack.length) {
      const [n, phase, keep] = stack.pop();
      if (typeof n === 'string') { line += n; continue; }
      const { tag } = n;
      if (phase) {
        const start = out.length;
        flushTo(out);
        if (keep.head) {
          const txt = out.splice(keep.from).join(' ').trim();
          if (txt && !/^[#*-]+$/.test(txt)) out.push('', '#'.repeat(keep.head) + ' ' + txt.replace(/^#+\s*/, ''));
        } else if (keep.item && out.length > keep.from && !/^(- |#|\d+[.)] )/.test(out[keep.from])) out[keep.from] = '- ' + out[keep.from].replace(/^[•·▪◦–—*-]\s*/, '');
        else if (keep.gap && out.length > start - 1 && out.length && out[out.length - 1] !== '') out.push('');
        continue;
      }
      if (tag === 'br') { flushTo(out); continue; }
      if (tag === 'hr') { flushTo(out); out.push(''); continue; }
      if (tag === 'wbr') continue;
      if (SKIP.has(tag) && ((tag !== 'nav' && tag !== 'footer') || strict)) { if (tag !== 'footer' && tag !== 'nav') continue; if (isChrome(n, total)) continue; }
      else if (strict && isChrome(n, total)) continue;
      if (tag === 'img') continue;
      if (n.at['data-cfemail']) { const m = unscramble(n.at['data-cfemail']); if (m) { line += ' ' + m + ' '; continue; } }
      if (tag === 'tr') { flushTo(out); row(n, out); continue; }
      if (tag === 'button' && !n.at['aria-expanded'] && !n.at['aria-controls'] && !/^(h[1-6]|summary|dt)$/.test(n.up ? n.up.tag : '')) continue;
      if (tag === 'a' && n.at.href) {
        const m = mailOf(n.at.href);
        if (m) { const t = inline(n); line += t.includes('@') || t.includes('[email') ? (t.includes('[email') ? m : t) : `${t} (${m})`; continue; }
      }
      if (!BLOCK.has(tag)) { for (let k = n.kids.length - 1; k >= 0; k--) stack.push([n.kids[k], 0, null]); if (tag === 'span' && /\b(label|title|date)\b/i.test(n.at.class || '')) line += ' '; continue; }
      flushTo(out);
      const h = /^h([1-6])$/.exec(tag);
      const role = !h && n.at.role === 'heading' ? 2 : 0;
      const info = { from: out.length, head: h ? Math.min(3, +h[1]) : role, item: tag === 'li', gap: ['p', 'table', 'section', 'ul', 'ol', 'dl', 'blockquote'].includes(tag) };
      stack.push([n, 1, info]);
      for (let k = n.kids.length - 1; k >= 0; k--) stack.push([n.kids[k], 0, null]);
    }
    flushTo(out);
  };
  // a row of a table is one line, unless its cells hold whole passages (tables used for layout)
  let depth = 0;
  const row = (tr, out) => {
    const cells = tr.kids.filter((k) => typeof k !== 'string' && !(strict && isChrome(k, total)));
    if (depth > 20) { out.push(inline(tr)); return; }
    depth++;
    const parts = cells.map((c) => { const own = []; emit(c, own); return own.filter(Boolean); });
    depth--;
    if (parts.every((p) => p.length <= 2 && p.join(' ').length < 300)) { const t = parts.map((p) => p.join(' ').replace(/^#+\s*/, '')).filter(Boolean).join(' | '); if (t) out.push(t); }
    else for (const p of parts) out.push(...p, '');
  };
  emit(root, lines);
  return tidy(lines);
}

function tidy(lines) {
  const out = [];
  for (const raw of lines) {
    const l = raw.replace(/^-- ?/, '– ');                     // "-- " would be a note to yourself in this app
    if (/^[\s\-|>•·*–—:/]+$/.test(l) && l) continue;           // left-over bullets and arrows
    if (!l) { if (out.length && out[out.length - 1] !== '') out.push(''); continue; }
    if (out.length && out[out.length - 1] === l) continue;     // the same line twice in a row (menus for phones)
    out.push(l);
  }
  while (out.length && !out[out.length - 1]) out.pop();
  return out.join('\n');
}

function textOf(root) {
  measure(root);
  const total = root.len;
  let body = root;
  // one <main> that holds most of what is there is the page; the rest is what every page of the site repeats
  const mains = nodesIn(root).filter((n) => n.tag === 'main' || (n.at.role || '').toLowerCase() === 'main');
  if (mains.length === 1 && mains[0].len > 500 && mains[0].len > total * 0.35) body = mains[0];
  const strict = render(body, true, total);
  if (strict.length >= 200) return strict;
  // almost nothing left: the page is built in an unusual way, so take everything that can be read
  const loose = render(root, false, total);
  return loose.length > strict.length * 2 ? loose : strict;
}

export function htmlToText(html) {
  return textOf(parse(String(html || '')));
}

// ---- what the page says about itself --------------------------------------------------------------------------
const flat = (x, out = [], depth = 0) => {
  if (!x || typeof x !== 'object' || depth > 6 || out.length > 200) return out;
  if (Array.isArray(x)) { for (const y of x) flat(y, out, depth + 1); return out; }
  if (x['@graph']) flat(x['@graph'], out, depth + 1);
  if (x['@type']) out.push(x);
  return out;
};
const readJson = (s) => {
  const t = s.trim().replace(/^<!--|-->$/g, '').replace(/^\s*\/\/\s*<!\[CDATA\[|\/\/\s*\]\]>\s*$/g, '').replace(/;\s*$/, '');
  try { return JSON.parse(t); } catch (e) { try { return JSON.parse(t.replace(/[\n\r\t]+/g, ' ')); } catch (e2) { return null; } }
};
const str = (x) => (typeof x === 'string' ? decodeEntities(x).replace(/\s+/g, ' ').trim() : '');
export const domainOf = (url) => { const m = /^https?:\/\/(?:[^/@]*@)?([^/:?#]+)/i.exec(url || ''); return m ? m[1].toLowerCase().replace(/^www\d?\./, '') : ''; };

// words that name a button or a menu, not a programme
export const MENU_WORDS = /^(home|homepage|menu|search|apply|apply now|apply here|how to apply|about|about us|news|events?|open calls?|calls?|opportunit(y|ies)|residenc(y|ies)|residency program(me)?s?|fellowships?|grants?|programs?|programmes?|awards?|prizes?|commissions?|application|applications?|application guidelines|guidelines|overview|welcome|untitled|index|artists?|artists?,? apply|for artists|details|info|information|contact|donate|log ?in|sign in|register|submit|submissions?|page|main navigation|navigation|just a moment.*|access denied|attention required.*|not found|page not found|error|404.*|403.*)$/i;
const PROGRAMME = /residen|fellow|grant|award|prize|commission|open call|call for|program|programme|scholarship|bursary|festival|biennial|biennale|triennial|competition|lab\b|workshop|stipend/i;
const norm = (s) => s.toLowerCase().normalize('NFKD').replace(/[^\p{L}\p{N}]+/gu, '');

// "Harbor Light Residency | Harbor Arts" -> without the part that is the name of the site
export function withoutSite(title, site, url = '') {
  const parts = title.split(/\s+[|–—·•»«:/-]\s+|\s*\|\s*/).map((s) => s.trim()).filter(Boolean);
  if (parts.length < 2) return title.trim();
  const s = norm(site || ''), d = norm(domainOf(url).split('.').slice(0, -1).join('') || '');
  const isSite = (p) => { const n = norm(p); return !!n && (n === s || (d.length > 3 && n === d)); };
  let a = 0, b = parts.length;
  while (b - a > 1 && isSite(parts[b - 1])) b--;
  while (b - a > 1 && isSite(parts[a])) a++;
  if (a === 0 && b === parts.length) return title.trim();
  // cut out of the title itself, so what separates the parts that stay is kept as it was
  const from = title.indexOf(parts[a]), last = parts[b - 1];
  return title.slice(from, title.indexOf(last, from) + last.length).trim();
}

export function readPage({ html = '', text = '', url = '' } = {}) {
  const src = String(html || '');
  if (!src.trim()) {
    const t = String(text || '').replace(/\r/g, '').trim();
    const first = t.split('\n').map((l) => l.replace(/^#+\s*/, '').trim()).find((l) => l && l.length > 3 && !MENU_WORDS.test(l)) || '';
    return { title: first.slice(0, 140), site: '', description: '', text: t, url, structured: [], emails: [] };
  }
  const root = parse(src);
  const meta = {}, structured = [], h1 = [], emails = [];
  let titleTag = '', named = '';
  const all = nodesIn(root);
  for (const n of all) {
    if (n.tag === 'meta') { const k = (n.at.property || n.at.name || n.at.itemprop || '').toLowerCase(); if (k && n.at.content && !meta[k]) meta[k] = str(n.at.content); }
    else if (n.tag === 'title' && !titleTag && !(n.up && n.up.tag === 'svg')) titleTag = str(n.kids.join(''));
    else if (n.tag === 'script' && /ld\+json/i.test(n.at.type || '')) flat(readJson(n.kids.join('')), structured);
    else if (n.tag === 'h1') { const t = inline(n, 400); if (!t) continue; if (/site-?(?:title|name)|\blogo\b/i.test(n.at.class || '')) named ||= t; else h1.push(t); }
    else if (n.at['data-cfemail']) emails.push(unscramble(n.at['data-cfemail']));
    else if (n.tag === 'a' && n.at.href) { emails.push(mailOf(n.at.href)); const m = /\/cdn-cgi\/l\/email-protection#([0-9a-f]+)/i.exec(n.at.href); if (m) emails.push(unscramble(m[1])); }
  }
  const types = (o) => [].concat(o['@type'] || []).map(String);
  const ofType = (re) => structured.filter((o) => types(o).some((t) => re.test(t)));
  const body = textOf(root);
  const titles = [meta['og:title'], meta['twitter:title'], titleTag].filter(Boolean);

  // the site: what it calls itself, else the part the title repeats, else nothing (the domain is for the reader to judge)
  const dom = domainOf(url);
  let site = meta['og:site_name'] || meta['application-name'] || '';
  if (site && site === meta['og:title'] && PROGRAMME.test(site)) site = '';        // the name of the page, put in the wrong place
  if (!site) site = str((ofType(/^WebSite$/)[0] || {}).name);
  if (!site && named.length < 80) site = named;
  if (!site && titleTag) {
    const parts = titleTag.split(/\s+[|–—·•»«-]\s+|\s*\|\s*/).map((s) => s.trim()).filter(Boolean);
    if (parts.length > 1) {
      const d = norm(dom.split('.').slice(0, -1).join(''));
      const looks = (p) => { const n = norm(p); return n.length > 2 && d.length > 2 && (d.includes(n) || n.includes(d) || p.split(/[\s-]+/).filter((w) => /^[A-Z0-9]/.test(w)).map((w) => w[0].toLowerCase()).join('') === d); };
      const other = [...h1, meta['og:title'] || ''].map(norm);
      const last = parts[parts.length - 1];
      site = [...parts].sort((a, b) => a.length - b.length).find(looks) || (!PROGRAMME.test(last) && other.some((o) => o && !o.includes(norm(last)) && norm(titleTag).startsWith(o)) ? last : '') || (last.length <= 60 && !PROGRAMME.test(last) ? last : '');
    }
  }

  // the title: the candidate that names a programme and is not a word from the menu
  const cand = [];
  const add = (t, base) => { const c = withoutSite(t, site, url); if (c) cand.push({ t: c, score: base + (PROGRAMME.test(c) ? 3 : 0) - (MENU_WORDS.test(c) ? 8 : 0) - (norm(c) === norm(site) ? 5 : 0) - (c.length > 160 ? 4 : 0) - (/[.!?]$/.test(c) && !PROGRAMME.test(c) ? 2 : 0) }); };
  const tt = norm(titleTag);
  h1.slice(0, 6).forEach((t, i) => add(t, 3 - Math.min(i, 2) * 0.5 + (norm(t).length > 3 && tt.startsWith(norm(t)) ? 2.6 : 0)));      // the heading the title begins with
  for (const o of ofType(/Event|Grant|JobPosting|Course|EducationalOccupationalProgram/)) if (str(o.name || o.title)) add(str(o.name || o.title), 3.2);
  titles.forEach((t, i) => add(t, 2.4 - i * 0.1));
  cand.sort((a, b) => b.score - a.score);
  let title = cand.length ? cand[0].t : '';
  // two headings can both be about the programme; when one is a longer way to say the other, the longer one is the name
  if (title) { const longer = cand.find((c) => c.score >= cand[0].score - 1.2 && c.t.length > title.length && c.t.length < 120 && norm(c.t).includes(norm(title))); if (longer && title.split(' ').length < 3) title = longer.t; }

  return { title: title || site || '', site, description: meta['og:description'] || meta.description || meta['twitter:description'] || '', text: body || String(text || '').trim(), url, structured,
    emails: [...new Set(emails.filter(Boolean))] };
}
