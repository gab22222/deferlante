// Shape of the wave. One source of truth, used by the physics (CPU) and by the water shader (through a lookup table).
// Axes: x runs along the crest, y is up, z points to the shore. The wave travels towards +z and stays still in this frame;
// the water itself runs through it, from the flat in front (+z) up the face and over the back (-z).

export const FLOW = 10.0;           // speed of the water through the wave, m/s
export const flowAt = y => Math.sqrt(Math.max(FLOW * FLOW - 2 * 9.81 * .8 * y, 11.5));   // it slows down as it climbs
export const SUN_ELEV = 20.9 * Math.PI / 180;
const A = -125 * Math.PI / 180;      // the crest points to azimuth 125 deg of the backdrop, whose sun is at azimuth 0
export const SUN = [Math.cos(A) * Math.cos(SUN_ELEV), Math.sin(SUN_ELEV), Math.sin(A) * Math.cos(SUN_ELEV)];
export const CREST_AZ = 125;

// Cross sections (z, y) at five stages of breaking. All have the same points, in the same order:
// flat, trough, face, underside of the lip, tip (11), top of the lip, back. Once the lip has landed its top becomes
// the front of the white water, and the hollow behind it closes.
const KEYS = [
  { b: 0.0, p: [[60, 0], [38, -.1], [24, -.4], [15.5, -.75], [9.2, .55], [5.9, 2.5], [3.5, 4.6], [1.9, 6.1], [1.1, 6.75], [.6, 7.05], [.2, 7.22], [-.3, 7.32], [-.9, 7.34], [-1.6, 7.25], [-2.5, 7.0], [-4, 6.4], [-8, 4.7], [-17, 2.1], [-34, .4], [-60, 0]] },
  { b: 0.35, p: [[60, 0], [36, -.15], [22, -.6], [13.2, -1.1], [7.2, .1], [4.1, 2.3], [2.4, 5.0], [1.5, 7.2], [1.12, 8.15], [.86, 8.65], [.6, 8.98], [.2, 9.2], [-.3, 9.3], [-1.0, 9.28], [-2.0, 9.02], [-3.8, 8.2], [-8, 5.9], [-17, 2.7], [-33, .6], [-60, 0]] },
  { b: 0.62, p: [[60, 0], [36, -.2], [21, -.75], [12.0, -1.35], [5.9, -.3], [2.5, 1.9], [1.05, 4.8], [.95, 7.3], [1.45, 8.6], [2.2, 9.2], [2.95, 9.3], [3.5, 9.12], [3.2, 9.5], [2.2, 9.75], [.7, 9.7], [-1.9, 8.95], [-7, 6.4], [-16, 3.0], [-32, .7], [-60, 0]] },
  { b: 0.82, p: [[60, 0], [36, -.2], [20.5, -.8], [11.5, -1.45], [5.2, -.55], [1.5, 1.6], [-.1, 4.5], [.2, 7.0], [1.6, 8.6], [3.7, 9.0], [5.5, 8.1], [6.6, 6.5], [6.0, 8.25], [4.4, 9.35], [2.0, 9.75], [-1.2, 9.1], [-6.6, 6.6], [-16, 3.1], [-32, .7], [-60, 0]] },
  { b: 1.0, p: [[60, 0], [36, -.2], [20.5, -.8], [12.2, -1.4], [5.4, -.85], [1.0, 1.0], [-.95, 3.9], [-.7, 6.6], [1.2, 8.3], [4.2, 8.35], [7.2, 5.9], [9.3, -.6], [8.2, 5.8], [5.6, 8.75], [2.4, 9.55], [-1.0, 9.0], [-6.4, 6.6], [-16, 3.1], [-32, .7], [-60, 0]] },
  { b: 1.3, p: [[60, 0], [36, -.1], [23, -.35], [16.6, -.6], [10.6, -1.1], [6.6, -.6], [4.2, .5], [3.6, 1.9], [4.6, 3.1], [7.0, 3.3], [10.4, 2.0], [13.9, -.7], [13.0, 1.5], [10.3, 4.2], [6.3, 5.8], [1.0, 6.1], [-5.4, 4.7], [-15.5, 2.4], [-32, .6], [-60, 0]] },
  { b: 1.7, p: [[60, 0], [38, 0], [26, -.2], [20.2, -.4], [14.4, -1.0], [10.4, -.8], [8.0, -.3], [7.4, .5], [8.6, 1.2], [10.8, 1.3], [14.0, .8], [18.2, -.5], [17.2, 1.0], [14.4, 2.5], [10.2, 3.4], [4.0, 3.6], [-4.5, 2.9], [-15, 1.5], [-32, .4], [-60, 0]] },
];
export const B_MAX = 1.7;
const SEG = [8, 9, 14, 16, 16, 16, 16, 13, 11, 11, 12, 12, 11, 11, 11, 12, 12, 10, 8];     // rows between two points
export const NT = SEG.reduce((a, b) => a + b, 0) + 1;                                       // rows of the table
export const NB = 69;                                                                       // stages of the table
export const ROW = (() => { const r = [0]; for (const s of SEG) r.push(r[r.length - 1] + s); return r; })();
export const TIP = ROW[11], CREST = ROW[13], TROUGH = ROW[3];

