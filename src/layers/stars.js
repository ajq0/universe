// HYG stars at their 3D positions (parsecs, ecliptic). Brightness from absolute magnitude and the
// actual camera distance, so parallax and approach are physically right.
import * as THREE from 'three'
import { PC, GAL_X, GAL_Y, GAL_Z } from '../consts.js'
import { LOGDEPTH_V_PARS, LOGDEPTH_V, LOGDEPTH_F_PARS, LOGDEPTH_F, OUT_F } from '../engine/shaders.js'
import { STATE } from '../sim/orbits.js'
import { smooth } from './planets.js'

// B-V colour index -> linear RGB (blackbody approximation)
export function bvToRgb(bv) {
  bv = Math.max(-0.4, Math.min(2.0, bv))
  const T = 4600 * (1 / (0.92 * bv + 1.7) + 1 / (0.92 * bv + 0.62))
  const t = T / 100
  let r, g, b
  if (t <= 66) { r = 255; g = 99.4708025861 * Math.log(t) - 161.1195681661 } else { r = 329.698727446 * (t - 60) ** -0.1332047592; g = 288.1221695283 * (t - 60) ** -0.0755148492 }
  if (t >= 66) b = 255; else if (t <= 19) b = 0; else b = 138.5177312231 * Math.log(t - 10) - 305.0447927307
  const c = (v) => Math.max(0, Math.min(255, v)) / 255
  return [c(r) ** 2.2, c(g) ** 2.2, c(b) ** 2.2]
}

const vert = /* glsl */ `
${LOGDEPTH_V_PARS}
attribute float absMag;
attribute vec3 color;
uniform float limitMag;
uniform float pxScale;
uniform float gain;
varying vec3 vColor;
varying float vAlpha;
void main() {
  vec4 mv = modelViewMatrix * vec4(position, 1.0);
  float dpc = length(mv.xyz * (1.0 / ${PC.toExponential()}));
  float m = absMag + 5.0 * log(max(dpc, 1e-9)) / log(10.0) - 5.0;
  float flux = pow(10.0, -0.4 * (m - limitMag));
  float size = 2.2 * pxScale;
  float alpha = flux;
  if (flux > 1.0) { size *= min(pow(flux, 0.22), 14.0); alpha = 1.0; }
  alpha *= smoothstep(0.00005, 0.0005, dpc) * gain;
  vColor = color;
  vAlpha = alpha;
  gl_Position = projectionMatrix * mv;
  gl_PointSize = (size >= 1.0 && size < 128.0) ? size : 1.0;
  if (alpha < 0.004) gl_Position = vec4(2.0, 2.0, 2.0, 1.0);
  ${LOGDEPTH_V}
}`
const frag = /* glsl */ `
${LOGDEPTH_F_PARS}
varying vec3 vColor;
varying float vAlpha;
void main() {
  vec2 p = gl_PointCoord * 2.0 - 1.0;
  float r2 = dot(p, p);
  if (r2 > 1.0) discard;
  float a = (exp(-r2 * 5.0) + 0.15 * exp(-r2 * 1.2)) * vAlpha;
  gl_FragColor = vec4(vColor * a, 1.0);
  ${LOGDEPTH_F}
  ${OUT_F}
}`

export async function createStars(scene) {
  const buf = await (await fetch('assets/data/stars.bin')).arrayBuffer()
  const f = new Float32Array(buf)
  const n = f.length / 5 + 1
  const pos = new Float32Array(n * 3), mag = new Float32Array(n), col = new Float32Array(n * 3)
  for (let i = 0; i < n - 1; i++) {
    pos[i * 3] = f[i * 5]; pos[i * 3 + 1] = f[i * 5 + 1]; pos[i * 3 + 2] = f[i * 5 + 2]
    mag[i] = f[i * 5 + 3]
    const c = bvToRgb(f[i * 5 + 4])
    col[i * 3] = c[0]; col[i * 3 + 1] = c[1]; col[i * 3 + 2] = c[2]
  }
  // the Sun itself as a star (seen from afar)
  const k = n - 1
  mag[k] = 4.83
  const sc = bvToRgb(0.65); col[k * 3] = sc[0]; col[k * 3 + 1] = sc[1]; col[k * 3 + 2] = sc[2]
  const g = new THREE.BufferGeometry()
  g.setAttribute('position', new THREE.BufferAttribute(pos, 3))
  g.setAttribute('absMag', new THREE.BufferAttribute(mag, 1))
  g.setAttribute('color', new THREE.BufferAttribute(col, 3))
  const mat = new THREE.ShaderMaterial({
    vertexShader: vert, fragmentShader: frag, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
    uniforms: { limitMag: { value: 6.5 }, pxScale: { value: window.devicePixelRatio || 1 }, gain: { value: 1 } },
  })
  const pts = new THREE.Points(g, mat)
  pts.frustumCulled = false
  pts.scale.setScalar(PC)
  pts.renderOrder = 2
  scene.add(pts)

  const names = await (await fetch('assets/data/star_names.json')).json()

  function update(view) {
    pts.position.copy(STATE.sun.pos).sub(view.camPos)
    // exposure: fainter limit when we're out among the stars
    const dSun = view.camPos.distanceTo(STATE.sun.pos)
    mat.uniforms.pxScale.value = view.dpr
    const G = view.settings.gain.stars
    pts.visible = G > 0
    mat.uniforms.limitMag.value = 6.0 + 1.0 * smooth(1 * PC, 50 * PC, dSun) + 1.2 * Math.log2(Math.max(G, 0.01))
    mat.uniforms.gain.value = view.skyDim * (1 - 0.6 * smooth(3000 * PC, 30000 * PC, dSun)) * Math.min(2, Math.sqrt(G))
    const labels = []
    if (G > 0 && dSun < 300 * PC && dSun > 0.002 * PC) {
      for (const [nm, x, y, z, M, ci, ids, spect, L] of names) {
        const rel = new THREE.Vector3(x * PC, y * PC, z * PC).add(STATE.sun.pos).sub(view.camPos)
        const s = view.project(rel)
        if (s.z > 0) labels.push({ text: nm, x: s.x, y: s.y + 8, ay: s.y, d: rel.length(), prio: 10, cls: 'star', target: { point: rel.add(view.camPos), dist: 0.05 * PC, name: nm, info: { kind: 'star', name: nm, M, ci, ids, spect, L } } })
      }
    }
    return labels
  }
  const searchItems = () => names.map(([nm, x, y, z, M, ci, ids, spect, L]) => ({
    name: nm, sub: `Star${ids ? ' · ' + ids.split(' · ')[0] : ''}`, w: 1e8 * 10 ** (-0.4 * M),
    go: () => ({ point: new THREE.Vector3(x * PC, y * PC, z * PC).add(STATE.sun.pos), dist: 0.05 * PC, name: nm, info: { kind: 'star', name: nm, M, ci, ids, spect, L } }),
  }))
  return { update, searchItems, galBasis: [GAL_X, GAL_Y, GAL_Z] }
}
