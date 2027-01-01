// Every surface texture is computed when the game loads: ripples from a wind-wave spectrum, foam and spray from noise.
import { texture, program, FULL_VS, fullscreen } from './gl.js';

// Tile of wind ripples: rg = slope, b = height, a = squared slope (so far away the lost detail becomes roughness).
export const RIPPLE_SLOPE = 0.9;
export const ripple = { n: 0, h: null, at(u, v) { const n = ripple.n, x = (u - Math.floor(u)) * n - .5, y = (v - Math.floor(v)) * n - .5, i = Math.floor(x), j = Math.floor(y), f = x - i, g = y - j, H = ripple.h, q = (a, b) => H[((b + n) % n) * n + (a + n) % n]; return (q(i, j) * (1 - f) + q(i + 1, j) * f) * (1 - g) + (q(i, j + 1) * (1 - f) + q(i + 1, j + 1) * f) * g; } };
export function rippleTile(gl, N = 512, seed = 7) {
  let s = seed; const rnd = () => { s = (s * 1664525 + 1013904223) >>> 0; return (s + .5) / 4294967296; }, gauss = () => Math.sqrt(-2 * Math.log(rnd())) * Math.cos(6.2831853 * rnd());
  const re = [], im = [], F = 3; for (let i = 0; i < F; i++) { re.push(new Float64Array(N * N)); im.push(new Float64Array(N * N)); }
  // spectrum: energy between 2 and 90 waves per tile, wind along +v with a wide spread
  for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
    const kx = x < N / 2 ? x : x - N, ky = y < N / 2 ? y : y - N, k = Math.hypot(kx, ky); if (k < 1.5 || k > N * .36) continue;
    const c = ky / k, dir = .22 + .78 * c * c, a = Math.pow(k, -1.95) * Math.exp(-Math.pow(1.8 / k, 4)) * Math.exp(-Math.pow(k / (N * .2), 2)) * Math.sqrt(dir), g = gauss() * a, h = gauss() * a, o = y * N + x;
    re[0][o] = g; im[0][o] = h; re[1][o] = -h * kx; im[1][o] = g * kx; re[2][o] = -h * ky; im[2][o] = g * ky;
  }
  const bits = Math.log2(N), rev = new Uint32Array(N); for (let i = 0; i < N; i++) { let r = 0; for (let b = 0; b < bits; b++) if (i >> b & 1) r |= 1 << (bits - 1 - b); rev[i] = r; }
  const cs = new Float64Array(N / 2), sn = new Float64Array(N / 2); for (let i = 0; i < N / 2; i++) { cs[i] = Math.cos(6.283185307179586 * i / N); sn[i] = Math.sin(6.283185307179586 * i / N); }
  const tr = new Float64Array(N), ti = new Float64Array(N);
  const fft = (R, I, off, st) => {
    for (let i = 0; i < N; i++) { tr[rev[i]] = R[off + i * st]; ti[rev[i]] = I[off + i * st]; }
    for (let len = 2; len <= N; len <<= 1) { const hl = len >> 1, step = N / len; for (let i = 0; i < N; i += len) for (let j = 0; j < hl; j++) { const c = cs[j * step], d = sn[j * step], p = i + j, q = p + hl, xr = tr[q] * c - ti[q] * d, xi = tr[q] * d + ti[q] * c; tr[q] = tr[p] - xr; ti[q] = ti[p] - xi; tr[p] += xr; ti[p] += xi; } }
    for (let i = 0; i < N; i++) { R[off + i * st] = tr[i]; I[off + i * st] = ti[i]; }
  };
  for (let f = 0; f < F; f++) { for (let y = 0; y < N; y++) fft(re[f], im[f], y * N, 1); for (let x = 0; x < N; x++) fft(re[f], im[f], x, N); }
  let sh = 0, ss = 0; for (let i = 0; i < N * N; i++) { sh += re[0][i] ** 2; ss += re[1][i] ** 2 + re[2][i] ** 2; } sh = Math.sqrt(sh / N / N); ss = Math.sqrt(ss / N / N / 2);
  const d = new Uint8Array(N * N * 4), c8 = v => v < 0 ? 0 : v > 255 ? 255 : v + .5 | 0, G = .30;       // slopes scaled to an rms of G per axis
  for (let i = 0; i < N * N; i++) { const a = re[1][i] / ss * G, b = re[2][i] / ss * G; d[i * 4] = c8((a / RIPPLE_SLOPE * .5 + .5) * 255); d[i * 4 + 1] = c8((b / RIPPLE_SLOPE * .5 + .5) * 255); d[i * 4 + 2] = c8((re[0][i] / sh / 4 * .5 + .5) * 255); d[i * 4 + 3] = c8(Math.min(1, (a * a + b * b) / .8) * 255); }
  const n = N / 4, h = new Float32Array(n * n); for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) { let a = 0; for (let j = 0; j < 4; j++) for (let i = 0; i < 4; i++) a += d[((y * 4 + j) * N + x * 4 + i) * 4 + 2]; h[y * n + x] = a / 16 / 255 - .5; } ripple.n = n; ripple.h = h;
  return texture(gl, { w: N, h: N, ifmt: gl.RGBA8, fmt: gl.RGBA, type: gl.UNSIGNED_BYTE, data: d, mips: true, wrapS: gl.REPEAT, wrapT: gl.REPEAT, aniso: 8 });
}

