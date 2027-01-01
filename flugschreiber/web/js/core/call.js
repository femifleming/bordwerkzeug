// Reads the text of an open call (a web page, or text pasted from a website or an e-mail) and pulls out what an
// application needs: the deadline, the fee, the money, the documents asked for and their word limits. What it says
// is what the text says; where the text is not clear the field is marked as unsure, with the reason, or left empty.
import { rx } from './rx.js';
import { MENU_WORDS, domainOf, withoutSite } from './page.js';

const MONTHS = ['january', 'february', 'march', 'april', 'may', 'june', 'july', 'august', 'september', 'october', 'november', 'december'];
// English in full and short; German, Dutch, French, Spanish, Italian and Portuguese in full (and only next to a day)
const OTHER = ['januar januari janvier enero gennaio janeiro jänner', 'februar februari février fevrier febrero febbraio fevereiro', 'märz maerz maart mars marzo março', 'avril abril aprile', 'mai mei mayo maggio maio',
  'juni juin junio giugno junho', 'juli juillet julio luglio julho', 'augustus août aout agosto', 'septembre septiembre settembre setembro', 'oktober octobre octubre ottobre outubro', 'novembre noviembre novembro', 'dezember décembre decembre diciembre dicembre dezembro'];
const MONTH = new Map();
MONTHS.forEach((m, i) => { MONTH.set(m, i); MONTH.set(m.slice(0, 3), i); });
MONTH.set('sept', 8);
OTHER.forEach((l, i) => l.split(' ').forEach((m) => MONTH.set(m, i)));
const MON_RE = rx(`(?<![\\p{L}])(${[...MONTH.keys()].sort((a, b) => b.length - a.length).join('|')})(?![\\p{L}])`, 'giu');
const DAYNAME = '(?:(?:mon|tues?|wed(?:nes)?|thu(?:rs)?|fri|sat(?:ur)?|sun)(?:day)?\\.?,?\\s+)?';
const TO = '(?:-|–|—|−|to|through|thru|until|till|and|bis|au|al|tot|t/m)';

const pad = (n) => String(n).padStart(2, '0');
const iso = (y, m, d) => `${y}-${pad(m + 1)}-${pad(d)}`;
const lastDay = (y, m) => new Date(Date.UTC(y, m + 1, 0)).getUTCDate();
const valid = (y, m, d) => m >= 0 && m < 12 && d >= 1 && y > 2000 && y < 2100 && d <= lastDay(y, m);
const setYear = (date, y) => { const m = +date.slice(5, 7) - 1, d = +date.slice(8); return iso(y, m, Math.min(d, lastDay(y, m))); };

// every date in the text: [{ index, end, date: 'YYYY-MM-DD', year: was it printed, unclear: day and month can be swapped, from/to: this
// is one end of a stretch }]. A date without a year means its next occurrence.
export function findDates(text, today = new Date()) {
  const now = iso(today.getFullYear(), today.getMonth(), today.getDate());
  const nextYear = (m, d) => { const y = today.getFullYear(); return iso(y, m, d) < now ? y + 1 : y; };
  const out = [];
  const add = (index, end, y, m, d, more) => {
    const year = y ? (y < 100 ? 2000 + y : y) : d === 29 && m === 1 ? [0, 1, 2, 3, 4].map((k) => nextYear(1, 28) + k).find((k) => lastDay(k, 1) === 29) || 0 : nextYear(m, d);
    if (!valid(year, m, d) || out.some((o) => index < o.end && end > o.index)) return null;
    const o = { index, end, date: iso(year, m, d), year: !!y, ...more };
    out.push(o);
    return o;
  };
  const link = (a, b) => { if (a && b) { a.to = b; b.from = a; } };
  let m;
  // numbers first, so that their parts are taken: 2027-01-15, 1/15/2027, 15.01.2027
  const c = rx(String.raw`(?<![\d-])(\d{4})-(\d{1,2})-(\d{1,2})(?![\d-])`, 'g');
  while ((m = c.exec(text))) add(m.index, m.index + m[0].length, +m[1], +m[2] - 1, +m[3]);
  const n = rx(String.raw`(?<![\d./])(\d{1,2})([/.])\s?(\d{1,2})\2\s?(\d{4}|\d{2})(?![\d/]|\.\d)`, 'g');
  while ((m = n.exec(text))) {
    const p = +m[1], q = +m[3];
    const dayFirst = m[2] === '.' || p > 12;
    const [mo, day] = dayFirst ? [q - 1, p] : [p - 1, q];
    add(m.index, m.index + m[0].length, +m[4], mo, day, m[2] === '/' && p <= 12 && q <= 12 && p !== q ? { unclear: true } : {});
  }
  // a month in words, with the day before or after it
  for (const w of text.matchAll(MON_RE)) {
    const mo = MONTH.get(w[1].toLowerCase()), at = w.index, stop = at + w[1].length;
    const used = out.length ? Math.max(...out.slice(-4).map((o) => (o.index < at ? o.end : 0))) : 0;
    const before = text.slice(Math.max(used, at - 40), at), after = text.slice(stop, stop + 60);
    const B = rx(`(?<![\\d:.,/$€£])(?:(\\d{1,2})(?:st|nd|rd|th|\\.)?\\s*${TO}\\s*)?(?<![\\d:/$€£])(\\d{1,2})(?:st|nd|rd|th|er|\\.|º|°)?(?:\\s+(?:of\\s+|de\\s+)?|-)$`, 'i').exec(before);
    const A = new RegExp(`^\\.?\\s+(\\d{1,2})(?![\\d:%]|[.,]\\d)(?:st|nd|rd|th)?(?:\\s*${TO}\\s*(\\d{1,2})(?![\\d:%/]|[.,]\\d|\\s*(?:[ap]\\.?m\\b|de\\b|${[...MONTH.keys()].slice(0, 25).join('|')}))(?:st|nd|rd|th)?)?(?:\\s*,?\\s+(20\\d\\d)(?![\\d]|\\s*(?:words|char)))?`, 'i').exec(after);
    const Y = /^\.?(?:,?\s+(?:de\s+|del\s+)?|-)(20\d\d)(?!\d|\s*(?:words|char))/i.exec(after);
    const english = MONTHS.some((x) => x.startsWith(w[1].toLowerCase().slice(0, 3)) && (x === w[1].toLowerCase() || w[1].length <= 4));
    if (/^(may|mar|mars)$/.test(w[1]) && !(A && (A[3] || /^\s*(?:$|[.,;)\n]|at\b)/.test(after.slice(A[0].length)))) && !(B && Y)) continue;      // "you may 2 ..."
    const dayFirst = B && +B[2] >= 1 && +B[2] <= 31 && !(A && english && A[3] && !Y) && !(A && english && /[\p{L}]\s*$/u.test(before.slice(0, B.index)) && A[3]);
    if (dayFirst) {
      const y = Y ? +Y[1] : 0, start = at - B[0].length, e = stop + (Y ? Y[0].length : 0);
      if (B[1] && +B[1] < +B[2]) {
        const cut = start + /^\d+/.exec(B[0])[0].length;
        const a = add(start, cut, y, mo, +B[1]), b = add(cut + 1, e, y, mo, +B[2]);
        if (a && b && !y) a.date = setYear(b.date, +b.date.slice(0, 4));
        link(a, b);
      } else add(start + (B[1] ? B[0].search(/\d+\D*$/) : 0), e, y, mo, +B[2]);
    } else if (A && english) {
      const y = A[3] ? +A[3] : 0;
      if (A[2] && +A[2] > +A[1]) {
        const cut = stop + /^\.?\s+\d+/.exec(A[0])[0].length;
        const a = add(at, cut, y, mo, +A[1]), b = add(cut + 1, stop + A[0].length, y, mo, +A[2]);
        if (a && b && !y) a.date = setYear(b.date, +b.date.slice(0, 4));
        link(a, b);
      } else add(at, stop + A[0].length, y, mo, +A[1]);
    }
  }
  out.sort((x, y) => x.index - y.index);
  // two dates with only "to" between them are one stretch, and the year printed once counts for both
  const BETWEEN = new RegExp(`^\\s*,?\\s*(?:\\(?(?:at\\s+)?\\d{1,2}(?::\\d\\d)?\\s*[ap]\\.?m\\.?\\)?\\s*)?${TO}\\s*${DAYNAME}(?:the\\s+)?$`, 'i');
  for (let k = 1; k < out.length; k++) {
    const a = out[k - 1], b = out[k];
    if (a.to || a.from || b.to || b.index - a.end > 40) continue;
    const mid = text.slice(a.end, b.index);
    if (!BETWEEN.test(mid) || (/\band\b/i.test(mid) && !/\bbetween\b[^.]{0,20}$/i.test(text.slice(Math.max(0, a.index - 40), a.index)))) continue;
    const md = (o) => o.date.slice(5);
    if (b.year && !a.year) { a.date = setYear(a.date, +b.date.slice(0, 4) - (md(a) > md(b) ? 1 : 0)); a.year = true; }
    else if (a.year && !b.year) { b.date = setYear(b.date, +a.date.slice(0, 4) + (md(b) < md(a) ? 1 : 0)); b.year = true; }
    else if (!a.year && !b.year) a.date = setYear(a.date, +b.date.slice(0, 4) - (md(a) > md(b) ? 1 : 0));
    if (a.date <= b.date) link(a, b);
  }
  return out;
}

