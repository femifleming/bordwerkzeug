// Liquid, organic pictures that never hold a shape, and video feedback: a camera that looks at its own screen.
import { register } from './visuals.js';
import { shader, kit } from './gl.js';
const seeded = (sh) => { const f = (v, s, ctx) => sh(v, s, ctx, { SEED: s.seed ??= Math.random() }); f.error = sh.error; f.free = sh.free; return f; };
const add = (name, info, src, opts, group = 'liquid') => register(name, info, seeded(shader(kit + LIQ + src, opts)), group);

// melt: sines that bend each other, the folds of a poured liquid. skin: one layer of it, closed cells with a thin bright rim; a is how much it covers
const LIQ = `
uniform float SEED;
vec2 melt(vec2 q, float t, float k){ for (float i = 1.; i < 6.; i++){ q += k / i * vec2(sin(i * 1.6 * q.y + t + i * 2.1 + SEED * 9.), cos(i * 1.4 * q.x - t * .8 + i * 1.3)); q = turn(.5) * q; } return q; }
float smin(float a, float b, float k){ float h = max(k - abs(a - b), 0.) / k; return min(a, b) - h * h * k * .25; }
vec4 skin(vec2 q, float t, float n, float z){
  vec2 w = melt(q + z * 3.7, t, .55 + .12 * LOW); float h = fbm(w * .8 + z) * n + .35 * sin(w.x + w.y * .6), k = floor(h), f = h - k, id = hash(vec2(k, z * 7.));
  float wide = fwidth(h) + 1e-4, rim = exp(-min(f, 1. - f) / (wide * 1.6 + .012)), roll = sin(f * 3.14159), gloss = pow(max(0., sin(f * 6.3 + w.x * 1.3 + id * 6.)), 6.);
  vec3 c = tone(id * 1.7 + f * .35 + T * .012 + z * .2) * (.1 + .75 * roll * roll * (.45 + .9 * band(id))) + tone(id + .5) * gloss * (.25 + .5 * MID) + pal(.93) * rim * (.28 + .4 * HIGH + .5 * HIT);
  return vec4(c, smoothstep(.32, .36, fbm(w * .55 + 9. * z + 4.)));
}
`;

add('chrome folds', 'poured metal and skin in layers that slide under each other, with a thin bright edge on every fold.', `
vec4 pic(vec2 p, vec2 uv){
  vec2 q = vec2(sqrt(p.x * p.x + .0004), p.y); float t = GO * .16 + SEED * 40.; q *= 1. - .04 * HIT; q.y += .1 * sin(T * .07);
  vec4 a = skin(q * .8, t * .6, 5., 1.), b = skin(turn(.6) * q * 1.15, t, 6., 2.), d = skin(turn(-.9) * q * 1.7 + a.xy * .3, t * 1.4, 5., 3.);
  vec3 c = a.rgb * .7; c = mix(c, b.rgb, b.a); c = mix(c, d.rgb, d.a * smoothstep(.25, .6, fbm(q * 1.4 - t * .3 + 5.)));
  c *= 1.15 - .3 * length(p) * .6; return vec4(soft(c * (.85 + .5 * LEVEL)), 1);
}`, { px: 7e5 });

