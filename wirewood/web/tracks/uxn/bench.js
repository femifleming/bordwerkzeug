// The uxn bench: a little Varvara. Your Uxntal is assembled here (uxnasm.js), run on a uxn
// written in JavaScript (uxn.js), and you see everything it touches: the screen, the two stacks,
// the memory around the program counter, and what it wrote to the console.
//
// A step can ask for more:   frames: n    run n screen frames before the check looks
//                            real: true   also run it with the real uxnasm + uxncli on this Mac
//                            files: {}    other .tal files that ~name.tal can include
//                            disk: {}     files the File device finds there ({ 'note.txt': 'text' })
//                            lint: true   list unused labels the way uxnasm does
//                            scope: true  draw the last note's wave and envelope
import { assemble } from './uxnasm.js';
import { Varvara, renderNote, bytesToSamples, disasm } from './uxn.js';
import { BOAT } from './programs.js';

const hx = (v, n = 2) => v.toString(16).padStart(n, '0');
const KEYS = { ArrowUp: 'up', ArrowDown: 'down', ArrowLeft: 'left', ArrowRight: 'right', Control: 'a', Alt: 'b', Shift: 'select', Home: 'start' };
const SPECIAL = { Enter: 0x0d, Escape: 0x1b, Backspace: 0x08, Tab: 0x09, Delete: 0x7f };

/** a fresh machine with this ROM, then events: 'frame', {frames: n}, 'up'..'right'/'a'/'b', {key: 'x' or code}, {mouse: [x, y, state]},
 *  {down: 'a'} / {up: 'a'} (a button held, then let go), {type: 'text'} (the console) */
export function replay(rom, events = [], opts) {
  const m = new Varvara(opts);
  m.boot(rom);
  for (const e of events) {
    if (e === 'frame') m.frame();
    else if (typeof e === 'string') m.press(e);
    else if (e.frames) for (let i = 0; i < e.frames; i++) m.frame();
    else if (e.key !== undefined) m.press(typeof e.key === 'string' && e.key.length === 1 ? e.key.charCodeAt(0) : e.key);
    else if (e.mouse) m.mouse(...e.mouse);
    else if (e.down) m.buttonDown(e.down, true);
    else if (e.up) m.buttonDown(e.up, false);
    else if (e.type !== undefined) for (const ch of e.type) m.type(ch);
  }
  return m;
}

const enc = v => typeof v === 'string' ? new TextEncoder().encode(v) : Uint8Array.from(v);
/** a step's disk ({ name: text or bytes }) as the bytes the File device wants */
export function disk(files) { const out = {}; for (const [k, v] of Object.entries(files || {})) out[k] = enc(v); return out; }

/** ~file.tal written out in place: what uxnasm does with an include, so the real tools can have one file */
export function flatten(code, files, depth = 0) {
  if (!files || depth > 8) return code;
  let out = '', i = 0, level = 0;
  while (i < code.length) {
    const c = code[i];
    if (c <= ' ') { out += c; i++; continue; }
    let j = i; while (j < code.length && code[j] > ' ') j++;
    const w = code.slice(i, j); i = j;
    if (w[0] === '(') level++;
    if (level) { for (const ch of w.slice(w[0] === '(' ? 1 : 0)) { if (ch === '(') level++; else if (ch === ')') level--; } out += w; continue; }
    out += w[0] === '~' && files[w.slice(1)] !== undefined ? flatten(files[w.slice(1)], files, depth + 1) : w;
  }
  return out;
}

