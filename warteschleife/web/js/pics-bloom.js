// After the live paintings of Akiko Nakayama: drops of white paint on black spread into discs whose edges grow branching fingers, coloured pigment is pushed through them, black ink dots fall into the white.
import { pour } from './pics-covers.js';

pour('bloom', 'drops of white paint spread on black and grow fingers like lichen; colour and black ink are pushed through them.', 'covers', `
vec4 pic(vec2 p, vec2 uv){
  vec2 q = vec2(abs(p.x), p.y); float kind, e = 2. / R.y; vec2 w = push(q, kind);
  w -= DT * (.02 + .16 * LOW) * vel(w);
  vec4 o = S(w), l = S(w - vec2(e, 0)), r = S(w + vec2(e, 0)), d = S(w - vec2(0, e)), u = S(w + vec2(0, e)), m = (l + r + d + u) * .25;
  if (o.a < .5) o = vec4(0, 0, 0, 1);
  // paint creeps into a neighbour only where a fixed grain lets it through, so its edge breaks into branching fingers
  float grain = fbm(q * 48. + 5.) * .6 + noise(q * 190.) * .4, thr = .5 + .04 * sin(GO * .11) - .05 * HIGH;
  float open = smoothstep(thr, thr + .03, grain), rate = clamp(DT * (10. + 25. * MID) * open, 0., 1.);
  o.r = max(o.r, mix(o.r, max(max(l.r, r.r), max(d.r, u.r)) * .955, rate));
  // pigment flows along the same ways, more softly
  float open2 = smoothstep(thr - .05, thr, fbm(q * 21. + 17.)), nb = max(max(l.b, r.b), max(d.b, u.b));
  o.g = mix(o.g, (l.g * l.b + r.g * r.b + d.g * d.b + u.g * u.b + o.g * o.b) / (l.b + r.b + d.b + u.b + o.b + 1e-3), clamp(DT * 4., 0., 1.));
  o.b = max(o.b, mix(o.b, nb * .97, clamp(DT * 3. * open2, 0., 1.)));
  o.b = mix(o.b, m.b, DT * .4); o.rb -= DT * vec2(.03, .025);
  if (kind > 1.5) o = vec4(o.r * .6, kind - 2., 1, 1); else if (kind > .5) o = vec4(1, o.g, o.b * .3, 1); else if (kind >= 0.) o = vec4(0, o.g, 0, 1);
  return vec4(clamp(o.rgb, 0., 1.), 1);
}`, `
const vec3 C[4] = vec3[4](vec3(.2, .75, .86), vec3(.04, .42, .48), vec3(.07, .14, .55), vec3(.92, .45, .62));
vec3 pg(float g){ g = fract(g) * 4.; int i = int(g); return mix(C[i], C[(i + 1) % 4], smoothstep(0., 1., fract(g))); }
vec4 pic(vec2 p, vec2 uv){
  vec4 a = G(p); float e = 2.5 / R.y, hx = G(p + vec2(e, 0)).r - a.r, hy = G(p + vec2(0, e)).r - a.r;
  float paint = smoothstep(.12, .5, a.r), vein = smoothstep(.07, 0., abs(fbm(p * 7. + 3.) - .5)) * smoothstep(.6, 1., a.r) * .55;
  vec3 white = vec3(.94, .93, .9) * (.82 + .18 * clamp(1. - (hx + hy) * 9., -.5, 1.5)) * (1. - vein);
  vec3 pig = pg(a.g);   // cyan, teal, deep blue and pink
  vec3 c = mix(vec3(.012), white, paint);
  c = mix(c, pig * mix(.45, 1., paint), smoothstep(.1, .6, a.b) * .9);
  c *= 1. - .35 * smoothstep(.15, .0, abs(a.r - .3));   // a dark line where the paint ends
  return vec4(mix(pal(lum(c)), c, OWN), 1);
}`, { kind: (r) => r < .45 ? 1 : r < .75 ? 2 + Math.random() : 0, size: (bass, r) => r < .3 ? .02 + .03 * r : .05 + .12 * bass + .08 * r, same: .25, grow: 1.2 });
