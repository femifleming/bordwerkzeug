// What the app keeps: notebooks (plain ones, and applications with a deadline, a status and a list of required
// documents), notes, templates, settings. Plus the small sums on top of them: countdowns, search, letter morphs.
import { countFor, snippet, plain } from './text.js';

export const uid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 8);

// an application moves through these like a flight through its phases
export const STATUSES = [
  { id: 'idea', code: 'IDE', label: 'idea' },
  { id: 'research', code: 'RSC', label: 'research' },
  { id: 'draft', code: 'DRF', label: 'drafting' },
  { id: 'review', code: 'REV', label: 'review' },
  { id: 'ready', code: 'RDY', label: 'ready to send' },
  { id: 'sent', code: 'SNT', label: 'sent' },
  { id: 'accepted', code: 'ACC', label: 'accepted' },
  { id: 'declined', code: 'DEC', label: 'declined' },
];
export const statusOf = (id) => STATUSES.find((s) => s.id === id) || STATUSES[0];
export const TYPES = ['residency', 'grant', 'fellowship', 'open call', 'commission', 'prize', 'school', 'job', 'other'];
export const UNITS = ['words', 'chars'];

export const DEFAULT_SETTINGS = {
  theme: 'dark',            // dark | light | auto
  scheme: 'flight',         // the colours: flight (the first look, the default) and the others in SCHEMES; each has dark and light
  font: 'mono',             // mono | sans | serif
  size: 15,
  measure: 72,              // line length in characters
  live: true,               // check while typing
  correctAfter: 0,          // seconds after which a misspelt word you typed is put right by itself; 0 = never
  spelling: true, grammar: true, punctuation: true, style: true, jargon: true, repeat: true,
  long: 40,                 // words in a sentence before it is marked; 0 = never
  language: 'auto',
  motion: true,
  autocomplete: true,
  autosort: true,           // notes that changed are sorted again by themselves
  autosortModel: true,      // and what stays unsure is asked of the model, if it runs on this computer
  lookup: false,            // names may be looked up in Wikidata
  brain: 'mac',             // the model that is asked: the Mac's own, or server = the address below
  endpoint: 'http://localhost:1234/v1',
  model: '',
  autoVersion: 10,          // minutes of writing between automatic versions
  reminders: true,          // macOS notifications before deadlines and events
  remindDays: [14, 7, 2, 0],  // days before a deadline; 0 = the day itself
  sky: true,                // the planets in the planner: when they run backwards
  skyPlanets: ['mercury', 'venus', 'mars', 'jupiter', 'saturn', 'uranus', 'neptune', 'pluto'],
  remindHour: 9,
  autosort: true,           // once the organiser was used: new notes are sorted by themselves, with the rules on this Mac
  autosortModel: false,     // and by the local model as well
  lookup: false,            // names may be looked up on wikidata.org
  mirrorDir: '',            // a second folder which gets a copy of each day's backup
};

