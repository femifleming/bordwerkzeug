// The pufferfish: one shader picture in the liquid group, made with paint() from pics-ink.js.
import { paint } from './pics-ink.js';
const G = 'liquid';

paint('pufferfish', 'it breathes with the loudness, and its gills are notes on a grid of semitones.', G, `
vec3 hue(float x){return .55+.45*cos(6.2832*(x+vec3(0.,.33,.67)));}
vec3 img(vec2 p,vec2 uv){
  p.x=abs(p.x);p.y+=.02*sin(nRun*.9);float ca=vn(p*4.+nRun*.4)+vn(p*7.-nRun*.5);vec3 c=mix(vec3(.01,.12,.25),vec3(.05,.45,.55),uv.y+.25*(ca-1.));c+=vec3(.3,.6,.6)*pow(clamp(1.-abs(ca-1.),0.,1.),12.)*.28;
  float S=.5+.13*LEVEL+.05*nHit,r=length(p*vec2(1.,1.06)),a=atan(p.x,p.y);
  float rows=12.,x=(p.x-S*.8)/.085,y=(p.y+.62)/1.24*rows;if(y>0.&&y<rows&&x>0.){float ro1=floor(y),co=floor(x),b=bd((ro1+.5)/rows*.85),lv=floor(b*(13.-6.*abs(ro1-5.5)/6.)+.5),st=floor(nRun*3.-co*.6),h=h2(vec2(ro1,st));vec2 f=vec2(fract(x),fract(y))-.5;float cell=on(bx(f,vec2(.42,.36))*.085,0.);
    float o=step(co,lv);c=mix(c,hue(ro1/12.)*(.55+.7*b)*mix(1.,.55,co/14.),cell*max(o,step(.74,h)*.5*step(co,lv+9.))*.95);c=mix(c,vec3(1.),cell*step(abs(co-lv),.1)*(.3+.7*nHit));c+=cell*.025;}
  float n=26.,u=a/PI*n,b=bd(abs(fract(floor(u)/n*.5+.1)));float sp=S+(.04+.17*b)*(1.-2.*abs(fract(u)-.5));if(r<sp&&r>=S-.01)c=mix(vec3(.95,.85,.55),vec3(.55,.35,.1),(r-S)/.12);
  if(r<S){vec2 q=p/S;float z=sqrt(max(0.,1.-dot(q,q)));float sh=.35+.65*clamp(dot(vec3(q,z),normalize(vec3(-.1,.7,.6))),0.,1.);vec3 top=mix(vec3(.72,.5,.12),vec3(.3,.18,.05),smoothstep(.42,.55,fb(q*5.+3.))),be=vec3(.97,.94,.85);c=mix(be,top,smoothstep(-.12,.18,q.y+.12*q.x*q.x+.05*sin(q.x*20.)))*sh;
    vec2 gq=q/(.45+.55*z)*9.;float tk=length(fract(gq)-.5);c+=.12*smoothstep(.2,.05,tk);
    vec2 e=q-vec2(.44,.24);float er=length(e),ir=.13+.05*LOW;c=mix(c,vec3(.98,.97,.9),on(er,.235));c=mix(c,vec3(.12,.08,.03),on(abs(er-.24),.012));vec3 iris=mix(vec3(1.,.75,.1),vec3(.1,.6,.5),.5+.5*sin(atan(e.y,e.x)*24.+nRun));c=mix(c,iris,on(er,ir+.05));c=mix(c,vec3(.01),on(er,ir));c=mix(c,vec3(1),on(length(e-vec2(-.05,.07)),.035));
    vec2 m=(q-vec2(0.,-.16))/vec2(.2,.1+.13*LOW);float ml=length(m);c=mix(c,vec3(.8,.42,.35)*(1.1-.3*ml),on(ml-1.,0.));c=mix(c,vec3(.18,.03,.05),on(ml-.66,0.));if(ml<.66&&abs(m.y)>.28)c=vec3(.97,.95,.88)*(q.x<.008?.6:1.);
    c*=.55+.45*smoothstep(0.,.25,z);}
  for(int i=0;i<14;i++){float f=float(i),t=fract(nRun*.12*(1.+h1(f))+h1(f*3.));vec2 o=vec2(1.95*h1(f*7.)+.04*sin(t*20.+f),-1.1+2.3*t);float R0=.012+.05*h1(f*5.)*(.5+bd(h1(f))),d=length(p-o);c+=vec3(.5,.85,.9)*(on(abs(d-R0),.0025)*.7+.5*on(length(p-o-vec2(-.3,.3)*R0),R0*.2));}
  return c;}`);