function spline(xs, ys) {                                     // natural cubic spline, returns a sampler
  const n = xs.length, m = new Float64Array(n), u = new Float64Array(n), z = new Float64Array(n);
  for (let i = 1; i < n - 1; i++) {
    const h0 = xs[i] - xs[i - 1], h1 = xs[i + 1] - xs[i], a = 6 * ((ys[i + 1] - ys[i]) / h1 - (ys[i] - ys[i - 1]) / h0), l = 2 * (h0 + h1) - h0 * u[i - 1];
    u[i] = h1 / l; z[i] = (a - h0 * z[i - 1]) / l;
  }
  for (let i = n - 2; i > 0; i--) m[i] = z[i] - u[i] * m[i + 1];
  return x => {
    let i = 0; while (i < n - 2 && x > xs[i + 1]) i++;
    const h = xs[i + 1] - xs[i], a = (xs[i + 1] - x) / h, b = (x - xs[i]) / h;
    return a * ys[i] + b * ys[i + 1] + ((a * a * a - a) * m[i] + (b * b * b - b) * m[i + 1]) * h * h / 6;
  };
}

// table: for each stage and row -> z, y, S (length along the curve), Q (the same length measured by the flow, for the textures) and the unit tangent
export const LUT = (() => {
  const P = new Float32Array(NT * NB * 4), D = new Float32Array(NT * NB * 4), np = KEYS[0].p.length, bs = KEYS.map(k => k.b);
  const cz = [], cy = [];                                     // control points as smooth functions of the stage
  const mono = (xs, ys) => {                                  // monotone cubic, so the shape never overshoots between stages
    const n = xs.length, d = [], m = [];
    for (let i = 0; i < n - 1; i++) d.push((ys[i + 1] - ys[i]) / (xs[i + 1] - xs[i]));
    m.push(d[0]); for (let i = 1; i < n - 1; i++) m.push(d[i - 1] * d[i] <= 0 ? 0 : 2 * d[i - 1] * d[i] / (d[i - 1] + d[i])); m.push(d[n - 2]);
    return x => { let i = 0; while (i < n - 2 && x > xs[i + 1]) i++; const h = xs[i + 1] - xs[i], t = (x - xs[i]) / h, t2 = t * t, t3 = t2 * t;
      return (2 * t3 - 3 * t2 + 1) * ys[i] + (t3 - 2 * t2 + t) * h * m[i] + (3 * t2 - 2 * t3) * ys[i + 1] + (t3 - t2) * h * m[i + 1]; };
  };
  for (let k = 0; k < np; k++) { cz.push(mono(bs, KEYS.map(q => q.p[k][0]))); cy.push(mono(bs, KEYS.map(q => q.p[k][1]))); }
  for (let ib = 0; ib < NB; ib++) {
    const b = ib / (NB - 1) * B_MAX, pz = cz.map(f => f(b)), py = cy.map(f => f(b)), s = [0];
    for (let k = 1; k < np; k++) s.push(s[k - 1] + Math.pow(Math.hypot(pz[k] - pz[k - 1], py[k] - py[k - 1]), .62));
    const fz = spline(s, pz), fy = spline(s, py); let S = 0, Q = 0, lz = 60, ly = 0, r = 0;
    const at = q => [fz(q), fy(q)], sub = 6, end = s[np - 1];
    for (let k = 0; k < np - 1; k++) for (let i = 0; i < SEG[k] + (k === np - 2 ? 1 : 0); i++, r++) {
      const q = s[k] + (s[k + 1] - s[k]) * i / SEG[k], [z, y] = at(q);
      if (r > 0) { const q0 = q - (s[i === 0 ? k : k + 1] - s[i === 0 ? k - 1 : k]) / SEG[i === 0 ? k - 1 : k];
        for (let j = 1; j <= sub; j++) { const [a, c] = at(q0 + (q - q0) * j / sub); const l = Math.hypot(a - lz, c - ly); S += l; Q += l * FLOW / flowAt((c + ly) / 2); lz = a; ly = c; } }
      const e = 1e-3, [z0, y0] = at(Math.max(0, q - e)), [z1, y1] = at(Math.min(end, q + e)), l = Math.hypot(z1 - z0, y1 - y0) || 1, o = (ib * NT + r) * 4;
      P[o] = z; P[o + 1] = y; P[o + 2] = S; P[o + 3] = Q; D[o] = (z1 - z0) / l; D[o + 1] = (y1 - y0) / l; D[o + 2] = 0; D[o + 3] = 0;
    }
  }
  // how much water the sun crosses before it reaches each point of the face (it stands behind the wave)
  const lz = SUN[2], ly = SUN[1], ln = Math.hypot(lz, ly), uz = lz / ln, uy = ly / ln, tmp = new Float32Array(NT);
  for (let ib = 0; ib < NB; ib++) {
    const o0 = ib * NT * 4;
    for (let r = 0; r < NT; r++) {
      const o = o0 + r * 4, nz = D[o + 1], ny = -D[o]; let t = r < ROW[6] ? 40 : .5;
      if (nz * uz + ny * uy < 0) {
        t = 40; const pz = P[o] - nz * .03, py = P[o + 1] - ny * .03;
        for (let k = 0; k < NT - 1; k++) { const a = o0 + k * 4, az = P[a] - pz, ay = P[a + 1] - py, ez = P[a + 4] - P[a], ey = P[a + 5] - P[a + 1], den = uz * ey - uy * ez; if (Math.abs(den) < 1e-9) continue; const q = (az * ey - ay * ez) / den, w = (az * uy - ay * uz) / den; if (q > .06 && w >= 0 && w <= 1 && q < t) t = q; }
        t = Math.min(40, t / ln);
      }
      tmp[r] = t;
      if (r > TIP) {                                            // straight through the sheet, for the glassy top of the lip
        let w = 40; const pz = P[o] - nz * .03, py = P[o + 1] - ny * .03;
        for (let k = 0; k < NT - 1; k++) { const a = o0 + k * 4, az = P[a] - pz, ay = P[a + 1] - py, ez = P[a + 4] - P[a], ey = P[a + 5] - P[a + 1], den = -nz * ey + ny * ez; if (Math.abs(den) < 1e-9) continue; const q = (az * ey - ay * ez) / den, v = (-az * ny + ay * nz) / den; if (q > .02 && v >= 0 && v <= 1 && q < w) w = q; }
        D[o + 3] = Math.min(40, w);
      } else D[o + 3] = 40;
    }
    for (let p = 0; p < 3; p++) { let a = tmp[0]; for (let r = 1; r < NT - 1; r++) { const c = tmp[r]; tmp[r] = (a + 2 * c + tmp[r + 1]) / 4; a = c; } }
    for (let r = 0; r < NT; r++) D[o0 + r * 4 + 2] = tmp[r];
  }
  return { P, D };
})();

