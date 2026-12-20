// The Milky Way from outside. No real photo exists, so emitters are separated: ~250k glow particles
// sampled from ESA/Gaia's face-on map (density ∝ brightness, colour from the map) with a vertical
// disc/bulge profile, so it reads right edge-on and with parallax. Plus open clusters and nebula
// billboards with real cutouts placed at their real distances.
import * as THREE from 'three'
import { PC, KPC, GAL_X, GAL_Y, GAL_Z, GALACTIC_CENTER, radecToVec } from '../consts.js'
import { LOGDEPTH_V_PARS, LOGDEPTH_V, LOGDEPTH_F_PARS, LOGDEPTH_F, OUT_F } from '../engine/shaders.js'
import { STATE } from '../sim/orbits.js'
import { smooth } from './planets.js'
import { hips2fits } from '../data/sources.js'
import { loadCutout } from './cutouts.js'

const N = 260000
const MAP_KPC = 40

const partVert = /* glsl */ `
${LOGDEPTH_V_PARS}
attribute vec3 color;
attribute float sz;
uniform float pxPerRad;
uniform float gain;
uniform float invScale;
uniform float maxPx;
varying vec3 vColor;
varying float vAlpha;
void main() {
  vec4 mv = modelViewMatrix * vec4(position, 1.0);
  float d = length(mv.xyz * invScale);
  float px = sz / d * pxPerRad;
  float a = gain * smoothstep(sz * 0.6, sz * 4.0, d);
  if (px < 1.5) { a *= (px / 1.5) * (px / 1.5); px = 1.5; }
  if (px > maxPx) { a *= maxPx / px; px = maxPx; }
  vColor = color;
  vAlpha = a;
  gl_Position = projectionMatrix * mv;
  gl_PointSize = (px >= 1.0 && px < 128.0) ? px : 1.0;
  if (a < 0.0005) gl_Position = vec4(2.0, 2.0, 2.0, 1.0);
  ${LOGDEPTH_V}
}`
const partFrag = /* glsl */ `
${LOGDEPTH_F_PARS}
varying vec3 vColor;
varying float vAlpha;
void main() {
  vec2 p = gl_PointCoord * 2.0 - 1.0;
  float r2 = dot(p, p);
  if (r2 > 1.0) discard;
  float a = exp(-r2 * 4.0) * vAlpha;
  gl_FragColor = vec4(vColor * a, 1.0);
  ${LOGDEPTH_F}
  ${OUT_F}
}`

const planeFrag = /* glsl */ `
${LOGDEPTH_F_PARS}
uniform sampler2D tex;
uniform float gain;
varying vec2 vUv;
void main() {
  vec3 c = texture2D(tex, vUv).rgb;
  c = max(c - 0.035, 0.0);
  gl_FragColor = vec4(c * gain, 1.0);
  ${LOGDEPTH_F}
  ${OUT_F}
}`
const planeVert = /* glsl */ `
${LOGDEPTH_V_PARS}
varying vec2 vUv;
void main() { vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); ${LOGDEPTH_V} }`

const gauss = () => {
  let u = 0, v = 0
  while (u === 0) u = Math.random()
  while (v === 0) v = Math.random()
  return Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * v)
}

async function imagePixels(url, size) {
  const img = new Image()
  img.src = url
  await img.decode()
  const c = document.createElement('canvas')
  c.width = c.height = size
  const ctx = c.getContext('2d')
  ctx.drawImage(img, 0, 0, size, size)
  return ctx.getImageData(0, 0, size, size).data
}

