// Speed blur, sun bloom, grading, drops on the lens.
import { program, FULL_VS, fullscreen, target } from './gl.js';
export function createPost(gl) {
  const down = program(gl, FULL_VS, `in vec2 vUv; out vec4 o; uniform sampler2D uTex; uniform vec2 uPx,uSub,uLim; uniform float uFirst; void main(){ vec3 c=vec3(0.); for(int y=-1;y<=1;y+=2)for(int x=-1;x<=1;x+=2) c+=min(texture(uTex,min(vUv+vec2(x,y)*uPx,uLim)*uSub).rgb,vec3(6.)); c*=.25; if(uFirst>.5){ float l=max(c.r,max(c.g,c.b)); c*=smoothstep(.72,1.5,l); } o=vec4(c,1.); }`, 'down');
  const up = program(gl, FULL_VS, `in vec2 vUv; out vec4 o; uniform sampler2D uTex; uniform vec2 uPx; void main(){ vec3 c=texture(uTex,vUv).rgb*4.; c+=(texture(uTex,vUv+vec2(uPx.x,0.)).rgb+texture(uTex,vUv-vec2(uPx.x,0.)).rgb+texture(uTex,vUv+vec2(0.,uPx.y)).rgb+texture(uTex,vUv-vec2(0.,uPx.y)).rgb)*2.; c+=texture(uTex,vUv+uPx).rgb+texture(uTex,vUv-uPx).rgb+texture(uTex,vUv+vec2(uPx.x,-uPx.y)).rgb+texture(uTex,vUv+vec2(-uPx.x,uPx.y)).rgb; o=vec4(c/16.,1.); }`, 'up');
  // last pass: the nearest water is smeared along its own movement, the rest gets smooth outlines and a little sharpness
  // a drop on the lens is a small square drawn on top with the same code, bent by the drop
  const LAST = `in vec2 vUv; in vec3 vDir; out vec4 o; uniform sampler2D uTex,uBloom; uniform mat4 uPrev; uniform vec3 uCam; uniform float uAmt; uniform vec2 uRes; uniform float uTime,uFade; uniform vec4 uDrop; uniform float uSharp; uniform vec4 uRay; uniform sampler2D uFoam; uniform vec2 uSub,uLim;
#define T(p) texture(uTex,min(p,uLim)*uSub)
  float lu(vec3 c){ return dot(sqrt(clamp(c,0.,1.)),vec3(.30,.59,.11)); }
  vec3 smoothEdge(vec2 u,vec3 m){ vec2 p=1./uRes; vec3 q0=T(u+vec2(-.5,-.5)*p).rgb,q1=T(u+vec2(.5,-.5)*p).rgb,q2=T(u+vec2(-.5,.5)*p).rgb,q3=T(u+vec2(.5,.5)*p).rgb; float M=lu(m),a=lu(q0),b=lu(q1),c=lu(q2),d=lu(q3);
    float lo=min(M,min(min(a,b),min(c,d))),hi=max(M,max(max(a,b),max(c,d))); vec3 sharp=max(m+(m-(q0+q1+q2+q3)*.25)*uSharp,0.); if(hi-lo<max(.035,hi*.09)) return sharp; vec2 g=vec2((c+d)-(a+b),(a+c)-(b+d)); g=clamp(g/(min(abs(g.x),abs(g.y))+max((a+b+c+d)*.03125,.0078)),-8.,8.)*p;
    vec3 A=.5*(T(u-g*.16667).rgb+T(u+g*.16667).rgb), B=A*.5+.25*(T(u-g*.5).rgb+T(u+g*.5).rgb); float l=lu(B); return mix(l<lo||l>hi?A:B,sharp,.25); }
  vec3 tone(vec3 x){ const float a=.72; return mix(x,a+(1.-a)*tanh((x-a)/(1.-a)),step(a,x)); }
  void main(){ vec2 u=vUv; float edge=0., asp=uRes.x/uRes.y;
#ifdef DROP
    { vec2 e=(vUv-uDrop.xy)*vec2(asp,1.); e.y*=.86; float r=length(e)/uDrop.z; if(r>=1.) discard; float k=sqrt(1.-r*r), so=uDrop.w*(1.-smoothstep(.70,1.,r)); u-=e/vec2(asp,1.)*(.9*k)*so; edge=so*smoothstep(.10,.9,r)*.13; }
#endif
    vec4 m=T(u); vec3 c=m.rgb; bool still=true;
    if(m.a>0.&&m.a<900.&&uAmt>.01){ vec4 q=uPrev*vec4(uCam+normalize(vDir)*m.a,1.); vec2 v=(vUv-(q.xy/q.w*.5+.5))*uAmt; float l=length(v*uRes), mx=.034*uRes.y; if(l>=.9&&q.w>0.){ still=false; if(l>mx){ v*=mx/l; l=mx; } float n=1.,lim=m.a*.78; int K=int(clamp(l*.55,3.,15.));
      for(int i=0;i<K;i++){ vec4 x=T(u+v*((float(i)+.5)/float(K)-.5)); float w=step(lim,x.a); c+=min(x.rgb,vec3(4.))*w; n+=w; } c/=n; } }
    if(still) c=smoothEdge(u,c); c+=texture(uBloom,u).rgb*.42; c*=1.-edge; if(uRay.z>.002){ vec2 e=(vUv-uRay.xy)*vec2(asp,1.); float an=atan(e.x,-e.y), n=texture(uFoam,vec2(an*.34+.31,uTime*.0060)).g*.72+texture(uFoam,vec2(an*1.15+.7,uTime*.011+.4)).g*.28, r=length(e); c+=vec3(1.,.94,.82)*uRay.z*smoothstep(.36,.78,n)*smoothstep(.05,.60,r)*(1.-smoothstep(.55,2.1,r))*(1.-smoothstep(.10,.75,lu(c)))*(1.-smoothstep(-.35,.10,e.y)); } vec2 q=vUv-.5; c*=1.-.22*smoothstep(.30,.95,dot(q,q)*2.2);
    c=tone(c); c=pow(max(c,0.),vec3(1./2.2)); float n=fract(sin(dot(gl_FragCoord.xy,vec2(12.9898,78.233))+uTime)*43758.5453)-.5; c+=n*.012; o=vec4(c*uFade,1.); }`, fin = program(gl, `out vec2 vUv; out vec3 vDir; uniform mat4 uInv; uniform vec3 uCam; void main(){ vec2 p=vec2(float((gl_VertexID<<1)&2),float(gl_VertexID&2)); vUv=p; vec4 a=uInv*vec4(p*2.-1.,1.,1.); vDir=a.xyz/a.w-uCam; gl_Position=vec4(p*2.-1.,1.,1.); }`, LAST, 'final');
  const drop = program(gl, `out vec2 vUv; out vec3 vDir; uniform mat4 uInv; uniform vec3 uCam; uniform vec2 uRes; uniform vec4 uDrop; void main(){ vec2 q=vec2(float(gl_VertexID&1),float(gl_VertexID>>1))*2.-1.; vec2 p=uDrop.xy+q*uDrop.z*vec2(uRes.y/uRes.x,1.17); vUv=p; vec4 a=uInv*vec4(p*2.-1.,1.,1.); vDir=a.xyz/a.w-uCam; gl_Position=vec4(p*2.-1.,1.,1.); }`, '#define DROP\n' + LAST, 'drop');
  let B = [];
  return {
    resize(w, h) { B.forEach(b => b.free()); B = []; let a = w >> 1, b = h >> 1; for (let i = 0; i < 5; i++) { a = Math.max(2, a >> 1); b = Math.max(2, b >> 1); B.push(target(gl, a, b)); } },
    draw(scene, u, out) {
      gl.disable(gl.DEPTH_TEST); gl.disable(gl.BLEND); gl.depthMask(false);
      const [vw, vh] = u.view || [scene.w, scene.h], sub = [vw / scene.w, vh / scene.h], lim = [1 - .5 / vw, 1 - .5 / vh]; let s = scene.tex, sw = vw, sh = vh; B.forEach((b, i) => { gl.bindFramebuffer(gl.FRAMEBUFFER, b.fbo); gl.viewport(0, 0, b.w, b.h); down.use({ uTex: s, uPx: [.9 / sw, .9 / sh], uFirst: i ? 0 : 1, uSub: i ? [1, 1] : sub, uLim: i ? [1, 1] : lim }); fullscreen(gl); s = b.tex; sw = b.w; sh = b.h; });
      gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE); for (let i = B.length - 1; i > 0; i--) { gl.bindFramebuffer(gl.FRAMEBUFFER, B[i - 1].fbo); gl.viewport(0, 0, B[i - 1].w, B[i - 1].h); up.use({ uTex: B[i].tex, uPx: [1 / B[i].w, 1 / B[i].h] }); fullscreen(gl); } gl.disable(gl.BLEND);
      gl.bindFramebuffer(gl.FRAMEBUFFER, out.fb); gl.viewport(0, 0, out.w, out.h); const all = { uTex: scene.tex, uBloom: B[0].tex, uInv: u.uInv, uPrev: u.uPrev, uCam: u.uCam, uAmt: u.uAmt, uRes: [vw, vh], uSub: sub, uLim: lim, uTime: u.uTime % 10, uFade: u.uFade ?? 1, uSharp: u.uSharp ?? .5, uRay: u.uRay || [0, 0, 0, 0], uFoam: u.uFoam }; fin.use(all); fullscreen(gl);
      for (const d of u.drops) if (d.a > .01) { drop.use({ ...all, uDrop: [d.x, d.y, d.r, d.a] }); gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4); }
    },
  };
}
