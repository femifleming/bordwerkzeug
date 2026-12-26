// boards' benches: an Arduino Uno, an ESP32 serving a page, a Teensy patch, a Daisy Seed, and a
// "real chip" view (avr-gcc / arm-none-eabi-gcc: real sizes, real assembly).
//
// The pretend boards are C++ headers in sim/ (compiled by clang on the Mac, run against a pretend
// clock); the Teensy is a JavaScript model of its Audio Library (teensy.js). All the reading of
// what came back lives in runtime.js, so node can test it.
import * as R from './runtime.js';
import { readTeensy, renderTeensy, depths, asCords, OBJECTS } from './teensy.js';

const SIM = ['tracks/boards/sim'];
const GREEN = '#7fc48a';
const esc = s => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');

/** compile + run a sketch or Daisy program on the Mac; returns a bench result (no DOM) */
export async function runSim(ww, src, { stdin = '' } = {}) {
  const r = await ww.api('c.run', { code: src, lang: 'cpp', mode: 'main', includes: SIM, stdin });
  if (!r || (!r.stage && !r.ok)) return { ok: false, error: r && r.error || 'the Mac didn\'t answer (this needs the Wirewood app)' };
  if (r.stage === 'compile' || (r.ok === false && r.errors && !r.stdout && r.stage !== 'run')) {
    const p = R.compileProblem(r.errors || r.error);
    return { ok: false, stage: 'compile', line: p.line, error: p.message, output: p.text.split('\n').filter(l => !/^\s*$/.test(l)).slice(0, 12).join('\n') };
  }
  const trace = R.parseTrace(r.stderr);
  const wav = r.wav ? R.parseWav(r.wav) : null;
  const res = { ok: !!r.ok, stage: 'run', stdout: r.stdout || '', serial: R.serialLines(r.stdout), trace, wav, notes: trace.notes,
    samples: wav ? wav.mono : null, sr: wav ? wav.sampleRate : 48000 };
  if (wav) res.info = R.measure(wav.mono, wav.sampleRate);
  if (r.timedOut) res.error = 'It ran for 10 real seconds without finishing: is there a loop that never waits (no delay, no millis)?';
  else if (!r.ok) res.error = r.status > 128 || r.status < 0 ? 'The program crashed: often that\'s an array read past its end.' : 'it stopped with a problem';
  return res;
}

/** the console text for a run: what Serial printed, then notes */
function summary(r, extra = '') {
  const lines = [];
  if (r.serial && r.serial.length) lines.push(...r.serial.slice(0, 80), r.serial.length > 80 ? `… (${r.serial.length - 80} more lines)` : null);
  for (const n of r.notes || []) lines.push('· ' + n);
  if (extra) lines.push(extra);
  return lines.filter(x => x != null).join('\n');
}

function playOf(ww, r) {
  if (!r.samples || ww.audio.muted) return null;
  return ww.audio.play(r.samples, r.sr);
}

/** draw some of a sound on a canvas (a slice from the middle, so the start-up click doesn't hide it) */
function drawScope(ww, canvas, samples, sr, ms = 20, color = GREEN) {
  if (!samples || !samples.length) { ww.scope(canvas, new Float32Array(0), { color }); return; }
  const n = Math.min(samples.length, Math.round(sr * ms / 1000)), at = Math.max(0, Math.floor(samples.length / 2) - n / 2);
  ww.scope(canvas, samples.subarray(at, at + n), { color });
}

// ------------------------------------------------------------------ the real chip: sizes and assembly

function sizeView(h, r, t) {
  const T = R.TARGETS[t] || R.TARGETS.avr;
  const bar = (label, used, total) => h('div', { class: 'boards-bar' },
    h('span', {}, label), h('i', {}, h('b', { style: { width: Math.max(0.5, Math.min(100, used / total * 100)) + '%' } })),
    h('span', {}, `${used} of ${total >= 1048576 ? total / 1048576 + ' MB' : total / 1024 + ' KB'} (${(used / total * 100).toFixed(used / total < 0.01 ? 2 : 1)}%)`));
  return h('div', { class: 'boards-size' },
    h('div', { class: 'boards-chipname' }, h('b', {}, T.chip), ` · ${T.cpu} · ${T.board}`),
    bar('flash', r.size.flash, T.flash), bar('RAM', r.size.ram, T.ram),
    h('div', { class: 'boards-note' }, t === 'avr' ? 'flash keeps the program; RAM is where variables live while it runs'
      : 'compiled alone (-c), before linking: only your functions, no startup code or libraries'));
}

function asmView(h, asm) {
  const pre = h('pre', { class: 'boards-asm' });
  pre.innerHTML = esc(asm).split('\n').map(l => {
    if (/^[0-9a-f]+ <[^>]+>:$/.test(l.trim())) return `<span class="boards-fn">${l}</span>`;
    return l.replace(/^(\s*[0-9a-f]+:)(\s+)([a-z][\w.]*)/, (m, a, s, op) =>
      `<span class="boards-addr">${a}</span>${s}<span class="${/^(sbi|cbi|out|in|str|ldr|vmul|vadd|vfma|vldr|vstr|vmla)/.test(op) ? 'boards-hot' : 'boards-op'}">${op}</span>`);
  }).join('\n');
  return pre;
}

