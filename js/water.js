// The sea: one mesh bent along the wave's cross-sections, and the shader that gives water its matter.
import { program, texture, vao } from './gl.js';
import { LUT, NT, NB, B_MAX, TIP, CREST, ROW, SUN, CREST_GLSL, stage, size, bend, crestHeight, crestDepth } from './wave.js';
import { DOME_GLSL } from './sky.js';
const RF = 60, RB = 100, ROWS = RF + NT + RB, SPAN = 900, CURVE = 6;
const CREST_EDGE = CREST_GLSL.slice(CREST_GLSL.indexOf('float sunEdge'), CREST_GLSL.indexOf('float sunSeen'));
const D = `#define NT ${NT}\n#define RF ${RF}\n#define TIP ${TIP}.\n#define CREST ${CREST}.\n#define SPAN ${SPAN}.\n#define CURVE ${CURVE}.\n#define SUNH vec3(${(SUN[0] / Math.hypot(SUN[0], SUN[2])).toFixed(5)},0.,${(SUN[2] / Math.hypot(SUN[0], SUN[2])).toFixed(5)})\n#define SEND ${LUT.P[(Math.round(.33 / 1.7 * (NB - 1)) * NT + NT - 1) * 4 + 3].toFixed(3)}\n`;

const COMMON = `
uniform sampler2D uRip,uFoam; uniform float uTime,uFlow; uniform vec4 uOffA,uOffB;     // offsets of the ripple layers, already wrapped
const mat2 RA=mat2(.966,.259,-.259,.966), RB=mat2(.906,-.423,.423,.906), RC=mat2(.985,.174,-.174,.985);
`;
const VS = D + DOME_GLSL + `layout(location=0) in vec2 aG; uniform sampler2D uLutP,uLutD,uCol; uniform mat4 uVP; uniform vec3 uCam; uniform float uX0,uCols;
` + COMMON + `
out vec3 vP,vN,vTx,vTs; out vec4 vA,vB,vH; out vec3 vC,vS,vG; out vec2 vU; uniform mat4 uShadeM;
vec4 lut(sampler2D s,float b,int r){ float k=clamp(b,0.,1.7)/1.7*${NB - 1}.; int i=int(min(k,${NB - 2}.)); float f=k-float(i); return mix(texelFetch(s,ivec2(r,i),0),texelFetch(s,ivec2(r,i+1),0),f); }
float sn(vec2 p,float kx,float ky,float f){ return sin(p.x*kx+p.y*ky+f); }
float swell(vec2 p,out float line){ float h=0.; line=0.; float off=1.-smoothstep(-74.,-20.,p.y), ins=smoothstep(56.,76.,p.y);
  if(off>0.){ float a=.42*sn(p,.0117,.0061,1.3)+.30*sn(p,-.0071,.0143,4.1)+.24*sn(p,.0263,.0092,2.2)+.15*sn(p,.047,-.019,.5), b=.5+.15*sn(p,.031,.017,.7)+.13*sn(p,-.023,.029,2.9)+.11*sn(p,.063,-.011,5.1)+.08*sn(p,.012,.047,3.3);
    float q=(p.y+14.*a+20.*(b-.5))/56.+.1; float s=.5+.5*cos(6.28318*q); float k=off*(.30+1.45*b)*mix(1.,.40,1.-smoothstep(-2600.,-400.,p.y)); h+=k*(pow(s,2.6)*6.6-1.6); line=-k*pow(s,3.); }
  if(ins>0.){ float a=.55*sn(p,.0151,.0107,.3)+.45*sn(p,-.0262,.0061,1.9), b=.5+.20*sn(p,.0446,.0082,2.2)+.15*sn(p,-.0713,.0051,.9)+.12*sn(p,.019,-.012,4.4); float q=fract((p.y-70.+7.*a+4.*(b-.5))/47.); float w=smoothstep(.32,.62,b*.6+.2+.1*a);
    float s=smoothstep(.0,.80,q)*(1.-smoothstep(.88,.985,q)); h+=ins*s*s*1.75*w*(1.-smoothstep(260.,420.,p.y)); line=ins*w*(q+.001); }
  return h; }
// one column of the mesh: c = stage of breaking, height, bend (worked out once per picture)
vec4 base(float x,int r,vec4 c){
  if(r<0){ float k=float(-r); return vec4(x,0.,60.+1.6*k+.055*k*k+max(0.,k-38.)*max(0.,k-38.)*.62+c.z,0.); }
  if(r>=NT){ float k=float(r-NT+1); return vec4(x,0.,-(60.+3.3*min(k,72.)+(k>72.?237.6*(pow(1.125,k-72.)-1.):0.))+c.z,0.); }
  vec4 q=lut(uLutP,c.x,r); return vec4(x,q.y*c.y,q.x+c.z,q.w); }
// what the crest is like at any place along the wave: height, distance, stage
vec4 crestAt(float x){ float k=clamp((asinh((x-uX0)*sinh(CURVE)/SPAN)/CURVE*.5+.5)*(uCols-1.),0.,uCols-1.001); int i=int(k); return mix(texelFetch(uCol,ivec2(i,3),0),texelFetch(uCol,ivec2(i+1,3),0),k-float(i)); }
vec2 sunGap(vec3 p){ vec3 L=vec3(uSun.x,uSun.y*1.55,uSun.z); vec4 c=crestAt(p.x); float t=max(0.,(p.z-c.y)/-L.z); c=crestAt(p.x+L.x*t); if(p.z<c.y-.4) return vec2(6.-12.*smoothstep(.5,.7,c.z)*smoothstep(.9,1.6,c.x-p.y)*smoothstep(-2.4,-1.3,p.z-c.w),0.); t=max(0.,(p.z-c.y)/-L.z);
  return vec2(p.y+L.y*t-crestAt(p.x+L.x*t).x,t); }
void main(){
  int row=int(aG.y+.5), r=row-RF, ci=int(aG.x+.5); float rr=float(r), sh=sinh(CURVE), gx=aG.x/(uCols-1.)*2.-1., xo=SPAN*sinh(CURVE*gx)/sh, dx=SPAN*CURVE*cosh(CURVE*gx)/sh, x=uX0+xo, e=max(.3,dx*.006);
  vec4 c0=texelFetch(uCol,ivec2(ci,0),0), P=base(x,r,c0), A=base(x-e,r,texelFetch(uCol,ivec2(ci,1),0)), B=base(x+e,r,texelFetch(uCol,ivec2(ci,2),0)); float b=c0.x, h=c0.y, S=r<0?60.-(P.z-c0.z):(r>=NT?SEND-(P.z-c0.z)-60.:mix(P.w,SEND-(P.z-c0.z)-60.,smoothstep(CREST+8.,${ROW[17]}.,rr)));        // behind the crest the water is measured from the open sea, so its pattern is not sheared where the wave breaks
  vec3 p=P.xyz, Tx=B.xyz-A.xyz, Ts; float ln=0.; vec4 d=vec4(-1.,0.,40.,40.); if(r>=0&&r<NT) d=lut(uLutD,b,r); Ts=vec3(0.,d.y*h,d.x);
  if(p.z<-20.||p.z>56.){ float l; float h0=swell(p.xz,ln); Tx.y+=(swell(p.xz+vec2(e,0.),l)-h0)*2.; Ts.y+=(swell(p.xz-vec2(0.,1.),l)-h0)*max(0.,-d.x); p.y+=h0; }
  Tx=normalize(Tx); Ts=normalize(Ts); vec3 N=normalize(cross(Tx,Ts));
  float face=smoothstep(${ROW[3]}.,${ROW[5]}.,rr)*(1.-.75*smoothstep(${ROW[13]}.,${ROW[16]}.,rr))*(1.-smoothstep(${ROW[17]}.,${ROW[18]}.,rr)), lip=smoothstep(${ROW[7]}.,${ROW[9]}.,rr)*(1.-smoothstep(${ROW[13]}.,${ROW[15]}.,rr))*smoothstep(.3,.6,b);
  float calm=mix(1.,.34,face)*mix(1.,.12,lip); vec2 q=vec2(x,S);
  float dz=r<0?1.7-.11*rr:(r>=NT-1?3.3*pow(1.125,max(0.,rr-float(NT)-71.)):abs(lut(uLutP,b,r+1).w-P.w)), step_=max(max(dx*2./(uCols-1.),.22),dz*.8), lod=log2(step_/(46./512.));
  float dist=length(p-uCam);
  float ha=textureLod(uRip,RA*q/46.+uOffA.xy,lod).b-.5, hb=textureLod(uRip,RB*q/13.7+uOffA.zw,lod+1.75).b-.5;
  p+=N*(ha*1.9+hb*.62)*calm*(1.-smoothstep(300.,1500.,dist));
  float ww=smoothstep(1.03,1.20,b)*smoothstep(${ROW[11]}.,${ROW[12]}.,rr)*(1.-smoothstep(${ROW[15]}.,${ROW[17]}.,rr));       // broken water boils
  if(ww>0.){ float u=S-uFlow*.55, w1=sin(x*.93+sin(u*.31+1.)*1.7+uTime*.6)*sin(u*.78+sin(x*.27)*1.9), w2=sin(x*1.9+u*.6+2.+uTime*.9)*sin(u*1.7-x*.5+1.), w3=sin(x*.41+u*.23+4.); float w4=sin(x*.19+1.3)*sin(x*.083+uTime*.13+.4); float bl=.30+.34*w1+.20*w2*(1.-smoothstep(.7,1.4,step_*.8))+.26*w3; p+=(N*.75+vec3(0.,.65,0.))*ww*(bl*1.25+w4*.95*smoothstep(1.1,1.35,b)); }
  float tip=exp(-pow((rr-TIP)/6.5,2.))*smoothstep(.45,.72,b)*(1.-smoothstep(1.0,1.08,b)); if(tip>.01){ float n=sin(x*1.55+uTime*1.1)*.45+sin(x*3.9-uTime*1.9+1.)*.33*(1.-smoothstep(.3,.8,dx*2./(uCols-1.)))+sin(x*.61+2.)*.35; p+=Ts*tip*max(0.,n+.10)*.70*(rr<TIP?1.:-1.); }       // the edge of the lip is never straight
  float torn=smoothstep(TIP-16.,TIP-5.,rr)*(1.-smoothstep(TIP+8.,TIP+22.,rr))*smoothstep(.55,.82,b)*(1.-smoothstep(1.02,1.12,b)); if(torn>.01){ float M=abs(P.w-lut(uLutP,b,int(TIP)).w)-uFlow; p+=N*(smoothstep(-2.5,2.5,rr-TIP)*2.-1.)*torn*((textureLod(uFoam,vec2(x/7.3,M/11.),3.).g-.47)*1.25+(textureLod(uFoam,vec2(x/2.6+.3,M/4.3),3.).g-.47)*.55); }      // lumps of falling water, the same on both faces of the sheet
  if(ln>0.){ float n=textureLod(uFoam,p.xz/9.,max(2.,log2(dx*228./(uCols-1.)*65.)+.6)).g; p.y+=smoothstep(.5,.9,ln)*(n-.35)*.9; }
  vP=p; vN=N; vTx=Tx; vTs=Ts; vA=vec4(x,S,b,rr); vB=vec4(d.z,c0.w,ln,h); vC=vec3(calm,ww,r>=0&&r<NT?d.w:40.); gl_Position=uVP*vec4(p,1.);
  vS=vec3(sunGap(p),abs(P.w-lut(uLutP,b,int(TIP)).w));
  if(p.z<-14.){ float l, g=9., h0=p.y; vec3 L=uSun*vec3(1.,.92,1.); for(int i=0;i<4;i++){ float t=5.+float(i*i)*3.6+float(i)*2.5; vec2 a=p.xz+L.xz*t; g=min(g,h0+L.y*t-swell(a,l)+.25); } if(g<vS.x) vS.xy=vec2(g*1.1,8.); }      // each swell throws its shadow on the water in front of it                                                                                   // what changes slowly is worked out here, once per point of the mesh
  { float M=S-uFlow; vG=vec3(textureLod(uFoam,q/vec2(118.,150.)+vec2(0.,-uFlow/150.),max(1.,log2(step_*8.7))).a,.49,0.); if(face>0.) vG.yz=vec2(textureLod(uFoam,vec2(x/61.,(S-uFlow*.8)/170.)+.6,max(1.,log2(step_*16.8))).g,textureLod(uFoam,vec2(x/41.+.022*sin(M*.031+x*.09),M/340.)+.4,max(1.,log2(step_*25.))).g); vU=(uShadeM*vec4(p,1.)).xy*.5+.5; }
  { vec3 L=p-uCam; float l=length(L); vec3 hd=normalize(vec3(L.x/l,.012,L.z/l)); float w=max(dot(hd,SUNH),0.); w*=w; vH=vec4(mix(vec3(.022,.098,.150),skyBlur(hd,0.)*.70,.35+.4*w*w),1.-exp(-pow(l/2300.,1.35))); }
}`;