export const TEMPLATES = [
  { id: 'statement', name: 'Artist statement', limit: { n: 300, unit: 'words' }, body:
`-- What do you make, with what, and why does it matter to you? Plain words. A stranger should be able to picture the work.
-- These lines that start with two dashes are notes to yourself: they are never counted and never exported.

# What I make

# How I make it

# Why
` },
  { id: 'proposal', name: 'Project proposal', limit: { n: 500, unit: 'words' }, body:
`-- Answer the question they asked. Paste their prompt into the prompt field above so it stays in view.

# What I will do

# Why here, why now
-- Name the place: its tools, people, landscape, archive. Why this residency and not another?

# What will exist at the end

# How it builds on earlier work
` },
  { id: 'bio-short', name: 'Bio, short', limit: { n: 100, unit: 'words' }, body:
`-- Third person. Who you are, what you make, where you studied or showed, where you live. One paragraph.

` },
  { id: 'bio-long', name: 'Bio, long', limit: { n: 250, unit: 'words' }, body:
`-- Third person. First sentence: name, what you make, where you are based.
-- Then: education, selected exhibitions or performances, awards, residencies, current work.

` },
  { id: 'cover', name: 'Cover letter', limit: null, body:
`Dear selection committee,

-- First paragraph: what you are applying for and the one reason you fit.

-- Second paragraph: what you would do there, concretely.

-- Third paragraph: what you bring, and thanks.

Kind regards,
` },
  { id: 'budget', name: 'Budget', limit: null, body:
`-- One line per cost. Keep the sum honest and round.

# Income
- Grant requested:
- Own contribution:
- Other funding:

# Costs
- Materials:
- Travel:
- Accommodation:
- Fees (yours and others'):
- Documentation:
- Contingency (5 to 10 percent):

# Total
` },
  { id: 'timeline', name: 'Timeline', limit: null, body:
`# Before
- [ ]

# During
- Week 1:
- Week 2:
- Week 3:
- Week 4:

# After
- [ ]
` },
  { id: 'description', name: 'Project description', limit: { n: 300, unit: 'words' }, body:
`-- One project, said so that someone who has never heard your work can picture it.
-- First sentence: what it is (a performance, an installation, an instrument, a multichannel piece) and what it is called.

# What it is

# How it is made and heard
-- Instruments, software, speakers, channels, the room. What does a listener do, and for how long?

# What it asks, and of whom
-- The question the work carries. One paragraph of ideas is enough; let the rest be the work.

# What it becomes here
-- What this place, its tools and its people make possible that home does not.
` },
  { id: 'technical', name: 'Technical support needs', limit: { n: 150, unit: 'words' }, body:
`-- Short and exact. A technician should be able to prepare the room from this note alone.

# What I bring

# What I need from you
- [ ] table and power
- [ ] speakers / PA: how many, stereo or multichannel
- [ ] mixer, cables, stands
- [ ] projection, light, darkness

# Help I would like
-- Fabrication, recording, transmission, studio time, someone to learn from.
` },
  { id: 'interest', name: 'Statement of interest', limit: { n: 500, unit: 'words' }, body:
`-- Why this programme, why now. Name the place in the first two sentences.

# Why here
-- Its tools, land, archive, people, history. Something only this place has.

# What I will do with the time

# What I bring to the others
-- Workshops, listening sessions, an open studio, skills you can share.

# What comes after
` },
  { id: 'workshop', name: 'Workshop proposal', limit: { n: 350, unit: 'words' }, body:
`# Title

# What people will do
-- Step by step, in the order of the session. What do they hold, build, play, listen to?

# Who it is for
-- How many people, what they need to know beforehand (ideally nothing), what they should bring.

# What they leave with

# What it needs
-- Length, room, tables, power, materials and their cost per person.
` },
  { id: 'goals', name: 'Residency goals', limit: { n: 400, unit: 'words' }, body:
`-- What will be different at the end of the residency? Say it as things that will exist, not as hopes.

# What I will make

# What I want to learn

# How I will use the place and the people

# What I will share before I leave
` },
  { id: 'samples', name: 'Work sample descriptions', limit: null, body:
`-- One block per work. Jurors listen for a minute or two: tell them where to start.

# 01
Title, year
Format: stereo / multichannel / video, duration
Listen from 00:00 to 00:00
My role: composer, performer, instrument builder
Instruments and tools:
-- Then one or two sentences on what it is and where it was performed or shown.

# 02
Title, year
Format: , duration
Listen from 00:00 to 00:00
My role:
Instruments and tools:
` },
  { id: 'reference', name: 'Reference request', limit: null, body:
`Hello ,

I am applying to  (deadline ). Would you be willing to write a letter of support?

-- What they should mention, and how to send it. Attach your statement and CV. Ask at least three weeks ahead.

Thank you,
` },
  { id: 'sorter', name: 'Thought sorter', limit: null, body:
`-- Empty your head first, sort after. Move sections with ctrl-cmd-up and ctrl-cmd-down.

# Everything, unsorted
-

# What actually matters

# Next steps
- [ ]

# Parked
` },
  { id: 'callnotes', name: 'Open call notes', limit: null, body:
`# What they offer

# What they ask for
- [ ]

# Who decides, and what they picked before

# Why I fit

# Questions to ask them
` },
];

