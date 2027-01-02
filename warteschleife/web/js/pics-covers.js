// Pictures in the mood of album covers. Everything is drawn here from shapes.
import { paint, pulse } from './pics-ink.js';
import { shader, kit } from './gl.js';
import { register } from './visuals.js';
const G = 'covers';

paint('mesh', 'nets of wire drift past in layers, and loud moments cut them into sliding strips.', G, `
vec2 nd(vec2 i,float k){float h=h2(i+k*17.),a=h*40.+nRun*(.5+h);return i+.5+.42*vec2(cos(a),sin(a));}
vec3 img(vec2 p,vec2 uv){
  float row=floor(p.y*(9.+6.*h1(floor(nN)))),g=h2(vec2(row,floor(nN)+floor(nRun*3.)));
  p.x=abs(p.x);float cut=step(.86-.5*nHit,g);p.x+=cut*(h1(row+nN)-.3)*(.15+.6*nHit+.5*bd(g));
  float s=0.;
  for(int k=0;k<5;k++){float fk=float(k),z=fract(fk*.2+nRun*.035),sc=mix(8.,1.2,z);vec2 q=ro(fk*.7)*p*sc+fk*7.;vec2 i=floor(q),c=nd(i,fk);
    float w=px*sc*(.5+1.4*z),m=0.;vec2 e[4];e[0]=nd(i+vec2(0,1),fk);e[1]=nd(i+vec2(1,0),fk);e[2]=nd(i-vec2(0,1),fk);e[3]=nd(i-vec2(1,0),fk);
    float dm=length(q-c);
    for(int j=0;j<4;j++){vec2 a=e[j],b=e[j==3?0:j+1];m=max(m,smoothstep(w*2.,w*.4,ln(q,c,a))*smoothstep(1.7,.7,length(c-a)));m=max(m,.7*smoothstep(w*2.,w*.4,ln(q,a,b))*smoothstep(1.8,.8,length(b-a)));dm=min(dm,length(q-a));}
    for(int y=-1;y<2;y+=2)for(int x=-1;x<2;x+=2){vec2 a=nd(i+vec2(x,y),fk);m=max(m,smoothstep(w*2.,w*.4,ln(q,c,a))*smoothstep(1.7,.7,length(c-a)));}
    float b=bd(h2(i+fk));m*=.35+1.1*b;m=max(m,smoothstep(w*(3.+7.*b),w*(2.+5.*b),dm)*(.4+b));
    s+=m*smoothstep(0.,.25,z)*smoothstep(1.,.75,z)*(.35+.75*z);}
  s+=cut*.07+.05*fb(p*3.+nRun*.1);
  s*=.9+.1*sin(uv.y*R.y*1.2);
  return vec3(s*1.05);}`);

paint('glyphs', 'columns of made-up signs from round lamps run up and down with their part of the spectrum.', G, `
vec3 img(vec2 p,vec2 uv){
  float W=.205,H=.3;float x=abs(p.x),ci=floor(x/W),b=bd(ci*W/1.9),up=h1(ci+2.)>.5?1.:-1.;
  float y=p.y+up*(nRun*(.12+.25*h1(ci))+nStep*.075*step(.6,h1(ci*3.+1.)));float gi=floor(y/H);vec2 f=vec2(fract(x/W)*6.,fract(y/H)*9.),d=floor(f),u=fract(f)-.5;
  bool in5=d.x<5.&&d.y<8.;float sx=min(d.x,4.-d.x),seed=gi*7.3+ci*31.+floor(nN*.25+h2(vec2(ci,gi)))*3.;
  float h=h2(vec2(sx+seed,d.y*1.7+seed*.37)),bar=step(.8,h2(vec2(d.y+seed,4.)));float o=in5&&(h>.56||bar>0.||(sx==0.&&h2(vec2(seed,9.))>.6))?1.:0.;
  float e=bd(fract(h2(vec2(ci,gi))*.4+ci*W/2.2));float wave=.5+.5*sin(p.y*5.-nRun*4.*up+ci);
  float r=in5?mix(.13,.27+.25*max(b,e),o):0.;float a=smoothstep(r+.06,r-.04,length(u));
  vec3 c=vec3(.03,.028,.01)+a*mix(vec3(.13,.11,.02),vec3(1.,.84,.05)*(.32+.75*e+.4*b*wave+.35*nHit*step(.6,h1(gi+ci+nN))),o);
  c+=o*vec3(.5,.36,.0)*.35*e*exp(-length(u)*2.);return c;}`);