add('ink moth', 'ink folded once in paper: wings, eyes and veins that keep growing out of the middle.', `
vec4 pic(vec2 p, vec2 uv){
  vec2 q = vec2(abs(p.x), p.y); float t = GO * .13 + SEED * 30.; vec2 w = melt(vec2(q.x * 1.3 - t * .5, q.y * 1.5), t, .5);
  float body = .95 + .35 * LOW - length(q * vec2(.72, 1.)) + .55 * (fbm(w * 1.3) - .5) + .12 * sin(atan(q.y, q.x) * 5. + t * 2.); float h = body * 7. + fbm(w * 2.4 + t) * 3.;
  float f = fract(h), wd = fwidth(h) * 1.5 + .02, vein = smoothstep(wd, 0., min(f, 1. - f)), in_ = smoothstep(-.03, .03, body);
  vec2 dir = (vec2(fbm(w + 3.), fbm(w + 8.)) - .5) * .02; dir.x *= sign(p.x); vec3 o = texture(BEFORE, (uv - .5) * (.992 - .012 * LOW) + .5 + dir).rgb;
  vec3 c = tone(floor(h) * .13 + f * .2 + T * .02) * in_ * (.12 + .8 * f * (.4 + band(fract(floor(h) * .09)))) + pal(.95) * vein * in_ * (.25 + .7 * HIT + .4 * HIGH);
  vec2 e = q - vec2(.42 + .05 * sin(t), .2); float r = length(e) + .06 * (fbm(w * 2.) - .5); c = mix(c, tone(r * 5. - GO * .4) * (.5 + MID), smoothstep(.2, .17, r)); c = mix(c, vec3(0), smoothstep(.07 + .05 * LOW, .05 + .05 * LOW, r)); c += pal(.97) * smoothstep(.02, .0, abs(r - .185));
  return vec4(max(soft(c), o * (.955 - .02 * HIGH) * (1. - .5 * in_)), 1);
}`, { px: 8e5 });

// each frame is sharpened and softened again: spots and stripes grow by themselves, as on a fish; the sound pushes them
add('marrow', 'a skin that grows its own pattern, cell by cell; the sound feeds it and the bass tears it open.', `
float B(vec2 u){ return texture(BEFORE, abs(mod(u + 1., 2.) - 1.)).a; }
vec4 pic(vec2 p, vec2 uv){
  vec2 q = vec2(abs(p.x), p.y), e = vec2(R.y / R.x, 1.) * (.0045 + .0035 * noise(q * 2. + T * .05)), m = vec2(abs(uv.x - .5) + .5, uv.y), fl = (vec2(noise(q * 2.5 + GO * .1), noise(q * 2.5 + 20. - GO * .1)) - .5) * .006;
  m = (m - .5) * (.997 - .006 * LOW) + .5 + fl; float a = 0., b = 0.; for (int i = 0; i < 8; i++){ float g = float(i) * .7853982; vec2 d = vec2(cos(g), sin(g)) * e; a += B(m + d); b += B(m + d * 2.6); } a = (a + B(m)) / 9.; b /= 8.;
  float x = a + (a - b) * 3.1 + (.5 - b) * .06; x += (noise(q * 9. + T) - .5) * .02 + HIT * .5 * smoothstep(.09, .0, abs(length(q) - fract(T * .23) * 1.7)) * (hash(floor(q * 30.)) - .3); if (T < .3) x = noise(q * 16. + SEED * 90.); x = clamp(x, 0., 1.);
  float gx = B(m + vec2(e.x, 0)) - B(m - vec2(e.x, 0)), gy = B(m + vec2(0, e.y)) - B(m - vec2(0, e.y)); vec3 n = normalize(vec3(-gx, -gy, .55)); float li = max(0., dot(n, normalize(vec3(.3, .7, .6)))), sp = pow(li, 24.);
  float big = fbm(q * 1.3 + GO * .06), bn = band(fract(big * 1.6)); vec3 c = mix(tone(big * 1.4 + T * .01) * .12, tone(big * 1.4 + .35 + .3 * x) * (.35 + .9 * bn), smoothstep(.3, .7, x)) * (.35 + li) + pal(.97) * sp * (.35 + HIT);
  return vec4(soft(c), x);
}`, { px: 7e5 });