/** mcu.size for C code: { ok, target, size, asm, instructions } */
export async function realSize(ww, code, target) {
  const r = await ww.api('mcu.size', { code, target });
  if (!r || !r.ok) {
    const p = R.compileProblem(r && (r.errors || r.error));
    return { ok: false, stage: 'compile', target, line: p.line, error: p.message, output: p.text.split('\n').filter(Boolean).slice(0, 12).join('\n') };
  }
  const size = R.parseSize(r.size, target), asm = R.tidyAsm(r.asm);
  return { ok: true, target, size, flash: size.flash, ram: size.ram, asm, instructions: R.countInstructions(asm), raw: r.size,
    output: `${R.TARGETS[target].chip}: ${size.flash} bytes of flash, ${size.ram} bytes of RAM, ${R.countInstructions(asm)} instructions shown` };
}

// ------------------------------------------------------------------ the Uno

const DIGITAL = [13, 12, 11, 10, 9, 8, 7, 6, 5, 4, 3, 2, 1, 0];
const PWM = new Set([3, 5, 6, 9, 10, 11]);
const pinX = p => p >= 8 ? 182 + (13 - p) * 16 : 284 + (7 - p) * 16;

function unoSvg() {
  let s = `<svg viewBox="0 0 420 250" class="boards-uno" xmlns="http://www.w3.org/2000/svg">
  <rect x="12" y="8" width="400" height="234" rx="10" fill="#0f5c66" stroke="#2c8c96"/>
  <rect x="0" y="34" width="56" height="46" rx="3" fill="#a9b0b6"/><rect x="8" y="42" width="40" height="30" fill="#7d858b"/>
  <rect x="2" y="164" width="44" height="48" rx="4" fill="#151515"/><circle cx="24" cy="188" r="9" fill="#333"/>
  <text x="66" y="62" class="boards-tiny">USB: power + programs</text>
  <rect x="140" y="12" width="${8 * 16 + 4}" height="18" rx="2" fill="#151515"/><rect x="280" y="12" width="${8 * 16}" height="18" rx="2" fill="#151515"/>`;
  for (const [x, lab] of [[150, 'AREF'], [166, 'GND']]) s += `<rect x="${x - 3}" y="18" width="6" height="6" fill="#444"/><text x="${x}" y="40" class="boards-pinlab">${lab}</text>`;
  for (const p of DIGITAL) {
    const x = pinX(p);
    s += `<rect x="${x - 3}" y="18" width="6" height="6" fill="#bfa04a"/>
      <text x="${x}" y="40" class="boards-pinlab">${PWM.has(p) ? '~' : ''}${p}</text>
      <circle id="led${p}" cx="${x}" cy="52" r="5" class="boards-led"/>
      <text id="snd${p}" x="${x}" y="68" class="boards-snd"></text>`;
  }
  s += `<text x="300" y="86" class="boards-tiny">DIGITAL (PWM ~)</text>
  <rect x="96" y="96" width="16" height="9" rx="2" fill="#151515"/><rect id="ledL" x="96" y="96" width="16" height="9" rx="2" class="boards-led"/>
  <text x="104" y="118" class="boards-pinlab">L</text><text x="122" y="104" class="boards-tiny">(pin 13's LED)</text>
  <rect x="96" y="132" width="16" height="9" rx="2" fill="#7fc48a"/><text x="122" y="140" class="boards-tiny">ON</text>
  <g transform="translate(200 132)"><rect width="176" height="44" rx="2" fill="#141414"/>`;
  for (let i = 0; i < 14; i++) s += `<rect x="${6 + i * 12}" y="-5" width="5" height="5" fill="#aaa"/><rect x="${6 + i * 12}" y="44" width="5" height="5" fill="#aaa"/>`;
  s += `<text x="88" y="20" text-anchor="middle" class="boards-chiptext">ATMEGA328P</text><text x="88" y="34" text-anchor="middle" class="boards-tiny">16 MHz · 32 KB flash · 2 KB RAM</text></g>
  <rect x="160" y="216" width="${7 * 16}" height="18" rx="2" fill="#151515"/><rect x="290" y="216" width="${6 * 16 + 4}" height="18" rx="2" fill="#151515"/>`;
  ['IO', 'RST', '3V3', '5V', 'GND', 'GND', 'VIN'].forEach((lab, i) => { const x = 168 + i * 16; s += `<rect x="${x - 3}" y="222" width="6" height="6" fill="#444"/><text x="${x}" y="212" class="boards-pinlab">${lab}</text>`; });
  for (let i = 0; i < 6; i++) { const x = 300 + i * 16; s += `<rect x="${x - 3}" y="222" width="6" height="6" fill="#bfa04a"/><text x="${x}" y="212" class="boards-pinlab">A${i}</text><text id="pot${i}" x="${x}" y="196" class="boards-potval"></text>`; }
  return s + '</svg>';
}

