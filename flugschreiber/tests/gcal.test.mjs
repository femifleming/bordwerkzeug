// node tests/gcal.test.mjs : what is sent to an outside calendar and what comes back. The calendar here is a list in
// memory; nothing opens EventKit or a real calendar. Run it in more than one time zone: TZ=Asia/Tokyo node tests/gcal.test.mjs
import * as G from '../web/js/core/gcal.js';
import * as P from '../web/js/core/plan.js';

let pass = 0, fail = 0;
const ok = (name, cond, extra = '') => { if (cond) pass++; else { fail++; console.log('FAIL', name, extra); } };
const eq = (name, a, b) => ok(name, JSON.stringify(a) === JSON.stringify(b), `\n   got  ${JSON.stringify(a)}\n   want ${JSON.stringify(b)}`);
const NOW = '2026-12-25', none = new Map();
const ev = (id, date, more) => ({ id: `evt-${id}`, title: id, date, end: '', time: '', kind: 'event', place: '', city: '', url: '', note: '', repeat: '', ...more });
const app = (id, a, more) => ({ id, name: `${id} residency`, kind: 'application', app: { status: 'drafting', requirements: [], ...a }, ...more });
const lib = (events, books = []) => ({ notebooks: books, calendar: { events }, settings: {} });

// a calendar in memory that does what the shell does
const at = (d, t) => new Date(+d.slice(0, 4), +d.slice(5, 7) - 1, +d.slice(8), +t.slice(0, 2), +t.slice(3)).getTime() / 1000;
class Fake {
  constructor() { this.l = []; this.n = 0; this.writes = 0; }
  out(e) { return e ? { ...e, ...(e.allDay ? {} : { at: at(e.date, e.time), till: at(e.end, e.endTime) }) } : null; }
  find(l) { return this.out(this.l.find((e) => e.id === l.id) || this.l.find((e) => e.ext === l.ext && e.calendarId === l.calendarId)); }
  save(p) { this.writes++; let e = p.id && this.l.find((x) => x.id === p.id); if (p.id && !e) throw new Error('gone'); if (!e) { this.n++; e = { id: `n${this.n}`, ext: `x${this.n}`, calendarId: p.calendarId }; this.l.push(e); } const { id, calendarId, ...rest } = p; Object.assign(e, rest); return { id: e.id, ext: e.ext, event: this.out(e) }; }
}
// one round of sending, as ui/gcal.js does it, without the questions
function round(L, cal, now = NOW) {
  const acts = [];
  for (const w of G.outgoing(L, none, now)) {
    const found = w.link ? cal.find(w.link) : null, d = G.decide(w, found, now);
    if (d.act !== 'keep') acts.push(`${d.act} ${w.slot}`);
    if (d.act === 'create') G.setLink(L, w.slot, G.linkFor(w.event, cal.save({ ...w.event, calendarId: 'c1' }), 'c1'));
    else if (d.act === 'update') G.setLink(L, w.slot, G.linkFor(w.event, cal.save({ id: w.link.id, ...d.patch }), 'c1'));
    else if (d.act === 'pull') { G.takeDate(L, w.slot, found); const again = G.outgoing(L, none, now).find((x) => x.slot === w.slot); G.setLink(L, w.slot, G.linkFor(again.event, { id: found.id, ext: found.ext, event: found }, 'c1')); }
    else if (d.act === 'keep' && d.settle) G.setLink(L, w.slot, G.linkFor(w.event, { id: found.id, ext: found.ext, event: found }, 'c1'));
  }
  return acts;
}

// ---- settings
{
  const s = G.settingsOf({});
  eq('all off until somebody chooses', [s.show, s.to, s.send, G.sending(s)], [[], '', { deadlines: false, steps: false, events: false }, false]);
  s.show.push('x'); s.send.deadlines = true;
  eq('the default is not written to', [G.DEFAULTS.show, G.DEFAULTS.send.deadlines, G.settingsOf(null).show], [[], false, []]);
  ok('sending needs a calendar', !G.sending(s) && G.sending({ ...s, to: 'c1' }));
  eq('odd settings', G.settingsOf({ cal: { show: 'no', to: 4, send: { events: 'yes' }, more: 1 } }), { show: [], to: '4', send: { events: false, deadlines: false, steps: false }, more: 1, names: {} });
  const cals = [{ id: 'new', name: 'work', account: 'ada' }, { id: 'h1', name: 'home', account: 'ada' }, { id: 'h2', name: 'home', account: 'ada' }];
  const r = G.relink({ show: ['old', 'gone'], to: 'old', names: { old: { name: 'work', account: 'ada' }, gone: { name: 'home', account: 'ada' } } }, cals);
  eq('a calendar with a new number is found by its name', [r.cal.to, r.cal.show, r.lost], ['new', ['new', 'gone'], ['gone']]);
  ok('nothing to do the second time', !G.relink(r.cal, cals).changed);
}

