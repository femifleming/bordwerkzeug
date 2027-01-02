// The words as pictures. Words are material here, not captions: ink pressed into ground, echoes in a room, contour lines, glass.
// words(v) and the faces come from pics-lyrics.js. Nothing here keeps or logs words.
import { register } from './visuals.js';
import { shader, kit } from './gl.js';
import { words, face, big, fit, start, quiet, beneath } from './pics-lyrics.js';
import { sandbox } from './pics-sand.js';
const G = 'lyrics', add = (name, info, draw) => register(name, info, draw, G);
/** the words in rows of about the same length */
const rowsOf = (list, per) => { const rows = []; for (const x of list) { const l = rows.at(-1); if (l && l.join(' ').length + x.length < per) l.push(x); else rows.push([x]); } return rows; };

// ---- the words as light for a shader: red the line, green the word being sung, blue the line blurred (a height to stand on)
const STILL = { still: true };
function inked(v, s, w) {
  const W = 640, H = Math.max(160, Math.min(640, Math.round((W * v.h) / Math.max(1, v.w)))), key = `${w.key}|${w.shown}|${H}`;
  if (s.wkey !== key) { if (s.lkey !== w.key) { s.lkey = w.key; s.lage = 0; s.ln = (s.ln || 0) + 1; } s.wkey = key; s.age = 0; } else { s.age += v.dt; s.lage += v.dt; }
  s.frames = (s.frames || 0) + 1; if (s.drawn === key && s.frames % 60) return STILL;   // now and then again, in case the card lost it
  const c = (s.ink ||= document.createElement('canvas')); if (c.width !== W || c.height !== H) { c.width = W; c.height = H; }
  const g = c.getContext('2d'); s.drawn = key; g.globalCompositeOperation = 'source-over'; g.filter = 'none'; g.fillStyle = '#000'; g.fillRect(0, 0, W, H);
  const f = face(w.key), rows = rowsOf(w.words, 16), each = Math.min(H * 0.3, (H * 0.8) / Math.max(1, rows.length)); g.textBaseline = 'middle'; g.textAlign = 'left';
  const lay = rows.map((r, k) => { const text = big(r.join(' '), f), size = fit(g, text, W * 0.86, each * 0.9, f); return { r, text, size, x: (W - g.measureText(text).width) / 2, y: H / 2 + (k - (rows.length - 1) / 2) * each }; });
  const put = (col) => { g.fillStyle = col; for (const l of lay) { g.font = `700 ${l.size}px ${f}`; g.fillText(l.text, l.x, l.y); } };
  g.globalCompositeOperation = 'lighter'; g.filter = `blur(${Math.round(H * 0.03)}px)`; put('#00f'); g.filter = 'none'; put('#f00');
  let n = w.shown - 1; for (const l of lay) { if (n >= 0 && n < l.r.length) { g.font = `700 ${l.size}px ${f}`; const before = n ? big(l.r.slice(0, n).join(' ') + ' ', f) : ''; g.fillStyle = '#0f0'; g.fillText(big(l.r[n], f), l.x + g.measureText(before).width, l.y); } n -= l.r.length; }
  return c;
}
const INK = `
uniform sampler2D WORD; uniform float AGE, LAGE, LN, SEED;
vec2 at(vec2 p){ return vec2(p.x * R.y / R.x, p.y) * .5 + .5; }
vec3 ink(vec2 u){ return texture(WORD, u).rgb; }
float sung(){ return exp(-AGE * 2.2); }
`;
/** a shader picture of the words; more(v, s) gives its own uniforms */
const sung = (name, info, src, more = () => ({}), lead = 0.06) => {
  const sh = shader(kit + INK + src), f = (v, s, ctx) => { const w = words(v, lead); s.seed ??= Math.random(); sh(v, s, ctx, { WORD: inked(v, s, w), AGE: s.age, LAGE: s.lage, LN: s.ln, SEED: s.seed, ...more(v, s) }); quiet(v, ctx, w); };
  f.error = sh.error; f.free = sh.free; add(name, info, f);
};

// a room that keeps every word: each one is sung into the middle and falls away inside, mirrored, in a tail like a reverb
sung('word tunnel', 'each word is sung into a room and falls away inside it, mirrored, like the tail of a reverb', `
vec4 pic(vec2 p, vec2 uv){
  vec2 b = turn(.004 * sin(T * .17 + SEED * 6.) + .012 * FOUR.y) * p * (1.012 + .02 * KICK.x), e = vec2(1.5 / R.y, 0);
  vec3 o = (texture(BEFORE, at(b + e)).rgb + texture(BEFORE, at(b - e)).rgb + texture(BEFORE, at(b + e.yx)).rgb + texture(BEFORE, at(b - e.yx)).rgb) * (.2445 - .004 * HIGH);
  vec3 a = ink(at(p * .92)), z = ink(at(vec2(-p.x, p.y) * .92)), m = max(a, z);   // the line and its mirror, one glyph
  float stamp = m.g * (.04 + .5 * sung()) + m.r * .012 + (m.b - m.r) * .02 * LOW;   // halo hums with the bass
  o = min(o, vec3(1.1));   // keep the tail from burning white
  return vec4(o + tone(length(p) * .35 + LN * .19 + T * .02) * stamp * (1. + .6 * KICK.x), 1);
}`);

