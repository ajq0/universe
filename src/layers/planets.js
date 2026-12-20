// Sun, planets, moons: tiled surfaces, atmosphere, clouds, rings, sun glow, dots and orbit lines.
import * as THREE from 'three'
import { BODIES } from '../data/bodies.js'
import { TILE_SOURCES } from '../data/sources.js'
import { STATE, orbitPoints } from '../sim/orbits.js'
import { createTiledBody } from '../engine/tiles.js'
import { planetVert, planetFrag, shellVert, atmoFrag, cloudFrag, ringVert, ringFrag, dotVert, dotFrag, LOGDEPTH_V_PARS, LOGDEPTH_V, LOGDEPTH_F_PARS, LOGDEPTH_F, OUT_F } from '../engine/shaders.js'
import { PC, AU } from '../consts.js'

const loader = new THREE.TextureLoader()
const texCache = {}
function tex(name, png) {
  if (!texCache[name]) {
    const t = loader.load(`assets/tex/${name}.${png ? 'png' : 'jpg'}`)
    t.colorSpace = THREE.SRGBColorSpace
    t.anisotropy = 8
    texCache[name] = t
  }
  return texCache[name]
}
const blank = (c) => {
  const t = new THREE.DataTexture(new Uint8Array([c[0] * 255, c[1] * 255, c[2] * 255, 255]), 1, 1)
  t.needsUpdate = true
  t.colorSpace = THREE.SRGBColorSpace
  return t
}

function sphereGeometry(radii, segs = 96) {
  const g = new THREE.SphereGeometry(1, segs, segs / 2)
  // SphereGeometry is y-up; convert to z-up and add equirect baseUv matching our lon/lat convention
  const p = g.attributes.position, n = p.count
  const buv = new Float32Array(n * 2), nor = new Float32Array(n * 3)
  for (let i = 0; i < n; i++) {
    const x = p.getX(i), y = p.getY(i), z = p.getZ(i)
    // y-up (x, y, z) -> z-up (x, -z, y)
    const X = x, Y = -z, Z = y
    const lat = Math.asin(Math.max(-1, Math.min(1, Z))), lon = Math.atan2(Y, X)
    const u = g.attributes.uv.getX(i)
    buv[i * 2] = u, buv[i * 2 + 1] = (lat + Math.PI / 2) / Math.PI
    void lon
    nor[i * 3] = X; nor[i * 3 + 1] = Y; nor[i * 3 + 2] = Z
    p.setXYZ(i, X * radii[0], Y * radii[1], Z * radii[2])
  }
  g.setAttribute('baseUv', new THREE.BufferAttribute(buv, 2))
  g.setAttribute('normal', new THREE.BufferAttribute(nor, 3))
  return g
}

function ringGeometry(inner, outer, segs = 256) {
  const pos = [], idx = []
  for (let i = 0; i <= segs; i++) {
    const a = (i / segs) * Math.PI * 2, c = Math.cos(a), s = Math.sin(a)
    pos.push(c * inner, s * inner, 0, c * outer, s * outer, 0)
    if (i < segs) { const k = i * 2; idx.push(k, k + 1, k + 3, k, k + 3, k + 2) }
  }
  const g = new THREE.BufferGeometry()
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3))
  g.setIndex(idx)
  return g
}

const glowVert = /* glsl */ `
${LOGDEPTH_V_PARS}
varying vec2 vP;
void main() { vP = position.xy; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); ${LOGDEPTH_V} }`
const glowFrag = /* glsl */ `
${LOGDEPTH_F_PARS}
uniform vec3 color; uniform float intensity; uniform float core;
varying vec2 vP;
void main() {
  float r = length(vP);
  float g = exp(-r * r * 9.0) * 0.6 + 0.04 / (r * r * 60.0 + 0.04) * 0.4;
  g *= smoothstep(1.0, 0.6, r);
  float rays = 1.0 + 0.25 * pow(abs(cos(atan(vP.y, vP.x) * 2.0)), 40.0) * smoothstep(0.9, 0.0, r);
  gl_FragColor = vec4(color * g * rays * intensity, 1.0);
  ${LOGDEPTH_F}
  ${OUT_F}
}`

