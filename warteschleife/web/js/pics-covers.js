// Pictures in the mood of album covers. Everything is drawn here from shapes; only 'collage' looks at a cover, the one of the song.
import { paint } from './pics-ink.js';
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

paint('shards', 'black splinters turn on every beat over a white ground, crossed by thin yellow lines.', G, `
float tri(vec2 p,vec2 a,vec2 b,vec2 c){vec2 e0=b-a,e1=c-b,e2=a-c,v0=p-a,v1=p-b,v2=p-c,q0=v0-e0*clamp(dot(v0,e0)/dot(e0,e0),0.,1.),q1=v1-e1*clamp(dot(v1,e1)/dot(e1,e1),0.,1.),q2=v2-e2*clamp(dot(v2,e2)/dot(e2,e2),0.,1.);
  float s=sign(e0.x*e2.y-e0.y*e2.x);vec2 d=min(min(vec2(dot(q0,q0),s*(v0.x*e0.y-v0.y*e0.x)),vec2(dot(q1,q1),s*(v1.x*e1.y-v1.y*e1.x))),vec2(dot(q2,q2),s*(v2.x*e2.y-v2.y*e2.x)));return -sqrt(d.x)*sign(d.y);}
vec3 img(vec2 p,vec2 uv){
  p.x=abs(p.x);vec3 c=vec3(.965,.96,.945)-.025*fb(p*4.);
  for(int i=0;i<20;i++){float f=float(i),b=bd(f/20.),h=h1(f+3.),t=f*2.4+nRun*(.1+.12*h);float r=.1+1.25*h1(f*3.7);
    vec2 o=vec2(r*1.25*abs(cos(t)),.8*r*sin(t*.8));vec2 q=ro(f*1.9+nStep*(h-.5)*.9+nRun*.1)*(p-o);
    float L=(.16+.55*b)*(.5+h),W=.02+.1*h1(f*9.)*(.4+b);float d=tri(q,vec2(-L,-W*h),vec2(L,W*.4),vec2(-L*.3,W));
    if(i>=15)c=mix(c,vec3(.05),on(abs(d),.0015));else{c=mix(c,vec3(.6),on(d-.012,0.)*.25);c=mix(c,vec3(.04,.04,.05)+.12*step(.5,fract(q.y*60.))*step(.75,h),on(d,0.));}}
  for(int i=0;i<11;i++){float f=float(i),b=bd(f/11.),a=f*.77+.25*sin(nRun*.23+f*2.)+.05*nHit;vec2 n=vec2(cos(a),sin(a));float d=abs(dot(p,n)-.95*(h1(f+40.)-.35)-.12*(b-.3));
    c=mix(c,vec3(.98,.82,.04),on(d,.0018+.007*b*b));}
  float w=texture(WAVES,vec2(clamp(p.x*.5,0.,1.),.25)).r*.6;c=mix(c,vec3(.98,.82,.04),on(abs(p.y-w*.7),.003));
  return c;}`);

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

