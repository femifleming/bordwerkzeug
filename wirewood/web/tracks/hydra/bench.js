// hydra's bench: a screen that plays your sketch. The graphics card draws it (WebGL); without one, engine.js works out a small
// picture itself. A step may ask for: sound: 'beat' (what the pretend microphone hears), target: a sketch to match, shown small.
// Pictures that flash more than three times in a second are held still, whatever the sketch says.
import { sketch, cues, testCard, Source } from './engine.js';
import { FlashMeter, runHydra } from './measure.js';
import { SOUND_NAMES } from './sound.js';

const W = 640, H = 360, SMALL = { w: 96, h: 54 };
const VERT = 'attribute vec2 p; void main() { gl_Position = vec4(p, 0., 1.); }';
// row 0 of a buffer is the top of the picture, and the card counts from the bottom: turn it over here
const SHOW = 'precision highp float; uniform sampler2D a, b, c, d; uniform float four, bytes; uniform vec2 size; void main() { vec2 p = gl_FragCoord.xy / size; if (bytes < .5) p.y = 1. - p.y; vec4 k; if (four < .5) k = texture2D(a, p); else { vec2 q = fract(p * 2.); k = p.x < .5 ? (p.y < .5 ? texture2D(a, q) : texture2D(b, q)) : (p.y < .5 ? texture2D(c, q) : texture2D(d, q)); } gl_FragColor = vec4(k.rgb, 1.); }';

