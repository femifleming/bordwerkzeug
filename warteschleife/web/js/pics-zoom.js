// Without an end: rooms, corridors and fractals that keep coming. Speed and colour follow the sound.
import { register } from './visuals.js';
import { shader, kit } from './gl.js';
const add = (name, info, src, opts) => { const sh = shader(kit + ROAM + src, opts), f = (v, s, ctx) => sh(v, s, ctx, { SEED: s.seed ??= Math.random() }); f.error = sh.error; f.free = sh.free; register(name, info, f, 'zoom'); };
const MIRROR = 'vec2 q = vec2(abs(p.x), p.y);';
// every visit has its own middle, angle, direction and number of mirrors, and all but the last keep moving
const ROAM = `
uniform float SEED;
vec2 roam(vec2 p){ float z = SEED * 6.2832, way = fract(SEED * 7.) < .5 ? -1. : 1., n = fract(SEED * 13.); p += vec2(.62 * sin(T * .11 + z), .42 * cos(T * .083 + z * 2.)); p = turn(z + way * T * (.07 + .1 * fract(SEED * 29.)) + .6 * sin(T * .07 + z * 3.)) * p; return fold(p, n < .45 ? 1. : 2. + floor(n * 5.)); }
`;
const SPIN = 'vec2 q = roam(p);';

// Mandelbulb's boxy cousin: folds and inverts space; the camera falls through its lattice, which repeats, so the flight never ends
const MARCH = (map, cam, tint, steps = 56) => `
float trap; ${map}
vec4 pic(vec2 p, vec2 uv){
  ${SPIN} vec3 o, d; ${cam}
  float t = .02, m = 0.; int i = 0; for (; i < ${steps}; i++){ float k = map(o + d * t); if (k < .0012 * (1. + t)) break; t += k * .9; if (t > 9.) break; } float ao = 1. - float(i) / ${steps}.; m = trap; vec3 x = o + d * t; vec2 e = vec2(.0015 * (1. + t), 0);
  vec3 n = normalize(vec3(map(x + e.xyy) - map(x - e.xyy), map(x + e.yxy) - map(x - e.yxy), map(x + e.yyx) - map(x - e.yyx)) + 1e-6); float fog = exp(-t * ${tint.fog}); vec3 g = ${tint.c};
  float li = max(0., dot(n, normalize(vec3(.3, .8, -.6)))); vec3 c = g * (.12 + .75 * li + .6 * pow(1. - max(0., dot(n, -d)), 3.)) * ao * ao * 1.7; c += pal(.96) * pow(max(0., dot(reflect(d, n), normalize(vec3(.2, .6, -.7)))), 22.) * (.3 + HIT);
  c = mix(tone(GO * .04 + .4) * (.08 + .35 * LOW) * (1. - .4 * length(p)), c, t > 9. ? 0. : fog); c += tone(GO * .04 + .1) * (1. - ao) * (.12 + .5 * HIT); return vec4(soft(c), 1);
}`;
add('sponge flight', 'a flight through an endless Menger sponge; the bass drives.', MARCH(`
float map(vec3 p){ p.xy = abs(p.xy); vec3 q = mod(p + 1., 2.) - 1.; float d = -1e3, s = 1.; trap = 9.; d = -9.; for (int i = 0; i < 4; i++){ vec3 a = mod(q * s, 2.) - 1.; s *= 3.; vec3 r = abs(1. - 3. * abs(a)); float da = max(r.x, r.y), db = max(r.y, r.z), dc = max(r.z, r.x), c = (min(da, min(db, dc)) - 1. - .12 * LOW) / s; if (c > d) { d = c; trap = float(i) + length(a); } } return d; }`,
`o = vec3(.0, .0, GO * .55); d = normalize(vec3(q, 1.15)); float w = .35 * sin(GO * .13); d.yz = turn(w * .5) * d.yz; o.y = .12 * sin(GO * .21);`, { fog: '.55', c: 'tone(m * .22 + x.z * .12 + GO * .02) * (.55 + 1.1 * band(fract(m * .31)))' }), { px: 7e5 });

add('mandelbox', 'through the folds of a mandelbox that opens and closes with the sound.', MARCH(`
float map(vec3 p){ p.xy = abs(p.xy); p.z = mod(p.z + 2., 4.) - 2.; p *= 1.4; vec3 q = p; float s = 1.4; /* the box is about 5 wide and repeats every 4: made smaller it is whole, not cut flat */ trap = 9.; float k = 2.35 + .22 * sin(GO * .11) + .1 * LOW; for (int i = 0; i < 7; i++){ p = clamp(p, -1., 1.) * 2. - p; float r = dot(p, p); trap = min(trap, r); float f = clamp(1. / max(r, .25), 1., 4.); p = p * f * -k + q; s = s * f * k + 1.; } return (length(p) - 2.4) / s; }`,
`o = vec3(1.9, .3 + .1 * sin(GO * .17), GO * .3); d = normalize(vec3(q, 1.05 - .25 * HIT)); d.xz = turn(.5) * d.xz;` /* the camera flies beside the boxes, not through them */, { fog: '.3', c: 'tone(sqrt(m) * .8 + GO * .04 + x.z * .1) * (.6 + band(fract(m * .4)))' }), { px: 6e5 });