// ---- how the wave varies along the crest. The same formulas are in the shader (WAVE_GLSL).
const ss = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
export const wave = { xb: 40, power: 1, seed: 0 };            // xb: where the lip lands; the broken side is x > xb
export function stage(x) {
  const u = x - wave.xb;
  return .16 + .17 * ss(-190, -60, u) + .10 * ss(-60, -20, u) + .24 * ss(-26, -7, u) + .33 * ss(-10, 1, u) + .16 * ss(2, 13, u) + .30 * ss(9, 34, u) + .24 * ss(30, 90, u);
}
export function size(x) {
  const u = x - wave.xb, s = wave.seed;
  const w = .030 * Math.sin(x * .115 + s) + .022 * Math.sin(x * .243 + 1.7 + s) + .012 * Math.sin(x * .61 + .6);
  return wave.power * (.62 + .38 * ss(-230, -45, u) - .10 * ss(20, 120, u)) * (1 + w);
}
export function bend(x) { const u = x - wave.xb; return -1.8 * ss(-30, 6, u) * (1 - ss(6, 60, u)) - .00016 * u * u * (1 - ss(-60, 40, u)) + .5 * Math.sin(x * .07 + .4); }

export const WAVE_GLSL = `
uniform float uXb, uPower, uSeed;
float stageAt(float x){ float u=x-uXb;
  return .16+.17*smoothstep(-190.,-60.,u)+.10*smoothstep(-60.,-20.,u)+.24*smoothstep(-26.,-7.,u)+.33*smoothstep(-10.,1.,u)+.16*smoothstep(2.,13.,u)+.30*smoothstep(9.,34.,u)+.24*smoothstep(30.,90.,u); }
float sizeAt(float x){ float u=x-uXb; float w=.030*sin(x*.115+uSeed)+.022*sin(x*.243+1.7+uSeed)+.012*sin(x*.61+.6);
  return uPower*(.62+.38*smoothstep(-230.,-45.,u)-.10*smoothstep(20.,120.,u))*(1.+w); }
float bendAt(float x){ float u=x-uXb; return -1.8*smoothstep(-30.,6.,u)*(1.-smoothstep(6.,60.,u))-.00016*u*u*(1.-smoothstep(-60.,40.,u))+.5*sin(x*.07+.4); }
`;

