// The ride: how the board moves on the wave, jumps, tubes, falls, points, and where the camera stands.
import * as W from './wave.js';
import { V, clamp, lerp, sstep, damp } from './gl.js';
import { ripple } from './textures.js';
import { flowOffsets } from './water.js';
import { POSES, copyPose, blendPoses, easePose, mm, mv, tr, ortho, rz, ry, rx } from './surfer.js';
import { MIST, SPLASH, DROPS } from './spray.js';

const { ROW, TIP, FLOW } = W, G = 9.81, PI = Math.PI, TAU = 2 * PI, FLIP = 7.0, COM = .62, wrapA = a => a - 2 * PI * Math.round(a / (2 * PI)), rnd = (a = 0, b = 1) => a + Math.random() * (b - a);
// a spring without bounce: it starts and stops gently, whatever the jump of its goal
const spring = (s, to, w, dt) => { const e = Math.exp(-w * dt), d = s.x - to, t = (s.v + w * d) * dt; s.v = (s.v - w * t) * e; return s.x = to + (d + t) * e; };
const about = (k, a, v) => { const c = Math.cos(a), s = Math.sin(a), d = V.dot(k, v) * (1 - c), x = V.cross(k, v); return [v[0] * c + x[0] * s + k[0] * d, v[1] * c + x[1] * s + k[1] * d, v[2] * c + x[2] * s + k[2] * d]; };
const RA = [.966, .259, -.259, .966], RB = [.906, -.423, .423, .906];
export const calmAt = (r, b) => { const f = sstep(ROW[3], ROW[5], r) * (1 - .75 * sstep(ROW[13], ROW[16], r)) * (1 - sstep(ROW[17], ROW[18], r)), l = sstep(ROW[7], ROW[9], r) * (1 - sstep(ROW[13], ROW[15], r)) * sstep(.3, .6, b); return lerp(1, .34, f) * lerp(1, .12, l); };

