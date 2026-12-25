// The chip benches.
//   wren: the 8-bit machine. Your assembly is assembled (wren.js), run at full speed to make the sound,
//         and then shown: registers, flags, PC, memory, the LEDs, the speaker's waveform, and your
//         source next to its bytes. step / watch / reset walk through it slowly.
//   nib:  nib.fs from the esolang guide, run by the real gforth on this Mac.
import { assemble, run, Wren, disasm, OPS, sizeOf, cyclesOf, period, shape, distinct, freq, hex, RATE, CLOCK } from './wren.js';

const pad2 = v => v.toString(16).padStart(2, '0');

/** everything a check might want, from source text (no DOM: node uses it too) */
export function runWren(code, step = {}) {
  const a = assemble(code);
  if (!a.ok) return { ok: false, error: a.error, line: a.line, output: '' };
  const r = run(a.bytes, { seconds: step.seconds || 3 });
  const p = r.samples.length > 8 && distinct(r.samples) > 1 ? period(r.samples) : 0;
  const f = r.samples.length > 8 ? freq(r.samples) : 0;
  const parts = [];
  if (r.text) parts.push(r.text);
  if (r.prints.length) parts.push(r.prints.join(' '));
  if (r.raw && !r.cps) {
    // the speaker with no queue: what counts is when each write landed
    let s = `♪ ${r.raw.writes} writes straight to the speaker in ${(r.cycles / CLOCK).toFixed(2)} s`;
    if (f) s += ` · ${f.toFixed(1)} Hz`;
    if (r.raw.writes > 2) s += ` · ${r.raw.gapMin === r.raw.gapMax ? 'every ' + r.raw.gapMin + ' cycles, no jitter' : 'gaps of ' + r.raw.gapMin + ' to ' + r.raw.gapMax + ' cycles (jitter ' + r.raw.jitter + ')'}`;
    parts.push(s);
  } else if (r.samples.length) {
    let s = `♪ ${r.samples.length} samples (${(r.samples.length / RATE).toFixed(2)} s)`;
    if (p && !(f && Math.abs(RATE / p - f) > 0.02 * f)) s += ` · repeats every ${p} samples = ${(RATE / p).toFixed(1)} Hz, ${shape(r.samples)}`;
    else if (f) s += ` · about ${f.toFixed(1)} Hz`;
    if (r.cps) s += ` · ${Math.round(r.cps)} cycles a sample (budget ${CLOCK / RATE})`;
    parts.push(s);
  }
  if (r.irq.count) parts.push(`⏱ ${r.irq.count} interrupts, one every ${r.irq.timer} cycles · the longest took ${r.irq.isrMax} cycles${r.irq.missed ? ' · ' + r.irq.missed + ' ticks were missed' : ''}`);
  if (r.ledLog.length) parts.push(`LEDs ${r.leds.toString(2).padStart(8, '0')}`);
  if (!r.halted && !r.error && !r.samples.length) parts.push('(still running: no BRK, and no sound either. A loop that never ends?)');
  return Object.assign(r, { ok: !r.error, error: r.error || undefined, line: r.error ? a.lineOf[r.pc] || undefined : undefined,
    output: parts.join('\n'), period: p, hz: p ? RATE / p : 0, freq: f, bytes: a.bytes, size: a.size, labels: a.labels, listing: a.listing, lineOf: a.lineOf,
    source: code, at: name => a.labels.get(name) });
}

/** RAW writes (cycle, level) to the speaker at 48 kHz: the level holds until the next write */
export function rawToAudio(raw) {
  const n = Math.floor(raw.cycles / CLOCK * 48000), out = new Float32Array(n);
  let k = 0, level = 128;
  for (let i = 0; i < n; i++) { const t = i * CLOCK / 48000; while (k < raw.t.length && raw.t[k] <= t) level = raw.v[k++]; out[i] = (level - 128) / 128 * 0.6; }
  return out;
}

/** samples (bytes) to the speaker: held at 48 kHz, as a cheap DAC would */
export function toAudio(bytes) {
  const k = 48000 / RATE, out = new Float32Array(bytes.length * k);
  for (let i = 0; i < out.length; i++) out[i] = (bytes[(i / k) | 0] - 128) / 128 * 0.6;
  return out;
}

