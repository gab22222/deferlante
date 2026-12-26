// The sea: one mesh bent along the wave's cross-sections, and the shader that gives water its matter.
import { program, texture, vao } from './gl.js';
import { LUT, NT, NB, TIP, CREST, ROW, SUN, WAVE_GLSL, CREST_GLSL } from './wave.js';
import { DOME_GLSL } from './sky.js';
const RF = 60, RB = 100, ROWS = RF + NT + RB, SPAN = 900, CURVE = 6;
const CREST_EDGE = CREST_GLSL.slice(CREST_GLSL.indexOf('float sunEdge'), CREST_GLSL.indexOf('float sunSeen'));
const D = `#define NT ${NT}\n#define RF ${RF}\n#define TIP ${TIP}.\n#define CREST ${CREST}.\n#define SPAN ${SPAN}.\n#define CURVE ${CURVE}.\n#define SUNH vec3(${(SUN[0] / Math.hypot(SUN[0], SUN[2])).toFixed(5)},0.,${(SUN[2] / Math.hypot(SUN[0], SUN[2])).toFixed(5)})\n#define SEND ${LUT.P[(Math.round(.33 / 1.7 * (NB - 1)) * NT + NT - 1) * 4 + 3].toFixed(3)}\n`;

const COMMON = `
uniform sampler2D uRip,uFoam; uniform float uTime,uFlow; uniform vec4 uOffA,uOffB;     // offsets of the ripple layers, already wrapped
const mat2 RA=mat2(.966,.259,-.259,.966), RB=mat2(.906,-.423,.423,.906), RC=mat2(.985,.174,-.174,.985);
`;
const VS = D + DOME_GLSL + `layout(location=0) in vec2 aG; uniform sampler2D uLutP,uLutD; uniform mat4 uVP; uniform vec3 uCam; uniform float uX0;
` + COMMON + WAVE_GLSL + CREST_GLSL + `
out vec3 vP,vN,vTx,vTs; out vec4 vA,vB,vH; out vec3 vC; out vec2 vS;
vec4 lut(sampler2D s,float b,int r){ float k=clamp(b,0.,1.7)/1.7*${NB - 1}.; int i=int(min(k,${NB - 2}.)); float f=k-float(i); return mix(texelFetch(s,ivec2(r,i),0),texelFetch(s,ivec2(r,i+1),0),f); }
float sn(vec2 p,float kx,float ky,float f){ return sin(p.x*kx+p.y*ky+f); }
float swell(vec2 p,out float line){ float h=0.; line=0.; float off=1.-smoothstep(-74.,-20.,p.y), ins=smoothstep(56.,76.,p.y);
  if(off>0.){ float a=.42*sn(p,.0117,.0061,1.3)+.30*sn(p,-.0071,.0143,4.1)+.24*sn(p,.0263,.0092,2.2)+.15*sn(p,.047,-.019,.5), b=.5+.15*sn(p,.031,.017,.7)+.13*sn(p,-.023,.029,2.9)+.11*sn(p,.063,-.011,5.1)+.08*sn(p,.012,.047,3.3);
    float q=(p.y+14.*a+20.*(b-.5))/56.+.1; float s=.5+.5*cos(6.28318*q); float k=off*(.30+1.45*b)*mix(1.,.40,1.-smoothstep(-2600.,-400.,p.y)); h+=k*(pow(s,2.6)*5.0-1.25); line=-k*pow(s,3.); }
  if(ins>0.){ float a=.55*sn(p,.0151,.0107,.3)+.45*sn(p,-.0262,.0061,1.9), b=.5+.20*sn(p,.0446,.0082,2.2)+.15*sn(p,-.0713,.0051,.9)+.12*sn(p,.019,-.012,4.4); float q=fract((p.y-70.+7.*a+4.*(b-.5))/47.); float w=smoothstep(.32,.62,b*.6+.2+.1*a);
    float s=smoothstep(.0,.80,q)*(1.-smoothstep(.88,.985,q)); h+=ins*s*s*1.75*w*(1.-smoothstep(260.,420.,p.y)); line=ins*w*(q+.001); }
  return h; }
struct Pt{ vec3 p; float S,b,h; };
Pt base(float x,int row){ Pt o; o.b=stageAt(x); o.h=sizeAt(x); float be=bendAt(x); int r=row-RF; float dummy;
  if(r<0){ float k=float(-r); float z=60.+1.6*k+.055*k*k+max(0.,k-38.)*max(0.,k-38.)*.62; o.p=vec3(x,0.,z+be); o.S=60.-z; }
  else if(r>=NT){ float k=float(r-NT+1); float z=60.+3.3*min(k,72.)+(k>72.?237.6*(pow(1.125,k-72.)-1.):0.); o.p=vec3(x,0.,-z+be); o.S=SEND+z-60.; }
  else { vec4 q=lut(uLutP,o.b,r); o.p=vec3(x,q.y*o.h,q.x+be); o.S=mix(q.w,SEND-q.x-60.,smoothstep(CREST+8.,${ROW[17]}.,float(r))); }        // behind the crest the water is measured from the open sea, so its pattern is not sheared where the wave breaks
  o.p.y+=swell(o.p.xz,dummy); return o; }
void main(){
  int row=int(aG.y+.5), r=row-RF; float sh=sinh(CURVE); float xo=SPAN*sinh(CURVE*aG.x)/sh, dx=SPAN*CURVE*cosh(CURVE*aG.x)/sh; float x=uX0+xo;
  Pt P=base(x,row); float e=max(.3,dx*.006); Pt A=base(x-e,row),B=base(x+e,row); vec3 Tx=normalize(B.p-A.p), Ts; float ln; swell(P.p.xz,ln);
  vec4 d=vec4(-1.,0.,40.,40.); if(r>=0&&r<NT) d=lut(uLutD,P.b,r); Ts=vec3(0.,d.y*P.h,d.x); { float dm; float z0=P.p.z; Ts.y+=(swell(vec2(x,z0-.6),dm)-swell(vec2(x,z0+.6),dm))/1.2*max(0.,-d.x); } Ts=normalize(Ts);
  vec3 N=normalize(cross(Tx,Ts));
  float rr=float(r), face=smoothstep(${ROW[3]}.,${ROW[5]}.,rr)*(1.-smoothstep(${ROW[17]}.,${ROW[18]}.,rr)), lip=smoothstep(${ROW[7]}.,${ROW[9]}.,rr)*(1.-smoothstep(${ROW[14]}.,${ROW[16]}.,rr))*smoothstep(.3,.6,P.b);
  float calm=mix(1.,.34,face)*mix(1.,.12,lip); vec2 q=vec2(x,P.S);
  float dz=r<0?1.7-.11*rr:(r>=NT-1?3.3*pow(1.125,max(0.,rr-float(NT)-71.)):abs(lut(uLutP,P.b,r+1).w-P.S)), step_=max(max(dx/130.,.22),dz*.8), lod=log2(step_/(46./512.));
  float dist=length(P.p-uCam);
  float ha=textureLod(uRip,RA*q/46.+uOffA.xy,lod).b-.5, hb=textureLod(uRip,RB*q/13.7+uOffA.zw,lod+1.75).b-.5;
  P.p+=N*(ha*1.9+hb*.62)*calm*(1.-smoothstep(300.,1500.,dist));
  float ww=smoothstep(1.03,1.20,P.b)*smoothstep(${ROW[11]}.,${ROW[12]}.,rr)*(1.-smoothstep(${ROW[15]}.,${ROW[17]}.,rr));       // broken water boils
  if(ww>0.){ float u=P.S-uFlow*.55, w1=sin(x*.93+sin(u*.31+1.)*1.7+uTime*.6)*sin(u*.78+sin(x*.27)*1.9), w2=sin(x*1.9+u*.6+2.+uTime*.9)*sin(u*1.7-x*.5+1.), w3=sin(x*.41+u*.23+4.); float w4=sin(x*.19+1.3)*sin(x*.083+uTime*.13+.4); float bl=.30+.34*w1+.20*w2*(1.-smoothstep(.7,1.4,step_*.8))+.26*w3; P.p+=(N*.75+vec3(0.,.65,0.))*ww*(bl*1.25+w4*.95*smoothstep(1.1,1.35,P.b)); }
  if(ln>0.){ float n=textureLod(uFoam,P.p.xz/9.,max(2.,log2(dx*114.)+.6)).g; P.p.y+=smoothstep(.5,.9,ln)*(n-.35)*.9; }
  vP=P.p; vN=N; vTx=Tx; vTs=Ts; vA=vec4(x,P.S,P.b,rr); vB=vec4(d.z,lut(uLutP,P.b,int(CREST)).w,ln,P.h); vC=vec3(calm,ww,r>=0&&r<NT?d.w:40.); gl_Position=uVP*vec4(P.p,1.);
  vS=sunGap(P.p);                                                                                   // what changes slowly is worked out here, once per point of the mesh
  { vec3 L=P.p-uCam; float l=length(L); vec3 hd=normalize(vec3(L.x/l,.012,L.z/l)); float w=max(dot(hd,SUNH),0.); w*=w; vH=vec4(mix(vec3(.022,.098,.150),skyBlur(hd,0.)*.70,.35+.4*w*w),1.-exp(-pow(l/2300.,1.35))); }
}`;

