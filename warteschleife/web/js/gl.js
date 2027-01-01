// Shaders for pictures: one hidden WebGL2 canvas for all of them, copied into the 2D picture. `shader(source)` gives a picture;
// the source has `vec4 pic(vec2 p, vec2 uv)` and may use everything in HEAD. `kit` is a bag of helpers to put in front of a source.
import { artUrl, musicArt } from './sound.js';
const VERT = '#version 300 es\nvoid main(){ vec2 p = vec2((gl_VertexID << 1) & 2, gl_VertexID & 2); gl_Position = vec4(p * 2. - 1., 0, 1); }';
const HEAD = `#version 300 es
precision highp float; precision highp int; precision highp sampler2D;
uniform vec2 R; uniform float T, GO, DT, LOW, MID, HIGH, LEVEL, HIT, GLINT; uniform vec4 FOUR, KICK, WALK; uniform sampler2D BANDS, WAVES, PAL, BEFORE, IMG;
out vec4 o_;
`;
// every picture hears four bands apart: bass brings it closer, low mids bend it (and set its speed, below), high mids walk its colours (tone in kit), highs put light on it
const FOURS = `
vec2 four_(vec2 p){ p *= 1. - .1 * FOUR.x - .07 * KICK.x; return p + (.012 + .045 * FOUR.y) * FOUR.y * sin(p.yx * 2.7 + WALK.y * vec2(2.1, 1.7)); }
vec3 glint_(vec3 c){ vec3 q = fract(vec3(floor(gl_FragCoord.xy / 3.).xyx + floor(WALK.w * 30.)) * .1031); q += dot(q, q.yzx + 33.33); float n = fract((q.x + q.y) * q.z), l = max(c.r, max(c.g, c.b)); return c * (1. + GLINT * (.3 * KICK.w + 2.2 * smoothstep(.97 - .1 * FOUR.w, 1., n) * FOUR.w * smoothstep(.12, .6, l))); }
`;
const FOOT = FOURS + 'void main(){ vec2 uv = gl_FragCoord.xy / R; vec4 c = pic(four_((gl_FragCoord.xy * 2. - R) / R.y), uv); c.rgb = glint_(c.rgb); o_ = mix(vec4(0), clamp(c, -8., 8.), equal(c, c)); }';   // a NaN would spread through the feedback
/** band(0..1), wave(-1..1), tone(x) endless walk through the palette, shade(f, light), turn(a), hash, noise, fbm, fold(p, n) mirror sectors, art(uv) mirrored cover, soft(c) keeps bright colours from turning white */
export const kit = `
float band(float f){ return texture(BANDS, vec2(clamp(f, 0., 1.), .5)).r; }
float wave(float x, float side){ return texture(WAVES, vec2(x * .5 + .5, side)).r; }
vec3 pal(float x){ return texture(PAL, vec2(clamp(x, .002, .998), .5)).rgb; }
vec3 tone(float x){ x += .3 * WALK.z + .25 * KICK.z; return pal(.22 + .7 * abs(fract(x * .5) * 2. - 1.)); }
vec3 shade(float x, float e){ vec3 c = tone(x); return mix(c * e * 1.25, vec3(1), smoothstep(.75, 1.5, e) * .8); }
mat2 turn(float a){ float c = cos(a), s = sin(a); return mat2(c, s, -s, c); }
float hash(vec2 p){ vec3 q = fract(vec3(p.xyx) * .1031); q += dot(q, q.yzx + 33.33); return fract((q.x + q.y) * q.z); }
float noise(vec2 p){ vec2 i = floor(p), f = fract(p); f *= f * (3. - 2. * f); return mix(mix(hash(i), hash(i + vec2(1, 0)), f.x), mix(hash(i + vec2(0, 1)), hash(i + 1.), f.x), f.y); }
float fbm(vec2 p){ float a = 0., w = .5; for (int i = 0; i < 4; i++){ a += w * noise(p); p = mat2(1.6, 1.2, -1.2, 1.6) * p; w *= .5; } return a; }
vec2 fold(vec2 p, float n){ float s = 3.14159265 / n, a = atan(p.x, p.y); a = abs(mod(a + s, 2. * s) - s); return length(p) * vec2(sin(a), cos(a)); }
vec3 art(vec2 u){ return texture(IMG, abs(mod(u + 1., 2.) - 1.)).rgb; }
vec3 soft(vec3 c){ float m = max(max(c.r, c.g), max(c.b, 1e-4)); return c * (1. - exp(-m * 1.6)) / m; }
float lum(vec3 c){ return dot(c, vec3(.3, .59, .11)); }
`;

