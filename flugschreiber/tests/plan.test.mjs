// node tests/plan.test.mjs : the planner's dates and the backup files. No window, no files, nothing of the real library.
// Run it in more than one time zone: TZ=America/New_York node tests/plan.test.mjs
import * as P from '../web/js/core/plan.js';
import * as A from '../web/js/core/archive.js';

let pass = 0, fail = 0;
const ok = (name, cond, extra = '') => { if (cond) pass++; else { fail++; console.log('FAIL', name, extra); } };
const eq = (name, a, b) => ok(name, JSON.stringify(a) === JSON.stringify(b), `\n   got  ${JSON.stringify(a)}\n   want ${JSON.stringify(b)}`);
const NOW = '2026-12-25';
const ev = (id, date, more) => ({ id: `evt-${id}`, title: id, date, note: '', color: 'red', ...more });
const app = (id, a, more) => ({ id, name: `${id} residency`, kind: 'application', app: { status: 'drafting', requirements: [], ...a }, ...more });
const lib = (events, books = [], more) => ({ version: 1, notebooks: books, calendar: { events }, settings: {}, ...more });
const dates = (l, from, to, now = NOW) => P.items(l, new Map(), from, to, now).map((i) => i.date);
const words = (n) => Array(n).fill('word').join(' ');

// ---- items and repeats
eq('an event with nothing but the old keys', (({ kind, title, date, end, time, done, remind, late }) => ({ kind, title, date, end, time, done, remind, late }))(P.items(lib([ev('bare', '2027-01-02')]), new Map(), '2027-01-01', '2027-01-31', NOW)[0]),
  { kind: 'event', title: 'bare', date: '2027-01-02', end: '', time: '', done: false, remind: [7, 1], late: false });
eq('from and to are included', dates(lib([ev('a', '2027-01-01'), ev('b', '2027-01-31'), ev('c', '2027-02-01'), ev('d', '2026-12-31')]), '2027-01-01', '2027-01-31'), ['2027-01-01', '2027-01-31']);
eq('what began before and still runs', dates(lib([ev('a', '2026-12-20', { end: '2027-01-03' })]), '2027-01-01', '2027-01-31'), ['2026-12-20']);
eq('weekly over the spring change of the clocks', dates(lib([ev('w', '2027-03-07', { repeat: 'weekly' })]), '2027-03-01', '2027-04-05'), ['2027-03-07', '2027-03-14', '2027-03-21', '2027-03-28', '2027-04-04']);
eq('weekly over the autumn change', dates(lib([ev('w', '2027-10-24', { repeat: 'weekly' })]), '2027-10-20', '2027-11-15'), ['2027-10-24', '2027-10-31', '2027-11-07', '2027-11-14']);
eq('monthly on the 31st', dates(lib([ev('m', '2027-01-31', { repeat: 'monthly' })]), '2027-01-01', '2027-05-31'), ['2027-01-31', '2027-02-28', '2027-03-31', '2027-04-30', '2027-05-31']);
eq('monthly on the 31st in a leap year', dates(lib([ev('m', '2027-12-31', { repeat: 'monthly' })]), '2028-02-01', '2028-02-29'), ['2028-02-29']);
eq('yearly on 29 february', dates(lib([ev('y', '2024-02-29', { repeat: 'yearly' })]), '2027-01-01', '2028-12-31'), ['2027-02-28', '2028-02-29']);
eq('a repeat does not begin before its first day', dates(lib([ev('w', '2027-03-07', { repeat: 'weekly' })]), '2027-01-01', '2027-03-08'), ['2027-03-07']);
eq('an old repeat still comes', dates(lib([ev('w', '1990-01-01', { repeat: 'weekly' })]), '2027-01-04', '2027-01-10'), ['2027-01-04']);
eq('a repeat over several days that began before', dates(lib([ev('w', '2027-01-30', { end: '2027-02-02', repeat: 'monthly' })]), '2027-03-01', '2027-03-02'), ['2027-02-28']);
ok('keys are unique', (() => { const l = P.items(lib([ev('x', '2027-01-04', { repeat: 'weekly' }), ev('x', '2027-01-04')], [app('a', { deadline: '2027-02-01', opens: '2027-01-02', notify: '2027-03-01' })]), new Map(), '2027-01-01', '2027-12-31', NOW); return new Set(l.map((i) => i.key)).size === l.length; })());
{
  const bad = { notebooks: [null, {}, { kind: 'application' }, { id: 'x', kind: 'application', app: {} }, { id: 'y', kind: 'application', app: { deadline: 'soon', requirements: null, steps: 3 } }, { id: 'z', kind: 'application', app: { deadline: '2027-01-20', requirements: [null, {}, { label: 'CV' }] } }],
    calendar: { events: [null, 5, {}, { date: 'tomorrow' }, { date: '2027-13-01' }, { date: '2027-01-05' }, { id: 7, title: null, date: '2027-01-06', end: 'x', time: '25:99', repeat: 'often', remind: 'no' }] } };
  for (const [n, l] of [['nothing', undefined], ['null', null], ['empty', {}], ['no events', { calendar: {} }], ['bad', bad]]) {
    let e = ''; try { const i = P.items(l, new Map(), '2027-01-01', '2027-12-31', NOW); P.items(l, null, '', ''); P.clashes(l, NOW); P.today(l, null, NOW); P.reminders(l, null, new Date(2026, 11, 25)); P.toIcs(i); P.cvLines(l); P.stats(l); } catch (x) { e = x.stack; }
    ok(`a library with ${n} in it`, !e, e);
  }
  P.steps(null, null, NOW); P.steps({}, null, NOW); P.toIcs(null); pass++;
}