function card(cv) {
  const g = cv.getContext('webgl', { antialias: false, preserveDrawingBuffer: true, alpha: false });
  if (!g || g.getShaderPrecisionFormat(g.FRAGMENT_SHADER, g.HIGH_FLOAT).precision < 20) return null;
  const compile = frag => {
    const p = g.createProgram();
    for (const [kind, text] of [[g.VERTEX_SHADER, VERT], [g.FRAGMENT_SHADER, frag]]) {
      const s = g.createShader(kind); g.shaderSource(s, text); g.compileShader(s);
      if (!g.getShaderParameter(s, g.COMPILE_STATUS)) throw new Error('the graphics card refused the shader: ' + String(g.getShaderInfoLog(s)).trim().split('\n')[0]);
      g.attachShader(p, s);
    }
    g.bindAttribLocation(p, 0, 'p'); g.linkProgram(p);
    return p;
  };
  g.bindBuffer(g.ARRAY_BUFFER, g.createBuffer());
  g.bufferData(g.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), g.STATIC_DRAW);
  g.enableVertexAttribArray(0); g.vertexAttribPointer(0, 2, g.FLOAT, false, 0, 0);
  const texture = (w, h, data = null) => {
    const t = g.createTexture(); g.bindTexture(g.TEXTURE_2D, t);
    g.texImage2D(g.TEXTURE_2D, 0, g.RGBA, w, h, 0, g.RGBA, g.UNSIGNED_BYTE, data);
    for (const k of [g.TEXTURE_MIN_FILTER, g.TEXTURE_MAG_FILTER]) g.texParameteri(g.TEXTURE_2D, k, g.NEAREST);
    for (const k of [g.TEXTURE_WRAP_S, g.TEXTURE_WRAP_T]) g.texParameteri(g.TEXTURE_2D, k, g.CLAMP_TO_EDGE);
    return t;
  };
  const buffer = (w, h) => {
    const t = texture(w, h), f = g.createFramebuffer(); g.bindFramebuffer(g.FRAMEBUFFER, f);
    g.framebufferTexture2D(g.FRAMEBUFFER, g.COLOR_ATTACHMENT0, g.TEXTURE_2D, t, 0);
    g.clearColor(0, 0, 0, 0); g.clear(g.COLOR_BUFFER_BIT);
    return { t, f };
  };
  let bufs = [0, 1, 2, 3].map(() => [buffer(W, H), buffer(W, H)]);
  const eye = buffer(32, 18), bytes = new Uint8Array(32 * 18 * 4), show = compile(SHOW), none = texture(1, 1, new Uint8Array(4));
  const progs = new Map(); let cardTex = null;
  const uniform = (p, n) => g.getUniformLocation(p, n);
  const bind = (p, list) => list.forEach(([n, t], i) => { g.activeTexture(g.TEXTURE0 + i); g.bindTexture(g.TEXTURE_2D, t); g.uniform1i(uniform(p, n), i); });
  return {
    clear() { bufs.flat().forEach(b => { g.bindFramebuffer(g.FRAMEBUFFER, b.f); g.clear(g.COLOR_BUFFER_BIT); }); progs.forEach(p => g.deleteProgram(p)); progs.clear(); },
    compile(prog) { if (!progs.has(prog.full)) progs.set(prog.full, compile(prog.full)); return progs.get(prog.full); },
    draw(s) {
      const done = [];
      if (s.eng.srcs.some(x => x.on)) {
        const c = testCard(160, 90, s.time); if (cardTex) g.deleteTexture(cardTex);
        g.activeTexture(g.TEXTURE0); cardTex = texture(160, 90, Uint8Array.from(c.data, v => v * 255));
      }
      g.viewport(0, 0, W, H);
      s.outs.forEach((o, i) => {
        if (o.wipe) { o.wipe = false; bufs[i].forEach(b => { g.bindFramebuffer(g.FRAMEBUFFER, b.f); g.clear(g.COLOR_BUFFER_BIT); }); }
        if (!o.prog) return;
        const p = this.compile(o.prog), U = s.values(o.prog);
        g.useProgram(p); g.uniform1f(uniform(p, 'time'), s.time); g.uniform2f(uniform(p, 'resolution'), W, H);
        o.prog.uniforms.forEach(u => g.uniform1f(uniform(p, u.name), U[u.name]));
        bind(p, o.prog.reads.map(r => [r.name, r instanceof Source ? (r.on ? cardTex : none) : bufs[s.outs.indexOf(r)][0].t]));
        g.bindFramebuffer(g.FRAMEBUFFER, bufs[i][1].f); g.drawArrays(g.TRIANGLES, 0, 3); done.push(i);
      });
      done.forEach(i => bufs[i].reverse());
      const four = s.show === 4, one = four ? 0 : s.show;
      g.useProgram(show); g.uniform1f(uniform(show, 'four'), four ? 1 : 0);
      bind(show, ['a', 'b', 'c', 'd'].map((n, i) => [n, bufs[four ? i : one][0].t]));
      const paint = (f, w, h, flat) => { g.bindFramebuffer(g.FRAMEBUFFER, f); g.viewport(0, 0, w, h); g.uniform2f(uniform(show, 'size'), w, h); g.uniform1f(uniform(show, 'bytes'), flat); g.drawArrays(g.TRIANGLES, 0, 3); };
      paint(eye.f, 32, 18, 1); g.readPixels(0, 0, 32, 18, g.RGBA, g.UNSIGNED_BYTE, bytes);
      paint(null, W, H, 0);
      return { d: bytes, w: 32, h: 18 };
    },
    at(x, y) { const b = new Uint8Array(4); g.bindFramebuffer(g.FRAMEBUFFER, null); g.readPixels(Math.floor(x * W), Math.floor((1 - y) * H - 0.01), 1, 1, g.RGBA, g.UNSIGNED_BYTE, b); return [...b].map(v => v / 255); },
    destroy() { const x = g.getExtension('WEBGL_lose_context'); if (x) x.loseContext(); },
  };
}
/** the same, worked out by engine.js: small, and slower */
function byHand(cv) {
  const small = Object.assign(document.createElement('canvas'), { width: SMALL.w, height: SMALL.h }), g = cv.getContext('2d');
  return {
    clear() {}, compile() {}, destroy() {},
    draw(s) { s.draw(); blit(small, s.pixels()); g.imageSmoothingEnabled = false; g.drawImage(small, 0, 0, W, H); return { d: s.pixels(), w: SMALL.w, h: SMALL.h }; },
    at(x, y) { return [...g.getImageData(x * W, y * H, 1, 1).data].map(v => v / 255); },
  };
}
function blit(cv, d) { const g = cv.getContext('2d'), im = g.createImageData(cv.width, cv.height); for (let i = 0; i < d.length; i++) im.data[i] = i % 4 === 3 ? 255 : d[i] * 255; g.putImageData(im, 0, 0); }