paint('ink', 'pebbles and specks of white ink with crossing beams, stars, and fountains fed by the bass.', G, `
float peb(vec2 q,float dn){vec2 i=floor(q);float m=0.;for(int y=-1;y<2;y++)for(int x=-1;x<2;x++){vec2 c=i+vec2(x,y);float h=h2(c),g=h2(c+7.);vec2 e=q-c-.5-.35*vec2(sin(h*50.),cos(g*50.));e=ro(h*6.)*e*vec2(1.,1.+g);
    float r=(.12+.34*g)*step(h,dn)*(1.+.3*nHit*step(.8,g));m=max(m,smoothstep(r,r-.1,length(e)+.1*vn(q*5.)));}return m;}
vec3 img(vec2 p,vec2 uv){
  p.x=abs(p.x);float n=fb(p*1.7+vec2(0,nRun*.05)),s=0.;
  float bm=dot(p-vec2(.75,0.),normalize(vec2(1.,-.62))),bw=.07+.13*LOW,be=smoothstep(bw,bw*.5,abs(bm)*(1.+.5*vn(p*9.)));
  vec2 dr=vec2(0,nRun*.06);
  for(int i=0;i<4;i++){float f=float(i),sc=5.*pow(2.,f);s=max(s,peb(p*sc+dr*(f+1.)+f*13.,(.12+.75*smoothstep(.35,.7,n)*(.3+bd(.1+.25*f)*1.3)+be*.5))*(1.-.12*f));}
  s=max(s,be*(.55+.45*step(.45,vn(vec2(bm*160.,dot(p,vec2(.62,1.))*5.-nRun*3.)))));
  for(int i=0;i<34;i++){float f=float(i),t=fract(nRun*(.35+.2*h1(f))+h1(f*2.)),v=(.9+1.3*bd(.02+.3*h1(f)))*(.7+.5*h1(f*7.));vec2 o=vec2(.42+(h1(f*5.)-.5)*1.3*t*v*.6,-1.05+v*2.*t-2.4*t*t);
    float r=(.007+.02*h1(f*11.))*(1.2-t);s=max(s,smoothstep(r+px,r,length((p-o)*vec2(1.,.75))));}
  for(int i=0;i<10;i++){float f=float(i),b=bd(.3+f*.07);vec2 q=abs(p-vec2(1.9*h1(f*3.+1.),.95-.9*h1(f*8.)));float r=.03+.16*b*h1(f+2.);s=max(s,smoothstep(.02,0.,sqrt(q.x)+sqrt(q.y)-sqrt(r)));}
  s*=.86+.14*vn(p*160.);return vec3(s*.97+.02);}`);

paint('lattice', 'a sphere woven from two spirals turns above a landscape and shines on its water.', G, `
vec4 ball(vec2 q,float r){float d=dot(q,q);if(d>r*r){float g=exp(-(sqrt(d)-r)*7.);return vec4(vec3(.45,.65,1.)*g*.35*(.4+LEVEL),0.);}
  vec3 o=vec3(0);float k=0.;for(int s=0;s<2;s++){float z=sqrt(r*r-d)*(s==0?1.:-1.);vec3 n=vec3(q,z)/r;n.yz=ro(.35)*n.yz;float la=asin(clamp(n.y,-1.,1.)),lo=atan(n.x,n.z)/6.2832,m=log(tan(la*.499+.7854));
    float b=bd(.5+la*.3),w=.05+.13*b;float a1=abs(fract(lo*9.+m*1.3+nRun*.16)-.5),a2=abs(fract(lo*9.-m*1.3-nRun*.1-nStep*.12)-.5);
    float h=smoothstep(.5-w,.5-w+.05,a1),g=smoothstep(.5-w*.6,.5-w*.6+.05,a2),l=max(h,g);float li=.35+.65*clamp(dot(n,normalize(vec3(0.,.8,.6))),0.,1.);
    vec3 c=mix(vec3(.95,.55,.2),vec3(.6,.85,1.),g)*li*(s==0?1.:.38)*(.55+b);o=mix(o+c*l*(1.-k),o,0.);k=max(k,l);}
  o+=vec3(1.,.8,.5)*.05/(d*9./r+.1)*(LOW+nHit);return vec4(o,max(k,.35));}
vec3 sky(vec2 p){vec3 c=mix(vec3(.75,.42,.3),vec3(.05,.08,.2),smoothstep(-.4,.8,p.y+.1*fb(vec2(p.x*2.,p.y*7.)+nRun*.05)));c+=step(.9975,h2(floor(p*170.)))*smoothstep(0.,.8,p.y)*.8;
  vec4 b=ball(p-vec2(0,.22),.62+.05*LOW);c=mix(c,b.rgb,b.a)+b.rgb*(1.-b.a);
  for(int i=0;i<4;i++){float f=float(i),x=p.x*(1.2+f*.6)+f*9.+nRun*.02*(f+1.);float h=-.3-f*.055+(.34-.06*f)*(fb(vec2(x,f))-.35)*smoothstep(-.2,1.1,p.x+.2*f)+.05*bd(clamp(p.x*.55,0.,1.))*(f+1.)*.4;c=mix(c,mix(vec3(.42,.27,.3),vec3(.03,.04,.07),f/3.)+.05*vn(p*50.)*(1.-f/4.),smoothstep(px*1.5,0.,p.y-h));}return c;}
vec3 img(vec2 p,vec2 uv){p.x=abs(p.x);float hz=-.48;if(p.y>hz)return sky(p);
  float d=hz-p.y,w=sin(d*90./(d+.25)-nRun*4.+3.*vn(vec2(p.x*4.,d*20.)))*(.01+.05*d*(.5+LOW));vec3 c=sky(vec2(abs(p.x+w),hz+d*1.7+w));return c*vec3(.55,.68,.8)+vec3(.02,.04,.07);}`);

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

