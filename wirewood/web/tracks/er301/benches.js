// er301's benches.
//   toy    an ER-301 chain drawn in the page: a unit, its faders, a sub-chain on a fader, a CPU meter
//   frame  JavaScript: your process() runs 128 samples at a time, as the ER-301 calls an object
//   obj    C++: your od::Object compiled by clang against Wirewood's stand-in od:: headers, fed a
//          test sound frame by frame (the rig), heard and drawn; and its display, if the step draws one
//   unit   Lua: your unit file run in a stand-in of the ER-301's Lua side; the unit drawn as on the module
//   pkg    a whole package as one sheet: checked here in a second, then built for the emulator and run
//          there (ww.api er301.build / er301.emu), and built for the module (er301.build target hw)
//   cpu    C++ compiled for the module's Cortex-A8 (er301.asm): process() in ARM assembly, and a rough cost
import { parseWav, measure, compileProblem, tidyClang } from '../iron/clang.js';
import { overview } from '../iron/cbench.js';
import {
  FRAME, SR, SIGNALS, runFrames, compileFrameCode, parseSheet, packageFiles, parseClasses, lintCpp, makeRig, parseRigOutput,
  parseFrames, luaClasses, luaString, parseUnitReport, checkImports, stackOf, neonAlign, functionsOf, loopOf, costOf, cpuPercent, blankComments,
} from './sim.js';
import { spectrum } from './deep.js';

const AMBER = '#e8b04a';

/** a spectrum, drawn: 0 Hz to 24 kHz left to right, -90 dB to 0 dB bottom to top; `marks` are frequencies to tick */
export function paintSpectrum(canvas, samples, sr, from = 0, marks = []) {
  const g = canvas.getContext('2d'), W = canvas.width, H = canvas.height;
  g.fillStyle = '#0b0b0b'; g.fillRect(0, 0, W, H);
  if (!samples || samples.length < 8192) return;
  const { db, hzPerBin } = spectrum(samples, sr, from, 8192);
  const y = d => H - 4 - (Math.max(-90, Math.min(0, d)) + 90) / 90 * (H - 8);
  g.strokeStyle = 'rgba(200,194,180,.14)'; g.lineWidth = 1;
  for (const d of [-20, -40, -60, -80]) { g.beginPath(); g.moveTo(0, y(d)); g.lineTo(W, y(d)); g.stroke(); }
  g.fillStyle = 'rgba(232,176,74,.5)';
  for (const m of marks) g.fillRect(Math.round(m / (sr / 2) * W), H - 4, 1, 4);
  g.strokeStyle = AMBER; g.beginPath();
  const per = db.length / W;
  for (let x = 0; x < W; x++) {
    let top = -120;
    for (let i = Math.floor(x * per); i < Math.max(Math.floor(x * per) + 1, Math.floor((x + 1) * per)); i++) top = Math.max(top, db[i]);
    if (x === 0) g.moveTo(x, y(top)); else g.lineTo(x, y(top));
  }
  g.stroke();
  g.fillStyle = '#8a857a'; g.font = '18px ui-monospace, Menlo, monospace';
  g.fillText('0 dB', 6, 20); g.fillText('-90', 6, H - 8); g.fillText(`${Math.round(sr / 2000)} kHz`, W - 78, H - 8);
}

// ------------------------------------------------------------------ shared: the sound view

function soundView(h, scope, title) {
  const zoom = h('canvas', { class: 'scope', width: 800, height: 180 });
  const whole = h('canvas', { class: 'scope', width: 800, height: 80, style: { height: '54px', marginTop: '6px' } });
  const info = h('div', { class: 'readout', style: { marginTop: '8px' } }, 'run it: what comes out shows here, and plays');
  const el = h('div', {}, h('div', { class: 'panel-title' }, title), zoom, whole, info);
  scope(zoom, new Float32Array(0), { color: AMBER });
  return {
    el, info,
    show(samples, sr, extra = '') {
      scope(zoom, samples.subarray(0, Math.min(samples.length, 1600)), { color: AMBER });
      overview(whole, samples, AMBER);
      const m = measure(samples, sr);
      info.textContent = `${m.seconds.toFixed(2)} s · loudest ${m.peak.toFixed(2)} (${(m.peak * 10).toFixed(1)} V)` + (m.hz > 20 ? ` · pitch ≈ ${Math.round(m.hz)} Hz` : '') + extra;
      return m;
    },
  };
}

/** draws a 128x64 ER-301 screen (grey levels 0..15, rows top first) */
export function paintScreen(canvas, rows) {
  const g = canvas.getContext('2d'), s = canvas.width / 128;
  g.fillStyle = '#000'; g.fillRect(0, 0, canvas.width, canvas.height);
  if (!rows) return;
  for (let y = 0; y < 64; y++) for (let x = 0; x < 128; x++) {
    const v = rows[y] && rows[y][x];
    if (!v) continue;
    const l = Math.round(255 * Math.pow(v / 15, 0.85));
    g.fillStyle = `rgb(${l},${Math.round(l * 0.97)},${Math.round(l * 0.9)})`;
    g.fillRect(x * s, y * s, s - 0.4, s - 0.4);
  }
}

// ------------------------------------------------------------------ toy: an ER-301 chain in the page