export function unoBench(el, ww, ctx) {
  const { h, audio } = ww;
  const board = h('div', { class: 'boards-board', html: unoSvg() });
  const svg = board.firstElementChild;
  const canvas = h('canvas', { class: 'scope', width: 800, height: 160 });
  const status = h('div', { class: 'readout boards-status' }, 'press ▶ run: the sketch runs on a pretend Uno for a few seconds of Arduino time, then plays back here');
  const pots = { A0: 512, A1: 256, A2: 768 };
  let turnA0 = false, holdD2 = false, step = null, lastOk = false, handle = null, raf = 0, rerun = 0;
  const potRow = h('div', { class: 'boards-pots' });
  const potInputs = {};
  for (const k of Object.keys(pots)) {
    const val = h('b', {}, pots[k]);
    const input = h('input', { type: 'range', min: 0, max: 1023, value: pots[k], oninput: () => { pots[k] = +input.value; val.textContent = input.value; drawPots(); again(); } });
    potInputs[k] = { input, val };
    potRow.append(h('label', {}, h('span', {}, 'pot on ' + k + ' ', val), input));
  }
  const turn = h('input', { type: 'checkbox', onchange: () => { turnA0 = turn.checked; drawPots(); again(); } });
  const hold = h('input', { type: 'checkbox', onchange: () => { holdD2 = hold.checked; again(); } });
  const toggles = h('div', { class: 'boards-toggles' },
    h('label', {}, turn, ' turn A0 slowly from 0 to 1023 while it runs'),
    h('label', {}, hold, ' hold the button on pin 2 (it connects pin 2 to GND)'));
  // the real chip
  const realOut = h('div', { class: 'boards-realout' });
  const realBox = h('details', { class: 'boards-real' }, h('summary', {}, 'on the real chip: size, assembly, upload'),
    h('div', { class: 'boards-btns' },
      h('button', { class: 'btn ghost small', onclick: () => showSize() }, 'size + assembly (avr-gcc)'),
      h('button', { class: 'btn ghost small', onclick: () => cliCompile() }, 'compile with arduino-cli'),
      h('button', { class: 'btn ghost small', onclick: () => findBoards() }, 'look for a plugged-in board')),
    realOut);
  el.replaceChildren(h('div', { class: 'panel-title' }, 'Arduino Uno (pretend)'), board, potRow, toggles, canvas, status, realBox);
  drawScope(ww, canvas, null);
  drawPots();

  function inputs() {
    const o = { A0: turnA0 ? [0, 1023] : pots.A0, A1: pots.A1, A2: pots.A2 };
    if (holdD2) o.D2 = 0;
    return Object.assign(o, (step && step.inputs) || {});
  }
  function drawPots() {
    const i = inputs();
    for (let k = 0; k < 6; k++) { const t = svg.querySelector('#pot' + k), v = i['A' + k]; if (t) t.textContent = v == null ? '' : Array.isArray(v) ? '↻' : v; }
  }
  function again() { if (!lastOk || !ctx.code) return; clearTimeout(rerun); rerun = setTimeout(() => api.run(ctx.code, step).then(r => { if (ctx.print && r.output) ctx.print('\n· again, with the new settings:\n' + r.output + '\n'); ctx.report && ctx.report(r); }), 500); }
  function setLed(p, level, sound) {
    const c = svg.querySelector('#led' + p); if (!c) return;
    c.style.opacity = level > 0 ? 0.25 + 0.75 * level : '';
    c.classList.toggle('on', level > 0);
    const n = svg.querySelector('#snd' + p); if (n) n.textContent = sound ? '♪' : '';
    if (p === 13) { const L = svg.querySelector('#ledL'); L.classList.toggle('on', level > 0); L.style.opacity = level > 0 ? 0.25 + 0.75 * level : ''; }
  }
  function clearLeds() { for (const p of DIGITAL) setLed(p, 0, false); }
  /** replay the pins in real time, from the trace */
  function replay(trace) {
    cancelAnimationFrame(raf); clearLeds();
    const ev = trace.events.filter(e => e.kind !== 'mode');
    const tone = {}, t0 = performance.now();
    let i = 0;
    const end = Math.max(trace.end, ev.length ? ev[ev.length - 1].t : 0);
    const frame = () => {
      const now = performance.now() - t0;
      while (i < ev.length && ev[i].t <= now) {
        const e = ev[i++];
        if (e.kind === 'pin') setLed(e.pin, e.v, tone[e.pin]);
        else if (e.kind === 'pwm') setLed(e.pin, e.v / 255, trace.stats[e.pin] && trace.stats[e.pin].pwms > trace.end);
        else if (e.kind === 'tone') { tone[e.pin] = e.v > 0; setLed(e.pin, e.v > 0 ? 0.6 : 0, e.v > 0); }
      }
      if (now < end + 200 && (i < ev.length || now < end)) raf = requestAnimationFrame(frame);
    };
    frame();
  }
  function finalLeds(trace) {
    clearLeds();
    for (const [p, s] of Object.entries(trace.stats)) if (+p <= 13) setLed(+p, s.level ? 1 : 0, s.tones > 0 || s.pwms > trace.end);
  }

  async function showSize(src = ctx.code) {
    realOut.replaceChildren(h('div', { class: 'boards-note' }, 'compiling for the ATmega328P…'));
    const r = await realSize(ww, R.avrProgram(src || '').code, 'avr');
    realOut.replaceChildren(...(r.ok ? [sizeView(h, r, 'avr'), h('div', { class: 'boards-note' }, 'your setup() and loop() in AVR assembly (sbi/cbi set and clear one bit of a port: one LED):'), asmView(h, r.asm)]
      : [h('pre', { class: 'boards-err' }, (r.line ? 'line ' + r.line + ': ' : '') + r.error + '\n\n' + (r.output || ''))]));
    return r;
  }
  async function cliCompile() {
    realOut.replaceChildren(h('div', { class: 'boards-note' }, 'arduino-cli is compiling with the real Arduino core (the first time can take a minute)…'));
    const r = await ww.api('arduino.build', { code: ctx.code || '', fqbn: 'arduino:avr:uno', upload: false });
    const used = String(r.output || '').match(/Sketch uses (\d+) bytes/);
    realOut.replaceChildren(h('div', { class: 'boards-note' }, r.ok ? `the real Arduino core: ${used ? used[1] + ' bytes of flash' : 'compiled'}. (The tiny core above is smaller because it does less: no Serial buffer, no pin tables.)` : 'arduino-cli said no:'),
      h('pre', { class: r.ok ? 'boards-asm' : 'boards-err' }, String((r.output || '') + (r.errors || r.error || '')).trim().slice(0, 3000)));
  }
  async function findBoards() {
    realOut.replaceChildren(h('div', { class: 'boards-note' }, 'asking arduino-cli what\'s plugged in…'));
    const r = await ww.api('arduino.boards');
    let list = [];
    try { const j = JSON.parse(r.json || '{}'); list = (j.detected_ports || j || []).filter(p => p.matching_boards && p.matching_boards.length); } catch (e) {}
    if (!list.length) { realOut.replaceChildren(h('div', { class: 'boards-note' }, r.ok ? 'no Arduino found. Plug an Uno or Nano in with a USB cable and look again.' : (r.error || 'arduino-cli didn\'t answer'))); return; }
    realOut.replaceChildren(...list.map(p => {
      const b = p.matching_boards[0], port = p.port && p.port.address;
      const avr = /^arduino:avr:/.test(b.fqbn || '');
      return h('div', { class: 'boards-found' }, h('span', {}, `${b.name} on ${port}`), avr
        ? h('button', { class: 'btn small', onclick: async e => {
          if (!confirm(`Upload this sketch to the ${b.name} on ${port}? It replaces what's on the board now.`)) return;
          e.target.disabled = true; e.target.textContent = 'uploading…';
          const u = await ww.api('arduino.build', { code: ctx.code || '', fqbn: b.fqbn, upload: true, port });
          e.target.textContent = u.ok ? 'uploaded ✓' : 'didn\'t work';
          realOut.append(h('pre', { class: u.ok ? 'boards-asm' : 'boards-err' }, String((u.output || '') + (u.errors || '')).trim().slice(0, 2000)));
        } }, 'upload')
        : h('span', { class: 'boards-note' }, 'needs its own core (arduino-cli core install …)'));
    }));
  }

  const api = {
    step(s) {
      step = s; lastOk = false;
      const i = (s && s.inputs) || {};
      turn.checked = turnA0 = Array.isArray(i.A0);
      hold.checked = holdD2 = i.D2 === 0;
      for (const k of Object.keys(potInputs)) if (typeof i[k] === 'number') { pots[k] = i[k]; potInputs[k].input.value = i[k]; potInputs[k].val.textContent = i[k]; }
      drawPots();
      if (s && s.real) realBox.open = true;
    },
    async run(code, s) {
      s = s || step || {};
      handle && handle.stop(); cancelAnimationFrame(raf);
      if (s.real) {                                   // this step looks at the real chip instead
        const r = await showSize(code);
        realBox.open = true;
        return Object.assign(r, { code });
      }
      status.textContent = 'compiling and running…';
      const inp = inputs();
      // s.world: what else happens on the pins, as lines for sim/Arduino.h (RX, MUX, NOISE, "A0 seq ...")
      const r = await runSim(ww, R.simProgram(code, { seconds: s.seconds || 3 }), { stdin: R.inputsText(inp) + (s.world || []).join('\n') });
      r.code = code; r.inputs = inp;
      lastOk = r.stage === 'run';
      if (r.stage !== 'run') { status.textContent = 'it didn\'t compile yet: the console says where'; return r; }
      const tones = R.tonesOf(r.trace);
      const changes = Object.entries(r.trace.stats).filter(([p, st]) => st.toggles || st.pwms || st.tones)
        .map(([p, st]) => `pin ${p}: ${st.tones ? st.tones + ' tone' + (st.tones > 1 ? 's' : '') : st.pwms ? st.pwms + ' analogWrite' + (st.pwms > 1 ? 's' : '') : st.toggles + ' change' + (st.toggles > 1 ? 's' : '')}`);
      status.textContent = `ran ${(r.trace.end / 1000).toFixed(2)} s of Arduino time` + (changes.length ? ' · ' + changes.join(' · ') : ' · no pin changed') +
        (r.info && r.info.peak > 0.01 ? (r.info.hz > 20 && !tones.length ? ` · sound ≈ ${Math.round(r.info.hz)} Hz` : tones.length ? ` · last tone ${Math.round(tones[tones.length - 1].freq)} Hz` : ' · sound') : '');
      r.output = summary(r, r.serial.length ? '' : '(nothing printed: Serial.println( ) shows things here)');
      drawScope(ww, canvas, r.samples, r.sr);
      if (audio.muted) finalLeds(r.trace); else { replay(r.trace); handle = playOf(ww, r); }
      return r;
    },
    stop() { handle && handle.stop(); cancelAnimationFrame(raf); },
    destroy() { handle && handle.stop(); cancelAnimationFrame(raf); clearTimeout(rerun); },
  };
  return api;
}

