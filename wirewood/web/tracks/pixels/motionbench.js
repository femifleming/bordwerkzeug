// pixels, the motion chapter's bench: a colour canvas that plays whatever the step is about with YOUR
// functions (palette, grid, runs, typed, cursorOn, scramble, glideDt, handles, ease, slide, readout).
// Until yours run it plays mine, and says so under the picture.
import { load, pickFn, contrast } from './motion.js';

const SANS = '"Helvetica Neue", Inter, -apple-system, sans-serif';
const MONO = 'ui-monospace, "IBM Plex Mono", Menlo, monospace';

export function motionBench(el, ww) {
  const { h } = ww;
  const cv = h('canvas', { class: 'pixm-canvas' });
  const note = h('div', { class: 'pixm-note' }, 'press run');
  el.append(h('div', { class: 'pixm-frame' }, cv), note);
  let r = null, step = {}, raf = 0, alive = true;
  const t0 = performance.now();
  const S = { board: null, over: null, slide: null };

  function size() {
    const w = Math.max(320, Math.floor(el.clientWidth || 520)), hh = Math.round(w * 0.66);
    const dpr = globalThis.devicePixelRatio || 1;
    if (cv.width !== w * dpr) { cv.width = w * dpr; cv.height = hh * dpr; cv.style.width = w + 'px'; cv.style.height = hh + 'px'; }
    const g = cv.getContext('2d');
    g.setTransform(dpr, 0, 0, dpr, 0, 0);
    return { g, W: w, H: hh };
  }
  const fns = names => {
    const o = {}, mine = [];
    for (const n of names) { const p = pickFn(r, n); o[n] = p.f; if (p.mine) mine.push(n); }
    note.textContent = mine.length === names.length ? 'playing yours: ' + mine.join(', ')
      : (mine.length ? 'yours: ' + mine.join(', ') + ' · mine: ' : 'playing mine until yours run: ') + names.filter(n => !mine.includes(n)).join(', ');
    return o;
  };

  // ------------------------------------------------------------------ the scenes
  const scenes = {
    palette(g, W, H, t) {
      const { palette: p } = fns(['palette']);
      g.fillStyle = p.field; g.fillRect(0, 0, W, H);
      g.fillStyle = p.paper; g.fillRect(W * 0.52, 0, W * 0.48, H);
      g.fillStyle = '#0d0d0c'; g.fillRect(0, 0, W, 28);
      g.fillStyle = p.ink; g.font = `600 15px ${SANS}`; g.fillText('Luftlinie', 12, 19);
      g.fillStyle = p.accent; g.fillRect(96, 6, 46, 16);
      g.fillStyle = '#131311'; g.font = `11px ${MONO}`; g.fillText('board', 103, 18);
      const rows = [['BAW72J', '4400', 'CLB'], ['EZY21GY', 'FL294', 'DES'], ['UAE4CK', '2500', 'APP'], ['SWR27M', '-100', 'TOF'], ['VPBTM', 'FL450', 'CRZ']];
      const rh = (H - 70) / rows.length;
      rows.forEach((row, i) => {
        const y = 40 + i * rh, on = i === Math.floor(t / 1.2) % rows.length;
        if (on) { g.fillStyle = p.accent; g.fillRect(8, y, W * 0.52 - 16, rh - 4); }
        g.fillStyle = on ? '#131311' : p.ink; g.font = `${Math.round(Math.min(rh * 0.42, W * 0.52 / 15))}px ${MONO}`;
        g.fillText(row[0], 16, y + rh * 0.62); g.textAlign = 'right'; g.fillText(row[1], W * 0.4, y + rh * 0.62); g.textAlign = 'left';
        g.fillText(row[2], W * 0.42, y + rh * 0.62);
      });
      g.fillStyle = p.ink; g.font = `${Math.round(W / 26)}px ${SANS}`;
      g.fillText('Japan Airlines', W * 0.55, 66);
      g.font = `${Math.max(9, Math.round(W / 50))}px ${MONO}`;
      const lines = [['ink / field', contrast(p.ink, p.field)], ['ink / paper', contrast(p.ink, p.paper)], ['accent / field', contrast(p.accent, p.field)]];
      lines.forEach(([k, v], i) => {
        const good = k.startsWith('accent') ? v >= 3 : v >= 7;
        g.fillStyle = good ? p.ink : '#ff6a5a';
        g.fillText(`${k.padEnd(14)}${v.toFixed(1).padStart(5)}:1${good ? '' : ' faint'}`, W * 0.55, 110 + i * 20);
      });
    },
    grid(g, W, H, t) {
      const { grid } = fns(['grid']);
      const n = 8 + Math.floor((Math.sin(t * 0.5) * 0.5 + 0.5) * 22);
      const area = H - 40;
      let rh = +grid(area, n);
      if (!isFinite(rh) || rh <= 0) rh = 20;
      g.fillStyle = '#252321'; g.fillRect(0, 0, W, H);
      g.font = `${Math.max(8, rh * 0.62)}px ${MONO}`;
      const labels = ['Callsign', 'From', 'To', 'Aircraft', 'Registration', 'Squawk', 'Ground speed, kt', 'Track', 'Distance, km', 'Bearing', 'Radial, m/s'];
      for (let i = 0; i < n; i++) {
        const y = 8 + i * rh;
        if (y + rh > area + 8) { g.fillStyle = '#ff6a5a'; g.fillRect(0, area + 8, W, 2); break; }
        g.fillStyle = i % 2 ? 'rgba(255,255,255,.03)' : 'rgba(255,255,255,0)'; g.fillRect(12, y, W - 24, rh);
        g.fillStyle = '#e9e5dc'; g.fillText(labels[i % labels.length], 18, y + rh * 0.72);
        g.textAlign = 'right'; g.fillText(String((i * 7919) % 1000), W - 18, y + rh * 0.72); g.textAlign = 'left';
      }
      tag(g, `${n} rows · ${rh} px each`, 12, H - 16, '#f2a71d', '#131311');
    },
    runs(g, W, H) {
      const { runs } = fns(['runs']);
      g.fillStyle = '#1a1917'; g.fillRect(0, 0, W, H);
      const list = ['FL_370 T_187 n_4', 'SiO_2', 'Pb_5(VO_4)_3Cl', 'Cu_2FeSnS_4', 'LiAlSi_4O_10'];
      const fs = Math.round(W / 18);
      list.forEach((s, i) => {
        let x = 24; const base = 50 + i * fs * 1.6;
        let parts; try { parts = runs(s); } catch { parts = [[s, false]]; }
        if (!Array.isArray(parts)) parts = [[String(parts), false]];
        for (const p of parts) {
          const [text, sub] = Array.isArray(p) ? p : [String(p), false];
          g.font = `${sub ? Math.round(fs * 0.62) : fs}px ${MONO}`;
          g.fillStyle = '#e9e5dc';
          g.fillText(text, x, base + (sub ? fs * 0.18 : 0));
          x += g.measureText(text).width;
        }
      });
    },
    type(g, W, H, t) {
      const { typed, cursorOn } = fns(['typed', 'cursorOn']);
      const texts = ['Japan Airlines', 'W-bound', 'Airbus A350-1000', 'JL 44'];
      const cycle = 6, k = t % cycle;
      g.fillStyle = '#1a1917'; g.fillRect(0, 0, W, H);
      const bg = ['#1a1917', '#252321', '#0d0d0c', '#f2a71d'], fg = ['#e9e5dc', '#e9e5dc', '#e9e5dc', '#131311'];
      const bh = H / 4.4, fs = bh * 0.55;
      texts.forEach((s, i) => {
        const inset = i * bh * 0.35, start = i * 0.35;
        g.fillStyle = bg[i]; g.fillRect(inset, i * bh, W - inset, i === 3 ? H - 3 * bh : bh);
        const local = k - start;
        const shown = local > 0 ? String(typed(s, local)) : '';
        g.font = `${fs}px ${SANS}`; g.fillStyle = fg[i];
        g.fillText(shown, inset + 14, i * bh + bh * 0.7);
        if (local > 0 && cursorOn(s, local)) { g.fillRect(inset + 16 + g.measureText(shown).width, i * bh + bh * 0.2, fs * 0.5, bh * 0.62); }
      });
    },
    flap(g, W, H, t) {
      const { scramble } = fns(['scramble']);
      if (!S.board) S.board = { rows: [], next: 0 };
      const B = S.board;
      const pool = [['BAW72J', 'A20N', 'CLB'], ['EZY21GY', 'A20N', 'DES'], ['UAE4CK', 'A388', 'APP'], ['SWR27M', 'A21N', 'TOF'], ['VPBTM', 'GA6C', 'CRZ'], ['JAL44', 'A35K', 'GND'], ['DLH8H', 'A20N', 'LDG']];
      if (!B.rows.length) for (let i = 0; i < 6; i++) B.rows.push({ v: pool[i], t0: t + i * 0.08 });
      if (t > B.next) { const i = Math.floor(Math.random() * 6); B.rows[i] = { v: pool[Math.floor(Math.random() * pool.length)], t0: t }; B.next = t + 0.9; }
      g.fillStyle = '#1a1917'; g.fillRect(0, 0, W, H);
      const rh = (H - 30) / 6, fs = rh * 0.5;
      g.font = `11px ${MONO}`; g.fillStyle = '#8e8982'; g.fillText('flight', 16, 18); g.fillText('type', W * 0.42, 18); g.fillText('phase', W * 0.7, 18);
      B.rows.forEach((row, i) => {
        const age = t - row.t0, y = 26 + i * rh + rh * 0.66;
        g.font = `${fs}px ${MONO}`; g.fillStyle = '#e9e5dc';
        [16, W * 0.42, W * 0.7].forEach((x, c) => { let s; try { s = String(scramble(row.v[c], age - c * 0.05)); } catch { s = row.v[c]; } g.fillText(s, x, y); });
      });
    },
    glide(g, W, H, t, dt) {
      const { glideDt, handles } = fns(['glideDt', 'handles']);
      const boxes = [{ x: 30, y: 40, w: W * 0.4, h: 44, l: 'Japan Airlines' }, { x: W * 0.55, y: 60, w: W * 0.3, h: 30, l: '73.79' },
                     { x: 60, y: H * 0.55, w: W * 0.25, h: 70, l: 'JL 44' }, { x: W * 0.5, y: H * 0.6, w: W * 0.4, h: 50, l: 'on the ground' }];
      g.fillStyle = '#252321'; g.fillRect(0, 0, W, H);
      if (!S.over) S.over = { x: boxes[0].x, y: boxes[0].y, w: 100, h: boxes[0].h };
      const o = S.over;
      g.fillStyle = '#e9e5dc';
      for (const b of boxes) {
        // the box hugs its word: shrink the type until it fits the space it has
        let fs = b.h * 0.6; g.font = `${fs}px ${SANS}`;
        const room = W - b.x - 50, tw = g.measureText(b.l).width;
        if (tw > room) { fs *= room / tw; g.font = `${fs}px ${SANS}`; }
        b.w = g.measureText(b.l).width + 8;
        g.fillText(b.l, b.x + 4, b.y + b.h * 0.72);
      }
      const goal = boxes[Math.floor(t / 1.3) % boxes.length];
      for (const k of ['x', 'y', 'w', 'h']) { const v = +glideDt(o[k], goal[k], 0.2, dt); o[k] = isFinite(v) ? v : goal[k]; }
      g.strokeStyle = '#f2a71d'; g.setLineDash([2, 2]); g.lineWidth = 1; g.strokeRect(o.x + 0.5, o.y + 0.5, o.w, o.h); g.setLineDash([]);
      let hs; try { hs = handles({ x: o.x, y: o.y, w: o.w, h: o.h }); } catch { hs = []; }
      for (const p of Array.isArray(hs) ? hs : []) {
        if (!Array.isArray(p)) continue;
        g.fillStyle = '#1a1917'; g.fillRect(p[0] - 2.5, p[1] - 2.5, 5, 5); g.strokeStyle = '#f2a71d'; g.strokeRect(p[0] - 2.5, p[1] - 2.5, 5, 5);
      }
      tag(g, Math.round(o.w) + ' px', o.x + o.w + 6, o.y + o.h / 2 + 4, '#f2a71d', '#131311');
    },
    slide(g, W, H, t) {
      const { slide } = fns(['slide', 'ease']);
      const period = 1.6, n = Math.floor(t / period), local = t % period;
      const pages = [['radar', '#252321', '#e9e5dc'], ['board', '#1a1917', '#e9e5dc'], ['flight', '#f2a71d', '#131311'], ['type', '#0d0d0c', '#e9e5dc']];
      const a = pages[(n + 3) % 4], b = pages[n % 4];
      let off; try { off = slide(local, W); } catch { off = null; }
      if (!off || !isFinite(off.out) || !isFinite(off.in)) off = { out: -W, in: 0 };
      for (const [p, x] of [[a, off.out], [b, off.in]]) {
        g.fillStyle = p[1]; g.fillRect(x, 0, W, H);
        g.fillStyle = p[2]; g.font = `${Math.round(W / 9)}px ${SANS}`; g.fillText(p[0], x + 24, H * 0.55);
      }
      g.fillStyle = '#2e2c29'; g.beginPath(); g.roundRect ? g.roundRect(W - 62, 10, 48, 20, 10) : g.rect(W - 62, 10, 48, 20); g.fill();
      g.fillStyle = '#e9e5dc'; g.font = `11px ${MONO}`; g.fillText(`${(n % 4) + 1}/4`, W - 49, 24);
    },
    readout(g, W, H, t) {
      const { readout } = fns(['readout']);
      const x = Math.round(W / 2 + Math.sin(t * 0.9) * W * 0.38), y = Math.round(H / 2 + Math.sin(t * 1.3) * H * 0.36);
      g.fillStyle = '#252321'; g.fillRect(0, 0, W, H);
      g.fillStyle = 'rgba(233,229,220,.25)'; g.fillRect(x, 0, 1, H); g.fillRect(0, y, W, 1);
      let s; try { s = String(readout(x, y)); } catch { s = '?'; }
      g.font = `10px ${MONO}`;
      const w = g.measureText(s).width + 10, bx = Math.max(2, Math.min(W - w - 2, x - w / 2));
      g.fillStyle = '#e9e5dc'; g.fillRect(bx, 6, w, 15); g.fillStyle = '#0d0d0c'; g.fillText(s, bx + 5, 17);
    },
  };
  function tag(g, s, x, y, bg, fg) {
    g.font = `11px ${MONO}`;
    const w = g.measureText(s).width + 10;
    g.fillStyle = bg; g.fillRect(x, y - 12, w, 16); g.fillStyle = fg; g.fillText(s, x + 5, y);
  }

  let last = performance.now();
  function frame(now) {
    if (!alive) return;
    const dt = Math.min(0.1, (now - last) / 1000); last = now;
    const { g, W, H } = size();
    const scene = scenes[step.preview] || scenes.flap;
    g.save();
    try { scene(g, W, H, (now - t0) / 1000, dt); } catch (e) { note.textContent = 'the picture stopped: ' + e.message; }
    g.restore();
    raf = requestAnimationFrame(frame);
  }
  raf = requestAnimationFrame(frame);

  return {
    step(s) { step = s || {}; S.board = S.over = null; },
    async run(code, s) {
      if (s) step = s;
      r = load(code);
      S.board = S.over = null;
      return r;
    },
    stop() {},
    destroy() { alive = false; cancelAnimationFrame(raf); },
  };
}
