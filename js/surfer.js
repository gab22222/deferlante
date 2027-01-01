// The surfer: skeleton, poses with the feet always planted on the board, and his shading.
import { program, texture, V, M4, clamp, lerp } from './gl.js';
import { SKY_GLSL } from './sky.js';
import { WAVE_GLSL, CREST_GLSL, SUN } from './wave.js';

const REST = [[0, .123, -.0038], [0, .1288, .0068], [0, .2797, -.0159], [0, .4779, -.0463], [0, .6864, .015], [0, .7828, .047], [.0231, .6111, .0268], [.1998, .5826, .0214], [.3701, .3913, .0192], [.5031, .2648, .2068], [-.0231, .6111, .0268], [-.1998, .5826, .0214], [-.3701, .3913, .0192], [-.5031, .2648, .2068], [.1098, .123, -.0038], [.1489, -.3055, .0308], [.1964, -.7458, .0189], [-.1098, .123, -.0038], [-.1489, -.3055, .0308], [-.1964, -.7458, .0189]];
const HIP = 0, CHEST = 3, NECK = 4, HEAD = 5, NBONE = 21, ANKLE = .073, DECK = .034;

// 3x3 rotations stored as three column vectors
const eye3 = () => [[1, 0, 0], [0, 1, 0], [0, 0, 1]], mv = (R, v) => [R[0][0] * v[0] + R[1][0] * v[1] + R[2][0] * v[2], R[0][1] * v[0] + R[1][1] * v[1] + R[2][1] * v[2], R[0][2] * v[0] + R[1][2] * v[1] + R[2][2] * v[2]];
const mm = (A, B) => [mv(A, B[0]), mv(A, B[1]), mv(A, B[2])], tr = R => [[R[0][0], R[1][0], R[2][0]], [R[0][1], R[1][1], R[2][1]], [R[0][2], R[1][2], R[2][2]]];
const rx = a => { const c = Math.cos(a), s = Math.sin(a); return [[1, 0, 0], [0, c, s], [0, -s, c]]; }, ry = a => { const c = Math.cos(a), s = Math.sin(a); return [[c, 0, -s], [0, 1, 0], [s, 0, c]]; }, rz = a => { const c = Math.cos(a), s = Math.sin(a); return [[c, s, 0], [-s, c, 0], [0, 0, 1]]; };
const ortho = R => { const x = V.norm(R[0]), z = V.norm(V.cross(x, R[1])); return [x, V.cross(z, x), z]; };
const mixR = (A, B, t) => ortho([V.mix(A[0], B[0], t), V.mix(A[1], B[1], t), V.mix(A[2], B[2], t)]);
const frame = (d, p) => { const a = V.norm(d); let b = V.sub(p, V.mul(a, V.dot(a, p))); b = V.norm(b); return [a, b, V.cross(a, b)]; };
const aim = (d0, p0, d1, p1) => mm(frame(d1, p1), tr(frame(d0, p0)));
const DIR = (a, b) => V.norm(V.sub(REST[b], REST[a])), LEN = (a, b) => V.len(V.sub(REST[b], REST[a]));