const FS = D + DOME_GLSL + COMMON + CREST_EDGE + `
in vec3 vP,vN,vTx,vTs; in vec4 vA,vB,vH; in vec3 vC; in vec2 vS; out vec4 o; uniform vec3 uCam; uniform sampler2D uTrail; uniform vec4 uTrailBox; uniform sampler2D uShade; uniform mat4 uShadeM; uniform float uShadeOn;
#define FOAM(uv,k) textureGrad(uFoam,uv,gx*(k),gy*(k))
vec3 rip(vec2 uv,float w,out float v){ vec4 t=texture(uRip,uv); vec2 s=(t.rg*2.-1.)*.9; v=max(0.,t.a*.8-dot(s,s))*w*w; return vec3(s*w,t.b-.5); }
void main(){
  vec3 V=uCam-vP; float dist=length(V); V/=dist; float x=vA.x,S=vA.y,b=vA.z,r=vA.w,Sl=vB.y-S; vec2 q=vec2(x,S),gx=dFdx(q),gy=dFdy(q),gl=vec2(dFdx(Sl),dFdy(Sl));
  float outer=smoothstep(TIP-.5,TIP+1.5,r), onLut=step(0.,r)*step(r,float(NT)-1.);
  // --- ripples, four sizes; what is too small to see becomes roughness
  float v1,v2,v3,v4; vec3 a=rip(RA*q/46.+uOffA.xy,.62,v1), c=rip(RB*q/13.7+uOffA.zw,.62,v2), e=rip(RC*q/4.1+uOffB.xy,.60,v3), f=rip(RA*q/1.37+uOffB.zw,.42,v4);
  float calm=vC.x, farS=mix(1.,.30,smoothstep(25.,190.,dist)); float gust=texture(uFoam,q/vec2(118.,150.)+vec2(0.,-uFlow/150.)).a; float am=mix(.62,1.15,gust)*mix(.70,1.,calm);
  vec2 as=a.xy*RA, cs=c.xy*RB*mix(.55,1.,calm), es=e.xy*RC, fs=f.xy*RA; vec2 sl=(as*(.4+.6*calm)+(cs+es+fs)*farS)*am; float var=(v1+(v2+v3+v4)*farS*farS)*am*am+.010*(1.-farS);
  vec3 Ng=normalize(vN), Tx=normalize(vTx), Ts=normalize(vTs), N=normalize(Ng-Tx*sl.x-Ts*sl.y); float nv=dot(N,V); if(nv<.04) N=normalize(N+V*(.04-nv)); nv=max(dot(N,V),.04);
  // --- light
  float seen=sunEdge(vS), NLg=dot(Ng,uSun), NL=dot(N,uSun);
  if(uShadeOn>.5){ vec4 m=uShadeM*vec4(vP,1.); vec2 u=m.xy*.5+.5; if(all(greaterThan(u,vec2(.01)))&&all(lessThan(u,vec2(.99)))) seen*=1.-.88*textureLod(uShade,u,0.).r; }
  seen=mix(seen,1.,outer*smoothstep(-.08,.22,NLg)); float thk=max(vB.x,0.), ga=max(dot(-V,uSun),0.), g2=ga*ga, g8=g2*g2*g2*g2;                                        // looking into the sun the water lights up
  float phase=.66+.62*g2*ga+.75*g8*g8;
  float bump=1.+(a.z*1.15+c.z*.85+e.z*.25)*mix(.75,1.1,calm);                                       // thin and thick spots of the ripples
  float faceW=smoothstep(${ROW[3]}.-8.,${ROW[4]}.,r)*(1.-outer)*onLut, mott=1.; if(faceW>0.) mott+=faceW*(1.1*(FOAM(vec2(x/61.,(S-uFlow*.8)/170.)+.6,vec2(1./61.,1./170.)).g-.49)+.9*(FOAM(vec2(x/23.,(S-uFlow*.9)/31.)+.15,vec2(1./23.,1./31.)).g-.49));
  mott*=1.+clamp((a.y*.8+(c.y*.9+(e.y*.7+f.y*.35)*mix(.45,1.,faceW))*farS)*1.05,-.42,.5)*mix(.22+.42*g2,.52,faceW); bump*=mott;
  float up=Ng.y*.5+.5; vec3 body=vec3(.0003,.0172,.0350)*mix(.62,1.45,up)*mix(.66,1.42,gust)*bump;
  float hol=smoothstep(-.16,.05,a.z+.34*c.z), open=smoothstep(.35,.9,calm), behind=step(float(NT)-20.,r); float direct=seen*smoothstep(-.15,.55,NLg)*mix(1.,mix(mix(.72,.46,behind),1.06,hol),open), sh=max(dot(-V,SUNH),0.);
  body+=mix(vec3(.0012,.050,.064),vec3(.0045,.033,.048),sh*sqrt(sh))*direct*mix(.74,1.28,gust)*bump*(1.+.35*step(float(NT),r));
  if(onLut>0.){ float tk=thk*mix(.80,1.30,smoothstep(3.,13.,thk)), sheet=max(vC.z,0.); body+=mix(vec3(.030,.160,.188),vec3(.080,.168,.180),g2)*exp(-vec3(1.25,.143,.119)*tk)*phase*mix(1.,exp(-sheet*.20),outer)*bump; if(outer>0.) body+=vec3(.024,.165,.128)*exp(-vec3(1.1,.26,.24)*sheet)*outer*(.35+.65*seen)*bump; }
  // small lit crests of the ripples
  body+=vec3(.004,.060,.066)*max(0.,a.z*.8+c.z*.9+e.z*.5)*seen*(.35+1.5*ga);
  { float sw=max(-vB.z,0.); body+=mix(vec3(.004,.105,.125),vec3(.030,.130,.140),g2)*smoothstep(.45,1.35,sw)*smoothstep(.05,.45,Ng.z)*phase*bump; }
  // --- reflection
  float rough=sqrt(var+.0012), m1=1.-max(dot(normalize(Ng+N),V),.04), m2=m1*m1, F=min(.02+.62*m2*m2*m1/(1.+9.*rough),.62); vec3 R=reflect(-V,N), sk=skyBlur(vec3(R.x,abs(R.y)*.9+.16+.3*rough,R.z),clamp(.6+log2(1.+14.*rough),.2,2.7));
  sk=mix(sk,vec3(.004,.034,.058),1.-smoothstep(-.16,.10,R.y)); vec3 col=body*(1.-F)+sk*F;
  // --- sun glitter
  float lit=seen*smoothstep(-.02,.12,NLg);
  if(lit>.002){ vec2 sg=(as*.42+cs*.62+es*1.20+fs*1.55)*am; float vg=(v1*.18+v2*.38+v3*1.44+v4*2.40)*am*am; vec3 Nh=normalize(Ng-Tx*sg.x-Ts*sg.y); float nh0=dot(Nh,V); if(nh0<.04) Nh=normalize(Nh+V*(.04-nh0));
    vec3 H=normalize(V+uSun); float nh=max(dot(Nh,H),0.001), n2=nh*nh, s2=vg+.0135; NL=dot(Nh,uSun); float Dg=exp((n2-1.)/(2.*s2*n2))/(6.2832*s2*n2*n2), h1=1.-dot(H,V), h2=h1*h1, Fs=.02+.98*h2*h2*h1;
    float gs=Dg*Fs/(4.*max(nv,.12)*max(max(NL,NLg),.18))*max(NL,0.)*4.4*lit*mix(1.,mix(.10,1.,hol),open*smoothstep(6.,20.,dist)); col=mix(col,vec3(.63,.558,.445),.93*(1.-exp(-gs*.80))); col+=vec3(1.,.86,.68)*max(gs-3.2,0.)*.035; }
  // --- foam: first where there is any
  float M=S-uFlow; vec2 fq=vec2(x,M); vec4 fw=texture(uFoam,fq/vec2(96.,128.)+.17); float flat_=1.-smoothstep(${ROW[2]}.,${ROW[4]}.,r), dens=smoothstep(.61,.78,fw.g*.55+fw.a*.45)*(.30+.06*smoothstep(8.,60.,vP.z))*flat_, soft=0.;
  float face=smoothstep(${ROW[3]}.-2.,${ROW[5]}.,r)*(1.-smoothstep(${ROW[8]}.,${ROW[10]}.,r))*smoothstep(.0,.25,b);
  if(face>0.){ vec4 st=FOAM(vec2(x/41.+.022*sin(M*.031+x*.09),M/340.)+.4,vec2(1./41.,1./340.)), st2=FOAM(vec2(x/8.5+.04*sin(M*.09),M/70.),vec2(5.3/8.5,5.3/70.)); soft=smoothstep(.590,.72,st.g+.07*(st2.g-.5))*smoothstep(.24,.74,st2.g*.92+.08*st2.b)*.50*face; }        // water drawn up the face carries old foam in broad feathered trails
  float lipO=outer*(1.-smoothstep(CREST+6.,CREST+36.,r))*smoothstep(.36,.68,b), ln=vB.z;
  if(ln>0.){ float f1=smoothstep(.10,.86,ln); dens=max(dens,f1*f1*1.05+.25*smoothstep(.0,.3,ln)*step(.01,ln)); dens=max(dens,smoothstep(150.,330.,vP.z)*.95); }
  else if(ln<0.) dens=max(dens,smoothstep(.70,1.25,-ln)*.22*smoothstep(.42,.75,fw.g+.15));
  dens=max(dens,vC.y*1.25); dens=max(dens,1.1*smoothstep(.93,1.02,b)*(1.-smoothstep(1.25,1.5,b))*smoothstep(${ROW[2]}.,${ROW[3]}.-4.,r)*(1.-smoothstep(${ROW[3]}.+6.,${ROW[4]}.+4.,r)));
  vec4 T=vec4(0.); { vec2 u=abs(fq-uTrailBox.xy); if(max(u.x,u.y)<uTrailBox.z) T=textureGrad(uTrail,fq*uTrailBox.w,gx*uTrailBox.w,gy*uTrailBox.w); }
  float hole=smoothstep(${ROW[4]}.-6.,${ROW[5]}.,r)*(1.-smoothstep(TIP,TIP+3.,r))*step(.84,b), er=(r-(TIP+3.))/3.6, edge=exp(-er*er)*smoothstep(.34,.60,b);
  if(dens>.05||soft>.004||lipO>.004||T.r+T.g>.004||hole>0.||edge>.01){
    vec4 fa=FOAM(fq/8.6,1./8.6), fb=textureGrad(uFoam,RB*fq/27.,RB*gx/27.,RB*gy/27.), l1=vec4(.5); float lace=mix(fa.r,fa.r*.62+fb.r*.5,.6)*(.74+.52*smoothstep(.30,.68,FOAM(fq/5.3+.4,1./5.3).g)), lipA=0.;
    if(lipO>.004||edge>.01||T.r>.004){ vec2 lu=vec2(x,Sl-uFlow), lx=vec2(gx.x,gl.x), ly=vec2(gy.x,gl.y); const vec2 k1=vec2(1./10.5,1./38.),k2=vec2(1./27.,1./71.); l1=textureGrad(uFoam,lu*k1,lx*k1,ly*k1); float l2=lipO>.004?textureGrad(uFoam,lu*k2+.3,lx*k2,ly*k2).g:.5;
      lipA=smoothstep(.47,.70,l1.g*.46+l2*.30+l1.b*.24+.10*(1.-smoothstep(TIP,CREST+22.,r))+.07*smoothstep(.70,1.,b)); }                                                // the lip: broad veils of white over green glass
    // shading of foam: warm in the sun, lavender in the shade
    float bil=0.; if(vC.y>.02){ float k=S-uFlow*.55; vec2 bq=vec2(x+.35*k,k); bil=(FOAM(bq/9.,.34).g-FOAM(bq/9.+vec2(-.022,.030),.34).g)*2.6+(FOAM(bq/3.1+.3,.74).g-FOAM(bq/3.1+.3+vec2(-.022,.03),.74).g)*.9; bil=clamp(bil,-.45,.4)*vC.y*mix(1.,.30,smoothstep(18.,75.,dist)); }
    float wrap=clamp(seen*(NL*.75+.50)+bil*(.35+.65*seen),0.,1.); vec3 foamC=mix(vec3(.150,.188,.290)*mix(.66,1.25,up)*(.70+.6*fa.g),vec3(.745,.640,.510)*(.80+.40*fa.g),wrap)*(1.+.30*min(bil,0.)); foamC+=vec3(.06,.12,.13)*exp(-thk*.45)*onLut*(1.-outer);
    dens=max(dens,1.15*smoothstep(1.02,1.13,b+.20*(fb.g-.5)+.14*(fa.g-.5))*hole); dens=max(dens,T.r*(.62+.42*smoothstep(.25,.75,l1.b*.5+fa.g*.55))); soft=max(soft,T.g*.46*(.30+fa.g));
    float bub=max(T.g*(.35+.65*smoothstep(.3,.7,fb.g)),smoothstep(.15,.85,dens)*.7*(1.-flat_*.4)); col+=vec3(.022,.150,.128)*bub*(.45+.75*seen)*(1.-.5*ga);
    float w=.13+.08*smoothstep(20.,140.,dist), fm=smoothstep(1.-dens-w,1.-dens+w+.10,lace+.16*(fa.g-.5)+.06*dens); fm=max(fm*smoothstep(0.02,.2,dens)*mix(.80,1.,smoothstep(.35,.8,dens)),soft); fm=max(fm,lipA*lipO*.86);
    edge*=smoothstep(.30,.72,l1.b*.6+fw.g*.55); fm=max(fm,edge*smoothstep(.25,.7,edge+fa.g*.6));          // white edge where the crest feathers
    col=mix(col,foamC,clamp(fm,0.,1.)); }
  // --- distance: sunlit haze over the water, then the colour of the horizon
  col+=vec3(.052,.043,.034)*ga*sqrt(ga)*(1.-exp(-dist/38.)); col=mix(col,vH.rgb,vH.a);
  float t=col.r+col.g+col.b; if(!(t>=0.&&t<120.)) col=vec3(.01,.07,.11);
  o=vec4(max(col,0.),dist);
}`;