export function wrenBench(el, ww, ctx) {
  const { h, audio, scope } = ww;
  const regEls = ['A', 'B', 'C', 'D'].map(n => {
    const v = h('div', { class: 'chip-rv' }, '00'), d = h('div', { class: 'chip-rd' }, '0'), bits = h('div', { class: 'chip-bits' }, [...Array(8)].map(() => h('i')));
    return { box: h('div', { class: 'chip-reg' }, h('div', { class: 'chip-rn' }, n), v, d, bits), v, d, bits };
  });
  const pcEl = h('b', {}, '00'), spEl = h('b', {}, '00'), zEl = h('span', { class: 'lamp' }), cEl = h('span', { class: 'lamp' }), cyEl = h('b', {}, '0');
  const iEl = h('span', { class: 'lamp' }), iBox = h('span', { title: 'interrupts: lit while the door is open (EI)', style: { display: 'none' } }, iEl, ' I');
  const textEl = h('div', { class: 'chip-text', style: { display: 'none' } });
  const nextEl = h('div', { class: 'chip-next' }, '');
  const leds = [...Array(8)].map(() => h('span', { class: 'lamp chip-led' }));
  const ledVal = h('span', { class: 'chip-ledval' }, '');
  const canvas = h('canvas', { class: 'scope', width: 800, height: 200 });
  const info = h('div', { class: 'chip-info' }, 'press ▶ run');
  const grid = h('div', { class: 'chip-mem' });
  const cells = [];
  for (let i = 0; i < 256; i++) { const c = h('span', { title: hex(i) }, '00'); cells.push(c); grid.append(c); }
  const listing = h('div', { class: 'chip-list' });
  const speed = h('input', { type: 'range', min: 0, max: 6, value: 2, title: 'how fast watch goes' });
  const speedLabel = h('span', { class: 'chip-speed' }, '');
  const SPEEDS = [1, 3, 10, 30, 100, 1000, 20000];
  const watchBtn = h('button', { class: 'btn ghost small', onclick: () => (timer ? pause() : watch()) }, '▶ watch');
  const btn = (t, title, f) => h('button', { class: 'btn ghost small', title, onclick: f }, t);
  const table = h('details', { class: 'chip-ops' }, h('summary', {}, 'wren\'s instructions'),
    h('table', {}, h('tr', {}, h('th', {}, 'byte'), h('th', {}, 'write'), h('th', {}, 'does'), h('th', {}, 'cycles')),
      OPS.map(([b, n, k, does]) => h('tr', {}, h('td', {}, pad2(b)),
        h('td', {}, n + ' ' + (k ? k.split(',').map(x => ({ r: 'r', n: 'n', m: '[a]', i: '[s]', p: 'port' })[x]).join(', ') : '').replace('r, r', 'r, s')),
        h('td', {}, does), h('td', {}, String(cyclesOf(b)))))));
  el.replaceChildren(h('div', { class: 'chip-bench' },
    h('div', { class: 'chip-cpu' },
      h('div', { class: 'chip-cpu-name' }, 'wren', h('small', {}, ' 8-bit · 1 MHz · 256 bytes')),
      h('div', { class: 'chip-regs' }, regEls.map(r => r.box)),
      h('div', { class: 'chip-state' },
        h('span', {}, 'PC ', pcEl), h('span', {}, 'SP ', spEl), h('span', { title: 'zero: the last result was 0' }, zEl, ' Z'),
        h('span', { title: 'carry: the last result went past 255 or below 0' }, cEl, ' C'), iBox, h('span', {}, 'cycles ', cyEl)),
      nextEl),
    h('div', { class: 'chip-ledrow' }, h('span', { class: 'panel-title' }, 'leds'), ...leds, ledVal),
    textEl,
    h('div', { class: 'chip-ctl' }, btn('step', 'one instruction', () => { pause(); stepOnce(); }), watchBtn, btn('reset', 'back to address 00', () => { pause(); fresh(); }), speed, speedLabel),
    h('div', { class: 'panel-title' }, 'your source, and the bytes it became'), listing,
    h('div', { class: 'panel-title' }, 'the speaker (DAC)'), canvas, info,
    h('div', { class: 'panel-title' }, 'memory: 256 bytes'), grid,
    table));

  let machine = null, asm = null, timer = 0;
  const showSpeed = () => { speedLabel.textContent = SPEEDS[+speed.value] + '/s'; };
  speed.oninput = () => { showSpeed(); if (timer) { pause(); watch(); } };
  showSpeed();

  function show() {
    const w = machine;
    if (!w) return;
    w.r.forEach((v, i) => {
      const r = regEls[i]; r.v.textContent = pad2(v); r.d.textContent = String(v);
      [...r.bits.children].forEach((b, k) => b.classList.toggle('on', !!(v & (0x80 >> k))));
    });
    pcEl.textContent = pad2(w.pc); spEl.textContent = pad2(w.sp); cyEl.textContent = String(w.cycles);
    zEl.classList.toggle('on', !!w.z); cEl.classList.toggle('on', !!w.c);
    iBox.style.display = w.timer || w.irqs || w.ie ? '' : 'none'; iEl.classList.toggle('on', !!w.ie);
    textEl.style.display = w.text ? '' : 'none'; textEl.textContent = w.text;
    nextEl.textContent = w.error ? '✗ ' + w.error : w.halted ? 'stopped at BRK' : (w.inIsr ? 'in the interrupt · ' : '') + 'next: ' + disasm(w.mem, w.pc).text;
    leds.forEach((l, k) => l.classList.toggle('on', !!(w.leds & (0x80 >> k))));
    ledVal.textContent = w.ledLog.length ? hex(w.leds) : '';
    const size = sizeOf(w.mem[w.pc]);
    for (let i = 0; i < 256; i++) {
      const c = cells[i];
      c.textContent = pad2(w.mem[i]);
      const at = (i - w.pc + 256) & 0xff;
      c.className = (at < size && !w.halted ? 'pc' : '') + (w.sp && i >= w.sp ? ' stack' : '') + (i === w.written ? ' wrote' : '') + (w.mem[i] ? '' : ' zero');
    }
    const ln = asm && asm.lineOf[w.pc];
    listing.querySelectorAll('.here').forEach(e => e.classList.remove('here'));
    const row = ln && listing.querySelector(`[data-line="${ln}"]`);
    if (row) { row.classList.add('here'); if (timer || stepping) row.scrollIntoView({ block: 'nearest' }); }
  }
  let stepping = false;
  function drawList(code) {
    const byLine = new Map((asm.listing || []).map(l => [l.line, l]));
    listing.replaceChildren(...code.split('\n').map((src, i) => {
      const l = byLine.get(i + 1);
      return h('div', { class: 'chip-lrow', 'data-line': i + 1 },
        h('span', { class: 'chip-la' }, l ? pad2(l.addr) : ''),
        h('span', { class: 'chip-lb' }, l ? l.bytes.map(pad2).join(' ') : ''),
        h('span', { class: 'chip-ls' }, src || ' '));
    }));
  }
  function drawScope(samples, p) {
    if (!samples || !samples.length) { scope(canvas, new Float32Array(2), { color: '#7f9be0' }); return; }
    const n = Math.max(64, Math.min(800, p ? p * 3 : 400, samples.length));
    const f = new Float32Array(n);
    for (let i = 0; i < n; i++) f[i] = (samples[Math.min(i, samples.length - 1)] - 128) / 128;
    // hold each sample flat, like the DAC does, so steps look like steps
    const held = new Float32Array(Math.min(3200, n * 4));
    for (let i = 0; i < held.length; i++) held[i] = f[Math.floor(i / held.length * n)];
    scope(canvas, held, { color: '#7f9be0' });
  }
  function fresh() {
    const code = ctx.code;
    const a = assemble(code);
    if (!a.ok) { info.textContent = '✗ line ' + a.line + ': ' + a.error; return false; }
    asm = a; machine = new Wren(a.bytes); drawList(code); show();
    info.textContent = 'at address 00: step, or watch it go';
    return true;
  }
  function stepOnce() {
    if (!machine && !fresh()) return;
    if (machine.halted) { info.textContent = machine.error ? '✗ ' + machine.error : 'it stopped at BRK: reset to go again'; return; }
    stepping = true; machine.step(); show(); stepping = false;
    if (machine.rawT.length) info.textContent = machine.rawT.length + ' writes to RAW so far, the last ' + machine.rawV[machine.rawV.length - 1] + ' at cycle ' + machine.rawT[machine.rawT.length - 1];
    else if (machine.samples.length || machine.prints.length) info.textContent = (machine.prints.length ? 'printed ' + machine.prints.join(' ') + '  ' : '') + (machine.samples.length ? machine.samples.length + ' samples so far, the last ' + machine.samples[machine.samples.length - 1] : '');
  }
  function watch() {
    if (!machine && !fresh()) return;
    if (machine.halted) fresh();
    watchBtn.textContent = '❚❚ pause';
    const per = SPEEDS[+speed.value];
    let last = performance.now(), acc = 0;
    const tick = now => {
      acc += Math.min(200, now - last) * per / 1000; last = now;
      let n = Math.floor(acc); acc -= n;
      while (n-- > 0 && machine.step()) {}
      show();
      if (machine.halted) { pause(); info.textContent = machine.error ? '✗ ' + machine.error : 'BRK: done'; return; }
      timer = requestAnimationFrame(tick);
    };
    timer = requestAnimationFrame(tick);
  }
  function pause() { cancelAnimationFrame(timer); timer = 0; watchBtn.textContent = '▶ watch'; }

  return {
    async run(code, step = {}) {
      pause(); audio.stopAll();
      const r = runWren(code, step);
      if (!r.ok && !r.machine) { info.textContent = '✗ ' + r.error; return r; }
      asm = assemble(code); drawList(code);
      machine = r.machine; show();
      drawScope(r.samples, r.period);
      info.textContent = r.output.split('\n').filter(l => l.startsWith('♪') || l.startsWith('⏱')).join('\n') || (r.text ? 'wrote "' + r.text + '"' : r.prints.length ? 'printed ' + r.prints.join(' ') : 'no sound: nothing was sent to DAC');
      if (r.samples.length && !audio.muted) audio.play(r.raw && !r.cps ? rawToAudio(r.raw) : toAudio(r.samples), 48000);
      return r;
    },
    /** when a step opens: load its program at address 00, ready to step */
    step(s) {
      if (s.code === undefined) return;
      setTimeout(() => { if (!timer) { fresh(); info.textContent = 'press ▶ run to hear it, or step / watch'; } }, 0);
    },
    stop() { pause(); audio.stopAll(); },
    destroy() { pause(); },
  };
}