// ---- steps
{
  const reqs = [{ id: 'r1', label: 'Artist statement', limit: { n: 300, unit: 'words' }, noteId: 'n1' }, { id: 'r2', label: 'References' }, { id: 'r3', label: 'Project proposal', limit: { n: 900, unit: 'words' } }, { id: 'r4', label: 'CV', done: true }];
  const nb = app('a', { deadline: '2027-03-01', requirements: reqs }), notes = new Map([['n1', { id: 'n1', title: 's', body: words(290) }]]);
  const s = P.steps(nb, notes, NOW), by = Object.fromEntries(s.map((x) => [x.id, x]));
  eq('letters, last look and sending', [by.letters.date, by.check.date, by.send.date], ['2027-02-08', '2027-02-26', '2027-02-28']);
  ok('all steps lie between today and the deadline, in order', s.every((x, i) => x.date >= NOW && x.date < '2027-03-01' && (!i || s[i - 1].date <= x.date)), JSON.stringify(s));
  ok('the longer text gets the longer time', by.r3.date > by.r1.date && by.r4.done && !by.r1.done);
  eq('a step that was moved stays where it was put', P.steps({ ...nb, app: { ...nb.app, steps: { check: '2027-02-10' } } }, notes, NOW).filter((x) => x.moved).map((x) => [x.id, x.date]), [['check', '2027-02-10']]);
  ok('three days left: nothing falls before today or after the deadline', P.steps({ ...nb, app: { ...nb.app, deadline: '2026-12-28' } }, notes, NOW).every((x) => x.date >= NOW && x.date <= '2026-12-28'));
  ok('the deadline is today', P.steps({ ...nb, app: { ...nb.app, deadline: NOW } }, notes, NOW).every((x) => x.date === NOW));
  eq('sent: nothing left to do', P.steps({ ...nb, app: { ...nb.app, status: 'sent' } }, notes, NOW), []);
  eq('behind the deadline: nothing to plan', P.steps({ ...nb, app: { ...nb.app, deadline: '2026-12-01' } }, notes, NOW), []);
  eq('no deadline: no steps', P.steps(app('b', {}), notes, NOW), []);
  const before = JSON.stringify(nb); P.items(lib([], [nb]), notes, '2027-01-01', '2027-12-31', NOW); eq('nothing is changed', JSON.stringify(nb), before);
}

