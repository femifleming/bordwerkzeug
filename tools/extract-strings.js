#!/usr/bin/env osascript -l JavaScript
// Prints every Dutch string Tongval can speak (one per line): words, sentences, dialog lines,
// grammar-table cells, story lines, sound-lab words/pairs, lesson-0 words/examples, lesson titles,
// greetings, fixed UI sentences, and every single word token (sentence-builder tiles, story tap-words).
// Usage: osascript -l JavaScript tools/extract-strings.js web/data [lessons|dialog]
//    or: node tools/extract-strings.js web/data [lessons|dialog]   (the same list, off the Mac)
//   lessons = units_*.js + lesson0.js only (no stories/sound lab); dialog = dialog lines only (what speaker B says)
const NODE = typeof ObjC === 'undefined';
if (!NODE) ObjC.import('Foundation');
function run(argv) {
  const dir = argv[0] || 'web/data'; const mode = argv[1] || 'all'; const lessonsOnly = mode === 'lessons' || mode === 'dialog';
  const read = p => NODE ? require('fs').readFileSync(p, 'utf8') : ObjC.unwrap($.NSString.stringWithContentsOfFileEncodingError($(p), $.NSUTF8StringEncoding, null));
  const names = (NODE ? require('fs').readdirSync(dir) : ObjC.unwrap($.NSFileManager.defaultManager.contentsOfDirectoryAtPathError($(dir), null)).map(ObjC.unwrap)).filter(n => n.endsWith('.js') && (!lessonsOnly || /^units_|^lesson0/.test(n))).sort();
  const window = {}; const out = new Set();
  // grammar-table cells: the Dutch only — {English notes} are shown but never spoken (same rule as cellSay in web/app.js)
  const cellSay = c => { const t = String(c).replace(/\{[^}]*\}/g, ' ').replace(/[()]/g, '').replace(/\s*\/\s*/g, ', ').replace(/\s+/g, ' ').trim(); return /[\p{L}\p{N}]/u.test(t) ? t : ''; };
  const add = s => { if (typeof s !== 'string') return; s = s.replace(/\s*\/\s*/g, ', ').replace(/\s+/g, ' ').trim();   // '/' is spoken as a pause (as Speech.speak in web/app.js)
  if (s) out.add(s); };
  for (const n of names) { try { (new Function('window', read(dir + '/' + n)))(window); } catch (e) { (NODE ? console.error : console.log)('skip ' + n + ': ' + e); } }
  const walk = (o, key) => {
    if (o == null) return;
    if (typeof o === 'string') { if (key === 'nl' || key === 'say') add(o); return; }
    if (Array.isArray(o)) {
      if (key === 'alt' || key === 'pairs' || key === 'examples' || key === 'words' || key === 'table') {
        const flat = o.flat(2); if (flat.every(x => typeof x === 'string')) { if (key === 'words') o.forEach(w => Array.isArray(w) && add(w[0])); else flat.forEach(x => add(key === 'table' ? cellSay(x) : x)); return; }
      }
      o.forEach(x => walk(x, key)); return;
    }
    if (typeof o === 'object') for (const k in o) walk(o[k], k);
  };
  if (mode === 'dialog') { (window.COURSE || []).forEach(u => (u.dialog || []).forEach(l => add(l.nl))); add('Hoi! Ik ben de tweede stem.'); return [...out].join('\n'); }
  walk(window.COURSE, ''); walk(window.STORIES, ''); walk(window.SOUNDS, ''); walk(window.LESSON0, '');
  ['Hallo! Zullen we Nederlands oefenen?', 'Hoi! Ik ben de tweede stem.', 'Dit is mijn tempo.'].forEach(add);
  // spoken by the ▶ buttons next to headings: the greeting on Vandaag, every lesson title, the Lesson 0 title
  ['Goedenacht!', 'Goedemorgen!', 'Goedemiddag!', 'Goedenavond!'].forEach(add);
  (window.COURSE || []).forEach(u => add(u.title)); if (window.LESSON0) add(window.LESSON0.title);
  // single word tokens (same tokenisation as the app: strip punctuation, keep apostrophes)
  for (const s of [...out]) for (const t of s.split(/\s+/)) { const w = t.replace(/^[^\p{L}\p{N}']+|[^\p{L}\p{N}']+$/gu, ''); if (w && w !== s) add(w); }
  return [...out].join('\n');
}
if (typeof ObjC === 'undefined' && typeof require === 'function') process.stdout.write(run(process.argv.slice(2)) + '\n');