// ---- liquids in two passes: the state of the surface feeds back, then a second shader shows it.
// Drops land on onsets, grow for a moment and push everything aside the way marbling does; the state is mirrored around the middle line.
const DROPS = `
uniform float DX[6], DY[6], DA[6], DB[6], DK[6];
// a drop growing from area DA to DB: a point outside it was nearer the middle by that much area; inside it is the drop (kind DK)
vec2 push(vec2 w, out float kind){ kind = -1.; for (int i = 0; i < 6; i++){ if (DB[i] <= DA[i]) continue; vec2 c = vec2(DX[i], DY[i]), d = w - c; float r2 = dot(d, d);
  if (r2 < DB[i]) { kind = DK[i]; w = c; } else w = c + d * sqrt((r2 - DB[i] + DA[i]) / r2); } return w; }
vec4 S(vec2 w){ return texture(BEFORE, vec2(abs(w.x) * R.y / R.x, w.y) * .5 + .5); }
float psi(vec2 z){ return sin(z.x * 2.1 + GO * .23) * cos(z.y * 1.7 - GO * .19) * .6 + sin(z.x * 5.3 - z.y * 4.1 + GO * .41) * .18 + cos(length(z) * 6. - GO * .5) * .1; }
// a flow without sources, from the curl of psi
vec2 vel(vec2 w){ float e = .01; return vec2(psi(w + vec2(0, e)) - psi(w - vec2(0, e)), psi(w - vec2(e, 0)) - psi(w + vec2(e, 0))) / (2. * e); }
`;
const SHOW = `
uniform sampler2D ST; uniform float KAL, OWN;
vec4 G(vec2 z){ return texture(ST, vec2(abs(z.x) * R.y / R.x, z.y) * .5 + .5); }
`;
/** kind(r, was): the kind of a new drop from a random number (was: the kind of the drop under it, or false); size(bass, r): its radius; same: how often a drop falls on the last one */
export function pour(name, info, group, state, look, { kind, size, same = 0, grow = .7, kal = false, px = 1.4e6, px2 = 6e5 }) {
  const st = shader(kit + DROPS + state, { px: px2, flat: true }), sh = shader(kit + SHOW + look, { px });
  register(name, info, (v, s, ctx) => {
    const k = pulse(v, s), dt = v.rest ? 0 : v.dt || 0, S = v.w / v.h;
    const D = s.pour ||= { list: [], n: 0, quiet: 0, kal: 0, to: 0, turn: 0, last: null, u: { DX: new Float32Array(6), DY: new Float32Array(6), DA: new Float32Array(6), DB: new Float32Array(6), DK: new Float32Array(6) } };
    D.quiet += dt; let bass = 0; for (let i = 0; i < 12; i++) bass += v.b[i] / 12;
    if (dt && (k.n !== D.n || D.quiet > 2.5) && D.list.length < 6) {
      D.n = k.n; D.quiet = 0; const r = size(bass, Math.random()), again = D.last && Math.random() < same;   // again on the same spot: rings in rings, like suminagashi
      D.list.push(D.last = { x: again ? D.last.x : Math.random() * S * .9, y: again ? D.last.y : (Math.random() * 2 - 1) * .85, a: r * r, age: 0, was: 0, kind: kind(Math.random(), again && D.last.kind) });
    }
    if (kal && (k.n / 64 | 0) !== D.turn) { D.turn = k.n / 64 | 0; D.to = D.turn % 2; }   // the kaleidoscope comes and goes by itself, every 64 onsets
    if (kal) D.kal += (D.to - D.kal) * (1 - Math.exp(-dt / 1.5));
    const u = D.u; u.DA.fill(0); u.DB.fill(0);
    D.list.forEach((d, i) => { d.age += dt; const t = Math.min(1, d.age / grow), now = d.a * (1 - (1 - t) * (1 - t)); u.DX[i] = d.x; u.DY[i] = d.y; u.DA[i] = d.was; u.DB[i] = now; u.DK[i] = d.kind; d.was = now; });
    D.list = D.list.filter((d) => d.age < grow);
    const direct = v.direct, tex = v.tex; v.direct = true; st(v, s.state ||= {}, ctx, u); const T = v.tex; v.direct = direct; v.tex = tex;
    sh(v, s, ctx, { ST: { tex: T }, KAL: D.kal, OWN: v.pal === 'orange' ? 1 : 0 });
  }, group);
}

