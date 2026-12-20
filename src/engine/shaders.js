// Shader snippets. All world-space math happens camera-relative on the CPU, so shaders only see
// small numbers. Log depth chunks keep 1 m … 1e26 m in one depth buffer.

export const LOGDEPTH_V_PARS = /* glsl */ `
#include <common>
#include <logdepthbuf_pars_vertex>`
export const LOGDEPTH_V = /* glsl */ `
#include <logdepthbuf_vertex>
`
export const LOGDEPTH_F_PARS = /* glsl */ `
#include <common>
#include <logdepthbuf_pars_fragment>`
export const LOGDEPTH_F = /* glsl */ `
#include <logdepthbuf_fragment>
`
export const OUT_F = /* glsl */ `
#include <colorspace_fragment>
`

// Planet surface: tiles or plain sphere. Attributes: position (rel. tile centre), normal, uv (tile), baseUv (equirect)
export const planetVert = /* glsl */ `
${LOGDEPTH_V_PARS}
attribute vec2 baseUv;
varying vec2 vUv;
varying vec2 vBaseUv;
varying vec3 vNormal;
varying vec3 vViewPos;
void main() {
  vUv = uv;
  vBaseUv = baseUv;
  vNormal = normalize(normalMatrix * normal);
  vec4 mv = modelViewMatrix * vec4(position, 1.0);
  vViewPos = mv.xyz;
  gl_Position = projectionMatrix * mv;
  ${LOGDEPTH_V}
}`

export const planetFrag = /* glsl */ `
${LOGDEPTH_F_PARS}
uniform sampler2D baseTex;
uniform sampler2D tileTex;
uniform sampler2D nightTex;
uniform vec4 tileXform; // offset.xy, scale.zw
uniform float useTile;
uniform float mono;
uniform float hasNight;
uniform float emissive;
uniform vec3 sunDir; // view space
uniform vec3 ringN;  // ring plane normal (view space), zero if none
uniform vec3 ringC;  // planet centre (view space)
uniform vec2 ringR;  // inner/outer radius (m)
uniform sampler2D ringTex;
uniform float hasRing;
varying vec2 vUv;
varying vec2 vBaseUv;
varying vec3 vNormal;
varying vec3 vViewPos;
float lum(vec3 c) { return dot(c, vec3(0.299, 0.587, 0.114)); }
void main() {
  vec3 base = texture2D(baseTex, vBaseUv).rgb;
  vec3 col = base;
  if (useTile > 0.5) {
    vec3 t = texture2D(tileTex, vUv * tileXform.zw + tileXform.xy).rgb;
    col = mono > 0.5 ? lum(t) * base / max(lum(base), 0.02) : t;
  }
  if (emissive > 0.5) { gl_FragColor = vec4(col * 1.6, 1.0); ${LOGDEPTH_F} ${OUT_F} return; }
  vec3 n = normalize(vNormal);
  float ndl = dot(n, sunDir);
  // imagery already contains its own shading: keep the day side fairly flat, soft terminator
  float light = smoothstep(-0.08, 0.3, ndl) * (0.72 + 0.28 * clamp(ndl, 0.0, 1.0));
  // ring shadow on the planet
  if (hasRing > 0.5) {
    float denom = dot(sunDir, ringN);
    if (abs(denom) > 1e-4) {
      float t = dot(ringC - vViewPos, ringN) / denom;
      if (t > 0.0) {
        vec3 p = vViewPos + sunDir * t;
        float r = length(p - ringC);
        if (r > ringR.x && r < ringR.y) light *= 1.0 - 0.85 * texture2D(ringTex, vec2((r - ringR.x) / (ringR.y - ringR.x), 0.5)).a;
      }
    }
  }
  vec3 c = col * (light + 0.012);
  if (hasNight > 0.5) {
    vec3 night = texture2D(nightTex, vBaseUv).rgb;
    c += night * night * 1.4 * (1.0 - smoothstep(-0.12, 0.05, ndl));
  }
  gl_FragColor = vec4(c, 1.0);
  ${LOGDEPTH_F}
  ${OUT_F}
}`

// Thin shell: atmosphere rim glow (additive) or cloud layer (alpha)
export const shellVert = /* glsl */ `
${LOGDEPTH_V_PARS}
attribute vec2 baseUv;
varying vec3 vNormal;
varying vec3 vViewPos;
varying vec2 vBaseUv;
void main() {
  vBaseUv = baseUv;
  vNormal = normalize(normalMatrix * normal);
  vec4 mv = modelViewMatrix * vec4(position, 1.0);
  vViewPos = mv.xyz;
  gl_Position = projectionMatrix * mv;
  ${LOGDEPTH_V}
}`

