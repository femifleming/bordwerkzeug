// Four pictures after things that were seen on a screen: cut stones, a wall of events, a drifting grid, a machine in pieces.
import { paint, pulse } from './pics-ink.js';
import { register, tones } from './visuals.js';
const G = 'seen';

// a stone is a ball cut by the 73 planes of a brilliant; CUT of them have arrived
const STONES = [['garnet', 'Mg₃Al₂(SiO₄)₃', '#8d1230'], ['tanzanite', 'Ca₂Al₃(SiO₄)₃(OH)', '#26349c'], ['spinel', 'MgAl₂O₄', '#4d4a63']];
const PLANES = 73, SHINE = 34;
paint('stones', 'every beat cuts a facet from a grey stone until it is a gem; then it sparkles, and the next one comes.', G, `
uniform float CUT,KIND,GEM;vec4 P[73];vec3 S;
void planes(float kind){S=kind<.5?vec3(1.):kind<1.5?vec3(1.22,.95,.7):vec3(1.02,1.,.9);
  for(int i=0;i<73;i++){float f=float(i),a,e,d;if(i==0){a=0.;e=1.5708;d=.34;}else if(i<9){a=f*.7854;e=.98;d=.58;}else if(i<25){a=(f+.5)*.3927;e=.86;d=.672;}else if(i<33){a=(f+.5)*.7854;e=1.19;d=.545;}else if(i<49){a=f*.3927;e=0.;d=.985;}else if(i<57){a=f*.7854;e=-.855;d=.656;}else{a=(f+.5)*.3927;e=-.76;d=.735;}
    if(kind>1.5&&i>0)d*=.88+.12*abs(sin(2.*a));float am=smoothstep(0.,1.,CUT-mod(f*29.+11.,73.));P[i]=vec4(cos(a)*cos(e),sin(e),sin(a)*cos(e),mix(1.04,d,am));}}
bool hull(vec3 o,vec3 d,out float t,out vec3 n,out float id){float A=dot(d,d),B=dot(o,d),C=dot(o,o)-1.,D=B*B-A*C;if(D<0.)return false;D=sqrt(D);t=(-B-D)/A;float e=(-B+D)/A;n=normalize(o+d*t);id=-1.;
  for(int i=0;i<73;i++){float v=dot(P[i].xyz,d),q=(P[i].w-dot(P[i].xyz,o))/v;if(v<0.){if(q>t){t=q;n=P[i].xyz;id=float(i);}}else e=min(e,q);}return e>t;}
vec3 leave(vec3 o,vec3 d,out float t){float A=dot(d,d),B=dot(o,d);t=(-B+sqrt(max(0.,B*B-A*(dot(o,o)-1.))))/A;vec3 n=normalize(o+d*t);for(int i=0;i<73;i++){float v=dot(P[i].xyz,d);if(v>1e-4){float q=(P[i].w-dot(P[i].xyz,o))/v;if(q<t){t=q;n=P[i].xyz;}}}return n;}
float env(vec3 d){return .5+.5*sin(d.x*7.+sin(d.y*9.+nRun*.3)*1.6+d.z*5.);}
vec3 dye(float l,float k,float w){l=floor(clamp(l,0.,1.)*7.+.5)/7.;if(k<.5)return l<.55?mix(vec3(.2,.0,.05),vec3(.86,.05,.2),l/.55):mix(vec3(.93,.1,.27),vec3(1.,.78,.82),(l-.55)/.45);if(k<1.5)return l<.55?mix(vec3(.05,.03,.3),vec3(.2,.22,.9),l/.55)+vec3(.25,0.,.12)*step(.75,w):mix(vec3(.3,.36,1.),vec3(.93,.93,1.),(l-.55)/.45);
  vec3 g=mix(vec3(.13,.12,.17),vec3(.97),l);return mix(g,.5+.5*cos(6.28*(w*1.7+vec3(0.,.33,.67))),step(.62,w)*.75);}
vec3 one(vec3 c,vec2 q,float kind,float sc){
  planes(kind);float spin=nRun*.35+kind*2.;float tl=.72+.18*sin(nRun*.21);mat2 Y=ro(spin),X=ro(tl);float e=px/sc;
  vec2 g=vec2(q.x-.22,(q.y+1.42)*2.5);float t,id;vec3 n;
  if(length(g)<1.35){vec3 o=vec3(g.x,3.,g.y),d=vec3(.013,-1.,.017);o.xz=Y*o.xz;d.xz=Y*d.xz;if(hull(o/S,d/S,t,n,id)){c=vec3(.635,.66,.675);float r=length(g*vec2(1.,1.15)),k=(1.-smoothstep(.45,.8,r+.12*vn(g*4.)))*GEM;c=mix(c,dye(.5,kind,.1),k*.85);float w=vn(g*vec2(5.,7.)+nRun*vec2(.9,.6))+.6*vn(g*11.-nRun);c=mix(c,vec3(1),step(1.02-.25*LEVEL-.2*nHit,w)*step(r,.55)*GEM);}}
  if(length(q)<1.3){vec3 d=vec3(0,0,-1);d.yz=X*d.yz;d.xz=Y*d.xz;d/=S;
    float cover=0.;bool me=false;vec3 o;for(int i=4;i>=0;i--){vec2 of=i==0?vec2(0):i==1?vec2(e,0):i==2?vec2(-e,0):i==3?vec2(0,e):vec2(0,-e);o=vec3(q+of,3.);o.yz=X*o.yz;o.xz=Y*o.xz;o/=S;bool h=hull(o,d,t,n,id);if(i==0)me=h;else cover+=h?1.:0.;}
    if(me){vec3 pos=o+d*t,vn3=normalize(n/S),li=normalize(vec3(-.5,.75,.6));li.yz=X*li.yz;li.xz=Y*li.xz;float df=clamp(dot(vn3,li),0.,1.);
      vec3 u=pos-0.;float tex=.5*vn(u.xy*3.+u.z*2.)+.5*vn(u.yz*7.+u.x*3.);vec3 rock=(kind<.5?vec3(.56,.47,.49):kind<1.5?vec3(.42,.49,.57):vec3(.47,.46,.51))*(.62+.35*tex+.35*floor(df*4.)/4.);
      float f1=-9.,own=dot(pos,P[max(0,int(id))].xyz)-P[max(0,int(id))].w;for(int i=0;i<73;i++)if(float(i)!=id)f1=max(f1,dot(pos,P[i].xyz)-P[i].w);float edge=id<0.?0.:step(-.022,f1);
      if(id<0.)c=rock;else{vec3 rough=dye(.18+.42*df+.12*tex,kind,0.);
        vec3 rd=normalize(d*S),i2=refract(rd,vn3,.58);vec3 r=normalize(i2/S),a=pos;float L=0.,T0=.62,w=0.;for(int j=0;j<4;j++){vec3 m=leave(a+r*.002,r,t);a+=r*t;float ev=env(r*S+m*1.7+float(j));L+=T0*step(.52,ev)*(.4+.75*ev);w+=ev*.3;r=reflect(r,m);T0*=.62;}
        L=pow(L*.92,1.35)*(.75+.6*LEVEL);L+=.9*step(.86-.1*nHit,env(reflect(rd,vn3)*1.6));c=mix(rough,dye(L,kind,fract(w*1.9)),GEM);c=mix(c,mix(dye(.75,kind,0.),c,.35),edge*(1.-.55*GEM));}
      if(cover<3.5)c=vec3(.06,.05,.08);}}
  for(int i=0;i<4;i++){float f=float(i),k=floor(nRun*2.6+f*.27);vec2 o=(vec2(h2(vec2(k,f)),h2(vec2(f+4.,k)))-.5)*1.25,z=abs(q-o);float sz=(.05+.11*nHit+.08*bd(.5+f*.1))*step(.45,GEM);if(min(z.x,z.y)<e*.6&&max(z.x,z.y)<sz)c=vec3(1);}
  return c;}
vec3 img(vec2 p,vec2 uv){vec3 c=vec3(.862,.845,.832);float ar=R.x/R.y,sx=min(1.45,ar*.72);
  if(ar>1.3&&abs(p.x)>sx*.6)return one(c,(p-vec2(sign(p.x)*sx,.02))/.27,mod(KIND+(p.x>0.?1.:2.),3.),.27);
  return one(c,(p-vec2(-.04,.3))/.56,KIND,.56);}`, { rows: 230,
  more(v, k, s) {
    if (s.cut === undefined) { s.cut = s.to = 3; s.kind = 0; s.gem = 0; s.seen = k.n; s.idle = 0; }
    s.idle += v.isCalm ? v.dt * .3 : v.dt; if (k.n !== s.seen || s.idle > 1.6) { s.seen = k.n; s.idle = 0; s.to += s.to < 12 ? 1.5 : 3.5; }
    if (s.to > PLANES + SHINE * 3) { s.to = s.cut = 0; s.gem = 0; s.kind = (s.kind + 1) % 3; }
    s.cut += (Math.min(s.to, PLANES + 1) - s.cut) * (1 - Math.exp(-v.dt / .09)); s.gem += ((s.to > PLANES ? 1 : 0) - s.gem) * (1 - Math.exp(-v.dt / .5));
    return { CUT: s.cut, KIND: s.kind, GEM: s.gem };
  },
  after(v, s) {
    // bottom desk elements removed for cleaner visualization
  } });

