// The rich ones: every picture is a loop that bends, colours and feeds back its own last frame, and is mirrored around the middle.
import { register } from './visuals.js';
import { shader, kit } from './gl.js';
const add = (name, info, src, opts) => register(name, info, shader(kit + src, opts), 'alchemy');

add('elixir', 'the waveform as ink, pulled through a turning warp that changes shape.', `
float W(float x, float s){ return (wave(x - .035, s) + wave(x, s) * 2. + wave(x + .035, s)) * .25; }
vec4 pic(vec2 p, vec2 uv){
  vec2 q = vec2(abs(p.x), p.y); float S = R.x / R.y, r = length(q), a = atan(q.x, q.y);
  float mode = .5 + .5 * sin(GO * .13), z = 1. - DT * (.35 + 1.5 * LOW + 1.6 * HIT);
  vec2 w = q * z; w = turn(DT * (.5 * sin(GO * .21) + .7 * sin(r * 3. - GO * .5)) * (1. + MID)) * w;
  w += DT * .55 * mix(vec2(sin(q.y * 4. + GO), cos(q.x * 4. - GO * .7)), vec2(cos(a * 5. + GO * .5), sin(a * 5.)) * r, mode);
  w.x = abs(w.x); vec3 o = texture(BEFORE, vec2(w.x / S, w.y) * .5 + .5).rgb; o = max(o * exp(-DT * (.7 + .8 * HIGH)) - DT * .03, 0.);
  o = mix(o, o.gbr, DT * .12);
  vec3 c = vec3(0); float k = 0.; for (int i = 0; i < 3; i++){ float f = float(i), n = 3. + f * 2., rr = .22 + .2 * f + .34 * W(cos(a * n * .5 + GO * .3 * (f - 1.)) , mod(f, 2.)) * (1. + LEVEL) + .12 * sin(a * n + GO * (.6 + .2 * f)); k = abs(r - rr); c = max(c, tone(f * .3 + GO * .07 + a * .12) * min(1.15, .006 * (1. + 2.5 * HIT) / (k + .001)) * (.3 + .7 * LEVEL)); }
  float l = abs(p.y - .45 * wave(q.x / S * 2. - 1., .25) * (1. - q.x / S)); c = max(c, tone(GO * .05 + .5) * min(1.1, .004 / (l + .001)) * LEVEL * mode);
  return vec4(max(o, c), 1);
}`);

add('battery core', 'charged rings that burst on every hit and are sucked back into the middle.', `
vec4 pic(vec2 p, vec2 uv){
  vec2 q = vec2(abs(p.x), p.y); float S = R.x / R.y, r = length(q) + 1e-4, a = atan(q.x, q.y);
  float swirl = DT * (1.1 * LOW + .3) * sin(r * 5. - GO), pull = 1. + DT * (sin(GO * .35) * .9 - 1.3 * HIT);
  vec2 w = turn(swirl) * q * pull; w *= 1. + DT * .8 * sin(a * 6. + GO * .8) * r; w.x = abs(w.x);
  vec3 o = texture(BEFORE, vec2(w.x / S, w.y) * .5 + .5).rgb; o = max(o * exp(-DT * .65) - DT * .02, 0.); o = mix(o, o.brg, DT * .25);
  vec3 c = vec3(0); for (int i = 0; i < 5; i++){ float f = float(i) / 5., e = band(f * .9 + .04), R0 = .14 + f * .85 + .05 * sin(GO + f * 9.), n = 4. + 2. * float(i); float wob = .05 * e * sin(a * n + GO * (1. + f) * (mod(float(i), 2.) * 2. - 1.)); float d = abs(r - R0 - wob); c += tone(f * .8 + GO * .06) * e * e * (.006 / (d + .006)) * (1. + sin(a * n * 2. - GO * 2.) * .7); }
  c += tone(GO * .1 + .2) * exp(-r * (9. - 5. * HIT)) * (LOW + HIT * 1.4);
  float ray = pow(abs(cos(a * 4. + GO * .4)), 60.) * exp(-r * 1.5) * HIT; c += pal(.95) * ray * .5;
  return vec4(max(o, soft(c * 1.7)), 1);
}`);

