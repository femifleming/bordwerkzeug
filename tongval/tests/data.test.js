// Course data + voice cache checks (node, no app needed):  node tests/data.test.js
//  1. the data files follow web/data/SCHEMA.md and nothing is missing (42 lessons, Lesson 0, 17 sounds, 15 stories)
//  2. every string the app can speak is in tools/extract-strings.js' list (so render-voice.sh renders it)
//  3. every such string has a clip (+ word timings) in every rendered voice of the cache
const fs = require('fs'), path = require('path'), crypto = require('crypto'), cp = require('child_process');
const root = path.join(__dirname, '..'), dir = path.join(root, 'web/data');
const window = {};
for (const n of fs.readdirSync(dir).filter(n => n.endsWith('.js')).sort()) new Function('window', fs.readFileSync(path.join(dir, n), 'utf8'))(window);
const C = window.COURSE.slice().sort((a, b) => a.n - b.n), L0 = window.LESSON0, STORIES = window.STORIES, SOUNDS = window.SOUNDS;
let fails = 0, passes = 0;
const ok = (c, name, extra) => { if (c) passes++; else { fails++; console.log('FAIL  ' + name + (extra !== undefined ? '  — ' + (typeof extra === 'string' ? extra : JSON.stringify(extra)).slice(0, 600) : '')); } };

