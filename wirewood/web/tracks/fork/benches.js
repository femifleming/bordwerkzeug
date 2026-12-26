// fork: the benches (the devices on the right). The logic they run is in logic.js (no DOM, tested by node).
//
//   repo      a pocket copy of your forks: ls, cat, grep, answer
//   callback  the audio interrupt: your process(c, input, output, n) is called every 32 samples
//   size      real arm-none-eabi-gcc for a Cortex-M4F (mcu.size): sections, each function's bytes, the module's budget
//   modem     the audio bootloader: bytes -> packets with a CRC -> a sound you can hear
//   wingie    the Wingie2's personality: control(ui) and audio(...) on a pretend panel
//   hex       MOTH OS, a made-up closed image: look, find, poke (with expect), checksum, flash
import * as L from './logic.js';
import { REPO, lsRepo, grepRepo } from './repo.js';
import { runDeep } from './deep.js';

const esc = s => String(s).replace(/[&<>]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;' }[c]));
const show = x => typeof x === 'string' ? x : x instanceof Uint8Array ? `[${x.length} bytes]` : typeof x === 'object' && x !== null ? JSON.stringify(x) : String(x);

/** the words every bench gives: print and answer */
function basics(prints, answers) {
  return {
    print: (...a) => prints.push(a.map(show).join(' ')),
    answer: x => { answers.push(x); prints.push('→ answer: ' + show(x)); },
  };
}

// ------------------------------------------------------------------ repo

export function repoBench(el, ww) {
  const { h } = ww;
  const tree = h('div', { class: 'fork-tree' });
  const view = h('pre', { class: 'fork-view' });
  const title = h('div', { class: 'panel-title' }, 'a file');
  el.replaceChildren(h('div', { class: 'panel-title' }, 'your forks (excerpts)'), tree, title, view);
  let seen = new Set(), hitLines = new Map();

  function open(path, from = 1, to = 1e9, marks = []) {
    const text = REPO[path];
    title.textContent = path;
    if (text == null) { view.textContent = 'no such file'; return; }
    const ls = text.split('\n');
    view.innerHTML = ls.map((l, i) => {
      const n = i + 1;
      if (n < from || n > to) return null;
      return `<span class="fork-ln${marks.includes(n) ? ' hit' : ''}"><i>${String(n).padStart(3)}</i> ${esc(l)}</span>`;
    }).filter(x => x != null).join('');
    const hit = view.querySelector('.hit');          // show the first match, not the top of the file
    view.scrollTop = hit ? Math.max(0, hit.offsetTop - view.offsetTop - 60) : 0;
  }
  function drawTree() {
    const files = Object.keys(REPO).sort();
    tree.replaceChildren(...files.map(f => h('div', { class: 'fork-file' + (seen.has(f) ? ' seen' : '') + (hitLines.has(f) ? ' hit' : ''),
      onclick: () => open(f, 1, 1e9, hitLines.get(f) || []) }, f)));
  }
  drawTree();
  open('cirrostratus-monsoon/monsoon/monsoon.cc');

  return {
    async run(code) {
      const prints = [], answers = [], greps = [], cats = [], lss = [];
      let lastOpen = null;
      hitLines = new Map(); seen = new Set();
      const api = {
        ...basics(prints, answers),
        ls(path = '') {
          const e = lsRepo(path); lss.push(String(path));
          prints.push(e.length ? e.join('   ') : `(nothing in "${path}")`);
          return e;
        },
        cat(path, from = 1, to = 1e9) {
          path = String(path).replace(/^\.?\/+/, '');
          cats.push(path);
          if (REPO[path] == null) { prints.push(`cat: there's no file "${path}" (ls shows what's there)`); return ''; }
          seen.add(path); lastOpen = [path, from, to];
          REPO[path].split('\n').forEach((l, i) => { if (i + 1 >= from && i + 1 <= to) prints.push(String(i + 1).padStart(3) + '  ' + l); });
          return REPO[path];
        },
        grep(pattern, path = '') {
          const hits = grepRepo(pattern, path); greps.push(String(pattern));
          for (const x of hits) { prints.push(`${x.file}:${x.line}: ${x.text.trim()}`); if (!hitLines.has(x.file)) hitLines.set(x.file, []); hitLines.get(x.file).push(x.line); }
          if (!hits.length) prints.push(`(no line matches "${pattern}")`);
          return hits;
        },
      };
      const r = L.runJS(code, api);
      drawTree();
      if (lastOpen) open(lastOpen[0], lastOpen[1], lastOpen[2], hitLines.get(lastOpen[0]) || []);
      else if (hitLines.size) { const [f, ls] = [...hitLines.entries()][0]; open(f, 1, 1e9, ls); }
      return { ok: r.ok, error: r.error, line: r.line, output: prints.join('\n'), answers, greps, cats, lss, code };
    },
  };
}

// ------------------------------------------------------------------ callback

export function callbackBench(el, ww, ctx) {
  const { h, audio, scope } = ww;
  const canvas = h('canvas', { class: 'scope', width: 800, height: 200 });
  const zoom = h('canvas', { class: 'scope fork-zoom', width: 800, height: 150 });
  const stats = h('div', { class: 'readout fork-stats' }, 'press ▶ run: your process() is called 1500 times, once for every 32 samples');
  const knob = h('input', { type: 'range', min: 0, max: 1, step: 0.01, value: 0.5 });
  const modeSel = h('input', { type: 'range', min: 0, max: 7, step: 1, value: 0 });
  const knobVal = h('b', {}, '0.50'), modeVal = h('b', {}, '0');
  const panel = h('div', { class: 'fork-panel' },
    h('label', {}, h('span', {}, 'KNOB ', knobVal), knob),
    h('label', {}, h('span', {}, 'MODE ', modeVal), modeSel),
    h('span', { class: 'fork-hint' }, 'move them: it plays again'));
  el.replaceChildren(h('div', { class: 'panel-title' }, 'the module (in: plucked notes · out: what your process made)'), canvas,
    h('div', { class: 'panel-title' }, 'the first 4 blocks, close up (lines = where one call ends and the next begins)'), zoom, stats, panel);
  let fns = null, step = {}, timer = 0;

  function drawZoom(input, out) {
    const g = zoom.getContext('2d'), W = zoom.width, H = zoom.height, N = 4 * L.BLOCK;
    g.fillStyle = '#080808'; g.fillRect(0, 0, W, H);
    g.strokeStyle = '#343434'; g.lineWidth = 1;
    for (let b = 1; b < 4; b++) { const x = b * L.BLOCK / N * W; g.beginPath(); g.moveTo(x, 0); g.lineTo(x, H); g.stroke(); }
    const line = (a, col) => { g.strokeStyle = col; g.lineWidth = 2; g.beginPath(); for (let i = 0; i < N; i++) { const x = i / (N - 1) * W, y = H / 2 - (a[i] || 0) * H * 0.45; i ? g.lineTo(x, y) : g.moveTo(x, y); } g.stroke(); };
    // the start of the second note, where something is happening
    const at = Math.round(0.25 * L.SR);
    line(input.subarray(at, at + N), '#565656'); line(out.subarray(at, at + N), '#e8d27a');
  }
  function play(res) {
    scope(canvas, res.out.subarray(0, Math.min(res.out.length, 4800)), { color: '#e8d27a' });
    drawZoom(res.input, res.out);
    if (!audio.muted) audio.play(res.out, L.SR);
  }
  // a step's scene is fixed (so checks are the same every time); the playground follows the sliders
  function scene(live) { return step.scene && !live ? step.scene : Object.assign({}, step.scene || L.SCENES.still, { knob: +knob.value, mode: +modeSel.value }); }
  function again() {
    knobVal.textContent = (+knob.value).toFixed(2); modeVal.textContent = modeSel.value;
    if (!fns) return;
    clearTimeout(timer);
    timer = setTimeout(() => { const res = L.render(fns, scene(true)); if (res.error) stats.textContent = '✗ ' + res.error; else { audio.stopAll(); play(res); } }, 120);
  }
  knob.oninput = again; modeSel.oninput = again;

  return {
    step(s) { step = s || {}; panel.style.display = s && s.noPanel ? 'none' : ''; },
    async run(code, s) {
      if (s) step = s;
      const prints = [], answers = [];
      const r = L.runJS(code, { ...basics(prints, answers), SR: L.SR, BLOCK: L.BLOCK }, ['process', 'modes']);
      fns = r.ok ? r.fns : null;
      // the MODE slider reaches exactly the modes there are
      if (fns && Array.isArray(fns.modes)) { modeSel.max = Math.max(0, fns.modes.length - 1); if (+modeSel.value > +modeSel.max) modeSel.value = modeSel.max; modeVal.textContent = modeSel.value; }
      if (!r.ok) return { ok: false, error: r.error, line: r.line, output: prints.join('\n'), code };
      const res = L.render(fns, scene());
      if (res.error) return { ok: false, error: res.error, line: res.line, output: prints.join('\n'), code };
      play(res);
      const j = L.edgeJumps(res.out);
      stats.textContent = `${res.blocks} calls of process() · 32 samples each · out level ${L.rms(res.out).toFixed(3)}` +
        (res.bad >= 0 ? ` · sample ${res.bad} isn't a number!` : '') + (j.edge > 3 * j.inner + 0.05 ? ' · jumps at block edges: clicks' : '');
      prints.push(`ran ${res.blocks} blocks`);
      return { ok: true, output: prints.join('\n'), answers, fns, res, code, render: sc => L.render(fns, sc) };
    },
    stop() { clearTimeout(timer); audio.stopAll(); },
    destroy() { clearTimeout(timer); },
  };
}

// ------------------------------------------------------------------ size (real arm-none-eabi-gcc)

/** clang/gcc errors -> { line, message } for the editor */
function compileProblem(text) {
  const t = String(text || '');
  const m = t.match(/main\.c(?:pp)?:(\d+):(?:\d+:)?\s*(?:fatal )?error:\s*(.*)/);
  return { line: m ? +m[1] : undefined, message: m ? m[2] : (t.split('\n').find(Boolean) || 'it didn\'t compile'), text: t };
}

export function sizeBench(el, ww) {
  const { h, api } = ww;
  const head = h('div', { class: 'fork-chip' });
  const meters = h('div', { class: 'fork-meters' });
  const map = h('div', { class: 'fork-map' });
  const asm = h('pre', { class: 'fork-asm' });
  el.replaceChildren(head, meters, h('div', { class: 'panel-title' }, 'your functions in flash (like a linker map)'), map,
    h('div', { class: 'panel-title' }, 'the instructions gcc made (objdump)'), asm);
  let budget = L.BUDGETS.stages;

  function bar(label, used, mine, total) {
    const pct = x => Math.max(0, Math.min(100, x / total * 100));
    const over = used + mine > total;
    return h('div', { class: 'fork-meter' + (over ? ' over' : '') },
      h('div', { class: 'fork-meter-label' }, h('b', {}, label), ` ${(used + mine).toLocaleString('en')} of ${total.toLocaleString('en')} bytes` +
        (over ? ` · ${(used + mine - total).toLocaleString('en')} too many` : ` · ${(total - used - mine).toLocaleString('en')} free`)),
      h('div', { class: 'fork-meter-bar' }, h('i', { class: 'fork-used', style: { width: pct(used) + '%' } }), h('i', { class: 'fork-mine', style: { width: (pct(used + mine) - pct(used)) + '%' } })));
  }
  function draw(s) {
    head.replaceChildren(h('b', {}, budget.name), ' · ', budget.chip, h('span', { class: 'fork-legend' }, h('i', { class: 'fork-used' }), 'the firmware ', h('i', { class: 'fork-mine' }), 'your code'));
    meters.replaceChildren(bar('flash', budget.flashUsed, s ? s.flash : 0, budget.flash), bar('RAM', budget.ramUsed, s ? s.ram : 0, budget.ram));
    if (!s) { map.replaceChildren(h('div', { class: 'note-empty' }, 'press ▶ run to compile for a Cortex-M4F')); return; }
    const big = Math.max(1, ...s.fns.map(f => f.size));
    const rows = s.fns.map(f => h('div', { class: 'fork-fn' }, h('span', {}, f.name), h('i', { style: { width: Math.max(1, f.size / big * 100) + '%' } }), h('b', {}, f.size + ' B')));
    if (s.data) rows.push(h('div', { class: 'fork-fn ram' }, h('span', {}, '.data (flash + RAM)'), h('i', { style: { width: Math.max(1, Math.min(100, s.data / big * 100)) + '%' } }), h('b', {}, s.data.toLocaleString('en') + ' B')));
    if (s.bss) rows.push(h('div', { class: 'fork-fn ram' }, h('span', {}, '.bss (RAM)'), h('i', { style: { width: Math.max(1, Math.min(100, s.bss / big * 100)) + '%' } }), h('b', {}, s.bss.toLocaleString('en') + ' B')));
    map.replaceChildren(...rows);
  }
  draw(null);

  return {
    step(s) { budget = L.BUDGETS[(s && s.budget) || 'stages']; draw(null); asm.textContent = ''; },
    async run(code, s) {
      if (s && s.budget) budget = L.BUDGETS[s.budget];
      const r = await api('mcu.size', { code, target: 'm4', lang: 'c' });
      if (!r || !r.ok) {
        const p = compileProblem(r && (r.errors || r.error));
        return { ok: false, stage: 'compile', line: p.line, error: p.message, output: p.text.split('\n').filter(Boolean).slice(0, 10).join('\n'), code };
      }
      const s2 = L.parseSections(r.size);
      draw(s2);
      asm.textContent = String(r.asm || '').split('\n').filter(l => l.trim() && !/file format|^Disassembly/.test(l)).slice(0, 90).join('\n');
      const fits = { flash: budget.flashUsed + s2.flash <= budget.flash, ram: budget.ramUsed + s2.ram <= budget.ram };
      const output = `compiled for a Cortex-M4F: ${s2.text} bytes of code, ${s2.data} of data, ${s2.bss} of .bss\n` +
        s2.fns.map(f => `  ${f.name}: ${f.size} bytes`).join('\n') +
        `\n${budget.name}: ${fits.flash ? 'fits' : 'does NOT fit'} in flash, ${fits.ram ? 'fits' : 'does NOT fit'} in RAM`;
      return { ok: true, ...s2, asm: r.asm, instructions: L.countInstructions(r.asm), fits, budget, output, warnings: r.warnings, code };
    },
  };
}

// ------------------------------------------------------------------ modem (the audio bootloader)

export function modemBench(el, ww) {
  const { h, audio, scope } = ww;
  const canvas = h('canvas', { class: 'scope', width: 800, height: 170 });
  const dots = h('canvas', { class: 'fork-dots', width: 170, height: 170 });
  const lights = h('div', { class: 'fork-lights' });
  const state = h('div', { class: 'readout' }, 'the module is off. hold FREEZE and power on: it waits for sound');
  el.replaceChildren(h('div', { class: 'panel-title' }, 'the sound of your firmware'), canvas,
    h('div', { class: 'fork-modem-row' }, h('div', {}, h('div', { class: 'panel-title' }, 'the four phases'), dots),
      h('div', { class: 'fork-modem-mod' }, h('div', { class: 'panel-title' }, 'the bootloader, on the module'), lights, state)));
  function drawDots(syms = []) {
    const g = dots.getContext('2d'), W = dots.width;
    g.fillStyle = '#080808'; g.fillRect(0, 0, W, W);
    g.strokeStyle = '#282828'; g.beginPath(); g.moveTo(W / 2, 8); g.lineTo(W / 2, W - 8); g.moveTo(8, W / 2); g.lineTo(W - 8, W / 2); g.stroke();
    const count = [0, 0, 0, 0]; syms.forEach(s => count[s]++);
    for (let s = 0; s < 4; s++) {
      const x = W / 2 + (s % 2 ? 1 : -1) * W * 0.28, y = W / 2 - (s >> 1 ? 1 : -1) * W * 0.28;
      g.fillStyle = count[s] ? '#e8d27a' : '#454545'; g.beginPath(); g.arc(x, y, 6 + Math.min(10, Math.sqrt(count[s])), 0, 7); g.fill();
      g.fillStyle = '#949494'; g.font = '12px ui-monospace, monospace'; g.fillText(s.toString(2).padStart(2, '0'), x - 8, y + (s >> 1 ? -16 : 26));
    }
  }
  function drawLights(n, good, bad) {
    lights.replaceChildren(...Array.from({ length: Math.max(n, 4) }, (_, i) => h('i', { class: i < good ? 'ok' : i === good && bad ? 'bad' : '' })));
  }
  drawDots(); drawLights(4, 0, false);

  return {
    async run(code) {
      const prints = [], answers = [], plays = [];
      let boot = null; const boots = [];
      const api = {
        ...basics(prints, answers),
        firmware: L.toyFirmware(),
        hex(bytes, from = 0, len = 32) {
          for (let a = from; a < Math.min(bytes.length, from + len); a += 16)
            prints.push(L.hex8(a).slice(4) + '  ' + Array.from(bytes.slice(a, Math.min(a + 16, from + len))).map(L.hex2).join(' '));
        },
        packet: data => L.packetBytes(data).wire,
        qpsk: bytes => L.qpsk(bytes),
        damage: (wire, i, bit) => L.damage(wire, i, bit),
        play(samples) {
          if (!(samples instanceof Float32Array)) throw new Error('play( ) wants a sound: play(qpsk(bytes))');
          plays.push(samples.length);
          scope(canvas, samples.subarray(0, Math.min(samples.length, 480)), { color: '#e8d27a' });
          drawDots(L.deqpsk(samples).flatMap(L.symbolsOf).slice(0, 4000));
          if (!audio.muted) audio.play(samples, 48000);
        },
        bootload(wires, accept) {
          if (typeof accept !== 'function') throw new Error('bootload(packets, accept): accept is your function that says yes or no to each packet');
          let good = 0, bad = false;
          if (wires.length && !boots.length) {        // the first packet, as the module hears it
            const snd = L.qpsk(wires[0]);
            scope(canvas, snd.subarray(0, 480), { color: '#e8d27a' });
            drawDots(L.deqpsk(snd).flatMap(L.symbolsOf));
            if (!audio.muted) audio.play(snd, 48000);
          }
          for (const w of wires) {
            const body = w.slice(L.PREAMBLE.length);
            const data = body.slice(0, 256), crc = body.slice(256, 260);
            if (accept(data, crc)) good++; else { bad = true; break; }
          }
          boot = { good, bad, total: wires.length }; boots.push(boot);
          drawLights(wires.length, good, bad);
          state.textContent = bad ? `packet ${good + 1} failed its CRC: all lights blink red. press the button, play the file again from the start`
            : `${good} packets in, written to flash at 0x08008000: the module restarts on the new firmware`;
          prints.push(state.textContent);
          return !bad;
        },
      };
      const r = L.runJS(code, api, ['crc32', 'symbols', 'accept']);
      return { ok: r.ok, error: r.error, line: r.line, output: prints.join('\n'), answers, plays, boot, boots, fns: r.fns, code };
    },
    stop() { audio.stopAll(); },
  };
}

// ------------------------------------------------------------------ wingie

function wingieSvg() {
  let s = `<svg viewBox="0 0 420 210" class="fork-wingie" xmlns="http://www.w3.org/2000/svg">
  <rect x="4" y="4" width="412" height="202" rx="16" fill="#e1e1e1" stroke="#aeaeae"/>
  <text x="210" y="30" text-anchor="middle" class="fork-wtext">WINGIE2 · alt personality</text>`;
  for (let side = 0; side < 2; side++) {
    const x0 = side ? 222 : 18;
    s += `<circle id="wled${side}" cx="${x0 + 90}" cy="52" r="7" fill="#d43"/>`;
    // twelve keys a side, drawn as two plain rows of six (key numbers as wingie-alt counts them; not a drawing of the real panel)
    for (let k = 0; k < 12; k++) {
      const x = x0 + (k % 6) * 30 + 2, y = k < 6 ? 78 : 116;
      s += `<rect id="wk${side}-${k}" x="${x}" y="${y}" width="25" height="30" rx="5" class="fork-wkey"/><text x="${x + 12.5}" y="${y + 19}" text-anchor="middle" class="fork-wtext small" pointer-events="none">${k}</text>`;
    }
  }
  ['MIX', 'DECAY', 'VOLUME'].forEach((n, i) => { const x = 120 + i * 90; s += `<rect x="${x - 3}" y="160" width="6" height="34" rx="3" fill="#aeaeae"/><rect id="wf${i}" x="${x - 9}" y="170" width="18" height="10" rx="3" fill="#363636"/><text x="${x + 14}" y="190" class="fork-wtext small">${n}</text>`; });
  return s + '</svg>';
}

export function wingieBench(el, ww) {
  const { h, audio, scope } = ww;
  const plate = h('div', { class: 'fork-plate', html: wingieSvg() });
  const canvas = h('canvas', { class: 'scope', width: 800, height: 150 });
  const log = h('div', { class: 'readout fork-wlog' }, 'press ▶ run: the pretend Wingie runs your personality for two seconds, a few keys get pressed. then click its keys');
  el.replaceChildren(plate, h('div', { class: 'panel-title' }, 'what came out'), canvas, log);
  let code = '', step = {};
  const svg = plate.firstElementChild;

  function light(res) {
    svg.querySelectorAll('.fork-wkey').forEach(k => k.classList.remove('on'));
    for (const p of res.presses || []) { const k = svg.querySelector(`#wk${p.side}-${p.key}`); if (k) k.classList.add('on'); }
    const last = (res.leds || []).slice(-1)[0];
    const fill = { red: '#d43', white: '#f6f6f6', yellow: '#f3d24a', purple: '#b56ad8' };
    for (let s = 0; s < 2; s++) svg.querySelector('#wled' + s).setAttribute('fill', fill[last ? last.led[s] : 'red'] || '#d43');
    if (res.ui) res.ui.fader.forEach((v, i) => svg.querySelector('#wf' + i).setAttribute('y', 184 - v * 26));
  }
  function go(script, prints = []) {
    const r = L.runJS(code, { ...basics(prints, []), bell: L.bell, mtof: L.mtof, sideNote: L.sideNote }, ['personality']);
    if (!r.ok) return { ok: false, error: r.error, line: r.line };
    const res = L.runWingie(r.fns.personality, script);
    if (res.error) return { ok: false, error: res.error, line: res.line, res };
    light(res);
    const mix = new Float32Array(res.outL.length);
    for (let i = 0; i < mix.length; i++) mix[i] = 0.5 * (res.outL[i] + res.outR[i]);
    scope(canvas, mix.subarray(Math.round(0.1 * L.WSR), Math.round(0.1 * L.WSR) + 2205), { color: '#e8d27a' });
    if (!audio.muted) audio.play(mix, L.WSR);
    // each side is heard on its own channel first (left keys on outL, right keys on outR)
    const pitches = (res.presses || []).map(p => { const [own, other] = p.side ? [res.outR, res.outL] : [res.outL, res.outR], a = (p.at + 0.02) * L.WSR, b = (p.at + 0.15) * L.WSR; return { ...p, hz: L.pitchOf(own, L.WSR, a, b) || L.pitchOf(other, L.WSR, a, b) }; });
    return { ok: true, res, pitches };
  }
  svg.addEventListener('click', e => {
    const k = e.target.closest('.fork-wkey'); if (!k || !code) return;
    const [side, key] = k.id.slice(2).split('-').map(Number);
    audio.stopAll();
    const r = go({ seconds: 1.5, keys: [[0.02, side, key, 0.3]], faders: step.faders || [] });
    log.textContent = r.ok ? `key ${key} on the ${side ? 'right' : 'left'}: ${r.pitches[0] && r.pitches[0].hz ? Math.round(r.pitches[0].hz) + ' Hz' : 'silence'}` : '✗ ' + r.error;
  });

  return {
    step(s) { step = s || {}; },
    async run(src, s) {
      code = src; if (s) step = s;
      const prints = [];
      const script = step.script || { seconds: 2, keys: [[0.1, 0, 0, 0.25], [0.6, 0, 7, 0.25], [1.1, 1, 4, 0.25]] };
      const r = go(script, prints);
      if (!r.ok) return { ok: false, error: r.error, line: r.line, output: prints.join('\n'), code };
      const lines = r.pitches.map(p => `${p.at.toFixed(2)} s: ${p.side ? 'right' : 'left'} key ${p.key} → ${p.hz ? Math.round(p.hz) + ' Hz' : 'silence'}`);
      log.textContent = lines.join(' · ') || 'no keys in this run';
      return { ok: true, output: [...prints, ...lines].join('\n'), res: r.res, pitches: r.pitches, leds: r.res.leds, code };
    },
    stop() { audio.stopAll(); },
  };
}

// ------------------------------------------------------------------ hex (MOTH OS)

export function hexBench(el, ww) {
  const { h } = ww;
  const lcd = h('pre', { class: 'fork-lcd' }, 'MOTH (a pretend sampler)\npress ▶ run');
  const dump = h('div', { class: 'fork-hex' });
  const where = h('div', { class: 'panel-title' }, 'the image');
  el.replaceChildren(h('div', { class: 'panel-title' }, 'the Moth\'s screen'), lcd, where, dump);
  const ORIG = L.mothImage();

  function drawDump(img, from, len, marks = new Set()) {
    from = Math.max(0, Math.floor(from / 16) * 16);
    const to = Math.min(img.length, from + Math.max(16, len));
    const rows = [];
    for (let a = from; a < to; a += 16) {
      let hx = '', asc = '';
      for (let k = 0; k < 16; k++) {
        const i = a + k, b = img[i], cls = marks.has(i) ? ' class="chg"' : b === 0 ? ' class="z"' : '';
        hx += `<span${cls}>${L.hex2(b)}</span>` + (k === 15 ? '' : ' ');
        asc += `<span${cls}>${b >= 32 && b < 127 ? esc(String.fromCharCode(b)) : '·'}</span>`;
      }
      rows.push(`<div><i>${L.hex8(a).slice(4)}</i> ${hx} ${asc}</div>`);
    }
    dump.innerHTML = rows.join('');
    where.textContent = `the image, from 0x${L.hex8(from).slice(4)} (yellow: bytes you changed · dim: zeros)`;
  }
  drawDump(ORIG, 0, 64);

  return {
    async run(code) {
      const prints = [], answers = [], finds = [], pokes = [], flashed = [], boots = [];
      let view = null;
      const api = {
        ...basics(prints, answers),
        load: () => L.mothImage(),
        hex(img, from = 0, len = 64) {
          if (!(img instanceof Uint8Array)) throw new Error('hex( ) wants the image first: hex(img, 0x280, 64)');
          view = [img, from, len];
          for (let a = from; a < Math.min(img.length, from + len); a += 16)
            prints.push(L.hex8(a).slice(4) + '  ' + Array.from(img.slice(a, Math.min(a + 16, from + len))).map(L.hex2).join(' '));
        },
        find(img, text) { const a = L.findText(img, text); finds.push([text, a]); return a; },
        poke(img, addr, bytes, expect) {
          if (!Array.isArray(expect)) throw new Error('poke(img, address, newBytes, expect): say which bytes you expect to find there first, like octabam does');
          const now = Array.from(img.slice(addr, addr + expect.length));
          if (now.length !== expect.length || now.some((b, i) => b !== expect[i]))
            throw new Error(`poke at 0x${addr.toString(16)}: expected ${expect.map(L.hex2).join(' ')} but found ${now.map(L.hex2).join(' ')}. Nothing written.`);
          bytes.forEach((b, i) => { img[addr + i] = b & 255; });
          pokes.push({ addr, bytes: bytes.slice(), expect: expect.slice() });
        },
        flash(img) {
          const b = L.bootMoth(img);
          flashed.push(img.slice()); boots.push(b);
          lcd.textContent = b.screen; lcd.classList.toggle('bad', !b.ok);
          const d = L.diffBytes(ORIG, img);
          view = [img, d.length ? d[0] : 0, d.length ? Math.min(256, d[d.length - 1] - d[0] + 16) : 64, new Set(d)];
          prints.push(b.ok ? 'flashed: the Moth boots' : 'flashed: ' + b.screen.split('\n')[0]);
          return b.ok;
        },
      };
      const r = L.runJS(code, api, ['fixChecksum', 'findCave', 'addUp']);
      if (view) drawDump(view[0], view[1], view[2], view[3] || new Set(L.diffBytes(ORIG, view[0])));
      return { ok: r.ok, error: r.error, line: r.line, output: prints.join('\n'), answers, finds, pokes, flashed, boots, fns: r.fns, original: ORIG, code };
    },
  };
}

// ---------------------------------------------------------------- MOTH II: your JavaScript against a made-up Cortex-M image
export function moth2Bench(el, ww) {
  const { h } = ww;
  const lcd = h('pre', { class: 'fork-lcd' }, 'MOTH II (a pretend sampler, emulated)\npress ▶ run');
  el.replaceChildren(h('div', { class: 'panel-title' }, 'what your code printed'), lcd);
  return {
    async run(code) {
      const r = runDeep(code);
      lcd.textContent = r.error || r.output || 'ran. use print( ) or show(img) to see something here.';
      lcd.classList.toggle('bad', !r.ok);
      return r;
    },
  };
}
