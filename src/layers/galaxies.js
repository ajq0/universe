// Other galaxies: ~10.8k catalog galaxies at their distances. Far away they are points; up close a
// real survey cutout (hips2fits) is projected *from Earth's viewpoint* onto a disc oriented by
// position angle + inclination, so from Earth it matches the photo and from elsewhere it is a
// correctly foreshortened disc. Ellipticals become camera-facing billboards.
import * as THREE from 'three'
import { MPC, DEG, CEL_NORTH } from '../consts.js'
import { LOGDEPTH_V_PARS, LOGDEPTH_V, LOGDEPTH_F_PARS, LOGDEPTH_F, OUT_F } from '../engine/shaders.js'
import { STATE } from '../sim/orbits.js'
import { smooth } from './planets.js'
import { hips2fits } from '../data/sources.js'
import { loadCutout } from './cutouts.js'

const MAX_DISCS = 28
const TYPE_COL = [[0.75, 0.82, 1.0], [1.0, 0.85, 0.62], [0.7, 0.8, 1.0]]

const pointVert = /* glsl */ `
${LOGDEPTH_V_PARS}
attribute vec3 color;
attribute float sz;
attribute float hide;
uniform float pxPerRad;
uniform float gain;
uniform float floorA;
uniform float invScale;
varying vec3 vColor;
varying float vAlpha;
void main() {
  vec4 mv = modelViewMatrix * vec4(position, 1.0);
  float d = length(mv.xyz * invScale);
  float px = sz / d * pxPerRad;
  float a = gain * (1.0 - hide);
  if (px < 2.0) { a *= max((px / 2.0) * (px / 2.0), floorA); px = 2.0; }
  a *= 1.0 - smoothstep(48.0, 80.0, px);
  px = min(px, 80.0);
  vColor = color; vAlpha = a;
  gl_Position = projectionMatrix * mv;
  gl_PointSize = (px >= 1.0 && px < 128.0) ? px : 1.0;
  if (a < 0.002) gl_Position = vec4(2.0, 2.0, 2.0, 1.0);
  ${LOGDEPTH_V}
}`
const pointFrag = /* glsl */ `
${LOGDEPTH_F_PARS}
varying vec3 vColor; varying float vAlpha;
void main() {
  vec2 p = gl_PointCoord * 2.0 - 1.0;
  float r2 = dot(p, p);
  if (r2 > 1.0) discard;
  float a = exp(-r2 * 5.0) * vAlpha;
  gl_FragColor = vec4(vColor * a, 1.0);
  ${LOGDEPTH_F}
  ${OUT_F}
}`

const discVert = /* glsl */ `
${LOGDEPTH_V_PARS}
uniform mat2 uvM;
varying vec2 vUv;
varying float vR;
void main() {
  vUv = vec2(0.5) + uvM * position.xy;
  vR = length(position.xy);
  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  ${LOGDEPTH_V}
}`
const discFrag = /* glsl */ `
${LOGDEPTH_F_PARS}
uniform sampler2D tex; uniform float gain; uniform float bg;
varying vec2 vUv; varying float vR;
void main() {
  if (vUv.x < 0.0 || vUv.y < 0.0 || vUv.x > 1.0 || vUv.y > 1.0) discard;
  vec3 c = max(texture2D(tex, vUv).rgb - bg, 0.0) * 1.4;
  gl_FragColor = vec4(c * gain * smoothstep(1.0, 0.7, vR), 1.0);
  ${LOGDEPTH_F}
  ${OUT_F}
}`

function circleGeo(segs = 64) {
  const pos = [0, 0, 0], idx = []
  for (let i = 0; i <= segs; i++) { const a = (i / segs) * Math.PI * 2; pos.push(Math.cos(a), Math.sin(a), 0) }
  for (let i = 1; i <= segs; i++) idx.push(0, i, i + 1)
  const g = new THREE.BufferGeometry()
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3))
  g.setIndex(idx)
  return g
}

