// After a "second" run: compare the profile on disk with the one before it.
//   node tests/persist.check.js <phase> <before.json> <profile dir>
const fs = require('fs'), path = require('path');
const [phase, beforeP, home] = process.argv.slice(2);
const A = JSON.parse(fs.readFileSync(beforeP, 'utf8')), B = JSON.parse(fs.readFileSync(path.join(home, 'progress.json'), 'utf8'));
let fails = 0; const ok = (c, name, extra) => { if (!c) { fails++; console.log('FAIL  ' + name + (extra !== undefined ? '  — ' + JSON.stringify(extra) : '')); } };
const listen = phase === '1' ? 30 : 0;   // the Spreekbuis plays are counted on the first launch only
ok(B.xp === A.xp + listen + 1, `xp on disk = before + ${listen} listening + 1 added just before quitting`, { before: A.xp, after: B.xp });
ok(JSON.stringify(B.units) === JSON.stringify(A.units), 'lessons unchanged');
ok(Object.keys(B.cards).length === Object.keys(A.cards).length, 'cards unchanged');
ok(JSON.stringify(B.settings) === JSON.stringify(A.settings), 'settings unchanged');
ok(B.listen && B.listen.xp === 30, 'listening XP stays at the daily cap', B.listen);
const d = new Date(), stamp = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
const bk = path.join(home, 'backups', `progress-${stamp}.json`);
ok(fs.existsSync(bk) && fs.readFileSync(bk, 'utf8') === fs.readFileSync(path.join(home, 'progress.json'), 'utf8'), 'today’s backup exists and matches', bk);
console.log(`persistence check ${phase}: ${fails ? fails + ' FAILED' : 'ok'} (xp ${A.xp} → ${B.xp})`);
process.exit(fails ? 1 : 0);
