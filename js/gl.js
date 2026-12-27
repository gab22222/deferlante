// Small WebGL2 helpers and matrix maths (column-major, right-handed).
export function createGL(canvas) {
  const opt = { alpha: false, antialias: false, depth: false, stencil: false, powerPreference: 'high-performance', preserveDrawingBuffer: false };
  const gl = canvas.getContext('webgl2', opt); if (!gl) return null;
  gl.ext = { cbf: gl.getExtension('EXT_color_buffer_float'), cbh: gl.getExtension('EXT_color_buffer_half_float'), aniso: gl.getExtension('EXT_texture_filter_anisotropic'), par: gl.getExtension('KHR_parallel_shader_compile') };
  gl.maxTex = gl.getParameter(gl.MAX_TEXTURE_SIZE); return gl;
}
// The driver prepares all the shaders side by side: nothing waits for one of them before it is first used.
const made = new Set();
export function program(gl, vs, fs, name = '') {
  const mk = (type, src) => { const s = gl.createShader(type); gl.shaderSource(s, '#version 300 es\nprecision highp float;\nprecision highp int;\nprecision highp sampler2D;\n' + src); gl.compileShader(s); return s; };
  const v = mk(gl.VERTEX_SHADER, vs), f = mk(gl.FRAGMENT_SHADER, fs), p = gl.createProgram(); gl.attachShader(p, v); gl.attachShader(p, f); gl.linkProgram(p); made.add(p); let u = null;
  const ready = () => {
    if (u) return u; if (!gl.getProgramParameter(p, gl.LINK_STATUS)) throw new Error('shader ' + name + ': ' + (gl.getShaderInfoLog(v) || '') + (gl.getShaderInfoLog(f) || '') + (gl.getProgramInfoLog(p) || ''));
    u = {}; const n = gl.getProgramParameter(p, gl.ACTIVE_UNIFORMS); let unit = 0;
    for (let i = 0; i < n; i++) { const a = gl.getActiveUniform(p, i), k = a.name.replace(/\[0\]$/, ''), tex = a.type === gl.SAMPLER_2D; u[k] = { loc: gl.getUniformLocation(p, a.name), type: a.type, size: a.size, unit: tex ? unit++ : -1 }; } return u;
  };
  const set = (k, x) => {
    const q = u[k]; if (!q) return; const L = q.loc;
    switch (q.type) {
      case gl.SAMPLER_2D: gl.activeTexture(gl.TEXTURE0 + q.unit); gl.bindTexture(gl.TEXTURE_2D, x); gl.uniform1i(L, q.unit); break;
      case gl.FLOAT: q.size > 1 ? gl.uniform1fv(L, x) : gl.uniform1f(L, x); break;
      case gl.FLOAT_VEC2: gl.uniform2fv(L, x); break; case gl.FLOAT_VEC3: gl.uniform3fv(L, x); break; case gl.FLOAT_VEC4: gl.uniform4fv(L, x); break;
      case gl.FLOAT_MAT4: gl.uniformMatrix4fv(L, false, x); break; case gl.FLOAT_MAT3: gl.uniformMatrix3fv(L, false, x); break; default: gl.uniform1i(L, x);
    }
  };
  return { use(o) { ready(); gl.useProgram(p); for (const k in o) set(k, o[k]); return this; }, free() { made.delete(p); gl.deleteProgram(p); } };
}
// how many of the shaders are ready, from 0 to 1 (1 when the browser cannot tell)
export function compiled(gl) { if (!gl.ext.par || !made.size) return 1; let n = 0; for (const p of made) if (gl.getProgramParameter(p, gl.ext.par.COMPLETION_STATUS_KHR)) n++; return n / made.size; }
export function texture(gl, { w, h, ifmt, fmt, type, data = null, min, mag, wrapS, wrapT, mips = false, aniso = 0 }) {
  const t = gl.createTexture(); gl.bindTexture(gl.TEXTURE_2D, t); gl.pixelStorei(gl.UNPACK_ALIGNMENT, 1);
  gl.texImage2D(gl.TEXTURE_2D, 0, ifmt, w, h, 0, fmt, type, data);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, min ?? (mips ? gl.LINEAR_MIPMAP_LINEAR : gl.LINEAR)); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, mag ?? gl.LINEAR);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, wrapS ?? gl.CLAMP_TO_EDGE); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, wrapT ?? gl.CLAMP_TO_EDGE);
  if (mips) gl.generateMipmap(gl.TEXTURE_2D);
  if (aniso && gl.ext.aniso) gl.texParameterf(gl.TEXTURE_2D, gl.ext.aniso.TEXTURE_MAX_ANISOTROPY_EXT, Math.min(aniso, gl.getParameter(gl.ext.aniso.MAX_TEXTURE_MAX_ANISOTROPY_EXT)));
  return t;
}
export function target(gl, w, h, { hdr = true, depth = false, samples = 0, min } = {}) {
  // returns {fb, tex, w, h, resolve()}: multisampled when asked for and supported
  const f = hdr && (gl.ext.cbf || gl.ext.cbh) ? [gl.RGBA16F, gl.RGBA, gl.HALF_FLOAT] : [gl.RGBA8, gl.RGBA, gl.UNSIGNED_BYTE];
  const tex = texture(gl, { w, h, ifmt: f[0], fmt: f[1], type: f[2], min }), fb = gl.createFramebuffer(), T = { w, h, tex, hdr: f[0] === gl.RGBA16F, fbo: fb, fb, rb: [] };
  gl.bindFramebuffer(gl.FRAMEBUFFER, fb); gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, tex, 0);
  const rbo = (fmt, at, s) => { const r = gl.createRenderbuffer(); gl.bindRenderbuffer(gl.RENDERBUFFER, r); s ? gl.renderbufferStorageMultisample(gl.RENDERBUFFER, s, fmt, w, h) : gl.renderbufferStorage(gl.RENDERBUFFER, fmt, w, h); gl.framebufferRenderbuffer(gl.FRAMEBUFFER, at, gl.RENDERBUFFER, r); T.rb.push(r); };
  if (samples > 1) {
    const m = gl.getInternalformatParameter(gl.RENDERBUFFER, f[0], gl.SAMPLES), s = m && m.length ? Math.min(samples, m[0]) : 0;
    if (s > 1) {
      const ms = gl.createFramebuffer(); gl.bindFramebuffer(gl.FRAMEBUFFER, ms); rbo(f[0], gl.COLOR_ATTACHMENT0, s); if (depth) rbo(gl.DEPTH_COMPONENT24, gl.DEPTH_ATTACHMENT, s);
      if (gl.checkFramebufferStatus(gl.FRAMEBUFFER) === gl.FRAMEBUFFER_COMPLETE) T.fb = ms; else { gl.deleteFramebuffer(ms); gl.bindFramebuffer(gl.FRAMEBUFFER, fb); }
    }
  }
  if (T.fb === fb && depth) { gl.bindFramebuffer(gl.FRAMEBUFFER, fb); rbo(gl.DEPTH_COMPONENT24, gl.DEPTH_ATTACHMENT, 0); }
  T.ok = gl.checkFramebufferStatus(gl.FRAMEBUFFER) === gl.FRAMEBUFFER_COMPLETE;
  T.resolve = () => { if (T.fb !== T.fbo) { gl.bindFramebuffer(gl.READ_FRAMEBUFFER, T.fb); gl.bindFramebuffer(gl.DRAW_FRAMEBUFFER, T.fbo); gl.blitFramebuffer(0, 0, w, h, 0, 0, w, h, gl.COLOR_BUFFER_BIT, gl.NEAREST); if (gl.invalidateFramebuffer) { gl.invalidateFramebuffer(gl.READ_FRAMEBUFFER, depth ? [gl.COLOR_ATTACHMENT0, gl.DEPTH_ATTACHMENT] : [gl.COLOR_ATTACHMENT0]); } } };
  T.free = () => { gl.deleteTexture(tex); gl.deleteFramebuffer(fb); if (T.fb !== fb) gl.deleteFramebuffer(T.fb); T.rb.forEach(r => gl.deleteRenderbuffer(r)); };
  gl.bindFramebuffer(gl.FRAMEBUFFER, null); return T;
}
export const FULL_VS = `out vec2 vUv; void main(){ vec2 p=vec2(float((gl_VertexID<<1)&2),float(gl_VertexID&2)); vUv=p; gl_Position=vec4(p*2.-1.,1.,1.); }`;
let empty; export function fullscreen(gl) { empty ||= gl.createVertexArray(); gl.bindVertexArray(empty); gl.drawArrays(gl.TRIANGLES, 0, 3); }
export function vao(gl, attrs, index) {
  // attrs: {loc:[Float32Array|WebGLBuffer, size, {type,norm,stride,offset,div,int}]}
  const a = gl.createVertexArray(); gl.bindVertexArray(a);
  for (const k in attrs) { const [d, n, o = {}] = attrs[k], l = +k; let b = d; if (ArrayBuffer.isView(d)) { b = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, b); gl.bufferData(gl.ARRAY_BUFFER, d, gl.STATIC_DRAW); } else gl.bindBuffer(gl.ARRAY_BUFFER, b);
    gl.enableVertexAttribArray(l); o.int ? gl.vertexAttribIPointer(l, n, o.type, o.stride || 0, o.offset || 0) : gl.vertexAttribPointer(l, n, o.type ?? gl.FLOAT, !!o.norm, o.stride || 0, o.offset || 0); if (o.div) gl.vertexAttribDivisor(l, o.div); }
  if (index) { const b = gl.createBuffer(); gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, b); gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, index, gl.STATIC_DRAW); }
  gl.bindVertexArray(null); return a;
}