paint('collage', 'the cover of this song cut up, mirrored and printed in two tones, behind a curtain of light.', G, `
float im(vec2 u){return dot(texture(IMG,abs(fract(u*.5)*2.-1.)).rgb,vec3(.3,.59,.11));}
vec3 duo(float l,float k){l=clamp(l*1.35-.06,0.,1.);l=smoothstep(0.,1.,l);return k<.34?mix(vec3(.01,.16,.19),vec3(.55,.86,.78),l):k<.67?mix(vec3(.2,.09,.02),vec3(.97,.75,.3),l):mix(vec3(.2,.08,.27),vec3(.92,.79,.62),l);}
vec3 img(vec2 p,vec2 uv){
  float x=abs(p.x),ar=R.x/R.y;vec2 q=vec2(x,p.y);
  vec3 v=vor(q*vec2(2.1,1.5)+vec2(0.,nRun*.08));float b=bd(v.z);vec2 u=ro(floor(v.z*8.)*.785+.1*nStep*(v.z-.5))*(q*(.6+v.z*.9))+v.z*7.+.15*b;
  float l=im(u)*.85+.2*fb(q*8.);vec3 c=duo(l*(.65+.8*b)+.08,fract(v.z*13.));c*=.25+.75*smoothstep(0.,.03+.05*nHit,v.y);c+=.35*b*smoothstep(.09,.03,v.y)*smoothstep(0.,.03,v.y);
  float pw=.17,pc=ar*.62,d=abs(x-pc)-pw*(1.+.12*sin(p.y*6.+nRun));if(d<0.){float t=(x-pc)/pw,cy=sqrt(max(0.,1.-t*t*.8));float bk=im(vec2(t*.35+3.,p.y*.12-nRun*.05))*.6+.7*fb(vec2(asin(clamp(t*.8,-1.,1.))*9.,p.y*1.3-nRun*.2));c=duo(bk*cy*(.75+LOW*.7),.5);c*=.6+.4*step(.42,fb(vec2(t*7.,p.y*2.-nRun*.2)));}
  for(int k=0;k<2;k++){float f=float(k),cx=.36+f*(ar*.86-.36),w=.085;float t=(x-cx)/w;if(abs(t)<1.){float ch=fract(p.y*3.2+(abs(t))*.55-nRun*(.6+f)-nStep*.25),cy=sqrt(1.-t*t);vec3 e=duo(im(vec2(t,p.y)*.5+nRun*.1)*.4+.55*step(.5,ch),ch>.5?.1:.9);c=e*(.25+.9*cy)*(.7+.6*bd(.2+f*.4));c+=.4*pow(cy,14.);}}
  float cw=.24+.12*p.y+.1*LOW,cu=smoothstep(cw,cw*.4,x),fo=.5+.5*sin(x*70.+5.*fb(vec2(x*9.,p.y+nRun*.4))+nRun);float bn=bd(clamp(x*3.,0.,1.));
  c=mix(c,mix(vec3(.95,.72,.35),vec3(1.,.98,.88),fo)*(.35+.5*bn+.55*uv.y+.3*nHit),cu*(.6+.35*fo));
  c+=vec3(1.,.8,.45)*.1*exp(-x*2.)*(LEVEL+nHit);return c*(1.-.22*dot(p,p)*.4);}`);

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