pour('ink', 'drops of water fall into a skin of ink and push it aside in rings; now and then it turns into a kaleidoscope.', G, `
vec4 pic(vec2 p, vec2 uv){
  vec2 q = vec2(abs(p.x), p.y); float kind, e = 2.4 / R.y; vec2 w = push(q, kind);
  w -= DT * (.05 + .4 * LOW) * vel(w);
  vec4 l = S(w - vec2(e, 0)), r = S(w + vec2(e, 0)), d = S(w - vec2(0, e)), u = S(w + vec2(0, e)), m = (l + r + d + u) * .25;
  // where ink meets water the edge frays: a slow grain pushes it sideways, more with the highs
  vec2 g = vec2(r.r - l.r, u.r - d.r), n = vec2(noise(q * 24. + GO * .15), noise(q * 24. + 9. - GO * .15)) - .5;
  vec4 o = S(w + n * DT * (.04 + .2 * HIGH) * min(1., length(g) * 6.));
  if (o.a < .5) o = vec4(.55 + .45 * fbm(q * 2.5), fract(fbm(q * 1.5 + 3.) * 2.), 0, 1);
  o.rg = mix(o.rg, m.rg, clamp(DT * (1. + 7. * noise(q * 9. + GO * .05)), 0., 1.));
  o.b = max(0., o.b - DT * .35);
  if (kind > .5) o = vec4(1, kind - 1., .5, 1); else if (kind >= 0.) o = vec4(0, o.g, 1, 1);
  return vec4(clamp(o.rgb, 0., 1.), 1);
}`, `
vec3 film(float t){ return .5 + .5 * cos(6.2832 * (t * vec3(1., 1.18, 1.37) + vec3(0., .12, .24))); }
vec3 ink(vec2 z){
  vec4 a = G(z); float e = 3. / R.y, hx = G(z + vec2(e, 0)).r - a.r, hy = G(z + vec2(0, e)).r - a.r, k = a.r;
  vec3 nr = normalize(vec3(-hx, -hy, .06)), pig = .34 + .34 * cos(6.2832 * (a.g * .8 + vec3(.6, .45, .25)));
  float th = k * 2.4 + a.g * .5 + .2 * fbm(z * 3. + GO * .04), thin = smoothstep(.02, .25, k) * smoothstep(.75, .25, k);
  vec3 c = pig * smoothstep(.03, .7, k) * (.6 + .4 * film(th)) + film(th * 2.5) * film(th * 2.5) * thin * .45;
  c += vec3(.9, .95, 1.) * pow(max(0., dot(nr, normalize(vec3(.35, .5, 1.)))), 40.) * thin * .6;
  c += vec3(.01, .015, .035) * (1. - k) + vec3(.6, .8, 1.) * a.b * thin * .4;
  return c * (.8 + .4 * LEVEL);
}
vec4 pic(vec2 p, vec2 uv){
  vec3 c = KAL < .99 ? ink(p) : vec3(0);
  if (KAL > .01) c = mix(c, ink(fold(turn(GO * .02) * p, 6.) * 1.25), KAL);
  return vec4(mix(pal(lum(c) * 1.1), c, OWN), 1);
}`, { kind: (r, was) => was === 0 ? 1 + Math.random() : was ? 0 : r < .6 ? 0 : 1 + Math.random(), size: (bass, r) => .05 + .18 * bass + .1 * r, same: .55, kal: true });

paint('star series', 'flat stars in gold, red and pink; the number of points moves on through a series of twelve.', G, `
vec3 cl(float k){k=mod(k,5.);return k<1.?vec3(.93,.72,.25):k<2.?vec3(.97,.95,.88):k<3.?vec3(.83,.16,.13):k<4.?vec3(.95,.48,.12):vec3(.95,.55,.64);}
vec3 man(vec3 c,vec2 p,float S,float n,float of){float r=length(p),a=abs(atan(p.x,p.y));if(r>S*1.3)return c;
  for(int i=0;i<13;i++){float f=float(i),b=bd(.02+f*.07),ff=1.-f/13.5;float Q=S*ff*(.72+.5*b),od=mod(f,2.),m=mod(f,4.)>2.5?n*2.:n,s=PI/m;float t=mod(a+od*s,2.*s)-s;float x=abs(t);
    float in1=mix(.45,.8,h1(f+of+floor(n)))+.1*nHit*od,k=cos(s);
    vec2 u=r*vec2(cos(s-x),sin(s-x)),A=vec2(1,0)*Q,B=Q*in1*vec2(cos(s),sin(s)),e=B-A;float d=((u.x-A.x)*e.y-(u.y-A.y)*e.x)/length(e);
    if(mod(f,3.)>1.5)d=min(r-Q*in1*.95,length(u-vec2(Q*.93,0.))-Q*.09*(.6+b));
    vec3 q=cl(f+of);c=mix(c,q,on(d,0.));c=mix(c,vec3(.03,.15,.17),on(abs(d+.012*S),.0015*S+px*.3)*.8);}
  return c;}
vec3 img(vec2 p,vec2 uv){p.x=abs(p.x);float n=5.+mod(floor(nN/8.),12.),r=length(p),a=abs(atan(p.x,p.y));vec3 c=vec3(.025,.13,.15);
  float ry=step(.5,fract(a*n/PI+.25));c+=vec3(.012,.05,.05)*ry;
  vec2 g=p*7.,i=floor(g);float h=h2(i),d=length(fract(g)-.5);c=mix(c,cl(h*5.),smoothstep(.02,0.,d-.03-.16*bd(h)*step(.35,h)));
  float s=fract(r*2.2-nRun*.35);c=mix(c,vec3(.93,.72,.25),on(abs(s-.5)/2.2,.0015+.004*LEVEL)*.6);
  float ar=R.x/R.y;c=man(c,p-vec2(ar*.76,.5),.36,mod(n+2.,12.)+5.,1.);c=man(c,p-vec2(ar*.76,-.5),.36,mod(n+5.,12.)+5.,3.);
  return man(c,p,.9,n,0.);}`);