// Poses, in the axes of the board: x to the left of the nose, y out of the deck, z to the nose. The left foot leads.
// hip: height/offset of the pelvis, h*: turn, forward bend and side bend of the pelvis, c*: the same for the chest, hands are relative to the shoulders' middle.
export const POSES = {
  trim: { hip: [.02, .60, -.16], hy: -62, hp: 24, hr: 0, cy: -46, cp: 26, cr: 4, hl: [-.22, .02, .62], hr2: [.10, .06, -.62], ly: -8, lp: 6, k: .5 },
  drop: { hip: [-.02, .56, -.24], hy: -66, hp: 30, hr: 4, cy: -44, cp: 30, cr: 0, hl: [-.10, .16, .66], hr2: [.10, .34, -.58], ly: -5, lp: 14, k: .5 },
  toe: { hip: [-.20, .47, -.16], hy: -70, hp: 34, hr: -4, cy: -38, cp: 44, cr: -10, hl: [-.42, -.22, .42], hr2: [-.10, .30, -.62], ly: 6, lp: -8, k: .7 },         // turning towards his chest
  heel: { hip: [.22, .47, -.20], hy: -60, hp: 12, hr: 6, cy: -28, cp: 10, cr: 14, hl: [.36, .12, .54], hr2: [.34, .22, -.46], ly: 22, lp: 0, k: .4 },               // turning towards his back
  stall: { hip: [.02, .58, -.40], hy: -64, hp: 10, hr: 8, cy: -44, cp: 12, cr: 10, hl: [-.18, .30, .56], hr2: [.06, .22, -.62], ly: -4, lp: 4, k: .4 },
  tube: { hip: [.02, .36, -.22], hy: -66, hp: 40, hr: 0, cy: -34, cp: 50, cr: 0, hl: [-.18, -.02, .64], hr2: [-.44, .10, -.40], ly: 4, lp: -14, k: .6 },
  wings: { hip: [.02, .52, -.18], hy: -70, hp: 16, hr: 0, cy: -58, cp: 10, cr: 0, hl: [-.10, .44, .60], hr2: [-.04, .48, -.60], ly: -10, lp: 10, k: .6 },
  grab: { hip: [.10, .34, -.20], hy: -62, hp: 34, hr: -8, cy: -40, cp: 56, cr: -14, hl: [.02, .50, .56], hr2: [-.30, -.44, .02], ly: 4, lp: -4, k: .75, g: 1 },
  tuck: { hip: [.04, .32, -.18], hy: -64, hp: 42, hr: 0, cy: -44, cp: 58, cr: 0, hl: [-.30, -.30, .36], hr2: [-.28, -.34, -.26], ly: 0, lp: -10, k: .7 },
  back: { hip: [.05, .37, -.22], hy: -62, hp: 10, hr: -4, cy: -42, cp: 2, cr: -6, hl: [-.04, .60, .46], hr2: [-.30, -.42, .02], ly: 0, lp: -36, k: .85, g: 1 },          // thrown backwards, looking for the water over his head
  front: { hip: [.03, .35, -.14], hy: -66, hp: 48, hr: 0, cy: -50, cp: 76, cr: 0, hl: [-.30, -.44, .40], hr2: [-.18, .36, -.48], ly: 0, lp: 26, k: .85 },                // rolled up over the nose
  land: { hip: [-.02, .34, -.20], hy: -64, hp: 40, hr: 0, cy: -42, cp: 48, cr: 0, hl: [-.30, .10, .56], hr2: [-.10, .20, -.62], ly: 0, lp: -4, k: .7 },
  fall: { hip: [.16, .62, -.10], hy: -30, hp: -18, hr: 24, cy: -10, cp: -20, cr: 26, hl: [.34, .52, .34], hr2: [-.30, .56, -.30], ly: 30, lp: 20, k: .3 },
  sit: { hip: [0, .17, -.20], hy: 0, hp: -6, hr: 0, cy: 0, cp: 8, cr: 0, hl: [.24, -.42, .30], hr2: [-.24, -.42, .30], ly: 0, lp: 0, k: .9 },
};
const KEYS = ['hy', 'hp', 'hr', 'cy', 'cp', 'cr', 'ly', 'lp', 'k'], VECS = ['hip', 'hl', 'hr2'];
export function blendPoses(list, out) {                          // list of [pose, weight]
  let s = 0; for (const [, w] of list) s += w; for (const k of KEYS) { let v = 0; for (const [p, w] of list) v += p[k] * w; out[k] = v / s; }
  for (const k of VECS) { const v = [0, 0, 0]; for (const [p, w] of list) for (let i = 0; i < 3; i++) v[i] += p[k][i] * w; out[k] = V.mul(v, 1 / s); } let g = 0; for (const [p, w] of list) g += (p.g || 0) * w; out.g = g / s; return out;
}
export const copyPose = p => { const o = {}; for (const k of KEYS) o[k] = p[k]; for (const k of VECS) o[k] = [...p[k]]; o.g = p.g || 0; return o; };
export function easePose(cur, to, rate, dt) { const t = 1 - Math.exp(-rate * dt); for (const k of KEYS) cur[k] += (to[k] - cur[k]) * t; for (const k of VECS) for (let i = 0; i < 3; i++) cur[k][i] += (to[k][i] - cur[k][i]) * t; cur.g += ((to.g || 0) - cur.g) * t; }