// pieces of the letters in mirrors: a small window wanders over the line, its edges light up on the beat, everything leaves trails
sung('word kaleidoscope', 'splinters of the letters in turning mirrors; their edges light up with the beat and leave trails', `
vec4 pic(vec2 p, vec2 uv){
  float n = 3. + floor(fract(SEED * 7.) * 4.);
  vec2 q = fold(turn(T * .035 + SEED * 6.2832) * p, n);
  vec2 u = vec2(.5 + .3 * sin(T * .021 + SEED * 9.), .5 + .16 * sin(T * .017 + SEED * 4.)) + q * (.3 + .06 * sin(T * .05)) * vec2(R.y / R.x, 1.), d = vec2(1.3 / 640., 0);
  vec3 i = ink(u); float edge = abs(ink(u + d).r - ink(u - d).r) + abs(ink(u + d.yx * 1.6).r - ink(u - d.yx * 1.6).r);
  vec3 o = texture(BEFORE, at(turn(-.005) * p * .996)).rgb * .86;
  return vec4(o + tone(length(q) * .5 - T * .03 + LN * .21) * (edge * (.16 + .6 * KICK.x) + i.r * .01 + i.g * sung() * .2), 1);
}`);

// the line as ground seen from above: it rises out of the terrain, contour lines like a site plan, rings of the sound cross them
sung('word wave', 'the line rises out of the ground as a hill; contour lines like a site plan, crossed by rings of the sound', `
vec4 pic(vec2 p, vec2 uv){
  vec4 last = texture(BEFORE, uv);
  float want = ink(uv).b * 1.1 + ink(uv).g * .08 * sung() + .35 * fbm(p * 1.2 + SEED * 9. + T * .015);
  float h = mix(last.a, want, min(1., DT * 1.4));
  float ring = .016 * sin(length(p) * 14. - T * 2.) * (.3 + LOW) + .02 * wave(p.x * R.y / R.x, .25) * (.4 + MID);
  float z = (h + ring) * 16., idx = floor(z + .5), f = abs(fract(z + .5) - .5) / max(1e-4, fwidth(z)), line = 1. - smoothstep(.4, 1.5, f), major = mod(idx, 5.) < .5 ? 1. : .4;
  vec2 gr = vec2(dFdx(h), dFdy(h)) * R.y; float lit = max(0., dot(normalize(vec3(-gr * 2., 1.)), normalize(vec3(cos(T * .1), sin(T * .1), .8))));
  vec3 c = tone(idx * .045 + LN * .2) * line * major * (.7 + .5 * HIGH + .4 * KICK.x) + tone(.5 + h * .6) * .1 * lit * h;
  return vec4(max(c, last.rgb * (.86 - .04 * HIGH)), h);
}`);

// rammed earth: the line is read through a slit that moves up and down its letters, pressed down layer on layer; the bass breaks the layers
sung('word wall', 'the line pressed into layers like rammed earth, read through a moving slit; hard bass breaks the layers', `
uniform float SHIFT, QUAKE, FAULT, FRESH;
vec4 pic(vec2 p, vec2 uv){
  if (FRESH > 0.) { float y = uv.y * 26. + .8 * fbm(vec2(uv.x * 2., uv.y * 9.) + SEED * 5.), g = hash(gl_FragCoord.xy); return vec4(tone(floor(y) * .137 + SEED) * (.1 + .22 * noise(vec2(floor(y) * 3.1, uv.x * 4.))) * (.7 + .6 * g) * (.4 + .6 * uv.y), 1); }   // the ground that was there before the song
  ivec2 c = ivec2(gl_FragCoord.xy), top = ivec2(R) - 1; int sh = int(SHIFT);
  if (c.y < top.y - sh) {   // all below the top moves down by whole pixels, so the layers stay sharp
    int dx = QUAKE > 0. && abs(uv.y - FAULT) < .09 && uv.x + .05 * sin(uv.y * 31. + FAULT * 9.) > .5 ? int(QUAKE) : 0;
    vec4 b = texelFetch(BEFORE, clamp(c + ivec2(dx, sh), ivec2(0), top), 0);
    return vec4(b.rgb * (1. - .0002 * (1. - uv.y)), 1);
  }
  vec2 u = vec2(.06 + .88 * abs(fract(uv.x * .6 + T * .003 + SEED) * 2. - 1.), .14 + .72 * (.5 + .5 * sin(T * (4. + 2. * sin(T * .13)) + SEED * 6.)));
  vec3 i = ink(u); float grain = hash(gl_FragCoord.xy + floor(T * 60.)), m = (i.r * .5 + i.g * (.3 + 1.1 * sung())) * (.55 + .45 * noise(vec2(uv.x * 3., T * .7)));
  return vec4(tone(LN * .173 + .08 * grain) * m * (.9 + .7 * grain) + tone(.9 + LN * .173) * .03 * (.5 + grain) * (.4 + LEVEL), 1);
}`, (v, s) => {
  const calm = v.isCalm ? 0.3 : 1; s.acc = (s.acc || 0) + (v.rest ? 0 : v.dt * calm * (20 + 40 * v.level)); const SHIFT = Math.min(8, Math.floor(s.acc)); s.acc -= SHIFT;
  const now = v.hit > 0.7 && v.low > 0.6 && !(s.was > 0.7); s.was = v.hit; if (now && !v.isCalm) s.fault = 0.15 + Math.random() * 0.6;
  const FRESH = s.fresh ? 0 : 1; s.fresh = true; return { FRESH, SHIFT, QUAKE: now && !v.isCalm ? 2 + Math.round(Math.random() * 8) : 0, FAULT: s.fault || 0.5 };
});