export async function createMilkyWay(scene) {
  const group = new THREE.Group()
  scene.add(group)
  // galactic frame at the galactic centre: x → (away from Sun… see below), z → NGP
  const S = 512
  const px = await imagePixels('assets/tex/milkyway_top.jpg', S)
  // image: Sun at bottom-centre, galactic centre in the middle, looking down from the NGP;
  // image up = +x_gal (Sun→GC direction), image left = +y_gal (l = 90°).
  const lum = new Float32Array(S * S)
  let total = 0
  for (let i = 0; i < S * S; i++) {
    const r = px[i * 4] / 255, g = px[i * 4 + 1] / 255, b = px[i * 4 + 2] / 255
    const l = Math.max(0, 0.3 * r + 0.59 * g + 0.11 * b - 0.04)
    lum[i] = l ** 1.3
    total += lum[i]
  }
  const cdf = new Float32Array(S * S)
  let acc = 0
  for (let i = 0; i < S * S; i++) { acc += lum[i]; cdf[i] = acc / total }
  const pos = new Float32Array(N * 3), col = new Float32Array(N * 3), sz = new Float32Array(N)
  const cell = (MAP_KPC / S) * KPC
  for (let k = 0; k < N; k++) {
    const r = Math.random()
    let lo = 0, hi = S * S - 1
    while (lo < hi) { const mid = (lo + hi) >> 1; if (cdf[mid] < r) lo = mid + 1; else hi = mid }
    const ix = lo % S, iy = Math.floor(lo / S)
    const u = (ix + Math.random()) / S - 0.5, v = (iy + Math.random()) / S - 0.5
    const xg = -v * MAP_KPC, yg = -u * MAP_KPC // kpc, galactocentric
    const R = Math.hypot(xg, yg)
    const h = 0.12 + 0.9 * Math.exp(-R / 1.1) // scale height kpc (thin disc + bulge)
    const zg = gauss() * h * (Math.random() < 0.15 ? 2.5 : 1)
    pos[k * 3] = xg * KPC / PC; pos[k * 3 + 1] = yg * KPC / PC; pos[k * 3 + 2] = zg * KPC / PC // in pc, galactic axes
    const pr = px[lo * 4] / 255, pg = px[lo * 4 + 1] / 255, pb = px[lo * 4 + 2] / 255
    const L = 0.3 * pr + 0.59 * pg + 0.11 * pb + 1e-3
    col[k * 3] = (pr / L) ** 2.2 * 0.5; col[k * 3 + 1] = (pg / L) ** 2.2 * 0.5; col[k * 3 + 2] = (pb / L) ** 2.2 * 0.5
    sz[k] = (cell / PC) * (1.6 + Math.random() * 1.6)
  }
  const g = new THREE.BufferGeometry()
  g.setAttribute('position', new THREE.BufferAttribute(pos, 3))
  g.setAttribute('color', new THREE.BufferAttribute(col, 3))
  g.setAttribute('sz', new THREE.BufferAttribute(sz, 1))
  const pmat = new THREE.ShaderMaterial({
    vertexShader: partVert, fragmentShader: partFrag, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
    uniforms: { pxPerRad: { value: 1000 }, gain: { value: 0 }, invScale: { value: 1 / PC }, maxPx: { value: 6 } },
  })
  const particles = new THREE.Points(g, pmat)
  particles.frustumCulled = false
  particles.renderOrder = 1
  // particles live in a galactic frame scaled to pc, centred at the galactic centre
  const frame = new THREE.Group()
  frame.quaternion.setFromRotationMatrix(new THREE.Matrix4().makeBasis(GAL_X, GAL_Y, GAL_Z))
  frame.scale.setScalar(PC)
  frame.add(particles)
  // face-on map as a faint plane for fine structure when seen from above
  const tex = new THREE.TextureLoader().load('assets/tex/milkyway_top.jpg')
  tex.colorSpace = THREE.SRGBColorSpace
  const plane = new THREE.Mesh(new THREE.PlaneGeometry(MAP_KPC * 1000, MAP_KPC * 1000), new THREE.ShaderMaterial({
    vertexShader: planeVert, fragmentShader: planeFrag, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide,
    uniforms: { tex: { value: tex }, gain: { value: 0 } },
  }))
  // PlaneGeometry: uv (0,0) bottom-left; image up = +x_gal, image left = +y_gal → rotate 90°
  plane.rotation.z = -Math.PI / 2
  plane.frustumCulled = false
  frame.add(plane)
  group.add(frame)

  // ---- open clusters & nebulae ----
  const neb = await (await fetch('assets/data/nebulae.json')).json()
  const cl = neb.clusters
  const nc = cl.length / 4
  const cpos = new Float32Array(nc * 3), ccol = new Float32Array(nc * 3), csz = new Float32Array(nc)
  for (let i = 0; i < nc; i++) {
    cpos[i * 3] = cl[i * 4]; cpos[i * 3 + 1] = cl[i * 4 + 1]; cpos[i * 3 + 2] = cl[i * 4 + 2]
    ccol[i * 3] = 0.6; ccol[i * 3 + 1] = 0.75; ccol[i * 3 + 2] = 1.0
    csz[i] = 2 + Math.sqrt(cl[i * 4 + 3]) * 0.6
  }
  const cg = new THREE.BufferGeometry()
  cg.setAttribute('position', new THREE.BufferAttribute(cpos, 3))
  cg.setAttribute('color', new THREE.BufferAttribute(ccol, 3))
  cg.setAttribute('sz', new THREE.BufferAttribute(csz, 1))
  const cmat = new THREE.ShaderMaterial({
    vertexShader: partVert, fragmentShader: partFrag, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
    uniforms: { pxPerRad: { value: 1000 }, gain: { value: 0 }, invScale: { value: 1 / PC }, maxPx: { value: 6 } },
  })
  const clusters = new THREE.Points(cg, cmat)
  clusters.frustumCulled = false
  clusters.scale.setScalar(PC)
  group.add(clusters)

  // nebula billboards
  const nebulae = neb.nebulae.map((n) => {
    const p = new THREE.Vector3(n.x, n.y, n.z).multiplyScalar(PC)
    const sizeM = (n.size / 60) * (Math.PI / 180) * p.length()
    const mat = new THREE.ShaderMaterial({
      vertexShader: planeVert, fragmentShader: /* glsl */ `
        ${LOGDEPTH_F_PARS}
        uniform sampler2D tex; uniform float gain; uniform float bg;
        varying vec2 vUv;
        void main() {
          vec3 c = max(texture2D(tex, vUv).rgb - bg, 0.0) * 1.3;
          float r = length(vUv - 0.5) * 2.0;
          gl_FragColor = vec4(c * gain * smoothstep(1.0, 0.6, r), 1.0);
          ${LOGDEPTH_F}
          ${OUT_F}
        }`,
      transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
      uniforms: { tex: { value: null }, gain: { value: 0 }, bg: { value: 0.05 } },
    })
    const m = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), mat)
    m.frustumCulled = false
    m.visible = false
    group.add(m)
    return { ...n, p, sizeM, mesh: m, state: 'none' }
  })

  function update(view) {
    const dSun = view.camPos.distanceTo(STATE.sun.pos)
    frame.position.copy(GALACTIC_CENTER).add(STATE.sun.pos).sub(view.camPos)
    pmat.uniforms.pxPerRad.value = view.pxPerRad * view.dpr
    pmat.uniforms.maxPx.value = 7 * view.dpr
    cmat.uniforms.maxPx.value = 10 * view.dpr
    const G = view.settings.gain.milky
    pmat.uniforms.gain.value = 0.05 * smooth(150 * PC, 2500 * PC, dSun) * G
    particles.visible = pmat.uniforms.gain.value > 0.001
    // top-view plane only when seen fairly face-on and from outside
    const toCam = view.camPos.clone().sub(GALACTIC_CENTER.clone().add(STATE.sun.pos))
    const dGC = toCam.length()
    toCam.divideScalar(dGC)
    plane.material.uniforms.gain.value = 0.22 * G * smooth(3 * KPC, 15 * KPC, dSun) * smooth(12 * KPC, 30 * KPC, dGC) * smooth(0.25, 0.8, Math.abs(toCam.dot(GAL_Z)))
    plane.visible = plane.material.uniforms.gain.value > 0.001
    clusters.position.copy(STATE.sun.pos).sub(view.camPos)
    cmat.uniforms.pxPerRad.value = view.pxPerRad * view.dpr
    cmat.uniforms.gain.value = 0.6 * G * smooth(20 * PC, 200 * PC, dSun) * (1 - smooth(20 * KPC, 80 * KPC, dSun))
    clusters.visible = cmat.uniforms.gain.value > 0.001

    const labels = []
    for (const n of nebulae) {
      const rel = n.p.clone().add(STATE.sun.pos).sub(view.camPos)
      const d = rel.length()
      const sizePx = (n.sizeM / d) * view.pxPerRad
      const scr = view.project(rel)
      const onScreen = scr.z > 0 && scr.x > -sizePx && scr.y > -sizePx && scr.x < view.w + sizePx && scr.y < view.h + sizePx
      if (sizePx > 14 && onScreen && n.state === 'none') {
        n.state = 'loading'
        const ra = n.ra, dec = n.dec
        loadCutout(hips2fits(ra, dec, (n.size / 60) * 1.4, 512)).then((r) => {
          n.mesh.material.uniforms.tex.value = r.tex
          n.mesh.material.uniforms.bg.value = r.bg + 0.02
          n.state = 'ready'
        }).catch(() => (n.state = 'error'))
      }
      const vis = n.state === 'ready' && sizePx > 6 && onScreen
      n.mesh.visible = vis
      if (vis) {
        n.mesh.position.copy(rel)
        n.mesh.quaternion.copy(view.camQuat)
        n.mesh.scale.setScalar(n.sizeM * 1.4)
        n.mesh.material.uniforms.gain.value = G * smooth(6, 30, sizePx) * (1 - smooth(1.5, 3, n.sizeM * 0.6 / d))
      }
      if (sizePx > 25 && onScreen && dSun > 0.5 * PC) labels.push({ text: n.name, x: scr.x, y: scr.y + Math.min(sizePx * 0.5, 200), ay: scr.y, d, prio: 20, cls: 'neb', target: { point: n.p.clone().add(STATE.sun.pos), dist: n.sizeM * 3, name: n.name, info: { kind: 'nebula', name: n.name, diam: n.sizeM } } })
    }
    // Milky Way label from outside
    if (dSun > 30 * KPC) {
      const s = view.project(GALACTIC_CENTER.clone().add(STATE.sun.pos).sub(view.camPos))
      if (s.z > 0) labels.push({ text: 'Milky Way', x: s.x, y: s.y + 12, prio: 90, cls: 'gal', target: { point: GALACTIC_CENTER.clone(), dist: 60 * KPC, name: 'Milky Way', info: { kind: 'milkyway', name: 'Milky Way' } } })
    }
    return labels
  }
  const searchItems = () => [
    { name: 'Milky Way', sub: 'Our galaxy', w: 1e10, go: () => ({ point: GALACTIC_CENTER.clone(), dist: 60 * KPC, name: 'Milky Way', info: { kind: 'milkyway', name: 'Milky Way' } }) },
    ...nebulae.map((n) => ({ name: n.name, sub: 'Nebula / cluster', w: 1e7, go: () => ({ point: n.p.clone().add(STATE.sun.pos), dist: n.sizeM * 3, name: n.name, info: { kind: 'nebula', name: n.name, diam: n.sizeM } }) })),
  ]
  return { update, searchItems }
}

export { radecToVec }