// ---- the day
{
  const l = lib([ev('talk', NOW, { kind: 'talk' }), ev('bill', '2026-12-20', { kind: 'task' }), ev('bill2', '2026-12-20', { kind: 'task', done: true }), ev('run', '2026-12-20', { end: '2026-12-28', kind: 'residency' }), ev('soon', '2026-12-30'), ev('far', '2027-02-01')],
    [app('a', { deadline: '2027-01-20' }), app('b', { status: 'sent', deadline: '2026-11-01', notify: '2027-01-15' }), app('c', { status: 'sent', deadline: '2026-10-01' })]);
  const t = P.today(l, new Map(), NOW), names = (x) => x.map((i) => i.title);
  ok('next is the next deadline', t.next && t.next.kind === 'deadline' && t.next.appId === 'a');
  ok('now: today and what runs', names(t.now).includes('talk') && names(t.now).includes('run') && !names(t.now).includes('soon'), names(t.now));
  ok('week: the seven days after today', names(t.week).includes('soon') && !names(t.week).includes('far') && !names(t.week).includes('talk'));
  eq('waiting: with a day first', t.waiting.map((i) => i.appId), ['b', 'c']);
  eq('late: open tasks', names(t.late), ['bill']);
  eq('an empty library', P.today({ notebooks: [] }, new Map(), NOW), { next: null, now: [], week: [], waiting: [], late: [] });
}

// ---- clashes
{
  const pair = (a, b) => P.clashes(lib([a, b]), NOW).length;
  const s = ev('stay', '2027-06-01', { kind: 'residency', end: '2027-06-30', city: 'Tidehum' });
  eq('a show during a stay elsewhere', P.clashes(lib([s, ev('gig', '2027-06-12', { kind: 'show', city: 'Fogport' })]), NOW).map((c) => [c.from, c.to]), [['2027-06-12', '2027-06-12']]);
  eq('in the same city it is none', pair(s, ev('gig', '2027-06-12', { kind: 'show', city: 'tidehum ' })), 0);
  eq('after it, none', pair(s, ev('gig', '2027-07-01', { kind: 'show', city: 'Fogport' })), 0);
  eq('the journey there belongs to the stay', pair(s, ev('train', '2027-06-01', { kind: 'travel' })), 0);
  eq('a journey in the middle does not', pair(s, ev('train', '2027-06-15', { kind: 'travel' })), 1);
  eq('a plain event is not in the way', pair(s, ev('birthday', '2027-06-15')), 0);
  eq('two stays of two applications', P.clashes(lib([], [app('a', { deadline: '2027-01-20', starts: '2027-06-01', ends: '2027-06-20' }), app('b', { status: 'accepted', starts: '2027-06-15', ends: '2027-07-10' })]), NOW).map((c) => [c.from, c.to]), [['2027-06-15', '2027-06-20']]);
  eq('declined does not count', P.clashes(lib([], [app('a', { status: 'declined', starts: '2027-06-01', ends: '2027-06-20' }), app('b', { status: 'accepted', starts: '2027-06-15', ends: '2027-07-10' })]), NOW), []);
}