export function hydraBench(el, ww, ctx) {
  const { h } = ww;
  let cv = h('canvas', { class: 'hydra-screen', width: W, height: H });
  let gl = null; try { gl = card(cv); } catch (e) { gl = null; }
  if (!gl) cv = h('canvas', { class: 'hydra-screen', width: W, height: H });
  const dev = gl || byHand(cv);
  const button = h('button', { class: 'hydra-btn', onclick: () => (paused ? play() : pause('paused')) }, 'pause');
  const clock = h('span', { class: 'hydra-num' }, '0.0 s'), spot = h('span', { class: 'hydra-num hydra-spot' }, 'point at the picture');
  const ear = h('select', { class: 'hydra-btn', 'aria-label': 'what the microphone hears', onchange: () => { sound = ear.value; if (sk) sk.sound.change(sound); } }, ...SOUND_NAMES.map(n => h('option', { value: n }, n)));
  const bars = h('div', { class: 'hydra-bars' }), earBox = h('div', { class: 'hydra-row' }, h('span', {}, 'pretend sound'), ear, bars);
  const goal = h('canvas', { class: 'hydra-goal', width: 160, height: 90 }), goalBox = h('div', { class: 'hydra-row' }, goal, h('span', {}, 'the picture to make'));
  const note = h('div', { class: 'hydra-note', role: 'status' }, 'press run');
  el.replaceChildren(h('div', { class: 'hydra-frame' }, cv), h('div', { class: 'hydra-row' }, button, clock, spot), note, earBox, goalBox);

  const calm = globalThis.matchMedia && matchMedia('(prefers-reduced-motion: reduce)').matches;
  const mouse = { x: 0, y: 0 }, meter = new FlashMeter();
  let sk = null, raf = 0, last = 0, paused = false, sound = 'beat', wants = {};
  function pause(why) { paused = true; button.textContent = 'play'; note.textContent = why; }
  function play() { paused = false; button.textContent = 'pause'; note.textContent = running(); meter.clear(); last = 0; cancelAnimationFrame(raf); raf = requestAnimationFrame(frame); }
  const running = () => (gl ? 'playing' : 'playing a small picture: this computer has no WebGL');
  function paint(dt) {
    sk.step(dt, false);
    const p = dev.draw(sk), n = meter.look(p.d, p.w, p.h, sk.clock);
    clock.textContent = sk.time.toFixed(1) + ' s';
    if (!earBox.hidden) bars.replaceChildren(...sk.sound.a.fft.map((v, i) => h('div', { class: 'hydra-bar', title: `a.fft[${i}] = ${v.toFixed(2)}` }, h('i', { style: { height: Math.min(100, v * 50) + '%' } }))));
    if (n > 3) pause('held still: this flashed more than three times in one second, which can hurt people. Slow it down, then run again.');
  }
  function frame(now) {
    if (!sk || paused) return;
    const dt = last ? Math.min(0.1, (now - last) / 1000) : 1 / 60; last = now;
    try { paint(dt); } catch (e) { pause('the picture stopped: ' + e.message); return; }
    raf = requestAnimationFrame(frame);
  }
  cv.addEventListener('pointermove', e => {
    const b = cv.getBoundingClientRect(), x = Math.min(0.999, Math.max(0, (e.clientX - b.left) / b.width)), y = Math.min(0.999, Math.max(0, (e.clientY - b.top) / b.height));
    if (sk) { mouse.x = x * sk.scope.width; mouse.y = y * sk.scope.height; }
    const c = dev.at(x, y); spot.textContent = `x ${x.toFixed(2)}  y ${y.toFixed(2)}  r ${c[0].toFixed(2)}  g ${c[1].toFixed(2)}  b ${c[2].toFixed(2)}`;
  });
  function step(s) {
    wants = s || {}; sound = wants.sound || 'beat'; ear.value = sound; earBox.hidden = !wants.sound; goalBox.hidden = !wants.target;
    if (wants.target) { const t = sketch(wants.target, { w: 160, h: 90, sound }); for (let i = 0; i < 30; i++) t.step(1 / 30, t.remembers || i > 27); blit(goal, t.pixels()); }
  }
  step({});
  return {
    step,
    async run(code, s) {
      if (s) step(s);
      const r = runHydra(code, { sound });
      if (!r.ok) { note.textContent = sk ? 'the picture from before is still playing' : 'nothing to play yet'; return r; }   // as in the real one: a mistake doesn't stop the show
      const next = sketch(code, { ...(gl ? { w: 2, h: 2 } : SMALL), cpu: false, sound, mouse });
      try { next.outs.forEach(o => o.prog && dev.compile(o.prog)); } catch (e) { return { ...r, ok: false, error: e.message }; }
      sk = next; dev.clear(); meter.clear();
      sk.eng.onError = e => { note.textContent = `line ${e.line || '?'}: ${e.error}. The picture from before plays on.`; };
      cancelAnimationFrame(raf); last = 0; paused = false; button.textContent = 'pause';
      try { for (let i = 0; i < 3; i++) paint(1 / 30); } catch (e) { return { ...r, ok: false, error: e.message }; }
      if (paused) return r;
      note.textContent = running() + (cues(code).length > 1 ? ', with parts that start by themselves' : '');
      if (calm) pause('paused, because this computer asks for less motion'); else raf = requestAnimationFrame(frame);
      return r;
    },
    stop() { if (sk && !paused) pause('stopped'); },
    destroy() { cancelAnimationFrame(raf); sk = null; dev.destroy(); },
  };
}