// the words are thick glass over another picture: it bends through them and splits into its colours at their edges
const under = shader(kit + INK + `
uniform sampler2D UNDER;
vec4 pic(vec2 p, vec2 uv){
  vec2 e = vec2(1.5 / 640., 0); vec3 i = ink(uv);
  vec2 g = vec2(ink(uv + e).b - ink(uv - e).b, ink(uv + e.yx * 1.6).b - ink(uv - e.yx * 1.6).b);
  float k = .22 + .15 * LOW + .25 * sung() * i.g;
  vec3 c = vec3(texture(UNDER, uv - g * k).r, texture(UNDER, uv - g * k * 1.2).g, texture(UNDER, uv - g * k * 1.45).b);
  c += pal(.95) * pow(max(0., dot(normalize(vec3(-g * 24., 1.)), normalize(vec3(.4, .6, .7)))), 40.) * .5 * i.b;
  return vec4(c * (1. - .2 * i.r), 1);
}`);
const over = (v, s, ctx) => {
  const w = words(v), u = beneath(v, s), W = 1280, H = Math.max(2, Math.round((W * v.h) / Math.max(1, v.w)));
  const c = (s.small ||= document.createElement('canvas')); if (c.width !== W || c.height !== H) { c.width = W; c.height = H; } c.getContext('2d').drawImage(u, 0, 0, W, H);
  s.seed ??= Math.random(); under(v, s, ctx, { WORD: inked(v, s, w), UNDER: c, AGE: s.age, LAGE: s.lage, LN: s.ln, SEED: s.seed }); quiet(v, ctx, w);
};
over.error = under.error; over.free = under.free; add('words over', 'the words are thick glass over another picture, which bends through them', over);

add('word sand', 'each word is sand: it stands while it is sung, then it runs down onto the heap', (v, s, ctx) => {
  const w = words(v, .1), H = 240, W = Math.min(640, Math.round(H * v.w / v.h));
  if (!s.box || s.W !== W) { s.W = W; s.box = sandbox(W, H); s.box.open(); s.c = Object.assign(document.createElement('canvas'), { width: W, height: H }); s.g = s.c.getContext('2d', { willReadFrequently: true }); s.o = Object.assign(document.createElement('canvas'), { width: W, height: H }); s.og = s.o.getContext('2d', { alpha: false }); s.img = s.og.createImageData(W, H); s.px = new Uint32Array(s.img.data.buffer); s.left = 0; }
  const key = w.key + w.shown; if (s.key !== key && w.shown) {
    s.key = key; const word = w.words[w.shown - 1], f = face(w.key), g = s.g; g.clearRect(0, 0, W, H); start(g); fit(g, big(word, f), W * .8, H * .34, f); g.fillStyle = v.col(((s.no = (s.no || 0) + 1) * .381) % 1, 1); g.fillText(big(word, f), W / 2, H * .24);
    const d = new Uint32Array(g.getImageData(0, 0, W, H).data.buffer), heavy = 40 + (s.no * 67) % 200; if (s.ink) for (let i = 0; i < d.length; i++) if (s.ink[i] && !s.box.c[i]) s.box.c[i] = s.ink[i];   // the word before lets go
    s.ink = d.map((p) => (p >>> 24 > 120 ? ((heavy << 24) | (p & 0xffffff)) >>> 0 : 0));
  }
  if (!v.rest) { s.left = Math.min(3, s.left + v.dt * (v.isCalm ? 20 : 60)); const now = v.hit > .6 && !(s.was > .6); s.was = v.hit; for (; s.left >= 1; s.left--) s.box.step(v.level, v.low, v.hit, now && s.left < 2); }
  const { c, px, pc } = s.box, p = s.px; for (let i = 0; i < p.length; i++) p[i] = (c[i] || s.ink?.[i] || 0) | 0xff000000; for (let k = 0; k < s.box.flying; k++) { const x = px[k * 4] | 0, y = Math.floor(px[k * 4 + 1]); if (y >= 0 && y < H && x >= 0 && x < W) p[y * W + x] = pc[k] | 0xff000000; }
  s.og.putImageData(s.img, 0, 0); v.clear(); ctx.imageSmoothingEnabled = false; ctx.drawImage(s.o, 0, 0, v.w, v.h); ctx.imageSmoothingEnabled = true; quiet(v, ctx, w);
});
