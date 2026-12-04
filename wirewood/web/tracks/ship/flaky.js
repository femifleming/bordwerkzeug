// Flaky tests, on purpose. Your JavaScript test runs on three pretend CI machines, five times each,
// with a pretend clock: sleep(ms) moves the clock, nothing really waits, so it's instant and the
// same every time (deterministic). The machines are slower or faster, and some days the runner is
// busy (the "jitter"), exactly what makes a test pass on your Mac and fail on GitHub's Windows box.
//
//   runFlaky(code) -> { ok, error, line, grid: { macOS: [{ pass, ms, error }] x5, ... }, green, flaky, ms, ideal }
//
// In the test code:
//   test(name, async () => { ... })      a test
//   await sleep(ms)                      wait a fixed time (the clock moves on)
//   await waitFor(() => cond, ms)        wait until cond is true, giving up after ms (default 2000)
//   expect(value, 'what you expected')   fail the test unless value is true
//   radio.connect('host'), radio.connected        connects after a while (it depends on the machine)
//   brain.start(), brain.steps                    counts training steps, faster on faster machines
//   weather.fetch(), weather.ready, weather.temp  answers after a network round trip

export const MACHINES = {
  macOS: { radio: 30, step: 0.4, net: 60 },
  Linux: { radio: 50, step: 0.6, net: 80 },
  Windows: { radio: 90, step: 1.1, net: 140 },
};
export const JITTER = [1, 0.8, 1.3, 1.1, 2.6];

class Busy extends Error {}

function makeWorld(m, j) {
  const clock = { now: 0, reads: 0 };
  const spin = () => {
    if (++clock.reads % 500 === 0) clock.now += 1;                  // looking again and again takes time too
    if (clock.reads > 3e6) throw new Busy('the test spun in a loop for a long time without waiting: use await sleep( ) or await waitFor( ) inside loops');
  };
  let rAt = null, bAt = null, wAt = null;
  const radio = {
    connect(host = 'kiwisdr') { rAt = clock.now + m.radio * j; this.host = host; },
    get connected() { spin(); return rAt != null && clock.now >= rAt; },
    get station() { spin(); return rAt != null && clock.now >= rAt ? '7.850 MHz CHU Canada' : null; },
  };
  const brain = {
    start() { bAt = clock.now; },
    get steps() { spin(); return bAt == null ? 0 : Math.floor((clock.now - bAt) / (m.step * j)); },
  };
  const weather = {
    fetch() { wAt = clock.now + m.net * j; },
    get ready() { spin(); return wAt != null && clock.now >= wAt; },
    get temp() { spin(); return wAt != null && clock.now >= wAt ? 4 : undefined; },
  };
  return { clock, radio, brain, weather, ideal: { radio: m.radio * j, net: m.net * j, step: m.step * j } };
}

/** compile the test code once (so a typo is reported before anything runs) */
export function compileTests(code) {
  try {
    // eslint-disable-next-line no-new-func
    return { fn: new Function('test', 'sleep', 'waitFor', 'expect', 'radio', 'brain', 'weather', 'print', 'setTimeout', 'setInterval', '"use strict";\n' + code) };
  } catch (e) { return { error: e.message }; }
}

async function runOnce(fn, m, j, prints) {
  const W = makeWorld(m, j), tests = [];
  const test = (name, f) => { if (typeof f !== 'function') throw new Error('test( ) wants a name and a function: test(\'name\', async () => { ... })'); tests.push([String(name), f]); };
  const sleep = ms => { ms = Math.max(0, +ms || 0); if (ms > 60000) throw new Error('sleep longer than a minute: CI would time out'); W.clock.now += ms; return Promise.resolve(); };
  const waitFor = async (cond, timeout = 2000, every = 5) => {
    if (typeof cond !== 'function') throw new Error('waitFor wants a function that answers true or false: waitFor(() => radio.connected)');
    const start = W.clock.now;
    for (;;) {
      if (cond()) return true;
      if (W.clock.now - start >= timeout) throw new Error(`waitFor gave up after ${timeout} ms`);
      W.clock.now += every;
    }
  };
  const expect = (v, what = 'expected it to be true') => { if (!v) throw new Error(what); };
  const no = () => { throw new Error('use await sleep(ms) here: setTimeout runs on the real clock, which this pretend machine doesn\'t have'); };
  fn(test, sleep, waitFor, expect, W.radio, W.brain, W.weather, (...a) => prints.push(a.join(' ')), no, no);
  const res = [];
  for (const [name, f] of tests) {
    const t0 = W.clock.now;
    try { await f(); res.push({ name, pass: true, ms: W.clock.now - t0 }); }
    catch (e) { if (e instanceof Busy) throw e; res.push({ name, pass: false, ms: W.clock.now - t0, error: String(e && e.message || e) }); }
  }
  return { tests: res, ms: W.clock.now, ideal: W.ideal };
}

export async function runFlaky(code) {
  const c = compileTests(code);
  if (c.error) return { ok: false, error: c.error };
  const grid = {}, prints = [];
  let ms = 0, names = [];
  try {
    for (const [os, m] of Object.entries(MACHINES)) {
      grid[os] = [];
      for (const j of JITTER) {
        const r = await runOnce(c.fn, m, j, prints);
        names = r.tests.map(t => t.name);
        grid[os].push({ pass: r.tests.length > 0 && r.tests.every(t => t.pass), ms: r.ms, tests: r.tests, error: (r.tests.find(t => !t.pass) || {}).error });
        ms += r.ms;
      }
    }
  } catch (e) {
    const line = (String(e.stack).match(/<anonymous>:(\d+)/) || [])[1];
    return { ok: false, error: String(e && e.message || e), line: line ? line - 3 : undefined };
  }
  const all = Object.values(grid).flat();
  const passes = all.filter(r => r.pass).length;
  return { ok: true, grid, names, green: passes === all.length && names.length > 0, flaky: passes > 0 && passes < all.length, passes, runs: all.length, ms, prints };
}
