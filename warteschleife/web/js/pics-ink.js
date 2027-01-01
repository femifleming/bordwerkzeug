// What the pictures of covers, seen and dreams have in common: a small shader library, the onset counter, own colours or the palette.
import { shader } from './gl.js';
import { register } from './visuals.js';

const LIB = `
uniform float nHit, nN, nStep, nRun, nSoft, nOwn;
float KEEP=1.;   // goes into the alpha channel: a picture that feeds back can keep its own value there
#define PI 3.14159265
#define px (2./R.y)
float h1(float n){return fract(sin(n*127.1)*43758.5453);}
float h2(vec2 q){q=fract(q*vec2(123.34,456.21));q+=dot(q,q+45.32);return fract(q.x*q.y);}
float vn(vec2 q){vec2 i=floor(q),f=q-i;f=f*f*(3.-2.*f);return mix(mix(h2(i),h2(i+vec2(1,0)),f.x),mix(h2(i+vec2(0,1)),h2(i+1.),f.x),f.y);}
float fb(vec2 q){float a=.5,s=0.;for(int i=0;i<4;i++){s+=a*vn(q);q=mat2(1.6,1.2,-1.2,1.6)*q+3.1;a*=.5;}return s;}
mat2 ro(float a){float c=cos(a),s=sin(a);return mat2(c,-s,s,c);}
float bd(float f){return texture(BANDS,vec2(clamp(f,.005,.995),.5)).r;}
vec3 pl(float e){return texture(PAL,vec2(clamp(e,.002,.998),.5)).rgb;}
float ln(vec2 q,vec2 a,vec2 b){vec2 d=b-a,e=q-a;return length(e-d*clamp(dot(e,d)/dot(d,d),0.,1.));}
float on(float d,float w){return smoothstep(w+px,w,d);}
float bx(vec2 q,vec2 b){q=abs(q)-b;return length(max(q,0.))+min(max(q.x,q.y),0.);}
vec3 vor(vec2 q){vec2 i=floor(q);float a=9.,b=9.,id=0.;for(int y=-1;y<2;y++)for(int x=-1;x<2;x++){vec2 c=i+vec2(x,y);float h=h2(c);vec2 o=c+.5+.42*vec2(sin(h*40.+nRun*.5),cos(h*70.+nRun*.4));float d=length(q-o);if(d<a){b=a;a=d;id=h;}else b=min(b,d);}return vec3(a,b-a,id);}
`;
const END = `
vec4 pic(vec2 p,vec2 uv){vec3 c=clamp(img(p,uv),0.,1.);return vec4(mix(pl(dot(c,vec3(.3,.59,.11))),c,nOwn),KEEP);}`;

/** hit (falls quickly), n onsets so far, step (n, but moving there softly), run (time that goes faster when it is loud), soft (slow loudness) */
export function pulse(v, s) {
  const k = s.ink ||= { was: new Float32Array(96), avg: .5, gap: 0, hit: 0, n: 0, step: 0, run: 0, soft: 0, level: 0 };
  let up = 0, sum = 0; const dt = v.dt || 0;
  for (let i = 0; i < 96; i++) { up += Math.max(0, v.b[i] - k.was[i]) * (i < 24 ? 2.2 : .6); sum += v.b[i]; k.was[i] = v.b[i]; }
  if (!dt) return k;
  up /= dt * 96; k.gap += dt;
  if (up > k.avg * 1.9 + .25 && k.gap > .11) { k.n++; k.hit = 1; k.gap = 0; }
  k.avg += (up - k.avg) * (1 - Math.exp(-dt / .5)); k.hit *= Math.exp(-dt / .16); k.level = sum / 96;
  k.step += (k.n - k.step) * (1 - Math.exp(-dt / .07)); k.soft += (k.level - k.soft) * (1 - Math.exp(-dt / 1.2));
  k.run += dt * (.2 + v.four[1] * 1.9) * (v.isCalm ? .15 : 1);
  if (v.isCalm) { k.hit = 0; k.step = k.n = 0; }
  return k;
}
/** a picture from a shader that defines vec3 img(vec2 p, vec2 uv). own: its own colours while the palette is orange, any other palette recolours it.
    rows: compute only this many rows and show them as hard pixels; more(v, k, s): further uniforms; after(v, s, ctx, k): drawn on top; px: see gl.js */
export function paint(name, info, group, src, { own = true, rows = 0, more, after, px } = {}) {
  const sh = shader(LIB + src + END, px ? { px } : {});
  register(name, info, (v, s, ctx) => {
    const k = pulse(v, s), u = { nHit: k.hit, nN: k.n, nStep: k.step, nRun: k.run, nSoft: k.soft, nOwn: own && v.pal === 'orange' ? 1 : 0, ...more?.(v, k, s) };
    if (!rows || rows >= v.h) sh(v, s, ctx, u);
    else {
      if (!s.small) { const c = s.small = document.createElement('canvas'); c.height = rows; c.width = Math.max(1, Math.round(v.w * rows / v.h)); s.sg = c.getContext('2d', { alpha: false }); }
      const like = Object.create(v); like.w = s.small.width; like.h = rows;
      sh(like, s, s.sg, u); ctx.imageSmoothingEnabled = false; ctx.drawImage(s.small, 0, 0, v.w, v.h);
    }
    after?.(v, s, ctx, k);
  }, group);
}