// ---- outside events as items
{
  const cals = [{ id: 'c1', name: 'home', account: 'ada', writable: true, type: 'caldav' }, { id: 'c2', name: 'holidays', account: 'web', writable: false, type: 'subscribed' }];
  const e = (id, date, more) => ({ id, ext: id, calendarId: 'c1', title: id, date, end: date, time: '', endTime: '', allDay: true, ...more });
  const l = G.toItems([e('a', '2027-01-04'), e('b', '2027-01-04', { time: '22:00', endTime: '00:00', end: '2027-01-05', allDay: false }), e('c', '2026-12-30', { end: '2027-01-02' }), e('a', '2027-01-04'), e('a', '2027-01-11'), { title: 'no day' }, e('h', '2027-01-01', { calendarId: 'c2' })], cals);
  eq('as items', l.map((i) => [i.title, i.date, i.end, i.time, i.calendar, i.writable]), [['a', '2027-01-04', '', '', 'home', true], ['b', '2027-01-04', '', '22:00', 'home', true], ['c', '2026-12-30', '2027-01-02', '', 'home', true], ['a', '2027-01-11', '', '', 'home', true], ['h', '2027-01-01', '', '', 'holidays', false]]);
  ok('keys are unique', new Set(l.map((i) => i.key)).size === l.length);
  const L = lib([ev('s', '2027-01-03', { kind: 'residency', end: '2027-01-20', city: 'Providence' })]);
  const c = P.clashes(L, NOW, l);
  eq('clashes: a series once, holidays never, outside ones not with each other', c.map((x) => [x.a.title, x.b.title, x.from, x.to]), [['s', 'a', '2027-01-04', '2027-01-04'], ['s', 'b', '2027-01-04', '2027-01-04']]);
  eq('clashes as before without them', P.clashes(L, NOW), []);
}

// ---- hours and days
{
  eq('one hour when nothing else is said', G.whenOf({ date: '2027-03-01', time: '20:00' }), { date: '2027-03-01', end: '2027-03-01', time: '20:00', endTime: '21:00', allDay: false });
  eq('an hour over midnight at the end of the year', G.whenOf({ date: '2026-12-31', time: '23:30' }), { date: '2026-12-31', end: '2027-01-01', time: '23:30', endTime: '00:30', allDay: false });
  eq('into the night', G.whenOf({ date: '2027-03-01', time: '22:00', endTime: '03:00' }).end, '2027-03-02');
  eq('whole days', G.whenOf({ date: '2027-03-01', end: '2027-03-04' }), { date: '2027-03-01', end: '2027-03-04', time: '', endTime: '', allDay: true });
  ok('what cannot be', G.whenOf({ date: '' }).error && G.whenOf({ date: '2027-03-04', end: '2027-03-01' }).error && G.whenOf({ date: '2027-03-04', endTime: '10:00' }).error);
  eq('moved over the end of the year', G.shift({ date: '2026-12-30', end: '2027-01-02', allDay: true }, '2027-12-31'), { date: '2027-12-31', end: '2028-01-03', time: '', endTime: '', allDay: true });
  eq('moved over the change of the clocks, the hours stay', G.shift({ date: '2027-03-13', end: '2027-03-14', time: '22:00', endTime: '01:00', allDay: false }, '2027-03-28'), { date: '2027-03-28', end: '2027-03-29', time: '22:00', endTime: '01:00', allDay: false });
}