paint('lino', 'black print on white paper: planets, stars, cracked planes, halftones, and the spectrum as a barcode.', G, `
float ht(vec2 q,float g){q=ro(.785)*q*85.;return smoothstep(.12,-.12,length(fract(q)-.5)-.72*sqrt(clamp(g,0.,1.)));}
vec3 img(vec2 p,vec2 uv){
  float ar=R.x/R.y;vec2 q=vec2(abs(p.x),p.y);float ink=0.,j=.006*(vn(q*40.)-.5);
  vec2 bi=floor(q*vec2(3.2,3.)+vec2(.5,nStep*.0));float h=h2(bi+floor(nN/4.)*3.1),b=bd(h);vec2 bf=fract(q*vec2(3.2,3.)+vec2(.5,0));
  if(h>.66){ink=ht(q,(h>.85?bf.x:1.-bf.y)*(.25+1.1*b));if(h>.93)ink=1.-ink;}
  vec2 cp=q-vec2(ar*.56,-.18);vec3 v=vor(ro(.4)*cp*3.6);float pd=max(abs(cp.x*1.+cp.y*.35)-.34,abs(cp.y-cp.x*.4)-.3)+j;
  if(pd<0.){float s=step(.42,v.z);ink=s*.96;float w=.02+.12*bd(v.z)+.06*nHit;ink=mix(1.-ink,ink,smoothstep(w,w+.02,v.y));if(v.z>.8)ink=ht(q,.3+.6*v.x);}
  for(int i=0;i<4;i++){float f=float(i),bb=bd(.1+f*.2);vec2 o=vec2(i==0?ar*.78:i==1?.62:i==2?ar*.95:.95,i==0?.55:i==1?.7:i==2?-.62:.2+.05*sin(nRun*.4));float r=(i==0?.27:.09+.03*f)*(.85+.35*bb),d=length(q-o)-r+j;vec2 u=(q-o)/r;
    if(d<.02){float sh=u.x*.6-u.y*.7,ct=sin((u.y+.25*u.x*u.x+.1*vn(u*4.))*(i==0?34.:20.)+nRun*(i==0?1.:-1.))+sh*2.2;ink=d<0.?step(0.,ct):0.;ink=max(ink,on(abs(d),.003));}
    if(i==0){vec2 e=ro(-.35)*(q-o)*vec2(1.,3.6);float rd=abs(length(e)-r*1.65);if(d>0.||e.y<0.)ink=mix(ink,step(.4,fract(rd*60.)),smoothstep(.055,.05,rd));}}
  for(int i=0;i<16;i++){float f=float(i);vec2 o=vec2(ar*h1(f*3.1+2.),.98-1.35*h1(f*5.3));vec2 u=ro(h1(f)*3.)*(q-o);float n=mod(f,3.)+4.,a=atan(u.y,u.x),r=length(u),S=(.012+.05*h1(f*2.))*(.6+1.2*bd(h1(f*7.)));float s=S*(.35+.65*pow(abs(cos(a*n*.5)),6.));ink=mix(ink,step(.5,1.-step(.8,h1(f*9.))),on(r+j*.4,s));}
  float r=length(q*vec2(1.,1.05)-vec2(0,.12)),a=atan(q.x,q.y-.12);for(int i=0;i<3;i++){float f=float(i),wob=.12*sin(a*(3.+f)+nRun*(1.+f)+f*2.)+.25*(vn(vec2(a*3.,f+r*8.))-.5);float t=r*(13.+f*2.)-a/PI-nRun*.6+wob+f*.33;float d=abs(fract(t)-.5)/13.;if(r<.42+.12*LOW)ink=max(ink*(i==0?step(.45,r):1.),on(d,.0025+.006*bd(r*2.)));}
  if(p.y<-.7&&p.y>-.95){float u=q.x/ar*96./1.02,i=floor(u);float e=bd(i/96.);ink=u<96.?step(fract(u),.12+.85*e)*step(-.95+(p.y>-.92||mod(i,8.)<1.?0.:.03),p.y):0.;}
  ink*=.88+.2*smoothstep(.3,.45,vn(q*130.)+.25*vn(q*20.));vec3 pa=vec3(.955,.945,.92)-.03*fb(q*9.);return mix(pa,vec3(.06,.055,.06),clamp(ink,0.,1.));}`);