export const atmoFrag = /* glsl */ `
${LOGDEPTH_F_PARS}
uniform vec3 color;
uniform vec3 sunDir;
uniform float strength;
uniform float limbF;
varying vec3 vNormal;
varying vec3 vViewPos;
void main() {
  vec3 n = normalize(vNormal);
  vec3 v = normalize(-vViewPos);
  float f = abs(dot(n, v));
  float rim = smoothstep(0.0, limbF, f) * pow(1.0 - f, 3.0) * 1.6;
  float day = smoothstep(-0.25, 0.35, dot(n, sunDir));
  gl_FragColor = vec4(color * rim * day * strength, 1.0);
  ${LOGDEPTH_F}
  ${OUT_F}
}`

export const cloudFrag = /* glsl */ `
${LOGDEPTH_F_PARS}
uniform sampler2D tex;
uniform vec3 sunDir;
uniform float opacity;
varying vec3 vNormal;
varying vec2 vBaseUv;
void main() {
  float a = texture2D(tex, vBaseUv).r;
  float ndl = dot(normalize(vNormal), sunDir);
  float light = smoothstep(-0.05, 0.3, ndl) + 0.01;
  gl_FragColor = vec4(vec3(light), a * opacity);
  ${LOGDEPTH_F}
  ${OUT_F}
}`

export const ringVert = /* glsl */ `
${LOGDEPTH_V_PARS}
varying float vR;
varying vec3 vViewPos;
void main() {
  vR = length(position.xy);
  vec4 mv = modelViewMatrix * vec4(position, 1.0);
  vViewPos = mv.xyz;
  gl_Position = projectionMatrix * mv;
  ${LOGDEPTH_V}
}`

export const ringFrag = /* glsl */ `
${LOGDEPTH_F_PARS}
uniform sampler2D tex;
uniform vec2 ringR;
uniform vec3 sunDir;
uniform vec3 ringN;
uniform vec3 planetC;
uniform float planetR;
uniform float faint;
varying float vR;
varying vec3 vViewPos;
void main() {
  float u = (vR - ringR.x) / (ringR.y - ringR.x);
  if (u < 0.0 || u > 1.0) discard;
  vec4 t = faint > 0.5 ? vec4(0.5, 0.55, 0.6, 0.08 * step(0.85, fract(u * 6.0))) : texture2D(tex, vec2(u, 0.5));
  // planet shadow: does the ray towards the sun hit the planet?
  vec3 oc = vViewPos - planetC;
  float b = dot(oc, sunDir);
  float c = dot(oc, oc) - planetR * planetR;
  float shadow = (b < 0.0 && b * b - c > 0.0) ? 0.06 : 1.0;
  vec3 v = normalize(-vViewPos);
  float lit = sign(dot(sunDir, ringN)) == sign(dot(v, ringN)) ? 1.0 : 0.45;
  gl_FragColor = vec4(t.rgb * shadow * lit * 1.1, t.a);
  ${LOGDEPTH_F}
  ${OUT_F}
}`

// Generic round point sprite: color, size (px), alpha per vertex. Positions already camera-relative.
export const dotVert = /* glsl */ `
${LOGDEPTH_V_PARS}
attribute vec3 color;
attribute float size;
attribute float alpha;
varying vec3 vColor;
varying float vAlpha;
void main() {
  vColor = color;
  vAlpha = alpha;
  vec4 mv = modelViewMatrix * vec4(position, 1.0);
  gl_Position = projectionMatrix * mv;
  gl_PointSize = max(size, 1.0);
  if (alpha < 0.003 || size < 0.5) gl_Position = vec4(2.0, 2.0, 2.0, 1.0);
  ${LOGDEPTH_V}
}`

export const dotFrag = /* glsl */ `
${LOGDEPTH_F_PARS}
varying vec3 vColor;
varying float vAlpha;
void main() {
  vec2 p = gl_PointCoord * 2.0 - 1.0;
  float r2 = dot(p, p);
  if (r2 > 1.0) discard;
  float a = smoothstep(1.0, 0.55, r2) * vAlpha;
  gl_FragColor = vec4(vColor * a, a);
  ${LOGDEPTH_F}
  ${OUT_F}
}`