const D2R = Math.PI / 180;
// two-bone reach: returns the middle joint, the end and the axis of the joint, never over-stretched. A limb is oriented by that axis, which never lines up with it, so it doesn't twist when fully bent.
function reach(A, T, l1, l2, pole) { let d = V.sub(T, A), L = V.len(d); const m = (l1 + l2) * .995; if (L > m) { d = V.mul(d, m / L); L = m; } if (L < Math.abs(l1 - l2) + .02) L = Math.abs(l1 - l2) + .02; const n = V.norm(d), a = (L * L + l1 * l1 - l2 * l2) / (2 * L), h = Math.sqrt(Math.max(0, l1 * l1 - a * a)); let p = V.sub(pole, V.mul(n, V.dot(pole, n))); p = V.norm(p); return [V.add(A, V.add(V.mul(n, a), V.mul(p, h))), V.add(A, V.mul(n, L)), V.cross(n, p)]; }

export function solve(p, out) {
  // world here means the axes of the board; out receives a rotation and a position for each bone
  const R = out.R, P = out.P, rot = (y, pi, r) => mm(ry(y * D2R), mm(rx(pi * D2R), rz(r * D2R)));
  R[0] = rot(p.hy, p.hp, p.hr); P[0] = [p.hip[0], p.hip[1] + DECK, p.hip[2]]; const Rc = rot(p.cy, p.cp, p.cr);
  const child = (c, par) => P[c] = V.add(P[par], mv(R[par], V.sub(REST[c], REST[par])));
  child(1, 0); R[1] = mixR(R[0], Rc, .28); child(2, 1); R[2] = mixR(R[0], Rc, .64); child(3, 2); R[3] = Rc; child(4, 3); const Rh = rot(p.cy * .35 + p.ly, p.cp * .10 + p.lp, p.cr * .25); R[4] = mixR(Rc, Rh, .5); child(5, 4); R[5] = Rh;
  // arms
  const mid = V.add(P[3], mv(R[3], [0, .115, .06]));
  for (const [cl, ar, fo, ha, T, s] of [[6, 7, 8, 9, p.hl, 1], [10, 11, 12, 13, p.hr2, -1]]) {
    child(cl, 3); let t = V.add(mid, T);
    if (p.g > .01 && s < 0) t = V.mix(t, [-.215, DECK + .015, .0], p.g);                    // rear hand takes the rail
    const raise = clamp((t[1] - P[3][1]) * .5, -.12, .35); R[cl] = mm(R[3], rz(s * raise)); child(ar, cl);
    const l1 = LEN(ar, fo), l2 = LEN(fo, ha), pole = V.add(mv(R[3], [s * .35, -.55, -.55]), [0, -.25, 0]), [E, H, q] = reach(P[ar], t, l1, l2, pole);
    const back = [0, 0, -1], ax = (a, b) => V.cross(DIR(a, b), back); R[ar] = aim(DIR(ar, fo), ax(ar, fo), V.sub(E, P[ar]), q); P[fo] = E; R[fo] = aim(DIR(fo, ha), ax(fo, ha), V.sub(H, E), q); P[ha] = H; R[ha] = mixR(R[fo], R[3], .18);
  }
  // legs: ankles stay on the deck
  const FL = out.front, FR = out.back;
  for (const [th, ca, fo, F, s] of [[14, 15, 16, FL, 1], [17, 18, 19, FR, -1]]) {
    child(th, 0); const Rf = mm(ry(F[3] * D2R), rx(F[4] * D2R)), A = [F[0], F[1] + DECK + ANKLE, F[2]], l1 = LEN(th, ca), l2 = LEN(ca, fo), fw = mv(Rf, [0, 0, 1]), body = mv(R[0], [0, 0, 1]);
    const pole = V.add(V.add(V.mul(fw, .55), V.mul(body, .6)), [0, .25, s * (.42 - p.k * .75)]), [K, E, q] = reach(P[th], A, l1, l2, pole);
    const ax = (a, b) => V.cross(DIR(a, b), [0, 0, 1]); R[th] = aim(DIR(th, ca), ax(th, ca), V.sub(K, P[th]), q); P[ca] = K; R[ca] = aim(DIR(ca, fo), ax(ca, fo), V.sub(E, K), q); P[fo] = E; R[fo] = Rf;
  }
  return out;
}
export const newRig = () => ({ R: Array.from({ length: 20 }, eye3), P: REST.map(v => [...v]), front: [0, 0, .20, -62, 0], back: [0, .012, -.56, -84, 0] });