paint('geodesic', 'a dome of wire on grey, dots of blue ink behind it and splinters of ice around it.', G, `
const vec3 nc=vec3(-.5,-.809017,.309017);
float geo(vec3 n,float k){for(int i=0;i<4;i++){n.xy=abs(n.xy);n-=2.*min(0.,dot(n,nc))*nc;}n.xy=abs(n.xy);
  vec3 C=vec3(0,.35682,.93417);vec3 q=n/dot(n,C);vec2 u=vec2(q.x,dot(q,vec3(0,.93417,-.35682)));u.y=-u.y;float ir=.381966,h=3.*ir/k;
  float a=ir+u.y,b=ir-.5*u.y+.8660254*u.x,c=ir-.5*u.y-.8660254*u.x;vec3 f=abs(fract(vec3(a,b,c)/h+.5)-.5)*h;return min(f.x,min(f.y,f.z));}
vec3 img(vec2 p,vec2 uv){
  vec2 q=vec2(abs(p.x),p.y);vec3 c=vec3(.68,.69,.7)-.13*length(p)*.7+.04*fb(q*3.);
  vec2 g=ro(.3)*q*17.;vec2 gi=floor(g),gc=ro(-.3)*((gi+.5)/17.);float fd=smoothstep(.32,.68,fb(gc*1.6+vec2(nRun*.12,-nRun*.07)))*(.35+1.1*bd(clamp(length(gc)*.5,0.,1.)))+.25*exp(-abs(length(gc)-fract(nRun*.35)*2.4)*7.);
  c=mix(c,vec3(.06,.25,.78),smoothstep(.05,-.05,length(fract(g)-.5)-.6*fd));
  float sr=.68+.06*LOW,d2=dot(p,p);
  for(int i=0;i<16;i++){float f=float(i),b=bd(f/16.),a=f/16.*PI+.09*sin(nRun*.4+f);vec2 dr=vec2(sin(a),cos(a)),u=vec2(dot(q,vec2(dr.y,-dr.x)),dot(q,dr));float L=.18+.75*b+.12*nHit,t=(u.y-sr*.9)/L,w=.055*(.5+h1(f*3.))*(1.-t)*smoothstep(0.,.25,t+.15);
    if(t>-.1&&t<1.&&abs(u.x)<w){float s=u.x/w;vec3 e=mix(vec3(.8,.9,.97),vec3(.35,.55,.75),step(.15+.3*sin(f*7.),s));e+=.25*step(.86,fract(t*3.+s*.4+f))+.1*nHit;c=mix(c,e,.82);c=mix(c,vec3(1),smoothstep(.12,.02,abs(abs(s)-.95)));}}
  if(d2<sr*sr){float dk=sqrt(d2)/sr;c=mix(c,c*vec3(.72,.76,.82)+.08*(1.-dk),.65);
    for(int s=1;s>=0;s--){float z=sqrt(sr*sr-d2)*(s==0?1.:-1.);vec3 n=vec3(p,z)/sr;n.yz=ro(.5+.15*sin(nRun*.2))*n.yz;n.xz=ro(nRun*.18+nStep*.09)*n.xz;
      float k=4.,e=geo(n,k),fl=(z/sr)*(s==0?1.:-1.),w=(.006+.012*bd(.5+n.y*.45))/max(.35,1.);float l=smoothstep(w+px*2./max(fl,.25),w,e);vec3 a=floor(n*4.);float h=h2(a.xy+a.z*9.);
      if(s==0)c=mix(c,vec3(.85,.93,1.),.55*step(.72-.3*nHit,h)*bd(h*.8)*step(w,e));c=mix(c,s==0?vec3(.06,.07,.09):vec3(.36,.39,.44),l*(s==0?.95:.7));}
    c+=.35*exp(-length(p-vec2(0.,.3)*sr)*6.);}
  c=mix(c,vec3(.06,.07,.09),on(abs(sqrt(d2)-sr),.004));return c;}`);