// documents an application can ask for; the ones with a template become notes you write in the app
export const REQUIREMENTS = [
  { label: 'Artist statement', template: 'statement' }, { label: 'Project proposal', template: 'proposal' },
  { label: 'Bio', template: 'bio-short' }, { label: 'CV', template: null }, { label: 'Work samples', template: null },
  { label: 'Image list', template: 'samples' }, { label: 'Budget', template: 'budget' }, { label: 'Timeline', template: 'timeline' },
  { label: 'References', template: null }, { label: 'Cover letter', template: 'cover' }, { label: 'Website and links', template: null },
  { label: 'Project description', template: 'description' }, { label: 'Technical support needs', template: 'technical' }, { label: 'Statement of interest', template: 'interest' },
  { label: 'Work sample descriptions', template: 'samples' }, { label: 'Workshop proposal', template: 'workshop' }, { label: 'Residency goals', template: 'goals' },
];

export function newNote(notebookId, fields = {}) {
  const now = Date.now();
  return { id: uid(), notebookId, title: '', body: '', tags: [], pinned: false, created: now, modified: now, limit: null, prompt: '',
    trashed: false, ignored: [], caret: [0, 0], scroll: 0, ...fields };
}

export function newNotebook(name, kind = 'notebook') {
  const nb = { id: uid(), name, kind, created: Date.now() };
  if (kind === 'application') nb.app = { org: '', type: 'residency', deadline: '', status: 'idea', location: '', amount: '', fee: '', url: '', notes: '', requirements: [] };
  return nb;
}

export function newLibrary() {
  return { version: 1, notebooks: [newNotebook('Inbox', 'inbox'), newNotebook('Materials', 'materials'), newNotebook('Notes', 'notebook')],
    dictionary: [], settings: { ...DEFAULT_SETTINGS } };
}

export const WELCOME = `# Flugschreiber
A place to think and to write applications: residencies, grants, open calls.

# Write
Lines that start with # are sections; they appear in the column on the left, and cmd-alt-up / cmd-alt-down jump between them.
-- A line that starts with two dashes is a note to yourself. It is never counted and never exported.
- [ ] A line like this is a checkbox: cmd-click the brackets to tick it.
Give a note a word limit in the inspector (cmd-I) and the meter in the header counts down.

# Check
Spelling, grammar, punctuation and style are marked while you write. Hover a mark, or press cmd-. on it, to fix it.
cmd-; sweeps the whole note. shift-cmd-; reviews every mark one at a time.
cmd-L is the lens: move the pointer over the text to see nouns, verbs and the rest.

# Apply
Paste the link of an open call into the line at the top of the planner (cmd-2). The page is read, you look over what
was found, and the application is there: its deadline, the documents it asks for and their word limits.
The board (cmd-3) lists every application by deadline, the dossier (cmd-4) holds one of them.
Keep your bio, statement and CV in Materials, and pull them into any note with cmd-K.

# Remember
Everything saves by itself. cmd-S keeps a version you can go back to (inspector > versions).
`;

export function seed(lib) {
  const by = (kind) => lib.notebooks.find((n) => n.kind === kind);
  const notes = [];
  const welcome = newNote(by('notebook').id, { title: 'Welcome', body: WELCOME });
  notes.push(welcome);
  const mat = by('materials').id;
  const t = (id) => TEMPLATES.find((x) => x.id === id);
  notes.push(newNote(mat, { title: 'Bio, 100 words', body: t('bio-short').body, limit: { ...t('bio-short').limit }, created: welcome.created - 3, modified: welcome.modified - 3 }));
  notes.push(newNote(mat, { title: 'Bio, 250 words', body: t('bio-long').body, limit: { ...t('bio-long').limit }, created: welcome.created - 2, modified: welcome.modified - 2 }));
  notes.push(newNote(mat, { title: 'Artist statement', body: t('statement').body, limit: { ...t('statement').limit }, created: welcome.created - 1, modified: welcome.modified - 1 }));
  return notes;
}