export function toyBench(el, ww, ctx) {
  const { h, scope, audio } = ww;
  const st = { gain: 1, sub: false, lfo: 0, rate: 2, mute: false };
  const out = h('canvas', { class: 'scope', width: 800, height: 150 });
  const cpu = h('div', { class: 'er-cpu' });
  const units = h('div', { class: 'er-chain' });
  el.replaceChildren(h('div', { class: 'panel-title' }, 'a chain on the ER-301 (a sketch: the real one has 6 faders a screen)'), units,
    h('div', { class: 'panel-title', style: { marginTop: '12px' } }, 'what comes out of OUT1'), out, cpu);
  const value = () => st.gain;
  function render() {
    const s = new Float32Array(9600);
    for (let i = 0; i < s.length; i++) {
      const cv = st.sub ? 0.5 * Math.sin(2 * Math.PI * st.rate * i / SR) : 0;
      const g = Math.max(0, Math.min(1, st.gain + cv * (st.sub ? 1 : 0)));
      s[i] = 0.5 * Math.sin(2 * Math.PI * 110 * i / SR) * g;
    }
    scope(out, s, { color: AMBER });
    const load = 0.9 + 0.2 + (st.sub ? 0.4 : 0);
    cpu.replaceChildren(h('span', {}, 'CPU '), h('b', {}, load.toFixed(1) + '%'), h('i', { style: { width: Math.min(100, load * 8) + '%' } }),
      h('small', {}, st.sub ? 'Sine Osc 0.9% · Gain 0.2% · the LFO in its sub-chain 0.4%' : 'Sine Osc 0.9% · Gain 0.2%'));
  }
  function draw() {
    const fader = (label, v, set, extra) => h('div', { class: 'er-fader' },
      h('input', { type: 'range', min: 0, max: 1, step: 0.01, value: v, oninput: e => { set(+e.target.value); render(); ctx.report({ ...st }); draw2(); } }),
      h('div', { class: 'er-val' }, v.toFixed(2)), h('div', { class: 'er-btn' }, label), extra || null);
    let gainEl;
    const draw2 = () => { const v = gainEl && gainEl.querySelector('.er-val'); if (v) v.textContent = value().toFixed(2); };
    gainEl = fader('gain', st.gain, v => { st.gain = v; },
      h('button', { class: 'btn ghost small', onclick: () => { st.sub = !st.sub; render(); draw(); ctx.report({ ...st }); } }, st.sub ? '✕ sub-chain' : '+ sub-chain (M)'));
    units.replaceChildren(...[
      h('div', { class: 'er-unit' }, h('div', { class: 'er-head' }, 'Sine Osc', h('small', {}, 'stock')),
        h('div', { class: 'er-faders' }, h('div', { class: 'er-fader fixed' }, h('div', { class: 'er-val' }, '110 Hz'), h('div', { class: 'er-btn' }, 'f0')))),
      h('div', { class: 'er-arrow' }, '→'),
      h('div', { class: 'er-unit mine' }, h('div', { class: 'er-head' }, 'Gain', h('small', {}, 'yours')), h('div', { class: 'er-faders' }, gainEl)),
      h('div', { class: 'er-arrow' }, '→ OUT1'),
      st.sub ? h('div', { class: 'er-sub' }, h('div', { class: 'er-head' }, 'gain: its sub-chain'),
        h('div', { class: 'er-faders' }, fader('rate', st.rate / 8, v => { st.rate = Math.max(0.1, v * 8); }),
          h('div', { class: 'er-note' }, 'a Sine LFO lives here. Its output is added to the fader: the fader is the offset (bias), the sub-chain the CV, with a gain for how much.'))) : null].filter(Boolean));
  }
  draw(); render();
  return {
    run: async code => { if (code && /^\s*\{/.test(code)) { try { Object.assign(st, JSON.parse(code)); } catch (e) {} draw(); } render(); return { ok: true, output: `gain ${st.gain.toFixed(2)}${st.sub ? ', with an LFO in its sub-chain' : ''}`, ...st }; },
    load(v) { try { Object.assign(st, JSON.parse(v)); } catch (e) {} draw(); render(); ctx.report({ ...st }); },
    stop() {}, destroy() {},
  };
}

// ------------------------------------------------------------------ frame: JavaScript, a frame at a time

export function frameBench(el, ww, ctx) {
  const { h, audio, scope } = ww;
  const view = soundView(h, scope, 'out of your process(): 128 samples a call');
  const knobs = h('div', { class: 'knob-row' });
  let last = null, handle = null, step = {};
  const again = h('button', { class: 'btn ghost small', disabled: true, onclick: () => { if (last) { handle && handle.stop(); handle = audio.play(last, SR); } } }, '▶ play again');
  const inputSel = h('select', { class: 'er-select', onchange: () => run(ctx.code, step, true) }, Object.entries(SIGNALS).map(([k, s]) => h('option', { value: k }, s.name)));
  el.replaceChildren(view.el, h('div', { class: 'knob-row' }, again, h('label', {}, 'into the input', inputSel)), h('div', { class: 'panel-title', style: { marginTop: '10px' } }, 'your params (faders)'), knobs);
  let params = {};
  async function run(code, s, fromUi = false) {
    s = s || step;
    let made;
    try { made = compileFrameCode(code); } catch (e) { return { ok: false, error: 'JavaScript: ' + e.message, line: lineOf(e) }; }
    if (!made.process) return { ok: false, error: 'There\'s no function process(input, output, p, state) yet.' };
    if (!fromUi) {
      params = { ...made.params };
      knobs.replaceChildren(...Object.keys(params).map(k => h('label', {}, `${k} `, h('input', { type: 'range', min: 0, max: Math.max(1, Math.abs(params[k]) * 2), step: 0.001, value: params[k],
        oninput: e => { params[k] = +e.target.value; run(ctx.code, step, true); } }))));
      if (s.input) inputSel.value = s.input;
    }
    let r;
    try { r = runFrames(made.process, { seconds: s.seconds || 2, input: inputSel.value, params: { ...params }, state: {} }); }
    catch (e) { return { ok: false, error: 'process() stopped: ' + e.message, line: lineOf(e) }; }
    last = r.samples; again.disabled = false;
    const m = view.show(r.samples, SR, r.broken ? ` · ${r.broken} samples were not numbers` : '');
    if (!audio.muted) { handle && handle.stop(); handle = audio.play(r.samples, SR); }
    return { ok: true, samples: r.samples, sr: SR, sound: m, frames: r.frames, broken: r.broken, params: made.params, output: `${r.frames} frames of 128 samples · loudest ${m.peak.toFixed(2)}` };
  }
  return {
    step(s) { step = s || {}; if (s && s.input) inputSel.value = s.input; },
    run: (code, s) => run(code, s),
    stop() { handle && handle.stop(); }, destroy() { handle && handle.stop(); },
  };
}
function lineOf(e) {
  const m = String(e && e.stack || '').match(/<anonymous>:(\d+):\d+/);
  return m ? Math.max(1, +m[1] - 3) : undefined;
}

// ------------------------------------------------------------------ obj: an od::Object in C++, on the Mac

/** runs an object through the rig (no DOM: the self-test and tests use this too) */
export async function runObject(ww, code, rig = {}, seconds = 2) {
  const classes = parseClasses(code);
  const lint = lintCpp(code);
  const made = makeRig(code, rig, classes);
  if (made.error) return { ok: false, error: made.error, lint, classes };
  const r = await ww.api('c.run', { code: made.source, lang: 'cpp', mode: 'audio', seconds, includes: ['tracks/er301/sim'] });
  if (!r || r.ok === undefined) return { ok: false, error: 'the Mac didn\'t answer', lint, classes };
  if (r.stage === 'compile') {
    const p = compileProblem(r.errors, (f, l) => (f === 'main.cpp' ? l : undefined));
    const text = tidyClang(r.errors).split('\n').filter(l => !/^rig:\d+|er301r(ig|un)\.h/.test(l) || /error/.test(l)).slice(0, 14).join('\n');
    return { ok: false, stage: 'compile', ...p, errors: r.errors, output: text, lint, classes };
  }
  const res = { ok: !!r.ok, stage: 'run', stdout: r.stdout || '', stderr: r.stderr || '', lint, classes, cls: made.cls };
  res.rig = parseRigOutput(r.stdout);
  res.screens = parseFrames(r.stdout);
  if (r.timedOut) res.error = 'It ran for 10 seconds without finishing: is there a loop that never ends?';
  else if (!r.ok && !r.wav) res.error = r.status > 128 || r.status < 0 ? 'It crashed. Often that\'s reading or writing past the end of an array (a buffer, a delay line).' : 'it stopped with status ' + r.status;
  if (r.wav) { const w = parseWav(r.wav); if (w) { res.samples = w.samples; res.sr = w.sampleRate; res.sound = measure(w.samples, w.sampleRate); } }
  if (res.rig.complaints.length && !res.error) res.error = res.rig.complaints[0];
  return res;
}

function lintText(lint) {
  return lint.length ? '\n' + lint.map(([l, m, k]) => `${k === 'error' ? '✗' : '·'} line ${l}: ${m}`).join('\n') : '';
}

export function objBench(el, ww, ctx) {
  const { h, audio, scope } = ww;
  const view = soundView(h, scope, 'out of your object (the test rig plays a sound into it, a frame at a time)');
  const ports = h('div', { class: 'er-ports' });
  const screens = h('div', { class: 'er-screens' });
  const spec = h('div', { class: 'er-spec' });
  const levels = h('div', { class: 'er-small' });
  let last = null, handle = null, step = {};
  const again = h('button', { class: 'btn ghost small', disabled: true, onclick: () => { if (last) { handle && handle.stop(); handle = audio.play(last.samples, last.sr); } } }, '▶ play again');
  el.replaceChildren(view.el, h('div', { class: 'knob-row' }, again), spec, h('div', { class: 'panel-title', style: { marginTop: '10px' } }, 'your object, as the rig sees it'), ports, levels, screens);
  function showPorts(r) {
    const c = r.rig;
    if (!c || (!c.inputs.length && !c.outputs.length)) { ports.replaceChildren(h('span', { class: 'note-empty' }, r.stage === 'compile' ? 'it didn\'t compile yet' : 'no object yet')); return; }
    const chip = (k, t) => h('span', { class: 'er-port ' + k }, t);
    ports.replaceChildren(h('b', {}, r.cls ? r.cls.name : ''), ' ',
      ...c.inputs.map(n => chip('in', '▸ ' + n)), ...c.outputs.map(n => chip('out', n + ' ▸')),
      ...Object.entries(c.params).map(([k, v]) => chip('param', `${k} ${(+v).toFixed(3).replace(/\.?0+$/, '')}`)),
      ...Object.entries(c.options).map(([k, v]) => chip('opt', `${k}: ${v}`)));
  }
  return {
    step(s) { step = s || {}; screens.replaceChildren(); spec.replaceChildren(); levels.textContent = ''; },
    async run(code, s) {
      s = s || step;
      const r = await runObject(ww, code, s.rig || {}, s.seconds || 2);
      showPorts(r);
      if (s.spectrum && r.samples) {
        const c = h('canvas', { class: 'scope er-spectrum', width: 800, height: 220 });
        spec.replaceChildren(h('div', { class: 'panel-title', style: { marginTop: '10px' } }, s.spectrum.title || 'its spectrum: 0 to 24 kHz, a tick under each harmonic'), c);
        const f0 = s.spectrum.f0 || 0, marks = [];
        for (let k = 1; f0 && k * f0 < r.sr / 2; k++) marks.push(k * f0);
        paintSpectrum(c, r.samples, r.sr, (s.spectrum.at || 0.5) * r.sr, marks);
      }
      const outs = r.rig ? Object.entries(r.rig.outlets || {}) : [];
      levels.textContent = outs.length > 1 ? outs.map(([n, o]) => `${n}: loudest ${o.peak.toFixed(3)}`).join(' · ') + (r.rig.alike !== null ? ` · how alike the two are: ${r.rig.alike.toFixed(2)} (1 = the same sound twice)` : '') : '';
      if (r.samples) {
        last = r; again.disabled = false;
        view.show(r.samples, r.sr, r.rig.subnormal ? ` · ${r.rig.subnormal} subnormal samples` : '');
        if (!audio.muted) { handle && handle.stop(); handle = audio.play(r.samples, r.sr); }
      } else view.info.textContent = r.stage === 'compile' ? 'clang couldn\'t compile it yet: the console says why' : (r.error || 'no sound came back');
      if (r.screens && r.screens.length) {
        screens.replaceChildren(h('div', { class: 'panel-title', style: { marginTop: '10px' } }, 'its display (128 × 64, as the rig drew it)'),
          ...r.screens.map((f, i) => { const c = h('canvas', { class: 'er-screen', width: 512, height: 256 }); paintScreen(c, f.rows); return h('div', { class: 'er-shot' }, c, h('small', {}, `at ${((s.rig && s.rig.draw && s.rig.draw[i]) || 0).toFixed(2)} s`)); }));
      }
      const head = r.stage === 'compile' ? r.output : (r.rig ? `${r.rig.frames} frames through process()` + (r.rig.frames ? ` · loudest ${r.rig.peak.toFixed(3)}` : '') : '');
      r.output = (head || '') + lintText(r.lint);
      return r;
    },
    stop() { handle && handle.stop(); }, destroy() { handle && handle.stop(); },
  };
}

// ------------------------------------------------------------------ unit: a Lua unit file

let harnessText = null;
async function harness() {
  if (harnessText) return harnessText;
  try { harnessText = await (await fetch('tracks/er301/harness.lua')).text(); } catch (e) { harnessText = ''; }
  return harnessText;
}

/** runs Lua unit files in the stand-in; files: { 'Gain.lua': text, 'toc.lua'?: text }, header: C++ text */
export async function runUnits(ww, { pkg = 'mine', files = {}, header = '', only = null, test = null }) {
  const H = await harness();
  if (!H) return { ok: false, error: 'couldn\'t read the Lua harness' };
  const classes = parseClasses(header);
  const code = `CLASSES = (function()\n${luaClasses(classes)}end)()\nPKG = ${JSON.stringify(pkg)}\n` +
    (only ? `ONLY = { ${only.map(m => `{ moduleName = ${JSON.stringify(m)} }`).join(', ')} }\n` : '') +
    `FILES = {\n${Object.entries(files).map(([k, v]) => `[${JSON.stringify(k)}] = ${luaString(v)},`).join('\n')}\n}\n` + (test ? `TEST = ${luaString(test)}\n` : '') + H;
  const r = await ww.api('lua.run', { code, seconds: 5 });
  if (!r || r.ok === undefined) return { ok: false, error: 'the Mac didn\'t answer' };
  if (!r.ok && !r.stdout) return { ok: false, error: (r.errors || r.stderr || 'LuaJIT stopped').split('\n')[0], unavailable: /isn't installed/.test(r.errors || '') };
  const rep = parseUnitReport(r.stdout);
  return { ok: rep.errors.length === 0 && rep.units.length > 0, report: rep, units: rep.units, results: rep.results, classes, stdout: r.stdout };
}
/** "Gain.lua:12: message" -> [file, line, message] */
export function luaError(e) {
  const m = String(e || '').match(/^([\w.]+\.lua):(\d+):\s*(.*)$/);
  return m ? [m[1], +m[2], m[3]] : [null, undefined, String(e || '')];
}

/** an ER-301 unit, drawn: its header and the faders of its expanded view */
export function unitPicture(h, u) {
  if (!u) return h('div', { class: 'note-empty' }, 'no unit yet');
  const ctl = id => {
    const c = u.controls[id] || {};
    const v = c.initialBias !== undefined ? c.initialBias : (c.type === 'Gate' ? '' : '');
    const kind = c.type === 'GainBias' ? 'fader' : c.type === 'Gate' ? 'gate' : c.type === 'OptionControl' ? 'option' : 'view';
    return h('div', { class: 'er-col ' + kind, title: c.description || id },
      kind === 'fader' ? h('div', { class: 'er-track' }, h('i', { style: { bottom: `calc(${faderPos(c)}% - 3px)` } })) :
        kind === 'gate' ? h('div', { class: 'er-gate' }, h('i')) :
          kind === 'option' ? h('div', { class: 'er-options' }, ...(c.choices || []).slice(0, 4).map((x, i) => h('span', { class: i === 0 ? 'on' : '' }, x))) :
            h('div', { class: 'er-picture' }, '◌'),
      h('div', { class: 'er-val' }, kind === 'fader' ? fmt(v) : ''),
      h('div', { class: 'er-btn' }, c.button || id));
  };
  const ids = u.views.expanded || [];
  return h('div', { class: 'er-unit drawn' }, h('div', { class: 'er-head' }, u.title, h('small', {}, `${u.mnemonic} · ${u.channels === 1 ? 'mono' : 'stereo'}`)),
    h('div', { class: 'er-faders' }, ids.length ? ids.map(ctl) : h('span', { class: 'note-empty' }, 'no controls in its expanded view')));
}
const fmt = v => (typeof v === 'number' ? (Math.abs(v) >= 100 ? v.toFixed(0) : v.toFixed(2)) : '');
function faderPos(c) {
  const [lo, hi] = Array.isArray(c.biasMap) ? c.biasMap : [0, 1];
  const v = typeof c.initialBias === 'number' ? c.initialBias : lo;
  return Math.round(100 * Math.max(0, Math.min(1, (v - lo) / ((hi - lo) || 1))));
}

function graphList(h, u) {
  if (!u) return null;
  const objs = Object.entries(u.objects).map(([n, c]) => h('div', {}, h('b', {}, n), ' ', h('small', {}, c)));
  const wires = u.connections.map(c => h('div', {}, `${c[0]}.${c[1]} → ${c[2]}.${c[3]}`));
  const ties = u.ties.map(t => h('div', {}, `${t[0]}.${t[1]} follows ${t[2]}.${t[3]}`));
  const br = Object.entries(u.branches).map(([n, to]) => h('div', {}, `sub-chain "${n}" → ${to}`));
  const menu = (u.menuOrder || []).map(id => { const m = u.menu[id] || {}; return h('div', {}, m.type === 'MenuHeader' ? `— ${m.description || id} —` : `menu: ${m.description || id}` + (m.choices ? ` (${m.choices.join(' / ')})` : '')); });
  return h('div', { class: 'er-graph' }, h('div', {}, h('div', { class: 'panel-title' }, 'objects'), ...objs), h('div', {}, h('div', { class: 'panel-title' }, 'wires, ties, sub-chains'), ...wires, ...ties, ...br, ...menu));
}

export function unitBench(el, ww, ctx) {
  const { h } = ww;
  const pic = h('div', { class: 'er-pic' });
  const graph = h('div');
  const tested = h('div', { class: 'er-tested' });
  let step = {};
  el.replaceChildren(h('div', { class: 'panel-title' }, 'your unit, as the ER-301 would draw it (expanded view)'), pic, graph, tested);
  return {
    step(s) { step = s || {}; },
    async run(code, s) {
      s = s || step;
      const file = s.file || 'Gain.lua';
      const r = await runUnits(ww, { pkg: s.pkg || 'mine', files: { ...(s.files || {}), [file]: code }, header: s.header || '', only: [file.replace(/\.lua$/, '')], test: s.luaTest || null });
      if (r.unavailable) return { ok: false, unavailable: true, error: r.error };
      if (!r.report) return { ok: false, error: r.error };
      const mono = r.units.find(u => u.channels === 1), stereo = r.units.find(u => u.channels === 2);
      pic.replaceChildren(unitPicture(h, mono || stereo));
      graph.replaceChildren(graphList(h, mono) || '');
      const results = r.results || {};
      tested.replaceChildren(...(s.luaTest && Object.keys(results).length ? [h('div', { class: 'panel-title', style: { marginTop: '10px' } }, s.luaTestTitle || 'the test: what it found'),
        ...Object.entries(results).map(([k, v]) => h('div', {}, h('b', {}, k), ' ', v))] : []));
      const err = r.report.errors[0];
      const [file2, line0, msg] = luaError(err);
      const line = file2 === file ? line0 : undefined;
      return { ok: !err && !!mono, error: err ? (file2 && file2 !== file ? file2 + ': ' : '') + msg : undefined, line, mono, stereo, report: r.report, results,
        output: err ? '' : `${mono.title}: ${Object.keys(mono.objects).length} objects, ${mono.connections.length} wires, ${Object.keys(mono.branches).length} sub-chains, ${Object.keys(mono.controls).length} controls (mono and stereo both load)` };
    },
    stop() {}, destroy() {},
  };
}

// ------------------------------------------------------------------ pkg: a whole package

/** the package's headers as one C++ file for clang (with #line so errors land on the sheet's lines) */
export function sheetCpp(sheet) {
  const local = new Set(sheet.files.map(f => f.name));
  const parts = [];
  for (const f of sheet.files.filter(x => x.name.endsWith('.h'))) {
    const text = f.text.split('\n').map(l => { const m = l.match(/^\s*#\s*include\s*"([^"]+)"/); return m && local.has(m[1]) ? '' : l.replace(/^\s*#\s*pragma\s+once.*$/, ''); }).join('\n');
    parts.push(`#line ${f.line} "main.cpp"\n${text}`);
  }
  return parts.join('\n');
}

/** everything that can be checked on the Mac in a second or two: the C++ compiles and runs, the Lua loads */
export async function checkSheet(ww, text) {
  const sheet = parseSheet(text);
  const res = { sheet, ok: false, problems: [...sheet.problems], lint: [] };
  if (sheet.problems.length) { res.error = sheet.problems[0][1]; res.line = sheet.problems[0][0]; return res; }
  const toc = sheet.file('toc.lua');
  if (!toc) { res.error = 'A package needs a toc.lua (its table of contents): ==> toc.lua'; return res; }
  const headers = sheet.files.filter(f => f.name.endsWith('.h'));
  const cpp = sheetCpp(sheet);
  for (const f of headers) for (const [l, m, k] of lintCpp(f.text)) res.lint.push([f.line + l - 1, `${f.name}:${l}: ${m}`, k]);
  const classes = parseClasses(headers.map(f => f.text).join('\n'));
  res.classes = classes;
  if (headers.length) {
    const makes = classes.filter(c => c.base === 'Object' && !c.ctorArgs).map(c => `  { od::Object *o = new ${c.name}(); for (int i = 0; i < 4; i++) o->process(); printf("ok ${c.name}\\n"); }`);
    const spaces = [...new Set([...blankComments(cpp).matchAll(/\bnamespace\s+(\w+)\s*\{/g)].map(m => m[1]))].map(n => `using namespace ${n};\n`).join('');
    const r = await ww.api('c.run', { code: cpp + `\n#line 1 "rig"\n#include <stdio.h>\n${spaces}int main()\n{\n${makes.join('\n')}\n  return 0;\n}\n`, lang: 'cpp', mode: 'main', includes: ['tracks/er301/sim'] });
    if (r.stage === 'compile' || (r.ok === false && r.errors)) {
      const p = compileProblem(r.errors, (f, l) => (f === 'main.cpp' ? l : undefined));
      Object.assign(res, p, { stage: 'compile', output: tidyClang(r.errors).split('\n').slice(0, 12).join('\n') });
      return res;
    }
    if (!r.ok) { res.error = 'An object crashed in its first frames (on the Mac): look for reading past the end of an array.'; return res; }
  }
  const files = {};
  for (const f of sheet.files) if (f.name.endsWith('.lua')) files[f.name] = f.text;
  const u = await runUnits(ww, { pkg: sheet.name, files, header: headers.map(f => f.text).join('\n') });
  res.units = u.units || []; res.report = u.report;
  if (!u.report) { res.error = u.error; return res; }
  const err = u.report.errors[0];
  if (err) {
    const [file, line, msg] = luaError(err);
    res.error = (file ? file + ': ' : '') + msg;
    const f = file && sheet.file(file);
    if (f && line) res.line = f.line + line - 1;
    return res;
  }
  if (!res.units.length) { res.error = 'toc.lua lists no units that load'; return res; }
  const errs = res.lint.filter(l => l[2] === 'error');
  if (errs.length) { res.error = errs[0][1]; res.line = errs[0][0]; res.lines = errs.slice(0, 6).map(([l, m]) => [l, m]); return res; }
  res.ok = true;
  return res;
}

/** the checks on a build for the module */
export function hwChecks(b) {
  const imports = checkImports(b.imports), stack = stackOf(b.asm), neon = neonAlign(b.asm).concat(String(b.neon || '').split('\n').filter(Boolean));
  const deepest = stack.reduce((m, s) => Math.max(m, s.bytes), 0);
  const ok = !imports.refused.length && !imports.unknown.length && deepest <= 512 && !neon.length;
  return { imports, stack, deepest, neon: [...new Set(neon)], ok };
}

let lastShot = null;      // the emulator picture survives moving between steps
export function pkgBench(el, ww, ctx) {
  const { h, api } = ww;
  const files = h('div', { class: 'er-files' });
  const units = h('div', { class: 'er-units' });
  const status = h('div', { class: 'plug-status' });
  const log = h('pre', { class: 'plug-log' });
  const shot = h('div', { class: 'er-emu' });
  const checks = h('div', { class: 'er-checks' });
  const b1 = h('button', { class: 'btn small', onclick: () => go('emu') }, '⚒ build for the emulator');
  const b2 = h('button', { class: 'btn small', onclick: () => go('try') }, '▶ try it in the emulator');
  const b3 = h('button', { class: 'btn ghost small', onclick: () => go('hw') }, '⚒ build for the module');
  const b4 = h('button', { class: 'btn ghost small', onclick: () => reveal() }, 'show in Finder');
  const b5 = h('button', { class: 'btn ghost small', onclick: () => send() }, 'send to the SD card');
  el.replaceChildren(h('div', { class: 'panel-title' }, 'the package'), files, units,
    h('div', { class: 'knob-row' }, b1, b2, b3, b4, b5), status, checks, shot, log);
  let step = {}, busy = false, sheet = null;
  if (lastShot) showShot(lastShot);
  function say(text, kind = 'busy') { status.className = 'plug-status ' + kind; status.textContent = text; }
  function showSheet(s) {
    sheet = s;
    files.replaceChildren(h('b', {}, `${s.name}-${s.version}.pkg`), ' ', ...s.files.map(f => h('span', { class: 'er-file' }, f.path)));
  }
  function showUnits(list) {
    units.replaceChildren(...(list || []).filter(u => u.channels === 1).map(u => unitPicture(h, u)));
  }
  function showShot(e) {
    lastShot = e;
    shot.replaceChildren(h('div', { class: 'panel-title', style: { marginTop: '10px' } }, 'the emulator (stolmine 0.7.0-stolmine.9.7.0): chain 1'),
      e.png ? h('img', { class: 'er-emu-shot', src: 'data:image/png;base64,' + e.png }) : h('div', { class: 'note-empty' }, 'no picture'),
      h('div', { class: 'er-small' }, (e.loaded || []).join(' · ') + (e.chain ? ' — chain: ' + e.chain.replace(/^ok /, '') : '')),
      ...(e.extra || []).filter(Boolean).map(x => h('div', { class: 'er-small' }, 'the firmware answered: ' + String(x).replace(/^ok /, ''))));
  }
  async function build(target) {
    const s = parseSheet(ctx.code || '');
    return api('er301.build', { name: s.name, version: s.version, files: packageFiles(s), target });
  }
  async function emu(s) {
    const toc = (s.report && s.report.toc) || [];
    return api('er301.emu', { name: s.sheet.name, version: s.sheet.version, units: toc.map(t => t.moduleName), source: 'Test Osc', frames: 150, lua: step.emuLua || [] });
  }
  async function go(what, quiet = false) {
    if (busy) return null;
    busy = true;
    try {
      say('checking it on the Mac first…');
      const c = await checkSheet(ww, ctx.code || '');
      showSheet(c.sheet); showUnits(c.units);
      if (!c.ok) { say('✗ ' + (c.error || 'not yet'), 'bad'); return { check: c }; }
      if (what === 'hw') {
        say('building for the module (gcc 4.9 for the Cortex-A8, under Rosetta)…');
        const b = await build('hw');
        log.textContent = (b.errors || '') + '\n' + (b.log || '');
        if (!b.ok) { say(b.unavailable ? b.error : '✗ the build stopped: the first "error:" in the log is the one to fix', 'bad'); return { check: c, hw: b }; }
        const k = hwChecks(b);
        checks.replaceChildren(h('div', { class: 'panel-title', style: { marginTop: '8px' } }, 'the package checker'),
          h('div', { class: k.imports.refused.length || k.imports.unknown.length ? 'bad' : 'good' }, k.imports.refused.length ? `✗ calls the firmware can't give it: ${k.imports.refused.join(', ')}` : k.imports.unknown.length ? `✗ needs things the firmware doesn't export: ${k.imports.unknown.slice(0, 6).join(', ')}` : `✓ every call it makes is one the firmware exports (${k.imports.ok.length})`),
          h('div', { class: k.deepest > 512 ? 'bad' : 'good' }, `${k.deepest > 512 ? '✗' : '✓'} stack under process(): ${k.deepest} bytes (keep it under 512 of the audio task's 2 KB)`),
          h('div', { class: k.neon.length ? 'bad' : 'good' }, k.neon.length ? `✗ ${k.neon.length} NEON loads/stores that promise an alignment` : '✓ no NEON loads or stores that promise an alignment'));
        say(`✓ ${b.pkg.replace(/^\/Users\/[^/]+/, '~')} (${Math.round((b.size || 0) / 1024)} KB): copy it to ER-301/packages on the front SD card`, 'good');
        return { check: c, hw: b, checks: k };
      }
      say('building for the emulator (gcc and SWIG, as the firmware does)…');
      const b = await build('emu');
      log.textContent = (b.errors || '') + '\n' + (b.log || '');
      if (!b.ok) { say(b.unavailable ? b.error : '✗ the build stopped: the first "error:" in the log is the one to fix', 'bad'); return { check: c, emu: b }; }
      if (what === 'emu') { say(`✓ built ${c.sheet.name}-${c.sheet.version}.pkg for the emulator`, 'good'); return { check: c, built: b }; }
      say('starting the emulator, installing the package, loading your units after a Test Osc…');
      const e = await emu(c);
      showShot(e);
      log.textContent = [e.errors, e.log].filter(Boolean).join('\n');
      say(e.ok ? '✓ it loads and runs in the emulator' : (e.unavailable ? e.error : '✗ ' + (e.error || (e.loaded || []).find(l => !/: loaded$/.test(l)) || 'it didn\'t load: the log says why')), e.ok ? 'good' : 'bad');
      return { check: c, built: b, emu: e };
    } finally { busy = false; }
  }
  async function reveal() {
    const s = parseSheet(ctx.code || '');
    const t = await api('er301.tools');
    api('reveal', { path: (t.folder || '~/Documents/Wirewood/er301') + '/' + s.name });
  }
  async function send() {
    const s = parseSheet(ctx.code || '');
    const r = await api('er301.card', { name: s.name, version: s.version, send: true });
    say(r.ok ? `✓ copied to ${r.copied}: now Admin → Package Manager → ${s.name} → install` : '✗ ' + (r.error || 'no card'), r.ok ? 'good' : 'bad');
  }
  return {
    step(s) { step = s || {}; },
    async run(code, s) {
      s = s || step;
      const real = s.real || null;
      if (!real) {
        busy = true;
        let c;
        try { say('checking…'); c = await checkSheet(ww, code); } finally { busy = false; }
        showSheet(c.sheet); showUnits(c.units);
        say(c.ok ? '✓ it compiles and every unit loads (here, on the Mac). Next: the emulator.' : '✗ ' + (c.error || 'not yet'), c.ok ? 'good' : 'bad');
        return { ok: c.ok, error: c.error, line: c.line, lines: c.lines, check: c, output: c.output || (c.ok ? `${c.sheet.name} ${c.sheet.version}: ${c.units.filter(u => u.channels === 1).map(u => u.title).join(', ')}` : '') + lintText(c.lint || []) };
      }
      const r = await go(real === 'emu' ? 'try' : real === 'build' ? 'emu' : 'hw');
      if (!r) return { ok: false, error: 'busy: a build is running' };
      const c = r.check;
      const bad = !c.ok ? c.error : r.emu && !r.emu.ok ? (r.emu.error || 'it didn\'t load in the emulator') : r.hw && !r.hw.ok ? (r.hw.error || 'the build stopped') : null;
      const unavailable = (r.emu && r.emu.unavailable) || (r.hw && r.hw.unavailable);
      return { ok: !bad, unavailable, error: bad || undefined, line: c.line, lines: c.lines, ...r, output: status.textContent };
    },
    stop() {}, destroy() {},
  };
}

// ------------------------------------------------------------------ cpu: what process() costs on the module

export function cpuBench(el, ww, ctx) {
  const { h, api } = ww;
  const meter = h('div', { class: 'er-cpu' });
  const asm = h('pre', { class: 'er-asm' });
  const inner = objBench(h('div'), ww, ctx);
  const info = h('div', { class: 'readout' }, 'run it: your object is compiled for the ER-301\'s processor and its process() shown in ARM assembly');
  el.replaceChildren(h('div', { class: 'panel-title' }, 'on the module: a 1 GHz Cortex-A8 (rough, see the notes)'), meter, info, h('div', { class: 'panel-title', style: { marginTop: '10px' } }, 'process(), as the ARM runs it (the busiest loop marked)'), asm);
  let step = {};
  return {
    step(s) { step = s || {}; inner.step(s); },
    async run(code, s) {
      s = s || step;
      const host = await inner.run(code, s);
      if (host.stage === 'compile') return host;
      const classes = parseClasses(code).filter(c => c.base === 'Object');
      const makes = classes.map(c => (c.ctorArgs ? (s.rig && s.rig.make) : `new ${c.name}()`)).filter(Boolean);
      const r = await api('er301.asm', { code, makes, opt: s.opt || 'Os' });
      if (!r.ok) {
        if (r.unavailable) { info.textContent = r.error; return { ...host, asmUnavailable: true }; }
        const p = compileProblem(String(r.errors || '').replace(/unit\.h:/g, 'main.cpp:'));
        return { ...host, ok: false, stage: 'compile', ...p, output: String(r.errors || '').split('\n').slice(0, 10).join('\n') };
      }
      const fns = functionsOf(r.asm);
      const name = Object.keys(fns).find(n => /::process\(\)/.test(n));
      const fn = fns[name];
      const loop = loopOf(fn);
      const all = fn ? fn.insnsAt.map(x => [x[1], x[2]]) : [];
      const cost = costOf(loop.length ? loop : all);
      const perPass = loop.some(([op, a]) => /^vst1\.32/.test(op) && /\{d\d+-d\d+\}|\{q|\{d\d+, d\d+\}/.test(a)) ? 4 : 1;
      const perSample = cost.cycles / perPass;
      const pct = cpuPercent(perSample);
      const imports = checkImports(r.imports);
      const hints = neonAlign(r.asm);
      const lines = String(r.asm || '').split('\n').filter(l => l.trim());
      const inLoop = new Set(loop.map(x => x.join(' ')));
      asm.replaceChildren(...lines.slice(0, 220).map(l => {
        const m = l.match(/^\s*[0-9a-f]+:\s+(?:[0-9a-f]{8}\s+)?([a-z][\w.]*)\s*(.*)$/);
        const k = m ? (costOf([[m[1], m[2]]]).vfp ? 'vfp' : costOf([[m[1], m[2]]]).neon ? 'neon' : costOf([[m[1], m[2]]]).xfer ? 'xfer' : '') : 'head';
        return h('div', { class: 'er-a ' + k + (m && inLoop.has(m[1] + ' ' + m[2]) ? ' loop' : '') + (/\[[^\]]*:(64|128|256)\]/.test(l) ? ' hint' : '') }, l);
      }));
      meter.replaceChildren(h('span', {}, 'about '), h('b', {}, pct.toFixed(2) + '%'), h('i', { style: { width: Math.min(100, pct * 4) + '%' } }),
        h('small', {}, `${perSample.toFixed(1)} cycles a sample · loop: ${cost.vfp} VFP, ${cost.neon} NEON, ${cost.int} integer, ${cost.load} load/store` + (perPass > 1 ? ' · 4 samples a pass' : '')));
      info.textContent = `${r.compiler} · -${s.opt || 'Os'}` + (imports.refused.length ? ` · ✗ calls ${imports.refused.join(', ')} (not allowed in a package)` : '') +
        (hints.length ? ` · ✗ ${hints.length} NEON load${hints.length > 1 ? 's/stores promise' : '/store promises'} an alignment (marked)` : '') +
        (s.budget ? ` · budget ${s.budget}%: ${pct <= s.budget ? '✓ inside it' : '✗ over it'}` : '');
      return { ...host, asm: r.asm, loop, cost, perSample, percent: pct, vectors: perPass > 1, imports, neonHints: hints,
        output: (host.output || '') + `\non the module: about ${pct.toFixed(2)}% (${perSample.toFixed(1)} cycles a sample: ${cost.vfp} VFP, ${cost.neon} NEON in the loop)` + (hints.length ? `\n✗ ${hints[0]}` : '') };
    },
    stop() { inner.stop(); }, destroy() { inner.destroy(); },
  };
}