// a height field that ripples; colour comes from its slope
add('liquid', 'a bath of ink and light: hits fall in as drops, the bass makes waves.', `
vec4 pic(vec2 p, vec2 uv){
  vec2 q = vec2(abs(p.x), p.y); float S = R.x / R.y; vec2 e = 1.6 / R;
  #define AT(o) texture(BEFORE, vec2(abs(uv.x + o.x - .5) , uv.y + o.y) + vec2(.5, 0)).a
  vec2 fl = DT * .12 * vec2(sin(q.y * 3. + GO * .4), cos(q.x * 3. + GO * .3)); vec2 u = vec2((q.x + fl.x) / S, q.y + fl.y) * .5 + .5;
  vec4 was = texture(BEFORE, u); float l = texture(BEFORE, u - vec2(e.x, 0)).a, r = texture(BEFORE, u + vec2(e.x, 0)).a, d = texture(BEFORE, u - vec2(0, e.y)).a, t = texture(BEFORE, u + vec2(0, e.y)).a;
  vec2 g = vec2(r - l, t - d); float h = mix(was.a, (l + r + t + d) * .25, .55) * exp(-DT * .5);
  float ph = GO * .8; for (int i = 0; i < 5; i++){ float f = float(i) / 5.; vec2 c = vec2(abs(sin(ph * .37 + f * 5.)) * S * .8, cos(ph * .29 + f * 11.) * .75); float dd = length(q - c); h += DT * 9. * (band(f) * band(f) + HIT * .5) * exp(-dd * dd * 90.) * sin(GO * 6. + f * 9.); }
  h += DT * 1.2 * LOW * sin(length(q) * 14. - GO * 7.) * exp(-length(q) * 1.2);
  vec3 dye = was.rgb; vec2 back = u + g * .035; dye = texture(BEFORE, vec2(abs(back.x - .5) + .5, back.y)).rgb;
  vec3 ink = tone(h * .8 + length(q) * .35 - GO * .07 + g.x * 2.); float n = fbm(q * 2.2 + g * 4. + GO * .15);
  dye = mix(dye, ink * (.12 + .9 * smoothstep(.25, .75, n + h * .3)), DT * (1.5 + 4. * HIT));
  float sp = pow(max(0., 1. - length(g * 9. - vec2(.5, .6))), 5.);
  return vec4(min(dye + sp * DT * 7. * pal(.97) * (.3 + HIGH), 1.4), clamp(h, -2., 2.));
}`, { px: 1.1e6 });

add('cover glass', 'the cover of the song through a kaleidoscope that breathes with the bass.', `
vec4 pic(vec2 p, vec2 uv){
  p *= 1. + .12 * sin(GO * .3) - .1 * LOW; float r = length(p), n = 6.; vec2 q = fold(vec2(abs(p.x), p.y), n);
  q = fold(q - vec2(0, .52 + .2 * sin(GO * .17)), 3. ); q = abs(q) - .12 * (1. + sin(GO * .23));
  q = turn(GO * .12 + .15 * HIT) * q; vec2 u = q * (.75 + .2 * sin(GO * .11)) + vec2(GO * .035, GO * .021);
  float s = .012 + .03 * HIT; vec3 c = vec3(art(u + s * q).r, art(u).g, art(u - s * q).b); float l = lum(c);
  c = mix(c, tone(l + r * .3 - GO * .08) * (.25 + l * 1.4), .22 + .25 * HIGH); c *= .3 + .6 * band(fract(r * .6 + l * .2)) + .15 * LEVEL; c = mix(vec3(lum(c)), c, 1.35);
  vec2 b = vec2(abs(uv.x - .5) + .5, uv.y); vec3 o = texture(BEFORE, (b - .5) * (1. - .02 - .03 * HIT) + .5).rgb;
  c = mix(c, max(c, o * .96), .35); float seam = abs(fract(atan(p.x, p.y) / 3.14159 * n) - .5); c += pal(.96) * smoothstep(.485, .5, seam) * .25 * HIT;
  return vec4(max(c, 0.), 1);
}`);

// folds of the plane like cut glass: each fold bends the light and keeps its own colour
add('crystals', 'cut glass: planes that fold into each other and split the colours.', `
float cut(vec2 p, float o, out float id){
  id = 0.; float e = 9., s = 1.; for (int i = 0; i < 5; i++){ p = abs(p) - vec2(.62 + .1 * sin(GO * .19 + o), .38 + .12 * cos(GO * .23)); p = turn(.72 + .12 * sin(GO * .1 + float(i)) + .05 * LOW) * p; p *= 1.34; s *= 1.34; e = min(e, abs(p.x) / s); id += step(0., p.y) * (1. + float(i)); } return e;
}
vec4 pic(vec2 p, vec2 uv){
  float r = length(p); vec2 q = fold(vec2(abs(p.x), p.y), 4.); q *= 1.25 - .25 * LOW; vec3 c = vec3(0); float id, e;
  for (int k = 0; k < 3; k++){ float o = float(k) * .025 * (1. + 2. * HIT); e = cut(q * (1. + o), o, id); vec3 g = tone(id * .083 + GO * .05 + float(k) * .04); float b = band(fract(id * .137)); vec3 m = k == 0 ? vec3(1, .35, 0) : k == 1 ? vec3(.0, .75, .3) : vec3(.15, 0, 1.); c += m * (g * (.1 + 1.1 * b * b + .25 * fract(id * .37 + r)) + g * .0035 / (e + .004) * (.3 + HIT)); }
  float gl = pow(max(0., cos(id * 1.7 + GO * .9 + r * 5.)), 14.); c += pal(.97) * gl * HIGH * .5;
  vec3 o = texture(BEFORE, (vec2(abs(uv.x - .5), uv.y - .5)) * (.985 - .03 * HIT) + .5).rgb; c = mix(c, max(c, o * .94), .45);
  return vec4(c * (1.15 - .3 * r), 1);
}`);

