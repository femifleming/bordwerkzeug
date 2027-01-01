// The app's own proofreader, on top of the Mac's spelling and grammar checker: grammar slips the system misses,
// punctuation and spacing, and the style habits that weaken an application (hedges, filler, passive voice,
// worn art-world phrases, the same word too close together, sentences that run on).
// Every issue is { start, len, kind, rule, message, fixes[] }. A fix of '' means "delete it".
import { rx } from './rx.js';
import { sentences, words, countWords, isComment, STOP } from './text.js';

export const KINDS = ['spelling', 'grammar', 'punctuation', 'repeat', 'style', 'jargon', 'long'];
const PRIORITY = { spelling: 0, grammar: 1, punctuation: 2, repeat: 3, style: 4, jargon: 5, long: 6 };

export function matchCase(src, repl) {
  if (!repl) return repl;
  if (src.length > 1 && src === src.toUpperCase() && /\p{L}/u.test(src)) return repl.toUpperCase();
  if (/^\p{Lu}/u.test(src)) return repl[0].toUpperCase() + repl.slice(1);
  return repl;
}

// ---- grammar: phrases ---------------------------------------------------------------------------------------
// [pattern, replacement (with $1…) or null, message]
const GRAMMAR = [
  [/\b(could|should|would|must|might)\s+of\b/gi, '$1 have', 'after a modal verb it is “have”, not “of”'],
  [/\balot\b/gi, 'a lot', '“a lot” is two words'],
  [/\bthough\s+and\s+(investigation|exploration|examination|through|with|by)\b/gi, 'through and $1', 'probably “through” (by way of); “though” means “however”'],
  [/\bthough\s+(sonic|architectural|sound|spatial|ritual|deep listening|listening|improvisation|performance|vibration)\s+(and|as|design|practice|acts?|experience)\b/gi, 'through $1 $2', 'probably “through” (by way of); “though” means “however”'],
  [/\b(explor\w+|investigat\w+|examin\w+|express\w*|mov\w+|pass\w*|filter\w*|listen\w*|process\w*|pull\w*|run\w*|rout\w+|travel\w*|told|heard|seen|felt|understood|reconsidered) though\s+(the|a|an|my|sound|sonic|space|wood|speakers?|performance|listening|ritual)\b/gi, '$1 through $2', 'probably “through” (by way of); “though” means “however”'],
  [/\b(sound|sounds|signal|signals|air|voice|voices|vibration|noise|listening|feedback|electricity|current) though\s+(the|a|an|my|speakers?|space|wood|water|walls?|bodies)\b/gi, '$1 through $2', 'probably “through” (by way of); “though” means “however”'],
  [/\bon\s+(its|their|my|our|his|her|your)\s+on\b/gi, 'on $1 own', '“on its own”'],
  [/\bpreference\s+practice\b/gi, 'performance practice', 'probably “performance practice”'],
  [/\byour\s+(welcome|going to|not|gonna)\b/gi, "you're $1", '“you are” is “you’re”'],
  [/\bits\s+(a|an|been|not|the only|going|important|also|about|clear|possible|just)\b/gi, "it's $1", '“it is / it has” is “it’s”'],
  [/\bit['’]s\s+(own|way)\b/gi, 'its $1', 'the possessive is “its”, without an apostrophe'],
  [/\btheir\s+(is|are|was|were)\b/gi, 'there $1', '“there is / there are”'],
  [/\bthere\s+(own|work|practice)\b/gi, 'their $1', 'the possessive is “their”'],
  [/\b(more|less|better|worse|rather|other|greater|larger|smaller|higher|lower|fewer|longer|older|bigger)\s+then\b/gi, '$1 than', 'a comparison takes “than”'],
  [/\bto\s+loose\b/gi, 'to lose', '“lose” (misplace, not win); “loose” is the opposite of tight'],
  [/\b(an?|the|its|their|no|any|big|huge|positive|negative|lasting)\s+affect\b/gi, '$1 effect', 'the noun is “effect”; “affect” is the verb'],
  [/\bwho['’]s\s+(work|practice|art|name|research)\b/gi, 'whose $1', 'the possessive is “whose”'],
  [/\bper\s+say\b/gi, 'per se', 'the phrase is “per se”'],
  [/\bfor all intensive purposes\b/gi, 'for all intents and purposes', 'the phrase is “for all intents and purposes”'],
  [/\bsuppose\s+to\b/gi, 'supposed to', '“supposed to”'],
  [/\b(I|we|they|he|she|you)\s+use\s+to\b/g, '$1 used to', '“used to” for something that was once true'],
  [/\bpeak(ed)?\s+my\s+interest\b/gi, 'piqued my interest', 'interest is “piqued”'],
  [/\birregardless\b/gi, 'regardless', '“regardless” already means it'],
  [/\bin\s+regards\s+to\b/gi, 'regarding', '“regarding” or “in regard to”'],
  [/\bless\s+(people|artists|works|pieces|applications|students|participants|projects|words|days|hours)\b/gi, 'fewer $1', 'things you can count take “fewer”'],
  [/\bcomprised\s+of\b/gi, 'composed of', '“composed of” (the whole comprises the parts)'],
  [/\bI\s+(is|has|does)\b/g, (m, v) => 'I ' + ({ is: 'am', has: 'have', does: 'do' })[v], 'the verb does not agree with “I”'],
  [/\b(they|we|you)\s+(was|is|has|does|doesn['’]t)\b/gi, (m, s, v) => s + ' ' + ({ was: 'were', is: 'are', has: 'have', does: 'do', "doesn't": "don't", 'doesn’t': 'don’t' })[v.toLowerCase()], 'the verb does not agree with its subject'],
  [/(^|[.!?]\s+)(He|She|It)\s+(have|do|are|were|don['’]t)\b/gm, (m, p, s, v) => p + s + ' ' + ({ have: 'has', do: 'does', are: 'is', were: 'was', "don't": "doesn't", 'don’t': 'doesn’t' })[v], 'the verb does not agree with its subject', 1],
  [/(^|[\s(“"])i(?=[\s'’,;:!?]|$)/gm, (m, p) => p + 'I', 'the pronoun “I” is always a capital', 1],
];

// ---- style: phrases -----------------------------------------------------------------------------------------
const STYLE = [
  [/\b(very|really|quite|basically|actually|literally|simply|truly|extremely|incredibly)\b/gi, '', 'intensifier: the sentence is usually stronger without it'],
  [/\bin order to\b/gi, 'to', 'wordy: “to” says the same'],
  [/\bdue to the fact that\b/gi, 'because', 'wordy: “because”'],
  [/\bat this point in time\b/gi, 'now', 'wordy: “now”'],
  [/\ba (large |great |wide )?number of\b/gi, 'many', 'wordy: “many”, or better, the number'],
  [/\ba wide variety of\b/gi, 'many', 'wordy: “many”'],
  [/\butili[sz]e(s|d)?\b/gi, (m, e) => 'use' + (e || ''), '“use” is plainer'],
  [/\butili[sz]ing\b/gi, 'using', '“using” is plainer'],
  [/\bin the event that\b/gi, 'if', 'wordy: “if”'],
  [/\b(is|are|am) able to\b/gi, 'can', 'wordy: “can”'],
  [/\b(has|have) the ability to\b/gi, 'can', 'wordy: “can”'],
  [/\bit is important to note that\s*/gi, '', 'throat-clearing: start with the point'],
  [/\bprior to\b/gi, 'before', '“before” is plainer'],
  [/\bsubsequent to\b/gi, 'after', '“after” is plainer'],
  [/\bin close proximity to\b/gi, 'near', 'wordy: “near”'],
  [/\bfor the purpose of\b/gi, 'for', 'wordy: “for” or “to”'],
  [/\bwhether or not\b/gi, 'whether', 'wordy: “whether”'],
  [/\beach and every\b/gi, 'every', 'wordy: “every”'],
  [/\bfirst and foremost\b/gi, 'first', 'wordy: “first”'],
  [/\bwith regards? to\b/gi, 'about', 'wordy: “about”'],
  [/\bthe fact that\b/gi, null, 'wordy: can the sentence do without “the fact that”?'],
  [/\bI (think|believe|feel) (that|like)\b/gi, '', 'hedge: it is your application, so say it straight'],
  [/\b(sort of|kind of)\b/gi, '', 'hedge: say the thing itself'],
  [/\bhopefully\b/gi, null, 'hedge: a panel funds plans, not hopes'],
  [/\b(will|would)\s+(try|attempt|hope)\s+to\b/gi, '$1', 'hedge: say what you will do'],
  [/\bI hope to\b/g, 'I will', 'hedge: say what you will do'],
  [/\b(seeks?|aims?|attempts?|strives?|tries)\s+to\b/gi, null, 'say what the work does, not what it tries to do'],
];

const JARGON = [
  /\b(at|explor\w+|examin\w+) the intersections? of\b/gi, /\binterrogat(es?|ing|ed)\b/gi, /\bliminal(ity)?\b/gi, /\bproblemati[sz]\w+\b/gi,
  /\bblur(s|ring|red)? the (boundar(y|ies)|lines?)\b/gi, /\bpush(es|ing|ed)? the (boundar(y|ies)|envelope)\b/gi, /\bthe human condition\b/gi,
  /\bjuxtapos\w+\b/gi, /\bunpack(s|ing|ed)?\b/gi, /\bin dialogue with\b/gi, /\bnotions? of\b/gi, /\bpassionate about\b/gi,
  /\bpassion for\b/gi, /\bunique(ly)?\b/gi, /\binnovative\b/gi, /\bcutting[- ]edge\b/gi, /\bthink(ing)? outside the box\b/gi,
  /\bsynerg\w+\b/gi, /\bleverag(e|es|ing|ed)\b/gi, /\bimpactful\b/gi, /\bever since I can remember\b/gi, /\bfrom a young age\b/gi,
  /\bsince (childhood|I was a child)\b/gi, /\bI have always been\b/gi, /\bspeaks? to\b/gi, /\bthought[- ]provoking\b/gi,
];

const PARTICIPLES = 'made|done|seen|taken|given|shown|built|held|written|chosen|found|sent|told|brought|kept|led|lost|paid|put|read|run|said|sold|taught|thought|understood|won|grown|driven|begun|broken|spoken|stolen|worn|torn|hung|heard|felt|met|bought|caught|cut|hit|spent|laid|woven|sewn|cast|shot|sung|struck|bound';
const NOT_PASSIVE = new Set(('interested based located born concerned supposed used called named known titled entitled dedicated committed related involved ' +
  'excited pleased thrilled honored honoured delighted inspired trained educated rooted informed engaged married tired experienced needed ' +
  'required expected allowed situated scheduled limited focused focussed motivated determined prepared qualified advanced aged talented ' +
  'gifted skilled complicated detailed finished bed red shed sacred naked wicked hundred indeed embed wed need seed feed speed breed bleed ' +
  'exceed proceed succeed agreed').split(' '));
const DOUBLE_OK = new Set(['had', 'that', 'bye', 'so', 'no', 'ha', 'blah', 'can', 'pom', 'yo', 'cha', 'bang', 'knock', 'hear', 'now', 'tsk', 'wow', 'there', 'night', 'la', 'da', 'na']);

// does the word start with a vowel sound? (an hour, a university, an MFA, a UK visa, an 8-week stay)
const SPOKEN = new Set(['NASA', 'NATO', 'UNESCO', 'UNICEF', 'FIFA', 'RISD', 'MoMA', 'MOMA', 'LACMA', 'SAIC', 'NYFA', 'MASS', 'LED']);
export function vowelSound(word) {
  if (/^\d/.test(word)) {
    const n = word.match(/^\d+/)[0];
    return n[0] === '8' || n === '11' || n === '18' || /^11\d{3}$/.test(n) || /^18\d{3}$/.test(n);
  }
  const bare = word.replace(/['’-].*$/, '');
  if (bare.length <= 5 && bare === bare.toUpperCase() && /^[A-Z]+$/.test(bare) && !SPOKEN.has(bare) && (bare.length > 1 || word.length === 1)) {
    if (bare.length >= 2 || word.length === 1) return 'AEFHILMNORSX'.includes(bare[0]);   // spelled out letter by letter
  }
  const w = word.toLowerCase();
  if (/^(hour|honest|honor|honour|heir)/.test(w)) return true;
  if (/^(uni(?!n|m|de)|use|usu|uti|ute|ura|uro|eu|one(?![a-z]*ir)|once|ubiq|ukulele|unanim|ewe)/.test(w)) return false;
  return /^[aeiou]/.test(w);
}

// Words of the field this app is written for (sound, performance, installation, residencies) that a general dictionary marks as slips.
export const FIELD = new Set(('acousmatic acousmatics acousmonium afrofuturism afrofuturist afropessimism afrosonic afrosurrealism afrosurrealist ambisonic ambisonics binaural ' +
  'cyberfeminism cyberfeminist daxophone daxophones diy eurorack livecode livecoding makerspace woodshop multichannel octophonic quadraphonic racialized sonification sonify sonifying ' +
  'spatialization spatialized spatializer granulator granular resynthesis vocoder wavetable wavefolder microsound glitch algorave soundwalk soundwalks soundscape soundscapes soundsystem ' +
  'supercollider tidalcycles puredata maxmsp orca teletype monome norns buchla serge moog korg tascam zoom ableton reaper bandcamp soundcloud instagram ' +
  'submittable slideroom fillout künstlerdorf schöppingen münsterland omi moca risd timara ircam grm stroom rewire ctm unsound mutek ' +
  'oliveros xenakis stockhausen eshun kodwo moten glissant mbembe hartman wynter crenshaw kimberlé combahee sun ra coltrane ' +
  'intermedia transdisciplinary multidisciplinary interdisciplinarity situatedness embodiedness worldbuilding worlding decolonial posthuman posthumanism technoculture').split(/\s+/));

export function skipRanges(text) {
  const out = [];
  for (const m of text.matchAll(/\b(?:https?:\/\/|www\.)\S+|\b[\w.+-]+@[\w-]+\.[\w.-]+|\[\[[^\]\n]*\]\]|\b[\w-]+\.(?:com|org|net|edu|io|art|nl|de|uk|fr|eu|gov|info|co)\b\S*/gi)) out.push([m.index, m.index + m[0].length]);
  // file names, handles, identifiers and the debris of web addresses are not prose
  for (const m of text.matchAll(rx(String.raw`\S+\.(?:pdf|jpe?g|png|webp|gif|tiff?|heic|wav|aiff?|flac|mp3|mp4|m4a|mov|docx?|pages|rtf|txt|zip|html?|orca|scd|maxpat|amxd)\b|(?<![\w@])@\w[\w.]*|\S*\w_\S*|\b(?=[A-Za-z]*\d)(?=\d*[A-Za-z])[A-Za-z\d-]{7,}\b|[?&]?\b\w+=\S+|&?amp;\S*|\b\p{L}+…`, 'giu'))) out.push([m.index, m.index + m[0].length]);
  let pos = 0;
  for (const line of text.split('\n')) {
    if (isComment(line)) out.push([pos, pos + line.length]);
    pos += line.length + 1;
  }
  return out;
}

export function lint(text, opts = {}) {
  const o = { grammar: true, punctuation: true, style: true, jargon: true, repeat: true, long: 40, ...opts };
  const issues = [];
  const add = (start, len, kind, rule, message, fixes = []) => { if (len > 0) issues.push({ start, len, kind, rule, message, fixes: fixes.filter((f) => f !== null && f !== undefined) }); };

  const phrase = (table, kind) => {
    table.forEach(([re, repl, message, lead], idx) => {
      re.lastIndex = 0;
      for (const m of text.matchAll(re)) {
        let start = m.index, src = m[0];
        let fix = null;
        if (typeof repl === 'function') fix = repl(...m);
        else if (repl !== null) fix = repl.replace(/\$(\d)/g, (_, d) => m[+d] || '');
        // patterns that had to match the character before (a line start, a space) leave it out of the range
        if (lead && m[lead]) { start += m[lead].length; src = src.slice(m[lead].length); if (fix !== null) fix = fix.slice(m[lead].length); }
        if (fix !== null && fix !== '') fix = matchCase(src, fix);
        if (fix !== null && fix === src) continue;
        add(start, src.length, kind, kind + '-' + idx, message, fix === null ? [] : [fix]);
      }
    });
  };

  if (o.grammar) {
    phrase(GRAMMAR, 'grammar');
    // the same word twice
    for (const m of text.matchAll(/\b([\p{L}]+)([ \t]+)\1\b/giu)) {
      if (DOUBLE_OK.has(m[1].toLowerCase())) continue;
      add(m.index, m[0].length, 'grammar', 'doubled', `“${m[1].toLowerCase()}” twice in a row`, [m[1]]);
    }
    // a / an
    for (const m of text.matchAll(/\b(a|an)([ \t]+)([\p{L}\d][\p{L}\d'’-]*)/giu)) {
      const art = m[1], next = m[3];
      if (/^(is|are|was|were|and|or|in|of|on|at|as|if|it|to|a|an|the|for|but|nor|so|yet|vs)$/i.test(next)) continue;
      if (next.length === 1 && !/[A-Z]/.test(next)) continue;
      if (art === 'A' && m.index > 0 && !/[.!?\n]\s*$/.test(text.slice(Math.max(0, m.index - 3), m.index))) continue;   // "vitamin A", "plan A"
      const want = vowelSound(next) ? 'an' : 'a';
      if (art.toLowerCase() !== want) add(m.index, art.length, 'grammar', 'article', `“${want} ${next}”: the article follows the sound of the next word`, [matchCase(art, want)]);
    }
    // sentences that start small
    const sens = sentences(text);
    for (let i = 0; i < sens.length; i++) {
      const s = sens[i];
      if (!/^\p{Ll}/u.test(s.text) || /^\p{Ll}+\p{Lu}/u.test(s.text) || /^(e\.g|i\.e|etc|vs)\b/.test(s.text)) continue;
      const lineStart = text.lastIndexOf('\n', s.start - 1) + 1;
      const before = text.slice(lineStart, s.start);
      const afterStop = /[.!?…]["'”’)]?\s+$/.test(before);
      const paraStart = before.trim() === '' && (lineStart === 0 || text[lineStart - 2] === '\n' || lineStart === 1);
      // a paragraph that carries on a sentence the one before left open (a page break in an imported text) is not a new sentence
      const prevText = text.slice(0, lineStart).trimEnd();
      if (paraStart && prevText && !/[.!?…:]["'”’)\]]?$/.test(prevText)) continue;
      if (afterStop || (paraStart && countWords(s.text) >= 4 && /[.!?]["'”’)]?$/.test(s.text))) {
        add(s.start, 1, 'grammar', 'capital', 'a sentence starts with a capital letter', [s.text[0].toUpperCase()]);
      }
    }
  }

  if (o.punctuation) {
    for (const m of text.matchAll(rx(String.raw`(?<=\S) {2,}(?=\S)`, 'g'))) add(m.index, m[0].length, 'punctuation', 'spaces', 'more than one space', [' ']);
    for (const m of text.matchAll(rx(String.raw`(?<=[\p{L}\p{N})\]"”’])[ \t]+([,;:!?]|\.(?!\.))(?![)(\-])`, 'gu'))) {
      if (m[1] === ':' && /^[ \t]+:\w+:/.test(text.slice(m.index, m.index + 12))) continue;
      add(m.index, m[0].length, 'punctuation', 'space-before', 'no space before punctuation', [m[1]]);
    }
    for (const m of text.matchAll(/[,;](?=\p{L})/gu)) add(m.index, 1, 'punctuation', 'space-after', 'a space is missing after the punctuation', [m[0] + ' ']);
    for (const m of text.matchAll(rx(String.raw`(?<=\p{Ll})([.!?])(?=\p{Lu}\p{Ll})`, 'gu'))) add(m.index, 1, 'punctuation', 'space-after', 'a space is missing after the full stop', [m[1] + ' ']);
    for (const m of text.matchAll(/,{2,}/g)) add(m.index, m[0].length, 'punctuation', 'repeated', 'one comma is enough', [',']);
    for (const m of text.matchAll(rx(String.raw`(?<!\.)\.\.(?!\.)`, 'g'))) add(m.index, 2, 'punctuation', 'repeated', 'one full stop, or three for an ellipsis', ['.', '…']);
    for (const m of text.matchAll(/([!?])\1+/g)) add(m.index, m[0].length, 'punctuation', 'repeated', 'one is enough in an application', [m[1]]);
    // brackets and quotes that never close, paragraph by paragraph
    let pos = 0;
    for (const para of text.split('\n')) {
      const stack = [];
      for (let i = 0; i < para.length; i++) {
        const ch = para[i];
        if (ch === '(' || ch === '[') stack.push(i);
        else if (ch === ')' || ch === ']') {
          if (ch === ')' && i > 0 && /[:;\-]/.test(para[i - 1])) continue;                 // :)
          if (ch === ')' && /^\s*[\p{L}\d]{1,3}$/u.test(para.slice(0, i))) continue;      // "1)" "a)"
          const open = ch === ')' ? '(' : '[';
          let k = stack.length - 1;
          while (k >= 0 && para[stack[k]] !== open) k--;
          if (k >= 0) stack.splice(k, 1); else add(pos + i, 1, 'punctuation', 'bracket', 'this bracket was never opened', []);
        }
      }
      for (const i of stack) add(pos + i, 1, 'punctuation', 'bracket', 'this bracket never closes', []);
      const straight = [...para.matchAll(/"/g)];
      if (straight.length % 2 === 1) add(pos + straight[straight.length - 1].index, 1, 'punctuation', 'quote', 'a quotation mark is missing its partner', []);
      const opens = (para.match(/“/g) || []).length, closes = (para.match(/”/g) || []).length;
      if (opens > closes) add(pos + para.lastIndexOf('“'), 1, 'punctuation', 'quote', 'this quotation never closes', []);
      pos += para.length + 1;
    }
  }

  if (o.style) {
    phrase(STYLE, 'style');
    const re = new RegExp(`\\b(am|is|are|was|were|be|been|being)\\s+(?:\\w+ly\\s+)?(\\w+ed|${PARTICIPLES})\\b`, 'gi');
    for (const m of text.matchAll(re)) {
      if (NOT_PASSIVE.has(m[2].toLowerCase()) || /eed$/i.test(m[2])) continue;
      // only where the doer is hidden and it is about you: "was awarded", "will be presented". A passive that names its agent
      // ("is shaped by the room") or describes the work itself ("is stretched", "are embedded") is how such texts are written.
      const after = text.slice(m.index + m[0].length, m.index + m[0].length + 40);
      const subj = text.slice(Math.max(0, m.index - 24), m.index);
      if (/^\s+(through|within|across|into)\b/i.test(after) || !/\b(I|we|my \w+|our \w+|the (?:work|project|piece|residency|funds?|grant|money|budget|application))\s+(?:\w+\s+)?$/i.test(subj)) continue;
      add(m.index, m[0].length, 'style', 'passive', 'passive voice: who does it? Name them if it matters', []);
    }
    // three sentences in a row that open with the same word
    let pos = 0;
    for (const para of text.split('\n')) {
      const sens = sentences(para);
      for (let i = 2; i < sens.length; i++) {
        const first = (s) => (s.text.match(/^[\p{L}'’]+/u) || [''])[0].toLowerCase();
        const w = first(sens[i]);
        if (w && w === first(sens[i - 1]) && w === first(sens[i - 2])) {
          add(pos + sens[i].start, w.length, 'style', 'opener', `the third sentence in a row that starts with “${sens[i].text.slice(0, w.length)}”`, []);
        }
      }
      pos += para.length + 1;
    }
  }

  if (o.jargon) {
    for (const re of JARGON) {
      re.lastIndex = 0;
      for (const m of text.matchAll(re)) add(m.index, m[0].length, 'jargon', 'worn', 'worn phrase: every applicant writes it. What do you mean, concretely?', []);
    }
  }

  if (o.repeat) {
    const ws = words(text);
    const recent = new Map();   // word -> positions (word index)
    ws.forEach((w, i) => {
      const k = w.text.toLowerCase();
      if (k.length < 5 || STOP.has(k) || /^\d/.test(k) || (o.own && o.own.has(k))) return;      // o.own: the writer's own subject, said as often as needed
      const list = (recent.get(k) || []).filter((j) => i - j <= 50);
      list.push(i);
      recent.set(k, list);
      if (list.length >= 3) add(w.start, w.len, 'repeat', 'repeat', `“${k}” ${list.length} times within fifty words`, []);
    });
  }

  if (o.long > 0) {
    for (const s of sentences(text)) {
      const n = countWords(s.text);
      if (n > o.long) add(s.start, s.end - s.start, 'long', 'long', `${n} words in one sentence: can it be two?`, []);
    }
  }

  const skip = skipRanges(text);
  return merge(issues.filter((i) => !skip.some(([a, b]) => i.start < b && i.start + i.len > a)));
}

// one list, in text order, nothing overlapping: where two issues collide the more serious one stays.
// A long-sentence mark is a background wash, so it may contain other issues.
export function merge(issues) {
  const sorted = [...issues].sort((a, b) => a.start - b.start || PRIORITY[a.kind] - PRIORITY[b.kind] || b.len - a.len);
  const out = [];
  let lastEnd = -1, last = null;
  for (const i of sorted) {
    if (i.kind === 'long') { out.push(i); continue; }
    if (i.start < lastEnd) {
      if (PRIORITY[i.kind] < PRIORITY[last.kind]) { out[out.indexOf(last)] = i; last = i; lastEnd = i.start + i.len; }
      continue;
    }
    out.push(i); last = i; lastEnd = i.start + i.len;
  }
  return out.sort((a, b) => a.start - b.start || PRIORITY[a.kind] - PRIORITY[b.kind]);
}

export const issueKey = (text, i) => i.rule + ':' + text.slice(i.start, i.start + i.len).toLowerCase();

// put a fix into the text. Deleting a word also takes one neighbouring space and re-capitalises the sentence.
export function applyFix(text, issue, fix) {
  let start = issue.start, end = issue.start + issue.len;
  if (fix === '') {
    const src = text.slice(start, end);
    if (!/\s$/.test(src) && /[ \t]/.test(text[end] || '')) end++;
    else if (start > 0 && text[start - 1] === ' ' && !/\s$/.test(src)) start--;
    const out = text.slice(0, start) + text.slice(end);
    let t = out;
    if (/^\p{Lu}/u.test(src) && /^\p{Ll}/u.test(t.slice(start))) t = t.slice(0, start) + t[start].toUpperCase() + t.slice(start + 1);
    return { text: t, start, end: start };
  }
  return { text: text.slice(0, start) + fix + text.slice(end), start, end: start + fix.length };
}
