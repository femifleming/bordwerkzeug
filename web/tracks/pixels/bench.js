// The pixels benches: an OLED of 128 x 64 pixels with 16 greys, drawn like the real glass (dark
// glass, pixels that glow a little, square and sharp), with play / pause / step, a frame counter,
// the speed in frames a second, and a pixel inspector under the mouse.
//   oled   runs your JavaScript: draw(screen, frame) again and again
//   oledc  compiles your C with clang (ww.api('c.run')) and plays the frames it printed (oled.h)
import { W, H, level, instance, runProgram, runOledC, dreamFrame, friendly } from './pix.js';

const TINTS = { ice: [191, 233, 255], amber: [255, 196, 107], white: [236, 240, 242] };
// AERIA's 3 x 5 font (cloudfin/parts/head.c), for the idle screen
const GLYPHS = [0x2bed, 0x6bae, 0x3923, 0x6b6e, 0x79a7, 0x79a4, 0x396b, 0x5bed, 0x7497, 0x126a, 0x5bad, 0x4927, 0x5fed, 0x6b6d, 0x2b6a, 0x6ba4, 0x2b73, 0x6bad, 0x388e, 0x7492, 0x5b6f, 0x5b6a, 0x5bfd, 0x5aad, 0x5a92, 0x72a7];
function words(text, f, x, y, v, k = 2) {
  for (const ch of text) {
    const g = GLYPHS[ch.charCodeAt(0) - 65];
    if (g !== undefined) for (let r = 0; r < 5; r++) for (let c = 0; c < 3; c++) if (g & (1 << (14 - (r * 3 + c))))
      for (let a = 0; a < k; a++) for (let b = 0; b < k; b++) f[(y + r * k + a) * W + x + c * k + b] = v;
    x += 4 * k;
  }
}
export function idleFrame(text = 'PRESS RUN') {
  const f = new Uint8Array(W * H);
  words(text, f, Math.round((W - text.length * 8 + 2) / 2), 26, 6);
  return f;
}

/** the screen itself: el gets the bezel; show(levels) paints a frame */
export function makeOled(el, ww, { title = 'OLED' } = {}) {
  const { h } = ww;
  const small = h('canvas', { width: W, height: H });
  const glow = h('canvas', { class: 'pix-glow', width: W, height: H });
  const big = h('canvas', { class: 'pix-big' });
  const over = h('canvas', { class: 'pix-over' });
  const glass = h('div', { class: 'pix-glass' }, glow, big, over);
  const label = h('div', { class: 'pix-label' }, h('span', {}, title), h('span', { class: 'pix-spec' }, '128 × 64 · 16 greys'));
  const bezel = h('div', { class: 'pix-bezel' }, h('i', { class: 'pix-screw a' }), h('i', { class: 'pix-screw b' }), label, glass);
  el.append(bezel);
  let tint = 'ice', bits = 4, last = new Uint8Array(W * H), S = 3, hover = null;
  const o = {
    el: bezel, get bits() { return bits; }, get frame() { return last },
    setBits(b) { bits = b; label.lastChild.textContent = b === 1 ? '128 × 64 · 1 bit (Octatrack)' : '128 × 64 · 16 greys'; bezel.classList.toggle('oct', b === 1); o.show(last); },
    setTint(t) { tint = t; o.show(last); },
    show(f) {
      last = f || last;
      const ctx = small.getContext('2d'), img = ctx.createImageData(W, H), d = img.data, c = TINTS[tint];
      for (let i = 0; i < W * H; i++) {
        let v = last[i];
        if (bits === 1) v = v >= 8 ? 15 : 0;
        const k = v ? 0.1 + 0.9 * Math.pow(v / 15, 1.25) : 0;
        d[i * 4] = 9 + c[0] * k; d[i * 4 + 1] = 12 + c[1] * k; d[i * 4 + 2] = 15 + c[2] * k; d[i * 4 + 3] = 255;
      }
      ctx.putImageData(img, 0, 0);
      glow.getContext('2d').drawImage(small, 0, 0);
      const rect = glass.getBoundingClientRect(), dpr = globalThis.devicePixelRatio || 1;
      const px = Math.max(2, Math.floor((rect.width || 384) * dpr / W));   // whole device pixels per pixel: crisp
      S = px / dpr;
      if (big.width !== W * px) { big.width = over.width = W * px; big.height = over.height = H * px; }
      big.style.width = over.style.width = glow.style.width = W * S + 'px'; big.style.height = over.style.height = glow.style.height = H * S + 'px';
      const g = big.getContext('2d');
      g.imageSmoothingEnabled = false;
      g.drawImage(small, 0, 0, W * px, H * px);
      // the dark seams between pixels, as on the glass
      if (px >= 3) {
        g.fillStyle = 'rgba(0,0,0,0.38)';
        const gap = Math.max(1, Math.round(px / 6));
        for (let x = 1; x < W; x++) g.fillRect(x * px - gap / 2, 0, gap, H * px);
        for (let y = 1; y < H; y++) g.fillRect(0, y * px - gap / 2, W * px, gap);
      }
      drawHover();
    },
  };
  function drawHover() {
    const g = over.getContext('2d'), px = over.width / W;
    g.clearRect(0, 0, over.width, over.height);
    if (!hover) return;
    g.strokeStyle = 'rgba(255,211,110,.95)'; g.lineWidth = Math.max(1, px / 4);
    g.strokeRect(hover.x * px + 0.5, hover.y * px + 0.5, px - 1, px - 1);
  }
  over.addEventListener('mousemove', e => {
    const r = over.getBoundingClientRect();
    const x = Math.floor((e.clientX - r.left) / r.width * W), y = Math.floor((e.clientY - r.top) / r.height * H);
    if (x < 0 || y < 0 || x >= W || y >= H) return;
    hover = { x, y }; drawHover(); o.onHover && o.onHover(x, y, last[y * W + x]);
  });
  over.addEventListener('mouseleave', () => { hover = null; drawHover(); o.onHover && o.onHover(null); });
  return o;
}