// ------------------------------------------------------------------ the real chip, for plain C

export function chipBench(el, ww, ctx) {
  const { h } = ww;
  let target = 'avr', step = null;
  const tabs = h('div', { class: 'boards-tabs' });
  const view = h('div', { class: 'boards-realout' }, h('div', { class: 'boards-note' }, 'press ▶ run: your C is compiled for a real chip, and you see how big it is and what the chip will actually do'));
  function drawTabs() {
    tabs.replaceChildren(...Object.entries(R.TARGETS).map(([k, t]) => h('button', { class: 'boards-tab' + (k === target ? ' on' : ''), onclick: () => { target = k; drawTabs(); } },
      h('b', {}, t.chip), h('small', {}, t.board))));
  }
  drawTabs();
  el.replaceChildren(h('div', { class: 'panel-title' }, 'compile for a real chip'), tabs, view);
  const me = {
    step(s) { step = s; if (s && s.target) { target = s.target; drawTabs(); } },
    async run(code, s) {
      s = s || step || {};
      view.replaceChildren(h('div', { class: 'boards-note' }, `compiling for the ${R.TARGETS[target].chip}…`));
      const r = await realSize(ww, code, target);
      if (r.ok) view.replaceChildren(sizeView(h, r, target), asmView(h, r.asm));
      else view.replaceChildren(h('pre', { class: 'boards-err' }, (r.line ? 'line ' + r.line + ': ' : '') + r.error));
      return Object.assign(r, { code });
    },
    stop() {}, destroy() {},
  };
  return me;
}