let gl = null, C = null, age = 0, lost = false, T = {}, float16 = true;
const pool = [];   // feedback textures of the pictures that ran lately
function begin() {
  if (C) return gl && !lost;
  C = document.createElement('canvas'); C.width = C.height = 16;
  C.addEventListener('webglcontextlost', (e) => { e.preventDefault(); lost = true; }); C.addEventListener('webglcontextrestored', () => { lost = false; setup(); });
  gl = C.getContext('webgl2', { alpha: false, antialias: false, depth: false, powerPreference: 'high-performance' }); if (gl) setup(); return !!gl;
}
function setup() {
  age++; pool.length = 0; T = {}; float16 = !!(gl.getExtension('EXT_color_buffer_float') || gl.getExtension('EXT_color_buffer_half_float'));
  gl.bindVertexArray(gl.createVertexArray()); gl.pixelStorei(gl.UNPACK_ALIGNMENT, 1); copy = build(HEAD + 'vec4 pic(vec2 p, vec2 uv){ return texture(BEFORE, uv); }' + FOOT.replace('clamp(c, -8., 8.)', 'c'));
}
let copy = null;
function build(src) {
  const p = gl.createProgram(), of = (kind, s) => { const x = gl.createShader(kind); gl.shaderSource(x, s); gl.compileShader(x); gl.attachShader(p, x); return x; };
  const v = of(gl.VERTEX_SHADER, VERT), f = of(gl.FRAGMENT_SHADER, src); gl.linkProgram(p); const ok = gl.getProgramParameter(p, gl.LINK_STATUS), error = ok ? '' : gl.getShaderInfoLog(f) || gl.getProgramInfoLog(p) || 'the shader does not link'; gl.deleteShader(v); gl.deleteShader(f);
  const u = {}; if (ok) for (let i = gl.getProgramParameter(p, gl.ACTIVE_UNIFORMS) - 1; i >= 0; i--) { const a = gl.getActiveUniform(p, i); u[a.name.replace('[0]', '')] = { at: gl.getUniformLocation(p, a.name), type: a.type, size: a.size }; }
  return { p, u, error };
}
function texture(wrap = gl.CLAMP_TO_EDGE) { const t = gl.createTexture(); gl.bindTexture(gl.TEXTURE_2D, t); for (const [k, x] of [[gl.TEXTURE_MIN_FILTER, gl.LINEAR], [gl.TEXTURE_MAG_FILTER, gl.LINEAR], [gl.TEXTURE_WRAP_S, wrap], [gl.TEXTURE_WRAP_T, wrap]]) gl.texParameteri(gl.TEXTURE_2D, k, x); return t; }
function target(w, h) {
  const now = performance.now(); for (let i = pool.length - 1; i >= 0; i--) if (now - pool[i].used > 4000) { const x = pool.splice(i, 1)[0]; gl.deleteTexture(x.tex); gl.deleteFramebuffer(x.fb); }
  const tex = texture(), fb = gl.createFramebuffer(); float16 ? gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA16F, w, h, 0, gl.RGBA, gl.HALF_FLOAT, null) : gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, w, h, 0, gl.RGBA, gl.UNSIGNED_BYTE, null);
  gl.bindFramebuffer(gl.FRAMEBUFFER, fb); gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, tex, 0); gl.clearColor(0, 0, 0, 0); gl.clear(gl.COLOR_BUFFER_BIT); const x = { tex, fb, w, h, age, used: now }; pool.push(x); return x;
}
const alive = (x) => x && x.age === age && pool.includes(x);

// ---- the cover of the song, 512 square, or a pattern in the palette's colours when it has none
let coverOf = null, coverImg = null, coverNo = 0, blank = null, blankPal = null;
export function cover(v) {
  const path = v.song?.path || ''; if (path !== coverOf) { coverOf = path; if (!path) { coverImg = null; coverNo++; } else { const i = new Image(); i.onload = () => { if (coverOf !== path) return; const c = document.createElement('canvas'), k = Math.min(i.naturalWidth, i.naturalHeight); c.width = c.height = 512; c.getContext('2d').drawImage(i, (i.naturalWidth - k) / 2, (i.naturalHeight - k) / 2, k, k, 0, 0, 512, 512); coverImg = c; coverNo++; }; const s = v.song, none = () => { if (coverOf === path) { coverImg = null; coverNo++; } }; i.onerror = () => { i.onerror = none; musicArt(s).then((ok) => (ok ? (i.src = artUrl(s) + '&music') : none())); }; i.src = artUrl(s); } }
  if (coverImg) return coverImg; if (blank && blankPal === v.table) return blank;
  blank ||= Object.assign(document.createElement('canvas'), { width: 512, height: 512 }); blankPal = v.table; coverNo++; const g = blank.getContext('2d');
  for (let i = 0; i < 16; i++) { const a = i * 16; g.fillStyle = v.table[i % 6][6 + (i * 7) % 24].css; g.fillRect(a, a, 512 - a * 2, 512 - a * 2); } return blank;
}