export async function createGalaxies(scene) {
  const data = await (await fetch('assets/data/galaxies.json')).json()
  const { stride, num, names } = data
  const n = names.length
  const gal = []
  const pos = new Float32Array(n * 3), col = new Float32Array(n * 3), sz = new Float32Array(n), hide = new Float32Array(n)
  for (let i = 0; i < n; i++) {
    const o = i * stride
    const p = new THREE.Vector3(num[o], num[o + 1], num[o + 2])
    const dMpc = p.length()
    const g = { i, name: names[i], p, d: dMpc, ra: num[o + 3], dec: num[o + 4], maj: num[o + 5], min: num[o + 6], pa: num[o + 7], type: num[o + 8] }
    g.diam = dMpc * (g.maj / 60) * DEG // Mpc
    gal.push(g)
    pos.set([p.x, p.y, p.z], i * 3)
    col.set(TYPE_COL[g.type] || TYPE_COL[0], i * 3)
    sz[i] = g.diam * 1.2
  }
  const geo = new THREE.BufferGeometry()
  geo.setAttribute('position', new THREE.BufferAttribute(pos, 3))
  geo.setAttribute('color', new THREE.BufferAttribute(col, 3))
  geo.setAttribute('sz', new THREE.BufferAttribute(sz, 1))
  geo.setAttribute('hide', new THREE.BufferAttribute(hide, 1))
  const pmat = new THREE.ShaderMaterial({
    vertexShader: pointVert, fragmentShader: pointFrag, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
    uniforms: { pxPerRad: { value: 1000 }, gain: { value: 1 }, floorA: { value: 0.12 }, invScale: { value: 1 / MPC } },
  })
  const points = new THREE.Points(geo, pmat)
  points.frustumCulled = false
  points.scale.setScalar(MPC)
  scene.add(points)

  // 2MRS large-scale structure
  const lss = new Float32Array(await (await fetch('assets/data/lss.bin')).arrayBuffer())
  const ln = lss.length / 3
  const lgeo = new THREE.BufferGeometry()
  lgeo.setAttribute('position', new THREE.BufferAttribute(lss, 3))
  lgeo.setAttribute('color', new THREE.BufferAttribute(new Float32Array(ln * 3).fill(0.7), 3))
  lgeo.setAttribute('sz', new THREE.BufferAttribute(new Float32Array(ln).fill(0.03), 1))
  lgeo.setAttribute('hide', new THREE.BufferAttribute(new Float32Array(ln), 1))
  const lmat = new THREE.ShaderMaterial({
    vertexShader: pointVert, fragmentShader: pointFrag, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
    uniforms: { pxPerRad: { value: 1000 }, gain: { value: 0 }, floorA: { value: 0.5 }, invScale: { value: 1 / MPC } },
  })
  const lssPts = new THREE.Points(lgeo, lmat)
  lssPts.frustumCulled = false
  lssPts.scale.setScalar(MPC)
  scene.add(lssPts)

  // disc pool
  const circle = circleGeo()
  const discs = []
  for (let k = 0; k < MAX_DISCS; k++) {
    const m = new THREE.Mesh(circle, new THREE.ShaderMaterial({
      vertexShader: discVert, fragmentShader: discFrag, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide,
      uniforms: { tex: { value: null }, gain: { value: 0 }, bg: { value: 0 }, uvM: { value: new THREE.Matrix2() } },
    }))
    m.frustumCulled = false
    m.visible = false
    scene.add(m)
    discs.push(m)
  }

  // per-galaxy disc geometry (computed lazily)
  function setupDisc(g) {
    const er = g.p.clone().normalize()
    const eE = new THREE.Vector3().crossVectors(CEL_NORTH, er).normalize()
    const eN = new THREE.Vector3().crossVectors(er, eE)
    const fovDeg = (g.maj / 60) * 1.6
    const W = g.d * MPC * fovDeg * DEG
    const a = (g.d * MPC * (g.maj / 60) * DEG) / 2 * 1.45
    const sprite = g.type === 1 || g.pa < 0
    let A, B
    if (sprite) {
      g.uvM = new THREE.Matrix2().set(0.5 * (2 * a) / W, 0, 0, 0.5 * (2 * a) / W)
    } else {
      const pa = g.pa * DEG
      A = eN.clone().multiplyScalar(Math.cos(pa)).addScaledVector(eE, Math.sin(pa))
      const s = eN.clone().multiplyScalar(-Math.sin(pa)).addScaledVector(eE, Math.cos(pa))
      const q = Math.max(0.12, Math.min(1, g.min / g.maj))
      const inc = Math.acos(q)
      B = s.multiplyScalar(Math.cos(inc)).addScaledVector(er, Math.sin(inc))
      const C = new THREE.Vector3().crossVectors(A, B)
      g.quat = new THREE.Quaternion().setFromRotationMatrix(new THREE.Matrix4().makeBasis(A, B, C))
      const k = a / W
      g.uvM = new THREE.Matrix2().set(-A.dot(eE) * k, -B.dot(eE) * k, A.dot(eN) * k, B.dot(eN) * k)
    }
    g.sprite = sprite
    g.a = a
    g.fovDeg = fovDeg
  }

  // Other catalogue galaxies inside g's photo (e.g. M32/M110 in M31's) sit elsewhere in 3D and are
  // drawn on their own, so blank them out of the host image: [{x, y, r}] in pixels (image flipped to v-up).
  function companions(g, size) {
    const er = g.p.clone().normalize()
    const eE = new THREE.Vector3().crossVectors(CEL_NORTH, er).normalize()
    const eN = new THREE.Vector3().crossVectors(er, eE)
    const span = 2 * Math.tan((g.fovDeg * DEG) / 2)
    const out = []
    for (const o of gal) {
      if (o === g || o.maj < g.maj * 0.02) continue
      const v = o.p.clone().normalize()
      const z = v.dot(er)
      if (z < 0.9) continue
      const x = v.dot(eE) / z / span, y = v.dot(eN) / z / span
      const r = ((o.maj / 120) * DEG / span) * size * 1.3 + 2
      if (Math.abs(x) > 0.5 + r / size || Math.abs(y) > 0.5 + r / size) continue
      out.push({ x: (0.5 - x) * size, y: (0.5 + y) * size, r })
    }
    return out
  }

  let active = [] // galaxies currently given discs
  let frameN = 0
  const scr = []

  function update(view) {
    const sunRel = STATE.sun.pos.clone().sub(view.camPos)
    points.position.copy(sunRel)
    lssPts.position.copy(sunRel)
    pmat.uniforms.pxPerRad.value = view.pxPerRad * view.dpr
    lmat.uniforms.pxPerRad.value = view.pxPerRad * view.dpr
    const dSun = view.camPos.distanceTo(STATE.sun.pos) / MPC
    const G = view.settings.gain
    pmat.uniforms.gain.value = (0.25 + 0.75 * smooth(0.01, 0.5, dSun)) * G.galaxies
    points.visible = G.galaxies > 0 && !location.search.includes('galpts')
    pmat.uniforms.floorA.value = 0.04 + 0.2 * smooth(0.5, 20, dSun)
    lmat.uniforms.gain.value = 0.5 * smooth(5, 60, dSun) * G.web
    lssPts.visible = lmat.uniforms.gain.value > 0.001 && !location.search.includes('lss')

    const camMpc = view.camPos.clone().sub(STATE.sun.pos).divideScalar(MPC)
    if (frameN++ % 6 === 0) {
      const cand = []
      for (const g of gal) {
        const rel = g.p.clone().sub(camMpc)
        const d = rel.length()
        const px = (g.diam / d) * view.pxPerRad
        if (px < 36) continue
        const s = view.project(rel.multiplyScalar(MPC))
        if (s.z <= 0 || s.x < -px || s.y < -px || s.x > view.w + px || s.y > view.h + px) continue
        cand.push([px, g])
      }
      cand.sort((a, b) => b[0] - a[0])
      const next = cand.slice(0, MAX_DISCS).map((c) => c[1])
      for (const g of active) if (!next.includes(g)) hide[g.i] = 0
      active = next
      for (const g of active) {
        if (!g.uvM) setupDisc(g)
        if (!g.cut) {
          g.cut = 'loading'
          const px = (g.diam / g.p.distanceTo(camMpc)) * view.pxPerRad
          const size = px > 300 ? 512 : 256
          loadCutout(hips2fits(g.ra, g.dec, g.fovDeg, size), { destar: true, mask: companions(g, size) }).then((r) => (g.cut = r)).catch(() => (g.cut = 'error'))
        }
      }
      geo.attributes.hide.needsUpdate = true
    }
    discs.forEach((m, k) => {
      const g = active[k]
      if (!g || !g.cut || !g.cut.tex) { m.visible = false; return }
      const rel = g.p.clone().multiplyScalar(MPC).add(STATE.sun.pos).sub(view.camPos)
      const d = rel.length()
      const px = ((g.diam * MPC) / d) * view.pxPerRad
      const fade = smooth(36, 80, px) * (1 - smooth(1.5, 4, g.a / d)) * smooth(0.0005, 0.005, dSun)
      m.visible = fade > 0.001
      hide[g.i] = smooth(36, 80, px)
      m.position.copy(rel)
      if (g.sprite) m.quaternion.copy(view.camQuat)
      else m.quaternion.copy(g.quat)
      m.scale.setScalar(g.a)
      const u = m.material.uniforms
      u.tex.value = g.cut.tex
      u.bg.value = g.cut.bg + 0.01
      u.uvM.value = g.uvM
      u.gain.value = fade * 1.2 * G.galaxies
    })
    geo.attributes.hide.needsUpdate = true

    // labels for named/big galaxies
    const labels = []
    scr.length = 0
    for (const g of gal) {
      const rel = g.p.clone().sub(camMpc)
      const d = rel.length()
      const px = (g.diam / d) * view.pxPerRad
      if (px < 3) continue
      const named = /^M\d|^[A-Z][a-z]/.test(g.name)
      if (!named && px < 60) continue
      if (named && px < 3) continue
      const s = view.project(rel.multiplyScalar(MPC))
      if (s.z <= 0) continue
      labels.push({ text: g.name, x: s.x, y: s.y + Math.min(px * 0.4, 150) + 6, ay: s.y, d: s.z, prio: 30 + Math.min(px, 60) * 0.5 + (named ? 10 : 0), cls: 'gal', target: galTarget(g) })
    }
    return labels
  }

  // approach from the Sun's side, so the first view matches the survey photo taken from Earth
const galTarget = (g) => ({ point: g.p.clone().multiplyScalar(MPC).add(STATE.sun.pos), dist: Math.max(g.diam * MPC * 1.6, 3e19), name: g.name, dir: g.p.clone().normalize().negate(), info: { kind: 'galaxy', name: g.name, diam: g.diam * MPC, type: g.type } })

  // nearest galaxy to a screen point (for double-click)
  function pick(x, y, view) {
    const camMpc = view.camPos.clone().sub(STATE.sun.pos).divideScalar(MPC)
    let best = null, bd = 14
    for (const g of gal) {
      const rel = g.p.clone().sub(camMpc)
      const px = (g.diam / rel.length()) * view.pxPerRad
      const s = view.project(rel.multiplyScalar(MPC))
      if (s.z <= 0) continue
      const dd = Math.hypot(s.x - x, s.y - y) - Math.min(px * 0.5, 200)
      if (dd < bd) { bd = dd; best = g }
    }
    return best ? galTarget(best) : null
  }

  const ALIAS = { M31: 'Andromeda Galaxy', M33: 'Triangulum Galaxy', M51: 'Whirlpool Galaxy', M81: "Bode's Galaxy", M82: 'Cigar Galaxy', M101: 'Pinwheel Galaxy', M104: 'Sombrero Galaxy', M87: 'Virgo A', M64: 'Black Eye Galaxy', M83: 'Southern Pinwheel Galaxy' }
  const searchItems = () => gal.map((g) => ({
    name: ALIAS[g.name] ? `${ALIAS[g.name]} (${g.name})` : g.name, sub: `${['Spiral', 'Elliptical', 'Irregular'][g.type] || ''} galaxy`, w: (/^M\d/.test(g.name) ? 1e8 : 1e6) + g.diam * 1e6, go: () => galTarget(g),
  }))
  return { update, pick, searchItems }
}