// ------------------------------------------------------------------ the ESP32: a web page on the chip

const SHIM = `<script>
  // Wirewood: fetch() goes to the pretend ESP32 (the bench), the way it would go over Wi-Fi to the real one
  window.fetch = function (url) { parent.postMessage({ wwEsp: String(url) }, '*'); return Promise.resolve(new Response('ok')); };
</script><style>html { background: #fff; color: #111; font-family: -apple-system, sans-serif; }</style>\n`;

export function espBench(el, ww, ctx) {
  const { h, audio } = ww;
  const addr = h('div', { class: 'boards-urlbar' }, h('span', { class: 'boards-lock' }, '◌'), h('span', {}, 'http://192.168.4.1/'));
  const frame = h('iframe', { class: 'boards-page', sandbox: 'allow-scripts', title: 'the page the ESP32 serves',
    srcdoc: '<p style="font: 13px -apple-system, sans-serif; color: #999; padding: 8px">the page the ESP32 serves shows up here, as your phone would show it</p>' });
  const phone = h('div', { class: 'boards-phone' }, addr, frame);
  const canvas = h('canvas', { class: 'scope', width: 800, height: 140 });
  const status = h('div', { class: 'readout boards-status' }, 'press ▶ run: the ESP32 starts, and the page it serves appears above, as your phone would show it');
  const chip = h('div', { class: 'boards-esp', html: `<svg viewBox="0 0 420 70" xmlns="http://www.w3.org/2000/svg"><rect x="4" y="6" width="412" height="58" rx="5" fill="#1d1d22" stroke="#444"/>
    <rect x="20" y="16" width="120" height="38" rx="2" fill="#b7bcc2"/><text x="80" y="38" text-anchor="middle" class="boards-chiptext" style="fill:#222">ESP32-WROOM</text>
    <path d="M150 20 h22 v8 h-14 v8 h14 v8 h-22" fill="none" stroke="#bfa04a" stroke-width="2"/><text x="182" y="30" class="boards-tiny">antenna: Wi-Fi + Bluetooth</text>
    <text x="182" y="46" class="boards-tiny">2 cores · 240 MHz · 3.3 V pins</text>
    <rect x="330" y="18" width="74" height="34" rx="3" fill="#1b4f8a"/><text x="367" y="33" text-anchor="middle" class="boards-tiny" style="fill:#fff">PCM5102</text><text x="367" y="45" text-anchor="middle" class="boards-tiny" style="fill:#cfe">I2S DAC → out</text></svg>` });
  el.replaceChildren(h('div', { class: 'panel-title' }, 'ESP32 (pretend) + a PCM5102 DAC'), chip, phone, canvas, status);
  drawScope(ww, canvas, null);
  let step = null, handle = null, timer = 0, busy = false, code = '';

  async function go(requests, src) {
    const r = await runSim(ww, R.simProgram(src, { seconds: (step && step.seconds) || 1.5 }), { stdin: R.inputsText({}, requests) + ((step && step.world) || []).join('\n') });
    r.code = src; r.requests = requests;
    if (r.stage !== 'run') { status.textContent = 'it didn\'t compile yet: the console says where'; return r; }
    r.page = (r.trace.http.find(x => x.path === '/' && /html/.test(x.type)) || {}).body || null;
    r.wifi = r.trace.wifi; r.i2s = r.trace.i2s;
    r.output = summary(r, r.trace.http.map(x => `→ ${x.path}: ${x.code} ${x.type}, ${x.body.length} bytes`).join('\n'));
    drawScope(ww, canvas, r.samples, r.sr);
    status.textContent = (r.trace.wifi ? (r.trace.wifi.how === 'ap' ? `its own Wi-Fi called "${r.trace.wifi.name}"` : `joined "${r.trace.wifi.name}"`) : 'no Wi-Fi started') +
      (r.trace.i2s && r.trace.i2s.rate ? ` · I2S ${r.trace.i2s.rate} Hz, ${r.trace.i2s.bits}-bit, ${r.trace.i2s.channels === 2 ? 'stereo' : 'mono'}` : ' · I2S not started') +
      (r.info && r.info.hz > 20 ? ` · ≈ ${Math.round(r.info.hz)} Hz` : '');
    handle && handle.stop(); handle = playOf(ww, r);
    return r;
  }
  function onMessage(e) {
    if (e.source !== frame.contentWindow || !e.data || typeof e.data.wwEsp !== 'string') return;
    const url = e.data.wwEsp.replace(/^https?:\/\/[^/]+/, '') || '/';
    addr.lastChild.textContent = 'http://192.168.4.1' + (url.startsWith('/') ? url : '/' + url);
    clearTimeout(timer);
    timer = setTimeout(async () => {
      if (busy) return; busy = true;
      const r = await go([url], code);
      busy = false;
      ctx.print && r.output && ctx.print('\n' + r.output + '\n');
      ctx.report && ctx.report(r);
    }, 250);
  }
  addEventListener('message', onMessage);
  const me = {
    step(s) { step = s; },
    async run(src, s) {
      step = s || step; code = src;
      status.textContent = 'compiling and starting the ESP32…';
      const r = await go((step && step.requests) || ['/'], src);
      if (r.page != null) { frame.srcdoc = SHIM + r.page; addr.lastChild.textContent = 'http://192.168.4.1/'; }
      else if (r.stage === 'run') frame.srcdoc = SHIM + '<p style="color:#888">(no page: nothing answered "/" with text/html yet)</p>';
      return r;
    },
    stop() { handle && handle.stop(); audio.stopAll(); },
    destroy() { handle && handle.stop(); removeEventListener('message', onMessage); clearTimeout(timer); },
  };
  return me;
}