export async function loadSurfer(gl, file) {                    // file: the answer to a request already sent
  const SK = `layout(location=0) in vec3 aP; layout(location=1) in vec3 aN; layout(location=2) in vec4 aC; layout(location=3) in vec4 aJ; layout(location=4) in vec4 aW; layout(location=5) in float aK; uniform vec4 uB[${NBONE * 3}];
  mat4x3 bone(int i){ vec4 a=uB[i*3],b=uB[i*3+1],c=uB[i*3+2]; return mat4x3(a.x,b.x,c.x,a.y,b.y,c.y,a.z,b.z,c.z,a.w,b.w,c.w); }
  mat4x3 skin(){ ivec4 j=ivec4(aJ+.5); return bone(j.x)*aW.x+bone(j.y)*aW.y+bone(j.z)*aW.z+bone(j.w)*aW.w; }\n`;
  const P = program(gl, SK + `uniform mat4 uVP; out vec3 vP,vN,vQ,vM; out vec4 vC; out float vK; void main(){ mat4x3 m=skin(); vec3 p=m*vec4(aP*1.25,1.); vP=p; vN=mat3(m)*aN; vC=aC; vK=aK; vQ=aP*1.25; vM=aN; gl_Position=uVP*vec4(p,1.); }`,
    SKY_GLSL + WAVE_GLSL + CREST_GLSL + `in vec3 vP,vN,vQ,vM; in vec4 vC; in float vK; out vec4 o; uniform vec3 uCam; uniform float uWet;
    // the board is painted here, in its own axes: white, the nose red fading through orange, a red tail cut in a V, a stringer, a grooved pad and the shadow of his feet
    vec3 paintBoard(vec3 q){ float z=q.z/.93, ax=abs(q.x), y=q.y-.135*pow(max(0.,z-.05),2.4)-.045*pow(max(0.,-z-.15),2.), e=fwidth(z)+.0015, ex=fwidth(q.x)+.0004; if(y<-.036) return mix(vec3(.022,.022,.028),vec3(.50,.020,.020),smoothstep(-.085,-.050,y));
      float n=z+1.1*ax*ax, t=-z-.80+1.15*ax; vec3 c=mix(vec3(.80,.775,.73),vec3(.88,.34,.12),smoothstep(.16,.58,n)*.9); c=mix(c,vec3(.72,.036,.020),smoothstep(.34,.72,n)); c=mix(c,vec3(.64,.026,.024),smoothstep(-e,e,t)); c=mix(c,vec3(.035,.04,.06),1.-smoothstep(.007,.007+e,abs(t+.026)));
      c=mix(c,vec3(.24,.12,.055),.7*(1.-smoothstep(.0018,.0018+ex,ax)));
      if(y>0.){ vec2 b=vec2(ax-.105,(abs(z+.635)-.125)*.93); float d=length(max(b,0.))+min(max(b.x,b.y),0.)-.016, g=sin(q.x*340.)*clamp(1.4-fwidth(q.x)*130.,0.,1.); vec3 k=vec3(.030,.032,.040)*(1.+.55*g); k=mix(k,vec3(.60,.035,.025),1.-smoothstep(.003,.003+e,abs(z+.515))); c=mix(c,k,1.-smoothstep(-ex,ex,d));
        vec2 f=vec2(q.x/.125,(q.z-.20)/.058), h=vec2(q.x/.125,(q.z+.56)/.058); c*=(1.-.50*exp(-dot(f,f)))*(1.-.45*exp(-dot(h,h))); }
      return c; }
    // dark shorts with palm leaves
    float frond(vec2 u,float s){ vec2 i=floor(u/s), f=(fract(u/s)-.5)*2.; float r=fract(sin(dot(i,vec2(12.98,78.23))+s*91.)*43758.5), a=r*6.283; f=mat2(cos(a),sin(a),-sin(a),cos(a))*(f+(vec2(fract(r*17.),fract(r*31.))-.5)*.5)*1.12; float e=.03+2.*length(vec2(dFdx(vQ.y),dFdy(vQ.y)))/s; return (1.-smoothstep(-e,e,abs(f.y)-.56*max(0.,1.-f.x*f.x)))*smoothstep(-.30-e,.30+e,sin((f.x*1.3-abs(f.y)*1.5)*14.))*smoothstep(.01,.05+e,abs(f.y)); }
    vec3 paintShorts(vec3 q,vec3 m){ vec2 u=abs(m.z)>abs(m.x)?q.xy:q.zy+vec2(.37,.11); vec3 c=vec3(.013,.017,.028); c=mix(c,vec3(.10,.20,.125),frond(u,.150)); c=mix(c,vec3(.47,.39,.17),.85*frond(u+vec2(.43,.27),.115)); c=mix(c,vec3(.55,.13,.05),.8*frond(u+vec2(.19,.66),.095)*step(.5,fract(sin(dot(floor((u+vec2(.19,.66))/.095),vec2(41.3,17.9)))*971.3)));
      return mix(c,vec3(.020,.024,.036),smoothstep(.200,.203,q.y)); }
    void main(){ if(vK>.5&&vK<1.5&&vQ.y>.213) discard; vec3 V=normalize(uCam-vP), N=normalize(vN+vec3(0.,1e-5,0.)); if(!gl_FrontFacing&&!(vK>1.5&&vK<2.5)) N=-N; vec3 a=lin(max(vC.rgb,0.)); float ao=clamp(vC.a,0.,1.), nl=dot(N,uSun), s=mix(.62,1.,sunSeen(vP)); float k=vK; bool skin=k<.5, hair=k>1.5&&k<2.5, board=k>3.5; if(board) a=paintBoard(vQ); else if(k>.5&&k<1.5) a=paintShorts(vQ,vM); if(skin) a*=vec3(.86,.68,.55); if(hair) a=mix(a,vec3(.42,.27,.105),.55)*vec3(.92,.78,.62);
      float wrap=skin?.22:(hair?.35:.05); float d=clamp((nl+wrap)/(1.+wrap),0.,1.); vec3 sun=vec3(1.,.82,.60)*1.38; vec3 sky=mix(vec3(.045,.115,.155),vec3(.20,.28,.42),N.y*.5+.5); vec3 warm=vec3(.60,.48,.34)*pow(clamp(dot(N,normalize(vec3(uSun.x,.12,uSun.z)))*.5+.5,0.,1.),2.);
      vec3 key=normalize(V+vec3(0.,.55,0.)+.5*uSun); vec3 c=a*(vec3(1.,.80,.60)*(skin?.30:.42)*clamp(dot(N,key),0.,1.)*ao*ao+sun*d*s*mix(.72,1.,ao)*(skin?1.22:1.)+(sky+warm*.30*mix(.45,1.,s))*ao);
      if(board) c*=.80;
      if(skin){ float t=clamp((nl+.45)/1.45,0.,1.)-d; c+=a*vec3(.62,.17,.07)*max(t,0.)*s; }
      float nv=max(dot(N,V),0.), rim=pow(1.-nv,3.); vec3 H=normalize(V+uSun); float gl=board?90.:(hair?26.:34.), sp=pow(max(dot(N,H),0.),gl)*(board?.30:(hair?.2:.16*uWet)); c+=vec3(1.,.88,.70)*sp*1.5*s*ao;
      vec3 R=reflect(-V,N); c+=skyEnv(vec3(R.x,abs(R.y)*.8+.1,R.z),5.)*(board?.04+.55*pow(1.-nv,5.):(.02+(hair?.10:.15)*rim)*uWet*ao); float back=pow(max(dot(-V,uSun),0.),3.); c+=(a*.75+.10)*vec3(1.,.78,.52)*min(rim,.55)*back*s*(hair?1.1:1.7)*ao;
      o=vec4(c,-distance(uCam,vP)); }`, 'surfer');
  const S = program(gl, SK + `uniform mat4 uM; void main(){ gl_Position=uM*vec4(skin()*vec4(aP*1.25,1.),1.); }`, `out vec4 o; void main(){ o=vec4(1.); }`, 'shade');
  const txt = atob((await (await file).json()).base64), raw = new Uint8Array(txt.length); for (let i = 0; i < raw.length; i++) raw[i] = txt.charCodeAt(i); const buf = raw.buffer, h = new Uint32Array(buf, 0, 4), nv = h[0], ni = h[1], st = h[2];
  const vb = gl.createBuffer(), ib = gl.createBuffer(), va = gl.createVertexArray(); gl.bindVertexArray(va); gl.bindBuffer(gl.ARRAY_BUFFER, vb); gl.bufferData(gl.ARRAY_BUFFER, new Uint8Array(buf, 16, nv * st), gl.STATIC_DRAW);
  gl.enableVertexAttribArray(0); gl.vertexAttribPointer(0, 3, gl.SHORT, true, st, 0); gl.enableVertexAttribArray(5); gl.vertexAttribPointer(5, 1, gl.UNSIGNED_SHORT, false, st, 6); gl.enableVertexAttribArray(1); gl.vertexAttribPointer(1, 3, gl.BYTE, true, st, 8);
  gl.enableVertexAttribArray(2); gl.vertexAttribPointer(2, 4, gl.UNSIGNED_BYTE, true, st, 12); gl.enableVertexAttribArray(3); gl.vertexAttribPointer(3, 4, gl.UNSIGNED_BYTE, false, st, 16); gl.enableVertexAttribArray(4); gl.vertexAttribPointer(4, 4, gl.UNSIGNED_BYTE, true, st, 20);
  gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, ib); gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, new Uint8Array(buf.slice(16 + nv * st, 16 + nv * st + ni * 2)), gl.STATIC_DRAW); gl.bindVertexArray(null);
  const SZ = 256, stx = texture(gl, { w: SZ, h: SZ, ifmt: gl.RGBA8, fmt: gl.RGBA, type: gl.UNSIGNED_BYTE, mips: false }), sfb = gl.createFramebuffer(); gl.bindFramebuffer(gl.FRAMEBUFFER, sfb); gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, stx, 0); gl.bindFramebuffer(gl.FRAMEBUFFER, null);
  const bones = new Float32Array(NBONE * 12), rig = newRig();
  const put = (i, R, p, piv) => { const o = i * 12, t = V.sub(p, mv(R, piv)); for (let r = 0; r < 3; r++) { bones[o + r * 4] = R[0][r]; bones[o + r * 4 + 1] = R[1][r]; bones[o + r * 4 + 2] = R[2][r]; bones[o + r * 4 + 3] = t[r]; } };
  const me = {
    rig, pos: [0, 0, 0], visible: true, shade: { tex: stx, m: new Float32Array(16), on: 1 },
    // B: board axes in the world as three column vectors, pos: middle of the board, body: optional separate placement when he has fallen off
    place(pose, B, pos, body) { solve(pose, rig); const Q = body ? body.R : B, q = body ? body.p : pos; for (let i = 0; i < 20; i++) put(i, mm(Q, rig.R[i]), V.add(q, mv(Q, rig.P[i])), REST[i]); put(20, B, pos, [0, 0, 0]); me.pos = q; me.head = V.add(q, mv(Q, rig.P[5])); me.handL = V.add(q, mv(Q, rig.P[9])); me.handR = V.add(q, mv(Q, rig.P[13])); },
    drawShade() { if (!me.visible) { me.shade.on = 0; return; } me.shade.on = 1; const c = V.add(me.pos, [0, .6, 0]), v = M4.view(V.add(c, V.mul(SUN, 12)), V.mul(SUN, -1), [0, 1, 0]); me.shade.m.set(M4.mul(M4.ortho(4.4, 4.4, .1, 40), v)); gl.bindFramebuffer(gl.FRAMEBUFFER, sfb); gl.viewport(0, 0, SZ, SZ); gl.clearColor(0, 0, 0, 0); gl.clear(gl.COLOR_BUFFER_BIT); gl.disable(gl.DEPTH_TEST); gl.disable(gl.BLEND); S.use({ uB: bones, uM: me.shade.m }); gl.bindVertexArray(va); gl.drawElements(gl.TRIANGLES, ni, gl.UNSIGNED_SHORT, 0); },
    draw(u) { if (!me.visible) return; gl.enable(gl.DEPTH_TEST); gl.depthMask(true); gl.disable(gl.BLEND); P.use({ ...u, uB: bones, uWet: 1 }); gl.bindVertexArray(va); gl.drawElements(gl.TRIANGLES, ni, gl.UNSIGNED_SHORT, 0); },
  };
  return me;
}
export { ry, rx, rz, mm, mv, tr, ortho, mixR };