add('anemone', 'arms of glass around a mouth; every fold of the mirror breathes on its own band.', `
vec4 pic(vec2 p, vec2 uv){
  float n = 3. + floor(SEED * 5.), t = GO * .2; vec2 c0 = .18 * vec2(0, sin(T * .1)); vec2 q = fold(turn(T * .04) * (p - c0), n); float r = length(q); q = fold(turn(.5 * sin(t * .3) + r * .5) * (q - vec2(.0, .28 + .1 * LOW)), 2.);
  vec2 w = melt(q * 1.7, t, .42); vec3 c = vec3(0); float cover = 0.;
  for (int i = 0; i < 5; i++){ float f = float(i), b = band(.08 + f * .19); vec2 z = turn(f * 1.1 + .2 * sin(t + f)) * w * (1. + f * .22); float d = abs(z.x + .3 * sin(z.y * 2.2 + t * 2. + f)) - (.1 + .22 * b) * (1. + .4 * sin(z.y * 5. - t * 4.)); float in_ = smoothstep(.02, -.02, d), rim = exp(-abs(d) * 42.), ball = sqrt(max(0., -d));
    vec3 k = tone(f * .23 + z.y * .16 + T * .02) * (.12 + 1.5 * ball * (.5 + b)) ; c = mix(c, k, in_ * .88) + pal(.94) * rim * (.13 + .5 * b * b + .35 * HIT) * (1. - .5 * cover); cover = max(cover, in_); }
  c += tone(r * 2. - GO * .3) * exp(-r * 5.) * (.25 + 1.1 * LOW); return vec4(soft(c), 1);
}`, { px: 9e5 });

// rods and plates melted into each other, folded, and seen in a mirror of many sides
add('gantz organ', 'the machine of graf turned to flesh and chrome: it folds, swallows itself and snaps to a new shape on hits.', `
float J; mat2 M1, M2;
float map(vec3 p){ float d = 9.; vec3 q = p; for (int i = 0; i < 5; i++){ float f = float(i), b = band(.05 + f * .18); q = abs(q) - vec3(.3 + .16 * LOW, .2, .24 + .1 * sin(J + f)) * (1. - .14 * f); q.xy = M1 * q.xy; q.xz = M2 * q.xz;
    d = smin(d, length(vec3(max(abs(q.x) - .2 - .2 * b, 0.), q.yz)) - .045 - .05 * b, .13); d = smin(d, length(q - vec3(.1, .12, 0)) - .06 - .11 * b, .1); }
  return d + .012 * sin(p.x * 22. + J * 3.) * sin(p.y * 22.) * sin(p.z * 22.); }
vec4 pic(vec2 p, vec2 uv){
  float n = SEED < .4 ? 1. : 2. + floor(SEED * 5.); vec2 q = fold(turn(T * .05 * (n > 1. ? 1. : 0.)) * p, n); J = GO * .35 + SEED * 20.; M1 = turn(.9 * sin(J * .31) + .5 * MID + .3 * HIT); M2 = turn(1.1 * sin(J * .23 + 1.));
  vec3 o = vec3(.12 * sin(J * .2), .1 * cos(J * .17), -2.35 + .25 * LOW), d = normalize(vec3(q, 1.75)); float t = .5, near = 9., k = 0.; int i = 0; for (; i < 54; i++){ k = map(o + d * t); near = min(near, k); if (k < .0015 * t || t > 5.) break; t += k * .8; }
  vec3 c = tone(length(p) * .4 - GO * .05) * (.05 + .1 * LOW) + tone(near * 3. + GO * .1) * exp(-near * 16.) * (.18 + .7 * HIT);
  if (t < 5.){ vec3 x = o + d * t; vec2 e = vec2(.002, -.002); vec3 m = normalize(e.xyy * map(x + e.xyy) + e.yyx * map(x + e.yyx) + e.yxy * map(x + e.yxy) + e.xxx * map(x + e.xxx)), r = reflect(d, m); float ao = 1. - float(i) / 60., fr = pow(1. - max(0., dot(m, -d)), 3.);
    vec2 w = melt(r.xy * 1.6, J, .35); float st = pow(.5 + .5 * sin(w.x * 4. + w.y * 3.), 3.); vec3 g = tone(r.y * .5 + length(x) * .55 + st * .3 + T * .02) * (.12 + .95 * st) + pal(.96) * (pow(max(0., dot(r, normalize(vec3(.3, .8, -.5)))), 20.) * (.6 + HIT) + fr * .5); c = mix(c, g * ao * ao * 1.25, exp(-max(0., t - 2.) * .5)); }
  return vec4(soft(c), 1);
}`, { px: 4.5e5 });