/** a frame source played at fps: next() gives the next frame (or null at the end) */
function makePlayer(el, ww, ctx, { title, c = false } = {}) {
  const { h } = ww;
  el.replaceChildren();
  const oled = makeOled(el, ww, { title });
  const playBtn = h('button', { class: 'btn ghost small pix-play' }, '❚❚ pause');
  const stepBtn = h('button', { class: 'btn ghost small' }, 'step ›');
  const backBtn = h('button', { class: 'btn ghost small', title: 'from frame 0 again' }, '⟲');
  const fpsSel = h('select', { class: 'pix-fps' }, [1, 4, 8, 15, 30, 60].map(n => h('option', { value: n, selected: n === 15 }, n + ' fps')));
  const counter = h('span', { class: 'pix-count' }, 'frame —');
  const inspect = h('div', { class: 'pix-inspect' }, 'hover the screen: each pixel tells you its number');
  const mem = h('div', { class: 'pix-mem' });
  const tints = h('span', { class: 'pix-tints' }, Object.keys(TINTS).map(t => h('button', { class: 'pix-tint' + (t === 'ice' ? ' on' : ''), title: t, style: { '--t': `rgb(${TINTS[t]})` }, onclick: e => {
    tints.querySelectorAll('.pix-tint').forEach(b => b.classList.remove('on')); e.target.classList.add('on'); oled.setTint(t);
  } })));
  const mode = h('span', { class: 'pix-mode' },
    h('button', { class: 'on', onclick: e => setBits(4, e.target) }, 'Teletype · 16 greys'),
    h('button', { onclick: e => setBits(1, e.target) }, 'Octatrack · 1 bit'));
  function setBits(b, btn) { mode.querySelectorAll('button').forEach(x => x.classList.toggle('on', x === (btn || mode.children[b === 1 ? 1 : 0]))); oled.setBits(b); memNote(); }
  el.append(h('div', { class: 'pix-bar' }, playBtn, stepBtn, backBtn, fpsSel, counter, tints), inspect, h('div', { class: 'pix-bar' }, mode), mem);
  let bytes = 0;
  const memNote = () => { mem.textContent = oled.bits === 1 ? 'framebuffer: 128 × 64 × 1 bit = 1,024 bytes (the Octatrack\'s LCD: grey only by dithering)' : 'framebuffer: 128 × 64 × 4 bits = 4,096 bytes' + (bytes ? ` · yours: ${bytes.toLocaleString('en')} bytes` : ''); };
  memNote();
  oled.onHover = (x, y, v) => { inspect.innerHTML = x === null ? 'hover the screen: each pixel tells you its number' : `x <b>${x}</b> · y <b>${y}</b> · index <b>${y * W + x}</b> <small>(${y} × 128 + ${x})</small> · value <b>${v}</b> <i class="pix-sw" style="--v:${v / 15}"></i>`; };

  let source = null, playing = false, raf = 0, lastT = 0, frameNo = 0;
  const say = t => { counter.textContent = t; };
  function tick(now) {
    raf = requestAnimationFrame(tick);
    if (!playing || !source) return;
    const fps = +fpsSel.value;
    if (now - lastT < 1000 / fps - 2) return;
    lastT = now;
    advance();
  }
  function advance() {
    try {
      const f = source.next(frameNo);
      if (!f) { frameNo = 0; return; }
      oled.show(f);
      say(`frame ${String(frameNo).padStart(4, '0')} · ${(frameNo / +fpsSel.value).toFixed(1)} s`);
      frameNo++;
    } catch (e) { pause(); ctx.print && ctx.print('\n✗ in frame ' + frameNo + ': ' + friendly(e)); }
  }
  const pause = () => { playing = false; playBtn.textContent = '▶ play'; };
  const play = () => { playing = true; playBtn.textContent = '❚❚ pause'; };
  playBtn.onclick = () => (playing ? pause() : play());
  stepBtn.onclick = () => { pause(); advance(); };
  backBtn.onclick = () => { frameNo = 0; source && source.restart && source.restart(); advance(); };
  raf = requestAnimationFrame(tick);
  oled.show(idleFrame());
  return {
    oled, setBits, say,
    setBytes(b) { bytes = b; memNote(); },
    start(src) { source = src; frameNo = 0; play(); advance(); },
    idle(text) { source = null; pause(); oled.show(idleFrame(text)); say('frame —'); },
    stop() { pause(); },
    destroy() { pause(); cancelAnimationFrame(raf); },
  };
}