// ---- reminders
{
  const now = new Date(2026, 11, 25, 12, 0).getTime();
  const l = lib([ev('early', '2027-01-10', { time: '07:00', remind: [0] }), ev('dst', '2027-03-28', { remind: [1, 0] }), ev('gone', '2026-12-20'), ev('done', '2027-01-10', { kind: 'task', done: true })], [app('a', { deadline: '2027-01-20', requirements: [{ id: 'r', label: 'CV' }] }), app('b', { status: 'sent', deadline: '2027-01-20' })]);
  const r = P.reminders(l, new Map(), now), at = (id) => r.filter((x) => x.id.startsWith(id)).map((x) => { const d = new Date(x.at); return `${d.getMonth() + 1}/${d.getDate()} ${d.getHours()}`; });
  ok('future only, soonest first, with unique ids', r.every((x, i) => x.at > now && (!i || r[i - 1].at <= x.at)) && new Set(r.map((x) => x.id)).size === r.length);
  eq('a deadline: 14, 7, 2 days before and the day itself, at nine', at('deadline:a'), ['1/6 9', '1/13 9', '1/18 9', '1/20 9']);
  eq('sent: no reminder of the deadline', at('deadline:b'), []);
  eq('nine stays nine over the change of the clocks', at('event:evt-dst'), ['3/27 9', '3/28 9']);
  eq('an early event rings before it begins', at('event:evt-early'), ['1/10 5']);
  ok('done and gone are quiet', !r.some((x) => /done|gone/.test(x.id)));
  eq('the chosen days and hour', P.reminders({ ...l, settings: { remindDays: [3], remindHour: 18 } }, new Map(), now).filter((x) => x.id.startsWith('deadline')).map((x) => new Date(x.at).getHours() + ':' + new Date(x.at).getDate()), ['18:17']);
  eq('switched off', P.reminders({ ...l, settings: { reminders: false } }, new Map(), now), []);
  eq('never more than sixty', P.reminders(lib(Array.from({ length: 80 }, (_, i) => ev(`e${i}`, '2027-02-01'))), new Map(), now).length, 60);
}

// ---- the calendar file
{
  const long = 'Über “Klang”; ein Abend, drei Räume \\ 🎧 '.repeat(8).trim();
  const l = lib([ev('long', '2027-02-28', { title: long, note: 'one\ntwo\r\nBEGIN:VEVENT', place: 'Hall; 2', city: 'Fogport', url: 'https://a.example/x?a=1,2' }), ev('hour', '2027-03-27', { time: '20:30' }), ev('days', '2027-12-30', { end: '2028-01-02' }), ev('w', '2027-01-04', { repeat: 'weekly' })], [app('a', { deadline: '2027-01-20', deadlineTime: '23:59', deadlineZone: 'ET', requirements: [{ id: 'r', label: 'CV' }] })]);
  const list = P.items(l, new Map(), '2027-01-01', '2028-01-31', NOW), ics = P.toIcs(list, new Date(0)), raw = ics.split('\r\n'), lines = ics.replace(/\r\n /g, '').split('\r\n');
  ok('every line ends with CRLF', ics.endsWith('END:VCALENDAR\r\n') && !/[^\r]\n|\r[^\n]/.test(ics));
  ok('no line is longer than 75 octets, no character is cut', raw.every((x) => Buffer.byteLength(x) <= 75) && !ics.includes('\ufffd'), Math.max(...raw.map((x) => Buffer.byteLength(x))));
  const stack = []; let sound = true;
  for (const x of lines) { const m = /^(BEGIN|END):(\w+)$/.exec(x); if (!m) { if (x && !/^[A-Z-]+(;[A-Z-]+=[^:;]+)*:/.test(x)) sound = x; continue; } if (m[1] === 'BEGIN') stack.push(m[2]); else if (stack.pop() !== m[2]) sound = x; }
  ok('blocks are closed, lines are properties', sound === true && !stack.length, sound);
  eq('one entry for each date', lines.filter((x) => x === 'BEGIN:VEVENT').length, list.length);
  const ids = lines.filter((x) => x.startsWith('UID:'));
  ok('every entry has an id of its own, the same the next time', new Set(ids).size === list.length && JSON.stringify(ids) === JSON.stringify(P.toIcs(list).replace(/\r\n /g, '').split('\r\n').filter((x) => x.startsWith('UID:'))));
  ok('commas, semicolons, backslashes and line ends are escaped', lines.includes(`SUMMARY:${long.replace(/[\\;,]/g, '\\$&')}`) && lines.includes('DESCRIPTION:one\\ntwo\\nBEGIN:VEVENT'));
  ok('a whole day ends on the next one', lines.includes('DTSTART;VALUE=DATE:20270228') && lines.includes('DTEND;VALUE=DATE:20270301') && lines.includes('DTEND;VALUE=DATE:20280103'));
  ok('an hour is an hour of the place', lines.includes('DTSTART:20270327T203000') && lines.includes('DURATION:PT1H'));
  ok('the hour of a deadline is in its title', lines.some((x) => /^SUMMARY:deadline: a residency \(23:59 ET\)$/.test(x)));
  ok('alarms have what they need', lines.filter((x) => x === 'BEGIN:VALARM').length === lines.filter((x) => /^TRIGGER:-?P/.test(x)).length && lines.includes('BEGIN:VALARM'));
  ok('an empty calendar', P.toIcs([], new Date(0)).startsWith('BEGIN:VCALENDAR\r\nVERSION:2.0\r\nPRODID:'));
}

