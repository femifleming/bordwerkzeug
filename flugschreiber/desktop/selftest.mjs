// The app's own tests (web/js/test) on throw-away data folders, as tests/run.sh does for the Mac app.
//   node desktop/selftest.mjs <program> <out>
// What rests on parts that only a Mac has is listed in selftest-skips.txt and printed. Everything else has to pass.
import fs from 'node:fs';
import path from 'node:path';
import { spawn, spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
const here = path.dirname(fileURLToPath(import.meta.url)), tests = path.join(here, '../tests');
const [bin, out] = process.argv.slice(2).map((p) => path.resolve(p));
if (!bin || !out) { console.error('usage: node selftest.mjs <program> <out>'); process.exit(2); }
if (fs.existsSync(out) && fs.readdirSync(out).length) { console.error(`${out} is not empty`); process.exit(2); }
fs.mkdirSync(out, { recursive: true });

const skips = fs.readFileSync(path.join(here, 'selftest-skips.txt'), 'utf8').split('\n').filter((l) => l.trim() && !l.startsWith('#')).map((l) => { const [phase, name, why] = l.split(' | '); return { phase: +phase, name, why, used: false }; });
const helpers = [];
const node = (...a) => { const p = spawn(process.execPath, a, { stdio: 'ignore' }); helpers.push(p); return p; };
process.on('exit', () => helpers.forEach((p) => p.kill()));

if (spawnSync(process.execPath, [path.join(tests, 'fixture.mjs'), out], { stdio: 'inherit' }).status !== 0) process.exit(1);
node(path.join(tests, 'mock-llm.mjs'), '18765'); node(path.join(tests, 'call-server.mjs'), '18766');
await new Promise((r) => setTimeout(r, 700));

const bad = [];
const run = (phase, data) => new Promise((done) => {
  const env = { ...process.env, FLUG_TEST_ENDPOINT: 'http://127.0.0.1:18765/v1', FLUGSCHREIBER_DIR: path.join(out, data) };
  const p = spawn(bin, ['--selftest', out, '--phase', String(phase)], { env, stdio: ['ignore', 'pipe', 'pipe'] });
  helpers.push(p);
  let said = '';
  p.stdout.on('data', (d) => { said += d; }); p.stderr.on('data', (d) => { said += d; });
  p.on('error', (e) => { said += e; });
  const dog = setTimeout(() => { said += '\nstopped after 310 seconds'; p.kill('SIGKILL'); }, 310000);
  p.on('close', (code) => {
    clearTimeout(dog);
    const file = path.join(out, `phase${phase}.log`);
    const log = fs.existsSync(file) ? fs.readFileSync(file, 'utf8').split(/\r?\n/) : [];
    const fails = log.filter((l) => l.startsWith('FAIL')), passes = log.filter((l) => l.startsWith('PASS') || l.startsWith('ok')).length;
    console.log(`phase ${phase}: ${passes} passed, ${fails.length} failed, exit ${code}`);
    for (const f of fails) {
      const s = skips.find((s) => s.phase === phase && f.includes(s.name));
      if (s) { s.used = true; console.log(`  left out: ${f.slice(5).trim()} (${s.why})`); } else { bad.push(`phase ${phase}: ${f}`); }
    }
    // no log or no reason for a bad end is a failure too
    if (!log.length || !passes || (code !== 0 && !fails.length)) { bad.push(`phase ${phase} did not finish (exit ${code})`); console.log(said.slice(-3000)); }
    done();
  });
});
const six = run(6, 'data6');
for (const n of [1, 2, 3, 4]) await run(n, 'data');
await six;

console.log('\nnot tested here (selftest-skips.txt):');
if (!skips.length) console.log('  nothing is left out');
for (const s of skips) console.log(`  phase ${s.phase}: ${s.name}: ${s.why}${s.used ? '' : ' (passes now: take it off the list)'}`);
if (bad.length) { console.log('\n' + bad.join('\n')); process.exit(1); }
console.log('\nall the rest passed');
process.exit(0);