// position on the wave for a column x and a (fractional) row
export function at(x, r, out = {}) {
  const b = Math.min(B_MAX, Math.max(0, stage(x))) / B_MAX * (NB - 1), i = Math.min(NB - 2, b | 0), f = b - i, j = Math.max(0, Math.min(NT - 2, r | 0)), g = Math.max(0, Math.min(1, r - j));
  const o = (i * NT + j) * 4, q = o + NT * 4, P = LUT.P, h = size(x);
  const m = k => ((P[o + k] * (1 - g) + P[o + 4 + k] * g) * (1 - f) + (P[q + k] * (1 - g) + P[q + 4 + k] * g) * f);
  const D = LUT.D, d = k => ((D[o + k] * (1 - g) + D[o + 4 + k] * g) * (1 - f) + (D[q + k] * (1 - g) + D[q + 4 + k] * g) * f);
  out.x = x; out.z = m(0) + bend(x); out.y = m(1) * h; out.S = m(2); out.Q = m(3); let tz = d(0), ty = d(1) * h; const l = Math.hypot(tz, ty) || 1; out.tz = tz / l; out.ty = ty / l; out.h = h; out.b = b / (NB - 1) * B_MAX; return out;
}

// highest point of the section, used for the shadow the wave throws on the flat; under the lip there is no direct sun
export const CREST_GLSL = `
float crestY(float b){ return mix(7.34,9.3,smoothstep(0.,.35,b))+.45*smoothstep(.35,.62,b)-.2*smoothstep(.82,1.,b)-3.4*smoothstep(1.,1.3,b)-2.5*smoothstep(1.3,1.7,b); }
float crestZ(float b){ return -.9+.6*smoothstep(0.,.35,b)+2.2*smoothstep(.35,.62,b)+.4*smoothstep(.62,1.,b)-.3*smoothstep(1.,1.3,b)+3.*smoothstep(1.3,1.7,b); }
vec2 sunGap(vec3 p){ vec3 L=vec3(uSun.x,uSun.y*1.55,uSun.z); float zc=bendAt(p.x)+crestZ(stageAt(p.x)); float t=max(0.,(p.z-zc)/-L.z); float x=p.x+L.x*t; float b=stageAt(x); zc=bendAt(x)+crestZ(b); if(p.z<zc-.4) return vec2(6.-12.*smoothstep(.5,.7,b)*smoothstep(.9,1.6,crestY(b)*sizeAt(x)-p.y)*smoothstep(-2.4,-1.3,p.z-bendAt(x)),0.); t=max(0.,(p.z-zc)/-L.z); x=p.x+L.x*t; b=stageAt(x);
  return vec2(p.y+L.y*t-crestY(b)*sizeAt(x),t); }      // how far above the crest the sun's ray passes, and from how far
float sunEdge(vec2 g){ return smoothstep(-.35-.03*g.y,.35+.05*g.y,g.x); }
float sunSeen(vec3 p){ return sunEdge(sunGap(p)); }
`;
const cy = b => 7.34 + 1.96 * ss(0, .35, b) + .45 * ss(.35, .62, b) - .2 * ss(.82, 1, b) - 3.4 * ss(1, 1.3, b) - 2.5 * ss(1.3, 1.7, b);
const cz = b => -.9 + .6 * ss(0, .35, b) + 2.2 * ss(.35, .62, b) + .4 * ss(.62, 1, b) - .3 * ss(1, 1.3, b) + 3 * ss(1.3, 1.7, b);
export function sunSeen(p) { const L = [SUN[0], SUN[1] * 1.55, SUN[2]]; let z = bend(p[0]) + cz(stage(p[0])), t = Math.max(0, (p[2] - z) / -L[2]), x = p[0] + L[0] * t, b = stage(x); z = bend(x) + cz(b); if (p[2] < z - .4) return 1 - ss(.5, .7, b) * ss(.9, 1.6, cy(b) * size(x) - p[1]) * ss(-2.4, -1.3, p[2] - bend(x)); t = Math.max(0, (p[2] - z) / -L[2]); x = p[0] + L[0] * t; b = stage(x); return ss(-.35 - .03 * t, .35 + .05 * t, p[1] + L[1] * t - cy(b) * size(x)); }
export const crestHeight = x => cy(stage(x)) * size(x), crestDepth = x => bend(x) + cz(stage(x));

