// Reads the text of an open call (pasted from a website or an e-mail) and pulls out what an application needs:
// the deadline, the fee, the money, the documents asked for and their word limits. It is a careful guess, shown
// to the person before anything is created.

const MONTHS = ['january', 'february', 'march', 'april', 'may', 'june', 'july', 'august', 'september', 'october', 'november', 'december'];
const MON = '(jan(?:uary)?|feb(?:ruary)?|mar(?:ch)?|apr(?:il)?|may|jun(?:e)?|jul(?:y)?|aug(?:ust)?|sep(?:t(?:ember)?)?|oct(?:ober)?|nov(?:ember)?|dec(?:ember)?)';
const monthIndex = (s) => MONTHS.findIndex((m) => m.startsWith(s.toLowerCase().slice(0, 3)));
const iso = (y, m, d) => `${y}-${String(m + 1).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
const valid = (y, m, d) => m >= 0 && m < 12 && d >= 1 && d <= 31 && y > 2000 && y < 2100;

// every date in the text: [{ index, date: 'YYYY-MM-DD' }]. A date without a year means its next occurrence.
export function findDates(text, today = new Date()) {
  const out = [];
  const year = (y, m, d) => {
    if (y) return +y < 100 ? 2000 + +y : +y;
    const t = new Date(today.getFullYear(), today.getMonth(), today.getDate());
    return new Date(today.getFullYear(), m, d) < t ? today.getFullYear() + 1 : today.getFullYear();
  };
  const push = (index, y, m, d) => { if (valid(y, m, d) && !out.some((o) => Math.abs(o.index - index) < 4)) out.push({ index, date: iso(y, m, d) }); };
  let m;
  const a = new RegExp(`\\b${MON}\\.?\\s+(\\d{1,2})(?!\\d)(?:st|nd|rd|th)?(?:,?\\s+(\\d{4}))?`, 'gi');     // January 15, 2027
  while ((m = a.exec(text))) { const mo = monthIndex(m[1]), d = +m[2]; push(m.index, year(m[3], mo, d), mo, d); }
  const b = new RegExp(`\\b(\\d{1,2})(?:st|nd|rd|th)?\\s+(?:of\\s+)?${MON}\\.?(?:,?\\s+(\\d{4}))?`, 'gi');   // 15 January 2027
  while ((m = b.exec(text))) { const mo = monthIndex(m[2]), d = +m[1]; push(m.index, year(m[3], mo, d), mo, d); }
  const c = /\b(\d{4})-(\d{2})-(\d{2})\b/g;                                                                  // 2027-01-15
  while ((m = c.exec(text))) push(m.index, +m[1], +m[2] - 1, +m[3]);
  const d = /\b(\d{1,2})[\/.](\d{1,2})[\/.](\d{2,4})\b/g;                                                    // 1/15/2027 or 15.01.2027
  while ((m = d.exec(text))) {
    let p = +m[1], q = +m[2];
    const dayFirst = m[0].includes('.') || p > 12;
    const [mo, day] = dayFirst ? [q - 1, p] : [p - 1, q];
    push(m.index, year(m[3]), mo, day);
  }
  return out.sort((x, y) => x.index - y.index);
}

const DOCS = [
  ['Artist statement', /artist['’]?s?\s+statement/i],
  ['Project proposal', /(project|residency|research)\s+(proposal|description|plan|statement)|statement\s+of\s+(intent|purpose|interest)|letter\s+of\s+intent|\bproposal\b/i],
  ['Cover letter', /(cover|motivation)\s+letter|letter\s+of\s+motivation/i],
  ['Bio', /\bbio(graphy)?\b/i],
  ['CV', /\b(cv|c\.v\.|curriculum\s+vitae|r[ée]sum[ée])\b/i],
  ['Work samples', /work\s+samples?|portfolio|images?\s+of\s+(recent\s+)?work|samples?\s+of\s+(recent\s+)?work|documentation\s+of/i],
  ['Image list', /image\s+(list|descriptions?)|inventory\s+list|work\s+sample\s+descriptions?/i],
  ['Budget', /\bbudget\b/i],
  ['Timeline', /\btimeline\b|work\s?plan|project\s+schedule/i],
  ['References', /\breferences?\b|letters?\s+of\s+(recommendation|support|reference)|recommenders?/i],
  ['Website and links', /\b(website|links?\s+to)\b/i],
];

// "500 words", "max. 2,000 characters", "250-word", "two pages"
const NUMWORD = { one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, ten: 10 };
export function findLimit(s) {
  const m = s.match(/(\d[\d,.]*|one|two|three|four|five|six|ten)[\s-]*(words?|characters?|chars?|pages?)\b/i);
  if (!m) return null;
  const raw = m[1].toLowerCase();
  const n = NUMWORD[raw] || parseInt(raw.replace(/[,.](?=\d{3})/g, ''), 10);
  if (!n) return null;
  const u = m[2].toLowerCase();
  return { n, unit: u.startsWith('w') ? 'words' : u.startsWith('p') ? 'pages' : 'chars' };
}

export function parseCall(text, today = new Date()) {
  const out = { name: '', org: '', deadline: '', dates: [], fee: '', amount: '', url: '', email: '', requirements: [] };
  const t = text.replace(/\r/g, '');
  const lines = t.split('\n').map((l) => l.trim()).filter(Boolean);
  if (lines.length) out.name = lines[0].replace(/^#+\s*/, '').slice(0, 90);

  out.dates = findDates(t, today);
  // the deadline is the date nearest to a word that says so; otherwise the first date still to come
  const keys = [...t.matchAll(/deadline|due\b|apply\s+by|closes?\b|closing\s+date|submit(ted)?\s+by|no\s+later\s+than|applications?\s+(are\s+)?(due|close)/gi)].map((m) => m.index);
  let best = null;
  for (const d of out.dates) for (const k of keys) {
    const dist = d.index >= k ? d.index - k : (k - d.index) * 2;      // "Deadline: Jan 15" beats "Jan 15 ... deadline"
    if (dist < 160 && (!best || dist < best.dist)) best = { dist, date: d.date };
  }
  const todayIso = iso(today.getFullYear(), today.getMonth(), today.getDate());
  out.deadline = best ? best.date : (out.dates.find((d) => d.date >= todayIso) || out.dates[0] || { date: '' }).date;

  const money = '([$€£]\\s?\\d[\\d,.]*(?:\\s?(?:k|USD|EUR|GBP))?|\\d[\\d,.]*\\s?(?:USD|EUR|GBP|dollars|euros?))';
  if (/\b(no|without)\s+(application\s+|entry\s+|submission\s+)?fee|free\s+to\s+apply|no\s+fee/i.test(t)) out.fee = 'none';
  else {
    const f = t.match(new RegExp(`(?:application|entry|submission|processing)\\s+fee[^.\\n]{0,40}?${money}`, 'i')) || t.match(new RegExp(`${money}[^.\\n]{0,24}?(?:application|entry|submission)\\s+fee`, 'i'));
    if (f) out.fee = f[1].replace(/\s+/g, ' ');
  }
  const award = t.match(new RegExp(`(?:stipend|award|grant|honorarium|prize|fellowship|funding|bursary)[^.\\n]{0,50}?${money}`, 'i')) || t.match(new RegExp(`${money}[^.\\n]{0,30}?(?:stipend|award|grant|honorarium|prize|fellowship|bursary)`, 'i'));
  if (award && award[1] !== out.fee) out.amount = award[1].replace(/\s+/g, ' ');

  const url = t.match(/https?:\/\/[^\s)>\]]+/i);
  if (url) out.url = url[0].replace(/[.,;]+$/, '');
  const mail = t.match(/[\w.+-]+@[\w-]+\.[\w.-]*\w/);
  if (mail) out.email = mail[0];

  // documents: looked for sentence by sentence so that a limit lands on the right one
  const seen = new Set();
  for (const chunk of t.split(/\n|(?<=[.;!?])\s+/)) {
    const hits = DOCS.map(([label, re]) => ({ label, m: chunk.match(re) })).filter((h) => h.m);
    for (const { label, m } of hits) {
      if (seen.has(label)) continue;
      if (label === 'Project proposal' && /^\s*proposal\b/i.test(m[0]) && hits.some((h) => h.label === 'Budget') && !/proposal/i.test(chunk.replace(/budget\s+proposal/i, ''))) continue;
      // the limit that belongs to this document: the nearest one after its name, else the nearest before
      const after = chunk.slice(m.index + m[0].length, m.index + m[0].length + 70);
      const before = chunk.slice(Math.max(0, m.index - 40), m.index);
      const stop = hits.length > 1 ? after.split(/,|;|\band\b/)[0] : after;
      const limit = findLimit(stop) || (hits.length === 1 ? findLimit(before) : findLimit(before.split(/,|;|\band\b/).pop()));
      seen.add(label);
      out.requirements.push({ label, limit: limit && limit.unit !== 'pages' ? limit : null, note: limit && limit.unit === 'pages' ? `${limit.n} page${limit.n > 1 ? 's' : ''}` : '' });
    }
  }
  return out;
}