// ------------------------------------------------------------------ nib.fs, through the real gforth

/** the Forth the bench sends to gforth: write your program to mine.nib, then let nib.fs run it */
export function nibDriver(program) {
  const lines = program.replace(/\r/g, '').split('\n');
  return [
    '\\ written by the bench: save your program as mine.nib, then let nib.fs assemble and run it',
    's" mine.nib" w/o create-file throw value nibfile',
    ...lines.map(l => `s" ${l}" nibfile write-line throw`),
    'nibfile close-file throw',
    '\\ nib.fs reads its file names from the command line with next-arg: answer for it',
    'variable nargs',
    ': next-arg ( -- addr u ) nargs @ 1 nargs +! case 0 of s" mine.nib" endof 1 of s" out.wav" endof >r 0 0 r> endcase ;',
    'require nib.fs',
  ].join('\n') + '\n';
}

/** what nib.fs printed: its bytes and its note events */
export function parseNib(stdout) {
  const bytes = ((stdout.match(/assembled \d+ bytes: ([0-9A-Fa-f ]*)/) || [])[1] || '').trim().split(/\s+/).filter(Boolean).map(x => parseInt(x, 16));
  const events = [...stdout.matchAll(/tick\s+(\d+)\s+note\s+(-?\d+)/g)].map(m => ({ tick: +m[1], note: +m[2] }));
  const consoleLines = [...stdout.matchAll(/\[console\]\s*(-?\d+)/g)].map(m => +m[1]);
  return { bytes, events, console: consoleLines };
}