const DOCS = [
  ['Artist statement', /artist['’]?s?\s+statement|\b(?:\d+[\s-]words?|written|short|brief|one[\s-]page)\s+statement\b(?!\s+of)/i],
  ['Project proposal', /(project|residency|research)\s+(proposal|description|plan|statement)|statement\s+of\s+(intent|purpose|interest)|letter\s+of\s+intent|\bproposal\b/i],
  ['Cover letter', /(cover|motivation)\s+letter|letter\s+of\s+motivation/i],
  ['Bio', /\bbio(graphy)?\b/i],
  ['CV', /\b(cvs?|c\.v\.|curriculum\s+vitae|r[ée]sum[ée]s?)(?![\w])/i],
  ['Work samples', /work\s+samples?|portfolio|images?\s+of\s+(recent\s+|your\s+)?work|samples?\s+of\s+(recent\s+|your\s+)?work|documentation\s+of/i],
  ['Image list', /image\s+(list|descriptions?)|inventory\s+list|work\s+sample\s+descriptions?/i],
  ['Budget', rx(String.raw`(?<!\b(?:travel|modest|small|limited|within|production|total|overall|maximum)\s+)\bbudget\b(?!\s+(?:of|is|for\s+travel|will|up\s+to))`, 'i')],
  ['Timeline', /\btimeline\b|work\s?plan|project\s+schedule/i],
  ['References', /\breferences?\b(?!\s+(to|library|material|number))|letters?\s+of\s+(recommendation|support|reference)|recommenders?/i],
  ['Website and links', rx(String.raw`\b(?<!\b(?:our|the|this|via|on|its|my|their|full|farm)\s)(websites?|links?\s+to\s+(?:your|an?|the|artist\S*|previous|recent|online|web|work\S*|portfolio|audio|video|documentation)\b(?!\s+(?:application|form|apply|site|page|full)))`, 'i')],
  ['Technical support needs', rx(String.raw`technical\s+(rider|needs|support\s+needs)|(?<!\b(?:meet|these|following|must|with)\b[^.\n]{0,24})technical\s+requirements`, 'i')],
];

// "500 words", "max. 2,000 characters", "250-word", "two pages"
const NUMWORD = { one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, ten: 10 };
export function findLimit(s) {
  const m = s.match(rx(String.raw`(?<![\d,.])(\d[\d,.]{0,11}|\b(?:one|two|three|four|five|six|ten))[\s-]{0,4}(?:\([^)\n]{1,8}\)\s?)?(words?|characters?|chars?|pages?)\b`, 'i'));
  if (!m) return null;
  const raw = m[1].toLowerCase();
  const n = NUMWORD[raw] || parseInt(raw.replace(/[,.](?=\d{3})/g, ''), 10);
  if (!n) return null;
  const u = m[2].toLowerCase();
  return { n, unit: u.startsWith('w') ? 'words' : u.startsWith('p') ? 'pages' : 'chars' };
}

// ---- what kind of date is it ----------------------------------------------------------------------------------
const APPLYING = /\b(appl(?:y|ying|ied|ications?)|submi(?:t|ts|tted|tting|ssions?)|proposals?|entries|open\s+call|call\s+for|sign[\s-]?up|register|registration|send|e-?mail\s+(?:us|your)|upload|nominations?|candidat\w+|bewerb\w+|solicitud\w*|aplicaci\w+)\b/i;
const CUES = [
  ['deadline', 0, /\b(?:dead[\s-]?lines?|dealines?|deadines?|dedlines?|deadlnes?|closing\s+dates?|due\s+dates?|cut-?off|last\s+(?:day|date|chance)\s+(?:to|for)\s+\w+|bewerbungs(?:schluss|frist)|einsendeschluss|einreichfrist|anmeldeschluss|date\s+limite|fecha\s+l[ií]mite|scadenza|sluitingsdatum|uiterlijk)(?![\p{L}])/giu],
  ['deadline', 2, /\bdue\b(?!\s+to\b)/gi],
  ['deadline', 0, /\b(?:portal|applications?|submissions?|(?:open\s+)?call|entries|registration|window|form)\b[^.\n]{0,40}?\bclos(?:es|ing|e)\b/gi],
  ['deadline', 12, /\bclos(?:es|e|ing)\b(?!\s+(?:to\b|reception|event|concert|party|soon|night|ceremony|work))/gi],
  ['deadline', 0, /\bno\s+later\s+than\b|\bpostmarked\s+by\b/gi],
  ['opens', 0, /\b(?:portal|applications?|submissions?|(?:open\s+)?call|registration|window|form)\b[^.\n]{0,40}?\b(?:opens?|opening|launch(?:es)?)\b(?!\s+(?:call|until|till|through|to\b|studio|house))/gi],
  ['opens', 14, /\bopens?\b(?!\s*(?:call|until|till|through|to\b|for\b|from\b|studio|house|source|access|form|year|air))|\bopening\s+date\b|\baplicaciones\s+abiertas\b/gi],
  ['window', 0, /\b(?:application|submission|entry|call|registration)s?\s+(?:periods?|windows?|cycles?|dates|phase|season)\b|\b(?:open|accept\w*|received|welcomed?)\b(?!\s+call)[^.,\n]{0,25}?\b(?:from|between)\b|\bapply\s+(?:from|between)\b|^[\W_]*(?:open\s+call|call\s+for\s+\w+|applications?|submissions?|entries)\s*(?:[:|–—-]|\b(?:from|between)\b)\s*(?=\d|(?:jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)[a-z]*\.?\s+\d)/gi],
  ['notify', 0, /\b(?:notif(?:y|ied|ication)s?|announce[ds]?|announcements?|(?:application\s+)?results?|decisions?|hear\s+back|(?:be\s+)?informed|finalists?|shortlist\w*|contacted|will\s+receive\s+a\s+response|benachrichtig\w*|jury\s+(?:meets|meeting|decision))\b/gi],
  ['stay', 0, /\b(?:residency|residence|fellowship|session|programme?|festival|exhibition|stay|commission|grant)s?\s+(?:dates?|periods?|terms?|sessions?|runs?|takes?\s+place|will\s+(?:take\s+place|run|be\s+held)|is\s+held)\b|\bfor\s+residenc(?:y|ies)(?:\s+(?:starting|between))?\b|\bpara\s+residencias\b|\b(?:takes?|taking)\s+place\b/gi],
  ['starts', 0, /\b(?:residency|residence|fellowship|session|programme?|festival|exhibition|project|stay)s?\b[^.\n]{0,20}?\b(?:begin|start|commence)(?:s|ning|ing)?\b|\b(?:arriv(?:e|es|al)|move[\s-]?in|start\s+date)\b/gi],
  ['ends', 0, /\b(?:residency|residence|fellowship|session|programme?|festival|exhibition|project|stay)s?\b[^.\n]{0,20}?\b(?:end|finish|conclude)(?:s|ing)?\b|\b(?:departs?|departure|move[\s-]?out|end\s+date|end\s+of\s+(?:the\s+)?residency)\b/gi],
  ['stay', 34, /\b(?:residenc(?:y|ies)|residents?|fellowships?|sessions?|programmes?|programs?|festival|exhibition|stays?)\b/gi],
  ['other', 0, /\b(?:info(?:rmation)?\s+sessions?|webinars?|q\s?&\s?as?|open\s+(?:house|studios?)|tours?|talks?|lectures?|concerts?|receptions?|panels?|interviews?|orientation|screenings?|premieres?|updated|posted|published|modified|copyright|photos?|founded|born|enrol\w*|deposit|payment|hours|newsletter|on\s+view)\b|©/gi],
];
// deadlines of something else than the application itself
const SIDE = /\b(?:letters?\s+(?:of\s+\w+|are|due|must)|recommend\w*|reference\s+letters?|references?\s+(?:are|due|must)|referees?|deposit|payment|info(?:rmation)?\s+session|webinar|financial\s+aid|fee\s+waivers?|early\s+decision|housing|visa|changes|questions)\b/i;
const EARLY = /\bearly[\s-]*bird\b|\bearly(?=\s*(?:$|[:(–—-]|(?:application|submission|registration|entry|entries|deadline|round|fee|closing)))|\bpriority\b/i, LATE = /\blate\b|\bfinal\b/i, REGULAR = /\b(?:regular|standard|general|main|normal)\b/i;
const NEXT = /\b(?:next|upcoming|current|pr[óo]xima)\s+(?:application\s+)?(?:deadline|fecha)/i;
const FURNITURE = /^(?:latest(?:\s+(?:news|posts|calls))?|recent(?:\s+(?:news|posts|articles))?|news(?:\s*(?:\+|&|and)\s*(?:events|updates))?|closing\s+soon|see\s+also|also\s+see|related.*|similar\s+.*|more\s+(?:from|opportunities|calls|news|like|open\s+calls|events)\b.*|other\s+(?:opportunities|open\s+calls|calls|news|residencies)|you\s+(?:may|might)\s+(?:also\s+)?(?:like|be\s+interested).*|(?:artist\s+)?opportunities\s+closing\s+soon|upcoming\s+events?|events?\s+calendar|calendar|past\s+(?:residents|recipients|events|fellows|open\s+calls)|alumni.*|previous\s+(?:residents|recipients|editions?)|read\s+(?:more|next)|share(?:\s+this.*)?|comments?|follow\s+us|newsletter|archive|and\s+also|current\s+(?:residents|exhibitions?))\s*:?$/i;
const CONTENT = /^(?:how\s+to\s+apply|eligib|application|apply|timeline|key\s+dates|important\s+dates|requirements|what\s+to|about\s+the|deadline\s*:?$|selection|submission)/i;

const DATEY = /\b(?:deadlines?|dates?|timeline|schedule|calendar|key|cycle)\b/i;

const ZONE = `(?:(?:UTC|GMT)(?:\\s?[+-−]\\s?\\d{1,2}(?::\\d\\d)?)?|A?[ECMP][SD]?T|AK[SD]T|HST|BST|CES?T|EES?T|WES?T|AE[SD]T|AW[SD]T|NZ[SD]T|JST|KST|IST|SGT|AoE|MEZ|MESZ|anywhere\\s+on\\s+earth|(?:Eastern|Central|Mountain|Pacific)(?:\\s+(?:Standard|Daylight))?(?:\\s+Time)?|(?:local\\s+|mainland\\s+)?(?:[A-Z][\\p{L}-]+\\s+){1,2}(?:local\\s+)?[Tt]ime(?:\\s*\\((?:UTC|GMT)[^)]{0,6}\\))?|local\\s+time)`;
const TIME = rx(`(?<![\\d:.,$€£/-])(?:(\\d{1,2})(?:[:.](\\d{2}))?\\s?([ap])\\.?\\s?m\\b\\.?|([01]?\\d|2[0-4])[:h](\\d{2})(?!\\d)(?:\\s?(?:hrs?|h|uhr|uur)\\b)?|([01]?\\d|2[0-4])\\s?(?:h|uhr|uur)\\b|([01]\\d|2[0-3])\\.([0-5]\\d)(?!\\d|\\.\\d)|\\b(midnight|noon|midday|mitternacht|minuit|medianoche)\\b)(?:[\\s,(\\[]*(${ZONE})(?![\\p{L}]))?`, 'u');
function readTime(s) {
  // the zone is told by its capitals, the rest of the time is not
  const m = TIME.exec(s.replace(/\b(?:midnight|noon|midday|mitternacht|minuit|medianoche|uhr|uur)\b/gi, (x) => x.toLowerCase()).replace(/(\d\s?)([AP])(\.?\s?)M\b/g, (x, a, b, c) => a + b.toLowerCase() + c + 'm'));
  if (!m) return null;
  let h, min = 0, soft = false;
  if (m[1]) { h = +m[1]; min = +(m[2] || 0); if (h < 1 || h > 12) return null; h = (h % 12) + (m[3] === 'p' ? 12 : 0); }
  else if (m[4]) { h = +m[4]; min = +m[5]; }
  else if (m[6]) h = +m[6];
  else if (m[7]) { h = +m[7]; min = +m[8]; }
  else if (/noon|midday/.test(m[9])) h = 12;
  else { h = 23; min = 59; soft = true; }
  if (h === 24 || (h === 0 && min === 0)) { h = 23; min = 59; soft = true; }                    // midnight: the end of that day
  if (h > 23 || min > 59) return null;
  return { time: `${pad(h)}:${pad(min)}`, zone: (m[10] || '').replace(/\s+/g, ' ').trim(), index: m.index, soft };
}

// the sentence around a place in a line; dots in "Jan. 15" and "11:59 p.m. ET" do not end one
function sentenceAt(line, pos) {
  let a = 0, b = line.length;
  for (const m of line.matchAll(/[.;!?](?=\s+[\p{Lu}\d(¿¡"'“‘»«])/gu)) {
    const w = /([\p{L}\d.]+)$/u.exec(line.slice(Math.max(0, m.index - 12), m.index));
    if (m[0] === '.' && w && (/^(?:jan|feb|mar|apr|jun|jul|aug|sept?|oct|nov|dec|st|no|dr|mr|ms|mrs|prof|approx|max|min|e\.g|i\.e|vs|u\.s|incl|ca|mon|tues?|wed|thurs?|fri|sat|sun)$/i.test(w[1]) || (/(?:^|[\d\s.])[ap]\.m$/i.test(w[1]) && !/^\s+(?:The|All|Late|We|Please|No|If|Applic|Submi|You|For|Any|This|Selected|Results|Notif|Residenc)/.test(line.slice(m.index + 1))) || /^\d{1,2}$/.test(w[1]) && /^\s+\p{Lu}/u.test(line.slice(m.index + 1)) && MONTH.has((/^\s+(\p{L}+)/u.exec(line.slice(m.index + 1)) || ['', ''])[1].toLowerCase()))) continue;
    if (m.index < pos) a = m.index + 1; else { b = m.index + 1; break; }
  }
  while (a < b && /\s/.test(line[a])) a++;
  return { a, b, text: line.slice(a, b).trim() };
}

const bare = (l) => l.replace(/^#+\s*/, '').replace(/^[-•*]\s+/, '').trim();
const isLabel = (l) => { const t = bare(l); return t.length > 1 && t.length <= 70 && (t.endsWith(':') || t.split(/\s+/).length <= 8) && !/[.!?]$/.test(t); };

// the best word around a date that says what the date is
function cueFor(s, from, to, dates, only = 200) {
  let best = null;
  const lead = s.slice(0, from).replace(/^[-•*#\s(]+/, '');
  const first = !/[\p{L}]{4,}/u.test(lead.replace(/\b(?:mon|tues|wednes|thurs|fri|satur|sun)day\b/gi, ''));       // "Jan 15: applications close"
  for (const [kind, w, re] of CUES) {
    if (w > only) continue;
    re.lastIndex = 0;
    let m;
    while ((m = re.exec(s))) {
      const a = m.index, b = a + m[0].length;
      let d;
      if (b <= from + 1) d = from - b + (dates.some((x) => x.a >= b && x.b <= from) ? 45 : 0);
      else if (a >= to - 1) d = (first ? a - to : (a - to) * 2 + 12) + (dates.some((x) => x.a >= to && x.b <= a) ? 70 : 0);
      else d = 0;
      d += w;
      if (d < 190 && (!best || d < best.d || (d === best.d && best.kind === 'stay'))) best = { kind, d, w, word: m[0] };
      if (!m[0].length) re.lastIndex++;
    }
  }
  return best;
}

// "... by January 15", "... until 11:59 pm ET on January 15": the word right before the date
function byWord(before) {
  const t = before.replace(/(?:\b(?:the|on|at|of|end|day|midnight|noon|mon|tues?|wed(?:nes)?|thu(?:rs)?|fri|sat(?:ur)?|sun)(?:day)?\b|\b\d{1,2}(?:[:.]\d\d)?\s*(?:[ap]\.?m\.?)?|\b(?:[ECMP][SD]?T|GMT|UTC|CES?T|BST|eastern|pacific|central|mountain|local|time)\b|[\s,.:()])+$/i, '');
  return /\b(?:by|before|until|till|through|thru|bis(?:\s+zum)?|jusqu['’]au|avant(?:\s+le)?|antes(?:\s+del?)?|hasta(?:\s+el)?|entro(?:\s+il)?|v[oó][oó]r|tot)$/i.test(t) ? t : '';
}

function readDates(lines, t, today, yearsInTitle) {
  const now = iso(today.getFullYear(), today.getMonth(), today.getDate());
  const spans = findDates(t, today);
  // furniture: what the site shows under every page (other calls, news), from its heading to the next one of that level
  let zone = 0, flat = false;
  const marked = lines.some((l) => l.head);
  for (const l of lines) {
    const b = bare(l.s);
    if (l.head) { if (zone && l.head <= zone) zone = 0; if (!zone && FURNITURE.test(b)) zone = l.head; flat = false; }
    else if (!marked && b && b.length < 60 && FURNITURE.test(b) && l.i > 3) flat = true;
    else if (flat && CONTENT.test(b) && b.length < 60) flat = false;
    l.furniture = zone > 0 || flat;
  }
  let k = 0;
  for (const l of lines) { l.dates = []; while (k < spans.length && spans[k].index < l.at + l.s.length + 1) { l.dates.push(spans[k++]); } }

  const found = [], aside = /\b(?:alongside|separate(?:ly)?|another|previous(?:ly)?|last\s+year)\b/i;
  const solid = lines.filter((l) => l.s);
  solid.forEach((l, n) => { l.n = n; });
  for (const l of solid) {
    for (const d of l.dates) {
      if (d.from) continue;                               // the second end of a stretch goes with the first
      if (l.furniture) continue;
      const from = d.index - l.at, last = d.to || d, to = Math.min(l.s.length, last.end - l.at);
      const sen = sentenceAt(l.s, from);
      const inSen = l.dates.filter((x) => x !== d && x !== d.to).map((x) => ({ a: x.index - l.at - sen.a, b: x.end - l.at - sen.a })).filter((x) => x.b > 0 && x.a < sen.b - sen.a);
      const s = l.s.slice(sen.a, sen.b);
      let cue = cueFor(s, from - sen.a, to - sen.a, inSen), text = sen.text, near = s;
      const by = byWord(s.slice(0, from - sen.a));
      if (by && !d.to && APPLYING.test(s) && !(cue && ['notify', 'other', 'ends', 'starts'].includes(cue.kind) && cue.d < 60 && !/appl(?:y|ications?)|submi/i.test(by.slice(-60)))) cue = { kind: 'deadline', d: 3, w: 0, word: 'by' };
      // "applications are open until": the word open is about now, the date is the end
      if (cue && cue.kind === 'opens' && by && !d.to) cue = { kind: 'deadline', d: 4, w: 0, word: 'until' };
      if (!cue || cue.d >= 34) {
        // nothing in the sentence: the label above, the line below, or the heading of the list
        const up = labelAbove(solid, l), down = labelBelow(solid, l, up);
        const own = /\p{L}{3}[^:]*:\s*$/u.test(s.slice(0, from - sen.a));              // the line has a label of its own
        const label = own || from - sen.a > 90 ? null : up && up.near && !up.head ? up : down || up;
        if (label) { cue = label.cue; near = bare(label.line.s) + ' ' + s; text = `${bare(label.line.s).replace(/\s*:$/, '')}: ${sen.text}`; if (label === down) label.line.claimed = true; }
      }
      if (cue && cue.d >= 34 && cue.kind === 'stay' && aside.test(s)) cue = null;
      const kind = cue ? cue.kind : '';
      const item = { date: d.date, to: d.to ? d.to.date : '', kind, d: cue ? cue.d : 999, near, text: bare(text), line: l, year: d.year && (!d.to || d.to.year), unclear: !!d.unclear, span: d, last, sen, at: d.index, applying: APPLYING.test(s) };
      if (!item.year) resolveYear(item, l, solid, yearsInTitle, now);
      found.push(item);
    }
  }
  return { found, spans, now };
}
function labelAbove(solid, l) {
  let steps = 0;
  for (let n = l.n - 1; n >= 0 && steps < 14; n--) {
    const p = solid[n];
    steps++;
    if (p.furniture) return null;
    if (!p.head && p.dates.length) { if (l.n - n > 0) continue; }
    if (p.claimed) return null;
    const b = bare(p.s);
    const usable = p.head || isLabel(p.s) || (b.endsWith(':') && b.length < 160);
    if (usable) {
      const cue = cueFor(b, b.length, b.length, [], 20);
      if (cue) return { cue: { ...cue, d: l.n - n }, line: p, near: l.n - n === 1, head: !!p.head };
    }
    if (p.head) return null;
    if (b.length > 90) return null;
  }
  return null;
}
function labelBelow(solid, l, up) {
  const p = solid[l.n + 1];
  if (!p || p.dates.length || p.furniture || !isLabel(p.s) || p.s.trim().endsWith(':') || (up && up.near)) return null;
  if (l.s.length > 60) return null;
  const b = bare(p.s), cue = cueFor(b, 0, 0, [], 20);
  return cue ? { cue: { ...cue, d: 2 }, line: p } : null;
}
// a date without a year: a year in the heading above it, then the year of the call itself, then the next time that day comes
function resolveYear(item, l, solid, titleYears, now) {
  const ys = (s) => [...new Set([...s.matchAll(rx(String.raw`(?<![\d/])(20[0-4]\d)(?!\d)`, 'g'))].map((m) => +m[1]))];
  const shift = (y) => { const len = item.to ? +item.to.slice(0, 4) - +item.date.slice(0, 4) : 0; item.date = setYear(item.date, y); if (item.to) item.to = setYear(item.to, y + len); };
  for (let n = l.n, c = 0; n >= 0 && c < 14; n--, c++) {
    const p = solid[n];
    if (n !== l.n && !p.head && !isLabel(p.s)) continue;
    const y = ys(p.s);
    if (y.length === 1 && (n === l.n ? l.dates.some((d) => d.year) : DATEY.test(p.s) || (/^\p{L}+\s+20\d\d:?$/u.test(bare(p.s)) && MONTH.has(bare(p.s).split(/\s/)[0].toLowerCase())))) { shift(y[0]); item.how = 'heading'; return; }
    if (p.head && n !== l.n && y.length) break;
  }
  item.how = 'next';
  if (titleYears.length) {
    const h = Math.min(...titleYears), next = +item.date.slice(0, 4);
    if (next > Math.max(...titleYears)) shift(h);
    item.how = 'title';
  }
}

const fmt = (d) => { const m = /^(\d{4})-(\d\d)-(\d\d)$/.exec(d); return m ? `${+m[3]} ${MONTHS[+m[2] - 1].slice(0, 3)} ${m[1]}` : d; };

function pickDeadline(found, now, closed) {
  let all = [];
  for (const f of found) {
    const isWindow = f.to && (f.kind === 'window' || f.kind === 'opens' || f.kind === 'deadline');
    if (f.kind !== 'deadline' && !isWindow) continue;
    all.push({ ...f, date: f.to || f.date, opens: f.to ? f.date : '', side: SIDE.test(f.near) && !/\bappl(?:y|ications?)\b[^.]{0,40}(?:deadline|due|clos)/i.test(f.near) && !/\bdeadline\s+to\s+apply|application\s+deadline/i.test(f.near),
      tier: /\bextended\b|\bnew\s+deadline/i.test(f.near) ? 'extended' : tierOf(f) });
  }
  const others = [], label = (x) => ({ date: x.date, text: x.text, kind: x.side ? 'other' : x.tier || 'deadline' });
  const seen = new Map();
  for (const x of all) { const p = seen.get(x.date); if (!p) seen.set(x.date, x); else if ((p.side && !x.side) || (p.side === x.side && !p.year && x.year) || (p.side === x.side && NEXT.test(x.near) && !NEXT.test(p.near))) seen.set(x.date, { ...x, tier: x.tier || p.tier, opens: x.opens || p.opens }); else { p.opens ||= x.opens; p.tier ||= x.tier; } }
  all = [...seen.values()];
  let main = all.filter((x) => !x.side);
  if (!main.length) return { pick: null, others: all.map(label), side: all };
  let pick = null, why = '';
  const ahead = main.filter((x) => x.date >= now);
  const extended = main.filter((x) => x.tier === 'extended').sort((a, b) => b.date.localeCompare(a.date))[0];
  const tiers = main.some((x) => ['early', 'late', 'regular'].includes(x.tier));
  const next = ahead.filter((x) => NEXT.test(x.near)).sort((a, b) => a.date.localeCompare(b.date))[0];
  if (extended) pick = extended;
  else if (tiers) {
    const inOrder = [...main].sort((a, b) => a.date.localeCompare(b.date));
    pick = inOrder.find((x) => x.tier === 'regular') || inOrder.find((x) => !x.tier && x.date >= now) || inOrder.find((x) => !x.tier) || inOrder.find((x) => x.tier === 'late' && !inOrder.some((y) => y.tier === 'early' && y.date >= now)) || inOrder[0];
  } else if (next) pick = next;
  else if (ahead.length) {
    pick = ahead.sort((a, b) => a.date.localeCompare(b.date))[0];
    if (ahead.length > 1) why = `the page names ${ahead.length} deadlines; this is the first one still to come`;
    else if (main.length > 1 && !pick.year) why = 'the page names several deadlines';
  } else {
    pick = [...main].sort((a, b) => b.date.localeCompare(a.date))[0];
    if (main.length > 1) why = 'the page names several deadlines, all past';
  }
  if (pick.date < now) why = `this date has passed${main.length > 1 ? ' (as have the others)' : ''}`;
  else if (pick.unclear) why = 'day and month can be read both ways';
  else if (!pick.year && pick.how === 'title') why = 'no year next to the date; it is taken from the name of the call';
  else if (!pick.year && pick.how !== 'heading') why = 'no year is printed; this is the next time that day comes';
  if (closed) why = pick.date < now ? 'this date has passed and the page says the call is closed' : 'the page says the call is closed';
  else if (!why && pick.d > 110) why = 'the word deadline is far from this date';
  for (const x of all.sort((a, b) => a.date.localeCompare(b.date))) if (x.date !== pick.date) others.push(label(x));
  return { pick, why, others };
}
// early, regular, late: said right before the date, or on its line
function tierOf(f) {
  const s = f.line.s.slice(Math.max(0, f.span.index - f.line.at - 60), f.span.index - f.line.at).split(/[,;•|]|\band\b/).pop() || '';
  const tail = f.line.s.slice(f.last.end - f.line.at, f.last.end - f.line.at + 24).split(/[,;•|.]|\band\b/)[0];
  const near = s + ' ' + (/^\s*[(–—:-]/.test(tail) ? tail : '') + ' ' + (f.near.endsWith(f.line.s) && f.near.length < 160 ? f.near : '');
  for (const x of [s + ' ' + tail, near]) { if (/\blate\s+(?:applications?|submissions?)\s+(?:are|will|can)/i.test(x)) continue; if (EARLY.test(x)) return 'early'; if (REGULAR.test(x)) return 'regular'; if (LATE.test(x) && !/late\s+(?:jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)|final\s+(?:decision|notif)/i.test(x)) return 'late'; }
  return '';
}

// ---- money --------------------------------------------------------------------------------------------------
const CODE = '(?:USD|EUR|GBP|CHF|CAD|AUD|SEK|NOK|DKK|NZD|JPY|PLN|CZK|dollars?|euros?|pounds?|francs?|kr)';
const SUM = "\\d(?:\\d|[,.'](?=\\d)| (?=\\d{3}(?!\\d))){0,13}";       // a separator counts only between digits, so a full stop ends the sentence
const MONEY = `((?:US|CA|C|A|AU|NZ)?[$€£¥]\\s?${SUM}(?:\\s?(?:k\\b|${CODE}\\b))?|(?:USD|EUR|GBP|CHF|CAD|AUD|SEK|NOK|DKK)\\s?${SUM}|${SUM}\\s?(?:€|£|${CODE}\\b))`;
const cleanMoney = (s) => s.replace(/\s+/g, ' ').replace(/[\s,.']+$/, '').trim();

function money(t, sentence) {
  const out = {};
  const no = /\b(?:no|without(?:\s+an?)?|not\s+(?:charge|require|have)(?:\s+an?)?)\s+(?:application\s+|entry\s+|submission\s+|participation\s+)?(?:fees?|costs?\s+to\s+apply)(?!\s+waiver)|\bfree\s+(?:to\s+(?:apply|enter|submit)|of\s+charge\s+to\s+apply)|\b(?:application|entry|submission)\s+(?:fee\s*[:|]?\s*(?:is\s+)?(?:none|free|no\b|n\/a|[$€£]?0(?![\d.,]))|is\s+free)|\bfree\s+(?:application|entry)\b/i.exec(t);
  const pays = '(?:application|entry|entrance|submission|processing|registration|jury|juror|handling)';
  const f = new RegExp(`${pays}(?:\\s+\\w+)?\\s+fees?[^.\\n]{0,60}?${MONEY}`, 'i').exec(t) || new RegExp(`${MONEY}[^.\\n]{0,24}?${pays}(?:\\s+\\w+)?\\s+fees?`, 'i').exec(t)
    || new RegExp(`\\bfees?\\s*[:|]\\s*${MONEY}`, 'i').exec(t) || new RegExp(`(?:^|[.;,(|]\\s)[ \\t]*(?:(?:application|entry|submission)\\s+)?fees?\\s+${MONEY}`, 'im').exec(t) || new RegExp(`\\bfee\\s+(?:to\\s+apply|for\\s+applying)[^.\\n]{0,30}?${MONEY}`, 'i').exec(t);
  if (f && !(no && no.index < f.index && /application|entry|submission|apply/i.test(no[0]))) { out.fee = cleanMoney(f[1]); out.feeAt = f.index + f[0].indexOf(f[1]); }
  else if (no && !/\bno\s+fees?\b/i.test(no[0].trim()) || no && !f) { out.fee = 'none'; out.feeAt = no.index; }
  const give = "(?:stipends?|awards?|awarded|grants?|honorari(?:um|a)|prizes?|fellowships?|funding|bursary|bursaries|scholarships?|artist(?:['’]?s)?\\s+fees?|fee\\s+for\\s+the\\s+artists?|allowance|remuneration|salary|receives?|supported\\s+(?:by|with)|per\\s+diem|budget\\s+of)";
  const hits = [];
  for (const re of [new RegExp(`\\b${give}[^.\\n]{0,70}?${MONEY}`, 'gi'), new RegExp(`${MONEY}[^.\\n]{0,34}?\\b(?:stipends?|awards?|grants?|honorari(?:um|a)|prizes?|fellowships?|bursary|scholarships?|artist(?:['’]?s)?\\s+fee|allowance)`, 'gi')]) {
    let m;
    for (let n = 0; n < 40 && (m = re.exec(t)); n++) {
      const at = m.index + m[0].lastIndexOf(m[1]), s = sentence(at);
      const v = cleanMoney(m[1]);
      if (at === out.feeAt || (v === out.fee && Math.abs(at - out.feeAt) < 90)) continue;
      const around = (t.slice(Math.max(0, at - 50), at).split(/[.!?]\s|\n/).pop() + t.slice(at, at + v.length + 40).split(/[.!?]\s|\n/)[0]).toLowerCase();      // of its own sentence
      if (/application\s+fee|entry\s+fee|processing\s+fee|submission\s+fee|deposit|tuition|million|founded|endow/.test(around) && !/stipend|honorarium/.test(around)) continue;
      if (/^\D*[0-9]{1,2}$/.test(v) && !/per\s+(?:day|hour|diem)/.test(around)) continue;                   // "$25" next to the word award is a fee
      const per = /^\s*(?:net\s+|gross\s+|\/\s*)?(?:per|a|each|\/)\s*(month|week|day|artist|person|year)\b/i.exec(t.slice(at + m[1].length, at + m[1].length + 24)) || (/\bmonthly\s+\w+(?:\s+of)?\s*$/i.test(t.slice(Math.max(0, at - 30), at)) ? ['', 'month'] : /\bweekly\s+\w+(?:\s+of)?\s*$/i.test(t.slice(Math.max(0, at - 30), at)) ? ['', 'week'] : null);
      hits.push({ v: v + (per && /month|week|day|year/i.test(per[1]) ? ` per ${per[1].toLowerCase()}` : ''), at, s, w: /stipend|honorari|artist(?:['’]?s)?\s+fee|scholarship/i.test(m[0]) ? 0 : 1 });
    }
  }
  hits.sort((a, b) => a.w - b.w || a.at - b.at);
  if (hits.length) { out.amount = hits[0].v; out.amountAt = hits[0].at; out.several = new Set(hits.map((h) => h.v)).size > 1; }
  return out;
}

// ---- places --------------------------------------------------------------------------------------------------
const COUNTRIES = 'Argentina|Armenia|Australia|Austria|Azerbaijan|Bangladesh|Belgium|Bolivia|Bosnia and Herzegovina|Brazil|Bulgaria|Cameroon|Canada|Chile|China|Colombia|Croatia|Cuba|Cyprus|Czech Republic|Czechia|Denmark|Ecuador|Egypt|England|Estonia|Ethiopia|Finland|France|Georgia|Germany|Ghana|Greece|Greenland|Hong Kong|Hungary|Iceland|India|Indonesia|Iran|Iraq|Ireland|Israel|Italy|Jamaica|Japan|Jordan|Kazakhstan|Kenya|Kosovo|Latvia|Lebanon|Liechtenstein|Lithuania|Luxembourg|Malaysia|Malta|Mexico|Moldova|Montenegro|Morocco|Nepal|Netherlands|The Netherlands|New Zealand|Nigeria|North Macedonia|Northern Ireland|Norway|Pakistan|Palestine|Peru|Philippines|Poland|Portugal|Puerto Rico|Romania|Rwanda|Scotland|Senegal|Serbia|Singapore|Slovakia|Slovenia|South Africa|South Korea|Spain|Sri Lanka|Sweden|Switzerland|Taiwan|Tanzania|Thailand|Tunisia|Turkey|Türkiye|Uganda|Ukraine|United Arab Emirates|UAE|United Kingdom|UK|United States|USA|Uruguay|Vietnam|Wales|Zimbabwe';
const STATES = 'Alabama|Alaska|Arizona|Arkansas|California|Colorado|Connecticut|Delaware|Florida|Georgia|Hawaii|Idaho|Illinois|Indiana|Iowa|Kansas|Kentucky|Louisiana|Maine|Maryland|Massachusetts|Michigan|Minnesota|Mississippi|Missouri|Montana|Nebraska|Nevada|New Hampshire|New Jersey|New Mexico|New York|North Carolina|North Dakota|Ohio|Oklahoma|Oregon|Pennsylvania|Rhode Island|South Carolina|South Dakota|Tennessee|Texas|Utah|Vermont|Virginia|Washington|West Virginia|Wisconsin|Wyoming|Ontario|Quebec|British Columbia|Alberta|Nova Scotia|Manitoba';
const ST = 'AL|AK|AZ|AR|CA|CO|CT|DE|FL|GA|HI|ID|IL|IN|IA|KS|KY|LA|ME|MD|MA|MI|MN|MS|MO|MT|NE|NV|NH|NJ|NM|NY|NC|ND|OH|OK|OR|PA|RI|SC|SD|TN|TX|UT|VT|VA|WA|WV|WI|WY|DC';
const CITY = "\\p{Lu}[\\p{L}'’.-]+(?:[ -](?:\\p{Lu}[\\p{L}'’.-]+|of|de|la|am|an der|upon)){0,3}";
const PLACE_IN = new RegExp(`\\b(?:in|at|near|to|of|from)\\s+((?:${CITY}),\\s+(?:${COUNTRIES}|${STATES}|(?:${ST})(?![\\p{L}])))(?![\\p{L}])`, 'gu');
const ZIP = new RegExp(`(?:^|[\\s,|])(${CITY}),\\s+(${ST})\\.?,?\\s+\\d{5}(?!\\d)`, 'gmu');

// ---- sites that only list the calls of others ---------------------------------------------------------------
const LISTS = /(^|\.)(on-the-move\.org|e-flux\.com|artrabbit\.com|artistcommunities\.org|nyfa\.org|transartists\.org|resartis\.org|artconnect\.com|callforentry\.org|artcall\.org|submittable\.com|slideroom\.com|hyperallergic\.com|curatorspace\.com|artquest\.org\.uk|culture360\.asef\.org|fundsforngos\.org|theartguide\.com|artdeadline\.com|entrythingy\.com|creativewest\.org|colossal\.com|thisiscolossal\.com|artjobs\.com|contemporaryand\.com|opportunitydesk\.org|zealous\.co|rivet\.es|wooloo\.org|musicaustria\.at|bigakukai\.jp|artenda\.net|kulturfoerderung\.org|kulturmanagement\.net|instagram\.com|facebook\.com|linkedin\.com)$/i;

const TYPE_WORDS = [['residency', /\bresidenc(?:y|ies)\b|\bin[\s-]residence\b|\bresidenz(?:programm)?\b|\br[ée]sidences?\b/i], ['fellowship', /\bfellowships?\b/i], ['commission', /\bcommissions?\b/i], ['prize', /\bprizes?\b|\bcompetition\b/i], ['grant', /\bgrants?\b|\bbursar(?:y|ies)\b|\bfunding\s+program/i],
  ['prize', /\bawards?\b/i], ['school', /\b(?:master'?s?|mfa|phd|summer\s+school|degree)\b/i], ['open call', /\bopen\s+call\b|\bcall\s+for\b/i], ['job', /\bjob\b|\bvacancy\b|\bposition\b|\bhiring\b/i]];

export function parseCall(text, today = new Date(), page = null) {
  const out = { name: '', org: '', deadline: '', dates: [], fee: '', amount: '', url: '', email: '', requirements: [],
    type: '', location: '', deadlineTime: '', deadlineZone: '', rolling: false, opens: '', notify: '', starts: '', ends: '', eligibility: '', contact: '', closed: false,
    deadlines: [],            // the other deadlines on the page: [{ date, text, kind: early | late | regular | extended | deadline | other }]
    evidence: {}, sure: {}, why: {} };
  const t = String(text || (page && page.text) || '').replace(/\r\n?/g, '\n').replace(/[\u00a0\u202f\u2009]/g, ' ').replace(/[\u200b\u200e\u200f\ufeff]/g, '').slice(0, 600000);
  let at = 0;
  const lines = t.split('\n').map((raw, i) => { const s = raw.replace(/\s+$/, ''); const h = /^\s*(#{1,6})\s+\S/.exec(s); const l = { s: s, at, i, head: h ? h[1].length : 0 }; at += raw.length + 1; return l; });
  const full = lines.filter((l) => l.s.trim());
  const lineAt = (pos) => { let a = 0, b = lines.length - 1; while (a < b) { const m = (a + b + 1) >> 1; if (lines[m].at <= pos) a = m; else b = m - 1; } return lines[a]; };
  const sentence = (pos) => { const l = lineAt(pos); return bare(sentenceAt(l.s, pos - l.at).text).slice(0, 400); };
  const put = (field, value, evidence, sure, why = '') => { out[field] = value; if (evidence) out.evidence[field] = String(evidence).slice(0, 500); out.sure[field] = sure; if (why) out.why[field] = why; };
  // "Location: Hamburg", "Location | Hamburg", or the label on one line and the answer on the next
  const labelled = (re, max = 160) => {
    for (let n = 0; n < full.length; n++) {
      const s = bare(full[n].s);
      if (full[n].furniture) continue;
      const m = re.exec(s);
      if (!m || m.index > 0) continue;
      const rest = s.slice(m[0].length), one = /^\s*[:|]\s*(\S.*)$/.exec(rest);
      if (one && one[1].length <= max) return { value: one[1].trim(), text: s };
      if (/^\s*:?\s*$/.test(rest) && full[n + 1] && !full[n + 1].head && bare(full[n + 1].s).length <= max) return { below: true, value: bare(full[n + 1].s), text: `${s.replace(/:$/, '')}: ${bare(full[n + 1].s)}` };
    }
    return null;
  };

  readName(out, put, full, page);

  // ---- dates
  const years = [...new Set([...((page && page.title) || (full[0] ? bare(full[0].s) : '')).matchAll(rx(String.raw`(?<!\d)(20[0-4]\d)(?!\d)`, 'g'))].map((m) => +m[1]))];
  const { found, spans, now } = readDates(lines, t, today, years);
  out.dates = spans.map(({ index, date }) => ({ index, date }));
  const shut = /\b(?:applications?|open\s+call|call|submissions?|portal|deadline|registration)\b[^.\n!]{0,60}?\b(?:(?:is|are|has|have)\s+(?:now\s+|already\s+|since\s+)?)(?:closed|passed|ended|expired)\b/i.exec(t);
  out.closed = !!shut && !/\b(?:if|when|once|after|until|before)\b[^.\n]{0,30}$/i.test(t.slice(Math.max(0, shut.index - 30), shut.index)) && !lineAt(shut.index).furniture;
  if (out.closed) out.evidence.closed = sentence(shut.index);
  const roll = /\b(?:rolling\s+(?:basis|deadline|admissions?|applications?|submissions?)|(?:reviewed|accepted|considered)\s+(?:on\s+an?\s+)?(?:rolling|ongoing)|no\s+(?:fixed\s+|set\s+|application\s+)?deadline|applications?[^.\n]{0,50}\b(?:year[\s-]round|at\s+any\s+time|any\s+time|on\s+an?\s+ongoing\s+basis|all\s+year)|(?:year[\s-]round|ongoing)\s+(?:applications?|open\s+call|submissions?)|deadline\s*[:|]?\s*(?:rolling|ongoing|open|none)\b)/i.exec(t);
  if (roll && !lineAt(roll.index).furniture) put('rolling', true, sentence(roll.index), 'high');

  let { pick, why, others } = pickDeadline(found, now, out.closed);
  if (!pick) {
    // no date is called a deadline. One that stands in a sentence about applying may be it: shown, and marked
    const maybe = found.filter((f) => !f.kind && f.applying && !f.to && f.date >= now);
    if (maybe.length && !out.rolling) { pick = maybe.sort((a, b) => a.date.localeCompare(b.date))[0]; why = 'the page does not call this date a deadline'; }
  }
  if (!pick && page) {
    for (const o of page.structured || []) { const m = /^(20\d\d-\d\d-\d\d)/.exec(o.applicationDeadline || o.validThrough || ''); if (m) { put('deadline', m[1], `from the data of the page: ${m[1]}`, 'low', m[1] < now ? 'this date has passed' : 'only in the hidden data of the page, not in its text'); break; } }
  }
  if (pick) {
    put('deadline', pick.date, pick.text, why ? 'low' : 'high', why);
    const l = pick.line, end = pick.last.end - l.at, start = pick.span.index - l.at;
    const nextDate = l.dates.find((d) => d.index - l.at >= end), prevDate = [...l.dates].reverse().find((d) => d.end - l.at <= start);
    let tm = readTime(l.s.slice(end, Math.min(end + 80, nextDate ? nextDate.index - l.at : l.s.length)));
    if (!tm) { const bf = l.s.slice(Math.max(prevDate ? prevDate.end - l.at : 0, start - 50), start); const x = readTime(bf); if (x && !/[.;]\s/.test(bf.slice(x.index + 8))) tm = x; }
    if (!tm) { const nx = full[full.indexOf(l) + 1]; if (nx && nx.s.length < 60 && !(nx.dates || []).length && /^\W*(?:at|by|before|time:?|until)?\s*\d|^\W*(?:midnight|noon)/i.test(bare(nx.s))) { tm = readTime(nx.s); if (tm) pick.text += ' ' + bare(nx.s); } }
    if (!tm) { const same = found.find((f) => f !== pick && f.kind === 'deadline' && (f.to || f.date) === pick.date && readTime(f.line.s.slice(f.last.end - f.line.at, f.last.end - f.line.at + 80))); if (same) { tm = readTime(same.line.s.slice(same.last.end - same.line.at, same.last.end - same.line.at + 80)); pick = { ...pick, text: same.text }; } }
    if (tm) {
      put('deadlineTime', tm.time, pick.text, tm.soft || out.sure.deadline === 'low' ? 'low' : 'high', tm.soft ? 'midnight is read as the end of that day' : '');
      if (tm.zone) put('deadlineZone', tm.zone, pick.text, 'high');
    }
    out.deadlines = others;
  } else if (!out.deadline) {
    out.sure.deadline = 'low';
    out.why.deadline = out.rolling ? 'applications are taken all the time' : out.closed ? 'the page says the call is closed and names no deadline' : found.length ? 'none of the dates on the page is called a deadline' : 'there is no date on the page';
    out.deadlines = others || [];
  }

  // the other dates, as they belong to the chosen deadline
  const dl = out.deadline;
  const fit = (f, after) => {
    let d = f.date, to = f.to;
    if (dl && !f.year && f.how !== 'heading') { const y = +d.slice(0, 4); if (after && d < dl) { d = setYear(d, y + 1); if (to) to = setYear(to, +to.slice(0, 4) + 1); } else if (!after && d > dl) d = setYear(d, y - 1); }
    return { ...f, date: d, to };
  };
  const choose = (kinds, after) => {
    const list = found.filter((f) => kinds.includes(f.kind)).map((f) => fit(f, after)).sort((a, b) => a.date.localeCompare(b.date));
    if (!dl) return [list[0], list];
    const good = list.filter((f) => (after ? f.date > dl : f.date <= dl));
    return [after ? good[0] : good[good.length - 1], good];
  };
  const level = (f, n) => (f.year && !f.unclear && n < 2 && f.d < 60 ? 'high' : 'low');
  const reason = (f, n, what) => (n > 1 ? `the page names ${n} ${what}` : !f.year ? 'no year is printed' : f.unclear ? 'day and month can be read both ways' : '');
  if (pick && pick.opens) put('opens', pick.opens, pick.text, pick.year ? 'high' : 'low', pick.year ? '' : 'no year is printed');
  else { const [f, l] = choose(['opens'], false); if (f && !(dl && f.date < setYear(dl, +dl.slice(0, 4) - 1))) put('opens', f.date, f.text, level(f, dl ? 1 : l.length), reason(f, dl ? 1 : l.length, 'opening dates')); }
  { const [f, l] = choose(['notify'], true); if (f) { const n = new Set(l.map((x) => x.date)).size; const last = l.find((x) => /final|result|select|announc/i.test(x.near) && !/first\s+round|shortlist|finalist/i.test(x.near)) || f; put('notify', last.date, last.text, level(last, 1), n > 1 && last !== f ? '' : reason(last, 1, '')); } }
  {
    const stays = found.filter((f) => f.kind === 'stay' && f.to && !(f.d >= 34 && /\b(?:open\s+studios?|event|talk|holiday|closed)\b/i.test(f.near))).map((f) => fit(f, true)).filter((f) => !dl || f.to > dl).sort((a, b) => (a.d >= 34) - (b.d >= 34) || a.date.localeCompare(b.date));
    const strong = stays.filter((f) => f.d < 34);
    const list = strong.length ? strong : stays;
    if (list.length) {
      const n = new Set(list.map((f) => f.date)).size, f = list[0], weak = f.d >= 34;
      for (const [k, v] of [['starts', f.date], ['ends', f.to]]) put(k, v, f.text, weak ? 'low' : level(f, n), reason(f, n, 'periods') || (weak ? 'the page does not say outright that these are the dates of the stay' : ''));
    } else {
      const [a] = choose(['starts'], true), [b] = choose(['ends'], true);
      if (a) put('starts', a.date, a.text, level(a, 1), reason(a, 1, ''));
      if (b && (!a || b.date >= a.date)) put('ends', b.date, b.text, level(b, 1), reason(b, 1, ''));
    }
  }

  // the page without its furniture; every place in it stays where it was
  const own = lines.some((l) => l.furniture) ? t.split('\n').map((s, i) => (lines[i].furniture ? ' '.repeat(s.length) : s)).join('\n') : t;

  // ---- money
  const cash = money(own, sentence);
  if (cash.fee) { const w = cash.fee === 'none' && !/appl|entry|submi/i.test(sentence(cash.feeAt)); put('fee', cash.fee, sentence(cash.feeAt), w ? 'low' : 'high', w ? 'the page may mean another fee' : ''); }
  if (cash.amount) put('amount', cash.amount, sentence(cash.amountAt), cash.several ? 'low' : 'high', cash.several ? 'the page names several amounts' : '');

  // ---- where to write, and the address of the page
  const link = t.match(/https?:\/\/[^\s)>\]|]+/i);
  if (page && page.url) put('url', page.url, '', 'high');
  else if (link) put('url', link[0].replace(/[.,;:'"]+$/, ''), sentence(link.index), 'high');
  const mails = [...t.matchAll(rx(String.raw`(?<![\w.+-])[\w][\w.+-]{0,63}@[\w-]{1,63}(?:\.[\w-]{1,63}){1,5}`, 'g'))].map((m) => ({ v: m[0].replace(/[.-]+$/, ''), at: m.index }))
    .concat([...t.matchAll(rx(String.raw`(?<![\w.+-])([\w][\w.+-]{0,63})\s?[([{]\s?(?:at|@)\s?[)\]}]\s?([\w-]{1,63}(?:\.[\w-]{1,63}){1,5})`, 'gi'))].map((m) => ({ v: `${m[1]}@${m[2]}`.replace(/[.-]+$/, ''), at: m.index })))
    .filter((m) => !/\.(?:png|jpe?g|gif|svg|webp)$/i.test(m.v) && !lineAt(m.at).furniture);
  const home = page ? domainOf(page.url) : '';
  if (mails.length) {
    const score = (m) => { const s = sentence(m.at); return (/question|enquir|inquir|contact|queries|e-?mail|further\s+(?:information|clarification)/i.test(s) ? 3 : 0) + (/appl|residen|submi|proposal|open\s+call/i.test(s) ? 2 : 0) + (/^(?:residenc|appl|open|submi|admission|air|call)/i.test(m.v) ? 2 : 0) - (/press|privacy|donat|slideroom|submittable|webmaster|noreply/i.test(m.v) ? 5 : 0) + (page && home && m.v.toLowerCase().endsWith(home) ? 3 : 0); };
    const best = mails.map((m, i) => ({ ...m, sc: score(m) - i * 0.01 })).sort((a, b) => b.sc - a.sc)[0];
    // a partner's address, while the site has one of its own
    const mine = home && !LISTS.test(home) && !mails.some((m) => m.v.toLowerCase().endsWith(home)) ? (page.emails || []).filter((m) => m.toLowerCase().endsWith(home) && !/press|privacy|donat|webmaster|noreply/i.test(m)) : [];
    if (mine.length) { const w = `${page.title} ${page.url}`.toLowerCase(), m = mine.find((x) => w.includes(x.split('@')[0].toLowerCase())) || mine[0]; put('email', m, `a link on the page: ${m}`, 'low', `the text also names ${best.v}`); }
    else put('email', best.v, sentence(best.at), best.sc >= 2 || mails.length === 1 ? 'high' : 'low');
  } else if (page && page.emails && page.emails.length) {
    const own = page.emails.filter((m) => !/press|privacy|donat|slideroom|submittable|webmaster|noreply/i.test(m)), d = domainOf(page.url);
    const m = LISTS.test(d) ? '' : own.find((x) => d && x.toLowerCase().endsWith(d)) || own[0];
    if (m) put('email', m, `at the foot of the page: ${m}`, 'low', 'this is the general address of the site');
  }
  if (out.email) put('contact', out.email, out.evidence.email, out.sure.email, out.why.email);

  // ---- who runs it
  const by = labelled(/^(?:organi[sz]ation|organi[sz]ers?|organi[sz]ed\s+by|host(?:\s+organi[sz]ation|ed\s+by)?|presented\s+by|institution)\b/i, 90);
  const site = page ? page.site || '' : '', dom = page ? domainOf(page.url) : '', lists = LISTS.test(dom);
  const maker = ((page && page.structured) || []).map((o) => o.organizer || o.hiringOrganization || o.provider || o.funder).map((o) => (Array.isArray(o) ? o[0] : o)).map((o) => (o && typeof o === 'object' ? o.name : o)).find((x) => typeof x === 'string' && x.trim() && !/^https?:/.test(x));
  const colon = /^([^:]{3,60}):\s+\S/.exec(out.name);
  if (by && !/^(?:https?:|@)/.test(by.value)) put('org', by.value.replace(/\s*[.;]$/, ''), by.text, 'high');
  else if (maker) put('org', maker.trim(), `from the data of the page: ${maker.trim()}`, 'high');
  else if (lists && colon && !/^(?:open\s+call|call|residency|grant|fellowship|job|prize|commission)\b/i.test(colon[1])) put('org', colon[1].trim(), out.name, 'low', `${site || dom} lists the calls of others; this is the part before the colon`);
  else if (lists) { out.sure.org = 'low'; out.why.org = `${site || dom} lists the calls of others`; }
  else if (site) put('org', site, `the site calls itself ${site}`, /^[a-z0-9.-]+\.[a-z]{2,}$/.test(site) ? 'low' : 'high');
  else if (dom) put('org', dom, `the address of the page: ${dom}`, 'low', 'only the address of the page says who this is');

  // ---- what kind of call
  const head = [out.name, page && page.title, page && page.description].filter(Boolean);
  if (!page && full[0] && !head.includes(full[0].s) && full[0].s.length < 90) head.push(bare(full[0].s));
  for (const h of head) { const k = TYPE_WORDS.find(([, re]) => re.test(h)); if (k) { put('type', k[0], h, h === (page && page.description) || k[0] === 'open call' ? 'low' : 'high'); break; } }
  if (!out.type || out.type === 'open call') {
    const n = TYPE_WORDS.filter(([k]) => k !== 'open call' && k !== 'job' && k !== 'school').map(([k, re]) => { const g = new RegExp(re.source, 'gi'); const all = [...own.matchAll(g)]; return { k, n: all.length, at: all[0] ? all[0].index : 0 }; }).sort((a, b) => b.n - a.n)[0];
    if (n && n.n > (out.type ? 3 : 1)) put('type', n.k, sentence(n.at), 'low', 'judged by the words the page uses most');
  }

  // ---- where
  const where = labelled(/^(?:locations?|place|venue|where|destination\s+countr(?:y|ies)|city|ort|lieu)\b/i, 120);
  const inName = new RegExp(`\\((?:the\\s+)?(${COUNTRIES}|${STATES}|online)\\)\\s*$`, 'i').exec(page ? page.title || '' : out.name);
  const ld = ((page && page.structured) || []).filter((o) => /Event|JobPosting|Residency/.test(String(o['@type']))).map((o) => o.location || o.jobLocation).map((o) => (Array.isArray(o) ? o[0] : o)).find(Boolean);
  const inText = [...own.matchAll(PLACE_IN)].filter((m) => !/\b(?:based|born|living|residing|University|School)\b[^.\n]{0,20}$/i.test(t.slice(Math.max(0, m.index - 30), m.index)));
  const zip = [...own.matchAll(ZIP)];
  if (where && where.value.length > 2 && !/^(?:tbd|tba|click|see|map)\b/i.test(where.value)) put('location', where.value.replace(/\s*[.;]$/, ''), where.text, 'high');
  else if (typeof ld === 'string' || (ld && (ld.address || ld.name))) { const a = typeof ld === 'string' ? { name: ld } : typeof ld.address === 'object' && ld.address ? { name: [ld.address.addressLocality, ld.address.addressRegion, typeof ld.address.addressCountry === 'string' ? ld.address.addressCountry : ''].filter(Boolean).join(', ') || ld.name } : { name: ld.address || ld.name }; if (a.name) put('location', String(a.name), `from the data of the page: ${a.name}`, 'high'); }
  if (!out.location) {
    const word = inText.find((m) => /\b(?:located|held|place|situated|residency|studios?|hosted|campus)\s*$/i.test(own.slice(Math.max(0, m.index - 24), m.index))) || inText.find((m) => /\b(?:residency|located|takes?\s+place|hosted|situated|campus|studio|held|home|based)\b/i.test(sentence(m.index))) || inText[0];
    if (word && !(inName && !word[1].includes(inName[1]))) put('location', word[1], sentence(word.index), 'low', 'taken from a sentence, not from a line that says where');
    else if (zip.length) put('location', `${zip[0][1].replace(/^.*\d\w*\s+(?:St|Street|Ave|Avenue|Rd|Road|Blvd|Lane|Ln|Dr|Drive|Way)\.?\s+/, '')}, ${zip[0][2]}`, sentence(zip[0].index + 1), 'low', 'taken from a postal address on the page');
    else if (inName) put('location', inName[1], page ? page.title : out.name, 'high');
  }

  readEligibility(put, full, labelled, sentence, t, lineAt);
  readDocuments(out, full);
  return out;
}

// ---- the name --------------------------------------------------------------------------------------------------
const GENERIC = /^(?:apply(?:\s+(?:now|here|to|for))?|artists?|open\s+calls?|calls?|residenc(?:y|ies)|programs?|for|a|an|the|application|and|\W)+$/i;
function readName(out, put, full, page) {
  const named = /residen|fellow|grant|award|prize|commission|program|open\s+call|call\s+for|scholarship|bursary|festival|competition|\blab\b/i;
  const clean = (s) => {
    let n = s.replace(/^#+\s*/, '').replace(/\s+/g, ' ').trim();
    n = n.replace(/^(?:how\s+to\s+)?apply\s+(?:now\s+)?(?:for|to)\s+(?:an?\s+|the\s+|our\s+)?/i, '');
    const p = /^(?:open\s+call|call\s+for\s+(?:applications?|submissions?|entries|artists|proposals|projects|works)|opportunity|deadline|now\s+open|artist\s+opportunity)(?:\s*[:|–—-]\s*|\s*[»>]\s*)(.{6,})$/i.exec(n);
    if (p) n = p[1];
    n = n.replace(new RegExp(`\\s*\\((?:the\\s+)?(?:${COUNTRIES}|online)\\)\\s*$`, 'i'), '');
    return n.length > 110 ? n.slice(0, 110).replace(/\s+\S*$/, '') : n;
  };
  if (page && (page.title || page.site)) {
    const site = page.site || '';
    let n = withoutSite(page.title || '', site, page.url || '');
    const generic = !n || MENU_WORDS.test(n) || GENERIC.test(n) || n === site;
    if (!generic) {
      const c = clean(n);
      if (!MENU_WORDS.test(c) && !GENERIC.test(c)) { put('name', c, page.title, named.test(c) ? 'high' : 'low', named.test(c) ? '' : 'the heading of the page does not name a programme'); return; }
    }
    // the page is only called "Apply" or "Residency": a heading in it, or the site with that word, says more
    const h = full.filter((l) => l.head && l.head <= 3).map((l) => bare(l.s)).find((s) => s.length > 8 && s.length < 90 && /residen|fellowship|grant|award|prize|commission/i.test(s) && !/[.?!:]$/.test(s) && !MENU_WORDS.test(s) && s.split(/\s+/).length > 1 && /\p{Lu}/u.test(s) && !/guideline|deadline|fees?\b|dates|experience|schedule|calendar|studios|past|current|alumni|for\s+residenc|instructions|support|apply/i.test(s));
    const word = /(residenc(?:y|ies)|fellowship|grant|award|prize|commission)s?\b/i.exec(page.title || '');
    if (word && site) put('name', new RegExp(word[1], 'i').test(site) ? site : `${site} ${word[1].replace(/ies$/, 'y')}`, page.title, 'low', 'put together from the name of the site and the heading');
    else if (h) put('name', clean(h), h, 'low', 'the page has no title of its own; this is a heading in it');
    else if (site || page.title) put('name', site || clean(page.title), page.title || site, 'low', 'the page has no title of its own');
    return;
  }
  const l = full.map((x) => bare(x.s)).find((s, i) => s.length > 2 && !(i && /^(?:deadline|dates?|closing|due|where|when|location|fee)\b/i.test(s)) && !/^(?:\d{1,2}[.\s]|\p{L}{3,9}\.?\s+\d{1,2},?\s+\d{4}\W*$)/u.test(s) && !MENU_WORDS.test(s) && !/^(?:skip\s+to|https?:|menu\b|search\b)/i.test(s)) || (full[0] ? bare(full[0].s) : '');
  if (!l) return;
  const c = clean(l);
  // a first line that is already a whole sentence is text, not a name
  put('name', c.slice(0, 90), l, named.test(c) && c.length < 90 && !/[.!?]$/.test(c) ? 'high' : 'low');
}

// ---- who may apply ----------------------------------------------------------------------------------------------
const ELIGIBLE = /\b(?:in)?eligib(?:le|ility)\b|\bwho\s+(?:can|may|should)\s+apply\b|\b(?:is|are)\s+open\s+to\b|\bapplicants?\s+must\b|\b(?:artists?|applicants?)\b[^.\n]{0,60}\b(?:can|may)\s+apply\b|\bopen\s+(?:to|for)\s+(?:all\s+)?(?:\w+\s+)?(?:artists?|applicants|anyone|composers|musicians)\b/i;
const WHO = /\b(?:artists|composers?|musicians?|writers?|performers?|curators?|designers?|researchers?|scholars?|practitioners?|individuals|collectives?|duos?|groups|ensembles?|applicants?|students?|graduates?|citizens?|nationals|residents|anyone|everyone|you|years\s+(?:old|of\s+age)|aged?|based\s+in|living\s+in)\b/i;
// says who may apply, and is not just another label under the heading
const telling = (s) => ELIGIBLE.test(s) || (WHO.test(s) && /[.,;]|\b(?:must|is|are|can|may|over|from|based|living|with)\b/i.test(s));
function readEligibility(put, full, labelled, sentence, t, lineAt) {
  const lab = labelled(/^(?:eligibility|who\s+(?:can|may|should)\s+apply\??|who\s+is\s+eligible\??|eligible\s+(?:applicants|artists)|open\s+to)(?=\s*(?:[:|]|$))/i, 700);
  if (lab && lab.value.split(/\s+/).length >= 4 && (!lab.below || telling(lab.value))) { put('eligibility', lab.value.slice(0, 600), lab.text, 'high'); return; }
  for (let n = 0; n < full.length; n++) {
    const l = full[n], b = bare(l.s);
    if (l.furniture || b.length > 60 || !(l.head || b.endsWith(':') || b.split(/\s+/).length < 6) || !/\beligib|who\s+(?:can|may|should)\s+apply/i.test(b)) continue;
    const take = [];
    for (let k = n + 1; k < full.length && k < n + 9 && !full[k].head && take.join(' ').length < 420; k++) { const s = bare(full[k].s); if (s.split(/\s+/).length >= 4) take.push(s); else if (take.length) break; }
    if (take.length && telling(take.join(' ')) && take.join(' ').length > 25) { const v = take.join(' '); put('eligibility', v.length > 600 ? v.slice(0, 600).replace(/\s+\S*$/, '') + ' …' : v, `${b}: ${take[0]}`, 'high'); return; }
  }
  const hits = [];
  const re = new RegExp(ELIGIBLE.source, 'gi');
  let m;
  while ((m = re.exec(t)) && hits.length < 3) { if (lineAt(m.index).furniture) continue; const s = sentence(m.index); if (s.split(/\s+/).length > 5 && !/open\s+to\s+the\s+public|projects?\s+(?:at\s+any\s+stage\s+)?are\s+eligible|see\s+eligib|review\b/i.test(s) && !hits.includes(s)) hits.push(s); }
  if (hits.length) put('eligibility', hits.join(' ').slice(0, 600), hits[0], 'low', 'taken from single sentences');
}

// ---- documents --------------------------------------------------------------------------------------------------
const ASKS = /\b(?:submit|send|include[sd]?|including|upload|provide|attach|required?|requires|must|asked|prepare|consists?|need(?:ed)?|please|supply|enclose|e-?mail|components?|comprise[sd]?|accompanied)\b/i;
const SECTION = /\b(?:appl(?:y|ication)|submi(?:t|ssion)|require[dm]|materials|documents?|documentation|checklist|what\s+(?:to|we)|portfolio|proposal)\b/i;
function readDocuments(out, full) {
  const small = full.reduce((n, l) => n + l.s.length, 0) < 1600;
  const seen = new Map();
  let section = false, lead = 0;
  full.forEach((l) => {
    const b = bare(l.s);
    if (l.furniture) return;
    if (l.head) { section = SECTION.test(b) && !/deadline|fee|faq|resources|dates/i.test(b); lead = 0; }
    else if (b.endsWith(':')) lead = ASKS.test(b) || SECTION.test(b) ? 16 : lead;
    else if (lead) lead--;
    const item = /^\s*(?:[-•*]|\d+[.)])\s/.test(l.s);
    // sentence by sentence, so that a limit lands on the right document
    let told = null;
    for (const chunk of b.split(rx(String.raw`(?<=[.;!?])\s+`))) {
      const hits = DOCS.map(([label, re]) => ({ label, m: chunk.match(re) })).filter((h) => h.m);
      if (!hits.length) {
        // "(…, etc. Maximum 4 pages)": a limit in a sentence of its own is about the document before it
        const l = told && !told.limit && !told.note && /^\W*(?:max|up\s+to|no\s+more|not\s+more|limit|about|approx|\d)/i.test(chunk) && findLimit(chunk);
        if (l) { if (l.unit === 'pages') told.note = `${l.n} page${l.n > 1 ? 's' : ''}`; else told.limit = l; }
        continue;
      }
      const limited = !!findLimit(chunk);
      const asked = small || ASKS.test(chunk) || ((lead || section) && (item || b.length < 220)) || (limited && b.length < 200);
      const only = hits.length > 1 && limited ? findLimit(chunk) : null;
      if (!asked || (/\?$/.test(chunk) && !limited) || (chunk.length < 60 && l.head) || /\b(?:do\s+not|don['’]t|no\s+need|not\s+required|cannot|optional\s+later|by\s+(?:submitting|sending|applying)|bear\s+in\s+mind)\b/i.test(chunk)) continue;
      for (const { label, m } of hits) {
        if (label === 'Project proposal' && /^\s*proposal\b/i.test(m[0]) && hits.some((h) => h.label === 'Budget') && !/proposal/i.test(chunk.replace(/budget\s+proposal/i, ''))) continue;
        if (label === 'Project proposal' && !small && /^proposal$/i.test(m[0]) && !item && !limited && !/\b(?:a|your|the|written|short|brief)\s+(?:\w+\s+)?proposal\b/i.test(chunk)) continue;
        // the limit that belongs to this document: the nearest one after its name, else the nearest before
        const after = chunk.slice(m.index + m[0].length, m.index + m[0].length + 70);
        const before = chunk.slice(Math.max(0, m.index - 40), m.index);
        const cut = (s) => s.split(/[,;](?!\d)|\band\b/);
        const stop = hits.length > 1 ? cut(after)[0] : after;
        let limit = findLimit(stop) || (hits.length === 1 ? findLimit(before) : findLimit(cut(before).pop()));
        // one limit for several documents, at the end of the line: it goes with the first
        const shared = only && m.index === Math.min(...hits.map((h) => h.m.index)) && !hits.some((h) => findLimit(cut(chunk.slice(h.m.index + h.m[0].length, h.m.index + h.m[0].length + 70))[0]) || findLimit(cut(chunk.slice(Math.max(0, h.m.index - 40), h.m.index)).pop()));
        if (shared) limit = only;
        const count = label === 'Work samples' ? /(?:up\s+to\s+|maximum\s+(?:of\s+)?|max\.?\s+)?\b\d{1,2}(?:\s?[-–]\s?\d{1,2}|\s+to\s+\d{1,2})?\s+(?:\w+\s+)?(?:images|works?\b(?!\s+samples)|work\s+samples|samples|tracks|files|minutes|videos|pieces)\b/i.exec(chunk) : null;
        const note = limit && limit.unit === 'pages' ? `${limit.n} page${limit.n > 1 ? 's' : ''}` : count ? count[0].trim() : '';
        const r = { label, limit: limit && limit.unit !== 'pages' ? limit : null, note, evidence: chunk.slice(0, 300) };
        const had = seen.get(label);
        if (!had) { seen.set(label, r); out.requirements.push(r); if (m.index === Math.min(...hits.map((h) => h.m.index))) told = r; }
        else if (!had.limit && !had.note && (r.limit || r.note)) Object.assign(had, r);           // named first, its limit given further down
      }
    }
  });
  if (out.requirements.length) { out.evidence.requirements = out.requirements.map((r) => r.evidence).filter((x, i, a) => a.indexOf(x) === i).join(' / ').slice(0, 900); out.sure.requirements = small || out.requirements.some((r) => r.limit || r.note) || out.requirements.length > 2 ? 'high' : 'low'; }
}