/** assemble and run on a fresh Varvara: everything a check might want to look at (no DOM, node uses it too) */
export function runTal(code, step = {}, onNote = null, onDisk = null) {
  const a = assemble(code, { files: step.files || null });
  if (!a.ok) return { ok: false, error: a.error, line: a.line, output: '' };
  const date = new Date();                                    // one moment for the whole run, so a check can know what the clock said
  const m = new Varvara({ files: onDisk || disk(step.disk), clock: () => date });
  m.onNote = onNote;
  const finished = m.boot(a.rom);
  const frames = step.frames ?? 2;
  for (let i = 0; i < frames && m.peek2(0x20) && !m.halted; i++) m.frame();
  const bytes = new Uint8Array(m.out);
  const audioOut = !finished && bytes.length > 2000;          // a program that never rests, writing bytes: a bytebeat
  let output = audioOut ? `${bytes.length} bytes written: playing them as 8-bit sound at 8000 a second` : m.text;
  if (m.err.length) output += (output ? '\n' : '') + m.errText;
  if (!finished && !audioOut) output += (output ? '\n' : '') + '(still running after 2 million instructions: a loop that never reaches BRK?)';
  if (m.notes.length) output += (output ? '\n' : '') + `♪ ${m.notes.length} note${m.notes.length > 1 ? 's' : ''}: ` + m.notes.slice(0, 8).map(n => hx(n.pitch)).join(' ');
  if (step.lint) output += (output ? '\n' : '') + a.unused.map(n => '-- Unused label: ' + n + '\n').join('') + `Assembled in ${a.rom.length} bytes, ${a.labels.size} labels.`;
  const made = Object.keys(m.files);
  if (made.length && (step.disk || onDisk)) output += (output ? '\n' : '') + 'on the disk: ' + made.map(n => `${n} (${m.files[n].length} bytes)`).join(', ');
  return {
    ok: true, output, text: m.text, errText: m.errText, bytes, finished, audioOut, rom: a.rom, lineOf: a.lineOf, labels: a.labels, source: code,
    wst: m.u.wst.items(), rst: m.u.rst.items(), ram: m.ram, screen: m.screen, notes: m.notes.slice(), machine: m, real: null,
    size: a.rom.length, unused: a.unused, steps: m.u.steps, files: m.files, date,
    at: name => a.labels.get(name),
    replay: (events, opts) => replay(a.rom, events, opts),
    /** the same ROM on a fresh machine with this disk (files are bytes: pass a first run's .files to run it "again") */
    boot: (files = {}, events = []) => replay(a.rom, events, { files: { ...files }, clock: () => date }),
  };
}