add('pearls', 'an apollonian lace of spheres, always one more inside the last.', MARCH(`
float map(vec3 p){ p.xy = abs(p.xy) ; float s = 1.; trap = 9.; float k = 1.18 + .08 * sin(GO * .09) + .05 * LOW; for (int i = 0; i < 7; i++){ p = -1. + 2. * fract(.5 * p + .5); float r = dot(p, p); trap = min(trap, r); float f = k / r; p *= f; s *= f; } return .25 * abs(p.y) / s; }`,
`vec2 fw = turn(.4636) * vec2(0, 1); o = vec3(.5 + fw.x * GO * .16, 1. + .03 * sin(GO * .2), fw.y * GO * .16); d = normalize(vec3(q, .95)); d.yz = turn(.2 + .1 * sin(GO * .1)) * d.yz; d.xz = turn(.4636) * d.xz;` /* a slanted corridor at y = 1, heading (1, 0, 2): searched numerically, .16 clear of every sphere; the old straight path at y = .32 went through them */, { fog: '.9', c: 'tone(m * 1.6 + x.z * .3 + GO * .05) * (.35 + .9 * band(clamp(m, 0., 1.)))' }, 64), { px: 6e5 });

// c = i: the orbit of z0 = -i falls on a repelling cycle (-1 + i, -i), so around z0 the Julia set looks the same again at a scale of
// mu = 2(-1 + i) * 2(-i) = 4 + 4i, with escape times two higher. The zoom runs over one such step and starts again without a seam.
add('julia without end', 'a falling zoom into a Julia set; it never lands and never starts again.', `
vec2 mul(vec2 a, vec2 b){ return vec2(a.x * b.x - a.y * b.y, a.x * b.y + a.y * b.x); }
vec4 pic(vec2 p, vec2 uv){
  ${SPIN} float s = fract(GO * .3) + 2., a = -s * .7853982, k = exp(-s * 1.7328679) * .9 * (1. - .06 * HIT); vec2 z = vec2(0, -1) + mul(turn(.4) * q * k, vec2(cos(a), sin(a))); float n = 0., r = 0.;
  for (int i = 0; i < 60; i++){ z = mul(z, z) + vec2(0, 1); r = dot(z, z); if (r > 1e4) break; n++; } n += 1. - log2(max(1., log2(max(r, 2.)) * .5)); float m = n - s * 2.;
  float b = band(fract(m * .11)), line = pow(abs(cos(atan(z.y, z.x))), 24.); vec3 c = tone(m * .16 - GO * .08) * (.1 + .55 * smoothstep(-2., 7., m) + 1.3 * b * b) + pal(.95) * line * (.05 + .5 * HIT + .3 * HIGH) * smoothstep(0., 5., m);
  c += tone(m * .3 + .4) * pow(.5 + .5 * cos(m * 6.283), 8.) * (.1 + .6 * MID); return vec4(soft(c * .8), 1);
}`, { px: 5.5e5 });

add('cover in cover', 'the cover inside the cover inside the cover, on a spiral.', `
vec4 pic(vec2 p, vec2 uv){
  ${SPIN} float L = log(3.2), r = length(q) + 1e-5, a = atan(q.x, q.y); vec3 c = vec3(0);
  // log-polar: a frame that is 3.2 times smaller is the same frame; a little of the angle is added so it winds
  float wind = .5 * sin(GO * .07), u = log(r) - GO * .28 + wind * cos(a) , sq = 0.; vec2 dir = vec2(sin(a), cos(a)); float big = max(abs(dir.x), abs(dir.y)); float l = u + log(big), k = floor(l / L), f = l - k * L; vec2 z = dir * exp(f) / big / 3.2;
  float s = .006 + .02 * HIT; vec2 t = z * .5 + .5; c = vec3(art(t + z * s).r, art(t).g, art(t - z * s).b); float e = max(abs(z.x), abs(z.y)); float b = band(fract(k * .17 + .05)); c *= .35 + .75 * b; c = mix(c, tone(k * .19 + lum(c) + GO * .04) * (.2 + lum(c) * 1.3), .2 + .35 * MID * fract(k * .5) * 2.);
  float edge = smoothstep(.955, .965, e) + smoothstep(.325, .3165, e); c = mix(c, tone(k * .19) * (.4 + 1.2 * HIT + b), clamp(edge, 0., 1.)); c *= smoothstep(0., .06, r) ; c += tone(GO * .1) * exp(-r * 16.) * (.5 + LOW); return vec4(c, 1);
}`);