const NOISE = `
uint h1(uvec2 p){ p=p*uvec2(1597334673u,3812015801u); uint n=(p.x^p.y)*1597334673u; n^=n>>15; n*=2246822519u; n^=n>>13; return n; }
float r1(ivec2 p,int per,int s){ p=((p%per)+per)%per; return float(h1(uvec2(p)+uvec2(uint(s)*7919u,uint(s)*104729u))&0xffffffu)/16777215.; }
vec2 r2(ivec2 p,int per,int s){ return vec2(r1(p,per,s),r1(p,per,s+57)); }
float vn(vec2 u,int per,int s){ u*=float(per); ivec2 i=ivec2(floor(u)); vec2 f=fract(u); f=f*f*f*(f*(f*6.-15.)+10.); return mix(mix(r1(i,per,s),r1(i+ivec2(1,0),per,s),f.x),mix(r1(i+ivec2(0,1),per,s),r1(i+ivec2(1,1),per,s),f.x),f.y); }
float vn2(vec2 u,ivec2 per,int s){ u*=vec2(per); ivec2 i=ivec2(floor(u)); vec2 f=fract(u); f=f*f*f*(f*(f*6.-15.)+10.); 
  #define Q(a,b) (float(h1(uvec2(((i+ivec2(a,b))%per+per)%per)+uvec2(uint(s)*7919u,uint(s)*104729u))&0xffffffu)/16777215.)
  return mix(mix(Q(0,0),Q(1,0),f.x),mix(Q(0,1),Q(1,1),f.x),f.y); }
float fbm(vec2 u,int per,int s){ float a=.5,v=0.,n=0.; for(int i=0;i<6;i++){ v+=a*vn(u,per,s+i); n+=a; a*=.52; per*=2; } return v/n; }
vec2 worley(vec2 u,int per,int s){ u*=float(per); ivec2 i=ivec2(floor(u)); vec2 f=fract(u); float a=9.,b=9.; for(int y=-1;y<=1;y++)for(int x=-1;x<=1;x++){ ivec2 g=ivec2(x,y); vec2 d=vec2(g)+r2(i+g,per,s)-f; float l=dot(d,d); if(l<a){b=a;a=l;}else if(l<b)b=l; } return sqrt(vec2(a,b)); }
`;
// prepares a texture painter; the function it returns paints the texture once
function bake(gl, fs, name) {
  const P = program(gl, FULL_VS, NOISE + 'in vec2 vUv; out vec4 o; uniform sampler2D uSrc;\n' + fs, name);
  return (w, h, src = null) => {
    const t = texture(gl, { w, h, ifmt: gl.RGBA8, fmt: gl.RGBA, type: gl.UNSIGNED_BYTE, wrapS: gl.REPEAT, wrapT: gl.REPEAT }), fb = gl.createFramebuffer();
    gl.bindFramebuffer(gl.FRAMEBUFFER, fb); gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, t, 0); gl.viewport(0, 0, w, h); gl.disable(gl.BLEND); gl.disable(gl.DEPTH_TEST); P.use(src ? { uSrc: src } : {}); fullscreen(gl);
    gl.bindFramebuffer(gl.FRAMEBUFFER, null); gl.deleteFramebuffer(fb); P.free(); gl.bindTexture(gl.TEXTURE_2D, t); gl.generateMipmap(gl.TEXTURE_2D); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
    if (gl.ext.aniso) gl.texParameterf(gl.TEXTURE_2D, gl.ext.aniso.TEXTURE_MAX_ANISOTROPY_EXT, 4); return t;
  };
}
// r: lace (high where foam lasts longest), g: billows, b: threads drawn out along v, a: broad patches
export const foamTile = gl => { const go = bake(gl, `
void main(){ vec2 u=vUv; vec2 w=vec2(fbm(u,6,3),fbm(u,6,13))-.5; vec2 q=u+w*.11; vec2 w2=vec2(fbm(u,22,23),fbm(u,22,33))-.5; q+=w2*.022;
  vec2 a=worley(q,9,1), b=worley(q+.013,21,2), c=worley(q+w2*.02,47,5);
  float e=1.-smoothstep(0.,.42,a.y-a.x), f=1.-smoothstep(0.,.46,b.y-b.x), g=1.-smoothstep(0.,.55,c.y-c.x);
  float n=fbm(u,14,41); float lace=max(e*.95,max(f*.78,g*.55)); lace=lace*.62+.38*n+.16*(fbm(u,60,51)-.5);
  float br=smoothstep(.2,.8,fbm(u,4,61));
  float bil=fbm(u+w*.06,9,71); 
  vec2 s=u+vec2(w.x*.05,0.); s.x+=.012*(vn(u,8,91)-.5)+.004*(vn(u,24,92)-.5); float th=.34*vn2(s,ivec2(48,4),81)+.28*vn2(s+.3,ivec2(110,7),82)+.22*vn2(s+.7,ivec2(230,11),83)+.16*vn2(s+.1,ivec2(400,18),84); th=(th-.5)*1.25+.5;
  o=vec4(clamp((lace-.12)*1.18,0.,1.),bil,th,br); }`, 'foam'); return (N = 1024) => go(N, N); };