add('peacock acid', 'liquid light of the sixties: colours that will not mix, crawling through a mirror of eyes.', `
vec4 pic(vec2 p, vec2 uv){
  float n = 4. + floor(SEED * 4.), t = GO * .22; vec2 q = fold(turn(-T * .05) * p, n), w = melt(q * 2. - vec2(0, t * .8), t, .6); float r = length(p);
  vec2 g = w * 1.1, i = floor(g), f = fract(g) - .5; f += .2 * sin(f.yx * 6. + t); float id = hash(i), d = length(f), b = band(id), eye = d * (9. - 4. * b) - T * .5 + fbm(w * 2.) * 2.;
  float s = .5 + .5 * cos(eye * 3.14159 + sin(eye) * .8), line = smoothstep(.12 + fwidth(eye), 0., abs(fract(eye) - .5));
  vec3 c = mix(tone(eye * .17 + id), tone(eye * .17 + id + .5), smoothstep(.35, .65, s)) * (.3 + .8 * b + .25 * s) + pal(.95) * line * (.1 + .5 * HIT); c = mix(c, tone(r - GO * .2) * 1.1, smoothstep(.16 + .1 * LOW, .1, d) * .8);
  vec3 o = texture(BEFORE, (uv - .5) * (.985 - .015 * LOW) + .5).rgb; return vec4(mix(soft(c), o, .35), 1);
}`, { px: 1e6 });

// ---- video feedback
const back = (n, i, s, o) => add(n, i, `
vec3 B(vec2 z){ vec2 u = z * vec2(R.y / R.x, 1.) * .5 + .5; return texture(BEFORE, abs(mod(u + 1., 2.) - 1.)).rgb; }
// colours wander along the palette and keep their brightness; every round loses a little, or the loop fills up with one flat colour
vec3 drift(vec3 c, float x, float much){ float l = lum(c); vec3 t = tone(x + l * .5); return mix(c, t * l / max(.18, lum(t)), much); }
vec3 fade(vec3 c, float g){ return max(vec3(0), clamp(c, 0., 1.1) * g - .004); }
vec3 seed(vec2 q, float t){ vec2 w = melt(q, t, .5); float h = fbm(w) * 5., f = fract(h); return tone(floor(h) * .21 + T * .03) * (smoothstep(fwidth(h) * 1.5 + .03, 0., min(f, 1. - f)) + .5 * smoothstep(.55, .9, band(fract(floor(h) * .17))) * f); }
` + s, o, 'feedback');

back('howlround', 'a camera filming its own screen, tilted; the waveform is the only thing in front of it.', `
vec4 pic(vec2 p, vec2 uv){
  float way = SEED < .5 ? -1. : 1.; vec2 c0 = .3 * vec2(sin(T * .13 + SEED * 6.), cos(T * .1)); vec2 z = turn(way * (.09 + .22 * sin(T * .05) + .08 * HIT)) * (p - c0) * (.955 - .05 * LOW + .03 * sin(T * .11)) + c0; float s = .004 + .008 * HIGH;
  vec3 o = vec3(B(z * (1. + s)).r, B(z).g, B(z * (1. - s)).b); o = fade(drift(o, length(p) * .3 + T * .04, .05 + .1 * MID), .982);
  vec2 q = turn(T * .1 * way) * p; float r = length(q), a = atan(q.x, q.y) / 3.14159, w = wave(abs(a) * 2. - 1., .25), ring = abs(r - .42 - .32 * w - .1 * LOW); vec3 n = tone(abs(a) + T * .05) * smoothstep(.02, 0., ring) * (.5 + LEVEL) * 1.6 + pal(.95) * smoothstep(.05 + .1 * HIT, 0., r) * HIT + seed(q * 1.6, GO * .2) * smoothstep(.36, .2, r) * (.5 + .6 * LEVEL);
  return vec4(mix(max(o, n), n, smoothstep(.3, .1, r) * .5), 1);
}`, { px: 1.2e6 });