// ---- sending
{
  const L = lib([ev('show', '2027-02-10', { time: '20:00', place: 'Hall', city: 'Providence', note: 'bring cables' }), ev('past', '2026-01-01'), ev('week', '2027-01-04', { repeat: 'weekly' }), ev('done', '2027-02-01', { done: true })],
    [app('north', { deadline: '2027-03-01', deadlineTime: '23:59', deadlineZone: 'CET', opens: '2027-01-10', starts: '2027-06-01', ends: '2027-06-30' }), app('south', { status: 'accepted', starts: '2027-05-01', ends: '2027-05-20', location: 'Porto, Portugal' })]);
  const cal = new Fake(), first = round(L, cal), n = cal.l.length;
  ok('sent the first time', first.every((a) => a.startsWith('create')) && n === first.length && n >= 6, first.join('\n'));
  eq('sending twice makes one', [round(L, cal), round(L, cal), cal.l.length], [[], [], n]);
  const by = (s) => cal.l.find((e) => G.marked(e, s));
  eq('a deadline is a whole day with its hour in words', [by('app:north:deadline').title, by('app:north:deadline').allDay, by('app:north:deadline').date], ['deadline: north residency (23:59 CET)', true, '2027-03-01']);
  eq('a timed event', (({ date, time, endTime, place, note }) => [date, time, endTime, place, note])(by('event:evt-show')), ['2027-02-10', '20:00', '21:00', 'Hall, Providence', 'bring cables\n\nflugschreiber event:evt-show']);
  ok('the past stays here', !by('event:evt-past') && !by('event:evt-done'));
  ok('a stay only when it is accepted', !!by('app:south:stay') && !by('app:north:stay'));
  eq('a series is one thing', [by('event:evt-week').repeat, cal.l.filter((e) => e.title === 'week').length], ['weekly', 1]);
  eq('our own are not shown twice', G.hideSent([...cal.l, { id: 'z', ext: 'z', calendarId: 'c1' }], G.links(L)).map((e) => e.id), ['z']);

  // changed here
  L.calendar.events[0].title = 'show, new name';
  let w = cal.writes;
  eq('a new name is one update', [round(L, cal), cal.writes - w, by('event:evt-show').title, by('event:evt-show').time], [['update event:evt-show'], 1, 'show, new name', '20:00']);

  // changed there
  Object.assign(by('event:evt-show'), { date: '2027-02-12', end: '2027-02-13', time: '21:00', endTime: '02:00' });
  eq('a new date there comes here', [round(L, cal), L.calendar.events[0].date, L.calendar.events[0].end, L.calendar.events[0].time, L.calendar.events[0].endTime], [['pull event:evt-show'], '2027-02-12', '', '21:00', '02:00']);
  w = cal.writes;
  eq('and is quiet afterwards', [round(L, cal), cal.writes - w], [[], 0]);
  by('event:evt-show').title = 'their own title';
  eq('their title is left alone', [round(L, cal), by('event:evt-show').title], [[], 'their own title']);
  L.calendar.events[0].date = '2027-02-14';
  eq('moved here, the length from there stays', [round(L, cal), by('event:evt-show').date, by('event:evt-show').end, by('event:evt-show').endTime, by('event:evt-show').title], [['update event:evt-show'], '2027-02-14', '2027-02-15', '02:00', 'their own title']);
  Object.assign(by('event:evt-show'), { date: '2027-02-20', end: '2027-02-21' }); L.calendar.events[0].date = '2027-02-22';
  eq('moved on both sides is a question', round(L, cal), ['ask event:evt-show']);
  Object.assign(by('event:evt-show'), { date: '2027-02-22', end: '2027-02-23' });
  eq('moved to the same day on both sides is none', [round(L, cal), round(L, cal)], [[], []]);
  by('app:north:deadline').date = '2027-03-05'; by('app:north:deadline').end = '2027-03-05';
  eq('a deadline asks first', [round(L, cal), L.notebooks[0].app.deadline], [['ask app:north:deadline'], '2027-03-01']);
  ok('taking it', G.takeDate(L, 'app:north:deadline', by('app:north:deadline')) && L.notebooks[0].app.deadline === '2027-03-05');
  round(L, cal);

  // numbers that change in a sync
  const e = by('event:evt-show'); e.id = 'renumbered';
  eq('a new number is found by the one from the server', [round(L, cal), G.getLink(L, 'event:evt-show').id, cal.l.length], [[], 'renumbered', n]);

  // deleted there
  cal.l = cal.l.filter((x) => x !== e);
  eq('deleted there: said, not done here', [round(L, cal), L.calendar.events.length], [['gone event:evt-show'], 4]);
  G.setLink(L, 'event:evt-show', { ...G.getLink(L, 'event:evt-show'), gone: true });
  eq('and not sent again on its own', round(L, cal), []);
  G.setLink(L, 'event:evt-show', null);
  eq('sent again when asked', [round(L, cal), 'cal' in L.calendar.events[0]], [['create event:evt-show'], true]);

  // nothing of ours left
  eq('no orphans yet', G.orphans(L, G.outgoing(L, none, NOW), NOW).map((o) => o.slot), []);
  L.notebooks[0].app.deadline = '';
  ok('a cleared deadline is named', G.orphans(L, G.outgoing(L, none, NOW), NOW).some((o) => o.slot === 'app:north:deadline'));
  eq('every link can be listed', G.links(L).length, cal.l.length);
  for (const x of G.links(L)) G.setLink(L, x.slot, null);
  ok('and taken away without a trace', !L.notebooks[0].app.cal && !L.calendar.events.some((x) => 'cal' in x) && !G.links(L).length);
}