// ---- what every shader gets: bands, waves, palette, cover
const two = new Float32Array(512); let fedAt = -1, palOf = null, imgNo = -1;
const unit = (n, t) => { gl.activeTexture(gl.TEXTURE0 + n); gl.bindTexture(gl.TEXTURE_2D, t); };
function data(v) {
  const now = performance.now(); if (!T.b) { T.b = texture(); T.w = texture(); T.p = texture(); T.i = texture(); fedAt = -1; palOf = null; imgNo = -1; }
  if (now !== fedAt) { fedAt = now; unit(0, T.b); gl.texImage2D(gl.TEXTURE_2D, 0, gl.R16F, 96, 1, 0, gl.RED, gl.FLOAT, v.b); two.set(v.wl); two.set(v.wr, 256); unit(1, T.w); gl.texImage2D(gl.TEXTURE_2D, 0, gl.R16F, 256, 2, 0, gl.RED, gl.FLOAT, two); }
  if (palOf !== v.table) { palOf = v.table; unit(2, T.p); gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, 256, 1, 0, gl.RGBA, gl.UNSIGNED_BYTE, v.strip()); }
  const c = cover(v); if (imgNo !== coverNo) { imgNo = coverNo; unit(4, T.i); send(c); }
  unit(0, T.b); unit(1, T.w); unit(2, T.p); unit(4, T.i);
}
function send(c) { gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, true); gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, c); gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false); }
const fours = (v, U, calm) => { put(U.FOUR, v.four.map((x) => x * calm)); put(U.KICK, v.kick.map((x) => x * calm)); put(U.WALK, v.walk); };
const put = (u, x) => { if (!u) return; if (typeof x === 'number') u.type === gl.INT || u.type === gl.BOOL ? gl.uniform1i(u.at, x) : gl.uniform1f(u.at, x); else if (u.size > 1) gl.uniform1fv(u.at, x); else gl[`uniform${x.length}f`](u.at, ...x); };

/** a picture from the source of a fragment shader. opts.px: most pixels it may compute (default 1.7 million).
 *  called with (v, s, ctx, uniforms): numbers, lists of numbers, and images, canvases or videos for your own sampler2D's.
 *  with v.direct it stays on the graphics card, as v.tex, for a morph.
 *  `.error()` compiles now and returns what is wrong, or ''. `.free()` when the source is thrown away. */