// 4x4 shapes of spray: 8 puffs of mist, 4 jets of water with frayed ends (thrown towards +v), 4 handfuls of drops.
// r: density, g: thickness, ba: which way the surface of the puff faces, for the light
export const sprayAtlas = (gl, N = 2048) => {
  const a = bake(gl, `
float cloud(vec2 p,int per,int s){ return fbm(p,per,s); }
void main(){ vec2 g=floor(vUv*4.), q=fract(vUv*4.), f=q*2.-1.; int id=int(g.x+g.y*4.); float r=length(f), a=0., th=.5;
  if(id<8){                                                             // mist: billows inside billows, no outline
    vec2 u=vUv+vec2(float(id)*.13,.0); vec2 w=vec2(fbm(u,12,id+3),fbm(u,12,id+90))-.5, w2=vec2(fbm(u,40,id+13),fbm(u,40,id+70))-.5; vec2 p=f+w*1.05+w2*.22; float d=.84*length(p*vec2(1.,1.+.25*sin(float(id)*2.1)));
    float n=fbm(u+w*.05,14,id+200), m=fbm(u+w*.03+w2*.01,44,id+300); vec2 c=worley(u+w*.045+w2*.012,20,id+400); float bil=1.-smoothstep(0.,.85,c.x);
    float core=1.-smoothstep(.02,.88,d); a=core*(.30+1.05*n+.42*(bil-.5))-.24*(1.-core)+.30*(m-.5)*core; a=smoothstep(.10,1.0,a); th=clamp(n*.55+bil*.40+.2*m,0.,1.); }
  else if(id<12){                                                       // jet: threads of water that part at the end
    int s=id*17; float x=f.x, y=f.y; float wob=(vn2(q+.13*float(id),ivec2(3,2),s)-.5)*.40*smoothstep(-.8,.9,y); x+=wob;
    float fan=mix(.50,1.02,smoothstep(-.95,.6,y)), X=x/fan; vec2 w=vec2(fbm(vUv,18,s+1),fbm(vUv,18,s+2))-.5, w2=vec2(fbm(vUv,60,s+3),fbm(vUv,60,s+4))-.5; float X2=X+w.x*.42+w2.x*.16;
    float t1=vn2(vec2(X2*.5+.5,q.y*.5),ivec2(5,3),s+5), t2=vn2(vec2(X2*.5+.5,q.y*.5),ivec2(12,4),s+6), t3=vn2(vec2(X2*.5+.5,q.y*.5),ivec2(34,7),s+7), tt=t1*.58+t2*.27+t3*.15, up=smoothstep(-.6,.9,y);
    float top=-.22+1.42*smoothstep(.16,.86,tt)*(1.-.60*X*X), e=top-y+w.y*.80+w2.y*.50; float body=smoothstep(-.12,mix(.40,.85,up),e)*smoothstep(-1.,-.42,y+w.y*.5), side=1.-smoothstep(.36,1.,abs(X)+w2.x*.5+w.x*.4);
    float cl=fbm(vec2(q.x,q.y*.70)*.25+vUv*.02+w*.05,24,s+8), m=fbm(vUv+w2*.01,80,s+9); a=body*side*(.60+1.05*(cl-.36)+.40*(tt-.5)); a+=(m-.5)*(.55+.9*up)*smoothstep(0.,.35,a); a=smoothstep(.07,mix(.78,.92,up),a);
    vec2 du=vUv*vec2(1.,.62)+w*.012, dr=worley(du,140,s+11), ds=worley(du+.37,230,s+15); float gr=fbm(vUv,34,s+12), big=smoothstep(.40,.72,vn(du,30,s+13)); float sp=max((1.-smoothstep(.06+.20*big,.14+.26*big,dr.x))*smoothstep(.50,.60,gr),(1.-smoothstep(.12,.26,ds.x))*smoothstep(.53,.62,fbm(vUv+.21,40,s+14))*.8)*smoothstep(-.80,-.10,e)*smoothstep(-.7,-.1,y)*(1.-smoothstep(.60,.98,abs(X))); a=max(a,sp*.85); a*=1.-smoothstep(.40,.86,abs(f.x)+w.x*.62+w2.x*.34); th=clamp(cl*.75+tt*.40,0.,1.); }
  else { float s=0.; for(int i=0;i<34;i++){ vec2 c=(r2(ivec2(i,id),4096,7)*2.-1.)*.84; float z=mix(.008,.050,pow(r1(ivec2(i,id+40),4096,9),4.)); vec2 e=(f-c)*vec2(1.,.55); s+=1.-smoothstep(z*.35,z,length(e)); } a=min(s,1.); th=.6; }
  a*=1.-(id<8?smoothstep(.60,.885,r):(id<12?max(smoothstep(.78,.872,abs(f.x)),smoothstep(.78,.945,abs(f.y))):smoothstep(.82,.895,max(abs(f.x),abs(f.y))))); o=vec4(a,th,0.,1.); }`, 'spray');      // nothing left where the picture is cut
  const b = bake(gl, `
void main(){ vec4 c=textureLod(uSrc,vUv,0.); vec2 n=vec2(0.); vec2 lo=floor(vUv*4.)/4.+.002, hi=lo+.246;
  for(int k=0;k<3;k++){ float l=float(k+2), e=exp2(l)*1.1/${N}.; vec2 d=vec2(e,0.);
    #define T(p) dot(textureLod(uSrc,clamp(p,lo,hi),l).rg,vec2(.75,.55))
    n+=vec2(T(vUv-d.xy)-T(vUv+d.xy),T(vUv-d.yx)-T(vUv+d.yx))*vec2(.9,1.1).x*(k==0?1.1:(k==1?1.3:1.2)); }
  n*=1.9; n/=max(1.,length(n)); o=vec4(c.rg,n*.5+.5); }`, 'sprayLight');
  return () => { const t = a(N, N), q = b(N, N, t); gl.deleteTexture(t); return q; };
};