/* 1. structure */
ok(C.length === 42, '42 lessons', C.length); ok(STORIES.length === 15, '15 stories', STORIES.length); ok(SOUNDS.length === 17, '17 sounds', SOUNDS.length); ok(L0.parts.length === 3, 'Lesson 0 has 3 parts');
const BLOK = n => Math.ceil(n / 6);
C.forEach((u, i) => {
  const t = `lesson ${u.n}`;
  ok(u.n === i + 1 && u.id === 'u' + String(u.n).padStart(2, '0'), `${t}: number and id`, u.id);
  ok(u.blok === BLOK(u.n), `${t}: block`, u.blok); ok(/^(A0|A1|A2|B1)$/.test(u.level), `${t}: level`, u.level);
  for (const k of ['title', 'en', 'intro', 'culture']) ok(typeof u[k] === 'string' && u[k].trim(), `${t}: ${k}`);
  ok(u.words.length >= 14 && u.words.length <= 18, `${t}: 14–18 words`, u.words.length);
  ok(u.sentences.length >= 8 && u.sentences.length <= 10, `${t}: 8–10 sentences`, u.sentences.length);
  ok(u.dialog.length >= 6 && u.dialog.length <= 10, `${t}: 6–10 dialogue lines`, u.dialog.length);
  ok(u.grammar && u.grammar.title && u.grammar.body.length && u.grammar.body.every(p => p.trim()), `${t}: grammar text`);
  ok(!u.grammar.table || u.grammar.table.every(r => Array.isArray(r) && r.length >= 2 && r.every(c => typeof c === 'string')), `${t}: grammar table shape`);
  ok(!u.grammar.table || u.grammar.table.every(r => r.every(c => (c.match(/\{/g) || []).length === (c.match(/\}/g) || []).length)), `${t}: braces in the table are balanced`);
  ok(u.words.every(w => w.nl && w.en && w.nl === w.nl.trim()), `${t}: words have nl + en`);
  ok(u.sentences.every(s => s.nl && s.en && (!s.alt || s.alt.every(a => a && a.trim()))), `${t}: sentences have nl + en`);
  ok(u.sentences.every(s => { const n = s.nl.split(/\s+/).length; return n >= 2 && n <= 14; }), `${t}: sentence length`, u.sentences.map(s => s.nl.split(/\s+/).length));
  ok(u.dialog.every(l => /^[AB]$/.test(l.s) && l.nl && l.en), `${t}: dialogue lines have speaker + nl + en`);
  ok(u.dialog.some(l => l.s === 'A') && u.dialog.filter(l => l.s === 'B').length >= 2, `${t}: both speakers talk`);
  ok(new Set(u.words.map(w => w.nl + '|' + w.en)).size === u.words.length, `${t}: no word twice`);
  ok(new Set(u.sentences.map(s => s.nl)).size === u.sentences.length, `${t}: no sentence twice`);
  // a word-picking exercise needs three other answers that differ
  ok(new Set(u.words.map(w => w.en)).size >= 4 && new Set(u.words.map(w => w.nl)).size >= 4, `${t}: enough different words for multiple choice`);
  ok(![...u.words.map(w => w.nl), ...u.sentences.map(s => s.nl), ...u.dialog.map(l => l.nl)].some(x => /["“”{}*_<>]/.test(x)), `${t}: no quotes or markup inside Dutch strings`);
});
const sk = new Set(); for (const u of C) for (const s of u.sentences) { ok(!sk.has(s.nl), 'no sentence in two lessons', s.nl); sk.add(s.nl); }
STORIES.forEach(s => {
  const t = `story ${s.id}`;
  ok(s.id && s.title && s.en && /^(A0|A1|A2|B1)$/.test(s.level) && s.after >= 1 && s.after <= C.length, `${t}: header`);
  ok(s.lines.length >= 10 && s.lines.length <= 20 && s.lines.every(l => l.nl && l.en), `${t}: 10–20 lines with translation`, s.lines.length);
  const norm = w => w.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/[’‘`´]/g, "'").replace(/[^a-z0-9' ]+/g, ' ').replace(/(^|\s)'/g, '$1').replace(/'(\s|$)/g, '$1').trim();
  const words = s.lines.flatMap(l => l.nl.split(/\s+/)), g = s.gloss || {};
  // names of people and places need no translation: capitalised in the middle of a sentence somewhere in the story
  const names = new Set(); s.lines.forEach(l => l.nl.split(/\s+/).forEach((x, i, a) => { if (i && !/[.!?:…]$/.test(a[i - 1]) && /^[A-Z]/.test(x)) names.add(x.replace(/[.,!?;:]/g, '')); }));
  const miss = [...new Set(words.map(w => w.replace(/[.,!?;:]/g, '')).filter(w => !names.has(w) && !(g[norm(w)] || g[w.toLowerCase()])))];
  ok(miss.length <= 2, `${t}: tap-to-translate covers every word (names aside)`, miss);
});
ok(new Set(STORIES.map(s => s.id)).size === STORIES.length, 'story ids are unique');
SOUNDS.forEach(s => {
  ok(s.id && s.sound && s.ipa && s.name && s.desc && s.tip, `sound ${s.id}: texts`);
  ok(s.words.length >= 5 && s.words.every(w => w.nl && w.en), `sound ${s.id}: at least 5 words`, s.words.length);
  ok(s.pairs.length >= 3 && s.pairs.every(p => p.length === 2 && p[0] !== p[1]), `sound ${s.id}: at least 3 minimal pairs`, s.pairs.length);
});
L0.parts.forEach(p => {
  ok(p.id && p.title && p.en && p.cards.length >= 5, `lesson 0 ${p.id}: cards`);
  ok(p.cards.every(c => c.spell && c.ipa && c.how && c.words.length >= 3 && c.words.every(w => w.length === 2 && w[0] && w[1])), `lesson 0 ${p.id}: every card has a description and three words`);
  ok(p.rule && p.rule.title && p.rule.body.length, `lesson 0 ${p.id}: rule`); ok(p.pairs.length >= 4 && p.pairs.every(x => x.length === 2), `lesson 0 ${p.id}: ear-test pairs`);
});

/* 2. everything the app can say (same tokenising as web/app.js) */
const A = new Map(), B = new Map();
// what the app actually says: '/' is spoken as a pause (Speech.speak in web/app.js)
const add = (s, src, m = A) => { if (typeof s === 'string' && s.trim()) { s = s.replace(/\s*\/\s*/g, ', ').replace(/\s+/g, ' ').trim(); if (!m.has(s)) m.set(s, src); } };
const PROPER = new Set();
for (const u of C) {
  const mid = t => t.split(/\s+/).forEach((x, i, a) => { const c = x.replace(/[.,!?;:]/g, ''); if (i && !/[.!?:…]$/.test(a[i - 1]) && /^[A-Z]/.test(c)) PROPER.add(c); });
  for (const s of u.sentences) { mid(s.nl); (s.alt || []).forEach(mid); } for (const l of u.dialog) mid(l.nl);
  for (const w of u.words) w.nl.split(/\s+/).forEach(t => { if (/^[A-Z]/.test(t)) PROPER.add(t.replace(/[.,!?;:]/g, '')); });
}
const clean = t => t.replace(/[.,!?;:]+$/g, '').replace(/^[“"(]+|[”")]+$/g, '');
const tokOf = s => s.split(/\s+/).map(clean).filter(Boolean).map((t, i) => i === 0 && !PROPER.has(t) && t !== 'Ik' ? t.charAt(0).toLowerCase() + t.slice(1) : (i === 0 && t === 'Ik' ? 'ik' : t));
const cellSay = c => { const t = String(c).replace(/\{[^}]*\}/g, ' ').replace(/[()]/g, '').replace(/\s+/g, ' ').trim(); return /[\p{L}\p{N}]/u.test(t) ? t : ''; };
['Goedenacht!', 'Goedemorgen!', 'Goedemiddag!', 'Goedenavond!', 'Hallo! Zullen we Nederlands oefenen?', 'Dit is mijn tempo.'].forEach(s => add(s, 'ui'));
add('Hoi! Ik ben de tweede stem.', 'ui', B); add(L0.title, 'lesson 0 title');
for (const u of C) {
  add(u.title, u.id + ' title'); u.words.forEach(w => add(w.nl, u.id + ' word'));
  u.sentences.forEach(s => { for (const x of [s.nl, ...(s.alt || [])]) { add(x, u.id + ' sentence'); tokOf(x).forEach(t => add(t, u.id + ' tile')); } });
  u.dialog.forEach(l => add(l.nl, u.id + ' dialogue ' + l.s, l.s === 'B' ? B : A));
  (u.grammar.table || []).forEach(r => r.forEach(c => add(cellSay(c), u.id + ' grammar cell')));
}
for (const s of STORIES) s.lines.forEach(l => { add(l.nl, s.id + ' line'); l.nl.split(/\s+/).filter(Boolean).forEach(w => add(w.replace(/[.,!?;:]/g, ''), s.id + ' word')); });
for (const s of SOUNDS) { s.words.forEach(w => add(w.nl, 'sound ' + s.id)); s.pairs.forEach(p => p.forEach(x => add(x, 'sound ' + s.id + ' pair'))); }
for (const p of L0.parts) { p.cards.forEach(c => c.words.forEach(([nl]) => add(nl, 'lesson 0 ' + p.id))); (p.rule.examples || []).forEach(e => e.forEach(x => add(x, 'lesson 0 rule'))); p.pairs.forEach(e => e.forEach(x => add(x, 'lesson 0 pair'))); }
const key = s => crypto.createHash('sha1').update(s.replace(/\s+/g, ' ').trim().toLowerCase(), 'utf8').digest('hex');
const all = new Map([...A, ...B]);
// the Mac runs it as JXA (as tools/render-voice.sh does); elsewhere node runs the same file
const extract = (...a) => process.platform === 'darwin' ? cp.execFileSync('osascript', ['-l', 'JavaScript', path.join(root, 'tools/extract-strings.js'), ...a], { encoding: 'utf8', maxBuffer: 1 << 26 })
  : cp.execFileSync(process.execPath, [path.join(root, 'tools/extract-strings.js'), ...a], { encoding: 'utf8', maxBuffer: 1 << 26 });
const extracted = new Set(extract(dir).split('\n').filter(Boolean).map(key));
const notExtracted = [...all].filter(([t]) => !extracted.has(key(t)));
ok(!notExtracted.length, 'tools/extract-strings.js lists every string the app can speak', notExtracted.slice(0, 20));
const dialogKeys = new Set(extract(dir, 'dialog').split('\n').filter(Boolean).map(key));
ok([...B.keys()].every(t => dialogKeys.has(key(t))), '--dialog lists everything speaker B says');

/* 3. the cache on this Mac */
// (CI has no rendered voices: TONGVAL_TEST_NO_CACHE=1 skips this part, with a note)
if (process.env.TONGVAL_TEST_NO_CACHE) console.log('voice cache: not checked (TONGVAL_TEST_NO_CACHE)');
else {
const cache = process.env.TONGVAL_VOICE || path.join(process.env.HOME, 'Library/Application Support/Tongval/voice');
const voices = fs.existsSync(cache) ? fs.readdirSync(cache).filter(n => /^(voxtral|chatterbox|xtts|piper)-/.test(n)) : [];
ok(voices.includes('voxtral-nl_female') && voices.includes('voxtral-nl_male'), 'the two Voxtral voices are rendered', voices);
ok(voices.some(v => v.startsWith('piper-')), 'a Piper voice is rendered as fallback', voices);
// Length check, the same rule as tools/render_cache.py: a clip of a speech-LLM engine is measured against the Piper
// clip of the same string (Piper never rambles). A string the engine could not say properly has NO clip and is listed
// in <voice>/_skipped.json — the app then speaks it with the next voice, which therefore has to have it.
const info = (v, t) => { try { return JSON.parse(fs.readFileSync(path.join(cache, v, key(t) + '.json'), 'utf8')); } catch (e) { return null; } };
const pipers = voices.filter(v => v.startsWith('piper-')).sort((a, b) => (b.includes('nl_NL') ? 1 : 0) - (a.includes('nl_NL') ? 1 : 0));
const ref = t => { for (const p of pipers) { const j = info(p, t); if (j && j.dur > 0) return j.dur; } return null; };
const report = [];
for (const v of [...pipers, ...voices.filter(v => !v.startsWith('piper-'))]) {
  const files = new Set(fs.readdirSync(path.join(cache, v))), piper = v.startsWith('piper-');
  let skipped = {}; try { skipped = JSON.parse(fs.readFileSync(path.join(cache, v, '_skipped.json'), 'utf8')); } catch (e) { }
  const miss = [], noTimes = [], bad = [], stale = [], uncovered = []; let dur = 0, n = 0;
  for (const [t] of all) {
    const k = key(t);
    if (skipped[k]) {
      if (files.has(k + '.m4a')) stale.push(t);
      if (!pipers.some(p => fs.existsSync(path.join(cache, p, k + '.m4a')))) uncovered.push(t);
      continue;
    }
    if (!files.has(k + '.m4a')) { miss.push(t); continue; }
    if (!files.has(k + '.json')) { noTimes.push(t); continue; }
    n++;
    const size = fs.statSync(path.join(cache, v, k + '.m4a')).size, j = info(v, t), d = j && j.dur, r = piper ? null : ref(t);
    const lo = r ? Math.max(0.16, 0.3 * r) : 0.12, hi = r ? r * 2.2 + 0.4 : 1.4 + 0.6 * t.length;
    if (size < 1000 || !(d >= lo) || d > hi || !Array.isArray(j.words) || j.words.length !== t.split(/\s+/).filter(Boolean).length) bad.push(`${t} (${size} B, ${d} s${r ? ', Piper ' + r + ' s' : ''})`); else dur += d;
  }
  ok(!miss.length, `${v}: a clip for every one of the ${all.size} strings (or an entry in _skipped.json)`, { missing: miss.length, first: miss.slice(0, 8) });
  ok(!noTimes.length, `${v}: word timings for every clip`, noTimes.slice(0, 5));
  ok(!bad.length, `${v}: no empty, cut-off or rambling clips`, { bad: bad.length, first: bad.slice(0, 10) });
  ok(!stale.length && !uncovered.length, `${v}: skipped strings have no clip here and a Piper clip to fall back on`, { stale, uncovered });
  const nSkip = [...all].filter(([t]) => skipped[key(t)]).length;
  ok(nSkip <= all.size * 0.01, `${v}: at most 1% of the strings are left to the next voice`, nSkip);
  if (v === 'voxtral-nl_male') ok(![...B.keys()].some(t => skipped[key(t)]), 'voxtral-nl_male says every line of speaker B itself', [...B.keys()].filter(t => skipped[key(t)]));
  if (v === 'voxtral-nl_female') ok(![...A.keys()].filter(t => /\s/.test(t)).some(t => skipped[key(t)]), 'voxtral-nl_female says every sentence itself', [...A.keys()].filter(t => /\s/.test(t) && skipped[key(t)]));
  report.push(`${v}: ${n}/${all.size} strings, ${(dur / 60).toFixed(1)} min of speech` + (nSkip ? `, ${nSkip} left to the next voice: ${[...all].filter(([t]) => skipped[key(t)]).map(([t]) => JSON.stringify(t)).join(' ')}` : ''));
}
console.log(report.join('\n'));
}
console.log(`data + voice cache: ${passes} passed, ${fails} failed  (${all.size} speakable strings: ${A.size} voice A, ${B.size} voice B)`);
process.exit(fails ? 1 : 0);
