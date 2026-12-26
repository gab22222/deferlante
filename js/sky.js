// The backdrop: a 360 degree view rebuilt from the original renders, from -3 to +42 degrees of elevation.
import { program, FULL_VS, fullscreen } from './gl.js';
export const SKY_GLSL = `
uniform sampler2D uSky; uniform vec3 uSun; uniform float uSkyLod;
vec3 lin(vec3 c){ return pow(c,vec3(2.2)); }
vec2 skyUv(vec3 d){ float az=degrees(atan(d.z,d.x))+125.; float el=degrees(asin(clamp(d.y,-1.,1.))); return vec2((az+76.)/360.,(42.-el)/45.); }
vec3 skyTop(vec3 d){ float g=max(dot(d,uSun),0.); return mix(vec3(.0125,.058,.200),vec3(.16,.22,.34),pow(g,3.)); }
vec3 skyColor(vec3 d,float lod){ vec2 u=skyUv(d); vec3 c=lin(textureLod(uSky,vec2(u.x,clamp(u.y,.012,.99)),lod).rgb); return mix(c,skyTop(d),(1.-smoothstep(-.45,.10,u.y))); }
// blurred sky for reflections; never dips below the horizon
vec3 skyEnv(vec3 d,float lod){ d.y=max(d.y,.03); d=normalize(d); vec2 u=skyUv(d); float w=exp2(lod)/1024.; vec3 c=lin(textureLod(uSky,vec2(u.x,clamp(u.y,w,.905-w*.8)),lod).rgb); return mix(c,skyTop(d),(1.-smoothstep(-.45,.12,u.y))); }
`;
export function createSky(gl) {
  const P = program(gl, FULL_VS, SKY_GLSL + `in vec2 vUv; out vec4 o; uniform mat4 uInv; uniform vec3 uCam;
  void main(){ vec4 a=uInv*vec4(vUv*2.-1.,1.,1.); vec3 d=normalize(a.xyz/a.w-uCam); vec3 c=skyColor(d,uSkyLod); float g=dot(d,uSun);
    c+=vec3(1.,.93,.80)*(1.3*smoothstep(.99985,.99996,g)+.22*exp((g-1.)*2600.)); o=vec4(c,6000.); }`, 'sky');
  return { draw(u) { gl.depthMask(false); gl.enable(gl.DEPTH_TEST); gl.depthFunc(gl.LEQUAL); P.use(u); fullscreen(gl); gl.depthMask(true); } };
}