export function shader(src, opts = {}) {
  const loop = /\bBEFORE\b/.test(src); let prog = null, made = 0, scale = 1, slow = 0, good = 0, raised = -1e9, last = 0, tries = 0, told = false; const own = new Map();
  const ready = () => { if (!begin()) return null; if (made !== age) { prog = build(HEAD + src + (opts.flat ? FOOT.replace('pic(four_((gl_FragCoord.xy * 2. - R) / R.y), uv)', 'pic((gl_FragCoord.xy * 2. - R) / R.y, uv)') : FOOT)); made = age; own.clear(); told = false; } return prog; };
  const run = (v, s, ctx, uniforms) => {
    const P = ready(); if (!P) return lost ? undefined : note(v, 'this picture needs WebGL 2'); if (P.error) { if (!told) console.error('shader', P.error); told = true; return note(v, 'this picture has a mistake in its shader'); }
    // too slow for two thirds of a second: fewer pixels; fine for ten seconds: a few more, but not again and again
    const now = performance.now(), gap = now - last; last = now;
    if (gap < 200) { if (gap > 24) { good = 0; if (++slow > 28 && scale > .4) { if (now - raised < 4000) tries += 2; scale *= .82; slow = 0; } } else { slow = Math.max(0, slow - .5); if (scale < 1 && tries < 4 && (good += gap) > 1e4) { scale = Math.min(1, scale * 1.12); raised = now; tries++; good = 0; } } }
    const k = Math.min(1, Math.sqrt((opts.px || 1.7e6) / (v.w * v.h))) * scale * (v.isCalm ? .8 : 1), w = Math.max(2, Math.round(v.w * k)), h = Math.max(2, Math.round(v.h * k));
    if (C.width < w || C.height < h || C.width > w * 3) { C.width = Math.max(w, C.width > w * 3 ? 0 : C.width); C.height = Math.max(h, C.height > h * 3 ? 0 : C.height); }
    const calm = v.isCalm ? .3 : 1; s.T = (s.T || 0) + (v.rest ? 0 : v.dt * calm); s.GO = (s.GO || 0) + (v.rest ? 0 : v.dt * calm * (.2 + v.four[1] * 1.7 + v.kick[0] * 1.2));
    gl.disable(gl.BLEND); data(v); let A = null, B = null;
    if (loop) {
      A = s.now; B = s.then; if (!alive(A) || !alive(B)) { A = target(w, h); B = target(w, h); }
      if (A.w !== w || A.h !== h) { const old = A; A = target(w, h); B = target(w, h); gl.useProgram(copy.p); draw(A.fb, w, h, copy, old.tex); }
      A.used = B.used = now;
    }
    gl.useProgram(P.p); const U = P.u; for (const [n, x] of [['T', s.T], ['GO', s.GO], ['DT', v.dt * calm], ['LOW', v.low], ['MID', v.mid], ['HIGH', v.high], ['LEVEL', v.level], ['HIT', v.isCalm ? v.hit * .4 : v.hit], ['GLINT', loop || v.direct ? 0 : 1]]) put(U[n], x || 0);
    fours(v, U, calm);
    for (const [n, i] of [['BANDS', 0], ['WAVES', 1], ['PAL', 2], ['IMG', 4]]) if (U[n]) gl.uniform1i(U[n].at, i);
    let n = 5; for (const [name, x] of Object.entries(uniforms || {})) { const u = U[name]; if (!u) continue; if (u.type !== gl.SAMPLER_2D) { put(u, x); continue; } if (!own.has(name)) own.set(name, texture()); unit(n, own.get(name)); if (x.tex) unit(n, x.tex); else if (x.still) {} else if (!(x instanceof HTMLVideoElement) || x.readyState > 1) send(x); gl.uniform1i(u.at, n++); }
    if (v.direct) { let to = B; if (loop) { s.now = B; s.then = A; } else { to = s.out; if (!alive(to) || to.w !== w || to.h !== h) to = s.out = target(w, h); to.used = now; } draw(to.fb, w, h, P, A?.tex); v.tex = to.tex; return; }
    if (loop) { draw(B.fb, w, h, P, A.tex); s.now = B; s.then = A; gl.useProgram(copy.p); gl.uniform1f(copy.u.GLINT.at, 1); fours(v, copy.u, calm); draw(null, w, h, copy, B.tex); gl.uniform1f(copy.u.GLINT.at, 0); } else draw(null, w, h, P);
    ctx.save(); ctx.setTransform(1, 0, 0, 1, 0, 0); ctx.globalAlpha = 1; ctx.imageSmoothingEnabled = true; ctx.drawImage(C, 0, C.height - h, w, h, 0, 0, v.w, v.h); ctx.restore(); run.scale = k;
  };
  run.error = () => ready() ? prog.error : 'WebGL 2 is not available'; run.free = () => { if (prog && made === age && gl) { gl.deleteProgram(prog.p); own.forEach((t) => gl.deleteTexture(t)); } prog = null; made = 0; own.clear(); };
  return run;
}
function draw(fb, w, h, P, before) { gl.bindFramebuffer(gl.FRAMEBUFFER, fb); gl.viewport(0, 0, w, h); if (before) unit(3, before); if (P.u.BEFORE) gl.uniform1i(P.u.BEFORE.at, 3); gl.uniform2f(P.u.R?.at ?? null, w, h); gl.drawArrays(gl.TRIANGLES, 0, 3); }
function note(v, t) { v.clear(); v.text(t, v.w / 2, v.h / 2, undefined, 'center', 12); }
/** waits until the graphics card is done: for measuring only */
export const wait = () => { if (gl && !lost) gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, new Uint8Array(4)); };
/** for tests: lose or bring back the context */
export const lose = (back) => { const x = lose.x ||= gl.getExtension('WEBGL_lose_context'); back ? x.restoreContext() : x.loseContext(); };
