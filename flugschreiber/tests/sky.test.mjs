// The planets, against dates published by astrology calendars (cafeastrology.com and others; universal time, one day
// either way for the hour and the approximation).
import * as K from '../web/js/core/sky.js';
let pass = 0, fail = 0;
const ok = (n, c, x = '') => { if (c) pass++; else { fail++; console.log('FAIL', n, x); } };
const known = [
  ['mercury', '2026-02-26', 'pisces', '2026-03-20', 'pisces'], ['mercury', '2026-06-29', 'cancer', '2026-07-23', 'cancer'], ['mercury', '2026-10-24', 'scorpio', '2026-11-13', 'scorpio'],
  ['venus', '2026-10-03', 'scorpio', '2026-11-14', 'libra'], ['jupiter', '2026-12-13', 'leo', '2027-04-13', 'leo'], ['saturn', '2026-07-26', 'aries', '2026-12-10', 'aries'],
  ['uranus', '2026-09-10', 'gemini', '2027-02-08', 'gemini'], ['neptune', '2026-07-07', 'aries', '2026-12-12', 'aries'], ['pluto', '2026-05-06', 'aquarius', '2026-10-16', 'aquarius'],
  ['mercury', '2027-02-09', 'pisces', '2027-03-03', 'aquarius'], ['mercury', '2027-06-10', 'cancer', '2027-07-04', 'gemini'], ['mercury', '2027-10-07', 'scorpio', '2027-10-28', 'libra'],
  ['mars', '2027-01-10', 'virgo', '2027-04-01', 'leo'], ['saturn', '2027-08-09', 'aries', '2027-12-23', 'aries'], ['uranus', '2027-09-15', 'gemini', '2028-02-12', 'gemini'],
  ['neptune', '2027-07-09', 'aries', '2027-12-15', 'aries'], ['pluto', '2027-05-08', 'aquarius', '2027-10-17', 'aquarius'],
];
const all = K.retrogrades('2026-01-01', '2028-01-01'), near = (ms, iso) => Math.abs(ms - Date.parse(iso + 'T12:00Z')) < 1.3 * 86400000;
for (const [p, a, sa, b, sb] of known) {
  const r = all.find((x) => x.planet === p && near(x.start, a));
  ok(`${p} ${a}`, r && near(r.end, b) && K.signOf(r.fromLon).sign === sa && K.signOf(r.toLon).sign === sb, JSON.stringify(r));
}
ok('no venus or mars run in the wrong year', !K.retrogrades('2027-01-01', '2027-12-31', ['venus']).length && !K.retrogrades('2026-01-01', '2026-12-31', ['mars']).length);
for (const r of all) ok(r.id + ' order', r.shadowFrom < r.from && r.from < r.to && r.to < r.shadowTo && K.speed(r.planet, (r.start + r.end) / 2) < 0);
const s = K.stations('2027-02-01', '2027-03-31', ['mercury']);
ok('stations in a stretch', s.length === 2 && s[0].turns === 'retrograde' && s[1].turns === 'direct');
ok('a run that covers the stretch has no station in it, but is there', !K.stations('2027-02-15', '2027-02-20', ['mercury']).length && K.backwards('2027-02-15', ['mercury']).length === 1);
ok('a path has every day once', (() => { const l = K.path('mars', '2027-03-01', '2027-04-30'); return l.length === 61 && new Set(l.map((x) => x.iso)).size === 61; })());
ok('the edges of the zodiac', K.inSign(0) === '0° aries' && K.inSign(359.9) === '29° pisces' && K.inSign(-1) === '29° pisces');
console.log(`sky: ${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
