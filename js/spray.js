// Spray and mist: every puff is computed on the graphics chip from the moment and speed it was thrown with.
import { program } from './gl.js';
import { WAVE_GLSL, CREST_GLSL, FLOW, wave, at, stage, size, sunSeen, TIP, CREST, ROW, crestHeight } from './wave.js';
export const MIST = 0, SPLASH = 1, DROPS = 2;
const N = 2600, F = 16;
export function createSpray(gl, renderer) {
  const data = new Float32Array(N * F), buf = gl.createBuffer(), va = gl.createVertexArray(), quad = gl.createBuffer(); data.fill(-1e6);
  gl.bindVertexArray(va); gl.bindBuffer(gl.ARRAY_BUFFER, quad); gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]), gl.STATIC_DRAW); gl.enableVertexAttribArray(0); gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
  gl.bindBuffer(gl.ARRAY_BUFFER, buf); gl.bufferData(gl.ARRAY_BUFFER, data, gl.DYNAMIC_DRAW);
  for (let i = 0; i < 4; i++) { gl.enableVertexAttribArray(1 + i); gl.vertexAttribPointer(1 + i, 4, gl.FLOAT, false, F * 4, i * 16); gl.vertexAttribDivisor(1 + i, 1); } gl.bindVertexArray(null);
  const P = program(gl, `layout(location=0) in vec2 aQ; layout(location=1) in vec4 a0; layout(location=2) in vec4 a1; layout(location=3) in vec4 a2; layout(location=4) in vec4 a3;
  uniform mat4 uVP; uniform vec3 uCam,uRight,uUp,uFwd,uSun,uCamVel,uKeep; uniform float uAspect; uniform float uClock; ${WAVE_GLSL}${CREST_GLSL} out vec2 vQ,vT; out vec4 vC; out vec3 vL;
  void main(){ float t=uClock-a0.w, L=a1.w; if(t<0.||t>L){ gl_Position=vec4(2.,2.,2.,1.); return; }
    float kind=floor(a2.z/16.), id=mod(a2.z,16.), k=a3.y; vec3 w=vec3(0.,kind<1.5?.35:0.,-${(FLOW * .9).toFixed(1)}); float g=kind<.5?1.1:(kind<1.5?6.2:9.8); float e=exp(-k*t);
    vec3 p=a0.xyz+w*t+(a1.xyz-w)*(1.-e)/k+vec3(0.,-g,0.)*(t-(1.-e)/k)/k; vec3 v=w+(a1.xyz-w)*e+vec3(0.,-g,0.)*(1.-e)/k;
    float u=t/L, s=mix(a2.x,a2.y,1.-exp(-3.2*u)); vec3 rv=v-uCamVel; vec2 sv=vec2(dot(rv,uRight),dot(rv,uUp)); float sp=length(sv); vec2 d=sp>.01?sv/sp:vec2(0.,1.);
    float st=1.+clamp(sp*(kind<1.5?.042*(1.+a3.w):.050)/s,0.,kind<1.5?1.5+a3.w:9.); float an=a3.z*6.283; if(kind<1.5){ float m=smoothstep(1.05,1.5,st); vec2 rd=vec2(cos(an+u*.7),sin(an+u*.7)); d=normalize(mix(rd,d*sign(dot(rd,d)+.001),m)); }
    vec2 q=aQ*s; q=d*q.y*st+vec2(d.y,-d.x)*q.x; vec3 wp=p+uRight*q.x+uUp*q.y; float dist=dot(p-uCam,uFwd);
    float fade=smoothstep(0.,.07,u)*pow(1.-u,1.35)*smoothstep(mix(1.2,2.5,step(1.,a3.w)),kind<1.5?mix(7.5,11.,step(1.,a3.w)):9.,dist);
    float al=a2.w*fade/pow(st,.45); if(kind<1.5){ vec4 k0=uVP*vec4(uKeep,1.), k1=uVP*vec4(p,1.); float d2=length((k1.xy/k1.w-k0.xy/k0.w)*vec2(uAspect,1.)), rs=s*st/max(k1.w,.5); if(k1.w<k0.w+.8) al*=mix(.10,1.,smoothstep(.10+rs*.35,.42+rs*.95,d2)); }   // never hide the surfer
    vC=vec4(al,mix(.86,1.,sunSeen(p)),kind,u); vQ=aQ; vec2 c=vec2(mod(id,4.),floor(id/4.)); vT=(c+aQ*.49+.5)/4.; vec3 vd=normalize(p-uCam); float gz=max(dot(vd,uSun),0.); vec2 sl=vec2(dot(uSun,uRight),dot(uSun,uUp)); vec2 lq=d*aQ.y+vec2(d.y,-d.x)*aQ.x; vL=vec3(dot(lq,sl),gz,a3.z); gl_Position=uVP*vec4(wp,1.); }`,
  `in vec2 vQ,vT; in vec4 vC; in vec3 vL; out vec4 o; uniform sampler2D uSpray;
  void main(){ vec4 t=texture(uSpray,vT); float mist=1.-step(.5,vC.z), e=mist>.5?.16*vC.w:(vC.z<1.5?.46*vC.w:0.); float a=pow(smoothstep(e,e+mix(.70,1.02,mist),t.r),1.18)*vC.x; if(a<.004) discard;
    float lit=vC.y*clamp(.70+(.46*vL.x-.55*(t.g-.5))*mix(1.,.62,mist)+.36*(1.-t.r),.10,1.12); vec3 c=mix(vec3(.270,.288,.315),vec3(.730,.625,.485)*(1.+.35*pow(vL.y,6.)),lit)*(.86+.26*vL.z)*(.90+.22*t.g); if(vC.z>1.5) c=mix(c,vec3(.95,.90,.82),.6);
    o=vec4(c*a,a); }`, 'spray');
  let head = 0, clock = 0, dirtyA = N, dirtyB = -1, acc = [0, 0, 0, 0, 0]; const rnd = (a = 0, b = 1) => a + Math.random() * (b - a);
  const S = {
    get clock() { return clock; }, on: true,
    emit(p, v, { life = 1.4, s0 = .4, s1 = 2, kind = MIST, a = .5, drag = 1.6, sun, id, long = 0 }) {
      const o = head * F, base = kind === DROPS ? 12 : kind === SPLASH ? 8 : 0, n = kind === MIST ? 8 : 4;
      data.set([p[0], p[1], p[2], clock, v[0], v[1], v[2], life, s0, s1, kind * 16 + (id ?? base + (Math.random() * n | 0)), a, sun ?? sunSeen(p), drag, Math.random(), long], o);
      dirtyA = Math.min(dirtyA, head); dirtyB = Math.max(dirtyB, head); head = (head + 1) % N; if (head === 0) S.flush();
    },
    flush() { if (dirtyB < dirtyA) return; gl.bindBuffer(gl.ARRAY_BUFFER, buf); gl.bufferSubData(gl.ARRAY_BUFFER, dirtyA * F * 4, data, dirtyA * F, (dirtyB - dirtyA + 1) * F); dirtyA = N; dirtyB = -1; },
    clear() { data.fill(-1e6); dirtyA = 0; dirtyB = N - 1; S.flush(); acc = [0, 0, 0, 0, 0]; },
    // spray thrown by the wave itself, around the place the camera looks at
    wave(dt, x, load = 1) {
      const every = (i, rate, f) => { acc[i] += rate * load * dt; let n = Math.min(60, acc[i] | 0); acc[i] -= n; while (n-- > 0) f(); }, xb = wave.xb;
      every(0, 185, () => {                                    // the wind lifts the crest and blows it back: a thin veil far along, a curtain near the curl
        const near = Math.random() < .45, px = near ? xb + rnd(-34, 4) : x + rnd(-75, 60), b = stage(px); if (b > 1.08 || Math.random() > (b - .27) * 2.6) return; const q = at(px, TIP + rnd(-2, 7)), f = Math.min(1, (b - .25) * 1.8);
        S.emit([px, q.y + .1, q.z - .2], [rnd(-1, 1.5), rnd(2, 6.2) * (.6 + f * .7), rnd(-4.5, 2.5)], { life: rnd(1.2, 2.8), s0: rnd(.4, .9), s1: rnd(2.4, 5.6) * (.65 + .6 * f), a: rnd(.20, .46) * (.55 + f), drag: 1.2, sun: 1, long: 2.2 });
        if (Math.random() < .35) S.emit([px, q.y + .2, q.z], [rnd(-1, 1), rnd(2, 5), rnd(0, 4)], { life: rnd(.8, 1.5), s0: .7, s1: 1.2, kind: DROPS, a: .5, drag: .5, sun: 1 });
      });
      if (Math.abs(xb - x) < 170) {
        every(1, 165, () => { const px = xb + rnd(-2, 11), k = Math.random(), h = size(px); S.emit([px, rnd(-.3, 1.8), 10.2 * h + rnd(-.8, 2.8)], [rnd(-3.5, 3), rnd(3, 13) * h, rnd(-1, 6.5)], { life: rnd(1, 2.3), s0: rnd(.6, 1.3), s1: rnd(2.8, 6.4), kind: k < .4 ? SPLASH : MIST, a: rnd(.42, .85), drag: 1.25 }); });     // where the lip lands
        every(2, 150, () => { const u = Math.pow(Math.random(), 1.5) * 66, px = xb + 6 + u, front = Math.random() < .4, q = at(px, front ? rnd(TIP, ROW[12]) : rnd(ROW[12], ROW[15])); S.emit([px, q.y + rnd(.4, 2), q.z + rnd(.2, 1.4)], [rnd(-2, 2), rnd(1.5, 7.5) * (1.15 - u / 90), front ? rnd(0, 6) : rnd(-3, 3)], { life: rnd(1.2, 2.7), s0: rnd(1.2, 2.2), s1: rnd(3.6, 7.5), kind: Math.random() < .25 ? SPLASH : MIST, a: rnd(.30, .68), drag: 1.35 }); });   // smoke over the white water
        every(4, 24, () => { const px = xb + rnd(3, 13); S.emit([px, rnd(1, 5.5), rnd(1.5, 7)], [rnd(-9, -1), rnd(-.5, 2.5), rnd(-1, 2)], { life: rnd(.7, 1.6), s0: rnd(.8, 1.4), s1: rnd(2.2, 4), a: rnd(.22, .5), drag: 1.2, sun: .8 }); });   // breath of the tube
        every(3, 70, () => { const px = xb + rnd(-8, 5), q = at(px, rnd(TIP - 3, TIP + 9)); S.emit([px, q.y, q.z], [rnd(-1, 1), rnd(-1, 3.5), rnd(-1, 5)], { life: rnd(.8, 1.6), s0: rnd(.3, .7), s1: rnd(1.4, 3.2), kind: MIST, a: rnd(.3, .6), drag: 1.6, sun: 1 }); });
      }
    },
    step(dt) { clock += dt; },
    draw(u, camVel) { S.flush(); gl.enable(gl.BLEND); gl.blendFuncSeparate(gl.ONE, gl.ONE_MINUS_SRC_ALPHA, gl.ZERO, gl.ONE); gl.depthMask(false); gl.enable(gl.DEPTH_TEST); P.use({ ...u, uClock: clock, uCamVel: camVel }); gl.bindVertexArray(va); gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, N); gl.disable(gl.BLEND); gl.depthMask(true); },
  };
  return S;
}