// ---- cv and numbers
{
  const l = lib([ev('Night Signals', '2026-05-02', { kind: 'show', place: 'Hall 2', city: 'Fogport' }), ev('Reading group', '2025-02-03', { kind: 'workshop', repeat: 'weekly', city: 'Tidehum' }), ev('later', '2027-05-02', { kind: 'show' }), ev('dentist', '2026-05-02')],
    [app('Harbor', { status: 'accepted', org: 'Tidehum Arts', starts: '2026-06-01', ends: '2026-06-28', location: 'Tidehum' }), app('no', { status: 'declined', deadline: '2026-01-01' })]);
  const cv = P.cvLines(l, NOW);
  eq('cv: years, newest first', cv.map((y) => y.year), [2026, 2025]);
  eq('cv: the lines of a year', cv[0].lines.filter((x) => !x.startsWith('Reading')), ['Harbor residency @ Tidehum Arts, 1–28 jun ~ Tidehum', 'Night Signals @ Hall 2, 2 may ~ Fogport']);
  ok('cv: a series is one line a year', cv[1].lines.length === 1 && /^Reading group, 3 feb – 29 dec, \d+ times ~ Tidehum$/.test(cv[1].lines[0]), cv[1].lines[0]);
  const s = P.stats(lib([], [app('a', { status: 'sent', deadline: '2026-03-01', fee: '$25' }), app('b', { status: 'accepted', deadline: '2026-03-09', fee: '$1,040.50' }), app('c', { status: 'declined', deadline: '2026-07-01', fee: '€20' }), app('d', { deadline: '2026-07-01', fee: '$99' }), app('e', { status: 'sent', fee: 'none' })]));
  eq('stats', [s.sent, s.accepted, s.declined, s.waiting, s.fees, s.byMonth], [4, 1, 1, 2, '$1065.50 + €20', [0, 0, 2, 0, 0, 0, 1, 0, 0, 0, 0, 0]]);
}