export function createWater(gl, quality = 1) {
  const COLS = Math.round(130 * quality) * 2 + 1, g = new Float32Array(COLS * ROWS * 2); let i = 0;
  for (let r = 0; r < ROWS; r++) for (let c = 0; c < COLS; c++) { g[i++] = c / (COLS - 1) * 2 - 1; g[i++] = r; }
  const id = new Uint32Array((COLS - 1) * (ROWS - 1) * 6); i = 0;
  // rows are drawn from the shore to the open sea, columns from the middle outwards, to help early depth rejection
  const half = (COLS - 1) / 2, order = []; for (let k = 0; k < half; k++) order.push(half + k, half - 1 - k);
  for (let r = 0; r < ROWS - 1; r++) for (const c of order) { const a = r * COLS + c, b = a + COLS; id[i++] = a; id[i++] = a + 1; id[i++] = b; id[i++] = b; id[i++] = a + 1; id[i++] = b + 1; }
  const va = vao(gl, { 0: [g, 2] }, id), P = program(gl, VS, FS, 'water');
  const mk = d => texture(gl, { w: NT, h: NB, ifmt: gl.RGBA32F, fmt: gl.RGBA, type: gl.FLOAT, data: d, min: gl.NEAREST, mag: gl.NEAREST }), lp = mk(LUT.P), ld = mk(LUT.D), n = id.length;
  return { draw(u) { gl.disable(gl.BLEND); gl.enable(gl.DEPTH_TEST); gl.depthFunc(gl.LEQUAL); gl.depthMask(true); gl.disable(gl.CULL_FACE); P.use({ ...u, uLutP: lp, uLutD: ld }); gl.bindVertexArray(va); gl.drawElements(gl.TRIANGLES, n, gl.UNSIGNED_INT, 0); }, tris: n / 3 };
}
// the ripple layers scroll with the water; offsets are wrapped here so the shader keeps its precision
export function flowOffsets(flow, t) {
  const f = v => v - Math.floor(v), rot = (c, s, x, y, L) => [f((c * x + s * y) / L), f((-s * x + c * y) / L)];
  // GLSL mat2(a,b,c,d)*v = (a*x+c*y, b*x+d*y)
  const m = (a, b, c, d, x, y, L) => [f((a * x + c * y) / L), f((b * x + d * y) / L)];
  const A = m(.966, .259, -.259, .966, t * .5, -flow + t * .35, 46), B = m(.906, -.423, .423, .906, -t * .35, -flow - t * .3, 13.7), C = m(.985, .174, -.174, .985, t * .22, -flow + t * .28, 4.1), E = m(.966, .259, -.259, .966, -t * .18, -flow - t * .2, 1.37);
  return { uOffA: [...A, ...B], uOffB: [...C, ...E] };
}