// ---- steps
{
  const L = lib([], [app('n', { deadline: '2027-03-01', requirements: [{ id: 'r1', label: 'bio' }] })]), cal = new Fake();
  round(L, cal);
  const step = () => cal.l.find((e) => G.marked(e, 'app:n:check'));
  eq('a step says whose it is', step().title, 'read everything once more (n residency)');
  L.notebooks[0].app.deadline = '2027-03-11';
  round(L, cal);
  eq('steps go along with the deadline', step().date, '2027-03-08');
  L.notebooks[0].app.stepsDone = { check: true };
  eq('a finished step is no orphan', G.orphans(L, G.outgoing(L, none, NOW), NOW), []);
  L.notebooks[0].app.status = 'sent';
  ok('what is left of a sent application is', G.orphans(L, G.outgoing(L, none, NOW), NOW).some((o) => o.slot === 'app:n:send'));
}

// ---- time zones and clocks
{
  const was = { date: '2027-02-10', end: '2027-02-10', time: '20:00', endTime: '21:00', allDay: false, at: 1000, till: 4600 };
  ok('the Mac travelled: the same moment is no change', !G.movedOutside({ ...was, date: '2027-02-11', end: '2027-02-11', time: '02:00', endTime: '03:00' }, was));
  ok('another moment is', G.movedOutside({ ...was, at: 1060 }, was));
  ok('timed became a whole day', G.movedOutside({ ...was, allDay: true, time: '', endTime: '' }, was));
  ok('a whole day is compared as days', !G.movedOutside({ date: '2027-02-10', end: '2027-02-10', allDay: true, at: 5 }, { date: '2027-02-10', end: '2027-02-10', allDay: true }));
  const cal = new Fake(), L = lib([ev('a', '2027-03-14', { time: '02:30' }), ev('b', '2027-03-28', { time: '02:30' }), ev('c', '2027-11-07', { time: '01:30' }), ev('ny', '2026-12-31', { end: '2027-01-02' }), ev('mid', '2026-12-31', { time: '23:59' })]);
  round(L, cal);
  eq('hours that do not exist or come twice settle down', [round(L, cal), cal.l.length], [[], 5]);
  L.calendar.events[3].date = '2027-12-31'; L.calendar.events[3].end = '2028-01-02';
  eq('over the end of the year', [round(L, cal), cal.l[3].date, cal.l[3].end], [['update event:evt-ny'], '2027-12-31', '2028-01-02']);
}

// a calendar that gives the times back in another form does not start a quarrel
{
  const L = lib([ev('a', '2027-04-01', { end: '2027-04-03' })]), cal = new Fake(), save = cal.save.bind(cal);
  cal.save = (p) => { const r = save(p); r.event = { ...r.event, end: '2027-04-04' }; return r; };
  const find = cal.find.bind(cal); cal.find = (l) => { const e = find(l); return e && { ...e, end: '2027-04-04' }; };
  eq('an end counted differently is not a change', [round(L, cal), round(L, cal), L.calendar.events[0].end], [['create event:evt-a'], [], '2027-04-03']);
}
eq('unknown things survive', (() => { const L = lib([ev('a', '2027-04-01', { mine: 1 })]); L.calendar.events[0].cal = { odd: true }; return [G.links(L).length, L.calendar.events[0].cal.odd, L.calendar.events[0].mine]; })(), [0, true, 1]);

console.log(`gcal: ${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