export function createGame({ surfer, spray, trail, renderer, audio, on }) {
  const g = {
    mode: 'menu', t: 0, flow: 0, x: 0, S: 50, vx: -10, vs: 0, th: PI, om: 0, dir: -1, lean: 0, idle: 0, row: 60, y: 0, z: 0, pos: [0, 0, 0], B: [[1, 0, 0], [0, 1, 0], [0, 0, 1]], speed: 0, tube: 0, tubeT: 0, air: null, fallT: 0, body: null,
    score: 0, shown: 0, mult: 1, chain: 0, chainT: 0, rideT: 0, best: { air: 0, tube: 0, speed: 0, tricks: 0 }, input: { steer: 0, lift: 0, hold: false, tap: 0 }, pose: copyPose(POSES.trim), n: [0, 1, 0], bob: 0, slow: 1, portrait: false, power: 1, turn: null, fade: 1, shake: 0,
  };
  const cam = g.cam = { pos: [8, 4, 14], yaw: PI, pitch: -.14, fov: 60 * PI / 180, fwd: [-1, 0, 0], up: [0, 1, 0], pf: null, pu: null, vel: [0, 0, 0], Y: { x: -PI, v: 0 }, way: -1, D: { x: 9, v: 0 }, H: { x: 3.3, v: 0 }, A: { x: 0, v: 0 }, f: [0, 0, 0], roll: 0 }, P = {}, want = copyPose(POSES.trim);
  const tangents = (x, r) => { const a = W.at(x - .4, r), b = W.at(x + .4, r), p = W.at(x, r, P), Tx = V.norm([.8, b.y - a.y, b.z - a.z]), Ts = [0, p.ty, p.tz]; const N = V.norm(V.cross(Tx, Ts)); return { p, Tx, Ts: V.norm(V.cross(N, Tx)), N }; };
  const chop = (x, Q, r, b) => { const o = g.off, q = Q, A = ripple.at((RA[0] * x + RA[2] * q) / 46 + o.uOffA[0], (RA[1] * x + RA[3] * q) / 46 + o.uOffA[1]), C = ripple.at((RB[0] * x + RB[2] * q) / 13.7 + o.uOffA[2], (RB[1] * x + RB[3] * q) / 13.7 + o.uOffA[3]); return (A * 1.9 + C * .62) * calmAt(r, b); };

  // ---------------------------------------------------------------- score
  const trick = (name, pts, big) => { pts = Math.round(pts / 10) * 10; if (pts < 10) return; g.chain++; g.chainT = 4.2; g.mult = Math.min(8, 1 + (g.chain - 1) * .5); const v = Math.round(pts * g.mult / 10) * 10; g.score += v; g.best.tricks++; on.trick?.(name, v, g.mult, big); };
  const splash = (p, n, k, up = 7) => {
    const m = Math.max(1, n * .32 | 0), a0 = rnd(0, 6.28); for (let i = 0; i < m; i++) { const a = a0 + (i + rnd(-.3, .3)) * 6.283 / m, o = rnd(.25, 1), v = up * rnd(.65, 1.15) * (1.1 - .45 * o); spray.jet([p[0] + Math.cos(a) * k * .25, p[1] + .1, p[2] + Math.sin(a) * k * .25], [0, 0, -4], [Math.cos(a) * o * up * .72, v, Math.sin(a) * o * up * .72 + 1], { n: n > 8 ? 3 : 2, s: rnd(.9, 1.45) * k, a: rnd(.8, 1), life: rnd(.75, 1.25), drag: 1.7 }); }
    for (let i = 0; i < n * .36; i++) { const a = rnd(0, 6.28), r = rnd(.2, 1) * k; spray.emit([p[0] + Math.cos(a) * r * .4, p[1] + rnd(0, .3), p[2] + Math.sin(a) * r * .4], [Math.cos(a) * rnd(1, 4) * k, rnd(1, up * .7), Math.sin(a) * rnd(1, 4) * k - 3], { life: rnd(.8, 1.7), s0: rnd(.3, .7), s1: rnd(1.4, 3.2) * k, a: rnd(.45, .85), drag: 1.7 }); }
  };
  const wetLens = (n, k = 1) => { const D = renderer.drops; for (let i = 0; i < n && D.length < 14; i++) D.push({ x: Math.random() < .5 ? rnd(.02, .30) : rnd(.70, .98), y: rnd(.12, .98), r: Math.pow(rnd(.15, 1), 2.2) * .030 * k + .004, a: rnd(.5, 1), v: rnd(0, .05), l: rnd(1.2, 3.2) }); };

  // ---------------------------------------------------------------- on the water
  function ride(dt) {
    const I = g.input, boost = I.lift > .35 ? 2.4 * I.lift : 0, brake = I.lift < -.35 ? 1.6 * -I.lift : 0; g.stall = damp(g.stall || 0, brake ? 1 : 0, brake ? 2.2 : 1.1, dt); let { p, Tx, Ts, N } = tangents(g.x, g.row); const w = W.flowAt(p.y), steer = clamp(I.steer, -1, 1), b = p.b;
    let rx_ = g.vx, rs = g.vs - w, c = Math.cos(g.th), s = Math.sin(g.th), u = rx_ * c + rs * s, l = -rx_ * s + rs * c; const sp = Math.hypot(u, l);
    // steering: a sharper turn costs a little speed, gliding straight costs almost none
    const rate = -steer * lerp(3.1, 2.15, clamp(sp / 26, 0, 1)) * clamp(sp / 5, .25, 1); const upA = wrapA(g.th - PI / 2), hold = g.vs > 1 && upA * g.dir < .15 && upA * g.dir > -.62 && steer * g.dir < 0 ? .22 : 1;      // held turns end pointing at the lip, not beyond it
    g.om += (rate * hold - g.om) * (1 - Math.exp(-9 * dt)); g.th += g.om * dt; g.th += wrapA(Math.atan2(rs, rx_) - g.th) * 1.1 * dt;
    if (Math.abs(steer) < .06) {                                 // hands off: he settles on a line half way up the face
      g.idle += dt; const S2 = W.at(g.x, lerp(ROW[5], ROW[6], .15)).S, vsW = clamp((S2 - g.S) * .75, -5.5, 5), a = Math.atan2(vsW - w, g.dir * Math.max(brake ? 4.5 : 9, Math.abs(g.vx))); g.th += clamp(wrapA(a - g.th) * 2.4, -1.7, 1.7) * dt * sstep(.12, .5, g.idle);
    } else g.idle = 0;
    // near the lip without the speed to fly, he turns back down
    const lipRow = lerp(TIP - 2, ROW[7], sstep(.46, .64, b)), topS = W.at(g.x, lipRow).S; if (g.vs > -1 && g.vs < 4.2 && topS - g.S < 1.6) g.th += clamp(wrapA(Math.atan2(-9, g.dir * 7) - g.th) * 5, -4, 4) * dt;
    c = Math.cos(g.th); s = Math.sin(g.th); u = rx_ * c + rs * s; l = -rx_ * s + rs * c;
    const l2 = l * Math.exp(-6.5 * dt), left = Math.hypot(u, l) - Math.hypot(u, l2); u += Math.sign(u || 1) * left * .80;
    u += (-(.035 * u + .0074 * u * Math.abs(u)) * (1 + brake * 1.6) + boost * (sp < 22 ? 1 : 0)) * dt;
    g.vx = u * c - l2 * s; g.vs = u * s + l2 * c + w - G * p.ty * .97 * dt; if (brake) g.vx *= 1 - (Math.abs(g.vx) > 5 ? .62 * brake * dt : 0); else g.vx += g.dir * .55 * dt * (Math.abs(g.vx) < 13 ? 1 : 0);
    if (Math.abs(g.vx) > 2.5) g.dir = damp(g.dir, Math.sign(g.vx), 2.2, dt);
    g.x += g.vx * dt; const S0 = g.S; g.S += g.vs * dt; g.speed = Math.hypot(g.vx, g.vs * p.ty, g.vs * p.tz + FLOW);
    g.lean = damp(g.lean, clamp(-g.om / 2.3, -1, 1) * clamp(sp / 14, .3, 1), 8, dt);
    // the wave has edges
    if (g.S < 8) { g.S = 8; g.vs = Math.max(0, g.vs); }
    g.row = W.rowAt(g.x, g.S); const b2 = W.stage(g.x);
    if (g.S >= topS) {
      if (g.vs > 3 && b2 < .66) return launch();
      g.S = topS - .02; g.vs = Math.min(g.vs, -1.2); g.row = W.rowAt(g.x, g.S);
    }
    // in the tube, or caught by it
    const z = W.at(g.x, g.row, P).z, under = b2 > .74 && z < 8.2 && P.y < 6;
    if (b2 > 1.12 || (b2 > .97 && z >= 7.4 && z < 12.5 && P.y < 2)) return fall(b2 > 1.12 ? 'mousse' : 'lèvre');
    if (under) { g.tube = damp(g.tube, 1, 6, dt); g.tubeT += dt; g.score += Math.round(dt * 260 * g.mult * (1 + g.tubeT * .5)); g.chainT = Math.max(g.chainT, 2.5); on.tube?.(g.tubeT); }
    else { g.tube = damp(g.tube, 0, 4, dt); if (g.tubeT > 0 && b2 < .70) { if (g.tubeT > .55) trick(g.tubeT > 3 ? 'Tube profond' : 'Tube', 250 * g.tubeT, true); g.best.tube = Math.max(g.best.tube, g.tubeT); g.tubeT = 0; } }
    watchTurn(dt, sp, p); wake(dt, sp, u, Tx, Ts, N, w);
  }
  // names the turns from what the board really did
  function watchTurn(dt, sp, p) {
    const T = g.turn, a = Math.abs(g.om); if (!T) { if (a > 1.05 && sp > 8) g.turn = { s: Math.sign(g.om), a: 0, top: p.y, low: p.y, v: sp, up: g.om * g.dir > 0 }; return; }
    if (Math.sign(g.om) !== T.s || a < .5) { g.turn = null; const deg = T.a * 57.3; if (deg < 62) return; const k = T.v / 14; if (T.up) { if (deg > 78) trick(T.low < 2.4 ? 'Bottom turn' : 'Remontée', deg * .8 * k); } else if (T.top > 4.8) trick(deg > 125 ? 'Cutback' : 'Roller', deg * 1.6 * k, deg > 125); else if (deg > 80) trick('Carve', deg * k); return; }
    T.a += a * dt; T.top = Math.max(T.top, p.y); T.low = Math.min(T.low, p.y); T.v = Math.max(T.v, sp);
  }
  let wakeAcc = 0, sprayAcc = 0, mistAcc = 0; const old = [];
  function wake(dt, sp, u, Tx, Ts, N, w) {
    const ct = Math.cos(g.th), st = Math.sin(g.th), h = V.add(V.mul(Tx, ct), V.mul(Ts, st)), left = V.cross(N, h), k = Math.abs(g.lean), Q = P.Q, k2 = FLOW / w, fast = clamp(sp / 18, .25, 1.2);
    // on the water: two white edges and the milky green water between them, all white when the rail digs in
    wakeAcc += dt; if (wakeAcc > 1 / 90) { wakeAcc = 0; const m = Q - g.flow, wd = lerp(.27, .62, k) * lerp(.8, 1.15, clamp(sp / 20, 0, 1)), n1 = .5 + .5 * Math.sin(m * 1.31 + 2 * Math.sin(m * .37)), n2 = .5 + .5 * Math.sin(m * 1.07 + 2.2 * Math.sin(m * .43 + 1) + 2);
      const put = (a, back, side, len, wide, fresh, old, green) => trail.stamp(a.x - a.c * back - a.s * side, a.m + (-a.s * back + a.c * side) * a.k2, len, wide * (.6 + .4 * a.k2), Math.atan2(a.s * a.k2, a.c), fresh, old, green);
      const o = g.lean * .30, a = { x: g.x, m, c: ct, s: st, k2, k, wd, o, out: Math.sign(g.lean || 1), t: g.t, e: 0, n1, n2 }; put(a, 1.0, o, .6, wd * 1.3, rnd(.30, .52) * clamp(sp / 14, .3, 1) * (1 - k) + .88 * k, lerp(.46, .9, k), 1);
      for (const q of [1, -1]) { const f = q > 0 ? lerp(.62, 1, k) : .30 + .45 * n1; put(a, .85, o + a.out * q * wd * (.86 + .26 * n1) + rnd(-.07, .07), .24, lerp(.09, q > 0 ? .24 : .13, k) * rnd(.6, 1.7), f * rnd(.45, 1.1), .7, 1); } old.push(a);
      // then the foam spreads sideways and tears
      while (old.length && g.t - old[0].t > 1.15) old.shift(); for (const b of old) { const age = g.t - b.t; if (b.e === 0 && age > .38 || b.e === 1 && age > 1) { b.e++; const q = b.e === 1 ? .34 : .82, f = (b.e === 1 ? .82 : .58) * lerp(.75, 1, b.k), z = b.wd + q; put(b, .85, b.o + b.out * z * (.95 + .12 * b.n2) + rnd(-.1, .1), .24, rnd(.07, .22), f * rnd(.3, 1.1), .7 * f, .8); put(b, .85, b.o - b.out * z * (.9 + .2 * b.n1) + rnd(-.1, .1), .24, rnd(.06, .18), f * b.n2 * rnd(.3, 1), .6 * f, .8); } } }
    // in the air: jets that leave the rail, and the cloud they turn into
    const out = V.mul(left, Math.sign(g.lean || 1)), tail = V.add(g.pos, V.mul(h, -.45)), from = V.add(V.mul(V.add(V.mul(Tx, g.vx), V.mul(Ts, g.vs)), .42), V.mul(Ts, w * .55));
    const J = pw => V.add(V.add(V.mul(out, pw * rnd(.55, 1)), V.mul(N, pw * rnd(.42, .95))), V.add(V.mul(h, -pw * rnd(0, .45)), [0, pw * rnd(.05, .3), 0]));
    sprayAcc += dt * fast * (5 + 34 * Math.pow(k, 1.15)); while (sprayAcc >= 1) { sprayAcc--; const pw = lerp(1.7, 8.6, k) * rnd(.6, 1.12) * fast; spray.jet(V.add(V.add(tail, V.mul(h, rnd(-.35, .95))), V.mul(out, .22)), from, J(pw), { n: k > .3 ? 4 : 2, s: lerp(.42, 1.55, k) * rnd(.75, 1.3), a: lerp(.6, 1, k), life: lerp(.6, 1.25, k) * rnd(.8, 1.15), drag: 1.7, from: .22 }); }
    mistAcc += dt * fast * (7 + 62 * Math.pow(k, 1.2)); while (mistAcc >= 1) { mistAcc--; const pw = lerp(1, 5.6, k) * rnd(.3, 1) * fast; spray.emit(V.add(tail, V.mul(h, rnd(-.6, .6))), V.add(from, J(pw)), { life: lerp(.7, 1.9, k) * rnd(.75, 1.2), s0: rnd(.18, .4) * (1 + k), s1: rnd(.9, 1.6) + 3.2 * k * rnd(.5, 1), a: lerp(.22, .72, k) * rnd(.7, 1.1), drag: 1.7 }); }
  }

  // ---------------------------------------------------------------- in the air
  function launch() {
    const { p, Tx, Ts, N } = tangents(g.x, g.row), v = V.add(V.mul(Tx, g.vx), V.mul(Ts, g.vs)); v[1] = Math.min(13, Math.max(v[1], 3.6) * 1.14 + (g.input.lift > .3 ? .8 : 0)); const T = 2 * v[1] / 8.2; v[2] = lerp(v[2], 1.6, .55);
    g.air = { v, spin: 0, rate: 0, t: 0, y0: p.y, top: p.y, grab: 0, n: N, f: V.add(V.mul(Tx, Math.cos(g.th)), V.mul(Ts, Math.sin(g.th))), T, left: T + .6, flip: 0, fr: 0, held: 0, go: 0, from: 0, lock: 0 }; g.mode = 'air'; g.turn = null; g.pos = [g.x, p.y, p.z]; g.tubeT = 0; splash(g.pos, 22, .85, 6.5); audio?.event('jump', clamp(v[1] / 10, .3, 1)); on.air?.(true); if (Math.abs(g.input.lift) > .4) g.air.lock = Math.sign(g.input.lift);
  }
  function fly(dt) {
    const A = g.air, I = g.input; A.t += dt; A.v[1] -= 8.2 * dt; A.v[0] *= Math.exp(-.05 * dt); g.pos = V.add(g.pos, V.mul(A.v, dt)); g.x = g.pos[0]; A.top = Math.max(A.top, g.pos[1]);
    { const yt = A.y0 * .60, dy = Math.max(0, g.pos[1] - yt), left = (A.v[1] + Math.sqrt(Math.max(0, A.v[1] * A.v[1] + 16.4 * dy))) / 8.2, xl = g.x + A.v[0] * left, m = W.nearest(xl, yt, W.at(xl, ROW[6]).z + 1, ROW[4], ROW[8]), zt = W.at(xl, m.row).z + .25; A.left = left; if (left > .05) A.v[2] = damp(A.v[2], clamp((zt - g.pos[2]) / left, -7, 9), 5.5, dt); }
    const steer = clamp(I.steer, -1, 1), near = A.v[1] < 0 ? clamp((g.pos[1] - 4) / 4, 0, 1) : 1; A.rate = damp(A.rate, -steer * 7.6, 7, dt); 
    if (Math.abs(steer) < .1) { const q = Math.round(A.spin / PI) * PI; A.rate = damp(A.rate, (q - A.spin) * 5, 6, dt); }      // let go and he squares up for the landing
    A.spin += A.rate * dt; if (I.hold && A.t > .18) A.grab += dt; g.lean = damp(g.lean, steer * .4, 5, dt); salto(A, I, steer, dt);
    g.speed = Math.hypot(A.v[0], A.v[1], A.v[2] + FLOW); const n = W.nearest(g.x, g.pos[1], g.pos[2], 0, TIP + 14); g.row = n.row;
    if (A.t > .15 && n.d < .06 && A.v[1] < 2) land(n);
  }
  // somersaults: stick down = backflip, stick up = front flip (backward turns count as positive angles).
  // A stick already pushed when he takes off must come back first. A flick is enough for one whole turn; held, he goes on as long as there is time for one more.
  function salto(A, I, steer, dt) {
    let lift = clamp(I.lift, -1, 1); if (A.lock) { if (lift * A.lock < .3) A.lock = 0; else lift = 0; } A.held = Math.abs(lift) > .4 && Math.abs(lift) > Math.abs(steer) * .75 ? A.held + dt : 0;
    const pull = A.held > .05 ? -Math.sign(lift) : 0, left = Math.max(A.left, .02), one = TAU / FLIP, time = left > one * .97;
    if (!A.go && pull && time) { A.go = pull; A.from = TAU * Math.round(A.flip / TAU); audio?.event('spin', .8); }
    let to = 0; if (A.go) { let rest = TAU - (A.flip - A.from) * A.go; if (rest < .05) { A.from += A.go * TAU; if (pull === A.go && time) { rest += TAU; audio?.event('spin', .8); } else A.go = 0; }
      if (A.go) to = A.go * (pull === A.go && left - rest / FLIP > one * .97 ? FLIP : Math.min(clamp(rest / Math.max(left - .10, .06), FLIP, FLIP * 1.45), Math.max(rest * 8, .6))); }
    if (!A.go) to = (TAU * Math.round(A.flip / TAU) - A.flip) * 9;
    A.fr = damp(A.fr, to, 10, dt); A.flip += A.fr * dt;
  }
  function land(n) {
    const A = g.air; let row = n.row, late = false; if (row > TIP - 3) { row = lerp(TIP - 6, ROW[7], sstep(.46, .64, W.stage(g.x))); late = true; }
    const turns = Math.round(A.flip / TAU), off = Math.abs(A.flip - turns * TAU), { p, Tx, Ts, N } = tangents(g.x, row), f = g.flat || g.B[2], th = Math.atan2(V.dot(f, Ts), V.dot(f, Tx)), vx = V.dot(A.v, Tx), vs = V.dot(A.v, Ts), hit = -V.dot(A.v, N), w = W.flowAt(p.y), go = Math.atan2(vs - w, vx), d = wrapA(th - go), cs = Math.cos(d);
    g.row = row; g.S = p.S; g.vx = vx * .96; g.vs = (late ? -2 : vs) * .9; const deg = Math.round(Math.abs(A.spin) * 57.3 / 180) * 180; g.air = null; g.mode = 'ride'; on.air?.(false);
    if (off > 1.1) { splash([g.x, p.y, p.z], 40, 1.3, 9); return fall('salto'); } if ((cs < .30 && cs > -.62) || hit > 15) { splash([g.x, p.y, p.z], 40, 1.3, 9); return fall('réception'); }
    g.th = cs < 0 ? th + PI : th; g.th += wrapA(go - g.th) * .5; g.om = 0; const time = A.t, high = A.top - A.y0; g.best.air = Math.max(g.best.air, time);
    splash([g.x, p.y, p.z], 26 + hit * 2 | 0, 1, 6 + hit * .3); wetLens(5); g.shake = .5; audio?.event('land', clamp(hit / 9, .35, 1)); g.landT = .5;
    const k = Math.abs(turns), flip = k ? (k > 1 ? ['Double ', 'Triple ', 'Quadruple '][Math.min(k, 4) - 2] : '') + (k > 1 ? (turns > 0 ? 'backflip' : 'frontflip') : (turns > 0 ? 'Backflip' : 'Frontflip')) : ''; g.best.flips = Math.max(g.best.flips || 0, k); if (k) on.flip?.(turns);
    const name = flip ? flip + (deg >= 180 ? ' ' + deg : '') : (deg >= 180 ? deg + (A.grab > .35 ? ' grab' : '') : A.grab > .35 ? 'Air grab' : 'Aérien'); trick(name, 160 + time * 190 + high * 60 + deg * 1.6 + Math.min(1.6, A.grab) * 160 + k * 650 + Math.max(0, k - 1) * 450, k > 0 || deg >= 360 || time > 2.2);
  }
  function fall(why) {
    if (g.mode === 'fall') return; const { p, Tx, Ts, N } = tangents(g.x, g.row), v = V.add(V.mul(Tx, g.vx * .6), V.mul(Ts, g.vs * .35)); g.mode = 'fall'; g.fallT = 0; g.why = why; g.tube = 0; g.air = null; on.air?.(false);
    g.body = { p: V.add([g.x, p.y, p.z], V.mul(N, .5)), v: V.add(V.add(v, V.mul(N, 3.2)), [0, 2.6, 0]), R: ortho(g.B), w: [rnd(3, 6) * (Math.random() < .5 ? -1 : 1), rnd(-3, 3), rnd(-3, 3)], in: false }; g.bv = V.add(V.mul(v, .8), [rnd(-1, 1), 3.4, 1]); g.bw = [rnd(-5, 5), rnd(-3, 3), rnd(-6, 6)];
    splash([g.x, p.y + .2, p.z], 34, 1.2, 8); wetLens(14, 1.5); g.shake = 1; audio?.event('fall', 1); on.fall?.(why);
  }
  const spinR = (R, w, dt) => ortho(mm(mm(rx(w[0] * dt), mm(ry(w[1] * dt), rz(w[2] * dt))), R));
  function tumble(dt) {
    g.fallT += dt; const b = g.body, drag = b.in ? 2.6 : .15; b.v[1] -= (b.in ? 1 : G) * dt; const n = W.nearest(b.p[0], b.p[1], b.p[2], 0, W.NT - 1), wl = W.flowAt(b.p[1]);
    if (n.d < .15) { if (!b.in) { b.in = true; splash(b.p, 36, 1.4, 8); } const t = W.at(b.p[0], n.row); b.v = V.mix(b.v, [0, t.ty * wl * .6 + 1.2 * (-.35 - n.d), t.tz * wl * .6], 1 - Math.exp(-drag * dt)); if (n.d < -.4) b.v[1] += 5 * dt; if (Math.random() < dt * 20) splash(b.p, 2, .8, 4); }
    b.p = V.add(b.p, V.mul(b.v, dt)); b.w = V.mul(b.w, Math.exp(-(b.in ? 1.8 : .1) * dt)); b.R = spinR(b.R, b.w, dt);
    g.bv[1] -= G * dt; const m = W.nearest(g.pos[0], g.pos[1], g.pos[2], 0, W.NT - 1); if (m.d < .12) { const t = W.at(g.pos[0], m.row), wv = W.flowAt(g.pos[1]) * .8; g.bv = V.mix(g.bv, [g.bv[0] * .4, t.ty * wv + (.12 - m.d) * 6, t.tz * wv], 1 - Math.exp(-3 * dt)); g.bw = V.mul(g.bw, Math.exp(-2.5 * dt)); }
    g.pos = V.add(g.pos, V.mul(g.bv, dt)); g.B = spinR(g.B, g.bw, dt); g.speed = damp(g.speed, 10, 2, dt); g.lean = 0;
    if (g.fallT > 1.75 && !g.over) { g.over = true; on.over?.(); }
  }

  // ---------------------------------------------------------------- board and body
  function stand(dt) {
    if (g.mode === 'fall') { easePose(g.pose, POSES.fall, 6, dt); return surfer.place(g.pose, g.B, g.pos, { R: g.body.R, p: V.sub(g.body.p, mv(g.body.R, [0, .55, 0])) }); }
    let fwd, up, at = null;
    if (g.mode === 'air') {
      const A = g.air, v = V.norm(V.add(A.v, [0, 0, 0])), k = sstep(0, .3, A.t); let f = V.norm(V.mix(A.f, v, k)); const u0 = V.norm(V.mix(A.n, [0, .42, .9], .5)); let u = V.sub(u0, V.mul(f, V.dot(f, u0))); u = V.norm(u); const c = Math.cos(A.spin), s = Math.sin(A.spin), l = V.cross(u, f);
      fwd = V.add(V.mul(f, c), V.mul(l, s)); up = V.norm(V.add(u, V.mul(V.cross(u, fwd), -g.lean * .5))); g.flat = fwd; g.com = V.add(g.pos, V.mul(u, COM));
      if (A.flip) { const cf = Math.cos(A.flip), sf = Math.sin(A.flip), turn = x => { const a = V.dot(x, f), b = V.dot(x, u), e = V.dot(x, l); return V.add(V.add(V.mul(f, a * cf - b * sf), V.mul(u, a * sf + b * cf)), V.mul(l, e)); }; fwd = turn(fwd); up = turn(up); }      // he turns about his own middle, not about the board
      at = V.sub(g.com, V.mul(up, COM)); g.n = up;
    } else {
      const { p, Tx, Ts, N } = tangents(g.x, g.row), d = chop(g.x, p.Q, g.row, p.b), e = .9, cq = FLOW / W.flowAt(p.y); const dx = (chop(g.x + e, p.Q, g.row, p.b) - chop(g.x - e, p.Q, g.row, p.b)) / (2 * e), dq = (chop(g.x, p.Q + e, g.row, p.b) - chop(g.x, p.Q - e, g.row, p.b)) / (2 * e) * cq;
      g.bob = damp(g.bob, d, 18, dt); const n = V.norm(V.sub(V.sub(N, V.mul(Tx, dx * .7)), V.mul(Ts, dq * .7))); g.n = V.norm(V.mix(g.n, n, 1 - Math.exp(-14 * dt))); up = g.n;
      const h = V.add(V.mul(Tx, Math.cos(g.th)), V.mul(Ts, Math.sin(g.th))); fwd = V.norm(V.sub(h, V.mul(up, V.dot(h, up)))); g.pos = V.add([g.x, p.y, p.z], V.mul(N, g.bob + .035 + .10 * Math.abs(g.lean)));
      const bank = g.lean * .82, left = V.cross(up, fwd); up = V.norm(V.add(V.mul(up, Math.cos(bank)), V.mul(left, -Math.sin(bank)))); const nose = .06 + .05 * Math.abs(g.lean); const f2 = V.norm(V.add(V.mul(fwd, 1), V.mul(up, nose))); up = V.norm(V.sub(up, V.mul(f2, V.dot(up, f2)))); fwd = f2;
    }
    // From the water to the air and back, he is placed in two different ways: what jumps between them is given back over a third of a second.
    const B = [V.cross(up, fwd), up, fwd], seat = at || g.pos, kind = g.mode === 'air' ? 1 : 0; if (!at) g.com = V.add(g.pos, V.mul(up, .7));
    if (g.kind !== undefined && g.kind !== kind) { const R = mm(g.B, tr(B)), w = [R[1][2] - R[2][1], R[2][0] - R[0][2], R[0][1] - R[1][0]], l = V.len(w), a = Math.atan2(l, R[0][0] + R[1][1] + R[2][2] - 1); g.skew = { k: l > 1e-5 ? V.mul(w, 1 / l) : [0, 1, 0], a, p: V.sub(V.add(g.seat, V.mul(g.seatV, dt)), seat), t: 0 }; }
    g.kind = kind; const K = g.skew, late = g.seat; let slip = [0, 0, 0]; if (K) { K.t += dt; const e = (1 + 12 * K.t) * Math.exp(-12 * K.t); if (e < .002) g.skew = null; else { for (let i = 0; i < 3; i++) B[i] = about(K.k, K.a * e, B[i]); slip = V.mul(K.p, e); } }
    g.B = B; g.seat = V.add(seat, slip); g.com = V.add(g.com, slip); g.slip = slip; g.seatV = late ? V.mul(V.sub(g.seat, late), 1 / Math.max(dt, 1e-3)) : [0, 0, 0];
    // choose the pose
    const L = [], a = g.lean, ph = g.t * 1.7; g.landT = Math.max(0, (g.landT || 0) - dt);
    if (g.mode === 'air') { const A = g.air, fl = clamp(Math.abs(A.fr) / 4.5, 0, 1), dn = (1 - sstep(.12, .48, A.left)) * (1 - fl * .8), free = (1 - dn) * (1 - fl), gr = g.input.hold && A.t > .18 ? 1 : 0, q = Math.min(1, Math.abs(A.rate) / 6); L.push([POSES.grab, gr * free + .001], [POSES.wings, (1 - gr) * free * (1 - .6 * q) + .001], [POSES.tuck, (1 - gr) * free * .6 * q], [A.fr > 0 ? POSES.back : POSES.front, (1 - dn) * fl], [POSES.land, dn]); }
    else { const t = g.tube, q = 1 - t; L.push([POSES.trim, Math.max(.02, 1 - Math.abs(a) * 1.5) * q], [POSES.toe, Math.max(0, a) * 1.25 * q], [POSES.heel, Math.max(0, -a) * 1.25 * q], [POSES.tube, t * 1.4], [POSES.drop, sstep(2, 9, -g.vs) * .8 * q * (1 - Math.abs(a))], [POSES.stall, Math.max(0, -g.input.lift) * q], [POSES.tuck, Math.max(0, g.input.lift) * .8 * q], [POSES.land, g.landT * 5]); }
    blendPoses(L, want); want.hip[1] += Math.sin(ph) * .015; want.hl[1] += Math.sin(ph * 1.3) * .035; want.hr2[1] += Math.cos(ph * 1.1) * .035; easePose(g.pose, want, g.mode === 'air' ? 9 : 9, dt); surfer.place(g.pose, g.B, g.seat);
  }

  // ---------------------------------------------------------------- camera
  const forget = () => { cam.q = null; cam.way = -1; g.kind = undefined; g.skew = null; g.seat = null; g.slip = [0, 0, 0]; };
  function look(dt) {
    const f = g.B[2], fallen = g.mode === 'fall', fly = g.mode === 'air', at = fallen ? g.body.p : V.add(g.pos, g.slip); let hx = f[0], hz = f[2]; if (fly) { hx = g.air.v[0] * .1; hz = -.6; } if (fallen) { hx = g.dir * .4; hz = -.8; }
    const vz = fly || fallen ? hz : g.vs * P.tz, m = Math.hypot(g.vx, vz) || 1, tx = (g.vx / m) * .75 + hx * .35 + g.dir * .35, tz = (vz / m) * .55 + hz * .22 - .42 * (1 - g.tube); // when he turns round, the camera always swings on the shore side, facing the wave: there is no room for it on the other side
    if (Math.abs(tx) > .12) cam.way = Math.sign(tx); let to = Math.atan2(tz, cam.way * Math.max(.1, tx * cam.way)); if (to > PI / 2) to -= TAU; spring(cam.Y, clamp(to, -1.5 * PI + .6, .5 * PI - .6), fly ? 3.2 : 5.2, dt); cam.Y.v = clamp(cam.Y.v, -2.4, 2.4); const yaw = cam.yaw = cam.Y.x;
    // closer and lower in the air, so that he turns against the sky; higher again in time to see where he lands
    const T = g.tube, por = g.portrait ? 1 : 0, up_ = fly ? sstep(.15, 1, g.air.left) : 0, D = fly ? 7 + por * 1.5 : lerp(8.7 + por * 1.6, 4.6 + por, T) + clamp((g.speed - 15) * .06, 0, 1), H = fly ? lerp(3.3, .75, up_) + por * .4 : lerp(3.15 + por * .5, 1.15, T); spring(cam.D, D, 4.6, dt); spring(cam.H, H, 4.6, dt);
    for (let i = 0; i < 3; i++) cam.f[i] = Math.abs(cam.f[i] - at[i]) > 30 ? at[i] : i === 0 ? at[0] : damp(cam.f[i], at[i], i === 1 ? 7 + 5 * cam.A.x : 9, dt);
    const fx = Math.cos(yaw), fz = Math.sin(yaw); let q = [cam.f[0] - fx * cam.D.x, cam.f[1] + cam.H.x, cam.f[2] - fz * cam.D.x];
    // stay out of the water
    const out = (q, m) => { const n = W.nearest(q[0], q[1], q[2]); if (n.d < m) { q[1] += n.ny * (m - n.d); q[2] += n.nz * (m - n.d); return true; } }, room = lerp(1.75, .95, T); out(q, room) && out(q, room);
    const first = !cam.q; if (first) { cam.PY = { x: q[1], v: 0 }; cam.PZ = { x: q[2], v: 0 }; } cam.q = [q[0], spring(cam.PY, q[1], 17, dt), spring(cam.PZ, q[2], 17, dt)]; if (out(cam.q, room * .45)) { cam.PY.x = cam.q[1]; cam.PZ.x = cam.q[2]; }
    const p0 = cam.pos; g.shake = damp(g.shake, 0, 3.2, dt); const sh = g.shake * .07, ns = (a, b) => (Math.sin(g.t * a) + Math.sin(g.t * b + 1.3)) * .5, pos = sh > 2e-3 ? V.add(cam.q, [ns(31, 47) * sh, ns(37, 53) * sh, ns(29, 43) * sh]) : cam.q.slice();
    const A = spring(cam.A, fly ? 1 : 0, 6.5, dt), far = lerp(lerp(7, 9, T), 2.2, A), aim = V.add(cam.f, [fx * far, lerp(lerp(1.55, 1.2, T), .9, A), fz * far]), dir = V.norm(V.sub(aim, pos)); cam.roll = damp(cam.roll, -g.lean * .045, 3, dt);
    const fo = first ? dir : V.norm(V.mix(cam.fwd, dir, 1 - Math.exp(-14 * dt))), r = V.norm(V.cross(fo, [0, 1, 0])), up = V.cross(r, fo); cam.ray = damp(cam.ray || 0, .10 * up_, 3, dt); cam.fwd = fo; cam.up = V.norm(V.add(V.mul(up, Math.cos(cam.roll)), V.mul(r, Math.sin(cam.roll)))); cam.pos = pos; cam.vel = V.mul(V.sub(pos, p0), 1 / Math.max(dt, 1e-3));
    const mt = g.mode === 'menu' ? 1 : 0; cam.sx = damp(cam.sx || 0, mt * (g.portrait ? 0 : -.42), 2.2, dt); cam.sy = damp(cam.sy || 0, mt * (g.portrait ? -.42 : -.05), 2.2, dt); const base = g.portrait ? 80 : 60; cam.fov = damp(cam.fov, (base + clamp((g.speed - 14) * .55, 0, 8) + T * 8) * PI / 180, 2.5, dt);
  }

  // ---------------------------------------------------------------- the wave moves on, always a little faster
  function peel(dt) { const gap = W.wave.xb - g.x, hard = clamp(g.rideT / 100, 0, 1), v = Math.max(5.2, lerp(8.2, 11.6, hard) + 1.4 * Math.sin(g.rideT * .33 + 1) + clamp((gap - lerp(24, 4, g.stall || 0)) * .34, -6, 12)); W.wave.xb -= v * dt; W.wave.power = damp(W.wave.power, g.power, .5, dt); }
  const pilot = dt => {                                         // rides alone behind the title screen
    const k = g.t * .55, y = 2.9 + 2.3 * Math.sin(k), row = W.rowAt(g.x, g.S), w = W.flowAt(P.y || 2), S = W.nearest(g.x, y, W.at(g.x, 70).z, ROW[3], ROW[7]).row, vsW = clamp((W.at(g.x, S).S - g.S) * .9, -6, 6), a = Math.atan2(vsW - w, -11.5); g.input.steer = clamp(-wrapA(a - g.th) * 1.5, -.75, .75);
  };
  Object.assign(g, {
    start() { Object.assign(g, { mode: 'ride', score: 0, shown: 0, mult: 1, chain: 0, chainT: 0, rideT: 0, tube: 0, tubeT: 0, stall: 0, over: false, air: null, body: null, turn: null, lean: 0, om: 0, slow: 1, power: 1, dir: -1 }); g.best = { air: 0, tube: 0, speed: 0, tricks: 0 }; W.wave.seed = rnd(0, 6); W.wave.power = 1; g.x = 0; W.wave.xb = 34; g.row = lerp(ROW[6], ROW[7], .3); g.S = W.at(0, g.row).S; g.vx = -8; g.vs = 0; g.th = Math.atan2(-9, -8); forget(); cam.Y = { x: -PI * .96, v: 0 }; cam.f = [0, 5, 3]; trail.clear(); renderer.drops.length = 0; },
    menu() { Object.assign(g, { mode: 'menu', x: 0, lean: 0, om: 0, tube: 0, air: null, body: null, turn: null, over: false, dir: -1, rideT: 0 }); W.wave.xb = 30; W.wave.power = 1; g.row = ROW[5]; g.S = W.at(0, g.row).S; g.vx = -10; g.vs = 0; g.th = Math.atan2(-9, -9); forget(); trail.clear(); renderer.drops.length = 0; },
    step(real) {
      let dt = Math.min(real, .05); g.t += dt; g.flow += FLOW * dt; g.off = flowOffsets(g.flow, g.t); if (g.mode === 'menu') pilot(dt); const n = Math.max(1, Math.ceil(dt / (1 / 120))), h = dt / n;
      for (let i = 0; i < n; i++) { if (g.mode === 'ride' || g.mode === 'menu') ride(h); else if (g.mode === 'air') fly(h); else if (g.mode === 'fall') tumble(h); }
      if (g.mode === 'menu') { g.score = 0; if (g.air || W.stage(g.x) > .8) g.menu(); }
      if (g.mode !== 'fall') { g.rideT += dt; peel(dt); if (g.mode !== 'menu') { g.score += Math.round(dt * g.speed * 1.2); g.best.speed = Math.max(g.best.speed, g.speed); } } else W.wave.xb -= 7 * dt;
      if (g.chainT > 0 && (g.chainT -= dt) <= 0) { g.chain = 0; g.mult = 1; on.chain?.(); }
      stand(dt); spray.step(dt); spray.wave(dt, g.x, g.load ?? 1); const wp = W.at(g.x, clamp(g.row, 0, W.NT - 1)); trail.update(dt, g.x, wp.Q - g.flow); look(dt);
      for (const d of renderer.drops) { d.l -= dt; d.y -= d.v * dt * (g.speed * .06); d.a = Math.min(d.a, Math.max(0, d.l) * 1.2); } for (let i = renderer.drops.length - 1; i >= 0; i--) if (renderer.drops[i].l <= 0) renderer.drops.splice(i, 1);
      if (g.tube > .5 && Math.random() < dt * 5) wetLens(1);
      audio?.set({ speed: g.speed, lean: Math.abs(g.lean), tube: g.tube, air: g.mode === 'air' ? 1 : 0, near: clamp(1 - Math.abs(W.wave.xb - g.x) / 70, 0, 1), y: g.pos[1] });
    },
    frame() {                                                    // what the renderer needs
      const p = W.at(g.x, clamp(g.row, 0, W.NT - 1)), w = W.flowAt(p.y), wat = g.mode === 'air' ? [0, 0, -FLOW * .7] : [0, p.ty * w * .75, p.tz * w * .75 - 2];
      return { cam: { pos: cam.pos, fwd: cam.fwd, up: cam.up, fov: cam.fov, sx: cam.sx, sy: cam.sy, ray: cam.ray, shut: lerp(lerp(1 / 105, 1 / 74, sstep(15, 27, g.speed)), 1 / 125, clamp(cam.A.x, 0, 1)), keep: g.mode === 'fall' ? g.body.p : g.com }, t: g.t, flow: g.flow, x0: cam.pos[0], vel: V.sub(cam.vel, wat), fade: g.fade };
    },
  });
  g.off = flowOffsets(0, 0); g.menu(); return g;
}
