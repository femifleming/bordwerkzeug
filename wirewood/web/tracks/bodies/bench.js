// The body bench: runs your JavaScript (phys.js runBody), then shows two things:
//   the body    every show(...) your code made, played back in slow motion: a mass bobbing on its
//               spring, a string, a ring of masses, or a drum skin seen from above (warm = up, blue = down)
//   the sound   the start of the wave up close, the whole sound as a band, and a line of numbers
// and plays the sound (turned down first if it went past 1; not at all if it blew up).
import { runBody, describe } from './phys.js';
import { overview } from '../iron/cbench.js';

const WARM = [240, 184, 138], COOL = [127, 178, 229], BG = [11, 10, 9];

export function bodyBench(el, ww, ctx) {
  const { h, audio, scope } = ww;
  const body = h('canvas', { class: 'bodies-canvas', width: 800, height: 280 });
  const note = h('div', { class: 'bodies-note' }, 'run it: anything you show( ) moves here');
  const zoom = h('canvas', { class: 'scope', width: 800, height: 160 });
  const whole = h('canvas', { class: 'scope', width: 800, height: 80, style: { height: '54px', marginTop: '8px' } });
  const info = h('div', { class: 'readout', style: { marginTop: '8px' } }, 'the sound shows up here');
  let last = null, handle = null, raf = 0, alive = true;
  const play = h('button', { class: 'btn ghost small', disabled: true, onclick: () => hear(last) }, '▶ play again');
  const replay = h('button', { class: 'btn ghost small', disabled: true, onclick: () => last && animate(last.shapes) }, '↻ watch again');
  el.replaceChildren(h('div', { class: 'panel-title' }, 'the body'), body, note,
    h('div', { class: 'panel-title', style: { marginTop: '14px' } }, 'what came out'), zoom, whole, h('div', { class: 'knob-row' }, play, replay), info);
  blank('run it to see the body move');
  scope(zoom, new Float32Array(0), { color: '#f0b88a' });

  function blank(text) {
    const g = body.getContext('2d');
    g.clearRect(0, 0, body.width, body.height);
    g.fillStyle = '#646464'; g.font = '20px Plex, ui-monospace, Menlo, monospace'; g.textAlign = 'center';
    g.fillText(text, body.width / 2, body.height / 2);
  }

  function hear(r) {
    if (!r || !r.samples || !r.samples.length || r.info.blew || audio.muted) return;
    handle && handle.stop();
    const s = r.info.peak > 1 ? r.samples.map(x => x * 0.9 / r.info.peak) : r.samples;
    handle = audio.play(s, 48000);
  }

  function animate(shapes) {
    cancelAnimationFrame(raf);
    if (!shapes.length) { blank('nothing shown: put show( ) in your code to watch it'); note.textContent = ''; return; }
    let big = 1e-9;
    for (const s of shapes) for (let i = 0; i < s.data.length; i++) { const a = Math.abs(s.data[i]); if (a > big && isFinite(a)) big = a; }
    const stride = Math.max(1, Math.round(shapes.length / 420));
    note.textContent = `${shapes.length} pictures` + (stride > 1 ? `, played ${stride} at a time` : '') + (shapes.length >= 1500 ? ' (the first 1500 show( )s)' : '');
    let i = 0, rest = 0;
    const frame = () => {
      if (!alive) return;
      draw(shapes, Math.min(i, shapes.length - 1), big);
      if (audio.muted) return;                 // the self-test: one picture is plenty
      if (i >= shapes.length - 1) { if (++rest > 50) { i = 0; rest = 0; } }
      else i += stride;
      raf = requestAnimationFrame(frame);
    };
    frame();
  }

  function draw(shapes, i, big) {
    const s = shapes[i], g = body.getContext('2d'), W = body.width, H = body.height;
    g.clearRect(0, 0, W, H);
    if (s.kind === 'mass') return drawMass(g, W, H, shapes, i, big);
    if (s.kind === 'grid') return drawGrid(g, W, H, s, big);
    if (s.w === 'ring') return drawRing(g, W, H, s.data, big);
    return drawLine(g, W, H, s.data, big);
  }

  function drawMass(g, W, H, shapes, i, big) {
    const cx = W * 0.22, top = 18, rest = H * 0.55, amp = H * 0.3;
    const y = rest - shapes[i].data[0] / big * amp;
    // the ceiling, the spring (a zigzag), the mass
    g.strokeStyle = '#646464'; g.lineWidth = 3; g.beginPath(); g.moveTo(cx - 50, top); g.lineTo(cx + 50, top); g.stroke();
    g.strokeStyle = '#949494'; g.lineWidth = 2; g.beginPath(); g.moveTo(cx, top);
    const turns = 14, len = y - 22 - top;
    for (let k = 1; k <= turns; k++) g.lineTo(cx + (k % 2 ? 14 : -14), top + 6 + (len - 12) * k / turns);
    g.lineTo(cx, y - 22); g.stroke();
    g.fillStyle = '#f0b88a'; g.beginPath(); g.arc(cx, y, 22, 0, Math.PI * 2); g.fill();
    g.strokeStyle = 'rgba(255,255,255,0.1)'; g.setLineDash([4, 6]); g.beginPath(); g.moveTo(cx - 60, rest); g.lineTo(W - 10, rest); g.stroke(); g.setLineDash([]);
    // its trail: where it was, drifting off to the right
    g.strokeStyle = 'rgba(240,184,138,0.65)'; g.lineWidth = 2; g.beginPath();
    const span = W - cx - 40, n = Math.min(i + 1, 400);
    for (let k = 0; k < n; k++) {
      const x = cx + 30 + k / 400 * span, yy = rest - shapes[i - k].data[0] / big * amp;
      k ? g.lineTo(x, yy) : g.moveTo(x, yy);
    }
    g.stroke();
  }

  function drawLine(g, W, H, d, big) {
    const pad = 28, mid = H / 2, amp = H * 0.4;
    g.strokeStyle = 'rgba(255,255,255,0.1)'; g.beginPath(); g.moveTo(pad, mid); g.lineTo(W - pad, mid); g.stroke();
    g.strokeStyle = '#f0b88a'; g.lineWidth = 2.5; g.beginPath();
    const n = d.length;
    for (let k = 0; k < n; k++) {
      const x = pad + (n > 1 ? k / (n - 1) : 0.5) * (W - 2 * pad), y = mid - Math.max(-1.2, Math.min(1.2, d[k] / big)) * amp;
      k ? g.lineTo(x, y) : g.moveTo(x, y);
    }
    g.stroke();
    g.fillStyle = '#949494';
    for (const x of [pad, W - pad]) { g.beginPath(); g.arc(x, mid, 5, 0, Math.PI * 2); g.fill(); }
  }

  function drawRing(g, W, H, d, big) {
    const cx = W / 2, cy = H / 2, r0 = H * 0.3, amp = H * 0.14, n = d.length;
    g.strokeStyle = 'rgba(255,255,255,0.1)'; g.beginPath(); g.arc(cx, cy, r0, 0, Math.PI * 2); g.stroke();
    const pt = k => { const a = k / n * Math.PI * 2 - Math.PI / 2, r = r0 + d[k % n] / big * amp; return [cx + Math.cos(a) * r, cy + Math.sin(a) * r]; };
    g.strokeStyle = '#f0b88a'; g.lineWidth = 2; g.beginPath();
    for (let k = 0; k <= n; k++) { const [x, y] = pt(k); k ? g.lineTo(x, y) : g.moveTo(x, y); }
    g.stroke();
    g.fillStyle = '#f0b88a';
    for (let k = 0; k < n; k++) { const [x, y] = pt(k); g.beginPath(); g.arc(x, y, 4, 0, Math.PI * 2); g.fill(); }
  }

  function drawGrid(g, W, H, s, big) {
    const cols = s.w, rows = Math.ceil(s.data.length / cols), size = Math.min(W - 20, H - 20);
    const cell = size / Math.max(cols, rows), x0 = (W - cell * cols) / 2, y0 = (H - cell * rows) / 2;
    for (let j = 0; j < rows; j++) for (let k = 0; k < cols; k++) {
      const v = Math.max(-1, Math.min(1, (s.data[j * cols + k] || 0) / big)), c = v >= 0 ? WARM : COOL, a = Math.sqrt(Math.abs(v));
      g.fillStyle = `rgb(${c.map((x, q) => Math.round(BG[q] + (x - BG[q]) * a)).join(',')})`;
      g.fillRect(x0 + k * cell, y0 + j * cell, cell - 1, cell - 1);
    }
  }

  return {
    async run(code) {
      cancelAnimationFrame(raf);
      const r = runBody(code);
      last = r;
      const said = describe(r.info);
      r.output = [r.output, said].filter(Boolean).join('\n');
      if (r.samples && r.samples.length && !r.info.blew) {
        const k = r.info.peak > 1 ? 0.9 / r.info.peak : 1;
        scope(zoom, r.samples.subarray(0, Math.min(r.samples.length, 2400)).map(x => x * k), { color: '#f0b88a' });
        overview(whole, k === 1 ? r.samples : r.samples.map(x => x * k), '#f0b88a');
        info.textContent = said + (k < 1 ? ' · it went past 1, so I turned it down to play it' : '');
        play.disabled = false;
        hear(r);
      } else {
        scope(zoom, new Float32Array(0), { color: '#f0b88a' }); overview(whole, null, '#f0b88a');
        info.textContent = r.info.blew ? said : r.ok ? 'no sound this time: sound( ) or play( ) makes some' : 'it stopped with a problem: the console says what';
        play.disabled = true;
      }
      replay.disabled = !r.shapes.length;
      if (r.ok || r.shapes.length) animate(r.shapes); else blank('fix the code, then run it again');
      return r;
    },
    stop() { cancelAnimationFrame(raf); handle && handle.stop(); audio.stopAll(); },
    destroy() { alive = false; cancelAnimationFrame(raf); handle && handle.stop(); },
  };
}