const NOTES = ['c', 'c#', 'd', 'd#', 'e', 'f', 'f#', 'g', 'g#', 'a', 'a#', 'b'];
paint('events', 'rings of small events around the middle, red ones on every hit, over a desk of measurements.', G, `
vec3 img(vec2 p,vec2 uv){
  p.y-=.24;p.x=abs(p.x);float r=length(p)*1.12,a=atan(p.x,p.y)/PI;vec3 c=vec3(.018,.022,.04)+vec3(.03,.02,.07)*exp(-r*2.5);
  for(int k=0;k<4;k++){float f=float(k),r0=k==0?.13:k==1?.3:k==2?.56:.86,w=k==0?.09:k==1?.055:k==2?.1:.075,n=k==0?26.:k==1?44.:k==2?70.:104.,sg=mod(f,2.)*2.-1.;
    vec3 col=k==0?vec3(.62,.45,1.):k==1?vec3(.5,.42,.95):k==2?vec3(.25,.55,.95):vec3(.22,.8,.72);
    float u=a*n,id=floor(u),fr=fract(u),b=bd(fract(id/n*(.5+.5*mod(f+1.,2.))+f*.13)),h=h2(vec2(id,f*7.+floor(nRun*2.5+h1(id+f)*4.)));
    float t=(r-r0)/w,cell=step(.0,t)*step(t,1.)*smoothstep(.06,.12,fr)*smoothstep(.94,.88,fr);
    float sub=step(.18,fract(t*(k==2?3.:4.))),e=.09+.16*h+step(.8-.5*b,h)*(.25+1.1*b)*step(.12,b);
    vec3 z=col*e;float red=step(.72,h2(vec2(id+f*31.,nN)))*nHit*(k==2||k==1?1.:.35);z=mix(z,vec3(1.,.26,.27),red);z+=vec3(.7,.8,.9)*step(.93,h)*b*step(.5,t);c+=cell*mix(.6,1.,sub)*z;
    c+=col*.32*(on(abs(r-r0+.008),.0012)+on(abs(r-r0-w-.008),.0012));c+=col*.5*step(abs(r-r0-w-.022),.007)*step(fract(a*n*(k==3?1.:2.)),.12);
    float L=(k==3?.75:.2)*b*(.35+h1(id*1.7+f)),q=(r-r0-w-.035)/max(L,.01);if(q>0.&&q<1.){float ls=abs(fract(u*3.)-.5),da=vn(vec2(r*34.-nRun*7.,floor(u*3.)*3.7+f));c+=mix(col,vec3(1.,.3,.3),red*.7)*smoothstep(.34,.1,ls)*smoothstep(.3,.62,da)*(1.-q)*(.35+1.5*b);}
    float gl=exp(-abs(r-r0-w*.5)*16.);c+=col*gl*.09*(.4+3.*b*b);}
  float fl=fb(vec2(a*14.+nRun*.2,r*9.-nRun*.9));c+=vec3(.45,.3,.9)*smoothstep(.55,.8,fl)*exp(-r*3.2)*(.5+1.6*LOW);
  float hub=smoothstep(.1,.02,r);c+=vec3(.7,.55,1.)*hub*(.08+.9*LOW*LOW+.4*nHit)*step(.3,fract(r*70.-nRun*2.));
  c+=vec3(.12,.16,.25)*on(abs(fract(a*6.+.5)-.5)*r*.5,.0008)*step(.2,r)*.6;return c*(.4+.6*smoothstep(-1.24,-.75,p.y));}`, {
  after(v, s, g, k) {
    const { w, h, d } = v, P = s.desk ||= { l: new Float32Array(180), r: new Float32Array(180), e: new Float32Array(180), i: 0, acc: 0, hits: new Float32Array(96), n: 0, at: [], top: -60 }, q = tones(), own = v.pal === 'orange';
    const [LINE, SOFT, LIT, RED, PAN, TWO] = own ? ['rgba(140,160,210,.16)', '#5d6784', '#cfd8ee', '#ec4a4c', 'rgba(9,11,20,.82)', '#56c9b4'] : [q.FB, q.DIM, q.INK, q.ORANGE, q.BG, q.ORANGE];
    if (v.dt) { P.acc += v.dt * 30; while (P.acc >= 1) { P.acc--; P.i = (P.i + 1) % 180; P.l[P.i] = 1 + v.l / 60; P.r[P.i] = 1 + v.r / 60; P.e[P.i] = k.level; } }
    if (k.n !== P.n) { P.n = k.n; P.hits[k.n % 96] = .35 + Math.min(.65, k.level * 1.4); P.at.push(performance.now()); if (P.at.length > 40) P.at.shift(); }
    const now = performance.now(), ph = Math.min(h * .27, 170 * d), top = h - ph - 8 * d, gap = 6 * d, n = 6, pw = Math.min((w - gap * (n + 1)) / n, 230 * d), x0 = (w - pw * n - gap * (n - 1)) / 2;
    let hi = 0; for (let i = 1; i < 96; i++) if (v.b[i] > v.b[hi]) hi = i; const hz = 30 * (16000 / 30) ** (hi / 95), midi = Math.round(69 + 12 * Math.log2(hz / 440)); P.top = Math.max(P.top, v.pl, v.pr);
    const box = (i, name, val) => { const x = x0 + i * (pw + gap); v.box(x, top, pw, ph, PAN); g.strokeStyle = LINE; g.lineWidth = d; g.strokeRect(Math.round(x) + .5, Math.round(top) + .5, Math.round(pw), Math.round(ph)); v.text(name, x + 7 * d, top + 10 * d, SOFT, 'left', 8); v.text(val, x + pw - 7 * d, top + 10 * d, LIT, 'right', 8); return x + 7 * d; };
    const iw = pw - 14 * d, y0 = top + 20 * d, ih = ph - 28 * d, db = (x) => x <= -59.5 ? '-inf' : x.toFixed(1);
    const curve = (x, a, c) => { g.strokeStyle = c; g.lineWidth = d; g.beginPath(); for (let i = 0; i < 180; i++) { const y = y0 + ih * (1 - Math.min(1, a[(P.i + 1 + i) % 180])); i ? g.lineTo(x + i / 179 * iw, y) : g.moveTo(x, y); } g.stroke(); };
    let x = box(0, 'level, 6 s', db(Math.max(v.l, v.r)) + ' dB'); curve(x, P.l, LIT); curve(x, P.r, TWO);
    x = box(1, 'spectrum', Math.round(hz) + ' Hz'); for (let i = 0; i < 48; i++) { const e = Math.max(v.b[i * 2], v.b[i * 2 + 1]); v.box(x + i * iw / 48, y0 + ih * (1 - e), iw / 48 - d, ih * e, Math.abs(i - hi / 2) < 1 ? RED : LIT); }
    x = box(2, 'hits', String(k.n)); for (let i = 0; i < 96; i++) { const e = P.hits[i], a = (k.n - i + 960000) % 96; g.globalAlpha = e ? Math.max(.12, e * (1 - a / 110)) : 1; v.box(x + (i % 16) * iw / 16, y0 + (i / 16 | 0) * ih / 6, iw / 16 - d, ih / 6 - d, e ? RED : LINE); } g.globalAlpha = 1;
    x = box(3, 'bands over time', Math.round(k.level * 100) + '%');
    if (!P.map) { P.map = document.createElement('canvas'); P.map.width = 90; P.map.height = 24; P.mg = P.map.getContext('2d'); P.mx = 0; P.ma = 0; }
    P.ma += v.dt * 15; if (P.ma >= 1) { P.ma = 0; P.mx = (P.mx + 1) % 90; P.mg.clearRect(P.mx, 0, 1, 24); for (let i = 0; i < 24; i++) { P.mg.globalAlpha = Math.min(1, Math.max(v.b[i * 4], v.b[i * 4 + 2]) ** 1.5 * 1.3); P.mg.fillStyle = LIT; P.mg.fillRect(P.mx, 23 - i, 1, 1); } }
    { const m = P.mx + 1, sm = g.imageSmoothingEnabled; g.imageSmoothingEnabled = false; if (m < 90) g.drawImage(P.map, m, 0, 90 - m, 24, x, y0, iw * (90 - m) / 90, ih); g.drawImage(P.map, 0, 0, m, 24, x + iw * (90 - m) / 90, y0, iw * m / 90, ih); g.imageSmoothingEnabled = sm; }
    let cor = 0, ll = 1e-6, rr = 1e-6; for (let i = 0; i < 256; i++) { cor += v.wl[i] * v.wr[i]; ll += v.wl[i] ** 2; rr += v.wr[i] ** 2; } cor /= Math.sqrt(ll * rr);
    x = box(4, 'left and right', cor.toFixed(2)); for (const [a, c] of [[v.wl, LIT], [v.wr, TWO]]) { g.strokeStyle = c; g.beginPath(); for (let i = 0; i < 256; i += 2) { const y = y0 + ih / 2 - a[i] * ih / 2; i ? g.lineTo(x + i / 255 * iw, y) : g.moveTo(x, y); } g.stroke(); }
    x = box(5, 'numbers', ''); const last = P.at.filter((t) => now - t < 5000).length; [['highest', db(P.top) + ' dB'], ['hits per second', (last / 5).toFixed(1)], ['strongest note', midi > 0 ? NOTES[midi % 12] + (Math.floor(midi / 12) - 1) : 'none'], ['tempo', v.beat ? Math.round(v.beat) + ' bpm' : 'unknown'], ['at', `${v.t / 60 | 0}:${String(Math.floor(v.t % 60)).padStart(2, '0')}`]].forEach(([a, b], i) => { const y = y0 + (i + .5) * ih / 5; v.text(a, x, y, SOFT, 'left', 9); v.text(b, x + iw, y, LIT, 'right', 10, 500); });
  } });