const FS = D + DOME_GLSL + COMMON + CREST_EDGE + `
in vec3 vP,vN,vTx,vTs; in vec4 vA,vB,vH; in vec3 vC,vS,vG; in vec2 vU; out vec4 o; uniform vec3 uCam; uniform sampler2D uTrail; uniform vec4 uTrailBox; uniform sampler2D uShade; uniform float uShadeOn;
#define FOAM(uv,k) textureGrad(uFoam,uv,gx*(k),gy*(k))
vec3 rip(vec2 uv,float w,out float v){ vec4 t=texture(uRip,uv); vec2 s=(t.rg*2.-1.)*.9; v=max(0.,t.a*.8-dot(s,s))*w*w; return vec3(s*w,t.b-.5); }
void main(){
#ifdef TORN
  { float d=vS.z, q=smoothstep(.46,.66,vA.z)*(1.-smoothstep(1.03,1.09,vA.z)), M=d-uFlow*.8; vec2 k=vec2(vA.x,M); float n=texture(uFoam,k/vec2(5.2,9.)).g*.62+texture(uFoam,k/vec2(1.9,4.4)+.37).g*.38, f=texture(uFoam,k/vec2(1.15,2.6)+.6).r; if(d<q*(1.55*smoothstep(.40,.64,n)+.42*smoothstep(.35,.75,f))) discard; }      // the edge of the lip is torn into tongues and drops
#endif
  vec3 V=uCam-vP; float dist=length(V); V/=dist; float x=vA.x,S=vA.y,b=vA.z,r=vA.w,Sl=vB.y-S; vec2 q=vec2(x,S),gx=dFdx(q),gy=dFdy(q),gl=vec2(dFdx(Sl),dFdy(Sl));
  float outer=smoothstep(TIP-.5,TIP+1.5,r), onLut=step(0.,r)*step(r,float(NT)-1.);
  // --- ripples, four sizes; what is too small to see becomes roughness
  float v1,v2,v3,v4; vec3 a=rip(RA*q/46.+uOffA.xy,.62,v1), c=rip(RB*q/13.7+uOffA.zw,.62,v2), e=rip(RC*q/4.1+uOffB.xy,.60,v3), f=vec3(0.); v4=.0318; if(dist<115.){ vec4 t=textureGrad(uRip,RA*q/1.37+uOffB.zw,RA*gx/1.37,RA*gy/1.37); vec2 s=(t.rg*2.-1.)*.9; v4=max(0.,t.a*.8-dot(s,s))*.1764; f=vec3(s*.42,t.b-.5); }
  float calm=vC.x, farS=mix(1.,.30,smoothstep(25.,190.,dist)); float gust=vG.x; float am=mix(.62,1.15,gust)*mix(.70,1.,calm);
  vec2 as=a.xy*RA, cs=c.xy*RB*mix(.55,1.,calm), es=e.xy*RC, fs=f.xy*RA; vec2 sl=(as*(.4+.6*calm)+(cs+es+fs)*farS)*am; float var=(v1+(v2+v3+v4)*farS*farS)*am*am+.010*(1.-farS);
  vec3 Ng=normalize(vN), Tx=normalize(vTx), Ts=normalize(vTs), N=normalize(Ng-Tx*sl.x-Ts*sl.y); float nv=dot(N,V); if(nv<.04) N=normalize(N+V*(.04-nv)); nv=max(dot(N,V),.04);
  // --- light
  float seen=sunEdge(vS.xy), NLg=dot(Ng,uSun), NL=dot(N,uSun);
  if(uShadeOn>.5&&all(greaterThan(vU,vec2(.01)))&&all(lessThan(vU,vec2(.99)))) seen*=1.-.88*textureLod(uShade,vU,0.).r;
  seen=mix(seen,1.,outer*smoothstep(-.08,.22,NLg)); float thk=max(vB.x,0.), ga=max(dot(-V,uSun),0.), g2=ga*ga, g8=g2*g2*g2*g2;                                        // looking into the sun the water lights up
  float phase=.66+.62*g2*ga+.75*g8*g8;
  float bump=1.+(a.z*1.15+c.z*.85+e.z*.25)*mix(.75,1.1,calm);                                       // thin and thick spots of the ripples
  float faceW=smoothstep(${ROW[3]}.-8.,${ROW[4]}.,r)*(1.-outer)*onLut, mott=1.; if(faceW>0.) mott+=faceW*(1.1*(vG.y-.49)+.9*(FOAM(vec2(x/23.,(S-uFlow*.9)/31.)+.15,vec2(1./23.,1./31.)).g-.49));
  mott*=1.+clamp((a.y*.8+(c.y*.9+(e.y*.7+f.y*.35)*mix(.45,1.,faceW))*farS)*1.05,-.42,.5)*mix(.22+.42*g2,.52,faceW); bump*=mott;
  float up=Ng.y*.5+.5; vec3 body=vec3(.0003,.0172,.0350)*mix(.62,1.45,up)*mix(.66,1.42,gust)*bump;
  float hol=smoothstep(-.16,.05,a.z+.34*c.z), open=smoothstep(.35,.9,calm), behind=step(float(NT)-20.,r); float direct=seen*smoothstep(-.15,.55,NLg)*mix(1.,mix(mix(.72,.46,behind),1.06,hol),open), sh=max(dot(-V,SUNH),0.);
  body+=mix(vec3(.0012,.050,.064),vec3(.0045,.033,.048),sh*sqrt(sh))*direct*mix(.74,1.28,gust)*bump*(1.+.35*step(float(NT),r));
  if(onLut>0.){ float tk=thk*mix(.80,1.30,smoothstep(3.,13.,thk)), sheet=max(vC.z,0.); body+=mix(vec3(.030,.160,.188),vec3(.080,.168,.180),g2)*exp(-vec3(1.25,.143,.119)*tk)*phase*mix(1.,exp(-sheet*.20),outer*smoothstep(-.22,.12,NLg))*bump; if(outer>0.) body+=vec3(.024,.165,.128)*exp(-vec3(1.1,.26,.24)*sheet)*outer*(.35+.65*seen)*bump; }
  // small lit crests of the ripples
  body+=vec3(.004,.060,.066)*max(0.,a.z*.8+c.z*.9+e.z*.5)*seen*(.35+1.5*ga);
  { float sw=max(-vB.z,0.); body+=mix(vec3(.004,.105,.125),vec3(.030,.130,.140),g2)*smoothstep(.45,1.35,sw)*smoothstep(.05,.45,Ng.z)*phase*bump; }
  // --- reflection
  float rough=sqrt(var+.0012), m1=1.-max(dot(normalize(Ng+N),V),.04), m2=m1*m1, F=min(.02+.62*m2*m2*m1/(1.+9.*rough),.62); vec3 R=reflect(-V,N), sk=skyBlur(vec3(R.x,abs(R.y)*.9+.16+.3*rough,R.z),clamp(.6+log2(1.+14.*rough),.2,2.7));
  sk=mix(sk,vec3(.004,.034,.058),1.-smoothstep(-.16,.10,R.y)); sk*=mix(vec3(1.),vec3(.34,.72,1.02),open*sh*.85); vec3 col=body*(1.-F)+sk*F;      // towards the sun only the glints are cream, the water between them stays blue
  // --- sun glitter
  float lit=seen*smoothstep(-.02,.12,NLg);
  if(lit>.002){ vec2 sg=(as*.42+cs*.62+es*1.20+fs*1.55)*am; float vg=(v1*.18+v2*.38+v3*1.44+v4*2.40)*am*am; vec3 Nh=normalize(Ng-Tx*sg.x-Ts*sg.y); float nh0=dot(Nh,V); if(nh0<.04) Nh=normalize(Nh+V*(.04-nh0));
    vec3 H=normalize(V+uSun); float nh=max(dot(Nh,H),0.001), n2=nh*nh, s2=vg+.0135; NL=dot(Nh,uSun); float Dg=exp((n2-1.)/(2.*s2*n2))/(6.2832*s2*n2*n2), h1=1.-dot(H,V), h2=h1*h1, Fs=.02+.98*h2*h2*h1;
    float gs=Dg*Fs/(4.*max(nv,.12)*max(max(NL,NLg),.18))*max(NL,0.)*4.4*lit*mix(1.,mix(.10,1.,hol),open*smoothstep(6.,20.,dist)); gs=mix(gs,1.3*gs*gs/(gs+1.1),open); col=mix(col,vec3(.70,.615,.480),.95*(1.-exp(-gs*.80))); col+=vec3(1.,.86,.68)*max(gs-3.2,0.)*.035; }
  // --- foam: first where there is any
  float M=S-uFlow; vec2 fq=vec2(x,M); float er=(r-(TIP+3.))/3.6, edge=onLut*exp(-er*er)*smoothstep(.34,.60,b), ln=vB.z; float flat_=1.-smoothstep(${ROW[2]}.,${ROW[4]}.,r), dens=0., soft=0.; vec4 fw=vec4(.5); if(flat_>.001||edge>.01||ln!=0.){ const vec2 k=vec2(1./96.,1./128.); fw=textureGrad(uFoam,fq*k+.17,gx*k,gy*k); dens=smoothstep(.61,.78,fw.g*.55+fw.a*.45)*(.30+.06*smoothstep(8.,60.,vP.z))*flat_; }
  float face=smoothstep(${ROW[3]}.-2.,${ROW[5]}.,r)*(1.-smoothstep(${ROW[8]}.,${ROW[10]}.,r))*smoothstep(.0,.25,b);
  if(face>0.&&vG.z>.46){ vec2 w=vec2(.045*sin(M*.09)+.06*sin(M*.023+x*.21),0.); vec4 st2=FOAM(vec2(x/8.5,M/52.)+w,vec2(5.3/8.5,5.3/52.)/5.3), st3=FOAM(vec2(x/2.7,M/15.)+w*2.1+.3,vec2(1./2.7,1./15.)); float n=st2.g*.60+st3.g*.40; soft=smoothstep(.57,.76,vG.z+.40*(n-.49))*smoothstep(.26,.66,n*.78+.22*st3.b)*.60*face; }        // water drawn up the face carries old foam in broad feathered trails
  float lipO=outer*(1.-smoothstep(CREST+6.,CREST+36.,r))*smoothstep(.36,.68,b);
  if(ln>0.){ float f1=smoothstep(.10,.86,ln); dens=max(dens,f1*f1*1.05+.25*smoothstep(.0,.3,ln)*step(.01,ln)); dens=max(dens,smoothstep(150.,330.,vP.z)*.95); }
  else if(ln<0.) dens=max(dens,smoothstep(.70,1.25,-ln)*.22*smoothstep(.42,.75,fw.g+.15));
  dens=max(dens,vC.y*1.25); dens=max(dens,1.1*smoothstep(.93,1.02,b)*(1.-smoothstep(1.25,1.5,b))*smoothstep(${ROW[2]}.,${ROW[3]}.-4.,r)*(1.-smoothstep(${ROW[3]}.+6.,${ROW[4]}.+4.,r)));
  vec4 T=vec4(0.); { vec2 u=abs(fq-uTrailBox.xy); float e=max(u.x,u.y); if(e<uTrailBox.z) T=textureLod(uTrail,fq*uTrailBox.w,0.)*(1.-smoothstep(uTrailBox.z-6.,uTrailBox.z-.5,e)); }
  float hole=smoothstep(${ROW[4]}.-6.,${ROW[5]}.,r)*(1.-smoothstep(TIP,TIP+3.,r))*step(.84,b), et=(r-TIP)/8., tipF=exp(-et*et)*smoothstep(.62,.90,b)*(1.-smoothstep(1.03,1.12,b));
  if(dens>.05||soft>.004||lipO>.004||T.r+T.g+T.b>.004||hole>0.||edge>.01||tipF>.01){
    vec4 fa=FOAM(fq/8.6,1./8.6), fb=textureGrad(uFoam,RB*fq/27.,RB*gx/27.,RB*gy/27.), l1=vec4(.5); float lace=mix(fa.r,fa.r*.62+fb.r*.5,.6)*(.74+.52*smoothstep(.30,.68,FOAM(fq/5.3+.4,1./5.3).g)), lipA=0.;
    if(lipO>.004||edge>.01||T.r>.004||tipF>.01){ vec2 lu=vec2(x,Sl-uFlow), lx=vec2(gx.x,gl.x), ly=vec2(gy.x,gl.y); const vec2 k1=vec2(1./10.5,1./38.),k2=vec2(1./27.,1./71.); l1=textureGrad(uFoam,lu*k1,lx*k1,ly*k1); float l2=lipO>.004?textureGrad(uFoam,lu*k2+.3,lx*k2,ly*k2).g:.5;
      lipA=smoothstep(.47,.70,l1.g*.46+l2*.30+l1.b*.24+.10*(1.-smoothstep(TIP,CREST+22.,r))+.07*smoothstep(.70,1.,b)); }                                                // the lip: broad veils of white over green glass
    // shading of foam: warm in the sun, lavender in the shade
    float bil=0.; if(vC.y>.02){ float k=S-uFlow*.55; vec2 bq=vec2(x+.35*k,k); bil=(FOAM(bq/9.,.34).g-FOAM(bq/9.+vec2(-.022,.030),.34).g)*2.6+(FOAM(bq/3.1+.3,.74).g-FOAM(bq/3.1+.3+vec2(-.022,.03),.74).g)*.9; bil=clamp(bil,-.45,.4)*vC.y*mix(1.,.30,smoothstep(18.,75.,dist)); }
    float nearC=1.-smoothstep(16.,60.,dist); vec4 fc=nearC>0.?FOAM(fq/2.7+.2,1./2.7):vec4(.45); float inn=clamp(.30+.62*fa.g+.46*(fc.r-.42)*nearC+.24*(l1.b-.5)*(1.-vC.y),0.,1.25);
    float wrap=clamp(seen*(NL*.75+.50)+bil*(.35+.65*seen),0.,1.); vec3 foamC=mix(mix(vec3(.068,.116,.186),vec3(.142,.186,.262),vC.y)*mix(.60,1.30,up)*(.46+1.05*inn),vec3(.745,.640,.510)*(.64+.64*inn),wrap)*(1.+.30*min(bil,0.)); foamC+=vec3(.06,.12,.13)*exp(-thk*.45)*onLut*(1.-outer);  if(tipF>.01) foamC=mix(foamC,mix(vec3(.190,.222,.262),vec3(.640,.560,.455),clamp(inn*1.05-.10+.25*seen,0.,1.)),tipF);
    dens=max(dens,1.15*smoothstep(1.02,1.13,b+.20*(fb.g-.5)+.14*(fa.g-.5))*hole); dens=max(dens,clamp(T.r*1.34-.66*(1.-smoothstep(.28,.62,fb.g*.28+fa.g*.34+.38*fc.r)),0.,1.08)); soft=max(soft,T.g*.40*(.20+.62*fa.g+.40*fc.r)); dens=max(dens,tipF*(.72+.75*(l1.g-.35)+.35*(l1.b-.5)));
    float bub=max(max(T.b*clamp(.12+1.25*(fa.g-.32)+.9*(fc.r-.40)+.5*(l1.b-.5),0.,1.15),T.g*.26),smoothstep(.15,.85,dens)*.7*(1.-flat_*.4)); col+=vec3(.022,.150,.128)*bub*(.40+.80*seen)*(1.-.5*ga);
    float w=.13+.08*smoothstep(20.,140.,dist), fm=smoothstep(1.-dens-w,1.-dens+w+.10,lace+.16*(fa.g-.5)+.06*dens+.34*(fc.r-.42)*nearC); fm=max(fm*smoothstep(0.02,.2,dens)*mix(.80,1.,smoothstep(.35,.8,dens)),soft*clamp(.30+1.15*inn,.35,1.3)); fm=max(fm,lipA*lipO*.86);
    edge*=smoothstep(.30,.72,l1.b*.6+fw.g*.55); fm=max(fm,edge*smoothstep(.25,.7,edge+fa.g*.6));          // white edge where the crest feathers
    col=mix(col,foamC,clamp(fm,0.,1.)); }
  // --- distance: sunlit haze over the water, then the colour of the horizon
  col+=vec3(.007,.021,.025)*ga*sqrt(ga)*(1.-exp(-dist/60.)); col=mix(col,vH.rgb,vH.a);
  float t=col.r+col.g+col.b; if(!(t>=0.&&t<120.)) col=vec3(.01,.07,.11);
  o=vec4(max(col,0.),dist);
}`;