paint('chrome', 'poured metal around four glowing panels, whose stripes are the spectrum, and a spiral shell.', G, `
vec3 cr(vec2 n,float s){float z=sqrt(max(0.,1.-dot(n,n)));vec2 e=n*(1.+z)+vec2(.1*sin(nRun*.5+s),.05*nRun);float y=n.y*.9+.25*sin(n.x*3.+s+nRun*.6)+.12*sin(e.y*7.);
  float l=smoothstep(-.9,-.15,y)*.35+smoothstep(-.02,.05,y)*.5-.45*smoothstep(.22,.55,y)+.75*smoothstep(.6,.72,y);l+=.6*pow(z,18.);return vec3(l)*mix(vec3(.72,.78,.95),vec3(1.,.97,.9),clamp(l,0.,1.))+.03;}
vec3 img(vec2 p,vec2 uv){
  float ar=R.x/R.y;vec2 q=vec2(abs(p.x),p.y);float sy=p.y>0.?1.:0.;
  float w1=fb(q*1.5+vec2(0,nRun*.13)),w2=fb(q*1.5+vec2(5.,-nRun*.1)+w1*1.5),e=.012;
  float hh=fb(q*2.+w2*2.2),hx=fb((q+vec2(e,0))*2.+w2*2.2),hy=fb((q+vec2(0,e))*2.+w2*2.2);vec3 c=cr(clamp(vec2(hx-hh,hy-hh)/e*(.35+.25*LOW),-.7,.7),1.)*.55;
  for(int k=0;k<2;k++){float f=float(k);vec2 o=vec2(mix(.62,ar-.42,f),sy>0.?.48:-.48);float id=f+2.*(1.-sy);vec2 u=q-o;vec2 hs=vec2(f>0.?.24:.3,.3)+.012*sin(nRun+id);float d=bx(u,hs-.1)-.1;
    vec3 A=id<.5?vec3(.05,.9,.3):id<1.5?vec3(1.,.2,.05):id<2.5?vec3(.5,.12,.95):vec3(.02,.75,.75),B=id<.5?vec3(0.,.25,.12):id<1.5?vec3(1.,.62,.1):id<2.5?vec3(1.,.88,.15):vec3(.08,.2,.9);
    if(d<0.){float sx=(id==1.||id==2.)?u.y:u.x;float st=sx*22.+.6*sin(u.y*9.+nRun*2.)*LOW,b=bd(.04+.23*id+floor(st+8.)/16.*.22);float s=abs(fract(st)-.5);c=mix(B*.35,A*(.45+1.1*b)+B*.4,smoothstep(.45,.2,s))*(.55+.65*b+.45*nHit);c+=A*.25*exp(-abs(d)*25.);}
    else c+=A*.22*exp(-d*9.)*(.4+LEVEL);
    for(int j=0;j<3;j++){float fj=float(j),r=.05-.011*fj,t=(d-.045-fj*.082-.01*sin(atan(u.y,u.x)*3.+nRun+fj)*(1.+4.*LOW))/r;if(abs(t)<1.){vec2 g=normalize(max(abs(u)-hs+.13,.0001)*sign(u));c=cr(g*t,fj+id)*(1.-.12*fj);c+=A*.35*smoothstep(-.2,-1.,t)*(.4+LEVEL);}}}
  float r=length(q)+1e-4,a=atan(q.x,q.y),lim=.36+.05*LOW;if(r<lim){float t=log(r)*1.55-a/PI*1.+nRun*.12+nStep*.08,f=fract(t)*2.-1.;float rib=.12*sin(a*40.)*(.3+HIGH);vec2 n=q/r*f+vec2(rib*q.y,-rib*q.x)/r;c=cr(clamp(n,-.98,.98)*.98,2.)*(1.-.75*smoothstep(.82,1.,abs(f)));c*=.35+.65*smoothstep(0.,.12,r);}
  else c*=smoothstep(lim-.01,lim+.12,r)*.75+.25;
  return c;}`);