// ---- a grid that simplex noise pulls apart, more the longer it runs
const F2 = (Math.sqrt(3) - 1) / 2, G2 = (3 - Math.sqrt(3)) / 6, DIR = Float32Array.from({ length: 512 }, (_, i) => { const a = ((i & 255) * 97 % 256) / 256 * 6.28318; return i < 256 ? Math.cos(a) : Math.sin(a); }), MIXED = new Uint8Array(512);
{ let r = 7; const a = [...Array(256).keys()]; for (let i = 255; i > 0; i--) { r = (r * 16807) % 2147483647; const j = r % (i + 1); [a[i], a[j]] = [a[j], a[i]]; } for (let i = 0; i < 512; i++) MIXED[i] = a[i & 255]; }
export function simplex(x, y) {
  const k = (x + y) * F2, i = Math.floor(x + k), j = Math.floor(y + k), u = (i + j) * G2, x0 = x - i + u, y0 = y - j + u, a = x0 > y0 ? 1 : 0; let n = 0;
  for (let c = 0; c < 3; c++) { const di = c === 0 ? 0 : c === 1 ? a : 1, dj = c === 0 ? 0 : c === 1 ? 1 - a : 1, X = x0 - di + c * G2, Y = y0 - dj + c * G2; let t = .5 - X * X - Y * Y; if (t > 0) { const g = MIXED[((i + di) & 255) + MIXED[(j + dj) & 255]]; t *= t; n += t * t * (DIR[g] * X + DIR[g + 256] * Y); } }
  return 99 * n;
}
register('dots', 'a grid of points, large in the middle, pulled apart by noise that grows until a loud moment.', (v, s, g) => {
  const k = pulse(v, s), { w, h, d } = v, q = tones();
  if (!s.c) { s.scale = Math.min(1, 1200 / w); s.c = document.createElement('canvas'); s.c.width = Math.ceil(w * s.scale); s.c.height = Math.ceil(h * s.scale); s.g = s.c.getContext('2d', { alpha: false }); s.g.fillStyle = q.BG; s.g.fillRect(0, 0, s.c.width, s.c.height); s.T = 0; s.grow = 0; }
  s.T += v.dt * (v.isCalm ? 6 : 22 + 90 * k.level + 60 * k.hit); s.grow = Math.min(200, s.grow + v.dt * (10 + 70 * k.level)); if (s.grow > 90 && k.hit > .97 && k.level > k.soft * 1.15) s.grow = 0;
  const c = s.g, f = d * s.scale, W = w / d, H = h / d; c.setTransform(1, 0, 0, 1, 0, 0); c.globalAlpha = v.dt ? 1 - Math.pow(.12, v.dt * 4) : 1; c.fillStyle = q.BG; c.fillRect(0, 0, s.c.width, s.c.height); c.globalAlpha = 1; c.setTransform(f, 0, 0, f, s.c.width / 2, s.c.height / 2);
  const layers = 2, amp = 2 + s.grow / 10, far = Math.hypot(W, H) / 2, reach = Math.max(500, far / 2.4);
  for (let L = layers - 1; L >= 0; L--) {
    const rows = Array.from({ length: 12 }, () => []), t = s.T / 50 + L * 40;
    for (let x = 7; x < W / 2 + 20; x += 20) for (let y = 7 - Math.ceil(H / 28) * 14; y < H / 2 + 20; y += 20) {
      const m = Math.hypot(x, y), e = v.band(Math.min(1, m / far)), r = (4 - m / reach) * (.45 + 1.15 * e + .3 * k.hit) * (L ? .7 : 1); if (r < .35) continue;
      const a = simplex(x / 30 / (1 + L) + t, y / 30 / (1 + L)) * amp * (1 + L * .8), b = simplex(y / 30 / (1 + L) - t, x / 30 / (1 + L) + 9) * amp * (1 + L * .8);
      rows[Math.max(0, Math.min(11, (1 - m / far) * (.35 + .9 * e) * 14 | 0))].push(x + a, y + b, r);
    }
    rows.forEach((p, i) => { c.fillStyle = v.col(L / 4 + .1, .2 + i / 14 * (L ? .55 : .8)); c.beginPath(); for (let j = 0; j < p.length; j += 3) { const r = p[j + 2], X = p[j], Y = p[j + 1]; if (r < 1.9) c.rect(X - r * .9, Y - r * .9, r * 1.8, r * 1.8); else { c.moveTo(X + r, Y); c.arc(X, Y, r, 0, 6.2832); } } c.fill(); });
  }
  const cw = s.c.width / 2, ch = s.c.height; g.imageSmoothingEnabled = true; g.drawImage(s.c, cw, 0, cw, ch, w / 2, 0, w / 2, h);
  g.save(); g.scale(-1, 1); g.drawImage(s.c, cw, 0, cw, ch, -w / 2, 0, w / 2, h); g.restore(); g.imageSmoothingEnabled = false;
}, G);

