// Draws one frame: sea, sky, surfer, spray, then the lens effects.
import { createGL, compiled, target, texture, M4, V } from './gl.js';
import { rippleTile, foamTile, sprayAtlas } from './textures.js';
import { createSky, createDome } from './sky.js';
import { createWater, flowOffsets } from './water.js';
import { createPost } from './post.js';
import { SUN, FLOW, wave } from './wave.js';

// without a sky image the renderer only prepares itself; load() is then called once the image is there
export function createRenderer(canvas, skyImage, opt = {}) {
  const gl = createGL(canvas); if (!gl) return null;
  const paint = { foam: foamTile(gl), spray: sprayAtlas(gl), dome: createDome(gl, SUN) }, water = createWater(gl, opt.quality ?? 1), skyPass = createSky(gl), post = createPost(gl), tex = {};
  const blank = texture(gl, { w: 1, h: 1, ifmt: gl.RGBA8, fmt: gl.RGBA, type: gl.UNSIGNED_BYTE, data: new Uint8Array(4) }); let scene = null, W = 0, H = 0, w = 0, h = 0, sky = blank, dome = blank;
  const R = {
    gl, tex, extra: { opaque: [], blend: [], before: [] }, trail: { tex: blank, box: [0, 0, 0, 1] }, shade: { tex: blank, m: new Float32Array(16), on: 0 }, blur: 1, sharp: .5, scale: 1, drops: [],
    ripples() { tex.rip ||= rippleTile(gl); }, ready: () => compiled(gl),
    load(img) {
      const mw = Math.min(gl.maxTex, 8192); if (img.width > mw) { const c = document.createElement('canvas'); c.width = mw; c.height = Math.round(img.height * mw / img.width); c.getContext('2d').drawImage(img, 0, 0, c.width, c.height); img = c; }
      sky = texture(gl, { w: 1, h: 1, ifmt: gl.RGBA8, fmt: gl.RGBA, type: gl.UNSIGNED_BYTE, data: new Uint8Array(4) }); gl.bindTexture(gl.TEXTURE_2D, sky); gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, gl.RGBA, gl.UNSIGNED_BYTE, img); gl.generateMipmap(gl.TEXTURE_2D);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.REPEAT); R.ripples(); tex.foam = paint.foam(); tex.spray = paint.spray(); dome = paint.dome(sky);
    },
    resize(nw, nh, samples = 0) { W = w = nw; H = h = nh; canvas.width = W; canvas.height = H; scene?.free(); scene = target(gl, W, H, { depth: true, samples }); post.resize(W, H); },
    // the scene can be drawn smaller than the screen it ends up on: nothing is allocated, so it can change at any picture without a hitch
    zoom(k) { k = Math.min(1, k); w = Math.max(2, Math.round(W * k / 2) * 2); h = Math.max(2, Math.round(H * k / 2) * 2); },
    // cam: {pos, fwd, up, fov}; t: seconds; flow: metres of water gone through the wave
    frame({ cam, t, flow, x0, dt = 1 / 60, vel = [0, 0, 0], fade = 1, debug = 0 }) {
      const asp = W / H, view = M4.view(cam.pos, cam.fwd, cam.up), proj = M4.persp(cam.fov, asp, .25, 9000); proj[8] = cam.sx || 0; proj[9] = cam.sy || 0; const vp = M4.mul(proj, view), inv = M4.inv(vp);
      const sh = cam.shut ?? 1 / 66;                           // shutter time of the speed blur
      const back = V.sub(cam.pos, V.mul(vel, sh)), v2 = M4.view(back, cam.fwd, cam.up), pvp = M4.mul(proj, v2);
      const u = { uVP: vp, uInv: inv, uCam: cam.pos, uSun: SUN, uSky: sky, uSkyLod: 0, uDome: dome, uRip: tex.rip, uFoam: tex.foam, uSpray: tex.spray, uTime: t, uFlow: flow % 3e4, uX0: x0, uXb: wave.xb, uPower: wave.power, uSeed: wave.seed,
        uTrail: R.trail.tex, uTrailBox: R.trail.box, uShade: R.shade.tex, uShadeM: R.shade.m, uShadeOn: R.shade.on, uDebug: debug, uRight: [view[0], view[4], view[8]], uUp: [view[1], view[5], view[9]], uFwd: cam.fwd, uAspect: asp, uKeep: cam.keep || [0, -99, 0], ...flowOffsets(flow, t) };
      water.columns(x0); R.extra.before.forEach(f => f(u));
      gl.bindFramebuffer(gl.FRAMEBUFFER, scene.fb); gl.viewport(0, 0, w, h); gl.clearColor(0, 0, 0, 0); gl.enable(gl.DEPTH_TEST); gl.depthMask(true); gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
      R.extra.opaque.forEach(f => f(u)); water.draw(u); skyPass.draw(u); R.extra.blend.forEach(f => f(u)); gl.invalidateFramebuffer?.(gl.FRAMEBUFFER, [gl.DEPTH_ATTACHMENT]);
      scene.resolve();
      // where the sun stands in the picture, for the rays of light through the spray
      const sd = V.add(cam.pos, V.mul(SUN, 1000)), sw = vp[3] * sd[0] + vp[7] * sd[1] + vp[11] * sd[2] + vp[15], sx = (vp[0] * sd[0] + vp[4] * sd[1] + vp[8] * sd[2] + vp[12]) / sw * .5 + .5, sy = (vp[1] * sd[0] + vp[5] * sd[1] + vp[9] * sd[2] + vp[13]) / sw * .5 + .5, ray = sw > 0 ? (cam.ray || 0) * Math.max(0, Math.min(1, V.dot(cam.fwd, SUN) * 1.6)) : 0;
      post.draw(scene, { uRay: [sx, sy, ray, 0], uFoam: tex.foam, uSharp: R.sharp + .9 * (1 - w / W), uInv: inv, uPrev: pvp, uCam: cam.pos, uAmt: scene.hdr ? R.blur : 0, uTime: t, uFade: fade, drops: R.drops, view: [w, h] }, { fb: null, w: W, h: H });
    },
    get size() { return [W, H]; }, get view() { return [w, h]; }, water, scene: () => scene,
  };
  if (skyImage) R.load(skyImage); return R;
}