export function nibBench(el, ww, ctx) {
  const { h, audio, api } = ww;
  const roll = h('div', { class: 'chip-roll' });
  const bytesEl = h('div', { class: 'chip-nibbytes' });
  const driver = h('pre', { class: 'chip-driver' });
  el.replaceChildren(h('div', { class: 'chip-bench' },
    h('div', { class: 'panel-title' }, 'nib: the notes it played (tick →, pitch ↑)'), roll,
    h('div', { class: 'panel-title' }, 'nib\'s memory after assembling'), bytesEl,
    h('details', { class: 'chip-ops' }, h('summary', {}, 'the Forth this bench sends to gforth'), driver)));
  function drawRoll(events) {
    roll.replaceChildren();
    if (!events.length) { roll.append(h('div', { class: 'note-empty' }, 'no notes yet: press ▶ run and gforth will play them')); return; }
    const end = Math.max(...events.map(e => e.tick)) + 1, lo = Math.min(...events.map(e => e.note)), hi = Math.max(...events.map(e => e.note));
    for (const e of events) roll.append(h('div', { class: 'note-bar', title: 'tick ' + e.tick + ', note ' + e.note,
      style: { left: (e.tick / end * 100) + '%', width: Math.max(1.5, 100 / end * 0.8) + '%', top: (hi === lo ? 50 : 88 - (e.note - lo) / (hi - lo) * 76) + '%' } }));
  }
  drawRoll([]);
  return {
    async run(code) {
      if (/"/.test(code)) return { ok: false, error: 'nib programs can\'t contain " here (the bench passes your lines to Forth inside s" ... ").' };
      const forth = nibDriver(code);
      driver.textContent = forth;
      const r = await api('forth.run', { code: forth, seconds: 15 });
      const stdout = (r.stdout || '').replace(/redefined [^ ]+\s*/g, '');
      const p = parseNib(stdout);
      drawRoll(p.events);
      bytesEl.textContent = p.bytes.map(b => b.toString(16).padStart(2, '0')).join(' ');
      if (r.wav && !audio.muted) audio.playWav(r.wav);
      const err = !r.ok ? (r.errors || r.error || r.stderr || 'gforth stopped') : '';
      return { ok: !!r.ok, error: err ? String(err).split('\n').slice(0, 6).join('\n') : undefined, output: stdout.trim(), events: p.events, bytes: p.bytes, wav: !!r.wav };
    },
    stop() { audio.stopAll(); },
    destroy() {},
  };
}