paint('graf', 'a machine of plates, rods and ribs that folds, breaks and shakes on every hit and with single bands.', G, `
float A1,A2,A3,O1,O2,O3,B1,B2,B3,B4;
float bo(vec3 q,vec3 b){q=abs(q)-b;return length(max(q,0.))+min(max(q.x,max(q.y,q.z)),0.);}
float jump(float k){float n=floor(nStep+.001);return mix(h1(n*3.1+k),h1((n+1.)*3.1+k),smoothstep(0.,1.,fract(nStep+.001)));}
float mp(vec3 p){
  float d=9.;vec3 q=p;q.yz=ro(A3)*q.yz;
  float sl=floor(q.y*7.);q.x+=(h1(sl+floor(nN))-.5)*.5*nHit;
  for(int i=0;i<4;i++){float f=float(i);q=abs(q)-vec3(O1,O2,O3)*(1.-.17*f);q.xy=ro(A1+f*.35)*q.xy;q.xz=ro(A2-f*.25)*q.xz;
    d=min(d,bo(q,vec3(.27+.35*B1,.018,.13)*(1.-.13*f)));
    d=min(d,max(length(q.xz-vec2(.12,.03))-.016,abs(q.y)-.22-.6*B2));
    vec3 u=q;float c=clamp(floor(u.x/.045+.5),-5.,5.);u.x-=c*.045;d=min(d,bo(u-vec3(0,.05,0),vec3(.008,.05+.16*bd(.3+abs(c)*.05+f*.08),.09)));
    if(i==1)d=min(d,max(abs(length(q.yz)-.2-.15*B3)-.018,abs(q.x)-.035));}
  d=min(d,bo(q,vec3(.05,.05,.12+.6*B4)));return d;}
vec3 img(vec2 p,vec2 uv){
  p.x=abs(p.x);float sh=nHit*nHit;p+=.03*sh*vec2(0.,h1(nN+floor(nRun*30.))-.5);
  B1=bd(.06);B2=bd(.3);B3=bd(.55);B4=bd(.8);A1=(jump(1.)-.5)*1.9+.25*B2;A2=(jump(2.)-.5)*1.7+nRun*.05;A3=(jump(3.)-.5)*.9+.3*sin(nRun*.3);O1=.14+.34*jump(4.)+.22*B1;O2=.1+.26*jump(5.)+.15*B3;O3=.08+.22*jump(6.);
  float zoom=2.5-.35*sh+.4*(jump(7.)-.5);vec3 o=vec3(0,0,-zoom),d=normalize(vec3(p,2.05));float t=max(.5,zoom-1.7),h=0.;int i=0;float near=9.;for(;i<58;i++){h=mp(o+d*t);near=min(near,h/t);if(h<.0012*t||t>zoom+1.9)break;t+=h*.86;}
  float g=.055+.05*(1.-length(p)*.6)+.02*fb(p*4.);g+=.05*step(.985,fract(p.y*8.+jump(9.)))*.6;vec3 c=vec3(g);c+=.05*exp(-near*60.);
  if(h<.004*t){vec3 q=o+d*t;vec2 e=vec2(.0015,-.0015);vec3 n=normalize(e.xyy*mp(q+e.xyy)+e.yyx*mp(q+e.yyx)+e.yxy*mp(q+e.yxy)+e.xxx*mp(q+e.xxx));
    vec3 l=normalize(vec3(.35,.8,-.6)),r=reflect(d,n);float ao=1.-float(i)/64.,df=clamp(dot(n,l),0.,1.),st=.5+.5*sin(r.y*9.+r.x*4.+nRun);
    float m=.1+.38*df+.42*st*st*clamp(.4+r.y*.6,0.,1.)+1.1*pow(clamp(dot(r,l),0.,1.),22.);m*=ao*(.8+.5*LEVEL)*(.88+.2*vn(q.xy*60.+q.z*40.));c=mix(vec3(m)*vec3(.97,1.,1.03),vec3(g),smoothstep(zoom,zoom+2.2,t));}
  return c*(1.+.5*sh);}`);