// ---- backup files -------------------------------------------------------------------------------------------------
{
  const note = (id, body, more) => ({ id, notebookId: 'nb1', title: id, body, created: 1, modified: 1, trashed: false, ...more });
  const books = () => [{ id: 'inbox', name: 'Inbox', kind: 'inbox' }, { id: 'nb1', name: 'Field work', kind: 'notebook', oddKey: { a: 1 } }, app('ap1', { deadline: '2027-01-20', org: 'Tidehum Arts', requirements: [{ id: 'r1', label: 'CV' }] })];
  const L = () => ({ version: 1, notebooks: books(), calendar: { events: [ev('own', '2027-01-02', { appId: 'ap1' }), ev('loose', '2027-01-03')] }, dictionary: ['tidehum'], settings: { x: 1 }, future: 'kept' });
  const N = () => new Map([note('n1', 'first text', { tags: ['a'], odd: 5 }), note('n2', 'second'), note('n3', 'in the bin', { trashed: true }), note('n4', 'for the call', { notebookId: 'ap1' })].map((n) => [n.id, n]));
  const freeze = (x) => { if (x && typeof x === 'object') { Object.freeze(x); Object.values(x).forEach(freeze); } return x; };
  const land = (notes, r) => { const m = new Map(notes); for (const n of r.write) m.set(n.id, n); return m; };      // what the page does with the answer
  const texts = (m) => [...m.values()].map((n) => n.body);

  const file = JSON.parse(JSON.stringify(A.pack(L(), [...N().values()], ['nb1', 'ap1'], { n1: [{ ts: 5, auto: false, label: 'kept', title: 'n1', body: 'older', words: 1 }], zz: [{ ts: 1 }] })));
  eq('pack: what is in the file', [file.format, file.notebooks.map((n) => n.id), file.notes.map((n) => n.id), Object.keys(file.versions), file.events.map((e) => e.title)], ['flugschreiber', ['nb1', 'ap1'], ['n1', 'n2', 'n3', 'n4'], ['n1'], ['own']]);
  ok('pack: keys it does not know', file.notebooks[0].oddKey.a === 1 && file.notes[0].odd === 5);
  ok('pack: a map does as well as a list', A.pack(L(), N(), ['nb1']).notes.length === 3 && A.pack(L(), [], []).notebooks.length === 0);
  ok('check: a sound file', A.check(file).ok && A.check(file).notebooks.length === 2);
  eq('compare: the same library', A.compare(file, L(), N()).notebooks.map(({ id, exists, same, missing, changed, trashed }) => [id, exists, same, missing, changed, trashed]), [['nb1', true, 3, 0, 0, 0], ['ap1', true, 1, 0, 0, 0]]);

  // damaged files are refused whole
  const cut = (f) => { const x = JSON.parse(JSON.stringify(file)); f(x); return x; };
  const damaged = [['nothing', null], ['a list', []], ['text', 'x'], ['another file', { notebooks: [], notes: [] }], ['no notes', cut((x) => delete x.notes)], ['no notebooks', cut((x) => { x.notebooks = []; })], ['a newer file', cut((x) => { x.version = 99; })], ['no version', cut((x) => delete x.version)], ['a note without text', cut((x) => delete x.notes[1].body)],
    ['a note twice', cut((x) => x.notes.push(x.notes[0]))], ['an id that is a path', cut((x) => { x.notes[0].id = '../library'; })], ['a note of no notebook', cut((x) => { x.notes[0].notebookId = 'gone'; })], ['a notebook that is a number', cut((x) => { x.notebooks[0] = 3; })], ['a dossier missing', cut((x) => delete x.notebooks[1].app)], ['events as text', cut((x) => { x.events = 'x'; })]];
  for (const [n, x] of damaged) { const c = A.check(x); let threw = false; try { A.restore(x, L(), N(), { mode: 'add' }); } catch { threw = true; } ok(`refused: ${n}`, !c.ok && c.error.length > 10 && !/[\u2014]/.test(c.error) && threw && A.compare(x, L(), N()).notebooks.length === 0, c.error); }

  // into an empty library
  const e = A.restore(freeze(file), freeze({ notebooks: [] }), new Map(), { mode: 'add' });
  eq('add: into an empty library', [e.write.map((n) => n.id), e.report, e.versions.map((v) => v.noteId)], [['n1', 'n2', 'n3', 'n4'], { added: 4, copied: 0, replaced: 0, same: 0 }, ['n1']]);
  ok('add: every key comes back', e.write[0].odd === 5 && e.write[0].tags[0] === 'a' && e.lib.notebooks[0].oddKey.a === 1 && e.lib.notebooks.length === 2 && e.lib.calendar.events.length === 1);

  // a library that went on
  const now = N(); now.set('n1', { ...now.get('n1'), body: 'first text, rewritten' }); now.delete('n2'); now.set('n5', note('n5', 'made since')); now.set('n4', { ...now.get('n4'), trashed: true });
  const lib2 = L(); lib2.calendar.events = [ev('own', '2027-09-09', { appId: 'ap1' })]; lib2.notebooks[2].app.org = 'Changed since';
  eq('compare: a library that went on', A.compare(file, lib2, now).notebooks.map(({ same, missing, changed, trashed }) => [same, missing, changed, trashed]), [[1, 1, 1, 0], [0, 0, 0, 1]]);
  const before = JSON.stringify([lib2, [...now]]);
  const one = A.restore(file, lib2, now, { mode: 'add' });
  eq('add: nothing that came in is changed', JSON.stringify([lib2, [...now]]), before);
  const after = land(now, one), beside = one.write.find((n) => n.backupOf === 'n1');
  eq('add: the report', one.report, { added: 2, copied: 1, replaced: 0, same: 1 });
  ok('add: the present text stays, the old one is beside it', after.get('n1').body === 'first text, rewritten' && beside.body === 'first text' && /^n1 \(backup \d+ [a-z]{3}\)$/.test(beside.title) && beside.id !== 'n1' && !now.has(beside.id), beside && beside.title);
  ok('add: the missing one is back, the one in the trash is out of it, the new one is there', after.get('n2').body === 'second' && after.get('n4').trashed === false && after.get('n5').body === 'made since');
  ok('add: dates and dossier of now stay', one.lib.calendar.events[0].date === '2027-09-09' && one.lib.calendar.events.length === 1 && one.lib.notebooks[2].app.org === 'Changed since' && one.lib.future === 'kept' && one.lib.settings.x === 1);
  const two = A.restore(file, one.lib, after, { mode: 'add' });
  eq('add twice in a row: the second time nothing', [two.write, two.versions, two.report, JSON.stringify(two.lib) === JSON.stringify(one.lib)], [[], [], { added: 0, copied: 0, replaced: 0, same: 4 }, true]);

  // replace
  const rep = A.restore(file, lib2, now, { mode: 'replace' }), then = land(now, rep);
  ok('replace: the backup takes the place, the present text is saved first', then.get('n1').body === 'first text' && rep.versions.some((v) => v.noteId === 'n1' && v.version.body === 'first text, rewritten' && v.version.auto === false && Number.isFinite(v.version.ts)));
  ok('replace: what was made since stays', then.get('n5').body === 'made since' && !rep.write.some((n) => n.id === 'n5') && rep.lib.notebooks[2].app.org === 'Changed since');
  eq('replace: the report', rep.report, { added: 2, copied: 0, replaced: 1, same: 1 });
  eq('replace twice: the second time nothing', A.restore(file, rep.lib, then, { mode: 'replace' }).write, []);
  ok('replace: keys of the present note that the file does not know', (() => { const m = N(); m.set('n1', { ...m.get('n1'), body: 'x', newer: 9 }); const w = A.restore(file, L(), m, { mode: 'replace' }).write[0]; return w.newer === 9 && w.odd === 5; })());

  // no text is ever lost, whatever the mixture
  let lost = 0;
  for (let k = 0; k < 400; k++) {
    const pick = (n) => (k * 7919 + n * 104729) % 97, m = new Map();
    for (const n of N().values()) { const x = pick(n.id.charCodeAt(1)) % 5; if (x) m.set(n.id, { ...n, body: x === 1 ? n.body : `${n.body} ${k} ${x}`, trashed: x === 3 }); }
    for (const mode of ['add', 'replace']) { const r = A.restore(file, L(), m, { mode }), end = [...texts(land(m, r)), ...r.versions.map((v) => v.version.body)]; for (const x of [...texts(m), ...file.notes.map((n) => n.body)]) if (!end.includes(x)) lost++; }
  }
  eq('no text is lost in 800 restores', lost, 0);

  const only = A.restore(file, { notebooks: [] }, new Map(), { notebookIds: ['ap1'], mode: 'add' });
  eq('only the chosen notebook', [only.lib.notebooks.map((n) => n.id), only.write.map((n) => n.id)], [['ap1'], ['n4']]);
  const other = A.restore(A.pack(L(), [note('i1', 'idea', { notebookId: 'inbox' })], ['inbox']), { notebooks: [{ id: 'box9', name: 'Inbox', kind: 'inbox' }] }, new Map(), {});
  eq('the inbox of another library goes into the inbox here', [other.lib.notebooks.map((n) => n.id), other.write[0].notebookId], [['box9'], 'box9']);
  let threw = false; try { A.restore(file, L(), N(), { mode: 'wipe' }); } catch { threw = true; } ok('an unknown way to restore is refused', threw);
}

console.log(`plan: ${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
