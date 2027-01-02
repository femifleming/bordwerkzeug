// Pictures after things that were seen on a screen: cut stones and a machine in pieces.
import { paint } from './pics-ink.js';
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

// ---- a grid that simplex noise pulls apart, more the longer it runs
const F2 = (Math.sqrt(3) - 1) / 2, G2 = (3 - Math.sqrt(3)) / 6, DIR = Float32Array.from({ length: 512 }, (_, i) => { const a = ((i & 255) * 97 % 256) / 256 * 6.28318; return i < 256 ? Math.cos(a) : Math.sin(a); }), MIXED = new Uint8Array(512);
{ let r = 7; const a = [...Array(256).keys()]; for (let i = 255; i > 0; i--) { r = (r * 16807) % 2147483647; const j = r % (i + 1); [a[i], a[j]] = [a[j], a[i]]; } for (let i = 0; i < 512; i++) MIXED[i] = a[i & 255]; }
export function simplex(x, y) {
  const k = (x + y) * F2, i = Math.floor(x + k), j = Math.floor(y + k), u = (i + j) * G2, x0 = x - i + u, y0 = y - j + u, a = x0 > y0 ? 1 : 0; let n = 0;
  for (let c = 0; c < 3; c++) { const di = c === 0 ? 0 : c === 1 ? a : 1, dj = c === 0 ? 0 : c === 1 ? 1 - a : 1, X = x0 - di + c * G2, Y = y0 - dj + c * G2; let t = .5 - X * X - Y * Y; if (t > 0) { const g = MIXED[((i + di) & 255) + MIXED[(j + dj) & 255]]; t *= t; n += t * t * (DIR[g] * X + DIR[g + 256] * Y); } }
  return 99 * n;
}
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