// ---- dates ---------------------------------------------------------------------------------------------------
const MON3 = ['JAN', 'FEB', 'MAR', 'APR', 'MAY', 'JUN', 'JUL', 'AUG', 'SEP', 'OCT', 'NOV', 'DEC'];
export const todayIso = (now = new Date()) => `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;
export function daysUntil(isoDate, now = new Date()) {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(isoDate || '');
  if (!m) return null;
  const a = Date.UTC(+m[1], +m[2] - 1, +m[3]), b = Date.UTC(now.getFullYear(), now.getMonth(), now.getDate());
  return Math.round((a - b) / 86400000);
}
export function countdown(isoDate, now = new Date()) {
  const d = daysUntil(isoDate, now);
  if (d === null) return '';
  if (d === 0) return 'TODAY';
  return d > 0 ? 'T-' + d : 'T+' + -d;
}
export function fmtDate(isoDate, now = new Date()) {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(isoDate || '');
  if (!m) return '';
  return `${m[3]} ${MON3[+m[2] - 1]}` + (+m[1] !== now.getFullYear() ? ' ' + m[1] : '');
}
// what a person types into the deadline field: 2027-01-15, 15 jan, jan 15 2027, 15/1, 1/15/27, tomorrow, +10
export function parseDate(input, now = new Date()) {
  const s = (input || '').trim().toLowerCase();
  if (!s) return '';
  const mk = (y, m, d) => (m >= 0 && m < 12 && d >= 1 && d <= 31 ? `${y}-${String(m + 1).padStart(2, '0')}-${String(d).padStart(2, '0')}` : null);
  const next = (m, d) => (new Date(now.getFullYear(), m, d) < new Date(now.getFullYear(), now.getMonth(), now.getDate()) ? now.getFullYear() + 1 : now.getFullYear());
  let m;
  if ((m = /^(\d{4})-(\d{1,2})-(\d{1,2})$/.exec(s))) return mk(+m[1], +m[2] - 1, +m[3]);
  if (s === 'today') return todayIso(now);
  if (s === 'tomorrow') return todayIso(new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1));
  if ((m = /^\+(\d+)$/.exec(s))) return todayIso(new Date(now.getFullYear(), now.getMonth(), now.getDate() + +m[1]));
  const mon = (t) => MON3.findIndex((x) => x.toLowerCase() === t.slice(0, 3));
  if ((m = /^(\d{1,2})(?:st|nd|rd|th)?\s+([a-z]{3,})\.?,?(?:\s+(\d{2,4}))?$/.exec(s))) { const mo = mon(m[2]), d = +m[1]; return mo < 0 ? null : mk(m[3] ? (+m[3] < 100 ? 2000 + +m[3] : +m[3]) : next(mo, d), mo, d); }
  if ((m = /^([a-z]{3,})\.?\s+(\d{1,2})(?:st|nd|rd|th)?,?(?:\s+(\d{2,4}))?$/.exec(s))) { const mo = mon(m[1]), d = +m[2]; return mo < 0 ? null : mk(m[3] ? (+m[3] < 100 ? 2000 + +m[3] : +m[3]) : next(mo, d), mo, d); }
  if ((m = /^(\d{1,2})[\/.](\d{1,2})(?:[\/.](\d{2,4}))?$/.exec(s))) {
    const dayFirst = s.includes('.') || +m[1] > 12;
    const mo = (dayFirst ? +m[2] : +m[1]) - 1, d = dayFirst ? +m[1] : +m[2];
    return mk(m[3] ? (+m[3] < 100 ? 2000 + +m[3] : +m[3]) : next(mo, d), mo, d);
  }
  return null;
}

// ---- applications --------------------------------------------------------------------------------------------
export function requirementProgress(nb, notesById) {
  const reqs = (nb.app && nb.app.requirements) || [];
  let done = 0, words = 0;
  for (const r of reqs) {
    if (r.done) done++;
    const n = r.noteId && notesById.get(r.noteId);
    if (n) words += countFor(n.body, 'words');
  }
  return { done, total: reqs.length, words };
}

// board order: what is due next first, then the undated, then what is over (sent long ago, accepted, declined)
export function boardOrder(notebooks, now = new Date()) {
  const apps = notebooks.filter((n) => n.kind === 'application');
  const rank = (n) => {
    const over = ['accepted', 'declined'].includes(n.app.status);
    const d = daysUntil(n.app.deadline, now);
    // what is behind you: the most recent first, by the day it was sent (or was due)
    const ago = () => { const t = Date.parse(n.app.submitted || n.app.deadline || ''); return Number.isFinite(t) ? (now.getTime() - t) / 86400000 : 1e9; };
    if (over) return [3, ago()];
    if (d === null && n.app.status === 'sent') return [3, ago()];
    if (d === null) return [2, 0];
    if (d < 0 && n.app.status === 'sent') return [3, ago()];
    return [d < 0 ? 0 : 1, d];
  };
  return apps.map((n) => ({ n, r: rank(n) })).sort((a, b) => a.r[0] - b.r[0] || a.r[1] - b.r[1] || a.n.name.localeCompare(b.n.name)).map((x) => x.n);
}

// ---- search --------------------------------------------------------------------------------------------------
export function parseQuery(q) {
  const out = { terms: [], tags: [] };
  for (const m of (q || '').matchAll(/"([^"]+)"|(\S+)/g)) {
    const t = (m[1] || m[2]).toLowerCase();
    if (!m[1] && (t.startsWith('tag:') || t.startsWith('#'))) { const tag = t.replace(/^tag:|^#/, ''); if (tag) out.tags.push(tag); }
    else out.terms.push(t);
  }
  return out;
}
export function search(notes, q) {
  const { terms, tags } = parseQuery(q);
  if (!terms.length && !tags.length) return notes;
  const out = [];
  for (const n of notes) {
    if (!tags.every((t) => (n.tags || []).some((x) => x.toLowerCase() === t))) continue;
    const title = (n.title || '').toLowerCase(), body = (n.body || '').toLowerCase(), tagText = (n.tags || []).join(' ').toLowerCase();
    let score = tags.length, ok = true;
    for (const t of terms) {
      const inTitle = title.includes(t), inBody = body.includes(t), inTags = tagText.includes(t);
      if (!inTitle && !inBody && !inTags) { ok = false; break; }
      score += (inTitle ? 5 : 0) + (inTags ? 3 : 0) + (inBody ? Math.min(4, body.split(t).length - 1) : 0);
    }
    if (ok) out.push({ n, score });
  }
  return out.sort((a, b) => b.score - a.score || b.n.modified - a.n.modified).map((x) => x.n);
}

// where in the body the query first shows, with a little text around it
export function hitSnippet(note, q) {
  const { terms } = parseQuery(q);
  const body = note.body || '';
  for (const t of terms) {
    const i = body.toLowerCase().indexOf(t);
    if (i >= 0) { const s = Math.max(0, i - 30); return (s ? '…' : '') + body.slice(s, i + t.length + 70).replace(/\s+/g, ' '); }
  }
  return snippet(body);
}

export const noteTitle = (n) => (n.title && plain(n.title).trim()) || snippet(n.body, 48) || 'untitled';

// notes that mention this one as [[Title]]
export function backlinks(note, notes) {
  const t = noteTitle(note).toLowerCase();
  if (!t) return [];
  return notes.filter((n) => n.id !== note.id && !n.trashed && (n.body || '').toLowerCase().includes('[[' + t + ']]'));
}

// ---- letter morph --------------------------------------------------------------------------------------------
// How one word turns into another: letters the two share slide to their new place, the rest leave or arrive.
// Returns [{ ch, from, to }] with from/to = position in the old/new word, or -1.
export function morphPlan(a, b) {
  const A = [...a], B = [...b];
  const L = Array.from({ length: A.length + 1 }, () => new Array(B.length + 1).fill(0));
  for (let i = A.length - 1; i >= 0; i--) for (let j = B.length - 1; j >= 0; j--) {
    L[i][j] = A[i].toLowerCase() === B[j].toLowerCase() ? L[i + 1][j + 1] + 1 : Math.max(L[i + 1][j], L[i][j + 1]);
  }
  const out = [];
  let i = 0, j = 0;
  while (i < A.length && j < B.length) {
    if (A[i].toLowerCase() === B[j].toLowerCase()) { out.push({ ch: B[j], old: A[i], from: i, to: j }); i++; j++; }
    else if (L[i + 1][j] >= L[i][j + 1]) { out.push({ ch: A[i], from: i, to: -1 }); i++; }
    else { out.push({ ch: B[j], from: -1, to: j }); j++; }
  }
  while (i < A.length) { out.push({ ch: A[i], from: i, to: -1 }); i++; }
  while (j < B.length) { out.push({ ch: B[j], from: -1, to: j }); j++; }
  return out;
}

// safe file name for an exported note
export const fileName = (s) => (s || 'untitled').replace(/[\/\\:*?"<>|\n\r]+/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 80) || 'untitled';