add('rose window', 'the spectrum as petals; older petals travel outwards and turn.', `
vec4 pic(vec2 p, vec2 uv){
  float S = R.x / R.y, r = length(p) + 1e-4, n = 12.; vec2 f = fold(p, n); float a = atan(f.x, f.y) / (3.14159 / n);
  vec2 q = vec2(abs(p.x), p.y); q = turn(DT * .22 * sin(GO * .2)) * q * (1. - DT * (.28 + 1.0 * LOW + HIT)); q.x = abs(q.x);
  vec3 o = texture(BEFORE, vec2(q.x / S, q.y) * .5 + .5).rgb * exp(-DT * .38); o = max(o - DT * .02, 0.); vec3 c = vec3(0); float cover = 0.;
  for (int i = 5; i >= 0; i--){ float k = float(i), e = band(k / 6. * .8 + a * .13), R1 = .1 + .075 * k + .2 * e, sh = mod(k, 2.) * .5, x = abs(fract(a * .5 + sh) * 2. - 1.); float edge = R1 * (1. - .75 * pow(x, 1.6 + k * .3)); float in_ = smoothstep(.006, -.006, r - edge), rim = .004 / (abs(r - edge) + .004); vec3 t = tone(k * .17 + GO * .05); c = mix(c, t * (.18 + .95 * e * (r / edge)), in_); c += t * rim * (.2 + e); cover = max(cover, in_); }
  float dots = smoothstep(.018, .0, length(vec2(f.x, f.y - .74 - .1 * HIT)) - .008 - .03 * HIT); c += pal(.95) * dots; cover = max(cover, dots);
  c = mix(max(o, c * .6), c, cover * .75); return vec4(c, 1);
}`);

add('quicksilver', 'molten metal that carries the colours of the song in its reflections.', `
float field(vec2 q){ vec2 w = q + .45 * vec2(noise(q * 1.2 + GO * .16), noise(q * 1.2 + 7. - GO * .13)); float h = .6 * noise(w * 1.7 + GO * .1) + .16 * noise(w * 4. - GO * .1); h += .13 * LOW * sin(length(q) * 9. - GO * 3.); for (int i = 0; i < 4; i++){ float f = float(i); vec2 c = vec2(abs(sin(GO * .3 + f * 2.1)) * 1.1, cos(GO * .23 + f * 1.7) * .7); h += (.05 + .1 * band(f * .22)) / (length(q - c) * 4. + .35); } return h; }
vec4 pic(vec2 p, vec2 uv){
  vec2 q = vec2(sqrt(p.x * p.x + .0016), p.y); float e = .012, h = field(q); vec3 n = normalize(vec3(h - field(q + vec2(e, 0)), h - field(q + vec2(0, e)), e * (1.1 - .4 * LEVEL)));
  vec3 v = reflect(vec3(0, 0, -1), n); float s = v.y * .5 + .5, b = smoothstep(.45, .5, s) * .6 + pow(max(0., sin(s * 11. + v.x * 4.)), 3.) * .7; float fr = pow(1. - n.z, 2.);
  vec3 c = pal(.96) * b * .55 + tone(v.x * .5 + s * .9 + h * .5 + GO * .04) * (.1 + 1.1 * fr + .55 * b * (1. + MID)); c += pal(.98) * pow(max(0., dot(n, normalize(vec3(.0, .7, .7)))), 40.) * (.6 + 1.5 * HIT); c *= .35 + .75 * smoothstep(.2, .9, h);
  return vec4(soft(c), 1);
}`, { px: 5.5e5 });

add('oil film', 'thin colours sliding over dark water, folded by every hit.', `
vec4 pic(vec2 p, vec2 uv){
  vec2 q = vec2(abs(p.x), p.y); vec3 o = texture(BEFORE, vec2(abs(uv.x - .5) + .5, uv.y)).rgb; vec2 z = q * 1.15;
  for (float i = 1.; i < 6.; i++){ z.x += .55 / i * sin(i * 1.7 * z.y + GO * .33 + i * 1.3 + .5 * HIT) ; z.y += .5 / i * cos(i * 1.5 * z.x + GO * .27 + LOW * .5); }
  float thick = z.x * .55 + z.y * .4 + .6 * band(fract(abs(z.x) * .3)) , f = sin(thick * 9.) * .5 + .5; vec3 c = tone(thick * .9 + GO * .05) * (.2 + .9 * f * f); c += pal(.95) * pow(f, 18.) * (.25 + HIGH + HIT * .6);
  c *= .55 + .8 * LEVEL * smoothstep(-1.2, 1.2, sin(z.y * 3. + z.x)); return vec4(mix(soft(c), o, .55), 1);
}`);