// ------------------------------------------------------------------ the Teensy: an Audio Library patch

function patchSvg(patch, active) {
  const d = depths(patch);
  const audioObjs = patch.objects.filter(o => OBJECTS[o.type].kind !== 'control');
  const ctrl = patch.objects.filter(o => OBJECTS[o.type].kind === 'control');
  const cols = {};
  for (const o of audioObjs) (cols[d[o.name]] = cols[d[o.name]] || []).push(o);
  const W = 118, GAP = 46, pos = {};
  const nCols = Math.max(1, ...Object.keys(cols).map(Number).map(x => x + 1));
  let H = 40;
  for (const [c, list] of Object.entries(cols)) {
    let y = 14;
    for (const o of list) { const def = OBJECTS[o.type], hh = Math.max(def.ins, def.outs, 1) * 14 + 22; pos[o.name] = { x: 10 + c * (W + GAP), y, h: hh }; y += hh + 16; }
    H = Math.max(H, y);
  }
  const ctrlY = H + 4;
  ctrl.forEach((o, i) => { pos[o.name] = { x: 10 + i * (W + GAP), y: ctrlY, h: 30 }; });
  if (ctrl.length) H = ctrlY + 40;
  const width = 20 + nCols * (W + GAP) - GAP;
  const port = (o, k, out) => { const p = pos[o]; return [p.x + (out ? W : 0), p.y + 20 + k * 14]; };
  let s = `<svg viewBox="0 0 ${Math.max(width, 300)} ${H}" class="boards-patch" xmlns="http://www.w3.org/2000/svg">`;
  for (const c of patch.cords) {
    const [x1, y1] = port(c.from, c.fromPort, true), [x2, y2] = port(c.to, c.toPort, false);
    const dx = Math.max(30, Math.abs(x2 - x1) / 2);
    s += `<path d="M${x1} ${y1} C${x1 + dx} ${y1} ${x2 - dx} ${y2} ${x2} ${y2}" class="boards-cord"/>`;
  }
  for (const o of patch.objects) {
    const p = pos[o.name], def = OBJECTS[o.type];
    s += `<g transform="translate(${p.x} ${p.y})" class="boards-obj k-${def.kind}${active && active.has(o.name) ? ' live' : ''}"><rect width="${W}" height="${p.h}" rx="5"/>
      <text x="${W / 2}" y="13" text-anchor="middle" class="boards-objname">${esc(o.name)}</text>
      <text x="${W / 2}" y="${p.h - 5}" text-anchor="middle" class="boards-objtype">${esc(o.type.replace(/^Audio/, ''))}</text>`;
    for (let k = 0; k < def.ins; k++) s += `<rect x="-4" y="${16 + k * 14}" width="8" height="8" class="boards-port"/>`;
    for (let k = 0; k < def.outs; k++) s += `<rect x="${W - 4}" y="${16 + k * 14}" width="8" height="8" class="boards-port"/>`;
    s += '</g>';
  }
  return s + '</svg>';
}

