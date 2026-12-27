// Foam left on the water. It is painted in a map that is carried by the water, so it rides up the face as real foam does.
import { program, texture } from './gl.js';
export const BOX = 64;                                          // metres covered by the map
export function createTrail(gl, N = 1024) {
  const tex = texture(gl, { w: N, h: N, ifmt: gl.RGBA8, fmt: gl.RGBA, type: gl.UNSIGNED_BYTE, wrapS: gl.REPEAT, wrapT: gl.REPEAT }), fb = gl.createFramebuffer(), MAXQ = 512, arr = new Float32Array(MAXQ * 9);
  gl.bindFramebuffer(gl.FRAMEBUFFER, fb); gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, tex, 0); gl.clearColor(0, 0, 0, 0); gl.clear(gl.COLOR_BUFFER_BIT); gl.bindFramebuffer(gl.FRAMEBUFFER, null);
  const q = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, q); gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]), gl.STATIC_DRAW);
  const copies = [0, 1, 2].map(() => {
    const buf = gl.createBuffer(), va = gl.createVertexArray(); gl.bindVertexArray(va); gl.bindBuffer(gl.ARRAY_BUFFER, q); gl.enableVertexAttribArray(0); gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0); gl.bindBuffer(gl.ARRAY_BUFFER, buf); gl.bufferData(gl.ARRAY_BUFFER, arr, gl.DYNAMIC_DRAW);
    for (let i = 0; i < 3; i++) { gl.enableVertexAttribArray(1 + i); gl.vertexAttribPointer(1 + i, i < 2 ? 4 : 1, gl.FLOAT, false, 36, i * 16); gl.vertexAttribDivisor(1 + i, 1); } gl.bindVertexArray(null); return { buf, va };
  });
  const P = program(gl, `layout(location=0) in vec2 aQ; layout(location=1) in vec4 a; layout(location=2) in vec4 b; layout(location=3) in float e; out vec2 q; out vec3 c; void main(){ q=aQ; c=vec3(b.zw,e); float cs=cos(b.x),sn=sin(b.x); vec2 p=aQ*a.zw; p=vec2(cs*p.x-sn*p.y,sn*p.x+cs*p.y); gl_Position=vec4((a.xy+p)*2.-1.,0.,1.); }`,
    `in vec2 q; in vec3 c; out vec4 o; void main(){ float d=length(q); float s=1.-smoothstep(.35,1.,d); if(s<=0.) discard; o=vec4(c*s,0.); }`, 'trail');
  const Q = program(gl, `void main(){ vec2 p=vec2(float((gl_VertexID<<1)&2),float(gl_VertexID&2)); gl_Position=vec4(p*2.-1.,0.,1.); }`, `out vec4 o; uniform vec4 uC; void main(){ o=uC; }`, 'fade');
  let n = 0, turn = 0, part = 0, ax = [0, 0, 0, 0], ay = [0, 0, 0, 0], az = [0, 0, 0, 0], last = null, empty = gl.createVertexArray();
  const T = {
    tex, box: [0, 0, BOX / 2 - 2, 1 / BOX],
    stamp(x, m, rx, rm, rot, fresh, old, green = old) {          // x, m: metres along the crest and along the water
      const u = x / BOX - Math.floor(x / BOX), v = m / BOX - Math.floor(m / BOX), r = Math.max(rx, rm) / BOX;
      for (let i = -1; i <= 1; i++) for (let j = -1; j <= 1; j++) { const a = u + i, b = v + j; if (a < -r || a > 1 + r || b < -r || b > 1 + r || n >= MAXQ) continue; arr.set([a, b, rx / BOX, rm / BOX, rot, 0, fresh, old, green], n++ * 9); }
    },
    clear() { gl.bindFramebuffer(gl.FRAMEBUFFER, fb); gl.clearColor(0, 0, 0, 0); gl.clear(gl.COLOR_BUFFER_BIT); last = null; n = 0; },
    update(dt, x, m) {
      gl.bindFramebuffer(gl.FRAMEBUFFER, fb); gl.viewport(0, 0, N, N); gl.disable(gl.DEPTH_TEST);
      if (last) {                                                // wipe the strip that enters the map on the far side
        gl.enable(gl.SCISSOR_TEST); gl.clearColor(0, 0, 0, 0);
        const wipe = (from, to, axis) => { let a = Math.floor(from / BOX * N), b = Math.floor(to / BOX * N); if (a === b) return; if (a > b) [a, b] = [b, a]; a -= 1; b += 1; if (b - a >= N) { a = 0; b = N; } let s = ((a % N) + N) % N, w = b - a; while (w > 0) { const k = Math.min(w, N - s); axis ? gl.scissor(0, s, N, k) : gl.scissor(s, 0, k, N); gl.clear(gl.COLOR_BUFFER_BIT); w -= k; s = 0; } };
        const h = BOX / 2; if (x > last[0]) wipe(last[0] + h, x + h, 0); else if (x < last[0]) wipe(x - h, last[0] - h, 0); if (m > last[1]) wipe(last[1] + h, m + h, 1); else if (m < last[1]) wipe(m - h, last[1] - h, 1);
        gl.disable(gl.SCISSOR_TEST);
      }
      last = [x, m]; T.box[0] = x; T.box[1] = m;
      // foam fades: a quarter of the map at each picture is enough
      for (let k = 0; k < 4; k++) { ax[k] += dt * 255 / 3.4; ay[k] += dt * 255 / 7.5; az[k] += dt * 255 / 4.2; } part = (part + 1) & 3; const ix = ax[part] | 0, iy = ay[part] | 0, iz = az[part] | 0; ax[part] -= ix; ay[part] -= iy; az[part] -= iz; gl.enable(gl.BLEND);
      if (ix || iy || iz) { gl.enable(gl.SCISSOR_TEST); gl.scissor(0, part * N / 4, N, N / 4); gl.blendEquation(gl.FUNC_REVERSE_SUBTRACT); gl.blendFunc(gl.ONE, gl.ONE); Q.use({ uC: [ix / 255, iy / 255, iz / 255, 0] }); gl.bindVertexArray(empty); gl.drawArrays(gl.TRIANGLES, 0, 3); gl.disable(gl.SCISSOR_TEST); }
      if (n) { gl.blendEquation(gl.MAX); gl.blendFunc(gl.ONE, gl.ONE); turn = (turn + 1) % 3; gl.bindBuffer(gl.ARRAY_BUFFER, copies[turn].buf); gl.bufferSubData(gl.ARRAY_BUFFER, 0, arr, 0, n * 9); P.use({}); gl.bindVertexArray(copies[turn].va); gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, n); n = 0; }
      gl.blendEquation(gl.FUNC_ADD); gl.disable(gl.BLEND); gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    },
  };
  return T;
}