export function createWater(gl, quality = 1) {
  // the mesh is cut into blocks, and only the blocks in front of the camera are drawn
  const CB = 20, NC = Math.round(13 * quality), COLS = NC * CB + 1, half = (COLS - 1) / 2, g = new Float32Array(COLS * ROWS * 2); let i = 0; for (let r = 0; r < ROWS; r++) for (let c = 0; c < COLS; c++) { g[i++] = c; g[i++] = r; }
  const cuts = [0, 22, 42, RF, ...[2, 3, 4, 5, 6, 7, 8, 9, 10, 12, 14, 16, 17].map(k => RF + ROW[k]), RF + NT - 1, RF + NT + 22, RF + NT + 47, RF + NT + 71, ROWS - 1], NR = cuts.length - 1, t0 = cuts.indexOf(RF + ROW[9]), t1 = cuts.indexOf(RF + ROW[14]), id = new Uint32Array((COLS - 1) * (ROWS - 1) * 6), first = new Uint32Array(NR * NC + 1); i = 0;
  for (let k = 0; k < NR; k++) for (let b = 0; b < NC; b++) { first[k * NC + b] = i; for (let r = cuts[k]; r < cuts[k + 1]; r++) for (let c = b * CB; c < (b + 1) * CB; c++) { const a = r * COLS + c, d = a + COLS; id[i++] = a; id[i++] = a + 1; id[i++] = d; id[i++] = d; id[i++] = a + 1; id[i++] = d + 1; } } first[NR * NC] = i;
  // room taken by each group of rows at each stage of breaking: z from, z to, y from, y to
  const ext = new Float32Array(NR * NB * 4); for (let k = 0; k < NR; k++) for (let ib = 0; ib < NB; ib++) { let z0 = 1e9, z1 = -1e9, y0 = 1e9, y1 = -1e9;
    for (let r = cuts[k]; r <= cuts[k + 1]; r++) { const q = r - RF; let z, y = 0; if (q < 0) { const n = -q; z = 60 + 1.6 * n + .055 * n * n + Math.max(0, n - 38) ** 2 * .62; } else if (q >= NT) { const n = q - NT + 1; z = -(60 + 3.3 * Math.min(n, 72) + (n > 72 ? 237.6 * (1.125 ** (n - 72) - 1) : 0)); } else { z = LUT.P[(ib * NT + q) * 4]; y = LUT.P[(ib * NT + q) * 4 + 1]; } z0 = Math.min(z0, z); z1 = Math.max(z1, z); y0 = Math.min(y0, y); y1 = Math.max(y1, y); }
    ext.set([z0 - 1.5, z1 + 1.5, y0 - 2.5, y1 * 1.07 + (z0 < -18 ? 7.5 : z1 > 56 ? 3 : 3.2)], (k * NB + ib) * 4); }
  const va = vao(gl, { 0: [g, 2] }, id), P = program(gl, VS, FS, 'water'), PT = program(gl, VS, '#define TORN\n' + FS, 'torn'), mk = (d, w = NT, h = NB) => texture(gl, { w, h, ifmt: gl.RGBA32F, fmt: gl.RGBA, type: gl.FLOAT, data: d, min: gl.NEAREST, mag: gl.NEAREST }), lp = mk(LUT.P), ld = mk(LUT.D), col = new Float32Array(COLS * 16), cts = [0, 1, 2].map(() => mk(col, COLS, 4)), sh = Math.sinh(CURVE), xs = new Float64Array(COLS), nb = v => Math.max(0, Math.min(NB - 1, v / B_MAX * (NB - 1)));
  let turn = 0; const W = { drawn: 0, tris: i / 3,
    columns(x0) {                                                // breaking, height and bend of the wave for each column, and a little to either side of it
      for (let c = 0; c < COLS; c++) { const a = c / (COLS - 1) * 2 - 1, x = x0 + SPAN * Math.sinh(CURVE * a) / sh, e = Math.max(.3, SPAN * CURVE * Math.cosh(CURVE * a) / sh * .006); xs[c] = x;
        for (let k = 0; k < 3; k++) { const u = k === 0 ? x : k === 1 ? x - e : x + e, o = (k * COLS + c) * 4; col[o] = stage(u); col[o + 1] = size(u); col[o + 2] = bend(u); }
        const b = col[c * 4], f = nb(b), n = Math.min(NB - 2, f | 0), t = f - n, q = (n * NT + CREST) * 4 + 3, o = (3 * COLS + c) * 4; col[c * 4 + 3] = LUT.P[q] * (1 - t) + LUT.P[q + NT * 4] * t; col[o] = crestHeight(x); col[o + 1] = crestDepth(x); col[o + 2] = b; col[o + 3] = col[c * 4 + 2]; }
      turn = (turn + 1) % 3; gl.bindTexture(gl.TEXTURE_2D, cts[turn]); gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, COLS, 4, gl.RGBA, gl.FLOAT, col);
    },
    draw(u) {
      gl.disable(gl.BLEND); gl.enable(gl.DEPTH_TEST); gl.depthFunc(gl.LEQUAL); gl.depthMask(true); gl.disable(gl.CULL_FACE); const all = { ...u, uLutP: lp, uLutD: ld, uCol: cts[turn], uCols: COLS }, torn = []; P.use(all); gl.bindVertexArray(va);
      const m = u.uVP, pl = []; for (const [a, s] of [[0, 1], [0, -1], [1, 1], [1, -1]]) pl.push([m[3] + s * m[a], m[7] + s * m[4 + a], m[11] + s * m[8 + a], m[15] + s * m[12 + a]]); pl.push([m[3], m[7], m[11], m[15]]);
      let from = -1, n = 0, calls = 0; const flush = () => { if (n) { gl.drawElements(gl.TRIANGLES, n, gl.UNSIGNED_INT, from * 4); calls += n; } n = 0; }, box = []; 
      for (let b = 0; b < NC; b++) { const c0 = b * CB, c1 = c0 + CB, cm = c0 + CB / 2, be = [col[c0 * 4 + 2], col[cm * 4 + 2], col[c1 * 4 + 2]]; box.push([xs[c0] - .4, xs[c1] + .4, Math.min(...be) - .6, Math.max(...be) + .6, Math.floor(nb(Math.min(col[c0 * 4], col[c1 * 4]))), Math.ceil(nb(Math.max(col[c0 * 4], col[c1 * 4])))]); }
      for (let k = 0; k < NR; k++) for (let b = 0; b < NC; b++) { const B = box[b]; let z0 = 1e9, z1 = -1e9, y0 = 1e9, y1 = -1e9; for (let ib = B[4]; ib <= B[5]; ib++) { const o = (k * NB + ib) * 4; if (ext[o] < z0) z0 = ext[o]; if (ext[o + 1] > z1) z1 = ext[o + 1]; if (ext[o + 2] < y0) y0 = ext[o + 2]; if (ext[o + 3] > y1) y1 = ext[o + 3]; } z0 += B[2]; z1 += B[3];
        let see = true; for (const q of pl) if (q[0] * (q[0] > 0 ? B[1] : B[0]) + q[1] * (q[1] > 0 ? y1 : y0) + q[2] * (q[2] > 0 ? z1 : z0) + q[3] < 0) { see = false; break; }
        const a = first[k * NC + b], z = first[k * NC + b + 1]; if (!see) { flush(); continue; } if (k >= t0 && k < t1 && B[5] > nb(.46) && B[4] < nb(1.09)) { flush(); torn.push(a, z - a); continue; } if (n && from + n === a) n += z - a; else { flush(); from = a; n = z - a; } }
      flush(); if (torn.length) { PT.use(all); for (let i = 0; i < torn.length; i += 2) { gl.drawElements(gl.TRIANGLES, torn[i + 1], gl.UNSIGNED_INT, torn[i] * 4); calls += torn[i + 1]; } } W.drawn = calls / 3;
    } };
  return W;
}
// the ripple layers scroll with the water; offsets are wrapped here so the shader keeps its precision
export function flowOffsets(flow, t) {
  const f = v => v - Math.floor(v), rot = (c, s, x, y, L) => [f((c * x + s * y) / L), f((-s * x + c * y) / L)];
  // GLSL mat2(a,b,c,d)*v = (a*x+c*y, b*x+d*y)
  const m = (a, b, c, d, x, y, L) => [f((a * x + c * y) / L), f((b * x + d * y) / L)];
  const A = m(.966, .259, -.259, .966, t * .5, -flow + t * .35, 46), B = m(.906, -.423, .423, .906, -t * .35, -flow - t * .3, 13.7), C = m(.985, .174, -.174, .985, t * .22, -flow + t * .28, 4.1), E = m(.966, .259, -.259, .966, -t * .18, -flow - t * .2, 1.37);
  return { uOffA: [...A, ...B], uOffB: [...C, ...E] };
}