export function teensyBench(el, ww, ctx) {
  const { h, audio } = ww;
  const graph = h('div', { class: 'boards-graph' }, h('div', { class: 'boards-note' }, 'press ▶ run: your objects and patch cords are drawn here, like the Audio Design Tool, and the patch plays'));
  const canvas = h('canvas', { class: 'scope', width: 800, height: 140 });
  const cords = h('pre', { class: 'boards-cords' });
  const status = h('div', { class: 'readout boards-status' }, 'Teensy 4.0 + audio shield (SGTL5000): 600 MHz Cortex-M7, 44.1 kHz, blocks of 128 samples');
  el.replaceChildren(h('div', { class: 'panel-title' }, 'Teensy 4 + audio shield (pretend)'), graph, canvas, status,
    h('div', { class: 'panel-title', style: { marginTop: '12px' } }, 'the same patch, written as cords'), cords);
  drawScope(ww, canvas, null, 44100, 20, '#e6a35a');
  let handle = null;
  function draw(code) {                         // show a patch without playing it
    const patch = readTeensy(code || '');
    if (!patch.ok || !patch.objects.length) return;
    graph.innerHTML = patchSvg(patch, null);
    cords.textContent = asCords(patch).join('\n') || '(no cords yet)';
  }
  const me = {
    step(s) { if (s && typeof s.code === 'string') draw(s.code); },
    async run(code, s) {
      handle && handle.stop();
      const patch = readTeensy(code);
      if (!patch.ok) return { ok: false, error: patch.error, line: patch.line, code };
      const r = renderTeensy(patch, (s && s.seconds) || 3);
      const live = new Set(r.events.map(e => e.obj));
      graph.innerHTML = patchSvg(patch, live);
      cords.textContent = asCords(patch).join('\n') || '(no cords yet)';
      drawScope(ww, canvas, r.mono, r.sr, 25, '#e6a35a');
      const info = R.measure(r.mono, r.sr);
      status.textContent = `${patch.objects.length} objects · ${patch.cords.length} cords · ${r.events.length} calls` + (info.peak > 0.005 ? ` · loudest ${info.peak.toFixed(2)}` : ' · silent');
      if (!audio.muted && info.peak > 0) handle = audio.play(r.mono, r.sr);
      const output = [`${patch.objects.length} objects, ${patch.cords.length} patch cords`, ...r.notes.map(n => '· ' + n)].join('\n');
      return { ok: true, code, patch, objects: patch.objects, cords: patch.cords, events: r.events, notes: r.notes, samples: r.mono, left: r.left, right: r.right, sr: r.sr, info, output };
    },
    stop() { handle && handle.stop(); audio.stopAll(); },
    destroy() { handle && handle.stop(); },
  };
  return me;
}

// ------------------------------------------------------------------ the Daisy Seed