/** the reference dream as a source (fast: one second of the Teletype is `speed` ms a frame) */
export function dreamSource(start = 16000, speed = 400) {
  return { next: i => dreamFrame(start + i * speed) };
}

export function oledBench(el, ww, ctx) {
  const p = makePlayer(el, ww, ctx, { title: 'your screen' });
  let step = null;
  return {
    step(s) {
      step = s;
      p.setBits(s.screen === 'oct' ? 1 : 4);
      if (s.demo === 'dream') { p.start(dreamSource()); }
      else p.idle();
    },
    async run(code, s) {
      s = s || step || {};
      const r = runProgram(code, { frames: s.frames || 60 });
      if (r.ok) {
        const it = instance(code);
        if (!it.error) {
          const src = { next: i => { it.frame(i); return it.snap(); }, restart() { const fresh = instance(code); if (!fresh.error) Object.assign(it, fresh); } };
          // restart must make a new copy: replace the closure's functions
          src.restart = () => { const fresh = instance(code); if (!fresh.error) { it.frame = fresh.frame; it.snap = fresh.snap; } };
          p.start(src);
        }
      } else if (r.frames.length) p.oled.show(r.frames[r.frames.length - 1]);
      return r;
    },
    stop() { p.stop(); }, destroy() { p.destroy(); },
  };
}

export function oledCBench(el, ww, ctx) {
  const p = makePlayer(el, ww, ctx, { title: 'your screen · C' });
  return {
    step(s) { p.setBits(s.screen === 'oct' ? 1 : 4); p.idle('PRESS RUN'); p.setBytes(0); },
    async run(code) {
      p.say('compiling…');
      const r = await runOledC(ww.api, code);
      p.setBytes(r.bytes || 0);
      if (r.frames && r.frames.length) p.start({ next: i => r.frames[i % r.frames.length] });
      else p.idle(r.stage === 'compile' ? 'NOT YET' : 'NO FRAMES');
      return r;
    },
    stop() { p.stop(); }, destroy() { p.destroy(); },
  };
}

/** the track page: the dream, playing */
export function dreamPanel(ww) {
  const { h } = ww;
  const box = h('div', { class: 'pix-panel' });
  const oled = makeOled(box, ww, { title: 'module/dream.c · 2024-10-08' });
  box.append(h('p', { class: 'pix-cap' }, 'Your Teletype\'s screensaver, ported to JavaScript pixel for pixel and running here twenty-five times faster than on the module. By the end of this module you\'ll have built it yourself, then one of your own dreams.'));
  let i = 0, last = 0;
  const go = now => {
    if (!box.isConnected && i > 2) return;
    requestAnimationFrame(go);
    if (now - last < 66) return;
    last = now; oled.show(dreamFrame(16000 + (i++) * 1000));
  };
  requestAnimationFrame(go);
  return box;
}
export { level };