export function uxnBench(el, ww, ctx) {
  const { h, audio, api, toast } = ww;
  const canvas = h('canvas', { class: 'uxn-screen', width: 256, height: 192, tabindex: 0, title: 'click here, then arrows / ctrl / alt / keys reach the program' });
  const size = h('span', { class: 'uxn-size' }, '256 × 192');
  const wst = h('div', { class: 'uxn-stack' }), rst = h('div', { class: 'uxn-stack' });
  const memEl = h('div', { class: 'uxn-mem' });
  const pcEl = h('div', { class: 'uxn-pc' });
  const out = h('pre', { class: 'uxn-console' });
  const scopeEl = h('canvas', { class: 'uxn-scope', width: 640, height: 90 });
  const scopeBox = h('div', { class: 'uxn-scopebox', style: { display: 'none' } }, h('div', { class: 'panel-title' }, 'the last note: its wave inside its envelope'), scopeEl);
  const btn = (text, title, onclick) => h('button', { class: 'btn ghost small', title, onclick }, text);
  const keys = h('div', { class: 'uxn-keys' },
    ...[['←', 'left'], ['↑', 'up'], ['↓', 'down'], ['→', 'right'], ['A', 'a'], ['B', 'b']].map(([t, b]) => btn(t, 'controller ' + b, () => send(b))),
    btn('⏎', 'the Enter key (0d)', () => send({ key: 0x0d })), btn('esc', 'the Escape key (1b)', () => send({ key: 0x1b })));
  el.replaceChildren(
    h('div', { class: 'uxn-bench' },
      h('div', { class: 'uxn-row' }, h('div', { class: 'panel-title' }, 'screen'), size),
      canvas, keys,
      h('div', { class: 'uxn-row uxn-ctl' },
        btn('step', 'run one instruction of the reset vector', () => stepOnce()),
        btn('reset', 'start again from |0100, one step at a time', () => resetStepper()),
        btn('real uxnemu ↗', 'open this program in the real uxnemu window', async () => {
          const r = await api('uxn.run', { code: flatten(ctx.code, cur.files), emu: true });
          toast(r.ok ? 'opened in uxnemu' : 'uxnemu: ' + (r.errors || r.error || 'no'));
        }),
        btn('real uxncli', 'assemble with the real uxnasm and run with uxncli', () => realCli(flatten(ctx.code, cur.files)))),
      h('div', { class: 'uxn-stacks' },
        h('div', {}, h('div', { class: 'panel-title' }, 'working stack'), wst),
        h('div', {}, h('div', { class: 'panel-title' }, 'return stack'), rst)),
      scopeBox,
      h('div', { class: 'panel-title' }, 'memory around the program counter'), pcEl, memEl,
      h('div', { class: 'panel-title' }, 'console'), out));

  const g = canvas.getContext('2d');
  let m = null, rom = null, lines = null, raf = 0, img = null, stepper = null, voices = {}, cur = {}, onDisk = null;

  /** the last note as a picture: every sample's highest and lowest point, so the envelope shows as a shape */
  function drawNote(n) {
    const g2 = scopeEl.getContext('2d'), W = scopeEl.width, H = scopeEl.height;
    g2.fillStyle = '#17112b'; g2.fillRect(0, 0, W, H);
    if (!n) return;
    const x = renderNote(n, 12000), per = Math.max(1, x.length / W);
    g2.fillStyle = '#b9a6f2';
    for (let px = 0; px < W && px * per < x.length; px++) {
      let lo = 1, hi = -1;
      for (let i = Math.floor(px * per); i < Math.min(x.length, Math.floor((px + 1) * per) + 1); i++) { if (x[i] < lo) lo = x[i]; if (x[i] > hi) hi = x[i]; }
      g2.fillRect(px, H / 2 - hi * H / 2, 1, Math.max(1, (hi - lo) * H / 2));
    }
    g2.fillStyle = '#efefef'; g2.font = '11px monospace';
    g2.fillText((x.length / 12000).toFixed(2) + ' s', W - 46, 12);
  }

  function draw(mm = m) {
    if (!mm) return;
    const sc = mm.screen;
    if (canvas.width !== sc.width || canvas.height !== sc.height) { canvas.width = sc.width; canvas.height = sc.height; img = null; size.textContent = sc.width + ' × ' + sc.height; }
    if (!img) img = g.createImageData(sc.width, sc.height);
    sc.rgba(img.data); g.putImageData(img, 0, 0); sc.dirty = false;
  }
  function stacks(mm = m) {
    const box = (st, el) => {
      const items = st.items();
      el.replaceChildren(...(items.length ? items.slice(-16).map((v, i, a) => h('span', { class: 'uxn-cell' + (i === a.length - 1 ? ' top' : '') }, hx(v)))
        : [h('span', { class: 'uxn-empty' }, 'empty')]));
      if (items.length > 16) el.prepend(h('span', { class: 'uxn-empty' }, `${items.length - 16} more…`));
    };
    box(mm.u.wst, wst); box(mm.u.rst, rst);
  }
  function memory(mm = m, pc = mm.u.pc) {
    const start = Math.max(0x100, (pc & 0xfff0) - 16);
    const rows = [];
    for (let a = start; a < start + 48; a += 16) {
      const cells = [h('span', { class: 'uxn-addr' }, hx(a, 4))];
      for (let i = 0; i < 16; i++) cells.push(h('span', { class: 'uxn-b' + (a + i === pc ? ' here' : '') + (mm.ram[a + i] ? '' : ' zero') }, hx(mm.ram[a + i])));
      rows.push(h('div', { class: 'uxn-memrow' }, cells));
    }
    memEl.replaceChildren(...rows);
    const d = disasm(mm.ram, pc), ln = lines && lines[pc];
    pcEl.textContent = `pc ${hx(pc, 4)}  ${d.text}` + (ln ? `   (line ${ln})` : '');
  }
  function consoleText(mm = m) {
    const t = mm.text + (mm.err.length ? mm.errText : '');
    out.textContent = t.length > 4000 ? '…' + t.slice(-4000) : t;
    out.scrollTop = 1e9;
  }
  function refresh(mm = m) { if (!mm) return; draw(mm); stacks(mm); memory(mm); consoleText(mm); }

  function playNote(n) {
    if (audio.muted) return;
    voices[n.channel] && voices[n.channel].stop();
    voices[n.channel] = audio.play(renderNote(n, 48000), 48000);
  }

  function live() {
    cancelAnimationFrame(raf);
    let last = performance.now(), acc = 0;
    const tick = now => {
      if (!m || m.halted || !m.peek2(0x20)) { raf = 0; return; }
      acc += Math.min(100, now - last); last = now;
      let n = 0;
      while (acc >= 1000 / 60 && n++ < 4) { m.frame(); acc -= 1000 / 60; }
      if (m.screen.dirty) draw();
      if (n) { stacks(); consoleText(); }
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
  }

  function send(e) {
    canvas.focus();
    if (!m) return;
    if (typeof e === 'string') m.press(e); else if (e.key !== undefined) m.press(e.key);
    refresh();
  }
  canvas.addEventListener('keydown', e => {
    if (!m || e.metaKey) return;
    const b = KEYS[e.key];
    if (b) { if (!e.repeat) m.buttonDown(b, true); }
    else if (SPECIAL[e.key] !== undefined) m.press(SPECIAL[e.key]);
    else if (e.key.length === 1) m.press(e.key.charCodeAt(0));
    else return;
    e.preventDefault(); refresh();
  });
  canvas.addEventListener('keyup', e => { const b = KEYS[e.key]; if (b && m) { m.buttonDown(b, false); refresh(); e.preventDefault(); } });
  const mouse = (e, state) => {
    if (!m) return;
    const r = canvas.getBoundingClientRect();
    const x = Math.floor((e.clientX - r.left) / r.width * canvas.width), y = Math.floor((e.clientY - r.top) / r.height * canvas.height);
    m.mouse(Math.max(0, x), Math.max(0, y), state ?? held(e)); if (m.screen.dirty) draw();
  };
  // Varvara's Mouse/state: 01 the left button, 02 the middle, 04 the right (ctrl-click counts as right, as on a Mac)
  const held = e => (e.buttons & 1 ? (e.ctrlKey ? 4 : 1) : 0) | (e.buttons & 4 ? 2 : 0) | (e.buttons & 2 ? 4 : 0);
  canvas.addEventListener('pointerdown', e => { canvas.focus(); mouse(e, held(e) || 1); });
  canvas.addEventListener('pointermove', e => mouse(e));
  canvas.addEventListener('pointerup', e => mouse(e, held(e)));
  canvas.addEventListener('contextmenu', e => e.preventDefault());

  // stepping: one instruction at a time from |0100
  function resetStepper() {
    const a = assemble(ctx.code, { files: cur.files || null });
    if (!a.ok) { out.textContent = '✗ line ' + a.line + ': ' + a.error; return; }
    lines = a.lineOf; rom = a.rom;
    stop();
    stepper = new Varvara(); stepper.boot(new Uint8Array(0), 0);
    stepper.u.ram.set(rom, 0x100); stepper.u.pc = 0x100; stepper.done = false;
    m = stepper; refresh(); out.textContent = 'ready at 0100: press step';
  }
  function stepOnce() {
    if (!stepper) resetStepper();
    if (!stepper) return;
    if (stepper.done) { out.textContent = 'BRK: the reset vector is done. reset to go again.'; return; }
    const pc = stepper.u.pc, d = disasm(stepper.ram, pc);
    const going = stepper.u.step();
    if (!going) stepper.done = true;
    refresh(stepper);
    out.textContent = (stepper.text ? stepper.text + '\n' : '') + `did ${d.text}` + (going ? '' : ' (the end)');
  }

  async function realCli(code, seconds = 1) {
    out.textContent = 'asking the real uxnasm and uxncli…';
    const r = await api('uxn.run', { code, seconds });
    if (r.stage === 'assemble' || (!r.ok && r.errors)) { out.textContent = '✗ uxnasm says:\n' + (r.errors || r.error); return r; }
    const bytes = r.stdout ? Uint8Array.from(atob(r.stdout), c => c.charCodeAt(0)) : new Uint8Array(0);
    const printable = bytes.length < 2000 && [...bytes].every(b => b === 10 || b === 9 || (b >= 32 && b < 127));
    if (printable) out.textContent = 'uxncli printed:\n' + (r.text || '') + (r.stderr ? '\n' + r.stderr : '');
    else { out.textContent = `uxncli wrote ${bytes.length} bytes: playing them as sound (8000 a second)`; audio.play(bytesToSamples(bytes.subarray(0, 8000 * 8)), 48000); }
    return Object.assign(r, { bytes });
  }

  // until something runs, the screen shows the little boat
  { const a = assemble(BOAT), p = new Varvara(); p.boot(a.rom); draw(p); }

  function stop() { cancelAnimationFrame(raf); raf = 0; Object.values(voices).forEach(v => v.stop()); voices = {}; }

  return {
    async run(code, step = {}) {
      stop(); stepper = null;
      if (step !== cur) { cur = step; onDisk = null; }
      if (step.disk && !onDisk) onDisk = disk(step.disk);               // the disk lasts from run to run while this step is open
      const r = runTal(code, step, playNote, step.disk ? onDisk : null);
      if (!r.ok) return r;
      rom = r.rom; lines = r.lineOf; m = r.machine;
      m.clock = null;                                                  // from here on the clock is the real one
      scopeBox.style.display = step.scope ? '' : 'none';
      if (step.scope) drawNote(r.notes[r.notes.length - 1]);
      refresh();
      if (r.audioOut && !audio.muted) audio.play(bytesToSamples(r.bytes.subarray(0, 8000 * 8)), 48000);
      if (!r.audioOut && m.peek2(0x20) && !m.halted) live();
      if (step.real) r.real = await realCli(flatten(code, step.files), 0.4);
      return r;
    },
    /** when a step opens: show its program's starting state (no sound, no animation) */
    step(s) {
      cur = s; onDisk = null;
      scopeBox.style.display = s.scope ? '' : 'none';
      if (s.scope) drawNote(null);
      if (s.code === undefined) return;
      setTimeout(() => {
        const code = ctx.code || s.code, a = assemble(code, { files: s.files || null });
        if (!a.ok || raf) return;
        rom = a.rom; lines = a.lineOf;
        const p = new Varvara({ files: disk(s.disk) }); p.boot(a.rom, 4e5);
        for (let i = 0; i < 2 && p.peek2(0x20); i++) p.frame();
        m = p; refresh(); out.textContent = p.out.length > 200 ? '' : p.text;
        m = null;
      }, 0);
    },
    stop,
    destroy() { stop(); m = null; },
  };
}