// --- vectors and matrices
export const V = {
  add: (a, b) => [a[0] + b[0], a[1] + b[1], a[2] + b[2]], sub: (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]], mul: (a, s) => [a[0] * s, a[1] * s, a[2] * s],
  dot: (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2], cross: (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]],
  len: a => Math.hypot(a[0], a[1], a[2]), norm: a => { const l = Math.hypot(a[0], a[1], a[2]) || 1; return [a[0] / l, a[1] / l, a[2] / l]; }, mix: (a, b, t) => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t],
};
export const M4 = {
  mul(a, b) { const o = new Float32Array(16); for (let c = 0; c < 4; c++) for (let r = 0; r < 4; r++) o[c * 4 + r] = a[r] * b[c * 4] + a[4 + r] * b[c * 4 + 1] + a[8 + r] * b[c * 4 + 2] + a[12 + r] * b[c * 4 + 3]; return o; },
  persp(fy, asp, n, f) { const t = 1 / Math.tan(fy / 2); return new Float32Array([t / asp, 0, 0, 0, 0, t, 0, 0, 0, 0, (f + n) / (n - f), -1, 0, 0, 2 * f * n / (n - f), 0]); },
  ortho(w, h, n, f) { return new Float32Array([2 / w, 0, 0, 0, 0, 2 / h, 0, 0, 0, 0, 2 / (n - f), 0, 0, 0, (f + n) / (n - f), 1]); },
  view(eye, fwd, up) { const z = V.norm(V.mul(fwd, -1)), x = V.norm(V.cross(up, z)), y = V.cross(z, x); return new Float32Array([x[0], y[0], z[0], 0, x[1], y[1], z[1], 0, x[2], y[2], z[2], 0, -V.dot(x, eye), -V.dot(y, eye), -V.dot(z, eye), 1]); },
  basis(x, y, z, p) { return new Float32Array([x[0], x[1], x[2], 0, y[0], y[1], y[2], 0, z[0], z[1], z[2], 0, p[0], p[1], p[2], 1]); },
  inv(m) { const o = new Float32Array(16), a = m, b = []; b[0] = a[0] * a[5] - a[1] * a[4]; b[1] = a[0] * a[6] - a[2] * a[4]; b[2] = a[0] * a[7] - a[3] * a[4]; b[3] = a[1] * a[6] - a[2] * a[5]; b[4] = a[1] * a[7] - a[3] * a[5]; b[5] = a[2] * a[7] - a[3] * a[6]; b[6] = a[8] * a[13] - a[9] * a[12]; b[7] = a[8] * a[14] - a[10] * a[12]; b[8] = a[8] * a[15] - a[11] * a[12]; b[9] = a[9] * a[14] - a[10] * a[13]; b[10] = a[9] * a[15] - a[11] * a[13]; b[11] = a[10] * a[15] - a[11] * a[14];
    const d = 1 / (b[0] * b[11] - b[1] * b[10] + b[2] * b[9] + b[3] * b[8] - b[4] * b[7] + b[5] * b[6]);
    o[0] = (a[5] * b[11] - a[6] * b[10] + a[7] * b[9]) * d; o[1] = (a[2] * b[10] - a[1] * b[11] - a[3] * b[9]) * d; o[2] = (a[13] * b[5] - a[14] * b[4] + a[15] * b[3]) * d; o[3] = (a[10] * b[4] - a[9] * b[5] - a[11] * b[3]) * d;
    o[4] = (a[6] * b[8] - a[4] * b[11] - a[7] * b[7]) * d; o[5] = (a[0] * b[11] - a[2] * b[8] + a[3] * b[7]) * d; o[6] = (a[14] * b[2] - a[12] * b[5] - a[15] * b[1]) * d; o[7] = (a[8] * b[5] - a[10] * b[2] + a[11] * b[1]) * d;
    o[8] = (a[4] * b[10] - a[5] * b[8] + a[7] * b[6]) * d; o[9] = (a[1] * b[8] - a[0] * b[10] - a[3] * b[6]) * d; o[10] = (a[12] * b[4] - a[13] * b[2] + a[15] * b[0]) * d; o[11] = (a[9] * b[2] - a[8] * b[4] - a[11] * b[0]) * d;
    o[12] = (a[5] * b[7] - a[4] * b[9] - a[6] * b[6]) * d; o[13] = (a[0] * b[9] - a[1] * b[7] + a[2] * b[6]) * d; o[14] = (a[13] * b[1] - a[12] * b[3] - a[14] * b[0]) * d; o[15] = (a[8] * b[3] - a[9] * b[1] + a[10] * b[0]) * d; return o; },
};
export const clamp = (x, a, b) => x < a ? a : x > b ? b : x, lerp = (a, b, t) => a + (b - a) * t, sstep = (a, b, x) => { const t = clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };
export const damp = (a, b, k, dt) => b + (a - b) * Math.exp(-k * dt);