export function daisyBench(el, ww, ctx) {
  const { h, audio } = ww;
  const knobs = [0.5, 0.5];
  const vals = knobs.map(v => h('b', {}, v.toFixed(2)));
  const ramps = [false, false];
  const knobRow = h('div', { class: 'boards-pots' }, knobs.map((v, i) => {
    const input = h('input', { type: 'range', min: 0, max: 1, step: 0.01, value: v, oninput: () => { knobs[i] = +input.value; vals[i].textContent = knobs[i].toFixed(2); again(); } });
    return h('label', {}, h('span', {}, `knob on ADC ${i} (pin A${i}) `, vals[i]), input);
  }));
  const rampBox = h('input', { type: 'checkbox', onchange: () => { ramps[0] = rampBox.checked; again(); } });
  const seed = h('div', { class: 'boards-esp', html: `<svg viewBox="0 0 420 74" xmlns="http://www.w3.org/2000/svg"><rect x="4" y="10" width="412" height="54" rx="4" fill="#1f2a1f" stroke="#4a5a4a"/>
    ${Array.from({ length: 20 }, (_, i) => `<rect x="${14 + i * 20}" y="12" width="6" height="6" fill="#bfa04a"/><rect x="${14 + i * 20}" y="56" width="6" height="6" fill="#bfa04a"/>`).join('')}
    <rect x="30" y="26" width="64" height="26" rx="2" fill="#a9b0b6"/><text x="62" y="43" text-anchor="middle" class="boards-tiny" style="fill:#222">USB</text>
    <rect x="120" y="22" width="58" height="34" fill="#141414"/><text x="149" y="36" text-anchor="middle" class="boards-tiny">STM32H750</text><text x="149" y="48" text-anchor="middle" class="boards-tiny">480 MHz M7</text>
    <rect x="196" y="24" width="44" height="30" fill="#141414"/><text x="218" y="42" text-anchor="middle" class="boards-tiny">codec</text>
    <rect x="256" y="24" width="60" height="30" fill="#141414"/><text x="286" y="37" text-anchor="middle" class="boards-tiny">64 MB</text><text x="286" y="48" text-anchor="middle" class="boards-tiny">SDRAM</text>
    <circle id="dled" cx="340" cy="38" r="5" class="boards-led"/><text x="352" y="42" class="boards-tiny">LED</text><text x="380" y="42" class="boards-tiny">BOOT</text></svg>` });
  const canvas = h('canvas', { class: 'scope', width: 800, height: 150 });
  const status = h('div', { class: 'readout boards-status' }, 'press ▶ run: hw.StartAudio calls your AudioCallback a block at a time, and you hear what it filled');
  el.replaceChildren(h('div', { class: 'panel-title' }, 'Daisy Seed (pretend)'), seed, knobRow,
    h('div', { class: 'boards-toggles' }, h('label', {}, rampBox, ' turn knob 0 from 0 to 1 while it plays')), canvas, status);
  drawScope(ww, canvas, null, 48000, 20, '#9fd6b0');
  let step = null, handle = null, lastOk = false, rerun = 0;
  function stdin() {
    const k = Object.assign({}, ...knobs.map((v, i) => ({ ['K' + i]: ramps[i] ? 'ramp 0 1' : v })), (step && step.knobs) || {});
    return Object.entries(k).map(([n, v]) => `${n} ${v}`).join('\n') + '\n';
  }
  function again() { if (!lastOk || !ctx.code) return; clearTimeout(rerun); rerun = setTimeout(() => api.run(ctx.code, step).then(r => { if (ctx.print && r.output) ctx.print('\n· again, with the new settings:\n' + r.output + '\n'); ctx.report && ctx.report(r); }), 500); }
  const api = {
    step(s) { step = s; lastOk = false; },
    async run(code, s) {
      s = s || step || {};
      handle && handle.stop();
      status.textContent = 'compiling and running…';
      const r = await runSim(ww, `#define WW_SECONDS ${s.seconds || 2}\n#line 1\n` + code, { stdin: stdin() });
      r.code = code;
      lastOk = r.stage === 'run';
      if (r.stage !== 'run') { status.textContent = 'it didn\'t compile yet: the console says where'; return r; }
      r.daisy = r.trace.daisy;
      if (r.wav) { r.left = r.wav.data[0]; r.right = r.wav.data[1] || r.wav.data[0]; }
      if (!r.daisy || !r.daisy.blocks) r.error = r.error || 'hw.StartAudio(AudioCallback) never ran: is it at the end of main?';
      const led = r.trace.leds.length ? r.trace.leds[r.trace.leds.length - 1].on : false;
      el.querySelector('#dled') && el.querySelector('#dled').classList.toggle('on', led);
      r.output = summary(r);
      drawScope(ww, canvas, r.samples, r.sr, 20, '#9fd6b0');
      status.textContent = r.daisy && r.daisy.blocks ? `AudioCallback ran ${r.daisy.blocks} times, ${r.daisy.block} samples each, at ${r.daisy.rate} Hz (${(r.daisy.block / r.daisy.rate * 1000).toFixed(2)} ms a block)` +
        (r.info ? ` · loudest ${r.info.peak.toFixed(2)}` + (r.info.hz > 20 ? ` · ≈ ${Math.round(r.info.hz)} Hz` : '') : '') + (r.daisy.clipped ? ' · some samples clipped' : '') : 'no audio ran';
      handle = playOf(ww, r);
      return r;
    },
    stop() { handle && handle.stop(); audio.stopAll(); },
    destroy() { handle && handle.stop(); clearTimeout(rerun); },
  };
  return api;
}