// row of the table for a length S along the surface
export function rowAt(x, S) {
  const b = Math.min(B_MAX, Math.max(0, stage(x))) / B_MAX * (NB - 1), i = Math.min(NB - 2, b | 0), f = b - i, P = LUT.P, o = i * NT * 4 + 2, q = o + NT * 4, v = r => P[o + r * 4] * (1 - f) + P[q + r * 4] * f;
  let lo = 0, hi = NT - 1; while (hi - lo > 1) { const m = (lo + hi) >> 1; if (v(m) <= S) lo = m; else hi = m; } const a = v(lo), c = v(hi); return lo + Math.min(1, Math.max(0, (S - a) / (c - a || 1)));
}
// nearest point of the surface in the plane of one column: signed distance (negative under water), row and outward normal.
// Which side is water is found by counting the sheets of water overhead: near the lip the section folds on itself and its own edges can't tell.
export function nearest(x, y, z, r0 = 0, r1 = NT - 1) {
  const b = Math.min(B_MAX, Math.max(0, stage(x))) / B_MAX * (NB - 1), i = Math.min(NB - 2, b | 0), f = b - i, P = LUT.P, o = i * NT * 4, q = o + NT * 4, h = size(x), be = bend(x);
  let best = 1e9, k = r0, at_ = 0, pz = 0, py = 0, ez_ = 0, ey_ = 1, wet = false, az = P[o] * (1 - f) + P[q] * f + be, ay = (P[o + 1] * (1 - f) + P[q + 1] * f) * h;
  for (let r = 0; r < NT - 1; r++) {
    const a = o + r * 4 + 4, c = a + NT * 4, bz = P[a] * (1 - f) + P[c] * f + be, by = (P[a + 1] * (1 - f) + P[c + 1] * f) * h, ez = bz - az, ey = by - ay;
    if ((az > z) !== (bz > z) && ay + (z - az) / ez * ey > y) wet = !wet;
    if (r >= r0 && r < r1) { const l2 = ez * ez + ey * ey || 1e-9, t = Math.min(1, Math.max(0, ((z - az) * ez + (y - ay) * ey) / l2)), dz = z - az - ez * t, dy = y - ay - ey * t, d = dz * dz + dy * dy; if (d < best) { best = d; k = r; at_ = t; pz = dz; py = dy; ez_ = ez; ey_ = ey; } }
    az = bz; ay = by;
  }
  const d = Math.sqrt(best), sg = wet ? -1 : 1, R = { d: d * sg, row: k + at_, nz: 0, ny: 1 }; if (d > 1e-4) { R.nz = pz / d * sg; R.ny = py / d * sg; } else { const l = Math.hypot(ez_, ey_) || 1; R.nz = ey_ / l; R.ny = -ez_ / l; }
  return R;
}
