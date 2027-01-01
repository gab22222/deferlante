// Spray and mist: every puff is computed on the graphics chip from the moment and speed it was thrown with.
import { program, texture } from './gl.js';
import { FLOW, LUT, NT, NB, B_MAX, WAVE_GLSL, wave, at, stage, size, sunSeen, TIP, ROW } from './wave.js';
export const MIST = 0, SPLASH = 1, DROPS = 2;
const N = 2600, F = 16;
export function createSpray(gl) {
  const data = new Float32Array(N * F), quad = gl.createBuffer(); data.fill(-1e6); gl.bindVertexArray(null); gl.bindBuffer(gl.ARRAY_BUFFER, quad); gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]), gl.STATIC_DRAW);
  // three copies take turns, so that the one being written is never the one being drawn
  const copies = [0, 1, 2].map(() => {
    const buf = gl.createBuffer(), va = gl.createVertexArray(); gl.bindVertexArray(va); gl.bindBuffer(gl.ARRAY_BUFFER, quad); gl.enableVertexAttribArray(0); gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0); gl.bindBuffer(gl.ARRAY_BUFFER, buf); gl.bufferData(gl.ARRAY_BUFFER, data, gl.DYNAMIC_DRAW);
    for (let i = 0; i < 4; i++) { gl.enableVertexAttribArray(1 + i); gl.vertexAttribPointer(1 + i, 4, gl.FLOAT, false, F * 4, i * 16); gl.vertexAttribDivisor(1 + i, 1); } gl.bindVertexArray(null); return { buf, va, from: N, to: -1 };
  });
  // height of the water under any point, so that a puff melts into the surface instead of being cut by it: r = top, g = floor of the tube, b = its ceiling. Around a puff the water is taken as a flat slope, as steep as it really is: what counts is the distance to it
  const HZ = 160, hm = new Float32Array(HZ * NB * 4); for (let ib = 0; ib < NB; ib++) for (let k = 0; k < HZ; k++) { const z = 24 - k * 64 / (HZ - 1), ys = []; for (let r = 0; r < NT - 1; r++) { const o = (ib * NT + r) * 4, a = LUT.P[o] - z, b = LUT.P[o + 4] - z; if (a * b > 0 || a === b) continue; ys.push(LUT.P[o + 1] + (LUT.P[o + 5] - LUT.P[o + 1]) * a / (a - b)); } ys.sort((a, b) => a - b); const n = ys.length; hm.set([n ? ys[n - 1] : 0, n ? ys[0] : 0, n > 2 && ys[1] - ys[0] > .5 ? ys[1] : 30, 0], (ib * HZ + k) * 4); }
  const ht = texture(gl, { w: HZ, h: NB, ifmt: gl.RGBA32F, fmt: gl.RGBA, type: gl.FLOAT, data: hm, min: gl.NEAREST, mag: gl.NEAREST });
  // a0: place and time of birth, a1: speed and length of life, a2: size at first and at last, shape, opacity, a3: sun, drag of the air, chance, stretch
  const P = program(gl, `layout(location=0) in vec2 aQ; layout(location=1) in vec4 a0; layout(location=2) in vec4 a1; layout(location=3) in vec4 a2; layout(location=4) in vec4 a3;
  uniform mat4 uVP; uniform vec3 uCam,uRight,uUp,uFwd,uSun,uCamVel,uKeep; uniform float uAspect; uniform float uClock; uniform highp sampler2D uGround; out vec2 vT; out vec4 vC,vL; out float vS; out vec3 vN; ${WAVE_GLSL}
  vec3 ground(vec3 p){ float b=clamp(stageAt(p.x)/${B_MAX.toFixed(2)}*${NB - 1}.,0.,${NB - 1}.-.001), k=clamp((24.-(p.z-bendAt(p.x)))*${((HZ - 1) / 64).toFixed(5)},0.,${HZ - 1}.-.001); ivec2 i=ivec2(int(k),int(b)); vec2 f=vec2(k,b)-vec2(i); return mix(mix(texelFetch(uGround,i,0).rgb,texelFetch(uGround,i+ivec2(1,0),0).rgb,f.x),mix(texelFetch(uGround,i+ivec2(0,1),0).rgb,texelFetch(uGround,i+ivec2(1,1),0).rgb,f.x),f.y)*sizeAt(p.x); }
  void main(){ float t=uClock-a0.w, L=a1.w; if(t<0.||t>L){ gl_Position=vec4(2.,2.,2.,1.); return; }
    float kind=floor(a2.z/16.), id=mod(a2.z,16.), k=a3.y; vec3 w=vec3(0.,kind<.5?.35:0.,-${(FLOW * .9).toFixed(1)}); float g=kind<.5?1.1:(kind<1.5?6.8:9.8); float e=exp(-k*t);
    vec3 p=a0.xyz+w*t+(a1.xyz-w)*(1.-e)/k+vec3(0.,-g,0.)*(t-(1.-e)/k)/k; float u=t/L, s=mix(a2.x,a2.y,1.-exp(-3.2*u)), st=1.; vec2 d;
    if(kind>.5&&kind<1.5){ vec3 j=a1.xyz-w; vec2 sv=vec2(dot(j,uRight),dot(j,uUp)); float sp=length(sv); d=normalize(sv+vec2(0.,.6)); st=1.12+min(sp*.055,.75); }                                      // a jet keeps the direction it was thrown in
    else { vec3 v=w+(a1.xyz-w)*e+vec3(0.,-g,0.)*(1.-e)/k-uCamVel; vec2 sv=vec2(dot(v,uRight),dot(v,uUp)); float sp=length(sv); d=sp>.01?sv/sp:vec2(0.,1.);
      st=1.+clamp(sp*(kind<.5?.040*(1.+a3.w):.050)/s,0.,kind<.5?1.2+a3.w:9.); if(kind<.5){ float an=a3.z*6.283, m=smoothstep(1.05,1.5,st); vec2 rd=vec2(cos(an+u*.7),sin(an+u*.7)); d=normalize(mix(rd,d*sign(dot(rd,d)+.001),m)); } }
    vec2 n=vec2(d.y,-d.x), cut=kind<.5?vec2(.90):(kind<1.5?vec2(.88,.96):vec2(.90)), q=aQ*cut*s; q=d*q.y*st+n*q.x; vec3 wp=p+uRight*q.x+uUp*q.y; float dist=dot(p-uCam,uFwd);
    float fade=smoothstep(0.,.06,u)*pow(1.-u,1.25)*smoothstep(mix(1.2,2.5,step(1.,a3.w)),kind<1.5?mix(7.,11.,step(1.,a3.w)):9.,dist);
    float al=a2.w*fade/pow(st,kind>.5&&kind<1.5?.15:.40); vN.x=smoothstep(.10,.55,s*st/max(dist,.5)); vN.yz=vec2(9.); if(kind<1.5){ float d3=.45*s+.25; vec3 gc=ground(p), ga=ground(p+vec3(0.,0.,d3)), gb=ground(p-vec3(0.,0.,d3)); bool over=p.y>gc.x-1.2; float so=1./(.95*s+.22), o0=mix(.60,.12,smoothstep(.5,2.2,s)); vec3 nw=normalize(vec3(0.,1.,-clamp((over?ga.x-gb.x:ga.y-gb.y)/(2.*d3),-6.,6.))); vN.y=o0+dot(nw,wp-vec3(p.x,over?gc.x:gc.y,p.z))*so; if(!over) vN.z=.30+(gc.z-wp.y)*so; al*=1.-mix(.62,.42,step(.5,kind))*vN.x; vec4 k0=uVP*vec4(uKeep,1.), k1=uVP*vec4(p,1.); float d2=length((k1.xy/k1.w-k0.xy/k0.w)*vec2(uAspect,1.)), rs=s*st/max(k1.w,.5); if(k1.w<k0.w+.6) al*=mix(.08,1.,smoothstep(.08+rs*.35,.38+rs*.90,d2)); }   // never hide the surfer
    if(al<.012){ gl_Position=vec4(2.,2.,2.,1.); return; }
    vS=max(a3.x,smoothstep(3.,8.5,p.y)); vC=vec4(al,mix(.46,1.,vS),kind,u); vec2 c=vec2(mod(id,4.),floor(id/4.)); vT=(c+aQ*cut*.49+.5)/4.; vec3 vd=normalize(p-uCam); vec2 sl=vec2(dot(uSun,uRight),dot(uSun,uUp)); vL=vec4(dot(sl,n),dot(sl,d),max(dot(vd,uSun),0.),a3.z); gl_Position=uVP*vec4(wp,1.); }`,
  `in vec2 vT; in vec4 vC,vL; in float vS; in vec3 vN; out vec4 o; uniform sampler2D uSpray;
  void main(){ vec4 t=texture(uSpray,vT); float mist=1.-step(.5,vC.z), e=mist>.5?.14*vC.w:(vC.z<1.5?.10+.44*vC.w:0.)*(1.-.45*vN.x), a=smoothstep(e,e+mix(mix(.62,.95,vN.x),.92,mist),t.r)*vC.x*smoothstep(0.,1.,min(vN.y,vN.z)); if(a<.004) discard;
    float lit=vC.y*clamp(mix(.66,.78,mist)+dot(t.ba*2.-1.,vL.xy)*mix(.62,.50,mist)+.30*(t.g-.5)+(.16+.30*vL.z*vL.z)*(1.-t.r),.06,1.14); vec3 c=mix(mix(vec3(.225,.295,.385),vec3(.330,.392,.450),mist),mix(vec3(.775,.700,.590),vec3(.750,.670,.550),mist)*(1.+.35*pow(vL.z,6.)),lit)*(.90+.20*vL.w)*mix(vec3(.66,.86,1.17),vec3(1.),vS); if(vC.z>1.5) c=mix(c,vec3(.95,.90,.82),.6);
    float glow=mist*(.34+.30*vL.z)*vS; o=vec4(c*a*(1.+.55*glow),a*(1.-.62*glow)); }`, 'spray');      // thin mist in the sun adds its own light to what lies behind, instead of greying it
  let head = 0, clock = 0, turn = 0, fresh = false, acc = [0, 0, 0, 0, 0]; const rnd = (a = 0, b = 1) => a + Math.random() * (b - a);
  const S = {
    get clock() { return clock; }, on: true,
    emit(p, v, { life = 1.4, s0 = .4, s1 = 2, kind = MIST, a = .5, drag = 1.6, sun, long = 0 }) {
      const o = head * F; data[o] = p[0]; data[o + 1] = p[1]; data[o + 2] = p[2]; data[o + 3] = clock; data[o + 4] = v[0]; data[o + 5] = v[1]; data[o + 6] = v[2]; data[o + 7] = life; data[o + 8] = s0; data[o + 9] = s1;
      data[o + 10] = kind * 16 + (kind === MIST ? Math.random() * 8 | 0 : (kind === SPLASH ? 8 : 12) + (Math.random() * 4 | 0)); data[o + 11] = a; data[o + 12] = sun ?? sunSeen(p); data[o + 13] = drag; data[o + 14] = Math.random(); data[o + 15] = long;
      for (const c of copies) { if (head < c.from) c.from = head; if (head > c.to) c.to = head; } head = (head + 1) % N;
    },
    // a jet of water: several clots thrown the same way, the first ones faster. w: speed of the water it leaves, j: speed of the jet
    jet(p, w, j, { n = 3, s = 1.2, a = .9, life = 1.1, drag = 1.6, from = .30, drops = .5, sun } = {}) {
      const lit = sun ?? sunSeen(p); for (let i = 0; i < n; i++) { const f = n > 1 ? i / (n - 1) : 1, k = (from + (1 - from) * f) * rnd(.92, 1.08); S.emit(p, [w[0] + j[0] * k + rnd(-.3, .3), w[1] + j[1] * k + rnd(-.3, .3), w[2] + j[2] * k + rnd(-.3, .3)], { kind: SPLASH, s0: s * (.34 - .12 * f), s1: s * (1.2 - .45 * f) * rnd(.9, 1.15), a: a * (1 - .12 * f), life: life * rnd(.85, 1.15), drag, sun: lit }); }
      if (Math.random() < drops) { const k = rnd(.8, 1.25); S.emit(p, [w[0] + j[0] * k, w[1] + j[1] * k, w[2] + j[2] * k], { kind: DROPS, s0: .25, s1: Math.min(.95, s * rnd(.5, .9)), a: .9, life: life * rnd(.7, 1.1), drag: drag * .5, sun: lit }); }
    },
    // to be called before the picture is begun
    flush() { turn = (turn + 1) % 3; fresh = true; const c = copies[turn]; if (c.to < c.from) return; gl.bindBuffer(gl.ARRAY_BUFFER, c.buf); gl.bufferSubData(gl.ARRAY_BUFFER, c.from * F * 4, data, c.from * F, (c.to - c.from + 1) * F); c.from = N; c.to = -1; },
    clear() { data.fill(-1e6); for (const c of copies) { c.from = 0; c.to = N - 1; } acc = [0, 0, 0, 0, 0]; },
    // spray thrown by the wave itself, around the place the camera looks at
    wave(dt, x, load = 1) {
      const every = (i, rate, f) => { acc[i] += rate * load * dt; let n = Math.min(60, acc[i] | 0); acc[i] -= n; while (n-- > 0) f(); }, xb = wave.xb;
      every(0, 175, () => {                                    // the wind lifts the crest and blows it back: a thin veil far along, a thick curtain near the curl
        const near = Math.random() < .64, px = near ? xb + rnd(-40, 6) : x + rnd(-75, 60), b = stage(px); if (b > 1.12 || Math.random() > (b - .27) * 2.6) return; const q = at(px, TIP + rnd(-2, 7)), f = Math.min(1, (b - .25) * 1.8), J = [rnd(-1, 1.5), rnd(2, 6.2) * (.6 + f * .7), rnd(1.5, 8)];
        if (Math.random() < .34) S.jet([px, q.y + .15, q.z - .1], [0, 0, -FLOW * .9], J, { n: 2, s: rnd(1, 2.3) * (.6 + .6 * f), a: rnd(.35, .75) * (.5 + .5 * f), life: rnd(.8, 1.6), drag: 1.3, drops: .3, sun: 1 });
        else S.emit([px, q.y + .3, q.z - .3], [J[0], J[1] * .9, J[2] - FLOW * .9], { life: rnd(1.4, 3.2), s0: rnd(.5, 1.1), s1: (near ? rnd(3.2, 7.6) : rnd(2.6, 5.6)) * (.62 + .6 * f), a: (near ? rnd(.44, .86) : rnd(.26, .56)) * (.45 + f * .7), drag: 1.2, sun: 1, long: 1.6 });
      });
      if (Math.abs(xb - x) < 170) {
        every(1, 78, () => { const px = xb + rnd(-2, 11), k = Math.random(), h = size(px), p = [px, rnd(-.3, 1.8), 10.2 * h + rnd(-.8, 2.8)]; if (k < .34) S.jet(p, [0, 0, -4], [rnd(-3.5, 3), rnd(5, 14) * h, rnd(1, 10)], { n: 3, s: rnd(1.6, 3.4), a: rnd(.6, 1), life: rnd(.9, 1.7), drag: 1.25 });
          else S.emit(p, [rnd(-3.5, 3), rnd(3, 13) * h, rnd(-1, 6.5)], { life: rnd(1.1, 2.4), s0: rnd(.6, 1.2), s1: rnd(2.4, 5.6), a: rnd(.40, .8), drag: 1.25 }); });     // where the lip lands
        every(2, 100, () => { const u = Math.pow(Math.random(), 1.5) * 66, px = xb + 6 + u, front = Math.random() < .4, q = at(px, front ? rnd(TIP, ROW[12]) : rnd(ROW[12], ROW[15])), p = [px, q.y + rnd(.4, 2), q.z + rnd(.2, 1.4)]; if (Math.random() < .3) S.jet(p, [0, 0, -3], [rnd(-2, 2), rnd(3.5, 9) * (1.15 - u / 90), front ? rnd(3, 9) : rnd(-1, 5)], { n: 2, s: rnd(1.6, 3.2), a: rnd(.5, .9), life: rnd(.9, 1.8), drag: 1.35, drops: .35 });
          else S.emit(p, [rnd(-2, 2), rnd(1.5, 7.5) * (1.15 - u / 90), front ? rnd(0, 6) : rnd(-3, 3)], { life: rnd(1.3, 2.9), s0: rnd(1.3, 2.4), s1: rnd(4, 8.4), a: rnd(.32, .70), drag: 1.35 }); });   // smoke over the white water
        every(4, 16, () => { const px = xb + rnd(3, 13); S.emit([px, rnd(1.4, 4.2), rnd(2.6, 5.6)], [rnd(-9, -1), rnd(-.5, 2.5), rnd(-1, 2)], { life: rnd(.7, 1.6), s0: rnd(.8, 1.4), s1: rnd(2.2, 4.2), a: rnd(.22, .5), drag: 1.2, sun: .2 }); });   // breath of the tube
        every(3, 100, () => { const low = Math.random() < .62, px = low ? xb + rnd(-7, 3) : xb + rnd(-15, 1), b = stage(px), q = at(px, low ? rnd(TIP - 6, TIP + 10) : rnd(TIP - 2, TIP + 6)); if (b < .5) return; S.jet([px - rnd(.2, 1.1), q.y + .1, q.z + rnd(.1, .7)], [0, 0, 2], [rnd(-1.8, .2), low ? rnd(-6, 0) : rnd(-3, 2.5), rnd(1, 6)], { n: 2, s: low ? rnd(1, 2.3) : rnd(.45, 1.05), a: low ? rnd(.6, .95) : rnd(.45, .8), life: low ? rnd(.45, .9) : rnd(.3, .6), drag: .7, drops: .4, sun: 1 }); });       // water torn off the edge of the lip
      }
    },
    step(dt) { clock += dt; },
    draw(u, camVel) { if (!fresh) S.flush(); fresh = false; gl.enable(gl.BLEND); gl.blendFuncSeparate(gl.ONE, gl.ONE_MINUS_SRC_ALPHA, gl.ZERO, gl.ONE); gl.depthMask(false); gl.enable(gl.DEPTH_TEST); P.use({ ...u, uClock: clock, uCamVel: camVel, uGround: ht }); gl.bindVertexArray(copies[turn].va); gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, N); gl.disable(gl.BLEND); gl.depthMask(true); },
  };
  return S;
}