export function createPlanets(scene) {
  const items = {}
  for (const b of BODIES) {
    const s = STATE[b.id]
    const shared = {
      baseTex: { value: blank(b.color) },
      nightTex: { value: blank([0, 0, 0]) },
      sunDir: { value: new THREE.Vector3(1, 0, 0) },
      mono: { value: 0 },
      hasNight: { value: b.night ? 1 : 0 },
      emissive: { value: b.kind === 'star' ? 1 : 0 },
      ringN: { value: new THREE.Vector3() }, ringC: { value: new THREE.Vector3() },
      ringR: { value: new THREE.Vector2() }, ringTex: { value: blank([0, 0, 0]) }, hasRing: { value: b.ring && !b.ring.faint ? 1 : 0 },
    }
    const tiled = createTiledBody(s, shared)
    scene.add(tiled.group)
    const it = { b, s, shared, tiled, loaded: false }
    // simple sphere used while the body is drawn enlarged (scale toggle): a few pixels, no tiles needed
    it.proxy = new THREE.Mesh(sphereGeometry(s.radii, 48), new THREE.ShaderMaterial({
      vertexShader: planetVert, fragmentShader: planetFrag,
      uniforms: { ...shared, tileTex: { value: null }, tileXform: { value: new THREE.Vector4(0, 0, 1, 1) }, useTile: { value: 0 } },
    }))
    it.proxy.frustumCulled = false
    it.proxy.visible = false
    scene.add(it.proxy)
    if (b.atmo) {
      const k = b.atmoScale || 1.02
      const R = s.radii.map((r) => r * k)
      it.atmo = new THREE.Mesh(sphereGeometry(R, 96), new THREE.ShaderMaterial({
        vertexShader: shellVert, fragmentShader: atmoFrag, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
        uniforms: { color: { value: new THREE.Color(...b.atmo) }, sunDir: shared.sunDir, strength: { value: 1.4 }, limbF: { value: Math.sqrt(1 - 1 / (k * k)) } },
      }))
      it.atmo.frustumCulled = false
      scene.add(it.atmo)
    }
    if (b.clouds) {
      it.clouds = new THREE.Mesh(sphereGeometry(s.radii.map((r) => r * 1.0035), 128), new THREE.ShaderMaterial({
        vertexShader: shellVert, fragmentShader: cloudFrag, transparent: true, depthWrite: false,
        uniforms: { tex: { value: blank([0, 0, 0]) }, sunDir: shared.sunDir, opacity: { value: 0.9 } },
      }))
      it.clouds.frustumCulled = false
      scene.add(it.clouds)
    }
    if (b.ring) {
      const inner = b.ring.inner * 1000, outer = b.ring.outer * 1000
      shared.ringR.value.set(inner, outer)
      it.ring = new THREE.Mesh(ringGeometry(inner, outer), new THREE.ShaderMaterial({
        vertexShader: ringVert, fragmentShader: ringFrag, transparent: true, depthWrite: false, side: THREE.DoubleSide,
        uniforms: {
          tex: shared.ringTex, ringR: shared.ringR, sunDir: shared.sunDir, ringN: shared.ringN, planetC: { value: new THREE.Vector3() },
          planetR: { value: s.R }, faint: { value: b.ring.faint ? 1 : 0 },
        },
      }))
      it.ring.frustumCulled = false
      scene.add(it.ring)
    }
    if (b.kind === 'star') {
      it.glow = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), new THREE.ShaderMaterial({
        vertexShader: glowVert, fragmentShader: glowFrag, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
        uniforms: { color: { value: new THREE.Color(1, 0.85, 0.65) }, intensity: { value: 1 }, core: { value: 0 } },
      }))
      it.glow.frustumCulled = false
      it.glow.renderOrder = 10
      scene.add(it.glow)
    }
    items[b.id] = it
  }

  // dots for bodies too small to see
  const n = BODIES.length
  const dotGeo = new THREE.BufferGeometry()
  dotGeo.setAttribute('position', new THREE.BufferAttribute(new Float32Array(n * 3), 3))
  dotGeo.setAttribute('color', new THREE.BufferAttribute(new Float32Array(BODIES.flatMap((b) => b.color)), 3))
  dotGeo.setAttribute('size', new THREE.BufferAttribute(new Float32Array(n), 1))
  dotGeo.setAttribute('alpha', new THREE.BufferAttribute(new Float32Array(n), 1))
  const dots = new THREE.Points(dotGeo, new THREE.ShaderMaterial({ vertexShader: dotVert, fragmentShader: dotFrag, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending }))
  dots.frustumCulled = false
  dots.renderOrder = 5
  scene.add(dots)

  // orbit lines
  const orbits = {}
  for (const b of BODIES) {
    if (!b.orbit && !b.moon) continue
    const g = new THREE.BufferGeometry()
    g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(361 * 3), 3))
    const col = b.kind === 'moon' ? 0x6688aa : b.kind === 'dwarf' ? 0x887766 : 0x5577aa
    const line = new THREE.Line(g, new THREE.LineBasicMaterial({ color: col, transparent: true, opacity: 0.5, depthWrite: false }))
    line.frustumCulled = false
    scene.add(line)
    orbits[b.id] = line
  }
  let orbitFrame = 0

  // Enlarged scale: every body gets a minimum on-screen radius on a power law of its true radius,
  // so the whole system fits on screen with visible discs; true scale takes over as you get closer.
  // sizes are a fraction of the viewport height (Jupiter ≈ 4.6 %, Earth ≈ 1.9 %, Pluto ≈ 1 %)
  const floorPx = (b, h) => h * (b.kind === 'star' ? 0.032 : Math.max(0.009, 0.046 * (b.radius / 69911) ** 0.35) * (b.kind === 'moon' ? 0.6 : 1))
  // ...but never so big that a body swallows its neighbours: at most 35 % of the distance to its parent
  // (the Sun stays clear of Mercury's perihelion)
  const maxDispR = (b, s) => b.kind === 'star' ? 0.3 * 0.307 * AU : 0.35 * s.pos.distanceTo(STATE[b.parent].pos)
  const enl = {} // per body 0..1: all bodies with the Scale switch, just the hovered one with the crosshair lens

  // view: { camPos, camQuatInv, frustum, pxPerRad, frame, project, settings }
  function update(view) {
    const labels = []
    const G = view.settings.gain
    const sunPos = STATE.sun.pos
    const dSunCam = view.camPos.distanceTo(sunPos)
    const sysFade = 1 - smooth(0.02 * PC, 0.3 * PC, dSunCam) // hide solar system detail far away
    const posArr = dotGeo.attributes.position.array, sizeArr = dotGeo.attributes.size.array, alphaArr = dotGeo.attributes.alpha.array
    if (orbitFrame++ % 30 === 0) for (const id in orbits) {
      orbits[id].geometry.attributes.position.array.set(orbitPoints(id))
      orbits[id].geometry.attributes.position.needsUpdate = true
    }
    BODIES.forEach((b, i) => {
      const it = items[b.id], s = it.s
      const rel = s.pos.clone().sub(view.camPos)
      const dist = rel.length()
      const pxTrue = (s.R / Math.max(dist, 1)) * view.pxPerRad
      const goal = view.settings.enlarge || view.settings.lens === b.id ? 1 : 0
      let e = enl[b.id] || 0
      e += (goal - e) * (view.settings.lens === b.id ? 0.14 : 0.08)
      if (Math.abs(e - goal) < 0.002) e = goal
      enl[b.id] = e
      const want = e * floorPx(b, view.h) * (1 - sysFade0(dSunCam))
      const k = pxTrue < want ? Math.max(1, Math.min(want / pxTrue, maxDispR(b, s) / s.R)) : 1
      s.k = k; s.dispR = s.R * k
      const pxR = pxTrue * k
      s.dispPx = pxR
      // a moon swallowed by its enlarged parent is hidden
      let vis = 1
      if (b.kind === 'moon' && STATE[b.parent].k > 1.05) {
        const ps = STATE[b.parent]
        const sepPx = (s.pos.distanceTo(ps.pos) / Math.max(view.camPos.distanceTo(ps.pos), 1)) * view.pxPerRad
        vis = smooth(1.05, 1.5, sepPx / (ps.dispPx + pxR))
      }
      s.vis = vis
      // sun direction in view space
      const sd = sunPos.clone().sub(s.pos).normalize().applyQuaternion(view.camQuatInv)
      it.shared.sunDir.value.copy(b.kind === 'star' ? new THREE.Vector3(0, 0, 1) : sd)
      const inFront = rel.clone().applyQuaternion(view.camQuatInv).z < s.R * 2
      const show = pxR > 0.7 && inFront && sysFade > 0 && vis > 0.5
      if (show && !it.loaded) {
        it.loaded = true
        it.shared.baseTex.value = tex(b.tex)
        if (b.night) it.shared.nightTex.value = tex(b.night)
        if (b.clouds) it.clouds.material.uniforms.tex.value = tex(b.clouds)
        if (b.ring && !b.ring.faint) it.shared.ringTex.value = tex(b.ring.tex, true)
        if (b.tiles && TILE_SOURCES[b.tiles]?.mono) it.shared.mono.value = 1
      }
      const big = k > 1.02
      if (show && !big) {
        const srcId = b.id === 'earth' ? view.settings.earthSource : b.tiles
        it.tiled.update(view, srcId, srcId ? TILE_SOURCES[srcId] : null)
      } else it.tiled.hide()
      it.proxy.visible = show && big
      if (it.proxy.visible) {
        it.proxy.position.copy(rel)
        it.proxy.quaternion.copy(s.quat)
        it.proxy.scale.setScalar(k)
      }
      const camAlt = dist - s.R
      if (it.atmo) {
        it.atmo.visible = show
        it.atmo.position.copy(rel)
        it.atmo.quaternion.copy(s.quat)
        it.atmo.scale.setScalar(k)
        it.atmo.material.uniforms.strength.value = (b.atmoStrength || 1.2) * smooth(0.01 * s.R, 0.08 * s.R, camAlt)
      }
      if (it.clouds) {
        const cg = view.settings.gain.clouds ?? 1
        it.clouds.visible = show && cg > 0
        it.clouds.position.copy(rel)
        it.clouds.quaternion.copy(s.quat)
        it.clouds.scale.setScalar(k)
        it.clouds.material.uniforms.opacity.value = 0.95 * cg * smooth(0.04 * s.R, 0.4 * s.R, camAlt)
      }
      if (it.ring) {
        it.ring.visible = show
        it.ring.position.copy(rel)
        it.ring.quaternion.copy(s.equatorQuat)
        it.ring.scale.setScalar(k)
        it.ring.material.uniforms.planetR.value = s.R * k
        const n = s.pole.clone().applyQuaternion(view.camQuatInv)
        it.shared.ringN.value.copy(n)
        it.shared.ringC.value.copy(rel).applyQuaternion(view.camQuatInv)
        it.ring.material.uniforms.planetC.value.copy(it.shared.ringC.value)
      }
      if (it.glow) {
        const size = Math.max(s.R * k * 4, (dist / view.pxPerRad) * 90)
        it.glow.position.copy(rel)
        it.glow.quaternion.copy(view.camQuat)
        it.glow.scale.setScalar(size)
        it.glow.material.uniforms.intensity.value = 1.2 * sysFade
        it.glow.visible = sysFade > 0
      }
      // dot
      posArr[i * 3] = rel.x; posArr[i * 3 + 1] = rel.y; posArr[i * 3 + 2] = rel.z
      const dotPx = b.kind === 'star' ? 0 : b.kind === 'planet' ? 5 : b.kind === 'dwarf' ? 4 : 3.2
      sizeArr[i] = dotPx * view.dpr
      let a = (1 - smooth(1.5, 4, pxR)) * sysFade * vis
      if (b.kind === 'moon') {
        // only when the moon is separated from its parent on screen
        const ps = STATE[b.parent]
        const sep = (s.pos.distanceTo(ps.pos) / Math.max(view.camPos.distanceTo(ps.pos), 1)) * view.pxPerRad
        a *= smooth(6, 20, sep)
      } else if (b.kind !== 'star') {
        const sep = (s.pos.distanceTo(sunPos) / Math.max(dSunCam, 1)) * view.pxPerRad
        a *= smooth(3, 12, sep)
      }
      alphaArr[i] = a
      // label candidate
      if (a > 0.3 || (pxR >= 2.5 && pxR < 600 && show)) {
        const sc = view.project(rel)
        if (sc.z > 0) labels.push({ text: b.name, x: sc.x, y: sc.y + Math.max(6, pxR) + 4, prio: (b.kind === 'star' ? 100 : b.kind === 'planet' ? 80 : b.kind === 'dwarf' ? 50 : 30) + Math.min(pxR, 20), target: { body: b.id }, cls: 'body', ay: sc.y, d: dist, self: b.id })
      }
      // orbit line
      const line = orbits[b.id]
      if (line) {
        const parent = STATE[b.parent]
        line.position.copy(parent.pos).sub(view.camPos)
        const a0 = s.orbitElems.a
        const orbitPx = (a0 / Math.max(view.camPos.distanceTo(parent.pos), 1)) * view.pxPerRad
        const near = smooth(30 * s.R, 400 * s.R, dist)
        line.material.opacity = Math.min(1, 0.55 * G.orbits) * smooth(8, 40, orbitPx) * near * sysFade
        line.visible = line.material.opacity > 0.01
      }
    })
    dotGeo.attributes.position.needsUpdate = true
    dotGeo.attributes.size.needsUpdate = true
    dotGeo.attributes.alpha.needsUpdate = true
    return labels
  }

  return { update, items }
}

const sysFade0 = (d) => smooth(0.005 * PC, 0.05 * PC, d)

export const smooth = (a, b, x) => {
  const t = Math.max(0, Math.min(1, (x - a) / (b - a)))
  return t * t * (3 - 2 * t)
}
