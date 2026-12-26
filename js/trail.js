// Foam left on the water. It is painted in a map that is carried by the water, so it rides up the face as real foam does.
import { program, texture } from './gl.js';
export const BOX = 96;                                          // metres covered by the map
export function createTrail(gl, N = 1024) {
  const tex = texture(gl, { w: N, h: N, ifmt: gl.RGBA8, fmt: gl.RGBA, type: gl.UNSIGNED_BYTE, wrapS: gl.REPEAT, wrapT: gl.REPEAT }), fb = gl.createFramebuffer(), MAXQ = 512, buf = gl.createBuffer(), arr = new Float32Array(MAXQ * 8);
  gl.bindFramebuffer(gl.FRAMEBUFFER, fb); gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, tex, 0); gl.clearColor(0, 0, 0, 0); gl.clear(gl.COLOR_BUFFER_BIT); gl.bindFramebuffer(gl.FRAMEBUFFER, null);
  const va = gl.createVertexArray(); gl.bindVertexArray(va); const q = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, q); gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]), gl.STATIC_DRAW); gl.enableVertexAttribArray(0); gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
  gl.bindBuffer(gl.ARRAY_BUFFER, buf); gl.bufferData(gl.ARRAY_BUFFER, arr, gl.DYNAMIC_DRAW); for (let i = 0; i < 2; i++) { gl.enableVertexAttribArray(1 + i); gl.vertexAttribPointer(1 + i, 4, gl.FLOAT, false, 32, i * 16); gl.vertexAttribDivisor(1 + i, 1); } gl.bindVertexArray(null);
  const P = program(gl, `layout(location=0) in vec2 aQ; layout(location=1) in vec4 a; layout(location=2) in vec4 b; out vec2 q; out vec2 c; void main(){ q=aQ; c=b.zw; float cs=cos(b.x),sn=sin(b.x); vec2 p=aQ*a.zw; p=vec2(cs*p.x-sn*p.y,sn*p.x+cs*p.y); gl_Position=vec4((a.xy+p)*2.-1.,0.,1.); }`,
    `in vec2 q,c; out vec4 o; void main(){ float d=length(q); float s=1.-smoothstep(.35,1.,d); if(s<=0.) discard; o=vec4(c.x*s,c.y*s,0.,0.); }`, 'trail');
  const Q = program(gl, `void main(){ vec2 p=vec2(float((gl_VertexID<<1)&2),float(gl_VertexID&2)); gl_Position=vec4(p*2.-1.,0.,1.); }`, `out vec4 o; uniform vec4 uC; void main(){ o=uC; }`, 'fade');
  let n = 0, ax = 0, ay = 0, last = null, empty = gl.createVertexArray();
  const T = {
    tex, box: [0, 0, BOX / 2 - 2, 1 / BOX],
    stamp(x, m, rx, rm, rot, fresh, old) {                       // x, m: metres along the crest and along the water
      const u = x / BOX - Math.floor(x / BOX), v = m / BOX - Math.floor(m / BOX), r = Math.max(rx, rm) / BOX;
      for (let i = -1; i <= 1; i++) for (let j = -1; j <= 1; j++) { const a = u + i, b = v + j; if (a < -r || a > 1 + r || b < -r || b > 1 + r || n >= MAXQ) continue; arr.set([a, b, rx / BOX, rm / BOX, rot, 0, fresh, old], n++ * 8); }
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
      ax += dt * 255 / 3.2; ay += dt * 255 / 7.5; const ix = ax | 0, iy = ay | 0; ax -= ix; ay -= iy; gl.enable(gl.BLEND);
      if (ix || iy) { gl.blendEquation(gl.FUNC_REVERSE_SUBTRACT); gl.blendFunc(gl.ONE, gl.ONE); Q.use({ uC: [ix / 255, iy / 255, 0, 0] }); gl.bindVertexArray(empty); gl.drawArrays(gl.TRIANGLES, 0, 3); }
      if (n) { gl.blendEquation(gl.MAX); gl.blendFunc(gl.ONE, gl.ONE); gl.bindBuffer(gl.ARRAY_BUFFER, buf); gl.bufferSubData(gl.ARRAY_BUFFER, 0, arr, 0, n * 8); P.use({}); gl.bindVertexArray(va); gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, n); n = 0; }
      gl.blendEquation(gl.FUNC_ADD); gl.disable(gl.BLEND); gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    },
  };
  return T;
}