back('mirror howl', 'the same loop through a kaleidoscope: every round folds the picture once more.', `
vec4 pic(vec2 p, vec2 uv){
  float n = 3. + floor(mod(SEED * 7. + floor(T / 24.), 5.)), th = T * .06; vec2 z = fold(turn(th) * p, n); z = turn(.35 * sin(T * .09) + .1 * HIT) * (z - vec2(0, .34 + .1 * sin(T * .13))) * (1.16 - .14 * LOW); z += .025 * vec2(sin(z.y * 9. + GO), cos(z.x * 9. - GO));
  vec3 o = fade(drift(B(z), T * .05 + length(p) * .25, .1 + .1 * MID), .95);
  vec2 q = fold(turn(-th) * p, n); float x = band(clamp(q.y * .8, 0., 1.)), d = abs(q.x - .22 * x) ; vec3 g = tone(q.y - GO * .1) * smoothstep(.025, 0., d) * (.5 + x) * smoothstep(1.3, .2, q.y) + seed(q * 1.5, GO * .2) * smoothstep(.5, .1, abs(length(q) - .45 - .2 * LOW)) * .7; g += tone(T * .1) * smoothstep(.14 + .1 * LOW, .08, length(p)) * .7;
  return vec4(max(o, g), 1);
}`, { px: 1.2e6 });

back('liquid howl', 'feedback that runs: bright places push the picture away, dark places pull it in.', `
vec4 pic(vec2 p, vec2 uv){
  vec2 q = vec2(abs(p.x), p.y); float e = .03; float lx = lum(B(q + vec2(e, 0))) - lum(B(q - vec2(e, 0))), ly = lum(B(q + vec2(0, e))) - lum(B(q - vec2(0, e))); vec2 g = vec2(lx, ly);
  vec2 z = q * (.986 - .02 * LOW) - g * (.018 + .02 * MID) + vec2(-g.y, g.x) * (.03 + .05 * HIT) + .006 * (vec2(noise(q * 3. + GO * .2), noise(q * 3. + 9. - GO * .2)) - .5); vec3 o = B(z), bl = (B(z + e * .35) + B(z - e * .35) + B(z + vec2(e, -e) * .35) + B(z + vec2(-e, e) * .35)) * .25; o += (o - bl) * .1; o = fade(drift(o, T * .03, .03 + .05 * HIGH), .985);
  vec3 n = seed(q * 1.3 + SEED * 5., GO * .16) * (.55 + .8 * HIT);
  return vec4(max(mix(o, n, .04 + .1 * HIT), n * .8), 1);
}`, { px: 9e5 });

back('circuit bent', 'an old mixer with crossed cables: colour slips off the picture, keys open at the wrong brightness.', `
vec4 pic(vec2 p, vec2 uv){
  vec2 q = vec2(abs(p.x), p.y); float roll = sin(q.y * 3. + T * .7) * .02 + (noise(vec2(q.y * 40., floor(T * 24.))) - .5) * (.01 + .06 * HIT), way = SEED < .5 ? -1. : 1.; vec2 z = turn(way * (.03 + .05 * sin(T * .07))) * q * (.97 - .03 * LOW) + vec2(roll, .004);
  vec3 y = B(z), u = B(z + vec2(.02 + .05 * MID, .004)), v = B(z - vec2(.03, .01)); float l = lum(y); vec3 ch = drift(u, .3 + T * .03, .4) * .5 + drift(v, .8 - T * .02, .4) * .5; vec3 o = fade(mix(y, ch, .55), .975);
  float key = .28 + .3 * band(fract(q.y * .3 + .2)) ; o = mix(o, tone(l * 1.6 + T * .04) * (1.15 - l), smoothstep(.12, .0, abs(l - key)) * .3);
  float w = wave(q.x * 1.1 - 1., .25), ln_ = smoothstep(.03, .0, abs(q.y - w * .7)); vec2 m = melt(q * 1.2, GO * .25, .45); float blob = smoothstep(.02, -.02, length(m) - .3 - .4 * LOW); vec3 n = pal(.95) * ln_ * .8 + seed(q * 1.5, GO * .25) * (.35 + .65 * blob);
  return vec4(max(o, n), 1);
}`, { px: 1.1e6 });
