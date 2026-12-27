// The backdrop: a 360 degree view rebuilt from the original renders, from -3 to +42 degrees of elevation.
import { program, texture, FULL_VS, fullscreen } from './gl.js';
export const SKY_GLSL = `
uniform sampler2D uSky; uniform vec3 uSun; uniform float uSkyLod;
vec3 lin(vec3 c){ return pow(c,vec3(2.2)); }
vec2 skyUv(vec3 d){ float az=degrees(atan(d.z,d.x))+125.; float el=degrees(asin(clamp(d.y,-1.,1.))); return vec2((az+76.)/360.,(42.-el)/45.); }
vec3 skyTop(vec3 d){ float g=max(dot(d,uSun),0.); return mix(vec3(.0125,.058,.200),vec3(.16,.22,.34),pow(g,3.)); }
vec3 skyColor(vec3 d,float lod){ vec2 u=skyUv(d); vec3 c=lin(textureLod(uSky,vec2(u.x,clamp(u.y,.012,.99)),lod).rgb); return mix(c,skyTop(d),(1.-smoothstep(-.45,.10,u.y))); }
// blurred sky for reflections; never dips below the horizon
vec3 skyEnv(vec3 d,float lod){ d.y=max(d.y,.03); d=normalize(d); vec2 u=skyUv(d); float w=exp2(lod)/1024.; vec3 c=lin(textureLod(uSky,vec2(u.x,clamp(u.y,w,.905-w*.8)),lod).rgb); return mix(c,skyTop(d),(1.-smoothstep(-.45,.12,u.y))); }
`;
// the blurred sky seen through a fisheye, already in linear light (stored as square roots)
export const DOME_GLSL = `
uniform sampler2D uDome; uniform vec3 uSun;
vec3 skyBlur(vec3 d,float lod){ d.y=max(d.y,.03); d=normalize(d); vec3 c=textureLod(uDome,d.xz/(1.+d.y)*.485+.5,lod).rgb; return c*c; }
`;
export function createDome(gl, sun, N = 128) {
  const P = program(gl, FULL_VS, SKY_GLSL + `in vec2 vUv; out vec4 o;
  void main(){ vec2 p=(vUv-.5)/.485; float l=length(p); if(l>1.) p/=l; float k=dot(p,p); vec3 d=vec3(p.x*2.,1.-k,p.y*2.)/(1.+k); o=vec4(sqrt(clamp(skyEnv(d,5.),0.,1.)),1.); }`, 'dome');
  return sky => {
    const t = texture(gl, { w: N, h: N, ifmt: gl.RGBA8, fmt: gl.RGBA, type: gl.UNSIGNED_BYTE }), fb = gl.createFramebuffer();
    gl.bindFramebuffer(gl.FRAMEBUFFER, fb); gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, t, 0); gl.viewport(0, 0, N, N); gl.disable(gl.BLEND); gl.disable(gl.DEPTH_TEST); P.use({ uSky: sky, uSun: sun, uSkyLod: 0 }); fullscreen(gl);
    gl.bindFramebuffer(gl.FRAMEBUFFER, null); gl.deleteFramebuffer(fb); P.free(); gl.bindTexture(gl.TEXTURE_2D, t); gl.generateMipmap(gl.TEXTURE_2D); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR); return t;
  };
}
export function createSky(gl) {
  const P = program(gl, FULL_VS, SKY_GLSL + `in vec2 vUv; out vec4 o; uniform mat4 uInv; uniform vec3 uCam;
  void main(){ vec4 a=uInv*vec4(vUv*2.-1.,1.,1.); vec3 d=normalize(a.xyz/a.w-uCam); vec3 c=skyColor(d,uSkyLod); float g=dot(d,uSun);
    c+=vec3(1.,.93,.80)*(1.3*smoothstep(.99985,.99996,g)+.22*exp((g-1.)*2600.)); o=vec4(c,6000.); }`, 'sky');
  return { draw(u) { gl.depthMask(false); gl.enable(gl.DEPTH_TEST); gl.depthFunc(gl.LEQUAL); P.use(u); fullscreen(gl); gl.depthMask(true); } };
}
